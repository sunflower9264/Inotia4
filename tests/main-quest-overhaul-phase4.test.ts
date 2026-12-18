import assert from 'node:assert/strict';
import test from 'node:test';
import { moneyGain } from '../src/domain/economy.ts';
import type { StoryEvent } from '../src/domain/story-graph.ts';
import {
  findVisibleEntity,
  interactWith,
  type QuestHarness,
} from './support/quest-content-helpers.ts';
import { createStoryTestRuntime, loadOfficialQuestContent } from './support/story-test-runtime.ts';

const content = loadOfficialQuestContent();

function eventOf(id: string): StoryEvent {
  const found = content.campaign.events.find(event => event.id === id);
  assert.ok(found, `缺少剧情事件：${id}`);
  return found;
}

function seedCompletedEvents(h: QuestHarness, ...eventIds: string[]): void {
  h.session.adoptRuntime({
    ...h.session.runtimeState,
    completedEvents: [...new Set([...h.session.runtimeState.completedEvents, ...eventIds])],
  });
  h.director.runtime.restore(h.session.runtimeState);
}

function placeAt(h: QuestHarness, map: string, x: number, y: number): void {
  h.director.holdTriggers();
  h.placeAtDestination({ map, x, y, facing: 'south' });
  h.director.releaseTriggers();
}

function activate(h: QuestHarness, questId: string): void {
  h.session.questBook.forceAvailable(questId, true);
  assert.equal(h.session.accept(questId), true);
  h.session.questBook.forceAvailable(questId, false);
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

async function triggerEvent(h: QuestHarness, mapId: string, entityId: string, x: number, y: number): Promise<void> {
  placeAt(h, mapId, x, y);
  const entity = h.visibleEntities(mapId).find(entry => entry.id === entityId);
  assert.ok(entity, `地图 ${mapId} 缺少交互实体 ${entityId}`);
  await interactWith(h, entity);
}

async function deliver(h: QuestHarness, questId: string): Promise<void> {
  const quest = content.campaign.quests.find(entry => entry.id === questId)!;
  const place = quest.places?.ready;
  assert.ok(place && place.type === 'fixed');
  placeAt(h, place.map, place.x, place.y);
  const entity = findVisibleEntity(h, place.map, quest.delivery!, quest.deliveryCharacterId);
  await interactWith(h, entity);
}

function eventTrigger(eventId: string) {
  const event = eventOf(eventId);
  const place = event.place;
  assert.ok(place && place.type === 'fixed' && place.map, `${eventId} 缺少固定落点`);
  return { mapId: place.map, x: place.x, y: place.y };
}

async function runSingleEncounter(h: QuestHarness, questId: string, eventId: string, text: string) {
  const trigger = eventTrigger(eventId);
  await triggerEvent(h, trigger.mapId, `story-${eventId}`, trigger.x, trigger.y);
  assert.ok(activeEncounter(h, `${eventId}-battle`));
  await loseActiveEncounter(h, `${eventId}-battle`);
  assert.equal(h.session.status(questId), 'active');
  await triggerEvent(h, trigger.mapId, `story-${eventId}`, trigger.x, trigger.y);
  await winActiveEncounter(h, `${eventId}-battle`);
  assert.equal(h.session.status(questId), 'ready');
  assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes(text)));
}

test('Phase 4 / quest-274 易爆物品：营地夺药战直连原版 event-301 接 quest-275', async () => {
  const h = createStoryTestRuntime(content);
  try {
    assert.equal(h.session.isEnemyAvailable('snowfield-1-2c795118', 'enemy-chasers-chief-1'), true);
    activate(h, 'quest-274');
    assert.equal(h.session.isEnemyAvailable('snowfield-1-2c795118', 'enemy-chasers-chief-1'), false);
    const trigger = eventTrigger('event-p4-q274-camp');
    await triggerEvent(h, trigger.mapId, 'story-event-p4-q274-camp', trigger.x, trigger.y);
    assert.ok(activeEncounter(h, 'event-p4-q274-camp-battle'));
    await loseActiveEncounter(h, 'event-p4-q274-camp-battle');
    assert.equal(h.session.status('quest-274'), 'active');
    await triggerEvent(h, trigger.mapId, 'story-event-p4-q274-camp', trigger.x, trigger.y);
    await winActiveEncounter(h, 'event-p4-q274-camp-battle');
    assert.equal(h.session.status('quest-274'), 'completed');
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('防潮火药桶和一捆捆信号爆竹')));
    assert.equal(h.session.isEnemyAvailable('snowfield-1-2c795118', 'enemy-chasers-chief-1'), true);
    assert.ok(h.session.runtimeState.completedEvents.includes('event-301'));
    assert.equal(h.session.status('quest-275'), 'active');
    assert.deepEqual(h.session.rewardReceiptFor('quest-274'), { experience: 13730, money: moneyGain(580), items: [] });
    assert.deepEqual(h.log.errors, []);
  } finally { h.dispose(); }
});

test('Phase 4 / quest-285 艾尔凡的报答：机关室两波护法战并修正解毒魔法错译', async () => {
  const h = createStoryTestRuntime(content);
  try {
    seedCompletedEvents(h, 'event-321');
    activate(h, 'quest-285');
    const trigger = eventTrigger('event-p4-q285-guard');
    placeAt(h, trigger.mapId, trigger.x, trigger.y);
    const switchEntity = h.visibleEntities(trigger.mapId).find(entry => entry.actor === 'trigger-cb2455aa');
    assert.ok(switchEntity);
    await interactWith(h, switchEntity);
    assert.ok(activeEncounter(h, 'event-p4-q285-guard-wave1'));
    await winActiveEncounter(h, 'event-p4-q285-guard-wave1');
    assert.equal(h.session.status('quest-285'), 'active');
    assert.ok(activeEncounter(h, 'event-p4-q285-guard-wave2'));
    await winActiveEncounter(h, 'event-p4-q285-guard-wave2');
    assert.equal(h.session.status('quest-285'), 'ready');
    await deliver(h, 'quest-285');
    assert.equal(h.session.status('quest-285'), 'completed');
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('解除防御的魔法快结束了')));
    assert.ok(h.session.runtimeState.completedEvents.includes('event-476'));
    assert.equal(h.session.status('quest-286'), 'active');
    assert.deepEqual(h.session.rewardReceiptFor('quest-285'), { experience: 16450, money: moneyGain(690), items: [] });
    assert.deepEqual(h.log.errors, []);
  } finally { h.dispose(); }
});

test('Phase 4 / quest-289 多米尼克的报答：仓库毒蜘蛛单挑战（屏蔽原生精英并交接触发 event-327）', async () => {
  const h = createStoryTestRuntime(content);
  try {
    seedCompletedEvents(h, 'event-326');
    assert.equal(h.session.isEnemyAvailable('abyss-warehouse-806a3779', 'enemy-ancient-mutated-poison-spider-1'), true);
    activate(h, 'quest-289');
    assert.equal(h.session.isEnemyAvailable('abyss-warehouse-806a3779', 'enemy-ancient-mutated-poison-spider-1'), false);
    await runSingleEncounter(h, 'quest-289', 'event-p4-q289-spider', '回去找多米尼克');
    assert.equal(h.session.isEnemyAvailable('abyss-warehouse-806a3779', 'enemy-ancient-mutated-poison-spider-1'), true);
    await deliver(h, 'quest-289');
    assert.equal(h.session.status('quest-289'), 'completed');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-327'));
    assert.equal(h.session.status('quest-290'), 'active');
    assert.deepEqual(h.session.rewardReceiptFor('quest-289'), { experience: 16450, money: moneyGain(700), items: [] });
    assert.deepEqual(h.log.errors, []);
  } finally { h.dispose(); }
});

test('Phase 4 / quest-294 意外的友军：黄泉之关东关三贪兵堵截夺核战', async () => {
  const h = createStoryTestRuntime(content);
  try {
    activate(h, 'quest-294');
    await runSingleEncounter(h, 'quest-294', 'event-p4-q294-greedy', '都在这儿了。回去');
    await deliver(h, 'quest-294');
    assert.equal(h.session.status('quest-294'), 'completed');
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('咳咳咳...回来了')));
    assert.ok(h.session.runtimeState.completedEvents.includes('event-334'));
    assert.equal(h.session.status('quest-295'), 'active');
    assert.deepEqual(h.session.rewardReceiptFor('quest-294'), {
      experience: 16790, money: moneyGain(720), items: [{ item: 'guardian-foot-s-shoes', quantity: 1 }],
    });
    assert.deepEqual(h.log.errors, []);
  } finally { h.dispose(); }
});

test('Phase 4 / quest-307 寻找柴火和毛衣材料：门外双点急猎不限顺序，屏蔽原生地狱之幽灵火', async () => {
  const h = createStoryTestRuntime(content);
  try {
    seedCompletedEvents(h, 'event-341');
    assert.equal(h.session.isEnemyAvailable('eternal-snowy-forest-3-d519c1d9', 'enemy-hell-ghostfire-1'), true);
    activate(h, 'quest-307');
    assert.equal(h.session.isEnemyAvailable('eternal-snowy-forest-3-d519c1d9', 'enemy-hell-ghostfire-1'), false);
    const wolves = eventTrigger('event-p4-q307-wolves');
    await triggerEvent(h, wolves.mapId, 'story-event-p4-q307-wolves', wolves.x, wolves.y);
    await winActiveEncounter(h, 'event-p4-q307-wolves-battle');
    assert.equal(h.session.status('quest-307'), 'active');
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('还差火之结晶')));
    assert.equal(h.session.isEnemyAvailable('eternal-snowy-forest-3-d519c1d9', 'enemy-hell-ghostfire-1'), false);
    const fire = eventTrigger('event-p4-q307-ghostfire');
    await triggerEvent(h, fire.mapId, 'story-event-p4-q307-ghostfire', fire.x, fire.y);
    await winActiveEncounter(h, 'event-p4-q307-ghostfire-battle');
    assert.equal(h.session.status('quest-307'), 'ready');
    assert.equal(h.session.isEnemyAvailable('eternal-snowy-forest-3-d519c1d9', 'enemy-hell-ghostfire-1'), true);
    await deliver(h, 'quest-307');
    assert.equal(h.session.status('quest-307'), 'completed');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-342'));
    assert.equal(h.session.status('quest-317'), 'active');
    assert.deepEqual(h.session.rewardReceiptFor('quest-307'), { experience: 14920, money: moneyGain(620), items: [] });
    assert.deepEqual(h.log.errors, []);
  } finally { h.dispose(); }
});

test('Phase 4 / quest-311 频临崩溃：失忆之屋与孕育之屋双室攻坚并修正忘却之屋错字', async () => {
  const h = createStoryTestRuntime(content);
  try {
    seedCompletedEvents(h, 'event-357');
    activate(h, 'quest-311');
    const cup = eventTrigger('event-p4-q311-cup');
    await triggerEvent(h, cup.mapId, 'story-event-p4-q311-cup', cup.x, cup.y);
    await winActiveEncounter(h, 'event-p4-q311-cup-battle');
    assert.equal(h.session.status('quest-311'), 'active');
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('去失忆之屋')));
    const fragments = eventTrigger('event-p4-q311-fragments');
    await triggerEvent(h, fragments.mapId, 'story-event-p4-q311-fragments', fragments.x, fragments.y);
    await winActiveEncounter(h, 'event-p4-q311-fragments-battle');
    assert.equal(h.session.status('quest-311'), 'ready');
    await deliver(h, 'quest-311');
    assert.equal(h.session.status('quest-311'), 'completed');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-358'));
    assert.equal(h.session.status('quest-312'), 'active');
    assert.deepEqual(h.session.rewardReceiptFor('quest-311'), {
      experience: 17640, money: moneyGain(740),
      items: [{ item: 'supreme-weapon-scroll', quantity: 3 }, { item: 'supreme-armor-scroll', quantity: 3 }],
    });
    assert.deepEqual(h.log.errors, []);
  } finally { h.dispose(); }
});

test('Phase 4 / quest-314 难得的平稳：宁静平原单熊静默狩猎并接 event-363', async () => {
  const h = createStoryTestRuntime(content);
  try {
    seedCompletedEvents(h, 'event-362');
    activate(h, 'quest-314');
    await runSingleEncounter(h, 'quest-314', 'event-p4-q314-bear', '草坡上只有风声');
    await deliver(h, 'quest-314');
    assert.equal(h.session.status('quest-314'), 'completed');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-363'));
    assert.equal(h.session.status('quest-315'), 'active');
    assert.deepEqual(h.session.rewardReceiptFor('quest-314'), { experience: 17980, money: moneyGain(750), items: [] });
    assert.deepEqual(h.log.errors, []);
  } finally { h.dispose(); }
});

test('Phase 4 / quest-317 被弄坏的桥：顺路取梁木再打桥头护工战，直连 event-343', async () => {
  const h = createStoryTestRuntime(content);
  try {
    seedCompletedEvents(h, 'event-342');
    activate(h, 'quest-317');
    const wood = eventTrigger('event-p4-q317-wood');
    await triggerEvent(h, wood.mapId, 'story-event-p4-q317-wood', wood.x, wood.y);
    assert.equal(h.session.status('quest-317'), 'active');
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('这根木心实')));
    const bridge = eventTrigger('event-p4-q317-bridge');
    await triggerEvent(h, bridge.mapId, 'story-event-p4-q317-bridge', bridge.x, bridge.y);
    assert.ok(activeEncounter(h, 'event-p4-q317-bridge-battle'));
    await winActiveEncounter(h, 'event-p4-q317-bridge-battle');
    assert.equal(h.session.status('quest-317'), 'ready');
    await deliver(h, 'quest-317');
    assert.equal(h.session.status('quest-317'), 'completed');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-343'));
    assert.equal(h.session.status('quest-318'), 'active');
    assert.deepEqual(h.session.rewardReceiptFor('quest-317'), { experience: 14920, money: moneyGain(620), items: [] });
    assert.deepEqual(h.log.errors, []);
  } finally { h.dispose(); }
});
