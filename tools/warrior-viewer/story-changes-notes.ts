import type { StoryChangeEditorialNote } from './story-changes-types.ts';
import { STORY_CHANGES_NOTES_MAIN } from './story-changes-notes-main.ts';
import { STORY_CHANGES_NOTES_SIDE } from './story-changes-notes-side.ts';

/** 全量任务剧情改动的人工对比摘要索引。 */
export const STORY_CHANGES_NOTES: Readonly<Record<string, StoryChangeEditorialNote>> = {
  ...STORY_CHANGES_NOTES_MAIN,
  ...STORY_CHANGES_NOTES_SIDE,
};
