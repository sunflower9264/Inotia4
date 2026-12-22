import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const HOOKS_DIR = '.githooks';

const INHERITED_GIT_ENV = [
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_COMMON_DIR',
  'GIT_INDEX_FILE',
  'GIT_PREFIX',
  'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'GIT_NAMESPACE',
];

function gitEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  for (const key of INHERITED_GIT_ENV) delete env[key];
  return env;
}

export function setupGitHooks(root: string): { configured: boolean; skipped?: string } {
  if (!fs.existsSync(path.join(root, '.git'))) {
    return { configured: false, skipped: 'not a git repository' };
  }
  const hooksDir = path.join(root, HOOKS_DIR);
  if (!fs.existsSync(hooksDir)) {
    throw new Error(`缺少钩子目录：${HOOKS_DIR}`);
  }

  if (process.platform !== 'win32') {
    for (const name of ['pre-commit', 'pre-push']) {
      const hookPath = path.join(hooksDir, name);
      if (fs.existsSync(hookPath)) fs.chmodSync(hookPath, 0o755);
    }
  }

  const current = spawnSync('git', ['config', '--get', 'core.hooksPath'], { cwd: root, encoding: 'utf8', env: gitEnv() });
  if (current.status === 0 && current.stdout.trim() === HOOKS_DIR) {
    return { configured: true };
  }

  const update = spawnSync('git', ['config', 'core.hooksPath', HOOKS_DIR], { cwd: root, encoding: 'utf8', env: gitEnv() });
  if (update.error) throw update.error;
  if (update.status !== 0) {
    throw new Error(`设置 git core.hooksPath 失败：${update.stderr.trim()}`);
  }
  return { configured: true };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const result = setupGitHooks(root);
  if (result.configured) {
    console.log(`Git hooks 已启用：core.hooksPath = ${HOOKS_DIR}`);
  } else {
    console.log(`跳过 Git hooks 安装（${result.skipped}）`);
  }
}
