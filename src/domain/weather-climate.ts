import type { MapClimate } from './content.ts';


export type PrecipitationKind = 'rain' | 'snow';

export const DEFAULT_OUTDOOR_RAIN_CHANCE = 0.35;

export interface ResolvePrecipitationOptions {
  readonly allowRandomRain?: boolean;
  readonly rainChance?: number;
  readonly random?: () => number;
  readonly forced?: PrecipitationKind | null;
}

export function resolveMapPrecipitation(
  climate: MapClimate,
  options: ResolvePrecipitationOptions = {},
): PrecipitationKind | null {
  if (options.forced !== undefined) return options.forced;
  if (climate === 'snow') return 'snow';
  if (climate === 'outdoor' && (options.allowRandomRain ?? true)) {
    const chance = options.rainChance ?? DEFAULT_OUTDOOR_RAIN_CHANCE;
    if (!Number.isFinite(chance) || chance <= 0) return null;
    if (chance >= 1) return 'rain';
    const roll = (options.random ?? Math.random)();
    return Number.isFinite(roll) && roll >= 0 && roll < chance ? 'rain' : null;
  }
  return null;
}
