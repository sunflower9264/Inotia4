import assert from 'node:assert/strict';
import { setImmediate as tick } from 'node:timers/promises';
import test from 'node:test';
import type { Campaign } from '../src/domain/campaign.ts';
import { Session } from '../src/domain/session.ts';
import { StoryDirector } from '../src/domain/story-director.ts';
import type { StoryPresentationPort } from '../src/domain/story-performance.ts';
import { GameUI } from '../src/ui/game-ui.ts';
import { buildTestWorldScene, loadWorldSceneClass } from './support/world-scene-fixture.ts';

const WorldScene = await loadWorldSceneClass();
const BATTLE_MAP = 'battle-map';
const presentation = { begin() {}, async execute() {}, async finish() {}, async release() {} };
const spawn = (enemyId: string) => ({ id: 'killed:' + enemyId, enemyId, x: 0, y: 0 });
async function idle(director: StoryDirector): Promise<void> {
  for (let i = 0; i < 50; i++) { await tick(); if (!director.busy) return; }
  assert.fail('导演没有在有限调度次数内空闲');
}

/** 合成最小战役：只声明两条战斗事件脚本，用来验证击败触发、输入锁与出口等待的通用规则。 */
function syntheticCampaign(): Campaign {
  const stage = {
    type: 'stage' as const,
    map: BATTLE_MAP,
    x: 32,
    y: 32,
    facing: 'south' as const,
    playerVisible: true,
    cast: [],
  };
  const eventScript = (flag: string) => ({
    entry: 'scene',
    nodes: [
      {
        id: 'scene',
        presentation: [stage],
        commands: [{ type: 'flag' as const, flag, value: true }],
        exit: { type: 'end' as const },
      },
    ],
  });
  return {
    version: 2,
    contentVersion: 1,
    start: { map: BATTLE_MAP, x: 0, y: 0, actor: 'hero', facing: 'south', script: 'intro' },
    scripts: {
      intro: { entry: 'done', nodes: [{ id: 'done', presentation: [], commands: [], exit: { type: 'end' } }] },
      'event-werewolf': eventScript('werewolf-story-played'),
      'event-zahad': eventScript('zahad-story-played'),
    },
    questGroups: [],
    quests: [],
    placements: [],
    events: [
      {
        id: 'event-werewolf',
        source: 'battle',
        battleTrigger: { kind: 'defeat', enemy: 'enemy-head-werewolf-1' },
        script: 'event-werewolf',
        condition: { type: 'all', conditions: [] },
        place: { type: 'current' },
        questIds: [],
        storyQuestIds: [],
      },
      {
        id: 'event-zahad',
        source: 'battle',
        battleTrigger: { kind: 'defeat', enemy: 'enemy-zahad-kuruhatt-1' },
        script: 'event-zahad',
        condition: { type: 'all', conditions: [] },
        place: { type: 'current' },
        questIds: [],
        storyQuestIds: [],
      },
    ],
  };
}

const campaign = syntheticCampaign();

function harness(
  content: Campaign = campaign,
  presentationPort: StoryPresentationPort = presentation,
  player?: { level: number; health: number; maxHealth: number; mana: number; maxMana: number; experience: number; nextLevelExperience: number },
) {
  const session = new Session(content, player), ui = new GameUI(), visible: Record<string, boolean | undefined> = {}, locks: boolean[] = [];
  ui.mode = 'game'; ui.ready = true;
  ui.dialogue = async () => {}; ui.choice = async (_prompt, options) => options[0]; ui.questPopup = async () => {};
  const counters = { resets: 0, stops: 0, idleAssignments: 0, pauses: [] as boolean[] };
  const view = (name: string) => ({ setVisible(value: boolean) { visible[name] = value; } });
  const overhead = view('overhead');
  const host = buildTestWorldScene(WorldScene, {
    app: { ui, suspended: false, session },
    player: { container: {} },
    movement: { stop() { counters.stops++; } },
    combat: { setPaused(value: boolean) { counters.pauses.push(value); }, hasHostileTarget: () => false },
    worldHud: {
      sync(state: { enabled: boolean; backgroundVisible: boolean }) {
        visible.stick = state.enabled;
        visible.controls = state.enabled;
        visible.minimap = state.backgroundVisible;
        visible.statusHud = state.backgroundVisible;
      },
      resetInput() {},
    },
    sceneOverrides: {
      get canControl() { return !ui.locked; },
      get canCombatControl() { return !ui.locked; },
      overheadStatus: overhead,
      refreshCombatTarget() {},
    },
  });
  ui.onStateChange = () => host.syncHud();
  ui.onResetInput = () => { counters.resets++; host.resetInput(); };
  const director = new StoryDirector(content, session, ui, locked => {
    locks.push(locked); ui.lock(locked, 'game'); if (locked) counters.idleAssignments++;
  }, presentationPort);
  (host.app as { director?: StoryDirector }).director = director;
  host.syncHud();
  return { session, ui, director, locks, visible, counters, host };
}

test('syncHud tolerates the boot state before a session is installed', () => {
  const ui = new GameUI();
  ui.mode = 'menu'; ui.ready = false;
  const host = buildTestWorldScene(WorldScene, {
    loadingWorld: true,
    app: { ui, suspended: false, session: undefined },
    player: { container: {} },
    worldHud: { sync() {}, resetInput() {} },
    sceneOverrides: {
      canControl: false,
      sys: { isActive: () => false },
      overheadStatus: { setVisible() {} },
    },
  });
  assert.doesNotThrow(() => host.syncHud());
});

test('a defeat with no matching battle event leaves the input, the pose and the HUD untouched', async () => {
  const h = harness();
  assert.deepEqual(campaign.events.filter(event => event.battleTrigger?.kind === 'defeat' && event.battleTrigger.enemy === 'enemy-wolf-1'), []);
  const beforeVisible = { ...h.visible };
  const factBefore = h.session.captureState().factSequences.find(([source]) => source === 'combat')?.[1] ?? 0;

  h.session.enemyDefeated(spawn('enemy-wolf-1'));

  assert.deepEqual(h.locks, []); assert.equal(h.ui.locked, false); assert.equal(h.director.busy, false);
  assert.deepEqual(h.visible, beforeVisible);
  await idle(h.director);
  assert.deepEqual(h.locks, []); assert.equal(h.ui.locked, false);
  assert.deepEqual(h.visible, beforeVisible);
  assert.deepEqual(h.counters, { resets: 0, stops: 0, idleAssignments: 0, pauses: [] });
  assert.deepEqual(h.director.runtime.snapshot().runs, []);

  const factAfter = h.session.captureState().factSequences.find(([source]) => source === 'combat')?.[1] ?? 0;
  assert.equal(factAfter, factBefore + 1);
  h.director.dispose();
});

for (const [enemy, eventId, flag] of [
  ['enemy-head-werewolf-1', 'event-werewolf', 'werewolf-story-played'],
  ['enemy-zahad-kuruhatt-1', 'event-zahad', 'zahad-story-played'],
] as const) test(`${eventId} still takes the lock exactly once and plays exactly once`, async () => {
  let stages = 0;
  const countingPresentation: StoryPresentationPort = {
    ...presentation,
    async execute(action) { if (action.type === 'stage') stages++; },
  };
  const h = harness(campaign, countingPresentation);
  h.session.applyStoryCommands([{ type: 'travel', destination: { map: BATTLE_MAP, x: 0, y: 0, facing: 'south' } }]);

  h.session.enemyDefeated(spawn(enemy)); await idle(h.director);
  assert.deepEqual(h.locks, [true, false]);
  assert.equal(h.director.runtime.eventStatus(eventId), 'completed');
  assert.equal(h.session.storyWorld.hasFlag(flag), true, '战斗剧情命令应已提交');
  assert.equal(stages, 1, '战斗剧情舞台应播放一次');
  assert.equal(h.director.busy, false); assert.equal(h.ui.locked, false);

  h.session.enemyDefeated(spawn(enemy)); await idle(h.director);
  assert.deepEqual(h.locks, [true, false]);
  assert.equal(stages, 1, '同一战斗事件完成后不得重播');
  h.director.dispose();
});

test('an exit waits for the battle story triggered by the last settled kill and plays it on the old map', async () => {
  let session!: Session;
  const stageLocations: (string | undefined)[] = [];
  const presentationPort = {
    begin(_signal?: AbortSignal, stage?: unknown) { if (stage) stageLocations.push(session.storyWorld.currentLocation?.map); },
    async execute(action: { type: string }) { if (action.type === 'stage') stageLocations.push(session.storyWorld.currentLocation?.map); },
    async finish() {},
    async release() {},
  };
  const h = harness(campaign, presentationPort, { level: 1, health: 10, maxHealth: 10, mana: 0, maxMana: 0, experience: 0, nextLevelExperience: 1 });
  session = h.session;
  h.session.applyStoryCommands([{ type: 'travel', destination: { map: BATTLE_MAP, x: 0, y: 0, facing: 'south' } }]);

  const restarts: unknown[] = [];
  const scene = h.host as unknown as {
    combat: { setPaused(value: boolean): void; hasHostileTarget(): boolean; settleForSave(): void; finishMapVisit(): void };
    scene: { restart(options: unknown): void };
    exitAvailable(): boolean;
    beginWorldSwitch(): void;
  };
  scene.combat = {
    setPaused() {},
    hasHostileTarget: () => false,
    settleForSave() { h.session.enemyDefeated(spawn('enemy-head-werewolf-1')); },
    finishMapVisit() {},
  };
  scene.exitAvailable = () => true;
  scene.beginWorldSwitch = () => {};
  scene.scene = { restart(options: unknown) { restarts.push(options); } };

  h.host.changeMap({ destination: 'next', x: 0, y: 0, width: 16, height: 16, spawn: { x: 1, y: 2 }, facing: 'south', exitFacing: 'any' });
  assert.equal(h.session.storyWorld.currentLocation?.map, BATTLE_MAP, '剧情演完前不得切换会话位置');
  for (let i = 0; i < 200 && restarts.length === 0; i++) await tick();

  assert.ok(stageLocations.length > 0, '触发的战斗剧情应当演出');
  assert.ok(stageLocations.every(map => map === BATTLE_MAP), `舞台必须解析到旧地图：${stageLocations.join(',')}`);
  assert.equal(h.session.storyWorld.currentLocation?.map, 'next', '剧情结束后才执行出口换图');
  assert.equal(restarts.length, 1);
  assert.equal(h.director.runtime.eventStatus('event-werewolf'), 'completed');
  assert.equal(h.session.storyWorld.hasFlag('werewolf-story-played'), true);
  h.director.dispose();
});

test('a wipeout holds story triggers and keeps the load page openable', async () => {
  const h = harness();
  h.session.applyStoryCommands([{ type: 'travel', destination: { map: BATTLE_MAP, x: 0, y: 0, facing: 'south' } }]);
  let loadLocked: boolean | undefined;
  (h.host.app as { openDefeatLoad?: () => boolean }).openDefeatLoad = () => { loadLocked = h.ui.locked; return true; };

  h.ui.lock(true, 'game');
  h.host.handleCombatDefeat();
  assert.equal(h.ui.defeatOpen, true);
  assert.deepEqual([...h.ui.lockOwners], ['defeat'], '团灭界面接管输入，剧情残留的 game 锁已释放');

  h.session.enemyDefeated(spawn('enemy-head-werewolf-1'));
  await idle(h.director);
  assert.equal(h.director.runtime.eventStatus('event-werewolf'), 'idle', '团灭界面出现后战斗剧情不得起演');
  assert.deepEqual(h.director.runtime.snapshot().runs, []);

  h.ui.selectDefeatAction('load');
  assert.equal(loadLocked, false, '打开读档页时不再被残留 game 锁挡住');
  assert.equal(h.ui.locked, false);
  h.director.dispose();
});

test('an unmatched defeat cannot release a story run that already holds the lock', async () => {
  const h = harness();
  let finish!: () => void;
  const running = h.director.run(() => new Promise<void>(resolve => { finish = resolve; }));
  await tick();
  assert.deepEqual(h.locks, [true]);

  h.session.enemyDefeated(spawn('enemy-wolf-1')); await tick(); await tick();
  assert.equal(h.director.busy, true); assert.equal(h.ui.locked, true); assert.deepEqual(h.locks, [true]);

  finish(); await running; await idle(h.director);
  assert.deepEqual(h.locks, [true, false]); assert.equal(h.ui.locked, false);
  h.director.dispose();
});