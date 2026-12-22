import type { PendingPopup, PlaythroughHarness, PlaythroughStateSummary } from './playthrough-harness.ts';

/**
 * 方案二断言规格登记表（阶段 2 会为每个断言码注册独立检查器与历史缺陷校准）。
 * 阶段 1 只提供骨架与类型，不冒充已经实现独立预期。
 */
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

export interface OracleCheckContext {
  harness: PlaythroughHarness;
  stepName?: string;
  summary: PlaythroughStateSummary;
  pendingPopup?: PendingPopup;
}

export type OracleCheck = (context: OracleCheckContext) => readonly OracleIssue[];

export interface OracleCalibrationSeed {
  id: string;
  description: string;
  expectedCode: OracleCode;
  /** 阶段 2 在临时副本里植入的缺陷说明；不改测试期望，只改生产实现或内容。 */
  defect: string;
}

/**
 * 从方案二评审列出的历史缺陷提炼的校准种子骨架；阶段 2 逐个在临时副本植入并验证对应断言码失败。
 */
export const CALIBRATION_SEEDS: readonly OracleCalibrationSeed[] = [
  {
    id: 'restore-scene-positions-stage-hidden',
    description: 'restoreScenePositions 跳过 stageHidden 演员',
    expectedCode: 'I-07',
    defect: '临时副本让 restoreScenePositions 忽略 stageHidden 标记，待入场演员提前出现在场景里。',
  },
  {
    id: 'region-trigger-barrier-collision',
    description: '区域触发障碍碰撞被忽略',
    expectedCode: 'I-01',
    defect: '临时副本在区域事件可达性检查里跳过活跃 barriers，形成看似可达但被路障堵死的路径。',
  },
  {
    id: 'leave-cancels-entrance',
    description: 'leave 抵消入场后的可见性',
    expectedCode: 'I-06',
    defect: '临时副本让离场动作后仍保留被 party 接管的同图 world 副本，出现重复可见演员。',
  },
  {
    id: 'visibility-triple-projection',
    description: '可见性三处投影不一致',
    expectedCode: 'I-03',
    defect: '临时副本修改内容声明或投影缓存键，让运行时实体集合与独立推导的预期集合不一致。',
  },
  {
    id: 'event-141-map-hijack',
    description: 'event-141 跨图劫持',
    expectedCode: 'I-05',
    defect: '临时副本让跨图事件在错误地图触发，任务收尾后主线没有合法可推进动作。',
  },
  {
    id: 'lamp-merchant-duplicate-summon',
    description: '神灯商人重复召唤',
    expectedCode: 'I-11',
    defect: '临时副本放开重复召唤，演出释放后场景里保留重复实例或残留标记。',
  },
];

export class PlaythroughOracle {
  private readonly checks = new Map<OracleCode, OracleCheck>();

  register(code: OracleCode, check: OracleCheck): this {
    this.checks.set(code, check);
    return this;
  }

  registeredCodes(): OracleCode[] {
    return [...this.checks.keys()].sort();
  }

  evaluate(context: OracleCheckContext): OracleIssue[] {
    const issues: OracleIssue[] = [];
    for (const check of this.checks.values()) issues.push(...check(context));
    return issues;
  }
}

export function createPlaythroughOracle(): PlaythroughOracle {
  return new PlaythroughOracle();
}