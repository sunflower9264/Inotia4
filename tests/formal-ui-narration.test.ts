import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import type { DialogueLine } from '../src/domain/content.ts';

const hook = registerHooks({
  resolve(specifier, context, next) {
    return specifier === 'phaser'
      ? {
          shortCircuit: true,
          url: `data:text/javascript,${encodeURIComponent(`
            export default {
              Scene: class { constructor(config) { this.key = typeof config === 'string' ? config : config?.key; } },
              Scenes: { Events: { DESTROY: 'destroy', RESUME: 'resume', PAUSE: 'pause' } },
              BlendModes: { NORMAL: 0, ADD: 1, SCREEN: 2, MULTIPLY: 3 },
              Textures: { FilterMode: { NEAREST: 1 } },
              Input: { Events: { POINTER_MOVE: 'pointermove', POINTER_UP: 'pointerup', POINTER_UP_OUTSIDE: 'pointerupoutside' } },
              Math: { Clamp: (value, min, max) => Math.max(min, Math.min(max, value)) },
              Geom: { Rectangle: class {}, Circle: class {} }
            };
          `)}`,
        }
      : next(specifier, context);
  },
});
const { FormalUiView } = await import('../src/ui/formal-ui-view.ts');
hook.deregister();

class FakeLabel {
  readonly element = {} as HTMLDivElement;
  visible = true;
  text = '';
  position = { x: 0, y: 0 };
  readonly styles: Partial<CSSStyleDeclaration> = {};
  setText(text: string): this { this.text = text; return this; }
  setPosition(x: number, y: number): this { this.position = { x, y }; return this; }
  setAnchor(): this { return this; }
  setVisible(visible: boolean): this { this.visible = visible; return this; }
  setStyle(style: Partial<CSSStyleDeclaration>): this { Object.assign(this.styles, style); return this; }
  remove(): void {}
}

class FakeImage {
  file: string;
  x: number;
  y: number;
  width: number | undefined;
  height: number | undefined;
  parent: unknown;
  visible = true;
  origin = { x: 0, y: 0 };
  constructor(file: string, x: number, y: number, width: number | undefined, height: number | undefined, parent: unknown) {
    this.file = file; this.x = x; this.y = y; this.width = width; this.height = height; this.parent = parent;
  }
  getData(key: string): unknown { return key === 'file' ? this.file : undefined; }
  load(file: string): this { this.file = file; return this; }
  setPosition(x: number, y: number): this { this.x = x; this.y = y; return this; }
  setOrigin(x: number, y: number): this { this.origin = { x, y }; return this; }
  setVisible(visible: boolean): this { this.visible = visible; return this; }
}

interface RecordedRect {
  x: number;
  y: number;
  width: number;
  height: number;
  color: number;
  alpha: number;
}

class FakeSurface {
  clearCount = 0;
  readonly rects: RecordedRect[] = [];
  readonly images: FakeImage[] = [];
  readonly root = {
    x: 0,
    scaleX: 1,
    getWorldTransformMatrix: () => ({
      tx: 0,
      ty: 0,
      scaleX: 1,
      scaleY: 1,
      transformPoint: (x: number, y: number) => ({ x, y }),
    }),
  };
  clear(): void {
    this.clearCount++;
    this.rects.length = 0;
    this.images.length = 0;
  }
  layout(): void {}
  visible(): void {}
  rect(x: number, y: number, width: number, height: number, color: number, alpha: number): void {
    this.rects.push({ x: x + 0, y: y + 0, width, height, color, alpha });
  }
  image(file: string, x: number, y: number, width?: number, height?: number, parent?: unknown): FakeImage {
    const img = new FakeImage(file, x + 0, y + 0, width, height, parent);
    this.images.push(img);
    return img;
  }
  container(): Record<string, never> { return {}; }
  measureText(text: string, size: number): number {
    return Array.from(text).length * size;
  }
}

class FakeNode {
  visible = false;
  setVisible(visible: boolean): this { this.visible = visible; return this; }
  setSize(): this { return this; }
  setFillStyle(): this { return this; }
  input?: { hitArea: { setSize(): void } };
}

function withViewport<T>(width: number, height: number, fn: () => T): T {
  const globals = globalThis as Record<string, unknown>;
  const prevWindow = globals.window;
  const prevDoc = globals.document;
  const prevStyle = globals.getComputedStyle;
  globals.window = { innerWidth: width, innerHeight: height };
  globals.document = {
    getElementById: (id: string) => {
      if (id === 'game-frame') return { getBoundingClientRect: () => ({ left: 0, top: 0, width, height }) };
      if (id === 'safe-area') return {};
      return null;
    },
  };
  globals.getComputedStyle = () => ({ paddingLeft: '0', paddingRight: '0', paddingTop: '0', paddingBottom: '0' });
  try {
    return fn();
  } finally {
    if (prevWindow === undefined) delete globals.window;
    else globals.window = prevWindow;
    if (prevDoc === undefined) delete globals.document;
    else globals.document = prevDoc;
    if (prevStyle === undefined) delete globals.getComputedStyle;
    else globals.getComputedStyle = prevStyle;
  }
}

function createViewFixture() {
  const surface = new FakeSurface();
  const domSpeaker = new FakeLabel();
  const domUi = {
    label() {
      return new FakeLabel();
    },
    setOccluded() {},
  };
  const ui = {
    mode: 'game' as const,
    ready: true,
    failed: false,
    suspended: false,
    worldRebuildCover: false,
    skipBackdrop: false,
    loadingState: undefined,
    defeatState: undefined,
    defeated: false,
    choices: undefined,
    quest: undefined,
    dialogueLine: undefined as DialogueLine | undefined,
    dialoguePageMarkup: '',
    revealed: 999,
    portraitFile: undefined as string | undefined,
    playerActor: 'kiyan',
    instant: { text: '', alpha: 1, tick() {} },
  };
  const app = {
    ui,
    domUi,
    director: { canSkip: false },
    storyInterface: { assets: { 'dialogue-edge': 'assets/ui/dialogue-edge.png' } },
  };
  const view = new FormalUiView({} as never, app as never, {} as never);
  const internal = view as unknown as {
    surface: FakeSurface;
    domSpeaker: FakeLabel;
    dialoguePortrait?: FakeImage;
    dialogueDomRuns: FakeLabel[];
    background: FakeNode;
    blocker: FakeNode;
    questPopup: { sync(): void };
    modalView: { sync(): void; invalidate(): void };
    choiceView: { hide(): void };
    sync(target: typeof ui): void;
    paginate(target: typeof ui, text: string): { text: string; end: number }[];
  };
  internal.surface = surface;
  internal.domSpeaker = domSpeaker;
  internal.background = new FakeNode();
  internal.blocker = new FakeNode();
  internal.questPopup = { sync() {} };
  internal.modalView = { sync() {}, invalidate() {} };
  internal.choiceView = { hide() {} };
  return { view: internal, ui, surface, domSpeaker };
}

test('narration shares bottom dialogue box shell without rebuilding, hides speaker and portrait, and keeps original dialogue typography', () => {
  withViewport(960, 640, () => {
    const { view, ui, surface, domSpeaker } = createViewFixture();

    // 先显示一条带说话人和立绘的普通对白，建立底部对话壳层。
    ui.dialogueLine = { speaker: '凯恩', actor: 'kiyan', portrait: 'kiyan', text: '准备好了。' };
    ui.dialoguePageMarkup = '准备好了。';
    ui.portraitFile = 'assets/portraits/kiyan.png';
    view.sync(ui);
    assert.equal(surface.clearCount, 1);
    assert.equal(domSpeaker.visible, true);
    assert.equal(view.dialoguePortrait?.visible, true);

    // 切到系统旁白：与角色对白共享底部框壳层，不重建黑框与金边，但显式隐藏立绘与说话人。
    ui.dialogueLine = {
      speaker: '',
      actor: null,
      portrait: null,
      presentation: 'narration',
      text: '获得$R暗精灵钥匙$B，可开启$S铁门$B。',
    };
    ui.dialoguePageMarkup = ui.dialogueLine.text;
    view.sync(ui);

    assert.equal(surface.clearCount, 1, '角色对白与系统旁白切换时应复用底部黑框壳层，不重建表面');
    assert.deepEqual(surface.rects, [{ x: 0, y: 399, width: 960, height: 218, color: 0x000000, alpha: 0.7 }]);
    const edgeImages = surface.images.filter(image => image.file === 'assets/ui/dialogue-edge.png');
    assert.equal(edgeImages.length, 2, '保留底部框上下两条金边');
    assert.deepEqual(
      edgeImages.map(image => ({ x: image.x, y: image.y, width: image.width, height: image.height })),
      [
        { x: 0, y: 399, width: 960, height: 17 },
        { x: 0, y: 600, width: 960, height: 17 },
      ],
    );

    assert.equal(domSpeaker.visible, false, '系统旁白必须隐藏说话人标签');
    assert.equal(view.dialoguePortrait?.visible, false, '系统旁白必须隐藏既有立绘，即使 portraitFile 尚未清空');

    // 沿用原底部对话框字色 #f5eedf、24px、左对齐 x=30、纵坐标 y=478，并保留 $R/$S/$B 控制码。
    const visibleRuns = view.dialogueDomRuns.filter(run => run.visible);
    assert.deepEqual(
      visibleRuns.map(run => ({ text: run.text, color: run.styles.color, fontSize: run.styles.fontSize, y: run.position.y })),
      [
        { text: '获得', color: '#f5eedf', fontSize: '24px', y: 478 },
        { text: '暗精灵钥匙', color: '#ff0000', fontSize: '24px', y: 478 },
        { text: '，可开启', color: '#f5eedf', fontSize: '24px', y: 478 },
        { text: '铁门', color: '#00b4ff', fontSize: '24px', y: 478 },
        { text: '。', color: '#f5eedf', fontSize: '24px', y: 478 },
      ],
    );
    assert.equal(visibleRuns[0]!.position.x, 30, '水平沿用无立绘对话框左对齐（edges.left + 30）');

    // 两行旁白从 y=478 按行高 29 向下排布，每行左对齐 x=30。
    ui.dialogueLine = {
      speaker: '',
      actor: null,
      portrait: null,
      presentation: 'narration',
      text: '第一行系统旁白。&N第二行。',
    };
    ui.dialoguePageMarkup = ui.dialogueLine.text;
    view.sync(ui);
    const twoLineRuns = view.dialogueDomRuns.filter(run => run.visible);
    assert.deepEqual(
      twoLineRuns.map(run => ({ text: run.text, x: run.position.x, y: run.position.y, color: run.styles.color })),
      [
        { text: '第一行系统旁白。', x: 30, y: 478, color: '#f5eedf' },
        { text: '第二行。', x: 30, y: 507, color: '#f5eedf' },
      ],
    );

    // 切回普通角色对白同样复用壳层且恢复立绘与说话人。
    ui.dialogueLine = { speaker: '凯恩', actor: 'kiyan', portrait: 'kiyan', text: '走吧。' };
    ui.dialoguePageMarkup = '走吧。';
    view.sync(ui);
    assert.equal(surface.clearCount, 1, '系统旁白切回角色对白同样不重建黑框壳层');
    assert.equal(domSpeaker.visible, true);
    assert.equal(view.dialoguePortrait?.visible, true);

    // 直接以 narration 起播时同样绘制底部黑框与金边、不创建立绘、隐藏说话人。
    const fresh = createViewFixture();
    fresh.ui.dialogueLine = {
      speaker: '',
      actor: null,
      portrait: null,
      presentation: 'narration',
      text: '铁门打开了。',
    };
    fresh.ui.dialoguePageMarkup = '铁门打开了。';
    fresh.view.sync(fresh.ui);
    assert.equal(fresh.surface.rects.length, 1);
    assert.equal(fresh.surface.images.filter(img => img.file === 'assets/ui/dialogue-edge.png').length, 2);
    assert.equal(fresh.domSpeaker.visible, false);
    assert.equal(fresh.view.dialoguePortrait, undefined);
    assert.equal(fresh.view.dialogueDomRuns[0]!.position.x, 30);
    assert.equal(fresh.view.dialogueDomRuns[0]!.position.y, 478);

    // 分页按无立绘宽 900px（24px/字 -> 每行 37 字）与 3 行上限切分。
    const pages = fresh.view.paginate(fresh.ui, '一'.repeat(120));
    assert.equal(pages.length, 2);
  });
});

test('screen narration keeps frameless centered 28px cream text at y=320', () => {
  withViewport(960, 640, () => {
    const { view, ui, surface, domSpeaker } = createViewFixture();
    ui.dialogueLine = {
      speaker: '',
      actor: null,
      portrait: null,
      presentation: 'screen',
      text: '黑暗笼罩大地',
    };
    ui.dialoguePageMarkup = ui.dialogueLine.text;
    view.sync(ui);

    assert.equal(surface.rects.length, 0, '黑幕旁白不画底部黑框');
    assert.equal(surface.images.length, 0, '黑幕旁白不画金边或立绘');
    assert.equal(domSpeaker.visible, false);

    // 6 字 * 28px = 168px；box.x = 60, box.width = 840 -> offset = (840 - 168) / 2 = 336 -> x = 396
    // lineHeight = 28 + 5 = 33 -> top = 320 - 33 / 2 = 303.5
    const runs = view.dialogueDomRuns.filter(run => run.visible);
    assert.equal(runs.length, 1);
    assert.equal(runs[0]!.styles.color, '#f5eedf');
    assert.equal(runs[0]!.styles.fontSize, '28px');
    assert.equal(runs[0]!.position.x, 396);
    assert.equal(runs[0]!.position.y, 303.5);
  });
});

test('narration <-> screen transitions rebuild shell cleanly and resize preserves narration typography without speaker or portrait', () => {
  withViewport(960, 640, () => {
    const { view, ui, surface, domSpeaker } = createViewFixture();
    const internal = view as unknown as {
      resize(): void;
      sync(target: typeof ui): void;
      dialogueDomRuns: FakeLabel[];
      dialoguePortrait?: FakeImage;
    };
    const reflowable = ui as typeof ui & { reflowDialogue?: () => void };
    let reflowCalls = 0;
    reflowable.reflowDialogue = () => { reflowCalls++; };

    ui.dialogueLine = {
      speaker: '',
      actor: null,
      portrait: null,
      presentation: 'narration',
      text: '系统旁白正文。',
    };
    ui.dialoguePageMarkup = ui.dialogueLine.text;
    ui.portraitFile = 'assets/portraits/kiyan.png';
    internal.sync(ui);
    assert.equal(surface.rects.length, 1);
    assert.equal(domSpeaker.visible, false);
    assert.equal(internal.dialoguePortrait, undefined);

    // 切到黑幕 screen：必须重建壳层并移除底部黑框与金边。
    ui.dialogueLine = {
      speaker: '',
      actor: null,
      portrait: null,
      presentation: 'screen',
      text: '黑幕转场。',
    };
    ui.dialoguePageMarkup = ui.dialogueLine.text;
    internal.sync(ui);
    assert.equal(surface.clearCount, 2, 'narration -> screen 必须重建壳层');
    assert.equal(surface.rects.length, 0);
    assert.equal(surface.images.length, 0);
    assert.equal(domSpeaker.visible, false);

    // 再切回 narration：重建底部黑框壳层且仍不显示立绘/说话人。
    ui.dialogueLine = {
      speaker: '',
      actor: null,
      portrait: null,
      presentation: 'narration',
      text: '回到亮地图旁白。',
    };
    ui.dialoguePageMarkup = ui.dialogueLine.text;
    internal.sync(ui);
    assert.equal(surface.clearCount, 3, 'screen -> narration 必须重建壳层');
    assert.equal(surface.rects.length, 1);
    assert.equal(domSpeaker.visible, false);
    assert.equal(internal.dialoguePortrait, undefined);

    // 视口缩放触发 resize()：保留旁白无立绘无说话人状态并触发重排。
    internal.resize();
    assert.equal(reflowCalls, 1);
    assert.equal(surface.rects.length, 1);
    assert.equal(domSpeaker.visible, false);
    assert.equal(internal.dialoguePortrait, undefined);
    const runs = internal.dialogueDomRuns.filter(run => run.visible);
    assert.equal(runs[0]!.styles.color, '#f5eedf');
    assert.equal(runs[0]!.position.x, 30);
    assert.equal(runs[0]!.position.y, 478);
  });
});
