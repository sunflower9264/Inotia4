import {
  Canvas,
  LEAP_GATE_SPRITE,
  clampByte,
  paintRunePortalGate,
  smoothstep,
  type PaintDefinition,
  type PatchContext,
  type Rgb,
} from './canvas.ts';

function isSteppingStonePixel(r: number, g: number, b: number): boolean {
  // Extract crisp Com2uS mossy stepping stones & their dark pixel-art outlines, excluding cool snow/shadow pixels.
  const warmStone = r > b + 6 || g > b + 5;
  const darkOutline = r < 126 && g < 130 && b < 112 && Math.abs(r - g) < 22;
  return warmStone || darkOutline;
}

function copyCrispSteppingStone(
  ground: Canvas,
  donor: Canvas,
  srcX: number,
  srcY: number,
  width: number,
  height: number,
  destX: number,
  destY: number,
  flipX = false,
): void {
  const halfW = width / 2;
  const halfH = height / 2;
  ground.copyMasked(donor, srcX, srcY, width, height, destX, destY, {
    flipX,
    weight(x, y, r, g, b) {
      const dx = (x - halfW) / Math.max(1, halfW);
      const dy = (y - halfH) / Math.max(1, halfH);
      if (Math.hypot(dx, dy) > 1.05) return 0;
      return isSteppingStonePixel(r, g, b) ? 1 : 0;
    },
  });
}

function paintCurvedSnowTrail(
  context: PatchContext,
  destX: number,
  destY: number,
  width: number,
  height: number,
  options: {
    readonly fadeTop: number;
    readonly fadeBottom: number;
    readonly includeSnowbanks: boolean;
    readonly tone: (r: number, g: number, b: number) => Rgb;
  },
): void {
  const donor = context.externalGround('snowfield-4-70e9d02f');
  // Sample clean weed-free packed-snow corridor from snowfield-4 (srcX=110..158 interior, or 96..176 with snowbanks).
  const srcX = options.includeSnowbanks ? 96 : 112;
  const srcW = options.includeSnowbanks ? 80 : 48;
  const halfW = width / 2;
  for (let y = 0; y < height; y++) {
    const wy = destY + y;
    // Tile vertically within clean weed-free rows 34..92 of snowfield-4.
    const sy = 34 + (y % 58);
    const topProgress = options.fadeTop > 0 ? smoothstep(0, options.fadeTop, y) : 1;
    const botProgress = options.fadeBottom > 0 ? 1 - smoothstep(height - options.fadeBottom, height, y) : 1;
    const endFactor = topProgress * botProgress;
    // Gently narrow the trail near faded ends so it blends organically into the clearing instead of forming a box.
    const activeHalfW = halfW * (0.68 + 0.32 * endFactor);
    for (let x = 0; x < width; x++) {
      const wx = destX + x;
      const sx = srcX + Math.min(srcW - 1, Math.floor((x / width) * srcW));
      const sideDist = Math.abs(x - halfW) / Math.max(1, activeHalfW);
      const sideW = 1 - smoothstep(0.68, 1, sideDist);
      const alpha = endFactor * sideW * 0.92;
      if (alpha <= 0) continue;
      const [r, g, b] = donor.sampleRgb(sx, sy);
      context.ground.alphaOver(wx, wy, options.tone(r, g, b), alpha);
    }
  }
}

function paintSnowfieldCliffsEastPass(context: PatchContext): void {
  const snow4 = context.externalGround('snowfield-4-70e9d02f');
  const selfOrig = context.externalGround('snowfield-cliffs-caf97633');
  const wv1 = context.externalGround('white-valley-1-d6c55108');

  // Cleanly remove the small dark rock-shell right in the east pass approach using clean snowfield-cliffs snow.
  context.ground.copyMasked(selfOrig, 238, 160, 28, 26, 332, 170, {
    weight(x, y) {
      const ex = (x - 14) / 13;
      const ey = (y - 13) / 12;
      return 1 - smoothstep(0.55, 1, Math.hypot(ex, ey));
    },
  });

  // Extend snowfield-4's authentic east cliff snow road out to x=432 (starting right of snow4's stone at x=593),
  // keeping top-right blue ocean water crisp above y=138.
  context.ground.copyMasked(snow4, 592, 480, 80, 102, 352, 112, {
    weight(x, y) {
      const wx = 352 + x;
      const wy = 112 + y;
      // Preserve crisp blue ocean water in the upper-right cove outside the original cliff silhouette.
      if (wx > 406 && wy < 138) {
        const cliffCut = smoothstep(130, 140, wy);
        const rightCut = 1 - smoothstep(404, 412, wx);
        return Math.max(cliffCut, rightCut) * smoothstep(0, 14, y);
      }
      const leftW = smoothstep(0, 16, x);
      const topW = smoothstep(0, 16, y);
      const botW = 1 - smoothstep(80, 96, y);
      return leftW * topW * botW;
    },
  });

  // Smoothly tie the approach snow into the east cliff road across x=320..374, y=140..198 (stone-free snow4 patch).
  context.ground.copyMasked(snow4, 600, 510, 56, 56, 320, 140, {
    weight(x, y) {
      const ex = (x - 28) / 27;
      const ey = (y - 28) / 27;
      return (1 - smoothstep(0.45, 1, Math.hypot(ex, ey))) * 0.85;
    },
  });

  // Crisp pixel-art Com2uS mossy stepping stones (sampled from isolated snow-surrounded stones) guiding east.
  copyCrispSteppingStone(context.ground, snow4, 576, 543, 17, 17, 328, 164, false);
  copyCrispSteppingStone(context.ground, wv1, 400, 100, 18, 12, 354, 158, true);
  copyCrispSteppingStone(context.ground, wv1, 398, 112, 22, 16, 376, 166, false);
}

function paintSnowfield5SouthPass(context: PatchContext): void {
  const snow4 = context.externalGround('snowfield-4-70e9d02f');
  const wv1 = context.externalGround('white-valley-1-d6c55108');

  // Bright warm-toned packed snow pass matching snowfield-5's snow palette, flaring cleanly to y=336.
  paintCurvedSnowTrail(context, 178, 274, 76, 62, {
    fadeTop: 26,
    fadeBottom: 0,
    includeSnowbanks: true,
    tone: (r, g, b) => [
      clampByte(r * 1.07 + 12),
      clampByte(g * 1.08 + 12),
      clampByte(b * 1.05 + 6),
    ],
  });

  // Crisp staggered isolated stepping stones marking the mountain pass trailhead.
  copyCrispSteppingStone(context.ground, snow4, 576, 543, 17, 17, 206, 294, false);
  copyCrispSteppingStone(context.ground, wv1, 400, 100, 18, 12, 224, 312, true);
  copyCrispSteppingStone(context.ground, wv1, 398, 112, 22, 16, 198, 316, true);
}

function paintSnowFeyVillageNorthRoad(context: PatchContext): void {
  const snow4 = context.externalGround('snowfield-4-70e9d02f');
  const wv1 = context.externalGround('white-valley-1-d6c55108');

  // Dress the existing north snow corridor into a warm-bright snow-forest highway matching L12B.
  paintCurvedSnowTrail(context, 392, 0, 64, 102, {
    fadeTop: 0,
    fadeBottom: 32,
    includeSnowbanks: false,
    tone: (r, g, b) => [
      clampByte(r * 1.09 + 14),
      clampByte(g * 1.09 + 14),
      clampByte(b * 1.08 + 10),
    ],
  });

  // Crisp isolated Com2uS mossy stepping stones leading cleanly up the northern forest road.
  copyCrispSteppingStone(context.ground, wv1, 398, 112, 22, 16, 414, 12, true);
  copyCrispSteppingStone(context.ground, wv1, 400, 100, 18, 12, 426, 38, false);
  copyCrispSteppingStone(context.ground, snow4, 576, 543, 17, 17, 406, 58, false);
}

function paintEternalSnowyForest1SouthRoad(context: PatchContext): void {
  const snow4 = context.externalGround('snowfield-4-70e9d02f');
  const wv1 = context.externalGround('white-valley-1-d6c55108');

  // Matching warm-bright packed-snow forest road tucked cleanly between the existing white snowbanks (x=482..542).
  paintCurvedSnowTrail(context, 482, 492, 60, 68, {
    fadeTop: 28,
    fadeBottom: 0,
    includeSnowbanks: false,
    tone: (r, g, b) => [
      clampByte(r * 1.09 + 14),
      clampByte(g * 1.09 + 14),
      clampByte(b * 1.08 + 10),
    ],
  });

  // Matching crisp isolated Com2uS mossy stepping stones guiding out the south opening.
  copyCrispSteppingStone(context.ground, snow4, 576, 543, 17, 17, 504, 510, false);
  copyCrispSteppingStone(context.ground, wv1, 400, 100, 18, 12, 488, 532, true);
  copyCrispSteppingStone(context.ground, wv1, 398, 112, 22, 16, 514, 538, true);
}

function paintForestGraveyardSealGate(context: PatchContext): void {
  // Dark violet-rune ancient tomb seal arch aligned with the NE mossy graveyard cliff slope.
  paintRunePortalGate(context, {
    destX: 190,
    destY: 22,
    flipX: true,
    shadowColor: [16, 12, 24],
    shadowMaxAlpha: 0.56,
    reflectionColor: [138, 76, 210],
    reflectionMaxAlpha: 0.24,
    energyMaxAlpha: 0.78,
    energyColor: (core, swirl) => [
      clampByte(104 + core * 96 + swirl * 26),
      clampByte(42 + core * 54 + swirl * 16),
      clampByte(176 + core * 76),
    ],
    stoneScale: [0.74, 0.73, 0.80],
    runeTone: (_r, g, b) => [clampByte(b * 0.90), clampByte(g * 0.44), clampByte(b * 1.08)],
  });
}

function patchSlantedBrickNiche(
  ground: Canvas,
  orig: Canvas,
  x0: number,
  y0: number,
  width: number,
  height: number,
  shiftX: number,
  shiftY: number,
): void {
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const wx = x0 + x;
      const wy = y0 + y;
      const [r, g, b] = orig.sampleRgb(wx + shiftX, wy + shiftY);
      ground.alphaOver(wx, wy, [r, g, b], 1);
    }
  }
}

function paintFinalSealCenterDoors(context: PatchContext): void {
  const drow3 = context.externalGround('drow-fortress-3-ed91ddeb');
  const selfOrig = context.externalGround('final-seal-s-center-93cc4231');

  // Erase the upper sliver of the sealed cogwheel niche on the NW `/` wall using intact bricks shifted along (-16, +8).
  patchSlantedBrickNiche(context.ground, selfOrig, 62, 60, 22, 24, -16, 8);

  // L13B (NW diagonal wall): slanted stone tomb doorway from drow-fortress-3 replacing the sealed cogwheel slot,
  // re-toned to weathered tomb slate with swirling dark-violet seal portal mist echoing L13A.
  context.ground.copyMasked(drow3, 30, 54, 36, 68, 54, 63, {
    weight(x, y) {
      const topY = 17 - (x - 2) * 0.5;
      const botY = 66 - (x - 2) * 0.5;
      return x >= 2 && x <= 34 && y >= topY && y <= botY ? 1 : 0;
    },
    tone(r, g, b, x, y): Rgb {
      const innerLeft = x >= 6 && x <= 29;
      const topInner = 22 - (x - 2) * 0.5;
      const botInner = 62 - (x - 2) * 0.5;
      const thresholdTop = botInner - 8;
      if (innerLeft && y >= topInner && y <= botInner) {
        const nx = (x - 17.5) / 11;
        const ny = (y - (topInner + botInner) * 0.48) / 18;
        const d = Math.hypot(nx, ny);
        const core = Math.max(0, 1 - d);
        const swirl = 0.5 + 0.5 * Math.sin(Math.atan2(ny, nx) * 3 - d * 6 + x * 0.14);
        const bottomFade = 1 - smoothstep(thresholdTop, botInner, y);
        const portalAlpha = Math.min(0.88, (0.48 + core * 0.42 + swirl * 0.10) * bottomFade);
        const baseR = y > thresholdTop ? r * 0.72 : r * 0.18;
        const baseG = y > thresholdTop ? g * 0.70 : g * 0.14;
        const baseB = y > thresholdTop ? b * 0.84 : b * 0.26;
        return [
          clampByte(baseR + (108 + core * 102 + swirl * 26) * portalAlpha),
          clampByte(baseG + (40 + core * 54 + swirl * 16) * portalAlpha),
          clampByte(baseB + (178 + core * 76) * portalAlpha),
        ];
      }
      // Re-tone warm timber frame to cool carved tomb-slate with faint violet rune inlays along the lintel.
      const lum = r * 0.34 + g * 0.46 + b * 0.20;
      const isWarmFrame = r > b + 14 && lum > 32;
      if (isWarmFrame) {
        const isRuneAccent = y >= topInner - 4 && y <= topInner + 1 && (x % 6 === 2 || x % 6 === 3);
        if (isRuneAccent) {
          return [clampByte(lum * 1.24 + 28), clampByte(lum * 0.62 + 10), clampByte(lum * 1.62 + 44)];
        }
        return [clampByte(lum * 0.86), clampByte(lum * 0.84), clampByte(lum * 0.98)];
      }
      return [clampByte(r * 0.88), clampByte(g * 0.86), clampByte(b * 0.96)];
    },
  });

  // Soft dark-violet seal floor reflection spilling from L13B onto the slate threshold.
  for (let wy = 108; wy <= 138; wy++) {
    for (let wx = 52; wx <= 94; wx++) {
      const d = Math.hypot((wx - 73) / 21, (wy - 122) / 13);
      if (d >= 1) continue;
      const strength = (1 - smoothstep(0.1, 1, d)) * 0.24;
      context.ground.blend(wx, wy, [136, 68, 212], strength);
    }
  }

  // L14A (NE diagonal wall): radiant emerald-cyan glowing seal stone portal arch leading to the Boss Room.
  paintRunePortalGate(context, {
    destX: 278,
    destY: 44,
    flipX: true,
    shadowColor: [6, 12, 14],
    shadowMaxAlpha: 0.58,
    reflectionColor: [68, 214, 198],
    reflectionMaxAlpha: 0.26,
    energyMaxAlpha: 0.80,
    energyColor: (core, swirl) => [
      clampByte(36 + core * 96 + swirl * 28),
      clampByte(168 + core * 82 + swirl * 14),
      clampByte(178 + core * 72),
    ],
    stoneScale: [0.66, 0.72, 0.76],
    runeTone: (_r, g, b) => [clampByte(g * 0.48), clampByte(Math.max(g, b) * 1.12), clampByte(b * 1.06)],
  });
}

function paintFinalSealedBossRoomDoors(context: PatchContext): void {
  const selfOrig = context.externalGround('final-sealed-boss-room-0a1ba3bd');

  // Cleanly replace the tiny brown log-stump directly under L14B's left pillar foot with clean dark flagstones.
  context.ground.copyMasked(selfOrig, 52, 148, 28, 26, 12, 122, {
    weight(x, y) {
      const ex = (x - 14) / 13;
      const ey = (y - 13) / 12;
      return 1 - smoothstep(0.6, 1, Math.hypot(ex, ey));
    },
  });

  // L14B (NW diagonal wall): mirror pair of L14A's radiant emerald-cyan glowing seal stone portal.
  paintRunePortalGate(context, {
    destX: 18,
    destY: 44,
    flipX: false,
    shadowColor: [6, 12, 14],
    shadowMaxAlpha: 0.58,
    reflectionColor: [68, 214, 198],
    reflectionMaxAlpha: 0.26,
    energyMaxAlpha: 0.80,
    energyColor: (core, swirl) => [
      clampByte(36 + core * 96 + swirl * 28),
      clampByte(168 + core * 82 + swirl * 14),
      clampByte(178 + core * 72),
    ],
    stoneScale: [0.66, 0.72, 0.76],
    runeTone: (_r, g, b) => [clampByte(g * 0.48), clampByte(Math.max(g, b) * 1.12), clampByte(b * 1.06)],
  });

  // Erase the sealed cogwheel niche behind L15A's upper-right curve using intact NE `\` wall bricks shifted (-16, -8).
  patchSlantedBrickNiche(context.ground, selfOrig, 412, 46, 22, 34, -16, -8);

  // L15A (NE diagonal wall, opposite side): ancient frosted-silver marble elven sanctuary stone portal.
  paintRunePortalGate(context, {
    destX: 370,
    destY: 48,
    flipX: true,
    shadowColor: [10, 14, 22],
    shadowMaxAlpha: 0.56,
    reflectionColor: [132, 210, 244],
    reflectionMaxAlpha: 0.26,
    energyMaxAlpha: 0.80,
    energyColor: (core, swirl) => [
      clampByte(114 + core * 112 + swirl * 22),
      clampByte(186 + core * 64 + swirl * 12),
      clampByte(228 + core * 27),
    ],
    stoneScale: [0.76, 0.82, 0.92],
    runeTone: (r, g, b) => [clampByte(r * 0.80 + 68), clampByte(g * 1.06 + 24), clampByte(b * 1.12 + 22)],
  });
}

function paintElvenSanctuaryNorthGate(context: PatchContext): void {
  const wv1 = context.externalGround('white-valley-1-d6c55108');
  const selfGround = context.externalGround('elven-sanctuary-entrance-36976f1d');

  // Symmetric recessed ancient stone temple archway directly between the twin columns (x=195..237, y=40..84)
  // built by mirroring white-valley-1's crisp grey voussoir arch cleanly around cx=216.
  const archW = 42;
  const archH = 44;
  const destX = 195;
  const destY = 40;
  const halfW = archW / 2;
  for (let y = 0; y < archH; y++) {
    const wy = destY + y;
    const sy = 57 + Math.min(37, y);
    for (let x = 0; x < archW; x++) {
      const wx = destX + x;
      const distFromCenter = Math.abs(x - halfW);
      const sx = Math.round(432 - distFromCenter * 0.92);
      const [sr, sg, sb] = wv1.sampleRgb(sx, sy);

      const archDy = y < 22 ? (22 - y) / 21 : 0;
      const archR = Math.hypot(distFromCenter / 20, archDy);
      if (archR >= 1) continue;
      const edgeW = 1 - smoothstep(0.88, 1, archR);
      const botW = 1 - smoothstep(archH - 4, archH, y);
      const alpha = edgeW * botW;
      if (alpha <= 0) continue;

      const isInterior = Math.hypot(distFromCenter / 13.5, y < 24 ? (24 - y) / 16 : 0) < 1 && y >= 8 && y <= 40;
      let color: Rgb;
      if (isInterior) {
        const nx = (x - halfW) / 13.5;
        const ny = (y - 24) / 16;
        const d = Math.hypot(nx, ny);
        const core = Math.max(0, 1 - d);
        const swirl = 0.5 + 0.5 * Math.sin(Math.atan2(ny, nx) * 3 - d * 5 + x * 0.15);
        const glow = (0.42 + core * 0.44 + swirl * 0.08) * (1 - smoothstep(34, 41, y));
        color = [
          clampByte(sr * 0.28 + (102 + core * 116 + swirl * 20) * glow),
          clampByte(sg * 0.34 + (178 + core * 68 + swirl * 12) * glow),
          clampByte(sb * 0.46 + (224 + core * 31) * glow),
        ];
      } else {
        // High-contrast cool frosted ancient elven stone preserving dark mortar grooves between arch blocks.
        const lum = sr * 0.30 + sg * 0.50 + sb * 0.20;
        const contrast = lum < 80 ? lum * 0.88 : lum * 1.04 + 8;
        color = [
          clampByte(contrast * 0.94),
          clampByte(contrast * 0.98),
          clampByte(contrast * 1.07),
        ];
      }
      context.ground.alphaOver(wx, wy, color, alpha);
    }
  }

  // Crisp 40px-wide ancient stone temple steps (matching the arch jambs at x=196..236) sampled from this map's
  // own south staircase, starting seamlessly at the arch threshold y=80 and descending cleanly to y=116.
  context.ground.copyMasked(selfGround, 196, 432, 40, 36, 196, 80, {
    weight(x, y) {
      if (y === 0) return 0.72;
      if (y >= 35) return 0.85;
      if (x === 0 || x === 39) return 0.82;
      return 1;
    },
    tone(r, g, b, x, y): Rgb {
      const sideBevel = x <= 1 || x >= 38 ? 0.82 : 1;
      const bottomShadow = y >= 34 ? 0.80 : 1;
      const scale = sideBevel * bottomShadow;
      return [
        clampByte(r * 0.94 * scale),
        clampByte(g * 0.96 * scale),
        clampByte(b * 1.02 * scale),
      ];
    },
  });

  // Subtle ambient contact shadow under the lowest stone step and crisp side footings.
  for (let wx = 196; wx < 236; wx++) {
    context.ground.blend(wx, 116, [44, 52, 62], 0.34);
    context.ground.blend(wx, 117, [44, 52, 62], 0.16);
  }
  for (let wy = 82; wy < 116; wy++) {
    context.ground.blend(195, wy, [52, 60, 72], 0.24);
    context.ground.blend(236, wy, [52, 60, 72], 0.24);
  }

  // Soft pale ice-blue sanctuary reflection spilling onto the upper temple steps.
  for (let wy = 78; wy <= 100; wy++) {
    for (let wx = 198; wx <= 234; wx++) {
      const d = Math.hypot((wx - 216) / 18, (wy - 84) / 11);
      if (d >= 1) continue;
      context.ground.blend(wx, wy, [148, 224, 248], (1 - smoothstep(0.1, 1, d)) * 0.26);
    }
  }
}

export const ACT6_8_PAINTS: Readonly<Record<string, PaintDefinition>> = {
  'snowfield-cliffs-caf97633': {
    externalMaps: ['snowfield-4-70e9d02f', 'snowfield-cliffs-caf97633', 'white-valley-1-d6c55108'],
    paint: paintSnowfieldCliffsEastPass,
  },
  'snowfield-5-cd2e1c6a': {
    externalMaps: ['snowfield-4-70e9d02f', 'white-valley-1-d6c55108'],
    paint: paintSnowfield5SouthPass,
  },
  'snow-fey-village-b6acd59c': {
    externalMaps: ['snowfield-4-70e9d02f', 'white-valley-1-d6c55108'],
    paint: paintSnowFeyVillageNorthRoad,
  },
  'eternal-snowy-forest-1-e60f16ff': {
    externalMaps: ['snowfield-4-70e9d02f', 'white-valley-1-d6c55108'],
    paint: paintEternalSnowyForest1SouthRoad,
  },
  'forest-graveyard-5c61d015': {
    externalSprites: [LEAP_GATE_SPRITE],
    paint: paintForestGraveyardSealGate,
  },
  'final-seal-s-center-93cc4231': {
    externalMaps: ['drow-fortress-3-ed91ddeb', 'final-seal-s-center-93cc4231'],
    externalSprites: [LEAP_GATE_SPRITE],
    paint: paintFinalSealCenterDoors,
  },
  'final-sealed-boss-room-0a1ba3bd': {
    externalMaps: ['final-sealed-boss-room-0a1ba3bd'],
    externalSprites: [LEAP_GATE_SPRITE],
    paint: paintFinalSealedBossRoomDoors,
  },
  'elven-sanctuary-entrance-36976f1d': {
    externalMaps: ['white-valley-1-d6c55108', 'elven-sanctuary-entrance-36976f1d'],
    paint: paintElvenSanctuaryNorthGate,
  },
};
