import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { BUILD_META_FILENAME } from './build-version.ts';
import {
  encodeInpk,
  mimeCodeForPath,
  parseWebPackManifest,
  shouldGzipPath,
  type InpkInputEntry,
  type WebPackDescriptor,
  type WebPackManifest,
  type WebPackTier,
} from '../src/application/web-pack-format.ts';

const PACK_DIR_NAME = '_packs';
const UPDATE_DIR_NAME = 'update';
const SW_FILE_NAME = 'sw.js';

const MAX_BUCKET_BYTES = Math.floor(5.5 * 1024 * 1024);
const INITIAL_MAP_BUCKET_BYTES = Math.floor(4.5 * 1024 * 1024);
const INITIAL_BGM_BUCKET_BYTES = Math.floor(5.2 * 1024 * 1024);

export interface BuildWebPacksOptions {
  buildId: string;
  assetVersion: string;
  contentVersion: string;
}

export interface BuildWebPacksResult {
  manifest: WebPackManifest;
  totalFiles: number;
  totalBytes: number;
  shell: string[];
  packs: WebPackDescriptor[];
}

interface PreparedPackFile {
  path: string;
  bytes: Uint8Array;
  mimeCode: number;
  gzip: 0 | 1;
}

interface PackBucket {
  id: string;
  tier: WebPackTier;
  files: PreparedPackFile[];
}

/** 固定 mtime=0 与 OS=3(Unix)，确保同内容跨构建产出完全一致的 gzip 字节。 */
export function deterministicGzip(raw: Uint8Array): Uint8Array {
  const compressed = gzipSync(raw, { level: 6 });
  if (compressed.length >= 10) {
    compressed[4] = 0;
    compressed[5] = 0;
    compressed[6] = 0;
    compressed[7] = 0;
    compressed[9] = 3;
  }
  return new Uint8Array(compressed.buffer, compressed.byteOffset, compressed.byteLength);
}

function isExcludedRootEntry(name: string): boolean {
  return name === BUILD_META_FILENAME || name === UPDATE_DIR_NAME || name === PACK_DIR_NAME || name === SW_FILE_NAME;
}

function isShellFile(relPath: string): boolean {
  return (
    relPath === 'index.html'
    || relPath === 'diagnostics.js'
    || relPath === 'manifest.webmanifest'
    || relPath.startsWith('bundles/')
  );
}

function isUiCoreFile(relPath: string): boolean {
  return (
    relPath.startsWith('assets/ui/title-menu/')
    || relPath === 'assets/ui/loading-background.webp'
    || relPath.startsWith('assets/ui/menu-icons.')
    || relPath.startsWith('assets/ui/menu-ui-0.')
    || relPath.startsWith('assets/portraits/')
  );
}

async function scanDistFiles(distDir: string): Promise<string[]> {
  const results: string[] = [];
  async function walk(directory: string, relative: string): Promise<void> {
    const entries = await readdir(directory, { withFileTypes: true });
    for (const entry of entries) {
      if (!relative && isExcludedRootEntry(entry.name)) continue;
      const childRelative = relative ? `${relative}/${entry.name}` : entry.name;
      const childAbsolute = path.join(directory, entry.name);
      if (entry.isDirectory()) await walk(childAbsolute, childRelative);
      else if (entry.isFile()) results.push(childRelative);
    }
  }
  await walk(distDir, '');
  results.sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
  return results;
}

function hashUint32(value: string): number {
  return createHash('sha256').update(value).digest().readUInt32BE(0);
}

function partitionBgmFiles(files: PreparedPackFile[]): PackBucket[] {
  if (!files.length) return [];
  const sorted = [...files].sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));
  const totalBytes = sorted.reduce((sum, item) => sum + item.bytes.byteLength, 0);
  let bucketCount = Math.min(sorted.length, Math.max(1, Math.ceil(totalBytes / INITIAL_BGM_BUCKET_BYTES)));

  const build = (count: number): { groups: PreparedPackFile[][]; maxBytes: number } => {
    const groups: PreparedPackFile[][] = Array.from({ length: count }, () => []);
    const sizes = new Array<number>(count).fill(0);
    sorted.forEach((item, index) => {
      const slot = index % count;
      groups[slot]!.push(item);
      sizes[slot]! += item.bytes.byteLength;
    });
    return { groups, maxBytes: Math.max(...sizes) };
  };

  let partitioned = build(bucketCount);
  while (partitioned.maxBytes > MAX_BUCKET_BYTES && bucketCount < sorted.length) {
    bucketCount += 1;
    partitioned = build(bucketCount);
  }

  const buckets: PackBucket[] = [];
  let suffix = 0;
  for (const group of partitioned.groups) {
    if (!group.length) continue;
    buckets.push({ id: `audio-bgm-${suffix++}`, tier: 'world', files: group });
  }
  return buckets;
}

function partitionMapArtFiles(files: PreparedPackFile[]): PackBucket[] {
  if (!files.length) return [];
  const byMap = new Map<string, { hash: number; bytes: number; files: PreparedPackFile[] }>();
  for (const item of files) {
    const mapId = item.path.startsWith('assets/challenge/maps/')
      ? item.path.split('/')[3] ?? item.path
      : item.path.split('/')[2] ?? item.path;
    let group = byMap.get(mapId);
    if (!group) {
      group = { hash: hashUint32(mapId), bytes: 0, files: [] };
      byMap.set(mapId, group);
    }
    group.bytes += item.bytes.byteLength;
    group.files.push(item);
  }

  const mapGroups = [...byMap.entries()]
    .sort((left, right) => (left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0))
    .map(([, group]) => group);
  const totalBytes = mapGroups.reduce((sum, group) => sum + group.bytes, 0);
  let bucketCount = Math.min(mapGroups.length, Math.max(1, Math.ceil(totalBytes / INITIAL_MAP_BUCKET_BYTES)));

  const build = (count: number): { groups: PreparedPackFile[][]; maxBytes: number } => {
    const groups: PreparedPackFile[][] = Array.from({ length: count }, () => []);
    const sizes = new Array<number>(count).fill(0);
    for (const group of mapGroups) {
      const slot = group.hash % count;
      groups[slot]!.push(...group.files);
      sizes[slot]! += group.bytes;
    }
    return { groups, maxBytes: Math.max(...sizes) };
  };

  let partitioned = build(bucketCount);
  while (partitioned.maxBytes > MAX_BUCKET_BYTES && bucketCount < mapGroups.length) {
    bucketCount += 1;
    partitioned = build(bucketCount);
  }

  const buckets: PackBucket[] = [];
  let suffix = 0;
  for (const group of partitioned.groups) {
    if (!group.length) continue;
    buckets.push({ id: `maps-art-${suffix++}`, tier: 'world', files: group });
  }
  return buckets;
}

function classifyPackFiles(prepared: readonly PreparedPackFile[]): PackBucket[] {
  const fixed: Record<string, PreparedPackFile[]> = {
    'core-content': [],
    'maps-content': [],
    'wardrobe-content': [],
    'ui-core': [],
    'ui-extra': [],
    characters: [],
    effects: [],
    'audio-sfx': [],
  };
  const bgmFiles: PreparedPackFile[] = [];
  const mapArtFiles: PreparedPackFile[] = [];

  for (const item of prepared) {
    const rel = item.path;
    if (rel === 'content-manifest.json') {
      fixed['core-content']!.push(item);
    } else if (rel.startsWith('content/maps/')) {
      fixed['maps-content']!.push(item);
    } else if (rel.startsWith('content/wardrobe/')) {
      fixed['wardrobe-content']!.push(item);
    } else if (rel.startsWith('content/')) {
      fixed['core-content']!.push(item);
    } else if (isUiCoreFile(rel)) {
      fixed['ui-core']!.push(item);
    } else if (rel.startsWith('assets/character-atlas/')) {
      fixed.characters!.push(item);
    } else if (rel.startsWith('assets/effect-atlas/')) {
      fixed.effects!.push(item);
    } else if (rel.startsWith('assets/audio/se/')) {
      fixed['audio-sfx']!.push(item);
    } else if (rel.startsWith('assets/audio/bgm/')) {
      bgmFiles.push(item);
    } else if (rel.startsWith('assets/maps/') || rel.startsWith('assets/challenge/maps/')) {
      mapArtFiles.push(item);
    } else {
      fixed['ui-extra']!.push(item);
    }
  }

  const orderedCoreIds = [
    'core-content',
    'maps-content',
    'wardrobe-content',
    'ui-core',
    'ui-extra',
    'characters',
    'effects',
    'audio-sfx',
  ] as const;

  const buckets: PackBucket[] = [];
  for (const id of orderedCoreIds) {
    const files = fixed[id]!;
    if (files.length) buckets.push({ id, tier: 'core', files });
  }
  buckets.push(...partitionBgmFiles(bgmFiles));
  buckets.push(...partitionMapArtFiles(mapArtFiles));
  return buckets;
}

export async function buildWebPacks(distDir: string, options: BuildWebPacksOptions): Promise<BuildWebPacksResult> {
  const allFiles = await scanDistFiles(distDir);
  const shell: string[] = [];
  const packPaths: string[] = [];

  for (const rel of allFiles) {
    if (isShellFile(rel)) shell.push(rel);
    else packPaths.push(rel);
  }

  const prepared: PreparedPackFile[] = [];
  for (const rel of packPaths) {
    const raw = await readFile(path.join(distDir, ...rel.split('/')));
    const gzip: 0 | 1 = shouldGzipPath(rel) ? 1 : 0;
    const bytes = gzip === 1
      ? deterministicGzip(raw)
      : new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
    prepared.push({ path: rel, bytes, mimeCode: mimeCodeForPath(rel), gzip });
  }

  const buckets = classifyPackFiles(prepared);
  const packDir = path.join(distDir, PACK_DIR_NAME);
  await rm(packDir, { recursive: true, force: true });
  await mkdir(packDir, { recursive: true });

  const descriptors: WebPackDescriptor[] = [];
  const packedPaths = new Set<string>();
  let totalBytes = 0;

  for (const bucket of buckets) {
    const entries: InpkInputEntry[] = bucket.files.map(file => {
      if (packedPaths.has(file.path)) throw new Error(`资源包重复打包文件：${file.path}`);
      packedPaths.add(file.path);
      return { path: file.path, bytes: file.bytes, mimeCode: file.mimeCode, gzip: file.gzip };
    });
    const inpk = encodeInpk(entries);
    const sha256 = createHash('sha256').update(inpk).digest('hex');
    const hash = sha256.slice(0, 16);
    const filename = `${bucket.id}-${hash}.inpk`;
    await writeFile(path.join(packDir, filename), inpk);
    totalBytes += inpk.byteLength;
    descriptors.push({
      id: bucket.id,
      tier: bucket.tier,
      file: `${PACK_DIR_NAME}/${filename}`,
      hash,
      sha256,
      bytes: inpk.byteLength,
      fileCount: entries.length,
    });
  }

  if (packedPaths.size !== packPaths.length) {
    const missing = packPaths.filter(rel => !packedPaths.has(rel));
    throw new Error(`资源包遗漏文件（${missing.length} 个）：${missing.slice(0, 5).join(', ')}`);
  }

  const manifest = parseWebPackManifest({
    schema: 1,
    buildId: options.buildId,
    assetVersion: options.assetVersion,
    contentVersion: options.contentVersion,
    shell,
    packs: descriptors,
  });

  await writeFile(path.join(packDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

  return {
    manifest,
    totalFiles: packedPaths.size,
    totalBytes,
    shell,
    packs: descriptors,
  };
}
