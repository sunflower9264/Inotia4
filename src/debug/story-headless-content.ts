import type { Campaign, CampaignQuest } from '../domain/campaign.ts';
import type { QuestItemSpawn, WorldMap } from '../domain/content.ts';
import type { DropCatalog } from '../domain/drops.ts';
import type { QuestCommand } from '../domain/quest-book.ts';
import type { StoryCondition } from '../domain/story-condition.ts';
import type { StoryCommand, StoryEvent } from '../domain/story-graph.ts';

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
