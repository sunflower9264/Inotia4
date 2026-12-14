export type MapClimate = 'snow' | 'outdoor' | 'sheltered';

export type PrecipitationKind = 'rain' | 'snow';

export const DEFAULT_OUTDOOR_RAIN_CHANCE = 0.35;

export const SNOW_MAP_IDS: ReadonlySet<string> = new Set([
  'snow-fey-village-b6acd59c',
  'clear-frost-plains-bda4aeea',
  'white-valley-1-d6c55108',
  'white-valley-2-4d816430',
  'northern-winds-forest-9e4c10fe',
  'sage-s-house-e9fc38c1',
  'snowfield-forest-81c8d4d0',
  'eternal-winter-swamps-40e6e0d1',
  'snow-fey-village-entrance-b3b45a65',
  'snowfield-1-2c795118',
  'snowfield-2-669b8e3a',
  'snowfield-4-70e9d02f',
  'snowfield-5-cd2e1c6a',
  'snowfield-crossroad-fde2eab2',
  'snowfield-east-crossroad-45fcbc15',
  'snowfield-north-crossroad-1ebeeab2',
  'snowfield-west-crossroad-c7b20634',
  'snowfield-cliffs-caf97633',
  'eternal-forest-exit-670ba6cc',
  'snowfield-hills-67c3dd3b',
  'eternal-snowy-forest-1-e60f16ff',
  'lonely-plains-2171f652',
  'snowfield-3-62da5337',
  'eternal-snowy-valley-f39c6607',
  'eternal-snowy-forest-2-b7e43e5f',
  'eternal-snowy-forest-3-d519c1d9',
  'eternal-snowy-forest-4-6952252e',
  'eternal-snowy-forest-5-295d94f6',
  'mist-village-clearings-c1defcd5',
  'abandoned-camp-6126dbdc',
  'forest-graveyard-5c61d015',
  'mist-village-1b503cf0',
  'mist-forest-1-897898be',
  'mist-forest-2-3df7a201',
  'mist-forest-3-371a9766',
  'elven-sanctuary-entrance-36976f1d',
  'mist-forest-4-5479c20f',
  'beach-146bd453',
  'phantom-forest-1-bbe4caac',
  'phantom-forest-2-19d246f5',
  'sellen-meadows-1-47c5028a',
  'lake-sellen-ad439b74',
  'sellen-meadows-2-8fee3900',
  'kiyan-s-memory-layer-4-d2d5bba8',
  'endless-snowfield-1-8ea71cda',
  'endless-snowfield-2-3f6ae6b6',
  'endless-snowfield-3-7aae3af7',
]);

export const OUTDOOR_RAIN_MAP_IDS: ReadonlySet<string> = new Set([
  'shadow-camp',
  'old-sanctuary-54cffd62',
  'northwest-side-of-arnen-castle-1b3a4e22',
  'shadow-forest-west',
  'shadow-forest-east',
  'berkel-capital',
  'training-dungeon-one',
  'training-dungeon-two',
  'kamuran-village-ea786378',
  'dwarf-village-east-30be1f8e',
  'kamuran-hills-350a0327',
  'east-kamuran-b52d2b0e',
  'kamuran-wilderness-d37060c8',
  'south-kamuran-078a9df3',
  'border-gateway-67e044a2',
  'south-pendrik-6312caf9',
  'pendrik-village-14276a64',
  'pendrik-northern-plains-e7377ecb',
  'delos-swamps-1-00698303',
  'delos-swamps-2-a4b229dc',
  'delos-highlands-fe5f9057',
  'heket-greenlands-38fa92bf',
  'divine-berkelen-knights-5824a33e',
  'steel-orc-village-57c67f8c',
  'steel-altar-a048555a',
  'shadow-swamp-7f52a3b0',
  'hwagan-canyon-2-c2fa2ee1',
  'bone-orc-district-1-e7b02a4c',
  'hwagan-canyon-4-2fa90a5c',
  'bone-orc-district-2-33ebe13c',
  'fort-of-screams-top-floor-91c86054',
  'cliff-road-e5bff2ab',
  'hwagan-canyon-3-3ce58aef',
  'steel-swamp-1-4b04cba4',
  'steel-swamp-2-2dae7d1a',
  'hwagan-canyon-1-a557cd60',
  'hanun-forest-4-3a7b18ae',
  'berkel-capital-square-3807c990',
  'empire-capital-alley-1-81ac0655',
  'empire-capital-alley-2-fedba5da',
  'empire-capital-alley-3-b7bc4d6b',
  'empire-capital-alley-4-6f3073bb',
  'empire-capital-alley-5-30743650',
  'hanun-forest-3-3a1017a4',
  'eldorn-forest-3-6672bfd8',
  'eldorn-forest-4-280f2bf7',
  'southern-deponin-2c09661f',
  'deponin-village-7e425d51',
  'blackhoods-hideout-86afa206',
  'rinoen-village-07e6707c',
  'oogle-habitat-1-f4a8baa3',
  'oogle-habitat-2-92d8a154',
  'oogle-habitat-3-85b56ac1',
  'oogle-queen-s-room-e76e8b18',
  'rinoen-forest-4e3bc80a',
  'west-rinoen-4886d4f6',
  'eldorn-forest-clearings-9c7ba488',
  'ronarck-cliffs-4f1b6c32',
  'ronarck-canyon-1-ae9578a7',
  'ronarck-canyon-2-8b7ae7cb',
  'beacon-hill-floor-1-7f80ae24',
  'beacon-hill-rooftop-bdd50817',
  'eldorn-gateway-ccbaaf87',
  'eldorn-forest-1-2ed30fcf',
  'eldorn-forest-2-88398fe9',
  'takal-woods-51810b26',
  'piolren-meadows-6-24b3a457',
  'piolren-meadows-7-4c61d9fe',
  'piolren-meadows-8-15074cb1',
  'piolren-rocky-mountain-d5173358',
  'piolren-meadows-1-b925efce',
  'piolren-meadows-2-3af4c9e5',
  'piolren-meadows-3-c38ac6b1',
  'piolren-meadows-4-391c0785',
  'piolren-meadows-5-0f858895',
  'north-rinoen-e6f9b31f',
  'eternal-forest-entrance-e878e87b',
  'eternal-forest-1-9dc5139f',
  'eternal-forest-1-2-2e9426f3',
  'eternal-forest-2-a10ecefa',
  'eternal-forest-3-2956520c',
  'drow-s-soul-district-1-0a15bce1',
  'drow-s-soul-district-2-6eb82a4a',
  'eternal-forest-6-ea15883d',
  'eternal-forest-7-1bc06bd6',
  'eternal-forest-bounds-1-ee91af66',
  'eternal-forest-4-b171b16c',
  'eternal-forest-bounds-3-422e3aba',
  'eldorn-forest-5-952a3f2b',
  'eternal-forest-bounds-2-ab6dcdea',
  'forest-of-enlightenment-b4fad832',
  'western-deponin-9159ab84',
  'lake-sellen-af6b453c',
  'eternal-forest-5-b4c4967b',
  'eternal-forest-8-94f20a7d',
  'dark-woods-1-bc45ec02',
  'dark-woods-2-02c7c690',
  'dark-woods-3-2bda69eb',
  'piolren-meadows-9-8fb6c766',
  'lonely-plateaus-1-4717fad8',
  'lonely-plateaus-2-07b3e47c',
  'lonely-plateaus-3-949e4555',
  'spiritual-forest-1-03adf4d5',
  'spiritual-forest-2-0dc60bc8',
  'spiritual-forest-3-972c267b',
  'eternal-forest-1-1-bd658e2a',
]);

export interface ResolvePrecipitationOptions {
  readonly allowRandomRain?: boolean;
  readonly rainChance?: number;
  readonly random?: () => number;
  readonly forced?: PrecipitationKind | null;
}

export function resolveMapClimate(mapId: string): MapClimate {
  if (SNOW_MAP_IDS.has(mapId)) return 'snow';
  if (OUTDOOR_RAIN_MAP_IDS.has(mapId)) return 'outdoor';
  return 'sheltered';
}

export function resolveMapPrecipitation(
  mapId: string,
  options: ResolvePrecipitationOptions = {},
): PrecipitationKind | null {
  if (options.forced !== undefined) return options.forced;
  const climate = resolveMapClimate(mapId);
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
