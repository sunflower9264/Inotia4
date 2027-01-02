import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type { DialogueLine } from '../src/domain/content.ts';
import { FormalUiView } from '../src/ui/formal-ui-view.ts';
import { GameUI } from '../src/ui/game-ui.ts';
import { DomUi } from '../src/ui/dom/dom-ui.ts';
import { domAssets, type DomImageSource } from '../src/ui/dom/assets.ts';
import { measureUiTextWidth } from '../src/ui/dom/node.ts';
import { SceneUiAssets } from '../src/ui/ui-asset-host.ts';
import { domWindow, installMenuDom, menuFrame, type MenuElement } from './support/menu-dom.ts';

const settle = () => new Promise<void>(resolve => setTimeout(resolve, 0));

function fakeImageSource(file: string): DomImageSource {
  return { url: file, width: 64, height: 64, frame: { x: 0, y: 0, width: 64, height: 64 } };
}

function collectElements(root: MenuElement, predicate: (node: MenuElement) => boolean): MenuElement[] {
  const result: MenuElement[] = [];
  const walk = (node: MenuElement) => {
    if (predicate(node)) result.push(node);
    for (const child of node.children) walk(child);
  };
  walk(root);
  return result;
}

function parseTransformPoint(element: MenuElement): { x: number; y: number } {
  const match = /translate3d\(([-\d.]+)px,\s*([-\d.]+)px,/.exec(element.style.transform ?? '');
  assert.ok(match, `缺少 translate3d 变换: ${element.style.transform}`);
  return { x: Number(match[1]), y: Number(match[2]) };
}

function parseBox(element: MenuElement) {
  return {
    x: Number.parseFloat(element.style.left || '0'),
    y: Number.parseFloat(element.style.top || '0'),
    width: Number.parseFloat(element.style.width || '0'),
    height: Number.parseFloat(element.style.height || '0'),
  };
}

function isRenderedVisible(element: MenuElement): boolean {
  for (let node: MenuElement | undefined = element; node; node = node.parentElement) {
    if (node.hidden) return false;
  }
  return true;
}

async function createViewFixture(t: TestContext, width = 960, height = 640) {
  const restoreDom = installMenuDom();
  Object.assign(menuFrame, { left: 0, top: 0, width, height });
  Object.assign(domWindow, { innerWidth: width, innerHeight: height });

  t.mock.method(domAssets, 'peek', (file: string) => fakeImageSource(file));
  t.mock.method(domAssets, 'acquire', async (file: string) => ({
    source: fakeImageSource(file),
    release() {},
  }));

  const scene = {
    events: new EventEmitter(),
    scale: Object.assign(new EventEmitter(), { width, height }),
    game: { events: new EventEmitter() },
  };
  const ui = new GameUI();
  ui.ready = true;
  ui.playerActor = 'hero';
  const domUi = new DomUi();
  const view = new FormalUiView(
    scene,
    {
      ui,
      domUi,
      director: { canSkip: false, skip() {} },
      storyInterface: { assets: { 'dialogue-edge': 'assets/ui/dialogue-edge.png' } },
    } as never,
    new SceneUiAssets(),
  );
  ui.view = view;
  t.after(() => {
    view.destroy();
    scene.events.emit('shutdown');
    restoreDom();
  });

  view.create();
  await settle();

  const overlaySurface = document.getElementById('ui-overlay') as unknown as MenuElement;
  const overlayLabels = domUi.layer('overlay') as unknown as MenuElement;

  const showLine = (line: DialogueLine, portraitFile?: string) => {
    ui.dialogueLine = line;
    ui.dialogueState = { text: line.text, start: 0, readTo: line.text.length, skipped: false };
    ui.page = line.text;
    ui.revealed = 999;
    if (portraitFile !== undefined) ui.portraitFile = portraitFile;
    view.sync(ui);
  };
  const speakerLabel = () => {
    const label = overlayLabels.children.find(child => child.classList.contains('dom-speaker'));
    assert.ok(label, 'overlay 层应存在说话人标签');
    return label;
  };
  const visibleDialogueRuns = () =>
    overlayLabels.children.filter(child => child.classList.contains('dom-dialogue-run') && !child.hidden);
  const dialogueBoxes = () =>
    collectElements(overlaySurface, node => node.style.background === 'rgba(0,0,0,0.7)' && isRenderedVisible(node));
  const imageContainers = (file?: string) =>
    collectElements(overlaySurface, node =>
      node.children.some(child => !!child.src && (file === undefined || child.src === file)),
    );

  return { view, ui, showLine, speakerLabel, visibleDialogueRuns, dialogueBoxes, imageContainers };
}

test('narration shares bottom dialogue box shell without rebuilding, hides speaker and portrait, and keeps original dialogue typography', async t => {
  const f = await createViewFixture(t, 960, 640);

  // 先显示一条带说话人和立绘的普通对白，建立底部对话壳层。
  f.showLine({ speaker: '主角', actor: 'hero', portrait: 'hero', text: '准备好了。' }, 'assets/portraits/hero.png');
  const initialBoxes = f.dialogueBoxes();
  assert.equal(initialBoxes.length, 1);
  const initialBox = initialBoxes[0]!;
  assert.equal(f.speakerLabel().hidden, false);
  assert.equal(f.speakerLabel().textContent, '主角');
  const initialPortraits = f.imageContainers('assets/portraits/hero.png');
  assert.equal(initialPortraits.length, 1);
  assert.equal(initialPortraits[0]!.hidden, false);

  // 切到系统旁白：与角色对白共享底部框壳层，不重建黑框与金边，但显式隐藏立绘与说话人。
  f.showLine({
    speaker: '',
    actor: null,
    portrait: null,
    presentation: 'narration',
    text: '获得$R暗精灵钥匙$B，可开启$S铁门$B。',
  });

  const narrationBoxes = f.dialogueBoxes();
  assert.equal(narrationBoxes.length, 1);
  assert.strictEqual(narrationBoxes[0], initialBox, '角色对白与系统旁白切换时应复用底部黑框壳层，不重建 DOM');
  assert.deepEqual(parseBox(narrationBoxes[0]!), { x: 0, y: 399, width: 960, height: 218 });

  const edgeImages = f.imageContainers('assets/ui/dialogue-edge.png');
  assert.equal(edgeImages.length, 2, '保留底部框上下两条金边');
  assert.deepEqual(
    edgeImages.map(parseBox),
    [
      { x: 0, y: 399, width: 960, height: 17 },
      { x: 0, y: 600, width: 960, height: 17 },
    ],
  );

  assert.equal(f.speakerLabel().hidden, true, '系统旁白必须隐藏说话人标签');
  assert.equal(f.imageContainers('assets/portraits/hero.png')[0]!.hidden, true, '系统旁白必须隐藏既有立绘，即使 portraitFile 尚未清空');

  // 沿用原底部对话框字色 #f5eedf、24px、左对齐 x=30、纵坐标 y=478，并保留 $R/$S/$B 控制码。
  const visibleRuns = f.visibleDialogueRuns();
  assert.deepEqual(
    visibleRuns.map(run => {
      const point = parseTransformPoint(run);
      return { text: run.textContent, color: run.style.color, fontSize: run.style.fontSize, y: point.y };
    }),
    [
      { text: '获得', color: '#f5eedf', fontSize: '24px', y: 478 },
      { text: '暗精灵钥匙', color: '#ff0000', fontSize: '24px', y: 478 },
      { text: '，可开启', color: '#f5eedf', fontSize: '24px', y: 478 },
      { text: '铁门', color: '#00b4ff', fontSize: '24px', y: 478 },
      { text: '。', color: '#f5eedf', fontSize: '24px', y: 478 },
    ],
  );
  assert.equal(parseTransformPoint(visibleRuns[0]!).x, 30, '水平沿用无立绘对话框左对齐（edges.left + 30）');

  // 两行旁白从 y=478 按行高 29 向下排布，每行左对齐 x=30。
  f.showLine({
    speaker: '',
    actor: null,
    portrait: null,
    presentation: 'narration',
    text: '第一行系统旁白。&N第二行。',
  });
  const twoLineRuns = f.visibleDialogueRuns();
  assert.deepEqual(
    twoLineRuns.map(run => {
      const point = parseTransformPoint(run);
      return { text: run.textContent, x: point.x, y: point.y, color: run.style.color };
    }),
    [
      { text: '第一行系统旁白。', x: 30, y: 478, color: '#f5eedf' },
      { text: '第二行。', x: 30, y: 507, color: '#f5eedf' },
    ],
  );

  // 切回普通角色对白同样复用壳层且恢复立绘与说话人。
  f.showLine({ speaker: '主角', actor: 'hero', portrait: 'hero', text: '走吧。' });
  assert.strictEqual(f.dialogueBoxes()[0], initialBox, '系统旁白切回角色对白同样不重建黑框壳层');
  assert.equal(f.speakerLabel().hidden, false);
  assert.equal(f.imageContainers('assets/portraits/hero.png')[0]!.hidden, false);
});

test('fresh narration creates bottom box without portrait and paginates across full 900px width', async t => {
  const fresh = await createViewFixture(t, 960, 640);
  fresh.showLine({
    speaker: '',
    actor: null,
    portrait: null,
    presentation: 'narration',
    text: '铁门打开了。',
  });

  assert.equal(fresh.dialogueBoxes().length, 1);
  assert.equal(fresh.imageContainers('assets/ui/dialogue-edge.png').length, 2);
  assert.equal(fresh.speakerLabel().hidden, true);
  assert.equal(fresh.imageContainers('assets/portraits/hero.png').length, 0);
  const firstPoint = parseTransformPoint(fresh.visibleDialogueRuns()[0]!);
  assert.equal(firstPoint.x, 30);
  assert.equal(firstPoint.y, 478);

  // 按无立绘 900px 宽与 3 行上限分页：单字宽按真实 DOM 度量，超过 3 行容量应切分为 2 页。
  const charsPerLine = Math.floor(900 / measureUiTextWidth('一', 24));
  const pages = fresh.view.paginate(fresh.ui, '一'.repeat(charsPerLine * 3 + 10));
  assert.equal(pages.length, 2);
});

test('screen narration keeps frameless centered 28px cream text at y=320', async t => {
  const f = await createViewFixture(t, 960, 640);
  f.showLine({
    speaker: '',
    actor: null,
    portrait: null,
    presentation: 'screen',
    text: '黑暗笼罩大地',
  });

  assert.equal(f.dialogueBoxes().length, 0, '黑幕旁白不画底部黑框');
  assert.equal(f.imageContainers().length, 0, '黑幕旁白不画金边或立绘');
  assert.equal(f.speakerLabel().hidden, true);

  const runs = f.visibleDialogueRuns();
  assert.equal(runs.length, 1);
  assert.equal(runs[0]!.style.color, '#f5eedf');
  assert.equal(runs[0]!.style.fontSize, '28px');
  const point = parseTransformPoint(runs[0]!);
  const expectedX = 60 + (840 - measureUiTextWidth('黑暗笼罩大地', 28)) / 2;
  assert.ok(Math.abs(point.x - expectedX) < 0.01, `黑幕文字应水平居中：got ${point.x}, expected ${expectedX}`);
  assert.equal(point.y, 303.5);
});

test('narration <-> screen transitions rebuild shell cleanly and resize preserves narration typography without speaker or portrait', async t => {
  const f = await createViewFixture(t, 960, 640);
  const reflowSpy = t.mock.method(f.ui, 'reflowDialogue');

  f.showLine(
    { speaker: '', actor: null, portrait: null, presentation: 'narration', text: '系统旁白正文。' },
    'assets/portraits/hero.png',
  );
  const firstBox = f.dialogueBoxes()[0];
  assert.ok(firstBox);
  assert.equal(f.speakerLabel().hidden, true);
  assert.equal(f.imageContainers('assets/portraits/hero.png').length, 0);

  // 切到黑幕 screen：必须重建壳层并移除底部黑框与金边。
  f.showLine({ speaker: '', actor: null, portrait: null, presentation: 'screen', text: '黑幕转场。' });
  assert.equal(firstBox.isConnected, false, 'narration -> screen 必须卸载底部黑框壳层');
  assert.equal(f.dialogueBoxes().length, 0);
  assert.equal(f.imageContainers().length, 0);
  assert.equal(f.speakerLabel().hidden, true);

  // 再切回 narration：重建底部黑框壳层且仍不显示立绘/说话人。
  f.showLine({ speaker: '', actor: null, portrait: null, presentation: 'narration', text: '回到亮地图旁白。' });
  const rebuiltBox = f.dialogueBoxes()[0];
  assert.ok(rebuiltBox);
  assert.notStrictEqual(rebuiltBox, firstBox, 'screen -> narration 必须重建新的底部黑框节点');
  assert.equal(f.speakerLabel().hidden, true);
  assert.equal(f.imageContainers('assets/portraits/hero.png').length, 0);

  // 视口缩放触发 resize()：保留旁白无立绘无说话人状态并触发重排。
  f.view.resize();
  assert.equal(reflowSpy.mock.callCount(), 1);
  assert.equal(f.dialogueBoxes().length, 1);
  assert.equal(f.speakerLabel().hidden, true);
  assert.equal(f.imageContainers('assets/portraits/hero.png').length, 0);
  const runs = f.visibleDialogueRuns();
  assert.equal(runs[0]!.style.color, '#f5eedf');
  const point = parseTransformPoint(runs[0]!);
  assert.equal(point.x, 30);
  assert.equal(point.y, 478);

  f.view.destroy();
  assert.equal(f.dialogueBoxes().length, 0);
  assert.equal(f.visibleDialogueRuns().length, 0);
});
