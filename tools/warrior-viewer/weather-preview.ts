import Phaser from 'phaser';
import type { WeatherKind } from '../../src/domain/content.ts';
import {
  WEATHER_SPECS,
  advanceWeatherInstances,
  createWeatherInstances,
  type WeatherBlendStrategy,
  type WeatherInstance,
} from '../../src/domain/weather.ts';
import {
  createPrecipitationLayer,
  type PrecipitationLayerHandle,
} from '../../src/rendering/weather-precipitation.ts';
import { ensureWeatherTexture, resolveColorDodgeBlendMode } from '../../src/rendering/weather-textures.ts';
import {
  WEATHER_TUNING_DEFAULTS,
  weatherPlacementCount,
  weatherPlacements,
  type ParticleWeatherKind,
  type WeatherPreviewKind,
  type WeatherTuning,
} from './weather-model.ts';

export {
  HorizontalWrapProcessor,
  SnowSwayProcessor,
  SplashFrameProcessor,
  type SnowParticleState,
} from '../../src/rendering/weather-precipitation.ts';

const SPLASH_DEPTH = 20;
const ORIGINAL_DEPTH = 100;
const PARTICLE_DEPTH = 200;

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
  let precipitationLayer: PrecipitationLayerHandle | null = null;
  let destroyed = false;

  const destroyOriginal = (): void => {
    if (!originalLayer) return;
    for (const image of originalLayer.images) {
      if (image.scene) image.destroy();
    }
    originalLayer = null;
  };

  const destroyParticles = (): void => {
    if (!precipitationLayer) return;
    precipitationLayer.destroy();
    precipitationLayer = null;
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

  const buildParticles = (kind: ParticleWeatherKind): void => {
    destroyOriginal();
    destroyParticles();
    precipitationLayer = createPrecipitationLayer(scene, {
      kind,
      width: stageWidth,
      height: stageHeight,
      tuning,
      precipitationDepth: PARTICLE_DEPTH,
      groundDepth: SPLASH_DEPTH,
      clipToBounds: false,
      scaleWidthDensity: false,
    });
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
        if (precipitationLayer) {
          precipitationLayer.syncTuning(tuning, stageWidth, stageHeight);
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
      if (precipitationLayer && (currentKind === 'rain' || currentKind === 'snow')) {
        precipitationLayer.syncTuning(tuning, stageWidth, stageHeight);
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
