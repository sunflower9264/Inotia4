// @playthrough-sim 模拟真实游玩测试：除非用户明确要求，不要运行
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { prepareSavedGame } from '../src/application/saved-game.ts';
import { evaluateStoryCondition } from '../src/domain/story-condition.ts';
import { resolveNearStoryEvent } from '../src/domain/session-story-commands.ts';
import type { StoryRuntimeSnapshot } from '../src/domain/story-runtime.ts';
import { groundLootFor } from '../src/domain/ground-loot.ts';
import { createPlaythroughHarness } from './support/playthrough-harness.ts';
import type { CampaignCoverageObservationSource } from './support/campaign-coverage.ts';
import { createMiniQuestWorld } from './support/quest-mini-world.ts';
import {
  CampaignCoverageLedger,
  expectedCampaignCoverage,
} from './support/campaign-coverage.ts';
import {
  CAMPAIGN_ROUTE_NAMES,
  PLAYTHROUGH_MILESTONES,
  campaignRouteProfile,
  isCampaignRouteName,
  validateMilestones,
} from './support/campaign-route-profiles.ts';
import { loadOfficialQuestContent } from './support/story-test-runtime.ts';
import {
  STATE_BOUND_FAILURE_TOTAL_LIMIT,
  StateBoundFailureTracker,
  choiceEventStillOpensDestination,
  coverEventCanBeRevisited,
  isPurePresentationScript,
  placementConditionClosesWhenEventCompletes,
  runCampaignClassMatrix,
  runCampaignPlaythrough,
} from './support/campaign-planner.ts';

test('覆盖台账期望集合直接从 campaign.json 推导且 20 个里程碑配置校验通过', () => {
  const content = loadOfficialQuestContent();
  const expected = expectedCampaignCoverage(content);
  assert.equal(expected.quests.length, 422);
  assert.equal(expected.events.length, 859);
  assert.equal(expected.choiceCases.length, 254);
  assert.equal(expected.encounters.length, 191);
  assert.equal(expected.repeatQuests.length, 11);
  assert.equal(expected.resetQuests.length, 7);
  assert.equal(expected.resetSideQuests.length, 13);
  assert.equal(expected.skipHandover.length, 2);
  assert.equal(expected.endings.length, 4);
  assert.equal(expected.classes.length, 7);

  validateMilestones(new Set(expected.quests));
  assert.equal(PLAYTHROUGH_MILESTONES.length, 20);
  for (const milestone of PLAYTHROUGH_MILESTONES) {
    assert.ok(milestone.id && milestone.label);
    assert.ok(isCampaignRouteName(milestone.route));
    assert.ok(expected.quests.includes(milestone.untilQuest), `里程碑引用未知任务 ${milestone.untilQuest}`);
  }
  assert.throws(() => validateMilestones(new Set(['missing-quest'])), /不存在的任务/);

  for (const route of CAMPAIGN_ROUTE_NAMES) {
    const profile = campaignRouteProfile(route);
    assert.ok(expected.quests.includes(profile.untilQuest), `${route} 终点任务不存在`);
    assert.ok(Object.keys(profile.hooks).length >= 6, `${route} 应写死早中期钩子选项`);
    if (route !== 'main') {
      assert.ok(profile.endingEvent && expected.endings.includes(profile.endingEvent), `${route} 缺少结局事件`);
    }
  }
});

test('覆盖台账记录真实玩家动作的 quest/event/class 并给出未覆盖原因', async () => {
  const content = loadOfficialQuestContent();
  const harness = createPlaythroughHarness({ content, targetQuestId: 'grafton-mission' });
  const ledger = new CampaignCoverageLedger(content, { route: 'main' });
  try {
    await harness.startNewGame();
    ledger.observe(harness);
    await harness.triggerEvent('event-1');
    ledger.observe(harness);
    assert.ok(harness.pendingPopup(), 'event-1 应打开接取弹窗');
    await harness.confirmPopup({ kind: 'start', questId: 'grafton-mission' });
    ledger.observe(harness);

    const partial = ledger.report('测试在接取后停止');
    assert.equal(partial.route, 'main');
    assert.ok(partial.executedIds.quests.includes('grafton-mission'));
    assert.ok(partial.executedIds.events.includes('event-0'));
    assert.ok(partial.executedIds.events.includes('event-1'));
    assert.ok(partial.executedIds.classes.length === 1);
    assert.equal(partial.complete, false);
    assert.ok(partial.diffs.quests.missing.length > 0);
    const missingQuest = partial.missingWithReasons.quests.find(entry => entry.id === 'quest-453');
    assert.ok(missingQuest?.reason.includes('测试在接取后停止'), '未覆盖项必须带具体原因');
    assert.deepEqual(partial.diffs.quests.unexpected, []);
    assert.equal(partial.counts.quests.expected, 422);
    assert.ok(partial.counts.quests.executed >= 1);
  } finally {
    harness.dispose();
  }
});


test('地面可堆叠任务物品拾取会真正进入背包（回归 bag.add 返回 void 却按布尔判断）', async () => {
  const content = createMiniQuestWorld();
  const h = createPlaythroughHarness({ content });
  try {
    await h.travel('wilds');
    groundLootFor(h.session).add('wilds', 24, 80, [{ kind: 'item', item: 'ectoplasm', quantity: 1 }]);
    await h.pickup('ectoplasm', 1, { maxRounds: 1 });
    assert.equal(h.session.itemCount('ectoplasm'), 1);
    assert.equal(groundLootFor(h.session).forMap('wilds').length, 0);
  } finally {
    h.dispose();
  }
});

test('职业矩阵在 7 个正式职业上真实执行并完成 classIds 奖励任务', async () => {
  const content = loadOfficialQuestContent();
  const classIds = content.storyClasses.classes.map(entry => entry.id);
  assert.equal(classIds.length, 7);
  const result = await runCampaignClassMatrix({
    route: 'main',
    untilQuest: 'knight-uniform',
    content,
  });
  assert.equal(result.classes.length, 7);
  assert.deepEqual(result.classes.map(row => row.classId), classIds);
  for (const row of result.classes) {
    assert.equal(row.status, 'completed', `${row.classId} 切片失败：${row.issues.map(issue => issue.message).join('; ')}`);
    assert.equal(row.issues.length, 0);
    assert.ok(row.classRewardQuestsCompleted.includes('knight-uniform'), `${row.classId} 未完成职业奖励任务`);
    assert.ok(row.classRewardItemsObtained.length > 0, `${row.classId} 未获得 classIds 奖励装备`);
    assert.ok(row.coverageSummary.includes('classes 1/7'));
  }
  assert.equal(result.coverage.counts.classes.executed, 7);
  assert.equal(result.coverage.counts.classes.expected, 7);
  assert.equal(result.issues.length, 0);
});

test('选择分叉从选择前稳定检查点强制其余 option 并真实计入 choiceCases', async () => {
  const content = loadOfficialQuestContent();
  const forkDir = fs.mkdtempSync(path.join(os.tmpdir(), 'inoita-forks-'));
  try {
    const result = await runCampaignPlaythrough({
      route: 'main',
      untilQuest: 'quest-9',
      content,
      forks: true,
      forkDir,
      issuesPath: false,
      checkpointPath: path.join(forkDir, 'route.json'),
    });
    try {
      assert.equal(result.status, 'completed', result.stopReason);
      assert.equal(result.issues.length, 0);
      assert.ok(result.forks);
      assert.ok(result.forks.checkpointsRecorded >= 2, '应记录选择前的稳定检查点');
      assert.ok(result.forks.cases.length >= 4, '应重放其余 option case');
      const forced = result.forks.cases.filter(entry => entry.forcedValue !== entry.value);
      assert.ok(forced.length >= 4, '应实际强制与原路线不同的选项');
      const savedContent = {
        campaign: content.campaign,
        world: content.world,
        storyClasses: content.storyClasses,
        items: content.items,
        characterStats: content.stats,
        battleCatalog: content.battle,
        companions: content.companions,
      };
      for (const entry of result.forks.cases) {
        assert.equal(entry.executed, true, `${entry.choiceId} 未真实执行：${entry.error ?? ''}`);
        assert.ok(fs.existsSync(entry.checkpointPath), '检查点文件应存在');
        const saved = JSON.parse(fs.readFileSync(entry.checkpointPath, 'utf8')) as Parameters<typeof prepareSavedGame>[0];
        assert.doesNotThrow(() => prepareSavedGame(saved, savedContent), '选择前检查点应是可读的稳定存档');
        assert.ok(entry.executedChoiceCases.includes(entry.choiceId), '台账必须包含实际选中的目标 option');
        assert.ok(result.coverage.executedIds.choiceCases.includes(entry.choiceId), '强制 option 必须计入主台账');
      }
      assert.ok(result.coverage.counts.choiceCases.executed > 2, '分叉后应覆盖多个 choiceCases');
      assert.ok(result.forks.executedChoiceCases.every(id => result.coverage.executedIds.choiceCases.includes(id)));
      assert.ok(result.forks.executedChoiceCases.includes('event-408#choice-2:choice-10:option-0'), '循环菜单第二轮选项应被真实执行');
      assert.ok(result.forks.executedChoiceCases.includes('event-415#choice-2:choice-11:option-0'), '循环菜单第二轮选项应被真实执行');
      const forcedOptionOne = result.forks.cases.find(entry => entry.choiceId === 'event-408#choice-2:choice-10:option-1');
      assert.ok(forcedOptionOne, '应重放 event-408 的 option-1 分支');
      assert.ok(forcedOptionOne.executedEvents.includes('event-409'), '强制选择后应执行并记录由它解锁的 source=choice 事件 event-409');
      assert.ok(result.coverage.executedIds.events.includes('event-409'), '分叉台账的 source=choice 事件应合并进主台账');
      assert.ok(forcedOptionOne.executedChoiceCases.includes('event-408#choice-2:choice-10:option-1'));
      assert.ok(result.coverage.executedIds.choiceCases.includes('event-408#choice-2:choice-10:option-1'));
      const forcedOptionZero = result.forks.cases.find(entry => entry.choiceId === 'event-408#choice-2:choice-10:option-0');
      assert.ok(forcedOptionZero);
      assert.equal(forcedOptionZero.executedEvents.includes('event-409'), false, '未选择的兄弟分支事件不得计入该分叉 case');
    } finally {
      result.harness.dispose();
    }
  } finally {
    fs.rmSync(forkDir, { recursive: true, force: true });
  }
});


test('覆盖台账规则单测：reset/遭遇/skipHandover 只记录真正执行的事件节点', () => {
  const content = loadOfficialQuestContent();
  const makeSource = (state: {
    completedEvents: string[];
    flags?: string[];
    encounters?: [string, { status: string; definitionId?: string }][];
    questStatus?: Record<string, string>;
  }): CampaignCoverageObservationSource => ({
    session: {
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
    recordedChoices: [],
  });

  const only548 = new CampaignCoverageLedger(content, { route: 'main' });
  only548.observe(makeSource({
    completedEvents: ['event-548'],
    questStatus: { 'quest-453': 'available' },
  }));
  const reset = only548.executedSetsSnapshot().resetQuests;
  assert.ok(reset.includes('event-548#scene-4:reset:quest-453'), '完成 event-548 应记录它自己的 reset');
  assert.ok(!reset.includes('event-547#scene-3:reset:quest-453'), 'event-548 完成不得误标未执行的 event-547');

  const both = new CampaignCoverageLedger(content, { route: 'main' });
  both.observe(makeSource({
    completedEvents: ['event-548', 'event-547'],
    questStatus: { 'quest-453': 'available' },
  }));
  const bothReset = both.executedSetsSnapshot().resetQuests;
  assert.ok(bothReset.includes('event-548#scene-4:reset:quest-453'));
  assert.ok(bothReset.includes('event-547#scene-3:reset:quest-453'));

  const encounters = new CampaignCoverageLedger(content, { route: 'main' });
  const battleId = 'event-quest-11-ambush-battle';
  encounters.observe(makeSource({
    completedEvents: [],
    encounters: [
      ['active-enc', { status: 'active', definitionId: battleId }],
      ['won-enc', { status: 'won', definitionId: 'event-quest-29-guards-battle' }],
    ],
  }));
  assert.deepEqual(encounters.executedSetsSnapshot().encounters, ['event-quest-29-guards-battle'], '仅进行中的遭遇不得算作已覆盖');

  const skip = new CampaignCoverageLedger(content, { route: 'main' });
  skip.observe(makeSource({
    completedEvents: ['event-quest-29-negotiation'],
    flags: ['story:sequel:rofi-threatened'],
    questStatus: { 'quest-29': 'completed' },
  }));
  assert.deepEqual(skip.executedSetsSnapshot().skipHandover, [
    'event-quest-29-negotiation#threaten-won:skipHandover:quest-29',
  ], '只记录实际命中的 skipHandover 分支');
});


test('内容回归：最终记忆2层钢门在 event-548 完成后仍可重开 event-563', () => {
  const content = loadOfficialQuestContent();
  const rule = content.campaign.entityRules?.find(entry =>
    entry.id === 'entity-vis:kiyan-s-final-memory-layer-2-ecc3d1ca:npc-320',
  );
  assert.ok(rule, '缺少 npc-320 可见性规则');
  const context = (quest453: 'available' | 'active', quest482: 'ready' | 'completed') => ({
    questStatus: (id: string) => id === 'quest-453' ? quest453 : id === 'quest-482' ? quest482 : 'locked' as const,
    eventStatus: (id: string) => id === 'event-548' ? 'completed' as const : 'idle' as const,
    choice: () => undefined,
    flag: () => false,
    world: () => undefined,
  });
  assert.equal(evaluateStoryCondition(rule.condition, context('available', 'ready')), true, 'event-548 后 quest-482 重新 ready 时，钢门应可见以重开 event-563');
  assert.equal(evaluateStoryCondition(rule.condition, context('available', 'completed')), false, '通关后默认仍隐藏钢门，避免续篇流程误开');
  assert.equal(evaluateStoryCondition(rule.condition, context('active', 'ready')), false, 'quest-453 进行中时钢门隐藏');
});

test('内容回归：event-197 在 quest-107 对话完成后的 ready 状态可触发', () => {
  const content = loadOfficialQuestContent();
  const event = content.campaign.events.find(entry => entry.id === 'event-197');
  assert.ok(event, '缺少 event-197');
  const conditionContext = (status: 'ready' | 'active') => ({
    questStatus: () => status,
    eventStatus: () => 'idle' as const,
    choice: () => undefined,
    flag: () => false,
    world: () => undefined,
  });
  assert.equal(evaluateStoryCondition(event.condition, conditionContext('ready')), true, 'quest-107 completion=talk，ready 是玩家可见的交付前状态');
  assert.equal(evaluateStoryCondition(event.condition, conditionContext('active')), false, 'quest-107 不会停在 active，不能依赖 active 条件');
});


test('覆盖模式优先触发可达可选事件并通过真实失败结果走通重试遭遇', async () => {
  const content = loadOfficialQuestContent();
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'inoita-cover-'));
  try {
    const result = await runCampaignPlaythrough({
      route: 'main',
      untilQuest: 'quest-44',
      content,
      coverAllEvents: true,
      maxSteps: 220,
      issuesPath: false,
      checkpointPath: path.join(tempDir, 'route.json'),
    });
    try {
      assert.equal(result.status, 'completed', result.stopReason);
      assert.equal(result.issues.length, 0);
      assert.ok((result.coverEventsExecuted ?? 0) > 0, '覆盖模式应记录主动触发的可选事件数');
      assert.ok(result.coverage.executedIds.events.includes('event-204'), '应触发可选区域事件 event-204');
      assert.ok(result.coverage.executedIds.events.includes('event-205'), '应触发可选区域事件 event-205');
      assert.ok(result.coverage.executedIds.events.includes('event-quest-11-ambush-retry'), '输掉伏击后应真实触发 Grumman 重试事件');
      assert.ok(result.coverage.executedIds.encounters.includes('event-quest-11-ambush-retry-battle'));
      assert.ok(result.actions.some(action => action.kind === 'lose-encounter'), '重试遭遇应通过真实 lost 结算触发');
      const retryReason = result.coverage.diffs.events.reasons['event-197'] ?? '';
      assert.ok(retryReason.includes('quest-107') && retryReason.includes('条件未满足'), `未触发事件原因应给出具体条件：${retryReason}`);
    } finally {
      result.harness.dispose();
    }
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('覆盖模式在 quest-107 ready 窗口先触发纯演出事件 event-197 再进入战斗', async () => {
  const content = loadOfficialQuestContent();
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'inoita-cover-ready-'));
  try {
    const result = await runCampaignPlaythrough({
      route: 'main',
      untilQuest: 'quest-107',
      content,
      coverAllEvents: true,
      coverEventLimit: 1000,
      maxSteps: 600,
      issuesPath: false,
      checkpointPath: path.join(tempDir, 'route.json'),
    });
    try {
      assert.equal(result.status, 'completed', result.stopReason);
      assert.equal(result.issues.length, 0);
      assert.ok(result.coverage.executedIds.events.includes('event-197'),
        'quest-107 ready 时应先触发伯克勒首都区域事件 event-197，而不是直接进入 leiden-s-house 战斗完成 quest-107');
    } finally {
      result.harness.dispose();
    }
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('CLI --help 列出覆盖全部事件参数', () => {
  const output = execFileSync(process.execPath, ['tools/run-story-playthrough.ts', '--help'], {
    cwd: process.cwd(),
    encoding: 'utf8',
  });
  assert.ok(output.includes('--cover-all-events'));
  assert.ok(output.includes('--max-cover-events'));
});


test('内容回归：记忆层 Elinia 报告旗标为 true 时正式近身解析优先菜单事件而非清理事件', () => {
  const content = loadOfficialQuestContent();
  const snapshot: StoryRuntimeSnapshot = {
    version: 2,
    sequence: 0,
    runs: [],
    completedEvents: [],
    handledOccurrences: [],
    encounterResults: [],
    pendingOccurrences: [],
    occurrenceSequences: [],
  };
  const flags = new Set([
    'story:mem1:report-3',
    'story:mem1:boss-1:done',
    'story:mem1:boss-2:done',
    'story:mem1:boss-3:done',
    'story:mem1:active',
  ]);
  const picked = resolveNearStoryEvent(
    content.campaign,
    snapshot,
    () => new Set(),
    { id: 'story-elinia-8ac11fea-001', actor: 'story-elinia-8ac11fea', characterId: 'npc-598' },
    'kiyan-s-memory-layer-1-631d46d8',
    () => {},
    condition => evaluateStoryCondition(condition, {
      questStatus: () => 'locked',
      eventStatus: () => 'idle',
      choice: () => undefined,
      flag: id => flags.has(id),
      world: () => undefined,
    }),
  );
  assert.equal(picked?.id, 'event-455', '正式近身解析应让 report-3 菜单（priority 1）先于清理事件 event-452');
});


test('覆盖模式回归：已完成 choice 事件不再驱动重复近身事件，repeat 事件可在状态变化后再次回访', () => {
  const content = loadOfficialQuestContent();
  const choiceEvent = content.campaign.events.find(entry => entry.id === 'event-596');
  assert.ok(choiceEvent && choiceEvent.source === 'choice', 'event-596 应为 choice 事件');
  assert.equal(choiceEventStillOpensDestination('event-596', new Set(['event-596'])), false,
    'event-596 已完成时不得再把 event-595 视作通往目标地图的必经重复事件');
  assert.equal(choiceEventStillOpensDestination('event-596', new Set()), true);

  const repeatEvent = content.campaign.events.find(entry => entry.id === 'event-527');
  assert.ok(repeatEvent && repeatEvent.repeat === true, 'event-527 应为 repeat 记忆门事件');
  assert.equal(coverEventCanBeRevisited(repeatEvent, new Set(['event-527'])), true,
    'repeat 事件在主线需要回记忆层时应允许再次触发');
  assert.equal(coverEventCanBeRevisited({ id: 'event-512' }, new Set(['event-512'])), false,
    '普通一次性事件完成后不应再次进入覆盖候选');
});


test('分叉强制选择后覆盖跟进触发由选择解锁的近身事件', async () => {
  const content = loadOfficialQuestContent();
  const forkDir = fs.mkdtempSync(path.join(os.tmpdir(), 'inoita-fork-follow-'));
  try {
    const result = await runCampaignPlaythrough({
      route: 'main',
      untilQuest: 'quest-79',
      content,
      forks: true,
      forkDir,
      issuesPath: false,
      checkpointPath: path.join(forkDir, 'route.json'),
    });
    try {
      assert.equal(result.status, 'completed', result.stopReason);
      assert.equal(result.issues.length, 0);
      const forcedOptionOne = result.forks?.cases.find(entry =>
        entry.choiceId === 'event-137#choice-4:choice-1:option-1');
      assert.ok(forcedOptionOne, '应重放 event-137 的 option-1 分支');
      assert.equal(forcedOptionOne.executed, true, forcedOptionOne.error ?? '');
      assert.ok(forcedOptionOne.executedEvents.includes('event-146'),
        `强制不付钱后应通过覆盖跟进触发近身事件 event-146（实际 ${forcedOptionOne.executedEvents.join(',')}）`);
      assert.ok(result.coverage.executedIds.events.includes('event-146'),
        '分叉跟进触发的事件应合并进主台账');
    } finally {
      result.harness.dispose();
    }
  } finally {
    fs.rmSync(forkDir, { recursive: true, force: true });
  }
});


test('失败记录绑定语义状态：同状态屏蔽，状态变化后允许重试，总次数上限兜底', () => {
  const tracker = new StateBoundFailureTracker();
  tracker.record('event:event-527', 1, 'state-a');
  assert.equal(tracker.count('event:event-527', 'state-a'), 1, '同一语义状态不得重复触发无进展 repeat 事件');
  assert.equal(tracker.count('event:event-527', 'state-b'), 0, '其它动作改变语义状态后应允许重试');
  assert.ok(tracker.has('event:event-527'));
  for (let index = 0; index < STATE_BOUND_FAILURE_TOTAL_LIMIT; index++) {
    tracker.record('event:event-x', 1, `state-${index}`);
  }
  assert.ok(tracker.count('event:event-x', 'state-final') >= STATE_BOUND_FAILURE_TOTAL_LIMIT,
    '总失败次数达到上限后即使状态变化也应屏蔽，防止 catch 自改状态无限重试');
  tracker.clear('event:event-527');
  assert.equal(tracker.has('event:event-527'), false);
});

test('纯演出事件与易失 placement 窗口判定', () => {
  const content = loadOfficialQuestContent();
  const pureOf = (id: string): boolean => {
    const event = content.campaign.events.find(entry => entry.id === id);
    assert.ok(event, `缺少事件 ${id}`);
    const nodes = content.campaign.scripts[event.script]?.nodes ?? [];
    const hasChoice = nodes.some(node =>
      node.exit.type === 'choice' || node.presentation.some(action => action.type === 'choice'));
    return isPurePresentationScript(event, nodes, hasChoice);
  };
  assert.equal(pureOf('event-197'), true, 'event-197 纯演出应获得覆盖加分');
  assert.equal(pureOf('event-162'), false, '带 waitEncounter 的事件不算纯演出');
  assert.equal(pureOf('event-246'), true, 'event-246 纯演出应获得覆盖加分');

  const placement = [
    ...(content.campaign.placements ?? []),
    ...(content.campaign.entityRules ?? []),
  ].find(entry => 'condition' in entry && JSON.stringify(entry.condition).includes('event-245'));
  assert.ok(placement && 'condition' in placement, '缺少 event-266 对应 placement 条件');
  assert.equal(placementConditionClosesWhenEventCompletes(placement.condition, new Set()), true,
    'event-245 未完成时 placement 窗口应被识别为即将关闭');
  assert.equal(placementConditionClosesWhenEventCompletes(placement.condition, new Set(['event-245'])), false);
  const switchRule = (content.campaign.entityRules ?? []).find(entry =>
    entry.id === 'entity-vis:blackhoods-stronghold-2-4dc049d1:npc-241');
  assert.ok(switchRule && 'condition' in switchRule, '缺少 event-243 开关 placement 条件');
  assert.equal(placementConditionClosesWhenEventCompletes(switchRule.condition, new Set(), 'event-243'), false,
    '事件只会隐藏自己（not self completed）不算即将被其它事件关闭的窗口');
});
