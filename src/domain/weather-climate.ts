import type { MapClimate } from './content.ts';

export type { MapClimate };

export type PrecipitationKind = 'rain' | 'snow';

export const DEFAULT_OUTDOOR_RAIN_CHANCE = 0.35;

export type MapClimateSource = string | { readonly id?: string; readonly climate?: MapClimate };

export interface ResolvePrecipitationOptions {
  readonly allowRandomRain?: boolean;
  readonly rainChance?: number;
  readonly random?: () => number;
  readonly forced?: PrecipitationKind | null;
}

export function resolveMapClimate(map: MapClimateSource | undefined): MapClimate {
  if (!map || typeof map === 'string') return 'sheltered';
  return map.climate ?? 'sheltered';
}

export function resolveMapPrecipitation(
  map: MapClimateSource | undefined,
  options: ResolvePrecipitationOptions = {},
): PrecipitationKind | null {
  if (options.forced !== undefined) return options.forced;
  const climate = resolveMapClimate(map);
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
