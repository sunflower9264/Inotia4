import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseMap } from '../src/application/content-validation.ts';
import type { WorldMap } from '../src/domain/content.ts';
import { overlapsFootRect, type Point } from '../src/domain/navigation.ts';
import { NavigationWorld } from '../src/domain/navigation-world.ts';

interface CollisionBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface WorldActor {
  id: string;
  collision?: CollisionBox;
}

interface EncounterBarrier {
  id: string;
  actor: string;
  x: number;
  y: number;
}

interface Encounter {
  id: string;
  map: string;
  barriers: EncounterBarrier[];
}

const contentUrl = (name: string): URL => new URL(`../public/content/${name}`, import.meta.url);
const campaign = JSON.parse(readFileSync(contentUrl('campaign.json'), 'utf8')) as unknown;
const world = JSON.parse(readFileSync(contentUrl('world.json'), 'utf8')) as { actors: Record<string, WorldActor> };
const actors = new Map(Object.values(world.actors).map(actor => [actor.id, actor]));

function findEncounter(node: unknown, id: string): Encounter | undefined {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findEncounter(child, id);
      if (found) return found;
    }
    return undefined;
  }
  if (!node || typeof node !== 'object') return undefined;
  const record = node as Record<string, unknown>;
  if (record.id === id && Array.isArray(record.barriers) && Array.isArray(record.spawns)) {
    return record as unknown as Encounter;
  }
  for (const child of Object.values(record)) {
    const found = findEncounter(child, id);
    if (found) return found;
  }
  return undefined;
}

function loadEncounterMap(encounter: Encounter): WorldMap {
  return parseMap(JSON.parse(readFileSync(contentUrl(`maps/${encounter.map}.json`), 'utf8')));
}

/** 从战斗起始脚点做 2px 网格可达扫描，返回能触发地图出口的脚点。 */
function reachableExitFootCells(
  map: WorldMap,
  barriers: readonly EncounterBarrier[],
  start: Point,
): Point[] {
  const nav = new NavigationWorld(map);
  const playerShape = { collision: { x: -8, y: -8, width: 16, height: 16 } };
  const player = {
    shape: () => playerShape,
    position: () => start,
    enabled: () => true,
    faction: () => 'party' as const,
  };
  nav.register(player);

  const registerObstacle = (actorId: string, x: number, y: number): void => {
    const collision = actors.get(actorId)?.collision;
    if (!collision) return;
    nav.register({
      shape: () => ({ collision }),
      position: () => ({ x, y }),
      enabled: () => true,
      faction: () => 'neutral' as const,
    });
  };
  for (const barrier of barriers) registerObstacle(barrier.actor, barrier.x, barrier.y);
  for (const entity of map.entities) registerObstacle(entity.actor, entity.x, entity.y);

  assert.ok(nav.canStand(player, start), `战斗起始点必须可站：${start.x},${start.y}`);
  const step = 2;
  const seen = new Set<number>();
  const queue: Point[] = [start];
  const hits: Point[] = [];
  const key = (point: Point): number => point.y * map.width + point.x;
  while (queue.length) {
    const point = queue.pop()!;
    const id = key(point);
    if (seen.has(id)) continue;
    seen.add(id);
    if (!nav.canStand(player, point)) continue;
    for (const exit of map.exits) {
      if (overlapsFootRect(point, exit)) hits.push(point);
    }
    for (const [dx, dy] of [[step, 0], [-step, 0], [0, step], [0, -step]] as const) {
      const next = { x: point.x + dx, y: point.y + dy };
      if (next.x < 0 || next.y < 0 || next.x > map.width || next.y > map.height) continue;
      if (!seen.has(key(next)) && nav.canStand(player, next)) queue.push(next);
    }
  }
  return hits;
}

test('event-502 active boulders seal every east exit from the fight start', () => {
  const encounter = findEncounter(campaign, 'event-502-battle');
  assert.ok(encounter, '找不到 event-502-battle');
  const map = loadEncounterMap(encounter);
  const hits = reachableExitFootCells(map, encounter.barriers, { x: 264, y: 248 });
  assert.deepEqual(hits, [], `路障激活后仍能到达出口：${hits.map(point => `${point.x},${point.y}`).join(' / ')}`);
});

test('event-27 spider-queen fences seal the west and south exits from the arena start', () => {
  const encounter = findEncounter(campaign, 'event-27-battle');
  assert.ok(encounter, '找不到 event-27-battle');
  const map = loadEncounterMap(encounter);
  const hits = reachableExitFootCells(map, encounter.barriers, { x: 216, y: 200 });
  assert.deepEqual(hits, [], `路障激活后仍能到达出口：${hits.map(point => `${point.x},${point.y}`).join(' / ')}`);
});
