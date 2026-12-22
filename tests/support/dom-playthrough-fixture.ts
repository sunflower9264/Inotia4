import assert from 'node:assert/strict';
import { domEvent, domWindow, menuFrame, type MenuElement } from './menu-dom.ts';
import type { FormalUiContext, StoryUIContext } from '../../src/application/ports.ts';
import type { ControlSkin } from '../../src/domain/control-skin.ts';
import type { StoryInterface } from '../../src/domain/story-interface.ts';
import type { WorldIndex } from '../../src/domain/content.ts';
import type { Session } from '../../src/domain/session.ts';
import type { StoryDirector } from '../../src/domain/story-director.ts';
import { SessionCheckpoint } from '../../src/domain/session-checkpoint.ts';
import type { StoryWorldViewSnapshot } from '../../src/application/world-snapshot.ts';
import { InputRouter } from '../../src/application/input-router.ts';
import { formalUiModalScopeActive } from '../../src/ui/formal-presentation.ts';
import { DomUi } from '../../src/ui/dom/dom-ui.ts';
import type { UiNode } from '../../src/ui/dom/node.ts';
import { FormalUiView } from '../../src/ui/formal-ui-view.ts';
import { GameUI } from '../../src/ui/game-ui.ts';
import { StoryUI } from '../../src/ui/story-ui.ts';
import { SceneUiAssets } from '../../src/ui/ui-asset-host.ts';

/** 与 Phaser Scene 事件面一致的最小同步事件表，用于 DOM 视图夹具。 */
export class SceneEvents {
  private readonly listeners = new Map<string, { run: (value: number) => void; context?: unknown; once: boolean }[]>();

  on(event: string, run: (value: number) => void, context?: unknown): this {
    const rows = this.listeners.get(event) ?? [];
    rows.push({ run, context, once: false });
    this.listeners.set(event, rows);
    return this;
  }

  once(event: string, run: (value: number) => void, context?: unknown): this {
    const rows = this.listeners.get(event) ?? [];
    rows.push({ run, context, once: true });
    this.listeners.set(event, rows);
    return this;
  }

  off(event: string, run: (value: number) => void, context?: unknown): this {
    this.listeners.set(event, (this.listeners.get(event) ?? []).filter(row => row.run !== run || row.context !== context));
    return this;
  }

  emit(event: string, ...args: unknown[]): this {
    const value = typeof args[0] === 'number' ? args[0] : 0;
    for (const row of [...(this.listeners.get(event) ?? [])]) {
      if (row.once) {
        this.listeners.set(event, (this.listeners.get(event) ?? []).filter(candidate => candidate !== row));
      }
      row.run.call(row.context, value);
    }
    return this;
  }
}

class ScaleEvents extends SceneEvents {
  width = 1024;
  height = 640;
}

/** 同时满足 FormalUiView、StoryUI 与 UiNode 挂载需要的场景宿主。 */
export class DomSceneHost {
  readonly events = new SceneEvents();
  readonly scale = new ScaleEvents();
  readonly game = {
    events: new SceneEvents(),
    canvas: {
      getBoundingClientRect: () => ({ ...menuFrame, x: menuFrame.left, y: menuFrame.top, right: menuFrame.left + menuFrame.width, bottom: menuFrame.top + menuFrame.height }),
      addEventListener: (_name: string, _listener: unknown) => undefined,
      removeEventListener: (_name: string, _listener: unknown) => undefined,
    },
  };
  readonly time = {
    delayedCall: (_delay: number, _callback: () => void) => ({ remove: () => undefined }),
  };
  readonly nodes: UiNode[] = [];

  onNodeCreated(node: UiNode): void {
    this.nodes.push(node);
  }

  shutdown(): void {
    this.events.emit('shutdown');
  }
}

export interface DomUiHost {
  scene: DomSceneHost;
  domUi: DomUi;
  inputRouter: InputRouter;
  pressKey(key: string, shiftKey?: boolean): boolean;
  dispose(): void;
}

function documentRootElement(): MenuElement {
  const root = domWindow.children[0];
  assert.ok(root, 'menu-dom 根节点存在');
  return root;
}

/** 从安装的模拟 DOM 根节点深度遍历，按 CSS 类名筛选。 */
export function domElementsByClass(className: string): MenuElement[] {
  const found: MenuElement[] = [];
  const visit = (element: MenuElement): void => {
    const classes = element.className.split(/\s+/).filter(Boolean);
    if (classes.includes(className)) found.push(element);
    for (const child of element.children) visit(child);
  };
  visit(documentRootElement());
  return found;
}

function elementVisible(element: MenuElement): boolean {
  for (let node: MenuElement | undefined = element; node; node = node.parentElement) {
    if (node.hidden) return false;
  }
  return true;
}

/** 玩家当前能看到的全部界面文字节点（跳过 hidden 与其祖先 hidden 的节点）。 */
export function visibleDomTextElements(): { element: MenuElement; text: string }[] {
  const found: { element: MenuElement; text: string }[] = [];
  const visit = (element: MenuElement): void => {
    if (element.hidden) return;
    if (element.textContent.trim()) found.push({ element, text: element.textContent.trim() });
    for (const child of element.children) visit(child);
  };
  visit(documentRootElement());
  return found;
}

export function visibleDomTexts(): string[] {
  return visibleDomTextElements().map(entry => entry.text);
}

export function visibleDomTextIncludes(text: string): boolean {
  return visibleDomTexts().some(value => value.includes(text));
}

export function visibleClassTexts(className: string): string[] {
  return domElementsByClass(className).filter(elementVisible).map(element => element.textContent);
}

/** 当前可见且可点击的 `UiSurface.button` 节点，可按按钮文案筛选。 */
export function actionButtons(scene: DomSceneHost, label?: string): UiNode[] {
  return scene.nodes.filter(node =>
    node.active && node.shown && node.input?.enabled && node.getData('uiAction') === true
    && (label === undefined || node.getData('label') === label));
}

function clickableCenter(node: UiNode): { x: number; y: number } {
  const area = node.input?.hitArea;
  assert.ok(area, `按钮缺少命中区：${String(node.getData('label') ?? '')}`);
  assert.ok(node.active && node.shown, `按钮当前不可见：${String(node.getData('label') ?? '')}`);
  assert.ok(node.input?.enabled, `按钮当前被禁用：${String(node.getData('label') ?? '')}`);
  const localX = area.x + area.width / 2, localY = area.y + area.height / 2;
  const allowed = node.input.hitAreaCallback?.(area, localX, localY) ?? true;
  assert.ok(allowed, `按钮当前被遮挡或不可用：${String(node.getData('label') ?? '')}`);
  return node.getWorldTransformMatrix().transformPoint(localX, localY);
}

/** 以真实 DOM 指针事件点击一个 UiNode（pointerdown → pointerup）。 */
export function clickNode(target: UiNode): void {
  const center = clickableCenter(target);
  const event = { id: 1, x: center.x + menuFrame.left, y: center.y + menuFrame.top };
  domEvent(target.element, 'pointerdown', { ...event, isDown: true });
  domEvent(target.element, 'pointerup', { ...event, isDown: false });
}

export function clickButton(scene: DomSceneHost, label: string): void {
  const matches = actionButtons(scene, label);
  assert.equal(matches.length, 1, `唯一可点击按钮：${label}（实际 ${matches.length} 个）`);
  clickNode(matches[0]!);
}

/** 点击当前可见的无文字按钮（选项按钮、任务弹窗确认按钮），按屏幕纵坐标从上到下排序。 */
export function clickUnlabelledButton(scene: DomSceneHost, index = 0): void {
  const matches = actionButtons(scene, '').sort((left, right) => left.getBounds().y - right.getBounds().y);
  assert.ok(matches[index], `第 ${index + 1} 个无文字按钮不存在（实际 ${matches.length} 个）`);
  clickNode(matches[index]!);
}

/** 点击全屏对话阻挡层（玩家点对白画面任意处）。 */
export function clickDialogueBlocker(scene: DomSceneHost): void {
  const blockers = scene.nodes.filter(node => {
    if (!node.active || !node.shown || !node.input?.enabled || node.getData('uiAction')) return false;
    const bounds = node.getBounds();
    return bounds.width >= 600 && bounds.height >= 400;
  });
  assert.ok(blockers.length >= 1, '存在全屏对白点击层');
  const blocker = blockers.sort((left, right) => right.depth - left.depth)[0]!;
  clickNode(blocker);
}

export async function flushUi(rounds = 6): Promise<void> {
  for (let index = 0; index < rounds; index++) {
    await Promise.resolve();
    await new Promise<void>(resolve => setImmediate(resolve));
  }
}

export async function waitForUi(condition: () => boolean, message: string, attempts = 120): Promise<void> {
  for (let index = 0; index < attempts; index++) {
    if (condition()) return;
    await Promise.resolve();
    await new Promise<void>(resolve => setImmediate(resolve));
  }
  throw new Error(`等待界面状态超时：${message}`);
}

/** 安装 DOM 后创建共享的模拟场景、DomUi 与键盘路由桥。 */
export function createDomUiHost(inputRouter = new InputRouter({ textInputFocused: () => false })): DomUiHost {
  const scene = new DomSceneHost();
  const domUi = new DomUi();
  domUi.attach();
  const onKeyDown = (event: Event): void => {
    inputRouter.dispatch(event as KeyboardEvent);
  };
  domWindow.addEventListener('keydown', onKeyDown);
  return {
    scene,
    domUi,
    inputRouter,
    pressKey(key: string, shiftKey = false): boolean {
      const event = new Event('keydown', { bubbles: true, cancelable: true });
      Object.assign(event, { key, shiftKey, repeat: false });
      domWindow.dispatchEvent(event);
      return event.defaultPrevented;
    },
    dispose(): void {
      domWindow.removeEventListener('keydown', onKeyDown);
    },
  };
}

export interface FormalDomFixtureOptions {
  ui: GameUI;
  content: StoryInterface;
  controlSkin: ControlSkin;
  director?: StoryDirector;
  storyUI?: { readonly menuOpen: boolean };
}

export interface FormalDomFixture {
  view: FormalUiView;
  app: FormalUiContext;
  frame(delta?: number): void;
  dispose(): void;
}

/** 挂载真实 FormalUiView 到模拟场景与 DOM，并注册和 FormalUiScene 一致的 modal 键盘作用域。 */
export function mountFormalUi(host: DomUiHost, options: FormalDomFixtureOptions): FormalDomFixture {
  const app: FormalUiContext = {
    ui: options.ui,
    domUi: host.domUi,
    storyInterface: options.content,
    director: options.director,
    storyUI: options.storyUI,
    controlSkin: options.controlSkin,
    checkpoint: new SessionCheckpoint<StoryWorldViewSnapshot>(),
  };
  const view = new FormalUiView(host.scene, app, new SceneUiAssets());
  view.create();
  options.ui.view = view;
  const unregister = host.inputRouter.register('modal', event => view.key(event), {
    active: () => formalUiModalScopeActive(options.ui),
    exclusive: () => view.modalExclusive(),
  });
  return {
    view,
    app,
    frame(delta = 1000): void {
      options.ui.tick(delta);
      view.update();
    },
    dispose(): void {
      unregister();
      if (options.ui.view === view) options.ui.view = undefined;
      view.destroy();
    },
  };
}

export interface StoryMenuDomFixtureOptions {
  ui: GameUI;
  app: StoryUIContext;
  session: Session;
  world: WorldIndex;
  content: StoryInterface;
}

export interface StoryMenuDomFixture {
  menu: StoryUI;
  dispose(): void;
}

/** 挂载真实 StoryUI 到模拟场景与 DOM，并通过 app.ui 的状态变化同步菜单显隐。 */
export function mountStoryMenu(host: DomUiHost, options: StoryMenuDomFixtureOptions): StoryMenuDomFixture {
  const menu = new StoryUI(options.app);
  options.ui.onStateChange = () => menu.sync();
  menu.attach(host.scene as unknown as Parameters<StoryUI['attach']>[0]);
  menu.bind(options.session, options.world, options.content);
  menu.sync();
  return {
    menu,
    dispose(): void {
      menu.releaseSession(options.session);
      options.ui.onStateChange = undefined;
    },
  };
}
