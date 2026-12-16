import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import {
  ACTIVE_INDEX_KEY,
  META_STORE_NAME,
  PACK_STORE_NAME,
  PREVIOUS_INDEX_KEY,
  SHELL_CACHE_NAME,
  encodeInpk,
  type ActivePackIndex,
  type StoredWebPackRecord,
  type WebPackDescriptor,
  type WebPackManifest,
} from '../src/application/web-pack-format.ts';
import { ANDROID_CONTENT_HOST } from '../src/application/game-config.ts';
import {
  clearWebPackCache,
  formatPackBytes,
  readWebPackCacheStatus,
  syncWebAssetPacks,
  webPackCacheSupported,
  type CacheBucketLike,
  type CacheStorageLike,
  type SwContainerLike,
  type SwWorkerLike,
  type WebPackCacheEnv,
  type WebPackSyncProgress,
} from '../src/application/web-asset-cache.ts';

const ASSET_VER = 'aaaa1111bbbb2222';
const CONTENT_VER = 'cccc3333dddd4444';

function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function makePack(
  id: string,
  tier: 'core' | 'world',
  files: { path: string; body: string | Uint8Array; gzip: 0 | 1 }[],
): { descriptor: WebPackDescriptor; bytes: Uint8Array<ArrayBuffer> } {
  const bytes = encodeInpk(files.map(file => {
    const raw = typeof file.body === 'string' ? new TextEncoder().encode(file.body) : file.body;
    const payload = file.gzip === 1 ? new Uint8Array(gzipSync(raw)) : raw;
    return { path: file.path, bytes: payload, gzip: file.gzip };
  }));
  const sha256 = sha256Hex(bytes);
  const hash = sha256.slice(0, 16);
  return {
    bytes,
    descriptor: {
      id,
      tier,
      file: `_packs/${id}-${hash}.inpk`,
      hash,
      sha256,
      bytes: bytes.byteLength,
      fileCount: files.length,
    },
  };
}

interface FakeIdbHarness {
  factory: IDBFactory;
  packs: Map<string, StoredWebPackRecord>;
  meta: Map<string, unknown>;
  failPutError?: Error;
  failMetaPutError?: Error;
  failDeleteError?: Error;
  failOpenError?: Error;
}

function createMemoryIdb(): FakeIdbHarness {
  const packs = new Map<string, StoredWebPackRecord>();
  const meta = new Map<string, unknown>();
  const harness: FakeIdbHarness = { factory: undefined as unknown as IDBFactory, packs, meta };

  const storeMap = (name: string): Map<string, unknown> => {
    if (name === PACK_STORE_NAME) return packs as unknown as Map<string, unknown>;
    if (name === META_STORE_NAME) return meta;
    throw new Error(`unknown store: ${name}`);
  };

  const makeReq = <T>(work: () => T): IDBRequest<T> => {
    const req: {
      result?: T;
      error?: Error | null;
      onsuccess: ((ev: Event) => void) | null;
      onerror: ((ev: Event) => void) | null;
    } = { onsuccess: null, onerror: null };
    queueMicrotask(() => {
      try {
        req.result = work();
        req.onsuccess?.({} as Event);
      } catch (error) {
        req.error = error as Error;
        req.onerror?.({} as Event);
      }
    });
    return req as unknown as IDBRequest<T>;
  };

  harness.factory = {
    open() {
      const openReq: {
        result?: IDBDatabase;
        error?: Error | null;
        onupgradeneeded: ((ev: Event) => void) | null;
        onsuccess: ((ev: Event) => void) | null;
        onerror: ((ev: Event) => void) | null;
        onblocked: ((ev: Event) => void) | null;
      } = { onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null };

      const db = {
        objectStoreNames: { contains: () => true },
        onversionchange: null,
        close() { /* noop */ },
        transaction(storeNames: string | string[]) {
          void storeNames;
          const tx: {
            error?: Error | null;
            oncomplete: ((ev: Event) => void) | null;
            onerror: ((ev: Event) => void) | null;
            onabort: ((ev: Event) => void) | null;
            objectStore: (name: string) => unknown;
          } = {
            oncomplete: null,
            onerror: null,
            onabort: null,
            objectStore(name: string) {
              const target = storeMap(name);
              const keyField = name === PACK_STORE_NAME ? 'hash' : 'key';
              return {
                get: (key: string) => makeReq(() => target.get(key)),
                getAllKeys: () => makeReq(() => [...target.keys()]),
                getAll: () => makeReq(() => [...target.values()]),
                put: (value: Record<string, unknown>) => {
                  const putErr = name === PACK_STORE_NAME
                    ? harness.failPutError
                    : (name === META_STORE_NAME ? harness.failMetaPutError : undefined);
                  if (putErr) {
                    tx.error = putErr;
                    queueMicrotask(() => {
                      tx.onerror?.({} as Event);
                    });
                    return makeReq(() => { throw putErr; });
                  }
                  target.set(String(value[keyField]), value);
                  return makeReq(() => value[keyField]);
                },
                delete: (key: string) => {
                  if (name === PACK_STORE_NAME && harness.failDeleteError) {
                    const err = harness.failDeleteError;
                    tx.error = err;
                    queueMicrotask(() => {
                      tx.onerror?.({} as Event);
                    });
                    return makeReq(() => { throw err; });
                  }
                  target.delete(key);
                  return makeReq(() => undefined);
                },
                clear: () => {
                  target.clear();
                  return makeReq(() => undefined);
                },
              };
            },
          };
          queueMicrotask(() => {
            if (!tx.error) tx.oncomplete?.({} as Event);
          });
          return tx as unknown as IDBTransaction;
        },
      } as unknown as IDBDatabase;

      queueMicrotask(() => {
        if (harness.failOpenError) {
          openReq.error = harness.failOpenError;
          openReq.onerror?.({} as Event);
          return;
        }
        openReq.result = db;
        openReq.onsuccess?.({} as Event);
      });
      return openReq as unknown as IDBOpenDBRequest;
    },
  } as unknown as IDBFactory;

  return harness;
}

function createMemoryCaches(): { caches: CacheStorageLike; buckets: Map<string, Map<string, Response>> } {
  const buckets = new Map<string, Map<string, Response>>();
  const open = async (name: string): Promise<CacheBucketLike> => {
    let bucket = buckets.get(name);
    if (!bucket) {
      bucket = new Map<string, Response>();
      buckets.set(name, bucket);
    }
    const target = bucket;
    return {
      async match(req: Request | string) {
        const key = typeof req === 'string' ? req : new URL(req.url).pathname;
        return target.get(key)?.clone();
      },
      async put(req: Request | string, resp: Response) {
        const key = typeof req === 'string' ? req : new URL(req.url).pathname;
        target.set(key, resp.clone());
      },
      async delete(req: Request | string) {
        const key = typeof req === 'string' ? req : new URL(req.url).pathname;
        return target.delete(key);
      },
      async keys() {
        return [...target.keys()].map(key => new Request(`https://game.example${key}`));
      },
    };
  };
  return {
    buckets,
    caches: {
      open,
      async keys() { return [...buckets.keys()]; },
      async delete(name: string) { return buckets.delete(name); },
    },
  };
}

function createFakeSw(options: { clientCount?: number; failRegister?: boolean } = {}): {
  container: SwContainerLike;
  messages: unknown[];
} {
  const messages: unknown[] = [];
  const worker: SwWorkerLike = {
    state: 'activated',
    postMessage(msg) { messages.push(msg); },
  };
  const container: SwContainerLike = {
    controller: options.failRegister ? null : worker,
    async register() {
      if (options.failRegister) throw new Error('SW blocked');
      return { active: worker };
    },
  };
  return { container, messages };
}

function chunkedStreamResponse(bytes: Uint8Array<ArrayBuffer>, chunkSize = 32): Response {
  let offset = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset >= bytes.byteLength) {
        controller.close();
        return;
      }
      const next = bytes.subarray(offset, Math.min(bytes.byteLength, offset + chunkSize));
      offset += next.byteLength;
      controller.enqueue(next);
    },
  });
  return new Response(stream, { status: 200, headers: { 'Content-Type': 'application/octet-stream' } });
}

/** 给同步流程加一道硬上限：真正挂住时以「未结束」失败，而不是一直 pending。 */
async function settleWithin<T>(work: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const guard = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`同步在 ${timeoutMs}ms 内未结束`)), timeoutMs);
    (timer as { unref?: () => void }).unref?.();
  });
  try {
    return await Promise.race([work, guard]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

function baseEnv(
  idb: FakeIdbHarness,
  sw: { container: SwContainerLike; messages: unknown[] },
  caches: CacheStorageLike,
  fetchImpl: (url: string, init?: RequestInit) => Promise<Response>,
  extra: Partial<WebPackCacheEnv> = {},
): Partial<WebPackCacheEnv> {
  let clientCount = 1;
  return {
    buildMode: 'build',
    assetVersion: ASSET_VER,
    contentVersion: CONTENT_VER,
    hasNativeBridge: false,
    gameEngine: '',
    hostname: 'game.example',
    search: '',
    serviceWorker: sw.container,
    indexedDB: idb.factory,
    hasDecompressionStream: true,
    sha256: async bytes => sha256Hex(bytes),
    fetch: fetchImpl,
    caches,
    storage: {
      persist: async () => true,
      estimate: async () => ({ quota: 500 * 1024 * 1024, usage: 1024 }),
    },
    sendSwMessage: async (_worker, payload) => {
      sw.messages.push(payload);
      return { ok: true, clientCount };
    },
    sleep: async () => {},
    retryDelaysMs: [0, 0],
    progressThrottleMs: 0,
    ...extra,
  };
}

test('webPackCacheSupported gates strictly on Web prod build, non-Android, APIs, and ?no-cache', () => {
  const idb = createMemoryIdb();
  const sw = createFakeSw();
  const { caches } = createMemoryCaches();
  const valid = baseEnv(idb, sw, caches, async () => new Response('ok'));

  assert.equal(webPackCacheSupported(valid), true);
  assert.equal(webPackCacheSupported({ ...valid, buildMode: 'dev' }), false);
  assert.equal(webPackCacheSupported({ ...valid, hasNativeBridge: true }), false);
  assert.equal(webPackCacheSupported({ ...valid, gameEngine: 'cefrium' }), false);
  assert.equal(webPackCacheSupported({ ...valid, hostname: ANDROID_CONTENT_HOST }), false);
  assert.equal(webPackCacheSupported({ ...valid, hostname: 'appassets.androidplatform.net' }), false);
  assert.equal(webPackCacheSupported({ ...valid, search: '?no-cache=1' }), false);
  assert.equal(webPackCacheSupported({ ...valid, serviceWorker: undefined }), false);
  assert.equal(webPackCacheSupported({ ...valid, indexedDB: undefined }), false);
  assert.equal(webPackCacheSupported({ ...valid, hasDecompressionStream: false }), false);
  assert.equal(webPackCacheSupported({ ...valid, sha256: undefined }), false);

  assert.equal(formatPackBytes(0), '0 MB');
  assert.equal(formatPackBytes(53.7 * 1024 * 1024), '53.7 MB');
  assert.equal(formatPackBytes(4096), '4 KB');
});

test('syncWebAssetPacks handles cold sync, warm 0-byte skip, incremental 1-pack update, and GC', async () => {
  const idb = createMemoryIdb();
  const sw = createFakeSw();
  const { caches, buckets } = createMemoryCaches();

  const coreV1 = makePack('core-content', 'core', [
    { path: 'content/battle.json', body: '{"v":1}', gzip: 1 },
  ]);
  const mapV1 = makePack('maps-art-0', 'world', [
    { path: 'assets/maps/town/ground.webp', body: new Uint8Array([1, 2, 3, 4, 5, 6]), gzip: 0 },
  ]);
  const manifestV1: WebPackManifest = {
    schema: 1,
    buildId: '1111222233334444',
    assetVersion: ASSET_VER,
    contentVersion: CONTENT_VER,
    shell: ['index.html', 'bundles/app-v1.js'],
    packs: [coreV1.descriptor, mapV1.descriptor],
  };

  let activeManifest = manifestV1;
  const packMap = new Map<string, Uint8Array<ArrayBuffer>>([
    [`/${coreV1.descriptor.file}`, coreV1.bytes],
    [`/${mapV1.descriptor.file}`, mapV1.bytes],
  ]);
  const fetchedUrls: string[] = [];

  const env = baseEnv(idb, sw, caches, async url => {
    fetchedUrls.push(url);
    if (url === '/_packs/manifest.json') return Response.json(activeManifest);
    const bytes = packMap.get(url);
    if (bytes) return chunkedStreamResponse(bytes, 16);
    if (url === '/index.html') return new Response('<html></html>', { status: 200 });
    if (url.startsWith('/bundles/')) return new Response('console.log(1)', { status: 200 });
    return new Response('not found', { status: 404 });
  });

  // 1. Cold sync downloads both packs with progress events
  const progressEvents: WebPackSyncProgress[] = [];
  const cold = await syncWebAssetPacks({ env, onProgress: p => progressEvents.push(p) });
  assert.equal(cold.status, 'synced');
  assert.equal(cold.downloadedPacks, 2);
  assert.equal(cold.downloadedBytes, coreV1.bytes.byteLength + mapV1.bytes.byteLength);
  assert.equal(idb.packs.size, 2);
  assert.ok(progressEvents.some(e => e.phase === 'downloading' && e.ratio === 1));
  assert.equal(buckets.get(SHELL_CACHE_NAME)?.has('/bundles/app-v1.js'), true);

  // 2. Warm repeat visit downloads 0 packs
  fetchedUrls.length = 0;
  const warmProgress: WebPackSyncProgress[] = [];
  const warm = await syncWebAssetPacks({ env, onProgress: p => warmProgress.push(p) });
  assert.equal(warm.status, 'up-to-date');
  assert.equal(warm.downloadedPacks, 0);
  assert.equal(warm.downloadedBytes, 0);
  assert.deepEqual(fetchedUrls, ['/_packs/manifest.json'], '热启动不应重新下载任何 .inpk');
  assert.equal(warmProgress.length, 0, '热启动不应触发下载进度条闪烁');

  // 3. Incremental deploy: only core-content changes; multi-tab (clientCount=2) keeps old core hash
  const coreV2 = makePack('core-content', 'core', [
    { path: 'content/battle.json', body: '{"v":2}', gzip: 1 },
  ]);
  const manifestV2: WebPackManifest = {
    schema: 1,
    buildId: '5555666677778888',
    assetVersion: ASSET_VER,
    contentVersion: 'eeee5555ffff6666',
    shell: ['index.html', 'bundles/app-v2.js'],
    packs: [coreV2.descriptor, mapV1.descriptor],
  };
  activeManifest = manifestV2;
  packMap.set(`/${coreV2.descriptor.file}`, coreV2.bytes);
  fetchedUrls.length = 0;

  const multiTabEnv: Partial<WebPackCacheEnv> = {
    ...env,
    contentVersion: manifestV2.contentVersion,
    sendSwMessage: async () => ({ ok: true, clientCount: 2 }),
  };
  const inc = await syncWebAssetPacks({ env: multiTabEnv });
  assert.equal(inc.status, 'synced');
  assert.equal(inc.downloadedPacks, 1, '增量部署只应下载变更的 1 个资源包');
  assert.ok(!fetchedUrls.includes(`/${mapV1.descriptor.file}`), '未变更的地图包不应重新下载');
  assert.equal(idb.packs.has(coreV1.descriptor.hash), true, '多标签页同时打开时应暂时保留上一版资源包');
  assert.equal(idb.meta.has(PREVIOUS_INDEX_KEY), true);
  assert.equal(buckets.get(SHELL_CACHE_NAME)?.has('/bundles/app-v1.js'), false, '应清理旧版壳 bundle');
  assert.equal(buckets.get(SHELL_CACHE_NAME)?.has('/bundles/app-v2.js'), true);

  // 4. Next single-tab sync reclaims previous build's obsolete pack hash
  const singleTabEnv: Partial<WebPackCacheEnv> = {
    ...env,
    contentVersion: manifestV2.contentVersion,
    sendSwMessage: async () => ({ ok: true, clientCount: 1 }),
  };
  const gcPass = await syncWebAssetPacks({ env: singleTabEnv });
  assert.equal(gcPass.status, 'up-to-date');
  assert.equal(idb.packs.has(coreV1.descriptor.hash), false, '单标签页时应回收上一版废弃资源包');
  assert.equal(idb.packs.size, 2);

  // 5. Status inspection and clear cache
  const status = await readWebPackCacheStatus(singleTabEnv);
  assert.equal(status.supported, true);
  assert.equal(status.packCount, 2);
  assert.equal(status.buildId, manifestV2.buildId);
  assert.equal(status.totalBytes, coreV2.bytes.byteLength + mapV1.bytes.byteLength);

  await clearWebPackCache(singleTabEnv);
  const afterClear = await readWebPackCacheStatus(singleTabEnv);
  assert.equal(afterClear.packCount, 0);
  assert.equal(afterClear.totalBytes, 0);
  assert.equal(buckets.has(SHELL_CACHE_NAME), false);
});

test('syncWebAssetPacks resumes interrupted download, rejects tampered SHA-256 and retries', async () => {
  const idb = createMemoryIdb();
  const sw = createFakeSw();
  const { caches } = createMemoryCaches();

  const packA = makePack('core-content', 'core', [{ path: 'content/a.json', body: '{"a":1}', gzip: 1 }]);
  const packB = makePack('ui-core', 'core', [{ path: 'assets/ui/a.webp', body: new Uint8Array([9, 8, 7]), gzip: 0 }]);
  const manifest: WebPackManifest = {
    schema: 1,
    buildId: '1234567890abcdef',
    assetVersion: ASSET_VER,
    contentVersion: CONTENT_VER,
    shell: ['index.html'],
    packs: [packA.descriptor, packB.descriptor],
  };

  // Pre-seed packA in IDB WITHOUT active-index (simulating crash/refresh halfway through first download)
  idb.packs.set(packA.descriptor.hash, {
    hash: packA.descriptor.hash,
    id: packA.descriptor.id,
    bytes: packA.bytes.byteLength,
    headerLen: new DataView(packA.bytes.buffer).getUint32(8, true),
    blob: new Blob([packA.bytes], { type: 'application/octet-stream' }),
  });

  let packBFetches = 0;
  let packAFetches = 0;
  const env = baseEnv(idb, sw, caches, async url => {
    if (url === '/_packs/manifest.json') return Response.json(manifest);
    if (url === `/${packA.descriptor.file}`) {
      packAFetches += 1;
      return chunkedStreamResponse(packA.bytes);
    }
    if (url === `/${packB.descriptor.file}`) {
      packBFetches += 1;
      if (packBFetches === 1) {
        // Tamper 1 byte -> SHA-256 mismatch must trigger retry
        const tampered = packB.bytes.slice();
        tampered[tampered.byteLength - 1] ^= 0xff;
        return chunkedStreamResponse(tampered);
      }
      return chunkedStreamResponse(packB.bytes);
    }
    return new Response('<html></html>', { status: 200 });
  });

  const result = await syncWebAssetPacks({ env });
  assert.equal(result.status, 'synced');
  assert.equal(packAFetches, 0, '中断前已落盘的 packA 应断点续传复用');
  assert.equal(packBFetches, 2, 'packB 首次校验失败后应重试成功');
  assert.equal(result.downloadedPacks, 1);

  const active = idb.meta.get(ACTIVE_INDEX_KEY) as ActivePackIndex;
  assert.ok(active.files['content/a.json'], '断点复用的 packA 文件索引必须写入 active-index');
  assert.ok(active.files['assets/ui/a.webp']);
});

test('syncWebAssetPacks degrades gracefully on quota, version mismatch, SW timeout, and supports core mode + offline repeat', async () => {
  const idb = createMemoryIdb();
  const sw = createFakeSw();
  const { caches } = createMemoryCaches();
  const diagnostics: string[] = [];

  const core = makePack('core-content', 'core', [{ path: 'content/a.json', body: '{"a":1}', gzip: 1 }]);
  const world = makePack('maps-art-0', 'world', [{ path: 'assets/maps/m/ground.webp', body: new Uint8Array([1, 2, 3, 4]), gzip: 0 }]);
  const manifest: WebPackManifest = {
    schema: 1,
    buildId: 'abcdef0123456789',
    assetVersion: ASSET_VER,
    contentVersion: CONTENT_VER,
    shell: ['index.html'],
    packs: [core.descriptor, world.descriptor],
  };

  const fetchMock = async (url: string): Promise<Response> => {
    if (url === '/_packs/manifest.json') return Response.json(manifest);
    if (url === `/${core.descriptor.file}`) return chunkedStreamResponse(core.bytes);
    if (url === `/${world.descriptor.file}`) return chunkedStreamResponse(world.bytes);
    return new Response('<html></html>', { status: 200 });
  };

  // 1. Quota exceeded degrades cleanly
  const quotaRes = await syncWebAssetPacks({
    env: baseEnv(idb, sw, caches, fetchMock, {
      storage: { estimate: async () => ({ quota: 100, usage: 90 }) },
      recordDiagnostic: kind => diagnostics.push(kind),
    }),
  });
  assert.equal(quotaRes.status, 'degraded');
  assert.equal(quotaRes.reason, 'quota');

  // 2. Version mismatch during deploy race degrades cleanly
  const mismatchRes = await syncWebAssetPacks({
    env: baseEnv(idb, sw, caches, fetchMock, {
      assetVersion: '0000000000000000',
      recordDiagnostic: kind => diagnostics.push(kind),
    }),
  });
  assert.equal(mismatchRes.status, 'degraded');
  assert.equal(mismatchRes.reason, 'version-mismatch');

  // 3. SW registration blocked degrades cleanly
  const swBlocked = createFakeSw({ failRegister: true });
  const swRes = await syncWebAssetPacks({
    env: baseEnv(idb, swBlocked, caches, fetchMock, {
      recordDiagnostic: kind => diagnostics.push(kind),
    }),
  });
  assert.equal(swRes.status, 'degraded');
  assert.equal(swRes.reason, 'sw-timeout');

  // 3b. Shift+Reload (active SW exists but controller is null) degrades immediately without waiting for timeout
  const shiftReloadSw: SwContainerLike = {
    controller: null,
    async register() { return { active: { state: 'activated', postMessage() {} } }; },
    addEventListener() { /* never fires on Shift+Reload */ },
  };
  const shiftRes = await syncWebAssetPacks({
    env: baseEnv(idb, { container: shiftReloadSw, messages: [] }, caches, fetchMock, {
      swTimeoutMs: 5_000,
      recordDiagnostic: kind => diagnostics.push(kind),
    }),
  });
  assert.equal(shiftRes.status, 'degraded');
  assert.equal(shiftRes.reason, 'sw-timeout');

  // 4. Configurable 'core' mode downloads core first and downloads world in background
  const coreOnlyRes = await syncWebAssetPacks({
    mode: 'core',
    env: baseEnv(idb, sw, caches, fetchMock),
  });
  assert.equal(coreOnlyRes.status, 'synced');
  assert.equal(coreOnlyRes.downloadedPacks, 1);
  assert.ok(coreOnlyRes.background, 'core 模式应返回后台下载 world 包的 Promise');
  await coreOnlyRes.background;
  assert.equal(idb.packs.size, 2, '后台任务完成后 world 包也已落盘');

  // 5. Offline repeat visit (manifest fetch fails, matching active-index already in IDB) succeeds as up-to-date
  const offlineRes = await syncWebAssetPacks({
    env: baseEnv(idb, sw, caches, async () => { throw new TypeError('Failed to fetch'); }),
  });
  assert.equal(offlineRes.status, 'up-to-date');
  assert.equal(offlineRes.buildId, manifest.buildId);
  assert.ok(diagnostics.includes('web-pack-version-mismatch'));
});

test('syncWebAssetPacks messages live updated SW controller, supports offline register failure, and degrades cleanly on post-open IDB errors', async () => {
  const idb = createMemoryIdb();
  const { caches } = createMemoryCaches();
  const pack = makePack('core-content', 'core', [{ path: 'content/a.json', body: '{"a":1}', gzip: 1 }]);
  const manifest: WebPackManifest = {
    schema: 1, buildId: 'aaaa111122223333', assetVersion: ASSET_VER, contentVersion: CONTENT_VER,
    shell: ['index.html'], packs: [pack.descriptor],
  };

  // 1. SW controller swaps mid-download -> reload-index must target the NEW live controller
  const oldWorker: SwWorkerLike = { state: 'activated', postMessage() {} };
  const newWorker: SwWorkerLike = { state: 'activated', postMessage() {} };
  let currentController: SwWorkerLike = oldWorker;
  const swContainer: SwContainerLike = {
    get controller() { return currentController; },
    async register() { return { active: oldWorker }; },
  };
  const messagedWorkers: SwWorkerLike[] = [];
  const diagnostics: string[] = [];

  // Seed an obsolete hash and make GC delete fail transiently -> sync must still succeed
  idb.packs.set('deadbeef00000000', {
    hash: 'deadbeef00000000', id: 'old', bytes: 16, headerLen: 2, blob: new Blob([new Uint8Array(16)]),
  });
  idb.failDeleteError = new Error('transient GC error');

  const res = await syncWebAssetPacks({
    env: baseEnv(idb, { container: swContainer, messages: [] }, caches, async url => {
      if (url === '/_packs/manifest.json') return Response.json(manifest);
      if (url === `/${pack.descriptor.file}`) {
        // Simulate new sw.js activating & claiming while pack downloads
        currentController = newWorker;
        return chunkedStreamResponse(pack.bytes);
      }
      return new Response('<html></html>', { status: 200 });
    }, {
      sendSwMessage: async worker => { messagedWorkers.push(worker); return { ok: true, clientCount: 1 }; },
      recordDiagnostic: kind => diagnostics.push(kind),
    }),
  });
  assert.equal(res.status, 'synced');
  assert.equal(messagedWorkers.at(-1), newWorker, '下载期间 SW 升级后必须通知新的实时 controller');
  assert.ok(diagnostics.includes('web-pack-gc-failed'), 'GC 失败只记诊断，不打断已完成同步');
  idb.failDeleteError = undefined;

  // 2. Offline repeat visit where BOTH register('/sw.js') AND manifest fetch fail while controller is active
  const offlineSw: SwContainerLike = {
    controller: newWorker,
    async register() { throw new TypeError('Failed to fetch sw.js'); },
  };
  const offlineRes = await syncWebAssetPacks({
    env: baseEnv(idb, { container: offlineSw, messages: [] }, caches, async () => {
      throw new TypeError('offline');
    }),
  });
  assert.equal(offlineRes.status, 'up-to-date');
  assert.equal(offlineRes.buildId, manifest.buildId);

  // 3. QuotaExceededError during commitActiveIndex degrades cleanly to 'quota' instead of rejecting
  const idbQuota = createMemoryIdb();
  const quotaErr = new Error('Quota exceeded');
  quotaErr.name = 'QuotaExceededError';
  idbQuota.failMetaPutError = quotaErr;
  const swSimple = createFakeSw();
  const commitQuotaRes = await syncWebAssetPacks({
    env: baseEnv(idbQuota, swSimple, caches, async url => {
      if (url === '/_packs/manifest.json') return Response.json(manifest);
      if (url === `/${pack.descriptor.file}`) return chunkedStreamResponse(pack.bytes);
      return new Response('<html></html>', { status: 200 });
    }),
  });
  assert.equal(commitQuotaRes.status, 'degraded');
  assert.equal(commitQuotaRes.reason, 'quota');
});

test('syncWebAssetPacks rejects a manifest fetch that never settles after fetchTimeoutMs', { timeout: 5_000 }, async () => {
  const idb = createMemoryIdb();
  const sw = createFakeSw();
  const { caches } = createMemoryCaches();
  let manifestAttempts = 0;
  let manifestSignal: AbortSignal | undefined;

  const env = baseEnv(idb, sw, caches, async (url, init) => {
    if (url === '/_packs/manifest.json') {
      manifestAttempts += 1;
      manifestSignal = init?.signal ?? undefined;
      // Simulate a server that accepts the connection but never answers.
      return new Promise<Response>(() => {});
    }
    return new Response('not found', { status: 404 });
  }, { fetchTimeoutMs: 25 });

  const startedAt = Date.now();
  await assert.rejects(syncWebAssetPacks({ env }), /超时/);
  assert.equal(manifestAttempts, 1, '清单请求超时后不应自动重发');
  assert.equal(manifestSignal?.aborted, true, '超时必须 abort 底层清单请求，而不是只让 Promise 落空');
  assert.ok(Date.now() - startedAt < 2_000, '清单请求必须在注入的超时后被拒绝');
});

test('manifest timeout falls back to the stored offline index instead of rejecting', { timeout: 5_000 }, async () => {
  const idb = createMemoryIdb();
  const sw = createFakeSw();
  const { caches } = createMemoryCaches();
  const pack = makePack('core-content', 'core', [{ path: 'content/a.json', body: '{"a":1}', gzip: 1 }]);
  const manifest: WebPackManifest = {
    schema: 1, buildId: '9999888877776666', assetVersion: ASSET_VER, contentVersion: CONTENT_VER,
    shell: ['index.html'], packs: [pack.descriptor],
  };

  await syncWebAssetPacks({
    env: baseEnv(idb, sw, caches, async url => {
      if (url === '/_packs/manifest.json') return Response.json(manifest);
      if (url === `/${pack.descriptor.file}`) return chunkedStreamResponse(pack.bytes);
      return new Response('<html></html>', { status: 200 });
    }),
  });

  let manifestAttempts = 0;
  const offline = await syncWebAssetPacks({
    env: baseEnv(idb, sw, caches, async url => {
      if (url === '/_packs/manifest.json') {
        manifestAttempts += 1;
        return new Promise<Response>(() => {});
      }
      return new Response('not found', { status: 404 });
    }, { fetchTimeoutMs: 25 }),
  });

  assert.equal(manifestAttempts, 1);
  assert.equal(offline.status, 'up-to-date', '清单超时必须走离线兜底，而不是被当成 AbortError 直接抛出');
  assert.equal(offline.buildId, manifest.buildId);
});

test('pack fetch timeout counts as one retryable failure and exhausts retryDelaysMs', { timeout: 5_000 }, async () => {
  const idb = createMemoryIdb();
  const sw = createFakeSw();
  const { caches } = createMemoryCaches();
  const pack = makePack('core-content', 'core', [{ path: 'content/a.json', body: '{"a":1}', gzip: 1 }]);
  const manifest: WebPackManifest = {
    schema: 1, buildId: 'aaaabbbbccccdddd', assetVersion: ASSET_VER, contentVersion: CONTENT_VER,
    shell: ['index.html'], packs: [pack.descriptor],
  };
  let packAttempts = 0;
  const packSignals: (AbortSignal | undefined)[] = [];

  const env = baseEnv(idb, sw, caches, async (url, init) => {
    if (url === '/_packs/manifest.json') return Response.json(manifest);
    if (url === `/${pack.descriptor.file}`) {
      packAttempts += 1;
      packSignals.push(init?.signal ?? undefined);
      return new Promise<Response>(() => {});
    }
    return new Response('<html></html>', { status: 200 });
  }, { fetchTimeoutMs: 25, retryDelaysMs: [0, 0] });

  await assert.rejects(syncWebAssetPacks({ env }), /超时/);
  assert.equal(packAttempts, 3, '首次请求加两次重试都应因超时结束');
  assert.ok(packSignals.every(signal => signal?.aborted === true), '每次超时都必须 abort 对应的底层分包请求');
  assert.equal(idb.packs.size, 0, '超时的分包不能落盘');
});

test('pack body idle timeout cancels the stalled reader and retries as a download failure', { timeout: 5_000 }, async () => {
  const idb = createMemoryIdb();
  const sw = createFakeSw();
  const { caches } = createMemoryCaches();
  const pack = makePack('core-content', 'core', [{ path: 'content/a.json', body: '{"a":1}', gzip: 1 }]);
  const manifest: WebPackManifest = {
    schema: 1, buildId: '1111222233334444', assetVersion: ASSET_VER, contentVersion: CONTENT_VER,
    shell: ['index.html'], packs: [pack.descriptor],
  };
  let packAttempts = 0;
  let readerCancels = 0;

  const stalledResponse = (): Response => new Response(new ReadableStream<Uint8Array>({
    start() { /* never enqueues or closes: the read stays pending */ },
    cancel() { readerCancels += 1; },
  }), { status: 200 });

  const env = baseEnv(idb, sw, caches, async url => {
    if (url === '/_packs/manifest.json') return Response.json(manifest);
    if (url === `/${pack.descriptor.file}`) {
      packAttempts += 1;
      return stalledResponse();
    }
    return new Response('<html></html>', { status: 200 });
  }, { streamIdleTimeoutMs: 25, retryDelaysMs: [0, 0] });

  await assert.rejects(syncWebAssetPacks({ env }), /超时/);
  assert.equal(packAttempts, 3, '响应体空闲超时按下载失败走现有重试');
  assert.equal(readerCancels, 3, '每次空闲超时都必须 cancel 底层 reader');
  assert.equal(idb.packs.size, 0);
});

test('external AbortSignal rejects an in-flight pack fetch immediately and is not retried', { timeout: 5_000 }, async () => {
  const idb = createMemoryIdb();
  const sw = createFakeSw();
  const { caches } = createMemoryCaches();
  const pack = makePack('core-content', 'core', [{ path: 'content/a.json', body: '{"a":1}', gzip: 1 }]);
  const manifest: WebPackManifest = {
    schema: 1, buildId: '5555666677778888', assetVersion: ASSET_VER, contentVersion: CONTENT_VER,
    shell: ['index.html'], packs: [pack.descriptor],
  };
  const controller = new AbortController();
  let packAttempts = 0;

  const env = baseEnv(idb, sw, caches, async url => {
    if (url === '/_packs/manifest.json') return Response.json(manifest);
    if (url === `/${pack.descriptor.file}`) {
      packAttempts += 1;
      setTimeout(() => controller.abort(), 10);
      return new Promise<Response>(() => {});
    }
    return new Response('<html></html>', { status: 200 });
  }, { fetchTimeoutMs: 5_000, retryDelaysMs: [0, 0] });

  const startedAt = Date.now();
  await assert.rejects(syncWebAssetPacks({ env, signal: controller.signal }), error => {
    assert.equal((error as Error).name, 'AbortError');
    return true;
  });
  assert.equal(packAttempts, 1, '外部取消不能触发普通网络失败重试');
  assert.ok(Date.now() - startedAt < 1_000, '外部取消必须立即生效，不能等 fetchTimeoutMs');
});

test('GameUI.error exposes optional secondary fallback action and prevents double-trigger races', async () => {
  const { GameUI } = await import('../src/ui/game-ui.ts');
  const ui = new GameUI();
  let retries = 0;
  let fallbacks = 0;

  ui.error('下载失败', () => { retries += 1; }, '重试', {
    label: '在线模式继续',
    action: () => { fallbacks += 1; },
  });
  assert.equal(ui.failed, true);
  assert.equal(ui.loadingState?.actionLabel, '重试');
  assert.equal(ui.loadingState?.secondaryLabel, '在线模式继续');
  const capturedRetry = ui.loadingState?.retry;
  const capturedSecondary = ui.loadingState?.secondaryAction;

  capturedSecondary?.();
  assert.equal(fallbacks, 1);
  assert.equal(ui.failed, false, '触发次按钮后应立即退出失败态防止二次触发');
  assert.equal(ui.loadingState?.retry, undefined);
  assert.equal(ui.loadingState?.secondaryAction, undefined);
  // Rapid subsequent clicks on stale button closures must be ignored
  capturedRetry?.();
  capturedSecondary?.();
  assert.equal(retries, 0);
  assert.equal(fallbacks, 1);

  const ui2 = new GameUI();
  ui2.error('再次失败', () => { retries += 1; }, '重试', {
    label: '在线模式继续',
    action: () => { fallbacks += 1; },
  });
  ui2.loadingState?.retry?.();
  assert.equal(retries, 1);
  assert.equal(ui2.loadingState?.secondaryAction, undefined);

  ui2.error('普通错误', () => { retries += 1; });
  assert.equal(ui2.loadingState?.actionLabel, '重新加载');
  assert.equal(ui2.loadingState?.secondaryAction, undefined);
});

test('manifest response body that stalls after headers times out, cancels the stream, and aborts the request', { timeout: 5_000 }, async () => {
  const idb = createMemoryIdb();
  const sw = createFakeSw();
  const { caches } = createMemoryCaches();
  let manifestSignal: AbortSignal | undefined;
  let streamCancels = 0;

  const env = baseEnv(idb, sw, caches, async (url, init) => {
    if (url === '/_packs/manifest.json') {
      manifestSignal = init?.signal ?? undefined;
      // 响应头已到，但响应体永远不 enqueue / close。
      return new Response(new ReadableStream<Uint8Array>({
        start() { /* 停在响应体阶段 */ },
        cancel() { streamCancels += 1; },
      }), { status: 200 });
    }
    return new Response('not found', { status: 404 });
  }, { fetchTimeoutMs: 1_000, streamIdleTimeoutMs: 25 });

  await assert.rejects(settleWithin(syncWebAssetPacks({ env }), 1_000), /超时/);
  assert.equal(manifestSignal?.aborted, true, '清单响应体超时必须 abort 底层请求');
  assert.equal(streamCancels, 1, '清单响应体超时必须 cancel 读流');
});

test('shell cache put that stalls consuming the body is bounded and does not hang sync', { timeout: 5_000 }, async () => {
  const idb = createMemoryIdb();
  const sw = createFakeSw();
  const pack = makePack('core-content', 'core', [{ path: 'content/a.json', body: '{"a":1}', gzip: 1 }]);
  const manifest: WebPackManifest = {
    schema: 1, buildId: 'aaaabbbbccccdddd', assetVersion: ASSET_VER, contentVersion: CONTENT_VER,
    shell: ['index.html'], packs: [pack.descriptor],
  };

  let shellSignal: AbortSignal | undefined;
  let putCalls = 0;
  const stalledCaches: CacheStorageLike = {
    async open() {
      return {
        async match() { return undefined; },
        async put() {
          putCalls += 1;
          // 模拟 Cache.put 消费响应体时卡住，永远不 resolve。
          return new Promise<void>(() => {});
        },
        async delete() { return false; },
        async keys() { return []; },
      };
    },
    async keys() { return []; },
    async delete() { return false; },
  };

  const env = baseEnv(idb, sw, stalledCaches, async (url, init) => {
    if (url === '/_packs/manifest.json') return Response.json(manifest);
    if (url === `/${pack.descriptor.file}`) return chunkedStreamResponse(pack.bytes);
    if (url === '/index.html') {
      shellSignal = init?.signal ?? undefined;
      return new Response('<html></html>', { status: 200 });
    }
    return new Response('not found', { status: 404 });
  }, { fetchTimeoutMs: 1_000, shellCacheTimeoutMs: 25 });

  const result = await settleWithin(syncWebAssetPacks({ env }), 1_000);
  assert.equal(result.status, 'synced', '壳缓存失败属于最佳努力，不能打断已完成的分包同步');
  assert.equal(putCalls, 1);
  assert.equal(shellSignal?.aborted, true, '壳缓存超时必须 abort 底层响应体，而不是把连接晾着');
});

test('pack response without a reader and a stalled arrayBuffer times out, aborts the request, and retries', { timeout: 5_000 }, async () => {
  const idb = createMemoryIdb();
  const sw = createFakeSw();
  const { caches } = createMemoryCaches();
  const pack = makePack('core-content', 'core', [{ path: 'content/a.json', body: '{"a":1}', gzip: 1 }]);
  const manifest: WebPackManifest = {
    schema: 1, buildId: 'ddddccccbbbbaaaa', assetVersion: ASSET_VER, contentVersion: CONTENT_VER,
    shell: [], packs: [pack.descriptor],
  };

  let packAttempts = 0;
  const packSignals: AbortSignal[] = [];

  const env = baseEnv(idb, sw, caches, async (url, init) => {
    if (url === '/_packs/manifest.json') return Response.json(manifest);
    if (url === `/${pack.descriptor.file}`) {
      packAttempts += 1;
      if (init?.signal) packSignals.push(init.signal);
      // 模拟没有 body reader、且 arrayBuffer 永远不结束的响应实现。
      return {
        ok: true,
        status: 200,
        body: null,
        arrayBuffer: () => new Promise<ArrayBuffer>(() => {}),
      } as unknown as Response;
    }
    return new Response('not found', { status: 404 });
  }, { streamIdleTimeoutMs: 25, retryDelaysMs: [0, 0] });

  await assert.rejects(settleWithin(syncWebAssetPacks({ env }), 1_000), /超时/);
  assert.equal(packAttempts, 3, '无 reader 的响应体超时按下载失败走现有重试');
  assert.equal(packSignals.length, 3);
  assert.ok(packSignals.every(signal => signal.aborted), '每次超时都必须 abort 底层请求');
  assert.equal(idb.packs.size, 0, '超时的分包不能落盘');
});
