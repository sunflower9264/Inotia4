import assert from 'node:assert/strict';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import {
  INPK_PREFIX_BYTES,
  INPK_VERSION,
  MIME_TABLE,
  decodeInpkHeader,
  encodeInpk,
  isValidActivePackIndex,
  mimeCodeForPath,
  mimeFromCode,
  parseWebPackManifest,
  readInpkPrefix,
  shouldGzipPath,
} from '../src/application/web-pack-format.ts';

test('INPK v1 encodes and decodes raw and gzipped entries deterministically', () => {
  const jsonPayload = gzipSync(Buffer.from('{"hello":"world"}', 'utf8'));
  const webpPayload = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00]);
  const mp3Payload = new Uint8Array([0xff, 0xfb, 0x90, 0x64]);

  const first = encodeInpk([
    { path: 'assets/audio/se/hit.mp3', bytes: mp3Payload, gzip: 0 },
    { path: 'content/battle.json', bytes: jsonPayload, gzip: 1 },
    { path: 'assets/maps/town/ground.webp', bytes: webpPayload, gzip: 0 },
  ]);
  const second = encodeInpk([
    { path: 'content/battle.json', bytes: jsonPayload, gzip: 1 },
    { path: 'assets/maps/town/ground.webp', bytes: webpPayload, gzip: 0 },
    { path: 'assets/audio/se/hit.mp3', bytes: mp3Payload, gzip: 0 },
  ]);

  assert.deepEqual(first, second, '相同内容不同输入顺序必须产出完全一致的字节');

  const prefix = readInpkPrefix(first);
  assert.equal(prefix.version, INPK_VERSION);
  assert.equal(prefix.payloadStart, INPK_PREFIX_BYTES + prefix.headerLen);

  const decoded = decodeInpkHeader(first, first.byteLength);
  assert.equal(decoded.entries.length, 3);
  assert.deepEqual(decoded.entries.map(e => e[0]), [
    'assets/audio/se/hit.mp3',
    'assets/maps/town/ground.webp',
    'content/battle.json',
  ]);

  // Verify exact byte-range slicing for every entry
  const [mp3Entry, webpEntry, jsonEntry] = decoded.entries;
  assert.equal(mimeFromCode(mp3Entry![3]), 'audio/mpeg');
  assert.equal(mp3Entry![4], 0);
  assert.deepEqual(first.subarray(decoded.payloadStart + mp3Entry![1], decoded.payloadStart + mp3Entry![1] + mp3Entry![2]), mp3Payload);

  assert.equal(mimeFromCode(webpEntry![3]), 'image/webp');
  assert.equal(webpEntry![4], 0);
  assert.deepEqual(first.subarray(decoded.payloadStart + webpEntry![1], decoded.payloadStart + webpEntry![1] + webpEntry![2]), webpPayload);

  assert.equal(mimeFromCode(jsonEntry![3]), 'application/json; charset=utf-8');
  assert.equal(jsonEntry![4], 1);
  assert.deepEqual(first.subarray(decoded.payloadStart + jsonEntry![1], decoded.payloadStart + jsonEntry![1] + jsonEntry![2]), new Uint8Array(jsonPayload));

  // Header-only buffer slice also decodes cleanly
  const headerOnly = first.subarray(0, decoded.payloadStart);
  const headerDecoded = decodeInpkHeader(headerOnly, first.byteLength);
  assert.deepEqual(headerDecoded.entries, decoded.entries);
});

test('INPK v1 rejects corrupted magic, version, truncated header, and out-of-bounds entries', () => {
  const valid = encodeInpk([{ path: 'content/a.json', bytes: new Uint8Array([1, 2, 3, 4]), gzip: 0 }]);

  // Bad magic
  const badMagic = valid.slice();
  badMagic[0] = 0x58;
  assert.throws(() => decodeInpkHeader(badMagic, badMagic.byteLength), /魔数无效/);

  // Bad version
  const badVersion = valid.slice();
  new DataView(badVersion.buffer).setUint32(4, 2, true);
  assert.throws(() => decodeInpkHeader(badVersion, badVersion.byteLength), /不支持的 INPK 版本/);

  // Truncated prefix
  assert.throws(() => readInpkPrefix(valid.subarray(0, 8)), /文件头过短/);

  // Truncated header
  const prefix = readInpkPrefix(valid);
  assert.throws(() => decodeInpkHeader(valid.subarray(0, prefix.payloadStart - 1)), /头部被截断/);

  // Out-of-bounds payload length against totalPackBytes
  assert.throws(() => decodeInpkHeader(valid, valid.byteLength - 1), /条目越界/);

  // Duplicate path rejection on encode
  assert.throws(() => encodeInpk([
    { path: 'assets/a.webp', bytes: new Uint8Array([1]), gzip: 0 },
    { path: 'assets/a.webp', bytes: new Uint8Array([2]), gzip: 0 },
  ]), /路径重复/);

  // Unsafe path rejection
  assert.throws(() => encodeInpk([
    { path: '../escape.json', bytes: new Uint8Array([1]), gzip: 0 },
  ]), /不能包含/);

  // Invalid mime code inside header JSON
  const badHeaderJson = new TextEncoder().encode(JSON.stringify([['content/a.json', 0, 1, MIME_TABLE.length + 5, 0]]));
  const crafted = new Uint8Array(12 + badHeaderJson.byteLength + 1);
  crafted.set([0x49, 0x4e, 0x50, 0x4b], 0);
  new DataView(crafted.buffer).setUint32(4, 1, true);
  new DataView(crafted.buffer).setUint32(8, badHeaderJson.byteLength, true);
  crafted.set(badHeaderJson, 12);
  assert.throws(() => decodeInpkHeader(crafted, crafted.byteLength), /MIME 编码无效/);
});

test('MIME helpers and manifest validator enforce strict contracts', () => {
  assert.equal(mimeFromCode(mimeCodeForPath('assets/maps/x/ground.webp')), 'image/webp');
  assert.equal(mimeFromCode(mimeCodeForPath('assets/maps/x/ground.png')), 'image/png');
  assert.equal(mimeFromCode(mimeCodeForPath('content/world.json')), 'application/json; charset=utf-8');
  assert.equal(mimeFromCode(mimeCodeForPath('assets/audio/bgm/BGM01.mp3')), 'audio/mpeg');
  assert.equal(mimeFromCode(mimeCodeForPath('assets/unknown.bin')), 'application/octet-stream');
  assert.equal(mimeFromCode(-1), 'application/octet-stream');
  assert.equal(shouldGzipPath('content/world.json'), true);
  assert.equal(shouldGzipPath('assets/maps/x/ground.webp'), false);
  assert.equal(shouldGzipPath('assets/audio/se/a.mp3'), false);

  const hash = '0123456789abcdef';
  const sha256 = `${hash}${'a'.repeat(48)}`;
  const manifest = parseWebPackManifest({
    schema: 1,
    buildId: '1111222233334444',
    assetVersion: 'aaaa1111bbbb2222',
    contentVersion: 'cccc3333dddd4444',
    shell: ['index.html', 'bundles/app.js'],
    packs: [{
      id: 'core-content',
      tier: 'core',
      file: `_packs/core-content-${hash}.inpk`,
      hash,
      sha256,
      bytes: 128,
      fileCount: 2,
    }],
  });
  assert.equal(manifest.packs.length, 1);

  // Reject mismatched hash prefix
  assert.throws(() => parseWebPackManifest({
    ...manifest,
    packs: [{ ...manifest.packs[0]!, sha256: 'f'.repeat(64) }],
  }), /hash 与 sha256 不一致/);

  // Reject wrong file path
  assert.throws(() => parseWebPackManifest({
    ...manifest,
    packs: [{ ...manifest.packs[0]!, file: '_packs/other.inpk' }],
  }), /file 路径无效/);

  // Reject bad schema
  assert.throws(() => parseWebPackManifest({ ...manifest, schema: 2 }), /schema/);

  // ActivePackIndex validation
  assert.equal(isValidActivePackIndex({
    key: 'active-index',
    buildId: '1111222233334444',
    assetVersion: 'aaaa1111bbbb2222',
    contentVersion: 'cccc3333dddd4444',
    packHashes: [hash],
    files: { 'content/a.json': [hash, 0, 10, 1, 1] },
  }), true);
  assert.equal(isValidActivePackIndex({ key: 'active-index', buildId: 'bad' }), false);
});
