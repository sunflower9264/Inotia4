import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import type { StoryWorldViewSnapshot } from '../../src/application/world-snapshot.ts';
import { SAVE_FORMAT } from '../../src/domain/save-format.ts';
import type { SaveGame } from '../../src/domain/save-game.ts';

export interface SequelStorySaveSpec {
  readonly id: string;
  readonly originQuestId?: string;
  readonly originQuestTitle?: string;
  readonly description: string;
}

export const SEQUEL_STORY_SAVE_SPECS = [
  {
    id: 'hook-1-before-goblin-chef',
    originQuestId: 'quest-24',
    originQuestTitle: '消失的圣女1',
    description: '“消失的圣女1”交付后、尚未触发“哥布林厨师”的讨价还价抉择；quest-29 仍为 available，持有足够路费。',
  },
  {
    id: 'after-wolf-recovery',
    originQuestId: 'quest-53',
    originQuestTitle: '狼人的恢复',
    description: '“狼人的恢复”完成后由真实任务事件接取“离开的狼人”，用于验证 quest-54 无需直接 accept。',
  },
  {
    id: 'hook-2-before-red-hat',
    originQuestId: 'quest-77',
    originQuestTitle: '击退黛罗斯沼泽蛇',
    description: '“击退黛罗斯沼泽蛇”交付后由 event-132 接取“刺杀盗贼团首领”，尚未进入盗贼团首领房。',
  },
  {
    id: 'hook-3-before-bane',
    originQuestId: 'quest-83',
    originQuestTitle: '救出圣女',
    description: '“救出圣女”交付后由 event-143 接取“走私用秘密洞穴”，尚未触发贝恩战与抉择。',
  },
  {
    id: 'hook-4-before-purge',
    originQuestId: 'quest-138',
    originQuestTitle: '前往雷顿之家',
    description: '“前往雷顿之家”交付后由 event-167 接取“调查博鲁扎男爵”，尚未开始首都跟踪。',
  },
  {
    id: 'hook-5-rinoen-arrival',
    originQuestId: 'quest-183',
    originQuestTitle: '野草莓',
    description: '“野草莓”交付后由 event-208 接取“前往罗尼恩”，用于自然推进 184→185→186。',
  },
  {
    id: 'hook-5-reunion',
    originQuestId: 'quest-210',
    originQuestTitle: '盗贼团仓库的钥匙',
    description: '“盗贼团仓库的钥匙”完成后，“重返罗尼恩”仍 available，等待真实触发 event-247 与 event-216。',
  },
  {
    id: 'hook-5-before-cindy',
    originQuestId: 'quest-216',
    originQuestTitle: '治疗药的材料2',
    description: '“治疗药的材料2”交付后 event-451 已接取“完成的治疗药”，尚未触发辛迪坦白抉择。',
  },
  {
    id: 'hook-6-before-confession',
    originQuestId: 'quest-314',
    originQuestTitle: '难得的平稳',
    description: '“难得的平稳”交付后由 event-363 接取“寻找被忘却的某物”，持有辛迪坦白标记，尚未触发镜像与告白。',
  },
  {
    id: 'hook-6-before-confession-cindy-lied',
    originQuestId: 'quest-314',
    originQuestTitle: '难得的平稳',
    description: '与上一份相同进度，但辛迪线选择继续隐瞒；用于验证告白事件同时读取辛迪标记与镜像/告白分支。',
  },
  {
    id: 'final-memory-before-last-memory',
    originQuestId: 'quest-439',
    originQuestTitle: '被遗忘的遗迹3',
    description: '记忆层 4 三名守卫均已结算，event-512/518/516 尚未触发；“最后的记忆1”与“最后的记忆2”可从真实事件链接取并交付。',
  },
  {
    id: 'mainline-complete-default',
    originQuestId: 'quest-453',
    originQuestTitle: '最后的记忆2',
    description: '真实主线通关并完成原版终局交接，quest-seq-01 active；早期抉择为默认线：逼供、放走红帽、打晕贝恩、如实上报、坦白、接受告白、直面黑暗。',
  },
  {
    id: 'mainline-complete-rofi-bribed',
    originQuestId: 'quest-453',
    originQuestTitle: '最后的记忆2',
    description: '真实主线通关，仅“哥布林厨师”选择买路（rofi-bribed）；其余早期抉择同默认线。',
  },
  {
    id: 'mainline-complete-red-hat-killed',
    originQuestId: 'quest-453',
    originQuestTitle: '最后的记忆2',
    description: '真实主线通关，仅“刺杀盗贼团首领”击杀红帽头领；其余早期抉择同默认线。',
  },
  {
    id: 'mainline-complete-bane-killed',
    originQuestId: 'quest-453',
    originQuestTitle: '最后的记忆2',
    description: '真实主线通关，仅“走私用秘密洞穴”灭口贝恩；其余早期抉择同默认线。',
  },
  {
    id: 'mainline-complete-cindy-lied',
    originQuestId: 'quest-453',
    originQuestTitle: '最后的记忆2',
    description: '真实主线通关，仅“完成的治疗药”继续隐瞒辛迪；其余早期抉择同默认线。',
  },
  {
    id: 'mainline-complete-confession-declined',
    originQuestId: 'quest-453',
    originQuestTitle: '最后的记忆2',
    description: '真实主线通关，仅“寻找被忘却的某物”拒绝告白；其余早期抉择同默认线。',
  },
  {
    id: 'mainline-complete-mirror-submitted',
    originQuestId: 'quest-453',
    originQuestTitle: '最后的记忆2',
    description: '真实主线通关，仅“寻找被忘却的某物”向体内黑暗屈服；其余早期抉择同默认线。',
  },
  {
    id: 'mainline-complete-purge-hidden',
    originQuestId: 'quest-453',
    originQuestTitle: '最后的记忆2',
    description: '真实主线通关，仅“调查博鲁扎男爵”选择隐瞒不报；其余早期抉择同默认线。',
  },
  {
    id: 'mainline-complete-red-hat-and-bane-killed',
    originQuestId: 'quest-453',
    originQuestTitle: '最后的记忆2',
    description: '真实主线通关，仅“刺杀盗贼团首领”击杀红帽头领且“走私用秘密洞穴”灭口贝恩；其余早期抉择同默认线。',
  },
  {
    id: 'ending-dark-priority-low-bond',
    originQuestId: 'quest-seq-69',
    originQuestTitle: '光与暗的尽头',
    description: '从“仅向体内黑暗屈服”的合法通关存档自然推进 #S01–#S69，跳过兽人支线并选择低情义续篇分支：暗蚀 8、站边凯萨尔、情义 2，等待真实触发暗线结局。',
  },
  {
    id: 'ending-winter-priority-true-hard',
    originQuestId: 'quest-seq-69',
    originQuestTitle: '光与暗的尽头',
    description: '从“调查博鲁扎男爵”隐瞒不报的合法通关存档推进，跳过兽人支线并走冬季选项：非暗线、情义 2，同时满足全部真结局硬条件，等待真实触发滞停之冬。',
  },
  {
    id: 'ending-winter-natural-low-bond',
    originQuestId: 'quest-seq-69',
    originQuestTitle: '光与暗的尽头',
    description: '从击杀红帽头领的合法通关存档推进，跳过兽人支线并选择不增加情义的续篇分支：暗蚀 5、情义 1、缺 ch4-reach-for-kesar，等待真实触发滞停之冬。',
  },
  {
    id: 'ending-bittersweet-dark-six-no-side',
    originQuestId: 'quest-seq-69',
    originQuestTitle: '光与暗的尽头',
    description: '从击杀红帽头领的合法通关存档推进，跳过兽人支线并选择“任他坠落”等分支：暗蚀 6 但未站边凯萨尔、情义 3，等待真实触发无名守望。',
  },
  {
    id: 'ending-bittersweet-humanity-four',
    originQuestId: 'quest-seq-69',
    originQuestTitle: '光与暗的尽头',
    description: '从击杀红帽头领的合法通关存档推进并完成兽人支线，选择 sword-reforged-bond 与贝伦多击杀分支：三项硬条件齐备但人心 4 < 5，等待真实触发无名守望。',
  },
] as const satisfies readonly SequelStorySaveSpec[];

export type SequelStorySaveId = (typeof SEQUEL_STORY_SAVE_SPECS)[number]['id'];

export const SEQUEL_MAINLINE_SAVE_IDS = [
  'mainline-complete-default',
  'mainline-complete-rofi-bribed',
  'mainline-complete-red-hat-killed',
  'mainline-complete-bane-killed',
  'mainline-complete-cindy-lied',
  'mainline-complete-confession-declined',
  'mainline-complete-mirror-submitted',
  'mainline-complete-purge-hidden',
  'mainline-complete-red-hat-and-bane-killed',
] as const;

export type SequelMainlineSaveId = (typeof SEQUEL_MAINLINE_SAVE_IDS)[number];

export const SEQUEL_ORC_BRANCH_VARIANTS = ['completed', 'skipped'] as const;
export type SequelOrcBranch = (typeof SEQUEL_ORC_BRANCH_VARIANTS)[number];
export const DEFAULT_SEQUEL_ORC_BRANCH: SequelOrcBranch = 'completed';

/** 需要持久化的续篇主线里程碑：默认线覆盖全部进度点，分歧线覆盖对应早期抉择回调；每组同时生成完成/跳过兽人支线两套合法存档。 */
export const SEQUEL_PROGRESS_SAVE_PLAN: Readonly<Partial<Record<SequelMainlineSaveId, readonly number[]>>> = {
  'mainline-complete-default': [0, 5, 6, 11, 13, 14, 16, 31, 32, 57, 59, 65, 66, 69],
  'mainline-complete-rofi-bribed': [69],
  'mainline-complete-red-hat-killed': [59, 66],
  'mainline-complete-bane-killed': [14],
  'mainline-complete-cindy-lied': [11],
  'mainline-complete-confession-declined': [32],
  'mainline-complete-mirror-submitted': [66, 69],
  'mainline-complete-red-hat-and-bane-killed': [66],
};

const SAVE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../fixtures/story-saves');
const SAVE_IDS = new Set<string>(SEQUEL_STORY_SAVE_SPECS.map(spec => spec.id));
const saveCache = new Map<string, SaveGame<StoryWorldViewSnapshot>>();
const progressSaveCache = new Map<string, SaveGame<StoryWorldViewSnapshot>>();

export function sequelStorySavePath(id: SequelStorySaveId): string {
  return path.join(SAVE_DIR, `${id}.json.gz`);
}

export function sequelProgressSavePath(
  mainlineSave: SequelMainlineSaveId,
  through: number,
  orcBranch: SequelOrcBranch = DEFAULT_SEQUEL_ORC_BRANCH,
): string {
  const variant = orcBranch === 'completed' ? '' : '--orc-skipped';
  return path.join(SAVE_DIR, `${mainlineSave}${variant}--through-${through}.json.gz`);
}

export function readSequelProgressSaveFile(
  mainlineSave: SequelMainlineSaveId,
  through: number,
  orcBranch: SequelOrcBranch = DEFAULT_SEQUEL_ORC_BRANCH,
): SaveGame<StoryWorldViewSnapshot> | undefined {
  const key = `${mainlineSave}:${orcBranch}:${through}`;
  const cached = progressSaveCache.get(key);
  if (cached) return structuredClone(cached);
  const file = sequelProgressSavePath(mainlineSave, through, orcBranch);
  if (!fs.existsSync(file)) return undefined;
  const save = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString('utf8')) as SaveGame<StoryWorldViewSnapshot>;
  assert.equal(
    save.format,
    SAVE_FORMAT,
    `续篇进度存档 ${mainlineSave}（${orcBranch}）through ${through} 的 SAVE_FORMAT=${save.format} 与当前 ${SAVE_FORMAT} 不一致，请重新生成夹具`,
  );
  progressSaveCache.set(key, save);
  return structuredClone(save);
}

export function assertSequelProgressSaveContract(
  mainlineSave: SequelMainlineSaveId,
  through: number,
  save: SaveGame<StoryWorldViewSnapshot>,
  orcBranch: SequelOrcBranch = DEFAULT_SEQUEL_ORC_BRANCH,
): void {
  const label = `${mainlineSave}（兽人支线 ${orcBranch}）through ${through}`;
  assert.equal(save.format, SAVE_FORMAT, `续篇进度存档 ${label} 版本不匹配`);
  assert.equal(hasFlag(save, 'event-548'), true, `续篇进度存档 ${label} 应来自已完成原版终局交接的合法通关存档`);
  if (through === 0) {
    assert.equal(questStatus(save, 'quest-seq-01'), 'active', `续篇进度 ${label} 应已自动接取 #S01`);
    assert.equal(hasFlag(save, 'story:sequel:orc-alliance-secured'), false, `续篇进度 ${label} 不应提前写入兽人同盟`);
    return;
  }
  const questId = `quest-seq-${String(through).padStart(2, '0')}`;
  assert.equal(questCompleted(save, questId), true, `续篇进度 ${label} 应已完成 ${questId}`);
  if (through >= 39) {
    for (let order = 33; order <= 38; order++) {
      const orcQuestId = `quest-seq-${order}`;
      assert.equal(
        questCompleted(save, orcQuestId),
        orcBranch === 'completed',
        `${label} 的 ${orcQuestId} 完成状态与兽人支线变体 ${orcBranch} 不一致`,
      );
    }
    assert.equal(
      hasFlag(save, 'story:sequel:orc-alliance-secured'),
      orcBranch === 'completed',
      `${label} 的 orc-alliance-secured 与兽人支线变体 ${orcBranch} 不一致`,
    );
    if (orcBranch === 'skipped') {
      assert.equal(questStatus(save, 'quest-seq-33'), 'available', `${label} 应保留 #S33 可接取`);
      for (let order = 34; order <= 38; order++) {
        assert.equal(
          questStatus(save, `quest-seq-${order}`),
          'locked',
          `${label} 未走兽人支线时 quest-seq-${order} 应保持锁定`,
        );
      }
    }
    return;
  }
  assert.equal(hasFlag(save, 'story:sequel:orc-alliance-secured'), false, `${label} 不应提前写入兽人同盟`);
  if (through === 32) {
    assert.equal(questStatus(save, 'quest-seq-33'), 'available', `${label} 应开放 #S33`);
    assert.equal(questStatus(save, 'quest-seq-34'), 'locked', `${label} 不应提前开放 #S34`);
  }
}

export function sequelStorySaveId(id: string): SequelStorySaveId {
  assert.ok(SAVE_IDS.has(id), `未知续篇剧情存档夹具：${id}`);
  return id as SequelStorySaveId;
}

export function sequelMainlineSaveId(id: string): SequelMainlineSaveId {
  assert.ok(
    (SEQUEL_MAINLINE_SAVE_IDS as readonly string[]).includes(id),
    `未知续篇通关存档：${id}`,
  );
  return id as SequelMainlineSaveId;
}

export function readSequelStorySave(id: string): SaveGame<StoryWorldViewSnapshot> {
  const resolvedId = sequelStorySaveId(id);
  let save = saveCache.get(resolvedId);
  if (!save) {
    const raw = zlib.gunzipSync(fs.readFileSync(sequelStorySavePath(resolvedId))).toString('utf8');
    save = JSON.parse(raw) as SaveGame<StoryWorldViewSnapshot>;
    assert.equal(
      save.format,
      SAVE_FORMAT,
      `续篇剧情存档夹具 ${resolvedId} 的 SAVE_FORMAT=${save.format} 与当前 ${SAVE_FORMAT} 不一致，请用 tools/generate-sequel-story-saves.ts 重新生成`,
    );
    saveCache.set(resolvedId, save);
  }
  return structuredClone(save);
}

function questStatus(save: SaveGame<StoryWorldViewSnapshot>, questId: string): string | undefined {
  return save.session.questBook.quests.find(([id]) => id === questId)?.[1].status;
}

function questCompleted(save: SaveGame<StoryWorldViewSnapshot>, questId: string): boolean {
  const state = save.session.questBook.quests.find(([id]) => id === questId)?.[1];
  return state?.status === 'completed' || (state?.completedCycles ?? 0) >= 1;
}

function hasFlag(save: SaveGame<StoryWorldViewSnapshot>, flag: string): boolean {
  return save.session.storyWorld.flags.includes(flag);
}

function assertFlagState(
  save: SaveGame<StoryWorldViewSnapshot>,
  expected: readonly string[],
  absent: readonly string[],
): void {
  for (const flag of expected) assert.equal(hasFlag(save, flag), true, `存档应包含标记 ${flag}`);
  for (const flag of absent) assert.equal(hasFlag(save, flag), false, `存档不应包含标记 ${flag}`);
}

export const SEQUEL_DARKNESS_FLAG_WEIGHTS = [
  ['story:sequel:rofi-threatened', 1],
  ['story:sequel:red-hat-killed', 1],
  ['story:sequel:bane-killed', 1],
  ['story:sequel:purge-hidden', 1],
  ['story:sequel:mirror-submitted', 2],
  ['story:sequel:baskin-left', 1],
  ['story:sequel:distrust-ferozepne', 1],
  ['story:sequel:belondo-killed-by-kiyan', 1],
  ['story:sequel:belondo-killed-by-kaisal', 1],
  ['story:sequel:ch4-let-kesar-fall', 1],
  ['story:sequel:ch4-side-with-kesar', 3],
] as const satisfies readonly (readonly [string, number])[];

export const SEQUEL_BOND_FLAG_WEIGHTS = [
  ['story:sequel:red-hat-spared', 1],
  ['story:sequel:purge-warned', 1],
  ['story:sequel:all-prisoners-saved', 2],
  ['story:sequel:baskin-returned', 1],
  ['story:sequel:orc-alliance-secured', 2],
  ['story:sequel:trust-ferozepne', 1],
  ['story:sequel:sword-reforged-bond', 1],
  ['story:sequel:ch4-reach-for-kesar', 1],
] as const satisfies readonly (readonly [string, number])[];

export const SEQUEL_HUMANITY_FLAG_WEIGHTS = [
  ['story:sequel:cindy-truth', 1],
  ['story:sequel:confession-accepted', 1],
  ['story:sequel:mirror-accepted', 1],
  ['story:sequel:confessed-to-snow-elves', 1],
  ['story:sequel:acknowledged-sandstorm', 1],
  ['story:sequel:yushia-promise-ch3', 1],
  ['story:sequel:sword-reforged-humanity', 1],
  ['story:sequel:belondo-trial', 1],
  ['story:sequel:ch4-reach-for-kesar', 1],
] as const satisfies readonly (readonly [string, number])[];

export type SequelFlagWeightList = readonly (readonly [string, number])[];

export function sequelFlagWeight(save: SaveGame<StoryWorldViewSnapshot>, weights: SequelFlagWeightList): number {
  let total = 0;
  for (const [flag, weight] of weights) {
    if (hasFlag(save, flag)) total += weight;
  }
  return total;
}

const SEQUEL_ENDING_FLAGS = [
  'story:sequel:ending-dark',
  'story:sequel:ending-winter',
  'story:sequel:ending-true',
  'story:sequel:ending-bittersweet',
] as const;

interface EndingSaveExpectation {
  readonly orcCompleted: boolean;
  readonly darkness: number;
  readonly bond: number;
  readonly humanity: number;
  readonly sideWithKesar: boolean;
  readonly reachForKesar: boolean;
  readonly mirrorAccepted: boolean;
  readonly swordReforged: boolean;
}

const ENDING_SAVE_EXPECTATIONS: Readonly<Record<string, EndingSaveExpectation>> = {
  'ending-dark-priority-low-bond': {
    orcCompleted: false,
    darkness: 8,
    bond: 2,
    humanity: 4,
    sideWithKesar: true,
    reachForKesar: false,
    mirrorAccepted: false,
    swordReforged: true,
  },
  'ending-winter-priority-true-hard': {
    orcCompleted: false,
    darkness: 4,
    bond: 2,
    humanity: 9,
    sideWithKesar: false,
    reachForKesar: true,
    mirrorAccepted: true,
    swordReforged: true,
  },
  'ending-winter-natural-low-bond': {
    orcCompleted: false,
    darkness: 5,
    bond: 1,
    humanity: 5,
    sideWithKesar: false,
    reachForKesar: false,
    mirrorAccepted: true,
    swordReforged: true,
  },
  'ending-bittersweet-dark-six-no-side': {
    orcCompleted: false,
    darkness: 6,
    bond: 3,
    humanity: 4,
    sideWithKesar: false,
    reachForKesar: false,
    mirrorAccepted: true,
    swordReforged: true,
  },
  'ending-bittersweet-humanity-four': {
    orcCompleted: true,
    darkness: 3,
    bond: 9,
    humanity: 4,
    sideWithKesar: false,
    reachForKesar: true,
    mirrorAccepted: true,
    swordReforged: true,
  },
};

function assertEndingSaveContract(id: string, save: SaveGame<StoryWorldViewSnapshot>): void {
  const expected = ENDING_SAVE_EXPECTATIONS[id];
  assert.ok(expected, `未知结局前置存档契约：${id}`);
  assert.equal(hasFlag(save, 'event-548'), true, `${id} 应来自已完成原版终局交接的合法通关存档`);
  assert.equal(questCompleted(save, 'quest-seq-69'), true, `${id} 应已完成 #S69`);
  assert.equal(questStatus(save, 'quest-seq-70'), 'available', `${id} 应停在 #S70 可接取，尚未触发终章`);
  assert.equal(questCompleted(save, 'quest-seq-70'), false, `${id} 不应提前完成 #S70`);
  assertFlagState(save, [], SEQUEL_ENDING_FLAGS);
  assert.equal(
    hasFlag(save, 'story:sequel:orc-alliance-secured'),
    expected.orcCompleted,
    `${id} 的兽人同盟标记与预期不一致`,
  );
  for (let order = 33; order <= 38; order++) {
    assert.equal(
      questCompleted(save, `quest-seq-${order}`),
      expected.orcCompleted,
      `${id} 的 quest-seq-${order} 完成状态与兽人支线预期不一致`,
    );
  }
  assert.equal(sequelFlagWeight(save, SEQUEL_DARKNESS_FLAG_WEIGHTS), expected.darkness, `${id} 暗蚀计数不符`);
  assert.equal(sequelFlagWeight(save, SEQUEL_BOND_FLAG_WEIGHTS), expected.bond, `${id} 情义计数不符`);
  assert.equal(sequelFlagWeight(save, SEQUEL_HUMANITY_FLAG_WEIGHTS), expected.humanity, `${id} 人心计数不符`);
  assert.equal(
    hasFlag(save, 'story:sequel:ch4-side-with-kesar'),
    expected.sideWithKesar,
    `${id} 的站边标记不符`,
  );
  assert.equal(
    hasFlag(save, 'story:sequel:ch4-reach-for-kesar'),
    expected.reachForKesar,
    `${id} 的伸手标记不符`,
  );
  assert.equal(
    hasFlag(save, 'story:sequel:mirror-accepted'),
    expected.mirrorAccepted,
    `${id} 的 mirror-accepted 不符`,
  );
  assert.equal(
    hasFlag(save, 'story:sequel:sword-reforged'),
    expected.swordReforged,
    `${id} 的 sword-reforged 不符`,
  );
}

const DEFAULT_FLAGS = [
  'story:sequel:rofi-threatened',
  'story:sequel:red-hat-spared',
  'story:sequel:bane-spared',
  'story:sequel:purge-warned',
  'story:sequel:cindy-truth',
  'story:sequel:confession-accepted',
  'story:sequel:mirror-accepted',
] as const;

const OPPOSITE_DEFAULT_FLAGS = [
  'story:sequel:rofi-bribed',
  'story:sequel:red-hat-killed',
  'story:sequel:bane-killed',
  'story:sequel:purge-hidden',
  'story:sequel:cindy-lied',
  'story:sequel:confession-declined',
  'story:sequel:mirror-denied',
  'story:sequel:mirror-submitted',
] as const;

function assertMainlineComplete(save: SaveGame<StoryWorldViewSnapshot>): void {
  assert.equal(questCompleted(save, 'quest-453'), true, '通关存档应已完成“最后的记忆2”');
  assert.equal(questStatus(save, 'quest-seq-01'), 'active', '通关存档应已自动接取续篇 #S01');
  assert.equal(hasFlag(save, 'event-548'), true, '通关存档应完成原版终局交接事件 event-548');
}

/** 校验夹具确实处于测试准备继续游玩的状态，避免内容调整后夹具悄悄过期。 */
export function assertSequelStorySaveContract(id: string, save: SaveGame<StoryWorldViewSnapshot>): void {
  assert.equal(save.format, SAVE_FORMAT, `夹具 ${id} 的 SAVE_FORMAT 必须等于当前版本`);
  switch (sequelStorySaveId(id)) {
    case 'hook-1-before-goblin-chef':
      assert.equal(questStatus(save, 'quest-29'), 'available');
      assert.equal(save.session.money >= 100, true, '“哥布林厨师”买路分支需要至少 100 金钱');
      assertFlagState(save, [], ['story:sequel:rofi-threatened', 'story:sequel:rofi-bribed']);
      break;
    case 'after-wolf-recovery':
      assert.equal(questCompleted(save, 'quest-53'), true);
      assert.equal(questStatus(save, 'quest-54'), 'ready');
      assert.equal(hasFlag(save, 'event-67'), true);
      break;
    case 'hook-2-before-red-hat':
      assert.equal(questCompleted(save, 'quest-77'), true);
      assert.equal(questStatus(save, 'quest-78'), 'active');
      assert.equal(hasFlag(save, 'event-132'), true);
      assertFlagState(save, [], ['story:sequel:red-hat-spared', 'story:sequel:red-hat-killed']);
      break;
    case 'hook-3-before-bane':
      assert.equal(questCompleted(save, 'quest-83'), true);
      assert.equal(questStatus(save, 'quest-84'), 'active');
      assert.equal(hasFlag(save, 'event-143'), true);
      assertFlagState(save, [], ['story:sequel:bane-spared', 'story:sequel:bane-killed']);
      break;
    case 'hook-4-before-purge':
      assert.equal(questCompleted(save, 'quest-138'), true);
      assert.equal(questStatus(save, 'quest-139'), 'active');
      assert.equal(hasFlag(save, 'event-167'), true);
      assertFlagState(save, [], ['story:sequel:purge-warned', 'story:sequel:purge-hidden']);
      break;
    case 'hook-5-rinoen-arrival':
      assert.equal(questCompleted(save, 'quest-183'), true);
      assert.equal(questStatus(save, 'quest-184'), 'active');
      assert.equal(hasFlag(save, 'event-208'), true);
      assertFlagState(save, [], ['story:sequel:cindy-truth', 'story:sequel:cindy-lied']);
      break;
    case 'hook-5-reunion':
      assert.equal(questCompleted(save, 'quest-210'), true);
      assert.equal(questStatus(save, 'quest-212'), 'available');
      assert.equal(hasFlag(save, 'event-247'), false);
      assert.equal(hasFlag(save, 'event-216'), false);
      assertFlagState(save, [], ['story:sequel:cindy-truth', 'story:sequel:cindy-lied']);
      break;
    case 'hook-5-before-cindy':
      assert.equal(questCompleted(save, 'quest-216'), true);
      assert.equal(questStatus(save, 'quest-219'), 'ready');
      assert.equal(hasFlag(save, 'event-256'), false);
      assertFlagState(save, [], ['story:sequel:cindy-truth', 'story:sequel:cindy-lied']);
      break;
    case 'hook-6-before-confession':
      assert.equal(questCompleted(save, 'quest-314'), true);
      assert.equal(questStatus(save, 'quest-315'), 'active');
      assertFlagState(save, ['story:sequel:cindy-truth'], [
        'story:sequel:cindy-lied',
        'story:sequel:confession-accepted',
        'story:sequel:confession-declined',
        'story:sequel:mirror-denied',
        'story:sequel:mirror-accepted',
        'story:sequel:mirror-submitted',
      ]);
      break;
    case 'hook-6-before-confession-cindy-lied':
      assert.equal(questCompleted(save, 'quest-314'), true);
      assert.equal(questStatus(save, 'quest-315'), 'active');
      assertFlagState(save, ['story:sequel:cindy-lied'], [
        'story:sequel:cindy-truth',
        'story:sequel:confession-accepted',
        'story:sequel:confession-declined',
        'story:sequel:mirror-denied',
        'story:sequel:mirror-accepted',
        'story:sequel:mirror-submitted',
      ]);
      break;
    case 'final-memory-before-last-memory':
      assert.equal(questCompleted(save, 'quest-439'), true);
      assert.equal(questCompleted(save, 'quest-440'), true);
      assert.equal(questCompleted(save, 'quest-441'), true);
      assert.equal(questCompleted(save, 'quest-482'), false);
      assert.equal(hasFlag(save, 'event-512'), false);
      assert.equal(hasFlag(save, 'event-518'), false);
      assert.equal(hasFlag(save, 'story:mem4:boss-3:done'), true);
      break;
    case 'mainline-complete-default':
      assertMainlineComplete(save);
      assertFlagState(save, DEFAULT_FLAGS, OPPOSITE_DEFAULT_FLAGS);
      break;
    case 'mainline-complete-rofi-bribed':
      assertMainlineComplete(save);
      assertFlagState(save, ['story:sequel:rofi-bribed'], ['story:sequel:rofi-threatened']);
      assertFlagState(
        save,
        DEFAULT_FLAGS.filter(flag => !flag.includes('rofi')),
        OPPOSITE_DEFAULT_FLAGS.filter(flag => !flag.includes('rofi')),
      );
      break;
    case 'mainline-complete-red-hat-killed':
      assertMainlineComplete(save);
      assertFlagState(save, ['story:sequel:red-hat-killed'], ['story:sequel:red-hat-spared']);
      break;
    case 'mainline-complete-bane-killed':
      assertMainlineComplete(save);
      assertFlagState(save, ['story:sequel:bane-killed'], ['story:sequel:bane-spared']);
      break;
    case 'mainline-complete-cindy-lied':
      assertMainlineComplete(save);
      assertFlagState(save, ['story:sequel:cindy-lied'], ['story:sequel:cindy-truth']);
      break;
    case 'mainline-complete-confession-declined':
      assertMainlineComplete(save);
      assertFlagState(save, ['story:sequel:confession-declined'], ['story:sequel:confession-accepted']);
      break;
    case 'mainline-complete-mirror-submitted':
      assertMainlineComplete(save);
      assertFlagState(save, ['story:sequel:mirror-submitted'], [
        'story:sequel:mirror-denied',
        'story:sequel:mirror-accepted',
      ]);
      break;
    case 'mainline-complete-purge-hidden':
      assertMainlineComplete(save);
      assertFlagState(save, ['story:sequel:purge-hidden'], ['story:sequel:purge-warned']);
      assertFlagState(
        save,
        DEFAULT_FLAGS.filter(flag => !flag.includes('purge')),
        OPPOSITE_DEFAULT_FLAGS.filter(flag => !flag.includes('purge')),
      );
      break;
    case 'mainline-complete-red-hat-and-bane-killed':
      assertMainlineComplete(save);
      assertFlagState(
        save,
        ['story:sequel:red-hat-killed', 'story:sequel:bane-killed'],
        ['story:sequel:red-hat-spared', 'story:sequel:bane-spared'],
      );
      assertFlagState(
        save,
        DEFAULT_FLAGS.filter(flag => !flag.includes('red-hat') && !flag.includes('bane')),
        OPPOSITE_DEFAULT_FLAGS.filter(flag => !flag.includes('red-hat') && !flag.includes('bane')),
      );
      break;
    case 'ending-dark-priority-low-bond':
    case 'ending-winter-priority-true-hard':
    case 'ending-winter-natural-low-bond':
    case 'ending-bittersweet-dark-six-no-side':
    case 'ending-bittersweet-humanity-four':
      assertEndingSaveContract(id, save);
      break;
  }
}