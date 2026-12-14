import {
  purgeObsoleteBagItemsForSet,
  purgeObsoleteGroundLootForSet,
  resetPendingOccurrenceIndices,
} from './main-quest-overhaul-v10.ts';
import { ensureQuestBagItem } from './quest-rollback-v9.ts';

type JsonObject = Record<string, unknown>;

const isObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Phase 2 去刷子化重构的 11 个第 4–6 章主线任务（全部改为 story / goals: []）。 */
export const PHASE2_OVERHAUL_QUEST_IDS_V11: ReadonlySet<string> = new Set([
  'quest-102',
  'quest-105',
  'quest-109',
  'quest-117',
  'quest-119',
  'quest-175',
  'quest-176',
  'quest-183',
  'quest-188',
  'quest-196',
  'quest-197',
]);

/** 仅由 Phase 2 这 11 个任务使用、现已退役的 14 种独占道具（保留 quest-197 仍需交付的 pure-water）。 */
export const OBSOLETE_PHASE2_ITEMS_V11: ReadonlySet<string> = new Set([
  'black-giant-maggot-eggs',
  'black-wolf-s-heart',
  'blue-bushspider-s-fangs',
  'contaminated-cactus',
  'flesh-fragment',
  'orichalcum',
  'phantom-soul-stone',
  'raspberries',
  'red-claw-bear-s-skull',
  'red-herbs',
  'red-serpent-s-tongue',
  'soul-fragment',
  'supplejack-roots',
  'whiffy-mud',
]);

const isRunningStatus = (status: unknown): boolean => status === 'active' || status === 'ready';

function migrateQuestBookV11(session: JsonObject): boolean {
  if (!isObject(session.questBook) || !Array.isArray(session.questBook.quests)) return false;
  let quest197Ready = false;
  const runningSet = new Set<string>();

  for (const pair of session.questBook.quests) {
    if (!Array.isArray(pair) || pair.length < 2 || typeof pair[0] !== 'string' || !isObject(pair[1])) continue;
    const questId = pair[0];
    const state = pair[1];
    if (PHASE2_OVERHAUL_QUEST_IDS_V11.has(questId)) {
      state.goals = {};
      if (questId === 'quest-197' && state.status === 'ready') quest197Ready = true;
    }
    if (isRunningStatus(state.status)) runningSet.add(questId);
  }

  if (Array.isArray(session.questBook.runningQuestIds)) {
    const existing = session.questBook.runningQuestIds.filter(
      (id): id is string => typeof id === 'string' && runningSet.has(id),
    );
    const seen = new Set(existing);
    for (const id of runningSet) {
      if (!seen.has(id)) existing.push(id);
    }
    session.questBook.runningQuestIds = existing;
  } else {
    session.questBook.runningQuestIds = [...runningSet];
  }

  return quest197Ready;
}

/** 将 format 10 存档迁移到 format 11（纯函数、深拷贝不可变且严格幂等）。 */
export function migrateSaveRecordV10ToV11(record: JsonObject): JsonObject {
  const next = structuredClone(record);
  const session = isObject(next.session) ? next.session : undefined;
  if (!session) return next;

  const quest197Ready = migrateQuestBookV11(session);
  purgeObsoleteBagItemsForSet(session.bag, OBSOLETE_PHASE2_ITEMS_V11);
  if (quest197Ready) ensureQuestBagItem(session.bag, 'pure-water', 1);
  purgeObsoleteGroundLootForSet(session, OBSOLETE_PHASE2_ITEMS_V11);
  resetPendingOccurrenceIndices(session.runtime);
  return next;
}
