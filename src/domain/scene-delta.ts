import { actorWorldPlacement, type SceneActorState, type SceneSnapshot } from './scene-snapshot.ts';
import { actorRefKey, type ActorRef } from './actor-ref.ts';
import type { StoryEntityState } from './story-world.ts';

interface SceneActorDelta {
  ref: ActorRef;
  kind: 'appear' | 'update' | 'remove';
  before?: SceneActorState;
  after?: SceneActorState;
}

interface SceneDelta {
  changes: SceneActorDelta[];
}

function changed(before: SceneActorState, after: SceneActorState): boolean {
  const beforePlacement = actorWorldPlacement(before), afterPlacement = actorWorldPlacement(after);
  return before.actor !== after.actor || before.x !== after.x || before.y !== after.y || before.facing !== after.facing
    || before.visible !== after.visible || !!before.removed !== !!after.removed
    || !!before.stageHidden !== !!after.stageHidden || !!before.unpositioned !== !!after.unpositioned
    || beforePlacement?.map !== afterPlacement?.map || beforePlacement?.entityId !== afterPlacement?.entityId
    || before.characterId !== after.characterId || before.authority !== after.authority;
}

/**
 * 按 ActorRef 比较同一张地图的舞台状态，产生类型化差量。
 * 这是新提交层的纯函数基础，不修改任何快照。
 */
export function diffSceneActors(before: SceneSnapshot | undefined, after: SceneSnapshot): SceneDelta {
  const previous = new Map<string, SceneActorState>();
  for (const actor of before?.actors ?? []) {
    const key = actorRefKey(actor.ref);
    if (previous.has(key)) throw new Error(`场景差量基线演员实例重复：${key}`);
    previous.set(key, actor);
  }
  const changes: SceneActorDelta[] = [];
  const current = new Set<string>();
  for (const actor of after.actors) {
    const key = actorRefKey(actor.ref);
    if (current.has(key)) throw new Error(`场景差量演员实例重复：${key}`);
    current.add(key);
    const old = previous.get(key);
    if (!old) changes.push({ ref: actor.ref, kind: 'appear', after: actor });
    else if (changed(old, actor)) changes.push({ ref: actor.ref, kind: 'update', before: old, after: actor });
  }
  for (const [key, actor] of previous) if (!current.has(key)) changes.push({ ref: actor.ref, kind: 'remove', before: actor });
  return { changes };
}

/** 汇总所有舞台场景相对上次提交基线的世界实体变更（演出器与无头测试共用）。 */
export function collectStoryWorldChanges(
  scenes: ReadonlyMap<string, SceneSnapshot>,
  committedScenes: ReadonlyMap<string, SceneSnapshot>,
): StoryEntityState[] {
  const changes: StoryEntityState[] = [];
  for (const [map, scene] of scenes) {
    const before = committedScenes.get(map);
    for (const change of diffSceneActors(before, scene).changes) {
      if (change.kind === 'remove' || !change.after) continue;
      const actor = change.after;
      const placement = actorWorldPlacement(actor);
      if (!placement || actor.unpositioned || actor.stageHidden || actor.removed) continue;
      const beforePlacement = change.before ? actorWorldPlacement(change.before) : undefined;
      if (change.before && beforePlacement?.map === placement.map && beforePlacement.entityId === placement.entityId
        && change.before.characterId === actor.characterId && change.before.authority === actor.authority
        && change.before.actor === actor.actor && change.before.x === actor.x && change.before.y === actor.y
        && change.before.facing === actor.facing && change.before.visible === actor.visible) continue;
      changes.push({
        id: placement.entityId,
        map: placement.map,
        actor: actor.actor,
        ...(actor.characterId ? { characterId: actor.characterId } : {}),
        ...(actor.authority ? { authority: actor.authority } : {}),
        x: actor.x,
        y: actor.y,
        facing: actor.facing,
        visible: actor.visible,
      });
    }
  }
  return changes;
}
