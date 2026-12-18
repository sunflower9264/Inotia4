import assert from 'node:assert/strict';
import test from 'node:test';
import { moneyGain } from '../src/domain/economy.ts';
import type { DialogueAction } from '../src/domain/content.ts';
import { storyExitTargets, type StoryNode } from '../src/domain/story-graph.ts';
import { createStoryTestRuntime, loadOfficialQuestContent } from './support/story-test-runtime.ts';
import { findVisibleEntity, verifyNoDoubleCompleteAndSaveRoundtrip, type QuestHarness as Harness } from './support/quest-content-helpers.ts';
import {
  COMPLETE_TEXT_WIRING,
  completionNodesFor,
  walkPresentation,
} from '../tools/complete-text-wiring.ts';
import {
  computeScriptNodeFadeEntry,
  expectedNarrationPresentation,
} from '../tools/migrate-lit-narration.ts';

const content = loadOfficialQuestContent();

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

  const giver = findVisibleEntity(h, place.map, quest.giver!, quest.giverCharacterId);
  await h.director.interact(giver, content.world.actors[giver.actor]!);
  await h.settle();
  h.session.questBook.forceAvailable(questId, false);
  return giver;
}


async function winSideEncounter(h: Harness, eventId: string) {
  const event = content.campaign.events.find(entry => entry.id === eventId);
  assert.ok(event, `缺少剧情事件：${eventId}`);
  const place = event.place;
  assert.ok(place && place.type === 'fixed', `${eventId} 缺少固定落点`);
  openAt(h, place.map, place.x, place.y);
  const marker = h.visibleEntities(place.map).find(entry => entry.id === `story-${eventId}`);
  assert.ok(marker, `${eventId} 缺少交互实体`);
  await h.director.interact(marker, content.world.actors[marker.actor]!);
  await h.settle();
  const encounterId = `${eventId}-battle`;
  const encounter = h.session.storyWorld.activeEncounters.find(
    entry => entry.definitionId === encounterId || entry.id.endsWith(`:${encounterId}`),
  );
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

test('Batch 5 / 暗精灵之剑四连：托付、寻剑、修复、归还与奖励收据', async () => {
  const h = createStoryTestRuntime(content);
  try {
    const drowMap = fixedPlace('quest-301', 'available').map;
    const forestMap = fixedPlace('quest-301', 'ready').map;

    h.director.holdTriggers();
    h.session.questBook.forceAvailable('quest-301', true);
    const drowPlace = fixedPlace('quest-301', 'available');
    h.placeAtDestination({ map: drowPlace.map, x: drowPlace.x, y: drowPlace.y, facing: 'south' });
    h.director.releaseTriggers();

    const drow = findVisibleEntity(h, drowMap, 'drow-warrior-3c7a1bd4', 'npc-443');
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
    const fey = findVisibleEntity(h, forestMap, 'fey-leader-434', 'npc-434');
    await h.director.interact(fey, content.world.actors[fey.actor]!);
    await h.settle();

    assert.equal(h.session.status('quest-301'), 'completed');
    assert.equal(h.session.status('quest-302'), 'active');
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('暗精灵之剑')));
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('找到了就拿来给我看看吧')));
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
    const drowAgain = findVisibleEntity(h, drowMap, 'drow-warrior-3c7a1bd4', 'npc-443');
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
    const h = createStoryTestRuntime(content);
    try {
      const place = fixedPlace('quest-471', 'available');
      const helen = await acceptThroughOffer(h, 'quest-471');

      assert.equal(h.session.status('quest-471'), 'active');
      assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('为了村子的和平')));
      assert.equal(h.log.popups.filter(p => p.kind === 'start' && p.questId === 'quest-471').length, 1);

      await winSideEncounter(h, 'event-p7-q471-succubus');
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
  const h = createStoryTestRuntime(content);
  try {
    const place = fixedPlace('quest-278', 'available');
    const melibael = await acceptThroughOffer(h, 'quest-278');

    assert.equal(h.session.status('quest-278'), 'active');
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('七天没让我睡个好觉')));
    assert.equal(h.log.popups.filter(p => p.kind === 'start' && p.questId === 'quest-278').length, 1);

    await winSideEncounter(h, 'event-p7-q278-mosquitoes');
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
  const h = createStoryTestRuntime(content);
  try {
    const place = fixedPlace('quest-66', 'available');
    const sasha = await acceptThroughOffer(h, 'quest-66');

    assert.equal(h.session.status('quest-66'), 'active');
    assert.ok(h.log.dialogues.some(dialogue => dialogue.text.includes('美容秘方')));
    assert.equal(h.log.popups.filter(p => p.kind === 'start' && p.questId === 'quest-66').length, 1);

    h.session.applyStoryCommands([{ type: 'item-give', item: 'gray-scorpion-s-tail', quantity: 1 }]);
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

function dialoguesWithText(node: StoryNode, text: string): DialogueAction[] {
  const found: DialogueAction[] = [];
  walkPresentation(node.presentation, action => {
    if (action.type === 'dialogue' && action.text === text) found.push(action);
  });
  return found;
}

function reachesQuestCompletion(scriptId: string, nodeId: string, questId: string): boolean {
  const seen = new Set<string>();
  const stack = [{ script: scriptId, node: nodeId }];
  while (stack.length) {
    const cursor = stack.pop()!;
    const key = `${cursor.script}/${cursor.node}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const node = content.campaign.scripts[cursor.script]?.nodes.find(candidate => candidate.id === cursor.node);
    if (!node) continue;
    const completes = node.commands.some(command =>
      command.type === 'quest'
      && (command.command.type === 'complete' || command.command.type === 'script-complete')
      && command.command.quest === questId);
    if (completes) return true;
    for (const target of storyExitTargets(node.exit)) stack.push(target);
  }
  return false;
}

function hasWiredCompleteText(questId: string, text: string): boolean {
  return Object.entries(content.campaign.scripts).some(([scriptId, script]) =>
    script.nodes.some(node =>
      dialoguesWithText(node, text).length > 0 && reachesQuestCompletion(scriptId, node.id, questId)));
}

const KEEP_MODES = new Set(['keep-npc', 'keep-narration'] as const);

test('Batch 5 / 全量完成演出结构：清单里的完成台词按 NPC 对白或系统旁白接入结算前', () => {
  let npcQuests = 0;
  let narrationQuests = 0;

  for (const [questId, entry] of Object.entries(COMPLETE_TEXT_WIRING)) {
    if (!KEEP_MODES.has(entry.mode as 'keep-npc' | 'keep-narration')) continue;
    const quest = questOf(questId);
    assert.equal(typeof quest.completeText, 'string', `${questId} 分类为 ${entry.mode}，必须保留 completeText`);
    const text = quest.completeText!;

    const targets = completionNodesFor(content.campaign, questId);
    assert.ok(targets.length > 0, `${questId} 分类为 ${entry.mode}，但找不到完成命令节点`);
    for (const target of targets) {
      const matches = dialoguesWithText(target.node, text);
      assert.ok(
        matches.length > 0,
        `${questId} 的完成台词必须出现在结算命令所在节点 ${target.script}/${target.node.id} 的表现里`,
      );
      for (const action of matches) {
        if (entry.mode === 'keep-npc') {
          assert.notEqual(action.speaker, '', `${questId} 的 NPC 对白必须有说话人`);
          assert.ok(action.actor, `${questId} 的 NPC 对白必须有演员`);
          assert.equal(action.presentation, undefined, `${questId} 的 NPC 对白不能使用旁白模式`);
        } else {
          const script = content.campaign.scripts[target.script]!;
          const starts = [...(computeScriptNodeFadeEntry(target.script, script).get(target.node.id) ?? [false])];
          let faded = starts.length > 0 && starts.every(Boolean);
          for (const step of target.node.presentation) {
            if (step === action) break;
            if (step.type === 'fade') faded = step.opacity > 0;
          }
          const expected = expectedNarrationPresentation(faded, action.text);
          assert.equal(action.speaker, '', `${questId} 的旁白不显示说话人`);
          assert.equal(action.actor, null, `${questId} 的旁白不绑定演员`);
          assert.equal(action.portrait, null, `${questId} 的旁白不显示头像`);
          assert.equal(action.presentation, expected, `${questId} 必须按幕布状态标记为 ${expected}`);
        }
      }
    }
    if (entry.mode === 'keep-npc') npcQuests++;
    else narrationQuests++;
  }

  const npcEntries = Object.values(COMPLETE_TEXT_WIRING).filter(entry => entry.mode === 'keep-npc').length;
  const narrationEntries = Object.values(COMPLETE_TEXT_WIRING).filter(entry => entry.mode === 'keep-narration').length;
  assert.equal(npcQuests, npcEntries, '每条 keep-npc 都必须完成接入');
  assert.equal(narrationQuests, narrationEntries, '每条 keep-narration 都必须完成接入');
  assert.ok(npcQuests > 0 && narrationQuests > 0, 'NPC 对白和系统旁白都应有样例');
});

test('Batch 5 / 删除类完成台词不再留在任务对象里，保留类必须逐字出现在结算路径上', () => {
  for (const [questId, entry] of Object.entries(COMPLETE_TEXT_WIRING)) {
    if (!entry.mode.startsWith('drop-')) continue;
    const quest = questOf(questId);
    assert.equal(
      Object.prototype.hasOwnProperty.call(quest, 'completeText'),
      false,
      `${questId} 分类为 ${entry.mode}，必须删除 completeText 键`,
    );
  }

  for (const quest of content.campaign.quests) {
    if (quest.completeText === undefined) continue;
    assert.ok(
      hasWiredCompleteText(quest.id, quest.completeText),
      `${quest.id} 保留了 completeText，但没有逐字出现在通往结算的路径上`,
    );
  }
});
