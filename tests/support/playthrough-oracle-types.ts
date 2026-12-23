import type { Campaign } from '../../src/domain/campaign.ts';
import type { CompanionCatalog } from '../../src/domain/party.ts';
import type { Facing, MapExit, PlacementAuthority, QuestStatus, StoryCondition, StoryEventConditionStatus, StoryWorldValue, WorldIndex, WorldMap, ActorMarker } from '../../src/domain/content.ts';
import type { PerformanceAction, StoryCastMember } from '../../src/domain/story-performance.ts';
import type { ActorRef } from '../../src/domain/actor-ref.ts';
import type { StoryEncounterBarrier, StoryEntityState } from '../../src/domain/story-world.ts';
import type { PendingPopup, PlaythroughHarness, PlaythroughStateSummary } from './playthrough-harness.ts';

export const ORACLE_CODES = [
  { code: 'I-01', name: 'PATH_AND_EXIT', summary: '受控坐标到交互格/区域/出口存在经可见实体碰撞与活跃路障的可站立路径，跨图实际经过 ExitTrigger。' },
  { code: 'I-02', name: 'INTERACT_PRIORITY', summary: '目标至少存在一个可达交互格，pickNearestInteractionTarget 选中目标且交互类型符合真值表。' },
  { code: 'I-03', name: 'PROJECTION_PARITY', summary: '运行时可见实体集合与按内容声明独立计算的预期集合一致。' },
  { code: 'I-04', name: 'ENEMY_AND_CAPTURE', summary: '战斗任务有存活可达目标怪，targetChanges 血线低于 30% 后生成可交互 quest-target。' },
  { code: 'I-05', name: 'CHAIN_LIVENESS', summary: '任务或事件收尾后可推进的主线动作存在，或处于合法等待/第二周期/跨章重置状态。' },
  { code: 'I-06', name: 'STAGE_UNIQUE_CAST', summary: '舞台 bindings 解析后的可见演员不重复，队伍成员与同图 world 副本互斥。' },
  { code: 'I-07', name: 'PENDING_ENTRANCE', summary: '仅对待入场且 stageHidden 的演员断言登场前后显隐与标记清理。' },
  { code: 'I-08', name: 'SPEAKER_AND_ASSETS', summary: '绑定本幕演员的对白要求演员已定位、未移除且可见；立绘/动作/特效/音频按目录独立校验。' },
  { code: 'I-09', name: 'STAGE_WALK', summary: '真实走位抛错必须被捕获；静默返回仅限 unpositioned/removed；诊断项不得超基线。' },
  { code: 'I-10', name: 'SKIP_EQUIVALENCE', summary: '同一检查点完整播放与中途 skip 后的持久状态、投影实体与落点一致。' },
  { code: 'I-11', name: 'POST_STAGE_CLEAN', summary: '演出释放后舞台层释放、无 stageHidden 残留、存活队员与敌怪可见且有物理体。' },
  { code: 'I-12', name: 'SAFE_LANDING', summary: '交还控制权前受控角色脚点位于合法连通区域，rescuePlayer 不需要移动。' },
  { code: 'I-13', name: 'COVERAGE_LEDGER', summary: '实际执行的 quest/event/choice/encounter/repeat/reset/ending/class 与内容推导集合全等。' },
] as const;

export type OracleCode = (typeof ORACLE_CODES)[number]['code'];

export interface OraclePoint {
  x: number;
  y: number;
}

export interface OracleLocation extends OraclePoint {
  map: string;
  facing?: Facing;
}

export interface OracleAudioCatalog {
  music: Readonly<Record<string, string>>;
  effects: Readonly<Record<string, string>>;
}

export interface OracleWardrobeCatalog {
  storyPoses?: Readonly<Partial<Record<string, string>>>;
  poses?: Readonly<Record<string, unknown>>;
}

/** 独立预期只读内容：直接读 JSON 声明，不借用被测投影/交互函数。 */
export interface OracleContent {
  campaign: Campaign;
  maps: ReadonlyMap<string, WorldMap>;
  world: WorldIndex;
  storyClasses: { classes: readonly { id: string }[] };
  companions?: CompanionCatalog;
  shopActors?: ReadonlySet<string>;
  wardrobe?: OracleWardrobeCatalog;
  audio?: OracleAudioCatalog;
  /** 资产文件根目录，默认仓库 public/。 */
  publicDir?: string;
}

export interface OracleStoryEntity extends StoryEntityState {}

export interface OracleActiveEncounter {
  id: string;
  definitionId?: string;
  map: string;
  status: 'prepared' | 'active' | 'won' | 'lost';
  spawns?: readonly { id: string; enemyId: string; x: number; y: number }[];
  barriers?: readonly StoryEncounterBarrier[];
}

export interface OracleWaitingRun {
  id: string;
  eventId?: string;
  script: string;
  encounterId?: string;
}

export interface OracleChestState {
  opened: readonly string[];
  consumed: readonly string[];
}

export interface OracleSessionState {
  quests: Readonly<Record<string, QuestStatus>>;
  questProgress?: Readonly<Record<string, Readonly<Record<string, number>>>>;
  runningQuestIds?: readonly string[];
  questCompletedCycles?: Readonly<Record<string, number>>;
  completedEvents: readonly string[];
  eventStatuses?: Readonly<Record<string, StoryEventConditionStatus>>;
  runningEventIds?: readonly string[];
  encounterStatuses?: Readonly<Record<string, string>>;
  choices: Readonly<Record<string, string>>;
  flags: readonly string[];
  money: number;
  itemCounts?: Readonly<Record<string, number>>;
  worldValues?: Readonly<Record<string, StoryWorldValue>>;
  partyMemberIds: readonly string[];
  appearanceOverrides?: Readonly<Record<string, string>>;
  chests?: OracleChestState;
  pulledSwords?: readonly string[];
  fadingEntityIds?: readonly string[];
  emptySpringIds?: readonly string[];
  storyEntities: readonly OracleStoryEntity[];
  mapVisit: number;
  activeEncounters: readonly OracleActiveEncounter[];
  exits?: readonly (readonly [string, boolean])[];
  repeatCycles?: Readonly<Record<string, number>>;
  waitingEventIds?: readonly string[];
  waitingRuns?: readonly OracleWaitingRun[];
  location?: OracleLocation;
}

export interface OracleEntity {
  id: string;
  actor: string;
  characterId?: string;
  authority?: PlacementAuthority;
  x: number;
  y: number;
  facing?: Facing;
  flip?: boolean;
  visible?: boolean;
  objective?: string;
  hint?: string;
  spring?: boolean;
  removed?: boolean;
  unpositioned?: boolean;
  stageHidden?: boolean;
  name?: string;
  condition?: StoryCondition;
}

export interface OracleInteractionCellProbe {
  x: number;
  y: number;
  actualSelectedEntityId?: string | null;
  actualActionKind?: string;
}

export interface OracleMarkerProbe {
  entityId: string;
  marker: ActorMarker | null;
  iconMarker?: ActorMarker | 'talk' | null;
  iconVisible?: boolean;
}

export interface OracleInteractionObservation {
  targetEntityId: string;
  /** 实际观察到选中/动作的格子；不传时只校验目标至少存在一个可达交互格。 */
  probedCells?: readonly OracleInteractionCellProbe[];
  actualActionKind?: string;
  marker?: OracleMarkerProbe;
}

export type OraclePathTarget =
  | { kind: 'interaction'; entityId: string }
  | { kind: 'region'; region: { x: number; y: number; width: number; height: number } }
  | { kind: 'exit'; exit: MapExit }
  | { kind: 'map'; mapId: string };

export interface OracleCrossMapObservation {
  required: boolean;
  fromMap: string;
  toMap: string;
  exitTriggered: boolean;
  exit?: MapExit;
}

export interface OraclePathObservation {
  target: OraclePathTarget;
  crossMap?: OracleCrossMapObservation;
}

export interface OracleCombatEnemyRecord {
  key: string;
  enemyId: string;
  x: number;
  y: number;
  alive: boolean;
}

export interface OracleDefeatGoalObservation {
  questId: string;
  goalId?: string;
  enemyId: string;
  enemies: readonly OracleCombatEnemyRecord[];
}

export interface OracleTargetChangeObservation {
  enemyId: string;
  sourceKey: string;
  questId?: string;
  maxHealth: number;
  beforeHealth: number;
  afterHealth: number;
  projectionCompleted: boolean;
  projectedEntities: readonly OracleEntity[];
}

export interface OracleCombatObservation {
  defeat?: OracleDefeatGoalObservation;
  targetChanges?: readonly OracleTargetChangeObservation[];
}

export interface OracleChainObservation {
  /** 最近一次收尾的对象；用于跨图劫持核对。 */
  lastCompletion?: { kind: 'quest' | 'event'; id: string; mapId?: string; questId?: string };
  /** 当前主线的合法等待/重置状态由状态快照推导；这里只放内容无法推导的运行期标记。 */
  waiting?: {
    runtimeWaitingEventIds?: readonly string[];
    crossChapterReset?: boolean;
    endingReached?: boolean;
  };
}

export interface OracleSceneActor {
  id: string;
  ref: ActorRef;
  placement?: { map: string; entityId: string };
  actor: string;
  characterId?: string;
  enemyId?: string;
  authority?: PlacementAuthority;
  x: number;
  y: number;
  facing: Facing;
  visible: boolean;
  removed?: boolean;
  unpositioned?: boolean;
  stageHidden?: boolean;
  summonedBy?: string;
}

export interface OracleStageObservation {
  mapId: string;
  bindings: readonly (readonly [string, string])[];
  actors: readonly OracleSceneActor[];
  cast?: readonly StoryCastMember[];
}

export interface OraclePendingEntranceRecord {
  alias: string;
  /** 地图上原本已有可见世界副本，需要由舞台临时隐藏。 */
  sourceWorldCopy: boolean;
  appeared: boolean;
  before: {
    actorId: string;
    visible: boolean;
    stageHidden: boolean;
    unpositioned?: boolean;
    removed?: boolean;
  };
  afterAppear?: {
    actorId: string;
    visible: boolean;
    stageHidden: boolean;
    unpositioned?: boolean;
    removed?: boolean;
  };
}

export interface OraclePendingEntranceObservation {
  stage: OracleStageObservation;
  /** 当前舞台之后、下一幕之前的动作序列。 */
  actionsAfterStage: readonly PerformanceAction[];
  /** 观察到的待入场别名集合（可选；独立计算始终执行）。 */
  observedPendingAliases?: readonly string[];
  records: readonly OraclePendingEntranceRecord[];
}

export interface OracleSpeakerProbe {
  alias?: string;
  actorId?: string;
  boundActorId?: string;
  located: boolean;
  removed: boolean;
  visible: boolean;
  unpositioned?: boolean;
  /** 旁白/无绑定演员不要求定位。 */
  narration?: boolean;
}

export interface OracleObservedAsset {
  kind: 'portrait' | 'actor-clip' | 'effect' | 'audio' | 'location-effect' | 'wardrobe-pose';
  key: string;
  resolved: boolean;
}

export interface OraclePresentationObservation {
  speakerChecks?: readonly OracleSpeakerProbe[];
  /** 用内容声明独立校验指定剧本节点的立绘、动作、特效、音频与衣柜姿态。 */
  assetScope?: { script: string; node?: string };
  observedAssets?: readonly OracleObservedAsset[];
}

export interface OracleWalkRecord {
  target: string;
  actorId?: string;
  actorUnpositioned: boolean;
  actorRemoved: boolean;
  requested: OraclePoint;
  from?: OraclePoint;
  resolved?: OraclePoint;
  threw?: string;
  silent?: boolean;
}

export interface OracleWalkDiagnostic {
  kind: string;
  map: string;
  target: string;
  from?: OraclePoint;
  wanted?: OraclePoint;
  used?: OraclePoint;
}

export interface OracleWalkObservation {
  mapId: string;
  records: readonly OracleWalkRecord[];
  diagnostics?: readonly OracleWalkDiagnostic[];
  /** 允许存在的已有诊断键（例如 `map:target:story-walk-fallback`）。出现新项失败。 */
  baseline?: readonly string[];
}

export interface OraclePersistentState {
  quests: Readonly<Record<string, QuestStatus>>;
  completedEvents: readonly string[];
  choices: Readonly<Record<string, string>>;
  flags: readonly string[];
  encounters: readonly { id: string; map: string; status: string; definitionId?: string }[];
  location?: OracleLocation;
  mapVisit: number;
  storyEntities: readonly OracleStoryEntity[];
  appearances?: Readonly<Record<string, string>>;
  partyMemberIds: readonly string[];
  money: number;
  bagCounts?: Readonly<Record<string, number>>;
}

export interface OracleSkipSnapshot {
  persistent: OraclePersistentState;
  projectedEntities: readonly OracleEntity[];
  landing: OracleLocation;
  /** 以下仅用于证明比较字段不含舞台视觉与音频。 */
  stageVisual?: unknown;
  audio?: unknown;
}

export interface OracleSkipObservation {
  trigger: { awaitingModal: boolean; flushStageAwaited: boolean; skipRequested: boolean };
  full: OracleSkipSnapshot;
  skipped: OracleSkipSnapshot;
}

export interface OracleWorldCharacterObservation {
  id: string;
  entityId?: string;
  actorId?: string;
  actor?: string;
  ref?: ActorRef;
  placement?: { map: string; entityId: string };
  visible: boolean;
  bodyEnabled?: boolean;
  x?: number;
  y?: number;
}

export interface OraclePostStageObservation {
  mapId: string;
  released: boolean;
  stageLayerRemaining?: boolean;
  sceneSnapshot: {
    map: string;
    actors: readonly OracleSceneActor[];
  };
  worldCharacters: readonly OracleWorldCharacterObservation[];
  /** 存活队员与存活敌怪的稳定身份。 */
  livingPartyIds?: readonly string[];
  livingEnemyKeys?: readonly string[];
  /** 渐隐中的宝箱实体 id；必须按自身进度保留。 */
  fadingChestEntityIds?: readonly string[];
}

export interface OracleLandingObservation {
  mapId: string;
  player: OraclePoint;
  rescue?: { ok: boolean; moved?: boolean; reason?: string };
}

export interface OracleCoverageLedger {
  quests: readonly string[];
  events: readonly string[];
  choiceCases: readonly string[];
  encounters: readonly string[];
  repeats: readonly string[];
  resets: readonly string[];
  skipHandover: readonly string[];
  endings: readonly string[];
  classes: readonly string[];
  notApplicable?: readonly {
    category: keyof OracleCoverageSets;
    id: string;
    reason: string;
  }[];
}

export interface OracleCoverageSets {
  quests: readonly string[];
  events: readonly string[];
  choiceCases: readonly string[];
  encounters: readonly string[];
  repeats: readonly string[];
  resets: readonly string[];
  skipHandover: readonly string[];
  endings: readonly string[];
  classes: readonly string[];
}

export interface OracleObservation {
  content: OracleContent;
  mapId: string;
  state: OracleSessionState;
  player?: OraclePoint;
  playerActor?: string;
  runtimeEntities?: readonly OracleEntity[];
  projectedEntities?: readonly OracleEntity[];
  interaction?: OracleInteractionObservation;
  path?: OraclePathObservation;
  combat?: OracleCombatObservation;
  chain?: OracleChainObservation;
  stage?: OracleStageObservation;
  pendingEntrance?: OraclePendingEntranceObservation;
  presentation?: OraclePresentationObservation;
  walk?: OracleWalkObservation;
  skipEquivalence?: OracleSkipObservation;
  postStage?: OraclePostStageObservation;
  landing?: OracleLandingObservation;
  coverage?: OracleCoverageLedger;
  /** 宿主无法观测、本快照中明确缺失的字段，不伪造为空集合/默认值。 */
  unobserved?: readonly string[];
}

export interface OracleCheckContext {
  harness?: PlaythroughHarness;
  stepName?: string;
  summary?: PlaythroughStateSummary;
  pendingPopup?: PendingPopup;
  observation?: OracleObservation;
  content?: OracleContent;
  /** 最终覆盖检查入口要求必须提供 coverage 台账，缺失直接报 I-13。 */
  requireCoverage?: boolean;
}

export interface OracleIssue {
  code: OracleCode;
  message: string;
  step?: string;
  actionIndex?: number;
  mapId?: string;
  x?: number;
  y?: number;
  seed?: number;
  checkpoint?: string;
}

export type OracleCheck = (context: OracleCheckContext) => readonly OracleIssue[];
