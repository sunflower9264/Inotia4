import assert from 'node:assert/strict';
import test from 'node:test';
import { moneyGain } from '../src/domain/economy.ts';
import { createStoryTestRuntime, loadOfficialQuestContent } from './support/story-test-runtime.ts';
import { findVisibleEntity } from './support/quest-content-helpers.ts';

const content = loadOfficialQuestContent();

test('主线演出 / quest-10 寻找魔法师：第一次遇到格鲁曼有对白，任务链与奖励不变', async () => {
  const map = 'training-dungeon-two';
  const h = createStoryTestRuntime(content);
  try {
    h.director.holdTriggers();
    h.session.questBook.forceAvailable('quest-10', true);
    assert.equal(h.session.accept('quest-10'), true);
    h.session.questBook.forceAvailable('quest-10', false);
    h.placeAtDestination({ map, x: 552, y: 72, facing: 'south' });
    h.director.releaseTriggers();

    const grumman = findVisibleEntity(h, map, 'wizard-grumman-fe20dafb', 'npc-60');
    await h.director.interact(grumman, content.world.actors[grumman.actor]!);
    await h.settle();

    assert.equal(h.session.status('quest-10'), 'completed');
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('莱曼让我来找你')));
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('你是...？')));
    assert.deepEqual(h.session.rewardReceiptFor('quest-10'), {
      experience: 298,
      money: moneyGain(10),
      items: [],
    });
    assert.ok(['active', 'ready'].includes(h.session.status('quest-11')), '完成 quest-10 应自动接取 quest-11');

    const moneyAfter = h.session.money;
    assert.equal(h.log.popups.filter(popup => popup.kind === 'complete' && popup.questId === 'quest-10').length, 1);
    assert.equal(h.session.complete('quest-10'), false);
    await h.director.interact(grumman, content.world.actors[grumman.actor]!);
    await h.settle();
    assert.equal(h.session.money, moneyAfter, '重复对话不得再次发奖');

    const { restored } = h.roundtripSaveLoad();
    try {
      assert.equal(restored.session.status('quest-10'), 'completed');
      assert.equal(restored.session.money, moneyAfter);
    } finally {
      restored.dispose();
    }
  } finally {
    h.dispose();
  }
});

test('主线演出 / quest-10 结构守卫：只加对白，不改完成命令、任务链与奖励', () => {
  const quest10 = content.campaign.quests.find(quest => quest.id === 'quest-10')!;
  const script10 = content.campaign.scripts['complete:quest-10']!;
  const settle10 = script10.nodes.find(node => node.id === 'settle')!;
  assert.ok((settle10.presentation ?? []).some(action => action.type === 'dialogue' && action.text.includes('你是...？')));
  assert.ok(settle10.commands.some(command => command.type === 'quest' && command.command?.type === 'complete' && command.command.quest === 'quest-10'));
  assert.deepEqual(settle10.exit, { type: 'next', target: { script: 'complete:quest-10', node: 'reward-popup' } });
  assert.deepEqual(quest10.rewards, { experience: 298, money: 10, items: [] });
});

test('主线演出 / event-272 第一个结界石：结界解除前后的对白，自动接 quest-239', async () => {
  const map = 'eternal-forest-bounds-1-ee91af66';
  const h = createStoryTestRuntime(content);
  try {
    h.director.holdTriggers();
    h.session.questBook.forceAvailable('quest-238', true);
    assert.equal(h.session.accept('quest-238'), true);
    h.session.questBook.forceAvailable('quest-238', false);
    const state = h.session.questBook.state('quest-238')!;
    const quest238 = content.campaign.quests.find(quest => quest.id === 'quest-238')!;
    h.session.questBook.forceProgress('quest-238', {
      ...state,
      status: 'completed',
      goals: Object.fromEntries(quest238.goals.map(goal => [goal.id, goal.quantity])),
    });

    h.placeAtDestination({ map, x: 472, y: 104, facing: 'south' });
    h.director.releaseTriggers();

    const event = content.campaign.events.find(entry => entry.id === 'event-272');
    assert.ok(event, 'event-272 必须存在');
    const fired = await h.fireStoryEvent(event!);
    await h.settle();
    assert.equal(fired, true, 'event-272 应能触发');

    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('真不可思议')));
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('第一个结界好像被解除了')));
    assert.equal(h.session.status('quest-239'), 'ready');
  } finally {
    h.dispose();
  }
});

test('主线演出 / 结界石与防御墙结构守卫：只改演出，结算、移除与出口未变', () => {
  const scene272 = content.campaign.scripts['event-272']!.nodes.find(node => node.id === 'scene-1')!;
  assert.ok((scene272.presentation ?? []).some(action => action.type === 'dialogue' && action.text.includes('真不可思议')));
  assert.deepEqual(scene272.commands, []);
  assert.equal(scene272.exit.type, 'branch');

  const scene273 = content.campaign.scripts['event-273']!.nodes.find(node => node.id === 'scene-1')!;
  assert.ok((scene273.presentation ?? []).some(action => action.type === 'dialogue' && action.text.includes('不是敌人')));
  assert.deepEqual(scene273.commands, []);
  assert.equal(scene273.exit.type, 'next');

  const settle260 = content.campaign.scripts['complete:quest-260']!.nodes.find(node => node.id === 'settle')!;
  assert.ok((settle260.presentation ?? []).some(action => action.type === 'dialogue' && action.text.includes('解除森林的幻影魔法')));
  assert.ok(settle260.commands.some(command =>
    command.type === 'quest' && command.command?.type === 'complete' && command.command.quest === 'quest-260'));
  assert.equal(settle260.exit.type, 'next');

  const scene280 = content.campaign.scripts['event-280']!.nodes.find(node => node.id === 'scene-1')!;
  assert.ok(scene280.commands.some(command => command.type === 'item-take'));
  assert.equal(scene280.exit.type, 'next');
  const stage280 = (scene280.presentation ?? []).find(action => action.type === 'stage');
  assert.ok(stage280 && stage280.type === 'stage');
  const charByAlias = new Map(stage280.cast.map(member => [member.id, member.characterId]));
  const removals = [...new Set((scene280.presentation ?? [])
    .filter(action => action.type === 'leave')
    .map(action => charByAlias.get(action.target))
    .filter((id): id is string => Boolean(id)))];
  assert.deepEqual(removals, ['npc-410', 'npc-97']);
});
