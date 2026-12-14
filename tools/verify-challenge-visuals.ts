import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { PROP_ATLAS_BY_KEY, PROP_ATLAS_PAGES } from '../src/generated/prop-atlas.ts';
import {
  CHALLENGE_PREVIEW_ENTRIES,
  featureOrigin,
  pointInTriggerRect,
  sortMapFeatures,
  type ChallengeMapFeature,
  type ChallengePreviewEntry,
  type ChallengeTriggerRect,
} from './warrior-viewer/challenge-model.ts';

/**
 * 渲染挑战模式 6 张代表性地图的真实游戏内合成视图（ground -> features -> canopy），
 * 生成缩放三栏对比图、全图标注图与总览图，同时执行几何与像素硬校验。
 */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_PUBLIC_DIR = path.join(ROOT, 'public');
const DEFAULT_OUT_DIR = path.join(ROOT, 'test-results', 'challenge-visuals');
const TILE_SIZE = 16;

interface RgbaImage {
  readonly width: number;
  readonly height: number;
  readonly data: Buffer;
}

interface AtlasFrameRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

interface LoadedPropAtlas {
  readonly image: RgbaImage;
  readonly frames: ReadonlyMap<string, AtlasFrameRect>;
}

interface ParsedMapDocument {
  readonly columns: number;
  readonly rows: number;
  readonly blocked: readonly boolean[];
  readonly water: readonly number[];
  readonly exits: readonly ChallengeTriggerRect[];
  readonly features: readonly ChallengeMapFeature[];
}

interface DiffSummary {
  readonly changedPixels: number;
  readonly bounds: ChallengeTriggerRect | null;
}

export interface VerifyMapSummary {
  readonly mapId: string;
  readonly width: number;
  readonly height: number;
  readonly groundChangedPixels: number;
  readonly canopyChangedPixels: number;
  readonly minExitDistance: number;
  readonly triggerFeatureOverlaps: number;
  readonly errors: readonly string[];
}

export interface VerifyChallengeVisualsOptions {
  publicDir?: string;
  outDir?: string;
}

export interface VerifyChallengeVisualsResult {
  readonly outDir: string;
  readonly summaries: readonly VerifyMapSummary[];
  readonly ok: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function escapeXml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

async function decodeRgba(file: string): Promise<RgbaImage> {
  const { data, info } = await sharp(file)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.channels !== 4) throw new Error(`解码通道数异常：${file}`);
  return { width: info.width, height: info.height, data };
}

function cloneRgba(image: RgbaImage): RgbaImage {
  return { width: image.width, height: image.height, data: Buffer.from(image.data) };
}

function dodgeChannel(background: number, foreground: number): number {
  if (background === 0) return 0;
  if (foreground === 255) return 255;
  return Math.min(255, Math.floor((background * 255) / (255 - foreground)));
}

function blendChannel(background: number, foreground: number, blend: string): number {
  switch (blend) {
    case 'add':
      return Math.min(255, background + foreground);
    case 'screen':
      return Math.round(255 - ((255 - background) * (255 - foreground)) / 255);
    case 'multiply':
      return Math.round((background * foreground) / 255);
    case 'color-dodge':
      return dodgeChannel(background, foreground);
    default:
      return foreground;
  }
}

function compositeRegion(
  dest: RgbaImage,
  src: RgbaImage,
  srcX: number,
  srcY: number,
  width: number,
  height: number,
  destX: number,
  destY: number,
  options: { flipX?: boolean; blend?: string } = {},
): void {
  const blend = options.blend ?? 'normal';
  for (let y = 0; y < height; y++) {
    const ty = destY + y;
    if (ty < 0 || ty >= dest.height) continue;
    const sy = srcY + y;
    if (sy < 0 || sy >= src.height) continue;
    for (let x = 0; x < width; x++) {
      const tx = destX + x;
      if (tx < 0 || tx >= dest.width) continue;
      const sx = options.flipX ? srcX + width - 1 - x : srcX + x;
      if (sx < 0 || sx >= src.width) continue;
      const si = (sy * src.width + sx) * 4;
      const saByte = src.data[si + 3]!;
      if (saByte === 0) continue;
      const di = (ty * dest.width + tx) * 4;
      const sr = src.data[si]!;
      const sg = src.data[si + 1]!;
      const sb = src.data[si + 2]!;
      const dr = dest.data[di]!;
      const dg = dest.data[di + 1]!;
      const db = dest.data[di + 2]!;
      const sa = saByte / 255;
      if (blend === 'normal') {
        const da = dest.data[di + 3]! / 255;
        const outA = sa + da * (1 - sa);
        if (outA <= 0) continue;
        const invSa = 1 - sa;
        dest.data[di] = Math.round((sr * sa + dr * da * invSa) / outA);
        dest.data[di + 1] = Math.round((sg * sa + dg * da * invSa) / outA);
        dest.data[di + 2] = Math.round((sb * sa + db * da * invSa) / outA);
        dest.data[di + 3] = Math.round(outA * 255);
      } else {
        const rr = blendChannel(dr, sr, blend);
        const rg = blendChannel(dg, sg, blend);
        const rb = blendChannel(db, sb, blend);
        dest.data[di] = Math.round(dr * (1 - sa) + rr * sa);
        dest.data[di + 1] = Math.round(dg * (1 - sa) + rg * sa);
        dest.data[di + 2] = Math.round(db * (1 - sa) + rb * sa);
      }
    }
  }
}

function renderInGameComposite(
  ground: RgbaImage,
  canopy: RgbaImage,
  features: readonly ChallengeMapFeature[],
  atlases: ReadonlyMap<string, LoadedPropAtlas>,
): RgbaImage {
  const out = cloneRgba(ground);
  for (const feature of sortMapFeatures(features)) {
    const ref = PROP_ATLAS_BY_KEY[feature.texture];
    if (!ref) continue;
    const atlas = atlases.get(ref.key);
    const frame = atlas?.frames.get(ref.frame);
    if (!atlas || !frame) continue;
    const { x: left, y: top } = featureOrigin(feature);
    compositeRegion(out, atlas.image, frame.x, frame.y, frame.w, frame.h, left, top, {
      flipX: feature.flip,
      blend: feature.blend,
    });
  }
  compositeRegion(out, canopy, 0, 0, canopy.width, canopy.height, 0, 0);
  return out;
}

function diffImages(before: RgbaImage, after: RgbaImage): DiffSummary {
  let changedPixels = 0;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < before.height; y++) {
    for (let x = 0; x < before.width; x++) {
      const i = (y * before.width + x) * 4;
      if (
        before.data[i] !== after.data[i] ||
        before.data[i + 1] !== after.data[i + 1] ||
        before.data[i + 2] !== after.data[i + 2] ||
        before.data[i + 3] !== after.data[i + 3]
      ) {
        changedPixels++;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  return {
    changedPixels,
    bounds: changedPixels > 0 ? { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 } : null,
  };
}

function cropAndZoom(
  image: RgbaImage,
  cropX: number,
  cropY: number,
  cropW: number,
  cropH: number,
  zoom: number,
): RgbaImage {
  const outW = cropW * zoom;
  const outH = cropH * zoom;
  const data = Buffer.alloc(outW * outH * 4);
  for (let y = 0; y < cropH; y++) {
    const sy = cropY + y;
    for (let x = 0; x < cropW; x++) {
      const sx = cropX + x;
      let r = 17;
      let g = 21;
      let b = 19;
      let a = 255;
      if (sx >= 0 && sy >= 0 && sx < image.width && sy < image.height) {
        const si = (sy * image.width + sx) * 4;
        r = image.data[si]!;
        g = image.data[si + 1]!;
        b = image.data[si + 2]!;
        a = image.data[si + 3]!;
      }
      for (let zy = 0; zy < zoom; zy++) {
        const dy = y * zoom + zy;
        for (let zx = 0; zx < zoom; zx++) {
          const dx = x * zoom + zx;
          const di = (dy * outW + dx) * 4;
          data[di] = r;
          data[di + 1] = g;
          data[di + 2] = b;
          data[di + 3] = a;
        }
      }
    }
  }
  return { width: outW, height: outH, data };
}

function parseMapFile(file: string): ParsedMapDocument {
  const raw: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!isRecord(raw) || typeof raw.columns !== 'number' || typeof raw.rows !== 'number' || !Array.isArray(raw.blocked)) {
    throw new Error(`地图 JSON 格式异常：${file}`);
  }
  const blocked = raw.blocked.map(cell => Boolean(cell));
  const water = Array.isArray(raw.water)
    ? raw.water.filter((index): index is number => typeof index === 'number')
    : [];
  const exits: ChallengeTriggerRect[] = [];
  if (Array.isArray(raw.exits)) {
    for (const item of raw.exits) {
      if (!isRecord(item)) continue;
      const { x, y, width, height } = item;
      if (typeof x === 'number' && typeof y === 'number' && typeof width === 'number' && typeof height === 'number') {
        exits.push({ x, y, width, height });
      }
    }
  }
  const features: ChallengeMapFeature[] = [];
  if (Array.isArray(raw.features)) {
    for (const item of raw.features) {
      if (!isRecord(item)) continue;
      const { texture, x, y, offsetX, offsetY, width, flip, blend } = item;
      if (
        typeof texture === 'string' &&
        typeof x === 'number' &&
        typeof y === 'number' &&
        typeof offsetX === 'number' &&
        typeof offsetY === 'number' &&
        typeof width === 'number'
      ) {
        features.push({
          texture,
          x,
          y,
          offsetX,
          offsetY,
          width,
          flip: Boolean(flip),
          blend: typeof blend === 'string' ? blend : 'normal',
        });
      }
    }
  }
  return { columns: raw.columns, rows: raw.rows, blocked, water, exits, features };
}

async function loadPropAtlases(publicDir: string): Promise<Map<string, LoadedPropAtlas>> {
  const result = new Map<string, LoadedPropAtlas>();
  for (const page of PROP_ATLAS_PAGES) {
    const imageFile = path.join(publicDir, page.file);
    const dataFile = path.join(publicDir, page.data);
    const image = await decodeRgba(imageFile);
    const raw: unknown = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
    if (!isRecord(raw) || !isRecord(raw.frames)) {
      throw new Error(`物件图集 JSON 异常：${dataFile}`);
    }
    const frames = new Map<string, AtlasFrameRect>();
    for (const [name, entry] of Object.entries(raw.frames)) {
      if (!isRecord(entry) || !isRecord(entry.frame)) continue;
      const { x, y, w, h } = entry.frame;
      if (typeof x === 'number' && typeof y === 'number' && typeof w === 'number' && typeof h === 'number') {
        frames.set(name, { x, y, w, h });
      }
    }
    result.set(page.key, { image, frames });
  }
  return result;
}

function rectsOverlap(a: ChallengeTriggerRect, b: ChallengeTriggerRect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

function computeCenteredCrop(
  mapWidth: number,
  mapHeight: number,
  entry: ChallengePreviewEntry,
  diffBounds: ChallengeTriggerRect | null,
  targetW: number,
  targetH: number,
): ChallengeTriggerRect {
  let minX = Math.min(entry.trigger.x, entry.spawn.x - 16);
  let minY = Math.min(entry.trigger.y, entry.spawn.y - 16);
  let maxX = Math.max(entry.trigger.x + entry.trigger.width, entry.spawn.x + 16);
  let maxY = Math.max(entry.trigger.y + entry.trigger.height, entry.spawn.y + 16);
  if (diffBounds) {
    minX = Math.min(minX, diffBounds.x);
    minY = Math.min(minY, diffBounds.y);
    maxX = Math.max(maxX, diffBounds.x + diffBounds.width);
    maxY = Math.max(maxY, diffBounds.y + diffBounds.height);
  }
  const cropW = Math.min(mapWidth, Math.max(targetW, maxX - minX + 36));
  const cropH = Math.min(mapHeight, Math.max(targetH, maxY - minY + 36));
  const cx = Math.round((minX + maxX) / 2);
  const cy = Math.round((minY + maxY) / 2);
  const x = Math.max(0, Math.min(mapWidth - cropW, cx - Math.floor(cropW / 2)));
  const y = Math.max(0, Math.min(mapHeight - cropH, cy - Math.floor(cropH / 2)));
  return { x, y, width: cropW, height: cropH };
}

function markersSvg(
  width: number,
  height: number,
  offsetX: number,
  offsetY: number,
  zoom: number,
  entry: ChallengePreviewEntry,
  map: ParsedMapDocument,
  includeTiles: boolean,
): string {
  const parts: string[] = [];
  if (includeTiles) {
    const waterSet = new Set(map.water);
    for (let row = 0; row < map.rows; row++) {
      for (let col = 0; col < map.columns; col++) {
        const index = row * map.columns + col;
        const rx = (col * TILE_SIZE - offsetX) * zoom;
        const ry = (row * TILE_SIZE - offsetY) * zoom;
        const size = TILE_SIZE * zoom;
        if (waterSet.has(index)) {
          parts.push(`<rect x="${rx}" y="${ry}" width="${size}" height="${size}" fill="rgba(48,152,255,0.34)"/>`);
        } else if (map.blocked[index]) {
          parts.push(`<rect x="${rx}" y="${ry}" width="${size}" height="${size}" fill="rgba(224,62,62,0.20)"/>`);
        }
      }
    }
  }
  for (const exit of map.exits) {
    const rx = (exit.x - offsetX) * zoom;
    const ry = (exit.y - offsetY) * zoom;
    const rw = exit.width * zoom;
    const rh = exit.height * zoom;
    if (rx + rw < 0 || ry + rh < 0 || rx > width || ry > height) continue;
    parts.push(
      `<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="rgba(85,224,125,0.18)" stroke="#55e07d" stroke-width="2" stroke-dasharray="6 4"/>`,
    );
  }
  const tx = (entry.trigger.x - offsetX) * zoom;
  const ty = (entry.trigger.y - offsetY) * zoom;
  const tw = entry.trigger.width * zoom;
  const th = entry.trigger.height * zoom;
  parts.push(
    `<rect x="${tx}" y="${ty}" width="${tw}" height="${th}" fill="rgba(255,95,216,0.18)" stroke="#ff5fd8" stroke-width="2.5" stroke-dasharray="7 4"/>`,
  );
  const sx = (entry.spawn.x - offsetX) * zoom;
  const sy = (entry.spawn.y - offsetY) * zoom;
  parts.push(
    `<circle cx="${sx}" cy="${sy}" r="8" fill="none" stroke="#7cf0ff" stroke-width="2.5"/>`,
    `<line x1="${sx - 12}" y1="${sy}" x2="${sx + 12}" y2="${sy}" stroke="#7cf0ff" stroke-width="2.5"/>`,
    `<line x1="${sx}" y1="${sy - 12}" x2="${sx}" y2="${sy + 12}" stroke="#7cf0ff" stroke-width="2.5"/>`,
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${parts.join('')}</svg>`;
}

function headerBarSvg(
  width: number,
  height: number,
  labels: readonly { x: number; text: string }[],
  fontSize = 13,
): string {
  const texts = labels
    .map(
      label =>
        `<text x="${label.x}" y="${Math.round(height * 0.68)}" fill="#eef3ee" font-family="DejaVu Sans, sans-serif" font-size="${fontSize}" font-weight="600">${escapeXml(label.text)}</text>`,
    )
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="#171d1a"/>${texts}</svg>`;
}

async function rawToPngBuffer(image: RgbaImage): Promise<Buffer> {
  return sharp(image.data, {
    raw: { width: image.width, height: image.height, channels: 4 },
  })
    .png()
    .toBuffer();
}

function validateGeometry(
  entry: ChallengePreviewEntry,
  map: ParsedMapDocument,
  groundDiff: DiffSummary,
  atlases: ReadonlyMap<string, LoadedPropAtlas>,
): { errors: string[]; minExitDistance: number; triggerFeatureOverlaps: number } {
  const errors: string[] = [];
  const mapWidth = map.columns * TILE_SIZE;
  const mapHeight = map.rows * TILE_SIZE;
  const waterSet = new Set(map.water);

  if (
    entry.trigger.x < 0 ||
    entry.trigger.y < 0 ||
    entry.trigger.x + entry.trigger.width > mapWidth ||
    entry.trigger.y + entry.trigger.height > mapHeight
  ) {
    errors.push(`trigger out of bounds: ${JSON.stringify(entry.trigger)} vs ${mapWidth}x${mapHeight}`);
  }

  const exitCells: [number, number][] = [];
  for (const exit of map.exits) {
    for (let px = exit.x; px < exit.x + exit.width; px += TILE_SIZE) {
      for (let py = exit.y; py < exit.y + exit.height; py += TILE_SIZE) {
        exitCells.push([Math.floor(px / TILE_SIZE), Math.floor(py / TILE_SIZE)]);
      }
    }
  }

  let minExitDistance = Infinity;
  for (let px = entry.trigger.x; px < entry.trigger.x + entry.trigger.width; px += TILE_SIZE) {
    for (let py = entry.trigger.y; py < entry.trigger.y + entry.trigger.height; py += TILE_SIZE) {
      const col = Math.floor(px / TILE_SIZE);
      const row = Math.floor(py / TILE_SIZE);
      const index = row * map.columns + col;
      if (map.blocked[index] !== false) {
        errors.push(`trigger cell (${col},${row}) is blocked`);
      }
      if (waterSet.has(index)) {
        errors.push(`trigger cell (${col},${row}) is water`);
      }
      for (const [ex, ey] of exitCells) {
        const dist = Math.max(Math.abs(col - ex), Math.abs(row - ey));
        if (dist < minExitDistance) minExitDistance = dist;
        if (dist < 3) {
          errors.push(`trigger cell (${col},${row}) is within distance ${dist} (< 3) of exit (${ex},${ey})`);
        }
      }
    }
  }

  const spawnCol = Math.floor(entry.spawn.x / TILE_SIZE);
  const spawnRow = Math.floor(entry.spawn.y / TILE_SIZE);
  if (spawnCol < 0 || spawnCol >= map.columns || spawnRow < 0 || spawnRow >= map.rows) {
    errors.push(`spawn out of bounds: (${entry.spawn.x},${entry.spawn.y})`);
  } else {
    const spawnIndex = spawnRow * map.columns + spawnCol;
    if (map.blocked[spawnIndex] !== false) {
      errors.push(`spawn tile (${spawnCol},${spawnRow}) is blocked`);
    }
    if (waterSet.has(spawnIndex)) {
      errors.push(`spawn tile (${spawnCol},${spawnRow}) is water`);
    }
  }

  if (pointInTriggerRect(entry.spawn, entry.trigger)) {
    errors.push(`spawn (${entry.spawn.x},${entry.spawn.y}) lies inside trigger rect`);
  }

  if (groundDiff.changedPixels === 0) {
    errors.push('challenge ground.webp has 0 changed pixels vs original');
  }

  let triggerFeatureOverlaps = 0;
  for (const feature of map.features) {
    const ref = PROP_ATLAS_BY_KEY[feature.texture];
    const frame = ref ? atlases.get(ref.key)?.frames.get(ref.frame) : undefined;
    if (!frame) continue;
    const origin = featureOrigin(feature);
    const bounds: ChallengeTriggerRect = { x: origin.x, y: origin.y, width: frame.w, height: frame.h };
    if (rectsOverlap(bounds, entry.trigger)) triggerFeatureOverlaps++;
  }

  return { errors, minExitDistance, triggerFeatureOverlaps };
}

export async function verifyChallengeVisuals(
  options: VerifyChallengeVisualsOptions = {},
): Promise<VerifyChallengeVisualsResult> {
  const publicDir = options.publicDir ?? DEFAULT_PUBLIC_DIR;
  const outDir = options.outDir ?? DEFAULT_OUT_DIR;
  await fs.promises.mkdir(outDir, { recursive: true });
  const atlases = await loadPropAtlases(publicDir);

  const summaries: VerifyMapSummary[] = [];
  const overviewCards: { mapId: string; buffer: Buffer }[] = [];
  const overviewTileW = 160;
  const overviewTileH = 140;
  const overviewZoom = 2;
  const overviewPanelW = overviewTileW * overviewZoom;
  const overviewPanelH = overviewTileH * overviewZoom;
  const overviewHeaderH = 26;
  const overviewGap = 2;
  const overviewCardW = overviewPanelW * 2 + overviewGap;
  const overviewCardH = overviewPanelH + overviewHeaderH;

  for (const entry of CHALLENGE_PREVIEW_ENTRIES) {
    const mapFile = path.join(publicDir, 'content', 'maps', `${entry.mapId}.json`);
    const origGroundFile = path.join(publicDir, 'assets', 'maps', entry.mapId, 'ground.webp');
    const origCanopyFile = path.join(publicDir, 'assets', 'maps', entry.mapId, 'canopy.webp');
    const chalGroundFile = path.join(publicDir, 'assets', 'challenge', 'maps', entry.mapId, 'ground.webp');
    const chalCanopyFile = path.join(publicDir, 'assets', 'challenge', 'maps', entry.mapId, 'canopy.webp');

    const map = parseMapFile(mapFile);
    const [origGround, origCanopy, chalGround, chalCanopy] = await Promise.all([
      decodeRgba(origGroundFile),
      decodeRgba(origCanopyFile),
      decodeRgba(chalGroundFile),
      decodeRgba(chalCanopyFile),
    ]);

    const errors: string[] = [];
    if (origGround.width !== chalGround.width || origGround.height !== chalGround.height) {
      errors.push(`ground dimensions mismatch: ${chalGround.width}x${chalGround.height} vs ${origGround.width}x${origGround.height}`);
    }
    if (origCanopy.width !== chalCanopy.width || origCanopy.height !== chalCanopy.height) {
      errors.push(`canopy dimensions mismatch: ${chalCanopy.width}x${chalCanopy.height} vs ${origCanopy.width}x${origCanopy.height}`);
    }

    const groundDiff = diffImages(origGround, chalGround);
    const canopyDiff = diffImages(origCanopy, chalCanopy);
    const geo = validateGeometry(entry, map, groundDiff, atlases);
    errors.push(...geo.errors);

    const origComposite = renderInGameComposite(origGround, origCanopy, map.features, atlases);
    const chalComposite = renderInGameComposite(chalGround, chalCanopy, map.features, atlases);

    const compareZoom = 3;
    const compareCrop = computeCenteredCrop(
      origGround.width,
      origGround.height,
      entry,
      groundDiff.bounds,
      160,
      144,
    );
    const panelW = compareCrop.width * compareZoom;
    const panelH = compareCrop.height * compareZoom;
    const headerH = 28;
    const dividerW = 4;
    const compareTotalW = panelW * 3 + dividerW * 2;
    const compareTotalH = headerH + panelH;

    const origPanel = await rawToPngBuffer(
      cropAndZoom(origComposite, compareCrop.x, compareCrop.y, compareCrop.width, compareCrop.height, compareZoom),
    );
    const chalPanel = await rawToPngBuffer(
      cropAndZoom(chalComposite, compareCrop.x, compareCrop.y, compareCrop.width, compareCrop.height, compareZoom),
    );
    const markerOverlay = Buffer.from(
      markersSvg(panelW, panelH, compareCrop.x, compareCrop.y, compareZoom, entry, map, false),
    );
    const compareHeader = Buffer.from(
      headerBarSvg(compareTotalW, headerH, [
        { x: 10, text: `${entry.mapId} | Original` },
        { x: panelW + dividerW + 10, text: 'Challenge (ground + features + canopy)' },
        { x: (panelW + dividerW) * 2 + 10, text: 'Challenge + Markers' },
      ]),
    );

    await sharp({
      create: { width: compareTotalW, height: compareTotalH, channels: 4, background: { r: 14, g: 18, b: 16, alpha: 1 } },
    })
      .composite([
        { input: compareHeader, left: 0, top: 0 },
        { input: origPanel, left: 0, top: headerH },
        { input: chalPanel, left: panelW + dividerW, top: headerH },
        { input: chalPanel, left: (panelW + dividerW) * 2, top: headerH },
        { input: markerOverlay, left: (panelW + dividerW) * 2, top: headerH },
      ])
      .png()
      .toFile(path.join(outDir, `${entry.mapId}-compare.png`));

    const fullZoom = 2;
    const fullW = chalComposite.width * fullZoom;
    const fullH = chalComposite.height * fullZoom;
    const fullImg = await rawToPngBuffer(
      cropAndZoom(chalComposite, 0, 0, chalComposite.width, chalComposite.height, fullZoom),
    );
    const fullOverlay = Buffer.from(
      markersSvg(fullW, fullH, 0, 0, fullZoom, entry, map, true),
    );
    const fullHeader = Buffer.from(
      headerBarSvg(
        fullW,
        headerH,
        [
          {
            x: 8,
            text: `${entry.mapId} (${chalComposite.width}x${chalComposite.height}) | Red:Blocked Blue:Water Grn:Exit Mag:Trig Cyn:Spawn`,
          },
        ],
        fullW < 620 ? 9 : fullW < 820 ? 10 : 12,
      ),
    );
    await sharp({
      create: { width: fullW, height: fullH + headerH, channels: 4, background: { r: 14, g: 18, b: 16, alpha: 1 } },
    })
      .composite([
        { input: fullHeader, left: 0, top: 0 },
        { input: fullImg, left: 0, top: headerH },
        { input: fullOverlay, left: 0, top: headerH },
      ])
      .png()
      .toFile(path.join(outDir, `${entry.mapId}-full.png`));

    const ovCx = Math.round(
      ((groundDiff.bounds ? groundDiff.bounds.x + groundDiff.bounds.width / 2 : entry.trigger.x + entry.trigger.width / 2) +
        (entry.trigger.x + entry.trigger.width / 2)) / 2,
    );
    const ovCy = Math.round(
      ((groundDiff.bounds ? groundDiff.bounds.y + groundDiff.bounds.height / 2 : entry.trigger.y + entry.trigger.height / 2) +
        (entry.trigger.y + entry.trigger.height / 2)) / 2,
    );
    const ovX = Math.max(0, Math.min(origGround.width - overviewTileW, ovCx - Math.floor(overviewTileW / 2)));
    const ovY = Math.max(0, Math.min(origGround.height - overviewTileH, ovCy - Math.floor(overviewTileH / 2)));
    const ovOrig = await rawToPngBuffer(
      cropAndZoom(origComposite, ovX, ovY, overviewTileW, overviewTileH, overviewZoom),
    );
    const ovChal = await rawToPngBuffer(
      cropAndZoom(chalComposite, ovX, ovY, overviewTileW, overviewTileH, overviewZoom),
    );
    const ovHeader = Buffer.from(
      headerBarSvg(
        overviewCardW,
        overviewHeaderH,
        [
          { x: 8, text: `${entry.mapId} (Original)` },
          { x: overviewPanelW + overviewGap + 8, text: `Challenge (ground:${groundDiff.changedPixels}px canopy:${canopyDiff.changedPixels}px)` },
        ],
        11,
      ),
    );
    const cardBuffer = await sharp({
      create: { width: overviewCardW, height: overviewCardH, channels: 4, background: { r: 22, g: 28, b: 25, alpha: 1 } },
    })
      .composite([
        { input: ovHeader, left: 0, top: 0 },
        { input: ovOrig, left: 0, top: overviewHeaderH },
        { input: ovChal, left: overviewPanelW + overviewGap, top: overviewHeaderH },
      ])
      .png()
      .toBuffer();
    overviewCards.push({ mapId: entry.mapId, buffer: cardBuffer });

    summaries.push({
      mapId: entry.mapId,
      width: origGround.width,
      height: origGround.height,
      groundChangedPixels: groundDiff.changedPixels,
      canopyChangedPixels: canopyDiff.changedPixels,
      minExitDistance: geo.minExitDistance,
      triggerFeatureOverlaps: geo.triggerFeatureOverlaps,
      errors,
    });
  }

  const cols = 2;
  const rows = Math.ceil(overviewCards.length / cols);
  const pad = 12;
  const sheetW = pad + cols * (overviewCardW + pad);
  const sheetH = pad + rows * (overviewCardH + pad);
  const sheetComposites = overviewCards.map((card, index) => ({
    input: card.buffer,
    left: pad + (index % cols) * (overviewCardW + pad),
    top: pad + Math.floor(index / cols) * (overviewCardH + pad),
  }));

  await sharp({
    create: { width: sheetW, height: sheetH, channels: 4, background: { r: 10, g: 13, b: 12, alpha: 1 } },
  })
    .composite(sheetComposites)
    .png()
    .toFile(path.join(outDir, 'overview-sheet.png'));

  const ok = summaries.every(summary => summary.errors.length === 0);
  return { outDir, summaries, ok };
}

function parseOutDirArg(argv: readonly string[]): string {
  const index = argv.indexOf('--out');
  if (index >= 0 && argv[index + 1]) return path.resolve(argv[index + 1]!);
  return DEFAULT_OUT_DIR;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const outDir = parseOutDirArg(process.argv.slice(2));
  const result = await verifyChallengeVisuals({ outDir });
  for (const summary of result.summaries) {
    const status = summary.errors.length === 0 ? 'PASS' : 'FAIL';
    console.log(
      `[${status}] ${summary.mapId} (${summary.width}x${summary.height}) ` +
        `groundDiff=${summary.groundChangedPixels}px canopyDiff=${summary.canopyChangedPixels}px ` +
        `minExitDist=${summary.minExitDistance} triggerFeatureOverlaps=${summary.triggerFeatureOverlaps}`,
    );
    for (const error of summary.errors) {
      console.error(`  - ${error}`);
    }
  }
  console.log(`Visual artifacts written to: ${result.outDir}`);
  if (!result.ok) process.exitCode = 1;
}
