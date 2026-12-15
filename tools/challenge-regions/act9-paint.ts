import {
  LEAP_GATE_SPRITE,
  clampByte,
  paintRunePortalGate,
  smoothstep,
  type Canvas,
  type PaintDefinition,
  type PatchContext,
  type Rgb,
} from './canvas.ts';

const PHANTOM_TREE_SPRITE = 'assets/props/scenery-5d0eebdb.png';

function celestialRiftColor(core: number, swirl: number): Rgb {
  return [
    clampByte(56 + core * 135 + swirl * 34),
    clampByte(174 + core * 76 + swirl * 16),
    clampByte(218 + core * 37),
  ];
}

function celestialRuneTone(r: number, g: number, b: number): Rgb {
  return [clampByte(r * 0.92 + 24), clampByte(g * 1.12 + 12), clampByte(b * 1.14 + 16)];
}

/** Deterministic pixel dither in [0, 1) for crisp retro pixel-art ground transitions. */
function pixelDither(x: number, y: number): number {
  const bayer = [
    [0, 8, 2, 10],
    [12, 4, 14, 6],
    [3, 11, 1, 9],
    [15, 7, 13, 5],
  ];
  return (bayer[((y % 4) + 4) % 4]![((x % 4) + 4) % 4]! + 0.5) / 16;
}

/**
 * Tile the authentic seamless 16x16 ivory cobblestone fill from phantom-forest-1 (x=528..543, y=512..527)
 * across an arbitrary organic-masked path region with zero seams.
 */
function paintTiledCobblestone(
  dest: Canvas,
  pf1Ground: Canvas,
  destX: number,
  destY: number,
  width: number,
  height: number,
  mask: (x: number, y: number) => number,
  tone?: (r: number, g: number, b: number, x: number, y: number) => Rgb,
): void {
  for (let y = 0; y < height; y++) {
    const ty = destY + y;
    if (ty < 0 || ty >= dest.height) continue;
    const sy = 512 + (((ty % 16) + 16) % 16);
    for (let x = 0; x < width; x++) {
      const tx = destX + x;
      if (tx < 0 || tx >= dest.width) continue;
      const w = mask(x, y);
      if (w <= 0) continue;
      const sx = 528 + (((tx % 16) + 16) % 16);
      const si = (sy * pf1Ground.width + sx) * 4;
      const r = pf1Ground.data[si]!;
      const g = pf1Ground.data[si + 1]!;
      const b = pf1Ground.data[si + 2]!;
      const color: Rgb = tone ? tone(r, g, b, x, y) : [r, g, b];
      dest.alphaOver(tx, ty, color, Math.min(1, w));
    }
  }
}

/**
 * Copy a crisp coastal stone/pebble cluster from beach-146bd453 by keying out pale beach sand.
 */
function stampBeachPebble(
  dest: Canvas,
  beachGround: Canvas,
  srcX: number,
  srcY: number,
  width: number,
  height: number,
  destX: number,
  destY: number,
  options: { flipX?: boolean; tone?: (r: number, g: number, b: number) => Rgb } = {},
): void {
  dest.copyMasked(beachGround, srcX, srcY, width, height, destX, destY, {
    flipX: options.flipX,
    tone: options.tone ? (r, g, b) => options.tone!(r, g, b) : undefined,
    weight(x, y, r, g, b) {
      const dist = Math.hypot((x - width / 2) / (width * 0.5), (y - height / 2) / (height * 0.5));
      if (dist > 1) return 0;
      const lum = r * 0.3 + g * 0.59 + b * 0.11;
      const warmTint = r + g - b * 2;
      // Keep the dark outline and warm olive-tan stone body; reject pale grey-white beach sand
      if (lum < 192 || warmTint > 24) return 1;
      return 0;
    },
  });
}

function paintRoadOfRenewalPortal(context: PatchContext): void {
  paintRunePortalGate(context, {
    destX: 696,
    destY: 142,
    flipX: true,
    shadowColor: [8, 6, 14],
    shadowMaxAlpha: 0.58,
    reflectionColor: [78, 214, 246],
    reflectionMaxAlpha: 0.25,
    energyMaxAlpha: 0.8,
    energyColor: celestialRiftColor,
    stoneScale: [0.64, 0.6, 0.72],
    runeTone: celestialRuneTone,
  });
}

function paintHuntersCabinPortal(context: PatchContext): void {
  paintRunePortalGate(context, {
    destX: 142,
    destY: 92,
    flipX: false,
    shadowColor: [14, 10, 8],
    shadowMaxAlpha: 0.46,
    reflectionColor: [84, 216, 244],
    reflectionMaxAlpha: 0.22,
    energyMaxAlpha: 0.78,
    energyColor: celestialRiftColor,
    stoneScale: [0.8, 0.76, 0.7],
    runeTone: celestialRuneTone,
  });
}

function paintRoadOfTruthPath(context: PatchContext): void {
  const pf1Ground = context.externalGround('phantom-forest-1-bbe4caac');
  const phantomTree = context.externalSprite(PHANTOM_TREE_SPRITE);

  // 1. Crisp organic pixel-stepped forest meadow spilling in through the open east corridor mouth
  context.ground.copyMasked(pf1Ground, 224, 96, 68, 92, 732, 122, {
    tone(r, g, b, x) {
      const shade = 0.62 + 0.32 * smoothstep(4, 52, x);
      return [clampByte(r * shade * 0.96), clampByte(g * shade), clampByte(b * shade * 1.04)];
    },
    weight(x, y) {
      const wobble = Math.sin(y * 0.24) * 5 + Math.cos(y * 0.53) * 2.5;
      const edgeX = 14 + wobble + Math.pow(Math.abs(y - 46) / 44, 2) * 22;
      const t = smoothstep(edgeX - 4, edgeX + 10, x);
      const vMask = 1 - smoothstep(34, 45, Math.abs(y - 46));
      const p = t * vMask;
      return p > pixelDither(732 + x, 122 + y) * 0.85 ? Math.min(1, p * 1.25) : 0;
    },
  });

  // 2. Crisp seamless ivory cobblestones along the central east path (zero blur halo)
  paintTiledCobblestone(
    context.ground,
    pf1Ground,
    740,
    136,
    60,
    64,
    (x, y) => {
      const wobble = Math.sin(y * 0.28) * 4;
      const edgeX = 10 + wobble + Math.pow(Math.abs(y - 32) / 30, 2) * 16;
      const t = smoothstep(edgeX - 3, edgeX + 7, x);
      const vMask = 1 - smoothstep(20, 30, Math.abs(y - 32));
      const p = t * vMask;
      return p > pixelDither(740 + x, 136 + y) * 0.7 ? 1 : 0;
    },
    (r, g, b, x) => {
      const shade = 0.68 + 0.28 * smoothstep(0, 44, x);
      return [clampByte(r * shade * 0.97), clampByte(g * shade), clampByte(b * shade * 1.03)];
    },
  );

  // 3. Ground shadows under two complete organic Phantom Forest trees framing the east mouth
  for (let y = 122; y < 146; y++) {
    for (let x = 748; x < 800; x++) {
      const d = Math.hypot((x - 778) / 28, (y - 134) / 11);
      if (d < 1) context.ground.blend(x, y, [12, 14, 22], (1 - smoothstep(0.15, 1, d)) * 0.52);
    }
  }
  for (let y = 212; y < 252; y++) {
    for (let x = 752; x < 800; x++) {
      const d = Math.hypot((x - 786) / 32, (y - 234) / 18);
      if (d < 1) context.ground.blend(x, y, [12, 14, 22], (1 - smoothstep(0.15, 1, d)) * 0.45);
    }
  }

  // 4. Full-silhouette silver-white Phantom Forest trees (zero straight tile cuts!)
  const treeTone = (r: number, g: number, b: number): Rgb => [
    clampByte(r * 0.78),
    clampByte(g * 0.8),
    clampByte(b * 0.87),
  ];
  // North-east tree: roots grounded cleanly on the corridor floor (y=118..141), upper crown in canopy
  context.ground.copyMasked(phantomTree, 0, 0, phantomTree.width, phantomTree.height, 742, 42, {
    useAlpha: true,
    tone: treeTone,
  });
  context.canopy.copyMasked(phantomTree, 0, 0, phantomTree.width, 76, 742, 42, {
    useAlpha: true,
    tone: treeTone,
  });
  // South-east tree: organic crown rising along the lower-east shoulder (clipped cleanly above y=256 dark wall)
  const southTreeH = 70;
  context.ground.copyMasked(phantomTree, 0, 0, phantomTree.width, southTreeH, 748, 186, {
    flipX: true,
    useAlpha: true,
    tone: treeTone,
  });
  context.canopy.copyMasked(phantomTree, 0, 0, phantomTree.width, southTreeH, 748, 186, {
    flipX: true,
    useAlpha: true,
    tone: treeTone,
  });
}

function paintPhantomForest1SouthPath(context: PatchContext): void {
  const pf1Ground = context.externalGround('phantom-forest-1-bbe4caac');
  const pf2Ground = context.externalGround('phantom-forest-2-19d246f5');

  // 1. Open the bottom white ridge lip cleanly with pure same-biome pale meadow turf
  context.ground.copyMasked(pf2Ground, 472, 624, 82, 48, 480, 592, {
    weight(x, y) {
      const wobble = Math.sin(y * 0.25) * 3;
      const hDist = Math.abs(x - 41 + wobble) / 39;
      const topRamp = smoothstep(2, 16, y);
      return (1 - smoothstep(0.68, 1, hDist)) * topRamp;
    },
  });

  // 2. Single seamless organic cobblestone trail extending south from the diamond plaza to y=640
  paintTiledCobblestone(context.ground, pf1Ground, 486, 550, 70, 90, (x, y) => {
    const center = 35 + Math.sin(y * 0.085) * 3;
    const halfW = 24 + Math.cos(y * 0.19) * 2.5 + Math.sin(y * 0.43) * 1.5;
    const hDist = Math.abs(x - center) / halfW;
    const topRamp = smoothstep(0, 12, y);
    const p = (1 - smoothstep(0.72, 1.02, hDist)) * topRamp;
    if (p >= 0.85) return 1;
    return p > pixelDither(486 + x, 550 + y) * 0.85 ? p : 0;
  });
}

function paintPhantomForest2NorthPath(context: PatchContext): void {
  const beachGround = context.externalGround('beach-146bd453');
  const pf1Ground = context.externalGround('phantom-forest-1-bbe4caac');

  // 1. Rippled white coastal beach sand drifting south through the north mouth (avoiding left cliff rim x<=182)
  context.ground.copyMasked(beachGround, 276, 36, 58, 72, 184, 0, {
    tone(r, g, b) {
      return [clampByte(r * 0.99), clampByte(g * 1.0), clampByte(b * 0.98)];
    },
    weight(x, y) {
      const wobble = Math.sin(y * 0.22) * 3;
      const hDist = Math.abs(x - 27 + wobble) / 27;
      const botFade = 1 - smoothstep(28, 70, y);
      return (1 - smoothstep(0.58, 1, hDist)) * botFade;
    },
  });

  // 2. Crisp organic cobblestone trail steps guiding north onto the beach
  paintTiledCobblestone(
    context.ground,
    pf1Ground,
    188,
    0,
    46,
    56,
    (x, y) => {
      const center = 22 + Math.sin(y * 0.14) * 2;
      const halfW = 16 + Math.cos(y * 0.3) * 2;
      const hDist = Math.abs(x - center) / halfW;
      const botFade = 1 - smoothstep(24, 54, y);
      const p = (1 - smoothstep(0.65, 1, hDist)) * botFade;
      return p > pixelDither(188 + x, y) * 0.78 ? Math.min(1, p * 1.15) : 0;
    },
    (r, g, b) => [clampByte(r * 1.02), clampByte(g * 1.01), clampByte(b * 0.98)],
  );

  // 3. Crisp coastal pebble accent along the right edge of the sandy mouth
  stampBeachPebble(context.ground, beachGround, 254, 94, 20, 18, 224, 24);
}

function paintBeachDoors(context: PatchContext): void {
  const pf2Ground = context.externalGround('phantom-forest-2-19d246f5');
  const pf1Ground = context.externalGround('phantom-forest-1-bbe4caac');
  const phantomTree = context.externalSprite(PHANTOM_TREE_SPRITE);
  const sm1Ground = context.externalGround('sellen-meadows-1-47c5028a');
  const beachOrig = context.externalGround('beach-146bd453');

  // === Door 1: L18B South Forest-Coast Trail (beach -> phantom-forest-2) ===
  // 1. Pale mint forest meadow entering from y=320 (keeping original pebble at 306..324, 272..288 untouched)
  context.ground.copyMasked(pf2Ground, 472, 624, 78, 48, 290, 272, {
    weight(x, y) {
      const wx = 290 + x;
      const wy = 272 + y;
      // Preserve the crisp roadside beach pebble at (304..324, 272..288)
      if (wx >= 302 && wx <= 326 && wy <= 289) return 0;
      const wobble = Math.sin(y * 0.25) * 3;
      const hDist = Math.abs(x - 39 + wobble) / 38;
      const topRamp = smoothstep(2, 22, y);
      return (1 - smoothstep(0.62, 1, hDist)) * topRamp * 0.94;
    },
  });

  // 2. Seamless organic cobblestone trail covering lower pebble (326,296) cleanly at 100% opacity
  paintTiledCobblestone(
    context.ground,
    pf1Ground,
    298,
    274,
    60,
    46,
    (x, y) => {
      const wx = 298 + x;
      const wy = 274 + y;
      if (wx >= 302 && wx <= 325 && wy <= 289) return 0;
      const center = 30 + Math.sin(y * 0.14) * 2.5;
      const halfW = 22 + Math.cos(y * 0.31) * 2;
      const hDist = Math.abs(x - center) / halfW;
      const topRamp = smoothstep(0, 14, y);
      const p = (1 - smoothstep(0.66, 1, hDist)) * topRamp;
      if (p >= 0.8) return 1;
      return p > pixelDither(wx, wy) * 0.8 ? 1 : 0;
    },
    (r, g, b) => [clampByte(r * 1.02), clampByte(g * 1.01), clampByte(b * 0.97)],
  );

  // 3. Complete conical silver-white Phantom Forest treetops rising organically from the south edge (zero cut seams!)
  const paintSouthTreeCrown = (destX: number, destY: number, flipX: boolean): void => {
    const visibleH = 320 - destY;
    const cx = destX + Math.round(phantomTree.width / 2);
    for (let y = destY + 14; y < 320; y++) {
      for (let x = cx - 26; x <= cx + 26; x++) {
        const d = Math.hypot((x - cx) / 26, (y - 318) / 18);
        if (d < 1) context.ground.blend(x, y, [44, 56, 54], (1 - smoothstep(0.2, 1, d)) * 0.32);
      }
    }
    context.ground.copyMasked(phantomTree, 0, 0, phantomTree.width, visibleH, destX, destY, {
      flipX,
      useAlpha: true,
    });
    context.canopy.copyMasked(phantomTree, 0, 0, phantomTree.width, visibleH, destX, destY, {
      flipX,
      useAlpha: true,
    });
  };
  paintSouthTreeCrown(258, 286, false);
  paintSouthTreeCrown(336, 284, true);

  // === Door 2: L19A East Coastal-Meadow Trail (beach -> sellen-meadows-1) ===
  // 1. Coastal sage meadow grass shoulders bridging cleanly between the two existing east dunes
  context.ground.copyMasked(beachOrig, 426, 134, 54, 40, 426, 62, {
    weight(x, y) {
      const eastRamp = smoothstep(0, 26, x);
      const vDist = Math.abs(y - 16) / 16;
      return eastRamp * (1 - smoothstep(0.45, 1, vDist)) * 0.72;
    },
  });
  context.ground.copyMasked(sm1Ground, 384, 320, 68, 66, 412, 70, {
    weight(x, y) {
      const wobble = Math.sin(y * 0.24) * 3;
      const eastRamp = smoothstep(4 + wobble, 34 + wobble, x);
      const vDist = Math.abs(y - 33) / 33;
      return eastRamp * (1 - smoothstep(0.62, 1, vDist)) * 0.92;
    },
  });

  // 2. Crisp organic cobblestone footpath running east between the grassy dunes
  paintTiledCobblestone(
    context.ground,
    pf1Ground,
    416,
    78,
    64,
    52,
    (x, y) => {
      const center = 26 + Math.sin(x * 0.13) * 2.5;
      const halfH = 17 + Math.cos(x * 0.28) * 2;
      const vDist = Math.abs(y - center) / halfH;
      const eastRamp = smoothstep(2, 22, x);
      const p = eastRamp * (1 - smoothstep(0.66, 1, vDist));
      if (p >= 0.78) return 1;
      return p > pixelDither(416 + x, 78 + y) * 0.8 ? 1 : 0;
    },
    (r, g, b) => [clampByte(r * 0.99), clampByte(g * 1.0), clampByte(b * 0.96)],
  );

  // 3. Crisp coastal pebbles framing the east meadow trailhead
  stampBeachPebble(context.ground, beachOrig, 254, 94, 20, 18, 434, 72);
  stampBeachPebble(context.ground, beachOrig, 350, 158, 22, 22, 436, 120, { flipX: true });
}

function paintSellenMeadows1WestPath(context: PatchContext): void {
  const beachGround = context.externalGround('beach-146bd453');
  const pf1Ground = context.externalGround('phantom-forest-1-bbe4caac');
  const sm1Orig = context.externalGround('sellen-meadows-1-47c5028a');

  // 0. Cleanly erase the small dead twig at (44..66, 542..562) using adjacent same-map meadow grass
  context.ground.copyMasked(sm1Orig, 104, 560, 30, 24, 42, 540, {
    weight(x, y) {
      const ex = (x - 15) / 14;
      const ey = (y - 12) / 11;
      return 1 - smoothstep(0.55, 1, Math.hypot(ex, ey));
    },
  });

  // 1. Open the 16px west ridge rim and blend rippled coastal beach sand eastward,
  //    strictly following the natural diagonal bottom contour of the mossy north cliff (no flat clip!)
  context.ground.copyMasked(beachGround, 276, 36, 80, 52, 0, 536, {
    weight(x, y) {
      const wy = 536 + y;
      // Diagonal cliff bottom runs from (16, 554) up-right to (80, 522); only open x<16 at y>=542
      const cliffFloorY = x < 16 ? 542 : 554 - (x - 16) * 0.48;
      if (wy < cliffFloorY) return 0;
      const topRamp = smoothstep(cliffFloorY, cliffFloorY + 6, wy);
      const rightFade = 1 - smoothstep(38, 79, x);
      const botFade = 1 - smoothstep(38, 51, y);
      return topRamp * rightFade * botFade;
    },
  });

  // 2. Full-opacity organic cobblestone trail across the west mouth
  paintTiledCobblestone(
    context.ground,
    pf1Ground,
    0,
    540,
    72,
    44,
    (x, y) => {
      const wy = 540 + y;
      const cliffFloorY = x < 16 ? 544 : 556 - (x - 16) * 0.48;
      if (wy < cliffFloorY) return 0;
      const center = 22 + Math.sin(x * 0.12) * 2;
      const halfH = 15 + Math.cos(x * 0.27) * 1.8;
      const vDist = Math.abs(y - center) / halfH;
      const rightFade = 1 - smoothstep(42, 70, x);
      const p = rightFade * (1 - smoothstep(0.64, 1, vDist));
      if (p >= 0.78) return 1;
      return p > pixelDither(x, wy) * 0.8 ? 1 : 0;
    },
    (r, g, b) => [clampByte(r * 1.01), clampByte(g * 1.01), clampByte(b * 0.98)],
  );
}

function paintLakeSellenSouthPath(context: PatchContext): void {
  const sm2Ground = context.externalGround('sellen-meadows-2-8fee3900');
  const pf1Ground = context.externalGround('phantom-forest-1-bbe4caac');
  const beachGround = context.externalGround('beach-146bd453');

  // 1. Cool-toned sunlit lakeside trail turf strictly east of the preserved mossy stone (334..354, 524..552)
  context.ground.copyMasked(sm2Ground, 496, 16, 72, 68, 344, 492, {
    tone(r, g, b) {
      // Cool slightly to match Lake Sellen's icy-white & sage-olive palette
      return [clampByte(r * 0.95), clampByte(g * 0.98), clampByte(b * 1.01)];
    },
    weight(x, y) {
      const wx = 344 + x;
      const wy = 492 + y;
      if (wx <= 355 && wy >= 522 && wy <= 553) return 0;
      const wobble = Math.sin(y * 0.22) * 3;
      const hDist = Math.abs(x - 34 + wobble) / 34;
      const topRamp = smoothstep(2, 24, y);
      return (1 - smoothstep(0.58, 1, hDist)) * topRamp * 0.86;
    },
  });

  // 2. Seamless cool-toned lakeside cobblestone path leading cleanly south to y=560
  paintTiledCobblestone(
    context.ground,
    pf1Ground,
    350,
    498,
    58,
    62,
    (x, y) => {
      const wx = 350 + x;
      const wy = 498 + y;
      if (wx <= 355 && wy >= 522 && wy <= 553) return 0;
      const center = 28 + Math.sin(y * 0.11) * 2.5;
      const halfW = 21 + Math.cos(y * 0.25) * 2;
      const hDist = Math.abs(x - center) / halfW;
      const topRamp = smoothstep(0, 16, y);
      const p = (1 - smoothstep(0.68, 1, hDist)) * topRamp;
      if (p >= 0.8) return 1;
      return p > pixelDither(wx, wy) * 0.8 ? 1 : 0;
    },
    (r, g, b) => [clampByte(r * 0.95), clampByte(g * 0.98), clampByte(b * 1.01)],
  );

  // 3. Matching cool-toned mossy lakeside pebble on the east shoulder to balance the original west stone
  stampBeachPebble(context.ground, beachGround, 254, 94, 20, 18, 405, 532, {
    flipX: true,
    tone: (r, g, b) => [clampByte(r * 0.94), clampByte(g * 0.98), clampByte(b * 1.0)],
  });
}

export const ACT9_PAINTS: Readonly<Record<string, PaintDefinition>> = {
  'road-of-renewal-01db105a': {
    externalSprites: [LEAP_GATE_SPRITE],
    paint: paintRoadOfRenewalPortal,
  },
  'hunter-s-cabin-2b338220': {
    externalSprites: [LEAP_GATE_SPRITE],
    paint: paintHuntersCabinPortal,
  },
  'road-of-truth-4458f0db': {
    externalMaps: ['phantom-forest-1-bbe4caac'],
    externalSprites: [PHANTOM_TREE_SPRITE],
    paint: paintRoadOfTruthPath,
  },
  'phantom-forest-1-bbe4caac': {
    externalMaps: ['phantom-forest-1-bbe4caac', 'phantom-forest-2-19d246f5'],
    paint: paintPhantomForest1SouthPath,
  },
  'phantom-forest-2-19d246f5': {
    externalMaps: ['beach-146bd453', 'phantom-forest-1-bbe4caac'],
    paint: paintPhantomForest2NorthPath,
  },
  'beach-146bd453': {
    externalMaps: [
      'beach-146bd453',
      'phantom-forest-2-19d246f5',
      'phantom-forest-1-bbe4caac',
      'sellen-meadows-1-47c5028a',
    ],
    externalSprites: [PHANTOM_TREE_SPRITE],
    paint: paintBeachDoors,
  },
  'sellen-meadows-1-47c5028a': {
    externalMaps: ['sellen-meadows-1-47c5028a', 'beach-146bd453', 'phantom-forest-1-bbe4caac'],
    paint: paintSellenMeadows1WestPath,
  },
  'lake-sellen-ad439b74': {
    externalMaps: ['sellen-meadows-2-8fee3900', 'phantom-forest-1-bbe4caac', 'beach-146bd453'],
    paint: paintLakeSellenSouthPath,
  },
};
