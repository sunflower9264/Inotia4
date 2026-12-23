import assert from 'node:assert/strict';
import test from 'node:test';
import { SCENE_KEYS } from '../src/application/scene-keys.ts';
import { SavedGameLoader } from '../src/application/saved-game-loader.ts';
import { prepareCheckpointGame } from '../src/application/saved-game.ts';
import type { StoryWorldViewSnapshot } from '../src/application/world-snapshot.ts';
import { captureSaveGame, saveSummary } from '../src/domain/save-game.ts';
import type { Session } from '../src/domain/session.ts';
import { SessionCheckpoint } from '../src/domain/session-checkpoint.ts';
import { resumeSavedSlot } from '../src/session-handover.ts';
import type { SessionRuntimeContext } from '../src/session-lifecycle-types.ts';
import { buildTestWorldScene, loadWorldSceneClass } from './support/world-scene-fixture.ts';
import { findVisibleEntity } from './support/quest-content-helpers.ts';
import { createStoryTestRuntime, loadOfficialQuestContent } from './support/story-test-runtime.ts';

const WorldScene = await loadWorldSceneClass();
const content = loadOfficialQuestContent();

function eventOf(id: string) {
  const found = content.campaign.events.find(event => event.id === id);
  assert.ok(found, `缺少剧情事件：${id}`);
  return found;
}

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
test('非重试遭遇团灭不写入 lost，恢复检查点后事件未完成并可重新挑战', async () => {
  const h = createStoryTestRuntime(content, { targetQuestId: 'grafton-mission' });
  try {
    assert.equal(await h.fireStoryEvent(eventOf('event-0')), true);
    assert.equal(await h.fireStoryEvent(eventOf('event-1')), true);
    assert.equal(await h.fireStoryEvent(eventOf('event-11')), true);
    await h.winActiveEncounters();
    assert.equal(await h.fireStoryEvent(eventOf('event-2')), true);

    h.travelToMapEntrance('shadow-forest-east');
    await h.settle();
    const barricade = h.visibleEntities('shadow-forest-east').find(
      entity => entity.actor === 'barricade-a1eb664e' && entity.characterId === 'npc-120',
    );
    assert.ok(barricade, 'shadow-forest-east 应存在路障障碍');
    await h.interactWithEntity(barricade, 'shadow-forest-east');
    await h.winActiveEncounters();
    assert.equal(await h.fireStoryEvent(eventOf('event-3')), true);

    h.travelToMapEntrance('silent-cave-entrance');
    await h.settle();
    const checkpoint = new SessionCheckpoint<StoryWorldViewSnapshot>();
    const checkpointMap = content.maps.get('silent-cave-entrance')!;
    assert.equal(checkpoint.capture(h.session, {
      mapId: checkpointMap.id,
      mapName: checkpointMap.name,
      savedAt: 1,
    }, {
      location: { ...h.session.storyWorld.currentLocation! },
      generatedEntities: [],
    }), true);
    assert.equal(h.director.runtime.eventStatus('event-4'), 'idle');

    h.travelToMapEntrance('silent-cave-depths');
    await h.settle();
    const encounter = h.session.storyWorld.activeEncounters.find(entry => entry.definitionId === 'event-4-battle');
    assert.ok(encounter, '进入寂静洞穴深处应触发 event-4 遭遇');
    const encounterId = encounter.id;
    assert.equal(h.director.runtime.eventStatus('event-4'), 'waiting');

    const scene = buildTestWorldScene(WorldScene, {
      map: content.maps.get('silent-cave-depths')!,
      app: { session: h.session, director: h.director, ui: h.ui, checkpoint },
    });
    h.session.hero!.setHealth(0);
    scene.handleCombatDefeat();
    for (let step = 0; step < 50; step++) await new Promise<void>(resolve => setImmediate(resolve));
    await h.settle();

    assert.equal(h.director.runtime.eventStatus('event-4'), 'waiting', '非重试遭遇团灭不得完成 event-4');
    assert.equal(h.session.storyWorld.encounter(encounterId)?.status, 'active', '非重试遭遇团灭不上报 lost');
    assert.equal(h.director.runtime.eventStatus('event-5'), 'idle', 'event-4 未完成时 event-5 不应触发');
    assert.equal(checkpoint.peek()!.session.storyWorld.encounters.some(entry => entry.status === 'lost'), false);
    assert.equal(checkpoint.peek()!.session.runtime.completedEvents.includes('event-4'), false);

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
    assert.equal(restored.session.runtimeState.completedEvents.includes('event-4'), false);
    assert.equal(restored.session.storyWorld.activeEncounters.some(entry => entry.definitionId === 'event-4-battle'), false);
    assert.equal(restored.session.status('grafton-mission'), 'active');

    const savedClass = content.storyClasses.classes.find(entry => entry.id === restored.session.hero!.classId);
    const savedRecord = captureSaveGame(
      restored.session,
      restored.world,
      saveSummary(restored.session, { id: restored.map.id, name: restored.map.name }, {
        name: savedClass?.name ?? restored.session.hero!.classId,
        portrait: content.world.portraits.kiyan?.file ?? 'assets/portraits/kiyan.png',
      }),
    );
    const re = createStoryTestRuntime(content, { saved: savedRecord, targetQuestId: 'grafton-mission' });
    try {
      re.travelToMapEntrance('silent-cave-depths');
      await re.settle();
      assert.ok(
        re.session.storyWorld.activeEncounters.some(entry => entry.definitionId === 'event-4-battle'),
        '恢复检查点后再次进入应能重新挑战 event-4 遭遇',
      );
      assert.equal(re.director.runtime.eventStatus('event-4'), 'waiting');
      await re.winActiveEncounters();
      assert.ok(re.session.runtimeState.completedEvents.includes('event-4'), '重新挑战获胜后 event-4 应完成');
      assert.ok(re.session.runtimeState.completedEvents.includes('event-5'), 'event-4 获胜后应推进 event-5');
      assert.equal(re.session.status('grafton-mission'), 'ready');
    } finally {
      re.dispose();
    }
  } finally {
    h.dispose();
  }
});

test('团灭面板读取旧档不会把当前局的古剑与败退进度合并进去', async () => {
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
    assert.equal(h.session.status('quest-11'), 'active');
    const encounter = h.session.storyWorld.activeEncounters.find(entry => entry.definitionId === 'event-quest-11-ambush-battle');
    assert.ok(encounter, 'quest-11 接取后应进入狼群遭遇战');
    const encounterId = encounter.id;

    const oldSave = h.saveGame();
    h.session.legendaryWeapons.markPulled(mapId, 'sword-current-run');

    const scene = buildTestWorldScene(WorldScene, {
      map,
      app: { session: h.session, director: h.director, ui: h.ui },
    });
    h.session.hero!.setHealth(0);
    scene.handleCombatDefeat();
    for (let step = 0; step < 200; step++) {
      await new Promise<void>(resolve => setImmediate(resolve));
      if (!h.director.busy && h.session.storyWorld.encounter(encounterId)?.status === 'lost') break;
    }
    assert.equal(h.session.storyWorld.encounter(encounterId)?.status, 'lost');
    assert.equal(h.director.runtime.eventStatus('event-quest-11-ambush'), 'completed');

    let shutdown: (() => void) | undefined;
    let installed: Session | undefined;
    let startedKey: string | undefined;
    const sourceScene = {
      sys: { isActive: () => true, isPaused: () => false, settings: { key: SCENE_KEYS.world } },
      events: { once(_event: string, listener: () => void) { shutdown = listener; } },
      scene: { start() {} },
    };
    const app = {
      mode: 'game',
      suspended: false,
      campaign: content.campaign,
      world: content.world,
      items: content.items,
      storyClasses: content.storyClasses,
      characterStats: content.stats,
      battleCatalog: content.battle,
      companions: content.companions,
      session: h.session,
      saves: { refresh: async () => false, inspect: () => ({ kind: 'ok' as const, game: oldSave }) },
      content: {
        storyClasses: async () => content.storyClasses,
        map: async () => map,
      },
      ui: {
        ready: true,
        defeated: true,
        loading() {},
        loaded() {},
        setMode() {},
      },
      game: {
        scene: {
          stop() { shutdown?.(); },
          start(key: string) { startedKey = key; },
        },
      },
      releaseResidentCombat() {},
    };
    const ctx = {
      app,
      hooks: {
        prepareStory: async () => {},
        prepareMenuCore: async () => {},
        refreshMenuWhenReady() {},
        cancelCommonPreload() {},
        recordSceneChange() {},
        remeasureRefreshAfterStart() {},
      },
      savedGameLoader: new SavedGameLoader(),
      lifetime: { current: new AbortController() },
      rawWorldScene: () => ({ loadingWorld: false }),
      currentScene: () => sourceScene,
      stopCurrentWork() {},
      stopStoryStage() {},
      installSession(session: Session) {
        installed = session;
        app.session = session;
      },
    };
    await resumeSavedSlot(ctx as unknown as SessionRuntimeContext, 0);

    assert.ok(installed, '读档应装配旧档对应的新会话');
    assert.equal(startedKey, SCENE_KEYS.world);
    assert.equal(installed.legendaryWeapons.isPulled(mapId, 'sword-current-run'), false, '读取旧档不得带入当前局新拔出的古剑');
    assert.equal(installed.storyWorld.encounter(encounterId)?.status, 'active', '读取旧档不得带入当前局的遭遇败退');
    assert.equal(installed.runtimeState.completedEvents.includes('event-quest-11-ambush'), false, '读取旧档不得带入当前局完成的事件');
    assert.equal(installed.status('quest-11'), 'active');
  } finally {
    h.dispose();
  }
});
