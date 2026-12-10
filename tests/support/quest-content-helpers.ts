import assert from 'node:assert/strict';
import type { createStoryTestRuntime } from './story-test-runtime.ts';

export type QuestHarness = ReturnType<typeof createStoryTestRuntime>;
export type VisibleEntity = ReturnType<QuestHarness['visibleEntities']>[number];

export function findVisibleEntity(h: QuestHarness, mapId: string, actor: string, characterId?: string) {
  const entity = h.visibleEntities(mapId).find(entry =>
    characterId && entry.characterId ? entry.characterId === characterId : entry.actor === actor);
  assert.ok(entity, `地图 ${mapId} 缺少可见实体 ${actor}${characterId ? ` (${characterId})` : ''}`);
  return entity;
}

export async function interactWith(h: QuestHarness, entity: VisibleEntity): Promise<void> {
  await h.director.interact(entity, h.content.world.actors[entity.actor]!);
  await h.settle();
}

export async function verifyNoDoubleCompleteAndSaveRoundtrip(
  h: QuestHarness,
  questId: string,
  readyMap: string,
  delivery: VisibleEntity,
  expectedItems: readonly [string, number][],
): Promise<void> {
  const moneyAfter = h.session.money;
  assert.equal(h.log.popups.filter(popup => popup.kind === 'complete' && popup.questId === questId).length, 1);
  assert.equal(h.session.complete(questId), false, `${questId} 不得重复结算`);
  assert.notEqual(h.session.npcQuestSlot(delivery.actor, delivery.characterId, delivery.id, readyMap)?.id, questId);

  await interactWith(h, delivery);
  assert.equal(h.session.money, moneyAfter, `${questId} 重复对话不得再次发钱`);
  assert.equal(h.log.popups.filter(popup => popup.kind === 'complete' && popup.questId === questId).length, 1);

  const { restored } = h.roundtripSaveLoad();
  try {
    assert.equal(restored.session.status(questId), 'completed');
    assert.equal(restored.session.money, moneyAfter);
    for (const [itemId, quantity] of expectedItems) {
      assert.equal(restored.session.itemCount(itemId), quantity, `${questId} 读档后 ${itemId} 数量必须一致`);
    }
    assert.equal(restored.session.complete(questId), false);
  } finally {
    restored.dispose();
  }
}
