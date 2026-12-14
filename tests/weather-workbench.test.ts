import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import type Phaser from 'phaser';
import { WEATHER_MAX_COUNT } from '../src/domain/weather.ts';
import {
  PARTICLE_HORIZONTAL_MARGIN,
  PARTICLE_MAX_ALIVE,
  PARTICLE_MAX_PREWARM_MS,
  PARTICLE_VERTICAL_MARGIN,
  RAIN_SPLASH_FADE_IN_END,
  RAIN_SPLASH_FRAME_COUNT,
  RAIN_SPLASH_FRAME_SIZE,
  RAIN_SPLASH_LIFESPAN_MS,
  RAIN_SPLASH_MAX_ALIVE,
  WEATHER_EFFECTS,
  WEATHER_TUNING_DEFAULTS,
  WEATHER_TUNING_RANGES,
  weatherParticlePlan,
  weatherPlacementCount,
  weatherPlacements,
  type WeatherTuning,
} from '../tools/warrior-viewer/weather-model.ts';

const PHASER_TEST_STUB = `
export default {
  BlendModes: { NORMAL: 0, ADD: 1, MULTIPLY: 2, SCREEN: 3 },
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
};
`;

const hook = registerHooks({
  resolve(specifier, context, next) {
    return specifier === 'phaser'
      ? { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(PHASER_TEST_STUB)}` }
      : next(specifier, context);
  },
});
const { default: phaserRuntime } = await import('phaser');
const { weatherTextureKey } = await import('../src/rendering/weather-textures.ts');
const {
  HorizontalWrapProcessor,
  SplashFrameProcessor,
  createWeatherPreview,
} = await import('../tools/warrior-viewer/weather-preview.ts');
hook.deregister();

interface MinMaxRange {
  min: number;
  max: number;
}

function isMinMaxRange(value: unknown): value is MinMaxRange {
  return (
    typeof value === 'object' &&
    value !== null &&
    'min' in value &&
    'max' in value &&
    typeof value.min === 'number' &&
    typeof value.max === 'number'
  );
}

function assertClose(actual: number, expected: number, epsilon = 1e-6, message?: string): void {
  assert.ok(
    Math.abs(actual - expected) <= epsilon,
    message ?? `expected ${actual} to be within ${epsilon} of ${expected}`,
  );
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

function createFakeParticle(overrides: Partial<FakeParticle> = {}): FakeParticle {
  const angle = overrides.angle ?? 0;
  const scaleX = overrides.scaleX ?? 1;
  const scaleY = overrides.scaleY ?? scaleX;
  const alpha = overrides.alpha ?? 1;
  const life = overrides.life ?? 1000;
  const lifeCurrent = overrides.lifeCurrent ?? life;
  return {
    x: overrides.x ?? 100,
    y: overrides.y ?? 100,
    velocityX: overrides.velocityX ?? 0,
    velocityY: overrides.velocityY ?? 100,
    scaleX,
    scaleY,
    alpha,
    angle,
    rotation: overrides.rotation ?? phaserRuntime.Math.DegToRad(angle),
    life,
    lifeCurrent,
    frame: overrides.frame,
  };
}

interface FakePreviewImage {
  key: string;
  x: number;
  y: number;
  originX: number;
  originY: number;
  depth: number;
  blend: number | null;
  alpha: number;
  scaleX: number;
  scaleY: number;
  scene?: object;
  destroyed: boolean;
  setOrigin(x?: number, y?: number): FakePreviewImage;
  setDepth(value: number): FakePreviewImage;
  setBlendMode(value: number): FakePreviewImage;
  setAlpha(value: number): FakePreviewImage;
  setScale(x: number, y?: number): FakePreviewImage;
  destroy(): void;
}

interface FastForwardCall {
  time: number;
  delta: number | undefined;
  processorCount: number;
}

interface EmitAtCall {
  x: number;
  y: number;
  count: number;
}

interface FakeParticleEmitter {
  x: number;
  y: number;
  textureKey: string;
  initialConfig: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig;
  config: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig;
  setConfigCalls: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig[];
  depth: number;
  alpha: number;
  alphaCalls: number[];
  processors: Phaser.GameObjects.Particles.ParticleProcessor[];
  fastForwardCalls: FastForwardCall[];
  flowCounter: number;
  alive: FakeParticle[];
  deathCallback: ((particle: Phaser.GameObjects.Particles.Particle) => void) | null;
  deathCallbackScope: unknown;
  emitParticleAtCalls: EmitAtCall[];
  killAllCalls: number;
  destroyed: boolean;
  destroyCalls: number;
  scene?: object;
  setDepth(value: number): FakeParticleEmitter;
  setAlpha(value: number): FakeParticleEmitter;
  addParticleProcessor<T extends Phaser.GameObjects.Particles.ParticleProcessor>(processor: T): T;
  fastForward(time: number, delta?: number): FakeParticleEmitter;
  setConfig(config: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig): FakeParticleEmitter;
  onParticleDeath(
    callback?: (particle: Phaser.GameObjects.Particles.Particle) => void,
    context?: unknown,
  ): FakeParticleEmitter;
  emitParticleAt(x?: number, y?: number, count?: number): FakeParticle;
  killAll(): FakeParticleEmitter;
  triggerDeath(particle: FakeParticle): void;
  forEachAlive(
    callback: (particle: Phaser.GameObjects.Particles.Particle, emitter: Phaser.GameObjects.Particles.ParticleEmitter) => void,
    context?: unknown,
  ): FakeParticleEmitter;
  setParticleSpeed(): never;
  setParticleAlpha(): never;
  setParticleScale(): never;
  setFrequency(): never;
  destroy(): void;
}

interface FakeWorkbenchOptions {
  simulateDeathDuringFastForward?: boolean;
}

function createFakeWorkbenchScene(options: FakeWorkbenchOptions = {}) {
  const images: FakePreviewImage[] = [];
  const emitters: FakeParticleEmitter[] = [];
  const textures = new Map<
    string,
    {
      width: number;
      height: number;
      refreshed: boolean;
      frames: Map<number | string, FakeTextureFrame>;
      fillRectCount: number;
      get: (name?: number | string) => FakeTextureFrame;
    }
  >();

  const scene = {
    game: { renderer: {} },
    textures: {
      exists: (key: string) => textures.has(key),
      get: (key: string) => {
        const record = textures.get(key);
        if (!record) throw new Error(`Texture ${key} does not exist`);
        return record;
      },
      remove: (key: string) => { textures.delete(key); },
      createCanvas: (key: string, width: number, height: number) => {
        const frames = new Map<number | string, FakeTextureFrame>();
        const record = {
          width,
          height,
          refreshed: false,
          frames,
          fillRectCount: 0,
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
            createRadialGradient: () => ({ addColorStop() {} }),
            fillRect() {
              record.fillRectCount++;
            },
            createImageData: (w: number, h: number) => ({
              data: new Uint8ClampedArray(w * h * 4),
              width: w,
              height: h,
            }),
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
          refresh() {
            record.refreshed = true;
          },
        };
      },
    },
    add: {
      image(x: number, y: number, key: string) {
        const image: FakePreviewImage = {
          key,
          x,
          y,
          originX: 0,
          originY: 0,
          depth: 0,
          blend: null,
          alpha: 1,
          scaleX: 1,
          scaleY: 1,
          scene: {},
          destroyed: false,
          setOrigin(ox = 0, oy = ox) {
            image.originX = ox;
            image.originY = oy;
            return image;
          },
          setDepth(value: number) {
            image.depth = value;
            return image;
          },
          setBlendMode(value: number) {
            image.blend = value;
            return image;
          },
          setAlpha(value: number) {
            image.alpha = value;
            return image;
          },
          setScale(sx: number, sy = sx) {
            image.scaleX = sx;
            image.scaleY = sy;
            return image;
          },
          destroy() {
            image.destroyed = true;
            image.scene = undefined;
          },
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
        const initialSnapshot = { ...config };
        const emitter: FakeParticleEmitter = {
          x,
          y,
          textureKey,
          initialConfig: initialSnapshot,
          config: { ...config },
          setConfigCalls: [],
          depth: 0,
          alpha: 1,
          alphaCalls: [],
          processors: [],
          fastForwardCalls: [],
          flowCounter: typeof config.frequency === 'number' ? config.frequency : 0,
          alive: [],
          deathCallback: null,
          deathCallbackScope: undefined,
          emitParticleAtCalls: [],
          killAllCalls: 0,
          destroyed: false,
          destroyCalls: 0,
          scene: {},
          setDepth(value: number) {
            emitter.depth = value;
            return emitter;
          },
          setAlpha(value: number) {
            emitter.alpha = value;
            emitter.alphaCalls.push(value);
            return emitter;
          },
          addParticleProcessor<T extends Phaser.GameObjects.Particles.ParticleProcessor>(processor: T): T {
            processor.emitter = emitter as unknown as Phaser.GameObjects.Particles.ParticleEmitter;
            emitter.processors.push(processor);
            return processor;
          },
          fastForward(time: number, delta?: number) {
            emitter.fastForwardCalls.push({
              time,
              delta,
              processorCount: emitter.processors.length,
            });
            if (options.simulateDeathDuringFastForward && emitter.deathCallback && time > 0) {
              emitter.triggerDeath(createFakeParticle({ x: 120, y: 180 }));
            }
            return emitter;
          },
          setConfig(nextConfig: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig) {
            const snapshot = { ...nextConfig };
            emitter.config = snapshot;
            emitter.setConfigCalls.push(snapshot);
            // Match Phaser 4 ParticleEmitter.setConfig -> resetCounters(this.frequency, this.emitting).
            emitter.flowCounter = typeof nextConfig.frequency === 'number' ? nextConfig.frequency : 0;
            return emitter;
          },
          onParticleDeath(callback, context) {
            if (callback === undefined) {
              emitter.deathCallback = null;
              emitter.deathCallbackScope = undefined;
            } else {
              emitter.deathCallback = callback;
              emitter.deathCallbackScope = context;
            }
            return emitter;
          },
          emitParticleAt(px = emitter.x, py = emitter.y, count = 1) {
            emitter.emitParticleAtCalls.push({ x: px, y: py, count });
            const spawned = createFakeParticle({ x: px, y: py });
            emitter.alive.push(spawned);
            return spawned;
          },
          killAll() {
            emitter.killAllCalls++;
            emitter.alive.length = 0;
            return emitter;
          },
          triggerDeath(particle: FakeParticle) {
            emitter.deathCallback?.call(
              emitter.deathCallbackScope,
              particle as unknown as Phaser.GameObjects.Particles.Particle,
            );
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
          setParticleSpeed() {
            throw new Error('setParticleSpeed must not be called (Phaser 4 switches emitter to radial mode)');
          },
          setParticleAlpha() {
            throw new Error('setParticleAlpha must not be called (overwrites particle alpha range)');
          },
          setParticleScale() {
            throw new Error('setParticleScale must not be called (overwrites particle scale range)');
          },
          setFrequency() {
            throw new Error('setFrequency must not be called (use setConfig with preserved flowCounter)');
          },
          destroy() {
            emitter.destroyed = true;
            emitter.destroyCalls++;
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
  };
}

test('weatherParticlePlan computes valid rain and snow plans, clamps out-of-range inputs, and bounds prewarm', () => {
  assert.equal(WEATHER_TUNING_RANGES.intensity.min, 1);
  assert.equal(PARTICLE_VERTICAL_MARGIN, 32);
  assert.equal(PARTICLE_HORIZONTAL_MARGIN, 24);
  assert.equal(PARTICLE_MAX_ALIVE, WEATHER_MAX_COUNT * 64);
  assert.equal(PARTICLE_MAX_PREWARM_MS, 12_000);

  assert.ok(weatherPlacementCount(WEATHER_TUNING_RANGES.intensity.min) >= 1);
  assert.equal(weatherPlacementCount(WEATHER_TUNING_RANGES.intensity.max), WEATHER_MAX_COUNT);
  const firstFog = weatherPlacements('fog', WEATHER_TUNING_DEFAULTS.intensity, 640, 480);
  const secondFog = weatherPlacements('fog', WEATHER_TUNING_DEFAULTS.intensity, 640, 480);
  assert.deepEqual(firstFog, secondFog);
  assert.equal(firstFog.length, weatherPlacementCount(WEATHER_TUNING_DEFAULTS.intensity));

  assert.equal(WEATHER_TUNING_DEFAULTS.rainSplash, true);
  assert.equal(RAIN_SPLASH_FRAME_SIZE, 16);
  assert.equal(RAIN_SPLASH_FRAME_COUNT, 4);
  assert.equal(RAIN_SPLASH_LIFESPAN_MS, 220);
  assert.equal(RAIN_SPLASH_MAX_ALIVE, 160);
  assert.equal(RAIN_SPLASH_FADE_IN_END, 0.18);
  assert.deepEqual(
    WEATHER_EFFECTS.filter(effect => effect.supportsSplash).map(effect => effect.id),
    ['rain'],
  );

  const stageHeight = 480;
  const rain = weatherParticlePlan('rain', WEATHER_TUNING_DEFAULTS, stageHeight);
  const rainNoSplash = weatherParticlePlan('rain', { ...WEATHER_TUNING_DEFAULTS, rainSplash: false }, stageHeight);
  const snow = weatherParticlePlan('snow', WEATHER_TUNING_DEFAULTS, stageHeight);

  assert.equal(rain.kind, 'rain');
  assert.equal(snow.kind, 'snow');
  assert.equal(rain.maxAliveParticles, PARTICLE_MAX_ALIVE);
  assert.equal(snow.maxAliveParticles, PARTICLE_MAX_ALIVE);
  assert.ok(rain.frequency > 0 && Number.isFinite(rain.frequency));
  assert.ok(snow.frequency > 0 && Number.isFinite(snow.frequency));
  assert.ok(rain.speedY > snow.speedY && snow.speedY > 0);
  assert.ok(rain.speedX > 0 && snow.speedX > 0);
  assert.equal(rain.speedXVariance, 0);
  assert.ok(snow.speedXVariance > 0);

  const expectedFullTravel = stageHeight + PARTICLE_VERTICAL_MARGIN * 2;
  assert.equal(expectedFullTravel, stageHeight + 64);
  assert.equal(rainNoSplash.rainSplash, false);
  assert.equal(rainNoSplash.spawnYMin, -PARTICLE_VERTICAL_MARGIN);
  assert.equal(rainNoSplash.spawnYMax, -PARTICLE_VERTICAL_MARGIN);
  assert.equal(rainNoSplash.fallDistance, expectedFullTravel);
  assertClose((rainNoSplash.lifespan / 1000) * rainNoSplash.speedY, expectedFullTravel, 1e-6);
  assert.equal(rainNoSplash.splashLifespan, 0);
  assert.equal(rainNoSplash.splashScaleMin, 0);
  assert.equal(rainNoSplash.splashScaleMax, 0);
  assert.equal(rainNoSplash.splashMaxAlive, 0);

  const expectedSplashFall = Math.min(Math.max(180, Math.round(stageHeight * 0.6)), 360);
  assert.equal(rain.rainSplash, true);
  assert.equal(rain.fallDistance, expectedSplashFall);
  assert.equal(rain.spawnYMin, -expectedSplashFall);
  assert.equal(rain.spawnYMax, stageHeight);
  assertClose((rain.lifespan / 1000) * rain.speedY, expectedSplashFall, 1e-6);
  assert.equal(
    rain.frequency,
    Math.max(2, Math.round(rainNoSplash.frequency * (expectedSplashFall / (stageHeight + expectedSplashFall)))),
  );
  assert.equal(rain.splashLifespan, RAIN_SPLASH_LIFESPAN_MS);
  assertClose(rain.splashScaleMin, 0.8, 1e-6);
  assertClose(rain.splashScaleMax, 1.15, 1e-6);
  assert.equal(rain.splashMaxAlive, RAIN_SPLASH_MAX_ALIVE);

  assert.equal(snow.rainSplash, false);
  assert.equal(snow.spawnYMin, -PARTICLE_VERTICAL_MARGIN);
  assert.equal(snow.spawnYMax, -PARTICLE_VERTICAL_MARGIN);
  assert.equal(snow.fallDistance, expectedFullTravel);
  assert.equal(snow.splashLifespan, 0);
  assert.equal(snow.splashScaleMin, 0);
  assert.equal(snow.splashScaleMax, 0);
  assert.equal(snow.splashMaxAlive, 0);
  assert.ok((snow.lifespan / 1000) * snow.speedY >= expectedFullTravel - 1e-6);
  assert.ok(rain.prewarmMs > 0 && rain.prewarmMs <= PARTICLE_MAX_PREWARM_MS);
  assert.ok(snow.prewarmMs > 0 && snow.prewarmMs <= PARTICLE_MAX_PREWARM_MS);

  const expectedRainTiltDeg = (-Math.atan2(rain.speedX, rain.speedY) * 180) / Math.PI;
  assertClose(rain.rotate, expectedRainTiltDeg, 1e-6);
  assert.equal(snow.rotate, 0);

  assert.equal(rain.scale, WEATHER_TUNING_DEFAULTS.scale);
  assert.equal(rain.scaleMin, rain.scale);
  assert.equal(rain.scaleMax, rain.scale);
  assert.equal(snow.scale, WEATHER_TUNING_DEFAULTS.scale);
  assert.ok(snow.scaleMin > 0 && snow.scaleMin < snow.scale && snow.scale < snow.scaleMax);

  assert.ok(rain.alphaMultiplier > 0 && rain.alphaMultiplier <= 1);
  assert.ok(snow.alphaMultiplier > 0 && snow.alphaMultiplier <= 1);
  assert.ok(rain.particleAlphaMin > 0 && rain.particleAlphaMin <= rain.particleAlphaMax && rain.particleAlphaMax <= 1);
  assert.ok(snow.particleAlphaMin > 0 && snow.particleAlphaMin < snow.particleAlphaMax && snow.particleAlphaMax <= 1);

  const rainHalfOpacity = weatherParticlePlan('rain', { ...WEATHER_TUNING_DEFAULTS, opacity: 50 }, stageHeight);
  const rainZeroOpacity = weatherParticlePlan('rain', { ...WEATHER_TUNING_DEFAULTS, opacity: 0 }, stageHeight);
  const snowHalfOpacity = weatherParticlePlan('snow', { ...WEATHER_TUNING_DEFAULTS, opacity: 50 }, stageHeight);
  const snowZeroOpacity = weatherParticlePlan('snow', { ...WEATHER_TUNING_DEFAULTS, opacity: 0 }, stageHeight);

  assertClose(rainHalfOpacity.alphaMultiplier, rain.alphaMultiplier * 0.5, 1e-6);
  assert.equal(rainZeroOpacity.alphaMultiplier, 0);
  assertClose(snowHalfOpacity.alphaMultiplier, snow.alphaMultiplier * 0.5, 1e-6);
  assert.equal(snowZeroOpacity.alphaMultiplier, 0);
  assert.equal(snowZeroOpacity.particleAlphaMin, snow.particleAlphaMin);
  assert.equal(snowZeroOpacity.particleAlphaMax, snow.particleAlphaMax);

  const zeroWindRain = weatherParticlePlan('rain', { ...WEATHER_TUNING_DEFAULTS, wind: 0 }, stageHeight);
  const negWindRain = weatherParticlePlan('rain', { ...WEATHER_TUNING_DEFAULTS, wind: -WEATHER_TUNING_DEFAULTS.wind }, stageHeight);
  assertClose(zeroWindRain.speedX, 0, 1e-9);
  assertClose(zeroWindRain.rotate, 0, 1e-9);
  assertClose(negWindRain.speedX, -rain.speedX, 1e-6);
  assertClose(negWindRain.rotate, -rain.rotate, 1e-6);

  const minTuning: WeatherTuning = {
    intensity: WEATHER_TUNING_RANGES.intensity.min,
    scale: WEATHER_TUNING_RANGES.scale.min,
    opacity: WEATHER_TUNING_RANGES.opacity.min,
    wind: WEATHER_TUNING_RANGES.wind.min,
    fallSpeed: WEATHER_TUNING_RANGES.fallSpeed.min,
    rainSplash: true,
  };
  const maxTuning: WeatherTuning = {
    intensity: WEATHER_TUNING_RANGES.intensity.max,
    scale: WEATHER_TUNING_RANGES.scale.max,
    opacity: WEATHER_TUNING_RANGES.opacity.max,
    wind: WEATHER_TUNING_RANGES.wind.max,
    fallSpeed: WEATHER_TUNING_RANGES.fallSpeed.max,
    rainSplash: true,
  };
  const belowMinTuning: WeatherTuning = {
    intensity: -25,
    scale: -3,
    opacity: -50,
    wind: -500,
    fallSpeed: -10,
    rainSplash: true,
  };
  const aboveMaxTuning: WeatherTuning = {
    intensity: 500,
    scale: 12,
    opacity: 250,
    wind: 500,
    fallSpeed: 800,
    rainSplash: true,
  };

  for (const kind of ['rain', 'snow'] as const) {
    const atMin = weatherParticlePlan(kind, minTuning, stageHeight);
    const atMax = weatherParticlePlan(kind, maxTuning, stageHeight);
    assert.deepEqual(weatherParticlePlan(kind, belowMinTuning, stageHeight), atMin);
    assert.deepEqual(weatherParticlePlan(kind, aboveMaxTuning, stageHeight), atMax);
    assert.ok(atMax.frequency < atMin.frequency, `${kind} higher intensity must emit more frequently`);
    assert.ok(atMax.speedY > atMin.speedY, `${kind} higher fallSpeed must increase speedY`);
  }

  const tallSlowSnow = weatherParticlePlan('snow', minTuning, 2000);
  assert.ok(tallSlowSnow.lifespan > PARTICLE_MAX_PREWARM_MS);
  assert.ok(tallSlowSnow.prewarmMs > 0 && tallSlowSnow.prewarmMs <= PARTICLE_MAX_PREWARM_MS);

  const tinyHeightRain = weatherParticlePlan('rain', WEATHER_TUNING_DEFAULTS, 0);
  assert.ok(Number.isFinite(tinyHeightRain.lifespan) && tinyHeightRain.lifespan > 0);
  assert.ok(tinyHeightRain.prewarmMs > 0 && tinyHeightRain.prewarmMs <= PARTICLE_MAX_PREWARM_MS);
});

test('HorizontalWrapProcessor wraps particles across [-margin, width + margin], handles multi-span jumps, and updates width', () => {
  const margin = PARTICLE_HORIZONTAL_MARGIN;
  const width = 200;
  const span = width + margin * 2;
  const processor = new HorizontalWrapProcessor(width, margin);

  assert.ok(processor instanceof phaserRuntime.GameObjects.Particles.ParticleProcessor);

  for (const insideX of [-margin + 1, 0, width / 2, width, width + margin - 1]) {
    const particle = createFakeParticle({ x: insideX, y: 123 });
    processor.update(particle as unknown as Phaser.GameObjects.Particles.Particle);
    assert.equal(particle.x, insideX);
    assert.equal(particle.y, 123);
  }

  const rightCross = createFakeParticle({ x: width + margin + 5, y: 80 });
  processor.update(rightCross as unknown as Phaser.GameObjects.Particles.Particle);
  assertClose(rightCross.x, -margin + 5, 1e-6);
  assert.equal(rightCross.y, 80);

  const leftCross = createFakeParticle({ x: -margin - 6, y: 95 });
  processor.update(leftCross as unknown as Phaser.GameObjects.Particles.Particle);
  assertClose(leftCross.x, width + margin - 6, 1e-6);
  assert.equal(leftCross.y, 95);

  const farRight = createFakeParticle({ x: width + margin + span * 2 + 7 });
  processor.update(farRight as unknown as Phaser.GameObjects.Particles.Particle);
  assertClose(farRight.x, -margin + 7, 1e-6);

  const farLeft = createFakeParticle({ x: -margin - span * 3 - 11 });
  processor.update(farLeft as unknown as Phaser.GameObjects.Particles.Particle);
  assertClose(farLeft.x, width + margin - 11, 1e-6);

  const nextWidth = 400;
  processor.setWidth(nextWidth);

  const nowInside = createFakeParticle({ x: 300 });
  processor.update(nowInside as unknown as Phaser.GameObjects.Particles.Particle);
  assert.equal(nowInside.x, 300);

  const nextRightCross = createFakeParticle({ x: nextWidth + margin + 9 });
  processor.update(nextRightCross as unknown as Phaser.GameObjects.Particles.Particle);
  assertClose(nextRightCross.x, -margin + 9, 1e-6);

  const nextLeftCross = createFakeParticle({ x: -margin - 10 });
  processor.update(nextLeftCross as unknown as Phaser.GameObjects.Particles.Particle);
  assertClose(nextLeftCross.x, nextWidth + margin - 10, 1e-6);

  const customMargin = 10;
  const customProcessor = new HorizontalWrapProcessor(100, customMargin);
  const customCross = createFakeParticle({ x: 100 + customMargin + 3 });
  customProcessor.update(customCross as unknown as Phaser.GameObjects.Particles.Particle);
  assertClose(customCross.x, -customMargin + 3, 1e-6);
});

test('createWeatherPreview builds rain and snow emitters with bounded alive caps, prewarm, emitter alpha, and wrap processor', () => {
  const fake = createFakeWorkbenchScene();
  const stageWidth = 640;
  const stageHeight = 480;
  const preview = createWeatherPreview(fake.scene, stageWidth, stageHeight);

  const rainTuning: WeatherTuning = { ...WEATHER_TUNING_DEFAULTS, opacity: 80 };
  const rainPlan = weatherParticlePlan('rain', rainTuning, stageHeight);
  preview.setEffect('rain', rainTuning);

  assert.equal(fake.emitters.length, 2);
  const rainEmitter = fake.emitters[0]!;
  const splashEmitter = fake.emitters[1]!;
  assert.equal(rainEmitter.destroyed, false);
  assert.equal(splashEmitter.destroyed, false);
  assert.equal(rainEmitter.initialConfig.maxParticles, 0);
  assert.equal(rainEmitter.initialConfig.maxAliveParticles, PARTICLE_MAX_ALIVE);
  assert.equal(rainEmitter.initialConfig.emitting, true);
  assert.equal('advance' in rainEmitter.initialConfig, false);
  assert.equal(rainEmitter.initialConfig.frequency, rainPlan.frequency);
  assert.equal(rainEmitter.initialConfig.speedX, rainPlan.speedX);
  assert.equal(rainEmitter.initialConfig.speedY, rainPlan.speedY);
  assert.equal(rainEmitter.initialConfig.lifespan, rainPlan.lifespan);
  assert.equal(rainEmitter.initialConfig.rotate, rainPlan.rotate);
  assert.equal(rainEmitter.initialConfig.blendMode, phaserRuntime.BlendModes.SCREEN);
  assert.ok(isMinMaxRange(rainEmitter.initialConfig.y));
  assert.equal(rainEmitter.initialConfig.y.min, rainPlan.spawnYMin);
  assert.equal(rainEmitter.initialConfig.y.max, rainPlan.spawnYMax);
  assert.equal(rainEmitter.depth, 200);
  assert.equal(splashEmitter.depth, 20);
  assert.ok(splashEmitter.depth < 50 && 50 < rainEmitter.depth);
  assertClose(rainEmitter.alpha, rainPlan.alphaMultiplier, 1e-6);
  assertClose(splashEmitter.alpha, rainPlan.alphaMultiplier, 1e-6);
  assert.equal(rainEmitter.processors.length, 1);
  assert.ok(rainEmitter.processors[0] instanceof HorizontalWrapProcessor);
  assert.equal(splashEmitter.processors.length, 1);
  assert.ok(splashEmitter.processors[0] instanceof SplashFrameProcessor);
  assert.equal(splashEmitter.initialConfig.frequency, -1);
  assert.equal(splashEmitter.initialConfig.emitting, false);
  assert.equal(splashEmitter.initialConfig.lifespan, rainPlan.splashLifespan);
  assert.equal(splashEmitter.initialConfig.maxAliveParticles, RAIN_SPLASH_MAX_ALIVE);

  assert.equal(rainEmitter.fastForwardCalls.length, 1 + RAIN_SPLASH_FRAME_COUNT);
  assert.equal(rainEmitter.fastForwardCalls[0]!.time, rainPlan.prewarmMs);
  assert.equal(rainEmitter.fastForwardCalls[0]!.delta, 50);
  assert.ok(rainEmitter.fastForwardCalls[0]!.processorCount >= 1, 'wrap processor must be attached before fastForward');
  assert.equal(splashEmitter.fastForwardCalls.length, RAIN_SPLASH_FRAME_COUNT);
  const expectedStepMs = rainPlan.splashLifespan / RAIN_SPLASH_FRAME_COUNT;
  for (let step = 0; step < RAIN_SPLASH_FRAME_COUNT; step++) {
    assertClose(rainEmitter.fastForwardCalls[step + 1]!.time, expectedStepMs, 1e-6);
    assertClose(splashEmitter.fastForwardCalls[step]!.time, expectedStepMs, 1e-6);
  }

  const snowTuning: WeatherTuning = { ...WEATHER_TUNING_DEFAULTS, opacity: 70 };
  const snowPlan = weatherParticlePlan('snow', snowTuning, stageHeight);
  preview.setEffect('snow', snowTuning);

  assert.equal(rainEmitter.destroyed, true);
  assert.equal(splashEmitter.destroyed, true);
  assert.equal(fake.emitters.length, 3);
  const snowEmitter = fake.emitters[2]!;
  assert.equal(snowEmitter.destroyed, false);
  assert.equal(snowEmitter.initialConfig.maxParticles, 0);
  assert.equal(snowEmitter.initialConfig.maxAliveParticles, PARTICLE_MAX_ALIVE);
  assert.equal(snowEmitter.initialConfig.emitting, true);
  assert.equal('advance' in snowEmitter.initialConfig, false);
  assert.equal(snowEmitter.initialConfig.blendMode, phaserRuntime.BlendModes.NORMAL);
  assertClose(snowEmitter.alpha, snowPlan.alphaMultiplier, 1e-6);
  assert.equal(snowEmitter.processors.length, 1);
  assert.ok(snowEmitter.processors[0] instanceof HorizontalWrapProcessor);
  assert.equal(snowEmitter.fastForwardCalls.length, 1);
  assert.equal(snowEmitter.fastForwardCalls[0]!.time, snowPlan.prewarmMs);
  assert.equal(snowEmitter.fastForwardCalls[0]!.delta, 50);
  assert.ok(snowEmitter.fastForwardCalls[0]!.processorCount >= 1);

  assert.ok(isMinMaxRange(snowEmitter.initialConfig.speedX));
  assertClose(snowEmitter.initialConfig.speedX.min, snowPlan.speedX - snowPlan.speedXVariance, 1e-6);
  assertClose(snowEmitter.initialConfig.speedX.max, snowPlan.speedX + snowPlan.speedXVariance, 1e-6);

  assert.ok(isMinMaxRange(snowEmitter.initialConfig.scale));
  assertClose(snowEmitter.initialConfig.scale.min, snowPlan.scaleMin, 1e-6);
  assertClose(snowEmitter.initialConfig.scale.max, snowPlan.scaleMax, 1e-6);

  assert.ok(isMinMaxRange(snowEmitter.initialConfig.alpha));
  assertClose(snowEmitter.initialConfig.alpha.min, snowPlan.particleAlphaMin, 1e-6);
  assertClose(snowEmitter.initialConfig.alpha.max, snowPlan.particleAlphaMax, 1e-6);

  preview.destroy();
});

test('createWeatherPreview.setTuning updates rain live without forbidden mutators, preserves flowCounter, and extends lifeCurrent when slowing fallSpeed', () => {
  const fake = createFakeWorkbenchScene();
  const stageWidth = 640;
  const stageHeight = 480;
  const preview = createWeatherPreview(fake.scene, stageWidth, stageHeight);

  const initialTuning: WeatherTuning = {
    intensity: 60,
    scale: 1,
    opacity: 100,
    wind: 30,
    fallSpeed: 100,
    rainSplash: false,
  };
  const initialPlan = weatherParticlePlan('rain', initialTuning, stageHeight);
  preview.setEffect('rain', initialTuning);

  const emitter = fake.emitters[0]!;
  const upperDrop = createFakeParticle({
    x: 150,
    y: 60,
    velocityX: initialPlan.speedX,
    velocityY: initialPlan.speedY,
    scaleX: initialPlan.scale,
    scaleY: initialPlan.scale,
    angle: initialPlan.rotate,
    life: initialPlan.lifespan,
    lifeCurrent: ((stageHeight + PARTICLE_VERTICAL_MARGIN - 60) / initialPlan.speedY) * 1000,
  });
  const midDrop = createFakeParticle({
    x: 320,
    y: 260,
    velocityX: initialPlan.speedX,
    velocityY: initialPlan.speedY,
    scaleX: initialPlan.scale,
    scaleY: initialPlan.scale,
    angle: initialPlan.rotate,
    life: initialPlan.lifespan,
    lifeCurrent: ((stageHeight + PARTICLE_VERTICAL_MARGIN - 260) / initialPlan.speedY) * 1000,
  });
  const oldMidLifeCurrent = midDrop.lifeCurrent;
  emitter.alive.push(upperDrop, midDrop);
  emitter.flowCounter = 4;

  const slowerTuning: WeatherTuning = {
    intensity: 10,
    scale: 1.75,
    opacity: 40,
    wind: -80,
    fallSpeed: 40,
    rainSplash: false,
  };
  const slowerPlan = weatherParticlePlan('rain', slowerTuning, stageHeight);
  preview.setTuning(slowerTuning);

  assert.equal(fake.emitters.length, 2);
  assert.equal(emitter.destroyed, false);
  assert.equal(emitter.setConfigCalls.length, 1);
  const appliedConfig = emitter.setConfigCalls[0]!;
  assert.equal('advance' in appliedConfig, false);
  assert.equal(appliedConfig.maxParticles, 0);
  assert.equal(appliedConfig.maxAliveParticles, PARTICLE_MAX_ALIVE);
  assert.equal(appliedConfig.emitting, true);
  assert.equal(appliedConfig.frequency, slowerPlan.frequency);
  assert.equal(appliedConfig.speedX, slowerPlan.speedX);
  assert.equal(appliedConfig.speedY, slowerPlan.speedY);
  assert.equal(appliedConfig.lifespan, slowerPlan.lifespan);
  assert.equal(appliedConfig.rotate, slowerPlan.rotate);

  assert.equal(emitter.flowCounter, 4);
  assert.ok(emitter.flowCounter <= slowerPlan.frequency);
  assertClose(emitter.alpha, slowerPlan.alphaMultiplier, 1e-6);

  for (const drop of [upperDrop, midDrop]) {
    assertClose(drop.velocityX, slowerPlan.speedX, 1e-6);
    assertClose(drop.velocityY, slowerPlan.speedY, 1e-6);
    assertClose(drop.scaleX, slowerPlan.scale, 1e-6);
    assertClose(drop.scaleY, slowerPlan.scale, 1e-6);
    assertClose(drop.angle, slowerPlan.rotate, 1e-6);
    assertClose(drop.rotation, phaserRuntime.Math.DegToRad(slowerPlan.rotate), 1e-6);
    const expectedRemaining = ((stageHeight + PARTICLE_VERTICAL_MARGIN - drop.y) / slowerPlan.speedY) * 1000;
    assertClose(drop.lifeCurrent, expectedRemaining, 1);
    assert.ok(drop.life >= drop.lifeCurrent);
  }
  assert.ok(midDrop.lifeCurrent > oldMidLifeCurrent, 'slowing fallSpeed must extend remaining lifeCurrent for mid-screen drops');

  emitter.flowCounter = slowerPlan.frequency;
  const intenseTuning: WeatherTuning = { ...slowerTuning, intensity: 100 };
  const intensePlan = weatherParticlePlan('rain', intenseTuning, stageHeight);
  assert.ok(intensePlan.frequency < slowerPlan.frequency);
  preview.setTuning(intenseTuning);
  assert.ok(emitter.flowCounter <= intensePlan.frequency);

  preview.destroy();
});

test('createWeatherPreview.setTuning preserves snow per-particle speed, scale, and alpha diversity across repeated updates', () => {
  const fake = createFakeWorkbenchScene();
  const stageWidth = 640;
  const stageHeight = 480;
  const preview = createWeatherPreview(fake.scene, stageWidth, stageHeight);

  const initialTuning: WeatherTuning = {
    intensity: 50,
    scale: 1,
    opacity: 100,
    wind: 20,
    fallSpeed: 100,
    rainSplash: true,
  };
  const initialPlan = weatherParticlePlan('snow', initialTuning, stageHeight);
  preview.setEffect('snow', initialTuning);

  const emitter = fake.emitters[0]!;
  const leftFlake = createFakeParticle({
    x: 120,
    y: 140,
    velocityX: initialPlan.speedX - 18,
    velocityY: initialPlan.speedY,
    scaleX: 0.6,
    scaleY: 0.6,
    alpha: 0.45,
    angle: 35,
    life: initialPlan.lifespan,
    lifeCurrent: ((stageHeight + PARTICLE_VERTICAL_MARGIN - 140) / initialPlan.speedY) * 1000,
  });
  const rightFlake = createFakeParticle({
    x: 340,
    y: 260,
    velocityX: initialPlan.speedX + 21,
    velocityY: initialPlan.speedY,
    scaleX: 1.2,
    scaleY: 1.2,
    alpha: 0.9,
    angle: 210,
    life: initialPlan.lifespan,
    lifeCurrent: ((stageHeight + PARTICLE_VERTICAL_MARGIN - 260) / initialPlan.speedY) * 1000,
  });
  const oldRightLife = rightFlake.lifeCurrent;
  emitter.alive.push(leftFlake, rightFlake);
  emitter.flowCounter = 7;

  const firstUpdate: WeatherTuning = {
    intensity: 20,
    scale: 1.5,
    opacity: 60,
    wind: -50,
    fallSpeed: 50,
    rainSplash: true,
  };
  const firstPlan = weatherParticlePlan('snow', firstUpdate, stageHeight);
  preview.setTuning(firstUpdate);

  assert.equal(fake.emitters.length, 1);
  assert.equal(emitter.setConfigCalls.length, 1);
  assert.equal('advance' in emitter.setConfigCalls[0]!, false);
  assert.equal(emitter.flowCounter, 7);
  assertClose(emitter.alpha, firstPlan.alphaMultiplier, 1e-6);

  assert.ok(isMinMaxRange(emitter.config.speedX));
  assertClose(emitter.config.speedX.min, firstPlan.speedX - firstPlan.speedXVariance, 1e-6);
  assertClose(emitter.config.speedX.max, firstPlan.speedX + firstPlan.speedXVariance, 1e-6);
  assert.ok(isMinMaxRange(emitter.config.scale));
  assertClose(emitter.config.scale.min, firstPlan.scaleMin, 1e-6);
  assertClose(emitter.config.scale.max, firstPlan.scaleMax, 1e-6);
  assert.ok(isMinMaxRange(emitter.config.alpha));
  assertClose(emitter.config.alpha.min, firstPlan.particleAlphaMin, 1e-6);
  assertClose(emitter.config.alpha.max, firstPlan.particleAlphaMax, 1e-6);

  assertClose(leftFlake.velocityX, firstPlan.speedX - 18, 1e-6);
  assertClose(rightFlake.velocityX, firstPlan.speedX + 21, 1e-6);
  assertClose(rightFlake.velocityX - leftFlake.velocityX, 39, 1e-6);
  assertClose(leftFlake.velocityY, firstPlan.speedY, 1e-6);
  assertClose(rightFlake.velocityY, firstPlan.speedY, 1e-6);
  assertClose(leftFlake.scaleX, 0.9, 1e-6);
  assertClose(leftFlake.scaleY, 0.9, 1e-6);
  assertClose(rightFlake.scaleX, 1.8, 1e-6);
  assertClose(rightFlake.scaleY, 1.8, 1e-6);
  assert.equal(leftFlake.alpha, 0.45);
  assert.equal(rightFlake.alpha, 0.9);

  const expectedLeftLife = ((stageHeight + PARTICLE_VERTICAL_MARGIN - leftFlake.y) / firstPlan.speedY) * 1000;
  const expectedRightLife = ((stageHeight + PARTICLE_VERTICAL_MARGIN - rightFlake.y) / firstPlan.speedY) * 1000;
  assertClose(leftFlake.lifeCurrent, expectedLeftLife, 1);
  assertClose(rightFlake.lifeCurrent, expectedRightLife, 1);
  assert.ok(rightFlake.lifeCurrent > oldRightLife);
  assert.ok(rightFlake.life >= rightFlake.lifeCurrent);

  const secondUpdate: WeatherTuning = {
    intensity: 80,
    scale: 0.75,
    opacity: 30,
    wind: 40,
    fallSpeed: 120,
    rainSplash: true,
  };
  const secondPlan = weatherParticlePlan('snow', secondUpdate, stageHeight);
  preview.setTuning(secondUpdate);

  assertClose(emitter.alpha, secondPlan.alphaMultiplier, 1e-6);
  assertClose(leftFlake.velocityX, secondPlan.speedX - 18, 1e-6);
  assertClose(rightFlake.velocityX, secondPlan.speedX + 21, 1e-6);
  assertClose(leftFlake.scaleX, 0.45, 1e-6);
  assertClose(rightFlake.scaleX, 0.9, 1e-6);
  assert.equal(leftFlake.alpha, 0.45);
  assert.equal(rightFlake.alpha, 0.9);
  assert.ok(emitter.flowCounter <= secondPlan.frequency);

  preview.destroy();
});

test('createWeatherPreview.resize updates rain and snow emitter config and wrap width in-place without destroying the emitter', () => {
  for (const kind of ['rain', 'snow'] as const) {
    const fake = createFakeWorkbenchScene();
    const preview = createWeatherPreview(fake.scene, 640, 480);
    preview.setEffect(kind, WEATHER_TUNING_DEFAULTS);

    const expectedEmitterCount = kind === 'rain' ? 2 : 1;
    assert.equal(fake.emitters.length, expectedEmitterCount);
    const emitter = fake.emitters[0]!;
    assert.equal(emitter.processors.length, 1);
    const processor = emitter.processors[0]!;
    assert.ok(processor instanceof HorizontalWrapProcessor);

    const initialPlan = weatherParticlePlan(kind, WEATHER_TUNING_DEFAULTS, 480);
    const liveParticle = createFakeParticle({
      x: 200,
      y: 240,
      velocityX: initialPlan.speedX,
      velocityY: initialPlan.speedY,
      life: initialPlan.lifespan,
      lifeCurrent: kind === 'rain'
        ? initialPlan.lifespan * 0.5
        : ((480 + PARTICLE_VERTICAL_MARGIN - 240) / initialPlan.speedY) * 1000,
    });
    const oldLifeCurrent = liveParticle.lifeCurrent;
    emitter.alive.push(liveParticle);

    emitter.flowCounter = 3;
    const nextWidth = 960;
    const nextHeight = 720;
    const expectedPlan = weatherParticlePlan(kind, WEATHER_TUNING_DEFAULTS, nextHeight);

    preview.resize(nextWidth, nextHeight);

    assert.equal(fake.emitters.length, expectedEmitterCount, `${kind} resize must reuse the existing emitter`);
    assert.equal(emitter.destroyed, false);
    assert.equal(emitter.destroyCalls, 0);
    assert.equal(emitter.setConfigCalls.length, 1);
    const resizedConfig = emitter.setConfigCalls[0]!;
    assert.equal('advance' in resizedConfig, false);
    assert.equal(resizedConfig.maxParticles, 0);
    assert.equal(resizedConfig.maxAliveParticles, PARTICLE_MAX_ALIVE);
    assert.equal(resizedConfig.lifespan, expectedPlan.lifespan);
    assert.ok(isMinMaxRange(resizedConfig.x));
    assert.ok(resizedConfig.x.max >= nextWidth);
    assert.equal(emitter.flowCounter, 3);
    assert.ok(liveParticle.lifeCurrent > oldLifeCurrent, `${kind} resize to taller canvas extends alive lifeCurrent`);
    assert.ok(liveParticle.life >= liveParticle.lifeCurrent);

    const insideNewWidth = createFakeParticle({ x: 800 });
    processor.update(insideNewWidth as unknown as Phaser.GameObjects.Particles.Particle);
    assert.equal(insideNewWidth.x, 800);

    const pastNewRight = createFakeParticle({ x: nextWidth + PARTICLE_HORIZONTAL_MARGIN + 10 });
    processor.update(pastNewRight as unknown as Phaser.GameObjects.Particles.Particle);
    assertClose(pastNewRight.x, -PARTICLE_HORIZONTAL_MARGIN + 10, 1e-6);

    preview.destroy();
    assert.equal(emitter.destroyed, true);
    if (kind === 'rain') {
      assert.equal(fake.emitters[1]!.destroyed, true);
    }
  }
});

test('createWeatherPreview switches cleanly between particle effects and original fog layer and stays silent after destroy', () => {
  const fake = createFakeWorkbenchScene();
  const preview = createWeatherPreview(fake.scene, 640, 480);

  preview.setEffect('rain', WEATHER_TUNING_DEFAULTS);
  assert.equal(fake.emitters.length, 2);
  assert.equal(fake.emitters[0]!.destroyed, false);
  assert.equal(fake.emitters[1]!.destroyed, false);
  assert.equal(fake.images.length, 0);

  preview.setEffect('fog', WEATHER_TUNING_DEFAULTS);
  assert.equal(fake.emitters[0]!.destroyed, true);
  assert.equal(fake.emitters[1]!.destroyed, true);
  const expectedFogCount = weatherPlacementCount(WEATHER_TUNING_DEFAULTS.intensity);
  assert.equal(fake.images.length, expectedFogCount);
  assert.ok(fake.images.every(image => !image.destroyed && image.key === weatherTextureKey('fog')));
  assert.ok(fake.images.every(image => image.blend === phaserRuntime.BlendModes.SCREEN));
  assert.ok(fake.images.every(image => image.alpha === WEATHER_TUNING_DEFAULTS.opacity / 100));
  assert.ok(fake.images.every(image => image.scaleX === WEATHER_TUNING_DEFAULTS.scale));

  const xBeforeDrift = fake.images[0]!.x;
  preview.update(120);
  assert.notEqual(fake.images[0]!.x, xBeforeDrift, 'fog layer should drift after switching away from particles');

  preview.setEffect('snow', WEATHER_TUNING_DEFAULTS);
  assert.ok(fake.images.every(image => image.destroyed));
  assert.equal(fake.emitters.length, 3);
  assert.equal(fake.emitters[2]!.destroyed, false);

  preview.destroy();
  assert.equal(fake.emitters[2]!.destroyed, true);

  preview.setTuning({ ...WEATHER_TUNING_DEFAULTS, wind: -100 });
  preview.resize(800, 600);
  preview.setEffect('fog', WEATHER_TUNING_DEFAULTS);
  preview.update(120);
  preview.destroy();
  assert.equal(fake.emitters.length, 3);
  assert.equal(fake.images.length, expectedFogCount);
});

test('SplashFrameProcessor advances particle frame across 0..3 for t in [0, 1] and clamps out-of-range t', () => {
  const frames: FakeTextureFrame[] = [0, 1, 2, 3].map(index => ({
    name: index,
    sourceIndex: 0,
    x: index * RAIN_SPLASH_FRAME_SIZE,
    y: 0,
    width: RAIN_SPLASH_FRAME_SIZE,
    height: RAIN_SPLASH_FRAME_SIZE,
  }));
  const processor = new SplashFrameProcessor(frames as unknown as Phaser.Textures.Frame[]);
  assert.ok(processor instanceof phaserRuntime.GameObjects.Particles.ParticleProcessor);

  const particle = createFakeParticle();
  const cases: Array<[number, number]> = [
    [-0.5, 0],
    [0, 0],
    [0.24, 0],
    [0.25, 1],
    [0.49, 1],
    [0.5, 2],
    [0.74, 2],
    [0.75, 3],
    [1, 3],
    [1.8, 3],
  ];
  for (const [t, expectedIndex] of cases) {
    processor.update(particle as unknown as Phaser.GameObjects.Particles.Particle, 16, 0.016, t);
    assert.equal(particle.frame, frames[expectedIndex], `expected frame ${expectedIndex} for t=${t}`);
  }

  const emptyProcessor = new SplashFrameProcessor([]);
  const untouched = createFakeParticle({ frame: frames[2] });
  emptyProcessor.update(untouched as unknown as Phaser.GameObjects.Particles.Particle, 16, 0.016, 0.1);
  assert.equal(untouched.frame, frames[2]);
});

test('rain death emits ground splashes inside viewport bounds, skips out-of-bounds deaths, and suppresses splashes during initial prewarm', () => {
  const fake = createFakeWorkbenchScene({ simulateDeathDuringFastForward: true });
  const stageWidth = 640;
  const stageHeight = 480;
  const preview = createWeatherPreview(fake.scene, stageWidth, stageHeight);

  preview.setEffect('rain', WEATHER_TUNING_DEFAULTS);
  const rainEmitter = fake.emitters[0]!;
  const splashEmitter = fake.emitters[1]!;

  const splashTex = fake.textures.get('workbench-weather-rain-splash');
  assert.ok(splashTex);
  assert.equal(splashTex.width, RAIN_SPLASH_FRAME_COUNT * RAIN_SPLASH_FRAME_SIZE);
  assert.equal(splashTex.height, RAIN_SPLASH_FRAME_SIZE);
  assert.equal(splashTex.refreshed, true);
  assert.equal(splashTex.frames.size, RAIN_SPLASH_FRAME_COUNT);
  assert.ok(splashTex.fillRectCount > 0);

  assert.equal(splashEmitter.emitParticleAtCalls.length, RAIN_SPLASH_FRAME_COUNT);
  splashEmitter.emitParticleAtCalls.length = 0;

  const alphaCfg = rainEmitter.initialConfig.alpha as {
    onEmit: () => number;
    onUpdate: (particle: Phaser.GameObjects.Particles.Particle, key: string, t: number, value: number) => number;
  };
  assert.equal(alphaCfg.onEmit(), 0);
  const dummy = createFakeParticle() as unknown as Phaser.GameObjects.Particles.Particle;
  assertClose(alphaCfg.onUpdate(dummy, 'alpha', 0, 0), 0, 1e-6);
  assertClose(alphaCfg.onUpdate(dummy, 'alpha', RAIN_SPLASH_FADE_IN_END / 2, 0), 0.45, 1e-6);
  assertClose(alphaCfg.onUpdate(dummy, 'alpha', RAIN_SPLASH_FADE_IN_END, 0), 0.9, 1e-6);
  assertClose(alphaCfg.onUpdate(dummy, 'alpha', 0.85, 0), 0.9, 1e-6);

  rainEmitter.triggerDeath(createFakeParticle({ x: 0, y: 0 }));
  rainEmitter.triggerDeath(createFakeParticle({ x: 320, y: 240 }));
  rainEmitter.triggerDeath(createFakeParticle({ x: stageWidth, y: stageHeight }));
  assert.deepEqual(splashEmitter.emitParticleAtCalls, [
    { x: 0, y: 0, count: 1 },
    { x: 320, y: 240, count: 1 },
    { x: stageWidth, y: stageHeight, count: 1 },
  ]);

  rainEmitter.triggerDeath(createFakeParticle({ x: -1, y: 200 }));
  rainEmitter.triggerDeath(createFakeParticle({ x: stageWidth + 1, y: 200 }));
  rainEmitter.triggerDeath(createFakeParticle({ x: 200, y: -1 }));
  rainEmitter.triggerDeath(createFakeParticle({ x: 200, y: stageHeight + 1 }));
  assert.equal(splashEmitter.emitParticleAtCalls.length, 3);

  preview.destroy();
  assert.equal(rainEmitter.destroyed, true);
  assert.equal(splashEmitter.destroyed, true);

  rainEmitter.triggerDeath(createFakeParticle({ x: 100, y: 100 }));
  assert.equal(splashEmitter.emitParticleAtCalls.length, 3);
});

test('rain live tuning updates splash alpha/scale, preserves drop fall ratio, and toggles rainSplash off and back on cleanly', () => {
  const fake = createFakeWorkbenchScene();
  const stageWidth = 640;
  const stageHeight = 480;
  const preview = createWeatherPreview(fake.scene, stageWidth, stageHeight);

  const initialTuning: WeatherTuning = {
    ...WEATHER_TUNING_DEFAULTS,
    scale: 1,
    opacity: 100,
    fallSpeed: 100,
    rainSplash: true,
  };
  const initialPlan = weatherParticlePlan('rain', initialTuning, stageHeight);
  preview.setEffect('rain', initialTuning);

  const rainEmitter = fake.emitters[0]!;
  const splashEmitter = fake.emitters[1]!;

  const midDrop = createFakeParticle({
    x: 220,
    y: 190,
    life: initialPlan.lifespan,
    lifeCurrent: initialPlan.lifespan * 0.5,
  });
  rainEmitter.alive.push(midDrop);
  const aliveSplash = createFakeParticle({ x: 220, y: 190, scaleX: 1, scaleY: 1 });
  splashEmitter.alive.push(aliveSplash);

  const tunedSplash: WeatherTuning = {
    ...initialTuning,
    scale: 1.5,
    opacity: 60,
    fallSpeed: 50,
    rainSplash: true,
  };
  const tunedPlan = weatherParticlePlan('rain', tunedSplash, stageHeight);
  preview.setTuning(tunedSplash);

  assertClose(midDrop.lifeCurrent, tunedPlan.lifespan * 0.5, 1e-6);
  assertClose(midDrop.life, tunedPlan.lifespan, 1e-6);
  assertClose(splashEmitter.alpha, 0.6, 1e-6);
  assertClose(aliveSplash.scaleX, 1.5, 1e-6);
  assertClose(aliveSplash.scaleY, 1.5, 1e-6);
  assert.ok(isMinMaxRange(splashEmitter.config.scale));
  assertClose(splashEmitter.config.scale.min, tunedPlan.splashScaleMin, 1e-6);
  assertClose(splashEmitter.config.scale.max, tunedPlan.splashScaleMax, 1e-6);

  const disabledTuning: WeatherTuning = { ...tunedSplash, rainSplash: false };
  const disabledPlan = weatherParticlePlan('rain', disabledTuning, stageHeight);
  preview.setTuning(disabledTuning);

  assert.equal(splashEmitter.killAllCalls, 1);
  assert.equal(splashEmitter.alive.length, 0);
  assert.equal(aliveSplash.x, 0);
  assert.equal(aliveSplash.y, 0);
  const expectedBottomRemaining = ((stageHeight + PARTICLE_VERTICAL_MARGIN - midDrop.y) / disabledPlan.speedY) * 1000;
  assertClose(midDrop.lifeCurrent, expectedBottomRemaining, 1);

  splashEmitter.emitParticleAtCalls.length = 0;
  rainEmitter.triggerDeath(createFakeParticle({ x: 220, y: 190 }));
  assert.equal(splashEmitter.emitParticleAtCalls.length, 0);

  const reenabledTuning: WeatherTuning = { ...disabledTuning, rainSplash: true };
  const reenabledPlan = weatherParticlePlan('rain', reenabledTuning, stageHeight);
  midDrop.lifeCurrent = reenabledPlan.lifespan * 2;
  preview.setTuning(reenabledTuning);

  assertClose(midDrop.lifeCurrent, reenabledPlan.lifespan, 1e-6);
  assert.equal(splashEmitter.config.lifespan, RAIN_SPLASH_LIFESPAN_MS);
  assert.equal(splashEmitter.config.maxAliveParticles, RAIN_SPLASH_MAX_ALIVE);
  rainEmitter.triggerDeath(createFakeParticle({ x: 220, y: 190 }));
  assert.deepEqual(splashEmitter.emitParticleAtCalls, [{ x: 220, y: 190, count: 1 }]);

  preview.destroy();
  assert.equal(rainEmitter.destroyed, true);
  assert.equal(splashEmitter.destroyed, true);
});
