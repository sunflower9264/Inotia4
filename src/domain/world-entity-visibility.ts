import type { Campaign } from './campaign.ts';
import type { ActorDefinition, EntityPlacement, WorldMap } from './content.ts';
import { authoredPlacements, baseMapEntities, resolveMapActors } from './map-placement.ts';
import type { ActorVisibilityTarget } from './session-world-rules.ts';

export interface WorldEntityVisibilityPort {
  isActorVisible(map: string, entity: ActorVisibilityTarget): boolean;
  visible(entity: Pick<EntityPlacement, 'id' | 'condition'>): boolean;
  isOneTimeChest(map: string, entityId: string): boolean;
  readonly chests: {
    isOpened(map: string, entity: string, oneTime?: boolean): boolean;
  };
  readonly legendaryWeapons: {
    isPulled(mapId: string, entityId: string): boolean;
  };
}

export interface WorldEntityVisibilityInput {
  mapId?: string;
  entity: Pick<EntityPlacement, 'id' | 'actor' | 'characterId' | 'authority' | 'condition'>;
  actor?: Pick<ActorDefinition, 'chest' | 'service'>;
  isFadingOut?: boolean;
}

/** 正式世界实体可见性的唯一判定入口：综合地图缺席/实体规则、条件可见性、宝箱开启与古剑拔取。 */
export function isWorldEntityVisible(
  session: WorldEntityVisibilityPort,
  input: WorldEntityVisibilityInput,
): boolean {
  const { mapId, entity, actor, isFadingOut = false } = input;
  if (mapId !== undefined && !session.isActorVisible(mapId, entity)) return false;
  if (!session.visible(entity)) return false;
  if (
    mapId !== undefined &&
    actor?.chest &&
    !isFadingOut &&
    session.chests.isOpened(mapId, entity.id, session.isOneTimeChest(mapId, entity.id))
  ) {
    return false;
  }
  if (
    mapId !== undefined &&
    actor?.service === 'legendary-sword' &&
    session.legendaryWeapons.isPulled(mapId, entity.id)
  ) {
    return false;
  }
  return true;
}

export type ProjectedMapEntity = EntityPlacement & { visible: boolean };

export interface ProjectVisibleMapEntitiesInput {
  readonly session: WorldEntityVisibilityPort & {
    visible(entity: EntityPlacement): boolean;
    isActorVisible(mapId: string, entity: EntityPlacement): boolean;
    readonly storyWorld: {
      projectEntities(
        mapId: string,
        base: readonly EntityPlacement[],
        authored: readonly EntityPlacement[],
      ): EntityPlacement[];
    };
  };
  readonly map: WorldMap;
  readonly campaign: Campaign;
  readonly actors: Readonly<Record<string, ActorDefinition>>;
  readonly authoredEntities?: readonly EntityPlacement[];
  readonly baseEntities?: readonly EntityPlacement[];
  readonly fadingEntityIds?: ReadonlySet<string>;
  readonly actorAppearance?: (actorId: string) => string;
}

/** 投影地图实体并标注正式可见性；调用方按 `visible` 过滤，快照捕获保留不可见记录。 */
export function projectVisibleMapEntities(input: ProjectVisibleMapEntitiesInput): ProjectedMapEntity[] {
  const { session, map, campaign, actors, fadingEntityIds, actorAppearance } = input;
  const active = (entity: EntityPlacement) => session.visible(entity);
  const authored = input.authoredEntities ?? authoredPlacements(map, campaign);
  const definitions = input.authoredEntities ?? campaign.placements;
  const base = input.baseEntities
    ? resolveMapActors({ base: input.baseEntities, map, campaign, active })
    : [...baseMapEntities(map, campaign, active), ...authored];
  return session.storyWorld.projectEntities(map.id, base, definitions).map(entity => {
    const appearanceId = actorAppearance ? actorAppearance(entity.actor) : entity.actor;
    return {
      ...entity,
      visible: isWorldEntityVisible(session, {
        mapId: map.id,
        entity,
        actor: actors[appearanceId],
        isFadingOut: fadingEntityIds?.has(entity.id) ?? false,
      }),
    };
  });
}
