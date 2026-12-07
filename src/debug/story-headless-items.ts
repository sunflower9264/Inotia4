import type { CampaignQuest } from '../domain/campaign.ts';
import type { CharacterStatsCatalog } from '../domain/character-stats.ts';
import { groundLootFor } from '../domain/ground-loot.ts';
import type { ItemCatalog } from '../domain/items.ts';
import type { Session } from '../domain/session.ts';
import { Storefront, type ShopCatalog } from '../domain/shop.ts';
import type { HeadlessIndexes } from './story-headless-content.ts';

/** 正在进行的任务是否还缺这个物品；背包满时用它决定要不要为任务物品腾出格子。 */
export function itemNeededByRunningQuest(
  indexes: HeadlessIndexes,
  items: ItemCatalog,
  session: Session,
  itemId: string,
): boolean {
  if (items.items[itemId]?.category === 'quest') return true;
  return session.questBook.runningQuestIds.some(questId => {
    const quest = indexes.questById.get(questId);
    return !!quest && (
      quest.goals.some(goal => (goal.kind === 'item' || goal.kind === 'recruit') && goal.target === itemId)
      || !!quest.handoverItems?.some(handover => handover.item === itemId)
    );
  });
}

/** 捕捉目标耗尽时离开再进入地图，让普通地图怪按正式重进规则刷新。 */
export function locateEnemyWithMapReset<T>(
  locate: () => T | undefined,
  spawnMaps: readonly string[],
  mapIds: Iterable<string>,
  travelTo: (mapId: string) => void,
): T | undefined {
  const found = locate();
  if (found) return found;
  const all = [...mapIds];
  for (const mapId of spawnMaps) {
    if (!all.includes(mapId)) continue;
    const other = all.find(id => id !== mapId);
    if (!other) continue;
    travelTo(other);
    travelTo(mapId);
    const retried = locate();
    if (retried) return retried;
  }
  return undefined;
}

/** 拾取地图上的全部地面掉落；任务物品不受背包格数限制。 */
export function collectGroundLoot(session: Session, mapId: string, needed: (itemId: string) => boolean): number {
  const store = groundLootFor(session);
  const picked = store.collectAll(mapId, reward => {
    if (reward.kind === 'money') {
      session.gainMoney(reward.amount);
      return true;
    }
    if (!needed(reward.item) && session.bag.entries.length >= 10) return false;
    return reward.instance ? session.bag.receiveDrop(reward.instance) : session.bag.add(reward.item, reward.quantity);
  });
  if (picked.length > 0) {
    session.questItemGenerators.collected(picked.map(drop => drop.id), session.combatTick);
    session.emit();
  }
  return picked.length;
}

/** 无头驱动器补齐任务物品时需要的会话能力；只暴露正式游戏已有的读与移动入口。 */
export interface QuestItemSourceHost {
  readonly indexes: HeadlessIndexes;
  readonly session: Session;
  readonly shops: ShopCatalog | undefined;
  readonly items: ItemCatalog;
  readonly stats: CharacterStatsCatalog;
  travelTo(mapId: string): void;
  settle(): Promise<void>;
  collectLoot(mapId: string): void;
  locateEntity(actorOrId: string): { mapId: string } | undefined;
  /** 把无头推进里不得不做的补足动作写进 GM 返回原因，不静默改状态。 */
  warn(message: string): void;
}

/** 地图采集点按“进入地图 → 推进生成帧 → 拾取地面掉落”的正式路径取物。 */
export async function harvestQuestItemSpawns(
  host: QuestItemSourceHost,
  quest: CampaignQuest,
  itemId: string,
  quantity: number,
  activeMaps: readonly string[],
  settled: () => boolean,
): Promise<void> {
  const { session, indexes } = host;
  const spawns = indexes.questItemSpawnsByQuestItem.get(`${quest.id}\0${itemId}`)
    ?? indexes.questItemSpawnsByItem.get(itemId)
    ?? [];
  if (spawns.length === 0) return;
  const mapOrder = [...new Set([
    ...activeMaps.filter(mapId => spawns.some(entry => entry.mapId === mapId)),
    ...spawns.map(entry => entry.mapId),
  ])];
  for (const mapId of mapOrder) {
    if (session.itemCount(itemId) >= quantity || settled()) return;
    host.travelTo(mapId);
    await host.settle();
    let guard = 0;
    while (session.itemCount(itemId) < quantity && !settled() && guard++ < quantity * 4 + 6) {
      session.advanceCombatFrames(6_000, () => {});
      host.collectLoot(mapId);
      await host.settle();
    }
  }
}

/** 商店按正式货架与购买流程取物；金币不足时按 E2E 口径补足（无头推进不模拟赚钱过程）。 */
export async function buyQuestItemFromShops(
  host: QuestItemSourceHost,
  itemId: string,
  quantity: number,
  settled: () => boolean,
): Promise<void> {
  const { shops, items, session } = host;
  if (!shops) return;
  const item = items.items[itemId];
  for (const [shopId, definition] of Object.entries(shops.shops)) {
    if (session.itemCount(itemId) >= quantity || settled()) return;
    const sellsFixed = definition.fixedStock.includes(itemId);
    const sellsByRule = !!item?.storeListed && definition.stockRules.some(rule =>
      rule.kind === 'level-range'
      && definition.categories.includes(item.kind)
      && item.level >= rule.minimumLevel
      && item.level <= rule.maximumLevel);
    if (!sellsFixed && !sellsByRule) continue;
    const located = host.locateEntity(shopId);
    if (!located) continue;
    host.travelTo(located.mapId);
    await host.settle();
    const storefront = new Storefront(shops, items, host.stats, session, shopId, located.mapId, () => 0);
    if (sellsByRule && item) storefront.selectCategory(item.kind);
    while (session.itemCount(itemId) < quantity && !settled()) {
      const offer = storefront.offers.find(entry => entry.instance.item === itemId && !entry.sold);
      if (!offer) break;
      const price = storefront.buyPrice(offer.id);
      if (session.money < price) {
        const shortage = price - session.money;
        session.gainMoney(shortage);
        host.warn(`为购买任务物品 ${itemId} 补足金币 ${shortage}。`);
      }
      storefront.buy(offer.id, 1);
      await host.settle();
    }
  }
}
