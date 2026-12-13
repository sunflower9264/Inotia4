import type { BattleCatalog } from '../../src/domain/battle.ts';
import type { Campaign, CampaignQuest } from '../../src/domain/campaign.ts';
import type { DialogueLine, QuestGroupDefinition, StoryCondition, WorldIndex } from '../../src/domain/content.ts';
import type { ItemCatalog } from '../../src/domain/items.ts';
import { questTextParts, type QuestTextPart } from '../../src/domain/quest-text.ts';
import { storyConditionReferences } from '../../src/domain/story-condition.ts';
import type { ScriptOwner, StoryEvent, StoryScript } from '../../src/domain/story-graph.ts';
import {
  actorLabel, buildNameBook, completionLabel, conditionText, eventLabelFor, eventTriggerText,
  goalText, placeText, questGroupTitle, questTitle, rewardView,
  type NameBook, type TriggerDescription,
} from './quest-format.ts';
import { renderScript, scriptSearchText, scriptStats, type ScriptView } from './quest-script.ts';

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
  journalOutside: boolean;
  repeat: boolean;
  completion: string;
  acceptType: string;
  deliveryType: string;
  giverName: string;
  deliveryName: string;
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
  journalOutside: number;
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

export interface ProgressEventView {
  eventLabel: string;
  triggerType: string;
  triggerLabel: string;
  condition?: string;
  isAcceptEvent: boolean;
  isCompleteEvent: boolean;
  script?: ScriptView;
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
  journalNote?: string;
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
    journalText: string;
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
    readyPlace: string;
  };
  texts: QuestTextViews;
  accept: { cards: TriggerCard[] };
  progress: { events: ProgressEventView[] };
  complete: { cards: TriggerCard[] };
  storyScenes: ProgressEventView[];
  relations: QuestRelations;
  gaps: string[];
}

export interface QuestWorkbenchIndex {
  campaign: Campaign;
  names: NameBook;
  quests: readonly CampaignQuest[];
  orderById: ReadonlyMap<string, number>;
  groupById: ReadonlyMap<string, QuestGroupDefinition>;
  eventById: ReadonlyMap<string, StoryEvent>;
  acceptScripts: ReadonlyMap<string, readonly string[]>;
  completeScripts: ReadonlyMap<string, readonly string[]>;
  postCompleteEvents: ReadonlyMap<string, readonly string[]>;
  scriptStats: ReadonlyMap<string, { dialogueLines: number; stageCount: number }>;
  scriptSearch: ReadonlyMap<string, string>;
}

export interface QuestWorkbench {
  names: NameBook;
  quests: QuestSummary[];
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

function addToMap(map: Map<string, string[]>, id: string, script: string): void {
  const list = map.get(id);
  if (!list) map.set(id, [script]);
  else if (!list.includes(script)) list.push(script);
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
        condition: event.condition ? conditionText(event.condition, index.names) : undefined,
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
        condition: event.condition ? conditionText(event.condition, index.names) : undefined,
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
          condition: event.condition ? conditionText(event.condition, index.names) : undefined,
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
  journalOutside: boolean,
): string[] {
  const gaps: string[] = [];
  if (!hasAcceptDialogue) gaps.push('没有专属接取对白。');
  if (!hasCompleteDialogue) {
    if (complete.some(seed => seed.kind === 'pending')) {
      if (!journalOutside) {
        gaps.push('任务没有交付剧情，会停在待交付，由后续剧情读取这个状态。');
      }
    } else {
      gaps.push('没有专属交付对白。');
    }
  }
  return gaps;
}

function questSummary(
  index: QuestWorkbenchIndex,
  quest: CampaignQuest,
  order: number,
): QuestSummary {
  const group = quest.groupId ? index.groupById.get(quest.groupId) : undefined;
  const accept = acceptSeeds(index, quest);
  const complete = completeSeeds(index, quest);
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
  const journalOutside = quest.journal === false || quest.completion === 'internal';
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
    journalOutside,
    repeat: quest.repeat === true,
    completion: completionLabel(quest.completion),
    acceptType: triggerType(accept, '没有接取剧情'),
    deliveryType: triggerType(complete, '停在待交付'),
    giverName: personName(index.names, quest.giver ?? quest.giverCharacterId, '没有发布人'),
    deliveryName: personName(index.names, quest.delivery ?? quest.deliveryCharacterId, '没有交付人'),
    dialogueLines,
    stageCount,
    gaps: summaryGaps(complete, hasAcceptDialogue, hasCompleteDialogue, journalOutside),
    searchText,
  };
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

/** 建立任务索引、写出一行摘要，并按正式游玩顺序检查前置与后续方向。 */
export function buildQuestWorkbench(
  campaign: Campaign,
  world: WorldIndex,
  items: ItemCatalog,
  battle: BattleCatalog,
): QuestWorkbench {
  const names = buildNameBook(campaign, world, items, battle);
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

  const index: QuestWorkbenchIndex = {
    campaign,
    names,
    quests: campaign.quests,
    orderById,
    groupById,
    eventById,
    acceptScripts,
    completeScripts,
    postCompleteEvents,
    scriptStats: scriptStatsCache,
    scriptSearch: scriptSearchCache,
  };

  const quests = campaign.quests.map((quest, position) => questSummary(index, quest, position + 1));
  const orderIssues = orderIssuesFor(index);
  const total: WorkbenchTotal = {
    quests: quests.length,
    main: quests.filter(quest => quest.kind === 'main').length,
    side: quests.filter(quest => quest.kind === 'side').length,
    journalOutside: quests.filter(quest => quest.journalOutside).length,
    withGaps: quests.filter(quest => quest.gaps.length > 0).length,
    orderIssues: orderIssues.length,
  };
  return { names, quests, orderIssues, total, index };
}

function toCard(index: QuestWorkbenchIndex, seed: TriggerSeed): TriggerCard {
  const script = seed.scriptName ? renderScript(seed.scriptName, index.campaign, index.names) : undefined;
  const hasDedicatedDialogue = script ? script.lineCount > 0 : false;
  let detail = seed.detail;
  if (!detail && script && !hasDedicatedDialogue) detail = '这段剧情里没有对白。';
  return { ...seed, detail, hasDedicatedDialogue, script };
}

function progressEvent(
  index: QuestWorkbenchIndex,
  eventId: string,
  quest: CampaignQuest,
  completeCardScripts: ReadonlySet<string>,
): ProgressEventView | undefined {
  const event = index.eventById.get(eventId);
  if (!event) return undefined;
  const trigger: TriggerDescription = eventTriggerText(event, index.names);
  return {
    eventLabel: eventLabelFor(index.names, event.id),
    triggerType: trigger.type,
    triggerLabel: trigger.label,
    condition: event.condition ? conditionText(event.condition, index.names) : undefined,
    isAcceptEvent: (index.acceptScripts.get(quest.id) ?? []).includes(event.script)
      || eventId === quest.interactionEvent,
    isCompleteEvent: (index.completeScripts.get(quest.id) ?? []).includes(event.script)
      || completeCardScripts.has(event.script),
    script: renderScript(event.script, index.campaign, index.names),
  };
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
  const journalOutside = quest.journal === false || quest.completion === 'internal';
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
    journalNote: journalOutside ? '日志外任务：不进任务日志，也不弹接取、完成和进度提示。' : undefined,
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
  const journalOutside = quest.journal === false || quest.completion === 'internal';
  const acceptCards = accept.map(seed => toCard(index, seed));
  const completeCards = complete.map(seed => toCard(index, seed));
  const completeCardScripts = new Set(
    complete.map(seed => seed.scriptName).filter((name): name is string => name !== undefined),
  );
  const progress = (quest.eventIds ?? [])
    .map(eventId => progressEvent(index, eventId, quest, completeCardScripts))
    .filter((view): view is ProgressEventView =>
      view !== undefined && !view.isAcceptEvent && !view.isCompleteEvent);
  const storyScenes = (quest.storyEventIds ?? [])
    .map(eventId => progressEvent(index, eventId, quest, completeCardScripts))
    .filter((view): view is ProgressEventView =>
      view !== undefined && !view.isAcceptEvent && !view.isCompleteEvent);
  const previous = linksFor(index, [...storyConditionReferences(quest.availableWhen).quests]);
  const next = linksFor(index, quest.nextQuestIds ?? []);
  const groupLinks = linksFor(index, group?.questIds ?? []).filter(link => link.order !== order);
  const journalText = journalOutside ? '日志外任务，不进任务日志' : '在任务日志里显示';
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
      journalText,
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
      availableWhen: conditionText(quest.availableWhen, index.names),
      availablePlace: placeText(quest.places?.available, index.names),
      readyPlace: placeText(quest.places?.ready, index.names),
    },
    texts: textViews(index, quest),
    accept: { cards: acceptCards },
    progress: { events: progress },
    complete: { cards: completeCards },
    storyScenes,
    relations: { previous, next, group: groupLinks },
    gaps: summary.gaps,
  };
}
