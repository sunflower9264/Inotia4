import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  CONTENT_DIRECTORY_SCANNERS,
  extractDirectContentBuckets,
  type ScannedImport,
} from './content-read-scan.ts';
import { isPlaythroughSimulationTest } from './playthrough-simulation.ts';

export { CONTENT_DIRECTORY_SCANNERS, extractDirectContentBuckets };

export type AffectedMode = 'commit' | 'full';

export type ValidatorId =
  | 'lint:code'
  | 'lint:wiki'
  | 'story:audit'
  | 'typecheck'
  | 'typecheck:tools'
  | 'validate:content'
  | 'audit:assets'
  | 'audit:stage-maps'
  | 'story:generators-check';

export interface AffectedPlan {
  mode: AffectedMode;
  changedFiles: string[];
  lintFiles: string[];
  validators: ValidatorId[];
  directTests: string[];
  transitiveTests: string[];
  testsToRun: string[];
  deferredTests: string[];
  reasons: Record<string, string[]>;
}

export interface AnalyzeOptions {
  mode?: AffectedMode;
  skipStatic?: boolean;
  graph?: RepoGraph;
  /** 只有用户明确要求时才把 @playthrough-sim 标记的模拟游玩测试加入受影响集合。 */
  allowPlaythroughSimulation?: boolean;
}

export const IGNORED_CONTENT_FILES = new Set<string>(['changelog.json']);

export const CONTENT_HELPER_FILES = new Set<string>([
  'tests/support/combat-test-harness.ts',
  'tests/support/quest-content.ts',
  'tests/helpers/story-playthrough.ts',
  'tests/support/menu-dom.ts',
  'tests/support/playthrough-oracle-harness.ts',
]);

export const HARNESS_SYMBOL_BUCKETS: Readonly<Record<string, readonly string[]>> = {
  loadBattleCatalog: ['battle'],
  loadItemCatalog: ['items'],
  loadWardrobeCatalog: ['wardrobe'],
  loadCharacterStatsCatalog: ['character-stats'],
  loadCampaignCatalog: ['campaign'],
  loadCompanionCatalog: ['companions'],
  loadDropCatalog: ['drops'],
};

const OFFICIAL_CONTENT_BUCKETS = [
  'campaign',
  'world',
  'maps',
  'items',
  'character-stats',
  'battle',
  'story-classes',
  'companions',
  'drops',
  'springs',
  'shops',
] as const;

const PLAYTHROUGH_CONTENT_BUCKETS = [
  'campaign',
  'world',
  'maps',
  'items',
  'character-stats',
  'battle',
  'story-classes',
  'companions',
  'drops',
  'springs',
] as const;

/** 仅在传递依赖放大时于 commit 阶段延后到 pre-push/deploy 的重型测试（直接命中仍立刻执行）。 */
export const HEAVY_DEFERRED_ON_TRANSITIVE = new Set<string>([
  'tests/character-atlas.test.ts',
  'tests/story-director-core.test.ts',
  'tests/friendly-summon-world.test.ts',
  'tests/story-menu-interactions.test.ts',
  'tests/navigation-placement.test.ts',
  'tests/warrior-viewer.test.ts',
]);

export const STORY_GENERATOR_CHECKS: readonly { label: string; args: readonly string[] }[] = [
  { label: 'story:generators-check (integrate-sequel)', args: ['tools/integrate-sequel.ts', '--check'] },
  { label: 'story:generators-check (apply-quest-dialogues)', args: ['tools/apply-quest-dialogues.ts', '--check'] },
  { label: 'story:generators-check (generate-story-changes-baseline)', args: ['tools/generate-story-changes-baseline.ts', '--check'] },
  { label: 'story:generators-check (derive-quest-places)', args: ['tools/derive-quest-places.ts', '--check'] },
];

const STORY_GENERATOR_SOURCE_FILES = new Set<string>([
  'tools/integrate-sequel.ts',
  'tools/apply-quest-dialogues.ts',
  'tools/generate-story-changes-baseline.ts',
  'tools/derive-quest-places.ts',
]);

const STAGE_MAP_ENTRY_FILES = new Set<string>(['tools/audit-stage-maps.ts']);

const STAGE_MAP_SOURCE_FILES = new Set<string>([
  'public/content/campaign.json',
  'public/content/world.json',
  'src/application/story-performance-validation.ts',
  'tools/audit-stage-maps.ts',
]);

const GATE_CONFIG_TEST_FILES = [
  'tests/test-affected.test.ts',
  'tests/test-affected-gate.test.ts',
];

/** 显式维护通过 world.maps[].file 动态读取真实地图 JSON 的测试/工具依赖表（按文件路径）。 */
export const MAP_CROSS_FILE_READERS: readonly string[] = [
  'tests/asset-keep.test.ts',
  'tests/chest-interaction.test.ts',
  'tests/chest-reachability.test.ts',
  'tests/chests.test.ts',
  'tests/combat-visual-coverage.test.ts',
  'tests/content.test.ts',
  'tests/entry-plan.test.ts',
  'tests/map-layers.test.ts',
  'tests/map-placement.test.ts',
  'tests/map-prop-baseline.test.ts',
  'tests/movement.test.ts',
  'tests/navigation-placement.test.ts',
  'tests/prop-atlas.test.ts',
  'tests/quest-item-spawn-content.test.ts',
  'tests/story-cast-audit.test.ts',
  'tests/story-map-objects.test.ts',
  'tests/story-performance.test.ts',
  'tests/story-stage-isolation.test.ts',
  'tests/weather.test.ts',
  'tests/world-interaction.test.ts',
  'tools/asset-keep.ts',
  'tools/audit-story-actors.ts',
  'tools/audit-stage-maps.ts',
  'tools/audit-stage-context.ts',
  'tools/derive-quest-places.ts',
  'tools/generate-story-changes-baseline.ts',
  'tools/integrate-sequel.ts',
  'tools/validate-content.ts',
];

const CAMPAIGN_DIRECT_PREFIXES = [
  'story-',
  'quest-',
  'main-',
  'boss-',
  'movement',
  'inventory',
  'declarative-',
  'placement-',
  'interaction',
  'world-interaction',
  'chest-',
  'navigation-',
  'event-',
  'chapter-',
];

function toPosix(filePath: string): string {
  return filePath.split(path.sep).join('/');
}

function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1 ');
}

function collectCodeFiles(root: string, dirRel: string): string[] {
  const start = path.join(root, dirRel);
  if (!fs.existsSync(start)) return [];
  const results: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist') continue;
        walk(full);
      } else if (
        (entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) ||
        entry.name.endsWith('.mjs') ||
        entry.name.endsWith('.js')
      ) {
        results.push(toPosix(path.relative(root, full)));
      }
    }
  };
  walk(start);
  return results.sort();
}

interface ParsedImport {
  specifier: string;
  runtime: boolean;
  runtimeNames: string[];
  localNames?: Record<string, string>;
  namespaces?: string[];
}

interface NamedSpecifier {
  imported: string;
  local: string;
}

function parseNamedRuntimeSpecifiers(clause: string): NamedSpecifier[] {
  const braceMatch = /\{([^}]*)\}/.exec(clause);
  if (!braceMatch) return [];
  const names: NamedSpecifier[] = [];
  for (const part of braceMatch[1]!.split(',')) {
    const trimmed = part.trim();
    if (!trimmed || /^type\s+/.test(trimmed)) continue;
    const [rawImported, rawLocal] = trimmed.split(/\s+as\s+/);
    const imported = rawImported!.trim();
    const local = (rawLocal ?? rawImported).trim();
    if (imported && local) names.push({ imported, local });
  }
  return names;
}

function parseRuntimeImports(source: string): ParsedImport[] {
  const clean = stripComments(source);
  const imports: ParsedImport[] = [];

  const staticRe = /\b(import|export)\s+(type\b)?([\s\S]*?)\s+from\s+['"]([^'"]+)['"]/g;
  let match: RegExpExecArray | null;
  while ((match = staticRe.exec(clean)) !== null) {
    const keyword = match[1]!;
    const isTypeKeyword = Boolean(match[2]);
    const clause = match[3]!.trim();
    const specifier = match[4]!;
    if (isTypeKeyword) {
      imports.push({ specifier, runtime: false, runtimeNames: [] });
      continue;
    }
    const isImport = keyword === 'import';
    if (clause.startsWith('*')) {
      const namespace = /^\*\s+as\s+([A-Za-z_$][\w$]*)/.exec(clause)?.[1];
      imports.push({
        specifier,
        runtime: true,
        runtimeNames: ['*'],
        ...(isImport && namespace ? { namespaces: [namespace], localNames: {} } : {}),
      });
      continue;
    }
    if (clause.startsWith('{') && clause.endsWith('}')) {
      const entries = parseNamedRuntimeSpecifiers(clause);
      const localNames: Record<string, string> = {};
      if (isImport) {
        for (const entry of entries) localNames[entry.local] = entry.imported;
      }
      imports.push({
        specifier,
        runtime: entries.length > 0,
        runtimeNames: entries.map(entry => entry.imported),
        ...(isImport ? { localNames } : {}),
      });
      continue;
    }
    const named = parseNamedRuntimeSpecifiers(clause);
    const defaultPart = clause.split('{')[0]!.replace(/,$/, '').trim();
    const hasDefault = Boolean(defaultPart) && !/^type\b/.test(defaultPart);
    const runtimeNames = hasDefault ? ['default', ...named.map(entry => entry.imported)] : named.map(entry => entry.imported);
    const localNames: Record<string, string> = {};
    if (isImport) {
      if (hasDefault) localNames[defaultPart] = 'default';
      for (const entry of named) localNames[entry.local] = entry.imported;
    }
    imports.push({
      specifier,
      runtime: true,
      runtimeNames,
      ...(isImport ? { localNames } : {}),
    });
  }

  const sideEffectRe = /\bimport\s+['"]([^'"]+)['"]/g;
  while ((match = sideEffectRe.exec(clean)) !== null) {
    imports.push({ specifier: match[1]!, runtime: true, runtimeNames: [] });
  }

  const dynamicRe = /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
  while ((match = dynamicRe.exec(clean)) !== null) {
    imports.push({ specifier: match[1]!, runtime: true, runtimeNames: ['*'] });
  }

  return imports;
}

function resolveImportPath(fromRel: string, specifier: string, knownFiles: ReadonlySet<string>): string | null {
  if (!specifier.startsWith('.')) return null;
  const baseDir = path.posix.dirname(fromRel);
  const candidate = path.posix.normalize(path.posix.join(baseDir, specifier));
  if (knownFiles.has(candidate)) return candidate;
  for (const ext of ['.ts', '.js', '.mjs', '/index.ts', '/index.js']) {
    if (knownFiles.has(candidate + ext)) return candidate + ext;
  }
  return null;
}

function addMapSet(map: Map<string, Set<string>>, key: string, value: string): void {
  let set = map.get(key);
  if (!set) {
    set = new Set<string>();
    map.set(key, set);
  }
  set.add(value);
}

export interface RepoGraph {
  allTests: string[];
  reverseImports: Map<string, Set<string>>;
  directContentReaders: Map<string, Set<string>>;
  indirectContentReaders: Map<string, Set<string>>;
  fixtureAndToolReaders: Map<string, Set<string>>;
}


function isCampaignDirectTest(testRel: string): boolean {
  const base = path.posix.basename(testRel);
  return CAMPAIGN_DIRECT_PREFIXES.some(prefix => base.startsWith(prefix));
}

function recordBarrelUsage(
  fileRel: string,
  target: string,
  runtimeNames: readonly string[],
  directContentReaders: Map<string, Set<string>>,
  indirectContentReaders: Map<string, Set<string>>,
): void {
  if (target === 'tests/support/combat-test-harness.ts') {
    for (const name of runtimeNames) {
      if (name === '*') {
        for (const list of Object.values(HARNESS_SYMBOL_BUCKETS)) {
          for (const bucket of list) addMapSet(directContentReaders, bucket, fileRel);
        }
      } else {
        const list = HARNESS_SYMBOL_BUCKETS[name];
        if (list) {
          for (const bucket of list) addMapSet(directContentReaders, bucket, fileRel);
        }
      }
    }
    return;
  }

  if (target === 'tests/support/quest-content.ts') {
    const loadsContent = runtimeNames.includes('*') || runtimeNames.includes('loadOfficialQuestContent');
    if (!loadsContent) return;
    for (const bucket of OFFICIAL_CONTENT_BUCKETS) {
      if (bucket === 'campaign' && !isCampaignDirectTest(fileRel)) {
        addMapSet(indirectContentReaders, bucket, fileRel);
      } else {
        addMapSet(directContentReaders, bucket, fileRel);
      }
    }
    return;
  }

  if (target === 'tests/support/playthrough-oracle-harness.ts') {
    for (const bucket of ['wardrobe', 'audio']) addMapSet(directContentReaders, bucket, fileRel);
    return;
  }

  if (target === 'tests/helpers/story-playthrough.ts') {
    for (const bucket of PLAYTHROUGH_CONTENT_BUCKETS) {
      if (bucket === 'campaign' && !isCampaignDirectTest(fileRel)) {
        addMapSet(indirectContentReaders, bucket, fileRel);
      } else {
        addMapSet(directContentReaders, bucket, fileRel);
      }
    }
  }
}

export function buildRepoGraph(root: string): RepoGraph {
  const srcFiles = collectCodeFiles(root, 'src');
  const toolFiles = collectCodeFiles(root, 'tools');
  const testFiles = collectCodeFiles(root, 'tests');
  const allCodeFiles = [...srcFiles, ...toolFiles, ...testFiles];
  const knownFiles = new Set<string>(allCodeFiles);
  const allTests = testFiles.filter(f => path.posix.dirname(f) === 'tests' && f.endsWith('.test.ts'));

  const knownBuckets = new Set<string>(['maps']);
  const contentDir = path.join(root, 'public', 'content');
  if (fs.existsSync(contentDir)) {
    for (const entry of fs.readdirSync(contentDir, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith('.json') && !IGNORED_CONTENT_FILES.has(entry.name)) {
        knownBuckets.add(entry.name.slice(0, -'.json'.length));
      }
    }
  }

  const reverseImports = new Map<string, Set<string>>();
  const directContentReaders = new Map<string, Set<string>>();
  const indirectContentReaders = new Map<string, Set<string>>();
  const fixtureAndToolReaders = new Map<string, Set<string>>();

  for (const fileRel of allCodeFiles) {
    const content = fs.readFileSync(path.join(root, fileRel), 'utf8');
    const isContentHelper = CONTENT_HELPER_FILES.has(fileRel);

    const parsedImports = parseRuntimeImports(content);
    const resolvedImports: ScannedImport[] = [];
    for (const imp of parsedImports) {
      if (!imp.runtime) continue;
      const target = resolveImportPath(fileRel, imp.specifier, knownFiles);
      if (!target) continue;
      addMapSet(reverseImports, target, fileRel);
      resolvedImports.push({
        target,
        runtimeNames: imp.runtimeNames,
        ...(imp.localNames ? { localNames: imp.localNames } : {}),
        ...(imp.namespaces ? { namespaces: imp.namespaces } : {}),
      });
      recordBarrelUsage(fileRel, target, imp.runtimeNames, directContentReaders, indirectContentReaders);
    }

    if (!isContentHelper && (fileRel.startsWith('tests/') || fileRel.startsWith('tools/'))) {
      for (const bucket of extractDirectContentBuckets(content, knownBuckets, fileRel, { fileRel, imports: resolvedImports })) {
        addMapSet(directContentReaders, bucket, fileRel);
      }
    }

    if (fileRel.startsWith('tests/')) {
      const fixtureRe = /fixtures\/([a-zA-Z0-9._-]+)/g;
      let match: RegExpExecArray | null;
      while ((match = fixtureRe.exec(content)) !== null) {
        addMapSet(fixtureAndToolReaders, `tests/fixtures/${match[1]!}`, fileRel);
      }
      const toolRefRe = /(?:\.\.\/)?tools\/([a-zA-Z0-9._/-]+\.(?:ts|mjs|js))/g;
      while ((match = toolRefRe.exec(content)) !== null) {
        addMapSet(fixtureAndToolReaders, `tools/${match[1]!}`, fileRel);
      }
      if (/config\/endpoints\.json/.test(content)) {
        addMapSet(fixtureAndToolReaders, 'config/endpoints.json', fileRel);
      }
    }
  }

  return { allTests, reverseImports, directContentReaders, indirectContentReaders, fixtureAndToolReaders };
}

function collectTestImporters(
  seeds: readonly string[],
  reverseImports: ReadonlyMap<string, Set<string>>,
  allTestsSet: ReadonlySet<string>,
): { direct: Set<string>; transitive: Set<string> } {
  const direct = new Set<string>();
  const transitive = new Set<string>();
  const visited = new Set<string>();
  const queue: { file: string; depth: number }[] = [];

  for (const seed of seeds) {
    if (visited.has(seed)) continue;
    visited.add(seed);
    if (allTestsSet.has(seed)) {
      direct.add(seed);
    }
    queue.push({ file: seed, depth: 0 });
  }

  while (queue.length > 0) {
    const current = queue.shift()!;
    const parents = reverseImports.get(current.file);
    if (!parents) continue;
    for (const parent of parents) {
      if (visited.has(parent)) continue;
      visited.add(parent);
      const nextDepth = current.depth + 1;
      if (allTestsSet.has(parent)) {
        if (nextDepth <= 1) direct.add(parent);
        else transitive.add(parent);
      }
      queue.push({ file: parent, depth: nextDepth });
    }
  }

  return { direct, transitive };
}

/** 从被改文件沿反向导入图向上，判断它是否被任一校验入口直接或传递依赖。 */
function dependsOnEntry(
  changed: string,
  entries: ReadonlySet<string>,
  reverseImports: ReadonlyMap<string, Set<string>>,
): boolean {
  if (entries.has(changed)) return true;
  if (!changed.startsWith('src/') && !changed.startsWith('tools/')) return false;
  const visited = new Set<string>([changed]);
  const queue = [changed];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const parent of reverseImports.get(current) ?? []) {
      if (visited.has(parent)) continue;
      if (entries.has(parent)) return true;
      if (!parent.startsWith('src/') && !parent.startsWith('tools/')) continue;
      visited.add(parent);
      queue.push(parent);
    }
  }
  return false;
}

function contentBucketForFile(rel: string): string | null {
  if (!rel.startsWith('public/content/')) return null;
  const sub = rel.slice('public/content/'.length);
  if (sub.startsWith('maps/')) return 'maps';
  if (sub.endsWith('.json') && !sub.includes('/')) {
    if (IGNORED_CONTENT_FILES.has(sub)) return null;
    return sub.slice(0, -'.json'.length);
  }
  return null;
}

/** 夹具文件及其各级目录都可能被测试/支持代码以目录形式引用（如 fixtures/story-saves）。 */
function fixtureLookupKeys(rel: string): string[] {
  if (!rel.startsWith('tests/fixtures/')) return [rel];
  const keys = [rel];
  let dir = path.posix.dirname(rel);
  while (dir.startsWith('tests/fixtures/') && dir !== 'tests/fixtures') {
    keys.push(dir);
    dir = path.posix.dirname(dir);
  }
  return keys;
}

export function analyzeAffected(
  root: string,
  rawChangedFiles: readonly string[],
  options: AnalyzeOptions = {},
): AffectedPlan {
  const mode: AffectedMode = options.mode ?? 'commit';
  const skipStatic = options.skipStatic ?? false;
  const changedFiles = [...new Set(rawChangedFiles.map(f => toPosix(f).replace(/^\.\//, '')).filter(Boolean))].sort();
  const graph = options.graph ?? buildRepoGraph(root);
  const allTestsSet = new Set<string>(graph.allTests);

  const validators = new Set<ValidatorId>();
  const lintFiles = new Set<string>();
  const directTests = new Set<string>();
  const transitiveTests = new Set<string>();
  const deferredTests = new Set<string>();
  const reasons = new Map<string, Set<string>>();

  const recordReason = (testFile: string, reason: string): void => {
    addMapSet(reasons, testFile, reason);
  };

  for (const changed of changedFiles) {
    const isTypeScript = changed.endsWith('.ts') && !changed.endsWith('.d.ts');
    const isLintableScript = isTypeScript || changed.endsWith('.mjs') || changed.endsWith('.js');
    if (isLintableScript) {
      if (changed.startsWith('src/') || changed.startsWith('tests/')) {
        if (isTypeScript) validators.add('typecheck');
        validators.add('lint:code');
        lintFiles.add(changed);
      }
      if (changed.startsWith('tools/')) {
        if (isTypeScript) validators.add('typecheck:tools');
        validators.add('lint:code');
        lintFiles.add(changed);
      }
    }

    if (changed.startsWith('src/') && allTestsSet.has('tests/domain-dag-and-session-collaborators.test.ts')) {
      directTests.add('tests/domain-dag-and-session-collaborators.test.ts');
      recordReason('tests/domain-dag-and-session-collaborators.test.ts', `src-layer:${changed}`);
    }

    if (changed.startsWith('docs/') || changed === 'AGENTS.md' || changed.endsWith('/AGENTS.md')) {
      validators.add('lint:wiki');
    }

    if (changed.startsWith('public/assets/') || changed.startsWith('asset-source/')) {
      validators.add('audit:assets');
    }

    if (changed.startsWith('public/content/')) {
      validators.add('validate:content');
      validators.add('story:generators-check');
      if (changed === 'public/content/campaign.json') {
        validators.add('story:audit');
      }
    }

    if (
      STAGE_MAP_SOURCE_FILES.has(changed)
      || changed.startsWith('public/content/maps/')
      || dependsOnEntry(changed, STAGE_MAP_ENTRY_FILES, graph.reverseImports)
    ) {
      validators.add('audit:stage-maps');
    }

    if (
      changed.startsWith('tools/sequel-integration/')
      || changed.startsWith('tools/quest-dialogue-packs/')
      || STORY_GENERATOR_SOURCE_FILES.has(changed)
      || dependsOnEntry(changed, STORY_GENERATOR_SOURCE_FILES, graph.reverseImports)
    ) {
      validators.add('story:generators-check');
    }

    if (changed === 'package.json' || changed.startsWith('.githooks/') || changed === 'tools/lint-code-ratchet.json') {
      validators.add('lint:wiki');
      if (changed === 'tools/lint-code-ratchet.json') {
        validators.add('lint:code');
        for (const ratchetTest of ['tests/lint-code-test-rules.test.ts', 'tests/code-lint.test.ts']) {
          if (!allTestsSet.has(ratchetTest)) continue;
          directTests.add(ratchetTest);
          recordReason(ratchetTest, `ratchet-config:${changed}`);
        }
      }
      for (const gateTest of GATE_CONFIG_TEST_FILES) {
        if (!allTestsSet.has(gateTest)) continue;
        directTests.add(gateTest);
        recordReason(gateTest, `gate-config:${changed}`);
      }
    }

    if (changed === 'src/application/content-validation.ts' || changed === 'src/application/world-campaign-validation.ts' || changed === 'src/application/story-ownership-validation.ts' || changed === 'tools/validate-content.ts') {
      validators.add('validate:content');
    }

    // 1. 直接或传递导入依赖图（src / tools / tests）
    if (changed.startsWith('src/') || changed.startsWith('tools/') || changed.startsWith('tests/')) {
      const seeds = [changed];
      for (const key of fixtureLookupKeys(changed)) {
        const refReaders = graph.fixtureAndToolReaders.get(key);
        if (refReaders) seeds.push(...refReaders);
      }
      const { direct, transitive } = collectTestImporters(seeds, graph.reverseImports, allTestsSet);
      for (const testFile of direct) {
        directTests.add(testFile);
        recordReason(testFile, `direct:${changed}`);
      }
      for (const testFile of transitive) {
        if (!directTests.has(testFile)) transitiveTests.add(testFile);
        recordReason(testFile, `import:${changed}`);
      }
    }

    // 2. 非代码配置文件（config/endpoints.json 等）
    if (changed === 'config/endpoints.json') {
      const refReaders = graph.fixtureAndToolReaders.get(changed);
      if (refReaders) {
        const { direct, transitive } = collectTestImporters([...refReaders], graph.reverseImports, allTestsSet);
        for (const testFile of [...direct, ...transitive]) {
          directTests.add(testFile);
          recordReason(testFile, `config:${changed}`);
        }
      }
    }

    // 3. 内容文件（public/content/**）
    const bucket = contentBucketForFile(changed);
    if (bucket) {
      const directSeeds = [...(graph.directContentReaders.get(bucket) ?? [])];
      const directHit = collectTestImporters(directSeeds, graph.reverseImports, allTestsSet);
      for (const testFile of [...directHit.direct, ...directHit.transitive]) {
        directTests.add(testFile);
        recordReason(testFile, `content:${bucket}`);
      }

      const indirectSeeds = [...(graph.indirectContentReaders.get(bucket) ?? [])];
      const indirectHit = collectTestImporters(indirectSeeds, graph.reverseImports, allTestsSet);
      for (const testFile of [...indirectHit.direct, ...indirectHit.transitive]) {
        if (directTests.has(testFile)) continue;
        if (mode === 'commit') {
          deferredTests.add(testFile);
          recordReason(testFile, `deferred-indirect-content:${bucket}`);
        } else {
          transitiveTests.add(testFile);
          recordReason(testFile, `indirect-content:${bucket}`);
        }
      }
    }
  }

  // 在 commit 模式下，仅对纯传递命中的极端重型测试延后到 pre-push/deploy；直接命中仍运行。
  for (const testFile of [...transitiveTests]) {
    if (directTests.has(testFile)) {
      transitiveTests.delete(testFile);
      continue;
    }
    if (mode === 'commit' && HEAVY_DEFERRED_ON_TRANSITIVE.has(testFile)) {
      transitiveTests.delete(testFile);
      deferredTests.add(testFile);
      recordReason(testFile, 'deferred-heavy-transitive');
    }
  }

  for (const testFile of directTests) deferredTests.delete(testFile);

  if (!options.allowPlaythroughSimulation) {
    for (const set of [directTests, transitiveTests, deferredTests]) {
      for (const testFile of [...set]) {
        if (!isPlaythroughSimulationTest(root, testFile)) continue;
        set.delete(testFile);
        reasons.delete(testFile);
      }
    }
  }

  const validatorOrder: ValidatorId[] = [
    'lint:code',
    'lint:wiki',
    'story:audit',
    'audit:stage-maps',
    'story:generators-check',
    'typecheck',
    'typecheck:tools',
    'validate:content',
    'audit:assets',
  ];
  const orderedValidators = skipStatic ? [] : validatorOrder.filter(v => validators.has(v));

  const sortedDirect = [...directTests].sort();
  const sortedTransitive = [...transitiveTests].sort();
  const sortedDeferred = [...deferredTests].sort();
  const testsToRun = [...sortedDirect, ...sortedTransitive];

  const reasonsObj: Record<string, string[]> = {};
  for (const [key, set] of [...reasons.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    reasonsObj[key] = [...set].sort();
  }

  return {
    mode,
    changedFiles,
    lintFiles: [...lintFiles].sort(),
    validators: orderedValidators,
    directTests: sortedDirect,
    transitiveTests: sortedTransitive,
    testsToRun,
    deferredTests: sortedDeferred,
    reasons: reasonsObj,
  };
}

function runGit(root: string, args: string[]): string {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`git ${args.join(' ')} 失败：${result.stderr.trim() || `exit ${result.status}`}`);
  }
  return result.stdout;
}

function splitLines(text: string): string[] {
  return text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
}

export function detectChangedFiles(
  root: string,
  selector: { staged?: boolean; base?: string; head?: string; commit?: string; includeWorking?: boolean },
): string[] {
  const files = new Set<string>();
  if (selector.commit) {
    for (const line of splitLines(runGit(root, ['diff-tree', '--no-commit-id', '--name-only', '-r', '-m', '--first-parent', '--root', selector.commit]))) {
      files.add(line);
    }
    return [...files].sort();
  }
  if (selector.staged) {
    for (const line of splitLines(runGit(root, ['diff', '--cached', '--name-only', '--diff-filter=ACMRD']))) {
      files.add(line);
    }
    return [...files].sort();
  }
  if (selector.base) {
    const head = selector.head ?? 'HEAD';
    let baseOutput: string;
    try {
      baseOutput = runGit(root, ['diff', '--name-only', '--diff-filter=ACMRD', `${selector.base}...${head}`]);
    } catch (error) {
      const type = spawnSync('git', ['cat-file', '-t', selector.base], { cwd: root, encoding: 'utf8' });
      if (type.status === 0 && type.stdout.trim() === 'tree') {
        baseOutput = runGit(root, ['diff', '--name-only', '--diff-filter=ACMRD', selector.base, head]);
      } else {
        throw error;
      }
    }
    for (const line of splitLines(baseOutput)) {
      files.add(line);
    }
    if (selector.includeWorking) {
      for (const line of splitLines(runGit(root, ['diff', '--name-only', '--diff-filter=ACMRD', 'HEAD']))) files.add(line);
      for (const line of splitLines(runGit(root, ['ls-files', '--others', '--exclude-standard']))) files.add(line);
    }
    return [...files].sort();
  }
  for (const line of splitLines(runGit(root, ['diff', '--name-only', '--diff-filter=ACMRD', 'HEAD']))) files.add(line);
  for (const line of splitLines(runGit(root, ['ls-files', '--others', '--exclude-standard']))) files.add(line);
  return [...files].sort();
}

function runStep(root: string, label: string, command: string, args: string[]): number {
  console.log(`\n[test-affected] ${label}`);
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit' });
  if (result.error) {
    console.error(`[test-affected] 启动失败：${result.error.message}`);
    return 1;
  }
  if (result.signal) {
    console.error(`[test-affected] 被信号 ${result.signal} 中断`);
    return 1;
  }
  return result.status ?? 1;
}

export type PlanStepRunner = (root: string, label: string, command: string, args: string[]) => number;

export function executePlan(root: string, plan: AffectedPlan, run: PlanStepRunner = runStep): number {
  const tscBin = path.join(root, 'node_modules', 'typescript', 'bin', 'tsc');

  for (const validator of plan.validators) {
    let status = 0;
    switch (validator) {
      case 'lint:code':
        status = plan.lintFiles.length > 0
          ? run(
            root,
            `lint:code (${plan.lintFiles.length} 个变更代码文件)`,
            process.execPath,
            ['tools/lint-code.ts', '--files', ...plan.lintFiles],
          )
          : run(root, 'lint:code (全量)', process.execPath, ['tools/lint-code.ts']);
        break;
      case 'lint:wiki':
        status = run(root, 'lint:wiki', process.execPath, ['tools/lint-wiki.ts']);
        break;
      case 'story:audit':
        status = run(root, 'story:audit', process.execPath, ['tools/story-map.ts', '--audit']);
        break;
      case 'audit:stage-maps':
        status = run(root, 'audit:stage-maps', process.execPath, ['tools/audit-stage-maps.ts']);
        break;
      case 'story:generators-check':
        for (const generator of STORY_GENERATOR_CHECKS) {
          status = run(root, generator.label, process.execPath, [...generator.args]);
          if (status !== 0) return status;
        }
        break;
      case 'typecheck':
        status = run(root, 'typecheck', process.execPath, [tscBin, '--noEmit']);
        break;
      case 'typecheck:tools':
        status = run(root, 'typecheck:tools', process.execPath, [tscBin, '-p', 'tsconfig.tools.json', '--noEmit']);
        break;
      case 'validate:content':
        status = run(root, 'validate:content', process.execPath, ['tools/validate-content.ts']);
        break;
      case 'audit:assets':
        status = run(root, 'audit:assets', process.execPath, ['tools/prune-assets.ts', '--check']);
        break;
    }
    if (status !== 0) return status;
  }

  if (plan.testsToRun.length === 0) {
    console.log('[test-affected] 无受影响的测试文件需要运行。');
    return 0;
  }

  const concurrency = Math.max(1, Math.min(os.availableParallelism(), 6));
  return run(
    root,
    `运行 ${plan.testsToRun.length} 个受影响测试文件（直接 ${plan.directTests.length} + 传递 ${plan.transitiveTests.length}，并发 ${concurrency}）`,
    process.execPath,
    ['--test', `--test-concurrency=${concurrency}`, ...plan.testsToRun],
  );
}

interface CliArgs {
  staged: boolean;
  base?: string;
  head?: string;
  commit?: string;
  includeWorking: boolean;
  mode?: AffectedMode;
  dryRun: boolean;
  json: boolean;
  skipStatic: boolean;
  allowPlaythroughSimulation: boolean;
  explicitFiles: string[];
}

function parseCliArgs(argv: readonly string[]): CliArgs {
  const args: CliArgs = {
    staged: false,
    includeWorking: false,
    dryRun: false,
    json: false,
    skipStatic: false,
    allowPlaythroughSimulation: false,
    explicitFiles: [],
  };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]!;
    if (token === '--staged') args.staged = true;
    else if (token === '--include-working') args.includeWorking = true;
    else if (token === '--dry-run') args.dryRun = true;
    else if (token === '--json') args.json = true;
    else if (token === '--skip-static') args.skipStatic = true;
    else if (token === '--allow-playthrough-sim') args.allowPlaythroughSimulation = true;
    else if (token === '--base') args.base = argv[++i];
    else if (token.startsWith('--base=')) args.base = token.slice('--base='.length);
    else if (token === '--head') args.head = argv[++i];
    else if (token.startsWith('--head=')) args.head = token.slice('--head='.length);
    else if (token === '--commit') args.commit = argv[++i];
    else if (token.startsWith('--commit=')) args.commit = token.slice('--commit='.length);
    else if (token === '--mode') {
      const value = argv[++i];
      if (value === 'commit' || value === 'full') args.mode = value;
      else throw new Error(`无效 --mode：${value ?? ''}`);
    } else if (token.startsWith('--mode=')) {
      const value = token.slice('--mode='.length);
      if (value === 'commit' || value === 'full') args.mode = value;
      else throw new Error(`无效 --mode：${value}`);
    } else if (token === '--files') {
      args.explicitFiles.push(...argv.slice(i + 1));
      break;
    } else {
      throw new Error(`未知参数：${token}`);
    }
  }
  return args;
}

function main(): number {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const cli = parseCliArgs(process.argv.slice(2));
  const mode: AffectedMode = cli.mode ?? (cli.base ? 'full' : 'commit');

  const changedFiles = cli.explicitFiles.length > 0
    ? cli.explicitFiles
    : detectChangedFiles(root, {
        staged: cli.staged,
        base: cli.base,
        head: cli.head,
        commit: cli.commit,
        includeWorking: cli.includeWorking,
      });

  if (changedFiles.length === 0) {
    if (cli.json) {
      console.log(JSON.stringify({ mode, changedFiles: [], validators: [], testsToRun: [], deferredTests: [] }, null, 2));
    } else {
      console.log('[test-affected] 没有检测到变更文件，跳过检查。');
    }
    return 0;
  }

  const plan = analyzeAffected(root, changedFiles, {
    mode,
    skipStatic: cli.skipStatic,
    allowPlaythroughSimulation: cli.allowPlaythroughSimulation,
  });

  if (cli.json) {
    console.log(JSON.stringify(plan, null, 2));
    return 0;
  }

  console.log(`[test-affected] 模式=${plan.mode}，变更文件=${plan.changedFiles.length}，校验=${plan.validators.join(', ') || '无'}，测试=${plan.testsToRun.length}（直接 ${plan.directTests.length} / 传递 ${plan.transitiveTests.length} / 延后 ${plan.deferredTests.length}）`);
  if (plan.deferredTests.length > 0) {
    console.log(`[test-affected] 延后至 pre-push/deploy 的重型/间接测试：${plan.deferredTests.length} 个`);
  }

  if (cli.dryRun) {
    for (const file of plan.testsToRun) {
      const why = (plan.reasons[file] ?? []).slice(0, 3).join(', ');
      console.log(`  RUN   ${file}${why ? `  (${why})` : ''}`);
    }
    for (const file of plan.deferredTests) {
      console.log(`  DEFER ${file}`);
    }
    return 0;
  }

  return executePlan(root, plan);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main();
  } catch (error) {
    console.error(`[test-affected] ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
