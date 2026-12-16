/**
 * Web 离线资源包 Service Worker。
 *
 * 构建期经 Vite 编译为独立的 `dist/sw.js`（IIFE），同时导出纯处理工厂
 * `createWebPackSwHandlers` 供 Node 单测直接覆盖所有拦截与兜底分支。
 */

import { CACHE_HEADER_NAME } from './game-config.ts';
import {
  ACTIVE_INDEX_KEY,
  INPK_PREFIX_BYTES,
  META_STORE_NAME,
  PACK_DB_NAME,
  PACK_DB_VERSION,
  PACK_STORE_NAME,
  PREVIOUS_INDEX_KEY,
  SHELL_CACHE_NAME,
  SHELL_CACHE_PREFIX,
  isValidActivePackIndex,
  mimeFromCode,
  type ActivePackIndex,
  type StoredWebPackRecord,
} from './web-pack-format.ts';

const PACK_HANDLE_LRU_LIMIT = 4;

export interface SwCacheLike {
  match(request: Request | string): Promise<Response | undefined>;
  put(request: Request | string, response: Response): Promise<void>;
  delete?(request: Request | string): Promise<boolean>;
  keys?(): Promise<readonly Request[]>;
}

export interface SwCacheStorageLike {
  open(cacheName: string): Promise<SwCacheLike>;
  keys(): Promise<string[]>;
  delete(cacheName: string): Promise<boolean>;
}

export interface SwMessagePortLike {
  postMessage(message: unknown): void;
}

export interface SwExtendableEventLike {
  waitUntil(promise: Promise<unknown>): void;
}

export interface SwFetchEventLike {
  readonly request: Request;
  respondWith(response: Promise<Response> | Response): void;
}

export interface SwMessageEventLike {
  readonly data: unknown;
  readonly ports?: readonly SwMessagePortLike[];
  waitUntil?(promise: Promise<unknown>): void;
}

export interface SwClientsLike {
  claim(): Promise<void>;
  matchAll(options?: { type?: string; includeUncontrolled?: boolean }): Promise<readonly unknown[]>;
}

export interface SwGlobalScopeLike {
  readonly location: { readonly origin: string };
  readonly navigator?: { readonly onLine?: boolean };
  readonly caches?: SwCacheStorageLike;
  readonly indexedDB?: IDBFactory;
  readonly clients: SwClientsLike;
  readonly registration?: object;
  skipWaiting(): Promise<void>;
  fetch(input: Request | string): Promise<Response>;
  addEventListener(type: 'install' | 'activate', listener: (event: SwExtendableEventLike) => void): void;
  addEventListener(type: 'fetch', listener: (event: SwFetchEventLike) => void): void;
  addEventListener(type: 'message', listener: (event: SwMessageEventLike) => void): void;
}

export interface SwRuntimeEnv {
  readonly origin: string;
  readonly isOnline: () => boolean;
  readonly fetch: (request: Request) => Promise<Response>;
  readonly caches?: SwCacheStorageLike;
  readonly indexedDB?: IDBFactory;
  readonly skipWaiting: () => Promise<void>;
  readonly claimClients: () => Promise<void>;
  readonly clientCount: () => Promise<number>;
  readonly createGunzip?: () => TransformStream<Uint8Array, Uint8Array>;
  readonly onDiagnostic?: (kind: string, details: Record<string, unknown>) => void;
}

export interface WebPackSwHandlers {
  handleInstall(event: SwExtendableEventLike): void;
  handleActivate(event: SwExtendableEventLike): void;
  handleMessage(event: SwMessageEventLike): void;
  handleFetch(event: SwFetchEventLike): boolean;
  resolveFetch(request: Request): Promise<Response> | undefined;
  closeDatabase(): void;
}

function formatError(error: unknown): string {
  if (error instanceof Error) return error.name ? `${error.name}: ${error.message}` : error.message;
  return String(error);
}

function isRecoverableIdbError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const name = 'name' in error && typeof error.name === 'string' ? error.name : '';
  if (name === 'InvalidStateError' || name === 'TransactionInactiveError' || name === 'UnknownError' || name === 'AbortError') {
    return true;
  }
  const message = 'message' in error && typeof error.message === 'string' ? error.message : '';
  return /closing|lost|invalidstate/i.test(message);
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB 请求失败'));
  });
}

function openPackDatabase(factory: IDBFactory, onInvalidate: () => void): Promise<IDBDatabase> {
  return new Promise<IDBDatabase>((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = factory.open(PACK_DB_NAME, PACK_DB_VERSION);
    } catch (error) {
      reject(error);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(PACK_STORE_NAME)) db.createObjectStore(PACK_STORE_NAME, { keyPath: 'hash' });
      if (!db.objectStoreNames.contains(META_STORE_NAME)) db.createObjectStore(META_STORE_NAME, { keyPath: 'key' });
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        onInvalidate();
        try { db.close(); } catch { /* 版本切换关闭旧连接时忽略异常 */ }
      };
      (db as IDBDatabase & { onclose?: (() => void) | null }).onclose = () => { onInvalidate(); };
      resolve(db);
    };
    request.onerror = () => reject(request.error ?? new Error('无法打开资源包数据库'));
    request.onblocked = () => reject(new Error('资源包数据库被阻塞'));
  });
}

function shouldBypassPath(pathname: string): boolean {
  return (
    pathname === '/sw.js'
    || pathname === '/__build' || pathname.startsWith('/__build/')
    || pathname === '/__cloud' || pathname.startsWith('/__cloud/')
    || pathname === '/__diagnostics' || pathname.startsWith('/__diagnostics/')
    || pathname === '/update' || pathname.startsWith('/update/')
    || pathname === '/_packs' || pathname.startsWith('/_packs/')
  );
}

function isNavigationRequest(request: Request, pathname: string): boolean {
  return request.mode === 'navigate' || pathname === '/' || pathname === '/index.html';
}

function isShellAssetPath(pathname: string): boolean {
  return pathname.startsWith('/bundles/') || pathname === '/diagnostics.js' || pathname === '/manifest.webmanifest';
}

function isPackResourcePath(pathname: string): boolean {
  return pathname.startsWith('/assets/') || pathname.startsWith('/content/') || pathname === '/content-manifest.json';
}

function parseSingleByteRange(header: string, totalLength: number): { start: number; end: number } | undefined {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header.trim());
  if (!match || totalLength <= 0) return undefined;
  const [, rawStart, rawEnd] = match;
  if (!rawStart && !rawEnd) return undefined;
  let start: number;
  let end: number;
  if (!rawStart) {
    const suffix = Number.parseInt(rawEnd!, 10);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return undefined;
    start = Math.max(0, totalLength - suffix);
    end = totalLength - 1;
  } else {
    start = Number.parseInt(rawStart, 10);
    end = rawEnd ? Number.parseInt(rawEnd, 10) : totalLength - 1;
  }
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= totalLength) return undefined;
  end = Math.min(end, totalLength - 1);
  return end >= start ? { start, end } : undefined;
}

function decodeRelPath(pathname: string): string {
  const raw = pathname.startsWith('/') ? pathname.slice(1) : pathname;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

interface PackIndexPair {
  active: ActivePackIndex | null;
  previous: ActivePackIndex | null;
}

class SwPackStore {
  private readonly indexedDB?: IDBFactory;
  private dbPromise?: Promise<IDBDatabase>;
  private indices?: PackIndexPair;
  private indexLoadPromise?: Promise<PackIndexPair>;
  private readonly packLru = new Map<string, StoredWebPackRecord>();

  constructor(indexedDB?: IDBFactory) {
    this.indexedDB = indexedDB;
  }

  close(): void {
    const current = this.dbPromise;
    this.dbPromise = undefined;
    if (current) {
      void current.then(
        db => { try { db.close(); } catch { /* 忽略已关闭数据库异常 */ } },
        () => { /* 打开失败的连接无需关闭 */ },
      );
    }
  }

  clearAll(): void {
    this.indices = { active: null, previous: null };
    this.indexLoadPromise = undefined;
    this.packLru.clear();
    this.close();
  }

  evictPack(packHash: string): void {
    this.packLru.delete(packHash);
  }

  private ensureDb(): Promise<IDBDatabase> {
    if (!this.indexedDB) return Promise.reject(new Error('IndexedDB 不可用'));
    if (!this.dbPromise) {
      const opening = openPackDatabase(this.indexedDB, () => {
        if (this.dbPromise === opening) this.dbPromise = undefined;
      });
      this.dbPromise = opening.catch(error => {
        if (this.dbPromise === opening) this.dbPromise = undefined;
        throw error;
      });
    }
    return this.dbPromise;
  }

  private async readRecord<T>(storeName: string, key: string): Promise<T | undefined> {
    const attempt = async (): Promise<T | undefined> => {
      const db = await this.ensureDb();
      const tx = db.transaction(storeName, 'readonly');
      return requestToPromise<T | undefined>(tx.objectStore(storeName).get(key));
    };
    try {
      return await attempt();
    } catch (error) {
      if (!isRecoverableIdbError(error)) throw error;
      this.close();
      return attempt();
    }
  }

  loadIndices(forceReload = false): Promise<PackIndexPair> {
    if (forceReload) {
      this.indices = undefined;
      this.indexLoadPromise = undefined;
      this.packLru.clear();
    }
    if (this.indices !== undefined) return Promise.resolve(this.indices);
    if (!this.indexLoadPromise) {
      const loading = Promise.all([
        this.readRecord<unknown>(META_STORE_NAME, ACTIVE_INDEX_KEY),
        this.readRecord<unknown>(META_STORE_NAME, PREVIOUS_INDEX_KEY),
      ])
        .then(([activeRaw, previousRaw]) => {
          const pair: PackIndexPair = {
            active: isValidActivePackIndex(activeRaw) ? activeRaw : null,
            previous: isValidActivePackIndex(previousRaw) ? previousRaw : null,
          };
          this.indices = pair;
          return pair;
        })
        .finally(() => {
          if (this.indexLoadPromise === loading) this.indexLoadPromise = undefined;
        });
      this.indexLoadPromise = loading;
    }
    return this.indexLoadPromise;
  }

  async readPackRecord(packHash: string): Promise<StoredWebPackRecord | undefined> {
    const cached = this.packLru.get(packHash);
    if (cached) {
      this.packLru.delete(packHash);
      this.packLru.set(packHash, cached);
      return cached;
    }
    const record = await this.readRecord<StoredWebPackRecord>(PACK_STORE_NAME, packHash);
    if (!record || !record.blob || typeof record.headerLen !== 'number') return undefined;
    this.packLru.set(packHash, record);
    if (this.packLru.size > PACK_HANDLE_LRU_LIMIT) {
      const oldest = this.packLru.keys().next().value;
      if (oldest !== undefined) this.packLru.delete(oldest);
    }
    return record;
  }
}

async function cleanShellCaches(caches: SwCacheStorageLike | undefined, deleteCurrent: boolean): Promise<void> {
  if (!caches) return;
  try {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter(key => key.startsWith(SHELL_CACHE_PREFIX) && (deleteCurrent || key !== SHELL_CACHE_NAME))
        .map(key => caches.delete(key)),
    );
  } catch {
    /* Cache API 清理失败不影响正常激活或清理流程 */
  }
}

async function handleNavigationRequest(env: SwRuntimeEnv, request: Request): Promise<Response> {
  try {
    const response = await env.fetch(request);
    if (response.ok && env.caches) {
      try {
        const cache = await env.caches.open(SHELL_CACHE_NAME);
        await cache.put('/index.html', response.clone());
      } catch {
        /* 离线壳缓存写入失败不影响本次网络响应 */
      }
    }
    return response;
  } catch (networkError) {
    if (env.caches) {
      try {
        const cache = await env.caches.open(SHELL_CACHE_NAME);
        const cached = (await cache.match('/index.html')) ?? (await cache.match('/'));
        if (cached) return cached;
      } catch {
        /* 离线读取壳缓存失败后交由网络错误冒泡 */
      }
    }
    throw networkError;
  }
}

async function handleShellAssetRequest(env: SwRuntimeEnv, request: Request, pathname: string): Promise<Response> {
  if (env.caches) {
    try {
      const cache = await env.caches.open(SHELL_CACHE_NAME);
      const cached = await cache.match(pathname);
      if (cached) return cached;
    } catch {
      /* 壳缓存读取失败时回退网络 */
    }
  }
  const response = await env.fetch(request);
  if (response.ok && env.caches) {
    try {
      const cache = await env.caches.open(SHELL_CACHE_NAME);
      await cache.put(pathname, response.clone());
    } catch {
      /* 壳缓存写入失败不影响返回 */
    }
  }
  return response;
}

function findMatchingEntry(
  indices: PackIndexPair,
  relPath: string,
  requestedVersion: string | null,
  online: boolean,
): ActivePackIndex['files'][string] | undefined {
  const isAsset = relPath.startsWith('assets/');
  const matches = (index: ActivePackIndex | null, allowUnversionedOffline: boolean): boolean => {
    if (!index) return false;
    const expected = isAsset ? index.assetVersion : index.contentVersion;
    if (requestedVersion !== null) return requestedVersion === expected;
    return allowUnversionedOffline && !online;
  };
  if (matches(indices.active, true)) {
    const hit = indices.active?.files[relPath];
    if (hit) return hit;
  }
  if (requestedVersion !== null && matches(indices.previous, false)) {
    return indices.previous?.files[relPath];
  }
  return undefined;
}

async function handlePackResourceRequest(
  env: SwRuntimeEnv,
  store: SwPackStore,
  request: Request,
  url: URL,
): Promise<Response> {
  const relPath = decodeRelPath(url.pathname);
  let activePackHash: string | undefined;
  try {
    const indices = await store.loadIndices();
    if (!indices.active && !indices.previous) return env.fetch(request);

    const requestedVersion = url.searchParams.get('v');
    const entry = findMatchingEntry(indices, relPath, requestedVersion, env.isOnline());
    if (!entry) return env.fetch(request);

    const [packHash, offset, length, mimeCode, gzip] = entry;
    activePackHash = packHash;
    const record = await store.readPackRecord(packHash);
    if (!record) return env.fetch(request);

    const payloadStart = INPK_PREFIX_BYTES + record.headerLen;
    if (offset < 0 || length < 0 || payloadStart + offset + length > record.blob.size) {
      throw new Error(`资源包偏移越界：${relPath}`);
    }

    const mime = mimeFromCode(mimeCode);
    if (gzip === 0) {
      const rangeHeader = request.headers.get('range');
      if (rangeHeader) {
        const parsedRange = parseSingleByteRange(rangeHeader, length);
        if (parsedRange) {
          const part = record.blob.slice(
            payloadStart + offset + parsedRange.start,
            payloadStart + offset + parsedRange.end + 1,
            mime,
          );
          return new Response(part, {
            status: 206,
            headers: {
              'Content-Type': mime,
              'Content-Length': String(parsedRange.end - parsedRange.start + 1),
              'Content-Range': `bytes ${parsedRange.start}-${parsedRange.end}/${length}`,
              'Accept-Ranges': 'bytes',
              [CACHE_HEADER_NAME]: 'pack',
            },
          });
        }
      }
      const slice = record.blob.slice(payloadStart + offset, payloadStart + offset + length, mime);
      return new Response(slice, {
        status: 200,
        headers: {
          'Content-Type': mime,
          'Content-Length': String(length),
          'Accept-Ranges': 'bytes',
          [CACHE_HEADER_NAME]: 'pack',
        },
      });
    }

    const slice = record.blob.slice(payloadStart + offset, payloadStart + offset + length, mime);
    const gunzip = env.createGunzip ? env.createGunzip() : new DecompressionStream('gzip');
    const decompressed = await new Response(slice.stream().pipeThrough(gunzip)).arrayBuffer();
    return new Response(decompressed, {
      status: 200,
      headers: {
        'Content-Type': mime,
        'Content-Length': String(decompressed.byteLength),
        [CACHE_HEADER_NAME]: 'pack',
      },
    });
  } catch (error) {
    if (activePackHash) store.evictPack(activePackHash);
    env.onDiagnostic?.('sw-pack-fallback', { path: relPath, reason: formatError(error) });
    return env.fetch(request);
  }
}

export function createWebPackSwHandlers(env: SwRuntimeEnv): WebPackSwHandlers {
  const store = new SwPackStore(env.indexedDB);

  const resolveFetch = (request: Request): Promise<Response> | undefined => {
    if (request.method !== 'GET') return undefined;
    let url: URL;
    try {
      url = new URL(request.url);
    } catch {
      return undefined;
    }
    if (url.origin !== env.origin || shouldBypassPath(url.pathname)) return undefined;
    if (isNavigationRequest(request, url.pathname)) return handleNavigationRequest(env, request);
    if (isShellAssetPath(url.pathname)) return handleShellAssetRequest(env, request, url.pathname);
    if (isPackResourcePath(url.pathname)) return handlePackResourceRequest(env, store, request, url);
    return undefined;
  };

  const processMessage = async (event: SwMessageEventLike): Promise<void> => {
    const port = event.ports?.[0];
    const message = event.data as { type?: unknown } | null | undefined;
    if (!message || typeof message !== 'object') return;
    if (message.type === 'reload-index') {
      try {
        const { active } = await store.loadIndices(true);
        const clientCount = await env.clientCount().catch(() => 1);
        port?.postMessage({ ok: true, buildId: active?.buildId ?? null, clientCount });
      } catch (error) {
        port?.postMessage({ ok: false, error: formatError(error) });
      }
      return;
    }
    if (message.type === 'clear-cache') {
      store.clearAll();
      await cleanShellCaches(env.caches, true);
      port?.postMessage({ ok: true });
    }
  };

  return {
    handleInstall(event) { event.waitUntil(env.skipWaiting()); },
    handleActivate(event) { event.waitUntil(cleanShellCaches(env.caches, false).then(() => env.claimClients())); },
    handleMessage(event) {
      const work = processMessage(event);
      event.waitUntil?.(work);
    },
    handleFetch(event) {
      const response = resolveFetch(event.request);
      if (!response) return false;
      event.respondWith(response);
      return true;
    },
    resolveFetch,
    closeDatabase: () => store.close(),
  };
}

export function installWebPackServiceWorker(scope: SwGlobalScopeLike): WebPackSwHandlers {
  const handlers = createWebPackSwHandlers({
    origin: scope.location.origin,
    isOnline: () => scope.navigator?.onLine !== false,
    fetch: request => scope.fetch(request),
    caches: scope.caches,
    indexedDB: scope.indexedDB,
    skipWaiting: () => scope.skipWaiting(),
    claimClients: () => scope.clients.claim(),
    clientCount: () => scope.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => list.length),
  });
  scope.addEventListener('install', event => handlers.handleInstall(event));
  scope.addEventListener('activate', event => handlers.handleActivate(event));
  scope.addEventListener('message', event => handlers.handleMessage(event));
  scope.addEventListener('fetch', event => { handlers.handleFetch(event); });
  return handlers;
}

function isServiceWorkerGlobal(value: unknown): value is SwGlobalScopeLike {
  if (!value || typeof value !== 'object') return false;
  const scope = value as Partial<SwGlobalScopeLike>;
  return (
    typeof scope.skipWaiting === 'function'
    && typeof scope.addEventListener === 'function'
    && typeof scope.clients?.claim === 'function'
    && typeof scope.registration === 'object'
  );
}

const currentGlobal: unknown = globalThis;
if (isServiceWorkerGlobal(currentGlobal)) {
  installWebPackServiceWorker(currentGlobal);
}
