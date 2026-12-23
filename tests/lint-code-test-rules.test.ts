import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lintCode } from '../tools/lint-code.ts';

interface FixtureOptions {
  ratchet?: unknown;
  files?: Record<string, string>;
}

function createFixture(t: test.TestContext, options: FixtureOptions = {}): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'inoita-lint-rules-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'tests', 'support'), { recursive: true });
  fs.mkdirSync(path.join(root, 'tests', 'helpers'), { recursive: true });
  fs.mkdirSync(path.join(root, 'tools'), { recursive: true });
  fs.mkdirSync(path.join(root, 'src'), { recursive: true });
  if (options.ratchet !== undefined) {
    fs.writeFileSync(path.join(root, 'tools', 'lint-code-ratchet.json'), JSON.stringify(options.ratchet), 'utf8');
  }
  for (const [relative, content] of Object.entries(options.files ?? {})) {
    const full = path.join(root, relative);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, 'utf8');
  }
  return root;
}

function ruleSet(root: string, onlyFiles?: string[]): Set<string> {
  return new Set(lintCode(root, onlyFiles).map(violation => violation.rule));
}

test('测试目录允许只读原型调用与 Object.hasOwn', t => {
  const root = createFixture(t, {
    files: {
      'tests/read-only.test.ts': [
        'export const hasComplete = (value: object) => Object.hasOwn(value, "completeText");',
        'export const callMethod = (type: { prototype: { run: (self: unknown) => void } }, instance: unknown) => {',
        '  type.prototype.run.call(instance);',
        '  return Object.create(type.prototype);',
        '};',
        '',
      ].join('\n'),
    },
  });
  assert.deepEqual(lintCode(root), []);
});

test('测试目录拦截原型赋值、mock、defineProperty/defineProperties、assign、Reflect、传递别名与 setPrototypeOf', t => {
  const root = createFixture(t, {
    files: {
      'tests/prototype-writes.test.ts': [
        'class Service { run(): number { return 1; } }',
        'export function tamper(mock: { method: (...args: unknown[]) => void; getter: (...args: unknown[]) => void }) {',
        '  Service.prototype.run = () => 2;',
        '  delete Service.prototype.run;',
        '  mock.method(Service.prototype, "run", () => 3);',
        '  mock.getter(Service.prototype, "run");',
        '  Object.defineProperty(Service.prototype, "run", { value: () => 4 });',
        '  Object.assign(Service.prototype, { run: () => 5 });',
        '  Reflect.set(Service.prototype, "run", () => 6);',
        '  Object.setPrototypeOf({}, Service.prototype);',
        '  const proto = Service.prototype;',
        '  const alias = proto;',
        '  alias.run = () => 7;',
        '  Object.defineProperties(alias, { run: { value: () => 8 } });',
        '  Object.defineProperties(Service.prototype, { run: { value: () => 9 } });',
        '}',
        '',
      ].join('\n'),
    },
  });
  const rules = lintCode(root);
  const prototypeHits = rules.filter(violation => violation.rule === 'no-prototype-tampering');
  assert.equal(prototypeHits.length, 11);
});

test('测试目录拦截显式 any、内联导入类型、空 catch 与 @ts 抑制', t => {
  const root = createFixture(t, {
    files: {
      'tests/legacy.test.ts': [
        '// @ts-ignore legacy bypass',
        'export const leak = (value: any): unknown => value;',
        'export type InlineRef = import("./other.ts").Thing;',
        'export function silent() {',
        '  try { return 1; } catch {}',
        '}',
        '',
      ].join('\n'),
    },
  });
  const rules = ruleSet(root);
  assert.ok(rules.has('no-explicit-any'));
  assert.ok(rules.has('no-inline-import-type'));
  assert.ok(rules.has('no-empty-catch'));
  assert.ok(rules.has('no-ts-suppression'));
});

test('拦截浏览器自动化模块与浏览器二进制启动', t => {
  const root = createFixture(t, {
    files: {
      'tests/browser.test.ts': [
        'import { chromium } from "playwright";',
        'import { browser } from "puppeteer";',
        'export const launch = async (spawn: (command: string, args: string[]) => unknown) => {',
        '  await import("playwright");',
        '  spawn("chromium", ["--headless"]);',
        '  return browser;',
        '};',
        '',
      ].join('\n'),
      'tests/browser-smoke.mjs': [
        'import { launch } from "playwright";',
        'export const run = () => launch();',
        '',
      ].join('\n'),
      'tests/browser-aliases.test.ts': [
        'import { exec as run, spawn as launch } from "node:child_process";',
        'import * as cp from "node:child_process";',
        'export const regexp = /x/;',
        'export const noFalsePositive = () => regexp.exec("chrome");',
        'export const aliased = async () => {',
        '  run("chrome", []);',
        '  launch("chromium", []);',
        '  cp.spawnSync("google-chrome", []);',
        '  const { execFile: launchFile } = await import("node:child_process");',
        '  launchFile("firefox", []);',
        '};',
        '',
      ].join('\n'),
      'tests/nested/browser.js': [
        'const cp = require("node:child_process");',
        'cp.spawn("chromium");',
        '',
      ].join('\n'),
      'tests/nested/deep/leak.mjs': '// work/findings/old-note.md\n',
      'tools/launch-browser.ts': [
        'import { spawnSync } from "node:child_process";',
        'export const run = () => spawnSync("google-chrome", ["--headless"]);',
        '',
      ].join('\n'),
    },
  });
  const violations = lintCode(root);
  const hits = violations.filter(violation => violation.rule === 'no-browser-automation');
  assert.ok(hits.some(violation => violation.file === 'tests/browser.test.ts'));
  assert.ok(hits.some(violation => violation.file === 'tests/browser-smoke.mjs'));
  assert.ok(hits.some(violation => violation.file === 'tools/launch-browser.ts'));
  const testHits = hits.filter(violation => violation.file === 'tests/browser.test.ts');
  assert.equal(testHits.length, 4);
  const aliasHits = hits.filter(violation => violation.file === 'tests/browser-aliases.test.ts');
  assert.equal(aliasHits.length, 4);
  assert.ok(!aliasHits.some(violation => violation.message.includes("exec")), 'regexp.exec("chrome") 不应误报');
  assert.ok(hits.some(violation => violation.file === 'tests/nested/browser.js'), '全量 lint 应递归扫描嵌套 .js');

  const fullLeak = violations.filter(
    violation => violation.file === 'tests/nested/deep/leak.mjs' && violation.rule === 'no-stale-work-ref',
  );
  assert.equal(fullLeak.length, 1, '全量 lint 应递归扫描嵌套 .mjs');
  const incremental = lintCode(root, ['tests/nested/deep/leak.mjs', 'tests/nested/browser.js']);
  assert.ok(incremental.some(violation => violation.file === 'tests/nested/deep/leak.mjs' && violation.rule === 'no-stale-work-ref'));
  assert.ok(incremental.some(violation => violation.file === 'tests/nested/browser.js' && violation.rule === 'no-browser-automation'));
});

test('共享剧情测试驱动不得伪造 place 说话人，普通单测不受影响', t => {
  const root = createFixture(t, {
    files: {
      'tests/support/fake-speaker.ts': 'export const command = { world: { kind: "place", entity: { id: "x" } } };\n',
      'tests/helpers/fake-stage.ts': 'export const action = { kind: "place" };\n',
      'tests/domain-story.test.ts': 'export const fixture = { kind: "place" };\n',
    },
  });
  const hits = lintCode(root).filter(violation => violation.rule === 'no-imperative-test-speaker-fabrication');
  assert.deepEqual(hits.map(violation => violation.file).sort(), [
    'tests/helpers/fake-stage.ts',
    'tests/support/fake-speaker.ts',
  ]);
});

test('debug override 只允许基线文件的上限，共享驱动配额为零', t => {
  const root = createFixture(t, {
    ratchet: {
      files: {
        'tests/legacy-story.test.ts': { forceAvailable: 1, forceProgress: 2 },
      },
    },
    files: {
      'tests/legacy-story.test.ts': [
        'export function legacy(book: { forceAvailable: (...args: unknown[]) => void; forceProgress: (...args: unknown[]) => void }) {',
        '  book.forceAvailable("q", true);',
        '  book.forceProgress("q", { status: "ready" });',
        '  book.forceProgress("q", { status: "active" });',
        '}',
        '',
      ].join('\n'),
      'tests/new-story.test.ts': 'export const call = (book: { forceAvailable: (...args: unknown[]) => void }) => book.forceAvailable("q", true);\n',
      'tests/support/helper.ts': 'export const call = (book: { installTrustedState: (state: unknown) => void }) => book.installTrustedState({});\n',
    },
  });
  const violations = lintCode(root);
  const leaks = violations.filter(violation => violation.rule === 'no-quest-debug-override-leak');
  assert.deepEqual(leaks.map(violation => violation.file).sort(), ['tests/new-story.test.ts', 'tests/support/helper.ts']);
});

test('debug override 拦截解构、别名、call/apply、Reflect.apply 与传递别名', t => {
  const root = createFixture(t, {
    files: {
      'tests/bypass.test.ts': [
        'export function bypass(a: { forceAvailable: (...args: unknown[]) => void }, b: { forceProgress: (...args: unknown[]) => void }) {',
        '  const { forceAvailable: unlock } = a;',
        '  unlock("q", true);',
        '  const progress = b.forceProgress;',
        '  progress("q", {});',
        '  progress.call(b, "q", {});',
        '  b.forceProgress.apply(b, ["q", {}]);',
        '  Reflect.apply(b.forceProgress, b, ["q", {}]);',
        '  const bound = b.forceProgress.bind(b);',
        '  bound("q", {});',
        '  const read = Reflect.get(b, "forceProgress");',
        '  read("q", {});',
        '  Reflect.get(b, "forceProgress").call(b, "q", {});',
        '}',
        '',
      ].join('\n'),
      'tests/param-bypass.test.ts': [
        'export function param({ installTrustedState }: { installTrustedState: (state: unknown) => void }) {',
        '  installTrustedState({});',
        '}',
        '',
      ].join('\n'),
    },
  });
  const leaks = lintCode(root).filter(violation => violation.rule === 'no-quest-debug-override-leak');
  const messages = leaks.map(violation => violation.message);
  assert.ok(messages.some(message => /forceAvailable calls 1 exceed frozen allowance 0/.test(message)), messages.join('\n'));
  assert.ok(messages.some(message => /forceProgress calls 7 exceed frozen allowance 0/.test(message)), messages.join('\n'));
  assert.ok(messages.some(message => /installTrustedState calls 1 exceed frozen allowance 0/.test(message)), messages.join('\n'));
});

test('超过基线上限或基线文件缺失时报错', t => {
  const root = createFixture(t, {
    ratchet: { files: { 'tests/legacy-story.test.ts': { forceProgress: 1 } } },
    files: {
      'tests/legacy-story.test.ts': [
        'export const call = (book: { forceProgress: (...args: unknown[]) => void }) => {',
        '  book.forceProgress("q", {});',
        '  book.forceProgress("q", {});',
        '};',
        '',
      ].join('\n'),
    },
  });
  const leaks = lintCode(root).filter(violation => violation.rule === 'no-quest-debug-override-leak');
  assert.equal(leaks.length, 1);
  assert.match(leaks[0]!.message, /forceProgress calls 2 exceed frozen allowance 1/);
});
test('真实剧情测试默认禁止 script-complete 伪完成、直接状态命令与背包直改，API/规则测试白名单放行', t => {
  const root = createFixture(t, {
    files: {
      'tests/story-fake.test.ts': [
        'import { createStoryTestRuntime } from "./support/story-test-runtime.ts";',
        'export function fake(',
        '  session: {',
        '    applyStoryCommands: (commands: unknown[]) => void;',
        '    recordQuestFact: (...args: unknown[]) => void;',
        '    mark: (flag: string) => void;',
        '    accept: (questId: string) => boolean;',
        '    complete: (questId: string) => boolean;',
        '    bag: { add: (item: string, quantity: number) => void };',
        '  },',
        '  director: { notify: (...args: unknown[]) => void },',
        ') {',
        '  session.applyStoryCommands([{ type: "quest", command: { type: "script-complete", quest: "quest-seq-01" } }]);',
        '  session.applyStoryCommands([{ type: "flag", flag: "story:test", value: true }]);',
        '  session.applyStoryCommands([{ type: "item-give", item: "x", quantity: 1 }]);',
        '  session.applyStoryCommands([{ type: "money-give", amount: 100 }]);',
        '  session.recordQuestFact("defeat", "enemy-1");',
        '  session.mark("story:test");',
        '  session.accept("quest-seq-01");',
        '  session.complete("quest-seq-01");',
        '  director.notify("event", "event-548", "map");',
        '  session.bag.add("x", 1);',
        '  const runtime = createStoryTestRuntime();',
        '  return runtime;',
        '}',
        '',
      ].join('\n'),
      'tests/support/sequel-test-helpers.ts': [
        'export const fake = "script-complete";',
        'export const twice = (h: { session: { accept: (questId: string) => void } }) => {',
        '  h.session.accept("a");',
        '  h.session.accept("b");',
        '};',
        '',
      ].join('\n'),
      'tests/quest-book.test.ts': [
        'import { createStoryTestRuntime, loadOfficialQuestContent } from "./support/story-test-runtime.ts";',
        'export const allowed = (session: { accept: (questId: string) => boolean }) => {',
        '  const runtime = createStoryTestRuntime();',
        '  return [loadOfficialQuestContent, runtime, "script-complete", session.accept("q")];',
        '};',
        '',
      ].join('\n'),
      'tests/other-story.test.ts': 'export const allowed = "script-complete";\n',
    },
  });
  const hits = lintCode(root).filter(violation => violation.rule === 'no-fake-story-state');
  assert.equal(hits.filter(violation => violation.file === 'tests/story-fake.test.ts').length, 10);
  assert.equal(hits.filter(violation => violation.file === 'tests/support/sequel-test-helpers.ts').length, 3);
  assert.equal(hits.some(violation => violation.file === 'tests/other-story.test.ts'), false);
  assert.equal(hits.some(violation => violation.file === 'tests/quest-book.test.ts'), false, 'API 规则测试白名单必须放行');
});

test('测试目录禁止 skip/only 与 skip: true 选项', t => {
  const root = createFixture(t, {
    files: {
      'tests/skip.test.ts': [
        'import test from "node:test";',
        'test.skip("skipped", () => {});',
        'test.only("focused", () => {});',
        'test("options", { skip: true }, () => {});',
        'test("ok", () => {});',
        '',
      ].join('\n'),
    },
  });
  const hits = lintCode(root).filter(violation => violation.rule === 'no-focused-or-skipped-test');
  assert.equal(hits.length, 3);
  assert.equal(hits.every(violation => violation.file === 'tests/skip.test.ts'), true);
});
