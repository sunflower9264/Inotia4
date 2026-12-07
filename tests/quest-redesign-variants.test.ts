import assert from 'node:assert/strict';
import test from 'node:test';
import { moneyGain } from '../src/domain/economy.ts';
import type { PerformanceAction } from '../src/domain/story-performance.ts';
import { createQuestE2EHarness, loadOfficialQuestContent } from './support/quest-e2e-harness.ts';

const content = loadOfficialQuestContent();

function readyQuestAndMap(questId: string) {
  const quest = content.campaign.quests.find(entry => entry.id === questId);
  assert.ok(quest, `任务不存在：${questId}`);
  const readyPlace = quest.places?.ready;
  assert.ok(readyPlace && readyPlace.type === 'fixed', `任务 ${questId} 应有固定交付地点`);
  return { quest, mapId: readyPlace.map };
}

function prepareReadyDelivery(
  questId: string,
  options: { classId?: string; minHeroLevel?: number } = {},
) {
  const actions: PerformanceAction[] = [];
  const h = createQuestE2EHarness(content, {
    classId: options.classId,
    onStageAction: action => { actions.push(action); },
  });
  const { quest, mapId } = readyQuestAndMap(questId);

  if (options.minHeroLevel && h.session.hero) {
    while (h.session.hero.player.level < options.minHeroLevel) {
      const needed = content.stats.experience[h.session.hero.player.level - 1] ?? 1;
      h.session.hero.addExperience(needed);
    }
  }

  h.director.holdTriggers();
  h.session.questBook.forceAvailable(questId, true);
  assert.equal(h.session.accept(questId), true, `应能接取 ${questId}`);
  h.session.questBook.forceAvailable(questId, false);

  for (const handover of quest.handoverItems ?? []) {
    const missing = handover.quantity - h.session.itemCount(handover.item);
    if (missing > 0) {
      h.session.applyStoryCommands([{ type: 'item-give', item: handover.item, quantity: missing }]);
    }
  }
  h.session.refresh();
  assert.equal(h.session.status(questId), 'ready', `${questId} 应处于待交付状态`);

  const entity = h.visibleEntities(mapId).find(entry =>
    quest.deliveryCharacterId && entry.characterId
      ? entry.characterId === quest.deliveryCharacterId
      : entry.actor === quest.delivery,
  );
  assert.ok(entity, `地图 ${mapId} 缺少任务 ${questId} 的可见交付 NPC`);

  h.placeAtDestination({ map: mapId, x: entity.x, y: entity.y, facing: 'south' });
  h.director.releaseTriggers();

  return { h, quest, mapId, entity, actions };
}

async function assertNoDoubleCompletionAndSaveRoundtrip(params: {
  h: ReturnType<typeof createQuestE2EHarness>;
  questId: string;
  mapId: string;
  entity: ReturnType<typeof prepareReadyDelivery>['entity'];
  choiceKey: string;
  expectedChoice: string;
  expectedFlags?: readonly [string, boolean][];
  expectedBuffs?: readonly { buff: string; strength: number }[];
  trackedItems?: readonly string[];
}): Promise<void> {
  const { h, questId, mapId, entity, choiceKey, expectedChoice } = params;
  const moneyAfterFirst = h.session.money;
  const popupsAfterFirst = h.log.popups.filter(p => p.kind === 'complete' && p.questId === questId).length;
  assert.equal(popupsAfterFirst, 1, `${questId} 首次交付应恰好弹出 1 次完成弹窗`);
  assert.equal(h.session.complete(questId), false, `${questId} 已完成后不得通过 session.complete 重复结算`);

  const trackedBeforeSecond = new Map(
    (params.trackedItems ?? []).map(itemId => [itemId, h.session.itemCount(itemId)]),
  );
  assert.notEqual(
    h.session.npcQuestSlot(entity.actor, entity.characterId, entity.id, mapId)?.id,
    questId,
    `${questId} 完成后交付 NPC 不得再挂该任务槽位`,
  );
  await h.director.interact(entity, content.world.actors[entity.actor]!);
  await h.settle();
  assert.equal(h.session.status(questId), 'completed');
  assert.equal(h.session.money, moneyAfterFirst, `${questId} 重复对话不得再次发钱`);
  assert.equal(
    h.log.popups.filter(p => p.kind === 'complete' && p.questId === questId).length,
    1,
    `${questId} 重复对话不得再次弹出完成弹窗`,
  );
  for (const [itemId, count] of trackedBeforeSecond) {
    assert.equal(h.session.itemCount(itemId), count, `${questId} 重复对话不得再次发放 ${itemId}`);
  }

  const { restored } = h.roundtripSaveLoad();
  try {
    assert.equal(restored.session.status(questId), 'completed', `${questId} 读档后必须保持已完成`);
    assert.equal(restored.session.storyWorld.choice(choiceKey), expectedChoice, `${questId} 读档后必须保留选择记录`);
    assert.equal(restored.session.money, moneyAfterFirst, `${questId} 读档后金币必须一致`);
    for (const [itemId, count] of trackedBeforeSecond) {
      assert.equal(restored.session.itemCount(itemId), count, `${questId} 读档后物品 ${itemId} 数量必须一致`);
    }
    for (const [flagId, expected] of params.expectedFlags ?? []) {
      assert.equal(restored.session.storyWorld.hasFlag(flagId), expected, `${questId} 读档后标记 ${flagId} 必须一致`);
    }
    if (params.expectedBuffs !== undefined) {
      assert.deepEqual(
        restored.session.storyWorld.pendingPartyBuffs,
        params.expectedBuffs,
        `${questId} 读档后待生效队伍增益必须一致`,
      );
    }
    assert.equal(restored.session.complete(questId), false, `${questId} 读档后仍不得重复结算`);
    assert.notEqual(
      restored.session.npcQuestSlot(entity.actor, entity.characterId, entity.id, mapId)?.id,
      questId,
      `${questId} 读档后交付 NPC 不得再挂该任务槽位`,
    );
    await restored.director.interact(entity, content.world.actors[entity.actor]!);
    await restored.settle();
    assert.equal(restored.session.money, moneyAfterFirst, `${questId} 读档后重复对话不得再次发钱`);
    assert.equal(restored.log.popups.filter(p => p.kind === 'complete' && p.questId === questId).length, 0);
  } finally {
    restored.dispose();
  }
}

test('Wave 1 / quest-71 不会害人的：如实相告与隐瞒来历双分支奖励、标记与存读档', async () => {
  // Option 0 (truth): 默认分支，如实说出狼人埃里克托还项链 -> 额外低级防具强化卷轴 + 标记
  {
    const { h, quest, mapId, entity } = prepareReadyDelivery('quest-71');
    try {
      assert.equal(h.session.itemCount('schreiber-s-necklace'), 1, '接取任务即持有舒尔伯德的项链');
      const moneyBefore = h.session.money;
      const scrollBefore = h.session.itemCount('novice-armor-scroll');

      h.queueChoices('truth');
      await h.interactWithEntity(entity, mapId);

      assert.equal(h.session.status('quest-71'), 'completed');
      assert.equal(h.session.itemCount('schreiber-s-necklace'), 0, '交付后扣除项链');
      assert.equal(h.session.storyWorld.choice('quest-71-complete'), 'truth');
      assert.equal(h.session.storyWorld.hasFlag('quest-71-told-truth'), true);
      assert.equal(h.session.itemCount('novice-armor-scroll'), scrollBefore + 1, '如实相告额外获得 1 张低级防具强化卷轴');
      assert.equal(h.session.money - moneyBefore, moneyGain(quest.rewards!.money));
      assert.deepEqual(h.log.errors, []);

      await assertNoDoubleCompletionAndSaveRoundtrip({
        h,
        questId: 'quest-71',
        mapId,
        entity,
        choiceKey: 'quest-71-complete',
        expectedChoice: 'truth',
        expectedFlags: [['quest-71-told-truth', true]],
        trackedItems: ['novice-armor-scroll', 'schreiber-s-necklace'],
      });
    } finally {
      h.dispose();
    }
  }

  // Option 1 (conceal): 谎称顺路捡到 -> 仅标准奖励，不立真相标记，不给额外卷轴
  {
    const { h, quest, mapId, entity } = prepareReadyDelivery('quest-71');
    try {
      const moneyBefore = h.session.money;
      const scrollBefore = h.session.itemCount('novice-armor-scroll');

      h.queueChoices('conceal');
      await h.interactWithEntity(entity, mapId);

      assert.equal(h.session.status('quest-71'), 'completed');
      assert.equal(h.session.itemCount('schreiber-s-necklace'), 0);
      assert.equal(h.session.storyWorld.choice('quest-71-complete'), 'conceal');
      assert.equal(h.session.storyWorld.hasFlag('quest-71-told-truth'), false);
      assert.equal(h.session.itemCount('novice-armor-scroll'), scrollBefore, '隐瞒来历不应获得额外强化卷轴');
      assert.equal(h.session.money - moneyBefore, moneyGain(quest.rewards!.money));
      assert.deepEqual(h.log.errors, []);

      await assertNoDoubleCompletionAndSaveRoundtrip({
        h,
        questId: 'quest-71',
        mapId,
        entity,
        choiceKey: 'quest-71-complete',
        expectedChoice: 'conceal',
        expectedFlags: [['quest-71-told-truth', false]],
        trackedItems: ['novice-armor-scroll'],
      });
    } finally {
      h.dispose();
    }
  }
});

test('Wave 1 / quest-131 可耻的过去：替他保密与大嗓门社死双分支奖励与存读档', async () => {
  // Option 0 (discreet): 压低声音保面子 -> 额外 2 瓶恢复药水（中）
  {
    const { h, quest, mapId, entity } = prepareReadyDelivery('quest-131');
    try {
      const moneyBefore = h.session.money;
      const potionBefore = h.session.itemCount('healing-potion-m');

      h.queueChoices('discreet');
      await h.interactWithEntity(entity, mapId);

      assert.equal(h.session.status('quest-131'), 'completed');
      assert.equal(h.session.itemCount('bauer-s-sword'), 0, '交付后扣除巴乌戈之剑');
      assert.equal(h.session.storyWorld.choice('quest-131-complete'), 'discreet');
      assert.equal(h.session.itemCount('healing-potion-m'), potionBefore + 2, '保密分支额外获得 2 瓶恢复药水（中）');
      assert.equal(h.session.money - moneyBefore, moneyGain(quest.rewards!.money));
      assert.deepEqual(h.log.errors, []);

      await assertNoDoubleCompletionAndSaveRoundtrip({
        h,
        questId: 'quest-131',
        mapId,
        entity,
        choiceKey: 'quest-131-complete',
        expectedChoice: 'discreet',
        trackedItems: ['healing-potion-m', 'bauer-s-sword'],
      });
    } finally {
      h.dispose();
    }
  }

  // Option 1 (loud): 大嗓门社死 -> 额外 150 铜币封口费，不给额外药水
  {
    const { h, quest, mapId, entity } = prepareReadyDelivery('quest-131');
    try {
      const moneyBefore = h.session.money;
      const potionBefore = h.session.itemCount('healing-potion-m');

      h.queueChoices('loud');
      await h.interactWithEntity(entity, mapId);

      assert.equal(h.session.status('quest-131'), 'completed');
      assert.equal(h.session.itemCount('bauer-s-sword'), 0);
      assert.equal(h.session.storyWorld.choice('quest-131-complete'), 'loud');
      assert.equal(h.session.itemCount('healing-potion-m'), potionBefore, '大嗓门分支不应获得额外恢复药水');
      assert.equal(h.session.money - moneyBefore, moneyGain(quest.rewards!.money) + 150, '大嗓门分支应多给 150 铜币封口费');
      assert.deepEqual(h.log.errors, []);

      await assertNoDoubleCompletionAndSaveRoundtrip({
        h,
        questId: 'quest-131',
        mapId,
        entity,
        choiceKey: 'quest-131-complete',
        expectedChoice: 'loud',
        trackedItems: ['healing-potion-m'],
      });
    } finally {
      h.dispose();
    }
  }
});

test('Wave 1 / quest-89 美食家的季节：当场试吃回满状态并挂 spring-power-up 与打包领药双分支', async () => {
  // Option 0 (taste): 播放 UI_Health 音效 + 满血满蓝 + 队伍增益 spring-power-up (strength 1)
  {
    const { h, quest, mapId, entity, actions } = prepareReadyDelivery('quest-89', { minHeroLevel: 35 });
    try {
      const hero = h.session.hero!;
      hero.setHealth(1);
      hero.setMana(1);
      const levelBefore = hero.player.level;
      const moneyBefore = h.session.money;
      const potionBefore = h.session.itemCount('healing-potion-m');

      h.queueChoices('taste');
      await h.interactWithEntity(entity, mapId);

      assert.equal(hero.player.level, levelBefore, '测试前提：高等级下任务经验不触发升级回血');
      assert.equal(h.session.status('quest-89'), 'completed');
      assert.equal(h.session.itemCount('swamp-turtle-s-eggs'), 0, '交付后扣除 3 个湿地乌龟蛋');
      assert.equal(h.session.storyWorld.choice('quest-89-complete'), 'taste');
      assert.ok(
        actions.some(action => action.type === 'sound' && action.sound === 'UI_Health'),
        '试吃分支必须触发 UI_Health 音效',
      );
      assert.equal(hero.player.health, hero.player.maxHealth, '试吃分支必须恢复主角满生命');
      assert.equal(hero.player.mana, hero.player.maxMana, '试吃分支必须恢复主角满魔法');
      assert.deepEqual(
        h.session.storyWorld.pendingPartyBuffs,
        [{ buff: 'spring-power-up', strength: 1 }],
        '试吃分支必须登记 spring-power-up 队伍增益',
      );
      assert.equal(h.session.itemCount('healing-potion-m'), potionBefore);
      assert.equal(h.session.money - moneyBefore, moneyGain(quest.rewards!.money));
      assert.deepEqual(h.log.errors, []);

      await assertNoDoubleCompletionAndSaveRoundtrip({
        h,
        questId: 'quest-89',
        mapId,
        entity,
        choiceKey: 'quest-89-complete',
        expectedChoice: 'taste',
        expectedBuffs: [{ buff: 'spring-power-up', strength: 1 }],
        trackedItems: ['healing-potion-m', 'swamp-turtle-s-eggs'],
      });
    } finally {
      h.dispose();
    }
  }

  // Option 1 (pack): 婉拒打包 -> 额外 2 瓶恢复药水（中），不回血回蓝，不挂队伍增益，不播 UI_Health
  {
    const { h, quest, mapId, entity, actions } = prepareReadyDelivery('quest-89', { minHeroLevel: 35 });
    try {
      const hero = h.session.hero!;
      hero.setHealth(1);
      hero.setMana(1);
      const moneyBefore = h.session.money;
      const potionBefore = h.session.itemCount('healing-potion-m');

      h.queueChoices('pack');
      await h.interactWithEntity(entity, mapId);

      assert.equal(h.session.status('quest-89'), 'completed');
      assert.equal(h.session.itemCount('swamp-turtle-s-eggs'), 0);
      assert.equal(h.session.storyWorld.choice('quest-89-complete'), 'pack');
      assert.equal(
        actions.some(action => action.type === 'sound' && action.sound === 'UI_Health'),
        false,
        '打包分支不应触发试吃音效',
      );
      assert.equal(hero.player.health, 1, '打包分支不应恢复生命');
      assert.equal(hero.player.mana, 1, '打包分支不应恢复魔法');
      assert.deepEqual(h.session.storyWorld.pendingPartyBuffs, [], '打包分支不应挂载队伍增益');
      assert.equal(h.session.itemCount('healing-potion-m'), potionBefore + 2, '打包分支应多给 2 瓶恢复药水（中）');
      assert.equal(h.session.money - moneyBefore, moneyGain(quest.rewards!.money));
      assert.deepEqual(h.log.errors, []);

      await assertNoDoubleCompletionAndSaveRoundtrip({
        h,
        questId: 'quest-89',
        mapId,
        entity,
        choiceKey: 'quest-89-complete',
        expectedChoice: 'pack',
        expectedBuffs: [],
        trackedItems: ['healing-potion-m'],
      });
    } finally {
      h.dispose();
    }
  }
});

test('Wave 1 / quest-169 武器研究家 杰夫：拆穿与封口双分支且全 7 职业分支铠甲奖励完好', async () => {
  const expectedArmorByClass: Record<string, string> = {
    'dark-knight': 'jeff-s-plate-armor',
    warrior: 'jeff-s-plate-armor',
    lancer: 'jeff-s-plate-armor',
    assassin: 'jeff-s-leather-armor',
    ranger: 'jeff-s-leather-armor',
    warlock: 'jeff-s-robe',
    priest: 'jeff-s-robe',
  };
  const allArmors = ['jeff-s-plate-armor', 'jeff-s-leather-armor', 'jeff-s-robe'] as const;

  for (const classId of content.storyClasses.classes.map(entry => entry.id)) {
    const expectedArmor = expectedArmorByClass[classId];
    assert.ok(expectedArmor, `未配置职业 ${classId} 的期望防具`);

    for (const branch of ['confront', 'hush'] as const) {
      const { h, mapId, entity } = prepareReadyDelivery('quest-169', { classId });
      try {
        const moneyBefore = h.session.money;
        const scrollBefore = h.session.itemCount('novice-armor-scroll');

        h.queueChoices(branch);
        await h.interactWithEntity(entity, mapId);

        assert.equal(h.session.status('quest-169'), 'completed');
        assert.equal(h.session.itemCount('slime-oil'), 0, '交付后扣除粘液怪之油');
        assert.equal(h.session.itemCount('shrubber-branches'), 0, '交付后扣除树丛怪物的枝条');
        assert.equal(h.session.storyWorld.choice('quest-169-complete'), branch);

        for (const armorId of allArmors) {
          assert.equal(
            h.session.itemCount(armorId),
            armorId === expectedArmor ? 1 : 0,
            `职业 ${classId} 在分支 ${branch} 下只应获得专属防具 ${expectedArmor}`,
          );
        }

        if (branch === 'confront') {
          assert.equal(h.session.money - moneyBefore, 120, '掀桌拆穿分支应额外给 120 铜币赔礼');
          assert.equal(h.session.itemCount('novice-armor-scroll'), scrollBefore);
        } else {
          assert.equal(h.session.money - moneyBefore, 0, '封口费分支不额外发钱');
          assert.equal(h.session.itemCount('novice-armor-scroll'), scrollBefore + 1, '封口费分支额外给 1 张低级防具强化卷轴');
        }
        assert.deepEqual(h.log.errors, []);

        if (classId === 'dark-knight' || classId === 'lancer') {
          await assertNoDoubleCompletionAndSaveRoundtrip({
            h,
            questId: 'quest-169',
            mapId,
            entity,
            choiceKey: 'quest-169-complete',
            expectedChoice: branch,
            trackedItems: [expectedArmor, 'novice-armor-scroll', 'slime-oil', 'shrubber-branches'],
          });
        }
      } finally {
        h.dispose();
      }
    }
  }
});

test('Wave 1 / quest-483 更新的料理方法：硬着头皮试吃挂 spring-frenzy 加金币与礼貌谢绝双分支', async () => {
  // Option 0 (taste): 队伍增益 spring-frenzy (strength 1) + 额外 200 铜币
  {
    const { h, quest, mapId, entity } = prepareReadyDelivery('quest-483');
    try {
      const moneyBefore = h.session.money;

      h.queueChoices('taste');
      await h.interactWithEntity(entity, mapId);

      assert.equal(h.session.status('quest-483'), 'completed');
      assert.equal(h.session.itemCount('blackstriped-maggot-s-juice'), 0, '交付后扣除 5 份黑纹蛆虫的汁液');
      assert.equal(h.session.storyWorld.choice('quest-483-complete'), 'taste');
      assert.deepEqual(
        h.session.storyWorld.pendingPartyBuffs,
        [{ buff: 'spring-frenzy', strength: 1 }],
        '试吃分支必须登记 spring-frenzy 队伍增益',
      );
      assert.equal(h.session.money - moneyBefore, moneyGain(quest.rewards!.money) + 200, '试吃分支额外给 200 铜币');
      assert.deepEqual(h.log.errors, []);

      await assertNoDoubleCompletionAndSaveRoundtrip({
        h,
        questId: 'quest-483',
        mapId,
        entity,
        choiceKey: 'quest-483-complete',
        expectedChoice: 'taste',
        expectedBuffs: [{ buff: 'spring-frenzy', strength: 1 }],
        trackedItems: ['blackstriped-maggot-s-juice'],
      });
    } finally {
      h.dispose();
    }
  }

  // Option 1 (decline): 礼貌谢绝 -> 仅标准奖励，不挂增益，不给额外金币
  {
    const { h, quest, mapId, entity } = prepareReadyDelivery('quest-483');
    try {
      const moneyBefore = h.session.money;

      h.queueChoices('decline');
      await h.interactWithEntity(entity, mapId);

      assert.equal(h.session.status('quest-483'), 'completed');
      assert.equal(h.session.itemCount('blackstriped-maggot-s-juice'), 0);
      assert.equal(h.session.storyWorld.choice('quest-483-complete'), 'decline');
      assert.deepEqual(h.session.storyWorld.pendingPartyBuffs, [], '礼貌谢绝不应挂载队伍增益');
      assert.equal(h.session.money - moneyBefore, moneyGain(quest.rewards!.money));
      assert.deepEqual(h.log.errors, []);

      await assertNoDoubleCompletionAndSaveRoundtrip({
        h,
        questId: 'quest-483',
        mapId,
        entity,
        choiceKey: 'quest-483-complete',
        expectedChoice: 'decline',
        expectedBuffs: [],
      });
    } finally {
      h.dispose();
    }
  }
});

test('Wave 1 默认选项（不预排 choiceQueue）均可走通 Option 0 完成交付', async () => {
  const defaultCases = [
    ['quest-71', 'quest-71-complete', 'truth'],
    ['quest-131', 'quest-131-complete', 'discreet'],
    ['quest-89', 'quest-89-complete', 'taste'],
    ['quest-169', 'quest-169-complete', 'confront'],
    ['quest-483', 'quest-483-complete', 'taste'],
  ] as const;

  for (const [questId, choiceKey, expectedOption0] of defaultCases) {
    const { h, mapId, entity } = prepareReadyDelivery(questId);
    try {
      h.setTargetQuest(questId);
      await h.interactWithEntity(entity, mapId);
      assert.equal(h.session.status(questId), 'completed', `${questId} 默认路径应正常完成`);
      assert.equal(h.session.storyWorld.choice(choiceKey), expectedOption0, `${questId} 默认路径应选 Option 0`);
      assert.deepEqual(h.log.errors, []);
    } finally {
      h.dispose();
    }
  }
});
