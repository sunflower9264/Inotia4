import assert from 'node:assert/strict';
import test from 'node:test';
import { playthrough, headlessContent } from './helpers/story-playthrough.ts';
import { DEFAULT_ENEMY_RESPAWN_MS } from '../src/domain/session.ts';
import { WorldEnemyRoster } from '../src/domain/world-enemies.ts';

const MAP_ID = 'sealed-dungeon-1-3-3275afd4';

const rosterOn = (h: ReturnType<typeof playthrough>) => new WorldEnemyRoster(
  h.session,
  headlessContent.maps.get(MAP_ID)!,
  (headlessContent.campaign.enemyPlacements ?? []).filter(p => p.map === MAP_ID),
);

const fixture = async () => {
  const h = playthrough();
  h.session.applyStoryCommands([{ type: 'travel', destination: { map: MAP_ID, x: 216, y: 328, facing: 'north' } }]);
  h.session.accept('quest-325');
  await h.approach('npc-477');
  return h;
};

test('native event 373 ends and declarative enemyPlacement spawns the live seal protector; killing triggers event 374', async () => {
  const h = await fixture();
  let restored: ReturnType<typeof playthrough> | undefined;
  try {
    assert.ok(h.session.runtimeState.completedEvents.includes('event-373'));
    assert.equal(h.session.runtimeState.completedEvents.includes('event-374'), false);
    const spawn = rosterOn(h).spawns.find(entry => entry.enemyId === 'enemy-elf-seal-protector-1')!;
    assert.ok(spawn);
    assert.deepEqual([spawn.x, spawn.y, spawn.respawn], [216, 184, false]);
    restored = playthrough(JSON.parse(JSON.stringify(h.session.captureState())));
    assert.ok(rosterOn(restored).spawns.some(entry => entry.enemyId === 'enemy-elf-seal-protector-1'));
    await restored.defeat('enemy-elf-seal-protector-1');
    assert.ok(restored.session.runtimeState.completedEvents.includes('event-374'));
    assert.equal(restored.session.status('quest-325'), 'completed');
    assert.equal(restored.session.status('quest-327'), 'ready');
    await restored.wait(DEFAULT_ENEMY_RESPAWN_MS);
    await assert.rejects(restored.defeat('enemy-elf-seal-protector-1'), /当前地图敌人/);
  } finally {
    h.director.dispose();
    restored?.director.dispose();
  }
});

test('the declarative seal protector remains available if leaving before defeat and disappears once event-374 completes', async () => {
  const h = await fixture();
  try {
    h.session.applyStoryCommands([{ type: 'travel', destination: { map: 'shadow-camp', x: 24, y: 24, facing: 'south' } }]);
    h.session.applyStoryCommands([{ type: 'travel', destination: { map: MAP_ID, x: 216, y: 328, facing: 'north' } }]);
    assert.ok(rosterOn(h).spawns.some(entry => entry.enemyId === 'enemy-elf-seal-protector-1'));
    assert.ok(h.session.runtimeState.completedEvents.includes('event-373'));
    await h.defeat('enemy-elf-seal-protector-1');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-374'));
    assert.equal(rosterOn(h).spawns.some(entry => entry.enemyId === 'enemy-elf-seal-protector-1'), false);
  } finally {
    h.director.dispose();
  }
});
