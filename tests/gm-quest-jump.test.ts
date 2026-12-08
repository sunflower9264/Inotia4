import assert from 'node:assert/strict';
import test from 'node:test';
import { moneyGain } from '../src/domain/economy.ts';
import { captureSaveGame, saveSummary } from '../src/domain/save-game.ts';
import { prepareSavedGame } from '../src/application/saved-game.ts';
import { headlessContent, playthrough } from './helpers/story-playthrough.ts';
import { planQuestStart, type QuestStartMode } from '../src/debug/quest-jump.ts';
import { applyQuestStartPlan } from './helpers/quest-jump-fixture.ts';
import type { SessionState } from '../src/domain/session.ts';
import { newStorySession } from '../src/domain/story-class.ts';
import {
  createGmActions,
  type GmStoryHeadlessPort,
  type GmStoryJumpPort,
  type GmStoryJumpSnapshot,
} from '../src/debug/gm-actions.ts';

/** 用旧静态规划搭“快进到目标附近”的起点；被测的 GM 跳转仍走无头驱动器。 */
function startFixture(questId: string, mode: QuestStartMode = 'available'): SessionState {
  const content = headlessContent;
  const session = newStorySession(
    content.campaign,
    content.world.actors[content.campaign.start.actor]!,
    content.storyClasses.classes[0]!,
    content.items,
    content.stats,
    content.battle,
    content.companions,
  );
  const plan = planQuestStart(content.campaign, session, questId, mode);
  applyQuestStartPlan(session, plan);
  if (plan.destination) session.applyStoryCommands([{ type: 'travel', destination: plan.destination }]);
  return session.captureState();
}

async function waitFor(check: () => boolean): Promise<void> {
  for (let index = 0; index < 100; index++) {
    if (check()) return;
    await new Promise<void>(resolve => setImmediate(resolve));
  }
  throw new Error('等待条件超时');
}

function harness(
  options: {
    projectThrows?: boolean;
    headlessThrows?: boolean;
    holdContent?: boolean;
    start?: { questId: string; mode?: QuestStartMode };
  } = {},
  saved?: Parameters<typeof playthrough>[0],
) {
  const h = playthrough(options.start ? startFixture(options.start.questId, options.start.mode) : saved);
  const calls: string[] = [];
  let releaseContent: (() => void) | undefined;
  const snapshot = (): GmStoryJumpSnapshot => ({ session: h.session.captureState(), world: {} });
  const port: GmStoryJumpPort = {
    ready: () => true,
    capture: () => { calls.push('capture'); return snapshot(); },
    begin: () => { calls.push('begin'); h.director.holdTriggers(); },
    applyState: state => {
      calls.push('applyState');
      h.session.restoreState(state);
      h.director.runtime.restore(h.session.runtimeState);
    },
    project: async () => {
      calls.push('project');
      if (options.projectThrows) throw new Error('投影失败');
    },
    closeMenu: () => calls.push('closeMenu'),
    restore: async before => {
      calls.push('restore');
      h.session.restoreState(before.session);
    },
    checkpoint: () => { calls.push('checkpoint'); },
    finish: () => { calls.push('finish'); h.director.releaseTriggers(); },
    dispose: () => { calls.push('dispose'); h.director.releaseTriggers(); },
  };
  const headless: GmStoryHeadlessPort = {
    content: async () => {
      calls.push('content');
      if (options.holdContent) await new Promise<void>(resolve => { releaseContent = resolve; });
      if (options.headlessThrows) throw new Error('无头推进失败');
      return headlessContent;
    },
  };
  const gm = createGmActions({
    session: h.session,
    campaign: h.session.campaign,
    director: h.director,
    storyJump: port,
    storyHeadless: headless,
    requestAutoSave: () => calls.push('autoSave'),
  });
  return { h, gm, calls, release: () => releaseContent?.(), hasContent: () => !!releaseContent };
}

test('the quest catalog and preview expose the ordered full list and a start plan', () => {
  const { h, gm } = harness();
  try {
    const catalog = gm.questCatalog();
    assert.ok(catalog.length > 0);
    assert.equal(catalog.flatMap(group => group.entries).length, 487);
    const preview = gm.previewQuestDebug('quest-11');
    assert.equal(preview.ok, true);
    assert.equal(preview.plan?.accept?.script, 'next:quest-10:quest-11');
  } finally { h.director.dispose(); }
});

test('a jump advances headlessly and hands off without playing a scene', async () => {
  const { h, gm, calls } = harness({ start: { questId: 'quest-11' } });
  try {
    const result = await gm.startStoryJump('quest-11', 'active');
    assert.equal(result.ok, true, result.reason);
    assert.equal(h.session.status('quest-10'), 'completed');
    assert.equal(h.session.status('quest-11'), 'active');
    assert.deepEqual(calls.slice(0, 3), ['capture', 'begin', 'content']);
    assert.ok(calls.includes('applyState'));
    assert.ok(calls.includes('project'));
    assert.deepEqual(calls.slice(-3), ['finish', 'checkpoint', 'autoSave'],
      '无头推进结束后直接交接，不留在调试态');
    assert.equal(calls.includes('restore'), false);
  } finally { h.director.dispose(); }
});

test('a projection failure restores the captured state and does not touch auto-save', async () => {
  const { h, gm, calls } = harness({ projectThrows: true, start: { questId: 'quest-11' } });
  try {
    const before = { quest11: h.session.status('quest-11'), quest10: h.session.status('quest-10') };
    const result = await gm.startStoryJump('quest-11', 'active');
    assert.equal(result.ok, false);
    assert.match(result.reason ?? '', /投影失败/);
    assert.equal(h.session.status('quest-11'), before.quest11, '回滚恢复原始任务状态');
    assert.equal(h.session.status('quest-10'), before.quest10);
    assert.ok(calls.includes('restore'));
    assert.ok(calls.includes('finish'));
    assert.equal(calls.includes('applyState'), true);
    assert.equal(calls.includes('checkpoint'), false);
    assert.equal(calls.includes('autoSave'), false);
    assert.equal(h.director.allowsAutomaticEvent(
      h.session.campaign.events.find(event => event.id === 'event-1')!), true,
      '启动失败也要清掉设置阶段的临时过滤器');
  } finally { h.director.dispose(); }
});

test('a headless advance error rolls the formal save back and reports failure', async () => {
  const { h, gm, calls } = harness({ headlessThrows: true, start: { questId: 'quest-11' } });
  try {
    const before = { quest11: h.session.status('quest-11'), quest10: h.session.status('quest-10') };
    const result = await gm.startStoryJump('quest-11', 'active');
    assert.equal(result.ok, false);
    assert.match(result.reason ?? '', /无头推进失败/);
    assert.equal(h.session.status('quest-11'), before.quest11, '回滚恢复原始任务状态');
    assert.equal(h.session.status('quest-10'), before.quest10);
    assert.ok(calls.includes('restore'));
    assert.ok(calls.includes('finish'));
    assert.equal(calls.includes('checkpoint'), false);
    assert.equal(calls.includes('autoSave'), false);
  } finally { h.director.dispose(); }
});

test('the handoff waits until the headless content is ready', async () => {
  const { h, gm, calls, release, hasContent } = harness({ holdContent: true, start: { questId: 'quest-11' } });
  try {
    const jump = gm.startStoryJump('quest-11', 'active');
    await waitFor(hasContent);
    assert.equal(calls.includes('finish'), false, '无头推进期间不能先交接');
    assert.equal(calls.includes('autoSave'), false);
    release();
    const result = await jump;
    assert.equal(result.ok, true, result.reason);
    assert.ok(calls.includes('finish'));
    assert.ok(calls.includes('autoSave'));
  } finally { h.director.dispose(); }
});

test('a second jump is rejected while the first jump is still running', async () => {
  const { h, gm, calls, release } = harness({ holdContent: true, start: { questId: 'quest-11' } });
  try {
    const first = gm.startStoryJump('quest-11', 'active');
    await waitFor(() => calls.includes('content'));
    const second = await gm.startStoryJump('quest-18');
    assert.equal(second.ok, false);
    assert.match(second.reason ?? '', /剧情推进中/);
    release();
    const done = await first;
    assert.equal(done.ok, true, done.reason);
  } finally { h.director.dispose(); }
});

test('跳进蜘蛛女王线并打到待交付，剧情战斗在无头推进中按胜利结算', async () => {
  const { h, gm } = harness();
  try {
    const result = await gm.startStoryJump('quest-31', 'ready');
    assert.ok(result.ok, result.reason);
    assert.ok(['ready', 'completed'].includes(h.session.status('quest-31')));
    assert.equal(h.session.storyWorld.activeEncounters.length, 0);
    assert.equal(h.session.questBook.completedCycles('quest-31'), 1);
  } finally { h.director.dispose(); }
});

test('Grafton’s assassination can still be reported to Zorad', async () => {
  const { h, gm } = harness({ start: { questId: 'grafton-mission', mode: 'ready' } });
  try {
    const result = await gm.startStoryJump('grafton-mission', 'ready');
    assert.equal(result.ok, true, result.reason);
    assert.equal(h.session.status('grafton-mission'), 'ready');
    const dariusPlacement = h.session.campaign.placements.find(p => p.id === 'story-npc-40' && p.map === 'shadow-camp')!;
    assert.equal(h.session.visible(dariusPlacement), true);
    // 静态起点可能把营地路障留在原地；直接对正式可见实体发起交互，验证交付还能完成。
    const entity = h.entities().find(candidate => candidate.characterId === 'npc-40');
    assert.ok(entity, 'npc-40 应已摆放可见');
    const actor = headlessContent.world.actors[entity.actor];
    assert.ok(actor, 'npc-40 角色定义存在');
    assert.equal(await h.director.interact(entity, actor), true);
    await h.idle();
    assert.equal(h.session.status('grafton-mission'), 'completed');
  } finally { h.director.dispose(); }
});

test('寻找魔法师保留已播的营地演出，区域仍由正式导演派发', async () => {
  const { h, gm } = harness({ start: { questId: 'quest-10' } });
  try {
    assert.equal((await gm.startStoryJump('quest-10', 'ready')).ok, true);
    const event1 = h.session.campaign.events.find(event => event.id === 'event-1')!;
    assert.equal(h.director.allowsAutomaticEvent(event1), true);
    assert.equal(h.director.runtime.eventStatus('event-0'), 'completed');
    h.session.applyStoryCommands([{ type: 'travel', destination: { map: 'shadow-camp', x: 392, y: 328, facing: 'south' } }]);
    assert.equal(await h.director.enterRegion('event-1', 'shadow-camp'), false);
    assert.equal(h.director.runtime.eventStatus('event-1'), 'completed');
  } finally { h.director.dispose(); }
});

test('a jump from quest-10 follows the formal chain to quest-12', async () => {
  const { h, gm } = harness({ start: { questId: 'quest-10' } });
  try {
    assert.equal((await gm.startStoryJump('quest-10', 'ready')).ok, true);
    assert.equal(h.session.status('quest-10'), 'ready');

    assert.equal(h.session.complete('quest-10'), true);
    await h.idle();
    assert.equal(h.session.status('quest-10'), 'completed');
    assert.equal(h.session.status('quest-11'), 'available');

    assert.equal(h.session.accept('quest-11'), true);
    await h.idle();
    for (let index = 0; index < 5; index++)
      h.session.recordQuestFact('defeat', 'enemy-wild-wolf-1', 'gm-story-jump-test');
    await h.idle();
    assert.equal(h.session.status('quest-11'), 'ready');

    assert.equal(h.session.complete('quest-11'), true);
    for (let index = 0; index < 50 && h.director.runtime.eventStatus('event-15') !== 'completed'; index++)
      await h.idle();

    assert.equal(h.director.runtime.eventStatus('event-15'), 'completed');
    assert.equal(h.session.status('quest-12'), 'ready');
  } finally { h.director.dispose(); }
});

test('a jump that cannot reach the requested earlier stage rolls back', async () => {
  const { h, gm, calls } = harness({ start: { questId: 'quest-11' } });
  try {
    assert.equal((await gm.startStoryJump('quest-11', 'active')).ok, true);
    calls.length = 0;
    const result = await gm.startStoryJump('quest-11', 'available');
    assert.equal(result.ok, false);
    assert.match(result.reason ?? '', /未到达available阶段/);
    assert.ok(calls.includes('restore'));
    assert.equal(calls.includes('checkpoint'), false);
    assert.equal(calls.includes('autoSave'), false);
    assert.equal(h.session.status('quest-11'), 'active', '回滚后保持原来的进行中状态');
  } finally { h.director.dispose(); }
});

const castleNorthwest = 'northwest-side-of-arnen-castle-1b3a4e22';
const castleOne = 'inside-arnen-castle01-8b6ce276';
const castleTwo = 'inside-arnen-castle02-9a1430d7';

async function escapeCastle(h: ReturnType<typeof playthrough>) {
  await h.travel('old-sanctuary-54cffd62');
  await h.region('event-54');
  assert.equal(await h.damage('enemy-shin-1', 0.2), true);
  assert.equal(h.director.runtime.eventStatus('event-19'), 'completed');
  assert.equal(h.session.status('quest-23'), 'active');
}

for (const [id, title, after] of [
  ['quest-43', '潜入艾伦尼城', 'quest-39'],
  ['quest-39', '艾伦尼士兵的奇袭', 'quest-40'],
  ['quest-40', '单独潜入', 'quest-40'],
  ['quest-41', '逃出艾伦尼城', 'quest-23'],
] as const) test(`从「${title}」跳转后可继续下一段正式剧情`, async () => {
  const { h, gm } = harness({ start: { questId: id } });
  try {
    const result = await gm.startStoryJump(id, 'active');
    assert.equal(result.ok, true, result.reason);
    await h.idle();
    assert.equal(h.session.status(id), 'active');
    if (id !== after) assert.ok(['available', 'locked'].includes(h.session.status(after)));
    if (id === 'quest-43') {
      await h.travel(castleNorthwest);
      await h.region('event-50');
    } else if (id === 'quest-39') {
      for (let i = 0; i < 8; i++) await h.defeat('enemy-arnen-sentinel-1');
    } else if (id === 'quest-40') {
      await h.travel(castleTwo);
      await h.approach('npc-94');
      assert.equal(h.director.runtime.eventStatus('event-57'), 'completed');
      await h.region('event-52');
    } else {
      await escapeCastle(h);
    }
    assert.equal(h.session.status(after), id === after ? 'ready' : 'active');
  } finally { h.director.dispose(); }
});

function reloadState(h: ReturnType<typeof playthrough>) {
  const { session } = h, { battle, stats, ...content } = headlessContent;
  const location = session.storyWorld.currentLocation!;
  const map = content.maps.get(location.map)!;
  const summary = saveSummary(session, map, { name: '凯恩', portrait: 'assets/ui/menus/character-kiyan.png' });
  const save = captureSaveGame(session, { location, generatedEntities: [] }, summary);
  return prepareSavedGame(JSON.parse(JSON.stringify(save)), { ...content, battleCatalog: battle, characterStats: stats }).session.captureState();
}

test('前跳到救出圣女的待交付现场，读档后能走回莱曼处领取一次奖励', async () => {
  const { h, gm } = harness({ start: { questId: 'quest-40' } });
  let loaded: ReturnType<typeof playthrough> | undefined;
  try {
    const preview = gm.previewQuestDebug('quest-40', 'ready').plan!;
    const jump = await gm.startStoryJump('quest-40', 'ready');
    assert.equal(jump.ok, true, jump.reason);
    assert.equal(h.session.status('quest-40'), 'ready');
    assert.equal(h.session.storyWorld.currentLocation?.map, castleTwo);
    assert.equal(h.director.runtime.eventStatus('event-52'), 'completed');
    assert.equal(h.director.runtime.eventStatus('event-53'), 'idle');
    assert.equal(h.session.storyWorld.activeEncounters.some(encounter => encounter.definitionId === 'event-54-battle'), false);
    loaded = playthrough(reloadState(h));
    const money = loaded.session.money;
    // 无头跳转不模拟走路与清路障；直接放到 event-53 的区域，验证奖励只发一次。
    const castleMap = headlessContent.maps.get(castleOne)!;
    loaded.session.applyStoryCommands([{ type: 'travel', destination: { map: castleOne, x: 200, y: 280, facing: 'south' } }]);
    loaded.session.enterMap(castleMap.id, castleMap.questItemSpawns ?? [], castleMap, castleMap.enemySpawns);
    await loaded.region('event-53');
    assert.equal(loaded.session.status('quest-40'), 'completed');
    assert.equal(loaded.session.status('quest-41'), 'active');
    assert.equal(loaded.session.money - money, moneyGain(preview.quest.rewards!.money));
    assert.equal(await loaded.director.enterRegion('event-53', castleOne), false);
    assert.equal(loaded.session.money - money, moneyGain(preview.quest.rewards!.money));
  } finally {
    loaded?.director.dispose(); h.director.dispose();
  }
});

test('追击圣女的护卫骑士从正式演出进入，并能走回广场', async () => {
  const { h, gm } = harness({ start: { questId: 'quest-146' } });
  try {
    const jump = await gm.startStoryJump('quest-146', 'active');
    assert.equal(jump.ok, true, jump.reason);
    await h.idle();
    assert.equal(h.director.runtime.eventStatus('event-178'), 'completed');
    await h.travel('berkel-capital-square-3807c990');
    await h.region('event-179');
    await h.travel('empire-capital-alley-5-30743650');
    await h.region('event-180');
    assert.equal(h.session.status('quest-146'), 'completed');
    assert.equal(h.session.status('quest-148'), 'active');
  } finally { h.director.dispose(); }
});

test('前往卡姆兰秘密基地从正式接取演出进入', async () => {
  const { h, gm } = harness();
  try {
    const jump = await gm.startStoryJump('quest-23', 'active');
    assert.equal(jump.ok, true, jump.reason);
    assert.equal(h.director.runtime.eventStatus('event-19'), 'completed');
    assert.equal(h.session.status('quest-23'), 'active');
    assert.equal(h.session.storyWorld.currentLocation?.map, 'hakan-desert-1-f08340a0');
  } finally { h.director.dispose(); }
});

test('前跳圣女线到进行中后读档，接取事件只完成一次', async () => {
  const { h, gm } = harness({ start: { questId: 'quest-24' } });
  let restored: ReturnType<typeof harness> | undefined;
  try {
    const jump = await gm.startStoryJump('quest-24', 'active');
    assert.ok(jump.ok, jump.reason);
    assert.equal(h.session.status('quest-24'), 'active');
    assert.equal(h.director.runtime.eventStatus('event-20'), 'completed');
    restored = harness({}, reloadState(h));
    const game = restored.h;
    assert.equal(game.session.status('quest-24'), 'active');
    assert.equal(game.director.runtime.eventStatus('event-20'), 'completed');
    await game.travel('hakan-desert-2-95444e0c');
    assert.equal(await game.director.enterRegion('event-20', 'hakan-desert-2-95444e0c'), false,
      '已完成的 event-20 不会重播');
    assert.equal(game.director.runtime.eventStatus('event-21'), 'idle');
    assert.equal(game.director.runtime.eventStatus('event-23'), 'idle');
  } finally { restored?.h.director.dispose(); h.director.dispose(); }
});

test('前跳消失的圣女3后读档，蜘蛛女王按因果现场重打，已完成的战斗不重播', async () => {
  const first = harness({ start: { questId: 'quest-35' } });
  let restored: ReturnType<typeof harness> | undefined;
  try {
    const jump = await first.gm.startStoryJump('quest-35', 'active');
    assert.ok(jump.ok, jump.reason);
    assert.equal(first.h.session.status('quest-35'), 'active');
    restored = harness({}, reloadState(first.h));
    const { h } = restored;
    const spiderMap = 'spider-s-lair-2-ba4a24b9';
    await h.travel(spiderMap);
    await h.region('event-27');
    assert.equal(h.session.storyWorld.activeEncounters.length, 1,
      '因果历史没有提前清掉蜘蛛女王，进图后按正式流程出现');
    await h.updateWorld(await h.defeat('enemy-queen-spider-1'));
    assert.equal(h.session.storyWorld.activeEncounters.length, 0);
    assert.equal(h.director.runtime.eventStatus('event-27'), 'completed');
    assert.equal(h.director.runtime.eventStatus('event-28'), 'completed');
    assert.equal(h.session.status('quest-30'), 'completed');
    assert.equal(h.session.status('quest-31'), 'completed');
    assert.equal(h.director.runtime.eventStatus('event-27'), 'completed');
    assert.equal(await h.director.enterRegion('event-27', spiderMap), false);
    assert.equal(h.session.questBook.completedCycles('quest-30'), 1);
    await h.travel('goblin-s-lair-2-49c1710f');
    await h.region('event-35');
    assert.equal(h.director.runtime.eventStatus('event-35'), 'completed');
    await h.travel('goblin-prison-2-27ab25e1');
    await h.talk('npc-170');
    assert.equal(h.session.status('quest-33'), 'active');
    h.session.applyStoryCommands([{ type: 'item-give', item: 'prison-key-2', quantity: 1 }]);
    await h.talk('npc-170');
    assert.equal(h.session.status('quest-33'), 'completed');
  } finally { restored?.h.director.dispose(); first.h.director.dispose(); }
});

test('调试传送离开未打完的蜘蛛战后向前跳，只清理遭遇并落到目标剧情', async () => {
  const { h, gm } = harness({ start: { questId: 'quest-30' } });
  try {
    assert.ok((await gm.startStoryJump('quest-30', 'active')).ok);
    const entrance = h.session.storyWorld.currentLocation!;
    await h.travel('spider-s-lair-2-ba4a24b9');
    await h.region('event-27');
    assert.equal(h.session.storyWorld.activeEncounters.length, 1);
    const forward = await gm.startStoryJump('quest-35', 'active');
    assert.equal(forward.ok, false, '原地等战斗时拒绝跳转');
    h.session.applyStoryCommands([{type:'travel', destination:entrance}]);
    const jump = await gm.startStoryJump('quest-35', 'active');
    assert.ok(jump.ok, jump.reason);
    assert.equal(h.session.storyWorld.activeEncounters.length, 0);
    assert.equal(h.director.runtime.eventStatus('event-27'), 'completed');
    assert.equal(h.director.runtime.eventStatus('event-28'), 'completed');
    assert.equal(h.session.status('quest-30'), 'completed', '前跳按胜利结算未打完的蜘蛛战');
    assert.equal(h.session.status('quest-35'), 'active');
  } finally { h.director.dispose(); }
});

test('序幕前跳刺杀只补齐接取，不重播已完成的战斗', async () => {
  const { h, gm } = harness({ start: { questId: 'grafton-mission', mode: 'active' } });
  try {
    const beforeEvent2 = h.director.runtime.eventStatus('event-2');
    const jump = await gm.startStoryJump('grafton-mission', 'active');
    assert.ok(jump.ok, jump.reason);
    assert.equal(h.session.status('grafton-mission'), 'active');
    assert.equal(h.director.runtime.eventStatus('event-2'), beforeEvent2, '前跳不重播序幕战斗');
    if (beforeEvent2 === 'idle') {
      // 直接放到区域上再走正式触发，避免被静态起点留下的路障挡住。
      const event2 = h.session.campaign.events.find(event => event.id === 'event-2')!;
      const map = headlessContent.maps.get(event2.map!)!;
      h.session.applyStoryCommands([{ type: 'travel', destination: {
        map: event2.map!, x: event2.region!.x + 8, y: event2.region!.y + 8, facing: 'south',
      } }]);
      h.session.enterMap(map.id, map.questItemSpawns ?? [], map, map.enemySpawns);
      await h.idle();
      await h.region('event-2');
      assert.equal(h.session.status('quest-381'), 'ready');
    }
  } finally { h.director.dispose(); }
});
