import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { CHALLENGE_PREVIEW_ENTRIES, type ChallengePreviewEntry } from './warrior-viewer/challenge-model.ts';

/**
 * 为挑战模式自在探索生成专用覆盖贴图。
 *
 * 只读取原地图的 ground / canopy 位图，在原地图其他位置复用原版像素
 * （岩洞入口、红毯、沙地、原有门洞）合成补丁后输出到
 * `public/assets/challenge/maps/<mapId>/`，不修改原地图文件。
 */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_PUBLIC_DIR = path.join(ROOT, 'public');
const WEBP_OPTIONS = { lossless: true, exact: true, effort: 6 } as const;
const ARCH_SOURCE_MAP = 'shadow-forest-east';
const ARCH_SOURCE_RECT = { x: 566, y: 396, width: 52, height: 52 } as const;

type Rgb = readonly [number, number, number];

interface CopyOptions {
  readonly flipX?: boolean;
  readonly feather?: number;
  readonly mask?: (r: number, g: number, b: number) => boolean;
  readonly replace?: boolean;
}

interface PatchContext {
  readonly ground: Canvas;
  readonly canopy: Canvas;
  readonly originalGround: Canvas;
  readonly originalCanopy: Canvas;
  readonly externalGround: (mapId: string) => Canvas;
}

interface ChallengeMapPatch extends ChallengePreviewEntry {
  readonly externalMaps?: readonly string[];
  readonly paint: (context: PatchContext) => void;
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

  clone(): Canvas {
    return new Canvas(this.width, this.height, Buffer.from(this.data));
  }

  set(x: number, y: number, color: Rgb, alpha = 255): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const index = (y * this.width + x) * 4;
    this.data[index] = color[0];
    this.data[index + 1] = color[1];
    this.data[index + 2] = color[2];
    this.data[index + 3] = alpha;
  }

  blend(x: number, y: number, color: Rgb, amount: number): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const index = (y * this.width + x) * 4;
    const a = Math.max(0, Math.min(1, amount));
    this.data[index] = Math.round(this.data[index]! * (1 - a) + color[0] * a);
    this.data[index + 1] = Math.round(this.data[index + 1]! * (1 - a) + color[1] * a);
    this.data[index + 2] = Math.round(this.data[index + 2]! * (1 - a) + color[2] * a);
  }

  copyFrom(
    source: Canvas,
    sourceX: number,
    sourceY: number,
    width: number,
    height: number,
    destX: number,
    destY: number,
    options: CopyOptions = {},
  ): void {
    const feather = options.feather ?? 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const tx = destX + x;
        const ty = destY + y;
        if (tx < 0 || ty < 0 || tx >= this.width || ty >= this.height) continue;
        const sx = options.flipX ? sourceX + width - 1 - x : sourceX + x;
        const sy = sourceY + y;
        if (sx < 0 || sy < 0 || sx >= source.width || sy >= source.height) continue;
        const sourceIndex = (sy * source.width + sx) * 4;
        const r = source.data[sourceIndex]!;
        const g = source.data[sourceIndex + 1]!;
        const b = source.data[sourceIndex + 2]!;
        if (options.mask && !options.mask(r, g, b)) continue;
        let amount = 1;
        if (feather > 0) {
          const edge = Math.min(x, y, width - 1 - x, height - 1 - y);
          amount = Math.min(1, edge / feather);
        }
        if (amount <= 0) continue;
        if (options.replace && amount >= 1) {
          this.set(tx, ty, [r, g, b], 255);
        } else {
          this.blend(tx, ty, [r, g, b], amount);
          const destIndex = (ty * this.width + tx) * 4;
          this.data[destIndex + 3] = 255;
        }
      }
    }
  }

  clearAlpha(x: number, y: number): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    this.data[(y * this.width + x) * 4 + 3] = 0;
  }

  clearRect(x: number, y: number, width: number, height: number): void {
    for (let yy = y; yy < y + height; yy++) {
      for (let xx = x; xx < x + width; xx++) this.clearAlpha(xx, yy);
    }
  }
}

function paintForestCave(context: PatchContext): void {
  const { ground, canopy, originalGround } = context;
  ground.copyFrom(
    originalGround,
    ARCH_SOURCE_RECT.x,
    ARCH_SOURCE_RECT.y,
    ARCH_SOURCE_RECT.width,
    ARCH_SOURCE_RECT.height,
    420,
    18,
    { feather: 9 },
  );
  canopy.clearRect(408, 10, 78, 76);
}

function paintChurchCarpet(context: PatchContext): void {
  const { ground, originalGround } = context;
  const carpet = (r: number, g: number, b: number) => r - g > 40 && r - b > 40 && r > 45;
  ground.copyFrom(originalGround, 48, 322, 96, 46, 420, 258, {
    flipX: true,
    mask: carpet,
    replace: true,
  });
}

function paintKamuranCave(context: PatchContext): void {
  const archGround = context.externalGround(ARCH_SOURCE_MAP);
  context.ground.copyFrom(
    archGround,
    ARCH_SOURCE_RECT.x,
    ARCH_SOURCE_RECT.y,
    ARCH_SOURCE_RECT.width,
    ARCH_SOURCE_RECT.height,
    112,
    64,
    { feather: 9 },
  );
  context.canopy.clearRect(104, 56, 68, 68);
}

function paintDesertOpening(context: PatchContext): void {
  context.ground.copyFrom(context.originalGround, 450, 266, 64, 80, 0, 88, {
    flipX: true,
    feather: 14,
  });
}

function paintAbyssPortal(context: PatchContext): void {
  const { ground, originalGround } = context;
  const seedX = 517;
  const seedY = 110;
  const minX = 500;
  const maxX = 536;
  const minY = 74;
  const maxY = 146;
  const luminance = (x: number, y: number): number => {
    if (x < 0 || y < 0 || x >= originalGround.width || y >= originalGround.height) return 999;
    const index = (y * originalGround.width + x) * 4;
    return originalGround.data[index]! + originalGround.data[index + 1]! + originalGround.data[index + 2]!;
  };
  const seen = new Set<number>();
  const stack: [number, number][] = [[seedX, seedY]];
  const component: [number, number][] = [];
  while (stack.length) {
    const [x, y] = stack.pop()!;
    if (x < minX || x > maxX || y < minY || y > maxY) continue;
    const key = y * 1000 + x;
    if (seen.has(key)) continue;
    if (luminance(x, y) > 60) continue;
    seen.add(key);
    component.push([x, y]);
    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  for (const [x, y] of component) {
    const vertical = (y - 81) / 59;
    const wave = 0.5 + 0.5 * Math.sin(x * 0.9 + y * 0.35);
    const strength = 0.14 + vertical * 0.1 + wave * 0.06;
    ground.blend(x, y, [62, 172, 204], strength);
  }
  for (const [x, y] of component) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (seen.has(ny * 1000 + nx)) continue;
      if (nx < minX || nx > maxX || ny < minY || ny > maxY) continue;
      ground.blend(nx, ny, [86, 196, 222], 0.34);
    }
  }
  for (let y = 136; y <= 160; y++) {
    for (let x = 490; x <= 540; x++) {
      const dx = (x - 514) / 28;
      const dy = (y - 148) / 15;
      const distance = Math.sqrt(dx * dx + dy * dy);
      if (distance >= 1) continue;
      ground.blend(x, y, [52, 150, 178], (1 - distance) * 0.2);
    }
  }
}

function paintSealedCave(context: PatchContext): void {
  const source = context.externalGround(ARCH_SOURCE_MAP);
  context.ground.copyFrom(
    source,
    ARCH_SOURCE_RECT.x,
    ARCH_SOURCE_RECT.y,
    ARCH_SOURCE_RECT.width,
    ARCH_SOURCE_RECT.height,
    196,
    20,
    { feather: 9 },
  );
  context.canopy.clearRect(188, 12, 68, 68);
}

const PAINT_BY_MAP: Readonly<Record<string, { paint: (context: PatchContext) => void; externalMaps?: readonly string[] } | undefined>> = {
  'shadow-forest-east': { paint: paintForestCave },
  'sanctus-church': { paint: paintChurchCarpet },
  'kamuran-wilderness-cave-018dc18d': { paint: paintKamuranCave, externalMaps: [ARCH_SOURCE_MAP] },
  'hakan-desert-1-f08340a0': { paint: paintDesertOpening },
  'hall-of-abyss-f7a501f5': { paint: paintAbyssPortal },
  'sealed-dungeon-1-3-3275afd4': { paint: paintSealedCave, externalMaps: [ARCH_SOURCE_MAP] },
};

export const CHALLENGE_MAP_PATCHES: readonly ChallengeMapPatch[] = CHALLENGE_PREVIEW_ENTRIES.flatMap(entry => {
  const definition = PAINT_BY_MAP[entry.mapId];
  if (!definition) return [];
  return [{ ...entry, ...definition }];
});

export interface PaintChallengeMapsOptions {
  publicDir?: string;
  only?: readonly string[];
}

export interface PaintChallengeMapsReport {
  maps: string[];
  files: string[];
}

export async function paintChallengeMaps(options: PaintChallengeMapsOptions = {}): Promise<PaintChallengeMapsReport> {
  const publicDir = options.publicDir ?? DEFAULT_PUBLIC_DIR;
  const patches = options.only?.length
    ? CHALLENGE_MAP_PATCHES.filter(patch => options.only!.includes(patch.mapId))
    : CHALLENGE_MAP_PATCHES;
  const externalCache = new Map<string, Canvas>();
  const loadExternalGround = async (mapId: string): Promise<Canvas> => {
    const cached = externalCache.get(mapId);
    if (cached) return cached;
    const file = path.join(publicDir, 'assets', 'maps', mapId, 'ground.webp');
    if (!fs.existsSync(file)) throw new Error(`找不到外部素材地图：${mapId}`);
    const canvas = await Canvas.decode(file);
    externalCache.set(mapId, canvas);
    return canvas;
  };
  for (const patch of patches) {
    for (const mapId of patch.externalMaps ?? []) await loadExternalGround(mapId);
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
    const originalGround = ground.clone();
    const originalCanopy = canopy.clone();
    patch.paint({
      ground,
      canopy,
      originalGround,
      originalCanopy,
      externalGround(mapId: string) {
        const cached = externalCache.get(mapId);
        if (!cached) throw new Error(`未预加载外部素材地图：${mapId}`);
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
