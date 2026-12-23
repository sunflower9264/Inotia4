import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import {
  analyzeAffected,
  buildRepoGraph,
  detectChangedFiles,
  executePlan,
  extractDirectContentBuckets,
  IGNORED_CONTENT_FILES,
  MAP_CROSS_FILE_READERS,
  STORY_GENERATOR_CHECKS,
  type AffectedPlan,
  type PlanStepRunner,
  type ValidatorId,
} from '../tools/test-affected.ts';
import { hasPlaythroughSimulationMarker } from '../tools/playthrough-simulation.ts';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const REPO_GRAPH = buildRepoGraph(REPO_ROOT);

const TEMP_CONTENT_TESTS = new Set<string>([
  'tests/content-build.test.ts',
  'tests/asset-report.test.ts',
  'tests/build-version.test.ts',
]);

const KNOWN_BUCKETS = new Set<string>(['maps']);
for (const entry of fs.readdirSync(path.join(REPO_ROOT, 'public', 'content'), { withFileTypes: true })) {
  if (entry.isFile() && entry.name.endsWith('.json') && !IGNORED_CONTENT_FILES.has(entry.name)) {
    KNOWN_BUCKETS.add(entry.name.slice(0, -'.json'.length));
  }
}

function stripComments(source: string): string {
  let output = '';
  let index = 0;
  let quote: string | null = null;
  while (index < source.length) {
    const char = source[index]!;
    const next = source[index + 1];
    if (quote) {
      output += char;
      if (char === '\\') {
        output += source[++index] ?? '';
        index++;
        continue;
      }
      if (char === quote) quote = null;
      index++;
      continue;
    }
    if (char === '"' || char === "'" || char === '`') {
      quote = char;
      output += char;
      index++;
      continue;
    }
    if (char === '/' && next === '/') {
      while (index < source.length && source[index] !== '\n') index++;
      continue;
    }
    if (char === '/' && next === '*') {
      index += 2;
      while (index < source.length && !(source[index] === '*' && source[index + 1] === '/')) index++;
      index += 2;
      continue;
    }
    output += char;
    index++;
  }
  return output;
}

interface LexToken {
  text: string;
  start: number;
  end: number;
}

function lexQuotedTokens(source: string): LexToken[] {
  const tokens: LexToken[] = [];
  let index = 0;
  while (index < source.length) {
    const char = source[index]!;
    if (char !== '"' && char !== "'" && char !== '`') {
      index++;
      continue;
    }
    const quote = char;
    let cursor = index + 1;
    let text = '';
    while (cursor < source.length) {
      const current = source[cursor]!;
      if (current === '\\') {
        text += source[cursor + 1] ?? '';
        cursor += 2;
        continue;
      }
      if (current === quote) break;
      text += current;
      cursor++;
    }
    tokens.push({ text, start: index, end: cursor + 1 });
    index = cursor + 1;
  }
  return tokens;
}

function addContentPathBuckets(target: Set<string>, text: string): void {
  for (const match of text.matchAll(/(?:public\/)?content\/([a-z0-9-]+)(?:\.json)?/g)) {
    const bucket = match[1]!;
    if (bucket === 'maps' || KNOWN_BUCKETS.has(bucket)) target.add(bucket);
  }
  if (/^(?:\.\.\/)?(?:public\/)?content\/maps\//.test(text) || /^maps\//.test(text)) target.add('maps');
}

function independentContentBuckets(rel: string, source: string): Set<string> {
  const buckets = new Set<string>();
  if (TEMP_CONTENT_TESTS.has(rel)) return buckets;
  const clean = stripComments(source);

  for (const token of lexQuotedTokens(clean)) {
    if (/https?:\/\//.test(token.text)) continue;
    const before = clean.slice(Math.max(0, token.start - 240), token.start);
    const lineStart = clean.lastIndexOf('\n', token.start) + 1;
    const lineEnd = clean.indexOf('\n', token.end);
    const line = clean.slice(lineStart, lineEnd === -1 ? undefined : lineEnd);
    if (/\b(?:writeFixtureFile|writeFile|writeJson)\s*\(/.test(line)) continue;
    const isContentPath = /^(?:\.\.\/)?(?:public\/)?content\//.test(token.text)
      || /^\/content\//.test(token.text);
    const isMapsPrefix = /^maps\//.test(token.text);
    if (isContentPath && /(?:readFileSync|readFile|new URL)\s*\(/.test(before)) {
      addContentPathBuckets(buckets, token.text);
    } else if (isMapsPrefix && /\bread\w*\s*\(/.test(before.slice(-40))) {
      buckets.add('maps');
    }
  }

  const callRe = /\b(?:read|content|readContent|readJson|readMap|contentUrl|loadContentCatalog)\s*(?:<[^<>]*>)?\s*\(\s*(['"`])((?:\\.|(?!\1)[^\\])*?)\1/g;
  for (const match of clean.matchAll(callRe)) {
    const argument = match[2]!;
    if (/^(?:\.\.\/)?(?:public\/)?content\//.test(argument)) addContentPathBuckets(buckets, argument);
    else if (/^maps\//.test(argument)) buckets.add('maps');
    else {
      const name = argument.replace(/\.json$/, '');
      if (KNOWN_BUCKETS.has(name)) buckets.add(name);
    }
  }

  for (const match of clean.matchAll(/\b(?:path\.)?(?:join|resolve)\s*\(([^()]*)\)/g)) {
    const args = match[1]!;
    const hasPublic = /\bpublic\b/.test(args) || /public\/content/.test(args);
    const hasContent = /\bcontent\b/.test(args) || /public\/content/.test(args);
    if (!hasPublic || !hasContent) continue;
    const literals = [...args.matchAll(/(['"`])((?:\\.|(?!\1)[^\\])*?)\1/g)].map(item => item[2]!);
    if (!literals.includes('content') && !literals.some(value => value.includes('public/content'))) continue;
    if (args.includes('maps')) buckets.add('maps');
    const rest = literals.slice(literals.indexOf('content') + 1);
    for (const value of rest) {
      const name = value.replace(/\.json$/, '');
      if (KNOWN_BUCKETS.has(name)) buckets.add(name);
    }
  }

  const allDirVars = [...clean.matchAll(
    /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(path\.join\([^)]*(?:'public\/content'|'public'\s*,\s*'content')[^)]*\))/g,
  )].filter(match => !/'maps'|\/maps\b/.test(match[2]!)).map(match => match[1]!);
  for (const variable of allDirVars) {
    if (new RegExp(`\\breaddir(?:Sync)?\\s*\\(\\s*${variable}\\b`).test(clean)) {
      for (const bucket of KNOWN_BUCKETS) buckets.add(bucket);
    }
  }
  if (/\breaddir(?:Sync)?\s*\(\s*(?:mapsDirectory|mapDir)\b/.test(clean)) buckets.add('maps');
  if (/\breaddir(?:Sync)?\s*\(\s*new URL\(\s*['"]\.\.\/public\/content\/maps\/['"]/.test(clean)) buckets.add('maps');
  if (/\bcollectAssetKeep\s*\(\s*contentDir/.test(clean) && /public\/content/.test(clean)) {
    for (const bucket of KNOWN_BUCKETS) buckets.add(bucket);
  }
  return buckets;
}

function independentTestReaders(): Map<string, Set<string>> {
  const directory = path.join(REPO_ROOT, 'tests');
  const readers = new Map<string, Set<string>>();
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.test.ts')) continue;
    const rel = `tests/${entry.name}`;
    const source = fs.readFileSync(path.join(directory, entry.name), 'utf8');
    if (hasPlaythroughSimulationMarker(source)) continue;
    for (const bucket of independentContentBuckets(rel, source)) {
      let set = readers.get(bucket);
      if (!set) {
        set = new Set<string>();
        readers.set(bucket, set);
      }
      set.add(rel);
    }
  }
  return readers;
}

function expandNpmScripts(scripts: Readonly<Record<string, string>>, name: string, seen = new Set<string>()): string[] {
  if (seen.has(name)) throw new Error(`npm script 循环引用：${name}`);
  const body = scripts[name];
  if (body === undefined) throw new Error(`缺少 npm script：${name}`);
  const nextSeen = new Set(seen);
  nextSeen.add(name);
  const commands: string[] = [];
  for (const segment of body.split(/\s*&&\s*/)) {
    const command = segment.trim();
    if (!command) continue;
    const nested = /^npm run ([\w:-]+)$/.exec(command);
    if (nested) commands.push(...expandNpmScripts(scripts, nested[1]!, nextSeen));
    else commands.push(command);
  }
  return commands;
}

function testFilesIn(commands: readonly string[]): Set<string> {
  const files = new Set<string>();
  for (const command of commands) {
    for (const match of command.matchAll(/\btests\/[a-zA-Z0-9._/-]+\.test\.ts\b/g)) files.add(match[0]);
  }
  return files;
}

function testPlan(validators: ValidatorId[], testsToRun: string[] = []): AffectedPlan {
  return {
    mode: 'full',
    changedFiles: [],
    lintFiles: [],
    validators,
    directTests: [...testsToRun],
    transitiveTests: [],
    testsToRun: [...testsToRun],
    deferredTests: [],
    reasons: {},
  };
}

const HOST_GIT_ENV_KEYS = [
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_INDEX_FILE',
  'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'GIT_COMMON_DIR',
  'GIT_PREFIX',
  'GIT_CEILING_DIRECTORIES',
  'GIT_NAMESPACE',
];

function cleanGitEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of HOST_GIT_ENV_KEYS) delete env[key];
  return env;
}

function withCleanGitEnv<T>(action: () => T): T {
  const saved = new Map<string, string | undefined>();
  for (const key of HOST_GIT_ENV_KEYS) {
    saved.set(key, process.env[key]);
    delete process.env[key];
  }
  try {
    return action();
  } finally {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

function runGit(cwd: string, args: readonly string[], input?: string): string {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', input, env: cleanGitEnv() });
  assert.equal(result.status, 0, `git ${args.join(' ')} 失败：${String(result.stderr)}`);
  return result.stdout;
}

function createTempRepo(t: TestContext): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inoita-gate-hook-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  runGit(dir, ['init', '-b', 'main']);
  runGit(dir, ['config', 'user.name', 'gate-test']);
  runGit(dir, ['config', 'user.email', 'gate-test@example.invalid']);
  const hooksDir = path.join(dir, '.githooks');
  fs.mkdirSync(hooksDir, { recursive: true });
  for (const hook of ['pre-commit', 'pre-push']) {
    fs.copyFileSync(path.join(REPO_ROOT, '.githooks', hook), path.join(hooksDir, hook));
    fs.chmodSync(path.join(hooksDir, hook), 0o755);
  }
  fs.mkdirSync(path.join(dir, 'tools'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'tools', 'test-affected.ts'),
    'import fs from "node:fs";\n'
      + 'fs.writeFileSync("hook-args.json", JSON.stringify(process.argv.slice(2)));\n',
  );
  return dir;
}

function commitAll(dir: string, message: string): string {
  runGit(dir, ['add', '-A']);
  runGit(dir, ['commit', '-m', message]);
  return runGit(dir, ['rev-parse', 'HEAD']).trim();
}

test('content buckets from the independent lexical scan are all selected by analyzeAffected', () => {
  const expected = independentTestReaders();
  for (const bucket of KNOWN_BUCKETS) {
    const plan = analyzeAffected(REPO_ROOT, [`public/content/${bucket}.json`], { mode: 'full', graph: REPO_GRAPH });
    assert.ok(plan.validators.includes('validate:content'), `${bucket} 必须触发 validate:content`);
    assert.ok(plan.validators.includes('story:generators-check'), `${bucket} 必须触发 story:generators-check`);
    assert.ok(plan.testsToRun.length > 0, `${bucket} 没有映射到任何测试`);
    for (const testFile of expected.get(bucket) ?? []) {
      assert.ok(plan.testsToRun.includes(testFile), `${bucket} 变更漏选了 ${testFile}`);
    }
    for (const tempTest of TEMP_CONTENT_TESTS) {
      assert.ok(!plan.testsToRun.includes(tempTest), `临时目录测试 ${tempTest} 不应归入 ${bucket}`);
    }
  }
});

test('helper, template, path.join and directory-scan probes map to content buckets', () => {
  const helperSource = [
    "import { readFileSync } from 'node:fs';",
    "const content = (name: string) => JSON.parse(readFileSync(new URL(`../public/content/${name}`, import.meta.url), 'utf8'));",
    "const drops = content('drops.json');",
    "const map = content(`maps/${'shadow-forest-west'}.json`);",
  ].join('\n');
  assert.deepEqual([...extractDirectContentBuckets(helperSource, KNOWN_BUCKETS, 'tests/probe.test.ts', { fileRel: 'tests/probe.test.ts' })].sort(), ['drops', 'maps']);

  const contentUrlSource = [
    "const contentUrl = (name: string): URL => new URL(`../public/content/${name}`, import.meta.url);",
    "const campaign = contentUrl('campaign.json');",
    "const world = contentUrl('world.json');",
  ].join('\n');
  assert.deepEqual([...extractDirectContentBuckets(contentUrlSource, KNOWN_BUCKETS, 'tests/probe.test.ts', { fileRel: 'tests/probe.test.ts' })].sort(), ['campaign', 'world']);

  const pathJoinSource = [
    "const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');",
    "const contentDir = path.join(ROOT, 'public/content');",
    "const world = readFileSync(path.join(contentDir, 'world.json'), 'utf8');",
    "const map = readFileSync(path.join(ROOT, 'public', 'content', 'maps', `${mapId}.json`), 'utf8');",
  ].join('\n');
  assert.deepEqual([...extractDirectContentBuckets(pathJoinSource, KNOWN_BUCKETS, 'tests/probe.test.ts', { fileRel: 'tests/probe.test.ts' })].sort(), ['maps', 'world']);

  const scanSource = [
    "import { collectAssetKeep } from '../tools/asset-keep.ts';",
    "const root = fileURLToPath(new URL('..', import.meta.url));",
    "const contentDir = path.join(root, 'public/content');",
    "await collectAssetKeep(contentDir, path.join(root, 'public/assets'));",
  ].join('\n');
  const scanned = extractDirectContentBuckets(scanSource, KNOWN_BUCKETS, 'tests/probe.test.ts', {
    fileRel: 'tests/probe.test.ts',
    imports: [{ target: 'tools/asset-keep.ts', runtimeNames: ['collectAssetKeep'] }],
  });
  for (const bucket of KNOWN_BUCKETS) assert.ok(scanned.has(bucket), `目录扫描应覆盖 ${bucket}`);

  const tempSource = [
    "import { mkdtemp, readFile, writeFile } from 'node:fs/promises';",
    "const root = await mkdtemp(path.join(os.tmpdir(), 'probe-'));",
    "const source = path.join(root, 'source');",
    "await writeFile(path.join(source, 'campaign.json'), '{}');",
    "const value = await readFile(path.join(root, 'content', 'world.json'), 'utf8');",
    "await buildContent(source, path.join(root, 'output'));",
  ].join('\n');
  const tempBuckets = extractDirectContentBuckets(tempSource, KNOWN_BUCKETS, 'tests/probe.test.ts', {
    fileRel: 'tests/probe.test.ts',
    imports: [{ target: 'tools/content-build.ts', runtimeNames: ['buildContent'] }],
  });
  assert.deepEqual([...tempBuckets], []);
  for (const tempTest of TEMP_CONTENT_TESTS) {
    assert.equal(fs.existsSync(path.join(REPO_ROOT, tempTest)), true);
    for (const readers of REPO_GRAPH.directContentReaders.values()) {
      assert.ok(!readers.has(tempTest), `${tempTest} 不应出现在真实内容桶里`);
    }
  }
});

test('aliased and namespace scanner imports and literal-array loops map exact buckets', t => {
  const aliasSource = [
    "import path from 'node:path';",
    "import { collectAssetKeep as scan } from '../tools/asset-keep.ts';",
    "const contentDir = path.join('public', 'content');",
    "await scan(contentDir, 'assets');",
    '',
  ].join('\n');
  const aliasBuckets = extractDirectContentBuckets(aliasSource, KNOWN_BUCKETS, 'tests/probe.test.ts', {
    fileRel: 'tests/probe.test.ts',
    imports: [{ target: 'tools/asset-keep.ts', runtimeNames: ['collectAssetKeep'] }],
  });
  for (const bucket of KNOWN_BUCKETS) assert.ok(aliasBuckets.has(bucket), `别名导入应覆盖 ${bucket}`);

  const namespaceSource = [
    "import path from 'node:path';",
    "import * as ak from '../tools/asset-keep.ts';",
    "const contentDir = path.join('public', 'content');",
    "await ak.collectAssetKeep(contentDir, 'assets');",
    '',
  ].join('\n');
  const namespaceBuckets = extractDirectContentBuckets(namespaceSource, KNOWN_BUCKETS, 'tests/probe.test.ts', {
    fileRel: 'tests/probe.test.ts',
    imports: [{ target: 'tools/asset-keep.ts', runtimeNames: ['*'] }],
  });
  for (const bucket of KNOWN_BUCKETS) assert.ok(namespaceBuckets.has(bucket), `命名空间导入应覆盖 ${bucket}`);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inoita-content-alias-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'public', 'content'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'public', 'content', 'campaign.json'), '{}');
  fs.writeFileSync(path.join(dir, 'public', 'content', 'drops.json'), '{}');
  fs.mkdirSync(path.join(dir, 'tools'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'tests'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'tools', 'asset-keep.ts'),
    'export async function collectAssetKeep(_contentDir: string, _assetsDir: string): Promise<void> {}\n',
  );
  fs.writeFileSync(
    path.join(dir, 'tests', 'alias.test.ts'),
    [
      "import path from 'node:path';",
      "import { collectAssetKeep as scan } from '../tools/asset-keep.ts';",
      "const contentDir = path.join('public', 'content');",
      "await scan(contentDir, 'assets');",
      '',
    ].join('\n'),
  );
  fs.writeFileSync(
    path.join(dir, 'tests', 'namespace.test.ts'),
    [
      "import path from 'node:path';",
      "import * as ak from '../tools/asset-keep.ts';",
      "const contentDir = path.join('public', 'content');",
      "await ak.collectAssetKeep(contentDir, 'assets');",
      '',
    ].join('\n'),
  );
  fs.writeFileSync(
    path.join(dir, 'tools', 'array-reader.ts'),
    [
      "import fs from 'node:fs';",
      "import path from 'node:path';",
      "const CONTENT = path.join('public', 'content');",
      "for (const name of ['campaign.json', 'drops.json']) fs.readFileSync(path.join(CONTENT, name), 'utf8');",
      '',
    ].join('\n'),
  );
  fs.writeFileSync(path.join(dir, 'tests', 'array.test.ts'), "import '../tools/array-reader.ts';\n");

  const graph = buildRepoGraph(dir);
  const dropsPlan = analyzeAffected(dir, ['public/content/drops.json'], { mode: 'full', graph });
  for (const testFile of ['tests/alias.test.ts', 'tests/namespace.test.ts', 'tests/array.test.ts']) {
    assert.ok(dropsPlan.testsToRun.includes(testFile), `drops.json 变更应选中 ${testFile}`);
  }
  assert.ok(graph.directContentReaders.get('drops')?.has('tools/array-reader.ts'));
  assert.ok(!graph.directContentReaders.get('maps')?.has('tools/array-reader.ts'), '字面量数组循环不应降级为所有桶');
  const mapsPlan = analyzeAffected(dir, ['public/content/maps/probe.json'], { mode: 'full', graph });
  assert.ok(!mapsPlan.testsToRun.includes('tests/array.test.ts'));

  const characterAtlasSource = fs.readFileSync(path.join(REPO_ROOT, 'tools', 'build-character-atlas.ts'), 'utf8');
  const characterAtlasBuckets = extractDirectContentBuckets(
    characterAtlasSource,
    KNOWN_BUCKETS,
    'tools/build-character-atlas.ts',
    { fileRel: 'tools/build-character-atlas.ts' },
  );
  assert.deepEqual([...characterAtlasBuckets].sort(), ['battle', 'story-classes', 'world']);
  for (const bucket of ['battle', 'story-classes', 'world']) {
    assert.ok(REPO_GRAPH.directContentReaders.get(bucket)?.has('tools/build-character-atlas.ts'), `角色图集应读取 ${bucket}`);
  }
  for (const bucket of ['items', 'campaign', 'maps']) {
    assert.ok(!REPO_GRAPH.directContentReaders.get(bucket)?.has('tools/build-character-atlas.ts'), `角色图集不应读取 ${bucket}`);
  }
  const itemsPlan = analyzeAffected(REPO_ROOT, ['public/content/items.json'], { mode: 'full', graph: REPO_GRAPH });
  assert.ok(!itemsPlan.testsToRun.includes('tests/character-atlas.test.ts'));
});

test('the four previously missed real-content tests and the maps dependency table are wired', () => {
  const readBuckets = (file: string): Set<string> => {
    const result = new Set<string>();
    for (const [bucket, files] of REPO_GRAPH.directContentReaders) {
      if (files.has(file)) result.add(bucket);
    }
    return result;
  };
  for (const bucket of ['campaign', 'world', 'maps']) {
    assert.ok(readBuckets('tests/encounter-barrier-seals.test.ts').has(bucket));
  }
  for (const bucket of ['audio', 'battle', 'campaign', 'character-stats', 'drops', 'items', 'maps', 'world']) {
    assert.ok(readBuckets('tests/chests.test.ts').has(bucket), `chests.test.ts 缺少 ${bucket}`);
  }
  for (const bucket of ['campaign', 'maps']) {
    assert.ok(readBuckets('tests/challenge-workbench.test.ts').has(bucket), `challenge-workbench.test.ts 缺少 ${bucket}`);
  }
  for (const bucket of KNOWN_BUCKETS) {
    assert.ok(readBuckets('tests/asset-keep.test.ts').has(bucket), `asset-keep.test.ts 缺少 ${bucket}`);
  }

  const mapsReaders = REPO_GRAPH.directContentReaders.get('maps') ?? new Set<string>();
  for (const file of MAP_CROSS_FILE_READERS) {
    assert.ok(fs.existsSync(path.join(REPO_ROOT, file)), `地图依赖表条目不存在：${file}`);
    assert.ok(mapsReaders.has(file), `地图依赖表条目未进入 maps 桶：${file}`);
    const source = fs.readFileSync(path.join(REPO_ROOT, file), 'utf8');
    assert.match(source, /\.maps\b|maps\/|mapsDirectory|mapDir|readMap|collectAssetKeep/, `${file} 不包含地图读取证据`);
  }
  for (const file of [
    'tests/story-contract.test.ts',
    'tests/declarative-contract-validation-review.test.ts',
    'tests/story-changes-workbench.test.ts',
    'tests/build-web-packs.test.ts',
    'tests/web-pack-format.test.ts',
  ]) {
    assert.ok(!mapsReaders.has(file), `只读 campaign 或夹具的文件不应塞进 maps 桶：${file}`);
  }
});

test('story gate scripts expand recursively and audit:story:full covers audit:story:fast', () => {
  const packageJson = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8')) as {
    scripts: Record<string, string>;
  };
  const scripts = packageJson.scripts;
  const fastCommands = expandNpmScripts(scripts, 'audit:story:fast');
  const fullCommands = expandNpmScripts(scripts, 'audit:story:full');
  const releaseCommands = expandNpmScripts(scripts, 'release:story');

  const fastTests = testFilesIn(fastCommands);
  const fullTests = testFilesIn(fullCommands);
  for (const testFile of fastTests) {
    assert.ok(fullTests.has(testFile), `audit:story:full 缺少 audit:story:fast 的测试：${testFile}`);
  }

  const fastValidators = fastCommands.filter(command => !command.includes('--test') && !command.startsWith('node tools/test.ts'));
  for (const validator of fastValidators) {
    assert.ok(fullCommands.includes(validator), `audit:story:full 缺少校验器：${validator}`);
    assert.ok(releaseCommands.includes(validator), `release:story 缺少校验器：${validator}`);
  }
  assert.match(scripts['audit:story:fast']!, /npm run audit:stage-maps\b/);
  assert.match(scripts['audit:story:fast']!, /npm run story:generators-check\b/);
  assert.equal(scripts['test:story-playthrough'], 'node tools/test.ts --only-playthrough-sim');
  const generatorCommands = STORY_GENERATOR_CHECKS.map(entry => `node ${entry.args.join(' ')}`);
  for (const command of generatorCommands) assert.ok(fastCommands.includes(command), `story:generators-check 缺少 ${command}`);
  for (const testFile of [
    'tests/quest-mechanisms.test.ts',
    'tests/combat-defeat-ticket.test.ts',
    'tests/declarative-world-state.test.ts',
    'tests/world-entity-visibility.test.ts',
    'tests/encounter-actor-exclusivity.test.ts',
    'tests/off-journal-runtime-e2e.test.ts',
    'tests/sequel-early-hooks.test.ts',
    'tests/sequel-endings.test.ts',
    'tests/sequel-integration-e2e.test.ts',
  ]) {
    assert.ok(fullTests.has(testFile), `audit:story:full 缺少 ${testFile}`);
  }
});

test('new validators execute through executePlan and propagate non-zero exits', () => {
  const calls: { root: string; label: string; command: string; args: string[] }[] = [];
  const failing = executePlan(REPO_ROOT, testPlan(['audit:stage-maps', 'story:generators-check']), (root, label, command, args) => {
    calls.push({ root, label, command, args });
    return calls.length === 3 ? 9 : 0;
  });
  assert.equal(failing, 9);
  assert.equal(calls.length, 3);
  assert.equal(calls[0]!.label, 'audit:stage-maps');
  assert.deepEqual(calls[0]!.args, ['tools/audit-stage-maps.ts']);
  assert.equal(calls[1]!.label, STORY_GENERATOR_CHECKS[0]!.label);
  assert.deepEqual(calls[1]!.args, [...STORY_GENERATOR_CHECKS[0]!.args]);
  assert.equal(calls[2]!.label, STORY_GENERATOR_CHECKS[1]!.label);
  for (const call of calls) assert.equal(call.command, process.execPath);

  const stopped: string[] = [];
  const stageFailure: PlanStepRunner = (_root, label) => {
    stopped.push(label);
    return 4;
  };
  assert.equal(executePlan(REPO_ROOT, testPlan(['audit:stage-maps', 'story:generators-check']), stageFailure), 4);
  assert.deepEqual(stopped, ['audit:stage-maps']);

  const allCalls: string[] = [];
  const success = executePlan(REPO_ROOT, testPlan(['story:generators-check']), (_root, label) => {
    allCalls.push(label);
    return 0;
  });
  assert.equal(success, 0);
  assert.deepEqual(allCalls, STORY_GENERATOR_CHECKS.map(entry => entry.label));
  assert.equal(STORY_GENERATOR_CHECKS.length, 4);
  for (const entry of STORY_GENERATOR_CHECKS) assert.ok(entry.args.includes('--check'));
});

test('validator triggers map content, generator sources, gate configuration and stage-map inputs', () => {
  const plan = (file: string): AffectedPlan => analyzeAffected(REPO_ROOT, [file], { mode: 'commit', graph: REPO_GRAPH });
  assert.ok(plan('public/content/campaign.json').validators.includes('audit:stage-maps'));
  assert.ok(plan('public/content/campaign.json').validators.includes('story:generators-check'));
  assert.ok(plan('public/content/campaign.json').validators.includes('story:audit'));
  assert.ok(plan('public/content/world.json').validators.includes('audit:stage-maps'));
  assert.ok(plan('public/content/maps/shadow-forest-west.json').validators.includes('audit:stage-maps'));
  assert.ok(plan('public/content/maps/shadow-forest-west.json').validators.includes('story:generators-check'));
  assert.ok(plan('src/application/story-performance-validation.ts').validators.includes('audit:stage-maps'));
  assert.ok(plan('tools/audit-stage-maps.ts').validators.includes('audit:stage-maps'));
  assert.ok(!plan('public/content/battle.json').validators.includes('audit:stage-maps'));
  for (const file of [
    'tools/integrate-sequel.ts',
    'tools/apply-quest-dialogues.ts',
    'tools/generate-story-changes-baseline.ts',
    'tools/derive-quest-places.ts',
    'tools/sequel-integration/branch-conditions.ts',
    'tools/quest-dialogue-packs/index.ts',
  ]) {
    assert.ok(plan(file).validators.includes('story:generators-check'), `${file} 必须触发 story:generators-check`);
  }
  assert.ok(!plan('tools/story-map.ts').validators.includes('story:generators-check'));
  for (const file of ['package.json', '.githooks/pre-commit', '.githooks/pre-push']) {
    const result = plan(file);
    assert.ok(result.validators.includes('lint:wiki'), `${file} 必须触发 lint:wiki`);
    assert.ok(result.directTests.includes('tests/test-affected.test.ts'), `${file} 必须触发 test-affected.test.ts`);
    assert.ok(result.directTests.includes('tests/test-affected-gate.test.ts'), `${file} 必须触发 test-affected-gate.test.ts`);
  }
});

test('pre-commit rejects partially staged files and ratchet increases', t => {
  const dir = createTempRepo(t);
  fs.writeFileSync(path.join(dir, 'tracked.txt'), 'one\n');
  commitAll(dir, 'base');
  fs.writeFileSync(path.join(dir, 'tracked.txt'), 'two\n');
  runGit(dir, ['add', 'tracked.txt']);
  fs.writeFileSync(path.join(dir, 'tracked.txt'), 'three\n');
  const partial = spawnSync('sh', ['.githooks/pre-commit'], { cwd: dir, encoding: 'utf8', env: cleanGitEnv() });
  assert.equal(partial.status, 1);
  assert.match(partial.stderr, /tracked\.txt/);
  runGit(dir, ['add', 'tracked.txt']);
  const clean = spawnSync('sh', ['.githooks/pre-commit'], { cwd: dir, encoding: 'utf8', env: cleanGitEnv() });
  assert.equal(clean.status, 0, clean.stderr);
  const recorded = JSON.parse(fs.readFileSync(path.join(dir, 'hook-args.json'), 'utf8')) as string[];
  assert.deepEqual(recorded, ['--staged', '--mode=commit']);

  fs.mkdirSync(path.join(dir, 'tools'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'tools', 'lint-code-ratchet.json'), JSON.stringify({ total: 5, files: { 'a.ts': 3 } }));
  commitAll(dir, 'ratchet baseline');
  fs.writeFileSync(path.join(dir, 'tools', 'lint-code-ratchet.json'), JSON.stringify({ total: 6, files: { 'a.ts': 3 } }));
  runGit(dir, ['add', 'tools/lint-code-ratchet.json']);
  const increased = spawnSync('sh', ['.githooks/pre-commit'], { cwd: dir, encoding: 'utf8', env: cleanGitEnv() });
  assert.equal(increased.status, 1);
  assert.match(increased.stderr, /total/);
  fs.writeFileSync(path.join(dir, 'tools', 'lint-code-ratchet.json'), JSON.stringify({ total: 4, files: { 'a.ts': 2 } }));
  runGit(dir, ['add', 'tools/lint-code-ratchet.json']);
  const decreased = spawnSync('sh', ['.githooks/pre-commit'], { cwd: dir, encoding: 'utf8', env: cleanGitEnv() });
  assert.equal(decreased.status, 0, decreased.stderr);

  runGit(dir, ['rm', '--cached', 'tools/lint-code-ratchet.json']);
  const deleted = spawnSync('sh', ['.githooks/pre-commit'], { cwd: dir, encoding: 'utf8', env: cleanGitEnv() });
  assert.equal(deleted.status, 1);
  assert.match(deleted.stderr, /不得删除/);
});

test('pre-push chooses baselines from push input, origin/main or main, empty tree, and rejects undeterminable pushes', t => {
  const dir = createTempRepo(t);
  fs.writeFileSync(path.join(dir, 'a.txt'), 'a\n');
  const first = commitAll(dir, 'first');
  fs.writeFileSync(path.join(dir, 'a.txt'), 'b\n');
  const second = commitAll(dir, 'second');
  const emptyTree = runGit(dir, ['hash-object', '-t', 'tree', '/dev/null']).trim();

  const readArgs = (): string[] => JSON.parse(fs.readFileSync(path.join(dir, 'hook-args.json'), 'utf8')) as string[];
  const runPush = (input = '') =>
    spawnSync('sh', ['.githooks/pre-push'], { cwd: dir, encoding: 'utf8', input, env: cleanGitEnv() });

  const mainFallback = runPush();
  assert.equal(mainFallback.status, 0, String(mainFallback.stderr));
  assert.deepEqual(readArgs(), ['--base', emptyTree, '--mode=full']);

  runGit(dir, ['checkout', '-b', 'feature']);
  fs.writeFileSync(path.join(dir, 'a.txt'), 'c\n');
  const third = commitAll(dir, 'third');
  const zero = '0'.repeat(40);
  const newBranch = runPush(`refs/heads/feature ${third} refs/heads/feature ${zero}\n`);
  assert.equal(newBranch.status, 0, String(newBranch.stderr));
  assert.deepEqual(readArgs(), ['--base', second, '--mode=full']);

  const existing = runPush(`refs/heads/feature ${third} refs/heads/feature ${first}\n`);
  assert.equal(existing.status, 0, String(existing.stderr));
  assert.deepEqual(readArgs(), ['--base', first, '--mode=full']);

  runGit(dir, ['branch', '-D', 'main']);
  runGit(dir, ['update-ref', 'refs/remotes/origin/main', first]);
  const originMain = runPush(`refs/heads/feature ${third} refs/heads/feature ${zero}\n`);
  assert.equal(originMain.status, 0, String(originMain.stderr));
  assert.deepEqual(readArgs(), ['--base', first, '--mode=full']);

  runGit(dir, ['update-ref', '-d', 'refs/remotes/origin/main']);
  fs.unlinkSync(path.join(dir, 'hook-args.json'));
  const undetermined = runPush(`refs/heads/feature ${third} refs/heads/feature ${zero}\n`);
  assert.notEqual(undetermined.status, 0);
  assert.match(undetermined.stderr, /无法确定/);
  assert.equal(fs.existsSync(path.join(dir, 'hook-args.json')), false);

  const single = createTempRepo(t);
  fs.writeFileSync(path.join(single, 'a.txt'), 'only\n');
  commitAll(single, 'only');
  const singlePush = spawnSync('sh', ['.githooks/pre-push'], { cwd: single, encoding: 'utf8', input: '', env: cleanGitEnv() });
  assert.equal(singlePush.status, 0, singlePush.stderr);
  const singleArgs = JSON.parse(fs.readFileSync(path.join(single, 'hook-args.json'), 'utf8')) as string[];
  assert.deepEqual(singleArgs, ['--base', emptyTree, '--mode=full']);

  const empty = createTempRepo(t);
  const noHead = spawnSync('sh', ['.githooks/pre-push'], { cwd: empty, encoding: 'utf8', input: '', env: cleanGitEnv() });
  assert.notEqual(noHead.status, 0);
  assert.match(noHead.stderr, /无法/);
});

test('pre-push validates every pushed ref instead of only the first one', t => {
  const dir = createTempRepo(t);
  fs.writeFileSync(
    path.join(dir, 'tools', 'test-affected.ts'),
    'import fs from "node:fs";\n'
      + 'fs.appendFileSync("hook-args.json", JSON.stringify(process.argv.slice(2)) + "\\n");\n',
  );
  fs.writeFileSync(path.join(dir, 'a.txt'), 'a\n');
  const base = commitAll(dir, 'base');
  runGit(dir, ['checkout', '-b', 'one']);
  fs.writeFileSync(path.join(dir, 'a.txt'), 'one\n');
  const one = commitAll(dir, 'one');
  runGit(dir, ['checkout', '-b', 'two', 'main']);
  fs.writeFileSync(path.join(dir, 'a.txt'), 'two\n');
  const two = commitAll(dir, 'two');
  const input = `refs/heads/one ${one} refs/heads/one ${base}\nrefs/heads/two ${two} refs/heads/two ${base}\n`;
  const result = spawnSync('sh', ['.githooks/pre-push'], { cwd: dir, encoding: 'utf8', input, env: cleanGitEnv() });
  assert.equal(result.status, 0, String(result.stderr));
  const calls = fs.readFileSync(path.join(dir, 'hook-args.json'), 'utf8')
    .trim()
    .split('\n')
    .map(line => JSON.parse(line) as string[]);
  assert.deepEqual(calls, [
    ['--base', base, '--head', one, '--mode=full'],
    ['--base', base, '--mode=full'],
  ]);
});

test('empty-tree baseline diffs every file in a root commit', t => {
  const dir = createTempRepo(t);
  fs.writeFileSync(path.join(dir, 'a.txt'), 'a\n');
  const only = commitAll(dir, 'root');
  const emptyTree = runGit(dir, ['hash-object', '-t', 'tree', '/dev/null']).trim();
  const changed = withCleanGitEnv(() => detectChangedFiles(dir, { base: emptyTree }));
  assert.ok(changed.includes('a.txt'));
  const committed = withCleanGitEnv(() => detectChangedFiles(dir, { commit: only }));
  assert.ok(committed.includes('a.txt'));
});
