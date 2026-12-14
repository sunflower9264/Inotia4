import {
  applyQuestGoalLimits,
  isObject,
  isRunningStatus,
  resetPendingOccurrenceIndices,
  trimQuestItemLimits,
  visitQuestStates,
  type JsonObject,
} from './main-quest-overhaul-v10.ts';

/** 终局三组大型任务链 14 个任务重构后的目标数量上限。 */
export const ENDGAME_OVERHAUL_GOAL_LIMITS_V15: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  'quest-490': { objective: 4 },
  'quest-491': { objective: 1 },
  'quest-492': { objective: 2, 'objective-1': 1 },
  'quest-499': { objective: 2, 'objective-1': 2, 'objective-2': 1 },
  'quest-493': { objective: 3 },
  'quest-494': { objective: 3 },
  'quest-500': { objective: 3 },
  'quest-501': { objective: 3 },
  'quest-495': { objective: 3, 'objective-1': 3 },
  'quest-496': { objective: 3 },
  'quest-497': { objective: 3 },
  'quest-498': { objective: 2, 'objective-1': 2, 'objective-2': 1 },
  'quest-502': { objective: 3, 'objective-1': 3, 'objective-2': 3 },
  'quest-503': { objective: 2, 'objective-1': 2, 'objective-2': 1 },
};

/** 压缩交付数量后各任务仍需要的任务物品数量，用于收束旧档背包与地面掉落中的余量。 */
const ENDGAME_HANDOVER_ITEMS_V15: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  'quest-491': { 'wolf-fang': 1 },
  'quest-492': { 'slime-crystal': 2, 'heart-of-crimson-agouara': 1 },
  'quest-499': { 'wolf-fang': 2, 'slime-crystal': 2, 'heart-of-crimson-agouara': 1 },
  'quest-493': { 'abandoned-weapon': 3 },
  'quest-500': { 'abandoned-weapon': 3 },
  'quest-495': { 'evil-bat-wings': 3, 'hard-skull': 3 },
  'quest-497': { 'black-sap': 3 },
  'quest-502': { 'evil-bat-wings': 3, 'hard-skull': 3, 'black-sap': 3 },
};

/** 已移除的链式接取脚本，旧档若停在其中的运行将被清退。 */
export const RETIRED_SCRIPTS_V15: ReadonlySet<string> = new Set(['next:quest-498:quest-502']);

const RETIRED_SCRIPT_NODES_V15: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ['complete:quest-498', new Set(['link-0', 'done'])],
]);

function isRetiredScriptRef(ref: unknown): boolean {
  if (!isObject(ref) || typeof ref.script !== 'string') return false;
  if (RETIRED_SCRIPTS_V15.has(ref.script)) return true;
  return typeof ref.node === 'string' && RETIRED_SCRIPT_NODES_V15.get(ref.script)?.has(ref.node) === true;
}

function isRetiredRun(run: unknown): boolean {
  if (!isObject(run)) return false;
  if (typeof run.script === 'string' && RETIRED_SCRIPTS_V15.has(run.script)) return true;
  if (isRetiredScriptRef(run.cursor)) return true;
  if (Array.isArray(run.stack) && run.stack.some(isRetiredScriptRef)) return true;
  if (isObject(run.waiting) && isObject(run.waiting.outcomes)) {
    for (const target of Object.values(run.waiting.outcomes)) if (isRetiredScriptRef(target)) return true;
  }
  return false;
}

function migrateRuntimeV15(runtime: unknown): void {
  if (!isObject(runtime)) return;
  if (Array.isArray(runtime.runs)) {
    const kept = runtime.runs.filter(run => !isRetiredRun(run));
    if (kept.length !== runtime.runs.length) runtime.runs.splice(0, runtime.runs.length, ...kept);
  }
  resetPendingOccurrenceIndices(runtime);
}

function migrateQuestBookV15(session: JsonObject): Record<string, number> | undefined {
  if (!isObject(session.questBook) || !Array.isArray(session.questBook.quests)) return undefined;
  const itemLimits: Record<string, number> = {};
  for (const items of Object.values(ENDGAME_HANDOVER_ITEMS_V15)) {
    for (const item of Object.keys(items)) itemLimits[item] = 0;
  }
  visitQuestStates(session.questBook, (questId, state) => {
    const limits = ENDGAME_OVERHAUL_GOAL_LIMITS_V15[questId];
    if (limits) applyQuestGoalLimits(state, limits);
    const items = ENDGAME_HANDOVER_ITEMS_V15[questId];
    if (items && isRunningStatus(state.status)) {
      for (const [item, quantity] of Object.entries(items)) {
        itemLimits[item] = (itemLimits[item] ?? 0) + quantity;
      }
    }
  });
  return itemLimits;
}

/** 将 format 14 存档迁移到 format 15（纯函数、深拷贝不可变且严格幂等）。 */
export function migrateSaveRecordV14ToV15(record: JsonObject): JsonObject {
  const next = structuredClone(record);
  const session = isObject(next.session) ? next.session : undefined;
  if (!session) return next;
  const itemLimits = migrateQuestBookV15(session);
  if (itemLimits) trimQuestItemLimits(session, itemLimits);
  migrateRuntimeV15(session.runtime);
  return next;
}
