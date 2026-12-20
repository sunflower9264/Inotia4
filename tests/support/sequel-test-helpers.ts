import assert from 'node:assert/strict';
import type { MapExit } from '../../src/domain/content.ts';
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

export async function withRuntime<T>(
  fn: (h: Harness) => Promise<T> | T,
  options?: QuestHarnessOptions,
): Promise<T> {
  const h = createStoryTestRuntime(sequelContent, options);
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

export function setFlags(h: Harness, flags: readonly string[]): void {
  if (flags.length === 0) return;
  h.session.applyStoryCommands(flags.map(flag => ({ type: 'flag', flag, value: true })));
}

export function forceAcceptQuest(h: Harness, questId: string): void {
  h.session.questBook.forceAvailable(questId, true);
  assert.equal(h.session.accept(questId), true, `应成功接取 ${questId}`);
  h.session.questBook.forceAvailable(questId, false);
}

export function markEventsCompleted(h: Harness, eventIds: readonly string[]): void {
  const merged = [...new Set([...h.session.runtimeState.completedEvents, ...eventIds])];
  const next = { ...h.session.runtimeState, completedEvents: merged };
  h.session.adoptRuntime(next);
  h.director.runtime.restore(next);
  h.session.refresh();
}

export function forceCompleteQuestQuietly(h: Harness, questId: string): void {
  h.director.holdTriggers();
  forceAcceptQuest(h, questId);
  h.session.applyStoryCommands([{ type: 'quest', command: { type: 'script-complete', quest: questId } }]);
  h.director.releaseTriggers();
  assert.equal(h.session.status(questId), 'completed', `${questId} 应进入 completed`);
}

export async function completeQuest453(h: Harness): Promise<void> {
  h.director.holdTriggers();
  forceAcceptQuest(h, 'quest-453');
  const state453 = h.session.questBook.state('quest-453');
  assert.ok(state453, 'quest-453 接取后应存在任务状态');
  h.session.questBook.forceProgress('quest-453', { ...state453, status: 'ready' });
  h.director.releaseTriggers();

  assert.equal(h.session.complete('quest-453'), true, '应成功完成 quest-453');
  await h.settle();
  assert.ok(h.session.runtimeState.completedEvents.includes('event-548'), '完成 quest-453 应触发 event-548');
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
  const placement = sequelContent.campaign.placements.find(p => p.id === placementId);
  assert.ok(placement, `缺少续篇摆放：${placementId}`);
  if (options.moveToMap ?? true) {
    placeAt(h, placement.map, placement.x, placement.y);
  }
  const entity = findVisibleEntity(h, placement.map, placement.actor, placement.characterId ?? placement.id);
  await h.director.interact(entity, sequelContent.world.actors[entity.actor]!);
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
