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
  WEATHER_TUNING_DEFAULTS,
  weatherParticlePlan,
  weatherPlacementCount,
  weatherPlacements,
  type ParticleWeatherKind,
  type WeatherParticlePlan,
  type WeatherPreviewKind,
  type WeatherTuning,
} from './weather-model.ts';

const ORIGINAL_DEPTH = 100;
const PARTICLE_DEPTH = 200;
const RAIN_TEXTURE_KEY = 'workbench-weather-rain';
const SNOW_TEXTURE_KEY = 'workbench-weather-snow';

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

interface ParticleLayer {
  kind: ParticleWeatherKind;
  emitter: Phaser.GameObjects.Particles.ParticleEmitter;
  wrapProcessor: HorizontalWrapProcessor;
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

  const ensureSnowTexture = (): string => {
    if (scene.textures.exists(SNOW_TEXTURE_KEY)) return SNOW_TEXTURE_KEY;
    const texture = scene.textures.createCanvas(SNOW_TEXTURE_KEY, 9, 9);
    if (!texture) throw new Error('无法创建雪花纹理');
    const context = texture.context;
    const gradient = context.createRadialGradient(4.5, 4.5, 0, 4.5, 4.5, 4.5);
    gradient.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    gradient.addColorStop(0.5, 'rgba(255, 255, 255, 0.7)');
    gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 9, 9);
    texture.refresh();
    return SNOW_TEXTURE_KEY;
  };

  const buildParticleConfig = (
    plan: WeatherParticlePlan,
  ): Phaser.Types.GameObjects.Particles.ParticleEmitterConfig => ({
    x: { min: 0, max: stageWidth },
    y: -PARTICLE_VERTICAL_MARGIN,
    frequency: plan.frequency,
    speedX: plan.speedXVariance > 0
      ? { min: plan.speedX - plan.speedXVariance, max: plan.speedX + plan.speedXVariance }
      : plan.speedX,
    speedY: plan.speedY,
    lifespan: plan.lifespan,
    rotate: plan.kind === 'rain' ? plan.rotate : { min: 0, max: 360 },
    scale: plan.kind === 'rain' ? plan.scale : { min: plan.scaleMin, max: plan.scaleMax },
    alpha: plan.kind === 'rain'
      ? plan.particleAlphaMax
      : { min: plan.particleAlphaMin, max: plan.particleAlphaMax },
    blendMode: plan.kind === 'rain' ? Phaser.BlendModes.SCREEN : Phaser.BlendModes.NORMAL,
    maxParticles: 0,
    maxAliveParticles: plan.maxAliveParticles,
    emitting: true,
  });

  const buildParticles = (kind: ParticleWeatherKind): void => {
    destroyOriginal();
    destroyParticles();
    const textureKey = kind === 'rain' ? ensureRainTexture() : ensureSnowTexture();
    const plan = weatherParticlePlan(kind, tuning, stageHeight);
    const emitter = scene.add.particles(0, 0, textureKey, buildParticleConfig(plan));
    emitter.setDepth(PARTICLE_DEPTH);
    emitter.setAlpha(plan.alphaMultiplier);
    const wrapProcessor = new HorizontalWrapProcessor(stageWidth, PARTICLE_HORIZONTAL_MARGIN);
    emitter.addParticleProcessor(wrapProcessor);
    emitter.fastForward(plan.prewarmMs, 50);
    particleLayer = { kind, emitter, wrapProcessor, plan };
  };

  const syncParticleLayer = (nextPlan: WeatherParticlePlan): void => {
    const layer = particleLayer;
    if (!layer) return;
    const prevPlan = layer.plan;
    const prevFlowCounter = layer.emitter.flowCounter;
    layer.emitter.setConfig(buildParticleConfig(nextPlan));
    layer.emitter.flowCounter = Math.min(Math.max(0, prevFlowCounter), nextPlan.frequency);
    layer.emitter.setAlpha(nextPlan.alphaMultiplier);

    const deltaSpeedX = nextPlan.speedX - prevPlan.speedX;
    const scaleRatio = nextPlan.scale / prevPlan.scale;
    const rotationRad = nextPlan.kind === 'rain' ? Phaser.Math.DegToRad(nextPlan.rotate) : 0;
    const recomputeLife = nextPlan.speedY !== prevPlan.speedY || nextPlan.lifespan !== prevPlan.lifespan;

    layer.emitter.forEachAlive((particle) => {
      if (nextPlan.kind === 'rain') {
        particle.velocityX = nextPlan.speedX;
        particle.velocityY = nextPlan.speedY;
        particle.angle = nextPlan.rotate;
        particle.rotation = rotationRad;
        particle.scaleX = nextPlan.scale;
        particle.scaleY = nextPlan.scale;
      } else {
        particle.velocityX += deltaSpeedX;
        particle.velocityY = nextPlan.speedY;
        particle.scaleX *= scaleRatio;
        particle.scaleY = particle.scaleX;
      }
      if (recomputeLife) {
        const remainingDist = Math.max(0, stageHeight + PARTICLE_VERTICAL_MARGIN - particle.y);
        const remainingMs = (remainingDist / nextPlan.speedY) * 1000;
        particle.lifeCurrent = Math.max(16, remainingMs);
        particle.life = Math.max(particle.lifeCurrent, nextPlan.lifespan);
      }
    }, undefined);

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
