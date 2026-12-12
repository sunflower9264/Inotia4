import assert from 'node:assert/strict';
import test from 'node:test';
import { moneyGain } from '../src/domain/economy.ts';
import type { PerformanceAction } from '../src/domain/story-performance.ts';
import { createStoryTestRuntime, loadOfficialQuestContent } from './support/story-test-runtime.ts';

const content = loadOfficialQuestContent();

function findVisibleNpc(
  h: ReturnType<typeof createStoryTestRuntime>,
  mapId: string,
  actor: string,
  characterId?: string,
) {
  const entity = h.visibleEntities(mapId).find(entry =>
    characterId && entry.characterId ? entry.characterId === characterId : entry.actor === actor,
  );
  assert.ok(entity, `地图 ${mapId} 缺少可见 NPC ${actor}${characterId ? ` (${characterId})` : ''}`);
  return entity;
}

async function verifyNoDoubleCompleteAndSaveRoundtrip(
  h: ReturnType<typeof createStoryTestRuntime>,
  questId: string,
  readyMap: string,
  delivery: ReturnType<typeof findVisibleNpc>,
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

test('Wave 4 / quest-37 瞎眼的鲸肯：打猎收集路径与 2 瓶恢复药水捷径（不足不锁死 + skipHandover）', async () => {
  const lairMap = 'goblin-s-lair-3-82cc1474';

  // 分支 A：选打猎收集洞穴老鼠肉 -> 接取 -> 集齐 4 份 -> 交付拿复活卷轴 + 120 铜币 + 恢复药水（中）
  {
    const h = createStoryTestRuntime(content);
    try {
      const kinkan = findVisibleNpc(h, lairMap, 'blind-kinkan-4eec25f6', 'npc-163');
      h.director.holdTriggers();
      h.placeAtDestination({ map: lairMap, x: kinkan.x, y: kinkan.y, facing: 'north' });
      h.director.releaseTriggers();

      assert.equal(h.session.status('quest-37'), 'available');
      h.queueChoices('hunt');
      await h.director.interact(kinkan, content.world.actors[kinkan.actor]!);
      await h.settle();

      assert.equal(h.session.status('quest-37'), 'active');
      assert.equal(h.session.storyWorld.choice('q37-path'), 'hunt');
      assert.equal(h.log.popups.filter(p => p.kind === 'start' && p.questId === 'quest-37').length, 1);

      const moneyBefore = h.session.money;
      const midPotionsBefore = h.session.itemCount('healing-potion-m');
      h.session.applyStoryCommands([{ type: 'item-give', item: 'cave-mice-meat', quantity: 4 }]);
      assert.equal(h.session.status('quest-37'), 'ready');

      await h.director.interact(kinkan, content.world.actors[kinkan.actor]!);
      await h.settle();

      assert.equal(h.session.status('quest-37'), 'completed');
      assert.equal(h.session.itemCount('cave-mice-meat'), 0);
      assert.equal(h.session.itemCount('resurrection-scroll'), 1);
      assert.equal(h.session.itemCount('healing-potion-m'), midPotionsBefore + 1);
      assert.equal(h.session.money, moneyBefore + 120);

      await verifyNoDoubleCompleteAndSaveRoundtrip(h, 'quest-37', lairMap, kinkan, [
        ['resurrection-scroll', 1],
        ['healing-potion-m', midPotionsBefore + 1],
        ['cave-mice-meat', 0],
      ]);
    } finally {
      h.dispose();
    }
  }

  // 分支 B：选 2 瓶恢复药水（小）救急（不足 2 瓶保持 available -> 补足 2 瓶后 skipHandover 直接结算）
  {
    const actions: PerformanceAction[] = [];
    const h = createStoryTestRuntime(content, {
      onStageAction: action => { actions.push(action); },
    });
    try {
      const kinkan = findVisibleNpc(h, lairMap, 'blind-kinkan-4eec25f6', 'npc-163');
      h.director.holdTriggers();
      h.placeAtDestination({ map: lairMap, x: kinkan.x, y: kinkan.y, facing: 'north' });
      h.director.releaseTriggers();

      // 调整背包为仅 1 瓶恢复药水（小）
      const held = h.session.itemCount('healing-potion-s');
      if (held > 1) h.session.applyStoryCommands([{ type: 'item-take', item: 'healing-potion-s', quantity: held - 1 }]);
      else if (held === 0) h.session.applyStoryCommands([{ type: 'item-give', item: 'healing-potion-s', quantity: 1 }]);
      assert.equal(h.session.itemCount('healing-potion-s'), 1);

      h.queueChoices('potion');
      await h.director.interact(kinkan, content.world.actors[kinkan.actor]!);
      await h.settle();

      assert.equal(h.session.status('quest-37'), 'available', '药水不足 2 瓶时必须维持 available，不得锁死');
      assert.equal(h.session.itemCount('healing-potion-s'), 1);
      assert.equal(h.session.itemCount('resurrection-scroll'), 0);
      assert.equal(h.session.storyWorld.choice('q37-path'), undefined);
      assert.equal(h.log.popups.filter(p => p.questId === 'quest-37').length, 0);

      // 补足至 2 瓶恢复药水（小），无需洞穴老鼠肉即可经 skipHandover 直接结算
      h.session.applyStoryCommands([{ type: 'item-give', item: 'healing-potion-s', quantity: 1 }]);
      assert.equal(h.session.itemCount('healing-potion-s'), 2);
      assert.equal(h.session.itemCount('cave-mice-meat'), 0);

      h.queueChoices('potion');
      await h.director.interact(kinkan, content.world.actors[kinkan.actor]!);
      await h.settle();

      assert.equal(h.session.status('quest-37'), 'completed');
      assert.equal(h.session.storyWorld.choice('q37-path'), 'potion');
      assert.equal(h.session.itemCount('healing-potion-s'), 0);
      assert.equal(h.session.itemCount('cave-mice-meat'), 0);
      assert.equal(h.session.itemCount('resurrection-scroll'), 1);
      assert.ok(actions.some(a => a.type === 'sound' && a.sound === 'UI_Health'));

      await verifyNoDoubleCompleteAndSaveRoundtrip(h, 'quest-37', lairMap, kinkan, [
        ['resurrection-scroll', 1],
        ['healing-potion-s', 0],
      ]);
    } finally {
      h.dispose();
    }
  }
});

function prepareQuest93AtMansion(onStageAction?: (action: PerformanceAction) => void) {
  const mansionMap = 'ben-s-mansion-6cab4760';
  const h = createStoryTestRuntime(content, { onStageAction });
  h.director.holdTriggers();
  h.session.questBook.forceAvailable('quest-93', true);
  assert.equal(h.session.accept('quest-93'), true);
  h.session.questBook.forceAvailable('quest-93', false);
  assert.equal(h.session.status('quest-93'), 'ready');
  const butler = findVisibleNpc(h, mansionMap, 'ben-s-butler-4af2836d', 'npc-273');
  h.placeAtDestination({ map: mansionMap, x: 296, y: 216, facing: 'north' });
  h.director.releaseTriggers();
  return { h, mansionMap, butler };
}

async function deliverQuest95ToJose(h: ReturnType<typeof createStoryTestRuntime>) {
  const pendrikMap = 'pendrik-village-14276a64';
  const jose = findVisibleNpc(h, pendrikMap, 'farmer-jose-c5f09630', 'npc-271');
  h.director.holdTriggers();
  h.placeAtDestination({ map: pendrikMap, x: jose.x, y: jose.y, facing: 'north' });
  h.director.releaseTriggers();
  const dialogueStart = h.log.dialogues.length;
  await h.director.interact(jose, content.world.actors[jose.actor]!);
  await h.settle();
  return { pendrikMap, jose, lines: h.log.dialogues.slice(dialogueStart) };
}

test('Wave 4 / quest-93·94·95 贝恩的暴行：等价交换 / 20银币赎回 / 强闯护卫三路线与霍斯差异对白', async () => {
  // 分支 A：等价交换（默认路线）-> 接取 quest-94 -> 完成 quest-94 接取 quest-95 -> 霍斯等价交换对白 + 哈尔迪特的戒指
  {
    const { h, butler } = prepareQuest93AtMansion();
    try {
      h.queueChoices('exchange');
      await h.director.interact(butler, content.world.actors[butler.actor]!);
      await h.settle();

      assert.equal(h.session.status('quest-93'), 'completed');
      assert.equal(h.session.storyWorld.choice('q93-method'), 'exchange');
      assert.equal(h.session.status('quest-94'), 'active');
      assert.equal(h.log.popups.some(p => p.kind === 'complete' && p.questId === 'quest-93'), true);
      assert.equal(h.log.popups.some(p => p.kind === 'start' && p.questId === 'quest-94'), true);

      // 完成 quest-94 交付，进入 quest-95
      const q94State = h.session.questBook.state('quest-94')!;
      h.session.questBook.forceProgress('quest-94', {
        ...q94State,
        status: 'ready',
        goals: { objective: 4, 'objective-1': 6 },
      });
      await h.director.interact(butler, content.world.actors[butler.actor]!);
      await h.settle();
      assert.equal(h.session.status('quest-94'), 'completed');
      assert.equal(h.session.status('quest-95'), 'ready');
      assert.equal(h.session.itemCount('jose-s-farming-tools'), 1);

      const { pendrikMap, jose, lines } = await deliverQuest95ToJose(h);
      assert.ok(lines.some(line => line.text.includes('吸血管家')), '霍斯应说出等价交换路线对白');
      assert.equal(h.session.status('quest-95'), 'completed');
      assert.equal(h.session.itemCount('jose-s-farming-tools'), 0);
      assert.equal(h.session.itemCount('haldate-s-ring'), 1);

      await verifyNoDoubleCompleteAndSaveRoundtrip(h, 'quest-95', pendrikMap, jose, [
        ['haldate-s-ring', 1],
        ['jose-s-farming-tools', 0],
      ]);
    } finally {
      h.dispose();
    }
  }

  // 分支 B：20 银币（2000 铜）赎回 -> 不足 2000 铜维持 ready -> 凑够后扣 2000 铜、直通结清 93+94 并开启 95
  {
    const actions: PerformanceAction[] = [];
    const { h, butler } = prepareQuest93AtMansion(action => { actions.push(action); });
    try {
      if (h.session.money > 0) h.session.applyStoryCommands([{ type: 'money-take', amount: h.session.money }]);
      h.session.applyStoryCommands([{ type: 'money-give', amount: 1999 }]);
      assert.equal(h.session.money, 1999);

      h.queueChoices('ransom');
      await h.director.interact(butler, content.world.actors[butler.actor]!);
      await h.settle();

      assert.equal(h.session.status('quest-93'), 'ready', '不足 20 银币时必须保持 ready 不锁死');
      assert.equal(h.session.money, 1999);
      assert.equal(h.session.status('quest-94'), 'locked');
      assert.equal(h.session.storyWorld.choice('q93-method'), undefined);

      h.session.applyStoryCommands([{ type: 'money-give', amount: 501 }]);
      assert.equal(h.session.money, 2500);

      h.queueChoices('ransom');
      await h.director.interact(butler, content.world.actors[butler.actor]!);
      await h.settle();

      assert.equal(h.session.status('quest-93'), 'completed');
      assert.equal(h.session.status('quest-94'), 'completed');
      assert.equal(h.session.status('quest-95'), 'ready');
      assert.equal(h.session.storyWorld.choice('q93-method'), 'ransom');
      assert.equal(h.session.money, 2500 - 2000 + moneyGain(250) + moneyGain(270));
      assert.equal(h.session.itemCount('jose-s-farming-tools'), 1);
      assert.ok(actions.some(a => a.type === 'sound' && a.sound === 'UI_Item_Looting'));
      assert.equal(h.log.popups.some(p => p.kind === 'complete' && p.questId === 'quest-93'), true);
      assert.equal(h.log.popups.some(p => p.kind === 'complete' && p.questId === 'quest-94'), true);
      assert.equal(h.log.popups.some(p => p.kind === 'start' && p.questId === 'quest-95'), true);

      const { pendrikMap, jose, lines } = await deliverQuest95ToJose(h);
      assert.ok(lines.some(line => line.text.includes('自掏腰包帮我还清了贝恩家的高利贷')), '霍斯应说出赎回路线对白');
      assert.equal(h.session.status('quest-95'), 'completed');
      assert.equal(h.session.itemCount('haldate-s-ring'), 1);

      await verifyNoDoubleCompleteAndSaveRoundtrip(h, 'quest-95', pendrikMap, jose, [
        ['haldate-s-ring', 1],
        ['jose-s-farming-tools', 0],
      ]);
    } finally {
      h.dispose();
    }
  }

  // 分支 C：强闯护卫 -> 战败保持 ready -> 重打获胜置 q93-guards-cleared、直通 93+94 -> 开启 95 -> 霍斯武力路线对白
  {
    const actions: PerformanceAction[] = [];
    const { h, mansionMap, butler } = prepareQuest93AtMansion(action => { actions.push(action); });
    try {
      h.queueChoices('force');
      await h.director.interact(butler, content.world.actors[butler.actor]!);
      await h.settle();

      const enc1 = h.session.storyWorld.activeEncounters.find(e => e.definitionId === 'q93-mansion-guards');
      assert.ok(enc1, '强闯路线应拉起贝恩宅邸护卫遭遇战');
      assert.equal(enc1.map, mansionMap);
      assert.deepEqual(enc1.spawns.map(s => s.enemyId), ['enemy-ben-s-men-1', 'enemy-ben-s-men-2']);
      assert.ok(actions.some(a => a.type === 'sound' && a.sound === 'Wa_Anger_Rush'));
      assert.ok(actions.some(a => a.type === 'appear' && a.target === 'guard-left'));
      assert.ok(actions.some(a => a.type === 'leave' && a.target === 'guard-right'));

      // 遭遇战仍挂起时重复与管家交互，不得再拉起第二场同样的护卫战（否则每交互一次叠加一队敌人）
      h.queueChoices('force');
      await h.director.interact(butler, content.world.actors[butler.actor]!);
      await h.settle();
      assert.equal(
        h.session.storyWorld.activeEncounters.filter(e => e.definitionId === 'q93-mansion-guards').length,
        1,
        '遭遇战等待期间重复交互不得叠加第二场护卫',
      );
      assert.equal(h.session.npcQuestSlot(butler.actor, butler.characterId, butler.id), undefined,
        '遭遇战等待期间管家不应再提供交互');
      assert.equal(h.session.markerActor(butler.actor, butler.characterId, butler.id), false,
        '遭遇战等待期间管家不应显示任务标记');

      // 首次战败：quest-93 维持 ready，允许重新选择或再战
      await h.director.encounterResult(enc1.id, 'lost', `result:${enc1.id}:lost`);
      await h.settle();
      assert.equal(h.session.status('quest-93'), 'ready', '强闯战败后必须保持 ready 允许重来');
      assert.equal(h.session.flags.has('q93-guards-cleared'), false);
      assert.equal(h.session.storyWorld.choice('q93-method'), undefined);
      assert.equal(h.session.npcQuestSlot(butler.actor, butler.characterId, butler.id)?.id, 'quest-93',
        '战败后管家恢复交互以便重试');

      // 再次强闯并击败两名护卫
      h.queueChoices('force');
      await h.director.interact(butler, content.world.actors[butler.actor]!);
      await h.settle();
      const enc2 = h.session.storyWorld.activeEncounters.find(e => e.definitionId === 'q93-mansion-guards');
      assert.ok(enc2, '重战应再次拉起贝恩宅邸护卫遭遇战');

      await h.director.encounterResult(enc2.id, 'won', `result:${enc2.id}:won`);
      await h.settle();

      assert.equal(h.session.flags.has('q93-guards-cleared'), true);
      assert.equal(h.session.storyWorld.choice('q93-method'), 'force');
      assert.equal(h.session.status('quest-93'), 'completed');
      assert.equal(h.session.status('quest-94'), 'completed');
      assert.equal(h.session.status('quest-95'), 'ready');
      assert.equal(h.session.itemCount('jose-s-farming-tools'), 1);

      const { pendrikMap, jose, lines } = await deliverQuest95ToJose(h);
      assert.ok(lines.some(line => line.text.includes('把贝恩府上的打手全撂倒了')), '霍斯应说出武力路线对白');
      assert.equal(h.session.status('quest-95'), 'completed');
      assert.equal(h.session.itemCount('haldate-s-ring'), 1);

      await verifyNoDoubleCompleteAndSaveRoundtrip(h, 'quest-95', pendrikMap, jose, [
        ['haldate-s-ring', 1],
        ['jose-s-farming-tools', 0],
      ]);
    } finally {
      h.dispose();
    }
  }

  // 分支 D：已清场标记（q93-guards-cleared = true）时走强闯不再重复拉起遭遇战
  {
    const { h, butler } = prepareQuest93AtMansion();
    try {
      h.session.applyStoryCommands([{ type: 'flag', flag: 'q93-guards-cleared', value: true }]);
      h.queueChoices('force');
      await h.director.interact(butler, content.world.actors[butler.actor]!);
      await h.settle();

      assert.equal(h.session.storyWorld.activeEncounters.length, 0, '已清场时不得重复生成护卫遭遇战');
      assert.equal(h.session.status('quest-93'), 'completed');
      assert.equal(h.session.status('quest-94'), 'completed');
      assert.equal(h.session.status('quest-95'), 'ready');
      assert.equal(h.session.storyWorld.choice('q93-method'), 'force');
    } finally {
      h.dispose();
    }
  }
});

test('Wave 4 / quest-476 缺德的士兵：残血求饶逼出金币（三类警卫）与交付双分支', async () => {
  const alleyMap = 'empire-capital-alley-1-81ac0655';
  const squareMap = 'berkel-capital-square-3807c990';
  const guardSequence = [
    'enemy-berkelen-guards-1',
    'enemy-berkelen-castle-guards-1',
    'enemy-berkel-wizard-guards-1',
    'enemy-berkelen-guards-1',
    'enemy-berkelen-castle-guards-1',
  ] as const;

  for (const variant of [
    { choice: 'accept', recorded: 'standard', extraMoney: 0 },
    { choice: 'tease', recorded: 'tease', extraMoney: 150 },
  ] as const) {
    const h = createStoryTestRuntime(content);
    try {
      h.director.holdTriggers();
      h.session.questBook.forceAvailable('quest-476', true);
      assert.equal(h.session.accept('quest-476'), true);
      h.session.questBook.forceAvailable('quest-476', false);
      h.placeAtDestination({ map: alleyMap, x: 104, y: 216, facing: 'south' });
      h.director.releaseTriggers();

      for (let idx = 0; idx < guardSequence.length; idx++) {
        const enemyId = guardSequence[idx]!;
        const source = { id: `q476-guard-${idx}`, map: alleyMap, x: 104 + idx * 16, y: 216 };
        assert.equal(h.director.healthChanged(enemyId, 100, 25, 100, source), true, `第 ${idx + 1} 名警卫残血应触发求饶`);
        await h.settle();

        const begging = h.visibleEntities(alleyMap).find(entity => entity.id === `quest-target:${source.id}`);
        assert.ok(begging, `第 ${idx + 1} 名求饶警卫应出现在地图上`);
        assert.equal(begging.actor, 'story-collapsed-berkel-soldier-0112e6b6');

        await h.director.interact(begging, content.world.actors[begging.actor]!);
        await h.settle();
        assert.equal(h.visibleEntities(alleyMap).some(entity => entity.id === begging.id), false, '交互逼出金币后应移除求饶实体');
        assert.equal(h.session.quests.get('quest-476')!.goals.objective, idx + 1);
      }

      assert.equal(h.session.status('quest-476'), 'ready');

      const roderick = findVisibleNpc(h, squareMap, 'rich-roderick-f77d4714', 'npc-626');
      h.director.holdTriggers();
      h.placeAtDestination({ map: squareMap, x: roderick.x, y: roderick.y, facing: 'north' });
      h.director.releaseTriggers();

      const moneyBefore = h.session.money;
      h.queueChoices(variant.choice);
      await h.director.interact(roderick, content.world.actors[roderick.actor]!);
      await h.settle();

      assert.equal(h.session.status('quest-476'), 'completed');
      assert.equal(h.session.storyWorld.choice('q476-choice'), variant.recorded);
      assert.equal(h.session.money, moneyBefore + moneyGain(500) + variant.extraMoney);

      await verifyNoDoubleCompleteAndSaveRoundtrip(h, 'quest-476', squareMap, roderick, []);
    } finally {
      h.dispose();
    }
  }
});

test('Wave 4 / quest-478 政变：接取演出与按刀冷笑 / 装模作样行礼双交付分支', async () => {
  const floor1 = 'beacon-hill-floor-1-7f80ae24';
  const floor2 = 'beacon-hill-floor-2-62359518';

  for (const variant of [
    { choice: 'hilt', recorded: 'hilt', extraMoney: 300, extraLifePotion: 0, expectSwordSound: true },
    { choice: 'salute', recorded: 'salute', extraMoney: 0, extraLifePotion: 2, expectSwordSound: false },
  ] as const) {
    const actions: PerformanceAction[] = [];
    const h = createStoryTestRuntime(content, {
      onStageAction: action => { actions.push(action); },
    });
    try {
      h.director.holdTriggers();
      h.session.questBook.forceAvailable('quest-204', true);
      assert.equal(h.session.accept('quest-204'), true);
      h.session.questBook.forceAvailable('quest-204', false);
      const kernaks = findVisibleNpc(h, floor1, 'kernaks-1891ef9c', 'npc-628');
      h.placeAtDestination({ map: floor1, x: kernaks.x, y: kernaks.y, facing: 'north' });
      h.director.releaseTriggers();

      assert.equal(h.session.status('quest-478'), 'available');
      await h.director.interact(kernaks, content.world.actors[kernaks.actor]!);
      await h.settle();

      assert.equal(h.session.status('quest-478'), 'active');
      assert.equal(h.log.popups.filter(p => p.kind === 'start' && p.questId === 'quest-478').length, 1);
      assert.ok(h.log.dialogues.some(d => d.text.includes('领袖候补')));

      for (let idx = 0; idx < 4; idx++) {
        h.session.enemyDefeated({
          id: `q478-goblin-${idx}`,
          enemyId: 'enemy-intrepid-white-goblin-warrior-1',
          map: floor2,
          x: 216,
          y: 216,
          respawn: false,
        });
      }
      assert.equal(h.session.status('quest-478'), 'ready');

      const moneyBefore = h.session.money;
      const healMidBefore = h.session.itemCount('healing-potion-m');
      const lifeMidBefore = h.session.itemCount('life-potion-m');

      h.queueChoices(variant.choice);
      await h.director.interact(kernaks, content.world.actors[kernaks.actor]!);
      await h.settle();

      assert.equal(h.session.status('quest-478'), 'completed');
      assert.equal(h.session.storyWorld.choice('q478-choice'), variant.recorded);
      assert.equal(h.session.money, moneyBefore + variant.extraMoney);
      assert.equal(h.session.itemCount('healing-potion-m'), healMidBefore + 5);
      assert.equal(h.session.itemCount('life-potion-m'), lifeMidBefore + variant.extraLifePotion);
      assert.equal(
        actions.some(a => a.type === 'sound' && a.sound === 'Weapon_Sword_Attack'),
        variant.expectSwordSound,
      );

      await verifyNoDoubleCompleteAndSaveRoundtrip(h, 'quest-478', floor1, kernaks, [
        ['healing-potion-m', healMidBefore + 5],
        ['life-potion-m', lifeMidBefore + variant.extraLifePotion],
      ]);
    } finally {
      h.dispose();
    }
  }
});
