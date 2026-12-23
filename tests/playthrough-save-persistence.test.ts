// @playthrough-sim 模拟真实游玩测试：除非用户明确要求，不要运行
import assert from 'node:assert/strict';
import test from 'node:test';
import { createStoryTestRuntime, type QuestHarnessContent } from './support/story-test-runtime.ts';
import { createMiniQuestWorld } from './support/quest-mini-world.ts';
import { buildTestWorldScene, loadWorldSceneClass } from './support/world-scene-fixture.ts';
import { buildStoryTriggerIndex } from '../src/domain/story-trigger-index.ts';
import { claimStoryTrigger } from '../src/domain/story-trigger-occupancy.ts';
import { isWorldEntityVisible } from '../src/domain/world-entity-visibility.ts';
import type { TravelDestination } from '../src/domain/content.ts';
import type { PerformanceAction } from '../src/domain/story-performance.ts';
import { SAVE_FORMAT, SaveSlots } from '../src/domain/save-game.ts';
import { prepareSavedGame } from '../src/application/saved-game.ts';
import type { StoryWorldViewSnapshot } from '../src/application/world-snapshot.ts';
import { IndexedDbSaveStorage } from '../src/application/save-storage.ts';

const RUN_LEGACY_KEY = 'inotia4.story.v1.slot0';

function createSaveContent(): QuestHarnessContent {
  const content = createMiniQuestWorld();
  const template = content.world.actors.kiyan!;
  content.world.actors['save-chest'] = {
    ...template,
    id: 'save-chest',
    name: '存档测试宝箱',
    description: '装有补给的宝箱。',
    portrait: null,
    chest: 'ordinary',
  };
  const camp = content.maps.get('camp')!;
  camp.entities.push({ id: 'ent-save-chest', actor: 'save-chest', x: 32, y: 32, flip: false });
  return content;
}

function createLegacyStorage() {
  const entries = new Map<string, string>();
  return {
    entries,
    get length(): number { return entries.size; },
    key(index: number): string | null { return [...entries.keys()][index] ?? null; },
    getItem(key: string): string | null { return entries.get(key) ?? null; },
    setItem(key: string, value: string): void { entries.set(key, value); },
    removeItem(key: string): void { entries.delete(key); },
  };
}

type StoryRuntime = ReturnType<typeof createStoryTestRuntime>;

function buildWorldSceneForRestore(
  WorldScene: Awaited<ReturnType<typeof loadWorldSceneClass>>,
  landing: TravelDestination,
  onProjected: (location: TravelDestination | undefined) => void,
) {
  return buildTestWorldScene(WorldScene, {
    map: { id: landing.map, name: landing.map },
    player: { container: {} },
    movement: { position: () => ({ x: landing.x, y: landing.y }) },
    facing: landing.facing,
    app: { ui: {}, session: { hasLivingMember: true } },
    sceneOverrides: {
      captureStoryScene: () => undefined,
      projectStoryWorld: async (_stage: unknown, _signal: AbortSignal, restoredLocation?: TravelDestination) => {
        onProjected(restoredLocation);
      },
      syncControlledCharacter() {},
    },
  });
}

function visibleState(runtime: StoryRuntime, content: QuestHarnessContent, chestEntityId: string) {
  const session = runtime.session;
  const location = session.storyWorld.currentLocation;
  const camp = content.maps.get('camp')!;
  const chestEntity = camp.entities.find(entity => entity.id === chestEntityId)!;
  const chestActor = content.world.actors[chestEntity.actor]!;
  const mainQuest = session.quests.get('q-main-hunt');
  const questStatuses: Record<string, string> = {};
  for (const quest of content.campaign.quests) {
    const status = session.status(quest.id);
    if (status !== 'locked') questStatuses[quest.id] = status;
  }
  return {
    location: location ? { ...location } : undefined,
    classId: session.character?.classId ?? session.hero?.classId,
    money: session.money,
    questStatus: session.status('q-main-hunt'),
    questGoals: mainQuest ? { ...mainQuest.goals } : undefined,
    questStatuses,
    flags: [...session.flags].sort(),
    completedEvents: [...session.runtimeState.completedEvents].sort(),
    activeEncounters: session.storyWorld.activeEncounters.map(encounter => encounter.id),
    chestOpened: session.chests.isOpened('camp', chestEntityId),
    chestVisible: isWorldEntityVisible(session, { mapId: 'camp', entity: chestEntity, actor: chestActor }),
    triggerContacts: structuredClone(runtime.triggerContacts),
    campEntities: runtime.visibleEntities('camp').map(entity => `${entity.id}:${entity.actor}@${entity.x},${entity.y}`).sort(),
    wildsEntities: runtime.visibleEntities('wilds').map(entity => `${entity.id}:${entity.actor}@${entity.x},${entity.y}`).sort(),
    bag: session.bag.entries.map(entry => `${entry.item}x${entry.quantity}`).sort(),
  };
}

test('正式存档经持久化存储往返恢复进行中任务、已开宝箱、触发接触、跨图落点与演出清场状态，连续两次读档不重演事件', async () => {
  const content = createSaveContent();
  const stageActions: PerformanceAction[] = [];
  const runtime = createStoryTestRuntime(content, {
    onStageAction: action => { stageActions.push(action); },
  });
  const restorers: StoryRuntime[] = [];
  try {
    await runtime.settle();
    const acceptEvent = content.campaign.events.find(event => event.id === 'ev-accept-main')!;
    await runtime.fireStoryEvent(acceptEvent);
    await runtime.settle();

    assert.equal(runtime.session.status('q-main-hunt'), 'active', '事件接取后主线任务处于进行中');
    assert.ok(runtime.session.runtimeState.completedEvents.includes('ev-accept-main'));
    assert.ok(stageActions.some(action => action.type === 'stage'), '接取事件真实执行过舞台演出');
    assert.equal(runtime.session.runtimeState.runs.every(run => run.stage === undefined), true, '演出清场后剧情运行不残留舞台快照');
    assert.equal(runtime.director.busy, false);
    assert.equal(runtime.ui.dialogueLine, undefined);
    assert.equal(runtime.ui.pending, null);
    assert.equal(runtime.ui.quest, undefined);
    assert.equal(runtime.ui.choices, undefined);
    assert.deepEqual(runtime.log.errors, []);

    const camp = content.maps.get('camp')!;
    const chestEntity = camp.entities.find(entity => entity.id === 'ent-save-chest')!;
    assert.equal(
      isWorldEntityVisible(runtime.session, { mapId: 'camp', entity: chestEntity, actor: content.world.actors['save-chest']! }),
      true,
      '开箱前宝箱可见',
    );
    assert.equal(runtime.session.openChest({
      map: camp,
      entity: chestEntity.id,
      kind: 'ordinary',
      position: { x: chestEntity.x, y: chestEntity.y },
      catalog: content.drops,
      stats: content.stats,
      landing: () => ({ x: chestEntity.x, y: chestEntity.y }),
    }), true, '玩家真实打开宝箱');
    assert.equal(runtime.session.chests.isOpened('camp', chestEntity.id), true);
    assert.equal(
      isWorldEntityVisible(runtime.session, { mapId: 'camp', entity: chestEntity, actor: content.world.actors['save-chest']! }),
      false,
      '开箱后按正式可见性规则宝箱不再可见',
    );

    runtime.travelToMapEntrance('wilds');
    await runtime.settle();
    const arrived = runtime.session.storyWorld.currentLocation!;
    assert.equal(arrived.map, 'wilds', '通过正式出口跨图进入猎场');
    const cells = runtime.reachableCellsWithDynamicObstacles('wilds').cells;
    const landingCell = cells.find(cell => cell.x !== arrived.x || cell.y !== arrived.y) ?? arrived;
    assert.equal(runtime.session.movePlayer({ map: 'wilds', x: landingCell.x, y: landingCell.y, facing: 'east' }), true);
    await runtime.settle();
    const landing: TravelDestination = { ...runtime.session.storyWorld.currentLocation! };
    assert.equal(landing.map, 'wilds');
    assert.equal(landing.facing, 'east');

    const triggerContacts = { regions: ['ev-accept-main'], characters: ['ent-seal'], nearEvents: ['ev-seal-prompt'] };
    runtime.setTriggerContacts(triggerContacts);
    const before = visibleState(runtime, content, chestEntity.id);
    assert.equal(before.chestOpened, true);
    assert.equal(before.chestVisible, false);
    assert.equal(before.questStatus, 'active');
    assert.deepEqual(before.triggerContacts, triggerContacts);
    assert.deepEqual(before.location, landing);
    assert.equal(runtime.session.runtimeState.runs.every(run => run.stage === undefined), true);

    const record = runtime.saveGame();
    assert.equal(record.format, SAVE_FORMAT);
    const serialized = JSON.stringify(record);
    assert.equal(JSON.parse(serialized).format, SAVE_FORMAT);

    const legacy = createLegacyStorage();
    const storage = new IndexedDbSaveStorage({
      legacyStorage: legacy,
      createBroadcastChannel: () => undefined,
    });
    await storage.ready();
    const slots = new SaveSlots<StoryWorldViewSnapshot>(storage);
    slots.write(0, record);
    const storedRaw = legacy.getItem(RUN_LEGACY_KEY);
    assert.ok(storedRaw, '存档经正式存储写入本机键');
    assert.deepEqual(JSON.parse(storedRaw), record);
    const summary = slots.peek(0);
    assert.equal(summary.kind, 'ok');
    assert.equal(summary.kind === 'ok' ? summary.summary.mapId : undefined, 'wilds');
    const reading = slots.inspect(0);
    assert.equal(reading.kind, 'ok');
    assert.equal(reading.kind === 'ok' ? reading.game.format : undefined, SAVE_FORMAT);

    const loadFromStorage = async (): Promise<StoryRuntime> => {
      const next = slots.inspect(0);
      assert.equal(next.kind, 'ok');
      if (next.kind !== 'ok') throw new Error('存档槽应可读取');
      const prepared = prepareSavedGame(next.game, {
        campaign: content.campaign,
        world: content.world,
        storyClasses: content.storyClasses,
        items: content.items,
        characterStats: content.stats,
        battleCatalog: content.battle,
        companions: content.companions,
      });
      assert.equal(prepared.session.status('q-main-hunt'), 'active', 'prepareSavedGame 读出进行中任务');
      assert.deepEqual(prepared.world.location, landing, 'prepareSavedGame 读出跨图落点');
      assert.deepEqual(prepared.world.triggerContacts, triggerContacts, 'prepareSavedGame 读出触发接触表');
      const restored = createStoryTestRuntime(content, { saved: next.game });
      restorers.push(restored);
      await restored.settle();
      return restored;
    };

    const first = await loadFromStorage();
    assert.deepEqual(visibleState(first, content, chestEntity.id), before, '第一次读档后玩家可见状态与存档前一致');
    assert.deepEqual(first.triggerContacts, triggerContacts, '正式存档链保留三类触发接触表');
    assert.equal(first.session.status('q-main-hunt'), 'active');
    assert.equal(first.session.chests.isOpened('camp', chestEntity.id), true);
    assert.deepEqual(first.session.storyWorld.currentLocation, landing);
    assert.equal(first.session.runtimeState.runs.every(run => run.stage === undefined), true, '读档后演出舞台仍已清场');
    assert.deepEqual(first.log.popups, [], '读档本身不重弹任务窗');
    assert.deepEqual(first.log.dialogues, [], '读档本身不重播对白');
    assert.deepEqual(first.log.errors, []);

    assert.equal(await first.director.trigger({ id: 'ev-accept-main', script: 'event-accept-main' }), false, '已完成事件读档后不能再次触发');
    const campCharacters = first.visibleEntities('camp').map(entity => ({ entity, container: { visible: true } }));
    const triggerIndex = buildStoryTriggerIndex(content.campaign, 'camp', campCharacters);
    const occupied = new Set(first.triggerContacts.regions);
    const duplicateClaim = claimStoryTrigger(
      triggerIndex.regionEvents,
      occupied,
      event => event.id === 'ev-accept-main',
      event => event.id,
    );
    assert.equal(duplicateClaim, null, '仍站在触发区域时读档不会重新触发同一区域事件');
    assert.deepEqual(visibleState(first, content, chestEntity.id), before, '读档后尝试重触发不改动玩家状态');
    assert.equal(legacy.getItem(RUN_LEGACY_KEY) === storedRaw, true, '读档不改写存档原文');

    const second = await loadFromStorage();
    assert.deepEqual(visibleState(second, content, chestEntity.id), before, '连续第二次读档状态仍与存档前一致');
    assert.deepEqual(second.log.popups, []);
    assert.deepEqual(second.log.dialogues, []);
    assert.equal(await second.director.trigger({ id: 'ev-accept-main', script: 'event-accept-main' }), false);
    assert.deepEqual(visibleState(second, content, chestEntity.id), before);
    assert.equal(legacy.getItem(RUN_LEGACY_KEY) === storedRaw, true, '连续读档不改写存档原文');

    const WorldScene = await loadWorldSceneClass();
    let projectedLocation: TravelDestination | undefined;
    const scene = buildWorldSceneForRestore(WorldScene, landing, restoredLocation => { projectedLocation = restoredLocation; });
    await scene.restoreStoryWorld(record.world, new AbortController().signal);
    assert.deepEqual(projectedLocation, landing, 'restoreStoryWorld 把跨图落点交给世界投影');
    assert.deepEqual(scene.triggers.captureContacts(), triggerContacts, 'restoreStoryWorld 恢复三类触发接触表');
  } finally {
    for (const restorer of restorers) restorer.dispose();
    runtime.dispose();
  }
});