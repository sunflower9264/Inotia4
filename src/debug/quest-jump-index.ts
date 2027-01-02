import type { Campaign, CampaignQuest } from '../domain/campaign.ts';
import { storyConditionReferences, type StoryCondition } from '../domain/story-condition.ts';
import {
  storyExitTargets,
  type StoryCommand,
  type StoryEvent,
  type StoryNode,
  type StoryNodeRef,
  type StoryScript,
} from '../domain/story-graph.ts';

export interface Producer {
  kind: 'event' | 'script';
  event?: StoryEvent;
  script?: string;
}

export interface EventInfo {
  event: StoryEvent;
  commands: StoryCommand[];
}

export interface ContentIndex {
  events: Map<string, EventInfo>;
  commandsByScript: Map<string, StoryCommand[]>;
  completers: Map<string, Producer[]>;
}

const SOURCE_RANK: Record<string, number> = {
  quest: 0, region: 1, near: 2, interaction: 3, choice: 4,
  'map-entry': 5, battle: 6, inventory: 7, event: 8, start: 9,
};

const indexes = new WeakMap<Campaign, ContentIndex>();

export function indexFor(campaign: Campaign): ContentIndex {
  const cached = indexes.get(campaign);
  if (cached) return cached;
  const index = buildIndex(campaign);
  indexes.set(campaign, index);
  return index;
}

function buildIndex(campaign: Campaign): ContentIndex {
  const quests = new Map(campaign.quests.map(quest => [quest.id, quest]));
  const nodes = new Map(Object.entries(campaign.scripts).map(([name, script]) =>
    [name, new Map(script.nodes.map(node => [node.id, node]))]));
  const commandCache = new Map<string, StoryCommand[]>();
  const commandsFor = (script: string): StoryCommand[] => {
    const cached = commandCache.get(script);
    if (cached) return cached;
    const commands = reachableCommands(campaign.scripts, nodes, script);
    commandCache.set(script, commands);
    return commands;
  };

  const events = new Map<string, EventInfo>();
  const completers = new Map<string, Producer[]>();
  const eventScripts = new Set<string>();

  for (const event of campaign.events) {
    eventScripts.add(event.script);
    const commands = commandsFor(event.script);
    events.set(event.id, { event, commands });
    for (const command of commands) {
      if (command.type === 'quest' && 'quest' in command.command) {
        const id = command.command.quest;
        if ((command.command.type === 'complete' || command.command.type === 'script-complete')
          && !conditionRequiresQuest(event.condition, id, new Set(['completed', 'settled']))) {
          pushMap(completers, id, { kind: 'event', event });
        }
      }
    }
  }

  for (const script of Object.keys(campaign.scripts)) {
    if (eventScripts.has(script)) continue;
    const commands = commandsFor(script);
    for (const command of commands) {
      if (command.type !== 'quest' || !('quest' in command.command)) continue;
      const id = command.command.quest;
      if (command.command.type === 'complete' || command.command.type === 'script-complete') {
        pushMap(completers, id, { kind: 'script', script });
      }
    }
  }

  for (const [id, producers] of completers) completers.set(id, sortProducers(producers, quests.get(id)));

  return { events, commandsByScript: commandCache, completers };
}

function sortProducers(producers: Producer[], quest: CampaignQuest | undefined): Producer[] {
  return [...producers].sort((left, right) => {
    if (quest?.offerScript) {
      if (left.script === quest.offerScript) return -1;
      if (right.script === quest.offerScript) return 1;
    }
    const leftRank = left.kind === 'event' ? SOURCE_RANK[left.event!.source] ?? 99 : 100 + scriptRank(left.script, quest);
    const rightRank = right.kind === 'event' ? SOURCE_RANK[right.event!.source] ?? 99 : 100 + scriptRank(right.script, quest);
    if (leftRank !== rightRank) return leftRank - rightRank;
    if (left.kind === 'event' && right.kind === 'event') {
      return left.event!.id.localeCompare(right.event!.id, undefined, { numeric: true });
    }
    return (left.script ?? '').localeCompare(right.script ?? '');
  });
}

function scriptRank(script: string | undefined, quest: CampaignQuest | undefined): number {
  if (!script) return 9;
  if (quest && script.startsWith('next:') && script.endsWith(':' + quest.id)) return 0;
  if (script.startsWith('next:') || script.startsWith('offer:')) return 1;
  if (script.startsWith('complete:')) return 2;
  return 3;
}

export function reachableNodes(
  scripts: Record<string, StoryScript>,
  nodes: Map<string, Map<string, StoryNode>>,
  name: string,
): StoryNode[] {
  const result: StoryNode[] = [];
  const seen = new Set<string>();
  const start = scripts[name];
  if (!start) return result;
  const stack: StoryNodeRef[] = [{ script: name, node: start.entry }];
  while (stack.length) {
    const cursor = stack.pop()!;
    const key = cursor.script + '/' + cursor.node;
    if (seen.has(key)) continue;
    seen.add(key);
    const node = nodes.get(cursor.script)?.get(cursor.node);
    if (!node) continue;
    result.push(node);
    const targets = storyExitTargets(node.exit);
    for (let i = targets.length - 1; i >= 0; i--) stack.push(targets[i]!);
  }
  return result;
}

function reachableCommands(
  scripts: Record<string, StoryScript>,
  nodes: Map<string, Map<string, StoryNode>>,
  name: string,
): StoryCommand[] {
  const commands: StoryCommand[] = [];
  for (const node of reachableNodes(scripts, nodes, name)) commands.push(...node.commands);
  return commands;
}

function pushMap<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key) ?? [];
  list.push(value);
  map.set(key, list);
}

function conditionRequiresQuest(
  condition: StoryCondition | undefined,
  questId: string,
  statuses: Set<string> = new Set(['active', 'ready', 'completed', 'settled']),
): boolean {
  return positiveQuestRefs(condition).some(ref => ref.quest === questId && statuses.has(ref.status));
}

function positiveQuestRefs(condition: StoryCondition | undefined, insideNot = false): { quest: string; status: string }[] {
  if (!condition) return [];
  switch (condition.type) {
    case 'all': case 'any': return condition.conditions.flatMap(child => positiveQuestRefs(child, insideNot));
    case 'not': return positiveQuestRefs(condition.condition, true);
    case 'quest': return insideNot ? [] : [{ quest: condition.quest, status: condition.status }];
    default: return [];
  }
}

export function choiceRefs(condition: StoryCondition | undefined): { choice: string; value: string }[] {
  if (!condition) return [];
  switch (condition.type) {
    case 'all': case 'any': return condition.conditions.flatMap(choiceRefs);
    case 'not': return choiceRefs(condition.condition);
    case 'choice': return [{ choice: condition.choice, value: condition.value }];
    default: return [];
  }
}

export function conditionReferencesFlag(condition: StoryCondition | undefined, flag: string): boolean {
  return storyConditionReferences(condition).flags.has(flag);
}
