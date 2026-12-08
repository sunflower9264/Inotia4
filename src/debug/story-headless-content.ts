import type { Campaign, CampaignQuest } from '../domain/campaign.ts';
import type { QuestItemSpawn, WorldMap } from '../domain/content.ts';
import type { DropCatalog } from '../domain/drops.ts';
import type { QuestCommand } from '../domain/quest-book.ts';
import type { StoryCondition } from '../domain/story-condition.ts';
import { storyConditionReferences } from '../domain/story-condition.ts';
import { storyExitTargets, type StoryCommand, type StoryEvent, type StoryPlace } from '../domain/story-graph.ts';

export interface HeadlessIndexes {
  questById: Map<string, CampaignQuest>;
  eventById: Map<string, StoryEvent>;
  eventsAcceptingQuest: Map<string, StoryEvent[]>;
  eventsReadyingQuest: Map<string, StoryEvent[]>;
  eventsCompletingQuest: Map<string, StoryEvent[]>;
  eventsSettingFlag: Map<string, StoryEvent[]>;
  eventsGivingItem: Map<string, StoryEvent[]>;
  eventsSpawningEnemy: Map<string, StoryEvent[]>;
  /** 会在剧情里摆放某个角色的正式事件；交付/接取 NPC 不在源状态里时靠它们补齐现场。 */
  eventsPlacingCharacter: Map<string, StoryEvent[]>;
  /** 会弹出某个选择的事件；分支条件靠它去找能产生目标选择值的正式事件。 */
  eventsOfferingChoice: Map<string, StoryEvent[]>;
  droppersByQuestItem: Map<string, string[]>;
  /** 完成哪个任务会发放这个物品；任务物品的兜底来源。 */
  questsRewardingItem: Map<string, CampaignQuest[]>;
  mapsByEnemy: Map<string, string[]>;
  /** 任务道具的地面生成点，按任务+物品和按物品各索引一次。 */
  questItemSpawnsByQuestItem: Map<string, QuestItemSpawnPlacement[]>;
  questItemSpawnsByItem: Map<string, QuestItemSpawnPlacement[]>;
  entrances: Map<string, { x: number; y: number }>;
}

export interface QuestItemSpawnPlacement {
  mapId: string;
  spawn: QuestItemSpawn;
}

export interface HeadlessIndexContent {
  campaign: Campaign;
  maps: ReadonlyMap<string, WorldMap>;
  drops: DropCatalog;
}

function pushUnique<T>(map: Map<string, T[]>, key: string, value: T): void {
  const list = map.get(key) ?? [];
  if (!list.includes(value)) list.push(value);
  map.set(key, list);
}

/** 收集条件里处于正向极性的事件引用（排除 `not(completed)` 等撤怪事件）。 */
export function positiveEventRefs(condition: StoryCondition | undefined, negated = false, out = new Set<string>()): Set<string> {
  if (!condition) return out;
  if (condition.type === 'all' || condition.type === 'any') {
    for (const child of condition.conditions) positiveEventRefs(child, negated, out);
  } else if (condition.type === 'not') {
    positiveEventRefs(condition.condition, !negated, out);
  } else if (condition.type === 'event') {
    const wantsActiveOrDone = condition.status !== 'idle';
    if (wantsActiveOrDone !== negated) out.add(condition.event);
  }
  return out;
}

/** 剧情事件用 flag 或 world place 摆放角色；两处索引共用同一套判定。 */
function collectCharacterPlacement(target: Map<string, StoryEvent[]>, command: StoryCommand, event: StoryEvent): void {
  const locatedFlag = (id: string, value: boolean | undefined): void => {
    const located = /^quest-npc-located-(npc-\d+)$/.exec(id);
    if (located && (value ?? true)) pushUnique(target, located[1]!, event);
  };
  if (command.type === 'flag') {
    locatedFlag(command.flag, command.value);
    return;
  }
  if (command.type !== 'world') return;
  if (command.command.kind === 'flag') locatedFlag(command.command.id, command.command.value);
  else if (command.command.kind === 'place' && command.command.scope !== 'visit' && command.command.entity.characterId) {
    pushUnique(target, command.command.entity.characterId, event);
  }
}

function indexDeclarativeCharacterPlacements(
  campaign: Campaign,
  eventById: ReadonlyMap<string, StoryEvent>,
  target: Map<string, StoryEvent[]>,
): void {
  for (const placement of campaign.placements) {
    if (!placement.characterId) continue;
    for (const eventId of positiveEventRefs(placement.condition)) {
      const event = eventById.get(eventId);
      if (event) pushUnique(target, placement.characterId, event);
    }
  }
}

export function buildHeadlessIndexes(content: HeadlessIndexContent): HeadlessIndexes {
  const { campaign, maps } = content;
  const questById = new Map(campaign.quests.map(quest => [quest.id, quest]));
  const eventById = new Map(campaign.events.map(event => [event.id, event]));
  const eventsAcceptingQuest = new Map<string, StoryEvent[]>();
  const eventsReadyingQuest = new Map<string, StoryEvent[]>();
  const eventsCompletingQuest = new Map<string, StoryEvent[]>();
  const eventsSettingFlag = new Map<string, StoryEvent[]>();
  const eventsGivingItem = new Map<string, StoryEvent[]>();
  const eventsSpawningEnemy = new Map<string, StoryEvent[]>();
  const eventsPlacingCharacter = new Map<string, StoryEvent[]>();
  const eventsOfferingChoice = new Map<string, StoryEvent[]>();
  const scriptCommands = new Map<string, QuestCommand[]>();
  for (const [scriptId, script] of Object.entries(campaign.scripts)) {
    scriptCommands.set(scriptId, script.nodes.flatMap(node => node.commands.flatMap(command => command.type === 'quest' ? [command.command] : [])));
  }
  for (const event of campaign.events) {
    const commands = [...(scriptCommands.get(event.script) ?? [])];
    for (const node of campaign.scripts[event.script]?.nodes ?? []) {
      if (node.exit.type === 'choice') {
        pushUnique(eventsOfferingChoice, node.exit.choice, event);
        for (const target of Object.values(node.exit.cases)) commands.push(...(scriptCommands.get(target.script) ?? []));
      }
      if (node.exit.type === 'waitEncounter') {
        for (const spawn of node.exit.encounter.spawns) pushUnique(eventsSpawningEnemy, spawn.enemyId, event);
      }
      for (const command of node.commands) {
        if (command.type === 'item-give' || command.type === 'item-drop') pushUnique(eventsGivingItem, command.item, event);
        if (command.type === 'encounter') for (const spawn of command.encounter.spawns) pushUnique(eventsSpawningEnemy, spawn.enemyId, event);
        if (command.type === 'flag') {
          pushUnique(eventsSettingFlag, `${command.flag}=${command.value ?? true}`, event);
        }
        if (command.type === 'world' && command.command.kind === 'flag') {
          pushUnique(eventsSettingFlag, `${command.command.id}=${command.command.value}`, event);
        }
        collectCharacterPlacement(eventsPlacingCharacter, command, event);
        if (command.type === 'world' && command.command.kind === 'enemy-location') pushUnique(eventsSpawningEnemy, command.command.enemyId, event);
        if (command.type === 'world' && command.command.kind === 'enemy-availability' && command.command.available) pushUnique(eventsSpawningEnemy, command.command.enemyId, event);
      }
    }
    for (const command of commands) {
      if (command.type === 'accept') pushUnique(eventsAcceptingQuest, command.quest, event);
      else if (command.type === 'script-ready') pushUnique(eventsReadyingQuest, command.quest, event);
      else if (command.type === 'complete' || command.type === 'script-complete') pushUnique(eventsCompletingQuest, command.quest, event);
    }
  }
  const mapsByEnemy = new Map<string, string[]>();
  const questItemSpawnsByQuestItem = new Map<string, QuestItemSpawnPlacement[]>();
  const questItemSpawnsByItem = new Map<string, QuestItemSpawnPlacement[]>();
  const entrances = new Map<string, { x: number; y: number }>([[campaign.start.map, { x: campaign.start.x, y: campaign.start.y }]]);
  for (const map of maps.values()) {
    for (const spawn of map.enemySpawns ?? []) pushUnique(mapsByEnemy, spawn.enemyId, map.id);
    for (const spawn of map.questItemSpawns ?? []) {
      const placement = { mapId: map.id, spawn };
      pushUnique(questItemSpawnsByQuestItem, `${spawn.quest}\0${spawn.item}`, placement);
      pushUnique(questItemSpawnsByItem, spawn.item, placement);
    }
    for (const exit of map.exits) {
      if (!entrances.has(exit.destination) && maps.has(exit.destination)) entrances.set(exit.destination, { x: exit.spawn.x, y: exit.spawn.y });
    }
  }
  indexDeclarativeCharacterPlacements(campaign, eventById, eventsPlacingCharacter);
  for (const placement of campaign.enemyPlacements ?? []) {
    pushUnique(mapsByEnemy, placement.enemyId, placement.map);
    for (const eventId of positiveEventRefs(placement.condition)) {
      const event = eventById.get(eventId);
      if (event) pushUnique(eventsSpawningEnemy, placement.enemyId, event);
    }
  }
  for (const rule of campaign.enemyRules ?? []) {
    for (const eventId of positiveEventRefs(rule.condition)) {
      const event = eventById.get(eventId);
      if (event) pushUnique(eventsSpawningEnemy, rule.enemyId, event);
    }
  }
  const droppersByQuestItem = new Map<string, string[]>();
  for (const [enemyId, rules] of Object.entries(content.drops.questItems)) {
    for (const rule of rules) pushUnique(droppersByQuestItem, rule.item, enemyId);
  }
  const questsRewardingItem = new Map<string, CampaignQuest[]>();
  for (const quest of campaign.quests) {
    for (const reward of quest.rewards?.items ?? []) pushUnique(questsRewardingItem, reward.item, quest);
  }
  return {
    questById,
    eventById,
    eventsAcceptingQuest,
    eventsReadyingQuest,
    eventsCompletingQuest,
    eventsSettingFlag,
    eventsGivingItem,
    eventsSpawningEnemy,
    eventsPlacingCharacter,
    eventsOfferingChoice,
    droppersByQuestItem,
    questsRewardingItem,
    mapsByEnemy,
    questItemSpawnsByQuestItem,
    questItemSpawnsByItem,
    entrances,
  };
}

/** 任务链闭包需要的事件索引：接取/待交付/完成、发物、摆放、条件引用与脚本任务命令。 */
function indexClosureEvents(campaign: Campaign) {
  const questById = new Map(campaign.quests.map(quest => [quest.id, quest]));
  const eventById = new Map(campaign.events.map(event => [event.id, event]));
  const eventsAcceptingQuest = new Map<string, StoryEvent[]>();
  const eventsReadyingQuest = new Map<string, StoryEvent[]>();
  const eventsCompletingQuest = new Map<string, StoryEvent[]>();
  const eventsGivingItem = new Map<string, StoryEvent[]>();
  const eventsPlacingCharacter = new Map<string, StoryEvent[]>();
  const scriptQuestCommands = new Map<string, QuestCommand[]>();
  for (const [scriptId, script] of Object.entries(campaign.scripts)) {
    scriptQuestCommands.set(scriptId, script.nodes.flatMap(node =>
      node.commands.flatMap(command => command.type === 'quest' ? [command.command] : [])));
  }
  for (const event of campaign.events) {
    const commands = [...(scriptQuestCommands.get(event.script) ?? [])];
    for (const node of campaign.scripts[event.script]?.nodes ?? []) {
      if (node.exit.type === 'choice') {
        for (const target of Object.values(node.exit.cases)) commands.push(...(scriptQuestCommands.get(target.script) ?? []));
      }
      for (const command of node.commands) {
        collectCharacterPlacement(eventsPlacingCharacter, command, event);
        if (command.type === 'item-give' || command.type === 'item-drop') pushUnique(eventsGivingItem, command.item, event);
      }
    }
    for (const command of commands) {
      if (command.type === 'accept') pushUnique(eventsAcceptingQuest, command.quest, event);
      else if (command.type === 'script-ready') pushUnique(eventsReadyingQuest, command.quest, event);
      else if (command.type === 'complete' || command.type === 'script-complete') pushUnique(eventsCompletingQuest, command.quest, event);
    }
  }
  indexDeclarativeCharacterPlacements(campaign, eventById, eventsPlacingCharacter);
  const eventsReferencingQuest = new Map<string, StoryEvent[]>();
  for (const event of campaign.events) {
    if (!event.condition) continue;
    for (const referencedQuest of storyConditionReferences(event.condition).quests) {
      pushUnique(eventsReferencingQuest, referencedQuest, event);
    }
  }
  return {
    questById, eventById, eventsAcceptingQuest, eventsReadyingQuest, eventsCompletingQuest,
    eventsGivingItem, eventsPlacingCharacter, eventsReferencingQuest,
  };
}

/**
 * 遍历目标任务链：任务地点、接取/待交付/完成事件、脚本舞台与切图命令、发布人/交付人摆放，
 * 以及条件引用到的事件与任务。返回链上会用到的地图，以及条件引用到的物品。
 * 这里只从 campaign 推导，地图刷怪表要由调用方加载地图后再扫描。
 */
function collectStoryHeadlessClosure(campaign: Campaign, questId: string): {
  maps: Set<string>;
  quests: Set<string>;
  conditionItems: Set<string>;
} {
  const maps = new Set<string>([campaign.start.map]);
  const quests = new Set<string>();
  const conditionItems = new Set<string>();
  const {
    questById, eventById, eventsAcceptingQuest, eventsReadyingQuest, eventsCompletingQuest,
    eventsGivingItem, eventsPlacingCharacter, eventsReferencingQuest,
  } = indexClosureEvents(campaign);

  const questQueue: string[] = [];
  const eventQueue: string[] = [];
  const scriptQueue: string[] = [];
  const seenQuests = new Set<string>();
  const seenEvents = new Set<string>();
  const seenScripts = new Set<string>();

  const enqueueQuest = (id: string): void => {
    if (seenQuests.has(id) || !questById.has(id)) return;
    seenQuests.add(id);
    quests.add(id);
    questQueue.push(id);
  };
  const enqueueEvent = (event: StoryEvent | undefined): void => {
    if (!event || seenEvents.has(event.id)) return;
    seenEvents.add(event.id);
    eventQueue.push(event.id);
  };
  const enqueueScript = (scriptId: string | undefined): void => {
    if (!scriptId || seenScripts.has(scriptId) || !campaign.scripts[scriptId]) return;
    seenScripts.add(scriptId);
    scriptQueue.push(scriptId);
  };
  const enqueueCondition = (condition: StoryCondition | undefined): void => {
    if (!condition) return;
    const references = storyConditionReferences(condition);
    for (const item of references.items) conditionItems.add(item);
    for (const eventId of references.events) enqueueEvent(eventById.get(eventId));
    for (const referencedQuest of references.quests) enqueueQuest(referencedQuest);
  };
  const addPlace = (place: StoryPlace | undefined): void => {
    if (!place) return;
    if (place.type === 'fixed') maps.add(place.map);
    else if (place.type === 'alternatives') for (const spot of place.spots) maps.add(spot.map);
  };

  enqueueQuest(questId);
  while (questQueue.length > 0 || eventQueue.length > 0 || scriptQueue.length > 0) {
    while (questQueue.length > 0) {
      const quest = questById.get(questQueue.pop()!)!;
      addPlace(quest.places?.available);
      addPlace(quest.places?.active);
      addPlace(quest.places?.ready);
      enqueueCondition(quest.availableWhen);
      for (const event of eventsAcceptingQuest.get(quest.id) ?? []) enqueueEvent(event);
      for (const event of eventsReadyingQuest.get(quest.id) ?? []) enqueueEvent(event);
      for (const event of eventsCompletingQuest.get(quest.id) ?? []) enqueueEvent(event);
      // 任务状态变化还会触发条件引用该任务的区域/进图等事件；它们的脚本与舞台地图也要加载，
      // 否则无头推进在链上直接触发这些事件时会报“地图不存在”。
      for (const event of eventsReferencingQuest.get(quest.id) ?? []) enqueueEvent(event);
      const identities = new Set([quest.giver, quest.giverCharacterId, quest.delivery, quest.deliveryCharacterId]
        .filter((value): value is string => !!value));
      for (const placement of [...campaign.placements, ...(campaign.mapEntryPlacements ?? [])]) {
        if (identities.has(placement.characterId ?? '') || identities.has(placement.actor ?? '')) maps.add(placement.map);
      }
      // 发布人/交付人可能是由更早的剧情事件摆出来的；把那些事件的舞台与切图也纳入加载范围，
      // 否则无头推进补齐现场时会遇到“地图不存在”。
      for (const characterId of [quest.giverCharacterId, quest.deliveryCharacterId]) {
        if (!characterId) continue;
        for (const event of eventsPlacingCharacter.get(characterId) ?? []) enqueueEvent(event);
      }
      for (const goal of quest.goals) {
        if (goal.kind === 'item') {
          // 任务物品可能由一条 battle/region 事件发放；那条事件的脚本与舞台地图也要加载。
          for (const event of eventsGivingItem.get(goal.target) ?? []) enqueueEvent(event);
          continue;
        }
        if (goal.kind !== 'defeat') continue;
        for (const placement of campaign.enemyPlacements ?? []) {
          if (placement.enemyId === goal.target) {
            maps.add(placement.map);
            enqueueCondition(placement.condition);
          }
        }
        for (const rule of campaign.enemyRules ?? []) {
          if (rule.enemyId === goal.target) {
            maps.add(rule.map);
            enqueueCondition(rule.condition);
          }
        }
      }
      for (const handover of quest.handoverItems ?? []) {
        for (const event of eventsGivingItem.get(handover.item) ?? []) enqueueEvent(event);
      }
    }
    while (eventQueue.length > 0) {
      const event = eventById.get(eventQueue.pop()!)!;
      if (event.map) maps.add(event.map);
      addPlace(event.place);
      enqueueCondition(event.condition);
      enqueueScript(event.script);
    }
    while (scriptQueue.length > 0) {
      const script = campaign.scripts[scriptQueue.pop()!]!;
      for (const node of script.nodes) {
        if (node.stage) maps.add(node.stage.map);
        for (const action of node.presentation) if (action.type === 'stage') maps.add(action.map);
        for (const command of node.commands) {
          if (command.type === 'travel') maps.add(command.destination.map);
          else if (command.type === 'world') {
            if (command.command.kind === 'travel') maps.add(command.command.destination.map);
            else if (command.command.kind === 'place') maps.add(command.command.entity.map);
            else if (command.command.kind === 'enemy-location' && command.command.location) maps.add(command.command.location.map);
          } else if (command.type === 'quest') {
            const questCommand = command.command;
            if ('quest' in questCommand) enqueueQuest(questCommand.quest);
          }
        }
        for (const target of storyExitTargets(node.exit)) enqueueScript(target.script);
      }
    }
  }
  return { maps, quests, conditionItems };
}

/** 收集无头推进目标任务链时会用到的地图 id；纯地图刷怪/采集点由加载器结合地图内容补齐。 */
export function collectStoryHeadlessMapIds(campaign: Campaign, questId: string): string[] {
  return [...collectStoryHeadlessClosure(campaign, questId).maps];
}

/** 任务链会消费的敌人与物品，供内容加载器扫描地图刷怪表与任务物品生成点。 */
export function collectStoryHeadlessSpawnNeeds(campaign: Campaign, questId: string): {
  enemyIds: Set<string>;
  itemIds: Set<string>;
} {
  const { quests, conditionItems } = collectStoryHeadlessClosure(campaign, questId);
  const enemyIds = new Set<string>();
  const itemIds = new Set<string>(conditionItems);
  const questById = new Map(campaign.quests.map(quest => [quest.id, quest]));
  for (const id of quests) {
    const quest = questById.get(id);
    if (!quest) continue;
    for (const goal of quest.goals) {
      if (goal.kind === 'defeat') enemyIds.add(goal.target);
      else if (goal.kind === 'item' || goal.kind === 'recruit') itemIds.add(goal.target);
    }
    // 捕捉/交互目标靠 targetChanges 从敌人变成剧情角色，敌人 id 只在这里出现；一个目标可能有多条转换。
    for (const change of quest.targetChanges ?? []) enemyIds.add(change.enemyId);
    for (const handover of quest.handoverItems ?? []) itemIds.add(handover.item);
  }
  return { enemyIds, itemIds };
}
