import assert from 'node:assert/strict';
import test from 'node:test';
import { loadOfficialQuestContent } from './support/story-test-runtime.ts';

const content = loadOfficialQuestContent();

const eventOf = (id: string) => {
  const event = content.campaign.events.find(entry => entry.id === id);
  assert.ok(event, `缺少剧情事件：${id}`);
  return event;
};

const scriptNode = (scriptId: string, nodeId: string) => {
  const script = content.campaign.scripts[scriptId];
  assert.ok(script, `缺少脚本：${scriptId}`);
  const node = script.nodes.find(entry => entry.id === nodeId);
  assert.ok(node, `缺少脚本节点：${scriptId}/${nodeId}`);
  return node;
};

const dialogueLines = (scriptId: string, nodeId: string) =>
  (scriptNode(scriptId, nodeId).presentation ?? [])
    .filter(action => action.type === 'dialogue')
    .map(action => ({ speaker: action.speaker, actor: action.actor, text: action.text }));

test('主线演出 / quest-100 雷顿的铠甲：初次见面对白、说话人与自动接取链保持', () => {
  const quest100 = content.campaign.quests.find(quest => quest.id === 'quest-100')!;
  assert.equal(quest100.completeScript, 'complete:quest-100');
  assert.deepEqual(quest100.rewards, { experience: 1590, money: 60, items: [] });

  const event157 = eventOf('event-157');
  assert.equal(event157.script, 'event-157');
  assert.deepEqual(event157.condition, {
    type: 'all',
    conditions: [{ type: 'quest', quest: 'quest-99', status: 'completed' }],
  });
  assert.deepEqual(scriptNode('event-157', 'scene-3').commands, [
    { type: 'quest', command: { type: 'accept', quest: 'quest-100' } },
  ]);

  const settleLines = dialogueLines('complete:quest-100', 'settle');
  assert.deepEqual(settleLines.find(line => line.text.includes('我是凯恩')), {
    speaker: '凯恩',
    actor: 'kiyan',
    text: '我是凯恩。卓拉德大人让我来取他委托你打造的$R铠甲$B。',
  });
  assert.deepEqual(settleLines.find(line => line.text.includes('还在注入魔法')), {
    speaker: '炼金术师 雷顿',
    actor: 'story-leiden-the-alchemist-599a73ef',
    text: '哦，是卓拉德大人派来的啊。铠甲还在注入魔法，还缺几样材料没备齐，你先别急着走。',
  });
  assert.deepEqual(scriptNode('complete:quest-100', 'reward-popup').presentation, [
    { type: 'quest-popup', kind: 'complete', quest: 'quest-100' },
  ]);
});

test('主线演出 / quest-323 克劳德的死路反应：结算对白、说话人、奖励与后续任务链保持', () => {
  const quest323 = content.campaign.quests.find(quest => quest.id === 'quest-323')!;
  assert.equal(quest323.completeScript, 'complete:quest-323');
  assert.deepEqual(quest323.rewards, { experience: 3052, money: 130, items: [] });
  assert.deepEqual(quest323.nextQuestIds, ['quest-324']);

  const settleLines = dialogueLines('complete:quest-323', 'settle');
  assert.deepEqual(settleLines.find(line => line.text.includes('艾尔凡那里也没有答案')), {
    speaker: '凯恩',
    actor: 'kiyan',
    text: '艾尔凡那里也没有答案。他说他也试过，最后还是失败了。',
  });
  assert.deepEqual(settleLines.find(line => line.text === '咳咳，还没有放弃？'), {
    speaker: '克劳德',
    actor: 'claude-e6e221a8',
    text: '咳咳，还没有放弃？',
  });

  const acceptLines = dialogueLines('next:quest-323:quest-324', 'accept');
  assert.ok(acceptLines.some(line =>
    line.speaker === '克劳德' &&
    line.actor === 'claude-e6e221a8' &&
    line.text.includes('多米尼克') &&
    line.text.includes('别的门路')));
  assert.deepEqual(scriptNode('next:quest-323:quest-324', 'accept').commands, [
    { type: 'quest', command: { type: 'accept', quest: 'quest-324' } },
  ]);
  assert.deepEqual(scriptNode('complete:quest-323', 'reward-popup').presentation, [
    { type: 'quest-popup', kind: 'complete', quest: 'quest-323' },
  ]);
});

test('主线演出 / 第二批对白结构守卫：只插对白，命令、出口与选择不变', () => {
  const quest = (id: string) => content.campaign.quests.find(entry => entry.id === id)!;
  const dialogueTexts = (scriptId: string, nodeId: string) =>
    dialogueLines(scriptId, nodeId).map(line => line.text);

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
  assert.ok(quest323Texts.includes('艾尔凡那里也没有答案。他说他也试过，最后还是失败了。'));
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