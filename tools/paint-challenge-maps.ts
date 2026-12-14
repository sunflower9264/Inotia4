import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { CHALLENGE_PREVIEW_ENTRIES, type ChallengePreviewEntry } from './warrior-viewer/challenge-model.ts';

/**
 * 为挑战模式自在探索生成专用覆盖贴图。
 *
 * 只读取原地图 ground/canopy、同画风参考地图与原版素材，
 * 合成补丁后输出到 `public/assets/challenge/maps/<mapId>/`，不修改原地图文件。
 */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_PUBLIC_DIR = path.join(ROOT, 'public');
const DEFAULT_ASSET_SOURCE_DIR = path.join(ROOT, 'asset-source');
const WEBP_OPTIONS = { lossless: true, exact: true, effort: 6 } as const;
const LEAP_GATE_SPRITE = 'assets/characters/leap-gate-253891b2/idle-south-normal.png';
const LEAP_GATE_CANOPY_HEIGHT = 55;

type Rgb = readonly [number, number, number];

interface MaskedCopyOptions {
  readonly flipX?: boolean;
  readonly useAlpha?: boolean;
  readonly weight?: (x: number, y: number, r: number, g: number, b: number, a: number) => number;
  readonly tone?: (r: number, g: number, b: number, x: number, y: number) => Rgb;
}

interface PatchContext {
  readonly ground: Canvas;
  readonly canopy: Canvas;
  readonly externalGround: (mapId: string) => Canvas;
  readonly externalSprite: (relativePath: string) => Canvas;
}

interface PaintDefinition {
  readonly externalMaps?: readonly string[];
  readonly externalSprites?: readonly string[];
  readonly paint: (context: PatchContext) => void;
}

interface ChallengeMapPatch extends ChallengePreviewEntry, PaintDefinition {}

interface RunePortalGateConfig {
  readonly destX: number;
  readonly destY: number;
  readonly flipX: boolean;
  readonly shadowColor: Rgb;
  readonly shadowMaxAlpha: number;
  readonly reflectionColor: Rgb;
  readonly reflectionMaxAlpha: number;
  readonly energyMaxAlpha: number;
  readonly energyColor: (core: number, swirl: number) => Rgb;
  readonly stoneScale: readonly [number, number, number];
  readonly runeTone: (r: number, g: number, b: number) => Rgb;
}

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 === edge0) return x < edge0 ? 0 : 1;
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

class Canvas {
  readonly data: Buffer;
  readonly width: number;
  readonly height: number;

  constructor(width: number, height: number, data: Buffer) {
    this.width = width;
    this.height = height;
    this.data = data;
  }

  static async decode(file: string): Promise<Canvas> {
    const { data, info } = await sharp(file)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    if (info.channels !== 4) throw new Error(`图片解码通道数异常：${file}`);
    return new Canvas(info.width, info.height, data);
  }

  blend(x: number, y: number, color: Rgb, amount: number): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const a = Math.max(0, Math.min(1, amount));
    if (a <= 0) return;
    const index = (y * this.width + x) * 4;
    this.data[index] = Math.round(this.data[index]! * (1 - a) + color[0] * a);
    this.data[index + 1] = Math.round(this.data[index + 1]! * (1 - a) + color[1] * a);
    this.data[index + 2] = Math.round(this.data[index + 2]! * (1 - a) + color[2] * a);
  }

  alphaOver(x: number, y: number, color: Rgb, alpha: number): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const sa = Math.max(0, Math.min(1, alpha));
    if (sa <= 0) return;
    const index = (y * this.width + x) * 4;
    const da = this.data[index + 3]! / 255;
    const outA = sa + da * (1 - sa);
    if (outA <= 0) return;
    const invSa = 1 - sa;
    this.data[index] = Math.round((color[0] * sa + this.data[index]! * da * invSa) / outA);
    this.data[index + 1] = Math.round((color[1] * sa + this.data[index + 1]! * da * invSa) / outA);
    this.data[index + 2] = Math.round((color[2] * sa + this.data[index + 2]! * da * invSa) / outA);
    this.data[index + 3] = Math.round(outA * 255);
  }

  copyMasked(
    source: Canvas,
    sourceX: number,
    sourceY: number,
    width: number,
    height: number,
    destX: number,
    destY: number,
    options: MaskedCopyOptions = {},
  ): void {
    for (let y = 0; y < height; y++) {
      const ty = destY + y;
      if (ty < 0 || ty >= this.height) continue;
      const sy = sourceY + y;
      if (sy < 0 || sy >= source.height) continue;
      for (let x = 0; x < width; x++) {
        const tx = destX + x;
        if (tx < 0 || tx >= this.width) continue;
        const sx = options.flipX ? sourceX + width - 1 - x : sourceX + x;
        if (sx < 0 || sx >= source.width) continue;
        const sourceIndex = (sy * source.width + sx) * 4;
        const r = source.data[sourceIndex]!;
        const g = source.data[sourceIndex + 1]!;
        const b = source.data[sourceIndex + 2]!;
        const a = source.data[sourceIndex + 3]!;
        const maskWeight = options.weight ? options.weight(x, y, r, g, b, a) : 1;
        const effectiveAlpha = options.useAlpha ? (a / 255) * maskWeight : maskWeight;
        if (effectiveAlpha <= 0) continue;
        const color: Rgb = options.tone ? options.tone(r, g, b, x, y) : [r, g, b];
        this.alphaOver(tx, ty, color, effectiveAlpha);
      }
    }
  }

  clearMask(
    destX: number,
    destY: number,
    width: number,
    height: number,
    predicate: (x: number, y: number) => boolean,
  ): void {
    for (let y = 0; y < height; y++) {
      const ty = destY + y;
      if (ty < 0 || ty >= this.height) continue;
      for (let x = 0; x < width; x++) {
        const tx = destX + x;
        if (tx < 0 || tx >= this.width) continue;
        if (!predicate(x, y)) continue;
        const index = (ty * this.width + tx) * 4;
        this.data[index] = 0;
        this.data[index + 1] = 0;
        this.data[index + 2] = 0;
        this.data[index + 3] = 0;
      }
    }
  }
}

function paintShadowForestCave(context: PatchContext): void {
  const donor = context.externalGround('kiyan-s-memory-layer-1-631d46d8');
  context.ground.copyMasked(donor, 202, 18, 60, 64, 337, 34, {
    weight(x, y) {
      const dx = Math.abs(x - 30);
      const topLimit = 2 + (dx * dx) / 28;
      if (y < topLimit) return 0;
      const topFade = smoothstep(topLimit, topLimit + 6, y);
      const sideEdge = dx > 25 ? 0 : 1 - smoothstep(21, 26, dx);
      const botFade = y > 60 ? 1 - smoothstep(60, 63, y) : 1;
      return topFade * sideEdge * botFade;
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

function paintKamuranCave(context: PatchContext): void {
  const donor = context.externalGround('hwagan-canyon-cave-1-bdaaf954');
  context.ground.copyMasked(donor, 42, 66, 60, 68, 72, 60, {
    weight(x, y) {
      const ex = (x - 30) / 28;
      const ey = (y - 38) / 31;
      return 1 - smoothstep(0.7, 1, Math.hypot(ex, ey));
    },
    tone(r, g, b) {
      const sum = r + g + b;
      if (sum < 36) return [r, g, b];
      if (g > r + 4 && g > b + 4 && sum < 110) {
        return [
          Math.round(r * 0.92),
          Math.round(r * 0.94),
          Math.round(Math.max(b, r * 0.98)),
        ];
      }
      if (sum > 90) {
        return [
          clampByte(r * 1.08),
          clampByte(g * 1.08),
          clampByte(b * 1.1),
        ];
      }
      return [r, g, b];
    },
  });
  context.canopy.clearMask(72, 60, 60, 68, (x, y) => ((x - 30) / 24) ** 2 + ((y - 40) / 24) ** 2 < 1);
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

function isRuneGemPixel(r: number, g: number, b: number): boolean {
  return (b - r > 28 && b > 120) || (g - r > 22 && b > 130);
}

function paintRunePortalGate(context: PatchContext, config: RunePortalGateConfig): void {
  const gate = context.externalSprite(LEAP_GATE_SPRITE);
  const toWorldX = (sx: number): number => config.destX + (config.flipX ? gate.width - 1 - sx : sx);
  const toWorldY = (sy: number): number => config.destY + sy;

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
      const strength = (1 - smoothstep(0.15, 1, d)) * config.shadowMaxAlpha;
      context.ground.blend(toWorldX(sx), toWorldY(sy), config.shadowColor, strength);
    }
  }

  for (let sy = 60; sy <= 94; sy++) {
    for (let sx = 10; sx <= 68; sx++) {
      const d = Math.hypot((sx - 40) / 24, (sy - 79) / 13);
      if (d >= 1) continue;
      const strength = (1 - smoothstep(0.05, 1, d)) * config.reflectionMaxAlpha;
      context.ground.blend(toWorldX(sx), toWorldY(sy), config.reflectionColor, strength);
    }
  }

  for (let sy = 22; sy <= 80; sy++) {
    for (let sx = 24; sx <= 50; sx++) {
      const thresholdY = 79 - (sx - 24) * 0.69;
      if (sy > thresholdY) continue;
      const nx = (sx - 37) / 14;
      const ny = (sy - 50) / 26;
      const d = Math.hypot(nx, ny);
      const core = Math.max(0, 1 - d);
      const angle = Math.atan2(ny, nx);
      const swirl = 0.5 + 0.5 * Math.sin(angle * 3 - d * 7 + sx * 0.12);
      const bottomFade = 1 - smoothstep(thresholdY - 5, thresholdY, sy);
      const alpha = Math.min(config.energyMaxAlpha, (0.45 + core * 0.35 + swirl * 0.08) * bottomFade);
      if (alpha <= 0) continue;
      context.ground.blend(toWorldX(sx), toWorldY(sy), config.energyColor(core, swirl), alpha);
    }
  }

  const tone = (r: number, g: number, b: number): Rgb => {
    if (isRuneGemPixel(r, g, b)) return config.runeTone(r, g, b);
    return [
      Math.round(r * config.stoneScale[0]),
      Math.round(g * config.stoneScale[1]),
      Math.round(b * config.stoneScale[2]),
    ];
  };

  context.ground.copyMasked(gate, 0, 0, gate.width, gate.height, config.destX, config.destY, {
    flipX: config.flipX,
    useAlpha: true,
    tone,
  });
  context.canopy.copyMasked(gate, 0, 0, gate.width, LEAP_GATE_CANOPY_HEIGHT, config.destX, config.destY, {
    flipX: config.flipX,
    useAlpha: true,
    tone,
  });
}

function paintHallOfAbyssPortal(context: PatchContext): void {
  paintRunePortalGate(context, {
    destX: 478,
    destY: 246,
    flipX: false,
    shadowColor: [6, 10, 14],
    shadowMaxAlpha: 0.55,
    reflectionColor: [64, 198, 232],
    reflectionMaxAlpha: 0.22,
    energyMaxAlpha: 0.76,
    energyColor: (core, swirl) => [
      clampByte(28 + core * 95 + swirl * 28),
      clampByte(145 + core * 95 + swirl * 12),
      clampByte(200 + core * 55),
    ],
    stoneScale: [0.68, 0.72, 0.78],
    runeTone: (r, g, b) => [r, clampByte(g * 1.06), clampByte(b * 1.08)],
  });
}

function paintSealedDungeonPortal(context: PatchContext): void {
  paintRunePortalGate(context, {
    destX: 284,
    destY: 216,
    flipX: true,
    shadowColor: [8, 6, 14],
    shadowMaxAlpha: 0.55,
    reflectionColor: [148, 72, 214],
    reflectionMaxAlpha: 0.18,
    energyMaxAlpha: 0.75,
    energyColor: (core, swirl) => [
      clampByte(115 + core * 90 + swirl * 25),
      clampByte(45 + core * 55 + swirl * 15),
      clampByte(175 + core * 75),
    ],
    stoneScale: [0.56, 0.54, 0.62],
    runeTone: (_r, g, b) => [clampByte(b * 0.92), clampByte(g * 0.45), clampByte(b * 1.05)],
  });
}

const PAINT_BY_MAP: Readonly<Record<string, PaintDefinition | undefined>> = {
  'shadow-forest-east': {
    externalMaps: ['kiyan-s-memory-layer-1-631d46d8'],
    paint: paintShadowForestCave,
  },
  'sanctus-church': {
    externalMaps: ['berkel-church-monastery-1-16c1f7e2'],
    paint: paintSanctusChurchDoor,
  },
  'kamuran-wilderness-cave-018dc18d': {
    externalMaps: ['hwagan-canyon-cave-1-bdaaf954'],
    paint: paintKamuranCave,
  },
  'hakan-desert-1-f08340a0': {
    externalMaps: ['hakan-desert-4-7c711a9e'],
    paint: paintHakanDesertCave,
  },
  'hall-of-abyss-f7a501f5': {
    externalSprites: [LEAP_GATE_SPRITE],
    paint: paintHallOfAbyssPortal,
  },
  'sealed-dungeon-1-3-3275afd4': {
    externalSprites: [LEAP_GATE_SPRITE],
    paint: paintSealedDungeonPortal,
  },
};

export const CHALLENGE_MAP_PATCHES: readonly ChallengeMapPatch[] = CHALLENGE_PREVIEW_ENTRIES.flatMap(entry => {
  const definition = PAINT_BY_MAP[entry.mapId];
  if (!definition) return [];
  return [{ ...entry, ...definition }];
});

export interface PaintChallengeMapsOptions {
  publicDir?: string;
  assetSourceDir?: string;
  only?: readonly string[];
}

export interface PaintChallengeMapsReport {
  maps: string[];
  files: string[];
}

export async function paintChallengeMaps(options: PaintChallengeMapsOptions = {}): Promise<PaintChallengeMapsReport> {
  const publicDir = options.publicDir ?? DEFAULT_PUBLIC_DIR;
  const assetSourceDir = options.assetSourceDir ?? DEFAULT_ASSET_SOURCE_DIR;
  const patches = options.only?.length
    ? CHALLENGE_MAP_PATCHES.filter(patch => options.only!.includes(patch.mapId))
    : CHALLENGE_MAP_PATCHES;
  const externalMapCache = new Map<string, Canvas>();
  const externalSpriteCache = new Map<string, Canvas>();

  const loadExternalGround = async (mapId: string): Promise<Canvas> => {
    const cached = externalMapCache.get(mapId);
    if (cached) return cached;
    const file = path.join(publicDir, 'assets', 'maps', mapId, 'ground.webp');
    if (!fs.existsSync(file)) throw new Error(`找不到外部素材地图：${mapId}`);
    const canvas = await Canvas.decode(file);
    externalMapCache.set(mapId, canvas);
    return canvas;
  };

  const loadExternalSprite = async (relativePath: string): Promise<Canvas> => {
    const cached = externalSpriteCache.get(relativePath);
    if (cached) return cached;
    const file = path.join(assetSourceDir, relativePath);
    if (!fs.existsSync(file)) throw new Error(`找不到外部素材精灵：${relativePath}`);
    const canvas = await Canvas.decode(file);
    externalSpriteCache.set(relativePath, canvas);
    return canvas;
  };

  for (const patch of patches) {
    for (const mapId of patch.externalMaps ?? []) await loadExternalGround(mapId);
    for (const sprite of patch.externalSprites ?? []) await loadExternalSprite(sprite);
  }

  const maps: string[] = [];
  const files: string[] = [];
  for (const patch of patches) {
    const sourceDir = path.join(publicDir, 'assets', 'maps', patch.mapId);
    const groundSource = path.join(sourceDir, 'ground.webp');
    const canopySource = path.join(sourceDir, 'canopy.webp');
    if (!fs.existsSync(groundSource) || !fs.existsSync(canopySource)) {
      throw new Error(`找不到地图原始贴图：${patch.mapId}`);
    }
    const [ground, canopy] = await Promise.all([Canvas.decode(groundSource), Canvas.decode(canopySource)]);
    patch.paint({
      ground,
      canopy,
      externalGround(mapId: string) {
        const cached = externalMapCache.get(mapId);
        if (!cached) throw new Error(`未预加载外部素材地图：${mapId}`);
        return cached;
      },
      externalSprite(relativePath: string) {
        const cached = externalSpriteCache.get(relativePath);
        if (!cached) throw new Error(`未预加载外部素材精灵：${relativePath}`);
        return cached;
      },
    });
    const outputDir = path.join(publicDir, 'assets', 'challenge', 'maps', patch.mapId);
    await fs.promises.mkdir(outputDir, { recursive: true });
    const groundOut = path.join(outputDir, 'ground.webp');
    const canopyOut = path.join(outputDir, 'canopy.webp');
    await Promise.all([
      sharp(ground.data, { raw: { width: ground.width, height: ground.height, channels: 4 } })
        .webp(WEBP_OPTIONS)
        .toFile(groundOut),
      sharp(canopy.data, { raw: { width: canopy.width, height: canopy.height, channels: 4 } })
        .webp(WEBP_OPTIONS)
        .toFile(canopyOut),
    ]);
    maps.push(patch.mapId);
    files.push(groundOut, canopyOut);
  }
  return { maps, files };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const only = process.argv.slice(2).filter(argument => !argument.startsWith('--'));
  const report = await paintChallengeMaps({ only });
  console.log(`已生成 ${report.maps.length} 张挑战模式覆盖贴图：${report.maps.join('、')}`);
}
