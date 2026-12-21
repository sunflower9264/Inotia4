import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import type { BattleCatalog } from '../src/domain/battle.ts';
import type { Campaign } from '../src/domain/campaign.ts';
import { BattleCharacter, type CharacterStatsCatalog } from '../src/domain/character-stats.ts';
import type { ActorDefinition, EntityPlacement, WorldIndex, WorldMap } from '../src/domain/content.ts';
import type { DropCatalog } from '../src/domain/drops.ts';
import type { ItemCatalog, ItemDefinition } from '../src/domain/items.ts';
import { placementMayBeInactive } from '../src/domain/map-placement.ts';
import type { SceneActorState } from '../src/domain/scene-snapshot.ts';
import { generateMapEntities, prepareSceneVisit } from '../src/domain/scene-visit.ts';
import { Session } from '../src/domain/session.ts';
import type { SpringCatalog } from '../src/domain/springs.ts';
import { isWorldEntityVisible } from '../src/domain/world-entity-visibility.ts';
import { parseCharacterStats } from '../src/application/content-validation.ts';
import { createFakePhaserScene, installPhaserStubHooks } from './support/world-combat-fixture.ts';
import { buildTestWorldScene, loadWorldSceneClass } from './support/world-scene-fixture.ts';

const WorldScene = await loadWorldSceneClass();

const phaserHook = installPhaserStubHooks();
const { WorldCombatSnapshotCoordinator } = await import('../src/scenes/world-combat-snapshot.ts');
phaserHook.deregister();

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

function makeItem(id: string): ItemDefinition {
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

function makeItemCatalog(ids: readonly string[] = ['quest-gem']): ItemCatalog {
  return {
    items: Object.fromEntries(ids.map(id => [id, makeItem(id)])),
    startingEquipment: {},
    startingInventory: [],
    startingShortcut: '',
    dualWieldClasses: [],
    merchantItems: [],
    classSkills: { warrior: [] },
    recipes: {},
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

function makeWorldIndex(mapIds: readonly string[], actors: Record<string, ActorDefinition>): WorldIndex {
  return {
    version: 1,
    maps: mapIds.map(id => ({ id, name: id, file: `content/maps/${id}.json` })),
    actors,
    portraits: {},
    props: [],
  };
}

function makeBattleCatalog(): BattleCatalog {
  return {
    enemies: [],
    classes: [],
    skills: {},
    statusAttackBuffs: {},
    attackEffects: {},
    feedback: { digits: {}, normalImpacts: [], skillImpact: '', criticalImpact: '', criticalRing: '', criticalBursts: [], missEffect: '' },
  } as unknown as BattleCatalog;
}

function makeDrops(): DropCatalog {
  return JSON.parse(fs.readFileSync(new URL('../public/content/drops.json', import.meta.url), 'utf8')) as DropCatalog;
}

function makeStats(): CharacterStatsCatalog {
  return parseCharacterStats(JSON.parse(fs.readFileSync(new URL('../public/content/character-stats.json', import.meta.url), 'utf8')));
}

function realItems(): ItemCatalog {
  return JSON.parse(fs.readFileSync(new URL('../public/content/items.json', import.meta.url), 'utf8')) as ItemCatalog;
}

function makeSprings(): SpringCatalog {
  return { version: 1, empty: 'spring-empty', springs: [], effects: [] };
}

interface FakeCharacter {
  entity: EntityPlacement;
  actor: ActorDefinition;
  container: {
    x: number;
    y: number;
    visible: boolean;
    alpha: number;
    active: boolean;
    setVisible(value: boolean): FakeCharacter['container'];
    setAlpha(value: number): FakeCharacter['container'];
    addAt(): FakeCharacter['container'];
    destroy(): void;
  };
  marker: null;
  layers: unknown[];
  clipName?: string;
}

function makeCharacter(entity: EntityPlacement, actor: ActorDefinition = makeActor(entity.actor)): FakeCharacter {
  const container: FakeCharacter['container'] = {
    x: entity.x,
    y: entity.y,
    visible: true,
    alpha: 1,
    active: true,
    setVisible(value: boolean) { this.visible = value; return this; },
    setAlpha(value: number) { this.alpha = value; return this; },
    addAt() { return this; },
    destroy() { this.active = false; },
  };
  return { entity, actor, container, marker: null, layers: [] };
}

test('isWorldEntityVisible enforces actor rules, entity condition, chest fade/open state, and pulled legendary swords', () => {
  const chestActor = makeActor('chest', { chest: 'ordinary' });
  const swordActor = makeActor('sword', { service: 'legendary-sword' });
  const npcActor = makeActor('npc');
  const campaign = makeCampaign({
    entityRules: [
      { id: 'rule-npc', map: 'arena', actor: 'npc', characterId: 'npc-1', condition: { type: 'flag', flag: 'show-npc', value: true } },
    ],
  });
  const items = realItems();
  const stats = makeStats();
  const hero = new BattleCharacter('dark-knight', stats, items);
  const session = new Session(campaign, undefined, { classId: 'dark-knight', appearance: makeActor('hero') }, items, hero, undefined, stats);
  session.enterMap('arena');

  const npcEntity: EntityPlacement = { id: 'static-npc', actor: 'npc', characterId: 'npc-1', authority: 'static', x: 32, y: 32 };
  assert.equal(isWorldEntityVisible(session, { mapId: 'arena', entity: npcEntity, actor: npcActor }), false);
  session.mark('show-npc');
  assert.equal(isWorldEntityVisible(session, { mapId: 'arena', entity: npcEntity, actor: npcActor }), true);

  const condEntity: EntityPlacement = {
    id: 'cond-npc',
    actor: 'npc',
    authority: 'story',
    x: 64,
    y: 32,
    condition: { type: 'money', atLeast: 50 },
  };
  assert.equal(isWorldEntityVisible(session, { mapId: 'arena', entity: condEntity, actor: npcActor }), false);
  assert.equal(isWorldEntityVisible(session, { entity: condEntity, actor: npcActor }), false, '无 mapId 时仍检查实体条件');
  session.gainMoney(50);
  assert.equal(isWorldEntityVisible(session, { mapId: 'arena', entity: condEntity, actor: npcActor }), true);
  assert.equal(isWorldEntityVisible(session, { entity: condEntity, actor: npcActor }), true);

  const chestEntity: EntityPlacement = { id: 'chest-1', actor: 'chest', authority: 'static', x: 96, y: 32 };
  assert.equal(isWorldEntityVisible(session, { mapId: 'arena', entity: chestEntity, actor: chestActor }), true);
  assert.equal(
    session.openChest({
      map: makeMap('arena'),
      entity: 'chest-1',
      kind: 'ordinary',
      position: { x: 96, y: 32 },
      catalog: makeDrops(),
      stats,
      landing: () => ({ x: 96, y: 32 }),
    }),
    true,
  );
  assert.equal(isWorldEntityVisible(session, { mapId: 'arena', entity: chestEntity, actor: chestActor }), false);
  assert.equal(isWorldEntityVisible(session, { mapId: 'arena', entity: chestEntity, actor: chestActor, isFadingOut: true }), true);

  const swordEntity: EntityPlacement = { id: 'ancient-sword-1', actor: 'sword', authority: 'static', x: 128, y: 32 };
  assert.equal(isWorldEntityVisible(session, { mapId: 'arena', entity: swordEntity, actor: swordActor }), true);
  session.legendaryWeapons.markPulled('arena', 'ancient-sword-1');
  assert.equal(isWorldEntityVisible(session, { mapId: 'arena', entity: swordEntity, actor: swordActor }), false);
  assert.equal(isWorldEntityVisible(session, { mapId: 'other', entity: swordEntity, actor: swordActor }), true);
});

test('prepareSceneVisit keeps a pulled legendary sword hidden on cross-map or resetActors preparation', () => {
  const swordActor = makeActor('ancient-sword', { service: 'legendary-sword' });
  const campaign = makeCampaign();
  const session = new Session(campaign, undefined, undefined, makeItemCatalog());
  const arena = makeMap('arena', {
    entities: [{ id: 'sword-1', actor: 'ancient-sword', x: 128, y: 128 }],
  });
  const world = makeWorldIndex(['arena'], {
    hero: makeActor('hero'),
    'ancient-sword': swordActor,
    'spring-empty': makeActor('spring-empty'),
  });
  const player: SceneActorState = {
    id: 'player',
    ref: { source: 'party', memberId: 'player' },
    actor: 'hero',
    x: 32,
    y: 32,
    facing: 'south',
    visible: true,
  };

  const before = prepareSceneVisit(
    { session, campaign, world, battleCatalog: makeBattleCatalog(), drops: makeDrops(), springs: makeSprings() },
    arena,
    player,
    () => 0.99,
  );
  assert.equal(before.actors.find(actor => actor.id === 'entity:sword-1')?.visible, true);

  session.legendaryWeapons.markPulled('arena', 'sword-1');
  const after = prepareSceneVisit(
    { session, campaign, world, battleCatalog: makeBattleCatalog(), drops: makeDrops(), springs: makeSprings() },
    arena,
    player,
    () => 0.99,
  );
  assert.equal(after.actors.find(actor => actor.id === 'entity:sword-1')?.visible, false, '已拔古剑在剧情预备地图中必须保持隐藏');
});

test('refreshStateSignature and refreshState react to bag item and money changes without missing a refresh', () => {
  const campaign = makeCampaign();
  const session = new Session(campaign, undefined, undefined, makeItemCatalog(['quest-gem']));
  const itemEntity: EntityPlacement = {
    id: 'item-npc',
    actor: 'npc',
    authority: 'story',
    x: 64,
    y: 64,
    condition: { type: 'item', item: 'quest-gem', atLeast: 1 },
  };
  const moneyEntity: EntityPlacement = {
    id: 'money-npc',
    actor: 'npc',
    authority: 'story',
    x: 96,
    y: 64,
    condition: { type: 'money', atLeast: 100 },
  };
  const itemChar = makeCharacter(itemEntity);
  const moneyChar = makeCharacter(moneyEntity);
  const scene = buildTestWorldScene(WorldScene, {
    map: makeMap('arena'),
    characters: [itemChar, moneyChar],
    player: { entity: { id: 'player' }, container: { x: 16, y: 16, active: true } },
    app: {
      session,
      campaign,
      storyInterface: { assets: {} },
      director: {},
      world: { actors: { npc: makeActor('npc') } },
      ui: {},
    },
    movement: { setEnabled() {}, remove() {}, placeAll() {}, register() {} },
    sceneOverrides: { refreshLoadout() {}, noticeQuestChanges() {}, syncHud() {}, syncControlledCharacter() {} },
  });

  scene.refreshState();
  const initialSig = scene.refreshStateSignature();
  assert.equal(itemChar.container.visible, false);
  assert.equal(moneyChar.container.visible, false);

  session.bag.add('quest-gem', 1);
  assert.notEqual(scene.refreshStateSignature(), initialSig, '背包变化必须推进刷新签名');
  scene.refreshState();
  assert.equal(itemChar.container.visible, true);
  assert.equal(moneyChar.container.visible, false);

  const afterBagSig = scene.refreshStateSignature();
  session.gainMoney(100);
  assert.notEqual(scene.refreshStateSignature(), afterBagSig, '金币变化必须推进刷新签名');
  scene.refreshState();
  assert.equal(itemChar.container.visible, true);
  assert.equal(moneyChar.container.visible, true);

  session.spendMoney(10);
  scene.refreshState();
  assert.equal(moneyChar.container.visible, false);

  session.bag.remove('quest-gem', 1);
  scene.refreshState();
  assert.equal(itemChar.container.visible, false);
});

test('refreshState syncs static-replacement drift when a conditional placement flips outside projectStoryWorld', () => {
  const staticEntity: EntityPlacement = {
    id: 'static-elder',
    actor: 'elder',
    characterId: 'npc-7',
    authority: 'static',
    x: 64,
    y: 64,
  };
  const placement: Campaign['placements'][number] = {
    id: 'story-npc-7',
    map: 'arena',
    actor: 'elder-moved',
    characterId: 'npc-7',
    authority: 'registered',
    x: 160,
    y: 64,
    facing: 'east',
    condition: { type: 'money', atLeast: 100 },
  };
  const campaign = makeCampaign({ placements: [placement] });
  const map = makeMap('arena', { entities: [staticEntity] });
  const session = new Session(campaign, undefined, undefined, makeItemCatalog());

  const elderActor = makeActor('elder');
  const movedActor = makeActor('elder-moved');
  const staticChar = makeCharacter(staticEntity, elderActor);
  const placementChar = makeCharacter(placement, movedActor);
  const removed: unknown[] = [];
  const placed: unknown[][] = [];
  const created: FakeCharacter[] = [];

  const scene = buildTestWorldScene(WorldScene, {
    map,
    characters: [staticChar, placementChar],
    entities: [staticEntity, placement],
    player: { entity: { id: 'player' }, container: { x: 16, y: 16, active: true } },
    app: {
      session,
      campaign,
      storyInterface: { assets: {} },
      director: {},
      world: { actors: { elder: elderActor, 'elder-moved': movedActor } },
      ui: {},
    },
    movement: {
      setEnabled() {},
      remove(visual: unknown) { removed.push(visual); },
      placeAll(entries: unknown[]) { placed.push(entries); },
      register() {},
    },
    sceneOverrides: {
      refreshLoadout() {},
      noticeQuestChanges() {},
      syncHud() {},
      syncControlledCharacter() {},
      createActor(entity: EntityPlacement) {
        const actor = entity.actor === 'elder' ? elderActor : movedActor;
        const character = makeCharacter(entity, actor);
        created.push(character);
        return character;
      },
    },
  });
  scene.baseEntities = generateMapEntities(map, campaign, makeSprings(), 1, () => 0.99, entity => !placementMayBeInactive(entity));

  // Initial state: condition false -> static visible, conditional placement hidden.
  scene.refreshState();
  assert.deepEqual(
    scene.characters.filter(c => c.container.visible).map(c => c.entity.id),
    ['static-elder'],
  );

  // Condition flips true outside projectStoryWorld (via money gain): static must be removed, no duplicate visible actors.
  session.gainMoney(100);
  scene.refreshState();
  assert.deepEqual(
    scene.characters.filter(c => c.container.visible).map(c => c.entity.id),
    ['story-npc-7'],
    '条件摆放生效后静态替身必须退场，不能同时出现两个同角色实例',
  );
  assert.equal(scene.characters.some(c => c.entity.id === 'static-elder'), false);
  assert.equal(scene.entities.some(e => e.id === 'static-elder'), false);
  assert.equal(removed.includes(staticChar), true);

  // Condition flips false again outside projectStoryWorld (via money spend): static must be restored cleanly.
  session.spendMoney(50);
  scene.refreshState();
  assert.deepEqual(
    scene.characters.filter(c => c.container.visible).map(c => c.entity.id),
    ['static-elder'],
    '条件摆放撤销后静态实体必须恢复可见',
  );
  assert.equal(created.length, 1);
  assert.equal(scene.entities.some(e => e.id === 'static-elder'), true);
  assert.equal(placed.length, 1);
});

test('adoptStoryPositions keeps living allies and living enemies visible and colliding even when stage actor had visible: false', () => {
  const allyVisual = makeCharacter({ id: 'member:ally-1', actor: 'ally', x: 10, y: 10 });
  const deadAllyVisual = makeCharacter({ id: 'member:ally-dead', actor: 'ally', x: 12, y: 12 });
  const enemyVisual = makeCharacter({ id: 'enemy:e-1', actor: 'wolf', x: 20, y: 20 });
  const deadEnemyVisual = makeCharacter({ id: 'enemy:e-dead', actor: 'wolf', x: 24, y: 24 });
  const pendingEnemyVisual = makeCharacter({ id: 'enemy:e-pending', actor: 'wolf', x: 28, y: 28 });
  const playerVisual = makeCharacter({ id: 'player', actor: 'hero', x: 0, y: 0 });

  const ally = { id: 'ally-1', member: { alive: true }, visual: allyVisual, facing: 'south' as const };
  const deadAlly = { id: 'ally-dead', member: { alive: false }, visual: deadAllyVisual, facing: 'south' as const };
  const livingEnemy = { key: 'e-1', visual: enemyVisual, facing: 'south' as const };
  const deadEnemy = { key: 'e-dead', visual: deadEnemyVisual, facing: 'south' as const };
  const pendingEnemy = { key: 'e-pending', visual: pendingEnemyVisual, facing: 'south' as const };

  const phaserScene = createFakePhaserScene();
  const baseAdd = phaserScene.add as unknown as { sprite: (...args: unknown[]) => Record<string, unknown> };
  const fakePhaserScene = createFakePhaserScene({
    add: {
      ...baseAdd,
      sprite: (...args: unknown[]) => {
        const sprite = baseAdd.sprite(...args);
        const anims = sprite.anims as Record<string, unknown>;
        Object.assign(anims, {
          isPlaying: false,
          getProgress: () => 0,
          create: (config: unknown) => {
            const anim = { ...(config as object), destroy: () => {} };
            anims.currentAnim = anim;
            return anim;
          },
        });
        return Object.assign(sprite, {
          scene: phaserScene,
          texture: sprite.texture ?? { key: '' },
          setTexture() { return sprite; },
          play() { anims.isPlaying = true; return sprite; },
        });
      },
    },
  });

  const placed: { visual: unknown; position: { x: number; y: number }; enabled: boolean }[][] = [];
  const coordinator = new WorldCombatSnapshotCoordinator({
    scene: { phaserScene: fakePhaserScene },
    player: playerVisual,
    party: { allies: [ally, deadAlly] },
    enemies: { arena: [livingEnemy, deadEnemy, pendingEnemy] },
    pendingDefeats: { has: (key: string) => key === 'e-pending' },
    isActorAlive: (key: string) => key !== 'e-dead',
    movement: {
      placeAll(entries: { visual: unknown; position: { x: number; y: number }; enabled: boolean }[]) {
        placed.push(entries);
      },
    },
  } as never);

  const stageActors: SceneActorState[] = [
    {
      id: 'member:ally-1',
      ref: { source: 'party', memberId: 'ally-1' },
      actor: 'ally',
      x: 80,
      y: 90,
      facing: 'east',
      visible: false,
    },
    {
      id: 'member:ally-dead',
      ref: { source: 'party', memberId: 'ally-dead' },
      actor: 'ally',
      x: 84,
      y: 90,
      facing: 'north',
      visible: false,
    },
    {
      id: 'enemy:e-1',
      ref: { source: 'combat', map: 'arena', enemyKey: 'e-1' },
      actor: 'wolf',
      enemyId: 'wolf',
      x: 120,
      y: 130,
      facing: 'west',
      visible: false,
    },
    {
      id: 'enemy:e-dead',
      ref: { source: 'combat', map: 'arena', enemyKey: 'e-dead' },
      actor: 'wolf',
      enemyId: 'wolf',
      x: 124,
      y: 130,
      facing: 'north',
      visible: true,
    },
    {
      id: 'enemy:e-pending',
      ref: { source: 'combat', map: 'arena', enemyKey: 'e-pending' },
      actor: 'wolf',
      enemyId: 'wolf',
      x: 128,
      y: 130,
      facing: 'north',
      visible: true,
    },
  ];

  coordinator.adoptStoryPositions(stageActors);

  assert.equal(placed.length, 1);
  assert.deepEqual(
    placed[0],
    [
      { visual: allyVisual, position: { x: 80, y: 90 }, enabled: true },
      { visual: enemyVisual, position: { x: 120, y: 130 }, enabled: true },
    ],
    '存活队友与敌怪从剧情舞台回接时只采纳位置和朝向，enabled 必须保持 true',
  );
  assert.equal(ally.facing, 'east');
  assert.equal(livingEnemy.facing, 'west');
  assert.equal(allyVisual.clipName, 'idle-east');
  assert.equal(enemyVisual.clipName, 'idle-west');
  assert.equal(deadAlly.facing, 'south');
  assert.equal(deadEnemy.facing, 'south');
  assert.equal(pendingEnemy.facing, 'south');
});
