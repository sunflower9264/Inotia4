// 模拟设备自带但版本较旧的 Android System WebView：
// 在局部替身作用域里执行真实兼容层，验证缺失 API 被补齐后的行为与原生实现一致。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript';

class LegacyAbortSignal {
  aborted = false;
}
class LegacyAbortController {
  readonly signal = new LegacyAbortSignal();
  abort(_reason?: unknown): void { this.signal.aborted = true; }
}

const legacyArrayPrototype: { at?: (this: ArrayLike<unknown>, index: number) => unknown } = {};
const LegacyArray = Object.assign(
  function LegacyArray(length: number) { return new Array(length); },
  { isArray: Array.isArray, prototype: legacyArrayPrototype },
);
const legacyStringPrototype: {
  replaceAll?: (this: string, search: string | RegExp,
    replacement: string | ((substring: string, ...args: never[]) => string)) => string;
} = {};
const LegacyString = Object.assign(
  function LegacyString(value?: unknown): string { return String(value); },
  { prototype: legacyStringPrototype },
);
const legacyObject = {
  keys: Object.keys,
  defineProperty: Object.defineProperty,
  prototype: Object.prototype,
};
type LegacyStructuredClone = <T>(value: T) => T;
const legacyGlobal: { structuredClone?: LegacyStructuredClone } = {};

const missingBeforeInstall = {
  throwIfAborted: !('throwIfAborted' in LegacyAbortSignal.prototype),
  reason: !('reason' in LegacyAbortSignal.prototype),
  at: typeof legacyArrayPrototype.at !== 'function',
  hasOwn: typeof (legacyObject as { hasOwn?: unknown }).hasOwn !== 'function',
  replaceAll: typeof legacyStringPrototype.replaceAll !== 'function',
  structuredClone: typeof legacyGlobal.structuredClone !== 'function',
};

const source = readFileSync(new URL('../src/application/browser-compat.ts', import.meta.url), 'utf8');
const { outputText } = transpileModule(source, {
  compilerOptions: { module: ModuleKind.ESNext, target: ScriptTarget.ES2022 },
  fileName: 'browser-compat.ts',
});
const moduleBody = outputText.replace(/export \{\};\s*$/, '');
new Function('Object', 'Array', 'String', 'AbortSignal', 'AbortController', 'globalThis', `'use strict';\n${moduleBody}`)(
  legacyObject, LegacyArray, LegacyString, LegacyAbortSignal, LegacyAbortController, legacyGlobal,
);

interface CompatAbortSignal {
  aborted: boolean;
  readonly reason: unknown;
  throwIfAborted(): void;
}
interface CompatAbortController {
  readonly signal: CompatAbortSignal;
  abort(reason?: unknown): void;
}

test('测试前提：旧 WebView 替身上这些 API 确实缺失', () => {
  for (const [name, missing] of Object.entries(missingBeforeInstall)) assert.equal(missing, true, `${name} 在替身上没有被设为缺失`);
});

test('取消后 throwIfAborted 抛出 AbortError，未取消时什么都不做', () => {
  const signal = new LegacyAbortController() as unknown as CompatAbortController;
  assert.doesNotThrow(() => signal.signal.throwIfAborted());
  const controller = new LegacyAbortController() as unknown as CompatAbortController;
  controller.abort();
  assert.ok(controller.signal.reason instanceof DOMException);
  assert.throws(() => controller.signal.throwIfAborted(),
    (error: unknown) => error instanceof DOMException && error.name === 'AbortError');
});

test('带原因的取消保留原始原因', () => {
  const reason = new Error('演出被取消');
  const controller = new LegacyAbortController() as unknown as CompatAbortController;
  controller.abort(reason);
  assert.equal(controller.signal.reason, reason);
  assert.throws(() => controller.signal.throwIfAborted(), (error: unknown) => error === reason);
});

test('structuredClone 复制标准类型并保留循环引用', () => {
  const clone = legacyGlobal.structuredClone!;
  const source: Record<string, unknown> = {
    date: new Date(1234),
    map: new Map([['key', { count: 1 }]]),
    set: new Set([1, 2]),
    list: [1, , 3],
    nested: { text: '原文' }
  };
  source.self = source;

  const copy = clone(source);
  assert.notEqual(copy, source);
  assert.notEqual(copy.nested, source.nested);
  assert.equal(copy.self, copy);
  assert.deepEqual(copy.date, new Date(1234));
  assert.equal((copy.map as Map<string, { count: number }>).get('key')?.count, 1);
  assert.deepEqual([...(copy.set as Set<number>)], [1, 2]);
  assert.equal((copy.list as unknown[]).length, 3);
  assert.equal(1 in (copy.list as unknown[]), false, '数组空位保持为空位');
});

test('Array.at 按规范处理负下标和越界', () => {
  const at = legacyArrayPrototype.at!;
  assert.equal(at.call([1, 2, 3], -1), 3);
  assert.equal(at.call([1, 2, 3], 0), 1);
  assert.equal(at.call([1, 2, 3], -4), undefined);
  assert.equal(at.call([1, 2, 3], 3), undefined);
});

test('Object.hasOwn 只认自有属性', () => {
  const hasOwn = (legacyObject as unknown as { hasOwn(object: object, property: PropertyKey): boolean }).hasOwn;
  const value = Object.create({ inherited: 1 }) as Record<string, number>;
  value.own = 2;
  assert.equal(hasOwn(value, 'own'), true);
  assert.equal(hasOwn(value, 'inherited'), false);
});

test('String.replaceAll 支持字符串、空串和全局正则', () => {
  const replaceAll = legacyStringPrototype.replaceAll!;
  assert.equal(replaceAll.call('a_b_c', '_', ' · '), 'a · b · c');
  assert.equal(replaceAll.call('abc', '', '-'), '-a-b-c-');
  assert.equal(replaceAll.call('a1b2', /\d/g, '#'), 'a#b#');
  assert.throws(() => replaceAll.call('a1', /\d/, '#'), TypeError);
});
