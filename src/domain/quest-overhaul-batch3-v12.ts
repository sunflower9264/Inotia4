import {
  purgeObsoleteBagItemsForSet,
  purgeObsoleteGroundLootForSet,
  resetPendingOccurrenceIndices,
} from './main-quest-overhaul-v10.ts';

type JsonObject = Record<string, unknown>;

const isObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** 第 7 章 Phase 3 去刷子化重构的 10 个任务。 */
export const PHASE3_OVERHAUL_STORY_QUESTS_V12: ReadonlySet<string> = new Set([
  'quest-215',
  'quest-237',
  'quest-238',
  'quest-241',
  'quest-243',
  'quest-245',
  'quest-246',
  'quest-249',
]);

/** 保留目标结构但压缩需求数量的 2 个任务。 */
export const PHASE3_OVERHAUL_GOAL_QUANTITIES_V12: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  'quest-248': { objective: 2 },
  'quest-261': { objective: 2 },
};

/** 仅由 Phase 3 这些任务使用、现已退役的 11 种独占任务物品。 */
export const OBSOLETE_PHASE3_ITEMS_V12: ReadonlySet<string> = new Set([
  'swamp-plant-roots',
  'swamp-snake-s-poison',
  'damp-slime-jelly',
  'seeds',
  'eternal-crystal',
  'drow-s-key-piece',
  'invisible-wingslime-crystal',
  'snowy-snakefangs',
  'blizzard-wasp-s-honey',
  'ice-elemental-crystal',
  'wheat',
]);

const isRunningStatus = (status: unknown): boolean => status === 'active' || status === 'ready';

function migrateQuestBookV12(session: JsonObject): void {
  if (!isObject(session.questBook) || !Array.isArray(session.questBook.quests)) return;
  const runningSet = new Set<string>();

  for (const pair of session.questBook.quests) {
    if (!Array.isArray(pair) || pair.length < 2 || typeof pair[0] !== 'string' || !isObject(pair[1])) continue;
    const questId = pair[0];
    const state = pair[1];
    if (PHASE3_OVERHAUL_STORY_QUESTS_V12.has(questId)) {
      state.goals = {};
    } else {
      const quantities = PHASE3_OVERHAUL_GOAL_QUANTITIES_V12[questId];
      if (quantities) {
        const previous = isObject(state.goals) ? state.goals : {};
        const goals: Record<string, number> = {};
        let complete = true;
        for (const [goalId, quantity] of Object.entries(quantities)) {
          const raw = previous[goalId];
          const count = typeof raw === 'number' && Number.isSafeInteger(raw) && raw > 0
            ? Math.min(raw, quantity)
            : 0;
          goals[goalId] = count;
          if (count < quantity) complete = false;
        }
        state.goals = goals;
        if (state.status === 'active' && complete) state.status = 'ready';
      }
    }
    if (isRunningStatus(state.status)) runningSet.add(questId);
  }

  if (Array.isArray(session.questBook.runningQuestIds)) {
    const existing = session.questBook.runningQuestIds.filter(
      (id): id is string => typeof id === 'string' && runningSet.has(id),
    );
    const seen = new Set(existing);
    for (const id of runningSet) if (!seen.has(id)) existing.push(id);
    session.questBook.runningQuestIds = existing;
  } else {
    session.questBook.runningQuestIds = [...runningSet];
  }
}

/** 将 format 11 存档迁移到 format 12（纯函数、深拷贝不可变且严格幂等）。 */
export function migrateSaveRecordV11ToV12(record: JsonObject): JsonObject {
  const next = structuredClone(record);
  const session = isObject(next.session) ? next.session : undefined;
  if (!session) return next;

  migrateQuestBookV12(session);
  purgeObsoleteBagItemsForSet(session.bag, OBSOLETE_PHASE3_ITEMS_V12);
  purgeObsoleteGroundLootForSet(session, OBSOLETE_PHASE3_ITEMS_V12);
  resetPendingOccurrenceIndices(session.runtime);
  return next;
}
