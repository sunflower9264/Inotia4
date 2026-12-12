import assert from 'node:assert/strict';
import test from 'node:test';
import { interactionCandidateRank } from '../src/domain/interaction.ts';
import { headlessContent, playthrough } from './helpers/story-playthrough.ts';

test('日志外任务进行中，拦住主角的贝恩不会把进度文本当对话', async () => {
  const h = playthrough();
  h.session.applyStoryCommands([{
    type: 'travel',
    destination: { map: 'south-pendrik-6312caf9', x: 376, y: 248, facing: 'south' },
  }]);
  assert.equal(h.session.accept('quest-90'), true);
  assert.equal(h.session.status('quest-90'), 'active');

  const entity = headlessContent.campaign.placements.find(placement => placement.id === 'story-npc-239');
  assert.ok(entity, '贝恩的世界摆放必须存在');
  const actor = headlessContent.world.actors['ben-a380d77f'];
  assert.ok(actor, '贝恩的演员定义必须存在');

  assert.equal(h.session.markerActor('ben-a380d77f', 'npc-239'), false, '进行中不进入对话候选');
  assert.equal(
    interactionCandidateRank(entity, actor, h.session, false, 'south-pendrik-6312caf9'),
    null,
    '没有描述的进行中任务 NPC 不再是交互候选',
  );
  const before = h.lines.length;
  await h.director.interact(entity, actor);
  await h.idle();
  assert.equal(h.lines.length, before, '不能弹出“贝恩的士兵”这类占位进度文本');
});
