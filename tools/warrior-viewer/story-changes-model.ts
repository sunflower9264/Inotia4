import type { BattleCatalog } from '../../src/domain/battle.ts';
import type { Campaign, CampaignQuest } from '../../src/domain/campaign.ts';
import type { WorldIndex } from '../../src/domain/content.ts';
import type { ItemCatalog } from '../../src/domain/items.ts';
import { moneyText } from '../../src/domain/money.ts';
import type { StoryEvent, StoryScript } from '../../src/domain/story-graph.ts';
import type { StoryEncounter } from '../../src/domain/story-world.ts';
import {
  classLabel,
  completionLabel,
  enemyLabel,
  eventLabelFor,
  eventTriggerText,
  goalText,
  itemLabel,
  mapLabel,
  placeText,
  plainText,
  rewardView,
  type NameBook,
} from './quest-format.ts';
import {
  buildQuestDetail,
  buildQuestWorkbench,
  type QuestDetail,
  type QuestWorkbench,
} from './quest-model.ts';
import {
  renderScript,
  scriptStats,
  storyConditionText,
  type ScriptView,
} from './quest-script.ts';
import {
  STORY_CHANGES_BASELINE,
  STORY_CHANGES_BASELINE_META,
  WORLD_STORY_MIGRATIONS,
} from './story-changes-baseline.ts';
import { STORY_CHANGES_NOTES } from './story-changes-notes.ts';
import type {
  BaselineGoalSpec,
  BaselineHandoverSpec,
  BaselineQuestChangeRecord,
  BaselineQuestStageState,
  BaselineScriptDialogueDiff,
  StoryChangeCategory,
  StoryChangeEditorialNote,
  StoryChangeTag,
  StoryChangesBaselineMeta,
  WorldMigrationRecord,
} from './story-changes-types.ts';

export type StoryChangeFilter =
  | 'all'
  | 'main-overhaul'
  | 'postgame-overhaul'
  | 'side-all'
  | 'story-polish'
  | 'world-migration';

export const STORY_CHANGE_FILTER_LABELS: Readonly<Record<StoryChangeFilter, string>> = {
  all: '全部',
  'main-overhaul': '主线重构',
  'postgame-overhaul': '记忆与终局',
  'side-all': '支线重构',
  'story-polish': '对白与补全',
  'world-migration': '世界机制',
};

export const STORY_CHANGE_CATEGORY_LABELS: Readonly<Record<StoryChangeCategory, string>> = {
  'main-overhaul': '主线重构',
  'memory-overhaul': '记忆重构',
  'endgame-overhaul': '终局重构',
  'side-overhaul': '支线重构',
  'fusion-polish': '融合器润色',
  'story-polish': '对白与补全',
  'world-migration': '世界机制',
};

export const STORY_CHANGE_TAG_LABELS: Readonly<Record<StoryChangeTag, string>> = {
  'gameplay-overhaul': '玩法重构',
  'encounter-added': '新增剧情战',
  'goal-compressed': '目标减量',
  'choice-added': '新增抉择',
  'dialogue-added': '补齐对白',
  'dialogue-rewritten': '对白改写',
  'presentation-beat': '演出节拍',
  'complete-text-wired': '完成台词接入',
  'reward-adjusted': '奖励调整',
  'bugfix-typo': '文本勘误',
  'world-mechanism': '世界机制',
};

const COMPLETE_TEXT_CHANGE_LABELS: Readonly<Record<BaselineQuestChangeRecord['completeTextStatus'], string>> = {
  wired: '原版完成台词已接入交付剧情',
  rewritten: '交付剧情已改写，不再直出原版完成台词',
  removed: '原版占位文本已移除，由剧情事件承接',
  unchanged: '与原版保持一致',
  none: '原版未登记完成台词',
};

const SCRIPT_ROLE_LABELS: Readonly<Record<'offer' | 'complete' | 'next', string>> = {
  offer: '接取剧本',
  complete: '交付剧本',
  next: '衔接剧本',
};

const SCRIPT_CHANGE_KIND_LABELS: Readonly<Record<BaselineScriptDialogueDiff['changeKind'], string>> = {
  added: '新增',
  modified: '改写',
  removed: '移除',
};

/** 基线 7f5578b6 存在但现版已清理的道具中文名，避免展示内部标识或「未知物品」。 */
const LEGACY_ITEM_NAMES: Readonly<Record<string, string>> = {
  'small-bag': '背包（小）',
  handbag: '手提包',
  'standard-dice': '中级骰子',
  'advanced-dice': '高级骰子',
  'supreme-dice': '顶级骰子',
};

/** 基线 7f5578b6 存在但现版已清理的测试地图中文名。 */
const LEGACY_MAP_NAMES: Readonly<Record<string, string>> = {
  'monster-ai-test-map-9ac66f1c': '怪物AI测试地图（旧测试图）',
};

export interface StoryChangeOriginalFacts {
  completion: string;
  goals: string[];
  handover: string;
  activePlaces: string;
  dialogueSummary: string;
  rewardSummary: string;
  description: string;
  completeText?: string;
}

export interface StoryChangeCurrentFacts {
  completion: string;
  goals: string[];
  handover: string;
  activePlaces: string;
  dialogueSummary: string;
  rewardSummary: string;
  rewardUnchanged: boolean;
  description: string;
  completeText?: string;
  completeTextNote: string;
  encounters: string[];
  targetChangesCount: number;
}

export interface StoryChangeEventView {
  changeKind: 'added' | 'modified';
  changeLabel: string;
  title: string;
  triggerType: string;
  trigger: string;
  condition?: string;
  repeat: boolean;
  script: ScriptView;
}

export interface StoryChangeScriptView {
  role: 'offer' | 'complete' | 'next';
  roleLabel: string;
  changeKind: 'added' | 'modified' | 'removed';
  changeLabel: string;
  beforeLines: number;
  afterLines: number;
  beforeSamples: string[];
  afterSamples: string[];
  currentScript?: ScriptView;
}

export interface StoryChangeDataItem {
  kind: 'drop' | 'enemy-rule' | 'battle-name' | 'map-spawn' | 'history';
  kindLabel: string;
  text: string;
}

export interface StoryChangeQuestSummary {
  order: number;
  questId: string;
  title: string;
  groupTitle: string;
  kind: 'main' | 'side';
  kindLabel: string;
  category: Exclude<StoryChangeCategory, 'world-migration'>;
  categoryLabel: string;
  batchLabel: string;
  overhaulStage: 'post-v9' | 'pre-v9-only';
  tags: readonly StoryChangeTag[];
  tagLabels: readonly string[];
  completeTextOnly: boolean;
  completeTextStatus: BaselineQuestChangeRecord['completeTextStatus'];
  rewardChanged: boolean;
  hasEditorialNote: boolean;
  originalSummary: string;
  currentSummary: string;
  eventChangeCount: number;
  scriptChangeCount: number;
  questWorkbenchHref: string;
  searchText: string;
}

export interface StoryChangeQuestDetail {
  order: number;
  summary: StoryChangeQuestSummary;
  highlights: string[];
  originalFacts: StoryChangeOriginalFacts;
  currentFacts: StoryChangeCurrentFacts;
  completeTextStatusLabel: string;
  eventChanges: StoryChangeEventView[];
  scriptChanges: StoryChangeScriptView[];
  dataChanges: StoryChangeDataItem[];
  questWorkbenchHref: string;
}

export interface WorldMigrationQuestLink {
  order: number;
  title: string;
  href: string;
}

export interface WorldMigrationGroupLink {
  key: string;
  title: string;
  href: string;
}

export interface WorldMigrationSummary {
  order: number;
  key: string;
  title: string;
  batchLabel: string;
  tags: readonly StoryChangeTag[];
  tagLabels: readonly string[];
  originalSummary: string;
  currentSummary: string;
  relatedQuestCount: number;
  relatedWorldGroupCount: number;
  relatedEventCount: number;
  searchText: string;
}

export interface WorldMigrationDetail {
  order: number;
  total: number;
  summary: WorldMigrationSummary;
  originalPoints: readonly string[];
  currentPoints: readonly string[];
  relatedQuests: WorldMigrationQuestLink[];
  relatedWorldGroups: WorldMigrationGroupLink[];
  relatedEvents: StoryChangeEventView[];
  externalLink?: { readonly href: string; readonly label: string };
}

export interface StoryChangesCounts {
  totalQuests: number;
  defaultVisibleQuests: number;
  completeTextOnlyQuests: number;
  mainOverhaul: number;
  postgameOverhaul: number;
  memoryOverhaul: number;
  endgameOverhaul: number;
  sideAll: number;
  sideOverhaul: number;
  fusionPolish: number;
  storyPolishDefault: number;
  storyPolishAll: number;
  worldMigrations: number;
}

export interface StoryChangesWorkbenchIndex {
  questWorkbench: QuestWorkbench;
  notes: Readonly<Record<string, StoryChangeEditorialNote>>;
  recordByOrder: ReadonlyMap<number, BaselineQuestChangeRecord>;
  summaryByOrder: ReadonlyMap<number, StoryChangeQuestSummary>;
  migrationByKey: ReadonlyMap<string, WorldMigrationRecord>;
  migrationSummaryByKey: ReadonlyMap<string, WorldMigrationSummary>;
}

export interface StoryChangesWorkbench {
  meta: StoryChangesBaselineMeta;
  counts: StoryChangesCounts;
  quests: StoryChangeQuestSummary[];
  worldMigrations: WorldMigrationSummary[];
  questWorkbench: QuestWorkbench;
  index: StoryChangesWorkbenchIndex;
}

function resolveItemName(names: NameBook, id: string): string {
  return names.items[id] ?? LEGACY_ITEM_NAMES[id] ?? itemLabel(names, id);
}

function resolveMapName(names: NameBook, id: string): string {
  return names.maps[id] ?? LEGACY_MAP_NAMES[id] ?? mapLabel(names, id);
}

function resolveEnemyName(names: NameBook, id: string): string {
  return names.enemies[id] ?? enemyLabel(names, id);
}

function cleanText(raw: string): string {
  return plainText(raw).replace(/\s+/g, ' ').trim();
}

function formatGoalWithQuantity(
  kind: BaselineGoalSpec['kind'],
  quantity: number,
  baseText: string,
): string {
  if ((kind === 'interact' || kind === 'talk') && quantity > 1) {
    return `交互「${baseText}」×${quantity}`;
  }
  return baseText;
}

function formatBaselineGoal(goal: BaselineGoalSpec, names: NameBook): string {
  const cleanedLabel = goal.label ? cleanText(goal.label) : '';
  const safeLabel = cleanedLabel
    || (goal.kind === 'item'
      ? resolveItemName(names, goal.target)
      : goal.kind === 'defeat'
        ? resolveEnemyName(names, goal.target)
        : undefined);
  const base = goalText(
    {
      id: 'baseline-goal',
      kind: goal.kind,
      target: goal.target,
      quantity: goal.quantity,
      ...(safeLabel ? { label: safeLabel } : {}),
    },
    names,
  );
  return formatGoalWithQuantity(goal.kind, goal.quantity, base);
}

function formatLiveGoals(quest: CampaignQuest, detail: QuestDetail, names: NameBook): string[] {
  if (quest.goals.length > 0) {
    return quest.goals.map(goal => formatGoalWithQuantity(goal.kind, goal.quantity, goalText(goal, names)));
  }
  return detail.overview.goals;
}

function formatBaselineGoals(stage: BaselineQuestStageState, names: NameBook): string[] {
  if (stage.goals.length > 0) return stage.goals.map(goal => formatBaselineGoal(goal, names));
  if (stage.completion === 'talk') return ['直接与交付人对话完成'];
  return ['无独立计数目标（按剧情推进）'];
}

function formatBaselineHandover(items: readonly BaselineHandoverSpec[], names: NameBook): string {
  if (!items.length) return '无';
  return items
    .map(entry => {
      const name = resolveItemName(names, entry.item);
      if (entry.allMatching) return `「${name}」（全部提交）`;
      return `「${name}」×${entry.quantity ?? 1}`;
    })
    .join('、');
}

function formatLiveHandover(quest: CampaignQuest, names: NameBook): string {
  const items = quest.handoverItems ?? [];
  if (!items.length) return '无';
  return items
    .map(entry => {
      const name = resolveItemName(names, entry.item);
      if (entry.removal === 'all-matching') return `「${name}」（全部提交）`;
      return `「${name}」×${entry.quantity}`;
    })
    .join('、');
}

function formatBaselineActivePlaces(activeMaps: readonly string[], names: NameBook): string {
  const mapped = [...new Set(activeMaps.map(id => resolveMapName(names, id)))];
  if (!mapped.length) return '没有地点记录';
  return mapped.map(name => `「${name}」`).join('、');
}

function formatBaselineReward(stage: BaselineQuestStageState, names: NameBook): string {
  const parts: string[] = [];
  if (stage.rewardExp > 0) parts.push(`经验值 ${stage.rewardExp}`);
  if (stage.rewardMoney > 0) parts.push(moneyText(stage.rewardMoney));
  for (const item of stage.rewardItems) {
    const name = resolveItemName(names, item.item);
    const classes = (item.classIds ?? []).map(id => classLabel(names, id));
    const suffix = classes.length ? `（${classes.join('、')}）` : '';
    parts.push(`「${name}」×${item.quantity}${suffix}`);
  }
  return parts.length ? parts.join(' · ') : '没有奖励';
}

function formatBaselineDialogueSummary(stage: BaselineQuestStageState): string {
  const offer = stage.offerDialogueCount > 0
    ? `接取 ${stage.offerDialogueCount} 句`
    : stage.hasOfferScript
      ? '接取无对白'
      : '无接取剧情';
  const complete = stage.completeDialogueCount > 0
    ? `交付 ${stage.completeDialogueCount} 句`
    : stage.hasCompleteScript
      ? '交付无对白'
      : '无交付剧情';
  return `${offer} · ${complete}`;
}

function formatCurrentDialogueSummary(
  quest: CampaignQuest,
  campaign: Campaign,
  detail: QuestDetail,
): string {
  const offerLines = quest.offerScript
    ? scriptStats(quest.offerScript, campaign).dialogueLines
    : detail.accept.cards.reduce((sum, card) => sum + (card.script?.lineCount ?? 0), 0);
  const completeLines = quest.completeScript
    ? scriptStats(quest.completeScript, campaign).dialogueLines
    : detail.complete.cards.reduce((sum, card) => sum + (card.script?.lineCount ?? 0), 0);
  const eventCount = detail.during.events.length + detail.afterComplete.events.length;
  const eventLines = [...detail.during.events, ...detail.afterComplete.events]
    .reduce((sum, ev) => sum + (ev.script?.lineCount ?? 0), 0);
  const parts = [
    offerLines > 0 ? `接取 ${offerLines} 句` : '无接取对白',
    completeLines > 0 ? `交付 ${completeLines} 句` : '无交付对白',
  ];
  if (eventCount > 0) {
    parts.push(eventLines > 0 ? `关联事件 ${eventCount} 段（${eventLines} 句）` : `关联事件 ${eventCount} 段`);
  }
  return parts.join(' · ');
}

function formatEncounterLabel(encounter: StoryEncounter, names: NameBook): string {
  const enemies = [...new Set(encounter.spawns.map(spawn => {
    const label = resolveEnemyName(names, spawn.enemyId);
    return label === '未知敌人' ? '敌人' : label;
  }))];
  const enemyText = enemies.length ? enemies.join('、') : '敌人';
  const mapName = encounter.map ? names.maps[encounter.map] : undefined;
  const base = mapName ? `「${mapName}」对抗「${enemyText}」` : `对抗「${enemyText}」`;
  return encounter.barriers?.length ? `${base}（封锁场地）` : base;
}

function collectScriptEncounters(
  scriptName: string,
  campaign: Campaign,
  names: NameBook,
  visitedScripts: Set<string>,
  out: string[],
): void {
  if (visitedScripts.has(scriptName)) return;
  visitedScripts.add(scriptName);
  const script: StoryScript | undefined = campaign.scripts[scriptName];
  if (!script) return;
  for (const node of script.nodes) {
    for (const command of node.commands) {
      if (command.type === 'encounter') {
        out.push(formatEncounterLabel(command.encounter, names));
      } else if (command.type === 'world' && command.command.kind === 'encounter') {
        out.push(formatEncounterLabel(command.command.encounter, names));
      }
    }
    if (node.exit.type === 'waitEncounter') {
      out.push(formatEncounterLabel(node.exit.encounter, names));
    } else if (node.exit.type === 'call') {
      collectScriptEncounters(node.exit.target.script, campaign, names, visitedScripts, out);
      collectScriptEncounters(node.exit.then.script, campaign, names, visitedScripts, out);
    } else if (node.exit.type === 'next' && node.exit.target.script !== scriptName) {
      collectScriptEncounters(node.exit.target.script, campaign, names, visitedScripts, out);
    } else if (node.exit.type === 'branch') {
      if (node.exit.then.script !== scriptName) {
        collectScriptEncounters(node.exit.then.script, campaign, names, visitedScripts, out);
      }
      if (node.exit.otherwise.script !== scriptName) {
        collectScriptEncounters(node.exit.otherwise.script, campaign, names, visitedScripts, out);
      }
    } else if (node.exit.type === 'choice') {
      for (const target of Object.values(node.exit.cases)) {
        if (target.script !== scriptName) {
          collectScriptEncounters(target.script, campaign, names, visitedScripts, out);
        }
      }
      if (node.exit.otherwise && node.exit.otherwise.script !== scriptName) {
        collectScriptEncounters(node.exit.otherwise.script, campaign, names, visitedScripts, out);
      }
    }
  }
}

function extractLiveEncounters(
  eventIds: readonly string[],
  campaign: Campaign,
  eventById: ReadonlyMap<string, StoryEvent>,
  names: NameBook,
): string[] {
  const visitedScripts = new Set<string>();
  const collected: string[] = [];
  for (const eventId of eventIds) {
    const event = eventById.get(eventId);
    if (!event) continue;
    collectScriptEncounters(event.script, campaign, names, visitedScripts, collected);
  }
  return [...new Set(collected)];
}

function goalsChanged(record: BaselineQuestChangeRecord, quest: CampaignQuest): boolean {
  if (record.original.completion !== quest.completion) return true;
  if (record.original.goals.length !== quest.goals.length) return true;
  for (let i = 0; i < record.original.goals.length; i++) {
    const orig = record.original.goals[i];
    const curr = quest.goals[i];
    if (orig.kind !== curr.kind || orig.target !== curr.target || orig.quantity !== curr.quantity) {
      return true;
    }
  }
  return false;
}

function describeRewardDelta(
  record: BaselineQuestChangeRecord,
  quest: CampaignQuest,
  names: NameBook,
): string {
  const origReward = formatBaselineReward(record.original, names);
  const currReward = rewardView(quest.rewards, names).text;
  const addedClasses = new Set<string>();
  for (const currItem of quest.rewards?.items ?? []) {
    const origItem = record.original.rewardItems.find(item => item.item === currItem.item);
    if (!origItem) continue;
    const origSet = new Set(origItem.classIds ?? []);
    for (const cid of currItem.classIds ?? []) {
      if (!origSet.has(cid)) addedClasses.add(classLabel(names, cid));
    }
  }
  if (addedClasses.size > 0 && record.original.rewardItems.length === (quest.rewards?.items?.length ?? 0)) {
    return `奖励新增「${[...addedClasses].join('、')}」职业领取适配（原：${origReward}）`;
  }
  if (origReward !== currReward) {
    return `奖励由「${origReward}」调整为「${currReward}」`;
  }
  return '调整了任务奖励配置';
}

function synthesizeSummaries(
  record: BaselineQuestChangeRecord,
  quest: CampaignQuest,
  names: NameBook,
  encounters: readonly string[],
): { originalSummary: string; currentSummary: string; highlights: string[] } {
  const origGoals = record.original.goals.map(goal => formatBaselineGoal(goal, names));
  const currGoals = quest.goals.map(goal => formatGoalWithQuantity(goal.kind, goal.quantity, goalText(goal, names)));
  const origPlaces = formatBaselineActivePlaces(record.original.activeMaps, names);
  const goalDiff = goalsChanged(record, quest);
  const offerDiff = record.scriptDiffs.find(diff => diff.role === 'offer');
  const completeDiff = record.scriptDiffs.find(diff => diff.role === 'complete');
  const nextDiffs = record.scriptDiffs.filter(diff => diff.role === 'next');
  const eventDiffs = record.scriptDiffs.filter(diff => diff.role === 'event');
  const highlights: string[] = [];

  const origParts: string[] = [];
  if (record.completeTextOnly) {
    if (origGoals.length > 0) {
      origParts.push(`原版需${origGoals.join('、')}，交付时仅登记了完成台词但未写入交付剧本`);
    } else {
      origParts.push(`原版为「${completionLabel(record.original.completion)}」流程，交付时仅登记了完成台词但未写入交付剧本`);
    }
  } else if (goalDiff) {
    const placePrefix = origPlaces !== '没有地点记录' ? `在${origPlaces}` : '';
    if (origGoals.length > 0) {
      origParts.push(`原版要求${placePrefix}${origGoals.join('、')}（${completionLabel(record.original.completion)}）`);
    } else {
      origParts.push(`原版为${placePrefix}「${completionLabel(record.original.completion)}」流程`);
    }
    if (!record.original.hasOfferScript && record.original.completeDialogueCount === 0) {
      origParts.push('接取与交付缺少专属对白');
    }
  } else if (record.battleNameChanges.length > 0) {
    const typoList = record.battleNameChanges.map(change => `「${change.beforeName}」`).join('、');
    origParts.push(`原版目标敌人名称存在错别字（${typoList}）`);
    if (origGoals.length > 0) origParts.push(`目标为${origGoals.join('、')}`);
  } else {
    const hasDialogueGap = !record.original.hasOfferScript || record.original.completeDialogueCount === 0;
    if (offerDiff?.changeKind === 'added' && completeDiff?.changeKind === 'added') {
      const goalCtx = origGoals.length > 0 ? `（目标：${origGoals.join('、')}）` : '';
      origParts.push(
        record.original.completeText
          ? `原版无接取与交付对白${goalCtx}，完成台词仅存于任务数据未在交付时展示`
          : `原版无接取与交付对白${goalCtx}`,
      );
    } else if (eventDiffs.length > 0 && hasDialogueGap) {
      const totalBefore = eventDiffs.reduce((sum, diff) => sum + diff.beforeLines, 0);
      origParts.push(
        totalBefore > 0
          ? `原版关联事件含 ${totalBefore} 句对白，任务交付缺少完整对白衔接`
          : '原版关联事件缺少对白与现场演出提示',
      );
    } else if (eventDiffs.length > 0) {
      const totalBefore = eventDiffs.reduce((sum, diff) => sum + diff.beforeLines, 0);
      origParts.push(`原版关联事件共 ${totalBefore} 句对白，部分措辞或节拍偏简略`);
    } else if (nextDiffs.length > 0) {
      origParts.push('原版任务衔接缺少对话过渡，直接跳转下一环');
    } else if (record.rewardChanged) {
      origParts.push(`原版奖励为「${formatBaselineReward(record.original, names)}」`);
    } else {
      origParts.push(
        origGoals.length > 0
          ? `原版目标为${origGoals.join('、')}（${formatBaselineDialogueSummary(record.original)}）`
          : `原版为「${completionLabel(record.original.completion)}」流程（${formatBaselineDialogueSummary(record.original)}）`,
      );
    }
  }

  const currParts: string[] = [];
  if (record.completeTextOnly) {
    const addedLines = completeDiff?.afterLines ?? 1;
    currParts.push(`将原版完成台词接入交付剧情（${addedLines} 句），目标、流程与奖励保持不变`);
  } else {
    if (goalDiff) {
      if (record.tags.includes('goal-compressed') && currGoals.length > 0) {
        const text = `目标减量为${currGoals.join('、')}`;
        currParts.push(text);
        highlights.push(text);
      } else if (quest.completion === 'story') {
        const text = '改为顺着剧情事件推进结算，不再要求重复刷怪或刷掉落';
        currParts.push(text);
        highlights.push(text);
      } else if (currGoals.length > 0) {
        const text = `目标改为${currGoals.join('、')}（${completionLabel(quest.completion)}）`;
        currParts.push(text);
        highlights.push(text);
      }
      if ((quest.targetChanges?.length ?? 0) > 0 && record.original.targetChangesCount > 0) {
        currParts.push('保留原版残血交互变身机制');
      }
    }

    if (encounters.length > 0) {
      const text = `新增剧情战斗：${encounters.join('；')}`;
      currParts.push(text);
      highlights.push(text);
    }

    if (record.tags.includes('choice-added')) {
      currParts.push('新增剧情选项与分支反馈');
      highlights.push('新增玩家抉择分支');
    }

    const dialogueBits: string[] = [];
    if (offerDiff) {
      dialogueBits.push(
        offerDiff.changeKind === 'added'
          ? `补齐接取剧情 ${offerDiff.afterLines} 句`
          : `调整接取剧情（${offerDiff.beforeLines} → ${offerDiff.afterLines} 句）`,
      );
    }
    if (completeDiff) {
      dialogueBits.push(
        completeDiff.changeKind === 'added'
          ? `补齐交付剧情 ${completeDiff.afterLines} 句`
          : `改写交付剧情（${completeDiff.beforeLines} → ${completeDiff.afterLines} 句）`,
      );
    }
    if (nextDiffs.length > 0) {
      const afterLines = nextDiffs.reduce((sum, diff) => sum + diff.afterLines, 0);
      dialogueBits.push(`补充衔接对白 ${afterLines} 句`);
    }
    if (record.addedEventIds.length > 0 && encounters.length === 0) {
      dialogueBits.push(`新增 ${record.addedEventIds.length} 段剧情事件`);
    }
    if (record.modifiedEventIds.length > 0) {
      const evBefore = eventDiffs.reduce((sum, diff) => sum + diff.beforeLines, 0);
      const evAfter = eventDiffs.reduce((sum, diff) => sum + diff.afterLines, 0);
      if (evAfter > evBefore) {
        dialogueBits.push(`扩充关联事件对白（${evBefore} → ${evAfter} 句）`);
      } else if (eventDiffs.length > 0) {
        dialogueBits.push(`润色 ${record.modifiedEventIds.length} 段关联事件文案与节拍`);
      } else {
        dialogueBits.push(`微调 ${record.modifiedEventIds.length} 段关联事件演出`);
      }
    }
    if (dialogueBits.length > 0) currParts.push(dialogueBits.join('，'));

    if (record.completeTextStatus === 'wired') {
      currParts.push('并将原版完成台词接入交付对白');
    } else if (record.completeTextStatus === 'rewritten') {
      currParts.push('交付对白改为剧情化重写版');
    } else if (record.completeTextStatus === 'removed') {
      currParts.push('移除原版占位完成文本');
    }

    if (record.battleNameChanges.length > 0) {
      const fixes = record.battleNameChanges
        .map(change => `「${change.beforeName}」→「${change.afterName}」`)
        .join('、');
      const text = `修正敌人名称错别字（${fixes}）`;
      currParts.push(text);
      highlights.push(text);
    }

    if (record.dropChanges.length > 0) {
      const text = `上调 ${record.dropChanges.length} 项任务道具掉落率`;
      currParts.push(text);
      highlights.push(text);
    }

    if (record.removedMapSpawns.length > 0) {
      const totalRemoved = record.removedMapSpawns.reduce((sum, item) => sum + item.count, 0);
      currParts.push(`清理旧地面采集点 ${totalRemoved} 处`);
    }

    if (record.rewardChanged) {
      const delta = describeRewardDelta(record, quest, names);
      currParts.push(delta);
      highlights.push(delta);
    } else if (!goalDiff && record.dropChanges.length === 0 && record.battleNameChanges.length === 0) {
      currParts.push('目标与奖励保持不变');
    }
  }

  return {
    originalSummary: `${origParts.join('；')}。`,
    currentSummary: `${currParts.join('，')}。`,
    highlights,
  };
}

function buildEventChangeView(
  eventId: string,
  changeKind: 'added' | 'modified',
  questWorkbench: QuestWorkbench,
): StoryChangeEventView | undefined {
  const { campaign, names, eventById, encounterLabels } = questWorkbench.index;
  const event = eventById.get(eventId);
  if (!event) return undefined;
  const trigger = eventTriggerText(event, names);
  return {
    changeKind,
    changeLabel: changeKind === 'added' ? '新增事件' : '改写事件',
    title: eventLabelFor(names, eventId),
    triggerType: trigger.type,
    trigger: trigger.label,
    condition: event.condition ? storyConditionText(event.condition, names, encounterLabels) : undefined,
    repeat: Boolean(event.repeat),
    script: renderScript(event.script, campaign, names, encounterLabels),
  };
}

function buildDataChanges(record: BaselineQuestChangeRecord, names: NameBook): StoryChangeDataItem[] {
  const items: StoryChangeDataItem[] = [];
  for (const drop of record.dropChanges) {
    const enemy = resolveEnemyName(names, drop.enemyId);
    const item = resolveItemName(names, drop.itemId);
    const rateText = drop.beforeThreshold === null
      ? `新增掉落，掉率 ${drop.afterThreshold}%`
      : `掉率 ${drop.beforeThreshold}% → ${drop.afterThreshold}%`;
    items.push({
      kind: 'drop',
      kindLabel: '掉落调整',
      text: `「${enemy}」掉落「${item}」：${rateText}`,
    });
  }
  if (record.addedEnemyRuleCount > 0) {
    items.push({
      kind: 'enemy-rule',
      kindLabel: '防重刷新规则',
      text: `新增 ${record.addedEnemyRuleCount} 条敌人出现条件规则，避免剧情战与地图原生刷怪冲突。`,
    });
  }
  for (const change of record.battleNameChanges) {
    items.push({
      kind: 'battle-name',
      kindLabel: '名称勘误',
      text: `战斗敌人名称修正：「${change.beforeName}」→「${change.afterName}」`,
    });
  }
  for (const spawn of record.removedMapSpawns) {
    const map = resolveMapName(names, spawn.mapId);
    const item = resolveItemName(names, spawn.itemId);
    items.push({
      kind: 'map-spawn',
      kindLabel: '清理采集点',
      text: `移除「${map}」上 ${spawn.count} 处「${item}」旧地面刷新点`,
    });
  }
  for (const note of record.preOverhaulNotes ?? []) {
    items.push({
      kind: 'history',
      kindLabel: '历史演进',
      text: note,
    });
  }
  return items;
}

function buildCounts(
  quests: readonly StoryChangeQuestSummary[],
  worldMigrations: readonly WorldMigrationSummary[],
): StoryChangesCounts {
  let completeTextOnlyQuests = 0;
  let mainOverhaul = 0;
  let memoryOverhaul = 0;
  let endgameOverhaul = 0;
  let sideOverhaul = 0;
  let fusionPolish = 0;
  let storyPolishAll = 0;
  let storyPolishDefault = 0;

  for (const quest of quests) {
    if (quest.completeTextOnly) completeTextOnlyQuests++;
    switch (quest.category) {
      case 'main-overhaul':
        mainOverhaul++;
        break;
      case 'memory-overhaul':
        memoryOverhaul++;
        break;
      case 'endgame-overhaul':
        endgameOverhaul++;
        break;
      case 'side-overhaul':
        sideOverhaul++;
        break;
      case 'fusion-polish':
        fusionPolish++;
        break;
      case 'story-polish':
        storyPolishAll++;
        if (!quest.completeTextOnly) storyPolishDefault++;
        break;
    }
  }

  return {
    totalQuests: quests.length,
    defaultVisibleQuests: quests.length - completeTextOnlyQuests,
    completeTextOnlyQuests,
    mainOverhaul,
    postgameOverhaul: memoryOverhaul + endgameOverhaul,
    memoryOverhaul,
    endgameOverhaul,
    sideAll: sideOverhaul + fusionPolish,
    sideOverhaul,
    fusionPolish,
    storyPolishDefault,
    storyPolishAll,
    worldMigrations: worldMigrations.length,
  };
}

/** 构建「剧情改动工作台」只读索引与列表摘要（纯数据模型，零 DOM / Phaser 依赖）。 */
export function buildStoryChangesWorkbench(
  campaign: Campaign,
  world: WorldIndex,
  items: ItemCatalog,
  battle: BattleCatalog,
  notesOverride?: Readonly<Record<string, StoryChangeEditorialNote>>,
): StoryChangesWorkbench {
  const questWorkbench = buildQuestWorkbench(campaign, world, items, battle);
  const notes = notesOverride ?? STORY_CHANGES_NOTES;
  const { names, orderById, quests: liveQuests, eventById } = questWorkbench.index;

  const recordByOrder = new Map<number, BaselineQuestChangeRecord>();
  const summaryByOrder = new Map<number, StoryChangeQuestSummary>();
  const questSummaries: StoryChangeQuestSummary[] = [];

  for (const record of STORY_CHANGES_BASELINE) {
    const order = orderById.get(record.questId);
    if (order === undefined) continue;
    const liveQuest = liveQuests[order - 1];
    const questSummary = questWorkbench.quests[order - 1];
    if (!liveQuest || !questSummary) continue;

    const note = notes[record.questId];
    const encounters = extractLiveEncounters(
      [...record.addedEventIds, ...record.modifiedEventIds],
      campaign,
      eventById,
      names,
    );
    const synthesized = note ? undefined : synthesizeSummaries(record, liveQuest, names, encounters);
    const originalSummary = note ? cleanText(note.originalSummary) : synthesized!.originalSummary;
    const currentSummary = note ? cleanText(note.currentSummary) : synthesized!.currentSummary;
    const tagLabels = record.tags.map(tag => STORY_CHANGE_TAG_LABELS[tag]);
    const origGoals = formatBaselineGoals(record.original, names);
    const liveGoals = liveQuest.goals.map(goal => formatGoalWithQuantity(goal.kind, goal.quantity, goalText(goal, names)));
    const origPlaces = formatBaselineActivePlaces(record.original.activeMaps, names);
    const livePlaces = placeText(liveQuest.places?.active, names);
    const battleNames = record.battleNameChanges.flatMap(change => [change.beforeName, change.afterName]);
    const dropNames = record.dropChanges.flatMap(change => [
      resolveEnemyName(names, change.enemyId),
      resolveItemName(names, change.itemId),
    ]);
    const scriptChangeCount = record.scriptDiffs.filter(diff => diff.role !== 'event').length;
    const eventChangeCount = record.addedEventIds.length + record.modifiedEventIds.length;
    const searchParts = [
      `#${order}`,
      questSummary.title,
      questSummary.groupTitle,
      questSummary.kindLabel,
      STORY_CHANGE_CATEGORY_LABELS[record.category],
      record.batchLabel,
      ...tagLabels,
      originalSummary,
      currentSummary,
      ...(note?.highlights ?? []).map(cleanText),
      ...origGoals,
      ...liveGoals,
      origPlaces,
      livePlaces,
      formatBaselineReward(record.original, names),
      rewardView(liveQuest.rewards, names).text,
      ...encounters,
      ...battleNames,
      ...dropNames,
      cleanText(record.original.description),
      cleanText(liveQuest.description),
    ];

    const summary: StoryChangeQuestSummary = {
      order,
      questId: record.questId,
      title: questSummary.title,
      groupTitle: questSummary.groupTitle,
      kind: questSummary.kind,
      kindLabel: questSummary.kindLabel,
      category: record.category,
      categoryLabel: STORY_CHANGE_CATEGORY_LABELS[record.category],
      batchLabel: record.batchLabel,
      overhaulStage: record.overhaulStage,
      tags: record.tags,
      tagLabels,
      completeTextOnly: record.completeTextOnly,
      completeTextStatus: record.completeTextStatus,
      rewardChanged: record.rewardChanged,
      hasEditorialNote: Boolean(note),
      originalSummary,
      currentSummary,
      eventChangeCount,
      scriptChangeCount,
      questWorkbenchHref: `./quests.html#${order}`,
      searchText: searchParts.join('\n'),
    };
    recordByOrder.set(order, record);
    summaryByOrder.set(order, summary);
    questSummaries.push(summary);
  }

  questSummaries.sort((left, right) => left.order - right.order);

  const migrationByKey = new Map<string, WorldMigrationRecord>();
  const migrationSummaryByKey = new Map<string, WorldMigrationSummary>();
  const worldMigrations: WorldMigrationSummary[] = [];

  for (let i = 0; i < WORLD_STORY_MIGRATIONS.length; i++) {
    const migration = WORLD_STORY_MIGRATIONS[i];
    const tagLabels = migration.tags.map(tag => STORY_CHANGE_TAG_LABELS[tag]);
    const relatedQuestTitles = migration.relatedQuestIds
      .map(id => names.questTitles[id])
      .filter((title): title is string => Boolean(title));
    const relatedGroupTitles = migration.relatedWorldGroupKeys
      .map(key => questWorkbench.worldGroups.find(group => group.key === key)?.title)
      .filter((title): title is string => Boolean(title));
    const searchParts = [
      migration.title,
      migration.batchLabel,
      ...tagLabels,
      migration.originalSummary,
      migration.currentSummary,
      ...migration.originalPoints,
      ...migration.currentPoints,
      ...relatedQuestTitles,
      ...relatedGroupTitles,
    ];
    const summary: WorldMigrationSummary = {
      order: i + 1,
      key: migration.key,
      title: migration.title,
      batchLabel: migration.batchLabel,
      tags: migration.tags,
      tagLabels,
      originalSummary: migration.originalSummary,
      currentSummary: migration.currentSummary,
      relatedQuestCount: migration.relatedQuestIds.length,
      relatedWorldGroupCount: migration.relatedWorldGroupKeys.length,
      relatedEventCount: migration.relatedEventIds.length,
      searchText: searchParts.join('\n'),
    };
    migrationByKey.set(migration.key, migration);
    migrationSummaryByKey.set(migration.key, summary);
    worldMigrations.push(summary);
  }

  return {
    meta: STORY_CHANGES_BASELINE_META,
    counts: buildCounts(questSummaries, worldMigrations),
    quests: questSummaries,
    worldMigrations,
    questWorkbench,
    index: {
      questWorkbench,
      notes,
      recordByOrder,
      summaryByOrder,
      migrationByKey,
      migrationSummaryByKey,
    },
  };
}

/** 按正式游玩序号构建单条任务的「原版 vs 现版」完整改动详情。 */
export function buildStoryChangeQuestDetail(
  workbench: StoryChangesWorkbench,
  order: number,
): StoryChangeQuestDetail | undefined {
  const record = workbench.index.recordByOrder.get(order);
  const summary = workbench.index.summaryByOrder.get(order);
  if (!record || !summary) return undefined;

  const questDetail = buildQuestDetail(workbench.questWorkbench, order);
  const liveQuest = workbench.questWorkbench.index.quests[order - 1];
  if (!questDetail || !liveQuest) return undefined;

  const { campaign, names, eventById, encounterLabels } = workbench.questWorkbench.index;
  const encounters = extractLiveEncounters(
    [...record.addedEventIds, ...record.modifiedEventIds],
    campaign,
    eventById,
    names,
  );
  const note = workbench.index.notes[record.questId];
  const highlights = note?.highlights
    ? note.highlights.map(item => cleanText(item))
    : synthesizeSummaries(record, liveQuest, names, encounters).highlights;

  const originalFacts: StoryChangeOriginalFacts = {
    completion: completionLabel(record.original.completion),
    goals: formatBaselineGoals(record.original, names),
    handover: formatBaselineHandover(record.original.handoverItems, names),
    activePlaces: formatBaselineActivePlaces(record.original.activeMaps, names),
    dialogueSummary: formatBaselineDialogueSummary(record.original),
    rewardSummary: formatBaselineReward(record.original, names),
    description: cleanText(record.original.description),
    ...(record.original.completeText !== undefined
      ? { completeText: cleanText(record.original.completeText) }
      : {}),
  };

  const currentFacts: StoryChangeCurrentFacts = {
    completion: completionLabel(liveQuest.completion),
    goals: formatLiveGoals(liveQuest, questDetail, names),
    handover: formatLiveHandover(liveQuest, names),
    activePlaces: placeText(liveQuest.places?.active, names),
    dialogueSummary: formatCurrentDialogueSummary(liveQuest, campaign, questDetail),
    rewardSummary: questDetail.overview.rewards,
    rewardUnchanged: !record.rewardChanged,
    description: cleanText(liveQuest.description),
    ...(liveQuest.completeText !== undefined
      ? { completeText: cleanText(liveQuest.completeText) }
      : {}),
    completeTextNote: questDetail.texts.completeTextNote,
    encounters,
    targetChangesCount: liveQuest.targetChanges?.length ?? 0,
  };

  const eventChanges: StoryChangeEventView[] = [];
  for (const eventId of record.addedEventIds) {
    const view = buildEventChangeView(eventId, 'added', workbench.questWorkbench);
    if (view) eventChanges.push(view);
  }
  for (const eventId of record.modifiedEventIds) {
    const view = buildEventChangeView(eventId, 'modified', workbench.questWorkbench);
    if (view) eventChanges.push(view);
  }

  const scriptChanges: StoryChangeScriptView[] = [];
  for (const diff of record.scriptDiffs) {
    if (diff.role === 'event') continue;
    const currentScript = campaign.scripts[diff.scriptName]
      ? renderScript(diff.scriptName, campaign, names, encounterLabels)
      : undefined;
    scriptChanges.push({
      role: diff.role,
      roleLabel: SCRIPT_ROLE_LABELS[diff.role],
      changeKind: diff.changeKind,
      changeLabel: SCRIPT_CHANGE_KIND_LABELS[diff.changeKind],
      beforeLines: diff.beforeLines,
      afterLines: diff.afterLines,
      beforeSamples: (diff.beforeSamples ?? []).map(sample => cleanText(sample)),
      afterSamples: (diff.afterSamples ?? []).map(sample => cleanText(sample)),
      ...(currentScript ? { currentScript } : {}),
    });
  }

  const dataChanges = buildDataChanges(record, names);

  return {
    order,
    summary,
    highlights,
    originalFacts,
    currentFacts,
    completeTextStatusLabel: COMPLETE_TEXT_CHANGE_LABELS[record.completeTextStatus],
    eventChanges,
    scriptChanges,
    dataChanges,
    questWorkbenchHref: summary.questWorkbenchHref,
  };
}

/** 按键构建单条世界机制迁移详情（含可跳转任务、世界剧情组和关联事件剧本）。 */
export function buildWorldMigrationDetail(
  workbench: StoryChangesWorkbench,
  key: string,
): WorldMigrationDetail | undefined {
  const migration = workbench.index.migrationByKey.get(key);
  const summary = workbench.index.migrationSummaryByKey.get(key);
  if (!migration || !summary) return undefined;

  const { names, orderById } = workbench.questWorkbench.index;
  const relatedQuests: WorldMigrationQuestLink[] = [];
  for (const questId of migration.relatedQuestIds) {
    const order = orderById.get(questId);
    if (order === undefined) continue;
    const title = names.questTitles[questId];
    if (!title) continue;
    relatedQuests.push({
      order,
      title,
      href: `./quests.html#${order}`,
    });
  }

  const relatedWorldGroups: WorldMigrationGroupLink[] = [];
  for (const groupKey of migration.relatedWorldGroupKeys) {
    const group = workbench.questWorkbench.worldGroups.find(candidate => candidate.key === groupKey);
    if (!group) continue;
    relatedWorldGroups.push({
      key: group.key,
      title: group.title,
      href: `./quests.html#world-${group.key}`,
    });
  }

  const relatedEvents: StoryChangeEventView[] = [];
  for (const eventId of migration.relatedEventIds) {
    const view = buildEventChangeView(eventId, 'added', workbench.questWorkbench);
    if (view) relatedEvents.push(view);
  }

  const externalLink = migration.externalLink
    ? {
        href: migration.externalLink.href.startsWith('./')
          ? migration.externalLink.href
          : `./${migration.externalLink.href}`,
        label: migration.externalLink.label,
      }
    : undefined;

  return {
    order: summary.order,
    total: workbench.worldMigrations.length,
    summary,
    originalPoints: migration.originalPoints,
    currentPoints: migration.currentPoints,
    relatedQuests,
    relatedWorldGroups,
    relatedEvents,
    ...(externalLink ? { externalLink } : {}),
  };
}

export function matchesCategoryFilter(
  category: StoryChangeQuestSummary['category'],
  filter: StoryChangeFilter,
): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'main-overhaul':
      return category === 'main-overhaul';
    case 'postgame-overhaul':
      return category === 'memory-overhaul' || category === 'endgame-overhaul';
    case 'side-all':
      return category === 'side-overhaul' || category === 'fusion-polish';
    case 'story-polish':
      return category === 'story-polish';
    case 'world-migration':
      return false;
  }
}

function matchesQuery(searchText: string, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return searchText.toLowerCase().includes(needle);
}

/** 按分类筛选、关键字和「仅接入完成台词」开关过滤任务改动列表。 */
export function filterStoryChangeQuests(
  workbench: StoryChangesWorkbench,
  filter: StoryChangeFilter,
  query: string,
  includeCompleteTextOnly: boolean,
): StoryChangeQuestSummary[] {
  if (filter === 'world-migration') return [];
  return workbench.quests.filter(summary =>
    matchesCategoryFilter(summary.category, filter)
    && (includeCompleteTextOnly || !summary.completeTextOnly)
    && matchesQuery(summary.searchText, query));
}

/** 按分类筛选与关键字过滤世界机制迁移列表（仅在 `all` 与 `world-migration` 视图下展示）。 */
export function filterWorldMigrations(
  workbench: StoryChangesWorkbench,
  filter: StoryChangeFilter,
  query: string,
): WorldMigrationSummary[] {
  if (filter !== 'all' && filter !== 'world-migration') return [];
  return workbench.worldMigrations.filter(summary => matchesQuery(summary.searchText, query));
}
