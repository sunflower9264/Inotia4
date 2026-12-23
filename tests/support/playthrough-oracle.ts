import {
  ORACLE_CODES,
  type OracleCheck,
  type OracleCheckContext,
  type OracleCode,
  type OracleIssue,
} from './playthrough-oracle-types.ts';
import { ORACLE_CHECKS } from './playthrough-oracle-checks.ts';
import { observePlaythroughHarness } from './playthrough-oracle-harness.ts';

export {
  ORACLE_CODES,
  type OracleCheck,
  type OracleCheckContext,
  type OracleCode,
  type OracleIssue,
  type OracleObservation,
  type OracleContent,
  type OracleSessionState,
  type OracleCoverageLedger,
} from './playthrough-oracle-types.ts';

export interface OracleCalibrationSeed {
  id: string;
  description: string;
  expectedCode: OracleCode;
  /** 缺陷如何植入：不改测试期望，只改内容声明或可控观察状态。 */
  defect: string;
}

/**
 * 从真实历史缺陷提炼的校准种子。每个种子都对应明确断言码：
 * 干净基线必须通过，植入对应缺陷必须精确触发目标断言码。
 */
export const CALIBRATION_SEEDS: readonly OracleCalibrationSeed[] = [
  {
    id: 'restore-scene-positions-stage-hidden',
    description: 'restoreScenePositions 跳过 stageHidden 演员',
    expectedCode: 'I-07',
    defect: '待入场演员的 stageHidden 未被尊重，登场前提前可见并缺少临时隐藏标记。',
  },
  {
    id: 'region-trigger-barrier-collision',
    description: '区域触发障碍碰撞被忽略',
    expectedCode: 'I-01',
    defect: '活跃遭遇路障横在通往区域的通道上，按真实碰撞已无可达路径。',
  },
  {
    id: 'leave-cancels-entrance',
    description: 'leave 抵消入场（pending entrance 丢失）',
    expectedCode: 'I-07',
    defect: '前置 leave 让同幕后随 appear 的演员不再被视为待入场，地图旧副本提前可见。',
  },
  {
    id: 'visibility-triple-projection',
    description: '可见性三处投影不一致',
    expectedCode: 'I-03',
    defect: '运行时可见实体仍包含已被 entityRules 隐藏或已开启的宝箱，独立投影预期已将其排除。',
  },
  {
    id: 'event-141-map-hijack',
    description: 'event-141 跨图劫持',
    expectedCode: 'I-05',
    defect: 'event-141 在 ben-s-mansion 而非 guardpost-floor-3/underground-prison 的剧本舞台地图收尾。',
  },
  {
    id: 'lamp-merchant-duplicate-summon',
    description: '神灯商人重复召唤',
    expectedCode: 'I-11',
    defect: '演出释放后世界中同一宝箱/商人实体保留两个可见实例。',
  },
  {
    id: 'interaction-action-truth-table',
    description: '任务槽服务 NPC 的交互动作被服务类型劫持',
    expectedCode: 'I-02',
    defect: '带可接任务的旅店老板被解析成 innkeeper，真值表要求有任务槽时返回 story。',
  },
  {
    id: 'interaction-marker-wrong-state',
    description: 'session.marker 自身状态写错',
    expectedCode: 'I-02',
    defect: 'NPC 实际应显示可接任务 available，却返回 ready，头顶图标也跟随错误状态。',
  },
  {
    id: 'interaction-quest-script-waiting',
    description: '交付脚本等待遭遇战时任务槽未临时隐去',
    expectedCode: 'I-02',
    defect: 'NPC 的 ready 任务交付脚本正在等待遭遇战，交互槽和图标却仍按 ready 任务处理。',
  },
  {
    id: 'encounter-definition-status-projection',
    description: '遭遇状态映射丢失 definitionId',
    expectedCode: 'I-03',
    defect: '已获胜遭遇只保留实例 id，引用 definitionId 的可见性条件被误判，投影集合不一致。',
  },
  {
    id: 'interaction-priority-shadowed',
    description: '目标交互格被更近的低优先级对象抢占',
    expectedCode: 'I-02',
    defect: '同一可达格上有更近的可交互对象，pickNearestInteractionTarget 不再选中目标。',
  },
  {
    id: 'party-world-duplicate',
    description: '队伍接管后同图世界副本未隐藏',
    expectedCode: 'I-06',
    defect: 'party 演员与同角色 world 实例同时可见，出现重复可见演员。',
  },
  {
    id: 'target-change-threshold-30',
    description: 'targetChanges 30% 阈值被写成 25%',
    expectedCode: 'I-04',
    defect: '敌人血量 28/100（低于 30% 阈值 30、高于 25%）却未生成 quest-target。',
  },
  {
    id: 'target-change-above-threshold',
    description: 'targetChanges 未达阈值却提前捕获',
    expectedCode: 'I-04',
    defect: '敌人血量 50/100 高于 30% 阈值，却已经投影出 quest-target。',
  },
  {
    id: 'defeat-target-blocked',
    description: '战斗任务目标怪被路障隔绝',
    expectedCode: 'I-04',
    defect: '存活目标怪位于活跃路障另一侧，没有可达格子靠近它。',
  },
  {
    id: 'speaker-unpositioned',
    description: '绑定演员的对白在演员未定位时播放',
    expectedCode: 'I-08',
    defect: '对白绑定的本幕演员尚未定位（unpositioned=true），却已经播放台词。',
  },
  {
    id: 'missing-presentation-asset',
    description: '剧情姿态或立绘资源缺失',
    expectedCode: 'I-08',
    defect: '节点动作引用 wardrobe.storyPoses 中不存在的姿态，运行时资源校验必须失败。',
  },
  {
    id: 'walk-fallback-over-baseline',
    description: '走位兜底诊断超出基线',
    expectedCode: 'I-09',
    defect: '出现新的 story-walk-fallback 诊断，超出空基线。',
  },
  {
    id: 'walk-real-error',
    description: '真实走位抛错',
    expectedCode: 'I-09',
    defect: '已定位且未移除的演员走位抛出“剧情道路不可达”。',
  },
  {
    id: 'skip-persistent-mismatch',
    description: '跳过与完整播放持久状态不一致',
    expectedCode: 'I-10',
    defect: '跳过路径丢失一条持久 choice/flag 写入，Session 持久状态不同。',
  },
  {
    id: 'skip-trigger-awaiting-modal',
    description: '跳过时机在 awaitingModal 之后',
    expectedCode: 'I-10',
    defect: '触发 skip 时处于 awaitingModal，违背在弹窗等待前触发的契约。',
  },
  {
    id: 'safe-landing-blocked',
    description: '交还控制权时落点不可站',
    expectedCode: 'I-12',
    defect: '受控角色落在阻挡地形上，rescuePlayer 需要移动才能救出。',
  },
  {
    id: 'safe-landing-disconnected-side-region',
    description: '落点位于没有自指向出口连接的孤立区域',
    expectedCode: 'I-12',
    defect: '受控角色落在与主区域不连通、也没有自指向出口连接的方格。',
  },
  {
    id: 'coverage-missing-choice-case',
    description: '覆盖台账漏记抉择分支',
    expectedCode: 'I-13',
    defect: '运行台账少了 campaign.json 中的一个 choice case。',
  },
  {
    id: 'mainline-chain-masked-by-side',
    description: '可接支线与残留等待掩盖主线断链',
    expectedCode: 'I-05',
    defect: '主线下一任务被锁死且没有可推进主线动作，只有支线可接；已完成周期、支线等待与残留遭遇都不能洗白断链。',
  },
  {
    id: 'post-stage-living-body-disabled',
    description: '演出释放后存活队员物理体未启用',
    expectedCode: 'I-11',
    defect: '存活队员可见但 bodyEnabled=false，无法参与后续物理移动。',
  },
];

export interface OracleEvaluateOptions {
  disabledCodes?: readonly OracleCode[];
}

export class PlaythroughOracle {
  private readonly checks = new Map<OracleCode, OracleCheck>();

  constructor(registerDefaultChecks = true) {
    if (registerDefaultChecks) {
      for (const entry of ORACLE_CODES) this.register(entry.code, ORACLE_CHECKS[entry.code]);
    }
  }

  register(code: OracleCode, check: OracleCheck): this {
    this.checks.set(code, check);
    return this;
  }

  registeredCodes(): OracleCode[] {
    return [...this.checks.keys()].sort();
  }

  /** 按调度器选定的单个检查码求值；不依赖 disabledCodes 关闭其他检查。 */
  evaluateCode(code: OracleCode, context: OracleCheckContext): OracleIssue[] {
    const check = this.checks.get(code);
    return check ? [...check(context)] : [];
  }

  evaluate(context: OracleCheckContext, options: OracleEvaluateOptions = {}): OracleIssue[] {
    const observation = context.observation
      ?? (context.harness ? observePlaythroughHarness(context.harness, context.content) : undefined);
    const effective: OracleCheckContext = observation ? { ...context, observation } : context;
    const disabled = new Set(options.disabledCodes ?? []);
    const issues: OracleIssue[] = [];
    for (const entry of ORACLE_CODES) {
      if (disabled.has(entry.code)) continue;
      const check = this.checks.get(entry.code);
      if (!check) continue;
      issues.push(...check(effective));
    }
    return issues;
  }
}

export function createPlaythroughOracle(options: { registerDefaultChecks?: boolean } = {}): PlaythroughOracle {
  return new PlaythroughOracle(options.registerDefaultChecks ?? true);
}