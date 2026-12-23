import assert from 'node:assert/strict';
import test from 'node:test';
import type { Campaign, CampaignQuest } from '../src/domain/campaign.ts';
import type { DialogueAction } from '../src/domain/content.ts';
import type { StoryNode, StoryNodeRef, StoryScript } from '../src/domain/story-graph.ts';
import { COMPLETE_TEXT_WIRING } from '../tools/complete-text-wiring.ts';
import { loadOfficialQuestContent } from './support/story-test-runtime.ts';

const content = loadOfficialQuestContent();
const campaign = content.campaign;

function questOf(questId: string): CampaignQuest {
  const quest = campaign.quests.find(entry => entry.id === questId);
  assert.ok(quest, `任务不存在：${questId}`);
  return quest;
}

type PresentationAction = StoryNode['presentation'][number];

function walkActions(actions: readonly PresentationAction[], visit: (action: PresentationAction) => void): void {
  for (const action of actions) {
    visit(action);
    if (action.type === 'parallel') walkActions(action.actions, visit);
  }
}

function dialogueTexts(actions: readonly PresentationAction[]): string[] {
  const texts: string[] = [];
  walkActions(actions, action => {
    if (action.type === 'dialogue') texts.push(action.text);
  });
  return texts;
}

function scriptDialogueTexts(scriptId: string): string[] {
  const script = campaign.scripts[scriptId];
  assert.ok(script, `脚本不存在：${scriptId}`);
  return script.nodes.flatMap(node => dialogueTexts(node.presentation));
}

function dialoguesWithText(node: StoryNode, text: string): DialogueAction[] {
  const found: DialogueAction[] = [];
  walkActions(node.presentation, action => {
    if (action.type === 'dialogue' && action.text === text) found.push(action);
  });
  return found;
}

/** 测试内独立遍历节点图的幕布状态，不复用迁移工具的推导函数。 */
function exitTargets(exit: StoryNode['exit']): StoryNodeRef[] {
  switch (exit.type) {
    case 'next': return [exit.target];
    case 'call': return [exit.target, exit.then];
    case 'branch': return [exit.then, exit.otherwise];
    case 'choice': return [...Object.values(exit.cases), ...(exit.otherwise ? [exit.otherwise] : [])];
    case 'waitEncounter': return Object.values(exit.outcomes);
    default: return [];
  }
}

function fadeEntryStates(scriptId: string, script: StoryScript): Map<string, Set<boolean>> {
  const nodes = new Map(script.nodes.map(node => [node.id, node]));
  const reachable = new Map<string, Set<boolean>>();
  const pending: { node: string; faded: boolean }[] = [{ node: script.entry, faded: false }];
  while (pending.length > 0) {
    const current = pending.shift()!;
    const seen = reachable.get(current.node);
    if (seen?.has(current.faded)) continue;
    if (seen) seen.add(current.faded);
    else reachable.set(current.node, new Set([current.faded]));
    const node = nodes.get(current.node);
    if (!node) continue;
    let faded = current.faded;
    for (const action of node.presentation) {
      if (action.type === 'fade') faded = action.opacity > 0;
    }
    const nextFaded = node.exit.type === 'waitEncounter' ? false : faded;
    for (const target of exitTargets(node.exit)) {
      if (target.script === scriptId && nodes.has(target.node)) {
        pending.push({ node: target.node, faded: nextFaded });
      }
    }
  }
  return reachable;
}

/** 独立真值：幕布覆盖或含黑字控制码 `$D` 用黑幕旁白，否则用底部系统旁白。 */
function expectedNarrationMode(faded: boolean, text: string): 'screen' | 'narration' {
  return faded || text.includes('$D') ? 'screen' : 'narration';
}

function fadedBefore(
  entryStates: Map<string, Set<boolean>>,
  node: StoryNode,
  target: PresentationAction,
): boolean {
  const starts = [...(entryStates.get(node.id) ?? [false])];
  let faded = starts.length > 0 && starts.every(Boolean);
  for (const action of node.presentation) {
    if (action === target) break;
    if (action.type === 'fade') faded = action.opacity > 0;
  }
  return faded;
}

function completesQuest(command: StoryNode['commands'][number], questId: string): boolean {
  // 结算命令的 type 以 complete 结尾（普通完成与脚本结算）。
  return command.type === 'quest'
    && command.command.type.endsWith('complete')
    && 'quest' in command.command
    && command.command.quest === questId;
}

function completionNodesFor(target: Campaign, questId: string): { script: string; node: StoryNode }[] {
  const refs: { script: string; node: StoryNode }[] = [];
  for (const [scriptId, script] of Object.entries(target.scripts)) {
    for (const node of script.nodes) {
      if (node.commands.some(command => completesQuest(command, questId))) {
        refs.push({ script: scriptId, node });
      }
    }
  }
  return refs;
}

function reachesQuestCompletion(
  scripts: Campaign['scripts'],
  scriptId: string,
  nodeId: string,
  questId: string,
): boolean {
  const seen = new Set<string>();
  const stack = [{ script: scriptId, node: nodeId }];
  while (stack.length) {
    const cursor = stack.pop()!;
    const key = `${cursor.script}/${cursor.node}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const node = scripts[cursor.script]?.nodes.find(candidate => candidate.id === cursor.node);
    if (!node) continue;
    if (node.commands.some(command => completesQuest(command, questId))) return true;
    for (const next of exitTargets(node.exit)) stack.push({ script: next.script, node: next.node });
  }
  return false;
}

function hasWiredCompleteText(scripts: Campaign['scripts'], questId: string, text: string): boolean {
  return Object.entries(scripts).some(([scriptId, script]) =>
    script.nodes.some(node =>
      dialoguesWithText(node, text).length > 0 && reachesQuestCompletion(scripts, scriptId, node.id, questId)));
}

// ============================================================================
// 静态内容契约：四连任务链、交付分支与任务奖励
// ============================================================================

test('Batch 5 / 内容契约：暗精灵之剑四连的脚本、目标与奖励', () => {
  const quest301 = questOf('quest-301');
  assert.equal(quest301.completion, 'talk');
  assert.equal(quest301.completeScript, 'complete:quest-301');
  assert.deepEqual(quest301.nextQuestIds, ['quest-302']);
  assert.deepEqual(quest301.rewards, { experience: 2678, money: 110, items: [] });
  assert.ok(scriptDialogueTexts('offer:quest-301').some(text => text.includes('我的剑被永恒之森的精灵夺走了')));
  assert.ok(scriptDialogueTexts('complete:quest-301').some(text => text.includes('暗精灵之剑')));
  assert.ok(scriptDialogueTexts('next:quest-301:quest-302').some(text => text.includes('找到了就拿来给我看看吧')));

  const quest302 = questOf('quest-302');
  assert.deepEqual(quest302.eventIds, ['event-338']);
  assert.deepEqual(quest302.goals, [
    { id: 'objective', kind: 'item', target: 'rusty-sword', quantity: 1, label: '变钝的剑' },
  ]);
  assert.deepEqual(quest302.handoverItems, [{ item: 'rusty-sword', quantity: 1, removal: 'quantity' }]);
  assert.deepEqual(quest302.rewards, { experience: 13560, money: 0, items: [] });
  assert.deepEqual(quest302.nextQuestIds, ['quest-303']);
  assert.ok(scriptDialogueTexts('complete:quest-302').some(text => text.includes('这把剑是')));
  assert.ok(scriptDialogueTexts('next:quest-302:quest-303').some(text => text.includes('各三份')));

  const quest303 = questOf('quest-303');
  assert.deepEqual(quest303.eventIds, ['event-p7-q303-materials']);
  assert.deepEqual(quest303.goals, [
    { id: 'objective', kind: 'item', target: 'gray-rat-fangs', quantity: 3, label: '灰色老鼠的尖牙' },
    { id: 'objective-1', kind: 'item', target: 'bush-turtle-tears', quantity: 3, label: '树丛乌龟的眼泪' },
  ]);
  assert.deepEqual(quest303.handoverItems, [
    { item: 'gray-rat-fangs', quantity: 3, removal: 'quantity' },
    { item: 'bush-turtle-tears', quantity: 3, removal: 'quantity' },
  ]);
  assert.equal(quest303.completeText, '哦，你回来了~那我现在给你修，稍等一下。');
  assert.deepEqual(quest303.rewards, { experience: 13390, money: 0, items: [] });
  assert.deepEqual(quest303.nextQuestIds, ['quest-304']);
  assert.ok(scriptDialogueTexts('complete:quest-303').some(text => text.includes('我现在给你修')));
  assert.ok(scriptDialogueTexts('next:quest-303:quest-304').some(text => text.includes('把剑还给他')));

  const quest304 = questOf('quest-304');
  assert.deepEqual(quest304.goals, [
    { id: 'objective', kind: 'item', target: 'drow-warrior-s-sword', quantity: 1, label: '暗精灵战士之剑' },
  ]);
  assert.deepEqual(quest304.onAcceptItems, [{ item: 'drow-warrior-s-sword', quantity: 1 }]);
  assert.deepEqual(quest304.handoverItems, [
    { item: 'drow-warrior-s-sword', quantity: 1, removal: 'quantity' },
  ]);
  assert.deepEqual(quest304.rewards, {
    experience: 13560,
    money: 550,
    items: [{ item: 'abandoned-sharpsword', quantity: 1 }],
  });
  assert.ok(scriptDialogueTexts('complete:quest-304').some(text => text.includes('见我的祖宗')));
});

test('Batch 5 / 内容契约：quest-471 双分支脚本、标记与奖励', () => {
  const quest = questOf('quest-471');
  assert.equal(quest.completion, 'story');
  assert.equal(quest.completeScript, 'complete:quest-471');
  assert.deepEqual(quest.eventIds, ['event-p7-q471-succubus']);
  assert.deepEqual(quest.rewards, { experience: 15600, money: 635, items: [] });
  assert.ok(scriptDialogueTexts('offer:quest-471').some(text => text.includes('为了村子的和平')));

  const script = campaign.scripts['complete:quest-471']!;
  const intro = script.nodes.find(node => node.id === 'intro');
  assert.ok(intro);
  assert.ok(dialoguesWithText(intro, quest.completeText!).length > 0, 'intro 节点应逐字播放作者完成台词');

  const choiceNode = script.nodes.find(node => node.exit.type === 'choice');
  assert.ok(choiceNode);
  assert.equal(choiceNode.exit.type, 'choice');
  if (choiceNode.exit.type === 'choice') {
    assert.equal(choiceNode.exit.choice, 'quest-471-complete');
    assert.deepEqual(Object.keys(choiceNode.exit.cases).sort(), ['deny', 'tease']);
  }
  const choiceAction = choiceNode.presentation.find(action => action.type === 'choice');
  assert.ok(choiceAction && choiceAction.type === 'choice');
  assert.deepEqual(choiceAction.options.map(option => option.value), ['tease', 'deny']);

  for (const [nodeId, flag, line] of [
    ['tease', 'quest-471-teased-helen', '算你识相'],
    ['deny', 'quest-471-defended-charles', '少胡说'],
  ] as const) {
    const node = script.nodes.find(entry => entry.id === nodeId);
    assert.ok(node, `缺少分支节点：${nodeId}`);
    assert.ok(
      node.commands.some(command => command.type === 'flag' && command.flag === flag && command.value === true),
      `${nodeId} 分支应写出 ${flag}`,
    );
    assert.ok(dialogueTexts(node.presentation).some(text => text.includes(line)), `${nodeId} 分支应播放对应回复`);
    assert.deepEqual(node.exit, {
      type: 'next',
      target: { script: 'complete:quest-471', node: 'settle' },
    });
  }

  const settle = script.nodes.find(node => node.id === 'settle');
  assert.ok(settle);
  assert.ok(settle.commands.some(command => completesQuest(command, 'quest-471')));
});

test('Batch 5 / 内容契约：quest-278 与 quest-66 的台词、目标与奖励', () => {
  const quest278 = questOf('quest-278');
  assert.equal(quest278.completion, 'story');
  assert.equal(quest278.completeScript, 'complete:quest-278');
  assert.deepEqual(quest278.eventIds, ['event-p7-q278-mosquitoes']);
  assert.deepEqual(quest278.rewards, { experience: 14070, money: 580, items: [] });
  assert.ok(scriptDialogueTexts('offer:quest-278').some(text => text.includes('七天没让我睡个好觉')));
  assert.ok(scriptDialogueTexts('complete:quest-278').some(text => text.includes('文明')));
  assert.ok(scriptDialogueTexts('complete:quest-278').includes(quest278.completeText!));

  const quest66 = questOf('quest-66');
  assert.deepEqual(quest66.goals, [
    { id: 'objective', kind: 'item', target: 'gray-scorpion-s-tail', quantity: 1, label: '灰色蝎子的尾巴' },
  ]);
  assert.deepEqual(quest66.handoverItems, [
    { item: 'gray-scorpion-s-tail', quantity: 1, removal: 'quantity' },
  ]);
  assert.deepEqual(quest66.rewards, { experience: 3190, money: 120, items: [] });
  assert.ok(scriptDialogueTexts('offer:quest-66').some(text => text.includes('美容秘方')));
  assert.ok(scriptDialogueTexts('complete:quest-66').some(text => text.includes('年轻时的美貌')));
  assert.ok(scriptDialogueTexts('complete:quest-66').includes(quest66.completeText!));
});

// ============================================================================
// 静态契约：全量完成台词接入结构与旁白表现模式
// ============================================================================

const KEEP_MODES: ReadonlySet<string> = new Set(['keep-npc', 'keep-narration']);

interface WiringCounts {
  npcQuests: number;
  narrationQuests: number;
}

function assertCompleteTextWiring(
  target: Campaign,
  wiring: typeof COMPLETE_TEXT_WIRING,
): WiringCounts {
  let npcQuests = 0;
  let narrationQuests = 0;

  for (const [questId, entry] of Object.entries(wiring)) {
    if (!KEEP_MODES.has(entry.mode)) continue;
    const quest = target.quests.find(candidate => candidate.id === questId);
    assert.ok(quest, `任务不存在：${questId}`);
    assert.equal(typeof quest.completeText, 'string', `${questId} 分类为 ${entry.mode}，必须保留 completeText`);
    const text = quest.completeText!;

    const targets = completionNodesFor(target, questId);
    assert.ok(targets.length > 0, `${questId} 分类为 ${entry.mode}，但找不到结算命令节点`);
    for (const ref of targets) {
      const matches = dialoguesWithText(ref.node, text);
      assert.ok(
        matches.length > 0,
        `${questId} 的完成台词必须出现在结算命令所在节点 ${ref.script}/${ref.node.id} 的表现里`,
      );
      if (entry.mode === 'keep-npc') {
        for (const action of matches) {
          assert.notEqual(action.speaker, '', `${questId} 的 NPC 对白必须有说话人`);
          assert.ok(action.actor, `${questId} 的 NPC 对白必须有演员`);
          assert.equal(action.presentation, undefined, `${questId} 的 NPC 对白不能使用旁白模式`);
        }
      } else {
        const script = target.scripts[ref.script];
        assert.ok(script, `脚本不存在：${ref.script}`);
        const entryStates = fadeEntryStates(ref.script, script);
        for (const action of matches) {
          const faded = fadedBefore(entryStates, ref.node, action);
          const expected = expectedNarrationMode(faded, action.text);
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

  return { npcQuests, narrationQuests };
}

test('Batch 5 / 全量完成演出结构：清单里的完成台词按 NPC 对白或系统旁白接入结算前', () => {
  const { npcQuests, narrationQuests } = assertCompleteTextWiring(campaign, COMPLETE_TEXT_WIRING);

  const npcEntries = Object.values(COMPLETE_TEXT_WIRING).filter(entry => entry.mode === 'keep-npc').length;
  const narrationEntries = Object.values(COMPLETE_TEXT_WIRING).filter(entry => entry.mode === 'keep-narration').length;
  assert.equal(npcQuests, npcEntries, '每条 keep-npc 都必须完成接入');
  assert.equal(narrationQuests, narrationEntries, '每条 keep-narration 都必须完成接入');
  assert.ok(npcQuests > 0 && narrationQuests > 0, 'NPC 对白和系统旁白都应有样例');
});

test('Batch 5 / 旁白表现模式负例：把一条保留类台词改错 presentation 必须报错', () => {
  const mutated = structuredClone(campaign);
  const questId = 'quest-32';
  const text = questOf(questId).completeText!;
  let changed = false;
  for (const ref of completionNodesFor(mutated, questId)) {
    const action = dialoguesWithText(ref.node, text)[0];
    if (!action) continue;
    const script = mutated.scripts[ref.script];
    assert.ok(script);
    const expected = expectedNarrationMode(fadedBefore(fadeEntryStates(ref.script, script), ref.node, action), action.text);
    action.presentation = expected === 'screen' ? 'narration' : 'screen';
    changed = true;
    break;
  }
  assert.equal(changed, true, '应找到 quest-32 的保留类旁白动作用于负例');
  assert.throws(
    () => assertCompleteTextWiring(mutated, COMPLETE_TEXT_WIRING),
    (error: unknown) =>
      error instanceof Error
      && error.message.includes('quest-32')
      && error.message.includes('必须按幕布状态标记为'),
  );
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

  for (const quest of campaign.quests) {
    if (quest.completeText === undefined) continue;
    assert.ok(
      hasWiredCompleteText(campaign.scripts, quest.id, quest.completeText),
      `${quest.id} 保留了 completeText，但没有逐字出现在通往结算的路径上`,
    );
  }
});