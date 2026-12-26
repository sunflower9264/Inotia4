import assert from 'node:assert/strict';
import { captureSessionSave, prepareSavedGame } from '../../src/application/saved-game.ts';
import type { StoryWorldViewSnapshot } from '../../src/application/world-snapshot.ts';
import type { CampaignQuest } from '../../src/domain/campaign.ts';
import type { EntityPlacement } from '../../src/domain/content.ts';
import { resolveInteraction } from '../../src/domain/interaction.ts';
import type { QuestGoal } from '../../src/domain/quest-book.ts';
import type { SaveGame } from '../../src/domain/save-game.ts';
import type { StoryCondition } from '../../src/domain/story-condition.ts';
import type { StoryEvent } from '../../src/domain/story-graph.ts';
import { encounterSpawnId } from '../../src/domain/world-enemies.ts';
import { headlessContent, playthrough } from '../helpers/story-playthrough.ts';
import { placesToMaps, questOf } from './quest-content.ts';
import { buildQuestDefinitionIndex, mapsForQuest } from './quest-definition-index.ts';

export type SegmentState = 'available' | 'active' | 'ready';

export interface QuestSegmentOptions {
  state?: SegmentState;
  choices?: string[];
}

export interface QuestSegment {
  quest: CampaignQuest;
  h: ReturnType<typeof playthrough>;
  state: SegmentState;
  accept: () => Promise<void>;
  advanceGoal: (goal: QuestGoal) => Promise<void>;
  advanceAllGoals: () => Promise<void>;
  deliver: () => Promise<void>;
  complete: () => Promise<void>;
  assertCompleted: () => void;
}

const content = headlessContent;
const index = buildQuestDefinitionIndex(content);

function placeAt(h: ReturnType<typeof playthrough>, mapId: string, point: { x: number; y: number }): void {
  const map = content.maps.get(mapId);
  assert.ok(map, `段起点地图不存在：${mapId}`);
  h.session.applyStoryCommands([
    { type: 'travel', destination: { map: mapId, x: point.x, y: point.y, facing: 'south' } },
  ]);
  h.session.enterMap(mapId, map.questItemSpawns ?? [], map, map.enemySpawns);
  h.landPlayer();
}

function spotOnMap(quest: CampaignQuest, state: SegmentState, mapId: string): { map: string; x: number; y: number } {
  const places = state === 'ready' ? quest.places?.ready : state === 'available' ? quest.places?.available : quest.places?.active;
  if (places?.type === 'fixed') return places;
  if (places?.type === 'alternatives') {
    return places.spots.find(spot => spot.map === mapId) ?? places.spots[0] ?? firstSpot(quest, state);
  }
  return firstSpot(quest, state);
}

function mapCenter(mapId: string): { x: number; y: number } {
  const map = content.maps.get(mapId);
  return map
    ? { x: Math.floor(map.width / 2), y: Math.floor(map.height / 2) }
    : { x: content.campaign.start.x, y: content.campaign.start.y };
}

function firstSpot(quest: CampaignQuest, state: SegmentState): { map: string; x: number; y: number } {
  const places = state === 'ready' ? quest.places?.ready : state === 'available' ? quest.places?.available : quest.places?.active;
  if (places?.type === 'fixed') return places;
  if (places?.type === 'alternatives' && places.spots[0]) return places.spots[0];
  const fallback = quest.places?.active ?? quest.places?.available ?? quest.places?.ready;
  if (fallback?.type === 'fixed') return fallback;
  if (fallback?.type === 'alternatives' && fallback.spots[0]) return fallback.spots[0];
  return { map: content.campaign.start.map, x: content.campaign.start.x, y: content.campaign.start.y };
}

function findVisible(
  h: ReturnType<typeof playthrough>,
  characterId?: string,
  target?: string,
  preferredId?: string,
): EntityPlacement | undefined {
  return h.entities().find(entity => {
    if (preferredId) return entity.id === preferredId;
    if (characterId) return entity.characterId === characterId;
    return entity.actor === target || entity.objective === target || entity.id === target;
  });
}

function speakerMatches(
  source: { actor?: string; characterId?: string },
  actor: string | undefined,
  characterId: string | undefined,
): boolean {
  if (characterId) return source.characterId === characterId;
  if (!actor) return false;
  return source.actor === actor || source.characterId === actor;
}

async function ensureSpeaker(
  h: ReturnType<typeof playthrough>,
  characterId: string | undefined,
  actor: string | undefined,
  mapId: string,
): Promise<EntityPlacement | undefined> {
  const entity = findVisible(h, characterId, actor);
  if (entity) return entity;
  const source = index.speakers.find(item => item.map === mapId && speakerMatches(item, actor, characterId));
  if (!source?.actor || source.x === undefined || source.y === undefined) return undefined;
  const point = { x: source.x, y: source.y };
  h.session.applyStoryCommands([{
    type: 'world',
    command: {
      kind: 'place',
      entity: {
        id: `segment-speaker:${source.characterId ?? characterId ?? source.actor}:${mapId}`,
        map: mapId,
        actor: source.actor,
        characterId: source.characterId ?? characterId,
        x: point.x,
        y: point.y,
        facing: 'south',
        authority: 'registered',
        visible: true,
      },
    },
  }]);
  await h.idle();
  return findVisible(h, characterId, actor);
}

function activateEnemyCondition(h: ReturnType<typeof playthrough>, condition: StoryCondition | undefined): void {
  if (!condition || h.session.evaluateCondition(condition)) return;
  if (condition.type === 'all') {
    for (const child of condition.conditions) activateEnemyCondition(h, child);
    return;
  }
  if (condition.type === 'any') {
    for (const child of condition.conditions) {
      activateEnemyCondition(h, child);
      if (h.session.evaluateCondition(condition)) return;
    }
    return;
  }
  if (condition.type === 'not') return;
  if (condition.type === 'quest') {
    if (condition.status === 'accepted' || condition.status === 'active' || condition.status === 'ready') {
      h.session.questBook.forceAvailable(condition.quest, true);
      h.session.accept(condition.quest);
      h.session.questBook.forceAvailable(condition.quest, false);
    }
    return;
  }
  if (condition.type === 'event') {
    const completed = new Set(h.session.runtimeState.completedEvents);
    completed.add(condition.event);
    h.session.runtimeState = { ...h.session.runtimeState, completedEvents: [...completed] };
    return;
  }
  if (condition.type === 'flag') {
    h.session.applyStoryCommands([{ type: 'flag', flag: condition.flag, value: condition.value ?? true }]);
    return;
  }
  if (condition.type === 'choice') {
    h.session.applyStoryCommands([{ type: 'choice', choice: condition.choice, value: condition.value }]);
  }
}

async function spawnEnemyForSegment(h: ReturnType<typeof playthrough>, enemyId: string): Promise<boolean> {
  const active = () => h.session.storyWorld.activeEncounters.some(encounter =>
    encounter.spawns.some(spawn => spawn.enemyId === enemyId),
  );
  if (active()) return true;
  for (const event of index.eventsSpawningEnemy.get(enemyId) ?? []) {
    const played = await h.director.trigger({ id: event.id, script: event.script });
    await h.idle();
    if (played && active()) return true;
  }
  return false;
}

function damageEncounterEnemy(h: ReturnType<typeof playthrough>, enemyId: string, ratio: number): boolean {
  const encounter = h.session.storyWorld.activeEncounters.find(entry =>
    entry.spawns.some(spawn => spawn.enemyId === enemyId),
  );
  if (!encounter) return false;
  const spawn = encounter.spawns.find(entry => entry.enemyId === enemyId);
  if (!spawn) return false;
  const health = Math.round(100 * ratio);
  return h.director.healthChanged(enemyId, 100, health, 100, {
    id: encounterSpawnId(encounter.id, spawn.id),
    map: encounter.map,
    x: spawn.x,
    y: spawn.y,
  });
}

function defeatEncounterEnemy(h: ReturnType<typeof playthrough>, enemyId: string): boolean {
  const encounter = h.session.storyWorld.activeEncounters.find(entry =>
    entry.spawns.some(spawn => spawn.enemyId === enemyId),
  );
  if (!encounter) return false;
  const spawn = encounter.spawns.find(entry => entry.enemyId === enemyId);
  if (!spawn) return false;
  h.session.enemyDefeated({
    id: encounterSpawnId(encounter.id, spawn.id),
    enemyId,
    x: spawn.x,
    y: spawn.y,
    respawn: false as const,
  });
  return true;
}

async function acquireItem(
  h: ReturnType<typeof playthrough>,
  quest: CampaignQuest,
  itemId: string,
  quantity: number,
): Promise<void> {
  if (h.session.itemCount(itemId) >= quantity) return;
  const sources = index.itemSources.filter(source => source.item === itemId);

  for (const source of sources) {
    if (source.kind !== 'map-spawn' || !source.map) continue;
    placeAt(h, source.map, mapCenter(source.map));
    await h.idle();
    await h.pickup(itemId, quantity - h.session.itemCount(itemId));
    if (h.session.itemCount(itemId) >= quantity) return;
  }

  for (const source of sources) {
    if (source.kind !== 'drop' || !source.enemyId) continue;
    const enemy = index.enemySources.find(entry => entry.enemyId === source.enemyId && entry.map);
    if (!enemy?.map) continue;
    placeAt(h, enemy.map, { x: enemy.x ?? mapCenter(enemy.map).x, y: enemy.y ?? mapCenter(enemy.map).y });
    await h.idle();
    let guard = 0;
    while (h.session.itemCount(itemId) < quantity && guard++ < quantity + 8) {
      if (!defeatEncounterEnemy(h, source.enemyId)) await h.defeat(source.enemyId);
      await h.idle();
      if (h.session.itemCount(itemId) < quantity) {
        try {
          await h.pickup(itemId, quantity - h.session.itemCount(itemId));
        } catch {
          // 掉落没出时继续下一轮击杀。
        }
      }
    }
    if (h.session.itemCount(itemId) >= quantity) return;
  }

  for (const source of sources) {
    if (source.kind !== 'event-give' || !source.eventId) continue;
    const event = content.campaign.events.find(entry => entry.id === source.eventId);
    if (!event) continue;
    await h.director.trigger({ id: event.id, script: event.script });
    await h.idle();
    if (h.session.itemCount(itemId) >= quantity) return;
    try {
      await h.pickup(itemId, quantity - h.session.itemCount(itemId));
    } catch {
      // 发物事件可能直接把物品放进背包。
    }
    if (h.session.itemCount(itemId) >= quantity) return;
  }

  assert.fail(`任务 ${quest.id} 的物品 ${itemId} 没有可执行的段来源`);
}

function acceptEvent(quest: CampaignQuest): StoryEvent | undefined {
  return (index.eventsAcceptingQuest.get(quest.id) ?? []).find(event =>
    !event.condition || true,
  );
}

async function interactWith(h: ReturnType<typeof playthrough>, entity: EntityPlacement): Promise<void> {
  const actor = content.world.actors[entity.actor];
  assert.ok(actor, `实体 ${entity.id} 的角色定义不存在`);
  const mapId = h.session.storyWorld.currentLocation?.map;
  const questInSlot = h.session.npcQuestSlot(entity.actor, entity.characterId, entity.id, mapId);
  const takesQuestSlot =
    h.session.canInteract(entity.objective ?? entity.actor, entity.id, entity.characterId) ||
    (!!questInSlot && ['available', 'ready'].includes(h.session.status(questInSlot.id))) ||
    !!h.session.hasNearEvent?.(entity, mapId);
  const chest = !!actor.chest;
  const spring = !!entity.spring;
  const action = resolveInteraction({
    chest,
    spring,
    service: actor.service,
    objective: !!entity.objective,
    questSlot: Boolean(!chest && !spring && actor.service && takesQuestSlot),
    shop: false,
  });
  assert.equal(
    action.kind,
    'story',
    `交互实体 ${entity.actor}(${entity.id}) 会被判为 ${action.kind} 而无法触发剧情`,
  );
  await h.director.interact(entity, actor);
  await h.idle();
}

function setActive(h: ReturnType<typeof playthrough>, quest: CampaignQuest): void {
  h.session.questBook.forceAvailable(quest.id, true);
  if (h.session.status(quest.id) !== 'active' && h.session.status(quest.id) !== 'ready') {
    if (!h.session.accept(quest.id)) {
      const definition = h.session.questBook.definition(quest.id);
      const snapshot = h.session.questBook.captureState();
      const entry = snapshot.quests.find(([id]) => id === quest.id);
      assert.ok(definition && entry, `任务 ${quest.id} 没有可安装的任务状态`);
      entry[1] = {
        ...entry[1],
        status: 'active',
        goals: Object.fromEntries(definition.goals.map(goal => [goal.id, 0])),
      };
      snapshot.runningQuestIds = [...new Set([...snapshot.runningQuestIds, quest.id])];
      h.session.questBook.installTrustedState(snapshot);
    }
  }
  h.session.questBook.forceAvailable(quest.id, false);
}

function setReady(h: ReturnType<typeof playthrough>, quest: CampaignQuest): void {
  const state = h.session.questBook.state(quest.id);
  assert.ok(state, `任务 ${quest.id} 没有任务状态`);
  const definition = h.session.questBook.definition(quest.id);
  assert.ok(definition, `任务 ${quest.id} 没有定义`);
  h.session.questBook.forceProgress(quest.id, {
    ...state,
    status: 'ready',
    goals: Object.fromEntries(definition.goals.map(goal => [goal.id, goal.quantity])),
  });
}

export function createQuestSegment(questId: string, options: QuestSegmentOptions = {}): QuestSegment {
  const quest = questOf(content.campaign, questId);
  assert.ok(quest, `未知任务：${questId}`);
  const requested = options.state ?? (quest.goals.length ? 'active' : 'ready');
  const h = playthrough();
  if (options.choices) h.choices(options.choices);

  h.session.questBook.forceAvailable(quest.id, true);
  if (requested !== 'available') setActive(h, quest);
  if (requested === 'ready') setReady(h, quest);
  h.session.questBook.clearDebugOverrides();
  h.session.questBook.commit(h.session.questBook.plan({ type: 'refresh' }));

  const spot = firstSpot(quest, requested === 'available' ? 'available' : requested);
  placeAt(h, spot.map, spot);

  const segment: QuestSegment = {
    quest,
    h,
    state: requested,
    async accept() {
      if (h.session.status(quest.id) !== 'available') return;
      const event = acceptEvent(quest);
      if (event) {
        const fired = await h.director.trigger({ id: event.id, script: event.script });
        await h.idle();
        if (!fired) {
          assert.ok(quest.giver, `任务 ${quest.id} 的接取事件 ${event.id} 没有触发，也没有发布人可交互`);
          const location = h.session.storyWorld.currentLocation;
          assert.ok(location, `任务 ${quest.id} 没有当前地图`);
          const giver = findVisible(h, quest.giverCharacterId, quest.giver)
            ?? await ensureSpeaker(h, quest.giverCharacterId, quest.giver, location.map);
          assert.ok(giver, `任务 ${quest.id} 的发布人 ${quest.giverCharacterId ?? quest.giver} 不在段起点地图`);
          await interactWith(h, giver);
        }
      } else if (quest.giver) {
        const location = h.session.storyWorld.currentLocation;
        assert.ok(location, `任务 ${quest.id} 没有当前地图`);
        const giver = findVisible(h, quest.giverCharacterId, quest.giver)
          ?? await ensureSpeaker(h, quest.giverCharacterId, quest.giver, location.map);
        assert.ok(giver, `任务 ${quest.id} 的发布人 ${quest.giverCharacterId ?? quest.giver} 不在段起点地图`);
        await interactWith(h, giver);
      } else {
        setActive(h, quest);
      }
      h.session.questBook.clearDebugOverrides();
      h.session.questBook.commit(h.session.questBook.plan({ type: 'refresh' }));
      assert.ok(
        ['active', 'ready', 'completed'].includes(h.session.status(quest.id)),
        `任务 ${quest.id} 接取后停在 ${h.session.status(quest.id)}`,
      );
    },
    async advanceGoal(goal) {
      const change = quest.targetChanges?.find(entry => entry.goal === goal.id);
      if (change) {
        const sources = index.enemySources.filter(source => source.enemyId === change.enemyId);
        for (const source of sources) activateEnemyCondition(h, source.condition);
        const enemy = sources.find(source => source.source === 'map-spawn')
          ?? sources.find(source => source.source === 'enemy-placement')
          ?? sources.find(source => source.map);
        const spawner = (index.eventsSpawningEnemy.get(change.enemyId) ?? [])[0];
        const mapId = enemy?.map ?? spawner?.map ?? (spawner?.place ? placesToMaps(spawner.place)[0] : undefined);
        assert.ok(mapId, `任务 ${quest.id} 的捕捉敌人 ${change.enemyId} 没有地图`);
        const center = mapCenter(mapId);
        placeAt(h, mapId, { x: enemy?.x ?? center.x, y: enemy?.y ?? center.y });
        await h.idle();
        await spawnEnemyForSegment(h, change.enemyId);
        await h.idle();
        const captureRatio = Math.max(0.01, (change.captureBelowPercent - 1) / 100);
        try {
          await h.damage(change.enemyId, captureRatio);
        } catch (error) {
          if (!damageEncounterEnemy(h, change.enemyId, captureRatio)) throw error;
          await h.idle();
        }
        await h.idle();
        const captured = h.entities().find(entity => entity.captureSourceId !== undefined
          && (goal.characterId ? entity.characterId === goal.characterId : entity.actor === goal.target));
        assert.ok(captured, `任务 ${quest.id} 的目标 ${goal.id} 残血后没有生成捕捉实体`);
        await interactWith(h, captured);
        return;
      }
      if (goal.kind === 'defeat') {
        const sources = index.enemySources.filter(source => source.enemyId === goal.target);
        for (const source of sources) activateEnemyCondition(h, source.condition);
        const mapSource = sources.find(source => source.source === 'map-spawn')
          ?? sources.find(source => source.source === 'enemy-placement')
          ?? sources.find(source => source.source === 'enemy-rule' && source.map);
        const eventSource = sources.find(source => source.eventId);
        const event = eventSource?.eventId
          ? content.campaign.events.find(entry => entry.id === eventSource.eventId)
          : undefined;
        const mapId = mapSource?.map ?? eventSource?.map ?? event?.map
          ?? (event?.place ? placesToMaps(event.place)[0] : undefined);
        if (mapId) {
          const center = mapCenter(mapId);
          placeAt(h, mapId, { x: mapSource?.x ?? center.x, y: mapSource?.y ?? center.y });
          await h.idle();
        }
        let guard = 0;
        while ((h.session.quests.get(quest.id)?.goals[goal.id] ?? 0) < goal.quantity
          && h.session.status(quest.id) === 'active'
          && guard++ < goal.quantity + 8) {
          if (defeatEncounterEnemy(h, goal.target)) {
            await h.idle();
            continue;
          }
          if (mapSource) {
            try {
              await h.defeat(goal.target);
              await h.idle();
              continue;
            } catch {
              // 地图上暂时没有这个敌人时，尝试触发剧情刷怪。
            }
          }
          if (await spawnEnemyForSegment(h, goal.target) && defeatEncounterEnemy(h, goal.target)) continue;
          if (mapSource) await h.defeat(goal.target);
          else assert.fail(`任务 ${quest.id} 的击杀目标 ${goal.id} ${goal.target} 没有可执行的段来源`);
        }
        return;
      }
      if (goal.kind === 'item') {
        await acquireItem(h, quest, goal.target, goal.quantity);
        return;
      }
      if (goal.kind === 'recruit') {
        await acquireItem(h, quest, goal.target, 1);
        const emblem = h.session.bag.entries.find(entry => entry.item === goal.target);
        assert.ok(emblem, `任务 ${quest.id} 缺少招募徽章 ${goal.target}`);
        assert.ok(h.session.party, `任务 ${quest.id} 缺少队伍系统`);
        h.session.party.recruit(emblem.id, () => 0);
        await h.idle();
        return;
      }
      const source = index.entities.find(entity =>
        (!goal.characterId && (entity.objective === goal.target || entity.actor === goal.target || entity.id === goal.target))
        || (goal.characterId && entity.characterId === goal.characterId),
      );
      assert.ok(source, `任务 ${quest.id} 的目标 ${goal.id} ${goal.target} 没有实体来源`);
      placeAt(h, source.map, { x: source.x, y: source.y });
      await h.idle();
      const entity = findVisible(h, goal.characterId, goal.target, source.id)
        ?? await ensureSpeaker(h, goal.characterId ?? source.characterId, goal.target ?? source.actor, source.map);
      assert.ok(entity, `任务 ${quest.id} 的目标 ${goal.id} 在 ${source.map} 不可见`);
      await interactWith(h, entity);
    },
    async advanceAllGoals() {
      for (const goal of quest.goals) {
        if (h.session.status(quest.id) !== 'active') break;
        await segment.advanceGoal(goal);
        h.session.questBook.commit(h.session.questBook.plan({ type: 'refresh' }));
      }
      if (h.session.status(quest.id) === 'active' && quest.goals.every(goal =>
        (h.session.quests.get(quest.id)?.goals[goal.id] ?? 0) >= goal.quantity,
      )) setReady(h, quest);
      h.session.questBook.commit(h.session.questBook.plan({ type: 'refresh' }));
    },
    async deliver() {
      if (h.session.status(quest.id) === 'active') await segment.advanceAllGoals();
      if (h.session.status(quest.id) !== 'ready') return;
      if (quest.delivery) {
        const readyMaps = placesToMaps(quest.places?.ready);
        const mapId = readyMaps.find(map => index.speakers.some(source =>
          source.map === map && speakerMatches(source, quest.delivery, quest.deliveryCharacterId),
        )) ?? readyMaps[0] ?? firstSpot(quest, 'ready').map;
        const spot = spotOnMap(quest, 'ready', mapId);
        placeAt(h, spot.map, spot);
        await h.idle();
        setReady(h, quest);
        h.session.questBook.clearDebugOverrides();
        h.session.questBook.commit(h.session.questBook.plan({ type: 'refresh' }));
        const delivery = findVisible(h, quest.deliveryCharacterId, quest.delivery)
          ?? await ensureSpeaker(h, quest.deliveryCharacterId, quest.delivery, spot.map);
        assert.ok(delivery, `任务 ${quest.id} 的交付人 ${quest.deliveryCharacterId ?? quest.delivery} 在 ${spot.map} 不可见`);
        await interactWith(h, delivery);
      }
      if (h.session.status(quest.id) !== 'completed' && quest.interactionEvent) {
        const gate = content.campaign.events.find(event => event.id === quest.interactionEvent);
        if (gate) {
          await h.director.trigger({ id: gate.id, script: gate.script });
          await h.idle();
        }
      }
      if (h.session.status(quest.id) !== 'completed') {
        const event = (index.eventsCompletingQuest.get(quest.id) ?? []).find(entry => !entry.condition || h.session.evaluateCondition(entry.condition))
          ?? (index.eventsCompletingQuest.get(quest.id) ?? [])[0];
        if (event) {
          await h.director.trigger({ id: event.id, script: event.script });
          await h.idle();
        } else if (quest.completeScript) {
          await h.director.script(quest.completeScript);
          await h.idle();
        }
      }
      h.session.questBook.clearDebugOverrides();
      h.session.questBook.commit(h.session.questBook.plan({ type: 'refresh' }));
    },
    async complete() {
      await segment.accept();
      for (const gift of quest.onAcceptItems ?? []) {
        assert.ok(
          h.session.itemCount(gift.item) >= gift.quantity,
          `任务 ${quest.id} 接取赠品 ${gift.item} 未入包`,
        );
      }
      await segment.advanceAllGoals();
      await segment.deliver();
    },
    assertCompleted() {
      assert.equal(h.session.status(quest.id), 'completed', `任务 ${quest.id} 未完成`);
      assert.ok(h.session.rewardReceiptFor(quest.id), `任务 ${quest.id} 没有奖励收据`);
      const popups = h.popups.filter(popup => popup === `complete:${quest.id}`);
      assert.ok(popups.length >= 1, `任务 ${quest.id} 没有完成弹窗`);
    },
  };
  return segment;
}

export function captureQuestSegmentSave(segment: QuestSegment): SaveGame<StoryWorldViewSnapshot> {
  const session = segment.h.session;
  const location = session.storyWorld.currentLocation ?? { ...content.campaign.start, facing: 'south' as const };
  const map = content.maps.get(location.map);
  assert.ok(map, `段场景存档地图不存在：${location.map}`);
  const portraits = Object.fromEntries(
    Object.keys(content.world.portraits).map(key => [key, { image: content.world.portraits[key]!.file, partyIcon: '' }]),
  );
  const startActor = content.campaign.start.actor;
  portraits[startActor] ??= { image: `assets/portraits/${startActor}.png`, partyIcon: '' };
  const captured = captureSessionSave(session, content.world, {
    storyClasses: content.storyClasses,
    menuPanels: {
      character: {
        portraits,
        classPortraits: {},
        combatLabels: [],
        labels: { statPoints: '', skillPoints: '', health: '', mana: '', experience: '' },
      },
    },
    captureSaveWorld: () => ({
      ok: true,
      map: { id: map.id, name: map.name },
      world: { location: { ...location }, generatedEntities: [] },
    }),
  });
  assert.equal(captured.ok, true, '段场景存档写出失败');
  if (!captured.ok) throw new Error('段场景存档写出失败');
  return JSON.parse(JSON.stringify(captured.record)) as SaveGame<StoryWorldViewSnapshot>;
}

export function restoreQuestSegment(record: SaveGame<StoryWorldViewSnapshot>) {
  return prepareSavedGame(record, {
    campaign: content.campaign,
    world: content.world,
    storyClasses: content.storyClasses,
    items: content.items,
    characterStats: content.stats,
    battleCatalog: content.battle,
    companions: content.companions,
  });
}

export { mapsForQuest };
