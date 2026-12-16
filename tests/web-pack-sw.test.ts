import assert from 'node:assert/strict';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import {
  ACTIVE_INDEX_KEY,
  META_STORE_NAME,
  PACK_STORE_NAME,
  PREVIOUS_INDEX_KEY,
  SHELL_CACHE_NAME,
  decodeInpkHeader,
  encodeInpk,
  type ActivePackIndex,
  type StoredWebPackRecord,
} from '../src/application/web-pack-format.ts';
import { CACHE_HEADER_NAME, SHELL_CACHE_PREFIX } from '../src/application/game-config.ts';
import {
  createWebPackSwHandlers,
  type SwCacheLike,
  type SwCacheStorageLike,
} from '../src/application/web-pack-sw.ts';

const ORIGIN = 'https://game.example';
const ASSET_VER = 'aaaa1111bbbb2222';
const CONTENT_VER = 'cccc3333dddd4444';
const BUILD_ID = '1111222233334444';

function createMemoryCaches(): { storage: SwCacheStorageLike; buckets: Map<string, Map<string, Response>> } {
  const buckets = new Map<string, Map<string, Response>>();
  const open = async (name: string): Promise<SwCacheLike> => {
    let store = buckets.get(name);
    if (!store) {
      store = new Map<string, Response>();
      buckets.set(name, store);
    }
    const target = store;
    return {
      async match(request: Request | string) {
        const key = typeof request === 'string' ? request : new URL(request.url).pathname;
        const hit = target.get(key);
        return hit ? hit.clone() : undefined;
      },
      async put(request: Request | string, response: Response) {
        const key = typeof request === 'string' ? request : new URL(request.url).pathname;
        target.set(key, response.clone());
      },
      async delete(request: Request | string) {
        const key = typeof request === 'string' ? request : new URL(request.url).pathname;
        return target.delete(key);
      },
      async keys() {
        return [...target.keys()].map(key => new Request(`${ORIGIN}${key}`));
      },
    };
  };
  return {
    buckets,
    storage: {
      open,
      async keys() { return [...buckets.keys()]; },
      async delete(name: string) { return buckets.delete(name); },
    },
  };
}

function createFakeIdb(options: {
  packs: Map<string, StoredWebPackRecord>;
  meta: Map<string, unknown>;
  failReads?: () => Error | undefined;
}): IDBFactory {
  const makeRequest = <T>(executor: () => T): IDBRequest<T> => {
    const req: {
      result?: T;
      error?: DOMException | Error | null;
      onsuccess: ((ev: Event) => void) | null;
      onerror: ((ev: Event) => void) | null;
    } = { onsuccess: null, onerror: null };
    queueMicrotask(() => {
      try {
        req.result = executor();
        req.onsuccess?.({} as Event);
      } catch (error) {
        req.error = error as Error;
        req.onerror?.({} as Event);
      }
    });
    return req as unknown as IDBRequest<T>;
  };

  return {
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
        transaction(storeName: string) {
          return {
            objectStore() {
              return {
                get(key: string) {
                  return makeRequest(() => {
                    const err = options.failReads?.();
                    if (err) throw err;
                    if (storeName === PACK_STORE_NAME) return options.packs.get(key);
                    if (storeName === META_STORE_NAME) return options.meta.get(key);
                    return undefined;
                  });
                },
              };
            },
          };
        },
      } as unknown as IDBDatabase;

      queueMicrotask(() => {
        openReq.result = db;
        openReq.onsuccess?.({} as Event);
      });
      return openReq as unknown as IDBOpenDBRequest;
    },
  } as unknown as IDBFactory;
}

function createPackFixture(): { packs: Map<string, StoredWebPackRecord>; meta: Map<string, unknown>; webpBytes: Uint8Array; jsonText: string } {
  const webpBytes = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0xaa, 0xbb, 0xcc, 0xdd]);
  const jsonText = JSON.stringify({ version: 1, title: 'ARPG Starter' });
  const gzippedJson = new Uint8Array(gzipSync(Buffer.from(jsonText, 'utf8')));
  const corruptedGzip = new Uint8Array([0x1f, 0x8b, 0x08, 0x00, 0xde, 0xad, 0xbe, 0xef]);

  const packBytes = encodeInpk([
    { path: 'assets/maps/town/ground.webp', bytes: webpBytes, gzip: 0 },
    { path: 'content/battle.json', bytes: gzippedJson, gzip: 1 },
    { path: 'content-manifest.json', bytes: gzippedJson, gzip: 1 },
    { path: 'content/broken.json', bytes: corruptedGzip, gzip: 1 },
  ]);
  const decoded = decodeInpkHeader(packBytes, packBytes.byteLength);
  const hash = '0123456789abcdef';

  const packs = new Map<string, StoredWebPackRecord>([[hash, {
    hash,
    id: 'test-pack',
    bytes: packBytes.byteLength,
    headerLen: decoded.headerLen,
    blob: new Blob([packBytes], { type: 'application/octet-stream' }),
  }]]);

  const files: ActivePackIndex['files'] = {};
  for (const [entryPath, offset, length, mimeCode, gzip] of decoded.entries) {
    files[entryPath] = [hash, offset, length, mimeCode, gzip];
  }
  const index: ActivePackIndex = {
    key: ACTIVE_INDEX_KEY,
    buildId: BUILD_ID,
    assetVersion: ASSET_VER,
    contentVersion: CONTENT_VER,
    packHashes: [hash],
    files,
  };
  const meta = new Map<string, unknown>([[ACTIVE_INDEX_KEY, index]]);
  return { packs, meta, webpBytes, jsonText };
}

test('SW serves raw binary slices and gzipped JSON from IDB packs and enforces ?v= version matching', async () => {
  const { packs, meta, webpBytes, jsonText } = createPackFixture();
  const caches = createMemoryCaches();
  const networkCalls: string[] = [];
  let online = true;

  const handlers = createWebPackSwHandlers({
    origin: ORIGIN,
    isOnline: () => online,
    caches: caches.storage,
    indexedDB: createFakeIdb({ packs, meta }),
    skipWaiting: async () => {},
    claimClients: async () => {},
    clientCount: async () => 1,
    fetch: async req => {
      networkCalls.push(req.url);
      return new Response('from-network', { status: 200, headers: { 'X-Source': 'network' } });
    },
  });

  // 1. Raw binary slice hit with matching assetVersion
  const imgResp = await handlers.resolveFetch(new Request(`${ORIGIN}/assets/maps/town/ground.webp?v=${ASSET_VER}`))!;
  assert.equal(imgResp.status, 200);
  assert.equal(imgResp.headers.get('Content-Type'), 'image/webp');
  assert.equal(imgResp.headers.get(CACHE_HEADER_NAME), 'pack');
  assert.deepEqual(new Uint8Array(await imgResp.arrayBuffer()), webpBytes);
  assert.equal(networkCalls.length, 0);

  // 2. Byte-range request on uncompressed entry returns 206 Partial Content
  const rangeResp = await handlers.resolveFetch(new Request(`${ORIGIN}/assets/maps/town/ground.webp?v=${ASSET_VER}`, {
    headers: { Range: 'bytes=2-5' },
  }))!;
  assert.equal(rangeResp.status, 206);
  assert.equal(rangeResp.headers.get('Content-Range'), 'bytes 2-5/8');
  assert.deepEqual(new Uint8Array(await rangeResp.arrayBuffer()), webpBytes.subarray(2, 6));

  // 3. Gzipped JSON hit with matching contentVersion
  const jsonResp = await handlers.resolveFetch(new Request(`${ORIGIN}/content/battle.json?v=${CONTENT_VER}`))!;
  assert.equal(jsonResp.status, 200);
  assert.equal(jsonResp.headers.get('Content-Type'), 'application/json; charset=utf-8');
  assert.equal(jsonResp.headers.get(CACHE_HEADER_NAME), 'pack');
  assert.equal(await jsonResp.text(), jsonText);

  // 4. Versioned content-manifest.json hit
  const manifestResp = await handlers.resolveFetch(new Request(`${ORIGIN}/content-manifest.json?v=${CONTENT_VER}`))!;
  assert.equal(manifestResp.headers.get(CACHE_HEADER_NAME), 'pack');
  assert.equal(await manifestResp.text(), jsonText);
  assert.equal(networkCalls.length, 0);

  // 5. Mismatched ?v= falls through to network
  const staleResp = await handlers.resolveFetch(new Request(`${ORIGIN}/assets/maps/town/ground.webp?v=0000000000000000`))!;
  assert.equal(staleResp.headers.get('X-Source'), 'network');
  assert.equal(networkCalls.length, 1);

  // 6. Missing ?v= while online falls through to network
  const unversionedOnline = await handlers.resolveFetch(new Request(`${ORIGIN}/assets/maps/town/ground.webp`))!;
  assert.equal(unversionedOnline.headers.get('X-Source'), 'network');
  assert.equal(networkCalls.length, 2);

  // 7. Missing ?v= while offline IS served from pack
  online = false;
  const unversionedOffline = await handlers.resolveFetch(new Request(`${ORIGIN}/assets/maps/town/ground.webp`))!;
  assert.equal(unversionedOffline.headers.get(CACHE_HEADER_NAME), 'pack');
  assert.deepEqual(new Uint8Array(await unversionedOffline.arrayBuffer()), webpBytes);
  assert.equal(networkCalls.length, 2);
});

test('SW bypasses non-GET, cross-origin, API, update, _packs, and sw.js requests', () => {
  const { packs, meta } = createPackFixture();
  const handlers = createWebPackSwHandlers({
    origin: ORIGIN,
    isOnline: () => true,
    indexedDB: createFakeIdb({ packs, meta }),
    skipWaiting: async () => {},
    claimClients: async () => {},
    clientCount: async () => 1,
    fetch: async () => new Response('ok'),
  });

  const bypassed = [
    new Request(`${ORIGIN}/content/battle.json`, { method: 'POST' }),
    new Request('https://other.example/assets/maps/town/ground.webp'),
    new Request(`${ORIGIN}/__cloud/slots`),
    new Request(`${ORIGIN}/__diagnostics/report`),
    new Request(`${ORIGIN}/__build`),
    new Request(`${ORIGIN}/update/latest.json`),
    new Request(`${ORIGIN}/_packs/manifest.json`),
    new Request(`${ORIGIN}/_packs/core-content-0123456789abcdef.inpk`),
    new Request(`${ORIGIN}/sw.js`),
  ];

  for (const req of bypassed) {
    assert.equal(handlers.resolveFetch(req), undefined, `应放行请求：${req.method} ${req.url}`);
  }
});

test('SW falls back transparently to network on IDB read errors or corrupted gzip entries', async () => {
  const { packs, meta } = createPackFixture();
  const diagnostics: { kind: string; details: Record<string, unknown> }[] = [];
  let shouldFailIdb = false;

  const handlers = createWebPackSwHandlers({
    origin: ORIGIN,
    isOnline: () => true,
    indexedDB: createFakeIdb({
      packs,
      meta,
      failReads: () => (shouldFailIdb ? new Error('IDB exploded') : undefined),
    }),
    skipWaiting: async () => {},
    claimClients: async () => {},
    clientCount: async () => 1,
    onDiagnostic: (kind, details) => diagnostics.push({ kind, details }),
    fetch: async () => new Response('{"recovered":true}', { status: 200, headers: { 'X-Source': 'fallback' } }),
  });

  // Corrupted gzip payload triggers DecompressionStream failure -> falls back to network
  const corruptResp = await handlers.resolveFetch(new Request(`${ORIGIN}/content/broken.json?v=${CONTENT_VER}`))!;
  assert.equal(corruptResp.headers.get('X-Source'), 'fallback');
  assert.equal(await corruptResp.text(), '{"recovered":true}');
  assert.equal(diagnostics.at(-1)?.kind, 'sw-pack-fallback');

  // IDB read failure on fresh handler -> falls back to network
  shouldFailIdb = true;
  const freshHandlers = createWebPackSwHandlers({
    origin: ORIGIN,
    isOnline: () => true,
    indexedDB: createFakeIdb({
      packs,
      meta,
      failReads: () => new Error('IDB unavailable'),
    }),
    skipWaiting: async () => {},
    claimClients: async () => {},
    clientCount: async () => 1,
    onDiagnostic: (kind, details) => diagnostics.push({ kind, details }),
    fetch: async () => new Response('network-ok', { status: 200, headers: { 'X-Source': 'fallback' } }),
  });
  const idbErrResp = await freshHandlers.resolveFetch(new Request(`${ORIGIN}/assets/maps/town/ground.webp?v=${ASSET_VER}`))!;
  assert.equal(idbErrResp.headers.get('X-Source'), 'fallback');
  assert.equal(await idbErrResp.text(), 'network-ok');
});

test('SW handles navigation network-first with offline fallback, shell cache-first, activate cleanup, and messages', async () => {
  const { packs, meta } = createPackFixture();
  const caches = createMemoryCaches();
  caches.buckets.set(`${SHELL_CACHE_PREFIX}v0`, new Map());
  caches.buckets.set('unrelated-cache', new Map());

  let online = true;
  let skipped = false;
  let claimed = false;
  let bundleFetches = 0;

  const handlers = createWebPackSwHandlers({
    origin: ORIGIN,
    isOnline: () => online,
    caches: caches.storage,
    indexedDB: createFakeIdb({ packs, meta }),
    skipWaiting: async () => { skipped = true; },
    claimClients: async () => { claimed = true; },
    clientCount: async () => 2,
    fetch: async req => {
      if (!online) throw new TypeError('offline');
      const url = new URL(req.url);
      if (url.pathname === '/' || url.pathname === '/index.html') {
        return new Response('<html>fresh-v1</html>', { status: 200, headers: { 'Content-Type': 'text/html' } });
      }
      if (url.pathname.startsWith('/bundles/')) {
        bundleFetches += 1;
        return new Response('console.log("bundle")', { status: 200 });
      }
      return new Response('other', { status: 200 });
    },
  });

  // Install + activate lifecycle
  let waitPromise: Promise<unknown> = Promise.resolve();
  handlers.handleInstall({ waitUntil(p) { waitPromise = p; } });
  await waitPromise;
  assert.equal(skipped, true);

  handlers.handleActivate({ waitUntil(p) { waitPromise = p; } });
  await waitPromise;
  assert.equal(claimed, true);
  assert.equal(caches.buckets.has(`${SHELL_CACHE_PREFIX}v0`), false, '激活时应清理旧版壳缓存');
  assert.equal(caches.buckets.has('unrelated-cache'), true, '不应误删非本应用缓存');

  // Online navigation fetches fresh HTML and caches it
  const navOnline = await handlers.resolveFetch(new Request(`${ORIGIN}/`))!;
  assert.equal(await navOnline.text(), '<html>fresh-v1</html>');
  assert.equal(caches.buckets.get(SHELL_CACHE_NAME)?.has('/index.html'), true);

  // Offline navigation falls back to cached shell HTML
  online = false;
  const navOffline = await handlers.resolveFetch(new Request(`${ORIGIN}/`))!;
  assert.equal(await navOffline.text(), '<html>fresh-v1</html>');

  // Shell bundle: cache-first after first fetch
  online = true;
  const b1 = await handlers.resolveFetch(new Request(`${ORIGIN}/bundles/app-123.js`))!;
  assert.equal(await b1.text(), 'console.log("bundle")');
  assert.equal(bundleFetches, 1);
  online = false;
  const b2 = await handlers.resolveFetch(new Request(`${ORIGIN}/bundles/app-123.js`))!;
  assert.equal(await b2.text(), 'console.log("bundle")');
  assert.equal(bundleFetches, 1, '命中壳缓存时不应重复请求网络');

  // Message: reload-index replies with buildId and clientCount
  const replies: unknown[] = [];
  handlers.handleMessage({
    data: { type: 'reload-index' },
    ports: [{ postMessage(msg) { replies.push(msg); } }],
    waitUntil(p) { waitPromise = p; },
  });
  await waitPromise;
  assert.deepEqual(replies.at(-1), { ok: true, buildId: BUILD_ID, clientCount: 2 });

  // Message: clear-cache drops shell caches and replies ok
  handlers.handleMessage({
    data: { type: 'clear-cache' },
    ports: [{ postMessage(msg) { replies.push(msg); } }],
    waitUntil(p) { waitPromise = p; },
  });
  await waitPromise;
  assert.deepEqual(replies.at(-1), { ok: true });
  assert.equal(caches.buckets.has(SHELL_CACHE_NAME), false);
});

test('SW serves older tab requests from previous-index while active-index holds the newer build', async () => {
  const v1AssetVer = '1111000011110000';
  const v1ContentVer = '2222000022220000';
  const v2AssetVer = '3333000033330000';
  const v2ContentVer = '4444000044440000';
  const v1Img = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x01, 0x01]);
  const v2Img = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x02, 0x02]);
  const v1Json = JSON.stringify({ build: 1 });
  const v2Json = JSON.stringify({ build: 2 });

  const packV1 = encodeInpk([
    { path: 'assets/maps/town/ground.webp', bytes: v1Img, gzip: 0 },
    { path: 'content/battle.json', bytes: new Uint8Array(gzipSync(Buffer.from(v1Json, 'utf8'))), gzip: 1 },
  ]);
  const packV2 = encodeInpk([
    { path: 'assets/maps/town/ground.webp', bytes: v2Img, gzip: 0 },
    { path: 'content/battle.json', bytes: new Uint8Array(gzipSync(Buffer.from(v2Json, 'utf8'))), gzip: 1 },
  ]);
  const d1 = decodeInpkHeader(packV1, packV1.byteLength);
  const d2 = decodeInpkHeader(packV2, packV2.byteLength);
  const h1 = 'aaaa000000000001';
  const h2 = 'bbbb000000000002';

  const packs = new Map<string, StoredWebPackRecord>([
    [h1, { hash: h1, id: 'p1', bytes: packV1.byteLength, headerLen: d1.headerLen, blob: new Blob([packV1]) }],
    [h2, { hash: h2, id: 'p2', bytes: packV2.byteLength, headerLen: d2.headerLen, blob: new Blob([packV2]) }],
  ]);
  const toFiles = (hash: string, entries: typeof d1.entries): ActivePackIndex['files'] =>
    Object.fromEntries(entries.map(([p, off, len, mime, gz]) => [p, [hash, off, len, mime, gz]]));
  const meta = new Map<string, unknown>([
    [PREVIOUS_INDEX_KEY, {
      key: PREVIOUS_INDEX_KEY, buildId: '0000000000000001',
      assetVersion: v1AssetVer, contentVersion: v1ContentVer,
      packHashes: [h1], files: toFiles(h1, d1.entries),
    }],
    [ACTIVE_INDEX_KEY, {
      key: ACTIVE_INDEX_KEY, buildId: '0000000000000002',
      assetVersion: v2AssetVer, contentVersion: v2ContentVer,
      packHashes: [h2], files: toFiles(h2, d2.entries),
    }],
  ]);

  let networkHits = 0;
  const handlers = createWebPackSwHandlers({
    origin: ORIGIN,
    isOnline: () => true,
    indexedDB: createFakeIdb({ packs, meta }),
    skipWaiting: async () => {},
    claimClients: async () => {},
    clientCount: async () => 2,
    fetch: async () => { networkHits += 1; return new Response('net', { status: 200, headers: { 'X-Source': 'network' } }); },
  });

  // Tab B (newer active build) gets v2
  const r2Img = await handlers.resolveFetch(new Request(`${ORIGIN}/assets/maps/town/ground.webp?v=${v2AssetVer}`))!;
  assert.deepEqual(new Uint8Array(await r2Img.arrayBuffer()), v2Img);
  const r2Json = await handlers.resolveFetch(new Request(`${ORIGIN}/content/battle.json?v=${v2ContentVer}`))!;
  assert.equal(await r2Json.text(), v2Json);

  // Tab A (older mid-session build) gets v1 from previous-index with 0 network calls
  const r1Img = await handlers.resolveFetch(new Request(`${ORIGIN}/assets/maps/town/ground.webp?v=${v1AssetVer}`))!;
  assert.equal(r1Img.headers.get(CACHE_HEADER_NAME), 'pack');
  assert.deepEqual(new Uint8Array(await r1Img.arrayBuffer()), v1Img);
  const r1Json = await handlers.resolveFetch(new Request(`${ORIGIN}/content/battle.json?v=${v1ContentVer}`))!;
  assert.equal(await r1Json.text(), v1Json);
  assert.equal(networkHits, 0);

  // Unknown version still falls through to network
  const rUnknown = await handlers.resolveFetch(new Request(`${ORIGIN}/assets/maps/town/ground.webp?v=9999999999999999`))!;
  assert.equal(rUnknown.headers.get('X-Source'), 'network');
  assert.equal(networkHits, 1);
});
