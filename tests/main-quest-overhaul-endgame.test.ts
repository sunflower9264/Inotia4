import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { moneyGain } from '../src/domain/economy.ts';
import {
  findVisibleEntity,
  interactWith,
  type QuestHarness,
} from './support/quest-content-helpers.ts';
import { createStoryTestRuntime, loadOfficialQuestContent } from './support/story-test-runtime.ts';

const content = loadOfficialQuestContent();
const drops = JSON.parse(readFileSync(new URL('../public/content/drops.json', import.meta.url), 'utf8')) as {
  questItems: Record<string, { item: string; threshold: number }[]>;
};

const EXPECTED_GOAL_COUNTS: Record<string, number[]> = {
  'quest-490': [4], 'quest-491': [1], 'quest-492': [2, 1], 'quest-499': [2, 2, 1],
  'quest-493': [3], 'quest-494': [3], 'quest-500': [3], 'quest-501': [3],
  'quest-495': [3, 3], 'quest-496': [3], 'quest-497': [3], 'quest-498': [2, 2, 1],
  'quest-502': [3, 3, 3], 'quest-503': [2, 2, 1],
};

test('终局 14 任务目标数量、活动地图、交付台词与循环重置已按方案修正', () => {
  for (const [questId, counts] of Object.entries(EXPECTED_GOAL_COUNTS)) {
    const quest = content.campaign.quests.find(entry => entry.id === questId)!;
    assert.deepEqual(quest.goals.map(goal => goal.quantity), counts, `${questId} 目标数量不符`);
  }
  for (const questId of ['quest-494', 'quest-501']) {
    const quest = content.campaign.quests.find(entry => entry.id === questId)!;
    assert.equal(quest.places?.active?.type, 'alternatives', `${questId} 活动地图应指向小巷`);
    if (quest.places?.active?.type === 'alternatives') {
      assert.deepEqual([...new Set(quest.places.active.spots.map(spot => spot.map))].sort(), [
        'empire-capital-alley-1-81ac0655', 'empire-capital-alley-2-fedba5da',
        'empire-capital-alley-3-b7bc4d6b', 'empire-capital-alley-5-30743650',
      ]);
    }
  }
  for (const questId of ['quest-498', 'quest-503']) {
    const quest = content.campaign.quests.find(entry => entry.id === questId)!;
    assert.equal(quest.places?.active?.type, 'alternatives');
    if (quest.places?.active?.type === 'alternatives') {
      assert.ok(quest.places.active.spots.every(spot => spot.map === 'closed-dungeon-2-563efc16'));
    }
    assert.ok(quest.targetChanges?.length === 3, `${questId} 三组 targetChanges 必须保留`);
  }
  const completeDialogues = (questId: string) =>
    content.campaign.scripts[`complete:${questId}`]!.nodes.flatMap(node =>
      node.presentation.filter(action => action.type === 'dialogue').map(action => action.text),
    );
  assert.equal(content.campaign.quests.find(entry => entry.id === 'quest-494')!.completeText,
    '总算可以松口气了，谢谢！帝国首都的治安好像也越来越和谐了。');
  const quest499CompleteText = content.campaign.quests.find(entry => entry.id === 'quest-499')!.completeText ?? '';
  assert.ok(quest499CompleteText.includes('动手打造'));
  assert.ok(completeDialogues('quest-499').includes(quest499CompleteText));
  assert.equal(content.campaign.quests.find(entry => entry.id === 'quest-501')!.completeText,
    '总算可以松口气了，谢谢！这下街坊们又能安心出门了。');
  const quest503CompleteText = content.campaign.quests.find(entry => entry.id === 'quest-503')!.completeText ?? '';
  assert.ok(quest503CompleteText.includes('火候刚到'));
  assert.ok(completeDialogues('quest-503').includes(quest503CompleteText));
  assert.equal(content.campaign.scripts['next:quest-498:quest-502'], undefined);
  const complete498 = content.campaign.scripts['complete:quest-498']!;
  assert.equal(complete498.nodes.some(node => node.id === 'link-0'), false);
  assert.equal(complete498.nodes.find(node => node.id === 'reward-popup')!.exit.type, 'end');
  const ev602 = content.campaign.scripts['event-602']!.nodes.find(node => node.id === 'scene-1')!;
  assert.deepEqual(
    ev602.commands.filter(command => command.type === 'quest').map(command => command.command),
    [{ type: 'reset', quest: 'quest-500' }, { type: 'reset', quest: 'quest-501' }],
  );
  const ev603 = content.campaign.scripts['event-603']!.nodes.find(node => node.id === 'scene-1')!;
  assert.deepEqual(
    ev603.commands.filter(command => command.type === 'quest').map(command => command.command),
    [{ type: 'reset', quest: 'quest-502' }, { type: 'reset', quest: 'quest-503' }],
  );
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

function seedCompletedEvents(h: QuestHarness, ...eventIds: string[]): void {
  h.session.adoptRuntime({
    ...h.session.runtimeState,
    completedEvents: [...new Set([...h.session.runtimeState.completedEvents, ...eventIds])],
  });
  h.director.runtime.restore(h.session.runtimeState);
}

function placeAt(h: QuestHarness, map: string, x: number, y: number): void {
  h.director.holdTriggers();
  h.placeAtDestination({ map, x, y, facing: 'south' });
  h.director.releaseTriggers();
}

function accept(h: QuestHarness, questId: string): void {
  h.session.questBook.forceAvailable(questId, true);
  assert.equal(h.session.accept(questId), true);
  h.session.questBook.forceAvailable(questId, false);
}

async function deliver(h: QuestHarness, questId: string): Promise<void> {
  const quest = content.campaign.quests.find(entry => entry.id === questId)!;
  const place = quest.places?.ready;
  assert.ok(place && place.type === 'fixed');
  placeAt(h, place.map, place.x, place.y);
  const entity = findVisibleEntity(h, place.map, quest.delivery!, quest.deliveryCharacterId);
  await interactWith(h, entity);
}

test('终局 / 巴斯金项链链：1 枚狼牙交付推进到 quest-492，复铸环 2+2+1 材料交付并重置', async () => {
  const h = createStoryTestRuntime(content);
  try {
    accept(h, 'quest-491');
    h.session.applyStoryCommands([{ type: 'item-give', item: 'wolf-fang', quantity: 1 }]);
    h.session.refresh();
    assert.equal(h.session.status('quest-491'), 'ready');
    await deliver(h, 'quest-491');
    assert.equal(h.session.status('quest-491'), 'completed');
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('狼牙好锋利')));
    assert.equal(h.session.status('quest-492'), 'active');
    assert.deepEqual(h.session.rewardReceiptFor('quest-491'), { experience: 0, money: moneyGain(755), items: [] });

    h.session.applyStoryCommands([
      { type: 'item-give', item: 'slime-crystal', quantity: 2 },
      { type: 'item-give', item: 'heart-of-crimson-agouara', quantity: 1 },
    ]);
    h.session.refresh();
    assert.equal(h.session.status('quest-492'), 'ready');
    await deliver(h, 'quest-492');
    assert.equal(h.session.status('quest-492'), 'completed');
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('辛苦你了')));

    accept(h, 'quest-499');
    h.session.applyStoryCommands([
      { type: 'item-give', item: 'wolf-fang', quantity: 2 },
      { type: 'item-give', item: 'slime-crystal', quantity: 2 },
      { type: 'item-give', item: 'heart-of-crimson-agouara', quantity: 1 },
    ]);
    h.session.refresh();
    assert.equal(h.session.status('quest-499'), 'ready');
    await deliver(h, 'quest-499');
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('成色都很好')));
    assert.equal(h.log.dialogues.filter(dialogue => dialogue.text.includes('狼牙好锋利')).length, 1);
    assert.ok(h.session.runtimeState.completedEvents.includes('event-601'));
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('用你收集的材料做的项链')));
    assert.equal(h.session.status('quest-499'), 'available');
    assert.deepEqual(h.session.rewardReceiptFor('quest-499'), { experience: 16960, money: moneyGain(1500), items: [] });
    assert.deepEqual(h.log.errors, []);
  } finally { h.dispose(); }
});

test('终局 / 街边小混混链：quest-493 武器 3 批交付、quest-494 修正错别字、500→501 双环重置', async () => {
  const h = createStoryTestRuntime(content);
  try {
    accept(h, 'quest-494');
    h.session.questBook.forceProgress('quest-494', { status: 'ready', cycle: 1, completedCycles: 0, goals: { objective: 3 } });
    await deliver(h, 'quest-494');
    assert.equal(h.session.status('quest-494'), 'completed');
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('治安好像也越来越和谐')));
    assert.equal(h.log.dialogues.some(dialogue => dialogue.text.includes('好象')), false);
    assert.deepEqual(h.session.rewardReceiptFor('quest-494'), { experience: 18320, money: moneyGain(800), items: [] });

    accept(h, 'quest-500');
    h.session.applyStoryCommands([{ type: 'item-give', item: 'abandoned-weapon', quantity: 3 }]);
    h.session.refresh();
    assert.equal(h.session.status('quest-500'), 'ready');
    await deliver(h, 'quest-500');
    assert.equal(h.session.status('quest-500'), 'completed');
    assert.equal(h.session.status('quest-501'), 'active');
    h.session.questBook.forceProgress('quest-501', { status: 'ready', cycle: 1, completedCycles: 0, goals: { objective: 3 } });
    await deliver(h, 'quest-501');
    assert.deepEqual(h.session.rewardReceiptFor('quest-501'), { experience: 9160, money: 0, items: [] });
    assert.ok(h.session.runtimeState.completedEvents.includes('event-602'));
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('还得请你照应一下')));
    assert.notEqual(h.session.status('quest-500'), 'completed');
    assert.notEqual(h.session.status('quest-501'), 'completed');
    assert.equal(h.session.status('quest-500'), 'available');
    assert.equal(h.session.status('quest-501'), 'locked');
    assert.deepEqual(h.log.errors, []);
  } finally { h.dispose(); }
});

test('终局 / 危险的研究链：quest-498 交付不自动接 quest-502，502→503 交付触发双环重置', async () => {
  const h = createStoryTestRuntime(content);
  try {
    seedCompletedEvents(h, 'event-156');
    accept(h, 'quest-498');
    h.session.questBook.forceProgress('quest-498', { status: 'ready', cycle: 1, completedCycles: 0, goals: { objective: 2, 'objective-1': 2, 'objective-2': 1 } });
    await deliver(h, 'quest-498');
    assert.equal(h.session.status('quest-498'), 'completed');
    assert.notEqual(h.session.status('quest-502'), 'active');
    assert.notEqual(h.session.status('quest-502'), 'ready');
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('终于都有了')));
    assert.deepEqual(h.session.rewardReceiptFor('quest-498'), { experience: 18830, money: moneyGain(900), items: [] });

    accept(h, 'quest-502');
    h.session.applyStoryCommands([
      { type: 'item-give', item: 'evil-bat-wings', quantity: 3 },
      { type: 'item-give', item: 'hard-skull', quantity: 3 },
      { type: 'item-give', item: 'black-sap', quantity: 3 },
    ]);
    h.session.refresh();
    assert.equal(h.session.status('quest-502'), 'ready');
    await deliver(h, 'quest-502');
    assert.equal(h.session.status('quest-502'), 'completed');
    assert.equal(h.session.status('quest-503'), 'active');
    h.session.questBook.forceProgress('quest-503', { status: 'ready', cycle: 1, completedCycles: 0, goals: { objective: 2, 'objective-1': 2, 'objective-2': 1 } });
    await deliver(h, 'quest-503');
    assert.deepEqual(h.session.rewardReceiptFor('quest-503'), { experience: 9160, money: 0, items: [] });
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('武器马上就成')));
    assert.equal(h.log.dialogues.some(dialogue => dialogue.text.includes('好~好！现在好多了')), false);
    assert.ok(h.session.runtimeState.completedEvents.includes('event-603'));
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('不愧是凯恩')));
    assert.notEqual(h.session.status('quest-502'), 'completed');
    assert.notEqual(h.session.status('quest-503'), 'completed');
    assert.deepEqual(h.log.errors, []);
  } finally { h.dispose(); }
});
