import assert from 'node:assert/strict';
import test from 'node:test';
import type { SessionState } from '../src/domain/session-state-snapshot.ts';
import { captureQuestSegmentSave, createQuestSegment, restoreQuestSegment } from './support/quest-segment.ts';

function comparePersistentState(before: SessionState, after: SessionState, label: string): void {
  assert.deepEqual(after.questBook, before.questBook, `${label}：任务簿不一致`);
  assert.deepEqual(after.storyWorld, before.storyWorld, `${label}：剧情世界不一致`);
  assert.deepEqual(after.bag, before.bag, `${label}：背包不一致`);
  assert.equal(after.money, before.money, `${label}：金币不一致`);
  assert.deepEqual(after.factSequences, before.factSequences, `${label}：任务事实序号不一致`);
  assert.deepEqual(after.runtime.completedEvents, before.runtime.completedEvents, `${label}：已完成事件不一致`);
}

test('段场景存档往返：进行中的目标进度完整恢复', async () => {
  const segment = createQuestSegment('quest-39');
  try {
    await segment.advanceGoal(segment.quest.goals[0]!);
    const before = segment.h.session.capturePersistentState();
    const restored = restoreQuestSegment(captureQuestSegmentSave(segment));
    const after = restored.session.capturePersistentState();
    comparePersistentState(before, after, '进行中');
  } finally {
    segment.h.director.dispose();
  }
});

test('段场景存档往返：纯对话待交付状态完整恢复', () => {
  const segment = createQuestSegment('quest-102');
  try {
    const before = segment.h.session.capturePersistentState();
    const restored = restoreQuestSegment(captureQuestSegmentSave(segment));
    const after = restored.session.capturePersistentState();
    comparePersistentState(before, after, '待交付');
  } finally {
    segment.h.director.dispose();
  }
});
