/**
 * Web 资源包（INPK v1）二进制格式编解码、清单校验与共享 IndexedDB 常量。
 *
 * 零外部依赖、零 Phaser/DOM 依赖，同时供构建脚本、浏览器主线程同步器与 Service Worker 复用。
 */

export const INPK_MAGIC = 'INPK';
export const INPK_VERSION = 1;
export const INPK_PREFIX_BYTES = 12;

export const PACK_DB_NAME = 'inotia4-asset-packs';
export const PACK_DB_VERSION = 1;
export const PACK_STORE_NAME = 'packs';
export const META_STORE_NAME = 'meta';
export const ACTIVE_INDEX_KEY = 'active-index';
export const PREVIOUS_INDEX_KEY = 'previous-index';
export const SHELL_CACHE_PREFIX = 'inoita-shell-';
export const SHELL_CACHE_NAME = 'inoita-shell-v1';

const MAX_HEADER_BYTES = 16 * 1024 * 1024;
const MAX_UINT32 = 0xffffffff;
const HEX16 = /^[0-9a-f]{16}$/;
const HEX64 = /^[0-9a-f]{64}$/;

export const MIME_TABLE = [
  'application/octet-stream',
  'application/json; charset=utf-8',
  'image/webp',
  'image/png',
  'audio/mpeg',
  'image/svg+xml',
  'text/plain; charset=utf-8',
  'text/css; charset=utf-8',
  'text/javascript; charset=utf-8',
  'text/html; charset=utf-8',
  'application/manifest+json; charset=utf-8',
  'image/jpeg',
  'audio/ogg',
  'audio/wav',
  'font/woff2',
] as const;

const EXTENSION_MIME_CODE: Readonly<Record<string, number>> = {
  '.json': 1,
  '.webp': 2,
  '.png': 3,
  '.mp3': 4,
  '.svg': 5,
  '.txt': 6,
  '.css': 7,
  '.js': 8,
  '.mjs': 8,
  '.html': 9,
  '.webmanifest': 10,
  '.jpg': 11,
  '.jpeg': 11,
  '.ogg': 12,
  '.wav': 13,
  '.woff2': 14,
};

const COMPRESSIBLE_EXTENSIONS = new Set([
  '.json',
  '.svg',
  '.txt',
  '.css',
  '.js',
  '.mjs',
  '.html',
  '.webmanifest',
  '.xml',
]);

export type WebPackGzipFlag = 0 | 1;

export type WebPackEntry = readonly [
  path: string,
  offset: number,
  length: number,
  mimeCode: number,
  gzip: WebPackGzipFlag,
];

export type WebPackTier = 'core' | 'world';

export interface WebPackDescriptor {
  id: string;
  tier: WebPackTier;
  file: string;
  hash: string;
  sha256: string;
  bytes: number;
  fileCount: number;
}

export interface WebPackManifest {
  schema: 1;
  buildId: string;
  assetVersion: string;
  contentVersion: string;
  shell: string[];
  packs: WebPackDescriptor[];
}

export interface StoredWebPackRecord {
  hash: string;
  id: string;
  bytes: number;
  headerLen: number;
  blob: Blob;
}

export type ActivePackFileLocation = readonly [
  packHash: string,
  offset: number,
  length: number,
  mimeCode: number,
  gzip: WebPackGzipFlag,
];

export interface ActivePackIndex {
  key: string;
  buildId: string;
  assetVersion: string;
  contentVersion: string;
  packHashes: string[];
  files: Record<string, ActivePackFileLocation>;
}

export interface InpkInputEntry {
  path: string;
  bytes: Uint8Array;
  mimeCode?: number;
  gzip: WebPackGzipFlag;
}

export interface InpkPrefix {
  version: number;
  headerLen: number;
  payloadStart: number;
}

export interface DecodedInpkHeader extends InpkPrefix {
  entries: WebPackEntry[];
}

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

function extensionOf(relPath: string): string {
  const slash = relPath.lastIndexOf('/');
  const dot = relPath.lastIndexOf('.');
  if (dot <= slash || dot < 0) return '';
  return relPath.slice(dot).toLowerCase();
}

export function mimeCodeForPath(relPath: string): number {
  return EXTENSION_MIME_CODE[extensionOf(relPath)] ?? 0;
}

export function mimeFromCode(code: number): string {
  if (!Number.isInteger(code) || code < 0 || code >= MIME_TABLE.length) return MIME_TABLE[0];
  return MIME_TABLE[code]!;
}

export function shouldGzipPath(relPath: string): boolean {
  return COMPRESSIBLE_EXTENSIONS.has(extensionOf(relPath));
}

export function assertSafePackPath(relPath: string): void {
  if (!relPath) throw new Error('资源包内路径为空');
  if (relPath.startsWith('/') || /^[A-Za-z]:\//.test(relPath)) throw new Error(`资源包路径不能是绝对路径：${relPath}`);
  if (relPath.includes('\\')) throw new Error(`资源包路径不能包含反斜杠：${relPath}`);
  if (relPath.includes('\0')) throw new Error(`资源包路径不能包含 NUL：${relPath}`);
  for (const segment of relPath.split('/')) {
    if (!segment) throw new Error(`资源包路径有空段：${relPath}`);
    if (segment === '.' || segment === '..') throw new Error(`资源包路径不能包含 . 或 ..：${relPath}`);
  }
}

export function encodeInpk(inputs: readonly InpkInputEntry[]): Uint8Array<ArrayBuffer> {
  const seen = new Set<string>();
  const sorted = [...inputs].sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));
  const entries: WebPackEntry[] = [];
  let payloadOffset = 0;

  for (const item of sorted) {
    assertSafePackPath(item.path);
    if (seen.has(item.path)) throw new Error(`资源包内路径重复：${item.path}`);
    seen.add(item.path);
    const mimeCode = item.mimeCode ?? mimeCodeForPath(item.path);
    if (!Number.isInteger(mimeCode) || mimeCode < 0 || mimeCode >= MIME_TABLE.length) {
      throw new Error(`资源包 MIME 编码无效：${mimeCode}`);
    }
    if (item.gzip !== 0 && item.gzip !== 1) throw new Error(`资源包 gzip 标志无效：${String(item.gzip)}`);
    const length = item.bytes.byteLength;
    if (payloadOffset + length > MAX_UINT32) throw new Error('资源包载荷超出 uint32 上限');
    entries.push([item.path, payloadOffset, length, mimeCode, item.gzip]);
    payloadOffset += length;
  }

  const headerBytes = encoder.encode(JSON.stringify(entries));
  if (headerBytes.byteLength > MAX_HEADER_BYTES) throw new Error(`资源包头部过大：${headerBytes.byteLength}`);

  const totalBytes = INPK_PREFIX_BYTES + headerBytes.byteLength + payloadOffset;
  const output = new Uint8Array(totalBytes);
  output[0] = 0x49; // 'I'
  output[1] = 0x4e; // 'N'
  output[2] = 0x50; // 'P'
  output[3] = 0x4b; // 'K'

  const view = new DataView(output.buffer, output.byteOffset, output.byteLength);
  view.setUint32(4, INPK_VERSION, true);
  view.setUint32(8, headerBytes.byteLength, true);
  output.set(headerBytes, INPK_PREFIX_BYTES);

  let cursor = INPK_PREFIX_BYTES + headerBytes.byteLength;
  for (const item of sorted) {
    output.set(item.bytes, cursor);
    cursor += item.bytes.byteLength;
  }
  return output;
}

export function readInpkPrefix(bytes: Uint8Array): InpkPrefix {
  if (bytes.byteLength < INPK_PREFIX_BYTES) {
    throw new Error(`INPK 文件头过短：${bytes.byteLength} 字节`);
  }
  if (bytes[0] !== 0x49 || bytes[1] !== 0x4e || bytes[2] !== 0x50 || bytes[3] !== 0x4b) {
    throw new Error('INPK 魔数无效');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = view.getUint32(4, true);
  if (version !== INPK_VERSION) throw new Error(`不支持的 INPK 版本：${version}`);
  const headerLen = view.getUint32(8, true);
  if (headerLen < 2 || headerLen > MAX_HEADER_BYTES) throw new Error(`INPK 头部长度无效：${headerLen}`);
  return { version, headerLen, payloadStart: INPK_PREFIX_BYTES + headerLen };
}

export function decodeInpkHeader(bytes: Uint8Array, totalPackBytes?: number): DecodedInpkHeader {
  const prefix = readInpkPrefix(bytes);
  if (bytes.byteLength < prefix.payloadStart) {
    throw new Error(`INPK 头部被截断：需要 ${prefix.payloadStart} 字节，实际 ${bytes.byteLength} 字节`);
  }
  const payloadBound = totalPackBytes !== undefined ? totalPackBytes - prefix.payloadStart : undefined;
  if (payloadBound !== undefined && payloadBound < 0) {
    throw new Error(`INPK 总大小小于头部长度：${totalPackBytes} < ${prefix.payloadStart}`);
  }

  let parsed: unknown;
  try {
    const jsonText = decoder.decode(bytes.subarray(INPK_PREFIX_BYTES, prefix.payloadStart));
    parsed = JSON.parse(jsonText);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`INPK 头部 JSON 解析失败：${reason}`);
  }

  if (!Array.isArray(parsed)) throw new Error('INPK 头部必须是条目数组');
  const entries: WebPackEntry[] = [];
  const seen = new Set<string>();

  for (const raw of parsed) {
    if (!Array.isArray(raw) || raw.length !== 5) throw new Error('INPK 条目格式无效');
    const [entryPath, offset, length, mimeCode, gzip] = raw as unknown[];
    if (typeof entryPath !== 'string') throw new Error('INPK 条目路径必须是字符串');
    assertSafePackPath(entryPath);
    if (seen.has(entryPath)) throw new Error(`INPK 条目路径重复：${entryPath}`);
    seen.add(entryPath);
    if (typeof offset !== 'number' || !Number.isSafeInteger(offset) || offset < 0 || offset > MAX_UINT32) {
      throw new Error(`INPK 条目偏移无效：${entryPath}`);
    }
    if (typeof length !== 'number' || !Number.isSafeInteger(length) || length < 0 || length > MAX_UINT32) {
      throw new Error(`INPK 条目长度无效：${entryPath}`);
    }
    if (offset + length > MAX_UINT32) throw new Error(`INPK 条目范围超出 uint32：${entryPath}`);
    if (payloadBound !== undefined && offset + length > payloadBound) {
      throw new Error(`INPK 条目越界：${entryPath}`);
    }
    if (typeof mimeCode !== 'number' || !Number.isInteger(mimeCode) || mimeCode < 0 || mimeCode >= MIME_TABLE.length) {
      throw new Error(`INPK 条目 MIME 编码无效：${entryPath}`);
    }
    if (gzip !== 0 && gzip !== 1) throw new Error(`INPK 条目压缩标志无效：${entryPath}`);
    entries.push([entryPath, offset, length, mimeCode, gzip]);
  }

  return { ...prefix, entries };
}

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label}必须是对象`);
  }
  return value as Record<string, unknown>;
}

function assertHex(value: unknown, pattern: RegExp, label: string): string {
  if (typeof value !== 'string' || !pattern.test(value)) {
    throw new Error(`${label}必须是固定长度小写十六进制`);
  }
  return value;
}

export function parseWebPackManifest(raw: unknown): WebPackManifest {
  const root = asRecord(raw, '资源包清单');
  if (root.schema !== 1) throw new Error('资源包清单 schema 必须是 1');
  const buildId = assertHex(root.buildId, HEX16, '资源包清单 buildId');
  const assetVersion = assertHex(root.assetVersion, HEX16, '资源包清单 assetVersion');
  const contentVersion = assertHex(root.contentVersion, HEX16, '资源包清单 contentVersion');

  if (!Array.isArray(root.shell)) throw new Error('资源包清单 shell 必须是数组');
  const shell: string[] = [];
  const shellSeen = new Set<string>();
  for (const item of root.shell) {
    if (typeof item !== 'string') throw new Error('资源包清单 shell 条目必须是字符串');
    assertSafePackPath(item);
    if (shellSeen.has(item)) throw new Error(`资源包清单 shell 条目重复：${item}`);
    shellSeen.add(item);
    shell.push(item);
  }

  if (!Array.isArray(root.packs)) throw new Error('资源包清单 packs 必须是数组');
  const packs: WebPackDescriptor[] = [];
  const packIds = new Set<string>();
  for (const entry of root.packs) {
    const item = asRecord(entry, '资源包条目');
    if (typeof item.id !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(item.id)) {
      throw new Error(`资源包 id 无效：${String(item.id)}`);
    }
    if (packIds.has(item.id)) throw new Error(`资源包 id 重复：${item.id}`);
    packIds.add(item.id);
    if (item.tier !== 'core' && item.tier !== 'world') {
      throw new Error(`资源包 tier 无效：${item.id}`);
    }
    const hash = assertHex(item.hash, HEX16, `资源包 ${item.id} 的 hash`);
    const sha256 = assertHex(item.sha256, HEX64, `资源包 ${item.id} 的 sha256`);
    if (!sha256.startsWith(hash)) throw new Error(`资源包 ${item.id} 的 hash 与 sha256 不一致`);
    const expectedFile = `_packs/${item.id}-${hash}.inpk`;
    if (item.file !== expectedFile) throw new Error(`资源包 ${item.id} 的 file 路径无效：${String(item.file)}`);
    if (typeof item.bytes !== 'number' || !Number.isSafeInteger(item.bytes) || item.bytes < INPK_PREFIX_BYTES) {
      throw new Error(`资源包 ${item.id} 的 bytes 无效`);
    }
    if (typeof item.fileCount !== 'number' || !Number.isSafeInteger(item.fileCount) || item.fileCount < 0) {
      throw new Error(`资源包 ${item.id} 的 fileCount 无效`);
    }
    packs.push({
      id: item.id,
      tier: item.tier,
      file: expectedFile,
      hash,
      sha256,
      bytes: item.bytes,
      fileCount: item.fileCount,
    });
  }

  return { schema: 1, buildId, assetVersion, contentVersion, shell, packs };
}

export function isValidActivePackIndex(raw: unknown): raw is ActivePackIndex {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const record = raw as Record<string, unknown>;
  if (typeof record.key !== 'string' || !record.key) return false;
  if (typeof record.buildId !== 'string' || !HEX16.test(record.buildId)) return false;
  if (typeof record.assetVersion !== 'string' || !HEX16.test(record.assetVersion)) return false;
  if (typeof record.contentVersion !== 'string' || !HEX16.test(record.contentVersion)) return false;
  if (!Array.isArray(record.packHashes) || !record.packHashes.every(item => typeof item === 'string' && HEX16.test(item))) {
    return false;
  }
  if (!record.files || typeof record.files !== 'object' || Array.isArray(record.files)) return false;
  return true;
}
