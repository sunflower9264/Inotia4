import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { CampaignPlaythroughPlanner } from './support/campaign-planner.ts';
import { expectedCampaignCoverage } from './support/campaign-coverage.ts';
import { createPlaythroughHarness } from './support/playthrough-harness.ts';
import { observePlaythroughHarness } from './support/playthrough-oracle-harness.ts';
import { oracleCoverageFromReport } from './support/playthrough-oracle-runtime.ts';
import { deriveOracleCoverageExpectations } from './support/playthrough-oracle-content.ts';
import { createMiniQuestWorld } from './support/quest-mini-world.ts';
import { loadOfficialQuestContent } from './support/story-test-runtime.ts';

type MiniContent = ReturnType<typeof createMiniQuestWorld>;

function createCaptureWorld(): MiniContent {
  const content = createMiniQuestWorld();
  const quest = content.campaign.quests.find(entry => entry.id === 'q-main-hunt');
  assert.ok(quest);
  quest.goals = [{ id: 'cap', kind: 'interact', target: 'wolf_captive', quantity: 1, label: '捕获灰狼' }];
  quest.handoverItems = [];
  quest.targetChanges = [{
    goal: 'cap',
    enemyId: 'enemy-reagents-1',
    actor: 'wolf_captive',
    removeAfterInteraction: true,
    changedText: '',
    interactText: '捕获灰狼',
  }];
  return content;
}

function createBrokenChainWorld(): MiniContent {
  const content = createMiniQuestWorld();
  const gateQuest = content.campaign.quests.find(entry => entry.id === 'q-gate-confirm');
  assert.ok(gateQuest);
  gateQuest.availableWhen = { type: 'flag', flag: 'never-set', value: true };
  const followup = content.campaign.events.find(entry => entry.id === 'ev-after-main');
  assert.ok(followup);
  followup.condition = { type: 'flag', flag: 'never-set', value: true };
  return content;
}

function createMismatchedTargetChangeWorld(): MiniContent {
  const content = createCaptureWorld();
  const template = content.world.actors.wolf_captive;
  assert.ok(template);
  content.world.actors['captured-echo'] = { ...template, id: 'captured-echo', name: '捕获回响' };
  const quest = content.campaign.quests.find(entry => entry.id === 'q-main-hunt');
  assert.ok(quest?.targetChanges?.[0]);
  quest.targetChanges[0].actor = 'captured-echo';
  return content;
}

function plannerFor(
  content: MiniContent,
  checkpointDir: string,
  options: Partial<ConstructorParameters<typeof CampaignPlaythroughPlanner>[0]> = {},
): CampaignPlaythroughPlanner {
  return new CampaignPlaythroughPlanner({
    route: 'main',
    untilQuest: 'q-main-hunt',
    content,
    issuesPath: false,
    checkpointPath: path.join(checkpointDir, 'route.json'),
    ...options,
  });
}

test('干净真实小世界运行：内联断言器零误报且各项已接入检查有评估计数', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'inoita-oracle-clean-'));
  const planner = plannerFor(createMiniQuestWorld(), tempDir);
  try {
    const result = await planner.run();
    assert.equal(result.status, 'completed', result.stopReason);
    assert.deepEqual(result.issues, []);
    assert.equal(result.oracle.issues, 0);
    assert.deepEqual(result.oracle.missing, {});
    for (const code of ['I-01', 'I-02', 'I-03', 'I-04', 'I-05'] as const) {
      assert.ok((result.oracle.evaluated[code] ?? 0) > 0, `${code} 应有真实评估计数`);
    }
    assert.equal(result.oracle.evaluated['I-13'], undefined);
    for (const code of ['I-06', 'I-07', 'I-08', 'I-09', 'I-10', 'I-11', 'I-12', 'I-13'] as const) {
      assert.ok(result.oracle.unobserved.some(entry => entry.code === code), `${code} 应列入显式未观测清单`);
    }
    assert.ok(result.oracle.gaps.some(entry => entry.code === 'I-02'), 'I-02 头顶图标缺失应记录为观测缺口');
    assert.ok(result.oracle.gaps.some(entry => entry.code === 'I-03'), 'I-03 渐隐状态缺失应记录为观测缺口');
  } finally {
    planner.dispose();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('真实 weaken-enemy 观测使用敌人目录真实血线并核对 quest-target 投影', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'inoita-oracle-weaken-'));
  const content = createCaptureWorld();
  const planner = plannerFor(content, tempDir);
  try {
    const result = await planner.run();
    assert.equal(result.status, 'completed', result.stopReason);
    assert.deepEqual(result.issues, []);
    const weaken = result.actions.find(action => action.kind === 'weaken-enemy');
    assert.ok(weaken, '应真实执行 weaken-enemy');
    const enemy = content.battle.enemies.find(entry => entry.id === 'enemy-reagents-1');
    assert.ok(enemy);
    assert.equal(weaken.result?.maxHealth, enemy.maxHealth);
    assert.equal(weaken.result?.beforeHealth, enemy.maxHealth);
    assert.equal(weaken.result?.afterHealth, Math.trunc((enemy.maxHealth * 25) / 100));
    assert.ok((result.oracle.evaluated['I-04'] ?? 0) >= 1, 'I-04 应被评估');
    assert.equal(result.oracle.issues, 0);
    assert.deepEqual(result.oracle.missing, {});
  } finally {
    planner.dispose();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('真实主线断链内容缺陷进入规划器 issues 并使路线失败', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'inoita-oracle-chain-'));
  const issuesPath = path.join(tempDir, 'issues.jsonl');
  const planner = plannerFor(createBrokenChainWorld(), tempDir, { maxSteps: 40, issuesPath });
  try {
    const result = await planner.run();
    assert.equal(result.status, 'failed');
    const issue = result.issues.find(entry => entry.assertionCode === 'I-05_CHAIN_LIVENESS');
    assert.ok(issue, '主线断链应以 I-05 问题进入规划器 issues');
    assert.match(issue.message, /主线收尾后没有可推进的主线动作或合法等待状态/);
    assert.equal(issue.oracleCode, 'I-05');
    assert.equal(issue.code, 'ORACLE_I-05');
    assert.ok(Number.isSafeInteger(issue.step));
    assert.ok(issue.actionIndex !== null, '问题应保留动作索引');
    assert.ok(issue.mapId, '问题应保留地图');
    assert.equal(typeof issue.seed, 'number');
    assert.ok(issue.reproduceCommand.includes('--route main'));
    assert.ok(issue.reproduceCommand.includes('--until-quest q-main-hunt'));
    assert.ok(issue.actionLog.length > 0);
    assert.ok(issue.lastCheckpoint, '应保留最后稳定检查点路径');
    assert.ok(result.oracle.issues >= 1);
    assert.deepEqual(result.oracle.missing, {});
    const lines = fs.readFileSync(issuesPath, 'utf8').trim().split('\n').map(line => JSON.parse(line) as Record<string, unknown>);
    const logged = lines.find(entry => entry.code === 'ORACLE_I-05');
    assert.ok(logged, 'oracle 问题必须写入 issues.jsonl');
    assert.equal(logged.oracleCode, 'I-05');
    assert.equal(logged.assertionCode, 'I-05_CHAIN_LIVENESS');
    assert.equal(typeof logged.seed, 'number');
    assert.equal(typeof logged.actionIndex, 'number');
  } finally {
    planner.dispose();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('真实 targetChanges 与交互目标错配触发 I-04 并使路线失败', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'inoita-oracle-target-'));
  const planner = plannerFor(createMismatchedTargetChangeWorld(), tempDir, { maxSteps: 12 });
  try {
    const result = await planner.run();
    assert.equal(result.status, 'failed');
    const issue = result.issues.find(entry => entry.assertionCode === 'I-04_ENEMY_AND_CAPTURE');
    assert.ok(issue, '投影目标不可交互应以 I-04 问题进入规划器 issues');
    assert.equal(issue.oracleCode, 'I-04');
    assert.equal(issue.code, 'ORACLE_I-04');
    assert.match(issue.message, /对应的交互任务目标尚未处于可交互状态/);
    assert.ok((result.oracle.evaluated['I-04'] ?? 0) >= 1);
    assert.ok(result.oracle.issues >= 1);
  } finally {
    planner.dispose();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('覆盖门禁 I-13：未声明不运行，声明后按独立期望核对缺失并使路线失败', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'inoita-oracle-coverage-gate-'));
  const plain = plannerFor(createMiniQuestWorld(), tempDir);
  const gated = plannerFor(createMiniQuestWorld(), tempDir, { oracleCoverageGate: true });
  try {
    const plainResult = await plain.run();
    assert.equal(plainResult.status, 'completed', plainResult.stopReason);
    assert.equal(plainResult.oracle.evaluated['I-13'], undefined);
    assert.ok(plainResult.oracle.unobserved.some(entry => entry.code === 'I-13'));

    const gatedResult = await gated.run();
    assert.equal(gatedResult.status, 'failed');
    assert.equal(gatedResult.oracle.coverageGate, true);
    assert.equal(gatedResult.oracle.evaluated['I-13'], 1);
    const coverageIssues = gatedResult.issues.filter(entry => entry.assertionCode === 'I-13_COVERAGE_LEDGER');
    assert.ok(coverageIssues.length >= 1);
    assert.ok(coverageIssues.some(entry => /覆盖台账缺少 quests/.test(entry.message)));
    assert.ok(!gatedResult.oracle.unobserved.some(entry => entry.code === 'I-13'));
  } finally {
    plain.dispose();
    gated.dispose();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('覆盖台账翻译：正式内容期望集合与断言器独立期望完全一致', () => {
  const content = loadOfficialQuestContent();
  const expected = expectedCampaignCoverage(content);
  const converted = oracleCoverageFromReport({ executedIds: expected });
  const derived = deriveOracleCoverageExpectations(content);
  for (const category of Object.keys(derived) as (keyof typeof derived)[]) {
    const convertedIds = [...new Set(converted[category])].sort();
    const derivedIds = [...new Set(derived[category])].sort();
    assert.deepEqual(convertedIds, derivedIds, `${category} 翻译命名必须与独立期望一致`);
  }
});

test('必需观察缺失：断开观察来源必须显式报缺失并使路线失败', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'inoita-oracle-missing-'));
  const planner = plannerFor(createMiniQuestWorld(), tempDir, {
    maxSteps: 20,
    oracleObservationSource: () => undefined,
  });
  try {
    const result = await planner.run();
    assert.equal(result.status, 'failed');
    assert.deepEqual(result.oracle.evaluated, {});
    assert.ok((result.oracle.missing['I-03'] ?? 0) > 0);
    assert.ok((result.oracle.missing['I-05'] ?? 0) > 0);
    assert.ok((result.oracle.missing['I-01'] ?? 0) > 0);
    assert.ok((result.oracle.missing['I-02'] ?? 0) > 0);
    const missing = result.issues.filter(entry => entry.code === 'ORACLE_OBSERVATION_MISSING');
    assert.ok(missing.some(entry => entry.assertionCode === 'I-03_PROJECTION_PARITY'));
    assert.ok(missing.some(entry => entry.assertionCode === 'I-05_CHAIN_LIVENESS'));
    assert.ok(result.oracle.issues >= 4);
  } finally {
    planner.dispose();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('跨图交互在小世界干净运行零误报，并显式记录无头 ExitTrigger 缺口', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'inoita-oracle-crossmap-'));
  const content = createMiniQuestWorld();
  content.campaign.events = content.campaign.events.filter(entry => entry.id !== 'ev-open-barricade');
  const planner = plannerFor(content, tempDir);
  try {
    const result = await planner.run();
    assert.equal(result.status, 'completed', result.stopReason);
    assert.deepEqual(result.issues, []);
    assert.ok((result.oracle.evaluated['I-01'] ?? 0) >= 1);
    assert.ok((result.oracle.evaluated['I-02'] ?? 0) >= 1);
    assert.ok(result.oracle.gaps.some(entry => entry.code === 'I-01' && /ExitTrigger/.test(entry.reason)));
  } finally {
    planner.dispose();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('观察器基础修复：fadingEntityIds 不再伪造空集合，playerActor 取真实会话角色', async () => {
  const harness = createPlaythroughHarness({ content: createMiniQuestWorld() });
  try {
    await harness.startNewGame();
    const observation = observePlaythroughHarness(harness);
    assert.equal(observation.state.fadingEntityIds, undefined, '不得把未观测的渐隐状态写成空数组');
    assert.ok(observation.unobserved?.includes('state.fadingEntityIds'));
    assert.equal(observation.playerActor, harness.session.character?.appearance?.id);
    assert.ok(observation.playerActor && harness.content.world.actors[observation.playerActor]);
  } finally {
    harness.dispose();
  }
});
