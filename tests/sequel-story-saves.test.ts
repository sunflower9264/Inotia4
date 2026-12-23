import assert from 'node:assert/strict';
import test from 'node:test';
import { SAVE_FORMAT } from '../src/domain/save-format.ts';
import {
  assertSequelProgressSaveContract,
  assertSequelStorySaveContract,
  readSequelProgressSaveFile,
  readSequelStorySave,
  SEQUEL_MAINLINE_SAVE_IDS,
  SEQUEL_PROGRESS_SAVE_PLAN,
  SEQUEL_STORY_SAVE_SPECS,
} from './support/sequel-story-saves.ts';

test('续篇合法存档夹具满足 SAVE_FORMAT 与场景前置契约', () => {
  assert.equal(SAVE_FORMAT, 101);
  assert.equal(SEQUEL_STORY_SAVE_SPECS.length, 20);
  for (const spec of SEQUEL_STORY_SAVE_SPECS) {
    const save = readSequelStorySave(spec.id);
    assert.equal(save.format, SAVE_FORMAT, `${spec.id} 必须以当前 SAVE_FORMAT 保存`);
    assertSequelStorySaveContract(spec.id, save);
  }
  let progressCount = 0;
  for (const mainlineSave of SEQUEL_MAINLINE_SAVE_IDS) {
    for (const through of SEQUEL_PROGRESS_SAVE_PLAN[mainlineSave] ?? []) {
      const save = readSequelProgressSaveFile(mainlineSave, through);
      assert.ok(save, `缺少续篇进度夹具：${mainlineSave} through ${through}`);
      assert.equal(save.format, SAVE_FORMAT, `${mainlineSave} through ${through} 必须以当前 SAVE_FORMAT 保存`);
      assertSequelProgressSaveContract(mainlineSave, through, save);
      progressCount += 1;
    }
  }
  assert.equal(progressCount, 23);
});