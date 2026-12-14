type JsonObject = Record<string, unknown>;

const isObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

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

/** 已移除的链式接取脚本，旧档若停在其中的运行将被清退。 */
export const RETIRED_SCRIPTS_V15: ReadonlySet<string> = new Set(['next:quest-498:quest-502']);

const isRunningStatus = (status: unknown): boolean => status === 'active' || status === 'ready';

function migrateQuestBookV15(session: JsonObject): void {
  if (!isObject(session.questBook) || !Array.isArray(session.questBook.quests)) return;
  const runningSet = new Set<string>();

  for (const pair of session.questBook.quests) {
    if (!Array.isArray(pair) || pair.length < 2 || typeof pair[0] !== 'string' || !isObject(pair[1])) continue;
    const questId = pair[0];
    const state = pair[1];
    const limits = ENDGAME_OVERHAUL_GOAL_LIMITS_V15[questId];
    if (limits) {
      const previous = isObject(state.goals) ? state.goals : {};
      const goals: Record<string, number> = {};
      let complete = true;
      for (const [goalId, quantity] of Object.entries(limits)) {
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

function isRetiredScriptRef(ref: unknown): boolean {
  return isObject(ref) && typeof ref.script === 'string' && RETIRED_SCRIPTS_V15.has(ref.script);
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
  if (Array.isArray(runtime.pendingOccurrences)) {
    for (const entry of runtime.pendingOccurrences) {
      if (isObject(entry) && typeof entry.nextEventIndex === 'number') entry.nextEventIndex = 0;
    }
  }
}

/** 将 format 14 存档迁移到 format 15（纯函数、深拷贝不可变且严格幂等）。 */
export function migrateSaveRecordV14ToV15(record: JsonObject): JsonObject {
  const next = structuredClone(record);
  const session = isObject(next.session) ? next.session : undefined;
  if (!session) return next;
  migrateQuestBookV15(session);
  migrateRuntimeV15(session.runtime);
  return next;
}
