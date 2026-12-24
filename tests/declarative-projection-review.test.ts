import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import type { BattleCatalog } from '../src/domain/battle.ts';
import type { Campaign, CampaignQuest } from '../src/domain/campaign.ts';
import { BattleCharacter, type CharacterStatsCatalog } from '../src/domain/character-stats.ts';
import type { ActorDefinition, EntityPlacement, WorldMap } from '../src/domain/content.ts';
import type { DropCatalog } from '../src/domain/drops.ts';
import type { ItemCatalog } from '../src/domain/items.ts';
import { generateMapEntities } from '../src/domain/scene-visit.ts';
import { Session } from '../src/domain/session.ts';
import type { SpringCatalog } from '../src/domain/springs.ts';
import { StoryWorldState } from '../src/domain/story-world.ts';
import { parseCharacterStats } from '../src/application/content-validation.ts';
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
    layers: [{ key: `${id}-${facing}`, file: `assets/${id}-${facing}.png`, blend: 'normal' as const }],
  });
  return {
    id,
    name: id,
    description: '',
    portrait: null,
    collision: { x: -8, y: -8, width: 16, height: 16 },
    clips: { 'idle-south': idle('south'), 'idle-east': idle('east') },
    ...extra,
  };
}

/** 测试环境没有图集映射，清空图层文件让动作按纹理键走。 */
function stripActorFiles(actor: ActorDefinition): ActorDefinition {
  const clips: ActorDefinition['clips'] = {};
  for (const [name, clip] of Object.entries(actor.clips) as [keyof ActorDefinition['clips'], typeof actor.clips[keyof ActorDefinition['clips']] | undefined][]) {
    if (!clip) continue;
    clips[name] = { ...clip, layers: clip.layers.map(layer => ({ ...layer, file: '' })) };
  }
  return { ...actor, clips };
}

function makeStats(): CharacterStatsCatalog {  return parseCharacterStats(JSON.parse(fs.readFileSync(new URL('../public/content/character-stats.json', import.meta.url), 'utf8')));
}

function makeQuest(id: string, patch: Partial<CampaignQuest> = {}): CampaignQuest {
  return {
    id,
    title: id,
    description: id,
    giver: 'elder',
    guidance: { available: '接取', active: '进行' },
    goals: [{ id: 'g-hunt', kind: 'defeat', target: 'wolf', quantity: 5 }],
    completion: 'all',
    progressText: '继续',
    completeText: '完成',
    ...patch,
  };
}

function makeCampaign(patch: Partial<Campaign> = {}): Campaign {
  return {
    version: 2,
    contentVersion: 1,
    start: { map: 'arena', x: 64, y: 64, actor: 'hero', facing: 'south', script: 'intro' },
    scripts: {
      intro: {
        entry: 'n1',
        nodes: [{ id: 'n1', presentation: [], commands: [], exit: { type: 'end' } }],
      },
    },
    events: [{ id: 'ev-unlock', source: 'event', map: 'arena', script: 'intro' }],
    quests: [makeQuest('q-hunt')],
    questGroups: [{ id: 'g-main', title: '主线', kind: 'main', questIds: ['q-hunt'] }],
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

function makeSprings(): SpringCatalog {
  return { version: 1, empty: 'spring-empty', springs: [], effects: [] };
}

function realItems(): ItemCatalog {
  return JSON.parse(fs.readFileSync(new URL('../public/content/items.json', import.meta.url), 'utf8')) as ItemCatalog;
}

function makeDrops(): DropCatalog {
  return JSON.parse(fs.readFileSync(new URL('../public/content/drops.json', import.meta.url), 'utf8')) as DropCatalog;
}

function makeSession(campaign: Campaign): Session {
  const items = realItems();
  const stats = makeStats();
  const hero = new BattleCharacter('dark-knight', stats, items);
  return new Session(campaign, undefined, { classId: 'dark-knight', appearance: makeActor('hero') }, items, hero, undefined, stats);
}

interface FakeCharacter {
  entity: EntityPlacement;
  actor: Record<string, unknown>;
  container: { x: number; y: number; visible: boolean; alpha: number; active: boolean; setVisible(value: boolean): FakeCharacter['container']; setAlpha(value: number): FakeCharacter['container']; destroy(): void };
}

function makeCharacter(entity: EntityPlacement, actor: Record<string, unknown> = {}): FakeCharacter {
  const container: FakeCharacter['container'] = {
    x: entity.x ?? 0,
    y: entity.y ?? 0,
    visible: true,
    alpha: 1,
    active: true,
    setVisible(value: boolean) { this.visible = value; return this; },
    setAlpha(value: number) { this.alpha = value; return this; },
    destroy() { this.active = false; },
  };
  return { entity, actor: { id: entity.actor, ...actor }, container };
}

/** 观察正式世界刷新时的显隐与碰撞开关。 */
function refreshHarness(session: Session, characters: FakeCharacter[], map: WorldMap) {
  const enabled: boolean[] = [];
  const clipNames: string[] = [];
  const scene = buildTestWorldScene(WorldScene, {
    map,
    characters,
    player: { entity: { id: 'player' }, container: { x: 64, y: 64, active: true } },
    app: {
      session,
      campaign: session.campaign,
      storyInterface: { assets: {} },
      director: {},
      world: { actors: { barricade: makeActor('barricade'), npc: makeActor('npc') } },
      ui: {},
    },
    movement: { setEnabled: (_visual: unknown, value: boolean) => enabled.push(value), remove() {}, placeAll() {}, register() {} },
    sceneOverrides: {
      refreshLoadout() {},
      noticeQuestChanges() {},
      syncHud() {},
      syncControlledCharacter() {},
      setClip(_character: unknown, name: string) { clipNames.push(name); },
      loadAssets: async () => ({ release() {} }),
    },
  });
  return { scene, enabled, clipNames };
}

test('entity rules gate a static actor on the first world refresh and re-apply after the rule flips mid-visit', () => {
  const campaign = makeCampaign({
    entityRules: [
      { id: 'rule-gate', map: 'arena', actor: 'barricade', characterId: 'npc-120', condition: { type: 'event', event: 'ev-unlock', status: 'completed' } },
      { id: 'rule-sign', map: 'arena', actor: 'barricade', characterId: 'npc-121', condition: { type: 'not', condition: { type: 'event', event: 'ev-unlock', status: 'completed' } } },
    ],
  });
  const session = makeSession(campaign);
  const gate = makeCharacter({ id: 'gate', actor: 'barricade', characterId: 'npc-120', authority: 'static', x: 16, y: 16 });
  const sign = makeCharacter({ id: 'sign', actor: 'barricade', characterId: 'npc-121', authority: 'static', x: 32, y: 16 });
  const { scene, enabled } = refreshHarness(session, [gate, sign], makeMap('arena'));

  scene.refreshState();
  assert.equal(gate.container.visible, false, '事件未完成时被规则隐藏');
  assert.equal(sign.container.visible, true, '反向规则在事件完成前保持可见');
  assert.deepEqual(enabled, [false, true]);

  session.adoptRuntime({ ...session.runtimeState, completedEvents: ['ev-unlock'] });
  scene.refreshState();
  assert.equal(gate.container.visible, true, '事件完成后首次刷新必须重新投影规则');
  assert.equal(sign.container.visible, false, '规则翻为不成立后必须立即隐藏');
  assert.deepEqual(enabled, [false, true, true, false]);
});

test('a declarative registered placement appears and disappears with its own condition across story revisions', async () => {
  const placement = {
    id: 'story-npc-7',
    map: 'arena',
    actor: 'npc',
    characterId: 'npc-7',
    authority: 'registered' as const,
    x: 64,
    y: 96,
    facing: 'east' as const,
    condition: { type: 'event' as const, event: 'ev-unlock', status: 'completed' as const },
  };
  const campaign = makeCampaign({ placements: [placement] });
  const session = makeSession(campaign);
  const staticEntity: EntityPlacement = { id: 'static-sign', actor: 'barricade', characterId: 'npc-7', authority: 'static', x: 64, y: 96 };
  const map = makeMap('arena', { entities: [staticEntity] });
  const staticCharacter = makeCharacter(staticEntity);
  const created: FakeCharacter[] = [];
  const { scene, clipNames } = refreshHarness(session, [staticCharacter], map);
  const state = scene as unknown as {
    baseEntities: EntityPlacement[];
    createActor(entity: EntityPlacement): FakeCharacter;
    projectedActorIds: Set<string>;
    entities: EntityPlacement[];
  };
  state.baseEntities = generateMapEntities(map, campaign, makeSprings(), 1, () => 0.99, entity => entity.authority !== 'registered');
  state.projectedActorIds.add('barricade');
  state.projectedActorIds.add('npc');
  state.createActor = entity => {
    const character = makeCharacter(entity);
    created.push(character);
    return character;
  };
  const projected = (id: string) => scene.characters.find(character => character.entity.id === id);

  await scene.projectStoryWorld(undefined, new AbortController().signal);
  assert.equal(state.entities.some(entity => entity.id === 'static-sign'), true, '条件未成立时静态副本占位');
  assert.equal(projected('story-npc-7'), undefined, '条件未成立的迁徙摆放不得按隐藏对象实例化');
  assert.equal(state.entities.some(entity => entity.id === 'story-npc-7'), false);
  assert.equal(staticCharacter.container.visible, true);

  session.adoptRuntime({ ...session.runtimeState, completedEvents: ['ev-unlock'] });
  await scene.projectStoryWorld(undefined, new AbortController().signal);
  assert.deepEqual(state.entities.map(entity => entity.id), ['story-npc-7'], '条件成立后由登记摆放接管并移除静态副本');
  const activePlacement = projected('story-npc-7');
  assert.equal(activePlacement?.container.visible, true);
  assert.equal(clipNames.includes('idle-east'), true, '登记摆放声明的朝向必须生效');
  assert.equal(staticCharacter.container.active, false, '被接管的静态副本从场景移除');

  session.adoptRuntime({ ...session.runtimeState, completedEvents: [] });
  await scene.projectStoryWorld(undefined, new AbortController().signal);
  assert.equal(state.entities.some(entity => entity.id === 'static-sign'), true, '条件撤销后恢复静态副本');
  assert.equal(projected('story-npc-7'), undefined, '条件撤销后迁徙摆放立即回收，不留下隐藏对象');
  assert.equal(activePlacement?.container.active, false, '已回收的迁徙摆放容器必须销毁');
  assert.equal(session.storyWorld.isPlaced('story-npc-7', 'arena'), false, '条件撤销不能写成剧情摆放状态');
});

test('scene chest interaction reads the story one-time record for campaign chests and the ordinary record for static chests', () => {
  const campaign = makeCampaign({
    placements: [
      {
        id: 'story-boss-chest-1',
        map: 'arena',
        actor: 'boss-chest',
        authority: 'story',
        x: 128,
        y: 128,
        condition: { type: 'always', value: true },
      },
    ],
  });
  const session = makeSession(campaign);
  const drops = makeDrops();
  const stats = makeStats();
  const arena = makeMap('arena');
  const storyChest = makeCharacter({ id: 'story-boss-chest-1', actor: 'boss-chest', authority: 'story', x: 128, y: 128 }, { chest: 'improved' });
  const staticChest = makeCharacter({ id: 'static-chest-1', actor: 'ordinary-chest', authority: 'static', x: 64, y: 64 }, { chest: 'ordinary' });
  const scene = buildTestWorldScene(WorldScene, {
    map: arena,
    app: { session },
    characters: [storyChest, staticChest],
  });

  assert.equal(scene.interactions.chestOpened(storyChest as never), false);
  assert.equal(scene.interactions.chestOpened(staticChest as never), false);
  session.enterMap('arena');
  assert.equal(session.openChest({ map: arena, entity: 'story-boss-chest-1', kind: 'improved', position: { x: 128, y: 128 }, catalog: drops, stats, landing: () => ({ x: 128, y: 128 }) }), true);
  assert.equal(session.openChest({ map: arena, entity: 'static-chest-1', kind: 'ordinary', position: { x: 64, y: 64 }, catalog: drops, stats, landing: () => ({ x: 64, y: 64 }) }), true);
  assert.equal(scene.interactions.chestOpened(storyChest as never), true);
  assert.equal(scene.interactions.chestOpened(staticChest as never), true);

  const records = session.chests.captureState();
  assert.deepEqual(records.consumed, ['arena:story-boss-chest-1'], '剧情宝箱走一次性消耗记录');
  assert.deepEqual(records.opened, ['arena:static-chest-1'], '静态宝箱不得被当成一次性宝箱');

  session.enterMap('town');
  session.enterMap('arena');
  assert.equal(scene.interactions.chestOpened(storyChest as never), true, '跨访问仍保持开启');
  assert.equal(scene.interactions.chestOpened(staticChest as never), true);
});

test('story one-time chest state is keyed per map and never leaks onto static chests', () => {
  const campaign = makeCampaign({
    placements: [{
      id: 'shared-chest',
      map: 'arena',
      actor: 'boss-chest',
      authority: 'story',
      x: 128,
      y: 128,
      condition: { type: 'always', value: true },
    }],
  });
  const session = makeSession(campaign);
  assert.equal(session.isOneTimeChest('arena', 'shared-chest'), true);
  assert.equal(session.isOneTimeChest('town', 'shared-chest'), false, '不同地图的同编号实体不共享一次性状态');
  assert.equal(session.isOneTimeChest('arena', 'static-chest-1'), false, '静态宝箱不得被当成一次性宝箱');
});

test('world entry creation honors the facing declared on a campaign placement', () => {
  const world = JSON.parse(fs.readFileSync(new URL('../public/content/world.json', import.meta.url), 'utf8')) as { actors: Record<string, ActorDefinition> };
  const kiyan = stripActorFiles(world.actors['kiyan']!);
  const campaign = makeCampaign({
    placements: [{
      id: 'story-npc-7',
      map: 'arena',
      actor: 'kiyan',
      authority: 'registered',
      x: 64,
      y: 96,
      facing: 'east',
      condition: { type: 'always', value: true },
    }],
  });
  const session = makeSession(campaign);
  const scene = buildTestWorldScene(WorldScene, {
    map: makeMap('arena'),
    app: { session, campaign, world: { actors: { kiyan } } },
    movement: { register() {} } as never,
  });

  const declared = scene.createActor({ id: 'story-npc-7', actor: 'kiyan', authority: 'registered', x: 64, y: 96, facing: 'east' } as EntityPlacement);
  assert.equal(declared.clipName, 'idle-east', '摆放声明的朝向必须在进图创建时生效');

  session.storyWorld.apply({ kind: 'place', entity: { id: 'story-npc-7', map: 'arena', actor: 'kiyan', authority: 'registered', x: 64, y: 96, facing: 'south' } });
  const stored = scene.createActor({ id: 'story-npc-7', actor: 'kiyan', authority: 'registered', x: 64, y: 96, facing: 'east' } as EntityPlacement);
  assert.equal(stored.clipName, 'idle-south', '剧情运行时写入的同图朝向优先于摆放声明');
});

test('planMapVisuals loads only the encounter barriers that belong to the requested map', async () => {
  const { registerHooks } = await import('node:module');
  const hook = registerHooks({
    resolve(specifier, context, next) {
      return specifier === 'phaser'
        ? { url: 'data:text/javascript,export default {Scene:class{},Physics:{Arcade:{Body:class{}}},BlendModes:{NORMAL:0,ADD:1,MULTIPLY:2,SCREEN:3}}', shortCircuit: true }
        : next(specifier, context);
    },
  });
  const { planMapVisuals } = await import('../src/rendering/map-assets.ts');
  hook.deregister();

  const world = makeWorldIndex(['arena', 'other'], {
    hero: makeActor('hero'),
    'arena-barrier': makeActor('arena-barrier'),
    'other-barrier': makeActor('other-barrier'),
    'stage-barrier': makeActor('stage-barrier'),
  });
  const campaign = makeCampaign({
    scripts: {
      intro: {
        entry: 'n1',
        nodes: [{
          id: 'n1',
          presentation: [],
          commands: [{
            type: 'world',
            command: {
              kind: 'encounter',
              encounter: {
                id: 'stage-enc',
                map: 'other',
                mapFromStage: true,
                status: 'prepared',
                spawns: [{ id: 's1', enemyId: 'wolf', x: 32, y: 32 }],
                barriers: [{ id: 'b-stage', actor: 'stage-barrier', x: 24, y: 24 }],
              },
            },
          }],
          exit: {
            type: 'waitEncounter',
            encounter: {
              id: 'other-enc',
              map: 'other',
              status: 'prepared',
              spawns: [{ id: 's1', enemyId: 'wolf', x: 32, y: 32 }],
              barriers: [{ id: 'b-other', actor: 'other-barrier', x: 24, y: 24 }],
            },
            outcomes: { won: { script: 'intro', node: 'done' } },
          },
        }, { id: 'done', presentation: [], commands: [], exit: { type: 'end' } }],
      },
    },
  });
  const storyWorld = new StoryWorldState();
  storyWorld.apply({
    kind: 'encounter',
    encounter: {
      id: 'active-enc',
      map: 'arena',
      status: 'active',
      spawns: [{ id: 's1', enemyId: 'wolf', x: 64, y: 64 }],
      barriers: [{ id: 'b-arena', actor: 'arena-barrier', x: 64, y: 64 }],
    },
  });
  const inputs = {
    world,
    campaign,
    battle: makeBattleCatalog(),
    items: realItems(),
    wardrobe: { textures: [], attacks: {}, dualWieldAttacks: {}, skillStances: {} },
    drops: makeDrops(),
    springs: makeSprings(),
    statusHud: { assets: {}, buffIcons: {} },
    controlSkin: {},
    storyInterface: { assets: {}, portraits: {}, player: {} },
    storyWorld,
    companions: { definitions: {} },
    hero: { level: 1, classId: 'warrior' },
    playerBase: world.actors['hero']!,
  } as unknown as Parameters<typeof planMapVisuals>[1];

  const arena = planMapVisuals(makeMap('arena'), inputs, { scripts: ['intro'] });
  assert.equal(arena.actorIds.has('arena-barrier'), true, '本图进行中遭遇的路障必须预载');
  assert.equal(arena.actorIds.has('other-barrier'), false, '其他图的遭遇路障不得串图');
  assert.equal(arena.actorIds.has('stage-barrier'), true, 'mapFromStage 遭遇按运行时地图保守预载');

  const other = planMapVisuals(makeMap('other'), inputs, { scripts: ['intro'] });
  assert.equal(other.actorIds.has('other-barrier'), true);
  assert.equal(other.actorIds.has('arena-barrier'), false, '本图之外的进行中遭遇不得串图');
});

test('refreshState restores container alpha to 1 for non-fading visible characters after a stale faded snapshot', () => {
  const campaign = makeCampaign({
    placements: [{
      id: 'story-box-1',
      map: 'arena',
      actor: 'npc',
      authority: 'story',
      x: 128,
      y: 128,
      condition: { type: 'always', value: true },
    }],
  });
  const session = makeSession(campaign);
  const box = makeCharacter({ id: 'story-box-1', actor: 'npc', authority: 'story', x: 128, y: 128 });
  box.container.visible = false;
  box.container.alpha = 0;

  const fadingChest = makeCharacter({ id: 'fading-chest', actor: 'ordinary-chest', authority: 'static', x: 160, y: 128 }, { chest: 'ordinary' });
  fadingChest.container.visible = true;
  fadingChest.container.alpha = 0.2;

  const { scene } = refreshHarness(session, [box, fadingChest], makeMap('arena'));
  scene.chestFades.set('fading-chest', { pause() { return this; }, resume() { return this; }, stop() { return this; } } as never);
  scene.refreshState();

  assert.equal(box.container.visible, true);
  assert.equal(box.container.alpha, 1, '非渐隐可见实体的残留 alpha=0 必须恢复为 1');
  assert.equal(fadingChest.container.alpha, 0.2, '正在渐隐中的宝箱不应被覆盖透明度');
});

function makeWorldIndex(mapIds: readonly string[], actors: Record<string, ActorDefinition>) {
  return {
    version: 1,
    maps: mapIds.map(id => ({ id, name: id, file: `content/maps/${id}.json` })),
    actors,
    portraits: {},
    props: [] as { key: string; file: string }[],
  };
}

function makeBattleCatalog(): BattleCatalog {
  return {
    enemies: [{
      id: 'wolf',
      name: 'wolf',
      level: 1,
      maxHealth: 50,
      maxMana: 10,
      actor: makeActor('actor-wolf'),
    }],
    classes: [],
    skills: {},
    statusAttackBuffs: {},
    attackEffects: {},
    feedback: { digits: {}, normalImpacts: [], skillImpact: '', criticalImpact: '', criticalRing: '', criticalBursts: [], missEffect: '' },
  } as unknown as BattleCatalog;
}
