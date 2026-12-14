import type { MapWeatherPlacement, WeatherKind } from '../../src/domain/content.ts';
import type { PrecipitationKind } from '../../src/domain/weather-climate.ts';
import {
  PARTICLE_HORIZONTAL_MARGIN,
  PARTICLE_MAX_ALIVE,
  PARTICLE_MAX_PREWARM_MS,
  PARTICLE_VERTICAL_MARGIN,
  PRECIPITATION_TUNING_DEFAULTS,
  PRECIPITATION_TUNING_RANGES,
  RAIN_SPLASH_FADE_IN_END,
  RAIN_SPLASH_FRAME_COUNT,
  RAIN_SPLASH_FRAME_SIZE,
  RAIN_SPLASH_LIFESPAN_MS,
  RAIN_SPLASH_MAX_ALIVE,
  SNOW_DEPTH_TIERS,
  SNOW_FADE_IN_END,
  SNOW_FLAKE_FRAME_COUNT,
  SNOW_FLAKE_FRAME_SIZE,
  SNOW_MELT_FRAME_COUNT,
  SNOW_MELT_FRAME_SIZE,
  SNOW_MELT_LIFESPAN_MS,
  SNOW_MELT_MAX_ALIVE,
  buildPrecipitationParticlePlan,
  pickSnowDepthTier,
  type PrecipitationNumericTuningKey,
  type PrecipitationParticlePlan,
  type PrecipitationTuning,
  type PrecipitationTuningRange,
  type SnowDepthTier,
} from '../../src/domain/weather-precipitation.ts';
import { WEATHER_MAX_COUNT } from '../../src/domain/weather.ts';

export type WeatherPreviewKind = WeatherKind | PrecipitationKind;

export type ParticleWeatherKind = PrecipitationKind;
export type WeatherTuning = PrecipitationTuning;
export type WeatherNumericTuningKey = PrecipitationNumericTuningKey;
export type WeatherTuningRange = PrecipitationTuningRange;
export type WeatherParticlePlan = PrecipitationParticlePlan;

export const WEATHER_TUNING_DEFAULTS = PRECIPITATION_TUNING_DEFAULTS;
export const WEATHER_TUNING_RANGES = PRECIPITATION_TUNING_RANGES;

export {
  PARTICLE_HORIZONTAL_MARGIN,
  PARTICLE_MAX_ALIVE,
  PARTICLE_MAX_PREWARM_MS,
  PARTICLE_VERTICAL_MARGIN,
  RAIN_SPLASH_FADE_IN_END,
  RAIN_SPLASH_FRAME_COUNT,
  RAIN_SPLASH_FRAME_SIZE,
  RAIN_SPLASH_LIFESPAN_MS,
  RAIN_SPLASH_MAX_ALIVE,
  SNOW_DEPTH_TIERS,
  SNOW_FADE_IN_END,
  SNOW_FLAKE_FRAME_COUNT,
  SNOW_FLAKE_FRAME_SIZE,
  SNOW_MELT_FRAME_COUNT,
  SNOW_MELT_FRAME_SIZE,
  SNOW_MELT_LIFESPAN_MS,
  SNOW_MELT_MAX_ALIVE,
  pickSnowDepthTier,
  type SnowDepthTier,
};

export interface WeatherEffectDefinition {
  id: WeatherPreviewKind;
  label: string;
  group: 'original' | 'prototype';
  description: string;
  supportsWind: boolean;
  supportsFallSpeed: boolean;
  supportsSplash: boolean;
  supportsSnowMelt: boolean;
}

export const WEATHER_EFFECTS: readonly WeatherEffectDefinition[] = [
  {
    id: 'fog',
    label: '雾',
    group: 'original',
    description: '复用游戏内雾纹理，按固定速度横向漂移。',
    supportsWind: false,
    supportsFallSpeed: false,
    supportsSplash: false,
    supportsSnowMelt: false,
  },
  {
    id: 'cloud-shadow',
    label: '云影',
    group: 'original',
    description: '复用游戏内云影纹理，乘算压暗并横向漂移。',
    supportsWind: false,
    supportsFallSpeed: false,
    supportsSplash: false,
    supportsSnowMelt: false,
  },
  {
    id: 'sunbeam',
    label: '阳光光束',
    group: 'original',
    description: '复用游戏内阳光光束纹理，加色叠加。',
    supportsWind: false,
    supportsFallSpeed: false,
    supportsSplash: false,
    supportsSnowMelt: false,
  },
  {
    id: 'sunspot',
    label: '阳光光斑',
    group: 'original',
    description: '复用游戏内阳光光斑纹理，颜色减淡叠加。',
    supportsWind: false,
    supportsFallSpeed: false,
    supportsSplash: false,
    supportsSnowMelt: false,
  },
  {
    id: 'lantern-glow',
    label: '灯光',
    group: 'original',
    description: '复用游戏内灯光纹理，颜色减淡叠加两遍。',
    supportsWind: false,
    supportsFallSpeed: false,
    supportsSplash: false,
    supportsSnowMelt: false,
  },
  {
    id: 'shade',
    label: '阴影',
    group: 'original',
    description: '复用游戏内阴影纹理，乘算压暗环境。',
    supportsWind: false,
    supportsFallSpeed: false,
    supportsSplash: false,
    supportsSnowMelt: false,
  },
  {
    id: 'rain',
    label: '雨',
    group: 'prototype',
    description: '程序化雨丝与地面溅射，室外随机触发，可与雾并存，不与阳光光束/光斑共存。',
    supportsWind: true,
    supportsFallSpeed: true,
    supportsSplash: true,
    supportsSnowMelt: false,
  },
  {
    id: 'snow',
    label: '雪',
    group: 'prototype',
    description: '程序化像素飘雪与落地轻融，雪地室外地图常驻。',
    supportsWind: true,
    supportsFallSpeed: true,
    supportsSplash: false,
    supportsSnowMelt: true,
  },
];

const GOLDEN_RATIO_X = 0.6180339887498949;
const GOLDEN_RATIO_Y = 0.4142135623730951;

/** 每种效果给散布序列一个固定偏移，切换效果时位置不会完全重叠。 */
const PLACEMENT_SEEDS: Readonly<Record<WeatherKind, number>> = {
  fog: 0.13,
  'cloud-shadow': 0.37,
  sunbeam: 0.59,
  sunspot: 0.71,
  'lantern-glow': 0.83,
  shade: 0.97,
};

/** 强度映射到摆放数量，至少 1 个，最多 WEATHER_MAX_COUNT 个。 */
export function weatherPlacementCount(intensity: number): number {
  const clamped = clamp(intensity, 0, 100);
  return Math.min(
    WEATHER_MAX_COUNT,
    Math.max(1, Math.round(1 + (clamped / 100) * (WEATHER_MAX_COUNT - 1))),
  );
}

/**
 * 用两个黄金比例序列在画布内确定性地散布摆放点。
 * 同一组参数每次重建得到完全相同的位置，拖动其他滑杆时画面不会乱跳。
 */
export function weatherPlacements(
  kind: WeatherKind,
  intensity: number,
  width: number,
  height: number,
): MapWeatherPlacement[] {
  const safeWidth = Math.max(1, width);
  const safeHeight = Math.max(1, height);
  const seed = PLACEMENT_SEEDS[kind];
  const count = weatherPlacementCount(intensity);
  const placements: MapWeatherPlacement[] = [];
  for (let index = 0; index < count; index++) {
    const step = index + 1;
    const x = fract(step * GOLDEN_RATIO_X + seed) * safeWidth;
    const y = fract(step * GOLDEN_RATIO_Y + seed * 0.5) * safeHeight;
    placements.push({ kind, x, y });
  }
  return placements;
}

export function weatherParticlePlan(
  kind: ParticleWeatherKind,
  tuning: WeatherTuning,
  height: number,
): WeatherParticlePlan {
  return buildPrecipitationParticlePlan(kind, tuning, height);
}

function fract(value: number): number {
  return value - Math.floor(value);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
