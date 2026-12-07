import type { Campaign, CampaignQuest } from '../domain/campaign.ts';
import type { ActorDefinition, EntityPlacement, WorldMap } from '../domain/content.ts';
import type { QuestEnemyWatch } from '../domain/quest-enemies.ts';
import type { Session } from '../domain/session.ts';
import type { StoryCondition } from '../domain/story-condition.ts';
import type { StoryEvent } from '../domain/story-graph.ts';
import { WorldEnemyRoster } from '../domain/world-enemies.ts';
import type { HeadlessIndexes } from './story-headless-content.ts';

/**
 * 无头推进与自然完成的一致性辅助：交付 NPC 摆放事件的挑选，以及残血捕捉目标的复现。
 * 这些能力不属于导演本身，放在这里避免把驱动器撑成第二个任务系统。
 */

/** 该事件会摆放/移动角色的地图，用于优先选一个落在任务交付现场的摆放事件。 */
export function placementMapsOfEvent(campaign: Campaign, event: StoryEvent): string[] {
  const maps = new Set<string>();
  if (event.map) maps.add(event.map);
  if (event.place?.type === 'fixed') maps.add(event.place.map);
  else if (event.place?.type === 'alternatives') for (const spot of event.place.spots) maps.add(spot.map);
  for (const node of campaign.scripts[event.script]?.nodes ?? []) {
    for (const command of node.commands) {
      if (command.type === 'travel') maps.add(command.destination.map);
      else if (command.type === 'world' && command.command.kind === 'travel') maps.add(command.command.destination.map);
      else if (command.type === 'world' && command.command.kind === 'place') maps.add(command.command.entity.map);
    }
  }
  return [...maps];
}

/** 选一个正式摆放事件：优先落在任务现场，其次满足条件的第一个未完成事件。 */
export function selectPlacementEvent(input: {
  indexes: HeadlessIndexes;
  campaign: Campaign;
  characterId: string;
  preferredMaps: readonly string[];
  visited: ReadonlySet<string>;
  isCompleted: (eventId: string) => boolean;
  evaluate: (condition: StoryCondition) => boolean;
}): StoryEvent | undefined {
  const { indexes, campaign, characterId, preferredMaps, visited, isCompleted, evaluate } = input;
  const placers = (indexes.eventsPlacingCharacter.get(characterId) ?? []).filter(event =>
    !visited.has(event.id) && (event.repeat || !isCompleted(event.id)));
  if (!placers.length) return undefined;
  const onSite = placers.filter(event => placementMapsOfEvent(campaign, event).some(map => preferredMaps.includes(map)));
  return onSite.find(event => !event.condition || evaluate(event.condition))
    ?? onSite[0]
    ?? placers.find(event => !event.condition || evaluate(event.condition))
    ?? placers[0]!;
}

export function questDefeatProgress(quest: CampaignQuest | undefined, progress: { goals: Record<string, number> } | undefined, enemyId: string): number {
  if (!quest || !progress) return 0;
  let total = 0;
  for (const goal of quest.goals) {
    if (goal.kind === 'defeat' && goal.target === enemyId) total += progress.goals[goal.id] ?? 0;
  }
  return total;
}

/** 无头驱动器用的正式敌人名册（含剧情刷怪开关与地图摆放）。 */
export function makeWorldRoster(session: Session, map: WorldMap, campaign: Campaign, questEnemies: QuestEnemyWatch): WorldEnemyRoster {
  return new WorldEnemyRoster(session, map, (campaign.enemyPlacements ?? []).filter(placement => placement.map === map.id), questEnemies);
}

export interface CapturedTargetChange {
  goal: string;
  enemyId: string;
  actor: string;
}

export interface CapturedTargetHost {
  locateEnemy(enemyId: string, preferredMaps: readonly string[]): { mapId: string; key: string; x: number; y: number } | undefined;
  travelTo(mapId: string): void;
  settle(): Promise<void>;
  damageEnemy(enemyId: string, located: { mapId: string; key: string; x: number; y: number }): boolean;
  visibleEntities(mapId: string): EntityPlacement[];
  actor(actorId: string): ActorDefinition | undefined;
  interact(entity: EntityPlacement, actor: ActorDefinition): Promise<unknown>;
  settleEncounters(): Promise<void>;
}

/** 残血捕捉目标：先把真实敌人打到残血，再与剧情生成的捕获体交互。 */
export async function captureQuestTarget(
  host: CapturedTargetHost,
  questId: string,
  capture: CapturedTargetChange,
  preferredMaps: readonly string[],
): Promise<void> {
  const located = host.locateEnemy(capture.enemyId, preferredMaps);
  if (!located) throw new Error(`任务 ${questId} 的捕捉目标 ${capture.enemyId} 不在当前可达地图`);
  host.travelTo(located.mapId);
  await host.settle();
  if (!host.damageEnemy(capture.enemyId, located)) throw new Error(`任务 ${questId} 残血捕捉未生效：${capture.enemyId}`);
  await host.settle();
  const entity = host.visibleEntities(located.mapId).find(candidate => candidate.id === `quest-target:${located.key}`);
  if (!entity) throw new Error(`任务 ${questId} 未生成捕获目标实体：${capture.enemyId}`);
  const actor = host.actor(entity.actor);
  if (!actor) throw new Error(`角色定义缺失：${entity.actor}`);
  host.travelTo(located.mapId);
  await host.settle();
  await host.interact(entity, actor);
  await host.settle();
  await host.settleEncounters();
}
