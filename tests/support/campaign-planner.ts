import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { prepareSavedGame } from '../../src/application/saved-game.ts';
import { nearInteractive } from '../../src/domain/chests.ts';
import { interactionCandidateRank, withinInteractionRange } from '../../src/domain/interaction.ts';
import { overlapsFootRect } from '../../src/domain/navigation.ts';
import type { CampaignQuest } from '../../src/domain/campaign.ts';
import type { ChoiceOption } from '../../src/domain/content.ts';
import type { EquipmentSlot } from '../../src/domain/items.ts';
import { storyConditionReferences, type StoryCondition } from '../../src/domain/story-condition.ts';
import type { StoryCommand, StoryEvent, StoryNode, StoryPlace } from '../../src/domain/story-graph.ts';
import { storyExitId } from '../../src/domain/story-world.ts';
import { encounterSpawnId } from '../../src/domain/world-enemies.ts';
import {
  buildCampaignIndexes,
  buildContentSourceIndexes,
  walkStoryCondition,
  type CampaignIndexes,
  type ContentSourceIndexes,
  type QuestHarnessContent,
} from './quest-e2e-indexes.ts';
import {
  CampaignCoverageLedger,
  mergeCampaignCoverageReports,
  type CampaignCoverageCategory,
  type CampaignCoverageReport,
} from './campaign-coverage.ts';
import {
  campaignRouteProfile,
  type CampaignRouteName,
  type CampaignRouteProfile,
  type PlaythroughMilestone,
} from './campaign-route-profiles.ts';
import {
  createPlaythroughHarness,
  DEFAULT_PLAYTHROUGH_SEED,
  type ChoicePolicyContext,
  type EntitySelector,
  type PlaythroughAction,
  type PlaythroughHarness,
  type PlaythroughHarnessOptions,
  type StableSave,
} from './playthrough-harness.ts';
import {
  PlaythroughOracleRuntime,
  type CampaignOracleSummary,
  type OracleDecisionToken,
  type OracleObservationSource,
  type OracleRuntimeProblem,
} from './playthrough-oracle-runtime.ts';
import { loadOfficialQuestContent } from './story-test-runtime.ts';

/** 覆盖模式：已完成的 source=choice 事件不能再作为重复近身事件的“可通往目标地图”理由。 */
export function choiceEventStillOpensDestination(
  choiceEventId: string,
  completedEvents: ReadonlySet<string>,
): boolean {
  return !completedEvents.has(choiceEventId);
}

/** 覆盖模式：普通事件只主动推进一次；repeat 事件可在状态变化后再次回访。 */
export function coverEventCanBeRevisited(
  event: { id: string; repeat?: boolean },
  advancedEvents: ReadonlySet<string>,
): boolean {
  return !advancedEvents.has(event.id) || event.repeat === true;
}

export interface PlaythroughIssue {
  code: string;
  assertionCode: string;
  message: string;
  route: string;
  step: number;
  questId?: string;
  eventId?: string;
  mapId?: string;
  x?: number;
  y?: number;
  seed: number;
  draws: number;
  actionIndex: number | null;
  lastCheckpoint?: string;
  lastCheckpointSha256?: string;
  oracleCode?: string;
  oracleStep?: string;
  actionLog: { index: number; kind: string; name: string; params: Record<string, unknown>; result?: Record<string, unknown>; error?: string }[];
  reproduceCommand: string;
}

export interface PlannerConsequenceBaseline {
  completedEvents: ReadonlySet<string>;
  flags: ReadonlySet<string>;
  choices: ReadonlyMap<string, string>;
  questStatuses: ReadonlyMap<string, string>;
}

interface ConsequenceTokens {
  events: Set<string>;
  flags: Set<string>;
  choices: Set<string>;
  quests: Set<string>;
}

export interface CampaignPlannerOptions {
  route: CampaignRouteName;
  untilQuest?: string;
  maxSteps?: number;
  seed?: number;
  classId?: string;
  content?: QuestHarnessContent;
  saved?: PlaythroughHarnessOptionsSaved;
  fromSavePath?: string;
  choiceOverrides?: Readonly<Record<string, string>>;
  skipRandomDraws?: number;
  autoEquipClassReward?: boolean;
  completeSideQuests?: boolean;
  sideQuestsDuringRoute?: boolean;
  forks?: boolean;
  forkDir?: string;
  coverAllEvents?: boolean;
  coverEventLimit?: number;
  forcedChoiceQueues?: Readonly<Record<string, readonly string[]>>;
  onStageAction?: PlaythroughHarnessOptions['onStageAction'];
  issuesPath?: string | false;
  checkpointPath?: string;
  autoConfirmPopups?: boolean;
  allowRecursiveConditionSolve?: boolean;
  replayActionsFrom?: readonly { kind: string; params?: Record<string, unknown> }[];
  milestones?: readonly PlaythroughMilestone[];
  milestoneDir?: string;
  /** 声明覆盖门禁：只在路线结束时运行 I-13 覆盖核对。 */
  oracleCoverageGate?: boolean;
  /** 仅用于测试/替代宿主注入观察来源；默认读取真实 PlaythroughHarness。 */
  oracleObservationSource?: OracleObservationSource;
}

type PlaythroughHarnessOptionsSaved = NonNullable<Parameters<typeof createPlaythroughHarness>[0]>['saved'];

export interface ExportedMilestone {
  id: string;
  route: CampaignRouteName;
  untilQuest: string;
  label: string;
  path: string;
  bytes: number;
  sha256: string;
}

export interface ForkChoiceCase {
  choiceId: string;
  script: string;
  node: string;
  choiceKey: string;
  value: string;
  forcedValue: string;
  checkpointPath: string;
  executed: boolean;
  committed: boolean;
  branchQuests: string[];
  executedChoiceCases: string[];
  executedEvents: string[];
  error?: string;
}

export interface ForkChoiceSummary {
  checkpointsRecorded: number;
  cases: ForkChoiceCase[];
  failed: number;
  executedChoiceCases: string[];
}

export interface CampaignPlaythroughResult {
  route: CampaignRouteName;
  status: 'completed' | 'failed';
  stopReason: string;
  untilQuest: string;
  reachedTarget: boolean;
  mainCompleted: number;
  completedQuests: string[];
  steps: number;
  issues: PlaythroughIssue[];
  coverage: CampaignCoverageReport;
  coverageSummary: string;
  lastCheckpointPath?: string;
  actions: PlaythroughAction[];
  checkpoints: StableSave[];
  exportedMilestones: ExportedMilestone[];
  sideQuests?: {
    expected: number;
    completed: number;
    blocked: { questId: string; status: string; reason: string }[];
  };
  forks?: ForkChoiceSummary;
  coverEventsExecuted?: number;
  repeatQuests?: {
    questId: string;
    status: string;
    cycle: number;
    completedCycles: number;
    receiptCycle?: number;
    receiptExperience?: number;
    receiptMoney?: number;
  }[];
  durationMs: number;
  oracle: CampaignOracleSummary;
  harness: PlaythroughHarness;
}

const DEFAULT_ISSUES_PATH = '.diagnostics/playthrough/issues.jsonl';
const DEFAULT_CHECKPOINT_PATH = '.diagnostics/playthrough/last-stable.json';

interface EventMeta {
  effectsQuests: Set<string>;
  effectsFlags: Set<string>;
  flagValues: Map<string, boolean>;
  clearsFlags: Set<string>;
  effectsChoices: Set<string>;
  givesItems: Set<string>;
  resetSideQuests: boolean;
}

export interface CoverNeededPlan {
  neededEvents: Set<string>;
  goalEvents: Set<string>;
  neededQuests: Set<string>;
  choiceWants: Map<string, Set<string>>;
}

type PlannerDecision =
  | { kind: 'win-encounter'; key: string; priority: number; reason: string; target: string; eventId?: string; questId?: string }
  | { kind: 'advance-event'; key: string; priority: number; reason: string; eventId: string; questId?: string; cover?: boolean }
  | { kind: 'lose-encounter'; key: string; priority: number; reason: string; target: string; eventId?: string }
  | { kind: 'interact'; key: string; priority: number; reason: string; selector: EntitySelector; questId?: string }
  | { kind: 'fight-enemy'; key: string; priority: number; reason: string; enemyId: string; questId?: string }
  | { kind: 'pickup-item'; key: string; priority: number; reason: string; item: string; quantity: number; mapId: string; maxRounds: number; questId?: string }
  | { kind: 'weaken-enemy'; key: string; priority: number; reason: string; enemyId: string; source: { id: string; map: string; x: number; y: number }; questId?: string }
  | { kind: 'recruit-item'; key: string; priority: number; reason: string; item: string; questId?: string }
  | { kind: 'equip-item'; key: string; priority: number; reason: string; item: string; questId?: string }
  | { kind: 'unequip-item'; key: string; priority: number; reason: string; slot: EquipmentSlot; questId?: string };

interface ReachableEntity {
  mapId: string;
  entity: ReturnType<PlaythroughHarness['visibleEntities']>[number];
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function assertionCodeFor(message: string): string {
  if (/不可达|没有可站立|穿墙|路径|不可接近/.test(message)) return 'I-01_PATH_AND_EXIT';
  if (/交互格|抢占|交互资格|交互类型/.test(message)) return 'I-02_INTERACT_PRIORITY';
  if (/可见实体|投影/.test(message)) return 'I-03_PROJECTION_PARITY';
  if (/遭遇战|敌人无法|结算|血线/.test(message)) return 'I-04_ENEMY_AND_CAPTURE';
  if (/事件未触发|找不到可到达|找不到|卡住|断链|未静止/.test(message)) return 'I-05_CHAIN_LIVENESS';
  if (/舞台|演出|舞台层/.test(message)) return 'I-08_SPEAKER_AND_ASSETS';
  if (/存档|读档|prepareSavedGame/.test(message)) return 'SAVE_ROUNDTRIP';
  return 'PLANNER_STEP_FAILED';
}

function placeMaps(place: StoryPlace | undefined): string[] {
  if (!place) return [];
  if (place.type === 'fixed') return [place.map];
  if (place.type === 'alternatives') return place.spots.map(spot => spot.map);
  return [];
}

function scriptReachableNodes(nodes: Map<string, StoryNode>, entry: string): StoryNode[] {
  const result: StoryNode[] = [];
  const seen = new Set<string>();
  const visit = (id: string): void => {
    if (seen.has(id)) return;
    seen.add(id);
    const node = nodes.get(id);
    if (!node) return;
    result.push(node);
    const exit = node.exit;
    if (exit.type === 'next') visit(exit.target.node);
    else if (exit.type === 'branch') { visit(exit.then.node); visit(exit.otherwise.node); }
    else if (exit.type === 'choice') for (const target of Object.values(exit.cases)) visit(target.node);
    else if (exit.type === 'call') { visit(exit.target.node); visit(exit.then.node); }
    else if (exit.type === 'waitEncounter') for (const target of Object.values(exit.outcomes)) visit(target.node);
  };
  visit(entry);
  return result;
}

function collectEventMeta(content: QuestHarnessContent): Map<string, EventMeta> {
  const campaign = content.campaign;
  const result = new Map<string, EventMeta>();
  for (const event of campaign.events) {
    const script = campaign.scripts[event.script];
    const meta: EventMeta = {
      effectsQuests: new Set(),
      effectsFlags: new Set(),
      flagValues: new Map(),
      clearsFlags: new Set(),
      effectsChoices: new Set(),
      givesItems: new Set(),
      resetSideQuests: false,
    };
    if (script) {
      const nodes = new Map(script.nodes.map(node => [node.id, node]));
      for (const node of scriptReachableNodes(nodes, script.entry)) {
        if (node.exit.type === 'choice') meta.effectsChoices.add(node.exit.choice);
        for (const command of node.commands) {
          if (command.type === 'quest') {
            if ('quest' in command.command) meta.effectsQuests.add(command.command.quest);
            if (command.command.type === 'reset-side-quests') meta.resetSideQuests = true;
          } else if (command.type === 'flag') {
            const value = command.value ?? true;
            meta.effectsFlags.add(command.flag);
            meta.flagValues.set(command.flag, value);
            if (!value) meta.clearsFlags.add(command.flag);
          } else if (command.type === 'world') {
            if (command.command.kind === 'flag') {
              const value = command.command.value ?? true;
              meta.effectsFlags.add(command.command.id);
              meta.flagValues.set(command.command.id, value);
              if (!value) meta.clearsFlags.add(command.command.id);
            }
            if (command.command.kind === 'choice') meta.effectsChoices.add(command.command.id);
          } else if (command.type === 'item-give' || command.type === 'item-drop') {
            meta.givesItems.add(command.item);
          }
        }
      }
    }
    result.set(event.id, meta);
  }
  return result;
}

function conditionTokens(condition: StoryCondition | undefined): {
  flags: string[];
  choices: string[];
  quests: string[];
  events: string[];
  items: string[];
  encounters: string[];
} {
  const refs = storyConditionReferences(condition);
  return {
    flags: [...refs.flags],
    choices: [...refs.choices],
    quests: [...refs.quests],
    events: [...refs.events],
    items: [...refs.items],
    encounters: [...refs.encounters],
  };
}

export function isPurePresentationScript(
  event: StoryEvent,
  nodes: readonly StoryNode[],
  hasChoice: boolean,
): boolean {
  if (event.source === 'battle' || hasChoice) return false;
  for (const node of nodes) {
    if (node.exit.type === 'waitEncounter') return false;
    for (const command of node.commands) {
      if (command.type === 'quest') return false;
    }
  }
  return true;
}

export function placementConditionClosesWhenEventCompletes(
  condition: StoryCondition,
  completedEvents: ReadonlySet<string>,
  selfEventId?: string,
): boolean {
  let closes = false;
  walkStoryCondition(condition, (node, negated) => {
    if (closes) return;
    if (node.type === 'event' && node.status === 'completed' && negated
      && node.event !== selfEventId && !completedEvents.has(node.event)) closes = true;
  });
  return closes;
}

export const STATE_BOUND_FAILURE_TOTAL_LIMIT = 5;

/** 失败记录绑定触发失败时的语义状态：状态变化后允许重试，同一状态仍保持失败屏蔽，总尝试次数兜底。 */
export class StateBoundFailureTracker {
  private readonly counts = new Map<string, number>();
  private readonly signatures = new Map<string, string>();
  private readonly totals = new Map<string, number>();

  has(key: string): boolean {
    return this.totals.has(key);
  }

  keys(): string[] {
    return [...this.totals.keys()];
  }

  clear(key: string): void {
    this.counts.delete(key);
    this.signatures.delete(key);
    this.totals.delete(key);
  }

  count(key: string, currentSignature: string): number {
    const total = this.totals.get(key) ?? 0;
    if (total >= STATE_BOUND_FAILURE_TOTAL_LIMIT) return Math.max(total, this.counts.get(key) ?? 0);
    const signature = this.signatures.get(key);
    if (signature !== undefined && signature !== currentSignature) return 0;
    return this.counts.get(key) ?? 0;
  }

  record(key: string, amount: number, currentSignature: string): void {
    const previousSignature = this.signatures.get(key);
    const previousCount = previousSignature === currentSignature ? (this.counts.get(key) ?? 0) : 0;
    this.counts.set(key, previousCount + amount);
    this.signatures.set(key, currentSignature);
    this.totals.set(key, (this.totals.get(key) ?? 0) + 1);
  }
}

export class CampaignPlaythroughPlanner {
  readonly content: QuestHarnessContent;
  readonly route: CampaignRouteName;
  readonly profile: CampaignRouteProfile;
  readonly untilQuest: string;
  readonly seed: number;
  readonly classId?: string;
  readonly harness: PlaythroughHarness;
  readonly ledger: CampaignCoverageLedger;
  readonly issues: PlaythroughIssue[] = [];
  private readonly oracleRuntime: PlaythroughOracleRuntime;

  private readonly indexes: CampaignIndexes;
  private readonly sources: ContentSourceIndexes;
  private readonly eventById: Map<string, StoryEvent>;
  private readonly eventOrder: Map<string, number>;
  private readonly eventMeta: Map<string, EventMeta>;
  private readonly eventsByBattleKey: Map<string, StoryEvent[]>;
  private readonly acceptingEventsByQuest = new Map<string, StoryEvent[]>();
  private readonly enemySpawnEvents = new Map<string, StoryEvent[]>();
  private readonly choiceProducerEvents = new Map<string, StoryEvent[]>();
  private readonly flagProducerEvents = new Map<string, StoryEvent[]>();
  private readonly encounterProducerEvents = new Map<string, StoryEvent[]>();
  private readonly groupKindByQuest: Map<string, 'main' | 'side'>;
  private readonly issuesPath: string | false;
  private readonly checkpointPath: string;
  private readonly failures = new StateBoundFailureTracker();
  private stateSignatureCache?: { key: string; value: string };
  private readonly scriptCache = new Map<string, StoryNode[]>();
  private lastStablePath: string | undefined;
  private lastStableSha: string | undefined;
  private lastStableActionCount = 0;
  private lastMainCompleted = -1;
  private started = false;
  private readonly completedMainHistory: string[] = [];
  private readonly completedMainSeen = new Set<string>();
  private reachableCache?: { key: string; maps: ReadonlySet<string> };
  private frontierDependencyEventIds = new Set<string>();
  private frontierDependencyMaps = new Set<string>();
  private frontierDependencyCache?: {
    key: string;
    quests: Set<string>;
    eventIds: Set<string>;
    maps: Set<string>;
  };
  private unlockedExitReachCache = new Map<string, Set<string>>();
  private worldSnapshotCache?: {
    revision: number;
    snapshot: ReturnType<PlaythroughHarness['session']['storyWorld']['captureState']>;
  };

  constructor(options: CampaignPlannerOptions) {
    this.content = options.content ?? loadOfficialQuestContent();
    this.route = options.route;
    this.profile = campaignRouteProfile(options.route);
    this.untilQuest = options.untilQuest ?? this.profile.untilQuest;
    const questIds = new Set(this.content.campaign.quests.map(quest => quest.id));
    assert.ok(questIds.has(this.untilQuest), `目标任务不存在：${this.untilQuest}`);
    this.seed = options.seed ?? DEFAULT_PLAYTHROUGH_SEED;
    this.classId = options.classId ?? this.profile.classId;
    if (options.classId !== undefined) {
      assert.ok(
        this.content.storyClasses.classes.some(entry => entry.id === options.classId),
        `未知职业：${options.classId}`,
      );
    }
    this.autoEquipClassReward = options.autoEquipClassReward ?? false;
    this.completeSideQuests = options.completeSideQuests ?? false;
    this.sideQuestsDuringRoute = options.sideQuestsDuringRoute ?? this.completeSideQuests;
    this.forks = options.forks ?? false;
    this.forkDir = options.forkDir ?? '.diagnostics/playthrough/forks';
    this.coverAllEvents = options.coverAllEvents ?? false;
    this.coverEventLimit = options.coverEventLimit ?? 300;
    for (const [choiceKey, values] of Object.entries(options.forcedChoiceQueues ?? {})) {
      this.forcedChoiceQueues.set(choiceKey, [...values]);
    }
    this.indexes = buildCampaignIndexes(this.content.campaign);
    this.sources = buildContentSourceIndexes(this.content);
    this.eventById = new Map(this.content.campaign.events.map(event => [event.id, event]));
    this.eventOrder = new Map(this.content.campaign.events.map((event, index) => [event.id, index]));
    this.eventMeta = collectEventMeta(this.content);
    const eventsByScriptAll = new Map<string, StoryEvent[]>();
    for (const event of this.content.campaign.events) {
      const list = eventsByScriptAll.get(event.script) ?? [];
      list.push(event);
      eventsByScriptAll.set(event.script, list);
    }
    for (const scriptId of Object.keys(this.content.campaign.scripts)) {
      const quests = new Set<string>();
      for (const node of this.scriptNodes(scriptId)) {
        for (const command of node.commands) {
          if (command.type === 'quest' && 'quest' in command.command && command.command.type === 'accept') {
            quests.add(command.command.quest);
          }
        }
      }
      for (const questId of quests) {
        const list = this.acceptingEventsByQuest.get(questId) ?? [];
        for (const event of eventsByScriptAll.get(scriptId) ?? []) list.push(event);
        this.acceptingEventsByQuest.set(questId, list);
      }
    }
    for (const [scriptId, script] of Object.entries(this.content.campaign.scripts)) {
      const enemies = new Set<string>();
      for (const node of script.nodes) {
        if (node.exit.type === 'waitEncounter') {
          for (const spawn of node.exit.encounter.spawns ?? []) enemies.add(spawn.enemyId);
        }
        for (const command of node.commands) {
          if (command.type === 'encounter') {
            for (const spawn of command.encounter.spawns ?? []) enemies.add(spawn.enemyId);
          }
        }
      }
      for (const enemyId of enemies) {
        const list = this.enemySpawnEvents.get(enemyId) ?? [];
        for (const event of eventsByScriptAll.get(scriptId) ?? []) {
          if (!list.includes(event)) list.push(event);
        }
        this.enemySpawnEvents.set(enemyId, list);
      }
    }
    for (const event of this.content.campaign.events) {
      const script = this.content.campaign.scripts[event.script];
      const choices = new Set<string>();
      for (const node of script?.nodes ?? []) {
        if (node.exit.type === 'choice') choices.add(node.exit.choice);
      }
      for (const choice of choices) {
        const list = this.choiceProducerEvents.get(choice) ?? [];
        list.push(event);
        this.choiceProducerEvents.set(choice, list);
      }
      const meta = this.eventMeta.get(event.id);
      for (const flag of meta?.effectsFlags ?? []) {
        const list = this.flagProducerEvents.get(flag) ?? [];
        list.push(event);
        this.flagProducerEvents.set(flag, list);
      }
    }
    const eventsByScript = new Map<string, StoryEvent[]>();
    for (const event of this.content.campaign.events) {
      const list = eventsByScript.get(event.script) ?? [];
      list.push(event);
      eventsByScript.set(event.script, list);
    }
    for (const [scriptId, script] of Object.entries(this.content.campaign.scripts)) {
      const producers: string[] = [];
      for (const node of script.nodes) {
        if (node.exit.type === 'waitEncounter') producers.push(node.exit.encounter.id);
        for (const command of node.commands) {
          if (command.type === 'encounter') producers.push(command.encounter.id);
        }
      }
      for (const encounterId of producers) {
        for (const event of eventsByScript.get(scriptId) ?? []) {
          const list = this.encounterProducerEvents.get(encounterId) ?? [];
          if (!list.includes(event)) list.push(event);
          this.encounterProducerEvents.set(encounterId, list);
        }
      }
    }
    this.eventsByBattleKey = new Map();
    for (const event of this.content.campaign.events) {
      if (event.source !== 'battle' || !event.key) continue;
      const list = this.eventsByBattleKey.get(event.key) ?? [];
      list.push(event);
      this.eventsByBattleKey.set(event.key, list);
    }
    this.groupKindByQuest = new Map(
      this.content.campaign.questGroups.flatMap(group => group.questIds.map(id => [id, group.kind] as const)),
    );
    this.issuesPath = options.issuesPath === false ? false : options.issuesPath ?? DEFAULT_ISSUES_PATH;
    this.checkpointPath = options.checkpointPath ?? DEFAULT_CHECKPOINT_PATH;
    const saved = options.saved ?? (options.fromSavePath ? this.readSavedGame(options.fromSavePath) : undefined);
    const resumeMeta = options.fromSavePath ? this.readCheckpointMeta(options.fromSavePath) : undefined;
    const skipRandomDraws = options.skipRandomDraws ?? resumeMeta?.draws;
    this.harness = createPlaythroughHarness({
      content: this.content,
      ...(this.classId ? { classId: this.classId } : {}),
      targetQuestId: this.untilQuest,
      seed: this.seed,
      ...(skipRandomDraws !== undefined ? { skipRandomDraws } : {}),
      ...(saved !== undefined ? { saved } : {}),
      autoConfirmPopups: options.autoConfirmPopups ?? false,
      allowRecursiveConditionSolve: options.allowRecursiveConditionSolve ?? true,
      ...(options.onStageAction ? { onStageAction: options.onStageAction } : {}),
      choicePolicy: (choices, context) => this.pickChoice(choices, context, options.choiceOverrides),
    });
    this.ledger = new CampaignCoverageLedger(this.content, {
      route: this.route,
      ...(this.classId ? { classId: this.classId } : {}),
    });
    this.oracleRuntime = new PlaythroughOracleRuntime({
      harness: this.harness,
      content: this.content,
      coverageGate: options.oracleCoverageGate ?? false,
      ...(options.oracleObservationSource ? { observationSource: options.oracleObservationSource } : {}),
      onIssue: problem => this.recordOracleProblem(problem),
    });
    this.replayInitialActions = options.replayActionsFrom ? [...options.replayActionsFrom] : undefined;
    this.milestones = options.milestones ?? [];
    this.milestoneDir = options.milestoneDir ?? '.diagnostics/playthrough/milestones';
  }

  private readonly autoEquipClassReward: boolean;
  private readonly completeSideQuests: boolean;
  private readonly sideQuestsDuringRoute: boolean;
  private readonly forks: boolean;
  private readonly forkDir: string;
  private readonly coverAllEvents: boolean;
  private readonly coverEventLimit: number;
  private coverEventsExecuted = 0;
  private readonly coverAdvancedEvents = new Set<string>();
  private readonly coverLostOnce = new Set<string>();
  private coverNeededPlanCache?: { key: string; plan: CoverNeededPlan };
  private eventChoiceCache = new Map<string, boolean>();
  private readonly forcedChoiceQueues = new Map<string, string[]>();
  private readonly forkRecords: {
    choice: { script?: string; node?: string; choiceKey?: string; value: string; options?: readonly string[] };
    actionChoices: readonly { script?: string; node?: string; choiceKey?: string; value: string }[];
    choiceIndex: number;
    serialized: string;
    draws: number;
    replayActions: { kind: string; params?: Record<string, unknown> }[];
    actionIndex: number;
  }[] = [];
  private forkAnchor?: {
    serialized: string;
    draws: number;
    actionStart: number;
    choiceStart: number;
  };
  private forkProcessedChoiceCount = 0;
  private readonly replayInitialActions?: readonly { kind: string; params?: Record<string, unknown> }[];
  private readonly milestones: readonly PlaythroughMilestone[];
  private readonly milestoneDir: string;
  private readonly exportedMilestoneIds = new Set<string>();
  private readonly exportedMilestones: ExportedMilestone[] = [];

  private readSavedGame(filePath: string): NonNullable<PlaythroughHarnessOptionsSaved> {
    const full = path.resolve(process.cwd(), filePath);
    const raw = JSON.parse(fs.readFileSync(full, 'utf8')) as unknown;
    return raw as NonNullable<PlaythroughHarnessOptionsSaved>;
  }

  private readCheckpointMeta(filePath: string): { draws: number } | undefined {
    const full = path.resolve(process.cwd(), filePath.replace(/\.json$/, '.meta.json'));
    if (!fs.existsSync(full)) return undefined;
    try {
      const meta = JSON.parse(fs.readFileSync(full, 'utf8')) as { draws?: unknown };
      return typeof meta.draws === 'number' && Number.isSafeInteger(meta.draws) && meta.draws >= 0
        ? { draws: meta.draws }
        : undefined;
    } catch {
      return undefined;
    }
  }

  private collectNodeCommands(scriptId: string, nodeId: string): StoryCommand[] {
    const script = this.content.campaign.scripts[scriptId];
    if (!script) return [];
    const nodes = new Map(script.nodes.map(node => [node.id, node]));
    const result: StoryCommand[] = [];
    const seen = new Set<string>();
    const visit = (id: string): void => {
      if (seen.has(id)) return;
      seen.add(id);
      const node = nodes.get(id);
      if (!node) return;
      result.push(...node.commands);
      const exit = node.exit;
      if (exit.type === 'next') visit(exit.target.node);
      else if (exit.type === 'branch') { visit(exit.then.node); visit(exit.otherwise.node); }
      else if (exit.type === 'choice') for (const target of Object.values(exit.cases)) visit(target.node);
      else if (exit.type === 'call') { visit(exit.target.node); visit(exit.then.node); }
      else if (exit.type === 'waitEncounter') for (const target of Object.values(exit.outcomes)) visit(target.node);
    };
    visit(nodeId);
    return result;
  }

  private optionDestinationMaps(value: string, context: ChoicePolicyContext): string[] {
    const maps = new Set<string>();
    const target = context.casesMap?.[value];
    if (target) {
      const nodes = this.scriptNodesFromNode(target.script, target.node);
      for (const node of nodes) {
        for (const action of node.presentation) {
          if (action.type === 'stage' && this.content.maps.has(action.map)) maps.add(action.map);
        }
        for (const command of node.commands) {
          if (command.type === 'travel' && this.content.maps.has(command.destination.map)) maps.add(command.destination.map);
          if (command.type === 'world' && command.command.kind === 'travel' && this.content.maps.has(command.command.destination.map)) {
            maps.add(command.command.destination.map);
          }
        }
      }
    }
    if (context.choiceKey) {
      for (const event of this.indexes.choiceEvents.get(`${context.choiceKey}=${value}`) ?? []) {
        for (const node of this.scriptNodes(event.script)) {
          for (const action of node.presentation) {
            if (action.type === 'stage' && this.content.maps.has(action.map)) maps.add(action.map);
          }
          for (const command of node.commands) {
            if (command.type === 'travel' && this.content.maps.has(command.destination.map)) maps.add(command.destination.map);
            if (command.type === 'world' && command.command.kind === 'travel' && this.content.maps.has(command.command.destination.map)) {
              maps.add(command.command.destination.map);
            }
          }
        }
      }
    }
    return [...maps];
  }

  private scriptNodesFromNode(scriptId: string, nodeId: string): StoryNode[] {
    const script = this.content.campaign.scripts[scriptId];
    if (!script) return [];
    const nodes = new Map(script.nodes.map(node => [node.id, node]));
    const result: StoryNode[] = [];
    const seen = new Set<string>();
    const visit = (id: string): void => {
      if (seen.has(id)) return;
      seen.add(id);
      const node = nodes.get(id);
      if (!node) return;
      result.push(node);
      const exit = node.exit;
      if (exit.type === 'next') visit(exit.target.node);
      else if (exit.type === 'branch') { visit(exit.then.node); visit(exit.otherwise.node); }
      else if (exit.type === 'choice') for (const target of Object.values(exit.cases)) visit(target.node);
      else if (exit.type === 'call') { visit(exit.target.node); visit(exit.then.node); }
      else if (exit.type === 'waitEncounter') for (const target of Object.values(exit.outcomes)) visit(target.node);
    };
    visit(nodeId);
    return result;
  }

  private mapsReachableWithoutLockedExits(startMap: string): Set<string> {
    const session = this.harness.session;
    const cacheKey = [
      startMap,
      session.storyWorld.revision,
      session.questBook.stateVersion,
      session.questBook.version,
      session.runtimeState.sequence,
      session.runtimeRevision,
    ].join('|');
    const cached = this.unlockedExitReachCache.get(cacheKey);
    if (cached) return cached;
    if (this.unlockedExitReachCache.size >= 512) this.unlockedExitReachCache.clear();
    const seen = new Set<string>([startMap]);
    const queue = [startMap];
    for (let index = 0; index < queue.length && queue.length < 80; index++) {
      const mapId = queue[index]!;
      const map = this.content.maps.get(mapId);
      if (!map) continue;
      for (const exit of map.exits) {
        if (exit.destination === mapId || seen.has(exit.destination)) continue;
        if (!this.content.maps.has(exit.destination)) continue;
        const rule = this.sources.exitRuleByKey.get(`${mapId}\0${storyExitId(mapId, exit)}`);
        if (rule && !session.evaluateCondition(rule)) continue;
        if (!session.storyWorld.exitEnabled(mapId, exit)) continue;
        seen.add(exit.destination);
        queue.push(exit.destination);
      }
    }
    this.unlockedExitReachCache.set(cacheKey, seen);
    return seen;
  }

  private directChoiceMaps(): Set<string> {
    const session = this.harness.session;
    const direct = new Set<string>();
    const main = this.mainQuestOrder();
    const frontierRank = main.findIndex(quest => !this.questCompleted(quest.id));
    for (const [rank, quest] of main.entries()) {
      const status = session.status(quest.id);
      const inWindow = frontierRank >= 0 && rank >= frontierRank && rank <= frontierRank + 10;
      if (status !== 'active' && status !== 'ready' && !(status === 'available' && inWindow)) continue;
      for (const mapId of this.targetMapsForQuest(quest)) direct.add(mapId);
      for (const eventId of [...(quest.eventIds ?? []), ...(quest.storyEventIds ?? [])]) {
        const event = this.eventById.get(eventId);
        if (!event) continue;
        for (const mapId of this.targetMapsForEvent(event)) direct.add(mapId);
      }
    }
    return direct;
  }

  private preferredChoiceMaps(): Set<string> {
    const session = this.harness.session;
    const preferred = new Set<string>();
    const main = this.mainQuestOrder();
    const frontierRank = main.findIndex(quest => !this.questCompleted(quest.id));
    for (const mapId of this.frontierDependencyMaps) preferred.add(mapId);
    for (const [rank, quest] of main.entries()) {
      const status = session.status(quest.id);
      const inWindow = frontierRank >= 0 && rank >= frontierRank && rank <= frontierRank + 10;
      if (status !== 'active' && status !== 'ready' && !(status === 'available' && inWindow)) continue;
      for (const mapId of this.targetMapsForQuest(quest)) preferred.add(mapId);
      for (const eventId of [...(quest.eventIds ?? []), ...(quest.storyEventIds ?? [])]) {
        const event = this.eventById.get(eventId);
        if (!event) continue;
        for (const mapId of this.targetMapsForEvent(event)) preferred.add(mapId);
      }
    }
    return preferred;
  }

  private scoreChoiceOption(
    value: string,
    context: ChoicePolicyContext,
    dependencyQuests: ReadonlySet<string>,
  ): { score: number; hasEffect: boolean } {
    const commands: StoryCommand[] = [];
    const target = context.casesMap?.[value];
    if (target) commands.push(...this.collectNodeCommands(target.script, target.node));
    if (context.choiceKey) {
      for (const event of this.indexes.choiceEvents.get(`${context.choiceKey}=${value}`) ?? []) {
        for (const node of this.scriptNodes(event.script)) commands.push(...node.commands);
      }
    }
    const session = this.harness.session;
    const destinations = this.optionDestinationMaps(value, context);
    const preferredMaps = this.preferredChoiceMaps();
    const directMaps = this.directChoiceMaps();
    let mapScore = 0;
    for (const destination of destinations) {
      if (directMaps.has(destination)) mapScore += 2000;
      else if (preferredMaps.has(destination)) mapScore += 500;
      const reachable = this.mapsReachableWithoutLockedExits(destination);
      let directHits = 0;
      for (const direct of directMaps) if (reachable.has(direct)) directHits += 1;
      mapScore += directHits * 200;
      let hits = 0;
      for (const preferred of preferredMaps) if (reachable.has(preferred)) hits += 1;
      mapScore += hits * 60;
      let actionable = 0;
      for (const eventId of this.frontierDependencyEventIds) {
        const event = this.eventById.get(eventId);
        if (!event || session.runtimeState.completedEvents.includes(event.id)) continue;
        if (event.condition && !session.evaluateCondition(event.condition)) continue;
        if (this.targetMapsForEvent(event).some(mapId => reachable.has(mapId))) actionable += 1;
      }
      mapScore += actionable * 200;
    }
    const mainOrder = this.mainQuestOrder();
    const mainRank = new Map(mainOrder.map((quest, index) => [quest.id, index]));
    const frontierRank = mainOrder.findIndex(quest => !this.questCompleted(quest.id));
    const frontier = frontierRank < 0 ? mainOrder.length : frontierRank;
    let questScore = 0;
    let flagScore = 0;
    let hasEffect = destinations.length > 0;
    for (const command of commands) {
      if (command.type === 'flag') {
        hasEffect = true;
        if (command.value ?? true) flagScore += 2;
      } else if (command.type === 'world' && command.command.kind === 'flag') {
        hasEffect = true;
        if (command.command.value) flagScore += 2;
      } else if (command.type === 'quest') {
        hasEffect = true;
        const questCommand = command.command;
        if (!('quest' in questCommand)) {
          if (questCommand.type === 'reset-side-quests') hasEffect = true;
          continue;
        }
        const questId = questCommand.quest;
        const status = session.status(questId);
        const relevant = this.groupKindByQuest.get(questId) === 'main'
          && !(this.route === 'main' && questId.startsWith('quest-seq-'));
        const rank = mainRank.get(questId) ?? Number.POSITIVE_INFINITY;
        const distance = Number.isFinite(rank) ? Math.max(0, rank - frontier) : 0;
        if (questCommand.type === 'accept') {
          if (status === 'completed' || session.questBook.completedCycles(questId) >= 1) questScore -= 500;
          else if (status === 'active' || status === 'ready') questScore -= 120;
          else if (dependencyQuests.has(questId)) questScore += 700;
          else questScore += relevant ? 600 - distance * 15 : 20;
        } else if (questCommand.type === 'complete' || questCommand.type === 'script-complete') {
          if (status === 'active' || status === 'ready') {
            questScore += dependencyQuests.has(questId) ? 650 : relevant ? 550 - distance * 10 : 25;
          } else if (status === 'completed' || session.questBook.completedCycles(questId) >= 1) questScore -= 200;
        } else if (questCommand.type === 'script-ready') {
          if (status === 'active') {
            questScore += dependencyQuests.has(questId) ? 540 : relevant ? 400 - distance * 10 : 15;
          }
        } else if (questCommand.type === 'reset') {
          questScore -= 50;
        }
      }
    }
    if (this.coverAllEvents && context.choiceKey) {
      const plan = this.coverNeededPlan();
      if (plan.choiceWants.get(context.choiceKey)?.has(value)) questScore += 4000;
      const alreadyRecorded = this.harness.recordedChoices.some(entry =>
        entry.choiceKey === context.choiceKey && entry.value === value);
      questScore += alreadyRecorded ? -60 : 600;
      for (const event of this.indexes.choiceEvents.get(`${context.choiceKey}=${value}`) ?? []) {
        if (!session.runtimeState.completedEvents.includes(event.id)) questScore += 800;
      }
      for (const command of commands) {
        if (command.type !== 'quest' || !('quest' in command.command)) continue;
        const questCommand = command.command;
        if (
          questCommand.type === 'accept'
          && plan.neededQuests.has(questCommand.quest)
          && !['active', 'ready'].includes(session.status(questCommand.quest))
        ) {
          questScore += 1000;
        }
        if (
          ['accept', 'complete', 'script-complete', 'script-ready'].includes(questCommand.type)
          && this.groupKindByQuest.get(questCommand.quest) === 'main'
          && session.status(questCommand.quest) !== 'completed'
          && session.questBook.completedCycles(questCommand.quest) === 0
        ) {
          questScore += 30000;
        }
      }
      const preferredMaps = this.coverChoicePreferredMaps();
      const optionEvents = this.indexes.choiceEvents.get(`${context.choiceKey}=${value}`) ?? [];
      const currentMap = session.storyWorld.currentLocation?.map;
      for (const event of optionEvents) {
        const staged = new Set<string>();
        for (const node of this.scriptNodes(event.script)) {
          for (const action of node.presentation) {
            if (action.type === 'stage' && preferredMaps.has(action.map)) staged.add(action.map);
          }
        }
        for (const mapId of staged) {
          questScore += mapId === currentMap ? 300 : 900;
          let neededOnMap = 0;
          for (const neededId of plan.neededEvents) {
            const neededEvent = this.eventById.get(neededId);
            if (!neededEvent) continue;
            if (this.targetMapsForEvent(neededEvent).includes(mapId)) neededOnMap += 1;
          }
          let goalOnMap = 0;
          for (const goalId of plan.goalEvents) {
            const goalEvent = this.eventById.get(goalId);
            if (!goalEvent) continue;
            if (this.targetMapsForEvent(goalEvent).includes(mapId)) goalOnMap += 1;
          }
          questScore += Math.min(neededOnMap, 5) * 1000 + Math.min(goalOnMap, 5) * 2000;
        }
      }
      const currentEventId = this.currentChoiceEventId(context.choiceKey);
      for (const command of commands) {
        if (command.type === 'flag' && (command.value ?? true) && /^story:mem\d+:active$/.test(command.flag)) {
          questScore += 2000;
        }
        if (command.type === 'world' && command.command.kind === 'flag'
          && (command.command.value ?? true) && /^story:mem\d+:active$/.test(command.command.id)) {
          questScore += 2000;
        }
      }
      questScore -= this.coverFlagBlockPenalty(commands, currentEventId);
      questScore -= this.coverEventBlockPenalty(optionEvents, currentEventId);
    }
    return { score: questScore + Math.min(flagScore, 10) + mapScore, hasEffect };
  }

  private currentChoiceEventId(choiceKey: string): string | undefined {
    for (const run of this.harness.session.runtimeState.runs) {
      if (run.status !== 'running' || !run.cursor) continue;
      const script = this.content.campaign.scripts[run.cursor.script];
      const node = script?.nodes.find(entry => entry.id === run.cursor.node);
      if (node?.exit.type === 'choice' && node.exit.choice === choiceKey) return run.eventId;
    }
    return undefined;
  }

  /** 覆盖模式：避免某个选项把未完成事件条件里仍需要的旗标改成相反值（例如拒绝分支保留 gate flag）。 */
  private coverFlagBlockPenalty(commands: readonly StoryCommand[], excludeEventId?: string): number {
    const effects: { flag: string; value: boolean }[] = [];
    for (const command of commands) {
      if (command.type === 'flag') effects.push({ flag: command.flag, value: command.value ?? true });
      else if (command.type === 'world' && command.command.kind === 'flag') {
        effects.push({ flag: command.command.id, value: command.command.value ?? true });
      }
    }
    if (effects.length === 0) return 0;
    const completed = new Set(this.harness.session.runtimeState.completedEvents);
    const expectations = new Map<string, Set<boolean>>();
    for (const event of this.content.campaign.events) {
      if (event.source === 'start' || completed.has(event.id) || event.id === excludeEventId || !event.condition) continue;
      walkStoryCondition(event.condition, (node, negated) => {
        if (node.type !== 'flag') return;
        const expected = (node.value ?? true) !== negated;
        const set = expectations.get(node.flag) ?? new Set<boolean>();
        set.add(expected);
        expectations.set(node.flag, set);
      });
    }
    let penalty = 0;
    for (const effect of effects) {
      const wanted = expectations.get(effect.flag);
      if (!wanted) continue;
      for (const expected of wanted) {
        if (expected !== effect.value) { penalty += 6000; break; }
      }
    }
    return penalty;
  }

  /** 覆盖模式：避免选项完成一个未完成近身事件/摆放条件要求“尚未完成”的事件。 */
  private coverEventBlockPenalty(optionEvents: readonly StoryEvent[], excludeEventId?: string): number {
    if (optionEvents.length === 0) return 0;
    const session = this.harness.session;
    const completed = new Set(session.runtimeState.completedEvents);
    const expectations = new Map<string, Set<boolean>>();
    const collect = (condition: StoryCondition | undefined): void => {
      walkStoryCondition(condition, (node, negated) => {
        if (node.type !== 'event' || node.status !== 'completed') return;
        const expected = !negated;
        const set = expectations.get(node.event) ?? new Set<boolean>();
        set.add(expected);
        expectations.set(node.event, set);
      });
    };
    const nearActors = new Set<string>();
    for (const event of this.content.campaign.events) {
      if (event.source === 'start' || completed.has(event.id) || event.id === excludeEventId) continue;
      collect(event.condition);
      if (event.source === 'near' && event.near) nearActors.add(event.near);
    }
    const placements = [
      ...(this.content.campaign.placements ?? []),
      ...(this.content.campaign.entityRules ?? []),
    ];
    for (const placement of placements) {
      if (!nearActors.has(placement.actor)) continue;
      if (!('condition' in placement)) continue;
      collect(placement.condition);
    }
    let penalty = 0;
    for (const event of optionEvents) {
      const wanted = expectations.get(event.id);
      if (wanted?.has(false) && !completed.has(event.id)) penalty += 6000;
    }
    return penalty;
  }

  private coverChoicePreferredMaps(): Set<string> {
    const maps = new Set<string>();
    const session = this.harness.session;
    const current = session.storyWorld.currentLocation?.map;
    if (current) maps.add(current);
    const flags = new Set(this.worldSnapshot().flags);
    if (flags.has('story:mem1:active')) maps.add('kiyan-s-memory-layer-1-631d46d8');
    if (flags.has('story:mem2:active')) maps.add('kiyan-s-memory-layer-2-85e3306a');
    if (flags.has('story:mem3:active')) maps.add('kiyan-s-memory-layer-3-b767da17');
    if (flags.has('story:mem4:active')) maps.add('kiyan-s-memory-layer-4-d2d5bba8');
    if (flags.has('story:mem5:active')) maps.add('kiyan-s-final-memory-layer-1-3f5f502a');
    const plan = this.coverNeededPlan();
    for (const eventId of new Set([...plan.neededEvents, ...plan.goalEvents])) {
      const event = this.eventById.get(eventId);
      if (!event) continue;
      for (const mapId of this.targetMapsForEvent(event)) maps.add(mapId);
    }
    for (const questId of plan.neededQuests) {
      const quest = this.content.campaign.quests.find(entry => entry.id === questId);
      if (!quest) continue;
      for (const mapId of this.targetMapsForQuest(quest)) maps.add(mapId);
    }
    return maps;
  }

  private pickChoice(
    optionsList: ChoiceOption[],
    context: ChoicePolicyContext,
    overrides: Readonly<Record<string, string>> = {},
  ): ChoiceOption | undefined {
    const choiceKey = context.choiceKey;
    if (!choiceKey) return undefined;
    const forcedQueue = this.forcedChoiceQueues.get(choiceKey);
    if (forcedQueue && forcedQueue.length > 0) {
      const forcedValue = forcedQueue.shift()!;
      const forced = optionsList.find(option => option.value === forcedValue);
      if (forced) return forced;
    }
    const wanted = overrides[choiceKey] ?? this.profile.choices[choiceKey];
    if (wanted !== undefined) return optionsList.find(option => option.value === wanted);
    const dependencyQuests = this.frontierDependencyQuests();
    const scored = optionsList.map(option => ({
      option,
      ...this.scoreChoiceOption(option.value, context, dependencyQuests),
    }));
    if (!scored.some(entry => entry.hasEffect)) return undefined;
    let best = scored[0]!;
    for (const entry of scored) {
      if (entry.score > best.score) best = entry;
    }
    if (best.score === 0 && scored.every(entry => entry.score === 0)) return undefined;
    return best.option;
  }

  private mainQuestOrder(): CampaignQuest[] {
    const { campaign } = this.content;
    return campaign.quests.filter(quest => {
      if (this.groupKindByQuest.get(quest.id) !== 'main') return false;
      if (this.route === 'main' && quest.id.startsWith('quest-seq-')) return false;
      return true;
    });
  }

  private questCompleted(questId: string): boolean {
    const session = this.harness.session;
    return session.status(questId) === 'completed' || session.questBook.completedCycles(questId) >= 1;
  }

  private sideQuestsEnabled(): boolean {
    return this.completeSideQuests && (this.sideQuestsDuringRoute || this.targetReached());
  }

  private questPlanningComplete(questId: string): boolean {
    if (this.coverAllEvents) {
      const status = this.harness.session.status(questId);
      if (status === 'active' || status === 'ready') return false;
      if (status === 'available' && this.coverNeededPlan().neededQuests.has(questId)) return false;
    }
    if (this.completeSideQuests) {
      const quest = this.content.campaign.quests.find(entry => entry.id === questId);
      if (quest?.repeat) return this.harness.session.questBook.completedCycles(questId) >= 2;
    }
    return this.questCompleted(questId);
  }

  private isRelevantQuest(quest: CampaignQuest): boolean {
    const kind = this.groupKindByQuest.get(quest.id);
    if (kind === 'side') return this.sideQuestsEnabled();
    if (kind !== 'main') return false;
    if (this.route === 'main' && quest.id.startsWith('quest-seq-')) return false;
    return true;
  }

  private nextMainQuest(): CampaignQuest | undefined {
    for (const quest of this.mainQuestOrder()) {
      if (!this.questCompleted(quest.id)) return quest;
    }
    return undefined;
  }

  private targetReached(): boolean {
    const session = this.harness.session;
    if (!this.questCompleted(this.untilQuest)) return false;
    if (this.profile.endingEvent && this.untilQuest === this.profile.untilQuest) {
      return session.runtimeState.completedEvents.includes(this.profile.endingEvent);
    }
    return true;
  }

  private writeStableCheckpoint(reason: string): void {
    try {
      this.harness.assertStable();
      const save = this.harness.captureStableSave(`planner:${reason}`);
      const full = path.resolve(process.cwd(), this.checkpointPath);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, save.serialized, 'utf8');
      const metaFull = full.replace(/\.json$/, '.meta.json');
      fs.writeFileSync(metaFull, `${JSON.stringify({
        seed: this.seed,
        draws: save.draws,
        route: this.route,
        untilQuest: this.untilQuest,
        actionIndex: save.actionIndex,
        label: save.label,
      })}\n`, 'utf8');
      this.lastStablePath = full;
      this.lastStableSha = save.sha256;
      this.lastStableActionCount = this.harness.actions.length;
    } catch {
      // 检查点只是故障复现辅助：不稳定（演出中/弹窗）时跳过，下一次稳定点再写。
    }
  }

  private actionLogTail(): PlaythroughIssue['actionLog'] {
    return this.harness.actions
      .slice(Math.max(0, this.lastStableActionCount - 5))
      .slice(-80)
      .map(action => ({
        index: action.index,
        kind: action.kind,
        name: action.name,
        params: action.params,
        ...(action.result !== undefined ? { result: action.result } : {}),
        ...(action.error !== undefined ? { error: action.error } : {}),
      }));
  }

  private reproduceCommandText(): string {
    return [
      'node tools/run-story-playthrough.ts',
      `--route ${this.route}`,
      `--until-quest ${this.untilQuest}`,
      `--seed ${this.seed}`,
      ...(this.lastStablePath ? [`--from-save ${this.lastStablePath}`] : []),
    ].join(' ');
  }

  private appendIssue(issue: PlaythroughIssue): PlaythroughIssue {
    this.issues.push(issue);
    if (this.issuesPath) {
      const full = path.resolve(process.cwd(), this.issuesPath);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.appendFileSync(full, `${JSON.stringify(issue)}\n`, 'utf8');
    }
    return issue;
  }

  private recordIssue(
    error: unknown,
    context: {
      step: number;
      decision?: PlannerDecision;
      code?: string;
    },
  ): PlaythroughIssue {
    const message = errorMessage(error);
    const session = this.harness.session;
    const location = session.storyWorld.currentLocation;
    const decision = context.decision;
    const actionIndex = this.harness.actions.at(-1)?.index ?? null;
    const issue: PlaythroughIssue = {
      code: context.code ?? 'PLAYER_ACTION_FAILED',
      assertionCode: assertionCodeFor(message),
      message,
      route: this.route,
      step: context.step,
      ...(decision && 'questId' in decision && decision.questId !== undefined ? { questId: decision.questId } : {}),
      ...(decision && 'eventId' in decision && decision.eventId !== undefined ? { eventId: decision.eventId } : {}),
      ...(location ? { mapId: location.map, x: location.x, y: location.y } : {}),
      seed: this.seed,
      draws: this.harness.randomDraws,
      actionIndex,
      ...(this.lastStablePath ? { lastCheckpoint: this.lastStablePath } : {}),
      ...(this.lastStableSha ? { lastCheckpointSha256: this.lastStableSha } : {}),
      actionLog: this.actionLogTail(),
      reproduceCommand: this.reproduceCommandText(),
    };
    return this.appendIssue(issue);
  }

  private recordOracleProblem(problem: OracleRuntimeProblem): PlaythroughIssue {
    const issue: PlaythroughIssue = {
      code: problem.kind === 'missing-observation' ? 'ORACLE_OBSERVATION_MISSING' : `ORACLE_${problem.oracleCode}`,
      assertionCode: problem.assertionCode,
      oracleCode: problem.oracleCode,
      ...(problem.stepName !== undefined ? { oracleStep: problem.stepName } : {}),
      message: problem.message,
      route: this.route,
      step: problem.step,
      ...(problem.questId !== undefined ? { questId: problem.questId } : {}),
      ...(problem.eventId !== undefined ? { eventId: problem.eventId } : {}),
      ...(problem.mapId !== undefined ? { mapId: problem.mapId } : {}),
      ...(problem.x !== undefined ? { x: problem.x } : {}),
      ...(problem.y !== undefined ? { y: problem.y } : {}),
      seed: this.seed,
      draws: this.harness.randomDraws,
      actionIndex: problem.actionIndex ?? this.harness.actions.at(-1)?.index ?? null,
      ...(this.lastStablePath ? { lastCheckpoint: this.lastStablePath } : {}),
      ...(this.lastStableSha ? { lastCheckpointSha256: this.lastStableSha } : {}),
      actionLog: this.actionLogTail(),
      reproduceCommand: this.reproduceCommandText(),
    };
    return this.appendIssue(issue);
  }

  private observe(): void {
    this.ledger.observe(this.harness);
  }

  private scriptNodes(scriptId: string): StoryNode[] {
    const cached = this.scriptCache.get(scriptId);
    if (cached) return cached;
    const script = this.content.campaign.scripts[scriptId];
    if (!script) return [];
    const nodes = new Map(script.nodes.map(node => [node.id, node]));
    const reachable = scriptReachableNodes(nodes, script.entry);
    this.scriptCache.set(scriptId, reachable);
    return reachable;
  }

  private questRelevantEvents(quest: CampaignQuest): StoryEvent[] {
    const ids: string[] = [];
    const add = (id: string | undefined): void => {
      if (!id || ids.includes(id)) return;
      ids.push(id);
    };
    for (const id of quest.eventIds ?? []) add(id);
    for (const id of quest.storyEventIds ?? []) add(id);
    for (const event of this.indexes.eventsAcceptingQuest.get(quest.id) ?? []) add(event.id);
    for (const event of this.indexes.eventsReadyingQuest.get(quest.id) ?? []) add(event.id);
    for (const event of this.indexes.eventsCompletingQuest.get(quest.id) ?? []) add(event.id);
    return ids
      .map(id => this.eventById.get(id))
      .filter((event): event is StoryEvent => event !== undefined);
  }

  private reachableMaps(): ReadonlySet<string> {
    const session = this.harness.session;
    const location = session.storyWorld.currentLocation;
    const key = [
      location?.map ?? '',
      location?.x ?? -1,
      location?.y ?? -1,
      session.storyWorld.revision,
      session.questBook.version,
      session.runtimeRevision,
      session.runtimeState.sequence,
      session.party?.activeRevision ?? 0,
      session.hero?.level ?? 1,
      session.bag.revision,
      session.money,
    ].join('|');
    if (this.reachableCache?.key === key) return this.reachableCache.maps;
    const maps = this.harness.runtime.reachableMapsFrom();
    this.reachableCache = { key, maps };
    return maps;
  }

  private worldSnapshot(): ReturnType<PlaythroughHarness['session']['storyWorld']['captureState']> {
    const storyWorld = this.harness.session.storyWorld;
    if (this.worldSnapshotCache?.revision !== storyWorld.revision) {
      this.worldSnapshotCache = { revision: storyWorld.revision, snapshot: storyWorld.captureState() };
    }
    return this.worldSnapshotCache.snapshot;
  }

  private storyEntities(): ReturnType<PlaythroughHarness['session']['storyWorld']['captureState']>['entities'] {
    return this.worldSnapshot().entities;
  }

  private reachableMapOrder(preferred: readonly string[] = []): string[] {
    const session = this.harness.session;
    const current = session.storyWorld.currentLocation?.map;
    const reachable = this.reachableMaps();
    const result: string[] = [];
    const add = (id: string | undefined): void => {
      if (!id || result.includes(id)) return;
      if (!this.content.maps.has(id)) return;
      if (id !== current && !reachable.has(id)) return;
      result.push(id);
    };
    add(current);
    for (const id of preferred) add(id);
    for (const id of reachable) add(id);
    return result;
  }

  private findVisibleEntity(spec: {
    characterId?: string;
    actor?: string;
    entityId?: string;
    objective?: string;
    preferredMaps?: readonly string[];
  }): ReachableEntity | undefined {
    const hasSelector = Boolean(spec.entityId || spec.characterId || spec.objective || spec.actor);
    if (!hasSelector) return undefined;
    const session = this.harness.session;
    const current = session.storyWorld.currentLocation?.map;
    const reachable = this.reachableMaps();
    const maps: string[] = [];
    const add = (id: string | undefined): void => {
      if (!id || maps.includes(id)) return;
      if (!this.content.maps.has(id)) return;
      if (id !== current && !reachable.has(id)) return;
      maps.push(id);
    };
    add(current);
    for (const id of spec.preferredMaps ?? []) add(id);
    if (spec.actor) {
      for (const id of this.sources.mapsByActor.get(spec.actor) ?? []) add(id);
      for (const id of this.sources.mapsByChar.get(spec.actor) ?? []) add(id);
    }
    if (spec.characterId) {
      for (const id of this.sources.mapsByChar.get(spec.characterId) ?? []) add(id);
      for (const id of this.sources.mapsByActor.get(spec.characterId) ?? []) add(id);
    }
    if (spec.objective && !spec.actor && !spec.characterId && !spec.entityId) {
      return undefined;
    }
    for (const entity of this.storyEntities()) {
      if (!entity.map) continue;
      if (spec.entityId && entity.id !== spec.entityId) continue;
      if (spec.characterId && entity.characterId !== spec.characterId) continue;
      if (spec.actor && entity.actor !== spec.actor && entity.characterId !== spec.actor) continue;
      add(entity.map);
    }
    const hasSourceMaps = maps.length > 1 || (spec.preferredMaps?.length ?? 0) > 0;
    if (!hasSourceMaps) {
      for (const id of this.reachableMapOrder()) add(id);
    }
    for (const mapId of maps) {
      const entities = this.harness.visibleEntities(mapId);
      const hit = entities.find(entity => {
        if (spec.entityId && entity.id !== spec.entityId) return false;
        if (spec.characterId && entity.characterId !== spec.characterId) return false;
        if (spec.objective && entity.objective !== spec.objective) return false;
        if (spec.actor && entity.actor !== spec.actor && entity.characterId !== spec.actor) return false;
        return true;
      });
      if (hit) return { mapId, entity: hit };
    }
    // 已知来源地图未命中时再回退到全部可达地图，避免遗漏剧情迁徙后的新图。
    if (hasSourceMaps) {
      for (const mapId of this.reachableMapOrder()) {
        if (maps.includes(mapId)) continue;
        const entities = this.harness.visibleEntities(mapId);
        const hit = entities.find(entity => {
          if (spec.entityId && entity.id !== spec.entityId) return false;
          if (spec.characterId && entity.characterId !== spec.characterId) return false;
          if (spec.objective && entity.objective !== spec.objective) return false;
          if (spec.actor && entity.actor !== spec.actor && entity.characterId !== spec.actor) return false;
          return true;
        });
        if (hit) return { mapId, entity: hit };
      }
    }
    return undefined;
  }

  private entityInteractionAvailable(mapId: string, entity: ReturnType<PlaythroughHarness['visibleEntities']>[number]): boolean {
    const actor = this.content.world.actors[entity.actor];
    if (!actor) return false;
    const session = this.harness.session;
    const hasShop = this.content.shopActors?.has(entity.actor) ?? false;
    if (interactionCandidateRank(entity, actor, session, hasShop, mapId) === null) return false;
    const { cells } = this.harness.runtime.reachableCellsWithDynamicObstacles(mapId);
    return cells.some(pt => withinInteractionRange(pt, entity, actor, !!entity.flip, hasShop));
  }

  private targetMapsForQuest(quest: CampaignQuest): string[] {
    return [
      ...new Set([
        ...placeMaps(quest.places?.ready),
        ...placeMaps(quest.places?.available),
        ...placeMaps(quest.places?.active),
      ]),
    ];
  }

  private targetMapsForEvent(event: StoryEvent): string[] {
    return [...new Set([...(event.map ? [event.map] : []), ...placeMaps(event.place)])];
  }

  private eventEligibility(event: StoryEvent): { ok: true } | { ok: false; reason: string } {
    const session = this.harness.session;
    const completed = session.runtimeState.completedEvents.includes(event.id);
    const autoRepeatSource = event.source === 'choice' || event.source === 'quest' || event.source === 'event';
    if (completed && (!event.repeat || autoRepeatSource)) {
      return {
        ok: false,
        reason: event.repeat ? '重复自动事件已完成，等待新的玩家选择或状态变化' : '事件已完成',
      };
    }
    const activeRun = session.runtimeState.runs.some(run =>
      run.eventId === event.id && (run.status === 'running' || run.status === 'waiting'),
    );
    if (activeRun) return { ok: false, reason: '事件正在播放或等待结算' };
    if (event.condition && !session.evaluateCondition(event.condition)) {
      return { ok: false, reason: '条件未满足' };
    }
    const currentMap = session.storyWorld.currentLocation?.map;
    const reachable = this.reachableMaps();
    if (event.source === 'region') {
      if (!event.map || !event.region) return { ok: false, reason: '区域事件缺少地图/区域' };
      if (event.map !== currentMap && !reachable.has(event.map)) return { ok: false, reason: `地图不可达 ${event.map}` };
      const { cells } = this.harness.runtime.reachableCellsWithDynamicObstacles(event.map, {
        ignoreGuardEventIds: new Set([event.id]),
      });
      if (!cells.some(pt => overlapsFootRect(pt, event.region!))) {
        return { ok: false, reason: '区域触发框当前被障碍或锁区阻挡' };
      }
      return { ok: true };
    }
    if (event.source === 'near') {
      const maps = event.map ? [event.map] : this.reachableMapOrder();
      if (event.map && event.map !== currentMap && !reachable.has(event.map)) {
        return { ok: false, reason: `地图不可达 ${event.map}` };
      }
      const hit = this.findVisibleEntity({
        ...(event.entity ? { entityId: event.entity } : {}),
        ...(!event.entity && event.near ? { actor: event.near } : {}),
        ...(event.nearCharacterId ? { characterId: event.nearCharacterId } : {}),
        preferredMaps: maps,
      });
      if (!hit) return { ok: false, reason: `近身目标不在场 ${event.entity ?? event.near ?? event.nearCharacterId ?? ''}` };
      const actor = this.content.world.actors[hit.entity.actor];
      if (actor) {
        const { cells } = this.harness.runtime.reachableCellsWithDynamicObstacles(hit.mapId);
        if (!cells.some(pt => nearInteractive(pt, hit.entity, actor.collision, !!hit.entity.flip))) {
          return { ok: false, reason: `近身目标 ${hit.entity.actor} 当前被障碍隔绝` };
        }
      }
      const selected = session.nearEvent(hit.entity, hit.mapId);
      if (selected && selected.id !== event.id) {
        return { ok: false, reason: `近身事件被 ${selected.id} 优先命中` };
      }
      return { ok: true };
    }
    if (event.source === 'interaction') {
      const hit = this.findVisibleEntity({
        actor: event.key ?? '',
        preferredMaps: this.targetMapsForEvent(event),
      });
      if (!hit) return { ok: false, reason: `交互对象不在场 ${event.key ?? ''}` };
      const actor = this.content.world.actors[hit.entity.actor];
      if (actor) {
        const hasShop = this.content.shopActors?.has(hit.entity.actor) ?? false;
        const { cells } = this.harness.runtime.reachableCellsWithDynamicObstacles(hit.mapId);
        if (!cells.some(pt => withinInteractionRange(pt, hit.entity, actor, !!hit.entity.flip, hasShop))) {
          return { ok: false, reason: `交互对象 ${hit.entity.actor} 当前被障碍隔绝` };
        }
      }
      return { ok: true };
    }
    if (event.source === 'map-entry') {
      if (event.map && event.map !== currentMap && !reachable.has(event.map)) {
        return { ok: false, reason: `地图不可达 ${event.map}` };
      }
      return { ok: true };
    }
    if (event.source === 'battle') {
      const key = event.key ?? '';
      if (key.startsWith('defeat:') || key.startsWith('health-below-30:')) {
        return { ok: false, reason: '战斗事件必须通过真实击杀/削弱' };
      }
      if (!event.condition) {
        const statuses = [...session.storyWorld.encounterStatuses().values()];
        const matching = statuses.some(entry => entry.definitionId === key);
        const won = [...session.storyWorld.encounterStatuses().entries()].some(
          ([id, entry]) => (entry.definitionId === key || id === key) && entry.status === 'won',
        );
        if (matching && !won) return { ok: false, reason: '遭遇战尚未获胜' };
      }
      return { ok: true };
    }
    if (event.source === 'choice') {
      if (event.condition && session.evaluateCondition(event.condition)) return { ok: true };
      return { ok: false, reason: '选择条件尚未写入' };
    }
    return { ok: true };
  }

  private battleEventDecision(
    event: StoryEvent,
    priority: number,
    questId: string | undefined,
    reason: string,
  ): PlannerDecision | undefined {
    if (event.source !== 'battle' || !event.key) return undefined;
    const session = this.harness.session;
    if (!event.repeat && session.runtimeState.completedEvents.includes(event.id)) return undefined;
    if (session.runtimeState.runs.some(run =>
      run.eventId === event.id && (run.status === 'running' || run.status === 'waiting'))) return undefined;
    if (event.condition && !session.evaluateCondition(event.condition)) return undefined;
    if (event.key.startsWith('defeat:')) {
      const enemyId = event.key.slice('defeat:'.length);
      if (!this.hasFightTarget(enemyId)) return undefined;
      const key = `fight-event:${event.id}:${enemyId}`;
      if (this.failureCount(key) > 0) return undefined;
      return {
        kind: 'fight-enemy',
        key,
        priority,
        reason: `${reason}：击杀 ${enemyId} 触发 ${event.id}`,
        enemyId,
        ...(questId ? { questId } : {}),
      };
    }
    if (event.key.startsWith('health-below-30:')) {
      const enemyId = event.key.slice('health-below-30:'.length);
      const source = this.findWeakenSource(enemyId);
      if (!source) return undefined;
      const key = `weaken-event:${event.id}:${enemyId}`;
      if (this.failureCount(key) > 0) return undefined;
      return {
        kind: 'weaken-enemy',
        key,
        priority,
        reason: `${reason}：把 ${enemyId} 打到 30% 血线触发 ${event.id}`,
        enemyId,
        source,
        ...(questId ? { questId } : {}),
      };
    }
    return undefined;
  }

  private eventCandidatesForQuest(
    quest: CampaignQuest,
    priorityBase: number,
  ): PlannerDecision[] {
    const result: PlannerDecision[] = [];
    const events = this.questRelevantEvents(quest);
    events.forEach((event, index) => {
      const coverBonus = this.coverAllEvents
        ? (this.eventHasChoice(event) && !this.eventHasQuestCommands(event) ? 60 : 0)
          + (this.conditionFlagMayBeCleared(event.condition) ? 120 : 0)
          + (this.conditionHasTransientQuest(event.condition) ? 150 : 0)
          + (this.eventIsPurePresentation(event) ? 500 : 0)
          + (this.eventPlacementWindowClosingSoon(event) ? 800 : 0)
        : 0;
      const priority = priorityBase - Math.min(index, 20) + coverBonus;
      const battleDecision = this.battleEventDecision(event, priority, quest.id, `推进任务 ${quest.id}`);
      if (battleDecision) {
        result.push(battleDecision);
        return;
      }
      const key = `event:${event.id}`;
      if (this.failureCount(key) > 0) return;
      const eligibility = this.eventEligibility(event);
      if (!eligibility.ok) return;
      result.push({
        kind: 'advance-event',
        key,
        priority,
        reason: `推进任务 ${quest.id} 相关事件 ${event.id}`,
        eventId: event.id,
        questId: quest.id,
      });
    });
    return result;
  }

  private eventCandidatesAcceptingQuest(quest: CampaignQuest, priorityBase: number): PlannerDecision[] {
    const result: PlannerDecision[] = [];
    const ids = new Set<string>();
    for (const event of this.indexes.eventsAcceptingQuest.get(quest.id) ?? []) ids.add(event.id);
    for (const event of this.acceptingEventsByQuest.get(quest.id) ?? []) ids.add(event.id);
    const ordered = [...ids]
      .map(id => this.eventById.get(id))
      .filter((event): event is StoryEvent => event !== undefined)
      .sort((left, right) => (this.eventOrder.get(left.id) ?? 0) - (this.eventOrder.get(right.id) ?? 0));
    for (const event of ordered) {
      const key = `event:${event.id}`;
      if (this.failureCount(key) > 0) continue;
      if (!this.eventEligibility(event).ok) continue;
      result.push({
        kind: 'advance-event',
        key,
        priority: priorityBase,
        reason: `触发接取任务 ${quest.id} 的事件 ${event.id}`,
        eventId: event.id,
        questId: quest.id,
      });
    }
    return result;
  }

  private enemySpawnCandidatesForPlanner(enemyId: string): {
    mapId: string;
    spawn: { id: string; enemyId: string; x: number; y: number; respawn?: false };
    reachable: boolean;
  }[] {
    const session = this.harness.session;
    const current = session.storyWorld.currentLocation?.map;
    const reachable = this.reachableMaps();
    const result: { mapId: string; spawn: { id: string; enemyId: string; x: number; y: number; respawn?: false }; reachable: boolean }[] = [];
    const maps = [current ?? '', ...this.content.maps.keys()];
    for (const mapId of [...new Set(maps)]) {
      if (!mapId || !this.content.maps.has(mapId)) continue;
      const mapReachable = mapId === current || reachable.has(mapId);
      if (!mapReachable) continue;
      const map = this.content.maps.get(mapId)!;
      const push = (spawn: { id: string; enemyId: string; x: number; y: number; respawn?: false }): void => {
        if (spawn.enemyId !== enemyId) return;
        const state = session.enemyVitals(spawn.id);
        if (state.deadUntil === 'permanent' || (state.deadUntil !== undefined && spawn.respawn === false)) return;
        const { cells } = this.harness.runtime.reachableCellsWithDynamicObstacles(mapId);
        const canReach = cells.some(pt => Math.hypot(pt.x - spawn.x, pt.y - spawn.y) <= 48);
        result.push({ mapId, spawn, reachable: canReach });
      };
      for (const spawn of map.enemySpawns ?? []) {
        if (session.isEnemyAvailable(mapId, enemyId)) push(spawn);
      }
      for (const spawn of this.content.campaign.enemyPlacements ?? []) {
        if (spawn.map === mapId && session.isEnemyPlacementActive(spawn)) push(spawn);
      }
      for (const spawn of session.storyWorld.enemySpawns(mapId)) push(spawn);
    }
    return result;
  }

  private hasFightTarget(enemyId: string): boolean {
    const active = this.harness.session.storyWorld.activeEncounters.some(encounter =>
      encounter.spawns.some(spawn => spawn.enemyId === enemyId),
    );
    if (active) return true;
    return this.enemySpawnCandidatesForPlanner(enemyId).some(candidate => candidate.reachable);
  }

  private findWeakenSource(enemyId: string): { id: string; map: string; x: number; y: number } | undefined {
    const session = this.harness.session;
    for (const encounter of session.storyWorld.activeEncounters) {
      const spawn = encounter.spawns.find(entry => entry.enemyId === enemyId);
      if (spawn) return { id: encounterSpawnId(encounter.id, spawn.id), map: encounter.map, x: spawn.x, y: spawn.y };
    }
    const candidate = this.enemySpawnCandidatesForPlanner(enemyId).find(entry => entry.reachable);
    if (candidate) {
      return { id: candidate.spawn.id, map: candidate.mapId, x: candidate.spawn.x, y: candidate.spawn.y };
    }
    return undefined;
  }

  private itemEquipped(item: string): EquipmentSlot | undefined {
    const equipment = this.harness.session.bag.equipmentFor('player');
    for (const [slot, id] of Object.entries(equipment)) {
      if (!id) continue;
      const entry = this.harness.session.bag.get(id);
      if (entry?.item === item) return slot as EquipmentSlot;
    }
    return undefined;
  }

  private itemCandidates(
    quest: CampaignQuest,
    item: string,
    quantity: number,
    priorityBase: number,
  ): PlannerDecision[] {
    const session = this.harness.session;
    const remaining = quantity - session.itemCount(item);
    if (remaining <= 0) return [];
    const result: PlannerDecision[] = [];
    const itemDef = this.content.items.items[item];
    if (quest.itemCompletion === 'equipped-item-shortcut' && itemDef?.equipment) {
      const slot = this.itemEquipped(item);
      const entry = session.bag.entries.find(candidate => candidate.item === item);
      if (!slot && entry && session.bag.equippableSlots(entry.id, 'player', session.hero?.classId, session.hero?.level).length > 0) {
        result.push({
          kind: 'equip-item',
          key: `equip:${quest.id}:${item}`,
          priority: priorityBase + 20,
          reason: `equipped-item-shortcut：穿戴 ${item} 完成任务 ${quest.id} 目标`,
          item,
          questId: quest.id,
        });
      }
    }
    for (const event of this.sources.eventsGivingItem.get(item) ?? []) {
      const key = `event:${event.id}`;
      if (this.failureCount(key) > 0) continue;
      if (!this.eventEligibility(event).ok) continue;
      result.push({
        kind: 'advance-event',
        key,
        priority: priorityBase + 15,
        reason: `触发给予物品 ${item} 的事件 ${event.id}`,
        eventId: event.id,
        questId: quest.id,
      });
    }
    const current = session.storyWorld.currentLocation?.map;
    const reachable = this.reachableMaps();
    const seenMaps = new Set<string>();
    for (const source of this.sources.mapsByItemSpawn.get(item) ?? []) {
      const mapReachable = source.mapId === current || reachable.has(source.mapId);
      if (!mapReachable) continue;
      const questMatches =
        source.spawn.quest === quest.id || session.status(source.spawn.quest) === 'active';
      if (!questMatches) continue;
      if (seenMaps.has(source.mapId)) continue;
      seenMaps.add(source.mapId);
      const key = `pickup:${item}:${source.mapId}`;
      if (this.failureCount(key) > 0) continue;
      result.push({
        kind: 'pickup-item',
        key,
        priority: priorityBase + 10,
        reason: `前往 ${source.mapId} 拾取任务物品 ${item}`,
        item,
        quantity: remaining,
        mapId: source.mapId,
        maxRounds: 8,
        questId: quest.id,
      });
    }
    const droppers = [...(this.sources.droppersByQuestItem.get(item) ?? [])];
    const threshold = (enemyId: string): number =>
      Math.max(
        0,
        ...(this.content.drops.questItems[enemyId] ?? [])
          .filter(rule => rule.item === item)
          .map(rule => rule.threshold),
      );
    droppers.sort((left, right) => threshold(right) - threshold(left) || left.localeCompare(right));
    for (const enemyId of droppers) {
      if (!this.hasFightTarget(enemyId)) continue;
      const key = `acquire:${item}:drop:${enemyId}`;
      if (this.failureCount(key) >= 20) continue;
      result.push({
        kind: 'fight-enemy',
        key,
        priority: priorityBase + 5,
        reason: `击杀 ${enemyId} 获取任务物品 ${item}`,
        enemyId,
        questId: quest.id,
      });
    }
    for (const rule of this.content.campaign.itemDropRules ?? []) {
      if (rule.item !== item) continue;
      if (!session.evaluateCondition(rule.condition)) continue;
      const enemyId = this.anyReachableEnemy();
      if (!enemyId) continue;
      const key = `acquire:${item}:rule:${rule.id}`;
      if (this.failureCount(key) >= 20) continue;
      result.push({
        kind: 'fight-enemy',
        key,
        priority: priorityBase + 4,
        reason: `按掉落规则 ${rule.id} 刷取物品 ${item}`,
        enemyId,
        questId: quest.id,
      });
    }
    return result;
  }

  private anyReachableEnemy(): string | undefined {
    const session = this.harness.session;
    for (const encounter of session.storyWorld.activeEncounters) {
      if (encounter.spawns.length > 0) return encounter.spawns[0]!.enemyId;
    }
    const current = session.storyWorld.currentLocation?.map;
    const reachable = this.reachableMaps();
    for (const mapId of [current ?? '', ...reachable]) {
      const map = this.content.maps.get(mapId);
      if (!map) continue;
      for (const spawn of map.enemySpawns ?? []) {
        if (session.isEnemyAvailable(mapId, spawn.enemyId)) return spawn.enemyId;
      }
    }
    return undefined;
  }

  private mainFrontierTokens(): {
    flags: Set<string>;
    choices: Set<string>;
    quests: Set<string>;
    events: Set<string>;
    items: Set<string>;
  } {
    const session = this.harness.session;
    const flags = new Set<string>();
    const choices = new Set<string>();
    const quests = new Set<string>();
    const events = new Set<string>();
    const items = new Set<string>();
    const addCondition = (condition: StoryCondition | undefined): void => {
      const tokens = conditionTokens(condition);
      for (const value of tokens.flags) flags.add(value);
      for (const value of tokens.choices) choices.add(value);
      for (const value of tokens.quests) quests.add(value);
      for (const value of tokens.events) events.add(value);
      for (const value of tokens.items) items.add(value);
    };
    const main = this.mainQuestOrder();
    const unfinished = main.filter(quest => !this.questCompleted(quest.id)).slice(0, 4);
    for (const quest of unfinished) {
      quests.add(quest.id);
      addCondition(quest.availableWhen);
      for (const id of [...(quest.eventIds ?? []), ...(quest.storyEventIds ?? [])]) events.add(id);
      for (const goal of quest.goals) {
        if (goal.kind === 'item' || goal.kind === 'recruit') items.add(goal.target);
      }
      for (const item of quest.handoverItems ?? []) items.add(item.item);
      for (const event of this.questRelevantEvents(quest)) {
        events.add(event.id);
        addCondition(event.condition);
      }
    }
    for (const quest of main) {
      if (session.status(quest.id) !== 'active' && session.status(quest.id) !== 'ready') continue;
      addCondition(quest.availableWhen);
      for (const goal of quest.goals) {
        if (goal.kind === 'item' || goal.kind === 'recruit') items.add(goal.target);
      }
      for (const item of quest.handoverItems ?? []) items.add(item.item);
    }
    return { flags, choices, quests, events, items };
  }

  private ruleItemCandidates(priorityBase: number): PlannerDecision[] {
    const session = this.harness.session;
    const result: PlannerDecision[] = [];
    for (const rule of this.content.campaign.itemDropRules ?? []) {
      if (!session.evaluateCondition(rule.condition)) continue;
      if (session.itemCount(rule.item) >= rule.quantity) continue;
      const droppers = [...(this.sources.droppersByQuestItem.get(rule.item) ?? [])];
      droppers.sort((left, right) => {
        const chance = (enemyId: string): number => Math.max(0, ...(this.content.drops.questItems[enemyId] ?? [])
          .filter(entry => entry.item === rule.item)
          .map(entry => entry.threshold));
        return chance(right) - chance(left) || left.localeCompare(right);
      });
      const enemyId = droppers.find(candidate => this.hasFightTarget(candidate));
      if (!enemyId) continue;
      const key = `acquire:${rule.item}:rule-item:${enemyId}`;
      if (this.failureCount(key) >= 20) continue;
      result.push({
        kind: 'fight-enemy',
        key,
        priority: priorityBase + 5,
        reason: `按条件掉落规则 ${rule.id} 击杀 ${enemyId} 获取 ${rule.item}`,
        enemyId,
      });
    }
    return result;
  }

  private eventChoiceCanReachPreferred(event: StoryEvent): boolean {
    const script = this.content.campaign.scripts[event.script];
    if (!script) return false;
    const preferred = this.preferredChoiceMaps();
    if (preferred.size === 0) return false;
    const completed = new Set(this.harness.session.runtimeState.completedEvents);
    const nodeMaps = (nodes: readonly StoryNode[]): string[] => {
      const maps: string[] = [];
      for (const node of nodes) {
        for (const action of node.presentation) {
          if (action.type === 'stage' && this.content.maps.has(action.map)) maps.push(action.map);
        }
        for (const command of node.commands) {
          if (command.type === 'travel' && this.content.maps.has(command.destination.map)) {
            maps.push(command.destination.map);
          }
          if (command.type === 'world' && command.command.kind === 'travel'
            && this.content.maps.has(command.command.destination.map)) {
            maps.push(command.command.destination.map);
          }
        }
      }
      return maps;
    };
    for (const node of script.nodes) {
      if (node.exit.type !== 'choice') continue;
      for (const option of Object.keys(node.exit.cases)) {
        for (const choiceEvent of this.indexes.choiceEvents.get(`${node.exit.choice}=${option}`) ?? []) {
          if (!choiceEventStillOpensDestination(choiceEvent.id, completed)) continue;
          for (const mapId of nodeMaps(this.scriptNodes(choiceEvent.script))) {
            if (preferred.has(mapId)) return true;
            const reachable = this.mapsReachableWithoutLockedExits(mapId);
            for (const target of preferred) if (reachable.has(target)) return true;
          }
        }
      }
    }
    return false;
  }

  private fallbackEventCandidates(priorityBase: number): PlannerDecision[] {
    const session = this.harness.session;
    const tokens = this.mainFrontierTokens();
    const mainIds = new Set(this.mainQuestOrder().map(quest => quest.id));
    const scored: { decision: PlannerDecision; score: number; order: number }[] = [];
    const currentMap = session.storyWorld.currentLocation?.map;
    const mainEventMentions = new Set<string>();
    for (const quest of this.mainQuestOrder()) {
      if (session.status(quest.id) === 'completed') continue;
      for (const id of quest.eventIds ?? []) mainEventMentions.add(id);
      for (const id of quest.storyEventIds ?? []) mainEventMentions.add(id);
    }
    for (const event of this.content.campaign.events) {
      const completed = session.runtimeState.completedEvents.includes(event.id);
      const usefulChoiceDestination = this.eventChoiceCanReachPreferred(event);
      if (completed) {
        if (!event.repeat) continue;
        const autoRepeatSource = event.source === 'choice' || event.source === 'quest' || event.source === 'event';
        if (autoRepeatSource) continue;
        if (!usefulChoiceDestination) continue;
      }
      if (event.condition && !session.evaluateCondition(event.condition)) continue;
      const key = `event:${event.id}`;
      if (this.failureCount(key) > 0) continue;
      const meta = this.eventMeta.get(event.id);
      let score = 0;
      if (this.frontierDependencyEventIds.has(event.id)) score += 520;
      if (tokens.events.has(event.id)) score += 500;
      if (meta) {
        for (const questId of meta.effectsQuests) {
          if (mainIds.has(questId)) score += tokens.quests.has(questId) ? 460 : 240;
        }
        for (const flag of meta.effectsFlags) if (tokens.flags.has(flag)) score += 420;
        for (const choice of meta.effectsChoices) if (tokens.choices.has(choice)) score += 320;
        for (const item of meta.givesItems) if (tokens.items.has(item)) score += 400;
        if (meta.resetSideQuests) score += 0;
      }
      if (mainEventMentions.has(event.id)) score += 260;
      if (usefulChoiceDestination) score += 300;
      if (event.map && event.map === currentMap) score += 20;
      const battleDecision = event.source === 'battle'
        ? this.battleEventDecision(event, priorityBase + 260, undefined, '主线战斗事件')
        : undefined;
      if (battleDecision) {
        scored.push({ decision: battleDecision, score: Math.max(score, 260), order: this.eventOrder.get(event.id) ?? 0 });
        continue;
      }
      const worldSource = ['region', 'near', 'interaction', 'map-entry'].includes(event.source);
      if (score <= 0 && !worldSource) continue;
      if (!this.eventEligibility(event).ok) continue;
      if (score <= 0) score = event.map === currentMap ? 8 : 5;
      scored.push({
        decision: {
          kind: 'advance-event',
          key,
          priority: priorityBase + Math.min(score, 450),
          reason: score >= 260 ? `主线依赖事件 ${event.id}（评分 ${score}）` : `可达世界机制事件 ${event.id}`,
          eventId: event.id,
        },
        score,
        order: this.eventOrder.get(event.id) ?? 0,
      });
    }
    scored.sort((left, right) => right.score - left.score || left.order - right.order);
    return scored.slice(0, 8).map(entry => entry.decision);
  }

  private currentSemanticStateSignature(): string {
    const session = this.harness.session;
    const location = session.storyWorld.currentLocation;
    const completed = session.runtimeState.completedEvents;
    const key = [
      location?.map ?? '',
      completed.length,
      completed.at(-1) ?? '',
      session.storyWorld.revision,
      session.questBook.version,
      session.bag.revision,
      session.storyWorld.activeEncounters.length,
    ].join('|');
    if (this.stateSignatureCache?.key === key) return this.stateSignatureCache.value;
    const value = this.semanticStateSignature();
    this.stateSignatureCache = { key, value };
    return value;
  }

  private failureCount(key: string): number {
    if (!this.failures.has(key)) return 0;
    return this.failures.count(key, this.currentSemanticStateSignature());
  }

  private recordFailure(key: string, amount: number): void {
    this.failures.record(key, amount, this.currentSemanticStateSignature());
  }

  private clearFailure(key: string): void {
    this.failures.clear(key);
  }

  private semanticStateSignature(): string {
    const session = this.harness.session;
    const world = this.worldSnapshot();
    return JSON.stringify([
      session.storyWorld.currentLocation?.map ?? '',
      session.runtimeState.completedEvents,
      [...world.flags].sort(),
      [...world.choices].sort(),
      world.encounters.map(encounter => [encounter.id, encounter.status]),
      session.questBook.version,
      session.bag.revision,
    ]);
  }

  private frontierDependencyQuests(): Set<string> {
    const session = this.harness.session;
    const cacheKey = `${session.questBook.stateVersion}|${session.questBook.version}`;
    if (this.frontierDependencyCache?.key === cacheKey) {
      const cached = this.frontierDependencyCache;
      this.frontierDependencyEventIds = cached.eventIds;
      this.frontierDependencyMaps = cached.maps;
      return cached.quests;
    }
    const quests = new Set<string>();
    const queue: string[] = [];
    const eventsSeen = new Set<string>();
    const flagsSeen = new Set<string>();
    const choicesSeen = new Set<string>();
    this.frontierDependencyEventIds = eventsSeen;
    this.frontierDependencyMaps = new Set<string>();
    const addMain = (questId: string): void => {
      if (quests.has(questId)) return;
      if (this.groupKindByQuest.get(questId) !== 'main') return;
      if (this.route === 'main' && questId.startsWith('quest-seq-')) return;
      quests.add(questId);
      queue.push(questId);
    };
    const addEvent = (eventId: string): void => {
      if (eventsSeen.has(eventId)) return;
      eventsSeen.add(eventId);
      const event = this.eventById.get(eventId);
      if (!event) return;
      for (const mapId of this.targetMapsForEvent(event)) this.frontierDependencyMaps.add(mapId);
      processCondition(event.condition);
    };
    const addEncounter = (encounterId: string): void => {
      for (const event of this.encounterProducerEvents.get(encounterId) ?? []) addEvent(event.id);
      for (const event of this.eventsByBattleKey.get(encounterId) ?? []) addEvent(event.id);
    };
    const addChoice = (choice: string): void => {
      if (choicesSeen.has(choice)) return;
      choicesSeen.add(choice);
      for (const event of this.choiceProducerEvents.get(choice) ?? []) addEvent(event.id);
    };
    const addFlag = (flag: string): void => {
      if (flagsSeen.has(flag)) return;
      flagsSeen.add(flag);
      for (const event of this.flagProducerEvents.get(flag) ?? []) addEvent(event.id);
    };
    const processCondition = (condition: StoryCondition | undefined): void => {
      const tokens = conditionTokens(condition);
      for (const id of tokens.quests) addMain(id);
      for (const id of tokens.events) addEvent(id);
      for (const flag of tokens.flags) addFlag(flag);
      for (const choice of tokens.choices) addChoice(choice);
      for (const encounter of tokens.encounters) addEncounter(encounter);
    };
    const next = this.nextMainQuest();
    if (next) addMain(next.id);
    for (const quest of this.mainQuestOrder()) {
      if (this.questCompleted(quest.id)) continue;
      if (session.status(quest.id) === 'active' || session.status(quest.id) === 'ready') addMain(quest.id);
    }
    for (let index = 0; index < queue.length && index < 80; index++) {
      const questId = queue[index]!;
      const quest = this.content.campaign.quests.find(entry => entry.id === questId);
      if (!quest) continue;
      processCondition(quest.availableWhen);
      for (const eventId of quest.eventIds ?? []) addEvent(eventId);
      for (const eventId of quest.storyEventIds ?? []) addEvent(eventId);
      for (const event of this.indexes.eventsAcceptingQuest.get(questId) ?? []) addEvent(event.id);
      for (const event of this.indexes.eventsReadyingQuest.get(questId) ?? []) addEvent(event.id);
      for (const event of this.indexes.eventsCompletingQuest.get(questId) ?? []) addEvent(event.id);
      for (const event of this.acceptingEventsByQuest.get(questId) ?? []) addEvent(event.id);
    }
    this.frontierDependencyCache = {
      key: cacheKey,
      quests,
      eventIds: this.frontierDependencyEventIds,
      maps: this.frontierDependencyMaps,
    };
    return quests;
  }

  private noteCompletedMain(): void {
    for (const quest of this.mainQuestOrder()) {
      if (!this.questCompleted(quest.id)) continue;
      if (this.completedMainSeen.has(quest.id)) continue;
      this.completedMainSeen.add(quest.id);
      this.completedMainHistory.push(quest.id);
    }
  }

  private sideQuestIds(): string[] {
    return this.content.campaign.questGroups
      .filter(group => group.kind === 'side')
      .flatMap(group => group.questIds);
  }

  private sideQuestBlockers(): { questId: string; status: string; reason: string }[] {
    const session = this.harness.session;
    const world = this.worldSnapshot();
    const flags = new Set(world.flags);
    const choices = new Map(world.choices);
    const completedEvents = new Set(session.runtimeState.completedEvents);
    const quests = new Map(this.content.campaign.quests.map(quest => [quest.id, quest]));
    const blocked: { questId: string; status: string; reason: string }[] = [];
    for (const questId of this.sideQuestIds()) {
      if (this.questPlanningComplete(questId)) continue;
      const quest = quests.get(questId);
      const status = session.status(questId);
      const details: string[] = [];
      if (quest) {
        const tokens = conditionTokens(quest.availableWhen);
        for (const flag of tokens.flags) {
          if (!flags.has(flag)) details.push(`flag ${flag}=未设置`);
        }
        for (const choice of tokens.choices) {
          const value = choices.get(choice);
          if (value === undefined) details.push(`choice ${choice}=未选择`);
          else details.push(`choice ${choice}=${value}`);
        }
        for (const id of tokens.quests) {
          const state = session.status(id);
          if (state !== 'completed') details.push(`quest ${id}=${state}`);
        }
        for (const id of tokens.events) {
          if (!completedEvents.has(id)) details.push(`event ${id}=未完`);
        }
        for (const item of tokens.items) details.push(`item ${item}=${session.itemCount(item)}`);
      }
      if (status === 'active' || status === 'ready') {
        if (!quest) continue;
        const progress = session.quests.get(questId)?.goals ?? {};
        for (const goal of quest.goals) {
          const count = progress[goal.id] ?? 0;
          if (count < goal.quantity) details.push(`目标 ${goal.id}:${count}/${goal.quantity}`);
        }
        for (const item of quest.handoverItems ?? []) {
          if (session.itemCount(item.item) < item.quantity) details.push(`交付 ${item.item}:${session.itemCount(item.item)}/${item.quantity}`);
        }
      }
      if (details.length === 0 && quest && (status === 'available' || status === 'locked')) {
        const giverId = quest.giverCharacterId ?? quest.giver;
        if (giverId) {
          const found = this.findVisibleEntity({
            ...(quest.giverCharacterId ? { characterId: quest.giverCharacterId } : {}),
            ...(quest.giver ? { actor: quest.giver } : {}),
            preferredMaps: this.targetMapsForQuest(quest),
          });
          if (!found) details.push(`接取 NPC ${giverId} 不在当前可达地图`);
          else if (!this.entityInteractionAvailable(found.mapId, found.entity)) {
            details.push(`接取 NPC ${giverId} 位于 ${found.mapId}，但当前无正式交互资格或交互格不可达`);
          } else details.push(`接取 NPC ${giverId} 位于 ${found.mapId}，但未生成可接取动作${quest.offerScript ? `（offerScript ${quest.offerScript}）` : ''}`);
        } else if (quest.offerScript) {
          details.push(`offerScript ${quest.offerScript} 未触发`);
        } else if ((quest.eventIds ?? []).length > 0) {
          for (const eventId of quest.eventIds ?? []) {
            const event = this.eventById.get(eventId);
            if (!event) continue;
            const eligibility = this.eventEligibility(event);
            details.push(`事件 ${eventId}:${eligibility.ok ? '可触发但未选中' : eligibility.reason}`);
          }
        }
      }
      const reason = details.length > 0
        ? `状态=${status}；未满足：${details.join('；')}`
        : `状态=${status}；当前存档未找到可到达的接取/完成入口`;
      blocked.push({ questId, status, reason });
    }
    return blocked;
  }

  private classRewardEquipDecision(): PlannerDecision | undefined {
    if (!this.autoEquipClassReward || !this.classId) return undefined;
    const session = this.harness.session;
    const rewardItems = new Set<string>();
    for (const quest of this.content.campaign.quests) {
      for (const reward of quest.rewards?.items ?? []) {
        if (reward.classIds?.includes(this.classId)) rewardItems.add(reward.item);
      }
    }
    for (const item of rewardItems) {
      if (session.itemCount(item) <= 0 || this.itemEquipped(item)) continue;
      if (!this.content.items.items[item]?.equipment) continue;
      const entry = session.bag.entries.find(candidate => candidate.item === item);
      if (!entry) continue;
      const classId = session.hero?.classId ?? session.character?.classId ?? this.classId;
      const level = session.hero?.level ?? session.player?.level ?? 1;
      if (session.bag.equippableSlots(entry.id, 'player', classId, level).length === 0) continue;
      return {
        kind: 'equip-item',
        key: `class-reward:${item}`,
        priority: 7000,
        reason: `穿戴职业奖励装备 ${item}`,
        item,
      };
    }
    return undefined;
  }

  private eventIsPurePresentation(event: StoryEvent): boolean {
    return isPurePresentationScript(event, this.scriptNodes(event.script), this.eventHasChoice(event));
  }

  private eventPlacementWindowClosingSoon(event: StoryEvent): boolean {
    if (event.source !== 'near' || !event.near) return false;
    const completed = new Set(this.harness.session.runtimeState.completedEvents);
    for (const placement of [
      ...(this.content.campaign.placements ?? []),
      ...(this.content.campaign.entityRules ?? []),
    ]) {
      if (placement.actor !== event.near || !('condition' in placement)) continue;
      if (event.nearCharacterId && placement.characterId !== undefined
        && placement.characterId !== event.nearCharacterId) continue;
      if (placementConditionClosesWhenEventCompletes(placement.condition, completed, event.id)) return true;
    }
    return false;
  }

  private eventHasChoice(event: StoryEvent): boolean {
    const cached = this.eventChoiceCache.get(event.id);
    if (cached !== undefined) return cached;
    const has = this.scriptNodes(event.script).some(node =>
      node.exit.type === 'choice' || node.presentation.some(action => action.type === 'choice'),
    );
    this.eventChoiceCache.set(event.id, has);
    return has;
  }

  private clearableFlagsCache?: Map<string, Set<string>>;

  private eventClearableFlags(): Map<string, Set<string>> {
    if (this.clearableFlagsCache) return this.clearableFlagsCache;
    const result = new Map<string, Set<string>>();
    for (const event of this.content.campaign.events) {
      const meta = this.eventMeta.get(event.id);
      if (!meta) continue;
      for (const flag of meta.clearsFlags) {
        const set = result.get(flag) ?? new Set<string>();
        set.add(event.id);
        result.set(flag, set);
      }
    }
    this.clearableFlagsCache = result;
    return result;
  }

  private conditionContradictsRoute(condition: StoryCondition | undefined): boolean {
    let contradiction = false;
    walkStoryCondition(condition, (node, negated) => {
      if (negated || node.type !== 'choice') return;
      const fixed = this.profile.choices[node.choice] ?? this.profile.hooks[node.choice];
      if (fixed !== undefined && fixed !== node.value) contradiction = true;
    });
    return contradiction;
  }

  /** 从所有未完成事件反向推导需要重放/接取的事件与任务，以及需要优先选择的选项值。 */
  coverNeededPlan(): CoverNeededPlan {
    const session = this.harness.session;
    const key = [
      this.route,
      session.runtimeState.completedEvents.length,
      session.questBook.version,
      session.storyWorld.revision,
      session.runtimeState.sequence,
    ].join('|');
    if (this.coverNeededPlanCache?.key === key) return this.coverNeededPlanCache.plan;
    const completed = new Set(session.runtimeState.completedEvents);
    const world = this.worldSnapshot();
    const worldFlags = new Set(world.flags);
    const questStatus = (id: string): string => session.status(id);
    const plan: CoverNeededPlan = {
      neededEvents: new Set(),
      goalEvents: new Set(),
      neededQuests: new Set(),
      choiceWants: new Map(),
    };
    const processed = new Set<string>();
    const queue: StoryEvent[] = [];
    const maxQueuedEvents = 2000;
    const addChoiceWant = (choice: string, value: string): void => {
      const set = plan.choiceWants.get(choice) ?? new Set<string>();
      set.add(value);
      plan.choiceWants.set(choice, set);
    };
    const enqueueHost = (event: StoryEvent): void => {
      if (event.source === 'start') return;
      if (completed.has(event.id) && !event.repeat) return;
      plan.neededEvents.add(event.id);
      if (processed.has(event.id)) return;
      if (queue.length >= maxQueuedEvents) return;
      processed.add(event.id);
      queue.push(event);
    };
    const isAutoSource = (event: StoryEvent): boolean =>
      event.source === 'choice' || event.source === 'quest' || event.source === 'event' || event.source === 'battle';
    const enqueueProducer = (event: StoryEvent): void => {
      if (event.source === 'start') return;
      const done = completed.has(event.id);
      if (done && !event.repeat) return;
      if (!done || !isAutoSource(event)) plan.neededEvents.add(event.id);
      if (processed.has(event.id)) return;
      if (queue.length >= maxQueuedEvents) return;
      processed.add(event.id);
      queue.push(event);
    };
    const processCondition = (condition: StoryCondition | undefined): void => {
      walkStoryCondition(condition, (node, negated) => {
        switch (node.type) {
          case 'quest': {
            if (negated) break;
            const status = questStatus(node.quest);
            const satisfied = node.status === 'accepted'
              ? status === 'active' || status === 'ready' || status === 'completed'
              : node.status === 'settled'
                ? status === 'completed' || session.questBook.completedCycles(node.quest) > 0
                : status === node.status;
            if (satisfied) break;
            plan.neededQuests.add(node.quest);
            const acceptors = new Set<StoryEvent>([
              ...(this.indexes.eventsAcceptingQuest.get(node.quest) ?? []),
              ...(this.acceptingEventsByQuest.get(node.quest) ?? []),
            ]);
            for (const event of acceptors) enqueueProducer(event);
            if (node.status === 'ready' || node.status === 'completed') {
              for (const event of this.indexes.eventsReadyingQuest.get(node.quest) ?? []) enqueueProducer(event);
              for (const event of this.indexes.eventsCompletingQuest.get(node.quest) ?? []) enqueueProducer(event);
            }
            break;
          }
          case 'choice': {
            if (negated) break;
            addChoiceWant(node.choice, node.value);
            for (const host of this.choiceProducerEvents.get(node.choice) ?? []) enqueueHost(host);
            break;
          }
          case 'event': {
            if (negated || node.status !== 'completed') break;
            const producer = this.eventById.get(node.event);
            if (!producer || completed.has(producer.id)) break;
            enqueueProducer(producer);
            break;
          }
          case 'flag': {
            const wanted = (node.value ?? true) !== negated;
            if (!wanted || worldFlags.has(node.flag)) break;
            for (const producer of this.flagProducerEvents.get(node.flag) ?? []) {
              const value = this.eventMeta.get(producer.id)?.flagValues.get(node.flag);
              if (value === false) continue;
              enqueueProducer(producer);
            }
            break;
          }
          case 'encounter': {
            if (negated || node.status !== 'won') break;
            const alreadyWon = [...session.storyWorld.encounterStatuses().values()]
              .some(entry => entry.definitionId === node.encounter && entry.status === 'won');
            if (alreadyWon) break;
            for (const producer of this.encounterProducerEvents.get(node.encounter) ?? []) enqueueProducer(producer);
            break;
          }
          default:
            break;
        }
      });
    };
    const roots: StoryEvent[] = [];
    for (const event of this.content.campaign.events) {
      if (event.source === 'start' || completed.has(event.id)) continue;
      if (event.id.startsWith('event-seq-70-end-')) {
        if (this.route === 'main' || event.id !== this.profile.endingEvent) continue;
      }
      if (this.conditionContradictsRoute(event.condition)) continue;
      roots.push(event);
    }
    for (const root of roots) {
      if (!root.condition || session.evaluateCondition(root.condition)) plan.goalEvents.add(root.id);
      if (processed.has(root.id)) continue;
      processed.add(root.id);
      processCondition(root.condition);
    }
    for (let index = 0; index < queue.length; index++) {
      const event = queue[index]!;
      processCondition(event.condition);
    }
    this.coverNeededPlanCache = { key, plan };
    return plan;
  }

  private conditionFlagMayBeCleared(condition: StoryCondition | undefined): boolean {
    const refs = conditionTokens(condition);
    if (refs.flags.length === 0) return false;
    const clearers = this.eventClearableFlags();
    return refs.flags.some(flag => (clearers.get(flag)?.size ?? 0) > 0);
  }

  private conditionHasTransientQuest(condition: StoryCondition | undefined): boolean {
    const session = this.harness.session;
    return conditionTokens(condition).quests.some(quest => {
      const status = session.status(quest);
      return status === 'active' || status === 'ready';
    });
  }

  private eventUnlocksUncompletedChoice(event: StoryEvent): boolean {
    const completed = new Set(this.harness.session.runtimeState.completedEvents);
    for (const node of this.scriptNodes(event.script)) {
      const choiceKeys: { key: string; values: string[] }[] = [];
      if (node.exit.type === 'choice') {
        choiceKeys.push({ key: node.exit.choice, values: Object.keys(node.exit.cases) });
      }
      for (const choice of choiceKeys) {
        if (!choice.key) continue;
        for (const value of choice.values) {
          for (const child of this.indexes.choiceEvents.get(`${choice.key}=${value}`) ?? []) {
            if (!completed.has(child.id)) return true;
          }
        }
      }
    }
    return false;
  }

  private mainStoryEventIds?: Set<string>;

  private isMainSequentialEvent(event: StoryEvent): boolean {
    if (!this.mainStoryEventIds) {
      this.mainStoryEventIds = new Set<string>();
      for (const quest of this.content.campaign.quests) {
        if (this.groupKindByQuest.get(quest.id) !== 'main') continue;
        for (const id of quest.storyEventIds ?? []) this.mainStoryEventIds.add(id);
      }
    }
    return this.mainStoryEventIds.has(event.id) && !event.repeat && !this.eventHasChoice(event);
  }

  private eventHasQuestCommands(event: StoryEvent): boolean {
    for (const node of this.scriptNodes(event.script)) {
      for (const command of node.commands) {
        if (command.type === 'quest') return true;
      }
    }
    return false;
  }

  private eventAcceptsSettledQuest(event: StoryEvent): boolean {
    const session = this.harness.session;
    for (const node of this.scriptNodes(event.script)) {
      for (const command of node.commands) {
        if (command.type !== 'quest' || !('quest' in command.command) || command.command.type !== 'accept') continue;
        const questId = command.command.quest;
        if (session.status(questId) === 'completed' || session.questBook.completedCycles(questId) > 0) return true;
      }
    }
    return false;
  }

  private eventIsFlagWindow(event: StoryEvent): boolean {
    if (!event.condition) return false;
    const refs = conditionTokens(event.condition);
    if (refs.flags.length === 0) return false;
    const flags = new Set(this.worldSnapshot().flags);
    const clearers = this.eventClearableFlags();
    return refs.flags.some(flag => flags.has(flag) && (clearers.get(flag)?.size ?? 0) > 0);
  }

  private coverEventCandidates(priorityBase: number): PlannerDecision[] {
    if (!this.coverAllEvents || this.coverEventsExecuted >= this.coverEventLimit) return [];
    const session = this.harness.session;
    const completed = new Set(session.runtimeState.completedEvents);
    const plan = this.coverNeededPlan();
    const result: PlannerDecision[] = [];
    for (const event of this.content.campaign.events) {
      if (event.source === 'start' || event.source === 'battle') continue;
      if (this.eventHasQuestCommands(event)) continue;
      if (this.isMainSequentialEvent(event)) continue;
      if (!coverEventCanBeRevisited(event, this.coverAdvancedEvents)) continue;
      const isCompleted = completed.has(event.id);
      if (isCompleted && !event.repeat) continue;
      const needed = plan.neededEvents.has(event.id);
      const isAutoSource = event.source === 'choice' || event.source === 'quest' || event.source === 'event';
      if (isCompleted && (!needed || isAutoSource) && !this.eventUnlocksUncompletedChoice(event)) continue;
      if (isCompleted && isAutoSource) continue;
      if (!needed && this.eventAcceptsSettledQuest(event)) continue;
      const key = `event:${event.id}`;
      if (this.failureCount(key) > 0) continue;
      if (!this.eventEligibility(event).ok) continue;
      let score = 0;
      if (needed) score += 1500;
      if (this.eventHasChoice(event)) score += 500;
      if (this.conditionFlagMayBeCleared(event.condition)) score += 400;
      if (this.conditionHasTransientQuest(event.condition)) score += 300;
      if (event.source === 'choice') score += 200;
      if (event.map && event.map === session.storyWorld.currentLocation?.map) score += 20;
      const purePresentation = this.eventIsPurePresentation(event);
      const closingWindow = this.eventPlacementWindowClosingSoon(event);
      if (purePresentation) score += 500;
      if (closingWindow) score += 800;
      const order = this.eventOrder.get(event.id) ?? 0;
      const highPriority = purePresentation || this.eventIsFlagWindow(event) || closingWindow;
      const base = highPriority ? (closingWindow ? 12000 : 9000) : priorityBase;
      const onCurrentMap = event.map !== undefined && event.map === session.storyWorld.currentLocation?.map;
      result.push({
        kind: 'advance-event',
        key,
        priority: base + (onCurrentMap ? 500 : 0) + Math.min(score, 2000) / 200 - order / 1_000_000,
        reason: `覆盖模式：${needed ? '解锁未执行事件链' : '触发可选事件'} ${event.id}`,
        eventId: event.id,
        cover: true,
      });
    }
    return result;
  }

  /** 覆盖模式下，玩家失败结果要真实走 expected 的 lost 分支（重试类事件只能由失败结果解锁）。 */
  private shouldLoseEncounterForCover(encounter: PlaythroughHarness['session']['storyWorld']['activeEncounters'][number]): boolean {
    if (!this.coverAllEvents) return false;
    const session = this.harness.session;
    const definitionId = encounter.definitionId ?? encounter.id;
    const loseKey = `lose:${definitionId}`;
    if (this.coverLostOnce.has(loseKey)) return false;
    const completed = new Set(session.runtimeState.completedEvents);
    const waitingRun = session.runtimeState.runs.find(run =>
      run.status === 'waiting'
      && (run.waiting?.encounter === encounter.id || encounter.id.startsWith(`${run.id}:`)),
    );
    const waitingEventId = waitingRun?.eventId;
    for (const event of this.content.campaign.events) {
      if (event.source === 'start' || completed.has(event.id)) continue;
      let losesNeeded = false;
      walkStoryCondition(event.condition, (node, negated) => {
        if (losesNeeded) return;
        if (node.type === 'encounter' && !negated && node.status === 'lost' && node.encounter === definitionId) {
          losesNeeded = true;
        }
      });
      if (!losesNeeded && waitingEventId && event.source === 'near') {
        const tokens = conditionTokens(event.condition);
        if (tokens.events.includes(waitingEventId)) losesNeeded = true;
      }
      if (!losesNeeded) continue;
      return true;
    }
    return false;
  }

  private describeConditionFailure(condition: StoryCondition | undefined): string {
    const session = this.harness.session;
    if (!condition) return '无条件';
    const world = this.worldSnapshot();
    const flags = new Set(world.flags);
    const choices = new Map(world.choices);
    const completed = new Set(session.runtimeState.completedEvents);
    const refs = conditionTokens(condition);
    const parts: string[] = [];
    for (const quest of refs.quests) parts.push(`quest ${quest}=${session.status(quest)}`);
    for (const event of refs.events) parts.push(`event ${event}=${completed.has(event) ? 'completed' : '未完成'}`);
    for (const flag of refs.flags) parts.push(`flag ${flag}=${flags.has(flag) ? 'true' : 'false'}`);
    for (const choice of refs.choices) parts.push(`choice ${choice}=${choices.get(choice) ?? '未选择'}`);
    for (const encounter of refs.encounters) {
      const statuses = [...session.storyWorld.encounterStatuses().values()]
        .filter(entry => entry.definitionId === encounter)
        .map(entry => entry.status);
      parts.push(`encounter ${encounter}=${statuses.join('/') || '未触发'}`);
    }
    return parts.length > 0 ? parts.join('，').slice(0, 320) : JSON.stringify(condition).slice(0, 320);
  }

  private buildEventMissingReasons(stopReason: string): Record<string, string> {
    const executed = new Set(this.ledger.executedSetsSnapshot().events);
    const session = this.harness.session;
    const reasons: Record<string, string> = {};
    const limitReached = this.coverAllEvents && this.coverEventsExecuted >= this.coverEventLimit;
    const limitSuffix = limitReached ? `；覆盖模式事件上限 ${this.coverEventLimit} 已达到` : '';
    for (const id of this.ledger.expected.events) {
      if (executed.has(id)) continue;
      const event = this.eventById.get(id);
      if (!event) { reasons[id] = `事件定义缺失${limitSuffix}`; continue; }
      if (event.condition && !session.evaluateCondition(event.condition)) {
        reasons[id] = `条件未满足（${this.describeConditionFailure(event.condition)}）${limitSuffix}`;
        continue;
      }
      if (event.source === 'battle') {
        reasons[id] = `战斗事件未在流程中触发（${event.key ?? event.id}）${limitSuffix}`;
        continue;
      }
      if (this.failureCount(`event:${id}`) > 0) {
        reasons[id] = `尝试触发后失败 ${this.failureCount(`event:${id}`)} 次${limitSuffix}`;
        continue;
      }
      const eligibility = this.eventEligibility(event);
      if (!eligibility.ok) { reasons[id] = `${eligibility.reason}${limitSuffix}`; continue; }
      reasons[id] = `条件满足但停止前未被选中（${stopReason}）${limitSuffix}`;
    }
    return reasons;
  }

  private shouldStopAtTarget(): boolean {
    if (!this.targetReached()) return false;
    if (this.completeSideQuests) return false;
    if (this.coverAllEvents && this.untilQuest === this.profile.untilQuest) return false;
    return true;
  }

  private selectNextDecision(): PlannerDecision | undefined {
    this.noteCompletedMain();
    const session = this.harness.session;
    const { campaign } = this.content;
    const nextMain = this.nextMainQuest();
    this.harness.runtime.setTargetQuest(nextMain?.id ?? this.untilQuest);
    const candidates: PlannerDecision[] = [];
    const mainOrder = this.mainQuestOrder();
    const mainRank = new Map(mainOrder.map((quest, index) => [quest.id, index]));
    const frontierRank = mainOrder.findIndex(quest => !this.questCompleted(quest.id));
    const questPriority = (rank: number, stateBonus: number): number =>
      5000 - Math.min(rank, 400) * 10 + stateBonus;

    for (const encounter of session.storyWorld.activeEncounters) {
      const target = encounter.definitionId ?? encounter.id;
      if (this.shouldLoseEncounterForCover(encounter)) {
        candidates.push({
          kind: 'lose-encounter',
          key: `lose-encounter:${encounter.id}`,
          priority: 120000,
          reason: `覆盖模式：输掉遭遇战 ${target} 以触发失败后的重试事件`,
          target,
        });
      }
      for (const spawn of encounter.spawns) {
        const thresholdKey = `threshold:${encounter.id}:${spawn.enemyId}`;
        if (this.failureCount(thresholdKey) > 0) continue;
        const thresholdEvents = (this.eventsByBattleKey.get(`health-below-30:${spawn.enemyId}`) ?? [])
          .filter(event => (event.repeat || !session.runtimeState.completedEvents.includes(event.id))
            && !session.runtimeState.runs.some(run =>
              run.eventId === event.id && (run.status === 'running' || run.status === 'waiting'))
            && (!event.map || event.map === encounter.map)
            && (!event.condition || session.evaluateCondition(event.condition)));
        if (thresholdEvents.length === 0) continue;
        const source = {
          id: encounterSpawnId(encounter.id, spawn.id),
          map: encounter.map,
          x: spawn.x,
          y: spawn.y,
        };
        candidates.push({
          kind: 'weaken-enemy',
          key: thresholdKey,
          priority: 105000,
          reason: `遭遇战 ${target} 先将 ${spawn.enemyId} 打到 30% 血线触发 ${thresholdEvents[0]!.id}`,
          enemyId: spawn.enemyId,
          source,
        });
      }
      candidates.push({
        kind: 'win-encounter',
        key: `win-encounter:${encounter.id}`,
        priority: 100000,
        reason: `解决进行中的遭遇战 ${target}`,
        target,
      });
    }

    const classEquip = this.classRewardEquipDecision();
    if (classEquip) candidates.push(classEquip);

    const readyQuests = campaign.quests
      .filter(quest => session.status(quest.id) === 'ready' && this.isRelevantQuest(quest)
        && !this.questPlanningComplete(quest.id))
      .sort((left, right) => (mainRank.get(left.id) ?? 999) - (mainRank.get(right.id) ?? 999));
    const coverNeededQuests = this.coverAllEvents ? this.coverNeededPlan().neededQuests : undefined;
    const coverRedoBonus = (questId: string): number =>
      coverNeededQuests?.has(questId) && session.questBook.completedCycles(questId) > 0 ? 12_000 : 0;
    for (const quest of readyQuests) {
      const rank = mainRank.get(quest.id) ?? (this.groupKindByQuest.get(quest.id) === 'side' ? -100 : 999);
      const base = questPriority(rank, 30) + coverRedoBonus(quest.id);
      let missingHandover = false;
      for (const item of quest.handoverItems ?? []) {
        if (session.itemCount(item.item) < item.quantity) {
          missingHandover = true;
          candidates.push(...this.itemCandidates(quest, item.item, item.quantity, base - 10));
        }
        const equippedSlot = this.itemEquipped(item.item);
        if (equippedSlot) {
          candidates.push({
            kind: 'unequip-item',
            key: `unequip:${quest.id}:${item.item}`,
            priority: base + 5,
            reason: `交付前卸下已穿戴的交付物 ${item.item}`,
            slot: equippedSlot,
            questId: quest.id,
          });
        }
      }
      if (missingHandover) continue;
      if (quest.itemCompletion === 'equipped-item-shortcut') {
        for (const goal of quest.goals) {
          if (goal.kind !== 'item') continue;
          const itemDef = this.content.items.items[goal.target];
          if (!itemDef?.equipment) continue;
          const entry = session.bag.entries.find(candidate => candidate.item === goal.target);
          if (entry && !this.itemEquipped(goal.target) && session.bag.equippableSlots(entry.id, 'player', session.hero?.classId, session.hero?.level).length > 0) {
            candidates.push({
              kind: 'equip-item',
              key: `equip:${quest.id}:${goal.target}`,
              priority: base + 15,
              reason: `equipped-item-shortcut：交付前穿戴 ${goal.target}`,
              item: goal.target,
              questId: quest.id,
            });
          }
        }
      }
      if (quest.interactionEvent) {
        const event = this.eventById.get(quest.interactionEvent);
        if (event) {
          const key = `event:${event.id}`;
          const battleDecision = this.battleEventDecision(event, base + 18, quest.id, `交互交付事件 ${event.id}`);
          if (battleDecision) {
            candidates.push(battleDecision);
          } else if (this.failureCount(key) === 0 && this.eventEligibility(event).ok) {
            candidates.push({
              kind: 'advance-event',
              key,
              priority: base + 18,
              reason: `触发交互交付事件 ${event.id}`,
              eventId: event.id,
              questId: quest.id,
            });
          }
        }
      }
      candidates.push(...this.eventCandidatesForQuest(quest, base + 10));
      if (quest.delivery || quest.deliveryCharacterId || quest.giver || quest.giverCharacterId) {
        const found = this.findVisibleEntity({
          ...(quest.deliveryCharacterId ? { characterId: quest.deliveryCharacterId } : {}),
          ...(quest.delivery ? { actor: quest.delivery } : {}),
          preferredMaps: this.targetMapsForQuest(quest),
        }) ?? (quest.giver || quest.giverCharacterId
          ? this.findVisibleEntity({
              ...(quest.giverCharacterId ? { characterId: quest.giverCharacterId } : {}),
              ...(quest.giver ? { actor: quest.giver } : {}),
              preferredMaps: this.targetMapsForQuest(quest),
            })
          : undefined);
        if (found && this.entityInteractionAvailable(found.mapId, found.entity)) {
          candidates.push({
            kind: 'interact',
            key: `interact:${found.mapId}:${found.entity.id}:ready:${quest.id}`,
            priority: base,
            reason: `向 ${found.entity.actor} 交付任务 ${quest.id}`,
            selector: {
              actor: found.entity.actor,
              ...(found.entity.characterId !== undefined ? { characterId: found.entity.characterId } : {}),
              mapId: found.mapId,
            },
            questId: quest.id,
          });
        }
      }
    }

    const activeQuests = campaign.quests
      .filter(quest => session.status(quest.id) === 'active' && this.isRelevantQuest(quest)
        && !this.questPlanningComplete(quest.id))
      .sort((left, right) => (mainRank.get(left.id) ?? 999) - (mainRank.get(right.id) ?? 999));
    for (const quest of activeQuests) {
      const rank = mainRank.get(quest.id) ?? (this.groupKindByQuest.get(quest.id) === 'side' ? -100 : 999);
      const base = questPriority(rank, 20) + coverRedoBonus(quest.id);
      const progress = session.quests.get(quest.id)?.goals ?? {};
      for (const goal of quest.goals) {
        if ((progress[goal.id] ?? 0) >= goal.quantity) continue;
        if (goal.kind === 'item') {
          candidates.push(...this.itemCandidates(quest, goal.target, goal.quantity, base));
          continue;
        }
        if (goal.kind === 'defeat') {
          if (this.hasFightTarget(goal.target)) {
            candidates.push({
              kind: 'fight-enemy',
              key: `fight-goal:${quest.id}:${goal.id}:${goal.target}`,
              priority: base,
              reason: `击败任务 ${quest.id} 目标 ${goal.target}`,
              enemyId: goal.target,
              questId: quest.id,
            });
          } else {
            const spawnCandidates = this.enemySpawnEvents.get(goal.target) ?? [];
            for (const event of spawnCandidates) {
              const priority = base - 20;
              const battleDecision = this.battleEventDecision(event, priority, quest.id, `触发 ${goal.target} 战斗事件`);
              if (battleDecision) {
                candidates.push(battleDecision);
                continue;
              }
              const key = `event:${event.id}`;
              if (this.failureCount(key) > 0) continue;
              if (!this.eventEligibility(event).ok) continue;
              candidates.push({
                kind: 'advance-event',
                key,
                priority,
                reason: `触发刷出 ${goal.target} 的事件 ${event.id}`,
                eventId: event.id,
                questId: quest.id,
              });
            }
            if (spawnCandidates.length === 0 || spawnCandidates.every(event =>
              this.failureCount(`event:${event.id}`) > 0 || !this.eventEligibility(event).ok)) {
              candidates.push(...this.eventCandidatesForQuest(quest, base - 20));
            }
          }
          continue;
        }
        if (goal.kind === 'interact' || goal.kind === 'talk') {
          const change = quest.targetChanges?.find(entry => entry.goal === goal.id);
          const found = this.findVisibleEntity({
            ...(goal.characterId ? { characterId: goal.characterId } : {}),
            ...(goal.target ? { actor: goal.target } : {}),
            ...(change?.actor ? { actor: change.actor } : {}),
            preferredMaps: this.targetMapsForQuest(quest),
          });
          if (found && this.entityInteractionAvailable(found.mapId, found.entity)) {
            candidates.push({
              kind: 'interact',
              key: `interact:${found.mapId}:${found.entity.id}:goal:${quest.id}:${goal.id}`,
              priority: base,
              reason: `与 ${found.entity.actor} 交互推进任务 ${quest.id} 目标 ${goal.id}`,
              selector: {
                actor: found.entity.actor,
                ...(found.entity.characterId !== undefined ? { characterId: found.entity.characterId } : {}),
                mapId: found.mapId,
              },
              questId: quest.id,
            });
          } else if (change) {
            const source = this.findWeakenSource(change.enemyId);
            if (source) {
              candidates.push({
                kind: 'weaken-enemy',
                key: `weaken:${quest.id}:${goal.id}:${change.enemyId}`,
                priority: base,
                reason: `削弱 ${change.enemyId} 到 30% 以下触发 ${change.actor} 交互目标`,
                enemyId: change.enemyId,
                source,
                questId: quest.id,
              });
            } else {
              candidates.push(...this.eventCandidatesForQuest(quest, base - 20));
            }
          } else {
            candidates.push(...this.eventCandidatesForQuest(quest, base - 20));
          }
          continue;
        }
        if (goal.kind === 'recruit') {
          if (session.bag.entries.some(entry => entry.item === goal.target)) {
            candidates.push({
              kind: 'recruit-item',
              key: `recruit:${quest.id}:${goal.target}`,
              priority: base,
              reason: `使用 ${goal.target} 招募推进任务 ${quest.id}`,
              item: goal.target,
              questId: quest.id,
            });
          } else {
            candidates.push(...this.itemCandidates(quest, goal.target, goal.quantity, base));
          }
        }
      }
      candidates.push(...this.eventCandidatesForQuest(quest, base - 30));
    }

    const trailingCompleted = [...this.completedMainHistory]
      .filter(questId => (mainRank.get(questId) ?? Number.POSITIVE_INFINITY) < (frontierRank < 0 ? mainOrder.length : frontierRank))
      .slice(-10)
      .reverse();
    for (const [index, questId] of trailingCompleted.entries()) {
      const quest = campaign.quests.find(candidate => candidate.id === questId);
      if (!quest) continue;
      candidates.push(...this.eventCandidatesForQuest(quest, 720 - index * 5));
    }

    const availableRankLimit = frontierRank < 0 ? mainOrder.length - 1 : frontierRank + 10;
    const dependencyQuests = this.frontierDependencyQuests();
    const availableMain = campaign.quests
      .filter(quest => session.status(quest.id) === 'available' && this.isRelevantQuest(quest)
        && !this.questPlanningComplete(quest.id)
        && (this.groupKindByQuest.get(quest.id) === 'side'
          || (mainRank.get(quest.id) ?? Number.POSITIVE_INFINITY) <= availableRankLimit
          || dependencyQuests.has(quest.id)))
      .sort((left, right) => (mainRank.get(left.id) ?? 999) - (mainRank.get(right.id) ?? 999));
    for (const quest of availableMain) {
      const rank = mainRank.get(quest.id) ?? (this.groupKindByQuest.get(quest.id) === 'side' ? -100 : 999);
      const base = questPriority(rank, 10) - (dependencyQuests.has(quest.id) ? 0 : 5)
        + coverRedoBonus(quest.id);
      let accepted = false;
      if (quest.giver || quest.giverCharacterId) {
        const found = this.findVisibleEntity({
          ...(quest.giverCharacterId ? { characterId: quest.giverCharacterId } : {}),
          ...(quest.giver ? { actor: quest.giver } : {}),
          preferredMaps: this.targetMapsForQuest(quest),
        });
        if (found && this.entityInteractionAvailable(found.mapId, found.entity)) {
          accepted = true;
          candidates.push({
            kind: 'interact',
            key: `interact:${found.mapId}:${found.entity.id}:accept:${quest.id}`,
            priority: base,
            reason: `与 ${found.entity.actor} 交互接取任务 ${quest.id}`,
            selector: {
              actor: found.entity.actor,
              ...(found.entity.characterId !== undefined ? { characterId: found.entity.characterId } : {}),
              mapId: found.mapId,
            },
            questId: quest.id,
          });
        }
      }
      if (!accepted || quest.offerScript) {
        candidates.push(...this.eventCandidatesAcceptingQuest(quest, base - 10));
      }
    }

    const coverPriorityBase = frontierRank < 0 ? 450 : Math.max(130, questPriority(frontierRank, 0) - 50);
    candidates.push(...this.coverEventCandidates(coverPriorityBase));

    const primaryAvailable = candidates.filter(
      candidate => this.failureCount(candidate.key) < this.maxFailuresFor(candidate),
    );
    const bestPrimaryPriority = primaryAvailable.reduce((best, candidate) => Math.max(best, candidate.priority), 0);
    if (bestPrimaryPriority < 500) {
      candidates.push(...this.ruleItemCandidates(150));
      candidates.push(...this.fallbackEventCandidates(120));
    }

    const available = candidates
      .filter(candidate => this.failureCount(candidate.key) < this.maxFailuresFor(candidate))
      .sort((left, right) => right.priority - left.priority || left.key.localeCompare(right.key));
    return available[0];
  }

  private maxFailuresFor(decision: PlannerDecision): number {
    if (decision.kind === 'advance-event') return 1;
    if (decision.kind === 'pickup-item') return 2;
    if (decision.kind === 'interact') return 4;
    if (decision.kind === 'fight-enemy') return 3;
    if (decision.kind === 'weaken-enemy') return 3;
    return 2;
  }

  /** 分叉重放前记录基线，之后只驱动由本次选择改变的条件所解锁的事件。 */
  captureConsequenceBaseline(): PlannerConsequenceBaseline {
    const session = this.harness.session;
    const world = session.storyWorld.captureState();
    return {
      completedEvents: new Set(session.runtimeState.completedEvents),
      flags: new Set(world.flags),
      choices: new Map(world.choices),
      questStatuses: new Map([...session.quests].map(([id, state]) => [id, state.status])),
    };
  }

  private consequenceTokensSince(baseline: PlannerConsequenceBaseline): ConsequenceTokens {
    const session = this.harness.session;
    const world = session.storyWorld.captureState();
    const tokens: ConsequenceTokens = {
      events: new Set(session.runtimeState.completedEvents.filter(id => !baseline.completedEvents.has(id))),
      flags: new Set(),
      choices: new Set(),
      quests: new Set(),
    };
    const currentFlags = new Set(world.flags);
    for (const flag of currentFlags) if (!baseline.flags.has(flag)) tokens.flags.add(flag);
    for (const flag of baseline.flags) if (!currentFlags.has(flag)) tokens.flags.add(flag);
    const currentChoices = new Map(world.choices);
    for (const [key, value] of currentChoices) {
      if (baseline.choices.get(key) !== value) tokens.choices.add(key);
    }
    for (const [id, state] of session.quests) {
      if (baseline.questStatuses.get(id) !== state.status) tokens.quests.add(id);
    }
    return tokens;
  }

  /** 强制选择提交后继续稳定执行由该选择解锁的事件（source=choice 及其级联），直到没有新事件。 */
  async driveChoiceConsequences(
    baseline: PlannerConsequenceBaseline,
    options: { maxEvents?: number; maxRounds?: number } = {},
  ): Promise<string[]> {
    const h = this.harness;
    const maxEvents = options.maxEvents ?? 80;
    const maxRounds = options.maxRounds ?? 400;
    const driven: string[] = [];
    const attempted = new Set<string>();
    const failures: string[] = [];
    let rounds = 0;
    const settlePending = async (): Promise<void> => {
      for (let index = 0; index < 20; index++) {
        const popup = h.pendingPopup();
        if (popup) {
          await h.confirmPopup();
          continue;
        }
        await h.wait(0);
        if (!h.pendingPopup()) break;
      }
    };
    while (rounds < maxRounds && driven.length < maxEvents) {
      rounds += 1;
      await settlePending();
      const tokens = this.consequenceTokensSince(baseline);
      const completed = new Set(h.session.runtimeState.completedEvents);
      const candidates: { event: StoryEvent; score: number; order: number }[] = [];
      for (const event of this.content.campaign.events) {
        if (event.source === 'start' || event.source === 'battle') continue;
        if (completed.has(event.id) || attempted.has(event.id)) continue;
        if (this.failureCount(`event:${event.id}`) > 0) continue;
        const refs = conditionTokens(event.condition);
        let linked = refs.events.some(id => tokens.events.has(id))
          || refs.flags.some(id => tokens.flags.has(id))
          || refs.choices.some(id => tokens.choices.has(id))
          || refs.quests.some(id => tokens.quests.has(id));
        if (!linked && event.source === 'near' && event.near) {
          const placementRefs = conditionTokens(undefined);
          for (const placement of [
            ...(this.content.campaign.placements ?? []),
            ...(this.content.campaign.entityRules ?? []),
          ]) {
            if (placement.actor !== event.near || !('condition' in placement)) continue;
            const local = conditionTokens(placement.condition);
            placementRefs.events.push(...local.events);
            placementRefs.flags.push(...local.flags);
            placementRefs.choices.push(...local.choices);
            placementRefs.quests.push(...local.quests);
            placementRefs.encounters.push(...local.encounters);
            placementRefs.items.push(...local.items);
          }
          linked = placementRefs.events.some(id => tokens.events.has(id))
            || placementRefs.flags.some(id => tokens.flags.has(id))
            || placementRefs.choices.some(id => tokens.choices.has(id))
            || placementRefs.quests.some(id => tokens.quests.has(id));
        }
        if (!linked) continue;
        if (!this.eventEligibility(event).ok) continue;
        let score = event.source === 'choice' ? 400 : 0;
        if (refs.choices.length > 0) score += 200;
        if (refs.events.length > 0) score += 100;
        if (refs.flags.length > 0) score += 80;
        candidates.push({ event, score, order: this.eventOrder.get(event.id) ?? 0 });
      }
      if (candidates.length === 0) break;
      candidates.sort((left, right) => right.score - left.score || left.order - right.order);
      const chosen = candidates[0]!.event;
      attempted.add(chosen.id);
      try {
        await h.advanceEvent(chosen.id);
        driven.push(chosen.id);
      } catch (error) {
        this.recordFailure(`event:${chosen.id}`, 1);
        failures.push(`${chosen.id}: ${errorMessage(error)}`);
      }
      await settlePending();
    }
    if (failures.length > 0) {
      throw new Error(`分叉级联事件执行失败：${failures.join('；')}`);
    }
    return driven;
  }

  /** 分叉状态是否引用了本次重放相对 baseline 变化的事件/旗标/选择/任务。 */
  private eventReferencesConsequenceTokens(
    event: StoryEvent,
    tokens: ConsequenceTokens,
  ): boolean {
    const refs = conditionTokens(event.condition);
    if (refs.events.some(id => tokens.events.has(id))
      || refs.flags.some(id => tokens.flags.has(id))
      || refs.choices.some(id => tokens.choices.has(id))
      || refs.quests.some(id => tokens.quests.has(id))) return true;
    if (event.source !== 'near' || !event.near) return false;
    for (const placement of [
      ...(this.content.campaign.placements ?? []),
      ...(this.content.campaign.entityRules ?? []),
    ]) {
      if (placement.actor !== event.near || !('condition' in placement)) continue;
      if (event.nearCharacterId && placement.characterId !== event.nearCharacterId) continue;
      const local = conditionTokens(placement.condition);
      if (local.events.some(id => tokens.events.has(id))
        || local.flags.some(id => tokens.flags.has(id))
        || local.choices.some(id => tokens.choices.has(id))
        || local.quests.some(id => tokens.quests.has(id))) return true;
    }
    return false;
  }

  /**
   * 分叉强制选择并稳定后，按有上限的玩家动作跟进由该选择解锁的近身/区域/事件事件。
   * 只处理相对 baseline 新解锁、当前条件满足且可达、尚未完成的事件；跳过带任务命令与主线顺序事件，避免把分叉主线永久推进。
   */
  async driveForkCoverFollowup(
    baseline: PlannerConsequenceBaseline,
    options: { maxEvents?: number; maxRounds?: number } = {},
  ): Promise<string[]> {
    const h = this.harness;
    const maxEvents = options.maxEvents ?? 20;
    const maxRounds = options.maxRounds ?? 40;
    const driven: string[] = [];
    const attempted = new Set<string>();
    const failures: string[] = [];
    const settlePending = async (): Promise<void> => {
      for (let index = 0; index < 20; index++) {
        const popup = h.pendingPopup();
        if (popup) {
          await h.confirmPopup();
          continue;
        }
        await h.wait(0);
        if (!h.pendingPopup()) break;
      }
    };
    for (let round = 0; round < maxRounds && driven.length < maxEvents; round++) {
      await settlePending();
      const tokens = this.consequenceTokensSince(baseline);
      const completed = new Set(h.session.runtimeState.completedEvents);
      const candidates: { event: StoryEvent; score: number; order: number }[] = [];
      for (const event of this.content.campaign.events) {
        if (event.source !== 'near' && event.source !== 'region' && event.source !== 'event') continue;
        if (baseline.completedEvents.has(event.id) || completed.has(event.id) || attempted.has(event.id)) continue;
        if (this.eventHasQuestCommands(event) || this.isMainSequentialEvent(event)) continue;
        if (this.failureCount(`event:${event.id}`) > 0) continue;
        if (!this.eventReferencesConsequenceTokens(event, tokens)) continue;
        if (!this.eventEligibility(event).ok) continue;
        const refs = conditionTokens(event.condition);
        let score = 0;
        if (this.eventHasChoice(event)) score += 400;
        if (refs.choices.length > 0) score += 200;
        if (refs.events.length > 0) score += 100;
        if (refs.flags.length > 0) score += 80;
        if (event.source === 'region') score += 40;
        candidates.push({ event, score, order: this.eventOrder.get(event.id) ?? 0 });
      }
      if (candidates.length === 0) break;
      candidates.sort((left, right) => right.score - left.score || left.order - right.order);
      const chosen = candidates[0]!.event;
      attempted.add(chosen.id);
      try {
        await this.executeDecision({
          kind: 'advance-event',
          key: `fork-follow:${chosen.id}`,
          priority: 0,
          reason: `分叉覆盖跟进：触发由选择解锁的可选事件 ${chosen.id}`,
          eventId: chosen.id,
        });
        driven.push(chosen.id);
      } catch (error) {
        this.recordFailure(`event:${chosen.id}`, 1);
        failures.push(`${chosen.id}: ${errorMessage(error)}`);
      }
      await settlePending();
    }
    if (failures.length > 0) {
      throw new Error(`分叉覆盖跟进事件执行失败：${failures.join('；')}`);
    }
    return driven;
  }

  private markCoverEventAdvanced(eventId: string): void {
    this.coverEventsExecuted += 1;
    this.coverAdvancedEvents.add(eventId);
  }

  private async executeDecision(decision: PlannerDecision): Promise<boolean> {
    const h = this.harness;
    switch (decision.kind) {
      case 'win-encounter':
        await h.winEncounter(decision.target);
        return true;
      case 'lose-encounter':
        this.coverLostOnce.add(`lose:${decision.target}`);
        await h.loseEncounter(decision.target);
        return true;
      case 'advance-event': {
        const event = this.eventById.get(decision.eventId);
        if (event?.source === 'map-entry') {
          const targetMap = event.map ?? event.key;
          if (targetMap && h.currentLocation?.map !== targetMap) {
            await h.travel(targetMap);
            const activeRun = h.session.runtimeState.runs.some(run =>
              run.eventId === decision.eventId && (run.status === 'running' || run.status === 'waiting'),
            );
            if (h.session.runtimeState.completedEvents.includes(decision.eventId) || activeRun) {
              if (decision.cover) this.markCoverEventAdvanced(decision.eventId);
              return true;
            }
          }
        }
        await h.advanceEvent(decision.eventId);
        if (decision.cover) this.markCoverEventAdvanced(decision.eventId);
        return true;
      }
      case 'interact': {
        const outcome = await h.interact(decision.selector);
        this.oracleRuntime.noteInteractOutcome(outcome);
        return true;
      }
      case 'fight-enemy':
        await h.fightEnemy(decision.enemyId, { maxRespawnRounds: 2 });
        return true;
      case 'pickup-item':
        if (h.currentLocation?.map !== decision.mapId) await h.travel(decision.mapId);
        await h.pickup(decision.item, decision.quantity, { maxRounds: decision.maxRounds });
        return true;
      case 'weaken-enemy': {
        const outcome = await h.weakenEnemy(decision.enemyId, decision.source);
        return !(outcome && !outcome.triggered);
      }
      case 'recruit-item':
        await h.useRecruitItem(decision.item);
        return true;
      case 'equip-item':
        await h.equipItem(decision.item);
        return true;
      case 'unequip-item':
        await h.unequipItem(decision.slot);
        return true;
    }
  }

  private captureMilestones(step: number): void {
    for (const milestone of this.milestones) {
      if (milestone.route !== this.route) continue;
      if (this.exportedMilestoneIds.has(milestone.id)) continue;
      if (!this.questCompleted(milestone.untilQuest)) continue;
      try {
        const save = this.harness.captureStableSave(`milestone:${milestone.id}`);
        const parsed = JSON.parse(save.serialized) as unknown;
        prepareSavedGame(parsed as NonNullable<PlaythroughHarnessOptionsSaved>, {
          campaign: this.content.campaign,
          world: this.content.world,
          storyClasses: this.content.storyClasses,
          items: this.content.items,
          characterStats: this.content.stats,
          battleCatalog: this.content.battle,
          companions: this.content.companions,
        });
        const full = path.resolve(process.cwd(), this.milestoneDir, `${milestone.id}.json`);
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, save.serialized, 'utf8');
        this.exportedMilestoneIds.add(milestone.id);
        this.exportedMilestones.push({
          id: milestone.id,
          route: milestone.route,
          untilQuest: milestone.untilQuest,
          label: milestone.label,
          path: full,
          bytes: save.bytes,
          sha256: save.sha256,
        });
      } catch (error) {
        this.recordIssue(error, { step, code: 'MILESTONE_EXPORT_FAILED' });
      }
    }
  }

  private stuckReason(): string {
    const session = this.harness.session;
    const main = this.mainQuestOrder();
    const completedMain = main.filter(quest => this.questCompleted(quest.id));
    const activeMain = main
      .filter(quest => session.status(quest.id) === 'active')
      .map(quest => `${quest.id}(${quest.title}) 目标=${quest.goals
        .map(goal => `${goal.id}:${session.quests.get(quest.id)?.goals[goal.id] ?? 0}/${goal.quantity}`)
        .join(',') || '无'}`);
    const readyMain = main.filter(quest => session.status(quest.id) === 'ready').map(quest => quest.id);
    const availableMain = main.filter(quest => session.status(quest.id) === 'available').map(quest => quest.id);
    const next = this.nextMainQuest();
    const nextCondition = next ? conditionTokens(next.availableWhen) : undefined;
    const failures = this.failures.keys()
      .map(key => [key, this.failureCount(key)] as const)
      .filter(([, count]) => count > 0)
      .slice(-8)
      .map(([key, count]) => `${key}x${count}`);
    const location = session.storyWorld.currentLocation;
    return [
      `目标 ${this.untilQuest} 尚未完成（状态=${session.status(this.untilQuest)}）`,
      `主线已完成 ${completedMain.length}/${main.length}，最后完成=${completedMain.at(-1)?.id ?? '无'}`,
      `当前地图=${location?.map ?? '无'}@(${location?.x ?? 0},${location?.y ?? 0})`,
      `进行中主线=[${activeMain.join('; ')}]`,
      `待交付主线=[${readyMain.join(',')}] 可接主线=[${availableMain.join(',')}]`,
      `下一个未完成主线=${next?.id ?? '无'} 条件标记=${JSON.stringify(nextCondition ?? {})}`,
      `失败候选=[${failures.join(', ')}]`,
      `已记录问题 ${this.issues.length} 条`,
    ].join('；');
  }

  private captureForkPreState(): {
    serialized: string;
    draws: number;
    actionStart: number;
    choiceStart: number;
  } | undefined {
    if (!this.forks) return undefined;
    try {
      this.harness.assertStable();
      const save = this.harness.captureStableSave('fork:pre-choice');
      return {
        serialized: save.serialized,
        draws: save.draws,
        actionStart: this.harness.actions.length,
        choiceStart: this.harness.recordedChoices.length,
      };
    } catch {
      return undefined;
    }
  }

  private refreshForkAnchor(): void {
    if (!this.forks) return;
    const fresh = this.captureForkPreState();
    if (!fresh) return;
    this.forkAnchor = fresh;
    this.forkProcessedChoiceCount = this.harness.recordedChoices.length;
  }

  private collectForkRecords(): void {
    const anchor = this.forkAnchor;
    if (!anchor) return;
    const recorded = this.harness.recordedChoices;
    if (recorded.length <= this.forkProcessedChoiceCount) return;
    const allChoices = recorded.slice(anchor.choiceStart);
    const replayActions = this.harness.actions.slice(anchor.actionStart).map(action => ({
      kind: action.kind,
      params: action.params,
    }));
    for (let absolute = this.forkProcessedChoiceCount; absolute < recorded.length; absolute++) {
      const choice = recorded[absolute]!;
      const choiceIndex = absolute - anchor.choiceStart;
      this.forkRecords.push({
        choice,
        actionChoices: allChoices,
        choiceIndex,
        serialized: anchor.serialized,
        draws: anchor.draws,
        replayActions,
        actionIndex: anchor.actionStart,
      });
    }
    this.forkProcessedChoiceCount = recorded.length;
  }

  private choiceNodeValues(scriptId: string, nodeId: string): string[] {
    const script = this.content.campaign.scripts[scriptId];
    const node = script?.nodes.find(entry => entry.id === nodeId);
    if (!node) return [];
    const values = new Set<string>();
    if (node.exit.type === 'choice') for (const value of Object.keys(node.exit.cases)) values.add(value);
    for (const action of node.presentation) {
      if (action.type === 'choice') for (const option of action.options) values.add(option.value);
    }
    return [...values];
  }

  private choiceMenuExitValue(scriptId: string, nodeId: string): string | undefined {
    const script = this.content.campaign.scripts[scriptId];
    const node = script?.nodes.find(entry => entry.id === nodeId);
    if (!node || node.exit.type !== 'choice') return undefined;
    const choiceKey = node.exit.choice;
    const values = Object.keys(node.exit.cases);
    for (const value of values) {
      const events = this.indexes.choiceEvents.get(`${choiceKey}=${value}`) ?? [];
      const loops = events.some(event => this.scriptNodes(event.script).some(entry =>
        entry.exit.type === 'choice' && entry.exit.choice === choiceKey,
      ));
      if (!loops) return value;
    }
    return values.at(-1);
  }

  private async executeForks(step: number): Promise<ForkChoiceSummary> {
    const cases: ForkChoiceCase[] = [];
    let failedCases = 0;
    const executedChoiceCases = new Set<string>();
    const executedChoiceIds = new Set<string>();
    const queuedTargets = new Set<string>();
    for (const entry of this.harness.recordedChoices) {
      if (!entry.choiceKey) continue;
      executedChoiceIds.add(`${entry.script ?? ''}#${entry.node ?? ''}:${entry.choiceKey}:${entry.value}`);
    }
    interface ForkTask {
      script: string;
      node: string;
      choiceKey: string;
      originalValue: string;
      targetValue: string;
      exitValue?: string;
      choicesBefore: readonly { script?: string; node?: string; choiceKey?: string; value: string }[];
      checkpointPath: string;
      serialized: string;
      draws: number;
      replayActions: { kind: string; params?: Record<string, unknown> }[];
      preStatuses: Map<string, string>;
    }
    const tasks: ForkTask[] = [];
    let checkpointCounter = 0;
    for (const record of this.forkRecords) {
      const choice = record.choice;
      if (!choice.choiceKey || !choice.script || !choice.node) continue;
      const values = this.choiceNodeValues(choice.script, choice.node);
      if (values.length === 0) continue;
      checkpointCounter += 1;
      const safe = `${this.route}-${String(checkpointCounter).padStart(3, '0')}-${choice.script}-${choice.node}`.replace(/[^a-zA-Z0-9._-]/g, '_');
      const checkpointPath = path.resolve(process.cwd(), this.forkDir, `${safe}.json`);
      fs.mkdirSync(path.dirname(checkpointPath), { recursive: true });
      fs.writeFileSync(checkpointPath, record.serialized, 'utf8');
      fs.writeFileSync(
        checkpointPath.replace(/\.json$/, '.meta.json'),
        `${JSON.stringify({
          kind: 'pre-choice-stable-checkpoint',
          route: this.route,
          untilQuest: this.untilQuest,
          seed: this.seed,
          draws: record.draws,
          actionIndex: record.actionIndex,
          script: choice.script,
          node: choice.node,
          choiceKey: choice.choiceKey,
          originalValue: choice.value,
        })}\n`,
        'utf8',
      );
      const preStatuses = new Map<string, string>();
      try {
        const parsed = JSON.parse(record.serialized) as {
          session?: { questBook?: { quests?: [string, { status: string }][] } };
        };
        for (const [id, state] of parsed.session?.questBook?.quests ?? []) preStatuses.set(id, state.status);
      } catch {
        // 检查点格式由 harness 生成；解析失败时分支任务比较退化为空集合。
      }
      const exitValue = this.choiceMenuExitValue(choice.script, choice.node);
      for (const targetValue of values) {
        if (targetValue === choice.value) continue;
        const choiceId = `${choice.script}#${choice.node}:${choice.choiceKey}:${targetValue}`;
        if (executedChoiceIds.has(choiceId) || queuedTargets.has(choiceId)) continue;
        queuedTargets.add(choiceId);
        tasks.push({
          script: choice.script,
          node: choice.node,
          choiceKey: choice.choiceKey,
          originalValue: choice.value,
          targetValue,
          ...(exitValue ? { exitValue } : {}),
          choicesBefore: record.actionChoices.slice(0, record.choiceIndex),
          checkpointPath,
          serialized: record.serialized,
          draws: record.draws,
          replayActions: record.replayActions,
          preStatuses,
        });
      }
    }
    for (let taskIndex = 0; taskIndex < tasks.length; taskIndex++) {
      const task = tasks[taskIndex]!;
      const choiceId = `${task.script}#${task.node}:${task.choiceKey}:${task.targetValue}`;
      if (executedChoiceIds.has(choiceId)) continue;
      queuedTargets.add(choiceId);
      const queues: Record<string, string[]> = {};
      for (const earlier of task.choicesBefore) {
        if (!earlier.choiceKey) continue;
        (queues[earlier.choiceKey] ??= []).push(earlier.value);
      }
      (queues[task.choiceKey] ??= []).push(task.targetValue);
      if (task.exitValue && task.exitValue !== task.targetValue) queues[task.choiceKey]!.push(task.exitValue);
      let fork: CampaignPlaythroughPlanner | undefined;
      let executed = false;
      let committed = false;
      let branchQuests: string[] = [];
      let forkChoiceCases: string[] = [];
      let forkExecutedEvents: string[] = [];
      let error: string | undefined;
      let caughtError = false;
      let recordedEntries: readonly { script?: string; node?: string; choiceKey?: string; value: string }[] = [];
      try {
        const saved = JSON.parse(task.serialized) as NonNullable<PlaythroughHarnessOptionsSaved>;
        fork = new CampaignPlaythroughPlanner({
          route: this.route,
          untilQuest: this.untilQuest,
          content: this.content,
          seed: this.seed,
          saved,
          skipRandomDraws: task.draws,
          ...(this.classId ? { classId: this.classId } : {}),
          forcedChoiceQueues: queues,
          issuesPath: false,
          checkpointPath: path.join(this.forkDir, '.fork-runtime.json'),
        });
        const targetRecorded = (): boolean => fork!.harness.recordedChoices.some(entry =>
          entry.script === task.script && entry.node === task.node
          && entry.choiceKey === task.choiceKey && entry.value === task.targetValue,
        );
        const baseline = fork.captureConsequenceBaseline();
        const forkBaselineLedger = new CampaignCoverageLedger(this.content, {
          route: this.route,
          ...(this.classId ? { classId: this.classId } : {}),
        });
        forkBaselineLedger.observe(fork.harness);
        for (const action of task.replayActions) {
          await fork.harness.replayActions([action]);
          if (targetRecorded()) break;
        }
        await fork.driveChoiceConsequences(baseline);
        for (let round = 0; round < 30; round++) {
          const popup = fork.harness.pendingPopup();
          if (popup) {
            await fork.harness.confirmPopup();
            continue;
          }
          await fork.harness.wait(0);
          if (!fork.harness.pendingPopup() && fork.harness.pendingChoiceValues.length === 0) break;
        }
        await fork.driveChoiceConsequences(baseline);
        for (let round = 0; round < 6; round++) {
          const activeEncounters = [...fork.harness.session.storyWorld.activeEncounters];
          if (activeEncounters.length > 0 && fork.harness.pendingPopup() === undefined) {
            await fork.harness.winEncounter();
            await fork.driveChoiceConsequences(baseline);
            continue;
          }
          const popup = fork.harness.pendingPopup();
          if (popup) {
            await fork.harness.confirmPopup();
            continue;
          }
          break;
        }
        await fork.driveChoiceConsequences(baseline);
        await fork.driveForkCoverFollowup(baseline, { maxEvents: 20 });
        for (let round = 0; round < 10; round++) {
          const popup = fork.harness.pendingPopup();
          if (popup) {
            await fork.harness.confirmPopup();
            continue;
          }
          await fork.harness.wait(0);
          if (!fork.harness.pendingPopup() && fork.harness.pendingChoiceValues.length === 0) break;
        }
        await fork.driveChoiceConsequences(baseline);
        fork.harness.assertStable();
        recordedEntries = fork.harness.recordedChoices;
        executed = recordedEntries.some(entry =>
          entry.script === task.script && entry.node === task.node
          && entry.choiceKey === task.choiceKey && entry.value === task.targetValue,
        );
        const finalChoice = fork.harness.session.storyWorld.captureState().choices
          .find(([key]) => key === task.choiceKey)?.[1];
        branchQuests = [...fork.harness.session.quests]
          .filter(([id, state]) => ['active', 'ready', 'completed'].includes(state.status)
            && !['active', 'ready', 'completed'].includes(task.preStatuses.get(id) ?? 'locked'))
          .map(([id]) => id);
        committed = executed && (finalChoice === task.targetValue || branchQuests.length > 0
          || recordedEntries.some(entry => entry.value !== task.targetValue));
        forkChoiceCases = recordedEntries
          .filter(entry => entry.choiceKey)
          .map(entry => `${entry.script ?? ''}#${entry.node ?? ''}:${entry.choiceKey}:${entry.value}`);
        forkExecutedEvents = fork.harness.session.runtimeState.completedEvents
          .filter(id => !baseline.completedEvents.has(id));
        for (const id of forkChoiceCases) {
          executedChoiceCases.add(id);
          executedChoiceIds.add(id);
        }
        const forkLedger = new CampaignCoverageLedger(this.content, {
          route: this.route,
          ...(this.classId ? { classId: this.classId } : {}),
        });
        forkLedger.observe(fork.harness);
        this.ledger.mergeExecuted(forkLedger, forkBaselineLedger);
        for (let index = 0; index < recordedEntries.length; index++) {
          const entry = recordedEntries[index]!;
          if (!entry.choiceKey || !entry.script || !entry.node) continue;
          const values = this.choiceNodeValues(entry.script, entry.node);
          if (values.length === 0) continue;
          const exitValue = this.choiceMenuExitValue(entry.script, entry.node);
          for (const sibling of values) {
            if (sibling === entry.value) continue;
            const siblingId = `${entry.script}#${entry.node}:${entry.choiceKey}:${sibling}`;
            if (executedChoiceIds.has(siblingId) || queuedTargets.has(siblingId)) continue;
            queuedTargets.add(siblingId);
            tasks.push({
              script: entry.script,
              node: entry.node,
              choiceKey: entry.choiceKey,
              originalValue: entry.value,
              targetValue: sibling,
              ...(exitValue ? { exitValue } : {}),
              choicesBefore: recordedEntries.slice(0, index),
              checkpointPath: task.checkpointPath,
              serialized: task.serialized,
              draws: task.draws,
              replayActions: task.replayActions,
              preStatuses: task.preStatuses,
            });
          }
        }
      } catch (caught) {
        caughtError = true;
        error = errorMessage(caught);
      } finally {
        fork?.harness.dispose();
      }
      if (!error && !executed) error = `目标选项 ${task.targetValue} 未被真实记录`;
      if (error !== undefined || !executed) {
        failedCases += 1;
        this.recordIssue(
          new Error(`分叉 ${choiceId} 失败：${error ?? '目标选项未执行'}`),
          { step, code: caughtError ? 'FORK_REPLAY_FAILED' : 'FORK_CASE_NOT_EXECUTED' },
        );
      }
      cases.push({
        choiceId,
        script: task.script,
        node: task.node,
        choiceKey: task.choiceKey,
        value: task.originalValue,
        forcedValue: task.targetValue,
        checkpointPath: task.checkpointPath,
        executed,
        committed,
        branchQuests,
        executedChoiceCases: forkChoiceCases,
        executedEvents: forkExecutedEvents,
        ...(error ? { error } : {}),
      });
    }
    return {
      checkpointsRecorded: checkpointCounter,
      cases,
      failed: failedCases,
      executedChoiceCases: [...executedChoiceCases].sort(),
    };
  }

  async run(): Promise<CampaignPlaythroughResult> {
    const startedAt = performance.now();
    const h = this.harness;
    const limit = this.stepLimit;
    this.observe();
    try {
      if (this.replayInitialActions) {
        await h.replayActions(this.replayInitialActions);
        this.started = true;
      } else if (!h.startedFromSave) {
        await h.startNewGame();
        this.started = true;
        this.observe();
        this.writeStableCheckpoint('new-game');
      } else {
        this.started = true;
      }
    } catch (error) {
      this.recordIssue(error, { step: 0, code: 'NEW_GAME_FAILED' });
      this.observe();
    }
    if (this.started) {
      this.oracleRuntime.afterBoundary(0);
      this.writeStableCheckpoint('start');
    }
    let stopReason = '';
    let steps = 0;
    let status: CampaignPlaythroughResult['status'] = 'failed';
    while (steps < limit) {
      this.observe();
      const popup = h.pendingPopup();
      if (popup) {
        try {
          await h.confirmPopup();
        } catch (error) {
          this.collectForkRecords();
          this.oracleRuntime.afterBoundary(steps);
          this.recordIssue(error, { step: steps, code: 'POPUP_CONFIRM_FAILED' });
          stopReason = `确认任务弹窗失败：${errorMessage(error)}`;
          break;
        }
        this.collectForkRecords();
        this.oracleRuntime.afterBoundary(steps);
        steps += 1;
        this.afterStep(steps);
        continue;
      }
      this.refreshForkAnchor();
      this.observe();
      this.captureMilestones(steps);
      if (this.shouldStopAtTarget()) {
        stopReason = `到达目标：${this.untilQuest} 已完成${this.profile.endingEvent ? `，结局事件 ${this.profile.endingEvent} 已完成` : ''}`;
        status = 'completed';
        break;
      }
      let decision: PlannerDecision | undefined;
      try {
        decision = this.selectNextDecision();
      } catch (error) {
        this.recordIssue(error, { step: steps, code: 'PLANNER_SELECT_FAILED' });
        stopReason = `规划下一步失败：${errorMessage(error)}`;
        break;
      }
      if (!decision) {
        if (this.targetReached() && (this.completeSideQuests || this.coverAllEvents)) {
          const blockers = this.sideQuestBlockers();
          const sideIds = this.sideQuestIds();
          const completed = sideIds.filter(id => this.questPlanningComplete(id)).length;
          stopReason = `到达目标：${this.untilQuest} 已完成${this.profile.endingEvent ? `，结局事件 ${this.profile.endingEvent} 已完成` : ''}；支线收尾 ${completed}/${sideIds.length}`
            + (blockers.length > 0 ? `；未完成：${blockers.map(entry => `${entry.questId}(${entry.reason})`).join('，')}` : '');
          status = 'completed';
        } else {
          stopReason = this.stuckReason();
        }
        break;
      }
      const repeatEvent = decision.kind === 'advance-event' ? this.eventById.get(decision.eventId) : undefined;
      const trackProgress = decision.kind === 'interact'
        || decision.kind === 'weaken-enemy'
        || repeatEvent?.repeat === true;
      const progressBefore = trackProgress ? this.semanticStateSignature() : undefined;
      const oracleToken: OracleDecisionToken = this.oracleRuntime.beginDecision(decision, steps);
      try {
        const progressed = await this.executeDecision(decision);
        this.oracleRuntime.finishDecision(oracleToken);
        const noSemanticProgress = progressBefore !== undefined && progressBefore === this.semanticStateSignature();
        if (!progressed || noSemanticProgress) {
          const bump = decision.kind === 'interact' ? 1 : this.maxFailuresFor(decision);
          this.recordFailure(decision.key, bump);
        } else {
          this.clearFailure(decision.key);
        }
      } catch (error) {
        this.oracleRuntime.finishDecision(oracleToken, { error });
        this.recordFailure(decision.key, 1);
        this.recordIssue(error, { step: steps, decision });
        try {
          h.assertStable();
        } catch (stabilityError) {
          this.recordIssue(stabilityError, { step: steps, decision, code: 'UNSTABLE_AFTER_FAILURE' });
          stopReason = `动作 ${decision.key} 失败后状态不稳定：${errorMessage(stabilityError)}`;
          break;
        }
      }
      this.collectForkRecords();
      steps += 1;
      this.afterStep(steps);
    }
    if (!stopReason) stopReason = `达到最大步数 ${limit}`;
    this.observe();
    this.captureMilestones(steps);
    this.writeStableCheckpoint('final');
    const forkSummary = this.forks ? await this.executeForks(steps) : undefined;
    if (forkSummary) {
      this.ledger.recordChoiceCases(forkSummary.executedChoiceCases);
      if (forkSummary.failed > 0) {
        status = 'failed';
        stopReason = `${stopReason}；分叉重放失败 ${forkSummary.failed} 个`;
      }
    }
    const sideBlockers = this.completeSideQuests ? this.sideQuestBlockers() : [];
    const sideIds = this.sideQuestIds();
    const repeatQuests = this.completeSideQuests
      ? (() => {
          const receipts = this.harness.session.captureState().receipts;
          return this.content.campaign.quests.filter(quest => quest.repeat).map(quest => {
            const state = this.harness.session.quests.get(quest.id);
            const receipt = receipts.find(entry => entry.quest === quest.id);
            return {
              questId: quest.id,
              status: state?.status ?? 'locked',
              cycle: state?.cycle ?? 0,
              completedCycles: state?.completedCycles ?? 0,
              ...(receipt ? {
                receiptCycle: receipt.cycle,
                receiptExperience: receipt.reward.experience,
                receiptMoney: receipt.reward.money,
              } : {}),
            };
          });
        })()
      : undefined;
    const reasonOverrides: Partial<Record<CampaignCoverageCategory, Record<string, string>>> = {};
    if (sideBlockers.length > 0) {
      reasonOverrides.quests = Object.fromEntries(sideBlockers.map(entry => [entry.questId, entry.reason]));
    }
    if (this.coverAllEvents) reasonOverrides.events = this.buildEventMissingReasons(stopReason);
    const coverage = this.ledger.report(stopReason, reasonOverrides);
    const oracleResult = this.oracleRuntime.finishRun({
      step: steps,
      coverage,
      stopReason,
    });
    if (oracleResult.hasProblems) {
      if (status !== 'failed') {
        status = 'failed';
        stopReason = `${stopReason}；独立断言器问题 ${oracleResult.summary.issues} 条`;
      }
    }
    const main = this.mainQuestOrder();
    const completedQuests = this.content.campaign.quests
      .filter(quest => this.questCompleted(quest.id))
      .map(quest => quest.id);
    const coverageSummary = [
      `quests ${coverage.counts.quests.executed}/${coverage.counts.quests.expected}`,
      `events ${coverage.counts.events.executed}/${coverage.counts.events.expected}`,
      `choiceCases ${coverage.counts.choiceCases.executed}/${coverage.counts.choiceCases.expected}`,
      `encounters ${coverage.counts.encounters.executed}/${coverage.counts.encounters.expected}`,
      `repeat ${coverage.counts.repeatQuests.executed}/${coverage.counts.repeatQuests.expected}`,
      `reset ${coverage.counts.resetQuests.executed}/${coverage.counts.resetQuests.expected}`,
      `resetSide ${coverage.counts.resetSideQuests.executed}/${coverage.counts.resetSideQuests.expected}`,
      `skipHandover ${coverage.counts.skipHandover.executed}/${coverage.counts.skipHandover.expected}`,
      `endings ${coverage.counts.endings.executed}/${coverage.counts.endings.expected}`,
      `classes ${coverage.counts.classes.executed}/${coverage.counts.classes.expected}`,
    ].join(' · ');
    return {
      route: this.route,
      status,
      stopReason,
      untilQuest: this.untilQuest,
      reachedTarget: this.questCompleted(this.untilQuest),
      mainCompleted: main.filter(quest => this.questCompleted(quest.id)).length,
      completedQuests,
      steps,
      issues: this.issues,
      coverage,
      coverageSummary,
      ...(this.lastStablePath ? { lastCheckpointPath: this.lastStablePath } : {}),
      actions: [...h.actions],
      checkpoints: [...h.checkpoints],
      exportedMilestones: [...this.exportedMilestones],
      ...(this.completeSideQuests
        ? {
            sideQuests: {
              expected: sideIds.length,
              completed: sideIds.filter(id => this.questPlanningComplete(id)).length,
              blocked: sideBlockers,
            },
          }
        : {}),
      ...(forkSummary ? { forks: forkSummary } : {}),
      ...(this.coverAllEvents ? { coverEventsExecuted: this.coverEventsExecuted } : {}),
      ...(repeatQuests ? { repeatQuests } : {}),
      durationMs: performance.now() - startedAt,
      oracle: oracleResult.summary,
      harness: h,
    };
  }

  private stepLimit = 5000;

  setStepLimit(limit: number): void {
    assert.ok(Number.isSafeInteger(limit) && limit > 0, `最大步数必须是正整数：${limit}`);
    this.stepLimit = limit;
  }

  private afterStep(steps: number): void {
    const mainCompleted = this.mainQuestOrder().filter(quest => this.questCompleted(quest.id)).length;
    if (
      mainCompleted !== this.lastMainCompleted
      || steps % 10 === 0
    ) {
      this.lastMainCompleted = mainCompleted;
      this.writeStableCheckpoint(`step-${steps}`);
    }
  }

  dispose(): void {
    this.harness.dispose();
  }
}

export async function runCampaignPlaythrough(
  options: CampaignPlannerOptions,
): Promise<CampaignPlaythroughResult> {
  const planner = new CampaignPlaythroughPlanner(options);
  if (options.maxSteps !== undefined) planner.setStepLimit(options.maxSteps);
  return planner.run();
}


export interface CampaignClassMatrixRow {
  classId: string;
  className: string;
  status: CampaignPlaythroughResult['status'];
  untilQuest: string;
  mainCompleted: number;
  steps: number;
  durationMs: number;
  issues: PlaythroughIssue[];
  coverageSummary: string;
  completedQuests: number;
  classRewardQuestsCompleted: string[];
  classRewardItemsObtained: string[];
  equippedClassRewardItems: string[];
  shortcutQuestsCompleted: string[];
  posesExecuted: string[];
}

export interface CampaignClassMatrixResult {
  route: CampaignRouteName;
  untilQuest: string;
  classes: CampaignClassMatrixRow[];
  coverage: CampaignCoverageReport;
  coverageSummary: string;
  issues: PlaythroughIssue[];
  durationMs: number;
}

export function formatCoverageSummary(coverage: CampaignCoverageReport): string {
  return [
    `quests ${coverage.counts.quests.executed}/${coverage.counts.quests.expected}`,
    `events ${coverage.counts.events.executed}/${coverage.counts.events.expected}`,
    `choiceCases ${coverage.counts.choiceCases.executed}/${coverage.counts.choiceCases.expected}`,
    `encounters ${coverage.counts.encounters.executed}/${coverage.counts.encounters.expected}`,
    `repeat ${coverage.counts.repeatQuests.executed}/${coverage.counts.repeatQuests.expected}`,
    `reset ${coverage.counts.resetQuests.executed}/${coverage.counts.resetQuests.expected}`,
    `resetSide ${coverage.counts.resetSideQuests.executed}/${coverage.counts.resetSideQuests.expected}`,
    `skipHandover ${coverage.counts.skipHandover.executed}/${coverage.counts.skipHandover.expected}`,
    `endings ${coverage.counts.endings.executed}/${coverage.counts.endings.expected}`,
    `classes ${coverage.counts.classes.executed}/${coverage.counts.classes.expected}`,
  ].join(' · ');
}

export async function runCampaignClassMatrix(
  options: CampaignPlannerOptions & { readonly classes?: readonly string[] },
): Promise<CampaignClassMatrixResult> {
  const startedAt = performance.now();
  const content = options.content ?? loadOfficialQuestContent();
  const classIds = options.classes ?? content.storyClasses.classes.map(entry => entry.id);
  for (const classId of classIds) {
    assert.ok(
      content.storyClasses.classes.some(entry => entry.id === classId),
      `未知职业：${classId}`,
    );
  }
  const rows: CampaignClassMatrixRow[] = [];
  const reports: CampaignCoverageReport[] = [];
  const issues: PlaythroughIssue[] = [];
  for (const classId of classIds) {
    const poses = new Set<string>();
    const result = await runCampaignPlaythrough({
      ...options,
      classId,
      autoEquipClassReward: options.autoEquipClassReward ?? true,
      onStageAction: async action => {
        if (action.type === 'pose') poses.add(action.pose);
        await options.onStageAction?.(action);
      },
    });
    try {
      const session = result.harness.session;
      const completed = new Set(result.completedQuests);
      const classRewardQuestsCompleted: string[] = [];
      const classRewardItems = new Set<string>();
      const shortcutQuestsCompleted: string[] = [];
      for (const quest of content.campaign.quests) {
        if (!completed.has(quest.id)) continue;
        if (quest.itemCompletion === 'equipped-item-shortcut') shortcutQuestsCompleted.push(quest.id);
        const matched = (quest.rewards?.items ?? []).filter(reward => reward.classIds?.includes(classId));
        if (matched.length > 0) classRewardQuestsCompleted.push(quest.id);
        for (const reward of matched) classRewardItems.add(reward.item);
      }
      const classRewardItemsObtained = [...classRewardItems].filter(item =>
        session.itemCount(item) > 0
        || session.bag.entries.some(entry => entry.item === item)
        || Object.values(session.bag.equipmentFor('player')).some(id => id !== undefined && session.bag.get(id)?.item === item),
      );
      const equippedClassRewardItems = result.actions
        .filter(action => action.kind === 'equip' && classRewardItems.has(String(action.params.item)))
        .map(action => String(action.params.item));
      const className = content.storyClasses.classes.find(entry => entry.id === classId)?.name ?? classId;
      const row: CampaignClassMatrixRow = {
        classId,
        className,
        status: result.status,
        untilQuest: result.untilQuest,
        mainCompleted: result.mainCompleted,
        steps: result.steps,
        durationMs: result.durationMs,
        issues: result.issues,
        coverageSummary: result.coverageSummary,
        completedQuests: result.completedQuests.length,
        classRewardQuestsCompleted,
        classRewardItemsObtained,
        equippedClassRewardItems,
        shortcutQuestsCompleted,
        posesExecuted: [...poses].sort(),
      };
      rows.push(row);
      reports.push(result.coverage);
      issues.push(...result.issues);
    } finally {
      result.harness.dispose();
    }
  }
  const coverage = mergeCampaignCoverageReports(reports, options.route, `职业矩阵切片 ${options.untilQuest ?? options.route}`);
  return {
    route: options.route,
    untilQuest: options.untilQuest ?? options.route,
    classes: rows,
    coverage,
    coverageSummary: formatCoverageSummary(coverage),
    issues,
    durationMs: performance.now() - startedAt,
  };
}
