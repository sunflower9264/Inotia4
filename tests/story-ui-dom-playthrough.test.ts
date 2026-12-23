// @playthrough-sim 模拟真实游玩测试：除非用户明确要求，不要运行
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test, { after } from 'node:test';
import { installMenuDom } from './support/menu-dom.ts';
import {
  actionButtons,
  clickButton,
  clickDialogueBlocker,
  clickUnlabelledButton,
  createDomUiHost,
  flushUi,
  mountFormalUi,
  mountStoryMenu,
  visibleClassTexts,
  visibleDomTexts,
  waitForUi,
} from './support/dom-playthrough-fixture.ts';
import { loadOfficialQuestContent } from './support/quest-e2e-indexes.ts';
import type { Campaign, CampaignQuest } from '../src/domain/campaign.ts';
import type { ControlSkin } from '../src/domain/control-skin.ts';
import type { StoryInterface } from '../src/domain/story-interface.ts';
import type { StoryScript } from '../src/domain/story-graph.ts';
import type { ShopCatalog } from '../src/domain/shop.ts';
import type { MenuPanels } from '../src/domain/menu-panels.ts';
import type { SavedGameContent } from '../src/application/saved-game.ts';
import type { StoryUIContext } from '../src/application/ports.ts';
import type { StoryWorldViewSnapshot } from '../src/application/world-snapshot.ts';
import { StoryDirector } from '../src/domain/story-director.ts';
import { newStorySession } from '../src/domain/story-class.ts';
import { parseCrafting } from '../src/domain/crafting.ts';
import { SAVE_FORMAT, SaveSlots, type SaveStorage } from '../src/domain/save-game.ts';
import { prepareSavedGame } from '../src/application/saved-game.ts';
import { ControlLayoutPreferences } from '../src/ui/control-layout.ts';
import { KeyBindingPreferences } from '../src/application/key-bindings.ts';
import { GameUI } from '../src/ui/game-ui.ts';

const restoreMenuDom = installMenuDom();
after(restoreMenuDom);

const readJson = <T>(name: string): T =>
  JSON.parse(readFileSync(new URL(`../public/content/${name}.json`, import.meta.url), 'utf8')) as T;
const storyInterface = readJson<StoryInterface>('story-interface');
const controlSkin = readJson<ControlSkin>('control-skin');
const menuPanels = readJson<MenuPanels>('menu-panels');
const official = loadOfficialQuestContent();

const DIALOGUE_TEXT = '营地中央的火把在夜风里轻轻摇晃，凯恩想起卓拉德大人交代的任务，转身望向影子丛林的方向。'.repeat(8);

function makeQuest(id: string, title: string): CampaignQuest {
  return {
    id,
    title,
    description: `${title}说明。`,
    guidance: { available: '找营地队长', active: '完成委托', ready: '回报营地队长' },
    completion: 'story',
    repeat: false,
    goals: [],
    onAcceptItems: [],
    itemCompletion: 'all',
    availableWhen: { type: 'all', conditions: [] },
    handoverItems: [],
    rewards: { experience: 120, money: 88, items: [] },
    offerScript: null,
    completeScript: null,
    progressText: `${title}进行中。`,
    completeText: `${title}完成。`,
    giver: 'captain',
    giverCharacterId: 'npc-captain',
    delivery: 'captain',
    deliveryCharacterId: 'npc-captain',
  };
}

function makeDomCampaign(): Campaign {
  const end = (script: string) => ({ script, node: 'done' });
  const scripts: Record<string, StoryScript> = {
    'dom-dialog': {
      entry: 'talk',
      nodes: [
        {
          id: 'talk',
          presentation: [{ type: 'dialogue', speaker: '营地队长', actor: 'kiyan', text: DIALOGUE_TEXT }],
          commands: [{ type: 'flag', flag: 'dialog-finished', value: true }],
          exit: { type: 'end' },
        },
      ],
    },
    'dom-choice': {
      entry: 'ask',
      nodes: [
        {
          id: 'ask',
          presentation: [{
            type: 'choice',
            prompt: '是否接受营地试炼？',
            description: '完成后可以获得奖励。',
            options: [
              { label: '接受试炼', value: 'yes' },
              { label: '暂不接受', value: 'no' },
            ],
          }],
          commands: [],
          exit: {
            type: 'choice',
            choice: 'ch-dom',
            cases: {
              yes: { script: 'dom-choice', node: 'accept' },
              no: { script: 'dom-choice', node: 'decline' },
            },
          },
        },
        {
          id: 'accept',
          presentation: [],
          commands: [{ type: 'flag', flag: 'chosen-yes', value: true }],
          exit: { type: 'end' },
        },
        {
          id: 'decline',
          presentation: [],
          commands: [{ type: 'flag', flag: 'chosen-no', value: true }],
          exit: { type: 'end' },
        },
      ],
    },
    'dom-skip': {
      entry: 'long',
      nodes: [
        {
          id: 'long',
          presentation: [{ type: 'dialogue', speaker: '营地队长', actor: 'kiyan', text: DIALOGUE_TEXT }],
          commands: [],
          exit: { type: 'end' },
        },
      ],
    },
    'dom-quest-start': {
      entry: 'accept',
      nodes: [
        {
          id: 'accept',
          presentation: [],
          commands: [{ type: 'quest', command: { type: 'accept', quest: 'q-dom' } }],
          exit: { type: 'next', target: { script: 'dom-quest-start', node: 'popup' } },
        },
        {
          id: 'popup',
          presentation: [{ type: 'quest-popup', kind: 'start', quest: 'q-dom' }],
          commands: [],
          exit: { type: 'next', target: end('dom-quest-start') },
        },
        { id: 'done', presentation: [], commands: [], exit: { type: 'end' } },
      ],
    },
    'dom-quest-complete': {
      entry: 'settle',
      nodes: [
        {
          id: 'settle',
          presentation: [],
          commands: [{ type: 'quest', command: { type: 'script-complete', quest: 'q-dom' } }],
          exit: { type: 'next', target: { script: 'dom-quest-complete', node: 'popup' } },
        },
        {
          id: 'popup',
          presentation: [{ type: 'quest-popup', kind: 'complete', quest: 'q-dom' }],
          commands: [],
          exit: { type: 'next', target: end('dom-quest-complete') },
        },
        { id: 'done', presentation: [], commands: [], exit: { type: 'end' } },
      ],
    },
  };
  return {
    version: 2,
    contentVersion: 1,
    start: { map: 'shadow-camp', x: 120, y: 312, facing: 'south', actor: 'kiyan', script: 'dom-dialog' },
    quests: [makeQuest('q-dom', '营地试炼'), makeQuest('q-cancel', '取消测试任务')],
    questGroups: [],
    placements: [],
    events: [
      { id: 'ev-dom-dialog', source: 'start', script: 'dom-dialog' },
      { id: 'ev-dom-choice', source: 'interaction', script: 'dom-choice' },
      { id: 'ev-dom-skip', source: 'interaction', script: 'dom-skip' },
      { id: 'ev-dom-quest-start', source: 'interaction', script: 'dom-quest-start' },
      { id: 'ev-dom-quest-complete', source: 'interaction', script: 'dom-quest-complete' },
    ],
    scripts,
  };
}

function createFormalDomFixture() {
  const host = createDomUiHost();
  const controls = new GameUI();
  controls.setMode('game');
  controls.loaded();
  const campaign = makeDomCampaign();
  const classDef = official.storyClasses.classes.find(entry => entry.id === 'dark-knight') ?? official.storyClasses.classes[0]!;
  const session = newStorySession(campaign, official.world.actors.kiyan!, classDef, official.items, official.stats, official.battle, official.companions);
  const errors: unknown[] = [];
  const skipPhases: string[] = [];
  const director = new StoryDirector(campaign, session, controls, locked => controls.lock(locked, 'story'));
  director.onError = error => { errors.push(error); };
  director.onSkipProgress = phase => { skipPhases.push(phase); };
  const formal = mountFormalUi(host, { ui: controls, content: storyInterface, controlSkin, director });
  return {
    host,
    controls,
    campaign,
    session,
    director,
    formal,
    errors,
    skipPhases,
    cleanup(): void {
      formal.dispose();
      director.dispose();
      host.scene.shutdown();
      host.dispose();
    },
  };
}

function createMemoryStorage(): SaveStorage & { entries: Map<string, string> } {
  const entries = new Map<string, string>();
  return {
    entries,
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => { entries.set(key, value); },
    removeItem: key => { entries.delete(key); },
  };
}

test('对白点击与按键推进分页，DOM 文本随翻页变化并在收尾后关闭', async t => {
  const f = createFormalDomFixture();
  t.after(f.cleanup);
  const run = f.director.start();
  await waitForUi(() => f.controls.pending !== null && f.controls.dialogueLine !== undefined, '对白开始等待推进');
  assert.deepEqual(f.errors, []);

  assert.ok(visibleClassTexts('dom-speaker').includes('营地队长'), '说话人显示在 DOM 上');
  f.formal.frame(24);
  await flushUi(2);
  const partial = visibleClassTexts('dom-dialogue-run').join('');
  assert.ok(partial.length > 0 && partial.length < DIALOGUE_TEXT.length, '打字机逐字显示部分正文');
  assert.ok(DIALOGUE_TEXT.startsWith(partial), '打字机正文是原文前缀');

  clickDialogueBlocker(f.host.scene);
  await flushUi(2);
  const firstPage = visibleClassTexts('dom-dialogue-run').join('');
  assert.ok(firstPage.length > partial.length && firstPage.length < DIALOGUE_TEXT.length, '点击先补全当前页而不是直接跳过对白');
  assert.ok(DIALOGUE_TEXT.startsWith(firstPage), '第一页是原文前缀');
  assert.notEqual(f.controls.pending, null, '揭示当前页后对白仍等待翻页');

  f.host.pressKey('Enter');
  await waitForUi(() => f.controls.page !== firstPage && f.controls.pending !== null, '按键翻到第二页');
  f.formal.frame(100_000);
  await flushUi(2);
  const secondPage = visibleClassTexts('dom-dialogue-run').join('');
  assert.ok(secondPage.length > 0, '第二页正文可见');
  assert.equal(firstPage + secondPage, DIALOGUE_TEXT, '两页 DOM 文本拼合等于完整对白');

  f.host.pressKey('Enter');
  assert.equal(await run, true, '对白结束事件完成');
  await waitForUi(() => f.controls.dialogueLine === undefined, '对白收尾关闭');
  await flushUi(2);
  assert.equal(visibleClassTexts('dom-dialogue-run').join(''), '', '收尾后对白正文不再可见');
  assert.equal(visibleClassTexts('dom-speaker').includes('营地队长'), false, '收尾后说话人隐藏');
  assert.equal(f.session.storyWorld.hasFlag('dialog-finished'), true);
  assert.deepEqual(f.errors, []);
});

test('对白跳过按钮在演出中停止对白并完成事件', async t => {
  const f = createFormalDomFixture();
  t.after(f.cleanup);
  const run = f.director.trigger({ id: 'ev-dom-skip', script: 'dom-skip' });
  await waitForUi(() => f.controls.pending !== null && actionButtons(f.host.scene, '跳过').length === 1, '跳过按钮出现');
  clickButton(f.host.scene, '跳过');
  assert.equal(await run, true, '跳过结束当前事件');
  await waitForUi(() => f.controls.dialogueLine === undefined, '跳过关闭对白');
  await flushUi(2);
  assert.equal(visibleClassTexts('dom-dialogue-run').join(''), '', '跳过后对白正文隐藏');
  assert.ok(f.skipPhases.includes('requested'), '跳过路径上报 requested 阶段');
  assert.equal(f.session.runtimeState.completedEvents.includes('ev-dom-skip'), true);
  assert.deepEqual(f.errors, []);
});

test('选项点击按钮选中对应分支并更新会话选择值与任务标志', async t => {
  const f = createFormalDomFixture();
  t.after(f.cleanup);
  const run = f.director.trigger({ id: 'ev-dom-choice', script: 'dom-choice' });
  await waitForUi(() => f.controls.choices !== undefined && visibleDomTexts().includes('是否接受营地试炼？'), '选项界面出现');
  assert.ok(visibleDomTexts().includes('是否接受营地试炼？'));
  assert.ok(visibleDomTexts().includes('完成后可以获得奖励。'));
  assert.ok(visibleDomTexts().includes('接受试炼'));
  assert.ok(visibleDomTexts().includes('暂不接受'));
  assert.equal(actionButtons(f.host.scene, '').length, 2, '两个选项按钮都已渲染');

  clickUnlabelledButton(f.host.scene, 1);
  assert.equal(await run, true, '点击选项后事件完成');
  await waitForUi(() => f.controls.choices === undefined, '选项界面关闭');
  await flushUi(2);
  assert.equal(f.session.storyWorld.choice('ch-dom'), 'no', '选中的分支值写入会话');
  assert.equal(f.session.storyWorld.hasFlag('chosen-no'), true);
  assert.equal(f.session.storyWorld.hasFlag('chosen-yes'), false);
  assert.equal(visibleDomTexts().includes('是否接受营地试炼？'), false, '选择后题目文字退出可见界面');
  assert.equal(visibleDomTexts().includes('暂不接受'), false, '选择后选项文字退出可见界面');
  assert.deepEqual(f.errors, []);
});

test('开始与完成任务弹窗点击确认关闭，取消信号可关闭开始弹窗且任务保持原状态', async t => {
  const f = createFormalDomFixture();
  t.after(f.cleanup);

  const startRun = f.director.trigger({ id: 'ev-dom-quest-start', script: 'dom-quest-start' });
  await waitForUi(() => f.controls.quest?.kind === 'start', '开始任务弹窗出现');
  assert.equal(f.session.status('q-dom'), 'active', '弹窗打开时任务簿已是进行中');
  assert.ok(visibleDomTexts().some(text => text.includes('营地试炼')), '弹窗写上任务名');
  assert.ok(visibleDomTexts().includes('确认'), '弹窗绘制确认文字');
  assert.equal(actionButtons(f.host.scene, '').length, 1, '弹窗只有一个确认按钮');
  clickUnlabelledButton(f.host.scene, 0);
  assert.equal(await startRun, true);
  await waitForUi(() => f.controls.quest === undefined, '开始弹窗确认后关闭');
  await flushUi(2);
  assert.equal(f.controls.quest, undefined);
  assert.equal(visibleDomTexts().some(text => text.includes('营地试炼')), false, '确认后弹窗文字隐藏');
  assert.equal(visibleDomTexts().includes('确认'), false, '确认按钮文字隐藏');

  const completeRun = f.director.trigger({ id: 'ev-dom-quest-complete', script: 'dom-quest-complete' });
  await waitForUi(() => f.controls.quest?.kind === 'complete', '完成任务弹窗出现');
  assert.equal(f.session.status('q-dom'), 'completed', '完成弹窗打开时任务已结算');
  assert.deepEqual(f.session.rewardReceiptFor('q-dom'), { experience: 120, money: 880, items: [] });
  assert.ok(visibleDomTexts().some(text => text.includes('完成')), '完成弹窗写上完成标题');
  clickUnlabelledButton(f.host.scene, 0);
  assert.equal(await completeRun, true);
  await waitForUi(() => f.controls.quest === undefined, '完成弹窗确认后关闭');
  await flushUi(2);
  assert.equal(visibleDomTexts().includes('确认'), false);
  assert.equal(f.session.money, 880, '完成任务奖励已发放');

  const cancelNotice = f.director.questNotice('start', f.campaign.quests.find(quest => quest.id === 'q-cancel')!);
  await waitForUi(() => f.controls.quest?.definition.id === 'q-cancel', '取消用的开始弹窗出现');
  assert.ok(visibleDomTexts().some(text => text.includes('取消测试任务')));
  assert.ok(visibleDomTexts().includes('确认'));
  f.director.cancel();
  await cancelNotice;
  await waitForUi(() => f.controls.quest === undefined, '取消信号关闭任务弹窗');
  await flushUi(2);
  assert.equal(f.session.status('q-cancel'), 'available', '取消弹窗不改任务簿状态');
  assert.equal(visibleDomTexts().some(text => text.includes('取消测试任务')), false, '取消后弹窗文字隐藏');
  assert.equal(visibleDomTexts().includes('确认'), false, '取消后确认文字隐藏');
  assert.deepEqual(f.errors, []);
});

test('通过真实菜单打开存档页：点存档槽写入存储，覆盖确认可取消，读档确认取消后仍可读取并恢复玩家状态', async t => {
  const host = createDomUiHost();
  const controls = new GameUI();
  controls.setMode('game');
  controls.loaded();
  const campaign = official.campaign;
  const classDef = official.storyClasses.classes.find(entry => entry.id === 'dark-knight') ?? official.storyClasses.classes[0]!;
  let currentSession = newStorySession(
    campaign,
    official.world.actors[campaign.start.actor]!,
    classDef,
    official.items,
    official.stats,
    official.battle,
    official.companions,
  );
  const startDestination = { ...campaign.start, facing: 'south' as const };
  currentSession.applyStoryCommands([{ type: 'travel', destination: startDestination }]);
  currentSession.accept('grafton-mission');
  currentSession.gainMoney(345);
  const triggerContacts = { regions: ['dom-region'], characters: ['dom-npc'], nearEvents: ['dom-near'] };
  const storage = createMemoryStorage();
  const saves = new SaveSlots<StoryWorldViewSnapshot>(storage);
  const savedContent: SavedGameContent = {
    campaign,
    world: official.world,
    storyClasses: official.storyClasses,
    items: official.items,
    characterStats: official.stats,
    battleCatalog: official.battle,
    companions: official.companions,
  };
  const mapName = (mapId: string): string => official.world.maps.find(entry => entry.id === mapId)?.name ?? mapId;
  let loadedWorld: StoryWorldViewSnapshot | undefined;
  let menuRef: ReturnType<typeof mountStoryMenu> | undefined;
  const app: StoryUIContext = {
    inputRouter: host.inputRouter,
    domUi: host.domUi,
    content: { shopEquipment: async () => ({}) },
    controlLayout: new ControlLayoutPreferences(null),
    keyBindings: new KeyBindingPreferences(null),
    ui: controls,
    battleCatalog: official.battle,
    storyClasses: official.storyClasses,
    menuPanels,
    saves,
    captureSaveWorld: () => {
      const location = currentSession.storyWorld.currentLocation ?? startDestination;
      return {
        ok: true,
        map: { id: location.map, name: mapName(location.map) },
        world: { location: { ...location }, generatedEntities: [], triggerContacts: structuredClone(triggerContacts) },
      };
    },
    crafting: parseCrafting(readJson('crafting')),
    controlSkin,
    shops: official.shops ?? readJson<ShopCatalog>('shops'),
    characterStats: official.stats,
    changeEquipment: async (entry, slot, signal, owner = 'player') => {
      signal?.throwIfAborted();
      const member = owner === 'player' ? currentSession.hero : currentSession.party?.get(owner);
      if (!member) throw new Error('角色不存在');
      if (entry) currentSession.bag.equip(entry, slot, owner, member.classId, member.level);
      else currentSession.bag.unequip(slot, owner);
    },
    resumeSlot: async (ref, signal) => {
      signal?.throwIfAborted();
      const reading = saves.inspect(ref);
      if (reading.kind !== 'ok') throw new Error('存档无法读取');
      const prepared = prepareSavedGame(reading.game, savedContent);
      currentSession = prepared.session;
      loadedWorld = prepared.world;
      menuRef!.menu.bind(currentSession, official.world, storyInterface);
    },
  };
  const storyUIView = { get menuOpen() { return menuRef?.menu.menuOpen ?? false; } };
  const formal = mountFormalUi(host, { ui: controls, content: storyInterface, controlSkin, storyUI: storyUIView });
  menuRef = mountStoryMenu(host, { ui: controls, app, session: currentSession, world: official.world, content: storyInterface });
  t.after(() => {
    menuRef!.menu.releaseSession(currentSession);
    menuRef!.dispose();
    formal.dispose();
    host.scene.shutdown();
    host.dispose();
  });

  await waitForUi(() => actionButtons(host.scene, '存档').length === 1, 'HUD 存档按钮出现');
  clickButton(host.scene, '存档');
  await waitForUi(() => menuRef!.menu.menuOpen && visibleDomTexts().some(text => text.includes('存档槽')), '存档页打开');
  clickButton(host.scene, '存档槽 1');
  await waitForUi(() => visibleDomTexts().includes('保存成功'), '保存成功提示出现');
  const storedRaw = storage.entries.get('inotia4.story.v1.slot0');
  assert.ok(storedRaw, '存储写入 slot0 键');
  const stored = JSON.parse(storedRaw) as { format: number; summary: { classId: string; mapId: string }; session: { money: number; storyWorld: { location?: { map: string; x: number; y: number } } }; world: StoryWorldViewSnapshot };
  assert.equal(stored.format, SAVE_FORMAT);
  assert.equal(stored.summary.classId, 'dark-knight');
  assert.equal(stored.summary.mapId, campaign.start.map);
  assert.equal(stored.session.money, 345);
  assert.deepEqual(stored.world.location, startDestination);
  assert.deepEqual(stored.world.triggerContacts, triggerContacts);
  assert.equal(saves.peek(0).kind, 'ok');

  clickButton(host.scene, '确认');
  await waitForUi(() => !visibleDomTexts().includes('保存成功'), '关闭保存成功提示');
  const rawBeforeCancel = storage.entries.get('inotia4.story.v1.slot0');
  clickButton(host.scene, '存档槽 1');
  await waitForUi(() => visibleDomTexts().includes('这个存档槽里已经有存档，确定覆盖？'), '覆盖确认出现');
  clickButton(host.scene, '否');
  await waitForUi(() => !visibleDomTexts().includes('这个存档槽里已经有存档，确定覆盖？'), '覆盖确认取消');
  assert.equal(storage.entries.get('inotia4.story.v1.slot0'), rawBeforeCancel, '取消覆盖不改写存储');

  currentSession.gainMoney(500);
  currentSession.mark('after-save-flag');
  currentSession.applyStoryCommands([{ type: 'travel', destination: { map: campaign.start.map, x: campaign.start.x + 16, y: campaign.start.y + 16, facing: 'east' } }]);
  clickButton(host.scene, '关闭菜单');
  await waitForUi(() => !menuRef!.menu.menuOpen && actionButtons(host.scene, '菜单').length === 1, '关闭菜单回到 HUD');
  clickButton(host.scene, '菜单');
  await waitForUi(() => actionButtons(host.scene, '系统').length === 1, '菜单页签出现');
  clickButton(host.scene, '系统');
  await waitForUi(() => actionButtons(host.scene, '读取存档').length === 1, '系统页读取存档入口出现');
  clickButton(host.scene, '读取存档');
  await waitForUi(() => visibleDomTexts().some(text => text.includes('存档槽')), '读档页打开');

  clickButton(host.scene, '存档槽 1');
  await waitForUi(() => visibleDomTexts().includes('读取存档将丢失当前未保存的进度，确定读取？'), '读档确认出现');
  clickButton(host.scene, '否');
  await waitForUi(() => !visibleDomTexts().includes('读取存档将丢失当前未保存的进度，确定读取？'), '读档确认取消');
  assert.equal(currentSession.money, 845, '取消读档不改当前会话');
  assert.equal(currentSession.storyWorld.hasFlag('after-save-flag'), true);

  clickButton(host.scene, '存档槽 1');
  await waitForUi(() => visibleDomTexts().includes('读取存档将丢失当前未保存的进度，确定读取？'), '再次打开读档确认');
  clickButton(host.scene, '是');
  await waitForUi(() => !menuRef!.menu.menuOpen && currentSession.money === 345, '读档完成并关闭菜单');
  await flushUi(2);
  assert.equal(currentSession.money, 345, '金币恢复到存档时');
  assert.equal(currentSession.status('grafton-mission'), 'active', '进行中任务恢复到存档时');
  assert.equal(currentSession.storyWorld.hasFlag('after-save-flag'), false, '存档之后的改动被回退');
  assert.deepEqual(currentSession.storyWorld.currentLocation, startDestination, '跨图落点恢复到存档位置');
  assert.deepEqual(loadedWorld?.triggerContacts, triggerContacts, '读档世界快照保留触发接触');
  assert.deepEqual(loadedWorld?.location, startDestination);
  assert.equal(storage.entries.get('inotia4.story.v1.slot0'), rawBeforeCancel, '读档不改写存档槽');
  assert.equal(visibleDomTexts().some(text => text.includes('存档槽')), false, '读档完成后存档页退出可见界面');
  assert.equal(actionButtons(host.scene, '存档').length, 1, '读档完成后 HUD 恢复可用');
});