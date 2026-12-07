import assert from 'node:assert/strict';
import test from 'node:test';
import { advanceStoryHeadless, type HeadlessStoryContent } from '../src/debug/story-headless.ts';
import type { SessionState } from '../src/domain/session-state-snapshot.ts';
import { createQuestE2EHarness, loadOfficialQuestContent } from './support/quest-e2e-harness.ts';

/**
 * GM“完成任务”无头推进的已知来源缺口。
 * 这些任务在 487 完成矩阵抽样里失败：残血捕捉目标没有按目标数量重复捕获、
 * 任务物品只认击杀掉落和剧情发物、分支条件没人去满足。
 */
const content = loadOfficialQuestContent();
const headless: HeadlessStoryContent = content;

async function preparedState(questId: string): Promise<SessionState> {
  const harness = createQuestE2EHarness(content, {});
  try {
    await harness.prepareAndAdmitQuest(questId);
    return harness.session.captureState();
  } finally {
    harness.dispose();
  }
}

async function completeFromPrepared(questId: string) {
  const state = await preparedState(questId);
  return advanceStoryHeadless({ content: headless, state, questId, stopAt: 'completed' });
}

function statusOf(state: SessionState, questId: string): string | undefined {
  return state.questBook.quests.find(([id]) => id === questId)?.[1].status;
}

function goalsOf(state: SessionState, questId: string): Record<string, number> | undefined {
  return state.questBook.quests.find(([id]) => id === questId)?.[1].goals;
}

test('残血捕捉任务 quest-282 按目标数量重复捕获白条蝙蝠与含露的蛆虫', async () => {
  const result = await completeFromPrepared('quest-282');

  assert.equal(result.reached, true, result.warnings.join('；'));
  assert.equal(statusOf(result.state, 'quest-282'), 'completed');
  assert.deepEqual(goalsOf(result.state, 'quest-282'), { objective: 3, 'objective-1': 3 });
});

test('任务物品 quest-355 的融合器固定装置从正式地图采集点获得', async () => {
  const result = await completeFromPrepared('quest-355');

  assert.equal(result.reached, true, result.warnings.join('；'));
  // 可重复任务完成一个周期后会立刻重新开放，用完成周期数校验。
  const cycles = result.state.questBook.quests.find(([id]) => id === 'quest-355')?.[1].completedCycles ?? 0;
  assert.ok(cycles >= 1);
});

test('日志外任务 quest-404 依赖的 quest-391 记忆碎片从正式地图采集点获得', async () => {
  const result = await completeFromPrepared('quest-404');

  assert.equal(result.reached, true, result.warnings.join('；'));
  assert.equal(statusOf(result.state, 'quest-391'), 'completed');
  assert.equal(statusOf(result.state, 'quest-404'), 'completed');
});

test('分支完成任务 quest-428 会选择满足完成事件条件的分支', async () => {
  const result = await completeFromPrepared('quest-428');

  assert.equal(result.reached, true, result.warnings.join('；'));
  assert.equal(statusOf(result.state, 'quest-428'), 'completed');
});
