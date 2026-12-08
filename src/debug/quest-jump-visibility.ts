import type { Campaign, CampaignQuest } from '../domain/campaign.ts';
import type { QuestStatus } from '../domain/content.ts';
import type { StoryCondition } from '../domain/story-condition.ts';
import type { StoryCommand, StoryEvent } from '../domain/story-graph.ts';
import {
  choiceRefs,
  conditionHolds,
  eventRefs,
  eventTouchesQuest,
  persistentWorldCommand,
  positiveQuestRefs,
  type ContentIndex,
  type EventInfo,
  type HistoryState,
  type Producer,
  type QuestJumpMode,
} from './quest-jump-index.ts';
import { recordPlacement, triggerMap } from './quest-jump-replay.ts';

export interface QuestJumpVisibilityHost {
  readonly campaign: Campaign;
  readonly index: ContentIndex;
  readonly questId: string;
  readonly mode: QuestJumpMode;
  readonly target: CampaignQuest;
  readonly targetAccept: Producer | undefined;
  readonly flagPins: ReadonlyMap<string, boolean>;
  readonly eventMap: Map<string, string>;
  conditionConflicts(condition: StoryCondition | undefined): boolean;
  eventPresupposesTargetCompletion(event: StoryEvent | undefined, includeActive?: boolean): boolean;
  primaryAcceptorFor(questId: string, consumerEventId?: string): Producer | undefined;
  primaryReadyProducerFor(questId: string, consumerEventId?: string): Producer | undefined;
  primaryCompleterFor(questId: string, consumerEventId?: string): Producer | undefined;
}

const OBSTACLE_ACTOR_TOKENS = [
  'barricade', 'boulder', 'fence', 'steel-door', 'closed-door',
  'prison-gates', 'stone-gate', 'gateway', 'sealed-dungeon-barrier', 'door-of-memories', 'spider-web',
] as const;

interface VisibilityContext {
  readonly host: QuestJumpVisibilityHost;
  readonly state: HistoryState;
  readonly targetAcceptId: string | undefined;
  readonly targetAcceptIndex: number;
  readonly maxCompletedIndex: number;
  readonly visibility: Map<string, { map: string; actor: string; characterId?: string; visible: boolean }>;
  readonly lastVisWriteIndex: Map<string, number>;
  readonly lastFlagFalseIndex: Map<string, number>;
  readonly lastEnemyWriteIndex: Map<string, number>;
  readonly targetMaps: Set<string>;
  readonly placementCharIds: Set<string>;
  readonly targetActorIds: Set<string>;
  readonly explicitCutoff: number;
  readonly isJournalSideQuest: boolean;
  readonly maxTargetMapEra: number;
  readonly sideChapterCutoff: number;
  readonly passageCutoff: number;
}

const visKey = (map: string, actor: string, characterId?: string): string => `${map}\0${characterId ?? actor}`;

function eventSetsFlag(info: EventInfo, flag: string): boolean {
  return info.commands.some(cmd =>
    (cmd.type === 'flag' && cmd.flag === flag && (cmd.value ?? true))
    || (cmd.type === 'world' && cmd.command.kind === 'flag' && cmd.command.id === flag && cmd.command.value));
}

function isUnconditionalCondition(cond: StoryCondition | undefined): boolean {
  if (!cond) return true;
  if (cond.type === 'always') return cond.value;
  if (cond.type === 'all') return cond.conditions.every(isUnconditionalCondition);
  return false;
}

function requiredCompletedEventGroups(cond: StoryCondition | undefined): string[][] {
  if (!cond) return [[]];
  if (cond.type === 'always') return cond.value ? [[]] : [];
  if (cond.type === 'event') return cond.status === 'completed' ? [[cond.event]] : [[]];
  if (cond.type === 'not' && cond.condition.type === 'event' && cond.condition.status === 'idle') return [[cond.condition.event]];
  if (cond.type === 'all') {
    let groups: string[][] = [[]];
    for (const child of cond.conditions) {
      const sub = requiredCompletedEventGroups(child);
      if (!sub.length) return [];
      groups = groups.flatMap(a => sub.map(b => [...new Set([...a, ...b])]));
    }
    return groups;
  }
  if (cond.type === 'any') return cond.conditions.flatMap(requiredCompletedEventGroups);
  return [[]];
}

function requiredTrueFlags(cond: StoryCondition | undefined): string[] | undefined {
  if (!cond) return [];
  if (cond.type === 'always') return cond.value ? [] : undefined;
  if (cond.type === 'flag') return cond.value === false ? undefined : [cond.flag];
  if (cond.type === 'all') {
    const result: string[] = [];
    for (const child of cond.conditions) {
      const sub = requiredTrueFlags(child);
      if (!sub) return undefined;
      for (const f of sub) if (!result.includes(f)) result.push(f);
    }
    return result;
  }
  return undefined;
}

function placeMapsOf(place: StoryEvent['place']): string[] {
  return place?.type === 'fixed' ? [place.map] : place?.type === 'alternatives' ? place.spots.map(s => s.map) : [];
}

function questRefSatisfied(state: HistoryState, ref: { quest: string; status: string }, allowOpened: boolean): boolean {
  if (ref.status === 'completed' || ref.status === 'settled') return state.delivered.has(ref.quest);
  if (ref.status === 'ready') return state.delivered.has(ref.quest) || (allowOpened && state.ready.has(ref.quest));
  if (ref.status === 'active' || ref.status === 'accepted') return state.delivered.has(ref.quest) || (allowOpened && state.opened.has(ref.quest));
  return conditionHolds({ type: 'quest', quest: ref.quest, status: ref.status as QuestStatus }, state);
}

function eventRefsSatisfied(ctx: VisibilityContext, info: EventInfo): boolean {
  return eventRefs(info.event.condition).every(ref => {
    if (ref.status !== 'completed') return !ctx.state.completedEvents.has(ref.event);
    if (ctx.state.completedEvents.has(ref.event)) return true;
    const depIndex = ctx.host.index.events.get(ref.event)?.index;
    if (depIndex === undefined) return false;
    if (ctx.targetAcceptIndex >= 0 && depIndex < ctx.targetAcceptIndex) return true;
    return ctx.maxCompletedIndex >= 0 && depIndex <= ctx.maxCompletedIndex;
  });
}

function withinChronology(ctx: VisibilityContext, info: EventInfo, allowOpened: boolean): boolean {
  if (ctx.targetAcceptIndex >= 0 && info.index < ctx.targetAcceptIndex) return true;
  const refs = positiveQuestRefs(info.event.condition);
  if (refs.length > 0) return refs.every(ref => questRefSatisfied(ctx.state, ref, allowOpened)) && eventRefsSatisfied(ctx, info);
  if (ctx.targetAcceptIndex >= 0) return false;
  if (eventRefs(info.event.condition).length > 0) return eventRefsSatisfied(ctx, info);
  return conditionHolds(info.event.condition, ctx.state);
}

function buildVisibilityContext(host: QuestJumpVisibilityHost, state: HistoryState): VisibilityContext {
  const visibility = new Map<string, { map: string; actor: string; characterId?: string; visible: boolean }>();
  for (const cmd of state.world) {
    if (cmd.type === 'world' && cmd.command.kind === 'actor-visibility') {
      visibility.set(visKey(cmd.command.map, cmd.command.actor, cmd.command.characterId), {
        map: cmd.command.map, actor: cmd.command.actor, characterId: cmd.command.characterId, visible: cmd.command.visible,
      });
    }
  }
  const targetAcceptId = host.targetAccept?.kind === 'event' ? host.targetAccept.event!.id : undefined;
  const targetAcceptIndex = targetAcceptId ? (host.index.events.get(targetAcceptId)?.index ?? -1) : -1;
  const maxCompletedIndex = Math.max(-1, ...[...state.completedEvents].map(id => host.index.events.get(id)?.index ?? -1));
  const lastVisWriteIndex = new Map<string, number>();
  const lastFlagFalseIndex = new Map<string, number>();
  const lastEnemyWriteIndex = new Map<string, number>();
  for (const evId of state.completedEvents) {
    const info = host.index.events.get(evId);
    if (!info) continue;
    for (const cmd of info.commands) {
      if (cmd.type === 'world' && cmd.command.kind === 'actor-visibility') {
        const key = visKey(cmd.command.map, cmd.command.actor, cmd.command.characterId);
        lastVisWriteIndex.set(key, Math.max(lastVisWriteIndex.get(key) ?? -1, info.index));
      } else if (cmd.type === 'flag' && cmd.value === false) {
        lastFlagFalseIndex.set(cmd.flag, Math.max(lastFlagFalseIndex.get(cmd.flag) ?? -1, info.index));
      } else if (cmd.type === 'world' && cmd.command.kind === 'flag' && !cmd.command.value) {
        lastFlagFalseIndex.set(cmd.command.id, Math.max(lastFlagFalseIndex.get(cmd.command.id) ?? -1, info.index));
      } else if (cmd.type === 'world' && cmd.command.kind === 'enemy-location' && cmd.command.scope !== 'visit') {
        lastEnemyWriteIndex.set(cmd.command.enemyId, Math.max(lastEnemyWriteIndex.get(cmd.command.enemyId) ?? -1, info.index));
      }
    }
  }
  const targetMaps = new Set<string>([
    ...placeMapsOf(host.target.places?.available),
    ...placeMapsOf(host.target.places?.active),
    ...placeMapsOf(host.target.places?.ready),
  ]);
  if (host.targetAccept?.kind === 'event' && host.targetAccept.event?.map) targetMaps.add(host.targetAccept.event.map);
  for (const comp of host.index.completers.get(host.questId) ?? []) {
    if (comp.kind === 'event' && comp.event?.map) targetMaps.add(comp.event.map);
  }
  const explicitCutoff = (host.mode === 'available' || host.mode === 'active') && targetAcceptIndex >= 0
    ? targetAcceptIndex
    : maxCompletedIndex;
  const isJournalSideQuest = !host.index.mainQuestIds.has(host.questId) && host.target.journal !== false;
  let maxTargetMapEra = -1;
  for (const m of targetMaps) {
    const arrival = host.index.earliestMainMapIndex.get(m);
    if (arrival !== undefined && arrival > maxTargetMapEra) maxTargetMapEra = arrival;
  }
  let sideChapterCutoff = explicitCutoff;
  if (isJournalSideQuest && explicitCutoff <= 0 && maxTargetMapEra >= 15) {
    const nextBoundary = host.index.chapterBoundaryIndices.find(idx => idx > maxTargetMapEra);
    sideChapterCutoff = nextBoundary ?? host.index.eventOrder.length;
  }
  const placementCharIds = new Set<string>(
    [host.target.giverCharacterId, host.target.deliveryCharacterId, ...host.target.goals.map(g => g.characterId)]
      .filter((id): id is string => !!id),
  );
  const targetActorIds = new Set<string>(
    [host.target.giver, host.target.delivery, ...host.target.goals.filter(g => g.kind === 'interact' || g.kind === 'talk').map(g => g.target)]
      .filter((id): id is string => !!id),
  );
  return {
    host, state, targetAcceptId, targetAcceptIndex, maxCompletedIndex,
    visibility, lastVisWriteIndex, lastFlagFalseIndex, lastEnemyWriteIndex,
    targetMaps, placementCharIds, targetActorIds,
    explicitCutoff, isJournalSideQuest, maxTargetMapEra, sideChapterCutoff,
    passageCutoff: Math.max(explicitCutoff, sideChapterCutoff),
  };
}

function restoreHiddenTargetNpcs(ctx: VisibilityContext): void {
  const { host, state } = ctx;
  const matchesTargetNpc = (entry: { actor: string; characterId?: string }): boolean =>
    (entry.characterId !== undefined && ctx.placementCharIds.has(entry.characterId))
    || (entry.characterId === undefined && ctx.targetActorIds.has(entry.actor));
  for (const [entryKey, entry] of ctx.visibility.entries()) {
    if (entry.visible || !matchesTargetNpc(entry)) continue;
    for (const info of host.index.eventOrder) {
      if (info.event.id === ctx.targetAcceptId || state.completedEvents.has(info.event.id)) continue;
      if (info.event.repeat || host.conditionConflicts(info.event.condition) || eventTouchesQuest(info, host.questId)) continue;
      if ((ctx.lastVisWriteIndex.get(entryKey) ?? -1) > info.index || !withinChronology(ctx, info, false)) continue;
      const cmd = info.commands.find(c =>
        c.type === 'world' && c.command.kind === 'actor-visibility' && c.command.visible === true
        && c.command.map === entry.map && (entry.characterId !== undefined
          ? c.command.characterId === entry.characterId
          : c.command.characterId === undefined && c.command.actor === entry.actor));
      if (cmd) { state.world.push(cmd); entry.visible = true; break; }
    }
  }
}

function backfillDeclarativePlacement(
  ctx: VisibilityContext,
  charId: string,
  placements: readonly Campaign['placements'][number][],
): boolean {
  const { host, state } = ctx;
  if (placements.some(p => conditionHolds(p.condition, state))) return true;
  const activeOtherChars = [...ctx.placementCharIds].filter(other =>
    other !== charId && host.campaign.placements.some(p => p.characterId === other && conditionHolds(p.condition, state)));
  const candidates: { placement: (typeof placements)[number]; missing: EventInfo[]; maxIndex: number; within: boolean }[] = [];
  for (const p of placements) {
    for (const group of requiredCompletedEventGroups(p.condition)) {
      if (!group.length) continue;
      const missing: EventInfo[] = [];
      let valid = true;
      for (const eventId of group) {
        if (state.completedEvents.has(eventId)) continue;
        const info = host.index.events.get(eventId);
        if (!info || info.event.id === ctx.targetAcceptId || info.event.repeat
          || host.conditionConflicts(info.event.condition) || eventTouchesQuest(info, host.questId)
          || host.eventPresupposesTargetCompletion(info.event)) { valid = false; break; }
        missing.push(info);
      }
      if (!valid || !missing.length) continue;
      const trialState: HistoryState = { ...state, completedEvents: new Set([...state.completedEvents, ...missing.map(i => i.event.id)]) };
      if (!conditionHolds(p.condition, trialState)) continue;
      if (activeOtherChars.some(other => !host.campaign.placements.some(op => op.characterId === other && conditionHolds(op.condition, trialState)))) continue;
      candidates.push({ placement: p, missing, maxIndex: Math.max(...missing.map(i => i.index)), within: missing.every(i => withinChronology(ctx, i, true)) });
    }
  }
  const inChron = candidates.filter(c => c.within);
  let chosen = inChron.length ? inChron.reduce((best, cur) => (cur.maxIndex > best.maxIndex ? cur : best)) : undefined;
  if (!chosen && ctx.targetAcceptIndex < 0 && ctx.maxCompletedIndex <= 0 && candidates.length) {
    chosen = candidates.reduce((best, cur) => (cur.maxIndex < best.maxIndex ? cur : best));
  }
  if (!chosen) return false;
  for (const info of chosen.missing) state.completedEvents.add(info.event.id);
  recordPlacement(state, {
    id: chosen.placement.id, map: chosen.placement.map, actor: chosen.placement.actor,
    characterId: chosen.placement.characterId, x: chosen.placement.x, y: chosen.placement.y, facing: chosen.placement.facing,
  });
  return true;
}

function backfillRequiredActorPlacements(ctx: VisibilityContext): void {
  const { host, state } = ctx;
  const acceptScriptFlags = new Set<string>();
  if (host.mode === 'available') {
    const acceptScriptName = host.targetAccept?.kind === 'event' ? host.targetAccept.event!.script : host.targetAccept?.script;
    if (acceptScriptName) {
      for (const cmd of host.index.commandsByScript.get(acceptScriptName) ?? []) {
        if (cmd.type === 'flag' && (cmd.value ?? true)) acceptScriptFlags.add(cmd.flag);
        if (cmd.type === 'world' && cmd.command.kind === 'flag' && cmd.command.value) acceptScriptFlags.add(cmd.command.id);
      }
    }
  }
  const projectedPlaces = new Set<string>();
  for (const charId of ctx.placementCharIds) {
    const placements = host.campaign.placements.filter(p => p.characterId === charId);
    if (!placements.length || placements.some(p => isUnconditionalCondition(p.condition))) continue;
    if (backfillDeclarativePlacement(ctx, charId, placements)) continue;
    for (const p of placements) {
      const neededFlags = requiredTrueFlags(p.condition);
      if (!neededFlags?.length || neededFlags.some(flag => host.flagPins.get(flag) === false)) continue;
      for (const flag of neededFlags) {
        if (state.flags.get(flag) || acceptScriptFlags.has(flag)) continue;
        let eligiblePlacers = host.index.eventOrder.filter(info =>
          info.event.id !== ctx.targetAcceptId && !state.completedEvents.has(info.event.id) && !info.event.repeat
          && !host.conditionConflicts(info.event.condition) && !eventTouchesQuest(info, host.questId)
          && (ctx.lastFlagFalseIndex.get(flag) ?? -1) <= info.index && withinChronology(ctx, info, true) && eventSetsFlag(info, flag));
        if (!eligiblePlacers.length && ctx.targetAcceptIndex < 0 && ctx.maxCompletedIndex < 0) {
          const earliestFallback = host.index.eventOrder.find(info =>
            info.event.id !== ctx.targetAcceptId && !state.completedEvents.has(info.event.id) && !info.event.repeat
            && !host.conditionConflicts(info.event.condition) && !eventTouchesQuest(info, host.questId)
            && (ctx.lastFlagFalseIndex.get(flag) ?? -1) <= info.index && eventSetsFlag(info, flag));
          if (earliestFallback) eligiblePlacers = [earliestFallback];
        }
        if (!eligiblePlacers.length) continue;
        let placer = eligiblePlacers[eligiblePlacers.length - 1]!;
        for (let i = eligiblePlacers.length - 1; i >= 0; i--) {
          const candidate = eligiblePlacers[i]!;
          const candMap = triggerMap(host, candidate.event, state);
          if (candidate.commands.some(cmd => {
            if (cmd.type !== 'world' || cmd.command.kind !== 'place' || cmd.command.scope === 'visit') return false;
            const resolved = persistentWorldCommand(cmd.command, candMap);
            return resolved?.kind === 'place' && resolved.entity.characterId === charId && resolved.entity.map === p.map;
          })) { placer = candidate; break; }
        }
        const placerMap = triggerMap(host, placer.event, state);
        const sameSpotChars = new Set(host.campaign.placements
          .filter(other => other.map === p.map && other.characterId !== charId && (other.actor === p.actor || (other.x === p.x && other.y === p.y)))
          .map(other => other.characterId).filter((id): id is string => !!id));
        let flagPushed = false;
        for (const cmd of placer.commands) {
          if (cmd.type === 'world' && cmd.command.kind === 'place' && cmd.command.scope !== 'visit' && cmd.command.entity.characterId === charId) {
            const resolved = persistentWorldCommand(cmd.command, placerMap);
            if (resolved?.kind === 'place') {
              const placeKey = `${resolved.entity.id}\0${resolved.entity.map}\0${resolved.entity.x}\0${resolved.entity.y}`;
              if (!projectedPlaces.has(placeKey)) {
                projectedPlaces.add(placeKey);
                state.world.push({ type: 'world', command: resolved });
                recordPlacement(state, resolved.entity);
              }
            }
          } else if (cmd.type === 'world' && cmd.command.kind === 'actor-visibility' && cmd.command.visible === false
            && cmd.command.map === p.map && cmd.command.characterId !== charId
            && (cmd.command.actor === p.actor || (cmd.command.characterId !== undefined && sameSpotChars.has(cmd.command.characterId)))) {
            state.world.push(cmd);
          } else if (!flagPushed && cmd.type === 'flag' && cmd.flag === flag && (cmd.value ?? true)) {
            state.flags.set(flag, true); state.world.push(cmd); flagPushed = true;
          } else if (!flagPushed && cmd.type === 'world' && cmd.command.kind === 'flag' && cmd.command.id === flag && cmd.command.value) {
            state.flags.set(flag, true); state.world.push(cmd); flagPushed = true;
          }
        }
        if (host.campaign.entityRules?.length) {
          const withPlacer: HistoryState = {
            ...state,
            completedEvents: new Set([...state.completedEvents, placer.event.id]),
          };
          for (const rule of host.campaign.entityRules) {
            if (rule.map !== p.map || rule.characterId === charId) continue;
            if (rule.actor !== p.actor && !(rule.characterId !== undefined && sameSpotChars.has(rule.characterId))) continue;
            if (conditionHolds(rule.condition, state) && !conditionHolds(rule.condition, withPlacer)) {
              state.world.push({
                type: 'world',
                command: { kind: 'actor-visibility', map: rule.map, actor: rule.actor, characterId: rule.characterId, visible: false },
              });
            }
          }
        }
      }
    }
  }
}

function projectChapterPassageObstacles(ctx: VisibilityContext): void {
  const { host, state } = ctx;
  if (ctx.passageCutoff <= 0) return;
  const isObstacleActor = (actor: string): boolean => OBSTACLE_ACTOR_TOKENS.some(token => actor.includes(token));
  const effectiveMainEraIndex = (info: EventInfo): number => {
    const refs = positiveQuestRefs(info.event.condition);
    if (refs.length === 0) return info.index;
    let maxRefIdx = -1;
    for (const ref of refs) {
      const prods = ref.status === 'completed' || ref.status === 'settled'
        ? [host.primaryCompleterFor(ref.quest), host.primaryReadyProducerFor(ref.quest), host.primaryAcceptorFor(ref.quest)]
        : [host.primaryAcceptorFor(ref.quest), host.primaryReadyProducerFor(ref.quest), host.primaryCompleterFor(ref.quest)];
      const evProd = prods.find(p => p?.kind === 'event' && p.event);
      const idx = evProd?.event ? (host.index.events.get(evProd.event.id)?.index ?? -1) : -1;
      if (idx > maxRefIdx) maxRefIdx = idx;
    }
    return maxRefIdx >= 0 ? Math.min(info.index, maxRefIdx) : info.index;
  };
  const latestByKey = new Map<string, { cmd: Extract<StoryCommand, { type: 'world' }>; visible: boolean; actor: string }>();
  const eligibleEventIds = new Set<string>();
  for (const info of host.index.eventOrder) {
    if (info.event.repeat || state.completedEvents.has(info.event.id)) continue;
    if (host.conditionConflicts(info.event.condition) || eventTouchesQuest(info, host.questId) || host.eventPresupposesTargetCompletion(info.event)) continue;
    const isUncond = isUnconditionalCondition(info.event.condition);
    const effIdx = effectiveMainEraIndex(info);
    let eligible = false;
    if (info.index < ctx.explicitCutoff) {
      eligible = isUncond ? ctx.targetMaps.size > 0 : (info.index < ctx.maxCompletedIndex && withinChronology(ctx, info, false));
    }
    if (!eligible && ctx.isJournalSideQuest && ctx.sideChapterCutoff > 0 && effIdx < ctx.sideChapterCutoff) {
      if (isUncond) eligible = info.index < ctx.sideChapterCutoff;
      else {
        const qRefs = positiveQuestRefs(info.event.condition);
        const evRefs = eventRefs(info.event.condition);
        eligible = qRefs.length > 0 && qRefs.every(r =>
          (host.index.corridorQuestIds.has(r.quest) || host.index.quests.get(r.quest)?.journal === false)
          && (!state.opened.has(r.quest) || questRefSatisfied(state, r, true)))
          && evRefs.every(r => r.status === 'completed' && (host.index.events.get(r.event)?.index ?? Infinity) < ctx.sideChapterCutoff);
      }
    }
    if (!eligible) continue;
    eligibleEventIds.add(info.event.id);
    for (const cmd of info.commands) {
      if (cmd.type !== 'world' || cmd.command.kind !== 'actor-visibility') continue;
      if (!ctx.isJournalSideQuest && !ctx.targetMaps.has(cmd.command.map)) continue;
      if (!cmd.command.actor.startsWith('map-exit') && !isObstacleActor(cmd.command.actor)) continue;
      const key = visKey(cmd.command.map, cmd.command.actor, cmd.command.characterId);
      if ((ctx.lastVisWriteIndex.get(key) ?? -1) > info.index) continue;
      latestByKey.set(key, { cmd, visible: cmd.command.visible, actor: cmd.command.actor });
    }
  }
  for (const [key, latest] of latestByKey) {
    const clearsExit = latest.visible === true && ctx.visibility.get(key)?.visible === false && latest.actor.startsWith('map-exit');
    const clearsObstacle = latest.visible === false && isObstacleActor(latest.actor);
    if (clearsExit || clearsObstacle) {
      state.world.push(latest.cmd);
      if (latest.cmd.command.kind === 'actor-visibility') {
        ctx.visibility.set(key, {
          map: latest.cmd.command.map, actor: latest.cmd.command.actor,
          characterId: latest.cmd.command.characterId, visible: latest.visible,
        });
      }
    }
  }
  if (eligibleEventIds.size > 0 && host.campaign.entityRules?.length) {
    const projectedState: HistoryState = {
      ...state,
      completedEvents: new Set([...state.completedEvents, ...eligibleEventIds]),
    };
    for (const rule of host.campaign.entityRules) {
      if (!ctx.isJournalSideQuest && !ctx.targetMaps.has(rule.map)) continue;
      if (!isObstacleActor(rule.actor)) continue;
      const key = visKey(rule.map, rule.actor, rule.characterId);
      if (ctx.visibility.get(key)?.visible === false) continue;
      if (conditionHolds(rule.condition, state) && !conditionHolds(rule.condition, projectedState)) {
        state.world.push({
          type: 'world',
          command: {
            kind: 'actor-visibility',
            map: rule.map,
            actor: rule.actor,
            characterId: rule.characterId,
            visible: false,
          },
        });
        ctx.visibility.set(key, {
          map: rule.map, actor: rule.actor, characterId: rule.characterId, visible: false,
        });
      }
    }
  }
}

function projectStoryEnemyLocations(ctx: VisibilityContext): void {
  const { host, state } = ctx;
  const activePlace = host.target.places?.active;
  const activeMaps = new Set<string>(placeMapsOf(activePlace));
  if (activeMaps.size === 0) return;
  const existingEnemyMap = new Map<string, string | null>();
  for (const cmd of state.world) {
    if (cmd.type === 'world' && cmd.command.kind === 'enemy-location' && cmd.command.scope !== 'visit') {
      existingEnemyMap.set(cmd.command.enemyId, cmd.command.location?.map ?? null);
    }
  }
  const projectedEnemy = new Map<string, { map: string | null; cmd?: StoryCommand }>();
  for (const info of host.index.eventOrder) {
    if (info.event.id === ctx.targetAcceptId || info.event.repeat || state.completedEvents.has(info.event.id)) continue;
    if (host.conditionConflicts(info.event.condition) || eventTouchesQuest(info, host.questId)) continue;
    const refs = positiveQuestRefs(info.event.condition);
    if (!refs.length || !refs.every(ref => questRefSatisfied(state, ref, false)) || !eventRefsSatisfied(ctx, info)) continue;
    const evMap = triggerMap(host, info.event, state);
    for (const cmd of info.commands) {
      if (cmd.type !== 'world' || cmd.command.kind !== 'enemy-location' || cmd.command.scope === 'visit') continue;
      if ((ctx.lastEnemyWriteIndex.get(cmd.command.enemyId) ?? -1) > info.index) continue;
      const resolved = persistentWorldCommand(cmd.command, evMap);
      if (!resolved || resolved.kind !== 'enemy-location') continue;
      projectedEnemy.set(resolved.enemyId, { map: resolved.location?.map ?? null, cmd: { type: 'world', command: resolved } });
    }
  }
  for (const [enemyId, entry] of projectedEnemy) {
    if (!entry.cmd) continue;
    if (entry.map === null) {
      if (existingEnemyMap.get(enemyId)) state.world.push(entry.cmd);
    } else if (activeMaps.has(entry.map) && existingEnemyMap.get(enemyId) !== entry.map) {
      state.world.push(entry.cmd);
    }
  }
}

function closeExpiredBarrierQuests(ctx: VisibilityContext): number {
  const { host, state } = ctx;
  let fallbackPlacerEra = -1;
  if (ctx.targetAcceptIndex < 0 && ctx.maxCompletedIndex <= 0) {
    for (const charId of ctx.placementCharIds) {
      const placements = host.campaign.placements.filter(p => p.characterId === charId);
      if (!placements.length || placements.some(p => isUnconditionalCondition(p.condition))) continue;
      for (const p of placements) {
        for (const ref of eventRefs(p.condition)) {
          if (ref.status !== 'completed') continue;
          const info = host.index.events.get(ref.event);
          if (info && !info.event.repeat && !eventTouchesQuest(info, host.questId) && info.index > fallbackPlacerEra) {
            fallbackPlacerEra = info.index;
          }
        }
        const neededFlags = requiredTrueFlags(p.condition);
        if (!neededFlags?.length) continue;
        for (const flag of neededFlags) {
          const earliest = host.index.eventOrder.find(info =>
            !info.event.repeat && !eventTouchesQuest(info, host.questId) && eventSetsFlag(info, flag));
          if (earliest && earliest.index > fallbackPlacerEra) fallbackPlacerEra = earliest.index;
        }
      }
    }
  }
  const roadblockCutoff = Math.max(ctx.passageCutoff, ctx.maxTargetMapEra, fallbackPlacerEra);
  if (roadblockCutoff > 0) {
    const targetPositiveRefs = new Set([
      ...positiveQuestRefs(host.target.availableWhen).map(r => r.quest),
      ...positiveQuestRefs(host.targetAccept?.kind === 'event' ? host.targetAccept.event?.condition : undefined).map(r => r.quest),
    ]);
    const blockedByTargetPlacement = (qid: string): boolean => {
      const nextStatus = new Map(state.status);
      nextStatus.set(qid, 'completed');
      const nextDelivered = new Set(state.delivered);
      nextDelivered.add(qid);
      const nextState: HistoryState = { ...state, status: nextStatus, delivered: nextDelivered };
      for (const p of host.campaign.placements) {
        if (!p.condition || !p.characterId || !ctx.placementCharIds.has(p.characterId)) continue;
        if (ctx.targetMaps.size > 0 && !ctx.targetMaps.has(p.map)) continue;
        if (conditionHolds(p.condition, state) && !conditionHolds(p.condition, nextState)) return true;
      }
      return false;
    };
    for (const [qid, status] of state.status) {
      if (status !== 'active' || qid === host.questId || targetPositiveRefs.has(qid) || blockedByTargetPlacement(qid)) continue;
      const rq = host.index.quests.get(qid);
      if (!rq || rq.journal !== false || rq.goals.length > 0 || rq.completion !== 'story') continue;
      const comp = host.primaryCompleterFor(qid);
      const compIdx = comp?.kind === 'event' && comp.event ? (host.index.events.get(comp.event.id)?.index ?? Infinity) : Infinity;
      if (compIdx < roadblockCutoff) {
        state.status.set(qid, 'completed');
        state.delivered.add(qid);
      }
    }
  }
  return fallbackPlacerEra;
}

function projectEnemyAvailabilitySwitches(ctx: VisibilityContext, fallbackPlacerEra: number): void {
  const { host, state } = ctx;
  const isPureEnemyAvailEvent = (info: EventInfo): boolean =>
    info.commands.length > 0 && info.commands.every(cmd => cmd.type === 'world' && cmd.command.kind === 'enemy-availability');
  const isStartChainSwitch = (info: EventInfo): boolean =>
    isPureEnemyAvailEvent(info)
    || (info.commands.length === 0
      && (host.campaign.scripts[info.event.script]?.nodes ?? []).every(node => node.commands.length === 0 && node.presentation.length === 0));
  const logicalEventIdx = (info: EventInfo): number => {
    if (info.event.source === 'choice') {
      const key = info.event.key ?? choiceRefs(info.event.condition)[0]?.choice;
      const writer = key ? host.index.choiceWriters.get(key)?.find(w => !host.index.events.get(w.eventId)?.event.repeat) : undefined;
      const writerIdx = writer ? host.index.events.get(writer.eventId)?.index : undefined;
      if (writerIdx !== undefined && writerIdx < info.index) return writerIdx;
    }
    return info.index;
  };
  const startChainIdx = new Map<string, number>();
  const startManagedMaps = new Set<string>();
  for (const startEv of host.index.startEvents) {
    const info = host.index.events.get(startEv.id);
    if (!info) continue;
    if (state.completedEvents.has(startEv.id)) startChainIdx.set(startEv.id, info.index);
    for (const cmd of info.commands) if (cmd.type === 'world' && cmd.command.kind === 'enemy-availability') startManagedMaps.add(cmd.command.map);
  }
  const lastAvailWriteIdx = new Map<string, number>();
  for (const evId of state.completedEvents) {
    const info = host.index.events.get(evId);
    if (!info) continue;
    const writeIdx = logicalEventIdx(info);
    for (const cmd of info.commands) {
      if (cmd.type === 'world' && cmd.command.kind === 'enemy-availability') {
        const k = `${cmd.command.map}\0${cmd.command.enemyId}`;
        lastAvailWriteIdx.set(k, Math.max(lastAvailWriteIdx.get(k) ?? -1, writeIdx));
      }
    }
  }
  for (let changed = true; changed;) {
    changed = false;
    for (const info of host.index.eventOrder) {
      if (info.event.source !== 'event' || info.event.repeat || info.hasQuestCommands || state.completedEvents.has(info.event.id)) continue;
      if (!isStartChainSwitch(info) || host.conditionConflicts(info.event.condition) || eventTouchesQuest(info, host.questId)) continue;
      if (positiveQuestRefs(info.event.condition).length > 0) continue;
      const evRefs = eventRefs(info.event.condition);
      if (!evRefs.length || !evRefs.every(ref => ref.status === 'completed' && startChainIdx.has(ref.event) && state.completedEvents.has(ref.event))) continue;
      if (!conditionHolds(info.event.condition, state)) continue;
      const logicalIdx = Math.max(...evRefs.map(ref => startChainIdx.get(ref.event)!));
      for (const cmd of info.commands) {
        if (cmd.type !== 'world' || cmd.command.kind !== 'enemy-availability') continue;
        const k = `${cmd.command.map}\0${cmd.command.enemyId}`;
        if ((lastAvailWriteIdx.get(k) ?? -1) > logicalIdx) continue;
        state.world.push(cmd);
        lastAvailWriteIdx.set(k, logicalIdx);
      }
      state.completedEvents.add(info.event.id);
      startChainIdx.set(info.event.id, logicalIdx);
      changed = true;
    }
  }
  const maxLogicalCompletedIdx = Math.max(-1, ...[...state.completedEvents].map(evId => {
    if (startChainIdx.has(evId)) return startChainIdx.get(evId)!;
    const info = host.index.events.get(evId);
    return info ? logicalEventIdx(info) : -1;
  }));
  const stageEarliestEra = (place: StoryEvent['place']): number => {
    const maps = placeMapsOf(place);
    if (!maps.length) return -1;
    let earliest = Infinity;
    for (const map of maps) {
      const idx = host.index.earliestMainMapIndex.get(map);
      if (idx !== undefined && idx < earliest) earliest = idx;
    }
    return Number.isFinite(earliest) ? earliest : -1;
  };
  const minPlaceEra = Math.max(
    stageEarliestEra(host.target.places?.available),
    stageEarliestEra(host.target.places?.active),
    stageEarliestEra(host.target.places?.ready),
  );
  const targetAcceptLogicalIdx = ctx.targetAcceptId ? logicalEventIdx(host.index.events.get(ctx.targetAcceptId)!) : -1;
  const availEraCutoff = targetAcceptLogicalIdx >= 0
    ? (host.mode === 'available' ? targetAcceptLogicalIdx : Math.max(targetAcceptLogicalIdx, maxLogicalCompletedIdx))
    : Math.max(maxLogicalCompletedIdx, ctx.sideChapterCutoff, fallbackPlacerEra, minPlaceEra);
  if (startManagedMaps.size > 0 && availEraCutoff > 0) {
    for (const info of host.index.eventOrder) {
      if (info.event.repeat || state.completedEvents.has(info.event.id)) continue;
      if (info.event.id === ctx.targetAcceptId || host.conditionConflicts(info.event.condition) || eventTouchesQuest(info, host.questId) || host.eventPresupposesTargetCompletion(info.event)) continue;
      if (info.index >= availEraCutoff) continue;
      const touchesMainStory = info.commands.some(cmd =>
        cmd.type === 'quest' && 'quest' in cmd.command && (host.index.corridorQuestIds.has(cmd.command.quest) || host.index.quests.get(cmd.command.quest)?.journal === false));
      if (!touchesMainStory) continue;
      for (const cmd of info.commands) {
        if (cmd.type !== 'world' || cmd.command.kind !== 'enemy-availability' || !startManagedMaps.has(cmd.command.map)) continue;
        const k = `${cmd.command.map}\0${cmd.command.enemyId}`;
        if ((lastAvailWriteIdx.get(k) ?? -1) > info.index) continue;
        state.world.push(cmd);
        lastAvailWriteIdx.set(k, info.index);
      }
    }
  }
  for (const info of host.index.eventOrder) {
    if (info.event.source !== 'quest' || info.event.repeat || state.completedEvents.has(info.event.id)) continue;
    if (info.event.id === ctx.targetAcceptId || host.conditionConflicts(info.event.condition)) continue;
    const qRefs = positiveQuestRefs(info.event.condition);
    if (!qRefs.length) continue;
    const allCompletedAncestors = !eventTouchesQuest(info, host.questId) && qRefs.every(
      ref => (ref.status === 'active' || ref.status === 'accepted') && state.delivered.has(ref.quest),
    );
    const activeTargetSwitch = host.mode !== 'available' && !info.hasQuestCommands && isPureEnemyAvailEvent(info) && conditionHolds(info.event.condition, state);
    if ((!allCompletedAncestors || !eventRefsSatisfied(ctx, info)) && !activeTargetSwitch) continue;
    let hasAvail = false;
    for (const cmd of info.commands) {
      if (cmd.type !== 'world' || cmd.command.kind !== 'enemy-availability') continue;
      hasAvail = true;
      const k = `${cmd.command.map}\0${cmd.command.enemyId}`;
      if ((lastAvailWriteIdx.get(k) ?? -1) > info.index) continue;
      state.world.push(cmd);
      lastAvailWriteIdx.set(k, info.index);
    }
    if (hasAvail) state.completedEvents.add(info.event.id);
  }
}

export function ensureVisibilityAndPassageEvents(host: QuestJumpVisibilityHost, state: HistoryState): void {
  const ctx = buildVisibilityContext(host, state);
  restoreHiddenTargetNpcs(ctx);
  backfillRequiredActorPlacements(ctx);
  projectChapterPassageObstacles(ctx);
  projectStoryEnemyLocations(ctx);
  const fallbackPlacerEra = closeExpiredBarrierQuests(ctx);
  projectEnemyAvailabilitySwitches(ctx, fallbackPlacerEra);
}
