import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { parseCharacterStats } from '../src/application/content-validation.ts';
import type { Campaign } from '../src/domain/campaign.ts';
import { BattleCharacter } from '../src/domain/character-stats.ts';
import { CHEST_OPEN_MS } from '../src/domain/chests.ts';
import type { ActorDefinition, EntityPlacement, WorldMap } from '../src/domain/content.ts';
import type { DropCatalog } from '../src/domain/drops.ts';
import type { ItemCatalog } from '../src/domain/items.ts';
import { Session } from '../src/domain/session.ts';
import { buildTestWorldScene, loadWorldSceneClass } from './support/world-scene-fixture.ts';

const WorldScene = await loadWorldSceneClass();

function makeActor(id: string, extra: Partial<ActorDefinition> = {}): ActorDefinition {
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

function makeCampaign(patch: Partial<Campaign> = {}): Campaign {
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

function makeMap(id: string, patch: Partial<WorldMap> = {}): WorldMap {
  return {
    id,
    name: id,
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

interface FakeChest {
  entity: EntityPlacement;
  actor: ActorDefinition;
  container: {
    x: number;
    y: number;
    visible: boolean;
    alpha: number;
    active: boolean;
    setVisible(value: boolean): FakeChest['container'];
    setAlpha(value: number): FakeChest['container'];
    setDepth(): FakeChest['container'];
    disableInteractive(): FakeChest['container'];
    destroy(): void;
  };
  marker: null;
  layers: unknown[];
}

function makeChestCharacter(entity: EntityPlacement, actor: ActorDefinition): FakeChest {
  const container: FakeChest['container'] = {
    x: entity.x,
    y: entity.y,
    visible: true,
    alpha: 1,
    active: true,
    setVisible(value: boolean) { this.visible = value; return this; },
    setAlpha(value: number) { this.alpha = value; return this; },
    setDepth() { return this; },
    disableInteractive() { return this; },
    destroy() { this.active = false; },
  };
  return { entity, actor, container, marker: null, layers: [] };
}

test('openChest keeps the faded chest until the tween completes, then reclaims its container, movement entry, and trigger index', () => {
  const chestActor = makeActor('chest', { chest: 'ordinary' });
  const chestEntity: EntityPlacement = { id: 'chest-1', actor: 'chest', authority: 'static', x: 64, y: 64 };
  const campaign = makeCampaign({
    events: [{ id: 'near-chest', source: 'near', near: 'chest', map: 'arena', script: 'intro' }],
  });
  const map = makeMap('arena', { entities: [chestEntity] });
  const items = JSON.parse(fs.readFileSync(new URL('../public/content/items.json', import.meta.url), 'utf8')) as ItemCatalog;
  const drops = JSON.parse(fs.readFileSync(new URL('../public/content/drops.json', import.meta.url), 'utf8')) as DropCatalog;
  const stats = parseCharacterStats(JSON.parse(fs.readFileSync(new URL('../public/content/character-stats.json', import.meta.url), 'utf8')));
  const hero = new BattleCharacter('vanguard', stats, items);
  const session = new Session(campaign, undefined, { classId: 'vanguard', appearance: makeActor('hero') }, items, hero, undefined, stats);
  session.enterMap(map.id);

  const removed = new Set<FakeChest>();
  const enabled = new Map<FakeChest, boolean>();
  const placed: unknown[][] = [];
  const tweens: { duration: number; ease(value: number): number; onComplete(): void; pause(): void; resume(): void; paused: boolean }[] = [];
  let chest: FakeChest | undefined;
  const scene = buildTestWorldScene(WorldScene, {
    map,
    characters: [],
    entities: [],
    player: { entity: { id: 'player', actor: 'hero', x: 40, y: 64, facing: 'east' }, container: { x: 40, y: 64 } },
    dropCatalog: drops,
    movement: {
      setEnabled(visual: FakeChest, value: boolean) { enabled.set(visual, value); },
      remove(visual: FakeChest) { removed.add(visual); enabled.delete(visual); },
      placeAll(entries: unknown[]) { placed.push(entries); },
      register() {},
    },
    app: {
      session,
      campaign,
      items,
      characterStats: stats,
      storyInterface: { assets: {} },
      shops: { shops: {} },
      world: { actors: { chest: chestActor, hero: makeActor('hero') } },
      audio: { ui() {} },
      director: {},
      ui: { ready: true, controlLayoutEditing: false, keyBindingEditing: false },
      locked: false,
      suspended: false,
    },
    combat: {
      controlledVisual: undefined,
      playerCannotAct: () => false,
      syncChestEnemies() {},
      hasHostileTarget: () => false,
      targetStatus: () => undefined,
    } as never,
    sceneOverrides: {
      refreshLoadout() {},
      noticeQuestChanges() {},
      syncHud() {},
      syncControlledCharacter() {},
      tweens: {
        add(options: { duration: number; ease(value: number): number; onComplete(): void }) {
          const tween = {
            ...options,
            paused: false,
            pause() { tween.paused = true; },
            resume() { tween.paused = false; },
          };
          tweens.push(tween);
          return tween;
        },
        killTweensOf() {},
        getTweensOf() { return []; },
      },
      createActor(entity: EntityPlacement) {
        chest = makeChestCharacter(entity, chestActor);
        return chest;
      },
    },
  });
  scene.baseEntities = [{ ...chestEntity }];

  scene.refreshState();
  assert.ok(chest, '宝箱实体在首次刷新时按需物化');
  assert.equal(scene.characters.includes(chest as never), true);
  assert.equal(scene.triggers.triggerIndex?.nearCharacters.some(group => group.character === (chest as never)), true);
  assert.equal(placed.length, 1);
  assert.equal(enabled.get(chest), true);

  scene.openChest(chest as never);
  assert.equal(session.chests.isOpened(map.id, chestEntity.id), true);
  assert.equal(tweens.length, 1);
  assert.equal(tweens[0]!.duration, CHEST_OPEN_MS);
  assert.equal(scene.chestFades.has(chestEntity.id), true);

  scene.refreshState();
  assert.equal(scene.chestFades.has(chestEntity.id), true, '渐隐期间仍登记 chestFades');
  assert.equal(scene.characters.includes(chest as never), true, '渐隐期间宝箱仍在角色列表');
  assert.equal(chest.container.visible, true, '渐隐期间宝箱仍可见');
  assert.equal(chest.container.active, true, '渐隐期间容器仍存活');

  tweens[0]!.onComplete();
  assert.equal(scene.chestFades.size, 0);
  assert.equal(chest.container.visible, false);
  assert.equal(chest.container.active, false, '渐隐结束后容器已销毁');
  assert.equal(scene.characters.includes(chest as never), false, '渐隐结束后宝箱由按需投影回收');
  assert.equal(scene.entities.some(item => item.id === chestEntity.id), false, '实体列表同步移除已开宝箱');
  assert.equal(removed.has(chest), true, '移动注册已移除');
  assert.equal(enabled.has(chest), false, '移动索引不再保留该宝箱');
  assert.equal(
    scene.triggers.triggerIndex?.nearCharacters.some(group => group.character === (chest as never)) ?? false,
    false,
    '触发索引不再引用该宝箱',
  );
});
