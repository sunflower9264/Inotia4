import Phaser from 'phaser';
import type { WorldMap } from '../domain/content.ts';
import {
  advanceWeatherInstances,
  createWeatherInstances,
  filterWeatherPlacementsForPrecipitation,
  WEATHER_SPECS,
  writeWeatherCropRect,
  type WeatherBlendStrategy,
  type WeatherCropRect,
  type WeatherInstance,
} from '../domain/weather.ts';
import {
  resolveMapPrecipitation,
  type PrecipitationKind,
} from '../domain/weather-climate.ts';
import { RUNTIME_PRECIPITATION_TUNING } from '../domain/weather-precipitation.ts';
import {
  MAP_WEATHER_DEPTH,
  MAP_WEATHER_GROUND_DEPTH,
  MAP_WEATHER_PRECIPITATION_DEPTH,
} from './depths.ts';
import {
  createPrecipitationLayer,
  type PrecipitationLayerHandle,
} from './weather-precipitation.ts';
import { ensureWeatherTexture, resolveColorDodgeBlendMode } from './weather-textures.ts';

export interface MapWeatherHandle {
  readonly active: boolean;
  readonly precipitation: PrecipitationKind | null;
  /** 仅在正常游玩状态调用；推进漂移中的雾与云影横坐标并同步裁切与位置。 */
  update(deltaMs: number): void;
  /** 切换环境天气开关，立即显示或隐藏全部天气层对象（初始关闭时延迟到首次开启再建纹理与渲染对象）。 */
  setEnabled(enabled: boolean): void;
  /** 暂停或恢复天气推进（同时冻结漂移雾/云影与降水粒子）。 */
  setPaused(paused: boolean): void;
  /** 幂等销毁本层创建的 Phaser 图像与粒子发射器，不删除跨图复用的程序化纹理。 */
  destroy(): void;
}

export interface CreateMapWeatherOptions {
  readonly enabled?: boolean;
  readonly paused?: boolean;
  readonly allowRandomRain?: boolean;
  readonly rainChance?: number;
  readonly random?: () => number;
  readonly precipitation?: PrecipitationKind | null;
}

const EMPTY_HANDLE: MapWeatherHandle = {
  active: false,
  precipitation: null,
  update() {},
  setEnabled() {},
  setPaused() {},
  destroy() {},
};

interface BoundWeatherSprite {
  readonly instance: WeatherInstance;
  readonly images: readonly Phaser.GameObjects.Image[];
  inBounds: boolean;
  cropped: boolean;
}

function blendModeForStrategy(scene: Phaser.Scene, strategy: WeatherBlendStrategy): Phaser.BlendModes | number {
  switch (strategy) {
    case 'screen': return Phaser.BlendModes.SCREEN;
    case 'multiply': return Phaser.BlendModes.MULTIPLY;
    case 'add': return Phaser.BlendModes.ADD;
    case 'color-dodge':
    case 'color-dodge-2x':
      return resolveColorDodgeBlendMode(scene);
  }
}

export function createMapWeather(
  scene: Phaser.Scene,
  map: Pick<WorldMap, 'width' | 'height' | 'weather' | 'climate'> & { readonly id?: string },
  options: CreateMapWeatherOptions = {},
): MapWeatherHandle {
  const precipitation: PrecipitationKind | null =
    map.climate !== undefined || options.precipitation !== undefined
      ? resolveMapPrecipitation(map.climate, {
          allowRandomRain: options.allowRandomRain,
          rainChance: options.rainChance,
          random: options.random,
          forced: options.precipitation,
        })
      : null;

  const placements = filterWeatherPlacementsForPrecipitation(map.weather ?? [], precipitation);
  const instances = placements.length ? createWeatherInstances(placements, map.width) : [];
  if (!instances.length && !precipitation) return EMPTY_HANDLE;

  let enabled = options.enabled ?? true;
  let paused = options.paused ?? false;
  let materialized = false;
  let destroyed = false;
  const allBindings: BoundWeatherSprite[] = [];
  const driftingBindings: BoundWeatherSprite[] = [];
  let precipitationLayer: PrecipitationLayerHandle | null = null;
  const cropScratch: WeatherCropRect = { x: 0, y: 0, width: 0, height: 0, full: false, empty: false };

  const destroyLayers = (): void => {
    for (let index = 0; index < allBindings.length; index++) {
      const images = allBindings[index]!.images;
      for (let i = 0; i < images.length; i++) {
        const image = images[i]!;
        if (image.scene) image.destroy();
      }
    }
    allBindings.length = 0;
    driftingBindings.length = 0;
    precipitationLayer?.destroy();
    precipitationLayer = null;
    materialized = false;
  };

  const syncBindingGeometry = (binding: BoundWeatherSprite): void => {
    const { instance, images } = binding;
    writeWeatherCropRect(cropScratch, instance.kind, instance.x, instance.y, map.width, map.height);
    binding.inBounds = !cropScratch.empty;
    const visible = enabled && binding.inBounds;
    for (let i = 0; i < images.length; i++) {
      const image = images[i]!;
      if (!image.scene) continue;
      if (image.x !== instance.x) image.x = instance.x;
      if (image.visible !== visible) image.setVisible(visible);
      if (cropScratch.empty) continue;
      if (typeof image.setCrop !== 'function') continue;
      if (cropScratch.full) {
        if (binding.cropped) image.setCrop();
      } else {
        image.setCrop(cropScratch.x, cropScratch.y, cropScratch.width, cropScratch.height);
      }
    }
    binding.cropped = !cropScratch.empty && !cropScratch.full;
  };

  const materialize = (): void => {
    if (materialized || destroyed) return;
    try {
      for (let index = 0; index < instances.length; index++) {
        const instance = instances[index]!;
        const spec = WEATHER_SPECS[instance.kind];
        const textureKey = ensureWeatherTexture(scene, instance.kind);
        const blendMode = blendModeForStrategy(scene, spec.blend);
        const passes = spec.blend === 'color-dodge-2x' ? 2 : 1;
        const images: Phaser.GameObjects.Image[] = [];
        for (let pass = 0; pass < passes; pass++) {
          const image = scene.add.image(instance.x, instance.y, textureKey)
            .setOrigin(spec.originX, spec.originY)
            .setDepth(MAP_WEATHER_DEPTH)
            .setBlendMode(blendMode)
            .setVisible(enabled);
          images.push(image);
        }
        const binding: BoundWeatherSprite = { instance, images, inBounds: true, cropped: false };
        allBindings.push(binding);
        if (instance.direction !== 0) driftingBindings.push(binding);
        syncBindingGeometry(binding);
      }
      if (precipitation) {
        precipitationLayer = createPrecipitationLayer(scene, {
          kind: precipitation,
          width: map.width,
          height: map.height,
          tuning: RUNTIME_PRECIPITATION_TUNING[precipitation],
          precipitationDepth: MAP_WEATHER_PRECIPITATION_DEPTH,
          groundDepth: MAP_WEATHER_GROUND_DEPTH,
          clipToBounds: true,
          scaleWidthDensity: true,
        });
        precipitationLayer.setVisible(enabled);
        precipitationLayer.setPaused(paused);
      }
      materialized = true;
    } catch (error) {
      destroyLayers();
      throw error;
    }
  };

  if (enabled) materialize();

  const destroy = (): void => {
    if (destroyed) return;
    destroyed = true;
    destroyLayers();
  };

  return {
    active: true,
    precipitation,
    update(deltaMs: number): void {
      if (destroyed || !enabled || paused || !materialized || !driftingBindings.length) return;
      if (!advanceWeatherInstances(instances, deltaMs, map.width)) return;
      for (let index = 0; index < driftingBindings.length; index++) {
        syncBindingGeometry(driftingBindings[index]!);
      }
    },
    setEnabled(nextEnabled: boolean): void {
      if (destroyed || enabled === nextEnabled) return;
      if (nextEnabled && !materialized) {
        enabled = true;
        try {
          materialize();
        } catch (error) {
          enabled = false;
          throw error;
        }
        return;
      }
      enabled = nextEnabled;
      for (let index = 0; index < allBindings.length; index++) {
        const binding = allBindings[index]!;
        const visible = enabled && binding.inBounds;
        const images = binding.images;
        for (let i = 0; i < images.length; i++) {
          const image = images[i]!;
          if (image.scene && image.visible !== visible) image.setVisible(visible);
        }
      }
      precipitationLayer?.setVisible(enabled);
    },
    setPaused(nextPaused: boolean): void {
      if (destroyed || paused === nextPaused) return;
      paused = nextPaused;
      precipitationLayer?.setPaused(paused);
    },
    destroy,
  };
}
