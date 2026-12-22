import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PLAYTHROUGH_ROUTE_NAMES,
  isPlaythroughRouteName,
  routeSteps,
  runPlaythroughRoute,
} from '../tests/support/playthrough-routes.ts';
import {
  createPlaythroughHarness,
  type PlaythroughAction,
  type PlaythroughStateSummary,
} from '../tests/support/playthrough-harness.ts';
import { loadOfficialQuestContent } from '../tests/support/story-test-runtime.ts';

interface CliOptions {
  route: string;
  out?: string;
  maxSteps?: number;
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

interface PlaythroughReport {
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

const USAGE = [
  '用法：node tools/run-story-playthrough.ts [--route prologue] [--out <路径>] [--max-steps <正整数>]',
  `支持的路线：${PLAYTHROUGH_ROUTE_NAMES.join(', ')}（默认 prologue）`,
  '  --out <路径>       写出完整 JSON 报告（动作日志、观察、检查点摘要）',
  '  --max-steps <n>    最多执行多少条路线步骤（默认等于路线步数）',
].join('\n');

function parsePositiveInteger(raw: string, flag: string): number {
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`${flag} 需要正整数，收到：${raw}`);
  return value;
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = { route: 'prologue', help: false };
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
    if (flag === '--help' || flag === '-h') {
      options.help = true;
      continue;
    }
    if (flag === '--route') {
      options.route = takeValue();
      continue;
    }
    if (flag === '--out') {
      options.out = takeValue();
      continue;
    }
    if (flag === '--max-steps') {
      options.maxSteps = parsePositiveInteger(takeValue(), flag);
      continue;
    }
    throw new Error(`未知参数：${raw}`);
  }
  if (options.help) return options;
  const supported = routeSteps(options.route);
  if (!supported.length) throw new Error(`路线 ${options.route} 没有步骤`);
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

function printSummary(report: PlaythroughReport, outPath: string | undefined): void {
  const lines: string[] = [];
  lines.push(`自动通关路线：${report.route}`);
  lines.push(`结果：${report.success ? '完成' : '失败'}`);
  lines.push(`步骤：已执行 ${report.executedSteps}/${report.plannedSteps}`);
  lines.push(
    `耗时：总 ${report.durationMs.toFixed(1)} ms，路线 ${report.routeDurationMs.toFixed(1)} ms`,
  );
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
  lines.push(
    `弹窗：${finalPopups.map(popup => `${popup.kind}:${popup.questId}`).join(' → ') || '无'}`,
  );
  lines.push(`动作：${report.actions.length} 次，观察步骤 ${report.observations.length} 条`);
  lines.push(`问题：${report.issues.length}`);
  for (const issue of report.issues) {
    const where = issue.step ? ` @${issue.step}` : '';
    lines.push(`  - [${issue.code}]${where} ${issue.message}`);
  }
  if (outPath) lines.push(`报告：${outPath}`);
  for (const line of lines) console.log(line);
}

async function main(argv: string[]): Promise<number> {
  let options: CliOptions;
  try {
    options = parseArgs(argv);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`参数错误：${message}`);
    console.error(USAGE);
    return 2;
  }
  if (options.help) {
    console.log(USAGE);
    return 0;
  }
  if (!isPlaythroughRouteName(options.route)) {
    console.error(`未知路线：${options.route}`);
    console.error(USAGE);
    return 2;
  }

  const startedAtMs = performance.now();
  const memoryBefore = process.memoryUsage();
  const content = loadOfficialQuestContent();
  const harness = createPlaythroughHarness({
    content,
    targetQuestId: 'grafton-mission',
  });
  const issues: CliIssue[] = [];
  let roundtrip: ReportRoundtrip | undefined;
  try {
    const result = await runPlaythroughRoute(harness, options.route, {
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
        issues.push({
          code: 'SAVE_ROUNDTRIP',
          message: error instanceof Error ? error.message : String(error),
        });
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
    const report: PlaythroughReport = {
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
    let outPath: string | undefined;
    if (options.out) {
      outPath = path.resolve(process.cwd(), options.out);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    }
    printSummary(report, outPath);
    return report.success ? 0 : 1;
  } finally {
    harness.dispose();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2));
}