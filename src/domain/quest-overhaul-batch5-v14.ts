type JsonObject = Record<string, unknown>;

const isObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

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

const isRunningStatus = (status: unknown): boolean => status === 'active' || status === 'ready';

function migrateQuestBookV14(session: JsonObject): void {
  if (!isObject(session.questBook) || !Array.isArray(session.questBook.quests)) return;
  const runningSet = new Set<string>();

  for (const pair of session.questBook.quests) {
    if (!Array.isArray(pair) || pair.length < 2 || typeof pair[0] !== 'string' || !isObject(pair[1])) continue;
    const questId = pair[0];
    const state = pair[1];
    const limits = MEMORY_OVERHAUL_GOAL_LIMITS_V14[questId];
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

/** 将 format 13 存档迁移到 format 14（纯函数、深拷贝不可变且严格幂等）。 */
export function migrateSaveRecordV13ToV14(record: JsonObject): JsonObject {
  const next = structuredClone(record);
  const session = isObject(next.session) ? next.session : undefined;
  if (!session) return next;
  migrateQuestBookV14(session);
  return next;
}
