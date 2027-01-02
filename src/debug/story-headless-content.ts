import type { Campaign } from '../domain/campaign.ts';
import type { WorldMap } from '../domain/content.ts';
import type { DropCatalog } from '../domain/drops.ts';
import type { QuestCommand } from '../domain/quest-book.ts';
import type { StoryCondition } from '../domain/story-condition.ts';
import type { StoryEvent } from '../domain/story-graph.ts';

export interface HeadlessIndexes {
  eventsAcceptingQuest: Map<string, StoryEvent[]>;
  eventsReadyingQuest: Map<string, StoryEvent[]>;
  eventsCompletingQuest: Map<string, StoryEvent[]>;
  eventsSpawningEnemy: Map<string, StoryEvent[]>;
  /** 会在剧情里摆放某个角色的正式事件；交付/接取 NPC 不在源状态里时靠它们补齐现场。 */
  eventsPlacingCharacter: Map<string, StoryEvent[]>;
}

export interface HeadlessIndexContent {
  campaign: Campaign;
  maps?: ReadonlyMap<string, WorldMap>;
  drops?: DropCatalog;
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
  const { campaign } = content;
  const eventById = new Map(campaign.events.map(event => [event.id, event]));
  const eventsAcceptingQuest = new Map<string, StoryEvent[]>();
  const eventsReadyingQuest = new Map<string, StoryEvent[]>();
  const eventsCompletingQuest = new Map<string, StoryEvent[]>();
  const eventsSpawningEnemy = new Map<string, StoryEvent[]>();
  const eventsPlacingCharacter = new Map<string, StoryEvent[]>();
  const scriptCommands = new Map<string, QuestCommand[]>();
  for (const [scriptId, script] of Object.entries(campaign.scripts)) {
    scriptCommands.set(scriptId, script.nodes.flatMap(node => node.commands.flatMap(command => command.type === 'quest' ? [command.command] : [])));
  }
  for (const event of campaign.events) {
    const commands = [...(scriptCommands.get(event.script) ?? [])];
    for (const node of campaign.scripts[event.script]?.nodes ?? []) {
      if (node.exit.type === 'choice') {
        for (const target of Object.values(node.exit.cases)) commands.push(...(scriptCommands.get(target.script) ?? []));
      }
      if (node.exit.type === 'waitEncounter') {
        for (const spawn of node.exit.encounter.spawns) pushUnique(eventsSpawningEnemy, spawn.enemyId, event);
      }
      for (const command of node.commands) {
        if (command.type === 'encounter') for (const spawn of command.encounter.spawns) pushUnique(eventsSpawningEnemy, spawn.enemyId, event);
      }
    }
    for (const command of commands) {
      if (command.type === 'accept') pushUnique(eventsAcceptingQuest, command.quest, event);
      else if (command.type === 'script-ready') pushUnique(eventsReadyingQuest, command.quest, event);
      else if (command.type === 'complete' || command.type === 'script-complete') pushUnique(eventsCompletingQuest, command.quest, event);
    }
  }
  indexDeclarativeCharacterPlacements(campaign, eventById, eventsPlacingCharacter);
  for (const placement of campaign.enemyPlacements ?? []) {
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
  return {
    eventsAcceptingQuest,
    eventsReadyingQuest,
    eventsCompletingQuest,
    eventsSpawningEnemy,
    eventsPlacingCharacter,
  };
}
