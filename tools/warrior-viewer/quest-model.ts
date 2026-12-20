import type { BattleCatalog } from '../../src/domain/battle.ts';
import type { Campaign, CampaignItemDropRule, CampaignQuest } from '../../src/domain/campaign.ts';
import type { DialogueLine, QuestGroupDefinition, StoryCondition, WorldIndex } from '../../src/domain/content.ts';
import type { ItemCatalog } from '../../src/domain/items.ts';
import { questTextParts, type QuestTextPart } from '../../src/domain/quest-text.ts';
import { storyConditionReferences } from '../../src/domain/story-condition.ts';
import type { ScriptOwner, StoryEvent, StoryNode, StoryScript } from '../../src/domain/story-graph.ts';
import {
  actorLabel, buildNameBook, completionLabel, eventLabelFor, eventTriggerText,
  goalText, itemLabel, mapLabel, placeText, questGroupTitle, questTitle, rewardView,
  type NameBook, type TriggerDescription,
} from './quest-format.ts';
import {
  buildEncounterLabels, renderScript, scriptSearchText, scriptStats, storyConditionText,
  type ScriptView,
} from './quest-script.ts';

export interface QuestLink {
  order: number;
  title: string;
}

export interface QuestSummary {
  order: number;
  id: string;
  title: string;
  groupTitle: string;
  kind: 'main' | 'side';
  kindLabel: string;
  repeat: boolean;
  completion: string;
  acceptType: string;
  deliveryType: string;
  giverName: string;
  deliveryName: string;
  eventCount: number;
  dialogueLines: number;
  stageCount: number;
  gaps: string[];
  searchText: string;
}

export interface OrderIssue {
  order: number;
  title: string;
  text: string;
}

export interface WorkbenchTotal {
  quests: number;
  main: number;
  side: number;
  worldEvents: number;
  worldGroups: number;
  itemDropRules: number;
  withGaps: number;
  orderIssues: number;
}

export interface TriggerCard {
  kind: 'event' | 'offer-script' | 'complete-script' | 'post-complete-event' | 'chain' | 'giver-fallback' | 'delivery-fallback' | 'pending' | 'interaction' | 'none';
  type: string;
  label: string;
  detail?: string;
  condition?: string;
  hasDedicatedDialogue: boolean;
  script?: ScriptView;
}

export type EventRelation = 'quest-progress' | 'story-scene' | 'world';

export interface ProgressEventView {
  eventLabel: string;
  triggerType: string;
  triggerLabel: string;
  condition?: string;
  relation: EventRelation;
  repeat: boolean;
  script?: ScriptView;
}

export interface ItemDropRuleView {
  label: string;
  itemName: string;
  quantity: number;
  condition: string;
}

export interface WorldStoryGroupSummary {
  order: number;
  key: string;
  title: string;
  subtitle: string;
  maps: string[];
  eventCount: number;
  dialogueLines: number;
  stageCount: number;
  repeatCount: number;
  dropRuleCount: number;
  searchText: string;
}

export interface WorldStoryGroupDetail {
  order: number;
  total: number;
  summary: WorldStoryGroupSummary;
  events: ProgressEventView[];
  dropRules: ItemDropRuleView[];
}

export type CompleteTextStatus =
  | 'npc-dialogue'
  | 'narration'
  | 'screen-narration'
  | 'rewritten'
  | 'missing'
  | 'not-wired';

const COMPLETE_TEXT_STATUS_LABELS: Record<CompleteTextStatus, string> = {
  'npc-dialogue': '已作为 NPC 对白写入交付剧情',
  narration: '已作为系统旁白写入交付剧情',
  'screen-narration': '已作为黑幕旁白写入交付剧情',
  rewritten: '原文未逐字出现，交付剧情使用改写版',
  missing: '没有登记完成台词',
  'not-wired': '尚未接入',
};

export interface QuestTextViews {
  description: QuestTextPart[];
  guidance: { available: string; active: string; ready?: string; completed?: string };
  progress: QuestTextPart[];
  progressNote: string;
  completeText: QuestTextPart[];
  completeTextStatus: CompleteTextStatus;
  completeTextNote: string;
}

export interface QuestRelations {
  previous: QuestLink[];
  next: QuestLink[];
  group: QuestLink[];
}

export interface QuestDetail {
  order: number;
  total: number;
  summary: QuestSummary;
  header: {
    title: string;
    groupTitle: string;
    kindLabel: string;
    repeatText: string;
    completionText: string;
  };
  overview: {
    acceptText: string;
    acceptDetail?: string;
    goals: string[];
    deliverText: string;
    deliverDetail?: string;
    rewards: string;
    giver: string;
    delivery: string;
    availableWhen: string;
    availablePlace: string;
    activePlace: string;
    readyPlace: string;
  };
  texts: QuestTextViews;
  accept: { cards: TriggerCard[] };
  during: { events: ProgressEventView[] };
  complete: { cards: TriggerCard[] };
  afterComplete: { events: ProgressEventView[] };
  relations: QuestRelations;
  gaps: string[];
}

export interface QuestWorkbenchIndex {
  campaign: Campaign;
  names: NameBook;
  encounterLabels: ReadonlyMap<string, string>;
  quests: readonly CampaignQuest[];
  orderById: ReadonlyMap<string, number>;
  groupById: ReadonlyMap<string, QuestGroupDefinition>;
  eventById: ReadonlyMap<string, StoryEvent>;
  acceptScripts: ReadonlyMap<string, readonly string[]>;
  completeScripts: ReadonlyMap<string, readonly string[]>;
  postCompleteEvents: ReadonlyMap<string, readonly string[]>;
  worldGroupEvents: ReadonlyMap<string, readonly string[]>;
  worldGroupDropRules: ReadonlyMap<string, readonly CampaignItemDropRule[]>;
  scriptStats: ReadonlyMap<string, { dialogueLines: number; stageCount: number }>;
  scriptSearch: ReadonlyMap<string, string>;
}

export interface QuestWorkbench {
  names: NameBook;
  quests: QuestSummary[];
  worldGroups: WorldStoryGroupSummary[];
  orderIssues: OrderIssue[];
  total: WorkbenchTotal;
  index: QuestWorkbenchIndex;
}

interface TriggerSeed {
  kind: TriggerCard['kind'];
  type: string;
  label: string;
  detail?: string;
  condition?: string;
  scriptName?: string;
}

interface WorldGroupSpec {
  key: string;
  title: string;
  subtitle: string;
}

const WORLD_GROUP_SPECS: readonly WorldGroupSpec[] = [
  { key: 'epilogue', title: '终局与片尾演出', subtitle: '主线终局过场、瑟林湖结局与制作人名单' },
  { key: 'memory-hub', title: '凯恩的记忆 · 入口与跨层传送', subtitle: '开启记忆之门过场、帝国首都记忆之门与 1–5 层选层传送' },
  { key: 'memory-1', title: '凯恩的记忆 · 第 1 层', subtitle: '第 1 层艾丽尼娅引导、3 场首领战后与通往第 2 层祭坛' },
  { key: 'memory-2', title: '凯恩的记忆 · 第 2 层', subtitle: '第 2 层艾丽尼娅引导、3 场首领战后与通往第 3 层祭坛' },
  { key: 'memory-3', title: '凯恩的记忆 · 第 3 层', subtitle: '第 3 层艾丽尼娅引导、3 场首领战后与通往第 4 层祭坛' },
  { key: 'memory-4', title: '凯恩的记忆 · 第 4 层', subtitle: '第 4 层艾丽尼娅引导、3 场首领战后与通往最终层祭坛' },
  { key: 'memory-5', title: '凯恩的记忆 · 最终层', subtitle: '最终层艾丽尼娅引导与卓拉德、费罗赛普妮、黑暗的影子三连战' },
  { key: 'exile-doors', title: '流放之地 6–7 层机关与钥匙掉落', subtitle: '流放之地 6 封门与钥匙掉落规则、流放之地 7 未知开关' },
  { key: 'world-misc', title: '其他世界路障与空白事件', subtitle: '跨任务章节封锁路障与开局/地牢历史空白触发' },
];

interface PositiveConditionDeps {
  events: Set<string>;
  encounters: Set<string>;
  flags: Set<string>;
  choices: Set<string>;
}

interface EventScriptOutputs {
  encounters: Set<string>;
  flags: Set<string>;
  allFlags: Set<string>;
  choices: Set<string>;
  stageMaps: Set<string>;
}

interface DisambiguatedNearInfo {
  baseLabel: string;
  seq: number;
}

interface EventEntry {
  id: string;
  relation: EventRelation;
}

function addToMap(map: Map<string, string[]>, id: string, value: string): void {
  const list = map.get(id);
  if (!list) map.set(id, [value]);
  else if (!list.includes(value)) list.push(value);
}

function compareEventIds(left: string, right: string): number {
  const leftMatch = /^event-(\d+)$/.exec(left);
  const rightMatch = /^event-(\d+)$/.exec(right);
  if (leftMatch && rightMatch) return Number(leftMatch[1]) - Number(rightMatch[1]);
  return left.localeCompare(right, 'en', { numeric: true });
}

function positiveConditionDeps(
  condition: StoryCondition | undefined,
  out: PositiveConditionDeps = {
    events: new Set(),
    encounters: new Set(),
    flags: new Set(),
    choices: new Set(),
  },
): PositiveConditionDeps {
  if (!condition) return out;
  switch (condition.type) {
    case 'all':
    case 'any':
      for (const child of condition.conditions) positiveConditionDeps(child, out);
      break;
    case 'not':
      break;
    case 'event':
      if (condition.status === 'completed' || condition.status === 'waiting' || condition.status === 'running') {
        out.events.add(condition.event);
      }
      break;
    case 'encounter':
      out.encounters.add(condition.encounter);
      break;
    case 'flag':
      if (condition.value !== false) out.flags.add(condition.flag);
      break;
    case 'flag-count':
      if ((condition.atLeast ?? 0) > 0) {
        for (const entry of condition.flags) {
          if ((entry.weight ?? 1) > 0) out.flags.add(entry.flag);
        }
      }
      break;
    case 'choice':
      out.choices.add(condition.choice);
      break;
    default:
      break;
  }
  return out;
}

function negatedEventRefs(condition: StoryCondition | undefined, inNot = false, out: string[] = []): string[] {
  if (!condition) return out;
  switch (condition.type) {
    case 'all':
    case 'any':
      for (const child of condition.conditions) negatedEventRefs(child, inNot, out);
      break;
    case 'not':
      negatedEventRefs(condition.condition, !inNot, out);
      break;
    case 'event':
      if (inNot && !out.includes(condition.event)) out.push(condition.event);
      break;
    default:
      break;
  }
  return out;
}

function requiresQuestCompletedPositively(condition: StoryCondition | undefined, questId: string): boolean {
  if (!condition) return false;
  switch (condition.type) {
    case 'quest':
      return condition.quest === questId && condition.status === 'completed';
    case 'all':
      return condition.conditions.some(child => requiresQuestCompletedPositively(child, questId));
    case 'any':
      return condition.conditions.length > 0
        && condition.conditions.every(child => requiresQuestCompletedPositively(child, questId));
    case 'not':
      return false;
    default:
      return false;
  }
}

function collectStageMaps(action: StoryNode['presentation'][number], out: Set<string>): void {
  if (action.type === 'stage') out.add(action.map);
  else if (action.type === 'parallel') {
    for (const child of action.actions) collectStageMaps(child, out);
  }
}

function scriptOutputs(scriptName: string, campaign: Campaign): EventScriptOutputs {
  const out: EventScriptOutputs = {
    encounters: new Set(),
    flags: new Set(),
    allFlags: new Set(),
    choices: new Set(),
    stageMaps: new Set(),
  };
  const script = campaign.scripts[scriptName];
  if (!script) return out;
  for (const node of script.nodes) {
    if (node.stage?.map) out.stageMaps.add(node.stage.map);
    for (const action of node.presentation) collectStageMaps(action, out.stageMaps);
    if (node.exit.type === 'waitEncounter') {
      out.encounters.add(node.exit.encounter.id);
      if (node.exit.encounter.definitionId) out.encounters.add(node.exit.encounter.definitionId);
    } else if (node.exit.type === 'choice') {
      out.choices.add(node.exit.choice);
    }
    for (const command of node.commands) {
      if (command.type === 'encounter') {
        out.encounters.add(command.encounter.id);
        if (command.encounter.definitionId) out.encounters.add(command.encounter.definitionId);
      } else if (command.type === 'world' && command.command.kind === 'encounter') {
        out.encounters.add(command.command.encounter.id);
        if (command.command.encounter.definitionId) out.encounters.add(command.command.encounter.definitionId);
      } else if (command.type === 'flag') {
        out.allFlags.add(command.flag);
        if (command.value !== false) out.flags.add(command.flag);
      } else if (command.type === 'world' && command.command.kind === 'flag') {
        out.allFlags.add(command.command.id);
        if (command.command.value !== false) out.flags.add(command.command.id);
      }
    }
  }
  return out;
}

function eventScriptOutputs(event: StoryEvent, campaign: Campaign): EventScriptOutputs {
  return scriptOutputs(event.script, campaign);
}

/** 按条件依赖做稳定 Kahn 拓扑排序，平手或成环时按自然事件编号顺序兜底。 */
export function sortEventsChronologically(
  eventIds: readonly string[],
  index: Pick<QuestWorkbenchIndex, 'campaign' | 'eventById'>,
): string[] {
  const ids = [...new Set(eventIds)].filter(id => index.eventById.has(id));
  if (ids.length <= 1) return ids;
  const idSet = new Set(ids);
  const byEncounter = new Map<string, string[]>();
  const byFlag = new Map<string, string[]>();
  const byChoice = new Map<string, string[]>();

  for (const id of ids) {
    const event = index.eventById.get(id);
    if (!event) continue;
    const outputs = eventScriptOutputs(event, index.campaign);
    for (const enc of outputs.encounters) addToMap(byEncounter, enc, id);
    for (const flag of outputs.flags) addToMap(byFlag, flag, id);
    for (const choice of outputs.choices) addToMap(byChoice, choice, id);
  }

  const outgoing = new Map<string, Set<string>>(ids.map(id => [id, new Set()]));
  const inDegree = new Map<string, number>(ids.map(id => [id, 0]));
  const addEdge = (from: string, to: string): void => {
    if (from === to || !idSet.has(from) || !idSet.has(to)) return;
    const targets = outgoing.get(from);
    if (!targets || targets.has(to)) return;
    targets.add(to);
    inDegree.set(to, (inDegree.get(to) ?? 0) + 1);
  };

  for (const id of ids) {
    const event = index.eventById.get(id);
    if (!event) continue;
    const deps = positiveConditionDeps(event.condition);
    for (const dep of deps.events) addEdge(dep, id);
    for (const enc of deps.encounters) {
      for (const from of byEncounter.get(enc) ?? []) addEdge(from, id);
    }
    for (const flag of deps.flags) {
      for (const from of byFlag.get(flag) ?? []) addEdge(from, id);
    }
    for (const choice of deps.choices) {
      for (const from of byChoice.get(choice) ?? []) addEdge(from, id);
    }
  }

  const compareCycleCandidates = (left: string, right: string): number => {
    const leftChoice = index.eventById.get(left)?.source === 'choice' ? 1 : 0;
    const rightChoice = index.eventById.get(right)?.source === 'choice' ? 1 : 0;
    if (leftChoice !== rightChoice) return leftChoice - rightChoice;
    return compareEventIds(left, right);
  };

  const ready = ids.filter(id => (inDegree.get(id) ?? 0) === 0).sort(compareEventIds);
  const result: string[] = [];
  const placed = new Set<string>();
  while (result.length < ids.length) {
    const next = ready.length > 0
      ? ready.shift()
      : ids.filter(id => !placed.has(id)).sort(compareCycleCandidates)[0];
    if (!next || placed.has(next)) break;
    placed.add(next);
    result.push(next);
    for (const to of outgoing.get(next) ?? []) {
      if (placed.has(to)) continue;
      const deg = (inDegree.get(to) ?? 1) - 1;
      inDegree.set(to, deg);
      if (deg === 0) {
        ready.push(to);
        ready.sort(compareEventIds);
      }
    }
  }
  return result;
}

function collectAllLeaves(condition: StoryCondition | undefined, out: StoryCondition[] = []): StoryCondition[] {
  if (!condition) return out;
  if (condition.type === 'all') {
    for (const child of condition.conditions) collectAllLeaves(child, out);
  } else {
    out.push(condition);
  }
  return out;
}

/**
 * 仅当事件条件要求单一任务 `completed` 且其余合取子条件均属于进行中前置（`quest: active`）时，
 * 才判定为该任务交付后立即触发的后续事件；多任务汇聚或事件门控条件不计入，避免掩盖真实交付缺口。
 */
function immediatePostCompleteQuest(condition: StoryCondition | undefined): string | undefined {
  const leaves = collectAllLeaves(condition);
  let completedQuest: string | undefined;
  for (const leaf of leaves) {
    if (leaf.type === 'quest' && leaf.status === 'completed') {
      if (completedQuest && completedQuest !== leaf.quest) return undefined;
      completedQuest = leaf.quest;
    } else if (leaf.type === 'quest' && leaf.status === 'active') {
      continue;
    } else {
      return undefined;
    }
  }
  return completedQuest;
}

function personName(names: NameBook, id: string | undefined, fallback: string): string {
  const label = actorLabel(names, id);
  return label === '未知人物' ? fallback : label;
}

function ownerSeeds(
  owner: ScriptOwner | undefined,
  scriptName: string,
  context: 'accept' | 'complete',
  questId: string,
  index: QuestWorkbenchIndex,
): TriggerSeed[] {
  if (!owner) {
    return [{ kind: context === 'accept' ? 'offer-script' : 'complete-script', type: context === 'accept' ? '剧情接取' : '剧情交付', label: context === 'accept' ? '由剧情接取' : '由剧情交付', scriptName }];
  }
  switch (owner.kind) {
    case 'event': {
      const event = index.eventById.get(owner.event);
      if (!event) {
        return [{
          kind: 'event',
          type: context === 'accept' ? '剧情接取' : '剧情交付',
          label: context === 'accept' ? '剧情推进时自动播放' : '剧情推进时自动交付',
          scriptName,
        }];
      }
      const trigger = eventTriggerText(event, index.names);
      return [{
        kind: 'event',
        type: trigger.type,
        label: trigger.label,
        condition: event.condition ? storyConditionText(event.condition, index.names, index.encounterLabels) : undefined,
        scriptName,
      }];
    }
    case 'quest': {
      const ownerQuest = index.campaign.quests.find(candidate => candidate.id === owner.quest);
      const ownerTitle = questTitle(index.names, owner.quest);
      const sameQuest = owner.quest === questId;
      if (owner.role === 'offer' && context === 'accept' && sameQuest) {
        return [{
          kind: 'offer-script',
          type: '对话接取',
          label: `与「${personName(index.names, ownerQuest?.giver ?? ownerQuest?.giverCharacterId, '发布人')}」对话接取`,
          scriptName,
        }];
      }
      if (owner.role === 'complete' && context === 'complete' && sameQuest) {
        return [{
          kind: 'complete-script',
          type: '对话交付',
          label: `与「${personName(index.names, ownerQuest?.delivery ?? ownerQuest?.deliveryCharacterId, '交付人')}」对话交付`,
          scriptName,
        }];
      }
      if (owner.role === 'offer') {
        return [{
          kind: context === 'accept' ? 'offer-script' : 'complete-script',
          type: context === 'accept' ? '剧情接取' : '剧情交付',
          label: context === 'accept'
            ? `在「${ownerTitle}」的接取剧情中接取`
            : `在「${ownerTitle}」的接取剧情中结算`,
          scriptName,
        }];
      }
      return [{
        kind: context === 'accept' ? 'offer-script' : 'complete-script',
        type: context === 'accept' ? '剧情接取' : '剧情交付',
        label: context === 'accept'
          ? `完成「${ownerTitle}」后自动接取`
          : `完成「${ownerTitle}」后自动交付`,
        scriptName,
      }];
    }
    case 'quest-chain':
      return [{
        kind: 'chain',
        type: context === 'accept' ? '自动接取' : '自动交付',
        label: context === 'accept'
          ? `完成「${questTitle(index.names, owner.from)}」后自动接取`
          : `完成「${questTitle(index.names, owner.to)}」后自动交付`,
        scriptName,
      }];
    case 'shared':
      return owner.owners.flatMap(child => ownerSeeds(child, scriptName, context, questId, index));
    default:
      return [];
  }
}

function acceptSeeds(index: QuestWorkbenchIndex, quest: CampaignQuest): TriggerSeed[] {
  const scripts = index.acceptScripts.get(quest.id) ?? [];
  const seeds = scripts.flatMap(scriptName => {
    const definition: StoryScript | undefined = index.campaign.scripts[scriptName];
    return ownerSeeds(definition?.owner, scriptName, 'accept', quest.id, index);
  });
  if (!quest.interactionEvent) {
    const giver = quest.giver ?? quest.giverCharacterId;
    if (!scripts.length) {
      if (giver) {
        seeds.push({
          kind: 'giver-fallback',
          type: '对话接取',
          label: `与「${personName(index.names, giver, '发布人')}」对话接取`,
          detail: '没有专属接取对白',
        });
      } else {
        seeds.push({
          kind: 'none',
          type: '没有接取剧情',
          label: '没有找到接取剧情',
          detail: '这个任务没有接取脚本，也没有发布人。',
        });
      }
    } else if (!quest.offerScript && giver) {
      seeds.push({
        kind: 'giver-fallback',
        type: '对话接取',
        label: `也可以与「${personName(index.names, giver, '发布人')}」对话直接接取`,
        detail: '没有专属接取对白',
      });
    }
  }
  if (quest.interactionEvent) {
    const event = index.eventById.get(quest.interactionEvent);
    if (event && !scripts.includes(event.script)) {
      const trigger = eventTriggerText(event, index.names);
      seeds.push({
        kind: 'interaction',
        type: '确认事件',
        label: `确认事件：${trigger.label}`,
        condition: event.condition ? storyConditionText(event.condition, index.names, index.encounterLabels) : undefined,
        scriptName: event.script,
      });
    } else if (!event) {
      seeds.push({
        kind: 'none',
        type: '没有接取剧情',
        label: '确认事件没有找到',
        detail: '任务声明了确认事件，但内容里没有这个事件。',
      });
    }
  }
  return seeds;
}

function completeSeeds(index: QuestWorkbenchIndex, quest: CampaignQuest): TriggerSeed[] {
  const scripts = index.completeScripts.get(quest.id) ?? [];
  const seeds = scripts.flatMap(scriptName => {
    const definition: StoryScript | undefined = index.campaign.scripts[scriptName];
    return ownerSeeds(definition?.owner, scriptName, 'complete', quest.id, index);
  });
  // 确认门任务通过交互触发事件结算，运行时不会进入 NPC 对话交付分支。
  if (quest.interactionEvent) return seeds;
  const delivery = quest.delivery ?? quest.deliveryCharacterId;
  if (!scripts.length) {
    if (delivery) {
      const postEvents = index.postCompleteEvents.get(quest.id) ?? [];
      seeds.push({
        kind: 'delivery-fallback',
        type: '对话交付',
        label: `与「${personName(index.names, delivery, '交付人')}」对话完成`,
        detail: postEvents.length ? undefined : '没有专属交付对白',
      });
      for (const eventId of postEvents) {
        const event = index.eventById.get(eventId);
        if (!event) continue;
        seeds.push({
          kind: 'post-complete-event',
          type: '完成后触发',
          label: '交付后立即触发后续剧情',
          condition: event.condition ? storyConditionText(event.condition, index.names, index.encounterLabels) : undefined,
          scriptName: event.script,
        });
      }
    } else {
      seeds.push({
        kind: 'pending',
        type: '停在待交付',
        label: '任务会停在待交付，由后续剧情读取这个状态',
      });
    }
  } else if (!quest.completeScript && delivery) {
    seeds.push({
      kind: 'delivery-fallback',
      type: '对话交付',
      label: `也可以与「${personName(index.names, delivery, '交付人')}」对话直接交付`,
      detail: '没有专属交付对白',
    });
  }
  return seeds;
}

function triggerType(seeds: readonly TriggerSeed[], fallback: string): string {
  const types = [...new Set(seeds.map(seed => seed.type))];
  return types.length ? types.join(' / ') : fallback;
}

function relatedScripts(
  index: QuestWorkbenchIndex,
  quest: CampaignQuest,
  complete: readonly TriggerSeed[],
): string[] {
  const scripts: string[] = [];
  scripts.push(...(index.acceptScripts.get(quest.id) ?? []));
  scripts.push(...(index.completeScripts.get(quest.id) ?? []));
  for (const seed of complete) if (seed.scriptName) scripts.push(seed.scriptName);
  if (quest.offerScript) scripts.push(quest.offerScript);
  if (quest.completeScript) scripts.push(quest.completeScript);
  for (const eventId of quest.eventIds ?? []) {
    const event = index.eventById.get(eventId);
    if (event) scripts.push(event.script);
  }
  for (const eventId of quest.storyEventIds ?? []) {
    const event = index.eventById.get(eventId);
    if (event) scripts.push(event.script);
  }
  return [...new Set(scripts)];
}

function scriptStat(index: QuestWorkbenchIndex, scriptName: string): { dialogueLines: number; stageCount: number } {
  return index.scriptStats.get(scriptName) ?? { dialogueLines: 0, stageCount: 0 };
}

function scriptSearch(index: QuestWorkbenchIndex, scriptName: string): string {
  return index.scriptSearch.get(scriptName) ?? '';
}

function summaryGaps(
  complete: readonly TriggerSeed[],
  hasAcceptDialogue: boolean,
  hasCompleteDialogue: boolean,
): string[] {
  const gaps: string[] = [];
  if (!hasAcceptDialogue) gaps.push('没有专属接取对白。');
  if (!hasCompleteDialogue) {
    if (complete.some(seed => seed.kind === 'pending')) {
      gaps.push('任务没有交付剧情，会停在待交付，由后续剧情读取这个状态。');
    } else {
      gaps.push('没有专属交付对白。');
    }
  }
  return gaps;
}

function partitionQuestEvents(
  index: QuestWorkbenchIndex,
  quest: CampaignQuest,
  completeCardScripts: ReadonlySet<string>,
): { during: EventEntry[]; afterComplete: EventEntry[] } {
  const acceptScriptSet = new Set(index.acceptScripts.get(quest.id) ?? []);
  const completeScriptSet = new Set(index.completeScripts.get(quest.id) ?? []);
  const relationById = new Map<string, EventRelation>();
  const orderedIds: string[] = [];
  const completeOnlyEventIds = new Set<string>();
  const completeOnlyScripts = new Set<string>();

  for (const scriptName of [...completeScriptSet, ...completeCardScripts]) {
    if (!acceptScriptSet.has(scriptName)) completeOnlyScripts.add(scriptName);
  }

  const collect = (ids: readonly string[] | undefined, relation: EventRelation): void => {
    for (const eventId of ids ?? []) {
      if (relationById.has(eventId)) continue;
      const event = index.eventById.get(eventId);
      if (!event) continue;
      const isAccept = acceptScriptSet.has(event.script) || eventId === quest.interactionEvent;
      const isComplete = completeScriptSet.has(event.script) || completeCardScripts.has(event.script);
      if (isAccept) continue;
      if (isComplete) {
        completeOnlyEventIds.add(eventId);
        completeOnlyScripts.add(event.script);
        continue;
      }
      relationById.set(eventId, relation);
      orderedIds.push(eventId);
    }
  };
  collect(quest.eventIds, 'quest-progress');
  collect(quest.storyEventIds, 'story-scene');

  const afterSet = new Set<string>();
  for (const eventId of orderedIds) {
    const event = index.eventById.get(eventId);
    if (event && requiresQuestCompletedPositively(event.condition, quest.id)) afterSet.add(eventId);
  }
  const seedEncounters = new Set<string>();
  const seedFlags = new Set<string>();
  const seedChoices = new Set<string>();
  for (const scriptName of completeOnlyScripts) {
    const outputs = scriptOutputs(scriptName, index.campaign);
    for (const enc of outputs.encounters) seedEncounters.add(enc);
    for (const flag of outputs.flags) seedFlags.add(flag);
    for (const choice of outputs.choices) seedChoices.add(choice);
  }

  if (afterSet.size > 0 || completeOnlyEventIds.size > 0 || seedEncounters.size > 0 || seedFlags.size > 0 || seedChoices.size > 0) {
    const outputsById = new Map<string, EventScriptOutputs>();
    for (const eventId of orderedIds) {
      const event = index.eventById.get(eventId);
      if (event) outputsById.set(eventId, eventScriptOutputs(event, index.campaign));
    }
    let changed = true;
    while (changed) {
      changed = false;
      const afterEncounters = new Set(seedEncounters);
      const afterFlags = new Set(seedFlags);
      const afterChoices = new Set(seedChoices);
      for (const afterId of afterSet) {
        const outputs = outputsById.get(afterId);
        if (!outputs) continue;
        for (const enc of outputs.encounters) afterEncounters.add(enc);
        for (const flag of outputs.flags) afterFlags.add(flag);
        for (const choice of outputs.choices) afterChoices.add(choice);
      }
      for (const eventId of orderedIds) {
        if (afterSet.has(eventId)) continue;
        const event = index.eventById.get(eventId);
        if (!event) continue;
        const deps = positiveConditionDeps(event.condition);
        const followsAfter = [...deps.events].some(dep => afterSet.has(dep) || completeOnlyEventIds.has(dep))
          || [...deps.encounters].some(enc => afterEncounters.has(enc))
          || [...deps.flags].some(flag => afterFlags.has(flag))
          || [...deps.choices].some(choice => afterChoices.has(choice));
        if (followsAfter) {
          afterSet.add(eventId);
          changed = true;
        }
      }
    }
  }

  const duringIds = sortEventsChronologically(
    orderedIds.filter(id => !afterSet.has(id)),
    index,
  );
  const afterIds = sortEventsChronologically(
    orderedIds.filter(id => afterSet.has(id)),
    index,
  );
  const toEntry = (id: string): EventEntry => ({ id, relation: relationById.get(id) ?? 'story-scene' });
  return {
    during: duringIds.map(toEntry),
    afterComplete: afterIds.map(toEntry),
  };
}

function formatDisambiguatedEventName(info: DisambiguatedNearInfo): string {
  const match = /^在「(.+?)」与「(.+?)」交互$/.exec(info.baseLabel);
  if (match) return `「${match[1]}」「${match[2]} #${info.seq}」交互`;
  return `${info.baseLabel}（#${info.seq}）`;
}

function withDisambiguatedEvents(
  names: NameBook,
  disambiguatedNear: ReadonlyMap<string, DisambiguatedNearInfo>,
): NameBook {
  if (!disambiguatedNear.size) return names;
  const overriddenEvents: Record<string, string> = { ...names.events };
  for (const [eventId, info] of disambiguatedNear) {
    overriddenEvents[eventId] = formatDisambiguatedEventName(info);
  }
  return { ...names, events: overriddenEvents };
}

function buildEventViews(
  entries: readonly EventEntry[],
  index: QuestWorkbenchIndex,
  renderScripts: boolean,
): { views: ProgressEventView[]; disambiguatedNear: Map<string, DisambiguatedNearInfo> } {
  const raw: { event: StoryEvent; relation: EventRelation; trigger: TriggerDescription }[] = [];
  const nearLabelCount = new Map<string, number>();

  for (const entry of entries) {
    const event = index.eventById.get(entry.id);
    if (!event) continue;
    const trigger = eventTriggerText(event, index.names);
    raw.push({ event, relation: entry.relation, trigger });
    if (event.source === 'near') {
      nearLabelCount.set(trigger.label, (nearLabelCount.get(trigger.label) ?? 0) + 1);
    }
  }

  const nearLabelSeq = new Map<string, number>();
  const disambiguatedNear = new Map<string, DisambiguatedNearInfo>();
  const resolvedTriggerLabels: string[] = [];

  for (const item of raw) {
    let triggerLabel = item.trigger.label;
    if (item.event.source === 'near' && (nearLabelCount.get(triggerLabel) ?? 0) > 1) {
      const seq = (nearLabelSeq.get(triggerLabel) ?? 0) + 1;
      nearLabelSeq.set(triggerLabel, seq);
      disambiguatedNear.set(item.event.id, { baseLabel: triggerLabel, seq });
      triggerLabel = `${triggerLabel} #${seq}`;
    }
    resolvedTriggerLabels.push(triggerLabel);
  }

  const namesForConditions = withDisambiguatedEvents(index.names, disambiguatedNear);
  const views: ProgressEventView[] = raw.map((item, position) => ({
    eventLabel: eventLabelFor(index.names, item.event.id),
    triggerType: item.trigger.type,
    triggerLabel: resolvedTriggerLabels[position],
    condition: item.event.condition
      ? storyConditionText(item.event.condition, namesForConditions, index.encounterLabels)
      : undefined,
    relation: item.relation,
    repeat: item.event.repeat === true,
    script: renderScripts
      ? renderScript(item.event.script, index.campaign, index.names, index.encounterLabels)
      : undefined,
  }));

  return { views, disambiguatedNear };
}

function questSummary(
  index: QuestWorkbenchIndex,
  quest: CampaignQuest,
  order: number,
): QuestSummary {
  const group = quest.groupId ? index.groupById.get(quest.groupId) : undefined;
  const accept = acceptSeeds(index, quest);
  const complete = completeSeeds(index, quest);
  const completeCardScripts = new Set(
    complete.map(seed => seed.scriptName).filter((name): name is string => name !== undefined),
  );
  const partitioned = partitionQuestEvents(index, quest, completeCardScripts);
  const related = relatedScripts(index, quest, complete);
  let dialogueLines = 0;
  let stageCount = 0;
  for (const scriptName of related) {
    const stats = scriptStat(index, scriptName);
    dialogueLines += stats.dialogueLines;
    stageCount += stats.stageCount;
  }
  const hasAcceptDialogue = accept.some(seed => seed.scriptName && scriptStat(index, seed.scriptName).dialogueLines > 0);
  const hasCompleteDialogue = complete.some(seed => seed.scriptName && scriptStat(index, seed.scriptName).dialogueLines > 0);
  const searchText = [
    quest.title,
    questGroupTitle(index.names, quest.groupId),
    personName(index.names, quest.giver ?? quest.giverCharacterId, ''),
    personName(index.names, quest.delivery ?? quest.deliveryCharacterId, ''),
    questTextParts(quest.description).map(part => ('break' in part ? ' ' : part.text)).join(''),
    ...related.map(scriptName => scriptSearch(index, scriptName)),
  ].join('\n');
  return {
    order,
    id: quest.id,
    title: quest.title,
    groupTitle: questGroupTitle(index.names, quest.groupId),
    kind: group?.kind ?? 'side',
    kindLabel: group?.kind === 'main' ? '主线' : '支线',
    repeat: quest.repeat === true,
    completion: completionLabel(quest.completion),
    acceptType: triggerType(accept, '没有接取剧情'),
    deliveryType: triggerType(complete, '停在待交付'),
    giverName: personName(index.names, quest.giver ?? quest.giverCharacterId, '没有发布人'),
    deliveryName: personName(index.names, quest.delivery ?? quest.deliveryCharacterId, '没有交付人'),
    eventCount: partitioned.during.length + partitioned.afterComplete.length,
    dialogueLines,
    stageCount,
    gaps: summaryGaps(complete, hasAcceptDialogue, hasCompleteDialogue),
    searchText,
  };
}

function eventPrimaryMap(event: StoryEvent): string | undefined {
  return event.map ?? (event.place?.type === 'fixed' ? event.place.map : undefined);
}

function classifyWorldEvents(
  campaign: Campaign,
  eventById: ReadonlyMap<string, StoryEvent>,
): Map<string, string[]> {
  const worldEvents = campaign.events.filter(event => event.storyRole === 'world');
  const outputsById = new Map<string, EventScriptOutputs>(
    worldEvents.map(event => [event.id, eventScriptOutputs(event, campaign)]),
  );
  const groupOf = new Map<string, string>();
  const doorChoices = new Set<string>();
  const layerChoices = new Map<string, string>();

  for (const event of worldEvents) {
    const outputs = outputsById.get(event.id);
    if (!outputs) continue;
    if (outputs.flags.has('story:mem:door-unlocked') || event.near?.startsWith('door-of-memories')) {
      groupOf.set(event.id, 'memory-hub');
      for (const choice of outputs.choices) doorChoices.add(choice);
    }
  }

  for (const event of worldEvents) {
    if (groupOf.has(event.id)) continue;
    const deps = positiveConditionDeps(event.condition);
    let layer: string | undefined;
    for (const flag of deps.flags) {
      const match = /^story:mem([1-5]):/.exec(flag);
      if (match) {
        layer = match[1];
        break;
      }
    }
    if (!layer) continue;
    groupOf.set(event.id, `memory-${layer}`);
    const outputs = outputsById.get(event.id);
    if (outputs) {
      for (const choice of outputs.choices) layerChoices.set(choice, layer);
    }
  }

  for (const event of worldEvents) {
    if (groupOf.has(event.id)) continue;
    const outputs = outputsById.get(event.id);
    const deps = positiveConditionDeps(event.condition);
    let assigned: string | undefined;
    for (const choice of deps.choices) {
      const layer = layerChoices.get(choice);
      if (layer) {
        assigned = `memory-${layer}`;
        break;
      }
      if (doorChoices.has(choice)) {
        assigned = 'memory-hub';
        break;
      }
    }
    if (!assigned && outputs) {
      for (const flag of outputs.allFlags) {
        const match = /^story:mem([1-5]):/.exec(flag);
        if (match) {
          assigned = `memory-${match[1]}`;
          break;
        }
      }
    }
    if (!assigned) {
      const map = eventPrimaryMap(event);
      if (map && /^land-of-exile-[67]/.test(map)) {
        assigned = 'exile-doors';
      } else if (
        (map && /^(?:phantom-forest-2|sellen-meadows-2|lake-sellen)/.test(map))
        || [...(outputs?.stageMaps ?? [])].some(stageMap => /^(?:phantom-forest-2|sellen-meadows-2|lake-sellen)/.test(stageMap))
      ) {
        assigned = 'epilogue';
      } else {
        assigned = 'world-misc';
      }
    }
    groupOf.set(event.id, assigned);
  }

  const grouped = new Map<string, string[]>(WORLD_GROUP_SPECS.map(spec => [spec.key, []]));
  for (const event of worldEvents) {
    const key = groupOf.get(event.id) ?? 'world-misc';
    grouped.get(key)?.push(event.id);
  }
  const sortCtx = { campaign, eventById };
  for (const [key, ids] of grouped) {
    grouped.set(
      key,
      key === 'memory-hub'
        ? sortMemoryHubEvents(ids, eventById, outputsById)
        : sortEventsChronologically(ids, sortCtx),
    );
  }
  return grouped;
}

function choiceConditionDetail(condition: StoryCondition | undefined): { choice: string; optionIndex: number } | undefined {
  if (!condition) return undefined;
  switch (condition.type) {
    case 'choice': {
      const match = /^option-(\d+)$/.exec(condition.value);
      return { choice: condition.choice, optionIndex: match ? Number(match[1]) : 99 };
    }
    case 'all':
    case 'any':
      for (const child of condition.conditions) {
        const found = choiceConditionDetail(child);
        if (found) return found;
      }
      return undefined;
    default:
      return undefined;
  }
}

/** 记忆之门入口组按推进层序排布：开启过场 → 首次开门 → 1–5 层门，各层选层/返回分支紧跟所属门后。 */
function sortMemoryHubEvents(
  ids: readonly string[],
  eventById: ReadonlyMap<string, StoryEvent>,
  outputsById: ReadonlyMap<string, EventScriptOutputs>,
): string[] {
  const tierByChoice = new Map<string, number>();
  const tierOf = (event: StoryEvent): { tier: number; sub: number } => {
    const outputs = outputsById.get(event.id);
    if (outputs?.flags.has('story:mem:door-unlocked')) return { tier: 0, sub: 0 };
    const deps = positiveConditionDeps(event.condition);
    if (deps.flags.has('story:mem:door-unlocked')) return { tier: 1, sub: 0 };
    for (const flag of deps.flags) {
      const match = /^story:mem([1-5]):active$/.exec(flag);
      if (match) return { tier: 1 + Number(match[1]), sub: 0 };
    }
    const choiceInfo = choiceConditionDetail(event.condition);
    if (choiceInfo && tierByChoice.has(choiceInfo.choice)) {
      return { tier: tierByChoice.get(choiceInfo.choice) ?? 99, sub: 1 + choiceInfo.optionIndex };
    }
    return { tier: 99, sub: 0 };
  };

  for (const id of ids) {
    const event = eventById.get(id);
    if (!event) continue;
    const rank = tierOf(event);
    if (rank.tier >= 1 && rank.tier <= 6) {
      for (const choice of outputsById.get(id)?.choices ?? []) {
        tierByChoice.set(choice, rank.tier);
      }
    }
  }

  return [...ids].sort((left, right) => {
    const leftEvent = eventById.get(left);
    const rightEvent = eventById.get(right);
    const leftRank = leftEvent ? tierOf(leftEvent) : { tier: 99, sub: 0 };
    const rightRank = rightEvent ? tierOf(rightEvent) : { tier: 99, sub: 0 };
    if (leftRank.tier !== rightRank.tier) return leftRank.tier - rightRank.tier;
    if (leftRank.sub !== rightRank.sub) return leftRank.sub - rightRank.sub;
    return compareEventIds(left, right);
  });
}

function assignItemDropRules(
  campaign: Campaign,
  worldGroupEvents: ReadonlyMap<string, readonly string[]>,
): Map<string, CampaignItemDropRule[]> {
  const eventToGroup = new Map<string, string>();
  for (const [key, ids] of worldGroupEvents) {
    for (const id of ids) eventToGroup.set(id, key);
  }
  const byGroup = new Map<string, CampaignItemDropRule[]>(WORLD_GROUP_SPECS.map(spec => [spec.key, []]));
  for (const rule of campaign.itemDropRules ?? []) {
    let targetGroup = 'world-misc';
    for (const eventId of storyConditionReferences(rule.condition).events) {
      const matched = eventToGroup.get(eventId);
      if (matched) {
        targetGroup = matched;
        break;
      }
    }
    byGroup.get(targetGroup)?.push(rule);
  }
  return byGroup;
}

function buildDropRuleViews(
  rules: readonly CampaignItemDropRule[],
  disambiguatedNear: ReadonlyMap<string, DisambiguatedNearInfo>,
  index: QuestWorkbenchIndex,
): ItemDropRuleView[] {
  if (!rules.length) return [];
  const namesForRules = withDisambiguatedEvents(index.names, disambiguatedNear);

  const itemTotals = new Map<string, number>();
  for (const rule of rules) {
    const name = itemLabel(index.names, rule.item);
    itemTotals.set(name, (itemTotals.get(name) ?? 0) + 1);
  }
  const itemSeq = new Map<string, number>();

  return rules.map(rule => {
    const itemName = itemLabel(index.names, rule.item);
    const negated = negatedEventRefs(rule.condition);
    const allRefs = [...storyConditionReferences(rule.condition).events];
    const matchedInfo = negated.map(id => disambiguatedNear.get(id)).find(Boolean)
      ?? allRefs.map(id => disambiguatedNear.get(id)).find(Boolean);

    let label: string;
    if (matchedInfo) {
      const match = /^在「(.+?)」与「(.+?)」交互$/.exec(matchedInfo.baseLabel);
      label = match
        ? `${match[1]}「${match[2]} #${matchedInfo.seq}」${itemName}`
        : `${matchedInfo.baseLabel} #${matchedInfo.seq} ${itemName}`;
    } else if ((itemTotals.get(itemName) ?? 0) > 1) {
      const seq = (itemSeq.get(itemName) ?? 0) + 1;
      itemSeq.set(itemName, seq);
      label = `「${itemName}」关联掉落 #${seq}`;
    } else {
      label = `「${itemName}」剧情掉落`;
    }

    return {
      label,
      itemName,
      quantity: rule.quantity,
      condition: storyConditionText(rule.condition, namesForRules, index.encounterLabels),
    };
  });
}

function worldGroupMaps(eventIds: readonly string[], index: QuestWorkbenchIndex): string[] {
  const maps: string[] = [];
  const seen = new Set<string>();
  const addMap = (mapId: string | undefined): void => {
    if (!mapId || !index.names.maps[mapId] || seen.has(mapId)) return;
    seen.add(mapId);
    maps.push(mapLabel(index.names, mapId));
  };
  for (const eventId of eventIds) {
    const event = index.eventById.get(eventId);
    if (!event) continue;
    addMap(event.map);
    if (event.place?.type === 'fixed') addMap(event.place.map);
    else if (event.place?.type === 'alternatives') {
      for (const spot of event.place.spots) addMap(spot.map);
    }
    const outputs = eventScriptOutputs(event, index.campaign);
    for (const stageMap of outputs.stageMaps) addMap(stageMap);
  }
  return maps;
}

function buildWorldGroupSummaries(index: QuestWorkbenchIndex): WorldStoryGroupSummary[] {
  return WORLD_GROUP_SPECS.map((spec, position) => {
    const eventIds = index.worldGroupEvents.get(spec.key) ?? [];
    const rules = index.worldGroupDropRules.get(spec.key) ?? [];
    const maps = worldGroupMaps(eventIds, index);
    const { views, disambiguatedNear } = buildEventViews(
      eventIds.map(id => ({ id, relation: 'world' as const })),
      index,
      false,
    );
    const dropRules = buildDropRuleViews(rules, disambiguatedNear, index);

    let dialogueLines = 0;
    let stageCount = 0;
    let repeatCount = 0;
    const scriptSearchParts: string[] = [];
    for (const eventId of eventIds) {
      const event = index.eventById.get(eventId);
      if (!event) continue;
      if (event.repeat) repeatCount++;
      const stats = scriptStat(index, event.script);
      dialogueLines += stats.dialogueLines;
      stageCount += stats.stageCount;
      scriptSearchParts.push(scriptSearch(index, event.script));
    }

    const searchText = [
      spec.title,
      spec.subtitle,
      ...maps,
      ...views.flatMap(view => [view.triggerLabel, view.eventLabel, view.condition ?? '']),
      ...scriptSearchParts,
      ...dropRules.flatMap(rule => [rule.label, rule.itemName, rule.condition]),
    ].join('\n');

    return {
      order: position + 1,
      key: spec.key,
      title: spec.title,
      subtitle: spec.subtitle,
      maps,
      eventCount: eventIds.length,
      dialogueLines,
      stageCount,
      repeatCount,
      dropRuleCount: rules.length,
      searchText,
    };
  });
}

function linksFor(index: QuestWorkbenchIndex, questIds: readonly string[]): QuestLink[] {
  const links: QuestLink[] = [];
  for (const id of questIds) {
    const order = index.orderById.get(id);
    if (!order) continue;
    const quest = index.quests[order - 1];
    links.push({ order, title: quest.title });
  }
  return links.sort((left, right) => left.order - right.order);
}

function orderIssuesFor(index: QuestWorkbenchIndex): OrderIssue[] {
  const issues: OrderIssue[] = [];
  for (let position = 0; position < index.quests.length; position++) {
    const quest = index.quests[position];
    const order = position + 1;
    for (const prerequisite of storyConditionReferences(quest.availableWhen).quests) {
      const prerequisiteOrder = index.orderById.get(prerequisite);
      if (!prerequisiteOrder) {
        issues.push({ order, title: quest.title, text: `第 ${order} 个任务「${quest.title}」引用了一个不存在的任务。` });
      } else if (prerequisiteOrder >= order) {
        const prerequisiteQuest = index.quests[prerequisiteOrder - 1];
        issues.push({
          order,
          title: quest.title,
          text: `第 ${order} 个任务「${quest.title}」的前置任务「${prerequisiteQuest.title}」排在第 ${prerequisiteOrder} 位，顺序不对。`,
        });
      }
    }
    for (const nextId of quest.nextQuestIds ?? []) {
      const nextOrder = index.orderById.get(nextId);
      if (!nextOrder) {
        issues.push({ order, title: quest.title, text: `第 ${order} 个任务「${quest.title}」的后续任务不存在。` });
      } else if (nextOrder <= order) {
        const nextQuest = index.quests[nextOrder - 1];
        issues.push({
          order,
          title: quest.title,
          text: `第 ${order} 个任务「${quest.title}」的后续任务「${nextQuest.title}」排在第 ${nextOrder} 位，顺序不对。`,
        });
      }
    }
  }
  return issues;
}

/** 建立任务与世界剧情索引、写出一行摘要，并按正式游玩顺序检查前置与后续方向。 */
export function buildQuestWorkbench(
  campaign: Campaign,
  world: WorldIndex,
  items: ItemCatalog,
  battle: BattleCatalog,
): QuestWorkbench {
  const names = buildNameBook(campaign, world, items, battle);
  const encounterLabels = buildEncounterLabels(campaign, names);
  const orderById = new Map(campaign.quests.map((quest, position) => [quest.id, position + 1]));
  const groupById = new Map(campaign.questGroups.map(group => [group.id, group]));
  const eventById = new Map(campaign.events.map(event => [event.id, event]));
  const acceptScripts = new Map<string, string[]>();
  const completeScripts = new Map<string, string[]>();
  const postCompleteEvents = new Map<string, string[]>();
  const scriptStatsCache = new Map<string, { dialogueLines: number; stageCount: number }>();
  const scriptSearchCache = new Map<string, string>();

  for (const [scriptName, script] of Object.entries(campaign.scripts)) {
    for (const node of script.nodes) {
      for (const command of node.commands) {
        if (command.type !== 'quest') continue;
        const questCommand = command.command;
        if (questCommand.type === 'accept') addToMap(acceptScripts, questCommand.quest, scriptName);
        else if (questCommand.type === 'complete' || questCommand.type === 'script-complete') {
          addToMap(completeScripts, questCommand.quest, scriptName);
        }
      }
    }
    scriptStatsCache.set(scriptName, scriptStats(scriptName, campaign));
    scriptSearchCache.set(scriptName, scriptSearchText(scriptName, campaign, names));
  }
  for (const quest of campaign.quests) {
    if (quest.completeScript) addToMap(completeScripts, quest.id, quest.completeScript);
  }
  for (const event of campaign.events) {
    if (event.source !== 'quest') continue;
    if ((scriptStatsCache.get(event.script)?.dialogueLines ?? 0) <= 0) continue;
    const triggerQuest = immediatePostCompleteQuest(event.condition);
    if (triggerQuest) addToMap(postCompleteEvents, triggerQuest, event.id);
  }

  const worldGroupEvents = classifyWorldEvents(campaign, eventById);
  const worldGroupDropRules = assignItemDropRules(campaign, worldGroupEvents);

  const index: QuestWorkbenchIndex = {
    campaign,
    names,
    encounterLabels,
    quests: campaign.quests,
    orderById,
    groupById,
    eventById,
    acceptScripts,
    completeScripts,
    postCompleteEvents,
    worldGroupEvents,
    worldGroupDropRules,
    scriptStats: scriptStatsCache,
    scriptSearch: scriptSearchCache,
  };

  const quests = campaign.quests.map((quest, position) => questSummary(index, quest, position + 1));
  const worldGroups = buildWorldGroupSummaries(index);
  const orderIssues = orderIssuesFor(index);
  const worldEventsCount = worldGroups.reduce((sum, group) => sum + group.eventCount, 0);
  const itemDropRulesCount = (campaign.itemDropRules ?? []).length;
  const total: WorkbenchTotal = {
    quests: quests.length,
    main: quests.filter(quest => quest.kind === 'main').length,
    side: quests.filter(quest => quest.kind === 'side').length,
    worldEvents: worldEventsCount,
    worldGroups: worldGroups.length,
    itemDropRules: itemDropRulesCount,
    withGaps: quests.filter(quest => quest.gaps.length > 0).length,
    orderIssues: orderIssues.length,
  };
  return { names, quests, worldGroups, orderIssues, total, index };
}

function toCard(index: QuestWorkbenchIndex, seed: TriggerSeed): TriggerCard {
  const script = seed.scriptName ? renderScript(seed.scriptName, index.campaign, index.names, index.encounterLabels) : undefined;
  const hasDedicatedDialogue = script ? script.lineCount > 0 : false;
  let detail = seed.detail;
  if (!detail && script && !hasDedicatedDialogue) detail = '这段剧情里没有对白。';
  return { ...seed, detail, hasDedicatedDialogue, script };
}

interface CompleteDialogueScan {
  hasDialogue: boolean;
  hasNpcMatch: boolean;
  hasNarrationMatch: boolean;
  hasScreenMatch: boolean;
}

function completeScriptNames(index: QuestWorkbenchIndex, quest: CampaignQuest): Set<string> {
  const scripts = index.completeScripts.get(quest.id) ?? [];
  const names = new Set(scripts);
  if (quest.completeScript) names.add(quest.completeScript);
  const delivery = quest.delivery ?? quest.deliveryCharacterId;
  if (!scripts.length && delivery) {
    for (const eventId of index.postCompleteEvents.get(quest.id) ?? []) {
      const event = index.eventById.get(eventId);
      if (event) names.add(event.script);
    }
  }
  return names;
}

/** 在交付剧情里找逐字相同的对白，并区分 NPC 对白、系统旁白和黑幕旁白。 */
function scanCompleteDialogue(index: QuestWorkbenchIndex, quest: CampaignQuest): CompleteDialogueScan {
  const scan: CompleteDialogueScan = {
    hasDialogue: false,
    hasNpcMatch: false,
    hasNarrationMatch: false,
    hasScreenMatch: false,
  };
  const completeText = quest.completeText;
  if (!completeText) return scan;
  const record = (text: string, presentation: DialogueLine['presentation']): void => {
    scan.hasDialogue = true;
    if (text !== completeText) return;
    if (presentation === 'screen') scan.hasScreenMatch = true;
    else if (presentation === 'narration') scan.hasNarrationMatch = true;
    else scan.hasNpcMatch = true;
  };
  for (const scriptName of completeScriptNames(index, quest)) {
    const script = index.campaign.scripts[scriptName];
    if (!script) continue;
    for (const node of script.nodes) {
      for (const action of node.presentation) {
        if (action.type === 'dialogue') {
          record(action.text, action.presentation);
        } else if (action.type === 'choice') {
          for (const option of action.options) {
            for (const line of option.lines ?? []) record(line.text, line.presentation);
          }
        }
      }
    }
  }
  return scan;
}

function completeTextStatus(quest: CampaignQuest, scan: CompleteDialogueScan): CompleteTextStatus {
  if (!quest.completeText) return 'missing';
  if (scan.hasNpcMatch) return 'npc-dialogue';
  if (scan.hasNarrationMatch) return 'narration';
  if (scan.hasScreenMatch) return 'screen-narration';
  if (scan.hasDialogue) return 'rewritten';
  return 'not-wired';
}

function textViews(index: QuestWorkbenchIndex, quest: CampaignQuest): QuestTextViews {
  const status = completeTextStatus(quest, scanCompleteDialogue(index, quest));
  return {
    description: questTextParts(quest.description),
    guidance: {
      available: quest.guidance.available,
      active: quest.guidance.active,
      ready: quest.guidance.ready,
      completed: quest.guidance.completed,
    },
    progress: questTextParts(quest.progressText),
    progressNote: '进度文本是内部占位，NPC 不会把它当台词说。',
    completeText: quest.completeText ? questTextParts(quest.completeText) : [],
    completeTextStatus: status,
    completeTextNote: COMPLETE_TEXT_STATUS_LABELS[status],
  };
}

/** 按游玩顺序取第 1 个到第 N 个任务的详情。 */
export function buildQuestDetail(workbench: QuestWorkbench, order: number): QuestDetail | undefined {
  const index = workbench.index;
  if (!Number.isInteger(order) || order < 1 || order > workbench.quests.length) return undefined;
  const quest = index.quests[order - 1];
  const summary = workbench.quests[order - 1];
  const accept = acceptSeeds(index, quest);
  const complete = completeSeeds(index, quest);
  const group = quest.groupId ? index.groupById.get(quest.groupId) : undefined;
  const kindLabel = group?.kind === 'main' ? '主线' : '支线';
  const acceptCards = accept.map(seed => toCard(index, seed));
  const completeCards = complete.map(seed => toCard(index, seed));
  const completeCardScripts = new Set(
    complete.map(seed => seed.scriptName).filter((name): name is string => name !== undefined),
  );
  const partitioned = partitionQuestEvents(index, quest, completeCardScripts);
  const duringEvents = buildEventViews(partitioned.during, index, true).views;
  const afterCompleteEvents = buildEventViews(partitioned.afterComplete, index, true).views;
  const previous = linksFor(index, [...storyConditionReferences(quest.availableWhen).quests]);
  const next = linksFor(index, quest.nextQuestIds ?? []);
  const groupLinks = linksFor(index, group?.questIds ?? []).filter(link => link.order !== order);
  const fallbackAccept = acceptCards.find(card => card.kind === 'giver-fallback' || card.kind === 'none');
  const fallbackComplete = completeCards.find(card => card.kind === 'delivery-fallback' || card.kind === 'pending');
  const goals = quest.goals.length
    ? quest.goals.map(goal => goalText(goal, index.names))
    : quest.completion === 'talk'
      ? [`与「${personName(index.names, quest.delivery ?? quest.deliveryCharacterId, '交付人')}」对话完成`]
      : ['没有列出目标'];

  return {
    order,
    total: workbench.quests.length,
    summary,
    header: {
      title: quest.title,
      groupTitle: questGroupTitle(index.names, quest.groupId),
      kindLabel,
      repeatText: quest.repeat ? '可以重复接取' : '只能完成一次',
      completionText: completionLabel(quest.completion),
    },
    overview: {
      acceptText: acceptCards.map(card => card.label).join('；'),
      acceptDetail: fallbackAccept?.detail,
      goals,
      deliverText: completeCards.map(card => card.label).join('；'),
      deliverDetail: fallbackComplete?.detail,
      rewards: rewardView(quest.rewards, index.names).text,
      giver: personName(index.names, quest.giver ?? quest.giverCharacterId, '没有发布人'),
      delivery: personName(index.names, quest.delivery ?? quest.deliveryCharacterId, '没有交付人'),
      availableWhen: storyConditionText(quest.availableWhen, index.names, index.encounterLabels),
      availablePlace: placeText(quest.places?.available, index.names),
      activePlace: placeText(quest.places?.active, index.names),
      readyPlace: placeText(quest.places?.ready, index.names),
    },
    texts: textViews(index, quest),
    accept: { cards: acceptCards },
    during: { events: duringEvents },
    complete: { cards: completeCards },
    afterComplete: { events: afterCompleteEvents },
    relations: { previous, next, group: groupLinks },
    gaps: summary.gaps,
  };
}

/** 按世界剧情组键取该组详情（含按时间线排序的完整剧本与关联掉落规则）。 */
export function buildWorldStoryDetail(workbench: QuestWorkbench, key: string): WorldStoryGroupDetail | undefined {
  const summary = workbench.worldGroups.find(group => group.key === key);
  if (!summary) return undefined;
  const index = workbench.index;
  const eventIds = index.worldGroupEvents.get(key) ?? [];
  const rules = index.worldGroupDropRules.get(key) ?? [];
  const { views, disambiguatedNear } = buildEventViews(
    eventIds.map(id => ({ id, relation: 'world' as const })),
    index,
    true,
  );
  const dropRules = buildDropRuleViews(rules, disambiguatedNear, index);
  return {
    order: summary.order,
    total: workbench.worldGroups.length,
    summary,
    events: views,
    dropRules,
  };
}
