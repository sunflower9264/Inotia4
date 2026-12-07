import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { registerHooks } from 'node:module';
import test from 'node:test';
import type { StoryContext } from '../src/application/ports.ts';
import type { ActorDefinition, WorldMap } from '../src/domain/content.ts';
import type { Outfit } from '../src/rendering/outfit-pool.ts';
import { stageSnapshot } from './helpers/story-stage.ts';

const hook = registerHooks({
  resolve(specifier, context, next) {
    return specifier === 'phaser'
      ? {
          shortCircuit: true,
          url: `data:text/javascript,${encodeURIComponent(`
            export default {
              Scene: class {},
              Physics: { Arcade: { Body: class {} } },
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
const { MovementWorld } = await import('../src/rendering/movement-world.ts');
const { Wardrobe } = await import('../src/rendering/wardrobe.ts');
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
    const value: Record<string, any> = { scene: {} };
    value.setOrigin = () => value;
    value.setDepth = () => value;
    value.setFlipX = () => value;
    value.setBlendMode = () => value;
    value.destroy = () => { value.scene = undefined; };
    return value;
  };
  const container = () => {
    const value: Record<string, any> = { x: 16, y: 16, scene: {}, visible: true };
    value.setDepth = () => value;
    value.setVisible = (next: boolean) => { value.visible = next; return value; };
    value.setAlpha = () => value;
    value.addAt = () => {};
    value.destroy = () => { value.scene = undefined; };
    return value;
  };
  const sprite = () => {
    const value: Record<string, any> = { anims: {} };
    value.setOrigin = () => value;
    value.setBlendMode = () => value;
    value.setScale = () => value;
    value.destroy = () => {};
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
  return {
    events,
    scale: { width: 960, height: 640, on() {}, off() {} },
    game: { canvas: { getBoundingClientRect: () => ({ width: 960, height: 640 }) } },
    sys: { isActive: () => true },
    cameras: { main: camera },
    add: { image, container, sprite, group: () => ({ add() {} }) },
    physics: { world: { on() {}, add() {} }, add: { collider: () => ({}) } },
    textures: { exists: () => true, get: () => ({ has: () => true }), remove() {}, createCanvas() {} },
    anims: { exists: () => false, remove() {}, create() {}, generateFrameNumbers: () => [] },
    input: {},
    load: { image() {}, start() {}, on() {}, once() {}, off() {} },
  };
}

function makeApp(withWardrobe = true): StoryContext {
  return {
    world: { maps: [{ id: 'small', file: 'small.json' }], props: [], actors: { player: baseHero, 'player-alt': altHero }, storyEffects: {} },
    content: { map: async () => smallMap },
    wardrobe: withWardrobe ? { textures: [] } : undefined,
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

function patchMovement() {
  const saved = {
    register: MovementWorld.prototype.register,
    setEnabled: MovementWorld.prototype.setEnabled,
    setGhost: MovementWorld.prototype.setGhost,
    remove: MovementWorld.prototype.remove,
    position: MovementWorld.prototype.position,
    destroy: MovementWorld.prototype.destroy,
  };
  MovementWorld.prototype.register = function () { return {} as never; };
  MovementWorld.prototype.setEnabled = function () {};
  MovementWorld.prototype.setGhost = function () {};
  MovementWorld.prototype.remove = function () {};
  MovementWorld.prototype.position = function () { return { x: 16, y: 16 }; };
  MovementWorld.prototype.destroy = function () {};
  return () => {
    MovementWorld.prototype.register = saved.register;
    MovementWorld.prototype.setEnabled = saved.setEnabled;
    MovementWorld.prototype.setGhost = saved.setGhost;
    MovementWorld.prototype.remove = saved.remove;
    MovementWorld.prototype.position = saved.position;
    MovementWorld.prototype.destroy = saved.destroy;
  };
}

test('refreshActorAppearance aborts and destroys temporary wardrobe when stage is released mid-prepare', async () => {
  const restoreMovement = patchMovement();
  const savedPrepare = Wardrobe.prototype.prepare;
  const savedActivate = Wardrobe.prototype.activate;
  const savedDestroy = Wardrobe.prototype.destroy;

  let resolvePrepare!: (outfit: Outfit) => void;
  let prepareStarted!: () => void;
  const prepareStartedPromise = new Promise<void>(resolve => { prepareStarted = resolve; });
  let activateCalls = 0;
  let destroyCalls = 0;

  Wardrobe.prototype.prepare = function () {
    prepareStarted();
    return new Promise<Outfit>(resolve => { resolvePrepare = resolve; });
  };
  Wardrobe.prototype.activate = function () { activateCalls++; };
  Wardrobe.prototype.destroy = function () { destroyCalls++; };

  try {
    const app = makeApp(false);
    const scene = new StoryStageScene(app);
    Object.assign(scene, fakeScene(), { scene: { get: () => undefined } });
    const stage = stageSnapshot({ type: 'stage', map: 'small', x: 16, y: 16, facing: 'south', playerVisible: true, cast: [] });
    await scene.showStage(stage, new AbortController().signal, baseHero);

    // 打开衣柜并触发单独刷新，但在 prepare 完成前释放舞台
    (app as { wardrobe?: { textures: unknown[] } }).wardrobe = { textures: [] };
    const playerActor = stage.scene.actors.find(actor => actor.id === 'player')!;
    const refreshing = scene.refreshActorAppearance(playerActor, stage, baseHero, new AbortController().signal);
    await prepareStartedPromise;

    scene.releaseStage();
    resolvePrepare({ key: 'k1', actor: synthHero, textures: [], clips: [] } as unknown as Outfit);

    await assert.rejects(() => refreshing, (err: unknown) => err instanceof DOMException && err.name === 'AbortError');
    assert.equal(activateCalls, 0, '舞台已释放后不能再激活合成外观');
    assert.equal(destroyCalls, 1, '中途新建的临时衣柜在中止后必须销毁');
    assert.equal(scene.characters.size, 0);
  } finally {
    Wardrobe.prototype.prepare = savedPrepare;
    Wardrobe.prototype.activate = savedActivate;
    Wardrobe.prototype.destroy = savedDestroy;
    restoreMovement();
  }
});

test('ensureActors clears actorMembers when replacing a party actor so pending appearance synthesis runs again', async () => {
  const restoreMovement = patchMovement();
  const savedPrepare = Wardrobe.prototype.prepare;
  const savedActivate = Wardrobe.prototype.activate;
  const savedDestroy = Wardrobe.prototype.destroy;

  Wardrobe.prototype.prepare = async function () {
    return { key: 'k1', actor: synthHero, textures: [], clips: [] } as unknown as Outfit;
  };
  Wardrobe.prototype.activate = function () {};
  Wardrobe.prototype.destroy = function () {};

  try {
    const app = makeApp(true);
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
  } finally {
    Wardrobe.prototype.prepare = savedPrepare;
    Wardrobe.prototype.activate = savedActivate;
    Wardrobe.prototype.destroy = savedDestroy;
    restoreMovement();
  }
});
