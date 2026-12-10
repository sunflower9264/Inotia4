import assert from 'node:assert/strict';
import test from 'node:test';
import { moneyGain } from '../src/domain/economy.ts';
import { createQuestMechanismRuntime, loadOfficialQuestContent } from './support/quest-mechanism-runtime.ts';

const content = loadOfficialQuestContent();

test('主线演出 / meet-portia 费罗赛普妮初次见面：有来有回，完成与奖励链不变', async () => {
  const h = createQuestMechanismRuntime(content);
  try {
    const quest = await h.prepareAndAdmitQuest('meet-portia');
    assert.equal(await h.completeQuest(quest), 'completed');
    assert.equal(h.session.status('meet-portia'), 'completed');

    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('嘴上说没有')));
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('不像会轻易听命')));
    assert.deepEqual(h.session.rewardReceiptFor('meet-portia'), {
      experience: 298,
      money: moneyGain(10),
      items: [],
    });
    assert.equal(
      h.log.popups.filter(popup => popup.kind === 'complete' && popup.questId === 'meet-portia').length,
      1,
    );
  } finally {
    h.dispose();
  }
});

test('主线演出 / quest-184 第一次到罗尼恩：补村子异样，完成与奖励链不变', async () => {
  const h = createQuestMechanismRuntime(content);
  try {
    const quest = await h.prepareAndAdmitQuest('quest-184');
    assert.equal(await h.completeQuest(quest), 'completed');
    assert.equal(h.session.status('quest-184'), 'completed');

    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('太安静了')));
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('安静得像是没有人住')));
    assert.deepEqual(h.session.rewardReceiptFor('quest-184'), {
      experience: 2406,
      money: moneyGain(500),
      items: [],
    });
    assert.equal(
      h.log.popups.filter(popup => popup.kind === 'complete' && popup.questId === 'quest-184').length,
      1,
    );
  } finally {
    h.dispose();
  }
});

test('主线演出 / 第三批对白结构守卫：只插对白，命令、出口与任务链不变', () => {
  const scriptNode = (scriptId: string, nodeId: string) =>
    content.campaign.scripts[scriptId]!.nodes.find(node => node.id === nodeId)!;
  const dialogueTexts = (scriptId: string, nodeId: string) =>
    (scriptNode(scriptId, nodeId).presentation ?? [])
      .filter(action => action.type === 'dialogue')
      .map(action => action.text);

  assert.ok(dialogueTexts('complete:meet-portia', 'settle').includes('……没有。'));
  assert.ok(dialogueTexts('complete:meet-portia', 'settle').includes('嘴上说没有，脸上可全写着呢。'));
  assert.deepEqual(scriptNode('complete:meet-portia', 'settle').commands, [
    { type: 'quest', command: { type: 'complete', quest: 'meet-portia' } },
  ]);
  assert.deepEqual(scriptNode('complete:meet-portia', 'settle').exit, {
    type: 'next',
    target: { script: 'complete:meet-portia', node: 'reward-popup' },
  });

  assert.ok(dialogueTexts('event-9', 'scene-1').includes('……为什么要选我？'));
  assert.ok(dialogueTexts('event-9', 'scene-1').includes('因为你看上去，不像会轻易听命的人。'));
  assert.deepEqual(scriptNode('event-9', 'scene-1').commands, []);
  assert.equal(scriptNode('event-9', 'scene-1').exit.type, 'branch');

  assert.ok(dialogueTexts('event-168', 'scene-2').includes('那东西，真的有那么重要吗？'));
  assert.ok(dialogueTexts('event-168', 'scene-2').includes('……不该问的别问。'));
  assert.deepEqual(scriptNode('event-168', 'scene-2').commands, []);
  assert.deepEqual(scriptNode('event-168', 'scene-3').commands, [
    { type: 'quest', command: { type: 'script-complete', quest: 'quest-139' } },
  ]);
  assert.deepEqual(scriptNode('event-168', 'scene-6').commands, [
    { type: 'quest', command: { type: 'accept', quest: 'quest-140' } },
  ]);

  assert.ok(dialogueTexts('event-169', 'scene-2').some(text => text.includes('跟丢了')));
  assert.ok(dialogueTexts('event-169', 'scene-2').some(text => text.includes('先追上去再说')));
  assert.deepEqual(scriptNode('event-169', 'scene-2').commands, []);
  assert.deepEqual(scriptNode('event-169', 'scene-2').exit, {
    type: 'next',
    target: { script: 'event-169', node: 'done' },
  });

  assert.ok(dialogueTexts('event-209', 'scene-2').some(text => text.includes('太安静了')));
  assert.ok(dialogueTexts('event-209', 'scene-2').some(text => text.includes('安静得像是没有人住')));
  assert.deepEqual(scriptNode('event-209', 'scene-3').commands, [
    { type: 'quest', command: { type: 'script-complete', quest: 'quest-184' } },
  ]);
  assert.deepEqual(scriptNode('event-209', 'scene-6').commands, [
    { type: 'quest', command: { type: 'accept', quest: 'quest-185' } },
  ]);

  assert.ok(dialogueTexts('event-220', 'scene-2').some(text => text.includes('她就在前面')));
  assert.ok(dialogueTexts('event-220', 'scene-2').some(text => text.includes('为什么一直不肯停下来')));
  assert.deepEqual(scriptNode('event-220', 'scene-3').commands, [
    { type: 'quest', command: { type: 'script-complete', quest: 'quest-189' } },
  ]);
  assert.deepEqual(scriptNode('event-220', 'scene-6').commands, [
    { type: 'quest', command: { type: 'accept', quest: 'quest-190' } },
  ]);

  assert.ok(dialogueTexts('event-340', 'scene-1').some(text => text.includes('圣女的体温还在下降')));
  assert.ok(dialogueTexts('event-340', 'scene-1').some(text => text.includes('不能再耽搁了')));
  assert.deepEqual(scriptNode('event-340', 'scene-2').commands, [
    { type: 'quest', command: { type: 'script-complete', quest: 'quest-305' } },
  ]);
  assert.deepEqual(scriptNode('event-340', 'scene-5').commands, [
    { type: 'quest', command: { type: 'accept', quest: 'quest-306' } },
  ]);

  for (const eventId of ['event-28', 'event-280']) {
    const dialogueCount = content.campaign.scripts[eventId]!.nodes.reduce(
      (count, node) => count + (node.presentation ?? []).filter(action => action.type === 'dialogue').length,
      0,
    );
    assert.equal(dialogueCount, 0, `${eventId} 是无对白转场，不应补对白`);
  }
});
