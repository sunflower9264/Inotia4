import assert from 'node:assert/strict';
import test from 'node:test';
import type { SessionState } from '../src/domain/session-state-snapshot.ts';
import { createStoryTestRuntime, loadOfficialQuestContent } from './support/story-test-runtime.ts';

const content = loadOfficialQuestContent();

function placeAt(h: ReturnType<typeof createStoryTestRuntime>, map: string, x: number, y: number): void {
  h.director.holdTriggers();
  h.placeAtDestination({ map, x, y, facing: 'south' });
  h.director.releaseTriggers();
}

function comparePersistentState(before: SessionState, after: SessionState, label: string): void {
  assert.deepEqual(after.questBook, before.questBook, `${label}：任务簿不一致`);
  assert.deepEqual(after.storyWorld, before.storyWorld, `${label}：剧情世界不一致`);
  assert.deepEqual(after.bag, before.bag, `${label}：背包不一致`);
  assert.equal(after.money, before.money, `${label}：金币不一致`);
  assert.deepEqual(after.factSequences, before.factSequences, `${label}：任务事实序号不一致`);
  assert.deepEqual(after.runtime.completedEvents, before.runtime.completedEvents, `${label}：已完成事件不一致`);
}

test('段场景存档往返：进行中的目标进度完整恢复', async () => {
  const h = createStoryTestRuntime(content);
  try {
    placeAt(h, 'northwest-side-of-arnen-castle-1b3a4e22', 104, 104);
    assert.equal(await h.director.enterRegion('event-50', 'northwest-side-of-arnen-castle-1b3a4e22'), true);
    await h.settle();
    assert.equal(h.session.status('quest-39'), 'active');

    placeAt(h, 'inside-arnen-castle01-8b6ce276', 168, 168);
    assert.equal(await h.director.enterRegion('event-quest-39-flank-ambush', 'inside-arnen-castle01-8b6ce276'), true);
    await h.settle();
    const encounter = h.session.storyWorld.activeEncounters.find(entry =>
      entry.definitionId === 'event-quest-39-flank-ambush-battle',
    );
    assert.ok(encounter, '侧翼伏击遭遇应已开始');
    const leader = encounter.spawns.find(spawn => spawn.enemyId === 'enemy-arnen-guard-leader-2');
    assert.ok(leader, '伏击遭遇应包含艾伦尼警卫小队长');
    h.session.enemyDefeated({
      id: `${encounter.id}:${leader.id}`,
      enemyId: leader.enemyId,
      map: encounter.map,
      x: leader.x,
      y: leader.y,
      respawn: false,
    });
    await h.settle();
    assert.equal(h.session.quests.get('quest-39')?.goals.objective, 1, '击杀小队长应记录目标进度');

    const before = h.session.capturePersistentState();
    const { restored } = h.roundtripSaveLoad();
    try {
      const after = restored.session.capturePersistentState();
      comparePersistentState(before, after, '进行中');
      assert.equal(restored.session.status('quest-39'), h.session.status('quest-39'));
      assert.equal(restored.session.quests.get('quest-39')?.goals.objective, 1);
    } finally {
      restored.dispose();
    }
  } finally {
    h.dispose();
  }
});

test('段场景存档往返：纯对话待交付状态完整恢复', async () => {
  const h = createStoryTestRuntime(content);
  try {
    assert.equal(h.session.accept('quest-78'), true);
    placeAt(h, 'redhoods-boss-room-c9f73fd1', 136, 264);
    assert.equal(await h.director.enterRegion('event-134', 'redhoods-boss-room-c9f73fd1'), true);
    await h.settle();
    await h.winActiveEncounters();
    assert.equal(h.session.status('quest-78'), 'completed');
    assert.equal(h.session.status('quest-93'), 'available');

    placeAt(h, 'pendrik-village-14276a64', 168, 552);
    await h.settle();
    const giver = h.locateEntity('farmer-jose-c5f09630', 'npc-271', ['pendrik-village-14276a64']);
    await h.interactWithEntity(giver.entity, 'pendrik-village-14276a64');
    assert.equal(h.session.status('quest-93'), 'ready');

    const before = h.session.capturePersistentState();
    const { restored } = h.roundtripSaveLoad();
    try {
      const after = restored.session.capturePersistentState();
      comparePersistentState(before, after, '待交付');
      assert.equal(restored.session.status('quest-93'), 'ready');
    } finally {
      restored.dispose();
    }
  } finally {
    h.dispose();
  }
});
