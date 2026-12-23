import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const CATEGORIES = [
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

function runCli(args: string[]) {
  return spawnSync(process.execPath, ['tools/run-story-playthrough.ts', ...args], {
    cwd: path.resolve(import.meta.dirname, '..'),
    encoding: 'utf8',
  });
}

function emptySets(): Record<string, string[]> {
  return Object.fromEntries(CATEGORIES.map(category => [category, []]));
}

function coverageReport(executed: Record<string, string[]>): Record<string, unknown> {
  const expectedIds = emptySets();
  expectedIds.events = ['event-a'];
  return {
    coverage: {
      route: 'test',
      stopReason: 'test',
      expectedIds,
      executedIds: { ...emptySets(), ...executed },
      counts: {},
      diffs: Object.fromEntries(CATEGORIES.map(category => [category, { reasons: {} }])),
      missingWithReasons: {},
      complete: false,
    },
  };
}

test('CLI 帮助列出合并与覆盖参数，不再暴露死别名', () => {
  const result = runCli(['--help']);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /--merge-report/);
  assert.match(result.stdout, /--cover-all-events/);
  assert.match(result.stdout, /--oracle-coverage-gate/);
  assert.doesNotMatch(result.stdout, /--side-quests-during-route/);
});

test('CLI 参数组合错误在启动模拟前返回参数错误码 2', () => {
  for (const args of [
    ['--max-cover-events', '10'],
    ['--route', 'prologue', '--until-quest', 'quest-1'],
    ['--route', 'prologue', '--export-milestones'],
    ['--matrix-classes', '--cover-all-events'],
    ['--route', 'main', '--until-quest', 'does-not-exist'],
    ['--from-save', '/nonexistent-save.json'],
    ['--export-milestones', '--oracle-coverage-gate'],
    ['--matrix-classes', '--oracle-coverage-gate'],
  ]) {
    const result = runCli(args);
    assert.equal(result.status, 2, `${args.join(' ')} 应返回 2，实际 ${result.status}：${result.stderr}`);
    assert.match(result.stderr, /参数错误/);
  }
});

test('CLI --merge-report 合并多份报告的真实 executedIds', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inoita-merge-report-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const first = path.join(dir, 'first.json');
  const second = path.join(dir, 'second.json');
  const out = path.join(dir, 'merged.json');
  fs.writeFileSync(first, JSON.stringify(coverageReport({ events: ['event-a'] })));
  fs.writeFileSync(second, JSON.stringify(coverageReport({ events: [] })));
  const result = runCli(['--merge-report', first, '--merge-report', second, '--out', out]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /events 1\/1/);
  const merged = JSON.parse(fs.readFileSync(out, 'utf8')) as {
    mode: string;
    unionCoverage: { complete: boolean; executedIds: { events: string[] } };
  };
  assert.equal(merged.mode, 'merged-coverage');
  assert.equal(merged.unionCoverage.complete, true);
  assert.deepEqual(merged.unionCoverage.executedIds.events, ['event-a']);
});
