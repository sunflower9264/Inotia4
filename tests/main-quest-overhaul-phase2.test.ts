import assert from 'node:assert/strict';
import test from 'node:test';
import type { CharacterStatsCatalog } from '../src/domain/character-stats.ts';
import { moneyGain } from '../src/domain/economy.ts';
import type { Session } from '../src/domain/session.ts';
import type { StoryEvent } from '../src/domain/story-graph.ts';
import {
  findVisibleEntity,
  interactWith,
  verifyNoDoubleCompleteAndSaveRoundtrip,
  type QuestHarness,
} from './support/quest-content-helpers.ts';
import { createStoryTestRuntime, loadOfficialQuestContent } from './support/story-test-runtime.ts';

const content = loadOfficialQuestContent();

function eventOf(id: string): StoryEvent {
  const found = content.campaign.events.find(event => event.id === id);
  assert.ok(found, `缺少剧情事件：${id}`);
  return found;
}

function placeAt(h: QuestHarness, map: string, x: number, y: number): void {
  h.director.holdTriggers();
  h.placeAtDestination({ map, x, y, facing: 'south' });
  h.director.releaseTriggers();
}

function seedCompletedEvents(h: QuestHarness, ...eventIds: string[]): void {
  h.session.adoptRuntime({
    ...h.session.runtimeState,
    completedEvents: [...new Set([...h.session.runtimeState.completedEvents, ...eventIds])],
  });
  h.director.runtime.restore(h.session.runtimeState);
}

function activeEncounter(h: QuestHarness, encounterId: string) {
  return h.session.storyWorld.activeEncounters.find(
    enc => enc.definitionId === encounterId || enc.id.endsWith(`:${encounterId}`),
  );
}

async function loseActiveEncounter(h: QuestHarness, encounterId: string): Promise<void> {
  const enc = activeEncounter(h, encounterId);
  assert.ok(enc, `未找到激活遭遇战：${encounterId}`);
  await h.director.encounterResult(enc.id, 'lost', `test-loss:${enc.id}`);
  await h.settle();
}

async function winActiveEncounter(h: QuestHarness, encounterId: string): Promise<void> {
  const enc = activeEncounter(h, encounterId);
  assert.ok(enc, `未找到激活遭遇战：${encounterId}`);
  for (const spawn of enc.spawns) {
    h.session.enemyDefeated({
      id: `${enc.id}:${spawn.id}`,
      enemyId: spawn.enemyId,
      map: enc.map,
      x: spawn.x,
      y: spawn.y,
      respawn: false,
    });
  }
  await h.director.encounterResult(enc.id, 'won', `test-win:${enc.id}`);
  await h.settle();
}

function totalExperience(session: Session, stats: CharacterStatsCatalog): number {
  const player = session.hero!.player;
  let total = player.experience;
  for (let level = 1; level < player.level; level++) {
    total += stats.experience[level - 1] ?? 0;
  }
  return total;
}

test('Phase 2 / quest-102 雷顿的委托：封存药匣守匣战（败退可重打，零掉落要求，胜后交付触发 event-158）', async () => {
  const h = createStoryTestRuntime(content);
  try {
    seedCompletedEvents(h, 'event-157');
    h.session.questBook.forceAvailable('quest-102', true);
    placeAt(h, 'shadow-warehouse-364a26cb', 136, 184);
    const leiden = findVisibleEntity(h, 'shadow-warehouse-364a26cb', 'story-leiden-the-alchemist-599a73ef', 'npc-322');
    await interactWith(h, leiden);
    h.session.questBook.forceAvailable('quest-102', false);

    assert.equal(h.session.status('quest-102'), 'active');
    assert.ok(h.log.dialogues.some(d => d.text.includes('位置说清楚。等着。')));
    assert.equal(h.session.questItemRemaining('quest-102', 'contaminated-cactus'), 0);
    assert.equal(h.session.questItemRemaining('quest-102', 'black-giant-maggot-eggs'), 0);
    assert.equal(h.session.questItemRemaining('quest-102', 'phantom-soul-stone'), 0);

    placeAt(h, 'closed-dungeon-2-563efc16', 520, 488);
    const box = h.selectInteractionTargetAt('closed-dungeon-2-563efc16', { x: 520, y: 488 });
    assert.equal(box?.entity.id, 'story-p2-q102-reagent-box');
    await interactWith(h, box.entity);
    assert.ok(activeEncounter(h, 'p2-q102-reagent-box-battle'));
    await loseActiveEncounter(h, 'p2-q102-reagent-box-battle');
    assert.equal(h.session.status('quest-102'), 'active');

    const boxRetry = h.selectInteractionTargetAt('closed-dungeon-2-563efc16', { x: 520, y: 488 });
    assert.equal(boxRetry?.entity.id, 'story-p2-q102-reagent-box');
    await interactWith(h, boxRetry.entity);
    await winActiveEncounter(h, 'p2-q102-reagent-box-battle');
    assert.equal(h.session.status('quest-102'), 'ready');
    assert.ok(h.log.dialogues.some(d => d.text.includes('这股腐臭味，不像是给铠甲注魔用的')));

    placeAt(h, 'shadow-warehouse-364a26cb', 136, 184);
    const leidenDeliver = findVisibleEntity(h, 'shadow-warehouse-364a26cb', 'story-leiden-the-alchemist-599a73ef', 'npc-322');
    await interactWith(h, leidenDeliver);

    assert.equal(h.session.status('quest-102'), 'completed');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-158'));
    assert.deepEqual(h.session.rewardReceiptFor('quest-102'), { experience: 7950, money: moneyGain(365), items: [] });
    await verifyNoDoubleCompleteAndSaveRoundtrip(h, 'quest-102', 'shadow-warehouse-364a26cb', leidenDeliver, []);
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});

test('Phase 2 / quest-105 打通地下训练场的路：出口封锁战（屏蔽原生头领防双头领、败退不出死循环、胜后触发 event-160）', async () => {
  const h = createStoryTestRuntime(content);
  try {
    h.session.applyStoryCommands([{ type: 'flag', flag: 'story:state:ch1-barricade-cleared', value: true }]);
    seedCompletedEvents(h, 'event-159');
    assert.equal(h.session.isEnemyAvailable('shadow-training-dungeon-2-a6b8293b', 'enemy-boss-skeleton-1'), true);

    h.session.questBook.forceAvailable('quest-105', true);
    placeAt(h, 'shadow-training-dungeon-2-a6b8293b', 120, 264);
    const leader = findVisibleEntity(h, 'shadow-training-dungeon-2-a6b8293b', 'trainees-leader-324', 'npc-324');
    await interactWith(h, leader);
    h.session.questBook.forceAvailable('quest-105', false);

    assert.equal(h.session.status('quest-105'), 'active');
    assert.ok(h.log.dialogues.some(d => d.text.includes('守好伤员。我去把堵路的清了。')));
    assert.equal(h.session.isEnemyAvailable('shadow-training-dungeon-2-a6b8293b', 'enemy-boss-skeleton-1'), false);

    placeAt(h, 'shadow-training-dungeon-2-a6b8293b', 408, 328);
    const entered = await h.stepWorldTriggersAt('shadow-training-dungeon-2-a6b8293b', { x: 440, y: 328 });
    assert.equal(entered?.eventId, 'event-p2-q105-blockade');
    await h.settle();
    assert.ok(activeEncounter(h, 'p2-q105-blockade-battle'));
    await loseActiveEncounter(h, 'p2-q105-blockade-battle');
    assert.equal(h.session.status('quest-105'), 'active');

    const stayed = await h.stepWorldTriggersAt('shadow-training-dungeon-2-a6b8293b', { x: 440, y: 328 });
    assert.equal(stayed, null);
    assert.equal(activeEncounter(h, 'p2-q105-blockade-battle'), undefined);

    await h.stepWorldTriggersAt('shadow-training-dungeon-2-a6b8293b', { x: 408, y: 328 });
    const reEntered = await h.stepWorldTriggersAt('shadow-training-dungeon-2-a6b8293b', { x: 440, y: 328 });
    assert.equal(reEntered?.eventId, 'event-p2-q105-blockade');
    await h.settle();
    await winActiveEncounter(h, 'p2-q105-blockade-battle');
    assert.equal(h.session.status('quest-105'), 'ready');
    assert.ok(h.log.dialogues.some(d => d.text.includes('堵路的清干净了。回去带他们撤。')));

    placeAt(h, 'shadow-training-dungeon-2-a6b8293b', 120, 264);
    const leaderDeliver = findVisibleEntity(h, 'shadow-training-dungeon-2-a6b8293b', 'trainees-leader-324', 'npc-324');
    await interactWith(h, leaderDeliver);

    assert.equal(h.session.status('quest-105'), 'completed');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-160'));
    assert.equal(h.session.isEnemyAvailable('shadow-training-dungeon-2-a6b8293b', 'enemy-boss-skeleton-1'), true);
    assert.deepEqual(h.session.rewardReceiptFor('quest-105'), { experience: 8120, money: moneyGain(320), items: [] });
    await verifyNoDoubleCompleteAndSaveRoundtrip(h, 'quest-105', 'shadow-training-dungeon-2-a6b8293b', leaderDeliver, []);
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});

test('Phase 2 / quest-109 降灵术的材料：赤草林地兽群伏击（零掉落收集，胜后交付触发 event-164）', async () => {
  const h = createStoryTestRuntime(content);
  try {
    seedCompletedEvents(h, 'event-162');
    h.session.applyStoryCommands([
      {
        type: 'world',
        command: {
          kind: 'encounter',
          encounter: {
            id: 'event-162-battle',
            map: 'leiden-s-house-42b05b3c',
            status: 'won',
            spawns: [{ id: 's0', enemyId: 'enemy-berkel-dispatch-soldier-1', x: 104, y: 216 }],
          },
        },
      },
    ]);
    placeAt(h, 'leiden-s-house-42b05b3c', 56, 328);
    await h.director.notify('battle', 'event-162-battle', 'leiden-s-house-42b05b3c');
    await h.settle();

    assert.equal(h.session.status('quest-109'), 'active');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-163'));
    assert.ok(h.log.dialogues.some(d => d.text.includes('赤草主根') && d.text.includes('狼心')));
    assert.equal(h.session.questItemRemaining('quest-109', 'red-herbs'), 0);

    placeAt(h, 'hanun-forest-3-3a1017a4', 136, 104);
    const herb = h.selectInteractionTargetAt('hanun-forest-3-3a1017a4', { x: 136, y: 104 });
    assert.equal(herb?.entity.id, 'story-p2-q109-crimson-herb');
    await interactWith(h, herb.entity);
    await loseActiveEncounter(h, 'p2-q109-crimson-herb-battle');
    assert.equal(h.session.status('quest-109'), 'active');

    const herbRetry = h.selectInteractionTargetAt('hanun-forest-3-3a1017a4', { x: 136, y: 104 });
    assert.equal(herbRetry?.entity.id, 'story-p2-q109-crimson-herb');
    await interactWith(h, herbRetry.entity);
    await winActiveEncounter(h, 'p2-q109-crimson-herb-battle');
    assert.equal(h.session.status('quest-109'), 'ready');

    placeAt(h, 'leiden-s-house-42b05b3c', 152, 232);
    const portia = findVisibleEntity(h, 'leiden-s-house-42b05b3c', 'portia', 'npc-54');
    await interactWith(h, portia);

    assert.equal(h.session.status('quest-109'), 'completed');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-164'));
    assert.deepEqual(h.session.rewardReceiptFor('quest-109'), { experience: 8460, money: moneyGain(340), items: [] });
    await verifyNoDoubleCompleteAndSaveRoundtrip(h, 'quest-109', 'leiden-s-house-42b05b3c', portia, []);
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});

test('Phase 2 / quest-117 怪人的剑：神秘之泉银狼护矿战（屏蔽原生银狼防双怪，胜后交付触发 event-99 与复活卷轴）', async () => {
  const h = createStoryTestRuntime(content);
  try {
    seedCompletedEvents(h, 'event-97');
    h.session.questBook.forceProgress('quest-116', { status: 'ready', cycle: 1, completedCycles: 0, goals: {} });
    placeAt(h, 'hwagan-canyon-2-c2fa2ee1', 664, 168);
    h.session.complete('quest-116');
    await h.settle();

    assert.equal(h.session.status('quest-117'), 'active');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-98'));
    assert.ok(h.log.dialogues.some(d => d.text.includes('高纯钛金母矿')));
    assert.equal(h.session.isEnemyAvailable('hwagan-canyon-3-3ce58aef', 'enemy-legendary-silverwolf-1'), false);
    assert.equal(h.session.questItemRemaining('quest-117', 'orichalcum'), 0);

    placeAt(h, 'hwagan-canyon-3-3ce58aef', 616, 168);
    const vein = h.selectInteractionTargetAt('hwagan-canyon-3-3ce58aef', { x: 616, y: 168 });
    assert.equal(vein?.entity.id, 'story-p2-q117-orichalcum-vein');
    await interactWith(h, vein.entity);
    await loseActiveEncounter(h, 'p2-q117-silverwolf-battle');
    assert.equal(h.session.status('quest-117'), 'active');

    const veinRetry = h.selectInteractionTargetAt('hwagan-canyon-3-3ce58aef', { x: 616, y: 168 });
    assert.equal(veinRetry?.entity.id, 'story-p2-q117-orichalcum-vein');
    await interactWith(h, veinRetry.entity);
    await winActiveEncounter(h, 'p2-q117-silverwolf-battle');
    assert.equal(h.session.status('quest-117'), 'ready');

    placeAt(h, 'stranger-s-house-b201c183', 216, 152);
    const kaysar = findVisibleEntity(h, 'stranger-s-house-b201c183', 'story-stranger-of-hwagan-b390b261', 'npc-288');
    await interactWith(h, kaysar);

    assert.equal(h.session.status('quest-117'), 'completed');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-99'));
    assert.equal(h.session.isEnemyAvailable('hwagan-canyon-3-3ce58aef', 'enemy-legendary-silverwolf-1'), true);
    assert.deepEqual(h.session.rewardReceiptFor('quest-117'), {
      experience: 4720,
      money: moneyGain(0),
      items: [{ item: 'resurrection-scroll', quantity: 2 }],
    });
    await verifyNoDoubleCompleteAndSaveRoundtrip(h, 'quest-117', 'stranger-s-house-b201c183', kaysar, [['resurrection-scroll', 2]]);
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});

test('Phase 2 / quest-119 装扮成骨之兽人：沼泥熊巢战（保留 event-104/105 哨所拦路，胜后泉水触发 event-103）', async () => {
  const h = createStoryTestRuntime(content);
  try {
    h.session.questBook.forceProgress('quest-118', { status: 'completed', cycle: 1, completedCycles: 1, goals: {} });
    placeAt(h, 'bone-orc-district-1-e7b02a4c', 488, 504);
    await h.director.enterRegion('event-102', 'bone-orc-district-1-e7b02a4c');
    await h.settle();

    assert.equal(h.session.status('quest-119'), 'active');
    assert.ok(h.log.dialogues.some(d => d.text.includes('完整的巨熊头骨与沼泥')));
    assert.equal(h.session.questItemRemaining('quest-119', 'whiffy-mud'), 0);

    placeAt(h, 'bone-orc-district-1-e7b02a4c', 328, 264);
    await h.director.enterRegion('event-104', 'bone-orc-district-1-e7b02a4c');
    await h.settle();
    assert.ok(h.session.runtimeState.completedEvents.includes('event-104'));

    placeAt(h, 'bone-orc-district-1-e7b02a4c', 168, 568);
    const den = findVisibleEntity(h, 'bone-orc-district-1-e7b02a4c', 'story-pit-ea8e757e');
    assert.equal(den.id, 'p2-q119-bear-den');
    await interactWith(h, den);
    await loseActiveEncounter(h, 'p2-q119-bear-den-battle');
    assert.equal(h.session.status('quest-119'), 'active');

    const denRetry = findVisibleEntity(h, 'bone-orc-district-1-e7b02a4c', 'story-pit-ea8e757e');
    await interactWith(h, denRetry);
    await winActiveEncounter(h, 'p2-q119-bear-den-battle');
    assert.equal(h.session.status('quest-119'), 'ready');

    placeAt(h, 'bone-orc-district-1-e7b02a4c', 328, 264);
    await h.director.enterRegion('event-105', 'bone-orc-district-1-e7b02a4c');
    await h.settle();
    assert.ok(h.session.runtimeState.completedEvents.includes('event-105'));

    seedCompletedEvents(h, 'event-101');
    placeAt(h, 'bone-orc-district-1-e7b02a4c', 680, 152);
    const spring = findVisibleEntity(h, 'bone-orc-district-1-e7b02a4c', 'story-clear-spring-waters-d6162db3', 'npc-289');
    await interactWith(h, spring);

    assert.equal(h.session.status('quest-119'), 'completed');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-103'));
    assert.equal(h.session.status('quest-120'), 'ready');
    assert.deepEqual(h.session.rewardReceiptFor('quest-119'), { experience: 4890, money: moneyGain(180), items: [] });
    await verifyNoDoubleCompleteAndSaveRoundtrip(h, 'quest-119', 'bone-orc-district-1-e7b02a4c', spring, []);
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});

test('Phase 2 / quest-175 肉身的碎片 & quest-176 灵魂碎片：双容器前守器试炼战与原版过场串联', async () => {
  const h = createStoryTestRuntime(content);
  try {
    placeAt(h, 'eldorn-forest-3-6672bfd8', 296, 184);
    h.session.questBook.forceProgress('quest-224', {
      status: 'ready',
      cycle: 1,
      completedCycles: 0,
      goals: { objective: 1, 'objective-1': 1, 'objective-2': 4 },
    });
    await h.director.notify('quest', undefined, 'eldorn-forest-3-6672bfd8');
    await h.settle();
    assert.ok(h.session.runtimeState.completedEvents.includes('event-198'));
    assert.equal(h.session.status('quest-175'), 'active');
    assert.equal(h.session.questItemRemaining('quest-175', 'flesh-fragment'), 0);

    placeAt(h, 'eternal-world-1-0d80e2c5', 136, 232);
    await h.director.enterRegion('event-p2-q175-flesh-guard', 'eternal-world-1-0d80e2c5');
    await h.settle();
    assert.ok(h.log.dialogues.some(d => d.text.includes('想吞掉我的躯壳？……先问过我的刀。')));
    await loseActiveEncounter(h, 'p2-q175-flesh-guard-battle');
    assert.equal(h.session.status('quest-175'), 'active');

    await h.director.enterRegion('event-p2-q175-flesh-guard', 'eternal-world-1-0d80e2c5');
    await h.settle();
    await winActiveEncounter(h, 'p2-q175-flesh-guard-battle');
    assert.equal(h.session.status('quest-175'), 'ready');

    placeAt(h, 'eternal-world-1-0d80e2c5', 168, 184);
    const fleshBowl = findVisibleEntity(h, 'eternal-world-1-0d80e2c5', 'bowl-of-flesh-8437464e', 'npc-365');
    await interactWith(h, fleshBowl);
    assert.equal(h.session.status('quest-175'), 'completed');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-199'));
    assert.deepEqual(h.session.rewardReceiptFor('quest-175'), { experience: 11860, money: moneyGain(480), items: [] });

    placeAt(h, 'eternal-world-1-0d80e2c5', 120, 8);
    await h.director.enterRegion('event-200', 'eternal-world-1-0d80e2c5');
    await h.settle();
    assert.equal(h.session.status('quest-176'), 'active');
    assert.equal(h.session.questItemRemaining('quest-176', 'soul-fragment'), 0);

    placeAt(h, 'eternal-world-2-5661fabf', 392, 312);
    await h.director.enterRegion('event-p2-q176-soul-guard', 'eternal-world-2-5661fabf');
    await h.settle();
    await loseActiveEncounter(h, 'p2-q176-soul-guard-battle');
    assert.equal(h.session.status('quest-176'), 'active');

    await h.director.enterRegion('event-p2-q176-soul-guard', 'eternal-world-2-5661fabf');
    await h.settle();
    await winActiveEncounter(h, 'p2-q176-soul-guard-battle');
    assert.equal(h.session.status('quest-176'), 'ready');
    assert.ok(h.log.dialogues.some(d => d.text.includes('……还差最后一个容器。我说过会回去找她。')));

    placeAt(h, 'eternal-world-2-5661fabf', 392, 264);
    const soulBowl = findVisibleEntity(h, 'eternal-world-2-5661fabf', 'bowl-of-soul-63903c00', 'npc-366');
    await interactWith(h, soulBowl);
    assert.equal(h.session.status('quest-176'), 'completed');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-201'));
    assert.equal(h.session.status('quest-177'), 'active');
    assert.deepEqual(h.session.rewardReceiptFor('quest-176'), { experience: 11860, money: moneyGain(480), items: [] });
    await verifyNoDoubleCompleteAndSaveRoundtrip(h, 'quest-176', 'eternal-world-2-5661fabf', soulBowl, []);
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});

test('Phase 2 / quest-183 野草莓：莓丛护摘战（败退重打，胜后交艾丽恩触发 event-208）', async () => {
  const h = createStoryTestRuntime(content);
  try {
    h.session.questBook.forceProgress('quest-179', { status: 'active', cycle: 1, completedCycles: 0, goals: {} });
    placeAt(h, 'eldorn-forest-clearings-9c7ba488', 232, 376);
    await h.director.enterRegion('event-206', 'eldorn-forest-clearings-9c7ba488');
    await h.settle();
    await winActiveEncounter(h, 'event-206-battle');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-207'));
    assert.equal(h.session.status('quest-183'), 'active');
    assert.equal(h.session.questItemRemaining('quest-183', 'raspberries'), 0);

    placeAt(h, 'eldorn-forest-4-280f2bf7', 632, 536);
    const bush = findVisibleEntity(h, 'eldorn-forest-4-280f2bf7', 'enemy-bush-1');
    assert.equal(bush.id, 'p2-q183-berry-bush');
    await interactWith(h, bush);
    assert.ok(h.log.dialogues.some(d => d.text.includes('……就为了几颗野草莓，还真麻烦。')));
    await loseActiveEncounter(h, 'p2-q183-berry-bush-battle');
    assert.equal(h.session.status('quest-183'), 'active');

    const bushRetry = findVisibleEntity(h, 'eldorn-forest-4-280f2bf7', 'enemy-bush-1');
    await interactWith(h, bushRetry);
    await winActiveEncounter(h, 'p2-q183-berry-bush-battle');
    assert.equal(h.session.status('quest-183'), 'ready');
    assert.ok(h.log.dialogues.some(d => d.text.includes('够那小丫头吃一顿了。送完就动身。')));

    placeAt(h, 'eldorn-forest-clearings-9c7ba488', 264, 264);
    const elrien = findVisibleEntity(h, 'eldorn-forest-clearings-9c7ba488', 'story-yirien-27c6ae81', 'npc-372');
    await interactWith(h, elrien);

    assert.equal(h.session.status('quest-183'), 'completed');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-208'));
    assert.equal(h.session.status('quest-184'), 'active');
    assert.deepEqual(h.session.rewardReceiptFor('quest-183'), { experience: 12200, money: moneyGain(500), items: [] });
    await verifyNoDoubleCompleteAndSaveRoundtrip(h, 'quest-183', 'eldorn-forest-clearings-9c7ba488', elrien, []);
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});

test('Phase 2 / quest-188 黑帽盗贼团根据地的战斗：紧接 event-212 落点不误触，败退重打，胜后直连 event-213', async () => {
  const h = createStoryTestRuntime(content);
  try {
    h.session.questBook.forceAvailable('quest-187', true);
    assert.equal(h.session.accept('quest-187'), true);
    h.session.questBook.forceAvailable('quest-187', false);
    seedCompletedEvents(h, 'event-211');
    placeAt(h, 'rinoen-forest-4e3bc80a', 520, 8);
    await h.director.enterRegion('event-212', 'rinoen-forest-4e3bc80a');
    await h.settle();

    assert.ok(h.session.runtimeState.completedEvents.includes('event-212'));
    assert.equal(h.session.status('quest-188'), 'active');
    assert.equal(h.session.storyWorld.currentLocation?.map, 'blackhoods-hideout-86afa206');
    assert.equal(activeEncounter(h, 'event-p2-q188-ambush-battle'), undefined);
    assert.equal(h.session.isEnemyAvailable('blackhoods-hideout-86afa206', 'enemy-blackhood-thieves-2'), false);

    await h.director.enterRegion('event-p2-q188-ambush', 'blackhoods-hideout-86afa206');
    await h.settle();
    await loseActiveEncounter(h, 'event-p2-q188-ambush-battle');
    assert.equal(h.session.status('quest-188'), 'active');

    await h.director.enterRegion('event-p2-q188-ambush', 'blackhoods-hideout-86afa206');
    await h.settle();
    await winActiveEncounter(h, 'event-p2-q188-ambush-battle');

    assert.ok(h.session.runtimeState.completedEvents.includes('event-213'));
    assert.equal(h.session.status('quest-188'), 'completed');
    assert.equal(h.session.status('quest-210'), 'active');
    assert.deepEqual(h.session.rewardReceiptFor('quest-188'), { experience: 12220, money: moneyGain(510), items: [] });
    assert.equal(h.session.isEnemyAvailable('blackhoods-hideout-86afa206', 'enemy-blackhood-thieves-2'), true);
    const { restored } = h.roundtripSaveLoad();
    try {
      assert.equal(restored.session.status('quest-188'), 'completed');
    } finally {
      restored.dispose();
    }
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});

test('Phase 2 / quest-196 蝎子地狱：event-226 → 毒蝎主力突围战（败退重打） → event-424/227/228/229 连贯接通', async () => {
  const h = createStoryTestRuntime(content);
  try {
    h.session.questBook.forceAvailable('quest-195', true);
    assert.equal(h.session.accept('quest-195'), true);
    h.session.questBook.forceAvailable('quest-195', false);
    placeAt(h, 'maze-of-death-1-516dea72', 104, 24);
    await h.director.enterRegion('event-226', 'maze-of-death-1-516dea72');
    await h.settle();

    assert.equal(h.session.status('quest-196'), 'active');
    await h.director.enterRegion('event-p2-q196-ambush', 'maze-of-death-2-6cf130f6');
    await h.settle();
    assert.equal(h.session.isEnemyAvailable('maze-of-death-2-6cf130f6', 'enemy-arnen-s-poisonous-scorpion-1'), false);
    await loseActiveEncounter(h, 'event-p2-q196-ambush-battle');
    assert.equal(h.session.status('quest-196'), 'active');
    assert.equal(h.session.isEnemyAvailable('maze-of-death-2-6cf130f6', 'enemy-arnen-s-poisonous-scorpion-1'), true);

    await h.director.enterRegion('event-p2-q196-ambush', 'maze-of-death-2-6cf130f6');
    await h.settle();
    await winActiveEncounter(h, 'event-p2-q196-ambush-battle');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-424'));
    assert.equal(h.session.status('quest-196'), 'ready');

    placeAt(h, 'maze-of-death-4-d1ddaa6a', 120, 280);
    await h.director.enterRegion('event-227', 'maze-of-death-4-d1ddaa6a');
    await h.settle();
    await winActiveEncounter(h, 'event-227-battle');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-228'));

    placeAt(h, 'piolren-meadows-6-24b3a457', 216, 520);
    await h.director.enterRegion('event-229', 'piolren-meadows-6-24b3a457');
    await h.settle();

    assert.equal(h.session.status('quest-196'), 'completed');
    assert.equal(h.session.status('quest-197'), 'active');
    assert.deepEqual(h.session.rewardReceiptFor('quest-196'), { experience: 9650, money: moneyGain(370), items: [] });
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});

async function setupQuest197(): Promise<QuestHarness> {
  const h = createStoryTestRuntime(content);
  h.director.holdTriggers();
  h.session.questBook.forceAvailable('quest-196', true);
  assert.equal(h.session.accept('quest-196'), true);
  h.session.questBook.forceAvailable('quest-196', false);
  const st = h.session.questBook.state('quest-196')!;
  h.session.questBook.forceProgress('quest-196', { ...st, status: 'ready' });
  h.placeAtDestination({ map: 'piolren-meadows-6-24b3a457', x: 216, y: 520, facing: 'south' });
  h.director.releaseTriggers();
  assert.equal(await h.fireStoryEvent(eventOf('event-229')), true);
  assert.equal(h.session.status('quest-197'), 'active');
  return h;
}

test('Phase 2 / quest-197 解毒剂的材料（顺序 A）：先古井打水（2134 EXP）再败退重打蓝毒蛛 → 立即就绪 → 交付扣水接 event-230', async () => {
  const h = await setupQuest197();
  try {
    assert.equal(h.session.questItemRemaining('quest-197', 'supplejack-roots'), 0);
    assert.equal(h.session.questItemRemaining('quest-197', 'blue-bushspider-s-fangs'), 0);

    placeAt(h, 'takal-woods-51810b26', 616, 344);
    const well = findVisibleEntity(h, 'takal-woods-51810b26', 'well-dc439825', 'npc-137');
    const expBefore = totalExperience(h.session, content.stats);
    const popupsBefore = h.log.popups.length;
    await interactWith(h, well);

    assert.ok(h.session.runtimeState.completedEvents.includes('event-quest-198-well'));
    assert.equal(h.session.itemCount('pure-water'), 1);
    assert.equal(totalExperience(h.session, content.stats) - expBefore, 2134);
    assert.equal(h.log.popups.length, popupsBefore);
    assert.equal(h.session.status('quest-197'), 'active');

    placeAt(h, 'takal-woods-51810b26', 616, 88);
    const rootProp = findVisibleEntity(h, 'takal-woods-51810b26', 'enemy-bush-1');
    await interactWith(h, rootProp);
    await loseActiveEncounter(h, 'event-p2-q197-spiders-battle');
    assert.equal(h.session.flags.has('p2-q197-root-secured'), false);
    assert.equal(h.session.status('quest-197'), 'active');

    const rootRetry = findVisibleEntity(h, 'takal-woods-51810b26', 'enemy-bush-1');
    await interactWith(h, rootRetry);
    await winActiveEncounter(h, 'event-p2-q197-spiders-battle');

    assert.equal(h.session.flags.has('p2-q197-root-secured'), true);
    assert.equal(h.session.status('quest-197'), 'ready');
    assert.equal(h.session.runtimeState.completedEvents.includes('event-p2-q197-well-ready'), false);

    placeAt(h, 'piolren-meadows-6-24b3a457', 408, 584);
    const medic = findVisibleEntity(h, 'piolren-meadows-6-24b3a457', 'story-chasers-medic-2d56c4c6', 'npc-418');
    await interactWith(h, medic);

    assert.equal(h.session.status('quest-197'), 'completed');
    assert.equal(h.session.itemCount('pure-water'), 0);
    assert.ok(h.session.runtimeState.completedEvents.includes('event-230'));
    assert.deepEqual(h.session.rewardReceiptFor('quest-197'), {
      experience: 9650,
      money: moneyGain(390),
      items: [{ item: 'healing-potion-m', quantity: 5 }],
    });
    await verifyNoDoubleCompleteAndSaveRoundtrip(h, 'quest-197', 'piolren-meadows-6-24b3a457', medic, [['healing-potion-m', 5]]);
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});

test('Phase 2 / quest-197 解毒剂的材料（顺序 B）：先击败蓝毒蛛再古井打水 → 自动触发 event-p2-q197-well-ready → 交付扣水接 event-230', async () => {
  const h = await setupQuest197();
  try {
    placeAt(h, 'takal-woods-51810b26', 616, 88);
    const rootProp = findVisibleEntity(h, 'takal-woods-51810b26', 'enemy-bush-1');
    await interactWith(h, rootProp);
    await winActiveEncounter(h, 'event-p2-q197-spiders-battle');

    assert.equal(h.session.flags.has('p2-q197-root-secured'), true);
    assert.equal(h.session.status('quest-197'), 'active');
    assert.ok(h.log.dialogues.some(d => d.text === '毒囊和药根到手了。再去古井打一桶水就能回营。'));

    placeAt(h, 'takal-woods-51810b26', 616, 344);
    const well = findVisibleEntity(h, 'takal-woods-51810b26', 'well-dc439825', 'npc-137');
    const expBefore = totalExperience(h.session, content.stats);
    await interactWith(h, well);

    assert.ok(h.session.runtimeState.completedEvents.includes('event-quest-198-well'));
    assert.equal(totalExperience(h.session, content.stats) - expBefore, 2134);
    assert.equal(h.session.itemCount('pure-water'), 1);
    assert.ok(h.session.runtimeState.completedEvents.includes('event-p2-q197-well-ready'));
    assert.equal(h.session.status('quest-197'), 'ready');

    placeAt(h, 'piolren-meadows-6-24b3a457', 408, 584);
    const medic = findVisibleEntity(h, 'piolren-meadows-6-24b3a457', 'story-chasers-medic-2d56c4c6', 'npc-418');
    await interactWith(h, medic);

    assert.equal(h.session.status('quest-197'), 'completed');
    assert.equal(h.session.itemCount('pure-water'), 0);
    assert.ok(h.session.runtimeState.completedEvents.includes('event-230'));
    assert.deepEqual(h.session.rewardReceiptFor('quest-197'), {
      experience: 9650,
      money: moneyGain(390),
      items: [{ item: 'healing-potion-m', quantity: 5 }],
    });
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});
