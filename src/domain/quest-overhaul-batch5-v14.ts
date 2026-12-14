import {
  applyQuestGoalLimits,
  isObject,
  isRunningStatus,
  trimQuestItemLimits,
  visitQuestStates,
  type JsonObject,
} from './main-quest-overhaul-v10.ts';

/** 凯恩的记忆 25 个任务的目标数量上限（第 1 层至最终层）。 */
export const MEMORY_OVERHAUL_GOAL_LIMITS_V14: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  'quest-374': { objective: 3, 'objective-1': 2, 'objective-2': 3 },
  'quest-373': { objective: 4 },
  'quest-377': { objective: 2, 'objective-1': 3, 'objective-2': 3 },
  'quest-376': { objective: 4 },
  'quest-380': { objective: 3, 'objective-1': 3, 'objective-2': 3 },
  'quest-379': { objective: 4 },
  'quest-392': { objective: 2, 'objective-1': 3, 'objective-2': 3 },
  'quest-391': { objective: 5 },
  'quest-395': { objective: 2, 'objective-1': 2, 'objective-2': 4 },
  'quest-394': { objective: 4 },
  'quest-398': { objective: 3, 'objective-1': 3, 'objective-2': 2 },
  'quest-397': { objective: 5 },
  'quest-418': { objective: 3, 'objective-1': 3, 'objective-2': 2 },
  'quest-417': { objective: 4 },
  'quest-421': { objective: 3, 'objective-1': 2, 'objective-2': 3 },
  'quest-420': { objective: 5 },
  'quest-424': { objective: 3, 'objective-1': 3, 'objective-2': 2 },
  'quest-423': { objective: 5 },
  'quest-435': { objective: 3, 'objective-1': 2, 'objective-2': 4 },
  'quest-434': { objective: 5 },
  'quest-438': { objective: 3, 'objective-1': 2, 'objective-2': 3 },
  'quest-437': { objective: 4 },
  'quest-441': { objective: 3, 'objective-1': 3, 'objective-2': 2 },
  'quest-440': { objective: 5 },
  'quest-482': { objective: 4, 'objective-1': 4 },
};

/** 各房间 2 号碎片任务的新交付数量，用于收束旧档背包与地面掉落中的多余碎片。 */
const MEMORY_OVERHAUL_HANDOVER_ITEMS_V14: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  'quest-373': { 'memory-pieces': 4 },
  'quest-376': { 'memory-pieces-2': 4 },
  'quest-379': { 'memory-pieces-3': 4 },
  'quest-391': { 'memory-pieces-4': 5 },
  'quest-394': { 'memory-pieces-5': 4 },
  'quest-397': { 'memory-pieces-6': 5 },
  'quest-417': { 'memory-pieces-7': 4 },
  'quest-420': { 'memory-pieces-8': 5 },
  'quest-423': { 'memory-pieces-9': 5 },
  'quest-434': { 'memory-pieces-11': 5 },
  'quest-437': { 'memory-pieces-10': 4 },
  'quest-440': { 'memory-pieces-12': 5 },
};

/** 将 format 13 存档迁移到 format 14（纯函数、深拷贝不可变且严格幂等）。 */
export function migrateSaveRecordV13ToV14(record: JsonObject): JsonObject {
  const next = structuredClone(record);
  const session = isObject(next.session) ? next.session : undefined;
  if (!session) return next;

  const hasQuestBook = isObject(session.questBook) && Array.isArray(session.questBook.quests);
  const itemLimits: Record<string, number> = {};
  for (const items of Object.values(MEMORY_OVERHAUL_HANDOVER_ITEMS_V14)) {
    for (const item of Object.keys(items)) itemLimits[item] = 0;
  }
  visitQuestStates(session.questBook, (questId, state) => {
    const limits = MEMORY_OVERHAUL_GOAL_LIMITS_V14[questId];
    if (limits) applyQuestGoalLimits(state, limits);
    const items = MEMORY_OVERHAUL_HANDOVER_ITEMS_V14[questId];
    if (items && isRunningStatus(state.status)) {
      for (const [item, quantity] of Object.entries(items)) {
        itemLimits[item] = (itemLimits[item] ?? 0) + quantity;
      }
    }
  });
  if (hasQuestBook) trimQuestItemLimits(session, itemLimits);
  return next;
}
