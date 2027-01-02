import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { GameUI } from '../src/ui/game-ui.ts';
import { dialogueTextParts } from '../src/ui/dialogue-text.ts';
import { FormalUiView } from '../src/ui/formal-ui-view.ts';
import { DomUi } from '../src/ui/dom/dom-ui.ts';
import { domAssets } from '../src/ui/dom/assets.ts';
import { SceneUiAssets } from '../src/ui/ui-asset-host.ts';
import { domEvent, domWindow, installMenuDom, menuFrame, type MenuElement } from './support/menu-dom.ts';

function harness(_t: TestContext) {
  const ui = new GameUI();
  ui.ready = true;
  ui.page = '当前对白';
  ui.dialogueState = { text: ui.page, start: 0, readTo: 0, skipped: false };
  let completed = 0;
  ui.pending = () => { completed++; };
  const pointer = (type: string) => {
    if (type === 'pointerdown') ui.pressDialogue(1);
    if (type === 'pointerup') ui.releaseDialogue(1);
    if (type === 'pointercancel') ui.cancelPress(1);
  };
  return { ui, pointer, completed: () => completed };
}
const settle = () => new Promise(resolve => setTimeout(resolve, 5));

function findElements(root: MenuElement, predicate: (node: MenuElement) => boolean): MenuElement[] {
  const result: MenuElement[] = [];
  const walk = (node: MenuElement) => {
    if (predicate(node)) result.push(node);
    for (const child of node.children) walk(child);
  };
  walk(root);
  return result;
}

function elementCenter(element: MenuElement): { x: number; y: number } {
  let x = 0, y = 0;
  const width = Number.parseFloat(element.style.width || '0');
  const height = Number.parseFloat(element.style.height || '0');
  let cursor: MenuElement | undefined = element;
  while (cursor && !cursor.id) {
    x += Number.parseFloat(cursor.style.left || '0');
    y += Number.parseFloat(cursor.style.top || '0');
    cursor = cursor.parentElement;
  }
  return { x: x + width / 2, y: y + height / 2 };
}

test('翻页保留前文颜色和颜色锁定状态', () => {
  const ui = new GameUI();
  ui.dialogueState = { text: '&C$G前文$R后文&C普通', start: 7, readTo: 7, skipped: false };
  ui.page = '$R后文&C普通';
  const parts = dialogueTextParts(ui.dialoguePageMarkup, 'base');
  assert.deepEqual(parts, [{ text: '后文', key: '#808080' }, { text: '普通', key: 'base' }]);
});

test('screen pointer release reveals and advances dialogue without any browser click event', async t => {
  const h = harness(t);
  h.pointer('pointerdown'); h.pointer('pointerup'); await settle();
  assert.equal(h.ui.revealed, h.ui.page.length); assert.equal(h.completed(), 0);
  h.pointer('pointerdown'); h.pointer('pointerup'); await settle();
  assert.equal(h.completed(), 1); assert.equal(h.ui.pending, null);
});

test('cancelled touches, opening choices, opening gestures and SKIP cannot advance a different page', async t => {
  const h = harness(t); h.ui.revealed = h.ui.page.length;
  h.pointer('pointerdown'); h.pointer('pointercancel'); h.pointer('pointerup'); await settle();
  assert.equal(h.completed(), 0);

  const pendingChoice = h.ui.choice('请决定', [{ label: '继续', value: 'go' }]);
  assert.equal(h.ui.pending, null, '打开选项时必须清空待推进的对白回调');
  assert.equal(h.ui.dialogueState, null, '打开选项时必须清空当前对白状态');
  h.pointer('pointerdown'); h.pointer('pointerup'); await settle();
  assert.equal(h.completed(), 0, '选项打开期间点击屏幕不能推进旧对白');
  h.ui.choices?.choose({ label: '继续', value: 'go' });
  assert.deepEqual(await pendingChoice, { label: '继续', value: 'go' });

  h.ui.dialogueState = { text: '新页', start: 0, readTo: 0, skipped: false };
  h.ui.page = '新页';
  h.ui.pending = null; h.pointer('pointerdown'); h.ui.pending = () => { throw new Error('opening tap consumed next page'); };
  h.pointer('pointerup'); await settle();
  h.ui.pending = () => {};
  h.pointer('pointerdown'); h.pointer('pointerup');
  h.ui.skipDialogue();
  h.ui.pending = () => { throw new Error('SKIP release consumed next page'); };
  await settle();
});

test('clicking a rendered choice button selects the choice without firing dialogue blocker input', async t => {
  const restoreDom = installMenuDom();
  Object.assign(menuFrame, { left: 0, top: 0, width: 1024, height: 640 });
  Object.assign(domWindow, { innerWidth: 1024, innerHeight: 640 });
  const scene = {
    events: new EventEmitter(),
    scale: Object.assign(new EventEmitter(), { width: 1024, height: 640 }),
    game: { events: new EventEmitter() },
  };
  const ui = new GameUI();
  ui.ready = true;
  const domUi = new DomUi();
  const assets = new SceneUiAssets();
  const view = new FormalUiView(
    scene,
    { ui, domUi, director: { canSkip: false, skip() {} }, storyInterface: { assets: {} } } as never,
    assets,
  );
  ui.view = view;

  t.mock.method(domAssets, 'acquire', async (file: string) => ({
    source: { url: file, width: 32, height: 32, frame: { x: 0, y: 0, width: 32, height: 32 } },
    release() {},
  }));
  t.after(() => {
    view.destroy();
    scene.events.emit('shutdown');
    restoreDom();
  });

  view.create();
  await settle();

  const pressSpy = t.mock.method(ui, 'pressDialogue');
  const releaseSpy = t.mock.method(ui, 'releaseDialogue');
  const picked = ui.choice('怎么行动？', [
    { label: '前进', value: 'go' },
    { label: '撤退', value: 'back' },
  ]);

  const overlayMount = document.getElementById('ui-overlay') as unknown as MenuElement;
  const scrollLayer = findElements(
    overlayMount,
    node => !node.hidden && node.style.overflow === 'hidden' && node.style.pointerEvents === 'auto',
  ).at(-1);
  assert.ok(scrollLayer, '选项列表滚动容器应已挂载到 overlay');
  const contentLayer = scrollLayer.children[0];
  assert.ok(contentLayer && contentLayer.children.length === 2, '应渲染两个选项按钮');
  const firstChoiceButton = contentLayer.children[0]!;
  const center = elementCenter(firstChoiceButton);

  domEvent(firstChoiceButton, 'pointerdown', { id: 1, x: center.x, y: center.y, isDown: true });
  domEvent(firstChoiceButton, 'pointerup', { id: 1, x: center.x, y: center.y, isDown: false });
  await settle();

  assert.deepEqual(await picked, { label: '前进', value: 'go' });
  assert.equal(ui.choices, undefined, '选中后应关闭选项面板');
  assert.equal(pressSpy.mock.callCount(), 0, '点击选项按钮不能触发对白 blocker 的 pressDialogue');
  assert.equal(releaseSpy.mock.callCount(), 0, '点击选项按钮不能触发对白 blocker 的 releaseDialogue');

  // 随后进入真实对白，点击 blocker 应正常揭示并完成对白。
  const dialogueDone = ui.dialogue({ speaker: '主角', actor: 'hero', text: '继续前行。' });
  await settle();
  const blocker = findElements(overlayMount, node => node.style.zIndex === '999')[0];
  assert.ok(blocker && !blocker.hidden, '对白期间 blocker 应可见并接收屏幕点击');

  domEvent(blocker, 'pointerdown', { id: 2, x: 500, y: 500, isDown: true });
  domEvent(blocker, 'pointerup', { id: 2, x: 500, y: 500, isDown: false });
  await settle();
  assert.equal(ui.revealed, ui.page.length);

  domEvent(blocker, 'pointerdown', { id: 2, x: 500, y: 500, isDown: true });
  domEvent(blocker, 'pointerup', { id: 2, x: 500, y: 500, isDown: false });
  await dialogueDone;
  assert.equal(ui.dialogueState, null);
  assert.equal(pressSpy.mock.callCount(), 2);
  assert.equal(releaseSpy.mock.callCount(), 2);
});

test('typewriter advances by 24ms steps over visible characters and stops rendering once the page is complete', () => {
  const ui = new GameUI(); ui.ready = true;
  ui.dialogueState = { text: '$R红$B字&N第二行', start: 0, readTo: 0, skipped: false };
  ui.page = '$R红$B字&N第二行'; ui.pending = () => {};
  let renders = 0;
  ui.view = { sync() {}, renderText() { renders++; }, paginate() { return [{ text: ui.page, end: ui.page.length }]; }, portrait: async () => {} };
  ui.tick(12); assert.equal(ui.revealed, 0, '不到 24ms 不推进');
  ui.tick(12); assert.equal(ui.revealed, 2, '控制码和换行不占进度'); assert.equal(renders, 1);
  ui.tick(24); assert.equal(ui.revealed, 4);
  ui.tick(24); assert.equal(ui.revealed, 5, '只数可见文字');
  const done = renders;
  ui.tick(1000); ui.tick(1000);
  assert.equal(ui.revealed, 5); assert.equal(renders, done, '等待点击时不重刷同一页');
});

test('typewriter never splits a surrogate pair and follows a replacement page', () => {
  const ui = new GameUI(); ui.ready = true; ui.pending = () => {};
  ui.view = { sync() {}, renderText() {}, paginate() { return [{ text: ui.page, end: ui.page.length }]; }, portrait: async () => {} };
  ui.dialogueState = { text: 'a😀', start: 0, readTo: 0, skipped: false }; ui.page = 'a😀';
  ui.tick(24); assert.equal(ui.revealed, 3, '不能停在代理对中间');
  ui.page = '新页'; ui.revealed = 0;
  ui.tick(24); assert.equal(ui.revealed, 2, '换页后按新页的可见长度推进');
});

test('reflow discards the previous page cache and reveals against the new page length', () => {
  const ui = new GameUI(); ui.ready = true; ui.pending = () => {};
  let page = '旧页';
  ui.view = { sync() {}, renderText() {}, paginate() { return [{ text: page, end: page.length }]; }, portrait: async () => {} };
  ui.dialogueState = { text: '旧页新页面', start: 0, readTo: 0, skipped: false };
  ui.layoutDialoguePage();
  ui.tick(24); assert.equal(ui.revealed, 2);
  page = '新页面'; ui.reflowDialogue();
  assert.equal(ui.page, '新页面');
  ui.tick(24); assert.equal(ui.revealed, 3, '重排后按新页长度补完');
});
