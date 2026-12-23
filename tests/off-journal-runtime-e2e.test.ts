import assert from 'node:assert/strict';
import test from 'node:test';
import { createPlaythroughHarness } from './support/playthrough-harness.ts';

test('序章《刺杀格里普顿伯爵》端到端：新局真实动作推进原生路障、遭遇战胜利事件与交付', async () => {
  const h = createPlaythroughHarness();
  try {
    // 1. 新局开场与 event-1 接取《刺杀格里普顿伯爵》
    await h.startNewGame();
    await h.triggerEvent('event-1');
    assert.equal(h.pendingPopup()?.questId, 'grafton-mission', '开场事件应弹出接取任务弹窗');
    await h.confirmPopup({ kind: 'start', questId: 'grafton-mission' });
    assert.equal(h.session.status('grafton-mission'), 'active');

    // 2. 巡逻 event-11（击败巡逻兵遭遇）与鑫迪 event-2
    await h.travel('shadow-forest-west');
    await h.triggerEvent('event-11');
    await h.winEncounter('event-11-battle');
    assert.equal(h.session.runtimeState.completedEvents.includes('event-11'), true);
    await h.triggerEvent('event-2');
    assert.equal(h.session.runtimeState.completedEvents.includes('event-2'), true);

    // 3. 影子丛林2 路障只在 shadow-forest-east 暴露 near 事件，绝不在首都激活
    await h.travel('shadow-forest-east');
    const barricade = h.visibleEntities('shadow-forest-east').find(
      entity => entity.actor === 'barricade-a1eb664e' && entity.characterId === 'npc-120',
    );
    assert.ok(barricade, 'shadow-forest-east 应存在可见路障 barricade-a1eb664e (npc-120)');
    assert.equal(h.session.hasNearEvent(barricade, 'shadow-forest-east'), true, 'event-2 完成后丛林路障应暴露 near 事件');
    assert.equal(h.session.nearEvent(barricade, 'shadow-forest-east')?.id, 'event-13');
    const capitalBarricade = h.content.maps.get('berkel-capital')!.entities.find(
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
    const barricadeOutcome = await h.interact({
      actor: 'barricade-a1eb664e',
      characterId: 'npc-120',
      mapId: 'shadow-forest-east',
    });
    assert.equal(barricadeOutcome.nearEvent, 'event-13');
    assert.equal(
      h.session.storyWorld.activeEncounters.some(encounter => encounter.definitionId === 'event-13-battle'),
      true,
      '交互路障后应开启遭遇战 event-13-battle',
    );
    assert.equal(h.log.popups.length, popupsBeforeBarricade, '原生路障遭遇不应弹出任何日志外任务面板');
    await h.winEncounter('event-13-battle');
    assert.equal(h.session.runtimeState.completedEvents.includes('event-13'), true, 'event-13 应在战后收尾');
    assert.equal(h.session.runtimeState.completedEvents.includes('event-14'), true, '赢得 event-13-battle 后应自动触发 event-14');
    assert.equal(h.session.hasNearEvent(barricade, 'shadow-forest-east'), false, 'event-13 完成后路障不再重复触发');

    // 5. 偷听 event-3 -> 进入洞穴深处触发 event-4 并开启 event-4-battle
    await h.triggerEvent('event-3');
    await h.travel('silent-cave-entrance');
    await h.travel('silent-cave-depths');
    assert.equal(
      h.session.storyWorld.activeEncounters.some(encounter => encounter.definitionId === 'event-4-battle'),
      true,
      '进入寂静洞穴深处后 event-4 应开启 event-4-battle',
    );

    // 6. 击败格里普顿伯爵遭遇 -> 自动触发 event-5 且《刺杀格里普顿伯爵》进入待交付
    await h.winEncounter('event-4-battle');
    assert.equal(h.session.runtimeState.completedEvents.includes('event-4'), true);
    assert.equal(h.session.runtimeState.completedEvents.includes('event-5'), true, '赢得 event-4-battle 后应自动触发 event-5');
    assert.equal(h.session.status('grafton-mission'), 'ready', '击败格里普顿伯爵后任务进入待交付');

    // 7. 返回黑暗骑士团营地找达里乌斯交付 -> 完成 grafton-mission 并自动串联 event-6
    await h.travel('silent-cave-entrance');
    await h.travel('shadow-forest-east');
    await h.travel('shadow-forest-west');
    await h.travel('shadow-camp');
    await h.interact({ actor: 'darius', characterId: 'npc-40', mapId: 'shadow-camp' });
    await h.choose('option-3');
    await h.confirmPopup({ kind: 'complete', questId: 'grafton-mission' });
    assert.equal(h.session.status('grafton-mission'), 'completed', '交付给达里乌斯后应完成《刺杀格里普顿伯爵》');
    assert.equal(h.session.runtimeState.completedEvents.includes('event-6'), true, '完成《刺杀格里普顿伯爵》后应自动触发 event-6');
    assert.equal(h.pendingPopup()?.questId, 'cardinal-summons', '交付后应弹出后续任务接取弹窗');
    await h.confirmPopup({ kind: 'start', questId: 'cardinal-summons' });
    assert.equal(h.session.status('cardinal-summons'), 'ready', '纯对话任务接取后即待交付');
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});