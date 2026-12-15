import {
  clampByte,
  LEAP_GATE_SPRITE,
  paintRunePortalGate,
  smoothstep,
  type PaintDefinition,
  type PatchContext,
} from './canvas.ts';

function paintShadowForestWestTrail(context: PatchContext): void {
  const donor = context.externalGround('shadow-forest-west');
  // Open southern cliff rim in bottom-left (x=38..104, y=658..720) with native dark-slate forest dirt trail.
  context.ground.copyMasked(donor, 162, 540, 68, 62, 38, 658, {
    weight(x, y) {
      const centerX = 34 + Math.sin(y * 0.08) * 1.4;
      const halfWidth = y < 44 ? 22 + (y / 44) * 5 : 27;
      const edgeNoise = Math.sin(y * 0.25 + x * 0.12) * 1.8;
      const dx = Math.abs(x - centerX);
      const side = 1 - smoothstep(halfWidth - 9 + edgeNoise, halfWidth + 1 + edgeNoise, dx);
      const top = smoothstep(0, 22, y);
      return side * top;
    },
  });
  // Softly round only the broken rocky bottom cliff rim (y=702..720) on left & right of the opening.
  context.ground.copyMasked(donor, 522, 702, 20, 18, 28, 702, {
    weight(x, y) {
      const top = smoothstep(0, 5, y);
      const left = smoothstep(0, 6, x);
      const right = 1 - smoothstep(13, 19, x);
      return top * left * right * 0.85;
    },
  });
  context.ground.copyMasked(donor, 522, 702, 20, 18, 94, 702, {
    flipX: true,
    weight(x, y) {
      const top = smoothstep(0, 5, y);
      const left = smoothstep(0, 6, x);
      const right = 1 - smoothstep(13, 19, x);
      return top * left * right * 0.85;
    },
  });
  // Native mossy stepping stones along the trail opening.
  context.ground.copyMasked(donor, 606, 690, 22, 16, 54, 684, {
    weight(x, y) {
      return 1 - smoothstep(0.62, 1, Math.hypot((x - 11) / 10, (y - 8) / 7));
    },
  });
  context.ground.copyMasked(donor, 236, 595, 19, 14, 73, 702, {
    weight(x, y) {
      return 1 - smoothstep(0.62, 1, Math.hypot((x - 9.5) / 8.5, (y - 7) / 6));
    },
  });
}

function paintTrainingDungeonTwoTrail(context: PatchContext): void {
  const donor = context.externalGround('training-dungeon-two');
  // Clear ground tree trunk & root shadow between stump (..443) and fern (491..) with native meadow grass.
  context.ground.copyMasked(donor, 356, 72, 72, 46, 434, 0, {
    weight(x, y) {
      const left = smoothstep(0, 10, x);
      const right = 1 - smoothstep(60, 71, x);
      const bot = 1 - smoothstep(32, 45, y);
      return left * right * bot;
    },
  });
  // Lay worn sunlit Hanun forest ochre dirt path curving smoothly from the northeast clearing out the north border.
  context.ground.copyMasked(donor, 152, 62, 80, 64, 444, 0, {
    weight(x, y) {
      const curve = smoothstep(22, 58, y) * 30;
      const centerX = 27 + curve;
      const halfWidth = 21 - smoothstep(34, 60, y) * 3;
      const edgeNoise = Math.sin(y * 0.24 + x * 0.14) * 2.2;
      const side = 1 - smoothstep(halfWidth - 6 + edgeNoise, halfWidth + 2 + edgeNoise, Math.abs(x - centerX));
      const bot = 1 - smoothstep(46, 63, y);
      const rightMerge = 1 - smoothstep(66, 79, x);
      return side * bot * rightMerge;
    },
  });
  // Native Hanun forest mossy stepping stones guiding the eye north along the curved path.
  context.ground.copyMasked(donor, 574, 432, 20, 18, 457, 9, {
    weight(x, y) {
      return 1 - smoothstep(0.62, 1, Math.hypot((x - 10) / 9, (y - 9) / 8));
    },
  });
  context.ground.copyMasked(donor, 590, 451, 20, 18, 474, 27, {
    weight(x, y) {
      return 1 - smoothstep(0.62, 1, Math.hypot((x - 10) / 9, (y - 9) / 8));
    },
  });
}

function paintSanctusChurchDoor(context: PatchContext): void {
  const donor = context.externalGround('berkel-church-monastery-1-16c1f7e2');
  context.ground.copyMasked(donor, 428, 22, 38, 67, 273, 69, {
    flipX: true,
    weight(x, y) {
      const topY = 19 - x * 0.5;
      const botY = 65 - x * 0.5;
      return x >= 1 && x <= 36 && y >= topY - 1 && y <= botY ? 1 : 0;
    },
  });
}

function paintBerkelChurchHallDoor(context: PatchContext): void {
  const donor = context.externalGround('berkel-church-monastery-1-16c1f7e2');
  context.ground.copyMasked(donor, 428, 22, 38, 67, 326, 91, {
    flipX: true,
    weight(x, y) {
      const topY = 19 - x * 0.5;
      const botY = 65 - x * 0.5;
      return x >= 1 && x <= 36 && y >= topY - 1 && y <= botY ? 1 : 0;
    },
    tone(r, g, b) {
      return [clampByte(r * 0.94), clampByte(g * 0.94), clampByte(b * 0.93)];
    },
  });
}

function paintTrainingDungeonOnePortal(context: PatchContext): void {
  paintRunePortalGate(context, {
    destX: 81,
    destY: 377,
    flipX: false,
    shadowColor: [22, 32, 16],
    shadowMaxAlpha: 0.44,
    reflectionColor: [68, 212, 248],
    reflectionMaxAlpha: 0.24,
    energyMaxAlpha: 0.78,
    energyColor: (core, swirl) => [
      clampByte(36 + core * 105 + swirl * 28),
      clampByte(162 + core * 88 + swirl * 12),
      clampByte(212 + core * 43),
    ],
    stoneScale: [0.96, 0.98, 0.92],
    runeTone: (r, g, b) => [r, clampByte(g * 1.08), clampByte(b * 1.1)],
  });
}

function paintOldSanctuaryDesertRoad(context: PatchContext): void {
  const donor = context.externalGround('old-sanctuary-54cffd62');
  const tileOriginX = 288;
  const tileOriginY = 128;
  const tileW = 64;
  const tileH = 80;
  const startX = 336;
  const startY = 324;
  const width = context.ground.width - startX;
  const height = context.ground.height - startY;

  for (let dy = 0; dy < height; dy++) {
    const ty = startY + dy;
    for (let dx = 0; dx < width; dx++) {
      const tx = startX + dx;
      const centerY = 334 + (tx - 344) * 0.5;
      const dist = Math.abs(ty - centerY);
      const edgeNoise = Math.sin(tx * 0.17 + ty * 0.13) * 3.8 + Math.cos(tx * 0.29 - ty * 0.21) * 2.2;
      const halfWidth = 17 + smoothstep(350, 428, tx) * 9;
      const bandWeight = 1 - smoothstep(halfWidth - 5 + edgeNoise, halfWidth + 1 + edgeNoise, dist);
      if (bandWeight <= 0) continue;

      const cliffBoundY = 310 + (tx - 360) * 0.44;
      const rimBoundY = 358 + (tx - 320) * 0.56 + smoothstep(386, 410, tx) * 44;
      const cliffMask = smoothstep(cliffBoundY, cliffBoundY + 9, ty);
      const rimMask = 1 - smoothstep(rimBoundY - 8, rimBoundY, ty);
      const startFade = smoothstep(336, 368, tx + Math.sin(ty * 0.22) * 5);
      const weight = bandWeight * cliffMask * rimMask * startFade * 0.95;
      if (weight <= 0.01) continue;

      const [gr, gg, gb] = context.ground.sampleRgb(tx, ty);
      const localLuma = gr * 0.299 + gg * 0.587 + gb * 0.114;
      const shadowScale = Math.max(0.56, Math.min(1.04, localLuma / 156));
      const sx = tileOriginX + (((tx % tileW) + tileW) % tileW);
      const sy = tileOriginY + (((ty % tileH) + tileH) % tileH);
      const [cr, cg, cb] = donor.sampleRgb(sx, sy);
      context.ground.alphaOver(
        tx,
        ty,
        [clampByte(cr * shadowScale), clampByte(cg * shadowScale), clampByte(cb * shadowScale * 0.96)],
        weight,
      );
    }
  }
}

function paintOldSanctuary(context: PatchContext): void {
  paintRunePortalGate(context, {
    destX: 277,
    destY: 41,
    flipX: true,
    canopyHeight: 58,
    shadowColor: [56, 44, 24],
    shadowMaxAlpha: 0.44,
    reflectionColor: [68, 212, 248],
    reflectionMaxAlpha: 0.24,
    energyMaxAlpha: 0.78,
    energyColor: (core, swirl) => [
      clampByte(36 + core * 105 + swirl * 28),
      clampByte(162 + core * 88 + swirl * 12),
      clampByte(212 + core * 43),
    ],
    stoneScale: [1.0, 0.96, 0.85],
    runeTone: (r, g, b) => [r, clampByte(g * 1.08), clampByte(b * 1.1)],
  });
  paintOldSanctuaryDesertRoad(context);
}

function paintHakanDesertCave(context: PatchContext): void {
  const donor = context.externalGround('hakan-desert-4-7c711a9e');
  context.ground.copyMasked(donor, 425, 34, 50, 60, 159, 12, {
    weight(x, y) {
      const ex = (x - 25) / 23;
      const ey = (y - 30) / 28;
      return 1 - smoothstep(0.72, 1, Math.hypot(ex, ey));
    },
  });
}

export const ACT1_2_PAINTS: Readonly<Record<string, PaintDefinition>> = {
  'shadow-forest-west': {
    externalMaps: ['shadow-forest-west'],
    paint: paintShadowForestWestTrail,
  },
  'training-dungeon-two': {
    externalMaps: ['training-dungeon-two'],
    paint: paintTrainingDungeonTwoTrail,
  },
  'sanctus-church': {
    externalMaps: ['berkel-church-monastery-1-16c1f7e2'],
    paint: paintSanctusChurchDoor,
  },
  'berkel-church-hall-b0cfa8b1': {
    externalMaps: ['berkel-church-monastery-1-16c1f7e2'],
    paint: paintBerkelChurchHallDoor,
  },
  'training-dungeon-one': {
    externalSprites: [LEAP_GATE_SPRITE],
    paint: paintTrainingDungeonOnePortal,
  },
  'old-sanctuary-54cffd62': {
    externalMaps: ['old-sanctuary-54cffd62'],
    externalSprites: [LEAP_GATE_SPRITE],
    paint: paintOldSanctuary,
  },
  'hakan-desert-1-f08340a0': {
    externalMaps: ['hakan-desert-4-7c711a9e'],
    paint: paintHakanDesertCave,
  },
};
