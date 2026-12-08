import assert from 'node:assert/strict';
import test from 'node:test';
import { createGmActions } from '../src/debug/gm-actions.ts';
import { planQuestStart } from '../src/debug/quest-jump.ts';
import type { HeadlessStoryContent } from '../src/debug/story-headless.ts';
import { applyQuestStartPlan } from './helpers/quest-jump-fixture.ts';
import { gmStoryPorts, headlessContent, playthrough } from './helpers/story-playthrough.ts';

test('GM completion plays a quest event that headless fast-forward did not run', async () => {
  const h = playthrough();
  try {
    const plan = planQuestStart(h.session.campaign, h.session, 'grafton-mission', 'active');
    applyQuestStartPlan(h.session, plan);
    await h.idle();
    // 模拟无头推进没有覆盖到的后续事件（线上由任务链内容裁剪与地图裁剪造成同样的缺口）。
    const headless: HeadlessStoryContent = {
      ...headlessContent,
      campaign: {
        ...headlessContent.campaign,
        events: headlessContent.campaign.events.filter(event => event.id !== 'event-6'),
      },
    };
    const gm = createGmActions({
      session: h.session,
      campaign: h.session.campaign,
      director: h.director,
      status: () => ({ mode: 'game', ready: true }),
      report: async () => true,
      ...gmStoryPorts(h, headless),
    });
    const result = await gm.completeCurrentQuest('grafton-mission');
    await h.idle();
    assert.equal(result.ok, true, result.reason);
    assert.equal(h.director.runtime.eventStatus('event-6'), 'completed',
      '任务完成解锁的剧情演出必须回到真实世界补演');
  } finally {
    h.director.dispose();
  }
});
