import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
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
  sequelProgressSavePath,
  sequelStorySavePath,
} from './support/sequel-story-saves.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('续篇合法存档夹具满足 SAVE_FORMAT、场景前置与完成/跳过兽人支线两套进度契约', () => {
  assert.equal(SAVE_FORMAT, 102);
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

test('续篇存档夹具清单记录当前 SAVE_FORMAT 且与文件 sha256 一致', () => {
  const manifestPath = path.join(ROOT, 'tests', 'fixtures', 'story-saves', 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
    format?: unknown;
    saves?: { id?: unknown; format?: unknown; sha256?: unknown }[];
    progressSaves?: { mainlineSave?: unknown; orcBranch?: unknown; through?: unknown; format?: unknown; sha256?: unknown }[];
  };
  assert.equal(manifest.format, SAVE_FORMAT, '夹具清单的 format 应为当前 SAVE_FORMAT');
  const savedEntries = new Map((manifest.saves ?? []).map(entry => [String(entry.id), entry]));
  for (const spec of SEQUEL_STORY_SAVE_SPECS) {
    const entry = savedEntries.get(spec.id);
    assert.ok(entry, `夹具清单缺少 ${spec.id}`);
    assert.equal(entry.format, SAVE_FORMAT, `夹具清单 ${spec.id} 的格式记录不是当前版本`);
    const raw = zlib.gunzipSync(fs.readFileSync(sequelStorySavePath(spec.id)));
    assert.equal(
      createHash('sha256').update(raw).digest('hex'),
      entry.sha256,
      `夹具 ${spec.id} 的 sha256 与清单不一致`,
    );
  }
  const progressEntries = new Map(
    (manifest.progressSaves ?? []).map(entry => [
      `${String(entry.mainlineSave)}:${String(entry.orcBranch)}:${String(entry.through)}`,
      entry,
    ]),
  );
  for (const orcBranch of SEQUEL_ORC_BRANCH_VARIANTS) {
    for (const mainlineSave of SEQUEL_MAINLINE_SAVE_IDS) {
      for (const through of SEQUEL_PROGRESS_SAVE_PLAN[mainlineSave] ?? []) {
        const key = `${mainlineSave}:${orcBranch}:${through}`;
        const entry = progressEntries.get(key);
        assert.ok(entry, `夹具清单缺少续篇进度 ${key}`);
        assert.equal(entry.format, SAVE_FORMAT, `续篇进度清单 ${key} 的格式记录不是当前版本`);
        const file = sequelProgressSavePath(mainlineSave, through, orcBranch);
        const raw = zlib.gunzipSync(fs.readFileSync(file));
        assert.equal(
          createHash('sha256').update(raw).digest('hex'),
          entry.sha256,
          `续篇进度夹具 ${key} 的 sha256 与清单不一致`,
        );
      }
    }
  }
});
