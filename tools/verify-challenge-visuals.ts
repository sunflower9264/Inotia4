import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { PROP_ATLAS_BY_KEY, PROP_ATLAS_PAGES } from '../src/generated/prop-atlas.ts';
import {
  CHALLENGE_PREVIEW_ENTRIES,
  challengeEntriesForMap,
  featureOrigin,
  parseChallengeMapDocument,
  pointInTriggerRect,
  sortMapFeatures,
  type ChallengeMapDocument,
  type ChallengeMapFeature,
  type ChallengePreviewEntry,
  type ChallengeTriggerRect,
} from './warrior-viewer/challenge-model.ts';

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

interface DiffSummary {
  readonly changedPixels: number;
  readonly bounds: ChallengeTriggerRect | null;
}

export interface VerifyMapSummary {
  readonly entryId: string;
  readonly mapId: string;
  readonly width: number;
  readonly height: number;
  readonly groundChangedPixels: number;
  readonly localGroundChangedPixels: number;
  readonly canopyChangedPixels: number;
  readonly minExitDistance: number;
  readonly triggerFeatureOverlaps: number;
  readonly errors: readonly string[];
}

export interface VerifyChallengeVisualsOptions {
  publicDir?: string;
  outDir?: string;
  only?: readonly string[];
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

function diffImages(before: RgbaImage, after: RgbaImage, region?: ChallengeTriggerRect): DiffSummary {
  const x0 = region ? Math.max(0, region.x) : 0;
  const y0 = region ? Math.max(0, region.y) : 0;
  const x1 = region ? Math.min(before.width, region.x + region.width) : before.width;
  const y1 = region ? Math.min(before.height, region.y + region.height) : before.height;
  let changedPixels = 0;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -1;
  let maxY = -1;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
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

function parseMapFile(file: string): ChallengeMapDocument {
  const raw: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
  return parseChallengeMapDocument(raw, file);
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
  entries: readonly ChallengePreviewEntry[],
  activeId: string | null,
  map: ChallengeMapDocument,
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
  for (const entry of entries) {
    const isActive = activeId === null || entry.id === activeId;
    const trigStroke = isActive ? '#ff5fd8' : '#ffb84d';
    const trigFill = isActive ? 'rgba(255,95,216,0.18)' : 'rgba(255,184,77,0.15)';
    const tx = (entry.trigger.x - offsetX) * zoom;
    const ty = (entry.trigger.y - offsetY) * zoom;
    const tw = entry.trigger.width * zoom;
    const th = entry.trigger.height * zoom;
    parts.push(
      `<rect x="${tx}" y="${ty}" width="${tw}" height="${th}" fill="${trigFill}" stroke="${trigStroke}" stroke-width="2.5" stroke-dasharray="7 4"/>`,
    );
    const sx = (entry.spawn.x - offsetX) * zoom;
    const sy = (entry.spawn.y - offsetY) * zoom;
    const spStroke = isActive ? '#7cf0ff' : '#ffd27a';
    parts.push(
      `<circle cx="${sx}" cy="${sy}" r="8" fill="none" stroke="${spStroke}" stroke-width="2.5"/>`,
      `<line x1="${sx - 12}" y1="${sy}" x2="${sx + 12}" y2="${sy}" stroke="${spStroke}" stroke-width="2.5"/>`,
      `<line x1="${sx}" y1="${sy - 12}" x2="${sx}" y2="${sy + 12}" stroke="${spStroke}" stroke-width="2.5"/>`,
    );
  }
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
  siblings: readonly ChallengePreviewEntry[],
  map: ChallengeMapDocument,
  localDiff: DiffSummary,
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
  const siblingCells: { id: string; x: number; y: number }[] = [];
  for (const sibling of siblings) {
    if (sibling.id === entry.id) continue;
    for (let px = sibling.trigger.x; px < sibling.trigger.x + sibling.trigger.width; px += TILE_SIZE) {
      for (let py = sibling.trigger.y; py < sibling.trigger.y + sibling.trigger.height; py += TILE_SIZE) {
        siblingCells.push({ id: sibling.id, x: Math.floor(px / TILE_SIZE), y: Math.floor(py / TILE_SIZE) });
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
      for (const sib of siblingCells) {
        const dist = Math.max(Math.abs(col - sib.x), Math.abs(row - sib.y));
        if (dist < 3) {
          errors.push(`trigger cell (${col},${row}) is within distance ${dist} (< 3) of sibling door ${sib.id}`);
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
  for (const sibling of siblings) {
    if (sibling.id !== entry.id && pointInTriggerRect(entry.spawn, sibling.trigger)) {
      errors.push(`spawn (${entry.spawn.x},${entry.spawn.y}) lies inside sibling trigger ${sibling.id}`);
    }
  }

  if (localDiff.changedPixels === 0) {
    errors.push('challenge ground.webp has 0 changed pixels near this door trigger');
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

const OVERVIEW_TILE_W = 160;
const OVERVIEW_TILE_H = 140;
const OVERVIEW_ZOOM = 2;
const OVERVIEW_PANEL_W = OVERVIEW_TILE_W * OVERVIEW_ZOOM;
const OVERVIEW_PANEL_H = OVERVIEW_TILE_H * OVERVIEW_ZOOM;
const OVERVIEW_HEADER_H = 26;
const OVERVIEW_GAP = 2;
const OVERVIEW_CARD_W = OVERVIEW_PANEL_W * 2 + OVERVIEW_GAP;
const OVERVIEW_CARD_H = OVERVIEW_PANEL_H + OVERVIEW_HEADER_H;

interface LoadedMapRender {
  readonly map: ChallengeMapDocument;
  readonly origGround: RgbaImage;
  readonly origCanopy: RgbaImage;
  readonly chalGround: RgbaImage;
  readonly chalCanopy: RgbaImage;
  readonly origComposite: RgbaImage;
  readonly chalComposite: RgbaImage;
  readonly groundDiff: DiffSummary;
  readonly canopyDiff: DiffSummary;
  readonly dimensionErrors: readonly string[];
}

async function loadMapRender(
  mapId: string,
  publicDir: string,
  atlases: ReadonlyMap<string, LoadedPropAtlas>,
): Promise<LoadedMapRender> {
  const mapFile = path.join(publicDir, 'content', 'maps', `${mapId}.json`);
  const origGroundFile = path.join(publicDir, 'assets', 'maps', mapId, 'ground.webp');
  const origCanopyFile = path.join(publicDir, 'assets', 'maps', mapId, 'canopy.webp');
  const chalGroundFile = path.join(publicDir, 'assets', 'challenge', 'maps', mapId, 'ground.webp');
  const chalCanopyFile = path.join(publicDir, 'assets', 'challenge', 'maps', mapId, 'canopy.webp');

  const map = parseMapFile(mapFile);
  const [origGround, origCanopy, chalGround, chalCanopy] = await Promise.all([
    decodeRgba(origGroundFile),
    decodeRgba(origCanopyFile),
    decodeRgba(chalGroundFile),
    decodeRgba(chalCanopyFile),
  ]);

  const dimensionErrors: string[] = [];
  if (origGround.width !== chalGround.width || origGround.height !== chalGround.height) {
    dimensionErrors.push(`ground dimensions mismatch: ${chalGround.width}x${chalGround.height} vs ${origGround.width}x${origGround.height}`);
  }
  if (origCanopy.width !== chalCanopy.width || origCanopy.height !== chalCanopy.height) {
    dimensionErrors.push(`canopy dimensions mismatch: ${chalCanopy.width}x${chalCanopy.height} vs ${origCanopy.width}x${origCanopy.height}`);
  }

  const groundDiff = diffImages(origGround, chalGround);
  const canopyDiff = diffImages(origCanopy, chalCanopy);
  const origComposite = renderInGameComposite(origGround, origCanopy, map.features, atlases);
  const chalComposite = renderInGameComposite(chalGround, chalCanopy, map.features, atlases);

  return {
    map,
    origGround,
    origCanopy,
    chalGround,
    chalCanopy,
    origComposite,
    chalComposite,
    groundDiff,
    canopyDiff,
    dimensionErrors,
  };
}

async function writeEntryVisuals(
  entry: ChallengePreviewEntry,
  siblings: readonly ChallengePreviewEntry[],
  render: LoadedMapRender,
  outDir: string,
  atlases: ReadonlyMap<string, LoadedPropAtlas>,
): Promise<{ summary: VerifyMapSummary; card: Buffer }> {
  const localBox: ChallengeTriggerRect = {
    x: entry.trigger.x - 112,
    y: entry.trigger.y - 112,
    width: entry.trigger.width + 224,
    height: entry.trigger.height + 224,
  };
  const localDiff = diffImages(render.origGround, render.chalGround, localBox);
  const geo = validateGeometry(entry, siblings, render.map, localDiff, atlases);
  const errors = [...render.dimensionErrors, ...geo.errors];

  const compareZoom = 3;
  const compareCrop = computeCenteredCrop(render.origGround.width, render.origGround.height, entry, localDiff.bounds, 160, 144);
  const panelW = compareCrop.width * compareZoom;
  const panelH = compareCrop.height * compareZoom;
  const headerH = 28;
  const dividerW = 4;
  const compareTotalW = panelW * 3 + dividerW * 2;

  const origPanel = await rawToPngBuffer(
    cropAndZoom(render.origComposite, compareCrop.x, compareCrop.y, compareCrop.width, compareCrop.height, compareZoom),
  );
  const chalPanel = await rawToPngBuffer(
    cropAndZoom(render.chalComposite, compareCrop.x, compareCrop.y, compareCrop.width, compareCrop.height, compareZoom),
  );
  const markerOverlay = Buffer.from(
    markersSvg(panelW, panelH, compareCrop.x, compareCrop.y, compareZoom, siblings, entry.id, render.map, false),
  );
  const compareHeader = Buffer.from(
    headerBarSvg(compareTotalW, headerH, [
      { x: 10, text: `${entry.id} ${entry.mapId} | Original` },
      { x: panelW + dividerW + 10, text: 'Challenge (ground + features + canopy)' },
      { x: (panelW + dividerW) * 2 + 10, text: 'Challenge + Markers' },
    ]),
  );
  await sharp({
    create: { width: compareTotalW, height: headerH + panelH, channels: 4, background: { r: 14, g: 18, b: 16, alpha: 1 } },
  })
    .composite([
      { input: compareHeader, left: 0, top: 0 },
      { input: origPanel, left: 0, top: headerH },
      { input: chalPanel, left: panelW + dividerW, top: headerH },
      { input: chalPanel, left: (panelW + dividerW) * 2, top: headerH },
      { input: markerOverlay, left: (panelW + dividerW) * 2, top: headerH },
    ])
    .png()
    .toFile(path.join(outDir, `${entry.id}-${entry.mapId}-compare.png`));

  const triggerCx = entry.trigger.x + entry.trigger.width / 2;
  const triggerCy = entry.trigger.y + entry.trigger.height / 2;
  const ovCx = Math.round(((localDiff.bounds ? localDiff.bounds.x + localDiff.bounds.width / 2 : triggerCx) + triggerCx) / 2);
  const ovCy = Math.round(((localDiff.bounds ? localDiff.bounds.y + localDiff.bounds.height / 2 : triggerCy) + triggerCy) / 2);
  const ovX = Math.max(0, Math.min(render.origGround.width - OVERVIEW_TILE_W, ovCx - Math.floor(OVERVIEW_TILE_W / 2)));
  const ovY = Math.max(0, Math.min(render.origGround.height - OVERVIEW_TILE_H, ovCy - Math.floor(OVERVIEW_TILE_H / 2)));
  const ovOrig = await rawToPngBuffer(cropAndZoom(render.origComposite, ovX, ovY, OVERVIEW_TILE_W, OVERVIEW_TILE_H, OVERVIEW_ZOOM));
  const ovChal = await rawToPngBuffer(cropAndZoom(render.chalComposite, ovX, ovY, OVERVIEW_TILE_W, OVERVIEW_TILE_H, OVERVIEW_ZOOM));
  const ovHeader = Buffer.from(
    headerBarSvg(
      OVERVIEW_CARD_W,
      OVERVIEW_HEADER_H,
      [
        { x: 8, text: `${entry.id} ${entry.mapId} (Original)` },
        { x: OVERVIEW_PANEL_W + OVERVIEW_GAP + 8, text: `Challenge (local:${localDiff.changedPixels}px canopy:${render.canopyDiff.changedPixels}px)` },
      ],
      10,
    ),
  );
  const card = await sharp({
    create: { width: OVERVIEW_CARD_W, height: OVERVIEW_CARD_H, channels: 4, background: { r: 22, g: 28, b: 25, alpha: 1 } },
  })
    .composite([
      { input: ovHeader, left: 0, top: 0 },
      { input: ovOrig, left: 0, top: OVERVIEW_HEADER_H },
      { input: ovChal, left: OVERVIEW_PANEL_W + OVERVIEW_GAP, top: OVERVIEW_HEADER_H },
    ])
    .png()
    .toBuffer();

  return {
    card,
    summary: {
      entryId: entry.id,
      mapId: entry.mapId,
      width: render.origGround.width,
      height: render.origGround.height,
      groundChangedPixels: render.groundDiff.changedPixels,
      localGroundChangedPixels: localDiff.changedPixels,
      canopyChangedPixels: render.canopyDiff.changedPixels,
      minExitDistance: geo.minExitDistance,
      triggerFeatureOverlaps: geo.triggerFeatureOverlaps,
      errors,
    },
  };
}

async function writeFullMapVisual(
  mapId: string,
  entries: readonly ChallengePreviewEntry[],
  render: LoadedMapRender,
  outDir: string,
): Promise<void> {
  const headerH = 28;
  const fullZoom = 2;
  const fullW = render.chalComposite.width * fullZoom;
  const fullH = render.chalComposite.height * fullZoom;
  const fullImg = await rawToPngBuffer(cropAndZoom(render.chalComposite, 0, 0, render.chalComposite.width, render.chalComposite.height, fullZoom));
  const fullOverlay = Buffer.from(markersSvg(fullW, fullH, 0, 0, fullZoom, entries, null, render.map, true));
  const fullHeader = Buffer.from(
    headerBarSvg(
      fullW,
      headerH,
      [{ x: 8, text: `${mapId} [${entries.map(e => e.id).join(',')}] (${render.chalComposite.width}x${render.chalComposite.height})` }],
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
    .toFile(path.join(outDir, `${mapId}-full.png`));
}

export async function verifyChallengeVisuals(
  options: VerifyChallengeVisualsOptions = {},
): Promise<VerifyChallengeVisualsResult> {
  const publicDir = options.publicDir ?? DEFAULT_PUBLIC_DIR;
  const outDir = options.outDir ?? DEFAULT_OUT_DIR;
  await fs.promises.mkdir(outDir, { recursive: true });
  const atlases = await loadPropAtlases(publicDir);

  const onlySet = options.only?.length ? new Set(options.only) : null;
  const targetEntries = onlySet
    ? CHALLENGE_PREVIEW_ENTRIES.filter(entry => onlySet.has(entry.id) || onlySet.has(entry.mapId))
    : CHALLENGE_PREVIEW_ENTRIES;

  const renderCache = new Map<string, LoadedMapRender>();
  const writtenFull = new Set<string>();
  const summaries: VerifyMapSummary[] = [];
  const overviewCards: Buffer[] = [];

  for (const entry of targetEntries) {
    let render = renderCache.get(entry.mapId);
    if (!render) {
      render = await loadMapRender(entry.mapId, publicDir, atlases);
      renderCache.set(entry.mapId, render);
    }
    const siblings = challengeEntriesForMap(entry.mapId);
    const { summary, card } = await writeEntryVisuals(entry, siblings, render, outDir, atlases);
    summaries.push(summary);
    overviewCards.push(card);
    if (!writtenFull.has(entry.mapId)) {
      writtenFull.add(entry.mapId);
      await writeFullMapVisual(entry.mapId, siblings, render, outDir);
    }
  }

  if (overviewCards.length > 0) {
    const cols = 2;
    const rowsPerPage = 6;
    const perPage = cols * rowsPerPage;
    const pad = 12;
    const pages = Math.ceil(overviewCards.length / perPage);
    for (let page = 0; page < pages; page++) {
      const slice = overviewCards.slice(page * perPage, (page + 1) * perPage);
      const rows = Math.ceil(slice.length / cols);
      const sheetW = pad + cols * (OVERVIEW_CARD_W + pad);
      const sheetH = pad + rows * (OVERVIEW_CARD_H + pad);
      const sheetComposites = slice.map((buffer, index) => ({
        input: buffer,
        left: pad + (index % cols) * (OVERVIEW_CARD_W + pad),
        top: pad + Math.floor(index / cols) * (OVERVIEW_CARD_H + pad),
      }));
      const fileName = pages === 1 ? 'overview-sheet.png' : `overview-sheet-${page + 1}.png`;
      await sharp({
        create: { width: sheetW, height: sheetH, channels: 4, background: { r: 10, g: 13, b: 12, alpha: 1 } },
      })
        .composite(sheetComposites)
        .png()
        .toFile(path.join(outDir, fileName));
    }
  }

  return { outDir, summaries, ok: summaries.every(summary => summary.errors.length === 0) };
}

function parseCliArgs(argv: readonly string[]): { outDir: string; only: string[] } {
  let outDir = DEFAULT_OUT_DIR;
  const only: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === '--out' && argv[i + 1]) {
      outDir = path.resolve(argv[++i]!);
    } else if (arg === '--only' && argv[i + 1]) {
      for (const token of argv[++i]!.split(',')) {
        const trimmed = token.trim();
        if (trimmed) only.push(trimmed);
      }
    } else if (!arg.startsWith('--')) {
      only.push(arg);
    }
  }
  return { outDir, only };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { outDir, only } = parseCliArgs(process.argv.slice(2));
  const result = await verifyChallengeVisuals({ outDir, only });
  for (const summary of result.summaries) {
    const status = summary.errors.length === 0 ? 'PASS' : 'FAIL';
    console.log(
      `[${status}] ${summary.entryId} ${summary.mapId} (${summary.width}x${summary.height}) ` +
        `localDiff=${summary.localGroundChangedPixels}px totalDiff=${summary.groundChangedPixels}px canopyDiff=${summary.canopyChangedPixels}px ` +
        `minExitDist=${summary.minExitDistance} triggerFeatureOverlaps=${summary.triggerFeatureOverlaps}`,
    );
    for (const error of summary.errors) {
      console.error(`  - ${error}`);
    }
  }
  console.log(`Visual artifacts written to: ${result.outDir}`);
  if (!result.ok) process.exitCode = 1;
}
