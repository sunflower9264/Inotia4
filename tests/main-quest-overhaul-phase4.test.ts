import assert from 'node:assert/strict';
import test from 'node:test';
import type { QuestCommand } from '../src/domain/quest-book.ts';
import type { StoryNode, StoryScript } from '../src/domain/story-graph.ts';
import { flattenStoryActions } from '../src/domain/story-script.ts';
import { loadOfficialQuestContent } from './support/quest-content.ts';

const content = loadOfficialQuestContent();
const campaign = content.campaign;

function scriptOf(id: string): StoryScript {
  const script = campaign.scripts[id];
  assert.ok(script, `缺少脚本：${id}`);
  return script;
}

function nodeOf(scriptId: string, nodeId: string): StoryNode {
  const node = scriptOf(scriptId).nodes.find(entry => entry.id === nodeId);
  assert.ok(node, `缺少脚本节点：${scriptId}/${nodeId}`);
  return node;
}

function dialogueTexts(id: string): string[] {
  return scriptOf(id).nodes.flatMap(node => flattenStoryActions(node.presentation))
    .flatMap(action => action.type === 'dialogue' ? [action.text] : []);
}

function questCommands(id: string): QuestCommand[] {
  return scriptOf(id).nodes.flatMap(node =>
    node.commands.flatMap(command => command.type === 'quest' ? [command.command] : []));
}

test('Phase 4 静态内容：遭遇对白、交付台词与错字修正保持', () => {
  const dialogueChecks: [string, string][] = [
    ['event-p4-q274-camp', '你收起了火药和信号爆竹'],
    ['complete:quest-285', '解除防御的魔法快结束了'],
    ['event-p4-q289-spider', '你取回了备用齿轮'],
    ['complete:quest-289', '慢工出细活'],
    ['event-p4-q294-greedy', '你取回了魔力之核'],
    ['complete:quest-294', '咳咳咳...回来了'],
    ['event-p4-q307-ghostfire', '你得到了火之结晶'],
    ['event-p4-q307-wolves', '还差火之结晶'],
    ['event-p4-q311-cup', '去失忆之屋'],
    ['event-p4-q314-bear', '周围空无一人'],
    ['event-p4-q317-wood', '这根木心实'],
    ['complete:quest-317', '这些就差不多了'],
  ];
  for (const [scriptId, text] of dialogueChecks) {
    assert.ok(dialogueTexts(scriptId).some(line => line.includes(text)),
      `${scriptId} 缺少对白「${text}」`);
  }

  const readyChecks: [string, string][] = [
    ['event-p4-q274-camp', 'quest-274'],
    ['event-p4-q289-spider', 'quest-289'],
    ['event-p4-q294-greedy', 'quest-294'],
    ['event-p4-q307-ghostfire', 'quest-307'],
    ['event-p4-q307-wolves', 'quest-307'],
    ['event-p4-q311-cup', 'quest-311'],
    ['event-p4-q311-fragments', 'quest-311'],
    ['event-p4-q314-bear', 'quest-314'],
    ['event-p4-q317-bridge', 'quest-317'],
  ];
  for (const [scriptId, questId] of readyChecks) {
    assert.ok(questCommands(scriptId).some(command => command.type === 'script-ready' && command.quest === questId),
      `${scriptId} 应在胜利后把 ${questId} 推进为 ready`);
  }

  for (const scriptId of ['event-p4-q311-cup', 'event-p4-q311-fragments', 'complete:quest-311']) {
    assert.ok(!dialogueTexts(scriptId).some(text => text.includes('忘却之屋')),
      `${scriptId} 不应再出现「忘却之屋」错字`);
  }
});

test('Phase 4 静态内容：quest-285 机关室两波护法战首波胜后才开启第二波', () => {
  const first = nodeOf('event-p4-q285-guard', 'scene-1').exit;
  assert.equal(first.type, 'waitEncounter');
  if (first.type !== 'waitEncounter') return;
  assert.equal(first.encounter.id, 'event-p4-q285-guard-wave1');
  assert.equal(first.outcomes.won.node, 'wave-broken');
  assert.equal(first.outcomes.lost.node, 'battle-lost');

  const second = nodeOf('event-p4-q285-guard', 'wave-broken').exit;
  assert.equal(second.type, 'waitEncounter');
  if (second.type !== 'waitEncounter') return;
  assert.equal(second.encounter.id, 'event-p4-q285-guard-wave2');
  assert.equal(second.outcomes.won.node, 'battle-won');
  assert.equal(second.outcomes.lost.node, 'battle-lost');

  assert.deepEqual(nodeOf('event-p4-q285-guard', 'battle-won').commands, [
    { type: 'flag', flag: 'p4-q285-guard-cleared', value: true },
    { type: 'quest', command: { type: 'script-ready', quest: 'quest-285' } },
  ]);
  assert.equal(nodeOf('event-p4-q285-guard', 'battle-lost').exit.type, 'end');
});