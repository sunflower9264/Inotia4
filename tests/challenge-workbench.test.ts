import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import {
  CHALLENGE_PREVIEW_ENTRIES,
  challengeEntriesForMap,
  challengeOppositeEntry,
  challengePreviewEntry,
  featureOrigin,
  focusCrop,
  groupExitClusters,
  pointInTriggerRect,
  type ChallengeTriggerRect,
} from '../tools/warrior-viewer/challenge-model.ts';
import { CHALLENGE_MAP_PATCHES } from '../tools/paint-challenge-maps.ts';
import type { Campaign } from '../src/domain/campaign.ts';
import type { MapExit } from '../src/domain/content.ts';
import { evaluateStoryCondition } from '../src/domain/story-condition.ts';
import { CHALLENGE_OVERLAY_MAP_IDS } from '../src/rendering/challenge-overlays.ts';
import { WorldTriggerCoordinator } from '../src/scenes/world-triggers.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TILE = 16;

const STORY_ONLY_STAGE_MAPS = new Set<string>([
  'leap-gate-district-a474941a',
  'reminiscence-map-b3c7c620',
  'snowfield-forest-81c8d4d0',
  'space-of-despair-d3eec6ed',
  'dark-space-b5a13a13',
]);

interface MapDoc {
  id: string;
  columns: number;
  rows: number;
  blocked: boolean[];
  water: number[];
  exits: MapExit[];
  entities: { id: string; x: number; y: number }[];
}

function mapDocument(mapId: string): MapDoc {
  const file = path.join(ROOT, 'public', 'content', 'maps', `${mapId}.json`);
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as {
    id: string;
    columns: number;
    rows: number;
    blocked: boolean[];
    water?: number[];
    exits?: MapExit[];
    entities?: { id: string; x: number; y: number }[];
  };
  return {
    id: parsed.id,
    columns: parsed.columns,
    rows: parsed.rows,
    blocked: parsed.blocked,
    water: parsed.water ?? [],
    exits: parsed.exits ?? [],
    entities: (parsed.entities ?? []).map(entity => ({ id: entity.id, x: entity.x, y: entity.y })),
  };
}

const WALL_DIRECTION = { 上: 'north', 下: 'south', 左: 'west', 右: 'east' } as const;
const INWARD_FACING = { 上: 'south', 下: 'north', 左: 'east', 右: 'west' } as const;

function footTilesFit(map: MapDoc, spawn: { x: number; y: number }): boolean {
  const water = new Set(map.water);
  const left = Math.floor((spawn.x - TILE / 2) / TILE);
  const right = Math.floor((spawn.x + TILE / 2 - 1e-7) / TILE);
  const top = Math.floor((spawn.y - TILE / 2) / TILE);
  const bottom = Math.floor((spawn.y + TILE / 2 - 1e-7) / TILE);
  for (let row = top; row <= bottom; row++) {
    for (let col = left; col <= right; col++) {
      if (col < 0 || row < 0 || col >= map.columns || row >= map.rows) return false;
      const index = row * map.columns + col;
      if (map.blocked[index] || water.has(index)) return false;
    }
  }
  return true;
}

function bfsWalkableFrom(map: MapDoc, seeds: readonly [number, number][]): Set<number> {
  const waterSet = new Set(map.water);
  const visited = new Set<number>();
  const queue: [number, number][] = [];
  for (const [col, row] of seeds) {
    if (col < 0 || col >= map.columns || row < 0 || row >= map.rows) continue;
    const idx = row * map.columns + col;
    if (map.blocked[idx] !== false || waterSet.has(idx) || visited.has(idx)) continue;
    visited.add(idx);
    queue.push([col, row]);
  }
  const dirs: readonly [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  while (queue.length > 0) {
    const [col, row] = queue.shift()!;
    for (const [dc, dr] of dirs) {
      const nc = col + dc;
      const nr = row + dr;
      if (nc < 0 || nc >= map.columns || nr < 0 || nr >= map.rows) continue;
      const idx = nr * map.columns + nc;
      if (visited.has(idx) || map.blocked[idx] !== false || waterSet.has(idx)) continue;
      visited.add(idx);
      queue.push([nc, nr]);
    }
  }
  return visited;
}

function rectTileSeeds(rect: ChallengeTriggerRect): [number, number][] {
  const out: [number, number][] = [];
  for (let px = rect.x; px < rect.x + rect.width; px += TILE) {
    for (let py = rect.y; py < rect.y + rect.height; py += TILE) {
      out.push([Math.floor(px / TILE), Math.floor(py / TILE)]);
    }
  }
  return out;
}

test('挑战模式全图 49 扇出口（43 张图）编号唯一、双向配对对称、干燥可走、远离原出口与兄弟出口且同图路径可达', () => {
  assert.equal(CHALLENGE_PREVIEW_ENTRIES.length, 49);
  const entryIds = new Set(CHALLENGE_PREVIEW_ENTRIES.map(entry => entry.id));
  assert.equal(entryIds.size, 49);

  const uniqueMapIds = [...new Set(CHALLENGE_PREVIEW_ENTRIES.map(entry => entry.mapId))];
  assert.equal(uniqueMapIds.length, 43);
  assert.deepEqual(
    CHALLENGE_MAP_PATCHES.map(patch => patch.mapId),
    uniqueMapIds,
  );

  for (const entry of CHALLENGE_PREVIEW_ENTRIES) {
    assert.equal(challengePreviewEntry(entry.id), entry);
    if (entry.id.endsWith('A') || entry.id.endsWith('B')) {
      const opposite = challengeOppositeEntry(entry);
      assert.ok(opposite, `${entry.id} 缺少对端出口`);
      assert.equal(opposite.mapId, entry.targetMapId, `${entry.id} 对端 mapId 不匹配`);
      assert.equal(opposite.targetMapId, entry.mapId, `${entry.id} 反向 targetMapId 不匹配`);
    }

    const map = mapDocument(entry.mapId);
    const width = map.columns * TILE;
    const height = map.rows * TILE;
    const waterSet = new Set(map.water);
    assert.ok(entry.trigger.x >= 0 && entry.trigger.y >= 0, `${entry.id} ${entry.mapId} 触发区越界`);
    assert.ok(entry.trigger.x + entry.trigger.width <= width, `${entry.id} ${entry.mapId} 触发区超宽`);
    assert.ok(entry.trigger.y + entry.trigger.height <= height, `${entry.id} ${entry.mapId} 触发区超高`);

    const existing = new Set<string>();
    const existingSeeds: [number, number][] = [];
    for (const exit of map.exits) {
      if (exit.id && entryIds.has(exit.id)) continue;
      for (const [cx, cy] of rectTileSeeds(exit)) {
        existing.add(`${cx},${cy}`);
        existingSeeds.push([cx, cy]);
      }
    }
    const existingCells = [...existing].map(key => key.split(',').map(Number) as [number, number]);
    const siblings = challengeEntriesForMap(entry.mapId).filter(other => other.id !== entry.id);
    const siblingCells: { id: string; x: number; y: number }[] = [];
    for (const sibling of siblings) {
      for (const [cx, cy] of rectTileSeeds(sibling.trigger)) {
        siblingCells.push({ id: sibling.id, x: cx, y: cy });
      }
    }

    for (const [cellX, cellY] of rectTileSeeds(entry.trigger)) {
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

    const spawnX = Math.floor(entry.spawn.x / TILE);
    const spawnY = Math.floor(entry.spawn.y / TILE);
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

    const reachableFromSpawn = bfsWalkableFrom(map, [[spawnX, spawnY]]);
    for (const [cellX, cellY] of rectTileSeeds(entry.trigger)) {
      assert.ok(
        reachableFromSpawn.has(cellY * map.columns + cellX),
        `${entry.id} ${entry.mapId} 落点无法走到自身触发格 (${cellX},${cellY})`,
      );
    }
    if (existingSeeds.length > 0) {
      const reachesAnyExit = existingSeeds.some(([ex, ey]) => {
        for (const [dc, dr] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const nc = ex + dc;
          const nr = ey + dr;
          if (nc >= 0 && nc < map.columns && nr >= 0 && nr < map.rows && reachableFromSpawn.has(nr * map.columns + nc)) {
            return true;
          }
        }
        return false;
      });
      assert.ok(reachesAnyExit, `${entry.id} ${entry.mapId} 新出口位于与原出口不连通的孤立地面`);
    }
    for (const sibling of siblings) {
      const sibSpawnX = Math.floor(sibling.spawn.x / TILE);
      const sibSpawnY = Math.floor(sibling.spawn.y / TILE);
      assert.ok(
        reachableFromSpawn.has(sibSpawnY * map.columns + sibSpawnX),
        `${entry.id} 与同图兄弟出口 ${sibling.id} 之间不可步行连通`,
      );
    }
  }
});

test('43 张覆盖贴图地图与 49 扇新出口已写入运行时内容并受主线完成门槛门控', () => {
  const uniqueMapIds = [...new Set(CHALLENGE_PREVIEW_ENTRIES.map(entry => entry.mapId))].sort();
  assert.deepEqual([...CHALLENGE_OVERLAY_MAP_IDS].sort(), uniqueMapIds);
  const campaign = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'public', 'content', 'campaign.json'), 'utf8'),
  ) as Campaign;
  const rules = new Map((campaign.exitRules ?? []).map(rule => [`${rule.map}\0${rule.id}`, rule]));
  for (const entry of CHALLENGE_PREVIEW_ENTRIES) {
    const exit = mapDocument(entry.mapId).exits.find(candidate => candidate.id === entry.id);
    assert.ok(exit, `${entry.id} 未写入 ${entry.mapId} 的出口列表`);
    const paired = entry.id.endsWith('A') || entry.id.endsWith('B');
    const opposite = paired ? challengeOppositeEntry(entry) : undefined;
    if (paired) assert.ok(opposite, `${entry.id} 缺少对端出口`);
    const arrivalSpawn = opposite ? opposite.spawn : entry.arrival?.spawn;
    const arrivalFacing = opposite ? INWARD_FACING[opposite.wall] : entry.arrival?.facing;
    assert.ok(arrivalSpawn && arrivalFacing, `${entry.id} 缺少目标地图落点`);
    assert.deepEqual(
      { x: exit.x, y: exit.y, width: exit.width, height: exit.height, destination: exit.destination, spawn: exit.spawn, facing: exit.facing, exitFacing: exit.exitFacing },
      {
        x: entry.trigger.x,
        y: entry.trigger.y,
        width: entry.trigger.width,
        height: entry.trigger.height,
        destination: entry.targetMapId,
        spawn: arrivalSpawn,
        facing: arrivalFacing,
        exitFacing: WALL_DIRECTION[entry.wall],
      },
      `${entry.id} 出口几何、目标落点或朝向与目录不一致`,
    );
    const target = mapDocument(entry.targetMapId);
    assert.ok(footTilesFit(target, exit.spawn), `${entry.id} 目标地图落点不可站立或越界`);
    const rule = rules.get(`${entry.mapId}\0${entry.id}`);
    assert.ok(rule, `${entry.id} 缺少主线完成门槛规则`);
    assert.deepEqual(rule.condition, { type: 'quest', quest: 'quest-453', status: 'settled' });
  }
});

test('新出口在主线终章任务交付前不可用，交付后放行', () => {
  const campaign = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'public', 'content', 'campaign.json'), 'utf8'),
  ) as Campaign;
  const exit = mapDocument('shadow-forest-west').exits.find(candidate => candidate.id === 'L01A');
  assert.ok(exit, '缺少 L01A 出口');
  assert.ok(campaign.exitRules?.some(entry => entry.id === 'L01A'), '缺少 L01A 出口规则');
  const coordinator = new WorldTriggerCoordinator();
  const sessionWith = (
    status: 'available' | 'active' | 'completed',
    completedCycles: Record<string, number> = {},
  ) => ({
    storyWorld: { exitEnabled: () => true },
    evaluateCondition: (condition: Parameters<typeof evaluateStoryCondition>[0]) =>
      evaluateStoryCondition(condition, {
        questStatus: () => status,
        questCompletedCycles: id => completedCycles[id] ?? 0,
        eventStatus: () => 'idle',
        choice: () => undefined,
        flag: () => false,
        world: () => undefined,
      }),
  });
  const exitAvailableWith = (
    status: 'available' | 'active' | 'completed',
    completedCycles: Record<string, number> = {},
  ) =>
    coordinator.exitAvailable(
      { id: 'shadow-forest-west' },
      exit,
      sessionWith(status, completedCycles) as unknown as Parameters<WorldTriggerCoordinator['exitAvailable']>[2],
      campaign,
    );
  assert.equal(exitAvailableWith('active'), false, '主线未完成时新出口不得触发');
  assert.equal(exitAvailableWith('completed'), true, '主线完成后新出口应当放行');
  assert.equal(exitAvailableWith('available', { 'quest-453': 0 }), false, '未结算过终章任务且状态为 available 时不得触发');
  assert.equal(exitAvailableWith('available', { 'quest-453': 1 }), true, '已结算过终章任务即使重置为 available 仍应放行');
});

test('49 扇挑战模式出口与原出口共同保证全部 382 张有效地图从黑暗骑士团营地双向可达', () => {
  const mapDir = path.join(ROOT, 'public', 'content', 'maps');
  const campaignText = fs.readFileSync(path.join(ROOT, 'public', 'content', 'campaign.json'), 'utf8');
  const allMaps = new Map<string, MapDoc>();
  for (const file of fs.readdirSync(mapDir)) {
    if (!file.endsWith('.json')) continue;
    const id = file.slice(0, -5);
    allMaps.set(id, mapDocument(id));
  }

  const incomingCount = new Map<string, number>();
  for (const doc of allMaps.values()) {
    for (const exit of doc.exits) {
      incomingCount.set(exit.destination, (incomingCount.get(exit.destination) ?? 0) + 1);
    }
  }

  const playableIds = new Set<string>();
  for (const [id, doc] of allMaps) {
    if (STORY_ONLY_STAGE_MAPS.has(id)) continue;
    const hasExit = doc.exits.length > 0;
    const hasIncoming = (incomingCount.get(id) ?? 0) > 0;
    const inCampaign = campaignText.includes(`"${id}"`);
    if (hasExit || hasIncoming || inCampaign) playableIds.add(id);
  }
  assert.equal(playableIds.size, 382);

  const forward = new Map<string, Set<string>>();
  const reverse = new Map<string, Set<string>>();
  for (const id of playableIds) {
    forward.set(id, new Set());
    reverse.set(id, new Set());
  }
  const addEdge = (from: string, to: string): void => {
    if (!playableIds.has(from) || !playableIds.has(to)) return;
    forward.get(from)!.add(to);
    reverse.get(to)!.add(from);
  };
  for (const id of playableIds) {
    for (const exit of allMaps.get(id)!.exits) {
      addEdge(id, exit.destination);
    }
  }
  for (const entry of CHALLENGE_PREVIEW_ENTRIES) {
    assert.ok(playableIds.has(entry.mapId), `${entry.id} 源图不在 382 有效图内：${entry.mapId}`);
    assert.ok(playableIds.has(entry.targetMapId), `${entry.id} 目标图不在 382 有效图内：${entry.targetMapId}`);
    addEdge(entry.mapId, entry.targetMapId);
  }

  const bfsGraph = (adj: ReadonlyMap<string, ReadonlySet<string>>, start: string): Set<string> => {
    const visited = new Set<string>([start]);
    const queue = [start];
    while (queue.length > 0) {
      const current = queue.shift()!;
      for (const next of adj.get(current) ?? []) {
        if (!visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }
    return visited;
  };

  const fwdReach = bfsGraph(forward, 'shadow-camp');
  const revReach = bfsGraph(reverse, 'shadow-camp');
  assert.equal(fwdReach.size, 382, `正向不可达：${[...playableIds].filter(id => !fwdReach.has(id)).join(', ')}`);
  assert.equal(revReach.size, 382, `反向不可达：${[...playableIds].filter(id => !revReach.has(id)).join(', ')}`);
});

test('全部 43 张地图都生成了尺寸一致且有实际像素变化的挑战模式覆盖贴图', async () => {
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
  assert.equal(checkedMaps.size, 43);
});

test('43 张覆盖地图新增地形碰撞与绘制配方保持同步', () => {
  const fixture = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'challenge-terrain-collision.json'), 'utf8'),
  ) as { maps: Record<string, { blockedDigest: string; blocked: number[][]; unblocked: number[][] }> };
  assert.deepEqual(Object.keys(fixture.maps).sort(), [...CHALLENGE_OVERLAY_MAP_IDS].sort());
  const campaign = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'public', 'content', 'campaign.json'), 'utf8'),
  ) as Campaign;
  const digest = (blocked: readonly boolean[]) => createHash('sha256').update(JSON.stringify(blocked)).digest('hex').slice(0, 16);
  const entityCells = (mapId: string) => {
    const map = mapDocument(mapId);
    const cells = new Set<string>([
      ...map.exits.flatMap(exit => rectTileSeeds(exit).map(([col, row]) => `${col},${row}`)),
      ...map.entities.map(entity => `${Math.floor(entity.x / TILE)},${Math.floor(entity.y / TILE)}`),
      ...campaign.placements.filter(placement => placement.map === mapId)
        .map(placement => `${Math.floor(placement.x / TILE)},${Math.floor(placement.y / TILE)}`),
      ...(campaign.mapEntryPlacements ?? []).filter(placement => placement.map === mapId)
        .map(placement => `${Math.floor(placement.x / TILE)},${Math.floor(placement.y / TILE)}`),
      ...(campaign.enemyPlacements ?? []).filter(placement => placement.map === mapId)
        .map(placement => `${Math.floor(placement.x / TILE)},${Math.floor(placement.y / TILE)}`),
    ]);
    return cells;
  };
  let changedMaps = 0;
  let changedCells = 0;
  for (const [mapId, changes] of Object.entries(fixture.maps)) {
    const map = mapDocument(mapId);
    assert.equal(digest(map.blocked), changes.blockedDigest, `${mapId} blocked 位图与基线不一致`);
    if (changes.blocked.length || changes.unblocked.length) changedMaps++;
    const occupied = entityCells(mapId);
    for (const [col, row] of changes.blocked) {
      assert.equal(map.blocked[row * map.columns + col], true, `${mapId} (${col},${row}) 新地形应为不可走`);
      assert.equal(occupied.has(`${col},${row}`), false, `${mapId} (${col},${row}) 新阻挡覆盖了出口、实体或剧情点位`);
      const cell = { x: col * TILE, y: row * TILE, width: TILE, height: TILE };
      for (const event of campaign.events) {
        if (event.map !== mapId || !event.region) continue;
        const region = event.region;
        assert.ok(
          cell.x >= region.x + region.width || region.x >= cell.x + cell.width
          || cell.y >= region.y + region.height || region.y >= cell.y + cell.height,
          `${mapId} (${col},${row}) 新阻挡覆盖了事件 ${event.id} 的触发区域`,
        );
      }
      changedCells++;
    }
    for (const [col, row] of changes.unblocked) {
      assert.equal(map.blocked[row * map.columns + col], false, `${mapId} (${col},${row}) 打通地形应可走`);
      changedCells++;
    }
  }
  assert.equal(changedMaps, 29);
  assert.equal(changedCells, 243);
});

test('聚焦视野保持画布宽高比并夹在地图内', () => {
  const aspect = 960 / 600;
  for (const entry of CHALLENGE_PREVIEW_ENTRIES) {
    const map = mapDocument(entry.mapId);
    const crop = focusCrop(map.columns * TILE, map.rows * TILE, entry.trigger, aspect);
    assert.ok(crop.x >= 0 && crop.y >= 0);
    assert.ok(crop.x + crop.width <= map.columns * TILE + 1e-6);
    assert.ok(crop.y + crop.height <= map.rows * TILE + 1e-6);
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
