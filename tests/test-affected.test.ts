import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  analyzeAffected,
  buildRepoGraph,
  CONTENT_HELPER_FILES,
  HEAVY_DEFERRED_ON_TRANSITIVE,
  IGNORED_CONTENT_FILES,
} from '../tools/test-affected.ts';
import { HOOKS_DIR, setupGitHooks } from '../tools/setup-hooks.ts';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const REPO_GRAPH = buildRepoGraph(REPO_ROOT);

test('git hooks exist and are executable on POSIX', () => {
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
});

test('setupGitHooks skips cleanly outside a git checkout', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inoita-hooks-nogit-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const result = setupGitHooks(dir);
  assert.equal(result.configured, false);
});

test('every public/content JSON file (except explicitly ignored ones) maps cleanly and every content-reading test helper is registered', () => {
  const contentDir = path.join(REPO_ROOT, 'public', 'content');
  const jsonFiles = fs.readdirSync(contentDir).filter(name => name.endsWith('.json') && !IGNORED_CONTENT_FILES.has(name));
  for (const name of jsonFiles) {
    const plan = analyzeAffected(REPO_ROOT, [`public/content/${name}`], { mode: 'full', graph: REPO_GRAPH });
    assert.ok(plan.validators.includes('validate:content'), `${name} must trigger validate:content`);
    assert.ok(plan.testsToRun.length > 0, `public/content/${name} mapped to 0 tests`);
  }

  // Prevent silent drift if a new non-test file under tests/ reads public/content directly.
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
    if (/public\/content/.test(text) && !CONTENT_HELPER_FILES.has(rel)) {
      unregistered.push(rel);
    }
  }
  assert.deepEqual(unregistered, [], `unregistered content-reading helper(s) in tests/: ${unregistered.join(', ')}`);
});

test('retroactive regression coverage: real past breaking changes select every test they broke in commit mode', () => {
  // 1. Commit 798f41df: mandatory script owner in world-campaign-validation.ts
  const schemaPlan = analyzeAffected(REPO_ROOT, ['src/application/world-campaign-validation.ts'], { mode: 'commit', graph: REPO_GRAPH });
  assert.ok(schemaPlan.validators.includes('typecheck'));
  assert.ok(schemaPlan.validators.includes('lint:code'));
  assert.ok(schemaPlan.validators.includes('validate:content'));
  for (const expected of [
    'tests/declarative-contract-validation-review.test.ts',
    'tests/declarative-world-state.test.ts',
    'tests/quest-condition-and-handover.test.ts',
    'tests/story-implicit-actors.test.ts',
  ]) {
    assert.ok(schemaPlan.testsToRun.includes(expected), `world-campaign-validation change must select ${expected}`);
  }

  // 2. Commit 84db76e9 & 00ae0003: world.json / maps/*.json changes
  const mapPlan = analyzeAffected(REPO_ROOT, ['public/content/world.json', 'public/content/maps/goblin-s-lair-2-86774f0b.json'], { mode: 'commit', graph: REPO_GRAPH });
  assert.ok(mapPlan.testsToRun.includes('tests/story-actor-ledger.test.ts'), 'world.json change must select story-actor-ledger');
  assert.ok(mapPlan.testsToRun.includes('tests/chest-reachability.test.ts'), 'maps/* change must select chest-reachability');

  // 3. Commit 5e356d69: items.json change
  const itemPlan = analyzeAffected(REPO_ROOT, ['public/content/items.json'], { mode: 'commit', graph: REPO_GRAPH });
  assert.ok(itemPlan.testsToRun.includes('tests/inventory.test.ts'), 'items.json change must select inventory.test.ts');

  // 4. Campaign edits: all 9 campaign-broken tests run immediately in commit mode
  const campaignPlan = analyzeAffected(REPO_ROOT, ['public/content/campaign.json'], { mode: 'commit', graph: REPO_GRAPH });
  assert.ok(campaignPlan.validators.includes('validate:content'));
  assert.ok(campaignPlan.validators.includes('story:audit'));
  assert.ok(campaignPlan.validators.includes('audit:stage-maps'));
  assert.ok(campaignPlan.validators.includes('story:generators-check'));
  for (const expected of [
    'tests/boss-engagement.test.ts',
    'tests/inventory.test.ts',
    'tests/main-story-presentation-batch3.test.ts',
    'tests/movement.test.ts',
    'tests/quest-enemies.test.ts',
    'tests/quest-rewards.test.ts',
    'tests/story-character-locations.test.ts',
    'tests/story-location-effect.test.ts',
    'tests/story-map-objects.test.ts',
    'tests/story-performance.test.ts',
  ]) {
    assert.ok(campaignPlan.testsToRun.includes(expected), `campaign.json change must select ${expected} in commit mode`);
  }
  for (const expected of ['tests/challenge-workbench.test.ts', 'tests/chests.test.ts', 'tests/encounter-barrier-seals.test.ts']) {
    assert.ok(campaignPlan.testsToRun.includes(expected), `campaign.json change must select ${expected}`);
  }

  // 5. 先前漏跑的真实内容读取测试与临时目录反例
  const mapPlanFull = analyzeAffected(REPO_ROOT, ['public/content/maps/shadow-forest-west.json'], { mode: 'full', graph: REPO_GRAPH });
  for (const expected of ['tests/challenge-workbench.test.ts', 'tests/chests.test.ts', 'tests/encounter-barrier-seals.test.ts', 'tests/asset-keep.test.ts']) {
    assert.ok(mapPlanFull.testsToRun.includes(expected), `maps change must select ${expected}`);
  }
  assert.ok(!mapPlanFull.testsToRun.includes('tests/story-contract.test.ts'), '只读 campaign 的 story-contract 不应塞进 maps 桶');
  for (const tempTest of ['tests/content-build.test.ts', 'tests/asset-report.test.ts', 'tests/build-version.test.ts']) {
    assert.ok(!mapPlanFull.testsToRun.includes(tempTest), `临时目录测试 ${tempTest} 不应归入 maps 桶`);
  }

  const dropsPlan = analyzeAffected(REPO_ROOT, ['public/content/drops.json'], { mode: 'full', graph: REPO_GRAPH });
  assert.ok(dropsPlan.testsToRun.includes('tests/chests.test.ts'), 'drops.json change must select chests');
});

test('commit mode defers heavy transitive outliers while full mode runs everything without deferral', () => {
  const commitPlan = analyzeAffected(REPO_ROOT, ['src/domain/bag.ts'], { mode: 'commit', graph: REPO_GRAPH });
  const fullPlan = analyzeAffected(REPO_ROOT, ['src/domain/bag.ts'], { mode: 'full', graph: REPO_GRAPH });
  assert.deepEqual(fullPlan.deferredTests, []);
  for (const deferred of commitPlan.deferredTests) {
    assert.ok(fullPlan.testsToRun.includes(deferred), `full mode must include deferred test ${deferred}`);
  }
  for (const heavy of HEAVY_DEFERRED_ON_TRANSITIVE) {
    const directPlan = analyzeAffected(REPO_ROOT, [heavy], { mode: 'commit', graph: REPO_GRAPH });
    assert.ok(directPlan.testsToRun.includes(heavy), `directly editing ${heavy} must run it in commit mode`);
  }
});

test('tool, fixture, config, and wiki changes route to exact validators and tests', () => {
  const fixturePlan = analyzeAffected(REPO_ROOT, ['tests/fixtures/story-actor-ledger.json'], { mode: 'commit', graph: REPO_GRAPH });
  assert.ok(fixturePlan.testsToRun.includes('tests/story-actor-ledger.test.ts'));

  const toolPlan = analyzeAffected(REPO_ROOT, ['tools/test.ts'], { mode: 'commit', graph: REPO_GRAPH });
  assert.ok(toolPlan.validators.includes('typecheck:tools'));
  assert.ok(toolPlan.validators.includes('lint:code'));
  assert.ok(toolPlan.testsToRun.includes('tests/test-runner.test.ts'));

  const endpointPlan = analyzeAffected(REPO_ROOT, ['config/endpoints.json'], { mode: 'commit', graph: REPO_GRAPH });
  assert.ok(endpointPlan.testsToRun.includes('tests/endpoints.test.ts'));

  const wikiPlan = analyzeAffected(REPO_ROOT, ['AGENTS.md'], { mode: 'commit', graph: REPO_GRAPH });
  assert.deepEqual(wikiPlan.validators, ['lint:wiki']);

  for (const gateFile of ['package.json', '.githooks/pre-commit', '.githooks/pre-push']) {
    const gatePlan = analyzeAffected(REPO_ROOT, [gateFile], { mode: 'commit', graph: REPO_GRAPH });
    assert.ok(gatePlan.validators.includes('lint:wiki'), `${gateFile} must trigger lint:wiki`);
    assert.ok(gatePlan.directTests.includes('tests/test-affected.test.ts'), `${gateFile} must run test-affected.test.ts`);
    assert.ok(gatePlan.directTests.includes('tests/test-affected-gate.test.ts'), `${gateFile} must run test-affected-gate.test.ts`);
  }

  const ratchetPlan = analyzeAffected(REPO_ROOT, ['tools/lint-code-ratchet.json'], { mode: 'commit', graph: REPO_GRAPH });
  assert.ok(ratchetPlan.validators.includes('lint:code'), 'ratchet change must trigger lint:code');
  assert.ok(ratchetPlan.validators.includes('lint:wiki'), 'ratchet change must trigger lint:wiki');
  assert.ok(ratchetPlan.directTests.includes('tests/test-affected.test.ts'), 'ratchet change must run test-affected.test.ts');
  assert.ok(ratchetPlan.directTests.includes('tests/test-affected-gate.test.ts'), 'ratchet change must run test-affected-gate.test.ts');
  assert.ok(ratchetPlan.directTests.includes('tests/lint-code-test-rules.test.ts'), 'ratchet change must run lint-code-test-rules.test.ts');
  assert.ok(ratchetPlan.directTests.includes('tests/code-lint.test.ts'), 'ratchet change must run code-lint.test.ts');

  for (const scriptFile of ['tests/standalone.mjs', 'tools/diagnostic-collector.mjs', 'tests/helpers/nested-probe.js']) {
    const scriptPlan = analyzeAffected(REPO_ROOT, [scriptFile], { mode: 'commit', graph: REPO_GRAPH });
    assert.ok(scriptPlan.validators.includes('lint:code'), `${scriptFile} must trigger lint:code`);
    assert.ok(scriptPlan.lintFiles.includes(scriptFile), `${scriptFile} must be passed to incremental lint`);
  }

  for (const dependency of [
    'tools/complete-text-wiring.ts',
    'src/domain/story-graph.ts',
    'src/application/content-validation.ts',
    'src/domain/story-condition.ts',
    'src/domain/text-markup.ts',
  ]) {
    const dependencyPlan = analyzeAffected(REPO_ROOT, [dependency], { mode: 'commit', graph: REPO_GRAPH });
    assert.ok(dependencyPlan.validators.includes('story:generators-check'), `${dependency} must trigger story:generators-check`);
  }
  for (const dependency of [
    'src/domain/story-graph.ts',
    'src/application/content-validation.ts',
    'src/domain/navigation-world.ts',
    'src/application/battle-validation.ts',
  ]) {
    const dependencyPlan = analyzeAffected(REPO_ROOT, [dependency], { mode: 'commit', graph: REPO_GRAPH });
    assert.ok(dependencyPlan.validators.includes('audit:stage-maps'), `${dependency} must trigger audit:stage-maps`);
  }

  const generatorPlan = analyzeAffected(REPO_ROOT, ['tools/derive-quest-places.ts'], { mode: 'commit', graph: REPO_GRAPH });
  assert.ok(generatorPlan.validators.includes('story:generators-check'));
  assert.ok(!generatorPlan.validators.includes('audit:stage-maps'));
  const stagePlan = analyzeAffected(REPO_ROOT, ['src/application/story-performance-validation.ts'], { mode: 'commit', graph: REPO_GRAPH });
  assert.ok(stagePlan.validators.includes('audit:stage-maps'));
  assert.ok(!stagePlan.validators.includes('story:generators-check'));
  const battlePlan = analyzeAffected(REPO_ROOT, ['public/content/battle.json'], { mode: 'commit', graph: REPO_GRAPH });
  assert.ok(battlePlan.validators.includes('story:generators-check'));
  assert.ok(!battlePlan.validators.includes('audit:stage-maps'));
});

test('模拟真实游玩测试默认从受影响测试中剔除，只有显式允许才加入', () => {
  const changed = ['tests/support/campaign-planner.ts'];
  const defaultPlan = analyzeAffected(REPO_ROOT, changed, { mode: 'full', graph: REPO_GRAPH });
  for (const marked of [
    'tests/campaign-playthrough.test.ts',
    'tests/story-full-playthrough.test.ts',
    'tests/playthrough-oracle.test.ts',
    'tests/story-oracle-calibration.test.ts',
    'tests/story-ui-dom-playthrough.test.ts',
    'tests/playthrough-save-persistence.test.ts',
  ]) {
    assert.ok(!defaultPlan.testsToRun.includes(marked), `${marked} 不应默认进入 affected 测试`);
    assert.ok(!defaultPlan.deferredTests.includes(marked), `${marked} 不应默认进入延后测试`);
  }
  const explicitPlan = analyzeAffected(REPO_ROOT, changed, {
    mode: 'full',
    graph: REPO_GRAPH,
    allowPlaythroughSimulation: true,
  });
  assert.ok(explicitPlan.testsToRun.includes('tests/campaign-playthrough.test.ts'));
  assert.ok(explicitPlan.testsToRun.includes('tests/story-full-playthrough.test.ts'));
});
