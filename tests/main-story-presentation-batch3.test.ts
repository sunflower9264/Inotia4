import assert from 'node:assert/strict';
import test from 'node:test';
import { moneyGain } from '../src/domain/economy.ts';
import type { StoryEvent } from '../src/domain/story-graph.ts';
import { createStoryTestRuntime, loadOfficialQuestContent } from './support/story-test-runtime.ts';

const content = loadOfficialQuestContent();

function eventOf(id: string): StoryEvent {
  const event = content.campaign.events.find(entry => entry.id === id);
  assert.ok(event, `缺少剧情事件：${id}`);
  return event;
}

function placeAt(h: ReturnType<typeof createStoryTestRuntime>, map: string, x: number, y: number): void {
  h.director.holdTriggers();
  h.placeAtDestination({ map, x, y, facing: 'south' });
  h.director.releaseTriggers();
}

function completePopup(h: ReturnType<typeof createStoryTestRuntime>, questId: string) {
  return h.log.popups.find(popup => popup.kind === 'complete' && popup.questId === questId);
}

test('主线演出 / meet-portia 费罗赛普妮初次见面：有来有回，完成与奖励链不变', async () => {
  const h = createStoryTestRuntime(content, { targetQuestId: 'grafton-mission' });
  try {
    // 自然走完序章与教主差事，再去找费罗赛普妮。
    assert.equal(await h.fireStoryEvent(eventOf('event-0')), true);
    assert.equal(await h.fireStoryEvent(eventOf('event-1')), true);
    assert.equal(await h.fireStoryEvent(eventOf('event-11')), true);
    await h.winActiveEncounters();
    assert.equal(await h.fireStoryEvent(eventOf('event-2')), true);

    h.travelToMapEntrance('shadow-forest-east');
    await h.settle();
    const barricade = h.visibleEntities('shadow-forest-east').find(
      entity => entity.actor === 'barricade-a1eb664e' && entity.characterId === 'npc-120',
    );
    assert.ok(barricade, 'shadow-forest-east 应存在路障障碍');
    await h.interactWithEntity(barricade, 'shadow-forest-east');
    await h.winActiveEncounters();
    assert.equal(await h.fireStoryEvent(eventOf('event-3')), true);

    h.travelToMapEntrance('silent-cave-entrance');
    await h.settle();
    h.travelToMapEntrance('silent-cave-depths');
    await h.settle();
    await h.winActiveEncounters();
    for (const mapId of ['silent-cave-entrance', 'shadow-forest-east', 'shadow-forest-west', 'shadow-camp']) {
      h.travelToMapEntrance(mapId);
      await h.settle();
    }
    const darius = h.locateEntity('darius', 'npc-40', ['shadow-camp']);
    h.queueChoices('option-3');
    await h.interactWithEntity(darius.entity, 'shadow-camp');
    assert.equal(h.session.status('grafton-mission'), 'completed');
    assert.equal(h.session.status('cardinal-summons'), 'ready');

    h.travelToMapEntrance('sanctus-church');
    await h.settle();
    const janus = h.locateEntity('janus', 'npc-55', ['sanctus-church']);
    await h.interactWithEntity(janus.entity, 'sanctus-church');
    assert.equal(h.session.status('cardinal-summons'), 'completed');
    assert.equal(h.session.status('meet-portia'), 'ready');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-8'), '完成教主差事后应触发 event-8');

    const portia = h.locateEntity('portia', 'npc-54', ['shadow-hall']);
    await h.interactWithEntity(portia.entity, 'shadow-hall');
    assert.equal(h.session.status('meet-portia'), 'completed');

    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('嘴上说没有')));
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('高纯度灵核')));
    assert.deepEqual(h.session.rewardReceiptFor('meet-portia'), {
      experience: 298,
      money: moneyGain(10),
      items: [],
    });
    const popup = completePopup(h, 'meet-portia');
    assert.ok(popup, '完成任务应弹出真实完成弹窗');
    assert.equal(popup.statusAtOpen, 'completed');
    assert.deepEqual(popup.reward, { experience: 298, money: moneyGain(10), items: [] });
    assert.equal(h.log.popups.filter(entry => entry.kind === 'complete' && entry.questId === 'meet-portia').length, 1);
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});

test('主线演出 / quest-184 第一次到罗尼恩：补村子异样，完成与奖励链不变', async () => {
  const h = createStoryTestRuntime(content);
  try {
    assert.equal(h.session.accept('quest-179'), true);
    placeAt(h, 'eldorn-forest-clearings-9c7ba488', 232, 376);
    assert.equal(await h.director.enterRegion('event-206', 'eldorn-forest-clearings-9c7ba488'), true);
    await h.settle();
    await h.winActiveEncounters();
    assert.equal(h.session.status('quest-179'), 'completed');
    assert.equal(h.session.status('quest-183'), 'active');

    placeAt(h, 'eldorn-forest-4-280f2bf7', 664, 536);
    await h.settle();
    const bush = h.visibleEntities('eldorn-forest-4-280f2bf7').find(entity => entity.id === 'p2-q183-berry-bush');
    assert.ok(bush, '艾多伦丛林4 应存在莓丛交互实体');
    await h.interactWithEntity(bush, 'eldorn-forest-4-280f2bf7');
    await h.settle();
    await h.winActiveEncounters();
    assert.equal(h.session.status('quest-183'), 'ready');

    placeAt(h, 'eldorn-forest-clearings-9c7ba488', 280, 264);
    await h.settle();
    const elrien = h.locateEntity('story-yirien-27c6ae81', 'npc-372', ['eldorn-forest-clearings-9c7ba488']);
    await h.interactWithEntity(elrien.entity, 'eldorn-forest-clearings-9c7ba488');
    assert.equal(h.session.status('quest-183'), 'completed');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-208'), '完成野草莓应触发 event-208');
    assert.equal(h.session.status('quest-184'), 'active');

    placeAt(h, 'west-rinoen-4886d4f6', 632, 136);
    assert.equal(await h.director.enterRegion('event-209', 'west-rinoen-4886d4f6'), true);
    await h.settle();
    assert.equal(h.session.status('quest-184'), 'completed');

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

  assert.ok(dialogueTexts('event-9', 'scene-1').some(text => text.includes('高纯度灵核')));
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
  assert.ok(dialogueTexts('event-169', 'scene-2').some(text => text.includes('还在附近')));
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

  assert.ok(dialogueTexts('event-340', 'scene-1').some(text => text.includes('熊的尸体')));
  assert.ok(dialogueTexts('event-340', 'scene-1').some(text => text.includes('有人类居住')));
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
