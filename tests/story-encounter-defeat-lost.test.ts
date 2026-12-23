import assert from 'node:assert/strict';
import test from 'node:test';
import { parseCampaign } from '../src/application/content-validation.ts';
import { SCENE_KEYS } from '../src/application/scene-keys.ts';
import { SavedGameLoader } from '../src/application/saved-game-loader.ts';
import { prepareCheckpointGame } from '../src/application/saved-game.ts';
import type { StoryWorldViewSnapshot } from '../src/application/world-snapshot.ts';
import { captureSaveGame, saveSummary } from '../src/domain/save-game.ts';
import type { Session } from '../src/domain/session.ts';
import { SessionCheckpoint } from '../src/domain/session-checkpoint.ts';
import type { StoryCommand } from '../src/domain/story-graph.ts';
import { resumeSavedSlot } from '../src/session-handover.ts';
import type { SessionRuntimeContext } from '../src/session-lifecycle-types.ts';
import { buildTestWorldScene, loadWorldSceneClass } from './support/world-scene-fixture.ts';
import { createMiniQuestWorld } from './support/quest-mini-world.ts';
import { createStoryTestRuntime, type QuestHarnessContent } from './support/story-test-runtime.ts';

const WorldScene = await loadWorldSceneClass();

function createEncounterContent(withRetry: boolean): QuestHarnessContent {
  const mini = createMiniQuestWorld();
  const eventIds = withRetry ? ['ev-ambush', 'ev-giver', 'ev-retry'] : ['ev-ambush', 'ev-giver'];
  const acceptCommand: StoryCommand = { type: 'quest', command: { type: 'accept', quest: 'q-retry' } };
  const scripts: Record<string, unknown> = {
    'event-start': {
      owner: { kind: 'event', event: 'ev-start' },
      entry: 'done',
      nodes: [{ id: 'done', presentation: [], commands: [], exit: { type: 'end' } }],
    },
    'event-giver': {
      owner: { kind: 'event', event: 'ev-giver' },
      entry: 'accept',
      nodes: [{ id: 'accept', presentation: [], commands: [acceptCommand], exit: { type: 'end' } }],
    },
    'event-ambush': {
      owner: { kind: 'event', event: 'ev-ambush' },
      entry: 'start',
      nodes: [
        {
          id: 'start',
          presentation: [],
          commands: [],
          exit: {
            type: 'waitEncounter',
            encounter: {
              id: 'ambush-battle',
              map: 'wilds',
              status: 'prepared',
              spawns: [{ id: 'golem', enemyId: 'enemy-guardian-golem-1', x: 96, y: 96 }],
            },
            outcomes: {
              won: { script: 'event-ambush', node: 'battle-won' },
              lost: { script: 'event-ambush', node: 'battle-lost' },
            },
          },
        },
        {
          id: 'battle-won',
          presentation: [],
          commands: [{ type: 'flag', flag: 'ambush-won', value: true }],
          exit: { type: 'end' },
        },
        { id: 'battle-lost', presentation: [], commands: [], exit: { type: 'end' } },
      ],
    },
    ...(withRetry
      ? {
          'event-retry': {
            owner: { kind: 'event', event: 'ev-retry' },
            entry: 'retry',
            nodes: [{
              id: 'retry',
              presentation: [],
              commands: [{ type: 'flag', flag: 'retry-offered', value: true }],
              exit: { type: 'end' },
            }],
          },
        }
      : {}),
  };

  const campaign = parseCampaign({
    version: 2,
    contentVersion: 1,
    start: { map: 'camp', x: 64, y: 80, facing: 'south', actor: 'kiyan', script: 'event-start' },
    questGroups: [{ id: 'grp-main', title: '主线', kind: 'main', questIds: ['q-retry'] }],
    quests: [{
      id: 'q-retry',
      groupId: 'grp-main',
      eventIds,
      storyEventIds: [],
      nextQuestIds: [],
      title: '清剿伏兵',
      description: '击败伏兵。',
      giver: 'captain',
      giverCharacterId: 'npc-captain',
      delivery: 'captain',
      deliveryCharacterId: 'npc-captain',
      guidance: { available: '', active: '' },
      goals: [{ id: 'hunt', kind: 'defeat', target: 'enemy-reagents-1', quantity: 1, label: '魔物' }],
      availableWhen: { type: 'all', conditions: [] },
      completion: 'all',
      repeat: false,
      handoverItems: [],
      rewards: { experience: 0, money: 0, items: [] },
      offerScript: null,
      completeScript: null,
      progressText: '',
      completeText: '',
    }],
    placements: [],
    scripts,
    events: [
      {
        id: 'ev-start',
        source: 'start',
        script: 'event-start',
        questIds: [],
        storyQuestIds: [],
        storyRole: 'world',
        place: { type: 'fixed', map: 'camp', x: 64, y: 80, source: 'campaign-start' },
      },
      {
        id: 'ev-giver',
        source: 'near',
        map: 'camp',
        near: 'captain',
        nearCharacterId: 'npc-captain',
        script: 'event-giver',
        questIds: ['q-retry'],
        storyQuestIds: [],
        place: { type: 'fixed', map: 'camp', x: 64, y: 64, source: 'event-near' },
      },
      {
        id: 'ev-ambush',
        source: 'map-entry',
        map: 'wilds',
        script: 'event-ambush',
        questIds: ['q-retry'],
        storyQuestIds: [],
        condition: { type: 'quest', quest: 'q-retry', status: 'active' },
        place: { type: 'fixed', map: 'wilds', x: 24, y: 80, source: 'event-region' },
      },
      ...(withRetry
        ? [{
            id: 'ev-retry',
            source: 'near' as const,
            map: 'camp',
            near: 'captain',
            nearCharacterId: 'npc-captain',
            repeat: true,
            script: 'event-retry',
            questIds: ['q-retry'],
            storyQuestIds: [],
            condition: {
              type: 'all' as const,
              conditions: [
                { type: 'quest' as const, quest: 'q-retry', status: 'active' as const },
                { type: 'encounter' as const, encounter: 'ambush-battle', status: 'lost' as const },
              ],
            },
            place: { type: 'fixed' as const, map: 'camp', x: 64, y: 64, source: 'event-near' },
          }]
        : []),
    ],
  });
  return { ...mini, campaign };
}

const savedGameContentOf = (content: QuestHarnessContent) => ({
  campaign: content.campaign,
  world: content.world,
  storyClasses: content.storyClasses,
  items: content.items,
  characterStats: content.stats,
  battleCatalog: content.battle,
  companions: content.companions,
});

test('团灭结算进行中的重试剧情遭遇为 lost，并让重试事件在检查点恢复后仍然可见', async () => {
  const content = createEncounterContent(true);
  const h = createStoryTestRuntime(content);
  try {
    const captain = content.maps.get('camp')!.entities.find(entity => entity.characterId === 'npc-captain')!;
    await h.interactWithEntity(captain, 'camp');
    assert.equal(h.session.status('q-retry'), 'active', '与队长交互后应接取任务');

    h.travelToMapEntrance('wilds');
    await h.settle();
    const activeEncounter = h.session.storyWorld.activeEncounters.find(encounter => encounter.definitionId === 'ambush-battle');
    assert.ok(activeEncounter, '进入猎场应触发伏兵遭遇战');
    const encounterId = activeEncounter.id;
    assert.equal(h.director.runtime.eventStatus('ev-ambush'), 'waiting');

    const map = content.maps.get('wilds')!;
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
    // 模拟团灭前置：只把主角血量置零，随后必须走真实 WorldScene.handleCombatDefeat 入口。
    h.session.hero!.setHealth(0);
    scene.handleCombatDefeat();

    for (let step = 0; step < 200; step++) {
      await new Promise<void>(resolve => setImmediate(resolve));
      if (!h.director.busy && h.session.storyWorld.encounter(encounterId)?.status === 'lost') break;
    }
    assert.equal(h.session.storyWorld.encounter(encounterId)?.status, 'lost', '团灭应按正式 lost 分支结算遭遇');
    assert.equal(h.director.runtime.eventStatus('ev-ambush'), 'completed', 'battle-lost 节点应结束并完成事件');
    assert.equal(h.session.runtimeState.runs.some(run => run.status === 'waiting'), false, '等待运行应随战败结算清退');
    assert.equal(h.session.status('q-retry'), 'active', '战败后任务保持 active 以便重试');
    assert.equal(h.session.nearEvent(captain, 'camp')?.id, 'ev-retry', '队长处应出现重试事件');

    assert.equal(checkpoint.peek()!.session.storyWorld.encounters.find(encounter => encounter.id === encounterId)?.status, 'lost', '检查点快照应包含败退结果');
    const restored = prepareCheckpointGame(checkpoint.peek()!, savedGameContentOf(content), h.session);
    assert.equal(restored.session.hasLivingMember, true, '返回检查点后队伍应有存活成员');
    assert.equal(restored.session.status('q-retry'), 'active');
    assert.equal(restored.session.storyWorld.encounter(encounterId)?.status, 'lost', '恢复检查点不得丢掉 lost 状态');
    assert.equal(restored.session.runtimeState.runs.some(run => run.status === 'waiting'), false, '恢复后不得残留等待中的遭遇');
    assert.equal(restored.session.nearEvent(captain, 'camp')?.id, 'ev-retry', '恢复后重试事件仍可见');
  } finally {
    h.dispose();
  }
});

test('非重试遭遇团灭不写入 lost，恢复检查点后事件未完成并可重新挑战', async () => {
  const content = createEncounterContent(false);
  const h = createStoryTestRuntime(content);
  try {
    const captain = content.maps.get('camp')!.entities.find(entity => entity.characterId === 'npc-captain')!;
    await h.interactWithEntity(captain, 'camp');
    assert.equal(h.session.status('q-retry'), 'active');

    // 在进入猎场、触发遭遇战前保存检查点。
    const map = content.maps.get('camp')!;
    const checkpoint = new SessionCheckpoint<StoryWorldViewSnapshot>();
    assert.equal(checkpoint.capture(h.session, { mapId: map.id, mapName: map.name, savedAt: 1 }, {
      location: { ...h.session.storyWorld.currentLocation! },
      generatedEntities: [],
    }), true);
    assert.equal(h.director.runtime.eventStatus('ev-ambush'), 'idle');

    h.travelToMapEntrance('wilds');
    await h.settle();
    const encounter = h.session.storyWorld.activeEncounters.find(entry => entry.definitionId === 'ambush-battle');
    assert.ok(encounter, '进入猎场应触发伏兵遭遇战');
    const encounterId = encounter.id;
    assert.equal(h.director.runtime.eventStatus('ev-ambush'), 'waiting');

    const scene = buildTestWorldScene(WorldScene, {
      map: content.maps.get('wilds')!,
      app: { session: h.session, director: h.director, ui: h.ui, checkpoint },
    });
    // 模拟团灭前置：只把主角血量置零，随后必须走真实 WorldScene.handleCombatDefeat 入口。
    h.session.hero!.setHealth(0);
    scene.handleCombatDefeat();
    for (let step = 0; step < 50; step++) await new Promise<void>(resolve => setImmediate(resolve));
    await h.settle();

    assert.equal(h.director.runtime.eventStatus('ev-ambush'), 'waiting', '非重试遭遇团灭不得完成事件');
    assert.equal(h.session.storyWorld.encounter(encounterId)?.status, 'active', '非重试遭遇团灭不上报 lost');
    assert.equal(h.session.runtimeState.completedEvents.includes('ev-ambush'), false);
    assert.equal(checkpoint.peek()!.session.storyWorld.encounters.some(entry => entry.status === 'lost'), false);
    assert.equal(checkpoint.peek()!.session.runtime.completedEvents.includes('ev-ambush'), false);

    const restored = prepareCheckpointGame(checkpoint.peek()!, savedGameContentOf(content), h.session);
    assert.equal(restored.session.hasLivingMember, true, '返回检查点后队伍应有存活成员');
    assert.equal(restored.session.runtimeState.completedEvents.includes('ev-ambush'), false);
    assert.equal(restored.session.storyWorld.activeEncounters.some(entry => entry.definitionId === 'ambush-battle'), false);
    assert.equal(restored.session.status('q-retry'), 'active');

    const savedClass = content.storyClasses.classes.find(entry => entry.id === restored.session.hero!.classId);
    const savedRecord = captureSaveGame(
      restored.session,
      restored.world,
      saveSummary(restored.session, { id: restored.map.id, name: restored.map.name }, {
        name: savedClass?.name ?? restored.session.hero!.classId,
        portrait: content.world.portraits.kiyan?.file ?? 'assets/portraits/kiyan.png',
      }),
    );
    const re = createStoryTestRuntime(content, { saved: savedRecord });
    try {
      re.travelToMapEntrance('wilds');
      await re.settle();
      assert.equal(
        re.session.storyWorld.activeEncounters.some(entry => entry.definitionId === 'ambush-battle'),
        true,
        '恢复检查点后再次进入猎场应能重新挑战遭遇战',
      );
      assert.equal(re.director.runtime.eventStatus('ev-ambush'), 'waiting');
      await re.winActiveEncounters();
      assert.equal(re.session.runtimeState.completedEvents.includes('ev-ambush'), true, '重新挑战获胜后事件应完成');
      assert.equal(re.session.storyWorld.hasFlag('ambush-won'), true, '胜利分支应执行');
      assert.equal(re.session.status('q-retry'), 'active');
    } finally {
      re.dispose();
    }
  } finally {
    h.dispose();
  }
});

test('团灭面板读取旧档不会把当前局的古剑与败退进度合并进去', async () => {
  const content = createEncounterContent(true);
  const h = createStoryTestRuntime(content);
  try {
    const captain = content.maps.get('camp')!.entities.find(entity => entity.characterId === 'npc-captain')!;
    await h.interactWithEntity(captain, 'camp');
    assert.equal(h.session.status('q-retry'), 'active');

    h.travelToMapEntrance('wilds');
    await h.settle();
    const encounter = h.session.storyWorld.activeEncounters.find(entry => entry.definitionId === 'ambush-battle');
    assert.ok(encounter, '进入猎场应触发伏兵遭遇战');
    const encounterId = encounter.id;

    const oldSave = h.saveGame();
    // 模拟检查点之后的新进度：当前局拔出了古剑；读取更早的旧档不得把这份进度合并进去。
    h.session.legendaryWeapons.markPulled('wilds', 'sword-current-run');

    const map = content.maps.get('wilds')!;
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
    assert.equal(h.director.runtime.eventStatus('ev-ambush'), 'completed');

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
    assert.equal(installed.legendaryWeapons.isPulled('wilds', 'sword-current-run'), false, '读取旧档不得带入当前局新拔出的古剑');
    assert.equal(installed.storyWorld.encounter(encounterId)?.status, 'active', '读取旧档不得带入当前局的遭遇败退');
    assert.equal(installed.runtimeState.completedEvents.includes('ev-ambush'), false, '读取旧档不得带入当前局完成的事件');
    assert.equal(installed.status('q-retry'), 'active');
  } finally {
    h.dispose();
  }
});