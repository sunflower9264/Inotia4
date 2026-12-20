import type { WorldIndex, WorldMap } from '../domain/content.ts';
import type { Campaign } from '../domain/campaign.ts';
import type { BattleCatalog } from '../domain/battle.ts';
import type { ItemCatalog } from '../domain/items.ts';
import { storyConditionReferences, type StoryCondition } from '../domain/story-condition.ts';
import type { StoryEncounter } from '../domain/story-world.ts';
import { storyExitId } from '../domain/story-world.ts';
import { flattenStoryActions, storyActions } from '../domain/story-script.ts';
import { MAX_STORY_CALL_DEPTH, storyExitTargets, type StoryCommand, type StoryEvent, type StoryNode, type StoryNodeRef } from '../domain/story-graph.ts';
import type { StoryCastMember, StoryStage } from '../domain/story-performance.ts';

interface ConditionReference {
  owner: string;
  value: StoryCondition | undefined;
}

export interface ConditionReferenceVocabulary {
  quests: ReadonlySet<string>;
  events: ReadonlySet<string>;
  choices: ReadonlySet<string>;
  flags: ReadonlySet<string>;
  /** Item ids a condition may reference; omit when the caller has no item catalog. */
  items?: ReadonlySet<string>;
  /** Whether a `world` condition key has a producer. */
  worldKey: (key: string) => boolean;
}

/** Campaign and world-map validation share this rule so both reject the same dangling references. */
export function validateConditionReferences(
  conditions: readonly ConditionReference[],
  vocabulary: ConditionReferenceVocabulary,
  fail: (owner: string, message: string) => void,
): void {
  for (const { owner, value } of conditions) {
    const refs = storyConditionReferences(value);
    for (const id of refs.quests) if (!vocabulary.quests.has(id)) fail(owner, `条件任务不存在 ${id}`);
    for (const id of refs.events) if (!vocabulary.events.has(id)) fail(owner, `条件事件不存在 ${id}`);
    for (const id of refs.choices) if (!vocabulary.choices.has(id)) fail(owner, `条件选择不存在 ${id}`);
    for (const id of refs.flags) if (!vocabulary.flags.has(id)) fail(owner, `条件标记没有来源 ${id}`);
    if (vocabulary.items) for (const id of refs.items) if (!vocabulary.items.has(id)) fail(owner, `条件物品不存在 ${id}`);
    for (const key of refs.world) if (!vocabulary.worldKey(key)) fail(owner, `世界条件没有来源 ${key}`);
  }
}

/** Choice ids authored by scripts and flag ids authored by scripts or events. */
export function scriptChoiceAndFlagSources(campaign: Campaign): { choices: Set<string>; flags: Set<string> } {
  const choices = new Set<string>();
  const flags = new Set(campaign.events.map(event => event.id));
  for (const script of Object.values(campaign.scripts)) {
    for (const node of script.nodes) {
      if (node.exit.type === 'choice') choices.add(node.exit.choice);
      for (const command of node.commands) {
        if (command.type === 'flag') flags.add(command.flag);
        if (command.type === 'choice') choices.add(command.choice);
        if (command.type === 'world' && command.command.kind === 'flag') flags.add(command.command.id);
        if (command.type === 'world' && command.command.kind === 'choice') choices.add(command.command.id);
      }
    }
  }
  return { choices, flags };
}

function allCampaignPlacements(campaign: Campaign) {
  return [...campaign.placements, ...(campaign.mapEntryPlacements ?? [])];
}

function addMapEntry(target: Map<string, Set<string>>, key: string, value: string): void {
  const existing = target.get(key);
  if (existing) existing.add(value);
  else target.set(key, new Set([value]));
}

function nodeClearsStage(node: StoryNode): boolean {
  return node.exit.type === 'waitEncounter'
    || node.commands.some(command => command.type === 'travel' || (command.type === 'world' && command.command.kind === 'travel'));
}

/** Computes active stage maps entering and leaving each `(script, node)` along control flow. */
function computeNodeStageMaps(campaign: Campaign): {
  entry: Map<string, Set<string>>;
  end: Map<string, Set<string>>;
} {
  const entry = new Map<string, Set<string>>();
  const end = new Map<string, Set<string>>();
  for (const [scriptName, script] of Object.entries(campaign.scripts)) {
    const queue: { ref: StoryNodeRef; map?: string; stack: StoryNodeRef[] }[] = [
      { ref: { script: scriptName, node: script.entry }, stack: [] },
    ];
    const seen = new Set<string>();
    while (queue.length) {
      const { ref, map, stack } = queue.pop()!;
      const identity = JSON.stringify([ref.script, ref.node, map ?? '', stack]);
      if (seen.has(identity)) continue;
      seen.add(identity);
      const nodeKey = `${ref.script}/${ref.node}`;
      if (map) addMapEntry(entry, nodeKey, map);
      const node = campaign.scripts[ref.script]?.nodes.find(candidate => candidate.id === ref.node);
      if (!node) continue;
      let activeMap = map;
      if (node.stage) activeMap = node.stage.map;
      for (const action of flattenStoryActions(node.presentation)) {
        if (action.type === 'stage') activeMap = action.map;
      }
      if (activeMap) addMapEntry(end, nodeKey, activeMap);
      const nextMap = nodeClearsStage(node) ? undefined : activeMap;
      if (node.exit.type === 'call') {
        if (stack.length < MAX_STORY_CALL_DEPTH) {
          queue.push({ ref: node.exit.target, map: nextMap, stack: [...stack, node.exit.then] });
        }
      } else if (node.exit.type === 'end' && stack.length) {
        queue.push({ ref: stack.at(-1)!, map: nextMap, stack: stack.slice(0, -1) });
      } else {
        for (const target of storyExitTargets(node.exit)) queue.push({ ref: target, map: nextMap, stack });
      }
    }
  }
  return { entry, end };
}

/** Only maps mentioned by authored story content need to be loaded at startup. */
export function storyReferenceMaps(campaign: Campaign): Set<string> {
  const ids = new Set([
    campaign.start.map,
    ...allCampaignPlacements(campaign).map(entity => entity.map),
    ...campaign.events.flatMap(event => event.map ? [event.map] : []),
    ...(campaign.exitRules ?? []).map(exit => exit.map),
    ...(campaign.enemyPlacements ?? []).map(enemy => enemy.map),
    ...(campaign.enemyRules ?? []).map(rule => rule.map),
    ...(campaign.entityRules ?? []).map(rule => rule.map),
  ]);
  for (const action of storyActions(campaign)) {
    if (action.type === 'stage') ids.add(action.map);
    if (action.type === 'world-object') {
      if (action.command.kind === 'place') ids.add(action.command.entity.map);
      if (action.command.kind === 'remove-character') ids.add(action.command.map);
    }
  }
  for (const script of Object.values(campaign.scripts)) for (const node of script.nodes) {
    if (node.stage) ids.add(node.stage.map);
    if (node.exit.type === 'waitEncounter') ids.add(node.exit.encounter.map);
    for (const command of node.commands) {
      if (command.type === 'travel') ids.add(command.destination.map);
      if (command.type === 'item-drop' && command.map) ids.add(command.map);
      if (command.type === 'encounter') ids.add(command.encounter.map);
      if (command.type === 'world') {
        if (command.command.kind === 'place') ids.add(command.command.entity.map);
        if (command.command.kind === 'actor-visibility' || command.command.kind === 'remove-character' || command.command.kind === 'enemy-availability') ids.add(command.command.map);
        if (command.command.kind === 'remove-enemy' && command.command.map) ids.add(command.command.map);
        if (command.command.kind === 'travel') ids.add(command.command.destination.map);
        if (command.command.kind === 'enemy-location' && command.command.location) ids.add(command.command.location.map);
        if (command.command.kind === 'encounter') ids.add(command.command.encounter.map);
      }
    }
  }
  return ids;
}

interface PlacedReferenceEntity {
  map: string;
  id: string;
  actor: string;
  characterId?: string;
}

interface CollectedReferenceEntities {
  entities: Set<string>;
  entityMaps: Map<string, Set<string>>;
  explicitEntityMaps: Map<string, Set<string>>;
  nearEntities: PlacedReferenceEntity[];
  characters: Set<string>;
}

function collectReferenceEntities(
  campaign: Campaign,
  maps: ReadonlyMap<string, WorldMap>,
  allPlacements: ReturnType<typeof allCampaignPlacements>,
  actions: ReturnType<typeof storyActions>,
  nodeStageMaps: ReturnType<typeof computeNodeStageMaps>,
): CollectedReferenceEntities {
  const entities = new Set<string>();
  const entityMaps = new Map<string, Set<string>>();
  const explicitEntityMaps = new Map<string, Set<string>>();
  const nearEntities: PlacedReferenceEntity[] = [];
  const characters = new Set<string>();
  const register = (entry: PlacedReferenceEntity, explicit: boolean): void => {
    entities.add(entry.id);
    addMapEntry(entityMaps, entry.id, entry.map);
    if (explicit) addMapEntry(explicitEntityMaps, entry.id, entry.map);
    nearEntities.push(entry);
    if (entry.characterId) characters.add(entry.characterId);
  };
  for (const map of maps.values()) {
    for (const entity of map.entities) register({ map: map.id, id: entity.id, actor: entity.actor, characterId: entity.characterId }, true);
  }
  for (const entity of allPlacements) {
    register({ map: entity.map, id: entity.id, actor: entity.actor, characterId: entity.characterId }, true);
  }
  for (const [scriptName, script] of Object.entries(campaign.scripts)) {
    for (const node of script.nodes) {
      const nodeKey = `${scriptName}/${node.id}`;
      for (const member of node.stage?.cast ?? []) if (member.characterId) characters.add(member.characterId);
      let activeMaps: readonly string[] = node.stage ? [node.stage.map] : [...(nodeStageMaps.entry.get(nodeKey) ?? [])];
      for (const action of flattenStoryActions(node.presentation)) {
        if (action.type === 'stage') {
          activeMaps = [action.map];
          continue;
        }
        if (action.type === 'world-object' && action.command.kind === 'place') {
          const placed = action.command.entity;
          const targetMaps = action.command.mapFromStage && activeMaps.length ? activeMaps : [placed.map];
          for (const mapId of targetMaps) {
            register({ map: mapId, id: placed.id, actor: placed.actor, characterId: placed.characterId }, !action.command.mapFromStage);
          }
        }
      }
      const endMaps = [...(nodeStageMaps.end.get(nodeKey) ?? [])];
      for (const command of node.commands) {
        if (command.type === 'world' && command.command.kind === 'place') {
          const placed = command.command.entity;
          const targetMaps = command.command.mapFromStage && endMaps.length ? endMaps : [placed.map];
          for (const mapId of targetMaps) {
            register({ map: mapId, id: placed.id, actor: placed.actor, characterId: placed.characterId }, !command.command.mapFromStage);
          }
        }
      }
    }
  }
  for (const action of actions) {
    if (action.type === 'stage') {
      for (const member of action.cast) if (member.characterId) characters.add(member.characterId);
    }
  }
  for (const quest of campaign.quests) {
    for (const change of quest.targetChanges ?? []) {
      const goal = quest.goals.find(candidate => candidate.id === change.goal);
      if (goal?.characterId) characters.add(goal.characterId);
    }
  }
  return { entities, entityMaps, explicitEntityMaps, nearEntities, characters };
}

function validateEncounterBarriers(
  encounter: StoryEncounter,
  targetMaps: readonly string[],
  actors: ReadonlySet<string>,
  characters: ReadonlySet<string>,
  point: (mapId: string, x: number, y: number, owner: string) => void,
  ensure: (value: unknown, message: string) => void,
): void {
  const barriers = encounter.barriers;
  if (!barriers) return;
  ensure(new Set(barriers.map(barrier => barrier.id)).size === barriers.length, '遭遇阻挡标识重复 ' + encounter.id);
  for (const barrier of barriers) {
    ensure(barrier.id, '遭遇阻挡标识为空 ' + encounter.id);
    ensure(actors.has(barrier.actor), '遭遇阻挡人物不存在 ' + barrier.actor);
    if (barrier.characterId !== undefined) ensure(characters.has(barrier.characterId), '遭遇阻挡人物身份不存在 ' + barrier.characterId);
    for (const mapId of targetMaps) point(mapId, barrier.x, barrier.y, `${encounter.id}/barrier/${barrier.id}`);
  }
}

function validateDeclarativeWorldRules(
  campaign: Campaign,
  deps: {
    worldMapIds: ReadonlySet<string>;
    maps: ReadonlyMap<string, WorldMap>;
    actors: ReadonlySet<string>;
    mapCharacters: ReadonlyMap<string, ReadonlySet<string>>;
    enemies: ReadonlySet<string>;
    quests: ReadonlySet<string>;
    items: ItemCatalog;
    point: (mapId: string, x: number, y: number, owner: string) => void;
    addCondition: (owner: string, value: StoryCondition | undefined) => void;
    ensure: (value: unknown, message: string) => void;
  },
): void {
  const { worldMapIds, maps, actors, mapCharacters, enemies, quests, items, point, addCondition, ensure } = deps;
  for (const enemy of campaign.enemyPlacements ?? []) {
    ensure(enemy.activeQuest || enemy.condition, '任务敌人缺少激活条件 ' + enemy.id);
    if (enemy.activeQuest) ensure(quests.has(enemy.activeQuest), '任务敌人引用任务不存在 ' + enemy.activeQuest);
    ensure(enemies.has(enemy.enemyId), '任务敌人不存在 ' + enemy.enemyId);
    if (enemy.rewardItem) ensure(items.items[enemy.rewardItem], '任务敌人奖励物品不存在 ' + enemy.rewardItem);
    point(enemy.map, enemy.x, enemy.y, enemy.id);
    if (enemy.condition) addCondition(enemy.id, enemy.condition);
  }
  const enemyRuleIds = new Set<string>();
  for (const rule of campaign.enemyRules ?? []) {
    ensure(rule.id && !enemyRuleIds.has(rule.id), '敌人规则标识无效或重复 ' + rule.id);
    enemyRuleIds.add(rule.id);
    ensure(worldMapIds.has(rule.map) && maps.has(rule.map), '敌人规则地图不存在 ' + rule.map);
    ensure(enemies.has(rule.enemyId), '敌人规则怪物不存在 ' + rule.enemyId);
    addCondition(rule.id, rule.condition);
  }
  const entityRuleIds = new Set<string>();
  for (const rule of campaign.entityRules ?? []) {
    ensure(rule.id && !entityRuleIds.has(rule.id), '实体规则标识无效或重复 ' + rule.id);
    entityRuleIds.add(rule.id);
    ensure(worldMapIds.has(rule.map) && maps.has(rule.map), '实体规则地图不存在 ' + rule.map);
    ensure(actors.has(rule.actor), '实体规则人物不存在 ' + rule.actor);
    if (rule.characterId !== undefined) ensure(mapCharacters.get(rule.map)?.has(rule.characterId), '实体规则人物身份不存在 ' + rule.characterId);
    addCondition(rule.id, rule.condition);
  }
}

function validateInteractiveFacilityBoundaries(
  campaign: Campaign,
  world: WorldIndex,
  maps: ReadonlyMap<string, WorldMap>,
  allPlacements: ReturnType<typeof allCampaignPlacements>,
  ensure: (value: unknown, message: string) => void,
): void {
  interface EntityFacilityRef {
    map: string;
    id: string;
    actor: string;
    characterId?: string;
    spring?: boolean;
    objective?: string;
  }
  const byId = new Map<string, EntityFacilityRef[]>();
  const byCharacter = new Map<string, EntityFacilityRef[]>();
  const record = (entry: EntityFacilityRef): void => {
    const listById = byId.get(entry.id);
    if (listById) listById.push(entry);
    else byId.set(entry.id, [entry]);
    if (entry.characterId) {
      const listByChar = byCharacter.get(entry.characterId);
      if (listByChar) listByChar.push(entry);
      else byCharacter.set(entry.characterId, [entry]);
    }
  };
  const isChestActor = (actorId: string | undefined): boolean => Boolean(actorId && world.actors[actorId]?.chest);
  const isFacility = (entry: EntityFacilityRef): boolean => isChestActor(entry.actor) || entry.spring === true;
  const forNearMap = (entries: readonly EntityFacilityRef[] | undefined, mapId: string | undefined): EntityFacilityRef[] =>
    (entries ?? []).filter(entry => !mapId || entry.map === mapId);

  for (const map of maps.values()) {
    for (const entity of map.entities) record({ map: map.id, ...entity });
  }
  for (const placement of allPlacements) record(placement);

  for (const entries of byId.values()) {
    for (const entry of entries) {
      if (isFacility(entry) && entry.objective) {
        ensure(false, '宝箱或泉水不能绑定任务交互目标 ' + entry.id);
      }
    }
  }
  for (const event of campaign.events) {
    if (event.source !== 'near') continue;
    if (isChestActor(event.near)) ensure(false, '近身剧情事件不能绑定可开启宝箱角色 ' + event.id);
    if (event.entity && forNearMap(byId.get(event.entity), event.map).some(isFacility)) {
      ensure(false, '近身剧情事件实体不能使用宝箱或泉水 ' + event.id);
    }
    if (event.nearCharacterId && forNearMap(byCharacter.get(event.nearCharacterId), event.map).some(isFacility)) {
      ensure(false, '近身剧情事件实体不能使用宝箱或泉水 ' + event.id);
    }
  }
  for (const quest of campaign.quests) {
    if (isChestActor(quest.giver) || isChestActor(quest.delivery)) {
      ensure(false, '任务发布或交付对象不能使用可开启宝箱角色 ' + quest.id);
    }
    for (const goal of quest.goals) {
      if (goal.kind !== 'interact' && goal.kind !== 'talk') continue;
      if (isChestActor(goal.target)) {
        ensure(false, `任务交互/对话目标不能使用可开启宝箱角色 ${quest.id}/${goal.id}`);
      }
      const matched = goal.characterId ? byCharacter.get(goal.characterId) : byId.get(goal.target);
      if (matched?.some(isFacility)) {
        ensure(false, `任务交互/对话目标实体不能使用宝箱或泉水 ${quest.id}/${goal.id}`);
      }
    }
  }
}

/** Runtime preparation and the build use the same references, including command-only events. */
export function validateStoryReferences(campaign: Campaign, world: WorldIndex, battle: BattleCatalog, maps: ReadonlyMap<string, WorldMap>, items: ItemCatalog): void {
  const ensure = (value: unknown, message: string): void => { if (!value) throw new Error('剧情引用无效：' + message); };
  const worldMapIds = new Set(world.maps.map(map => map.id));
  for (const id of storyReferenceMaps(campaign)) ensure(worldMapIds.has(id) && maps.has(id), '地图不存在 ' + id);
  const allPlacements = allCampaignPlacements(campaign);
  const actions = storyActions(campaign);
  const nodeStageMaps = computeNodeStageMaps(campaign);
  const { entities, entityMaps, explicitEntityMaps, nearEntities, characters } =
    collectReferenceEntities(campaign, maps, allPlacements, actions, nodeStageMaps);
  const mapCharacters = new Map<string, Set<string>>();
  for (const entity of nearEntities) if (entity.characterId) addMapEntry(mapCharacters, entity.map, entity.characterId);
  const checkEntityMap = (homesById: ReadonlyMap<string, ReadonlySet<string>>, id: string, map: string, message: string): void => {
    const homes = homesById.get(id);
    ensure(homes === undefined || homes.has(map), `${message}：${id} 在 ${[...homes ?? []].join('/')}，舞台在 ${map}`);
  };
  const actors = new Set(Object.keys(world.actors));
  const enemies = new Set(battle.enemies.map(enemy => enemy.id));
  const exits = new Map([...maps.values()].flatMap(map => map.exits.map(exit => [storyExitId(map.id, exit), map.id] as const)));
  const regionEventIds = new Set(campaign.events.filter(event => event.source === 'region').map(event => event.id));
  const commands: StoryCommand[] = [
    ...Object.values(campaign.scripts).flatMap(script => script.nodes.flatMap(node => node.commands)),
    ...actions.flatMap(action => action.type === 'world-object' ? [{ type: 'world' as const, command: action.command }] : []),
  ];
  for (const action of actions) {
    if (action.type === 'appear' && action.worldEntityId) ensure(entities.has(action.worldEntityId), '出场实体不存在 ' + action.worldEntityId);
  }
  const point = (mapId: string, x: number, y: number, owner: string): void => {
    const map = maps.get(mapId);
    ensure(map && x >= 0 && x < map.width && y >= 0 && y < map.height, '位置超出地图 ' + owner);
  };
  const quests = new Set(campaign.quests.map(quest => quest.id));
  for (const map of maps.values()) for (const spawn of map.questItemSpawns ?? []) {
    ensure(quests.has(spawn.quest), '地图任务物品引用任务不存在 ' + spawn.quest);
    ensure(items.items[spawn.item], '地图任务物品不存在 ' + spawn.item);
    point(map.id, spawn.x, spawn.y, spawn.id);
  }
  const validateEncounter = (value: StoryEncounter, stageMaps: readonly string[]): void => {
    ensure(value.spawns.length, '遭遇需要敌人 ' + value.id);
    const targetMaps = value.mapFromStage && stageMaps.length ? stageMaps : [value.map];
    if (value.mapFromStage) {
      for (const stageMap of stageMaps) {
        ensure(value.map === stageMap, `遭遇地图与舞台不一致 ${value.id}（声明 ${value.map}，舞台 ${stageMap}）`);
      }
    }
    for (const spawn of value.spawns) {
      ensure(enemies.has(spawn.enemyId), '遭遇敌人不存在 ' + spawn.enemyId);
      for (const mapId of targetMaps) point(mapId, spawn.x, spawn.y, value.id + '/' + spawn.id);
    }
    validateEncounterBarriers(value, targetMaps, actors, characters, point, ensure);
  };
  const conditionChecks: ConditionReference[] = [];
  const addCondition = (owner: string, value: StoryCondition | undefined): void => {
    conditionChecks.push({ owner, value });
  };
  const checkWorldCondition = (value: StoryCondition | undefined): void => {
    if (!value) return;
    if (value.type === 'all' || value.type === 'any') { value.conditions.forEach(checkWorldCondition); return; }
    if (value.type === 'not') { checkWorldCondition(value.condition); return; }
    if (value.type !== 'world') return;
    if (value.key === 'map') ensure(worldMapIds.has(String(value.value)), '条件地图不存在 ' + value.value);
    if (value.key === 'near-actor') ensure(actors.has(String(value.value)), '条件人物不存在 ' + value.value);
    if (value.key === 'near-entity') ensure(entities.has(String(value.value)), '条件实体不存在 ' + value.value);
    if (value.key.startsWith('region:')) ensure(regionEventIds.has(value.key.slice('region:'.length)), '条件区域不存在 ' + value.key);
  };
  for (const map of maps.values()) for (const entity of map.entities) addCondition(entity.id, entity.condition);
  ensure(actors.has(campaign.start.actor), '主角不存在 ' + campaign.start.actor);
  point(campaign.start.map, campaign.start.x, campaign.start.y, 'start');
  for (const placement of allPlacements) {
    ensure(actors.has(placement.actor), '人物不存在 ' + placement.actor);
    point(placement.map, placement.x, placement.y, placement.id);
    addCondition(placement.id, placement.condition);
  }
  for (const quest of campaign.quests) {
    if (quest.giver) ensure(actors.has(quest.giver), '任务交付人物不存在 ' + quest.giver);
    if (quest.delivery) ensure(actors.has(quest.delivery), '任务交付对象不存在 ' + quest.delivery);
    if (quest.giverCharacterId) ensure(characters.has(quest.giverCharacterId), '任务发布人物身份不存在 ' + quest.giverCharacterId);
    if (quest.deliveryCharacterId) ensure(characters.has(quest.deliveryCharacterId), '任务交付人物身份不存在 ' + quest.deliveryCharacterId);
    addCondition(quest.id, quest.availableWhen);
    for (const change of quest.targetChanges ?? []) {
      ensure(enemies.has(change.enemyId), '任务变身敌人不存在 ' + change.enemyId);
      ensure(actors.has(change.actor), '任务变身人物不存在 ' + change.actor);
      ensure(quest.goals.some(goal => goal.id === change.goal && goal.kind === 'interact' && goal.target === change.actor), '任务变身目标不匹配 ' + quest.id);
    }
    for (const target of quest.descriptionTargets ?? []) {
      ensure(actors.has(target.target) || entities.has(target.target), '任务说明人物不存在 ' + target.target);
      if (target.characterId) ensure(characters.has(target.characterId), '任务说明人物身份不存在 ' + target.characterId);
    }
    for (const goal of quest.goals) {
      if (goal.characterId) ensure(characters.has(goal.characterId), '任务目标人物身份不存在 ' + goal.characterId);
      if (goal.kind === 'defeat') ensure(enemies.has(goal.target), '任务敌人不存在 ' + goal.target);
      if (goal.kind === 'talk') ensure(actors.has(goal.target) || entities.has(goal.target), '任务对话人物不存在 ' + goal.target);
    }
  }
  for (const event of campaign.events) {
    if (event.near) ensure(actors.has(event.near), '近身人物不存在 ' + event.near);
    if (event.nearCharacterId) ensure(characters.has(event.nearCharacterId), '近身人物身份不存在 ' + event.nearCharacterId);
    addCondition(event.id, event.condition);
    if (event.entity) ensure(entities.has(event.entity), '事件实体不存在 ' + event.entity);
    if (event.region && event.map) {
      const map = maps.get(event.map);
      ensure(map && event.region.x < map.width && event.region.y < map.height && event.region.x + event.region.width > 0 && event.region.y + event.region.height > 0, '区域没有覆盖地图 ' + event.id);
    }
    if (event.source === 'near' && !event.map) {
      const nearMaps = new Set(nearEntities.filter(entity => entity.actor === event.near
        && (!event.nearCharacterId || entity.characterId === event.nearCharacterId)
        && (!event.entity || entity.id === event.entity)).map(entity => entity.map));
      ensure(nearMaps.size <= 1, `多图共用目标的近身事件缺少地图限定 ${event.id}（${[...nearMaps].sort().join('/')}）`);
    }
  }
  for (const rule of campaign.exitRules ?? []) { ensure(exits.get(rule.id) === rule.map, '出口不存在 ' + rule.id); addCondition(rule.id, rule.condition); }
  validateDeclarativeWorldRules(campaign, { worldMapIds, maps, actors, mapCharacters, enemies, quests, items, point, addCondition, ensure });
  validateInteractiveFacilityBoundaries(campaign, world, maps, allPlacements, ensure);
  const validateStage = (stage: StoryStage, nodeId: string): void => {
    for (const member of stage.cast) if (member.enemyId) ensure(enemies.has(member.enemyId), '舞台敌人不存在 ' + member.enemyId);
    const bindings = stage.cast.flatMap(member => member.worldEntityId ? [member.worldEntityId] : []);
    ensure(new Set(bindings).size === bindings.length, '同一舞台重复绑定世界实体 ' + nodeId);
    for (const id of bindings) {
      ensure(entities.has(id), '舞台世界实体不存在 ' + id);
      checkEntityMap(entityMaps, id, stage.map, '舞台绑定跨越地图');
    }
  };
  for (const [scriptName, script] of Object.entries(campaign.scripts)) for (const node of script.nodes) {
    const nodeKey = `${scriptName}/${node.id}`;
    if (node.exit.type === 'branch') addCondition(nodeKey, node.exit.condition);
    if (node.stage) validateStage(node.stage, node.id);
    let activeMaps: readonly string[] = node.stage ? [node.stage.map] : [...(nodeStageMaps.entry.get(nodeKey) ?? [])];
    for (const action of flattenStoryActions(node.presentation)) {
      if (action.type === 'stage') {
        activeMaps = [action.map];
        validateStage(action, node.id);
      } else if (action.type === 'appear' && action.worldEntityId) {
        for (const stageMap of activeMaps) checkEntityMap(entityMaps, action.worldEntityId, stageMap, '出场实体跨越地图');
      } else if (action.type === 'world-object' && action.command.kind === 'place' && action.command.mapFromStage) {
        for (const stageMap of activeMaps) {
          checkEntityMap(explicitEntityMaps, action.command.entity.id, stageMap, '演出摆放跨越地图');
        }
        const targetMaps = activeMaps.length ? activeMaps : [action.command.entity.map];
        for (const mapId of targetMaps) {
          point(mapId, action.command.entity.x, action.command.entity.y, action.command.entity.id);
        }
      }
    }
    const endMaps = [...(nodeStageMaps.end.get(nodeKey) ?? activeMaps)];
    if (node.exit.type === 'waitEncounter') {
      ensure(!!node.exit.outcomes.won, '遭遇缺少胜利出口 ' + node.exit.encounter.id);
      validateEncounter(node.exit.encounter, endMaps);
    }
    for (const command of node.commands) {
      if (command.type === 'encounter') validateEncounter(command.encounter, endMaps);
      if (command.type === 'world' && command.command.kind === 'encounter') validateEncounter(command.command.encounter, endMaps);
      if (command.type === 'world' && command.command.kind === 'place' && command.command.mapFromStage) {
        const targetMaps = endMaps.length ? endMaps : [command.command.entity.map];
        for (const mapId of targetMaps) point(mapId, command.command.entity.x, command.command.entity.y, command.command.entity.id);
      }
    }
  }
  const { choices, flags } = scriptChoiceAndFlagSources(campaign);
  validateConditionReferences(conditionChecks, {
    quests,
    events: new Set(campaign.events.map(event => event.id)),
    choices,
    flags,
    items: new Set(Object.keys(items.items)),
    worldKey: key => ['map', 'near-actor', 'near-entity', 'interaction'].includes(key) || key.startsWith('region:'),
  }, (_owner, message) => ensure(false, message));
  for (const { value } of conditionChecks) checkWorldCondition(value);
  for (const command of commands) {
    if (command.type === 'talk') ensure(actors.has(command.target) || entities.has(command.target), '对话命令人物不存在 ' + command.target);
    if (command.type === 'item-drop' && command.map) point(command.map, command.x, command.y, command.item);
    if (command.type === 'world') {
      const value = command.command;
      if (value.kind === 'place') { ensure(actors.has(value.entity.actor), '放置人物不存在 ' + value.entity.actor); if (!value.mapFromStage) point(value.entity.map, value.entity.x, value.entity.y, value.entity.id); }
      if (value.kind === 'show' || value.kind === 'hide' || value.kind === 'remove') ensure(entities.has(value.id), '操作实体不存在 ' + value.id);
      if (value.kind === 'enemy-availability') ensure(enemies.has(value.enemyId), '地图怪物不存在 ' + value.enemyId);
      if (value.kind === 'exit') ensure(exits.has(value.id), '操作出口不存在 ' + value.id);
      if (value.kind === 'remove-enemy') ensure(enemies.has(value.enemyId), '移除敌人不存在 ' + value.enemyId);
      if (value.kind === 'enemy-location') { ensure(enemies.has(value.enemyId), '登记敌人不存在 ' + value.enemyId); if (value.location) point(value.location.map, value.location.x, value.location.y, value.enemyId); }
      if (value.kind === 'actor-appearance') { ensure(actors.has(value.actor), '外观人物不存在 ' + value.actor); ensure(actors.has(value.appearance), '替换外观不存在 ' + value.appearance); }
      if (value.kind === 'travel') point(value.destination.map, value.destination.x, value.destination.y, 'travel');
    }
    if (command.type === 'travel') point(command.destination.map, command.destination.x, command.destination.y, 'travel');
  }
}

const BANNED_SCRIPT_WORLD_COMMANDS: Readonly<Record<string, string>> = {
  place: '请改用 campaign.placements、StoryEncounter.barriers 或舞台 presentation',
  remove: '请改用 campaign.placements[].condition 声明移除条件',
  hide: '请改用 campaign.placements[].condition 或 campaign.entityRules',
  show: '请改用 campaign.placements[].condition 或 campaign.entityRules',
  'remove-character': '请改用 campaign.entityRules / campaign.placements[].condition 或舞台 presentation',
  'actor-visibility': '请改用 campaign.entityRules 声明静态实体可见条件',
  'enemy-location': '请改用 campaign.enemyPlacements 声明剧情敌怪落点与条件',
  'enemy-availability': '请改用 campaign.enemyRules 声明静态敌怪可用条件',
};

function assertNoLocatedFlagCondition(owner: string, condition: StoryCondition | undefined): void {
  for (const flag of storyConditionReferences(condition).flags) {
    if (flag.startsWith('quest-npc-located-')) {
      throw new Error(`声明式世界契约违规：${owner} 禁止引用旧定位标记 ${flag}，请直接写事件或任务条件`);
    }
  }
}

function assertNoLegacyWorldEntityId(owner: string, id: string | undefined): void {
  if (id?.startsWith('quest-npc-located-')) {
    throw new Error(`声明式世界契约违规：${owner} 禁止使用旧定位标识前缀 ${id}，请改用语义标识 story-npc-*`);
  }
}

function assertNoLegacyPresentationIds(owner: string, actions: readonly StoryNode['presentation'][number][]): void {
  for (const action of actions) {
    if (action.type === 'stage') {
      for (const member of action.cast) assertNoLegacyWorldEntityId(owner, member.worldEntityId);
    } else if (action.type === 'appear') {
      assertNoLegacyWorldEntityId(owner, action.worldEntityId);
      if (action.worldEntityId) {
        throw new Error(`声明式世界契约违规：${owner} 禁止在 appear 动作中绑定世界实体 ${action.worldEntityId}，请改由 stage.cast 或纯舞台演员表现`);
      }
    } else if (action.type === 'parallel') {
      assertNoLegacyPresentationIds(owner, action.actions);
    }
  }
}

/** 正式战役禁止回流已迁移的命令式世界摆放/显隐/刷怪命令与旧 quest-npc-located-* 标记或实体标识。 */
export function validateDeclarativeWorldContract(campaign: Campaign): void {
  for (const [scriptId, script] of Object.entries(campaign.scripts)) {
    for (const node of script.nodes) {
      const owner = `${scriptId}/${node.id}`;
      for (const command of node.commands) {
        if (command.type === 'flag' && command.flag.startsWith('quest-npc-located-')) {
          throw new Error(`声明式世界契约违规：${owner} 禁止写入旧定位标记 ${command.flag}，请直接改用 campaign.placements[].condition`);
        }
        if (command.type !== 'world') continue;
        const wc = command.command;
        if (wc.kind === 'flag' && wc.id.startsWith('quest-npc-located-')) {
          throw new Error(`声明式世界契约违规：${owner} 禁止写入旧定位标记 ${wc.id}，请直接改用 campaign.placements[].condition`);
        }
        const replacement = BANNED_SCRIPT_WORLD_COMMANDS[wc.kind];
        if (replacement) {
          throw new Error(`声明式世界契约违规：${owner} 禁止使用命令式 world:${wc.kind}（${replacement}）`);
        }
      }
      for (const member of node.stage?.cast ?? []) assertNoLegacyWorldEntityId(owner, member.worldEntityId);
      assertNoLegacyPresentationIds(owner, node.presentation);
      if (node.exit.type === 'branch') assertNoLocatedFlagCondition(owner, node.exit.condition);
    }
  }
  const assertPlacementRule = (owner: string, placement: Campaign['placements'][number]): void => {
    assertNoLegacyWorldEntityId(owner, placement.id);
    assertNoLocatedFlagCondition(owner, placement.condition);
    if (placement.authority === 'registered' && placement.condition?.type === 'always') {
      throw new Error(`声明式世界契约违规：${owner} 的 authority 为 registered，禁止使用无条件 always（常驻 NPC 请用 authority: npc，阶段剧情角色请声明事件或任务条件）`);
    }
  };
  for (const placement of campaign.placements) assertPlacementRule(`placement:${placement.id}`, placement);
  for (const placement of campaign.mapEntryPlacements ?? []) assertPlacementRule(`mapEntry:${placement.id}`, placement);
  for (const rule of campaign.entityRules ?? []) assertNoLocatedFlagCondition(`entityRule:${rule.id}`, rule.condition);
  for (const rule of campaign.enemyRules ?? []) assertNoLocatedFlagCondition(`enemyRule:${rule.id}`, rule.condition);
  for (const placement of campaign.enemyPlacements ?? []) assertNoLocatedFlagCondition(`enemyPlacement:${placement.id}`, placement.condition);
  for (const event of campaign.events) assertNoLocatedFlagCondition(`event:${event.id}`, event.condition);
  for (const quest of campaign.quests) assertNoLocatedFlagCondition(`quest:${quest.id}`, quest.availableWhen);
  validateEncounterDeclarativeExclusivity(campaign);
}

function flagCountBounds(
  condition: Extract<StoryCondition, { type: 'flag-count' }>,
  setFlags: ReadonlySet<string>,
): { minTotal: number; maxTotal: number } {
  const weightsByFlag = new Map<string, number>();
  for (const entry of condition.flags) {
    weightsByFlag.set(entry.flag, (weightsByFlag.get(entry.flag) ?? 0) + (entry.weight ?? 1));
  }
  let minTotal = 0;
  let maxTotal = 0;
  for (const [flag, weight] of weightsByFlag) {
    if (setFlags.has(flag)) {
      minTotal += weight;
      maxTotal += weight;
    } else {
      minTotal += Math.min(0, weight);
      maxTotal += Math.max(0, weight);
    }
  }
  return { minTotal, maxTotal };
}

function conditionGuaranteedTrueWhileWaiting(
  condition: StoryCondition | undefined,
  eventId: string,
  setFlags: ReadonlySet<string>,
): boolean {
  if (!condition) return true;
  switch (condition.type) {
    case 'always': return condition.value;
    case 'event': return condition.event === eventId && condition.status === 'waiting';
    case 'flag': return setFlags.has(condition.flag) && (condition.value ?? true);
    case 'flag-count': {
      const { minTotal, maxTotal } = flagCountBounds(condition, setFlags);
      return (condition.atLeast === undefined || minTotal >= condition.atLeast)
        && (condition.atMost === undefined || maxTotal <= condition.atMost);
    }
    case 'not': return conditionForbidsWhileWaiting(condition.condition, eventId, setFlags);
    case 'all': return condition.conditions.every(child => conditionGuaranteedTrueWhileWaiting(child, eventId, setFlags));
    case 'any': return condition.conditions.some(child => conditionGuaranteedTrueWhileWaiting(child, eventId, setFlags));
    default: return false;
  }
}

function conditionForbidsWhileWaiting(
  condition: StoryCondition | undefined,
  eventId: string,
  setFlags: ReadonlySet<string>,
): boolean {
  if (!condition) return false;
  switch (condition.type) {
    case 'always': return !condition.value;
    case 'event': return condition.event === eventId && condition.status !== 'waiting';
    case 'flag': return setFlags.has(condition.flag) && condition.value === false;
    case 'flag-count': {
      if (condition.atLeast !== undefined && condition.atMost !== undefined && condition.atLeast > condition.atMost) {
        return true;
      }
      const { minTotal, maxTotal } = flagCountBounds(condition, setFlags);
      return (condition.atLeast !== undefined && maxTotal < condition.atLeast)
        || (condition.atMost !== undefined && minTotal > condition.atMost);
    }
    case 'not': return conditionGuaranteedTrueWhileWaiting(condition.condition, eventId, setFlags);
    case 'all': return condition.conditions.some(child => conditionForbidsWhileWaiting(child, eventId, setFlags));
    case 'any': return condition.conditions.length > 0 && condition.conditions.every(child => conditionForbidsWhileWaiting(child, eventId, setFlags));
    default: return false;
  }
}

function conditionReferencesQuest(condition: StoryCondition | undefined, questId: string): boolean {
  if (!condition) return false;
  if (condition.type === 'quest') return condition.quest === questId;
  if (condition.type === 'not') return conditionReferencesQuest(condition.condition, questId);
  if (condition.type === 'all' || condition.type === 'any') {
    return condition.conditions.some(child => conditionReferencesQuest(child, questId));
  }
  return false;
}

interface PreEncounterFacts {
  waitSetFlags: Set<string>;
  acceptedQuests: Set<string>;
  leftStageActors: Set<string>;
  leftWorldCast: StoryCastMember[];
}

function collectPreEncounterFacts(
  scriptId: string,
  script: Campaign['scripts'][string],
  waitNode: StoryNode,
  encounterMap: string,
): PreEncounterFacts {
  const nodesById = new Map(script.nodes.map(node => [node.id, node]));
  const visited = new Set<string>();
  const queue: { nodeId: string; stageMap?: string; castById: Map<string, StoryCastMember> }[] = [
    { nodeId: script.entry, castById: new Map() },
  ];
  const acceptedQuests = new Set<string>();
  const leftStageActors = new Set<string>();
  const leftWorldByEntity = new Map<string, StoryCastMember>();
  const flushLeft = (stageMap: string | undefined, leftInNode: Set<string>, castById: Map<string, StoryCastMember>): void => {
    if (stageMap !== encounterMap) return;
    for (const target of leftInNode) {
      const member = castById.get(target);
      if (!member || member.enemyId || member.memberId) continue;
      leftStageActors.add(member.actor);
      if (member.worldEntityId && member.visible !== false) leftWorldByEntity.set(member.worldEntityId, member);
    }
  };
  for (let head = 0; head < queue.length; head++) {
    const entry = queue[head]!;
    if (!entry.nodeId || visited.has(entry.nodeId)) continue;
    visited.add(entry.nodeId);
    const node = nodesById.get(entry.nodeId);
    if (!node) continue;
    for (const command of node.commands) {
      if (command.type === 'quest' && command.command.type === 'accept') acceptedQuests.add(command.command.quest);
    }
    let stageMap = node.stage?.map ?? entry.stageMap;
    let castById = new Map(node.stage ? node.stage.cast.map(member => [member.id, member]) : entry.castById);
    const leftInNode = new Set<string>();
    for (const action of flattenStoryActions(node.presentation)) {
      if (action.type === 'stage') {
        flushLeft(stageMap, leftInNode, castById);
        stageMap = action.map;
        castById = new Map(action.cast.map(member => [member.id, member]));
        leftInNode.clear();
      } else if (action.type === 'leave') {
        leftInNode.add(action.target);
      } else if (action.type === 'appear' || action.type === 'show') {
        leftInNode.delete(action.target);
      }
    }
    flushLeft(stageMap, leftInNode, castById);
    if (entry.nodeId === waitNode.id || node.exit.type === 'waitEncounter') continue;
    for (const ref of storyExitTargets(node.exit)) {
      if (ref.script === scriptId && !visited.has(ref.node)) queue.push({ nodeId: ref.node, stageMap, castById });
    }
  }
  const waitSetFlags = new Set<string>();
  for (const command of waitNode.commands) {
    if (command.type === 'flag') {
      if (command.value ?? true) waitSetFlags.add(command.flag);
      else waitSetFlags.delete(command.flag);
    } else if (command.type === 'world' && command.command.kind === 'flag') {
      if (command.command.value) waitSetFlags.add(command.command.id);
      else waitSetFlags.delete(command.command.id);
    }
  }
  return { waitSetFlags, acceptedQuests, leftStageActors, leftWorldCast: [...leftWorldByEntity.values()] };
}

function checkEventEncounterExclusivity(
  campaign: Campaign,
  event: StoryEvent,
  scriptId: string,
  waitNode: StoryNode,
  facts: PreEncounterFacts,
): void {
  if (waitNode.exit.type !== 'waitEncounter') return;
  const mapId = waitNode.exit.encounter.map;
  const { waitSetFlags, acceptedQuests, leftStageActors, leftWorldCast } = facts;
  for (const member of leftWorldCast) {
    const matchingPlacements = campaign.placements.filter(
      placement => placement.map === mapId && placement.id === member.worldEntityId,
    );
    if (matchingPlacements.length) {
      for (const placement of matchingPlacements) {
        if (!conditionForbidsWhileWaiting(placement.condition, event.id, waitSetFlags)) {
          throw new Error(
            `声明式世界契约违规：${event.id} (${scriptId}/${waitNode.id}) 离场摆放 ${placement.id} (${placement.actor}) 在等待战斗期间未声明隐藏条件`,
          );
        }
      }
    } else {
      const rules = (campaign.entityRules ?? []).filter(
        rule => rule.map === mapId && (member.characterId !== undefined ? rule.characterId === member.characterId : rule.actor === member.actor),
      );
      if (!rules.some(rule => conditionForbidsWhileWaiting(rule.condition, event.id, waitSetFlags))) {
        throw new Error(
          `声明式世界契约违规：${event.id} (${scriptId}/${waitNode.id}) 离场静态实体 ${member.worldEntityId} (${member.characterId ?? member.actor}) 在等待战斗期间缺少 entityRules 隐藏规则`,
        );
      }
    }
  }
  for (const questId of acceptedQuests) {
    for (const placement of campaign.placements) {
      if (placement.map !== mapId || !leftStageActors.has(placement.actor)) continue;
      if (!conditionReferencesQuest(placement.condition, questId)) continue;
      if (!conditionForbidsWhileWaiting(placement.condition, event.id, waitSetFlags)) {
        throw new Error(
          `声明式世界契约违规：${event.id} (${scriptId}/${waitNode.id}) 战前接取任务 ${questId} 的摆放 ${placement.id} (${placement.actor}) 在等待战斗期间未隐藏`,
        );
      }
    }
  }
  const encounterEnemyIds = new Set(waitNode.exit.encounter.spawns.map(spawn => spawn.enemyId));
  for (const enemyPlacement of campaign.enemyPlacements ?? []) {
    if (enemyPlacement.map !== mapId || !encounterEnemyIds.has(enemyPlacement.enemyId)) continue;
    if (conditionGuaranteedTrueWhileWaiting(enemyPlacement.condition, event.id, waitSetFlags)) {
      throw new Error(
        `声明式世界契约违规：${event.id} (${scriptId}/${waitNode.id}) 任务敌怪落点 ${enemyPlacement.id} (${enemyPlacement.enemyId}) 与遭遇战刷怪重影`,
      );
    }
  }
}

function validateEncounterDeclarativeExclusivity(campaign: Campaign): void {
  const eventsByScript = new Map<string, StoryEvent[]>();
  for (const event of campaign.events) {
    const list = eventsByScript.get(event.script);
    if (list) list.push(event);
    else eventsByScript.set(event.script, [event]);
  }
  for (const [scriptId, script] of Object.entries(campaign.scripts)) {
    const waitNodes = script.nodes.filter(node => node.exit.type === 'waitEncounter');
    if (!waitNodes.length) continue;
    const events = eventsByScript.get(scriptId) ?? [];
    if (!events.length) continue;
    for (const waitNode of waitNodes) {
      if (waitNode.exit.type !== 'waitEncounter') continue;
      const facts = collectPreEncounterFacts(scriptId, script, waitNode, waitNode.exit.encounter.map);
      for (const event of events) {
        checkEventEncounterExclusivity(campaign, event, scriptId, waitNode, facts);
      }
    }
  }
}
