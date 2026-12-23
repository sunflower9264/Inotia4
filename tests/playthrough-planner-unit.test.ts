import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  CAMPAIGN_COVERAGE_CATEGORIES,
  CampaignCoverageLedger,
  expectedCampaignCoverage,
  mergeCampaignCoverageReports,
  type CampaignCoverageObservationSource,
} from './support/campaign-coverage.ts';
import { CampaignPlaythroughPlanner, type ForkChoiceSummary } from './support/campaign-planner.ts';
import { createPlaythroughHarness } from './support/playthrough-harness.ts';
import { createMiniQuestWorld } from './support/quest-mini-world.ts';
import { loadOfficialQuestContent } from './support/story-test-runtime.ts';

type Content = ReturnType<typeof loadOfficialQuestContent>;

function createForkFollowupWorld(options: { followupFails?: boolean; decoyChoiceEvents?: number } = {}): ReturnType<typeof createMiniQuestWorld> {
  const content = createMiniQuestWorld();
  const prompt = structuredClone(content.campaign.scripts['event-seal-prompt']!);
  const ask = prompt.nodes.find(node => node.id === 'ask')!;
  if (ask.exit.type === 'choice') {
    ask.exit = {
      type: 'choice',
      choice: 'ch-fork',
      cases: {
        'option-0': { script: 'event-fork-choice', node: 'done' },
        'option-1': { script: 'event-fork-choice', node: 'done' },
      },
    };
  }
  content.campaign.scripts['event-fork-choice'] = prompt;
  content.campaign.events.push({
    id: 'ev-fork-choice',
    source: 'near',
    near: 'captain',
    nearCharacterId: 'npc-captain',
    map: 'camp',
    script: 'event-fork-choice',
    condition: { type: 'event', event: 'ev-start', status: 'completed' },
    place: { type: 'fixed', map: 'camp', x: 64, y: 64, source: 'native-placement' },
    questIds: [],
    storyQuestIds: [],
  });
  if (options.followupFails) {
    const failScript = structuredClone(content.campaign.scripts['event-seal-cancel']!);
    failScript.owner = { kind: 'event', event: 'ev-fork-followup' };
    failScript.nodes[0]!.commands = [{ type: 'item-take', item: 'nonexistent-item-xyz', quantity: 1 }];
    content.campaign.scripts['event-fork-fail'] = failScript;
  }
  content.campaign.events.push({
    id: 'ev-fork-followup',
    source: 'near',
    near: 'quartermaster',
    nearCharacterId: 'npc-qm',
    map: 'camp',
    script: options.followupFails ? 'event-fork-fail' : 'event-seal-cancel',
    condition: { type: 'choice', choice: 'ch-fork', value: 'option-0' },
    place: { type: 'fixed', map: 'camp', x: 96, y: 64, source: 'native-placement' },
    questIds: [],
    storyQuestIds: [],
  });
  if ((options.decoyChoiceEvents ?? 0) > 0) {
    const decoyScript = structuredClone(content.campaign.scripts['event-seal-cancel']!);
    decoyScript.owner = { kind: 'event', event: 'ev-fork-decoy-0' };
    decoyScript.nodes[0]!.presentation = [];
    content.campaign.scripts['event-fork-decoy'] = decoyScript;
    for (let index = 0; index < options.decoyChoiceEvents!; index++) {
      content.campaign.events.push({
        id: `ev-fork-decoy-${index}`,
        source: 'choice',
        key: 'ch-fork',
        script: 'event-fork-decoy',
        condition: { type: 'choice', choice: 'ch-fork', value: 'option-0' },
        place: { type: 'current' },
        questIds: [],
        storyQuestIds: [],
      });
    }
  }
  return content;
}

interface ObservationState {
  completedEvents: string[];
  flags?: string[];
  choices?: { script?: string; node?: string; choiceKey?: string; value: string }[];
  encounters?: [string, { status: string; definitionId?: string }][];
  questStatus?: Record<string, string>;
  classId?: string;
}

function observationSource(content: Content, state: ObservationState): CampaignCoverageObservationSource {
  return {
    session: {
      ...(state.classId ? { character: { classId: state.classId } } : {}),
      campaign: content.campaign,
      runtimeState: { completedEvents: state.completedEvents },
      quests: new Map(Object.entries(state.questStatus ?? {}).map(([id, status]) => [id, {
        status,
        cycle: 0,
        completedCycles: status === 'completed' ? 1 : 0,
      }])),
      storyWorld: {
        revision: 1,
        captureState: () => ({ flags: state.flags ?? [] }),
        encounterStatuses: () => new Map(state.encounters ?? []),
      },
      status: questId => state.questStatus?.[questId] ?? 'locked',
    },
    recordedChoices: state.choices ?? [],
  };
}

test('覆盖台账与合并报告的 executed 计数包含 unexpected 并保持 complete=false', () => {
  const content = loadOfficialQuestContent();
  const classId = content.storyClasses.classes[0]!.id;
  const questId = content.campaign.quests[0]!.id;
  const ledger = new CampaignCoverageLedger(content, { route: 'main' });
  ledger.observe(observationSource(content, {
    completedEvents: ['event-1', 'unexpected-event'],
    classId,
    questStatus: { [questId]: 'active', 'unexpected-quest': 'active' },
    encounters: [['enc-unexpected', { status: 'won', definitionId: 'unexpected-encounter' }]],
    choices: [{ script: 'unexpected-script', node: 'unexpected-node', choiceKey: 'unexpected-choice', value: 'opt-0' }],
  }));
  const report = ledger.report('单测停止');
  assert.equal(report.complete, false);
  assert.ok(report.executedIds.events.includes('unexpected-event'));
  assert.ok(report.executedIds.quests.includes('unexpected-quest'));
  assert.ok(report.executedIds.encounters.includes('unexpected-encounter'));
  assert.ok(report.executedIds.choiceCases.includes('unexpected-script#unexpected-node:unexpected-choice:opt-0'));
  assert.deepEqual(report.diffs.quests.unexpected, ['unexpected-quest']);
  for (const category of CAMPAIGN_COVERAGE_CATEGORIES) {
    assert.equal(report.counts[category].executed, report.executedIds[category].length, `${category} counts.executed`);
    assert.equal(report.counts[category].executed, report.diffs[category].executed, `${category} diffs.executed`);
  }

  const merged = mergeCampaignCoverageReports([report, report], 'main', '合并单测');
  assert.equal(merged.complete, false);
  for (const category of CAMPAIGN_COVERAGE_CATEGORIES) {
    assert.equal(merged.counts[category].executed, merged.executedIds[category].length, `${category} 合并 counts.executed`);
    assert.equal(merged.counts[category].executed, merged.diffs[category].executed, `${category} 合并 diffs.executed`);
  }
});

test('分叉台账按 baseline 只合并 fork 新增 delta，不继承检查点前覆盖', () => {
  const content = loadOfficialQuestContent();
  const expected = expectedCampaignCoverage(content);
  const classId = content.storyClasses.classes[0]!.id;
  const baseQuest = expected.quests[0]!;
  const deltaQuest = expected.quests[1]!;
  const baseChoice = { script: 'base-script', node: 'base-node', choiceKey: 'base-choice', value: 'base-value' };
  const deltaChoice = { script: 'delta-script', node: 'delta-node', choiceKey: 'delta-choice', value: 'delta-value' };
  const baselineState: ObservationState = {
    completedEvents: ['event-547', 'event-quest-29-negotiation'],
    flags: ['story:sequel:rofi-threatened'],
    choices: [baseChoice],
    encounters: [['enc-base', { status: 'won', definitionId: 'base-battle' }]],
    questStatus: { [baseQuest]: 'completed' },
    classId,
  };
  const forkState: ObservationState = {
    completedEvents: [...baselineState.completedEvents, 'event-548', 'event-49'],
    flags: [...(baselineState.flags ?? []), 'story:sequel:rofi-bribed'],
    choices: [baseChoice, deltaChoice],
    encounters: [...(baselineState.encounters ?? []), ['enc-delta', { status: 'won', definitionId: 'delta-battle' }]],
    questStatus: { [baseQuest]: 'completed', [deltaQuest]: 'active' },
    classId,
  };
  const baselineLedger = new CampaignCoverageLedger(content, { route: 'main', classId });
  baselineLedger.observe(observationSource(content, baselineState));
  const forkLedger = new CampaignCoverageLedger(content, { route: 'main', classId });
  forkLedger.observe(observationSource(content, forkState));

  const mainLedger = new CampaignCoverageLedger(content, { route: 'main' });
  mainLedger.observe(observationSource(content, { completedEvents: ['event-1'] }));
  mainLedger.mergeExecuted(forkLedger, baselineLedger);

  const executed = mainLedger.executedSetsSnapshot();
  assert.ok(executed.events.includes('event-1'), '主台账已有覆盖必须保留');
  assert.ok(executed.events.includes('event-548'));
  assert.ok(executed.events.includes('event-49'));
  assert.ok(!executed.events.includes('event-547'), '检查点前完成的事件不得归因给分叉');
  assert.ok(!executed.events.includes('event-quest-29-negotiation'));
  assert.ok(executed.resetQuests.includes('event-548#scene-4:reset:quest-453'));
  assert.ok(!executed.resetQuests.includes('event-547#scene-3:reset:quest-453'));
  assert.ok(executed.resetSideQuests.includes('event-49#scene-4:reset-side-quests'));
  assert.deepEqual(executed.skipHandover, ['event-quest-29-negotiation#bribe-success:skipHandover:quest-29']);
  assert.deepEqual(executed.quests, [deltaQuest]);
  assert.deepEqual(executed.encounters, ['delta-battle']);
  assert.deepEqual(executed.choiceCases, ['delta-script#delta-node:delta-choice:delta-value']);
  assert.deepEqual(executed.classes, []);
});

test('coverNeededPlan 展开全部根事件条件，后半部 event-431/432 的 choice-12 进入计划', () => {
  const content = loadOfficialQuestContent();
  const planner = new CampaignPlaythroughPlanner({
    route: 'main',
    content,
    coverAllEvents: true,
    issuesPath: false,
  });
  try {
    const plan = planner.coverNeededPlan();
    const wants = plan.choiceWants.get('choice-12');
    assert.ok(wants?.has('option-1'), 'event-431 的 choice-12 option-1 依赖应进入计划');
    assert.ok(wants?.has('option-2'), 'event-432 的 choice-12 option-2 依赖应进入计划');
  } finally {
    planner.dispose();
  }
});

test('saveLoadRoundtrip 恢复随机抽取次数并在 load 动作记录实际 draws', async () => {
  const content = loadOfficialQuestContent();
  const harness = createPlaythroughHarness({ content });
  let restored: ReturnType<typeof createPlaythroughHarness> | undefined;
  try {
    await harness.travel('shadow-forest-west');
    await harness.fightEnemy('enemy-wolf-1', { collect: false });
    assert.ok(harness.randomDraws > 0, '前置战斗应消耗随机抽取');
    const roundtrip = await harness.saveLoadRoundtrip('unit-random');
    restored = roundtrip.restored;
    assert.equal(roundtrip.restored.randomDraws, roundtrip.save.draws);
    const loadAction = roundtrip.restored.actions.find(action => action.kind === 'load');
    assert.ok(loadAction, '读档宿主应记录 load 动作');
    assert.equal(loadAction.result?.draws, roundtrip.restored.randomDraws);
  } finally {
    restored?.dispose();
    harness.dispose();
  }
});

test('replayActions 支持 lose-encounter 动作日志重放', async () => {
  const harness = createPlaythroughHarness();
  const targets: (string | undefined)[] = [];
  harness.loseEncounter = async (target?: string) => {
    targets.push(target);
    return { encounters: [] };
  };
  try {
    await harness.replayActions([
      { kind: 'lose-encounter', params: { target: 'seal-boss' } },
      { kind: 'lose-encounter', params: { target: null } },
    ]);
    assert.deepEqual(targets, ['seal-boss', undefined]);
  } finally {
    harness.dispose();
  }
});

test('weaken-enemy 未触发视为无进展并记录失败，下一轮让位给遭遇战胜利', async () => {
  const content = createMiniQuestWorld();
  const startScript = content.campaign.scripts['event-start-intro']!;
  const doneNode = startScript.nodes[0]!;
  startScript.nodes.push({
    id: 'encounter',
    presentation: [],
    commands: [],
    exit: {
      type: 'waitEncounter',
      encounter: {
        id: 'test-threshold-encounter',
        map: 'camp',
        status: 'prepared',
        spawns: [{ id: 'golem-1', enemyId: 'enemy-guardian-golem-1', x: 96, y: 96 }],
      },
      outcomes: { won: { script: 'event-start-intro', node: doneNode.id } },
    },
  });
  startScript.entry = 'encounter';
  content.campaign.events.push({
    id: 'event-test-threshold',
    source: 'battle',
    key: 'health-below-30:enemy-guardian-golem-1',
    script: 'event-start-intro',
  });
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'inoita-weaken-progress-'));
  const planner = new CampaignPlaythroughPlanner({
    route: 'main',
    untilQuest: 'q-main-hunt',
    content,
    issuesPath: false,
    checkpointPath: path.join(tempDir, 'route.json'),
  });
  try {
    const seen: string[] = [];
    planner.harness.weakenEnemy = async () => {
      seen.push('weaken');
      return { triggered: false };
    };
    planner.harness.winEncounter = async () => {
      seen.push('win');
      return { encounters: [] };
    };
    planner.setStepLimit(2);
    await planner.run();
    assert.deepEqual(seen.slice(0, 2), ['weaken', 'win'], 'threshold 失败后不得继续压过 win-encounter');
  } finally {
    planner.dispose();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('覆盖事件失败不消耗上限且缺失原因先给具体条件再附上限状态', async () => {
  const content = loadOfficialQuestContent();
  const planner = new CampaignPlaythroughPlanner({
    route: 'main',
    content,
    coverAllEvents: true,
    coverEventLimit: 0,
    issuesPath: false,
  });
  try {
    const internals = planner as unknown as {
      executeDecision(decision: unknown): Promise<boolean>;
      buildEventMissingReasons(stopReason: string): Record<string, string>;
      coverEventsExecuted: number;
      coverAdvancedEvents: Set<string>;
    };
    await assert.rejects(() => internals.executeDecision({
      kind: 'advance-event',
      key: 'event:missing-event',
      priority: 0,
      reason: '单测失败覆盖事件',
      eventId: 'missing-event',
      cover: true,
    }));
    assert.equal(internals.coverEventsExecuted, 0, '失败的覆盖事件不得消耗上限');
    assert.equal(internals.coverAdvancedEvents.has('missing-event'), false, '失败的覆盖事件不得污染已推进集合');
    const reasons = internals.buildEventMissingReasons('单测停止');
    assert.ok(reasons['event-197']?.includes('条件未满足'));
    assert.ok(reasons['event-197']?.includes('覆盖模式事件上限 0 已达到'));
  } finally {
    planner.dispose();
  }
});

test('driveChoiceConsequences 将级联失败向上抛出而不是静默吞掉', async () => {
  const content = createMiniQuestWorld();
  content.campaign.events.push({
    id: 'event-test-cascade',
    source: 'choice',
    script: 'event-seal-cancel',
    condition: { type: 'event', event: 'ev-start', status: 'completed' },
    place: { type: 'current' },
  });
  const planner = new CampaignPlaythroughPlanner({
    route: 'main',
    untilQuest: 'q-main-hunt',
    content,
    issuesPath: false,
  });
  try {
    const baseline = planner.captureConsequenceBaseline();
    await planner.harness.startNewGame();
    planner.harness.advanceEvent = async (eventId: string) => {
      throw new Error(`模拟级联失败 ${eventId}`);
    };
    await assert.rejects(
      () => planner.driveChoiceConsequences(baseline),
      /分叉级联事件执行失败：event-test-cascade/,
    );
  } finally {
    planner.dispose();
  }
});

test('executeForks 未执行目标选项时记录 PlaythroughIssue 并汇总 failed', async () => {
  const content = createMiniQuestWorld();
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'inoita-fork-failure-'));
  const planner = new CampaignPlaythroughPlanner({
    route: 'main',
    untilQuest: 'q-main-hunt',
    content,
    forks: true,
    forkDir: tempDir,
    issuesPath: false,
    checkpointPath: path.join(tempDir, 'route.json'),
  });
  try {
    planner.harness.assertStable();
    const save = planner.harness.captureStableSave('fork-failure');
    const internals = planner as unknown as {
      forkRecords: unknown[];
      executeForks(step: number): Promise<ForkChoiceSummary>;
    };
    internals.forkRecords.push({
      choice: {
        script: 'event-seal-prompt',
        node: 'ask',
        choiceKey: 'ch-seal',
        value: 'option-0',
        options: ['option-0', 'option-1'],
      },
      actionChoices: [],
      choiceIndex: 0,
      serialized: save.serialized,
      draws: save.draws,
      replayActions: [],
      actionIndex: 0,
    });
    const summary = await internals.executeForks(0);
    assert.equal(summary.failed, 1);
    assert.equal(summary.cases[0]?.executed, false);
    assert.ok(summary.cases[0]?.error);
    assert.ok(planner.issues.some(issue => issue.code === 'FORK_CASE_NOT_EXECUTED'));
  } finally {
    planner.dispose();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('driveForkCoverFollowup 正常跟进记录覆盖事件且不产生问题', async () => {
  const content = createForkFollowupWorld();
  const planner = new CampaignPlaythroughPlanner({
    route: 'main',
    untilQuest: 'q-main-hunt',
    content,
    issuesPath: false,
    choiceOverrides: { 'ch-fork': 'option-0' },
  });
  try {
    await planner.harness.startNewGame();
    const baseline = planner.captureConsequenceBaseline();
    await planner.harness.triggerEvent('ev-fork-choice');
    const driven = await planner.driveForkCoverFollowup(baseline);
    assert.deepEqual(driven, ['ev-fork-followup']);
    assert.equal(planner.issues.length, 0);
  } finally {
    planner.dispose();
  }
});

test('driveForkCoverFollowup 将触发事件失败与弹窗结算失败向上抛出', async () => {
  const content = createForkFollowupWorld({ followupFails: true });
  const planner = new CampaignPlaythroughPlanner({
    route: 'main',
    untilQuest: 'q-main-hunt',
    content,
    issuesPath: false,
    choiceOverrides: { 'ch-fork': 'option-0' },
  });
  const popupPlanner = new CampaignPlaythroughPlanner({
    route: 'main',
    untilQuest: 'q-main-hunt',
    content: createMiniQuestWorld(),
    issuesPath: false,
  });
  try {
    await planner.harness.startNewGame();
    const baseline = planner.captureConsequenceBaseline();
    await planner.harness.triggerEvent('ev-fork-choice');
    await assert.rejects(
      () => planner.driveForkCoverFollowup(baseline),
      /分叉覆盖跟进事件执行失败：ev-fork-followup/,
    );

    await popupPlanner.harness.startNewGame();
    const popupBaseline = popupPlanner.captureConsequenceBaseline();
    popupPlanner.harness.pendingPopup = () => ({ kind: 'start', questId: 'q-main-hunt' });
    popupPlanner.harness.confirmPopup = async () => {
      throw new Error('模拟分叉弹窗结算失败');
    };
    await assert.rejects(
      () => popupPlanner.driveForkCoverFollowup(popupBaseline),
      /模拟分叉弹窗结算失败/,
    );
  } finally {
    planner.dispose();
    popupPlanner.dispose();
  }
});

test('executeForks 将分叉覆盖跟进失败记入 issues 并汇总 failed', async () => {
  // driveChoiceConsequences 每轮上限 80 条，留出三次调用后的剩余候选进入跟进阶段。
  const content = createForkFollowupWorld({ followupFails: true, decoyChoiceEvents: 245 });
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'inoita-fork-followup-failure-'));
  const planner = new CampaignPlaythroughPlanner({
    route: 'main',
    untilQuest: 'q-main-hunt',
    content,
    forks: true,
    forkDir: tempDir,
    issuesPath: false,
    checkpointPath: path.join(tempDir, 'route.json'),
  });
  try {
    await planner.harness.startNewGame();
    planner.harness.assertStable();
    const save = planner.harness.captureStableSave('fork-followup-failure');
    const internals = planner as unknown as {
      forkRecords: unknown[];
      executeForks(step: number): Promise<ForkChoiceSummary>;
    };
    internals.forkRecords.push({
      choice: {
        script: 'event-fork-choice',
        node: 'ask',
        choiceKey: 'ch-fork',
        value: 'option-1',
        options: ['option-0', 'option-1'],
      },
      actionChoices: [],
      choiceIndex: 0,
      serialized: save.serialized,
      draws: save.draws,
      replayActions: [{ kind: 'trigger-event', params: { eventId: 'ev-fork-choice' } }],
      actionIndex: 0,
    });
    const summary = await internals.executeForks(0);
    assert.equal(summary.failed, 1);
    assert.equal(summary.cases[0]?.executed, false);
    assert.match(summary.cases[0]?.error ?? '', /分叉覆盖跟进事件执行失败：ev-fork-followup/);
    const issue = planner.issues.find(entry => entry.code === 'FORK_REPLAY_FAILED');
    assert.ok(issue, '分叉跟进失败应进入规划器问题清单');
    assert.match(issue.message, /分叉覆盖跟进事件执行失败：ev-fork-followup/);
  } finally {
    planner.dispose();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
