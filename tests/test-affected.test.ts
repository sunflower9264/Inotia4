import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import {
  analyzeAffected,
  buildRepoGraph,
  CONTENT_HELPER_FILES,
  HEAVY_DEFERRED_ON_TRANSITIVE,
} from '../tools/test-affected.ts';
import { HOOKS_DIR, setupGitHooks } from '../tools/setup-hooks.ts';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const REPO_GRAPH = buildRepoGraph(REPO_ROOT);

function localGitEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  for (const key of [
    'GIT_DIR',
    'GIT_WORK_TREE',
    'GIT_COMMON_DIR',
    'GIT_INDEX_FILE',
    'GIT_PREFIX',
    'GIT_OBJECT_DIRECTORY',
    'GIT_ALTERNATE_OBJECT_DIRECTORIES',
    'GIT_NAMESPACE',
  ]) delete env[key];
  return env;
}

test('git hooks exist, are executable on POSIX, and call tools/test-affected.ts', () => {
  for (const hook of ['pre-commit', 'pre-push']) {
    const full = path.join(REPO_ROOT, HOOKS_DIR, hook);
    assert.ok(fs.existsSync(full), `missing ${HOOKS_DIR}/${hook}`);
    const content = fs.readFileSync(full, 'utf8');
    assert.match(content, /tools\/test-affected\.ts/, `${hook} must invoke tools/test-affected.ts`);
    if (process.platform !== 'win32') {
      const mode = fs.statSync(full).mode;
      assert.ok((mode & 0o111) !== 0, `${HOOKS_DIR}/${hook} must be executable`);
    }
  }
  const preCommit = fs.readFileSync(path.join(REPO_ROOT, HOOKS_DIR, 'pre-commit'), 'utf8');
  assert.match(preCommit, /--staged/);
  assert.match(preCommit, /--mode=commit/);
  const prePush = fs.readFileSync(path.join(REPO_ROOT, HOOKS_DIR, 'pre-push'), 'utf8');
  assert.match(prePush, /--mode=full/);
});

test('setupGitHooks skips cleanly outside a git checkout', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'framework-hooks-nogit-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const result = setupGitHooks(dir);
  assert.equal(result.configured, false);
  assert.match(result.skipped ?? '', /not a git repository/);
});

test('setupGitHooks configures relative .githooks idempotently in a temp git repo', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'framework-hooks-git-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const init = spawnSync('git', ['init'], { cwd: dir, encoding: 'utf8', env: localGitEnv() });
  assert.equal(init.status, 0, init.stderr);
  fs.mkdirSync(path.join(dir, HOOKS_DIR));
  for (const hook of ['pre-commit', 'pre-push']) {
    fs.writeFileSync(path.join(dir, HOOKS_DIR, hook), '#!/usr/bin/env sh\n', { mode: 0o644 });
  }

  assert.deepEqual(setupGitHooks(dir), { configured: true });
  assert.deepEqual(setupGitHooks(dir), { configured: true });
  const configured = spawnSync('git', ['config', '--get', 'core.hooksPath'], { cwd: dir, encoding: 'utf8', env: localGitEnv() });
  assert.equal(configured.status, 0);
  assert.equal(configured.stdout.trim(), HOOKS_DIR);
  if (process.platform !== 'win32') {
    for (const hook of ['pre-commit', 'pre-push']) {
      assert.ok((fs.statSync(path.join(dir, HOOKS_DIR, hook)).mode & 0o111) !== 0);
    }
  }
});

test('every public/content JSON file maps to validate:content and at least one test', () => {
  const contentDir = path.join(REPO_ROOT, 'public', 'content');
  const jsonFiles = fs.readdirSync(contentDir).filter(name => name.endsWith('.json')).sort();
  assert.ok(jsonFiles.length > 0);
  for (const name of jsonFiles) {
    const plan = analyzeAffected(REPO_ROOT, [`public/content/${name}`], { mode: 'full', graph: REPO_GRAPH });
    assert.ok(plan.validators.includes('validate:content'), `${name} must trigger validate:content`);
    assert.ok(plan.testsToRun.length > 0, `public/content/${name} mapped to 0 tests`);
  }
});

test('all content-reading non-test helpers under tests/ are registered', () => {
  const walk = (dir: string): string[] => {
    const out: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walk(full));
      else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) out.push(full);
    }
    return out;
  };
  const unregistered: string[] = [];
  for (const full of walk(path.join(REPO_ROOT, 'tests'))) {
    const rel = path.relative(REPO_ROOT, full).split(path.sep).join('/');
    const text = fs.readFileSync(full, 'utf8');
    if (/public\/content/.test(text) && !CONTENT_HELPER_FILES.has(rel)) unregistered.push(rel);
  }
  assert.deepEqual(unregistered, [], `unregistered content-reading helper(s) in tests/: ${unregistered.join(', ')}`);
  for (const helper of CONTENT_HELPER_FILES) {
    const full = path.join(REPO_ROOT, helper);
    assert.ok(fs.existsSync(full), `registered content helper does not exist: ${helper}`);
    assert.match(fs.readFileSync(full, 'utf8'), /public\/content/, `${helper} must read public/content`);
  }
});

test('source change selects direct and transitive tests through the reverse import graph', () => {
  const directPlan = analyzeAffected(REPO_ROOT, ['src/ui/changelog-layout.ts'], { mode: 'commit', graph: REPO_GRAPH });
  assert.ok(directPlan.validators.includes('typecheck'));
  assert.ok(directPlan.validators.includes('lint:code'));
  assert.deepEqual(directPlan.lintFiles, ['src/ui/changelog-layout.ts']);
  assert.ok(directPlan.directTests.includes('tests/changelog-layout.test.ts'));
  assert.ok(directPlan.transitiveTests.includes('tests/save-page.test.ts'));
});

test('fixture change routes to the tests that reference it', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'framework-affected-fixture-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'tests', 'fixtures'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'tests', 'fixtures', 'sample.json'), '{}\n');
  fs.writeFileSync(
    path.join(dir, 'tests', 'fixture-user.test.ts'),
    "import assert from 'node:assert/strict';\nassert.ok('fixtures/sample.json');\n",
  );

  const plan = analyzeAffected(dir, ['tests/fixtures/sample.json'], { mode: 'commit' });
  assert.deepEqual(plan.testsToRun, ['tests/fixture-user.test.ts']);
});

test('tool, config, and wiki changes route to exact validators and tests', () => {
  const toolPlan = analyzeAffected(REPO_ROOT, ['tools/test.ts'], { mode: 'commit', graph: REPO_GRAPH });
  assert.ok(toolPlan.validators.includes('typecheck:tools'));
  assert.ok(toolPlan.validators.includes('lint:code'));
  assert.deepEqual(toolPlan.lintFiles, ['tools/test.ts']);
  assert.ok(toolPlan.testsToRun.includes('tests/test-runner.test.ts'));

  const endpointPlan = analyzeAffected(REPO_ROOT, ['config/endpoints.json'], { mode: 'commit', graph: REPO_GRAPH });
  assert.ok(endpointPlan.testsToRun.includes('tests/endpoints.test.ts'));

  const wikiPlan = analyzeAffected(REPO_ROOT, ['AGENTS.md'], { mode: 'commit', graph: REPO_GRAPH });
  assert.deepEqual(wikiPlan.validators, ['lint:wiki']);
});

test('every heavy-deferred test exists and commit mode defers transitive hits until full mode', t => {
  const allTests = new Set(REPO_GRAPH.allTests);
  for (const heavy of HEAVY_DEFERRED_ON_TRANSITIVE) {
    assert.ok(allTests.has(heavy), `heavy-deferred test does not exist: ${heavy}`);
  }

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'framework-affected-heavy-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'src', 'domain'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'tests'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'src', 'domain', 'feature.ts'), 'export const feature = 1;\n');
  fs.writeFileSync(
    path.join(dir, 'tests', 'helper.ts'),
    "import { feature } from '../src/domain/feature.ts';\nexport const helper = feature;\n",
  );
  const heavy = 'tests/world-entity-materialization.test.ts';
  fs.writeFileSync(
    path.join(dir, heavy),
    "import { helper } from './helper.ts';\nexport const used = helper;\n",
  );

  const commitPlan = analyzeAffected(dir, ['src/domain/feature.ts'], { mode: 'commit' });
  assert.deepEqual(commitPlan.deferredTests, [heavy]);
  assert.ok(!commitPlan.testsToRun.includes(heavy));

  const fullPlan = analyzeAffected(dir, ['src/domain/feature.ts'], { mode: 'full' });
  assert.deepEqual(fullPlan.deferredTests, []);
  assert.ok(fullPlan.testsToRun.includes(heavy));

  const directPlan = analyzeAffected(dir, [heavy], { mode: 'commit' });
  assert.deepEqual(directPlan.deferredTests, []);
  assert.ok(directPlan.testsToRun.includes(heavy));
});
