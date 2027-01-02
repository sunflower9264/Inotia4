import { readFileSync } from 'node:fs';
import type { BattleCatalog } from '../../src/domain/battle.ts';
import type { Campaign } from '../../src/domain/campaign.ts';
import type { CharacterStatsCatalog } from '../../src/domain/character-stats.ts';
import type { CompanionCatalog } from '../../src/domain/party.ts';
import type { DropCatalog } from '../../src/domain/drops.ts';
import type { ItemCatalog } from '../../src/domain/items.ts';
import type { WardrobeCatalog } from '../../src/domain/wardrobe.ts';

const contentCache = new Map<string, unknown>();

export function loadContentCatalog<T>(name: string): T {
  const existing = contentCache.get(name);
  if (existing !== undefined) return existing as T;
  const parsed = JSON.parse(readFileSync(new URL(`../../public/content/${name}.json`, import.meta.url), 'utf8')) as T;
  contentCache.set(name, parsed);
  return parsed;
}

export const loadBattleCatalog = () => loadContentCatalog<BattleCatalog>('battle');
export const loadItemCatalog = () => loadContentCatalog<ItemCatalog>('items');
export const loadWardrobeCatalog = () => loadContentCatalog<WardrobeCatalog>('wardrobe');
export const loadCharacterStatsCatalog = () => loadContentCatalog<CharacterStatsCatalog>('character-stats');
export const loadCampaignCatalog = () => loadContentCatalog<Campaign>('campaign');
export const loadCompanionCatalog = () => loadContentCatalog<CompanionCatalog>('companions');
export const loadDropCatalog = () => loadContentCatalog<DropCatalog>('drops');
