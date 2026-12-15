import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { Canvas } from './canvas.ts';

const TILE_PX = 16;

export type TileLayerName = 'base' | 'slots' | 'shadow1' | 'shadow2' | 'top' | 'featL1' | 'featL2';

export interface TileAtlasEntry {
  readonly s: number;
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly xo: number;
  readonly yo: number;
}

export interface FeatureAtlasEntry {
  readonly s: number;
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly xo: number;
  readonly yo: number;
  readonly b: string;
}

export interface CompactMapFeature {
  featureId: number;
  xPx: number;
  yPx: number;
  flip: boolean;
}

interface RawCompactTileMap {
  readonly w: number;
  readonly h: number;
  readonly s: number;
  readonly b: readonly number[];
  readonly f: readonly number[];
  readonly sl: readonly (readonly number[])[];
  readonly s1: readonly (readonly [number, number])[];
  readonly s2: readonly (readonly [number, number])[];
  readonly t: readonly (readonly [number, number])[];
  readonly f1: readonly (readonly [number, number, number, number])[];
  readonly f2: readonly (readonly [number, number, number, number])[];
}

export interface CellState {
  readonly base: number;
  readonly baseFlip: boolean;
  readonly slots: readonly [number, number, number, number, number];
  readonly shadow1: number;
  readonly shadow2: number;
  readonly top: number;
}

export interface CellPatch {
  readonly base?: number;
  readonly baseFlip?: boolean;
  readonly slots?: readonly number[];
  readonly slot?: readonly [number, number];
  readonly shadow1?: number;
  readonly shadow2?: number;
  readonly top?: number;
}

export interface CopyTileBlockOptions {
  readonly flipX?: boolean;
  readonly layers?: readonly TileLayerName[];
  readonly skipEmptySlots?: boolean;
  readonly skipEmptyTop?: boolean;
  readonly skipEmptyShadow?: boolean;
  readonly mask?: (dx: number, dy: number) => boolean;
}

export function packTile(tileId: number, flip = false): number {
  if (tileId < 0) return -1;
  return flip ? (tileId & 0x7ff) | 0x800 : tileId & 0x7ff;
}

export function flipPacked(packed: number): number {
  return packed < 0 ? -1 : packed ^ 0x800;
}

interface RawRgba {
  readonly width: number;
  readonly height: number;
  readonly data: Buffer;
}

async function decodeRgba(file: string): Promise<RawRgba> {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data };
}

function blitRegion(
  dst: Canvas,
  src: RawRgba,
  sx0: number,
  sy0: number,
  sw: number,
  sh: number,
  dx0: number,
  dy0: number,
  flipX: boolean,
  blend: string,
): void {
  for (let y = 0; y < sh; y++) {
    const ty = dy0 + y;
    if (ty < 0 || ty >= dst.height) continue;
    const sy = sy0 + y;
    for (let x = 0; x < sw; x++) {
      const tx = dx0 + x;
      if (tx < 0 || tx >= dst.width) continue;
      const sx = flipX ? sx0 + sw - 1 - x : sx0 + x;
      const si = (sy * src.width + sx) * 4;
      const saByte = src.data[si + 3]!;
      if (saByte === 0) continue;
      const di = (ty * dst.width + tx) * 4;
      const sr = src.data[si]!;
      const sg = src.data[si + 1]!;
      const sb = src.data[si + 2]!;
      const dr = dst.data[di]!;
      const dg = dst.data[di + 1]!;
      const db = dst.data[di + 2]!;
      const sa = saByte / 255;
      if (blend === 'source-over') {
        const da = dst.data[di + 3]! / 255;
        const outA = sa + da * (1 - sa);
        if (outA <= 0) continue;
        const inv = 1 - sa;
        dst.data[di] = Math.round((sr * sa + dr * da * inv) / outA);
        dst.data[di + 1] = Math.round((sg * sa + dg * da * inv) / outA);
        dst.data[di + 2] = Math.round((sb * sa + db * da * inv) / outA);
        dst.data[di + 3] = Math.round(outA * 255);
      } else if (blend === 'multiply') {
        const mr = Math.floor((dr * sr) / 255);
        const mg = Math.floor((dg * sg) / 255);
        const mb = Math.floor((db * sb) / 255);
        dst.data[di] = Math.round(dr * (1 - sa) + mr * sa);
        dst.data[di + 1] = Math.round(dg * (1 - sa) + mg * sa);
        dst.data[di + 2] = Math.round(db * (1 - sa) + mb * sa);
      } else if (blend === 'screen') {
        const mr = 255 - Math.floor(((255 - dr) * (255 - sr)) / 255);
        const mg = 255 - Math.floor(((255 - dg) * (255 - sg)) / 255);
        const mb = 255 - Math.floor(((255 - db) * (255 - sb)) / 255);
        dst.data[di] = Math.round(dr * (1 - sa) + mr * sa);
        dst.data[di + 1] = Math.round(dg * (1 - sa) + mg * sa);
        dst.data[di + 2] = Math.round(db * (1 - sa) + mb * sa);
      } else if (blend === 'lighter') {
        const mr = Math.min(255, dr + sr);
        const mg = Math.min(255, dg + sg);
        const mb = Math.min(255, db + sb);
        dst.data[di] = Math.round(dr * (1 - sa) + mr * sa);
        dst.data[di + 1] = Math.round(dg * (1 - sa) + mg * sa);
        dst.data[di + 2] = Math.round(db * (1 - sa) + mb * sa);
      } else if (blend === 'color-dodge') {
        const dodge = (d: number, s: number): number =>
          d === 0 ? 0 : s === 255 ? 255 : Math.min(255, Math.floor((d * 255) / (255 - s)));
        dst.data[di] = Math.round(dr * (1 - sa) + dodge(dr, sr) * sa);
        dst.data[di + 1] = Math.round(dg * (1 - sa) + dodge(dg, sg) * sa);
        dst.data[di + 2] = Math.round(db * (1 - sa) + dodge(db, sb) * sa);
      }
    }
  }
}

export class TileLibrary {
  readonly rootDir: string;
  private readonly tilesBySet = new Map<number, Map<number, TileAtlasEntry>>();
  private readonly featuresBySet = new Map<number, Map<number, FeatureAtlasEntry>>();
  private readonly tileAtlasImages = new Map<number, RawRgba>();
  private readonly featureAtlasImages = new Map<number, RawRgba>();
  private readonly rawMapCache = new Map<string, RawCompactTileMap>();

  constructor(assetSourceDir: string) {
    this.rootDir = path.join(assetSourceDir, 'challenge-tiles');
    const tiles = JSON.parse(fs.readFileSync(path.join(this.rootDir, 'tiles.json'), 'utf8')) as TileAtlasEntry[];
    for (const tile of tiles) {
      let byId = this.tilesBySet.get(tile.s);
      if (!byId) {
        byId = new Map();
        this.tilesBySet.set(tile.s, byId);
      }
      byId.set(tile.id, tile);
    }
    const features = JSON.parse(
      fs.readFileSync(path.join(this.rootDir, 'features.json'), 'utf8'),
    ) as FeatureAtlasEntry[];
    for (const feature of features) {
      let byId = this.featuresBySet.get(feature.s);
      if (!byId) {
        byId = new Map();
        this.featuresBySet.set(feature.s, byId);
      }
      byId.set(feature.id, feature);
    }
  }

  loadRawMap(mapId: string): RawCompactTileMap {
    const cached = this.rawMapCache.get(mapId);
    if (cached) return cached;
    const file = path.join(this.rootDir, 'maps', `${mapId}.json`);
    if (!fs.existsSync(file)) throw new Error(`找不到原生瓦片地图：${mapId}`);
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as RawCompactTileMap;
    this.rawMapCache.set(mapId, parsed);
    return parsed;
  }

  openEditor(mapId: string): TileMapEditor {
    return new TileMapEditor(mapId, this.loadRawMap(mapId), this);
  }

  tilesForSet(setId: number): ReadonlyMap<number, TileAtlasEntry> {
    return this.tilesBySet.get(setId) ?? new Map();
  }

  featuresForSet(setId: number): ReadonlyMap<number, FeatureAtlasEntry> {
    return this.featuresBySet.get(setId) ?? new Map();
  }

  async ensureSetImages(setId: number): Promise<{ tileAtlas: RawRgba; featureAtlas: RawRgba }> {
    const tag = `set${String(setId).padStart(2, '0')}.png`;
    let tileAtlas = this.tileAtlasImages.get(setId);
    if (!tileAtlas) {
      tileAtlas = await decodeRgba(path.join(this.rootDir, 'tiles', tag));
      this.tileAtlasImages.set(setId, tileAtlas);
    }
    let featureAtlas = this.featureAtlasImages.get(setId);
    if (!featureAtlas) {
      featureAtlas = await decodeRgba(path.join(this.rootDir, 'features', tag));
      this.featureAtlasImages.set(setId, featureAtlas);
    }
    return { tileAtlas, featureAtlas };
  }
}

export class TileMapEditor {
  readonly mapId: string;
  readonly width: number;
  readonly height: number;
  readonly paletteSet: number;
  readonly base: number[];
  readonly tileFlag: number[];
  readonly slots: [number, number, number, number, number][];
  readonly shadow1: number[];
  readonly shadow2: number[];
  readonly top: number[];
  readonly featL1: CompactMapFeature[];
  readonly featL2: CompactMapFeature[];
  private readonly library: TileLibrary;

  constructor(mapId: string, raw: RawCompactTileMap, library: TileLibrary) {
    this.mapId = mapId;
    this.width = raw.w;
    this.height = raw.h;
    this.paletteSet = raw.s;
    this.library = library;
    const count = raw.w * raw.h;
    this.base = [...raw.b];
    this.tileFlag = [...raw.f];
    this.slots = Array.from({ length: count }, () => [-1, -1, -1, -1, -1]);
    for (const row of raw.sl) {
      const idx = row[0]!;
      this.slots[idx] = [row[1] ?? -1, row[2] ?? -1, row[3] ?? -1, row[4] ?? -1, row[5] ?? -1];
    }
    this.shadow1 = new Array<number>(count).fill(-1);
    for (const [idx, val] of raw.s1) this.shadow1[idx] = val;
    this.shadow2 = new Array<number>(count).fill(-1);
    for (const [idx, val] of raw.s2) this.shadow2[idx] = val;
    this.top = new Array<number>(count).fill(-1);
    for (const [idx, val] of raw.t) this.top[idx] = val;
    this.featL1 = raw.f1.map(([featureId, xPx, yPx, flip]) => ({ featureId, xPx, yPx, flip: Boolean(flip) }));
    this.featL2 = raw.f2.map(([featureId, xPx, yPx, flip]) => ({ featureId, xPx, yPx, flip: Boolean(flip) }));
  }

  inBounds(col: number, row: number): boolean {
    return col >= 0 && col < this.width && row >= 0 && row < this.height;
  }

  private cellIndex(col: number, row: number): number {
    return row * this.width + col;
  }

  getCell(col: number, row: number): CellState {
    if (!this.inBounds(col, row)) {
      return { base: -1, baseFlip: false, slots: [-1, -1, -1, -1, -1], shadow1: -1, shadow2: -1, top: -1 };
    }
    const i = this.cellIndex(col, row);
    const s = this.slots[i]!;
    return {
      base: this.base[i]!,
      baseFlip: Boolean(this.tileFlag[i]! & 4),
      slots: [s[0], s[1], s[2], s[3], s[4]],
      shadow1: this.shadow1[i]!,
      shadow2: this.shadow2[i]!,
      top: this.top[i]!,
    };
  }

  setCell(col: number, row: number, patch: CellPatch): void {
    if (!this.inBounds(col, row)) return;
    const i = this.cellIndex(col, row);
    if (patch.base !== undefined) this.base[i] = patch.base & 0x7ff;
    if (patch.baseFlip !== undefined) {
      this.tileFlag[i] = patch.baseFlip ? this.tileFlag[i]! | 4 : this.tileFlag[i]! & ~4;
    }
    if (patch.slots !== undefined) {
      const target = this.slots[i]!;
      for (let k = 0; k < 5; k++) target[k] = patch.slots[k] ?? -1;
    }
    if (patch.slot !== undefined) {
      const [slotIdx, packed] = patch.slot;
      if (slotIdx >= 0 && slotIdx < 5) this.slots[i]![slotIdx] = packed;
    }
    if (patch.shadow1 !== undefined) this.shadow1[i] = patch.shadow1;
    if (patch.shadow2 !== undefined) this.shadow2[i] = patch.shadow2;
    if (patch.top !== undefined) this.top[i] = patch.top;
  }

  fillBase(col: number, row: number, cols: number, rows: number, tileId: number, flip = false): void {
    for (let dy = 0; dy < rows; dy++) {
      for (let dx = 0; dx < cols; dx++) {
        this.setCell(col + dx, row + dy, { base: tileId, baseFlip: flip });
      }
    }
  }

  clearRect(
    col: number,
    row: number,
    cols: number,
    rows: number,
    layers: readonly TileLayerName[] = ['slots', 'shadow1', 'shadow2', 'top'],
  ): void {
    const layerSet = new Set(layers);
    for (let dy = 0; dy < rows; dy++) {
      for (let dx = 0; dx < cols; dx++) {
        const c = col + dx;
        const r = row + dy;
        if (!this.inBounds(c, r)) continue;
        const i = this.cellIndex(c, r);
        if (layerSet.has('slots')) this.slots[i] = [-1, -1, -1, -1, -1];
        if (layerSet.has('shadow1')) this.shadow1[i] = -1;
        if (layerSet.has('shadow2')) this.shadow2[i] = -1;
        if (layerSet.has('top')) this.top[i] = -1;
      }
    }
    if (layerSet.has('featL1') || layerSet.has('featL2')) {
      const featLayers: (1 | 2)[] = [];
      if (layerSet.has('featL1')) featLayers.push(1);
      if (layerSet.has('featL2')) featLayers.push(2);
      this.clearFeaturesInPixelBox(col * TILE_PX, row * TILE_PX, cols * TILE_PX, rows * TILE_PX, featLayers);
    }
  }

  clearFeaturesInPixelBox(
    x: number,
    y: number,
    width: number,
    height: number,
    layers: readonly (1 | 2)[] = [1, 2],
  ): void {
    const inside = (f: CompactMapFeature): boolean =>
      f.xPx >= x && f.xPx < x + width && f.yPx >= y && f.yPx < y + height;
    if (layers.includes(1)) {
      for (let i = this.featL1.length - 1; i >= 0; i--) {
        if (inside(this.featL1[i]!)) this.featL1.splice(i, 1);
      }
    }
    if (layers.includes(2)) {
      for (let i = this.featL2.length - 1; i >= 0; i--) {
        if (inside(this.featL2[i]!)) this.featL2.splice(i, 1);
      }
    }
  }

  addFeature(layer: 1 | 2, featureId: number, xPx: number, yPx: number, flip = false): void {
    const entry: CompactMapFeature = { featureId, xPx, yPx, flip };
    if (layer === 1) this.featL1.push(entry);
    else this.featL2.push(entry);
  }

  copyTileBlock(
    donorMapId: string,
    srcCol: number,
    srcRow: number,
    cols: number,
    rows: number,
    dstCol: number,
    dstRow: number,
    options: CopyTileBlockOptions = {},
  ): void {
    const donor = this.library.openEditor(donorMapId);
    if (donor.paletteSet !== this.paletteSet) {
      throw new Error(
        `跨配色集复制瓦片块被禁止：目标 ${this.mapId}(set${this.paletteSet}) vs 来源 ${donorMapId}(set${donor.paletteSet})`,
      );
    }
    const flipX = options.flipX ?? false;
    const layerSet = new Set<TileLayerName>(
      options.layers ?? ['base', 'slots', 'shadow1', 'shadow2', 'top'],
    );
    const maybeFlip = (packed: number): number => (flipX ? flipPacked(packed) : packed);

    for (let dy = 0; dy < rows; dy++) {
      for (let dx = 0; dx < cols; dx++) {
        if (options.mask && !options.mask(dx, dy)) continue;
        const sc = flipX ? srcCol + cols - 1 - dx : srcCol + dx;
        const sr = srcRow + dy;
        const dc = dstCol + dx;
        const dr = dstRow + dy;
        if (!donor.inBounds(sc, sr) || !this.inBounds(dc, dr)) continue;
        const cell = donor.getCell(sc, sr);
        const di = this.cellIndex(dc, dr);
        if (layerSet.has('base')) {
          this.base[di] = cell.base;
          const bf = flipX ? !cell.baseFlip : cell.baseFlip;
          this.tileFlag[di] = bf ? this.tileFlag[di]! | 4 : this.tileFlag[di]! & ~4;
        }
        if (layerSet.has('slots')) {
          const hasAny = cell.slots.some(v => v >= 0);
          if (!options.skipEmptySlots || hasAny) {
            this.slots[di] = [
              maybeFlip(cell.slots[0]),
              maybeFlip(cell.slots[1]),
              maybeFlip(cell.slots[2]),
              maybeFlip(cell.slots[3]),
              maybeFlip(cell.slots[4]),
            ];
          }
        }
        if (layerSet.has('shadow1')) {
          if (!options.skipEmptyShadow || cell.shadow1 >= 0) {
            this.shadow1[di] = maybeFlip(cell.shadow1);
          }
        }
        if (layerSet.has('shadow2')) {
          if (!options.skipEmptyShadow || cell.shadow2 >= 0) {
            this.shadow2[di] = maybeFlip(cell.shadow2);
          }
        }
        if (layerSet.has('top')) {
          if (!options.skipEmptyTop || cell.top >= 0) {
            this.top[di] = maybeFlip(cell.top);
          }
        }
      }
    }

    const copyFeats = (list: readonly CompactMapFeature[], layer: 1 | 2): void => {
      const sx0 = srcCol * TILE_PX;
      const sy0 = srcRow * TILE_PX;
      const sw = cols * TILE_PX;
      const sh = rows * TILE_PX;
      const dx0 = dstCol * TILE_PX;
      const dy0 = dstRow * TILE_PX;
      for (const f of list) {
        if (f.xPx < sx0 || f.xPx >= sx0 + sw || f.yPx < sy0 || f.yPx >= sy0 + sh) continue;
        const localX = f.xPx - sx0;
        const localY = f.yPx - sy0;
        if (options.mask && !options.mask(Math.floor((flipX ? sw - 1 - localX : localX) / TILE_PX), Math.floor(localY / TILE_PX))) {
          continue;
        }
        const nx = flipX ? dx0 + sw - localX : dx0 + localX;
        const ny = dy0 + localY;
        this.addFeature(layer, f.featureId, nx, ny, flipX ? !f.flip : f.flip);
      }
    };
    if (layerSet.has('featL1')) copyFeats(donor.featL1, 1);
    if (layerSet.has('featL2')) copyFeats(donor.featL2, 2);
  }

  async render(): Promise<{ ground: Canvas; canopy: Canvas }> {
    const { tileAtlas, featureAtlas } = await this.library.ensureSetImages(this.paletteSet);
    const tiles = this.library.tilesForSet(this.paletteSet);
    const features = this.library.featuresForSet(this.paletteSet);

    const pixelW = this.width * TILE_PX;
    const pixelH = this.height * TILE_PX;
    const groundData = Buffer.alloc(pixelW * pixelH * 4);
    for (let i = 0; i < pixelW * pixelH; i++) groundData[i * 4 + 3] = 255;
    const ground = new Canvas(pixelW, pixelH, groundData);
    const canopy = new Canvas(pixelW, pixelH, Buffer.alloc(pixelW * pixelH * 4));

    const drawTile = (
      dst: Canvas,
      tid: number,
      cx: number,
      cy: number,
      flip: boolean,
      blend = 'source-over',
    ): void => {
      const t = tiles.get(tid);
      if (!t) return;
      const dx = flip ? cx * TILE_PX + (TILE_PX - t.w + t.xo) : cx * TILE_PX - t.xo;
      const dy = cy * TILE_PX - t.yo;
      blitRegion(dst, tileAtlas, t.x, t.y, t.w, t.h, dx, dy, flip, blend);
    };

    const drawFeatureList = (list: readonly CompactMapFeature[]): void => {
      for (const f of list) {
        const fm = features.get(f.featureId);
        if (!fm) continue;
        const anchorX = f.flip ? fm.w - 1 - fm.xo : fm.xo;
        blitRegion(ground, featureAtlas, fm.x, fm.y, fm.w, fm.h, f.xPx - anchorX, f.yPx - fm.yo, f.flip, fm.b);
      }
    };

    const count = this.width * this.height;
    for (let i = 0; i < count; i++) {
      drawTile(ground, this.base[i]!, i % this.width, Math.floor(i / this.width), Boolean(this.tileFlag[i]! & 4));
    }

    const hasSh1 = this.shadow1.some(v => v >= 0);
    const hasSh2 = this.shadow2.some(v => v >= 0);

    if (hasSh1) {
      for (let i = 0; i < count; i++) {
        const p = this.shadow1[i]!;
        if (p >= 0) drawTile(ground, p & 0x7ff, i % this.width, Math.floor(i / this.width), Boolean(p & 0x800), 'multiply');
      }
      drawFeatureList(this.featL1);
    }

    const drawSlots = (i: number, lo: number, hi: number): void => {
      const s = this.slots[i]!;
      const cx = i % this.width;
      const cy = Math.floor(i / this.width);
      for (let k = lo; k < hi; k++) {
        const p = s[k]!;
        if (p >= 0) drawTile(ground, p & 0x7ff, cx, cy, Boolean(p & 0x800));
      }
    };

    if (hasSh2) {
      for (let i = 0; i < count; i++) drawSlots(i, 0, 1);
      for (let i = 0; i < count; i++) {
        const p = this.shadow2[i]!;
        if (p >= 0) drawTile(ground, p & 0x7ff, i % this.width, Math.floor(i / this.width), Boolean(p & 0x800), 'multiply');
      }
      for (let i = 0; i < count; i++) drawSlots(i, 1, 5);
    } else {
      for (let i = 0; i < count; i++) drawSlots(i, 0, 5);
    }

    drawFeatureList(this.featL2);

    for (let i = 0; i < count; i++) {
      const p = this.top[i]!;
      if (p >= 0) drawTile(canopy, p & 0x7ff, i % this.width, Math.floor(i / this.width), Boolean(p & 0x800));
    }

    return { ground, canopy };
  }
}
