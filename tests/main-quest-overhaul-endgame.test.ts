import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { QuestCommand } from '../src/domain/quest-book.ts';
import type { StoryScript } from '../src/domain/story-graph.ts';
import { flattenStoryActions } from '../src/domain/story-script.ts';
import { loadOfficialQuestContent } from './support/quest-content.ts';

const content = loadOfficialQuestContent();
const campaign = content.campaign;
const drops = JSON.parse(readFileSync(new URL('../public/content/drops.json', import.meta.url), 'utf8')) as {
  questItems: Record<string, { item: string; threshold: number }[]>;
};

const EXPECTED_GOAL_COUNTS: Record<string, number[]> = {
  'quest-490': [4], 'quest-491': [1], 'quest-492': [2, 1], 'quest-499': [2, 2, 1],
  'quest-493': [3], 'quest-494': [3], 'quest-500': [3], 'quest-501': [3],
  'quest-495': [3, 3], 'quest-496': [3], 'quest-497': [3], 'quest-498': [2, 2, 1],
  'quest-502': [3, 3, 3], 'quest-503': [2, 2, 1],
};

function questOf(id: string) {
  const quest = campaign.quests.find(entry => entry.id === id);
  assert.ok(quest, `缺少任务：${id}`);
  return quest;
}

function scriptOf(id: string): StoryScript {
  const script = campaign.scripts[id];
  assert.ok(script, `缺少脚本：${id}`);
  return script;
}

function dialogueTexts(id: string): string[] {
  return scriptOf(id).nodes.flatMap(node => flattenStoryActions(node.presentation))
    .flatMap(action => action.type === 'dialogue' ? [action.text] : []);
}

function questCommands(id: string): QuestCommand[] {
  return scriptOf(id).nodes.flatMap(node =>
    node.commands.flatMap(command => command.type === 'quest' ? [command.command] : []));
}

test('终局 14 任务目标数量、活动地图、交付台词与循环重置已按方案修正', () => {
  for (const [questId, counts] of Object.entries(EXPECTED_GOAL_COUNTS)) {
    const quest = questOf(questId);
    assert.deepEqual(quest.goals.map(goal => goal.quantity), counts, `${questId} 目标数量不符`);
  }
  for (const questId of ['quest-494', 'quest-501']) {
    const quest = questOf(questId);
    assert.equal(quest.places?.active?.type, 'alternatives', `${questId} 活动地图应指向小巷`);
    if (quest.places?.active?.type === 'alternatives') {
      assert.deepEqual([...new Set(quest.places.active.spots.map(spot => spot.map))].sort(), [
        'empire-capital-alley-1-81ac0655', 'empire-capital-alley-2-fedba5da',
        'empire-capital-alley-3-b7bc4d6b', 'empire-capital-alley-5-30743650',
      ]);
    }
    assert.deepEqual(quest.targetChanges?.map(change => change.enemyId), ['enemy-brutal-deserter-1'],
      `${questId} 应保留逃兵活捉目标`);
  }
  for (const questId of ['quest-498', 'quest-503']) {
    const quest = questOf(questId);
    assert.equal(quest.places?.active?.type, 'alternatives');
    if (quest.places?.active?.type === 'alternatives') {
      assert.ok(quest.places.active.spots.every(spot => spot.map === 'closed-dungeon-2-563efc16'));
    }
    assert.ok(quest.targetChanges?.length === 3, `${questId} 三组 targetChanges 必须保留`);
    assert.deepEqual(quest.targetChanges.map(change => change.enemyId).sort(), [
      'enemy-book-of-evil-darkness-1',
      'enemy-evil-spirit-of-abyss-1',
      'enemy-lost-ghost-1',
    ]);
  }
  const completeDialogues = (questId: string) => dialogueTexts(`complete:${questId}`);
  assert.equal(questOf('quest-494').completeText,
    '总算可以松口气了，谢谢！帝国首都的治安好像也越来越和谐了。');
  const quest499CompleteText = questOf('quest-499').completeText ?? '';
  assert.ok(quest499CompleteText.includes('动手打造'));
  assert.ok(completeDialogues('quest-499').includes(quest499CompleteText));
  assert.equal(questOf('quest-501').completeText,
    '总算可以松口气了，谢谢！这下街坊们又能安心出门了。');
  const quest503CompleteText = questOf('quest-503').completeText ?? '';
  assert.ok(quest503CompleteText.includes('火候刚到'));
  assert.ok(completeDialogues('quest-503').includes(quest503CompleteText));
  assert.equal(campaign.scripts['next:quest-498:quest-502'], undefined);
  const complete498 = scriptOf('complete:quest-498');
  assert.equal(complete498.nodes.some(node => node.id === 'link-0'), false);
  assert.equal(complete498.nodes.find(node => node.id === 'reward-popup')!.exit.type, 'end');

  assert.deepEqual(questCommands('event-601').filter(command => command.type === 'reset'), [
    { type: 'reset', quest: 'quest-499' },
  ]);
  assert.deepEqual(questCommands('event-602').filter(command => command.type === 'reset'), [
    { type: 'reset', quest: 'quest-500' },
    { type: 'reset', quest: 'quest-501' },
  ]);
  assert.deepEqual(questCommands('event-603').filter(command => command.type === 'reset'), [
    { type: 'reset', quest: 'quest-502' },
    { type: 'reset', quest: 'quest-503' },
  ]);

  const dialogueChecks: [string, string][] = [
    ['complete:quest-491', '狼牙好锋利'],
    ['complete:quest-492', '辛苦你了'],
    ['event-601', '用你收集的材料做的项链'],
    ['complete:quest-499', '成色都很好'],
    ['complete:quest-494', '治安好像也越来越和谐'],
    ['event-602', '还得请你照应一下'],
    ['complete:quest-498', '终于都有了'],
    ['complete:quest-503', '火候刚到'],
    ['event-603', '不愧是凯恩'],
  ];
  for (const [scriptId, text] of dialogueChecks) {
    assert.ok(dialogueTexts(scriptId).some(line => line.includes(text)),
      `${scriptId} 缺少对白「${text}」`);
  }
  assert.ok(!dialogueTexts('complete:quest-494').some(text => text.includes('好象')));
  assert.ok(!dialogueTexts('complete:quest-503').some(text => text.includes('好~好！现在好多了')));
  assert.ok(!dialogueTexts('event-603').some(text => text.includes('好~好！现在好多了')));

  for (const [enemyId, item] of [
    ['enemy-starved-wolf-1', 'wolf-fang'],
    ['enemy-heavy-slime-1', 'slime-crystal'],
    ['enemy-evil-bat-1', 'evil-bat-wings'],
    ['enemy-remains-of-a-forgotten-soldier-1', 'hard-skull'],
    ['enemy-foul-maggot-1', 'black-sap'],
  ]) {
    const rule = drops.questItems[enemyId]?.find(entry => entry.item === item);
    assert.equal(rule?.threshold, 100, `${item} 应由 ${enemyId} 必掉`);
  }
});