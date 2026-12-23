import fs from 'node:fs';
import path from 'node:path';

/** 模拟真实游玩测试的统一标记：默认不运行，除非用户明确要求。 */
export const PLAYTHROUGH_SIMULATION_MARKER = '@playthrough-sim';

export const PLAYTHROUGH_SIMULATION_HINT =
  '这些是模拟真实游玩的测试，默认不运行。只有用户明确要求时才用 npm run test:story-playthrough，'
  + '或给 tools/test.ts / tools/test-affected.ts 加 --allow-playthrough-sim。';

const MARKER_PATTERN = new RegExp(
  `(?:^|[^A-Za-z0-9_-])${PLAYTHROUGH_SIMULATION_MARKER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9_-])`,
);

/** 只扫描文件开头的连续注释（跳过 BOM 与空白），遇到第一段代码即停止。 */
export function hasPlaythroughSimulationMarker(source: string): boolean {
  const text = source.startsWith('\uFEFF') ? source.slice(1) : source;
  let index = 0;
  while (index < text.length) {
    const char = text[index]!;
    if (/\s/.test(char)) {
      index++;
      continue;
    }
    if (char === '/' && text[index + 1] === '/') {
      const newline = text.indexOf('\n', index + 2);
      const end = newline === -1 ? text.length : newline;
      if (MARKER_PATTERN.test(text.slice(index + 2, end))) return true;
      index = end;
      continue;
    }
    if (char === '/' && text[index + 1] === '*') {
      const closing = text.indexOf('*/', index + 2);
      const end = closing === -1 ? text.length : closing;
      if (MARKER_PATTERN.test(text.slice(index + 2, end))) return true;
      index = closing === -1 ? text.length : closing + 2;
      continue;
    }
    break;
  }
  return false;
}

export function isPlaythroughSimulationTest(root: string, relativePath: string): boolean {
  const fullPath = path.join(root, relativePath);
  try {
    const source = fs.readFileSync(fullPath, 'utf8');
    return hasPlaythroughSimulationMarker(source);
  } catch {
    // 读不到文件时按已标记处理，避免无法确认的文件被默认执行。
    return true;
  }
}

export function filterPlaythroughSimulationTests(
  root: string,
  testFiles: readonly string[],
  allow: boolean,
): { kept: string[]; skipped: string[] } {
  if (allow) return { kept: [...testFiles], skipped: [] };
  const kept: string[] = [];
  const skipped: string[] = [];
  for (const file of testFiles) {
    if (isPlaythroughSimulationTest(root, file)) skipped.push(file);
    else kept.push(file);
  }
  return { kept, skipped };
}

export function stripPlaythroughSimulationFlag(args: readonly string[]): {
  allow: boolean;
  rest: string[];
} {
  let allow = false;
  const rest: string[] = [];
  for (const arg of args) {
    if (arg === '--allow-playthrough-sim') allow = true;
    else rest.push(arg);
  }
  return { allow, rest };
}
