import type { QuestHarnessContent } from './quest-content.ts';
import type { PlaythroughHarness } from './playthrough-harness.ts';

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

export interface CampaignCoverageLedgerOptions {
  route: string;
  classId?: string;
}

/**
 * 运行期覆盖台账：每一步从真实 Session / 运行时日志读取实际执行记录，
 * 与 expectedCampaignCoverage 从内容推导的期望 ID 集做精确差集。
 */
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

export class CampaignCoverageLedger {
  readonly expected: CampaignCoverageSets;
  readonly route: string;
  readonly ledgerClassId?: string;
  private readonly executedSets: Record<CampaignCoverageCategory, Set<string>>;
  private readonly questStates = new Map<string, { status: string; cycle: number; completedCycles: number }>();
  private readonly sideQuestIds: Set<string>;
  private readonly resetCommandsByQuest = new Map<string, string[]>();
  private readonly skipHandoverIdsByFlag = new Map<string, string[]>();
  private readonly recordedChoiceIds = new Set<string>();
  private completedEvents = new Set<string>();
  private classId?: string;
  private worldSnapshotCache?: {
    revision: number;
    world: ReturnType<PlaythroughHarness['session']['storyWorld']['captureState']>;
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
    this.sideQuestIds = new Set(
      content.campaign.questGroups.filter(group => group.kind === 'side').flatMap(group => group.questIds),
    );
    for (const id of this.expected.resetQuests) {
      const quest = id.slice(id.indexOf(RESET_COMMAND_SUFFIX) + RESET_COMMAND_SUFFIX.length + 1);
      const list = this.resetCommandsByQuest.get(quest) ?? [];
      list.push(id);
      this.resetCommandsByQuest.set(quest, list);
    }
    if (options.classId) this.recordClass(options.classId);
    this.indexSkipHandover(content);
  }

  private indexSkipHandover(content: QuestHarnessContent): void {
    const eventForScript = new Map<string, string[]>();
    for (const event of content.campaign.events) {
      const list = eventForScript.get(event.script) ?? [];
      list.push(event.id);
      eventForScript.set(event.script, list);
    }
    for (const id of this.expected.skipHandover) {
      const scriptId = id.slice(0, id.indexOf('#'));
      const nodeId = id.slice(id.indexOf('#') + 1, id.indexOf(SKIP_HANDOVER_SUFFIX));
      const script = content.campaign.scripts[scriptId];
      const node = script?.nodes.find(entry => entry.id === nodeId);
      const flags = new Set<string>();
      for (const command of node?.commands ?? []) {
        if (command.type === 'flag') flags.add(command.flag);
        if (command.type === 'world' && command.command.kind === 'flag') flags.add(command.command.id);
      }
      if (flags.size === 0) {
        for (const eventId of eventForScript.get(scriptId) ?? []) flags.add(`\0event:${eventId}`);
      }
      for (const flag of flags) {
        const list = this.skipHandoverIdsByFlag.get(flag) ?? [];
        list.push(id);
        this.skipHandoverIdsByFlag.set(flag, list);
      }
    }
  }

  private recordClass(id: string | undefined): void {
    if (!id) return;
    this.classId = id;
    this.executedSets.classes.add(id);
  }

  observe(harness: PlaythroughHarness, observation: CampaignCoverageObservation = {}): void {
    void observation;
    const session = harness.session;
    this.recordClass(
      session.character?.classId ?? session.hero?.classId ?? this.classId ?? this.ledgerClassId,
    );
    const completedEvents = new Set(session.runtimeState.completedEvents);
    const newlyCompleted = [...completedEvents].filter(id => !this.completedEvents.has(id));
    for (const id of completedEvents) this.executedSets.events.add(id);
    for (const eventId of newlyCompleted) {
      const event = session.campaign.events.find(candidate => candidate.id === eventId);
      const script = event ? session.campaign.scripts[event.script] : undefined;
      for (const node of script?.nodes ?? []) {
        for (const command of node.commands) {
          if (command.type === 'quest' && command.command.type === 'reset-side-quests') {
            this.executedSets.resetSideQuests.add(`${event!.script}#${node.id}:reset-side-quests`);
          }
        }
      }
    }
    this.completedEvents = completedEvents;

    for (const [id, progress] of session.quests) {
      const previous = this.questStates.get(id);
      this.questStates.set(id, {
        status: progress.status,
        cycle: progress.cycle,
        completedCycles: progress.completedCycles,
      });
      if (['active', 'ready', 'completed'].includes(progress.status) || progress.completedCycles > 0) {
        this.executedSets.quests.add(id);
      }
      if (progress.completedCycles >= 2) this.executedSets.repeatQuests.add(id);
      if (previous && progress.cycle > previous.cycle) {
        for (const resetId of this.resetCommandsByQuest.get(id) ?? []) {
          this.executedSets.resetQuests.add(resetId);
        }
      }
      if (
        previous
        && ['active', 'ready'].includes(previous.status)
        && !['active', 'ready'].includes(progress.status)
        && this.sideQuestIds.has(id)
        && progress.completedCycles === previous.completedCycles
      ) {
        const resetIds = newlyCompleted
          .flatMap(eventId => {
            const event = session.campaign.events.find(candidate => candidate.id === eventId);
            const script = event ? session.campaign.scripts[event.script] : undefined;
            const found: string[] = [];
            for (const node of script?.nodes ?? []) {
              for (const command of node.commands) {
                if (command.type === 'quest' && command.command.type === 'reset-side-quests') {
                  found.push(`${event!.script}#${node.id}:reset-side-quests`);
                }
              }
            }
            return found;
          });
        for (const resetId of resetIds) this.executedSets.resetSideQuests.add(resetId);
      }
    }

    for (const encounter of session.storyWorld.encounterStatuses().values()) {
      if (encounter.definitionId) this.executedSets.encounters.add(encounter.definitionId);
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

    const worldRevision = session.storyWorld.revision;
    if (!this.worldSnapshotCache || this.worldSnapshotCache.revision !== worldRevision) {
      this.worldSnapshotCache = { revision: worldRevision, world: session.storyWorld.captureState() };
    }
    const world = this.worldSnapshotCache.world;
    const flags = new Set(world.flags);
    for (const flag of flags) {
      for (const id of this.skipHandoverIdsByFlag.get(flag) ?? []) this.executedSets.skipHandover.add(id);
    }
    for (const id of completedEvents) {
      for (const skipId of this.skipHandoverIdsByFlag.get(`\0event:${id}`) ?? []) {
        const questId = skipId.slice(skipId.lastIndexOf(':') + 1);
        if (session.status(questId) === 'completed') this.executedSets.skipHandover.add(skipId);
      }
      if (this.expected.endings.includes(id)) {
        this.executedSets.endings.add(id);
      }
    }
  }

  /** 合并其他真实运行（例如检查点重放分叉）观察到的 choiceCases，只记录实际选中的节点。 */
  recordChoiceCases(ids: readonly string[]): void {
    for (const id of ids) this.executedSets.choiceCases.add(id);
  }

  /** 合并另一个真实运行台账的实际执行集合（检查点分叉观察到的 flags/choices/events/quests 等）。 */
  mergeExecuted(other: CampaignCoverageLedger): void {
    const sets = other.executedSetsSnapshot();
    for (const category of CAMPAIGN_COVERAGE_CATEGORIES) {
      for (const id of sets[category]) this.executedSets[category].add(id);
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
      counts[category] = { expected: expected.length, executed: expected.length - missing.length, missing: missing.length };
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
