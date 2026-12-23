import assert from 'node:assert/strict';
import test from 'node:test';
import type { ChoiceOption } from '../src/domain/content.ts';
import { SAVE_FORMAT } from '../src/domain/save-format.ts';
import { evaluateStoryCondition, type StoryConditionContext } from '../src/domain/story-condition.ts';
import type { QuestHarness } from './support/quest-content-helpers.ts';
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
  runSequelMainline,
  sequelContent as content,
  withRuntime,
  type EndingEventId,
  type EndingFlagId,
  type SequelChoicePlan,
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

const WINTER_ROUTE_CHOICES: SequelChoicePlan = {
  2: 'opt-0',
  9: 'opt-0',
  11: 'opt-1',
  17: 'opt-1',
  39: 'opt-0',
  46: 'opt-1',
  50: 'opt-0',
  57: 'opt-2',
  67: 'opt-0',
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
      await interactPlacement(h, 'story-npc-seq-67-target');
      assert.deepEqual(h.log.errors, []);
      return {
        seenOptions,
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

test('续篇四结局条件优先级矩阵（纯规则）：暗线 > 滞停之冬 > 真结局 > 无名守望', () => {
  const profiles: readonly { label: string; flags: readonly string[]; expected: EndingEventId }[] = [
    {
      label: '档位 1 暗线优先于滞停之冬（暗蚀 6 + 站边凯萨尔，情义 0）',
      flags: [
        'story:sequel:ch4-side-with-kesar',
        'story:sequel:mirror-submitted',
        'story:sequel:rofi-threatened',
      ],
      expected: 'event-seq-70-end-dark',
    },
    {
      label: '档位 2 滞停之冬优先于真结局（非暗线、情义 2 <= 2，即使满足全部真结局硬条件）',
      flags: [
        'story:sequel:cindy-truth',
        'story:sequel:confession-accepted',
        'story:sequel:mirror-accepted',
        'story:sequel:confessed-to-snow-elves',
        'story:sequel:ch4-reach-for-kesar',
        'story:sequel:red-hat-spared',
        'story:sequel:sword-reforged',
      ],
      expected: 'event-seq-70-end-winter',
    },
    {
      label: '档位 3 真结局「海滩之约」（情义 3、人心 5、全真结局硬条件）',
      flags: TRUE_ENDING_BASE_FLAGS,
      expected: 'event-seq-70-end-true',
    },
    {
      label: '档位 4 苦甜结局「无名守望」（情义 3、缺少 mirror-accepted）',
      flags: [
        'story:sequel:all-prisoners-saved',
        'story:sequel:ch4-reach-for-kesar',
        'story:sequel:cindy-truth',
        'story:sequel:confession-accepted',
        'story:sequel:confessed-to-snow-elves',
        'story:sequel:acknowledged-sandstorm',
        'story:sequel:sword-reforged',
      ],
      expected: 'event-seq-70-end-bittersweet',
    },
  ];
  for (const profile of profiles) {
    const eligible = endingEligibilitiesForFlags(profile.flags)
      .filter(([, value]) => value)
      .map(([eventId]) => eventId);
    assert.deepEqual(eligible, [profile.expected], `${profile.label}：期望仅 ${profile.expected} 满足条件`);
  }
});

test('续篇四结局条件边界矩阵（纯规则）：暗蚀/站边缺一不可、零标记默认落入滞停之冬、真结局任一硬条件或人心不足回退无名守望', () => {
  const profiles: readonly { label: string; flags: readonly string[]; expected: EndingEventId }[] = [
    {
      label: '零标记默认周目（[]）：暗蚀 0、情义 0 -> 滞停之冬',
      flags: [],
      expected: 'event-seq-70-end-winter',
    },
    {
      label: '暗蚀 >= 6 但未站边凯萨尔（情义 3）：不触发暗线 -> 无名守望',
      flags: [
        'story:sequel:rofi-threatened',
        'story:sequel:red-hat-killed',
        'story:sequel:bane-killed',
        'story:sequel:purge-hidden',
        'story:sequel:mirror-submitted',
        'story:sequel:all-prisoners-saved',
        'story:sequel:baskin-returned',
      ],
      expected: 'event-seq-70-end-bittersweet',
    },
    {
      label: '站边凯萨尔但暗蚀仅 5（< 6，情义 3）：不触发暗线 -> 无名守望',
      flags: [
        'story:sequel:ch4-side-with-kesar',
        'story:sequel:mirror-submitted',
        'story:sequel:all-prisoners-saved',
        'story:sequel:baskin-returned',
      ],
      expected: 'event-seq-70-end-bittersweet',
    },
    {
      label: '缺少 ch4-reach-for-kesar（即使人心 5、情义 3、有 mirror-accepted 与 sword-reforged）-> 无名守望',
      flags: [
        'story:sequel:all-prisoners-saved',
        'story:sequel:baskin-returned',
        'story:sequel:cindy-truth',
        'story:sequel:confession-accepted',
        'story:sequel:mirror-accepted',
        'story:sequel:confessed-to-snow-elves',
        'story:sequel:acknowledged-sandstorm',
        'story:sequel:sword-reforged',
      ],
      expected: 'event-seq-70-end-bittersweet',
    },
    {
      label: '缺少 sword-reforged（即使人心 5、情义 3、有 mirror-accepted 与 ch4-reach-for-kesar）-> 无名守望',
      flags: TRUE_ENDING_BASE_FLAGS.filter(flag => flag !== 'story:sequel:sword-reforged'),
      expected: 'event-seq-70-end-bittersweet',
    },
    {
      label: '人心 = 4 < 5 边界（满足三项硬条件且情义 3）-> 无名守望',
      flags: TRUE_ENDING_BASE_FLAGS.filter(flag => flag !== 'story:sequel:confessed-to-snow-elves'),
      expected: 'event-seq-70-end-bittersweet',
    },
  ];
  for (const profile of profiles) {
    const eligible = endingEligibilitiesForFlags(profile.flags)
      .filter(([, value]) => value)
      .map(([eventId]) => eventId);
    assert.deepEqual(eligible, [profile.expected], `${profile.label}：期望仅 ${profile.expected} 满足条件`);
  }
});

test('续篇自然通关：真实抉择与战斗触发真结局「海滩之约」', async () => {
  const epilogueLines = await withRuntime(async h => {
    await driveTrueEndingHooks(h);
    await advanceSequelQuest(h, 67, NEUTRAL_SEQUEL_CHOICES);
    await advanceSequelQuest(h, 68, NEUTRAL_SEQUEL_CHOICES);
    await advanceSequelQuest(h, 69, NEUTRAL_SEQUEL_CHOICES);
    return finishNaturalEnding(h, '真结局', 'event-seq-70-end-true');
  }, { progressThrough: 66, mainlineSave: 'mainline-complete-red-hat-killed' });

  assert.ok(epilogueLines.some(text => text.includes('贝思金再也没当过逃兵')));
  assert.equal(epilogueLines.some(text => text.includes('拉宾斯独自守着首都的首饰护具铺')), false);
  assert.equal(epilogueLines.some(text => text.includes('停战互市协定')), false);
  assert.equal(epilogueLines.some(text => text.includes('接管了潘德利的商路护卫行当')), false);
});

test('续篇自然通关：站边凯萨尔且暗蚀达 6 触发暗线结局，并走 #S68 站边演出', async () => {
  const { epilogueLines, sideLineSeen } = await withRuntime(async h => {
    await driveRofiHook(h, 'threaten');
    await driveMirrorHook(h, 'submitted');
    await advanceSequelQuest(h, 67, { 67: 'opt-2' });
    const sideLineSeen = h.log.dialogues.some(line => line.text.includes('这地方本来就只属于我们俩'));
    await advanceSequelQuest(h, 68, NEUTRAL_SEQUEL_CHOICES);
    await advanceSequelQuest(h, 69, NEUTRAL_SEQUEL_CHOICES);
    const lines = await finishNaturalEnding(h, '暗线结局', 'event-seq-70-end-dark');
    return { epilogueLines: lines, sideLineSeen };
  }, { progressThrough: 66, mainlineSave: 'mainline-complete-mirror-submitted' });

  assert.equal(sideLineSeen, true);
  assert.ok(epilogueLines.length >= 10);
});

test('续篇自然通关：情义 2 且满足全部真结局硬条件时优先落入滞停之冬', async () => {
  const winterSave = await withRuntime(async h => {
    assert.equal(h.session.status('quest-seq-01'), 'active');
    await driveRedHatHook(h, 'spared');
    await driveTrueEndingHooks(h);
    await runSequelMainline(h, { until: 69, choices: WINTER_ROUTE_CHOICES });
    return h.saveGame();
  }, { storySave: 'mainline-complete-purge-hidden', validateStages: false });

  await withRuntime(async h => {
    await finishNaturalEnding(h, '滞停之冬', 'event-seq-70-end-winter');
  }, { saved: JSON.parse(JSON.stringify(winterSave)) as typeof winterSave });
});

test('续篇自然通关：未满足真结局硬条件且情义充足时触发无名守望', async () => {
  await withRuntime(async h => {
    await finishNaturalEnding(h, '无名守望', 'event-seq-70-end-bittersweet');
  }, { progressThrough: 69, mainlineSave: 'mainline-complete-mirror-submitted' });
});

test('「坠落的兄长」（#S67）暗线选项门槛精确为 darkness >= 3：0 与 2 仅显 2 项，3 显 3 项无剧透且选后暗蚀达 6', async () => {
  const atZero = await runS67ChoiceWithSetup(async () => {});
  assert.equal(atZero.seenOptions.length, 2, 'darkness = 0 时仅呈现 2 个选项');
  assert.equal(atZero.seenOptions.some(opt => opt.label.includes('站到哥哥一边')), false);

  const atTwo = await runS67ChoiceWithSetup(async h => {
    await driveRofiHook(h, 'threaten');
    await driveRedHatHook(h, 'killed');
  }, undefined, 'mainline-complete-red-hat-killed');
  assert.equal(atTwo.seenOptions.length, 2, 'darkness = 2 边界仍不得暴露站边选项');
  assert.equal(atTwo.seenOptions.some(opt => opt.label.includes('站到哥哥一边')), false);

  const atThree = await runS67ChoiceWithSetup(async h => {
    await driveRofiHook(h, 'threaten');
    await driveRedHatHook(h, 'killed');
    await driveBaneHook(h, 'killed');
  }, 'opt-2', 'mainline-complete-red-hat-and-bane-killed');
  assert.equal(atThree.seenOptions.length, 3, 'darkness = 3 时应呈现全部 3 个选项');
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

test('「黑暗空间」（#S68）站边分支与暗蚀门槛解耦：仅持 ch4-side-with-kesar（暗蚀 3 < 6）仍走站边分支', () => {
  const script = content.campaign.scripts['event-seq-68-accept'];
  assert.ok(script, '缺少脚本 event-seq-68-accept');
  const entry = script.nodes.find(node => node.id === script.entry);
  assert.ok(entry && entry.exit.type === 'branch', 'event-seq-68-accept 入口应为分支节点');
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

test('存档/读档往返（SAVE_FORMAT = 101）：标记、任务状态与可观察四结局求值完全一致，读档后可完整触发真结局', async () => {
  assert.equal(SAVE_FORMAT, 101);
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
    assert.equal(saved.format, 101, '正式存档版本号必须为 SAVE_FORMAT = 101');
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