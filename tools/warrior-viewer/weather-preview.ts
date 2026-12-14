import Phaser from 'phaser';
import type { WeatherKind } from '../../src/domain/content.ts';
import {
  WEATHER_MAX_COUNT,
  WEATHER_SPECS,
  advanceWeatherInstances,
  createWeatherInstances,
  type WeatherBlendStrategy,
  type WeatherInstance,
} from '../../src/domain/weather.ts';
import { ensureWeatherTexture, resolveColorDodgeBlendMode } from '../../src/rendering/weather-textures.ts';
import {
  WEATHER_TUNING_DEFAULTS,
  weatherPlacementCount,
  weatherPlacements,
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

interface ParticleLayer {
  kind: 'rain' | 'snow';
  emitter: Phaser.GameObjects.Particles.ParticleEmitter;
}

interface ParticleSettings {
  frequency: number;
  speedX: number;
  speedY: number;
  lifespan: number;
  scale: number;
  alpha: number;
  rotate: number;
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

  const rainSettings = (): ParticleSettings => {
    const speedY = tuning.fallSpeed * 6;
    const speedX = tuning.wind * 2.4;
    return {
      frequency: Math.max(4, Math.round(900 / (8 + tuning.intensity))),
      speedX,
      speedY,
      lifespan: ((stageHeight + 64) / speedY) * 1000,
      scale: tuning.scale,
      alpha: (tuning.opacity / 100) * 0.9,
      rotate: Phaser.Math.RadToDeg(-Math.atan2(speedX, speedY)),
    };
  };

  const snowSettings = (): ParticleSettings => {
    const speedY = tuning.fallSpeed * 1.2;
    const speedX = tuning.wind * 1.2;
    return {
      frequency: Math.max(10, Math.round(1800 / (10 + tuning.intensity))),
      speedX,
      speedY,
      lifespan: ((stageHeight + 60) / speedY) * 1000,
      scale: tuning.scale,
      alpha: tuning.opacity / 100,
      rotate: 0,
    };
  };

  const buildParticles = (kind: 'rain' | 'snow'): void => {
    destroyOriginal();
    destroyParticles();
    const textureKey = kind === 'rain' ? ensureRainTexture() : ensureSnowTexture();
    const settings = kind === 'rain' ? rainSettings() : snowSettings();
    const config: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig = {
      x: { min: 0, max: stageWidth },
      y: -32,
      frequency: settings.frequency,
      speedX: kind === 'rain'
        ? settings.speedX
        : { min: settings.speedX - 28, max: settings.speedX + 28 },
      speedY: settings.speedY,
      lifespan: settings.lifespan,
      rotate: kind === 'rain' ? settings.rotate : { min: 0, max: 360 },
      scale: kind === 'rain'
        ? settings.scale
        : { min: settings.scale * 0.45, max: settings.scale * 1.35 },
      alpha: kind === 'rain'
        ? settings.alpha
        : { min: settings.alpha * 0.35, max: settings.alpha },
      blendMode: kind === 'rain' ? Phaser.BlendModes.SCREEN : Phaser.BlendModes.NORMAL,
      maxParticles: WEATHER_MAX_COUNT * 64,
    };
    const emitter = scene.add.particles(0, 0, textureKey, config);
    emitter.setDepth(PARTICLE_DEPTH);
    particleLayer = { kind, emitter };
  };

  const updateParticles = (): void => {
    const layer = particleLayer;
    if (!layer) return;
    const settings = layer.kind === 'rain' ? rainSettings() : snowSettings();
    layer.emitter.setFrequency(settings.frequency);
    if (layer.kind === 'rain') {
      layer.emitter.setParticleSpeed(settings.speedX, settings.speedY);
      layer.emitter.setParticleScale(settings.scale);
      layer.emitter.setParticleAlpha(settings.alpha);
      layer.emitter.setParticleLifespan(settings.lifespan);
      return;
    }
    // 雪的速度和大小是随机区间；setParticleSpeed/Scale 只接受固定值，拖动时先保留区间，
    // 松开滑杆由场景重建发射器后再应用新的风力、落速和大小。
    layer.emitter.setParticleAlpha({ min: settings.alpha * 0.35, max: settings.alpha });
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
        updateParticles();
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
