import type { Campaign, CampaignQuest } from '../../src/domain/campaign.ts';
import type { PlacementAuthority } from '../../src/domain/content.ts';
import type { QuestCommand } from '../../src/domain/quest-book.ts';
import type { StoryCondition } from '../../src/domain/story-condition.ts';
import type { StoryEvent } from '../../src/domain/story-graph.ts';
import { indexFor } from '../../src/debug/quest-jump-index.ts';
import { buildHeadlessIndexes } from '../../src/debug/story-headless-content.ts';
import type { OfficialQuestContent } from './quest-content.ts';
import { placesToMaps } from './quest-content.ts';

export interface FactProducer {
  kind: 'talk' | 'interact' | 'defeat' | 'recruit';
  target: string;
  characterId?: string;
  script: string;
  node: string;
}

export interface EntitySource {
  map: string;
  x: number;
  y: number;
  actor: string;
  characterId?: string;
  objective?: string;
  id: string;
  source: 'map' | 'placement' | 'map-entry' | 'event-place';
  condition?: StoryCondition;
  eventId?: string;
}

export interface EnemySource {
  map?: string;
  x?: number;
  y?: number;
  enemyId: string;
  source: 'map-spawn' | 'enemy-placement' | 'enemy-rule' | 'event-spawn';
  condition?: StoryCondition;
  eventId?: string;
}

export interface ItemSource {
  item: string;
  kind: 'drop' | 'map-spawn' | 'event-give' | 'quest-reward' | 'on-accept' | 'shop';
  map?: string;
  quest?: string;
  enemyId?: string;
  eventId?: string;
  shopId?: string;
}

export interface SpeakerSource {
  id?: string;
  map?: string;
  x?: number;
  y?: number;
  actor?: string;
  characterId?: string;
  /** 剧情迁徙摆放的归属；`registered` 按运行时规则绕过 `places.ready` 地图门禁。 */
  authority?: PlacementAuthority;
  source: 'map' | 'placement' | 'map-entry' | 'event-place';
  condition?: StoryCondition;
  eventId?: string;
}

export interface QuestCommandSource {
  script: string;
  command: QuestCommand;
}

export interface QuestDefinitionIndex {
  campaign: Campaign;
  factProducers: FactProducer[];
  entities: EntitySource[];
  enemySources: EnemySource[];
  itemSources: ItemSource[];
  speakers: SpeakerSource[];
  questCommands: Map<string, QuestCommandSource[]>;
  eventsByScript: Map<string, StoryEvent[]>;
  eventsAcceptingQuest: Map<string, StoryEvent[]>;
  eventsCompletingQuest: Map<string, StoryEvent[]>;
  eventsReadyingQuest: Map<string, StoryEvent[]>;
  eventsPlacingCharacter: Map<string, StoryEvent[]>;
  eventsSpawningEnemy: Map<string, StoryEvent[]>;
}

function pushUnique<T>(map: Map<string, T[]>, key: string, value: T): void {
  const list = map.get(key) ?? [];
  if (!list.includes(value)) list.push(value);
  map.set(key, list);
}

function collectEventPlacements(campaign: Campaign, eventsByScript: Map<string, StoryEvent[]>): EntitySource[] {
  const result: EntitySource[] = [];
  for (const [scriptName, script] of Object.entries(campaign.scripts)) {
    const events = eventsByScript.get(scriptName) ?? [];
    for (const node of script.nodes) {
      for (const command of node.commands) {
        if (command.type !== 'world' || command.command.kind !== 'place' || command.command.scope === 'visit') continue;
        const entity = command.command.entity;
        result.push({
          map: entity.map,
          x: entity.x,
          y: entity.y,
          actor: entity.actor,
          characterId: entity.characterId,
          id: entity.id,
          source: 'event-place',
          condition: events.length === 1 ? events[0]!.condition : undefined,
          eventId: events.length === 1 ? events[0]!.id : undefined,
        });
      }
    }
  }
  return result;
}

function collectEventEnemySources(campaign: Campaign, eventsByScript: Map<string, StoryEvent[]>): EnemySource[] {
  const result: EnemySource[] = [];
  for (const [scriptName, script] of Object.entries(campaign.scripts)) {
    const events = eventsByScript.get(scriptName) ?? [];
    for (const node of script.nodes) {
      const spawns = node.exit.type === 'waitEncounter' ? node.exit.encounter.spawns : [];
      const commandSpawns = node.commands.flatMap(command => command.type === 'encounter' ? command.encounter.spawns : []);
      for (const spawn of [...spawns, ...commandSpawns]) {
        for (const event of events) {
          const map = event.map ?? placesToMaps(event.place)[0];
          result.push({ map, enemyId: spawn.enemyId, source: 'event-spawn', eventId: event.id });
        }
      }
      for (const command of node.commands) {
        if (command.type !== 'world') continue;
        if (command.command.kind === 'enemy-location' && command.command.location) {
          for (const event of events) {
            result.push({
              map: command.command.location.map,
              enemyId: command.command.enemyId,
              source: 'event-spawn',
              eventId: event.id,
            });
          }
        }
        if (command.command.kind === 'enemy-availability' && command.command.available) {
          for (const event of events) {
            result.push({
              map: command.command.map,
              enemyId: command.command.enemyId,
              source: 'event-spawn',
              eventId: event.id,
            });
          }
        }
      }
    }
  }
  return result;
}

function collectItemSources(
  content: OfficialQuestContent,
  campaign: Campaign,
  eventsByScript: Map<string, StoryEvent[]>,
): ItemSource[] {
  const result: ItemSource[] = [];
  for (const [enemyId, rules] of Object.entries(content.drops.questItems)) {
    for (const rule of rules) result.push({ item: rule.item, kind: 'drop', enemyId });
  }
  for (const map of content.maps.values()) {
    for (const spawn of map.questItemSpawns ?? []) {
      result.push({ item: spawn.item, kind: 'map-spawn', map: map.id, quest: spawn.quest });
    }
  }
  for (const [scriptName, script] of Object.entries(campaign.scripts)) {
    const events = eventsByScript.get(scriptName) ?? [];
    for (const node of script.nodes) {
      for (const command of node.commands) {
        if (command.type !== 'item-give' && command.type !== 'item-drop') continue;
        if (!events.length) result.push({ item: command.item, kind: 'event-give' });
        for (const event of events) result.push({ item: command.item, kind: 'event-give', eventId: event.id });
      }
    }
  }
  for (const quest of campaign.quests) {
    for (const reward of quest.rewards?.items ?? []) result.push({ item: reward.item, kind: 'quest-reward', quest: quest.id });
    for (const gift of quest.onAcceptItems ?? []) result.push({ item: gift.item, kind: 'on-accept', quest: quest.id });
  }
  for (const [shopId, shop] of Object.entries(content.shops?.shops ?? {})) {
    for (const item of shop.fixedStock) result.push({ item, kind: 'shop', shopId });
    for (const [itemId, item] of Object.entries(content.items.items)) {
      if (!item.storeListed) continue;
      const listed = shop.stockRules.some(rule =>
        rule.kind === 'level-range'
        && shop.categories.includes(item.kind)
        && item.level >= rule.minimumLevel
        && item.level <= rule.maximumLevel,
      );
      if (listed) result.push({ item: itemId, kind: 'shop', shopId });
    }
  }
  return result;
}

export function buildQuestDefinitionIndex(content: OfficialQuestContent): QuestDefinitionIndex {
  const { campaign, maps, drops } = content;
  const eventsByScript = new Map<string, StoryEvent[]>();
  for (const event of campaign.events) pushUnique(eventsByScript, event.script, event);

  const factProducers: FactProducer[] = [];
  for (const [scriptName, script] of Object.entries(campaign.scripts)) {
    for (const node of script.nodes) {
      for (const command of node.commands) {
        if (command.type === 'talk') {
          factProducers.push({ kind: 'talk', target: command.target, script: scriptName, node: node.id });
        } else if (command.type === 'interaction') {
          factProducers.push({ kind: 'interact', target: command.target, script: scriptName, node: node.id });
        } else if (command.type === 'quest' && command.command.type === 'fact') {
          const fact = command.command.fact;
          factProducers.push({
            kind: fact.kind,
            target: fact.target,
            characterId: fact.characterId,
            script: scriptName,
            node: node.id,
          });
        }
      }
    }
  }

  const entities: EntitySource[] = [];
  for (const map of maps.values()) {
    for (const entity of map.entities ?? []) {
      entities.push({
        map: map.id,
        x: entity.x,
        y: entity.y,
        actor: entity.actor,
        characterId: entity.characterId,
        objective: entity.objective,
        id: entity.id,
        source: 'map',
      });
    }
  }
  for (const placement of campaign.placements) {
    entities.push({
      map: placement.map,
      x: placement.x,
      y: placement.y,
      actor: placement.actor,
      characterId: placement.characterId,
      objective: placement.objective,
      id: placement.id,
      source: 'placement',
      condition: placement.condition,
    });
  }
  for (const placement of campaign.mapEntryPlacements ?? []) {
    entities.push({
      map: placement.map,
      x: placement.x,
      y: placement.y,
      actor: placement.actor,
      characterId: placement.characterId,
      objective: placement.objective,
      id: placement.id,
      source: 'map-entry',
      condition: placement.condition,
    });
  }
  entities.push(...collectEventPlacements(campaign, eventsByScript));

  const enemySources: EnemySource[] = [];
  for (const map of maps.values()) {
    for (const spawn of map.enemySpawns ?? []) {
      enemySources.push({ map: map.id, x: spawn.x, y: spawn.y, enemyId: spawn.enemyId, source: 'map-spawn' });
    }
  }
  for (const placement of campaign.enemyPlacements ?? []) {
    enemySources.push({
      map: placement.map,
      x: placement.x,
      y: placement.y,
      enemyId: placement.enemyId,
      source: 'enemy-placement',
      condition: placement.condition,
    });
  }
  for (const rule of campaign.enemyRules ?? []) {
    enemySources.push({
      map: rule.map,
      enemyId: rule.enemyId,
      source: 'enemy-rule',
      condition: rule.condition,
    });
  }
  enemySources.push(...collectEventEnemySources(campaign, eventsByScript));

  const headless = buildHeadlessIndexes({ campaign, maps, drops });
  for (const [enemyId, events] of headless.eventsSpawningEnemy) {
    for (const event of events) {
      const map = event.map ?? placesToMaps(event.place)[0];
      const already = enemySources.some(source => source.enemyId === enemyId && source.eventId === event.id);
      if (!already) enemySources.push({ map, enemyId, source: 'event-spawn', eventId: event.id });
    }
  }

  const itemSources = collectItemSources(content, campaign, eventsByScript);

  const speakers: SpeakerSource[] = [];
  for (const map of maps.values()) {
    for (const entity of map.entities ?? []) {
      if (!entity.characterId && !entity.actor) continue;
      speakers.push({
        id: entity.id,
        map: map.id,
        x: entity.x,
        y: entity.y,
        actor: entity.actor,
        characterId: entity.characterId,
        source: 'map',
      });
    }
  }
  for (const placement of campaign.placements) {
    if (!placement.characterId && !placement.actor) continue;
    speakers.push({
      id: placement.id,
      map: placement.map,
      x: placement.x,
      y: placement.y,
      actor: placement.actor,
      characterId: placement.characterId,
      authority: placement.authority,
      source: 'placement',
      condition: placement.condition,
    });
  }
  for (const placement of campaign.mapEntryPlacements ?? []) {
    if (!placement.characterId && !placement.actor) continue;
    speakers.push({
      id: placement.id,
      map: placement.map,
      x: placement.x,
      y: placement.y,
      actor: placement.actor,
      characterId: placement.characterId,
      authority: placement.authority,
      source: 'map-entry',
      condition: placement.condition,
    });
  }
  for (const entity of collectEventPlacements(campaign, eventsByScript)) {
    if (entity.source !== 'event-place') continue;
    speakers.push({
      id: entity.id,
      map: entity.map,
      x: entity.x,
      y: entity.y,
      actor: entity.actor,
      characterId: entity.characterId,
      source: 'event-place',
      condition: entity.condition,
      eventId: entity.eventId,
    });
  }

  const questCommands = new Map<string, QuestCommandSource[]>();
  for (const [script, commands] of indexFor(campaign).commandsByScript) {
    for (const command of commands) {
      if (command.type !== 'quest' || !('quest' in command.command)) continue;
      pushUnique(questCommands, command.command.quest, { script, command: command.command });
    }
  }

  return {
    campaign,
    factProducers,
    entities,
    enemySources,
    itemSources,
    speakers,
    questCommands,
    eventsByScript,
    eventsAcceptingQuest: headless.eventsAcceptingQuest,
    eventsCompletingQuest: headless.eventsCompletingQuest,
    eventsReadyingQuest: headless.eventsReadyingQuest,
    eventsPlacingCharacter: headless.eventsPlacingCharacter,
    eventsSpawningEnemy: headless.eventsSpawningEnemy,
  };
}

export function mapsForQuest(quest: CampaignQuest): Set<string> {
  return new Set([
    ...placesToMaps(quest.places?.available),
    ...placesToMaps(quest.places?.active),
    ...placesToMaps(quest.places?.ready),
  ]);
}
