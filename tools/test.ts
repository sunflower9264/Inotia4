import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import {
  PLAYTHROUGH_SIMULATION_HINT,
  filterPlaythroughSimulationTests,
  isPlaythroughSimulationTest,
  stripPlaythroughSimulationFlag,
} from './playthrough-simulation.ts';

type Execute = (command: string, args: string[], options: { cwd: string; stdio: 'inherit' }) => {
  status: number | null;
  error?: Error;
  signal?: string | null;
};

const usage = '请指定相关测试文件：npm test -- tests/example.test.ts；受影响测试：npm run test:affected；全量测试：npm run test:all';

/**
 * Windows 上直接 `spawnSync('npm')` 会 ENOENT：npm 实际是 `npm.cmd`，而 Node 不允许
 * 不经 shell 执行 .cmd。交给 shell 解析，含空格的参数自行加引号。
 */
const isWindows = process.platform === 'win32';
const quoteForShell = (value: string): string => (isWindows && /\s/.test(value) ? `"${value}"` : value);
const runCommand: Execute = (command, args, options) => {
  if (!isWindows) return spawnSync(command, args, options);
  // 参数拼进命令行再交给 shell，避免 shell + args 数组触发的 DEP0190 警告。
  return spawnSync([quoteForShell(command), ...args.map(quoteForShell)].join(' '), { ...options, shell: true });
};

function selectTests(args: string[], root: string): string[] {
  if (!args.length) throw new Error(usage);
  const directory = path.join(root, 'tests');
  if (args.length === 1 && args[0] === '--all') {
    const files = fs.readdirSync(directory, { withFileTypes: true })
      .filter(entry => entry.isFile() && entry.name.endsWith('.test.ts'))
      .map(entry => path.join('tests', entry.name)).sort();
    if (!files.length) throw new Error('tests/ 中没有 .test.ts 文件');
    return files;
  }
  const files = args.map(argument => {
    const file = path.resolve(root, argument);
    if (argument.startsWith('-') || path.dirname(file) !== directory || !file.endsWith('.test.ts')
      || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      throw new Error(`无效测试文件：${argument}。${usage}`);
    }
    return path.relative(root, file);
  });
  return [...new Set(files)];
}

function selectPlaythroughSimulationTests(root: string): string[] {
  const directory = path.join(root, 'tests');
  const candidates = fs.readdirSync(directory, { withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name.endsWith('.test.ts'))
    .map(entry => path.join('tests', entry.name))
    .sort();
  const marked = candidates.filter(file => isPlaythroughSimulationTest(root, file));
  if (!marked.length) throw new Error(`tests/ 中没有带 @playthrough-sim 标记的测试。${PLAYTHROUGH_SIMULATION_HINT}`);
  return marked;
}

export function runTests(args: string[], root: string, execute: Execute = runCommand,
  report: (message: string) => void = console.error): number {
  try {
    const { allow, rest } = stripPlaythroughSimulationFlag(args);
    const onlySimulation = rest.includes('--only-playthrough-sim');
    const restArgs = rest.filter(arg => arg !== '--only-playthrough-sim');
    if (onlySimulation && restArgs.length > 0) {
      throw new Error(`--only-playthrough-sim 会自动发现全部标记测试，不能与其他参数混用。${usage}`);
    }
    if (restArgs[0] === '--affected') {
      const forwarded = allow ? ['--allow-playthrough-sim', ...restArgs.slice(1)] : restArgs.slice(1);
      const result = execute(process.execPath, ['tools/test-affected.ts', ...forwarded], { cwd: root, stdio: 'inherit' });
      if (result.error) throw result.error;
      if (result.signal) throw new Error(`${process.execPath} 被信号 ${result.signal} 中断`);
      return result.status ?? 1;
    }
    const allMode = restArgs.length === 1 && restArgs[0] === '--all';
    let files = onlySimulation ? selectPlaythroughSimulationTests(root) : selectTests(restArgs, root);
    if (onlySimulation) {
      report(`[test] 自动发现 ${files.length} 个模拟真实游玩测试：${files.join(', ')}`);
    }
    if (!allow && !onlySimulation) {
      if (allMode) {
        const filtered = filterPlaythroughSimulationTests(root, files, false);
        files = filtered.kept;
        if (filtered.skipped.length > 0) {
          report(`[test] 已跳过 ${filtered.skipped.length} 个模拟真实游玩测试：${filtered.skipped.join(', ')}。${PLAYTHROUGH_SIMULATION_HINT}`);
        }
      } else {
        const marked = files.filter(file => isPlaythroughSimulationTest(root, file));
        if (marked.length > 0) throw new Error(`${PLAYTHROUGH_SIMULATION_HINT}（${marked.join(', ')}）`);
      }
    }
    if (!files.length) throw new Error(`没有可运行的测试文件。${PLAYTHROUGH_SIMULATION_HINT}`);
    const steps: [string, string[]][] = [
      ['npm', ['run', 'typecheck']],
      [process.execPath, ['--test', ...files]]
    ];
    for (const [command, parameters] of steps) {
      const result = execute(command, parameters, { cwd: root, stdio: 'inherit' });
      if (result.error) throw result.error;
      if (result.signal) throw new Error(`${command} 被信号 ${result.signal} 中断`);
      if (result.status !== 0) return result.status ?? 1;
    }
    return 0;
  } catch (error) {
    report(error instanceof Error ? error.message : String(error));
    return 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('../', import.meta.url));
  process.exitCode = runTests(process.argv.slice(2), path.resolve(root));
}
