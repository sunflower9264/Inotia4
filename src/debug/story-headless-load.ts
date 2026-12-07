import type { BattleCatalog } from '../domain/battle.ts';
import type { Campaign } from '../domain/campaign.ts';
import type { CharacterStatsCatalog } from '../domain/character-stats.ts';
import type { WorldIndex, WorldMap } from '../domain/content.ts';
import { parseDrops } from '../domain/drops.ts';
import type { ItemCatalog } from '../domain/items.ts';
import type { CompanionCatalog } from '../domain/party.ts';
import type { ShopCatalog } from '../domain/shop.ts';
import type { SpringCatalog } from '../domain/springs.ts';
import type { StoryClassCatalog } from '../domain/story-class.ts';
import type { HeadlessStoryContent } from './story-headless.ts';
import {
  collectStoryHeadlessMapIds,
  collectStoryHeadlessSpawnNeeds,
} from './story-headless-content.ts';

/** 无头推进按任务加载内容所需的最小读取面；正式装配传入 `ContentLoader`，测试传入内存内容。 */
export interface StoryHeadlessContentSource {
  drops(signal?: AbortSignal): Promise<unknown>;
  springs(signal?: AbortSignal): Promise<SpringCatalog>;
  map(file: string, signal?: AbortSignal): Promise<WorldMap>;
}

export interface StoryHeadlessContentLoadInput {
  readonly campaign: Campaign;
  readonly world: WorldIndex;
  readonly source: StoryHeadlessContentSource;
  readonly items: ItemCatalog;
  readonly stats: CharacterStatsCatalog;
  readonly battle: BattleCatalog;
  readonly storyClasses: StoryClassCatalog;
  readonly companions: CompanionCatalog;
  readonly shops?: ShopCatalog;
  readonly currentMap?: string;
  readonly signal?: AbortSignal;
}

const MAP_LOAD_BATCH = 16;

/**
 * 按任务链加载无头推进内容。
 *
 * 只靠 campaign 推导出的地图集合覆盖不到纯地图刷怪与任务物品生成点，因此这里扫描每张地图的
 * spawn 表，只保留任务链会消费的敌人/物品所在地图和结构必需地图。地图文件要全读一遍才能知道
 * spawn 表内容；416 张 JSON 共约 5.6 MB，Node 磁盘读取和解析实测约 160 ms，返回给推进引擎的
 * `maps` 仍是子集，避免把全部地图带进会话。
 */
export async function loadStoryHeadlessContent(
  input: StoryHeadlessContentLoadInput,
  questId: string,
): Promise<HeadlessStoryContent> {
  const { campaign, world, source, items, battle, signal } = input;
  const [dropsRaw, springs] = await Promise.all([source.drops(signal), source.springs(signal)]);
  const drops = parseDrops(dropsRaw, items, battle.enemies.map(enemy => enemy.id));
  const references = new Map(world.maps.map(entry => [entry.id, entry] as const));

  const required = new Set(collectStoryHeadlessMapIds(campaign, questId));
  if (input.currentMap) required.add(input.currentMap);
  const needs = collectStoryHeadlessSpawnNeeds(campaign, questId);
  for (const placement of campaign.enemyPlacements ?? []) {
    if (needs.enemyIds.has(placement.enemyId)) required.add(placement.map);
  }
  const missing = [...required].filter(id => !references.has(id));
  if (missing.length > 0) throw new Error(`剧情无头推进缺少地图引用：${missing.join('、')}`);

  for (const [enemyId, rules] of Object.entries(drops.questItems)) {
    if (rules.some(rule => needs.itemIds.has(rule.item))) needs.enemyIds.add(enemyId);
  }

  const maps = new Map<string, WorldMap>();
  for (let start = 0; start < world.maps.length; start += MAP_LOAD_BATCH) {
    const batch = world.maps.slice(start, start + MAP_LOAD_BATCH);
    const loaded = await Promise.all(batch.map(async reference =>
      [reference.id, await source.map(reference.file, signal)] as const));
    for (const [id, map] of loaded) {
      if (required.has(id)
        || (map.enemySpawns ?? []).some(spawn => needs.enemyIds.has(spawn.enemyId))
        || (map.questItemSpawns ?? []).some(spawn => needs.itemIds.has(spawn.item))) {
        maps.set(id, map);
      }
    }
  }

  return {
    campaign,
    world,
    maps,
    items,
    stats: input.stats,
    battle,
    storyClasses: input.storyClasses,
    companions: input.companions,
    drops,
    springs,
    shops: input.shops,
  };
}
