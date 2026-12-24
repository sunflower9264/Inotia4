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
import { validateSceneSnapshot, type SceneActorState, type SceneSnapshot } from '../src/domain/scene-snapshot.ts';
import { generateMapEntities, prepareSceneVisit } from '../src/domain/scene-visit.ts';
import { Session } from '../src/domain/session.ts';
import { parseSprings, type SpringCatalog } from '../src/domain/springs.ts';
import { findSceneActor } from '../src/domain/story-scene.ts';
import { isWorldEntityVisible, projectVisibleMapEntities } from '../src/domain/world-entity-visibility.ts';
import { parseCharacterStats } from '../src/application/content-validation.ts';
import { createFakePhaserScene, installPhaserStubHooks } from './support/world-combat-fixture.ts';
import { buildTestWorldScene, loadWorldSceneClass } from './support/world-scene-fixture.ts';

const WorldScene = await loadWorldSceneClass();

const phaserHook = installPhaserStubHooks();
const { WorldCombatSnapshotCoordinator } = await import('../src/scenes/world-combat-snapshot.ts');
const { planMapVisuals } = await import('../src/rendering/map-assets.ts');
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
    climate: 'sheltered' as const,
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

test('projectVisibleMapEntities projects base and authored entities, keeps invisible records, and applies appearance, chest, sword, and fade rules', () => {
  const chestActor = makeActor('chest', { chest: 'ordinary' });
  const swordActor = makeActor('sword', { service: 'legendary-sword' });
  const npcActor = makeActor('npc');
  const campaign = makeCampaign({
    placements: [{
      id: 'story-npc-2',
      map: 'arena',
      actor: 'npc',
      characterId: 'npc-2',
      authority: 'registered',
      x: 160,
      y: 64,
      facing: 'east',
      condition: { type: 'money', atLeast: 50 },
    }],
    entityRules: [
      { id: 'rule-npc', map: 'arena', actor: 'npc', characterId: 'npc-1', condition: { type: 'flag', flag: 'show-npc', value: true } },
    ],
  });
  const map = makeMap('arena', {
    entities: [
      { id: 'static-npc', actor: 'npc', characterId: 'npc-1', authority: 'static', x: 32, y: 32 },
      { id: 'chest-1', actor: 'chest', authority: 'static', x: 96, y: 32 },
      { id: 'sword-1', actor: 'sword', authority: 'static', x: 128, y: 32 },
      { id: 'base-sword', actor: 'base-sword', authority: 'static', x: 192, y: 32 },
    ],
  });
  const items = realItems();
  const stats = makeStats();
  const hero = new BattleCharacter('dark-knight', stats, items);
  const session = new Session(campaign, undefined, { classId: 'dark-knight', appearance: makeActor('hero') }, items, hero, undefined, stats);
  session.enterMap('arena');

  const actors = {
    npc: npcActor,
    chest: chestActor,
    sword: swordActor,
    'base-sword': makeActor('base-sword'),
  };
  const project = (fadingEntityIds?: ReadonlySet<string>) => projectVisibleMapEntities({
    session,
    map,
    campaign,
    actors,
    actorAppearance: actor => actor === 'base-sword' ? 'sword' : actor,
    ...(fadingEntityIds ? { fadingEntityIds } : {}),
  });
  const byId = (entities: ReturnType<typeof project>) => new Map(entities.map(entity => [entity.id, entity]));

  const initial = byId(project());
  assert.equal(initial.get('static-npc')?.visible, false, '未满足实体规则的静态人物仍保留不可见记录');
  assert.equal(initial.get('story-npc-2')?.visible, false, '未满足条件的剧情摆放仍保留不可见记录');
  assert.equal(initial.get('chest-1')?.visible, true);
  assert.equal(initial.get('sword-1')?.visible, true);
  assert.equal(initial.get('base-sword')?.visible, true, '更换外观后的古剑仍是可见的');

  session.mark('show-npc');
  session.gainMoney(50);
  const revealed = byId(project());
  assert.equal(revealed.get('static-npc')?.visible, true);
  assert.equal(revealed.get('story-npc-2')?.visible, true);

  assert.equal(session.openChest({
    map,
    entity: 'chest-1',
    kind: 'ordinary',
    position: { x: 96, y: 32 },
    catalog: makeDrops(),
    stats,
    landing: () => ({ x: 96, y: 32 }),
  }), true);
  assert.equal(byId(project()).get('chest-1')?.visible, false, '已开启宝箱不可见');
  assert.equal(byId(project(new Set(['chest-1']))).get('chest-1')?.visible, true, '淡出中的宝箱仍可见');

  session.legendaryWeapons.markPulled('arena', 'sword-1');
  session.legendaryWeapons.markPulled('arena', 'base-sword');
  const consumed = byId(project());
  assert.equal(consumed.get('sword-1')?.visible, false, '已拔古剑不可见');
  assert.equal(consumed.get('base-sword')?.visible, false, '按外观角色判定已拔古剑不可见');

  const authored = campaign.placements.filter(placement => placement.map === 'arena');
  const subset = projectVisibleMapEntities({
    session,
    map,
    campaign,
    actors,
    authoredEntities: authored,
    actorAppearance: actor => actor === 'base-sword' ? 'sword' : actor,
  });
  assert.deepEqual(new Set(subset.map(entity => entity.id)), new Set(consumed.keys()));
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
  const hero = new BattleCharacter('dark-knight', stats, items);
  const partyMembers = new Set<string>();
  let partyRevision = 0;
  const session = new Session(campaign, undefined, { classId: 'dark-knight', appearance: makeActor('hero') }, items, hero, undefined, stats);
  Object.defineProperty(session, 'party', {
    configurable: true,
    value: {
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

test('restoreScenePositions skips stage-hidden actors and restores visible actors in the same snapshot', () => {
  const npcActor = makeActor('npc');
  const visibleEntity: EntityPlacement = { id: 'visible-npc', actor: 'npc', authority: 'static', x: 80, y: 72 };
  const hiddenEntity: EntityPlacement = { id: 'hidden-npc', actor: 'npc', authority: 'static', x: 120, y: 72 };
  const visibleChar = makeCharacter(visibleEntity, npcActor);
  const hiddenChar = makeCharacter(hiddenEntity, npcActor);
  const hiddenCalls: string[] = [];
  const hiddenContainer = hiddenChar.container;
  const rawSetVisible = hiddenContainer.setVisible.bind(hiddenContainer);
  const rawSetAlpha = hiddenContainer.setAlpha.bind(hiddenContainer);
  hiddenContainer.setVisible = value => {
    hiddenCalls.push('setVisible');
    return rawSetVisible(value);
  };
  hiddenContainer.setAlpha = value => {
    hiddenCalls.push('setAlpha');
    return rawSetAlpha(value);
  };
  const placed: FakeCharacter[] = [];
  const clipCalls: string[] = [];
  const scene = buildTestWorldScene(WorldScene, {
    map: makeMap('arena'),
    characters: [visibleChar, hiddenChar],
    player: { entity: { id: 'player' }, container: { x: 16, y: 16, active: true } },
    app: {
      session: {},
      storyInterface: { assets: {} },
      director: {},
      world: { actors: { npc: npcActor } },
      ui: {},
    },
    movement: {
      placeAll(entries: { visual: FakeCharacter; position: { x: number; y: number } }[]) {
        for (const entry of entries) {
          Object.assign(entry.visual.container, entry.position);
          placed.push(entry.visual);
        }
      },
      setEnabled() {},
      remove() {},
      register() {},
    },
    sceneOverrides: {
      setClip(character: FakeCharacter, name: string) { clipCalls.push(`${character.entity.id}:${name}`); },
      refreshLoadout() {},
      noticeQuestChanges() {},
      syncHud() {},
      syncControlledCharacter() {},
    },
  });
  const snapshot: SceneSnapshot = {
    map: 'arena',
    actors: [
      {
        id: 'entity:visible-npc',
        ref: { source: 'world', map: 'arena', entityId: 'visible-npc' },
        authority: 'static',
        actor: 'npc',
        x: 64,
        y: 80,
        facing: 'east',
        visible: true,
        alpha: 0.5,
      },
      {
        id: 'entity:hidden-npc',
        ref: { source: 'world', map: 'arena', entityId: 'hidden-npc' },
        authority: 'static',
        actor: 'npc',
        x: 200,
        y: 200,
        facing: 'west',
        visible: false,
        alpha: 0,
        stageHidden: true,
      },
    ],
  };

  scene.restoreScenePositions(snapshot);

  assert.deepEqual(clipCalls, ['visible-npc:idle-east'], '舞台临时隐藏的角色不切换朝向');
  assert.deepEqual(placed, [visibleChar], '只把可见角色交给落位');
  assert.deepEqual(hiddenCalls, [], '舞台临时隐藏的角色不改可见性和透明度');
  assert.deepEqual([hiddenChar.container.x, hiddenChar.container.y], [120, 72], '舞台临时隐藏的角色保持原位置');
  assert.equal(hiddenChar.container.visible, true);
  assert.equal(hiddenChar.container.alpha, 1);
  assert.deepEqual([visibleChar.container.x, visibleChar.container.y], [64, 80]);
  assert.equal(visibleChar.container.visible, true);
  assert.equal(visibleChar.container.alpha, 0.5);
});

test('openWorldEntry on busy official maps materializes only currently visible entities while retaining full baseEntities', async () => {
  const world = JSON.parse(fs.readFileSync(new URL('../public/content/world.json', import.meta.url), 'utf8')) as WorldIndex;
  const campaign = JSON.parse(fs.readFileSync(new URL('../public/content/campaign.json', import.meta.url), 'utf8')) as Campaign;
  const rawDrops = JSON.parse(fs.readFileSync(new URL('../public/content/drops.json', import.meta.url), 'utf8'));
  const rawSprings = JSON.parse(fs.readFileSync(new URL('../public/content/springs.json', import.meta.url), 'utf8'));
  const springs = parseSprings(rawSprings);
  const items = realItems();
  const stats = makeStats();
  const battle = JSON.parse(fs.readFileSync(new URL('../public/content/battle.json', import.meta.url), 'utf8')) as BattleCatalog;
  const wardrobe = JSON.parse(fs.readFileSync(new URL('../public/content/wardrobe.json', import.meta.url), 'utf8'));
  const companions = JSON.parse(fs.readFileSync(new URL('../public/content/companions.json', import.meta.url), 'utf8'));

  const expectedCounts = [
    { mapId: 'training-dungeon-one', minHidden: 20 },
    { mapId: 'inside-arnen-castle01-8b6ce276', minHidden: 18 },
  ] as const;

  for (const { mapId, minHidden } of expectedCounts) {
    const ref = world.maps.find(m => m.id === mapId)!;
    const map = JSON.parse(fs.readFileSync(new URL(`../public/${ref.file}`, import.meta.url), 'utf8')) as WorldMap;
    const hero = new BattleCharacter('dark-knight', stats, items);
    const session = new Session(campaign, undefined, { classId: 'dark-knight', appearance: world.actors[campaign.start.actor]! }, items, hero, battle, stats);

    const createdEntityIds: string[] = [];
    const phaserScene = createFakePhaserScene();
    const baseAdd = phaserScene.add as unknown as Record<string, unknown>;
    Object.assign(baseAdd, {
      image: () => ({ setOrigin() { return this; }, setDepth() { return this; }, setVisible() { return this; }, setAlpha() { return this; }, destroy() {} }),
      layer: () => ({ setDepth() { return this; }, add() { return this; }, destroy() {} }),
    });
    const host = {
      phaserScene,
      app: {
        world,
        campaign,
        battleCatalog: battle,
        items,
        characterStats: stats,
        session,
        wardrobe,
        statusHud: { assets: {}, buffIcons: { catalog: {} } },
        controlSkin: {},
        storyInterface: { assets: {}, portraits: {}, player: {} },
        companions,
        ui: {
          loading() {},
          loaded() {},
          resetInput() {},
          loadingState: null,
          preloadPortraits: async () => {},
          setWorldRebuildCover() {},
        },
        director: { busy: true, onSkipProgress(_phase: string) {} },
        checkpoint: { available: true },
        content: {
          map: async () => map,
          drops: async () => rawDrops,
          springs: async () => rawSprings,
        },
        releaseStoryPrefetch() {},
        clearMapPrefetch() {},
        retainMapAssets() {},
      },
      request: new AbortController(),
      outfits: {
        warmPlayerPoses() {},
        prepareEntryOutfit: async () => world.actors[campaign.start.actor]!,
      },
      shortcuts: { refreshLoadout() {} },
      loot: { refresh() {}, recipient: () => undefined },
      triggers: { setExitTrigger() {}, storyWorldContext: () => ({}) },
      prefetch: {
        assetInputs: () => ({
          world,
          campaign,
          battle,
          items,
          wardrobe,
          drops: rawDrops,
          springs,
          statusHud: { assets: {}, buffIcons: { catalog: {} } },
          controlSkin: {},
          storyInterface: { assets: {}, portraits: {}, player: {} },
          storyWorld: session.storyWorld,
          companions,
          hero,
          playerBase: world.actors[campaign.start.actor]!,
        }),
        activeStoryScripts: () => [],
      },
      readiness: { holdEntryLoading: async () => {} },
      storyProjection: {
        markManagedEntities() {},
        locationProjectionSignature: () => 'sig',
      },
      projectedActorIds: new Set<string>(),
      worldHud: { mount() {}, mountMinimap() {} },
      stageOccluded: false,
      canControl: false,
      canCombatControl: false,
      baseEntities: [] as EntityPlacement[],
      entities: [] as EntityPlacement[],
      characters: [] as FakeCharacter[],
      charactersRevision: 0,
      entryInputGate: false,
      facing: 'south' as const,
      loadingWorld: true,
      checkpointPending: false,
      near: null,
      createActor(entity: EntityPlacement) {
        if (entity.id !== 'player') createdEntityIds.push(entity.id);
        return makeCharacter(entity, world.actors[entity.actor]!);
      },
      setClip() {},
      refreshState() {},
      restoreScenePositions() {},
      syncControlledCharacter() {},
      restoreTriggerContacts() {},
      resizeView() {},
      trimTextures() {},
      captureEntryCheckpoint() {},
      ensureStoryAssets: async () => {},
      attackKey() {},
      useShortcutItem() {},
      switchMember() {},
      switchControlled() { return false; },
    };

    const abortAfterPlan = new AbortController();
    host.request = abortAfterPlan;
    host.app.director.onSkipProgress = (phase: string) => {
      if (phase === 'assets-start') abortAfterPlan.abort(new DOMException('stop-after-plan', 'AbortError'));
    };
    await assert.rejects(
      openWorldEntry(host as never, {
        applyNoclip() {},
        rebuildTriggerIndex() {},
        restoreDrainedSprings() {},
        syncStageOcclusion() {},
        resetPeriodicCheckpointBaseline() {},
        setPendingCheckpointReason() {},
        playStory: async () => false,
      }, { map: mapId, x: 64, y: 64, suppressEntry: true }),
      { name: 'AbortError' },
    );

    const hiddenCount = host.baseEntities.length - host.entities.length;
    assert.ok(
      hiddenCount >= minHidden,
      `${mapId}: 预期跳过至少 ${minHidden} 个未激活实体，实际 base=${host.baseEntities.length}, visible=${host.entities.length}`,
    );
    assert.ok(host.entities.length > 0, `${mapId} 仍保留当前可见实体`);

    const assetInputs = host.prefetch.assetInputs();
    const conservative = planMapVisuals(map, assetInputs as never, { scripts: [] });
    const filtered = planMapVisuals(map, assetInputs as never, { entities: host.entities, scripts: [] });
    assert.ok(
      filtered.actorIds.size < conservative.actorIds.size,
      `${mapId}: 按当前可见实体规划的素材角色数 (${filtered.actorIds.size}) 必须小于保守全集 (${conservative.actorIds.size})`,
    );
    for (const entity of host.entities) {
      assert.equal(filtered.actorIds.has(entity.actor), true, `${mapId}: 可见实体 ${entity.id} 的角色贴图必须包含在规划中`);
    }
    assert.equal(createdEntityIds.length, 0);
  }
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
  const read = <T>(file: string): T => JSON.parse(fs.readFileSync(new URL(`../public/${file}`, import.meta.url), 'utf8')) as T;
  const world = read<WorldIndex>('content/world.json');
  const campaign = read<Campaign>('content/campaign.json');
  const items = read<ItemCatalog>('content/items.json');
  const actor = world.actors['lamp-dealer-007']!;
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
  const playerActor = world.actors[campaign.start.actor]!;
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
          actor: world.actors[entity.actor] ?? actor,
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
