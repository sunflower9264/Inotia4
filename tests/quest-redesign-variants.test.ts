import assert from 'node:assert/strict';
import test from 'node:test';
import { moneyGain } from '../src/domain/economy.ts';
import type { PerformanceAction } from '../src/domain/story-performance.ts';
import { createStoryTestRuntime, loadOfficialQuestContent } from './support/story-test-runtime.ts';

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
  const h = createStoryTestRuntime(content, {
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
  h: ReturnType<typeof createStoryTestRuntime>;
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
    const { h, mapId, entity } = prepareReadyDelivery('quest-71');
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
      assert.equal(h.session.money - moneyBefore, moneyGain(130));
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
    const { h, mapId, entity } = prepareReadyDelivery('quest-71');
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
      assert.equal(h.session.money - moneyBefore, moneyGain(130));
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
    const { h, mapId, entity } = prepareReadyDelivery('quest-131');
    try {
      const moneyBefore = h.session.money;
      const potionBefore = h.session.itemCount('healing-potion-m');

      h.queueChoices('discreet');
      await h.interactWithEntity(entity, mapId);

      assert.equal(h.session.status('quest-131'), 'completed');
      assert.equal(h.session.itemCount('bauer-s-sword'), 0, '交付后扣除巴乌戈之剑');
      assert.equal(h.session.storyWorld.choice('quest-131-complete'), 'discreet');
      assert.equal(h.session.itemCount('healing-potion-m'), potionBefore + 2, '保密分支额外获得 2 瓶恢复药水（中）');
      assert.equal(h.session.money - moneyBefore, moneyGain(200));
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
    const { h, mapId, entity } = prepareReadyDelivery('quest-131');
    try {
      const moneyBefore = h.session.money;
      const potionBefore = h.session.itemCount('healing-potion-m');

      h.queueChoices('loud');
      await h.interactWithEntity(entity, mapId);

      assert.equal(h.session.status('quest-131'), 'completed');
      assert.equal(h.session.itemCount('bauer-s-sword'), 0);
      assert.equal(h.session.storyWorld.choice('quest-131-complete'), 'loud');
      assert.equal(h.session.itemCount('healing-potion-m'), potionBefore, '大嗓门分支不应获得额外恢复药水');
      assert.equal(h.session.money - moneyBefore, moneyGain(200) + 150, '大嗓门分支应多给 150 铜币封口费');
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
    const { h, mapId, entity, actions } = prepareReadyDelivery('quest-89', { minHeroLevel: 35 });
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
      assert.equal(h.session.money - moneyBefore, moneyGain(240));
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
    const { h, mapId, entity, actions } = prepareReadyDelivery('quest-89', { minHeroLevel: 35 });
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
      assert.equal(h.session.money - moneyBefore, moneyGain(240));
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
    const { h, mapId, entity } = prepareReadyDelivery('quest-483');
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
      assert.equal(h.session.money - moneyBefore, moneyGain(650) + 200, '试吃分支额外给 200 铜币');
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
    const { h, mapId, entity } = prepareReadyDelivery('quest-483');
    try {
      const moneyBefore = h.session.money;

      h.queueChoices('decline');
      await h.interactWithEntity(entity, mapId);

      assert.equal(h.session.status('quest-483'), 'completed');
      assert.equal(h.session.itemCount('blackstriped-maggot-s-juice'), 0);
      assert.equal(h.session.storyWorld.choice('quest-483-complete'), 'decline');
      assert.deepEqual(h.session.storyWorld.pendingPartyBuffs, [], '礼貌谢绝不应挂载队伍增益');
      assert.equal(h.session.money - moneyBefore, moneyGain(650));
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

test('Wave 2 / quest-42 敌人的首长：副官简报接取、击杀 2 名小队长后战地即时结算', async () => {
  const actions: PerformanceAction[] = [];
  const h = createStoryTestRuntime(content, {
    onStageAction: action => { actions.push(action); },
  });
  const mapId = 'inside-arnen-castle01-8b6ce276';
  try {
    h.director.holdTriggers();
    h.session.adoptRuntime({ ...h.session.runtimeState, completedEvents: ['event-49'] });
    h.placeAtDestination({ map: mapId, x: 536, y: 488, facing: 'north' });
    h.director.releaseTriggers();

    const adjutant = h.visibleEntities(mapId).find(e => e.characterId === 'npc-190');
    assert.ok(adjutant, '艾伦尼城内部 01 应存在圣女救援队副官');

    const potionBefore = h.session.itemCount('healing-potion-s');
    await h.director.interact(adjutant, content.world.actors[adjutant.actor]!);
    await h.settle();

    assert.equal(h.session.status('quest-42'), 'active', 'offer:quest-42 应将任务推进为 active');
    assert.ok(h.log.dialogues.some(d => d.text.includes('前线会吹响推进的哨声')), '副官简报应预告前线推进哨声');
    assert.ok(h.log.dialogues.some(d => d.text.includes('传令兵顺着哨声送过去')), '副官简报应说明补给随哨声送达');
    assert.equal(h.log.popups.filter(p => p.kind === 'start' && p.questId === 'quest-42').length, 1);

    // 远离副官，站在北部警卫小队长战区击杀两名目标，验证战地即时结算
    h.director.holdTriggers();
    h.placeAtDestination({ map: mapId, x: 568, y: 136, facing: 'south' });
    h.director.releaseTriggers();

    const spawns = content.maps.get(mapId)!.enemySpawns!.filter(s => s.enemyId === 'enemy-arnen-guard-leader-2');
    assert.equal(spawns.length, 2);
    h.session.enemyDefeated({ ...spawns[0]!, respawn: false });
    await h.settle();
    assert.equal(h.session.status('quest-42'), 'active', '仅击杀 1 名小队长时不应提前结算');

    h.session.enemyDefeated({ ...spawns[1]!, respawn: false });
    await h.settle();

    assert.equal(h.session.status('quest-42'), 'completed', '击杀第 2 名小队长后应战地自动结算');
    assert.equal(h.session.storyWorld.currentLocation?.map, mapId);
    assert.equal(h.session.itemCount('healing-potion-s'), potionBefore + 3, '应发放 3 瓶恢复药水（小）');
    assert.deepEqual(h.session.rewardReceiptFor('quest-42'), {
      experience: 1830,
      money: 0,
      items: [{ item: 'healing-potion-s', quantity: 3 }],
    });
    assert.equal(h.log.popups.filter(p => p.kind === 'complete' && p.questId === 'quest-42').length, 1);
    assert.ok(actions.some(a => a.type === 'stage' && a.map === mapId && a.retainPlayerPosition === true));
    assert.ok(actions.some(a => a.type === 'sound' && a.sound === 'UI_Whistle'));
    assert.ok(actions.some(a => a.type === 'effect' && a.target === 'player' && a.effect === 'story-attention'));
    assert.equal(h.director.canTrigger('event-quest-42-field-complete'), false, '战地结清事件不得重复触发');
    assert.equal(h.session.complete('quest-42'), false);
    assert.deepEqual(h.log.errors, []);

    const { restored } = h.roundtripSaveLoad();
    try {
      assert.equal(restored.session.status('quest-42'), 'completed');
      assert.ok(restored.session.runtimeState.completedEvents.includes('event-quest-42-field-complete'));
      assert.equal(restored.director.canTrigger('event-quest-42-field-complete'), false);
      assert.equal(restored.session.itemCount('healing-potion-s'), potionBefore + 3);
    } finally {
      restored.dispose();
    }
  } finally {
    h.dispose();
  }
});

test('Wave 2 / quest-226 安逸而终：迷宫 3 尸体旁取消重入与就地超度交付（零折返迷宫 1）', async () => {
  const actions: PerformanceAction[] = [];
  const h = createStoryTestRuntime(content, {
    onStageAction: action => { actions.push(action); },
  });
  const maze3 = 'maze-of-death-3-9ec0d0d0';
  const maze1 = 'maze-of-death-1-516dea72';
  try {
    const bodyEntity = h.visibleEntities(maze3).find(e => e.id === 'quest-npc-npc-432');
    assert.ok(bodyEntity, '亡者的迷宫 3 应存在乔斯的尸体');

    // 未接取任务前靠近尸体不得触发超度事件
    h.director.holdTriggers();
    h.placeAtDestination({ map: maze3, x: 680, y: 136, facing: 'east' });
    h.director.releaseTriggers();
    assert.equal(h.session.nearEvent(bodyEntity, maze3), undefined, '未接任务前不得开放超度近身事件');

    // 接取任务并在迷宫 3 交互：先选「暂不惊动」取消重入，再选「就地安葬」当场完成
    h.director.holdTriggers();
    h.session.questBook.forceAvailable('quest-226', true);
    assert.equal(h.session.accept('quest-226'), true);
    h.session.questBook.forceAvailable('quest-226', false);
    h.director.releaseTriggers();

    const moneyBefore = h.session.money;
    const necklaceBefore = h.session.itemCount('dazzling-pumpkin-necklace');
    assert.equal(h.session.nearEvent(bodyEntity, maze3)?.id, 'event-quest-226-burial');

    h.queueChoices('cancel');
    await h.director.interact(bodyEntity, content.world.actors[bodyEntity.actor]!);
    await h.settle();
    assert.equal(h.session.status('quest-226'), 'active', '选暂不惊动后任务应保持 active');
    assert.equal(h.session.storyWorld.choice('quest-226-burial'), 'cancel');
    assert.equal(h.session.itemCount('dazzling-pumpkin-necklace'), necklaceBefore);
    assert.equal(h.session.isActorVisible(maze1, { actor: 'ghost-josh-50e3df18', characterId: 'npc-431', authority: 'static' }), true);
    assert.equal(h.session.nearEvent(bodyEntity, maze3)?.id, 'event-quest-226-burial', '取消后必须允许再次触发');

    h.queueChoices('bury');
    await h.director.interact(bodyEntity, content.world.actors[bodyEntity.actor]!);
    await h.settle();

    assert.equal(h.session.status('quest-226'), 'completed', '就地安葬后应直接在迷宫 3 完成交付');
    assert.equal(h.session.storyWorld.currentLocation?.map, maze3, '无需切回迷宫 1');
    assert.equal(h.session.storyWorld.choice('quest-226-burial'), 'bury');
    assert.equal(h.session.itemCount('dazzling-pumpkin-necklace'), necklaceBefore + 1, '应领取玲珑的南瓜项链');
    assert.equal(h.session.money - moneyBefore, moneyGain(380));
    assert.equal(h.session.isActorVisible(maze1, { actor: 'ghost-josh-50e3df18', characterId: 'npc-431', authority: 'static' }), false, '迷宫 1 的乔斯灵魂应安息离去');
    assert.equal(h.log.popups.filter(p => p.kind === 'complete' && p.questId === 'quest-226').length, 1);
    assert.ok(actions.some(a => a.type === 'sound' && a.sound === 'Pr_Flash'));
    assert.ok(actions.some(a => a.type === 'location-effect' && a.effect === 'story-light-ring' && a.x === 712 && a.y === 136));
    assert.ok(actions.some(a => a.type === 'appear' && a.target === 'josh-ghost'));
    assert.ok(actions.some(a => a.type === 'leave' && a.target === 'josh-ghost'));
    assert.equal(h.session.nearEvent(bodyEntity, maze3), undefined, '完成后不得再触发超度事件');
    assert.equal(h.session.complete('quest-226'), false);
    assert.deepEqual(h.log.errors, []);

    const moneyAfter = h.session.money;
    await h.director.interact(bodyEntity, content.world.actors[bodyEntity.actor]!);
    await h.settle();
    assert.equal(h.session.money, moneyAfter);
    assert.equal(h.log.popups.filter(p => p.kind === 'complete' && p.questId === 'quest-226').length, 1);

    const { restored } = h.roundtripSaveLoad();
    try {
      assert.equal(restored.session.status('quest-226'), 'completed');
      assert.equal(restored.session.storyWorld.choice('quest-226-burial'), 'bury');
      assert.equal(restored.session.itemCount('dazzling-pumpkin-necklace'), necklaceBefore + 1);
      assert.equal(restored.session.isActorVisible(maze1, { actor: 'ghost-josh-50e3df18', characterId: 'npc-431', authority: 'static' }), false);
      assert.equal(restored.session.nearEvent(bodyEntity, maze3), undefined);
    } finally {
      restored.dispose();
    }
  } finally {
    h.dispose();
  }
});

test('Wave 2 / quest-477 到下面去：3 张完成地图分支迎面结算、波文多自白与存读档防重演', async () => {
  const completionMaps = [
    { map: 'piolren-rocky-mountain-d5173358', x: 344, y: 632 },
    { map: 'piolren-meadows-1-b925efce', x: 184, y: 184 },
    { map: 'piolren-meadows-2-3af4c9e5', x: 168, y: 392 },
  ] as const;

  for (const spot of completionMaps) {
    const actions: PerformanceAction[] = [];
    const h = createStoryTestRuntime(content, {
      onStageAction: action => { actions.push(action); },
    });
    try {
      h.director.holdTriggers();
      assert.equal(h.session.accept('quest-477'), true);
      h.placeAtDestination({ map: spot.map, x: spot.x, y: spot.y, facing: 'south' });
      h.director.releaseTriggers();

      const moneyBefore = h.session.money;
      const potionBefore = h.session.itemCount('life-potion-m');

      for (let i = 0; i < 4; i++) {
        h.session.enemyDefeated({ id: `rat-${i}`, enemyId: 'enemy-piolren-rat-1', x: spot.x, y: spot.y, respawn: false });
      }
      await h.settle();
      assert.equal(h.session.status('quest-477'), 'active', '仅打完野鼠时不得提前触发结算');

      for (let i = 0; i < 4; i++) {
        h.session.enemyDefeated({ id: `slime-${i}`, enemyId: 'enemy-blue-wingslime-1', x: spot.x, y: spot.y, respawn: false });
      }
      await h.settle();

      assert.equal(h.session.status('quest-477'), 'completed', `在 ${spot.map} 清完目标后应就地迎面结清`);
      assert.equal(h.session.storyWorld.currentLocation?.map, spot.map, `结清后必须留在当前地图 ${spot.map}`);
      assert.equal(h.session.money - moneyBefore, moneyGain(345));
      assert.equal(h.session.itemCount('life-potion-m'), potionBefore + 3);
      assert.equal(
        h.session.isActorVisible('piolren-rocky-mountain-d5173358', { actor: 'mountaineer-vermont-7b536a86', characterId: 'npc-627', authority: 'static' }),
        false,
        '波文多下山后山顶旧身影应收起',
      );
      assert.equal(h.log.popups.filter(p => p.kind === 'complete' && p.questId === 'quest-477').length, 1);
      assert.ok(
        actions.some(a => a.type === 'stage' && a.map === spot.map && a.retainPlayerPosition === true),
        `应按 world.map 分支播放 ${spot.map} 的具体舞台`,
      );
      const appearIdx = actions.findIndex(a => a.type === 'appear' && a.target === 'vermont-temp');
      const camVermontIdx = actions.findIndex(a => a.type === 'camera' && a.target === 'vermont-temp' && a.motion === 'pan');
      const sighIdx = actions.findIndex(a => a.type === 'effect' && a.target === 'vermont-temp' && a.effect === 'story-sigh');
      const leaveIdx = actions.findIndex(a => a.type === 'leave' && a.target === 'vermont-temp');
      const camPlayerIdx = actions.findIndex(a => a.type === 'camera' && a.target === 'player' && a.motion === 'pan');
      assert.ok(appearIdx >= 0, '波文多临时演员应出场');
      assert.ok(camVermontIdx > appearIdx, '出场后应平滑拉镜到波文多，避免远端击杀时在屏外演戏');
      assert.ok(sighIdx > camVermontIdx, '拉镜到位后播放波文多喘气特效');
      assert.ok(leaveIdx > sighIdx, '对白后波文多离场');
      assert.ok(camPlayerIdx > leaveIdx, '波文多离场后镜头平滑回到主角');
      if (spot.map === 'piolren-rocky-mountain-d5173358') {
        const hideHilltopIdx = actions.findIndex(
          a => a.type === 'world-object' && a.command.kind === 'hide' && a.command.id === 'quest-npc-npc-627',
        );
        assert.ok(
          hideHilltopIdx >= 0 && hideHilltopIdx < appearIdx,
          '石山舞台必须在临时波文多出场前先隐藏山顶 quest-npc-npc-627，避免同屏出现两个波文多',
        );
      }
      assert.ok(h.log.dialogues.some(d => d.text.includes('红酒')));
      assert.equal(h.director.canTrigger('event-quest-477-field-complete'), false);
      assert.equal(h.session.complete('quest-477'), false);
      assert.deepEqual(h.log.errors, []);

      const { restored } = h.roundtripSaveLoad();
      try {
        assert.equal(restored.session.status('quest-477'), 'completed');
        assert.ok(restored.session.runtimeState.completedEvents.includes('event-quest-477-field-complete'));
        assert.equal(restored.director.canTrigger('event-quest-477-field-complete'), false);
        assert.equal(restored.session.itemCount('life-potion-m'), potionBefore + 3);
      } finally {
        restored.dispose();
      }
    } finally {
      h.dispose();
    }
  }
});
