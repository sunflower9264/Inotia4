import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { SAVE_FORMAT } from '../src/domain/save-format.ts';
import {
  assertSequelProgressSaveContract,
  assertSequelStorySaveContract,
  readSequelProgressSaveFile,
  readSequelStorySave,
  SEQUEL_MAINLINE_SAVE_IDS,
  SEQUEL_ORC_BRANCH_VARIANTS,
  SEQUEL_PROGRESS_SAVE_PLAN,
  SEQUEL_STORY_SAVE_SPECS,
} from './support/sequel-story-saves.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('续篇合法存档夹具满足 SAVE_FORMAT、场景前置与完成/跳过兽人支线两套进度契约', () => {
  assert.equal(SAVE_FORMAT, 101);
  assert.equal(SEQUEL_STORY_SAVE_SPECS.length, 25);
  for (const spec of SEQUEL_STORY_SAVE_SPECS) {
    const save = readSequelStorySave(spec.id);
    assert.equal(save.format, SAVE_FORMAT, `${spec.id} 必须以当前 SAVE_FORMAT 保存`);
    assertSequelStorySaveContract(spec.id, save);
  }
  let progressCount = 0;
  for (const orcBranch of SEQUEL_ORC_BRANCH_VARIANTS) {
    for (const mainlineSave of SEQUEL_MAINLINE_SAVE_IDS) {
      for (const through of SEQUEL_PROGRESS_SAVE_PLAN[mainlineSave] ?? []) {
        const save = readSequelProgressSaveFile(mainlineSave, through, orcBranch);
        assert.ok(save, `缺少续篇进度夹具：${mainlineSave} / ${orcBranch} / ${through}`);
        assert.equal(
          save.format,
          SAVE_FORMAT,
          `${mainlineSave} / ${orcBranch} / ${through} 必须以当前 SAVE_FORMAT 保存`,
        );
        assertSequelProgressSaveContract(mainlineSave, through, save, orcBranch);
        progressCount += 1;
      }
    }
  }
  assert.equal(progressCount, 46);

  const completedThrough69 = readSequelProgressSaveFile('mainline-complete-default', 69, 'completed');
  assert.ok(completedThrough69, '缺少完成兽人支线的默认 #69 进度存档');
  for (let order = 33; order <= 38; order++) {
    const questId = `quest-seq-${order}`;
    assert.equal(
      completedThrough69.session.questBook.quests.find(([id]) => id === questId)?.[1].status,
      'completed',
      `默认续篇进度应完成 ${questId}`,
    );
  }
  assert.ok(
    completedThrough69.session.storyWorld.flags.includes('story:sequel:orc-alliance-secured'),
    '默认续篇进度应包含 story:sequel:orc-alliance-secured',
  );

  const skippedThrough69 = readSequelProgressSaveFile('mainline-complete-default', 69, 'skipped');
  assert.ok(skippedThrough69, '缺少跳过兽人支线的默认 #69 进度存档');
  assert.equal(
    skippedThrough69.session.storyWorld.flags.includes('story:sequel:orc-alliance-secured'),
    false,
    '跳过兽人支线的进度不应包含 story:sequel:orc-alliance-secured',
  );
  assert.equal(
    skippedThrough69.session.questBook.quests.find(([id]) => id === 'quest-seq-33')?.[1].status,
    'available',
    '跳过兽人支线后 #S33 应保持可接取',
  );
});

test('续篇存档生成器 --check 校验全部夹具、清单哈希与 SAVE_FORMAT', () => {
  const result = spawnSync(process.execPath, ['tools/generate-sequel-story-saves.ts', '--check'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /25 份场景存档、46 份续篇进度存档/);
});
