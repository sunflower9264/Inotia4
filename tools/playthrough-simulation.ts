import fs from 'node:fs';
import path from 'node:path';

/** 模拟真实游玩测试的统一标记：默认不运行，除非用户明确要求。 */
export const PLAYTHROUGH_SIMULATION_MARKER = '@playthrough-sim';

export const PLAYTHROUGH_SIMULATION_HINT =
  '这些是模拟真实游玩的测试，默认不运行。只有用户明确要求时才用 npm run test:story-playthrough，'
  + '或给 tools/test.ts / tools/test-affected.ts 加 --allow-playthrough-sim。';

const MARKER_PATTERN = new RegExp(`^\\s*//\\s*${PLAYTHROUGH_SIMULATION_MARKER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);

export function hasPlaythroughSimulationMarker(source: string): boolean {
  return source.split(/\r?\n/).slice(0, 6).some(line => MARKER_PATTERN.test(line));
}

export function isPlaythroughSimulationTest(root: string, relativePath: string): boolean {
  const fullPath = path.join(root, relativePath);
  try {
    const source = fs.readFileSync(fullPath, 'utf8');
    return hasPlaythroughSimulationMarker(source);
  } catch {
    return false;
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
