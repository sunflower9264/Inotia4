import {
  applyQuestGoalLimits,
  isObject,
  isRunningStatus,
  purgeObsoleteBagItemsForSet,
  purgeObsoleteGroundLootForSet,
  resetPendingOccurrenceIndices,
  trimQuestItemLimits,
  visitQuestStates,
  type JsonObject,
} from './main-quest-overhaul-v10.ts';

/** 单次支线改造中改为 story / goals: [] 的任务。 */
export const SIDE_OVERHAUL_STORY_QUESTS_V16: ReadonlySet<string> = new Set([
  'quest-67',
  'quest-73',
  'quest-169',
  'quest-170',
  'quest-171',
  'quest-173',
  'quest-181',
  'quest-222',
  'quest-225',
  'quest-227',
  'quest-228',
  'quest-229',
  'quest-232',
  'quest-278',
  'quest-280',
  'quest-281',
  'quest-299',
  'quest-300',
  'quest-359',
  'quest-361',
  'quest-469',
  'quest-470',
  'quest-471',
  'quest-475',
  'quest-476',
  'quest-477',
  'quest-478',
  'quest-479',
  'quest-483',
]);

/** 保留目标结构但压缩需求数量的任务。 */
export const SIDE_OVERHAUL_GOAL_LIMITS_V16: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  'quest-37': { objective: 1 },
  'quest-66': { objective: 1 },
  'quest-72': { objective: 1 },
  'quest-89': { objective: 1 },
  'quest-92': { objective: 2 },
  'quest-94': { objective: 1, 'objective-1': 2 },
  'quest-231': { objective: 1 },
  'quest-282': { objective: 1, 'objective-1': 1 },
};

/** 目标敌人或类型已更换，旧进度归零避免直接误判完成。 */
export const SIDE_OVERHAUL_RESET_GOALS_V16: ReadonlySet<string> = new Set([
  'quest-69',
  'quest-130',
  'quest-132',
  'quest-279',
]);

/** 压缩交付数量的任务仍需要的任务物品数量，用于收束旧档背包与地面掉落。 */
const SIDE_OVERHAUL_HANDOVER_ITEMS_V16: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  'quest-37': { 'cave-mice-meat': 1 },
  'quest-66': { 'gray-scorpion-s-tail': 1 },
  'quest-72': { 'bat-meat': 1 },
  'quest-89': { 'swamp-turtle-s-eggs': 1 },
  'quest-303': { 'gray-rat-fangs': 3, 'bush-turtle-tears': 3 },
};

/** 单次支线改造后不再被任何任务需要、已从地图与掉落中下线的独占任务物品。 */
export const OBSOLETE_SIDE_ITEMS_V16: ReadonlySet<string> = new Set([
  'solid-platinum',
  'slime-oil',
  'shrubber-branches',
  'raging-magic-bookcores',
  'daisies',
  'vendor-s-goods',
  'carnivore-flower-leaf',
  'treasure-chest',
  'forest-spider-s-sting',
  'iceshell-turtle-s-shell',
  'snowflake-cactus-oil',
  'poisonfrost-spider-s-eggs',
  'sweet-honey',
  'grauple-s-leaves',
  'vampire-bat-s-flesh',
  'thorn-needle',
  'snake-meat',
  'roderick-s-gold',
  'arnen-soldiers-dog-tags',
  'blackstriped-maggot-s-juice',
]);

export const RETIRED_QUEST_ITEM_GENERATORS_V16: ReadonlySet<string> = new Set([
  'quest-item-8',
  'quest-item-9',
  'quest-item-10',
  'quest-item-11',
  'quest-item-12',
  'quest-item-13',
  'quest-item-79',
  'quest-item-80',
  'quest-item-81',
  'quest-item-82',
  'quest-item-83',
]);

function purgeRetiredQuestItemGenerators(session: JsonObject): void {
  if (!isObject(session.questItemGeneration) || !Array.isArray(session.questItemGeneration.generators)) return;
  const generators = session.questItemGeneration.generators;
  const kept = generators.filter(generator =>
    !(isObject(generator) && typeof generator.id === 'string' && RETIRED_QUEST_ITEM_GENERATORS_V16.has(generator.id)));
  if (kept.length !== generators.length) generators.splice(0, generators.length, ...kept);
}

function migrateQuestBookV16(session: JsonObject): Record<string, number> | undefined {
  if (!isObject(session.questBook) || !Array.isArray(session.questBook.quests)) return undefined;
  const itemLimits: Record<string, number> = {};
  for (const items of Object.values(SIDE_OVERHAUL_HANDOVER_ITEMS_V16)) {
    for (const item of Object.keys(items)) itemLimits[item] = 0;
  }
  visitQuestStates(session.questBook, (questId, state) => {
    if (SIDE_OVERHAUL_STORY_QUESTS_V16.has(questId)) {
      state.goals = {};
    } else if (SIDE_OVERHAUL_RESET_GOALS_V16.has(questId)) {
      const previous = isObject(state.goals) ? state.goals : {};
      const goals: Record<string, number> = {};
      for (const goalId of Object.keys(previous)) goals[goalId] = 0;
      state.goals = goals;
      if (state.status === 'ready') state.status = 'active';
    } else {
      const limits = SIDE_OVERHAUL_GOAL_LIMITS_V16[questId];
      if (limits) applyQuestGoalLimits(state, limits);
    }
    const items = SIDE_OVERHAUL_HANDOVER_ITEMS_V16[questId];
    if (items && isRunningStatus(state.status)) {
      for (const [item, quantity] of Object.entries(items)) {
        itemLimits[item] = (itemLimits[item] ?? 0) + quantity;
      }
    }
  });
  return itemLimits;
}

/** 将 format 15 存档迁移到 format 16（纯函数、深拷贝不可变且严格幂等）。 */
export function migrateSaveRecordV15ToV16(record: JsonObject): JsonObject {
  const next = structuredClone(record);
  const session = isObject(next.session) ? next.session : undefined;
  if (!session) return next;
  const itemLimits = migrateQuestBookV16(session);
  if (itemLimits) trimQuestItemLimits(session, itemLimits);
  purgeObsoleteBagItemsForSet(session.bag, OBSOLETE_SIDE_ITEMS_V16);
  purgeObsoleteGroundLootForSet(session, OBSOLETE_SIDE_ITEMS_V16);
  purgeRetiredQuestItemGenerators(session);
  resetPendingOccurrenceIndices(session.runtime);
  return next;
}
