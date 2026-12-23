import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { prepareSavedGame } from '../src/application/saved-game.ts';
import type { StoryWorldViewSnapshot } from '../src/application/world-snapshot.ts';
import { SAVE_FORMAT } from '../src/domain/save-format.ts';
import type { SaveGame } from '../src/domain/save-game.ts';
import { runCampaignPlaythrough, type CampaignPlannerOptions } from '../tests/support/campaign-planner.ts';
import { DEFAULT_PLAYTHROUGH_SEED } from '../tests/support/playthrough-harness.ts';
import {
  NEUTRAL_SEQUEL_CHOICES,
  runSequelMainline,
  type SequelChoicePlan,
} from '../tests/support/sequel-test-helpers.ts';
import {
  assertSequelProgressSaveContract,
  assertSequelStorySaveContract,
  DEFAULT_SEQUEL_ORC_BRANCH,
  SEQUEL_MAINLINE_SAVE_IDS,
  SEQUEL_ORC_BRANCH_VARIANTS,
  SEQUEL_PROGRESS_SAVE_PLAN,
  SEQUEL_STORY_SAVE_SPECS,
  sequelMainlineSaveId,
  sequelProgressSavePath,
  sequelStorySaveId,
  sequelStorySavePath,
  type SequelMainlineSaveId,
  type SequelOrcBranch,
  type SequelStorySaveId,
} from '../tests/support/sequel-story-saves.ts';
import { createStoryTestRuntime, loadOfficialQuestContent } from '../tests/support/story-test-runtime.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SAVE_DIR = path.join(ROOT, 'tests', 'fixtures', 'story-saves');
const MANIFEST_PATH = path.join(SAVE_DIR, 'manifest.json');
const content = loadOfficialQuestContent();

interface PlannedMilestone {
  readonly id: SequelStorySaveId;
  readonly untilQuest: string;
}

const BASE_MILESTONES: readonly PlannedMilestone[] = [
  { id: 'hook-1-before-goblin-chef', untilQuest: 'quest-24' },
  { id: 'after-wolf-recovery', untilQuest: 'quest-53' },
  { id: 'hook-2-before-red-hat', untilQuest: 'quest-77' },
  { id: 'hook-3-before-bane', untilQuest: 'quest-83' },
  { id: 'hook-4-before-purge', untilQuest: 'quest-138' },
  { id: 'hook-5-rinoen-arrival', untilQuest: 'quest-183' },
  { id: 'hook-5-reunion', untilQuest: 'quest-210' },
  { id: 'hook-5-before-cindy', untilQuest: 'quest-216' },
  { id: 'hook-6-before-confession', untilQuest: 'quest-314' },
  { id: 'final-memory-before-last-memory', untilQuest: 'quest-439' },
  { id: 'mainline-complete-default', untilQuest: 'quest-453' },
];

interface VariantRun {
  readonly parent: SequelStorySaveId;
  readonly choiceOverrides: Readonly<Record<string, string>>;
  readonly milestones: readonly PlannedMilestone[];
}

const VARIANT_RUNS: Readonly<Partial<Record<SequelStorySaveId, VariantRun>>> = {
  'mainline-complete-rofi-bribed': {
    parent: 'hook-1-before-goblin-chef',
    choiceOverrides: { 'quest-29-approach': 'bribe' },
    milestones: [{ id: 'mainline-complete-rofi-bribed', untilQuest: 'quest-453' }],
  },
  'mainline-complete-red-hat-killed': {
    parent: 'hook-2-before-red-hat',
    choiceOverrides: { 'choice-sequel-hook-2': 'opt-1' },
    milestones: [{ id: 'mainline-complete-red-hat-killed', untilQuest: 'quest-453' }],
  },
  'mainline-complete-bane-killed': {
    parent: 'hook-3-before-bane',
    choiceOverrides: { 'choice-sequel-hook-3': 'opt-1' },
    milestones: [{ id: 'mainline-complete-bane-killed', untilQuest: 'quest-453' }],
  },
  'mainline-complete-cindy-lied': {
    parent: 'hook-5-before-cindy',
    choiceOverrides: { 'choice-sequel-hook-5': 'opt-1' },
    milestones: [
      { id: 'hook-6-before-confession-cindy-lied', untilQuest: 'quest-314' },
      { id: 'mainline-complete-cindy-lied', untilQuest: 'quest-453' },
    ],
  },
  'mainline-complete-confession-declined': {
    parent: 'hook-6-before-confession',
    choiceOverrides: { 'choice-sequel-hook-6': 'opt-1' },
    milestones: [{ id: 'mainline-complete-confession-declined', untilQuest: 'quest-453' }],
  },
  'mainline-complete-mirror-submitted': {
    parent: 'hook-6-before-confession',
    choiceOverrides: { 'choice-sequel-hook-7': 'opt-2' },
    milestones: [{ id: 'mainline-complete-mirror-submitted', untilQuest: 'quest-453' }],
  },
  'mainline-complete-purge-hidden': {
    parent: 'hook-4-before-purge',
    choiceOverrides: { 'choice-sequel-hook-4': 'opt-1' },
    milestones: [{ id: 'mainline-complete-purge-hidden', untilQuest: 'quest-453' }],
  },
  'mainline-complete-red-hat-and-bane-killed': {
    parent: 'hook-2-before-red-hat',
    choiceOverrides: {
      'choice-sequel-hook-2': 'opt-1',
      'choice-sequel-hook-3': 'opt-1',
    },
    milestones: [{ id: 'mainline-complete-red-hat-and-bane-killed', untilQuest: 'quest-453' }],
  },
};

const WINTER_ROUTE_CHOICES: SequelChoicePlan = {
  2: 'opt-0',
  9: 'opt-0',
  11: 'opt-1',
  17: 'opt-1',
  39: 'opt-0',
  46: 'opt-1',
  50: 'opt-0',
  57: 'opt-2',
  67: 'opt-0',
};

interface EndingRun {
  readonly parent: SequelMainlineSaveId;
  readonly choices: SequelChoicePlan;
  readonly orcBranch: SequelOrcBranch;
}

const ENDING_RUNS: Readonly<Partial<Record<SequelStorySaveId, EndingRun>>> = {
  'ending-dark-priority-low-bond': {
    parent: 'mainline-complete-mirror-submitted',
    choices: { ...NEUTRAL_SEQUEL_CHOICES, 11: 'opt-1', 17: 'opt-1', 46: 'opt-1', 67: 'opt-2' },
    orcBranch: 'skipped',
  },
  'ending-winter-priority-true-hard': {
    parent: 'mainline-complete-purge-hidden',
    choices: WINTER_ROUTE_CHOICES,
    orcBranch: 'skipped',
  },
  'ending-winter-natural-low-bond': {
    parent: 'mainline-complete-red-hat-killed',
    choices: {
      2: 'opt-1',
      9: 'opt-1',
      11: 'opt-1',
      17: 'opt-1',
      39: 'opt-1',
      46: 'opt-1',
      50: 'opt-0',
      57: 'opt-2',
      67: 'opt-1',
    },
    orcBranch: 'skipped',
  },
  'ending-bittersweet-dark-six-no-side': {
    parent: 'mainline-complete-red-hat-killed',
    choices: { ...NEUTRAL_SEQUEL_CHOICES, 11: 'opt-0', 17: 'opt-1', 46: 'opt-1', 57: 'opt-0', 67: 'opt-1' },
    orcBranch: 'skipped',
  },
  'ending-bittersweet-humanity-four': {
    parent: 'mainline-complete-red-hat-killed',
    choices: { ...NEUTRAL_SEQUEL_CHOICES, 50: 'opt-1', 57: 'opt-0' },
    orcBranch: 'completed',
  },
};

function validateReadableSave(save: SaveGame<StoryWorldViewSnapshot>, label: string): void {
  assert.equal(save.format, SAVE_FORMAT, `夹具 ${label} 的 SAVE_FORMAT 与当前版本不一致`);
  prepareSavedGame(save, {
    campaign: content.campaign,
    world: content.world,
    storyClasses: content.storyClasses,
    items: content.items,
    characterStats: content.stats,
    battleCatalog: content.battle,
    companions: content.companions,
  });
}

function validateSavedGame(save: SaveGame<StoryWorldViewSnapshot>, id: string): void {
  validateReadableSave(save, id);
  assertSequelStorySaveContract(id, save);
}

function encodeFixture(save: SaveGame<StoryWorldViewSnapshot>): Buffer {
  return zlib.gzipSync(Buffer.from(`${JSON.stringify(save)}\n`, 'utf8'), { level: 9 });
}

function writeEncodedFixture(targetPath: string, save: SaveGame<StoryWorldViewSnapshot>): void {
  fs.mkdirSync(SAVE_DIR, { recursive: true });
  fs.writeFileSync(targetPath, encodeFixture(save));
}

function writeFixture(id: SequelStorySaveId, save: SaveGame<StoryWorldViewSnapshot>): void {
  validateSavedGame(save, id);
  writeEncodedFixture(sequelStorySavePath(id), save);
}

function writeProgressFixture(
  mainlineSave: SequelMainlineSaveId,
  through: number,
  orcBranch: SequelOrcBranch,
  save: SaveGame<StoryWorldViewSnapshot>,
): void {
  const label = `${mainlineSave}（兽人支线 ${orcBranch}）through ${through}`;
  validateReadableSave(save, label);
  assertSequelProgressSaveContract(mainlineSave, through, save, orcBranch);
  const targetPath = sequelProgressSavePath(mainlineSave, through, orcBranch);
  writeEncodedFixture(targetPath, save);
  console.log(`已写入 ${path.relative(ROOT, targetPath)}`);
}

function readFixture(id: string): SaveGame<StoryWorldViewSnapshot> {
  const resolvedId = sequelStorySaveId(id);
  const raw = zlib.gunzipSync(fs.readFileSync(sequelStorySavePath(resolvedId))).toString('utf8');
  return JSON.parse(raw) as SaveGame<StoryWorldViewSnapshot>;
}

async function generateProgressFor(
  mainlineSave: SequelMainlineSaveId,
  orcBranch: SequelOrcBranch = DEFAULT_SEQUEL_ORC_BRANCH,
): Promise<void> {
  const plan = SEQUEL_PROGRESS_SAVE_PLAN[mainlineSave];
  assert.ok(plan && plan.length > 0, `${mainlineSave} 没有配置续篇进度存档`);
  const throughs = new Set(plan);
  const h = createStoryTestRuntime(content, {
    validateStages: false,
    saved: readFixture(mainlineSave),
  });
  const startedAt = Date.now();
  try {
    assert.equal(h.session.status('quest-seq-01'), 'active', `${mainlineSave} 应已自动接取 #S01`);
    if (throughs.has(0)) writeProgressFixture(mainlineSave, 0, orcBranch, h.saveGame());
    const last = Math.max(...throughs);
    await runSequelMainline(h, {
      until: last,
      choices: NEUTRAL_SEQUEL_CHOICES,
      orcBranch,
      onOrderCompleted: order => {
        if (throughs.has(order)) writeProgressFixture(mainlineSave, order, orcBranch, h.saveGame());
      },
    });
    console.log(
      `${mainlineSave}（兽人支线 ${orcBranch}）续篇进度完成：到 #${last}，${Math.round((Date.now() - startedAt) / 1000)} 秒`,
    );
  } finally {
    h.dispose();
  }
}

async function generateEndingSave(id: SequelStorySaveId): Promise<void> {
  const run = ENDING_RUNS[id];
  assert.ok(run, `${id} 没有配置结局前置存档生成任务`);
  const h = createStoryTestRuntime(content, {
    validateStages: false,
    saved: readFixture(run.parent),
  });
  const startedAt = Date.now();
  try {
    assert.equal(h.session.status('quest-seq-01'), 'active', `${id} 的父存档应已自动接取 #S01`);
    await runSequelMainline(h, {
      until: 69,
      choices: run.choices,
      orcBranch: run.orcBranch,
    });
    writeFixture(id, h.saveGame());
    console.log(
      `已写入 ${id}.json.gz（兽人支线 ${run.orcBranch}，${Math.round((Date.now() - startedAt) / 1000)} 秒）`,
    );
  } finally {
    h.dispose();
  }
}

async function runPlannedRoute(
  label: string,
  options: {
    readonly saved?: SaveGame<StoryWorldViewSnapshot>;
    readonly choiceOverrides?: Readonly<Record<string, string>>;
    readonly milestones: readonly PlannedMilestone[];
  },
): Promise<void> {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sequel-story-saves-'));
  try {
    const plannerOptions: CampaignPlannerOptions = {
      route: 'main',
      untilQuest: 'quest-453',
      seed: DEFAULT_PLAYTHROUGH_SEED,
      issuesPath: false,
      checkpointPath: path.join(tempDir, 'checkpoint.json'),
      milestoneDir: tempDir,
      milestones: options.milestones.map(milestone => ({
        id: milestone.id,
        route: 'main' as const,
        untilQuest: milestone.untilQuest,
        label: milestone.id,
      })),
      ...(options.saved ? { saved: options.saved } : {}),
      ...(options.choiceOverrides ? { choiceOverrides: options.choiceOverrides } : {}),
    };
    const startedAt = Date.now();
    const result = await runCampaignPlaythrough(plannerOptions);
    assert.equal(
      result.status,
      'completed',
      `${label} 未到达 quest-453：${result.stopReason}\n${result.issues.map(issue => `${issue.code}: ${issue.message}`).join('\n')}`,
    );
    assert.deepEqual(
      result.issues,
      [],
      `${label} 存在自动通关问题：${result.issues.map(issue => `${issue.code}: ${issue.message}`).join('\n')}`,
    );
    const exportedIds = new Set(result.exportedMilestones.map(milestone => milestone.id));
    for (const milestone of options.milestones) {
      assert.equal(exportedIds.has(milestone.id), true, `${label} 未捕获里程碑 ${milestone.id}`);
      const rawPath = path.join(tempDir, `${milestone.id}.json`);
      const save = JSON.parse(fs.readFileSync(rawPath, 'utf8')) as SaveGame<StoryWorldViewSnapshot>;
      writeFixture(milestone.id, save);
      console.log(`已写入 ${milestone.id}.json.gz（${path.relative(ROOT, sequelStorySavePath(milestone.id))}）`);
    }
    console.log(`${label} 完成：${result.steps} 步，${Math.round((Date.now() - startedAt) / 1000)} 秒`);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

async function generateBase(): Promise<void> {
  await runPlannedRoute('主线基础存档', { milestones: BASE_MILESTONES });
}

async function generateVariant(id: SequelStorySaveId): Promise<void> {
  const run = VARIANT_RUNS[id];
  assert.ok(run, `${id} 没有配置分支生成任务`);
  console.log(`分支 ${id} 从 ${run.parent} 续跑，覆盖选项：${JSON.stringify(run.choiceOverrides)}`);
  await runPlannedRoute(id, {
    saved: readFixture(run.parent),
    choiceOverrides: run.choiceOverrides,
    milestones: run.milestones,
  });
}

function encodedFixtureEntry(targetPath: string, extra: Record<string, unknown>): Record<string, unknown> {
  assert.equal(fs.existsSync(targetPath), true, `缺少夹具文件：${path.relative(ROOT, targetPath)}`);
  const raw = zlib.gunzipSync(fs.readFileSync(targetPath));
  const save = JSON.parse(raw.toString('utf8')) as SaveGame<StoryWorldViewSnapshot>;
  return {
    ...extra,
    file: path.basename(targetPath),
    format: save.format,
    bytes: raw.length,
    sha256: createHash('sha256').update(raw).digest('hex'),
  };
}

function writeManifest(): void {
  const entries = SEQUEL_STORY_SAVE_SPECS.map(spec => {
    const save = readFixture(spec.id);
    validateSavedGame(save, spec.id);
    return encodedFixtureEntry(sequelStorySavePath(spec.id), {
      id: spec.id,
      ...(spec.originQuestId ? { originQuestId: spec.originQuestId } : {}),
      ...(spec.originQuestTitle ? { originQuestTitle: spec.originQuestTitle } : {}),
      description: spec.description,
    });
  });
  const progressEntries: Record<string, unknown>[] = [];
  for (const orcBranch of SEQUEL_ORC_BRANCH_VARIANTS) {
    for (const mainlineSave of SEQUEL_MAINLINE_SAVE_IDS) {
      for (const through of SEQUEL_PROGRESS_SAVE_PLAN[mainlineSave] ?? []) {
        const file = sequelProgressSavePath(mainlineSave, through, orcBranch);
        const save = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString('utf8')) as SaveGame<StoryWorldViewSnapshot>;
        validateReadableSave(save, `${mainlineSave}（${orcBranch}）through ${through}`);
        assertSequelProgressSaveContract(mainlineSave, through, save, orcBranch);
        progressEntries.push(encodedFixtureEntry(file, { mainlineSave, through, orcBranch }));
      }
    }
  }
  const manifest = {
    format: SAVE_FORMAT,
    generator: 'tools/generate-sequel-story-saves.ts',
    seed: DEFAULT_PLAYTHROUGH_SEED,
    saves: entries,
    progressSaves: progressEntries,
  };
  fs.mkdirSync(SAVE_DIR, { recursive: true });
  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  console.log(
    `已写入 ${path.relative(ROOT, MANIFEST_PATH)}（${entries.length} 份场景存档、${progressEntries.length} 份续篇进度存档，含完成/跳过兽人支线两套，SAVE_FORMAT=${SAVE_FORMAT}）`,
  );
}

function checkFixtures(): void {
  assert.equal(fs.existsSync(MANIFEST_PATH), true, '缺少续篇剧情存档夹具清单 manifest.json');
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8')) as {
    format?: unknown;
    saves?: { id?: unknown; format?: unknown; sha256?: unknown }[];
    progressSaves?: { mainlineSave?: unknown; orcBranch?: unknown; through?: unknown; format?: unknown; sha256?: unknown }[];
  };
  assert.equal(manifest.format, SAVE_FORMAT, `夹具清单 SAVE_FORMAT=${String(manifest.format)} 与当前 ${SAVE_FORMAT} 不一致`);
  const savedEntries = new Map((manifest.saves ?? []).map(entry => [String(entry.id), entry]));
  for (const spec of SEQUEL_STORY_SAVE_SPECS) {
    const entry = savedEntries.get(spec.id);
    assert.ok(entry, `夹具清单缺少 ${spec.id}`);
    const save = readFixture(spec.id);
    validateSavedGame(save, spec.id);
    assert.equal(entry.format, SAVE_FORMAT, `夹具清单 ${spec.id} 的格式记录不是当前版本`);
    const raw = zlib.gunzipSync(fs.readFileSync(sequelStorySavePath(spec.id)));
    assert.equal(
      createHash('sha256').update(raw).digest('hex'),
      entry.sha256,
      `夹具 ${spec.id} 的 sha256 与清单不一致，请重新运行生成器并更新清单`,
    );
  }
  const progressEntries = new Map(
    (manifest.progressSaves ?? []).map(entry => [
      `${String(entry.mainlineSave)}:${String(entry.orcBranch)}:${String(entry.through)}`,
      entry,
    ]),
  );
  let progressCount = 0;
  for (const orcBranch of SEQUEL_ORC_BRANCH_VARIANTS) {
    for (const mainlineSave of SEQUEL_MAINLINE_SAVE_IDS) {
      for (const through of SEQUEL_PROGRESS_SAVE_PLAN[mainlineSave] ?? []) {
        const key = `${mainlineSave}:${orcBranch}:${through}`;
        const entry = progressEntries.get(key);
        assert.ok(entry, `夹具清单缺少续篇进度 ${key}`);
        const file = sequelProgressSavePath(mainlineSave, through, orcBranch);
        assert.equal(fs.existsSync(file), true, `缺少续篇进度夹具文件：${key}`);
        const raw = zlib.gunzipSync(fs.readFileSync(file));
        const save = JSON.parse(raw.toString('utf8')) as SaveGame<StoryWorldViewSnapshot>;
        validateReadableSave(save, `${mainlineSave}（${orcBranch}）through ${through}`);
        assertSequelProgressSaveContract(mainlineSave, through, save, orcBranch);
        assert.equal(entry.format, SAVE_FORMAT, `续篇进度清单 ${key} 的格式记录不是当前版本`);
        assert.equal(
          createHash('sha256').update(raw).digest('hex'),
          entry.sha256,
          `续篇进度夹具 ${key} 的 sha256 与清单不一致，请重新运行生成器并更新清单`,
        );
        progressCount += 1;
      }
    }
  }
  console.log(
    `夹具校验通过：${SEQUEL_STORY_SAVE_SPECS.length} 份场景存档、${progressCount} 份续篇进度存档（完成/跳过兽人支线两套），SAVE_FORMAT=${SAVE_FORMAT}`,
  );
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes('--check')) {
    checkFixtures();
    return;
  }
  if (args.includes('--manifest')) {
    writeManifest();
    return;
  }
  const onlyIndex = args.indexOf('--only');
  const only = onlyIndex >= 0 ? (args[onlyIndex + 1] ?? '').split(',').filter(Boolean) : [];
  if (only.length === 0) {
    await generateBase();
    for (const id of Object.keys(VARIANT_RUNS) as SequelStorySaveId[]) await generateVariant(id);
    for (const id of Object.keys(ENDING_RUNS) as SequelStorySaveId[]) await generateEndingSave(id);
    for (const orcBranch of SEQUEL_ORC_BRANCH_VARIANTS) {
      for (const id of SEQUEL_MAINLINE_SAVE_IDS) {
        if (SEQUEL_PROGRESS_SAVE_PLAN[id]) await generateProgressFor(id, orcBranch);
      }
    }
    writeManifest();
    return;
  }
  if (only.includes('base')) await generateBase();
  if (only.includes('ending')) {
    for (const id of Object.keys(ENDING_RUNS) as SequelStorySaveId[]) await generateEndingSave(id);
  }
  if (only.includes('progress')) {
    for (const orcBranch of SEQUEL_ORC_BRANCH_VARIANTS) {
      for (const id of SEQUEL_MAINLINE_SAVE_IDS) {
        if (SEQUEL_PROGRESS_SAVE_PLAN[id]) await generateProgressFor(id, orcBranch);
      }
    }
  }
  for (const rawId of only) {
    if (rawId === 'base' || rawId === 'progress' || rawId === 'ending') continue;
    if (rawId.startsWith('progress:')) {
      const [savePart, branchPart] = rawId.slice('progress:'.length).split(':');
      const mainlineSave = sequelMainlineSaveId(savePart ?? '');
      if (branchPart) {
        assert.ok(
          (SEQUEL_ORC_BRANCH_VARIANTS as readonly string[]).includes(branchPart),
          `未知兽人支线变体：${branchPart}`,
        );
        await generateProgressFor(mainlineSave, branchPart as SequelOrcBranch);
      } else {
        for (const orcBranch of SEQUEL_ORC_BRANCH_VARIANTS) await generateProgressFor(mainlineSave, orcBranch);
      }
      continue;
    }
    const id = sequelStorySaveId(rawId);
    if (ENDING_RUNS[id]) await generateEndingSave(id);
    else await generateVariant(id);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}