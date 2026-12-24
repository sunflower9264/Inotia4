import assert from 'node:assert/strict';
import test from 'node:test';
import { createStoryTestRuntime, loadOfficialQuestContent } from './support/story-test-runtime.ts';

const content = loadOfficialQuestContent();

function eventOf(id: string) {
  const event = content.campaign.events.find(entry => entry.id === id);
  assert.ok(event, `缺少剧情事件：${id}`);
  return event;
}

test('序章《刺杀格里普顿伯爵》端到端：新局真实动作推进原生路障、遭遇战胜利事件与交付', async () => {
  const h = createStoryTestRuntime(content);
  try {
    // 1. 新局开场与 event-1 接取《刺杀格里普顿伯爵》
    await h.fireStoryEvent(eventOf('event-0'));
    await h.fireStoryEvent(eventOf('event-1'));
    assert.equal(h.session.status('grafton-mission'), 'active', '开场区域事件应接取《刺杀格里普顿伯爵》');
    assert.ok(
      h.log.popups.some(popup => popup.kind === 'start' && popup.questId === 'grafton-mission'),
      '接取任务时应弹出开始弹窗',
    );

    // 2. 巡逻 event-11（击败巡逻兵遭遇）与鑫迪 event-2
    await h.fireStoryEvent(eventOf('event-11'));
    await h.winActiveEncounters();
    assert.equal(h.session.runtimeState.completedEvents.includes('event-11'), true);
    await h.fireStoryEvent(eventOf('event-2'));
    assert.equal(h.session.runtimeState.completedEvents.includes('event-2'), true);

    // 3. 影子丛林2 路障只在 shadow-forest-east 暴露 near 事件，绝不在首都激活
    h.travelToMapEntrance('shadow-forest-east');
    await h.settle();
    const barricade = h.visibleEntities('shadow-forest-east').find(
      entity => entity.actor === 'barricade-a1eb664e' && entity.characterId === 'npc-120',
    );
    assert.ok(barricade, 'shadow-forest-east 应存在可见路障 barricade-a1eb664e (npc-120)');
    assert.equal(h.session.hasNearEvent(barricade, 'shadow-forest-east'), true, 'event-2 完成后丛林路障应暴露 near 事件');
    assert.equal(h.session.nearEvent(barricade, 'shadow-forest-east')?.id, 'event-13');
    const capitalBarricade = content.maps.get('berkel-capital')!.entities.find(
      entity => entity.actor === 'barricade-a1eb664e' && entity.characterId === 'npc-120',
    );
    assert.ok(capitalBarricade, '贝勒塞首都应存在同款路障实体');
    assert.equal(
      h.session.hasNearEvent(capitalBarricade, 'berkel-capital'),
      false,
      '限定 shadow-forest-east 的 event-13 绝不能在 berkel-capital 激活',
    );

    // 4. 交互路障触发 event-13 并开启 event-13-battle，获胜后自动触发 event-14
    const popupsBeforeBarricade = h.log.popups.length;
    const barricadeOutcome = await h.interactWithEntity(barricade, 'shadow-forest-east');
    assert.equal(barricadeOutcome, 'story');
    assert.equal(
      h.session.storyWorld.activeEncounters.some(encounter => encounter.definitionId === 'event-13-battle'),
      true,
      '交互路障后应开启遭遇战 event-13-battle',
    );
    assert.equal(h.log.popups.length, popupsBeforeBarricade, '原生路障遭遇不应弹出任何日志外任务面板');
    await h.winActiveEncounters();
    assert.equal(h.session.runtimeState.completedEvents.includes('event-13'), true, 'event-13 应在战后收尾');
    assert.equal(h.session.runtimeState.completedEvents.includes('event-14'), true, '赢得 event-13-battle 后应自动触发 event-14');
    assert.equal(h.session.hasNearEvent(barricade, 'shadow-forest-east'), false, 'event-13 完成后路障不再重复触发');

    // 5. 偷听 event-3 -> 进入洞穴深处触发 event-4 并开启 event-4-battle
    await h.fireStoryEvent(eventOf('event-3'));
    await h.fireStoryEvent(eventOf('event-4'));
    assert.equal(
      h.session.storyWorld.activeEncounters.some(encounter => encounter.definitionId === 'event-4-battle'),
      true,
      '进入寂静洞穴深处后 event-4 应开启 event-4-battle',
    );

    // 6. 击败格里普顿伯爵遭遇 -> 自动触发 event-5 且《刺杀格里普顿伯爵》进入待交付
    await h.winActiveEncounters();
    assert.equal(h.session.runtimeState.completedEvents.includes('event-4'), true);
    assert.equal(h.session.runtimeState.completedEvents.includes('event-5'), true, '赢得 event-4-battle 后应自动触发 event-5');
    assert.equal(h.session.status('grafton-mission'), 'ready', '击败格里普顿伯爵后任务进入待交付');

    // 7. 返回黑暗骑士团营地找达里乌斯交付 -> 完成 grafton-mission 并自动串联 event-6
    h.travelToMapEntrance('shadow-camp');
    await h.settle();
    h.queueChoices('option-3');
    await h.interactByIdentity('darius', 'npc-40', ['shadow-camp']);
    assert.equal(h.session.status('grafton-mission'), 'completed', '交付给达里乌斯后应完成《刺杀格里普顿伯爵》');
    assert.equal(h.session.runtimeState.completedEvents.includes('event-6'), true, '完成《刺杀格里普顿伯爵》后应自动触发 event-6');
    assert.ok(
      h.log.popups.some(popup => popup.kind === 'start' && popup.questId === 'cardinal-summons'),
      '交付后应弹出后续任务接取弹窗',
    );
    assert.equal(h.session.status('cardinal-summons'), 'ready', '纯对话任务接取后即待交付');
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});
