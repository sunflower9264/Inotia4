import { FIRST_SAVE_FORMAT, SAVE_FORMAT, type SaveFormatStatus } from './save-format.ts';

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

export const SAVE_MIGRATIONS = defineSaveMigrations([saveMigrationV1ToV2]);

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
