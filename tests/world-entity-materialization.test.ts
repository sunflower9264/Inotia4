import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { parseCharacterStats } from '../src/application/content-validation.ts';
import type { Campaign } from '../src/domain/campaign.ts';
import { BattleCharacter, type CharacterStatsCatalog } from '../src/domain/character-stats.ts';
import type { ActorDefinition, EntityPlacement, WorldIndex, WorldMap } from '../src/domain/content.ts';
import type { DropCatalog } from '../src/domain/drops.ts';
import type { ItemCatalog, ItemDefinition } from '../src/domain/items.ts';
import { placementMayBeInactive } from '../src/domain/map-placement.ts';
import { validateSceneSnapshot } from '../src/domain/scene-snapshot.ts';
import { generateMapEntities } from '../src/domain/scene-visit.ts';
import { Session } from '../src/domain/session.ts';
import type { SpringCatalog } from '../src/domain/springs.ts';
import { findSceneActor } from '../src/domain/story-scene.ts';
import { createFakePhaserScene, installPhaserStubHooks } from './support/world-combat-fixture.ts';
import { buildTestWorldScene, loadWorldSceneClass } from './support/world-scene-fixture.ts';

const WorldScene = await loadWorldSceneClass();
const phaserHook = installPhaserStubHooks();
const { openWorldEntry } = await import('../src/scenes/world-entry.ts');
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
    classSkills: { vanguard: [] },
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

function makeSprings(): SpringCatalog {
  return { version: 1, empty: 'spring-empty', springs: [], effects: [] };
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

  scene.refreshState();
  assert.deepEqual(
    scene.characters.map(c => c.entity.id),
    ['static-elder'],
    '未激活的条件摆放不应保持为隐藏容器',
  );
  assert.equal(placementChar.container.active, false);

  session.gainMoney(100);
  scene.refreshState();
  assert.deepEqual(
    scene.characters.map(c => c.entity.id),
    ['story-npc-7'],
    '条件摆放生效后静态替身必须退场，不能同时出现两个同角色实例',
  );
  assert.equal(scene.characters[0]?.container.visible, true);
  assert.equal(scene.entities.map(e => e.id).join(','), 'story-npc-7');
  assert.equal(removed.includes(staticChar), true);

  session.spendMoney(50);
  scene.refreshState();
  assert.deepEqual(
    scene.characters.map(c => c.entity.id),
    ['static-elder'],
    '条件摆放撤销后静态实体必须恢复可见并回收失效条件摆放',
  );
  assert.deepEqual(created.map(c => c.entity.id), ['story-npc-7', 'static-elder']);
  assert.equal(scene.entities.some(e => e.id === 'static-elder'), true);
  assert.equal(placed.length, 2);
});

test('refreshState moves and refreshes an existing entity when its projected pose changes', () => {
  const actor = makeActor('npc');
  const entity: EntityPlacement = { id: 'static-npc', actor: 'npc', authority: 'static', x: 64, y: 64, facing: 'south', flip: false };
  const campaign = makeCampaign();
  const map = makeMap('arena', { entities: [entity] });
  const session = new Session(campaign, undefined, undefined, makeItemCatalog());
  session.enterMap('arena');
  const character = makeCharacter(entity, actor);
  const placed: { visual: unknown; position: { x: number; y: number }; enabled: boolean }[] = [];
  const clips: string[] = [];
  let shapeRefreshes = 0;
  const scene = buildTestWorldScene(WorldScene, {
    map,
    characters: [character],
    entities: [entity],
    player: { entity: { id: 'player' }, container: { x: 16, y: 16, active: true } },
    app: {
      session,
      campaign,
      storyInterface: { assets: {} },
      director: {},
      world: { actors: { npc: actor } },
      ui: {},
    },
    movement: {
      setEnabled() {},
      remove() {},
      placeAll(entries: { visual: unknown; position: { x: number; y: number }; enabled: boolean }[]) { placed.push(...entries); },
      register() {},
      refreshShape() { shapeRefreshes++; },
    },
    sceneOverrides: {
      refreshLoadout() {},
      noticeQuestChanges() {},
      syncHud() {},
      syncControlledCharacter() {},
      setClip(_character: unknown, name: string) { clips.push(name); },
    },
  });
  scene.baseEntities = [{ ...entity }];
  scene.refreshState();
  placed.length = 0;
  clips.length = 0;

  session.storyWorld.apply({
    kind: 'place',
    entity: { id: 'static-npc', map: 'arena', actor: 'npc', authority: 'static', x: 120, y: 120, facing: 'east', flip: true },
  });
  scene.refreshState();
  assert.equal(character.entity.x, 120);
  assert.equal(character.entity.y, 120);
  assert.equal(character.entity.facing, 'east');
  assert.equal(character.entity.flip, true);
  assert.deepEqual(placed, [{ visual: character, position: { x: 120, y: 120 }, enabled: true }]);
  assert.equal(clips.includes('idle-east'), true);
  assert.equal(shapeRefreshes, 1);
});

test('destroying a materialized chest during fade stops its tween and clears the fade entry', () => {
  const chestActor = makeActor('chest', { chest: 'ordinary' });
  const placement: Campaign['placements'][number] = {
    id: 'chest-cond',
    map: 'arena',
    actor: 'chest',
    authority: 'story',
    x: 80,
    y: 48,
    condition: { type: 'flag', flag: 'chest-visible', value: true },
  };
  const campaign = makeCampaign({ placements: [placement] });
  const map = makeMap('arena');
  const session = new Session(campaign, undefined, undefined, makeItemCatalog());
  session.enterMap('arena');
  session.mark('chest-visible');
  const created: FakeCharacter[] = [];
  const scene = buildTestWorldScene(WorldScene, {
    map,
    characters: [],
    entities: [],
    player: { entity: { id: 'player' }, container: { x: 16, y: 16, active: true } },
    app: {
      session,
      campaign,
      storyInterface: { assets: {} },
      director: {},
      world: { actors: { chest: chestActor } },
      ui: {},
    },
    movement: { setEnabled() {}, remove() {}, placeAll() {}, register() {} },
    sceneOverrides: {
      refreshLoadout() {},
      noticeQuestChanges() {},
      syncHud() {},
      syncControlledCharacter() {},
      createActor(entity: EntityPlacement) {
        const character = makeCharacter(entity, chestActor);
        created.push(character);
        return character;
      },
    },
  });
  scene.baseEntities = generateMapEntities(map, campaign, makeSprings(), 1, () => 0.99, entity => !placementMayBeInactive(entity));
  scene.refreshState();
  const chest = created[0]!;
  let stopped = 0;
  scene.chestFades.set('chest-cond', { stop() { stopped++; }, pause() {}, resume() {} } as never);
  session.storyWorld.apply({ kind: 'flag', id: 'chest-visible', value: false });
  scene.refreshState();
  assert.equal(stopped, 1, '回收渐隐宝箱前必须停止 tween');
  assert.equal(scene.chestFades.has('chest-cond'), false, '回收后渐隐登记必须清空');
  assert.equal(scene.characters.includes(chest as never), false);
});

test('on-demand materialization in refreshState handles conditional placements, entityRules, chest fades, pulled swords, and in-party companions', () => {
  const chestActor = makeActor('chest', { chest: 'ordinary' });
  const swordActor = makeActor('sword', { service: 'legendary-sword' });
  const npcActor = makeActor('npc');
  const companionActor = makeActor('ally-npc');

  const staticRuleEntity: EntityPlacement = {
    id: 'static-gated',
    actor: 'npc',
    characterId: 'npc-gated',
    authority: 'static',
    x: 48,
    y: 48,
  };
  const staticChest: EntityPlacement = {
    id: 'chest-1',
    actor: 'chest',
    authority: 'static',
    x: 80,
    y: 48,
  };
  const staticSword: EntityPlacement = {
    id: 'sword-1',
    actor: 'sword',
    authority: 'static',
    x: 112,
    y: 48,
  };
  const staticCompanionNpc: EntityPlacement = {
    id: 'ally-standin',
    actor: 'ally-npc',
    characterId: 'npc-ally',
    authority: 'static',
    x: 144,
    y: 48,
  };
  const condPlacement: Campaign['placements'][number] = {
    id: 'cond-placement',
    map: 'arena',
    actor: 'npc',
    characterId: 'npc-cond',
    authority: 'story',
    x: 176,
    y: 48,
    condition: { type: 'flag', flag: 'show-cond', value: true },
  };
  const campaign = makeCampaign({
    placements: [condPlacement],
    entityRules: [
      { id: 'rule-gated', map: 'arena', actor: 'npc', characterId: 'npc-gated', condition: { type: 'flag', flag: 'show-gated', value: true } },
    ],
    scripts: {
      intro: {
        entry: 'n1',
        nodes: [{
          id: 'n1',
          stage: {
            type: 'stage',
            map: 'arena',
            x: 32,
            y: 32,
            facing: 'south',
            playerVisible: true,
            cast: [{ id: 'ally', actor: 'ally-npc', characterId: 'npc-ally', memberId: 'story-ally', x: 32, y: 32, facing: 'south', visible: true }],
          },
          presentation: [],
          commands: [],
          exit: { type: 'end' },
        }],
      },
    },
  });
  const map = makeMap('arena', {
    entities: [staticRuleEntity, staticChest, staticSword, staticCompanionNpc],
  });
  const items = realItems();
  const stats = makeStats();
  const hero = new BattleCharacter('vanguard', stats, items);
  const partyMembers = new Set<string>();
  let partyRevision = 0;
  const session = new Session(campaign, undefined, { classId: 'vanguard', appearance: makeActor('hero') }, items, hero, undefined, stats);
  Object.defineProperty(session, 'party', {
    configurable: true,
    value: {
      controlledId: 'player',
      get activeRevision() { return partyRevision; },
      get activeIds() { return ['player', ...partyMembers]; },
      ownedMembers: () => [],
      get: (id: string) => partyMembers.has(id) ? { id } : undefined,
      groupModifiers: () => ({}),
    },
  });
  session.enterMap('arena');

  const actors: Record<string, ActorDefinition> = {
    npc: npcActor,
    chest: chestActor,
    sword: swordActor,
    'ally-npc': companionActor,
  };
  const createdIds: string[] = [];
  const destroyedIds: string[] = [];
  const scene = buildTestWorldScene(WorldScene, {
    map,
    characters: [],
    entities: [],
    player: { entity: { id: 'player' }, container: { x: 16, y: 16, active: true } },
    app: {
      session,
      campaign,
      storyInterface: { assets: {} },
      director: {},
      world: { actors },
      ui: {},
    },
    movement: {
      setEnabled() {},
      remove(visual: FakeCharacter) { destroyedIds.push(visual.entity.id); },
      placeAll() {},
      register() {},
    },
    sceneOverrides: {
      refreshLoadout() {},
      noticeQuestChanges() {},
      syncHud() {},
      syncControlledCharacter() {},
      createActor(entity: EntityPlacement) {
        createdIds.push(entity.id);
        return makeCharacter(entity, actors[entity.actor]!);
      },
    },
  });
  scene.baseEntities = generateMapEntities(map, campaign, makeSprings(), 1, () => 0.99, entity => !placementMayBeInactive(entity));

  scene.refreshState();
  assert.deepEqual(scene.characters.map(c => c.entity.id).sort(), ['ally-standin', 'chest-1', 'sword-1']);
  assert.equal(scene.characters.some(c => c.entity.id === 'static-gated'), false);
  assert.equal(scene.characters.some(c => c.entity.id === 'cond-placement'), false);

  session.mark('show-gated');
  session.mark('show-cond');
  scene.refreshState();
  assert.deepEqual(scene.characters.map(c => c.entity.id).sort(), ['ally-standin', 'chest-1', 'cond-placement', 'static-gated', 'sword-1']);

  assert.equal(
    session.openChest({
      map,
      entity: 'chest-1',
      kind: 'ordinary',
      position: { x: 80, y: 48 },
      catalog: makeDrops(),
      stats,
      landing: () => ({ x: 80, y: 48 }),
    }),
    true,
  );
  scene.chestFades.set('chest-1', { stop() {}, pause() {}, resume() {} } as never);
  scene.refreshState();
  assert.equal(scene.characters.some(c => c.entity.id === 'chest-1'), true, '渐隐中的宝箱必须保留在场景中');

  scene.chestFades.delete('chest-1');
  scene.refreshState();
  assert.equal(scene.characters.some(c => c.entity.id === 'chest-1'), false, '渐隐结束后宝箱必须回收');
  assert.equal(destroyedIds.includes('chest-1'), true);

  session.legendaryWeapons.markPulled('arena', 'sword-1');
  scene.refreshState();
  assert.equal(scene.characters.some(c => c.entity.id === 'sword-1'), false, '已拔古剑必须回收');

  partyMembers.add('story-ally');
  partyRevision++;
  scene.refreshState();
  assert.equal(scene.characters.some(c => c.entity.id === 'ally-standin'), false, '伙伴入队后世界替身必须回收');

  partyMembers.delete('story-ally');
  partyRevision++;
  scene.refreshState();
  assert.equal(scene.characters.some(c => c.entity.id === 'ally-standin'), true, '伙伴离队后世界替身按需重新实例化');
  assert.ok(createdIds.includes('cond-placement'));
  assert.ok(createdIds.includes('static-gated'));
});

test('refreshState loads missing actor assets asynchronously before materializing newly visible placements and releases leases on destroy', async () => {
  const actorWithFiles = makeActor('delayed-npc', {
    clips: {
      'idle-south': {
        frameWidth: 16,
        frameHeight: 16,
        frames: 1,
        originX: 0.5,
        originY: 1,
        frameRate: 6,
        mirrorX: false,
        layers: [{ key: 'delayed-npc-south', file: 'assets/delayed-npc.png', blend: 'normal' }],
      },
    },
  });
  const placement: Campaign['placements'][number] = {
    id: 'delayed-placement',
    map: 'arena',
    actor: 'delayed-npc',
    authority: 'story',
    x: 96,
    y: 96,
    condition: { type: 'flag', flag: 'appear-now', value: true },
  };
  const campaign = makeCampaign({ placements: [placement] });
  const map = makeMap('arena');
  const session = new Session(campaign, undefined, undefined, makeItemCatalog());

  let resolveLoad!: (lease: { release(): void }) => void;
  let loadCalls = 0;
  let released = 0;
  const created: string[] = [];
  const scene = buildTestWorldScene(WorldScene, {
    map,
    characters: [],
    entities: [],
    player: { entity: { id: 'player' }, container: { x: 16, y: 16, active: true } },
    app: {
      session,
      campaign,
      storyInterface: { assets: {} },
      director: {},
      world: { actors: { 'delayed-npc': actorWithFiles } },
      ui: {},
    },
    movement: { setEnabled() {}, remove() {}, placeAll() {}, register() {} },
    sceneOverrides: {
      refreshLoadout() {},
      noticeQuestChanges() {},
      syncHud() {},
      syncControlledCharacter() {},
      loadAssets() {
        loadCalls++;
        return new Promise<{ release(): void }>(resolve => { resolveLoad = resolve; });
      },
      createActor(entity: EntityPlacement) {
        created.push(entity.id);
        return makeCharacter(entity, actorWithFiles);
      },
    },
  });
  scene.baseEntities = generateMapEntities(map, campaign, makeSprings(), 1, () => 0.99, entity => !placementMayBeInactive(entity));

  session.mark('appear-now');
  scene.refreshState();
  assert.equal(loadCalls, 1, '缺失贴图时应异步补载而非直接创建');
  assert.deepEqual(created, []);
  assert.equal(scene.characters.length, 0);

  session.mark('unrelated-flag');
  scene.refreshState();
  assert.equal(loadCalls, 1, '在途补载未完成前不应重复调用 loadAssets');

  let loadCalls2 = 0;
  let resolveLoad2!: (lease: { release(): void }) => void;
  const created2: string[] = [];
  const scene2 = buildTestWorldScene(WorldScene, {
    map,
    characters: [],
    entities: [],
    player: { entity: { id: 'player' }, container: { x: 16, y: 16, active: true } },
    app: {
      session,
      campaign,
      storyInterface: { assets: {} },
      director: {},
      world: { actors: { 'delayed-npc': actorWithFiles } },
      ui: {},
    },
    movement: { setEnabled() {}, remove() {}, placeAll() {}, register() {} },
    sceneOverrides: {
      refreshLoadout() {},
      noticeQuestChanges() {},
      syncHud() {},
      syncControlledCharacter() {},
      loadAssets() {
        loadCalls2++;
        return new Promise<{ release(): void }>(resolve => { resolveLoad2 = resolve; });
      },
      createActor(entity: EntityPlacement) {
        created2.push(entity.id);
        return makeCharacter(entity, actorWithFiles);
      },
    },
  });
  scene2.baseEntities = generateMapEntities(map, campaign, makeSprings(), 1, () => 0.99, entity => !placementMayBeInactive(entity));
  scene2.refreshState();
  assert.equal(loadCalls2, 1);
  resolveLoad2({ release() {} });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(created2, ['delayed-placement'], '补载完成后应自动实例化新可见角色');
  assert.equal(scene2.projectedActorIds.has('delayed-npc'), true);
  assert.equal(scene2.storyEntityAssets.length, 1);

  scene.destroyed = true;
  resolveLoad({ release() { released++; } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(released, 1, '场景销毁后完成的异步补载租约必须立即释放');
  assert.deepEqual(created, []);
});

test('resetSignature releases stale actor asset loads and keeps the new generation pending', async () => {
  const actorWithFiles = makeActor('delayed-npc', {
    clips: {
      'idle-south': {
        frameWidth: 16,
        frameHeight: 16,
        frames: 1,
        originX: 0.5,
        originY: 1,
        frameRate: 6,
        mirrorX: false,
        layers: [{ key: 'delayed-npc-south', file: 'assets/delayed-npc.png', blend: 'normal' }],
      },
    },
  });
  const placement: Campaign['placements'][number] = {
    id: 'delayed-placement',
    map: 'arena',
    actor: 'delayed-npc',
    authority: 'story',
    x: 96,
    y: 96,
    condition: { type: 'flag', flag: 'appear-now', value: true },
  };
  const campaign = makeCampaign({ placements: [placement] });
  const map = makeMap('arena');
  const session = new Session(campaign, undefined, undefined, makeItemCatalog());
  const resolvers: ((lease: { release(): void }) => void)[] = [];
  let loadCalls = 0;
  let released = 0;
  const created: string[] = [];
  const scene = buildTestWorldScene(WorldScene, {
    map,
    characters: [],
    entities: [],
    player: { entity: { id: 'player' }, container: { x: 16, y: 16, active: true } },
    app: {
      session,
      campaign,
      storyInterface: { assets: {} },
      director: {},
      world: { actors: { 'delayed-npc': actorWithFiles } },
      ui: {},
    },
    movement: { setEnabled() {}, remove() {}, placeAll() {}, register() {} },
    sceneOverrides: {
      outfits: { playerTownPose: undefined, adoptSceneTownPose() {} },
      projectEquipment: async () => {},
      rebuildTriggerIndex() {},
      refreshLoadout() {},
      noticeQuestChanges() {},
      syncHud() {},
      syncControlledCharacter() {},
      loadAssets() {
        loadCalls++;
        return new Promise<{ release(): void }>(resolve => { resolvers.push(resolve); });
      },
      createActor(entity: EntityPlacement) {
        created.push(entity.id);
        return makeCharacter(entity, actorWithFiles);
      },
    },
  });
  scene.baseEntities = generateMapEntities(map, campaign, makeSprings(), 1, () => 0.99, entity => !placementMayBeInactive(entity));

  session.mark('appear-now');
  scene.refreshState();
  assert.equal(loadCalls, 1);

  scene.storyProjection.resetSignature();
  scene.refreshState();
  assert.equal(loadCalls, 2, '复位后重新进入本图应重新补载缺失角色');
  resolvers[0]!({ release() { released++; } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(released, 1, '旧代次完成的异步补载租约必须立即释放');

  session.mark('after-reset');
  scene.refreshState();
  assert.equal(loadCalls, 2, '旧代次加载完成不得清掉新代次的在途记录');

  const projection = scene.projectStoryWorld(undefined, new AbortController().signal);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(loadCalls, 2, '正式投影必须等待正在进行的补载，不能重复请求同一角色资源');
  resolvers[1]!({ release() {} });
  await projection;
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(created, ['delayed-placement']);
  assert.equal(scene.projectedActorIds.has('delayed-npc'), true);
  assert.equal(scene.storyEntityAssets.length, 1);
});

test('captureStoryScene emits lightweight hidden records for unmaterialized placements so findSceneActor binds worldEntityId without Phaser objects', () => {
  const npcActor = makeActor('npc');
  const activeEntity: EntityPlacement = { id: 'static-visible', actor: 'npc', authority: 'static', x: 40, y: 40 };
  const inactivePlacement: Campaign['placements'][number] = {
    id: 'story-npc-150',
    map: 'arena',
    actor: 'npc',
    characterId: 'npc-150',
    authority: 'registered',
    x: 120,
    y: 88,
    facing: 'west',
    condition: { type: 'flag', flag: 'not-yet', value: true },
  };
  const campaign = makeCampaign({ placements: [inactivePlacement] });
  const map = makeMap('arena', { entities: [activeEntity] });
  const session = new Session(campaign, undefined, undefined, makeItemCatalog());

  const visibleChar = makeCharacter(activeEntity, npcActor);
  const playerChar = makeCharacter({ id: 'player', actor: 'hero', x: 16, y: 16 }, makeActor('hero'));
  const scene = buildTestWorldScene(WorldScene, {
    map,
    characters: [visibleChar],
    entities: [activeEntity],
    player: playerChar,
    app: {
      session,
      campaign,
      storyInterface: { assets: {} },
      director: {},
      world: { actors: { hero: makeActor('hero'), npc: npcActor } },
      ui: {},
    },
    movement: {
      position: (visual: FakeCharacter) => ({ x: visual.container.x, y: visual.container.y }),
      setEnabled() {},
      remove() {},
      placeAll() {},
      refreshShape() {},
      register() {},
    },
    sceneOverrides: {
      refreshLoadout() {},
      noticeQuestChanges() {},
      syncHud() {},
      syncControlledCharacter() {},
      setClip() {},
    },
  });
  scene.baseEntities = generateMapEntities(map, campaign, makeSprings(), 1, () => 0.99, entity => !placementMayBeInactive(entity));

  assert.equal(scene.characters.length, 1, '未激活的条件摆放不占用正式世界角色实例');
  const snapshot = scene.captureStoryScene();
  const inactiveRecord = findSceneActor(snapshot, {
    id: 'alias-150',
    actor: 'npc',
    binding: 'world',
    characterId: 'npc-150',
    worldEntityId: 'story-npc-150',
    x: 2048,
    y: 2048,
    facing: 'south',
    visible: false,
    unpositioned: true,
    inheritPosition: true,
  });
  assert.ok(inactiveRecord, 'captureStoryScene 仍能为未实例化的条件摆放提供轻量级 worldEntityId 绑定记录');
  assert.equal(inactiveRecord.visible, false);
  assert.equal(inactiveRecord.x, 120);
  assert.equal(inactiveRecord.y, 88);
  assert.equal(inactiveRecord.facing, 'west');

  assert.doesNotThrow(() => scene.restoreScenePositions({
    map: 'arena',
    actors: [
      { id: 'entity:static-visible', ref: { source: 'world', map: 'arena', entityId: 'static-visible' }, authority: 'static', actor: 'npc', x: 64, y: 72, facing: 'east', visible: true },
      { id: 'entity:story-npc-150', ref: { source: 'world', map: 'arena', entityId: 'story-npc-150' }, authority: 'registered', actor: 'npc', x: 120, y: 88, facing: 'west', visible: false },
    ],
  }));
});

test('openWorldEntry on official-style maps materializes only currently visible entities while retaining full baseEntities', async () => {
  const items = realItems();
  const rawDrops = JSON.parse(fs.readFileSync(new URL('../public/content/drops.json', import.meta.url), 'utf8'));
  const rawSprings = JSON.parse(fs.readFileSync(new URL('../public/content/springs.json', import.meta.url), 'utf8'));
  const map = makeMap('arena', {
    entities: [
      { id: 'static-visible', actor: 'npc', authority: 'static', x: 48, y: 48 },
      { id: 'static-gated', actor: 'npc', characterId: 'npc-gated', authority: 'static', x: 80, y: 48 },
    ],
  });
  const hiddenPlacement: Campaign['placements'][number] = {
    id: 'cond-placement',
    map: 'arena',
    actor: 'npc',
    characterId: 'npc-cond',
    authority: 'story',
    x: 112,
    y: 48,
    condition: { type: 'flag', flag: 'show-cond', value: true },
  };
  const campaign = makeCampaign({
    placements: [hiddenPlacement],
    entityRules: [
      { id: 'rule-gated', map: 'arena', actor: 'npc', characterId: 'npc-gated', condition: { type: 'flag', flag: 'show-gated', value: true } },
    ],
  });
  const session = new Session(campaign, undefined, undefined, items);
  const battle = JSON.parse(fs.readFileSync(new URL('../public/content/battle.json', import.meta.url), 'utf8'));
  const world = {
    version: 1,
    maps: [{ id: 'arena', name: 'arena', file: 'content/maps/arena.json' }],
    actors: { hero: makeActor('hero'), npc: makeActor('npc'), 'spring-empty': makeActor('spring-empty') },
    portraits: {},
    props: [],
  } as unknown as WorldIndex;

  const host = {
    phaserScene: createFakePhaserScene(),
    app: {
      world,
      campaign,
      items,
      battleCatalog: battle,
      session,
      content: {
        map: async () => map,
        drops: async () => rawDrops,
        springs: async () => rawSprings,
      },
      outfits: {},
      ui: { loading() {}, resetInput() {} },
      director: { onSkipProgress() {} },
    },
    request: new AbortController(),
    outfits: { warmPlayerPoses() {}, playerTownPose: undefined },
    prefetch: {
      assetInputs() { throw new Error('stop-after-map'); },
      activeStoryScripts: () => [],
    },
    entities: [] as EntityPlacement[],
    baseEntities: [] as EntityPlacement[],
  };

  await assert.rejects(
    openWorldEntry(host as never, {} as never, { map: map.id, x: 64, y: 64 }),
    /stop-after-map/,
  );
  assert.deepEqual(host.entities.map(entity => entity.id), ['static-visible']);
  assert.deepEqual(
    host.baseEntities.map(entity => entity.id).sort(),
    ['cond-placement', 'static-gated', 'static-visible'],
    '完整生成的实体必须保留在 baseEntities 供存档 generatedEntities 使用',
  );
});

function fakeLampContainer(x: number, y: number) {
  return {
    x,
    y,
    visible: true,
    active: true,
    alpha: 1,
    setVisible(value: boolean) { this.visible = value; return this; },
    setAlpha(value: number) { this.alpha = value; return this; },
    setDepth() { return this; },
    disableInteractive() { return this; },
    destroy() { this.active = false; },
  };
}

type LampTestHost = ReturnType<typeof buildTestWorldScene>;

function createLampMerchantHarness(options: {
  leaseBehavior?: (context: { host: LampTestHost; lease: { release(): void } }) => Promise<{ release(): void }>;
} = {}) {
  const items = makeItemCatalog();
  items.items.lamp = { ...makeItem('lamp'), name: '神灯', use: { kind: 'merchant' } };
  const campaign = makeCampaign();
  const actor = makeActor('lamp-dealer-007');
  const map = makeMap('review-camp');
  const session = new Session(campaign, undefined, undefined, items);
  session.storyWorld.apply({ kind: 'travel', destination: { map: map.id, x: 80, y: 80, facing: 'south' } });
  session.enterMap(map.id);
  session.bag.add('lamp', 2);
  const entry = session.bag.entries.find(value => value.item === 'lamp')!;
  const point = { x: 112, y: 80 };
  const registered: string[] = [];
  const created: string[] = [];
  let loads = 0;
  let releases = 0;
  const navigation = {
    nearestReachableBody: () => point,
    terrainFree: () => true,
    bodyTerrainFree: () => true,
    canPlaceBody: () => true,
    canPlace: () => true,
  };
  const movement = {
    navigation,
    place(visual: { container: { x: number; y: number } }, position: { x: number; y: number }) {
      visual.container.x = position.x;
      visual.container.y = position.y;
    },
    placeAll(values: readonly { visual: { container: { x: number; y: number } }; position: { x: number; y: number } }[]) {
      for (const value of values) {
        value.visual.container.x = value.position.x;
        value.visual.container.y = value.position.y;
      }
    },
    register(visual: { entity: { id: string } }) { registered.push(visual.entity.id); },
    remove() {},
    setEnabled() {},
    position(visual: { container: { x: number; y: number } }) {
      return { x: visual.container.x, y: visual.container.y };
    },
  };
  const playerActor = makeActor('hero');
  const player = {
    entity: { id: 'player', actor: playerActor.id, x: 80, y: 80 },
    actor: playerActor,
    container: fakeLampContainer(80, 80),
    clipName: 'idle-south',
    layers: [],
  };
  const harness: { state?: LampTestHost } = {};
  const state = buildTestWorldScene(WorldScene, {
    map,
    player: player as never,
    characters: [],
    entities: [],
    movement: movement as never,
    app: {
      session,
      campaign,
      items,
      world: { actors: { [actor.id]: actor, [playerActor.id]: playerActor } },
      shops: { lampShop: actor.id },
      storyInterface: { assets: {} },
      director: {},
      ui: {},
    },
    sceneOverrides: {
      refreshLoadout() {},
      noticeQuestChanges() {},
      syncHud() {},
      syncControlledCharacter() {},
      loadAssets: async () => {
        loads++;
        const lease = { release() { releases++; } };
        if (!options.leaseBehavior) return lease;
        if (!harness.state) throw new Error('场景尚未构建');
        return options.leaseBehavior({ host: harness.state, lease });
      },
      createActor(entity: EntityPlacement) {
        created.push(entity.id);
        const character = {
          entity,
          actor: actor,
          container: fakeLampContainer(entity.x, entity.y),
          marker: null,
          layers: [],
          clipName: 'idle-south',
        };
        movement.register(character);
        return character;
      },
    },
  });
  harness.state = state;
  state.storyProjection.markManagedEntities();
  return {
    state,
    session,
    entry,
    actor,
    registered,
    created,
    loads: () => loads,
    releases: () => releases,
  };
}

test('summoning two lamp merchants materializes each entity once and keeps the scene snapshot valid', async () => {
  const harness = createLampMerchantHarness();
  const { state, session, entry, actor, registered, created } = harness;
  const unsubscribe = session.subscribe(() => state.refreshState());
  try {
    state.refreshState();
    await state.summonLampMerchant(entry.id, new AbortController().signal);
    assert.deepEqual(state.characters.map(character => character.entity.id), ['lamp-merchant-1']);
    assert.equal(registered.filter(id => id === 'lamp-merchant-1').length, 1);
    assert.equal(created.filter(id => id === 'lamp-merchant-1').length, 1);
    assert.equal(harness.loads(), 1);
    assert.equal(harness.releases(), 0);
    assert.equal(state.storyEntityAssets.length, 1);
    assert.equal(state.projectedActorIds.has(actor.id), true);
    assert.doesNotThrow(() => validateSceneSnapshot(state.captureStoryScene()));

    await state.summonLampMerchant(entry.id, new AbortController().signal);
    assert.deepEqual(
      state.characters.map(character => character.entity.id).sort(),
      ['lamp-merchant-1', 'lamp-merchant-2'],
    );
    assert.equal(registered.filter(id => id === 'lamp-merchant-1').length, 1, 'lamp-merchant-1 只注册一次');
    assert.equal(registered.filter(id => id === 'lamp-merchant-2').length, 1, 'lamp-merchant-2 只注册一次');
    assert.equal(created.filter(id => id === 'lamp-merchant-2').length, 1, 'lamp-merchant-2 只创建一次');
    assert.equal(state.entities.filter(entity => entity.id === 'lamp-merchant-2').length, 1);
    assert.equal(harness.loads(), 2);
    assert.equal(harness.releases(), 0);
    assert.equal(state.storyEntityAssets.length, 2);
    assert.doesNotThrow(() => validateSceneSnapshot(state.captureStoryScene()));
  } finally {
    unsubscribe();
  }
});

test('lamp merchant summon failure releases leases and rolls back projected actor bookkeeping', async () => {
  {
    const harness = createLampMerchantHarness();
    harness.state.refreshState();
    await assert.rejects(() => harness.state.summonLampMerchant('missing-entry', new AbortController().signal));
    assert.equal(harness.state.projectedActorIds.has(harness.actor.id), false, '召唤失败后撤销本次新增的投影标记');
    assert.equal(harness.releases(), 1);
    assert.equal(harness.created.length, 0);
    assert.equal(harness.state.characters.length, 0);
    assert.equal(harness.state.storyEntityAssets.length, 0);
  }
  {
    const harness = createLampMerchantHarness({
      leaseBehavior: async () => { throw new Error('load failed'); },
    });
    harness.state.refreshState();
    await assert.rejects(() => harness.state.summonLampMerchant(harness.entry.id, new AbortController().signal), /load failed/);
    assert.equal(harness.state.projectedActorIds.has(harness.actor.id), false);
    assert.equal(harness.releases(), 0);
    assert.equal(harness.created.length, 0);
    assert.equal(harness.state.characters.length, 0);
  }
  {
    const controller = new AbortController();
    const harness = createLampMerchantHarness({
      leaseBehavior: async ({ lease }) => {
        controller.abort();
        return lease;
      },
    });
    harness.state.refreshState();
    await assert.rejects(() => harness.state.summonLampMerchant(harness.entry.id, controller.signal));
    assert.equal(harness.state.projectedActorIds.has(harness.actor.id), false);
    assert.equal(harness.releases(), 1);
    assert.equal(harness.created.length, 0);
    assert.equal(harness.state.characters.length, 0);
  }
  {
    const harness = createLampMerchantHarness({
      leaseBehavior: async ({ host, lease }) => {
        host.map = makeMap('elsewhere') as never;
        return lease;
      },
    });
    harness.state.refreshState();
    await assert.rejects(() => harness.state.summonLampMerchant(harness.entry.id, new AbortController().signal));
    assert.equal(harness.state.projectedActorIds.has(harness.actor.id), false);
    assert.equal(harness.releases(), 1);
    assert.equal(harness.created.length, 0);
    assert.equal(harness.state.characters.length, 0);
  }
});
