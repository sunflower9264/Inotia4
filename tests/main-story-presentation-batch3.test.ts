import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { moneyGain } from '../src/domain/economy.ts';
import type { StoryEvent } from '../src/domain/story-graph.ts';
import { assertSequelStorySaveContract, readSequelStorySave } from './support/sequel-story-saves.ts';
import { PROLOGUE_ROUTE } from './support/playthrough-routes.ts';
import { createStoryTestRuntime, loadOfficialQuestContent } from './support/story-test-runtime.ts';

const content = loadOfficialQuestContent();

function eventOf(id: string): StoryEvent {
  const event = content.campaign.events.find(entry => entry.id === id);
  assert.ok(event, `缺少剧情事件：${id}`);
  return event;
}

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

function completePopup(h: ReturnType<typeof createStoryTestRuntime>, questId: string) {
  return h.log.popups.find(popup => popup.kind === 'complete' && popup.questId === questId);
}

test('主线演出 / meet-portia 费罗赛普妮初次见面：对白文本、说话人与完成奖励链保持', () => {
  const quest = content.campaign.quests.find(entry => entry.id === 'meet-portia');
  assert.ok(quest, 'meet-portia 必须存在');
  assert.equal(quest.completeScript, 'complete:meet-portia');
  assert.deepEqual(quest.rewards, { experience: 298, money: 10, items: [] });

  const settleLines = dialogueLines('complete:meet-portia', 'settle');
  assert.deepEqual(settleLines.find(line => line.text === '嘴上说没有，脸上可全写着呢。'), {
    speaker: '费罗赛普妮',
    actor: 'portia',
    text: '嘴上说没有，脸上可全写着呢。',
  });
  assert.ok(settleLines.some(line =>
    line.speaker === '凯恩' && line.actor === 'kiyan' && line.text === '……没有。'));
  assert.deepEqual(scriptNode('complete:meet-portia', 'reward-popup').presentation, [
    { type: 'quest-popup', kind: 'complete', quest: 'meet-portia' },
  ]);

  const event9Lines = dialogueLines('event-9', 'scene-1');
  assert.ok(event9Lines.some(line =>
    line.speaker === '费罗赛普妮' &&
    line.actor === 'portia' &&
    line.text.includes('高纯度灵核')));
  assert.deepEqual(scriptNode('event-9', 'scene-2').commands, [
    { type: 'quest', command: { type: 'accept', quest: 'knight-uniform' } },
  ]);

  assert.deepEqual(eventOf('event-6').condition, {
    type: 'all',
    conditions: [{ type: 'quest', quest: 'grafton-mission', status: 'completed' }],
  });
  const choiceExit = scriptNode('event-6', 'choice-3').exit;
  assert.equal(choiceExit.type, 'choice');
  if (choiceExit.type === 'choice') {
    assert.deepEqual(choiceExit.cases['option-3'], { script: 'event-6', node: 'done' });
  }
  assert.deepEqual(eventOf('event-411').condition, {
    type: 'all',
    conditions: [{ type: 'choice', choice: 'choice-10', value: 'option-3' }],
  });
  assert.deepEqual(scriptNode('event-411', 'scene-3').commands, [
    { type: 'quest', command: { type: 'accept', quest: 'cardinal-summons' } },
  ]);

  assert.deepEqual(eventOf('event-8').condition, {
    type: 'all',
    conditions: [{ type: 'quest', quest: 'cardinal-summons', status: 'completed' }],
  });
  assert.deepEqual(scriptNode('event-8', 'scene-3').commands, [
    { type: 'quest', command: { type: 'accept', quest: 'meet-portia' } },
  ]);
});

test('主线演出 / meet-portia 前置链路由序章自动通关路线与契约快照覆盖', () => {
  assert.equal(PROLOGUE_ROUTE[0]?.kind, 'start-new-game', 'event-0 由新局开场触发');
  const triggered = PROLOGUE_ROUTE
    .filter(step => step.kind === 'trigger-event')
    .map(step => step.eventId);
  assert.deepEqual(triggered, ['event-1', 'event-11', 'event-2', 'event-3']);
  assert.ok(PROLOGUE_ROUTE.some(step =>
    step.kind === 'win-encounter' && step.target === 'event-11-battle'));
  assert.ok(PROLOGUE_ROUTE.some(step =>
    step.kind === 'interact' &&
    step.actor === 'barricade-a1eb664e' &&
    step.characterId === 'npc-120' &&
    step.mapId === 'shadow-forest-east'));
  assert.ok(PROLOGUE_ROUTE.some(step =>
    step.kind === 'win-encounter' && step.target === 'event-13-battle'));
  assert.ok(PROLOGUE_ROUTE.some(step =>
    step.kind === 'win-encounter' && step.target === 'event-4-battle'));
  assert.ok(PROLOGUE_ROUTE.some(step =>
    step.kind === 'interact' && step.actor === 'darius' && step.characterId === 'npc-40'));
  assert.ok(PROLOGUE_ROUTE.some(step =>
    step.kind === 'choose' && step.value === 'option-3'));

  const snapshot = JSON.parse(
    readFileSync(new URL('./fixtures/story-contract-snapshot.json', import.meta.url), 'utf8'),
  ) as { events: Record<string, unknown>; scripts: Record<string, unknown> };
  for (const eventId of ['event-0', 'event-1', 'event-11', 'event-2', 'event-3', 'event-8', 'event-9']) {
    assert.ok(snapshot.events[eventId], `契约快照应覆盖事件 ${eventId}`);
  }
  for (const scriptId of [
    'event-0',
    'event-1',
    'event-11',
    'event-2',
    'event-3',
    'event-8',
    'event-9',
    'complete:meet-portia',
    'complete:grafton-mission',
    'complete:cardinal-summons',
  ]) {
    assert.ok(snapshot.scripts[scriptId], `契约快照应覆盖脚本 ${scriptId}`);
  }
});

test('主线演出 / quest-184 第一次到罗尼恩：从合法存档真实触发，对白、状态与奖励链不变', async () => {
  const save = readSequelStorySave('hook-5-rinoen-arrival');
  assertSequelStorySaveContract('hook-5-rinoen-arrival', save);
  assert.equal(save.session.questBook.quests.find(([id]) => id === 'quest-184')?.[1].status, 'active');
  assert.ok(save.session.storyWorld.flags.includes('event-206'), '夹具应已完成前置事件 event-206');
  assert.ok(save.session.storyWorld.flags.includes('event-208'), '夹具应已完成前置事件 event-208');
  assert.equal(save.session.storyWorld.flags.includes('event-209'), false, '夹具不应提前完成 event-209');

  const h = createStoryTestRuntime(content, { saved: save });
  try {
    assert.equal(h.session.status('quest-184'), 'active');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-206'));
    assert.ok(h.session.runtimeState.completedEvents.includes('event-208'));
    assert.equal(h.session.runtimeState.completedEvents.includes('event-209'), false);

    const fired = await h.fireStoryEvent(eventOf('event-209'));
    await h.settle();
    assert.equal(fired, true, '真实区域触发应能进入西罗尼恩并播放 event-209');

    assert.equal(h.session.status('quest-184'), 'completed');
    assert.equal(h.session.status('quest-185'), 'ready');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-209'));
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('太安静了')));
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('安静得像是没有人住')));
    assert.deepEqual(h.session.rewardReceiptFor('quest-184'), {
      experience: 2406,
      money: moneyGain(500),
      items: [],
    });
    const popup = completePopup(h, 'quest-184');
    assert.ok(popup, '完成任务应弹出真实完成弹窗');
    assert.equal(popup.statusAtOpen, 'completed');
    assert.deepEqual(popup.reward, { experience: 2406, money: moneyGain(500), items: [] });
    assert.equal(h.log.popups.filter(entry => entry.kind === 'complete' && entry.questId === 'quest-184').length, 1);
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});

test('主线演出 / 第三批对白结构守卫：只插对白，命令、出口与任务链不变', () => {
  assert.ok(dialogueLines('complete:meet-portia', 'settle').some(line =>
    line.speaker === '费罗赛普妮' &&
    line.actor === 'portia' &&
    line.text === '嘴上说没有，脸上可全写着呢。'));
  assert.ok(dialogueLines('complete:meet-portia', 'settle').some(line => line.text === '……没有。'));
  assert.deepEqual(scriptNode('complete:meet-portia', 'settle').commands, [
    { type: 'quest', command: { type: 'complete', quest: 'meet-portia' } },
  ]);
  assert.deepEqual(scriptNode('complete:meet-portia', 'settle').exit, {
    type: 'next',
    target: { script: 'complete:meet-portia', node: 'reward-popup' },
  });

  assert.ok(dialogueLines('event-9', 'scene-1').some(line =>
    line.speaker === '费罗赛普妮' && line.actor === 'portia' && line.text.includes('高纯度灵核')));
  assert.deepEqual(scriptNode('event-9', 'scene-1').commands, []);
  assert.equal(scriptNode('event-9', 'scene-1').exit.type, 'branch');

  assert.ok(dialogueLines('event-168', 'scene-2').some(line => line.text === '那东西，真的有那么重要吗？'));
  assert.ok(dialogueLines('event-168', 'scene-2').some(line => line.text === '……不该问的别问。'));
  assert.deepEqual(scriptNode('event-168', 'scene-2').commands, []);
  assert.deepEqual(scriptNode('event-168', 'scene-3').commands, [
    { type: 'quest', command: { type: 'script-complete', quest: 'quest-139' } },
  ]);
  assert.deepEqual(scriptNode('event-168', 'scene-6').commands, [
    { type: 'quest', command: { type: 'accept', quest: 'quest-140' } },
  ]);

  assert.ok(dialogueLines('event-169', 'scene-2').some(line => line.text.includes('跟丢了')));
  assert.ok(dialogueLines('event-169', 'scene-2').some(line => line.text.includes('还在附近')));
  assert.deepEqual(scriptNode('event-169', 'scene-2').commands, []);
  assert.deepEqual(scriptNode('event-169', 'scene-2').exit, {
    type: 'next',
    target: { script: 'event-169', node: 'done' },
  });

  assert.ok(dialogueLines('event-209', 'scene-2').some(line =>
    line.speaker === '凯恩' && line.actor === 'kiyan' && line.text.includes('太安静了')));
  assert.ok(dialogueLines('event-209', 'scene-2').some(line =>
    line.speaker === '凯恩' && line.actor === 'kiyan' && line.text.includes('安静得像是没有人住')));
  assert.deepEqual(scriptNode('event-209', 'scene-3').commands, [
    { type: 'quest', command: { type: 'script-complete', quest: 'quest-184' } },
  ]);
  assert.deepEqual(scriptNode('event-209', 'scene-6').commands, [
    { type: 'quest', command: { type: 'accept', quest: 'quest-185' } },
  ]);

  assert.ok(dialogueLines('event-220', 'scene-2').some(line => line.text.includes('她就在前面')));
  assert.ok(dialogueLines('event-220', 'scene-2').some(line => line.text.includes('为什么一直不肯停下来')));
  assert.deepEqual(scriptNode('event-220', 'scene-3').commands, [
    { type: 'quest', command: { type: 'script-complete', quest: 'quest-189' } },
  ]);
  assert.deepEqual(scriptNode('event-220', 'scene-6').commands, [
    { type: 'quest', command: { type: 'accept', quest: 'quest-190' } },
  ]);

  assert.ok(dialogueLines('event-340', 'scene-1').some(line => line.text.includes('熊的尸体')));
  assert.ok(dialogueLines('event-340', 'scene-1').some(line => line.text.includes('有人类居住')));
  assert.deepEqual(scriptNode('event-340', 'scene-2').commands, [
    { type: 'quest', command: { type: 'script-complete', quest: 'quest-305' } },
  ]);
  assert.deepEqual(scriptNode('event-340', 'scene-5').commands, [
    { type: 'quest', command: { type: 'accept', quest: 'quest-306' } },
  ]);

  const event28Dialogues = content.campaign.scripts['event-28']!.nodes.flatMap(node =>
    (node.presentation ?? []).filter(action => action.type === 'dialogue').map(action => action.text),
  );
  assert.ok(event28Dialogues.some(text => text.includes('蜘蛛女王')), 'event-28 应保留战后对白');

  const event280Dialogues = content.campaign.scripts['event-280']!.nodes.flatMap(node =>
    (node.presentation ?? []).filter(action => action.type === 'dialogue').map(action => action.text),
  );
  assert.ok(event280Dialogues.some(text => text.includes('暗精灵魔法短剑')), 'event-280 应保留开路旁白');
});