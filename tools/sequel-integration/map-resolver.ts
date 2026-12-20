import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseMap } from '../../src/application/content-validation.ts';
import type { WorldIndex, WorldMap } from '../../src/domain/content.ts';
import { overlapsFootRect, type GameRectangle } from '../../src/domain/navigation.ts';
import { NavigationWorld, type NavigationShape } from '../../src/domain/navigation-world.ts';

export interface TilePoint {
  readonly x: number;
  readonly y: number;
}

interface StageLayout {
  readonly mapId: string;
  readonly center: TilePoint;
  readonly player: TilePoint;
  readonly cast: readonly TilePoint[];
}

interface EncounterLayout {
  readonly mapId: string;
  readonly playerAnchor: TilePoint;
  readonly spawns: readonly TilePoint[];
}

interface MapPlacementResolverOptions {
  readonly maps?: ReadonlyMap<string, WorldMap>;
  readonly publicDir?: string;
  readonly startPoint?: { readonly map: string; readonly x: number; readonly y: number };
}

export interface MapPlacementResolver {
  loadMap(mapId: string): WorldMap;
  getNavigation(mapId: string): NavigationWorld;
  findStageLayout(mapId: string, castCount: number): StageLayout;
  findEncounterLayout(mapId: string, spawnCount: number, playerAnchor?: TilePoint): EncounterLayout;
  findSafeNpcSpot(mapId: string, occupiedPoints?: readonly TilePoint[]): TilePoint;
}

const DEFAULT_ACTOR_SHAPE: NavigationShape = {
  collision: { x: -8, y: -8, width: 16, height: 16 },
};
const MAX_STAGE_RADIUS_PX = 128;
const EXIT_SAFETY_MARGIN_PX = 16;
const CARDINAL_STEPS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

interface WalkableTile {
  readonly col: number;
  readonly row: number;
  readonly index: number;
  readonly x: number;
  readonly y: number;
  readonly component: number;
  readonly clearOfExitsStrict: boolean;
  readonly clearOfExitsLoose: boolean;
  readonly openNeighbors: number;
}

interface ComponentSummary {
  readonly id: number;
  readonly size: number;
  readonly centroid: TilePoint;
}

interface AnalyzedMap {
  readonly map: WorldMap;
  readonly navigation: NavigationWorld;
  readonly tiles: readonly WalkableTile[];
  readonly reachableComponents: readonly number[];
  readonly componentCentroids: ReadonlyMap<number, TilePoint>;
}

function defaultPublicDir(): string {
  return path.resolve(fileURLToPath(new URL('../../public', import.meta.url)));
}

function expandRect(rect: GameRectangle, margin: number): GameRectangle {
  return {
    x: rect.x - margin,
    y: rect.y - margin,
    width: rect.width + margin * 2,
    height: rect.height + margin * 2,
  };
}

function touchesAnyExit(map: WorldMap, point: TilePoint, margin: number): boolean {
  for (const exit of map.exits) {
    const rect = margin > 0 ? expandRect(exit, margin) : exit;
    if (overlapsFootRect(point, rect)) return true;
  }
  return false;
}

function withinStageRadius(center: TilePoint, candidate: TilePoint): boolean {
  const dx = Math.abs(candidate.x - center.x);
  const dy = Math.abs(candidate.y - center.y);
  return dx + dy <= MAX_STAGE_RADIUS_PX;
}

function compareByOpennessAndCentroid(a: WalkableTile, b: WalkableTile, centroid: TilePoint): number {
  if (b.openNeighbors !== a.openNeighbors) return b.openNeighbors - a.openNeighbors;
  const da = (a.x - centroid.x) ** 2 + (a.y - centroid.y) ** 2;
  const db = (b.x - centroid.x) ** 2 + (b.y - centroid.y) ** 2;
  return da - db || a.index - b.index;
}

function buildWalkableGrid(map: WorldMap, navigation: NavigationWorld): Uint8Array {
  const halfTile = map.tileSize / 2;
  const walkableGrid = new Uint8Array(map.columns * map.rows);
  for (let row = 0; row < map.rows; row++) {
    for (let col = 0; col < map.columns; col++) {
      const idx = row * map.columns + col;
      if (map.blocked[idx]) continue;
      const point = { x: col * map.tileSize + halfTile, y: row * map.tileSize + halfTile };
      if (point.x < 0 || point.x >= map.width || point.y < 0 || point.y >= map.height) continue;
      if (!navigation.terrainFree(point)) continue;
      if (!navigation.canPlace(DEFAULT_ACTOR_SHAPE, point)) continue;
      if (!navigation.canPlaceBody(DEFAULT_ACTOR_SHAPE, point)) continue;
      walkableGrid[idx] = 1;
    }
  }
  return walkableGrid;
}

function labelConnectedComponents(
  map: WorldMap,
  walkableGrid: Uint8Array,
): { componentIds: Int32Array; summaries: ComponentSummary[] } {
  const cols = map.columns;
  const rows = map.rows;
  const halfTile = map.tileSize / 2;
  const componentIds = new Int32Array(cols * rows).fill(-1);
  const summaries: ComponentSummary[] = [];
  const queue: number[] = [];

  for (let start = 0; start < walkableGrid.length; start++) {
    if (!walkableGrid[start] || componentIds[start] !== -1) continue;
    const compId = summaries.length;
    componentIds[start] = compId;
    queue.length = 0;
    queue.push(start);
    let sumX = 0;
    let sumY = 0;

    for (let head = 0; head < queue.length; head++) {
      const cur = queue[head]!;
      const col = cur % cols;
      const row = (cur - col) / cols;
      sumX += col * map.tileSize + halfTile;
      sumY += row * map.tileSize + halfTile;
      for (const [dc, dr] of CARDINAL_STEPS) {
        const nc = col + dc;
        const nr = row + dr;
        if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
        const next = nr * cols + nc;
        if (!walkableGrid[next] || componentIds[next] !== -1) continue;
        componentIds[next] = compId;
        queue.push(next);
      }
    }
    summaries.push({ id: compId, size: queue.length, centroid: { x: sumX / queue.length, y: sumY / queue.length } });
  }
  return { componentIds, summaries };
}

function buildWalkableTiles(map: WorldMap, walkableGrid: Uint8Array, componentIds: Int32Array): WalkableTile[] {
  const cols = map.columns;
  const rows = map.rows;
  const halfTile = map.tileSize / 2;
  const tiles: WalkableTile[] = [];

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const idx = row * cols + col;
      if (!walkableGrid[idx]) continue;
      const point = { x: col * map.tileSize + halfTile, y: row * map.tileSize + halfTile };
      let openNeighbors = 0;
      for (const [dc, dr] of CARDINAL_STEPS) {
        const nc = col + dc;
        const nr = row + dr;
        if (nc >= 0 && nr >= 0 && nc < cols && nr < rows && walkableGrid[nr * cols + nc]) {
          openNeighbors++;
        }
      }
      tiles.push({
        col,
        row,
        index: idx,
        x: point.x,
        y: point.y,
        component: componentIds[idx]!,
        clearOfExitsStrict: !touchesAnyExit(map, point, EXIT_SAFETY_MARGIN_PX),
        clearOfExitsLoose: !touchesAnyExit(map, point, 0),
        openNeighbors,
      });
    }
  }
  return tiles;
}

function findExitConnectedComponents(
  navigation: NavigationWorld,
  tiles: readonly WalkableTile[],
  incomingSpawns: readonly TilePoint[],
): Set<number> {
  const connected = new Set<number>();
  for (const spawn of incomingSpawns) {
    const snapped = navigation.nearest(DEFAULT_ACTOR_SHAPE, spawn) ?? spawn;
    const nearest = findNearestTileInList(tiles, snapped);
    if (nearest) connected.add(nearest.component);
  }
  for (const tile of tiles) {
    if (!tile.clearOfExitsLoose) connected.add(tile.component);
  }
  return connected;
}

function analyzeMap(map: WorldMap, incomingSpawns: readonly TilePoint[]): AnalyzedMap {
  const navigation = new NavigationWorld(map);
  const walkableGrid = buildWalkableGrid(map, navigation);
  const { componentIds, summaries } = labelConnectedComponents(map, walkableGrid);
  const tiles = buildWalkableTiles(map, walkableGrid, componentIds);
  const exitConnected = findExitConnectedComponents(navigation, tiles, incomingSpawns);

  const sortedSummaries = [...summaries].sort((a, b) => {
    const aConn = exitConnected.has(a.id) ? 1 : 0;
    const bConn = exitConnected.has(b.id) ? 1 : 0;
    return bConn - aConn || b.size - a.size || a.id - b.id;
  });
  const reachableComponents = exitConnected.size > 0
    ? sortedSummaries.filter(entry => exitConnected.has(entry.id)).map(entry => entry.id)
    : sortedSummaries.map(entry => entry.id);
  const componentCentroids = new Map<number, TilePoint>(
    summaries.map(entry => [entry.id, entry.centroid]),
  );

  return { map, navigation, tiles, reachableComponents, componentCentroids };
}

function pickSpacedPoints(
  candidates: readonly WalkableTile[],
  count: number,
  minSpacingPx: number,
  seed?: TilePoint,
): TilePoint[] | null {
  const picked: TilePoint[] = seed ? [{ x: seed.x, y: seed.y }] : [];
  const minDistSq = minSpacingPx * minSpacingPx;
  for (const tile of candidates) {
    if (picked.length >= count) break;
    let tooClose = false;
    for (const existing of picked) {
      const dx = tile.x - existing.x;
      const dy = tile.y - existing.y;
      if (dx * dx + dy * dy < minDistSq) {
        tooClose = true;
        break;
      }
    }
    if (!tooClose) picked.push({ x: tile.x, y: tile.y });
  }
  return picked.length >= count ? picked.slice(0, count) : null;
}

function nearestObstacleDistanceSq(
  map: WorldMap,
  point: TilePoint,
  occupiedPoints?: readonly TilePoint[],
): number {
  let minSq = Number.POSITIVE_INFINITY;
  for (const entity of map.entities) {
    const dx = point.x - entity.x;
    const dy = point.y - entity.y;
    const dSq = dx * dx + dy * dy;
    if (dSq < minSq) minSq = dSq;
  }
  if (occupiedPoints) {
    for (const occupied of occupiedPoints) {
      const dx = point.x - occupied.x;
      const dy = point.y - occupied.y;
      const dSq = dx * dx + dy * dy;
      if (dSq < minSq) minSq = dSq;
    }
  }
  return minSq;
}

function selectBestAnchorTile(
  analyzed: AnalyzedMap,
  component: number,
  requireStrictExitClear: boolean,
): WalkableTile | undefined {
  const centroid = analyzed.componentCentroids.get(component) ?? { x: analyzed.map.width / 2, y: analyzed.map.height / 2 };
  const pool = analyzed.tiles.filter(
    tile =>
      tile.component === component &&
      (requireStrictExitClear ? tile.clearOfExitsStrict : tile.clearOfExitsLoose),
  );
  if (pool.length === 0) return undefined;
  let best = pool[0]!;
  let bestScore = -Infinity;
  for (const tile of pool) {
    const distFromCentroid = Math.hypot(tile.x - centroid.x, tile.y - centroid.y);
    const entityClearance = Math.min(48, Math.sqrt(nearestObstacleDistanceSq(analyzed.map, tile)));
    const score = tile.openNeighbors * 40 + entityClearance - distFromCentroid * 0.15;
    if (score > bestScore) {
      bestScore = score;
      best = tile;
    }
  }
  return best;
}

function resolveStageInComponent(
  analyzed: AnalyzedMap,
  component: number,
  needed: number,
  exitMode: 'strict' | 'loose',
): StageLayout | null {
  const pool = analyzed.tiles.filter(
    tile => tile.component === component && (exitMode === 'strict' ? tile.clearOfExitsStrict : tile.clearOfExitsLoose),
  );
  if (pool.length < needed) return null;

  const centroid = analyzed.componentCentroids.get(component) ?? { x: analyzed.map.width / 2, y: analyzed.map.height / 2 };
  const sortedAnchors = [...pool].sort((a, b) => compareByOpennessAndCentroid(a, b, centroid));

  const anchorBudget = Math.min(sortedAnchors.length, 64);
  let bestAnchor: WalkableTile | undefined;
  let bestCluster: WalkableTile[] = [];
  let bestScore = -Infinity;

  for (let i = 0; i < anchorBudget; i++) {
    const anchor = sortedAnchors[i]!;
    const nearby = pool.filter(tile => withinStageRadius(anchor, tile));
    if (nearby.length < needed) continue;
    const distFromCentroid = Math.hypot(anchor.x - centroid.x, anchor.y - centroid.y);
    const entityClear = Math.min(32, Math.sqrt(nearestObstacleDistanceSq(analyzed.map, anchor)));
    const score = nearby.length * 10 + anchor.openNeighbors * 25 + entityClear - distFromCentroid * 0.1;
    if (score > bestScore) {
      bestScore = score;
      bestAnchor = anchor;
      bestCluster = nearby;
    }
  }
  if (!bestAnchor) return null;

  const orderedNearby = [...bestCluster].sort((a, b) => {
    const da = (a.x - bestAnchor.x) ** 2 + (a.y - bestAnchor.y) ** 2;
    const db = (b.x - bestAnchor.x) ** 2 + (b.y - bestAnchor.y) ** 2;
    return da - db || a.index - b.index;
  });

  const picked =
    pickSpacedPoints(orderedNearby, needed, 32, bestAnchor) ??
    pickSpacedPoints(orderedNearby, needed, 24, bestAnchor) ??
    pickSpacedPoints(orderedNearby, needed, 16, bestAnchor);
  if (!picked) return null;

  return {
    mapId: analyzed.map.id,
    center: { x: bestAnchor.x, y: bestAnchor.y },
    player: picked[0]!,
    cast: picked.slice(1),
  };
}

function findNearestTileInList(tiles: readonly WalkableTile[], point: TilePoint): WalkableTile | undefined {
  let best: WalkableTile | undefined;
  let bestDistSq = Number.POSITIVE_INFINITY;
  for (const tile of tiles) {
    const dx = tile.x - point.x;
    const dy = tile.y - point.y;
    const dSq = dx * dx + dy * dy;
    if (dSq < bestDistSq || (dSq === bestDistSq && best && tile.index < best.index)) {
      bestDistSq = dSq;
      best = tile;
    }
  }
  return best;
}

function indexIncomingSpawns(
  maps: ReadonlyMap<string, WorldMap> | undefined,
  startPoint?: { readonly map: string; readonly x: number; readonly y: number },
): Map<string, TilePoint[]> {
  const byMap = new Map<string, TilePoint[]>();
  const push = (mapId: string, point: TilePoint): void => {
    const list = byMap.get(mapId);
    if (list) list.push(point);
    else byMap.set(mapId, [point]);
  };
  if (startPoint) push(startPoint.map, { x: startPoint.x, y: startPoint.y });
  if (maps) {
    for (const map of maps.values()) {
      for (const exit of map.exits) push(exit.destination, exit.spawn);
    }
  }
  return byMap;
}

export function createMapPlacementResolver(
  world: WorldIndex,
  options: MapPlacementResolverOptions = {},
): MapPlacementResolver {
  const publicDir = options.publicDir ?? defaultPublicDir();
  const mapRefById = new Map(world.maps.map(ref => [ref.id, ref]));
  const incomingSpawnsByMap = indexIncomingSpawns(options.maps, options.startPoint);
  const cache = new Map<string, AnalyzedMap>();

  function getAnalyzed(mapId: string): AnalyzedMap {
    const cached = cache.get(mapId);
    if (cached) return cached;
    const preloaded = options.maps?.get(mapId);
    let parsed: WorldMap;
    if (preloaded) {
      parsed = preloaded;
    } else {
      const ref = mapRefById.get(mapId);
      if (!ref) throw new Error(`地图 ID "${mapId}" 不存在于 world.json`);
      const mapPath = path.join(publicDir, ref.file);
      if (!fs.existsSync(mapPath)) throw new Error(`地图文件不存在：${mapPath}`);
      parsed = parseMap(JSON.parse(fs.readFileSync(mapPath, 'utf8')));
    }
    const analyzed = analyzeMap(parsed, incomingSpawnsByMap.get(mapId) ?? []);
    cache.set(mapId, analyzed);
    return analyzed;
  }

  function findStageLayout(mapId: string, castCount: number): StageLayout {
    if (!Number.isInteger(castCount) || castCount < 0) {
      throw new Error(`findStageLayout 参数 castCount 无效：${castCount}`);
    }
    const analyzed = getAnalyzed(mapId);
    const needed = castCount + 1;
    const modes: readonly ('strict' | 'loose')[] = ['strict', 'loose'];
    for (const exitMode of modes) {
      for (const component of analyzed.reachableComponents) {
        const layout = resolveStageInComponent(analyzed, component, needed, exitMode);
        if (layout) return layout;
      }
    }
    throw new Error(`地图 "${mapId}"（${analyzed.map.name}）无法在出口安全区内为 ${needed} 名角色分配连通可行走站位`);
  }

  function findEncounterLayout(
    mapId: string,
    spawnCount: number,
    playerAnchor?: TilePoint,
  ): EncounterLayout {
    if (!Number.isInteger(spawnCount) || spawnCount < 0) {
      throw new Error(`findEncounterLayout 参数 spawnCount 无效：${spawnCount}`);
    }
    const analyzed = getAnalyzed(mapId);
    if (analyzed.tiles.length === 0 || analyzed.reachableComponents.length === 0) {
      throw new Error(`地图 "${mapId}"（${analyzed.map.name}）没有任何可达可行走格子`);
    }

    const reachableSet = new Set(analyzed.reachableComponents);
    const reachableTiles = analyzed.tiles.filter(tile => reachableSet.has(tile.component));

    let anchorTile: WalkableTile | undefined;
    let validDirect = false;
    if (playerAnchor) {
      validDirect =
        playerAnchor.x >= 0 &&
        playerAnchor.x < analyzed.map.width &&
        playerAnchor.y >= 0 &&
        playerAnchor.y < analyzed.map.height &&
        analyzed.navigation.terrainFree(playerAnchor) &&
        analyzed.navigation.canPlace(DEFAULT_ACTOR_SHAPE, playerAnchor);
      anchorTile = findNearestTileInList(reachableTiles, playerAnchor);
    } else {
      const mainComp = analyzed.reachableComponents[0]!;
      anchorTile =
        selectBestAnchorTile(analyzed, mainComp, true) ??
        selectBestAnchorTile(analyzed, mainComp, false);
    }

    if (!anchorTile) {
      throw new Error(`地图 "${mapId}"（${analyzed.map.name}）无法确定可达玩家锚点`);
    }
    const resolvedAnchor: TilePoint =
      playerAnchor && validDirect ? { x: playerAnchor.x, y: playerAnchor.y } : { x: anchorTile.x, y: anchorTile.y };
    if (spawnCount === 0) {
      return { mapId, playerAnchor: resolvedAnchor, spawns: [] };
    }

    const componentTiles = analyzed.tiles.filter(
      tile =>
        tile.component === anchorTile.component &&
        !(tile.x === resolvedAnchor.x && tile.y === resolvedAnchor.y),
    );
    const passes: readonly {
      readonly strictExit: boolean;
      readonly minAnchorDist: number;
      readonly maxAnchorDist: number;
      readonly spacing: number;
    }[] = [
      { strictExit: true, minAnchorDist: 48, maxAnchorDist: 200, spacing: 32 },
      { strictExit: false, minAnchorDist: 32, maxAnchorDist: 240, spacing: 24 },
      { strictExit: false, minAnchorDist: 16, maxAnchorDist: Infinity, spacing: 16 },
    ];

    for (const pass of passes) {
      const filtered = componentTiles
        .filter(tile => {
          if (pass.strictExit ? !tile.clearOfExitsStrict : !tile.clearOfExitsLoose) return false;
          const dist = Math.hypot(tile.x - resolvedAnchor.x, tile.y - resolvedAnchor.y);
          return dist >= pass.minAnchorDist && dist <= pass.maxAnchorDist;
        })
        .sort((a, b) => {
          const da = Math.abs(Math.hypot(a.x - resolvedAnchor.x, a.y - resolvedAnchor.y) - 88);
          const db = Math.abs(Math.hypot(b.x - resolvedAnchor.x, b.y - resolvedAnchor.y) - 88);
          return da - db || a.index - b.index;
        });
      const picked = pickSpacedPoints(filtered, spawnCount, pass.spacing);
      if (picked) {
        return { mapId, playerAnchor: resolvedAnchor, spawns: picked };
      }
    }

    throw new Error(`地图 "${mapId}"（${analyzed.map.name}）无法在出口安全区内分配 ${spawnCount} 个不重叠的遭遇战刷怪点`);
  }

  function findSafeNpcSpot(mapId: string, occupiedPoints?: readonly TilePoint[]): TilePoint {
    const analyzed = getAnalyzed(mapId);
    const passes: readonly { readonly strictExit: boolean; readonly minDist: number }[] = [
      { strictExit: true, minDist: 32 },
      { strictExit: false, minDist: 32 },
      { strictExit: false, minDist: 24 },
      { strictExit: false, minDist: 16 },
    ];

    for (const pass of passes) {
      const minDistSq = pass.minDist * pass.minDist;
      for (const component of analyzed.reachableComponents) {
        const centroid = analyzed.componentCentroids.get(component) ?? {
          x: analyzed.map.width / 2,
          y: analyzed.map.height / 2,
        };
        const candidates = analyzed.tiles.filter(tile => {
          if (tile.component !== component) return false;
          if (pass.strictExit ? !tile.clearOfExitsStrict : !tile.clearOfExitsLoose) return false;
          return nearestObstacleDistanceSq(analyzed.map, tile, occupiedPoints) >= minDistSq;
        });
        if (candidates.length === 0) continue;
        candidates.sort((a, b) => compareByOpennessAndCentroid(a, b, centroid));
        const best = candidates[0]!;
        return { x: best.x, y: best.y };
      }
    }

    throw new Error(`地图 "${mapId}"（${analyzed.map.name}）没有满足最小间距与出口安全区的 NPC 站位`);
  }

  return {
    loadMap: (mapId: string) => getAnalyzed(mapId).map,
    getNavigation: (mapId: string) => getAnalyzed(mapId).navigation,
    findStageLayout,
    findEncounterLayout,
    findSafeNpcSpot,
  };
}
