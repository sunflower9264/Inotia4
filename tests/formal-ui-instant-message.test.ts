import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { LOGIC_FRAME_MS } from '../src/domain/battle.ts';
import { FormalUiView } from '../src/ui/formal-ui-view.ts';
import { GameUI } from '../src/ui/game-ui.ts';
import { INSTANT_MESSAGE_MS } from '../src/ui/instant-message.ts';
import { DomUi } from '../src/ui/dom/dom-ui.ts';
import { domAssets } from '../src/ui/dom/assets.ts';
import { SceneUiAssets } from '../src/ui/ui-asset-host.ts';
import { domWindow, installMenuDom, menuFrame, type MenuElement } from './support/menu-dom.ts';

function findInstantLabel(domUi: DomUi): MenuElement {
  const screenLayer = domUi.layer('screen') as unknown as MenuElement;
  const label = screenLayer.children.find(child => child.classList.contains('dom-instant'));
  assert.ok(label, 'FormalUiView.create() 应在 screen 层挂载 dom-instant 标签');
  return label;
}

function trackOpacityWrites(element: MenuElement): string[] {
  const writes: string[] = [];
  let current = element.style.opacity ?? '';
  Object.defineProperty(element.style, 'opacity', {
    configurable: true,
    enumerable: true,
    get: () => current,
    set: (value: string) => {
      current = value;
      writes.push(value);
    },
  });
  return writes;
}

function createViewFixture(t: TestContext, width = 960, height = 640) {
  const restoreDom = installMenuDom();
  Object.assign(menuFrame, { left: 0, top: 0, width, height });
  Object.assign(domWindow, { innerWidth: width, innerHeight: height });
  t.mock.method(domAssets, 'acquire', async (file: string) => ({
    source: { url: file, width: 32, height: 32, frame: { x: 0, y: 0, width: 32, height: 32 } },
    release() {},
  }));

  const scene = {
    events: new EventEmitter(),
    scale: Object.assign(new EventEmitter(), { width, height }),
    game: { events: new EventEmitter() },
  };
  const ui = new GameUI();
  ui.ready = true;
  const domUi = new DomUi();
  const mount = () => {
    const view = new FormalUiView(
      scene,
      { ui, domUi, director: { canSkip: false, skip() {} }, storyInterface: { assets: {} } } as never,
      new SceneUiAssets(),
    );
    view.create();
    return view;
  };
  const view = mount();
  t.after(() => {
    view.destroy();
    scene.events.emit('shutdown');
    restoreDom();
  });
  return { view, ui, domUi, mount };
}

test('instant message opacity is written only when the text or alpha changes', t => {
  const { view, ui, domUi, mount } = createViewFixture(t);
  const label = findInstantLabel(domUi);
  const opacities = trackOpacityWrites(label);

  ui.showInstant('提示');
  view.update();
  assert.equal(label.hidden, false);
  assert.equal(label.textContent, '提示');
  assert.deepEqual(opacities, ['1']);

  view.update();
  assert.deepEqual(opacities, ['1'], '透明度没变时不重复写样式');

  ui.instant.tick(INSTANT_MESSAGE_MS - 3 * LOGIC_FRAME_MS);
  view.update();
  assert.deepEqual(opacities, ['1', '0.75'], '淡出到下一档才写');

  ui.showInstant('另一条');
  view.update();
  assert.equal(label.textContent, '另一条');
  assert.deepEqual(opacities, ['1', '0.75', '1'], '新提示重新写透明度');

  ui.instant.clear();
  view.update();
  assert.equal(label.hidden, true, '提示消失后隐藏标签');

  ui.showInstant('另一条');
  view.update();
  assert.equal(label.hidden, false);
  assert.deepEqual(opacities, ['1', '0.75', '1', '1'], '隐藏后再显示重新写透明度');

  view.destroy();
  assert.equal(label.isConnected, false, '销毁视图时应移除旧提示标签');
  const rebuiltView = mount();
  t.after(() => rebuiltView.destroy());
  const rebuiltLabel = findInstantLabel(domUi);
  const rebuiltOpacities = trackOpacityWrites(rebuiltLabel);
  rebuiltView.update();
  assert.equal(rebuiltLabel.hidden, false);
  assert.equal(rebuiltLabel.textContent, '另一条');
  assert.deepEqual(rebuiltOpacities, ['1'], '重建视图后新标签重新写入透明度');
});

test('instant message hides during dialogue, choices, quest popups and occlusion, and wraps cleanly above menu text', t => {
  const { view, ui, domUi } = createViewFixture(t);
  const label = findInstantLabel(domUi);
  ui.showInstant('提示');

  const cases: Array<[string, () => void, () => void]> = [
    ['dialogueLine', () => { ui.dialogueLine = { speaker: '', actor: null, text: '对白' }; }, () => { ui.dialogueLine = undefined; }],
    ['choices', () => { ui.choices = { prompt: '选', description: '', options: [], choose() {} }; }, () => { ui.choices = undefined; }],
    ['quest', () => { ui.quest = { kind: 'start', definition: { id: 'q', title: '任务', summary: '' } as never, confirm() {} }; }, () => { ui.quest = undefined; }],
    ['loadingState', () => { ui.loading('加载', 0); }, () => { ui.loaded(); }],
    ['defeated', () => { ui.showDefeat({ restore() {} }); }, () => { ui.closeDefeat(); }],
    ['suspended', () => { ui.suspend(true); }, () => { ui.suspend(false); }],
    ['worldRebuildCover', () => { ui.setWorldRebuildCover(true); }, () => { ui.setWorldRebuildCover(false); }],
  ];
  for (const [name, enter, leave] of cases) {
    ui.showInstant('提示');
    view.update();
    assert.equal(label.hidden, false, `${name} 前应显示`);
    enter();
    view.update();
    assert.equal(label.hidden, true, `${name} 期间应隐藏屏幕提示`);
    leave();
    ui.showInstant('提示');
    view.update();
    assert.equal(label.hidden, false, `${name} 结束后应恢复显示`);
  }

  Object.assign(menuFrame, { left: 0, top: 0, width: 480, height: 320 });
  Object.assign(domWindow, { innerWidth: 480, innerHeight: 320 });
  view.resize();
  assert.equal(label.style.whiteSpace, 'pre-wrap', '长提示应在屏幕内自动换行');
  assert.equal(label.style.textAlign, 'center');
  assert.equal(label.style.maxWidth, '448px');
  assert.equal(label.style.zIndex, '2', '屏幕提示层应高于同层菜单正文');
});
