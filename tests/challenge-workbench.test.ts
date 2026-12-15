import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import {
  CHALLENGE_PREVIEW_ENTRIES,
  challengeEntriesForMap,
  challengePreviewEntry,
  featureOrigin,
  focusCrop,
  groupExitClusters,
  pointInTriggerRect,
} from '../tools/warrior-viewer/challenge-model.ts';
import { CHALLENGE_MAP_PATCHES } from '../tools/paint-challenge-maps.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function mapDocument(mapId: string): {
  columns: number;
  rows: number;
  blocked: boolean[];
  water: number[];
  exits: { x: number; y: number; width: number; height: number }[];
} {
  const file = path.join(ROOT, 'public', 'content', 'maps', `${mapId}.json`);
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as {
    columns: number;
    rows: number;
    blocked: boolean[];
    water?: number[];
    exits?: { x: number; y: number; width: number; height: number }[];
  };
  return {
    columns: parsed.columns,
    rows: parsed.rows,
    blocked: parsed.blocked,
    water: parsed.water ?? [],
    exits: parsed.exits ?? [],
  };
}

test('挑战模式出口目录编号唯一、触发格与落点干燥可走、落点在触发区外且远离现有出口与同图兄弟出口', () => {
  assert.ok(CHALLENGE_PREVIEW_ENTRIES.length >= 2);
  const entryIds = new Set(CHALLENGE_PREVIEW_ENTRIES.map(entry => entry.id));
  assert.equal(entryIds.size, CHALLENGE_PREVIEW_ENTRIES.length);

  const uniqueMapIds = [...new Set(CHALLENGE_PREVIEW_ENTRIES.map(entry => entry.mapId))];
  assert.deepEqual(
    CHALLENGE_MAP_PATCHES.map(patch => patch.mapId),
    uniqueMapIds,
  );

  for (const entry of CHALLENGE_PREVIEW_ENTRIES) {
    assert.equal(challengePreviewEntry(entry.id), entry);
    const map = mapDocument(entry.mapId);
    const width = map.columns * 16;
    const height = map.rows * 16;
    const waterSet = new Set(map.water);
    assert.ok(entry.trigger.x >= 0 && entry.trigger.y >= 0, `${entry.id} ${entry.mapId} 触发区越界`);
    assert.ok(entry.trigger.x + entry.trigger.width <= width, `${entry.id} ${entry.mapId} 触发区超宽`);
    assert.ok(entry.trigger.y + entry.trigger.height <= height, `${entry.id} ${entry.mapId} 触发区超高`);

    const existing = new Set<string>();
    for (const exit of map.exits) {
      for (let dx = 0; dx < exit.width / 16; dx++) {
        for (let dy = 0; dy < exit.height / 16; dy++) {
          existing.add(`${exit.x / 16 + dx},${exit.y / 16 + dy}`);
        }
      }
    }
    const existingCells = [...existing].map(key => key.split(',').map(Number) as [number, number]);
    const siblings = challengeEntriesForMap(entry.mapId).filter(other => other.id !== entry.id);
    const siblingCells: { id: string; x: number; y: number }[] = [];
    for (const sibling of siblings) {
      for (let px = sibling.trigger.x; px < sibling.trigger.x + sibling.trigger.width; px += 16) {
        for (let py = sibling.trigger.y; py < sibling.trigger.y + sibling.trigger.height; py += 16) {
          siblingCells.push({ id: sibling.id, x: px / 16, y: py / 16 });
        }
      }
    }

    for (let px = entry.trigger.x; px < entry.trigger.x + entry.trigger.width; px += 16) {
      for (let py = entry.trigger.y; py < entry.trigger.y + entry.trigger.height; py += 16) {
        const cellX = px / 16;
        const cellY = py / 16;
        const tileIndex = cellY * map.columns + cellX;
        assert.equal(map.blocked[tileIndex], false, `${entry.id} ${entry.mapId} 触发格不可走 (${cellX},${cellY})`);
        assert.equal(waterSet.has(tileIndex), false, `${entry.id} ${entry.mapId} 触发格落在水格上 (${cellX},${cellY})`);
        assert.equal(existing.has(`${cellX},${cellY}`), false, `${entry.id} ${entry.mapId} 触发格与现有出口重叠`);
        for (const [exitX, exitY] of existingCells) {
          const distance = Math.max(Math.abs(cellX - exitX), Math.abs(cellY - exitY));
          assert.ok(distance >= 3, `${entry.id} ${entry.mapId} 新触发格离现有出口太近 (${cellX},${cellY}) ↔ (${exitX},${exitY})`);
        }
        for (const sib of siblingCells) {
          const distance = Math.max(Math.abs(cellX - sib.x), Math.abs(cellY - sib.y));
          assert.ok(distance >= 3, `${entry.id} 与同图出口 ${sib.id} 间距过近`);
        }
      }
    }

    const spawnX = Math.floor(entry.spawn.x / 16);
    const spawnY = Math.floor(entry.spawn.y / 16);
    assert.ok(spawnX >= 0 && spawnX < map.columns && spawnY >= 0 && spawnY < map.rows, `${entry.id} 落点越界`);
    const spawnIndex = spawnY * map.columns + spawnX;
    assert.equal(map.blocked[spawnIndex], false, `${entry.id} ${entry.mapId} 落点不可走`);
    assert.equal(waterSet.has(spawnIndex), false, `${entry.id} ${entry.mapId} 落点落在水格上 (${spawnX},${spawnY})`);
    assert.equal(
      pointInTriggerRect(entry.spawn, entry.trigger),
      false,
      `${entry.id} 落点 (${entry.spawn.x},${entry.spawn.y}) 不得落在触发区内`,
    );
    for (const sibling of siblings) {
      assert.equal(
        pointInTriggerRect(entry.spawn, sibling.trigger),
        false,
        `${entry.id} 落点不得落在同图出口 ${sibling.id} 触发区内`,
      );
    }
  }
});

test('所有已登记地图都生成了尺寸一致且有实际像素变化的挑战模式覆盖贴图', async () => {
  const checkedMaps = new Set<string>();
  for (const entry of CHALLENGE_PREVIEW_ENTRIES) {
    if (checkedMaps.has(entry.mapId)) continue;
    checkedMaps.add(entry.mapId);
    const mapEntries = challengeEntriesForMap(entry.mapId);
    const expectsCanopy = mapEntries.some(item => item.canopyChanged === true);
    for (const fileName of ['ground.webp', 'canopy.webp']) {
      const original = path.join(ROOT, 'public', 'assets', 'maps', entry.mapId, fileName);
      const variant = path.join(ROOT, 'public', 'assets', 'challenge', 'maps', entry.mapId, fileName);
      assert.ok(fs.existsSync(original), `缺少原图 ${original}`);
      assert.ok(fs.existsSync(variant), `缺少覆盖贴图 ${variant}`);
      const [originalMeta, variantMeta] = await Promise.all([sharp(original).metadata(), sharp(variant).metadata()]);
      assert.equal(variantMeta.width, originalMeta.width, `${entry.mapId}/${fileName} 宽度不一致`);
      assert.equal(variantMeta.height, originalMeta.height, `${entry.mapId}/${fileName} 高度不一致`);
      if (fileName === 'ground.webp' || (fileName === 'canopy.webp' && expectsCanopy)) {
        const [originalBytes, variantBytes] = await Promise.all([fs.promises.readFile(original), fs.promises.readFile(variant)]);
        assert.ok(!originalBytes.equals(variantBytes), `${entry.mapId}/${fileName} 覆盖贴图未发生变化`);
      }
    }
  }
});

test('聚焦视野保持画布宽高比并夹在地图内', () => {
  const aspect = 960 / 600;
  for (const entry of CHALLENGE_PREVIEW_ENTRIES) {
    const map = mapDocument(entry.mapId);
    const crop = focusCrop(map.columns * 16, map.rows * 16, entry.trigger, aspect);
    assert.ok(crop.x >= 0 && crop.y >= 0);
    assert.ok(crop.x + crop.width <= map.columns * 16 + 1e-6);
    assert.ok(crop.y + crop.height <= map.rows * 16 + 1e-6);
    assert.ok(Math.abs(crop.width / crop.height - aspect) < 0.02, `${entry.id} 视野比例失真`);
  }
});

test('景物定位、触发包含判定与原出口聚类遵循渲染规则', () => {
  assert.deepEqual(
    featureOrigin({ texture: 'a', x: 100, y: 80, offsetX: 10, offsetY: 20, width: 32, flip: false, blend: 'normal' }),
    { x: 90, y: 60 },
  );
  assert.deepEqual(
    featureOrigin({ texture: 'a', x: 100, y: 80, offsetX: 10, offsetY: 20, width: 32, flip: true, blend: 'normal' }),
    { x: 78, y: 60 },
  );
  assert.equal(pointInTriggerRect({ x: 32, y: 16 }, { x: 32, y: 16, width: 32, height: 32 }), true);
  assert.equal(pointInTriggerRect({ x: 64, y: 16 }, { x: 32, y: 16, width: 32, height: 32 }), false);

  const clusters = groupExitClusters([
    { x: 112, y: 0, width: 16, height: 16 },
    { x: 128, y: 0, width: 16, height: 16 },
    { x: 0, y: 320, width: 16, height: 16 },
  ]);
  assert.equal(clusters.length, 2);
  assert.deepEqual(clusters[0]!.bounds, { x: 112, y: 0, width: 32, height: 16 });
  assert.deepEqual(clusters[1]!.bounds, { x: 0, y: 320, width: 16, height: 16 });
});
