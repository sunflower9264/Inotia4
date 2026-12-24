import assert from 'node:assert/strict';
import test from 'node:test';
import type { ChoiceOption, StoryCondition } from '../src/domain/content.ts';
import { SAVE_FORMAT } from '../src/domain/save-format.ts';
import { evaluateStoryCondition, type StoryConditionContext } from '../src/domain/story-condition.ts';
import type { QuestHarness } from './support/quest-content-helpers.ts';
import {
  SEQUEL_BOND_FLAG_WEIGHTS,
  SEQUEL_DARKNESS_FLAG_WEIGHTS,
  SEQUEL_HUMANITY_FLAG_WEIGHTS,
  type SequelFlagWeightList,
} from './support/sequel-story-saves.ts';
import {
  ENDING_EVENT_IDS,
  ENDING_FLAG_IDS,
  NEUTRAL_SEQUEL_CHOICES,
  acceptSequelQuestAtGiver,
  advanceSequelQuest,
  driveBaneHook,
  driveMirrorHook,
  drivePurgeHook,
  driveRedHatHook,
  driveRofiHook,
  driveTrueEndingHooks,
  evaluateAllEndingEligibilities,
  eventOf,
  finishEndingQuest,
  FORBIDDEN_META_TEXT_RE,
  interactPlacement,
  placeAt,
  sequelContent as content,
  withRuntime,
  type EndingEventId,
  type EndingFlagId,
  type SequelMainlineSaveId,
} from './support/sequel-test-helpers.ts';

const TRUE_ENDING_BASE_FLAGS = [
  'story:sequel:all-prisoners-saved',
  'story:sequel:ch4-reach-for-kesar',
  'story:sequel:cindy-truth',
  'story:sequel:confession-accepted',
  'story:sequel:mirror-accepted',
  'story:sequel:confessed-to-snow-elves',
  'story:sequel:sword-reforged',
] as const;

const ENDING_FLAG_BY_EVENT: Readonly<Record<EndingEventId, EndingFlagId>> = {
  'event-seq-70-end-dark': 'story:sequel:ending-dark',
  'event-seq-70-end-winter': 'story:sequel:ending-winter',
  'event-seq-70-end-true': 'story:sequel:ending-true',
  'event-seq-70-end-bittersweet': 'story:sequel:ending-bittersweet',
};

function conditionContextForFlags(flags: readonly string[]): StoryConditionContext {
  const flagSet = new Set(flags);
  return {
    questStatus: id => (id === 'quest-seq-70' ? 'completed' : 'locked'),
    eventStatus: () => 'idle',
    choice: () => undefined,
    flag: id => flagSet.has(id),
    world: () => undefined,
  };
}

function endingEligibilitiesForFlags(
  flags: readonly string[],
): readonly (readonly [EndingEventId, boolean])[] {
  const context = conditionContextForFlags(flags);
  return ENDING_EVENT_IDS.map(id => [id, evaluateStoryCondition(eventOf(id).condition, context)] as const);
}

function assertSingleEndingForFlags(
  label: string,
  flags: readonly string[],
  expected: EndingEventId,
): void {
  const eligible = endingEligibilitiesForFlags(flags)
    .filter(([, value]) => value)
    .map(([eventId]) => eventId);
  assert.deepEqual(eligible, [expected], `${label}：期望仅 ${expected} 满足条件`);
}

function sessionFlagWeight(h: QuestHarness, weights: SequelFlagWeightList): number {
  let total = 0;
  for (const [flag, weight] of weights) {
    if (h.session.flags.has(flag)) total += weight;
  }
  return total;
}

function assertFlagWeights(
  h: QuestHarness,
  expected: { readonly darkness: number; readonly bond: number; readonly humanity: number },
  label: string,
): void {
  assert.equal(sessionFlagWeight(h, SEQUEL_DARKNESS_FLAG_WEIGHTS), expected.darkness, `${label}：暗蚀计数不符`);
  assert.equal(sessionFlagWeight(h, SEQUEL_BOND_FLAG_WEIGHTS), expected.bond, `${label}：情义计数不符`);
  assert.equal(sessionFlagWeight(h, SEQUEL_HUMANITY_FLAG_WEIGHTS), expected.humanity, `${label}：人心计数不符`);
}

async function finishNaturalEnding(
  h: QuestHarness,
  label: string,
  expectedEventId: EndingEventId,
): Promise<string[]> {
  const eligibleEndings = evaluateAllEndingEligibilities(h);
  assert.deepEqual(
    eligibleEndings,
    ENDING_EVENT_IDS.map(id => [id, id === expectedEventId] as const),
    `${label}：完成终章前应仅 ${expectedEventId} 满足条件`,
  );

  const dialogueCountBefore = h.log.dialogues.length;
  await finishEndingQuest(h);

  const completedEndings = ENDING_EVENT_IDS.filter(id => h.session.runtimeState.completedEvents.includes(id));
  assert.deepEqual(completedEndings, [expectedEventId], `${label}：期望仅完成 ${expectedEventId}`);

  const expectedFlagId = ENDING_FLAG_BY_EVENT[expectedEventId];
  const writtenEndingFlags = ENDING_FLAG_IDS.filter(flag => h.session.flags.has(flag));
  assert.deepEqual(writtenEndingFlags, [expectedFlagId], `${label}：期望仅写入 ${expectedFlagId}`);

  const epilogueLines = h.log.dialogues.slice(dialogueCountBefore).map(line => line.text);
  assert.ok(epilogueLines.length >= 10, `${label}：${expectedEventId} 应完整播放结局演出与尾声文字卡`);
  const loc = h.session.storyWorld.currentLocation;
  assert.equal(loc?.map, 'berkel-capital', `${label}：结束后应安全落脚 berkel-capital`);
  assert.equal(loc?.x, 344, `${label}：落脚坐标 x 应为 344`);
  assert.equal(loc?.y, 312, `${label}：落脚坐标 y 应为 312`);
  assert.deepEqual(h.log.errors, []);
  return epilogueLines;
}

async function runS67ChoiceWithSetup(
  setup: (h: QuestHarness) => Promise<void>,
  pickValue?: string,
  mainlineSave: SequelMainlineSaveId = 'mainline-complete-default',
) {
  let seenOptions: ChoiceOption[] = [];
  return withRuntime(
    async h => {
      await setup(h);
      assert.equal(h.session.status('quest-seq-67'), 'available');
      await acceptSequelQuestAtGiver(h, 67);
      const darknessBeforeChoice = sessionFlagWeight(h, SEQUEL_DARKNESS_FLAG_WEIGHTS);
      await interactPlacement(h, 'story-npc-seq-67-target');
      assert.deepEqual(h.log.errors, []);
      return {
        seenOptions,
        darknessBeforeChoice,
        sidedWithKesar: h.session.flags.has('story:sequel:ch4-side-with-kesar'),
        endingEligibilities: evaluateAllEndingEligibilities(h),
      };
    },
    {
      progressThrough: 66,
      mainlineSave,
      chooseOption: options => {
        seenOptions = [...options];
        if (pickValue) return options.find(opt => opt.value === pickValue) ?? options[0];
        return options[0];
      },
    },
  );
}

function collectTrueEndingDialogueTexts(flags: readonly string[]): string[] {
  const script = content.campaign.scripts['event-seq-70-end-true'];
  assert.ok(script, '缺少脚本 event-seq-70-end-true');
  const nodes = new Map(script.nodes.map(node => [node.id, node]));
  const context = conditionContextForFlags(flags);
  const lines: string[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined = script.entry;
  while (cursor) {
    assert.equal(seen.has(cursor), false, `真结局脚本存在环路：${cursor}`);
    seen.add(cursor);
    const node = nodes.get(cursor);
    assert.ok(node, `真结局脚本缺少节点：${cursor}`);
    for (const action of node.presentation) {
      if (action.type === 'dialogue') lines.push(action.text);
    }
    const exit = node.exit;
    if (exit.type === 'next') cursor = exit.target.node;
    else if (exit.type === 'branch') {
      cursor = evaluateStoryCondition(exit.condition, context) ? exit.then.node : exit.otherwise.node;
    } else if (exit.type === 'end') cursor = undefined;
    else assert.fail(`真结局脚本含未预期出口类型：${exit.type}`);
  }
  return lines;
}

function scriptNode(scriptId: string, nodeId: string) {
  const script = content.campaign.scripts[scriptId];
  assert.ok(script, `缺少脚本 ${scriptId}`);
  const node = script.nodes.find(entry => entry.id === nodeId);
  assert.ok(node, `${scriptId} 缺少节点 ${nodeId}`);
  return node;
}

function flagCommandsIn(node: ReturnType<typeof scriptNode>): string[] {
  return node.commands
    .filter((command): command is Extract<typeof command, { type: 'flag' }> => command.type === 'flag')
    .map(command => command.flag);
}

function collectFlagCounts(condition: StoryCondition): Extract<StoryCondition, { type: 'flag-count' }>[] {
  if (condition.type === 'flag-count') return [condition];
  if (condition.type === 'all' || condition.type === 'any') return condition.conditions.flatMap(collectFlagCounts);
  if (condition.type === 'not') return collectFlagCounts(condition.condition);
  return [];
}

function requiredCompletedQuests(condition: StoryCondition): string[] {
  if (condition.type === 'quest') return condition.status === 'completed' ? [condition.quest] : [];
  if (condition.type === 'all' || condition.type === 'any') return condition.conditions.flatMap(requiredCompletedQuests);
  if (condition.type === 'not') return requiredCompletedQuests(condition.condition);
  return [];
}

test('不可达结局边界（纯规则 + 内容证据）：空标记、站边低暗蚀、缺 sword-reforged 在真实流程中不存在', () => {
  // 真实内容里 7 个早中期钩子与续篇强制选择必写标记，字面空标记 [] 只是条件函数的抽象输入。
  assertSingleEndingForFlags('空标记默认周目 []（真实流程不可达）', [], 'event-seq-70-end-winter');

  // event-seq-67-complete 的 n-5 分支要求暗蚀 >= 3 才出现站边选项，opt-2 本身再写权重 3 的站边标记。
  const branchNode = scriptNode('event-seq-67-complete', 'n-5');
  assert.equal(branchNode.exit.type, 'branch', 'event-seq-67-complete/n-5 应为暗蚀门槛分支');
  if (branchNode.exit.type !== 'branch') assert.fail('event-seq-67-complete/n-5 应为暗蚀门槛分支');
  const gate = collectFlagCounts(branchNode.exit.condition).find(entry => entry.label === '暗蚀');
  assert.ok(gate, 'event-seq-67-complete/n-5 应包含暗蚀 flag-count 门槛');
  assert.equal(gate.atLeast, 3, '站边选项要求选择前暗蚀 >= 3');
  const choiceNode = scriptNode('event-seq-67-complete', 'n-3');
  assert.equal(choiceNode.exit.type, 'choice', 'event-seq-67-complete/n-3 应为三选项选择节点');
  if (choiceNode.exit.type !== 'choice') assert.fail('event-seq-67-complete/n-3 应为三选项选择节点');
  const sideTarget = scriptNode('event-seq-67-complete', choiceNode.exit.cases['opt-2']?.node ?? '');
  assert.ok(flagCommandsIn(sideTarget).includes('story:sequel:ch4-side-with-kesar'));
  const sideWeight = SEQUEL_DARKNESS_FLAG_WEIGHTS.find(([flag]) => flag === 'story:sequel:ch4-side-with-kesar')?.[1];
  assert.equal(sideWeight, 3, '站边标记暗蚀权重应为 3');
  assertSingleEndingForFlags(
    '站边凯萨尔但暗蚀仅 5（真实流程不可达：站边前暗蚀 >= 3，站边自身 +3）',
    [
      'story:sequel:ch4-side-with-kesar',
      'story:sequel:mirror-submitted',
      'story:sequel:all-prisoners-saved',
      'story:sequel:baskin-returned',
    ],
    'event-seq-70-end-bittersweet',
  );

  // event-seq-50-accept 的 opt-0 / opt-1 两个分支都写 sword-reforged，而 quest-seq-50 是通往 #S70 的必经主线。
  const swordChoice = scriptNode('event-seq-50-accept', 'n-2');
  assert.equal(swordChoice.exit.type, 'choice', 'event-seq-50-accept/n-2 应为铸剑选择节点');
  if (swordChoice.exit.type !== 'choice') assert.fail('event-seq-50-accept/n-2 应为铸剑选择节点');
  for (const option of ['opt-0', 'opt-1']) {
    const target = scriptNode('event-seq-50-accept', swordChoice.exit.cases[option]?.node ?? '');
    assert.ok(
      flagCommandsIn(target).includes('story:sequel:sword-reforged'),
      `event-seq-50-accept ${option} 必须写入 sword-reforged`,
    );
  }
  for (let order = 51; order <= 70; order++) {
    const quest = content.campaign.quests.find(entry => entry.id === `quest-seq-${order}`);
    assert.ok(quest, `缺少任务 quest-seq-${order}`);
    assert.ok(quest.availableWhen, `quest-seq-${order} 缺少可用条件`);
    assert.ok(
      requiredCompletedQuests(quest.availableWhen).includes(`quest-seq-${order - 1}`),
      `quest-seq-${order} 应要求前置 quest-seq-${order - 1} 完成`,
    );
  }
  assertSingleEndingForFlags(
    '缺 sword-reforged（真实流程不可达：铸剑两选项都写且 #S50 必经）',
    TRUE_ENDING_BASE_FLAGS.filter(flag => flag !== 'story:sequel:sword-reforged'),
    'event-seq-70-end-bittersweet',
  );
});

test('续篇自然通关：真实抉择与战斗触发真结局「海滩之约」，兽人支线完成时尾声含同盟卡', async () => {
  const { epilogueLines, s68Lines } = await withRuntime(async h => {
    assert.equal(h.session.flags.has('story:sequel:orc-alliance-secured'), true, '默认续篇进度应完成兽人支线');
    await driveTrueEndingHooks(h);
    const dialogueStart = h.log.dialogues.length;
    await advanceSequelQuest(h, 67, NEUTRAL_SEQUEL_CHOICES);
    const s68Lines = h.log.dialogues.slice(dialogueStart).map(line => line.text);
    await advanceSequelQuest(h, 68, NEUTRAL_SEQUEL_CHOICES);
    await advanceSequelQuest(h, 69, NEUTRAL_SEQUEL_CHOICES);
    const epilogueLines = await finishNaturalEnding(h, '真结局', 'event-seq-70-end-true');
    return { epilogueLines, s68Lines };
  }, { progressThrough: 66, mainlineSave: 'mainline-complete-red-hat-killed' });

  assert.ok(
    s68Lines.some(text => text.includes('真讽刺。我从没想过有一天会和光之圣女一起走这条路。')),
    '#S67 选择伸手后 #S68 应播放伸手分支台词',
  );
  assert.equal(s68Lines.some(text => text.includes('这地方本来就只属于我们俩')), false);
  assert.ok(epilogueLines.some(text => text.includes('贝思金再也没当过逃兵')));
  assert.ok(epilogueLines.some(text => text.includes('停战互市协定')), '兽人支线完成时真结局尾声应含兽人同盟卡');
  assert.equal(epilogueLines.some(text => text.includes('独自击退了骨之兽人卷土重来的入侵')), false);
  assert.equal(epilogueLines.some(text => text.includes('接管了潘德利的商路护卫行当')), false, '红帽已被击杀时不应出现放走红帽尾声');
  assert.equal(epilogueLines.some(text => text.includes('拉宾斯独自守着首都的首饰护具铺')), false);
});

test('续篇自然通关：站边凯萨尔且暗蚀达 6 触发暗线结局，并走 #S68 站边演出', async () => {
  const { epilogueLines, sideLineSeen, darkness, bond } = await withRuntime(async h => {
    await driveRofiHook(h, 'threaten');
    await driveMirrorHook(h, 'submitted');
    await advanceSequelQuest(h, 67, { 67: 'opt-2' });
    const sideLineSeen = h.log.dialogues.some(line => line.text.includes('这地方本来就只属于我们俩'));
    const darkness = sessionFlagWeight(h, SEQUEL_DARKNESS_FLAG_WEIGHTS);
    const bond = sessionFlagWeight(h, SEQUEL_BOND_FLAG_WEIGHTS);
    await advanceSequelQuest(h, 68, NEUTRAL_SEQUEL_CHOICES);
    await advanceSequelQuest(h, 69, NEUTRAL_SEQUEL_CHOICES);
    const lines = await finishNaturalEnding(h, '暗线结局', 'event-seq-70-end-dark');
    return { epilogueLines: lines, sideLineSeen, darkness, bond };
  }, { progressThrough: 66, mainlineSave: 'mainline-complete-mirror-submitted' });

  assert.equal(sideLineSeen, true);
  assert.ok(darkness >= 6, `暗线结局要求暗蚀 >= 6，实际 ${darkness}`);
  assert.ok(bond >= 3);
  assert.ok(epilogueLines.length >= 10);
  assert.ok(epilogueLines.some(text => text.includes('沃尔达克始终无法相信昔日并肩作战的朋友')));
  assert.equal(epilogueLines.some(text => text.includes('战火波及边境后，钢之兽人部落退回深谷')), false);
});

test('续篇自然通关：暗蚀 8 但情义仅 2 时暗线仍优先于滞停之冬', async () => {
  const epilogueLines = await withRuntime(async h => {
    assertFlagWeights(h, { darkness: 8, bond: 2, humanity: 4 }, '暗线低情义档');
    assert.equal(h.session.flags.has('story:sequel:ch4-side-with-kesar'), true);
    assert.equal(h.session.flags.has('story:sequel:orc-alliance-secured'), false);
    return finishNaturalEnding(h, '暗线优先于冬季', 'event-seq-70-end-dark');
  }, { storySave: 'ending-dark-priority-low-bond' });

  assert.ok(epilogueLines.some(text => text.includes('战火波及边境后，钢之兽人部落退回深谷')));
  assert.equal(epilogueLines.some(text => text.includes('沃尔达克始终无法相信昔日并肩作战的朋友')), false);
  assert.ok(epilogueLines.some(text => text.includes('拉宾斯独自带着铺子家当消失在南逃人流里')));
});

test('续篇自然通关：情义 2 且满足全部真结局硬条件时优先落入滞停之冬', async () => {
  const epilogueLines = await withRuntime(async h => {
    assertFlagWeights(h, { darkness: 4, bond: 2, humanity: 9 }, '冬季优先于真结局档');
    assert.equal(h.session.flags.has('story:sequel:mirror-accepted'), true);
    assert.equal(h.session.flags.has('story:sequel:ch4-reach-for-kesar'), true);
    assert.equal(h.session.flags.has('story:sequel:sword-reforged'), true);
    assert.equal(h.session.flags.has('story:sequel:orc-alliance-secured'), false);
    return finishNaturalEnding(h, '滞停之冬', 'event-seq-70-end-winter');
  }, { storySave: 'ending-winter-priority-true-hard' });

  assert.ok(epilogueLines.some(text => text.includes('未能等到援助的钢之兽人与骨之兽人')));
  assert.equal(epilogueLines.some(text => text.includes('沃尔达克率钢之兽人精锐星夜驰援王城')), false);
});

test('续篇自然通关：零情义增项的自然周目（暗蚀 5、情义 1）落入滞停之冬', async () => {
  const epilogueLines = await withRuntime(async h => {
    assertFlagWeights(h, { darkness: 5, bond: 1, humanity: 5 }, '自然低情义档');
    assert.equal(h.session.flags.has('story:sequel:orc-alliance-secured'), false);
    assert.equal(h.session.flags.has('story:sequel:ch4-reach-for-kesar'), false);
    return finishNaturalEnding(h, '自然冬季', 'event-seq-70-end-winter');
  }, { storySave: 'ending-winter-natural-low-bond' });

  assert.ok(epilogueLines.some(text => text.includes('未能等到援助的钢之兽人与骨之兽人')));
  assert.equal(epilogueLines.some(text => text.includes('沃尔达克率钢之兽人精锐星夜驰援王城')), false);
});

test('续篇自然通关：暗蚀 6 但未站边凯萨尔且情义 3 触发无名守望', async () => {
  const epilogueLines = await withRuntime(async h => {
    assertFlagWeights(h, { darkness: 6, bond: 3, humanity: 4 }, '暗蚀 6 未站边档');
    assert.equal(h.session.flags.has('story:sequel:ch4-side-with-kesar'), false);
    assert.equal(h.session.flags.has('story:sequel:ch4-reach-for-kesar'), false);
    assert.equal(h.session.flags.has('story:sequel:orc-alliance-secured'), false);
    return finishNaturalEnding(h, '暗蚀 6 未站边', 'event-seq-70-end-bittersweet');
  }, { storySave: 'ending-bittersweet-dark-six-no-side' });

  assert.ok(epilogueLines.some(text => text.includes('拉宾斯独自守着首都的首饰护具铺')));
  assert.ok(epilogueLines.some(text => text.includes('独自击退了骨之兽人卷土重来的入侵')));
  assert.equal(epilogueLines.some(text => text.includes('战后他把劫来的帝国官银悄悄分给了难民')), false);
});

test('续篇自然通关：真结局三项硬条件齐备但人心 4 < 5 时触发无名守望，兽人支线完成仍带同盟尾声', async () => {
  const epilogueLines = await withRuntime(async h => {
    assertFlagWeights(h, { darkness: 3, bond: 9, humanity: 4 }, '人心 4 边界档');
    assert.equal(h.session.flags.has('story:sequel:mirror-accepted'), true);
    assert.equal(h.session.flags.has('story:sequel:ch4-reach-for-kesar'), true);
    assert.equal(h.session.flags.has('story:sequel:sword-reforged'), true);
    assert.equal(h.session.flags.has('story:sequel:orc-alliance-secured'), true);
    return finishNaturalEnding(h, '人心 4 无名守望', 'event-seq-70-end-bittersweet');
  }, { storySave: 'ending-bittersweet-humanity-four' });

  assert.ok(epilogueLines.some(text => text.includes('首都动乱平息后，沃尔达克率族人撤回部落')));
  assert.ok(epilogueLines.some(text => text.includes('常替路过的旅人免费修补护具')));
  assert.equal(epilogueLines.some(text => text.includes('独自击退了骨之兽人卷土重来的入侵')), false);
  assert.equal(epilogueLines.some(text => text.includes('战后他把劫来的帝国官银悄悄分给了难民')), false);
  assert.equal(epilogueLines.some(text => text.includes('接管了潘德利的商路护卫行当')), false);
});

test('续篇自然通关：未满足真结局硬条件且情义充足时触发无名守望，兽人支线完成时尾声含同盟卡', async () => {
  const epilogueLines = await withRuntime(async h => {
    assert.equal(h.session.flags.has('story:sequel:mirror-accepted'), false);
    assert.equal(h.session.flags.has('story:sequel:orc-alliance-secured'), true);
    return finishNaturalEnding(h, '无名守望', 'event-seq-70-end-bittersweet');
  }, { progressThrough: 69, mainlineSave: 'mainline-complete-mirror-submitted' });

  assert.ok(epilogueLines.some(text => text.includes('首都动乱平息后，沃尔达克率族人撤回部落')));
  assert.ok(epilogueLines.some(text => text.includes('常替路过的旅人免费修补护具')));
  assert.ok(epilogueLines.some(text => text.includes('战后他把劫来的帝国官银悄悄分给了难民')));
  assert.equal(epilogueLines.some(text => text.includes('独自击退了骨之兽人卷土重来的入侵')), false);
});

test('续篇自然通关：#S67 选择“任他坠落”缺 ch4-reach-for-kesar 时触发无名守望，并走 #S68 未伸手分支', async () => {
  const { fallLines, epilogueLines } = await withRuntime(async h => {
    assert.equal(h.session.flags.has('story:sequel:orc-alliance-secured'), true);
    const dialogueStart = h.log.dialogues.length;
    await advanceSequelQuest(h, 67, { 67: 'opt-1' });
    const fallLines = h.log.dialogues.slice(dialogueStart).map(line => line.text);
    assert.equal(h.session.flags.has('story:sequel:ch4-let-kesar-fall'), true);
    assert.equal(h.session.flags.has('story:sequel:ch4-reach-for-kesar'), false);
    assertFlagWeights(h, { darkness: 2, bond: 8, humanity: 5 }, '缺伸手档');
    await advanceSequelQuest(h, 68, NEUTRAL_SEQUEL_CHOICES);
    await advanceSequelQuest(h, 69, NEUTRAL_SEQUEL_CHOICES);
    const epilogueLines = await finishNaturalEnding(h, '缺伸手无名守望', 'event-seq-70-end-bittersweet');
    return { fallLines, epilogueLines };
  }, { progressThrough: 66 });

  assert.ok(fallLines.some(text => text.includes('我的光在这里变弱了，但不会熄灭。')));
  assert.equal(
    fallLines.some(text => text.includes('真讽刺。我从没想过有一天会和光之圣女一起走这条路。')),
    false,
  );
  assert.ok(epilogueLines.some(text => text.includes('首都动乱平息后，沃尔达克率族人撤回部落')));
});

test('「坠落的兄长」（#S67）暗线选项门槛精确为暗蚀 >= 3：1 与 2 仅显 2 项，3 显 3 项无剧透且选后暗蚀达 6', async () => {
  const atOne = await runS67ChoiceWithSetup(async () => {});
  assert.equal(atOne.darknessBeforeChoice, 1, '默认续篇进度在 #S67 前暗蚀应为 1');
  assert.equal(atOne.seenOptions.length, 2, '暗蚀 1 时仅呈现 2 个选项');
  assert.equal(atOne.seenOptions.some(opt => opt.label.includes('站到哥哥一边')), false);

  const atTwo = await runS67ChoiceWithSetup(async h => {
    await driveRofiHook(h, 'threaten');
    await driveRedHatHook(h, 'killed');
  }, undefined, 'mainline-complete-red-hat-killed');
  assert.equal(atTwo.darknessBeforeChoice, 2, '击杀红帽并逼供后暗蚀应为 2');
  assert.equal(atTwo.seenOptions.length, 2, '暗蚀 2 边界仍不得暴露站边选项');
  assert.equal(atTwo.seenOptions.some(opt => opt.label.includes('站到哥哥一边')), false);

  const atThree = await runS67ChoiceWithSetup(async h => {
    await driveRofiHook(h, 'threaten');
    await driveRedHatHook(h, 'killed');
    await driveBaneHook(h, 'killed');
  }, 'opt-2', 'mainline-complete-red-hat-and-bane-killed');
  assert.equal(atThree.darknessBeforeChoice, 3, '击杀红帽与贝恩并逼供后暗蚀应为 3');
  assert.equal(atThree.seenOptions.length, 3, '暗蚀 3 时应呈现全部 3 个选项');
  assert.ok(atThree.seenOptions[2]!.label.includes('站到哥哥一边'));
  for (const option of atThree.seenOptions) {
    assert.equal(option.label.includes('暗轴'), false, `选项文案不得泄露元文本「暗轴」：${option.label}`);
  }
  assert.equal(atThree.sidedWithKesar, true);
  assert.deepEqual(
    atThree.endingEligibilities,
    [
      ['event-seq-70-end-dark', true],
      ['event-seq-70-end-winter', false],
      ['event-seq-70-end-true', false],
      ['event-seq-70-end-bittersweet', false],
    ],
    '选站到哥哥一边后暗蚀由 3 升至 6，按可观察结局条件求值仅暗线成立',
  );
});

test('「黑暗空间」（#S68）站边分支与暗蚀门槛解耦（低暗蚀站边不可达，保留条件规则；真实台词分支由暗线/真结局/缺伸手 E2E 验证）', () => {
  const script = content.campaign.scripts['event-seq-68-accept'];
  assert.ok(script, '缺少脚本 event-seq-68-accept');
  const entry = script.nodes.find(node => node.id === script.entry);
  assert.ok(entry && entry.exit.type === 'branch', 'event-seq-68-accept 入口应为分支节点');
  if (!entry || entry.exit.type !== 'branch') assert.fail('event-seq-68-accept 入口应为分支节点');
  const nodes = new Map(script.nodes.map(node => [node.id, node]));
  const sideFlag = ['story:sequel:ch4-side-with-kesar'];
  const sideContext = conditionContextForFlags(sideFlag);
  assert.equal(evaluateStoryCondition(entry.exit.condition, sideContext), true);
  assert.equal(evaluateStoryCondition(entry.exit.condition, conditionContextForFlags([])), false);

  const branchTexts = (nodeId: string): string[] => {
    const node = nodes.get(nodeId);
    assert.ok(node, `event-seq-68-accept 缺少节点 ${nodeId}`);
    return node.presentation
      .filter((action): action is Extract<typeof action, { type: 'dialogue' }> => action.type === 'dialogue')
      .map(action => action.text);
  };
  const sideTexts = branchTexts(entry.exit.then.node);
  const regularTexts = branchTexts(entry.exit.otherwise.node);
  assert.ok(sideTexts.some(text => text.includes('这地方本来就只属于我们俩')));
  assert.equal(sideTexts.some(text => text.includes('我的光在这里变弱了')), false);
  assert.ok(regularTexts.some(text => text.includes('我的光在这里变弱了')));
  assert.equal(regularTexts.some(text => text.includes('这地方本来就只属于我们俩')), false);

  const darkEligibility = endingEligibilitiesForFlags(sideFlag).find(([id]) => id === 'event-seq-70-end-dark');
  assert.equal(darkEligibility?.[1], false, '仅持 ch4-side-with-kesar 时暗蚀仅 3，不应满足暗线结局');
});

test('条件尾声卡独立贡献：三项盟友标记（兽人同盟 / 放走红帽 / 送贝思金回家）各自独立影响真结局尾声卡且无元文本', () => {
  const baseline = collectTrueEndingDialogueTexts([]);
  const orcOnly = collectTrueEndingDialogueTexts(['story:sequel:orc-alliance-secured']);
  const redHatOnly = collectTrueEndingDialogueTexts(['story:sequel:red-hat-spared']);
  const baskinOnly = collectTrueEndingDialogueTexts(['story:sequel:baskin-returned']);
  const allThree = collectTrueEndingDialogueTexts([
    'story:sequel:orc-alliance-secured',
    'story:sequel:red-hat-spared',
    'story:sequel:baskin-returned',
  ]);

  assert.ok(orcOnly.some(t => t.includes('停战互市协定')));
  assert.equal(baseline.some(t => t.includes('停战互市协定')), false);
  assert.ok(baseline.some(t => t.includes('独自击退了骨之兽人卷土重来的入侵')));
  assert.equal(orcOnly.some(t => t.includes('独自击退了骨之兽人卷土重来的入侵')), false);

  assert.ok(redHatOnly.some(t => t.includes('接管了潘德利的商路护卫行当')));
  assert.equal(baseline.some(t => t.includes('接管了潘德利的商路护卫行当')), false);

  assert.ok(baskinOnly.some(t => t.includes('贝思金再也没当过逃兵')));
  assert.equal(baseline.some(t => t.includes('贝思金再也没当过逃兵')), false);
  assert.ok(baseline.some(t => t.includes('拉宾斯独自守着首都的首饰护具铺')));
  assert.equal(baskinOnly.some(t => t.includes('拉宾斯独自守着首都的首饰护具铺')), false);

  assert.ok(allThree.some(t => t.includes('停战互市协定')));
  assert.ok(allThree.some(t => t.includes('接管了潘德利的商路护卫行当')));
  assert.ok(allThree.some(t => t.includes('贝思金再也没当过逃兵')));
  for (const text of [...baseline, ...orcOnly, ...redHatOnly, ...baskinOnly, ...allThree]) {
    assert.equal(FORBIDDEN_META_TEXT_RE.test(text), false, `尾声卡泄露元文本：${text}`);
  }
});

test('存档/读档往返（SAVE_FORMAT = 102）：标记、任务状态与可观察四结局求值完全一致，读档后可完整触发真结局', async () => {
  assert.equal(SAVE_FORMAT, 102);
  const trackedFlags = [
    'story:sequel:rofi-bribed',
    'story:sequel:red-hat-spared',
    'story:sequel:bane-spared',
    'story:sequel:purge-warned',
    'story:sequel:cindy-truth',
    'story:sequel:confession-accepted',
    'story:sequel:mirror-accepted',
    'story:sequel:all-prisoners-saved',
    'story:sequel:baskin-returned',
    'story:sequel:trust-ferozepne',
    'story:sequel:orc-alliance-secured',
    'story:sequel:sword-reforged',
    'story:sequel:sword-reforged-humanity',
    'story:sequel:ch4-reach-for-kesar',
  ] as const;

  const { roundtripped, eligibilitiesBefore } = await withRuntime(async h => {
    await driveRofiHook(h, 'bribe');
    await driveRedHatHook(h, 'spared');
    await driveBaneHook(h, 'spared');
    await drivePurgeHook(h, 'warned');
    await driveTrueEndingHooks(h);
    await acceptSequelQuestAtGiver(h, 70);
    placeAt(h, 'berkel-capital', 344, 312);

    const eligibilitiesBefore = evaluateAllEndingEligibilities(h);
    const saved = h.saveGame();
    assert.equal(saved.format, 102, '正式存档版本号必须为 SAVE_FORMAT = 102');
    return {
      roundtripped: JSON.parse(JSON.stringify(saved)) as typeof saved,
      eligibilitiesBefore,
    };
  }, { progressThrough: 69, mainlineSave: 'mainline-complete-rofi-bribed' });

  await withRuntime(
    async restored => {
      for (const flag of trackedFlags) {
        assert.equal(restored.session.flags.has(flag), true, `读档后应保留标记 ${flag}`);
      }
      assert.equal(restored.session.status('quest-seq-01'), 'completed');
      assert.equal(restored.session.status('quest-seq-38'), 'completed');
      assert.equal(restored.session.status('quest-seq-69'), 'completed');
      assert.equal(restored.session.status('quest-seq-70'), 'active', '读档后应保留进行中的终章任务');

      const eligibilitiesAfter = evaluateAllEndingEligibilities(restored);
      assert.deepEqual(eligibilitiesAfter, eligibilitiesBefore);
      assert.deepEqual(eligibilitiesAfter, [
        ['event-seq-70-end-dark', false],
        ['event-seq-70-end-winter', false],
        ['event-seq-70-end-true', true],
        ['event-seq-70-end-bittersweet', false],
      ]);

      await finishEndingQuest(restored);

      assert.ok(restored.session.runtimeState.completedEvents.includes('event-seq-70-end-true'));
      assert.equal(restored.session.flags.has('story:sequel:ending-true'), true);
      assert.equal(restored.session.storyWorld.currentLocation?.map, 'berkel-capital');
      assert.equal(restored.session.storyWorld.currentLocation?.x, 344);
      assert.equal(restored.session.storyWorld.currentLocation?.y, 312);
      assert.deepEqual(restored.log.errors, []);
    },
    { saved: roundtripped },
  );
});
