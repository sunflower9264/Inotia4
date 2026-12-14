import type { MapWeatherPlacement, WeatherKind } from '../../src/domain/content.ts';
import { WEATHER_MAX_COUNT } from '../../src/domain/weather.ts';

/** 天气工作台可预览的效果：原版六种加上雨、雪两个原型。 */
export type WeatherPreviewKind = WeatherKind | 'rain' | 'snow';

export interface WeatherEffectDefinition {
  id: WeatherPreviewKind;
  label: string;
  group: 'original' | 'prototype';
  description: string;
  supportsWind: boolean;
  supportsFallSpeed: boolean;
}

export const WEATHER_EFFECTS: readonly WeatherEffectDefinition[] = [
  {
    id: 'fog',
    label: '雾',
    group: 'original',
    description: '复用游戏内雾纹理，按固定速度横向漂移。',
    supportsWind: false,
    supportsFallSpeed: false,
  },
  {
    id: 'cloud-shadow',
    label: '云影',
    group: 'original',
    description: '复用游戏内云影纹理，乘算压暗并横向漂移。',
    supportsWind: false,
    supportsFallSpeed: false,
  },
  {
    id: 'sunbeam',
    label: '阳光光束',
    group: 'original',
    description: '复用游戏内阳光光束纹理，加色叠加。',
    supportsWind: false,
    supportsFallSpeed: false,
  },
  {
    id: 'sunspot',
    label: '阳光光斑',
    group: 'original',
    description: '复用游戏内阳光光斑纹理，颜色减淡叠加。',
    supportsWind: false,
    supportsFallSpeed: false,
  },
  {
    id: 'lantern-glow',
    label: '灯光',
    group: 'original',
    description: '复用游戏内灯光纹理，颜色减淡叠加两遍。',
    supportsWind: false,
    supportsFallSpeed: false,
  },
  {
    id: 'shade',
    label: '阴影',
    group: 'original',
    description: '复用游戏内阴影纹理，乘算压暗环境。',
    supportsWind: false,
    supportsFallSpeed: false,
  },
  {
    id: 'rain',
    label: '雨',
    group: 'prototype',
    description: '程序化雨丝粒子，尚未接入游戏。',
    supportsWind: true,
    supportsFallSpeed: true,
  },
  {
    id: 'snow',
    label: '雪',
    group: 'prototype',
    description: '程序化雪花粒子，尚未接入游戏。',
    supportsWind: true,
    supportsFallSpeed: true,
  },
];

export interface WeatherTuning {
  intensity: number;
  scale: number;
  opacity: number;
  wind: number;
  fallSpeed: number;
}

export interface WeatherTuningRange {
  min: number;
  max: number;
  step: number;
}

export const WEATHER_TUNING_DEFAULTS: WeatherTuning = {
  intensity: 55,
  scale: 1,
  opacity: 100,
  wind: 20,
  fallSpeed: 100,
};

export const WEATHER_TUNING_RANGES: Readonly<Record<keyof WeatherTuning, WeatherTuningRange>> = {
  intensity: { min: 0, max: 100, step: 1 },
  scale: { min: 0.5, max: 2, step: 0.05 },
  opacity: { min: 0, max: 100, step: 1 },
  wind: { min: -100, max: 100, step: 1 },
  fallSpeed: { min: 40, max: 160, step: 1 },
};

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

function fract(value: number): number {
  return value - Math.floor(value);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
