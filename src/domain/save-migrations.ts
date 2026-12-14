import { FIRST_SAVE_FORMAT, SAVE_FORMAT, type SaveFormatStatus } from './save-format.ts';
import { QUEST_REDESIGN_V3, type QuestRedesignV3 } from './quest-redesign-v3.ts';
import {
  collectV7ToV8QuestEffects,
  RETIRED_OFF_JOURNAL_BY_ID_V8,
  type V7ToV8PendingBattleOccurrence,
} from './off-journal-migration-v8.ts';
import { migrateSaveRecordV8ToV9 } from './quest-rollback-v9.ts';
import { migrateSaveRecordV9ToV10 } from './main-quest-overhaul-v10.ts';
import { migrateSaveRecordV10ToV11 } from './main-quest-overhaul-v11.ts';
import { migrateSaveRecordV11ToV12 } from './quest-overhaul-batch3-v12.ts';
import { migrateSaveRecordV12ToV13 } from './quest-overhaul-batch4-v13.ts';
import { migrateSaveRecordV13ToV14 } from './quest-overhaul-batch5-v14.ts';
import { migrateSaveRecordV14ToV15 } from './quest-overhaul-batch6-v15.ts';
import { migrateSaveRecordV15ToV16 } from './quest-overhaul-batch7-v16.ts';

export interface SaveMigration {
  readonly from: number;
  readonly to: number;
  /** 输入是 JSON.parse 后的可写记录；只处理这一步的差异，抛错视为迁移失败。 */
  migrate(record: Record<string, unknown>): Record<string, unknown>;
}

export type SaveMigrationRegistry = ReadonlyMap<number, SaveMigration>;

export type SaveRecordMigration =
  | { kind: 'ok'; record: Record<string, unknown> }
  | { kind: 'future'; reason: string }
  | { kind: 'obsolete'; reason: string }
  | { kind: 'unreadable'; reason: string };

type JsonObject = Record<string, unknown>;

const OLD_ENTITY_PREFIX = 'quest-npc-located-npc-';
const NEW_ENTITY_PREFIX = 'story-npc-';
const HANDLE_PREFIX = 'entity:';

const isObject = (value: unknown): value is JsonObject =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

function renameEntityId(id: string): string {
  return id.startsWith(OLD_ENTITY_PREFIX) ? NEW_ENTITY_PREFIX + id.slice(OLD_ENTITY_PREFIX.length) : id;
}

function renameHandle(id: string): string {
  return id.startsWith(HANDLE_PREFIX + OLD_ENTITY_PREFIX)
    ? HANDLE_PREFIX + renameEntityId(id.slice(HANDLE_PREFIX.length))
    : id;
}

/**
 * 旧档可能同时留下旧 ID 和新 ID。只改名会产生两个同 ID 实体，剧情世界恢复会拒绝；
 * 这里按目标 ID 合并，并保留 removed 的单调事实，避免已经移走的 NPC 复活。
 */
function renameEntityStates(entities: unknown): void {
  if (!Array.isArray(entities)) return;
  const merged = new Map<string, { entity: JsonObject; renamed: boolean }>();
  for (const entity of entities) {
    if (!isObject(entity) || typeof entity.id !== 'string') continue;
    const oldId = entity.id;
    const id = renameEntityId(oldId);
    entity.id = id;
    const renamed = id !== oldId;
    const existing = merged.get(id);
    if (!existing) {
      merged.set(id, { entity, renamed });
      continue;
    }
    if (existing.renamed && !renamed) {
      if (existing.entity.removed === true || entity.removed === true) entity.removed = true;
      merged.set(id, { entity, renamed: false });
    } else if (existing.entity.removed === true || entity.removed === true) {
      existing.entity.removed = true;
    }
  }
  entities.splice(0, entities.length, ...[...merged.values()].map(value => value.entity));
}

function renamePlacements(placements: unknown): void {
  if (!Array.isArray(placements)) return;
  const merged = new Map<string, { placement: JsonObject; renamed: boolean }>();
  for (const placement of placements) {
    if (!isObject(placement) || typeof placement.id !== 'string') continue;
    const oldId = placement.id;
    const id = renameEntityId(oldId);
    placement.id = id;
    const renamed = id !== oldId;
    const existing = merged.get(id);
    if (!existing) merged.set(id, { placement, renamed });
    else if (existing.renamed && !renamed) merged.set(id, { placement, renamed: false });
  }
  placements.splice(0, placements.length, ...[...merged.values()].map(value => value.placement));
}

function renameSceneActors(actors: unknown): void {
  if (!Array.isArray(actors)) return;
  const result: { actor: JsonObject; renamed: boolean }[] = [];
  const byHandle = new Map<string, number>();
  const byRef = new Map<string, number>();
  for (const actor of actors) {
    if (!isObject(actor)) continue;
    const oldHandle = typeof actor.id === 'string' ? actor.id : undefined;
    if (oldHandle !== undefined) actor.id = renameHandle(oldHandle);
    let refChanged = false;
    if (isObject(actor.ref) && actor.ref.source === 'world' && typeof actor.ref.entityId === 'string') {
      const oldEntityId = actor.ref.entityId;
      actor.ref.entityId = renameEntityId(oldEntityId);
      refChanged = actor.ref.entityId !== oldEntityId;
    }
    let placementChanged = false;
    if (isObject(actor.placement) && typeof actor.placement.entityId === 'string') {
      const oldEntityId = actor.placement.entityId;
      actor.placement.entityId = renameEntityId(oldEntityId);
      placementChanged = actor.placement.entityId !== oldEntityId;
    }
    const handle = typeof actor.id === 'string' ? actor.id : '';
    const ref = actor.ref === undefined ? '' : JSON.stringify(actor.ref);
    const renamed = (oldHandle !== undefined && actor.id !== oldHandle) || refChanged || placementChanged;
    const existingIndex = byHandle.get(handle) ?? (ref ? byRef.get(ref) : undefined);
    if (existingIndex === undefined) {
      const index = result.length;
      result.push({ actor, renamed });
      if (handle) byHandle.set(handle, index);
      if (ref) byRef.set(ref, index);
      continue;
    }
    const existing = result[existingIndex]!;
    if (existing.renamed && !renamed) {
      result[existingIndex] = { actor, renamed: false };
      if (handle) byHandle.set(handle, existingIndex);
      if (ref) byRef.set(ref, existingIndex);
    } else if (existing.actor.removed === true || actor.removed === true) {
      existing.actor.removed = true;
    }
  }
  actors.splice(0, actors.length, ...result.map(value => value.actor));
}

function renameScene(scene: unknown): void {
  if (!isObject(scene)) return;
  renameSceneActors(scene.actors);
  if (isObject(scene.visit)) renamePlacements(scene.visit.generatedEntities);
}

function renameStage(stage: unknown): void {
  if (!isObject(stage)) return;
  renameScene(stage.scene);
  if (Array.isArray(stage.scenes)) for (const scene of stage.scenes) renameScene(scene);
  if (Array.isArray(stage.cast)) {
    for (const member of stage.cast) {
      if (isObject(member) && typeof member.worldEntityId === 'string')
        member.worldEntityId = renameEntityId(member.worldEntityId);
    }
  }
  if (Array.isArray(stage.bindings)) {
    for (const pair of stage.bindings) {
      if (Array.isArray(pair) && typeof pair[1] === 'string') pair[1] = renameHandle(pair[1]);
    }
  }
}

/** 近身事件占用存的是实体 ID；不改名会让旧档的接触点对不上新投影。 */
function renameTriggerContacts(contacts: unknown): void {
  if (!isObject(contacts) || !Array.isArray(contacts.characters)) return;
  contacts.characters = contacts.characters.map(id => typeof id === 'string' ? renameEntityId(id) : id);
}

/** 永久移除墓碑也是实体 ID 的持久化引用；漏改会让旧事件重播把 NPC 复活。 */
function renameRemovalFlags(flags: unknown): void {
  if (!Array.isArray(flags)) return;
  const seen = new Set<string>();
  const next: unknown[] = [];
  for (const flag of flags) {
    let value = flag;
    if (typeof flag === 'string' && flag.startsWith('[')) {
      try {
        const parsed: unknown = JSON.parse(flag);
        if (Array.isArray(parsed)) {
          if (parsed[0] === 'removed-entity' && typeof parsed[1] === 'string') {
            parsed[1] = renameEntityId(parsed[1]);
            value = JSON.stringify(parsed);
          } else if (parsed[0] === 'removed-placement' && typeof parsed[2] === 'string') {
            parsed[2] = renameEntityId(parsed[2]);
            value = JSON.stringify(parsed);
          }
        }
      } catch {
        // 保留无法解析的标记，让快照校验按原有规则拒绝。
      }
    }
    const key = typeof value === 'string' ? value : `${typeof value}:${JSON.stringify(value)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    next.push(value);
  }
  flags.splice(0, flags.length, ...next);
}

/** 1 → 2：把旧任务实体 ID 与舞台句柄改成当前 story-npc-*，并合并同时存在的双份实体。 */
export const saveMigrationV1ToV2: SaveMigration = {
  from: 1,
  to: 2,
  migrate(record) {
    const session = isObject(record.session) ? record.session : undefined;
    const world = isObject(record.world) ? record.world : undefined;
    if (session && isObject(session.storyWorld)) {
      renameEntityStates(session.storyWorld.entities);
      renameRemovalFlags(session.storyWorld.flags);
    }
    if (world) {
      renamePlacements(world.generatedEntities);
      if (isObject(world.scene)) renameScene(world.scene);
      renameTriggerContacts(world.triggerContacts);
    }
    if (session && isObject(session.runtime)) {
      if (Array.isArray(session.runtime.runs)) {
        for (const run of session.runtime.runs) {
          if (isObject(run) && isObject(run.stage)) renameStage(run.stage);
        }
      }
      if (Array.isArray(session.runtime.pendingOccurrences)) {
        for (const pending of session.runtime.pendingOccurrences) {
          if (isObject(pending) && isObject(pending.occurrence) && typeof pending.occurrence.entity === 'string')
            pending.occurrence.entity = renameEntityId(pending.occurrence.entity);
        }
      }
    }
    return record;
  },
};

/** 改造任务的旧专属物品；共享物品（如 pure-water）不在清单里，不能误删。 */
const OBSOLETE_QUEST_ITEMS_V3: ReadonlySet<string> = new Set(
  QUEST_REDESIGN_V3.flatMap(entry => entry.obsoleteItems),
);

function isRunningQuestStatus(status: unknown): boolean {
  return status === 'active' || status === 'ready';
}

/** 新目标一律从 0 开始；对话任务没有操作目标。 */
function redesignGoals(entry: QuestRedesignV3): JsonObject {
  return entry.dialogueOnly ? {} : Object.fromEntries(entry.newGoals.map(id => [id, 0]));
}

function resetRedesignedQuest(state: JsonObject, entry: QuestRedesignV3): void {
  state.goals = redesignGoals(entry);
  if (isRunningQuestStatus(state.status)) {
    // 对话任务没有目标，active 永远不会再变成 ready；迁移后必须直接回到可交付。
    state.status = entry.dialogueOnly ? 'ready' : 'active';
  }
}

/** 按共享清单重置任务目标，并让 runningQuestIds 只保留进行中的任务。 */
function migrateQuestBookV3(questBook: JsonObject): void {
  if (!Array.isArray(questBook.quests)) return;
  const hadRunningIds = Array.isArray(questBook.runningQuestIds);
  const running: string[] = [], seen = new Set<string>();
  if (hadRunningIds) {
    for (const id of questBook.runningQuestIds as unknown[]) {
      if (typeof id !== 'string' || seen.has(id)) continue;
      seen.add(id);
      running.push(id);
    }
  }
  let touched = false;
  for (const entry of QUEST_REDESIGN_V3) {
    const pair = questBook.quests.find(value => Array.isArray(value) && value[0] === entry.quest);
    if (!Array.isArray(pair) || !isObject(pair[1])) continue;
    touched = true;
    resetRedesignedQuest(pair[1], entry);
    if (isRunningQuestStatus(pair[1].status)) {
      if (!seen.has(entry.quest)) {
        seen.add(entry.quest);
        running.push(entry.quest);
      }
    } else if (seen.has(entry.quest)) {
      seen.delete(entry.quest);
      running.splice(running.indexOf(entry.quest), 1);
    }
  }
  if (!touched) return;
  if (hadRunningIds) {
    questBook.runningQuestIds = running;
    return;
  }
  // 旧档缺少 runningQuestIds 时不能只写回改造任务，否则会丢掉其他进行中的任务。
  questBook.runningQuestIds = questBook.quests
    .filter(pair => Array.isArray(pair) && isObject(pair[1]) && isRunningQuestStatus(pair[1].status))
    .map(pair => pair[0])
    .filter((id): id is string => typeof id === 'string');
}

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
      if (isObject(entry) && entry.kind === 'item' && typeof entry.id === 'string' && removed.has(entry.id))
        row[index] = null;
    }
  }
}

/** 只移除确实存在的整堆物品；共享物品不在清单里，保持不动。 */
function removeObsoleteQuestItems(bag: unknown): void {
  if (!isObject(bag) || !Array.isArray(bag.instances)) return;
  const removed = new Set<string>();
  const kept: unknown[] = [];
  let changed = false;
  for (const instance of bag.instances) {
    if (isObject(instance) && typeof instance.item === 'string' && OBSOLETE_QUEST_ITEMS_V3.has(instance.item)) {
      changed = true;
      if (typeof instance.id === 'string') removed.add(instance.id);
      continue;
    }
    kept.push(instance);
  }
  if (!changed) return;
  bag.instances = kept;
  if (!removed.size) return;
  if (isObject(bag.pouches)) for (const cells of Object.values(bag.pouches)) clearCellReferences(cells, removed);
  clearCellReferences(bag.allCells, removed);
  if (isObject(bag.pinnedItems)) for (const row of Object.values(bag.pinnedItems)) clearCellReferences(row, removed);
  clearEquipmentReferences(bag.worn, removed);
  if (Array.isArray(bag.companionEquipment)) for (const pair of bag.companionEquipment) {
    if (Array.isArray(pair)) clearEquipmentReferences(pair[1], removed);
  }
  if (Array.isArray(bag.retiredEquipment)) for (const pair of bag.retiredEquipment) {
    if (Array.isArray(pair)) clearEquipmentReferences(pair[1], removed);
  }
  clearShortcutReferences(bag.shortcuts, removed);
}

/** 2 → 3：26 个主线任务换用新的推进目标；只清理清单里标记的任务专属物品。 */
export const saveMigrationV2ToV3: SaveMigration = {
  from: 2,
  to: 3,
  migrate(record) {
    const next = structuredClone(record);
    const session = isObject(next.session) ? next.session : undefined;
    if (session) {
      if (isObject(session.questBook)) migrateQuestBookV3(session.questBook);
      removeObsoleteQuestItems(session.bag);
    }
    return next;
  },
};

/** 3 → 4：内容引用清理后格式版本递增，存档结构不变。 */
export const saveMigrationV3ToV4: SaveMigration = {
  from: 3,
  to: 4,
  migrate(record) {
    return record;
  },
};

const RETIRED_PLACEMENT_IDS_V5: ReadonlySet<string> = new Set([
  'story-character-npc-58',
  'story-character-npc-2',
  'story-object-125-22',
]);

function isRetiredHandle(value: unknown): boolean {
  return typeof value === 'string'
    && value.startsWith(HANDLE_PREFIX)
    && RETIRED_PLACEMENT_IDS_V5.has(value.slice(HANDLE_PREFIX.length));
}

function isRetiredSceneActor(actor: unknown): boolean {
  if (!isObject(actor)) return false;
  if (isRetiredHandle(actor.id)) return true;
  if (isObject(actor.ref) && actor.ref.source === 'world' && typeof actor.ref.entityId === 'string'
    && RETIRED_PLACEMENT_IDS_V5.has(actor.ref.entityId)) return true;
  return isObject(actor.placement) && typeof actor.placement.entityId === 'string'
    && RETIRED_PLACEMENT_IDS_V5.has(actor.placement.entityId);
}

function filterInPlace<T>(items: unknown, shouldKeep: (item: T) => boolean): void {
  if (!Array.isArray(items)) return;
  const kept = (items as T[]).filter(shouldKeep);
  items.splice(0, items.length, ...kept);
}

function pruneRetiredEntities(entities: unknown): void {
  filterInPlace<unknown>(entities, entity =>
    !(isObject(entity) && typeof entity.id === 'string' && RETIRED_PLACEMENT_IDS_V5.has(entity.id)));
}

function pruneRetiredRemovalFlags(flags: unknown): void {
  filterInPlace<unknown>(flags, flag => {
    if (typeof flag !== 'string' || !flag.startsWith('[')) return true;
    try {
      const parsed: unknown = JSON.parse(flag);
      if (!Array.isArray(parsed)) return true;
      if (parsed[0] === 'removed-entity' && typeof parsed[1] === 'string' && RETIRED_PLACEMENT_IDS_V5.has(parsed[1])) return false;
      if (parsed[0] === 'removed-placement' && typeof parsed[2] === 'string' && RETIRED_PLACEMENT_IDS_V5.has(parsed[2])) return false;
    } catch {
      return true;
    }
    return true;
  });
}

function pruneRetiredScene(scene: unknown): void {
  if (!isObject(scene)) return;
  filterInPlace<unknown>(scene.actors, actor => !isRetiredSceneActor(actor));
  if (isObject(scene.visit)) pruneRetiredEntities(scene.visit.generatedEntities);
}

function pruneRetiredStage(stage: unknown): void {
  if (!isObject(stage)) return;
  pruneRetiredScene(stage.scene);
  if (Array.isArray(stage.scenes)) for (const scene of stage.scenes) pruneRetiredScene(scene);
  if (Array.isArray(stage.cast)) {
    for (const member of stage.cast) {
      if (isObject(member) && typeof member.worldEntityId === 'string' && RETIRED_PLACEMENT_IDS_V5.has(member.worldEntityId)) {
        delete member.worldEntityId;
      }
    }
  }
  filterInPlace<unknown>(stage.bindings, pair => !(Array.isArray(pair) && isRetiredHandle(pair[1])));
}

/** 4 → 5：清理已退役的边境关口过场误升格摆放及其持久/舞台残留引用。 */
export const saveMigrationV4ToV5: SaveMigration = {
  from: 4,
  to: 5,
  migrate(record) {
    const next = structuredClone(record);
    const session = isObject(next.session) ? next.session : undefined;
    const world = isObject(next.world) ? next.world : undefined;
    if (session && isObject(session.storyWorld)) {
      pruneRetiredEntities(session.storyWorld.entities);
      pruneRetiredRemovalFlags(session.storyWorld.flags);
    }
    if (world) {
      pruneRetiredEntities(world.generatedEntities);
      pruneRetiredScene(world.scene);
      if (isObject(world.triggerContacts)) {
        filterInPlace<unknown>(world.triggerContacts.characters,
          id => !(typeof id === 'string' && RETIRED_PLACEMENT_IDS_V5.has(id)));
      }
    }
    if (session && isObject(session.runtime)) {
      if (Array.isArray(session.runtime.runs)) {
        for (const run of session.runtime.runs) {
          if (isObject(run)) pruneRetiredStage(run.stage);
        }
      }
      filterInPlace<unknown>(session.runtime.pendingOccurrences, pending =>
        !(isObject(pending) && isObject(pending.occurrence) && typeof pending.occurrence.entity === 'string'
          && RETIRED_PLACEMENT_IDS_V5.has(pending.occurrence.entity)));
    }
    return next;
  },
};

const Q76_TRACE2_ID = 'q76-trace-2';
const Q76_TRACE2_CHEST_KEY = 'delos-cave-9172c82a:q76-trace-2';
const OLD_CHEST_ACTOR = 'treasure-box-a0caef88';
const STORY_BOX_ACTOR = 'treasure-box-5ea1dd1f';

function repairQ76Trace2Entities(entities: unknown): void {
  if (!Array.isArray(entities)) return;
  for (const entity of entities) {
    if (isObject(entity) && entity.id === Q76_TRACE2_ID && entity.actor === OLD_CHEST_ACTOR) {
      entity.actor = STORY_BOX_ACTOR;
    }
  }
}

function isQ76Trace2Actor(actor: JsonObject): boolean {
  if (actor.id === `${HANDLE_PREFIX}${Q76_TRACE2_ID}`) return true;
  return isObject(actor.ref) && actor.ref.source === 'world' && actor.ref.entityId === Q76_TRACE2_ID;
}

function repairQ76Trace2Scene(scene: unknown): void {
  if (!isObject(scene)) return;
  if (isObject(scene.visit)) repairQ76Trace2Entities(scene.visit.generatedEntities);
  if (!Array.isArray(scene.actors)) return;
  for (const actor of scene.actors) {
    if (!isObject(actor) || !isQ76Trace2Actor(actor) || actor.actor !== OLD_CHEST_ACTOR) continue;
    actor.actor = STORY_BOX_ACTOR;
    actor.visible = true;
    actor.alpha = 1;
    if (isObject(actor.appearance) && actor.appearance.id === OLD_CHEST_ACTOR) {
      delete actor.appearance;
    }
  }
}

/** 5 → 6：回收被普通宝箱误消费的 q76-trace-2 一次性开箱记录，并将残存旧宝箱外观迁到普通剧情箱子。 */
export const saveMigrationV5ToV6: SaveMigration = {
  from: 5,
  to: 6,
  migrate(record) {
    const next = structuredClone(record);
    const session = isObject(next.session) ? next.session : undefined;
    const world = isObject(next.world) ? next.world : undefined;
    if (session && isObject(session.chests)) {
      filterInPlace<unknown>(session.chests.consumed, key => key !== Q76_TRACE2_CHEST_KEY);
      filterInPlace<unknown>(session.chests.opened, key => key !== Q76_TRACE2_CHEST_KEY);
    }
    if (session && isObject(session.storyWorld)) {
      repairQ76Trace2Entities(session.storyWorld.entities);
    }
    if (world) {
      repairQ76Trace2Entities(world.generatedEntities);
      repairQ76Trace2Scene(world.scene);
    }
    if (session && isObject(session.runtime) && Array.isArray(session.runtime.runs)) {
      for (const run of session.runtime.runs) {
        if (!isObject(run) || !isObject(run.stage)) continue;
        repairQ76Trace2Scene(run.stage.scene);
        if (Array.isArray(run.stage.scenes)) {
          for (const scene of run.stage.scenes) repairQ76Trace2Scene(scene);
        }
      }
    }
    return next;
  },
};

/**
 * 6 → 7：quest-130 的目标从抓书交互改为击杀同类飞书。
 * 目标 id 与数量不变，旧档里的抓取计数按击杀计数沿用，其余结构原样透传。
 */
export const saveMigrationV6ToV7: SaveMigration = {
  from: 6,
  to: 7,
  migrate(record) {
    return record;
  },
};

const RETIRED_COMPLETE_SCRIPTS_V8: ReadonlySet<string> = new Set([
  'complete:quest-90',
  'complete:quest-198',
  'complete:quest-221',
  'complete:quest-293',
]);

function appendUniqueStrings(target: unknown[], additions: Iterable<string>): void {
  const existing = new Set(target.filter((entry): entry is string => typeof entry === 'string'));
  for (const value of additions) {
    if (existing.has(value)) continue;
    existing.add(value);
    target.push(value);
  }
}

function parseGoalCounts(value: unknown): Readonly<Record<string, number>> | undefined {
  if (!isObject(value)) return undefined;
  const counts: Record<string, number> = {};
  for (const [goalId, count] of Object.entries(value)) {
    if (typeof count === 'number' && Number.isFinite(count)) counts[goalId] = count;
  }
  return counts;
}

function migrateSessionV7ToV8(session: JsonObject): void {
  const flagsToAdd = new Set<string>();
  const eventsToAdd = new Set<string>();
  const wonEncounters = new Map<string, { definitionId: string; map: string }>();
  const pendingBattleOccurrences = new Map<string, V7ToV8PendingBattleOccurrence>();

  const questBook = isObject(session.questBook) ? session.questBook : undefined;
  if (questBook && Array.isArray(questBook.quests)) {
    const kept: unknown[] = [];
    for (const pair of questBook.quests) {
      if (Array.isArray(pair) && typeof pair[0] === 'string' && RETIRED_OFF_JOURNAL_BY_ID_V8.has(pair[0])) {
        const progress = isObject(pair[1]) ? pair[1] : undefined;
        const status = typeof progress?.status === 'string' ? progress.status : '';
        const effects = collectV7ToV8QuestEffects(pair[0], status, parseGoalCounts(progress?.goals));
        for (const flag of effects.setFlags) flagsToAdd.add(flag);
        for (const eventId of effects.completedEvents) eventsToAdd.add(eventId);
        for (const encounter of effects.wonEncounters) wonEncounters.set(encounter.definitionId, encounter);
        for (const pending of effects.pendingBattleOccurrences) pendingBattleOccurrences.set(pending.key, pending);
        continue;
      }
      kept.push(pair);
    }
    questBook.quests = kept;
  }
  if (questBook) {
    filterInPlace<unknown>(
      questBook.runningQuestIds,
      id => !(typeof id === 'string' && RETIRED_OFF_JOURNAL_BY_ID_V8.has(id)),
    );
  }
  filterInPlace<unknown>(
    session.receipts,
    receipt => !(isObject(receipt) && typeof receipt.quest === 'string' && RETIRED_OFF_JOURNAL_BY_ID_V8.has(receipt.quest)),
  );
  if (typeof session.trackedQuest === 'string' && RETIRED_OFF_JOURNAL_BY_ID_V8.has(session.trackedQuest)) {
    delete session.trackedQuest;
  }

  const activeEncounterIds = new Set<string>();
  const storyWorld = isObject(session.storyWorld) ? session.storyWorld : undefined;
  if (storyWorld) {
    if (flagsToAdd.size > 0) {
      const flags: unknown[] = Array.isArray(storyWorld.flags) ? storyWorld.flags : (storyWorld.flags = []);
      appendUniqueStrings(flags, flagsToAdd);
    }
    const existingEncounters = Array.isArray(storyWorld.encounters) ? storyWorld.encounters : undefined;
    const existingActiveOrWon = new Set<string>();
    if (existingEncounters) {
      for (const entry of existingEncounters) {
        if (!isObject(entry)) continue;
        if (entry.status === 'active') {
          if (typeof entry.id === 'string') { activeEncounterIds.add(entry.id); existingActiveOrWon.add(entry.id); }
          if (typeof entry.definitionId === 'string') { activeEncounterIds.add(entry.definitionId); existingActiveOrWon.add(entry.definitionId); }
        } else if (entry.status === 'won') {
          if (typeof entry.id === 'string') existingActiveOrWon.add(entry.id);
          if (typeof entry.definitionId === 'string') existingActiveOrWon.add(entry.definitionId);
        }
      }
    }
    if (wonEncounters.size > 0) {
      const encounters: unknown[] = existingEncounters ?? (storyWorld.encounters = []);
      for (const { definitionId, map } of wonEncounters.values()) {
        if (existingActiveOrWon.has(definitionId)) continue;
        existingActiveOrWon.add(definitionId);
        encounters.push({ id: definitionId, definitionId, map, status: 'won', spawns: [] });
      }
    }
  }

  const runtime = isObject(session.runtime) ? session.runtime : undefined;
  if (runtime) {
    filterInPlace<unknown>(
      runtime.runs,
      run => !(isObject(run) && isObject(run.cursor) && typeof run.cursor.script === 'string'
        && RETIRED_COMPLETE_SCRIPTS_V8.has(run.cursor.script)),
    );
    const activeRunEvents = new Set<string>();
    if (Array.isArray(runtime.runs)) {
      for (const run of runtime.runs) {
        if (isObject(run) && typeof run.eventId === 'string' && (run.status === 'running' || run.status === 'waiting')) {
          activeRunEvents.add(run.eventId);
        }
      }
    }
    const filteredEventsToAdd = [...eventsToAdd].filter(eventId => !activeRunEvents.has(eventId));
    if (filteredEventsToAdd.length > 0) {
      const completedEvents: unknown[] = Array.isArray(runtime.completedEvents)
        ? runtime.completedEvents
        : (runtime.completedEvents = []);
      appendUniqueStrings(completedEvents, filteredEventsToAdd);
    }
    const completedSet = new Set(
      (Array.isArray(runtime.completedEvents) ? runtime.completedEvents : [])
        .filter((entry): entry is string => typeof entry === 'string'),
    );
    if (Array.isArray(runtime.pendingOccurrences)) {
      filterInPlace<unknown>(runtime.pendingOccurrences, pending => {
        if (!isObject(pending) || !isObject(pending.occurrence)) return true;
        if (pending.occurrence.source === 'quest') {
          if (typeof pending.occurrence.key === 'string' && RETIRED_OFF_JOURNAL_BY_ID_V8.has(pending.occurrence.key)) {
            return false;
          }
          // v7 有 196 条 source: 'quest' 事件，v8 缩减到 115 条；重置索引避免 nextEventIndex 越界，已处理事件由 handledOccurrences 去重。
          pending.nextEventIndex = 0;
        }
        return true;
      });
    }
    if (pendingBattleOccurrences.size > 0) {
      const pendingList: unknown[] = Array.isArray(runtime.pendingOccurrences)
        ? runtime.pendingOccurrences
        : (runtime.pendingOccurrences = []);
      const existingPendingIds = new Set<string>();
      for (const entry of pendingList) {
        if (isObject(entry) && isObject(entry.occurrence) && typeof entry.occurrence.id === 'string') {
          existingPendingIds.add(entry.occurrence.id);
        }
      }
      for (const pending of pendingBattleOccurrences.values()) {
        if (completedSet.has(pending.eventId) || activeRunEvents.has(pending.eventId)) continue;
        if (pending.encounterId && activeEncounterIds.has(pending.encounterId)) continue;
        const occurrenceId = `migrate-v8:battle:${pending.key}`;
        if (existingPendingIds.has(occurrenceId)) continue;
        existingPendingIds.add(occurrenceId);
        pendingList.push({
          occurrence: {
            id: occurrenceId,
            source: 'battle',
            key: pending.key,
            sequence: 0,
            ...(pending.map ? { map: pending.map } : {}),
          },
          nextEventIndex: 0,
        });
      }
    }
  }
}

/**
 * 7 → 8：全部 135 条日志外任务退役为原生遭遇战、近身事件与语义标记。
 * 将旧档中的退役任务状态无损翻译到 `storyWorld.flags`、`storyWorld.encounters` 与 `runtime.completedEvents`，
 * 并从任务簿、收据与追踪槽中移除退役任务 ID。
 */
export const saveMigrationV7ToV8: SaveMigration = {
  from: 7,
  to: 8,
  migrate(record) {
    const next = structuredClone(record);
    if (isObject(next.session)) migrateSessionV7ToV8(next.session);
    return next;
  },
};

export const saveMigrationV8ToV9: SaveMigration = {
  from: 8,
  to: 9,
  migrate(record) {
    return migrateSaveRecordV8ToV9(record);
  },
};

export const saveMigrationV9ToV10: SaveMigration = {
  from: 9,
  to: 10,
  migrate(record) {
    return migrateSaveRecordV9ToV10(record);
  },
};

export const saveMigrationV10ToV11: SaveMigration = {
  from: 10,
  to: 11,
  migrate(record) {
    return migrateSaveRecordV10ToV11(record);
  },
};

export const saveMigrationV11ToV12: SaveMigration = {
  from: 11,
  to: 12,
  migrate(record) {
    return migrateSaveRecordV11ToV12(record);
  },
};

export const saveMigrationV12ToV13: SaveMigration = {
  from: 12,
  to: 13,
  migrate(record) {
    return migrateSaveRecordV12ToV13(record);
  },
};

export const saveMigrationV13ToV14: SaveMigration = {
  from: 13,
  to: 14,
  migrate(record) {
    return migrateSaveRecordV13ToV14(record);
  },
};

export const saveMigrationV14ToV15: SaveMigration = {
  from: 14,
  to: 15,
  migrate(record) {
    return migrateSaveRecordV14ToV15(record);
  },
};

export const saveMigrationV15ToV16: SaveMigration = {
  from: 15,
  to: 16,
  migrate(record) {
    return migrateSaveRecordV15ToV16(record);
  },
};

export function defineSaveMigrations(steps: readonly SaveMigration[]): SaveMigrationRegistry {
  const registry = new Map<number, SaveMigration>();
  for (const step of steps) {
    if (!Number.isSafeInteger(step.from) || step.from < FIRST_SAVE_FORMAT || step.to !== step.from + 1)
      throw new Error(`存档迁移步进无效：${step.from} → ${step.to}`);
    if (registry.has(step.from)) throw new Error(`存档迁移重复：${step.from}`);
    registry.set(step.from, step);
  }
  return registry;
}

export const SAVE_MIGRATIONS = defineSaveMigrations([
  saveMigrationV1ToV2,
  saveMigrationV2ToV3,
  saveMigrationV3ToV4,
  saveMigrationV4ToV5,
  saveMigrationV5ToV6,
  saveMigrationV6ToV7,
  saveMigrationV7ToV8,
  saveMigrationV8ToV9,
  saveMigrationV9ToV10,
  saveMigrationV10ToV11,
  saveMigrationV11ToV12,
  saveMigrationV12ToV13,
  saveMigrationV13ToV14,
  saveMigrationV14ToV15,
  saveMigrationV15ToV16,
]);

export function hasSaveMigrationChain(from: number, registry: SaveMigrationRegistry = SAVE_MIGRATIONS): boolean {
  let current = from;
  while (current < SAVE_FORMAT) {
    const step = registry.get(current);
    if (!step || step.to !== current + 1) return false;
    current = step.to;
  }
  return current === SAVE_FORMAT;
}

export function saveFormatStatus(format: unknown, registry: SaveMigrationRegistry = SAVE_MIGRATIONS): SaveFormatStatus {
  if (typeof format !== 'number' || !Number.isSafeInteger(format)) return 'unknown';
  if (format === SAVE_FORMAT) return 'ok';
  if (format > SAVE_FORMAT) return 'future';
  return format >= FIRST_SAVE_FORMAT && hasSaveMigrationChain(format, registry) ? 'migratable' : 'obsolete';
}

export function migrateSaveRecord(
  record: Record<string, unknown>,
  registry: SaveMigrationRegistry = SAVE_MIGRATIONS,
): SaveRecordMigration {
  const status = saveFormatStatus(record.format, registry);
  if (status === 'future') return { kind: 'future', reason: `存档版本 ${record.format} 比当前游戏新` };
  if (status === 'obsolete') return { kind: 'obsolete', reason: `存档版本 ${record.format} 过旧` };
  if (status === 'unknown') return { kind: 'unreadable', reason: '存档缺少有效版本' };
  if (status === 'ok') return { kind: 'ok', record };
  try {
    let migrated = structuredClone(record);
    let format = record.format as number;
    while (format < SAVE_FORMAT) {
      const step = registry.get(format);
      if (!step) return { kind: 'obsolete', reason: `存档版本 ${format} 缺少迁移` };
      const next = step.migrate(migrated);
      if (!isObject(next)) return { kind: 'unreadable', reason: '存档迁移返回无效记录' };
      migrated = next;
      format = step.to;
      migrated.format = format;
    }
    return { kind: 'ok', record: migrated };
  } catch {
    return { kind: 'unreadable', reason: `存档版本 ${record.format} 迁移失败` };
  }
}
