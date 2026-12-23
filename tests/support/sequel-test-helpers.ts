import assert from 'node:assert/strict';
import type { StoryWorldViewSnapshot } from '../../src/application/world-snapshot.ts';
import type { MapExit, StoryCondition } from '../../src/domain/content.ts';
import type { SaveGame } from '../../src/domain/save-game.ts';
import { evaluateStoryCondition } from '../../src/domain/story-condition.ts';
import type { StoryEvent } from '../../src/domain/story-graph.ts';
import type { PerformanceAction } from '../../src/domain/story-performance.ts';
import { storyExitId } from '../../src/domain/story-world.ts';
import { findVisibleEntity, type QuestHarness as Harness } from './quest-content-helpers.ts';
import {
  createStoryTestRuntime,
  loadOfficialQuestContent,
  type QuestHarnessOptions,
} from './story-test-runtime.ts';

export const sequelContent = loadOfficialQuestContent();

export const ENDING_EVENT_IDS = [
  'event-seq-70-end-dark',
  'event-seq-70-end-winter',
  'event-seq-70-end-true',
  'event-seq-70-end-bittersweet',
] as const;

export type EndingEventId = (typeof ENDING_EVENT_IDS)[number];

export const ENDING_FLAG_IDS = [
  'story:sequel:ending-dark',
  'story:sequel:ending-winter',
  'story:sequel:ending-true',
  'story:sequel:ending-bittersweet',
] as const;

export type EndingFlagId = (typeof ENDING_FLAG_IDS)[number];

export const PATCHED_EARLY_HOOK_SCRIPTS = [
  'event-quest-29-negotiation',
  'event-135',
  'event-141',
  'event-142',
  'event-147',
  'event-145',
  'event-174',
  'event-256',
  'event-372',
  'event-370',
  'event-548',
] as const;

export const FORBIDDEN_META_TEXT_RE =
  /#S\d+|标记\s+[a-z]|固定死亡|保持\s*7\s*职业|按原版|支线|分流|需暗轴|若当年|；若未|；否则|的战斗随即打响/u;

export function eventOf(id: string): StoryEvent {
  const found = sequelContent.campaign.events.find(event => event.id === id);
  assert.ok(found, `缺少剧情事件：${id}`);
  return found;
}

const PROGRESS_CHECKPOINTS = [0, 5, 6, 11, 13, 14, 16, 31, 32, 57, 59, 65, 66, 69] as const;
export type SequelProgressThrough = (typeof PROGRESS_CHECKPOINTS)[number];

const SEQUEL_MAINLINE_ORDERS: readonly number[] = [
  ...Array.from({ length: 32 }, (_, index) => index + 1),
  ...Array.from({ length: 31 }, (_, index) => index + 39),
];

export type SequelChoicePlan = Readonly<Partial<Record<number, string>>>;

/** 进度存档的默认选项：保持暗蚀 0、可接真结局且不提前写入 any 早期抉择标记。 */
export const NEUTRAL_SEQUEL_CHOICES: SequelChoicePlan = {
  2: 'opt-1',
  9: 'opt-1',
  11: 'opt-0',
  17: 'opt-0',
  39: 'opt-1',
  46: 'opt-0',
  50: 'opt-0',
  57: 'opt-2',
  67: 'opt-0',
};

const SEQUEL_CHOICE_PHASE: Readonly<Record<number, 'accept' | 'during' | 'complete'>> = {
  2: 'accept',
  9: 'complete',
  11: 'during',
  17: 'accept',
  38: 'complete',
  39: 'complete',
  46: 'accept',
  50: 'accept',
  57: 'accept',
  67: 'complete',
};

interface SequelRuntimeOptions extends Omit<QuestHarnessOptions, 'saved'> {
  saved?: SaveGame<StoryWorldViewSnapshot>;
  /** 使用一份合法存档：编号不超过该任务的续篇主线任务均已完成。 */
  progressThrough?: SequelProgressThrough;
}

let progressSavesPromise: Promise<ReadonlyMap<number, SaveGame<StoryWorldViewSnapshot>>> | undefined;

function sequelPlacement(placementId: string) {
  const placement = sequelContent.campaign.placements.find(p => p.id === placementId);
  assert.ok(placement, `缺少续篇摆放：${placementId}`);
  return placement;
}

function placementVisible(h: Harness, placement: { map: string; condition?: StoryCondition }): boolean {
  return placement.condition === undefined || h.session.evaluateCondition(placement.condition);
}

const ACCEPT_EXCEPTION_QUESTS = new Set<string>([
  'quest-54',
  'quest-78',
  'quest-80',
  'quest-139',
  'quest-184',
  'quest-212',
  'quest-315',
  'quest-482',
]);

async function completeQuestAtDeliveryPlace(h: Harness, questId: string): Promise<void> {
  const quest = sequelContent.campaign.quests.find(entry => entry.id === questId);
  assert.ok(quest, `缺少任务 ${questId}`);
  assert.equal(h.session.status(questId), 'ready', `${questId} 应处于 ready 才能交付`);
  const ready = quest.places?.ready;
  assert.ok(ready && (ready.type === 'fixed' || ready.type === 'alternatives'), `${questId} 缺少 ready 交付摆放`);
  const spots = ready.type === 'fixed' ? [ready] : ready.spots;
  for (const spot of spots) {
    placeAt(h, spot.map, spot.x, spot.y);
    const entity = h.visibleEntities(spot.map).find(entry =>
      h.session.npcQuestSlot(entry.actor, entry.characterId, entry.id, spot.map)?.id === questId,
    );
    if (!entity) continue;
    await h.director.interact(entity, sequelContent.world.actors[entity.actor]!);
    await h.settle();
    if (h.session.status(questId) === 'completed') return;
  }
  assert.fail(`${questId} 在 ready 摆放处找不到可交互的交付角色`);
}

export async function acceptSequelQuestAtGiver(h: Harness, order: number): Promise<void> {
  const tag = String(order).padStart(2, '0');
  const questId = `quest-seq-${tag}`;
  assert.equal(
    h.session.status(questId),
    'available',
    `${questId} 应处于可接取状态，实际为 ${h.session.status(questId)}`,
  );
  await interactPlacement(h, `story-npc-seq-${tag}-giver`);
  assert.equal(h.session.status(questId), 'active', `${questId} 通过 giver 交互后应处于 active`);
}

async function settleMapEnemyDefeat(h: Harness, mapId: string, spawn: {
  id: string;
  enemyId: string;
  x: number;
  y: number;
}): Promise<void> {
  const map = sequelContent.maps.get(mapId);
  const enemy = sequelContent.battle.enemies.find(entry => entry.id === spawn.enemyId);
  if (!map || !enemy) return;
  const result = h.session.settleEnemyDefeat({
    key: spawn.id,
    spawn,
    enemy,
    map: mapId,
    x: spawn.x,
    y: spawn.y,
    lootLevel: map.lootLevel ?? 1,
    enemyLevel: enemy.level ?? 1,
    elite: false,
    earnsExperience: true,
    drops: sequelContent.drops,
    stats: sequelContent.stats,
    random: () => 0,
    landing: (x, y) => ({ x, y }),
  });
  result?.notify();
  await h.settle();
}

async function buildProgressSaves(): Promise<ReadonlyMap<number, SaveGame<StoryWorldViewSnapshot>>> {
  const h = createStoryTestRuntime(sequelContent, { validateStages: false });
  try {
    await completeQuest453(h);
    const saves = new Map<number, SaveGame<StoryWorldViewSnapshot>>();
    saves.set(0, h.saveGame());
    const checkpoints = new Set<number>(PROGRESS_CHECKPOINTS);
    for (const order of SEQUEL_MAINLINE_ORDERS) {
      await advanceSequelQuest(h, order, NEUTRAL_SEQUEL_CHOICES);
      if (checkpoints.has(order)) saves.set(order, h.saveGame());
    }
    return saves;
  } finally {
    h.dispose();
  }
}

async function progressSave(through: SequelProgressThrough): Promise<SaveGame<StoryWorldViewSnapshot>> {
  progressSavesPromise ??= buildProgressSaves();
  const saved = (await progressSavesPromise).get(through);
  assert.ok(saved, `缺少续篇进度存档：${through}`);
  return structuredClone(saved);
}

export async function withRuntime<T>(
  fn: (h: Harness) => Promise<T> | T,
  options: SequelRuntimeOptions = {},
): Promise<T> {
  const { progressThrough, saved: explicitSaved, ...runtimeOptions } = options;
  assert.ok(
    progressThrough === undefined || explicitSaved === undefined,
    'progressThrough 与 saved 不能同时指定',
  );
  const saved = progressThrough === undefined ? explicitSaved : await progressSave(progressThrough);
  const h = createStoryTestRuntime(sequelContent, saved ? { ...runtimeOptions, saved } : runtimeOptions);
  try {
    return await fn(h);
  } finally {
    h.dispose();
  }
}

export function placeAt(h: Harness, map: string, x: number, y: number): void {
  h.director.holdTriggers();
  h.placeAtDestination({ map, x, y, facing: 'south' });
  h.director.releaseTriggers();
}

export function acceptAvailableQuest(h: Harness, questId: string): void {
  assert.ok(
    ACCEPT_EXCEPTION_QUESTS.has(questId),
    `${questId} 必须通过真实 NPC 或剧情事件接取，不得直接走生产 accept 入口`,
  );
  assert.equal(
    h.session.status(questId),
    'available',
    `${questId} 应处于可接取状态，实际为 ${h.session.status(questId)}`,
  );
  assert.equal(h.session.accept(questId), true, `应成功接取 ${questId}`);
}

export async function completeQuest453(h: Harness): Promise<void> {
  acceptAvailableQuest(h, 'quest-482');
  const layer2 = 'kiyan-s-final-memory-layer-2-ecc3d1ca';
  placeAt(h, layer2, 120, 152);
  await h.director.enterMap(layer2);
  await h.settle();
  const killed = new Map<string, number>();
  for (const spawn of sequelContent.maps.get(layer2)?.enemySpawns ?? []) {
    if ((killed.get(spawn.enemyId) ?? 0) >= 4) continue;
    await settleMapEnemyDefeat(h, layer2, spawn);
    killed.set(spawn.enemyId, (killed.get(spawn.enemyId) ?? 0) + 1);
  }
  assert.equal(h.session.status('quest-482'), 'ready', '击败最后的记忆1目标后 quest-482 应 ready');

  assert.equal(await h.fireStoryEvent(eventOf('event-563')), true, '应触发 steel door 的 event-563');
  await h.settle();
  assert.equal(h.session.status('quest-482'), 'completed', 'event-563 应结算 quest-482');
  assert.equal(h.session.status('quest-453'), 'active', 'event-563 应接取 quest-453');

  for (const [eventId, battleId] of [
    ['event-539', 'event-539-battle'],
    ['event-541', 'event-541-battle'],
    ['event-545', 'event-545-battle'],
  ] as const) {
    assert.equal(await h.fireStoryEvent(eventOf(eventId)), true, `应触发 ${eventId}`);
    await h.settle();
    assert.ok(activeEncounterByPrefix(h, battleId), `${eventId} 应开启 ${battleId}`);
    await winActiveEncounter(h, battleId);
  }
  assert.equal(h.session.status('quest-453'), 'ready', '击败三名记忆 Boss 后 quest-453 应 ready');
  // 快捷路线没有推进主线记忆层 4，elinia-606 的交付摆放尚被 event-537/538 隐藏；这里走与 complete:quest-453 相同的生产任务结算入口。
  assert.equal(h.session.complete('quest-453'), true, '应成功完成 quest-453');
  await h.settle();
  assert.ok(h.session.runtimeState.completedEvents.includes('event-548'), '完成 quest-453 应触发 event-548');
  assert.equal(h.session.status('quest-seq-01'), 'active', 'event-548 应自动接取 quest-seq-01');
}

export function activeEncounterByPrefix(h: Harness, suffix: string) {
  return h.session.storyWorld.activeEncounters.find(
    enc => enc.definitionId === suffix || enc.id.endsWith(`:${suffix}`),
  );
}

export async function winActiveEncounter(h: Harness, suffix: string): Promise<void> {
  const enc = activeEncounterByPrefix(h, suffix);
  assert.ok(enc, `应存在进行中遭遇战 ${suffix}`);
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

export async function loseActiveEncounter(h: Harness, suffix: string): Promise<void> {
  const enc = activeEncounterByPrefix(h, suffix);
  assert.ok(enc, `应存在进行中遭遇战 ${suffix}`);
  await h.director.encounterResult(enc.id, 'lost', `test-loss:${enc.id}`);
  await h.settle();
}

export async function interactPlacement(
  h: Harness,
  placementId: string,
  options: { readonly moveToMap?: boolean } = {},
): Promise<void> {
  const placement = sequelPlacement(placementId);
  if (options.moveToMap ?? true) {
    placeAt(h, placement.map, placement.x, placement.y);
  }
  const entity = findVisibleEntity(h, placement.map, placement.actor, placement.characterId ?? placement.id);
  await h.director.interact(entity, sequelContent.world.actors[entity.actor]!);
  await h.settle();
}

export async function advanceSequelQuest(
  h: Harness,
  order: number,
  choices: SequelChoicePlan = {},
): Promise<void> {
  const tag = String(order).padStart(2, '0');
  const questId = `quest-seq-${tag}`;
  let status = h.session.status(questId);
  if (status === 'completed') return;
  const option = choices[order];
  const phase = SEQUEL_CHOICE_PHASE[order];

  if (status === 'available') {
    const giverId = `story-npc-seq-${tag}-giver`;
    if (sequelContent.campaign.placements.some(placement => placement.id === giverId)) {
      if (phase === 'accept' && option) h.queueChoices(option);
      await interactPlacement(h, giverId);
    } else if (questId === 'quest-seq-07') {
      const acceptEvent = eventOf('event-seq-07-accept');
      assert.ok(acceptEvent.map, 'event-seq-07-accept 缺少地图');
      placeAt(h, acceptEvent.map, 328, 424);
      await h.director.enterMap(acceptEvent.map);
      await h.settle();
    } else {
      assert.fail(`${questId} 处于 available 但没有可交互的接取摆放`);
    }
  }

  status = h.session.status(questId);
  assert.equal(status, 'active', `${questId} 接取后应进入 active，实际为 ${status}`);

  const targetId = `story-npc-seq-${tag}-target`;
  const target = sequelPlacement(targetId);
  if ((phase === 'during' || phase === 'complete') && option) h.queueChoices(option);
  if (placementVisible(h, target)) await interactPlacement(h, targetId);

  const battleId = `event-seq-${tag}-battle`;
  if (activeEncounterByPrefix(h, battleId)) await winActiveEncounter(h, battleId);

  if (h.session.status(questId) === 'active' && placementVisible(h, target)) {
    await interactPlacement(h, targetId);
    if (activeEncounterByPrefix(h, battleId)) await winActiveEncounter(h, battleId);
  }
  assert.equal(h.session.status(questId), 'completed', `${questId} 应按真实交互与战斗结算完成`);
}

export async function runSequelMainline(
  h: Harness,
  options: {
    readonly until: number;
    readonly choices?: SequelChoicePlan;
    readonly onOrderCompleted?: (order: number, h: Harness) => void;
  },
): Promise<void> {
  const choices = options.choices ?? NEUTRAL_SEQUEL_CHOICES;
  for (const order of SEQUEL_MAINLINE_ORDERS) {
    if (order > options.until) break;
    await advanceSequelQuest(h, order, choices);
    options.onOrderCompleted?.(order, h);
  }
}

async function earnBribeMoney(h: Harness): Promise<void> {
  if (h.session.money >= 100) return;
  acceptAvailableQuest(h, 'quest-54');
  await completeQuestAtDeliveryPlace(h, 'quest-54');
  assert.equal(h.session.status('quest-54'), 'completed', '应交付 quest-54 取得路费奖励');
}

export async function driveRofiHook(h: Harness, approach: 'threaten' | 'bribe'): Promise<void> {
  const flag = approach === 'threaten' ? 'story:sequel:rofi-threatened' : 'story:sequel:rofi-bribed';
  if (h.session.flags.has(flag)) return;
  if (approach === 'bribe') await earnBribeMoney(h);
  const map = 'goblin-s-lair-2-86774f0b';
  placeAt(h, map, 152, 104);
  const robbie = findVisibleEntity(h, map, 'chef-robbie-3401d91d', 'npc-164');
  h.queueChoices(approach);
  await h.director.interact(robbie, sequelContent.world.actors[robbie.actor]!);
  await h.settle();
  if (approach === 'threaten') {
    assert.ok(activeEncounterByPrefix(h, 'event-quest-29-guards-battle'), '逼供应开启守卫战');
    await winActiveEncounter(h, 'event-quest-29-guards-battle');
  }
  assert.equal(h.session.flags.has(flag), true, `应写入 ${flag}`);
}

export async function driveRedHatHook(h: Harness, choice: 'spared' | 'killed'): Promise<void> {
  const flag = choice === 'spared' ? 'story:sequel:red-hat-spared' : 'story:sequel:red-hat-killed';
  if (h.session.flags.has(flag)) return;
  acceptAvailableQuest(h, 'quest-78');
  placeAt(h, 'redhoods-boss-room-c9f73fd1', 152, 264);
  assert.equal(await h.fireStoryEvent(eventOf('event-134')), true, '应触发盗贼团首领战 event-134');
  await h.settle();
  assert.ok(activeEncounterByPrefix(h, 'event-134-battle'), 'event-134 应开启首领遭遇战');
  h.queueChoices(choice === 'spared' ? 'opt-0' : 'opt-1');
  await winActiveEncounter(h, 'event-134-battle');
  assert.ok(h.session.runtimeState.completedEvents.includes('event-135'), '击败首领后应完成 event-135');
  assert.equal(h.session.flags.has(flag), true, `应写入 ${flag}`);
}

export async function drivePrisonEscapeToQuest83(h: Harness): Promise<void> {
  if (h.session.runtimeState.completedEvents.includes('event-141')) return;
  if (h.session.status('quest-80') === 'available') acceptAvailableQuest(h, 'quest-80');
  assert.equal(h.session.status('quest-80'), 'active', 'quest-80 应处于 active 才能潜入警卫哨所');
  placeAt(h, 'guardpost-floor-3-de2fa89d', 136, 232);
  assert.equal(await h.fireStoryEvent(eventOf('event-140')), true, '应触发警卫哨所 event-140');
  await h.settle();
  assert.ok(activeEncounterByPrefix(h, 'event-140-battle'), 'event-140 应开启遭遇战');
  await winActiveEncounter(h, 'event-140-battle');
  assert.ok(h.session.runtimeState.completedEvents.includes('event-141'), '越狱事件 event-141 应完成');
  assert.equal(h.session.status('quest-83'), 'ready', 'event-141 后 quest-83 应 ready');
}

export async function driveBaneHook(h: Harness, choice: 'spared' | 'killed'): Promise<void> {
  const flag = choice === 'spared' ? 'story:sequel:bane-spared' : 'story:sequel:bane-killed';
  if (h.session.flags.has(flag)) return;
  if (h.session.status('quest-83') === 'available') await drivePrisonEscapeToQuest83(h);
  if (h.session.status('quest-83') !== 'completed') await completeQuestAtDeliveryPlace(h, 'quest-83');
  assert.ok(h.session.runtimeState.completedEvents.includes('event-143'), 'event-143 应完成');
  assert.equal(h.session.status('quest-84'), 'active', 'event-143 应接取 quest-84');

  placeAt(h, 'south-pendrik-6312caf9', 376, 376);
  assert.equal(await h.fireStoryEvent(eventOf('event-144')), true, '应触发 event-144');
  await h.settle();
  await winActiveEncounter(h, 'event-144-battle');

  const ben = findVisibleEntity(h, 'south-pendrik-6312caf9', 'ben-a380d77f', 'npc-239');
  h.queueChoices(choice === 'spared' ? 'opt-0' : 'opt-1');
  await h.director.interact(ben, sequelContent.world.actors[ben.actor]!);
  await h.settle();
  assert.ok(h.session.runtimeState.completedEvents.includes('event-145'), 'event-145 应完成');
  assert.equal(h.session.flags.has(flag), true, `应写入 ${flag}`);
}

export async function drivePurgeHook(h: Harness, choice: 'warned' | 'hidden'): Promise<void> {
  const flag = choice === 'warned' ? 'story:sequel:purge-warned' : 'story:sequel:purge-hidden';
  if (h.session.flags.has(flag)) return;
  if (h.session.status('quest-139') === 'available') acceptAvailableQuest(h, 'quest-139');
  if (!h.session.runtimeState.completedEvents.includes('event-168')) {
    placeAt(h, 'berkel-capital', 32, 696);
    assert.equal(await h.director.enterRegion('event-168', 'berkel-capital'), true, '应触发 event-168');
    await h.settle();
    assert.ok(h.session.runtimeState.completedEvents.includes('event-168'), 'event-168 应完成');
  }
  const route = [
    ['event-169', 'berkel-capital-square-3807c990', 16, 448],
    ['event-170', 'empire-capital-alley-1-81ac0655', 16, 368],
    ['event-171', 'empire-capital-alley-2-fedba5da', 360, 416],
    ['event-172', 'empire-capital-alley-4-6f3073bb', 64, 56],
  ] as const;
  for (const [eventId, mapId, x, y] of route) {
    if (h.session.runtimeState.completedEvents.includes(eventId)) continue;
    placeAt(h, mapId, x, y);
    assert.equal(await h.director.enterRegion(eventId, eventOf(eventId).map ?? mapId), true, `应触发 ${eventId}`);
    await h.settle();
  }
  if (activeEncounterByPrefix(h, 'event-172-battle')) await winActiveEncounter(h, 'event-172-battle');
  assert.ok(h.session.runtimeState.completedEvents.includes('event-173'), 'event-173 应接取 quest-142');
  h.queueChoices(choice === 'warned' ? 'opt-0' : 'opt-1');
  await completeQuestAtDeliveryPlace(h, 'quest-142');
  assert.ok(h.session.runtimeState.completedEvents.includes('event-174'), 'event-174 应完成');
  assert.equal(h.session.flags.has(flag), true, `应写入 ${flag}`);
}

export async function driveCindyHook(h: Harness, choice: 'truth' | 'lied'): Promise<void> {
  const flag = choice === 'truth' ? 'story:sequel:cindy-truth' : 'story:sequel:cindy-lied';
  if (h.session.flags.has(flag)) return;

  acceptAvailableQuest(h, 'quest-184');
  placeAt(h, 'west-rinoen-4886d4f6', 624, 120);
  assert.equal(await h.fireStoryEvent(eventOf('event-209')), true, '应触发西罗尼恩 event-209');
  await h.settle();
  assert.equal(h.session.status('quest-185'), 'ready', 'event-209 后 quest-185 应 ready');

  await completeQuestAtDeliveryPlace(h, 'quest-185');
  assert.equal(h.session.status('quest-186'), 'ready', 'event-210 后 quest-186 应 ready');
  await completeQuestAtDeliveryPlace(h, 'quest-186');
  assert.ok(h.session.runtimeState.completedEvents.includes('event-211'), 'event-211 应完成');

  acceptAvailableQuest(h, 'quest-212');
  await completeQuestAtDeliveryPlace(h, 'quest-212');
  assert.equal(h.session.status('quest-213'), 'ready', 'event-217 后 quest-213 应 ready');
  await completeQuestAtDeliveryPlace(h, 'quest-213');
  assert.equal(h.session.status('quest-214'), 'ready', 'event-218 后 quest-214 应 ready');
  await completeQuestAtDeliveryPlace(h, 'quest-214');
  assert.equal(h.session.status('quest-215'), 'active', '交付 quest-214 后 quest-215 应 active');

  const marsh = eventOf('event-p3-q215-marsh');
  assert.ok(marsh.map, 'event-p3-q215-marsh 缺少地图');
  placeAt(h, marsh.map, 376, 360);
  assert.equal(await h.fireStoryEvent(marsh), true, '应触发南部沼泽采药战');
  await h.settle();
  await winActiveEncounter(h, 'event-p3-q215-marsh-battle');
  assert.equal(h.session.status('quest-215'), 'ready', '采药战胜利后 quest-215 应 ready');
  await completeQuestAtDeliveryPlace(h, 'quest-215');
  assert.equal(h.session.status('quest-216'), 'active', '交付 quest-215 后 quest-216 应 active');

  const habitat = 'oogle-habitat-3-85b56ac1';
  placeAt(h, habitat, 280, 150);
  for (const eventId of ['event-248', 'event-249', 'event-250', 'event-251']) {
    assert.equal(await h.fireStoryEvent(eventOf(eventId)), true, `应触发 ${eventId}`);
    await h.settle();
  }
  const located = sequelContent.campaign.enemyPlacements?.find(
    placement => placement.id === 'story-located-enemy-oogle-guardsman-1',
  );
  assert.ok(located && h.session.isEnemyPlacementActive(located), '眼球怪近卫兵落点应生效');
  await settleMapEnemyDefeat(h, located.map, located);
  assert.ok(h.session.runtimeState.completedEvents.includes('event-252'), '击败眼球怪近卫兵应完成 event-252');

  placeAt(h, 'oogle-queen-s-room-e76e8b18', 280, 376);
  assert.equal(await h.fireStoryEvent(eventOf('event-253')), true, '应触发眼球怪女王战 event-253');
  await h.settle();
  await winActiveEncounter(h, 'event-253-battle');
  assert.ok(h.session.runtimeState.completedEvents.includes('event-254'), '女王战胜利应完成 event-254');
  assert.equal(h.session.status('quest-216'), 'ready', '取得魔力袋后 quest-216 应 ready');
  await completeQuestAtDeliveryPlace(h, 'quest-216');
  assert.equal(h.session.status('quest-219'), 'ready', 'event-451 后 quest-219 应 ready');

  h.queueChoices(choice === 'truth' ? 'opt-0' : 'opt-1');
  placeAt(h, 'rinoen-village-07e6707c', 152, 200);
  assert.equal(await h.fireStoryEvent(eventOf('event-256')), true, '应触发 event-256');
  await h.settle();
  assert.ok(h.session.runtimeState.completedEvents.includes('event-256'), 'event-256 应完成');
  assert.equal(h.session.flags.has(flag), true, `应写入 ${flag}`);
}

export async function driveMirrorHook(h: Harness, choice: 'denied' | 'accepted' | 'submitted'): Promise<void> {
  const flag =
    choice === 'denied'
      ? 'story:sequel:mirror-denied'
      : choice === 'accepted'
        ? 'story:sequel:mirror-accepted'
        : 'story:sequel:mirror-submitted';
  if (h.session.flags.has(flag)) return;
  if (h.session.status('quest-315') === 'available') acceptAvailableQuest(h, 'quest-315');
  assert.equal(h.session.status('quest-315'), 'active', 'quest-315 应处于 active 才能进入试炼之屋');

  placeAt(h, 'room-of-trials-14ea25e4', 200, 200);
  assert.equal(await h.fireStoryEvent(eventOf('event-369')), true, '应触发试炼之屋 event-369');
  await h.settle();
  assert.ok(activeEncounterByPrefix(h, 'event-369-battle'), 'event-369 应开启镜像遭遇战');

  const enemyId = 'enemy-doppelganger-1';
  const enemy = sequelContent.battle.enemies.find(entry => entry.id === enemyId);
  assert.ok(enemy, `缺少敌人定义 ${enemyId}`);
  const option = choice === 'denied' ? 'opt-0' : choice === 'accepted' ? 'opt-1' : 'opt-2';
  h.queueChoices(option);
  const maximum = enemy.maxHealth;
  assert.equal(
    h.director.healthChanged(enemyId, maximum, Math.trunc(maximum * 0.2), maximum),
    true,
    '把镜像打到 30% 血线应触发 event-370',
  );
  await h.settle();
  assert.ok(activeEncounterByPrefix(h, 'event-370-battle'), '抉择后应开启试炼之屋镜像决战');
  assert.equal(h.session.flags.has(flag), true, `应写入 ${flag}`);
  await winActiveEncounter(h, 'event-370-battle');
  assert.ok(h.session.runtimeState.completedEvents.includes('event-370'), '试炼之屋镜像决战应完成');
}

export async function driveConfessionHook(h: Harness, choice: 'accepted' | 'declined'): Promise<void> {
  const flag = choice === 'accepted' ? 'story:sequel:confession-accepted' : 'story:sequel:confession-declined';
  if (h.session.flags.has(flag)) return;
  if (h.session.status('quest-315') === 'available') acceptAvailableQuest(h, 'quest-315');
  assert.equal(h.session.status('quest-315'), 'active', 'quest-315 应处于 active 才能进入真相之路');

  placeAt(h, 'road-of-truth-4458f0db', 248, 184);
  h.queueChoices(choice === 'accepted' ? 'opt-0' : 'opt-1');
  assert.equal(await h.fireStoryEvent(eventOf('event-372')), true, '应触发真相之路 event-372');
  await h.settle();
  assert.ok(h.session.runtimeState.completedEvents.includes('event-372'), 'event-372 应完成');
  assert.equal(h.session.flags.has(flag), true, `应写入 ${flag}`);
}

export async function driveTrueEndingHooks(h: Harness): Promise<void> {
  await driveCindyHook(h, 'truth');
  await driveMirrorHook(h, 'accepted');
  await driveConfessionHook(h, 'accepted');
}

export async function finishEndingQuest(h: Harness): Promise<void> {
  await advanceSequelQuest(h, 70, NEUTRAL_SEQUEL_CHOICES);
  await h.settle();
}

export function recordStageActors(actions: readonly PerformanceAction[]): Set<string> {
  const actors = new Set<string>();
  for (const action of actions) {
    if (action.type === 'stage') {
      for (const member of action.cast) actors.add(member.actor);
    } else if (action.type === 'appear') {
      actors.add(action.target);
    }
  }
  return actors;
}

export function exitAvailableInSession(h: Harness, mapId: string, exit: MapExit): boolean {
  if (!h.session.storyWorld.exitEnabled(mapId, exit)) return false;
  const id = storyExitId(mapId, exit);
  const rule = sequelContent.campaign.exitRules?.find(entry => entry.map === mapId && entry.id === id);
  return !rule || h.session.evaluateCondition(rule.condition);
}

export function bfsReachableMaps(h: Harness, startMapId: string): Set<string> {
  const visited = new Set<string>([startMapId]);
  const queue: string[] = [startMapId];
  while (queue.length > 0) {
    const mapId = queue.shift()!;
    const map = sequelContent.maps.get(mapId);
    if (!map) continue;
    for (const exit of map.exits) {
      if (!exitAvailableInSession(h, mapId, exit)) continue;
      if (!visited.has(exit.destination) && sequelContent.maps.has(exit.destination)) {
        visited.add(exit.destination);
        queue.push(exit.destination);
      }
    }
  }
  return visited;
}

export function evaluateEndingEligibility(h: Harness, endingEventId: EndingEventId): boolean {
  const baseContext = h.session.conditionContext();
  return evaluateStoryCondition(eventOf(endingEventId).condition, {
    ...baseContext,
    questStatus: id => (id === 'quest-seq-70' ? 'completed' : baseContext.questStatus(id)),
  });
}

export function evaluateAllEndingEligibilities(
  h: Harness,
): readonly (readonly [EndingEventId, boolean])[] {
  return ENDING_EVENT_IDS.map(id => [id, evaluateEndingEligibility(h, id)] as const);
}
