import assert from 'node:assert/strict';
import test from 'node:test';
import { createGmActions } from '../src/debug/gm-actions.ts';
import { moneyGain } from '../src/domain/economy.ts';
import { gmStoryPorts } from './helpers/story-playthrough.ts';
import { createQuestE2EHarness, loadOfficialQuestContent } from './support/quest-e2e-harness.ts';

const content = loadOfficialQuestContent();

/**
 * 抽查覆盖各种完成出口：完成脚本、交付 NPC、击杀、剧情完成事件、兄弟任务与日志外战斗。
 * 每条都先从自然游玩推进到“即将完成”的现场，再走 GM 的同一无头推进路径。
 * 不再从空白存档强行完成任意任务：面板只会在任务进行中/待交付时提供完成入口。
 */
const SAMPLES = [
  'quest-489',
  'quest-240',
  'quest-157',
  'quest-242',
  'quest-374',
  'quest-302',
] as const;

async function preparedGm(questId: string) {
  const h = createQuestE2EHarness(content, {});
  await h.prepareAndAdmitQuest(questId);
  const gm = createGmActions({
    session: h.session,
    campaign: content.campaign,
    director: h.director,
    status: () => ({ mode: 'game', ready: true }),
    report: async () => true,
    ...gmStoryPorts(h, content),
  });
  return { h, gm };
}

test('代表性任务的 GM 完成：状态、弹窗、收据与存读档都正确', async () => {
  for (const questId of SAMPLES) {
    const { h, gm } = await preparedGm(questId);
    try {
      const quest = content.campaign.quests.find(candidate => candidate.id === questId)!;
      if (questId === 'quest-302') {
        h.session.applyStoryCommands([{ type: 'item-give', item: 'rusty-sword', quantity: 1 }]);
      }
      const result = await gm.completeCurrentQuest(questId);
      assert.equal(result.ok, true, `${questId} 完成失败：${result.reason}`);
      assert.equal(h.session.status(questId), 'completed', `${questId} 未进入完成态`);
      const popup = h.log.popups.some(entry => entry.kind === 'complete' && entry.questId === questId);
      assert.equal(popup, quest.journal !== false, `${questId} 弹窗与日志可见性不一致`);

      const receipt = h.session.rewardReceiptFor(questId);
      if (receipt) {
        assert.equal(receipt.experience, quest.rewards?.experience ?? 0, `${questId} 经验收据不一致`);
        assert.equal(receipt.money, moneyGain(quest.rewards?.money ?? 0), `${questId} 金币收据不一致`);
      }

      const captured = h.session.captureState();
      assert.doesNotThrow(() => h.session.restoreState(captured), `${questId} 完成后状态快照必须可无损读回`);
    } finally {
      h.dispose();
    }
  }
});
