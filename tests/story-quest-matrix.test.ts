import assert from 'node:assert/strict';
import test from 'node:test';
import type { Campaign } from '../src/domain/campaign.ts';
import { moneyGain } from '../src/domain/economy.ts';
import { QuestBook } from '../src/domain/quest-book.ts';
import { headlessContent } from './helpers/story-playthrough.ts';

function verifyQuestRewardMatrix(campaign: Campaign): { checkedPairs: number; branchedQuests: number } {
  const { items, storyClasses } = headlessContent;
  const classIds = storyClasses.classes.map(entry => entry.id);
  assert.ok(classIds.length >= 7, `应覆盖全部 7 个正式职业，当前仅 ${classIds.length}`);

  let checkedPairs = 0;
  let branchedQuests = 0;

  for (const classId of classIds) {
    const book = new QuestBook(
      campaign.quests,
      () => ({
        flag: () => true,
        questStatus: () => 'completed',
        itemCount: () => 999,
        choice: () => undefined,
        eventStatus: () => 'idle',
        world: () => undefined,
        classId,
      }),
      new Set(),
    );
    for (const quest of campaign.quests) {
      const rewardItems = quest.rewards?.items ?? [];
      const hasBranched = rewardItems.some(entry => entry.classIds !== undefined);
      if (classId === classIds[0] && hasBranched) branchedQuests++;

      checkedPairs++;
      book.forceAvailable(quest.id, true);
      const plan = book.plan({ type: 'script-complete', quest: quest.id });
      assert.equal(plan.rewards.length, 1, `${quest.id}(${quest.title}) 职业 ${classId} 结算必须恰好产出 1 份奖励`);
      const settlement = plan.rewards[0]!.reward;
      assert.equal(settlement.experience, quest.rewards?.experience ?? 0, `${quest.id} 经验不匹配`);
      assert.equal(settlement.money, moneyGain(quest.rewards?.money ?? 0), `${quest.id} 金币不匹配`);

      if (hasBranched) {
        const matchedBranched = rewardItems.filter(entry => entry.classIds?.includes(classId));
        assert.ok(
          matchedBranched.length > 0,
          `任务 ${quest.id}「${quest.title}」按职业分支发奖但缺少职业 ${classId}`,
        );
      }

      const branchedItemIds = new Set(rewardItems.filter(entry => entry.classIds !== undefined).map(entry => entry.item));
      for (const granted of settlement.items) {
        const def = items.items[granted.item];
        assert.ok(def, `任务 ${quest.id} 给职业 ${classId} 发放了不存在的物品 ${granted.item}`);
        if (def.equipment && branchedItemIds.has(granted.item)) {
          assert.ok(
            def.equipment.classes.includes(classId),
            `任务 ${quest.id}「${quest.title}」给职业 ${classId} 发放了不可穿戴的职业分支装备 ${granted.item}`,
          );
        }
      }
    }
  }
  return { checkedPairs, branchedQuests };
}

test('全部 422 条任务 × 7 个正式职业的奖励与结算契约全覆盖', () => {
  assert.equal(headlessContent.campaign.quests.length, 422);
  const result = verifyQuestRewardMatrix(headlessContent.campaign);
  assert.equal(result.checkedPairs, headlessContent.campaign.quests.length * headlessContent.storyClasses.classes.length);
  assert.ok(result.branchedQuests >= 8, `至少应覆盖 8 条分职业发奖任务，当前 ${result.branchedQuests}`);
});

test('职业奖励矩阵反作弊自证：删掉任一职业分支奖励必立即报错', () => {
  const mutated = structuredClone(headlessContent.campaign);
  const target = mutated.quests.find(q => (q.rewards?.items ?? []).some(it => it.classIds?.includes('lancer')))!;
  const entry = target.rewards!.items!.find(it => it.classIds?.includes('lancer'))!;
  entry.classIds = entry.classIds!.filter(id => id !== 'lancer');
  assert.throws(
    () => verifyQuestRewardMatrix(mutated),
    /缺少职业 lancer/,
    '删掉 lancer 奖励分支后矩阵必须报错',
  );
});
