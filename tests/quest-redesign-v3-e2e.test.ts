import assert from 'node:assert/strict';
import test from 'node:test';
import { QUEST_REDESIGN_V3 } from '../src/domain/quest-redesign-v3.ts';
import { createQuestE2EHarness, loadOfficialQuestContent } from './support/quest-e2e-harness.ts';

const official = loadOfficialQuestContent();
const questOf = (id: string) => {
  const quest = official.campaign.quests.find(entry => entry.id === id);
  assert.ok(quest, `未知任务：${id}`);
  return quest;
};

test('26 个主线改造任务都能在真实会话里接取并完成', async () => {
  const failures: string[] = [];
  for (const entry of QUEST_REDESIGN_V3) {
    const quest = questOf(entry.quest);
    const h = createQuestE2EHarness(official);
    try {
      await h.prepareAndAdmitQuest(entry.quest);
      const outcome = await h.completeQuest(quest);
      if (outcome !== 'completed' && outcome !== 'terminal-landmark') {
        failures.push(`${entry.quest} 未完成：${outcome}`);
      } else if (h.session.status(entry.quest) !== 'completed') {
        failures.push(`${entry.quest} 状态不是 completed：${h.session.status(entry.quest)}`);
      }
    } catch (error) {
      failures.push(`${entry.quest}: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      h.dispose();
    }
  }
  assert.deepEqual(failures, [], `以下改造任务未通过：\n${failures.join('\n')}`);
});
