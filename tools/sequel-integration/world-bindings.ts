import type { BattleCatalog } from '../../src/domain/battle.ts';
import type { ClipName, Facing, StoryCondition, WorldIndex } from '../../src/domain/content.ts';
import { blockedNormalAcquisitionIds, type ItemCatalog } from '../../src/domain/items.ts';
import {
  BOND_AXIS_TAGS,
  DARKNESS_AXIS_TAGS,
  HUMANITY_AXIS_TAGS,
  MILESTONE_CLASS_REWARDS,
  QUEST_ORDER_POOL_KEY,
  SEQUEL_COMBAT_QUEST_ORDERS,
  SEQUEL_ENCOUNTER_POOLS,
  SEQUEL_LOCATION_MAP_OVERRIDES,
  SEQUEL_SPEAKER_ACTORS,
  type EncounterEnemyEntry,
  type MilestoneTier,
  type ResolvedSpeakerActor,
  type WeightedTag,
} from './world-binding-tables.ts';

export { SEQUEL_COMBAT_QUEST_ORDERS, type MilestoneTier };

const SEQUEL_FLAG_PREFIX = 'story:sequel:';
const REQUIRED_IDLE_FACINGS: readonly Facing[] = ['north', 'south', 'east', 'west'];

export function sequelFlag(tag: string): string {
  const normalized = tag.trim().replaceAll('_', '-');
  return normalized.startsWith(SEQUEL_FLAG_PREFIX)
    ? normalized
    : `${SEQUEL_FLAG_PREFIX}${normalized}`;
}

function buildAxisFlags(entries: readonly WeightedTag[]): { flag: string; weight: number }[] {
  return entries.map(({ tag, weight }) => ({ flag: sequelFlag(tag), weight }));
}

export function humanityAtLeast(atLeast: number): StoryCondition {
  return { type: 'flag-count', flags: buildAxisFlags(HUMANITY_AXIS_TAGS), atLeast, label: '人心' };
}

export function humanityAtMost(atMost: number): StoryCondition {
  return { type: 'flag-count', flags: buildAxisFlags(HUMANITY_AXIS_TAGS), atMost, label: '人心' };
}

export function bondAtLeast(atLeast: number): StoryCondition {
  return { type: 'flag-count', flags: buildAxisFlags(BOND_AXIS_TAGS), atLeast, label: '情义' };
}

export function bondAtMost(atMost: number): StoryCondition {
  return { type: 'flag-count', flags: buildAxisFlags(BOND_AXIS_TAGS), atMost, label: '情义' };
}

export function darknessAtLeast(atLeast: number): StoryCondition {
  return { type: 'flag-count', flags: buildAxisFlags(DARKNESS_AXIS_TAGS), atLeast, label: '暗蚀' };
}

export function getSpeakerFromCastName(castEntry: string): string {
  return castEntry
    .trim()
    .replace(/[（(][^）)]*[）)]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

interface EncounterSpec {
  readonly kind: 'mob' | 'elite' | 'boss';
  readonly entries: readonly EncounterEnemyEntry[];
  readonly spawns: readonly string[];
}

export interface WorldBindings {
  resolveMapId(locationName: string): string;
  resolveSpeakerActor(speaker: string): ResolvedSpeakerActor;
  resolveEncounterSpec(questOrder: number, title: string, gameplayType: string): EncounterSpec;
}

function assertValidWorldActor(
  speaker: string,
  resolved: ResolvedSpeakerActor,
  world: WorldIndex,
): ResolvedSpeakerActor {
  const actorDef = world.actors[resolved.actor];
  if (!actorDef) {
    throw new Error(`续篇角色「${speaker}」映射的 actor "${resolved.actor}" 不存在于 world.json`);
  }
  for (const facing of REQUIRED_IDLE_FACINGS) {
    const clip: ClipName = `idle-${facing}`;
    if (!actorDef.clips[clip]) {
      throw new Error(
        `续篇角色「${speaker}」映射的 actor "${resolved.actor}" 缺少必需的四向待机动画 ${clip}`,
      );
    }
  }
  if (resolved.portrait !== null && !world.portraits[resolved.portrait]) {
    throw new Error(`续篇角色「${speaker}」映射的立绘 "${resolved.portrait}" 不存在于 world.json`);
  }
  return resolved;
}

export function createWorldBindings(world: WorldIndex, battle: BattleCatalog): WorldBindings {
  const byName = new Map<string, string[]>();
  const byId = new Set<string>();
  for (const ref of world.maps) {
    byId.add(ref.id);
    const list = byName.get(ref.name);
    if (list) list.push(ref.id);
    else byName.set(ref.name, [ref.id]);
  }

  const validEnemyIds = new Set<string>();
  for (const enemy of battle.enemies) {
    if (!enemy.displayOnlyReason) validEnemyIds.add(enemy.id);
  }

  function resolveMapId(locationName: string): string {
    const trimmed = locationName.trim();
    const override = SEQUEL_LOCATION_MAP_OVERRIDES[trimmed];
    if (override) {
      if (!byId.has(override)) {
        throw new Error(`续篇场景「${locationName}」绑定的地图 ID "${override}" 不存在于 world.json`);
      }
      return override;
    }
    const matches = byName.get(trimmed);
    if (matches && matches.length === 1) return matches[0]!;
    if (matches && matches.length > 1) {
      throw new Error(
        `续篇场景「${locationName}」在 world.json 中对应多个同名地图（${matches.join(', ')}），请添加显式映射`,
      );
    }
    if (byId.has(trimmed)) return trimmed;
    throw new Error(`无法将续篇场景「${locationName}」解析为 world.json 中的有效地图 ID`);
  }

  function resolveSpeakerActor(speaker: string): ResolvedSpeakerActor {
    const canonical = getSpeakerFromCastName(speaker);
    const mapped = SEQUEL_SPEAKER_ACTORS[canonical];
    if (!mapped) {
      throw new Error(`续篇角色「${speaker}」（规范名「${canonical}」）缺少 world.json 演员绑定`);
    }
    return assertValidWorldActor(speaker, mapped, world);
  }

  function resolveEncounterSpec(questOrder: number, title: string, gameplayType: string): EncounterSpec {
    const poolKey = QUEST_ORDER_POOL_KEY[questOrder];
    if (!poolKey) {
      throw new Error(
        `续篇任务 #${questOrder}「${title}」（${gameplayType}）未在 QUEST_ORDER_POOL_KEY 中配置遭遇战池`,
      );
    }
    const template = SEQUEL_ENCOUNTER_POOLS[poolKey];
    if (!template) {
      throw new Error(`续篇任务 #${questOrder}「${title}」未找到遭遇战池 "${poolKey}"`);
    }
    const spawns: string[] = [];
    for (const entry of template.entries) {
      if (!validEnemyIds.has(entry.enemyId)) {
        throw new Error(
          `续篇任务 #${questOrder}「${title}」遭遇战引用了不存在或不可战斗的敌人 "${entry.enemyId}"`,
        );
      }
      for (let i = 0; i < entry.count; i++) spawns.push(entry.enemyId);
    }
    return { kind: template.kind, entries: template.entries, spawns };
  }

  return { resolveMapId, resolveSpeakerActor, resolveEncounterSpec };
}

interface ClassRewardEntry {
  readonly item: string;
  readonly quantity: number;
  readonly classIds: string[];
}

export function getMilestoneClassRewards(tier: MilestoneTier, items: ItemCatalog): ClassRewardEntry[] {
  const tierTable = MILESTONE_CLASS_REWARDS[tier];
  const blockedNormal = blockedNormalAcquisitionIds(items);
  const playableClasses = Object.keys(items.classSkills);
  const results: ClassRewardEntry[] = [];

  for (const classId of playableClasses) {
    const itemId = tierTable[classId];
    if (!itemId) {
      throw new Error(`续篇里程碑 Tier ${tier} 缺少职业 "${classId}" 的奖励配置`);
    }
    const def = items.items[itemId];
    if (!def) {
      throw new Error(`续篇里程碑 Tier ${tier} 职业 "${classId}" 奖励物品 "${itemId}" 不存在于 items.json`);
    }
    if (blockedNormal.has(itemId)) {
      throw new Error(`续篇里程碑 Tier ${tier} 奖励物品 "${itemId}" 属于不可正常获取的保留/剧情装备`);
    }
    if (!def.equipment) {
      throw new Error(`续篇里程碑 Tier ${tier} 奖励物品 "${itemId}" 不是装备`);
    }
    if (def.equipment.locked) {
      throw new Error(`续篇里程碑 Tier ${tier} 奖励装备 "${itemId}" 为锁定装备`);
    }
    if (!def.equipment.classes.includes(classId)) {
      throw new Error(`续篇里程碑 Tier ${tier} 奖励装备 "${itemId}" 不可被职业 "${classId}" 穿戴`);
    }
    results.push({ item: itemId, quantity: 1, classIds: [classId] });
  }
  return results;
}
