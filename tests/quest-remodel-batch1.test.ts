import assert from 'node:assert/strict';
import test from 'node:test';
import { moneyGain } from '../src/domain/economy.ts';
import { createQuestE2EHarness, loadOfficialQuestContent } from './support/quest-e2e-harness.ts';

const content = loadOfficialQuestContent();

type Harness = ReturnType<typeof createQuestE2EHarness>;
type VisibleEntity = ReturnType<typeof findVisibleEntity>;

function findVisibleEntity(
  h: Harness,
  mapId: string,
  actor: string,
  characterId?: string,
) {
  const entity = h.visibleEntities(mapId).find(entry =>
    characterId && entry.characterId ? entry.characterId === characterId : entry.actor === actor);
  assert.ok(entity, `地图 ${mapId} 缺少可见实体 ${actor}${characterId ? ` (${characterId})` : ''}`);
  return entity;
}

function questOf(questId: string) {
  const quest = content.campaign.quests.find(entry => entry.id === questId);
  assert.ok(quest, `任务不存在：${questId}`);
  return quest;
}

function openAt(h: Harness, mapId: string, x: number, y: number) {
  h.director.holdTriggers();
  h.placeAtDestination({ map: mapId, x, y, facing: 'south' });
  h.director.releaseTriggers();
}

async function interactWith(h: Harness, entity: VisibleEntity) {
  await h.director.interact(entity, content.world.actors[entity.actor]!);
  await h.settle();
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

  await interactWith(h, delivery);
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

const CAPTAIN = 'captain-of-arnen-chasers-c9df1bc7';
const CHIEF = 'deponin-s-supply-chief-d3772532';
const GUARDPOST = 'guardpost-floor-3-de2fa89d';
const UNION = 'deponin-dealers-union-d78b718f';
const WEST = 'western-deponin-9159ab84';

test('Phase 1 / 补给线 230→232→233：拆封核对、空仓库线索、账本与揭发', async () => {
  const h = createQuestE2EHarness(content);
  try {
    // 230：队长接取，选择拆封核对。
    h.director.holdTriggers();
    h.session.questBook.forceAvailable('quest-230', true);
    h.placeAtDestination({ map: GUARDPOST, x: 152, y: 104, facing: 'south' });
    h.director.releaseTriggers();

    const captain = findVisibleEntity(h, GUARDPOST, CAPTAIN, 'npc-205');
    h.queueChoices('inspect');
    await interactWith(h, captain);
    h.session.questBook.forceAvailable('quest-230', false);

    assert.equal(h.session.status('quest-230'), 'ready');
    assert.ok(h.log.dialogues.some(d => d.text.includes('墨迹未干')));
    assert.equal(h.session.storyWorld.hasFlag('quest-230-checked-manifest'), true);
    assert.equal(h.log.popups.filter(p => p.kind === 'start' && p.questId === 'quest-230').length, 1);

    // 230 交付：补给商被拆穿的支线，随后自动接 232。
    openAt(h, UNION, 344, 264);
    const chief = findVisibleEntity(h, UNION, CHIEF, 'npc-398');
    await interactWith(h, chief);

    assert.equal(h.session.status('quest-230'), 'completed');
    assert.equal(h.session.status('quest-232'), 'active');
    assert.ok(h.log.dialogues.some(d => d.text.includes('那四成补给')));
    assert.equal(h.log.popups.filter(p => p.kind === 'start' && p.questId === 'quest-232').length, 1);

    // 232：三处线索。
    openAt(h, WEST, 136, 504);
    const crate = findVisibleEntity(h, WEST, 'supplies-46445ec0', 'npc-232-empty-crate');
    const tag = findVisibleEntity(h, WEST, 'spider-web-6ea8390d', 'npc-232-forged-tag');
    const ledger = findVisibleEntity(h, WEST, 'story-old-box-bef940fc', 'npc-232-ledger');

    await interactWith(h, crate);
    assert.equal(h.session.status('quest-232'), 'active');
    await interactWith(h, tag);
    assert.equal(h.session.status('quest-232'), 'active');

    h.queueChoices('keep');
    await interactWith(h, ledger);

    assert.equal(h.session.status('quest-232'), 'completed');
    assert.equal(h.session.storyWorld.choice('q232-ledger'), 'keep');
    assert.equal(h.session.storyWorld.hasFlag('quest-232-kept-ledger'), true);
    assert.ok(h.log.dialogues.some(d => d.text.includes('补给根本没去罗尼恩')));
    assert.equal(h.session.status('quest-233'), 'ready');
    assert.equal(h.session.itemCount('supplies-2'), 1);
    assert.equal(h.log.popups.filter(p => p.kind === 'start' && p.questId === 'quest-233').length, 1);

    // 233：带着账本揭发调包。
    openAt(h, GUARDPOST, 152, 104);
    const captainAgain = findVisibleEntity(h, GUARDPOST, CAPTAIN, 'npc-205');
    h.queueChoices('expose');
    await interactWith(h, captainAgain);

    assert.equal(h.session.status('quest-233'), 'completed');
    assert.equal(h.session.storyWorld.choice('q233-ending'), 'expose');
    assert.equal(h.session.storyWorld.hasFlag('quest-233-exposed'), true);
    assert.ok(h.log.dialogues.some(d => d.text.includes('这是账本')));
    assert.deepEqual(h.session.rewardReceiptFor('quest-233'), {
      experience: 12540,
      money: moneyGain(520),
      items: [],
    });
    assert.equal(h.session.itemCount('supplies-2'), 0);
    assert.equal(h.log.popups.filter(p => p.kind === 'complete' && p.questId === 'quest-233').length, 1);

    await verifyNoDoubleCompleteAndSaveRoundtrip(h, 'quest-233', GUARDPOST, captainAgain, [
      ['supplies-2', 0],
    ]);
    assert.equal(h.log.errors.length, 0);
  } finally {
    h.dispose();
  }
});

test('Phase 1 / quest-223 猎手的遗物：猎袋与笼门线索、真相/安慰/沉默三选一', async () => {
  const h = createQuestE2EHarness(content);
  try {
    h.director.holdTriggers();
    h.session.questBook.forceAvailable('quest-223', true);
    assert.equal(h.session.accept('quest-223'), true);
    h.session.questBook.forceAvailable('quest-223', false);
    h.session.applyStoryCommands([{ type: 'item-give', item: 'hunter-s-possessions', quantity: 1 }]);
    h.session.refresh();
    assert.equal(h.session.status('quest-223'), 'active');

    openAt(h, 'oogle-habitat-2-92d8a154', 264, 264);
    const satchel = findVisibleEntity(h, 'oogle-habitat-2-92d8a154', 'box-5f6f8808', 'npc-223-satchel');
    const cage = findVisibleEntity(h, 'oogle-habitat-2-92d8a154', 'spider-web-6ea8390d', 'npc-223-cage');

    await interactWith(h, satchel);
    assert.equal(h.session.status('quest-223'), 'active');
    await interactWith(h, cage);
    assert.equal(h.session.status('quest-223'), 'ready');

    openAt(h, 'deponin-s-herbhouse-b551b38c', 168, 168);
    const mabel = findVisibleEntity(h, 'deponin-s-herbhouse-b551b38c', 'herbal-pharmicist-mabel-10b5f0ef', 'npc-393');
    h.queueChoices('truth');
    await interactWith(h, mabel);

    assert.equal(h.session.status('quest-223'), 'completed');
    assert.equal(h.session.storyWorld.choice('q223-truth'), 'truth');
    assert.equal(h.session.storyWorld.hasFlag('quest-223-told-truth'), true);
    assert.ok(h.log.dialogues.some(d => d.text.includes('悲哀')));
    assert.deepEqual(h.session.rewardReceiptFor('quest-223'), {
      experience: 12540,
      money: moneyGain(510),
      items: [],
    });
    assert.equal(h.session.itemCount('hunter-s-possessions'), 0);

    await verifyNoDoubleCompleteAndSaveRoundtrip(h, 'quest-223', 'deponin-s-herbhouse-b551b38c', mabel, [
      ['hunter-s-possessions', 0],
    ]);
    assert.equal(h.log.errors.length, 0);
  } finally {
    h.dispose();
  }
});

test('Phase 2 / quest-277 副作用：残血艾塔琳、喂解毒剂与揭穿/照顾/隐瞒三选一', async () => {
  const map = 'snow-fey-village-b6acd59c';
  const h = createQuestE2EHarness(content);
  try {
    h.director.holdTriggers();
    h.session.questBook.forceAvailable('quest-277', true);
    assert.equal(h.session.accept('quest-277'), true);
    h.session.questBook.forceAvailable('quest-277', false);
    h.placeAtDestination({ map, x: 248, y: 312, facing: 'south' });
    h.director.releaseTriggers();

    const source = { id: 'q277-slime', map, x: 248, y: 312 };
    assert.equal(h.director.healthChanged('enemy-etherin-the-wing-slime-1', 100, 25, 100, source), true);
    await h.settle();
    const slime = h.visibleEntities(map).find(entity => entity.id === `quest-target:${source.id}`);
    assert.ok(slime, '残血艾塔琳应变成可交互目标');
    await interactWith(h, slime);
    assert.equal(h.session.status('quest-277'), 'ready');

    openAt(h, map, 248, 312);
    const wizard = findVisibleEntity(h, map, 'juradkiel-91bbd3f6', 'npc-468');
    h.queueChoices('confront');
    await interactWith(h, wizard);

    assert.equal(h.session.status('quest-277'), 'completed');
    assert.equal(h.session.storyWorld.choice('q277-confront'), 'confront');
    assert.equal(h.session.storyWorld.hasFlag('quest-277-confronted-wizard'), true);
    assert.ok(h.log.dialogues.some(d => d.text.includes('翅膀粘液怪水平')));
    assert.deepEqual(h.session.rewardReceiptFor('quest-277'), {
      experience: 14240,
      money: moneyGain(590),
      items: [
        { item: 'healing-potion-xl', quantity: 5 },
        { item: 'advance-weapon-scroll', quantity: 3 },
      ],
    });

    await verifyNoDoubleCompleteAndSaveRoundtrip(h, 'quest-277', map, wizard, []);
    assert.equal(h.log.errors.length, 0);
  } finally {
    h.dispose();
  }
});

test('Phase 2 / quest-170 为家族报仇：审问祭司与士兵，带回/说明/隐瞒三选一', async () => {
  const huntMap = 'berkel-church-monastery-1-16c1f7e2';
  const prisonMap = 'berkel-church-monastery-2-9be24245';
  const h = createQuestE2EHarness(content);
  try {
    h.director.holdTriggers();
    h.session.questBook.forceAvailable('quest-170', true);
    assert.equal(h.session.accept('quest-170'), true);
    h.session.questBook.forceAvailable('quest-170', false);
    h.placeAtDestination({ map: huntMap, x: 152, y: 120, facing: 'south' });
    h.director.releaseTriggers();

    for (const [enemyId, sourceId, x, y] of [
      ['enemy-berkelan-church-priest-1', 'q170-priest', 152, 120],
      ['enemy-berkel-soldier-9', 'q170-soldier', 152, 328],
    ] as const) {
      const source = { id: sourceId, map: huntMap, x, y };
      assert.equal(h.director.healthChanged(enemyId, 100, 25, 100, source), true);
      await h.settle();
      const target = h.visibleEntities(huntMap).find(entity => entity.id === `quest-target:${source.id}`);
      assert.ok(target, `${sourceId} 残血后应出现可审问目标`);
      await interactWith(h, target);
    }
    assert.equal(h.session.status('quest-170'), 'ready');

    openAt(h, prisonMap, 136, 408);
    const prisoner = findVisibleEntity(h, prisonMap, 'prisoner-ba282101', 'npc-339');
    h.queueChoices('spare');
    await interactWith(h, prisoner);

    assert.equal(h.session.status('quest-170'), 'completed');
    assert.equal(h.session.storyWorld.choice('q170-verdict'), 'spare');
    assert.equal(h.session.storyWorld.hasFlag('quest-170-spared-soldier'), true);
    assert.ok(h.log.dialogues.some(d => d.text.includes('没我想的那么痛快')));
    assert.deepEqual(h.session.rewardReceiptFor('quest-170'), {
      experience: 8630,
      money: moneyGain(350),
      items: [],
    });

    await verifyNoDoubleCompleteAndSaveRoundtrip(h, 'quest-170', prisonMap, prisoner, []);
    assert.equal(h.log.errors.length, 0);
  } finally {
    h.dispose();
  }
});

test('Phase 2 / quest-225 无耻的强盗：货箱、暗账、越狱犯供词与揭穿/圆场/封口三选一', async () => {
  const meadow4 = 'piolren-meadows-4-391c0785';
  const meadow5 = 'piolren-meadows-5-0f858895';
  const h = createQuestE2EHarness(content);
  try {
    h.director.holdTriggers();
    h.session.questBook.forceAvailable('quest-225', true);
    assert.equal(h.session.accept('quest-225'), true);
    h.session.questBook.forceAvailable('quest-225', false);
    h.placeAtDestination({ map: meadow4, x: 216, y: 408, facing: 'south' });
    h.director.releaseTriggers();

    const crate = findVisibleEntity(h, meadow4, 'supplies-46445ec0', 'npc-225-stolen-crate');
    await interactWith(h, crate);

    openAt(h, meadow5, 360, 152);
    const ledger = findVisibleEntity(h, meadow5, 'story-old-box-bef940fc', 'npc-225-price-ledger');
    await interactWith(h, ledger);

    const source = { id: 'q225-convict', map: meadow5, x: 376, y: 264 };
    assert.equal(h.director.healthChanged('enemy-convict-1', 100, 25, 100, source), true);
    await h.settle();
    const convict = h.visibleEntities(meadow5).find(entity => entity.id === `quest-target:${source.id}`);
    assert.ok(convict, '残血越狱犯应变成可审问目标');
    await interactWith(h, convict);
    assert.equal(h.session.status('quest-225'), 'ready');

    openAt(h, meadow4, 88, 376);
    const hawkins = findVisibleEntity(h, meadow4, 'street-vendor-hawkins-6e10848d', 'npc-430');
    h.queueChoices('expose');
    await interactWith(h, hawkins);

    assert.equal(h.session.status('quest-225'), 'completed');
    assert.equal(h.session.storyWorld.choice('q225-deal'), 'expose');
    assert.equal(h.session.storyWorld.hasFlag('quest-225-exposed'), true);
    assert.ok(h.log.dialogues.some(d => d.text.includes('价格一点都不便宜')));
    assert.deepEqual(h.session.rewardReceiptFor('quest-225'), {
      experience: 9310,
      money: moneyGain(375),
      items: [{ item: 'standard-weapon-scroll', quantity: 2 }],
    });

    await verifyNoDoubleCompleteAndSaveRoundtrip(h, 'quest-225', meadow4, hawkins, []);
    assert.equal(h.log.errors.length, 0);
  } finally {
    h.dispose();
  }
});

test('Phase 1 / 结构守卫：230/233/223 含选择，232 线索与现场反转，核心奖励未改', () => {
  const q230 = questOf('quest-230');
  const q232 = questOf('quest-232');
  const q233 = questOf('quest-233');
  const q223 = questOf('quest-223');

  assert.equal(q230.offerScript, 'offer:quest-230');
  assert.equal(q232.goals.length, 3);
  assert.ok(q232.goals.every(goal => goal.kind === 'interact'));
  assert.equal(q232.handoverItems!.length, 0);
  assert.equal(q223.goals.length, 3);
  assert.equal(q223.goals[0]!.kind, 'item');
  assert.equal(q223.goals[1]!.kind, 'interact');
  assert.equal(q223.goals[2]!.kind, 'interact');

  for (const [quest, script] of [
    [q230, content.campaign.scripts['offer:quest-230']!],
    [q233, content.campaign.scripts['complete:quest-233']!],
    [q223, content.campaign.scripts['complete:quest-223']!],
  ] as const) {
    const hasChoice = script.nodes.some(node =>
      (node.presentation ?? []).some(action => action.type === 'choice'));
    assert.ok(hasChoice, `${quest.id} 应有选择演出`);
  }

  const depot = content.campaign.events.find(event => event.id === 'event-quest-232-depot-truth');
  assert.ok(depot, '232 的现场反转事件必须存在');
  assert.equal(depot!.source, 'quest');
  const depotScript = content.campaign.scripts['event-quest-232-depot-truth']!;
  assert.ok(depotScript.nodes.some(node =>
    (node.commands ?? []).some(command =>
      command.type === 'quest' && command.command?.type === 'script-complete' && command.command.quest === 'quest-232')));

  assert.deepEqual(q230.rewards, { experience: 2508, money: 0, items: [] });
  assert.deepEqual(q232.rewards, { experience: 12370, money: 0, items: [] });
  assert.deepEqual(q233.rewards, { experience: 12540, money: 520, items: [] });
  assert.deepEqual(q223.rewards, { experience: 12540, money: 510, items: [] });
});

test('Phase 2 / 结构守卫：170 指名对峙、225 货箱/暗账/供词、277 交付抉择，核心奖励未改', () => {
  const q277 = questOf('quest-277');
  const q170 = questOf('quest-170');
  const q225 = questOf('quest-225');

  assert.equal(q277.offerScript, 'offer:quest-277');
  assert.equal(q277.goals.length, 1);
  assert.equal(q277.goals[0]!.kind, 'interact');

  assert.equal(q170.offerScript, 'offer:quest-170');
  assert.equal(q170.goals.length, 2);
  assert.ok(q170.goals.every(goal => goal.kind === 'interact'));
  assert.equal(q170.targetChanges!.length, 2);
  const q170Active = q170.places?.active;
  assert.ok(q170Active && q170Active.type === 'alternatives');
  assert.ok(q170Active.spots.every(spot => spot.map.startsWith('berkel-church-monastery-')));

  assert.equal(q225.offerScript, 'offer:quest-225');
  assert.equal(q225.goals.length, 3);
  assert.ok(q225.goals.every(goal => goal.kind === 'interact'));
  assert.equal(q225.handoverItems!.length, 0);
  assert.equal(q225.targetChanges!.length, 1);
  assert.ok(content.campaign.placements.some(placement => placement.id === 'q225-stolen-crate'));
  assert.ok(content.campaign.placements.some(placement => placement.id === 'q225-price-ledger'));

  for (const [quest, scriptName] of [
    [q277, 'complete:quest-277'],
    [q170, 'complete:quest-170'],
    [q225, 'complete:quest-225'],
  ] as const) {
    const script = content.campaign.scripts[scriptName]!;
    const hasChoice = script.nodes.some(node =>
      (node.presentation ?? []).some(action => action.type === 'choice'));
    assert.ok(hasChoice, `${quest.id} 应有选择演出`);
  }

  assert.deepEqual(q277.rewards, {
    experience: 14240,
    money: 590,
    items: [
      { item: 'healing-potion-xl', quantity: 5 },
      { item: 'advance-weapon-scroll', quantity: 3 },
    ],
  });
  assert.deepEqual(q170.rewards, { experience: 8630, money: 350, items: [] });
  assert.deepEqual(q225.rewards, {
    experience: 9310,
    money: 375,
    items: [{ item: 'standard-weapon-scroll', quantity: 2 }],
  });
});
