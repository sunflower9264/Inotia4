import {
  clampByte,
  smoothstep,
  type PaintDefinition,
  type PatchContext,
  type Rgb,
} from './canvas.ts';

function paintLeapGateDistrictEastPass(context: PatchContext): void {
  const donor = context.externalGround('kamuran-wilderness-d37060c8');
  const selfGround = context.externalGround('leap-gate-district-1da2f793');

  // 1. Cut cleanly through the east sandstone mesa wall (x=334..384, y=188..242) using kamuran-wilderness's
  // sunlit east desert sand pass + diagonal southern sandstone cliff rim (x=584..640, y=280..336)
  context.ground.copyMasked(donor, 584, 280, 56, 56, 328, 186, {
    weight(x, y) {
      // Smoothly merge on left (sand-to-sand) and top (behind cactus base), full crisp open pass to x=383
      const leftFade = smoothstep(0, 18, x);
      const topFade = smoothstep(2, 14, y);
      const botFade = 1 - smoothstep(46, 56, y);
      return leftFade * topFade * botFade;
    },
  });

  // 2. Blend leap-gate-district's own bright sunlit desert sand across the pass throat (x=330..384, y=194..228)
  // so sand wave texture & color match 100% natively right off the east border
  context.ground.copyMasked(selfGround, 224, 194, 54, 34, 330, 194, {
    weight(x, y) {
      const leftFade = smoothstep(0, 16, x);
      const topFade = smoothstep(0, 8, y);
      // Follow the natural diagonal sandstone rim on the bottom-right corner
      const botEdge = 32 - Math.max(0, x - 20) * 0.22;
      const botFade = 1 - smoothstep(botEdge - 8, botEdge, y);
      return leftFade * topFade * botFade * 0.72;
    },
  });

  // 3. Subtle warm cliff-edge cast shadow along the north cut lip (behind cactus, x=346..384, y=188..198)
  for (let y = 188; y <= 198; y++) {
    for (let x = 346; x < 384; x++) {
      const topStrength = 1 - smoothstep(189, 198, y);
      const leftStrength = smoothstep(346, 356, x);
      context.ground.blend(x, y, [78, 60, 42], topStrength * leftStrength * 0.36);
    }
  }
}

function paintKamuranHillsDoors(context: PatchContext): void {
  const hillsSelf = context.externalGround('kamuran-hills-350a0327');
  const capital = context.externalGround('berkel-capital');

  // L05B (WEST, x=0..64, y=156..216): weathered sandstone-cobble mountain escape trail leading off the west road
  // Built cleanly from kamuran-hills' own cobbles (x=96..138, y=20..52) warm-tinted to desert sand-ochre
  const desertCobbleTone = (r: number, g: number, b: number): Rgb => [
    clampByte(r * 1.06 + 8),
    clampByte(g * 1.01 + 4),
    clampByte(b * 0.84 - 4),
  ];
  context.ground.copyMasked(hillsSelf, 96, 20, 42, 32, 0, 168, {
    tone: desertCobbleTone,
    weight(x, y) {
      const rightFade = 1 - smoothstep(24, 42, x);
      const vFade = 1 - smoothstep(10, 16, Math.abs(y - 16));
      return rightFade * vFade * 0.88;
    },
  });
  context.ground.copyMasked(hillsSelf, 98, 22, 38, 28, 22, 174, {
    flipX: true,
    tone: desertCobbleTone,
    weight(x, y) {
      const ex = (x - 18) / 19;
      const ey = (y - 14) / 14;
      return (1 - smoothstep(0.35, 1, Math.hypot(ex, ey))) * 0.72;
    },
  });
  // Worn sandy trail borders slightly darkened along upper/lower wheel-rut edges leading out west
  for (let y = 160; y <= 212; y++) {
    for (let x = 0; x < 54; x++) {
      const rightFade = 1 - smoothstep(22, 54, x);
      const distCenter = Math.abs(y - 184);
      if (distCenter < 12 || distCenter > 26) continue;
      const rim = Math.sin(((distCenter - 12) / 14) * Math.PI);
      context.ground.blend(x, y, [118, 98, 66], rightFade * rim * 0.24);
    }
  }

  // L06A (SOUTH, x=112..176, y=252..304): ancient sanctuary stone-and-cobble trail on the SAME lower valley floor!
  // Keeps L05B (west) <-> L06A (south) 100% on the flat lower sand valley with zero cliffs crossed.
  context.ground.copyMasked(hillsSelf, 94, 18, 44, 34, 122, 270, {
    tone(r, g, b) {
      return [clampByte(r * 1.02 + 2), clampByte(g * 0.99 + 1), clampByte(b * 0.88 - 2)];
    },
    weight(x, y) {
      const ex = (x - 22) / 22;
      const ey = (y - 20) / 22;
      return 1 - smoothstep(0.58, 1, Math.hypot(ex, ey));
    },
  });
  context.ground.copyMasked(hillsSelf, 96, 20, 42, 32, 124, 250, {
    flipX: true,
    tone(r, g, b) {
      return [clampByte(r * 1.02 + 2), clampByte(g * 0.99 + 1), clampByte(b * 0.88 - 2)];
    },
    weight(x, y) {
      const ex = (x - 21) / 21;
      const ey = (y - 18) / 18;
      return (1 - smoothstep(0.42, 1, Math.hypot(ex, ey))) * 0.82;
    },
  });
  // Embed sun-bleached ancient stone sanctuary flagstones (pure stone area of berkel-capital x=264..324, y=296..340)
  context.ground.copyMasked(capital, 264, 296, 60, 44, 114, 260, {
    tone(r, g, b) {
      return [clampByte(r * 1.36 + 22), clampByte(g * 1.3 + 18), clampByte(b * 1.05 + 6)];
    },
    weight(x, y) {
      const hFade = 1 - smoothstep(18, 30, Math.abs(x - 30));
      const topFade = smoothstep(0, 20, y);
      const wear = 0.6 + 0.4 * Math.cos(x * 0.17 + y * 0.14);
      return hFade * topFade * Math.min(1, wear) * 0.72;
    },
  });
  // Subtle sandy roadside edges flanking the south sanctuary path down to y=303
  for (let y = 258; y < 304; y++) {
    const topFade = smoothstep(258, 280, y);
    for (let x = 104; x <= 184; x++) {
      const distCenter = Math.abs(x - 144);
      if (distCenter < 22 || distCenter > 36) continue;
      const rim = Math.sin(((distCenter - 22) / 14) * Math.PI);
      context.ground.blend(x, y, [118, 98, 66], topFade * rim * 0.22);
    }
  }
}

function paintSecretSanctumNorthCorridor(context: PatchContext): void {
  const donor = context.externalGround('secret-sanctum-2-4e041f9e');
  // Exact +16px vertical wall alignment between secret-sanctum-2 (wall y=32..128) and secret-sanctum-1 (wall y=48..144).
  // Copy ONLY the exact 64px-wide corridor opening (donor x=336..399 -> dest x=256..319) with razor-sharp pixel edges
  // so secret-sanctum-1's lit flat plaster & wainscoting walls on both sides remain 100% crisp and untouched!
  context.ground.copyMasked(donor, 336, 0, 64, 16, 256, 0);
  context.ground.copyMasked(donor, 336, 0, 64, 136, 256, 16, {
    weight(_x, y) {
      return 1 - smoothstep(126, 136, y);
    },
  });
  // Add a crisp 1px dark architectural corner edge along the left/right doorway jambs (y=48..140)
  for (let y = 48; y <= 140; y++) {
    context.ground.blend(255, y, [18, 12, 12], 0.72);
    context.ground.blend(256, y, [16, 14, 16], 0.48);
    context.ground.blend(320, y, [18, 12, 12], 0.72);
  }
}

function paintCliffRoadBorderPass(context: PatchContext): void {
  const capital = context.externalGround('berkel-capital');
  const selfGround = context.externalGround('cliff-road-e5bff2ab');

  // Tile pure seamless imperial diagonal stone pavers (berkel-capital x=264..324, y=292..340, zero curbs/walls)
  // down cliff-road's canonical north border mountain pass (x=82..140, y=0..60), preserving bright native stepping stones!
  for (const [destY, srcY, height] of [
    [0, 292, 42],
    [34, 296, 28],
  ] as const) {
    context.ground.copyMasked(capital, 264, srcY, 58, height, 83, destY, {
      tone(r, g, b) {
        return [
          clampByte(r * 1.18 + 16),
          clampByte(g * 1.17 + 18),
          clampByte(b * 0.88 + 6),
        ];
      },
      weight(x, y) {
        const wx = 83 + x;
        const wy = destY + y;
        // Preserve original bright mossy stepping stones so they stay crisp above the road
        const [or, og, ob] = selfGround.sampleRgb(wx, wy);
        if (or > 142 && og > 145 && ob > 112) return 0;
        const ex = (x - 29) / 29;
        const sideFade = 1 - smoothstep(0.62, 1, Math.abs(ex));
        const topBlend = destY === 0 ? 1 : smoothstep(0, 10, y);
        const botFade = 1 - smoothstep(40, 62, wy);
        const mossBreak = 0.76 + 0.24 * Math.sin(wx * 0.21) * Math.cos(wy * 0.19);
        return sideFade * topBlend * botFade * Math.min(1, mossBreak);
      },
    });
  }
}

function paintBorderGatewayArchway(context: PatchContext): void {
  const capital = context.externalGround('berkel-capital');
  const selfGround = context.externalGround('border-gateway-67e044a2');

  // 1. Lay pure seamless diagonal imperial stone pavers (berkel-capital x=264..332, y=292..340, ZERO posts/curbs!)
  // inside and leading out of the stone gatehouse archway (x=350..416, y=104..174)
  for (const [destY, srcY, height] of [
    [104, 292, 46],
    [142, 296, 34],
  ] as const) {
    context.ground.copyMasked(capital, 264, srcY, 68, height, 348, destY, {
      tone(r, g, b, x, y) {
        const wx = 348 + x;
        const wy = destY + y;
        // Smooth warm shadow inside arch transitioning to sunlit ochre-stone outside the arch mouth
        const diag = ((wx - 348) * 0.42 + (wy - 104)) / 88;
        const lit = 0.46 + 0.6 * smoothstep(0.12, 0.92, diag);
        return [
          clampByte((r * 1.18 + 10) * lit),
          clampByte((g * 1.05 + 6) * lit),
          clampByte((b * 0.84) * lit),
        ];
      },
      weight(x, y) {
        const wx = 348 + x;
        const wy = destY + y;
        const backWallY = 128 - (wx - 352) * 0.55;
        if (wx < 350 || wx > 417) return 0;
        if (wy < Math.max(106, backWallY)) return 0;
        const innerFade = smoothstep(Math.max(106, backWallY), Math.max(106, backWallY) + 8, wy);
        const leftFade = smoothstep(350, 357, wx);
        const rightFade = 1 - smoothstep(413, 417, wx);
        const frontLine = 152 + (wx - 352) * 0.44;
        const frontFade = 1 - smoothstep(frontLine - 10, frontLine + 14, wy);
        const seamFade = destY === 104 ? 1 - smoothstep(38, 46, y) : smoothstep(0, 8, y);
        return innerFade * leftFade * rightFade * frontFade * seamFade * 0.92;
      },
    });
  }

  // 2. Lift upper stone arch voussoirs & iron portcullis spikes into canopy.webp so characters walk under the arch
  context.canopy.copyMasked(selfGround, 342, 62, 84, 68, 342, 62, {
    weight(x, y, r, g, b) {
      const wx = 342 + x;
      const wy = 62 + y;
      const nx = (wx - 384) / 39;
      const ny = (wy - 122) / 56;
      const dist = Math.hypot(nx, ny);
      const inArchRing = dist >= 0.64 && dist <= 1.06 && wy <= 122;
      const inPortcullis =
        wx >= 358 &&
        wx <= 410 &&
        wy >= 74 &&
        wy <= 116 &&
        (wy <= 94 || (r < 72 && g < 54 && b < 42));
      return inArchRing || inPortcullis ? 1 : 0;
    },
  });
}

function paintSmugglersSouthSecretExit(context: PatchContext): void {
  const donorGround = context.externalGround('smugglers-secret-entrance-1-e71dddea');
  const exileGround = context.externalGround('land-of-exile-1-8e5e8e5e');

  // Keep smugglers-secret-entrance-2's own razor-sharp left (x<=285) and right (x>=337) cave walls completely intact!
  // 1. Lay mossy cave cobblestones from sister map's south exit strictly inside the open passage & floor mouth
  context.ground.copyMasked(donorGround, 756, 268, 56, 52, 284, 668, {
    weight(x, y) {
      const wx = 284 + x;
      const wy = 668 + y;
      // Stay cleanly inside the rock tunnel below y=684; spread softly across open cave floor above y=684
      const leftLim = wy >= 684 ? 286 : 284;
      const rightLim = wy >= 684 ? 337 : 340;
      const hFade = smoothstep(leftLim, leftLim + 6, wx) * (1 - smoothstep(rightLim - 6, rightLim, wx));
      const topFade = smoothstep(0, 12, y);
      return hFade * topFade;
    },
  });

  // 2. Transition the very southern threshold (y=690..720) into dark Land-of-Exile stone dungeon bricks
  context.ground.copyMasked(exileGround, 144, 144, 52, 30, 286, 690, {
    tone(r, g, b) {
      return [clampByte(r * 0.74), clampByte(g * 0.74), clampByte(b * 0.7)];
    },
    weight(x, y) {
      const hFade = smoothstep(0, 6, x) * (1 - smoothstep(46, 52, x));
      const topFade = smoothstep(0, 12, y);
      return hFade * topFade * 0.88;
    },
  });
}

function paintLandOfExileSouthWestCorridor(context: PatchContext): void {
  const caveDonor = context.externalGround('smugglers-secret-entrance-1-e71dddea');

  // Original ground.webp underneath the bottom canopy at (80..143, 444..463) already contains clean dungeon bricks!
  // Blend subtle weathered cave-earth & dark cobble dusting from smugglers-secret-entrance-1 at the southern mouth
  // so the corridor clearly transitions toward the smuggler tunnel beyond.
  context.ground.copyMasked(caveDonor, 756, 286, 64, 30, 80, 434, {
    tone(r, g, b) {
      return [clampByte(r * 0.9), clampByte(g * 0.92), clampByte(b * 0.96)];
    },
    weight(x, y) {
      const hFade = smoothstep(0, 8, x) * (1 - smoothstep(56, 64, x));
      const vFade = smoothstep(0, 18, y);
      return hFade * vFade * 0.42;
    },
  });

  // Add crisp 1px dark-olive stone border lines along the vertical corridor walls (matching land-of-exile-2 south exit)
  for (let y = 446; y < 464; y++) {
    context.ground.blend(79, y, [22, 28, 24], 0.95);
    context.ground.blend(144, y, [22, 28, 24], 0.95);
    // Subtle inner wall drop-shadow on the corridor bricks
    context.ground.blend(80, y, [8, 10, 12], 0.5);
    context.ground.blend(81, y, [8, 10, 12], 0.22);
    context.ground.blend(143, y, [8, 10, 12], 0.5);
    context.ground.blend(142, y, [8, 10, 12], 0.22);
  }

  // Clear the black boundary canopy strictly across the open 64px corridor mouth (x=80..143, y=440..464)
  context.canopy.clearMask(80, 440, 64, 24, () => true);
}

function paintHeketNorthPass(context: PatchContext): void {
  const donor = context.externalGround('pendrik-northern-plains-e7377ecb');
  // Splice pendrik-northern-plains' same-biome north rocky cliff trail pass (x=108..208, y=0..96) -> (630..730, 0..96)
  context.ground.copyMasked(donor, 108, 0, 100, 96, 630, 0, {
    tone(r, g, b, _x, y) {
      // Gently match heket-greenlands' slightly deeper earthy tone near the dirt base (y=60..96)
      const scale = 1 - 0.04 * smoothstep(56, 92, y);
      return [clampByte(r * scale), clampByte(g * scale), clampByte(b * scale)];
    },
    weight(x, y) {
      const leftFade = smoothstep(0, 14, x);
      const rightFade = 1 - smoothstep(86, 100, x);
      const botFade = 1 - smoothstep(64, 96, y);
      return leftFade * rightFade * botFade;
    },
  });
}

function paintHanunForest4Doors(context: PatchContext): void {
  const southDonor = context.externalGround('piolren-meadows-2-3af4c9e5');
  const eastDonor = context.externalGround('hanun-forest-3-3a1017a4');
  const selfGround = context.externalGround('hanun-forest-4-3a7b18ae');

  // L09B (SOUTH dirt trail clearing at x=356..446, y=514..560):
  context.ground.copyMasked(southDonor, 196, 514, 88, 46, 358, 514, {
    weight(x, y) {
      const leftFade = smoothstep(0, 10, x);
      const rightFade = 1 - smoothstep(76, 86, x);
      const topFade = smoothstep(0, 10, y);
      return leftFade * rightFade * topFade;
    },
  });
  context.ground.copyMasked(selfGround, 372, 468, 56, 42, 372, 518, {
    weight(x, y) {
      const hFade = smoothstep(0, 12, x) * (1 - smoothstep(44, 56, x));
      const topFade = smoothstep(0, 10, y);
      return hFade * topFade * 0.78;
    },
  });
  // Remove ONLY the lower-right overlapping canopy shrub lobe along a natural rounded tree silhouette curve
  context.canopy.clearMask(356, 512, 64, 48, (x, y) => {
    const wx = 356 + x;
    const wy = 512 + y;
    // Follow the natural rounded curve of the tall left tree crown receding down to (364, 560)
    const archX = 372 - Math.pow(Math.max(0, wy - 516) / 44, 1.35) * 8 + Math.sin(wy * 0.35) * 1.5;
    return wx >= archX;
  });

  // L10A (EAST forest clearing at x=492..560, y=288..356):
  // Splice hanun-forest-3's exact same-biome east dirt trail exit cleanly below the upper cliff base
  context.ground.copyMasked(eastDonor, 572, 358, 68, 68, 492, 288, {
    weight(x, y) {
      const leftFade = smoothstep(0, 26, x);
      const topFade = smoothstep(0, 10, y);
      const botFade = 1 - smoothstep(54, 68, y);
      return leftFade * topFade * botFade;
    },
  });
}

function paintPiolrenMeadows1SouthTrail(context: PatchContext): void {
  const donor = context.externalGround('piolren-meadows-2-3af4c9e5');
  // Splice sister map piolren-meadows-2's south exit (x=198..284, y=502..560) -> (118..204, 534..592)
  context.ground.copyMasked(donor, 198, 502, 86, 58, 118, 534, {
    weight(x, y) {
      const leftFade = smoothstep(0, 10, x);
      const rightFade = 1 - smoothstep(74, 86, x);
      const topFade = smoothstep(0, 14, y);
      return leftFade * rightFade * topFade;
    },
  });
}

export const ACT3_5_PAINTS: Readonly<Record<string, PaintDefinition>> = {
  'leap-gate-district-1da2f793': {
    externalMaps: ['kamuran-wilderness-d37060c8', 'leap-gate-district-1da2f793'],
    paint: paintLeapGateDistrictEastPass,
  },
  'kamuran-hills-350a0327': {
    externalMaps: ['kamuran-hills-350a0327', 'berkel-capital'],
    paint: paintKamuranHillsDoors,
  },
  'secret-sanctum-1-86626b1e': {
    externalMaps: ['secret-sanctum-2-4e041f9e'],
    paint: paintSecretSanctumNorthCorridor,
  },
  'cliff-road-e5bff2ab': {
    externalMaps: ['berkel-capital', 'cliff-road-e5bff2ab'],
    paint: paintCliffRoadBorderPass,
  },
  'border-gateway-67e044a2': {
    externalMaps: ['berkel-capital', 'border-gateway-67e044a2'],
    paint: paintBorderGatewayArchway,
  },
  'smugglers-secret-entrance-2-4fe1a00d': {
    externalMaps: ['smugglers-secret-entrance-1-e71dddea', 'land-of-exile-1-8e5e8e5e'],
    paint: paintSmugglersSouthSecretExit,
  },
  'land-of-exile-1-8e5e8e5e': {
    externalMaps: ['smugglers-secret-entrance-1-e71dddea'],
    paint: paintLandOfExileSouthWestCorridor,
  },
  'heket-greenlands-38fa92bf': {
    externalMaps: ['pendrik-northern-plains-e7377ecb'],
    paint: paintHeketNorthPass,
  },
  'hanun-forest-4-3a7b18ae': {
    externalMaps: ['piolren-meadows-2-3af4c9e5', 'hanun-forest-3-3a1017a4', 'hanun-forest-4-3a7b18ae'],
    paint: paintHanunForest4Doors,
  },
  'piolren-meadows-1-b925efce': {
    externalMaps: ['piolren-meadows-2-3af4c9e5'],
    paint: paintPiolrenMeadows1SouthTrail,
  },
};
