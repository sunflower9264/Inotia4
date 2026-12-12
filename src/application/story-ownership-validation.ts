import type { Campaign, ParsedCampaign } from '../domain/campaign.ts';
import type { ScriptOwner, StoryCommand, StoryEvent, StoryNode, StoryScript } from '../domain/story-graph.ts';
import type { StoryCondition } from '../domain/story-condition.ts';
import { storyExitTargets } from '../domain/story-graph.ts';
import { flattenStoryActions } from '../domain/story-script.ts';
import { requireValue } from './validation-primitives.ts';

export type ScriptOwnerEntry = Exclude<ScriptOwner, { kind: 'shared' }>;

export interface QuestOwnershipFields {
  groupId: string;
  eventIds: string[];
  nextQuestIds: string[];
}

export interface StoryOwnershipDiagnostics {
  sharedScripts: string[];
  unknownScripts: string[];
  eventScriptErrors: string[];
  ungroupedQuests: string[];
  duplicateQuestGroups: string[];
  eventsWithoutQuests: string[];
  multiGroupEvents: string[];
  chainErrors: string[];
  offerFieldErrors: string[];
  sharedCompleteScripts: string[];
}

export interface ComputedStoryOwnership {
  quests: Map<string, QuestOwnershipFields>;
  events: Map<string, string[]>;
  scripts: Map<string, ScriptOwner>;
  diagnostics: StoryOwnershipDiagnostics;
}

type OwnerRef =
  | { kind: 'event'; id: string }
  | { kind: 'quest'; id: string; role: 'offer' | 'complete' };

interface ReachedNode {
  script: string;
  node: StoryNode;
}

const sortedUnique = (values: Iterable<string>): string[] => [...new Set(values)].sort();

function questRefsInCondition(condition: StoryCondition | undefined, out: Set<string>): void {
  if (!condition) return;
  switch (condition.type) {
    case 'quest': out.add(condition.quest); return;
    case 'not': questRefsInCondition(condition.condition, out); return;
    case 'all':
    case 'any': for (const child of condition.conditions) questRefsInCondition(child, out); return;
    default: return;
  }
}

function questRefsInCommands(commands: readonly StoryCommand[], out: Set<string>): void {
  for (const command of commands) {
    if (command.type === 'quest' && 'quest' in command.command) out.add(command.command.quest);
  }
}

function reachableNodes(scripts: Record<string, StoryScript>, name: string): ReachedNode[] {
  const result: ReachedNode[] = [];
  const seen = new Set<string>();
  const start = scripts[name];
  if (!start) return result;
  const stack: { script: string; node: string }[] = [{ script: name, node: start.entry }];
  while (stack.length) {
    const ref = stack.pop()!;
    const key = ref.script + '/' + ref.node;
    if (seen.has(key)) continue;
    seen.add(key);
    const node = scripts[ref.script]?.nodes.find(candidate => candidate.id === ref.node);
    if (!node) continue;
    result.push({ script: ref.script, node });
    const targets = storyExitTargets(node.exit);
    for (let index = targets.length - 1; index >= 0; index--) stack.push(targets[index]!);
  }
  return result;
}

function eventQuestIds(event: StoryEvent, scripts: Record<string, StoryScript>): string[] {
  const refs = new Set<string>();
  questRefsInCondition(event.condition, refs);
  for (const { node } of reachableNodes(scripts, event.script)) {
    questRefsInCommands(node.commands, refs);
    for (const action of flattenStoryActions(node.presentation)) if (action.type === 'quest-popup') refs.add(action.quest);
    if (node.exit.type === 'branch') questRefsInCondition(node.exit.condition, refs);
  }
  return sortedUnique(refs);
}

function ownerKey(owner: OwnerRef): string {
  return owner.kind === 'event' ? 'event:' + owner.id : 'quest:' + owner.id + ':' + owner.role;
}

function rootOwners(campaign: Campaign): Map<string, OwnerRef[]> {
  const roots = new Map<string, OwnerRef[]>();
  const add = (script: string, owner: OwnerRef): void => {
    const list = roots.get(script) ?? [];
    list.push(owner);
    roots.set(script, list);
  };
  for (const event of campaign.events) add(event.script, { kind: 'event', id: event.id });
  for (const quest of campaign.quests) {
    if (quest.offerScript) add(quest.offerScript, { kind: 'quest', id: quest.id, role: 'offer' });
    if (quest.completeScript) add(quest.completeScript, { kind: 'quest', id: quest.id, role: 'complete' });
  }
  return roots;
}

function ownersByScript(campaign: Campaign): Map<string, OwnerRef[]> {
  const result = new Map<string, Map<string, OwnerRef>>();
  for (const [script, owners] of rootOwners(campaign)) {
    for (const { script: reached } of reachableNodes(campaign.scripts, script)) {
      const unique = result.get(reached) ?? new Map<string, OwnerRef>();
      for (const owner of owners) unique.set(ownerKey(owner), owner);
      result.set(reached, unique);
    }
  }
  return new Map([...result].map(([script, owners]) => [
    script,
    [...owners.values()].sort((left, right) => ownerKey(left).localeCompare(ownerKey(right))),
  ]));
}

function declaredOwner(name: string, eventsByScript: Map<string, StoryEvent[]>, questIds: Set<string>): ScriptOwnerEntry | undefined {
  if (name.startsWith('event-')) {
    const events = eventsByScript.get(name) ?? [];
    return events.length === 1 ? { kind: 'event', event: events[0]!.id } : undefined;
  }
  const offer = /^offer:(.+)$/.exec(name);
  if (offer) return questIds.has(offer[1]!) ? { kind: 'quest', quest: offer[1]!, role: 'offer' } : undefined;
  const complete = /^complete:(.+)$/.exec(name);
  if (complete) return questIds.has(complete[1]!) ? { kind: 'quest', quest: complete[1]!, role: 'complete' } : undefined;
  const chain = /^next:([^:]+):(.+)$/.exec(name);
  if (chain) {
    return questIds.has(chain[1]!) && questIds.has(chain[2]!)
      ? { kind: 'quest-chain', from: chain[1]!, to: chain[2]! }
      : undefined;
  }
  return undefined;
}

function toScriptOwner(owner: OwnerRef): ScriptOwnerEntry {
  return owner.kind === 'event'
    ? { kind: 'event', event: owner.id }
    : { kind: 'quest', quest: owner.id, role: owner.role };
}

export function ownerEntryKey(owner: ScriptOwnerEntry): string {
  switch (owner.kind) {
    case 'event': return 'event:' + owner.event;
    case 'quest': return 'quest:' + owner.quest + ':' + owner.role;
    case 'quest-chain': return 'chain:' + owner.from + ':' + owner.to;
  }
}

function isOwnPath(declared: ScriptOwnerEntry, owner: OwnerRef): boolean {
  if (owner.kind !== 'quest') return true;
  if (declared.kind === 'quest') return owner.id === declared.quest && owner.role === declared.role;
  if (declared.kind === 'quest-chain') return owner.id === declared.from && owner.role === 'complete';
  return false;
}

function mergeOwners(declared: ScriptOwnerEntry, reach: readonly OwnerRef[]): ScriptOwnerEntry[] {
  const owners = new Map<string, ScriptOwnerEntry>();
  owners.set(ownerEntryKey(declared), declared);
  for (const owner of reach) {
    if (isOwnPath(declared, owner)) continue;
    const entry = toScriptOwner(owner);
    owners.set(ownerEntryKey(entry), entry);
  }
  return [...owners.values()].sort((left, right) => ownerEntryKey(left).localeCompare(ownerEntryKey(right)));
}

function collectGroupFields(campaign: Campaign, diagnostics: StoryOwnershipDiagnostics): Map<string, string> {
  const groupByQuest = new Map<string, string>();
  for (const group of campaign.questGroups) {
    for (const questId of group.questIds) {
      if (groupByQuest.has(questId)) diagnostics.duplicateQuestGroups.push(questId);
      else groupByQuest.set(questId, group.id);
    }
  }
  for (const quest of campaign.quests) if (!groupByQuest.has(quest.id)) diagnostics.ungroupedQuests.push(quest.id);
  return groupByQuest;
}

function collectEventFields(
  campaign: Campaign,
  groupByQuest: ReadonlyMap<string, string>,
  diagnostics: StoryOwnershipDiagnostics,
): Map<string, string[]> {
  const result = new Map<string, string[]>();
  for (const event of campaign.events) {
    const questIds = eventQuestIds(event, campaign.scripts);
    result.set(event.id, questIds);
    const storyQuestIds = event.storyQuestIds ?? [];
    if (!questIds.length && !storyQuestIds.length && event.storyRole !== 'world') {
      diagnostics.eventsWithoutQuests.push(event.id);
    }
    const groups = new Set([...questIds, ...storyQuestIds]
      .map(questId => groupByQuest.get(questId))
      .filter((groupId): groupId is string => !!groupId));
    if (groups.size > 1) diagnostics.multiGroupEvents.push(event.id);
  }
  return result;
}

function collectScriptFields(campaign: Campaign, diagnostics: StoryOwnershipDiagnostics): Map<string, ScriptOwner> {
  const eventByScript = new Map<string, StoryEvent[]>();
  for (const event of campaign.events) {
    const list = eventByScript.get(event.script) ?? [];
    list.push(event);
    eventByScript.set(event.script, list);
  }
  const questIds = new Set(campaign.quests.map(quest => quest.id));
  const reachOwners = ownersByScript(campaign);
  const result = new Map<string, ScriptOwner>();
  for (const name of Object.keys(campaign.scripts)) {
    const declared = declaredOwner(name, eventByScript, questIds);
    if (!declared) {
      diagnostics.unknownScripts.push(name);
      continue;
    }
    const questRoots = (reachOwners.get(name) ?? []).filter(owner => owner.kind === 'quest');
    const owners = mergeOwners(declared, questRoots);
    result.set(name, owners.length > 1 ? { kind: 'shared', owners } : declared);
    if (owners.length > 1) diagnostics.sharedScripts.push(name);
  }
  return result;
}

function collectQuestFields(
  campaign: Campaign,
  groupByQuest: ReadonlyMap<string, string>,
  eventFields: Map<string, string[]>,
  scriptFields: Map<string, ScriptOwner>,
  diagnostics: StoryOwnershipDiagnostics,
): Map<string, QuestOwnershipFields> {
  const eventIdsByQuest = new Map<string, string[]>();
  for (const [eventId, questIds] of eventFields) {
    for (const questId of questIds) {
      eventIdsByQuest.set(questId, [...(eventIdsByQuest.get(questId) ?? []), eventId]);
    }
  }
  const nextByQuest = new Map<string, string[]>();
  for (const owner of scriptFields.values()) {
    for (const entry of ownerEntries(owner)) {
      if (entry.kind === 'quest-chain') nextByQuest.set(entry.from, [...(nextByQuest.get(entry.from) ?? []), entry.to]);
    }
  }
  const result = new Map<string, QuestOwnershipFields>();
  for (const quest of campaign.quests) {
    result.set(quest.id, {
      groupId: groupByQuest.get(quest.id) ?? '',
      eventIds: sortedUnique(eventIdsByQuest.get(quest.id) ?? []),
      nextQuestIds: sortedUnique(nextByQuest.get(quest.id) ?? []),
    });
    if (quest.offerScript && scriptFields.get(quest.offerScript)?.kind !== 'quest') {
      diagnostics.offerFieldErrors.push(quest.id + ' -> ' + quest.offerScript);
    }
    if (quest.completeScript && scriptFields.get(quest.completeScript)?.kind === 'shared') {
      diagnostics.sharedCompleteScripts.push(quest.id + ' -> ' + quest.completeScript);
    }
  }
  return result;
}

function collectChainErrors(campaign: Campaign, scriptFields: Map<string, ScriptOwner>, diagnostics: StoryOwnershipDiagnostics): void {
  for (const [name, owner] of scriptFields) {
    for (const entry of ownerEntries(owner)) {
      if (entry.kind !== 'quest-chain') continue;
      const reached = reachableNodes(campaign.scripts, name);
      const accepts = reached.some(({ node }) => node.commands.some(command =>
        command.type === 'quest' && command.command.type === 'accept' && command.command.quest === entry.to));
      if (!accepts) diagnostics.chainErrors.push(name + ' 没有接取 ' + entry.to);
    }
  }
}

export function computeStoryOwnership(campaign: Campaign): ComputedStoryOwnership {
  const diagnostics: StoryOwnershipDiagnostics = {
    sharedScripts: [], unknownScripts: [], eventScriptErrors: [], ungroupedQuests: [],
    duplicateQuestGroups: [], eventsWithoutQuests: [], multiGroupEvents: [], chainErrors: [],
    offerFieldErrors: [], sharedCompleteScripts: [],
  };
  const groupByQuest = collectGroupFields(campaign, diagnostics);
  const eventFields = collectEventFields(campaign, groupByQuest, diagnostics);
  const scriptFields = collectScriptFields(campaign, diagnostics);
  const questFields = collectQuestFields(campaign, groupByQuest, eventFields, scriptFields, diagnostics);
  collectChainErrors(campaign, scriptFields, diagnostics);
  for (const event of campaign.events) {
    if (!campaign.scripts[event.script]) diagnostics.eventScriptErrors.push(event.id + ' -> ' + event.script);
  }
  return { quests: questFields, events: eventFields, scripts: scriptFields, diagnostics };
}

function sameSet(left: readonly string[] | undefined, right: readonly string[]): boolean {
  if (!left || left.length !== right.length) return false;
  const leftSet = new Set(left);
  return leftSet.size === right.length && right.every(value => leftSet.has(value));
}

function isSortedUnique(values: readonly string[]): boolean {
  return values.every((value, index) => index === 0 || value > values[index - 1]!);
}

export function ownerEntries(owner: ScriptOwner): ScriptOwnerEntry[] {
  return owner.kind === 'shared' ? owner.owners : [owner];
}

function sameOwner(left: ScriptOwner | undefined, right: ScriptOwner | undefined): boolean {
  if (!left || !right) return left === right;
  const leftKeys = ownerEntries(left).map(ownerEntryKey).sort();
  const rightKeys = ownerEntries(right).map(ownerEntryKey).sort();
  return leftKeys.length === rightKeys.length && leftKeys.every((key, index) => key === rightKeys[index]);
}

export function validateStoryOwnership(campaign: ParsedCampaign): void {
  const expected = computeStoryOwnership(campaign);
  const { diagnostics } = expected;
  requireValue(!diagnostics.unknownScripts.length, 'campaign.scripts', `无法识别归属的脚本：${diagnostics.unknownScripts.slice(0, 5).join('、')}`);
  requireValue(!diagnostics.eventScriptErrors.length, 'campaign.events', `事件脚本缺失：${diagnostics.eventScriptErrors.slice(0, 5).join('、')}`);
  requireValue(!diagnostics.ungroupedQuests.length, 'campaign.quests', `任务缺少分组：${diagnostics.ungroupedQuests.slice(0, 5).join('、')}`);
  requireValue(!diagnostics.duplicateQuestGroups.length, 'campaign.questGroups', `任务重复分组：${diagnostics.duplicateQuestGroups.slice(0, 5).join('、')}`);
  requireValue(!diagnostics.chainErrors.length, 'campaign.scripts', `任务链不接续：${diagnostics.chainErrors.slice(0, 5).join('、')}`);
  requireValue(!diagnostics.offerFieldErrors.length, 'campaign.quests', `接取脚本归属不符：${diagnostics.offerFieldErrors.slice(0, 5).join('、')}`);
  for (const quest of campaign.quests) {
    const fields = expected.quests.get(quest.id)!;
    requireValue(quest.groupId === fields.groupId, quest.id, 'groupId 与任务组不一致');
    requireValue(isSortedUnique(quest.eventIds), quest.id, 'eventIds 需要按 ID 排序且不重复');
    requireValue(isSortedUnique(quest.nextQuestIds), quest.id, 'nextQuestIds 需要按 ID 排序且不重复');
    requireValue(sameSet(quest.eventIds, fields.eventIds), quest.id, 'eventIds 与事件关联不一致');
    requireValue(sameSet(quest.nextQuestIds, fields.nextQuestIds), quest.id, 'nextQuestIds 与任务链不一致');
  }
  for (const event of campaign.events) {
    const questIds = expected.events.get(event.id)!;
    requireValue(isSortedUnique(event.questIds), event.id, 'questIds 需要按 ID 排序且不重复');
    requireValue(sameSet(event.questIds, questIds), event.id, 'questIds 与条件和脚本引用不一致');
  }
  const questIdSet = new Set(campaign.quests.map(quest => quest.id));
  const eventIdSet = new Set(campaign.events.map(event => event.id));
  const storyEventsByQuest = new Map<string, string[]>();
  for (const event of campaign.events) {
    const storyQuestIds = event.storyQuestIds;
    requireValue(isSortedUnique(storyQuestIds), event.id, 'storyQuestIds 需要按 ID 排序且不重复');
    for (const questId of storyQuestIds) {
      requireValue(questIdSet.has(questId), event.id, `剧情归属任务不存在 ${questId}`);
    }
    requireValue(!storyQuestIds.some(questId => event.questIds.includes(questId)),
      event.id, 'storyQuestIds 不能和 questIds 重复');
    if (event.storyRole === 'world') {
      requireValue(!event.questIds.length && !storyQuestIds.length, event.id, '世界事件不能关联任务');
    }
    for (const questId of storyQuestIds) {
      storyEventsByQuest.set(questId, [...(storyEventsByQuest.get(questId) ?? []), event.id]);
    }
  }
  for (const quest of campaign.quests) {
    const storyEventIds = quest.storyEventIds;
    requireValue(isSortedUnique(storyEventIds), quest.id, 'storyEventIds 需要按 ID 排序且不重复');
    for (const eventId of storyEventIds) {
      requireValue(eventIdSet.has(eventId), quest.id, `剧情归属事件不存在 ${eventId}`);
    }
    requireValue(sameSet(storyEventIds, sortedUnique(storyEventsByQuest.get(quest.id) ?? [])),
      quest.id, 'storyEventIds 与事件剧情归属不一致');
  }
  for (const [name, script] of Object.entries(campaign.scripts)) {
    if (script.owner.kind === 'shared') requireValue(script.owner.owners.length >= 2, name, '共用脚本至少需要两个归属');
    requireValue(sameOwner(script.owner, expected.scripts.get(name)), name, '脚本归属与名称或父引用不一致');
  }
}
