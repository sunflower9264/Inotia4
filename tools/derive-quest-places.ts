import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Campaign, CampaignQuest } from '../src/domain/campaign.ts';
import type { WorldIndex, WorldMap } from '../src/domain/content.ts';
import type { StoryCondition } from '../src/domain/story-condition.ts';
import { storyExitTargets, type StoryEvent, type StoryNode, type StoryPlace, type StorySpot } from '../src/domain/story-graph.ts';
import { storyExitId } from '../src/domain/story-world.ts';
import type { PerformanceAction, StoryStage } from '../src/domain/story-performance.ts';

const PUBLIC_ROOT = new URL('../public/', import.meta.url);
const CAMPAIGN_PATH = fileURLToPath(new URL('content/campaign.json', PUBLIC_ROOT));

interface CandidateEntity {
  readonly kind: 'placement' | 'static';
  readonly authority?: string;
  readonly map: string;
  readonly x: number;
  readonly y: number;
  readonly condition?: StoryCondition;
}

interface ScriptEffects {
  readonly choices: string[];
  readonly flags: string[];
  readonly encounters: string[];
  readonly accepts: string[];
  readonly completes: string[];
  readonly travels: string[];
}

interface ReachState {
  readonly maps: Set<string>;
  readonly events: Set<string>;
  readonly encounters: Set<string>;
  readonly questsAccepted: Set<string>;
  readonly questsCompleted: Set<string>;
  readonly choices: Set<string>;
  readonly flags: Set<string>;
}

export interface QuestPlaceChange {
  readonly questId: string;
  readonly title: string;
  readonly phase: 'available' | 'ready';
  readonly beforeMaps: readonly string[];
  readonly afterMaps: readonly string[];
  readonly nextPlace: StoryPlace;
  readonly reason: string;
}

export interface QuestPlaceAuditResult {
  readonly changes: QuestPlaceChange[];
  readonly errors: string[];
}

function collectActionStages(actions: readonly { type: string; actions?: readonly PerformanceAction[] }[], out: StoryStage[]): void {
  for (const action of actions) {
    if (action.type === 'stage') {
      out.push(action as StoryStage);
    } else if (action.type === 'parallel' && Array.isArray(action.actions)) {
      collectActionStages(action.actions, out);
    }
  }
}

function collectNodeStages(node: StoryNode): StoryStage[] {
  const out: StoryStage[] = [];
  if (node.stage) out.push(node.stage);
  collectActionStages(node.presentation, out);
  return out;
}

/** 判定条件是否已使目标任务的 accept/complete 命令在运行时成为空操作。 */
function conditionRequiresQuestAlready(
  cond: StoryCondition | undefined,
  questId: string,
  kind: 'accept' | 'complete',
): boolean {
  if (!cond) return false;
  if (cond.type === 'quest' && cond.quest === questId) {
    if (kind === 'complete') return cond.status === 'completed';
    return cond.status === 'active';
  }
  if (cond.type === 'all') return cond.conditions.some(child => conditionRequiresQuestAlready(child, questId, kind));
  if (cond.type === 'any') {
    return cond.conditions.length > 0
      && cond.conditions.every(child => conditionRequiresQuestAlready(child, questId, kind));
  }
  return false;
}

function nodeHasQuestCommand(node: StoryNode, kind: 'accept' | 'complete', questId: string): boolean {
  return node.commands.some(cmd => {
    if (cmd.type !== 'quest') return false;
    if (kind === 'accept') return cmd.command.type === 'accept' && cmd.command.quest === questId;
    return (cmd.command.type === 'complete' || cmd.command.type === 'script-complete') && cmd.command.quest === questId;
  });
}

function sameNpc(
  aActor: string | undefined,
  aChar: string | undefined,
  bActor: string | undefined,
  bChar: string | undefined,
): boolean {
  if (aChar && bChar) return aChar === bChar;
  return Boolean(aActor) && aActor === bActor;
}

function battleEnemyId(key: string | undefined): string | undefined {
  if (!key) return undefined;
  if (key.startsWith('defeat:')) return key.slice('defeat:'.length);
  if (key.startsWith('health-below-30:')) return key.slice('health-below-30:'.length);
  return undefined;
}

function flagCountReachBounds(
  cond: Extract<StoryCondition, { type: 'flag-count' }>,
  reached: ReachState,
): { minPossible: number; maxPossible: number } {
  const weightsByFlag = new Map<string, number>();
  for (const entry of cond.flags) {
    weightsByFlag.set(entry.flag, (weightsByFlag.get(entry.flag) ?? 0) + (entry.weight ?? 1));
  }
  let minPossible = 0;
  let maxPossible = 0;
  for (const [flag, weight] of weightsByFlag) {
    if (!reached.flags.has(flag)) continue;
    if (weight > 0) maxPossible += weight;
    else if (weight < 0) minPossible += weight;
  }
  return { minPossible, maxPossible };
}

function canBeSatisfied(cond: StoryCondition | undefined, reached: ReachState): boolean {
  if (!cond) return true;
  switch (cond.type) {
    case 'always': return cond.value !== false;
    case 'not': return true;
    case 'all': return cond.conditions.every(child => canBeSatisfied(child, reached));
    case 'any': return cond.conditions.some(child => canBeSatisfied(child, reached));
    case 'event':
      if (cond.status === 'completed' || cond.status === 'waiting') return reached.events.has(cond.event);
      return true;
    case 'encounter': return reached.encounters.has(cond.encounter);
    case 'quest':
      if (cond.status === 'completed' || cond.status === 'settled') return reached.questsCompleted.has(cond.quest);
      if (cond.status === 'active' || cond.status === 'ready' || cond.status === 'accepted') {
        return reached.questsAccepted.has(cond.quest);
      }
      return true;
    case 'choice': return reached.choices.has(`${cond.choice}:${cond.value}`);
    case 'flag': return cond.value === false ? true : reached.flags.has(cond.flag);
    case 'flag-count': {
      if (cond.atLeast !== undefined && cond.atMost !== undefined && cond.atLeast > cond.atMost) return false;
      const { minPossible, maxPossible } = flagCountReachBounds(cond, reached);
      if (cond.atLeast !== undefined && maxPossible < cond.atLeast) return false;
      if (cond.atMost !== undefined && minPossible > cond.atMost) return false;
      return true;
    }
    default: return true;
  }
}

function evalCond3(
  cond: StoryCondition | undefined,
  reachUpper: ReachState,
  isEventDom: (eventId: string) => boolean,
  isQuestDom: (questId: string) => boolean,
): boolean | undefined {
  if (!cond) return true;
  if (cond.type === 'always') return cond.value !== false;
  if (cond.type === 'not') {
    const inner = evalCond3(cond.condition, reachUpper, isEventDom, isQuestDom);
    return inner === undefined ? undefined : !inner;
  }
  if (cond.type === 'all') {
    let unknown = false;
    for (const child of cond.conditions) {
      const value = evalCond3(child, reachUpper, isEventDom, isQuestDom);
      if (value === false) return false;
      if (value === undefined) unknown = true;
    }
    return unknown ? undefined : true;
  }
  if (cond.type === 'any') {
    let unknown = false;
    for (const child of cond.conditions) {
      const value = evalCond3(child, reachUpper, isEventDom, isQuestDom);
      if (value === true) return true;
      if (value === undefined) unknown = true;
    }
    return unknown ? undefined : false;
  }
  if (cond.type === 'event') {
    if (cond.status === 'completed') {
      if (!reachUpper.events.has(cond.event)) return false;
      if (isEventDom(cond.event)) return true;
    }
    if (cond.status === 'waiting' && !reachUpper.events.has(cond.event)) return false;
    return undefined;
  }
  if (cond.type === 'encounter') {
    if (!reachUpper.encounters.has(cond.encounter)) return false;
    return undefined;
  }
  if (cond.type === 'quest') {
    if (cond.status === 'completed' || cond.status === 'settled') {
      if (!reachUpper.questsCompleted.has(cond.quest)) return false;
      if (isQuestDom(cond.quest)) return true;
    }
    return undefined;
  }
  if (cond.type === 'flag-count') {
    if (cond.atLeast !== undefined && cond.atMost !== undefined && cond.atLeast > cond.atMost) return false;
    const { minPossible, maxPossible } = flagCountReachBounds(cond, reachUpper);
    if (cond.atLeast !== undefined && maxPossible < cond.atLeast) return false;
    if (cond.atMost !== undefined && minPossible > cond.atMost) return false;
    if (
      (cond.atLeast === undefined || minPossible >= cond.atLeast)
      && (cond.atMost === undefined || maxPossible <= cond.atMost)
    ) {
      return true;
    }
    return undefined;
  }
  return undefined;
}

/** 判定摆放条件的正向前置（跳过 `not` 离场守卫）是否已被支配集严格满足。 */
function positiveEntryDominated(
  cond: StoryCondition | undefined,
  isEventDom: (eventId: string) => boolean,
  isQuestDom: (questId: string) => boolean,
): boolean {
  if (!cond || cond.type === 'always' || cond.type === 'not') return false;
  if (cond.type === 'event') return cond.status === 'completed' && isEventDom(cond.event);
  if (cond.type === 'quest') {
    return (cond.status === 'completed' || cond.status === 'settled') && isQuestDom(cond.quest);
  }
  if (cond.type === 'all') {
    const positiveChildren = cond.conditions.filter(child => child.type !== 'not');
    return positiveChildren.length > 0
      && positiveChildren.every(child => positiveEntryDominated(child, isEventDom, isQuestDom));
  }
  if (cond.type === 'any') {
    return cond.conditions.some(child => positiveEntryDominated(child, isEventDom, isQuestDom));
  }
  return false;
}

function hasNegativeDeactivation(cond: StoryCondition | undefined): boolean {
  if (!cond) return false;
  if (cond.type === 'not') return true;
  if (cond.type === 'all') return cond.conditions.some(hasNegativeDeactivation);
  return false;
}

function placeSpots(place: StoryPlace | undefined): StorySpot[] {
  if (!place) return [];
  if (place.type === 'fixed') return [{ map: place.map, x: place.x, y: place.y, source: place.source }];
  if (place.type === 'alternatives') return place.spots.map(spot => ({ ...spot }));
  return [];
}

function placeMaps(place: StoryPlace | undefined): string[] {
  return [...new Set(placeSpots(place).map(spot => spot.map))];
}

function buildPlaceFromSpots(spots: readonly StorySpot[]): StoryPlace {
  const unique: StorySpot[] = [];
  const seen = new Set<string>();
  const sorted = [...spots].sort((left, right) =>
    left.map.localeCompare(right.map) || left.x - right.x || left.y - right.y);
  for (const spot of sorted) {
    const key = `${spot.map}:${spot.x}:${spot.y}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(spot);
  }
  if (unique.length === 1) {
    const only = unique[0]!;
    return { type: 'fixed', map: only.map, x: only.x, y: only.y, source: only.source };
  }
  return { type: 'alternatives', spots: unique };
}

class WorldPhaseModel {
  readonly campaign: Campaign;
  readonly mapsData: ReadonlyMap<string, WorldMap>;
  readonly exitRuleByKey = new Map<string, StoryCondition>();
  readonly ungatedExitsByMap = new Map<string, string[]>();
  readonly gatedExits: { from: string; to: string; condition: StoryCondition }[] = [];
  readonly enemyStaticMaps = new Map<string, Set<string>>();
  readonly enemyPlacementsByEnemy = new Map<string, NonNullable<Campaign['enemyPlacements']>>();
  readonly encounterSpawners = new Map<string, Set<string>>();
  readonly staticByKey = new Map<string, { map: string; actor: string; characterId?: string; x: number; y: number }[]>();
  readonly placementsByKey = new Map<string, Campaign['placements']>();
  readonly eventEffects = new Map<string, ScriptEffects>();
  readonly questCompleteEffects = new Map<string, ScriptEffects>();
  readonly questOfferEffects = new Map<string, ScriptEffects>();
  readonly questById = new Map<string, CampaignQuest>();
  readonly eventById = new Map<string, StoryEvent>();
  readonly questEntsGiver = new Map<string, CandidateEntity[]>();
  readonly questEntsDelivery = new Map<string, CandidateEntity[]>();
  readonly eventNearEnts = new Map<string, CandidateEntity[]>();
  readonly eventStageSpot = new Map<string, StorySpot>();
  readonly eventAllStageMaps = new Map<string, Set<string>>();
  readonly eventCmdStageCache = new Map<string, StorySpot[]>();
  readonly acceptEventsByQuest = new Map<string, StoryEvent[]>();
  readonly completeEventsByQuest = new Map<string, StoryEvent[]>();
  readonly immediateEventsAfter = new Map<string, StoryEvent[]>();
  readonly eventImmediatePrereqQuest = new Map<string, string>();
  readonly prevQuestsByNext = new Map<string, string[]>();

  private readonly reachCache = new Map<string, ReachState>();

  constructor(campaign: Campaign, mapsData: ReadonlyMap<string, WorldMap>) {
    this.campaign = campaign;
    this.mapsData = mapsData;
    this.indexWorld();
    this.indexScriptsAndEvents();
  }

  private indexWorld(): void {
    for (const rule of this.campaign.exitRules ?? []) {
      this.exitRuleByKey.set(rule.id, rule.condition);
    }
    for (const [mapId, map] of this.mapsData) {
      const ungated: string[] = [];
      for (const exit of map.exits ?? []) {
        if (!exit.destination) continue;
        const rule = this.exitRuleByKey.get(storyExitId(mapId, exit));
        if (rule) this.gatedExits.push({ from: mapId, to: exit.destination, condition: rule });
        else ungated.push(exit.destination);
      }
      if (ungated.length) this.ungatedExitsByMap.set(mapId, ungated);
      for (const enemy of map.enemySpawns ?? []) {
        const id = enemy.enemyId;
        if (!id) continue;
        const set = this.enemyStaticMaps.get(id) ?? new Set<string>();
        set.add(mapId);
        this.enemyStaticMaps.set(id, set);
      }
      for (const entity of map.entities ?? []) {
        for (const key of [entity.actor, entity.characterId].filter((value): value is string => Boolean(value))) {
          const list = this.staticByKey.get(key) ?? [];
          list.push({ map: mapId, actor: entity.actor, characterId: entity.characterId, x: entity.x, y: entity.y });
          this.staticByKey.set(key, list);
        }
      }
    }
    for (const placement of this.campaign.enemyPlacements ?? []) {
      const list = this.enemyPlacementsByEnemy.get(placement.enemyId) ?? [];
      list.push(placement);
      this.enemyPlacementsByEnemy.set(placement.enemyId, list);
    }
    for (const placement of [...this.campaign.placements, ...(this.campaign.mapEntryPlacements ?? [])]) {
      for (const key of [placement.actor, placement.characterId].filter((value): value is string => Boolean(value))) {
        const list = this.placementsByKey.get(key) ?? [];
        list.push(placement);
        this.placementsByKey.set(key, list);
      }
    }
  }

  private collectScriptEffects(scriptName: string): ScriptEffects {
    const script = this.campaign.scripts[scriptName];
    const choices: string[] = [];
    const flags: string[] = [];
    const encounters: string[] = [];
    const accepts: string[] = [];
    const completes: string[] = [];
    const travels: string[] = [];
    const addEncounter = (encounter: { id: string; definitionId?: string }): void => {
      encounters.push(encounter.id);
      if (encounter.definitionId) encounters.push(encounter.definitionId);
    };
    if (!script) return { choices, flags, encounters, accepts, completes, travels };
    for (const node of script.nodes) {
      if (node.exit.type === 'choice') {
        for (const value of Object.keys(node.exit.cases)) choices.push(`${node.exit.choice}:${value}`);
      } else if (node.exit.type === 'waitEncounter') {
        addEncounter(node.exit.encounter);
      }
      const stages = collectNodeStages(node);
      if (stages.length) {
        const last = stages[stages.length - 1]!;
        if (!last.retainPlayerPosition) travels.push(last.map);
      }
      for (const cmd of node.commands) {
        if (cmd.type === 'flag' && cmd.value !== false) flags.push(cmd.flag);
        if (cmd.type === 'choice') choices.push(`${cmd.choice}:${cmd.value}`);
        if (cmd.type === 'travel') travels.push(cmd.destination.map);
        if (cmd.type === 'encounter') addEncounter(cmd.encounter);
        if (cmd.type === 'world') {
          if (cmd.command.kind === 'flag' && cmd.command.value) flags.push(cmd.command.id);
          if (cmd.command.kind === 'choice') choices.push(`${cmd.command.id}:${cmd.command.value}`);
          if (cmd.command.kind === 'travel') travels.push(cmd.command.destination.map);
          if (cmd.command.kind === 'encounter') addEncounter(cmd.command.encounter);
        }
        if (cmd.type === 'quest') {
          if (cmd.command.type === 'accept') accepts.push(cmd.command.quest);
          if (cmd.command.type === 'complete' || cmd.command.type === 'script-complete') completes.push(cmd.command.quest);
        }
      }
    }
    return { choices, flags, encounters, accepts, completes, travels };
  }

  private indexScriptsAndEvents(): void {
    for (const quest of this.campaign.quests) {
      this.questById.set(quest.id, quest);
      this.questCompleteEffects.set(quest.id, quest.completeScript ? this.collectScriptEffects(quest.completeScript) : { choices: [], flags: [], encounters: [], accepts: [], completes: [], travels: [] });
      this.questOfferEffects.set(quest.id, quest.offerScript ? this.collectScriptEffects(quest.offerScript) : { choices: [], flags: [], encounters: [], accepts: [], completes: [], travels: [] });
      this.questEntsGiver.set(quest.id, quest.giver ? this.entitiesFor(quest.giver, quest.giverCharacterId) : []);
      const deliveryActor = quest.delivery ?? quest.giver;
      const deliveryChar = quest.delivery ? quest.deliveryCharacterId : quest.giverCharacterId;
      this.questEntsDelivery.set(quest.id, deliveryActor ? this.entitiesFor(deliveryActor, deliveryChar) : []);
      for (const nextId of quest.nextQuestIds ?? []) {
        const prev = this.prevQuestsByNext.get(nextId) ?? [];
        prev.push(quest.id);
        this.prevQuestsByNext.set(nextId, prev);
      }
    }
    for (const event of this.campaign.events) {
      this.eventById.set(event.id, event);
      const effects = this.collectScriptEffects(event.script);
      this.eventEffects.set(event.id, effects);
      this.eventNearEnts.set(event.id, event.near ? this.entitiesFor(event.near, event.nearCharacterId) : []);
      const script = this.campaign.scripts[event.script];
      if (script) {
        const allMaps = new Set<string>();
        const nodeById = new Map(script.nodes.map(node => [node.id, node]));
        const visited = new Set<string>();
        const bfs: string[] = [script.entry];
        while (bfs.length > 0) {
          const nodeId = bfs.shift()!;
          if (visited.has(nodeId)) continue;
          visited.add(nodeId);
          const node = nodeById.get(nodeId);
          if (!node) continue;
          for (const stage of collectNodeStages(node)) {
            allMaps.add(stage.map);
            if (!this.eventStageSpot.has(event.id)) {
              this.eventStageSpot.set(event.id, { map: stage.map, x: stage.x, y: stage.y, source: 'stage' });
            }
          }
          for (const cmd of node.commands) {
            if (cmd.type === 'encounter') {
              for (const spawn of cmd.encounter.spawns ?? []) {
                const set = this.encounterSpawners.get(spawn.enemyId) ?? new Set<string>();
                set.add(event.id);
                this.encounterSpawners.set(spawn.enemyId, set);
              }
            } else if (cmd.type === 'world' && cmd.command.kind === 'encounter') {
              for (const spawn of cmd.command.encounter.spawns ?? []) {
                const set = this.encounterSpawners.get(spawn.enemyId) ?? new Set<string>();
                set.add(event.id);
                this.encounterSpawners.set(spawn.enemyId, set);
              }
            }
          }
          if (node.exit.type === 'waitEncounter') {
            for (const spawn of node.exit.encounter.spawns ?? []) {
              const set = this.encounterSpawners.get(spawn.enemyId) ?? new Set<string>();
              set.add(event.id);
              this.encounterSpawners.set(spawn.enemyId, set);
            }
          }
          for (const target of storyExitTargets(node.exit)) {
            if (target.script === event.script && !visited.has(target.node)) bfs.push(target.node);
          }
        }
        this.eventAllStageMaps.set(event.id, allMaps);
      }
      for (const questId of new Set(effects.accepts)) {
        // accept 只在目标任务已经 active 时为空操作；ready 会退回 active，completed 会开启新周期。
        if (conditionRequiresQuestAlready(event.condition, questId, 'accept')) continue;
        const list = this.acceptEventsByQuest.get(questId) ?? [];
        list.push(event);
        this.acceptEventsByQuest.set(questId, list);
      }
      for (const questId of new Set(effects.completes)) {
        if (conditionRequiresQuestAlready(event.condition, questId, 'complete')) continue;
        const list = this.completeEventsByQuest.get(questId) ?? [];
        list.push(event);
        this.completeEventsByQuest.set(questId, list);
      }
      if (event.source === 'quest' && event.condition?.type === 'all' && event.condition.conditions.length === 1) {
        const only = event.condition.conditions[0]!;
        if (only.type === 'quest' && only.status === 'completed') {
          const list = this.immediateEventsAfter.get(only.quest) ?? [];
          list.push(event);
          this.immediateEventsAfter.set(only.quest, list);
          this.eventImmediatePrereqQuest.set(event.id, only.quest);
        }
      }
    }
  }

  /** 按 CFG 顺序从脚本入口收集真正执行 `accept`/`complete` 命令时所处的全部有效舞台落点。 */
  eventCmdStageSpots(event: StoryEvent, cmdContext: { kind: 'accept' | 'complete'; questId: string }): StorySpot[] {
    const cacheKey = `${event.id}:${cmdContext.kind}:${cmdContext.questId}`;
    const cached = this.eventCmdStageCache.get(cacheKey);
    if (cached) return cached;

    const script = this.campaign.scripts[event.script];
    if (!script) {
      this.eventCmdStageCache.set(cacheKey, []);
      return [];
    }
    const nodeById = new Map(script.nodes.map(node => [node.id, node]));
    const visited = new Set<string>();
    const found: StorySpot[] = [];
    const seenMaps = new Set<string>();
    const queue: { nodeId: string; stage?: StorySpot }[] = [{ nodeId: script.entry }];

    while (queue.length > 0) {
      const current = queue.shift()!;
      const visitKey = `${current.nodeId}|${current.stage?.map ?? ''}`;
      if (visited.has(visitKey)) continue;
      visited.add(visitKey);

      const node = nodeById.get(current.nodeId);
      if (!node) continue;
      const stages = collectNodeStages(node);
      const activeStage: StorySpot | undefined = stages.length
        ? (() => {
            const last = stages[stages.length - 1]!;
            return { map: last.map, x: last.x, y: last.y, source: 'stage' };
          })()
        : current.stage;

      if (nodeHasQuestCommand(node, cmdContext.kind, cmdContext.questId)) {
        if (activeStage && !seenMaps.has(activeStage.map)) {
          seenMaps.add(activeStage.map);
          found.push(activeStage);
        }
        // 本路径已经完成该次接取/结算，不再继续穿透到下游切图后的冗余兜底分支
        continue;
      }

      const targets = node.exit.type === 'branch'
        && conditionRequiresQuestAlready(node.exit.condition, cmdContext.questId, cmdContext.kind)
        ? [node.exit.otherwise]
        : storyExitTargets(node.exit);
      for (const target of targets) {
        if (target.script === event.script) {
          queue.push({ nodeId: target.node, stage: activeStage });
        }
      }
    }

    this.eventCmdStageCache.set(cacheKey, found);
    return found;
  }

  entitiesFor(actor: string | undefined, charId: string | undefined): CandidateEntity[] {
    if (!actor && !charId) return [];
    const seen = new Set<string>();
    const out: CandidateEntity[] = [];
    for (const key of [charId, actor].filter((value): value is string => Boolean(value))) {
      for (const placement of this.placementsByKey.get(key) ?? []) {
        if (!sameNpc(actor, charId, placement.actor, placement.characterId)) continue;
        const dedupeKey = `p:${placement.id}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        out.push({
          kind: 'placement',
          authority: placement.authority,
          map: placement.map,
          x: placement.x,
          y: placement.y,
          condition: placement.condition,
        });
      }
      for (const entity of this.staticByKey.get(key) ?? []) {
        if (!sameNpc(actor, charId, entity.actor, entity.characterId)) continue;
        const dedupeKey = `s:${entity.map}:${entity.x}:${entity.y}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        const rules = (this.campaign.entityRules ?? []).filter(rule =>
          rule.map === entity.map && sameNpc(actor, charId, rule.actor, rule.characterId));
        out.push({
          kind: 'static',
          map: entity.map,
          x: entity.x,
          y: entity.y,
          condition: rules.length ? { type: 'all', conditions: rules.map(rule => rule.condition) } : undefined,
        });
      }
    }
    return out;
  }

  eventValidMaps(event: StoryEvent, cmdContext?: { kind: 'accept' | 'complete'; questId: string }): Set<string> {
    const cmdSpots = cmdContext ? this.eventCmdStageSpots(event, cmdContext) : [];
    const valid = new Set<string>(
      cmdSpots.length > 0 ? cmdSpots.map(spot => spot.map) : (this.eventAllStageMaps.get(event.id) ?? []),
    );
    if (event.map) valid.add(event.map);
    if (event.source === 'map-entry' && event.key && this.mapsData.has(event.key)) valid.add(event.key);
    if (event.place?.type === 'fixed') valid.add(event.place.map);
    return valid;
  }

  eventPrimarySpot(
    event: StoryEvent,
    defaultSource: string,
    cmdContext?: { kind: 'accept' | 'complete'; questId: string },
  ): StorySpot | undefined {
    const cmdStage = cmdContext ? this.eventCmdStageSpots(event, cmdContext)[0] : undefined;
    if (event.map) {
      if (event.place?.type === 'fixed' && event.place.map === event.map) {
        return { map: event.map, x: event.place.x, y: event.place.y, source: defaultSource };
      }
      if (event.region) {
        return {
          map: event.map,
          x: Math.round(event.region.x + event.region.width / 2),
          y: Math.round(event.region.y + event.region.height / 2),
          source: defaultSource,
        };
      }
      if (cmdStage && cmdStage.map === event.map) return { map: event.map, x: cmdStage.x, y: cmdStage.y, source: defaultSource };
      const stage = this.eventStageSpot.get(event.id);
      if (stage && stage.map === event.map) return { map: event.map, x: stage.x, y: stage.y, source: defaultSource };
      const near = (this.eventNearEnts.get(event.id) ?? []).find(entity => entity.map === event.map);
      if (near) return { map: event.map, x: near.x, y: near.y, source: defaultSource };
    }
    if (event.source === 'map-entry' && event.key && this.mapsData.has(event.key)) {
      const stage = cmdStage ?? this.eventStageSpot.get(event.id);
      return { map: event.key, x: stage?.x ?? 0, y: stage?.y ?? 0, source: defaultSource };
    }
    if (event.place?.type === 'fixed') {
      return { map: event.place.map, x: event.place.x, y: event.place.y, source: defaultSource };
    }
    const chosenStage = cmdStage ?? this.eventStageSpot.get(event.id);
    if (chosenStage) return { map: chosenStage.map, x: chosenStage.x, y: chosenStage.y, source: defaultSource };
    return undefined;
  }

  private eventMapReachable(event: StoryEvent, reached: ReachState): boolean {
    if (event.source === 'region') return !event.map || reached.maps.has(event.map);
    if (event.source === 'map-entry') {
      const target = event.map ?? event.key;
      return !target || reached.maps.has(target);
    }
    if (event.source === 'near') {
      if (event.map) return reached.maps.has(event.map);
      const ents = this.eventNearEnts.get(event.id) ?? [];
      return !ents.length || ents.some(ent => reached.maps.has(ent.map) && canBeSatisfied(ent.condition, reached));
    }
    if (event.source === 'interaction') return !event.map || reached.maps.has(event.map);
    if (event.source === 'battle') {
      const enemyId = battleEnemyId(event.key);
      if (!enemyId) return true;
      for (const mapId of this.enemyStaticMaps.get(enemyId) ?? []) if (reached.maps.has(mapId)) return true;
      for (const placement of this.enemyPlacementsByEnemy.get(enemyId) ?? []) {
        if (reached.maps.has(placement.map) && canBeSatisfied(placement.condition, reached)) return true;
      }
      for (const spawner of this.encounterSpawners.get(enemyId) ?? []) if (reached.events.has(spawner)) return true;
      const stage = this.eventStageSpot.get(event.id);
      if (stage && reached.maps.has(stage.map)) return true;
      return false;
    }
    return true;
  }

  reachableWithout(blockedType: 'e' | 'q' | 'qa' | null, blockedId: string | null): ReachState {
    const cacheKey = `${blockedType ?? 'none'}:${blockedId ?? ''}`;
    const cached = this.reachCache.get(cacheKey);
    if (cached) return cached;

    const reached: ReachState = {
      maps: new Set([this.campaign.start.map]),
      events: new Set(),
      encounters: new Set(),
      questsAccepted: new Set(),
      questsCompleted: new Set(),
      choices: new Set(),
      flags: new Set(),
    };
    const blockedTalkQuest = blockedType === 'q' && blockedId
      ? (() => {
          const quest = this.questById.get(blockedId);
          return quest?.completion === 'talk' && quest.delivery ? quest : undefined;
        })()
      : undefined;

    const mapQueue: string[] = [this.campaign.start.map];
    const addMap = (mapId: string): boolean => {
      if (reached.maps.has(mapId)) return false;
      reached.maps.add(mapId);
      mapQueue.push(mapId);
      return true;
    };
    const drainMaps = (): boolean => {
      let moved = false;
      while (mapQueue.length > 0) {
        const current = mapQueue.pop()!;
        for (const dest of this.ungatedExitsByMap.get(current) ?? []) {
          if (addMap(dest)) moved = true;
        }
      }
      return moved;
    };

    const applyEffects = (effects: ScriptEffects): boolean => {
      let changed = false;
      for (const mapId of effects.travels) if (addMap(mapId)) changed = true;
      for (const choice of effects.choices) if (!reached.choices.has(choice)) { reached.choices.add(choice); changed = true; }
      for (const flag of effects.flags) if (!reached.flags.has(flag)) { reached.flags.add(flag); changed = true; }
      for (const encounter of effects.encounters) if (!reached.encounters.has(encounter)) { reached.encounters.add(encounter); changed = true; }
      for (const questId of effects.accepts) {
        if (!(blockedType === 'qa' && blockedId === questId) && !reached.questsAccepted.has(questId)) {
          reached.questsAccepted.add(questId);
          changed = true;
        }
      }
      for (const questId of effects.completes) {
        if (!(blockedType === 'q' && blockedId === questId) && !reached.questsCompleted.has(questId)) {
          reached.questsCompleted.add(questId);
          if (!(blockedType === 'qa' && blockedId === questId)) reached.questsAccepted.add(questId);
          changed = true;
        }
      }
      return changed;
    };

    let changed = true;
    while (changed) {
      changed = drainMaps();
      for (const gate of this.gatedExits) {
        if (!reached.maps.has(gate.from) || reached.maps.has(gate.to)) continue;
        if (canBeSatisfied(gate.condition, reached) && addMap(gate.to)) changed = true;
      }
      if (drainMaps()) changed = true;
      for (const event of this.campaign.events) {
        if (blockedType === 'e' && blockedId === event.id) continue;
        if (reached.events.has(event.id)) continue;
        if (this.eventMapReachable(event, reached) && canBeSatisfied(event.condition, reached)) {
          reached.events.add(event.id);
          changed = true;
          applyEffects(this.eventEffects.get(event.id)!);
        }
      }
      for (const quest of this.campaign.quests) {
        if (!(blockedType === 'qa' && blockedId === quest.id) && !reached.questsAccepted.has(quest.id)) {
          if (quest.giver && canBeSatisfied(quest.availableWhen, reached)) {
            const blockedByReadyTalk = blockedTalkQuest
              && reached.questsAccepted.has(blockedTalkQuest.id)
              && sameNpc(quest.giver, quest.giverCharacterId, blockedTalkQuest.delivery, blockedTalkQuest.deliveryCharacterId);
            if (!blockedByReadyTalk) {
              const ents = this.questEntsGiver.get(quest.id) ?? [];
              if (ents.some(ent => reached.maps.has(ent.map) && canBeSatisfied(ent.condition, reached))) {
                reached.questsAccepted.add(quest.id);
                changed = true;
                applyEffects(this.questOfferEffects.get(quest.id)!);
              }
            }
          }
        }
        if (reached.questsAccepted.has(quest.id) && quest.offerScript) {
          if (applyEffects(this.questOfferEffects.get(quest.id)!)) changed = true;
        }
        if (!(blockedType === 'q' && blockedId === quest.id) && !reached.questsCompleted.has(quest.id) && reached.questsAccepted.has(quest.id)) {
          let canComplete = false;
          if (quest.interactionEvent) {
            canComplete = reached.events.has(quest.interactionEvent);
          } else if (quest.completion !== 'story' || Boolean(quest.completeScript)) {
            const ents = this.questEntsDelivery.get(quest.id) ?? [];
            canComplete = ents.some(ent => reached.maps.has(ent.map) && canBeSatisfied(ent.condition, reached));
          }
          if (canComplete) {
            reached.questsCompleted.add(quest.id);
            changed = true;
            applyEffects(this.questCompleteEffects.get(quest.id)!);
            for (const nextId of quest.nextQuestIds ?? []) {
              if (!(blockedType === 'qa' && blockedId === nextId) && !reached.questsAccepted.has(nextId)) {
                reached.questsAccepted.add(nextId);
              }
            }
          }
        }
      }
    }

    this.reachCache.set(cacheKey, reached);
    return reached;
  }

  isEventDominator(eventId: string, questId: string): boolean {
    if (!this.reachableWithout('e', eventId).questsAccepted.has(questId)) return true;
    const prereqQuest = this.eventImmediatePrereqQuest.get(eventId);
    if (prereqQuest && !this.reachableWithout('q', prereqQuest).questsAccepted.has(questId)) return true;
    return false;
  }

  isQuestDominator(prereqQuestId: string, questId: string): boolean {
    return !this.reachableWithout('q', prereqQuestId).questsAccepted.has(questId);
  }

  filterNpcEntitiesForQuest(
    quest: CampaignQuest,
    entities: readonly CandidateEntity[],
    phase: 'available' | 'ready',
  ): CandidateEntity[] {
    const distinctMaps = new Set(entities.map(entity => entity.map));
    if (distinctMaps.size <= 1) return [...entities];

    const reachUpper = this.reachableWithout(phase === 'ready' ? 'q' : 'qa', quest.id);
    const isEventDom = (eventId: string) => this.isEventDominator(eventId, quest.id);
    const isQuestDom = (questId: string) => this.isQuestDominator(questId, quest.id);

    let surviving = entities.filter(entity =>
      reachUpper.maps.has(entity.map)
      && evalCond3(entity.condition, reachUpper, isEventDom, isQuestDom) !== false);

    if (surviving.length === 0) return [...entities];

    const survivingMaps = () => new Set(surviving.map(entity => entity.map));

    // 同步后置事件舞台交叉验证（交付完成瞬间即在同一地图起演）
    if (phase === 'ready' && survivingMaps().size > 1) {
      const postStageMaps = new Set(
        (this.immediateEventsAfter.get(quest.id) ?? [])
          .map(event => this.eventStageSpot.get(event.id)?.map)
          .filter((mapId): mapId is string => Boolean(mapId)),
      );
      if (postStageMaps.size > 0) {
        const intersected = surviving.filter(entity => postStageMaps.has(entity.map));
        if (intersected.length > 0) surviving = intersected;
      }
    }

    // 若唯一剧情角色（registered）的迁入条件已被严格支配满足，则优先于带离场否定的静态旧副本
    if (survivingMaps().size > 1) {
      const dominatedRegistered = surviving.filter(entity =>
        entity.kind === 'placement'
        && entity.authority === 'registered'
        && positiveEntryDominated(entity.condition, isEventDom, isQuestDom));
      const onlyOtherIsDeactivatedStatic = surviving.every(entity =>
        dominatedRegistered.includes(entity)
        || (entity.kind === 'static' && hasNegativeDeactivation(entity.condition)));
      if (dominatedRegistered.length > 0 && onlyOtherIsDeactivatedStatic) {
        surviving = dominatedRegistered;
      }
    }

    return surviving;
  }
}

function narrowPlace(
  existing: StoryPlace | undefined,
  allowedSpots: readonly StorySpot[],
): StoryPlace | undefined {
  if (allowedSpots.length === 0) return existing;
  const allowedMaps = new Set(allowedSpots.map(spot => spot.map));
  const existingSpots = placeSpots(existing);
  const kept = existingSpots.filter(spot => allowedMaps.has(spot.map));
  if (kept.length > 0) {
    return buildPlaceFromSpots(kept);
  }
  const merged: StorySpot[] = [];
  const seenMaps = new Set<string>();
  for (const fallback of allowedSpots) {
    if (!seenMaps.has(fallback.map)) {
      seenMaps.add(fallback.map);
      merged.push({ map: fallback.map, x: fallback.x, y: fallback.y, source: fallback.source });
    }
  }
  return buildPlaceFromSpots(merged);
}

function deriveEventPlace(
  model: WorldPhaseModel,
  existing: StoryPlace,
  events: readonly StoryEvent[],
  defaultSource: string,
  cmdContext: { kind: 'accept' | 'complete'; questId: string },
  reasonPrefix: string,
): { place: StoryPlace | undefined; reason: string } | undefined {
  const existingMaps = placeMaps(existing);
  const allValidMaps = new Set<string>();
  for (const event of events) {
    for (const mapId of model.eventValidMaps(event, cmdContext)) allValidMaps.add(mapId);
  }
  // 现有记录全部落在该事件的合法触发图或舞台图内时保持原值，避免把多图交付压成单图
  if (existingMaps.length > 0 && existingMaps.every(mapId => allValidMaps.has(mapId))) {
    return { place: existing, reason: `${reasonPrefix}:valid-fixed` };
  }
  const spots = events
    .map(event => model.eventPrimarySpot(event, defaultSource, cmdContext))
    .filter((spot): spot is StorySpot => Boolean(spot));
  if (spots.length === 0) return undefined;
  return {
    place: narrowPlace(existing, spots),
    reason: `${reasonPrefix}:${events.map(event => event.id).join(',')}`,
  };
}

function deriveReadyPlace(
  model: WorldPhaseModel,
  quest: CampaignQuest,
): { place: StoryPlace | undefined; reason: string } | undefined {
  const existing = quest.places?.ready;
  if (!existing) return undefined;

  if (quest.interactionEvent) {
    const event = model.eventById.get(quest.interactionEvent);
    if (event) {
      return deriveEventPlace(
        model,
        existing,
        [event],
        'quest-ready-event',
        { kind: 'complete', questId: quest.id },
        'interactionEvent',
      );
    }
  }

  const completeEvents = model.completeEventsByQuest.get(quest.id) ?? [];
  const existingSources = new Set(placeSpots(existing).map(spot => spot.source));
  const deliveryMaps = new Set(
    quest.delivery ? model.entitiesFor(quest.delivery, quest.deliveryCharacterId).map(entity => entity.map) : [],
  );
  const existingOnDelivery = placeMaps(existing).some(mapId => deliveryMaps.has(mapId));
  const isEventCompleted = completeEvents.length > 0
    && (!quest.delivery
      || quest.completion === 'story'
      || existingSources.has('quest-ready-event')
      || !existingOnDelivery);
  if (isEventCompleted) {
    return deriveEventPlace(
      model,
      existing,
      completeEvents,
      'quest-ready-event',
      { kind: 'complete', questId: quest.id },
      'completeEvents',
    );
  }

  if (quest.delivery) {
    const allEntities = model.entitiesFor(quest.delivery, quest.deliveryCharacterId);
    if (allEntities.length > 0) {
      const filtered = model.filterNpcEntitiesForQuest(quest, allEntities, 'ready');
      const spots: StorySpot[] = filtered.map(entity => ({
        map: entity.map,
        x: entity.x,
        y: entity.y,
        source: 'quest-delivery',
      }));
      return {
        place: narrowPlace(existing, spots),
        reason: `delivery:${quest.delivery}`,
      };
    }
  }

  return undefined;
}

function deriveAvailablePlace(
  model: WorldPhaseModel,
  quest: CampaignQuest,
  derivedReadyByQuest: ReadonlyMap<string, StoryPlace | undefined>,
): { place: StoryPlace | undefined; reason: string } | undefined {
  const existing = quest.places?.available;
  if (!existing) return undefined;

  const acceptEvents = model.acceptEventsByQuest.get(quest.id) ?? [];
  if (acceptEvents.length > 0 && (!quest.giver || !quest.offerScript)) {
    return deriveEventPlace(
      model,
      existing,
      acceptEvents,
      'quest-available-event',
      { kind: 'accept', questId: quest.id },
      'acceptEvents',
    );
  }

  if (!quest.giver) {
    const prevQuests = model.prevQuestsByNext.get(quest.id) ?? [];
    if (prevQuests.length > 0) {
      const spots = prevQuests.flatMap(prevId => placeSpots(derivedReadyByQuest.get(prevId)));
      if (spots.length > 0) {
        return {
          place: narrowPlace(existing, spots.map(spot => ({ ...spot, source: 'quest-available-event' }))),
          reason: `nextFrom:${prevQuests.join(',')}`,
        };
      }
    }
  }

  if (quest.giver) {
    const allEntities = model.entitiesFor(quest.giver, quest.giverCharacterId);
    if (allEntities.length > 0) {
      const filtered = model.filterNpcEntitiesForQuest(quest, allEntities, 'available');
      const spots: StorySpot[] = filtered.map(entity => ({
        map: entity.map,
        x: entity.x,
        y: entity.y,
        source: 'quest-giver',
      }));
      return {
        place: narrowPlace(existing, spots),
        reason: `giver:${quest.giver}`,
      };
    }
  }

  return undefined;
}

/**
 * 推导并审计全部任务的 `places.available` 与 `places.ready`。
 * 仅在现有记录包含跨阶段/冗余地图或缺失唯一真实地图时报告变更，避免无意义的坐标抖动。
 */
export function auditQuestPlaces(
  campaign: Campaign,
  mapsData: ReadonlyMap<string, WorldMap>,
): QuestPlaceAuditResult {
  const model = new WorldPhaseModel(campaign, mapsData);
  const changes: QuestPlaceChange[] = [];
  const errors: string[] = [];
  const derivedReadyByQuest = new Map<string, StoryPlace | undefined>();

  for (const quest of campaign.quests) {
    const derived = deriveReadyPlace(model, quest);
    const existing = quest.places?.ready;
    derivedReadyByQuest.set(quest.id, derived?.place ?? existing);
    if (!derived?.place || !existing) continue;
    const beforeMaps = placeMaps(existing);
    const afterMaps = placeMaps(derived.place);
    const mapsDiffer = beforeMaps.length !== afterMaps.length
      || beforeMaps.some(mapId => !afterMaps.includes(mapId));
    if (mapsDiffer) {
      changes.push({
        questId: quest.id,
        title: quest.title,
        phase: 'ready',
        beforeMaps,
        afterMaps,
        nextPlace: derived.place,
        reason: derived.reason,
      });
    }
  }

  for (const quest of campaign.quests) {
    const derived = deriveAvailablePlace(model, quest, derivedReadyByQuest);
    const existing = quest.places?.available;
    if (!derived?.place || !existing) continue;
    const beforeMaps = placeMaps(existing);
    const afterMaps = placeMaps(derived.place);
    const mapsDiffer = beforeMaps.length !== afterMaps.length
      || beforeMaps.some(mapId => !afterMaps.includes(mapId));
    if (mapsDiffer) {
      changes.push({
        questId: quest.id,
        title: quest.title,
        phase: 'available',
        beforeMaps,
        afterMaps,
        nextPlace: derived.place,
        reason: derived.reason,
      });
    }
  }

  return { changes, errors };
}

export function loadOfficialWorldAndMaps(): { campaign: Campaign; world: WorldIndex; mapsData: Map<string, WorldMap> } {
  const campaign = JSON.parse(readFileSync(CAMPAIGN_PATH, 'utf8')) as Campaign;
  const world = JSON.parse(readFileSync(new URL('content/world.json', PUBLIC_ROOT), 'utf8')) as WorldIndex;
  const mapsData = new Map<string, WorldMap>();
  for (const ref of world.maps) {
    mapsData.set(ref.id, JSON.parse(readFileSync(new URL(ref.file, PUBLIC_ROOT), 'utf8')) as WorldMap);
  }
  return { campaign, world, mapsData };
}

function applyChanges(campaign: Campaign, changes: readonly QuestPlaceChange[]): void {
  const questById = new Map(campaign.quests.map(quest => [quest.id, quest]));
  for (const change of changes) {
    const quest = questById.get(change.questId);
    if (!quest?.places) continue;
    quest.places[change.phase] = change.nextPlace;
  }
}

function main(): void {
  const argument = process.argv[2];
  if (argument !== '--check' && argument !== '--apply' && argument !== '--report') {
    console.error('用法：node tools/derive-quest-places.ts --report | --check | --apply');
    process.exitCode = 2;
    return;
  }

  const { campaign, world, mapsData } = loadOfficialWorldAndMaps();
  const mapNames = new Map(world.maps.map(ref => [ref.id, ref.name]));
  const labelMaps = (ids: readonly string[]) => ids.map(id => mapNames.get(id) ?? id).join('、');
  const { changes, errors } = auditQuestPlaces(campaign, mapsData);

  if (argument === '--report') {
    for (const change of changes) {
      console.log(
        `[${change.phase}] ${change.questId} 「${change.title}」 (${change.reason}): `
        + `${labelMaps(change.beforeMaps)} -> ${labelMaps(change.afterMaps)}`,
      );
    }
    console.log(`\n共检出 ${changes.length} 处任务地点需要收窄/校准（错误 ${errors.length} 处）`);
    return;
  }

  if (argument === '--apply') {
    if (errors.length) {
      for (const error of errors) console.error(`✖ ${error}`);
      process.exitCode = 1;
      return;
    }
    if (changes.length > 0) {
      applyChanges(campaign, changes);
      writeFileSync(CAMPAIGN_PATH, `${JSON.stringify(campaign, null, 2)}\n`);
    }
    console.log(`✔ 已同步 ${changes.length} 处任务阶段地点（available / ready）`);
    return;
  }

  const checkErrors = [...errors];
  if (changes.length > 0) {
    checkErrors.push(`发现 ${changes.length} 处任务地点包含跨阶段或漂移地图：`);
    for (const change of changes) {
      checkErrors.push(
        `  [${change.phase}] ${change.questId} 「${change.title}」: ${labelMaps(change.beforeMaps)} -> ${labelMaps(change.afterMaps)}`,
      );
    }
  }
  if (checkErrors.length) {
    for (const error of checkErrors) console.error(`✖ ${error}`);
    process.exitCode = 1;
    return;
  }
  console.log(`✔ 全部 ${campaign.quests.length} 个任务的接取与待交付地点均符合当前剧情阶段且幂等`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main();
}
