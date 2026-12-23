import type { StoryNode } from '../../src/domain/story-graph.ts';
import type { QuestHarnessContent } from './quest-content.ts';

export const CAMPAIGN_COVERAGE_CATEGORIES = [
  'quests',
  'events',
  'choiceCases',
  'encounters',
  'repeatQuests',
  'resetQuests',
  'resetSideQuests',
  'skipHandover',
  'endings',
  'classes',
] as const;

export type CampaignCoverageCategory = (typeof CAMPAIGN_COVERAGE_CATEGORIES)[number];

export type CampaignCoverageSets = Record<CampaignCoverageCategory, string[]>;

export interface CampaignCoverageDiff {
  expected: number;
  executed: number;
  missing: string[];
  unexpected: string[];
  reasons: Record<string, string>;
}

export interface CampaignCoverageReport {
  route: string;
  classId?: string;
  stopReason: string;
  expectedIds: CampaignCoverageSets;
  executedIds: CampaignCoverageSets;
  counts: Record<CampaignCoverageCategory, { expected: number; executed: number; missing: number }>;
  diffs: Record<CampaignCoverageCategory, CampaignCoverageDiff>;
  missingWithReasons: Record<CampaignCoverageCategory, { id: string; reason: string }[]>;
  complete: boolean;
}

export interface CampaignCoverageObservation {
  actionKind?: string;
  actionName?: string;
}

const RESET_COMMAND_SUFFIX = ':reset';
const SKIP_HANDOVER_SUFFIX = ':skipHandover';

function sortedUnique(values: Iterable<string>): string[] {
  return [...new Set(values)].sort((left, right) => left.localeCompare(right));
}

/** 只从 campaign.json 与 story-classes.json 推导覆盖期望集合，不调用规划器或运行时状态。 */
export function expectedCampaignCoverage(content: QuestHarnessContent): CampaignCoverageSets {
  const { campaign, storyClasses } = content;
  const choiceCases: string[] = [];
  const encounters: string[] = [];
  const resetQuests: string[] = [];
  const resetSideQuests: string[] = [];
  const skipHandover: string[] = [];
  for (const [scriptId, script] of Object.entries(campaign.scripts)) {
    for (const node of script.nodes) {
      if (node.exit.type === 'choice') {
        for (const caseValue of Object.keys(node.exit.cases)) {
          choiceCases.push(`${scriptId}#${node.id}:${node.exit.choice}:${caseValue}`);
        }
      }
      if (node.exit.type === 'waitEncounter') encounters.push(node.exit.encounter.id);
      for (const command of node.commands) {
        if (command.type !== 'quest') continue;
        if (command.command.type === 'reset') {
          resetQuests.push(`${scriptId}#${node.id}${RESET_COMMAND_SUFFIX}:${command.command.quest}`);
        } else if (command.command.type === 'reset-side-quests') {
          resetSideQuests.push(`${scriptId}#${node.id}:reset-side-quests`);
        } else if (command.command.type === 'script-complete' && command.command.skipHandover) {
          skipHandover.push(`${scriptId}#${node.id}${SKIP_HANDOVER_SUFFIX}:${command.command.quest}`);
        }
      }
    }
  }
  const endings = campaign.events
    .filter(event => /-end-(true|dark|winter|bittersweet)$/.test(event.id))
    .map(event => event.id);
  return {
    quests: sortedUnique(campaign.quests.map(quest => quest.id)),
    events: sortedUnique(campaign.events.map(event => event.id)),
    choiceCases: sortedUnique(choiceCases),
    encounters: sortedUnique(encounters),
    repeatQuests: sortedUnique(campaign.quests.filter(quest => quest.repeat).map(quest => quest.id)),
    resetQuests: sortedUnique(resetQuests),
    resetSideQuests: sortedUnique(resetSideQuests),
    skipHandover: sortedUnique(skipHandover),
    endings: sortedUnique(endings),
    classes: sortedUnique(storyClasses.classes.map(entry => entry.id)),
  };
}

function emptySets(): CampaignCoverageSets {
  return {
    quests: [],
    events: [],
    choiceCases: [],
    encounters: [],
    repeatQuests: [],
    resetQuests: [],
    resetSideQuests: [],
    skipHandover: [],
    endings: [],
    classes: [],
  };
}

/** 台账观察只需要读取的最小状态面；真实 PlaythroughHarness 与规则单测替身都满足。 */
export interface CampaignCoverageObservationSource {
  session: {
    character?: { classId?: string } | null;
    hero?: { classId?: string } | null;
    campaign: QuestHarnessContent['campaign'];
    runtimeState: { completedEvents: readonly string[] };
    quests: ReadonlyMap<string, { status: string; cycle: number; completedCycles: number }>;
    storyWorld: {
      revision: number;
      captureState(): { flags: Iterable<string> };
      encounterStatuses(): ReadonlyMap<string, { status: string; definitionId?: string }>;
    };
    status(questId: string): string;
  };
  recordedChoices: readonly { script?: string; node?: string; choiceKey?: string; value: string }[];
}

export interface CampaignCoverageLedgerOptions {
  route: string;
  classId?: string;
}

export function mergeCampaignCoverageReports(
  reports: readonly CampaignCoverageReport[],
  route: string,
  stopReason: string,
): CampaignCoverageReport {
  if (reports.length === 0) {
    const expected = emptySets();
    const executed = emptySets();
    const counts = {} as CampaignCoverageReport['counts'];
    const diffs = {} as CampaignCoverageReport['diffs'];
    const missingWithReasons = {} as CampaignCoverageReport['missingWithReasons'];
    for (const category of CAMPAIGN_COVERAGE_CATEGORIES) {
      counts[category] = { expected: 0, executed: 0, missing: 0 };
      diffs[category] = { expected: 0, executed: 0, missing: [], unexpected: [], reasons: {} };
      missingWithReasons[category] = [];
    }
    return { route, stopReason, expectedIds: expected, executedIds: executed, counts, diffs, missingWithReasons, complete: true };
  }
  const expectedIds = reports[0]!.expectedIds;
  const executedIds = emptySets();
  for (const category of CAMPAIGN_COVERAGE_CATEGORIES) {
    const union = new Set<string>();
    for (const report of reports) for (const id of report.executedIds[category]) union.add(id);
    executedIds[category] = sortedUnique(union);
  }
  const counts = {} as CampaignCoverageReport['counts'];
  const diffs = {} as CampaignCoverageReport['diffs'];
  const missingWithReasons = {} as CampaignCoverageReport['missingWithReasons'];
  let complete = true;
  for (const category of CAMPAIGN_COVERAGE_CATEGORIES) {
    const expected = expectedIds[category];
    const executed = new Set(executedIds[category]);
    const expectedSet = new Set(expected);
    const missing = expected.filter(id => !executed.has(id));
    const unexpected = executedIds[category].filter(id => !expectedSet.has(id));
    const reasons: Record<string, string> = {};
    for (const id of missing) {
      reasons[id] = reports.map(report => report.diffs[category].reasons[id]).find(Boolean) ?? stopReason;
    }
    counts[category] = { expected: expected.length, executed: executedIds[category].length, missing: missing.length };
    diffs[category] = { expected: expected.length, executed: executedIds[category].length, missing, unexpected, reasons };
    missingWithReasons[category] = missing.map(id => ({ id, reason: reasons[id]! }));
    if (missing.length > 0 || unexpected.length > 0) complete = false;
  }
  return { route, stopReason, expectedIds, executedIds, counts, diffs, missingWithReasons, complete };
}

function scriptExitTargets(node: StoryNode): string[] {
  const exit = node.exit;
  if (exit.type === 'next') return [exit.target.node];
  if (exit.type === 'branch') return [exit.then.node, exit.otherwise.node];
  if (exit.type === 'choice') return Object.values(exit.cases).map(target => target.node);
  if (exit.type === 'call') return [exit.target.node, exit.then.node];
  if (exit.type === 'waitEncounter') return Object.values(exit.outcomes).map(target => target.node);
  return [];
}

/** 事件从 entry 到所有 end 出口的每条路径是否都必经该节点；必经节点的命令随事件完成必定执行。 */
function nodeUnavoidable(script: { entry: string; nodes: readonly StoryNode[] }, nodeId: string): boolean {
  if (!script.nodes.some(node => node.id === nodeId)) return false;
  const nodes = new Map(script.nodes.map(node => [node.id, node]));
  const ends = new Set(script.nodes.filter(node => node.exit.type === 'end').map(node => node.id));
  const seen = new Set<string>([script.entry]);
  const queue = [script.entry];
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (id === nodeId) continue;
    if (ends.has(id)) return false;
    const node = nodes.get(id);
    if (!node) continue;
    for (const next of scriptExitTargets(node)) {
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return true;
}

export class CampaignCoverageLedger {
  readonly expected: CampaignCoverageSets;
  readonly route: string;
  readonly ledgerClassId?: string;
  private readonly executedSets: Record<CampaignCoverageCategory, Set<string>>;
  private readonly resetCommandsByScript = new Map<string, string[]>();
  private readonly resetSideCommandsByScript = new Map<string, string[]>();
  private readonly skipHandoverByScript = new Map<string, { id: string; flags: string[]; questId: string }[]>();
  private readonly recordedChoiceIds = new Set<string>();
  private completedEvents = new Set<string>();
  private classId?: string;
  private worldSnapshotCache?: {
    revision: number;
    world: { flags: Iterable<string> };
  };

  constructor(content: QuestHarnessContent, options: CampaignCoverageLedgerOptions) {
    this.expected = expectedCampaignCoverage(content);
    this.route = options.route;
    this.ledgerClassId = options.classId;
    this.executedSets = {
      quests: new Set(),
      events: new Set(),
      choiceCases: new Set(),
      encounters: new Set(),
      repeatQuests: new Set(),
      resetQuests: new Set(),
      resetSideQuests: new Set(),
      skipHandover: new Set(),
      endings: new Set(),
      classes: new Set(),
    };
    this.indexCommandExecution(content);
    if (options.classId) this.recordClass(options.classId);
  }

  /** 按脚本节点索引 reset / reset-side / skipHandover；只有事件真正完成且节点必经时才记账。 */
  private indexCommandExecution(content: QuestHarnessContent): void {
    const push = (map: Map<string, string[]>, scriptId: string, id: string): void => {
      const list = map.get(scriptId) ?? [];
      if (!list.includes(id)) list.push(id);
      map.set(scriptId, list);
    };
    for (const id of this.expected.resetQuests) {
      const suffixAt = id.indexOf(RESET_COMMAND_SUFFIX);
      if (suffixAt < 0) continue;
      const ref = id.slice(0, suffixAt);
      const hashAt = ref.indexOf('#');
      if (hashAt < 0) continue;
      const scriptId = ref.slice(0, hashAt);
      const nodeId = ref.slice(hashAt + 1);
      const script = content.campaign.scripts[scriptId];
      if (!script || !nodeUnavoidable(script, nodeId)) continue;
      push(this.resetCommandsByScript, scriptId, id);
    }
    for (const id of this.expected.resetSideQuests) {
      const suffixAt = id.lastIndexOf(':reset-side-quests');
      if (suffixAt < 0) continue;
      const ref = id.slice(0, suffixAt);
      const hashAt = ref.indexOf('#');
      if (hashAt < 0) continue;
      const scriptId = ref.slice(0, hashAt);
      const nodeId = ref.slice(hashAt + 1);
      const script = content.campaign.scripts[scriptId];
      if (!script || !nodeUnavoidable(script, nodeId)) continue;
      push(this.resetSideCommandsByScript, scriptId, id);
    }
    for (const id of this.expected.skipHandover) {
      const suffixAt = id.indexOf(SKIP_HANDOVER_SUFFIX);
      if (suffixAt < 0) continue;
      const ref = id.slice(0, suffixAt);
      const hashAt = ref.indexOf('#');
      if (hashAt < 0) continue;
      const scriptId = ref.slice(0, hashAt);
      const nodeId = ref.slice(hashAt + 1);
      const script = content.campaign.scripts[scriptId];
      const node = script?.nodes.find(entry => entry.id === nodeId);
      if (!script || !node) continue;
      const flags = new Set<string>();
      let questId: string | undefined;
      for (const command of node.commands) {
        if (command.type === 'flag') flags.add(command.flag);
        if (command.type === 'world' && command.command.kind === 'flag') flags.add(command.command.id);
        if (command.type === 'quest' && command.command.type === 'script-complete') questId = command.command.quest;
      }
      if (!questId) continue;
      if (flags.size === 0 && !nodeUnavoidable(script, nodeId)) continue;
      const list = this.skipHandoverByScript.get(scriptId) ?? [];
      list.push({ id, flags: [...flags], questId });
      this.skipHandoverByScript.set(scriptId, list);
    }
  }

  private recordClass(id: string | undefined): void {
    if (!id) return;
    this.classId = id;
    this.executedSets.classes.add(id);
  }

  observe(harness: CampaignCoverageObservationSource, observation: CampaignCoverageObservation = {}): void {
    void observation;
    const session = harness.session;
    this.recordClass(
      session.character?.classId ?? session.hero?.classId ?? this.classId ?? this.ledgerClassId,
    );
    const worldRevision = session.storyWorld.revision;
    let world = this.worldSnapshotCache?.revision === worldRevision ? this.worldSnapshotCache.world : undefined;
    if (!world) {
      world = session.storyWorld.captureState();
      this.worldSnapshotCache = { revision: worldRevision, world };
    }
    const worldFlags = new Set(world.flags);
    const completedEvents = new Set(session.runtimeState.completedEvents);
    const newlyCompleted = [...completedEvents].filter(id => !this.completedEvents.has(id));
    for (const id of completedEvents) this.executedSets.events.add(id);
    for (const eventId of newlyCompleted) {
      const event = session.campaign.events.find(candidate => candidate.id === eventId);
      if (!event) continue;
      for (const id of this.resetCommandsByScript.get(event.script) ?? []) {
        this.executedSets.resetQuests.add(id);
      }
      for (const id of this.resetSideCommandsByScript.get(event.script) ?? []) {
        this.executedSets.resetSideQuests.add(id);
      }
      for (const skip of this.skipHandoverByScript.get(event.script) ?? []) {
        if (skip.flags.length > 0) {
          if (skip.flags.every(flag => worldFlags.has(flag))) this.executedSets.skipHandover.add(skip.id);
        } else if (session.status(skip.questId) === 'completed') {
          this.executedSets.skipHandover.add(skip.id);
        }
      }
    }
    this.completedEvents = completedEvents;

    for (const [id, progress] of session.quests) {
      if (['active', 'ready', 'completed'].includes(progress.status) || progress.completedCycles > 0) {
        this.executedSets.quests.add(id);
      }
      if (progress.completedCycles >= 2 && this.expected.repeatQuests.includes(id)) this.executedSets.repeatQuests.add(id);
    }

    for (const encounter of session.storyWorld.encounterStatuses().values()) {
      if (encounter.definitionId && encounter.status === 'won') this.executedSets.encounters.add(encounter.definitionId);
    }
    for (const choice of harness.recordedChoices) {
      if (!choice.choiceKey) continue;
      const id = choice.script && choice.node
        ? `${choice.script}#${choice.node}:${choice.choiceKey}:${choice.value}`
        : `${choice.script ?? ''}#${choice.node ?? ''}:${choice.choiceKey}:${choice.value}`;
      if (this.recordedChoiceIds.has(id)) continue;
      this.recordedChoiceIds.add(id);
      this.executedSets.choiceCases.add(id);
    }

    for (const id of completedEvents) {
      if (this.expected.endings.includes(id)) {
        this.executedSets.endings.add(id);
      }
    }
  }

  /** 合并其他真实运行（例如检查点重放分叉）观察到的 choiceCases，只记录实际选中的节点。 */
  recordChoiceCases(ids: readonly string[]): void {
    for (const id of ids) this.executedSets.choiceCases.add(id);
  }

  /** 合并另一个真实运行台账的实际执行集合；传 baseline 时只合并相对 baseline 新增的 delta。 */
  mergeExecuted(other: CampaignCoverageLedger, baseline?: CampaignCoverageLedger): void {
    const sets = other.executedSetsSnapshot();
    const baselineSets = baseline?.executedSetsSnapshot();
    for (const category of CAMPAIGN_COVERAGE_CATEGORIES) {
      const baselineCategory = baselineSets ? new Set(baselineSets[category]) : undefined;
      for (const id of sets[category]) {
        if (baselineCategory?.has(id)) continue;
        this.executedSets[category].add(id);
      }
    }
  }

  executedSetsSnapshot(): CampaignCoverageSets {
    const result = emptySets();
    for (const category of CAMPAIGN_COVERAGE_CATEGORIES) {
      result[category] = sortedUnique(this.executedSets[category]);
    }
    return result;
  }

  report(
    stopReason: string,
    reasonOverrides: Partial<Record<CampaignCoverageCategory, Record<string, string>>> = {},
  ): CampaignCoverageReport {
    const executedIds = this.executedSetsSnapshot();
    const counts = {} as CampaignCoverageReport['counts'];
    const diffs = {} as CampaignCoverageReport['diffs'];
    const missingWithReasons = {} as CampaignCoverageReport['missingWithReasons'];
    let complete = true;
    for (const category of CAMPAIGN_COVERAGE_CATEGORIES) {
      const expected = this.expected[category];
      const executed = new Set(executedIds[category]);
      const expectedSet = new Set(expected);
      const missing = expected.filter(id => !executed.has(id));
      const unexpected = executedIds[category].filter(id => !expectedSet.has(id));
      const reasons: Record<string, string> = {};
      for (const id of missing) {
        reasons[id] = reasonOverrides[category]?.[id] ?? this.defaultMissingReason(category, id, stopReason);
      }
      counts[category] = { expected: expected.length, executed: executedIds[category].length, missing: missing.length };
      diffs[category] = { expected: expected.length, executed: executedIds[category].length, missing, unexpected, reasons };
      missingWithReasons[category] = missing.map(id => ({ id, reason: reasons[id]! }));
      if (missing.length > 0 || unexpected.length > 0) complete = false;
    }
    return {
      route: this.route,
      ...(this.classId ? { classId: this.classId } : {}),
      stopReason,
      expectedIds: this.expected,
      executedIds,
      counts,
      diffs,
      missingWithReasons,
      complete,
    };
  }

  private defaultMissingReason(category: CampaignCoverageCategory, id: string, stopReason: string): string {
    switch (category) {
      case 'quests':
        return `路线 ${this.route} 未推进到此任务（停止原因：${stopReason}）`;
      case 'events':
        return `依赖事件或分支未在该路线触发（停止原因：${stopReason}）`;
      case 'choiceCases':
        return `该选择分支未在路线 ${this.route} 中选择（停止原因：${stopReason}）`;
      case 'encounters':
        return `遭遇战 ${id} 未在该路线触发或未获胜（停止原因：${stopReason}）`;
      case 'repeatQuests':
        return `可重复任务未完成第二周期（停止原因：${stopReason}）`;
      case 'resetQuests':
        return `reset 驱动的第二周期未在该路线执行（停止原因：${stopReason}）`;
      case 'resetSideQuests':
        return `reset-side-quests 命令未在该路线执行（停止原因：${stopReason}）`;
      case 'skipHandover':
        return `skipHandover 分支未在该路线选择（停止原因：${stopReason}）`;
      case 'endings':
        return `结局事件 ${id} 未在该路线到达（停止原因：${stopReason}）`;
      case 'classes':
        return `职业 ${id} 未在该路线运行（停止原因：${stopReason}）`;
    }
  }
}
