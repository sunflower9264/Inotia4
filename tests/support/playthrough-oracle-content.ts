import type { Campaign, CampaignQuest } from '../../src/domain/campaign.ts';
import type { ActorDefinition, ActorMarker, EntityPlacement, QuestStatus, StoryCondition, StoryEventConditionStatus, StoryWorldValue } from '../../src/domain/content.ts';
import type { StoryPlace } from '../../src/domain/story-graph.ts';
import type { StoryEvent } from '../../src/domain/story-graph.ts';
import type { PerformanceAction } from '../../src/domain/story-performance.ts';
import type {
  OracleContent,
  OracleCoverageSets,
  OracleEntity,
  OracleSessionState,
  OracleStoryEntity,
} from './playthrough-oracle-types.ts';

export function oracleStatus(state: OracleSessionState, questId: string): QuestStatus {
  return state.quests[questId] ?? 'locked';
}

export function oracleEventStatus(state: OracleSessionState, eventId: string): StoryEventConditionStatus {
  if (state.eventStatuses?.[eventId]) return state.eventStatuses[eventId]!;
  if (state.runningEventIds?.includes(eventId)) return 'running';
  return state.completedEvents.includes(eventId) ? 'completed' : 'idle';
}

export function oracleEncounterStatus(state: OracleSessionState, encounterId: string): string | undefined {
  if (state.encounterStatuses?.[encounterId]) return state.encounterStatuses[encounterId];
  return state.activeEncounters.find(encounter => encounter.definitionId === encounterId || encounter.id === encounterId)?.status;
}

/** 独立条件求值：只读内容与中性状态快照，不调用 Session。 */
export function evaluateOracleCondition(
  condition: StoryCondition | undefined,
  content: OracleContent,
  state: OracleSessionState,
): boolean {
  if (!condition) return true;
  switch (condition.type) {
    case 'always':
      return condition.value;
    case 'all':
      return condition.conditions.every(child => evaluateOracleCondition(child, content, state));
    case 'any':
      return condition.conditions.some(child => evaluateOracleCondition(child, content, state));
    case 'not':
      return !evaluateOracleCondition(condition.condition, content, state);
    case 'quest': {
      const status = oracleStatus(state, condition.quest);
      if (condition.status === 'accepted') return status === 'active' || status === 'ready' || status === 'completed';
      if (condition.status === 'settled') {
        return status === 'completed' || (state.questCompletedCycles?.[condition.quest] ?? 0) > 0;
      }
      return status === condition.status;
    }
    case 'event':
      return oracleEventStatus(state, condition.event) === condition.status;
    case 'encounter':
      return oracleEncounterStatus(state, condition.encounter) === condition.status;
    case 'choice':
      return state.choices[condition.choice] === condition.value;
    case 'flag':
      return state.flags.includes(condition.flag) === (condition.value ?? true);
    case 'flag-count': {
      let total = 0;
      for (const entry of condition.flags) if (state.flags.includes(entry.flag)) total += entry.weight ?? 1;
      if (condition.atLeast !== undefined && total < condition.atLeast) return false;
      if (condition.atMost !== undefined && total > condition.atMost) return false;
      return true;
    }
    case 'world': {
      const value: StoryWorldValue | undefined =
        condition.key === 'map' && state.location ? state.location.map : state.worldValues?.[condition.key];
      return value === condition.value;
    }
    case 'money':
      return state.money >= condition.atLeast;
    case 'item':
      return (state.itemCounts?.[condition.item] ?? 0) >= condition.atLeast;
  }
}

export function oracleExitId(mapId: string, exit: { id?: string; destination: string; x: number; y: number; width: number; height: number }): string {
  return exit.id ?? `${mapId}:${exit.destination}:${exit.x}:${exit.y}:${exit.width}:${exit.height}`;
}

export function oracleExitOpen(
  content: OracleContent,
  state: OracleSessionState,
  mapId: string,
  exit: { id?: string; destination: string; x: number; y: number; width: number; height: number },
): boolean {
  const id = oracleExitId(mapId, exit);
  for (const [key, enabled] of state.exits ?? []) {
    if (key === id) return enabled;
  }
  const rule = content.campaign.exitRules?.find(entry => entry.map === mapId && entry.id === id);
  return !rule || evaluateOracleCondition(rule.condition, content, state);
}

export function oracleRunningQuestIds(content: OracleContent, state: OracleSessionState): string[] {
  if (state.runningQuestIds) return [...state.runningQuestIds];
  return content.campaign.quests
    .filter(quest => ['active', 'ready'].includes(oracleStatus(state, quest.id)))
    .map(quest => quest.id);
}

function placeMaps(place: StoryPlace | undefined): string[] {
  if (!place) return [];
  if (place.type === 'fixed') return [place.map];
  if (place.type === 'alternatives') return place.spots.map(spot => spot.map);
  return [];
}

function eventMaps(event: StoryEvent | undefined): string[] {
  if (!event) return [];
  const maps = new Set<string>();
  if (event.map) maps.add(event.map);
  if (event.place?.type === 'fixed') maps.add(event.place.map);
  if (event.place?.type === 'alternatives') for (const spot of event.place.spots) maps.add(spot.map);
  return [...maps];
}

const interactionEventMapsCache = new WeakMap<Campaign, Map<string, string>>();

function oracleInteractionEventMaps(campaign: Campaign): Map<string, string> {
  const cached = interactionEventMapsCache.get(campaign);
  if (cached) return cached;
  const result = new Map<string, string>();
  for (const event of campaign.events) {
    if (event.source !== 'event' && event.source !== 'quest' && event.source !== 'interaction') continue;
    const maps = eventMaps(event);
    if (maps.length === 1) result.set(event.id, maps[0]!);
  }
  for (const quest of campaign.quests) {
    const event = campaign.events.find(candidate => candidate.id === quest.interactionEvent);
    if (!event) continue;
    const maps = eventMaps(event);
    if (maps.length === 1) result.set(event.id, maps[0]!);
  }
  interactionEventMapsCache.set(campaign, result);
  return result;
}

function oracleStoryPlaced(content: OracleContent, state: OracleSessionState, entityId: string | undefined, mapId: string | undefined): boolean {
  if (entityId === undefined || mapId === undefined) return false;
  if (oracleStoryEntityIsPlaced(content, state, entityId, mapId)) return true;
  return content.campaign.placements.some(placement =>
    placement.id === entityId
    && placement.map === mapId
    && placement.authority === 'registered'
    && placement.condition.type !== 'always'
    && evaluateOracleCondition(placement.condition, content, state));
}

export function oracleStoryEntityIsPlaced(content: OracleContent, state: OracleSessionState, entityId: string, mapId: string): boolean {
  const entity = state.storyEntities.find(candidate => candidate.id === entityId);
  if (!entity || entity.removed || entity.authority === 'static' || entity.map !== mapId) return false;
  if (entity.mapVisit !== undefined && entity.mapVisit !== state.mapVisit) return false;
  return content.maps.has(mapId);
}

function matchesQuestActor(quest: CampaignQuest, actor: string, characterId: string | undefined, delivery: boolean): boolean {
  const expectedActor = delivery ? (quest.delivery ?? quest.giver) : quest.giver;
  const expectedCharacter = delivery ? (quest.deliveryCharacterId ?? quest.giverCharacterId) : quest.giverCharacterId;
  return characterId !== undefined && expectedCharacter !== undefined
    ? characterId === expectedCharacter
    : actor === expectedActor;
}

export function oracleQuestGoalProgress(state: OracleSessionState, questId: string, goalId: string): number {
  return state.questProgress?.[questId]?.[goalId] ?? 0;
}

export function oracleWaitingGoalEntries(
  content: OracleContent,
  state: OracleSessionState,
  target: string,
  characterId?: string,
): { quest: CampaignQuest; goal: CampaignQuest['goals'][number] }[] {
  const result: { quest: CampaignQuest; goal: CampaignQuest['goals'][number] }[] = [];
  for (const id of oracleRunningQuestIds(content, state)) {
    if (oracleStatus(state, id) !== 'active') continue;
    const quest = content.campaign.quests.find(candidate => candidate.id === id);
    if (!quest) continue;
    for (const goal of quest.goals) {
      if (goal.kind !== 'talk' && goal.kind !== 'interact') continue;
      if (oracleQuestGoalProgress(state, id, goal.id) >= goal.quantity) continue;
      const matched = characterId !== undefined && goal.characterId !== undefined
        ? goal.characterId === characterId
        : goal.target === target;
      if (matched) result.push({ quest, goal });
    }
  }
  return result;
}

export function oracleCanInteract(
  content: OracleContent,
  state: OracleSessionState,
  target: string,
  characterId?: string,
): boolean {
  return oracleWaitingGoalEntries(content, state, target, characterId).length > 0;
}

function oracleInteractionAllowed(
  content: OracleContent,
  quest: CampaignQuest,
  mapId: string | undefined,
  status: QuestStatus,
  storyPlaced: boolean,
): boolean {
  if (!mapId) return true;
  if (quest.interactionEvent) {
    const eventMap = oracleInteractionEventMaps(content.campaign).get(quest.interactionEvent);
    if (eventMap !== undefined) return eventMap === mapId;
  }
  if (status === 'ready' && !storyPlaced) {
    const maps = placeMaps(quest.places?.ready);
    if (maps.length && !maps.includes(mapId)) return false;
  }
  if (status === 'available' && !storyPlaced) {
    const maps = placeMaps(quest.places?.available);
    if (maps.length && !maps.includes(mapId)) return false;
  }
  return true;
}

function npcQuestSlotFor(
  content: OracleContent,
  state: OracleSessionState,
  actor: string,
  characterId: string | undefined,
  mapId: string | undefined,
  storyPlaced: boolean,
): CampaignQuest | undefined {
  const running = oracleRunningQuestIds(content, state);
  for (const id of running) {
    if (oracleStatus(state, id) !== 'ready') continue;
    const quest = content.campaign.quests.find(candidate => candidate.id === id);
    if (quest && oracleInteractionAllowed(content, quest, mapId, 'ready', storyPlaced)
      && matchesQuestActor(quest, actor, characterId, true)) return quest;
  }
  const kindByQuest = new Map<string, 'main' | 'side'>();
  for (const group of content.campaign.questGroups) for (const id of group.questIds) kindByQuest.set(id, group.kind);
  const available = content.campaign.quests.filter(quest =>
    oracleStatus(state, quest.id) === 'available'
    && oracleInteractionAllowed(content, quest, mapId, 'available', storyPlaced)
    && matchesQuestActor(quest, actor, characterId, false));
  const main = available.find(quest => kindByQuest.get(quest.id) === 'main');
  if (main) return main;
  if (available.length) return available[0];
  for (const id of running) {
    if (oracleStatus(state, id) !== 'active') continue;
    const quest = content.campaign.quests.find(candidate => candidate.id === id);
    if (quest && oracleInteractionAllowed(content, quest, mapId, 'active', storyPlaced)
      && matchesQuestActor(quest, actor, characterId, true)) return quest;
  }
  return undefined;
}

function oracleQuestScriptWaiting(content: OracleContent, state: OracleSessionState, quest: CampaignQuest): boolean {
  const interactionScript = quest.interactionEvent
    ? content.campaign.events.find(event => event.id === quest.interactionEvent)?.script
    : undefined;
  const script = quest.completeScript ?? interactionScript;
  if (script === undefined) return false;
  return (state.waitingRuns ?? []).some(run => run.script === script);
}

export function oracleNpcQuestSlot(
  content: OracleContent,
  state: OracleSessionState,
  actor: string,
  characterId: string | undefined,
  entityId: string | undefined,
  mapId: string | undefined,
): CampaignQuest | undefined {
  const storyPlaced = oracleStoryPlaced(content, state, entityId, mapId);
  const slot = npcQuestSlotFor(content, state, actor, characterId, mapId, storyPlaced);
  return slot && !oracleQuestScriptWaiting(content, state, slot) ? slot : undefined;
}

function activeGoalMarker(
  content: OracleContent,
  state: OracleSessionState,
  actor: string,
  characterId: string | undefined,
  mapId: string | undefined,
  storyPlaced: boolean,
): boolean {
  for (const id of oracleRunningQuestIds(content, state)) {
    if (oracleStatus(state, id) !== 'active') continue;
    const quest = content.campaign.quests.find(candidate => candidate.id === id);
    if (!quest || !oracleInteractionAllowed(content, quest, mapId, 'active', storyPlaced)) continue;
    for (const goal of quest.goals) {
      if (goal.kind !== 'talk' && goal.kind !== 'interact') continue;
      const matched = characterId !== undefined && goal.characterId !== undefined
        ? goal.characterId === characterId
        : goal.target === actor;
      if (matched && oracleQuestGoalProgress(state, id, goal.id) < goal.quantity) return true;
    }
  }
  return false;
}

export function oracleMarker(
  content: OracleContent,
  state: OracleSessionState,
  actor: string,
  characterId: string | undefined,
  entityId: string | undefined,
  mapId: string | undefined,
): ActorMarker | null {
  const storyPlaced = oracleStoryPlaced(content, state, entityId, mapId);
  const slot = npcQuestSlotFor(content, state, actor, characterId, mapId, storyPlaced);
  if (slot && oracleQuestScriptWaiting(content, state, slot)) return null;
  const slotStatus = slot ? oracleStatus(state, slot.id) : null;
  if (slotStatus === 'ready' || slotStatus === 'available') return slotStatus;
  if (activeGoalMarker(content, state, actor, characterId, mapId, storyPlaced)) return 'talk';
  return slotStatus === 'active' ? 'active' : null;
}

export function oracleHasNearEvent(
  content: OracleContent,
  state: OracleSessionState,
  entity: Pick<EntityPlacement, 'id' | 'actor' | 'characterId'>,
  mapId: string | undefined,
): boolean {
  const done = new Set(state.completedEvents);
  let replay = false;
  for (const event of content.campaign.events) {
    if (event.source !== 'near' || event.near !== entity.actor) continue;
    if (event.map !== undefined && event.map !== mapId) continue;
    if (event.entity !== undefined && event.entity !== entity.id) continue;
    if (event.nearCharacterId !== undefined && event.nearCharacterId !== entity.characterId) continue;
    if (state.runningEventIds?.includes(event.id)) continue;
    const completed = done.has(event.id);
    if (completed && !event.repeat) continue;
    if (event.condition && !evaluateOracleCondition(event.condition, content, state)) continue;
    if (!completed) return true;
    replay = true;
  }
  return replay;
}

export interface OracleInteractionFacts {
  chest: boolean;
  spring: boolean;
  service?: ActorDefinition['service'];
  objectiveActive: boolean;
  questSlot: boolean;
  shop: boolean;
  hasShop: boolean;
}

export function oracleInteractionFacts(
  content: OracleContent,
  state: OracleSessionState,
  entity: OracleEntity,
  mapId: string,
): OracleInteractionFacts {
  const actor = content.world.actors[entity.actor];
  const chest = !!actor?.chest;
  const spring = !!entity.spring;
  const service = actor?.service;
  const hasShop = content.shopActors?.has(entity.actor) ?? false;
  const shop = !chest && !spring && !service ? hasShop : false;
  const slot = oracleNpcQuestSlot(content, state, entity.actor, entity.characterId, entity.id, mapId);
  const slotStatus = slot ? oracleStatus(state, slot.id) : undefined;
  const objectiveActive = oracleCanInteract(content, state, entity.objective ?? entity.actor, entity.characterId);
  const takesQuestSlot = objectiveActive
    || (!!slot && (slotStatus === 'available' || slotStatus === 'ready'))
    || oracleHasNearEvent(content, state, entity, mapId);
  const questSlot = Boolean(!chest && !spring && (service || (shop && !objectiveActive)) && takesQuestSlot);
  return {
    chest,
    spring,
    ...(service !== undefined ? { service } : {}),
    objectiveActive,
    questSlot,
    shop,
    hasShop,
  };
}

/** 独立交互动作真值表。 */
export function oracleInteractionActionKind(facts: OracleInteractionFacts): string {
  if (facts.chest) return 'chest';
  if (facts.spring) return 'spring';
  if (facts.service && facts.questSlot) return 'story';
  if (facts.service === 'fusion-machine') return 'crafting';
  if (facts.service === 'soul-healer') return 'soul-healer';
  if (facts.service === 'legendary-sword') return 'legendary-sword';
  if (facts.service === 'innkeeper') return 'innkeeper';
  if (facts.shop && !facts.objectiveActive && !facts.questSlot) return 'shop';
  return 'story';
}

export function oracleInteractionRank(
  content: OracleContent,
  state: OracleSessionState,
  entity: OracleEntity,
  mapId: string,
): 0 | 1 | 2 | null {
  const actor = content.world.actors[entity.actor];
  const facts = oracleInteractionFacts(content, state, entity, mapId);
  const slot = oracleNpcQuestSlot(content, state, entity.actor, entity.characterId, entity.id, mapId);
  const canInteract = oracleCanInteract(
    content,
    state,
    entity.objective ?? entity.actor,
    entity.characterId,
  );
  if (canInteract || (slot && oracleStatus(state, slot.id) === 'ready')) return 0;
  const marker = oracleMarker(content, state, entity.actor, entity.characterId, entity.id, mapId);
  if (marker === 'ready' || marker === 'available' || marker === 'talk'
    || oracleHasNearEvent(content, state, entity, mapId)) return 1;
  if (actor?.service || actor?.chest || entity.spring || actor?.description || entity.hint || entity.objective || facts.hasShop) {
    return 2;
  }
  return null;
}

function oracleCompanionLinks(content: OracleContent): {
  byCharacter: ReadonlyMap<string, ReadonlySet<string>>;
  byActor: ReadonlyMap<string, ReadonlySet<string>>;
} {
  const cached = companionLinkCache.get(content);
  if (cached) return cached;
  const byCharacter = new Map<string, Set<string>>();
  const byActor = new Map<string, Set<string>>();
  const link = (table: Map<string, Set<string>>, key: string, memberId: string) => {
    const set = table.get(key);
    if (set) set.add(memberId);
    else table.set(key, new Set([memberId]));
  };
  const visitCast = (cast: readonly { memberId?: string; characterId?: string; actor?: string }[]) => {
    for (const member of cast) {
      if (!member.memberId) continue;
      if (member.characterId) link(byCharacter, member.characterId, member.memberId);
      if (member.actor) link(byActor, member.actor, member.memberId);
    }
  };
  for (const script of Object.values(content.campaign.scripts)) {
    for (const node of script.nodes) {
      if (node.stage) visitCast(node.stage.cast);
      for (const action of node.presentation) if (action.type === 'stage') visitCast(action.cast);
    }
  }
  for (const definition of Object.values(content.companions?.definitions ?? {})) {
    if (definition.source === 'story') link(byActor, definition.actor, `story-${definition.id}`);
  }
  const result = { byCharacter, byActor };
  companionLinkCache.set(content, result);
  return result;
}

const companionLinkCache = new WeakMap<OracleContent, {
  byCharacter: ReadonlyMap<string, ReadonlySet<string>>;
  byActor: ReadonlyMap<string, ReadonlySet<string>>;
}>();

function companionInParty(content: OracleContent, state: OracleSessionState, entity: Pick<EntityPlacement, 'actor' | 'characterId'>): boolean {
  const links = oracleCompanionLinks(content);
  const members = new Set(state.partyMemberIds);
  if (entity.characterId !== undefined) {
    for (const member of links.byCharacter.get(entity.characterId) ?? []) if (members.has(member)) return true;
  }
  for (const member of links.byActor.get(entity.actor) ?? []) if (members.has(member)) return true;
  return false;
}

function storyEntityState(storyEntities: readonly OracleStoryEntity[], id: string): OracleStoryEntity | undefined {
  return storyEntities.find(entity => entity.id === id);
}

function storyWorldVisible(state: OracleSessionState, id: string): boolean {
  const stored = storyEntityState(state.storyEntities, id);
  if (!stored) return true;
  if (stored.mapVisit !== undefined && stored.mapVisit !== state.mapVisit) return true;
  return !stored.removed && stored.visible !== false;
}

function oracleProjectionActorVisible(
  state: OracleSessionState,
  mapId: string,
  entity: Pick<OracleEntity, 'id' | 'characterId'> & { actor?: string },
): boolean {
  if (entity.id && state.activeEncounters.some(encounter =>
    encounter.map === mapId
    && encounter.status === 'active'
    && encounter.barriers?.some(barrier => `${encounter.id}:barrier:${barrier.id}` === entity.id))) return true;
  const absentKey = JSON.stringify(['absent-actor', mapId, entity.characterId ?? entity.actor ?? '']);
  return !state.flags.includes(absentKey);
}

function oracleActorVisible(
  content: OracleContent,
  state: OracleSessionState,
  mapId: string,
  entity: Pick<OracleEntity, 'id' | 'actor' | 'characterId' | 'authority'>,
): boolean {
  if (!oracleProjectionActorVisible(state, mapId, entity)) return false;
  if (entity.id && state.activeEncounters.some(encounter =>
    encounter.map === mapId
    && encounter.status === 'active'
    && encounter.barriers?.some(barrier => `${encounter.id}:barrier:${barrier.id}` === entity.id))) return true;
  if (companionInParty(content, state, entity)) return false;
  if (entity.authority !== undefined && entity.authority !== 'static') return true;
  const rules = content.campaign.entityRules ?? [];
  if (entity.characterId !== undefined) {
    for (const rule of rules) {
      if (rule.map === mapId && rule.characterId === entity.characterId && !evaluateOracleCondition(rule.condition, content, state)) return false;
    }
  }
  for (const rule of rules) {
    if (rule.map === mapId && rule.characterId === undefined && rule.actor === entity.actor
      && !evaluateOracleCondition(rule.condition, content, state)) return false;
  }
  return true;
}

function oracleOneTimeChest(content: OracleContent, state: OracleSessionState, mapId: string, entityId: string): boolean {
  if (oracleStoryEntityIsPlaced(content, state, entityId, mapId)) return true;
  return content.campaign.placements.some(placement =>
    placement.map === mapId && placement.id === entityId && placement.authority === 'story');
}

export function oracleChestOpened(content: OracleContent, state: OracleSessionState, mapId: string, entityId: string): boolean {
  const oneTime = oracleOneTimeChest(content, state, mapId, entityId);
  const key = `${mapId}:${entityId}`;
  const list = oneTime ? state.chests?.consumed : state.chests?.opened;
  return !!list?.includes(key);
}

function effectiveAppearanceActor(content: OracleContent, state: OracleSessionState, entity: Pick<OracleEntity, 'actor'>): ActorDefinition | undefined {
  const appearanceId = state.appearanceOverrides?.[entity.actor] ?? entity.actor;
  return content.world.actors[appearanceId] ?? content.world.actors[entity.actor];
}

function oracleWorldEntityVisible(
  content: OracleContent,
  state: OracleSessionState,
  mapId: string,
  entity: OracleEntity,
): boolean {
  if (!oracleActorVisible(content, state, mapId, entity)) return false;
  if (!storyWorldVisible(state, entity.id)) return false;
  if (entity.condition && !evaluateOracleCondition(entity.condition, content, state)) return false;
  const actor = effectiveAppearanceActor(content, state, entity);
  const fading = state.fadingEntityIds?.includes(entity.id) ?? false;
  if (actor?.chest && !fading && oracleChestOpened(content, state, mapId, entity.id)) return false;
  if (actor?.service === 'legendary-sword' && state.pulledSwords?.includes(`${mapId}:${entity.id}`)) return false;
  return true;
}

function replacesMapEntity(authored: EntityPlacement, entity: EntityPlacement): boolean {
  return authored.characterId && entity.characterId
    ? authored.characterId === entity.characterId
    : authored.actor === entity.actor;
}

export interface OracleProjectionExpectation {
  projected: OracleEntity[];
  visible: OracleEntity[];
}

/** 按地图基础实体、campaign.placements/entityRules、开箱/拔剑/淡出/队伍状态独立推导当前地图实体。 */
export function oracleExpectedMapProjection(
  content: OracleContent,
  state: OracleSessionState,
  mapId: string,
): OracleProjectionExpectation {
  const map = content.maps.get(mapId);
  if (!map) return { projected: [], visible: [] };
  const authored = content.campaign.placements.filter(placement => placement.map === mapId);
  const activeAuthored = authored.filter(placement => evaluateOracleCondition(placement.condition, content, state));
  const base: EntityPlacement[] = map.entities
    .filter(entity => !activeAuthored.some(authoredEntity => replacesMapEntity(authoredEntity, entity)))
    .map(entity => ({ ...entity, authority: 'static' as const }));
  const definitions = authored;
  const located = new Set(
    state.storyEntities
      .filter(entity => entity.authority === 'registered' && entity.map === mapId && !entity.removed
        && (entity.mapVisit === undefined || entity.mapVisit === state.mapVisit))
      .map(entity => entity.characterId ?? entity.actor),
  );
  const projected = new Map<string, OracleEntity>();
  for (const candidate of [...base, ...authored]) {
    if (candidate.authority !== 'registered' && located.has(candidate.characterId ?? candidate.actor)) continue;
    const stored = storyEntityState(state.storyEntities, candidate.id);
    const override = stored && !(stored.mapVisit !== undefined && stored.mapVisit !== state.mapVisit) ? stored : undefined;
    const mergedRaw: OracleEntity = {
      ...candidate,
      ...(override ?? {}),
      authority: override?.authority ?? candidate.authority,
    };
    if (override?.removed || (override?.map && override.map !== mapId)
      || !oracleProjectionActorVisible(state, mapId, mergedRaw)) continue;
    projected.set(candidate.id, mergedRaw);
  }
  for (const entity of state.storyEntities) {
    if (entity.removed || entity.map !== mapId) continue;
    if (entity.mapVisit !== undefined && entity.mapVisit !== state.mapVisit) continue;
    if (entity.authority !== 'registered' && located.has(entity.characterId ?? entity.actor)) continue;
    if (!entity.actor || !oracleProjectionActorVisible(state, mapId, entity)) continue;
    if (entity.x === undefined || entity.y === undefined || projected.has(entity.id)) continue;
    const definition = definitions.find(candidate => candidate.id === entity.id);
    projected.set(entity.id, {
      ...(definition ?? {}),
      ...entity,
      authority: entity.authority ?? definition?.authority,
      actor: entity.actor,
      x: entity.x,
      y: entity.y,
    });
  }
  for (const encounter of state.activeEncounters) {
    if (encounter.status !== 'active' || encounter.map !== mapId || !encounter.barriers?.length) continue;
    for (const barrier of encounter.barriers) {
      const id = `${encounter.id}:barrier:${barrier.id}`;
      if (projected.has(id)) continue;
      projected.set(id, {
        id,
        actor: barrier.actor,
        authority: 'story',
        x: barrier.x,
        y: barrier.y,
        visible: true,
        ...(barrier.characterId !== undefined ? { characterId: barrier.characterId } : {}),
        ...(barrier.facing !== undefined ? { facing: barrier.facing } : {}),
        ...(barrier.flip !== undefined ? { flip: barrier.flip } : {}),
      });
    }
  }
  const all = [...projected.values()];
  return {
    projected: all,
    visible: all.filter(entity => oracleWorldEntityVisible(content, state, mapId, entity)),
  };
}

/** 独立计算本幕稍后会出场的别名：leave 不抵消 appear/show，下一幕不算本幕。 */
export function oraclePendingEntranceAliases(actions: readonly PerformanceAction[]): string[] {
  const aliases: string[] = [];
  const seen = new Set<string>();
  const visit = (action: PerformanceAction | { type: string; target?: string; actions?: unknown[] }) => {
    if (action.type === 'stage') return;
    if (action.type === 'parallel') {
      for (const child of (action.actions ?? []) as PerformanceAction[]) visit(child);
      return;
    }
    if ((action.type === 'appear' || action.type === 'show') && action.target && !seen.has(action.target)) {
      seen.add(action.target);
      aliases.push(action.target);
    }
  };
  for (const action of actions) {
    if (action.type === 'stage') break;
    visit(action);
  }
  return aliases;
}

const eventExpectedMapsCache = new WeakMap<OracleContent, Map<string, string[]>>();

export function oracleEventExpectedMaps(content: OracleContent, eventId: string): readonly string[] {
  let cache = eventExpectedMapsCache.get(content);
  if (!cache) {
    cache = new Map();
    eventExpectedMapsCache.set(content, cache);
  }
  const cached = cache.get(eventId);
  if (cached) return cached;
  const event = content.campaign.events.find(candidate => candidate.id === eventId);
  if (!event) {
    cache.set(eventId, []);
    return [];
  }
  const maps = new Set(eventMaps(event));
  const script = content.campaign.scripts[event.script];
  if (script) {
    for (const node of script.nodes) {
      for (const action of node.presentation) {
        if (action.type === 'stage') {
          maps.add(action.map);
          break;
        }
      }
      for (const command of node.commands) {
        if (command.type === 'travel') maps.add(command.destination.map);
        if (command.type === 'world' && command.command.kind === 'travel') maps.add(command.command.destination.map);
      }
    }
  }
  const result = [...maps];
  cache.set(eventId, result);
  return result;
}

const mainQuestIdsCache = new WeakMap<OracleContent, ReadonlySet<string>>();

export function oracleMainQuestIds(content: OracleContent): ReadonlySet<string> {
  const cached = mainQuestIdsCache.get(content);
  if (cached) return cached;
  const result = new Set<string>();
  for (const group of content.campaign.questGroups) {
    if (group.kind === 'main') for (const id of group.questIds) result.add(id);
  }
  mainQuestIdsCache.set(content, result);
  return result;
}

/** 直接从 campaign.json 与 story-classes 推导覆盖期望 ID 集合。 */
export function deriveOracleCoverageExpectations(content: OracleContent): OracleCoverageSets {
  const quests = new Set<string>();
  const repeats = new Set<string>();
  for (const quest of content.campaign.quests) {
    quests.add(quest.id);
    if (quest.repeat) repeats.add(quest.id);
  }
  const events = new Set<string>();
  for (const event of content.campaign.events) events.add(event.id);
  const choiceCases = new Set<string>();
  const encounters = new Set<string>();
  const resets = new Set<string>();
  const skipHandover = new Set<string>();
  const endings = new Set<string>();
  for (const [scriptId, script] of Object.entries(content.campaign.scripts)) {
    for (const node of script.nodes) {
      if (node.exit.type === 'choice') {
        for (const value of Object.keys(node.exit.cases)) {
          choiceCases.add(`${scriptId}/${node.id}:${node.exit.choice}=${value}`);
        }
      }
      if (node.exit.type === 'waitEncounter') encounters.add(node.exit.encounter.id);
      for (const command of node.commands) {
        if (command.type !== 'quest') continue;
        if (command.command.type === 'reset-side-quests') {
          resets.add(`${scriptId}/${node.id}:reset-side-quests`);
        } else if (command.command.type === 'reset') {
          resets.add(`${scriptId}/${node.id}:reset:${command.command.quest}`);
        } else if (command.command.type === 'script-complete' && command.command.skipHandover) {
          skipHandover.add(`${scriptId}/${node.id}:${command.command.quest}`);
        }
      }
    }
  }
  // 结局 event ID 从事件脚本写入的 story:sequel:ending-* 标记推导。
  for (const event of content.campaign.events) {
    const script = content.campaign.scripts[event.script];
    if (!script) continue;
    const writesEnding = script.nodes.some(node => node.commands.some(command =>
      command.type === 'flag' && command.flag.startsWith('story:sequel:ending-')));
    if (writesEnding) endings.add(event.id);
  }
  const classes = new Set(content.storyClasses.classes.map(entry => entry.id));
  return {
    quests: [...quests].sort(),
    events: [...events].sort(),
    choiceCases: [...choiceCases].sort(),
    encounters: [...encounters].sort(),
    repeats: [...repeats].sort(),
    resets: [...resets].sort(),
    skipHandover: [...skipHandover].sort(),
    endings: [...endings].sort(),
    classes: [...classes].sort(),
  };
}

export function oracleEncounterBarriersForMap(
  state: OracleSessionState,
  mapId: string,
): { id: string; actor: string; x: number; y: number; flip?: boolean }[] {
  const barriers: { id: string; actor: string; x: number; y: number; flip?: boolean }[] = [];
  for (const encounter of state.activeEncounters) {
    if (encounter.status !== 'active' || encounter.map !== mapId) continue;
    for (const barrier of encounter.barriers ?? []) {
      barriers.push({
        id: `${encounter.id}:barrier:${barrier.id}`,
        actor: barrier.actor,
        x: barrier.x,
        y: barrier.y,
        ...(barrier.flip !== undefined ? { flip: barrier.flip } : {}),
      });
    }
  }
  return barriers;
}
