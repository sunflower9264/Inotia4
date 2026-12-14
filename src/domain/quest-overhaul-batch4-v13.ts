import {
  isObject,
  purgeObsoleteBagItemsForSet,
  purgeObsoleteGroundLootForSet,
  resetPendingOccurrenceIndices,
  visitQuestStates,
  type JsonObject,
} from './main-quest-overhaul-v10.ts';

/** 第 8 章至终章 Phase 4 去刷子化重构的 8 个任务（全部改为 story / goals: []）。 */
export const PHASE4_OVERHAUL_QUEST_IDS_V13: ReadonlySet<string> = new Set([
  'quest-274',
  'quest-285',
  'quest-289',
  'quest-294',
  'quest-307',
  'quest-311',
  'quest-314',
  'quest-317',
]);

/** 仅由 Phase 4 这些任务使用、现已退役的独占任务物品。 */
export const OBSOLETE_PHASE4_ITEMS_V13: ReadonlySet<string> = new Set([
  'powder',
  'firecracker',
  'gear',
  'charm-core',
  'fire-crystal',
  'wolfskin',
  'existence-fragment',
  'power-cup',
  'bear-meat',
  'thick-wood',
]);

/** 将 format 12 存档迁移到 format 13（纯函数、深拷贝不可变且严格幂等）。 */
export function migrateSaveRecordV12ToV13(record: JsonObject): JsonObject {
  const next = structuredClone(record);
  const session = isObject(next.session) ? next.session : undefined;
  if (!session) return next;

  visitQuestStates(session.questBook, (questId, state) => {
    if (PHASE4_OVERHAUL_QUEST_IDS_V13.has(questId)) state.goals = {};
  });
  purgeObsoleteBagItemsForSet(session.bag, OBSOLETE_PHASE4_ITEMS_V13);
  purgeObsoleteGroundLootForSet(session, OBSOLETE_PHASE4_ITEMS_V13);
  resetPendingOccurrenceIndices(session.runtime);
  return next;
}
