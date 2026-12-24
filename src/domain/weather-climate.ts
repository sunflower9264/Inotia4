import type { MapClimate } from './content.ts';

export type { MapClimate } from './content.ts';

export type PrecipitationKind = 'rain' | 'snow';

export const DEFAULT_OUTDOOR_RAIN_CHANCE = 0.35;

export interface ResolvePrecipitationOptions {
  readonly allowRandomRain?: boolean;
  readonly rainChance?: number;
  readonly random?: () => number;
  readonly forced?: PrecipitationKind | null;
}

export function resolveMapClimate(climate: MapClimate | undefined): MapClimate {
  return climate ?? 'sheltered';
}

export function resolveMapPrecipitation(
  climate: MapClimate | undefined,
  options: ResolvePrecipitationOptions = {},
): PrecipitationKind | null {
  if (options.forced !== undefined) return options.forced;
  const kind = resolveMapClimate(climate);
  if (kind === 'snow') return 'snow';
  if (kind === 'outdoor' && (options.allowRandomRain ?? true)) {
    const chance = options.rainChance ?? DEFAULT_OUTDOOR_RAIN_CHANCE;
    if (!Number.isFinite(chance) || chance <= 0) return null;
    if (chance >= 1) return 'rain';
    const roll = (options.random ?? Math.random)();
    return Number.isFinite(roll) && roll >= 0 && roll < chance ? 'rain' : null;
  }
  return null;
}
