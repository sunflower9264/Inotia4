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

async function runSingleEncounter(h: QuestHarness, questId: string, eventId: string, spawnName: string) {
  const trigger = eventTrigger(eventId);
  await triggerEvent(h, trigger.mapId, `story-${eventId}`, trigger.x, trigger.y);
  assert.ok(activeEncounter(h, `${eventId}-battle`));
  await loseActiveEncounter(h, `${eventId}-battle`);
  assert.equal(h.session.status(questId), 'active');
  await triggerEvent(h, trigger.mapId, `story-${eventId}`, trigger.x, trigger.y);
  await winActiveEncounter(h, `${eventId}-battle`);
  assert.equal(h.session.status(questId), 'ready');
  assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes(spawnName)));
}

test('Phase 3 / quest-215 治疗药的材料：泥塘三系混战（败退可重打，胜后交付触发 next 链接）', async () => {
  const h = createStoryTestRuntime(content);
  try {
    activate(h, 'quest-215');
    await runSingleEncounter(h, 'quest-215', 'event-p3-q215-marsh', '沼泽植物');
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('三样东西都在这片')));
    await deliver(h, 'quest-215');
    assert.equal(h.session.status('quest-215'), 'completed');
    assert.ok(h.log.dialogues.some(dialogue =>
      dialogue.text.includes('我先处理这三味药材') && dialogue.text.includes('眼球怪女王的魔力袋'),
    ));
    assert.deepEqual(h.session.rewardReceiptFor('quest-215'), { experience: 12540, money: moneyGain(515), items: [] });
    assert.equal(h.session.status('quest-216'), 'active');
    assert.deepEqual(h.log.errors, []);
  } finally { h.dispose(); }
});

test('Phase 3 / quest-237 寻找遗失的种子：洞穴护巢蝙蝠战并触发 event-271 接 quest-238', async () => {
  const h = createStoryTestRuntime(content);
  try {
    activate(h, 'quest-237');
    await runSingleEncounter(h, 'quest-237', 'event-p3-q237-bats', '蝙蝠');
    await deliver(h, 'quest-237');
    assert.equal(h.session.status('quest-237'), 'completed');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-271'));
    assert.equal(h.session.status('quest-238'), 'active');
    assert.deepEqual(h.session.rewardReceiptFor('quest-237'), { experience: 13050, money: moneyGain(540), items: [] });
    assert.deepEqual(h.log.errors, []);
  } finally { h.dispose(); }
});

test('Phase 3 / quest-238 第一个结界石：触碰结界石引兽破阵，交付触发原版 event-272', async () => {
  const h = createStoryTestRuntime(content);
  try {
    activate(h, 'quest-238');
    const event = eventOf('event-p3-q238-stone');
    assert.equal(event.near, 'enchanted-stone-9ecf10f5');
    placeAt(h, 'eternal-forest-bounds-1-ee91af66', 488, 72);
    const stone = findVisibleEntity(h, 'eternal-forest-bounds-1-ee91af66', 'enchanted-stone-9ecf10f5', 'npc-407');
    await interactWith(h, stone);
    assert.ok(activeEncounter(h, 'event-p3-q238-stone-battle'));
    await winActiveEncounter(h, 'event-p3-q238-stone-battle');
    assert.equal(h.session.status('quest-238'), 'ready');
    await interactWith(h, findVisibleEntity(h, 'eternal-forest-bounds-1-ee91af66', 'enchanted-stone-9ecf10f5', 'npc-407'));
    assert.equal(h.session.status('quest-238'), 'completed');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-272'));
    assert.equal(h.session.status('quest-239'), 'ready');
    assert.deepEqual(h.log.errors, []);
  } finally { h.dispose(); }
});

test('Phase 3 / quest-241 暗精灵的钥匙：精英亲卫单挑（屏蔽原生游荡精英并触发 next）', async () => {
  const h = createStoryTestRuntime(content);
  try {
    seedCompletedEvents(h, 'event-274');
    assert.equal(h.session.isEnemyAvailable('drow-s-soul-district-2-6eb82a4a', 'enemy-elite-drow-s-soul-1'), true);
    activate(h, 'quest-241');
    assert.equal(h.session.isEnemyAvailable('drow-s-soul-district-2-6eb82a4a', 'enemy-elite-drow-s-soul-1'), false);
    await runSingleEncounter(h, 'quest-241', 'event-p3-q241-elite', '枷锁断了');
    assert.equal(h.session.isEnemyAvailable('drow-s-soul-district-2-6eb82a4a', 'enemy-elite-drow-s-soul-1'), true);
    await deliver(h, 'quest-241');
    assert.equal(h.session.status('quest-241'), 'completed');
    assert.equal(h.session.status('quest-242'), 'active');
    assert.deepEqual(h.session.rewardReceiptFor('quest-241'), { experience: 13320, money: moneyGain(545), items: [] });
    assert.deepEqual(h.log.errors, []);
  } finally { h.dispose(); }
});

test('Phase 3 / quest-243 应急治疗：跨两图双点狩猎不限先后，屏蔽原生艾特林', async () => {
  const h = createStoryTestRuntime(content);
  try {
    seedCompletedEvents(h, 'event-265');
    assert.equal(h.session.isEnemyAvailable('white-valley-1-d6c55108', 'enemy-etherin-the-wing-slime-1'), true);
    activate(h, 'quest-243');
    assert.equal(h.session.isEnemyAvailable('white-valley-1-d6c55108', 'enemy-etherin-the-wing-slime-1'), false);
    const snakes = eventTrigger('event-p3-q243-snakes');
    await triggerEvent(h, snakes.mapId, 'story-event-p3-q243-snakes', snakes.x, snakes.y);
    await winActiveEncounter(h, 'event-p3-q243-snakes-battle');
    assert.equal(h.session.status('quest-243'), 'active');
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('还差艾特林的结晶')));
    const etherin = eventTrigger('event-p3-q243-etherin');
    await triggerEvent(h, etherin.mapId, 'story-event-p3-q243-etherin', etherin.x, etherin.y);
    await winActiveEncounter(h, 'event-p3-q243-etherin-battle');
    assert.equal(h.session.status('quest-243'), 'ready');
    assert.equal(h.session.isEnemyAvailable('white-valley-1-d6c55108', 'enemy-etherin-the-wing-slime-1'), true);
    await deliver(h, 'quest-243');
    assert.equal(h.session.status('quest-243'), 'completed');
    assert.equal(h.session.status('quest-244'), 'ready');
    assert.deepEqual(h.session.rewardReceiptFor('quest-243'), {
      experience: 14070, money: moneyGain(580), items: [{ item: 'new-cultstem-ring', quantity: 1 }],
    });
    assert.deepEqual(h.log.errors, []);
  } finally { h.dispose(); }
});

test('Phase 3 / quest-245 鲤鱼饼的材料1：南部双蜂巢战与交付触发 event-307', async () => {
  const h = createStoryTestRuntime(content);
  try {
    activate(h, 'quest-245');
    await runSingleEncounter(h, 'quest-245', 'event-p3-q245-wasphive', '获得了新鲜蜂蜜');
    await deliver(h, 'quest-245');
    assert.equal(h.session.status('quest-245'), 'completed');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-307'));
    assert.equal(h.session.status('quest-246'), 'active');
    assert.deepEqual(h.session.rewardReceiptFor('quest-245'), { experience: 14070, money: moneyGain(580), items: [] });
    assert.deepEqual(h.log.errors, []);
  } finally { h.dispose(); }
});

test('Phase 3 / quest-246 鲤鱼饼的材料2：冰弹乌龟单挑（屏蔽原生精英并交接触发 event-308）', async () => {
  const h = createStoryTestRuntime(content);
  try {
    assert.equal(h.session.isEnemyAvailable('ice-fortress-cde704d5', 'enemy-iceshell-turtle-1'), true);
    activate(h, 'quest-246');
    assert.equal(h.session.isEnemyAvailable('ice-fortress-cde704d5', 'enemy-iceshell-turtle-1'), false);
    await runSingleEncounter(h, 'quest-246', 'event-p3-q246-turtle', '冰元素结晶');
    assert.equal(h.session.isEnemyAvailable('ice-fortress-cde704d5', 'enemy-iceshell-turtle-1'), true);
    await deliver(h, 'quest-246');
    assert.equal(h.session.status('quest-246'), 'completed');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-308'));
    assert.equal(h.session.status('quest-247'), 'ready');
    assert.deepEqual(h.session.rewardReceiptFor('quest-246'), { experience: 14240, money: moneyGain(590), items: [] });
    assert.deepEqual(h.log.errors, []);
  } finally { h.dispose(); }
});

test('Phase 3 / quest-248 老鼠的晚餐：活捉目标压缩为 2 只并保留原版交付台词与奖励', async () => {
  const h = createStoryTestRuntime(content);
  try {
    activate(h, 'quest-248');
    const quest = content.campaign.quests.find(entry => entry.id === 'quest-248')!;
    assert.equal(quest.goals[0]!.quantity, 2);
    h.session.questBook.forceProgress('quest-248', { status: 'ready', cycle: 1, completedCycles: 0, goals: { objective: 2 } });
    await deliver(h, 'quest-248');
    assert.equal(h.session.status('quest-248'), 'completed');
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('咳咳咳，都弄来了')));
    assert.ok(h.session.runtimeState.completedEvents.includes('event-310'));
    assert.deepEqual(h.session.rewardReceiptFor('quest-248'), { experience: 14410, money: moneyGain(600), items: [] });
    assert.deepEqual(h.log.errors, []);
  } finally { h.dispose(); }
});

test('Phase 3 / quest-249 感觉受到欺骗2：寒牙狼人狼窝夺麦战（屏蔽原生精英并交接触发 event-475）', async () => {
  const h = createStoryTestRuntime(content);
  try {
    assert.equal(h.session.isEnemyAvailable('clear-frost-plains-bda4aeea', 'enemy-frost-werewolf-1'), true);
    activate(h, 'quest-249');
    assert.equal(h.session.isEnemyAvailable('clear-frost-plains-bda4aeea', 'enemy-frost-werewolf-1'), false);
    await runSingleEncounter(h, 'quest-249', 'event-p3-q249-werewolf', '干麦垛');
    assert.equal(h.session.isEnemyAvailable('clear-frost-plains-bda4aeea', 'enemy-frost-werewolf-1'), true);
    await deliver(h, 'quest-249');
    assert.equal(h.session.status('quest-249'), 'completed');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-475'));
    assert.equal(h.session.status('quest-250'), 'ready');
    assert.deepEqual(h.session.rewardReceiptFor('quest-249'), { experience: 14410, money: moneyGain(600), items: [] });
    assert.deepEqual(h.log.errors, []);
  } finally { h.dispose(); }
});

test('Phase 3 / quest-261 把尸体放回坟墓里：安葬目标压缩为 2 并保留 targetChanges 与交付台词', async () => {
  const h = createStoryTestRuntime(content);
  try {
    seedCompletedEvents(h, 'event-282');
    activate(h, 'quest-261');
    const quest = content.campaign.quests.find(entry => entry.id === 'quest-261')!;
    assert.equal(quest.goals[0]!.quantity, 2);
    assert.equal(quest.targetChanges?.length, 2);
    h.session.questBook.forceProgress('quest-261', { status: 'ready', cycle: 1, completedCycles: 0, goals: { objective: 2 } });
    await deliver(h, 'quest-261');
    assert.equal(h.session.status('quest-261'), 'completed');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-283'));
    assert.equal(h.session.status('quest-262'), 'active');
    assert.deepEqual(h.session.rewardReceiptFor('quest-261'), { experience: 13560, money: moneyGain(560), items: [] });
    assert.deepEqual(h.log.errors, []);
  } finally { h.dispose(); }
});

