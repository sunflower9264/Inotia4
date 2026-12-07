/**
 * Web 端资源包预下载与本地 IndexedDB 持久化同步器。
 *
 * 严格限定于 Web 生产构建（跳过 Android APK / Vite dev / 私密模式 / `?no-cache`），
 * 负责注册 Service Worker、核对 `/_packs/manifest.json`、并发流式下载缺失 `.inpk` 包、
 * SHA-256 校验与逐包断点落盘、刷新 SW 索引及多标签页安全垃圾回收。
 */

import {
  ACTIVE_INDEX_KEY, INPK_PREFIX_BYTES, META_STORE_NAME, PACK_DB_NAME, PACK_DB_VERSION,
  PACK_STORE_NAME, PREVIOUS_INDEX_KEY, SHELL_CACHE_NAME, SHELL_CACHE_PREFIX,
  decodeInpkHeader, isValidActivePackIndex, parseWebPackManifest,
  type ActivePackFileLocation, type ActivePackIndex, type StoredWebPackRecord,
  type WebPackDescriptor, type WebPackManifest,
} from './web-pack-format.ts';

declare const __STORY_ASSET_VERSION__: string;
declare const __STORY_CONTENT_VERSION__: string;

const ANDROID_PACKAGED_HOSTS = new Set(['inoita.invalid', 'appassets.androidplatform.net']);
const DEFAULT_SW_TIMEOUT_MS = 5_000;
const DEFAULT_SW_MESSAGE_TIMEOUT_MS = 3_000;
const DEFAULT_IDB_TIMEOUT_MS = 10_000;
const DEFAULT_FETCH_TIMEOUT_MS = 30_000; const DEFAULT_STREAM_IDLE_TIMEOUT_MS = 30_000;
const DEFAULT_CONCURRENCY = 3;
const DEFAULT_RETRY_DELAYS_MS = [500, 1_500] as const;
const DEFAULT_PROGRESS_THROTTLE_MS = 100;
const QUOTA_HEADROOM_FACTOR = 1.25;

export type WebPackWaitMode = 'all' | 'core';
export type WebPackDegradeReason = 'unsupported' | 'sw-timeout' | 'version-mismatch' | 'quota' | 'idb-error';

export interface WebPackSyncProgress {
  phase: 'registering' | 'checking' | 'downloading' | 'committing';
  loadedBytes: number; totalBytes: number; completedPacks: number; totalPacks: number; ratio: number;
}
export interface WebPackSyncResult {
  status: 'synced' | 'up-to-date' | 'unsupported' | 'degraded';
  reason?: WebPackDegradeReason; buildId?: string;
  downloadedPacks: number; downloadedBytes: number; totalPacks: number; totalBytes: number;
  background?: Promise<void>;
}
export interface WebPackCacheStatus { supported: boolean; packCount: number; totalBytes: number; buildId: string | null }
export interface SwWorkerLike {
  readonly state?: string;
  postMessage(message: unknown, transfer?: Transferable[]): void;
  addEventListener?(type: string, listener: () => void, options?: { once?: boolean }): void;
  removeEventListener?(type: string, listener: () => void): void;
}
export interface SwRegistrationLike {
  readonly active?: SwWorkerLike | null; readonly waiting?: SwWorkerLike | null; readonly installing?: SwWorkerLike | null;
  addEventListener?(type: string, listener: () => void, options?: { once?: boolean }): void;
  removeEventListener?(type: string, listener: () => void): void;
}
export interface SwContainerLike {
  readonly controller?: SwWorkerLike | null;
  readonly ready?: Promise<SwRegistrationLike>;
  register(scriptURL: string, options?: { updateViaCache?: 'all' | 'imports' | 'none' }): Promise<SwRegistrationLike>;
  addEventListener?(type: string, listener: () => void, options?: { once?: boolean }): void;
  removeEventListener?(type: string, listener: () => void): void;
}
export interface StorageManagerLike { persist?(): Promise<boolean>; estimate?(): Promise<{ quota?: number; usage?: number }> }
export interface CacheBucketLike {
  match(request: Request | string): Promise<Response | undefined>;
  put(request: Request | string, response: Response): Promise<void>;
  delete?(request: Request | string): Promise<boolean>;
  keys?(): Promise<readonly Request[]>;
}
export interface CacheStorageLike { open(name: string): Promise<CacheBucketLike>; keys(): Promise<string[]>; delete(name: string): Promise<boolean> }

export interface WebPackCacheEnv {
  readonly buildMode: string;
  readonly assetVersion: string;
  readonly contentVersion: string;
  readonly hasInotiaNative: boolean;
  readonly inoitaEngine: string;
  readonly hostname: string;
  readonly search: string;
  readonly serviceWorker?: SwContainerLike;
  readonly indexedDB?: IDBFactory;
  readonly hasDecompressionStream: boolean;
  readonly sha256?: (bytes: Uint8Array<ArrayBuffer>) => Promise<string>;
  readonly fetch: (input: string, init?: RequestInit) => Promise<Response>;
  readonly storage?: StorageManagerLike;
  readonly caches?: CacheStorageLike;
  readonly sendSwMessage?: (worker: SwWorkerLike, payload: unknown, timeoutMs: number) => Promise<unknown>;
  readonly recordDiagnostic?: (kind: string, details: Record<string, unknown>) => void;
  readonly now?: () => number;
  readonly sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  readonly swTimeoutMs?: number; readonly swMessageTimeoutMs?: number;
  readonly fetchTimeoutMs?: number; readonly streamIdleTimeoutMs?: number;
  readonly maxConcurrency?: number;
  readonly retryDelaysMs?: readonly number[];
  readonly progressThrottleMs?: number;
}

export interface WebPackSyncOptions {
  mode?: WebPackWaitMode;
  signal?: AbortSignal;
  onProgress?: (progress: WebPackSyncProgress) => void;
  env?: Partial<WebPackCacheEnv>;
}

interface BuildGlobals {
  __inoitaBuild?: { mode?: string; assetVersion?: string; contentVersion?: string };
  __inoitaEngine?: string;
  InotiaNative?: unknown;
}

function defaultSha256(): ((bytes: Uint8Array<ArrayBuffer>) => Promise<string>) | undefined {
  const subtle = typeof crypto !== 'undefined' ? crypto.subtle : undefined;
  if (!subtle || typeof subtle.digest !== 'function') return undefined;
  return async (bytes: Uint8Array<ArrayBuffer>): Promise<string> => {
    const view = new Uint8Array(await subtle.digest('SHA-256', bytes));
    let hex = '';
    for (let i = 0; i < view.length; i += 1) hex += view[i]!.toString(16).padStart(2, '0');
    return hex;
  };
}

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(signal.reason ?? new DOMException('已取消', 'AbortError'));
  if (ms <= 0) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => { clearTimeout(timer); reject(signal?.reason ?? new DOMException('已取消', 'AbortError')); };
    const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
    (timer as { unref?: () => void }).unref?.();
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function defaultSendSwMessage(worker: SwWorkerLike, payload: unknown, timeoutMs: number): Promise<unknown> {
  if (typeof MessageChannel === 'undefined') {
    worker.postMessage(payload);
    return Promise.resolve({ ok: true });
  }
  return new Promise<unknown>((resolve, reject) => {
    const channel = new MessageChannel();
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      channel.port1.onmessage = null;
      reject(new Error('Service Worker 响应超时'));
    }, timeoutMs);
    (timer as { unref?: () => void }).unref?.();
    channel.port1.onmessage = event => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      channel.port1.onmessage = null;
      resolve(event.data);
    };
    try {
      worker.postMessage(payload, [channel.port2]);
    } catch (error) {
      clearTimeout(timer);
      settled = true;
      reject(error);
    }
  });
}

function resolveEnv(overrides?: Partial<WebPackCacheEnv>): WebPackCacheEnv {
  const globals = globalThis as unknown as BuildGlobals;
  const buildInfo = globals.__inoitaBuild;
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const loc = typeof location !== 'undefined' ? location : undefined;
  const has = <K extends keyof WebPackCacheEnv>(key: K): boolean => !!overrides && key in overrides;
  return {
    buildMode: overrides?.buildMode ?? (buildInfo?.mode ?? ''),
    assetVersion: overrides?.assetVersion
      ?? (typeof __STORY_ASSET_VERSION__ === 'string' && __STORY_ASSET_VERSION__ ? __STORY_ASSET_VERSION__ : (buildInfo?.assetVersion ?? '')),
    contentVersion: overrides?.contentVersion
      ?? (typeof __STORY_CONTENT_VERSION__ === 'string' && __STORY_CONTENT_VERSION__ ? __STORY_CONTENT_VERSION__ : (buildInfo?.contentVersion ?? '')),
    hasInotiaNative: overrides?.hasInotiaNative ?? Boolean(globals.InotiaNative),
    inoitaEngine: overrides?.inoitaEngine ?? (globals.__inoitaEngine ?? ''),
    hostname: overrides?.hostname ?? (loc?.hostname ?? ''),
    search: overrides?.search ?? (loc?.search ?? ''),
    serviceWorker: has('serviceWorker') ? overrides!.serviceWorker : (nav && 'serviceWorker' in nav ? nav.serviceWorker as unknown as SwContainerLike : undefined),
    indexedDB: has('indexedDB') ? overrides!.indexedDB : (typeof indexedDB !== 'undefined' ? indexedDB : undefined),
    hasDecompressionStream: overrides?.hasDecompressionStream ?? (typeof DecompressionStream === 'function'),
    sha256: has('sha256') ? overrides!.sha256 : defaultSha256(),
    fetch: overrides?.fetch ?? ((input, init) => fetch(input, init)),
    storage: has('storage') ? overrides!.storage : (nav?.storage as unknown as StorageManagerLike | undefined),
    caches: has('caches') ? overrides!.caches : (typeof caches !== 'undefined' ? caches as unknown as CacheStorageLike : undefined),
    sendSwMessage: overrides?.sendSwMessage ?? defaultSendSwMessage,
    recordDiagnostic: overrides?.recordDiagnostic ?? ((kind, details) => { globalThis.storyDiagnostics?.record(kind, details); }),
    now: overrides?.now ?? (() => Date.now()),
    sleep: overrides?.sleep ?? defaultSleep,
    swTimeoutMs: overrides?.swTimeoutMs ?? DEFAULT_SW_TIMEOUT_MS,
    swMessageTimeoutMs: overrides?.swMessageTimeoutMs ?? DEFAULT_SW_MESSAGE_TIMEOUT_MS,
    fetchTimeoutMs: overrides?.fetchTimeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS,
    streamIdleTimeoutMs: overrides?.streamIdleTimeoutMs ?? DEFAULT_STREAM_IDLE_TIMEOUT_MS,
    maxConcurrency: overrides?.maxConcurrency ?? DEFAULT_CONCURRENCY,
    retryDelaysMs: overrides?.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS,
    progressThrottleMs: overrides?.progressThrottleMs ?? DEFAULT_PROGRESS_THROTTLE_MS,
  };
}

/** 严格门控：仅在 Web 生产构建、非 Android 原生壳、无 `?no-cache` 且具备全部浏览器能力时启用。 */
export function webPackCacheSupported(overrides?: Partial<WebPackCacheEnv>): boolean {
  const env = resolveEnv(overrides);
  if (env.buildMode !== 'build' || env.hasInotiaNative || env.inoitaEngine === 'cefrium') return false;
  if (ANDROID_PACKAGED_HOSTS.has(env.hostname)) return false;
  if (env.search && new URLSearchParams(env.search).has('no-cache')) return false;
  return (
    typeof env.serviceWorker?.register === 'function'
    && typeof env.indexedDB?.open === 'function'
    && env.hasDecompressionStream
    && Boolean(env.sha256)
  );
}

export function formatPackBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 0.1) return `${mb.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function isQuotaError(error: unknown): boolean {
  const name = error && typeof error === 'object' && 'name' in error && typeof error.name === 'string' ? error.name : '';
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED';
}

function isAbortError(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && 'name' in error && error.name === 'AbortError');
}

function formatError(error: unknown): string {
  return error instanceof Error ? (error.message || error.name) : String(error);
}

function idbReq<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB 请求失败'));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB 事务失败'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB 事务中止'));
  });
}

function openPackDb(factory: IDBFactory, timeoutMs = DEFAULT_IDB_TIMEOUT_MS): Promise<IDBDatabase> {
  return new Promise<IDBDatabase>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => { if (!settled) { settled = true; reject(new Error('打开资源包数据库超时')); } }, timeoutMs);
    (timer as { unref?: () => void }).unref?.();
    const fail = (error: unknown) => { if (!settled) { settled = true; clearTimeout(timer); reject(error); } };
    let request: IDBOpenDBRequest;
    try { request = factory.open(PACK_DB_NAME, PACK_DB_VERSION); } catch (error) { fail(error); return; }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(PACK_STORE_NAME)) db.createObjectStore(PACK_STORE_NAME, { keyPath: 'hash' });
      if (!db.objectStoreNames.contains(META_STORE_NAME)) db.createObjectStore(META_STORE_NAME, { keyPath: 'key' });
    };
    request.onsuccess = () => {
      clearTimeout(timer);
      const db = request.result;
      if (settled) { try { db.close(); } catch { /* 超时后关闭迟到的数据库连接 */ } return; }
      settled = true;
      db.onversionchange = () => { try { db.close(); } catch { /* 版本变更关闭旧连接 */ } };
      resolve(db);
    };
    request.onerror = () => fail(request.error ?? new Error('无法打开资源包数据库'));
    request.onblocked = () => fail(new Error('资源包数据库被阻塞'));
  });
}

function closeDb(db: IDBDatabase | undefined): void {
  if (!db) return;
  try { db.close(); } catch { /* 忽略已关闭连接异常 */ }
}

function idbGet<T>(db: IDBDatabase, store: string, key: string): Promise<T | undefined> {
  return idbReq<T | undefined>(db.transaction(store, 'readonly').objectStore(store).get(key));
}

async function idbKeys(db: IDBDatabase, store: string): Promise<string[]> {
  const keys = await idbReq(db.transaction(store, 'readonly').objectStore(store).getAllKeys());
  return keys.filter((key): key is string => typeof key === 'string');
}

function idbAll<T>(db: IDBDatabase, store: string): Promise<T[]> {
  return idbReq<T[]>(db.transaction(store, 'readonly').objectStore(store).getAll());
}

async function idbPut(db: IDBDatabase, store: string, value: unknown): Promise<void> {
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).put(value);
  await txDone(tx);
}

async function idbDeleteKeys(db: IDBDatabase, store: string, keys: readonly string[]): Promise<void> {
  if (!keys.length) return;
  const tx = db.transaction(store, 'readwrite');
  const objectStore = tx.objectStore(store);
  for (const key of keys) objectStore.delete(key);
  await txDone(tx);
}

function withTimeout<T>(work: Promise<T>, timeoutMs: number, label: string, signal?: AbortSignal): Promise<T> {
  if (signal?.aborted) return Promise.reject(signal.reason ?? new DOMException('已取消', 'AbortError'));
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const cleanup = () => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); };
    const onAbort = () => { if (!settled) { settled = true; cleanup(); reject(signal?.reason ?? new DOMException('已取消', 'AbortError')); } };
    const timer = setTimeout(() => { if (!settled) { settled = true; cleanup(); reject(new Error(`${label}超时`)); } }, timeoutMs);
    (timer as { unref?: () => void }).unref?.();
    signal?.addEventListener('abort', onAbort, { once: true });
    work.then(
      value => { if (!settled) { settled = true; cleanup(); resolve(value); } },
      error => { if (!settled) { settled = true; cleanup(); reject(error); } },
    );
  });
}

function fetchWithTimeout(env: WebPackCacheEnv, input: string, init: RequestInit, timeoutMs: number, signal: AbortSignal | undefined, label: string): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new DOMException(`${label}超时`, 'TimeoutError')), timeoutMs);
  (timer as { unref?: () => void }).unref?.();
  const onAbort = (): void => controller.abort(signal?.reason);
  signal?.addEventListener('abort', onAbort, { once: true });
  return withTimeout(env.fetch(input, { ...init, signal: controller.signal }), timeoutMs, label, signal).finally(() => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); });
}

function waitForWorkerActivated(worker: SwWorkerLike): Promise<void> {
  if (worker.state === 'activated' || !worker.addEventListener) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const onChange = () => {
      if (worker.state === 'activated') { worker.removeEventListener?.('statechange', onChange); resolve(); }
      else if (worker.state === 'redundant') { worker.removeEventListener?.('statechange', onChange); reject(new Error('Service Worker 安装失效')); }
    };
    worker.addEventListener!('statechange', onChange);
  });
}

async function ensureServiceWorker(env: WebPackCacheEnv, signal?: AbortSignal): Promise<SwWorkerLike> {
  const container = env.serviceWorker;
  if (!container) throw new Error('Service Worker 不可用');
  const work = (async (): Promise<SwWorkerLike> => {
    let reg: SwRegistrationLike;
    try {
      reg = await container.register('/sw.js', { updateViaCache: 'none' });
    } catch (error) {
      if (container.controller) return container.controller;
      throw error;
    }
    if (reg.active && !reg.installing && !reg.waiting && !container.controller) {
      throw new Error('当前页面已绕过 Service Worker（如强制刷新）');
    }
    let worker = reg.active ?? null;
    if (!worker) {
      const pending = reg.installing ?? reg.waiting ?? null;
      if (pending) await waitForWorkerActivated(pending);
      worker = (container.ready ? (await container.ready).active : undefined) ?? reg.active ?? pending;
    }
    if (!container.controller && container.addEventListener) {
      await new Promise<void>(resolve => {
        const onClaim = () => { container.removeEventListener?.('controllerchange', onClaim); resolve(); };
        container.addEventListener!('controllerchange', onClaim, { once: true });
        if (container.controller) { container.removeEventListener?.('controllerchange', onClaim); resolve(); }
      });
    }
    const active = container.controller ?? worker;
    if (!active) throw new Error('Service Worker 未激活');
    return active;
  })();
  return withTimeout(work, env.swTimeoutMs ?? DEFAULT_SW_TIMEOUT_MS, 'Service Worker 激活', signal);
}

async function reloadSwIndex(env: WebPackCacheEnv, worker: SwWorkerLike | undefined): Promise<{ ok: boolean; clientCount: number }> {
  const target = env.serviceWorker?.controller ?? worker;
  if (!target) return { ok: false, clientCount: 1 };
  try {
    const reply = await env.sendSwMessage!(target, { type: 'reload-index' }, env.swMessageTimeoutMs ?? DEFAULT_SW_MESSAGE_TIMEOUT_MS) as {
      ok?: unknown; clientCount?: unknown;
    } | undefined;
    const count = typeof reply?.clientCount === 'number' && Number.isSafeInteger(reply.clientCount) && reply.clientCount >= 1 ? reply.clientCount : 1;
    return { ok: reply?.ok !== false, clientCount: count };
  } catch (error) {
    env.recordDiagnostic?.('web-pack-sw-reload-failed', { reason: formatError(error) });
    return { ok: false, clientCount: 1 };
  }
}

async function streamResponseBytes(
  response: Response, expectedBytes: number, onChunk: (loaded: number) => void, signal?: AbortSignal, idleTimeoutMs = DEFAULT_STREAM_IDLE_TIMEOUT_MS,
): Promise<Uint8Array<ArrayBuffer>> {
  const reader = response.body?.getReader();
  if (!reader) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    onChunk(bytes.byteLength);
    return bytes;
  }
  const chunks: Uint8Array[] = [];
  let received = 0;
  try {
    while (true) {
      signal?.throwIfAborted();
      const { done, value } = await withTimeout(reader.read(), idleTimeoutMs, '下载资源包响应体', signal);
      if (done) break;
      if (value && value.byteLength > 0) {
        chunks.push(value);
        received += value.byteLength;
        if (received > expectedBytes) throw new Error(`资源包体积超出清单声明（期望 ${expectedBytes}，已收 ${received}）`);
        onChunk(received);
      }
    }
  } finally {
    try { await reader.cancel(); } catch { /* 流已关闭或已出错时忽略 */ }
    try { reader.releaseLock(); } catch { /* 读请求尚未清空时忽略 */ }
  }
  const combined = new Uint8Array(received);
  let cursor = 0;
  for (const chunk of chunks) { combined.set(chunk, cursor); cursor += chunk.byteLength; }
  return combined;
}

async function collectStoredPackEntries(
  db: IDBDatabase,
  packs: readonly WebPackDescriptor[],
  storedHashes: ReadonlySet<string>,
  existingIndex: ActivePackIndex | undefined,
): Promise<{ entriesByPack: Map<string, [string, ActivePackFileLocation][]>; missing: WebPackDescriptor[] }> {
  const existingByHash = new Map<string, [string, ActivePackFileLocation][]>();
  if (existingIndex) {
    for (const [relPath, loc] of Object.entries(existingIndex.files)) {
      let list = existingByHash.get(loc[0]);
      if (!list) { list = []; existingByHash.set(loc[0], list); }
      list.push([relPath, loc]);
    }
  }
  const entriesByPack = new Map<string, [string, ActivePackFileLocation][]>();
  const missing: WebPackDescriptor[] = [];
  for (const pack of packs) {
    if (!storedHashes.has(pack.hash)) { missing.push(pack); continue; }
    const reused = existingByHash.get(pack.hash);
    if (existingIndex?.packHashes.includes(pack.hash) && reused && reused.length === pack.fileCount) {
      entriesByPack.set(pack.hash, reused);
      continue;
    }
    try {
      const record = await idbGet<StoredWebPackRecord>(db, PACK_STORE_NAME, pack.hash);
      if (!record?.blob || record.bytes !== pack.bytes || record.blob.size !== pack.bytes) { missing.push(pack); continue; }
      const headerBuf = await record.blob.slice(0, INPK_PREFIX_BYTES + record.headerLen).arrayBuffer();
      const decoded = decodeInpkHeader(new Uint8Array(headerBuf), pack.bytes);
      if (decoded.entries.length !== pack.fileCount) { missing.push(pack); continue; }
      entriesByPack.set(pack.hash, decoded.entries.map(([p, off, len, mime, gz]) => [p, [pack.hash, off, len, mime, gz]]));
    } catch {
      missing.push(pack);
    }
  }
  return { entriesByPack, missing };
}

async function downloadAndStoreOnePack(
  db: IDBDatabase,
  env: WebPackCacheEnv,
  pack: WebPackDescriptor,
  onLoadedBytes: (loaded: number) => void,
  signal: AbortSignal,
): Promise<[string, ActivePackFileLocation][]> {
  const retryDelays = env.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;
  let lastError: unknown;
  for (let attempt = 0; attempt <= retryDelays.length; attempt += 1) {
    signal.throwIfAborted();
    onLoadedBytes(0);
    try {
      const response = await fetchWithTimeout(env, `/${pack.file}`, {}, env.fetchTimeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS, signal, `下载资源包 ${pack.id}`);
      if (!response.ok) throw new Error(`下载资源包失败（HTTP ${response.status}）：${pack.id}`);
      const bytes = await streamResponseBytes(response, pack.bytes, onLoadedBytes, signal, env.streamIdleTimeoutMs ?? DEFAULT_STREAM_IDLE_TIMEOUT_MS);
      if (bytes.byteLength !== pack.bytes) throw new Error(`资源包长度不匹配：${pack.id}`);
      if (await env.sha256!(bytes) !== pack.sha256) throw new Error(`资源包校验失败：${pack.id}`);
      const decoded = decodeInpkHeader(bytes, pack.bytes);
      if (decoded.entries.length !== pack.fileCount) throw new Error(`资源包条目数不匹配：${pack.id}`);
      const record: StoredWebPackRecord = {
        hash: pack.hash,
        id: pack.id,
        bytes: pack.bytes,
        headerLen: decoded.headerLen,
        blob: new Blob([bytes], { type: 'application/octet-stream' }),
      };
      await idbPut(db, PACK_STORE_NAME, record);
      onLoadedBytes(pack.bytes);
      return decoded.entries.map(([p, off, len, mime, gz]) => [p, [pack.hash, off, len, mime, gz]]);
    } catch (error) {
      lastError = error;
      if (isAbortError(error) || isQuotaError(error) || signal.aborted) throw error;
      if (attempt < retryDelays.length) await env.sleep!(retryDelays[attempt]!, signal);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(formatError(lastError));
}

async function downloadMissingPacks(
  db: IDBDatabase,
  env: WebPackCacheEnv,
  missing: readonly WebPackDescriptor[],
  onProgress: ((progress: WebPackSyncProgress) => void) | undefined,
  signal?: AbortSignal,
): Promise<{
  quotaDegraded: boolean;
  downloadedPacks: number;
  downloadedBytes: number;
  entriesByPack: Map<string, [string, ActivePackFileLocation][]>;
}> {
  const totalBytes = missing.reduce((sum, pack) => sum + pack.bytes, 0);
  const totalPacks = missing.length;
  const entriesByPack = new Map<string, [string, ActivePackFileLocation][]>();
  const loadedByPack = new Map<string, number>();
  const now = env.now ?? (() => Date.now());
  const throttleMs = env.progressThrottleMs ?? DEFAULT_PROGRESS_THROTTLE_MS;
  let completedPacks = 0;
  let lastProgressAt = -Infinity;
  let quotaDegraded = false;
  let fatalError: unknown;

  const emitProgress = (force: boolean): void => {
    if (!onProgress) return;
    const current = now();
    if (!force && current - lastProgressAt < throttleMs) return;
    lastProgressAt = current;
    let loadedBytes = 0;
    for (const value of loadedByPack.values()) loadedBytes += value;
    loadedBytes = Math.min(totalBytes, loadedBytes);
    onProgress({
      phase: 'downloading', loadedBytes, totalBytes, completedPacks, totalPacks,
      ratio: totalBytes > 0 ? loadedBytes / totalBytes : 1,
    });
  };

  emitProgress(true);
  const runController = new AbortController();
  const forwardAbort = () => runController.abort(signal?.reason);
  if (signal?.aborted) forwardAbort();
  signal?.addEventListener('abort', forwardAbort, { once: true });

  const concurrency = Math.max(1, Math.min(missing.length, env.maxConcurrency ?? DEFAULT_CONCURRENCY));
  let cursor = 0;
  const workerLoop = async (): Promise<void> => {
    while (!runController.signal.aborted) {
      const index = cursor++;
      if (index >= missing.length) return;
      const pack = missing[index]!;
      try {
        const entries = await downloadAndStoreOnePack(db, env, pack, loaded => {
          loadedByPack.set(pack.hash, loaded);
          emitProgress(false);
        }, runController.signal);
        entriesByPack.set(pack.hash, entries);
        completedPacks += 1;
        emitProgress(true);
      } catch (error) {
        if (isQuotaError(error)) { quotaDegraded = true; runController.abort(error); return; }
        if (!fatalError) fatalError = error;
        runController.abort(error);
        return;
      }
    }
  };

  try {
    await Promise.all(Array.from({ length: concurrency }, () => workerLoop()));
  } finally {
    signal?.removeEventListener('abort', forwardAbort);
  }
  if (quotaDegraded) return { quotaDegraded: true, downloadedPacks: completedPacks, downloadedBytes: 0, entriesByPack };
  if (fatalError) throw fatalError;
  signal?.throwIfAborted();
  return { quotaDegraded: false, downloadedPacks: completedPacks, downloadedBytes: totalBytes, entriesByPack };
}

async function commitActiveIndex(
  db: IDBDatabase,
  manifest: WebPackManifest,
  committedPacks: readonly WebPackDescriptor[],
  entriesByPack: ReadonlyMap<string, [string, ActivePackFileLocation][]>,
  existingActive: ActivePackIndex | undefined,
): Promise<ActivePackIndex> {
  const files: Record<string, ActivePackFileLocation> = {};
  const packHashes: string[] = [];
  for (const pack of committedPacks) {
    const entries = entriesByPack.get(pack.hash);
    if (!entries) continue;
    packHashes.push(pack.hash);
    for (const [relPath, location] of entries) files[relPath] = location;
  }
  const nextIndex: ActivePackIndex = {
    key: ACTIVE_INDEX_KEY, buildId: manifest.buildId,
    assetVersion: manifest.assetVersion, contentVersion: manifest.contentVersion,
    packHashes, files,
  };
  const tx = db.transaction(META_STORE_NAME, 'readwrite');
  const metaStore = tx.objectStore(META_STORE_NAME);
  if (existingActive && existingActive.buildId !== manifest.buildId) {
    metaStore.put({ ...existingActive, key: PREVIOUS_INDEX_KEY });
  }
  metaStore.put(nextIndex);
  await txDone(tx);
  return nextIndex;
}

async function warmShellCache(env: WebPackCacheEnv, shellPaths: readonly string[], signal?: AbortSignal): Promise<void> {
  if (!env.caches || !shellPaths.length) return;
  try {
    const cache = await env.caches.open(SHELL_CACHE_NAME);
    const desired = new Set(shellPaths.map(item => `/${item}`));
    for (const rel of shellPaths) {
      if (signal?.aborted) return;
      const urlPath = `/${rel}`;
      const isHashed = rel.startsWith('bundles/');
      if (isHashed && await cache.match(urlPath)) continue;
      const response = await fetchWithTimeout(env, urlPath, { cache: isHashed ? 'default' : 'no-cache' }, env.fetchTimeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS, signal, '离线壳资源下载');
      if (response.ok) await cache.put(urlPath, response);
    }
    if (cache.keys && cache.delete) {
      for (const req of await cache.keys()) {
        let pathname: string;
        try { pathname = new URL(req.url).pathname; } catch { continue; }
        if (pathname.startsWith('/bundles/') && !desired.has(pathname)) await cache.delete(req);
      }
    }
  } catch {
    /* 离线壳预热属于最佳努力，失败不阻断游戏启动 */
  }
}

async function runPackGc(
  env: WebPackCacheEnv,
  db: IDBDatabase,
  activeHashes: readonly string[],
  extraKeepHashes: readonly string[],
  clientCount: number,
): Promise<void> {
  try {
    const keep = new Set<string>([...activeHashes, ...extraKeepHashes]);
    if (clientCount > 1) {
      const previous = await idbGet<unknown>(db, META_STORE_NAME, PREVIOUS_INDEX_KEY);
      if (isValidActivePackIndex(previous)) {
        for (const hash of previous.packHashes) keep.add(hash);
      }
    } else {
      try { await idbDeleteKeys(db, META_STORE_NAME, [PREVIOUS_INDEX_KEY]); } catch { /* 忽略单标签页清理旧快照失败 */ }
    }
    const allHashes = await idbKeys(db, PACK_STORE_NAME);
    await idbDeleteKeys(db, PACK_STORE_NAME, allHashes.filter(hash => !keep.has(hash)));
  } catch (error) {
    env.recordDiagnostic?.('web-pack-gc-failed', { reason: formatError(error) });
  }
}

async function tryOfflineFallback(env: WebPackCacheEnv, swWorker: SwWorkerLike | undefined): Promise<WebPackSyncResult | undefined> {
  if (!env.indexedDB || !env.assetVersion || !env.contentVersion) return undefined;
  let db: IDBDatabase | undefined;
  try {
    db = await openPackDb(env.indexedDB);
    const existing = await idbGet<unknown>(db, META_STORE_NAME, ACTIVE_INDEX_KEY);
    if (!isValidActivePackIndex(existing)) return undefined;
    if (existing.assetVersion !== env.assetVersion || existing.contentVersion !== env.contentVersion) return undefined;
    const stored = new Set(await idbKeys(db, PACK_STORE_NAME));
    if (!existing.packHashes.length || !existing.packHashes.every(hash => stored.has(hash))) return undefined;
    const allRecords = await idbAll<StoredWebPackRecord>(db, PACK_STORE_NAME);
    const totalBytes = allRecords
      .filter(record => existing.packHashes.includes(record.hash))
      .reduce((sum, record) => sum + (record.bytes || record.blob?.size || 0), 0);
    await reloadSwIndex(env, swWorker);
    return { status: 'up-to-date', buildId: existing.buildId, downloadedPacks: 0, downloadedBytes: 0, totalPacks: existing.packHashes.length, totalBytes };
  } catch {
    return undefined;
  } finally {
    closeDb(db);
  }
}

async function syncDeferredWorldPacks(
  env: WebPackCacheEnv,
  manifest: WebPackManifest,
  swWorker: SwWorkerLike | undefined,
  signal?: AbortSignal,
): Promise<void> {
  if (!env.indexedDB) return;
  let db: IDBDatabase | undefined;
  try {
    db = await openPackDb(env.indexedDB);
    const stored = new Set(await idbKeys(db, PACK_STORE_NAME));
    const existingRaw = await idbGet<unknown>(db, META_STORE_NAME, ACTIVE_INDEX_KEY);
    const existingActive = isValidActivePackIndex(existingRaw) ? existingRaw : undefined;
    const { entriesByPack, missing } = await collectStoredPackEntries(db, manifest.packs, stored, existingActive);
    if (!missing.length) return;
    const batch = await downloadMissingPacks(db, env, missing, undefined, signal);
    if (batch.quotaDegraded) return;
    for (const [hash, list] of batch.entriesByPack) entriesByPack.set(hash, list);
    const committed = await commitActiveIndex(db, manifest, manifest.packs, entriesByPack, existingActive);
    const { clientCount } = await reloadSwIndex(env, swWorker);
    await runPackGc(env, db, committed.packHashes, [], clientCount);
  } catch (error) {
    env.recordDiagnostic?.('web-pack-background-failed', { reason: formatError(error) });
  } finally {
    closeDb(db);
  }
}

function degradedResult(reason: WebPackDegradeReason, totalPacks = 0, totalBytes = 0): WebPackSyncResult {
  return { status: 'degraded', reason, downloadedPacks: 0, downloadedBytes: 0, totalPacks, totalBytes };
}

export async function syncWebAssetPacks(options: WebPackSyncOptions = {}): Promise<WebPackSyncResult> {
  const mode: WebPackWaitMode = options.mode ?? 'all';
  const env = resolveEnv(options.env);
  if (!webPackCacheSupported(env)) {
    return { status: 'unsupported', reason: 'unsupported', downloadedPacks: 0, downloadedBytes: 0, totalPacks: 0, totalBytes: 0 };
  }
  options.signal?.throwIfAborted();

  let swWorker: SwWorkerLike;
  try {
    swWorker = await ensureServiceWorker(env, options.signal);
  } catch (error) {
    if (isAbortError(error)) throw error;
    env.recordDiagnostic?.('web-pack-degraded', { reason: 'sw-timeout', error: formatError(error) });
    return degradedResult('sw-timeout');
  }

  let manifest: WebPackManifest;
  try {
    const response = await fetchWithTimeout(env, '/_packs/manifest.json', { cache: 'no-store' }, env.fetchTimeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS, options.signal, '资源包清单请求');
    if (!response.ok) throw new Error(`资源包清单请求失败（HTTP ${response.status}）`);
    manifest = parseWebPackManifest(await response.json());
  } catch (error) {
    if (isAbortError(error)) throw error;
    const offline = await tryOfflineFallback(env, swWorker);
    if (offline) return offline;
    throw error;
  }

  if (!env.assetVersion || !env.contentVersion
    || manifest.assetVersion !== env.assetVersion || manifest.contentVersion !== env.contentVersion) {
    env.recordDiagnostic?.('web-pack-version-mismatch', {
      pageAssetVersion: env.assetVersion, pageContentVersion: env.contentVersion,
      manifestAssetVersion: manifest.assetVersion, manifestContentVersion: manifest.contentVersion,
    });
    return degradedResult('version-mismatch');
  }

  const requiredPacks = mode === 'core' ? manifest.packs.filter(pack => pack.tier === 'core') : manifest.packs;
  const deferredPacks = mode === 'core' ? manifest.packs.filter(pack => pack.tier === 'world') : [];
  const totalRequiredBytes = requiredPacks.reduce((sum, pack) => sum + pack.bytes, 0);

  const degradeIdb = (error: unknown): WebPackSyncResult => {
    const reason: WebPackDegradeReason = isQuotaError(error) ? 'quota' : 'idb-error';
    env.recordDiagnostic?.('web-pack-degraded', { reason, error: formatError(error) });
    return degradedResult(reason, requiredPacks.length, totalRequiredBytes);
  };

  let db: IDBDatabase | undefined;
  try {
    db = await openPackDb(env.indexedDB!);
  } catch (error) {
    return degradeIdb(error);
  }

  try {
    let stored: Set<string>;
    let existingActive: ActivePackIndex | undefined;
    let entriesByPack: Map<string, [string, ActivePackFileLocation][]>;
    let missing: WebPackDescriptor[];
    try {
      stored = new Set(await idbKeys(db, PACK_STORE_NAME));
      const existingRaw = await idbGet<unknown>(db, META_STORE_NAME, ACTIVE_INDEX_KEY);
      existingActive = isValidActivePackIndex(existingRaw) ? existingRaw : undefined;
      const warmMatch = existingActive
        && existingActive.buildId === manifest.buildId
        && existingActive.assetVersion === manifest.assetVersion
        && existingActive.contentVersion === manifest.contentVersion
        && requiredPacks.every(pack => stored.has(pack.hash) && existingActive!.packHashes.includes(pack.hash));
      if (warmMatch && existingActive) {
        const { clientCount } = await reloadSwIndex(env, swWorker);
        await runPackGc(env, db, existingActive.packHashes, deferredPacks.filter(p => stored.has(p.hash)).map(p => p.hash), clientCount);
        const needsBg = deferredPacks.some(pack => !stored.has(pack.hash) || !existingActive!.packHashes.includes(pack.hash));
        return {
          status: 'up-to-date', buildId: manifest.buildId, downloadedPacks: 0, downloadedBytes: 0,
          totalPacks: requiredPacks.length, totalBytes: totalRequiredBytes,
          ...(needsBg ? { background: syncDeferredWorldPacks(env, manifest, swWorker, options.signal) } : {}),
        };
      }
      const collected = await collectStoredPackEntries(db, requiredPacks, stored, existingActive);
      entriesByPack = collected.entriesByPack;
      missing = collected.missing;
      const cachedDeferred = await collectStoredPackEntries(db, deferredPacks.filter(p => stored.has(p.hash)), stored, existingActive);
      for (const [hash, entries] of cachedDeferred.entriesByPack) entriesByPack.set(hash, entries);
    } catch (error) {
      if (isAbortError(error)) throw error;
      return degradeIdb(error);
    }

    let downloadedPacks = 0;
    let downloadedBytes = 0;
    if (missing.length > 0) {
      try { await env.storage?.persist?.(); } catch { /* 持久化存储申请被拒绝时继续尝试缓存 */ }
      const missingBytes = missing.reduce((sum, pack) => sum + pack.bytes, 0);
      try {
        const estimate = await env.storage?.estimate?.();
        if (typeof estimate?.quota === 'number' && typeof estimate?.usage === 'number'
          && estimate.quota - estimate.usage < missingBytes * QUOTA_HEADROOM_FACTOR) {
          env.recordDiagnostic?.('web-pack-degraded', { reason: 'quota', available: estimate.quota - estimate.usage, required: missingBytes });
          return degradedResult('quota', requiredPacks.length, totalRequiredBytes);
        }
      } catch { /* 配额估算不可用时继续尝试写入 */ }
      const batch = await downloadMissingPacks(db, env, missing, options.onProgress, options.signal);
      if (batch.quotaDegraded) {
        env.recordDiagnostic?.('web-pack-degraded', { reason: 'quota', required: missingBytes });
        return degradedResult('quota', requiredPacks.length, totalRequiredBytes);
      }
      downloadedPacks = batch.downloadedPacks;
      downloadedBytes = batch.downloadedBytes;
      for (const [hash, entries] of batch.entriesByPack) entriesByPack.set(hash, entries);
    }

    if (downloadedPacks > 0) {
      options.onProgress?.({ phase: 'committing', loadedBytes: downloadedBytes, totalBytes: downloadedBytes, completedPacks: downloadedPacks, totalPacks: missing.length, ratio: 1 });
    }

    let committed: ActivePackIndex;
    try {
      committed = await commitActiveIndex(db, manifest, manifest.packs.filter(p => entriesByPack.has(p.hash)), entriesByPack, existingActive);
    } catch (error) {
      if (isAbortError(error)) throw error;
      return degradeIdb(error);
    }
    await warmShellCache(env, manifest.shell, options.signal);
    const { clientCount } = await reloadSwIndex(env, swWorker);
    await runPackGc(env, db, committed.packHashes, [], clientCount);

    const needsBg = deferredPacks.some(pack => !entriesByPack.has(pack.hash));
    return {
      status: downloadedPacks > 0 ? 'synced' : 'up-to-date',
      buildId: manifest.buildId, downloadedPacks, downloadedBytes,
      totalPacks: requiredPacks.length, totalBytes: totalRequiredBytes,
      ...(needsBg ? { background: syncDeferredWorldPacks(env, manifest, swWorker, options.signal) } : {}),
    };
  } finally {
    closeDb(db);
  }
}

export async function readWebPackCacheStatus(overrides?: Partial<WebPackCacheEnv>): Promise<WebPackCacheStatus> {
  const env = resolveEnv(overrides);
  if (!webPackCacheSupported(env)) return { supported: false, packCount: 0, totalBytes: 0, buildId: null };
  let db: IDBDatabase | undefined;
  try {
    db = await openPackDb(env.indexedDB!);
    const [records, activeRaw] = await Promise.all([
      idbAll<StoredWebPackRecord>(db, PACK_STORE_NAME),
      idbGet<unknown>(db, META_STORE_NAME, ACTIVE_INDEX_KEY),
    ]);
    const totalBytes = records.reduce((sum, record) => sum + (record.bytes || record.blob?.size || 0), 0);
    return { supported: true, packCount: records.length, totalBytes, buildId: isValidActivePackIndex(activeRaw) ? activeRaw.buildId : null };
  } catch {
    return { supported: true, packCount: 0, totalBytes: 0, buildId: null };
  } finally {
    closeDb(db);
  }
}

export async function clearWebPackCache(overrides?: Partial<WebPackCacheEnv>): Promise<void> {
  const env = resolveEnv(overrides);
  const worker = env.serviceWorker?.controller ?? undefined;
  if (worker) {
    try { await env.sendSwMessage!(worker, { type: 'clear-cache' }, env.swMessageTimeoutMs ?? DEFAULT_SW_MESSAGE_TIMEOUT_MS); }
    catch { /* SW 清理通知失败时仍继续清理主线程可见存储 */ }
  }
  if (env.indexedDB) {
    let db: IDBDatabase | undefined;
    try {
      db = await openPackDb(env.indexedDB);
      const tx = db.transaction([PACK_STORE_NAME, META_STORE_NAME], 'readwrite');
      tx.objectStore(PACK_STORE_NAME).clear();
      tx.objectStore(META_STORE_NAME).clear();
      await txDone(tx);
    } finally {
      closeDb(db);
    }
  }
  if (env.caches) {
    try {
      const keys = await env.caches.keys();
      await Promise.all(keys.filter(key => key.startsWith(SHELL_CACHE_PREFIX)).map(key => env.caches!.delete(key)));
    } catch {
      /* 忽略受限环境下的 Cache API 删除异常 */
    }
  }
}
