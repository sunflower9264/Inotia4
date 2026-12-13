import assert from 'node:assert/strict';
import test from 'node:test';
import { interactionCandidateRank } from '../src/domain/interaction.ts';
import { headlessContent, playthrough } from './helpers/story-playthrough.ts';

test('遭遇战未胜前，拦住主角的贝恩无近身剧情也不会把占位文本当对话', async () => {
  const h = playthrough();
  try {
    h.session.applyStoryCommands([
      {
        type: 'travel',
        destination: { map: 'south-pendrik-6312caf9', x: 376, y: 248, facing: 'south' },
      },
      {
        type: 'encounter',
        encounter: {
          id: 'test:event-144-battle',
          definitionId: 'event-144-battle',
          map: 'south-pendrik-6312caf9',
          status: 'active',
          spawns: [],
        },
      },
    ]);

    const entity = headlessContent.campaign.placements.find(placement => placement.id === 'story-npc-239');
    assert.ok(entity, '贝恩的世界摆放必须存在');
    const actor = headlessContent.world.actors['ben-a380d77f'];
    assert.ok(actor, '贝恩的演员定义必须存在');

    assert.equal(h.session.hasNearEvent(entity, 'south-pendrik-6312caf9'), false, '遭遇未获胜前不开放 event-145');
    assert.equal(h.session.markerActor('ben-a380d77f', 'npc-239'), false, '无任务槽时不进入对话候选');
    assert.equal(
      interactionCandidateRank(entity, actor, h.session, false, 'south-pendrik-6312caf9'),
      null,
      '没有描述且未触发近身剧情的 NPC 不再是交互候选',
    );
    const before = h.lines.length;
    await h.director.interact(entity, actor);
    await h.idle();
    assert.equal(h.lines.length, before, '不能弹出“贝恩的士兵”这类占位进度文本');

    // 击败遭遇后，贝恩通过原生 near 事件 event-145 开放交互
    h.session.applyStoryCommands([
      { type: 'world', command: { kind: 'encounter-result', id: 'test:event-144-battle', result: 'won' } },
    ]);
    assert.equal(h.session.hasNearEvent(entity, 'south-pendrik-6312caf9'), true, '遭遇获胜后应开放 event-145');
    assert.notEqual(
      interactionCandidateRank(entity, actor, h.session, false, 'south-pendrik-6312caf9'),
      null,
      '遭遇获胜后贝恩进入可交互候选',
    );
  } finally {
    h.director.dispose();
  }
});
