import type { DialoguePackEntry } from './types.ts';
import { BATCH2_DIALOGUES } from './batch2-silent-delivery.ts';
import { BATCH3_DIALOGUES } from './batch3-main-accept.ts';
import { BATCH4A_DIALOGUES } from './batch4a-side-early.ts';
import { BATCH4B_DIALOGUES } from './batch4b-side-late.ts';
import { BATCH4C_DIALOGUES } from './batch4c-side-series.ts';

/** 已启用的任务对白数据包列表（按批次顺序登记）。 */
export const QUEST_DIALOGUE_PACKS: readonly DialoguePackEntry[] = [
  ...BATCH2_DIALOGUES,
  ...BATCH3_DIALOGUES,
  ...BATCH4A_DIALOGUES,
  ...BATCH4B_DIALOGUES,
  ...BATCH4C_DIALOGUES,
];
