import type { PlaythroughAction, PlaythroughHarness, InteractOutcome } from './playthrough-harness.ts';
import type { QuestHarnessContent } from './quest-e2e-indexes.ts';
import type { CampaignCoverageReport } from './campaign-coverage.ts';
import {
  ORACLE_CODES,
  createPlaythroughOracle,
  type OracleCheckContext,
  type OracleCode,
  type OracleCoverageLedger,
  type OracleIssue,
  type OracleObservation,
} from './playthrough-oracle.ts';
import { observePlaythroughHarness, observeRuntimeEntities } from './playthrough-oracle-harness.ts';

export const INLINE_ORACLE_CODES = ['I-01', 'I-02', 'I-03', 'I-04', 'I-05', 'I-13'] as const;
export type InlineOracleCode = (typeof INLINE_ORACLE_CODES)[number];

/** 内联检查的必需观察表；调度器在运行检查前逐项核对，缺失即记观察缺失问题。 */
export const ORACLE_REQUIRED_OBSERVATIONS: Readonly<Record<InlineOracleCode, readonly string[]>> = {
  'I-01': ['content', 'mapId', 'state', 'runtimeEntities', 'player|state.location', 'path.target'],
  'I-02': ['content', 'mapId', 'state', 'runtimeEntities', 'player|state.location', 'interaction.targetEntityId', 'interaction.actualActionKind'],
  'I-03': ['content', 'mapId', 'state', 'runtimeEntities'],
  'I-04': ['content', 'mapId', 'state', 'combat.targetChanges|combat.defeat'],
  'I-05': ['content', 'mapId', 'state', 'chain'],
  'I-13': ['content', 'mapId', 'coverage'],
};

const STATIC_UNOBSERVED_REASONS: Readonly<Partial<Record<OracleCode, string>>> = {
  'I-06': '无头自动通关宿主没有真实 SceneSnapshot 与舞台绑定观测，由场景/舞台专项探针覆盖',
  'I-07': '无头自动通关宿主不逐帧观察待入场演员 stageHidden 显隐，由场景/舞台专项探针覆盖',
  'I-08': '无头自动通关宿主没有真实立绘/姿态/特效/音频资源加载与说话人舞台快照，由资源与场景专项探针覆盖',
  'I-09': '无头自动通关宿主没有真实逐帧走位与 story-walk-fallback 诊断，由走位专项探针覆盖',
  'I-10': '无头自动通关宿主没有 director.skip() 中途跳过播放对照，由跳过等价专项探针覆盖',
  'I-11': '无头自动通关宿主没有 Phaser 物理体 bodyEnabled 与演出释放后场景快照，由场景专项探针覆盖',
  'I-12': '无头自动通关宿主没有真实场景 rescuePlayer 与退出触发落点校验，由场景专项探针覆盖',
};

export interface OracleObservationGap {
  code: OracleCode;
  reason: string;
}

export interface CampaignOracleSummary {
  evaluated: Partial<Record<OracleCode, number>>;
  missing: Partial<Record<OracleCode, number>>;
  notApplicable: Partial<Record<OracleCode, number>>;
  unobserved: { code: OracleCode; reason: string }[];
  gaps: OracleObservationGap[];
  issues: number;
  coverageGate: boolean;
}

export interface OracleRuntimeProblem {
  kind: 'violation' | 'missing-observation';
  oracleCode: OracleCode;
  assertionCode: string;
  message: string;
  step: number;
  stepName?: string;
  actionIndex?: number;
  mapId?: string;
  x?: number;
  y?: number;
  questId?: string;
  eventId?: string;
}

export type OracleObservationSource = (
  harness: PlaythroughHarness,
  mapId?: string,
) => OracleObservation | undefined;

export interface OraclePlannerDecision {
  kind: string;
  key?: string;
  questId?: string;
  eventId?: string;
  enemyId?: string;
  source?: { id: string; map: string; x: number; y: number };
  selector?: {
    actor: string;
    characterId?: string;
    mapId?: string;
    preferredMaps?: readonly string[];
  };
  target?: string;
}

export interface OracleDecisionToken {
  step: number;
  decision: OraclePlannerDecision;
  actionStart: number;
  interaction?: {
    targetMap: string;
    preObservation?: OracleObservation;
    preObservationError?: string;
    outcome?: InteractOutcome;
    returnLocation?: { x: number; y: number };
  };
  weaken?: {
    enemyId: string;
    source: { id: string; map: string; x: number; y: number };
  };
  defeats: {
    questId: string;
    goalId?: string;
    enemyId: string;
    enemies: { key: string; enemyId: string; x: number; y: number; alive: boolean }[];
  }[];
  defeatObservation?: OracleObservation;
  defeatObservationError?: string;
}

interface IssueContext {
  step: number;
  stepName?: string;
  actionIndex?: number;
  mapId?: string;
  x?: number;
  y?: number;
  questId?: string;
  eventId?: string;
}

interface PendingInteraction {
  token: OracleDecisionToken;
  actionIndex: number;
}

export interface PlaythroughOracleRuntimeOptions {
  harness: PlaythroughHarness;
  content: QuestHarnessContent;
  coverageGate?: boolean;
  observationSource?: OracleObservationSource;
  onIssue: (problem: OracleRuntimeProblem) => void;
}

function oracleAssertionCode(code: OracleCode): string {
  const entry = ORACLE_CODES.find(candidate => candidate.code === code);
  return `${code}_${entry?.name ?? 'UNKNOWN'}`;
}

function defaultObservationSource(content: QuestHarnessContent): OracleObservationSource {
  return (harness, mapId) => {
    const currentMap = harness.session.storyWorld.currentLocation?.map ?? content.campaign.start.map;
    if (!mapId || mapId === currentMap) return observePlaythroughHarness(harness);
    const base = observePlaythroughHarness(harness);
    return {
      content: base.content,
      mapId,
      state: base.state,
      ...(base.playerActor !== undefined ? { playerActor: base.playerActor } : {}),
      runtimeEntities: observeRuntimeEntities(harness, mapId),
      unobserved: base.unobserved,
    };
  };
}

function stableStateSignature(harness: PlaythroughHarness): string {
  const session = harness.session;
  const location = session.storyWorld.currentLocation;
  return [
    location?.map ?? '',
    location?.x ?? -1,
    location?.y ?? -1,
    location?.facing ?? '',
    session.storyWorld.revision,
    session.questBook.version,
    session.questBook.stateVersion,
    session.runtimeRevision,
    session.runtimeState.sequence,
    session.runtimeState.completedEvents.length,
    session.runtimeState.runs.length,
    session.party?.activeRevision ?? 0,
    session.bag.revision,
    session.money,
    session.hero?.level ?? 1,
    session.chests.revision,
    session.legendaryWeapons.revision,
    session.restorationVersion,
    session.choiceWriteRevision,
    session.enemyRevision,
  ].join('|');
}

function isStable(harness: PlaythroughHarness): boolean {
  return harness.pendingPopup() === undefined
    && harness.director.busy === false
    && harness.ui.pending === null
    && harness.ui.choices === undefined;
}

function hasMapStart(observation: OracleObservation): boolean {
  return observation.player !== undefined
    || (observation.state.location?.map !== undefined && observation.state.location.map === observation.mapId);
}

function missingObservationFields(code: InlineOracleCode, observation: OracleObservation | undefined): string[] {
  if (!observation) return ['observation'];
  const fields: string[] = [];
  if (!observation.content) fields.push('content');
  if (!observation.mapId) fields.push('mapId');
  if (!observation.state) fields.push('state');
  switch (code) {
    case 'I-01':
      if (!observation.path?.target) fields.push('path.target');
      if (!observation.runtimeEntities) fields.push('runtimeEntities');
      if (!hasMapStart(observation)) fields.push('player/state.location');
      break;
    case 'I-02':
      if (!observation.runtimeEntities) fields.push('runtimeEntities');
      if (!hasMapStart(observation)) fields.push('player/state.location');
      if (!observation.interaction?.targetEntityId) fields.push('interaction.targetEntityId');
      if (!observation.interaction?.actualActionKind || observation.interaction.actualActionKind === 'paused-at-popup') {
        fields.push('interaction.actualActionKind');
      }
      break;
    case 'I-03':
      if (!observation.runtimeEntities) fields.push('runtimeEntities');
      break;
    case 'I-04': {
      const combat = observation.combat;
      if (!combat || ((combat.targetChanges?.length ?? 0) === 0 && combat.defeat === undefined)) {
        fields.push('combat.targetChanges|combat.defeat');
        break;
      }
      for (const probe of combat.targetChanges ?? []) {
        if (!Number.isFinite(probe.maxHealth) || !Number.isFinite(probe.beforeHealth) || !Number.isFinite(probe.afterHealth)) {
          fields.push('combat.targetChanges.health');
        }
        if (!probe.projectedEntities) fields.push('combat.targetChanges.projectedEntities');
      }
      if (combat.defeat !== undefined) {
        if (!observation.runtimeEntities) fields.push('runtimeEntities');
        if (!hasMapStart(observation)) fields.push('player/state.location');
      }
      break;
    }
    case 'I-05':
      if (!observation.chain) fields.push('chain');
      break;
    case 'I-13':
      if (!observation.coverage) fields.push('coverage');
      break;
  }
  return fields;
}

function translateChoiceCase(id: string): string {
  const hash = id.indexOf('#');
  if (hash < 0) return id;
  const rest = id.slice(hash + 1);
  const firstColon = rest.indexOf(':');
  const lastColon = rest.lastIndexOf(':');
  if (firstColon < 0 || lastColon <= firstColon) return id;
  return `${id.slice(0, hash)}/${rest.slice(0, firstColon)}:${rest.slice(firstColon + 1, lastColon)}=${rest.slice(lastColon + 1)}`;
}

function translateSkipHandover(id: string): string {
  const hash = id.indexOf('#');
  const marker = ':skipHandover:';
  if (hash < 0) return id;
  const rest = id.slice(hash + 1);
  const at = rest.indexOf(marker);
  if (at < 0) return id;
  return `${id.slice(0, hash)}/${rest.slice(0, at)}:${rest.slice(at + marker.length)}`;
}

/** 把规划器覆盖台账的实际执行集合翻译成断言器独立命名空间；不做任何缺失补齐。 */
export function oracleCoverageFromReport(report: Pick<CampaignCoverageReport, 'executedIds'>): OracleCoverageLedger {
  const executed = report.executedIds;
  return {
    quests: [...executed.quests],
    events: [...executed.events],
    choiceCases: executed.choiceCases.map(translateChoiceCase),
    encounters: [...executed.encounters],
    repeats: [...executed.repeatQuests],
    resets: [
      ...executed.resetQuests.map(id => id.replace('#', '/')),
      ...executed.resetSideQuests.map(id => id.replace('#', '/')),
    ],
    skipHandover: executed.skipHandover.map(translateSkipHandover),
    endings: [...executed.endings],
    classes: [...executed.classes],
  };
}

export class PlaythroughOracleRuntime {
  private readonly harness: PlaythroughHarness;
  private readonly content: QuestHarnessContent;
  private readonly oracle = createPlaythroughOracle();
  private readonly observationSource: OracleObservationSource;
  private readonly onIssue: (problem: OracleRuntimeProblem) => void;
  private readonly coverageGate: boolean;
  private readonly evaluated: Partial<Record<OracleCode, number>> = {};
  private readonly missing: Partial<Record<OracleCode, number>> = {};
  private readonly notApplicable: Partial<Record<OracleCode, number>> = {};
  private readonly gaps = new Map<string, OracleObservationGap>();
  private readonly emittedKeys = new Set<string>();
  private emittedIssueCount = 0;
  private activeToken?: OracleDecisionToken;
  private pendingInteractions: PendingInteraction[] = [];
  private stableCache?: { signature: string; observation?: OracleObservation };
  private seenCompletedEvents = new Set<string>();
  private seenCompletedQuests = new Map<string, number>();
  private seenInitialized = false;
  private lastCompletion?: { kind: 'quest' | 'event'; id: string; mapId?: string; questId?: string };
  private crossMapInteractions = 0;
  private observedDefeatAttempts = 0;

  constructor(options: PlaythroughOracleRuntimeOptions) {
    this.harness = options.harness;
    this.content = options.content;
    this.coverageGate = options.coverageGate ?? false;
    this.observationSource = options.observationSource ?? defaultObservationSource(options.content);
    this.onIssue = options.onIssue;
  }

  beginDecision(decision: OraclePlannerDecision, step: number): OracleDecisionToken {
    const token: OracleDecisionToken = {
      step,
      decision,
      actionStart: this.harness.actions.length,
      defeats: [],
    };
    if (decision.kind === 'interact' && decision.selector) {
      const targetMap = decision.selector.mapId ?? this.harness.currentLocation?.map ?? this.content.campaign.start.map;
      const observation = this.captureObservation(targetMap);
      token.interaction = {
        targetMap,
        ...(observation.observation ? { preObservation: observation.observation } : {}),
        ...(observation.error ? { preObservationError: observation.error } : {}),
      };
    }
    if (decision.kind === 'weaken-enemy' && decision.enemyId && decision.source) {
      token.weaken = {
        enemyId: decision.enemyId,
        source: { ...decision.source },
      };
    }
    if (decision.kind === 'fight-enemy' || decision.kind === 'win-encounter') {
      const pre = this.peekObservation();
      if (pre) {
        token.defeatObservation = pre;
        token.defeats = this.collectDefeatObservations(pre, decision);
        if (token.defeats.length > 0) this.observedDefeatAttempts += token.defeats.length;
      } else {
        const captured = this.captureObservation();
        if (captured.observation) {
          token.defeatObservation = captured.observation;
          token.defeats = this.collectDefeatObservations(captured.observation, decision);
          if (token.defeats.length > 0) this.observedDefeatAttempts += token.defeats.length;
        } else {
          token.defeatObservationError = captured.error ?? '观察来源未返回当前地图观测';
        }
      }
    }
    this.activeToken = token;
    return token;
  }

  noteInteractOutcome(outcome: InteractOutcome): void {
    const interaction = this.activeToken?.interaction;
    if (!interaction) return;
    interaction.outcome = outcome;
    const location = this.harness.currentLocation;
    if (location && location.map === outcome.mapId) {
      interaction.returnLocation = { x: location.x, y: location.y };
    }
  }

  finishDecision(token: OracleDecisionToken, options: { error?: unknown } = {}): void {
    if (this.activeToken === token) this.activeToken = undefined;
    if (token.interaction) this.finishInteraction(token, options.error);
    if (token.weaken) this.evaluateWeaken(token, options.error);
    if (token.defeats.length > 0) this.evaluateDefeats(token);
    this.afterBoundary(token.step);
  }

  afterBoundary(step: number): void {
    this.flushPendingInteractions();
    if (!isStable(this.harness)) return;
    const signature = stableStateSignature(this.harness);
    if (this.stableCache?.signature === signature) return;
    const captured = this.captureObservation();
    if (!captured.observation) {
      this.stableCache = { signature };
      const context = this.contextFor(step, {});
      this.reportMissing('I-03', captured.error ?? '观察来源未返回稳定状态观测', context);
      return;
    }
    const observation = captured.observation;
    this.stableCache = { signature, observation };
    this.evaluateStableProjection(observation, step, tokenStepName(undefined, 'stable'));
    this.detectAndEvaluateCompletions(observation, step);
  }

  finishRun(options: {
    step: number;
    coverage?: CampaignCoverageReport;
    stopReason: string;
  }): { summary: CampaignOracleSummary; hasProblems: boolean } {
    for (const pending of [...this.pendingInteractions]) {
      const action = this.harness.actions[pending.actionIndex];
      const actionKind = readFinalizedActionKind(action);
      if (actionKind !== undefined) {
        this.evaluateInteraction(pending.token, action, actionKind);
      } else {
        const context = this.interactionContext(pending.token, pending.actionIndex);
        this.reportMissing(
          'I-02',
          action?.error !== undefined
            ? '交互动作失败，未得到 finalized actionKind'
            : '交互动作停在弹窗/未完成，缺少 finalized actionKind（不能把 paused-at-popup 当动作类型）',
          context,
        );
      }
    }
    this.pendingInteractions = [];
    this.afterBoundary(options.step);
    let finalObservation = this.peekObservation();
    if (!finalObservation) {
      const captured = this.captureObservation();
      finalObservation = captured.observation;
      if (finalObservation) this.stableCache = { signature: stableStateSignature(this.harness), observation: finalObservation };
    }
    this.evaluateChainAtEnd(finalObservation, options.step, options.stopReason);
    if (this.coverageGate) {
      this.evaluateCoverage(finalObservation, options.step, options.coverage);
    }
    if (this.crossMapInteractions > 0) {
      this.addGap('I-01', `I-01：${this.crossMapInteractions} 次跨图交互只核对目标地图内从真实交互落脚格出发的路径，无头宿主没有真实 ExitTrigger 行走与跨图轨迹`);
    }
    this.addGap('I-02', 'I-02：无头宿主不暴露实际选中格探针与头顶任务图标，只核对可达交互格独立优先级与 finalized 动作类型');
    this.addGap('I-03', 'I-03：无头宿主没有宝箱渐隐状态，state.fadingEntityIds 标为未观测');
    this.addGap('I-04', `I-04：winEncounter/fightEnemy 战斗目标可达性只在目标位于当前地图时观测（已发起 ${this.observedDefeatAttempts} 次目标观测），跨图 fightEnemy 内部 travel 前缀未观测`);
    const summary = this.buildSummary();
    return { summary, hasProblems: summary.issues > 0 };
  }

  private finishInteraction(token: OracleDecisionToken, error: unknown): void {
    const interaction = token.interaction;
    if (!interaction) return;
    if (error !== undefined) {
      const context = this.interactionContext(token, token.actionStart);
      this.reportMissing('I-01', `交互动作失败，缺少真实命中目标观测：${error instanceof Error ? error.message : String(error)}`, context);
      this.reportMissing('I-02', `交互动作失败，缺少真实命中目标与 finalized actionKind：${error instanceof Error ? error.message : String(error)}`, context);
      return;
    }
    const action = this.harness.actions[token.actionStart];
    const outcome = interaction.outcome;
    const actionKind = readFinalizedActionKind(action);
    if (!interaction.preObservation || interaction.preObservationError) {
      const context = this.interactionContext(token, token.actionStart);
      this.reportMissing('I-01', interaction.preObservationError ?? '交互前目标地图观测缺失', context);
      this.reportMissing('I-02', interaction.preObservationError ?? '交互前目标地图观测缺失', context);
      return;
    }
    const entityId = typeof action?.result?.entityId === 'string'
      ? action.result.entityId
      : outcome?.entityId;
    const actualMap = typeof action?.result?.map === 'string'
      ? action.result.map
      : outcome?.mapId;
    if (!entityId || !actualMap) {
      const context = this.interactionContext(token, token.actionStart);
      this.reportMissing('I-01', '交互动作没有返回真实命中的 entityId/mapId', context);
      this.reportMissing('I-02', '交互动作没有返回真实命中的 entityId/mapId', context);
      return;
    }
    if (actualMap !== interaction.targetMap) {
      const context = this.interactionContext(token, token.actionStart);
      this.reportMissing('I-01', `交互前只观测了 ${interaction.targetMap}，实际命中在 ${actualMap}`, context);
      this.reportMissing('I-02', `交互前只观测了 ${interaction.targetMap}，实际命中在 ${actualMap}`, context);
      return;
    }
    const baseObservation = this.withObservedStart(interaction.preObservation, interaction, actualMap);
    this.evaluateInteractionPath(token, baseObservation, entityId, action);
    if (actionKind !== undefined) {
      this.evaluateInteraction(token, action, actionKind);
      return;
    }
    if (action?.result?.pausedAtPopup !== undefined) {
      this.pendingInteractions.push({ token, actionIndex: token.actionStart });
      return;
    }
    if (action?.error !== undefined) {
      const context = this.interactionContext(token, token.actionStart);
      this.reportMissing('I-02', `交互动作失败，缺少 finalized actionKind：${action.error}`, context);
      return;
    }
    this.pendingInteractions.push({ token, actionIndex: token.actionStart });
  }

  private withObservedStart(
    observation: OracleObservation,
    interaction: NonNullable<OracleDecisionToken['interaction']>,
    actualMap: string,
  ): OracleObservation {
    if (observation.mapId === actualMap && observation.player !== undefined) return observation;
    if (interaction.returnLocation) {
      return {
        ...observation,
        mapId: actualMap,
        player: { ...interaction.returnLocation },
      };
    }
    return { ...observation, mapId: actualMap };
  }

  private evaluateInteractionPath(
    token: OracleDecisionToken,
    observation: OracleObservation,
    entityId: string,
    action: PlaythroughAction | undefined,
  ): void {
    const crossMap = observation.state.location?.map !== undefined
      && observation.state.location.map !== observation.mapId;
    if (crossMap) this.crossMapInteractions += 1;
    const context = this.interactionContext(token, action?.index ?? token.actionStart);
    const pathObservation: OracleObservation = {
      ...observation,
      path: {
        target: { kind: 'interaction', entityId },
      },
    };
    this.evaluateWithRequired('I-01', pathObservation, context);
  }

  private evaluateInteraction(
    token: OracleDecisionToken,
    action: PlaythroughAction | undefined,
    actionKind: string,
  ): void {
    const interaction = token.interaction;
    if (!interaction) return;
    if (actionKind === 'paused-at-popup') {
      const context = this.interactionContext(token, action?.index ?? token.actionStart);
      this.reportMissing('I-02', 'finalized 结果仍是 paused-at-popup，不能当作实际交互动作类型', context);
      return;
    }
    const entityId = typeof action?.result?.entityId === 'string'
      ? action.result.entityId
      : interaction.outcome?.entityId;
    const actualMap = typeof action?.result?.map === 'string'
      ? action.result.map
      : interaction.outcome?.mapId;
    if (!interaction.preObservation || !entityId || !actualMap) {
      const context = this.interactionContext(token, action?.index ?? token.actionStart);
      this.reportMissing('I-02', '缺少交互前目标地图观测、真实命中 entityId 或实际地图', context);
      return;
    }
    if (actualMap !== interaction.targetMap) {
      const context = this.interactionContext(token, action?.index ?? token.actionStart);
      this.reportMissing('I-02', `交互前只观测了 ${interaction.targetMap}，实际命中在 ${actualMap}`, context);
      return;
    }
    const baseObservation = this.withObservedStart(interaction.preObservation, interaction, actualMap);
    const context = this.interactionContext(token, action?.index ?? token.actionStart);
    const observation: OracleObservation = {
      ...baseObservation,
      interaction: {
        targetEntityId: entityId,
        actualActionKind: actionKind,
      },
    };
    this.evaluateWithRequired('I-02', observation, context);
  }

  private evaluateWeaken(token: OracleDecisionToken, error: unknown): void {
    const weaken = token.weaken;
    if (!weaken) return;
    const action = this.harness.actions.slice(token.actionStart).find(entry => entry.kind === 'weaken-enemy')
      ?? this.harness.actions[token.actionStart];
    const context = this.contextFor(token.step, {
      stepName: tokenStepName(token.decision, 'weaken'),
      actionIndex: action?.index ?? token.actionStart,
      mapId: weaken.source.map,
      x: weaken.source.x,
      y: weaken.source.y,
      ...(token.decision.questId !== undefined ? { questId: token.decision.questId } : {}),
    });
    if (error !== undefined || action?.error !== undefined) {
      const reason = error instanceof Error ? error.message : action?.error ?? String(error);
      this.reportMissing('I-04', `削弱动作失败，缺少真实血线前后与投影结果：${reason}`, context);
      return;
    }
    const result = action?.result;
    const maxHealth = result?.maxHealth;
    const beforeHealth = result?.beforeHealth;
    const afterHealth = result?.afterHealth;
    if (typeof maxHealth !== 'number' || typeof beforeHealth !== 'number' || typeof afterHealth !== 'number'
      || !Number.isFinite(maxHealth) || !Number.isFinite(beforeHealth) || !Number.isFinite(afterHealth)) {
      this.reportMissing('I-04', 'weaken-enemy 的 finalized 结果缺少真实 maxHealth/beforeHealth/afterHealth', context);
      return;
    }
    const captured = this.captureObservation(weaken.source.map);
    if (!captured.observation) {
      this.reportMissing('I-04', captured.error ?? '削弱后未能观察目标地图可见实体投影', context);
      return;
    }
    const observation = captured.observation;
    const applicable = this.content.campaign.quests.some(quest =>
      observation.state.quests[quest.id] === 'active'
      && quest.targetChanges?.some(change => change.enemyId === weaken.enemyId));
    if (!applicable) {
      this.countNotApplicable('I-04');
      return;
    }
    const combatObservation: OracleObservation = {
      ...observation,
      combat: {
        targetChanges: [{
          enemyId: weaken.enemyId,
          sourceKey: weaken.source.id,
          maxHealth,
          beforeHealth,
          afterHealth,
          projectionCompleted: true,
          projectedEntities: observation.runtimeEntities ?? [],
        }],
      },
    };
    this.evaluateWithRequired('I-04', combatObservation, context);
  }

  private collectDefeatObservations(
    observation: OracleObservation,
    decision: OraclePlannerDecision,
  ): OracleDecisionToken['defeats'] {
    const result: OracleDecisionToken['defeats'] = [];
    if (observation.mapId === undefined) return result;
    const activeQuests = this.content.campaign.quests.filter(quest =>
      observation.state.quests[quest.id] === 'active');
    const session = this.harness.session;
    if (decision.kind === 'win-encounter') {
      const target = decision.target;
      if (!target) return result;
      const encounters = observation.state.activeEncounters.filter(encounter =>
        encounter.map === observation.mapId
        && (encounter.definitionId === target || encounter.id === target || encounter.id.endsWith(`:${target}`)));
      for (const encounter of encounters) {
        for (const spawn of encounter.spawns ?? []) {
          for (const quest of activeQuests) {
            const goal = quest.goals.find(entry => entry.kind === 'defeat' && entry.target === spawn.enemyId);
            if (!goal) continue;
            result.push({
              questId: quest.id,
              goalId: goal.id,
              enemyId: spawn.enemyId,
              enemies: (encounter.spawns ?? [])
                .filter(entry => entry.enemyId === spawn.enemyId)
                .map(entry => ({
                  key: entry.id,
                  enemyId: entry.enemyId,
                  x: entry.x,
                  y: entry.y,
                  alive: session.enemyVitals(entry.id).deadUntil === undefined,
                })),
            });
          }
        }
      }
      return dedupeDefeats(result);
    }
    if (decision.kind === 'fight-enemy' && decision.enemyId) {
      const enemyId = decision.enemyId;
      const map = this.content.maps.get(observation.mapId);
      if (!map) return result;
      const spawns: { key: string; enemyId: string; x: number; y: number; alive: boolean }[] = [];
      for (const spawn of map.enemySpawns ?? []) {
        if (spawn.enemyId !== enemyId) continue;
        spawns.push({
          key: spawn.id,
          enemyId,
          x: spawn.x,
          y: spawn.y,
          alive: session.enemyVitals(spawn.id).deadUntil === undefined,
        });
      }
      for (const placement of this.content.campaign.enemyPlacements ?? []) {
        if (placement.map !== observation.mapId || placement.enemyId !== enemyId) continue;
        spawns.push({
          key: placement.id,
          enemyId,
          x: placement.x,
          y: placement.y,
          alive: session.enemyVitals(placement.id).deadUntil === undefined,
        });
      }
      for (const spawn of session.storyWorld.enemySpawns(observation.mapId)) {
        if (spawn.enemyId !== enemyId) continue;
        spawns.push({
          key: spawn.id,
          enemyId,
          x: spawn.x,
          y: spawn.y,
          alive: session.enemyVitals(spawn.id).deadUntil === undefined,
        });
      }
      for (const encounter of observation.state.activeEncounters) {
        if (encounter.map !== observation.mapId) continue;
        for (const spawn of encounter.spawns ?? []) {
          if (spawn.enemyId !== enemyId) continue;
          const key = spawn.id ?? `${encounter.id}:${spawn.enemyId}`;
          spawns.push({
            key,
            enemyId,
            x: spawn.x,
            y: spawn.y,
            alive: session.enemyVitals(key).deadUntil === undefined,
          });
        }
      }
      if (spawns.length === 0) return result;
      const uniqueSpawns = [...new Map(spawns.map(spawn => [spawn.key, spawn])).values()];
      for (const quest of activeQuests) {
        const goal = quest.goals.find(entry => entry.kind === 'defeat' && entry.target === enemyId);
        if (!goal) continue;
        result.push({
          questId: quest.id,
          goalId: goal.id,
          enemyId,
          enemies: uniqueSpawns,
        });
      }
    }
    return dedupeDefeats(result);
  }

  private evaluateDefeats(token: OracleDecisionToken): void {
    const base = token.defeatObservation;
    if (!base) {
      const context = this.contextFor(token.step, {
        stepName: tokenStepName(token.decision, 'defeat'),
        actionIndex: token.actionStart,
      });
      this.reportMissing('I-04', token.defeatObservationError ?? '战斗前未能观察当前地图目标怪', context);
      return;
    }
    for (const defeat of token.defeats) {
      const context = this.contextFor(token.step, {
        stepName: tokenStepName(token.decision, 'defeat'),
        actionIndex: token.actionStart,
        mapId: base.mapId,
        ...(base.player ? { x: base.player.x, y: base.player.y } : {}),
        questId: defeat.questId,
      });
      const observation: OracleObservation = {
        ...base,
        combat: {
          defeat: {
            questId: defeat.questId,
            ...(defeat.goalId !== undefined ? { goalId: defeat.goalId } : {}),
            enemyId: defeat.enemyId,
            enemies: defeat.enemies,
          },
        },
      };
      this.evaluateWithRequired('I-04', observation, context);
    }
  }

  private flushPendingInteractions(): void {
    if (this.pendingInteractions.length === 0) return;
    const remaining: PendingInteraction[] = [];
    for (const pending of this.pendingInteractions) {
      const action = this.harness.actions[pending.actionIndex];
      const actionKind = readFinalizedActionKind(action);
      if (actionKind !== undefined) {
        this.evaluateInteraction(pending.token, action, actionKind);
      } else if (action?.error !== undefined) {
        const context = this.interactionContext(pending.token, pending.actionIndex);
        this.reportMissing('I-02', `交互动作失败，缺少 finalized actionKind：${action.error}`, context);
      } else {
        remaining.push(pending);
      }
    }
    this.pendingInteractions = remaining;
  }

  private evaluateStableProjection(observation: OracleObservation, step: number, stepName: string): void {
    const context = this.contextFor(step, { stepName, mapId: observation.mapId });
    this.evaluateWithRequired('I-03', observation, context);
  }

  private detectAndEvaluateCompletions(observation: OracleObservation, step: number): void {
    const state = observation.state;
    const completedEvents = new Set(state.completedEvents);
    const completedQuests = new Map(
      Object.entries(state.quests)
        .filter(([, status]) => status === 'completed')
        .map(([id]) => [id, Math.max(1, state.questCompletedCycles?.[id] ?? 1)] as const),
    );
    if (!this.seenInitialized) {
      this.seenInitialized = true;
      for (const id of completedEvents) this.seenCompletedEvents.add(id);
      for (const [id, cycle] of completedQuests) this.seenCompletedQuests.set(id, cycle);
      return;
    }
    const newEvents = [...completedEvents].filter(id => !this.seenCompletedEvents.has(id));
    const newQuests = [...completedQuests]
      .filter(([id, cycle]) => (this.seenCompletedQuests.get(id) ?? 0) < cycle)
      .map(([id]) => id);
    for (const id of completedEvents) this.seenCompletedEvents.add(id);
    for (const [id, cycle] of completedQuests) {
      if ((this.seenCompletedQuests.get(id) ?? 0) < cycle) this.seenCompletedQuests.set(id, cycle);
    }
    if (newEvents.length === 0 && newQuests.length === 0) return;
    const lastEvent = newEvents.at(-1);
    const lastQuest = newQuests.at(-1);
    this.lastCompletion = lastEvent !== undefined
      ? { kind: 'event', id: lastEvent, mapId: observation.mapId }
      : lastQuest !== undefined
        ? { kind: 'quest', id: lastQuest, mapId: observation.mapId, questId: lastQuest }
        : undefined;
    this.evaluateChainLiveness(observation, step, tokenStepName(undefined, 'completion'));
  }

  private evaluateChainAtEnd(
    observation: OracleObservation | undefined,
    step: number,
    stopReason: string,
  ): void {
    const context = this.contextFor(step, {
      stepName: `route-end:${stopReason.slice(0, 80)}`,
      ...(observation?.mapId !== undefined ? { mapId: observation.mapId } : {}),
    });
    if (!observation) {
      this.reportMissing('I-05', '路线结束时缺少最终稳定观测', context);
      return;
    }
    this.evaluateChainLiveness(observation, step, context.stepName ?? 'route-end');
  }

  private evaluateChainLiveness(observation: OracleObservation, step: number, stepName: string): void {
    const context = this.contextFor(step, {
      stepName,
      mapId: observation.mapId,
      ...(observation.player ? { x: observation.player.x, y: observation.player.y } : {}),
    });
    const chainObservation: OracleObservation = {
      ...observation,
      chain: {
        ...(this.lastCompletion ? { lastCompletion: this.lastCompletion } : {}),
      },
    };
    this.evaluateWithRequired('I-05', chainObservation, context);
  }

  private evaluateCoverage(
    observation: OracleObservation | undefined,
    step: number,
    report: CampaignCoverageReport | undefined,
  ): void {
    const context = this.contextFor(step, {
      stepName: 'route-end:coverage-gate',
      ...(observation?.mapId !== undefined ? { mapId: observation.mapId } : {}),
    });
    if (!report) {
      this.reportMissing('I-13', '声明覆盖门禁但路线结束缺少覆盖台账', context);
      return;
    }
    if (!observation) {
      this.reportMissing('I-13', '声明覆盖门禁但路线结束缺少观测上下文', context);
      return;
    }
    const observationWithCoverage: OracleObservation = {
      ...observation,
      coverage: oracleCoverageFromReport(report),
    };
    this.evaluateWithRequired('I-13', observationWithCoverage, context, { requireCoverage: true });
  }

  private evaluateWithRequired(
    code: InlineOracleCode,
    observation: OracleObservation,
    context: IssueContext,
    extra: Partial<OracleCheckContext> = {},
  ): void {
    const missingFields = missingObservationFields(code, observation);
    if (missingFields.length > 0) {
      this.reportMissing(code, `必需观察字段缺失：${missingFields.join('、')}`, context);
      return;
    }
    this.evaluated[code] = (this.evaluated[code] ?? 0) + 1;
    const checkContext: OracleCheckContext = {
      observation,
      ...(context.stepName !== undefined ? { stepName: context.stepName } : {}),
      ...(this.harness.pendingPopup() !== undefined ? { pendingPopup: this.harness.pendingPopup() } : {}),
      ...extra,
    };
    const issues = this.oracle.evaluateCode(code, checkContext);
    this.recordIssues(code, issues, context, observation);
  }

  private recordIssues(
    code: OracleCode,
    issues: readonly OracleIssue[],
    context: IssueContext,
    observation: OracleObservation,
  ): void {
    for (const issue of issues) {
      const mapId = issue.mapId ?? context.mapId ?? observation.mapId;
      const x = issue.x ?? context.x ?? observation.player?.x;
      const y = issue.y ?? context.y ?? observation.player?.y;
      this.emitProblem({
        kind: 'violation',
        oracleCode: code,
        assertionCode: oracleAssertionCode(code),
        message: `[${code}] ${issue.message}`,
        step: context.step,
        ...(issue.step ?? context.stepName ? { stepName: issue.step ?? context.stepName } : {}),
        ...(context.actionIndex !== undefined ? { actionIndex: context.actionIndex } : {}),
        ...(mapId !== undefined ? { mapId } : {}),
        ...(x !== undefined ? { x } : {}),
        ...(y !== undefined ? { y } : {}),
        ...(context.questId !== undefined ? { questId: context.questId } : {}),
        ...(context.eventId !== undefined ? { eventId: context.eventId } : {}),
      });
    }
  }

  private reportMissing(code: InlineOracleCode, reason: string, context: IssueContext): void {
    this.missing[code] = (this.missing[code] ?? 0) + 1;
    this.emitProblem({
      kind: 'missing-observation',
      oracleCode: code,
      assertionCode: oracleAssertionCode(code),
      message: `观测缺失（${code}）：${reason}`,
      step: context.step,
      ...(context.stepName !== undefined ? { stepName: context.stepName } : {}),
      ...(context.actionIndex !== undefined ? { actionIndex: context.actionIndex } : {}),
      ...(context.mapId !== undefined ? { mapId: context.mapId } : {}),
      ...(context.x !== undefined ? { x: context.x } : {}),
      ...(context.y !== undefined ? { y: context.y } : {}),
      ...(context.questId !== undefined ? { questId: context.questId } : {}),
      ...(context.eventId !== undefined ? { eventId: context.eventId } : {}),
    });
  }

  private emitProblem(problem: OracleRuntimeProblem): void {
    const key = [
      problem.kind,
      problem.oracleCode,
      problem.message,
      problem.mapId ?? '',
      problem.x ?? '',
      problem.y ?? '',
    ].join('|');
    if (this.emittedKeys.has(key)) return;
    this.emittedKeys.add(key);
    this.emittedIssueCount += 1;
    this.onIssue(problem);
  }

  private countNotApplicable(code: OracleCode): void {
    this.notApplicable[code] = (this.notApplicable[code] ?? 0) + 1;
  }

  private addGap(code: OracleCode, reason: string): void {
    if (!this.gaps.has(code)) this.gaps.set(code, { code, reason });
  }

  private captureObservation(mapId?: string): { observation?: OracleObservation; error?: string } {
    try {
      const observation = this.observationSource(this.harness, mapId);
      if (!observation) return { error: '观察来源未返回观测' };
      return { observation };
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
  }

  private peekObservation(): OracleObservation | undefined {
    const signature = stableStateSignature(this.harness);
    return this.stableCache?.signature === signature ? this.stableCache.observation : undefined;
  }

  private interactionContext(token: OracleDecisionToken, actionIndex: number): IssueContext {
    const interaction = token.interaction;
    return this.contextFor(token.step, {
      stepName: tokenStepName(token.decision, 'interact'),
      actionIndex,
      ...(interaction?.targetMap !== undefined ? { mapId: interaction.targetMap } : {}),
      ...(interaction?.preObservation?.player ? {
        x: interaction.preObservation.player.x,
        y: interaction.preObservation.player.y,
      } : {}),
      ...(token.decision.questId !== undefined ? { questId: token.decision.questId } : {}),
    });
  }

  private contextFor(step: number, fields: Partial<Omit<IssueContext, 'step'>>): IssueContext {
    const location = this.harness.currentLocation;
    return {
      step,
      ...(fields.stepName !== undefined ? { stepName: fields.stepName } : {}),
      ...(fields.actionIndex !== undefined ? { actionIndex: fields.actionIndex } : {}),
      ...(fields.mapId !== undefined ? { mapId: fields.mapId } : location ? { mapId: location.map } : {}),
      ...(fields.x !== undefined ? { x: fields.x } : location ? { x: location.x } : {}),
      ...(fields.y !== undefined ? { y: fields.y } : location ? { y: location.y } : {}),
      ...(fields.questId !== undefined ? { questId: fields.questId } : {}),
      ...(fields.eventId !== undefined ? { eventId: fields.eventId } : {}),
    };
  }

  private buildSummary(): CampaignOracleSummary {
    const unobserved: { code: OracleCode; reason: string }[] = [];
    for (const entry of ORACLE_CODES) {
      const code = entry.code;
      const isInline = (INLINE_ORACLE_CODES as readonly string[]).includes(code);
      if (!isInline) {
        unobserved.push({ code, reason: STATIC_UNOBSERVED_REASONS[code] ?? '未接入内联自动通关观测，交由专项探针覆盖' });
        continue;
      }
      if (code === 'I-13' && !this.coverageGate) {
        unobserved.push({ code, reason: '未声明覆盖门禁；仅在显式覆盖门禁的全量运行结束时核对' });
        continue;
      }
      if ((this.evaluated[code] ?? 0) === 0) {
        const notApplicable = this.notApplicable[code] ?? 0;
        unobserved.push({
          code,
          reason: notApplicable > 0
            ? `本路线有 ${notApplicable} 次观测边界不适用，未形成可评估观测`
            : '本路线未触发该检查的观测边界，未在内联自动通关中验证',
        });
      }
    }
    return {
      evaluated: { ...this.evaluated },
      missing: { ...this.missing },
      notApplicable: { ...this.notApplicable },
      unobserved,
      gaps: [...this.gaps.values()],
      issues: this.emittedIssueCount,
      coverageGate: this.coverageGate,
    };
  }
}

function readFinalizedActionKind(action: PlaythroughAction | undefined): string | undefined {
  if (!action || action.error !== undefined) return undefined;
  const kind = action.result?.actionKind;
  if (typeof kind !== 'string' || kind.length === 0 || kind === 'paused-at-popup') return undefined;
  return kind;
}

function tokenStepName(decision: OraclePlannerDecision | undefined, kind: string): string {
  if (!decision) return kind;
  return decision.key ? `${kind}:${decision.key}` : `${kind}:${decision.kind}`;
}

function dedupeDefeats(defeats: OracleDecisionToken['defeats']): OracleDecisionToken['defeats'] {
  const seen = new Set<string>();
  const result: OracleDecisionToken['defeats'] = [];
  for (const entry of defeats) {
    const key = `${entry.questId}|${entry.goalId ?? ''}|${entry.enemyId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(entry);
  }
  return result;
}
