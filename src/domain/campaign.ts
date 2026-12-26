import type { EntityPlacement, Facing, QuestGuidance, QuestGroupDefinition, StartPlacement, CampaignEnemyPlacement } from './content.ts';
import type { QuestRules } from './quest-book.ts';
import type { QuestPlaces, ScriptOwner, StoryEvent, StoryGraph, StoryScript } from './story-graph.ts';
import type { StoryCondition } from './story-condition.ts';

type QuestAcceptance = 'automatic' | 'optional';

interface ExitRule { id:string; map:string; condition:StoryCondition }
export interface EnemyAvailabilityRule { id:string; map:string; enemyId:string; condition:StoryCondition }
export interface EntityVisibilityRule { id:string; map:string; actor:string; characterId?:string; condition:StoryCondition }
export interface CampaignItemDropRule { id:string; item:string; quantity:number; condition:StoryCondition }

export interface CampaignQuest extends QuestRules {
  title:string;
  description:string;
  descriptionTargets?:{target:string;characterId?:string;label?:string}[];
  giver?:string;
  giverCharacterId?:string;
  delivery?:string;
  deliveryCharacterId?:string;
  places?: QuestPlaces;
  /** 所属任务组；和 questGroups[].questIds 双向一致。加载时由校验器强制必填。 */
  groupId?:string;
  /** 关联的剧情事件；和 event.questIds 双向一致。加载时由校验器强制必填。 */
  eventIds?:string[];
  /** 剧情归属的事件；和 event.storyQuestIds 双向一致。 */
  storyEventIds?:string[];
  /** 后续任务；由 next:quest-A:quest-B 链式脚本生成。加载时由校验器强制必填。 */
  nextQuestIds?:string[];
  targetChanges?:{goal:string;enemyId:string;actor:string;removeAfterInteraction:boolean;changedText:string;interactText:string;captureBelowPercent:number}[];
  guidance:QuestGuidance;
  acceptance?:QuestAcceptance;
  offerScript?:string|null;
  completeScript?:string|null;
  progressText:string;
  /** 作者写好的完成台词；接入交付剧情后保留，决定不展示时直接删除键。 */
  completeText?:string;
}
export interface CampaignPlacement extends EntityPlacement {
  map:string;
  facing?:Facing;
  condition:StoryCondition;
}
export interface Campaign extends StoryGraph {
  contentVersion:number;
  start:StartPlacement;
  quests:CampaignQuest[];
  questGroups:QuestGroupDefinition[];
  placements:CampaignPlacement[];
  mapEntryPlacements?:CampaignPlacement[];
  enemyPlacements?:CampaignEnemyPlacement[];
  enemyRules?:EnemyAvailabilityRule[];
  entityRules?:EntityVisibilityRule[];
  itemDropRules?:CampaignItemDropRule[];
  exitRules?:ExitRule[];
}

export type OwnedCampaignQuest = CampaignQuest & {
  groupId: string;
  eventIds: string[];
  storyEventIds: string[];
  nextQuestIds: string[];
};
export type OwnedStoryEvent = StoryEvent & { questIds: string[]; storyQuestIds: string[] };
export type OwnedStoryScript = StoryScript & { owner: ScriptOwner };
/** 通过 parseCampaign 校验后的内容；归属字段由 schema 与校验器保证存在。 */
export type ParsedCampaign = Omit<Campaign, 'quests' | 'events' | 'scripts'> & {
  quests: OwnedCampaignQuest[];
  events: OwnedStoryEvent[];
  scripts: Record<string, OwnedStoryScript>;
};
