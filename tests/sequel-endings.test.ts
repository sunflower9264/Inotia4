import assert from 'node:assert/strict';
import test from 'node:test';
import type { ChoiceOption } from '../src/domain/content.ts';
import { SAVE_FORMAT } from '../src/domain/save-format.ts';
import {
  ENDING_EVENT_IDS,
  ENDING_FLAG_IDS,
  evaluateAllEndingEligibilities,
  evaluateEndingEligibility,
  eventOf,
  FORBIDDEN_META_TEXT_RE,
  forceAcceptQuest,
  forceCompleteQuestQuietly,
  interactPlacement,
  markEventsCompleted,
  setFlags,
  withRuntime,
  type EndingEventId,
  type EndingFlagId,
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

async function runEndingProfile(
  label: string,
  flags: readonly string[],
  expectedEventId: EndingEventId,
  expectedFlagId: EndingFlagId,
): Promise<void> {
  await withRuntime(async h => {
    h.director.holdTriggers();
    setFlags(h, flags);
    forceAcceptQuest(h, 'quest-seq-70');
    h.director.releaseTriggers();

    const dialogueCountBefore = h.log.dialogues.length;
    h.session.applyStoryCommands([{ type: 'quest', command: { type: 'script-complete', quest: 'quest-seq-70' } }]);

    const eligibleEndings = ENDING_EVENT_IDS.filter(id => {
      const ev = eventOf(id);
      return !ev.condition || h.session.evaluateCondition(ev.condition);
    });
    assert.deepEqual(
      eligibleEndings,
      [expectedEventId],
      `${label}：期望仅 ${expectedEventId} 满足条件，实际命中 [${eligibleEndings.join(', ')}]`,
    );

    await h.settle();

    const completedEndings = ENDING_EVENT_IDS.filter(id => h.session.runtimeState.completedEvents.includes(id));
    assert.deepEqual(completedEndings, [expectedEventId], `${label}：期望仅完成 ${expectedEventId}`);

    const writtenEndingFlags = ENDING_FLAG_IDS.filter(flag => h.session.flags.has(flag));
    assert.deepEqual(writtenEndingFlags, [expectedFlagId], `${label}：期望仅写入 ${expectedFlagId}`);

    const epilogueLines = h.log.dialogues.slice(dialogueCountBefore);
    assert.ok(epilogueLines.length >= 10, `${label}：${expectedEventId} 应完整播放结局演出与尾声文字卡`);
    const loc = h.session.storyWorld.currentLocation;
    assert.equal(loc?.map, 'berkel-capital', `${label}：结束后应安全落脚 berkel-capital`);
    assert.equal(loc?.x, 344, `${label}：落脚坐标 x 应为 344`);
    assert.equal(loc?.y, 312, `${label}：落脚坐标 y 应为 312`);
    assert.deepEqual(h.log.errors, []);
  });
}

async function runS67ChoiceWithFlags(flags: readonly string[], pickValue?: string) {
  let seenOptions: ChoiceOption[] = [];
  return withRuntime(
    async h => {
      h.director.holdTriggers();
      setFlags(h, flags);
      forceAcceptQuest(h, 'quest-seq-67');
      h.director.releaseTriggers();

      await interactPlacement(h, 'story-npc-seq-67-target');
      assert.deepEqual(h.log.errors, []);
      return {
        seenOptions,
        sidedWithKesar: h.session.flags.has('story:sequel:ch4-side-with-kesar'),
        endingEligibilities: evaluateAllEndingEligibilities(h),
      };
    },
    {
      chooseOption: options => {
        seenOptions = [...options];
        if (pickValue) return options.find(opt => opt.value === pickValue) ?? options[0];
        return options[0];
      },
    },
  );
}

async function runTrueEndingDialogueLines(extraFlags: readonly string[]): Promise<string[]> {
  return withRuntime(async h => {
    h.director.holdTriggers();
    setFlags(h, [...TRUE_ENDING_BASE_FLAGS, ...extraFlags]);
    forceAcceptQuest(h, 'quest-seq-70');
    h.director.releaseTriggers();

    const before = h.log.dialogues.length;
    h.session.applyStoryCommands([{ type: 'quest', command: { type: 'script-complete', quest: 'quest-seq-70' } }]);
    await h.settle();

    assert.ok(h.session.runtimeState.completedEvents.includes('event-seq-70-end-true'));
    assert.equal(h.session.flags.has('story:sequel:ending-true'), true);
    assert.deepEqual(h.log.errors, []);
    return h.log.dialogues.slice(before).map(line => line.text);
  });
}

test('续篇四结局严格优先级：暗线 > 滞停之冬 > 真结局 > 无名守望', async () => {
  await runEndingProfile(
    '档位 1 暗线优先于滞停之冬（暗蚀 6 + 站边凯萨尔，情义 0）',
    [
      'story:sequel:ch4-side-with-kesar',
      'story:sequel:mirror-submitted',
      'story:sequel:rofi-threatened',
    ],
    'event-seq-70-end-dark',
    'story:sequel:ending-dark',
  );

  await runEndingProfile(
    '档位 2 滞停之冬优先于真结局（非暗线、情义 2 <= 2，即使满足全部真结局硬条件）',
    [
      'story:sequel:cindy-truth',
      'story:sequel:confession-accepted',
      'story:sequel:mirror-accepted',
      'story:sequel:confessed-to-snow-elves',
      'story:sequel:ch4-reach-for-kesar',
      'story:sequel:red-hat-spared',
      'story:sequel:sword-reforged',
    ],
    'event-seq-70-end-winter',
    'story:sequel:ending-winter',
  );

  await runEndingProfile(
    '档位 3 真结局「海滩之约」（情义 3、人心 5、全真结局硬条件）',
    TRUE_ENDING_BASE_FLAGS,
    'event-seq-70-end-true',
    'story:sequel:ending-true',
  );

  await runEndingProfile(
    '档位 4 苦甜结局「无名守望」（情义 3、缺少 mirror-accepted）',
    [
      'story:sequel:all-prisoners-saved',
      'story:sequel:ch4-reach-for-kesar',
      'story:sequel:cindy-truth',
      'story:sequel:confession-accepted',
      'story:sequel:confessed-to-snow-elves',
      'story:sequel:acknowledged-sandstorm',
      'story:sequel:sword-reforged',
    ],
    'event-seq-70-end-bittersweet',
    'story:sequel:ending-bittersweet',
  );
});

test('续篇结局边界矩阵：暗蚀/站边缺一不可、零标记默认落入滞停之冬、真结局任一硬条件或人心不足回退无名守望', async () => {
  await runEndingProfile(
    '零标记默认周目（[]）：暗蚀 0、情义 0 -> 滞停之冬',
    [],
    'event-seq-70-end-winter',
    'story:sequel:ending-winter',
  );

  await runEndingProfile(
    '暗蚀 >= 6 但未站边凯萨尔（情义 3）：不触发暗线 -> 无名守望',
    [
      'story:sequel:rofi-threatened',
      'story:sequel:red-hat-killed',
      'story:sequel:bane-killed',
      'story:sequel:purge-hidden',
      'story:sequel:mirror-submitted',
      'story:sequel:all-prisoners-saved',
      'story:sequel:baskin-returned',
    ],
    'event-seq-70-end-bittersweet',
    'story:sequel:ending-bittersweet',
  );

  await runEndingProfile(
    '站边凯萨尔但暗蚀仅 5（< 6，情义 3）：不触发暗线 -> 无名守望',
    [
      'story:sequel:ch4-side-with-kesar',
      'story:sequel:mirror-submitted',
      'story:sequel:all-prisoners-saved',
      'story:sequel:baskin-returned',
    ],
    'event-seq-70-end-bittersweet',
    'story:sequel:ending-bittersweet',
  );

  await runEndingProfile(
    '缺少 ch4-reach-for-kesar（即使人心 5、情义 3、有 mirror-accepted 与 sword-reforged）-> 无名守望',
    [
      'story:sequel:all-prisoners-saved',
      'story:sequel:baskin-returned',
      'story:sequel:cindy-truth',
      'story:sequel:confession-accepted',
      'story:sequel:mirror-accepted',
      'story:sequel:confessed-to-snow-elves',
      'story:sequel:acknowledged-sandstorm',
      'story:sequel:sword-reforged',
    ],
    'event-seq-70-end-bittersweet',
    'story:sequel:ending-bittersweet',
  );

  await runEndingProfile(
    '缺少 sword-reforged（即使人心 5、情义 3、有 mirror-accepted 与 ch4-reach-for-kesar）-> 无名守望',
    TRUE_ENDING_BASE_FLAGS.filter(flag => flag !== 'story:sequel:sword-reforged'),
    'event-seq-70-end-bittersweet',
    'story:sequel:ending-bittersweet',
  );

  await runEndingProfile(
    '人心 = 4 < 5 边界（满足三项硬条件且情义 3）-> 无名守望',
    TRUE_ENDING_BASE_FLAGS.filter(flag => flag !== 'story:sequel:confessed-to-snow-elves'),
    'event-seq-70-end-bittersweet',
    'story:sequel:ending-bittersweet',
  );
});

test('「坠落的兄长」（#S67）暗线选项门槛精确为 darkness >= 3：0 与 2 仅显 2 项，3 显 3 项无剧透且选后暗蚀达 6', async () => {
  const atZero = await runS67ChoiceWithFlags([]);
  assert.equal(atZero.seenOptions.length, 2, 'darkness = 0 时仅呈现 2 个选项');
  assert.equal(atZero.seenOptions.some(opt => opt.label.includes('站到哥哥一边')), false);

  const atTwo = await runS67ChoiceWithFlags([
    'story:sequel:rofi-threatened',
    'story:sequel:red-hat-killed',
  ]);
  assert.equal(atTwo.seenOptions.length, 2, 'darkness = 2 边界仍不得暴露站边选项');
  assert.equal(atTwo.seenOptions.some(opt => opt.label.includes('站到哥哥一边')), false);

  const atThree = await runS67ChoiceWithFlags(
    [
      'story:sequel:rofi-threatened',
      'story:sequel:red-hat-killed',
      'story:sequel:bane-killed',
    ],
    'opt-2',
  );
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

test('「黑暗空间」（#S68）站边分支与暗蚀门槛解耦：仅持 ch4-side-with-kesar（暗蚀 3 < 6）仍走站边演出', async () => {
  const runSeq68Accept = (flags: readonly string[]) =>
    withRuntime(async h => {
      h.director.holdTriggers();
      setFlags(h, flags);
      forceCompleteQuestQuietly(h, 'quest-seq-67');
      markEventsCompleted(h, ['event-seq-67-complete']);
      h.director.releaseTriggers();

      const darkEndingEligible = evaluateEndingEligibility(h, 'event-seq-70-end-dark');
      await h.director.notify('event', 'event-seq-67-complete', h.session.storyWorld.currentLocation?.map);
      await h.settle();

      assert.ok(h.session.runtimeState.completedEvents.includes('event-seq-68-accept'));
      assert.equal(h.session.status('quest-seq-68'), 'active');
      assert.deepEqual(h.log.errors, []);
      return {
        darkEndingEligible,
        dialogues: h.log.dialogues.map(line => line.text),
      };
    });

  const sidedLowDarkness = await runSeq68Accept(['story:sequel:ch4-side-with-kesar']);
  assert.equal(sidedLowDarkness.darkEndingEligible, false, '仅持 ch4-side-with-kesar 时暗蚀仅 3，不应满足暗线结局');
  assert.ok(
    sidedLowDarkness.dialogues.some(text => text.includes('这地方本来就只属于我们俩')),
    '即使暗蚀 < 6，只要站边凯萨尔，#S68 仍须走站边分支对白',
  );
  assert.equal(
    sidedLowDarkness.dialogues.some(text => text.includes('我的光在这里变弱了')),
    false,
  );

  const regular = await runSeq68Accept([]);
  assert.ok(
    regular.dialogues.some(text => text.includes('我的光在这里变弱了')),
    '未站边凯萨尔时 #S68 应走常规分支对白',
  );
  assert.equal(
    regular.dialogues.some(text => text.includes('这地方本来就只属于我们俩')),
    false,
  );
});

test('条件尾声卡独立贡献：三项盟友标记（兽人同盟 / 放走红帽 / 送贝思金回家）各自独立影响真结局尾声卡且无元文本', async () => {
  const baseline = await runTrueEndingDialogueLines([]);
  const orcOnly = await runTrueEndingDialogueLines(['story:sequel:orc-alliance-secured']);
  const redHatOnly = await runTrueEndingDialogueLines(['story:sequel:red-hat-spared']);
  const baskinOnly = await runTrueEndingDialogueLines(['story:sequel:baskin-returned']);
  const allThree = await runTrueEndingDialogueLines([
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
    'story:sequel:confessed-to-snow-elves',
    'story:sequel:all-prisoners-saved',
    'story:sequel:sword-reforged',
    'story:sequel:ch4-reach-for-kesar',
  ] as const;

  const { roundtripped, eligibilitiesBefore } = await withRuntime(h => {
    h.director.holdTriggers();
    setFlags(h, trackedFlags);
    forceCompleteQuestQuietly(h, 'quest-seq-01');
    forceAcceptQuest(h, 'quest-seq-02');
    h.placeAtDestination({ map: 'berkel-capital', x: 344, y: 312, facing: 'south' });
    h.director.releaseTriggers();

    const eligibilitiesBefore = evaluateAllEndingEligibilities(h);
    const saved = h.saveGame();
    assert.equal(saved.format, 101, '正式存档版本号必须为 SAVE_FORMAT = 101');
    return {
      roundtripped: JSON.parse(JSON.stringify(saved)) as typeof saved,
      eligibilitiesBefore,
    };
  });

  await withRuntime(
    async restored => {
      for (const flag of trackedFlags) {
        assert.equal(restored.session.flags.has(flag), true, `读档后应保留标记 ${flag}`);
      }
      assert.equal(restored.session.status('quest-seq-01'), 'completed');
      assert.equal(restored.session.status('quest-seq-02'), 'active');

      const eligibilitiesAfter = evaluateAllEndingEligibilities(restored);
      assert.deepEqual(eligibilitiesAfter, eligibilitiesBefore);
      assert.deepEqual(eligibilitiesAfter, [
        ['event-seq-70-end-dark', false],
        ['event-seq-70-end-winter', false],
        ['event-seq-70-end-true', true],
        ['event-seq-70-end-bittersweet', false],
      ]);

      restored.director.holdTriggers();
      forceAcceptQuest(restored, 'quest-seq-70');
      restored.director.releaseTriggers();
      restored.session.applyStoryCommands([{ type: 'quest', command: { type: 'script-complete', quest: 'quest-seq-70' } }]);
      await restored.settle();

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
