import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import type { StoryContext } from '../src/application/ports.ts';
import type { Campaign } from '../src/domain/campaign.ts';
import type { ActorDefinition, WorldMap } from '../src/domain/content.ts';
import type { SceneActorState, SceneSnapshot } from '../src/domain/scene-snapshot.ts';
import { Session } from '../src/domain/session.ts';
import { applyStorySceneAction, resolveStoryScene } from '../src/domain/story-scene.ts';
import type { StoryStage, StoryStageSnapshot } from '../src/domain/story-performance.ts';
import type { StoryStageHost, StoryWorldHost } from '../src/rendering/story-presenter-types.ts';
import type { CharacterVisual } from '../src/rendering/characters.ts';

const hook = registerHooks({
  resolve(specifier, context, next) {
    return specifier === 'phaser'
      ? {
          shortCircuit: true,
          url: `data:text/javascript,${encodeURIComponent(`
            export default {
              Scene: class {},
              BlendModes: { NORMAL: 0, SCREEN: 1, ADD: 2, MULTIPLY: 3 },
              Scenes: { Events: { CREATE: 'create', SHUTDOWN: 'shutdown' } },
              Cameras: { Scene2D: { Events: { PAN_COMPLETE: 'pancomplete' } } },
            };
          `)}`,
        }
      : next(specifier, context);
  },
});
const { StoryPresenter } = await import('../src/rendering/story-presenter.ts');
hook.deregister();

const clip = (key: string) => ({
  frameWidth: 8,
  frameHeight: 8,
  frames: 1,
  originX: 0,
  originY: 0,
  frameRate: 10,
  mirrorX: false,
  layers: [{ key, file: '', blend: 'normal' as const }],
});

const heroActor = {
  id: 'hero',
  name: 'hero',
  description: '',
  portrait: null,
  clips: { 'idle-south': clip('hero-idle-south') },
} as unknown as ActorDefinition;

const npcActor = {
  id: 'npc-sprite',
  name: 'npc',
  description: '',
  portrait: null,
  clips: { 'idle-south': clip('npc-idle-south') },
} as unknown as ActorDefinition;

const mapA = {
  id: 'map-a',
  name: 'Map A',
  width: 256,
  height: 256,
  columns: 16,
  rows: 16,
  tileSize: 16,
  blocked: [],
  ground: 'g.png',
  canopy: 'c.png',
  features: [],
  entities: [],
} as unknown as WorldMap;

const mapB = { ...mapA, id: 'map-b', name: 'Map B' } as unknown as WorldMap;

function worldSceneSnapshot(map = 'map-a'): SceneSnapshot {
  return {
    map,
    actors: [
      {
        id: 'player',
        ref: { source: 'party', memberId: 'player' },
        actor: 'hero',
        x: 16,
        y: 16,
        facing: 'south',
        visible: true,
        appearance: heroActor,
      },
      {
        id: 'placement:map-a:npc-slot',
        ref: { source: 'world', map, entityId: 'npc-slot' },
        characterId: 'npc-1',
        actor: 'npc-sprite',
        x: 64,
        y: 64,
        facing: 'south',
        visible: true,
        appearance: npcActor,
      },
    ],
  };
}

interface FakeVisualContainer {
  x: number;
  y: number;
  visible: boolean;
  alpha: number;
  scene: object | undefined;
  setPosition(x: number, y: number): FakeVisualContainer;
  setVisible(v: boolean): FakeVisualContainer;
  setAlpha(a: number): FakeVisualContainer;
  setDepth(): FakeVisualContainer;
  destroy(): void;
}

function makeVisual(actor: SceneActorState): CharacterVisual {
  const container: FakeVisualContainer = {
    x: actor.x,
    y: actor.y,
    visible: actor.visible,
    alpha: actor.alpha ?? 1,
    scene: {},
    setPosition(x: number, y: number) { container.x = x; container.y = y; return container; },
    setVisible(v: boolean) { container.visible = v; return container; },
    setAlpha(a: number) { container.alpha = a; return container; },
    setDepth() { return container; },
    destroy() { container.scene = undefined; },
  };
  return {
    actor: actor.appearance ?? npcActor,
    entity: actor,
    container: container as unknown as CharacterVisual['container'],
    layers: [],
    clipName: 'idle-south',
    facing: actor.facing,
  };
}

function createHarness(options: {
  onShowStage?: (snapshot: StoryStageSnapshot) => Promise<void>;
  hasPendingMemberAppearances?: () => boolean;
  onRefreshPending?: (signal: AbortSignal) => Promise<Map<string, CharacterVisual>>;
} = {}) {
  let captureCount = 0;
  const stageChars = new Map<string, CharacterVisual>();
  let stageMap: WorldMap | undefined;
  const stageHost = {
    get map() { return stageMap; },
    movement: undefined,
    characters: stageChars,
    sys: { isActive: () => true },
    cameras: {
      main: {
        scrollX: 0,
        scrollY: 0,
        width: 320,
        height: 240,
        setScroll() {},
        stopFollow() {},
        centerOn() {},
      },
    },
    add: {
      rectangle: () => ({
        setOrigin() { return this; },
        setScrollFactor() { return this; },
        setDepth() { return this; },
        setAlpha() { return this; },
        setFillStyle() { return this; },
        setVisible() { return this; },
        setPosition() { return this; },
        setSize() { return this; },
        destroy() {},
      }),
      layer: () => ({ setDepth() { return this; }, add() {}, scene: {} }),
    },
    scale: { width: 320, height: 240 },
    clearEarlyCurtain() {},
    appearanceFor: (actor: SceneActorState) => actor.appearance ?? (actor.id === 'player' ? heroActor : npcActor),
    async showStage(snapshot: StoryStageSnapshot) {
      if (options.onShowStage) await options.onShowStage(snapshot);
      stageMap = snapshot.map === 'map-b' ? mapB : mapA;
      stageChars.clear();
      for (const actor of snapshot.scene.actors) stageChars.set(actor.id, makeVisual(actor));
    },
    ensureActors(snapshot: StoryStageSnapshot) {
      for (const actor of snapshot.scene.actors) {
        if (!stageChars.has(actor.id)) stageChars.set(actor.id, makeVisual(actor));
      }
    },
    async refreshActorAppearance() { return undefined; },
    async prepareActorAssets() {},
    async prepareClipAssets() {},
    async prepareEffectAssets() {},
    hasPendingMemberAppearances: () => options.hasPendingMemberAppearances?.() ?? false,
    async refreshPendingMemberAppearances(_stage: StoryStageSnapshot, _appearance: ActorDefinition | undefined, signal: AbortSignal): Promise<Map<string, CharacterVisual>> {
      return options.onRefreshPending ? options.onRefreshPending(signal) : new Map();
    },
    releaseStage() { stageMap = undefined; stageChars.clear(); },
  } as unknown as StoryStageHost;

  const worldHost: StoryWorldHost = {
    map: mapA,
    player: { actor: heroActor, container: { x: 16, y: 16 } },
    facing: 'south',
    cameras: { main: { scrollX: 0, scrollY: 0 } },
    scene: { get: () => stageHost, launch() {}, moveAbove() {} },
    worldReady: () => true,
    captureStoryScene: () => {
      captureCount++;
      return structuredClone(worldSceneSnapshot('map-a'));
    },
    prefetchMap() {},
  };

  const campaign = {
    version: 2,
    contentVersion: 1,
    start: { map: 'map-a', x: 16, y: 16, facing: 'south', actor: 'hero', script: 'start' },
    placements: [],
    events: [],
    quests: [],
    questGroups: [],
    scripts: {},
    encounters: {},
  } as unknown as Campaign;
  const session = new Session(campaign);
  session.storyWorld.apply({ kind: 'travel', destination: { map: 'map-a', x: 16, y: 16, facing: 'south' } });

  const app = {
    world: {
      maps: [{ id: 'map-a', file: 'map-a.json' }, { id: 'map-b', file: 'map-b.json' }],
      props: [],
      actors: { hero: heroActor, 'npc-sprite': npcActor },
      storyEffects: {},
    },
    content: {
      map: async (file: string) => file === 'map-b.json' ? mapB : mapA,
      drops: async () => {
        const zeroChances = { money: 0, equipment: 0, consumable: 0, upgrade: 0, crafting: 0, misc: 0, unique: 0, fixed: 0 };
        return {
          version: 2,
          enemies: {},
          pools: { empty: {} },
          equipment: { weapon: [], armor: [], special: [], unique: [] },
          chests: {
            ordinary: { pool: 'empty', rolls: 1, chances: zeroChances, fixed: [], uniqueChance: { numerator: 0, levelOffset: 1 } },
            improved: { pool: 'empty', rolls: 3, chances: zeroChances, fixed: [], uniqueChance: { numerator: 0, levelOffset: 1 } },
          },
          breakables: {
            bush: { pool: 'empty', rolls: 1, chances: zeroChances, fixed: [], uniqueChance: { numerator: 0, levelOffset: 1 }, enemyId: 'enemy-bush-1' },
            jar: { pool: 'empty', rolls: 1, chances: zeroChances, fixed: [], uniqueChance: { numerator: 0, levelOffset: 1 }, enemyId: 'enemy-jar-1' },
            box: { pool: 'empty', rolls: 1, chances: zeroChances, fixed: [], uniqueChance: { numerator: 0, levelOffset: 1 }, enemyId: 'enemy-box-1' },
            'fortunate-box': { pool: 'empty', rolls: 1, chances: zeroChances, fixed: [], uniqueChance: { numerator: 0, levelOffset: 1 } },
          },
          questItems: {},
        };
      },
      springs: async () => ({ version: 1, empty: 'npc-sprite', springs: [], effects: [] }),
    },
    items: { items: {} },
    battleCatalog: { enemies: [{ id: 'enemy-bush-1' }, { id: 'enemy-jar-1' }, { id: 'enemy-box-1' }] },
    campaign,
    session,
    ui: { setSkipBackdrop() {} },
  } as unknown as StoryContext;

  const presenter = new StoryPresenter(app, () => worldHost, () => stageHost);
  return { presenter, worldHost, stageHost, captureCount: () => captureCount };
}

test('resolveStage with retainPlayerPosition during skip and cross-map return preserves cached logical scene', async () => {
  const { presenter } = createHarness();
  const signal = new AbortController().signal;
  const skip = new AbortController();
  skip.abort('skip');

  const stageA1: StoryStage = {
    type: 'stage',
    map: 'map-a',
    x: 96,
    y: 112,
    facing: 'east',
    playerVisible: true,
    cast: [{ id: 'guide', actor: 'npc-sprite', worldEntityId: 'npc-slot', characterId: 'npc-1', x: 64, y: 64, facing: 'south', visible: true }],
  };
  await presenter.begin(signal, stageA1, undefined, false, skip.signal);
  await presenter.execute({ type: 'leave', target: 'guide' }, { signal, skipSignal: skip.signal });

  // 切到 map-b，再带着 retainPlayerPosition: true 回到 map-a
  await presenter.execute({ type: 'stage', map: 'map-b', x: 40, y: 40, facing: 'south', playerVisible: true, cast: [] }, { signal, skipSignal: skip.signal });
  await presenter.execute({
    type: 'stage',
    map: 'map-a',
    x: 0,
    y: 0,
    facing: 'south',
    playerVisible: true,
    retainPlayerPosition: true,
    cast: [],
  }, { signal, skipSignal: skip.signal });

  const state = presenter.getStageState()!;
  const player = state.scene.actors.find(actor => actor.id === 'player')!;
  const npc = state.scene.actors.find(actor => actor.id === 'placement:map-a:npc-slot')!;
  assert.deepEqual([player.x, player.y], [96, 112], '跨图返回保留逻辑坐标，不能被正式世界 (16,16) 覆盖');
  assert.equal(npc.visible, false, '先前已离场的演员状态必须保留');
});

test('skipping mid-refreshPendingMemberAppearances enters logical mode before executing the skipped action', async () => {
  const skip = new AbortController();
  const { presenter } = createHarness({
    hasPendingMemberAppearances: () => true,
    onRefreshPending: async () => {
      skip.abort('user-skip');
      return new Map();
    },
  });
  const signal = new AbortController().signal;
  const initial: StoryStage = {
    type: 'stage',
    map: 'map-a',
    x: 48,
    y: 48,
    facing: 'south',
    playerVisible: true,
    cast: [{ id: 'guide', actor: 'npc-sprite', worldEntityId: 'npc-slot', characterId: 'npc-1', x: 64, y: 64, facing: 'south', visible: true }],
  };
  await presenter.begin(signal, initial);
  await presenter.execute({ type: 'leave', target: 'guide' }, { signal, skipSignal: skip.signal });

  const state = presenter.getStageState()!;
  const npc = state.scene.actors.find(actor => actor.id === 'placement:map-a:npc-slot')!;
  assert.equal(npc.visible, false, '刷新期间触发快进应切入逻辑态并保留离场变更');
  const changes = presenter.getWorldChanges();
  assert.ok(changes.some(change => change.id === 'npc-slot' && change.visible === false));
});

test('flushStage keeps skipping mode active when renderStage fails', async () => {
  let failRender = true;
  const { presenter } = createHarness({
    onShowStage: async () => {
      if (failRender) {
        failRender = false;
        throw new Error('render failed');
      }
    },
  });
  const signal = new AbortController().signal;
  const skip = new AbortController();
  skip.abort('skip');

  await presenter.begin(signal, {
    type: 'stage',
    map: 'map-a',
    x: 80,
    y: 96,
    facing: 'south',
    playerVisible: true,
    cast: [],
  }, undefined, false, skip.signal);

  await assert.rejects(() => presenter.flushStage(signal), /render failed/);
  assert.deepEqual(
    [presenter.getStageState()?.x, presenter.getStageState()?.y],
    [80, 96],
    'renderStage 失败后不应清掉 skipping，逻辑舞台快照必须完整保留',
  );

  await presenter.flushStage(signal);
  assert.deepEqual([presenter.getStageState()?.x, presenter.getStageState()?.y], [80, 96]);
});

test('resolveStoryScene, appear, and show clear stageHidden on bound world actors', async () => {
  const hiddenBase = worldSceneSnapshot('map-a');
  hiddenBase.actors[1]!.stageHidden = true;
  hiddenBase.actors[1]!.visible = false;

  const staged = resolveStoryScene({
    type: 'stage',
    map: 'map-a',
    x: 16,
    y: 16,
    facing: 'south',
    playerVisible: true,
    cast: [{ id: 'guide', actor: 'npc-sprite', binding: 'world', worldEntityId: 'npc-slot', characterId: 'npc-1', x: 64, y: 64, facing: 'south', visible: false }],
  }, structuredClone(hiddenBase));
  assert.equal(staged.scene.actors.find(actor => actor.id === 'placement:map-a:npc-slot')?.stageHidden, true);

  const afterShow = applyStorySceneAction(structuredClone(staged), { type: 'show', target: 'guide' });
  assert.equal(afterShow.scene.actors.find(actor => actor.id === 'placement:map-a:npc-slot')?.stageHidden, undefined);

  const afterAppear = applyStorySceneAction(structuredClone(staged), { type: 'appear', target: 'guide', mode: 'reuse', x: 80, y: 80, facing: 'south', scenery: true });
  assert.equal(afterAppear.scene.actors.find(actor => actor.id === 'placement:map-a:npc-slot')?.stageHidden, undefined);

  const rebound = resolveStoryScene({
    type: 'stage',
    map: 'map-a',
    x: 16,
    y: 16,
    facing: 'south',
    playerVisible: true,
    cast: [{ id: 'guide', actor: 'npc-sprite', worldEntityId: 'npc-slot', characterId: 'npc-1', x: 64, y: 64, facing: 'south', visible: true }],
  }, structuredClone(hiddenBase));
  assert.equal(rebound.scene.actors.find(actor => actor.id === 'placement:map-a:npc-slot')?.stageHidden, undefined);
});

test('跨图开场画完首幕后抬起自动加载黑幕', async () => {
  const { presenter } = createHarness();
  const signal = new AbortController().signal;
  const first = { type: 'stage' as const, map: 'map-b', x: 16, y: 16, facing: 'south' as const, playerVisible: true, cast: [] };
  await presenter.begin(signal, first, undefined, true, undefined, false);
  await presenter.execute(first, { signal, skipSignal: signal });
  assert.equal(presenter.captureStage()!.curtain!.opacity, 0, '自动黑幕只负责盖住加载，首幕画完必须抬起');
});

test('跨图开场的脚本稍后会自己淡入时，首幕画完仍保留黑幕', async () => {
  const { presenter } = createHarness();
  const signal = new AbortController().signal;
  const first = { type: 'stage' as const, map: 'map-b', x: 16, y: 16, facing: 'south' as const, playerVisible: true, cast: [] };
  await presenter.begin(signal, first, undefined, true, undefined, true);
  await presenter.execute(first, { signal, skipSignal: signal });
  assert.equal(presenter.captureStage()!.curtain!.opacity, 1, '脚本安排的黑幕要等它自己的淡入');
});

test('脚本显式要求的开幕黑幕在画完首幕后仍保留', async () => {
  const { presenter } = createHarness();
  const signal = new AbortController().signal;
  const first = { type: 'stage' as const, map: 'map-b', x: 16, y: 16, facing: 'south' as const, playerVisible: true, cast: [] };
  await presenter.begin(signal, first, { opacity: 1, color: 0 }, true);
  await presenter.execute(first, { signal, skipSignal: signal });
  assert.equal(presenter.captureStage()!.curtain!.opacity, 1, '显式黑幕要等脚本自己淡入');
});
