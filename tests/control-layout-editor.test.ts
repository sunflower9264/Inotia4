import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { EventEmitter } from 'node:events';
import type { StorageLike } from '../src/application/device-storage.ts';
import { CONTROL_LAYOUT_STORAGE_KEY } from '../src/application/game-config.ts';
import { CONTROL_PARTS, type ControlSkin } from '../src/domain/control-skin.ts';
import { ControlLayoutPreferences, resolveControlLayout } from '../src/ui/control-layout.ts';
import { domAssets } from '../src/ui/dom/assets.ts';
import { ControlLayoutEditor } from '../src/ui/panels/control-layout-editor.ts';
import { controlViewport } from '../src/ui/viewport.ts';
import { installMenuDom, domEvent, type MenuElement } from './support/menu-dom.ts';

after(installMenuDom());

class MemoryStorage implements StorageLike {
  data = new Map<string, string>();
  getItem(key: string) { return this.data.get(key) ?? null; }
  setItem(key: string, value: string) { this.data.set(key, value); }
}

function findControlElement(controlId: string): MenuElement {
  const screen = document.getElementById('ui-screen') as unknown as MenuElement;
  const stack: MenuElement[] = [screen];
  while (stack.length) {
    const current = stack.pop()!;
    if (current.dataset.controlId === controlId) return current;
    for (const child of current.children) stack.push(child);
  }
  throw new Error(`未找到控件 DOM 节点: ${controlId}`);
}

function readControlGeometry(element: MenuElement): { x: number; y: number; width: number; scaleX: number } {
  const scaleMatch = /scale\(([-\d.]+),/.exec(element.style.transform ?? '');
  return {
    x: Number.parseFloat(element.style.left || '0'),
    y: Number.parseFloat(element.style.top || '0'),
    width: Number.parseFloat(element.style.width || '0'),
    scaleX: scaleMatch ? Number(scaleMatch[1]) : 1,
  };
}

test('dragging a scaled control keeps its scale and stays inside the viewport', t => {
  t.mock.method(domAssets, 'acquire', async (file: string) => ({
    source: { url: file, width: 32, height: 32, frame: { x: 0, y: 0, width: 32, height: 32 } },
    release() {}
  }));
  const storage = new MemoryStorage();
  storage.setItem(CONTROL_LAYOUT_STORAGE_KEY,
    JSON.stringify({ version: 2, positions: { 'slot-0': { x: .5, y: .5, scale: 2 } } }));
  const preferences = new ControlLayoutPreferences(storage);
  const scene = {
    events: new EventEmitter(),
    game: { events: new EventEmitter() },
    scale: Object.assign(new EventEmitter(), { width: 1024, height: 640 })
  };
  const skin = Object.fromEntries(CONTROL_PARTS.map(part => [part, `${part}.png`])) as ControlSkin;
  const editor = new ControlLayoutEditor(scene, preferences, skin,
    { close: 'close.png', 'close-pressed': 'close-pressed.png' }, () => {});
  try {
    editor.open([]);
    const control = findControlElement('slot-0');
    const initial = readControlGeometry(control);
    assert.equal(initial.scaleX, 2, '按钮保持放大倍数');
    const send = (name: string, x: number, isDown: boolean) =>
      domEvent(control, name, { id: 1, x, y: initial.y, isDown });
    send('pointerdown', initial.x, true);
    send('pointermove', initial.x + 600, true);
    send('pointermove', initial.x + 2000, true);
    const dragged = readControlGeometry(control);
    assert.equal(dragged.scaleX, 2, '拖动过程中不把放大倍数算回 1 倍');
    assert.ok(dragged.x + dragged.width * dragged.scaleX / 2 <= 1024 + .5,
      `放大后的按钮不能拖出屏幕: ${dragged.x}`);
    send('pointerup', initial.x + 2000, false);
    const saved = preferences.snapshot()['slot-0']!;
    assert.equal(saved.scale, 2, '松手落盘保留放大倍数');
    const placement = resolveControlLayout(controlViewport(), preferences.snapshot())['slot-0'];
    assert.ok(Math.abs(placement.x - dragged.x) < .5, '松手后的位置与拖动中一致，不突然弹回');
    assert.ok(placement.x + placement.width / 2 <= 1024 + .5);
  } finally {
    editor.destroy();
    scene.events.emit('shutdown');
  }
});
