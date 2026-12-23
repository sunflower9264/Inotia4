import type { Session, SessionState } from './session.ts';
import { ENCOUNTER_RESULT_HISTORY_LIMIT, type StoryRuntimeSnapshot } from './story-runtime.ts';
import type { StoryWorldSnapshot } from './story-world.ts';

/** 检查点摘要：用于阵亡界面展示回退位置与记录时刻，不必深拷贝整份快照。 */
export interface CheckpointSummary {
  mapId: string;
  mapName: string;
  savedAt: number;
}

export interface CheckpointSnapshot<WorldState> {
  session: SessionState;
  summary: CheckpointSummary;
  world: WorldState;
}

type CheckpointSessionSource = Pick<Session, 'hasLivingMember' | 'capturePersistentState'>;

/** 检查点恢复时需要从当前会话继承的进度：已拔古剑与战后已结算的遭遇败退。 */
export type CheckpointProgressSource = Pick<Session, 'legendaryWeapons' | 'storyWorld' | 'runtimeState'>;

function occurrenceEventId(key: string): string | undefined {
  try {
    const value: unknown = JSON.parse(key);
    return Array.isArray(value) && typeof value[0] === 'string' ? value[0] : undefined;
  } catch {
    return undefined;
  }
}

/**
 * 把当前会话里已结算为 `lost`、但检查点里还没有的遭遇战结果并入检查点状态：
 * 检查点保留存活队伍与战前场景，同时写入败退遭遇本身、对应脚本完成记账与等待运行清退。
 */
function mergePreservedDefeatProgress(
  target: SessionState,
  currentWorld: StoryWorldSnapshot,
  currentRuntime: StoryRuntimeSnapshot,
): SessionState {
  const alreadyLost = new Set(target.storyWorld.encounters.filter(encounter => encounter.status === 'lost').map(encounter => encounter.id));
  const settled = currentWorld.encounters.filter(encounter =>
    encounter.status === 'lost'
    && !alreadyLost.has(encounter.id)
    && !target.storyWorld.encounters.some(existing => existing.id === encounter.id && existing.status === 'won'));
  if (!settled.length) return target;

  const settledIds = new Set(settled.map(encounter => encounter.id));
  const resolvedEventIds = new Set<string>();
  const removedRunIds = new Set<string>();
  for (const encounter of settled) {
    const run = currentRuntime.runs.find(candidate => encounter.id.startsWith(`${candidate.id}:`));
    if (!run) continue;
    removedRunIds.add(run.id);
    if (run.eventId && currentRuntime.completedEvents.includes(run.eventId)) resolvedEventIds.add(run.eventId);
  }

  const lostById = new Map(settled.map(encounter => [encounter.id, structuredClone(encounter)]));
  const encounters = target.storyWorld.encounters.map(encounter => lostById.get(encounter.id) ?? encounter);
  for (const encounter of lostById.values()) {
    if (!target.storyWorld.encounters.some(existing => existing.id === encounter.id)) encounters.push(encounter);
  }

  const runs = target.runtime.runs.filter(run =>
    !removedRunIds.has(run.id)
    && !(run.waiting && settledIds.has(run.waiting.encounter))
    && !(run.eventId && resolvedEventIds.has(run.eventId) && run.status !== 'completed'));

  const completedEvents = [...target.runtime.completedEvents];
  for (const eventId of resolvedEventIds) {
    if (!completedEvents.includes(eventId)) completedEvents.push(eventId);
  }

  const handledOccurrences = target.runtime.handledOccurrences.filter(([eventId]) => !resolvedEventIds.has(eventId));
  for (const eventId of resolvedEventIds) {
    for (const entry of currentRuntime.handledOccurrences) {
      if (entry[0] === eventId) handledOccurrences.push(entry);
    }
  }

  const occurrenceSequences = target.runtime.occurrenceSequences.filter(([key]) => {
    const eventId = occurrenceEventId(key);
    return !eventId || !resolvedEventIds.has(eventId);
  });
  for (const entry of currentRuntime.occurrenceSequences) {
    const eventId = occurrenceEventId(entry[0]);
    if (eventId && resolvedEventIds.has(eventId)) occurrenceSequences.push(entry);
  }

  const encounterResults = [...target.runtime.encounterResults];
  for (const resultId of currentRuntime.encounterResults) {
    if (!encounterResults.includes(resultId) && settled.some(encounter => resultId.includes(encounter.id))) {
      encounterResults.push(resultId);
    }
  }

  return {
    ...target,
    storyWorld: { ...target.storyWorld, encounters },
    runtime: {
      ...target.runtime,
      sequence: Math.max(target.runtime.sequence, currentRuntime.sequence),
      runs,
      completedEvents,
      handledOccurrences,
      encounterResults: encounterResults.slice(-ENCOUNTER_RESULT_HISTORY_LIMIT),
      occurrenceSequences,
    },
  };
}

/** 合并当前会话的存档级不可回滚进度（已拔出的古老武器与战后已结算的遭遇败退），避免阵亡回滚丢状态。 */
export function mergePreservedCheckpointProgress(
  target: SessionState,
  current?: Partial<CheckpointProgressSource>,
): SessionState {
  let merged = target;
  const currentUsed = current?.legendaryWeapons?.captureState().used ?? [];
  if (currentUsed.length) {
    const used = new Set<string>(merged.legendaryWeapons?.used ?? []);
    for (const key of currentUsed) used.add(key);
    merged = { ...merged, legendaryWeapons: { used: [...used].sort() } };
  }
  if (current?.storyWorld && current.runtimeState && merged.storyWorld && merged.runtime) {
    merged = mergePreservedDefeatProgress(merged, current.storyWorld.captureState(), current.runtimeState);
  }
  return merged;
}

/** 单格内存安全检查点：使用与持久存档一致的紧凑会话快照，只由世界侧提供可序列化现场。 */
export class SessionCheckpoint<WorldState = undefined> {
  private snapshot?: CheckpointSnapshot<WorldState>;
  get available(): boolean { return !!this.snapshot; }

  /** 检查点里是否至少有一名存活队员（零深拷贝快速校验）。 */
  get hasLivingParty(): boolean {
    return !!this.snapshot && hasLivingParty(this.snapshot.session);
  }
  get summary(): CheckpointSummary | undefined { return this.snapshot ? { ...this.snapshot.summary } : undefined; }
  peek(): CheckpointSnapshot<WorldState> | undefined { return this.snapshot ? structuredClone(this.snapshot) : undefined; }
  /** 装回一份先前 `peek()` 出来的快照；传 `undefined` 等价于清空。 */
  install(snapshot: CheckpointSnapshot<WorldState> | undefined): void {
    this.snapshot = snapshot ? structuredClone(snapshot) : undefined;
  }
  capture(session: CheckpointSessionSource, summary: CheckpointSummary, world: WorldState): boolean {
    if (!session.hasLivingMember) return false;
    const state = session.capturePersistentState();
    this.snapshot = { session: state, summary: { ...summary }, world };
    return true;
  }
  /** 把当前会话在检查点之后结算的不可回滚进度并入检查点，保留检查点里的存活队伍与现场。 */
  mergePreservedProgress(current?: Partial<CheckpointProgressSource>): boolean {
    if (!this.snapshot || !current) return false;
    const merged = mergePreservedCheckpointProgress(this.snapshot.session, current);
    if (merged === this.snapshot.session) return false;
    this.snapshot = { ...this.snapshot, session: merged };
    return true;
  }
  clear(): void { this.snapshot = undefined; }
}

/**
 * 检查点会话里上阵队伍是否至少还有一人活着。
 * 旧测试或损坏的局部快照没有血量的，按「无法判断」放行，让真正的存档校验去拒绝。
 */
export function hasLivingParty(state: SessionState | undefined): boolean {
  if (!state) return true;
  const heroHealth = state.hero?.health ?? state.player?.health;
  const party = state.party;
  if (!party) return heroHealth === undefined ? true : heroHealth > 0;
  const members = new Map(party.members.map(member => [member.id, member.health]));
  const living = party.slots.some(id => {
    if (!id) return false;
    if (id === 'player') return (heroHealth ?? 0) > 0;
    return (members.get(id) ?? 0) > 0;
  });
  return living || (heroHealth === undefined ? true : heroHealth > 0);
}
