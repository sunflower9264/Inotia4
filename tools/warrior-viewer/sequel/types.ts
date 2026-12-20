export type SequelChapterId = 'ch1' | 'ch2' | 'ch2-side' | 'ch3' | 'ch4';

export type DestinyAxis = 'humanity' | 'bond' | 'darkness';

export interface AxisDelta {
  readonly axis: DestinyAxis;
  readonly delta: number;
  readonly note?: string;
}

export interface SequelDialogueLine {
  readonly kind: 'dialogue';
  readonly speaker: string;
  readonly text: string;
  readonly note?: string;
}

export interface SequelNarrationLine {
  readonly kind: 'narration' | 'screen';
  readonly text: string;
  readonly note?: string;
}

export interface SequelDirectionLine {
  readonly kind: 'direction';
  readonly text: string;
  readonly note?: string;
}

export interface SequelChoiceOption {
  readonly label: string;
  readonly effects: readonly AxisDelta[];
  readonly flagTag?: string;
  readonly extraFlagTags?: readonly string[];
  readonly unlockConditionKey?: string;
  readonly impactSummary: string;
  readonly blocks: readonly SequelScriptBlock[];
}

export interface SequelChoiceBlock {
  readonly kind: 'choice';
  readonly prompt: string;
  readonly options: readonly SequelChoiceOption[];
  readonly note?: string;
}

export interface SequelBranchBlock {
  readonly kind: 'branch';
  readonly condition: string;
  readonly conditionKey?: string;
  readonly blocks: readonly SequelScriptBlock[];
  readonly otherwise?: readonly SequelScriptBlock[];
  readonly note?: string;
}

export type SequelScriptBlock =
  | SequelDialogueLine
  | SequelNarrationLine
  | SequelDirectionLine
  | SequelChoiceBlock
  | SequelBranchBlock;

export type SequelScenePhase = 'accept' | 'during' | 'complete' | 'after' | 'interlude';

export interface SequelScene {
  readonly phase: SequelScenePhase;
  readonly title: string;
  readonly map: string;
  readonly cast: readonly string[];
  readonly trigger?: string;
  readonly blocks: readonly SequelScriptBlock[];
}

export interface SequelQuest {
  readonly id: string;
  readonly order: number;
  readonly chapter: SequelChapterId;
  readonly actTitle: string;
  readonly title: string;
  readonly kind: 'main' | 'side';
  readonly gameplayType: string;
  readonly acceptCondition: string;
  readonly goals: readonly string[];
  readonly maps: readonly string[];
  readonly delivery: string;
  readonly description: string;
  readonly summary: string;
  readonly callbacks?: readonly string[];
  readonly assetChecks?: readonly string[];
  readonly scenes: readonly SequelScene[];
}

export interface EarlyChoiceHook {
  readonly id: string;
  readonly originalOrder: number;
  readonly originalTitle: string;
  readonly originalGroup: string;
  readonly chapterHint: string;
  readonly map: string;
  readonly cast: readonly string[];
  readonly insertContext: string;
  readonly designIntent: string;
  readonly callbackSummary: string;
  readonly callbackQuestOrders: readonly number[];
  readonly blocks: readonly SequelScriptBlock[];
}

export type SequelEndingId = 'true' | 'bittersweet' | 'dark' | 'winter';

export interface EpilogueCardVariant {
  readonly conditionKey: string;
  readonly then?: EpilogueCard;
  readonly otherwise?: EpilogueCard;
}

export interface EpilogueCard {
  readonly character: string;
  readonly role: string;
  readonly text: string;
  readonly variants?: readonly EpilogueCardVariant[];
}

export interface SequelEnding {
  readonly id: SequelEndingId;
  readonly order: number;
  readonly title: string;
  readonly subtitle: string;
  readonly toneLabel: string;
  readonly requirements: readonly string[];
  readonly summary: string;
  readonly scenes: readonly SequelScene[];
  readonly epilogueCards: readonly EpilogueCard[];
}

export interface WorldTruthEntry {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly details: readonly string[];
  readonly connectedOriginalQuests: readonly string[];
}

export interface DestinyAxisEntry {
  readonly axis: DestinyAxis;
  readonly label: string;
  readonly meaning: string;
  readonly howEarned: string;
  readonly payoff: string;
}

export interface CharacterFateEntry {
  readonly name: string;
  readonly faction: string;
  readonly fixedFate: string;
  readonly branchingFate: string;
  readonly coreChapters: string;
}

export interface SequelChapterMeta {
  readonly id: SequelChapterId;
  readonly shortLabel: string;
  readonly title: string;
  readonly subtitle: string;
  readonly coreQuestion: string;
  readonly emotionalArc: string;
}
