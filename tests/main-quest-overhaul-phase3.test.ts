import assert from 'node:assert/strict';
import test from 'node:test';
import type { QuestCommand } from '../src/domain/quest-book.ts';
import type { StoryScript } from '../src/domain/story-graph.ts';
import { flattenStoryActions } from '../src/domain/story-script.ts';
import { loadOfficialQuestContent } from './support/quest-content.ts';

const content = loadOfficialQuestContent();
const campaign = content.campaign;

function questOf(id: string) {
  const quest = campaign.quests.find(entry => entry.id === id);
  assert.ok(quest, `缺少任务：${id}`);
  return quest;
}

function scriptOf(id: string): StoryScript {
  const script = campaign.scripts[id];
  assert.ok(script, `缺少脚本：${id}`);
  return script;
}

function dialogueTexts(id: string): string[] {
  return scriptOf(id).nodes.flatMap(node => flattenStoryActions(node.presentation))
    .flatMap(action => action.type === 'dialogue' ? [action.text] : []);
}

function questCommands(id: string): QuestCommand[] {
  return scriptOf(id).nodes.flatMap(node =>
    node.commands.flatMap(command => command.type === 'quest' ? [command.command] : []));
}

test('Phase 3 静态内容：遭遇对白、交付台词与脚本结算命令保持', () => {
  const dialogueChecks: [string, string][] = [
    ['event-p3-q215-marsh', '三样东西都在这片'],
    ['next:quest-215:quest-216', '我先处理这三味药材'],
    ['next:quest-215:quest-216', '眼球怪女王的魔力袋'],
    ['event-p3-q237-bats', '蝙蝠醒了。别靠近。'],
    ['event-p3-q238-stone', '都解决了。再去触碰结界石吧。'],
    ['event-p3-q241-elite', '枷锁断了'],
    ['event-p3-q243-snakes', '还差艾特林的结晶'],
    ['event-p3-q243-etherin', '还差雪毒蛇的牙齿'],
    ['event-p3-q245-wasphive', '获得了新鲜蜂蜜'],
    ['event-p3-q246-turtle', '冰元素结晶'],
    ['event-p3-q249-werewolf', '干麦垛'],
    ['complete:quest-248', '咳咳咳，都弄来了'],
    ['complete:quest-261', '谢谢你~他们可以安息了'],
  ];
  for (const [scriptId, text] of dialogueChecks) {
    assert.ok(dialogueTexts(scriptId).some(line => line.includes(text)),
      `${scriptId} 缺少对白「${text}」`);
  }

  const readyScripts: [string, string][] = [
    ['event-p3-q215-marsh', 'quest-215'],
    ['event-p3-q237-bats', 'quest-237'],
    ['event-p3-q238-stone', 'quest-238'],
    ['event-p3-q241-elite', 'quest-241'],
    ['event-p3-q243-snakes', 'quest-243'],
    ['event-p3-q243-etherin', 'quest-243'],
    ['event-p3-q245-wasphive', 'quest-245'],
    ['event-p3-q246-turtle', 'quest-246'],
    ['event-p3-q249-werewolf', 'quest-249'],
  ];
  for (const [scriptId, questId] of readyScripts) {
    assert.ok(questCommands(scriptId).some(command => command.type === 'script-ready' && command.quest === questId),
      `${scriptId} 应在胜利后把 ${questId} 推进为 ready`);
  }
});

test('Phase 3 静态内容：活捉与安葬目标数量压缩并保留 targetChanges', () => {
  const rats = questOf('quest-248');
  assert.equal(rats.goals[0]?.quantity, 2);
  assert.equal(rats.targetChanges?.length, 1);
  assert.equal(rats.targetChanges?.[0]?.enemyId, 'enemy-jagged-teeth-rats-1');
  assert.equal(rats.targetChanges?.[0]?.actor, 'story-jagged-teeth-rats-2a4711e7');

  const corpses = questOf('quest-261');
  assert.equal(corpses.goals[0]?.quantity, 2);
  assert.equal(corpses.targetChanges?.length, 2);
  assert.deepEqual(corpses.targetChanges?.map(change => change.enemyId).sort(), [
    'enemy-elven-archer-wrath-1',
    'enemy-elves-wrath-1',
  ]);
  assert.ok(corpses.targetChanges?.every(change => change.goal === 'objective'));
});