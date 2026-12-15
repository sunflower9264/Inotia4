import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp, { type OverlayOptions } from 'sharp';
import { TileLibrary } from './challenge-regions/tilemap.ts';
import { groupExitClusters, parseChallengeMapDocument } from './warrior-viewer/challenge-model.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const ASSET_SOURCE_DIR = path.join(ROOT, 'asset-source');
const TILE = 16;

interface ExitSpecimen {
  readonly mapId: string;
  readonly mapName: string;
  readonly side: 'T' | 'B' | 'L' | 'R' | 'IN';
  readonly col: number;
  readonly row: number;
  readonly cols: number;
  readonly rows: number;
  readonly exitRect: { x: number; y: number; width: number; height: number };
}

function escapeXml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function listSetExits(setId: number): ExitSpecimen[] {
  const index = JSON.parse(
    fs.readFileSync(path.join(ASSET_SOURCE_DIR, 'challenge-tiles', 'index.json'), 'utf8'),
  ) as Record<string, { w: number; h: number; s: number }>;
  const specimens: ExitSpecimen[] = [];

  for (const [mapId, info] of Object.entries(index)) {
    if (info.s !== setId) continue;
    const mapFile = path.join(PUBLIC_DIR, 'content', 'maps', `${mapId}.json`);
    if (!fs.existsSync(mapFile)) continue;
    const raw = JSON.parse(fs.readFileSync(mapFile, 'utf8')) as Record<string, unknown>;
    const doc = parseChallengeMapDocument(raw, mapId);
    const mapName = typeof raw.name === 'string' ? raw.name : mapId;
    const mapW = doc.columns * TILE;
    const mapH = doc.rows * TILE;
    for (const cluster of groupExitClusters(doc.exits)) {
      const b = cluster.bounds;
      const side: ExitSpecimen['side'] =
        b.x === 0
          ? 'L'
          : b.x + b.width === mapW
            ? 'R'
            : b.y === 0
              ? 'T'
              : b.y + b.height === mapH
                ? 'B'
                : 'IN';
      const padCols = 3;
      const padRows = 3;
      const c0 = Math.max(0, Math.floor(b.x / TILE) - padCols);
      const r0 = Math.max(0, Math.floor(b.y / TILE) - padRows);
      const c1 = Math.min(doc.columns, Math.ceil((b.x + b.width) / TILE) + padCols);
      const r1 = Math.min(doc.rows, Math.ceil((b.y + b.height) / TILE) + padRows);
      specimens.push({
        mapId,
        mapName,
        side,
        col: c0,
        row: r0,
        cols: c1 - c0,
        rows: r1 - r0,
        exitRect: b,
      });
    }
  }
  return specimens;
}

async function renderExitCatalog(setId: number, outDir: string, filterSide?: string): Promise<void> {
  await fs.promises.mkdir(outDir, { recursive: true });
  let specimens = listSetExits(setId);
  if (filterSide) specimens = specimens.filter(s => s.side === filterSide);
  console.log(`=== Palette set${String(setId).padStart(2, '0')} original exits (${specimens.length} total) ===`);
  for (const sp of specimens) {
    console.log(
      `  [${sp.side}] ${sp.mapName} (${sp.mapId}) block=(c=${sp.col}, r=${sp.row}, ${sp.cols}x${sp.rows}) exit=(${sp.exitRect.x},${sp.exitRect.y},${sp.exitRect.width}x${sp.exitRect.height})`,
    );
  }

  const cardW = 240;
  const cardH = 220;
  const headerH = 26;
  const maxPerSheet = 24;
  const picked: ExitSpecimen[] = [];
  const seenKeys = new Set<string>();
  for (const sp of specimens) {
    const key = `${sp.mapId}:${sp.side}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    picked.push(sp);
    if (picked.length >= maxPerSheet) break;
  }

  const cards: Buffer[] = [];
  for (const sp of picked) {
    const gPath = path.join(PUBLIC_DIR, 'assets', 'maps', sp.mapId, 'ground.webp');
    const cPath = path.join(PUBLIC_DIR, 'assets', 'maps', sp.mapId, 'canopy.webp');
    const merged = await sharp(gPath).composite([{ input: cPath, left: 0, top: 0 }]).png().toBuffer();
    const crop = await sharp(merged)
      .extract({ left: sp.col * TILE, top: sp.row * TILE, width: sp.cols * TILE, height: sp.rows * TILE })
      .resize({ width: cardW, height: cardH - headerH, fit: 'contain', kernel: 'nearest', background: { r: 16, g: 20, b: 18, alpha: 1 } })
      .png()
      .toBuffer();
    const header = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${cardW}" height="${headerH}">` +
        `<rect width="${cardW}" height="${headerH}" fill="#171d1a"/>` +
        `<text x="6" y="17" fill="#eef3ee" font-family="DejaVu Sans, sans-serif" font-size="10">[${sp.side}] ${escapeXml(sp.mapId)} c${sp.col},r${sp.row} ${sp.cols}x${sp.rows}</text>` +
        `</svg>`,
    );
    const card = await sharp({
      create: { width: cardW, height: cardH, channels: 4, background: { r: 16, g: 20, b: 18, alpha: 1 } },
    })
      .composite([
        { input: header, left: 0, top: 0 },
        { input: crop, left: 0, top: headerH },
      ])
      .png()
      .toBuffer();
    cards.push(card);
  }

  if (cards.length > 0) {
    const cols = 4;
    const rows = Math.ceil(cards.length / cols);
    const pad = 8;
    const sheetW = pad + cols * (cardW + pad);
    const sheetH = pad + rows * (cardH + pad);
    const outFile = path.join(outDir, `set${String(setId).padStart(2, '0')}${filterSide ? `-${filterSide}` : ''}-exits.png`);
    await sharp({
      create: { width: sheetW, height: sheetH, channels: 4, background: { r: 10, g: 13, b: 12, alpha: 1 } },
    })
      .composite(
        cards.map((buf, i) => ({
          input: buf,
          left: pad + (i % cols) * (cardW + pad),
          top: pad + Math.floor(i / cols) * (cardH + pad),
        })),
      )
      .png()
      .toFile(outFile);
    console.log(`Catalog written: ${outFile} (${cards.length} exits)`);
  }
}

function dumpTileRegion(mapId: string, col: number, row: number, cols: number, rows: number): void {
  const lib = new TileLibrary(ASSET_SOURCE_DIR);
  const editor = lib.openEditor(mapId);
  console.log(`=== Tile Dump: ${mapId} (set${String(editor.paletteSet).padStart(2, '0')}, ${editor.width}x${editor.height}) c=${col}..${col + cols - 1}, r=${row}..${row + rows - 1} ===`);
  const fmt = (p: number): string => (p < 0 ? '.' : `${p & 0x7ff}${p & 0x800 ? 'F' : ''}`);
  for (let r = row; r < row + rows; r++) {
    const parts: string[] = [];
    for (let c = col; c < col + cols; c++) {
      const cell = editor.getCell(c, r);
      const sl = cell.slots.filter(v => v >= 0).map(fmt).join(',');
      const extra: string[] = [];
      if (sl) extra.push(`s[${sl}]`);
      if (cell.shadow1 >= 0) extra.push(`h1:${fmt(cell.shadow1)}`);
      if (cell.shadow2 >= 0) extra.push(`h2:${fmt(cell.shadow2)}`);
      if (cell.top >= 0) extra.push(`t:${fmt(cell.top)}`);
      parts.push(`(${c},${r}):${cell.base}${cell.baseFlip ? 'F' : ''}${extra.length ? '{' + extra.join(' ') + '}' : ''}`);
    }
    console.log(`r${String(r).padStart(2, '0')}: ${parts.join(' | ')}`);
  }
}

async function renderTilesetSheet(setId: number, outFile: string): Promise<void> {
  const lib = new TileLibrary(ASSET_SOURCE_DIR);
  const tiles = [...lib.tilesForSet(setId).values()].sort((a, b) => a.id - b.id);
  const tag = `set${String(setId).padStart(2, '0')}.png`;
  const atlasBuf = await sharp(path.join(ASSET_SOURCE_DIR, 'challenge-tiles', 'tiles', tag)).png().toBuffer();
  const cellW = 48;
  const cellH = 48;
  const cols = 20;
  const rows = Math.ceil(tiles.length / cols);
  const sheetW = cols * cellW;
  const sheetH = rows * cellH;
  const composites: OverlayOptions[] = [];
  const labels: string[] = [];
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i]!;
    const cx = (i % cols) * cellW;
    const cy = Math.floor(i / cols) * cellH;
    const clipW = Math.min(t.w, cellW - 2);
    const clipH = Math.min(t.h, cellH - 14);
    const patch = await sharp(atlasBuf).extract({ left: t.x, top: t.y, width: clipW, height: clipH }).png().toBuffer();
    composites.push({ input: patch, left: cx + 1, top: cy + 13 });
    labels.push(`<text x="${cx + 2}" y="${cy + 10}" fill="#ff0" font-size="9" font-family="monospace">${t.id}</text>`);
  }
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${sheetW}" height="${sheetH}">${labels.join('')}</svg>`);
  composites.push({ input: svg, left: 0, top: 0 });
  await fs.promises.mkdir(path.dirname(outFile), { recursive: true });
  await sharp({
    create: { width: sheetW, height: sheetH, channels: 4, background: { r: 22, g: 26, b: 24, alpha: 1 } },
  })
    .composite(composites)
    .png()
    .toFile(outFile);
  console.log(`Tileset sheet written: ${outFile} (${tiles.length} tiles)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args[0] === '--palette' && args[1]) {
    const setId = Number(args[1]);
    const outIdx = args.indexOf('--out');
    const outDir = outIdx >= 0 && args[outIdx + 1] ? path.resolve(args[outIdx + 1]!) : path.join(ROOT, 'test-results', 'tile-exits');
    const sideIdx = args.indexOf('--side');
    const side = sideIdx >= 0 ? args[sideIdx + 1] : undefined;
    await renderExitCatalog(setId, outDir, side);
  } else if (args[0] === '--dump' && args.length >= 6) {
    dumpTileRegion(args[1]!, Number(args[2]), Number(args[3]), Number(args[4]), Number(args[5]));
  } else if (args[0] === '--tileset' && args[1]) {
    const setId = Number(args[1]);
    const outIdx = args.indexOf('--out');
    const outFile = outIdx >= 0 && args[outIdx + 1]
      ? path.resolve(args[outIdx + 1]!)
      : path.join(ROOT, 'test-results', 'tile-exits', `set${String(setId).padStart(2, '0')}-tiles.png`);
    await renderTilesetSheet(setId, outFile);
  } else {
    console.error(
      'Usage:\n' +
        '  node tools/inspect-tile-exits.ts --palette <setId> [--side T|B|L|R|IN] [--out <dir>]\n' +
        '  node tools/inspect-tile-exits.ts --dump <mapId> <col> <row> <cols> <rows>\n' +
        '  node tools/inspect-tile-exits.ts --tileset <setId> [--out <file.png>]',
    );
    process.exit(1);
  }
}
