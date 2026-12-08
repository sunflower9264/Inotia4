import type { Campaign, EnemyAvailabilityRule, EntityVisibilityRule } from './campaign.ts';
import type { PlacementAuthority } from './content.ts';
import type { StoryCondition } from './story-condition.ts';
import type { StoryWorldState } from './story-world.ts';

export interface ActorVisibilityTarget {
  id?: string;
  actor: string;
  characterId?: string;
  authority?: PlacementAuthority;
}

/** 战役级声明式世界规则的 O(1) 静态索引（敌怪可用性、静态实体可见性、剧情一次性宝箱）。 */
export class SessionWorldRules {
  private readonly enemyRulesByKey: ReadonlyMap<string, readonly EnemyAvailabilityRule[]>;
  private readonly entityRulesByCharacter: ReadonlyMap<string, readonly EntityVisibilityRule[]>;
  private readonly entityRulesByActor: ReadonlyMap<string, readonly EntityVisibilityRule[]>;
  private readonly storyPlacementIds: ReadonlySet<string>;

  constructor(campaign: Campaign) {
    const enemyRules = new Map<string, EnemyAvailabilityRule[]>();
    for (const rule of campaign.enemyRules ?? []) {
      const key = `${rule.map}\0${rule.enemyId}`;
      const list = enemyRules.get(key);
      if (list) list.push(rule);
      else enemyRules.set(key, [rule]);
    }
    const byCharacter = new Map<string, EntityVisibilityRule[]>();
    const byActor = new Map<string, EntityVisibilityRule[]>();
    for (const rule of campaign.entityRules ?? []) {
      const target = rule.characterId !== undefined ? byCharacter : byActor;
      const key = `${rule.map}\0${rule.characterId ?? rule.actor}`;
      const list = target.get(key);
      if (list) list.push(rule);
      else target.set(key, [rule]);
    }
    const storyPlacements = new Set<string>();
    for (const placement of campaign.placements) {
      if (placement.authority === 'story') storyPlacements.add(`${placement.map}\0${placement.id}`);
    }
    this.enemyRulesByKey = enemyRules;
    this.entityRulesByCharacter = byCharacter;
    this.entityRulesByActor = byActor;
    this.storyPlacementIds = storyPlacements;
  }

  isEnemyAvailable(
    storyWorld: StoryWorldState,
    map: string,
    enemyId: string,
    evaluate: (condition: StoryCondition) => boolean,
  ): boolean {
    if (!storyWorld.enemyAvailable(map, enemyId)) return false;
    const rules = this.enemyRulesByKey.get(`${map}\0${enemyId}`);
    if (!rules) return true;
    for (const rule of rules) if (!evaluate(rule.condition)) return false;
    return true;
  }

  isActorVisible(
    storyWorld: StoryWorldState,
    map: string,
    entity: ActorVisibilityTarget,
    evaluate: (condition: StoryCondition) => boolean,
  ): boolean {
    if (entity.id && storyWorld.isEncounterBarrier(entity.id, map)) return true;
    if (!storyWorld.actorVisible(map, entity.actor, entity.characterId)) return false;
    if (entity.authority !== undefined && entity.authority !== 'static') return true;
    const charRules = entity.characterId !== undefined
      ? this.entityRulesByCharacter.get(`${map}\0${entity.characterId}`)
      : undefined;
    if (charRules) {
      for (const rule of charRules) if (!evaluate(rule.condition)) return false;
    }
    const actorRules = this.entityRulesByActor.get(`${map}\0${entity.actor}`);
    if (actorRules) {
      for (const rule of actorRules) if (!evaluate(rule.condition)) return false;
    }
    return true;
  }

  isOneTimeChest(storyWorld: StoryWorldState, map: string, entityId: string): boolean {
    return storyWorld.isPlaced(entityId, map) || this.storyPlacementIds.has(`${map}\0${entityId}`);
  }
}
