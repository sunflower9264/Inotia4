export type StoryChangeCategory =
  | 'main-overhaul'
  | 'memory-overhaul'
  | 'endgame-overhaul'
  | 'side-overhaul'
  | 'fusion-polish'
  | 'story-polish'
  | 'world-migration';

export type StoryChangeTag =
  | 'gameplay-overhaul'
  | 'encounter-added'
  | 'goal-compressed'
  | 'choice-added'
  | 'dialogue-added'
  | 'dialogue-rewritten'
  | 'presentation-beat'
  | 'complete-text-wired'
  | 'reward-adjusted'
  | 'bugfix-typo'
  | 'world-mechanism';

export interface BaselineGoalSpec {
  readonly kind: 'defeat' | 'item' | 'talk' | 'interact' | 'recruit';
  readonly target: string;
  readonly quantity: number;
  readonly label: string;
}

export interface BaselineHandoverSpec {
  readonly item: string;
  readonly quantity?: number;
  readonly allMatching?: boolean;
}

export interface BaselineRewardItemSpec {
  readonly item: string;
  readonly quantity: number;
  readonly classIds?: readonly string[];
}

export interface BaselineQuestStageState {
  readonly completion: 'talk' | 'all' | 'story';
  readonly goals: readonly BaselineGoalSpec[];
  readonly handoverItems: readonly BaselineHandoverSpec[];
  readonly activeMaps: readonly string[];
  readonly description: string;
  readonly completeText?: string;
  readonly hasOfferScript: boolean;
  readonly hasCompleteScript: boolean;
  readonly offerDialogueCount: number;
  readonly completeDialogueCount: number;
  readonly targetChangesCount: number;
  readonly rewardExp: number;
  readonly rewardMoney: number;
  readonly rewardItems: readonly BaselineRewardItemSpec[];
}

export interface BaselineDropChange {
  readonly enemyId: string;
  readonly itemId: string;
  readonly beforeThreshold: number | null;
  readonly afterThreshold: number;
}

export interface BaselineBattleNameChange {
  readonly enemyId: string;
  readonly beforeName: string;
  readonly afterName: string;
}

export interface BaselineMapSpawnRemoval {
  readonly mapId: string;
  readonly itemId: string;
  readonly count: number;
}

export interface BaselineScriptDialogueDiff {
  readonly scriptName: string;
  readonly role: 'offer' | 'complete' | 'next' | 'event';
  readonly changeKind: 'added' | 'modified' | 'removed';
  readonly beforeLines: number;
  readonly afterLines: number;
  readonly beforeSamples?: readonly string[];
  readonly afterSamples?: readonly string[];
}

export interface BaselineQuestChangeRecord {
  readonly questId: string;
  readonly category: Exclude<StoryChangeCategory, 'world-migration'>;
  readonly batchLabel: string;
  readonly overhaulStage: 'post-v9' | 'pre-v9-only';
  readonly tags: readonly StoryChangeTag[];
  readonly original: BaselineQuestStageState;
  readonly preOverhaul?: BaselineQuestStageState;
  readonly preOverhaulNotes?: readonly string[];
  readonly addedEventIds: readonly string[];
  readonly modifiedEventIds: readonly string[];
  readonly scriptDiffs: readonly BaselineScriptDialogueDiff[];
  readonly addedEnemyRuleCount: number;
  readonly dropChanges: readonly BaselineDropChange[];
  readonly battleNameChanges: readonly BaselineBattleNameChange[];
  readonly removedMapSpawns: readonly BaselineMapSpawnRemoval[];
  readonly completeTextStatus: 'unchanged' | 'wired' | 'rewritten' | 'removed' | 'none';
  readonly rewardChanged: boolean;
  readonly completeTextOnly: boolean;
}

export interface StoryChangeEditorialNote {
  readonly originalSummary: string;
  readonly currentSummary: string;
  readonly highlights?: readonly string[];
}

export interface WorldMigrationRecord {
  readonly key: string;
  readonly title: string;
  readonly batchLabel: string;
  readonly tags: readonly StoryChangeTag[];
  readonly originalSummary: string;
  readonly currentSummary: string;
  readonly originalPoints: readonly string[];
  readonly currentPoints: readonly string[];
  readonly relatedQuestIds: readonly string[];
  readonly relatedWorldGroupKeys: readonly string[];
  readonly relatedEventIds: readonly string[];
  readonly externalLink?: { readonly href: string; readonly label: string };
}

export interface StoryChangesBaselineMeta {
  readonly rawOriginalSha: string;
  readonly preOverhaulSha: string;
  readonly totalQuestChanges: number;
  readonly postOverhaulCount: number;
  readonly preOverhaulOnlyCount: number;
  readonly completeTextOnlyCount: number;
  readonly worldMigrationCount: number;
}
