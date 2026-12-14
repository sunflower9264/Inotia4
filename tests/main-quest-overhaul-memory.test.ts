import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { moneyGain } from '../src/domain/economy.ts';
import {
  findVisibleEntity,
  interactWith,
  type QuestHarness,
} from './support/quest-content-helpers.ts';
import { createStoryTestRuntime, loadOfficialQuestContent } from './support/story-test-runtime.ts';

const content = loadOfficialQuestContent();

const EXPECTED_KILL_COUNTS: Record<string, number[]> = {
  'quest-374': [3, 2, 3],
  'quest-377': [2, 3, 3],
  'quest-380': [3, 3, 3],
  'quest-392': [2, 3, 3],
  'quest-395': [2, 2, 4],
  'quest-398': [3, 3, 2],
  'quest-418': [3, 3, 2],
  'quest-421': [3, 2, 3],
  'quest-424': [3, 3, 2],
  'quest-435': [3, 2, 4],
  'quest-438': [3, 2, 3],
  'quest-441': [3, 3, 2],
  'quest-482': [4, 4],
};
const EXPECTED_PIECE_COUNTS: Record<string, number> = {
  'quest-373': 4, 'quest-376': 4, 'quest-379': 4,
  'quest-391': 5, 'quest-394': 4, 'quest-397': 5,
  'quest-417': 4, 'quest-420': 5, 'quest-423': 5,
  'quest-434': 5, 'quest-437': 4, 'quest-440': 5,
};

test('记忆迷宫 25 个任务目标数量与描述已按方案收束', () => {
  for (const [questId, counts] of Object.entries(EXPECTED_KILL_COUNTS)) {
    const quest = content.campaign.quests.find(entry => entry.id === questId)!;
    assert.deepEqual(quest.goals.map(goal => goal.quantity), counts, `${questId} 目标数量不符`);
  }
  for (const [questId, quantity] of Object.entries(EXPECTED_PIECE_COUNTS)) {
    const quest = content.campaign.quests.find(entry => entry.id === questId)!;
    assert.equal(quest.goals[0]!.quantity, quantity, `${questId} 碎片数量不符`);
    assert.equal(quest.handoverItems?.[0]?.quantity, quantity, `${questId} 交付数量不符`);
  }
  const q377 = content.campaign.quests.find(entry => entry.id === 'quest-377')!;
  assert.doesNotMatch(q377.description, /贝勒赛|背了赛/);
  assert.match(q377.description, /贝勒塞/);
  const q374 = content.campaign.quests.find(entry => entry.id === 'quest-374')!;
  assert.doesNotMatch(q374.description, /奸邪/);
  assert.equal(content.campaign.quests.find(entry => entry.id === 'quest-372')!.goals[0]!.label, '变异的丧尸');
  const q482 = content.campaign.quests.find(entry => entry.id === 'quest-482')!;
  assert.doesNotMatch(q482.description, /各消灭/);
});

test('记忆迷宫入口与祭坛对白修正错字并加入氛围旁白与凯恩回应', () => {
  const entryLineChecks: [string, string][] = [
    ['event-465', '月狼'],
    ['event-492', '暗精灵战士与魔法师的亡灵'],
    ['event-511', '精灵战士的亡灵'],
    ['event-510', '试炼之洞'],
  ];
  for (const [eventId, text] of entryLineChecks) {
    const lines = content.campaign.scripts[eventId]!.nodes.find(node => node.id === 'scene-1')!
      .presentation.filter(action => action.type === 'dialogue').map(action => action.text).join('\n');
    assert.ok(lines.includes(text), `${eventId} 入口台词缺少 ${text}`);
    assert.doesNotMatch(lines, /15只|30个|记忆之坛子|월랑|贝勒赛|背了赛/);
  }
  for (const eventId of ['event-459', 'event-460', 'event-461', 'event-482', 'event-483', 'event-484', 'event-500', 'event-501', 'event-502', 'event-519', 'event-520', 'event-521']) {
    const script = content.campaign.scripts[eventId];
    assert.ok(script, `${eventId} 缺少祭坛脚本`);
    const scene7 = script.nodes.find(node => node.id === 'scene-7');
    assert.ok(scene7, `${eventId} 缺少 scene-7 祭坛过场`);
    const dialogues = scene7.presentation.filter(action => action.type === 'dialogue');
    assert.ok(dialogues.some(action => action.presentation === 'narration'), `${eventId} 缺少祭坛氛围旁白`);
    assert.ok(dialogues.some(action => action.speaker === '凯恩'), `${eventId} 缺少凯恩回应`);
    assert.ok(dialogues.some(action => action.speaker !== '凯恩' && action.presentation !== 'narration'), `${eventId} 缺少 Boss 原台词`);
  }
  const event459Speaker = content.campaign.scripts['event-459']!.nodes.find(node => node.id === 'scene-7')!
    .presentation.filter(action => action.type === 'dialogue').map(action => action.speaker);
  assert.ok(event459Speaker.includes('变异的丧尸'));
  assert.equal(event459Speaker.includes('变异的丧失'), false);
  const finalLines = content.campaign.scripts['event-537']!.nodes.find(node => node.id === 'scene-1')!
    .presentation.filter(action => action.type === 'dialogue').map(action => action.text).join('\n');
  assert.ok(finalLines.includes('看来你是准备好了'));
  assert.ok(finalLines.includes('各$R4只$B'));
  assert.doesNotMatch(finalLines, /准备好了你/);
});

test('记忆碎片掉落源保持可用：1/3 层必掉阈值 100，2/4 层补保底掉落且地图采集点仍在', () => {
  const dropsRaw = JSON.parse(readFileSync(new URL('../public/content/drops.json', import.meta.url), 'utf8')) as {
    questItems: Record<string, { item: string; threshold: number }[]>;
  };
  for (const item of ['memory-pieces', 'memory-pieces-2', 'memory-pieces-3', 'memory-pieces-7', 'memory-pieces-8', 'memory-pieces-9']) {
    const holders = Object.values(dropsRaw.questItems).flat().filter(rule => rule.item === item);
    assert.ok(holders.length >= 3, `${item} 至少三类原生怪可掉`);
    assert.ok(holders.every(rule => rule.threshold === 100), `${item} 应设为 100% 必掉`);
  }
  for (const item of ['memory-pieces-4', 'memory-pieces-5', 'memory-pieces-6', 'memory-pieces-10', 'memory-pieces-11', 'memory-pieces-12']) {
    const holders = Object.values(dropsRaw.questItems).flat().filter(rule => rule.item === item);
    assert.ok(holders.length >= 3, `${item} 应补充保底掉落`);
    assert.ok(holders.every(rule => rule.threshold === 100), `${item} 保底掉率应为 100%`);
  }
  const expectedSpawnItems = ['memory-pieces-4', 'memory-pieces-5', 'memory-pieces-6', 'memory-pieces-10', 'memory-pieces-11', 'memory-pieces-12'];
  for (const item of expectedSpawnItems) {
    const spawnCount = [...content.maps.values()].reduce((total, map) =>
      total + (map.questItemSpawns ?? []).filter(spawn => spawn.item === item).length, 0);
    assert.ok(spawnCount >= 9, `${item} 地图原生采集点应保留`);
  }
});

function placeAt(h: QuestHarness, map: string, x: number, y: number): void {
  h.director.holdTriggers();
  h.placeAtDestination({ map, x, y, facing: 'south' });
  h.director.releaseTriggers();
}

function activate(h: QuestHarness, questId: string): void {
  h.session.questBook.forceAvailable(questId, true);
  assert.equal(h.session.accept(questId), true);
  h.session.questBook.forceAvailable(questId, false);
}

test('Phase 5 / 灵界记忆：清怪与碎片达标后在记忆之坛结算并唤醒变异的丧尸', async () => {
  const h = createStoryTestRuntime(content);
  try {
    activate(h, 'quest-374');
    activate(h, 'quest-373');
    activate(h, 'quest-372');
    for (const [enemyId, count] of [
      ['enemy-wicked-creature-1', 3],
      ['enemy-dark-death-taker-1', 2],
      ['enemy-drifting-ghost-1', 3],
    ] as const) {
      for (let index = 0; index < count; index++) {
        h.session.enemyDefeated({ id: `q374-${enemyId}-${index}`, enemyId, map: 'eternal-world-1-e47b51f2', x: 56, y: 232, respawn: false });
      }
    }
    assert.equal(h.session.status('quest-374'), 'ready');
    h.session.applyStoryCommands([{ type: 'item-give', item: 'memory-pieces', quantity: 4 }]);
    h.session.refresh();
    assert.equal(h.session.status('quest-373'), 'ready');

    const map = 'eternal-world-3-9676ac48';
    placeAt(h, map, 232, 120);
    const altar = findVisibleEntity(h, map, 'sealed-altar-40c37439');
    await interactWith(h, altar);
    assert.equal(h.session.status('quest-374'), 'completed');
    assert.equal(h.session.status('quest-373'), 'completed');
    const enc = h.session.storyWorld.activeEncounters.find(item => item.definitionId === 'event-459-battle' || item.id.endsWith(':event-459-battle'));
    assert.ok(enc, '祭坛应拉起原版 Boss 战');
    for (const spawn of enc.spawns) {
      h.session.enemyDefeated({ id: `${enc.id}:${spawn.id}`, enemyId: spawn.enemyId, map: enc.map, x: spawn.x, y: spawn.y, respawn: false });
    }
    await h.director.encounterResult(enc.id, 'won', `test-win:${enc.id}`);
    await h.settle();
    assert.equal(h.session.status('quest-372'), 'ready');
    assert.ok(h.log.dialogues.some(dialogue => dialogue.speaker === '变异的丧尸'));
    assert.ok(h.log.dialogues.some(dialogue => dialogue.speaker === '凯恩' && dialogue.text.includes('出来吧')));
    assert.deepEqual(h.session.rewardReceiptFor('quest-374'), { experience: 0, money: moneyGain(755), items: [] });
    assert.deepEqual(h.session.rewardReceiptFor('quest-373'), { experience: 0, money: moneyGain(755), items: [] });
    assert.deepEqual(h.log.errors, []);
  } finally { h.dispose(); }
});
