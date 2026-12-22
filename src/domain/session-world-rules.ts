import type { Campaign, CampaignPlacement, EnemyAvailabilityRule, EntityVisibilityRule } from './campaign.ts';
import type { PlacementAuthority } from './content.ts';
import type { CompanionCatalog } from './party.ts';
import type { StoryCastMember } from './story-performance.ts';
import { flattenStoryActions } from './story-script.ts';
import type { StoryCondition } from './story-condition.ts';
import type { StoryWorldState } from './story-world.ts';

export interface ActorVisibilityTarget {
  id?: string;
  actor: string;
  characterId?: string;
  authority?: PlacementAuthority;
}

/** 战役级声明式世界规则的 O(1) 静态索引（敌怪可用性、静态实体可见性、在队伙伴替身隐藏、剧情一次性宝箱）。 */
export class SessionWorldRules {
  private readonly enemyRulesByKey: ReadonlyMap<string, readonly EnemyAvailabilityRule[]>;
  private readonly entityRulesByCharacter: ReadonlyMap<string, readonly EntityVisibilityRule[]>;
  private readonly entityRulesByActor: ReadonlyMap<string, readonly EntityVisibilityRule[]>;
  private readonly companionMemberIdsByCharacter: ReadonlyMap<string, ReadonlySet<string>>;
  private readonly companionCharactersByActor: ReadonlyMap<string, ReadonlyMap<string, string | undefined>>;
  private readonly storyPlacementIds: ReadonlySet<string>;
  private readonly registeredPlacementsById: ReadonlyMap<string, readonly CampaignPlacement[]>;

  constructor(campaign: Campaign, companions?: CompanionCatalog) {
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
    const companionByCharacter = new Map<string, Set<string>>();
    const companionByActor = new Map<string, Map<string, string | undefined>>();
    const linkCharacterCompanion = (characterId: string, memberId: string): void => {
      const set = companionByCharacter.get(characterId);
      if (set) set.add(memberId);
      else companionByCharacter.set(characterId, new Set([memberId]));
    };
    const linkActorCompanion = (actor: string, memberId: string, characterId: string | undefined): void => {
      const members = companionByActor.get(actor) ?? new Map<string, string | undefined>();
      if (!companionByActor.has(actor)) companionByActor.set(actor, members);
      if (characterId !== undefined || !members.has(memberId)) members.set(memberId, characterId);
    };
    const recordCast = (cast: readonly StoryCastMember[]): void => {
      for (const member of cast) {
        if (!member.memberId) continue;
        if (member.characterId) linkCharacterCompanion(member.characterId, member.memberId);
        if (member.actor) linkActorCompanion(member.actor, member.memberId, member.characterId);
      }
    };
    for (const script of Object.values(campaign.scripts)) {
      for (const node of script.nodes) {
        if (node.stage) recordCast(node.stage.cast);
        for (const action of flattenStoryActions(node.presentation)) {
          if (action.type === 'stage') recordCast(action.cast);
        }
      }
    }
    for (const def of Object.values(companions?.definitions ?? {})) {
      if (def.source === 'story') linkActorCompanion(def.actor, `story-${def.id}`, undefined);
    }
    const storyPlacements = new Set<string>();
    const registeredById = new Map<string, CampaignPlacement[]>();
    for (const placement of campaign.placements) {
      if (placement.authority === 'story') storyPlacements.add(`${placement.map}\0${placement.id}`);
      if (placement.authority === 'registered' && placement.condition && placement.condition.type !== 'always') {
        const list = registeredById.get(placement.id);
        if (list) list.push(placement);
        else registeredById.set(placement.id, [placement]);
      }
    }
    this.enemyRulesByKey = enemyRules;
    this.entityRulesByCharacter = byCharacter;
    this.entityRulesByActor = byActor;
    this.companionMemberIdsByCharacter = companionByCharacter;
    this.companionCharactersByActor = companionByActor;
    this.storyPlacementIds = storyPlacements;
    this.registeredPlacementsById = registeredById;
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

  private isCompanionInParty(entity: ActorVisibilityTarget, hasPartyMember: (memberId: string) => boolean): boolean {
    const actorMembers = this.companionCharactersByActor.get(entity.actor);
    if (entity.characterId !== undefined) {
      const characterMembers = this.companionMemberIdsByCharacter.get(entity.characterId);
      if (characterMembers) {
        for (const memberId of characterMembers) if (hasPartyMember(memberId)) return true;
      }
      if (actorMembers) {
        for (const [memberId, characterId] of actorMembers) {
          if (characterId === undefined && hasPartyMember(memberId)) return true;
        }
      }
      return false;
    }
    if (actorMembers) {
      for (const memberId of actorMembers.keys()) if (hasPartyMember(memberId)) return true;
    }
    return false;
  }

  isActorVisible(
    storyWorld: StoryWorldState,
    map: string,
    entity: ActorVisibilityTarget,
    evaluate: (condition: StoryCondition) => boolean,
    hasPartyMember?: (memberId: string) => boolean,
  ): boolean {
    if (entity.id && storyWorld.isEncounterBarrier(entity.id, map)) return true;
    if (!storyWorld.actorVisible(map, entity.actor, entity.characterId)) return false;
    if (hasPartyMember && this.isCompanionInParty(entity, hasPartyMember)) return false;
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

  isRegisteredPlacementActive(
    entityId: string,
    map: string | undefined,
    evaluate: (condition: StoryCondition) => boolean,
  ): boolean {
    const placements = this.registeredPlacementsById.get(entityId);
    if (!placements) return false;
    for (const placement of placements) {
      if (map !== undefined && placement.map !== map) continue;
      if (evaluate(placement.condition)) return true;
    }
    return false;
  }
}
