import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { Campaign, CampaignPlacement, CampaignQuest, ParsedCampaign } from '../src/domain/campaign.ts';
import { parseCampaign } from '../src/application/world-campaign-validation.ts';
import { storyConditionReferences, type StoryCondition } from '../src/domain/story-condition.ts';
import type { ScriptOwner, StoryCommand, StoryEvent, StoryNode, StoryNodeRef, StoryPlace } from '../src/domain/story-graph.ts';
import type { StoryStage } from '../src/domain/story-performance.ts';
import type { StoryEncounter, StoryEncounterBarrier } from '../src/domain/story-world.ts';
import { flattenStoryActions } from '../src/domain/story-script.ts';
import { SAVE_FORMAT } from '../src/domain/save-format.ts';
import { indexFor } from '../src/debug/quest-jump-index.ts';

export interface QuestContractEntry {
  groupId: string;
  eventIds: string[];
  storyEventIds: string[];
  nextQuestIds: string[];
  title: string;
  completion: CampaignQuest['completion'];
  repeat: boolean;
  availableWhen: string;
  giver: string | null;
  delivery: string | null;
  interactionEvent: string | null;
  offerScript: string | null;
  completeScript: string | null;
  places: { available: string[]; active: string[]; ready: string[] };
  goals: string[];
  handoverItems: string[];
  onAcceptItems: string[];
  rewards: { exp: number; money: number; items: string[] };
  completerEvents: string[];
  nextAccepted: string[];
}

export interface EventContractEntry {
  questIds: string[];
  storyQuestIds: string[];
  storyRole: string | null;
  source: StoryEvent['source'];
  map: string | null;
  key: string | null;
  battleTrigger?: string;
  near: string | null;
  nearCharacterId: string | null;
  entity: string | null;
  region: string | null;
  priority?: number;
  repeat: boolean;
  condition: string;
  script: string;
}

export interface NodeContractEntry {
  stages?: string[];
  walks?: string[];
  appears?: string[];
  leaves?: string[];
  worldObjects?: string[];
  commands?: string[];
  exit: string;
}

export interface ScriptContractEntry {
  owner: string;
  entry: string;
  nodes: Record<string, NodeContractEntry>;
}

export interface StoryContractSnapshot {
  version: 1;
  /** 快照生成时的存档格式；引用 ID 被删改却没递增它时，更新会被拒绝。 */
  saveFormat: number;
  /** 存档引用 ID 的确定性指纹（带类别前缀，避免不同类别同名互相掩盖）。 */
  saveIdentity: string[];
  /** 任务目标定义指纹（含类型、目标与数量）；已有任务增删目标或改定义必须递增 SAVE_FORMAT。 */
  questGoalDefinitions?: string[];
  summary: { quests: number; events: number; scripts: number; stages: number };
  quests: Record<string, QuestContractEntry>;
  events: Record<string, EventContractEntry>;
  scripts: Record<string, ScriptContractEntry>;
  enemyPlacements?: Record<string, string>;
  enemyRules?: Record<string, string>;
  entityRules?: Record<string, string>;
  itemDropRules?: Record<string, string>;
  placements?: Record<string, string>;
  mapEntryPlacements?: Record<string, string>;
  barriers?: Record<string, string>;
}

export interface StoryContractDiff {
  section: 'saveFormat' | 'saveIdentity' | 'summary' | 'quests' | 'events' | 'scripts' | 'enemyPlacements'
    | 'enemyRules' | 'entityRules' | 'itemDropRules' | 'placements' | 'mapEntryPlacements' | 'barriers';
  id: string;
  field: string;
  expected: unknown;
  actual: unknown;
}

const DEFAULT_CAMPAIGN = fileURLToPath(new URL('../public/content/campaign.json', import.meta.url));
const DEFAULT_SNAPSHOT = fileURLToPath(new URL('../tests/fixtures/story-contract-snapshot.json', import.meta.url));

function sortedUnique(values: Iterable<string>): string[] {
  return [...new Set(values)].sort();
}

function placeMaps(place: StoryPlace | undefined): string[] {
  if (!place) return [];
  if (place.type === 'fixed') return [place.map];
  if (place.type === 'alternatives') return sortedUnique(place.spots.map(spot => spot.map));
  return [place.type];
}

function formatCondition(condition: StoryCondition | undefined): string {
  if (!condition) return 'always';
  switch (condition.type) {
    case 'always': return `always:${condition.value}`;
    case 'flag': return `flag:${condition.flag}=${condition.value ?? true}`;
    case 'flag-count': {
      const entries = [...condition.flags]
        .sort((a, b) => a.flag.localeCompare(b.flag) || (a.weight ?? 1) - (b.weight ?? 1))
        .map(entry => entry.weight === undefined || entry.weight === 1 ? entry.flag : `${entry.flag}*${entry.weight}`)
        .join(',');
      const bounds = [
        ...(condition.atLeast !== undefined ? [`>=${condition.atLeast}`] : []),
        ...(condition.atMost !== undefined ? [`<=${condition.atMost}`] : []),
      ].join('&');
      return `flag-count(${entries})${bounds}`;
    }
    case 'quest': return `quest:${condition.quest}:${condition.status}`;
    case 'choice': return `choice:${condition.choice}=${condition.value}`;
    case 'event': return `event:${condition.event}:${condition.status}`;
    case 'encounter': return `encounter:${condition.encounter}:${condition.status}`;
    case 'world': return `world:${condition.key}=${String(condition.value)}`;
    case 'money': return `money>=${condition.atLeast}`;
    case 'item': return `item:${condition.item}>=${condition.atLeast}`;
    case 'not': return `!(${formatCondition(condition.condition)})`;
    case 'all': return condition.conditions.length ? `(${condition.conditions.map(formatCondition).join('&')})` : 'always';
    case 'any': return condition.conditions.length ? `(${condition.conditions.map(formatCondition).join('|')})` : 'never';
  }
}

const PLACEMENT_RECORDED_FIELDS = new Set([
  'id', 'actor', 'characterId', 'map', 'x', 'y', 'authority', 'facing', 'flip', 'visible', 'condition',
]);

function formatExtraFields(record: Record<string, unknown>, recorded: ReadonlySet<string>): string {
  const entries = Object.keys(record)
    .filter(key => !recorded.has(key))
    .sort()
    .map(key => `${key}=${JSON.stringify(record[key])}`);
  return entries.length ? `;${entries.join(';')}` : '';
}

/** 一条声明式摆放的完整指纹：作者字段加归一化条件，缺字段也会显式落成空值/默认值。 */
function formatPlacement(placement: CampaignPlacement): string {
  const record = placement as CampaignPlacement & { visible?: boolean; [key: string]: unknown };
  const fields = [
    `actor=${record.actor}`,
    `characterId=${record.characterId ?? ''}`,
    `map=${record.map}`,
    `x=${record.x}`,
    `y=${record.y}`,
    `authority=${record.authority ?? ''}`,
    `facing=${record.facing ?? ''}`,
    `flip=${record.flip === true}`,
    `visible=${record.visible !== false}`,
    `condition=${formatCondition(record.condition)}`,
  ];
  return fields.join(';') + formatExtraFields(record, PLACEMENT_RECORDED_FIELDS);
}

/** 障碍按遭遇战逐条记录；移动任一障碍都会改变它的成员值。 */
function formatBarrier(encounter: StoryEncounter, barrier: StoryEncounterBarrier): string {
  const record = barrier as StoryEncounterBarrier & { [key: string]: unknown };
  const fields = [
    `encounter=${encounter.id}`,
    `map=${encounter.map}`,
    `id=${barrier.id}`,
    `actor=${barrier.actor}`,
    `characterId=${barrier.characterId ?? ''}`,
    `x=${barrier.x}`,
    `y=${barrier.y}`,
    `facing=${barrier.facing ?? ''}`,
    `flip=${barrier.flip === true}`,
  ];
  return fields.join(';') + formatExtraFields(record, new Set(['id', 'actor', 'characterId', 'x', 'y', 'facing', 'flip']));
}

function formatRef(ref: StoryNodeRef): string {
  return `${ref.script}/${ref.node}`;
}

function formatOwner(owner: ScriptOwner): string {
  switch (owner.kind) {
    case 'event': return `event:${owner.event}`;
    case 'quest': return `quest:${owner.quest}:${owner.role}`;
    case 'quest-chain': return `chain:${owner.from}->${owner.to}`;
    case 'shared': return `shared(${owner.owners.map(formatOwner).sort().join('|')})`;
  }
}

function formatStage(stage: StoryStage): string {
  const flags = [
    stage.playerVisible ? 'pv' : 'ph',
    ...(stage.retainPlayerPosition ? ['retain'] : []),
    ...(stage.resetActors ? ['reset'] : []),
  ].join(',');
  const cast = (stage.cast ?? [])
    .map(member => {
      const bind = member.worldEntityId ? `/w:${member.worldEntityId}`
        : member.memberId ? `/m:${member.memberId}`
        : member.enemyId ? `/e:${member.enemyId}` : '';
      const cid = member.characterId ? `(${member.characterId})` : '';
      const pos = member.unpositioned ? '@?' : `@${member.x},${member.y}`;
      return `${member.id}:${member.actor}${cid}${pos}:${member.visible ? 'v' : 'h'}${bind}`;
    })
    .join(';');
  return `${stage.map}@${stage.x},${stage.y}:${stage.facing}[${flags}]${cast ? `{${cast}}` : ''}`;
}

function formatCommand(command: StoryCommand): string {
  switch (command.type) {
    case 'quest': {
      const q = command.command;
      if (q.type === 'reset-side-quests' || q.type === 'refresh') return `quest:${q.type}`;
      if (q.type === 'fact') return `quest:fact:${q.fact.kind}:${q.fact.target}`;
      if (q.type === 'script-complete' && q.skipHandover) return `quest:${q.type}:${q.quest}[skipHandover]`;
      return `quest:${q.type}:${q.quest}`;
    }
    case 'travel':
      return `travel:${command.destination.map}@${command.destination.x},${command.destination.y}:${command.destination.facing}`;
    case 'flag':
      return `flag:${command.flag}=${command.value ?? true}`;
    case 'choice':
      return `choice:${command.choice}=${command.value}`;
    case 'item-give':
    case 'item-take':
      return `${command.type}:${command.item}x${command.quantity}`;
    case 'item-drop':
      return `item-drop:${command.item}@${command.map ?? 'current'}:${command.x},${command.y}`;
    case 'money-give':
    case 'money-take':
      return `${command.type}:${command.amount}`;
    case 'exp-give':
      return `exp-give:${command.amount}`;
    case 'party-join':
    case 'party-leave':
      return `${command.type}:${command.companion}`;
    case 'party-control':
      return `party-control:${command.member}`;
    case 'equip':
      return `equip:${command.member}:${command.slot}=${command.item}`;
    case 'unequip-destroy':
      return `unequip-destroy:${command.member}:${command.item}`;
    case 'encounter': {
      const barriers = command.encounter.barriers?.length ? `+b(${command.encounter.barriers.length})` : '';
      return `encounter:${command.encounter.id}@${command.encounter.map}(${command.encounter.spawns.length})${barriers}`;
    }
    case 'world': {
      const w = command.command;
      switch (w.kind) {
        case 'place':
          return `world:place:${w.entity.id}:${w.entity.actor}@${w.entity.map}:${w.entity.x},${w.entity.y}:visible=${w.entity.visible !== false}${w.scope ? `[${w.scope}]` : ''}${w.mapFromStage ? '[stage]' : ''}`;
        case 'remove':
          return `world:remove:${w.id}`;
        case 'remove-character':
          return `world:remove-character:${w.characterId}@${w.map ?? '*'}${w.all ? '[all]' : ''}${w.mapFromStage ? '[stage]' : ''}`;
        case 'actor-visibility':
          return `world:actor-vis:${w.actor}${w.characterId ? `(${w.characterId})` : ''}@${w.map}=${w.visible}`;
        case 'actor-appearance':
          return `world:actor-app:${w.actor}->${w.appearance}`;
        case 'enemy-availability':
          return `world:enemy-avail:${w.enemyId}@${w.map}=${w.available}`;
        case 'enemy-location':
          return `world:enemy-location:${w.enemyId}@${w.location ? `${w.location.map}:${w.location.x},${w.location.y}` : 'none'}${w.scope ? `[${w.scope}]` : ''}${w.mapFromStage ? '[stage]' : ''}${w.respawn === false ? '[once]' : ''}`;
        case 'remove-enemy':
          return `world:remove-enemy:${w.enemyId}@${w.map ?? '*'}`;
        case 'party-buff':
          return `world:party-buff:${w.buff}=${w.strength}`;
        case 'show':
        case 'hide':
          return `world:${w.kind}:${w.id}`;
        case 'flag':
          return `world:flag:${w.id}=${w.value}`;
        case 'choice':
          return `world:choice:${w.id}=${w.value}`;
        case 'travel':
          return `world:travel:${w.destination.map}@${w.destination.x},${w.destination.y}:${w.destination.facing}`;
        case 'encounter': {
          const barriers = w.encounter.barriers?.length ? `+b(${w.encounter.barriers.length})` : '';
          return `world:encounter:${w.encounter.id}@${w.encounter.map}:${w.encounter.status}(${w.encounter.spawns.length})${barriers}`;
        }
        case 'encounter-result':
          return `world:encounter-result:${w.id}=${w.result}`;
        case 'exit':
          return `world:exit:${w.id}=${w.enabled}`;
        default:
          return `world:${(w as { kind: string }).kind}`;
      }
    }
    case 'interaction':
      return `interaction:${command.target}:${command.instance}`;
    case 'talk':
      return `talk:${command.target}`;
    case 'health':
    case 'mana':
      return `${command.type}:${command.member}=${command.value}`;
  }
}

function formatExit(exit: StoryNode['exit']): string {
  switch (exit.type) {
    case 'end':
    case 'defer':
      return exit.type;
    case 'next':
      return `next:${formatRef(exit.target)}`;
    case 'call':
      return `call:${formatRef(exit.target)}->${formatRef(exit.then)}`;
    case 'branch':
      return `branch:${formatCondition(exit.condition)}?${formatRef(exit.then)}:${formatRef(exit.otherwise)}`;
    case 'choice': {
      const cases = Object.entries(exit.cases).sort(([a], [b]) => a.localeCompare(b))
        .map(([option, target]) => `${option}->${formatRef(target)}`).join(',');
      return `choice:${exit.choice}{${cases}${exit.otherwise ? `|*->${formatRef(exit.otherwise)}` : ''}}`;
    }
    case 'waitEncounter': {
      const outcomes = Object.entries(exit.outcomes).sort(([a], [b]) => a.localeCompare(b))
        .map(([outcome, target]) => `${outcome}->${formatRef(target)}`).join(',');
      const barriers = exit.encounter.barriers?.length ? `+b(${exit.encounter.barriers.length})` : '';
      return `waitEncounter:${exit.encounter.id}@${exit.encounter.map}${exit.encounter.mapFromStage ? '[stage]' : ''}{${outcomes}}${barriers}`;
    }
  }
}

/**
 * 存档会按 ID 引用内容，改名或删 ID 而不递增 SAVE_FORMAT，已有存档会指向不存在的对象。
 * 这里把每一类引用都带类别前缀落进同一条排好序的指纹里：
 * 纯新增只会多一条，删除/改名才会少一条，reviewContractUpdate 据此拒绝更新。
 */
function collectConditionReferences(
  condition: StoryCondition | undefined,
  add: (kind: 'flag' | 'choice', id: string) => void,
): void {
  const refs = storyConditionReferences(condition);
  for (const flag of refs.flags) add('flag', flag);
  for (const choice of refs.choices) add('choice', choice);
}

function collectCommandReferences(command: StoryCommand, add: (kind: 'flag' | 'choice', id: string) => void): void {
  if (command.type === 'flag') add('flag', command.flag);
  else if (command.type === 'choice') add('choice', command.choice);
  else if (command.type === 'world' && (command.command.kind === 'flag' || command.command.kind === 'choice'))
    add(command.command.kind, command.command.id);
}

function buildSaveIdentity(campaign: Campaign): string[] {
  const identity = new Set<string>();
  const add = (kind: 'flag' | 'choice', id: string): void => { identity.add(`${kind}:${id}`); };
  for (const placement of campaign.placements) {
    identity.add(`placement:${placement.id}`);
    collectConditionReferences(placement.condition, add);
  }
  for (const placement of campaign.mapEntryPlacements ?? []) {
    identity.add(`map-entry-placement:${placement.id}`);
    collectConditionReferences(placement.condition, add);
  }
  for (const enemy of campaign.enemyPlacements ?? []) {
    identity.add(`enemy-placement:${enemy.id}`);
    collectConditionReferences(enemy.condition, add);
  }
  for (const rule of campaign.entityRules ?? []) collectConditionReferences(rule.condition, add);
  for (const rule of campaign.enemyRules ?? []) collectConditionReferences(rule.condition, add);
  for (const rule of campaign.itemDropRules ?? []) collectConditionReferences(rule.condition, add);
  for (const quest of campaign.quests) {
    identity.add(`quest:${quest.id}`);
    for (const goal of quest.goals) identity.add(`quest-goal:${quest.id}/${goal.id}`);
    collectConditionReferences(quest.availableWhen, add);
  }
  for (const event of campaign.events) {
    identity.add(`event:${event.id}`);
    collectConditionReferences(event.condition, add);
  }
  for (const [scriptId, script] of Object.entries(campaign.scripts)) {
    identity.add(`script:${scriptId}`);
    for (const node of script.nodes) {
      identity.add(`script-node:${scriptId}/${node.id}`);
      for (const command of node.commands ?? []) collectCommandReferences(command, add);
      const stages = [
        ...(node.stage ? [node.stage] : []),
        ...flattenStoryActions(node.presentation ?? []).filter(action => action.type === 'stage'),
      ];
      for (const stage of stages) {
        for (const member of stage.cast ?? []) {
          identity.add(`stage-cast:${scriptId}/${node.id}/${member.id}`);
          if (member.worldEntityId) {
            identity.add(`stage-cast-binding:${scriptId}/${node.id}/${member.id}=${member.worldEntityId}`);
          }
        }
      }
    }
  }
  return [...identity].sort();
}

/**
 * 任务目标定义参与存档恢复：已有任务缺少保存过的目标、目标数量变化或目标类型变化，
 * 都会改变恢复口径。这里把它们落成可比较的指纹，供更新基线时拦截。
 */
function buildQuestGoalDefinitions(campaign: Campaign): string[] {
  const definitions = new Set<string>();
  for (const quest of campaign.quests) {
    for (const goal of quest.goals) {
      definitions.add(
        `quest-goal-definition:${quest.id}/${goal.id}:${goal.kind}:${goal.characterId ?? goal.target}x${goal.quantity}`,
      );
    }
  }
  return [...definitions].sort();
}

function goalDefinitionQuestId(definition: string): string | undefined {
  const body = definition.slice('quest-goal-definition:'.length);
  const slash = body.indexOf('/');
  return slash < 0 ? undefined : body.slice(0, slash);
}

export function buildStoryContractSnapshot(campaign: ParsedCampaign): StoryContractSnapshot {
  const index = indexFor(campaign);
  const quests: Record<string, QuestContractEntry> = {};
  for (const quest of [...campaign.quests].sort((a, b) => a.id.localeCompare(b.id))) {
    const completers = index.completers.get(quest.id) ?? [];
    const completerEvents = sortedUnique(completers.flatMap(entry => entry.kind === 'event' && entry.event ? [entry.event.id] : []));
    const scriptAccepts = (quest.completeScript ? index.commandsByScript.get(quest.completeScript) ?? [] : [])
      .flatMap(command => command.type === 'quest' && command.command.type === 'accept' && command.command.quest !== quest.id
        ? [`script:${command.command.quest}`] : []);
    const eventAccepts = completerEvents.flatMap(eventId => (index.events.get(eventId)?.commands ?? [])
      .flatMap(command => command.type === 'quest' && command.command.type === 'accept' && command.command.quest !== quest.id
        ? [`event:${command.command.quest}`] : []));
    const nextAccepted = sortedUnique([...scriptAccepts, ...eventAccepts]);
    const rewardItems = [...(quest.rewards?.items ?? [])]
      .map(entry => `${entry.item}x${entry.quantity}[${entry.classIds ? [...entry.classIds].sort().join(',') : '*'}]`)
      .sort();
    quests[quest.id] = {
      groupId: quest.groupId,
      eventIds: [...quest.eventIds].sort(),
      storyEventIds: [...quest.storyEventIds].sort(),
      nextQuestIds: [...quest.nextQuestIds].sort(),
      title: quest.title,
      completion: quest.completion,
      repeat: !!quest.repeat,
      availableWhen: formatCondition(quest.availableWhen),
      giver: quest.giverCharacterId ?? quest.giver ?? null,
      delivery: quest.deliveryCharacterId ?? quest.delivery ?? null,
      interactionEvent: quest.interactionEvent ?? null,
      offerScript: quest.offerScript ?? null,
      completeScript: quest.completeScript ?? null,
      places: {
        available: placeMaps(quest.places?.available),
        active: placeMaps(quest.places?.active),
        ready: placeMaps(quest.places?.ready),
      },
      goals: quest.goals.map(goal => `${goal.kind}:${goal.characterId ?? goal.target}x${goal.quantity}`),
      handoverItems: (quest.handoverItems ?? []).map(item => `${item.item}x${item.quantity}:${item.removal ?? 'quantity'}`).sort(),
      onAcceptItems: (quest.onAcceptItems ?? []).map(item => `${item.item}x${item.quantity}`).sort(),
      rewards: { exp: quest.rewards?.experience ?? 0, money: quest.rewards?.money ?? 0, items: rewardItems },
      completerEvents,
      nextAccepted,
    };
  }

  const events: Record<string, EventContractEntry> = {};
  for (const event of [...campaign.events].sort((a, b) => a.id.localeCompare(b.id))) {
    events[event.id] = {
      questIds: [...event.questIds].sort(),
      storyQuestIds: [...event.storyQuestIds].sort(),
      storyRole: event.storyRole ?? null,
      source: event.source,
      map: event.map ?? null,
      key: event.key ?? null,
      ...(event.battleTrigger ? { battleTrigger: JSON.stringify(event.battleTrigger) } : {}),
      near: event.near ?? null,
      nearCharacterId: event.nearCharacterId ?? null,
      entity: event.entity ?? null,
      region: event.region ? `${event.region.x},${event.region.y},${event.region.width}x${event.region.height}` : null,
      ...(event.priority !== undefined ? { priority: event.priority } : {}),
      repeat: !!event.repeat,
      condition: formatCondition(event.condition),
      script: event.script,
    };
  }

  let stageCount = 0;
  const barriers: Record<string, string> = {};
  const rememberEncounterBarriers = (encounter: StoryEncounter) => {
    for (const barrier of encounter.barriers ?? []) {
      barriers[`${encounter.id}/${barrier.id}`] = formatBarrier(encounter, barrier);
    }
  };
  const scripts: Record<string, ScriptContractEntry> = {};
  for (const [scriptId, script] of Object.entries(campaign.scripts).sort(([a], [b]) => a.localeCompare(b))) {
    const nodes: Record<string, NodeContractEntry> = {};
    for (const node of [...script.nodes].sort((a, b) => a.id.localeCompare(b.id))) {
      if (node.exit.type === 'waitEncounter') rememberEncounterBarriers(node.exit.encounter);
      for (const command of node.commands ?? []) {
        if (command.type === 'encounter') rememberEncounterBarriers(command.encounter);
        else if (command.type === 'world' && command.command.kind === 'encounter') rememberEncounterBarriers(command.command.encounter);
      }
      const actions = flattenStoryActions(node.presentation ?? []);
      const stages = [
        ...(node.stage ? [formatStage(node.stage)] : []),
        ...actions.filter(action => action.type === 'stage').map(action => formatStage(action)),
      ];
      stageCount += stages.length;
      const walks = actions.filter(action => action.type === 'walk').map(action => `${action.target}->${action.x},${action.y}`);
      const appears = actions.filter(action => action.type === 'appear').map(action => `${action.target}:${action.mode}@${action.x},${action.y}`);
      const leaves = actions.filter(action => action.type === 'leave').map(action => action.target);
      const worldObjects = actions.filter(action => action.type === 'world-object').map(action => {
        const w = action.command;
        if (w.kind === 'place') {
          return `place:${w.entity.id}@${w.entity.map}:${w.entity.x},${w.entity.y}:visible=${w.entity.visible !== false}${w.scope ? `[${w.scope}]` : ''}${w.mapFromStage ? '[stage]' : ''}`;
        }
        if (w.kind === 'remove-character') {
          return `remove-character:${w.characterId}@${w.map}${w.all ? '[all]' : ''}${w.mapFromStage ? '[stage]' : ''}`;
        }
        return `${w.kind}:${w.id}`;
      });
      const commands = (node.commands ?? []).map(formatCommand);
      const entry: NodeContractEntry = {
        ...(stages.length ? { stages } : {}),
        ...(walks.length ? { walks } : {}),
        ...(appears.length ? { appears } : {}),
        ...(leaves.length ? { leaves } : {}),
        ...(worldObjects.length ? { worldObjects } : {}),
        ...(commands.length ? { commands } : {}),
        exit: formatExit(node.exit),
      };
      nodes[node.id] = entry;
    }
    scripts[scriptId] = { owner: formatOwner(script.owner), entry: script.entry, nodes };
  }

  const placements: Record<string, string> = {};
  for (const placement of [...campaign.placements].sort((a, b) => a.id.localeCompare(b.id))) {
    placements[placement.id] = formatPlacement(placement);
  }
  const mapEntryPlacements: Record<string, string> = {};
  for (const placement of [...(campaign.mapEntryPlacements ?? [])].sort((a, b) => a.id.localeCompare(b.id))) {
    mapEntryPlacements[placement.id] = formatPlacement(placement);
  }

  const enemyPlacements: Record<string, string> = {};
  for (const p of [...(campaign.enemyPlacements ?? [])].sort((a, b) => a.id.localeCompare(b.id))) {
    enemyPlacements[p.id] = `${p.enemyId}@${p.map}:${p.x},${p.y}${p.respawn === false ? '[once]' : ''}${p.activeQuest ? `[q:${p.activeQuest}]` : ''}${p.rewardItem ? `[r:${p.rewardItem}]` : ''}:${formatCondition(p.condition)}`;
  }
  const enemyRules: Record<string, string> = {};
  for (const r of [...(campaign.enemyRules ?? [])].sort((a, b) => a.id.localeCompare(b.id))) {
    enemyRules[r.id] = `${r.enemyId}@${r.map}:${formatCondition(r.condition)}`;
  }
  const entityRules: Record<string, string> = {};
  for (const r of [...(campaign.entityRules ?? [])].sort((a, b) => a.id.localeCompare(b.id))) {
    entityRules[r.id] = `${r.actor}${r.characterId ? `(${r.characterId})` : ''}@${r.map}:${formatCondition(r.condition)}`;
  }
  const itemDropRules: Record<string, string> = {};
  for (const r of [...(campaign.itemDropRules ?? [])].sort((a, b) => a.id.localeCompare(b.id))) {
    itemDropRules[r.id] = `${r.item}x${r.quantity}:${formatCondition(r.condition)}`;
  }

  return {
    version: 1,
    saveFormat: SAVE_FORMAT,
    saveIdentity: buildSaveIdentity(campaign),
    questGoalDefinitions: buildQuestGoalDefinitions(campaign),
    summary: { quests: Object.keys(quests).length, events: Object.keys(events).length, scripts: Object.keys(scripts).length, stages: stageCount },
    quests,
    events,
    scripts,
    ...(Object.keys(enemyPlacements).length ? { enemyPlacements } : {}),
    ...(Object.keys(enemyRules).length ? { enemyRules } : {}),
    ...(Object.keys(entityRules).length ? { entityRules } : {}),
    ...(Object.keys(itemDropRules).length ? { itemDropRules } : {}),
    ...(Object.keys(placements).length ? { placements } : {}),
    ...(Object.keys(mapEntryPlacements).length ? { mapEntryPlacements } : {}),
    ...(Object.keys(barriers).length ? { barriers } : {}),
  };
}

export interface ContractUpdateReview {
  ok: boolean;
  reason?: string;
}

/**
 * 任务目标定义变化单独拦截：已有任务新增目标时，同格式存档没有该目标，必须递增 SAVE_FORMAT；
 * 目标数量或类型变化会让旧进度失去含义，同样不能只改内容。
 */
function reviewGoalDefinitionUpdate(
  previous: StoryContractSnapshot,
  actual: StoryContractSnapshot,
  previousFormat: number,
): ContractUpdateReview | undefined {
  if (!previous.questGoalDefinitions || actual.saveFormat !== previousFormat) return undefined;
  const previousSet = new Set(previous.questGoalDefinitions);
  const actualSet = new Set(actual.questGoalDefinitions ?? []);
  const changed = previous.questGoalDefinitions.filter(id => !actualSet.has(id));
  const previousQuests = new Set(previous.saveIdentity);
  const addedToExistingQuest = (actual.questGoalDefinitions ?? []).filter(id => {
    if (previousSet.has(id)) return false;
    const questId = goalDefinitionQuestId(id);
    return questId !== undefined && previousQuests.has(`quest:${questId}`);
  });
  if (!changed.length && !addedToExistingQuest.length) return undefined;
  const lines = [
    ...changed.map(id => `  改变或删除：${id}`),
    ...addedToExistingQuest.map(id => `  新增到已有任务：${id}`),
  ];
  return {
    ok: false,
    reason: `发现 ${changed.length + addedToExistingQuest.length} 处任务目标定义变化，但 SAVE_FORMAT 仍为 ${actual.saveFormat}。`
      + '请递增 SAVE_FORMAT 后再更新基线，旧版本存档将不再读取：\n' + lines.join('\n'),
  };
}

/**
 * 更新基线前的门禁：删掉快照里已有的存档引用 ID 必须递增 SAVE_FORMAT。
 * 新增任务允许，给已有任务加目标不允许。
 */
export function reviewContractUpdate(
  previous: StoryContractSnapshot,
  actual: StoryContractSnapshot,
): ContractUpdateReview {
  const previousFormat = previous.saveFormat ?? SAVE_FORMAT;
  if (actual.saveFormat < previousFormat) {
    return { ok: false, reason: `SAVE_FORMAT 从 ${previousFormat} 回退到 ${actual.saveFormat}，存档格式不能降级。` };
  }
  if (!previous.saveIdentity) return { ok: true };
  const actualIdentity = new Set(actual.saveIdentity);
  const removed = previous.saveIdentity.filter(id => !actualIdentity.has(id));
  if (actual.saveFormat === previousFormat) {
    if (removed.length) {
      return {
        ok: false,
        reason: `发现 ${removed.length} 个存档引用 ID 被删除或改名，但 SAVE_FORMAT 仍为 ${actual.saveFormat}。`
          + '请递增 SAVE_FORMAT 后再更新基线，旧版本存档将不再读取：\n'
          + removed.map(id => `  ${id}`).join('\n'),
      };
    }
    return reviewGoalDefinitionUpdate(previous, actual, previousFormat) ?? { ok: true };
  }
  return { ok: true };
}

function diffStringRecord(
  section: 'enemyPlacements' | 'enemyRules' | 'entityRules' | 'itemDropRules' | 'placements' | 'mapEntryPlacements' | 'barriers',
  expected: Record<string, string> | undefined,
  actual: Record<string, string> | undefined,
): StoryContractDiff[] {
  const left = expected ?? {};
  const right = actual ?? {};
  const diffs: StoryContractDiff[] = [];
  for (const id of sortedUnique([...Object.keys(left), ...Object.keys(right)])) {
    if (left[id] !== right[id]) {
      diffs.push({ section, id, field: 'rule', expected: left[id] ?? null, actual: right[id] ?? null });
    }
  }
  return diffs;
}

function diffRecord<T extends object>(
  section: StoryContractDiff['section'],
  expected: Record<string, T>,
  actual: Record<string, T>,
): StoryContractDiff[] {
  const diffs: StoryContractDiff[] = [];
  const ids = sortedUnique([...Object.keys(expected), ...Object.keys(actual)]);
  for (const id of ids) {
    const left = expected[id];
    const right = actual[id];
    if (!left || !right) {
      diffs.push({ section, id, field: '<entry>', expected: left ?? null, actual: right ?? null });
      continue;
    }
    const fields = sortedUnique([...Object.keys(left), ...Object.keys(right)]);
    for (const field of fields) {
      const a = (left as Record<string, unknown>)[field];
      const b = (right as Record<string, unknown>)[field];
      if (JSON.stringify(a) !== JSON.stringify(b)) {
        diffs.push({ section, id, field, expected: a, actual: b });
      }
    }
  }
  return diffs;
}

export function diffStoryContractSnapshots(
  expected: StoryContractSnapshot,
  actual: StoryContractSnapshot,
): StoryContractDiff[] {
  const diffs: StoryContractDiff[] = [];
  if (expected.saveFormat !== actual.saveFormat) {
    diffs.push({
      section: 'saveFormat',
      id: 'saveFormat',
      field: 'format',
      expected: expected.saveFormat ?? null,
      actual: actual.saveFormat,
    });
  }
  const previousIdentity = new Set(expected.saveIdentity ?? []);
  const actualIdentity = new Set(actual.saveIdentity ?? []);
  for (const id of expected.saveIdentity ?? []) {
    if (!actualIdentity.has(id)) diffs.push({ section: 'saveIdentity', id, field: 'removed', expected: id, actual: null });
  }
  for (const id of actual.saveIdentity ?? []) {
    if (!previousIdentity.has(id)) diffs.push({ section: 'saveIdentity', id, field: 'added', expected: null, actual: id });
  }
  if (JSON.stringify(expected.summary) !== JSON.stringify(actual.summary)) {
    diffs.push({ section: 'summary', id: 'summary', field: 'counts', expected: expected.summary, actual: actual.summary });
  }
  diffs.push(...diffRecord('quests', expected.quests, actual.quests));
  diffs.push(...diffRecord('events', expected.events, actual.events));
  diffs.push(...diffRecord('scripts', expected.scripts, actual.scripts));
  diffs.push(...diffStringRecord('enemyPlacements', expected.enemyPlacements, actual.enemyPlacements));
  diffs.push(...diffStringRecord('enemyRules', expected.enemyRules, actual.enemyRules));
  diffs.push(...diffStringRecord('entityRules', expected.entityRules, actual.entityRules));
  diffs.push(...diffStringRecord('itemDropRules', expected.itemDropRules, actual.itemDropRules));
  diffs.push(...diffStringRecord('placements', expected.placements, actual.placements));
  diffs.push(...diffStringRecord('mapEntryPlacements', expected.mapEntryPlacements, actual.mapEntryPlacements));
  diffs.push(...diffStringRecord('barriers', expected.barriers, actual.barriers));
  return diffs;
}

export function formatStoryContractDiffs(diffs: readonly StoryContractDiff[], limit = 40): string {
  const lines = diffs.slice(0, limit).map(diff =>
    `  [${diff.section}] ${diff.id}.${diff.field}: ${JSON.stringify(diff.expected)} -> ${JSON.stringify(diff.actual)}`);
  if (diffs.length > limit) lines.push(`  ... 其余 ${diffs.length - limit} 处差异已省略`);
  return lines.join('\n');
}

function readSnapshotIfPresent(path: string): StoryContractSnapshot | undefined {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as StoryContractSnapshot;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

function main(): void {
  const update = process.argv.includes('--update');
  const campaign = parseCampaign(JSON.parse(readFileSync(DEFAULT_CAMPAIGN, 'utf8')));
  const actual = buildStoryContractSnapshot(campaign);
  if (update) {
    const previous = readSnapshotIfPresent(DEFAULT_SNAPSHOT);
    if (!previous) {
      console.log('未找到旧快照，首次生成剧情行为契约基线。');
    } else {
      const review = reviewContractUpdate(previous, actual);
      if (!review.ok) {
        console.error(`拒绝更新基线：${review.reason}`);
        process.exitCode = 1;
        return;
      }
      const diffs = diffStoryContractSnapshots(previous, actual);
      if (diffs.length) {
        console.log(`旧基线与当前内容有 ${diffs.length} 处差异，确认后写入新基线：\n${formatStoryContractDiffs(diffs)}`);
      } else {
        console.log('旧基线与当前内容一致，重写基线文件。');
      }
    }
    writeFileSync(DEFAULT_SNAPSHOT, `${JSON.stringify(actual, null, 2)}\n`, 'utf8');
    console.log(`已更新剧情行为契约基线：quests=${actual.summary.quests}, events=${actual.summary.events}, scripts=${actual.summary.scripts}, stages=${actual.summary.stages}`);
    return;
  }
  const expected = JSON.parse(readFileSync(DEFAULT_SNAPSHOT, 'utf8')) as StoryContractSnapshot;
  const diffs = diffStoryContractSnapshots(expected, actual);
  if (!diffs.length) {
    console.log(`剧情行为契约核对通过：quests=${actual.summary.quests}, events=${actual.summary.events}, scripts=${actual.summary.scripts}, stages=${actual.summary.stages}`);
    return;
  }
  console.error(`发现 ${diffs.length} 处剧情/任务行为契约变化（确认有意改动后请运行 npm run audit:story:contract -- --update）：\n${formatStoryContractDiffs(diffs)}`);
  process.exitCode = 1;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) main();
