import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { PROP_ATLAS_BY_KEY, PROP_ATLAS_PAGES } from '../src/generated/prop-atlas.ts';
import {
  CHALLENGE_PREVIEW_ENTRIES,
  featureOrigin,
  groupExitClusters,
  parseChallengeMapDocument,
  sortMapFeatures,
  type ChallengeMapFeature,
} from './warrior-viewer/challenge-model.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const TILE = 16;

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

interface LoadedAtlas {
  readonly image: RgbaImage;
  readonly frames: ReadonlyMap<string, AtlasFrameRect>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

async function decodeRgba(file: string): Promise<RgbaImage> {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data };
}

function compositeNormal(
  dest: RgbaImage,
  src: RgbaImage,
  srcX: number,
  srcY: number,
  width: number,
  height: number,
  destX: number,
  destY: number,
  flipX: boolean,
): void {
  for (let y = 0; y < height; y++) {
    const ty = destY + y;
    if (ty < 0 || ty >= dest.height) continue;
    const sy = srcY + y;
    if (sy < 0 || sy >= src.height) continue;
    for (let x = 0; x < width; x++) {
      const tx = destX + x;
      if (tx < 0 || tx >= dest.width) continue;
      const sx = flipX ? srcX + width - 1 - x : srcX + x;
      if (sx < 0 || sx >= src.width) continue;
      const si = (sy * src.width + sx) * 4;
      const saByte = src.data[si + 3]!;
      if (saByte === 0) continue;
      const di = (ty * dest.width + tx) * 4;
      const sa = saByte / 255;
      const da = dest.data[di + 3]! / 255;
      const outA = sa + da * (1 - sa);
      if (outA <= 0) continue;
      const invSa = 1 - sa;
      dest.data[di] = Math.round((src.data[si]! * sa + dest.data[di]! * da * invSa) / outA);
      dest.data[di + 1] = Math.round((src.data[si + 1]! * sa + dest.data[di + 1]! * da * invSa) / outA);
      dest.data[di + 2] = Math.round((src.data[si + 2]! * sa + dest.data[di + 2]! * da * invSa) / outA);
      dest.data[di + 3] = Math.round(outA * 255);
    }
  }
}

async function loadAtlases(): Promise<Map<string, LoadedAtlas>> {
  const out = new Map<string, LoadedAtlas>();
  for (const page of PROP_ATLAS_PAGES) {
    const image = await decodeRgba(path.join(PUBLIC_DIR, page.file));
    const raw: unknown = JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, page.data), 'utf8'));
    const frames = new Map<string, AtlasFrameRect>();
    if (isRecord(raw) && isRecord(raw.frames)) {
      for (const [name, entry] of Object.entries(raw.frames)) {
        if (!isRecord(entry) || !isRecord(entry.frame)) continue;
        const { x, y, w, h } = entry.frame;
        if (typeof x === 'number' && typeof y === 'number' && typeof w === 'number' && typeof h === 'number') {
          frames.set(name, { x, y, w, h });
        }
      }
    }
    out.set(page.key, { image, frames });
  }
  return out;
}

function renderComposite(
  ground: RgbaImage,
  canopy: RgbaImage,
  features: readonly ChallengeMapFeature[],
  atlases: ReadonlyMap<string, LoadedAtlas>,
): RgbaImage {
  const out: RgbaImage = { width: ground.width, height: ground.height, data: Buffer.from(ground.data) };
  for (const feature of sortMapFeatures(features)) {
    const ref = PROP_ATLAS_BY_KEY[feature.texture];
    if (!ref) continue;
    const atlas = atlases.get(ref.key);
    const frame = atlas?.frames.get(ref.frame);
    if (!atlas || !frame) continue;
    const { x, y } = featureOrigin(feature);
    compositeNormal(out, atlas.image, frame.x, frame.y, frame.w, frame.h, x, y, feature.flip);
  }
  compositeNormal(out, canopy, 0, 0, canopy.width, canopy.height, 0, 0, false);
  return out;
}

async function inspectOne(mapId: string, outDir: string, atlases: ReadonlyMap<string, LoadedAtlas>): Promise<void> {
  const raw: unknown = JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, 'content', 'maps', `${mapId}.json`), 'utf8'));
  const doc = parseChallengeMapDocument(raw, mapId);
  const rawRec = isRecord(raw) ? raw : {};
  const mapName = typeof rawRec.name === 'string' ? rawRec.name : mapId;
  const entities = Array.isArray(rawRec.entities)
    ? rawRec.entities.filter(isRecord).map(e => ({
        id: String(e.id ?? ''),
        x: Number(e.x ?? 0),
        y: Number(e.y ?? 0),
      }))
    : [];
  const rawExits = Array.isArray(rawRec.exits) ? rawRec.exits.filter(isRecord) : [];
  const entryIds = new Set(CHALLENGE_PREVIEW_ENTRIES.map(entry => entry.id));
  const originalExits = rawExits.filter(exit => typeof exit.id !== 'string' || !entryIds.has(exit.id));

  const [ground, canopy] = await Promise.all([
    decodeRgba(path.join(PUBLIC_DIR, 'assets', 'maps', mapId, 'ground.webp')),
    decodeRgba(path.join(PUBLIC_DIR, 'assets', 'maps', mapId, 'canopy.webp')),
  ]);
  const comp = renderComposite(ground, canopy, doc.features, atlases);
  const waterSet = new Set(doc.water);
  const width = doc.columns * TILE;
  const height = doc.rows * TILE;

  const svg: string[] = [];
  for (let r = 0; r < doc.rows; r++) {
    for (let c = 0; c < doc.columns; c++) {
      const idx = r * doc.columns + c;
      if (waterSet.has(idx)) {
        svg.push(`<rect x="${c * TILE}" y="${r * TILE}" width="${TILE}" height="${TILE}" fill="rgba(48,152,255,0.40)"/>`);
      } else if (doc.blocked[idx]) {
        svg.push(`<rect x="${c * TILE}" y="${r * TILE}" width="${TILE}" height="${TILE}" fill="rgba(220,55,55,0.22)"/>`);
      }
    }
  }
  for (let x = 0; x <= width; x += 64) {
    svg.push(`<line x1="${x}" y1="0" x2="${x}" y2="${height}" stroke="rgba(255,255,255,0.25)" stroke-width="1"/>`);
    if (x < width) svg.push(`<text x="${x + 2}" y="11" fill="#ff0" font-size="10" font-family="monospace">${x}</text>`);
  }
  for (let y = 0; y <= height; y += 64) {
    svg.push(`<line x1="0" y1="${y}" x2="${width}" y2="${y}" stroke="rgba(255,255,255,0.25)" stroke-width="1"/>`);
    if (y > 0 && y < height) svg.push(`<text x="2" y="${y + 10}" fill="#ff0" font-size="10" font-family="monospace">${y}</text>`);
  }
  for (const e of doc.exits) {
    svg.push(`<rect x="${e.x}" y="${e.y}" width="${e.width}" height="${e.height}" fill="rgba(0,255,80,0.32)" stroke="#0f0" stroke-width="2"/>`);
  }
  for (const ent of entities) {
    svg.push(`<circle cx="${ent.x}" cy="${ent.y}" r="4" fill="none" stroke="#ffd84d" stroke-width="1.5"/>`);
  }

  const basePng = await sharp(comp.data, { raw: { width: comp.width, height: comp.height, channels: 4 } }).png().toBuffer();
  const overlaySvg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${svg.join('')}</svg>`);
  const outFile = path.join(outDir, `${mapId}-grid.png`);
  await sharp(basePng).composite([{ input: overlaySvg, left: 0, top: 0 }]).png().toFile(outFile);

  const clusters = groupExitClusters(doc.exits);
  const exitByDest = new Map<string, number>();
  for (const ex of originalExits) {
    const dest = String(ex.destination ?? '?');
    exitByDest.set(dest, (exitByDest.get(dest) ?? 0) + 1);
  }
  console.log(`\n=== ${mapName} (${mapId}) ${width}x${height} (${doc.columns}x${doc.rows} tiles) ===`);
  console.log(`  grid: ${outFile}`);
  console.log(
    `  exitClusters(${clusters.length}): ` +
      clusters.map(c => `(${c.bounds.x},${c.bounds.y},${c.bounds.width}x${c.bounds.height})`).join(' '),
  );
  console.log(`  exitDests: ${[...exitByDest.entries()].map(([k, v]) => `${k}x${v}`).join(', ') || 'none'}`);
  if (entities.length > 0) {
    const notable = entities.filter(e => !e.id.startsWith('transparent-boulder'));
    console.log(`  entities(${entities.length}): ${notable.slice(0, 10).map(e => `${e.id}@(${e.x},${e.y})`).join(', ')}`);
  }

  const exitCells: [number, number][] = [];
  for (const e of doc.exits) {
    for (let px = e.x; px < e.x + e.width; px += TILE) {
      for (let py = e.y; py < e.y + e.height; py += TILE) {
        exitCells.push([Math.floor(px / TILE), Math.floor(py / TILE)]);
      }
    }
  }
  const safeDry = (c: number, r: number): boolean => {
    const idx = r * doc.columns + c;
    if (doc.blocked[idx] !== false || waterSet.has(idx)) return false;
    for (const [ex, ey] of exitCells) {
      if (Math.max(Math.abs(c - ex), Math.abs(r - ey)) < 3) return false;
    }
    return true;
  };
  let safeCount = 0;
  const borderHints: string[] = [];
  for (let c = 0; c < doc.columns; c++) {
    for (let r = 0; r < doc.rows; r++) {
      if (safeDry(c, r)) safeCount++;
    }
  }
  for (const [label, scan] of [
    ['top', () => {
      const xs: number[] = [];
      for (let c = 1; c < doc.columns - 1; c++) {
        for (let r = 0; r < Math.min(8, doc.rows); r++) {
          if (safeDry(c, r)) { xs.push(c * TILE); break; }
        }
      }
      return xs.length ? `x=${xs[0]}..${xs[xs.length - 1]}` : '';
    }],
    ['bot', () => {
      const xs: number[] = [];
      for (let c = 1; c < doc.columns - 1; c++) {
        for (let r = doc.rows - 1; r >= Math.max(0, doc.rows - 8); r--) {
          if (safeDry(c, r)) { xs.push(c * TILE); break; }
        }
      }
      return xs.length ? `x=${xs[0]}..${xs[xs.length - 1]}` : '';
    }],
    ['left', () => {
      const ys: number[] = [];
      for (let r = 1; r < doc.rows - 1; r++) {
        for (let c = 0; c < Math.min(6, doc.columns); c++) {
          if (safeDry(c, r)) { ys.push(r * TILE); break; }
        }
      }
      return ys.length ? `y=${ys[0]}..${ys[ys.length - 1]}` : '';
    }],
    ['right', () => {
      const ys: number[] = [];
      for (let r = 1; r < doc.rows - 1; r++) {
        for (let c = doc.columns - 1; c >= Math.max(0, doc.columns - 6); c--) {
          if (safeDry(c, r)) { ys.push(r * TILE); break; }
        }
      }
      return ys.length ? `y=${ys[0]}..${ys[ys.length - 1]}` : '';
    }],
  ] as const) {
    const s = scan();
    if (s) borderHints.push(`${label}:${s}`);
  }
  console.log(`  safeDryTiles=${safeCount} | borderReach=[${borderHints.join(' | ')}]`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  let outDir = path.join(ROOT, 'test-results', 'challenge-inspect');
  const mapIds: string[] = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--out' && args[i + 1]) {
      outDir = path.resolve(args[++i]!);
    } else if (!args[i]!.startsWith('--')) {
      mapIds.push(args[i]!);
    }
  }
  if (mapIds.length === 0) {
    console.error('Usage: node tools/inspect-challenge-map.ts <mapId...> [--out <dir>]');
    process.exit(1);
  }
  await fs.promises.mkdir(outDir, { recursive: true });
  const atlases = await loadAtlases();
  for (const mapId of mapIds) {
    await inspectOne(mapId, outDir, atlases);
  }
}
