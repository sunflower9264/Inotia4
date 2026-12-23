import type { ActorDefinition, CollisionBox, WorldMap, WorldMap as MapType } from '../../src/domain/content.ts';
import type { GameRectangle } from '../../src/domain/navigation.ts';
import type { OracleContent, OracleEntity, OraclePoint, OracleSessionState } from './playthrough-oracle-types.ts';
import {
  oracleEncounterBarriersForMap,
  oracleExitOpen,
  oracleInteractionRank,
  oracleChestOpened,
} from './playthrough-oracle-content.ts';

export const ORACLE_PLAYER_RADIUS = 8;
const ORACLE_TERRAIN_RADIUS = 4;
const ORACLE_FOOT_BOX_SIZE = 16;
const ORACLE_BODY_ADJACENT_GAP = 8;
const ORACLE_SHOP_COUNTER_GAP = 32;
const ORACLE_NEAR_OBJECT_DISTANCE = 24;
const ORACLE_PATH_GRID_SIZE = 8;
const ORACLE_GAMMA = 1e-7;

export interface OracleCollider {
  id?: string;
  actor: string;
  x: number;
  y: number;
  flip?: boolean;
}

export function oracleMirroredCollision(box: CollisionBox | undefined, flip = false): CollisionBox | undefined {
  return box && { ...box, x: flip ? -box.x - box.width : box.x };
}

export function oracleCollisionBoxAt(collision: CollisionBox | undefined, point: OraclePoint): GameRectangle | undefined {
  return collision && { ...collision, x: point.x + collision.x, y: point.y + collision.y };
}

export function oracleBoxesOverlap(first: GameRectangle, second: GameRectangle): boolean {
  return first.x < second.x + second.width - ORACLE_GAMMA
    && first.x + first.width > second.x + ORACLE_GAMMA
    && first.y < second.y + second.height - ORACLE_GAMMA
    && first.y + first.height > second.y + ORACLE_GAMMA;
}

export function oracleCanStandOnTerrain(map: Pick<MapType, 'tileSize' | 'columns' | 'rows' | 'blocked'>, x: number, y: number, radius = ORACLE_TERRAIN_RADIUS): boolean {
  const rect = { x: x - radius, y: y - radius, width: radius * 2, height: radius * 2 };
  const left = Math.floor((rect.x + ORACLE_GAMMA) / map.tileSize);
  const right = Math.floor((rect.x + rect.width - ORACLE_GAMMA) / map.tileSize);
  const top = Math.floor((rect.y + ORACLE_GAMMA) / map.tileSize);
  const bottom = Math.floor((rect.y + rect.height - ORACLE_GAMMA) / map.tileSize);
  for (let row = top; row <= bottom; row++) {
    for (let col = left; col <= right; col++) {
      if (col < 0 || row < 0 || col >= map.columns || row >= map.rows || map.blocked[row * map.columns + col]) return false;
    }
  }
  return true;
}

export function oracleTerrainFree(map: WorldMap, point: OraclePoint): boolean {
  if (point.x < -ORACLE_GAMMA || point.y < -ORACLE_GAMMA
    || point.x > map.columns * map.tileSize + ORACLE_GAMMA
    || point.y > map.rows * map.tileSize + ORACLE_GAMMA) return false;
  return oracleCanStandOnTerrain(map, point.x, point.y);
}

export function oracleBodyTerrainFree(map: WorldMap, collision: CollisionBox | undefined, point: OraclePoint): boolean {
  if (!collision) return true;
  const box = oracleCollisionBoxAt(collision, point)!;
  if (box.x < -ORACLE_GAMMA || box.y < -ORACLE_GAMMA
    || box.x + box.width > map.columns * map.tileSize + ORACLE_GAMMA
    || box.y + box.height > map.rows * map.tileSize + ORACLE_GAMMA) return false;
  const left = Math.floor((box.x + ORACLE_GAMMA) / map.tileSize);
  const right = Math.floor((box.x + box.width - ORACLE_GAMMA) / map.tileSize);
  const top = Math.floor((box.y + ORACLE_GAMMA) / map.tileSize);
  const bottom = Math.floor((box.y + box.height - ORACLE_GAMMA) / map.tileSize);
  for (let row = top; row <= bottom; row++) {
    for (let col = left; col <= right; col++) {
      if (col < 0 || row < 0 || col >= map.columns || row >= map.rows || map.blocked[row * map.columns + col]) return false;
    }
  }
  return true;
}

export function oracleOverlapsFootRect(point: OraclePoint, rectangle: GameRectangle): boolean {
  return point.x + ORACLE_PLAYER_RADIUS > rectangle.x
    && point.x - ORACLE_PLAYER_RADIUS < rectangle.x + rectangle.width
    && point.y + ORACLE_PLAYER_RADIUS > rectangle.y
    && point.y - ORACLE_PLAYER_RADIUS < rectangle.y + rectangle.height;
}

function actorFor(content: OracleContent, state: OracleSessionState, actorId: string): ActorDefinition | undefined {
  return content.world.actors[state.appearanceOverrides?.[actorId] ?? actorId] ?? content.world.actors[actorId];
}

function collidersFor(
  content: OracleContent,
  state: OracleSessionState,
  mapId: string,
  options: {
    runtimeEntities?: readonly OracleEntity[];
    ignoreEntityIds?: ReadonlySet<string>;
    includeRuntimeEntities?: boolean;
    includeBarriers?: boolean;
  },
): { collider: OracleCollider; collision: CollisionBox }[] {
  const result: { collider: OracleCollider; collision: CollisionBox }[] = [];
  if (options.includeRuntimeEntities !== false) {
    for (const entity of options.runtimeEntities ?? []) {
      if (entity.removed || entity.visible === false || entity.stageHidden) continue;
      if (options.ignoreEntityIds?.has(entity.id)) continue;
      const actor = actorFor(content, state, entity.actor);
      const collision = oracleMirroredCollision(actor?.collision, entity.flip);
      if (!collision) continue;
      result.push({ collider: { id: entity.id, actor: entity.actor, x: entity.x, y: entity.y, flip: entity.flip }, collision });
    }
  }
  if (options.includeBarriers !== false) {
    for (const barrier of oracleEncounterBarriersForMap(state, mapId)) {
      if (options.ignoreEntityIds?.has(barrier.id)) continue;
      const actor = actorFor(content, state, barrier.actor);
      const collision = oracleMirroredCollision(actor?.collision, barrier.flip);
      if (!collision) continue;
      result.push({ collider: barrier, collision });
    }
  }
  return result;
}

export interface OracleReachableCellsOptions {
  start?: OraclePoint;
  playerActor?: string;
  runtimeEntities?: readonly OracleEntity[];
  ignoreEntityIds?: ReadonlySet<string>;
  includeRuntimeEntities?: boolean;
  includeBarriers?: boolean;
}

export interface OracleReachableCells {
  cells: OraclePoint[];
  colliders: readonly OracleCollider[];
}

/** 独立可达格：地图像素格中心 BFS，经过可见实体碰撞与活跃遭遇路障，并沿已开启自指向出口连通副区域。 */
export function oracleReachableCells(
  content: OracleContent,
  state: OracleSessionState,
  mapId: string,
  options: OracleReachableCellsOptions = {},
): OracleReachableCells {
  const map = content.maps.get(mapId);
  if (!map) return { cells: [], colliders: [] };
  const start = options.start ?? (state.location?.map === mapId ? state.location : undefined);
  const playerActor = content.world.actors[options.playerActor ?? content.campaign.start.actor];
  const playerCollision = oracleMirroredCollision(playerActor?.collision);
  const obstacles = collidersFor(content, state, mapId, {
    runtimeEntities: options.runtimeEntities,
    ignoreEntityIds: options.ignoreEntityIds,
    includeRuntimeEntities: options.includeRuntimeEntities,
    includeBarriers: options.includeBarriers,
  });
  const colliders = obstacles.map(entry => entry.collider);
  const canPlace = (point: OraclePoint): boolean => {
    if (!oracleTerrainFree(map, point)) return false;
    if (!playerCollision) return true;
    const box = oracleCollisionBoxAt(playerCollision, point)!;
    return !obstacles.some(entry => oracleBoxesOverlap(box, oracleCollisionBoxAt(entry.collision, entry.collider)!));
  };
  const tileCenter = (col: number, row: number): OraclePoint => ({
    x: col * map.tileSize + map.tileSize / 2,
    y: row * map.tileSize + map.tileSize / 2,
  });
  const nearestTileCenter = (point: OraclePoint): OraclePoint | undefined => {
    let best: OraclePoint | undefined;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let row = 0; row < map.rows; row++) {
      for (let col = 0; col < map.columns; col++) {
        const center = tileCenter(col, row);
        if (!canPlace(center)) continue;
        const distance = Math.hypot(center.x - point.x, center.y - point.y);
        if (distance < bestDistance) {
          bestDistance = distance;
          best = center;
        }
      }
    }
    return best;
  };
  const visited = new Set<number>();
  const queue: number[] = [];
  const cells: OraclePoint[] = [];
  const seed = (point: OraclePoint | undefined): void => {
    if (!point) return;
    const target = canPlace(point)
      ? point
      : nearestTileCenter(point);
    if (!target) return;
    const col = Math.floor(target.x / map.tileSize);
    const row = Math.floor(target.y / map.tileSize);
    if (col < 0 || row < 0 || col >= map.columns || row >= map.rows) return;
    const center = tileCenter(col, row);
    if (!canPlace(center)) return;
    const index = row * map.columns + col;
    if (visited.has(index)) return;
    visited.add(index);
    cells.push(center);
    queue.push(index);
  };
  seed(start);
  const selfExits = map.exits.filter(exit => exit.destination === mapId && oracleExitOpen(content, state, mapId, exit));
  const triggered = new Set<number>();
  let head = 0;
  while (true) {
    while (head < queue.length) {
      const cell = queue[head++]!;
      const col = cell % map.columns;
      const row = Math.floor(cell / map.columns);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nextCol = col + dx;
        const nextRow = row + dy;
        if (nextCol < 0 || nextRow < 0 || nextCol >= map.columns || nextRow >= map.rows) continue;
        const nextIndex = nextRow * map.columns + nextCol;
        if (visited.has(nextIndex)) continue;
        const center = tileCenter(nextCol, nextRow);
        if (!canPlace(center)) continue;
        visited.add(nextIndex);
        cells.push(center);
        queue.push(nextIndex);
      }
    }
    let added = false;
    for (let index = 0; index < selfExits.length; index++) {
      if (triggered.has(index)) continue;
      const exit = selfExits[index]!;
      if (cells.some(point => oracleOverlapsFootRect(point, exit))) {
        triggered.add(index);
        seed(exit.spawn);
        added = true;
      }
    }
    if (!added) break;
  }
  return { cells, colliders };
}

export function oracleWithinInteractionRange(
  from: OraclePoint,
  target: { x: number; y: number },
  actor: Pick<ActorDefinition, 'chest' | 'service' | 'collision'>,
  flip = false,
  hasShop = false,
): boolean {
  const sword = actor.service === 'legendary-sword';
  const manhattan = Math.abs(from.x - target.x) + Math.abs(from.y - target.y);
  if (actor.chest || sword || !actor.collision) return manhattan <= ORACLE_NEAR_OBJECT_DISTANCE;
  if (manhattan <= ORACLE_NEAR_OBJECT_DISTANCE) return true;
  const collision = oracleMirroredCollision(actor.collision, flip)!;
  const half = ORACLE_FOOT_BOX_SIZE / 2;
  const left = target.x + collision.x;
  const top = target.y + collision.y;
  const gapX = Math.max(0, left - (from.x + half), from.x - half - (left + collision.width));
  const gapY = Math.max(0, top - (from.y + half), from.y - half - (top + collision.height));
  const gap = hasShop || actor.service === 'innkeeper' ? ORACLE_SHOP_COUNTER_GAP : ORACLE_BODY_ADJACENT_GAP;
  return gapX + gapY <= gap;
}

export function oraclePickInteractionTarget(
  from: OraclePoint,
  candidates: readonly OracleEntity[],
  content: OracleContent,
  state: OracleSessionState,
  mapId: string,
): OracleEntity | null {
  let nearest: OracleEntity | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  let bestRank = 3;
  for (const candidate of candidates) {
    if (candidate.removed || candidate.visible === false) continue;
    if (candidate.id === 'player') continue;
    const actor = content.world.actors[state.appearanceOverrides?.[candidate.actor] ?? candidate.actor] ?? content.world.actors[candidate.actor];
    if (!actor) continue;
    const hasShop = content.shopActors?.has(candidate.actor) ?? false;
    const unavailable = (!!actor.chest && oracleChestOpened(content, state, mapId, candidate.id))
      || (actor.service === 'legendary-sword' && oraclePulledSword(state, mapId, candidate.id))
      || (!!candidate.spring && (state.emptySpringIds?.includes(candidate.id) ?? false));
    if (unavailable) continue;
    if (!oracleInteractionRange(from, candidate, actor, !!candidate.flip, hasShop)) continue;
    const rank = oracleInteractionRank(content, state, candidate, mapId);
    if (rank === null) continue;
    const distance = Math.abs(candidate.x - from.x) + Math.abs(candidate.y - from.y);
    if (distance < bestDistance || (distance === bestDistance && rank < bestRank)) {
      bestDistance = distance;
      nearest = candidate;
      bestRank = rank;
    }
  }
  return nearest;
}

function oraclePulledSword(state: OracleSessionState, mapId: string, entityId: string): boolean {
  return state.pulledSwords?.includes(`${mapId}:${entityId}`) ?? false;
}

/** 交互范围独立判定（不经过生产 pickNearestInteractionTarget）。 */
export function oracleInteractionRange(
  from: OraclePoint,
  target: { x: number; y: number },
  actor: Pick<ActorDefinition, 'chest' | 'service' | 'collision'>,
  flip = false,
  hasShop = false,
): boolean {
  return oracleWithinInteractionRange(from, target, actor, flip, hasShop);
}

interface TerrainGraph {
  map: WorldMap;
  columns: number;
  rows: number;
  labels: Int32Array;
  free: (point: OraclePoint) => boolean;
  traverse: (from: OraclePoint, to: OraclePoint) => boolean;
  labelsAt: (point: OraclePoint) => number[];
  componentOfRect: (rect: GameRectangle) => number[];
}

function canTraverseTerrain(free: (point: OraclePoint) => boolean, from: OraclePoint, to: OraclePoint): boolean {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 4));
  for (let index = 1; index <= steps; index++) {
    const point = { x: from.x + dx * index / steps, y: from.y + dy * index / steps };
    const previous = { x: from.x + dx * (index - 1) / steps, y: from.y + dy * (index - 1) / steps };
    if (!free(point)) return false;
    if (dx !== 0 && dy !== 0 && (!free({ x: point.x, y: previous.y }) || !free({ x: previous.x, y: point.y }))) return false;
  }
  return true;
}

function buildTerrainGraph(map: WorldMap): TerrainGraph {
  const free = (point: OraclePoint) => oracleTerrainFree(map, point);
  const columns = Math.floor((map.columns * map.tileSize) / ORACLE_PATH_GRID_SIZE) + 1;
  const rows = Math.floor((map.rows * map.tileSize) / ORACLE_PATH_GRID_SIZE) + 1;
  const labels = new Int32Array(columns * rows).fill(-1);
  const open = new Uint8Array(columns * rows);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      open[row * columns + col] = free({ x: col * ORACLE_PATH_GRID_SIZE, y: row * ORACLE_PATH_GRID_SIZE }) ? 1 : 0;
    }
  }
  const queue: number[] = [];
  let label = 0;
  for (let start = 0; start < open.length; start++) {
    if (labels[start] !== -1 || !open[start]) continue;
    labels[start] = label;
    queue.length = 0;
    queue.push(start);
    for (let head = 0; head < queue.length; head++) {
      const current = queue[head]!;
      const col = current % columns;
      const row = Math.floor(current / columns);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nextCol = col + dx;
          const nextRow = row + dy;
          if (nextCol < 0 || nextRow < 0 || nextCol >= columns || nextRow >= rows) continue;
          const next = nextRow * columns + nextCol;
          if (labels[next] !== -1 || !open[next]) continue;
          const from = { x: col * ORACLE_PATH_GRID_SIZE, y: row * ORACLE_PATH_GRID_SIZE };
          const to = { x: nextCol * ORACLE_PATH_GRID_SIZE, y: nextRow * ORACLE_PATH_GRID_SIZE };
          if (!canTraverseTerrain(free, from, to)) continue;
          labels[next] = label;
          queue.push(next);
        }
      }
    }
    label++;
  }
  const labelsAt = (point: OraclePoint): number[] => {
    if (!free(point)) return [];
    const result: number[] = [];
    const gx = point.x / ORACLE_PATH_GRID_SIZE;
    const gy = point.y / ORACLE_PATH_GRID_SIZE;
    const baseCol = Math.floor(gx);
    const baseRow = Math.floor(gy);
    for (const col of [baseCol, baseCol + 1]) {
      for (const row of [baseRow, baseRow + 1]) {
        if (col < 0 || row < 0 || col >= columns || row >= rows) continue;
        if (!open[row * columns + col]) continue;
        const grid = { x: col * ORACLE_PATH_GRID_SIZE, y: row * ORACLE_PATH_GRID_SIZE };
        if (!canTraverseTerrain(free, point, grid)) continue;
        const value = labels[row * columns + col]!;
        if (!result.includes(value)) result.push(value);
      }
    }
    return result;
  };
  const componentOfRect = (rect: GameRectangle): number[] => {
    const result: number[] = [];
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < columns; col++) {
        const value = labels[row * columns + col]!;
        if (value < 0 || result.includes(value)) continue;
        const point = { x: col * ORACLE_PATH_GRID_SIZE, y: row * ORACLE_PATH_GRID_SIZE };
        if (oracleOverlapsFootRect(point, rect)) result.push(value);
      }
    }
    return result;
  };
  return { map, columns, rows, labels, free, traverse: (from, to) => canTraverseTerrain(free, from, to), labelsAt, componentOfRect };
}

export interface OracleSafeLandingResult {
  ok: boolean;
  reasons: string[];
  allowedComponents: number[];
}

/** 独立安全检查：脚点整盒可站，且处于主区域或经自指向出口可达的副区域。 */
export function oracleCheckSafeLanding(
  content: OracleContent,
  state: OracleSessionState,
  mapId: string,
  player: OraclePoint,
  obstacles: readonly { actor: string; x: number; y: number; flip?: boolean }[] = [],
): OracleSafeLandingResult {
  const map = content.maps.get(mapId);
  const reasons: string[] = [];
  if (!map) return { ok: false, reasons: [`地图不存在：${mapId}`], allowedComponents: [] };
  const graph = buildTerrainGraph(map);
  const playerActor = content.world.actors[content.campaign.start.actor];
  const collision = oracleMirroredCollision(playerActor?.collision);
  if (!oracleTerrainFree(map, player)) reasons.push(`脚点地形不可站 (${player.x},${player.y})`);
  if (!oracleBodyTerrainFree(map, collision, player)) reasons.push(`角色碰撞盒压住阻挡地形 (${player.x},${player.y})`);
  if (collision) {
    const playerBox = oracleCollisionBoxAt(collision, player)!;
    for (const obstacle of obstacles) {
      const actor = content.world.actors[obstacle.actor];
      const obstacleCollision = oracleMirroredCollision(actor?.collision, obstacle.flip);
      if (!obstacleCollision) continue;
      if (oracleBoxesOverlap(playerBox, oracleCollisionBoxAt(obstacleCollision, obstacle)!)) {
        reasons.push(`脚点与实体 ${obstacle.actor}@(${obstacle.x},${obstacle.y}) 碰撞盒重叠`);
        break;
      }
    }
  }
  const mainComponent = (() => {
    const firstExit = map.exits[0];
    if (firstExit) {
      const anchor = { x: firstExit.x + firstExit.width / 2, y: firstExit.y + firstExit.height / 2 };
      const labels = graph.labelsAt(anchor);
      if (labels.length) return labels[0]!;
      let bestLabel: number | undefined;
      let bestDistance = Number.POSITIVE_INFINITY;
      for (let row = 0; row < graph.rows; row++) {
        for (let col = 0; col < graph.columns; col++) {
          const label = graph.labels[row * graph.columns + col]!;
          if (label < 0) continue;
          const distance = Math.hypot(col * ORACLE_PATH_GRID_SIZE - anchor.x, row * ORACLE_PATH_GRID_SIZE - anchor.y);
          if (distance < bestDistance) {
            bestDistance = distance;
            bestLabel = label;
          }
        }
      }
      return bestLabel;
    }
    let bestLabel: number | undefined;
    let bestCount = 0;
    const counts = new Map<number, number>();
    for (const label of graph.labels) {
      if (label < 0) continue;
      const count = (counts.get(label) ?? 0) + 1;
      counts.set(label, count);
      if (count > bestCount) {
        bestCount = count;
        bestLabel = label;
      }
    }
    return bestLabel;
  })();
  const allowed = new Set<number>();
  const selfExits = map.exits.filter(exit => exit.destination === mapId && oracleExitOpen(content, state, mapId, exit));
  const edges = new Map<number, Set<number>>();
  for (const exit of selfExits) {
    const fromComponents = graph.componentOfRect(exit);
    const toComponents = graph.labelsAt(exit.spawn);
    for (const from of fromComponents) {
      const set = edges.get(from) ?? new Set<number>();
      for (const to of toComponents) set.add(to);
      edges.set(from, set);
    }
  }
  if (mainComponent !== undefined) {
    const queue = [mainComponent];
    allowed.add(mainComponent);
    for (let head = 0; head < queue.length; head++) {
      for (const next of edges.get(queue[head]!) ?? []) {
        if (allowed.has(next)) continue;
        allowed.add(next);
        queue.push(next);
      }
    }
  }
  const playerLabels = graph.labelsAt(player);
  if (playerLabels.length && mainComponent !== undefined && !playerLabels.some(label => allowed.has(label))) {
    reasons.push(`脚点不在主区域或经自指向出口连通的副区域（组件 ${playerLabels.join(',')}）`);
  } else if (!playerLabels.length && !reasons.length) {
    reasons.push('脚点不落在任何可站立地形组件');
  }
  return { ok: reasons.length === 0, reasons, allowedComponents: [...allowed] };
}