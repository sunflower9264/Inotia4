import assert from 'node:assert/strict';
import test from 'node:test';
import type { Campaign } from '../src/domain/campaign.ts';
import { QuestBook } from '../src/domain/quest-book.ts';
import { headlessContent } from './helpers/story-playthrough.ts';

/** 独立于生产 economy.ts 的金币倍率：预期金币由任务基础金币直接乘以该常量。 */
const EXPECTED_MONEY_MULTIPLIER = 10;
const EXPECTED_CLASS_COUNT = 7;

/**
 * 独立核对任务奖励矩阵：生产只负责产出结算结果，预期经验、金币、物品和职业分支
 * 均从参考内容（默认正式 campaign.json）独立计算，不调用生产 reward/money 计算函数。
 */
function verifyQuestRewardMatrix(
  campaign: Campaign,
  reference: Campaign = headlessContent.campaign,
): { checkedPairs: number; branchedQuests: number } {
  const { items, storyClasses } = headlessContent;
  const classIds = storyClasses.classes.map(entry => entry.id);
  assert.ok(classIds.length >= EXPECTED_CLASS_COUNT, `应覆盖全部 7 个正式职业，当前仅 ${classIds.length}`);

  let checkedPairs = 0;
  let branchedQuests = 0;
  const countedBranched = new Set<string>();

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
      const referenceQuest = reference.quests.find(entry => entry.id === quest.id);
      assert.ok(referenceQuest, `参考内容缺少任务 ${quest.id}`);
      const rewardItems = quest.rewards?.items ?? [];
      const referenceRewardItems = referenceQuest.rewards?.items ?? [];
      const hasBranchedRewards = referenceRewardItems.some(entry => entry.classIds !== undefined);
      if (hasBranchedRewards && !countedBranched.has(quest.id)) {
        countedBranched.add(quest.id);
        branchedQuests++;
      }

      checkedPairs++;
      const plan = book.plan({ type: 'script-complete', quest: quest.id });
      assert.equal(plan.rewards.length, 1, `${quest.id}(${quest.title}) 职业 ${classId} 结算必须恰好产出 1 份奖励`);
      const settlement = plan.rewards[0]!.reward;

      const expectedExperience = referenceQuest.rewards?.experience ?? 0;
      assert.equal(
        settlement.experience,
        expectedExperience,
        `${quest.id}(${quest.title}) 经验不匹配：实际 ${settlement.experience}，预期 ${expectedExperience}`,
      );
      const expectedMoney = (referenceQuest.rewards?.money ?? 0) * EXPECTED_MONEY_MULTIPLIER;
      assert.equal(
        settlement.money,
        expectedMoney,
        `${quest.id}(${quest.title}) 金币不匹配：实际 ${settlement.money}，预期 ${expectedMoney}`,
      );

      if (hasBranchedRewards) {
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

      const expectedItems = referenceRewardItems
        .filter(entry => !entry.classIds || entry.classIds.includes(classId))
        .map(entry => `${entry.item}×${entry.quantity}`)
        .sort();
      const actualItems = settlement.items
        .map(entry => `${entry.item}×${entry.quantity}`)
        .sort();
      assert.deepEqual(
        actualItems,
        expectedItems,
        `任务 ${quest.id}「${quest.title}」职业 ${classId} 奖励物品不匹配：实际 ${actualItems.join(',') || '无'}，预期 ${expectedItems.join(',') || '无'}`,
      );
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

interface BadRewardSeed {
  name: string;
  expectedError: RegExp;
  mutate(campaign: Campaign): void;
}

const badRewardSeeds: readonly BadRewardSeed[] = [
  {
    name: '金币结算错误',
    expectedError: /金币不匹配/,
    mutate(campaign) {
      const quest = campaign.quests.find(entry => entry.rewards !== undefined)!;
      quest.rewards!.money = (quest.rewards!.money ?? 0) + 1;
    },
  },
  {
    name: '经验结算错误',
    expectedError: /经验不匹配/,
    mutate(campaign) {
      const quest = campaign.quests.find(entry => entry.rewards !== undefined)!;
      quest.rewards!.experience += 1;
    },
  },
  {
    name: '删除整条 rewards',
    expectedError: /经验不匹配/,
    mutate(campaign) {
      const quest = campaign.quests.find(entry => (entry.rewards?.experience ?? 0) > 0)!;
      delete quest.rewards;
    },
  },
  {
    name: '奖励物品不存在',
    expectedError: /不存在的物品/,
    mutate(campaign) {
      const quest = campaign.quests.find(entry => (entry.rewards?.items ?? []).length > 0)!;
      quest.rewards!.items![0]!.item = 'missing-reward-item';
    },
  },
  {
    name: '职业分支发放不可穿戴装备',
    expectedError: /不可穿戴/,
    mutate(campaign) {
      const allClassIds = headlessContent.storyClasses.classes.map(entry => entry.id);
      const quest = campaign.quests.find(entry => (entry.rewards?.items ?? []).some(item => {
        const equipment = headlessContent.items.items[item.item]?.equipment;
        return item.classIds !== undefined
          && item.classIds.length > 0
          && equipment !== undefined
          && allClassIds.some(classId => !equipment.classes.includes(classId));
      }))!;
      const item = quest.rewards!.items!.find(entry => {
        const equipment = headlessContent.items.items[entry.item]?.equipment;
        return entry.classIds !== undefined
          && entry.classIds.length > 0
          && equipment !== undefined
          && allClassIds.some(classId => !equipment.classes.includes(classId));
      })!;
      const equipment = headlessContent.items.items[item.item]!.equipment!;
      item.classIds = [allClassIds.find(classId => !equipment.classes.includes(classId))!];
    },
  },
  {
    name: '删掉任一职业分支奖励',
    expectedError: /缺少职业 lancer/,
    mutate(campaign) {
      const quest = campaign.quests.find(entry => (entry.rewards?.items ?? []).some(item => item.classIds?.includes('lancer')))!;
      const item = quest.rewards!.items!.find(entry => entry.classIds?.includes('lancer'))!;
      item.classIds = item.classIds!.filter(id => id !== 'lancer');
    },
  },
];

test('独立奖励断言反作弊：六类坏种子各自触发对应错误', () => {
  for (const seed of badRewardSeeds) {
    const mutated = structuredClone(headlessContent.campaign);
    seed.mutate(mutated);
    assert.throws(
      () => verifyQuestRewardMatrix(mutated),
      seed.expectedError,
      `坏种子「${seed.name}」必须被独立断言捕获`,
    );
  }
});
