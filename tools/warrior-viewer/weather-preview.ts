import Phaser from 'phaser';
import type { WeatherKind } from '../../src/domain/content.ts';
import {
  WEATHER_SPECS,
  advanceWeatherInstances,
  createWeatherInstances,
  type WeatherBlendStrategy,
  type WeatherInstance,
} from '../../src/domain/weather.ts';
import { ensureWeatherTexture, resolveColorDodgeBlendMode } from '../../src/rendering/weather-textures.ts';
import {
  PARTICLE_HORIZONTAL_MARGIN,
  PARTICLE_VERTICAL_MARGIN,
  RAIN_SPLASH_FADE_IN_END,
  RAIN_SPLASH_FRAME_COUNT,
  RAIN_SPLASH_FRAME_SIZE,
  SNOW_FADE_IN_END,
  SNOW_FLAKE_FRAME_COUNT,
  SNOW_FLAKE_FRAME_SIZE,
  SNOW_MELT_FRAME_COUNT,
  SNOW_MELT_FRAME_SIZE,
  WEATHER_TUNING_DEFAULTS,
  pickSnowDepthTier,
  weatherParticlePlan,
  weatherPlacementCount,
  weatherPlacements,
  type ParticleWeatherKind,
  type SnowDepthTier,
  type WeatherParticlePlan,
  type WeatherPreviewKind,
  type WeatherTuning,
} from './weather-model.ts';

const SPLASH_DEPTH = 20;
const ORIGINAL_DEPTH = 100;
const PARTICLE_DEPTH = 200;
const RAIN_TEXTURE_KEY = 'workbench-weather-rain';
const RAIN_SPLASH_TEXTURE_KEY = 'workbench-weather-rain-splash';
const SNOW_TEXTURE_KEY = 'workbench-weather-snow';
const SNOW_MELT_TEXTURE_KEY = 'workbench-weather-snow-melt';

export interface WeatherPreviewHandle {
  setEffect(kind: WeatherPreviewKind, tuning: WeatherTuning): void;
  setTuning(tuning: WeatherTuning): void;
  resize(width: number, height: number): void;
  update(deltaMs: number): void;
  destroy(): void;
}

interface OriginalLayer {
  instances: WeatherInstance[];
  images: Phaser.GameObjects.Image[];
  /** 颜色减淡的灯光需要同一位置画两遍，其余效果为 1。 */
  passes: number;
}

export class HorizontalWrapProcessor extends Phaser.GameObjects.Particles.ParticleProcessor {
  private width: number;
  private readonly margin: number;

  constructor(width: number, margin: number) {
    super(0, 0, true);
    this.width = Math.max(1, width);
    this.margin = Math.max(0, margin);
  }

  setWidth(width: number): void {
    this.width = Math.max(1, width);
  }

  override update(particle: Phaser.GameObjects.Particles.Particle): void {
    const minX = -this.margin;
    const maxX = this.width + this.margin;
    if (particle.x < minX || particle.x > maxX) {
      const span = this.width + this.margin * 2;
      const offset = (((particle.x - minX) % span) + span) % span;
      particle.x = minX + offset;
    }
  }
}

export class SplashFrameProcessor extends Phaser.GameObjects.Particles.ParticleProcessor {
  private readonly frames: readonly Phaser.Textures.Frame[];

  constructor(frames: readonly Phaser.Textures.Frame[]) {
    super(0, 0, true);
    this.frames = frames;
  }

  override update(
    particle: Phaser.GameObjects.Particles.Particle,
    _delta: number,
    _step: number,
    t: number,
  ): void {
    if (!this.frames.length) return;
    const clamped = Math.min(1, Math.max(0, t));
    const index = Math.min(this.frames.length - 1, Math.floor(clamped * this.frames.length));
    particle.frame = this.frames[index]!;
  }
}

export interface SnowParticleState {
  readonly tier: SnowDepthTier;
  readonly windOffset: number;
  readonly swayPhase: number;
  readonly swayFreq: number;
  ageSec: number;
}

export class SnowSwayProcessor extends Phaser.GameObjects.Particles.ParticleProcessor {
  private readonly states = new WeakMap<Phaser.GameObjects.Particles.Particle, SnowParticleState>();
  private readonly frames: readonly Phaser.Textures.Frame[];
  private baseSpeedX: number;
  private baseSpeedY: number;
  private baseScale: number;
  private fallDistance: number;
  private fadeIn: boolean;

  constructor(frames: readonly Phaser.Textures.Frame[], plan: WeatherParticlePlan) {
    super(0, 0, true);
    this.frames = frames;
    this.baseSpeedX = plan.speedX;
    this.baseSpeedY = plan.speedY;
    this.baseScale = plan.scale;
    this.fallDistance = plan.fallDistance;
    this.fadeIn = plan.snowMelt;
  }

  syncPlan(plan: WeatherParticlePlan): void {
    this.baseSpeedX = plan.speedX;
    this.baseSpeedY = plan.speedY;
    this.baseScale = plan.scale;
    this.fallDistance = plan.fallDistance;
    this.fadeIn = plan.snowMelt;
  }

  assignParticle(
    particle: Phaser.GameObjects.Particles.Particle,
    randomUnit?: number,
    phaseUnit?: number,
    windUnit?: number,
  ): SnowParticleState {
    const tier = pickSnowDepthTier(randomUnit ?? Math.random());
    const windOffset = ((windUnit ?? Math.random()) * 2 - 1) * 10;
    const swayPhase = (phaseUnit ?? Math.random()) * Math.PI * 2;
    const swayFreq = tier.swayFreq * (0.9 + (phaseUnit ?? Math.random()) * 0.2);
    const state: SnowParticleState = {
      tier,
      windOffset,
      swayPhase,
      swayFreq,
      ageSec: 0,
    };
    if (this.frames.length > 0) {
      const frame = this.frames[tier.frameIndex];
      if (frame) particle.frame = frame;
    }
    const scaled = this.baseScale * tier.scaleFactor;
    particle.scaleX = scaled;
    particle.scaleY = scaled;
    const speedY = this.baseSpeedY * tier.speedFactor;
    particle.velocityY = speedY;
    particle.velocityX = this.baseSpeedX * tier.speedFactor + windOffset + Math.sin(swayPhase) * tier.swayAmp;
    particle.angle = 0;
    particle.rotation = 0;
    particle.life = (this.fallDistance / speedY) * 1000;
    particle.lifeCurrent = particle.life;
    particle.alpha = this.fadeIn ? 0 : tier.alpha;
    this.states.set(particle, state);
    return state;
  }

  getState(particle: Phaser.GameObjects.Particles.Particle): SnowParticleState | undefined {
    return this.states.get(particle);
  }

  override update(
    particle: Phaser.GameObjects.Particles.Particle,
    _delta: number,
    step: number,
    t: number,
  ): void {
    const state = this.states.get(particle) ?? this.assignParticle(particle);
    state.ageSec += step;
    particle.velocityX =
      this.baseSpeedX * state.tier.speedFactor +
      state.windOffset +
      Math.sin(state.ageSec * state.swayFreq + state.swayPhase) * state.tier.swayAmp;
    particle.velocityY = this.baseSpeedY * state.tier.speedFactor;
    if (this.fadeIn && t < SNOW_FADE_IN_END) {
      particle.alpha = (Math.max(0, t) / SNOW_FADE_IN_END) * state.tier.alpha;
    } else {
      particle.alpha = state.tier.alpha;
    }
  }
}

interface ParticleLayer {
  kind: ParticleWeatherKind;
  emitter: Phaser.GameObjects.Particles.ParticleEmitter;
  groundEmitter: Phaser.GameObjects.Particles.ParticleEmitter | null;
  wrapProcessor: HorizontalWrapProcessor;
  snowSwayProcessor: SnowSwayProcessor | null;
  plan: WeatherParticlePlan;
}

/** 创建画布内的天气预览层。DOM 控件不在这里，场景只负责生命周期。 */
export function createWeatherPreview(
  scene: Phaser.Scene,
  width: number,
  height: number,
): WeatherPreviewHandle {
  let stageWidth = Math.max(1, Math.round(width));
  let stageHeight = Math.max(1, Math.round(height));
  let currentKind: WeatherPreviewKind | null = null;
  let tuning: WeatherTuning = { ...WEATHER_TUNING_DEFAULTS };
  let originalLayer: OriginalLayer | null = null;
  let particleLayer: ParticleLayer | null = null;
  let destroyed = false;

  const destroyOriginal = (): void => {
    if (!originalLayer) return;
    for (const image of originalLayer.images) {
      if (image.scene) image.destroy();
    }
    originalLayer = null;
  };

  const destroyParticles = (): void => {
    if (!particleLayer) return;
    particleLayer.emitter.destroy();
    particleLayer.groundEmitter?.destroy();
    particleLayer = null;
  };

  const blendModeFor = (strategy: WeatherBlendStrategy): Phaser.BlendModes | number => {
    switch (strategy) {
      case 'screen': return Phaser.BlendModes.SCREEN;
      case 'multiply': return Phaser.BlendModes.MULTIPLY;
      case 'add': return Phaser.BlendModes.ADD;
      case 'color-dodge':
      case 'color-dodge-2x':
        return resolveColorDodgeBlendMode(scene);
    }
  };

  const applyOriginalAppearance = (layer: OriginalLayer): void => {
    const alpha = tuning.opacity / 100;
    for (const image of layer.images) {
      if (!image.scene) continue;
      image.setAlpha(alpha);
      image.setScale(tuning.scale);
    }
  };

  const buildOriginal = (kind: WeatherKind): void => {
    destroyParticles();
    destroyOriginal();
    const placements = weatherPlacements(kind, tuning.intensity, stageWidth, stageHeight);
    const instances = createWeatherInstances(placements, stageWidth);
    const spec = WEATHER_SPECS[kind];
    const textureKey = ensureWeatherTexture(scene, kind);
    const blendMode = blendModeFor(spec.blend);
    const passes = spec.blend === 'color-dodge-2x' ? 2 : 1;
    const alpha = tuning.opacity / 100;
    const images: Phaser.GameObjects.Image[] = [];
    for (const instance of instances) {
      for (let pass = 0; pass < passes; pass++) {
        images.push(
          scene.add.image(instance.x, instance.y, textureKey)
            .setOrigin(spec.originX, spec.originY)
            .setDepth(ORIGINAL_DEPTH)
            .setBlendMode(blendMode)
            .setAlpha(alpha)
            .setScale(tuning.scale),
        );
      }
    }
    originalLayer = { instances, images, passes };
  };

  const updateOriginal = (deltaMs: number): void => {
    const layer = originalLayer;
    if (!layer) return;
    if (!advanceWeatherInstances(layer.instances, deltaMs, stageWidth)) return;
    for (let index = 0; index < layer.instances.length; index++) {
      const x = layer.instances[index]!.x;
      const start = index * layer.passes;
      for (let pass = 0; pass < layer.passes; pass++) {
        const image = layer.images[start + pass];
        if (image?.scene) image.x = x;
      }
    }
  };

  const ensureRainTexture = (): string => {
    if (scene.textures.exists(RAIN_TEXTURE_KEY)) return RAIN_TEXTURE_KEY;
    const texture = scene.textures.createCanvas(RAIN_TEXTURE_KEY, 4, 24);
    if (!texture) throw new Error('无法创建雨滴纹理');
    const context = texture.context;
    const gradient = context.createLinearGradient(0, 0, 0, 24);
    gradient.addColorStop(0, 'rgba(214, 238, 255, 0)');
    gradient.addColorStop(0.3, 'rgba(214, 238, 255, 0.85)');
    gradient.addColorStop(0.75, 'rgba(166, 210, 255, 0.95)');
    gradient.addColorStop(1, 'rgba(166, 210, 255, 0)');
    context.fillStyle = gradient;
    context.fillRect(1, 0, 2, 24);
    texture.refresh();
    return RAIN_TEXTURE_KEY;
  };

  const ensureRainSplashTexture = (): { key: string; frames: Phaser.Textures.Frame[] } => {
    if (scene.textures.exists(RAIN_SPLASH_TEXTURE_KEY)) {
      const existing = scene.textures.get(RAIN_SPLASH_TEXTURE_KEY);
      const frames: Phaser.Textures.Frame[] = [];
      for (let frameIndex = 0; frameIndex < RAIN_SPLASH_FRAME_COUNT; frameIndex++) {
        frames.push(existing.get(frameIndex));
      }
      return { key: RAIN_SPLASH_TEXTURE_KEY, frames };
    }

    const texture = scene.textures.createCanvas(
      RAIN_SPLASH_TEXTURE_KEY,
      RAIN_SPLASH_FRAME_COUNT * RAIN_SPLASH_FRAME_SIZE,
      RAIN_SPLASH_FRAME_SIZE,
    );
    if (!texture) throw new Error('无法创建雨滴溅射纹理');
    const context = texture.context;

    const ox0 = 0;
    context.fillStyle = '#b8dcff';
    context.fillRect(ox0 + 6, 9, 4, 2);
    context.fillStyle = '#eef8ff';
    context.fillRect(ox0 + 7, 10, 2, 1);
    context.fillRect(ox0 + 7, 8, 2, 1);

    const ox1 = RAIN_SPLASH_FRAME_SIZE;
    context.fillStyle = '#b8dcff';
    context.fillRect(ox1 + 6, 8, 4, 1);
    context.fillRect(ox1 + 6, 11, 4, 1);
    context.fillRect(ox1 + 4, 9, 2, 2);
    context.fillRect(ox1 + 10, 9, 2, 2);
    context.fillStyle = '#eef8ff';
    context.fillRect(ox1 + 7, 8, 2, 1);
    context.fillRect(ox1 + 5, 6, 1, 2);
    context.fillRect(ox1 + 8, 5, 1, 2);
    context.fillRect(ox1 + 11, 6, 1, 2);

    const ox2 = RAIN_SPLASH_FRAME_SIZE * 2;
    context.fillStyle = 'rgba(190, 226, 255, 0.78)';
    context.fillRect(ox2 + 5, 8, 6, 1);
    context.fillRect(ox2 + 5, 12, 6, 1);
    context.fillRect(ox2 + 3, 9, 2, 1);
    context.fillRect(ox2 + 11, 9, 2, 1);
    context.fillRect(ox2 + 2, 10, 1, 1);
    context.fillRect(ox2 + 13, 10, 1, 1);
    context.fillRect(ox2 + 3, 11, 2, 1);
    context.fillRect(ox2 + 11, 11, 2, 1);
    context.fillStyle = 'rgba(226, 244, 255, 0.85)';
    context.fillRect(ox2 + 3, 6, 1, 2);
    context.fillRect(ox2 + 12, 6, 1, 2);
    context.fillRect(ox2 + 8, 7, 1, 1);

    const ox3 = RAIN_SPLASH_FRAME_SIZE * 3;
    context.fillStyle = 'rgba(176, 218, 255, 0.42)';
    context.fillRect(ox3 + 4, 7, 3, 1);
    context.fillRect(ox3 + 9, 7, 3, 1);
    context.fillRect(ox3 + 2, 8, 2, 1);
    context.fillRect(ox3 + 12, 8, 2, 1);
    context.fillRect(ox3 + 1, 9, 1, 2);
    context.fillRect(ox3 + 14, 9, 1, 2);
    context.fillRect(ox3 + 2, 11, 2, 1);
    context.fillRect(ox3 + 12, 11, 2, 1);
    context.fillRect(ox3 + 5, 12, 2, 1);
    context.fillRect(ox3 + 9, 12, 2, 1);

    for (let frameIndex = 0; frameIndex < RAIN_SPLASH_FRAME_COUNT; frameIndex++) {
      texture.add(
        frameIndex,
        0,
        frameIndex * RAIN_SPLASH_FRAME_SIZE,
        0,
        RAIN_SPLASH_FRAME_SIZE,
        RAIN_SPLASH_FRAME_SIZE,
      );
    }
    texture.refresh();

    const frames: Phaser.Textures.Frame[] = [];
    for (let frameIndex = 0; frameIndex < RAIN_SPLASH_FRAME_COUNT; frameIndex++) {
      frames.push(texture.get(frameIndex));
    }
    return { key: RAIN_SPLASH_TEXTURE_KEY, frames };
  };

  const ensureSnowTexture = (): { key: string; frames: Phaser.Textures.Frame[] } => {
    if (scene.textures.exists(SNOW_TEXTURE_KEY)) {
      const existing = scene.textures.get(SNOW_TEXTURE_KEY);
      const frames: Phaser.Textures.Frame[] = [];
      for (let frameIndex = 0; frameIndex < SNOW_FLAKE_FRAME_COUNT; frameIndex++) {
        frames.push(existing.get(frameIndex));
      }
      return { key: SNOW_TEXTURE_KEY, frames };
    }

    const texture = scene.textures.createCanvas(
      SNOW_TEXTURE_KEY,
      SNOW_FLAKE_FRAME_COUNT * SNOW_FLAKE_FRAME_SIZE,
      SNOW_FLAKE_FRAME_SIZE,
    );
    if (!texture) throw new Error('无法创建雪花纹理');
    const context = texture.context;

    const ox0 = 0;
    context.fillStyle = 'rgba(104, 152, 206, 0.72)';
    context.fillRect(ox0 + 5, 3, 1, 2);
    context.fillRect(ox0 + 3, 5, 2, 1);
    context.fillStyle = '#ffffff';
    context.fillRect(ox0 + 3, 3, 2, 2);

    const ox1 = SNOW_FLAKE_FRAME_SIZE;
    context.fillStyle = '#78a7d8';
    context.fillRect(ox1 + 2, 2, 1, 1);
    context.fillRect(ox1 + 4, 2, 1, 1);
    context.fillRect(ox1 + 2, 4, 1, 1);
    context.fillRect(ox1 + 4, 4, 1, 1);
    context.fillRect(ox1 + 3, 5, 1, 1);
    context.fillRect(ox1 + 5, 3, 1, 1);
    context.fillStyle = '#ffffff';
    context.fillRect(ox1 + 2, 3, 3, 1);
    context.fillRect(ox1 + 3, 2, 1, 3);

    const ox2 = SNOW_FLAKE_FRAME_SIZE * 2;
    context.fillStyle = '#6d9ed2';
    context.fillRect(ox2 + 2, 2, 1, 1);
    context.fillRect(ox2 + 4, 2, 1, 1);
    context.fillRect(ox2 + 2, 4, 1, 1);
    context.fillRect(ox2 + 4, 4, 1, 1);
    context.fillRect(ox2 + 3, 6, 1, 1);
    context.fillRect(ox2 + 6, 3, 1, 1);
    context.fillRect(ox2 + 1, 4, 1, 1);
    context.fillRect(ox2 + 4, 5, 1, 1);
    context.fillStyle = '#ffffff';
    context.fillRect(ox2 + 1, 3, 5, 1);
    context.fillRect(ox2 + 3, 1, 1, 5);

    const ox3 = SNOW_FLAKE_FRAME_SIZE * 3;
    context.fillStyle = '#6e9fd2';
    context.fillRect(ox3 + 3, 0, 2, 1);
    context.fillRect(ox3 + 3, 7, 2, 1);
    context.fillRect(ox3 + 0, 3, 1, 2);
    context.fillRect(ox3 + 7, 3, 1, 2);
    context.fillRect(ox3 + 2, 1, 1, 1);
    context.fillRect(ox3 + 5, 1, 1, 1);
    context.fillRect(ox3 + 1, 2, 1, 1);
    context.fillRect(ox3 + 6, 2, 1, 1);
    context.fillRect(ox3 + 1, 5, 1, 1);
    context.fillRect(ox3 + 6, 5, 1, 1);
    context.fillRect(ox3 + 2, 6, 1, 1);
    context.fillRect(ox3 + 5, 6, 1, 1);
    context.fillStyle = '#ffffff';
    context.fillRect(ox3 + 1, 3, 6, 2);
    context.fillRect(ox3 + 3, 1, 2, 6);
    context.fillRect(ox3 + 1, 1, 1, 1);
    context.fillRect(ox3 + 6, 1, 1, 1);
    context.fillRect(ox3 + 1, 6, 1, 1);
    context.fillRect(ox3 + 6, 6, 1, 1);

    for (let frameIndex = 0; frameIndex < SNOW_FLAKE_FRAME_COUNT; frameIndex++) {
      texture.add(
        frameIndex,
        0,
        frameIndex * SNOW_FLAKE_FRAME_SIZE,
        0,
        SNOW_FLAKE_FRAME_SIZE,
        SNOW_FLAKE_FRAME_SIZE,
      );
    }
    texture.refresh();

    const frames: Phaser.Textures.Frame[] = [];
    for (let frameIndex = 0; frameIndex < SNOW_FLAKE_FRAME_COUNT; frameIndex++) {
      frames.push(texture.get(frameIndex));
    }
    return { key: SNOW_TEXTURE_KEY, frames };
  };

  const ensureSnowMeltTexture = (): { key: string; frames: Phaser.Textures.Frame[] } => {
    if (scene.textures.exists(SNOW_MELT_TEXTURE_KEY)) {
      const existing = scene.textures.get(SNOW_MELT_TEXTURE_KEY);
      const frames: Phaser.Textures.Frame[] = [];
      for (let frameIndex = 0; frameIndex < SNOW_MELT_FRAME_COUNT; frameIndex++) {
        frames.push(existing.get(frameIndex));
      }
      return { key: SNOW_MELT_TEXTURE_KEY, frames };
    }

    const texture = scene.textures.createCanvas(
      SNOW_MELT_TEXTURE_KEY,
      SNOW_MELT_FRAME_COUNT * SNOW_MELT_FRAME_SIZE,
      SNOW_MELT_FRAME_SIZE,
    );
    if (!texture) throw new Error('无法创建雪花轻融纹理');
    const context = texture.context;

    const ox0 = 0;
    context.fillStyle = '#7caad8';
    context.fillRect(ox0 + 4, 8, 4, 1);
    context.fillRect(ox0 + 3, 7, 1, 1);
    context.fillRect(ox0 + 8, 7, 1, 1);
    context.fillStyle = '#ffffff';
    context.fillRect(ox0 + 4, 6, 4, 2);

    const ox1 = SNOW_MELT_FRAME_SIZE;
    context.fillStyle = 'rgba(120, 168, 216, 0.7)';
    context.fillRect(ox1 + 3, 8, 6, 1);
    context.fillRect(ox1 + 2, 7, 1, 1);
    context.fillRect(ox1 + 9, 7, 1, 1);
    context.fillStyle = 'rgba(242, 249, 255, 0.9)';
    context.fillRect(ox1 + 3, 6, 6, 2);

    const ox2 = SNOW_MELT_FRAME_SIZE * 2;
    context.fillStyle = 'rgba(120, 168, 216, 0.45)';
    context.fillRect(ox2 + 4, 8, 4, 1);
    context.fillStyle = 'rgba(230, 244, 255, 0.6)';
    context.fillRect(ox2 + 4, 6, 4, 2);

    const ox3 = SNOW_MELT_FRAME_SIZE * 3;
    context.fillStyle = 'rgba(216, 238, 255, 0.3)';
    context.fillRect(ox3 + 5, 7, 2, 1);

    for (let frameIndex = 0; frameIndex < SNOW_MELT_FRAME_COUNT; frameIndex++) {
      texture.add(
        frameIndex,
        0,
        frameIndex * SNOW_MELT_FRAME_SIZE,
        0,
        SNOW_MELT_FRAME_SIZE,
        SNOW_MELT_FRAME_SIZE,
      );
    }
    texture.refresh();

    const frames: Phaser.Textures.Frame[] = [];
    for (let frameIndex = 0; frameIndex < SNOW_MELT_FRAME_COUNT; frameIndex++) {
      frames.push(texture.get(frameIndex));
    }
    return { key: SNOW_MELT_TEXTURE_KEY, frames };
  };

  const buildParticleConfig = (
    plan: WeatherParticlePlan,
  ): Phaser.Types.GameObjects.Particles.ParticleEmitterConfig => ({
    ...(plan.kind === 'snow' ? { frame: 0 } : {}),
    x: { min: 0, max: stageWidth },
    y: plan.spawnYMin === plan.spawnYMax ? plan.spawnYMin : { min: plan.spawnYMin, max: plan.spawnYMax },
    frequency: plan.frequency,
    speedX: plan.speedXVariance > 0
      ? { min: plan.speedX - plan.speedXVariance, max: plan.speedX + plan.speedXVariance }
      : plan.speedX,
    speedY: plan.speedY,
    lifespan: plan.lifespan,
    rotate: plan.rotate,
    scale: plan.kind === 'rain' ? plan.scale : { min: plan.scaleMin, max: plan.scaleMax },
    alpha: plan.kind === 'rain'
      ? (plan.rainSplash
        ? {
            onEmit: () => 0,
            onUpdate: (_particle, _key, t) =>
              t < RAIN_SPLASH_FADE_IN_END
                ? (t / RAIN_SPLASH_FADE_IN_END) * plan.particleAlphaMax
                : plan.particleAlphaMax,
          }
        : plan.particleAlphaMax)
      : { min: plan.particleAlphaMin, max: plan.particleAlphaMax },
    blendMode: plan.kind === 'rain' ? Phaser.BlendModes.SCREEN : Phaser.BlendModes.NORMAL,
    maxParticles: 0,
    maxAliveParticles: plan.maxAliveParticles,
    emitting: true,
  });

  const buildSplashConfig = (
    plan: WeatherParticlePlan,
  ): Phaser.Types.GameObjects.Particles.ParticleEmitterConfig => ({
    frame: 0,
    frequency: -1,
    emitting: false,
    speed: 0,
    lifespan: plan.splashLifespan,
    scale: { min: plan.splashScaleMin, max: plan.splashScaleMax },
    alpha: { start: 0.95, end: 0.25 },
    blendMode: Phaser.BlendModes.SCREEN,
    maxParticles: 0,
    maxAliveParticles: plan.splashMaxAlive,
  });

  const buildSnowMeltConfig = (
    plan: WeatherParticlePlan,
  ): Phaser.Types.GameObjects.Particles.ParticleEmitterConfig => ({
    frame: 0,
    frequency: -1,
    emitting: false,
    speed: 0,
    lifespan: plan.meltLifespan,
    scale: { min: plan.meltScaleMin, max: plan.meltScaleMax },
    alpha: { start: 0.9, end: 0.2 },
    blendMode: Phaser.BlendModes.NORMAL,
    maxParticles: 0,
    maxAliveParticles: plan.meltMaxAlive,
  });

  const buildParticles = (kind: ParticleWeatherKind): void => {
    destroyOriginal();
    destroyParticles();
    const plan = weatherParticlePlan(kind, tuning, stageHeight);
    let emitter: Phaser.GameObjects.Particles.ParticleEmitter;
    let snowSwayProcessor: SnowSwayProcessor | null = null;
    let groundEmitter: Phaser.GameObjects.Particles.ParticleEmitter | null = null;

    if (kind === 'rain') {
      const textureKey = ensureRainTexture();
      emitter = scene.add.particles(0, 0, textureKey, buildParticleConfig(plan));
      emitter.setDepth(PARTICLE_DEPTH);
      emitter.setAlpha(plan.alphaMultiplier);
    } else {
      const snow = ensureSnowTexture();
      emitter = scene.add.particles(0, 0, snow.key, buildParticleConfig(plan));
      emitter.setDepth(PARTICLE_DEPTH);
      emitter.setAlpha(plan.alphaMultiplier);
      snowSwayProcessor = new SnowSwayProcessor(snow.frames, plan);
      emitter.addParticleProcessor(snowSwayProcessor);
      emitter.onParticleEmit((particle) => {
        snowSwayProcessor?.assignParticle(particle);
      });
    }

    const wrapProcessor = new HorizontalWrapProcessor(stageWidth, PARTICLE_HORIZONTAL_MARGIN);
    emitter.addParticleProcessor(wrapProcessor);

    if (kind === 'rain') {
      const splash = ensureRainSplashTexture();
      groundEmitter = scene.add.particles(0, 0, splash.key, buildSplashConfig(plan));
      groundEmitter.setDepth(SPLASH_DEPTH);
      groundEmitter.setAlpha(plan.alphaMultiplier);
      groundEmitter.addParticleProcessor(new SplashFrameProcessor(splash.frames));
    } else {
      const melt = ensureSnowMeltTexture();
      groundEmitter = scene.add.particles(0, 0, melt.key, buildSnowMeltConfig(plan));
      groundEmitter.setDepth(SPLASH_DEPTH);
      groundEmitter.setAlpha(plan.alphaMultiplier);
      groundEmitter.addParticleProcessor(new SplashFrameProcessor(melt.frames));
    }

    const layer: ParticleLayer = {
      kind,
      emitter,
      groundEmitter,
      wrapProcessor,
      snowSwayProcessor,
      plan,
    };
    particleLayer = layer;

    let prewarming = false;
    if (kind === 'rain') {
      emitter.onParticleDeath((particle) => {
        if (destroyed || particleLayer !== layer || prewarming || !layer.plan.rainSplash || !layer.groundEmitter) {
          return;
        }
        if (
          particle.x >= 0 &&
          particle.x <= stageWidth &&
          particle.y >= 0 &&
          particle.y <= stageHeight
        ) {
          layer.groundEmitter.emitParticleAt(particle.x, particle.y, 1);
        }
      });
    } else {
      emitter.onParticleDeath((particle) => {
        if (destroyed || particleLayer !== layer || prewarming || !layer.plan.snowMelt || !layer.groundEmitter) {
          return;
        }
        const state = layer.snowSwayProcessor?.getState(particle);
        if (state && !state.tier.meltsOnGround) return;
        if (
          particle.x >= 0 &&
          particle.x <= stageWidth &&
          particle.y >= 0 &&
          particle.y <= stageHeight
        ) {
          layer.groundEmitter.emitParticleAt(particle.x, particle.y, 1);
        }
      });
    }

    prewarming = true;
    if (kind === 'rain' && plan.rainSplash && groundEmitter) {
      emitter.fastForward(plan.prewarmMs, 50);
      prewarming = false;
      const stepMs = plan.splashLifespan / RAIN_SPLASH_FRAME_COUNT;
      for (let step = 0; step < RAIN_SPLASH_FRAME_COUNT; step++) {
        emitter.fastForward(stepMs, stepMs);
        groundEmitter.fastForward(stepMs, stepMs);
      }
    } else if (kind === 'snow' && plan.snowMelt && groundEmitter) {
      emitter.fastForward(plan.prewarmMs, 50);
      prewarming = false;
      const stepMs = plan.meltLifespan / SNOW_MELT_FRAME_COUNT;
      for (let step = 0; step < SNOW_MELT_FRAME_COUNT; step++) {
        emitter.fastForward(stepMs, stepMs);
        groundEmitter.fastForward(stepMs, stepMs);
      }
    } else {
      emitter.fastForward(plan.prewarmMs, 50);
      prewarming = false;
    }
  };

  const syncParticleLayer = (nextPlan: WeatherParticlePlan): void => {
    const layer = particleLayer;
    if (!layer) return;
    const prevPlan = layer.plan;
    const prevFlowCounter = layer.emitter.flowCounter;
    layer.emitter.setConfig(buildParticleConfig(nextPlan));
    layer.emitter.flowCounter = Math.min(Math.max(0, prevFlowCounter), nextPlan.frequency);
    layer.emitter.setAlpha(nextPlan.alphaMultiplier);
    layer.snowSwayProcessor?.syncPlan(nextPlan);

    const deltaSpeedX = nextPlan.speedX - prevPlan.speedX;
    const scaleRatio = nextPlan.scale / prevPlan.scale;
    const rotationRad = nextPlan.kind === 'rain' ? Phaser.Math.DegToRad(nextPlan.rotate) : 0;
    const groundModeChanged =
      nextPlan.rainSplash !== prevPlan.rainSplash ||
      nextPlan.snowMelt !== prevPlan.snowMelt;
    const recomputeLife =
      nextPlan.speedY !== prevPlan.speedY ||
      nextPlan.lifespan !== prevPlan.lifespan ||
      groundModeChanged;

    layer.emitter.forEachAlive((particle) => {
      if (nextPlan.kind === 'rain') {
        particle.velocityX = nextPlan.speedX;
        particle.velocityY = nextPlan.speedY;
        particle.angle = nextPlan.rotate;
        particle.rotation = rotationRad;
        particle.scaleX = nextPlan.scale;
        particle.scaleY = nextPlan.scale;
        if (recomputeLife) {
          if (nextPlan.rainSplash && prevPlan.rainSplash) {
            const ratio = prevPlan.lifespan > 0
              ? Math.min(1, Math.max(0, particle.lifeCurrent / prevPlan.lifespan))
              : 0;
            particle.lifeCurrent = Math.max(16, ratio * nextPlan.lifespan);
            particle.life = Math.max(particle.lifeCurrent, nextPlan.lifespan);
          } else if (nextPlan.rainSplash && !prevPlan.rainSplash) {
            particle.lifeCurrent = Math.max(16, Math.min(particle.lifeCurrent, nextPlan.lifespan));
            particle.life = Math.max(particle.lifeCurrent, nextPlan.lifespan);
          } else {
            const remainingDist = Math.max(0, stageHeight + PARTICLE_VERTICAL_MARGIN - particle.y);
            const remainingMs = (remainingDist / nextPlan.speedY) * 1000;
            particle.lifeCurrent = Math.max(16, remainingMs);
            particle.life = Math.max(particle.lifeCurrent, nextPlan.lifespan);
          }
        }
      } else {
        const state = layer.snowSwayProcessor?.getState(particle);
        const speedFactor = state ? state.tier.speedFactor : 1;
        const scaleFactor = state ? state.tier.scaleFactor : 1;
        if (state) {
          particle.velocityX =
            nextPlan.speedX * speedFactor +
            state.windOffset +
            Math.sin(state.ageSec * state.swayFreq + state.swayPhase) * state.tier.swayAmp;
        } else {
          particle.velocityX += deltaSpeedX;
        }
        particle.velocityY = nextPlan.speedY * speedFactor;
        particle.scaleX = nextPlan.scale * scaleFactor;
        particle.scaleY = particle.scaleX;
        if (recomputeLife) {
          const tierLife = (nextPlan.fallDistance / (nextPlan.speedY * speedFactor)) * 1000;
          if (nextPlan.snowMelt && prevPlan.snowMelt) {
            const prevTierLife = (prevPlan.fallDistance / (prevPlan.speedY * speedFactor)) * 1000;
            const ratio = prevTierLife > 0
              ? Math.min(1, Math.max(0, particle.lifeCurrent / prevTierLife))
              : 0;
            particle.lifeCurrent = Math.max(16, ratio * tierLife);
            particle.life = Math.max(particle.lifeCurrent, tierLife);
          } else if (nextPlan.snowMelt && !prevPlan.snowMelt) {
            particle.lifeCurrent = Math.max(16, Math.min(particle.lifeCurrent, tierLife));
            particle.life = Math.max(particle.lifeCurrent, tierLife);
          } else {
            const remainingDist = Math.max(0, stageHeight + PARTICLE_VERTICAL_MARGIN - particle.y);
            const remainingMs = (remainingDist / (nextPlan.speedY * speedFactor)) * 1000;
            particle.lifeCurrent = Math.max(16, remainingMs);
            particle.life = Math.max(particle.lifeCurrent, tierLife);
          }
        }
      }
    }, undefined);

    if (layer.groundEmitter) {
      layer.groundEmitter.setAlpha(nextPlan.alphaMultiplier);
      const groundActive = nextPlan.kind === 'rain' ? nextPlan.rainSplash : nextPlan.snowMelt;
      if (!groundActive) {
        layer.groundEmitter.forEachAlive((particle) => {
          particle.x = 0;
          particle.y = 0;
        }, undefined);
        layer.groundEmitter.killAll();
      } else {
        layer.groundEmitter.setConfig(
          nextPlan.kind === 'rain' ? buildSplashConfig(nextPlan) : buildSnowMeltConfig(nextPlan),
        );
        if (scaleRatio !== 1) {
          layer.groundEmitter.forEachAlive((particle) => {
            particle.scaleX *= scaleRatio;
            particle.scaleY = particle.scaleX;
          }, undefined);
        }
      }
    }

    layer.plan = nextPlan;
  };

  const rebuild = (): void => {
    if (destroyed) return;
    destroyOriginal();
    destroyParticles();
    if (!currentKind) return;
    if (currentKind === 'rain' || currentKind === 'snow') buildParticles(currentKind);
    else buildOriginal(currentKind);
  };

  return {
    setEffect(kind: WeatherPreviewKind, nextTuning: WeatherTuning): void {
      if (destroyed) return;
      currentKind = kind;
      tuning = { ...nextTuning };
      rebuild();
    },
    setTuning(nextTuning: WeatherTuning): void {
      if (destroyed) return;
      tuning = { ...nextTuning };
      if (!currentKind) return;
      if (currentKind === 'rain' || currentKind === 'snow') {
        if (particleLayer) {
          syncParticleLayer(weatherParticlePlan(particleLayer.kind, tuning, stageHeight));
        } else {
          buildParticles(currentKind);
        }
        return;
      }
      if (!originalLayer || weatherPlacementCount(tuning.intensity) !== originalLayer.instances.length) {
        rebuild();
        return;
      }
      applyOriginalAppearance(originalLayer);
    },
    resize(nextWidth: number, nextHeight: number): void {
      stageWidth = Math.max(1, Math.round(nextWidth));
      stageHeight = Math.max(1, Math.round(nextHeight));
      if (destroyed) return;
      if (particleLayer && (currentKind === 'rain' || currentKind === 'snow')) {
        particleLayer.wrapProcessor.setWidth(stageWidth);
        syncParticleLayer(weatherParticlePlan(particleLayer.kind, tuning, stageHeight));
        return;
      }
      rebuild();
    },
    update(deltaMs: number): void {
      if (destroyed || !originalLayer) return;
      updateOriginal(deltaMs);
    },
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      destroyOriginal();
      destroyParticles();
    },
  };
}
