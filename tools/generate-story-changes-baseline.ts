import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Campaign, CampaignQuest } from '../src/domain/campaign.ts';
import { storyConditionReferences } from '../src/domain/story-condition.ts';
import type { StoryPlace } from '../src/domain/story-graph.ts';
import {
  COMPLETE_TEXT_WIRING,
  existingCompletionDialogues,
  walkPresentation,
} from './complete-text-wiring.ts';
import { QUEST_DIALOGUE_PACKS } from './quest-dialogue-packs/index.ts';
import type {
  BaselineBattleNameChange,
  BaselineDropChange,
  BaselineGoalSpec,
  BaselineHandoverSpec,
  BaselineMapSpawnRemoval,
  BaselineQuestChangeRecord,
  BaselineQuestStageState,
  BaselineRewardItemSpec,
  BaselineScriptDialogueDiff,
  StoryChangeCategory,
  StoryChangesBaselineMeta,
  StoryChangeTag,
  WorldMigrationRecord,
} from './warrior-viewer/story-changes-types.ts';

export const RAW_ORIGINAL_SHA = '7f5578b6';
export const PRE_OVERHAUL_SHA = '5e356d69';

const RETIRE_OFF_JOURNAL_SHA = '3d4ba7e8';
const EXPECTED_POST_V9_COUNT = 129;
const MAX_SAMPLE_COUNT = 2;
const MAX_SAMPLE_LENGTH = 56;
const INTERNAL_ID_LEAK_RE = /\b(?:quest-|event-|npc-|enemy-|story:|offer:|complete:|next:)/;

interface PostV9BatchSpec {
  readonly fromSha: string;
  readonly toSha: string;
  readonly category: Exclude<StoryChangeCategory, 'world-migration' | 'story-polish'>;
  readonly batchLabel: string;
  readonly splitFusion?: boolean;
  readonly typoQuestId?: string;
  readonly typoBatchLabel?: string;
}

const POST_V9_BATCHES: readonly PostV9BatchSpec[] = [
  {
    fromSha: PRE_OVERHAUL_SHA,
    toSha: '8dfd7686',
    category: 'main-overhaul',
    batchLabel: '主线 Phase 1（序章–第3章）',
  },
  {
    fromSha: '8dfd7686',
    toSha: '06f3d8f4',
    category: 'main-overhaul',
    batchLabel: '主线 Phase 2（第4–6章）',
  },
  {
    fromSha: '06f3d8f4',
    toSha: '2f0b27f7',
    category: 'main-overhaul',
    batchLabel: '主线 Phase 3（第7章）',
  },
  {
    fromSha: '2f0b27f7',
    toSha: 'a90f8be1',
    category: 'main-overhaul',
    batchLabel: '主线 Phase 4（第8章–终章）',
  },
  {
    fromSha: 'a90f8be1',
    toSha: '5feb7b18',
    category: 'memory-overhaul',
    batchLabel: '凯恩的记忆重构',
    typoQuestId: 'quest-372',
    typoBatchLabel: '凯恩的记忆 · 名称勘误',
  },
  {
    fromSha: '5feb7b18',
    toSha: '0d42be49',
    category: 'endgame-overhaul',
    batchLabel: '终局三组任务链重构',
  },
  {
    fromSha: '0d42be49',
    toSha: '4d4f9661',
    category: 'side-overhaul',
    batchLabel: '单次支线重构',
    splitFusion: true,
  },
];

const BATCH5_PRE_V9_ONLY_IDS = new Set<string>(['quest-301', 'quest-302', 'quest-304']);
const BATCH5_OVERHAULED_IDS = new Set<string>(['quest-303', 'quest-471', 'quest-278', 'quest-66']);

interface DropsFile {
  questItems?: Record<string, { item: string; threshold: number }[]>;
}

interface BattleFile {
  enemies: { id: string; name: string }[];
}

interface MapQuestSpawn {
  id?: string;
  quest?: string;
  item?: string;
}

interface MapFile {
  questItemSpawns?: MapQuestSpawn[];
}

interface PostV9Attribution {
  readonly category: Exclude<StoryChangeCategory, 'world-migration' | 'story-polish'>;
  readonly batchLabel: string;
  readonly isTypoOnly: boolean;
}

function readJsonAtGit<T>(rootDir: string, sha: string, relPath: string): T {
  const stdout = execFileSync('git', ['show', `${sha}:${relPath}`], {
    cwd: rootDir,
    maxBuffer: 64 * 1024 * 1024,
    encoding: 'utf8',
  });
  return JSON.parse(stdout) as T;
}

function readJsonOnDisk<T>(rootDir: string, relPath: string): T {
  return JSON.parse(fs.readFileSync(path.join(rootDir, relPath), 'utf8')) as T;
}

function listGitTreeNames(rootDir: string, sha: string, dirPath: string): Set<string> {
  const stdout = execFileSync('git', ['ls-tree', '--name-only', sha, `${dirPath}/`], {
    cwd: rootDir,
    maxBuffer: 8 * 1024 * 1024,
    encoding: 'utf8',
  });
  return new Set(
    stdout
      .split('\n')
      .map(line => line.trim())
      .filter(Boolean)
      .map(entry => path.posix.basename(entry)),
  );
}

function listChangedMapFiles(rootDir: string, sha: string): string[] {
  const stdout = execFileSync('git', ['diff', '--name-only', sha, '--', 'public/content/maps/'], {
    cwd: rootDir,
    maxBuffer: 8 * 1024 * 1024,
    encoding: 'utf8',
  });
  return stdout
    .split('\n')
    .map(line => line.trim())
    .filter(line => line.endsWith('.json'))
    .map(entry => path.posix.basename(entry))
    .sort();
}

function cleanDialogueSample(text: string): string {
  const cleaned = text
    .replace(/\$[A-Z]/g, '')
    .replace(/&[A-Z]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= MAX_SAMPLE_LENGTH) return cleaned;
  return `${cleaned.slice(0, MAX_SAMPLE_LENGTH - 1)}…`;
}

function scriptDialogueLines(campaign: Campaign, scriptName: string | null | undefined): string[] {
  if (!scriptName) return [];
  const script = campaign.scripts[scriptName];
  if (!script) return [];
  const lines: string[] = [];
  for (const node of script.nodes) {
    walkPresentation(node.presentation, action => {
      if (action.type === 'dialogue') lines.push(action.text);
    });
  }
  return lines;
}

function scriptHasEncounter(campaign: Campaign, scriptName: string | null | undefined): boolean {
  if (!scriptName) return false;
  const script = campaign.scripts[scriptName];
  if (!script) return false;
  return script.nodes.some(
    node =>
      node.exit.type === 'waitEncounter'
      || node.commands.some(cmd => cmd.type === 'encounter'),
  );
}

function scriptHasChoice(campaign: Campaign, scriptName: string | null | undefined): boolean {
  if (!scriptName) return false;
  const script = campaign.scripts[scriptName];
  if (!script) return false;
  return script.nodes.some(
    node =>
      node.exit.type === 'choice'
      || node.presentation.some(action => action.type === 'choice'),
  );
}

function extractActiveMaps(place: StoryPlace | undefined): string[] {
  if (!place) return [];
  if (place.type === 'fixed') return [place.map];
  if (place.type === 'alternatives') {
    const seen = new Set<string>();
    const maps: string[] = [];
    for (const spot of place.spots) {
      if (!seen.has(spot.map)) {
        seen.add(spot.map);
        maps.push(spot.map);
      }
    }
    return maps;
  }
  return [];
}

function buildStageState(campaign: Campaign, quest: CampaignQuest): BaselineQuestStageState {
  const goals: BaselineGoalSpec[] = quest.goals.map(goal => ({
    kind: goal.kind,
    target: goal.target,
    quantity: goal.quantity,
    label: goal.label ?? '',
  }));
  const handoverItems: BaselineHandoverSpec[] = (quest.handoverItems ?? []).map(entry =>
    entry.removal === 'all-matching'
      ? { item: entry.item, allMatching: true }
      : { item: entry.item, quantity: entry.quantity },
  );
  const rewardItems: BaselineRewardItemSpec[] = (quest.rewards?.items ?? []).map(entry =>
    entry.classIds?.length
      ? { item: entry.item, quantity: entry.quantity, classIds: [...entry.classIds] }
      : { item: entry.item, quantity: entry.quantity },
  );
  const offerLines = scriptDialogueLines(campaign, quest.offerScript);
  const completeLines = scriptDialogueLines(campaign, quest.completeScript);
  const state: BaselineQuestStageState = {
    completion: quest.completion,
    goals,
    handoverItems,
    activeMaps: extractActiveMaps(quest.places?.active),
    description: quest.description,
    ...(quest.completeText !== undefined ? { completeText: quest.completeText } : {}),
    hasOfferScript: Boolean(quest.offerScript && campaign.scripts[quest.offerScript]),
    hasCompleteScript: Boolean(quest.completeScript && campaign.scripts[quest.completeScript]),
    offerDialogueCount: offerLines.length,
    completeDialogueCount: completeLines.length,
    targetChangesCount: quest.targetChanges?.length ?? 0,
    rewardExp: quest.rewards?.experience ?? 0,
    rewardMoney: quest.rewards?.money ?? 0,
    rewardItems,
  };
  return state;
}

function sameJson(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function arraysEqual(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((value, idx) => value === right[idx]);
}

function pickChangedSamples(
  source: readonly string[],
  other: readonly string[],
): readonly string[] | undefined {
  if (!source.length) return undefined;
  const otherSet = new Set(other);
  const distinct = source.filter(line => !otherSet.has(line));
  if (!distinct.length) return undefined;
  const picked = distinct.map(cleanDialogueSample).filter(Boolean);
  const unique: string[] = [];
  for (const sample of picked) {
    if (!unique.includes(sample)) unique.push(sample);
    if (unique.length >= MAX_SAMPLE_COUNT) break;
  }
  return unique.length ? unique : undefined;
}

function isPureCompleteTextAddition(
  beforeLines: readonly string[],
  afterLines: readonly string[],
  completeText: string | undefined,
): boolean {
  if (!completeText || afterLines.length <= beforeLines.length) return false;
  const beforeSet = new Set(beforeLines);
  const afterSet = new Set(afterLines);
  for (const line of beforeLines) {
    if (!afterSet.has(line)) return false;
  }
  const added = afterLines.filter(line => !beforeSet.has(line));
  return added.length > 0 && added.every(line => line === completeText);
}

function countNarrationActions(campaign: Campaign): { screen: number; narration: number } {
  let screen = 0;
  let narration = 0;
  for (const script of Object.values(campaign.scripts)) {
    for (const node of script.nodes) {
      walkPresentation(node.presentation, action => {
        if (action.type === 'dialogue') {
          if (action.presentation === 'screen') screen++;
          else if (action.presentation === 'narration') narration++;
        }
      });
    }
  }
  return { screen, narration };
}

function assertNoInternalIdLeak(context: string, texts: readonly string[]): void {
  for (const text of texts) {
    if (INTERNAL_ID_LEAK_RE.test(text)) {
      throw new Error(`展示文案泄露内部 ID（${context}）：${text}`);
    }
  }
}

function computePostV9Map(rootDir: string, headQuestIds: ReadonlySet<string>): Map<string, PostV9Attribution> {
  const result = new Map<string, PostV9Attribution>();
  const cache = new Map<string, Campaign>();
  const loadCampaign = (sha: string): Campaign => {
    const cached = cache.get(sha);
    if (cached) return cached;
    const loaded = readJsonAtGit<Campaign>(rootDir, sha, 'public/content/campaign.json');
    cache.set(sha, loaded);
    return loaded;
  };

  for (const batch of POST_V9_BATCHES) {
    const before = loadCampaign(batch.fromSha);
    const after = loadCampaign(batch.toSha);
    const beforeQuests = new Map(before.quests.map(q => [q.id, q]));
    const changedQuestObjects = new Set<string>();

    for (const quest of after.quests) {
      if (!headQuestIds.has(quest.id)) continue;
      const prev = beforeQuests.get(quest.id);
      if (!prev || !sameJson(prev, quest)) {
        changedQuestObjects.add(quest.id);
      }
    }

    const scriptOnlyQuests = new Set<string>();
    for (const [scriptId, script] of Object.entries(after.scripts)) {
      const prev = before.scripts[scriptId];
      if (!prev || !sameJson(prev, script)) {
        const match = scriptId.match(/^(?:offer|complete):(.+)$/);
        if (match && headQuestIds.has(match[1]) && !changedQuestObjects.has(match[1])) {
          scriptOnlyQuests.add(match[1]);
        }
      }
    }

    for (const questId of changedQuestObjects) {
      if (result.has(questId)) {
        throw new Error(`post-v9 任务归属冲突：${questId}`);
      }
      const isTypoOnly = batch.typoQuestId === questId;
      result.set(questId, {
        category: batch.category,
        batchLabel: isTypoOnly && batch.typoBatchLabel ? batch.typoBatchLabel : batch.batchLabel,
        isTypoOnly,
      });
    }

    for (const questId of scriptOnlyQuests) {
      if (result.has(questId)) {
        throw new Error(`post-v9 脚本任务归属冲突：${questId}`);
      }
      if (batch.splitFusion) {
        result.set(questId, {
          category: 'fusion-polish',
          batchLabel: '融合器支线台词润色',
          isTypoOnly: false,
        });
      } else {
        result.set(questId, {
          category: batch.category,
          batchLabel: batch.batchLabel,
          isTypoOnly: false,
        });
      }
    }
  }

  if (result.size !== EXPECTED_POST_V9_COUNT) {
    throw new Error(`post-v9 任务数量断言失败：期望 ${EXPECTED_POST_V9_COUNT}，实际 ${result.size}`);
  }
  return result;
}

function computeEnemyRuleAttribution(
  pre: Campaign,
  head: Campaign,
  postV9Map: ReadonlyMap<string, PostV9Attribution>,
): { counts: Map<string, number>; totalChanged: number } {
  const preMap = new Map((pre.enemyRules ?? []).map(rule => [rule.id, rule]));
  const headEvents = new Map(head.events.map(event => [event.id, event]));
  const counts = new Map<string, number>();
  let totalChanged = 0;

  for (const rule of head.enemyRules ?? []) {
    const prev = preMap.get(rule.id);
    if (prev && sameJson(prev, rule)) continue;
    totalChanged++;
    const refs = storyConditionReferences(rule.condition);
    const owners = new Set<string>(refs.quests);
    for (const eventId of refs.events) {
      const event = headEvents.get(eventId);
      if (!event) continue;
      for (const qid of event.questIds ?? []) owners.add(qid);
      for (const qid of event.storyQuestIds ?? []) owners.add(qid);
    }
    const matched = [...owners].filter(qid => postV9Map.has(qid));
    if (!matched.length) {
      throw new Error(`未归属的 enemyRule 变更：${rule.id}`);
    }
    for (const qid of matched) {
      counts.set(qid, (counts.get(qid) ?? 0) + 1);
    }
  }
  return { counts, totalChanged };
}

function computeDropAttribution(
  rootDir: string,
  raw: Campaign,
  pre: Campaign,
  head: Campaign,
  headQuestMap: ReadonlyMap<string, CampaignQuest>,
): { byQuest: Map<string, BaselineDropChange[]>; totalDiffs: number } {
  const preDrops = readJsonAtGit<DropsFile>(rootDir, PRE_OVERHAUL_SHA, 'public/content/drops.json');
  const headDrops = readJsonOnDisk<DropsFile>(rootDir, 'public/content/drops.json');
  const preQI = preDrops.questItems ?? {};
  const headQI = headDrops.questItems ?? {};

  const itemToQuests = new Map<string, Set<string>>();
  for (const quest of [...raw.quests, ...pre.quests, ...head.quests]) {
    if (!headQuestMap.has(quest.id)) continue;
    for (const goal of quest.goals) {
      if (goal.kind !== 'item') continue;
      let set = itemToQuests.get(goal.target);
      if (!set) {
        set = new Set<string>();
        itemToQuests.set(goal.target, set);
      }
      set.add(quest.id);
    }
  }

  const byQuest = new Map<string, BaselineDropChange[]>();
  let totalDiffs = 0;
  const enemyIds = [...new Set([...Object.keys(preQI), ...Object.keys(headQI)])].sort();
  for (const enemyId of enemyIds) {
    const beforeList = preQI[enemyId] ?? [];
    const afterList = headQI[enemyId] ?? [];
    const beforeMap = new Map(beforeList.map(entry => [entry.item, entry.threshold]));
    const afterMap = new Map(afterList.map(entry => [entry.item, entry.threshold]));
    const itemIds = [...new Set([...beforeMap.keys(), ...afterMap.keys()])].sort();
    for (const itemId of itemIds) {
      const beforeThreshold = beforeMap.get(itemId) ?? null;
      const afterThreshold = afterMap.get(itemId);
      if (beforeThreshold === (afterThreshold ?? null)) continue;
      if (afterThreshold === undefined) {
        throw new Error(`意外的任务道具掉落删除：${enemyId} / ${itemId}`);
      }
      totalDiffs++;
      const owners = [...(itemToQuests.get(itemId) ?? [])].sort();
      if (!owners.length) {
        throw new Error(`未归属的任务道具掉落变更：${enemyId} / ${itemId}`);
      }
      const change: BaselineDropChange = { enemyId, itemId, beforeThreshold, afterThreshold };
      for (const qid of owners) {
        const list = byQuest.get(qid) ?? [];
        list.push(change);
        byQuest.set(qid, list);
      }
    }
  }

  for (const list of byQuest.values()) {
    list.sort((a, b) => a.itemId.localeCompare(b.itemId) || a.enemyId.localeCompare(b.enemyId));
  }
  return { byQuest, totalDiffs };
}

function computeBattleNameAttribution(
  rootDir: string,
  raw: Campaign,
  head: Campaign,
  headQuestMap: ReadonlyMap<string, CampaignQuest>,
): Map<string, BaselineBattleNameChange[]> {
  const preBattle = readJsonAtGit<BattleFile>(rootDir, PRE_OVERHAUL_SHA, 'public/content/battle.json');
  const headBattle = readJsonOnDisk<BattleFile>(rootDir, 'public/content/battle.json');
  const preNames = new Map(preBattle.enemies.map(enemy => [enemy.id, enemy.name]));

  const enemyToQuests = new Map<string, Set<string>>();
  for (const quest of [...raw.quests, ...head.quests]) {
    if (!headQuestMap.has(quest.id)) continue;
    for (const goal of quest.goals) {
      if (goal.kind !== 'defeat') continue;
      let set = enemyToQuests.get(goal.target);
      if (!set) {
        set = new Set<string>();
        enemyToQuests.set(goal.target, set);
      }
      set.add(quest.id);
    }
  }

  const byQuest = new Map<string, BaselineBattleNameChange[]>();
  for (const enemy of headBattle.enemies) {
    const beforeName = preNames.get(enemy.id);
    if (!beforeName || beforeName === enemy.name) continue;
    const owners = [...(enemyToQuests.get(enemy.id) ?? [])].sort();
    if (!owners.length) {
      throw new Error(`未归属的敌人名称修正：${enemy.id}`);
    }
    const change: BaselineBattleNameChange = {
      enemyId: enemy.id,
      beforeName,
      afterName: enemy.name,
    };
    for (const qid of owners) {
      const list = byQuest.get(qid) ?? [];
      list.push(change);
      byQuest.set(qid, list);
    }
  }
  return byQuest;
}

function computeMapSpawnRemovals(
  rootDir: string,
  headQuestMap: ReadonlyMap<string, CampaignQuest>,
): Map<string, BaselineMapSpawnRemoval[]> {
  const preMapFiles = listGitTreeNames(rootDir, PRE_OVERHAUL_SHA, 'public/content/maps');
  const currentMapDir = path.join(rootDir, 'public/content/maps');
  const changedMapFiles = listChangedMapFiles(rootDir, PRE_OVERHAUL_SHA).filter(
    name => preMapFiles.has(name) && fs.existsSync(path.join(currentMapDir, name)),
  );

  const byQuest = new Map<string, BaselineMapSpawnRemoval[]>();
  for (const fileName of changedMapFiles) {
    const relPath = `public/content/maps/${fileName}`;
    const beforeMap = readJsonAtGit<MapFile>(rootDir, PRE_OVERHAUL_SHA, relPath);
    const afterMap = readJsonOnDisk<MapFile>(rootDir, relPath);
    const beforeSpawns = beforeMap.questItemSpawns ?? [];
    const afterSpawns = afterMap.questItemSpawns ?? [];
    if (!beforeSpawns.length || sameJson(beforeSpawns, afterSpawns)) continue;

    const afterKeys = new Set(afterSpawns.map(entry => JSON.stringify(entry)));
    const mapId = fileName.replace(/\.json$/, '');
    const grouped = new Map<string, { questId: string; itemId: string; count: number }>();

    for (const spawn of beforeSpawns) {
      if (afterKeys.has(JSON.stringify(spawn))) continue;
      if (!spawn.quest || !spawn.item || !headQuestMap.has(spawn.quest)) {
        throw new Error(`未归属的地图任务道具刷点移除：${fileName} (${JSON.stringify(spawn)})`);
      }
      const key = `${spawn.quest}|${spawn.item}`;
      const existing = grouped.get(key);
      if (existing) existing.count++;
      else grouped.set(key, { questId: spawn.quest, itemId: spawn.item, count: 1 });
    }

    for (const entry of grouped.values()) {
      const list = byQuest.get(entry.questId) ?? [];
      list.push({ mapId, itemId: entry.itemId, count: entry.count });
      byQuest.set(entry.questId, list);
    }
  }

  for (const list of byQuest.values()) {
    list.sort((a, b) => a.mapId.localeCompare(b.mapId) || a.itemId.localeCompare(b.itemId));
  }
  return byQuest;
}

function resolveCompleteTextStatus(
  raw: Campaign,
  head: Campaign,
  rawQuest: CampaignQuest,
  headQuest: CampaignQuest,
): BaselineQuestChangeRecord['completeTextStatus'] {
  const rawCt = rawQuest.completeText;
  const headCt = headQuest.completeText;
  const mode = COMPLETE_TEXT_WIRING[headQuest.id]?.mode;
  if (!rawCt && !headCt) return 'none';
  if (rawCt && !headCt) {
    return mode === 'drop-covered' ? 'rewritten' : 'removed';
  }
  if (rawCt && headCt && rawCt !== headCt) return 'rewritten';
  if (rawCt && headCt && rawCt === headCt) {
    const rawInDlg = existingCompletionDialogues(raw, rawQuest).includes(rawCt);
    const headInDlg = existingCompletionDialogues(head, headQuest).includes(headCt);
    if (!rawInDlg && headInDlg) return 'wired';
    return 'unchanged';
  }
  return 'rewritten';
}

function buildWorldMigrations(
  rootDir: string,
  raw: Campaign,
  pre: Campaign,
  head: Campaign,
): readonly WorldMigrationRecord[] {
  const beforeRetire = readJsonAtGit<Campaign>(
    rootDir,
    `${RETIRE_OFF_JOURNAL_SHA}~1`,
    'public/content/campaign.json',
  );
  const afterRetire = readJsonAtGit<Campaign>(
    rootDir,
    RETIRE_OFF_JOURNAL_SHA,
    'public/content/campaign.json',
  );
  const offJournalRetiredCount = beforeRetire.quests.length - afterRetire.quests.length;
  const earlierPrunedCount = raw.quests.length - beforeRetire.quests.length;
  const worldEventCount = head.events.filter(event => event.storyRole === 'world').length;
  const exileEvents = head.events.filter(
    event =>
      event.storyRole === 'world'
      && (event.map === 'land-of-exile-6-d87a215d' || event.map === 'land-of-exile-7-78b5df46'),
  );
  const itemDropRuleCount = (head.itemDropRules ?? []).length;
  const rawNarr = countNarrationActions(raw);
  const preNarr = countNarrationActions(pre);
  const headNarr = countNarrationActions(head);
  const preExitRules = (pre.exitRules ?? []).length;
  const headExitRules = (head.exitRules ?? []).length;
  const challengeExitRuleCount = headExitRules - preExitRules;
  const banditSwitchEvents = head.events
    .filter(event => event.id.startsWith('event-bandit-switch-'))
    .map(event => event.id)
    .sort();

  const records: WorldMigrationRecord[] = [
    {
      key: 'off-journal-retirement',
      title: '日志外隐藏任务全面退役与世界事件化',
      batchLabel: '世界机制与演出体系迁移',
      tags: ['world-mechanism', 'gameplay-overhaul'],
      originalSummary: `原版战役共登记 ${raw.quests.length} 条任务记录，其中 ${offJournalRetiredCount} 条是不进入任务日志的隐藏伪任务（另有 ${earlierPrunedCount} 条未接入废案），用来驱动封门、开关、跨层传送与阶段标记。`,
      currentSummary: `正式任务统一收束为 ${head.quests.length} 条（100% 在任务日志可见），隐藏伪任务全部退役，世界级逻辑改由 ${worldEventCount} 条独立世界事件、剧情标记与声明式规则承接。`,
      originalPoints: [
        `原版共有 ${raw.quests.length} 条任务定义，含 ${offJournalRetiredCount} 条不显示在日志里的隐藏任务与 ${earlierPrunedCount} 条早期未接入废案`,
        '开关门禁、记忆之门传送、终局过场与特殊掉落都借壳隐藏任务流转，难以排查且容易残留意料之外的进度状态',
      ],
      currentPoints: [
        `全部 ${offJournalRetiredCount} 条日志外隐藏任务退役，正式任务精简为 ${head.quests.length} 条（主线与支线口径一致）`,
        `归并出 ${worldEventCount} 条独立世界事件（按 9 个世界剧情组管理），并补齐声明式掉落规则与世界状态标记`,
      ],
      relatedQuestIds: ['quest-78', 'quest-197'],
      relatedWorldGroupKeys: ['memory-hub', 'world-misc', 'epilogue'],
      relatedEventIds: ['event-quest-198-well', ...banditSwitchEvents],
    },
    {
      key: 'exile-doors-and-keys',
      title: '流放之地 6–7 层封门机关与钥匙掉落迁移',
      batchLabel: '世界机制与演出体系迁移',
      tags: ['world-mechanism', 'dialogue-added'],
      originalSummary: '原版流放之地 6 层三扇封门钥匙与 7 层未知开关依赖多条日志外隐藏任务联动控制，开锁与扳动开关时缺少清晰的现场反馈文案。',
      currentSummary: `改由 ${exileEvents.length} 条独立世界事件配合 ${itemDropRuleCount} 条声明式任务道具掉落规则直接驱动，并补齐开锁与正确开关咬合时的现场旁白反馈。`,
      originalPoints: [
        '流放之地 6 层三把封门钥匙靠隐藏任务状态判定掉落，7 层四个开关由隐藏任务计数推进',
        '打开封门或扳动正确开关后缺少可读反馈，玩家难以判断机关是否生效',
      ],
      currentPoints: [
        `统一迁移为流放之地 6–7 层 ${exileEvents.length} 条独立世界事件与 ${itemDropRuleCount} 条声明式钥匙掉落规则`,
        '为三扇封门开锁与 7 层正确开关补充底部系统旁白和凯恩确认台词，反馈直观清晰',
      ],
      relatedQuestIds: [],
      relatedWorldGroupKeys: ['exile-doors'],
      relatedEventIds: exileEvents.map(event => event.id).sort(),
    },
    {
      key: 'bandit-and-well-switches',
      title: '塔卡尔水井与红巾盗贼团地下室四机关原生事件化',
      batchLabel: '世界机制与演出体系迁移',
      tags: ['world-mechanism', 'presentation-beat'],
      originalSummary: '原版塔卡尔森林水井交互与红巾盗贼团地下室四个机关开关各自挂在独立的日志外隐藏任务下，与主线状态割裂且缺乏机关声效文案。',
      currentSummary: `水井与地下室 ${banditSwitchEvents.length} 处开关全部改为直接归属对应主线的近身交互事件，并在每次扳动开关后给出机关咬合旁白。`,
      originalPoints: [
        '塔卡尔森林水井原本是一条隐藏任务，与主线「毒气弥漫的水井」分两条状态轨推进',
        `红巾盗贼团地下室 ${banditSwitchEvents.length} 个开关原本用隐藏任务记录触发，缺乏交互提示`,
      ],
      currentPoints: [
        '塔卡尔森林水井改为原生近身交互事件，直接衔接主线水井调查与投药推进',
        `红巾盗贼团地下室 ${banditSwitchEvents.length} 个开关拆为独立近身事件，扳动即播放「地下深处传来机关咬合声」旁白`,
      ],
      relatedQuestIds: ['quest-78', 'quest-197'],
      relatedWorldGroupKeys: ['world-misc'],
      relatedEventIds: ['event-quest-198-well', ...banditSwitchEvents],
    },
    {
      key: 'lit-narration-migration',
      title: '亮地图底部系统旁白体系迁移',
      batchLabel: '世界机制与演出体系迁移',
      tags: ['presentation-beat', 'world-mechanism'],
      originalSummary: `原版全战役只有全屏黑幕字幕（共 ${rawNarr.screen} 处，底部系统旁白 0 处），即使处于亮地图交互与场景提示阶段也会将整屏切黑。`,
      currentSummary: `引入底部系统旁白能力，黑幕字幕精简至 ${headNarr.screen} 处（仅保留真正黑幕转场），全战役累计 ${headNarr.narration} 处亮地图环境提示与交互反馈统一使用底部系统旁白框。`,
      originalPoints: [
        `原版共 ${rawNarr.screen} 处黑幕字幕、${rawNarr.narration} 处底部系统旁白，开锁/祭坛/调查提示也会打断画面切黑`,
        '物品交付物或环境物件的完成台词无法自然衔接在当前亮地图场景中',
      ],
      currentPoints: [
        `重构前先完成首批亮地图旁白迁移（黑幕 ${rawNarr.screen} → ${preNarr.screen} 处，底部系统旁白 0 → ${preNarr.narration} 处）`,
        `叠加后续主支线重构新增的现场环境反馈，当前共 ${headNarr.narration} 处底部系统旁白与 ${headNarr.screen} 处黑幕字幕`,
      ],
      relatedQuestIds: [],
      relatedWorldGroupKeys: ['epilogue', 'exile-doors', 'world-misc'],
      relatedEventIds: [],
    },
    {
      key: 'challenge-mode-exits',
      title: '通关后自在探索：43 张覆盖地图与 49 扇新出口',
      batchLabel: '世界机制与演出体系迁移',
      tags: ['world-mechanism'],
      originalSummary: `原版全图仅有 ${preExitRules} 条剧情门控出口，主线通关后大量区域仍保持封闭或单向通行，无法顺畅串联全大陆探索。`,
      currentSummary: `在原版地图之上补绘 43 张挑战模式覆盖贴图并新增 ${challengeExitRuleCount} 扇受主线全通门控的新出口（出口门控规则增至 ${headExitRules} 条），通关后开放全图自在探索。`,
      originalPoints: [
        `原版仅存在 ${preExitRules} 条出口条件规则，许多章节地图之间缺少互通通道`,
        '通关后重访旧区域需要频繁绕路或受原剧情单向门限制',
      ],
      currentPoints: [
        `基于原版瓦片重绘 43 张覆盖地图并接入 ${challengeExitRuleCount} 扇新出口（总出口规则 ${preExitRules} → ${headExitRules} 条）`,
        '所有新出口统一受主线通关状态门控，不影响正常流程节奏，可在地图连接工作台逐一预览',
      ],
      relatedQuestIds: [],
      relatedWorldGroupKeys: ['epilogue', 'memory-hub'],
      relatedEventIds: [],
      externalLink: {
        href: 'challenge.html',
        label: '前往地图连接工作台查看 49 扇新出口',
      },
    },
  ];

  for (const record of records) {
    assertNoInternalIdLeak(`world-migration:${record.key}`, [
      record.title,
      record.batchLabel,
      record.originalSummary,
      record.currentSummary,
      ...record.originalPoints,
      ...record.currentPoints,
      ...(record.externalLink ? [record.externalLink.label] : []),
    ]);
  }
  return records;
}

export interface GeneratedStoryChangesData {
  readonly meta: StoryChangesBaselineMeta;
  readonly records: readonly BaselineQuestChangeRecord[];
  readonly worldMigrations: readonly WorldMigrationRecord[];
  readonly stats: {
    readonly postByCategory: Readonly<Record<string, number>>;
    readonly preOnlyRichCount: number;
    readonly preOnlyCtCount: number;
    readonly enemyRulesAttributed: number;
    readonly dropChangesTotal: number;
  };
}

export function generateStoryChangesBaseline(rootDir: string): GeneratedStoryChangesData {
  const raw = readJsonAtGit<Campaign>(rootDir, RAW_ORIGINAL_SHA, 'public/content/campaign.json');
  const pre = readJsonAtGit<Campaign>(rootDir, PRE_OVERHAUL_SHA, 'public/content/campaign.json');
  const head = readJsonOnDisk<Campaign>(rootDir, 'public/content/campaign.json');

  const rawQuestMap = new Map(raw.quests.map(q => [q.id, q]));
  const preQuestMap = new Map(pre.quests.map(q => [q.id, q]));
  const headQuestMap = new Map(head.quests.map(q => [q.id, q]));
  const headQuestIds = new Set(headQuestMap.keys());

  const postV9Map = computePostV9Map(rootDir, headQuestIds);
  const { counts: enemyRuleCounts, totalChanged: enemyRulesAttributed } =
    computeEnemyRuleAttribution(pre, head, postV9Map);
  const { byQuest: dropsByQuest, totalDiffs: dropChangesTotal } = computeDropAttribution(
    rootDir,
    raw,
    pre,
    head,
    headQuestMap,
  );
  const battleNamesByQuest = computeBattleNameAttribution(rootDir, raw, head, headQuestMap);
  const mapSpawnsByQuest = computeMapSpawnRemovals(rootDir, headQuestMap);

  const packQuestIds = new Set(QUEST_DIALOGUE_PACKS.map(entry => entry.questId));
  const rawEventMap = new Map(raw.events.map(event => [event.id, event]));
  const preEventMap = new Map(pre.events.map(event => [event.id, event]));

  // Pre-scan event diffs for pre-v9-only primary owner attribution
  const preV9EventDiffsByQuest = new Map<string, { eventId: string; added: boolean; nonCt: boolean; hasTextChange: boolean }[]>();
  for (const event of pre.events) {
    if (event.storyRole === 'world') continue;
    const isAdded = !rawEventMap.has(event.id);
    const rawLines = scriptDialogueLines(raw, event.script);
    const preLines = scriptDialogueLines(pre, event.script);
    const linesChanged = !arraysEqual(rawLines, preLines);
    if (!isAdded && !linesChanged) continue;
    const primary = event.questIds?.[0] ?? event.storyQuestIds?.[0];
    if (!primary || !headQuestMap.has(primary) || postV9Map.has(primary)) continue;
    const rawQuest = rawQuestMap.get(primary);
    const pureCt = !isAdded && isPureCompleteTextAddition(rawLines, preLines, rawQuest?.completeText);
    const list = preV9EventDiffsByQuest.get(primary) ?? [];
    list.push({ eventId: event.id, added: isAdded, nonCt: isAdded || !pureCt, hasTextChange: linesChanged });
    preV9EventDiffsByQuest.set(primary, list);
  }

  // First pass: decide which quests are included in the baseline
  interface QuestClassification {
    readonly questId: string;
    readonly category: Exclude<StoryChangeCategory, 'world-migration'>;
    readonly batchLabel: string;
    readonly overhaulStage: 'post-v9' | 'pre-v9-only';
    readonly completeTextOnly: boolean;
    readonly completeTextStatus: BaselineQuestChangeRecord['completeTextStatus'];
    readonly rewardChanged: boolean;
    readonly isTypoOnly: boolean;
    readonly hasPreV9NonCtBeat: boolean;
    readonly hasTextOrGoalFix: boolean;
  }

  const classifications = new Map<string, QuestClassification>();
  for (const headQuest of head.quests) {
    const rawQuest = rawQuestMap.get(headQuest.id);
    if (!rawQuest) {
      throw new Error(`找不到原版任务定义：${headQuest.id}`);
    }
    const completeTextStatus = resolveCompleteTextStatus(raw, head, rawQuest, headQuest);
    const rewardChanged = !sameJson(rawQuest.rewards, headQuest.rewards);
    const titleChanged = rawQuest.title !== headQuest.title;
    const descChanged = rawQuest.description !== headQuest.description;
    const goalsChanged = !sameJson(rawQuest.goals, headQuest.goals);
    const hasTextOrGoalFix = titleChanged || descChanged || goalsChanged;

    const postAttr = postV9Map.get(headQuest.id);
    if (postAttr) {
      classifications.set(headQuest.id, {
        questId: headQuest.id,
        category: postAttr.category,
        batchLabel: postAttr.batchLabel,
        overhaulStage: 'post-v9',
        completeTextOnly: false,
        completeTextStatus,
        rewardChanged,
        isTypoOnly: postAttr.isTypoOnly,
        hasPreV9NonCtBeat: false,
        hasTextOrGoalFix,
      });
      continue;
    }

    // Pre-v9-only candidate evaluation (raw vs head)
    const isBatch5 = BATCH5_PRE_V9_ONLY_IDS.has(headQuest.id);
    const isPack = packQuestIds.has(headQuest.id);
    const rawOffLines = scriptDialogueLines(raw, `offer:${headQuest.id}`);
    const headOffLines = scriptDialogueLines(head, `offer:${headQuest.id}`);
    const offChanged = !arraysEqual(rawOffLines, headOffLines);

    const rawCompLines = scriptDialogueLines(raw, `complete:${headQuest.id}`);
    const headCompLines = scriptDialogueLines(head, `complete:${headQuest.id}`);
    const compChanged = !arraysEqual(rawCompLines, headCompLines);
    const compPureCt = compChanged && isPureCompleteTextAddition(rawCompLines, headCompLines, rawQuest.completeText);

    const preEvents = preV9EventDiffsByQuest.get(headQuest.id) ?? [];
    const hasNonCtEvent = preEvents.some(entry => entry.nonCt);
    const hasPreV9NonCtBeat = offChanged || (compChanged && !compPureCt) || hasNonCtEvent;

    // Exclude pure drop-title no-ops (no gameplay/reward/dialogue/text/completeText-wiring change)
    const ctChangedMeaningfully = completeTextStatus === 'wired' || completeTextStatus === 'rewritten';
    if (!isBatch5 && !isPack && !hasPreV9NonCtBeat && !hasTextOrGoalFix && !rewardChanged && !ctChangedMeaningfully) {
      continue;
    }

    const completeTextOnly =
      !isBatch5
      && !isPack
      && !hasPreV9NonCtBeat
      && !hasTextOrGoalFix
      && !rewardChanged
      && completeTextStatus === 'wired';

    let batchLabel: string;
    if (isBatch5) {
      batchLabel = '支线第 5 批重制';
    } else if (isPack) {
      batchLabel = '任务对白补齐';
    } else if (hasPreV9NonCtBeat) {
      batchLabel = headQuest.id === 'cardinal-summons' ? '文本勘误与奖励调整' : '主线节拍与过场润色';
    } else if (hasTextOrGoalFix || rewardChanged || completeTextStatus === 'rewritten') {
      batchLabel = '文本勘误与奖励调整';
    } else {
      batchLabel = '完成台词接入交付';
    }

    classifications.set(headQuest.id, {
      questId: headQuest.id,
      category: 'story-polish',
      batchLabel,
      overhaulStage: 'pre-v9-only',
      completeTextOnly,
      completeTextStatus,
      rewardChanged,
      isTypoOnly: false,
      hasPreV9NonCtBeat,
      hasTextOrGoalFix,
    });
  }

  // Second pass: attribute events & scriptDiffs strictly to included quests (no double-counting untouched neighbors)
  const addedEventsByQuest = new Map<string, Set<string>>();
  const modifiedEventsByQuest = new Map<string, Set<string>>();
  const scriptDiffsByQuest = new Map<string, Map<string, BaselineScriptDialogueDiff>>();

  const addToSetMap = (map: Map<string, Set<string>>, key: string, value: string): void => {
    let set = map.get(key);
    if (!set) {
      set = new Set<string>();
      map.set(key, set);
    }
    set.add(value);
  };

  const addScriptDiff = (questId: string, diff: BaselineScriptDialogueDiff): void => {
    let map = scriptDiffsByQuest.get(questId);
    if (!map) {
      map = new Map<string, BaselineScriptDialogueDiff>();
      scriptDiffsByQuest.set(questId, map);
    }
    map.set(diff.scriptName, diff);
  };

  const buildScriptDiff = (
    scriptName: string,
    role: BaselineScriptDialogueDiff['role'],
    completeTextOnly: boolean,
  ): BaselineScriptDialogueDiff | null => {
    const rawExists = Boolean(raw.scripts[scriptName]);
    const headExists = Boolean(head.scripts[scriptName]);
    const beforeLines = scriptDialogueLines(raw, scriptName);
    const afterLines = scriptDialogueLines(head, scriptName);
    const dialogueChanged = !arraysEqual(beforeLines, afterLines);
    const addedEncounterOrChoice =
      (!scriptHasEncounter(raw, scriptName) && scriptHasEncounter(head, scriptName))
      || (!scriptHasChoice(raw, scriptName) && scriptHasChoice(head, scriptName));

    if (!rawExists && headExists) {
      if (!afterLines.length && !addedEncounterOrChoice) return null;
      return {
        scriptName,
        role,
        changeKind: 'added',
        beforeLines: 0,
        afterLines: afterLines.length,
      };
    }
    if (rawExists && !headExists) {
      if (!beforeLines.length) return null;
      return {
        scriptName,
        role,
        changeKind: 'removed',
        beforeLines: beforeLines.length,
        afterLines: 0,
      };
    }
    if (!dialogueChanged && !addedEncounterOrChoice) return null;
    if (completeTextOnly) {
      return {
        scriptName,
        role,
        changeKind: 'modified',
        beforeLines: beforeLines.length,
        afterLines: afterLines.length,
      };
    }
    const beforeSamples = pickChangedSamples(beforeLines, afterLines);
    const afterSamples = pickChangedSamples(afterLines, beforeLines);
    return {
      scriptName,
      role,
      changeKind: 'modified',
      beforeLines: beforeLines.length,
      afterLines: afterLines.length,
      ...(beforeSamples ? { beforeSamples } : {}),
      ...(afterSamples ? { afterSamples } : {}),
    };
  };

  // Attribute offer:*, complete:*, next:*:* scripts
  const allScriptNames = [...new Set([...Object.keys(raw.scripts), ...Object.keys(head.scripts)])].sort();
  for (const scriptName of allScriptNames) {
    const offerMatch = scriptName.match(/^offer:(.+)$/);
    if (offerMatch) {
      const qid = offerMatch[1];
      const cls = classifications.get(qid);
      if (!cls) continue;
      const diff = buildScriptDiff(scriptName, 'offer', cls.completeTextOnly);
      if (diff) addScriptDiff(qid, diff);
      continue;
    }
    const completeMatch = scriptName.match(/^complete:(.+)$/);
    if (completeMatch) {
      const qid = completeMatch[1];
      const cls = classifications.get(qid);
      if (!cls) continue;
      const diff = buildScriptDiff(scriptName, 'complete', cls.completeTextOnly);
      if (diff) addScriptDiff(qid, diff);
      continue;
    }
    const nextMatch = scriptName.match(/^next:([^:]+):([^:]+)$/);
    if (nextMatch) {
      const [, fromId, toId] = nextMatch;
      const target = classifications.has(toId) ? toId : classifications.has(fromId) ? fromId : null;
      if (!target) continue;
      const cls = classifications.get(target)!;
      const diff = buildScriptDiff(scriptName, 'next', cls.completeTextOnly);
      if (diff) addScriptDiff(target, diff);
    }
  }

  // Attribute event-* scripts and added/modified event IDs
  for (const event of head.events) {
    if (event.storyRole === 'world') continue;
    const allOwners = [...new Set([...(event.questIds ?? []), ...(event.storyQuestIds ?? [])])];
    const addedSinceRaw = !rawEventMap.has(event.id);
    const addedSincePre = !preEventMap.has(event.id);

    const preLines = scriptDialogueLines(pre, event.script);
    const headLines = scriptDialogueLines(head, event.script);
    const postEventModified =
      !addedSincePre
      && (!arraysEqual(preLines, headLines)
        || scriptHasEncounter(pre, event.script) !== scriptHasEncounter(head, event.script)
        || scriptHasChoice(pre, event.script) !== scriptHasChoice(head, event.script));

    if (addedSinceRaw) {
      const targetOwners = allOwners.filter(qid => classifications.has(qid));
      for (const qid of targetOwners) {
        addToSetMap(addedEventsByQuest, qid, event.id);
        const cls = classifications.get(qid)!;
        const diff = buildScriptDiff(event.script, 'event', cls.completeTextOnly);
        if (diff) addScriptDiff(qid, diff);
      }
      continue;
    }

    const probeDiff = buildScriptDiff(event.script, 'event', false);
    if (!probeDiff && !postEventModified) continue;

    // Existing event: prefer post-v9 modified owners; otherwise primary owner for pre-v9-only beats/CT
    const postOwners = allOwners.filter(qid => postV9Map.has(qid));
    if (postOwners.length > 0) {
      for (const qid of postOwners) {
        if (postEventModified || probeDiff) addToSetMap(modifiedEventsByQuest, qid, event.id);
        if (probeDiff) addScriptDiff(qid, probeDiff);
      }
    } else {
      const primary = event.questIds?.[0] ?? event.storyQuestIds?.[0];
      const primaryCls = primary ? classifications.get(primary) : undefined;
      if (primary && primaryCls) {
        addToSetMap(modifiedEventsByQuest, primary, event.id);
        const diff = buildScriptDiff(event.script, 'event', primaryCls.completeTextOnly);
        if (diff) addScriptDiff(primary, diff);
      }
    }
  }

  // Third pass: assemble BaselineQuestChangeRecord[] in canonical campaign.quests order
  const records: BaselineQuestChangeRecord[] = [];
  const postByCategory: Record<string, number> = {};
  let preOnlyRichCount = 0;
  let preOnlyCtCount = 0;

  for (const headQuest of head.quests) {
    const cls = classifications.get(headQuest.id);
    if (!cls) continue;
    const rawQuest = rawQuestMap.get(headQuest.id)!;
    const preQuest = preQuestMap.get(headQuest.id)!;

    const original = buildStageState(raw, rawQuest);
    const preState = buildStageState(pre, preQuest);
    const current = buildStageState(head, headQuest);

    const addedEventIds = [...(addedEventsByQuest.get(headQuest.id) ?? [])].sort();
    const modifiedEventIds = [...(modifiedEventsByQuest.get(headQuest.id) ?? [])].sort();
    const scriptDiffs = [...(scriptDiffsByQuest.get(headQuest.id)?.values() ?? [])].sort((a, b) => {
      const roleOrder = { offer: 0, event: 1, complete: 2, next: 3 };
      return roleOrder[a.role] - roleOrder[b.role] || a.scriptName.localeCompare(b.scriptName);
    });
    const addedEnemyRuleCount = enemyRuleCounts.get(headQuest.id) ?? 0;
    const dropChanges = dropsByQuest.get(headQuest.id) ?? [];
    const battleNameChanges = battleNamesByQuest.get(headQuest.id) ?? [];
    const removedMapSpawns = mapSpawnsByQuest.get(headQuest.id) ?? [];

    // Build preOverhaul + preOverhaulNotes for post-v9 quests that also had pre-v9 changes
    let preOverhaul: BaselineQuestStageState | undefined;
    let preOverhaulNotes: string[] | undefined;
    if (cls.overhaulStage === 'post-v9') {
      const notes: string[] = [];
      if (BATCH5_OVERHAULED_IDS.has(headQuest.id)) {
        notes.push('早先已在支线第 5 批重写对白并补齐演出，后于单次支线重构进一步重做玩法');
      }
      if (packQuestIds.has(headQuest.id)) {
        notes.push('早先已通过任务对白补齐接取或交付对白');
      }
      const rawCt = rawQuest.completeText;
      const preCt = preQuest.completeText;
      if (
        rawCt
        && preCt === rawCt
        && !existingCompletionDialogues(raw, rawQuest).includes(rawCt)
        && existingCompletionDialogues(pre, preQuest).includes(preCt)
      ) {
        notes.push('早先已将原版完成台词接入交付剧情');
      }
      if (!sameJson(rawQuest.rewards, preQuest.rewards)) {
        notes.push('早先已调整任务奖励条目');
      }
      const preStageMeaningfullyChanged =
        original.completion !== preState.completion
        || !sameJson(original.goals, preState.goals)
        || !sameJson(original.handoverItems, preState.handoverItems)
        || original.description !== preState.description
        || original.rewardExp !== preState.rewardExp
        || original.rewardMoney !== preState.rewardMoney
        || !sameJson(original.rewardItems, preState.rewardItems)
        || BATCH5_OVERHAULED_IDS.has(headQuest.id);
      if (preStageMeaningfullyChanged) {
        preOverhaul = preState;
      }
      if (notes.length > 0) {
        assertNoInternalIdLeak(`preOverhaulNotes:${headQuest.id}`, notes);
        preOverhaulNotes = notes;
      }
    }

    // Compute tags
    const tagSet = new Set<StoryChangeTag>();
    const rawGoalSum = original.goals.reduce((sum, goal) => sum + goal.quantity, 0);
    const curGoalSum = current.goals.reduce((sum, goal) => sum + goal.quantity, 0);
    const goalShapeChanged =
      original.goals.length !== current.goals.length
      || original.goals.some(
        (goal, idx) =>
          goal.kind !== current.goals[idx]?.kind || goal.target !== current.goals[idx]?.target,
      );

    if (
      original.completion !== current.completion
      || goalShapeChanged
      || original.targetChangesCount !== current.targetChangesCount
      || removedMapSpawns.length > 0
      || addedEnemyRuleCount > 0
      || (cls.overhaulStage === 'post-v9' && addedEventIds.length > 0)
    ) {
      tagSet.add('gameplay-overhaul');
    }

    if ((curGoalSum > 0 && curGoalSum < rawGoalSum && !goalShapeChanged) || dropChanges.length > 0) {
      tagSet.add('goal-compressed');
    }

    const touchedScriptNames = new Set<string>(scriptDiffs.map(diff => diff.scriptName));
    for (const eid of addedEventIds) {
      const ev = head.events.find(entry => entry.id === eid);
      if (ev) touchedScriptNames.add(ev.script);
    }
    for (const scriptName of touchedScriptNames) {
      if (!scriptHasEncounter(raw, scriptName) && scriptHasEncounter(head, scriptName)) {
        tagSet.add('encounter-added');
      }
      if (!scriptHasChoice(raw, scriptName) && scriptHasChoice(head, scriptName)) {
        tagSet.add('choice-added');
      }
    }

    for (const diff of scriptDiffs) {
      const pureCt =
        diff.role !== 'offer'
        && isPureCompleteTextAddition(
          scriptDialogueLines(raw, diff.scriptName),
          scriptDialogueLines(head, diff.scriptName),
          rawQuest.completeText,
        );
      if (pureCt) continue;
      if (diff.changeKind === 'added' && diff.afterLines > 0) {
        tagSet.add('dialogue-added');
      } else if (diff.changeKind === 'modified') {
        const beforeLines = scriptDialogueLines(raw, diff.scriptName);
        const afterLines = scriptDialogueLines(head, diff.scriptName);
        const afterSet = new Set(afterLines);
        const anyBeforeRemoved = beforeLines.some(line => !afterSet.has(line));
        if (anyBeforeRemoved) {
          if (headQuest.id === 'cardinal-summons' && diff.scriptName === 'event-0') {
            tagSet.add('bugfix-typo');
          } else {
            tagSet.add('dialogue-rewritten');
          }
        } else if (diff.afterLines > diff.beforeLines) {
          tagSet.add('dialogue-added');
        }
      }
      if (diff.role === 'event' && (diff.afterLines > diff.beforeLines || diff.changeKind === 'added')) {
        if (headQuest.id !== 'cardinal-summons') {
          tagSet.add('presentation-beat');
        }
      }
    }

    if (cls.category === 'fusion-polish' || BATCH5_PRE_V9_ONLY_IDS.has(headQuest.id)) {
      tagSet.add('dialogue-rewritten');
    }
    if (cls.hasPreV9NonCtBeat && cls.batchLabel === '主线节拍与过场润色') {
      tagSet.add('presentation-beat');
    }
    if (cls.completeTextStatus === 'wired') {
      tagSet.add('complete-text-wired');
    }
    if (cls.completeTextStatus === 'rewritten' && headQuest.id !== 'quest-168' && headQuest.id !== 'quest-494') {
      tagSet.add('dialogue-rewritten');
    }
    if (cls.rewardChanged) {
      tagSet.add('reward-adjusted');
    }
    if (
      cls.isTypoOnly
      || battleNameChanges.length > 0
      || (cls.overhaulStage === 'pre-v9-only' && cls.hasTextOrGoalFix)
      || headQuest.id === 'quest-168'
      || headQuest.id === 'quest-494'
    ) {
      tagSet.add('bugfix-typo');
    }
    if (headQuest.id === 'quest-78' || headQuest.id === 'quest-197') {
      tagSet.add('world-mechanism');
    }

    const TAG_ORDER: readonly StoryChangeTag[] = [
      'gameplay-overhaul',
      'encounter-added',
      'goal-compressed',
      'choice-added',
      'dialogue-added',
      'dialogue-rewritten',
      'presentation-beat',
      'complete-text-wired',
      'reward-adjusted',
      'bugfix-typo',
      'world-mechanism',
    ];
    const tags = TAG_ORDER.filter(tag => tagSet.has(tag));

    records.push({
      questId: headQuest.id,
      category: cls.category,
      batchLabel: cls.batchLabel,
      overhaulStage: cls.overhaulStage,
      tags,
      original,
      ...(preOverhaul ? { preOverhaul } : {}),
      ...(preOverhaulNotes ? { preOverhaulNotes } : {}),
      addedEventIds,
      modifiedEventIds,
      scriptDiffs,
      addedEnemyRuleCount,
      dropChanges,
      battleNameChanges,
      removedMapSpawns,
      completeTextStatus: cls.completeTextStatus,
      rewardChanged: cls.rewardChanged,
      completeTextOnly: cls.completeTextOnly,
    });

    if (cls.overhaulStage === 'post-v9') {
      postByCategory[cls.category] = (postByCategory[cls.category] ?? 0) + 1;
    } else if (cls.completeTextOnly) {
      preOnlyCtCount++;
    } else {
      preOnlyRichCount++;
    }
  }

  const postOverhaulCount = Object.values(postByCategory).reduce((sum, count) => sum + count, 0);
  if (postOverhaulCount !== EXPECTED_POST_V9_COUNT) {
    throw new Error(`最终 post-v9 记录数断言失败：期望 ${EXPECTED_POST_V9_COUNT}，实际 ${postOverhaulCount}`);
  }

  const worldMigrations = buildWorldMigrations(rootDir, raw, pre, head);
  const meta: StoryChangesBaselineMeta = {
    rawOriginalSha: RAW_ORIGINAL_SHA,
    preOverhaulSha: PRE_OVERHAUL_SHA,
    totalQuestChanges: records.length,
    postOverhaulCount,
    preOverhaulOnlyCount: preOnlyRichCount + preOnlyCtCount,
    completeTextOnlyCount: preOnlyCtCount,
    worldMigrationCount: worldMigrations.length,
  };

  return {
    meta,
    records,
    worldMigrations,
    stats: {
      postByCategory,
      preOnlyRichCount,
      preOnlyCtCount,
      enemyRulesAttributed,
      dropChangesTotal,
    },
  };
}

function toTsLiteral(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(toTsLiteral).join(',')}]`;
  const entries: string[] = [];
  for (const [key, entryValue] of Object.entries(value)) {
    if (entryValue === undefined) continue;
    const formattedKey = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key) ? key : JSON.stringify(key);
    entries.push(`${formattedKey}:${toTsLiteral(entryValue)}`);
  }
  return `{${entries.join(',')}}`;
}

function compactStageLiteral(stage: BaselineQuestStageState): string {
  const partial: Record<string, unknown> = {
    completion: stage.completion,
    description: stage.description,
  };
  if (stage.goals.length) partial.goals = stage.goals;
  if (stage.handoverItems.length) partial.handoverItems = stage.handoverItems;
  if (stage.activeMaps.length) partial.activeMaps = stage.activeMaps;
  if (stage.completeText !== undefined) partial.completeText = stage.completeText;
  if (stage.hasOfferScript) partial.hasOfferScript = true;
  if (stage.hasCompleteScript) partial.hasCompleteScript = true;
  if (stage.offerDialogueCount) partial.offerDialogueCount = stage.offerDialogueCount;
  if (stage.completeDialogueCount) partial.completeDialogueCount = stage.completeDialogueCount;
  if (stage.targetChangesCount) partial.targetChangesCount = stage.targetChangesCount;
  if (stage.rewardExp) partial.rewardExp = stage.rewardExp;
  if (stage.rewardMoney) partial.rewardMoney = stage.rewardMoney;
  if (stage.rewardItems.length) partial.rewardItems = stage.rewardItems;
  return `s(${toTsLiteral(partial)})`;
}

function compactRecordLiteral(rec: BaselineQuestChangeRecord): string {
  const fields: string[] = [
    `questId:${JSON.stringify(rec.questId)}`,
    `category:${JSON.stringify(rec.category)}`,
    `batchLabel:${JSON.stringify(rec.batchLabel)}`,
    `overhaulStage:${JSON.stringify(rec.overhaulStage)}`,
    `tags:${toTsLiteral(rec.tags)}`,
    `original:${compactStageLiteral(rec.original)}`,
  ];
  if (rec.preOverhaul) fields.push(`preOverhaul:${compactStageLiteral(rec.preOverhaul)}`);
  if (rec.preOverhaulNotes?.length) fields.push(`preOverhaulNotes:${toTsLiteral(rec.preOverhaulNotes)}`);
  if (rec.addedEventIds.length) fields.push(`addedEventIds:${toTsLiteral(rec.addedEventIds)}`);
  if (rec.modifiedEventIds.length) fields.push(`modifiedEventIds:${toTsLiteral(rec.modifiedEventIds)}`);
  if (rec.scriptDiffs.length) fields.push(`scriptDiffs:${toTsLiteral(rec.scriptDiffs)}`);
  if (rec.addedEnemyRuleCount) fields.push(`addedEnemyRuleCount:${rec.addedEnemyRuleCount}`);
  if (rec.dropChanges.length) fields.push(`dropChanges:${toTsLiteral(rec.dropChanges)}`);
  if (rec.battleNameChanges.length) fields.push(`battleNameChanges:${toTsLiteral(rec.battleNameChanges)}`);
  if (rec.removedMapSpawns.length) fields.push(`removedMapSpawns:${toTsLiteral(rec.removedMapSpawns)}`);
  if (rec.completeTextStatus !== 'none') fields.push(`completeTextStatus:${JSON.stringify(rec.completeTextStatus)}`);
  if (rec.rewardChanged) fields.push('rewardChanged:true');
  if (rec.completeTextOnly) fields.push('completeTextOnly:true');
  return `r({${fields.join(',')}})`;
}

export function renderBaselineModule(data: GeneratedStoryChangesData): string {
  const recordLines = data.records.map(rec => `  ${compactRecordLiteral(rec)},`);
  const lines = [
    '/**',
    ' * 由 `node tools/generate-story-changes-baseline.ts --write` 自动生成，请勿手改。',
    ` * 对比基线：原版 ${data.meta.rawOriginalSha} / 重构前 ${data.meta.preOverhaulSha} -> 当前内容。`,
    ' */',
    'import type {',
    '  BaselineQuestChangeRecord,',
    '  BaselineQuestStageState,',
    '  StoryChangesBaselineMeta,',
    '  WorldMigrationRecord,',
    "} from './story-changes-types.ts';",
    '',
    'type CompactStage = Pick<BaselineQuestStageState, \'completion\' | \'description\'> & Partial<BaselineQuestStageState>;',
    'type CompactRecord = Pick<BaselineQuestChangeRecord, \'questId\' | \'category\' | \'batchLabel\' | \'overhaulStage\' | \'tags\' | \'original\'> & Partial<BaselineQuestChangeRecord>;',
    '',
    'function s(input: CompactStage): BaselineQuestStageState {',
    '  return {',
    '    completion: input.completion,',
    '    goals: input.goals ?? [],',
    '    handoverItems: input.handoverItems ?? [],',
    '    activeMaps: input.activeMaps ?? [],',
    '    description: input.description,',
    '    ...(input.completeText !== undefined ? { completeText: input.completeText } : {}),',
    '    hasOfferScript: input.hasOfferScript ?? false,',
    '    hasCompleteScript: input.hasCompleteScript ?? false,',
    '    offerDialogueCount: input.offerDialogueCount ?? 0,',
    '    completeDialogueCount: input.completeDialogueCount ?? 0,',
    '    targetChangesCount: input.targetChangesCount ?? 0,',
    '    rewardExp: input.rewardExp ?? 0,',
    '    rewardMoney: input.rewardMoney ?? 0,',
    '    rewardItems: input.rewardItems ?? [],',
    '  };',
    '}',
    '',
    'function r(input: CompactRecord): BaselineQuestChangeRecord {',
    '  return {',
    '    questId: input.questId,',
    '    category: input.category,',
    '    batchLabel: input.batchLabel,',
    '    overhaulStage: input.overhaulStage,',
    '    tags: input.tags,',
    '    original: input.original,',
    '    ...(input.preOverhaul ? { preOverhaul: input.preOverhaul } : {}),',
    '    ...(input.preOverhaulNotes ? { preOverhaulNotes: input.preOverhaulNotes } : {}),',
    '    addedEventIds: input.addedEventIds ?? [],',
    '    modifiedEventIds: input.modifiedEventIds ?? [],',
    '    scriptDiffs: input.scriptDiffs ?? [],',
    '    addedEnemyRuleCount: input.addedEnemyRuleCount ?? 0,',
    '    dropChanges: input.dropChanges ?? [],',
    '    battleNameChanges: input.battleNameChanges ?? [],',
    '    removedMapSpawns: input.removedMapSpawns ?? [],',
    '    completeTextStatus: input.completeTextStatus ?? \'none\',',
    '    rewardChanged: input.rewardChanged ?? false,',
    '    completeTextOnly: input.completeTextOnly ?? false,',
    '  };',
    '}',
    '',
    `export const STORY_CHANGES_BASELINE_META: StoryChangesBaselineMeta = ${JSON.stringify(data.meta, null, 2)};`,
    '',
    'export const STORY_CHANGES_BASELINE: readonly BaselineQuestChangeRecord[] = [',
    ...recordLines,
    '];',
    '',
    `export const WORLD_STORY_MIGRATIONS: readonly WorldMigrationRecord[] = ${JSON.stringify(data.worldMigrations, null, 2)};`,
    '',
  ];
  return lines.join('\n');
}

function main(): void {
  const rootDir = fileURLToPath(new URL('../', import.meta.url));
  const outPath = path.join(rootDir, 'tools/warrior-viewer/story-changes-baseline.ts');
  const args = new Set(process.argv.slice(2));
  const shouldWrite = args.has('--write');
  const shouldCheck = args.has('--check');

  if (!shouldWrite && !shouldCheck) {
    console.error('用法：node tools/generate-story-changes-baseline.ts --write | --check');
    process.exitCode = 1;
    return;
  }

  const data = generateStoryChangesBaseline(rootDir);
  const rendered = renderBaselineModule(data);

  if (shouldWrite) {
    fs.writeFileSync(outPath, rendered, 'utf8');
    const sizeKb = (Buffer.byteLength(rendered, 'utf8') / 1024).toFixed(1);
    console.log(
      `已写入 ${path.relative(rootDir, outPath)}（${sizeKb} KB）：`
        + `共 ${data.meta.totalQuestChanges} 条任务改动`
        + `（post-v9 ${data.meta.postOverhaulCount}，pre-v9-only ${data.meta.preOverhaulOnlyCount}`
        + ` [非纯完成台词 ${data.stats.preOnlyRichCount} / 纯完成台词 ${data.stats.preOnlyCtCount}]），`
        + `世界迁移 ${data.meta.worldMigrationCount} 条，`
        + `enemyRules 归属 ${data.stats.enemyRulesAttributed} 条，drops 变更 ${data.stats.dropChangesTotal} 条。`,
    );
    console.log('post-v9 分类统计：', JSON.stringify(data.stats.postByCategory));
  }

  if (shouldCheck) {
    if (!fs.existsSync(outPath)) {
      console.error(`缺少基线文件：${path.relative(rootDir, outPath)}，请先运行 --write 生成。`);
      process.exitCode = 1;
      return;
    }
    const existing = fs.readFileSync(outPath, 'utf8');
    if (existing !== rendered) {
      console.error(
        `剧情改动基线已过期：${path.relative(rootDir, outPath)} 与当前内容不一致，请运行 `
          + '`node tools/generate-story-changes-baseline.ts --write` 更新。',
      );
      process.exitCode = 1;
      return;
    }
    console.log(
      `剧情改动基线校验通过：${data.meta.totalQuestChanges} 条任务改动，`
        + `${data.meta.worldMigrationCount} 条世界迁移。`,
    );
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
