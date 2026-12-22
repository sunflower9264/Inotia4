import { BODY_ADJACENT_GAP, nearInteractable, nearInteractive, SHOP_COUNTER_GAP } from './chests.ts';
import type { ActorDefinition, EntityPlacement } from './content.ts';
import type { Session } from './session.ts';

type InteractionService = NonNullable<ActorDefinition['service']>;

export type InteractionAction =
  | { kind: 'chest' }
  | { kind: 'spring' }
  | { kind: 'crafting' }
  | { kind: 'soul-healer' }
  | { kind: 'legendary-sword' }
  | { kind: 'innkeeper' }
  | { kind: 'shop' }
  | { kind: 'story' };

export interface InteractionTarget {
  chest: boolean;
  spring: boolean;
  service?: InteractionService;
  objective: boolean;
  questSlot: boolean;
  shop: boolean;
}

export function resolveInteraction(target: InteractionTarget): InteractionAction {
  if (target.chest) return { kind: 'chest' };
  if (target.spring) return { kind: 'spring' };
  if (target.service && target.questSlot) return { kind: 'story' };
  if (target.service === 'fusion-machine') return { kind: 'crafting' };
  if (target.service === 'soul-healer') return { kind: 'soul-healer' };
  if (target.service === 'legendary-sword') return { kind: 'legendary-sword' };
  if (target.service === 'innkeeper') return { kind: 'innkeeper' };
  if (target.shop && !target.objective && !target.questSlot) return { kind: 'shop' };
  return { kind: 'story' };
}

export interface ResolveWorldEntityInteractionOptions {
  readonly mapId?: string;
  readonly hasShop: boolean;
  readonly canInteractObjective?: boolean;
}

/** 正式世界与测试驱动共用的交互真值表：统一按实体、角色与地图判定任务槽、目标与近身事件。 */
export function resolveWorldEntityInteraction(
  session: Pick<Session, 'canInteract' | 'npcQuestSlot' | 'status' | 'hasNearEvent'>,
  entity: EntityPlacement,
  actor: ActorDefinition,
  options: ResolveWorldEntityInteractionOptions,
): InteractionAction {
  const { mapId, hasShop } = options;
  const chest = !!actor.chest;
  const spring = !!entity.spring;
  const service = actor.service;
  const shop = !chest && !spring && !service && hasShop;
  const objective = options.canInteractObjective
    ?? session.canInteract(entity.objective ?? entity.actor, entity.id, entity.characterId);
  const slot = session.npcQuestSlot(entity.actor, entity.characterId, entity.id, mapId);
  const takesQuestSlot =
    objective ||
    (!!slot && (session.status(slot.id) === 'available' || session.status(slot.id) === 'ready')) ||
    session.hasNearEvent(entity, mapId);
  const questSlot = !chest && !spring && (!!service || (shop && !objective)) && takesQuestSlot;
  return resolveInteraction({
    chest,
    spring,
    service,
    objective,
    questSlot,
    shop,
  });
}

export type InteractionSessionReader = Pick<Session, 'npcQuestSlot' | 'canInteract' | 'status' | 'markerActor'> & {
  hasNearEvent?(entity: Pick<EntityPlacement, 'id' | 'actor' | 'characterId'>, mapId?: string): boolean;
};

export interface InteractionSceneCandidate {
  entity: Pick<EntityPlacement, 'id' | 'actor' | 'characterId' | 'spring' | 'hint' | 'objective' | 'flip'>;
  actor: Pick<ActorDefinition, 'service' | 'chest' | 'description' | 'collision'>;
  container: { x: number; y: number; visible: boolean };
}

export function withinInteractionRange(
  from: { x: number; y: number },
  target: { x: number; y: number },
  actor: Pick<ActorDefinition, 'chest' | 'service' | 'collision'>,
  flip = false,
  hasShop = false,
): boolean {
  const sword = actor.service === 'legendary-sword';
  if (actor.chest || sword) return nearInteractable(from, target);
  const gap = hasShop || actor.service === 'innkeeper' ? SHOP_COUNTER_GAP : BODY_ADJACENT_GAP;
  return nearInteractive(from, target, actor.collision, flip, gap);
}

/**
 * 交互候选优先级档位（距离相同时比较）：
 * 0 = 当前交互会推进任务目标或交付已就绪任务；
 * 1 = 可接取、可交付，或该 NPC 是当前未完成的 talk/interact 目标；
 * 2 = 商店、服务、宝箱、泉水、描述或提示等普通可交互对象；
 * null = 当前不可选中交互。
 */
export function interactionCandidateRank(
  entity: Pick<EntityPlacement, 'id' | 'actor' | 'characterId' | 'spring' | 'hint' | 'objective'>,
  actor: Pick<ActorDefinition, 'service' | 'chest' | 'description'>,
  session: InteractionSessionReader,
  hasShop = false,
  mapId?: string,
): 0 | 1 | 2 | null {
  const slot = session.npcQuestSlot(entity.actor, entity.characterId, entity.id, mapId);
  if (session.canInteract(entity.objective ?? entity.actor, entity.id, entity.characterId) || (slot && session.status(slot.id) === 'ready')) {
    return 0;
  }
  if (session.markerActor(entity.actor, entity.characterId, entity.id, mapId) || session.hasNearEvent?.(entity, mapId)) return 1;
  if (actor.service || actor.chest || entity.spring || actor.description || entity.hint || entity.objective || hasShop) {
    return 2;
  }
  return null;
}

export function pickNearestInteractionTarget<C extends InteractionSceneCandidate>(
  from: { x: number; y: number },
  candidates: Iterable<C>,
  session: InteractionSessionReader,
  options?: {
    hasShop?: (actorId: string) => boolean;
    isUnavailable?: (candidate: C) => boolean;
    mapId?: string;
  },
): C | null {
  let nearest: C | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  let bestRank = 3;
  for (const candidate of candidates) {
    if (!candidate.container.visible) continue;
    if (options?.isUnavailable?.(candidate)) continue;
    const hasShop = options?.hasShop?.(candidate.entity.actor) ?? false;
    if (!withinInteractionRange(from, candidate.container, candidate.actor, !!candidate.entity.flip, hasShop)) continue;
    const rank = interactionCandidateRank(candidate.entity, candidate.actor, session, hasShop, options?.mapId);
    if (rank === null) continue;
    const d = Math.abs(candidate.container.x - from.x) + Math.abs(candidate.container.y - from.y);
    if (d < bestDistance || (d === bestDistance && rank < bestRank)) {
      bestDistance = d;
      nearest = candidate;
      bestRank = rank;
    }
  }
  return nearest;
}
