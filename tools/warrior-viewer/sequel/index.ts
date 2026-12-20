import type { SequelQuest } from './types.ts';
import { CHAPTER1_QUESTS } from './chapter1.ts';
import { CHAPTER2_QUESTS } from './chapter2.ts';
import { CHAPTER2_SIDE_QUESTS } from './chapter2-side.ts';
import { CHAPTER3_PART_A_QUESTS } from './chapter3-a.ts';
import { CHAPTER3_PART_B_QUESTS } from './chapter3-b.ts';
import { CHAPTER4_QUESTS } from './chapter4.ts';

export type {
  AxisDelta,
  CharacterFateEntry,
  DestinyAxis,
  DestinyAxisEntry,
  EarlyChoiceHook,
  EpilogueCard,
  SequelBranchBlock,
  SequelChapterId,
  SequelChapterMeta,
  SequelChoiceBlock,
  SequelChoiceOption,
  SequelDialogueLine,
  SequelDirectionLine,
  SequelEnding,
  SequelEndingId,
  SequelNarrationLine,
  SequelQuest,
  SequelScene,
  SequelScenePhase,
  SequelScriptBlock,
  WorldTruthEntry,
} from './types.ts';

export {
  CHARACTER_FATES,
  DESTINY_AXES,
  SEQUEL_CHAPTERS,
  WORLD_TRUTHS,
} from './overview.ts';
export { EARLY_CHOICE_HOOKS } from './early-hooks.ts';
export { CHAPTER1_QUESTS } from './chapter1.ts';
export { CHAPTER2_QUESTS } from './chapter2.ts';
export { CHAPTER2_SIDE_QUESTS } from './chapter2-side.ts';
export { CHAPTER3_PART_A_QUESTS } from './chapter3-a.ts';
export { CHAPTER3_PART_B_QUESTS } from './chapter3-b.ts';
export { CHAPTER4_QUESTS } from './chapter4.ts';
export { SEQUEL_ENDINGS } from './endings.ts';

export const SEQUEL_QUESTS: readonly SequelQuest[] = [
  ...CHAPTER1_QUESTS,
  ...CHAPTER2_QUESTS,
  ...CHAPTER2_SIDE_QUESTS,
  ...CHAPTER3_PART_A_QUESTS,
  ...CHAPTER3_PART_B_QUESTS,
  ...CHAPTER4_QUESTS,
];
