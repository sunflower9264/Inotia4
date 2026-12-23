import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PLAYTHROUGH_ROUTE_NAMES,
  isStaticPlaythroughRouteName,
  runPlaythroughRoute,
} from '../tests/support/playthrough-routes.ts';
import {
  createPlaythroughHarness,
  type PlaythroughAction,
  type PlaythroughStateSummary,
} from '../tests/support/playthrough-harness.ts';
import { loadOfficialQuestContent } from '../tests/support/story-test-runtime.ts';
import {
  CAMPAIGN_ROUTE_NAMES,
  PLAYTHROUGH_MILESTONES,
  campaignRouteProfile,
  isCampaignRouteName,
  validateMilestones,
  type CampaignRouteName,
  type PlaythroughMilestone,
} from '../tests/support/campaign-route-profiles.ts';
import {
  formatCoverageSummary,
  runCampaignClassMatrix,
  runCampaignPlaythrough,
  type CampaignClassMatrixResult,
  type CampaignPlaythroughResult,
  type ExportedMilestone,
  type PlaythroughIssue,
} from '../tests/support/campaign-planner.ts';
import {
  mergeCampaignCoverageReports,
  type CampaignCoverageReport,
} from '../tests/support/campaign-coverage.ts';

interface CliOptions {
  route: string;
  routeProvided: boolean;
  out?: string;
  maxSteps?: number;
  untilQuest?: string;
  fromSave?: string;
  exportMilestones: boolean;
  seed?: number;
  classId?: string;
  matrixClasses: boolean;
  completeSideQuests: boolean;
  forks: boolean;
  coverAllEvents: boolean;
  coverEventLimit?: number;
  oracleCoverageGate: boolean;
  mergeReports: string[];
  help: boolean;
}

interface CliIssue {
  code: string;
  message: string;
  step?: string;
  actionIndex?: number | null;
  lastCheckpoint?: string;
}

interface ReportCheckpoint {
  label: string;
  bytes: number;
  format: number;
  actionIndex: number;
  capturedAtMs: number;
  gameTimeMs: number;
  seed: number;
  draws: number;
  savedAt: number | undefined;
  sha256: string;
  mapId: string | undefined;
  completedEvents: string[];
  quests: Record<string, string>;
}

interface ReportRoundtrip {
  label: string;
  bytes: number;
  format: number;
  sha256: string;
  restoredMap: string | undefined;
  restoredQuests: Record<string, string>;
}

interface PrologueReport {
  mode: 'prologue';
  route: string;
  status: 'completed' | 'failed';
  success: boolean;
  plannedSteps: number;
  executedSteps: number;
  durationMs: number;
  routeDurationMs: number;
  memory: {
    rssBeforeBytes: number;
    rssAfterBytes: number;
    heapUsedAfterBytes: number;
    maxRssBytes: number;
  };
  saveBytes: {
    lastCheckpoint: number;
    maxCheckpoint: number;
    checkpoints: number;
    roundtrip?: number;
  };
  checkpoints: ReportCheckpoint[];
  roundtrip?: ReportRoundtrip;
  issues: CliIssue[];
  actions: PlaythroughAction[];
  observations: {
    index: number;
    name: string;
    kind: string;
    durationMs: number;
    gameTimeMs: number;
    actionIndex: number | null;
    summary: PlaythroughStateSummary;
    pendingPopup?: { kind: string; questId: string };
    pendingChoices: string[];
    popups: { kind: string; questId: string; statusAtOpen: string }[];
  }[];
}

interface CampaignRouteReport {
  route: CampaignRouteName;
  status: CampaignPlaythroughResult['status'];
  success: boolean;
  stopReason: string;
  untilQuest: string;
  reachedTarget: boolean;
  mainCompleted: number;
  completedQuests: string[];
  steps: number;
  durationMs: number;
  issues: PlaythroughIssue[];
  coverage: CampaignPlaythroughResult['coverage'];
  coverageSummary: string;
  lastCheckpointPath?: string;
  exportedMilestones: ExportedMilestone[];
  sideQuests?: CampaignPlaythroughResult['sideQuests'];
  forks?: CampaignPlaythroughResult['forks'];
  coverEventsExecuted?: CampaignPlaythroughResult['coverEventsExecuted'];
  repeatQuests?: CampaignPlaythroughResult['repeatQuests'];
  oracle?: CampaignPlaythroughResult['oracle'];
  actions: PlaythroughAction[];
  checkpointSummary: { label: string; bytes: number; format: number; sha256: string; actionIndex: number }[];
}

interface CampaignReport {
  mode: 'campaign' | 'milestones';
  routes: CampaignRouteReport[];
  issues: PlaythroughIssue[];
  exportedMilestones: ExportedMilestone[];
  missingMilestones: PlaythroughMilestone[];
  unionCoverage?: CampaignCoverageReport;
  unionCoverageSummary?: string;
  durationMs: number;
}

const USAGE = [
  '用法：node tools/run-story-playthrough.ts [选项]',
  `路线：${PLAYTHROUGH_ROUTE_NAMES.join(' | ')}（默认 prologue）`,
  '  --route <路线>          prologue 走静态序章；main/true/dark/winter/bittersweet 走自然战役规划器；all 跑 5 条战役路线',
  '  --until-quest <任务ID>  推进到指定任务完成（覆盖路线默认终点）',
  '  --from-save <路径>      从稳定存档继续自然推进/重放（单路线）',
  '  --max-steps <正整数>    最多执行多少条规划步骤',
  '  --seed <整数>           固定随机种子',
  '  --class <classId>       指定职业（默认随路线）',
  '  --matrix-classes        在 7 个正式职业上各跑一段真实切片（默认直到 quest-44，可用 --until-quest 覆盖）',
  '  --complete-side-quests  自然接取并完成支线任务（默认推进途中一可接就做，目标后继续收尾）',
  '  --forks                 记录选择前稳定检查点并重放其余选择分支',
  '  --cover-all-events      在主线/结局推进中优先触发条件满足且可达的未执行事件（含可选支线事件与选择后果）',
  '  --max-cover-events <正整数>  覆盖模式单次运行最多主动触发的可选事件数（默认 300，需配合 --cover-all-events）',
  '  --oracle-coverage-gate  路线结束时用独立断言器核对全量覆盖台账（I-13；只用于声明 100% 覆盖门禁的运行）',
  '  --merge-report <路径>   合并一份已生成报告中的覆盖 executedIds（可重复指定）',
  '  --out <路径>            写出完整 JSON 报告',
  '  --export-milestones     按 20 个显式里程碑配置导出稳定存档到 .diagnostics/playthrough/milestones/',
].join('\n');

const DEFAULT_ISSUES_PATH = '.diagnostics/playthrough/issues.jsonl';
const DEFAULT_MILESTONE_DIR = '.diagnostics/playthrough/milestones';

function parsePositiveInteger(raw: string, flag: string): number {
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`${flag} 需要正整数，收到：${raw}`);
  return value;
}

function parseInteger(raw: string, flag: string): number {
  const value = Number(raw);
  if (!Number.isSafeInteger(value)) throw new Error(`${flag} 需要整数，收到：${raw}`);
  return value;
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    route: 'prologue',
    routeProvided: false,
    exportMilestones: false,
    matrixClasses: false,
    completeSideQuests: false,
    forks: false,
    coverAllEvents: false,
    oracleCoverageGate: false,
    mergeReports: [],
    help: false,
  };
  for (let index = 0; index < argv.length; index++) {
    const raw = argv[index]!;
    const equalAt = raw.indexOf('=');
    const flag = equalAt >= 0 ? raw.slice(0, equalAt) : raw;
    const inlineValue = equalAt >= 0 ? raw.slice(equalAt + 1) : undefined;
    const takeValue = (): string => {
      if (inlineValue !== undefined) return inlineValue;
      const next = argv[index + 1];
      if (next === undefined || next.startsWith('--')) throw new Error(`${flag} 缺少参数值`);
      index += 1;
      return next;
    };
    if (flag === '--help' || flag === '-h') { options.help = true; continue; }
    if (flag === '--route') { options.route = takeValue(); options.routeProvided = true; continue; }
    if (flag === '--out') { options.out = takeValue(); continue; }
    if (flag === '--max-steps') { options.maxSteps = parsePositiveInteger(takeValue(), flag); continue; }
    if (flag === '--until-quest') { options.untilQuest = takeValue(); continue; }
    if (flag === '--from-save') { options.fromSave = takeValue(); continue; }
    if (flag === '--seed') { options.seed = parseInteger(takeValue(), flag); continue; }
    if (flag === '--class') { options.classId = takeValue(); continue; }
    if (flag === '--matrix-classes') { options.matrixClasses = true; continue; }
    if (flag === '--complete-side-quests') { options.completeSideQuests = true; continue; }
    if (flag === '--forks') { options.forks = true; continue; }
    if (flag === '--cover-all-events') { options.coverAllEvents = true; continue; }
    if (flag === '--max-cover-events') { options.coverEventLimit = parsePositiveInteger(takeValue(), flag); continue; }
    if (flag === '--oracle-coverage-gate') { options.oracleCoverageGate = true; continue; }
    if (flag === '--merge-report') { options.mergeReports.push(takeValue()); continue; }
    if (flag === '--export-milestones') { options.exportMilestones = true; continue; }
    throw new Error(`未知参数：${raw}`);
  }
  if (!PLAYTHROUGH_ROUTE_NAMES.includes(options.route as (typeof PLAYTHROUGH_ROUTE_NAMES)[number])) {
    throw new Error(`未知路线：${options.route}（支持：${PLAYTHROUGH_ROUTE_NAMES.join(', ')}）`);
  }
  if (options.help) return options;
  const hasRunOptions = options.maxSteps !== undefined || options.untilQuest !== undefined
    || options.fromSave !== undefined || options.seed !== undefined || options.classId !== undefined
    || options.matrixClasses || options.completeSideQuests || options.forks
    || options.coverAllEvents || options.coverEventLimit !== undefined || options.oracleCoverageGate;
  if (options.mergeReports.length > 0) {
    if (options.routeProvided || hasRunOptions || options.exportMilestones) {
      throw new Error('--merge-report 只能单独使用（可配 --out），不能与路线/运行/导出选项同时使用');
    }
    return options;
  }
  if (options.exportMilestones) {
    if (options.matrixClasses || options.fromSave !== undefined || options.untilQuest !== undefined
      || options.classId !== undefined || options.completeSideQuests || options.forks
      || options.coverAllEvents || options.coverEventLimit !== undefined || options.oracleCoverageGate) {
      throw new Error('--export-milestones 仅支持 --route <战役路线|all>、--max-steps、--seed 与 --out');
    }
    if (options.routeProvided && options.route !== 'all' && !isCampaignRouteName(options.route)) {
      throw new Error('--export-milestones 只支持战役路线或 all');
    }
    return options;
  }
  if (!options.routeProvided
    && (options.matrixClasses || options.classId !== undefined || options.completeSideQuests || options.forks
      || options.coverAllEvents || options.coverEventLimit !== undefined || options.fromSave !== undefined
      || options.oracleCoverageGate)) {
    options.route = 'main';
  }
  if (options.coverEventLimit !== undefined && !options.coverAllEvents) {
    throw new Error('--max-cover-events 需要与 --cover-all-events 一起使用');
  }
  if (options.fromSave !== undefined && options.route === 'all') {
    throw new Error('--from-save 只能与单一战役路线一起使用');
  }
  if (options.matrixClasses) {
    if (options.fromSave !== undefined || options.completeSideQuests || options.forks
      || options.coverAllEvents || options.coverEventLimit !== undefined || options.oracleCoverageGate) {
      throw new Error('--matrix-classes 仅支持 --route <战役路线>、--until-quest、--max-steps、--seed、--class 与 --out');
    }
    if (!isCampaignRouteName(options.route)) {
      throw new Error('--matrix-classes 只支持战役路线');
    }
    return options;
  }
  if (isStaticPlaythroughRouteName(options.route) && (options.untilQuest !== undefined
    || options.fromSave !== undefined || options.classId !== undefined || options.matrixClasses
    || options.completeSideQuests || options.forks || options.coverAllEvents
    || options.coverEventLimit !== undefined || options.oracleCoverageGate)) {
    throw new Error('prologue 路线仅支持 --max-steps、--seed 与 --out');
  }
  return options;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

function formatMegabytes(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}

function checkpointReport(checkpoint: {
  label: string;
  bytes: number;
  format: number;
  actionIndex: number;
  capturedAtMs: number;
  gameTimeMs: number;
  seed: number;
  draws: number;
  savedAt: number | undefined;
  sha256: string;
  summary: PlaythroughStateSummary;
}): ReportCheckpoint {
  return {
    label: checkpoint.label,
    bytes: checkpoint.bytes,
    format: checkpoint.format,
    actionIndex: checkpoint.actionIndex,
    capturedAtMs: checkpoint.capturedAtMs,
    gameTimeMs: checkpoint.gameTimeMs,
    seed: checkpoint.seed,
    draws: checkpoint.draws,
    savedAt: checkpoint.savedAt,
    sha256: checkpoint.sha256,
    mapId: checkpoint.summary.location?.map,
    completedEvents: checkpoint.summary.completedEvents,
    quests: checkpoint.summary.quests,
  };
}

function writeReport(outPath: string | undefined, report: unknown): string | undefined {
  if (!outPath) return undefined;
  const full = path.resolve(process.cwd(), outPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  return full;
}

function appendIssuesRaw(records: PlaythroughIssue[]): void {
  if (!records.length) return;
  const full = path.resolve(process.cwd(), DEFAULT_ISSUES_PATH);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  for (const issue of records) fs.appendFileSync(full, `${JSON.stringify(issue)}\n`, 'utf8');
}

function issueLines(issues: PlaythroughIssue[], limit = 8): string[] {
  const lines = issues.slice(0, limit).map(issue =>
    `  - [${issue.code}/${issue.assertionCode}] step=${issue.step}${issue.questId ? ` quest=${issue.questId}` : ''}${issue.eventId ? ` event=${issue.eventId}` : ''}${issue.mapId ? ` @${issue.mapId}(${issue.x ?? 0},${issue.y ?? 0})` : ''} ${issue.message}`,
  );
  if (issues.length > limit) lines.push(`  - … 另有 ${issues.length - limit} 条，详见 ${DEFAULT_ISSUES_PATH}`);
  return lines;
}

function toCampaignRouteReport(result: CampaignPlaythroughResult): CampaignRouteReport {
  return {
    route: result.route,
    status: result.status,
    success: result.status === 'completed' && result.issues.length === 0,
    stopReason: result.stopReason,
    untilQuest: result.untilQuest,
    reachedTarget: result.reachedTarget,
    mainCompleted: result.mainCompleted,
    completedQuests: result.completedQuests,
    steps: result.steps,
    durationMs: result.durationMs,
    issues: result.issues,
    coverage: result.coverage,
    coverageSummary: result.coverageSummary,
    ...(result.lastCheckpointPath ? { lastCheckpointPath: result.lastCheckpointPath } : {}),
    exportedMilestones: result.exportedMilestones,
    ...(result.sideQuests ? { sideQuests: result.sideQuests } : {}),
    ...(result.forks ? { forks: result.forks } : {}),
    ...(result.coverEventsExecuted !== undefined ? { coverEventsExecuted: result.coverEventsExecuted } : {}),
    ...(result.repeatQuests ? { repeatQuests: result.repeatQuests } : {}),
    oracle: result.oracle,
    actions: result.actions,
    checkpointSummary: result.checkpoints.map(checkpoint => ({
      label: checkpoint.label,
      bytes: checkpoint.bytes,
      format: checkpoint.format,
      sha256: checkpoint.sha256,
      actionIndex: checkpoint.actionIndex,
    })),
  };
}

function printCampaignReport(report: CampaignReport, outPath: string | undefined): void {
  const lines: string[] = [`自动通关模式：${report.mode}，路线 ${report.routes.length} 条，耗时 ${report.durationMs.toFixed(0)} ms`];
  for (const route of report.routes) {
    lines.push(
      `- ${route.route} → ${route.untilQuest}：${route.success ? '完成' : '失败'}（主线完成 ${route.mainCompleted}，步数 ${route.steps}，动作 ${route.actions.length}，问题 ${route.issues.length}）`,
    );
    lines.push(`  停止原因：${route.stopReason}`);
    lines.push(`  覆盖：${route.coverageSummary}`);
    if (route.lastCheckpointPath) lines.push(`  最后稳定存档：${route.lastCheckpointPath}`);
    if (route.exportedMilestones.length > 0) {
      lines.push(`  里程碑：${route.exportedMilestones.map(milestone => milestone.id).join(', ')}`);
    }
    if (route.sideQuests) {
      const blocked = route.sideQuests.blocked;
      lines.push(`  支线收尾：${route.sideQuests.completed}/${route.sideQuests.expected}${blocked.length > 0 ? `，未完成 ${blocked.length} 条` : ''}`);
    }
    if (route.forks) {
      const executedCases = route.forks.cases.filter(entry => entry.executed).length;
      lines.push(`  选择分叉：检查点 ${route.forks.checkpointsRecorded} 个，重放 case ${route.forks.cases.length} 个，实际执行 ${executedCases} 个，台账 choiceCases ${route.forks.executedChoiceCases.length} 个`);
    }
    if (route.repeatQuests) {
      const done = route.repeatQuests.filter(entry => entry.completedCycles >= 2).length;
      lines.push(`  重复任务二周期：${done}/${route.repeatQuests.length}`);
    }
    if (route.oracle) {
      const evaluatedCodes = Object.entries(route.oracle.evaluated).filter(([, count]) => (count ?? 0) > 0).map(([code, count]) => `${code}×${count}`);
      const missingCodes = Object.entries(route.oracle.missing).filter(([, count]) => (count ?? 0) > 0).map(([code, count]) => `${code}×${count}`);
      lines.push(`  独立断言器：评估 [${evaluatedCodes.join(', ') || '无'}]，缺失 [${missingCodes.join(', ') || '无'}]，未内联 [${route.oracle.unobserved.map(entry => entry.code).join(', ') || '无'}]，问题 ${route.oracle.issues}`);
      if (route.oracle.gaps.length > 0) lines.push(`  断言器观测缺口：${route.oracle.gaps.length} 项（详见报告 oracle.gaps）`);
    }
  }
  if (report.unionCoverage && report.routes.length > 1) {
    lines.push(`多路线合并覆盖：${report.unionCoverageSummary ?? ''}`);
    for (const [category, diff] of Object.entries(report.unionCoverage.diffs)) {
      if (diff.missing.length === 0 && diff.unexpected.length === 0) continue;
      lines.push(`  缺口 ${category}：缺 ${diff.missing.length}，多出 ${diff.unexpected.length}${diff.missing.length > 0 ? `（${diff.missing.slice(0, 12).join(', ')}${diff.missing.length > 12 ? ' …' : ''}）` : ''}`);
    }
  }
  if (report.exportedMilestones.length > 0 || report.missingMilestones.length > 0) {
    lines.push(`里程碑导出：${report.exportedMilestones.length}/${PLAYTHROUGH_MILESTONES.length}`);
    if (report.missingMilestones.length > 0) {
      lines.push(`未导出里程碑：${report.missingMilestones.map(milestone => `${milestone.id}(${milestone.untilQuest})`).join(', ')}`);
    }
  }
  lines.push(`问题合计：${report.issues.length}`);
  lines.push(...issueLines(report.issues));
  if (outPath) lines.push(`报告：${outPath}`);
  for (const line of lines) console.log(line);
}

function printPrologueSummary(report: PrologueReport, outPath: string | undefined): void {
  const lines: string[] = [];
  lines.push(`自动通关路线：${report.route}`);
  lines.push(`结果：${report.success ? '完成' : '失败'}`);
  lines.push(`步骤：已执行 ${report.executedSteps}/${report.plannedSteps}`);
  lines.push(`耗时：总 ${report.durationMs.toFixed(1)} ms，路线 ${report.routeDurationMs.toFixed(1)} ms`);
  lines.push(
    `存档：最后 ${formatBytes(report.saveBytes.lastCheckpoint)}，最大 ${formatBytes(report.saveBytes.maxCheckpoint)}，检查点 ${report.saveBytes.checkpoints} 个` +
      (report.saveBytes.roundtrip !== undefined ? `，往返读档 ${formatBytes(report.saveBytes.roundtrip)}` : ''),
  );
  lines.push(
    `内存：RSS ${formatMegabytes(report.memory.rssAfterBytes)}（前 ${formatMegabytes(report.memory.rssBeforeBytes)}），` +
      `heapUsed ${formatMegabytes(report.memory.heapUsedAfterBytes)}，maxRSS ${formatMegabytes(report.memory.maxRssBytes)}`,
  );
  const popupSteps = report.observations.filter(step => step.popups.length > 0);
  const finalPopups = popupSteps.at(-1)?.popups ?? [];
  lines.push(`弹窗：${finalPopups.map(popup => `${popup.kind}:${popup.questId}`).join(' → ') || '无'}`);
  lines.push(`动作：${report.actions.length} 次，观察步骤 ${report.observations.length} 条`);
  lines.push(`问题：${report.issues.length}`);
  for (const issue of report.issues) {
    const where = issue.step ? ` @${issue.step}` : '';
    lines.push(`  - [${issue.code}]${where} ${issue.message}`);
  }
  if (outPath) lines.push(`报告：${outPath}`);
  for (const line of lines) console.log(line);
}

async function runPrologue(options: CliOptions): Promise<number> {
  const startedAtMs = performance.now();
  const memoryBefore = process.memoryUsage();
  const content = loadOfficialQuestContent();
  const harness = createPlaythroughHarness({ content, targetQuestId: 'grafton-mission' });
  const issues: CliIssue[] = [];
  let roundtrip: ReportRoundtrip | undefined;
  try {
    const result = await runPlaythroughRoute(harness, 'prologue', {
      ...(options.maxSteps !== undefined ? { maxSteps: options.maxSteps } : {}),
    });
    if (result.failure) {
      issues.push({
        code: 'ROUTE_FAILED',
        message: result.failure.message,
        step: result.failure.stepName,
        actionIndex: result.failure.actionIndex,
        ...(result.failure.lastCheckpoint ? { lastCheckpoint: result.failure.lastCheckpoint } : {}),
      });
    } else {
      try {
        harness.assertNoPendingChoices();
      } catch (error) {
        issues.push({ code: 'PENDING_CHOICES', message: error instanceof Error ? error.message : String(error) });
      }
      try {
        const { save, restored } = await harness.saveLoadRoundtrip('final');
        try {
          const restoredSummary = restored.summary();
          roundtrip = {
            label: save.label,
            bytes: save.bytes,
            format: save.format,
            sha256: save.sha256,
            restoredMap: restoredSummary.location?.map,
            restoredQuests: restoredSummary.quests,
          };
        } finally {
          restored.dispose();
        }
      } catch (error) {
        issues.push({ code: 'SAVE_ROUNDTRIP', message: error instanceof Error ? error.message : String(error) });
      }
    }
    for (const entry of harness.log.errors) {
      issues.push({
        code: 'DIRECTOR_ERROR',
        message: entry.error instanceof Error ? entry.error.message : String(entry.error),
      });
    }
    const memoryAfter = process.memoryUsage();
    const checkpoints = harness.checkpoints.map(checkpointReport);
    const lastCheckpointBytes = checkpoints.at(-1)?.bytes ?? 0;
    const maxCheckpointBytes = checkpoints.reduce((max, checkpoint) => Math.max(max, checkpoint.bytes), 0);
    const report: PrologueReport = {
      mode: 'prologue',
      route: options.route,
      status: result.status,
      success: result.status === 'completed' && issues.length === 0,
      plannedSteps: result.plannedSteps,
      executedSteps: result.executedSteps,
      durationMs: performance.now() - startedAtMs,
      routeDurationMs: result.durationMs,
      memory: {
        rssBeforeBytes: memoryBefore.rss,
        rssAfterBytes: memoryAfter.rss,
        heapUsedAfterBytes: memoryAfter.heapUsed,
        maxRssBytes: process.resourceUsage().maxRSS * 1024,
      },
      saveBytes: {
        lastCheckpoint: lastCheckpointBytes,
        maxCheckpoint: maxCheckpointBytes,
        checkpoints: checkpoints.length,
        ...(roundtrip ? { roundtrip: roundtrip.bytes } : {}),
      },
      checkpoints,
      ...(roundtrip ? { roundtrip } : {}),
      issues,
      actions: result.actions,
      observations: result.observations.map(step => ({
        index: step.index,
        name: step.name,
        kind: step.kind,
        durationMs: step.durationMs,
        gameTimeMs: step.gameTimeMs,
        actionIndex: step.actionIndex,
        summary: step.summary,
        ...(step.pendingPopup ? { pendingPopup: { kind: step.pendingPopup.kind, questId: step.pendingPopup.questId } } : {}),
        pendingChoices: step.pendingChoices,
        popups: step.popups,
      })),
    };
    for (const issue of issues) {
      const record: PlaythroughIssue = {
        code: issue.code,
        assertionCode: /ROUTE_FAILED/.test(issue.code) ? 'I-05_CHAIN_LIVENESS' : 'PROLOGUE_RUN',
        message: issue.message,
        route: 'prologue',
        step: result.executedSteps,
        seed: harness.seed,
        draws: harness.randomDraws,
        actionIndex: issue.actionIndex ?? null,
        ...(issue.lastCheckpoint ? { lastCheckpoint: issue.lastCheckpoint } : {}),
        actionLog: result.actions.slice(-80).map(action => ({
          index: action.index,
          kind: action.kind,
          name: action.name,
          params: action.params,
          ...(action.result !== undefined ? { result: action.result } : {}),
          ...(action.error !== undefined ? { error: action.error } : {}),
        })),
        reproduceCommand: 'node tools/run-story-playthrough.ts --route prologue',
      };
      appendIssuesRaw([record]);
    }
    const outPath = writeReport(options.out, report);
    printPrologueSummary(report, outPath);
    return report.success ? 0 : 1;
  } finally {
    harness.dispose();
  }
}

interface ClassMatrixReport {
  mode: 'class-matrix';
  route: CampaignRouteName;
  untilQuest: string;
  classes: CampaignClassMatrixResult['classes'];
  coverage: CampaignClassMatrixResult['coverage'];
  coverageSummary: string;
  issues: PlaythroughIssue[];
  durationMs: number;
}

function printClassMatrixReport(report: ClassMatrixReport, outPath: string | undefined): void {
  const lines: string[] = [
    `职业矩阵：路线 ${report.route}，切片直到 ${report.untilQuest}，职业 ${report.classes.length} 个，耗时 ${report.durationMs.toFixed(0)} ms`,
  ];
  for (const row of report.classes) {
    lines.push(
      `- ${row.classId}(${row.className})：${row.status === 'completed' ? '完成' : '失败'}（任务 ${row.completedQuests}，步数 ${row.steps}，问题 ${row.issues.length}，耗时 ${row.durationMs.toFixed(0)} ms）`,
    );
    lines.push(`  职业奖励任务：${row.classRewardQuestsCompleted.join(', ') || '无'}；获得：${row.classRewardItemsObtained.join(', ') || '无'}；穿戴：${row.equippedClassRewardItems.join(', ') || '无'}`);
    lines.push(`  equipped-item-shortcut：${row.shortcutQuestsCompleted.join(', ') || '无'}；换装姿态：${row.posesExecuted.join(', ') || '无'}`);
    lines.push(`  覆盖：${row.coverageSummary}`);
  }
  lines.push(`合计覆盖：${report.coverageSummary}`);
  lines.push(`问题合计：${report.issues.length}`);
  lines.push(...issueLines(report.issues));
  if (outPath) lines.push(`报告：${outPath}`);
  for (const line of lines) console.log(line);
}

function validateCampaignInput(
  content: ReturnType<typeof loadOfficialQuestContent>,
  options: CliOptions,
  untilQuest: string | undefined,
): string | undefined {
  if (options.fromSave !== undefined && !fs.existsSync(path.resolve(options.fromSave))) {
    return `找不到存档文件：${options.fromSave}`;
  }
  if (untilQuest !== undefined && !content.campaign.quests.some(quest => quest.id === untilQuest)) {
    return `未知任务：${untilQuest}`;
  }
  if (options.classId !== undefined && !content.storyClasses.classes.some(entry => entry.id === options.classId)) {
    return `未知职业：${options.classId}`;
  }
  return undefined;
}

async function runClassMatrix(options: CliOptions): Promise<number> {
  if (!isCampaignRouteName(options.route)) {
    console.error('--matrix-classes 只支持战役路线');
    return 2;
  }
  const untilQuest = options.untilQuest ?? 'quest-44';
  const content = loadOfficialQuestContent();
  const invalid = validateCampaignInput(content, options, untilQuest);
  if (invalid) {
    console.error(`参数错误：${invalid}`);
    return 2;
  }
  const result = await runCampaignClassMatrix({
    route: options.route,
    untilQuest,
    content,
    ...(options.maxSteps !== undefined ? { maxSteps: options.maxSteps } : {}),
    ...(options.seed !== undefined ? { seed: options.seed } : {}),
    ...(options.classId !== undefined ? { classes: [options.classId] } : {}),
  });
  const report: ClassMatrixReport = {
    mode: 'class-matrix',
    route: result.route,
    untilQuest,
    classes: result.classes,
    coverage: result.coverage,
    coverageSummary: result.coverageSummary,
    issues: result.issues,
    durationMs: result.durationMs,
  };
  const outPath = writeReport(options.out, report);
  printClassMatrixReport(report, outPath);
  const failed = report.classes.some(row => row.status !== 'completed') || report.issues.length > 0;
  return failed ? 1 : 0;
}

async function runCampaign(options: CliOptions, routes: CampaignRouteName[]): Promise<number> {
  if (options.fromSave && routes.length > 1) {
    console.error('--from-save 只能与单一战役路线一起使用');
    return 2;
  }
  const content = loadOfficialQuestContent();
  const invalid = validateCampaignInput(content, options, options.untilQuest);
  if (invalid) {
    console.error(`参数错误：${invalid}`);
    return 2;
  }
  const startedAt = performance.now();
  const reports: CampaignRouteReport[] = [];
  const allIssues: PlaythroughIssue[] = [];
  for (const route of routes) {
    const result = await runCampaignPlaythrough({
      route,
      content,
      ...(options.untilQuest !== undefined ? { untilQuest: options.untilQuest } : {}),
      ...(options.maxSteps !== undefined ? { maxSteps: options.maxSteps } : {}),
      ...(options.seed !== undefined ? { seed: options.seed } : {}),
      ...(options.classId !== undefined ? { classId: options.classId } : {}),
      ...(options.completeSideQuests ? { completeSideQuests: true, sideQuestsDuringRoute: true } : {}),
      ...(options.forks ? { forks: true } : {}),
      ...(options.coverAllEvents ? { coverAllEvents: true } : {}),
      ...(options.coverEventLimit !== undefined ? { coverEventLimit: options.coverEventLimit } : {}),
      ...(options.oracleCoverageGate ? { oracleCoverageGate: true } : {}),
      ...(options.fromSave !== undefined ? { fromSavePath: options.fromSave } : {}),
    });
    try {
      reports.push(toCampaignRouteReport(result));
      allIssues.push(...result.issues);
    } finally {
      result.harness.dispose();
    }
  }
  const unionCoverage = reports.length > 1
    ? mergeCampaignCoverageReports(reports.map(route => route.coverage), 'all', `合并 ${reports.length} 条路线`)
    : undefined;
  const report: CampaignReport = {
    mode: 'campaign',
    routes: reports,
    issues: allIssues,
    exportedMilestones: [],
    missingMilestones: [],
    ...(unionCoverage ? {
      unionCoverage,
      unionCoverageSummary: formatCoverageSummary(unionCoverage),
    } : {}),
    durationMs: performance.now() - startedAt,
  };
  const outPath = writeReport(options.out, report);
  printCampaignReport(report, outPath);
  const failed = reports.some(route => !route.success) || allIssues.length > 0;
  return failed ? 1 : 0;
}

async function exportMilestones(options: CliOptions): Promise<number> {
  const startedAt = performance.now();
  const content = loadOfficialQuestContent();
  try {
    validateMilestones(new Set(content.campaign.quests.map(quest => quest.id)));
  } catch (error) {
    console.error(`里程碑配置无效：${error instanceof Error ? error.message : String(error)}`);
    return 2;
  }
  const selectedRoutes: CampaignRouteName[] =
    options.routeProvided && isCampaignRouteName(options.route)
      ? [options.route]
      : [...CAMPAIGN_ROUTE_NAMES];
  const requested = PLAYTHROUGH_MILESTONES.filter(milestone => selectedRoutes.includes(milestone.route));
  const exported: ExportedMilestone[] = [];
  const routes: CampaignRouteReport[] = [];
  const allIssues: PlaythroughIssue[] = [];
  for (const route of selectedRoutes) {
    const milestones = requested.filter(milestone => milestone.route === route);
    if (!milestones.length) continue;
    const profile = campaignRouteProfile(route);
    const result = await runCampaignPlaythrough({
      route,
      untilQuest: profile.untilQuest,
      content,
      milestones,
      milestoneDir: DEFAULT_MILESTONE_DIR,
      ...(options.maxSteps !== undefined ? { maxSteps: options.maxSteps } : {}),
      ...(options.seed !== undefined ? { seed: options.seed } : {}),
    });
    try {
      routes.push(toCampaignRouteReport(result));
      allIssues.push(...result.issues);
      exported.push(...result.exportedMilestones);
    } finally {
      result.harness.dispose();
    }
  }
  const exportedIds = new Set(exported.map(milestone => milestone.id));
  const missingMilestones = requested.filter(milestone => !exportedIds.has(milestone.id));
  const report: CampaignReport = {
    mode: 'milestones',
    routes,
    issues: allIssues,
    exportedMilestones: exported,
    missingMilestones,
    durationMs: performance.now() - startedAt,
  };
  const manifestPath = path.resolve(process.cwd(), DEFAULT_MILESTONE_DIR, '_manifest.json');
  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
  fs.writeFileSync(manifestPath, `${JSON.stringify({ exported, missingMilestones }, null, 2)}\n`, 'utf8');
  const outPath = writeReport(options.out, report);
  printCampaignReport(report, outPath);
  return missingMilestones.length === 0 && allIssues.length === 0 ? 0 : 1;
}

function collectCoverageReports(value: unknown, source: string, target: CampaignCoverageReport[]): void {
  if (Array.isArray(value)) {
    for (const entry of value) collectCoverageReports(entry, source, target);
    return;
  }
  if (!value || typeof value !== 'object') return;
  const record = value as Record<string, unknown>;
  if (Array.isArray(record.routes)) {
    collectCoverageReports(record.routes, source, target);
    return;
  }
  const isCoverage = (value: unknown): value is CampaignCoverageReport => {
    if (!value || typeof value !== 'object') return false;
    const candidate = value as Record<string, unknown>;
    return !!candidate.expectedIds && typeof candidate.expectedIds === 'object'
      && !Array.isArray(candidate.expectedIds)
      && !!candidate.executedIds && typeof candidate.executedIds === 'object'
      && !Array.isArray(candidate.executedIds);
  };
  const coverage = record.coverage;
  if (isCoverage(coverage)) {
    target.push({ ...coverage, route: coverage.route ?? source });
    return;
  }
  if (isCoverage(record)) {
    target.push(record);
  }
}

function runMergeReports(options: CliOptions): number {
  const reports: CampaignCoverageReport[] = [];
  for (const input of options.mergeReports) {
    const full = path.resolve(process.cwd(), input);
    let parsed: unknown;
    try {
      parsed = JSON.parse(fs.readFileSync(full, 'utf8')) as unknown;
    } catch (error) {
      console.error(`读取报告失败：${input}（${error instanceof Error ? error.message : String(error)}）`);
      return 2;
    }
    const before = reports.length;
    collectCoverageReports(parsed, input, reports);
    if (reports.length === before) {
      console.error(`报告中没有可合并的 coverage：${input}`);
      return 2;
    }
  }
  const merged = mergeCampaignCoverageReports(
    reports,
    'merged',
    `合并 ${options.mergeReports.length} 份报告（${reports.length} 条覆盖记录）`,
  );
  const summary = formatCoverageSummary(merged);
  const lines = [
    `覆盖报告合并：${options.mergeReports.length} 份文件，${reports.length} 条记录`,
    `覆盖：${summary}`,
  ];
  for (const [category, diff] of Object.entries(merged.diffs)) {
    if (diff.missing.length === 0 && diff.unexpected.length === 0) continue;
    lines.push(`  缺口 ${category}：缺 ${diff.missing.length}，多出 ${diff.unexpected.length}${diff.missing.length > 0 ? `（${diff.missing.slice(0, 12).join(', ')}${diff.missing.length > 12 ? ' …' : ''}）` : ''}`);
  }
  if (options.out) {
    const outPath = path.resolve(process.cwd(), options.out);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, `${JSON.stringify({
      mode: 'merged-coverage',
      sources: options.mergeReports,
      unionCoverage: merged,
      unionCoverageSummary: summary,
    }, null, 2)}\n`, 'utf8');
    lines.push(`报告：${outPath}`);
  }
  for (const line of lines) console.log(line);
  return merged.complete ? 0 : 1;
}

async function main(argv: string[]): Promise<number> {
  let options: CliOptions;
  try {
    options = parseArgs(argv);
  } catch (error) {
    console.error(`参数错误：${error instanceof Error ? error.message : String(error)}`);
    console.error(USAGE);
    return 2;
  }
  if (options.help) {
    console.log(USAGE);
    return 0;
  }
  if (options.mergeReports.length > 0) return runMergeReports(options);
  try {
    if (options.exportMilestones) return await exportMilestones(options);
    if (options.matrixClasses) return await runClassMatrix(options);
    if (isStaticPlaythroughRouteName(options.route)) {
      return await runPrologue(options);
    }
    const routes: CampaignRouteName[] = options.route === 'all'
      ? [...CAMPAIGN_ROUTE_NAMES]
      : [options.route as CampaignRouteName];
    return await runCampaign(options, routes);
  } catch (error) {
    console.error(`执行失败：${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2));
}
