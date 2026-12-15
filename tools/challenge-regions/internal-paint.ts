import {
  LEAP_GATE_CANOPY_HEIGHT,
  LEAP_GATE_SPRITE,
  MEMORY_DOOR_SPRITE,
  clampByte,
  isRuneGemPixel,
  paintRunePortalGate,
  smoothstep,
  type PaintDefinition,
  type PatchContext,
  type Rgb,
} from './canvas.ts';

const PRISON_DOOR_DONOR = 'underground-prison-guardpost-358b2781';
const STEEL_DOOR_SPRITE = 'assets/characters/steel-door-185c9338/idle-south-normal.png';
const PRISON_SRC_X = 399;
const PRISON_SRC_Y = 89;
const PRISON_SRC_W = 34;
const PRISON_SRC_H = 63;

function paintBerkelMemoryDoor(context: PatchContext): void {
  paintRunePortalGate(context, {
    sprite: MEMORY_DOOR_SPRITE,
    destX: 514,
    destY: 114,
    flipX: false,
    shadowColor: [20, 24, 32],
    shadowMaxAlpha: 0.48,
    reflectionColor: [72, 168, 245],
    reflectionMaxAlpha: 0.24,
    energyMaxAlpha: 0.80,
    energyColor: (core, swirl) => [
      clampByte(42 + core * 110 + swirl * 28),
      clampByte(135 + core * 95 + swirl * 22),
      clampByte(212 + core * 43),
    ],
    stoneScale: [0.95, 0.93, 0.89],
    runeTone: (r, g, b) => [clampByte(r * 0.96), clampByte(g * 1.08), clampByte(b * 1.12)],
  });
}

function paintMemoryLayer1Gate(context: PatchContext): void {
  paintRunePortalGate(context, {
    sprite: MEMORY_DOOR_SPRITE,
    destX: 195,
    destY: 120,
    flipX: false,
    shadowColor: [8, 12, 16],
    shadowMaxAlpha: 0.56,
    reflectionColor: [56, 188, 224],
    reflectionMaxAlpha: 0.22,
    energyMaxAlpha: 0.78,
    energyColor: (core, swirl) => [
      clampByte(26 + core * 92 + swirl * 26),
      clampByte(142 + core * 88 + swirl * 18),
      clampByte(196 + core * 59),
    ],
    stoneScale: [0.64, 0.72, 0.76],
    runeTone: (r, g, b) => [clampByte(r * 0.9), clampByte(g * 1.06), clampByte(b * 1.1)],
  });
}

function paintMemoryLayer2Gate(context: PatchContext): void {
  paintRunePortalGate(context, {
    sprite: MEMORY_DOOR_SPRITE,
    destX: 195,
    destY: 120,
    flipX: false,
    shadowColor: [12, 9, 6],
    shadowMaxAlpha: 0.58,
    reflectionColor: [64, 212, 186],
    reflectionMaxAlpha: 0.22,
    energyMaxAlpha: 0.78,
    energyColor: (core, swirl) => [
      clampByte(32 + core * 96 + swirl * 26),
      clampByte(172 + core * 72 + swirl * 16),
      clampByte(156 + core * 74),
    ],
    stoneScale: [0.78, 0.68, 0.56],
    runeTone: (_r, g, b) => [clampByte(g * 0.55), clampByte(b * 1.05), clampByte(b * 0.96)],
  });
}

function paintMemoryLayer3Gate(context: PatchContext): void {
  paintRunePortalGate(context, {
    sprite: MEMORY_DOOR_SPRITE,
    destX: 179,
    destY: 146,
    flipX: false,
    shadowColor: [14, 13, 20],
    shadowMaxAlpha: 0.52,
    reflectionColor: [148, 86, 224],
    reflectionMaxAlpha: 0.20,
    energyMaxAlpha: 0.78,
    energyColor: (core, swirl) => [
      clampByte(118 + core * 92 + swirl * 26),
      clampByte(56 + core * 68 + swirl * 18),
      clampByte(188 + core * 67),
    ],
    stoneScale: [0.82, 0.80, 0.82],
    runeTone: (_r, g, b) => [clampByte(b * 0.92), clampByte(g * 0.52), clampByte(b * 1.08)],
  });
}

function paintMemoryLayer4Gate(context: PatchContext): void {
  paintRunePortalGate(context, {
    sprite: MEMORY_DOOR_SPRITE,
    destX: 195,
    destY: 128,
    flipX: false,
    shadowColor: [30, 42, 56],
    shadowMaxAlpha: 0.44,
    reflectionColor: [84, 176, 245],
    reflectionMaxAlpha: 0.26,
    energyMaxAlpha: 0.84,
    energyColor: (core, swirl) => [
      clampByte(68 + core * 138 + swirl * 28),
      clampByte(148 + core * 96 + swirl * 16),
      clampByte(226 + core * 29),
    ],
    stoneScale: [0.95, 0.99, 1.05],
    runeTone: (r, g, b) => [clampByte(r * 1.02), clampByte(g * 1.08), clampByte(b * 1.14)],
  });
}

function paintEldornSpiritRift(context: PatchContext): void {
  paintRunePortalGate(context, {
    sprite: LEAP_GATE_SPRITE,
    destX: 392,
    destY: 204,
    flipX: true,
    shadowColor: [12, 18, 14],
    shadowMaxAlpha: 0.50,
    reflectionColor: [64, 228, 186],
    reflectionMaxAlpha: 0.30,
    energyMaxAlpha: 0.84,
    energyColor: (core, swirl) => [
      clampByte(44 + core * 126 + swirl * 30),
      clampByte(192 + core * 58 + swirl * 14),
      clampByte(174 + core * 72),
    ],
    stoneScale: [0.82, 0.88, 0.80],
    runeTone: (_r, g, b) => [clampByte(g * 0.48), clampByte(b * 1.08), clampByte(b * 0.94)],
  });
}

function paintSlantedThresholdShadow(
  context: PatchContext,
  destX: number,
  destY: number,
  flipX: boolean,
  shadowColor: Rgb,
  maxAlpha: number,
): void {
  for (let x = -3; x < PRISON_SRC_W + 3; x++) {
    const fx = flipX ? PRISON_SRC_W - 1 - x : x;
    const baseY = 44.5 + fx * 0.5;
    const xWeight = 1 - smoothstep(14, 20, Math.abs(x - 16.5));
    if (xWeight <= 0) continue;
    for (let dy = -3; dy <= 7; dy++) {
      const yWeight = 1 - smoothstep(0, 7, Math.abs(dy - 1));
      context.ground.blend(destX + x, Math.round(destY + baseY + dy), shadowColor, xWeight * yWeight * maxAlpha);
    }
  }
}

function paintGoblinCaveWoodDoor(context: PatchContext, destX: number, destY: number, flipX: boolean): void {
  const donor = context.externalGround(PRISON_DOOR_DONOR);
  for (let x = -2; x < PRISON_SRC_W + 2; x++) {
    const fx = flipX ? PRISON_SRC_W - 1 - x : x;
    const topY = Math.floor(fx * 0.5) - 3;
    const botY = Math.ceil(44.5 + fx * 0.5) + 2;
    const edge = x < 1 || x > PRISON_SRC_W - 2 ? 0.45 : 0.6;
    for (let y = topY; y <= botY; y++) {
      const topDist = y - topY;
      const alpha = topDist < 3 ? (topDist / 3) * edge : edge * 0.8;
      context.ground.blend(destX + x, destY + y, [6, 7, 6], alpha);
    }
  }
  paintSlantedThresholdShadow(context, destX, destY, flipX, [6, 7, 5], 0.55);

  context.ground.copyMasked(donor, PRISON_SRC_X, PRISON_SRC_Y, PRISON_SRC_W, PRISON_SRC_H, destX, destY, {
    flipX,
    weight(x, y) {
      const fx = flipX ? PRISON_SRC_W - 1 - x : x;
      const topY = fx * 0.5;
      const botY = 44.5 + fx * 0.5;
      return x >= 1 && x <= PRISON_SRC_W - 2 && y >= topY && y <= botY ? 1 : 0;
    },
    tone(r, g, b, x, y) {
      const sum = r + g + b;
      if (sum < 26) return [Math.round(r * 0.65), Math.round(g * 0.65), Math.round(b * 0.68)];
      const fx = flipX ? PRISON_SRC_W - 1 - x : x;
      const topY = fx * 0.5;
      const isFrame = fx <= 6 || fx >= 27 || y <= topY + 6;
      if (isFrame) {
        return [clampByte(r * 0.80), clampByte(g * 0.72), clampByte(b * 0.64)];
      }
      return [clampByte(r * 0.64), clampByte(g * 0.62), clampByte(b * 0.56)];
    },
  });
}

function paintExileIronArchGate(context: PatchContext, destX: number, destY: number, flipX: boolean): void {
  const gate = context.externalSprite(LEAP_GATE_SPRITE);
  const steel = context.externalSprite(STEEL_DOOR_SPRITE);
  const toWorldX = (sx: number): number => destX + (flipX ? gate.width - 1 - sx : sx);
  const toWorldY = (sy: number): number => destY + sy;

  // Ground contact shadow matching the heavy stone pillars & dark passage base
  const segAx = 14;
  const segAy = 83;
  const segVx = 43;
  const segVy = -18;
  const segLen2 = segVx * segVx + segVy * segVy;
  for (let sy = 56; sy <= 94; sy++) {
    for (let sx = -4; sx < gate.width + 4; sx++) {
      const dLeft = Math.hypot((sx - 14) / 15, (sy - 84) / 7);
      const dRight = Math.hypot((sx - 58) / 14, (sy - 65) / 7);
      const t = Math.max(0, Math.min(1, ((sx - segAx) * segVx + (sy - segAy) * segVy) / segLen2));
      const dBand = Math.hypot((sx - (segAx + t * segVx)) / 11, (sy - (segAy + t * segVy)) / 6.5);
      const d = Math.min(dLeft, dRight, dBand);
      if (d >= 1) continue;
      context.ground.blend(toWorldX(sx), toWorldY(sy), [5, 5, 10], (1 - smoothstep(0.12, 1, d)) * 0.64);
    }
  }

  // Faint cold exile-dungeon emerald-slate floor bounce in front of the threshold
  for (let sy = 62; sy <= 94; sy++) {
    for (let sx = 12; sx <= 64; sx++) {
      const d = Math.hypot((sx - 40) / 22, (sy - 79) / 12);
      if (d >= 1) continue;
      context.ground.blend(toWorldX(sx), toWorldY(sy), [96, 134, 62], (1 - smoothstep(0.08, 1, d)) * 0.16);
    }
  }

  // Deep shadowy dungeon portal interior with faint eerie emerald-abyss undertone
  for (let sy = 22; sy <= 80; sy++) {
    for (let sx = 24; sx <= 50; sx++) {
      const thresholdY = 79 - (sx - 24) * 0.69;
      if (sy > thresholdY) continue;
      const nx = (sx - 37) / 14;
      const ny = (sy - 54) / 25;
      const d = Math.hypot(nx, ny);
      const glow = Math.max(0, 1 - d);
      const bottomFade = 1 - smoothstep(thresholdY - 6, thresholdY, sy);
      const alpha = Math.min(0.88, (0.72 + glow * 0.16) * bottomFade);
      if (alpha <= 0) continue;
      const color: Rgb = [
        clampByte(12 + glow * 26),
        clampByte(16 + glow * 44),
        clampByte(18 + glow * 22),
      ];
      context.ground.blend(toWorldX(sx), toWorldY(sy), color, alpha);
    }
  }

  // Raised spiked iron portcullis teeth from steel-door-185c9338 inside the upper arch opening
  for (let sx = 25; sx <= 49; sx++) {
    const steelX = Math.round(((sx - 25) / 24) * (steel.width - 5)) + 2;
    const archSpan = Math.round(24 - Math.abs(sx - 37) * 0.35);
    for (let dy = 0; dy < archSpan; dy++) {
      const sy = 22 + dy;
      const steelY = Math.min(steel.height - 1, Math.max(0, archSpan - 1 - dy));
      const idx = (steelY * steel.width + steelX) * 4;
      const a = steel.data[idx + 3]!;
      if (a < 100) continue;
      const r = steel.data[idx]!;
      const g = steel.data[idx + 1]!;
      const b = steel.data[idx + 2]!;
      const shade = 0.68 + (dy / Math.max(1, archSpan)) * 0.28;
      const color: Rgb = [
        clampByte(r * shade * 0.90),
        clampByte(g * shade * 0.90),
        clampByte(b * shade * 1.04),
      ];
      context.ground.alphaOver(toWorldX(sx), toWorldY(sy), color, (a / 255) * 0.95);
      if (sy < LEAP_GATE_CANOPY_HEIGHT) {
        context.canopy.alphaOver(toWorldX(sx), toWorldY(sy), color, (a / 255) * 0.95);
      }
    }
  }

  // Stone arch re-toned to Land of Exile dark purple-slate masonry + muted ghostly green runes
  const tone = (r: number, g: number, b: number): Rgb => {
    if (isRuneGemPixel(r, g, b)) {
      return [clampByte(g * 0.62), clampByte(b * 0.88), clampByte(r * 0.48 + g * 0.22)];
    }
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    return [
      clampByte(lum * 0.44 + r * 0.03),
      clampByte(lum * 0.42 + g * 0.02),
      clampByte(lum * 0.52 + b * 0.04),
    ];
  };

  context.ground.copyMasked(gate, 0, 0, gate.width, gate.height, destX, destY, {
    flipX,
    useAlpha: true,
    tone,
  });
  context.canopy.copyMasked(gate, 0, 0, gate.width, LEAP_GATE_CANOPY_HEIGHT, destX, destY, {
    flipX,
    useAlpha: true,
    tone,
  });
}

export const INTERNAL_PAINTS: Readonly<Record<string, PaintDefinition>> = {
  'berkel-capital': {
    externalSprites: [MEMORY_DOOR_SPRITE],
    paint: paintBerkelMemoryDoor,
  },
  'kiyan-s-memory-layer-1-631d46d8': {
    externalSprites: [MEMORY_DOOR_SPRITE],
    paint: paintMemoryLayer1Gate,
  },
  'kiyan-s-memory-layer-2-85e3306a': {
    externalSprites: [MEMORY_DOOR_SPRITE],
    paint: paintMemoryLayer2Gate,
  },
  'kiyan-s-memory-layer-3-b767da17': {
    externalSprites: [MEMORY_DOOR_SPRITE],
    paint: paintMemoryLayer3Gate,
  },
  'kiyan-s-memory-layer-4-d2d5bba8': {
    externalSprites: [MEMORY_DOOR_SPRITE],
    paint: paintMemoryLayer4Gate,
  },
  'eldorn-forest-3-6672bfd8': {
    externalSprites: [LEAP_GATE_SPRITE],
    paint: paintEldornSpiritRift,
  },
  'goblin-s-lair-3-82cc1474': {
    externalMaps: [PRISON_DOOR_DONOR],
    paint: context => paintGoblinCaveWoodDoor(context, 166, 202, false),
  },
  'goblin-s-lair-2-86774f0b': {
    externalMaps: [PRISON_DOOR_DONOR],
    paint: context => paintGoblinCaveWoodDoor(context, 438, 217, false),
  },
  'land-of-exile-2-859138cb': {
    externalSprites: [LEAP_GATE_SPRITE, STEEL_DOOR_SPRITE],
    paint: context => paintExileIronArchGate(context, 184, 422, false),
  },
  'land-of-exile-4-dffe6d0c': {
    externalSprites: [LEAP_GATE_SPRITE, STEEL_DOOR_SPRITE],
    paint: context => paintExileIronArchGate(context, 192, 112, true),
  },
};
