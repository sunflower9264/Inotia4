import assert from 'node:assert/strict';
import test from 'node:test';
import { groundLootFor } from '../src/domain/ground-loot.ts';
import { createPlaythroughHarness } from './support/playthrough-harness.ts';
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
