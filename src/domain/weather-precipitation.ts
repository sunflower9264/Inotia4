import { WEATHER_MAX_COUNT } from './weather.ts';
import type { PrecipitationKind } from './weather-climate.ts';

export const PARTICLE_VERTICAL_MARGIN = 32;
export const PARTICLE_HORIZONTAL_MARGIN = 24;
export const PARTICLE_MAX_ALIVE = WEATHER_MAX_COUNT * 64;
export const PARTICLE_MAX_PREWARM_MS = 12_000;
export const RAIN_SPLASH_FRAME_SIZE = 16;
export const RAIN_SPLASH_FRAME_COUNT = 4;
export const RAIN_SPLASH_LIFESPAN_MS = 220;
export const RAIN_SPLASH_MAX_ALIVE = 160;
export const RAIN_SPLASH_FADE_IN_END = 0.18;
export const SNOW_FLAKE_FRAME_SIZE = 8;
export const SNOW_FLAKE_FRAME_COUNT = 4;
export const SNOW_MELT_FRAME_SIZE = 12;
export const SNOW_MELT_FRAME_COUNT = 4;
export const SNOW_MELT_LIFESPAN_MS = 420;
export const SNOW_MELT_MAX_ALIVE = 120;
export const SNOW_FADE_IN_END = 0.14;
export const PRECIPITATION_REFERENCE_WIDTH = 640;

export interface SnowDepthTier {
  readonly id: 'far' | 'mid-small' | 'mid-cross' | 'near';
  readonly frameIndex: number;
  readonly weight: number;
  readonly speedFactor: number;
  readonly scaleFactor: number;
  readonly alpha: number;
  readonly swayAmp: number;
  readonly swayFreq: number;
  readonly meltsOnGround: boolean;
}

export const SNOW_DEPTH_TIERS: readonly SnowDepthTier[] = [
  { id: 'far', frameIndex: 0, weight: 0.35, speedFactor: 0.62, scaleFactor: 0.78, alpha: 0.72, swayAmp: 14, swayFreq: 1.4, meltsOnGround: false },
  { id: 'mid-small', frameIndex: 1, weight: 0.25, speedFactor: 0.9, scaleFactor: 0.95, alpha: 0.88, swayAmp: 22, swayFreq: 1.8, meltsOnGround: true },
  { id: 'mid-cross', frameIndex: 2, weight: 0.22, speedFactor: 1.02, scaleFactor: 1.05, alpha: 0.92, swayAmp: 26, swayFreq: 2.0, meltsOnGround: true },
  { id: 'near', frameIndex: 3, weight: 0.18, speedFactor: 1.28, scaleFactor: 1.25, alpha: 0.98, swayAmp: 34, swayFreq: 2.3, meltsOnGround: true },
];

export function pickSnowDepthTier(unitRandom: number): SnowDepthTier {
  if (unitRandom <= 0 || Number.isNaN(unitRandom)) return SNOW_DEPTH_TIERS[0]!;
  let cursor = 0;
  for (const tier of SNOW_DEPTH_TIERS) {
    cursor = Math.round((cursor + tier.weight) * 1e9) / 1e9;
    if (unitRandom < cursor) return tier;
  }
  return SNOW_DEPTH_TIERS[SNOW_DEPTH_TIERS.length - 1]!;
}

export interface PrecipitationTuning {
  intensity: number;
  scale: number;
  opacity: number;
  wind: number;
  fallSpeed: number;
  rainSplash: boolean;
  snowMelt: boolean;
}

export type PrecipitationNumericTuningKey = 'intensity' | 'scale' | 'opacity' | 'wind' | 'fallSpeed';

export interface PrecipitationTuningRange {
  min: number;
  max: number;
  step: number;
}

export const PRECIPITATION_TUNING_DEFAULTS: PrecipitationTuning = {
  intensity: 55,
  scale: 1,
  opacity: 100,
  wind: 20,
  fallSpeed: 100,
  rainSplash: true,
  snowMelt: true,
};

export const PRECIPITATION_TUNING_RANGES: Readonly<Record<PrecipitationNumericTuningKey, PrecipitationTuningRange>> = {
  intensity: { min: 1, max: 100, step: 1 },
  scale: { min: 0.5, max: 2, step: 0.05 },
  opacity: { min: 0, max: 100, step: 1 },
  wind: { min: -100, max: 100, step: 1 },
  fallSpeed: { min: 40, max: 160, step: 1 },
};

export const RUNTIME_PRECIPITATION_TUNING: Readonly<Record<PrecipitationKind, PrecipitationTuning>> = {
  rain: { intensity: 55, scale: 0.6, opacity: 80, wind: 20, fallSpeed: 100, rainSplash: true, snowMelt: false },
  snow: { intensity: 55, scale: 1, opacity: 100, wind: 18, fallSpeed: 96, rainSplash: false, snowMelt: true },
};

export interface PrecipitationParticlePlan {
  readonly kind: PrecipitationKind;
  readonly frequency: number;
  readonly speedX: number;
  readonly speedXVariance: number;
  readonly speedY: number;
  readonly lifespan: number;
  readonly prewarmMs: number;
  readonly scale: number;
  readonly scaleMin: number;
  readonly scaleMax: number;
  readonly rotate: number;
  readonly alphaMultiplier: number;
  readonly particleAlphaMin: number;
  readonly particleAlphaMax: number;
  readonly maxAliveParticles: number;
  readonly spawnYMin: number;
  readonly spawnYMax: number;
  readonly fallDistance: number;
  readonly rainSplash: boolean;
  readonly splashLifespan: number;
  readonly splashScaleMin: number;
  readonly splashScaleMax: number;
  readonly splashMaxAlive: number;
  readonly snowMelt: boolean;
  readonly meltLifespan: number;
  readonly meltScaleMin: number;
  readonly meltScaleMax: number;
  readonly meltMaxAlive: number;
}

export function buildPrecipitationParticlePlan(
  kind: PrecipitationKind,
  tuning: PrecipitationTuning,
  height: number,
  width?: number,
): PrecipitationParticlePlan {
  const safeHeight = Math.max(1, height);
  const intensity = clamp(tuning.intensity, PRECIPITATION_TUNING_RANGES.intensity.min, PRECIPITATION_TUNING_RANGES.intensity.max);
  const scale = clamp(tuning.scale, PRECIPITATION_TUNING_RANGES.scale.min, PRECIPITATION_TUNING_RANGES.scale.max);
  const opacity = clamp(tuning.opacity, PRECIPITATION_TUNING_RANGES.opacity.min, PRECIPITATION_TUNING_RANGES.opacity.max);
  const wind = clamp(tuning.wind, PRECIPITATION_TUNING_RANGES.wind.min, PRECIPITATION_TUNING_RANGES.wind.max);
  const fallSpeed = clamp(tuning.fallSpeed, PRECIPITATION_TUNING_RANGES.fallSpeed.min, PRECIPITATION_TUNING_RANGES.fallSpeed.max);
  const alphaMultiplier = opacity / 100;
  const widthFactor = width !== undefined && Number.isFinite(width)
    ? clamp(PRECIPITATION_REFERENCE_WIDTH / Math.max(1, width), 0.65, 1.6)
    : undefined;

  if (kind === 'rain') {
    const speedY = fallSpeed * 6;
    const speedX = wind * 2.4;
    const baseFreq = Math.max(4, Math.round(900 / (8 + intensity)));
    const rawRotate = (-Math.atan2(speedX, speedY) * 180) / Math.PI;
    const rotate = rawRotate === 0 ? 0 : rawRotate;
    if (tuning.rainSplash) {
      const fallDistance = Math.min(Math.max(180, Math.round(safeHeight * 0.6)), 360);
      const lifespan = (fallDistance / speedY) * 1000;
      const unscaledFreq = baseFreq * (fallDistance / (safeHeight + fallDistance));
      const frequency = Math.max(2, Math.round(widthFactor === undefined ? unscaledFreq : unscaledFreq * widthFactor));
      return {
        kind,
        frequency,
        speedX,
        speedXVariance: 0,
        speedY,
        lifespan,
        prewarmMs: Math.min(lifespan, PARTICLE_MAX_PREWARM_MS),
        scale,
        scaleMin: scale,
        scaleMax: scale,
        rotate,
        alphaMultiplier,
        particleAlphaMin: 0.9,
        particleAlphaMax: 0.9,
        maxAliveParticles: PARTICLE_MAX_ALIVE,
        spawnYMin: -fallDistance,
        spawnYMax: safeHeight,
        fallDistance,
        rainSplash: true,
        splashLifespan: RAIN_SPLASH_LIFESPAN_MS,
        splashScaleMin: clamp(scale * 0.8, 0.5, 2.2),
        splashScaleMax: clamp(scale * 1.15, 0.65, 2.6),
        splashMaxAlive: RAIN_SPLASH_MAX_ALIVE,
        snowMelt: false,
        meltLifespan: 0,
        meltScaleMin: 0,
        meltScaleMax: 0,
        meltMaxAlive: 0,
      };
    }
    const fallDistance = safeHeight + PARTICLE_VERTICAL_MARGIN * 2;
    const lifespan = (fallDistance / speedY) * 1000;
    const frequency = widthFactor === undefined ? baseFreq : Math.max(4, Math.round(baseFreq * widthFactor));
    return {
      kind,
      frequency,
      speedX,
      speedXVariance: 0,
      speedY,
      lifespan,
      prewarmMs: Math.min(lifespan, PARTICLE_MAX_PREWARM_MS),
      scale,
      scaleMin: scale,
      scaleMax: scale,
      rotate,
      alphaMultiplier,
      particleAlphaMin: 0.9,
      particleAlphaMax: 0.9,
      maxAliveParticles: PARTICLE_MAX_ALIVE,
      spawnYMin: -PARTICLE_VERTICAL_MARGIN,
      spawnYMax: -PARTICLE_VERTICAL_MARGIN,
      fallDistance,
      rainSplash: false,
      splashLifespan: 0,
      splashScaleMin: 0,
      splashScaleMax: 0,
      splashMaxAlive: 0,
      snowMelt: false,
      meltLifespan: 0,
      meltScaleMin: 0,
      meltScaleMax: 0,
      meltMaxAlive: 0,
    };
  }

  const speedY = fallSpeed * 1.2;
  const speedX = wind * 1.2;
  const baseFreq = Math.max(10, Math.round(1800 / (10 + intensity)));
  if (tuning.snowMelt) {
    const fallDistance = Math.min(Math.max(200, Math.round(safeHeight * 0.65)), 380);
    const lifespan = (fallDistance / speedY) * 1000;
    const unscaledFreq = baseFreq * (fallDistance / (safeHeight + fallDistance));
    const frequency = Math.max(4, Math.round(widthFactor === undefined ? unscaledFreq : unscaledFreq * widthFactor));
    return {
      kind,
      frequency,
      speedX,
      speedXVariance: 10,
      speedY,
      lifespan,
      prewarmMs: Math.min(lifespan / 0.62, PARTICLE_MAX_PREWARM_MS),
      scale,
      scaleMin: scale * 0.78,
      scaleMax: scale * 1.25,
      rotate: 0,
      alphaMultiplier,
      particleAlphaMin: 0.72,
      particleAlphaMax: 0.98,
      maxAliveParticles: PARTICLE_MAX_ALIVE,
      spawnYMin: -fallDistance,
      spawnYMax: safeHeight,
      fallDistance,
      rainSplash: false,
      splashLifespan: 0,
      splashScaleMin: 0,
      splashScaleMax: 0,
      splashMaxAlive: 0,
      snowMelt: true,
      meltLifespan: SNOW_MELT_LIFESPAN_MS,
      meltScaleMin: clamp(scale * 0.85, 0.55, 2.2),
      meltScaleMax: clamp(scale * 1.2, 0.7, 2.6),
      meltMaxAlive: SNOW_MELT_MAX_ALIVE,
    };
  }

  const fallDistance = safeHeight + PARTICLE_VERTICAL_MARGIN * 2;
  const lifespan = (fallDistance / speedY) * 1000;
  const frequency = widthFactor === undefined ? baseFreq : Math.max(10, Math.round(baseFreq * widthFactor));
  return {
    kind,
    frequency,
    speedX,
    speedXVariance: 10,
    speedY,
    lifespan,
    prewarmMs: Math.min(lifespan, PARTICLE_MAX_PREWARM_MS),
    scale,
    scaleMin: scale * 0.78,
    scaleMax: scale * 1.25,
    rotate: 0,
    alphaMultiplier,
    particleAlphaMin: 0.72,
    particleAlphaMax: 0.98,
    maxAliveParticles: PARTICLE_MAX_ALIVE,
    spawnYMin: -PARTICLE_VERTICAL_MARGIN,
    spawnYMax: -PARTICLE_VERTICAL_MARGIN,
    fallDistance,
    rainSplash: false,
    splashLifespan: 0,
    splashScaleMin: 0,
    splashScaleMax: 0,
    splashMaxAlive: 0,
    snowMelt: false,
    meltLifespan: 0,
    meltScaleMin: 0,
    meltScaleMax: 0,
    meltMaxAlive: 0,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
