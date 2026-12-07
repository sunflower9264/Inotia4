import fs from 'node:fs';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

/**
 * 地图地面与树冠图的无损 WebP 转换与校验工具。
 *
 * 与 `tools/atlas-image.ts` 保持同一套确定性 libwebp 参数（`lossless: true, exact: true, effort: 6`），
 * 确保转换后每个像素的 RGBA（包括透明像素的 RGB）逐字节完全一致。
 */
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_PUBLIC_DIR = path.join(ROOT, 'public');
const MAP_IMAGE_FIELDS = ['ground', 'canopy'] as const;
const WEBP_OPTIONS = { lossless: true, exact: true, effort: 6 } as const;
const MAX_REPORTED_ISSUES = 50;

type MapImageField = (typeof MAP_IMAGE_FIELDS)[number];

interface MapJsonRecord {
  id?: unknown;
  ground?: unknown;
  canopy?: unknown;
  [key: string]: unknown;
}

interface DecodedRgba {
  data: Buffer;
  width: number;
  height: number;
}

interface MapConversionOutcome {
  images: number;
  converted: number;
  skipped: number;
  updatedJson: boolean;
  beforeBytes: number;
  afterBytes: number;
}

interface MapCheckOutcome {
  images: number;
  totalBytes: number;
  issues: string[];
}

export interface ConvertMapsOptions {
  publicDir?: string;
  concurrency?: number;
}

export interface ConvertMapsReport {
  maps: number;
  images: number;
  converted: number;
  skipped: number;
  updatedJson: number;
  beforeBytes: number;
  afterBytes: number;
  savedBytes: number;
}

export interface CheckMapsReport {
  maps: number;
  images: number;
  totalBytes: number;
  issues: string[];
}

function defaultConcurrency(): number {
  return Math.max(1, availableParallelism());
}

async function runWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) return [];
  const concurrency = Math.max(1, Math.min(limit, items.length));
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const runners = Array.from({ length: concurrency }, async () => {
    while (nextIndex < items.length) {
      const current = nextIndex++;
      results[current] = await worker(items[current]!);
    }
  });
  await Promise.all(runners);
  return results;
}

/** 解析 RIFF WebP 容器块，确认文件为包含 `VP8L` 且不含 `VP8 ` 的无损 WebP。 */
export function isLosslessWebp(buffer: Buffer): boolean {
  if (buffer.length < 16) return false;
  if (buffer.subarray(0, 4).toString('ascii') !== 'RIFF') return false;
  if (buffer.subarray(8, 12).toString('ascii') !== 'WEBP') return false;
  const riffSize = buffer.readUInt32LE(4);
  const limit = 8 + riffSize;
  if (riffSize < 4 || limit > buffer.length) return false;

  let offset = 12;
  let hasLossless = false;
  let hasLossy = false;
  while (offset + 8 <= limit) {
    const fourcc = buffer.subarray(offset, offset + 4).toString('ascii');
    const chunkSize = buffer.readUInt32LE(offset + 4);
    if (offset + 8 + chunkSize > limit) return false;
    if (fourcc === 'VP8 ') hasLossy = true;
    else if (fourcc === 'VP8L') hasLossless = true;
    offset += 8 + chunkSize + (chunkSize & 1);
  }
  return offset === limit && hasLossless && !hasLossy;
}

async function decodeRgba(buffer: Buffer, label: string): Promise<DecodedRgba> {
  const { data, info } = await sharp(buffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.channels !== 4 || info.width <= 0 || info.height <= 0 || data.length !== info.width * info.height * 4) {
    throw new Error(`图像 RGBA 解码结果异常：${label}（${info.width}x${info.height}x${info.channels}）`);
  }
  return { data, width: info.width, height: info.height };
}

async function assertRgbaIdentical(pngBuffer: Buffer, webpBuffer: Buffer, label: string): Promise<void> {
  const [png, webp] = await Promise.all([
    decodeRgba(pngBuffer, `${label} [png]`),
    decodeRgba(webpBuffer, `${label} [webp]`),
  ]);
  if (png.width !== webp.width || png.height !== webp.height) {
    throw new Error(`无损校验尺寸不一致：${label}（PNG ${png.width}x${png.height} vs WebP ${webp.width}x${webp.height}）`);
  }
  if (Buffer.compare(png.data, webp.data) !== 0) {
    throw new Error(`无损校验像素不一致：${label}`);
  }
}

async function writeFileAtomic(targetPath: string, data: Buffer | string): Promise<void> {
  const tempPath = `${targetPath}.tmp-${process.pid}-${Math.random().toString(16).slice(2, 10)}`;
  try {
    await fs.promises.writeFile(tempPath, data);
    await fs.promises.rename(tempPath, targetPath);
  } catch (error) {
    await fs.promises.rm(tempPath, { force: true });
    throw error;
  }
}

function collectMapJsonFiles(mapsContentDir: string): string[] {
  if (!fs.existsSync(mapsContentDir)) {
    throw new Error(`地图内容目录不存在：${mapsContentDir}`);
  }
  return fs.readdirSync(mapsContentDir)
    .filter(name => name.endsWith('.json'))
    .sort()
    .map(name => path.join(mapsContentDir, name));
}

function collectLegacyMapPngs(mapsAssetsDir: string, relative = ''): string[] {
  if (!fs.existsSync(mapsAssetsDir)) return [];
  const legacy: string[] = [];
  for (const entry of fs.readdirSync(mapsAssetsDir, { withFileTypes: true })) {
    const childRelative = relative ? `${relative}/${entry.name}` : entry.name;
    const childAbsolute = path.join(mapsAssetsDir, entry.name);
    if (entry.isDirectory()) {
      legacy.push(...collectLegacyMapPngs(childAbsolute, childRelative));
    } else if (entry.isFile() && (entry.name === 'ground.png' || entry.name === 'canopy.png')) {
      legacy.push(`assets/maps/${childRelative}`);
    }
  }
  return legacy.sort();
}

function parseMapRecord(raw: string, filePath: string): MapJsonRecord {
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`地图 JSON 不是对象：${filePath}`);
  }
  return parsed as MapJsonRecord;
}

function resolveLayerPaths(relPath: string, field: MapImageField, mapLabel: string): { pngRel: string; webpRel: string } {
  if (!relPath.startsWith('assets/maps/')) {
    throw new Error(`地图 ${mapLabel} 的 ${field} 路径不在 assets/maps/ 下：${relPath}`);
  }
  if (relPath.endsWith('.png')) {
    const webpRel = `${relPath.slice(0, -4)}.webp`;
    return { pngRel: relPath, webpRel };
  }
  if (relPath.endsWith('.webp')) {
    const pngRel = `${relPath.slice(0, -5)}.png`;
    return { pngRel, webpRel: relPath };
  }
  throw new Error(`地图 ${mapLabel} 的 ${field} 扩展名不受支持：${relPath}`);
}

async function convertSingleMap(mapJsonPath: string, publicDir: string): Promise<MapConversionOutcome> {
  const mapLabel = path.basename(mapJsonPath);
  const raw = await fs.promises.readFile(mapJsonPath, 'utf8');
  const map = parseMapRecord(raw, mapJsonPath);

  let images = 0;
  let converted = 0;
  let skipped = 0;
  let beforeBytes = 0;
  let afterBytes = 0;
  const pngsToRemove: string[] = [];

  for (const field of MAP_IMAGE_FIELDS) {
    const value = map[field];
    if (typeof value !== 'string' || value.length === 0) {
      throw new Error(`地图 ${mapLabel} 缺少字符串字段 ${field}`);
    }
    const { pngRel, webpRel } = resolveLayerPaths(value, field, mapLabel);
    const pngAbs = path.join(publicDir, pngRel);
    const webpAbs = path.join(publicDir, webpRel);
    images++;

    if (fs.existsSync(pngAbs)) {
      const pngBuffer = await fs.promises.readFile(pngAbs);
      const webpBuffer = await sharp(pngBuffer).webp(WEBP_OPTIONS).toBuffer();
      if (!isLosslessWebp(webpBuffer)) {
        throw new Error(`生成的 WebP 不是无损格式：${webpRel}`);
      }
      await assertRgbaIdentical(pngBuffer, webpBuffer, webpRel);
      await writeFileAtomic(webpAbs, webpBuffer);
      converted++;
      beforeBytes += pngBuffer.length;
      afterBytes += webpBuffer.length;
      map[field] = webpRel;
      pngsToRemove.push(pngAbs);
    } else if (fs.existsSync(webpAbs)) {
      const webpBuffer = await fs.promises.readFile(webpAbs);
      if (!isLosslessWebp(webpBuffer)) {
        throw new Error(`已存在的地图 WebP 不是无损格式：${webpRel}`);
      }
      await decodeRgba(webpBuffer, webpRel);
      skipped++;
      beforeBytes += webpBuffer.length;
      afterBytes += webpBuffer.length;
      map[field] = webpRel;
    } else {
      throw new Error(`地图 ${mapLabel} 的 ${field} 图片不存在：${value}`);
    }
  }

  const nextRaw = `${JSON.stringify(map)}\n`;
  const updatedJson = nextRaw !== raw;
  if (updatedJson) {
    await writeFileAtomic(mapJsonPath, nextRaw);
  }
  for (const pngAbs of pngsToRemove) {
    await fs.promises.unlink(pngAbs);
  }

  return { images, converted, skipped, updatedJson, beforeBytes, afterBytes };
}

export async function convertMapsToWebp(options: ConvertMapsOptions = {}): Promise<ConvertMapsReport> {
  const publicDir = path.resolve(options.publicDir ?? DEFAULT_PUBLIC_DIR);
  const mapsContentDir = path.join(publicDir, 'content', 'maps');
  const mapsAssetsDir = path.join(publicDir, 'assets', 'maps');
  const concurrency = options.concurrency ?? defaultConcurrency();

  const mapFiles = collectMapJsonFiles(mapsContentDir);
  if (mapFiles.length === 0) {
    throw new Error(`未找到任何地图 JSON：${mapsContentDir}`);
  }

  const outcomes = await runWithConcurrency(mapFiles, concurrency, file => convertSingleMap(file, publicDir));
  const remainingLegacy = collectLegacyMapPngs(mapsAssetsDir);
  if (remainingLegacy.length > 0) {
    throw new Error(`转换后仍残留未被引用的旧地图 PNG（共 ${remainingLegacy.length} 个）：${remainingLegacy.slice(0, 10).join(', ')}`);
  }

  let images = 0;
  let converted = 0;
  let skipped = 0;
  let updatedJson = 0;
  let beforeBytes = 0;
  let afterBytes = 0;
  for (const outcome of outcomes) {
    images += outcome.images;
    converted += outcome.converted;
    skipped += outcome.skipped;
    if (outcome.updatedJson) updatedJson++;
    beforeBytes += outcome.beforeBytes;
    afterBytes += outcome.afterBytes;
  }

  return {
    maps: mapFiles.length,
    images,
    converted,
    skipped,
    updatedJson,
    beforeBytes,
    afterBytes,
    savedBytes: beforeBytes - afterBytes,
  };
}

async function checkSingleMap(mapJsonPath: string, publicDir: string): Promise<MapCheckOutcome> {
  const mapLabel = path.basename(mapJsonPath);
  const issues: string[] = [];
  let images = 0;
  let totalBytes = 0;

  let map: MapJsonRecord;
  try {
    const raw = await fs.promises.readFile(mapJsonPath, 'utf8');
    map = parseMapRecord(raw, mapJsonPath);
  } catch (error) {
    issues.push(`地图 JSON 解析失败：${mapLabel}（${error instanceof Error ? error.message : String(error)}）`);
    return { images, totalBytes, issues };
  }

  for (const field of MAP_IMAGE_FIELDS) {
    const value = map[field];
    if (typeof value !== 'string' || !value.startsWith('assets/maps/') || !value.endsWith(`/${field}.webp`)) {
      issues.push(`地图 ${mapLabel} 的 ${field} 未指向 .webp：${String(value)}`);
      continue;
    }
    const fileAbs = path.join(publicDir, value);
    if (!fs.existsSync(fileAbs)) {
      issues.push(`地图 ${mapLabel} 引用的 WebP 不存在：${value}`);
      continue;
    }
    try {
      const buffer = await fs.promises.readFile(fileAbs);
      if (!isLosslessWebp(buffer)) {
        issues.push(`地图 ${mapLabel} 的 ${field} 不是无损 WebP：${value}`);
        continue;
      }
      const meta = await sharp(buffer).metadata();
      if (meta.format !== 'webp' || !(meta.width && meta.width > 0) || !(meta.height && meta.height > 0)) {
        issues.push(`地图 ${mapLabel} 的 ${field} WebP 元数据无效：${value}`);
        continue;
      }
      images++;
      totalBytes += buffer.length;
    } catch (error) {
      issues.push(`地图 ${mapLabel} 的 ${field} WebP 读取失败：${value}（${error instanceof Error ? error.message : String(error)}）`);
    }
  }

  return { images, totalBytes, issues };
}

export async function checkMapsWebp(options: ConvertMapsOptions = {}): Promise<CheckMapsReport> {
  const publicDir = path.resolve(options.publicDir ?? DEFAULT_PUBLIC_DIR);
  const mapsContentDir = path.join(publicDir, 'content', 'maps');
  const mapsAssetsDir = path.join(publicDir, 'assets', 'maps');
  const concurrency = options.concurrency ?? defaultConcurrency();

  const mapFiles = collectMapJsonFiles(mapsContentDir);
  const issues: string[] = [];
  if (mapFiles.length === 0) {
    issues.push(`未找到任何地图 JSON：${mapsContentDir}`);
  }

  for (const legacy of collectLegacyMapPngs(mapsAssetsDir)) {
    issues.push(`残留旧版 PNG 地图图片：${legacy}`);
  }

  const outcomes = await runWithConcurrency(mapFiles, concurrency, file => checkSingleMap(file, publicDir));
  let images = 0;
  let totalBytes = 0;
  for (const outcome of outcomes) {
    images += outcome.images;
    totalBytes += outcome.totalBytes;
    issues.push(...outcome.issues);
  }

  return { maps: mapFiles.length, images, totalBytes, issues };
}

function formatMiB(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(2)} MiB`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const checkMode = process.argv.includes('--check');
  try {
    if (checkMode) {
      const report = await checkMapsWebp();
      if (report.issues.length > 0) {
        console.error(`[maps-webp] 校验失败（共 ${report.issues.length} 项问题）：`);
        for (const issue of report.issues.slice(0, MAX_REPORTED_ISSUES)) {
          console.error(`  - ${issue}`);
        }
        if (report.issues.length > MAX_REPORTED_ISSUES) {
          console.error(`  …另有 ${report.issues.length - MAX_REPORTED_ISSUES} 项`);
        }
        process.exit(1);
      }
      console.log(
        `[maps-webp] 校验通过：${report.maps} 张地图 / ${report.images} 个无损 WebP，共 ${formatMiB(report.totalBytes)}（${report.totalBytes.toLocaleString('en-US')} B），0 个残留 PNG。`,
      );
    } else {
      const report = await convertMapsToWebp();
      const ratio = report.beforeBytes > 0 ? ((report.savedBytes / report.beforeBytes) * 100).toFixed(2) : '0.00';
      console.log(
        `[maps-webp] 转换完成：${report.maps} 张地图 / ${report.images} 张图（新转换 ${report.converted}，已跳过 ${report.skipped}，更新 JSON ${report.updatedJson}）`,
      );
      console.log(
        `[maps-webp] 体积变化：${formatMiB(report.beforeBytes)}（${report.beforeBytes.toLocaleString('en-US')} B）→ ${formatMiB(report.afterBytes)}（${report.afterBytes.toLocaleString('en-US')} B），节省 ${formatMiB(report.savedBytes)}（-${ratio}%）`,
      );
    }
  } catch (error) {
    console.error(`[maps-webp] 失败：${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
