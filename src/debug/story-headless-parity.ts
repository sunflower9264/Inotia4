import type { BattleCatalog } from '../domain/battle.ts';
import type { Campaign, CampaignQuest } from '../domain/campaign.ts';
import type { ActorDefinition, EntityPlacement, WorldMap } from '../domain/content.ts';
import type { QuestEnemyWatch } from '../domain/quest-enemies.ts';
import type { Session } from '../domain/session.ts';
import type { StoryCondition } from '../domain/story-condition.ts';
import type { StoryEvent } from '../domain/story-graph.ts';
import type { StoryRuntime } from '../domain/story-runtime.ts';
import type { PerformanceAction, StoryPresentationPort, StoryStage, StoryStageSnapshot } from '../domain/story-performance.ts';
import { WorldEnemyRoster } from '../domain/world-enemies.ts';
import { positiveEventRefs, type HeadlessIndexes } from './story-headless-content.ts';

/** 遍历条件树；negated 记录当前节点是否处在 not 之下。 */
export function walkCondition(
  cond: StoryCondition | undefined,
  visit: (node: StoryCondition, negated: boolean) => void,
  negated = false,
): void {
  if (!cond) return;
  visit(cond, negated);
  if (cond.type === 'all' || cond.type === 'any') for (const child of cond.conditions) walkCondition(child, visit, negated);
  else if (cond.type === 'not') walkCondition(cond.condition, visit, !negated);
}

export function extractFlagExpectations(cond: StoryCondition | undefined): Map<string, boolean> {
  const result = new Map<string, boolean>();
  walkCondition(cond, (node, negated) => {
    if (node.type === 'flag' && !result.has(node.flag)) result.set(node.flag, (node.value ?? true) !== negated);
  });
  return result;
}

export function extractChoiceExpectations(cond: StoryCondition | undefined): Map<string, string> {
  const result = new Map<string, string>();
  walkCondition(cond, (node, negated) => {
    if (node.type === 'choice' && !negated && !result.has(node.choice)) result.set(node.choice, node.value);
  });
  return result;
}

export function extractQuestStatuses(cond: StoryCondition | undefined): Map<string, Set<string>> {
  const result = new Map<string, Set<string>>();
  walkCondition(cond, (node, negated) => {
    if (negated || node.type !== 'quest') return;
    const set = result.get(node.quest) ?? new Set<string>();
    set.add(node.status);
    result.set(node.quest, set);
  });
  return result;
}

/** 读取导演当前停在哪个选择节点；选择回调没有直接携带标识，和 E2E 口径一致从运行游标取。 */
export function currentChoiceId(runtime: StoryRuntime, campaign: Campaign): string | undefined {
  for (const run of runtime.snapshot().runs) {
    const script = campaign.scripts[run.cursor.script];
    const node = script?.nodes.find(candidate => candidate.id === run.cursor.node);
    if (node?.exit.type === 'choice') return node.exit.choice;
  }
  return undefined;
}

/** 忽略表现动作的舞台端口：只维护逻辑舞台坐标，供导演的基线位置判断使用。 */
export function createHeadlessPresentation(campaign: Campaign, session: Session): StoryPresentationPort {
  let stage: StoryStageSnapshot | undefined;
  const build = (declaration: StoryStage): StoryStageSnapshot => {
    const inherit = declaration.retainPlayerPosition && stage?.map === declaration.map ? stage : undefined;
    const x = inherit ? inherit.x : declaration.x;
    const y = inherit ? inherit.y : declaration.y;
    const facing = (inherit ? inherit.facing : declaration.facing) ?? 'south';
    const actors: StoryStageSnapshot['scene']['actors'] = [
      { id: 'player', ref: { source: 'party', memberId: 'player' }, actor: campaign.start.actor, x, y, facing, visible: declaration.playerVisible },
    ];
    const bindings: [string, string][] = [['player', 'player']];
    for (const member of declaration.cast) {
      if (member.id === 'player') continue;
      const ref = member.memberId
        ? { source: 'party' as const, memberId: member.memberId }
        : member.worldEntityId
          ? { source: 'world' as const, map: declaration.map, entityId: member.worldEntityId }
          : { source: 'story' as const, runId: 'scene', instanceId: member.id };
      actors.push({
        id: member.id,
        ref,
        actor: member.actor,
        authority: member.authority ?? 'story',
        x: member.x,
        y: member.y,
        facing: member.facing,
        visible: member.visible,
        ...(member.characterId !== undefined ? { characterId: member.characterId } : {}),
        ...(member.enemyId !== undefined ? { enemyId: member.enemyId } : {}),
        ...(member.unpositioned !== undefined ? { unpositioned: member.unpositioned } : {}),
      });
      bindings.push([member.id, member.id]);
    }
    return { ...declaration, map: declaration.map, x, y, facing, scene: { map: declaration.map, actors }, bindings };
  };
  const apply = (action: PerformanceAction): void => {
    if (action.type === 'stage') stage = build(action);
    else if (action.type === 'parallel') for (const child of action.actions) apply(child);
    else if (stage && (action.type === 'walk' || action.type === 'appear') && action.target === 'player') {
      const facing = action.type === 'appear' && action.facing ? action.facing : stage.facing;
      stage = { ...stage, x: action.x, y: action.y, facing, scene: { ...stage.scene, actors: stage.scene.actors.map(actor => actor.id === 'player' ? { ...actor, x: action.x, y: action.y, facing } : actor) } };
    } else if (stage && action.type === 'face' && action.target === 'player') {
      stage = { ...stage, facing: action.facing, scene: { ...stage.scene, actors: stage.scene.actors.map(actor => actor.id === 'player' ? { ...actor, facing: action.facing } : actor) } };
    }
  };
  return {
    begin(_signal, restored) {
      if (restored && 'scene' in restored) stage = structuredClone(restored);
      else if (restored) stage = build(restored);
      else {
        const location = session.storyWorld.currentLocation ?? { ...campaign.start, facing: 'south' as const };
        stage = build({ type: 'stage', ...location, playerVisible: true, cast: [] });
      }
    },
    async execute(action) { apply(action); },
    async finish() {},
    getStageState: () => stage ? structuredClone(stage) : undefined,
    getWorldChanges: () => [],
    committed() {},
    release() { stage = undefined; },
  };
}

// 无头推进与自然完成的一致性辅助：交付 NPC 摆放事件的挑选，以及残血捕捉目标的复现。
// 这些能力不属于导演本身，放在这里避免把驱动器撑成第二个任务系统。

/** 任务阶段对应的地点地图；没有地点时返回空。 */
export function questPlaceMaps(quest: CampaignQuest, stage: 'available' | 'active' | 'ready'): string[] {
  const place = stage === 'available' ? quest.places?.available : stage === 'active' ? quest.places?.active : quest.places?.ready;
  if (!place) return [];
  return place.type === 'fixed' ? [place.map] : place.type === 'alternatives' ? place.spots.map(spot => spot.map) : [];
}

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
  for (const placement of campaign.placements) {
    if (positiveEventRefs(placement.condition).has(event.id)) maps.add(placement.map);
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
  locateEnemy(enemyId: string, preferredMaps: readonly string[]): { mapId: string; key: string; x: number; y: number; roster: WorldEnemyRoster } | undefined;
  travelTo(mapId: string): void;
  settle(): Promise<void>;
  damageEnemy(enemyId: string, located: { mapId: string; key: string; x: number; y: number; roster: WorldEnemyRoster }): boolean;
  clearPlacementRemoval(entity: { id: string; map: string; actor: string; characterId?: string; x: number; y: number }): void;
  visibleEntities(mapId: string): EntityPlacement[];
  actor(actorId: string): ActorDefinition | undefined;
  interact(entity: EntityPlacement, actor: ActorDefinition): Promise<unknown>;
  settleEncounters(): Promise<void>;
}

export interface CaptureDamageHost {
  readonly session: Session;
  readonly roster: WorldEnemyRoster;
  readonly battle: BattleCatalog;
  readonly heroLevel: number;
  healthChanged(
    enemy: string,
    before: number,
    after: number,
    maximum: number,
    source: { id: string; map: string; x: number; y: number },
  ): boolean;
}

/** 用敌人真实最大生命值把捕捉目标打到 25%，先把血量写回会话，再通知导演走正式转换路径。 */
export function weakenCaptureTarget(
  host: CaptureDamageHost,
  enemyId: string,
  located: { key: string; mapId: string; x: number; y: number },
): boolean {
  const definition = host.battle.enemies.find(enemy => enemy.id === enemyId);
  if (!definition) throw new Error(`敌人定义缺失：${enemyId}`);
  const snapshot = host.roster.enemySnapshot(located.key, definition, host.heroLevel);
  if (!snapshot) throw new Error(`无法读取敌人 ${enemyId} 的血量`);
  const weakened = Math.max(1, Math.floor(snapshot.maxHealth * 0.25));
  host.session.setEnemyVitals(located.key, weakened, snapshot.mana);
  return host.healthChanged(enemyId, snapshot.maxHealth, weakened, snapshot.maxHealth, {
    id: located.key,
    map: located.mapId,
    x: located.x,
    y: located.y,
  });
}

/** 残血捕捉目标：先把真实敌人打到残血，再与剧情生成的捕获体交互。 */
export async function captureQuestTarget(
  host: CapturedTargetHost,
  questId: string,
  capture: CapturedTargetChange,
  preferredMaps: readonly string[],
  characterId?: string,
): Promise<void> {
  const located = host.locateEnemy(capture.enemyId, preferredMaps);
  if (!located) throw new Error(`任务 ${questId} 的捕捉目标 ${capture.enemyId} 不在当前可达地图`);
  host.travelTo(located.mapId);
  await host.settle();
  // 敌人重新生成后，上一次交互留下的永久移除墓碑会挡住同坐标的捕获体。
  host.clearPlacementRemoval({
    id: `quest-target:${located.key}`,
    map: located.mapId,
    actor: capture.actor,
    ...(characterId ? { characterId } : {}),
    x: located.x,
    y: located.y,
  });
  if (!host.damageEnemy(capture.enemyId, located)) throw new Error(`任务 ${questId} 残血捕捉未生效：${capture.enemyId}`);
  await host.settle();
  const visible = host.visibleEntities(located.mapId);
  const entity = visible.find(candidate => candidate.id === `quest-target:${located.key}`);
  if (!entity) {
    const targets = visible.filter(candidate => candidate.id.startsWith('quest-target:')).map(candidate => candidate.id);
    throw new Error(`任务 ${questId} 未生成捕获目标实体：${capture.enemyId}（地图 ${located.mapId}，生成点 ${located.key}，现有捕获体 ${targets.join('、') || '无'}）`);
  }
  const actor = host.actor(entity.actor);
  if (!actor) throw new Error(`角色定义缺失：${entity.actor}`);
  host.travelTo(located.mapId);
  await host.settle();
  await host.interact(entity, actor);
  await host.settle();
  await host.settleEncounters();
}
