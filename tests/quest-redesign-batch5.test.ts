import assert from 'node:assert/strict';
import test from 'node:test';
import { moneyGain } from '../src/domain/economy.ts';
import { createQuestE2EHarness, loadOfficialQuestContent } from './support/quest-e2e-harness.ts';

const content = loadOfficialQuestContent();

type Harness = ReturnType<typeof createQuestE2EHarness>;
type VisibleEntity = ReturnType<typeof findVisibleNpc>;

function findVisibleNpc(h: Harness, mapId: string, actor: string, characterId?: string) {
  const entity = h.visibleEntities(mapId).find(entry =>
    characterId && entry.characterId ? entry.characterId === characterId : entry.actor === actor);
  assert.ok(entity, `地图 ${mapId} 缺少可见 NPC ${actor}${characterId ? ` (${characterId})` : ''}`);
  return entity;
}

async function verifyNoDoubleCompleteAndSaveRoundtrip(
  h: Harness,
  questId: string,
  readyMap: string,
  delivery: VisibleEntity,
  expectedItems: readonly [string, number][],
) {
  const moneyAfter = h.session.money;
  assert.equal(h.log.popups.filter(p => p.kind === 'complete' && p.questId === questId).length, 1);
  assert.equal(h.session.complete(questId), false, `${questId} 不得重复结算`);
  assert.notEqual(h.session.npcQuestSlot(delivery.actor, delivery.characterId, delivery.id, readyMap)?.id, questId);

  await h.director.interact(delivery, content.world.actors[delivery.actor]!);
  await h.settle();
  assert.equal(h.session.money, moneyAfter, `${questId} 重复对话不得再次发钱`);
  assert.equal(h.log.popups.filter(p => p.kind === 'complete' && p.questId === questId).length, 1);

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

function questOf(questId: string) {
  const quest = content.campaign.quests.find(entry => entry.id === questId);
  assert.ok(quest, `任务不存在：${questId}`);
  return quest;
}

function fixedPlace(questId: string, stage: 'available' | 'ready') {
  const quest = questOf(questId);
  const place = quest.places?.[stage];
  assert.ok(place && place.type === 'fixed', `任务 ${questId} 应有固定 ${stage} 地点`);
  return place;
}

function openAt(h: Harness, mapId: string, x: number, y: number) {
  h.director.holdTriggers();
  h.placeAtDestination({ map: mapId, x, y, facing: 'south' });
  h.director.releaseTriggers();
}

async function acceptThroughOffer(h: Harness, questId: string) {
  const quest = questOf(questId);
  const place = fixedPlace(questId, 'available');
  h.director.holdTriggers();
  h.session.questBook.forceAvailable(questId, true);
  h.placeAtDestination({ map: place.map, x: place.x, y: place.y, facing: 'south' });
  h.director.releaseTriggers();

  const giver = findVisibleNpc(h, place.map, quest.giver!, quest.giverCharacterId);
  await h.director.interact(giver, content.world.actors[giver.actor]!);
  await h.settle();
  h.session.questBook.forceAvailable(questId, false);
  return giver;
}

function defeatMany(h: Harness, enemyId: string, mapId: string, count: number, prefix: string) {
  for (let index = 0; index < count; index++) {
    h.session.enemyDefeated({
      id: `${prefix}-${index}`,
      enemyId,
      map: mapId,
      x: 168,
      y: 552,
      respawn: false,
    });
  }
}

test('Batch 5 / 暗精灵之剑四连：托付、寻剑、修复、归还与奖励收据', async () => {
  const h = createQuestE2EHarness(content);
  try {
    const drowMap = fixedPlace('quest-301', 'available').map;
    const forestMap = fixedPlace('quest-301', 'ready').map;

    h.director.holdTriggers();
    h.session.questBook.forceAvailable('quest-301', true);
    const drowPlace = fixedPlace('quest-301', 'available');
    h.placeAtDestination({ map: drowPlace.map, x: drowPlace.x, y: drowPlace.y, facing: 'south' });
    h.director.releaseTriggers();

    const drow = findVisibleNpc(h, drowMap, 'drow-warrior-3c7a1bd4', 'npc-443');
    await h.director.interact(drow, content.world.actors[drow.actor]!);
    await h.settle();
    h.session.questBook.forceAvailable('quest-301', false);

    assert.equal(h.session.status('quest-301'), 'ready');
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('我的剑被永恒之森的精灵夺走了')));
    assert.equal(h.log.popups.filter(p => p.kind === 'start' && p.questId === 'quest-301').length, 1);

    // 精灵队长由 event-282 控制可见；先补完成该事件，再进入永恒之森6。
    h.session.adoptRuntime({
      ...h.session.runtimeState,
      completedEvents: [...h.session.runtimeState.completedEvents, 'event-282'],
    });
    openAt(h, forestMap, 344, 264);
    const fey = findVisibleNpc(h, forestMap, 'fey-leader-434', 'npc-434');
    await h.director.interact(fey, content.world.actors[fey.actor]!);
    await h.settle();

    assert.equal(h.session.status('quest-301'), 'completed');
    assert.equal(h.session.status('quest-302'), 'active');
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('暗精灵之剑')));
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('刃口若废了')));
    assert.equal(h.log.popups.filter(p => p.kind === 'start' && p.questId === 'quest-302').length, 1);

    // 找回锈剑。
    h.session.applyStoryCommands([{ type: 'item-give', item: 'rusty-sword', quantity: 1 }]);
    h.session.refresh();
    assert.equal(h.session.status('quest-302'), 'ready');
    await h.director.interact(fey, content.world.actors[fey.actor]!);
    await h.settle();

    assert.equal(h.session.status('quest-302'), 'completed');
    assert.equal(h.session.status('quest-303'), 'active');
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('这把剑是')));
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('各三份')));

    // 修复材料。
    h.session.applyStoryCommands([
      { type: 'item-give', item: 'gray-rat-fangs', quantity: 3 },
      { type: 'item-give', item: 'bush-turtle-tears', quantity: 3 },
    ]);
    h.session.refresh();
    assert.equal(h.session.status('quest-303'), 'ready');
    await h.director.interact(fey, content.world.actors[fey.actor]!);
    await h.settle();

    assert.equal(h.session.status('quest-303'), 'completed');
    assert.equal(h.session.status('quest-304'), 'ready');
    assert.equal(h.session.itemCount('drow-warrior-s-sword'), 1);
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('我现在给你修')));
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('把剑还给他')));

    // 归还修好的剑。
    openAt(h, drowMap, drowPlace.x, drowPlace.y);
    const drowAgain = findVisibleNpc(h, drowMap, 'drow-warrior-3c7a1bd4', 'npc-443');
    await h.director.interact(drowAgain, content.world.actors[drowAgain.actor]!);
    await h.settle();

    assert.equal(h.session.status('quest-304'), 'completed');
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('见我的祖宗')));
    assert.deepEqual(h.session.rewardReceiptFor('quest-304'), {
      experience: 13560,
      money: moneyGain(550),
      items: [{ item: 'abandoned-sharpsword', quantity: 1 }],
    });
    assert.equal(h.session.itemCount('drow-warrior-s-sword'), 0);
    assert.equal(h.session.itemCount('abandoned-sharpsword'), 1);
    assert.equal(h.log.popups.filter(p => p.kind === 'complete' && p.questId === 'quest-304').length, 1);

    await verifyNoDoubleCompleteAndSaveRoundtrip(h, 'quest-304', drowMap, drowAgain, [
      ['abandoned-sharpsword', 1],
      ['drow-warrior-s-sword', 0],
    ]);
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});

for (const variant of [
  { choice: 'tease', flag: 'quest-471-teased-helen', line: '算你识相' },
  { choice: 'deny', flag: 'quest-471-defended-charles', line: '少胡说' },
] as const) {
  test(`Batch 5 / quest-471 女妖的笑声：${variant.choice} 分支播放作者完成台词`, async () => {
    const h = createQuestE2EHarness(content);
    try {
      const place = fixedPlace('quest-471', 'available');
      const helen = await acceptThroughOffer(h, 'quest-471');

      assert.equal(h.session.status('quest-471'), 'active');
      assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('为了村子的和平')));
      assert.equal(h.log.popups.filter(p => p.kind === 'start' && p.questId === 'quest-471').length, 1);

      defeatMany(h, 'enemy-seductive-succubus-1', 'sealed-dungeon-2-1-d239bb43', 10, 'q471-succubus');
      await h.settle();
      assert.equal(h.session.status('quest-471'), 'ready');

      h.queueChoices(variant.choice);
      openAt(h, place.map, place.x, place.y);
      await h.director.interact(helen, content.world.actors[helen.actor]!);
      await h.settle();

      assert.equal(h.session.status('quest-471'), 'completed');
      assert.equal(h.session.storyWorld.choice('quest-471-complete'), variant.choice);
      assert.equal(h.session.storyWorld.hasFlag(variant.flag), true);
      assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('这群臭男人')));
      assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes(variant.line)));
      assert.deepEqual(h.session.rewardReceiptFor('quest-471'), {
        experience: 15600,
        money: moneyGain(635),
        items: [],
      });

      await verifyNoDoubleCompleteAndSaveRoundtrip(h, 'quest-471', place.map, helen, []);
      assert.deepEqual(h.log.errors, []);
    } finally {
      h.dispose();
    }
  });
}

test('Batch 5 / quest-278 无法入眠的夜晚：回去交付播放作者完成台词', async () => {
  const h = createQuestE2EHarness(content);
  try {
    const place = fixedPlace('quest-278', 'available');
    const melibael = await acceptThroughOffer(h, 'quest-278');

    assert.equal(h.session.status('quest-278'), 'active');
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('七天没让我睡个好觉')));
    assert.equal(h.log.popups.filter(p => p.kind === 'start' && p.questId === 'quest-278').length, 1);

    defeatMany(h, 'enemy-gray-eyed-mosquito-1', 'white-valley-1-d6c55108', 7, 'q278-mosquito');
    await h.settle();
    assert.equal(h.session.status('quest-278'), 'ready');

    openAt(h, place.map, place.x, place.y);
    await h.director.interact(melibael, content.world.actors[melibael.actor]!);
    await h.settle();

    assert.equal(h.session.status('quest-278'), 'completed');
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('文明')));
    assert.deepEqual(h.session.rewardReceiptFor('quest-278'), {
      experience: 14070,
      money: moneyGain(580),
      items: [],
    });

    await verifyNoDoubleCompleteAndSaveRoundtrip(h, 'quest-278', place.map, melibael, []);
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});

test('Batch 5 / quest-66 回春之梦：交付蝎尾播放作者完成台词', async () => {
  const h = createQuestE2EHarness(content);
  try {
    const place = fixedPlace('quest-66', 'available');
    const sasha = await acceptThroughOffer(h, 'quest-66');

    assert.equal(h.session.status('quest-66'), 'active');
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('美容秘方')));
    assert.equal(h.log.popups.filter(p => p.kind === 'start' && p.questId === 'quest-66').length, 1);

    h.session.applyStoryCommands([{ type: 'item-give', item: 'gray-scorpion-s-tail', quantity: 4 }]);
    h.session.refresh();
    assert.equal(h.session.status('quest-66'), 'ready');

    openAt(h, place.map, place.x, place.y);
    await h.director.interact(sasha, content.world.actors[sasha.actor]!);
    await h.settle();

    assert.equal(h.session.status('quest-66'), 'completed');
    assert.equal(h.session.itemCount('gray-scorpion-s-tail'), 0);
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('年轻时的美貌')));
    assert.deepEqual(h.session.rewardReceiptFor('quest-66'), {
      experience: 3190,
      money: moneyGain(120),
      items: [],
    });

    await verifyNoDoubleCompleteAndSaveRoundtrip(h, 'quest-66', place.map, sasha, [
      ['gray-scorpion-s-tail', 0],
    ]);
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});

const EXCLUDED_FROM_COMPLETE_TEXT_WIRING = [
  'quest-32', 'quest-33', 'quest-34',
  'quest-51', 'quest-119', 'quest-122', 'quest-127', 'quest-128',
  'quest-175', 'quest-176', 'quest-205', 'quest-238', 'quest-239',
  'quest-258', 'quest-295', 'quest-330',
  'quest-168', 'quest-130',
  'quest-42', 'quest-123', 'quest-226', 'quest-477',
] as const;

test('Batch 5 / 全量完成演出结构：已接入 completeText 均先对白后结算，例外保持原样', () => {
  const excluded = new Set<string>(EXCLUDED_FROM_COMPLETE_TEXT_WIRING);
  let wired = 0;

  for (const quest of content.campaign.quests) {
    const script = quest.completeScript ? content.campaign.scripts[quest.completeScript] : undefined;
    if (!script) continue;

    const hasExactCompleteText = script.nodes.some(node =>
      (node.presentation ?? []).some(action =>
        action.type === 'dialogue' && action.text === quest.completeText));
    if (excluded.has(quest.id)) {
      assert.equal(hasExactCompleteText, false, `${quest.id} 是旁白/教程或事件结算，不应接入 NPC 对白`);
      continue;
    }
    if (!hasExactCompleteText) continue;

    const completeNode = script.nodes.find(node =>
      (node.commands ?? []).some(command =>
        command.type === 'quest' && command.command?.type === 'complete' && command.command.quest === quest.id));
    assert.ok(completeNode, `${quest.id} 的完成脚本缺少 quest complete 命令`);

    if (quest.journal !== false) {
      const popup = script.nodes.some(node =>
        (node.presentation ?? []).some(action =>
          action.type === 'quest-popup' && action.kind === 'complete' && action.quest === quest.id));
      assert.ok(popup, `${quest.id} 的完成脚本缺少完成弹窗`);
    }
    wired++;
  }

  assert.ok(wired >= 147, `至少应接入 147 条作者完成台词，实际 ${wired}`);
});
