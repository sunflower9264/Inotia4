import { readFileSync } from 'node:fs';
import {
  parseBattle,
  parseCampaign,
  parseCharacterStats,
  parseCompanions,
  parseItemCatalog,
  parseShops,
  parseStoryClasses,
  parseWorld,
} from '../../src/application/content-validation.ts';
import type { BattleCatalog } from '../../src/domain/battle.ts';
import type { Campaign, CampaignQuest } from '../../src/domain/campaign.ts';
import type { CharacterStatsCatalog } from '../../src/domain/character-stats.ts';
import type { WorldIndex, WorldMap } from '../../src/domain/content.ts';
import { parseDrops, type DropCatalog } from '../../src/domain/drops.ts';
import type { ItemCatalog } from '../../src/domain/items.ts';
import type { CompanionCatalog } from '../../src/domain/party.ts';
import type { ShopCatalog } from '../../src/domain/shop.ts';
import { parseSprings, type SpringCatalog } from '../../src/domain/springs.ts';
import type { StoryClassCatalog } from '../../src/domain/story-class.ts';
import type { StoryPlace } from '../../src/domain/story-graph.ts';

export interface OfficialQuestContent {
  campaign: Campaign;
  world: WorldIndex;
  maps: ReadonlyMap<string, WorldMap>;
  items: ItemCatalog;
  stats: CharacterStatsCatalog;
  battle: BattleCatalog;
  storyClasses: StoryClassCatalog;
  companions: CompanionCatalog;
  drops: DropCatalog;
  springs: SpringCatalog;
  shops?: ShopCatalog;
  shopActors?: ReadonlySet<string>;
}

/** 旧测试仍使用的别名，迁移完成后随旧底座一起删除。 */
export type QuestHarnessContent = OfficialQuestContent;

let cachedOfficialContent: OfficialQuestContent | undefined;

/** 读取并校验一次正式内容，供静态契约、段场景与机制测试共享只读副本。 */
export function loadOfficialQuestContent(): OfficialQuestContent {
  if (cachedOfficialContent) return cachedOfficialContent;
  const read = (name: string) =>
    JSON.parse(readFileSync(new URL(`../../public/content/${name}.json`, import.meta.url), 'utf8'));
  const campaign = parseCampaign(read('campaign'));
  const world = parseWorld(read('world'));
  const items = parseItemCatalog(read('items'));
  const stats = parseCharacterStats(read('character-stats'));
  const battle = parseBattle(read('battle'));
  const storyClasses = parseStoryClasses(read('story-classes'));
  const companions = parseCompanions(read('companions'));
  const drops = parseDrops(read('drops'), items, battle.enemies.map(enemy => enemy.id));
  const springs = parseSprings(read('springs'));
  const shops = parseShops(read('shops'));
  const shopActors = new Set(Object.keys(shops.shops));
  const maps = new Map<string, WorldMap>(world.maps.map(ref => [ref.id, read(`maps/${ref.id}`) as WorldMap]));
  cachedOfficialContent = { campaign, world, maps, items, stats, battle, storyClasses, companions, drops, springs, shops, shopActors };
  return cachedOfficialContent;
}

export function placesToMaps(place: StoryPlace | undefined): string[] {
  if (!place) return [];
  if (place.type === 'fixed') return [place.map];
  if (place.type === 'alternatives') return place.spots.map(spot => spot.map);
  return [];
}

export function questOf(campaign: Campaign, questId: string): CampaignQuest | undefined {
  return campaign.quests.find(quest => quest.id === questId);
}
