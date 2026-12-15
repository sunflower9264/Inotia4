import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { ACT1_2_PAINTS } from './challenge-regions/act1-2-paint.ts';
import { ACT3_5_PAINTS } from './challenge-regions/act3-5-paint.ts';
import { ACT6_8_PAINTS } from './challenge-regions/act6-8-paint.ts';
import { ACT9_PAINTS } from './challenge-regions/act9-paint.ts';
import { Canvas, type PaintDefinition } from './challenge-regions/canvas.ts';
import { INTERNAL_PAINTS } from './challenge-regions/internal-paint.ts';
import { TileLibrary } from './challenge-regions/tilemap.ts';
import { CHALLENGE_PREVIEW_ENTRIES } from './warrior-viewer/challenge-model.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_PUBLIC_DIR = path.join(ROOT, 'public');
const DEFAULT_ASSET_SOURCE_DIR = path.join(ROOT, 'asset-source');
const WEBP_OPTIONS = { lossless: true, exact: true, effort: 6 } as const;

export interface ChallengeMapPatch extends PaintDefinition {
  readonly mapId: string;
}

const PAINT_BY_MAP: Readonly<Record<string, PaintDefinition | undefined>> = {
  ...ACT1_2_PAINTS,
  ...ACT3_5_PAINTS,
  ...ACT6_8_PAINTS,
  ...ACT9_PAINTS,
  ...INTERNAL_PAINTS,
};

function buildUniqueMapPatches(): readonly ChallengeMapPatch[] {
  const seen = new Set<string>();
  const patches: ChallengeMapPatch[] = [];
  for (const entry of CHALLENGE_PREVIEW_ENTRIES) {
    if (seen.has(entry.mapId)) continue;
    seen.add(entry.mapId);
    const definition = PAINT_BY_MAP[entry.mapId];
    if (!definition) continue;
    patches.push({ mapId: entry.mapId, ...definition });
  }
  return patches;
}

export const CHALLENGE_MAP_PATCHES: readonly ChallengeMapPatch[] = buildUniqueMapPatches();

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
  const onlySet = options.only?.length ? new Set(options.only) : null;
  const patches = onlySet
    ? CHALLENGE_MAP_PATCHES.filter(patch => onlySet.has(patch.mapId))
    : CHALLENGE_MAP_PATCHES;
  const externalGroundCache = new Map<string, Canvas>();
  const externalCanopyCache = new Map<string, Canvas>();
  const externalSpriteCache = new Map<string, Canvas>();
  let tileLibrary: TileLibrary | null = null;
  const getTileLibrary = (): TileLibrary => {
    if (!tileLibrary) tileLibrary = new TileLibrary(assetSourceDir);
    return tileLibrary;
  };

  const loadExternalGround = async (mapId: string): Promise<Canvas> => {
    const cached = externalGroundCache.get(mapId);
    if (cached) return cached;
    const file = path.join(publicDir, 'assets', 'maps', mapId, 'ground.webp');
    if (!fs.existsSync(file)) throw new Error(`找不到外部素材地图：${mapId}`);
    const canvas = await Canvas.decode(file);
    externalGroundCache.set(mapId, canvas);
    return canvas;
  };

  const loadExternalCanopy = async (mapId: string): Promise<Canvas> => {
    const cached = externalCanopyCache.get(mapId);
    if (cached) return cached;
    const file = path.join(publicDir, 'assets', 'maps', mapId, 'canopy.webp');
    if (!fs.existsSync(file)) throw new Error(`找不到外部素材顶层图：${mapId}`);
    const canvas = await Canvas.decode(file);
    externalCanopyCache.set(mapId, canvas);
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
    for (const mapId of patch.externalCanopyMaps ?? []) await loadExternalCanopy(mapId);
    for (const sprite of patch.externalSprites ?? []) await loadExternalSprite(sprite);
  }

  const maps: string[] = [];
  const files: string[] = [];
  for (const patch of patches) {
    let ground: Canvas;
    let canopy: Canvas;
    if (patch.editTiles) {
      const editor = getTileLibrary().openEditor(patch.mapId);
      patch.editTiles(editor);
      const rendered = await editor.render();
      ground = rendered.ground;
      canopy = rendered.canopy;
    } else {
      const sourceDir = path.join(publicDir, 'assets', 'maps', patch.mapId);
      const groundSource = path.join(sourceDir, 'ground.webp');
      const canopySource = path.join(sourceDir, 'canopy.webp');
      if (!fs.existsSync(groundSource) || !fs.existsSync(canopySource)) {
        throw new Error(`找不到地图原始贴图：${patch.mapId}`);
      }
      [ground, canopy] = await Promise.all([Canvas.decode(groundSource), Canvas.decode(canopySource)]);
    }

    if (patch.paint) {
      patch.paint({
        ground,
        canopy,
        externalGround(mapId: string) {
          const cached = externalGroundCache.get(mapId);
          if (!cached) throw new Error(`未预加载外部素材地图：${mapId}`);
          return cached;
        },
        externalCanopy(mapId: string) {
          const cached = externalCanopyCache.get(mapId);
          if (!cached) throw new Error(`未预加载外部素材顶层图：${mapId}`);
          return cached;
        },
        externalSprite(relativePath: string) {
          const cached = externalSpriteCache.get(relativePath);
          if (!cached) throw new Error(`未预加载外部素材精灵：${relativePath}`);
          return cached;
        },
      });
    }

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
