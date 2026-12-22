import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createRequire, registerHooks } from 'node:module';
import type Phaser from 'phaser';
import test from 'node:test';
import type { StoryContext } from '../src/application/ports.ts';
import type { ActorDefinition, WorldMap } from '../src/domain/content.ts';
import type { Outfit, OutfitPool } from '../src/rendering/outfit-pool.ts';
import { stageSnapshot } from './helpers/story-stage.ts';

const require = createRequire(import.meta.url);
const ArcadeWorld = require('../node_modules/phaser/src/physics/arcade/World.js') as typeof Phaser.Physics.Arcade.World;
const bodyUrl = new URL('../node_modules/phaser/src/physics/arcade/Body.js', import.meta.url).href;
const hook = registerHooks({
  resolve(specifier, context, next) {
    return specifier === 'phaser'
      ? {
          shortCircuit: true,
          url: `data:text/javascript,${encodeURIComponent(`
            import Body from ${JSON.stringify(bodyUrl)};
            export default {
              Scene: class {},
              Physics: { Arcade: { Body } },
              BlendModes: { NORMAL: 0, SCREEN: 1, ADD: 2, MULTIPLY: 3 },
              Scenes: { Events: { CREATE: 'create', SHUTDOWN: 'shutdown', PRE_UPDATE: 'preupdate', POST_UPDATE: 'postupdate', PRE_RENDER: 'prerender', RENDER: 'render' } },
              Cameras: { Scene2D: { Events: { PAN_COMPLETE: 'pancomplete' } } },
            };
          `)}`,
        }
      : next(specifier, context);
  },
});
const { StoryStageScene } = await import('../src/scenes/story-stage-scene.ts');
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

const actorDef = (id: string, key = `${id}-idle`) => ({
  id,
  name: id,
  description: '',
  portrait: null,
  clips: { 'idle-south': clip(key) },
}) as unknown as ActorDefinition;

const baseHero = actorDef('player', 'player-base-idle');
const synthHero = actorDef('player-synth', 'player-synth-idle');
const altHero = actorDef('player-alt', 'player-alt-idle');

const smallMap = {
  id: 'small',
  name: 'Small',
  width: 256,
  height: 256,
  columns: 16,
  rows: 16,
  tileSize: 16,
  blocked: [],
  ground: 'ground.png',
  canopy: 'canopy.png',
  features: [],
  entities: [],
} as unknown as WorldMap;

function fakeScene() {
  const events = new EventEmitter();
  const image = () => {
    const value: { scene?: object; setOrigin(): unknown; setDepth(): unknown; setFlipX(): unknown; setBlendMode(): unknown; destroy(): void } = {
      scene: {},
      setOrigin() { return value; }, setDepth() { return value; }, setFlipX() { return value; },
      setBlendMode() { return value; }, destroy() { value.scene = undefined; },
    };
    return value;
  };
  const container = () => {
    const value = Object.assign(new EventEmitter(), {
      x: 16, y: 16, scene: {} as object | undefined, visible: true, active: true,
      angle: 0, rotation: 0, scaleX: 1, scaleY: 1, displayOriginX: 0, displayOriginY: 0,
      setOrigin() { return value; }, setDepth() { return value; }, setFlipX() { return value; }, setBlendMode() { return value; },
      setPosition(x: number, y: number) { value.x = x; value.y = y; return value; },
      setVisible(next: boolean) { value.visible = next; return value; },
      setAlpha() { return value; }, addAt() {},
      destroy() { value.scene = undefined; value.emit('destroy'); value.removeAllListeners(); },
    });
    return value;
  };
  const sprite = () => {
    const value: { anims: Record<string, unknown>; setOrigin(): unknown; setBlendMode(): unknown; setScale(): unknown; destroy(): void } = {
      anims: {},
      setOrigin() { return value; }, setBlendMode() { return value; }, setScale() { return value; },
      destroy() {},
    };
    return value;
  };
  const camera = {
    scrollX: 0,
    scrollY: 0,
    width: 960,
    height: 640,
    zoom: 1,
    setBackgroundColor() { return camera; },
    setZoom() { return camera; },
    setRoundPixels() { return camera; },
    setBounds() { return camera; },
    centerOn() { return camera; },
  };
  const physicsWorld = new ArcadeWorld({ sys: { scale: { width: 960, height: 640 } } } as unknown as Phaser.Scene, { gravity: { x: 0, y: 0 }, debug: false });
  const group = () => {
    const members = new Set<unknown>();
    return { scene: {}, add(value: unknown) { members.add(value); }, remove(value: unknown) { members.delete(value); }, destroy() { members.clear(); } };
  };
  return {
    events,
    scale: { width: 960, height: 640, on() {}, off() {} },
    game: { canvas: { getBoundingClientRect: () => ({ width: 960, height: 640 }) } },
    sys: { isActive: () => true, scale: { width: 960, height: 640 } },
    cameras: { main: camera },
    add: { image, container, sprite, group },
    physics: { world: physicsWorld, add: { collider: (...args: Parameters<typeof physicsWorld.addCollider>) => physicsWorld.addCollider(...args) } },
    textures: { exists: () => true, get: () => ({ has: () => true }), remove() {}, createCanvas() {} },
    anims: { exists: () => false, remove() {}, create() {}, generateFrameNumbers: () => [] },
    input: {},
    load: { image() {}, start() {}, on() {}, once() {}, off() {} },
  };
}

function makeApp(withWardrobe = true, outfits?: OutfitPool): StoryContext {
  return {
    world: { maps: [{ id: 'small', file: 'small.json' }], props: [], actors: { player: baseHero, 'player-alt': altHero }, storyEffects: {} },
    content: { map: async () => smallMap },
    wardrobe: withWardrobe ? { textures: [] } : undefined,
    outfits,
    battleCatalog: { enemies: [], classes: [] },
    session: {
      character: { appearance: baseHero, classId: 'shadow-hunter' },
      bag: { equipmentItems: () => ({}), equipmentFor: () => ({}) },
      evaluateCondition: () => true,
      storyWorld: {
        visit: 0,
        currentLocation: { map: 'small' },
        visible: () => true,
        actorAppearance: (id: string) => id,
        projectEntities: (_map: string, base: unknown[]) => base,
      },
    },
    campaign: { start: { actor: 'player' }, placements: [] },
  } as unknown as StoryContext;
}

function fakeOutfitPool(acquire: () => Promise<{ outfit: Outfit; release(): void }>): OutfitPool {
  return {
    available: true,
    key: () => 'test-outfit',
    acquire,
    clear() {},
    destroy() {},
  } as unknown as OutfitPool;
}

test('refreshActorAppearance aborts and destroys temporary wardrobe when stage is released mid-prepare', async () => {
  let releasePrepare!: (outfit: Outfit) => void;
  let prepareStarted!: () => void;
  const prepareStartedPromise = new Promise<void>(resolve => { prepareStarted = resolve; });
  let leaseReleases = 0;
  const outfit: Outfit = { actor: synthHero, textures: [], users: 0, redraw() {} };
  const pool = fakeOutfitPool(() => {
    prepareStarted();
    return new Promise<Outfit>(resolve => { releasePrepare = resolve; }).then(prepared => ({
      outfit: prepared,
      release: () => { leaseReleases++; },
    }));
  });

  const app = makeApp(false, pool);
  const scene = new StoryStageScene(app);
  Object.assign(scene, fakeScene(), { scene: { get: () => undefined } });
  const stage = stageSnapshot({ type: 'stage', map: 'small', x: 16, y: 16, facing: 'south', playerVisible: true, cast: [] });
  await scene.showStage(stage, new AbortController().signal, baseHero);

  // 打开衣柜并触发单独刷新，但在 prepare 完成前释放舞台
  (app as { wardrobe?: { textures: unknown[] } }).wardrobe = { textures: [] };
  const shutdownListeners = scene.events.listenerCount('shutdown');
  const playerActor = stage.scene.actors.find(actor => actor.id === 'player')!;
  const refreshing = scene.refreshActorAppearance(playerActor, stage, baseHero, new AbortController().signal);
  await prepareStartedPromise;
  assert.equal(scene.events.listenerCount('shutdown'), shutdownListeners + 1, '临时衣柜已创建并监听场景关闭');

  scene.releaseStage();
  releasePrepare(outfit);

  await assert.rejects(() => refreshing, (err: unknown) => err instanceof DOMException && err.name === 'AbortError');
  assert.equal(outfit.users, 0, '舞台已释放后不能再激活合成外观');
  assert.equal(leaseReleases, 1, '中途新建的临时衣柜在中止后必须销毁并释放租约');
  assert.equal(scene.events.listenerCount('shutdown'), shutdownListeners, '临时衣柜销毁时摘掉关闭监听');
  assert.equal(scene.characters.size, 0);
});

test('ensureActors clears actorMembers when replacing a party actor so pending appearance synthesis runs again', async () => {
  const outfit: Outfit = { actor: synthHero, textures: [], users: 0, redraw() {} };
  const pool = fakeOutfitPool(async () => ({ outfit, release() {} }));
  const app = makeApp(true, pool);
  const scene = new StoryStageScene(app);
  Object.assign(scene, fakeScene(), { scene: { get: () => undefined } });
  const stage = stageSnapshot({ type: 'stage', map: 'small', x: 16, y: 16, facing: 'south', playerVisible: true, cast: [] });
  await scene.showStage(stage, new AbortController().signal, baseHero);
  assert.equal(scene.hasPendingMemberAppearances(stage), false, '首次 showStage 后主角已完成衣柜合成');

  // 用新 actor key 替换 player，使 ensureActors 销毁并重建该视觉对象
  const replaced = structuredClone(stage);
  const replacedPlayer = replaced.scene.actors.find(actor => actor.id === 'player')!;
  replacedPlayer.actor = 'player-alt';
  replacedPlayer.appearance = altHero;
  scene.ensureActors(replaced);

  assert.equal(scene.characters.get('player')!.actor, altHero);
  assert.equal(
    scene.hasPendingMemberAppearances(replaced),
    true,
    'ensureActors 替换掉旧主角实例后必须清理 actorMembers，才能重新合成衣柜外观',
  );
});
