import assert from 'node:assert/strict';
import test from 'node:test';
import { moneyGain } from '../src/domain/economy.ts';
import { createStoryTestRuntime, loadOfficialQuestContent } from './support/story-test-runtime.ts';
import { findVisibleEntity } from './support/quest-content-helpers.ts';

const content = loadOfficialQuestContent();

test('主线演出 / quest-100 雷顿的铠甲：初次见面有对白，完成与奖励链不变', async () => {
  const map = 'shadow-warehouse-364a26cb';
  const h = createStoryTestRuntime(content);
  try {
    h.session.questBook.forceAvailable('quest-99', true);
    assert.equal(h.session.accept('quest-99'), true);
    h.session.questBook.forceAvailable('quest-99', false);
    const state99 = h.session.questBook.state('quest-99')!;
    h.session.questBook.forceProgress('quest-99', { ...state99, status: 'completed' });
    await h.settle();

    assert.equal(h.session.status('quest-99'), 'completed');
    assert.equal(h.session.status('quest-100'), 'ready', '完成 quest-99 后 event-157 应接取 quest-100');

    h.placeAtDestination({ map, x: 136, y: 168, facing: 'south' });
    await h.settle();
    const leiden = findVisibleEntity(h, map, 'story-leiden-the-alchemist-599a73ef', 'npc-322');
    await h.director.interact(leiden, content.world.actors[leiden.actor]!);
    await h.settle();

    assert.equal(h.session.status('quest-100'), 'completed');
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('我是凯恩')));
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('还在注入魔法')));
    assert.deepEqual(h.session.rewardReceiptFor('quest-100'), {
      experience: 1590,
      money: moneyGain(60),
      items: [],
    });

    const moneyAfter = h.session.money;
    assert.equal(h.log.popups.filter(popup => popup.kind === 'complete' && popup.questId === 'quest-100').length, 1);
    assert.equal(h.session.complete('quest-100'), false);
    await h.director.interact(leiden, content.world.actors[leiden.actor]!);
    await h.settle();
    assert.equal(h.session.money, moneyAfter, '重复对话不得再次发奖');

    const { restored } = h.roundtripSaveLoad();
    try {
      assert.equal(restored.session.status('quest-100'), 'completed');
      assert.equal(restored.session.money, moneyAfter);
    } finally {
      restored.dispose();
    }
  } finally {
    h.dispose();
  }
});

test('主线演出 / quest-323 克劳德的死路反应：结算前有对白，奖励不变', async () => {
  const map = 'mist-village-1b503cf0';
  const h = createStoryTestRuntime(content);
  try {
    h.director.holdTriggers();
    h.session.questBook.forceAvailable('quest-323', true);
    assert.equal(h.session.accept('quest-323'), true);
    h.session.questBook.forceAvailable('quest-323', false);
    h.placeAtDestination({ map, x: 216, y: 232, facing: 'south' });
    h.director.releaseTriggers();

    const claude = findVisibleEntity(h, map, 'claude-e6e221a8', 'npc-449');
    await h.director.interact(claude, content.world.actors[claude.actor]!);
    await h.settle();

    assert.equal(h.session.status('quest-323'), 'completed');
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('艾尔凡那儿也没有答案')));
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('多米尼克')));
    assert.deepEqual(h.session.rewardReceiptFor('quest-323'), {
      experience: 3052,
      money: moneyGain(130),
      items: [],
    });
    assert.equal(h.log.popups.filter(popup => popup.kind === 'complete' && popup.questId === 'quest-323').length, 1);
  } finally {
    h.dispose();
  }
});

test('主线演出 / 第二批对白结构守卫：只插对白，命令、出口与选择不变', () => {
  const quest = (id: string) => content.campaign.quests.find(entry => entry.id === id)!;
  const scriptNode = (scriptId: string, nodeId: string) =>
    content.campaign.scripts[scriptId]!.nodes.find(node => node.id === nodeId)!;
  const dialogueTexts = (scriptId: string, nodeId: string) =>
    (scriptNode(scriptId, nodeId).presentation ?? [])
      .filter(action => action.type === 'dialogue')
      .map(action => action.text);

  const quest100 = quest('quest-100');
  assert.equal(quest100.completeScript, 'complete:quest-100');
  const quest100Texts = dialogueTexts('complete:quest-100', 'settle');
  assert.ok(quest100Texts.includes('恩？你找我？'));
  assert.ok(quest100Texts.includes('我是凯恩。卓拉德大人让我来取他委托你打造的$R铠甲$B。'));
  assert.ok(quest100Texts.some(text => text.includes('铠甲还在注入魔法') && text.includes('材料')));
  assert.deepEqual(scriptNode('complete:quest-100', 'settle').commands, [
    { type: 'quest', command: { type: 'complete', quest: 'quest-100' } },
  ]);
  assert.deepEqual(scriptNode('complete:quest-100', 'settle').exit, {
    type: 'next',
    target: { script: 'complete:quest-100', node: 'reward-popup' },
  });
  assert.deepEqual(scriptNode('complete:quest-100', 'reward-popup').presentation, [
    { type: 'quest-popup', kind: 'complete', quest: 'quest-100' },
  ]);
  assert.deepEqual(quest100.rewards, { experience: 1590, money: 60, items: [] });

  const quest323Texts = dialogueTexts('complete:quest-323', 'settle');
  assert.ok(quest323Texts.includes('咳咳，还没有放弃？'));
  assert.ok(quest323Texts.includes('艾尔凡那儿也没有答案。他说他也试过，最后还是失败了。'));
  assert.ok(dialogueTexts('next:quest-323:quest-324', 'accept').some(text => text.includes('多米尼克') && text.includes('别的门路')));
  assert.deepEqual(scriptNode('complete:quest-323', 'settle').commands, [
    { type: 'quest', command: { type: 'complete', quest: 'quest-323' } },
  ]);
  assert.deepEqual(scriptNode('complete:quest-323', 'settle').exit, {
    type: 'next',
    target: { script: 'complete:quest-323', node: 'reward-popup' },
  });

  assert.ok(dialogueTexts('complete:quest-104', 'settle').includes('没事了。刚才那些怪物...好像有谁在指挥它们。'));
  assert.ok(dialogueTexts('complete:quest-104', 'settle').includes('是的...有只怪物一直发号施令，其他的都听它的。'));
  assert.deepEqual(scriptNode('complete:quest-104', 'settle').commands, [
    { type: 'quest', command: { type: 'complete', quest: 'quest-104' } },
  ]);
  assert.equal(scriptNode('complete:quest-104', 'settle').exit.type, 'next');

  assert.ok(dialogueTexts('complete:quest-214', 'settle').includes('照这张药单配药。尽快。'));
  assert.ok(dialogueTexts('complete:quest-214', 'settle').some(text => text.includes('药单给我看看') && text.includes('缺货')));
  assert.ok(dialogueTexts('next:quest-214:quest-215', 'accept').some(text => text.includes('德普尼恩南部') && text.includes('泥塘')));
  assert.deepEqual(scriptNode('complete:quest-214', 'settle').commands, [
    { type: 'quest', command: { type: 'complete', quest: 'quest-214' } },
  ]);
  assert.equal(scriptNode('complete:quest-214', 'settle').exit.type, 'next');

  assert.ok(dialogueTexts('complete:quest-335', 'settle').includes('你见过多米尼克吗？'));
  assert.ok(dialogueTexts('next:quest-335:quest-336', 'accept').some(text => text.includes('多米尼克') && text.includes('旧宅')));
  assert.deepEqual(scriptNode('complete:quest-335', 'settle').commands, [
    { type: 'quest', command: { type: 'complete', quest: 'quest-335' } },
  ]);
  assert.equal(scriptNode('complete:quest-335', 'settle').exit.type, 'next');

  assert.ok(dialogueTexts('event-563', 'scene-1').some(text => text.includes('最后的记忆')));
  assert.ok(dialogueTexts('event-563', 'scene-1').some(text => text.includes('回到现实中去')));
  assert.deepEqual(scriptNode('event-563', 'scene-1').commands, []);
  assert.deepEqual(scriptNode('event-563', 'scene-1').exit, {
    type: 'next',
    target: { script: 'event-563', node: 'scene-2' },
  });
  assert.deepEqual(scriptNode('event-563', 'scene-2').commands, [
    { type: 'flag', flag: 'story:mem5:darius-pending', value: true },
  ]);

  assert.ok(dialogueTexts('event-190', 'scene-1').some(text => text.includes('奇怪的神殿')));
  assert.ok(dialogueTexts('event-190', 'scene-1').some(text => text.includes('总觉得有点不对劲') && text.includes('继续往帝国走了')));
  assert.deepEqual(scriptNode('event-190', 'scene-1').commands, []);
  assert.deepEqual(scriptNode('event-190', 'scene-1').exit, {
    type: 'next',
    target: { script: 'event-190', node: 'choice-2' },
  });

  assert.deepEqual(scriptNode('event-313', 'scene-1').commands, [
    { type: 'item-give', item: 'purified-waters', quantity: 1 },
  ]);
  assert.deepEqual(scriptNode('event-313', 'scene-1').exit, {
    type: 'branch',
    condition: { type: 'quest', quest: 'quest-251', status: 'completed' },
    then: { script: 'event-313', node: 'scene-4' },
    otherwise: { script: 'event-313', node: 'scene-2' },
  });

  const event28Dialogues = content.campaign.scripts['event-28']!.nodes.flatMap(node =>
    (node.presentation ?? []).filter(action => action.type === 'dialogue').map(action => action.text),
  );
  assert.ok(event28Dialogues.some(text => text.includes('蜘蛛女王')), 'event-28 应保留战后对白');

  const event280Dialogues = content.campaign.scripts['event-280']!.nodes.flatMap(node =>
    (node.presentation ?? []).filter(action => action.type === 'dialogue').map(action => action.text),
  );
  assert.ok(event280Dialogues.some(text => text.includes('暗精灵魔法短剑')), 'event-280 应保留开路旁白');
});
