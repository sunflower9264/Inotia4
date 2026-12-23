// @playthrough-sim 模拟真实游玩测试：除非用户明确要求，不要运行
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CALIBRATION_SEEDS,
  ORACLE_CODES,
  createPlaythroughOracle,
  type OracleIssue,
} from './support/playthrough-oracle.ts';
import {
  buildCalibrationScenarios,
  independentOfficialLedger,
} from './support/playthrough-oracle-fixtures.ts';
import { createPlaythroughHarness } from './support/playthrough-harness.ts';
import { observePlaythroughHarness } from './support/playthrough-oracle-harness.ts';
import { loadOfficialQuestContent } from './support/quest-content.ts';

function issueCodes(issues: readonly OracleIssue[]): string[] {
  return [...new Set(issues.map(issue => issue.code))].sort();
}

function issueText(issues: readonly OracleIssue[]): string {
  return issues.map(issue => `[${issue.code}] ${issue.message}`).join('；');
}

test('断言注册表：13 个检查器全部默认注册且每个断言码都有校准种子', () => {
  assert.deepEqual(
    ORACLE_CODES.map(entry => entry.code),
    ['I-01', 'I-02', 'I-03', 'I-04', 'I-05', 'I-06', 'I-07', 'I-08', 'I-09', 'I-10', 'I-11', 'I-12', 'I-13'],
  );
  const oracle = createPlaythroughOracle();
  assert.deepEqual(oracle.registeredCodes(), ORACLE_CODES.map(entry => entry.code));
  const codes = new Set(ORACLE_CODES.map(entry => entry.code));
  for (const seed of CALIBRATION_SEEDS) {
    assert.ok(codes.has(seed.expectedCode), `校准种子 ${seed.id} 指向未登记的断言码 ${seed.expectedCode}`);
    assert.ok(seed.defect.length > 0, `校准种子 ${seed.id} 缺少缺陷说明`);
  }
  const seededCodes = new Set(CALIBRATION_SEEDS.map(seed => seed.expectedCode));
  for (const code of codes) {
    assert.equal(seededCodes.has(code), true, `断言码 ${code} 缺少正向失败校准种子`);
  }
});

test('覆盖台账推导基准：真实 campaign.json 规模与独立解析一致', () => {
  const content = loadOfficialQuestContent();
  const ledger = independentOfficialLedger(content);
  assert.equal(new Set(ledger.quests).size, 422, '正式任务数应为 422');
  assert.equal(new Set(ledger.events).size, content.campaign.events.length, '事件集合应覆盖 campaign.json 全部事件');
  assert.equal(content.campaign.events.filter(event => event.storyRole === 'world').length, 82, '世界事件应为 82 条');
  assert.equal(new Set(ledger.choiceCases).size, 254, '抉择分支 case 应为 254 条');
  assert.equal(new Set(ledger.encounters).size, 191, '唯一遭遇定义应为 191 个');
  assert.equal(new Set(ledger.repeats).size, 11, '可重复任务应为 11 个');
  assert.equal(ledger.resets.filter(entry => entry.endsWith(':reset-side-quests')).length, 13, 'reset-side-quests 命令应为 13 条');
  assert.equal(ledger.resets.filter(entry => entry.includes(':reset:')).length, 7, 'reset 命令应为 7 条');
  assert.equal(new Set(ledger.skipHandover).size, 2, 'quest-29 与 skipHandover 分支应为 2 条');
  assert.deepEqual([...new Set(ledger.endings)].sort(), [
    'event-seq-70-end-bittersweet',
    'event-seq-70-end-dark',
    'event-seq-70-end-true',
    'event-seq-70-end-winter',
  ]);
  assert.equal(new Set(ledger.classes).size, 7, '可玩职业应为 7 个');
});

test('历史缺陷种子校准：干净基线通过、植入缺陷精确触发目标断言码、禁用断言则校准失败', () => {
  const oracle = createPlaythroughOracle();
  const scenarios = buildCalibrationScenarios();
  const expectedSeedIds = CALIBRATION_SEEDS.map(seed => seed.id).sort();
  assert.deepEqual(Object.keys(scenarios).sort(), expectedSeedIds, '每个校准种子都必须有对应的可控场景');
  for (const seed of CALIBRATION_SEEDS) {
    const scenario = scenarios[seed.id]!;
    const cleanIssues = oracle.evaluate(scenario.clean);
    assert.deepEqual(cleanIssues, [], `${seed.id}（${seed.description}）干净基线不应失败：${issueText(cleanIssues)}`);
    const defectIssues = oracle.evaluate(scenario.defect);
    assert.deepEqual(
      issueCodes(defectIssues),
      [seed.expectedCode],
      `${seed.id}（${seed.description}）应精确触发 ${seed.expectedCode}，实际：${issueText(defectIssues)}`,
    );
    const withoutTarget = oracle.evaluate(scenario.defect, { disabledCodes: [seed.expectedCode] });
    assert.deepEqual(withoutTarget, [], `${seed.id} 禁用 ${seed.expectedCode} 后仍报错，说明缺陷失败并非由目标断言捕获：${issueText(withoutTarget)}`);
    const otherCodes = ORACLE_CODES.map(entry => entry.code).filter(code => code !== seed.expectedCode);
    const onlyTarget = oracle.evaluate(scenario.defect, { disabledCodes: otherCodes });
    assert.deepEqual(issueCodes(onlyTarget), [seed.expectedCode], `${seed.id} 只启用目标断言时仍应捕获缺陷`);
  }
});

test('真实序章宿主适配器干净基线：新局与接取任务后全部断言零误报', async () => {
  const harness = createPlaythroughHarness({ targetQuestId: 'grafton-mission' });
  const oracle = createPlaythroughOracle();
  try {
    await harness.startNewGame();
    const opening = observePlaythroughHarness(harness);
    assert.equal(opening.mapId, 'shadow-camp');
    assert.equal(opening.state.completedEvents.includes('event-0'), true);
    const openingIssues = oracle.evaluate({ harness, observation: opening, stepName: 'opening' });
    assert.deepEqual(openingIssues, [], `新局观察应零误报：${issueText(openingIssues)}`);

    await harness.triggerEvent('event-1');
    await harness.confirmPopup();
    const accepted = observePlaythroughHarness(harness);
    assert.equal(accepted.state.quests['grafton-mission'], 'active');
    assert.equal(accepted.state.completedEvents.includes('event-1'), true);
    const acceptedIssues = oracle.evaluate({ harness, stepName: 'accepted' });
    assert.deepEqual(acceptedIssues, [], `自动从宿主读取观察时也应零误报：${issueText(acceptedIssues)}`);
  } finally {
    harness.dispose();
  }
});