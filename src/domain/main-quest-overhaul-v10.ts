type JsonObject = Record<string, unknown>;

const isObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Phase 1 重构的 8 个主线任务目标与状态迁移规则。 */
interface Phase1QuestRule {
  readonly questId: string;
  readonly goals: Readonly<Record<string, number>>;
  readonly readyAction: 'preserve' | 'reset-to-active' | 'reset-to-available';
  readonly activeAction: 'preserve' | 'reset-to-available';
}

export const PHASE1_OVERHAUL_QUESTS_V10: readonly Phase1QuestRule[] = [
  { questId: 'knight-uniform', goals: {}, readyAction: 'preserve', activeAction: 'preserve' },
  { questId: 'quest-11', goals: {}, readyAction: 'reset-to-active', activeAction: 'preserve' },
  { questId: 'quest-29', goals: {}, readyAction: 'reset-to-available', activeAction: 'reset-to-available' },
  { questId: 'quest-39', goals: { objective: 0 }, readyAction: 'reset-to-active', activeAction: 'preserve' },
  { questId: 'quest-49', goals: {}, readyAction: 'preserve', activeAction: 'preserve' },
  { questId: 'quest-58', goals: {}, readyAction: 'preserve', activeAction: 'preserve' },
  { questId: 'quest-76', goals: {}, readyAction: 'preserve', activeAction: 'preserve' },
  { questId: 'quest-77', goals: {}, readyAction: 'preserve', activeAction: 'preserve' },
];

const PHASE1_RULE_BY_ID = new Map(PHASE1_OVERHAUL_QUESTS_V10.map(rule => [rule.questId, rule]));

/** 仅由 Phase 1 这 8 个任务使用、现已不再要求收集的不可丢弃任务物品。 */
export const OBSOLETE_PHASE1_ITEMS_V10: ReadonlySet<string> = new Set([
  'ectoplasm',
  'calcareous-maggot-flesh',
  'vampire-bat-s-softbones',
  'lumps-of-zinc',
  'lumps-of-copper',
  'poisonous-cactus-oil',
  'ben-s-goods',
]);

/** Phase 1 退役的脚本名，若旧档正在运行其中节点则安全清退。 */
export const RETIRED_SCRIPTS_V10: ReadonlySet<string> = new Set([
  'complete:quest-11',
  'offer:quest-29',
  'complete:quest-29',
]);

const isRunningStatus = (status: unknown): boolean => status === 'active' || status === 'ready';

function clearCellReferences(cells: unknown, removed: ReadonlySet<string>): void {
  if (!Array.isArray(cells)) return;
  for (let index = 0; index < cells.length; index++) {
    const id = cells[index];
    if (typeof id === 'string' && removed.has(id)) cells[index] = undefined;
  }
}

function clearEquipmentReferences(equipment: unknown, removed: ReadonlySet<string>): void {
  if (!isObject(equipment)) return;
  for (const slot of Object.keys(equipment)) {
    const id = equipment[slot];
    if (typeof id === 'string' && removed.has(id)) delete equipment[slot];
  }
}

function clearShortcutReferences(rows: unknown, removed: ReadonlySet<string>): void {
  if (!Array.isArray(rows)) return;
  for (const pair of rows) {
    if (!Array.isArray(pair) || !Array.isArray(pair[1])) continue;
    const row = pair[1];
    for (let index = 0; index < row.length; index++) {
      const entry = row[index];
      if (isObject(entry) && entry.kind === 'item' && typeof entry.id === 'string' && removed.has(entry.id)) {
        row[index] = null;
      }
    }
  }
}

/** 清理背包、仓库格子、装备栏与快捷栏中的废弃物品。 */
export function purgeObsoleteBagItemsForSet(bag: unknown, obsoleteItems: ReadonlySet<string>): void {
  if (!isObject(bag) || !Array.isArray(bag.instances)) return;
  const removed = new Set<string>();
  const kept: unknown[] = [];
  for (const entry of bag.instances) {
    if (isObject(entry) && typeof entry.item === 'string' && obsoleteItems.has(entry.item)) {
      if (typeof entry.id === 'string') removed.add(entry.id);
      continue;
    }
    kept.push(entry);
  }
  if (removed.size > 0) {
    bag.instances.splice(0, bag.instances.length, ...kept);
    if (isObject(bag.pouches)) {
      for (const cells of Object.values(bag.pouches)) clearCellReferences(cells, removed);
    }
    clearCellReferences(bag.allCells, removed);
    if (isObject(bag.pinnedItems)) {
      for (const view of Object.keys(bag.pinnedItems)) {
        const list = bag.pinnedItems[view];
        if (!Array.isArray(list)) continue;
        const next = list.filter(id => !(typeof id === 'string' && removed.has(id)));
        if (next.length !== list.length) list.splice(0, list.length, ...next);
      }
    }
    clearEquipmentReferences(bag.worn, removed);
    for (const field of ['companionEquipment', 'retiredEquipment'] as const) {
      const list = bag[field];
      if (!Array.isArray(list)) continue;
      for (const pair of list) {
        if (Array.isArray(pair) && pair.length >= 2) clearEquipmentReferences(pair[1], removed);
      }
    }
  }
  clearShortcutReferences(bag.shortcuts, obsoleteItems);
}

/** 清理地面掉落与对应已退役的任务掉落生成器绑定（保留 generators 数组长度不变）。 */
export function purgeObsoleteGroundLootForSet(session: JsonObject, obsoleteItems: ReadonlySet<string>): void {
  if (!isObject(session.groundLoot) || !Array.isArray(session.groundLoot.drops)) return;
  const removedDropIds = new Set<string>();
  const kept = session.groundLoot.drops.filter(drop => {
    if (
      isObject(drop)
      && isObject(drop.reward)
      && drop.reward.kind === 'item'
      && typeof drop.reward.item === 'string'
      && obsoleteItems.has(drop.reward.item)
    ) {
      if (typeof drop.id === 'string') removedDropIds.add(drop.id);
      return false;
    }
    return true;
  });
  if (removedDropIds.size === 0) return;
  session.groundLoot.drops.splice(0, session.groundLoot.drops.length, ...kept);
  if (isObject(session.questItemGeneration) && Array.isArray(session.questItemGeneration.generators)) {
    for (const generator of session.questItemGeneration.generators) {
      if (isObject(generator) && typeof generator.dropId === 'string' && removedDropIds.has(generator.dropId)) {
        delete generator.dropId;
      }
    }
  }
}

function isRetiredScriptRef(ref: unknown): boolean {
  return isObject(ref) && typeof ref.script === 'string' && RETIRED_SCRIPTS_V10.has(ref.script);
}

function isRetiredRun(run: unknown): boolean {
  if (!isObject(run)) return false;
  if (typeof run.script === 'string' && RETIRED_SCRIPTS_V10.has(run.script)) return true;
  if (isRetiredScriptRef(run.cursor)) return true;
  if (Array.isArray(run.stack) && run.stack.some(isRetiredScriptRef)) return true;
  if (isObject(run.waiting) && isObject(run.waiting.outcomes)) {
    for (const target of Object.values(run.waiting.outcomes)) {
      if (isRetiredScriptRef(target)) return true;
    }
  }
  return false;
}

/** 重置跨次事件索引，避免事件数增减导致旧索引越界。 */
export function resetPendingOccurrenceIndices(runtime: unknown): void {
  if (!isObject(runtime) || !Array.isArray(runtime.pendingOccurrences)) return;
  for (const entry of runtime.pendingOccurrences) {
    if (isObject(entry) && typeof entry.nextEventIndex === 'number') {
      entry.nextEventIndex = 0;
    }
  }
}

function migrateRuntimeV10(runtime: unknown): void {
  if (!isObject(runtime)) return;
  if (Array.isArray(runtime.runs)) {
    const kept = runtime.runs.filter(run => !isRetiredRun(run));
    if (kept.length !== runtime.runs.length) runtime.runs.splice(0, runtime.runs.length, ...kept);
  }
  resetPendingOccurrenceIndices(runtime);
}

function migrateQuestBookV10(session: JsonObject): void {
  if (!isObject(session.questBook) || !Array.isArray(session.questBook.quests)) return;
  const resetToAvailable = new Set<string>();
  const runningSet = new Set<string>();

  for (const pair of session.questBook.quests) {
    if (!Array.isArray(pair) || pair.length < 2 || typeof pair[0] !== 'string' || !isObject(pair[1])) continue;
    const questId = pair[0];
    const state = pair[1];
    const rule = PHASE1_RULE_BY_ID.get(questId);
    if (!rule) {
      if (isRunningStatus(state.status)) runningSet.add(questId);
      continue;
    }
    state.goals = { ...rule.goals };
    if (state.status === 'ready') {
      if (rule.readyAction === 'reset-to-active') state.status = 'active';
      else if (rule.readyAction === 'reset-to-available') {
        state.status = 'available';
        resetToAvailable.add(questId);
      }
    } else if (state.status === 'active') {
      if (rule.activeAction === 'reset-to-available') {
        state.status = 'available';
        resetToAvailable.add(questId);
      }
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

  if (typeof session.trackedQuest === 'string' && resetToAvailable.has(session.trackedQuest)) {
    delete session.trackedQuest;
  }
}

export function migrateSaveRecordV9ToV10(record: JsonObject): JsonObject {
  const next = structuredClone(record);
  const session = isObject(next.session) ? next.session : undefined;
  if (!session) return next;

  migrateQuestBookV10(session);
  purgeObsoleteBagItemsForSet(session.bag, OBSOLETE_PHASE1_ITEMS_V10);
  purgeObsoleteGroundLootForSet(session, OBSOLETE_PHASE1_ITEMS_V10);
  migrateRuntimeV10(session.runtime);
  return next;
}
