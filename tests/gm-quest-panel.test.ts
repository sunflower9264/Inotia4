import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { domWindow, installMenuDom, type MenuElement } from './support/menu-dom.ts';
import type { Campaign, CampaignQuest } from '../src/domain/campaign.ts';
import type { QuestGroupDefinition, QuestStatus } from '../src/domain/content.ts';
import type { QuestProgress } from '../src/domain/quest-book.ts';
import type { GmActions } from '../src/debug/gm-actions.ts';
import type { QuestCatalogEntry, QuestCatalogGroup, QuestCatalogSummary } from '../src/debug/quest-catalog.ts';
import type { QuestStartPlan } from '../src/debug/quest-jump.ts';
import type { MenuTextSpec } from '../src/ui/dom/menu-text.ts';
import { UiNode } from '../src/ui/dom/node.ts';
import { domAssets } from '../src/ui/dom/assets.ts';
import { COMMON_BUTTON_IMAGES } from '../src/ui/common-button.ts';
import { UiSurface, type ScrollArea } from '../src/ui/widgets.ts';
import { GmPanel } from '../src/ui/panels/gm-panel.ts';
import { statusCompletableQuests } from '../src/ui/panels/gm-panel-quests.ts';

class Events {
  private readonly listeners = new Map<string, { callback: (...args: any[]) => void; context?: unknown; once: boolean }[]>();
  on(event: string, callback: (...args: any[]) => void, context?: unknown) {
    const rows = this.listeners.get(event) ?? [];
    rows.push({ callback, context, once: false });
    this.listeners.set(event, rows);
    return this;
  }
  once(event: string, callback: (...args: any[]) => void, context?: unknown) {
    this.on(event, callback, context);
    this.listeners.get(event)!.at(-1)!.once = true;
    return this;
  }
  off(event: string, callback: (...args: any[]) => void, context?: unknown) {
    this.listeners.set(event, (this.listeners.get(event) ?? [])
      .filter(row => row.callback !== callback || row.context !== context));
    return this;
  }
  emit(event: string, ...args: any[]) {
    for (const row of [...this.listeners.get(event) ?? []]) {
      if (row.once) this.off(event, row.callback, row.context);
      row.callback.apply(row.context, args);
    }
    return this;
  }
}

class MenuScene {
  readonly nodes: UiNode[] = [];
  readonly events = new Events();
  readonly scale = Object.assign(new Events(), { width: 1024, height: 640 });
  readonly game = {
    events: new Events(), renderer: { type: 1 },
    canvas: { getBoundingClientRect: () => ({ x: 0, y: 0, left: 0, top: 0, width: 1024, height: 640 }) },
  };
  readonly textures = { exists: () => false };
  onNodeCreated(node: UiNode): void {
    created.push(node);
    this.nodes.push(node);
  }
}

const cleanupDom = installMenuDom();
after(cleanupDom);

function questSearchRoot(): MenuElement | undefined {
  return domWindow.children[0]!.children.find(node => node.id === 'game-frame')!.children
    .find(node => String(node.className).includes('gm-quest-search'));
}
function questSearchField(): MenuElement | undefined {
  return questSearchRoot()?.children
    .find(node => String(node.className).includes('gm-quest-search-field'));
}
function questSearchValue(): string {
  return (questSearchField() as unknown as { value: string } | undefined)?.value ?? '';
}
function typeQuestSearch(value: string): void {
  const field = questSearchField();
  assert.ok(field, '搜索框存在');
  (field as unknown as { value: string }).value = value;
  field.dispatchEvent(new Event('input', { bubbles: true }));
}
function pressQuestSearchKey(key: string): void {
  const field = questSearchField();
  assert.ok(field, '搜索框存在');
  const event = new Event('keydown', { bubbles: true, cancelable: true });
  Object.assign(event, { key });
  field.dispatchEvent(event);
}
const preloaded = await domAssets.preloadFiles(COMMON_BUTTON_IMAGES, new AbortController().signal, () => {});
after(() => preloaded.release());

const created: UiNode[] = [];

const quest = (id: string, title: string): CampaignQuest => ({
  id, title, description: `${title}的说明`, completion: 'story',
  goals: [{ id: 'g1', kind: 'item', target: 'ingredient', quantity: 5, label: '收集食材' }],
  guidance: { available: '去接任务', active: '收集食材' },
  progressText: '进行中', completeText: '完成了',
}) as CampaignQuest;

const definition = (id: string, title: string, kind: 'main' | 'side', questIds: string[]): QuestGroupDefinition =>
  ({ id, title, kind, questIds });

const progress = (status: QuestStatus, current = 0): QuestProgress =>
  ({ status, cycle: 0, completedCycles: 0, goals: { g1: current } });

function summary(entries: QuestCatalogEntry[]): QuestCatalogSummary {
  const value: QuestCatalogSummary = {
    total: entries.length, journalVisible: 0, hidden: 0,
    available: 0, active: 0, ready: 0, completed: 0,
  };
  for (const entry of entries) {
    if (!entry.hidden && !entry.internal) value.journalVisible++;
    if (entry.hidden) value.hidden++;
    if (entry.status === 'available' || entry.status === 'active'
      || entry.status === 'ready' || entry.status === 'completed') value[entry.status]++;
  }
  return value;
}

function catalogGroup(
  group: QuestGroupDefinition, entries: QuestCatalogEntry[], anchor?: string,
): QuestCatalogGroup {
  const counts = summary(entries);
  return {
    definition: group, kind: group.kind, entries, summary: counts,
    ready: counts.ready > 0, current: counts.active > 0 || counts.ready > 0,
    anchorMainGroupTitle: anchor,
  };
}

function fixture(options: {
  unsatisfied?: boolean;
  ready?: boolean;
  scrollGroups?: boolean;
  rescue?: boolean;
  completeResult?: (questId?: string) => { ok: boolean; reason?: string };
} = {}) {
  created.length = 0;
  const quests: Record<string, CampaignQuest> = {
    'q-main-1': quest('q-main-1', '主线甲01'),
    'q-main-2': quest('q-main-2', '主线甲02'),
    'q-side-1': quest('q-side-1', '支线乙01'),
    'q-main-3': quest('q-main-3', '主线丙01'),
    'q-raw': quest('q-raw', '主线_测试_BOSS战'),
  };
  const entry = (id: string, status: QuestStatus, current = 0, hidden = false): QuestCatalogEntry =>
    ({ quest: quests[id]!, progress: progress(status, current), status, hidden, internal: false });
  const mainA = definition('group-main-a', '主线甲', 'main', ['q-main-1', 'q-main-2']);
  const sideB = definition('group-side-b', '支线乙', 'side', ['q-side-1']);
  const mainC = definition('group-main-c', '主线丙', 'main', ['q-main-3']);
  const raw = definition('group-raw', '格式组', 'side', ['q-raw']);
  const groups: QuestCatalogGroup[] = [
    catalogGroup(mainA, [entry('q-main-1', 'active', 2), entry('q-main-2', 'completed', 5)]),
    catalogGroup(sideB, [entry('q-side-1', 'locked', 0, true)], '主线甲'),
    catalogGroup(mainC, [entry('q-main-3', 'available')]),
    catalogGroup(raw, [entry('q-raw', 'locked')], '主线丙'),
  ];
  const definitions: QuestGroupDefinition[] = [mainA, sideB, mainC, raw];
  if (options.rescue) {
    quests['quest-40'] = quest('quest-40', '单独潜入');
    const rescue = definition('rescue', '圣女救援行动', 'main', ['quest-40']);
    definitions.push(rescue);
    groups.push(catalogGroup(rescue, [entry('quest-40', 'ready')]));
  }
  if (options.scrollGroups) {
    for (let index = 0; index < 18; index++) {
      const id = `q-far-${index}`;
      quests[id] = quest(id, `远端任务${index}`);
      const group = definition(`group-far-${index}`, `远端组${index}`, 'side', [id]);
      definitions.push(group);
      groups.push(catalogGroup(group, [entry(id, 'locked')], '主线丙'));
    }
  }
  const campaign = {
    quests: Object.values(quests), questGroups: definitions, placements: [],
  } as unknown as Campaign;

  const jumpCalls: string[] = [];
  const jumpModes: (string | undefined)[] = [];
  const completeCalls: (string | undefined)[] = [];
  let noclip = false;
  let doubleSpeed = false;
  let closeCalls = 0;
  let refreshCalls = 0;
  const scrolls = new Map<string, ScrollArea>();
  const gm = {
    digest: () => ({ quests: { active: [], ready: [] }, location: null, story: { completedEvents: 0, runs: [] } }),
    actions: () => [],
    isNoclip: () => noclip,
    setNoclip: (enabled: boolean) => { noclip = enabled; return { ok: true }; },
    isDoubleSpeed: () => doubleSpeed,
    setDoubleSpeed: (enabled: boolean) => { doubleSpeed = enabled; return { ok: true }; },
    completeCurrentQuest: (questId?: string) => {
      completeCalls.push(questId);
      return options.completeResult ? options.completeResult(questId) : { ok: true, reason: `已完成任务「${questId}」` };
    },
    questCatalog: () => groups,
    previewQuestDebug: (questId: string, mode: QuestStartPlan['mode']) => ({
      ok: true,
      plan: planFor(questId, mode),
    }),
  } as unknown as GmActions;

  function planFor(questId: string, mode: QuestStartPlan['mode']): QuestStartPlan {
    const target = campaign.quests.find(value => value.id === questId)!;
    return {
      questId, quest: target, mode: options.ready ? 'ready' : mode,
      changedQuests: [{ id: 'q-pre', title: '前置任务', from: 'locked', to: 'completed' }],
      accept: { script: 'script-accept', eventId: 'event-accept' },
      acceptAlternatives: [{ script: 'script-accept', eventId: 'event-accept' }],
      conditionPatch: { quests: [], completedQuests: [], choices: [], flags: [], completedEvents: [], removedEvents: [],
        unsatisfied: options.unsatisfied ? ['缺少接取选择'] : [] },
      worldCommands: [], storyItems: [],
      destination: { map: mode === 'ready' ? 'castle' : 'dungeon', x: 8, y: 9, facing: 'south' },
      warnings: [], fallback: options.ready === true,
    };
  }

  const scene = new MenuScene();
  const body = new UiSurface(scene, 960, 480);
  let specs: MenuTextSpec[] = [];
  const writer = { add: (spec: MenuTextSpec) => { specs.push(spec); } };
  let panel: GmPanel;
  const render = () => { specs = []; panel.update(body, writer); };
  panel = new GmPanel(gm, campaign, { close: () => { closeCalls += 1; }, render,
    requestStoryJump: plan => { jumpCalls.push(plan.questId); jumpModes.push(plan.mode); } }, {
    active: () => true,
    registerScroll: (name, scroll) => { scrolls.set(name, scroll); },
    removeScroll: scroll => {
      for (const [name, value] of scrolls) if (value === scroll) scrolls.delete(name);
    },
    setText: (key, text) => {
      const spec = specs.find(value => value.key === key);
      if (spec) spec.text = text;
    },
    moveText: (key, text, y) => {
      const spec = specs.find(value => value.key === key);
      if (spec) { spec.text = text; spec.y = y; }
    },
    refresh: () => { refreshCalls += 1; },
  });
  panel.render(body, writer);

  const shown = (label: string) => created.find(node =>
    node.active && node.shown && node.getData('uiAction') && node.getData('label') === label);
  const shownButtons = () => created.filter(node =>
    node.active && node.shown && node.getData('uiAction'));
  const button = (label: string) => {
    const node = shown(label);
    assert.ok(node, `按钮存在：${label}`);
    return node!;
  };
  const click = (label: string) => (button(label).getData('action') as () => void)();
  const texts = () => specs.map(spec => spec.text);
  return {
    panel, body, scene, groups, campaign, texts, specs: () => specs, button, shown, shownButtons, click,
    jumpCalls, jumpModes, completeCalls, scrolls,
    closeCalls: () => closeCalls,
    refreshCalls: () => refreshCalls,
    render,
    cleanup: () => { panel.dispose(); scene.events.emit('shutdown'); },
  };
}

test('the GM quest tab opens on the current kind and switches between main and side groups', t => {
  const f = fixture(); t.after(f.cleanup);
  const tab = f.button('调试页 任务');
  assert.equal(tab.x, 856, '第四个页签在 856');
  assert.ok(tab.input!.hitArea.width + 856 <= 960, '第四个页签不越界');
  f.click('调试页 任务');

  assert.ok(f.button('任务组 主线甲'));
  assert.ok(f.button('任务组 主线丙'));
  assert.equal(f.shown('任务组 支线乙'), undefined, '默认只显示当前主线');
  assert.ok(f.texts().includes('当前 · 1/2 完成 · 进行中'), '当前进度组带摘要');
  assert.ok(f.button('任务 主线甲01'));
  assert.ok(f.button('任务 主线甲02'));
  assert.ok(f.button('任务 主线甲01').y < f.button('任务 主线甲02').y, '组内任务保持内容顺序');

  f.click('任务筛选 支线');
  assert.ok(f.button('任务组 支线乙'));
  assert.ok(f.button('任务组 格式组'));
  assert.equal(f.shown('任务组 主线甲'), undefined);
  assert.ok(f.texts().includes('支线'), '支线组有文字标签');
});

test('the GM quest tab follows the current kind again after leaving and reopening it', t => {
  const f = fixture(); t.after(f.cleanup);
  f.click('调试页 任务');
  f.click('任务筛选 支线');
  assert.ok(f.button('任务组 支线乙'), '手动切到支线');

  f.click('调试页 状态');
  f.click('调试页 任务');
  assert.ok(f.button('任务组 主线甲'), '再次打开跟随当前主线');
  assert.equal(f.shown('任务组 支线乙'), undefined, '不保留上次停留时的手动筛选');
});

test('the status tab hides quest completion controls when no journal quests are active or ready', t => {
  const f = fixture(); t.after(f.cleanup);
  const mainA = f.groups.find(group => group.definition.id === 'group-main-a')!;
  for (const entry of mainA.entries) entry.status = 'completed';
  const hiddenEntry: QuestCatalogEntry = {
    quest: quest('q-hidden-active', '隐藏主线'),
    progress: progress('active'),
    status: 'active',
    hidden: true,
    internal: false,
  };
  const internalEntry: QuestCatalogEntry = {
    quest: quest('q-internal-active', '内部路障'),
    progress: progress('ready'),
    status: 'ready',
    hidden: false,
    internal: true,
  };
  mainA.entries.push(hiddenEntry, internalEntry);
  f.render();

  assert.deepEqual(statusCompletableQuests(f.groups), []);
  assert.equal(f.shown('立刻完成当前任务'), undefined);
  assert.equal(f.shownButtons().filter(node => String(node.getData('label') ?? '').startsWith('完成任务 ')).length, 0);
  assert.equal(f.texts().some(text => text.includes('完成任务（')), false);
  assert.equal(f.texts().some(text => text.includes('跳到下一个任务')), false);
  assert.equal(f.scrolls.has('gm-status-quests'), false);
  assert.equal(f.button('穿墙').x, 60);
  assert.equal(f.button('穿墙').y, 180);
  assert.equal(f.button('2倍速度').x, 300);
  assert.equal(f.button('2倍速度').y, 180);
  assert.equal(f.specs().find(spec => spec.text.startsWith('最近操作：'))?.y, 252);
  assert.ok(f.texts().includes('提示：穿墙开启后可自由穿越障碍与NPC；2倍速度提升移动跑图效率。'));
});

test('the status tab lists every active or ready journal quest with full titles ordered main before side', async t => {
  const f = fixture(); t.after(f.cleanup);
  const sideLong = quest('q-side-long', '巴文迪猎人：哈怒恩丛林2');
  const sideRaw = quest('q-side-raw', '支线_测试_BOSS战');
  const mainLong = quest('q-main-long', '黑帽盗贼团根据地的战斗');
  const mainReady = quest('q-main-ready', '单独潜入');
  const hiddenActive = quest('q-hidden', '日志外进行中');
  const internalActive = quest('q-internal', '内部推进');
  f.groups.splice(0, f.groups.length,
    catalogGroup(definition('g-side', '支线组', 'side', ['q-side-long', 'q-side-raw']), [
      { quest: sideLong, progress: progress('active'), status: 'active', hidden: false, internal: false },
      { quest: sideRaw, progress: progress('ready'), status: 'ready', hidden: false, internal: false },
    ]),
    catalogGroup(definition('g-main', '主线组', 'main', ['q-main-long', 'q-main-ready', 'q-hidden', 'q-internal']), [
      { quest: mainLong, progress: progress('active'), status: 'active', hidden: false, internal: false },
      { quest: mainReady, progress: progress('ready'), status: 'ready', hidden: false, internal: false },
      { quest: hiddenActive, progress: progress('active'), status: 'active', hidden: true, internal: false },
      { quest: internalActive, progress: progress('ready'), status: 'ready', hidden: false, internal: true },
    ]),
  );
  f.render();

  assert.deepEqual(
    statusCompletableQuests(f.groups).map(entry => [entry.id, entry.kind, entry.status, entry.title]),
    [
      ['q-main-long', 'main', 'active', '黑帽盗贼团根据地的战斗'],
      ['q-main-ready', 'main', 'ready', '单独潜入'],
      ['q-side-long', 'side', 'active', '巴文迪猎人：哈怒恩丛林2'],
      ['q-side-raw', 'side', 'ready', '支线 · 测试：首领战'],
    ],
  );
  const header = f.specs().find(spec => spec.text === '完成任务（4）');
  assert.equal(header?.x, 60);
  assert.equal(header?.y, 240);
  const questSpecs = f.specs().filter(spec => spec.scroll === 'gm-status-quests');
  assert.deepEqual(questSpecs.map(spec => spec.text), [
    '完成：黑帽盗贼团根据地的战斗',
    '完成：单独潜入',
    '完成：巴文迪猎人：哈怒恩丛林2',
    '完成：支线 · 测试：首领战',
  ]);
  for (const spec of questSpecs) {
    assert.equal(spec.text.includes('…'), false, `完整任务名不能截断：${spec.text}`);
    assert.equal(spec.style.align, 'center');
    assert.equal(spec.style.anchorX, 0.5);
    assert.equal(spec.style.anchorY, 0.5);
    assert.deepEqual(spec.clip, { top: 266, bottom: 430 });
  }
  assert.equal(f.shown('完成任务 日志外进行中'), undefined);
  assert.equal(f.shown('完成任务 内部推进'), undefined);
  assert.equal(f.button('完成任务 黑帽盗贼团根据地的战斗').x, 0);
  assert.equal(f.button('完成任务 黑帽盗贼团根据地的战斗').y, 0);
  assert.equal(f.button('完成任务 单独潜入').x, 428);
  assert.equal(f.button('完成任务 单独潜入').y, 0);
  assert.equal(f.button('完成任务 巴文迪猎人：哈怒恩丛林2').x, 0);
  assert.equal(f.button('完成任务 巴文迪猎人：哈怒恩丛林2').y, 58);
  assert.equal(f.button('完成任务 支线 · 测试：首领战').x, 428);
  assert.equal(f.button('完成任务 支线 · 测试：首领战').y, 58);
  assert.equal(f.specs().find(spec => spec.text.startsWith('最近操作：'))?.y, 442);

  const sideButton = f.button('完成任务 巴文迪猎人：哈怒恩丛林2');
  f.click('穿墙');
  assert.equal(f.button('完成任务 巴文迪猎人：哈怒恩丛林2'), sideButton, '切换开关时原地刷新并保留任务按钮');

  f.click('完成任务 巴文迪猎人：哈怒恩丛林2');
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.deepEqual(f.completeCalls, ['q-side-long']);
  assert.equal(f.closeCalls(), 1);
  assert.deepEqual(f.jumpCalls, []);
});

test('the status tab scrolls quest buttons when more than six journal quests are active or ready', t => {
  const f = fixture(); t.after(f.cleanup);
  const manyEntries: QuestCatalogEntry[] = Array.from({ length: 10 }, (_, index) => {
    const id = `q-many-${index + 1}`;
    const status = index % 2 === 0 ? 'active' : 'ready';
    return {
      quest: quest(id, `长列表任务第${index + 1}号`),
      progress: progress(status),
      status,
      hidden: false,
      internal: false,
    };
  });
  f.groups.splice(0, f.groups.length, catalogGroup(
    definition('g-many', '多任务组', 'main', manyEntries.map(entry => entry.quest.id)),
    manyEntries,
  ));
  f.render();

  assert.ok(f.texts().includes('完成任务（10）'));
  const scroll = f.scrolls.get('gm-status-quests');
  assert.ok(scroll, '注册 gm-status-quests 滚动区');
  assert.equal(scroll!.x, 60);
  assert.equal(scroll!.y, 266);
  assert.equal(scroll!.width, 852);
  assert.equal(scroll!.height, 164);
  const questSpecs = f.specs().filter(spec => spec.scroll === 'gm-status-quests');
  assert.equal(questSpecs.length, 10);
  for (const spec of questSpecs) assert.deepEqual(spec.clip, { top: 266, bottom: 430 });

  scroll!.scrollTop = 999;
  assert.equal(scroll!.scrollTop, 5 * 58 - 10 - 164, '10 个任务 5 行高度超出 164 视口并可滚动到底');
  const refreshesBefore = f.refreshCalls();
  scroll!.scrollTop = 58;
  scroll!.onScroll?.();
  assert.equal(f.refreshCalls(), refreshesBefore + 1, '滚动触发文字层刷新');

  f.render();
  assert.equal(f.scrolls.get('gm-status-quests')?.scrollTop, 58, '仍有任务时重绘保留滚动位置');

  for (const entry of manyEntries) entry.status = 'completed';
  f.render();
  assert.equal(f.scrolls.has('gm-status-quests'), false);

  for (const entry of manyEntries) entry.status = 'active';
  f.render();
  assert.equal(f.scrolls.get('gm-status-quests')?.scrollTop, 0, '清空任务列表后重置滚动位置');
});

test('the status tab stays open and displays the reason when quest completion fails', async t => {
  const f = fixture({ completeResult: () => ({ ok: false, reason: '结算剧情暂不可触发' }) });
  t.after(f.cleanup);
  f.click('完成任务 主线甲01');
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.deepEqual(f.completeCalls, ['q-main-1']);
  assert.equal(f.closeCalls(), 0);
  assert.ok(f.texts().includes('结算剧情暂不可触发'));
  assert.deepEqual(f.jumpCalls, []);
});

test('selecting a group shows its quests and selecting a quest shows the jump detail', t => {
  const f = fixture(); t.after(f.cleanup);
  f.click('调试页 任务');
  f.click('任务筛选 支线');
  f.click('任务组 支线乙');
  assert.ok(f.button('任务 支线乙01'));
  assert.equal(f.shown('任务 主线甲01'), undefined, '换组后旧任务不再显示');
  assert.ok(f.texts().includes('未解锁 · 日志外任务'), '日志外任务带标签');

  f.click('任务 支线乙01');
  f.button('跳到可接取');
  assert.ok(f.texts().includes('将补前置 1 个'));
  assert.ok(f.texts().includes('解锁于：主线甲'));
  assert.ok(f.texts().includes('接取剧情：event-accept（脚本 script-accept）'));
  assert.ok(f.texts().includes('支线乙01的说明'));

  f.click('返回任务组');
  assert.ok(f.button('任务 支线乙01'), '返回后重新列出组内任务');
});

test('quest detail strips original text markers from descriptions', t => {
  const f = fixture(); t.after(f.cleanup);
  f.campaign.quests.find(quest => quest.id === 'q-side-1')!.description =
    '$R贝伦多的推荐书$B送到$S莱曼$B那里。&N做完后回来。';
  f.render();
  f.click('调试页 任务');
  f.click('任务筛选 支线');
  f.click('任务组 支线乙');
  f.click('任务 支线乙01');
  const texts = f.texts().join('');
  assert.ok(texts.includes('贝伦多的推荐书送到莱曼那里。 做完后回来。'));
  assert.ok(!texts.includes('$R') && !texts.includes('$B') && !texts.includes('&N'));
});

test('an unsatisfied accept condition offers the active fallback', t => {
  const f = fixture({ unsatisfied: true }); t.after(f.cleanup);
  f.click('调试页 任务');
  f.click('任务 主线甲01');
  assert.ok(f.button('跳到进行中'));
});

test('a talk quest starts from its ready delivery state', t => {
  const f = fixture({ ready: true }); t.after(f.cleanup);
  f.click('调试页 任务');
  f.click('任务 主线甲01');
  assert.ok(f.texts().includes('没有可接取入口，会直接放到待交付状态。'));
  f.click('跳到待交付');
  assert.deepEqual(f.jumpModes, ['ready']);
});

test('starting a jump asks the host to save first instead of running it directly', t => {
  const f = fixture(); t.after(f.cleanup);
  f.click('调试页 任务');
  f.click('任务 主线甲01');
  assert.ok(f.texts().includes('开始前会先打开存档页，保存成功后自动跳转。'));
  f.click('跳到可接取');
  assert.deepEqual(f.jumpCalls, ['q-main-1']);
  assert.deepEqual(f.jumpModes, ['available']);
});

test('the GM quest search box sits above the left column', t => {
  const f = fixture(); t.after(f.cleanup);
  f.click('调试页 任务');
  const field = questSearchField();
  assert.ok(field, '打开任务页后出现搜索框');
  assert.equal(field!.style.width, '250px');
  assert.equal((field as unknown as { placeholder: string }).placeholder, '搜索任务名');
  assert.equal(field!.style.height, '46px');
  assert.equal(field!.style.top, '8px');
  assert.equal(field!.style.left, '30px');
  assert.ok(Number.parseFloat(field!.style.fontSize) >= 16, '输入框字号不小于 16px');
  assert.equal(questSearchRoot()?.style.display, 'block');
  const entriesTitle = f.specs().find(spec => spec.key === 'gm-quest-entries-title');
  assert.equal(entriesTitle?.y, 70, '右栏内容从框顶开始');
});

test('typing a quest name lists cross-group results and clicking one opens its detail', t => {
  const f = fixture(); t.after(f.cleanup);
  f.click('调试页 任务');
  typeQuestSearch('支线乙01');
  assert.equal(f.shown('任务 主线甲01'), undefined, '搜索时右栏不再显示组内任务');
  assert.ok(f.button('搜索任务 支线乙01'));

  f.click('搜索任务 支线乙01');
  assert.equal(questSearchValue(), '', '选中结果后清空搜索');
  assert.ok(f.texts().includes('支线乙01的说明'), '打开普通任务详情');
  assert.ok(f.texts().includes('解锁于：主线甲'));
  assert.equal(f.shown('搜索任务 支线乙01'), undefined, '搜索结果退出');
});

test('search only matches quest names', t => {
  const f = fixture(); t.after(f.cleanup);
  f.groups.find(group => group.definition.id === 'group-side-b')!.definition.title = '只在组名里出现的词';
  f.campaign.quests.find(quest => quest.id === 'q-side-1')!.description = '描述里的独有词';
  f.render();
  f.click('调试页 任务');

  typeQuestSearch('只在组名里出现的词');
  assert.ok(f.texts().includes('没有匹配的任务'), '组名不参与搜索');
  typeQuestSearch('描述里的独有词');
  assert.ok(f.texts().includes('没有匹配的任务'), '描述不参与搜索');
  typeQuestSearch('支线乙01');
  assert.ok(f.button('搜索任务 支线乙01'));
});

test('kind filters narrow the left catalog to main or side groups', t => {
  const f = fixture(); t.after(f.cleanup);
  f.click('调试页 任务');
  assert.ok(f.button('任务组 主线甲'));
  assert.equal(f.shown('任务组 支线乙'), undefined, '默认按当前任务显示主线');

  f.click('任务筛选 支线');
  assert.ok(f.button('任务组 支线乙'));
  assert.ok(f.button('任务组 格式组'));
  assert.equal(f.shown('任务组 主线甲'), undefined);
  assert.ok(f.texts().some(text => text.includes('解锁于主线甲')), '支线行显示解锁锚点');

  f.click('任务筛选 主线');
  assert.ok(f.button('任务组 主线甲'));
  assert.ok(f.button('任务组 主线丙'));
  assert.equal(f.shown('任务组 支线乙'), undefined);
});

test('Enter opens the first result and Escape clears the search', t => {
  const f = fixture(); t.after(f.cleanup);
  f.click('调试页 任务');
  typeQuestSearch('主线甲');
  pressQuestSearchKey('Enter');
  assert.equal(questSearchValue(), '');
  assert.ok(f.texts().includes('主线甲01的说明'), 'Enter 打开第一条结果');

  typeQuestSearch('支线乙');
  assert.ok(f.button('搜索任务 支线乙01'));
  pressQuestSearchKey('Escape');
  assert.equal(questSearchValue(), '', 'Escape 清空输入');
  assert.ok(f.button('任务 主线甲01'), '回到当前组的任务列表，菜单没有关闭');
  assert.equal(f.shown('搜索任务 支线乙01'), undefined);
});

test('the quest search box only shows on the quest tab', t => {
  const f = fixture(); t.after(f.cleanup);
  f.click('调试页 任务');
  assert.equal(questSearchRoot()?.style.display, 'block');
  f.click('调试页 状态');
  assert.equal(questSearchRoot()?.style.display, 'none');
  f.click('调试页 任务');
  assert.equal(questSearchRoot()?.style.display, 'block');
});

test('raw story markers are shown as readable task text', t => {
  const f = fixture(); t.after(f.cleanup);
  f.click('调试页 任务');
  typeQuestSearch('测试');
  assert.ok(f.button('搜索任务 主线 · 测试：首领战'));
  f.click('搜索任务 主线 · 测试：首领战');
  assert.ok(f.texts().includes('主线 · 测试：首领战'));
  assert.ok(!f.texts().some(text => text.includes('_BOSS战')), '详情不显示内容标记');
});

test('selecting a search result scrolls the left catalog to its group', t => {
  const f = fixture({ scrollGroups: true }); t.after(f.cleanup);
  f.click('调试页 任务');
  typeQuestSearch('远端任务17');
  assert.ok(f.button('搜索任务 远端任务17'));
  f.click('搜索任务 远端任务17');
  assert.ok(f.button('任务组 远端组17'), '左栏滚到结果所在组');
  assert.ok(f.texts().includes('远端任务17的说明'));
});

test('selecting a search result scrolls by its position in the filtered kind list', t => {
  const f = fixture({ scrollGroups: true }); t.after(f.cleanup);
  f.click('调试页 任务');
  typeQuestSearch('远端任务0');
  assert.ok(f.button('搜索任务 远端任务0'));
  f.click('搜索任务 远端任务0');
  assert.ok(f.button('任务组 远端组0'), '左栏按支线筛选后的位置滚动，不能按整份目录的序号跳过前面的支线');
  assert.ok(f.texts().includes('远端任务0的说明'));
});

test('the search box follows the menu frame after layout changes', t => {
  const f = fixture(); t.after(f.cleanup);
  f.click('调试页 任务');
  const field = questSearchField()!;
  f.body.root.setPosition(40, 30).setScale(2);
  f.panel.layoutSearch(f.body);
  assert.equal(field.style.left, '100px');
  assert.equal(field.style.top, '46px');
  assert.equal(field.style.width, '500px');
  assert.equal(field.style.height, '92px');
});


test('单独潜入可分别预览两个现场，存档页收到所选现场', t => {
  const f = fixture({ rescue: true }); t.after(f.cleanup);
  f.click('调试页 任务');
  f.click('任务组 圣女救援行动');
  f.click('任务 单独潜入');
  assert.ok(f.texts().includes('传送：dungeon (8,9)'));
  f.click('已救出圣女，返回与莱曼汇合');
  assert.ok(f.texts().includes('传送：castle (8,9)'));
  f.click('跳到所选现场');
  f.click('独自进城救人');
  f.click('跳到所选现场');
  assert.deepEqual(f.jumpModes, ['ready', 'available']);
});

test('switching kind filter resets the left quest group list scroll to top', t => {
  const f = fixture({ scrollGroups: true }); t.after(f.cleanup);
  f.click('调试页 任务');
  f.click('任务筛选 支线');
  const sideList = f.scrolls.get('gm-quest-groups');
  assert.ok(sideList);
  sideList!.scrollTop = 400;
  assert.ok(sideList!.scrollTop > 0, '支线列表先滚到中后段');

  f.click('任务筛选 主线');
  assert.equal(f.scrolls.get('gm-quest-groups')?.scrollTop, 0, '切回主线时滚回顶部');
  f.click('任务筛选 支线');
  assert.equal(f.scrolls.get('gm-quest-groups')?.scrollTop, 0, '再切支线时仍从顶部开始，不被旧 ScrollArea 写回');
});

test('switching stage preview or returning to group resets quest detail scroll to top', t => {
  const f = fixture({ rescue: true }); t.after(f.cleanup);
  f.campaign.quests.find(item => item.id === 'quest-40')!.description = Array.from({ length: 40 }, (_, i) => `长任务说明第${i + 1}段`).join(' ');
  f.render();
  f.click('调试页 任务');
  f.click('任务组 圣女救援行动');
  f.click('任务 单独潜入');
  const detail = f.scrolls.get('gm-quest-detail');
  assert.ok(detail);
  detail!.scrollTop = 200;
  assert.ok(detail!.scrollTop > 0);

  f.click('已救出圣女，返回与莱曼汇合');
  assert.equal(f.scrolls.get('gm-quest-detail')?.scrollTop, 0, '切换现场预览后详情滚回顶部');

  const detailAfterSwitch = f.scrolls.get('gm-quest-detail')!;
  detailAfterSwitch.scrollTop = 180;
  assert.ok(detailAfterSwitch.scrollTop > 0);
  f.click('返回任务组');
  f.click('任务 单独潜入');
  assert.equal(f.scrolls.get('gm-quest-detail')?.scrollTop, 0, '返回任务组再进详情时滚回顶部');
});
