import assert from 'node:assert/strict';
import test from 'node:test';
import { loadOfficialQuestContent } from './support/story-test-runtime.ts';

const content = loadOfficialQuestContent();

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

test('主线演出 / quest-10 寻找魔法师：第一次遇到格鲁曼的对白、说话人与任务链保持', () => {
  const settleLines = dialogueLines('complete:quest-10', 'settle');
  const kaiLineIndex = settleLines.findIndex(line => line.text.includes('莱曼让我来找你'));
  const grummanLineIndex = settleLines.findIndex(line => line.text.includes('你是...？'));
  assert.ok(kaiLineIndex >= 0, '格鲁曼初见对白应包含凯恩自报来意');
  assert.ok(grummanLineIndex > kaiLineIndex, '格鲁曼的回应应排在凯恩自报来意之后');
  assert.deepEqual(settleLines[kaiLineIndex], {
    speaker: '凯恩',
    actor: 'kiyan',
    text: '格鲁曼？莱曼让我来找你。',
  });
  assert.deepEqual(settleLines[grummanLineIndex], {
    speaker: '魔法师 格鲁曼',
    actor: 'wizard-grumman-fe20dafb',
    text: '你是...？',
  });

  const quest10 = content.campaign.quests.find(quest => quest.id === 'quest-10')!;
  assert.deepEqual(quest10.nextQuestIds, ['quest-11']);
  assert.deepEqual(scriptNode('complete:quest-10', 'link-0').exit, {
    type: 'branch',
    condition: { type: 'quest', quest: 'quest-11', status: 'available' },
    then: { script: 'next:quest-10:quest-11', node: 'accept' },
    otherwise: { script: 'complete:quest-10', node: 'done' },
  });
  assert.deepEqual(scriptNode('next:quest-10:quest-11', 'accept').commands, [
    { type: 'quest', command: { type: 'accept', quest: 'quest-11' } },
  ]);
});

test('主线演出 / event-272 第一个结界石：结界解除对白、说话人与自动接取 quest-239', () => {
  const event272 = content.campaign.events.find(entry => entry.id === 'event-272');
  assert.ok(event272, 'event-272 必须存在');
  assert.equal(event272.script, 'event-272');
  assert.deepEqual(event272.condition, {
    type: 'all',
    conditions: [{ type: 'quest', quest: 'quest-238', status: 'completed' }],
  });
  assert.ok(event272.questIds?.includes('quest-239'));

  const sceneLines = dialogueLines('event-272', 'scene-1');
  assert.deepEqual(sceneLines.find(line => line.text.includes('真不可思议')), {
    speaker: '尤希娅',
    actor: 'story-eara-e221699c',
    text: '这就是结界？……真不可思议。',
  });
  assert.deepEqual(sceneLines.find(line => line.text.includes('第一个结界好像被解除了')), {
    speaker: '凯恩',
    actor: 'kiyan',
    text: '...第一个结界好像被解除了。',
  });
  assert.deepEqual(scriptNode('event-272', 'scene-2').commands, [
    { type: 'quest', command: { type: 'accept', quest: 'quest-239' } },
  ]);
});

test('主线演出 / quest-10 结构守卫：只加对白，不改完成命令、任务链与奖励', () => {
  const quest10 = content.campaign.quests.find(quest => quest.id === 'quest-10')!;
  const script10 = content.campaign.scripts['complete:quest-10']!;
  const settle10 = script10.nodes.find(node => node.id === 'settle')!;
  assert.ok((settle10.presentation ?? []).some(action => action.type === 'dialogue' && action.text.includes('你是...？')));
  assert.ok(settle10.commands.some(command => command.type === 'quest' && command.command?.type === 'complete' && command.command.quest === 'quest-10'));
  assert.deepEqual(settle10.exit, { type: 'next', target: { script: 'complete:quest-10', node: 'reward-popup' } });
  assert.deepEqual(scriptNode('complete:quest-10', 'reward-popup').presentation, [
    { type: 'quest-popup', kind: 'complete', quest: 'quest-10' },
  ]);
  assert.deepEqual(quest10.rewards, { experience: 298, money: 10, items: [] });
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