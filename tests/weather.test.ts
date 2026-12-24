import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import { createRequire, registerHooks } from 'node:module';
import type Phaser from 'phaser';
import type { StoryContext } from '../src/application/ports.ts';
import type { ActorDefinition, MapClimate, MapWeatherPlacement, WeatherKind, WorldMap } from '../src/domain/content.ts';
import {
  advanceWeatherInstances,
  createWeatherInstances,
  filterWeatherPlacementsForPrecipitation,
  WEATHER_DRIFT_SPEED,
  WEATHER_KINDS,
  WEATHER_MAX_COUNT,
  WEATHER_SPECS,
  WEATHER_WRAP_MARGIN,
  weatherCropRect,
  weatherDriftDirection,
  weatherPlacementAllowedWithPrecipitation,
} from '../src/domain/weather.ts';
import {
  DEFAULT_OUTDOOR_RAIN_CHANCE,
  resolveMapClimate,
  resolveMapPrecipitation,
} from '../src/domain/weather-climate.ts';
import { displaySettings } from '../src/application/display-settings.ts';
import {
  MAP_WEATHER_DEPTH,
  MAP_WEATHER_GROUND_DEPTH,
  MAP_WEATHER_PRECIPITATION_DEPTH,
} from '../src/rendering/depths.ts';
import { stageSnapshot } from './helpers/story-stage.ts';

const require = createRequire(import.meta.url);
const ArcadeWorld = require('../node_modules/phaser/src/physics/arcade/World.js') as typeof Phaser.Physics.Arcade.World;
const bodyUrl = new URL('../node_modules/phaser/src/physics/arcade/Body.js', import.meta.url).href;
const worldMapClimate = (id: string): MapClimate => {
  const world = JSON.parse(fs.readFileSync(new URL('../public/content/world.json', import.meta.url), 'utf8')) as {
    maps: { id: string; file: string }[];
  };
  const entry = world.maps.find(map => map.id === id);
  assert.ok(entry, `缺少地图 ${id}`);
  const map = JSON.parse(fs.readFileSync(new URL(`../public/${entry.file}`, import.meta.url), 'utf8')) as WorldMap;
  assert.ok(map.climate, `地图缺少 climate：${id}`);
  return map.climate;
};
const PHASER_TEST_STUB = `
import Body from ${JSON.stringify(bodyUrl)};
export default {
  BlendModes: { NORMAL: 0, ADD: 1, MULTIPLY: 2, SCREEN: 3 },
  TintModes: { FILL: 0, OVERLAY: 1 },
  Math: {
    DegToRad: (degrees) => (degrees * Math.PI) / 180,
    RadToDeg: (radians) => (radians * 180) / Math.PI,
  },
  GameObjects: {
    Particles: {
      ParticleProcessor: class {
        constructor(x = 0, y = 0, active = true) {
          this.x = x;
          this.y = y;
          this.active = active;
          this.emitter = null;
        }
        update() {}
        destroy() {
          this.emitter = null;
        }
      },
    },
  },
  Geom: {
    Rectangle: class {
      constructor(x = 0, y = 0, width = 0, height = 0) {
        this.x = x; this.y = y; this.width = width; this.height = height;
      }
      static Contains(area, x, y) {
        if (!area || typeof area !== 'object') return true;
        return x >= area.x && y >= area.y && x <= area.x + area.width && y <= area.y + area.height;
      }
    },
  },
  Core: { Events: { POST_RENDER: 'postrender' } },
  Scenes: { Events: { CREATE: 'create', SHUTDOWN: 'shutdown', PRE_UPDATE: 'preupdate', POST_UPDATE: 'postupdate', PRE_RENDER: 'prerender', RENDER: 'render' } },
  Cameras: { Scene2D: { Events: { PAN_COMPLETE: 'pancomplete' } } },
  Input: { Events: { POINTER_DOWN: 'pointerdown' } },
  Scene: class { constructor(config) { this.config = config; } },
  Physics: { Arcade: { Body } },
};
`;

const hook = registerHooks({
  resolve(specifier, context, next) {
    return specifier === 'phaser'
      ? { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(PHASER_TEST_STUB)}` }
      : next(specifier, context);
  },
});
const {
  ensureWeatherTexture,
  resolveColorDodgeBlendMode,
  synthesizeWeatherPixels,
  weatherTextureKey,
} = await import('../src/rendering/weather-textures.ts');
const {
  MapBoundsClipProcessor,
} = await import('../src/rendering/weather-precipitation.ts');
const { createMapWeather } = await import('../src/rendering/map-weather.ts');
const { StoryStageScene } = await import('../src/scenes/story-stage-scene.ts');
const { WorldScene } = await import('../src/scenes/world-scene.ts');
hook.deregister();

test('weather drift direction matches native midpoint split and only drifts fog/cloud-shadow', () => {
  assert.equal(weatherDriftDirection('fog', 160, 640), 1);
  assert.equal(weatherDriftDirection('fog', 319, 640), 1);
  assert.equal(weatherDriftDirection('fog', 320, 640), -1);
  assert.equal(weatherDriftDirection('fog', 576, 640), -1);

  assert.equal(weatherDriftDirection('cloud-shadow', 100, 416), 1);
  assert.equal(weatherDriftDirection('cloud-shadow', 352, 416), -1);

  for (const staticKind of ['sunspot', 'sunbeam', 'shade', 'lantern-glow'] as const) {
    assert.equal(weatherDriftDirection(staticKind, 100, 640), 0);
    assert.equal(weatherDriftDirection(staticKind, 500, 640), 0);
  }
});

test('weather instances cap at 32, drift at 1px/120ms, wrap at [-50, width + 50], and ignore non-finite or non-positive inputs', () => {
  const many: MapWeatherPlacement[] = Array.from({ length: 40 }, (_, index) => ({
    kind: 'fog',
    x: index * 10,
    y: 100,
  }));
  assert.equal(createWeatherInstances(many, 640).length, WEATHER_MAX_COUNT);

  const instances = createWeatherInstances([
    { kind: 'fog', x: 100, y: 80 },
    { kind: 'cloud-shadow', x: 350, y: 120 },
    { kind: 'sunbeam', x: 128, y: 200 },
  ], 400);

  // 原版每 2 帧（120 ms）移动 1 像素。
  assert.equal(advanceWeatherInstances(instances, 120, 400), true);
  assert.ok(Math.abs(instances[0]!.x - 101) < 1e-6);
  assert.ok(Math.abs(instances[1]!.x - 349) < 1e-6);
  assert.equal(instances[2]!.x, 128);
  assert.equal(WEATHER_DRIFT_SPEED, 1000 / 120);

  instances[0]!.x = 400 + WEATHER_WRAP_MARGIN - 0.5;
  advanceWeatherInstances(instances, 120, 400);
  assert.ok(Math.abs(instances[0]!.x - (-WEATHER_WRAP_MARGIN + 0.5)) < 1e-6);

  instances[1]!.x = -WEATHER_WRAP_MARGIN + 0.5;
  advanceWeatherInstances(instances, 120, 400);
  assert.ok(Math.abs(instances[1]!.x - (400 + WEATHER_WRAP_MARGIN - 0.5)) < 1e-6);

  const snapshot = instances.map(item => item.x);
  for (const badDelta of [0, -10, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    assert.equal(advanceWeatherInstances(instances, badDelta, 400), false, `非法 deltaMs=${badDelta} 不得推进`);
  }
  for (const badWidth of [0, -100, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.equal(advanceWeatherInstances(instances, 120, badWidth), false, `非法 mapWidth=${badWidth} 不得推进`);
  }
  assert.deepEqual(instances.map(item => item.x), snapshot);
  assert.equal(advanceWeatherInstances([], 120, 400), false);
  const staticOnly = createWeatherInstances([{ kind: 'sunbeam', x: 100, y: 100 }], 400);
  assert.equal(advanceWeatherInstances(staticOnly, 120, 400), false);
});

test('weatherCropRect clips weather sprites to map bounds across all edges and hides out-of-bounds sprites', () => {
  const inside = weatherCropRect('fog', 200, 240, 400, 480);
  assert.deepEqual(inside, { x: 0, y: 0, width: 197, height: 159, full: true, empty: false });

  const rightClip = weatherCropRect('fog', 352, 240, 400, 480);
  assert.deepEqual(rightClip, { x: 0, y: 0, width: 166, height: 159, full: false, empty: false });

  const leftClip = weatherCropRect('fog', 50, 240, 400, 480);
  assert.deepEqual(leftClip, { x: 68, y: 0, width: 129, height: 159, full: false, empty: false });

  const verticalClip = weatherCropRect('sunbeam', 100, 20, 400, 80);
  assert.deepEqual(verticalClip, { x: 0, y: 50, width: 97, height: 80, full: false, empty: false });

  for (const rect of [
    weatherCropRect('fog', -200, 240, 400, 480),
    weatherCropRect('fog', 600, 240, 400, 480),
    weatherCropRect('fog', 200, 240, 0, 480),
    weatherCropRect('fog', 200, 240, Number.NaN, 480),
  ]) {
    assert.deepEqual(rect, { x: 0, y: 0, width: 0, height: 0, full: false, empty: true });
  }
});

test('procedural weather textures match native sizes, keep seamless zero borders, and are deterministic', () => {
  for (const kind of WEATHER_KINDS) {
    const spec = WEATHER_SPECS[kind];
    const first = synthesizeWeatherPixels(kind);
    const second = synthesizeWeatherPixels(kind);
    assert.equal(first.width, spec.width);
    assert.equal(first.height, spec.height);
    assert.equal(first.data.length, spec.width * spec.height * 4);
    assert.deepEqual(first.data, second.data, `${kind} 必须是完全确定性的程序化像素`);

    let maxRgb = 0;
    let maxAlpha = 0;
    let activePixels = 0;
    for (let y = 0; y < first.height; y++) {
      for (let x = 0; x < first.width; x++) {
        const offset = (y * first.width + x) * 4;
        const r = first.data[offset]!;
        const g = first.data[offset + 1]!;
        const b = first.data[offset + 2]!;
        const a = first.data[offset + 3]!;
        const isBorder = x === 0 || y === 0 || x === first.width - 1 || y === first.height - 1;
        if (isBorder) {
          assert.equal(a, 0, `${kind} 外边界像素 (${x},${y}) 必须透明以防矩形接缝`);
        }
        if (a > 0) {
          activePixels++;
          maxRgb = Math.max(maxRgb, r, g, b);
          maxAlpha = Math.max(maxAlpha, a);
        }
      }
    }
    assert.ok(activePixels > first.width * first.height * 0.25, `${kind} 有效覆盖面积不能过小`);
    if (spec.blend === 'multiply') {
      assert.equal(maxRgb, 0, `${kind} 走 MULTIPLY 压暗时 RGB 固定为 0，仅由 alpha 控制压暗`);
      assert.ok(maxAlpha >= 60 && maxAlpha <= 180, `${kind} 压暗峰值在合理范围（实际 ${maxAlpha}）`);
    } else {
      assert.ok(maxRgb >= 90 && maxRgb <= 200, `${kind} 亮度峰值在合理范围（实际 ${maxRgb}）`);
    }
  }
});

interface FakeCropState {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface FakeWeatherImage {
  key: string;
  x: number;
  y: number;
  originX: number;
  originY: number;
  depth: number;
  blend: number | null;
  visible: boolean;
  crop: FakeCropState | null;
  cropCalls: number;
  scene?: object;
  destroyed: boolean;
  setOrigin(x?: number, y?: number): FakeWeatherImage;
  setDepth(value: number): FakeWeatherImage;
  setBlendMode(value: number): FakeWeatherImage;
  setVisible(value: boolean): FakeWeatherImage;
  setCrop(x?: number, y?: number, width?: number, height?: number): FakeWeatherImage;
  destroy(): void;
}

interface FakeTextureFrame {
  name: number | string;
  sourceIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface FakeParticle {
  x: number;
  y: number;
  velocityX: number;
  velocityY: number;
  scaleX: number;
  scaleY: number;
  alpha: number;
  angle: number;
  rotation: number;
  life: number;
  lifeCurrent: number;
  frame?: FakeTextureFrame;
}

interface FakeParticleEmitter {
  x: number;
  y: number;
  textureKey: string;
  config: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig;
  setConfigCalls: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig[];
  depth: number;
  alpha: number;
  visible: boolean;
  active: boolean;
  processors: Phaser.GameObjects.Particles.ParticleProcessor[];
  fastForwardCalls: Array<{ time: number; delta: number | undefined }>;
  flowCounter: number;
  alive: FakeParticle[];
  emitCallback: ((particle: Phaser.GameObjects.Particles.Particle) => void) | null;
  deathCallback: ((particle: Phaser.GameObjects.Particles.Particle) => void) | null;
  emitParticleAtCalls: Array<{ x: number; y: number; count: number }>;
  killAllCalls: number;
  destroyed: boolean;
  scene?: object;
  setDepth(value: number): FakeParticleEmitter;
  setAlpha(value: number): FakeParticleEmitter;
  setVisible(value: boolean): FakeParticleEmitter;
  setActive(value: boolean): FakeParticleEmitter;
  pause(): FakeParticleEmitter;
  resume(): FakeParticleEmitter;
  addParticleProcessor<T extends Phaser.GameObjects.Particles.ParticleProcessor>(processor: T): T;
  fastForward(time: number, delta?: number): FakeParticleEmitter;
  setConfig(config: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig): FakeParticleEmitter;
  onParticleEmit(callback?: (particle: Phaser.GameObjects.Particles.Particle) => void): FakeParticleEmitter;
  onParticleDeath(callback?: (particle: Phaser.GameObjects.Particles.Particle) => void): FakeParticleEmitter;
  emitParticleAt(x?: number, y?: number, count?: number): FakeParticle;
  killAll(): FakeParticleEmitter;
  forEachAlive(
    callback: (particle: Phaser.GameObjects.Particles.Particle, emitter: Phaser.GameObjects.Particles.ParticleEmitter) => void,
    context?: unknown,
  ): FakeParticleEmitter;
  destroy(): void;
}

function createFakeScene(options: {
  failOnAdd?: number;
  buggyAddBlendMode?: boolean;
  noWebGL?: boolean;
  badEquation?: boolean;
  ignorePush?: boolean;
} = {}) {
  const images: FakeWeatherImage[] = [];
  const emitters: FakeParticleEmitter[] = [];
  const textures = new Map<
    string,
    {
      width: number;
      height: number;
      refreshed: boolean;
      frames: Map<number | string, FakeTextureFrame>;
      get: (name?: number | string) => FakeTextureFrame;
    }
  >();
  const removedTextures: string[] = [];
  let createdCanvasCount = 0;
  let addCount = 0;
  let failOnAdd = options.failOnAdd;

  const blendModes: { func?: number[]; equation?: number }[] = Array.from({ length: 28 }, () => ({}));
  const renderer = options.noWebGL
    ? {}
    : {
        gl: { DST_COLOR: 0x0306, ONE: 0x0001, FUNC_ADD: 0x8006 },
        blendModes,
        addBlendMode(func: number[], equation: number): number {
          if (options.ignorePush) return 0;
          const storedEquation = options.badEquation ? 0x800a : equation;
          const index = blendModes.push({ func, equation: storedEquation }) - 1;
          // 模拟 Phaser 4.2.1 源码里 `return index - 1` 的 off-by-one 缺陷。
          return options.buggyAddBlendMode ? index - 1 : index;
        },
      };

  const scene = {
    game: { renderer },
    textures: {
      exists: (key: string) => textures.has(key),
      get: (key: string) => {
        const record = textures.get(key);
        if (!record) throw new Error(`Texture ${key} does not exist`);
        return record;
      },
      remove: (key: string) => { removedTextures.push(key); textures.delete(key); },
      createCanvas: (key: string, width: number, height: number) => {
        createdCanvasCount++;
        const frames = new Map<number | string, FakeTextureFrame>();
        const record = {
          width,
          height,
          refreshed: false,
          frames,
          get: (name: number | string = '__BASE') => {
            const frame = frames.get(name);
            if (!frame) throw new Error(`Frame ${String(name)} not found in texture ${key}`);
            return frame;
          },
        };
        textures.set(key, record);
        return {
          key,
          context: {
            fillStyle: '',
            createLinearGradient: () => ({ addColorStop() {} }),
            fillRect() {},
            createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
            putImageData() {},
          },
          add(name: number | string, sourceIndex: number, x: number, y: number, w: number, h: number) {
            const frame: FakeTextureFrame = { name, sourceIndex, x, y, width: w, height: h };
            frames.set(name, frame);
            return frame;
          },
          get(name: number | string = '__BASE') {
            return record.get(name);
          },
          refresh() { record.refreshed = true; },
        };
      },
    },
    add: {
      image(x: number, y: number, key: string) {
        addCount++;
        if (failOnAdd === addCount) throw new Error('模拟精灵创建失败');
        const image: FakeWeatherImage = {
          key, x, y, originX: 0, originY: 0, depth: 0, blend: null, visible: true,
          crop: null, cropCalls: 0, scene: {}, destroyed: false,
          setOrigin(ox = 0, oy = 0) { image.originX = ox; image.originY = oy; return image; },
          setDepth(value) { image.depth = value; return image; },
          setBlendMode(value) { image.blend = value; return image; },
          setVisible(value) { image.visible = value; return image; },
          setCrop(cx?: number, cy?: number, cw?: number, ch?: number) {
            image.cropCalls++;
            image.crop = cx === undefined ? null : { x: cx, y: cy!, width: cw!, height: ch! };
            return image;
          },
          destroy() { image.destroyed = true; image.scene = undefined; },
        };
        images.push(image);
        return image;
      },
      particles(
        x: number,
        y: number,
        textureKey: string,
        config: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig,
      ) {
        const emitter: FakeParticleEmitter = {
          x,
          y,
          textureKey,
          config: { ...config },
          setConfigCalls: [],
          depth: 0,
          alpha: 1,
          visible: true,
          active: true,
          processors: [],
          fastForwardCalls: [],
          flowCounter: typeof config.frequency === 'number' ? config.frequency : 0,
          alive: [],
          emitCallback: null,
          deathCallback: null,
          emitParticleAtCalls: [],
          killAllCalls: 0,
          destroyed: false,
          scene: {},
          setDepth(value: number) { emitter.depth = value; return emitter; },
          setAlpha(value: number) { emitter.alpha = value; return emitter; },
          setVisible(value: boolean) { emitter.visible = value; return emitter; },
          setActive(value: boolean) {
            emitter.active = value;
            return emitter;
          },
          pause() {
            emitter.active = false;
            return emitter;
          },
          resume() {
            emitter.active = true;
            return emitter;
          },
          addParticleProcessor<T extends Phaser.GameObjects.Particles.ParticleProcessor>(processor: T): T {
            processor.emitter = emitter as unknown as Phaser.GameObjects.Particles.ParticleEmitter;
            emitter.processors.push(processor);
            return processor;
          },
          fastForward(time: number, delta?: number) {
            emitter.fastForwardCalls.push({ time, delta });
            return emitter;
          },
          setConfig(nextConfig: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig) {
            const snapshot = { ...nextConfig };
            emitter.config = snapshot;
            emitter.setConfigCalls.push(snapshot);
            emitter.flowCounter = typeof nextConfig.frequency === 'number' ? nextConfig.frequency : 0;
            return emitter;
          },
          onParticleEmit(callback) {
            emitter.emitCallback = callback ?? null;
            return emitter;
          },
          onParticleDeath(callback) {
            emitter.deathCallback = callback ?? null;
            return emitter;
          },
          emitParticleAt(px = emitter.x, py = emitter.y, count = 1) {
            emitter.emitParticleAtCalls.push({ x: px, y: py, count });
            const spawned: FakeParticle = {
              x: px,
              y: py,
              velocityX: 0,
              velocityY: 0,
              scaleX: 1,
              scaleY: 1,
              alpha: 1,
              angle: 0,
              rotation: 0,
              life: 1000,
              lifeCurrent: 1000,
            };
            emitter.alive.push(spawned);
            return spawned;
          },
          killAll() {
            emitter.killAllCalls++;
            emitter.alive.length = 0;
            return emitter;
          },
          forEachAlive(callback, context) {
            for (const particle of emitter.alive) {
              callback.call(
                context,
                particle as unknown as Phaser.GameObjects.Particles.Particle,
                emitter as unknown as Phaser.GameObjects.Particles.ParticleEmitter,
              );
            }
            return emitter;
          },
          destroy() {
            emitter.destroyed = true;
            emitter.scene = undefined;
            for (const processor of emitter.processors) {
              processor.destroy();
            }
          },
        };
        emitters.push(emitter);
        return emitter;
      },
    },
  };
  return {
    scene: scene as unknown as Phaser.Scene,
    images,
    emitters,
    textures,
    removedTextures,
    blendModes,
    createdCanvasCount: () => createdCanvasCount,
    clearAddFailure: () => { failOnAdd = undefined; },
  };
}

test('resolveColorDodgeBlendMode handles Phaser 4.2.1 off-by-one bug, normal renderers, fallbacks, and cache verification', () => {
  const buggy = createFakeScene({ buggyAddBlendMode: true });
  assert.equal(resolveColorDodgeBlendMode(buggy.scene), 28, '必须拿到新压入的槽位 28，而非 Phaser 4.2.1 错误返回的 27');
  assert.equal(resolveColorDodgeBlendMode(buggy.scene), 28, '同一渲染器二次调用必须命中缓存，不重复追加混合模式');
  assert.equal(buggy.blendModes.length, 29);
  assert.deepEqual(buggy.blendModes[28]!.func, [0x0306, 0x0001]);

  buggy.blendModes[28] = {};
  assert.equal(resolveColorDodgeBlendMode(buggy.scene), 29);
  assert.equal(buggy.blendModes.length, 30);

  const clean = createFakeScene({ buggyAddBlendMode: false });
  assert.equal(resolveColorDodgeBlendMode(clean.scene), 28);
  assert.equal(resolveColorDodgeBlendMode(clean.scene), 28);
  assert.equal(clean.blendModes.length, 29);

  // 非 WebGL 渲染器、空槽位、或 equation 不匹配均安全回退 ADD（1）。
  assert.equal(resolveColorDodgeBlendMode(createFakeScene({ noWebGL: true }).scene), 1);
  assert.equal(resolveColorDodgeBlendMode(createFakeScene({ ignorePush: true }).scene), 1);
  assert.equal(resolveColorDodgeBlendMode(createFakeScene({ badEquation: true }).scene), 1);
});

test('createMapWeather renders above canopy, clips to map bounds, uses two passes for lantern-glow, toggles live, and cleans up safely', () => {
  const run = createFakeScene({ buggyAddBlendMode: true });
  const empty = createMapWeather(run.scene, { width: 400, height: 480, weather: undefined });
  empty.update(1000);
  empty.setEnabled(false);
  empty.destroy();
  assert.equal(run.images.length, 0);
  assert.equal(run.createdCanvasCount(), 0, '无天气地图不创建任何程序化纹理');

  const map: Pick<WorldMap, 'width' | 'height' | 'weather'> = {
    width: 400,
    height: 480,
    weather: [
      { kind: 'lantern-glow', x: 176, y: 144 },
      { kind: 'fog', x: 160, y: 336 },
      { kind: 'fog', x: 352, y: 240 },
    ],
  };
  const handle = createMapWeather(run.scene, map, { enabled: true });
  assert.equal(run.images.length, 4);
  assert.equal(run.createdCanvasCount(), 2, '同一类型跨实例复用一张程序化纹理');
  assert.ok(run.images.every(image => image.depth === MAP_WEATHER_DEPTH));
  assert.equal(run.images[0]!.key, weatherTextureKey('lantern-glow'));
  assert.equal(run.images[1]!.key, weatherTextureKey('lantern-glow'));
  assert.equal(run.images[0]!.blend, 28);
  assert.equal(run.images[2]!.blend, 3); // SCREEN
  assert.equal(run.images[0]!.crop, null);
  assert.equal(run.images[2]!.crop, null);
  assert.deepEqual(run.images[3]!.crop, { x: 0, y: 0, width: 166, height: 159 });

  handle.update(120);
  assert.equal(run.images[0]!.x, 176);
  assert.ok(Math.abs(run.images[2]!.x - 161) < 1e-6);
  assert.ok(Math.abs(run.images[3]!.x - 351) < 1e-6);
  assert.deepEqual(run.images[3]!.crop, { x: 0, y: 0, width: 167, height: 159 });

  handle.update(31 * 120);
  assert.ok(Math.abs(run.images[3]!.x - 320) < 1e-6);
  assert.equal(run.images[3]!.crop, null, '完全回到地图内时调用 setCrop() 恢复全图');
  const cropCallsAfterUncrop = run.images[3]!.cropCalls;
  handle.update(120);
  assert.equal(run.images[3]!.cropCalls, cropCallsAfterUncrop, '完全在图内漂移不重复调用 setCrop()');

  const xBeforeDisable = run.images[2]!.x;
  handle.setEnabled(false);
  assert.ok(run.images.every(image => !image.visible));
  handle.update(600);
  assert.equal(run.images[2]!.x, xBeforeDisable);

  handle.setEnabled(true);
  assert.ok(run.images.every(image => image.visible));
  handle.update(120);
  assert.ok(Math.abs(run.images[2]!.x - (xBeforeDisable + 1)) < 1e-6);

  handle.destroy();
  handle.destroy();
  assert.ok(run.images.every(image => image.destroyed));
  assert.deepEqual(run.removedTextures, []);
  assert.equal(ensureWeatherTexture(run.scene, 'fog'), weatherTextureKey('fog'));
  assert.equal(run.createdCanvasCount(), 2);
});

test('createMapWeather keeps out-of-bounds sprites hidden across toggles until they drift back inside', () => {
  const run = createFakeScene();
  const handle = createMapWeather(run.scene, {
    width: 400,
    height: 480,
    weather: [{ kind: 'fog', x: -120, y: 240 }],
  });
  assert.equal(run.images[0]!.visible, false, '完全越界的天气精灵初始化隐藏');

  handle.setEnabled(false);
  handle.setEnabled(true);
  assert.equal(run.images[0]!.visible, false, '重新开启天气时界外精灵仍保持隐藏');

  handle.update(50 * 120);
  assert.equal(run.images[0]!.visible, true);
  assert.deepEqual(run.images[0]!.crop, { x: 188, y: 0, width: 9, height: 159 });
  handle.destroy();
});

test('createMapWeather defers texture and sprite allocation when created disabled and rolls back on failure', () => {
  const map: Pick<WorldMap, 'width' | 'height' | 'weather'> = {
    width: 400,
    height: 480,
    weather: [{ kind: 'fog', x: 100, y: 100 }, { kind: 'sunbeam', x: 200, y: 150 }],
  };

  const neverEnabled = createFakeScene();
  const cold = createMapWeather(neverEnabled.scene, map, { enabled: false });
  cold.update(120);
  assert.equal(neverEnabled.createdCanvasCount(), 0);
  assert.equal(neverEnabled.images.length, 0);
  cold.destroy();
  cold.setEnabled(true);
  assert.equal(neverEnabled.createdCanvasCount(), 0);
  assert.equal(neverEnabled.images.length, 0);

  const retryRun = createFakeScene({ failOnAdd: 2 });
  const lazy = createMapWeather(retryRun.scene, map, { enabled: false });
  assert.equal(retryRun.createdCanvasCount(), 0);
  assert.throws(() => lazy.setEnabled(true), /模拟精灵创建失败/);
  assert.equal(retryRun.images.length, 1);
  assert.equal(retryRun.images[0]!.destroyed, true);
  retryRun.clearAddFailure();
  lazy.setEnabled(true);
  assert.equal(retryRun.images.filter(image => !image.destroyed).length, 2);
  lazy.destroy();

  const eagerRun = createFakeScene({ failOnAdd: 2 });
  assert.throws(() => createMapWeather(eagerRun.scene, map), /模拟精灵创建失败/);
  assert.equal(eagerRun.images.length, 1);
  assert.equal(eagerRun.images[0]!.destroyed, true);
});

test('StoryStageScene renders static weather, skips weatherless subscription, toggles live, rolls back on error, and unsubscribes on release/shutdown', async t => {
  const prevWeather = displaySettings.weather;
  displaySettings.setWeather(true);
  t.after(() => displaySettings.setWeather(prevWeather));

  const clip = (key: string) => ({
    frameWidth: 8, frameHeight: 8, frames: 1, originX: 0, originY: 0,
    frameRate: 10, mirrorX: false, layers: [{ key, file: '', blend: 'normal' as const }],
  });
  const playerAppearance = {
    id: 'player', name: 'player', description: '', portrait: null,
    clips: { 'idle-south': clip('player-idle-south') },
  } as unknown as ActorDefinition;

  const weatherMap = {
    id: 'camp', name: 'Camp', width: 400, height: 480, columns: 25, rows: 30,
    tileSize: 16, blocked: [], ground: 'ground.png', canopy: 'canopy.png', features: [], entities: [],
    weather: [{ kind: 'fog', x: 352, y: 240 }],
  } as unknown as WorldMap;
  const plainMap = {
    id: 'plain', name: 'Plain', width: 400, height: 480, columns: 25, rows: 30,
    tileSize: 16, blocked: [], ground: 'ground.png', canopy: 'canopy.png', features: [], entities: [],
  } as unknown as WorldMap;

  let failStageBuild = false;
  function createFakeStageHost() {
    const events = new EventEmitter();
    const images: FakeWeatherImage[] = [];
    const textures = new Map<string, { width: number; height: number }>();
    const addImage = (x = 0, y = 0, key = '') => {
      const image: FakeWeatherImage & { setFlipX(): FakeWeatherImage } = {
        key, x, y, originX: 0, originY: 0, depth: 0, blend: null, visible: true,
        crop: null, cropCalls: 0, scene: {}, destroyed: false,
        setOrigin(ox = 0, oy = 0) { image.originX = ox; image.originY = oy; return image; },
        setDepth(value) { image.depth = value; return image; },
        setFlipX() { return image; },
        setBlendMode(value) { image.blend = value; return image; },
        setVisible(value) { image.visible = value; return image; },
        setCrop(cx?: number, cy?: number, cw?: number, ch?: number) {
          image.cropCalls++;
          image.crop = cx === undefined ? null : { x: cx, y: cy!, width: cw!, height: ch! };
          return image;
        },
        destroy() { image.destroyed = true; image.scene = undefined; },
      };
      images.push(image);
      return image;
    };
    const container = () => {
      const value = Object.assign(new EventEmitter(), {
        x: 0, y: 0, scene: {} as object | undefined, visible: true, active: true,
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
      if (failStageBuild) throw new Error('模拟舞台搭建失败');
      const value: { anims: Record<string, unknown>; setOrigin(): unknown; setBlendMode(): unknown; setScale(): unknown; destroy(): void } = {
        anims: {},
        setOrigin() { return value; }, setBlendMode() { return value; }, setScale() { return value; },
        destroy() {},
      };
      return value;
    };
    const physicsWorld = new ArcadeWorld({ sys: { scale: { width: 960, height: 640 } } } as unknown as Phaser.Scene, { gravity: { x: 0, y: 0 }, debug: false });
    const group = () => {
      const members = new Set<unknown>();
      return { scene: {}, add(value: unknown) { members.add(value); }, remove(value: unknown) { members.delete(value); }, destroy() { members.clear(); } };
    };
    const camera = {
      scrollX: 0, scrollY: 0, width: 960, height: 640, zoom: 1,
      setBackgroundColor() { return camera; }, setZoom() { return camera; }, setRoundPixels() { return camera; },
      setBounds() { return camera; }, centerOn() { return camera; },
    };
    return {
      events,
      images,
      host: {
        events,
        scale: { width: 960, height: 640, on() {}, off() {} },
        game: { canvas: { getBoundingClientRect: () => ({ width: 960, height: 640 }) }, renderer: {} },
        sys: { isActive: () => true, scale: { width: 960, height: 640 } },
        cameras: { main: camera },
        scene: { get: () => undefined },
        add: { image: addImage, container, sprite, group },
        physics: { world: physicsWorld, add: { collider: (...args: Parameters<typeof physicsWorld.addCollider>) => physicsWorld.addCollider(...args) } },
        textures: {
          exists: (key: string) => !key.startsWith('weather-proc:') || textures.has(key),
          get: () => ({ has: () => true }),
          remove: (key: string) => { textures.delete(key); },
          createCanvas: (key: string, width: number, height: number) => {
            textures.set(key, { width, height });
            return {
              key,
              context: {
                createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
                putImageData() {},
              },
              refresh() {},
            };
          },
        },
        anims: { exists: () => false, remove() {}, create() {}, generateFrameNumbers: () => [] },
        input: { enabled: true },
        load: { image() {}, start() {}, on() {}, once() {}, off() {} },
      },
    };
  }

  const subscribeSpy = t.mock.method(displaySettings, 'subscribeWeather');
  const mapsByFile: Record<string, WorldMap> = { 'camp.json': weatherMap, 'plain.json': plainMap };
  const app = {
    world: {
      maps: [{ id: 'camp', file: 'camp.json' }, { id: 'plain', file: 'plain.json' }],
      props: [], actors: {}, storyEffects: {},
    },
    content: { map: async (file: string) => mapsByFile[file]! },
    wardrobe: { textures: [] },
    battleCatalog: { enemies: [] },
    session: {
      evaluateCondition: () => true,
      storyWorld: {
        visit: 0, currentLocation: { map: 'camp' },
        visible: () => true, actorAppearance: (id: string) => id, projectEntities: (_map: string, base: unknown[]) => base,
      },
    },
    campaign: { start: { actor: 'player' }, placements: [] },
  } as unknown as StoryContext;

  const scene = new StoryStageScene(app);
  const fake = createFakeStageHost();
  Object.assign(scene, fake.host);
  scene.create();

  const plainStage = stageSnapshot({ type: 'stage', map: 'plain', x: 64, y: 64, facing: 'south', playerVisible: true, cast: [] });
  await scene.showStage(plainStage, new AbortController().signal, playerAppearance);
  assert.equal(subscribeSpy.mock.callCount(), 0, '无天气地图不订阅 displaySettings.weather');
  assert.equal(fake.images.filter(image => image.depth === MAP_WEATHER_DEPTH).length, 0);

  const weatherStage = stageSnapshot({ type: 'stage', map: 'camp', x: 64, y: 64, facing: 'south', playerVisible: true, cast: [] });
  await scene.showStage(weatherStage, new AbortController().signal, playerAppearance);
  assert.equal(subscribeSpy.mock.callCount(), 1);
  const fogImages = fake.images.filter(image => image.depth === MAP_WEATHER_DEPTH && !image.destroyed);
  assert.equal(fogImages.length, 1);
  assert.deepEqual(fogImages[0]!.crop, { x: 0, y: 0, width: 166, height: 159 });
  displaySettings.setWeather(false);
  assert.equal(fogImages[0]!.visible, false);
  displaySettings.setWeather(true);
  assert.equal(fogImages[0]!.visible, true);

  failStageBuild = true;
  await assert.rejects(
    () => scene.showStage(weatherStage, new AbortController().signal, playerAppearance),
    /模拟舞台搭建失败/,
  );
  failStageBuild = false;
  const leakedWeather = fake.images.filter(image => image.depth === MAP_WEATHER_DEPTH && !image.destroyed);
  assert.equal(leakedWeather.length, 1, '失败的新天气层已销毁，旧舞台天气层保持完整');
  assert.equal(leakedWeather[0], fogImages[0]);

  fake.events.emit('shutdown');
  assert.equal(fogImages[0]!.destroyed, true);
  displaySettings.setWeather(false);
  displaySettings.setWeather(true);
  assert.equal(fogImages[0]!.destroyed, true);
});

test('WorldScene advances weather only while canCombatControl is true and cleans up weather and subscription on init and shutdown', t => {
  const prevWeather = displaySettings.weather;
  displaySettings.setWeather(true);
  t.after(() => displaySettings.setWeather(prevWeather));

  const fake = createFakeScene();
  const events = new EventEmitter();
  let locked = false;
  const app = {
    locked: false,
    suspended: false,
    ui: { ready: true, controlLayoutEditing: false, keyBindingEditing: false, closeDefeat() {} },
    director: { busy: false },
    domUi: { setLayerVisible() {} },
  };
  Object.defineProperty(app, 'locked', { get: () => locked, set: (v: boolean) => { locked = v; } });

  const scene = new WorldScene(app as unknown as StoryContext);
  Object.assign(scene, {
    events,
    game: fake.scene.game,
    textures: fake.scene.textures,
    add: fake.scene.add,
    cameras: { main: { setBackgroundColor() {}, setVisible() {} } },
    scale: { width: 640, height: 360, on() {}, off() {} },
    input: { on() {}, off() {}, keyboard: null },
    sys: { isActive: () => true, isPaused: () => false },
    scene: { isActive: () => false, isPaused: () => false, get: () => undefined, restart() {}, stop() {} },
    loadingWorld: false,
    destroyed: false,
    stageOccluded: false,
    player: { container: { x: 100, y: 100 } },
    movement: { stop() {}, position: () => ({ x: 100, y: 100 }) },
    options: {},
    syncHud() {},
    refreshCombatHudIfTickChanged() {},
    layoutHud() {},
    updateQuestMarkerPositions() {},
  });

  const handle = createMapWeather(scene as unknown as Phaser.Scene, {
    width: 400,
    height: 480,
    weather: [{ kind: 'fog', x: 160, y: 240 }],
  }, { enabled: displaySettings.weather });
  let unsubscribed = 0;
  const rawUnsub = displaySettings.subscribeWeather(enabled => handle.setEnabled(enabled));
  const trackedUnsub = () => { unsubscribed++; rawUnsub(); };

  Object.assign(scene as unknown as Record<string, unknown>, {
    mapWeather: handle,
    unsubscribeWeather: trackedUnsub,
  });

  scene.update(0, 120);
  assert.ok(Math.abs(fake.images[0]!.x - 161) < 1e-6);

  locked = true;
  scene.update(120, 120);
  assert.ok(Math.abs(fake.images[0]!.x - 161) < 1e-6);
  locked = false;

  displaySettings.setWeather(false);
  assert.equal(fake.images[0]!.visible, false);
  displaySettings.setWeather(true);
  assert.equal(fake.images[0]!.visible, true);

  scene.init({ map: 'next', x: 16, y: 16, facing: 'south' });
  assert.equal(unsubscribed, 1);
  assert.equal(fake.images[0]!.destroyed, true);

  const secondHandle = createMapWeather(scene as unknown as Phaser.Scene, {
    width: 400,
    height: 480,
    weather: [{ kind: 'fog', x: 160, y: 240 }],
  });
  let secondUnsubscribed = 0;
  const secondRawUnsub = displaySettings.subscribeWeather(enabled => secondHandle.setEnabled(enabled));
  Object.assign(scene as unknown as Record<string, unknown>, {
    open: () => new Promise<void>(() => {}),
  });
  scene.create();
  Object.assign(scene as unknown as Record<string, unknown>, {
    mapWeather: secondHandle,
    unsubscribeWeather: () => { secondUnsubscribed++; secondRawUnsub(); },
  });
  events.emit('shutdown');
  assert.equal(secondUnsubscribed, 1);
  assert.equal(fake.images[1]!.destroyed, true);
});

test('all 387 maps carry exact native weather placements (128 maps, 463 instances)', () => {
  const world = JSON.parse(fs.readFileSync(new URL('../public/content/world.json', import.meta.url), 'utf8')) as {
    maps: { id: string; file: string }[];
  };
  const kindSet = new Set<WeatherKind>(WEATHER_KINDS);
  const counts = new Map<WeatherKind, number>();
  let mapsWithWeather = 0;
  let total = 0;
  for (const ref of world.maps) {
    const doc = JSON.parse(fs.readFileSync(new URL(`../public/${ref.file}`, import.meta.url), 'utf8')) as WorldMap;
    if (!doc.weather) continue;
    assert.ok(doc.weather.length > 0 && doc.weather.length <= WEATHER_MAX_COUNT, `${doc.id} weather 数量有效`);
    mapsWithWeather++;
    for (const item of doc.weather) {
      assert.ok(kindSet.has(item.kind), `${doc.id} 未知天气类型 ${item.kind}`);
      assert.ok(Number.isFinite(item.x) && Number.isFinite(item.y));
      assert.ok(item.x >= 0 && item.x < doc.width && item.y >= 0 && item.y < doc.height, `${doc.id} 天气坐标在地图内`);
      counts.set(item.kind, (counts.get(item.kind) ?? 0) + 1);
      total++;
    }
  }
  assert.equal(mapsWithWeather, 128);
  assert.equal(total, 463);
  assert.deepEqual(Object.fromEntries([...counts.entries()].sort()), {
    'cloud-shadow': 9,
    fog: 160,
    'lantern-glow': 2,
    shade: 137,
    sunbeam: 41,
    sunspot: 114,
  });

  const shadowCamp = JSON.parse(fs.readFileSync(new URL('../public/content/maps/shadow-camp.json', import.meta.url), 'utf8')) as WorldMap;
  assert.equal(shadowCamp.weather?.length, 3);
  assert.equal(shadowCamp.weather?.filter(item => item.kind === 'fog').length, 2);
  assert.equal(shadowCamp.weather?.filter(item => item.kind === 'lantern-glow').length, 1);

  const mistVillage = JSON.parse(fs.readFileSync(new URL('../public/content/maps/mist-village-1b503cf0.json', import.meta.url), 'utf8')) as WorldMap;
  assert.equal(mistVillage.weather?.length, 7);
  assert.ok(mistVillage.weather?.every(item => item.kind === 'fog'));
});

test('387-map climate catalog lives in map JSON and classifies snow, outdoor, and sheltered biomes accurately', () => {
  const world = JSON.parse(fs.readFileSync(new URL('../public/content/world.json', import.meta.url), 'utf8')) as {
    maps: { id: string; file: string }[];
  };
  const climates = new Map<string, MapClimate>();
  for (const entry of world.maps) {
    const map = JSON.parse(fs.readFileSync(new URL(`../public/${entry.file}`, import.meta.url), 'utf8')) as WorldMap;
    assert.ok(map.climate, `${entry.id} 应在地图 JSON 中声明 climate`);
    climates.set(entry.id, map.climate);
  }
  assert.equal(climates.size, 387);
  assert.equal([...climates.values()].filter(value => value === 'snow').length, 47);
  assert.equal([...climates.values()].filter(value => value === 'outdoor').length, 105);
  assert.equal([...climates.values()].filter(value => value === 'sheltered').length, 235);
  for (const snowId of [
    'snow-fey-village-b6acd59c',
    'snowfield-1-2c795118',
    'mist-village-1b503cf0',
    'northern-winds-forest-9e4c10fe',
    'phantom-forest-1-bbe4caac',
  ]) assert.equal(resolveMapClimate(climates.get(snowId)), 'snow', `${snowId} 应判定为雪地室外地图`);
  for (const outdoorId of [
    'shadow-camp',
    'training-dungeon-one',
    'berkel-capital',
    'pendrik-village-14276a64',
    'heket-greenlands-38fa92bf',
    'oogle-habitat-2-92d8a154',
  ]) assert.equal(resolveMapClimate(climates.get(outdoorId)), 'outdoor', `${outdoorId} 应判定为室外可下雨地图`);
  for (const shelteredId of [
    'silent-cave-entrance',
    'shadow-hall',
    'kiyan-s-room-3b44ed56',
    'mine-undergrounds-b1-2a701c06',
    'ice-fortress-cde704d5',
    'snowfield-caves-0d30c36e',
    'dwarf-village-f9a49628',
    'redhoods-hideout-59b7c357',
    'hakan-desert-1-f08340a0',
    'blazing-desert-1-f2552cd7',
    'sanctus-church',
  ]) assert.equal(resolveMapClimate(climates.get(shelteredId)), 'sheltered', `${shelteredId} 应判定为室内/洞穴/沙漠避雨地图`);
});

test('resolveMapPrecipitation makes snow permanent, outdoor rain probabilistic and toggleable, and sheltered maps dry', () => {
  assert.equal(resolveMapPrecipitation(worldMapClimate('snowfield-1-2c795118'), { random: () => 0.99 }), 'snow');
  assert.equal(resolveMapPrecipitation(worldMapClimate('snowfield-1-2c795118'), { allowRandomRain: false, random: () => 0.99 }), 'snow');

  assert.equal(resolveMapPrecipitation(worldMapClimate('shadow-camp'), { random: () => 0 }), 'rain');
  assert.equal(resolveMapPrecipitation(worldMapClimate('shadow-camp'), { random: () => DEFAULT_OUTDOOR_RAIN_CHANCE - 1e-6 }), 'rain');
  assert.equal(resolveMapPrecipitation(worldMapClimate('shadow-camp'), { random: () => DEFAULT_OUTDOOR_RAIN_CHANCE }), null);
  assert.equal(resolveMapPrecipitation(worldMapClimate('shadow-camp'), { random: () => 0.99 }), null);
  assert.equal(resolveMapPrecipitation(worldMapClimate('shadow-camp'), { rainChance: 0.6, random: () => 0.5 }), 'rain');
  assert.equal(resolveMapPrecipitation(worldMapClimate('shadow-camp'), { rainChance: 0.6, random: () => 0.6 }), null);
  assert.equal(resolveMapPrecipitation(worldMapClimate('shadow-camp'), { allowRandomRain: false, random: () => 0 }), null);

  assert.equal(resolveMapPrecipitation(worldMapClimate('silent-cave-entrance'), { random: () => 0 }), null);
  assert.equal(resolveMapPrecipitation(worldMapClimate('hakan-desert-1-f08340a0'), { random: () => 0, rainChance: 1 }), null);
});

test('precipitation coexistence suppresses sunbeam/sunspot during rain while keeping fog/shade/lantern/cloud and all placements in snow', () => {
  const allPlacements: MapWeatherPlacement[] = [
    { kind: 'fog', x: 120, y: 160 },
    { kind: 'shade', x: 200, y: 200 },
    { kind: 'sunbeam', x: 160, y: 140 },
    { kind: 'sunspot', x: 240, y: 220 },
    { kind: 'lantern-glow', x: 180, y: 180 },
    { kind: 'cloud-shadow', x: 260, y: 240 },
  ];

  assert.equal(weatherPlacementAllowedWithPrecipitation('fog', 'rain'), true);
  assert.equal(weatherPlacementAllowedWithPrecipitation('shade', 'rain'), true);
  assert.equal(weatherPlacementAllowedWithPrecipitation('lantern-glow', 'rain'), true);
  assert.equal(weatherPlacementAllowedWithPrecipitation('cloud-shadow', 'rain'), true);
  assert.equal(weatherPlacementAllowedWithPrecipitation('sunbeam', 'rain'), false);
  assert.equal(weatherPlacementAllowedWithPrecipitation('sunspot', 'rain'), false);
  for (const kind of WEATHER_KINDS) {
    assert.equal(weatherPlacementAllowedWithPrecipitation(kind, 'snow'), true);
    assert.equal(weatherPlacementAllowedWithPrecipitation(kind, null), true);
  }
  assert.deepEqual(
    filterWeatherPlacementsForPrecipitation(allPlacements, 'rain').map(item => item.kind),
    ['fog', 'shade', 'lantern-glow', 'cloud-shadow'],
  );

  const rainyRun = createFakeScene();
  const rainyHandle = createMapWeather(rainyRun.scene, {
    id: 'shadow-camp',
    climate: worldMapClimate('shadow-camp'),
    width: 400,
    height: 480,
    weather: allPlacements,
  }, { enabled: true, random: () => 0 });
  assert.equal(rainyHandle.active, true);
  assert.equal(rainyHandle.precipitation, 'rain');
  const rainyKeys = rainyRun.images.map(image => image.key);
  assert.equal(rainyKeys.includes(weatherTextureKey('sunbeam')), false, '下雨时不生成阳光光束');
  assert.equal(rainyKeys.includes(weatherTextureKey('sunspot')), false, '下雨时不生成阳光光斑');
  assert.equal(rainyKeys.includes(weatherTextureKey('fog')), true, '下雨时可与雾并存');
  assert.equal(rainyKeys.includes(weatherTextureKey('shade')), true);
  assert.equal(rainyKeys.includes(weatherTextureKey('cloud-shadow')), true);
  assert.equal(rainyKeys.filter(key => key === weatherTextureKey('lantern-glow')).length, 2);
  assert.equal(rainyRun.emitters.length, 2);
  rainyHandle.destroy();

  const dryRun = createFakeScene();
  const dryHandle = createMapWeather(dryRun.scene, {
    id: 'shadow-camp',
    climate: worldMapClimate('shadow-camp'),
    width: 400,
    height: 480,
    weather: allPlacements,
  }, { enabled: true, random: () => 0.99 });
  assert.equal(dryHandle.active, true);
  assert.equal(dryHandle.precipitation, null);
  const dryKeys = dryRun.images.map(image => image.key);
  assert.equal(dryKeys.includes(weatherTextureKey('sunbeam')), true);
  assert.equal(dryKeys.includes(weatherTextureKey('sunspot')), true);
  assert.equal(dryRun.images.length, 7);
  assert.equal(dryRun.emitters.length, 0);
  dryHandle.destroy();

  const snowRun = createFakeScene();
  const snowPlacements: MapWeatherPlacement[] = [
    { kind: 'fog', x: 120, y: 160 },
    { kind: 'shade', x: 200, y: 200 },
    { kind: 'sunbeam', x: 160, y: 140 },
    { kind: 'sunspot', x: 240, y: 220 },
  ];
  const snowHandle = createMapWeather(snowRun.scene, {
    id: 'white-valley-1-d6c55108',
    climate: worldMapClimate('white-valley-1-d6c55108'),
    width: 400,
    height: 480,
    weather: snowPlacements,
  }, { enabled: true, random: () => 0.99 });
  assert.equal(snowHandle.active, true);
  assert.equal(snowHandle.precipitation, 'snow');
  assert.equal(snowRun.emitters.length, 2);
  assert.equal(snowRun.images.length, 4);
  assert.ok(snowRun.images.some(image => image.key === weatherTextureKey('sunbeam')));
  assert.ok(snowRun.images.some(image => image.key === weatherTextureKey('sunspot')));
  snowHandle.destroy();
});

test('createMapWeather handles precipitation-only snow maps, depths, lazy allocation, pause vs disable state, and MapBoundsClipProcessor', () => {
  assert.ok(MAP_WEATHER_GROUND_DEPTH < 0);
  assert.ok(MAP_WEATHER_PRECIPITATION_DEPTH > MAP_WEATHER_DEPTH);

  const snowOnlyRun = createFakeScene();
  const snowOnly = createMapWeather(snowOnlyRun.scene, {
    id: 'snowfield-5-cd2e1c6a',
    climate: worldMapClimate('snowfield-5-cd2e1c6a'),
    width: 480,
    height: 360,
    weather: undefined,
  }, { enabled: true });
  assert.equal(snowOnly.active, true);
  assert.equal(snowOnly.precipitation, 'snow');
  assert.equal(snowOnlyRun.images.length, 0);
  assert.equal(snowOnlyRun.emitters.length, 2);
  const falling = snowOnlyRun.emitters[0]!;
  const ground = snowOnlyRun.emitters[1]!;
  assert.equal(falling.depth, MAP_WEATHER_PRECIPITATION_DEPTH);
  assert.equal(ground.depth, MAP_WEATHER_GROUND_DEPTH);
  assert.equal(falling.visible, true);
  assert.equal(ground.visible, true);
  assert.equal(falling.active, true);
  assert.equal(ground.active, true);

  snowOnly.setPaused(true);
  assert.equal(falling.active, false);
  assert.equal(ground.active, false);
  assert.equal(falling.visible, true, '暂停时保持可见，冻结在当前画面');
  assert.equal(ground.visible, true);

  snowOnly.setPaused(false);
  assert.equal(falling.active, true);
  assert.equal(ground.active, true);

  snowOnly.setEnabled(false);
  assert.equal(falling.visible, false);
  assert.equal(ground.visible, false);
  assert.equal(falling.active, false);
  assert.equal(ground.active, false);

  snowOnly.setPaused(false);
  assert.equal(falling.active, false, '天气开关关闭期间解除暂停不得提前恢复发射器');
  assert.equal(ground.active, false);
  assert.equal(falling.visible, false);
  assert.equal(ground.visible, false);

  snowOnly.setEnabled(true);
  assert.equal(falling.visible, true);
  assert.equal(ground.visible, true);
  assert.equal(falling.active, true);
  assert.equal(ground.active, true);

  snowOnly.destroy();
  assert.equal(falling.destroyed, true);
  assert.equal(ground.destroyed, true);

  const lazyRun = createFakeScene();
  const lazySnow = createMapWeather(lazyRun.scene, {
    id: 'snowfield-5-cd2e1c6a',
    climate: worldMapClimate('snowfield-5-cd2e1c6a'),
    width: 480,
    height: 360,
    weather: undefined,
  }, { enabled: false });
  assert.equal(lazySnow.active, true);
  assert.equal(lazySnow.precipitation, 'snow');
  assert.equal(lazyRun.emitters.length, 0, '关闭天气时延迟创建降水发射器');
  assert.equal(lazyRun.createdCanvasCount(), 0, '关闭天气时不分配降水纹理');

  lazySnow.setEnabled(true);
  assert.equal(lazyRun.emitters.length, 2);
  assert.ok(lazyRun.createdCanvasCount() > 0);
  assert.equal(lazyRun.emitters[0]!.visible, true);
  assert.equal(lazyRun.emitters[0]!.active, true);
  lazySnow.setEnabled(false);
  assert.equal(lazyRun.emitters[0]!.visible, false);
  assert.equal(lazyRun.emitters[0]!.active, false);
  lazySnow.destroy();

  const clip = new MapBoundsClipProcessor(400, 300);
  const insideCases: Array<[number, number]> = [[0, 0], [200, 150], [400, 300]];
  for (const [x, y] of insideCases) {
    const particle = { x, y, alpha: 0.85 } as Phaser.GameObjects.Particles.Particle;
    clip.update(particle);
    assert.equal(particle.alpha, 0.85, `地图内粒子 (${x}, ${y}) 保留原透明度`);
  }
  const outsideCases: Array<[number, number]> = [[-0.5, 150], [400.5, 150], [200, -0.5], [200, 300.5]];
  for (const [x, y] of outsideCases) {
    const particle = { x, y, alpha: 0.85 } as Phaser.GameObjects.Particles.Particle;
    clip.update(particle);
    assert.equal(particle.alpha, 0, `地图外粒子 (${x}, ${y}) 透明度归零以防溢出黑边`);
  }
});

test('WorldScene.update pauses mapWeather while locked (!canCombatControl) and resumes when unlocked', t => {
  const prevWeather = displaySettings.weather;
  displaySettings.setWeather(true);
  t.after(() => displaySettings.setWeather(prevWeather));

  const fake = createFakeScene();
  const events = new EventEmitter();
  let locked = false;
  const app = {
    locked: false,
    suspended: false,
    ui: { ready: true, controlLayoutEditing: false, keyBindingEditing: false, closeDefeat() {} },
    director: { busy: false },
    domUi: { setLayerVisible() {} },
  };
  Object.defineProperty(app, 'locked', { get: () => locked, set: (v: boolean) => { locked = v; } });

  const scene = new WorldScene(app as unknown as StoryContext);
  Object.assign(scene, {
    events,
    game: fake.scene.game,
    textures: fake.scene.textures,
    add: fake.scene.add,
    cameras: { main: { setBackgroundColor() {}, setVisible() {} } },
    scale: { width: 640, height: 360, on() {}, off() {} },
    input: { on() {}, off() {}, keyboard: null },
    sys: { isActive: () => true, isPaused: () => false },
    scene: { isActive: () => false, isPaused: () => false, get: () => undefined, restart() {}, stop() {} },
    loadingWorld: false,
    destroyed: false,
    stageOccluded: false,
    player: { container: { x: 100, y: 100 } },
    movement: { stop() {}, position: () => ({ x: 100, y: 100 }) },
    options: {},
    syncHud() {},
    refreshCombatHudIfTickChanged() {},
    layoutHud() {},
    updateQuestMarkerPositions() {},
  });

  const handle = createMapWeather(scene as unknown as Phaser.Scene, {
    id: 'snowfield-5-cd2e1c6a',
    climate: worldMapClimate('snowfield-5-cd2e1c6a'),
    width: 480,
    height: 360,
    weather: undefined,
  }, { enabled: true });
  const pauseCalls: boolean[] = [];
  const origSetPaused = handle.setPaused.bind(handle);
  const wrappedHandle = {
    ...handle,
    setPaused(paused: boolean) {
      pauseCalls.push(paused);
      origSetPaused(paused);
    },
  };
  Object.assign(scene as unknown as Record<string, unknown>, { mapWeather: wrappedHandle });

  assert.equal(fake.emitters.length, 2);
  scene.update(0, 16);
  assert.equal(fake.emitters[0]!.active, true);
  assert.equal(fake.emitters[1]!.active, true);

  locked = true;
  scene.update(16, 16);
  assert.equal(pauseCalls[pauseCalls.length - 1], true);
  assert.equal(fake.emitters[0]!.active, false);
  assert.equal(fake.emitters[1]!.active, false);
  assert.equal(fake.emitters[0]!.visible, true);

  locked = false;
  scene.update(32, 16);
  assert.equal(pauseCalls[pauseCalls.length - 1], false);
  assert.equal(fake.emitters[0]!.active, true);
  assert.equal(fake.emitters[1]!.active, true);

  scene.setStageOccluded(true);
  assert.equal(fake.emitters[0]!.active, false);
  assert.equal(fake.emitters[1]!.active, false);
  scene.setStageOccluded(false);
  assert.equal(fake.emitters[0]!.active, true);
  assert.equal(fake.emitters[1]!.active, true);

  wrappedHandle.destroy();
});
