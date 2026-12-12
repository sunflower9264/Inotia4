#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { Campaign, OwnedCampaignQuest, OwnedStoryEvent, ParsedCampaign } from '../src/domain/campaign.ts';
import type { QuestGroupDefinition } from '../src/domain/content.ts';
import type { ScriptOwner, StoryScript } from '../src/domain/story-graph.ts';
import { storyExitTargets } from '../src/domain/story-graph.ts';
import { flattenStoryActions } from '../src/domain/story-script.ts';
import { parseCampaign } from '../src/application/world-campaign-validation.ts';
import {
  computeStoryOwnership,
  ownerEntries,
  ownerEntryKey,
  type ComputedStoryOwnership,
  type ScriptOwnerEntry,
} from '../src/application/story-ownership-validation.ts';

const CAMPAIGN = fileURLToPath(new URL('../public/content/campaign.json', import.meta.url));

type OutputFormat = 'tree' | 'mermaid' | 'json';
type SelectorKind = 'quest' | 'event' | 'script' | 'group' | 'search';

interface Selector {
  kind: SelectorKind;
  value: string;
}

interface CliArgs {
  selectors: Selector[];
  format: OutputFormat;
  audit: boolean;
  strict: boolean;
  out: string | undefined;
}

interface QueryContext {
  campaign: ParsedCampaign;
  ownership: ComputedStoryOwnership;
  quests: Map<string, OwnedCampaignQuest>;
  events: Map<string, OwnedStoryEvent>;
  groups: Map<string, QuestGroupDefinition>;
  eventsByScript: Map<string, OwnedStoryEvent[]>;
  callers: Map<string, string[]>;
}

interface OwnerDescription {
  key: string;
  text: string;
}

interface NodeSummary {
  id: string;
  presentation: number;
  dialogue: number;
  stageMaps: string[];
}

interface EventSummary {
  id: string;
  source: string;
  script: string;
  map: string | null;
  questIds: string[];
  storyQuestIds: string[];
}

interface QuestCard {
  kind: 'quest';
  id: string;
  title: string;
  groupId: string | null;
  group: { id: string; title: string; kind: QuestGroupDefinition['kind'] } | null;
  eventIds: string[];
  storyEventIds: string[];
  nextQuestIds: string[];
  offerScript: string | null;
  completeScript: string | null;
  interactionEvent: string | null;
  events: EventSummary[];
  storyEvents: EventSummary[];
  scripts: ScriptCard[];
}

interface ScriptCard {
  kind: 'script';
  name: string;
  owners: OwnerDescription[];
  owningEvents: string[];
  callers: string[];
  nodes: NodeSummary[];
}

interface EventCard {
  kind: 'event';
  id: string;
  questIds: string[];
  storyQuestIds: string[];
  storyRole: 'world' | null;
  script: string;
  owners: OwnerDescription[];
  source: string;
  map: string | null;
  nodes: NodeSummary[];
}

interface GroupQuest {
  id: string;
  title: string;
}

interface GroupCard {
  kind: 'group';
  id: string;
  title: string;
  groupKind: QuestGroupDefinition['kind'];
  quests: GroupQuest[];
  eventIds: string[];
  storyEventIds: string[];
  events: EventSummary[];
  storyEvents: EventSummary[];
}

interface SearchNodeHit {
  script: string;
  node: string;
  speaker: string;
  text: string;
}

interface SearchCard {
  kind: 'search';
  query: string;
  quests: GroupQuest[];
  events: string[];
  scripts: string[];
  nodes: SearchNodeHit[];
}

type Card = QuestCard | ScriptCard | EventCard | GroupCard | SearchCard;

interface AuditResult {
  statistics: string[];
  counts: { quests: number; events: number; scripts: number };
}

interface GraphNode {
  id: string;
  label: string;
}

interface MermaidGraph {
  nodes: Map<string, GraphNode>;
  usedIds: Set<string>;
  edges: Set<string>;
  dashedEdges: Set<string>;
}

function parseArgs(argv: readonly string[]): CliArgs {
  const selectors: Selector[] = [];
  let format: OutputFormat = 'tree';
  let audit = false;
  let strict = false;
  let out: string | undefined;
  for (let index = 0; index < argv.length; index++) {
    const raw = argv[index]!;
    const equals = raw.indexOf('=');
    const flag = equals >= 0 ? raw.slice(0, equals) : raw;
    const inline = equals >= 0 ? raw.slice(equals + 1) : undefined;
    const value = (): string => {
      if (inline !== undefined) return inline;
      const next = argv[index + 1];
      if (next === undefined) throw new Error(`${flag} 需要一个值`);
      index++;
      return next;
    };
    switch (flag) {
      case '--quest': selectors.push({ kind: 'quest', value: value() }); break;
      case '--event': selectors.push({ kind: 'event', value: value() }); break;
      case '--script': selectors.push({ kind: 'script', value: value() }); break;
      case '--group': selectors.push({ kind: 'group', value: value() }); break;
      case '--search': selectors.push({ kind: 'search', value: value() }); break;
      case '--format': {
        const chosen = value();
        if (chosen !== 'tree' && chosen !== 'mermaid' && chosen !== 'json') {
          throw new Error(`未知输出格式 ${chosen}；可用 tree、mermaid、json`);
        }
        format = chosen;
        break;
      }
      case '--audit': audit = true; break;
      case '--strict': strict = true; break;
      case '--out': out = value(); break;
      default: throw new Error(`未知参数 ${flag}`);
    }
  }
  if (strict && !audit) throw new Error('--strict 只能和 --audit 一起用');
  if (audit && selectors.length) throw new Error('--audit 不能和查询参数一起用');
  if (audit && format === 'mermaid') throw new Error('--audit 不支持 mermaid；可用 tree 或 json');
  return { selectors, format, audit, strict, out };
}

function createContext(campaign: ParsedCampaign): QueryContext {
  const eventsByScript = new Map<string, OwnedStoryEvent[]>();
  for (const event of campaign.events) {
    const list = eventsByScript.get(event.script) ?? [];
    list.push(event);
    eventsByScript.set(event.script, list);
  }
  return {
    campaign,
    ownership: computeStoryOwnership(campaign),
    quests: new Map(campaign.quests.map(quest => [quest.id, quest])),
    events: new Map(campaign.events.map(event => [event.id, event])),
    groups: new Map(campaign.questGroups.map(group => [group.id, group])),
    eventsByScript,
    callers: buildCallers(campaign),
  };
}

function buildCallers(campaign: Campaign): Map<string, string[]> {
  const result = new Map<string, Set<string>>();
  for (const [name, script] of Object.entries(campaign.scripts)) {
    for (const node of script.nodes) {
      for (const target of storyExitTargets(node.exit)) {
        if (target.script === name) continue;
        const callers = result.get(target.script) ?? new Set<string>();
        callers.add(name);
        result.set(target.script, callers);
      }
    }
  }
  return new Map([...result].map(([target, callers]) => [target, [...callers].sort()]));
}

function describeOwnerEntry(owner: ScriptOwnerEntry): string {
  switch (owner.kind) {
    case 'event': return `事件 ${owner.event}`;
    case 'quest': return `任务 ${owner.quest} 的${owner.role === 'offer' ? '接取' : '完成'}脚本`;
    case 'quest-chain': return `任务链 ${owner.from} → ${owner.to}`;
  }
}

function describeOwner(owner: ScriptOwner): OwnerDescription[] {
  return ownerEntries(owner).map(entry => ({ key: ownerEntryKey(entry), text: describeOwnerEntry(entry) }));
}

function describeScriptOwners(context: QueryContext, name: string): OwnerDescription[] {
  const owner = context.ownership.scripts.get(name);
  return owner ? describeOwner(owner) : [];
}

function scriptsOwnedByQuest(context: QueryContext, questId: string): string[] {
  const names = new Set<string>();
  for (const [name, owner] of context.ownership.scripts) {
    const entries = ownerEntries(owner);
    if (entries.some(entry =>
      entry.kind === 'quest' && entry.quest === questId
      || entry.kind === 'quest-chain' && (entry.from === questId || entry.to === questId))) {
      names.add(name);
    }
  }
  return [...names].sort();
}

function summarizeNodes(script: StoryScript): NodeSummary[] {
  return script.nodes.map(node => {
    const actions = flattenStoryActions(node.presentation);
    const stageMaps = new Set<string>();
    if (node.stage) stageMaps.add(node.stage.map);
    for (const action of actions) if (action.type === 'stage') stageMaps.add(action.map);
    return {
      id: node.id,
      presentation: actions.length,
      dialogue: actions.filter(action => action.type === 'dialogue').length,
      stageMaps: [...stageMaps].sort(),
    };
  });
}

function summarizeEvent(event: OwnedStoryEvent): EventSummary {
  return {
    id: event.id,
    source: event.source,
    script: event.script,
    map: event.map ?? null,
    questIds: [...event.questIds].sort(),
    storyQuestIds: [...event.storyQuestIds].sort(),
  };
}

function eventSummary(context: QueryContext, eventId: string): EventSummary {
  const event = context.events.get(eventId);
  if (!event) throw new Error(`找不到事件 ${eventId}`);
  return summarizeEvent(event);
}

function buildScriptCard(context: QueryContext, name: string): ScriptCard | undefined {
  const script = context.campaign.scripts[name];
  if (!script) return undefined;
  return {
    kind: 'script',
    name,
    owners: describeScriptOwners(context, name),
    owningEvents: (context.eventsByScript.get(name) ?? []).map(event => event.id).sort(),
    callers: context.callers.get(name) ?? [],
    nodes: summarizeNodes(script),
  };
}

function buildEventCard(context: QueryContext, id: string): EventCard | undefined {
  const event = context.events.get(id);
  if (!event) return undefined;
  const script = context.campaign.scripts[event.script];
  return {
    kind: 'event',
    id,
    questIds: [...event.questIds].sort(),
    storyQuestIds: [...event.storyQuestIds].sort(),
    storyRole: event.storyRole ?? null,
    script: event.script,
    owners: describeScriptOwners(context, event.script),
    source: event.source,
    map: event.map ?? null,
    nodes: script ? summarizeNodes(script) : [],
  };
}

function buildQuestCard(context: QueryContext, id: string): QuestCard | undefined {
  const quest = context.quests.get(id);
  if (!quest) return undefined;
  const group = quest.groupId ? context.groups.get(quest.groupId) : undefined;
  const eventIds = [...quest.eventIds].sort();
  const storyEventIds = [...quest.storyEventIds].sort();
  const scriptNames = new Set<string>();
  if (quest.offerScript) scriptNames.add(quest.offerScript);
  if (quest.completeScript) scriptNames.add(quest.completeScript);
  for (const name of scriptsOwnedByQuest(context, id)) scriptNames.add(name);
  const scripts: ScriptCard[] = [];
  for (const name of [...scriptNames].sort()) {
    const card = buildScriptCard(context, name);
    if (card) scripts.push(card);
  }
  return {
    kind: 'quest',
    id,
    title: quest.title,
    groupId: quest.groupId,
    group: group ? { id: group.id, title: group.title, kind: group.kind } : null,
    eventIds,
    storyEventIds,
    nextQuestIds: [...quest.nextQuestIds].sort(),
    offerScript: quest.offerScript ?? null,
    completeScript: quest.completeScript ?? null,
    interactionEvent: quest.interactionEvent ?? null,
    events: eventIds.map(eventId => eventSummary(context, eventId)),
    storyEvents: storyEventIds.map(eventId => eventSummary(context, eventId)),
    scripts,
  };
}

function buildGroupCard(context: QueryContext, id: string): GroupCard | undefined {
  const group = context.groups.get(id);
  if (!group) return undefined;
  const quests = group.questIds.map(questId => {
    const quest = context.quests.get(questId);
    return { id: questId, title: quest?.title ?? '未找到' };
  });
  const eventIds = new Set<string>();
  const storyEventIds = new Set<string>();
  for (const questId of group.questIds) {
    const quest = context.quests.get(questId);
    if (!quest) continue;
    for (const eventId of quest.eventIds) eventIds.add(eventId);
    for (const eventId of quest.storyEventIds) storyEventIds.add(eventId);
  }
  const sortedEventIds = [...eventIds].sort();
  const sortedStoryEventIds = [...storyEventIds].sort();
  return {
    kind: 'group',
    id,
    title: group.title,
    groupKind: group.kind,
    quests,
    eventIds: sortedEventIds,
    storyEventIds: sortedStoryEventIds,
    events: sortedEventIds.map(eventId => eventSummary(context, eventId)),
    storyEvents: sortedStoryEventIds.map(eventId => eventSummary(context, eventId)),
  };
}

function search(context: QueryContext, text: string): SearchCard {
  const needle = text.toLowerCase();
  const nodes: SearchNodeHit[] = [];
  const seenNodes = new Set<string>();
  for (const [scriptName, script] of Object.entries(context.campaign.scripts)) {
    for (const node of script.nodes) {
      for (const action of flattenStoryActions(node.presentation)) {
        if (action.type !== 'dialogue') continue;
        const matches = action.speaker.toLowerCase().includes(needle) || action.text.toLowerCase().includes(needle);
        if (!matches) continue;
        const key = scriptName + '/' + node.id;
        if (seenNodes.has(key)) continue;
        seenNodes.add(key);
        nodes.push({ script: scriptName, node: node.id, speaker: action.speaker, text: action.text });
      }
    }
  }
  return {
    kind: 'search',
    query: text,
    quests: context.campaign.quests
      .filter(quest => quest.title.toLowerCase().includes(needle))
      .map(quest => ({ id: quest.id, title: quest.title })),
    events: context.campaign.events
      .filter(event => event.id.toLowerCase().includes(needle))
      .map(event => event.id)
      .sort(),
    scripts: Object.keys(context.campaign.scripts)
      .filter(name => name.toLowerCase().includes(needle))
      .sort(),
    nodes,
  };
}

function resolveSelector(context: QueryContext, selector: Selector): Card {
  switch (selector.kind) {
    case 'quest': {
      const card = buildQuestCard(context, selector.value);
      if (!card) throw new Error(`找不到任务 ${selector.value}`);
      return card;
    }
    case 'event': {
      const card = buildEventCard(context, selector.value);
      if (!card) throw new Error(`找不到事件 ${selector.value}`);
      return card;
    }
    case 'script': {
      const card = buildScriptCard(context, selector.value);
      if (!card) throw new Error(`找不到脚本 ${selector.value}`);
      return card;
    }
    case 'group': {
      const card = buildGroupCard(context, selector.value);
      if (!card) throw new Error(`找不到任务组 ${selector.value}`);
      return card;
    }
    case 'search': return search(context, selector.value);
  }
}

function formatList(values: readonly string[], empty = '', limit = 20): string {
  if (!values.length) return empty;
  if (values.length <= limit) return values.join('、');
  return values.slice(0, limit).join('、') + ` 等 ${values.length} 个`;
}

function groupKindLabel(kind: QuestGroupDefinition['kind']): string {
  return kind === 'main' ? '主线' : '支线';
}

function renderNodeSummary(node: NodeSummary): string {
  return `${node.id}：表现 ${node.presentation} 项，对白 ${node.dialogue} 句，舞台 ${formatList(node.stageMaps, '无')}`;
}

function renderScriptNodes(card: ScriptCard, indent: string): string[] {
  if (!card.nodes.length) return [indent + '无'];
  return card.nodes.map(node => indent + renderNodeSummary(node));
}

function renderQuestCard(card: QuestCard): string {
  const lines: string[] = [`任务 ${card.id}「${card.title}」`];
  if (card.group) {
    lines.push(`  任务组：${card.group.id}「${card.group.title}」（${groupKindLabel(card.group.kind)}）`);
  } else if (card.groupId) {
    lines.push(`  任务组：${card.groupId}（未找到定义）`);
  } else {
    lines.push('  任务组：无');
  }
  lines.push(`  推进事件：${formatList(card.eventIds, '无')}`);
  lines.push(`  剧情事件：${formatList(card.storyEventIds, '无')}`);
  lines.push(`  后续任务：${formatList(card.nextQuestIds, '无')}`);
  lines.push(`  接取脚本：${card.offerScript ?? '无'}`);
  lines.push(`  完成脚本：${card.completeScript ?? '无'}`);
  lines.push(`  交互事件：${card.interactionEvent ?? '无'}`);
  lines.push('  推进事件明细：');
  if (!card.events.length) lines.push('    无');
  for (const event of card.events) {
    const map = event.map ? `，地图 ${event.map}` : '';
    lines.push(`    ${event.id}（来源 ${event.source}，脚本 ${event.script}${map}）`);
  }
  lines.push('  剧情事件明细：');
  if (!card.storyEvents.length) lines.push('    无');
  for (const event of card.storyEvents) {
    const map = event.map ? `，地图 ${event.map}` : '';
    lines.push(`    ${event.id}（来源 ${event.source}，脚本 ${event.script}${map}）`);
  }
  if (card.scripts.length) {
    lines.push('  相关脚本节点：');
    for (const script of card.scripts) {
      lines.push(`    ${script.name}`);
      lines.push(...renderScriptNodes(script, '      '));
    }
  }
  return lines.join('\n');
}

function renderScriptCard(card: ScriptCard): string {
  const lines: string[] = [`脚本 ${card.name}`];
  lines.push(`  归属：${card.owners.length ? card.owners.map(owner => owner.text).join('；') : '无'}`);
  lines.push(`  所属事件：${formatList(card.owningEvents, '无')}`);
  lines.push(`  调用者：${formatList(card.callers, '无')}`);
  lines.push('  节点：');
  lines.push(...renderScriptNodes(card, '    '));
  return lines.join('\n');
}

function renderEventCard(card: EventCard): string {
  const lines: string[] = [`事件 ${card.id}`];
  lines.push(`  推进任务：${formatList(card.questIds, '无')}`);
  lines.push(`  剧情归属：${formatList(card.storyQuestIds, '无')}`);
  if (card.storyRole === 'world') lines.push('  事件角色：世界事件（无任务归属）');
  lines.push(`  脚本：${card.script}`);
  lines.push(`  事件归属：${card.owners.length ? card.owners.map(owner => owner.text).join('；') : '无'}`);
  lines.push(`  触发：来源 ${card.source}，地图 ${card.map ?? '无'}`);
  lines.push('  节点：');
  if (!card.nodes.length) lines.push('    无');
  for (const node of card.nodes) lines.push('    ' + renderNodeSummary(node));
  return lines.join('\n');
}

function renderGroupCard(card: GroupCard): string {
  const lines: string[] = [`任务组 ${card.id}「${card.title}」（${groupKindLabel(card.groupKind)}）`];
  lines.push('  任务：');
  if (!card.quests.length) lines.push('    无');
  for (const quest of card.quests) lines.push(`    ${quest.id}「${quest.title}」`);
  lines.push('  推进事件：');
  if (!card.events.length) lines.push('    无');
  for (const event of card.events) {
    lines.push(`    ${event.id}（来源 ${event.source}，脚本 ${event.script}，推进任务 ${formatList(event.questIds, '无')}）`);
  }
  lines.push('  剧情事件：');
  if (!card.storyEvents.length) lines.push('    无');
  for (const event of card.storyEvents) {
    lines.push(`    ${event.id}（来源 ${event.source}，脚本 ${event.script}，剧情归属 ${formatList(event.storyQuestIds, '无')}）`);
  }
  return lines.join('\n');
}

function truncate(text: string, length = 60): string {
  return text.length <= length ? text : text.slice(0, length) + '…';
}

function renderSearchCard(card: SearchCard): string {
  const lines: string[] = [`搜索「${card.query}」匹配：`];
  lines.push('  任务：');
  if (!card.quests.length) lines.push('    无');
  for (const quest of card.quests) lines.push(`    ${quest.id}「${quest.title}」`);
  lines.push('  事件：');
  if (!card.events.length) lines.push('    无');
  for (const event of card.events) lines.push(`    ${event}`);
  lines.push('  脚本：');
  if (!card.scripts.length) lines.push('    无');
  for (const script of card.scripts) lines.push(`    ${script}`);
  lines.push('  对白：');
  if (!card.nodes.length) lines.push('    无');
  for (const node of card.nodes) {
    lines.push(`    ${node.script}/${node.node}「${node.speaker}」${truncate(node.text)}`);
  }
  return lines.join('\n');
}

function renderCard(card: Card): string {
  switch (card.kind) {
    case 'quest': return renderQuestCard(card);
    case 'script': return renderScriptCard(card);
    case 'event': return renderEventCard(card);
    case 'group': return renderGroupCard(card);
    case 'search': return renderSearchCard(card);
  }
}

function renderTree(cards: readonly Card[]): string {
  return cards.map(renderCard).join('\n\n');
}

function renderJson(cards: readonly Card[]): string {
  const payload = cards.length === 1 ? cards[0] : cards;
  return JSON.stringify(payload, null, 2);
}

function createGraph(): MermaidGraph {
  return { nodes: new Map(), usedIds: new Set(), edges: new Set(), dashedEdges: new Set() };
}

function sanitizeId(value: string): string {
  const sanitized = value.replace(/[^A-Za-z0-9_]/g, '_');
  return sanitized || 'node';
}

function sanitizeLabel(value: string): string {
  return value.replace(/"/g, "'").replace(/\s+/g, ' ').trim();
}

function ensureGraphNode(graph: MermaidGraph, key: string, label: string): void {
  if (graph.nodes.has(key)) return;
  const base = sanitizeId(key);
  let id = base;
  let suffix = 2;
  while (graph.usedIds.has(id)) {
    id = `${base}_${suffix}`;
    suffix++;
  }
  graph.usedIds.add(id);
  graph.nodes.set(key, { id, label: sanitizeLabel(label) });
}

function addGraphEdge(graph: MermaidGraph, from: string, to: string, dashed = false): void {
  if (!graph.nodes.has(from) || !graph.nodes.has(to)) return;
  const edge = from + '\u0000' + to;
  graph.edges.add(edge);
  if (dashed) graph.dashedEdges.add(edge);
}

const groupKey = (id: string): string => 'group:' + id;
const questKey = (id: string): string => 'quest:' + id;
const eventKey = (id: string): string => 'event:' + id;
const scriptKey = (name: string): string => 'script:' + name;

function addScriptNode(graph: MermaidGraph, name: string): void {
  ensureGraphNode(graph, scriptKey(name), `脚本 ${name}`);
}

function addScriptToGraph(graph: MermaidGraph, context: QueryContext, name: string): void {
  addScriptNode(graph, name);
  for (const owner of describeScriptOwners(context, name)) {
    const key = 'owner:' + owner.key;
    ensureGraphNode(graph, key, `归属 ${owner.text}`);
    addGraphEdge(graph, scriptKey(name), key);
  }
}

function addEventToGraph(graph: MermaidGraph, context: QueryContext, eventId: string): void {
  const event = context.events.get(eventId);
  ensureGraphNode(graph, eventKey(eventId), `事件 ${eventId}`);
  if (!event) return;
  addScriptNode(graph, event.script);
  addGraphEdge(graph, eventKey(eventId), scriptKey(event.script));
}

function addQuestNode(graph: MermaidGraph, context: QueryContext, questId: string): void {
  const quest = context.quests.get(questId);
  if (!quest) return;
  ensureGraphNode(graph, questKey(questId), `任务 ${questId} ${quest.title}`);
  if (!quest.groupId) return;
  const group = context.groups.get(quest.groupId);
  const title = group ? ' ' + group.title : '';
  ensureGraphNode(graph, groupKey(quest.groupId), `任务组 ${quest.groupId}${title}`);
  addGraphEdge(graph, groupKey(quest.groupId), questKey(questId));
}

function addQuestAssociation(graph: MermaidGraph, context: QueryContext, questId: string): void {
  const quest = context.quests.get(questId);
  if (!quest) return;
  for (const name of scriptsOwnedByQuest(context, questId)) {
    addScriptNode(graph, name);
    addGraphEdge(graph, questKey(questId), scriptKey(name));
  }
  for (const nextId of quest.nextQuestIds) {
    addQuestNode(graph, context, nextId);
    addGraphEdge(graph, questKey(questId), questKey(nextId));
  }
  for (const eventId of quest.eventIds) {
    addEventToGraph(graph, context, eventId);
    addGraphEdge(graph, questKey(questId), eventKey(eventId));
  }
  for (const eventId of quest.storyEventIds) {
    addEventToGraph(graph, context, eventId);
    addGraphEdge(graph, questKey(questId), eventKey(eventId), true);
  }
}

function addEventAssociation(graph: MermaidGraph, context: QueryContext, eventId: string): void {
  addEventToGraph(graph, context, eventId);
  const event = context.events.get(eventId);
  if (!event) return;
  for (const questId of event.questIds) {
    addQuestNode(graph, context, questId);
    addGraphEdge(graph, questKey(questId), eventKey(eventId));
  }
  for (const questId of event.storyQuestIds) {
    addQuestNode(graph, context, questId);
    addGraphEdge(graph, questKey(questId), eventKey(eventId), true);
  }
}

function addScriptSelection(graph: MermaidGraph, context: QueryContext, name: string): void {
  addScriptToGraph(graph, context, name);
  for (const event of context.eventsByScript.get(name) ?? []) {
    ensureGraphNode(graph, eventKey(event.id), `事件 ${event.id}`);
    addGraphEdge(graph, eventKey(event.id), scriptKey(name));
    for (const questId of event.questIds) {
      addQuestNode(graph, context, questId);
      addGraphEdge(graph, questKey(questId), eventKey(event.id));
    }
    for (const questId of event.storyQuestIds) {
      addQuestNode(graph, context, questId);
      addGraphEdge(graph, questKey(questId), eventKey(event.id), true);
    }
  }
}

function addGroupSelection(graph: MermaidGraph, context: QueryContext, groupId: string): void {
  const group = context.groups.get(groupId);
  if (!group) return;
  ensureGraphNode(graph, groupKey(groupId), `任务组 ${groupId} ${group.title}`);
  for (const questId of group.questIds) {
    addQuestNode(graph, context, questId);
    addGraphEdge(graph, groupKey(groupId), questKey(questId));
    const quest = context.quests.get(questId);
    if (!quest) continue;
    for (const eventId of quest.eventIds) {
      addEventToGraph(graph, context, eventId);
      addGraphEdge(graph, questKey(questId), eventKey(eventId));
    }
    for (const eventId of quest.storyEventIds) {
      addEventToGraph(graph, context, eventId);
      addGraphEdge(graph, questKey(questId), eventKey(eventId), true);
    }
  }
}

function buildMermaid(cards: readonly Card[], context: QueryContext): string {
  const graph = createGraph();
  for (const card of cards) {
    switch (card.kind) {
      case 'quest': addQuestNode(graph, context, card.id); addQuestAssociation(graph, context, card.id); break;
      case 'event': addEventAssociation(graph, context, card.id); break;
      case 'script': addScriptSelection(graph, context, card.name); break;
      case 'group': addGroupSelection(graph, context, card.id); break;
      case 'search': throw new Error('搜索不能输出 mermaid 图，请改用 tree 或 json');
    }
  }
  const lines: string[] = ['graph TD'];
  for (const node of graph.nodes.values()) lines.push(`  ${node.id}["${node.label}"]`);
  for (const edge of graph.edges) {
    const [from, to] = edge.split('\u0000');
    const start = graph.nodes.get(from!);
    const end = graph.nodes.get(to!);
    if (start && end) lines.push(`  ${start.id} ${graph.dashedEdges.has(edge) ? '-.->' : '-->'} ${end.id}`);
  }
  return lines.join('\n');
}

function runAudit(campaign: ParsedCampaign, context: QueryContext): AuditResult {
  const counts = {
    quests: campaign.quests.length,
    events: campaign.events.length,
    scripts: Object.keys(campaign.scripts).length,
  };
  const diagnostics = context.ownership.diagnostics;
  const statistics: string[] = [];
  if (diagnostics.sharedScripts.length) {
    statistics.push(`共用脚本 ${diagnostics.sharedScripts.length} 个：${formatList(diagnostics.sharedScripts)}`);
  }
  if (diagnostics.eventsWithoutQuests.length) {
    statistics.push(`无任务事件 ${diagnostics.eventsWithoutQuests.length} 个：${formatList(diagnostics.eventsWithoutQuests)}`);
  }
  if (diagnostics.multiGroupEvents.length) {
    statistics.push(`跨组事件 ${diagnostics.multiGroupEvents.length} 个：${formatList(diagnostics.multiGroupEvents)}`);
  }
  return { statistics, counts };
}

function renderAuditResult(result: AuditResult, format: OutputFormat): string {
  if (format === 'json') return JSON.stringify(result, null, 2);
  const lines: string[] = [`归属校验通过：任务 ${result.counts.quests}，事件 ${result.counts.events}，脚本 ${result.counts.scripts}`];
  if (result.statistics.length) {
    lines.push('结构统计：');
    for (const statistic of result.statistics) lines.push('- ' + statistic);
  } else {
    lines.push('结构统计：无');
  }
  return lines.join('\n');
}

function emit(output: string, out: string | undefined): void {
  const text = output.endsWith('\n') ? output : output + '\n';
  if (out) {
    writeFileSync(out, text, 'utf8');
    process.stderr.write(`已写入 ${out}\n`);
    return;
  }
  process.stdout.write(text);
}

function fail(error: unknown): void {
  process.stderr.write((error instanceof Error ? error.message : String(error)) + '\n');
  process.exitCode = 1;
}

function main(): void {
  let args: CliArgs;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (error) {
    fail(error);
    return;
  }
  let campaign: ParsedCampaign;
  try {
    campaign = parseCampaign(JSON.parse(readFileSync(CAMPAIGN, 'utf8')));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    fail(new Error('内容加载失败：' + message));
    return;
  }
  const context = createContext(campaign);
  if (args.audit) {
    const result = runAudit(campaign, context);
    emit(renderAuditResult(result, args.format), args.out);
    if (args.strict && result.statistics.length) process.exitCode = 1;
    return;
  }
  if (!args.selectors.length) {
    fail(new Error(
      '用法：node tools/story-map.ts --quest <id> | --event <id> | --script <name> | --group <id>'
      + ' | --search <text> | --audit [--format tree|mermaid|json] [--strict] [--out <path>]',
    ));
    return;
  }
  let cards: Card[];
  try {
    cards = args.selectors.map(selector => resolveSelector(context, selector));
  } catch (error) {
    fail(error);
    return;
  }
  if (args.format === 'json') {
    emit(renderJson(cards), args.out);
  } else if (args.format === 'mermaid') {
    try {
      emit(buildMermaid(cards, context), args.out);
    } catch (error) {
      fail(error);
    }
  } else {
    emit(renderTree(cards), args.out);
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) main();
