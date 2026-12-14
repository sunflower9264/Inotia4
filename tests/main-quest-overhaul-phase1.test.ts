import assert from 'node:assert/strict';
import test from 'node:test';
import { moneyGain } from '../src/domain/economy.ts';
import { createStoryTestRuntime, loadOfficialQuestContent } from './support/story-test-runtime.ts';
import { findVisibleEntity, type QuestHarness as Harness } from './support/quest-content-helpers.ts';

const content = loadOfficialQuestContent();

function placeAt(h: Harness, map: string, x: number, y: number): void {
  h.director.holdTriggers();
  h.placeAtDestination({ map, x, y, facing: 'south' });
  h.director.releaseTriggers();
}

function activeEncounterByPrefix(h: Harness, suffix: string) {
  return h.session.storyWorld.activeEncounters.find(
    enc => enc.definitionId === suffix || enc.id.endsWith(`:${suffix}`),
  );
}

async function winActiveEncounter(h: Harness, suffix: string): Promise<void> {
  const enc = activeEncounterByPrefix(h, suffix);
  assert.ok(enc, `应存在进行中遭遇战 ${suffix}`);
  for (const spawn of enc.spawns) {
    h.session.enemyDefeated({
      id: `${enc.id}:${spawn.id}`,
      enemyId: spawn.enemyId,
      map: enc.map,
      x: spawn.x,
      y: spawn.y,
      respawn: false,
    });
  }
  await h.director.encounterResult(enc.id, 'won', `test-win:${enc.id}`);
  await h.settle();
}

async function loseActiveEncounter(h: Harness, suffix: string): Promise<void> {
  const enc = activeEncounterByPrefix(h, suffix);
  assert.ok(enc, `应存在进行中遭遇战 ${suffix}`);
  await h.director.encounterResult(enc.id, 'lost', `test-loss:${enc.id}`);
  await h.settle();
}

test('Phase 1 / knight-uniform 贝勒塞骑士团的制服：失控试验体试炼（败退可重试，胜后交付触发 event-10 与职业制服奖励）', async () => {
  const h = createStoryTestRuntime(content);
  try {
    h.session.questBook.forceAvailable('knight-uniform', true);
    assert.equal(h.session.accept('knight-uniform'), true);
    h.session.questBook.forceAvailable('knight-uniform', false);

    // 进入地下训练场2南部触发试验体遭遇，先模拟败退再重打
    placeAt(h, 'shadow-training-dungeon-2-a6b8293b', 120, 472);
    await h.director.enterRegion('event-knight-uniform-trial', 'shadow-training-dungeon-2-a6b8293b');
    await h.settle();
    assert.ok(activeEncounterByPrefix(h, 'event-knight-uniform-trial-battle'));
    await loseActiveEncounter(h, 'event-knight-uniform-trial-battle');
    assert.equal(h.session.status('knight-uniform'), 'active', '败退后应保持 active 可重试');

    // 重新触发并获胜
    await h.director.enterRegion('event-knight-uniform-trial', 'shadow-training-dungeon-2-a6b8293b');
    await h.settle();
    await winActiveEncounter(h, 'event-knight-uniform-trial-battle');
    assert.equal(h.session.status('knight-uniform'), 'ready');
    assert.ok(h.log.dialogues.some(d => d.text.includes('灵核到手')));

    h.session.adoptRuntime({
      ...h.session.runtimeState,
      completedEvents: [...h.session.runtimeState.completedEvents, 'event-8'],
    });
    // 回暗影大厅交费罗赛普妮，自动触发 event-10
    placeAt(h, 'shadow-hall', 216, 264);
    const portia = findVisibleEntity(h, 'shadow-hall', 'portia', 'npc-54');
    await h.director.interact(portia, content.world.actors[portia.actor]!);
    await h.settle();

    assert.equal(h.session.status('knight-uniform'), 'completed');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-10'), '完成后应无缝触发 event-10');
    assert.equal(h.session.rewardReceiptFor('knight-uniform')?.experience, 1660);
    assert.equal(h.session.rewardReceiptFor('knight-uniform')?.items.length, 1);
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});

test('Phase 1 / quest-11 孤立的格鲁曼：接取即触发狼群破围（败退找格鲁曼重打，胜后自动结算并触发 event-15）', async () => {
  const h = createStoryTestRuntime(content);
  try {
    placeAt(h, 'training-dungeon-two', 504, 72);
    h.session.questBook.forceAvailable('quest-11', true);
    assert.equal(h.session.accept('quest-11'), true);
    h.session.questBook.forceAvailable('quest-11', false);
    await h.settle();

    assert.ok(activeEncounterByPrefix(h, 'event-quest-11-ambush-battle'), '接取后应立即触发狼群破围');
    await loseActiveEncounter(h, 'event-quest-11-ambush-battle');
    assert.equal(h.session.status('quest-11'), 'active');

    // 与格鲁曼交互可重试
    const grumman = findVisibleEntity(h, 'training-dungeon-two', 'wizard-grumman-fe20dafb', 'npc-60');
    await h.director.interact(grumman, content.world.actors[grumman.actor]!);
    await h.settle();
    assert.ok(activeEncounterByPrefix(h, 'event-quest-11-ambush-retry-battle'));
    await winActiveEncounter(h, 'event-quest-11-ambush-retry-battle');

    assert.equal(h.session.status('quest-11'), 'completed');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-15'), '胜后应自动触发原版 event-15');
    assert.deepEqual(h.session.rewardReceiptFor('quest-11'), {
      experience: 1660,
      money: moneyGain(50),
      items: [],
    });
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});

test('Phase 1 / quest-29 哥布林厨师：路线 A（亮刀逼供→厨房护卫战）与路线 B（缺钱回环→花 1 银币买路）均触发 event-26', async () => {
  // 路线 A：亮刀逼供
  {
    const h = createStoryTestRuntime(content);
    try {
      h.session.questBook.forceAvailable('quest-29', true);
      placeAt(h, 'goblin-s-lair-2-86774f0b', 152, 104);
      h.queueChoices('threaten');
      const robbie = findVisibleEntity(h, 'goblin-s-lair-2-86774f0b', 'chef-robbie-3401d91d', 'npc-164');
      await h.director.interact(robbie, content.world.actors[robbie.actor]!);
      await h.settle();

      assert.ok(activeEncounterByPrefix(h, 'event-quest-29-guards-battle'));
      await winActiveEncounter(h, 'event-quest-29-guards-battle');

      assert.equal(h.session.status('quest-29'), 'completed');
      assert.ok(h.session.runtimeState.completedEvents.includes('event-26'), '亮刀线完成后应自动触发 event-26');
      assert.equal(h.session.itemCount('robbie-s-special-antidote'), 1);
      assert.equal(h.session.rewardReceiptFor('quest-29')?.experience, 2340);
      assert.deepEqual(h.log.errors, []);
    } finally {
      h.dispose();
    }
  }

  // 路线 B：钱不够时不锁死可暂退，凑齐 1 银币（100 铜币）后付钱买路
  {
    const h = createStoryTestRuntime(content);
    try {
      h.session.questBook.forceAvailable('quest-29', true);
      placeAt(h, 'goblin-s-lair-2-86774f0b', 152, 104);
      h.queueChoices('bribe', 'later');
      const robbie = findVisibleEntity(h, 'goblin-s-lair-2-86774f0b', 'chef-robbie-3401d91d', 'npc-164');
      await h.director.interact(robbie, content.world.actors[robbie.actor]!);
      await h.settle();
      assert.equal(h.session.status('quest-29'), 'active', '钱不够选暂且离开后保持 active，绝不锁死');

      h.session.applyStoryCommands([{ type: 'money-give', amount: 150 }]);
      h.queueChoices('bribe');
      await h.director.interact(robbie, content.world.actors[robbie.actor]!);
      await h.settle();

      assert.equal(h.session.status('quest-29'), 'completed');
      assert.equal(h.session.money, 150 - 100 + moneyGain(75), '应扣除 1 银币（100 铜币）并计入 event-26 结算 quest-28 的赏金');
      assert.ok(h.session.runtimeState.completedEvents.includes('event-26'), '砸钱线完成后应自动触发 event-26');
      assert.equal(h.session.itemCount('robbie-s-special-antidote'), 1);
      assert.deepEqual(h.log.errors, []);
    } finally {
      h.dispose();
    }
  }
});

test('Phase 1 / quest-39 艾伦尼士兵的奇袭：侧翼斩首破围（先杀队长不提前中断战斗，清场后自动触发 event-51）', async () => {
  const h = createStoryTestRuntime(content);
  try {
    h.session.questBook.forceAvailable('quest-39', true);
    assert.equal(h.session.accept('quest-39'), true);
    h.session.questBook.forceAvailable('quest-39', false);
    assert.equal(
      h.session.isEnemyAvailable('inside-arnen-castle01-8b6ce276', 'enemy-arnen-guard-leader-2'),
      false,
      '任务进行中屏蔽地图原生警卫小队长，避免与遭遇战叠怪',
    );

    placeAt(h, 'inside-arnen-castle01-8b6ce276', 168, 184);
    await h.director.enterRegion('event-quest-39-flank-ambush', 'inside-arnen-castle01-8b6ce276');
    await h.settle();

    const enc = activeEncounterByPrefix(h, 'event-quest-39-flank-ambush-battle');
    assert.ok(enc);
    const leader = enc.spawns.find(s => s.enemyId === 'enemy-arnen-guard-leader-2')!;
    h.session.enemyDefeated({
      id: `${enc.id}:${leader.id}`,
      enemyId: leader.enemyId,
      map: enc.map,
      x: leader.x,
      y: leader.y,
      respawn: false,
    });
    await h.settle();
    assert.equal(h.session.status('quest-39'), 'ready');
    assert.equal(
      h.session.isEnemyAvailable('inside-arnen-castle01-8b6ce276', 'enemy-arnen-guard-leader-2'),
      false,
      '队长已倒但小队未清完时仍须屏蔽地图原生警卫小队长',
    );
    assert.equal(h.session.runtimeState.completedEvents.includes('event-51'), false, '哨兵未清完前不得提前触发 event-51');

    await winActiveEncounter(h, 'event-quest-39-flank-ambush-battle');
    assert.equal(h.session.status('quest-39'), 'completed');
    assert.equal(
      h.session.isEnemyAvailable('inside-arnen-castle01-8b6ce276', 'enemy-arnen-guard-leader-2'),
      true,
      '任务完成后恢复地图原生警卫小队长',
    );
    assert.ok(h.session.runtimeState.completedEvents.includes('event-51'), '全歼合围小队后应自动触发 event-51');
    assert.deepEqual(h.session.rewardReceiptFor('quest-39'), {
      experience: 1830,
      money: moneyGain(60),
      items: [],
    });
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});

test('Phase 1 / quest-49 升降机的动力：矿坑工棚电极箱遭遇战（不触发地面铜块生成，胜后交付多普触发 event-64）', async () => {
  const h = createStoryTestRuntime(content);
  try {
    h.session.questBook.forceAvailable('quest-49', true);
    assert.equal(h.session.accept('quest-49'), true);
    h.session.questBook.forceAvailable('quest-49', false);
    assert.equal(h.session.questItemRemaining('quest-49', 'lumps-of-copper'), 0, '旧地面铜块不再激活');

    placeAt(h, 'mines-west-section2-b1-83d7f81e', 312, 392);
    const crate = findVisibleEntity(h, 'mines-west-section2-b1-83d7f81e', 'box-5f6f8808');
    await h.director.interact(crate, content.world.actors[crate.actor]!);
    await h.settle();
    await winActiveEncounter(h, 'event-quest-49-crate-ambush-battle');
    assert.equal(h.session.status('quest-49'), 'ready');

    placeAt(h, 'mines-west-section-b1-92dc85b5', 136, 104);
    const dolpe = findVisibleEntity(h, 'mines-west-section-b1-92dc85b5', 'mine-specialist-dolpe-9e540a7c', 'npc-204');
    await h.director.interact(dolpe, content.world.actors[dolpe.actor]!);
    await h.settle();

    assert.equal(h.session.status('quest-49'), 'completed');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-64'));
    assert.equal(h.session.rewardReceiptFor('quest-49')?.experience, 3530);
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});

test('Phase 1 / quest-58 尼罗妮蒂的妙招：荒野母株守株战（屏蔽同图原生豪猪仙人掌防双 Boss，胜后回洞触发 event-71）', async () => {
  const h = createStoryTestRuntime(content);
  try {
    h.session.questBook.forceAvailable('quest-58', true);
    assert.equal(h.session.accept('quest-58'), true);
    h.session.questBook.forceAvailable('quest-58', false);
    assert.equal(h.session.isEnemyAvailable('kamuran-wilderness-d37060c8', 'enemy-porcupine-cactus-1'), false);

    placeAt(h, 'kamuran-wilderness-d37060c8', 488, 136);
    const cactus = findVisibleEntity(h, 'kamuran-wilderness-d37060c8', 'story-red-flower-cactus-b8b1567d');
    await h.director.interact(cactus, content.world.actors[cactus.actor]!);
    await h.settle();
    await winActiveEncounter(h, 'event-quest-58-mother-cactus-ambush-battle');
    assert.equal(h.session.status('quest-58'), 'ready');

    h.session.adoptRuntime({
      ...h.session.runtimeState,
      completedEvents: [...h.session.runtimeState.completedEvents, 'event-70'],
    });
    placeAt(h, 'kamuran-wilderness-cave-018dc18d', 88, 200);
    const nirniti = findVisibleEntity(h, 'kamuran-wilderness-cave-018dc18d', 'nirniti-3c3ca603', 'npc-196');
    await h.director.interact(nirniti, content.world.actors[nirniti.actor]!);
    await h.settle();

    assert.equal(h.session.status('quest-58'), 'completed');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-71'));
    assert.deepEqual(h.session.rewardReceiptFor('quest-58'), {
      experience: 4040,
      money: moneyGain(120),
      items: [],
    });
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});

test('Phase 1 / quest-76 & quest-77 潘德利村贝恩双线：魔箱伏击埋红帽伏笔、出村保留 event-131 密谋、荒道蛇巢识破拖延触发 event-132', async () => {
  const h = createStoryTestRuntime(content);
  try {
    // quest-76：德罗斯洞穴真假货箱突袭
    h.session.questBook.forceAvailable('quest-76', true);
    assert.equal(h.session.accept('quest-76'), true);
    h.session.questBook.forceAvailable('quest-76', false);

    placeAt(h, 'delos-cave-9172c82a', 504, 408);
    const cargo = findVisibleEntity(h, 'delos-cave-9172c82a', 'box-5f6f8808');
    await h.director.interact(cargo, content.world.actors[cargo.actor]!);
    await h.settle();
    await winActiveEncounter(h, 'q76-mimic-ambush');
    assert.equal(h.session.status('quest-76'), 'ready');
    assert.ok(h.log.dialogues.some(d => d.text.includes('红帽盗贼团')));

    // 交贝恩 -> 触发 event-130 接 quest-77
    placeAt(h, 'ben-s-mansion-6cab4760', 136, 200);
    const ben = findVisibleEntity(h, 'ben-s-mansion-6cab4760', 'ben-a380d77f', 'npc-239');
    await h.director.interact(ben, content.world.actors[ben.actor]!);
    await h.settle();
    assert.equal(h.session.status('quest-76'), 'completed');
    assert.equal(h.session.status('quest-77'), 'active');

    // 经过潘德利村出口触发原版 event-131（贝恩与艾伦尼追击队密谋）
    placeAt(h, 'pendrik-village-14276a64', 200, 8);
    await h.director.enterRegion('event-131', 'pendrik-village-14276a64');
    await h.settle();
    assert.ok(h.session.runtimeState.completedEvents.includes('event-131'), 'quest-77 进行中必须完整触发原版 event-131');

    // 德罗斯湿地2 蛇巢伏击 + 识破荒废商道
    placeAt(h, 'delos-swamps-2-a4b229dc', 296, 296);
    await h.director.enterRegion('event-q77-serpent-nest', 'delos-swamps-2-a4b229dc');
    await h.settle();
    await winActiveEncounter(h, 'q77-serpent-nest');
    assert.equal(h.session.status('quest-77'), 'ready');
    assert.ok(h.log.dialogues.some(d => d.text.includes('贝恩在刻意支开我')));

    // 回贝恩宅交付 -> 自动触发原版 event-132
    placeAt(h, 'ben-s-mansion-6cab4760', 136, 200);
    const benAgain = findVisibleEntity(h, 'ben-s-mansion-6cab4760', 'ben-a380d77f', 'npc-239');
    await h.director.interact(benAgain, content.world.actors[benAgain.actor]!);
    await h.settle();
    assert.equal(h.session.status('quest-77'), 'completed');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-132'));
    assert.deepEqual(h.session.rewardReceiptFor('quest-77'), {
      experience: 6250,
      money: moneyGain(240),
      items: [],
    });
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});
