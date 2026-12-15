import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { decodeInpkHeader, mimeFromCode, parseWebPackManifest } from '../src/application/web-pack-format.ts';
import { buildWebPacks, deterministicGzip } from '../tools/build-web-packs.ts';

async function writeFixtureFile(rootDir: string, relPath: string, content: string | Uint8Array): Promise<void> {
  const full = path.join(rootDir, ...relPath.split('/'));
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, content);
}

async function createSampleDist(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'inoita-web-packs-test-'));
  // Excluded artifacts
  await writeFixtureFile(dir, '.build-meta.json', '{"schema":1}\n');
  await writeFixtureFile(dir, 'update/latest.json', '{"schema":1}\n');
  await writeFixtureFile(dir, 'sw.js', '/* sw */');
  // Shell files
  await writeFixtureFile(dir, 'index.html', '<!doctype html><html></html>');
  await writeFixtureFile(dir, 'diagnostics.js', 'window.storyDiagnostics={};');
  await writeFixtureFile(dir, 'manifest.webmanifest', '{"name":"test"}');
  await writeFixtureFile(dir, 'bundles/index-abc123.js', 'console.log(1);');
  // Content files
  await writeFixtureFile(dir, 'content-manifest.json', JSON.stringify({ schema: 1, contentVersion: 'bbbb2222cccc3333', required: {} }));
  await writeFixtureFile(dir, 'content/battle.json', JSON.stringify({ version: 1, classes: [] }));
  await writeFixtureFile(dir, 'content/maps/town.json', JSON.stringify({ id: 'town', ground: 'assets/maps/town/ground.webp' }));
  await writeFixtureFile(dir, 'content/wardrobe/poses/idle.json', JSON.stringify({ frameRate: 8, frames: [] }));
  // Asset files across buckets
  await writeFixtureFile(dir, 'assets/ui/title-menu/logo.png', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2]));
  await writeFixtureFile(dir, 'assets/ui/loading-background.webp', new Uint8Array([0x52, 0x49, 0x46, 0x46, 3, 4]));
  await writeFixtureFile(dir, 'assets/portraits/hero.png', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 5, 6]));
  await writeFixtureFile(dir, 'assets/ui/controls/pad.png', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 7, 8]));
  await writeFixtureFile(dir, 'assets/character-atlas/c0.webp', new Uint8Array([0x52, 0x49, 0x46, 0x46, 9, 10]));
  await writeFixtureFile(dir, 'assets/character-atlas/c0.json', JSON.stringify({ frames: {} }));
  await writeFixtureFile(dir, 'assets/effect-atlas/e0.webp', new Uint8Array([0x52, 0x49, 0x46, 0x46, 11, 12]));
  await writeFixtureFile(dir, 'assets/audio/se/hit.mp3', new Uint8Array([0xff, 0xfb, 0x90, 0x00]));
  await writeFixtureFile(dir, 'assets/audio/bgm/BGM01.mp3', new Uint8Array([0xff, 0xfb, 0x90, 0x01]));
  await writeFixtureFile(dir, 'assets/maps/town/ground.webp', new Uint8Array([0x52, 0x49, 0x46, 0x46, 13, 14]));
  await writeFixtureFile(dir, 'assets/maps/forest/ground.webp', new Uint8Array([0x52, 0x49, 0x46, 0x46, 15, 16]));
  await writeFixtureFile(dir, 'assets/challenge/maps/town/ground.webp', new Uint8Array([0x52, 0x49, 0x46, 0x46, 17, 18]));
  return dir;
}

const META = {
  buildId: '1111222233334444',
  assetVersion: 'aaaa1111bbbb2222',
  contentVersion: 'cccc3333dddd4444',
};

test('deterministicGzip zeroes mtime and normalizes OS header byte', () => {
  const input = new TextEncoder().encode('{"deterministic":true,"items":[1,2,3]}');
  const first = deterministicGzip(input);
  const second = deterministicGzip(input);
  assert.deepEqual(first, second);
  assert.equal(first[4], 0);
  assert.equal(first[5], 0);
  assert.equal(first[6], 0);
  assert.equal(first[7], 0);
  assert.equal(first[9], 3);
  assert.deepEqual(new Uint8Array(gunzipSync(first)), input);
});

test('buildWebPacks covers 100% of runtime files, excludes update/meta/sw, and verifies SHA-256 + payloads', async t => {
  const dir = await createSampleDist();
  t.after(() => fs.rm(dir, { recursive: true, force: true }));

  const result = await buildWebPacks(dir, META);
  assert.deepEqual(result.shell, [
    'bundles/index-abc123.js',
    'diagnostics.js',
    'index.html',
    'manifest.webmanifest',
  ]);
  assert.equal(result.totalFiles, 16);

  const manifestRaw = JSON.parse(await fs.readFile(path.join(dir, '_packs', 'manifest.json'), 'utf8')) as unknown;
  const manifest = parseWebPackManifest(manifestRaw);
  assert.equal(manifest.buildId, META.buildId);
  assert.equal(manifest.packs.reduce((sum, pack) => sum + pack.fileCount, 0), 16);

  const seenPaths = new Set<string>();
  const packByPath = new Map<string, string>();
  for (const descriptor of manifest.packs) {
    const bytes = new Uint8Array(await fs.readFile(path.join(dir, ...descriptor.file.split('/'))));
    assert.equal(bytes.byteLength, descriptor.bytes);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    assert.equal(sha256, descriptor.sha256);
    assert.equal(sha256.slice(0, 16), descriptor.hash);

    const decoded = decodeInpkHeader(bytes, bytes.byteLength);
    assert.equal(decoded.entries.length, descriptor.fileCount);
    for (const [entryPath, offset, length, mimeCode, gzip] of decoded.entries) {
      assert.equal(seenPaths.has(entryPath), false, `重复条目：${entryPath}`);
      seenPaths.add(entryPath);
      packByPath.set(entryPath, descriptor.id);
      assert.ok(!entryPath.startsWith('update/'));
      assert.ok(!entryPath.startsWith('_packs/'));
      assert.notEqual(entryPath, '.build-meta.json');
      assert.notEqual(entryPath, 'sw.js');

      const slice = bytes.subarray(decoded.payloadStart + offset, decoded.payloadStart + offset + length);
      const original = new Uint8Array(await fs.readFile(path.join(dir, ...entryPath.split('/'))));
      if (gzip === 1) {
        assert.equal(mimeFromCode(mimeCode), 'application/json; charset=utf-8');
        assert.deepEqual(new Uint8Array(gunzipSync(slice)), original);
      } else {
        assert.deepEqual(slice, original);
      }
    }
  }
  assert.equal(seenPaths.size, 16);
  assert.equal(seenPaths.has('content-manifest.json'), true);
  assert.equal(
    packByPath.get('assets/challenge/maps/town/ground.webp'),
    packByPath.get('assets/maps/town/ground.webp'),
    '同一地图的原图与覆盖贴图应进入同一个地图资源包',
  );
});

test('buildWebPacks is deterministic across rebuilds and isolates a single-file edit to one pack', async t => {
  const dir = await createSampleDist();
  t.after(() => fs.rm(dir, { recursive: true, force: true }));

  const first = await buildWebPacks(dir, META);
  const second = await buildWebPacks(dir, META);
  assert.deepEqual(second.manifest, first.manifest, '未修改输入时重建必须产出完全一致的清单与哈希');

  // Edit only one core-content JSON file
  await writeFixtureFile(dir, 'content/battle.json', JSON.stringify({ version: 1, classes: ['knight'] }));
  const third = await buildWebPacks(dir, META);

  const firstMap = new Map(first.packs.map(pack => [pack.id, pack.hash]));
  const changed = third.packs.filter(pack => firstMap.get(pack.id) !== pack.hash).map(pack => pack.id);
  assert.deepEqual(changed, ['core-content'], '单文件改动应仅使对应资源包哈希变化');
});

test('buildWebPacks dynamically splits large map art into multiple <= 5.5 MiB buckets', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'inoita-web-packs-maps-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));

  // Create 12 distinct maps of 1 MiB each (12 MiB total -> must split into >= 3 buckets <= 5.5 MiB)
  const chunk = new Uint8Array(1024 * 1024);
  for (let i = 0; i < 12; i += 1) {
    chunk[0] = i;
    await writeFixtureFile(dir, `assets/maps/map-${String(i).padStart(2, '0')}/ground.png`, chunk);
  }
  const result = await buildWebPacks(dir, META);
  const mapPacks = result.packs.filter(pack => pack.id.startsWith('maps-art-'));
  assert.ok(mapPacks.length >= 3, `期望拆为至少 3 个地图资源包，实际 ${mapPacks.length}`);
  assert.equal(mapPacks.every(pack => pack.tier === 'world'), true);
  assert.equal(mapPacks.reduce((sum, pack) => sum + pack.fileCount, 0), 12);
  for (const pack of mapPacks) {
    assert.ok(pack.bytes <= 5.6 * 1024 * 1024, `${pack.id} 超过 5.6 MiB: ${pack.bytes}`);
  }
});
