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
