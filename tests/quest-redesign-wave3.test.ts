import assert from 'node:assert/strict';
import test from 'node:test';
import { moneyGain } from '../src/domain/economy.ts';
import type { PerformanceAction } from '../src/domain/story-performance.ts';
import { createQuestE2EHarness, loadOfficialQuestContent } from './support/quest-e2e-harness.ts';

const content = loadOfficialQuestContent();

function acceptQuestAtMap(
  questId: string,
  mapId: string,
  x: number,
  y: number,
) {
  const actions: PerformanceAction[] = [];
  const h = createQuestE2EHarness(content, {
    onStageAction: action => { actions.push(action); },
  });
  h.director.holdTriggers();
  h.session.questBook.forceAvailable(questId, true);
  assert.equal(h.session.accept(questId), true, `应能接取 ${questId}`);
  h.session.questBook.forceAvailable(questId, false);
  h.placeAtDestination({ map: mapId, x, y, facing: 'south' });
  h.director.releaseTriggers();
  return { h, actions };
}

async function deliverReadyQuest(
  h: ReturnType<typeof createQuestE2EHarness>,
  questId: string,
  choiceValue?: string,
) {
  const quest = content.campaign.quests.find(entry => entry.id === questId);
  assert.ok(quest && quest.places?.ready?.type === 'fixed');
  const readyMap = quest.places.ready.map;
  h.director.holdTriggers();
  // quest-360 的费罗斯需 quest-334 就绪后才在浓雾村庄现身
  if (questId === 'quest-360') {
    h.session.questBook.forceAvailable('quest-334', true);
    h.session.accept('quest-334');
    h.session.applyStoryCommands([{ type: 'quest', command: { type: 'script-ready', quest: 'quest-334' } }]);
    h.session.questBook.forceAvailable('quest-334', false);
  }
  const delivery = h.visibleEntities(readyMap).find(entry =>
    quest.deliveryCharacterId && entry.characterId
      ? entry.characterId === quest.deliveryCharacterId
      : entry.actor === quest.delivery,
  );
  assert.ok(delivery, `交付图 ${readyMap} 缺少 ${questId} 的可见交付 NPC`);
  h.placeAtDestination({ map: readyMap, x: delivery.x, y: delivery.y, facing: 'south' });
  h.director.releaseTriggers();

  if (choiceValue) h.queueChoices(choiceValue);
  await h.director.interact(delivery, content.world.actors[delivery.actor]!);
  await h.settle();
  return { readyMap, delivery };
}

async function verifyNoDoubleCompleteAndSaveRoundtrip(
  h: ReturnType<typeof createQuestE2EHarness>,
  questId: string,
  readyMap: string,
  delivery: ReturnType<typeof createQuestE2EHarness>['visibleEntities'] extends (m: string) => (infer E)[] ? E : never,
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
    for (const [itemId, qty] of expectedItems) {
      assert.equal(restored.session.itemCount(itemId), qty, `${questId} 读档后 ${itemId} 数量必须一致`);
    }
    assert.equal(restored.session.complete(questId), false);
  } finally {
    restored.dispose();
  }
}

test('Wave 3 / quest-65 母亲的治疗药：烟熏采摘、硬扯蜂群伏击与交付留药钱双分支', async () => {
  const eastMap = 'dwarf-village-east-30be1f8e';

  // 分支 A：未接任务前蜂窝不可见 -> 取消重入 -> 烟熏摘取 -> 交付收全额报酬
  {
    const h0 = createQuestE2EHarness(content);
    try {
      assert.equal(h0.visibleEntities(eastMap).some(e => e.id === 'q65-intact-beehive'), false, '未接任务前完整蜂窝不可见');
    } finally {
      h0.dispose();
    }

    const { h, actions } = acceptQuestAtMap('quest-65', eastMap, 360, 472);
    try {
      const hive = h.visibleEntities(eastMap).find(e => e.id === 'q65-intact-beehive');
      assert.ok(hive, '接取 quest-65 后矮人部落东部应出现完整马蜂窝');

      h.queueChoices('cancel');
      await h.director.interact(hive, content.world.actors[hive.actor]!);
      await h.settle();
      assert.equal(h.session.status('quest-65'), 'active');
      assert.equal(h.session.itemCount('desert-wasps-hivepiece'), 0);
      assert.equal(h.visibleEntities(eastMap).some(e => e.id === 'q65-intact-beehive'), true, '取消后蜂窝仍在且可重入');

      h.queueChoices('smoke');
      await h.director.interact(hive, content.world.actors[hive.actor]!);
      await h.settle();
      assert.equal(h.session.itemCount('desert-wasps-hivepiece'), 1);
      assert.equal(h.session.status('quest-65'), 'ready');
      assert.equal(h.visibleEntities(eastMap).some(e => e.id === 'q65-intact-beehive'), false);
      assert.ok(actions.some(a => a.type === 'sound' && a.sound === 'Object_Grass'));
      assert.ok(actions.some(a => a.type === 'location-effect' && a.effect === 'story-flame-column'));

      const moneyBefore = h.session.money;
      const potionBefore = h.session.itemCount('healing-potion-s');
      const { readyMap, delivery } = await deliverReadyQuest(h, 'quest-65', 'full');
      assert.equal(h.session.status('quest-65'), 'completed');
      assert.equal(h.session.itemCount('desert-wasps-hivepiece'), 0);
      assert.equal(h.session.money - moneyBefore, moneyGain(120));
      assert.equal(h.session.itemCount('healing-potion-s'), potionBefore);
      assert.deepEqual(h.log.errors, []);

      await verifyNoDoubleCompleteAndSaveRoundtrip(h, 'quest-65', readyMap, delivery, [
        ['healing-potion-s', potionBefore],
        ['desert-wasps-hivepiece', 0],
      ]);
    } finally {
      h.dispose();
    }
  }

  // 分支 B：硬扯触发马蜂护巢 waitEncounter（先败退重来再打赢）-> 交付留一半药钱换恢复药水
  {
    const { h, actions } = acceptQuestAtMap('quest-65', eastMap, 360, 472);
    try {
      const hive = h.visibleEntities(eastMap).find(e => e.id === 'q65-intact-beehive')!;
      h.queueChoices('grab');
      await h.director.interact(hive, content.world.actors[hive.actor]!);
      await h.settle();

      assert.equal(h.session.storyWorld.activeEncounters.length, 1, '硬扯必须触发护巢蜂群遭遇战');
      const encLost = h.session.storyWorld.activeEncounters[0]!;
      assert.deepEqual(encLost.spawns.map(s => s.enemyId), ['enemy-bees-1', 'enemy-bees-1']);
      await h.director.encounterResult(encLost.id, 'lost', `result:${encLost.id}:lost`);
      await h.settle();
      assert.equal(h.session.status('quest-65'), 'active', '战败后任务保持 active');
      assert.equal(h.visibleEntities(eastMap).some(e => e.id === 'q65-intact-beehive'), true, '战败后蜂窝仍可重新挑战');

      h.queueChoices('grab');
      await h.director.interact(hive, content.world.actors[hive.actor]!);
      await h.settle();
      assert.equal(h.session.storyWorld.activeEncounters.length, 1);
      await h.settleActiveEncounters();

      assert.equal(h.session.itemCount('desert-wasps-hivepiece'), 1, '打赢护巢蜂群后必得蜂窝碎块');
      assert.equal(h.session.storyWorld.hasFlag('q65-wasp-cleared'), true);
      assert.equal(h.session.status('quest-65'), 'ready');
      assert.ok(actions.some(a => a.type === 'sound' && a.sound === 'Monster_Bee_Attack'));

      const moneyBefore = h.session.money;
      const potionBefore = h.session.itemCount('healing-potion-s');
      const { readyMap, delivery } = await deliverReadyQuest(h, 'quest-65', 'donate');
      assert.equal(h.session.status('quest-65'), 'completed');
      assert.equal(h.session.money - moneyBefore, moneyGain(120) - 600, '留一半药钱应净收 600 铜币');
      assert.equal(h.session.itemCount('healing-potion-s'), potionBefore + 2, '留一半药钱应额外获赠 2 瓶恢复药水（小）');
      assert.deepEqual(h.log.errors, []);

      await verifyNoDoubleCompleteAndSaveRoundtrip(h, 'quest-65', readyMap, delivery, [
        ['healing-potion-s', potionBefore + 2],
      ]);
    } finally {
      h.dispose();
    }
  }
});

test('Wave 3 / quest-74 祖父的遗物：移除地面白光、直取帽子路径与三处遗迹日志温情路径', async () => {
  const b4Map = 'mine-undergrounds-b4-c02a1615';
  assert.equal(
    (content.maps.get(b4Map)!.questItemSpawns ?? []).some(s => s.quest === 'quest-74'),
    false,
    '矿山地下 4 层不得残留 quest-74 被动地面白光',
  );

  // 路径 A：不查前两处线索直接调查行囊（连续 E2E 零前置阻塞路径）-> 标准温情交付
  {
    const h0 = createQuestE2EHarness(content);
    try {
      for (const id of ['q74-relic-pickaxe', 'q74-relic-log', 'q74-relic-hat']) {
        assert.equal(h0.visibleEntities(b4Map).some(e => e.id === id), false, `未接任务前 ${id} 不可见`);
      }
    } finally {
      h0.dispose();
    }

    const { h } = acceptQuestAtMap('quest-74', b4Map, 328, 392);
    try {
      const hatBag = h.visibleEntities(b4Map).find(e => e.id === 'q74-relic-hat');
      assert.ok(hatBag, '接取 quest-74 后行囊应立即可见');
      await h.director.interact(hatBag, content.world.actors[hatBag.actor]!);
      await h.settle();

      assert.equal(h.session.itemCount('haiden-the-first-s-hat'), 1, '无需前置线索标记即可取得霍尔顿1世的帽子');
      assert.equal(h.session.status('quest-74'), 'ready');

      const moneyBefore = h.session.money;
      const potionBefore = h.session.itemCount('healing-potion-s');
      const { readyMap, delivery } = await deliverReadyQuest(h, 'quest-74');
      assert.equal(h.session.status('quest-74'), 'completed');
      assert.equal(h.session.itemCount('haiden-the-first-s-hat'), 0);
      assert.equal(h.session.money - moneyBefore, moneyGain(130));
      assert.equal(h.session.itemCount('healing-potion-s'), potionBefore, '未查日志线索不给额外药水');
      assert.deepEqual(h.log.errors, []);

      await verifyNoDoubleCompleteAndSaveRoundtrip(h, 'quest-74', readyMap, delivery, [
        ['haiden-the-first-s-hat', 0],
        ['healing-potion-s', potionBefore],
      ]);
    } finally {
      h.dispose();
    }
  }

  // 路径 B：完整调查断柄矿镐 + 矿工日志 + 行囊帽子 -> 交付触发祖父遗言对白与额外药水
  {
    const { h } = acceptQuestAtMap('quest-74', b4Map, 184, 120);
    try {
      const pickaxe = h.visibleEntities(b4Map).find(e => e.id === 'q74-relic-pickaxe')!;
      await h.director.interact(pickaxe, content.world.actors[pickaxe.actor]!);
      await h.settle();
      assert.equal(h.session.storyWorld.hasFlag('q74-clue-pickaxe'), true);
      assert.equal(h.visibleEntities(b4Map).some(e => e.id === 'q74-relic-pickaxe'), false);

      const logBox = h.visibleEntities(b4Map).find(e => e.id === 'q74-relic-log')!;
      await h.director.interact(logBox, content.world.actors[logBox.actor]!);
      await h.settle();
      assert.equal(h.session.storyWorld.hasFlag('q74-clue-log'), true);
      assert.equal(h.visibleEntities(b4Map).some(e => e.id === 'q74-relic-log'), false);

      const hatBag = h.visibleEntities(b4Map).find(e => e.id === 'q74-relic-hat')!;
      await h.director.interact(hatBag, content.world.actors[hatBag.actor]!);
      await h.settle();
      assert.equal(h.session.itemCount('haiden-the-first-s-hat'), 1);
      assert.ok(h.log.dialogues.some(d => d.text.includes('掩护同伴撤离')), '发现日志后挖出帽子应呼应祖父事迹');

      const moneyBefore = h.session.money;
      const potionBefore = h.session.itemCount('healing-potion-s');
      const { readyMap, delivery } = await deliverReadyQuest(h, 'quest-74');
      assert.equal(h.session.status('quest-74'), 'completed');
      assert.equal(h.session.money - moneyBefore, moneyGain(130));
      assert.equal(h.session.itemCount('healing-potion-s'), potionBefore + 2, '带回日志遗言应额外获赠 2 瓶恢复药水（小）');
      assert.ok(h.log.dialogues.some(d => d.text.includes('别忘了一直笑下去')), '霍尔顿三世应听到祖父日志遗言');
      assert.deepEqual(h.log.errors, []);

      await verifyNoDoubleCompleteAndSaveRoundtrip(h, 'quest-74', readyMap, delivery, [
        ['healing-potion-s', potionBefore + 2],
      ]);
    } finally {
      h.dispose();
    }
  }
});

test('Wave 3 / quest-87 悬赏犯：无重影对峙单挑、败退重战、套话情报与治安队招揽双分支', async () => {
  const basement = 'redhoods-hideout-basement-6ad1e625';
  assert.equal(
    (content.maps.get(basement)!.enemySpawns ?? []).some(s => s.enemyId === 'enemy-acts-leader-schmitt-1'),
    false,
    '山寨地下不应残留静态修米特刷怪点',
  );
  assert.equal(content.drops.questItems['enemy-acts-leader-schmitt-1'], undefined, '修米特双刃大砍刀改由对峙胜利事件发放');

  // 路径 A：取消重入 -> 直接开打（校验开战中 NPC 隐藏零重影）-> 战败复现 NPC -> 再战胜 -> 婉拒招揽
  {
    const h0 = createQuestE2EHarness(content);
    try {
      assert.equal(h0.visibleEntities(basement).some(e => e.id === 'q87-schmitt-standoff'), false);
    } finally {
      h0.dispose();
    }

    const { h } = acceptQuestAtMap('quest-87', basement, 296, 200);
    try {
      const schmitt = h.visibleEntities(basement).find(e => e.id === 'q87-schmitt-standoff');
      assert.ok(schmitt, '接取 quest-87 后修米特对峙角色应现身');

      h.queueChoices('cancel');
      await h.director.interact(schmitt, content.world.actors[schmitt.actor]!);
      await h.settle();
      assert.equal(h.session.status('quest-87'), 'active');
      assert.equal(h.visibleEntities(basement).some(e => e.id === 'q87-schmitt-standoff'), true);

      h.queueChoices('duel');
      await h.director.interact(schmitt, content.world.actors[schmitt.actor]!);
      await h.settle();
      assert.equal(h.session.storyWorld.activeEncounters.length, 1);
      assert.equal(
        h.visibleEntities(basement).some(e => e.id === 'q87-schmitt-standoff'),
        false,
        '单挑进行中对峙 NPC 必须隐藏，杜绝同屏双修米特',
      );

      const encLost = h.session.storyWorld.activeEncounters[0]!;
      await h.director.encounterResult(encLost.id, 'lost', `result:${encLost.id}:lost`);
      await h.settle();
      assert.equal(h.visibleEntities(basement).some(e => e.id === 'q87-schmitt-standoff'), true, '战败后修米特恢复现身允许重战');

      const schmittRetry = h.visibleEntities(basement).find(e => e.id === 'q87-schmitt-standoff')!;
      h.queueChoices('duel');
      await h.director.interact(schmittRetry, content.world.actors[schmittRetry.actor]!);
      await h.settle();
      await h.settleActiveEncounters();

      assert.equal(h.session.itemCount('schmitt-s-claymore'), 1, '击败修米特恰好获得 1 把双刃大砍刀');
      assert.equal(h.session.storyWorld.hasFlag('q87-schmitt-defeated'), true);
      assert.equal(h.visibleEntities(basement).some(e => e.id === 'q87-schmitt-standoff'), false);
      assert.equal(h.session.status('quest-87'), 'ready');

      const moneyBefore = h.session.money;
      const { readyMap, delivery } = await deliverReadyQuest(h, 'quest-87', 'decline');
      assert.equal(h.session.status('quest-87'), 'completed');
      assert.equal(h.session.itemCount('schmitt-s-claymore'), 0);
      assert.equal(h.session.money - moneyBefore, moneyGain(270));
      assert.deepEqual(h.log.errors, []);

      await verifyNoDoubleCompleteAndSaveRoundtrip(h, 'quest-87', readyMap, delivery, [
        ['schmitt-s-claymore', 0],
      ]);
    } finally {
      h.dispose();
    }
  }

  // 路径 B：先套话立 q87-got-intel 再开打胜出 -> 交付调侃军饷多拿 150 铜币
  {
    const { h } = acceptQuestAtMap('quest-87', basement, 296, 200);
    try {
      const schmitt = h.visibleEntities(basement).find(e => e.id === 'q87-schmitt-standoff')!;
      h.queueChoices('interrogate');
      await h.director.interact(schmitt, content.world.actors[schmitt.actor]!);
      await h.settle();
      assert.equal(h.session.storyWorld.hasFlag('q87-got-intel'), true);
      assert.equal(h.session.storyWorld.activeEncounters.length, 1);
      await h.settleActiveEncounters();
      assert.equal(h.session.itemCount('schmitt-s-claymore'), 1);

      const moneyBefore = h.session.money;
      const { readyMap, delivery } = await deliverReadyQuest(h, 'quest-87', 'salary');
      assert.equal(h.session.status('quest-87'), 'completed');
      assert.equal(h.session.money - moneyBefore, moneyGain(270) + 150, '调侃军饷分支应额外获得 150 铜币酒钱');
      assert.deepEqual(h.log.errors, []);

      await verifyNoDoubleCompleteAndSaveRoundtrip(h, 'quest-87', readyMap, delivery, [
        ['schmitt-s-claymore', 0],
      ]);
    } finally {
      h.dispose();
    }
  }
});

test('Wave 3 / quest-360 历史学家：移除地面白光、书案真伪鉴别、错卷魔书怪伏击与费罗斯史料解读', async () => {
  const dungeon = 'sealed-dungeon-3-2-c961dc79';
  assert.equal(
    (content.maps.get(dungeon)!.questItemSpawns ?? []).some(s => s.quest === 'quest-360'),
    false,
    '封印地下城 3-2 不得残留 quest-360 被动地面白光',
  );

  // 路径 A：取消重入 -> 辨认《英雄王封印纪要》无伤拿真书 -> 费罗斯解读史料
  {
    const h0 = createQuestE2EHarness(content);
    try {
      assert.equal(h0.visibleEntities(dungeon).some(e => e.id === 'q360-ancient-desk'), false);
    } finally {
      h0.dispose();
    }

    const { h } = acceptQuestAtMap('quest-360', dungeon, 440, 120);
    try {
      const desk = h.visibleEntities(dungeon).find(e => e.id === 'q360-ancient-desk');
      assert.ok(desk, '接取 quest-360 后古书案应可见');

      h.queueChoices('cancel');
      await h.director.interact(desk, content.world.actors[desk.actor]!);
      await h.settle();
      assert.equal(h.session.itemCount('ancient-document'), 0);
      assert.equal(h.visibleEntities(dungeon).some(e => e.id === 'q360-ancient-desk'), true);

      h.queueChoices('hero-king');
      await h.director.interact(desk, content.world.actors[desk.actor]!);
      await h.settle();
      assert.equal(h.session.storyWorld.activeEncounters.length, 0, '选对真书不应惊动魔书怪');
      assert.equal(h.session.itemCount('ancient-document'), 1);
      assert.equal(h.session.status('quest-360'), 'ready');
      assert.equal(h.visibleEntities(dungeon).some(e => e.id === 'q360-ancient-desk'), false);

      const moneyBefore = h.session.money;
      const { readyMap, delivery } = await deliverReadyQuest(h, 'quest-360');
      assert.equal(h.session.status('quest-360'), 'completed');
      assert.equal(h.session.itemCount('ancient-document'), 0);
      assert.equal(h.session.money - moneyBefore, moneyGain(650));
      assert.ok(h.log.dialogues.some(d => d.text.includes('英雄王') && d.text.includes('黑暗神')));
      assert.deepEqual(h.log.errors, []);

      await verifyNoDoubleCompleteAndSaveRoundtrip(h, 'quest-360', readyMap, delivery, [
        ['ancient-document', 0],
      ]);
    } finally {
      h.dispose();
    }
  }

  // 路径 B：两条错误残卷均触发魔书怪伏击，击退后从灰烬翻出真书并交付
  for (const wrongOption of ['dark-ritual', 'ink-scroll'] as const) {
    const { h, actions } = acceptQuestAtMap('quest-360', dungeon, 440, 120);
    try {
      const desk = h.visibleEntities(dungeon).find(e => e.id === 'q360-ancient-desk')!;
      h.queueChoices(wrongOption);
      await h.director.interact(desk, content.world.actors[desk.actor]!);
      await h.settle();

      assert.equal(h.session.storyWorld.activeEncounters.length, 1, `选错 ${wrongOption} 必须触发魔书怪伏击`);
      assert.deepEqual(
        h.session.storyWorld.activeEncounters[0]!.spawns.map(s => s.enemyId),
        ['enemy-enchanted-journal-1', 'enemy-enchanted-journal-1'],
      );
      assert.ok(actions.some(a => a.type === 'sound' && a.sound === 'Monster_Book_type_Attack'));
      assert.ok(actions.some(a => a.type === 'location-effect' && a.effect === 'story-magic-circle'));

      await h.settleActiveEncounters();
      assert.equal(h.session.itemCount('ancient-document'), 1, '击退魔书怪后应获得古代的文书');
      assert.equal(h.session.storyWorld.hasFlag('q360-trap-cleared'), true);
      assert.equal(h.session.status('quest-360'), 'ready');

      const { readyMap, delivery } = await deliverReadyQuest(h, 'quest-360');
      assert.equal(h.session.status('quest-360'), 'completed');
      assert.deepEqual(h.log.errors, []);

      await verifyNoDoubleCompleteAndSaveRoundtrip(h, 'quest-360', readyMap, delivery, [
        ['ancient-document', 0],
      ]);
    } finally {
      h.dispose();
    }
  }
});

test('Wave 3 跨章 reset-side-quests 恢复：4 个任务丢弃交付物后重接均可无软锁重取并完成', async () => {
  const cases = [
    {
      questId: 'quest-65',
      mapId: 'dwarf-village-east-30be1f8e',
      x: 360,
      y: 472,
      entityId: 'q65-intact-beehive',
      itemId: 'desert-wasps-hivepiece',
      interactChoice: 'grab',
      deliverChoice: 'full',
      usesEncounterFirstTime: true,
    },
    {
      questId: 'quest-74',
      mapId: 'mine-undergrounds-b4-c02a1615',
      x: 328,
      y: 392,
      entityId: 'q74-relic-hat',
      itemId: 'haiden-the-first-s-hat',
      interactChoice: undefined,
      deliverChoice: undefined,
      usesEncounterFirstTime: false,
    },
    {
      questId: 'quest-87',
      mapId: 'redhoods-hideout-basement-6ad1e625',
      x: 296,
      y: 200,
      entityId: 'q87-schmitt-standoff',
      itemId: 'schmitt-s-claymore',
      interactChoice: 'duel',
      deliverChoice: 'decline',
      usesEncounterFirstTime: true,
    },
    {
      questId: 'quest-360',
      mapId: 'sealed-dungeon-3-2-c961dc79',
      x: 440,
      y: 120,
      entityId: 'q360-ancient-desk',
      itemId: 'ancient-document',
      interactChoice: 'dark-ritual',
      deliverChoice: undefined,
      usesEncounterFirstTime: true,
    },
  ] as const;

  for (const entry of cases) {
    const { h } = acceptQuestAtMap(entry.questId, entry.mapId, entry.x, entry.y);
    try {
      const firstObj = h.visibleEntities(entry.mapId).find(e => e.id === entry.entityId);
      assert.ok(firstObj, `${entry.questId} 首次接取后 ${entry.entityId} 应可见`);
      if (entry.interactChoice) h.queueChoices(entry.interactChoice);
      await h.director.interact(firstObj, content.world.actors[firstObj.actor]!);
      await h.settle();
      if (entry.usesEncounterFirstTime) {
        assert.equal(h.session.storyWorld.activeEncounters.length, 1, `${entry.questId} 首次应触发遭遇战`);
        await h.settleActiveEncounters();
      }
      assert.equal(h.session.itemCount(entry.itemId), 1);
      assert.equal(h.session.status(entry.questId), 'ready');
      assert.equal(h.visibleEntities(entry.mapId).some(e => e.id === entry.entityId), false);

      // 模拟跨章 reset-side-quests：回收任务交付物并重置支线
      h.director.holdTriggers();
      h.session.applyStoryCommands([{ type: 'quest', command: { type: 'reset-side-quests' } }]);
      assert.equal(h.session.itemCount(entry.itemId), 0, `${entry.questId} 重置后应回收交付物`);
      assert.notEqual(h.session.status(entry.questId), 'ready');

      // 重新接取任务，验证交互物件恢复现身且不再卡在同 ID 遭遇去重上
      h.session.questBook.forceAvailable(entry.questId, true);
      assert.equal(h.session.accept(entry.questId), true, `${entry.questId} 跨章重置后应能重接`);
      h.session.questBook.forceAvailable(entry.questId, false);
      h.placeAtDestination({ map: entry.mapId, x: entry.x, y: entry.y, facing: 'south' });
      h.director.releaseTriggers();

      const secondObj = h.visibleEntities(entry.mapId).find(e => e.id === entry.entityId);
      assert.ok(secondObj, `${entry.questId} 重接后 ${entry.entityId} 必须重新现身，不得永久软锁`);
      if (entry.interactChoice) h.queueChoices(entry.interactChoice);
      await h.director.interact(secondObj, content.world.actors[secondObj.actor]!);
      await h.settle();

      assert.equal(h.session.storyWorld.activeEncounters.length, 0, `${entry.questId} 已清场后重取应跳过同 ID 遭遇`);
      assert.equal(h.session.itemCount(entry.itemId), 1, `${entry.questId} 重接后必须重新拿到 ${entry.itemId}`);
      assert.equal(h.session.status(entry.questId), 'ready');

      await deliverReadyQuest(h, entry.questId, entry.deliverChoice);
      assert.equal(h.session.status(entry.questId), 'completed', `${entry.questId} 重接重取后必须能正常交付完成`);
      assert.deepEqual(h.log.errors, []);
    } finally {
      h.dispose();
    }
  }
});
