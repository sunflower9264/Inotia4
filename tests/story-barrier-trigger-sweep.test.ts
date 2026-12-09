import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import type Phaser from 'phaser';
import type { Campaign } from '../src/domain/campaign.ts';
import type { CollisionMap, GameRectangle, Point } from '../src/domain/navigation.ts';
import { overlapsFootRect } from '../src/domain/navigation.ts';
import type { MapExit, WorldIndex, WorldMap } from '../src/domain/content.ts';
import {
  NavigationWorld,
  overlaps,
  type NavigationActor,
  type NavigationShape,
} from '../src/domain/navigation-world.ts';
import { movementBodyClass, type MovementBody } from '../src/rendering/arcade-movement.ts';
import { MovementInterpolation } from '../src/rendering/movement-interpolation.ts';
import { StoryWorldState, type StoryEncounter } from '../src/domain/story-world.ts';
import { WorldTriggerCoordinator, type TriggerCharacter } from '../src/scenes/world-triggers.ts';

const require = createRequire(import.meta.url);
const World = require('../node_modules/phaser/src/physics/arcade/World.js') as typeof Phaser.Physics.Arcade.World;
const BaseBody = require('../node_modules/phaser/src/physics/arcade/Body.js') as typeof Phaser.Physics.Arcade.Body;
const Body = movementBodyClass(BaseBody);

const read = (file: string) => JSON.parse(fs.readFileSync(new URL(`../public/${file}`, import.meta.url), 'utf8'));

const map = read('content/maps/spider-s-lair-2-ba4a24b9.json') as WorldMap & CollisionMap;
const campaign = read('content/campaign.json') as Campaign;
const worldIndex = read('content/world.json') as WorldIndex;

/** event-27 的 done 节点里声明的六根栅栏，就是蜘蛛女王战封住南北出口的遭遇障碍。 */
function activeEncounter(): StoryEncounter {
  const node = campaign.scripts['event-27']!.nodes.find(candidate => candidate.id === 'done')!;
  if (node.exit.type !== 'waitEncounter') throw new Error('event-27/done 不是 waitEncounter');
  return { ...structuredClone(node.exit.encounter), id: 'story:1:done:event-27-battle', status: 'active' };
}

interface Harness {
  step(delta?: number): void;
  add(point: Point, shape: NavigationShape, movable?: boolean, faction?: 'party' | 'neutral'): {
    body: MovementBody;
    actor: NavigationActor;
  };
}

/** 真实的 Phaser Arcade 世界 + NavigationWorld + MovementBody，和 movement.test.ts 同一套无头物理。 */
function createHarness(): Harness {
  const scene = { sys: { scale: { width: 640, height: 480 } } } as unknown as Phaser.Scene;
  const world = new World(scene, { gravity: { x: 0, y: 0 }, debug: false });
  const navigation = new NavigationWorld(map);
  const interpolation = new MovementInterpolation();
  const entries: { body: MovementBody; actor: NavigationActor; object: Phaser.GameObjects.GameObject & Point }[] = [];
  const objects: Phaser.GameObjects.GameObject[] = [];
  world.addCollider(objects, objects, undefined, (a, b) => {
    const first = 'body' in a ? a.body : a;
    const second = 'body' in b ? b.body : b;
    if (first === second) return false;
    const firstEntry = entries.find(entry => entry.body === first);
    const secondEntry = entries.find(entry => entry.body === second);
    if (!firstEntry || !secondEntry) return false;
    if (firstEntry.actor.faction?.() === 'party' && secondEntry.actor.faction?.() === 'party') return false;
    return firstEntry.actor.enabled() && !!firstEntry.actor.shape().collision
      && secondEntry.actor.enabled() && !!secondEntry.actor.shape().collision;
  });
  world.on('worldstep', (delta: number) => {
    for (const entry of entries) if (entry.body.enable) entry.body.settleStep();
    interpolation.completeStep(delta * 1000 * world.timeScale);
  });
  let time = 0;
  const add = (point: Point, shape: NavigationShape, movable = true, faction?: 'party' | 'neutral') => {
    const object = {
      ...point, scaleX: 1, scaleY: 1, angle: 0, rotation: 0, displayOriginX: 0, displayOriginY: 0, active: true, visible: true,
      setPosition(this: Point, x: number, y: number) { this.x = x; this.y = y; return this; },
    } as unknown as Phaser.GameObjects.GameObject & Point;
    const body = new Body(world, object);
    const actor: NavigationActor = {
      position: () => body.footPosition(),
      shape: () => shape,
      enabled: () => body.enable && (object as unknown as { visible: boolean }).visible,
      content: () => body.contentActor,
      ...(faction ? { faction: () => faction } : {}),
    };
    body.initialize(navigation, actor, movable);
    body.setSize(8, 8, false).setOffset(-4, -4);
    body.updateFromGameObject();
    body.shape(shape);
    body.setImmovable(!movable);
    object.body = body;
    world.add(body);
    objects.push(object);
    navigation.register(actor);
    interpolation.register(object, actor.position, actor.enabled, out => body.footPositionInto(out));
    const entry = { body, actor, object };
    entries.push(entry);
    return entry;
  };
  return {
    add,
    step(delta = 1000 / 60) {
      time += delta;
      if (!world.isPaused && world.bodies.size) interpolation.beginFrame(delta);
      world.update(time, delta);
      world.postUpdate();
    },
  };
}

function director(entered: string[]) {
  return {
    allowsAutomaticEvent: () => true,
    // 战斗中 event-27 处于等待遭遇，event-29 仍是普通可自动触发的区域剧情。
    runtime: { eventStatus: (id: string) => (id === 'event-27' ? 'waiting' : 'idle') },
    enterRegion: async (id: string) => { entered.push(id); return true; },
  } as never;
}

const session = { storyWorld: { exitEnabled: () => true }, evaluateCondition: () => true } as never;
const playerShape: GameRectangle = worldIndex.actors[campaign.start.actor]!.collision!;
const fenceShape: GameRectangle = worldIndex.actors['fence-7de349c8']!.collision!;
const region29: GameRectangle = campaign.events.find(event => event.id === 'event-29')!.region!;

test('蜘蛛女王战西侧栅栏生效时，主角不能贴着栅栏下角切角触发 event-29 越界剧情', () => {
  assert.deepEqual(fenceShape, { x: -8, y: -32, width: 16, height: 40 });
  assert.deepEqual(playerShape, { x: -8, y: -8, width: 16, height: 16 });

  // 1. 从真实内容里取出 event-27-battle 的六根栅栏，并让遭遇处于 active（战斗中）。
  const encounter = activeEncounter();
  const storyWorld = new StoryWorldState();
  storyWorld.apply({ kind: 'encounter', encounter });
  const barriers = storyWorld.projectEntities(map.id, []).filter(entity => storyWorld.isEncounterBarrier(entity.id, map.id));
  assert.deepEqual(
    barriers.map(barrier => `${barrier.x},${barrier.y}`).sort(),
    ['200,296', '216,296', '232,296', '24,136', '24,152', '24,168'].sort(),
  );

  // 2. 真实物理世界里只登记这六根栅栏和主角。
  const harness = createHarness();
  const barrierCharacters: TriggerCharacter[] = [];
  for (const barrier of barriers) {
    harness.add({ x: barrier.x!, y: barrier.y! }, { collision: fenceShape }, false, 'neutral');
    barrierCharacters.push({
      entity: { id: barrier.id, actor: barrier.actor, characterId: barrier.characterId, flip: barrier.flip },
      actor: { collision: fenceShape },
      container: { x: barrier.x!, y: barrier.y!, visible: true },
    });
  }
  const start = { x: 48, y: 160.77777777777777 };
  const player = harness.add(start, { collision: playerShape }, true, 'party');

  const coordinator = new WorldTriggerCoordinator();
  coordinator.setExitTrigger(map.exits as MapExit[], start);
  const entered: string[] = [];
  const exits: MapExit[] = [];
  const fired: { result: string; from: Point; to: Point }[] = [];
  let previous = player.actor.position();
  const afterMovement = () => {
    const pos = player.actor.position();
    const moving = Math.hypot(pos.x - previous.x, pos.y - previous.y) > 0.01;
    const result = coordinator.stepAfterMovement({
      map, campaign, session, director: director(entered), characters: barrierCharacters,
      pos, previousPos: previous, moving,
      playStory: work => work(),
      onExit: exit => exits.push(exit),
    });
    if (result !== 'none') fired.push({ result, from: { ...previous }, to: { ...pos } });
    previous = pos;
  };

  // 3. 从竞技场里把主角开到西侧栅栏东面：先向西顶住栅栏，再沿栅栏面向南走到下角。
  player.body.drive({ x: -1, y: 0 }, 133.33333333333334);
  for (let frame = 0; frame < 20; frame++) { harness.step(); afterMovement(); }
  const pinned = player.actor.position();
  assert.ok(Math.abs(pinned.x - 40) < 1e-9, `主角应被栅栏挡在 x=40，实际 ${pinned.x}`);
  player.body.drive({ x: 0, y: 1 }, 133.33333333333334);
  for (let frame = 0; frame < 10; frame++) { harness.step(); afterMovement(); }
  const corner = player.actor.position();
  assert.ok(Math.abs(corner.x - 40) < 1e-9 && Math.abs(corner.y - 183) < 1e-9, `主角应到达栅栏右下角 (40,183)，实际 ${corner.x},${corner.y}`);

  // 4. 从下角向左下斜走：物理端点都不压栅栏，但单帧扫掠会切过 event-29 区域。
  player.body.drive({ x: -1, y: 1 }, 133.33333333333334);
  for (let frame = 0; frame < 12; frame++) { harness.step(); afterMovement(); }

  const fenceBoxes = barriers.map(barrier => ({ ...fenceShape, x: barrier.x! + fenceShape.x, y: barrier.y! + fenceShape.y }));
  const playerBox = (point: Point) => ({ ...playerShape, x: point.x + playerShape.x, y: point.y + playerShape.y });
  const regionHit = fired.find(entry => entry.result === 'region');
  if (regionHit) {
    assert.equal(overlapsFootRect(regionHit.from, region29), false, '切角起点不在 event-29 区域内');
    assert.equal(overlapsFootRect(regionHit.to, region29), false, '切角终点不在 event-29 区域内');
    assert.ok(fenceBoxes.every(box => !overlaps(playerBox(regionHit.from), box) && !overlaps(playerBox(regionHit.to), box)),
      '两个物理采样点都没有和栅栏碰撞盒重叠，越界只发生在两帧之间的扫掠');
  }

  // 控制组：站在西侧走廊里确实会触发 event-29，证明触发接线本身正常。
  const controlEntered: string[] = [];
  const control = new WorldTriggerCoordinator();
  control.stepAfterMovement({
    map, campaign, session, director: director(controlEntered), characters: [],
    pos: { x: 24, y: 152 }, previousPos: { x: 24, y: 152 }, moving: true,
    playStory: work => work(),
    onExit: () => {},
  });
  assert.deepEqual(controlEntered, ['event-29']);
  const escapeStage = campaign.scripts['event-29']!.nodes[0]!.presentation?.[0];
  assert.ok(escapeStage && escapeStage.type === 'stage', 'event-29 必须声明舞台');
  assert.equal(escapeStage.map, 'goblin-prison-1-cee53ab6', 'event-29 会把主角带去另一张地图，从战斗中触发它等于越界');

  // 正向对照：实体障碍同时在场时，空地里的区域仍必须触发，防止实现退化成“有障碍就一律不触发”。
  const openCampaign = structuredClone(campaign);
  const openEvent = structuredClone(campaign.events.find(event => event.id === 'event-29')!);
  openEvent.id = 'event-29-open-ground';
  openEvent.region = { x: 48, y: 128, width: 16, height: 48 };
  openCampaign.events = [...openCampaign.events, openEvent];
  const openEntered: string[] = [];
  new WorldTriggerCoordinator().stepAfterMovement({
    map, campaign: openCampaign, session, director: director(openEntered), characters: barrierCharacters,
    pos: { x: 48, y: 152 }, previousPos: { x: 48, y: 152 }, moving: true,
    playStory: work => work(),
    onExit: () => {},
  });
  assert.deepEqual(openEntered, ['event-29-open-ground'], '有实体障碍时，空地里的区域仍必须触发');

  assert.deepEqual(
    fired,
    [],
    `西侧六根栅栏生效时，主角不得绕过栅栏触发越界剧情或出口；实际 ${JSON.stringify(fired)}`,
  );
});
