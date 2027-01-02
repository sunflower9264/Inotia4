import {captureSessionSave} from '../src/application/saved-game.ts';
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import type { StoryUIContext } from '../src/application/ports.ts';
import type { Session } from '../src/domain/session.ts';
import type { WorldIndex } from '../src/domain/content.ts';
import type { SavePageHost } from '../src/ui/save-page.ts';
import type { SaveGame, SaveSlotRef, SlotSummaryReading } from '../src/domain/save-game.ts';
import type { StoryWorldViewSnapshot } from '../src/application/world-snapshot.ts';
import type { ScrollArea, UiSurface } from '../src/ui/widgets.ts';
import { installMenuDom, menuFrame } from './support/menu-dom.ts';

after(installMenuDom());
menuFrame.width = 1200;

const hook = registerHooks({ resolve(specifier, context, next) {
  return specifier === 'phaser' ? { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(`
    export default {
      WEBGL: 2, BlendModes: { NORMAL: 0, ADD: 1 },
      Scene: class {}, Geom: { Rectangle: class {}, Circle: class {} },
      Math: { Clamp: (value, min, max) => Math.max(min, Math.min(max, value)) }
    };
  `)}` } : next(specifier, context);
} });
const { SavePage } = await import('../src/ui/save-page.ts');
hook.deregister();

interface FakeButton {
  active: boolean;
  data: Map<string, unknown>;
  action: () => void;
  setData(key: string, value: unknown): FakeButton;
  getData(key: string): unknown;
  setY(value: number): FakeButton;
  destroy(): void;
}

function makeFakeSurface(width = 1024, height = 640) {
  const buttons: FakeButton[] = [];
  const texts: string[] = [];
  const scrolls: ScrollArea[] = [];
  let overlay: { destroy?: () => void } | undefined;

  const makeNode = (parent?: { list?: unknown[] }) => {
    const value: Record<string, unknown> = { y: 0, active: true, element: { remove() {} } };
    for (const name of ['setOrigin', 'setFlipY', 'setDisplaySize', 'setAlpha', 'setScale', 'setPosition', 'setY', 'setInteractive', 'on']) {
      value[name] = () => value;
    }
    value.destroy = () => {
      value.active = false;
      if (parent?.list) parent.list = parent.list.filter(item => item !== value);
    };
    parent?.list?.push(value);
    return value;
  };

  const surface = {
    width,
    height,
    depth: 200,
    mount: { children: [] as unknown[], appendChild(element: { parentElement?: unknown }) { element.parentElement = this; this.children.push(element); } },
    scene: {
      game: { events: { emit() {} } },
      scale: { width, height },
      textures: { exists: () => true },
    },
    root: {
      width,
      height,
      x: 0,
      y: 0,
      scaleX: 1,
      scaleY: 1,
      list: [] as unknown[],
      setPosition() { return this; },
      setScale() { return this; },
      setSize(w: number, h: number) { this.width = w; this.height = h; return this; },
      setDepth() { return this; },
      add() {},
      remove() {},
      getWorldTransformMatrix: () => ({ tx: 0, ty: 0, scaleX: 1, scaleY: 1, transformPoint: (x: number, y: number) => ({ x, y }) }),
    },
    buttons,
    texts,
    scrolls,
    enabled: () => true,
    layout() {},
    visible() {},
    setOverlay(node: { destroy?: () => void } | undefined) { overlay = node; },
    relayoutOverlay() {},
    pruneDestroyed() {
      for (let i = buttons.length - 1; i >= 0; i--) if (!buttons[i]!.active) buttons.splice(i, 1);
    },
    clear() {
      buttons.length = 0;
      texts.length = 0;
      scrolls.length = 0;
      overlay?.destroy?.();
      overlay = undefined;
    },
    destroy() { this.clear(); },
    image(_file?: string, _x?: number, _y?: number, _w?: number, _h?: number, parent?: { list?: unknown[] }) { return makeNode(parent); },
    imageContain(_file?: string, _x?: number, _y?: number, _w?: number, _h?: number, parent?: { list?: unknown[] }) { return makeNode(parent); },
    rect() { return makeNode(); },
    border() {},
    frame() {},
    measureText(value: string, size: number) { return Array.from(value).length * size * 0.55; },
    text(value: string, _x?: number, _y?: number, _width?: number, size = 20) {
      texts.push(value);
      const label = {
        height: size + 5,
        setOrigin() { return label; },
        setPosition() { return label; },
        destroy() {},
      };
      return label;
    },
    button(label: string, _x: number, _y: number, _w: number, _h: number, action: () => void, options?: { parent?: { list?: unknown[] } }) {
      const data = new Map<string, unknown>([['label', label]]);
      const btn: FakeButton = {
        active: true,
        data,
        action,
        setData(key: string, value: unknown) { data.set(key, value); return btn; },
        getData(key: string) { return data.get(key); },
        setY() { return btn; },
        destroy() {
          btn.active = false;
          if (options?.parent?.list) options.parent.list = options.parent.list.filter(item => item !== btn);
        },
      };
      options?.parent?.list?.push(btn);
      buttons.push(btn);
      return btn;
    },
    scroll(x: number, y: number, w: number, h: number) {
      const content = { list: [] as unknown[], add() {}, remove() {}, removeAll() {} };
      const area = { x, y, width: w, height: h, scrollTop: 0, content, setHeight() {}, layout() {}, destroy() {} };
      scrolls.push(area as unknown as ScrollArea);
      return area as unknown as ScrollArea;
    },
  };

  return {
    surface,
    click(label: string) {
      const btn = buttons.find(entry => entry.active && entry.getData('label') === label);
      assert.ok(btn, `找不到按钮：${label}（当前按钮：${buttons.filter(b => b.active).map(b => b.getData('label')).join(', ')}）`);
      btn.action();
    },
    hasButton(label: string) {
      return buttons.some(entry => entry.active && entry.getData('label') === label);
    },
  };
}

function fixture() {
  let renders = 0, confirmations = 0, syncs = 0, notice = '';
  let currentLoading = false;
  const written: string[] = [];
  const writtenRecords: { slot: SaveSlotRef; record: SaveGame<StoryWorldViewSnapshot> }[] = [];
  const savedRefs: number[] = [];
  const audioCalls: string[] = [];
  const instantMessages: string[] = [];
  const modalMessages: string[] = [];
  const stored = new Map<SaveSlotRef, SaveGame<StoryWorldViewSnapshot>>();
  const view = makeFakeSurface(1024, 640);
  const modal = makeFakeSurface(1024, 640);

  const app = {
    saves: {
      peek: (slot: SaveSlotRef): SlotSummaryReading => {
        const entry = stored.get(slot);
        return entry ? { kind: 'ok', summary: entry.summary } : { kind: 'empty' };
      },
      write: (slot: SaveSlotRef, record: SaveGame<StoryWorldViewSnapshot>) => {
        written.push(`write:${slot}`);
        writtenRecords.push({ slot, record });
        stored.set(slot, structuredClone(record));
      },
      erase: (slot: SaveSlotRef) => {
        written.push(`erase:${slot}`);
        stored.delete(slot);
      },
      rename: (slot: SaveSlotRef, name: string) => {
        written.push(`rename:${slot}:${name}`);
        const entry = stored.get(slot);
        if (entry) entry.summary.name = name;
        return name;
      },
    },
    saveSlot: undefined as number | undefined,
    storyClasses: { classes: [{ id: 'vanguard', name: '先锋' }] },
    menuPanels: { character: { portraits: { hero: { image: 'hero.png' } } }, assets: { 'message-edge': 'edge.png' } },
    captureSaveWorld: () => ({ ok: true as const, map: { id: 'map', name: '地图' }, world: { location: {} } }),
    audio: { ui(name: string) { audioCalls.push(name); } },
  } as unknown as StoryUIContext;

  const session = {
    character: { classId: 'vanguard' }, player: { level: 5 },
    campaign: { start: { actor: 'hero' } },
    capturePersistentState: () => ({}),
  } as unknown as Session;
  const world = { actors: { hero: { portrait: 'hero' } } } as unknown as WorldIndex;

  let page!: InstanceType<typeof SavePage>;
  const renderPage = (loading = currentLoading) => {
    currentLoading = loading;
    view.surface.clear();
    page.render(view.surface as unknown as UiSurface, loading);
  };
  const renderConfirmations = () => {
    modal.surface.clear();
    modalMessages.length = 0;
    page.renderConfirmations();
  };

  const host: SavePageHost = {
    app,
    session: () => session,
    world: () => world,
    contentAssets: () => ({ 'save-slot': 'slot.png', 'save-empty': 'empty.png' }),
    updateConfirmation: () => {
      confirmations += 1;
      renderConfirmations();
    },
    render: () => {
      renders += 1;
      renderPage(currentLoading);
      renderConfirmations();
    },
    sync: () => { syncs += 1; },
    busy: () => false,
    setItemNotice: message => { notice = message; },
    showInstant: message => { instantMessages.push(message); },
    afterManualSave: ref => { savedRefs.push(ref); },
    modal: () => modal.surface as unknown as UiSurface,
    modalWriter: () => ({
      add: spec => { modalMessages.push(spec.text); },
    }),
    beginModal: () => { modal.surface.clear(); modalMessages.length = 0; },
    scroll: (_name, x, y, width, height, surface) => surface.scroll(x, y, width, height),
    finishScroll: () => {},
  };

  page = new SavePage(host);

  const seedSlot = (slot: SaveSlotRef, name?: string) => {
    const captured = captureSessionSave(session, world, app);
    assert.ok(captured.ok);
    const record = structuredClone(captured.record);
    if (name) record.summary.name = name;
    stored.set(slot, record);
    return record;
  };

  return {
    page,
    session,
    world,
    app,
    view,
    modal,
    modalMessages,
    stored,
    written,
    writtenRecords,
    savedRefs,
    audioCalls,
    instantMessages,
    seedSlot,
    renderPage,
    renders: () => renders,
    confirmations: () => confirmations,
    syncs: () => syncs,
    notice: () => notice,
  };
}

test('存档页的 Escape 关闭覆盖、删除与读取确认框，无确认时还给菜单', () => {
  const f = fixture();
  f.seedSlot(1);
  const event = { key: 'Escape', preventDefault() {} } as KeyboardEvent;

  // 1) 覆盖确认：保存模式下点击已有存档槽打开覆盖确认，按 Escape 关闭
  f.renderPage(false);
  f.view.click('存档槽 2');
  assert.equal(f.page.modalOpen, true);
  assert.ok(f.modalMessages.some(text => text.includes('确定覆盖')));
  assert.equal(f.page.handleEscape(event), true);
  assert.equal(f.page.modalOpen, false);
  assert.equal(f.page.handleEscape(event), false, '确认框关闭后 Escape 还给菜单');

  // 2) 删除确认：点击删除按钮打开删除确认，按 Escape 关闭
  f.view.click('存档槽 2 删除');
  assert.equal(f.page.modalOpen, true);
  assert.ok(f.modalMessages.some(text => text.includes('确定删除')));
  assert.equal(f.page.handleEscape(event), true);
  assert.equal(f.page.modalOpen, false);
  assert.equal(f.page.handleEscape(event), false);

  // 3) 读取确认：读档模式下点击已有存档槽打开读取确认，按 Escape 关闭
  f.app.resumeSlot = async () => {};
  f.renderPage(true);
  f.view.click('存档槽 2');
  assert.equal(f.page.modalOpen, true);
  assert.ok(f.modalMessages.some(text => text.includes('确定读取')));
  assert.equal(f.page.handleEscape(event), true);
  assert.equal(f.page.modalOpen, false);
  assert.equal(f.page.handleEscape(event), false);
});

test('改名输入和确认框共同决定页面是否让出输入', () => {
  const f = fixture();
  assert.equal(f.page.blocksPage, false);
  f.seedSlot(1);
  f.app.promptText = () => new Promise(() => {});
  f.renderPage(false);

  f.view.click('存档槽 2 改名');
  assert.equal(f.page.renaming, true);
  assert.equal(f.page.blocksPage, true);
  assert.equal(f.page.modalOpen, false, '改名输入不是弹层');

  f.page.closeInput();
  assert.equal(f.page.renaming, false);
  assert.equal(f.page.blocksPage, false);

  f.view.click('存档槽 2');
  assert.equal(f.page.blocksPage, true);
  assert.equal(f.page.modalOpen, true);
  f.page.cancelPending();
  assert.equal(f.page.blocksPage, false);
  assert.equal(f.page.modalOpen, false);
});

test('保存截图等待期间存档页不接受删除或读取确认', async () => {
  const f = fixture();
  f.seedSlot(1);
  let resolveThumb!: (value: string | undefined) => void;
  f.app.captureSaveThumbnail = () => new Promise(resolve => { resolveThumb = resolve; });
  f.app.resumeSlot = async () => {};

  f.renderPage(false);
  f.view.click('存档槽 2 删除');
  assert.equal(f.page.modalOpen, true, '普通状态下可以打开删除确认');
  f.modal.click('否');
  assert.equal(f.page.modalOpen, false);

  // 点击空槽 1 发起真实保存，生产代码进入等待截图状态
  f.view.click('存档槽 1');
  assert.equal(f.page.isSaving, true, '发起保存后进入真实保存等待态');
  assert.equal(f.page.blocksPage, true, '保存等待期间页面让出输入');

  f.view.click('存档槽 2 删除');
  assert.equal(f.page.modalOpen, false, '保存等待期间点击删除不得打开确认框');

  f.renderPage(true);
  f.view.click('存档槽 2');
  assert.equal(f.page.modalOpen, false, '保存等待期间点击读取不得打开确认框');

  resolveThumb('data:image/jpeg;base64,shot');
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(f.page.isSaving, false);
  assert.equal(f.page.blocksPage, false);
  assert.equal(f.stored.has(0), true);
});

test('存档快照与摘要仍由同一入口生成', () => {
  const f = fixture();
  const captured = captureSessionSave(f.session, f.world, f.app);
  assert.equal(captured.ok, true);
  if (!captured.ok) return;
  assert.equal(captured.record.summary.className, '先锋');
  assert.equal(captured.record.summary.portrait, 'hero.png');
  assert.equal(captured.record.summary.mapName, '地图');
  assert.equal(captured.record.summary.level, 5);
  assert.deepEqual(captured.record.world, { location: {} });
});

test('手动存档成功后通知宿主，自动槽无保存入口，写入失败不通知', () => {
  const f = fixture();
  f.renderPage(false);
  assert.equal(f.view.hasButton('自动存档'), false, '保存页上自动槽没有保存动作按钮');

  f.view.click('存档槽 3');
  assert.deepEqual(f.written, ['write:2']);
  assert.deepEqual(f.savedRefs, [2]);
  assert.equal(f.notice(), '保存成功');
  assert.deepEqual(f.audioCalls, [], '保存落盘回调不重复播放按钮点击音');

  f.view.click('存档槽 3 删除');
  f.modal.click('是');
  assert.deepEqual(f.written, ['write:2', 'erase:2']);
  assert.deepEqual(f.audioCalls, [], '删除落盘回调不重复播放按钮点击音');

  (f.app.saves as unknown as { write: () => void }).write = () => { throw new Error('存储已满'); };
  f.view.click('存档槽 4');
  assert.deepEqual(f.savedRefs, [2], '写失败不触发跳转前的存档交接');
  assert.equal(f.notice(), '保存失败');
});

test('存档页独立取消读档，旧结果不会覆盖新请求', async () => {
  const f = fixture();
  const requests: { signal: AbortSignal; reject: (reason: unknown) => void; resolve: () => void }[] = [];
  f.seedSlot(1);
  f.seedSlot(2);
  f.app.resumeSlot = (_ref, signal) => new Promise<void>((resolve, reject) => requests.push({ signal: signal!, resolve, reject }));

  f.renderPage(true);
  f.view.click('存档槽 2');
  f.modal.click('是');
  assert.equal(requests.length, 1);
  assert.equal(f.page.isBusy, true);

  // 读档进行中点击其他槽不得打开新确认或发起并发读档
  f.view.click('存档槽 3');
  assert.equal(f.page.modalOpen, false);
  assert.equal(requests.length, 1);

  f.page.cancelPending();
  assert.equal(requests[0]!.signal.aborted, true);
  assert.equal(f.page.isBusy, false);

  f.view.click('存档槽 3');
  f.modal.click('是');
  assert.equal(requests.length, 2);

  requests[0]!.reject(new Error('旧读档失败'));
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(f.notice(), '');
  assert.equal(f.page.isBusy, true);

  requests[1]!.resolve();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(f.page.isBusy, false);
  f.page.destroy();
  f.page.destroy();
});

test('等待截图期间关闭页面会立即用最近缩略图落盘，且迟到的截图不会重复写入', async () => {
  const f = fixture();
  let resolveThumb!: (value: string | undefined) => void;
  f.app.captureSaveThumbnail = () => new Promise(resolve => { resolveThumb = resolve; });
  f.app.latestSaveThumbnail = () => 'data:image/jpeg;base64,fallback';
  const diagEvents: { type: string; details?: Record<string, unknown> }[] = [];
  const prevDiag = globalThis.storyDiagnostics;
  globalThis.storyDiagnostics = {
    record(type: string, details?: Record<string, unknown>) { diagEvents.push({ type, details }); },
  } as typeof globalThis.storyDiagnostics;
  try {
    f.renderPage(false);
    f.view.click('存档槽 3');
    assert.equal(f.page.isSaving, true);
    assert.equal(f.page.isBusy, true);
    assert.deepEqual(f.written, []);

    f.page.cancelPending();
    assert.deepEqual(f.written, ['write:2']);
    assert.equal(f.writtenRecords[0]?.record.summary.screenshot, 'data:image/jpeg;base64,fallback');
    assert.equal(f.app.saveSlot, 2);
    assert.deepEqual(f.savedRefs, [2]);
    assert.deepEqual(f.instantMessages, ['保存成功']);
    assert.equal(f.page.isSaving, false);
    assert.equal(diagEvents.some(e => e.type === 'save' && e.details?.mode === 'manual' && e.details?.detached === true), true);

    resolveThumb('data:image/jpeg;base64,late');
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.deepEqual(f.written, ['write:2']);
  } finally {
    globalThis.storyDiagnostics = prevDiag;
  }
});

test('切后台 flushPendingSave 立即提交待写手动存档，且菜单打开时落盘完成仍走页内提示', async () => {
  const f = fixture();
  let resolveThumb!: (value: string | undefined) => void;
  let resolveFlush!: () => void;
  f.app.captureSaveThumbnail = () => new Promise(resolve => { resolveThumb = resolve; });
  f.app.latestSaveThumbnail = () => 'data:image/jpeg;base64,cached';
  (f.app.saves as unknown as { flush: () => Promise<void> }).flush = () => new Promise<void>(resolve => { resolveFlush = resolve; });

  f.renderPage(false);
  f.view.click('存档槽 2');
  assert.equal(f.page.isSaving, true);
  assert.deepEqual(f.written, []);

  f.page.flushPendingSave();
  assert.deepEqual(f.written, ['write:1']);
  assert.equal(f.writtenRecords[0]?.record.summary.screenshot, 'data:image/jpeg;base64,cached');
  assert.equal(f.page.isSaving, true, '等待 IndexedDB flush 期间仍处于保存态');

  resolveThumb('data:image/jpeg;base64,late');
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(f.written, ['write:1'], '迟到截图不重复写入');

  resolveFlush();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(f.page.isSaving, false);
  assert.equal(f.notice(), '保存成功');
  assert.deepEqual(f.instantMessages, [], '菜单仍打开时走页内提示，不重复弹浮动提示');
  assert.equal(f.app.saveSlot, 1);
  assert.deepEqual(f.savedRefs, [1]);
});

test('菜单关闭后落盘成功与失败均通过 showInstant 如实反馈并记录诊断', async () => {
  const f = fixture();
  let resolveFlush!: () => void;
  let rejectFlush!: (reason: unknown) => void;
  let nextMode: 'ok' | 'fail' = 'ok';
  (f.app.saves as unknown as { flush: () => Promise<void> }).flush = () => new Promise<void>((resolve, reject) => {
    if (nextMode === 'ok') resolveFlush = resolve;
    else rejectFlush = reject;
  });

  const diagEvents: { type: string; details?: Record<string, unknown> }[] = [];
  const prevDiag = globalThis.storyDiagnostics;
  globalThis.storyDiagnostics = {
    record(type: string, details?: Record<string, unknown>) { diagEvents.push({ type, details }); },
  } as typeof globalThis.storyDiagnostics;
  try {
    nextMode = 'ok';
    f.renderPage(false);
    f.view.click('存档槽 5');
    f.page.cancelPending();
    resolveFlush();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(f.app.saveSlot, 4);
    assert.deepEqual(f.savedRefs, [4]);
    assert.deepEqual(f.instantMessages, ['保存成功']);

    nextMode = 'fail';
    f.renderPage(false);
    f.view.click('存档槽 6');
    f.page.cancelPending();
    rejectFlush(new Error('IndexedDB lost'));
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(f.app.saveSlot, 4, '失败不覆盖旧槽位');
    assert.deepEqual(f.savedRefs, [4], '失败不触发 afterManualSave');
    assert.deepEqual(f.instantMessages, ['保存成功', '保存失败']);
    assert.equal(diagEvents.some(e => e.type === 'save-error' && e.details?.mode === 'manual' && e.details?.phase === 'flush'), true);
  } finally {
    globalThis.storyDiagnostics = prevDiag;
  }
});

test('改名已提交等待落盘期间切后台调用 closeInput 不会取消落盘回调或吞掉失败提示', async () => {
  const f = fixture();
  f.seedSlot(1, '旧名字');

  let resolveFlush!: () => void;
  let rejectFlush!: (reason: unknown) => void;
  let failNext = false;
  (f.app.saves as unknown as { flush: () => Promise<void> }).flush = () => new Promise<void>((resolve, reject) => {
    if (failNext) rejectFlush = reject;
    else resolveFlush = resolve;
  });

  f.renderPage(false);
  f.app.promptText = async () => '新名字';
  const rendersBefore = f.renders();
  f.view.click('存档槽 2 改名');
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(f.page.renaming, true, '等待 flush 期间保持改名态');
  f.page.closeInput();
  assert.equal(f.page.renaming, true, '已提交落盘中的改名不应被 closeInput 取消');
  resolveFlush();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(f.page.renaming, false);
  assert.ok(f.renders() > rendersBefore, '改名落盘完成后仍刷新标题');

  failNext = true;
  f.app.promptText = async () => '失败名';
  f.view.click('存档槽 2 改名');
  await new Promise(resolve => setTimeout(resolve, 0));
  f.page.closeInput();
  rejectFlush(new Error('IDB lost'));
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(f.page.renaming, false);
  assert.equal(f.notice(), '保存失败');
});

test('TitleMenuController 在场景暂停期间删除存档落盘完成不会造成确认框永久锁死', async () => {
  const { TitleMenuController } = await import('../src/ui/title-menu-controller.ts');
  const { InputRouter } = await import('../src/application/input-router.ts');
  const { SaveSlots, SAVE_FORMAT } = await import('../src/domain/save-game.ts');
  let controller: InstanceType<typeof TitleMenuController> | undefined;
  try {
    let active = true;
    let resolveFlush!: () => void;
    const entries = new Map<string, string>([
      ['game.story.v1.slot0', JSON.stringify({
        format: SAVE_FORMAT,
        summary: { classId: 'vanguard', className: '先锋', portrait: 'p.png', level: 5, mapId: 'm', mapName: '营地', savedAt: 100 },
        session: {},
        world: { location: { map: 'm' } },
      })],
    ]);
    const saves = new SaveSlots({
      getItem: key => entries.get(key) ?? null,
      setItem: (key, value) => { entries.set(key, value); },
      removeItem: key => { entries.delete(key); },
      flush: () => new Promise<void>(resolve => { resolveFlush = resolve; }),
    });
    const runtime = {
      events: { on() {}, off() {}, once() {} },
      scale: { width: 1200, height: 640, zoom: 1, on() {}, off() {} },
      sys: { isActive: () => active },
      textures: { exists: () => true },
    };
    const view = makeFakeSurface(1200, 640);
    const modal = makeFakeSurface(1024, 640);
    const popupMask = {
      visible: false,
      setSize() { return this; },
      setFillStyle() { return this; },
      setDepth() { return this; },
      setVisible(value: boolean) { this.visible = value; return this; },
      setInteractive() { return this; },
      destroy() { this.visible = false; },
    };
    controller = new TitleMenuController(
      runtime as never,
      {
        inputRouter: new InputRouter({ textInputFocused: () => false }),
        saves,
        ui: { ready: true, suspended: false, setMode() {}, loading() {}, menuLoaded() {}, error() {} },
        loadChangelog: async () => ({ version: 2, releases: [] }),
        validateCloudSave: async () => {},
      } as never,
      { preloadResident: async () => {} } as never,
      () => {},
      {
        createSurface: w => (w === 1200 ? view.surface : modal.surface) as never,
        createBackdrop: () => ({ setOrigin() { return this; }, setPosition() { return this; }, setScale() { return this; }, setDisplaySize() { return this; }, fitting() { return this; }, destroy() {} }) as never,
        createPopupMask: () => popupMask as never,
        createCredentials: () => ({ focused: false, show() {}, hide() {}, blur() {}, setRects() {}, setValues() {}, destroy() {} }) as never,
      },
    );
    await controller.open({ page: 'slots' });

    view.click('存档槽 1 删除');
    assert.equal(popupMask.visible, true, '点击删除后打开删除确认弹窗');
    assert.equal(modal.hasButton('是'), true);

    modal.click('是');
    active = false;
    resolveFlush();
    await new Promise(resolve => setTimeout(resolve, 0));

    active = true;
    controller.renderOnResume();
    assert.equal(popupMask.visible, false, '暂停期间删除落盘完成后恢复页面时不得残留确认遮罩');
    assert.equal(modal.hasButton('是'), false, '恢复页面后确认框按钮已清空');
    assert.equal(view.surface.enabled(), true, '底层存档页输入已恢复可用');
    assert.equal(view.hasButton('存档槽 1 删除'), false, '空槽不再显示删除按钮');
    assert.equal(saves.peek(0).kind, 'empty');
  } finally {
    controller?.dispose();
  }
});
