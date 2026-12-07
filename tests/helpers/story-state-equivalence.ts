import type { ItemInstance } from '../../src/domain/items.ts';
import type { SessionState } from '../../src/domain/session-state-snapshot.ts';
import type { StoryEncounter, StoryEntityState } from '../../src/domain/story-world.ts';

/**
 * 剧情状态等价快照：只保留会改变玩家后续游玩的事实。
 * 不比较内部分配计数器（`serial` / `sequence` / `version`）、进图编号 `mapVisit`、
 * 背包格位排列与存档 ID、渲染快照和调试开关，因为它们不构成两项任务进度之间的语义差异。
 */

export type ComparableValue = null | boolean | number | string | ComparableValue[] | { [key: string]: ComparableValue };

export interface ComparableQuestProgress {
  status: string;
  cycle: number;
  completedCycles: number;
  goals: Record<string, number>;
}

export interface ComparableEntity {
  map?: string;
  actor?: string;
  characterId?: string;
  authority?: string;
  x?: number;
  y?: number;
  facing?: string;
  flip?: boolean;
  visible?: boolean;
  removed?: boolean;
  hint?: string;
}

export interface ComparableEncounter {
  definitionId?: string;
  map: string;
  mapFromStage?: boolean;
  status: string;
  spawns: { id: string; enemyId: string; x: number; y: number }[];
}

export interface ComparableEnemyRemoval {
  enemyId: string;
  map?: string;
  all: boolean;
}

export interface ComparableEnemyLocation {
  id: string;
  enemyId: string;
  map: string;
  x: number;
  y: number;
  respawn?: boolean;
}

export interface ComparableLocation {
  map: string;
  x: number;
  y: number;
  facing: string;
}

export interface ComparableParty {
  selected: string;
  slots: (string | null)[];
  rosterSlots: (string | null)[];
  sharedUnlockedSkills: string[];
  heroAiFrequency: [string, number][];
  members: Record<string, Record<string, ComparableValue>>;
}

export interface ComparableStoryState {
  quests: Record<string, ComparableQuestProgress>;
  runningQuestIds: Record<string, true>;
  completedEvents: Record<string, true>;
  encounterResults: Record<string, true>;
  handledOccurrences: Record<string, true>;
  pendingOccurrences: { occurrence: Record<string, ComparableValue>; nextEventIndex: number }[];
  storyWorld: {
    entities: Record<string, ComparableEntity>;
    flags: Record<string, true>;
    choices: Record<string, string>;
    encounters: Record<string, ComparableEncounter>;
    exits: Record<string, boolean>;
    enemyRemovals: ComparableEnemyRemoval[];
    enemyLocations: Record<string, ComparableEnemyLocation>;
    appearances: Record<string, string>;
    partyBuffs: { buff: string; strength: number }[];
    location: ComparableLocation | null;
  };
  bag: {
    items: ComparableValue[];
    worn: Record<string, ComparableValue>;
    companionEquipment: ComparableValue[];
    retiredEquipment: ComparableValue[];
    recipes: string[];
  };
  party: ComparableParty | null;
  hero: Record<string, ComparableValue> | null;
}

export interface ComparableQuestSubset {
  quests: Record<string, ComparableQuestProgress>;
  runningQuestIds: Record<string, true>;
}

export interface StoryStateDifference {
  path: string;
  expected: unknown;
  actual: unknown;
}

export interface StateCapturingSession {
  captureState(): SessionState;
}

const compareKeys = (left: string, right: string): number => (left < right ? -1 : left > right ? 1 : 0);

function keyed<T>(entries: Iterable<readonly [string, T]>): Record<string, T> {
  return Object.fromEntries([...entries].sort((left, right) => compareKeys(left[0], right[0])));
}

function marked(ids: Iterable<string>): Record<string, true> {
  return keyed([...ids].map(id => [id, true] as const));
}

function sortByJson<T>(values: Iterable<T>): T[] {
  return [...values].sort((left, right) => compareKeys(JSON.stringify(left), JSON.stringify(right)));
}

function stableObject(value: object): Record<string, ComparableValue> {
  const result: Record<string, ComparableValue> = {};
  for (const key of Object.keys(value).sort(compareKeys)) {
    const child = (value as Record<string, unknown>)[key];
    if (child !== undefined) result[key] = stableValue(child);
  }
  return result;
}

function stableValue(value: unknown): ComparableValue {
  if (value === null || typeof value !== 'object') return value as ComparableValue;
  if (Array.isArray(value)) return sortByJson(value.map(stableValue));
  return stableObject(value);
}

function comparableEntity(entity: StoryEntityState): ComparableEntity {
  const base: ComparableEntity = {
    map: entity.map,
    actor: entity.actor,
    characterId: entity.characterId,
    authority: entity.authority,
    removed: entity.removed,
    hint: entity.hint,
  };
  // 已永久/本次离场的实体是墓碑，玩家看不见它的坐标；只保留 id、地图与移除事实。
  if (entity.removed) return base;
  // 朝向只影响贴图方向，交互范围由 flip 与碰撞盒决定；不把朝向当成剧情进度差异。
  return {
    ...base,
    x: entity.x,
    y: entity.y,
    flip: entity.flip,
    visible: entity.visible,
  };
}

function comparableEncounter(encounter: StoryEncounter): ComparableEncounter {
  return {
    definitionId: encounter.definitionId,
    map: encounter.map,
    mapFromStage: encounter.mapFromStage,
    status: encounter.status,
    spawns: [...encounter.spawns]
      .map(spawn => ({ id: spawn.id, enemyId: spawn.enemyId, x: spawn.x, y: spawn.y }))
      .sort((left, right) => compareKeys(left.id, right.id)),
  };
}

function comparableItem(instance: ItemInstance): ComparableValue {
  const numbers = instance.numbers === undefined ? undefined : stableObject(instance.numbers);
  const result: Record<string, ComparableValue> = {
    item: instance.item,
    quantity: instance.quantity,
    enhancement: instance.enhancement,
    gems: [...instance.gems].sort(compareKeys),
  };
  if (instance.skill !== undefined) result.skill = instance.skill;
  if (instance.lootLevel !== undefined) result.lootLevel = instance.lootLevel;
  if (numbers !== undefined) result.numbers = numbers;
  return result;
}

function comparableParty(party: NonNullable<SessionState['party']>): ComparableParty {
  return {
    selected: party.selected,
    slots: [...party.slots],
    rosterSlots: [...party.rosterSlots],
    sharedUnlockedSkills: [...party.sharedUnlockedSkills].sort(compareKeys),
    heroAiFrequency: sortByJson(party.heroAiFrequency),
    members: keyed(party.members.map(member => [member.id, stableObject(member)] as const)),
  };
}

export function comparableStoryState(state: SessionState): ComparableStoryState {
  const world = state.storyWorld;
  return {
    quests: keyed(state.questBook.quests.map(([id, quest]) => [id, {
      status: quest.status,
      cycle: quest.cycle,
      completedCycles: quest.completedCycles,
      goals: { ...quest.goals },
    }] as const)),
    runningQuestIds: marked(state.questBook.runningQuestIds),
    completedEvents: marked(state.runtime.completedEvents),
    encounterResults: marked(state.runtime.encounterResults),
    handledOccurrences: marked(state.runtime.handledOccurrences.map(([occurrence, key]) => `${occurrence}::${key}`)),
    pendingOccurrences: sortByJson(state.runtime.pendingOccurrences.map(pending => {
      const occurrence: Record<string, ComparableValue> = { id: pending.occurrence.id, source: pending.occurrence.source };
      if (pending.occurrence.key !== undefined) occurrence.key = pending.occurrence.key;
      if (pending.occurrence.map !== undefined) occurrence.map = pending.occurrence.map;
      if (pending.occurrence.entity !== undefined) occurrence.entity = pending.occurrence.entity;
      return { occurrence, nextEventIndex: pending.nextEventIndex };
    })),
    storyWorld: {
      entities: keyed(world.entities.map(entity => [entity.id, comparableEntity(entity)] as const)),
      flags: marked(world.flags),
      choices: keyed(world.choices),
      encounters: keyed(world.encounters.map(encounter => [encounter.id, comparableEncounter(encounter)] as const)),
      exits: keyed(world.exits),
      enemyRemovals: sortByJson(world.enemyRemovals ?? []),
      enemyLocations: keyed((world.enemyLocations ?? []).map(location => [location.enemyId, {
        id: location.id,
        enemyId: location.enemyId,
        map: location.map,
        x: location.x,
        y: location.y,
        respawn: location.respawn,
      }] as const)),
      appearances: keyed(world.appearances ?? []),
      partyBuffs: sortByJson(world.partyBuffs ?? []),
      location: world.location === undefined ? null : {
        map: world.location.map,
        x: world.location.x,
        y: world.location.y,
        facing: world.location.facing,
      },
    },
    bag: {
      items: sortByJson(state.bag.instances.map(comparableItem)),
      worn: stableObject(state.bag.worn),
      companionEquipment: sortByJson(state.bag.companionEquipment.map(([id, equipment]) =>
        [id, stableObject(equipment)] as const)),
      retiredEquipment: sortByJson((state.bag.retiredEquipment ?? []).map(([id, equipment]) =>
        [id, stableObject(equipment)] as const)),
      recipes: [...state.bag.recipes].sort(compareKeys),
    },
    party: state.party === undefined ? null : comparableParty(state.party),
    hero: state.hero === undefined ? null : stableObject(state.hero),
  };
}

/** 只取某些任务及其进行中标记，用于断言跳转没有重置无关任务。 */
export function comparableQuestSubset(state: ComparableStoryState, questIds: readonly string[]): ComparableQuestSubset {
  const ids = [...questIds].sort(compareKeys);
  return {
    quests: Object.fromEntries(ids.flatMap(id => state.quests[id] === undefined ? [] : [[id, state.quests[id]] as const])),
    runningQuestIds: Object.fromEntries(ids.flatMap(id => state.runningQuestIds[id] ? [[id, true] as const] : [])),
  };
}

export function compareStoryStates(expected: unknown, actual: unknown): StoryStateDifference | null {
  return firstDifference(expected, actual, 'state');
}

export function compareSessions(expected: StateCapturingSession, actual: StateCapturingSession): StoryStateDifference | null {
  return compareStoryStates(comparableStoryState(expected.captureState()), comparableStoryState(actual.captureState()));
}

function firstDifference(expected: unknown, actual: unknown, path: string): StoryStateDifference | null {
  if (Object.is(expected, actual)) return null;
  if (expected === null || actual === null || typeof expected !== 'object' || typeof actual !== 'object') {
    return { path, expected, actual };
  }
  if (Array.isArray(expected) || Array.isArray(actual)) {
    if (!Array.isArray(expected) || !Array.isArray(actual)) return { path, expected, actual };
    const length = Math.max(expected.length, actual.length);
    for (let index = 0; index < length; index++) {
      const difference = firstDifference(expected[index], actual[index], `${path}[${index}]`);
      if (difference) return difference;
    }
    return null;
  }
  const left = expected as Record<string, unknown>;
  const right = actual as Record<string, unknown>;
  // 按快照构造顺序比较：任务状态先于背包和世界细节，读者先看到最关键的差异。
  const keys = [...Object.keys(left), ...Object.keys(right).filter(key => !(key in left))];
  for (const key of keys) {
    const difference = firstDifference(left[key], right[key], `${path}[${JSON.stringify(key)}]`);
    if (difference) return difference;
  }
  return null;
}

function formatValue(value: unknown): string {
  if (value === undefined) return '（不存在）';
  const text = JSON.stringify(value);
  if (text === undefined) return String(value);
  return text.length > 240 ? text.slice(0, 240) + '…' : text;
}

export function describeStoryStateDifference(
  difference: StoryStateDifference | null,
  expectedLabel = 'expected',
  actualLabel = 'actual',
): string {
  if (!difference) return '状态等价：没有发现差异';
  return [
    `第一处状态差异：${difference.path}`,
    `  ${expectedLabel}：${formatValue(difference.expected)}`,
    `  ${actualLabel}：${formatValue(difference.actual)}`,
  ].join('\n');
}
