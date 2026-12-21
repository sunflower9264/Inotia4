import type { ActorDefinition, EntityPlacement } from './content.ts';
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
