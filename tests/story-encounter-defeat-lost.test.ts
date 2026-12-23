import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareCheckpointGame } from '../src/application/saved-game.ts';
import type { StoryWorldViewSnapshot } from '../src/application/world-snapshot.ts';
import { SessionCheckpoint } from '../src/domain/session-checkpoint.ts';
import { buildTestWorldScene, loadWorldSceneClass } from './support/world-scene-fixture.ts';
import { findVisibleEntity } from './support/quest-content-helpers.ts';
import { createStoryTestRuntime, loadOfficialQuestContent } from './support/story-test-runtime.ts';

const WorldScene = await loadWorldSceneClass();
const content = loadOfficialQuestContent();

test('团灭结算进行中的剧情遭遇为 lost，并让重试事件在检查点恢复后仍然可见', async () => {
  const h = createStoryTestRuntime(content);
  try {
    assert.equal(h.session.accept('quest-10'), true);
    const mapId = 'training-dungeon-two';
    const map = content.maps.get(mapId)!;
    h.director.holdTriggers();
    h.placeAtDestination({ map: mapId, x: 552, y: 72, facing: 'south' });
    h.director.releaseTriggers();
    await h.settle();

    const grumman = findVisibleEntity(h, mapId, 'wizard-grumman-fe20dafb', 'npc-60');
    await h.director.interact(grumman, content.world.actors[grumman.actor]!);
    await h.settle();
    assert.equal(h.session.status('quest-11'), 'active', '完成 quest-10 后应自动接取 quest-11');

    const activeEncounter = h.session.storyWorld.activeEncounters.find(encounter => encounter.definitionId === 'event-quest-11-ambush-battle');
    assert.ok(activeEncounter, 'quest-11 接取后应进入狼群遭遇战');
    const encounterId = activeEncounter.id;

    const checkpoint = new SessionCheckpoint<StoryWorldViewSnapshot>();
    const worldSnapshot: StoryWorldViewSnapshot = {
      location: { ...h.session.storyWorld.currentLocation! },
      generatedEntities: [],
    };
    assert.equal(checkpoint.capture(h.session, { mapId: map.id, mapName: map.name, savedAt: 1 }, worldSnapshot), true);
    assert.equal(checkpoint.peek()!.session.storyWorld.encounters.find(encounter => encounter.id === encounterId)?.status, 'active');

    const scene = buildTestWorldScene(WorldScene, {
      map,
      app: { session: h.session, director: h.director, ui: h.ui, checkpoint },
    });
    h.session.hero!.setHealth(0);
    scene.handleCombatDefeat();

    for (let step = 0; step < 200; step++) {
      await new Promise<void>(resolve => setImmediate(resolve));
      if (!h.director.busy && h.session.storyWorld.encounter(encounterId)?.status === 'lost') break;
    }
    assert.equal(h.session.storyWorld.encounter(encounterId)?.status, 'lost', '团灭应按正式 lost 分支结算遭遇');
    assert.equal(h.director.runtime.eventStatus('event-quest-11-ambush'), 'completed', 'battle-lost 节点应结束并完成事件');
    assert.equal(h.session.runtimeState.runs.some(run => run.status === 'waiting'), false, '等待运行应随战败结算清退');
    assert.equal(h.session.status('quest-11'), 'active', '战败后任务保持 active 以便重试');
    assert.equal(h.session.nearEvent(grumman, mapId)?.id, 'event-quest-11-ambush-retry', '格鲁曼处应出现重试事件');

    assert.equal(checkpoint.peek()!.session.storyWorld.encounters.find(encounter => encounter.id === encounterId)?.status, 'lost', '检查点快照应包含败退结果');
    const restored = prepareCheckpointGame(checkpoint.peek()!, {
      campaign: content.campaign,
      world: content.world,
      storyClasses: content.storyClasses,
      items: content.items,
      characterStats: content.stats,
      battleCatalog: content.battle,
      companions: content.companions,
    }, h.session);
    assert.equal(restored.session.hasLivingMember, true, '返回检查点后队伍应有存活成员');
    assert.equal(restored.session.status('quest-11'), 'active');
    assert.equal(restored.session.storyWorld.encounter(encounterId)?.status, 'lost', '恢复检查点不得丢掉 lost 状态');
    assert.equal(restored.session.runtimeState.runs.some(run => run.status === 'waiting'), false, '恢复后不得残留等待中的遭遇');
    assert.equal(restored.session.nearEvent(grumman, mapId)?.id, 'event-quest-11-ambush-retry', '恢复后重试事件仍可见');
  } finally {
    h.dispose();
  }
});