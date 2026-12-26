import fs from 'node:fs';
import { parseCharacterStats } from '../../src/application/content-validation.ts';
import type { Campaign } from '../../src/domain/campaign.ts';
import type { CharacterStatsCatalog } from '../../src/domain/character-stats.ts';
import type { ActorDefinition, EntityPlacement, WorldIndex, WorldMap } from '../../src/domain/content.ts';
import type { DropCatalog } from '../../src/domain/drops.ts';
import type { ItemCatalog, ItemDefinition } from '../../src/domain/items.ts';
import type { SpringCatalog } from '../../src/domain/springs.ts';

export function makeTestActor(id: string, extra: Partial<ActorDefinition> = {}): ActorDefinition {
  const idle = (facing: string) => ({
    frameWidth: 16,
    frameHeight: 16,
    frames: 1,
    originX: 0.5,
    originY: 1,
    frameRate: 6,
    mirrorX: false,
    layers: [{ key: `${id}-${facing}`, file: '', blend: 'normal' as const }],
  });
  return {
    id,
    name: id,
    description: '',
    portrait: null,
    collision: { x: -8, y: -8, width: 16, height: 16 },
    clips: { 'idle-south': idle('south'), 'idle-east': idle('east'), 'idle-west': idle('west'), 'idle-north': idle('north') },
    ...extra,
  };
}

export function makeTestItem(id: string): ItemDefinition {
  return {
    name: id,
    description: id,
    category: 'quest',
    icon: '',
    groundSprite: { file: '', width: 16, height: 16, anchorX: 0.5, anchorY: 1 },
    kind: 'quest',
    typeName: '任务物品',
    stackable: true,
    discardable: false,
    shortcut: false,
    level: 1,
    basePrice: 1,
    storeListed: false,
  };
}

export function makeTestItemCatalog(ids: readonly string[] = ['quest-gem']): ItemCatalog {
  return {
    items: Object.fromEntries(ids.map(id => [id, makeTestItem(id)])),
    startingEquipment: {},
    startingInventory: [],
    startingShortcut: '',
    dualWieldClasses: [],
    merchantItems: [],
    classSkills: { vanguard: [] },
    recipes: {},
  };
}

export function makeTestCampaign(patch: Partial<Campaign> = {}): Campaign {
  return {
    version: 2,
    contentVersion: 1,
    start: { map: 'arena', x: 64, y: 64, actor: 'hero', facing: 'south', script: 'intro' },
    scripts: {
      intro: { entry: 'n1', nodes: [{ id: 'n1', presentation: [], commands: [], exit: { type: 'end' } }] },
    },
    events: [],
    quests: [],
    questGroups: [],
    placements: [],
    ...patch,
  };
}

export function makeTestMap(id: string, patch: Partial<WorldMap> = {}): WorldMap {
  return {
    id,
    name: id,
    climate: 'sheltered',
    width: 320,
    height: 320,
    tileSize: 16,
    columns: 20,
    rows: 20,
    blocked: new Array(400).fill(false),
    ground: `assets/${id}-ground.png`,
    canopy: `assets/${id}-canopy.png`,
    features: [],
    entities: [],
    exits: [],
    lootLevel: 1,
    ...patch,
  };
}

export function makeTestWorldIndex(mapIds: readonly string[], actors: Record<string, ActorDefinition>): WorldIndex {
  return {
    version: 1,
    maps: mapIds.map(id => ({ id, name: id, file: `content/maps/${id}.json` })),
    actors,
    portraits: {},
    props: [],
  };
}

export function makeTestDrops(): DropCatalog {
  return JSON.parse(fs.readFileSync(new URL('../../public/content/drops.json', import.meta.url), 'utf8')) as DropCatalog;
}

export function makeTestStats(): CharacterStatsCatalog {
  return parseCharacterStats(JSON.parse(fs.readFileSync(new URL('../../public/content/character-stats.json', import.meta.url), 'utf8')));
}

export function loadRealItems(): ItemCatalog {
  return JSON.parse(fs.readFileSync(new URL('../../public/content/items.json', import.meta.url), 'utf8')) as ItemCatalog;
}

export function makeTestSprings(): SpringCatalog {
  return { version: 1, empty: 'spring-empty', springs: [], effects: [] };
}

export interface FakeWorldCharacterContainer {
  x: number;
  y: number;
  visible: boolean;
  alpha: number;
  active: boolean;
  setVisible(value: boolean): FakeWorldCharacterContainer;
  setAlpha(value: number): FakeWorldCharacterContainer;
  setDepth(): FakeWorldCharacterContainer;
  disableInteractive(): FakeWorldCharacterContainer;
  addAt(): FakeWorldCharacterContainer;
  destroy(): void;
}

export interface FakeWorldCharacter {
  entity: EntityPlacement;
  actor: ActorDefinition;
  container: FakeWorldCharacterContainer;
  marker: null;
  layers: unknown[];
  clipName?: string;
}

export function makeTestCharacter(
  entity: EntityPlacement,
  actor: ActorDefinition = makeTestActor(entity.actor),
): FakeWorldCharacter {
  const container: FakeWorldCharacterContainer = {
    x: entity.x,
    y: entity.y,
    visible: true,
    alpha: 1,
    active: true,
    setVisible(value: boolean) { this.visible = value; return this; },
    setAlpha(value: number) { this.alpha = value; return this; },
    setDepth() { return this; },
    disableInteractive() { return this; },
    addAt() { return this; },
    destroy() { this.active = false; },
  };
  return { entity, actor, container, marker: null, layers: [] };
}
