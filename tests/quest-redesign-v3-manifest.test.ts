import assert from 'node:assert/strict';
import test from 'node:test';
import { QUEST_REDESIGN_V3, type QuestRedesignMethod } from '../src/domain/quest-redesign-v3.ts';
import { loadOfficialQuestContent } from './support/story-test-runtime.ts';

const content = loadOfficialQuestContent();

const questOf = (id: string) => {
  const quest = content.campaign.quests.find(entry => entry.id === id);
  assert.ok(quest, `未知任务：${id}`);
  return quest;
};

/** 改造前的核心奖励；本批只换推进方式，不改奖励。 */
const EXPECTED_REWARDS: Readonly<Record<string, unknown>> = {
  'quest-214': { experience: 2508, money: 0, items: [] },
  'quest-215': { experience: 12540, money: 515, items: [] },
  'quest-216': { experience: 12710, money: 520, items: [] },
  'quest-49': { experience: 3530, money: 0, items: [{ item: 'healing-potion-s', quantity: 5 }] },
  'quest-102': { experience: 7950, money: 365, items: [] },
  'quest-109': { experience: 8460, money: 340, items: [] },
  'quest-105': { experience: 8120, money: 320, items: [] },
  'quest-76': { experience: 6250, money: 240, items: [] },
  'quest-77': { experience: 6250, money: 240, items: [] },
  'quest-39': { experience: 1830, money: 60, items: [] },
  'quest-183': { experience: 12200, money: 500, items: [] },
  'quest-188': { experience: 12220, money: 510, items: [] },
  'quest-196': { experience: 9650, money: 370, items: [] },
  'quest-224': { experience: 29650, money: 1200, items: [] },
  'quest-237': { experience: 13050, money: 540, items: [] },
  'quest-192': { experience: 9140, money: 370, items: [] },
  'quest-197': { experience: 9650, money: 390, items: [{ item: 'healing-potion-m', quantity: 5 }] },
  'quest-243': { experience: 14070, money: 580, items: [{ item: 'new-cultstem-ring', quantity: 1 }] },
  'quest-307': { experience: 14920, money: 620, items: [] },
  'quest-314': { experience: 17980, money: 750, items: [] },
  'quest-317': { experience: 14920, money: 620, items: [] },
  'quest-274': { experience: 13730, money: 580, items: [] },
  'quest-238': { experience: 13050, money: 540, items: [] },
  'quest-246': { experience: 14240, money: 590, items: [] },
  'quest-249': { experience: 14410, money: 600, items: [] },
  'quest-58': { experience: 4040, money: 120, items: [] },
};

test('主线刷子任务改造 / 26 个任务的目标、奖励与推进方式与清单一致', () => {
  assert.equal(QUEST_REDESIGN_V3.length, 26);

  const methodCounts = new Map<QuestRedesignMethod, number>();
  for (const entry of QUEST_REDESIGN_V3) {
    methodCounts.set(entry.method, (methodCounts.get(entry.method) ?? 0) + 1);

    const quest = questOf(entry.quest);
    assert.deepEqual(
      quest.goals.map(goal => goal.id).sort(),
      [...entry.newGoals].sort(),
      `${entry.quest} 的目标 ID 必须与清单一致`,
    );
    assert.ok(
      quest.goals.every(goal => goal.kind === 'interact' || goal.kind === 'talk'),
      `${entry.quest} 不应再有 defeat/item 击杀或收集目标`,
    );
    assert.equal(
      (quest.handoverItems ?? []).length,
      0,
      `${entry.quest} 改造后不应再要求交付旧物品`,
    );
    assert.deepEqual(quest.rewards, EXPECTED_REWARDS[entry.quest], `${entry.quest} 核心奖励不得变化`);

    if (entry.dialogueOnly) {
      assert.equal(quest.goals.length, 0, `${entry.quest} 是对话任务，不应有目标`);
      assert.ok(
        quest.completion === 'talk' || quest.completion === 'story',
        `${entry.quest} 应通过交付对话或剧情脚本完成`,
      );
      assert.ok(quest.completeScript, `${entry.quest} 需要 completeScript`);
      const script = content.campaign.scripts[quest.completeScript!];
      assert.ok(script, `${entry.quest} 的 completeScript 不存在`);
      const lines = script.nodes.reduce(
        (count, node) => count + (node.presentation ?? []).filter(action => action.type === 'dialogue').length,
        0,
      );
      const hasChoice = script.nodes.some(node =>
        (node.presentation ?? []).some(action => action.type === 'choice'),
      );
      assert.ok(lines >= 5, `${entry.quest} 的对话任务至少要有 5 句对白`);
      assert.ok(hasChoice, `${entry.quest} 的对话任务要有选择`);
    } else {
      assert.equal(quest.completion, 'all', `${entry.quest} 应保持目标达成后结算`);
    }
  }

  for (const method of [
    'dialogue',
    'investigation',
    'trade',
    'puzzle',
    'standoff',
    'stealth',
    'escort',
    'ritual',
  ] as const) {
    assert.ok((methodCounts.get(method) ?? 0) >= 1, `推进方式 ${method} 至少应有一个任务`);
  }
  assert.ok((methodCounts.get('dialogue') ?? 0) >= 6, '对话任务至少 6 个');
  assert.ok((methodCounts.get('puzzle') ?? 0) >= 6, '机关/解谜任务至少 6 个');
});
