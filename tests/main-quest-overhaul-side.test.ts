import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { moneyGain } from '../src/domain/economy.ts';
import type { CampaignQuest } from '../src/domain/campaign.ts';
import { Session } from '../src/domain/session.ts';
import {
  findVisibleEntity,
  interactWith,
  type QuestHarness as Harness,
} from './support/quest-content-helpers.ts';
import { createStoryTestRuntime, loadOfficialQuestContent } from './support/story-test-runtime.ts';

const content = loadOfficialQuestContent();
const campaign = content.campaign;

function questOf(id: string): CampaignQuest {
  const quest = campaign.quests.find(entry => entry.id === id);
  assert.ok(quest, `任务不存在：${id}`);
  return quest;
}
function eventOf(id: string) {
  const event = campaign.events.find(entry => entry.id === id);
  assert.ok(event, `事件不存在：${id}`);
  return event;
}

function placeAt(h: Harness, map: string, x: number, y: number): void {
  h.director.holdTriggers();
  h.placeAtDestination({ map, x, y, facing: 'south' });
  h.director.releaseTriggers();
}

function activate(h: Harness, questId: string): void {
  h.session.questBook.forceAvailable(questId, true);
  assert.equal(h.session.accept(questId), true);
  h.session.questBook.forceAvailable(questId, false);
}

function activeEncounter(h: Harness, encounterId: string) {
  return h.session.storyWorld.activeEncounters.find(
    encounter => encounter.definitionId === encounterId || encounter.id.endsWith(`:${encounterId}`),
  );
}

async function triggerEncounter(h: Harness, eventId: string): Promise<void> {
  const event = eventOf(eventId);
  const place = event.place;
  assert.ok(place && place.type === 'fixed', `${eventId} 缺少固定落点`);
  placeAt(h, place.map, place.x, place.y);
  const entity = h.visibleEntities(place.map).find(entry => entry.id === `story-${eventId}`);
  assert.ok(entity, `${eventId} 缺少交互实体`);
  await interactWith(h, entity);
}

async function winEncounter(h: Harness, eventId: string): Promise<void> {
  const encounterId = `${eventId}-battle`;
  const encounter = activeEncounter(h, encounterId);
  assert.ok(encounter, `未激活遭遇战：${encounterId}`);
  for (const spawn of encounter.spawns) {
    h.session.enemyDefeated({
      id: `${encounter.id}:${spawn.id}`,
      enemyId: spawn.enemyId,
      map: encounter.map,
      x: spawn.x,
      y: spawn.y,
      respawn: false,
    });
  }
  await h.director.encounterResult(encounter.id, 'won', `test-win:${encounter.id}`);
  await h.settle();
}

async function loseEncounter(h: Harness, eventId: string): Promise<void> {
  const encounterId = `${eventId}-battle`;
  const encounter = activeEncounter(h, encounterId);
  assert.ok(encounter, `未激活遭遇战：${encounterId}`);
  await h.director.encounterResult(encounter.id, 'lost', `test-loss:${encounter.id}`);
  await h.settle();
}

const VISIBILITY_SEEDS: Readonly<Record<string, readonly string[]>> = {
  'quest-72': ['event-61'],
  'quest-229': ['event-210'],
  'quest-299': ['event-268'],
  'quest-303': ['event-282'],
  'quest-469': ['event-374'],
};

async function deliver(h: Harness, questId: string): Promise<void> {
  const seeds = VISIBILITY_SEEDS[questId];
  if (seeds?.length) {
    h.session.adoptRuntime({
      ...h.session.runtimeState,
      completedEvents: [...new Set([...h.session.runtimeState.completedEvents, ...seeds])],
    });
    h.director.runtime.restore(h.session.runtimeState);
  }
  const quest = questOf(questId);
  const place = quest.places?.ready;
  assert.ok(place && place.type === 'fixed', `${questId} 缺少固定交付点`);
  placeAt(h, place.map, place.x, place.y);
  const entity = findVisibleEntity(h, place.map, quest.delivery!, quest.deliveryCharacterId);
  await interactWith(h, entity);
}

function assertReward(h: Harness, questId: string): void {
  const quest = questOf(questId);
  const rewards = quest.rewards;
  assert.ok(rewards, `${questId} 应有奖励`);
  const classId = h.session.hero?.classId;
  const items = rewards.items
    .filter(entry => !entry.classIds || !classId || entry.classIds.includes(classId))
    .map(entry => ({ item: entry.item, quantity: entry.quantity }));
  assert.deepEqual(h.session.rewardReceiptFor(questId), {
    experience: rewards.experience,
    money: moneyGain(rewards.money),
    items,
  });
}

// ============================================================================
// 静态契约：43 条支线目标、完成方式、地点与完成台词
// ============================================================================

const SIDE_QUESTS = [
  'quest-37','quest-42','quest-66','quest-67','quest-69','quest-72','quest-73','quest-89','quest-92','quest-94',
  'quest-130','quest-132','quest-169','quest-170','quest-171','quest-173','quest-181','quest-222','quest-225','quest-227',
  'quest-228','quest-229','quest-231','quest-232','quest-278','quest-279','quest-280','quest-281','quest-282','quest-299',
  'quest-300','quest-303','quest-359','quest-361','quest-469','quest-470','quest-471','quest-475','quest-476','quest-477',
  'quest-478','quest-479','quest-483',
];

const STORY_SIDE_QUESTS = [
  'quest-67','quest-73','quest-169','quest-170','quest-171','quest-173','quest-181','quest-222','quest-225','quest-227',
  'quest-228','quest-229','quest-232','quest-278','quest-280','quest-281','quest-299','quest-300','quest-359','quest-361',
  'quest-469','quest-470','quest-471','quest-475','quest-476','quest-477','quest-478','quest-479','quest-483',
];

const ENCOUNTER_QUESTS: readonly { questId: string; eventId: string; autoComplete?: boolean; delivery?: boolean }[] = [
  { questId: 'quest-67', eventId: 'event-p7-q67-vein', delivery: true },
  { questId: 'quest-73', eventId: 'event-p7-q73-minecart', delivery: true },
  { questId: 'quest-169', eventId: 'event-p7-q169-bush', delivery: true },
  { questId: 'quest-170', eventId: 'event-p7-q170-corridor', delivery: true },
  { questId: 'quest-171', eventId: 'event-p7-q171-books', autoComplete: true },
  { questId: 'quest-173', eventId: 'event-p7-q173-daisies', delivery: true },
  { questId: 'quest-181', eventId: 'event-p7-q181-vial', delivery: true },
  { questId: 'quest-222', eventId: 'event-p7-q222-gate', delivery: true },
  { questId: 'quest-225', eventId: 'event-p7-q225-camp', delivery: true },
  { questId: 'quest-227', eventId: 'event-p7-q227-mouth', delivery: true },
  { questId: 'quest-228', eventId: 'event-p7-q228-flowers', delivery: true },
  { questId: 'quest-229', eventId: 'event-p7-q229-boxes', delivery: true },
  { questId: 'quest-232', eventId: 'event-p7-q232-spider', delivery: true },
  { questId: 'quest-278', eventId: 'event-p7-q278-mosquitoes', delivery: true },
  { questId: 'quest-280', eventId: 'event-p7-q280-cacti', delivery: true },
  { questId: 'quest-281', eventId: 'event-p7-q281-spiders', delivery: true },
  { questId: 'quest-299', eventId: 'event-p7-q299-hives', delivery: true },
  { questId: 'quest-300', eventId: 'event-p7-q300-bears', autoComplete: true },
  { questId: 'quest-303', eventId: 'event-p7-q303-materials', delivery: true },
  { questId: 'quest-359', eventId: 'event-p7-q359-grauple', delivery: true },
  { questId: 'quest-361', eventId: 'event-p7-q361-bats', delivery: true },
  { questId: 'quest-469', eventId: 'event-p7-q469-spiders', delivery: true },
  { questId: 'quest-470', eventId: 'event-p7-q470-mosquitoes', autoComplete: true },
  { questId: 'quest-475', eventId: 'event-p7-q475-snakes', delivery: true },
  { questId: 'quest-476', eventId: 'event-p7-q476-guards', delivery: true },
  { questId: 'quest-477', eventId: 'event-p7-q477-pass', delivery: true },
  { questId: 'quest-478', eventId: 'event-p7-q478-coup', delivery: true },
  { questId: 'quest-479', eventId: 'event-p7-q479-patrol', delivery: true },
  { questId: 'quest-483', eventId: 'event-p7-q483-maggots', delivery: true },
];

test('单次支线静态契约：43 条任务完成方式、目标数量、活动图与完成台词完整', () => {
  assert.equal(SIDE_QUESTS.length, 43);
  for (const questId of SIDE_QUESTS) {
    const quest = questOf(questId);
    assert.equal(typeof quest.completeText, 'string', `${questId} 保留原版完成台词`);
    assert.ok(quest.completeText!.length > 0, `${questId} 完成台词非空`);
    if (STORY_SIDE_QUESTS.includes(questId)) {
      assert.equal(quest.completion, 'story', `${questId} 应为 story 完成`);
      assert.deepEqual(quest.goals, [], `${questId} 应清空目标`);
      assert.deepEqual(quest.handoverItems, [], `${questId} 应清空交付物`);
    }
  }
  assert.equal(questOf('quest-37').goals[0]!.quantity, 1);
  assert.equal(questOf('quest-66').goals[0]!.quantity, 1);
  assert.equal(questOf('quest-69').goals[0]!.target, 'enemy-killer-werewolf-jack-1');
  assert.equal(questOf('quest-69').goals[0]!.quantity, 1);
  assert.equal(questOf('quest-72').goals[0]!.quantity, 1);
  assert.equal(questOf('quest-89').goals[0]!.quantity, 1);
  assert.equal(questOf('quest-92').goals[0]!.quantity, 2);
  assert.equal(questOf('quest-94').goals.find(goal => goal.id === 'objective')!.quantity, 1);
  assert.equal(questOf('quest-94').goals.find(goal => goal.id === 'objective-1')!.quantity, 2);
  assert.equal(questOf('quest-130').goals[0]!.target, 'enemy-demon-scriptures-1');
  assert.equal(questOf('quest-132').goals[0]!.target, 'enemy-legendary-silverwolf-1');
  assert.equal(questOf('quest-231').goals[0]!.quantity, 1);
  assert.equal(questOf('quest-279').goals[0]!.kind, 'defeat');
  assert.equal(questOf('quest-279').goals[0]!.target, 'enemy-iceshell-turtle-1');
  assert.equal(questOf('quest-279').goals[0]!.quantity, 1);
  assert.equal(questOf('quest-282').goals[0]!.quantity, 1);
  assert.equal(questOf('quest-282').goals[1]!.quantity, 1);
  assert.equal(questOf('quest-303').goals.length, 2);
  assert.equal(questOf('quest-303').goals[0]!.quantity, 3);
  assert.equal(questOf('quest-303').goals[1]!.quantity, 3);

  // 活动图错标修正与转场任务收束
  const activeMap = (questId: string): string => {
    const place = questOf(questId).places?.active;
    assert.ok(place, `${questId} 缺少活动地点`);
    if (place.type === 'fixed') return place.map;
    if (place.type === 'alternatives') {
      assert.ok(place.spots.length > 0);
      return place.spots[0]!.map;
    }
    throw new Error(`${questId} 缺少活动地图`);
  };
  assert.equal(activeMap('quest-37'), 'goblin-s-lair-3-82cc1474');
  assert.equal(activeMap('quest-92'), 'pendrik-northern-plains-e7377ecb');
  assert.equal(activeMap('quest-94'), 'south-pendrik-6312caf9');
  assert.equal(activeMap('quest-130'), 'steel-swamp-1-4b04cba4');
  assert.equal(activeMap('quest-132'), 'hwagan-canyon-3-3ce58aef');
  assert.equal(activeMap('quest-231'), 'oogle-habitat-1-f4a8baa3');
  assert.equal(activeMap('quest-279'), 'ice-fortress-cde704d5');
  assert.equal(activeMap('quest-282'), 'purification-cave-1-9fd1733b');

  // 浓雾村庄 6 条支线不提前剧透村庄真相
  for (const questId of ['quest-359', 'quest-361', 'quest-469', 'quest-470', 'quest-471', 'quest-483']) {
    const script = JSON.stringify(campaign.scripts[`offer:${questId}`]) + JSON.stringify(campaign.scripts[`complete:${questId}`]);
    assert.equal(script.includes('诅咒'), false, `${questId} 不可提前剧透村庄诅咒`);
    assert.equal(script.includes('走不出去'), false, `${questId} 不可提前剧透村庄真相`);
  }

  // 原生精英/短猎必掉
  const drops = JSON.parse(readFileSync(new URL('../public/content/drops.json', import.meta.url), 'utf8')) as {
    questItems: Record<string, { item: string; threshold: number }[]>;
  };
  const threshold = (enemyId: string, item: string) =>
    drops.questItems[enemyId]?.find(rule => rule.item === item)?.threshold;
  assert.equal(threshold('enemy-cave-mouse-1', 'cave-mice-meat'), 100);
  assert.equal(threshold('enemy-death-stalker-scorpion-1', 'gray-scorpion-s-tail'), 100);
  assert.equal(threshold('enemy-gray-scorpion-1', 'gray-scorpion-s-tail'), 100);
  assert.equal(threshold('enemy-red-winged-bat-1', 'bat-meat'), 100);
  assert.equal(threshold('enemy-mine-bats-1', 'bat-meat'), 100);
  assert.equal(threshold('enemy-rednosed-swamp-turtle-1', 'swamp-turtle-s-eggs'), 100);
  assert.equal(threshold('enemy-swamp-turtle-1', 'swamp-turtle-s-eggs'), 100);

  // 防双精英规则：任务进行中暂隐，结束后恢复
  const guarded: readonly [string, string, string][] = [
    ['quest-73', 'mine-undergrounds-b3-36207370', 'enemy-starving-maggots-1'],
    ['quest-169', 'training-dungeon-two', 'enemy-enraged-shrubber-1'],
    ['quest-171', 'closed-dungeon-2-563efc16', 'enemy-vicious-ghost-1'],
    ['quest-225', 'piolren-meadows-5-0f858895', 'enemy-jeff-the-wanted-criminal-1'],
    ['quest-232', 'western-deponin-9159ab84', 'enemy-poisonous-forest-spider-1'],
    ['quest-359', 'mist-forest-2-3df7a201', 'enemy-cannibal-grauple-1'],
    ['quest-478', 'beacon-hill-floor-2-62359518', 'enemy-lunatic-white-goblin-warrior-1'],
  ];
  for (const [questId, mapId, enemyId] of guarded) {
    const session = new Session(campaign);
    if (questId === 'quest-169') {
      session.applyStoryCommands([{ type: 'flag', flag: 'story:state:ch1-barricade-cleared', value: true }]);
    }
    session.questBook.forceProgress(questId, { status: 'active', cycle: 1, completedCycles: 0, goals: {} });
    assert.equal(session.isEnemyAvailable(mapId, enemyId), false, `${questId} 进行中应暂隐原生 ${enemyId}`);
    session.questBook.forceProgress(questId, { status: 'completed', cycle: 1, completedCycles: 1, goals: {} });
    assert.equal(session.isEnemyAvailable(mapId, enemyId), true, `${questId} 完成后应恢复原生 ${enemyId}`);
  }
});

test('单次支线静态契约：quest-280 遭遇战不含 quest-248 捕获目标', () => {
  const event = eventOf('event-p7-q280-cacti');
  const script = campaign.scripts[event.script]!;
  const spawns = script.nodes.flatMap(node =>
    node.exit.type === 'waitEncounter' ? node.exit.encounter.spawns.map(spawn => spawn.enemyId) : [],
  );
  assert.deepEqual([...new Set(spawns)], ['enemy-snow-cactus-1']);
  assert.equal(script.nodes.some(node =>
    node.exit.type === 'waitEncounter' && node.exit.encounter.spawns.some(spawn => spawn.enemyId === 'enemy-jagged-teeth-rats-1'),
  ), false, 'quest-280 遭遇战不得混入 quest-248 捕获目标');
});

// ============================================================================
// 动态 E2E：单场锁区遭遇战
// ============================================================================

for (const entry of ENCOUNTER_QUESTS) {
  test(`单次支线 E2E / ${entry.questId}：${entry.eventId} 胜后${entry.autoComplete ? '原地结清' : '交付结算'}`, async () => {
    const h = createStoryTestRuntime(content);
    try {
      activate(h, entry.questId);
      await triggerEncounter(h, entry.eventId);
      assert.ok(activeEncounter(h, `${entry.eventId}-battle`), `${entry.questId} 应进入锁定遭遇战`);
      await winEncounter(h, entry.eventId);

      if (entry.questId === 'quest-303') {
        assert.equal(h.session.status(entry.questId), 'ready');
        assert.ok(h.session.itemCount('gray-rat-fangs') >= 3);
        assert.ok(h.session.itemCount('bush-turtle-tears') >= 3);
      } else if (entry.autoComplete) {
        assert.equal(h.session.status(entry.questId), 'completed', `${entry.questId} 应在原地结清完成`);
        assert.equal(h.log.popups.filter(popup => popup.kind === 'complete' && popup.questId === entry.questId).length, 1);
        assertReward(h, entry.questId);
        const completeText = questOf(entry.questId).completeText!;
        assert.ok(h.log.dialogues.some(line => line.text === completeText), `${entry.questId} 原地结清应逐字播放完成台词`);
        assert.deepEqual(h.log.errors, []);
        return;
      } else {
        assert.equal(h.session.status(entry.questId), 'ready');
      }

      if (entry.delivery) {
        await deliver(h, entry.questId);
        assert.equal(h.session.status(entry.questId), 'completed');
        assert.equal(h.log.popups.filter(popup => popup.kind === 'complete' && popup.questId === entry.questId).length, 1);
        assertReward(h, entry.questId);
        const completeText = questOf(entry.questId).completeText!;
        assert.ok(h.log.dialogues.some(line => line.text === completeText), `${entry.questId} 交付应逐字播放完成台词`);
      }
      assert.deepEqual(h.log.errors, []);
    } finally {
      h.dispose();
    }
  });
}

test('单次支线 E2E / 遭遇战败退撤墙后可重新触发并完成（quest-67）', async () => {
  const h = createStoryTestRuntime(content);
  try {
    activate(h, 'quest-67');
    await triggerEncounter(h, 'event-p7-q67-vein');
    await loseEncounter(h, 'event-p7-q67-vein');
    assert.equal(h.session.status('quest-67'), 'active');
    assert.equal(activeEncounter(h, 'event-p7-q67-vein-battle'), undefined);
    await triggerEncounter(h, 'event-p7-q67-vein');
    await winEncounter(h, 'event-p7-q67-vein');
    assert.equal(h.session.status('quest-67'), 'ready');
    await deliver(h, 'quest-67');
    assert.equal(h.session.status('quest-67'), 'completed');
    assertReward(h, 'quest-67');
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});

test('单次支线 E2E / quest-42 击杀两名小队长后原地由副官结清', async () => {
  const h = createStoryTestRuntime(content);
  try {
    activate(h, 'quest-42');
    for (let index = 0; index < 2; index++) {
      h.session.enemyDefeated({
        id: `arnen-leader-${index}`,
        enemyId: 'enemy-arnen-guard-leader-2',
        map: 'inside-arnen-castle01-8b6ce276',
        x: 104 + index * 460,
        y: 520 - index * 384,
        respawn: false,
      });
    }
    await h.settle();
    assert.equal(h.session.status('quest-42'), 'completed');
    assert.equal(h.log.popups.filter(popup => popup.kind === 'complete' && popup.questId === 'quest-42').length, 1);
    assertReward(h, 'quest-42');
    assert.ok(h.log.dialogues.some(line => line.text === questOf('quest-42').completeText));
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});

test('单次支线 E2E / quest-471 女妖遭遇战后保留 tease/deny 双分支与完成台词', async () => {
  const h = createStoryTestRuntime(content);
  try {
    activate(h, 'quest-471');
    await triggerEncounter(h, 'event-p7-q471-succubus');
    await winEncounter(h, 'event-p7-q471-succubus');
    assert.equal(h.session.status('quest-471'), 'ready');
    h.queueChoices('tease');
    await deliver(h, 'quest-471');
    assert.equal(h.session.status('quest-471'), 'completed');
    assert.equal(h.session.storyWorld.choice('quest-471-complete'), 'tease');
    assert.equal(h.session.storyWorld.hasFlag('quest-471-teased-helen'), true);
    assertReward(h, 'quest-471');
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});

// ============================================================================
// 动态 E2E：短猎与残血活捉
// ============================================================================

const ITEM_HUNTS: readonly [string, string, number][] = [
  ['quest-37', 'cave-mice-meat', 1],
  ['quest-66', 'gray-scorpion-s-tail', 1],
  ['quest-72', 'bat-meat', 1],
  ['quest-89', 'swamp-turtle-s-eggs', 1],
];

for (const [questId, item, quantity] of ITEM_HUNTS) {
  test(`单次支线 E2E / ${questId}：${item}×${quantity} 交付结算`, async () => {
    const h = createStoryTestRuntime(content);
    try {
      activate(h, questId);
      h.session.applyStoryCommands([{ type: 'item-give', item, quantity }]);
      h.session.refresh();
      assert.equal(h.session.status(questId), 'ready');
      await deliver(h, questId);
      assert.equal(h.session.status(questId), 'completed');
      assert.equal(h.session.itemCount(item), 0);
      assertReward(h, questId);
      assert.ok(h.log.dialogues.some(line => line.text === questOf(questId).completeText));
      assert.deepEqual(h.log.errors, []);
    } finally {
      h.dispose();
    }
  });
}

const DEFEAT_HUNTS: readonly [string, string, number][] = [
  ['quest-69', 'enemy-killer-werewolf-jack-1', 1],
  ['quest-130', 'enemy-demon-scriptures-1', 1],
  ['quest-132', 'enemy-legendary-silverwolf-1', 1],
  ['quest-279', 'enemy-iceshell-turtle-1', 1],
];

for (const [questId, enemyId, quantity] of DEFEAT_HUNTS) {
  test(`单次支线 E2E / ${questId}：击倒 ${enemyId}×${quantity} 交付结算`, async () => {
    const h = createStoryTestRuntime(content);
    try {
      activate(h, questId);
      const place = questOf(questId).places?.active;
      assert.ok(place, `${questId} 缺少活动地点`);
      const mapId = place.type === 'fixed'
        ? place.map
        : place.type === 'alternatives'
          ? place.spots[0]!.map
          : '';
      assert.ok(mapId, `${questId} 缺少活动地图`);
      for (let index = 0; index < quantity; index++) {
        h.session.enemyDefeated({
          id: `${questId}-${index}`,
          enemyId,
          map: mapId,
          x: 40,
          y: 40,
          respawn: false,
        });
      }
      await h.settle();
      assert.equal(h.session.status(questId), 'ready');
      await deliver(h, questId);
      assert.equal(h.session.status(questId), 'completed');
      assertReward(h, questId);
      assert.ok(h.log.dialogues.some(line => line.text === questOf(questId).completeText));
      assert.deepEqual(h.log.errors, []);
    } finally {
      h.dispose();
    }
  });
}

test('单次支线 E2E / quest-92 与 quest-94 保留残血活捉并收敛数量', () => {
  const q92 = questOf('quest-92');
  assert.equal(q92.targetChanges?.length, 1);
  assert.equal(q92.targetChanges?.[0]?.enemyId, 'enemy-trained-battle-turtle-1');
  const q94 = questOf('quest-94');
  assert.equal(q94.targetChanges?.length, 2);
  assert.deepEqual(q94.targetChanges?.map(change => change.enemyId).sort(), [
    'enemy-black-rattlesnake-1',
    'enemy-red-flower-cactus-1',
  ]);
  const q231 = questOf('quest-231');
  assert.equal(q231.targetChanges?.length, 1);
  const q282 = questOf('quest-282');
  assert.deepEqual(q282.targetChanges?.map(change => change.enemyId).sort(), [
    'enemy-dew-eating-maggots-1',
    'enemy-white-striped-bat-1',
  ]);
});

test('单次支线静态契约：任务链脚本与融合器 offer 台词同步', () => {
  const dialogueText = (scriptId: string) =>
    campaign.scripts[scriptId]!.nodes.flatMap(node =>
      node.presentation.flatMap(action => action.type === 'dialogue' ? [action.text] : []),
    );
  assert.ok(dialogueText('next:quest-93:quest-94').some(text => text.includes('一条黑色响尾蛇')));
  assert.ok(dialogueText('next:quest-94:quest-95').some(text => text.includes('按约定把霍斯的农具给你')));
  assert.ok(dialogueText('next:quest-172:quest-173').some(text => text.includes('白雏菊')));
  assert.ok(dialogueText('next:quest-173:quest-174').some(text => text.includes('雏菊束')));
  assert.ok(dialogueText('next:quest-230:quest-232').some(text => text.includes('猛毒丛林蜘蛛')));
  assert.ok(dialogueText('next:quest-280:quest-281').some(text => text.includes('冰霜毒针蜘蛛')));
  assert.ok(dialogueText('next:quest-236:quest-300').some(text => text.includes('两头凶恶的熊')));
  assert.ok(dialogueText('next:quest-302:quest-303').some(text => text.includes('各三份')));
  assert.ok(dialogueText('offer:quest-353').some(text => text.includes('黑暗教团的仓库') && text.includes('5 个铁块')));
  assert.ok(dialogueText('offer:quest-366').some(text => text.includes('不完整生命体的鞭毛')));
});

test('单次支线 E2E / quest-94 活捉一条黑响尾蛇与两株红花仙人掌后衔接 next:quest-94:quest-95', async () => {
  const h = createStoryTestRuntime(content);
  try {
    activate(h, 'quest-94');
    const quest = questOf('quest-94');
    const first = quest.targetChanges!.find(change => change.enemyId === 'enemy-black-rattlesnake-1')!;
    const second = quest.targetChanges!.find(change => change.enemyId === 'enemy-red-flower-cactus-1')!;
    const mapId = 'south-pendrik-6312caf9';
    placeAt(h, mapId, 120, 280);
    h.session.weakenQuestTarget(first.enemyId, { id: 'rattlesnake-0', map: mapId, x: 120, y: 280 });
    let target = h.session.storyWorld.projectEntities(mapId, []).find(entity => entity.id === 'quest-target:rattlesnake-0');
    assert.ok(target);
    h.session.interact(target.actor, target.id, target.characterId);
    for (let index = 0; index < 2; index++) {
      h.session.weakenQuestTarget(second.enemyId, { id: `cactus-${index}`, map: mapId, x: 168, y: 152 });
      target = h.session.storyWorld.projectEntities(mapId, []).find(entity => entity.id === `quest-target:cactus-${index}`);
      assert.ok(target);
      h.session.interact(target.actor, target.id, target.characterId);
    }
    assert.equal(h.session.status('quest-94'), 'ready');
    await deliver(h, 'quest-94');
    assert.equal(h.session.status('quest-94'), 'completed');
    assert.equal(h.session.status('quest-95'), 'ready');
    assertReward(h, 'quest-94');
    assert.ok(h.log.dialogues.some(line => line.text === questOf('quest-94').completeText));
    assert.ok(h.log.dialogues.some(line => line.text.includes('按约定把霍斯的农具给你')));
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});
