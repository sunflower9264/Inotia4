import { loadDropCatalog } from './support/combat-test-harness.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { playthrough, headlessContent } from './helpers/story-playthrough.ts';
import { DEFAULT_ENEMY_RESPAWN_MS } from '../src/domain/session.ts';
import { WorldEnemyRoster } from '../src/domain/world-enemies.ts';

const MAP_ID = 'sealed-dungeon-1-3-3275afd4';
const PROTECTOR = 'enemy-elf-seal-protector-1';

type Playthrough = ReturnType<typeof playthrough>;

const rosterOn = (h: Playthrough) => new WorldEnemyRoster(
  h.session,
  headlessContent.maps.get(MAP_ID)!,
  (headlessContent.campaign.enemyPlacements ?? []).filter(p => p.map === MAP_ID),
 undefined, undefined, loadDropCatalog().breakables);

function travelTo(h: Playthrough, map: string, x: number, y: number, facing: 'north' | 'south' | 'east' | 'west'): void {
  h.session.applyStoryCommands([{ type: 'travel', destination: { map, x, y, facing } }]);
}

/** 机制夹具前置：quest-325 在正式流程里要等前面主线通过 event-350 才接取，这里直接接取并落到封印地下城 1-3；被测对象是真实 event-373/374 与声明式 enemyPlacement。 */
function enterDungeon(): Playthrough {
  const h = playthrough();
  travelTo(h, MAP_ID, 216, 328, 'north');
  assert.equal(h.session.accept('quest-325'), true, '夹具前置：quest-325 应可接取');
  return h;
}

test('native event 373 ends and declarative enemyPlacement spawns the live seal protector; killing triggers event 374', async () => {
  const h = enterDungeon();
  let restored: Playthrough | undefined;
  try {
    assert.equal(h.session.runtimeState.completedEvents.includes('event-373'), false, 'event-373 应在接近 npc-477 后才完成');
    assert.equal(rosterOn(h).spawns.some(entry => entry.enemyId === PROTECTOR), false, 'event-373 完成前不应刷出守护者');
    await h.approach('npc-477');
    assert.equal(h.session.runtimeState.completedEvents.includes('event-373'), true);
    assert.equal(h.session.runtimeState.completedEvents.includes('event-374'), false);
    const spawn = rosterOn(h).spawns.find(entry => entry.enemyId === PROTECTOR)!;
    assert.ok(spawn);
    assert.deepEqual([spawn.x, spawn.y, spawn.respawn], [216, 184, false]);
    restored = playthrough(JSON.parse(JSON.stringify(h.session.captureState())));
    const restoredSpawn = rosterOn(restored).spawns.find(entry => entry.enemyId === PROTECTOR);
    assert.ok(restoredSpawn, '同一访问读档后守护者应继续存在');
    assert.deepEqual([restoredSpawn.x, restoredSpawn.y, restoredSpawn.respawn], [216, 184, false]);
    await restored.defeat(PROTECTOR);
    assert.ok(restored.session.runtimeState.completedEvents.includes('event-374'));
    assert.equal(restored.session.status('quest-325'), 'completed');
    assert.equal(restored.session.status('quest-327'), 'ready');
    await restored.wait(DEFAULT_ENEMY_RESPAWN_MS);
    await assert.rejects(restored.defeat(PROTECTOR), /当前地图敌人/);
  } finally {
    h.director.dispose();
    restored?.director.dispose();
  }
});

test('the declarative seal protector remains available if leaving before defeat and disappears once event-374 completes', async () => {
  const h = enterDungeon();
  try {
    await h.approach('npc-477');
    assert.ok(rosterOn(h).spawns.some(entry => entry.enemyId === PROTECTOR));
    travelTo(h, 'shadow-camp', 24, 24, 'south');
    travelTo(h, MAP_ID, 216, 328, 'north');
    assert.ok(rosterOn(h).spawns.some(entry => entry.enemyId === PROTECTOR));
    assert.ok(h.session.runtimeState.completedEvents.includes('event-373'));
    assert.equal(h.session.runtimeState.completedEvents.includes('event-374'), false);
    await h.defeat(PROTECTOR);
    assert.ok(h.session.runtimeState.completedEvents.includes('event-374'));
    assert.equal(rosterOn(h).spawns.some(entry => entry.enemyId === PROTECTOR), false);
  } finally {
    h.director.dispose();
  }
});