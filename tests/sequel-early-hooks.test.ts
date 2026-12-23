import assert from 'node:assert/strict';
import test from 'node:test';
import type { StoryNode } from '../src/domain/story-graph.ts';
import type { PerformanceAction } from '../src/domain/story-performance.ts';
import {
  acceptSequelQuestAtGiver,
  activeEncounterByPrefix,
  completeQuestAtDeliveryPlace,
  driveBaneHook,
  driveCindyHook,
  driveConfessionHook,
  driveMirrorHook,
  drivePrisonEscapeToQuest83,
  drivePurgeHook,
  driveRedHatHook,
  driveRinoenArrivalChain,
  driveRofiHook,
  ensureQuest80Active,
  eventOf,
  FORBIDDEN_META_TEXT_RE,
  interactPlacement,
  PATCHED_EARLY_HOOK_SCRIPTS,
  placeAt,
  recordStageActors,
  sequelContent as content,
  winActiveEncounter,
  withRuntime,
  type SequelMainlineSaveId,
  type SequelProgressThrough,
} from './support/sequel-test-helpers.ts';

type PresentationAction = StoryNode['presentation'][number];

async function runRedHatHookAndPrisonEscape(choice: 'opt-0' | 'opt-1') {
  const stageActions: PerformanceAction[] = [];
  let recordingEvent141 = false;
  return withRuntime(
    async h => {
      await driveRedHatHook(h, choice === 'opt-0' ? 'spared' : 'killed');
      assert.ok(h.session.runtimeState.completedEvents.includes('event-135'), 'event-135 应完成');

      const sparedFlag = h.session.flags.has('story:sequel:red-hat-spared');
      const killedFlag = h.session.flags.has('story:sequel:red-hat-killed');

      await ensureQuest80Active(h);
      assert.equal(h.session.status('quest-80'), 'active', '“潜入警卫哨所”应已自然接取');
      h.director.holdTriggers();
      h.placeAtDestination({ map: 'guardpost-floor-3-de2fa89d', x: 136, y: 232, facing: 'south' });
      h.director.releaseTriggers();

      await h.director.enterRegion('event-140', 'guardpost-floor-3-de2fa89d');
      await h.settle();
      assert.ok(activeEncounterByPrefix(h, 'event-140-battle'), 'event-140 应开启 event-140-battle');

      const dialogueCountBefore141 = h.log.dialogues.length;
      recordingEvent141 = true;
      await winActiveEncounter(h, 'event-140-battle');
      recordingEvent141 = false;

      const dialogues141 = h.log.dialogues.slice(dialogueCountBefore141);
      const actors141 = recordStageActors(stageActions);
      assert.deepEqual(h.log.errors, []);

      return {
        sparedFlag,
        killedFlag,
        bossAppearedInEvent141: actors141.has('redhood-bandits-boss-5083cde5'),
        bossSpokeInEvent141: dialogues141.some(line => line.speaker.includes('红帽')),
        soloNarrationPlayed: dialogues141.some(line => line.text.includes('趁狱卒靠近牢门时将其制伏')),
        event141Completed: h.session.runtimeState.completedEvents.includes('event-141'),
        quest83Status: h.session.status('quest-83'),
      };
    },
    {
      storySave: 'hook-2-before-red-hat',
      onStageAction: action => {
        if (recordingEvent141) stageActions.push(action);
      },
    },
  );
}

async function runEvent142WithRedHatFlag(flag: 'story:sequel:red-hat-spared' | 'story:sequel:red-hat-killed') {
  const stageActions: PerformanceAction[] = [];
  let recording = false;
  return withRuntime(
    async h => {
      await driveRedHatHook(h, flag === 'story:sequel:red-hat-spared' ? 'spared' : 'killed');
      await drivePrisonEscapeToQuest83(h);

      const dialogueStart = h.log.dialogues.length;
      recording = true;
      placeAt(h, 'pendrik-village-14276a64', 88, 200);
      assert.equal(await h.fireStoryEvent(eventOf('event-142')), true, '应触发 event-142');
      await h.settle();
      recording = false;
      assert.deepEqual(h.log.errors, []);
      return {
        completed: h.session.runtimeState.completedEvents.includes('event-142'),
        bossAppeared: recordStageActors(stageActions).has('redhood-bandits-boss-5083cde5'),
        bossSpoke: h.log.dialogues.slice(dialogueStart).some(line => line.speaker.includes('头领')),
      };
    },
    {
      storySave: 'hook-2-before-red-hat',
      onStageAction: action => { if (recording) stageActions.push(action); },
    },
  );
}

async function runEvent147WithRedHatFlag(flag: 'story:sequel:red-hat-spared' | 'story:sequel:red-hat-killed') {
  const stageActions: PerformanceAction[] = [];
  let recording = false;
  return withRuntime(
    async h => {
      await driveRedHatHook(h, flag === 'story:sequel:red-hat-spared' ? 'spared' : 'killed');
      await driveBaneHook(h, 'spared');

      const dialogueStart = h.log.dialogues.length;
      h.queueChoices('option-0');
      placeAt(h, 'south-pendrik-6312caf9', 488, 90);
      recording = true;
      assert.equal(await h.fireStoryEvent(eventOf('event-193')), true, '应触发 event-193');
      await h.settle();
      recording = false;
      assert.deepEqual(h.log.errors, []);
      return {
        completed: h.session.runtimeState.completedEvents.includes('event-147'),
        bossAppeared: recordStageActors(stageActions).has('redhood-bandits-boss-5083cde5'),
        bossSpoke: h.log.dialogues.slice(dialogueStart).some(line => line.speaker.includes('头领')),
      };
    },
    {
      storySave: 'hook-2-before-red-hat',
      onStageAction: action => { if (recording) stageActions.push(action); },
    },
  );
}

async function runConfessionBranch(cindyFlag: 'truth' | 'lied', choice: 'opt-0' | 'opt-1') {
  return withRuntime(
    async h => {
      assert.equal(
        h.session.flags.has(cindyFlag === 'truth' ? 'story:sequel:cindy-truth' : 'story:sequel:cindy-lied'),
        true,
        `合法告白前存档应已写入辛迪 ${cindyFlag} 标记`,
      );
      await driveConfessionHook(h, choice === 'opt-0' ? 'accepted' : 'declined');
      assert.deepEqual(h.log.errors, []);

      return {
        acceptedFlag: h.session.flags.has('story:sequel:confession-accepted'),
        declinedFlag: h.session.flags.has('story:sequel:confession-declined'),
        shockedLineSpoken: h.log.dialogues.some(line => line.text.includes('黑暗教团？你知道我是黑暗教团的人了')),
        eventCompleted: h.session.runtimeState.completedEvents.includes('event-372'),
      };
    },
    {
      storySave: cindyFlag === 'truth' ? 'hook-6-before-confession' : 'hook-6-before-confession-cindy-lied',
    },
  );
}

function scanPresentationAction(
  location: string,
  action: PresentationAction,
  checkText: (loc: string, text: string | undefined) => void,
): void {
  if (action.type === 'dialogue') {
    checkText(`${location}.dialogue`, action.text);
  } else if (action.type === 'instant-message') {
    checkText(`${location}.instant`, action.text);
  } else if (action.type === 'choice') {
    checkText(`${location}.choice.prompt`, action.prompt);
    checkText(`${location}.choice.desc`, action.description);
    for (const option of action.options) {
      checkText(`${location}.choice.${option.value}.label`, option.label);
      if (option.lines) {
        for (let i = 0; i < option.lines.length; i++) {
          checkText(`${location}.choice.${option.value}.lines[${i}]`, option.lines[i]!.text);
        }
      }
    }
  } else if (action.type === 'parallel') {
    for (let i = 0; i < action.actions.length; i++) {
      scanPresentationAction(`${location}.parallel[${i}]`, action.actions[i]!, checkText);
    }
  }
}

test('早中期抉择 Hook 1（event-quest-29-negotiation）：逼供写入 rofi-threatened，买路写入 rofi-bribed', async () => {
  await withRuntime(async h => {
    assert.equal(h.session.status('quest-29'), 'available');
    await driveRofiHook(h, 'threaten');
    assert.equal(h.session.flags.has('story:sequel:rofi-threatened'), true);
    assert.equal(h.session.flags.has('story:sequel:rofi-bribed'), false);
    assert.deepEqual(h.log.errors, []);
  }, { storySave: 'hook-1-before-goblin-chef' });

  await withRuntime(async h => {
    assert.equal(h.session.status('quest-29'), 'available');
    assert.ok(h.session.money >= 100, '“哥布林厨师”前的合法存档应已持有买路路费');
    await driveRofiHook(h, 'bribe');
    assert.equal(h.session.flags.has('story:sequel:rofi-bribed'), true);
    assert.equal(h.session.flags.has('story:sequel:rofi-threatened'), false);
    assert.deepEqual(h.log.errors, []);
  }, { storySave: 'hook-1-before-goblin-chef' });
});

test('合法存档衔接：“狼人的恢复”完成后已自然接取“离开的狼人”，交付后取得路费', async () => {
  await withRuntime(async h => {
    assert.equal(h.session.status('quest-53'), 'completed');
    assert.equal(h.session.status('quest-54'), 'ready', 'event-67 应已自然接取“离开的狼人”并进入待交付');
    const moneyBefore = h.session.money;
    await completeQuestAtDeliveryPlace(h, 'quest-54');
    assert.equal(h.session.status('quest-54'), 'completed');
    assert.ok(h.session.money > moneyBefore, '交付“离开的狼人”应获得金钱奖励');
    assert.deepEqual(h.log.errors, []);
  }, { storySave: 'after-wolf-recovery' });
});

test('早中期抉择 Hook 2（event-135）与越狱（event-141）：放走由头领劫狱，击杀改走单人越狱且两侧均开启 quest-83', async () => {
  const spared = await runRedHatHookAndPrisonEscape('opt-0');
  assert.equal(spared.sparedFlag, true);
  assert.equal(spared.killedFlag, false);
  assert.equal(spared.event141Completed, true);
  assert.equal(spared.bossAppearedInEvent141, true);
  assert.equal(spared.bossSpokeInEvent141, true);
  assert.equal(spared.soloNarrationPlayed, false);
  assert.equal(spared.quest83Status, 'ready');

  const killed = await runRedHatHookAndPrisonEscape('opt-1');
  assert.equal(killed.sparedFlag, false);
  assert.equal(killed.killedFlag, true);
  assert.equal(killed.event141Completed, true);
  assert.equal(killed.bossAppearedInEvent141, false);
  assert.equal(killed.bossSpokeInEvent141, false);
  assert.equal(killed.soloNarrationPlayed, true);
  assert.equal(killed.quest83Status, 'ready');
});

test('Hook 2 后续事件（event-142 / event-147）红帽头领死后不复活，放走时原样出场', async () => {
  const ev142Killed = await runEvent142WithRedHatFlag('story:sequel:red-hat-killed');
  assert.equal(ev142Killed.completed, true);
  assert.equal(ev142Killed.bossAppeared, false);
  assert.equal(ev142Killed.bossSpoke, false);

  const ev142Spared = await runEvent142WithRedHatFlag('story:sequel:red-hat-spared');
  assert.equal(ev142Spared.completed, true);
  assert.equal(ev142Spared.bossAppeared, true);

  const ev147Killed = await runEvent147WithRedHatFlag('story:sequel:red-hat-killed');
  assert.equal(ev147Killed.completed, true);
  assert.equal(ev147Killed.bossAppeared, false);
  assert.equal(ev147Killed.bossSpoke, false);

  const ev147Spared = await runEvent147WithRedHatFlag('story:sequel:red-hat-spared');
  assert.equal(ev147Spared.completed, true);
  assert.equal(ev147Spared.bossAppeared, true);
});

test('早中期抉择 Hook 3（event-145）：打晕贝恩写入 bane-spared，灭口写入 bane-killed', async () => {
  const cases = [
    { choice: 'spared' as const, expected: 'story:sequel:bane-spared', opposite: 'story:sequel:bane-killed' },
    { choice: 'killed' as const, expected: 'story:sequel:bane-killed', opposite: 'story:sequel:bane-spared' },
  ];

  for (const spec of cases) {
    await withRuntime(async h => {
      await driveBaneHook(h, spec.choice);
      assert.ok(h.session.runtimeState.completedEvents.includes('event-143'));
      assert.ok(h.session.runtimeState.completedEvents.includes('event-145'));
      assert.equal(h.session.flags.has(spec.expected), true);
      assert.equal(h.session.flags.has(spec.opposite), false);
      assert.deepEqual(h.log.errors, []);
    }, { storySave: 'hook-3-before-bane' });
  }
});

test('早中期抉择 Hook 4（event-174）：如实上报写入 purge-warned，隐瞒不报写入 purge-hidden', async () => {
  const cases = [
    { choice: 'warned' as const, expected: 'story:sequel:purge-warned', opposite: 'story:sequel:purge-hidden' },
    { choice: 'hidden' as const, expected: 'story:sequel:purge-hidden', opposite: 'story:sequel:purge-warned' },
  ];

  for (const spec of cases) {
    await withRuntime(async h => {
      await drivePurgeHook(h, spec.choice);
      assert.ok(h.session.runtimeState.completedEvents.includes('event-174'));
      assert.equal(h.session.flags.has(spec.expected), true);
      assert.equal(h.session.flags.has(spec.opposite), false);
      assert.deepEqual(h.log.errors, []);
    }, { storySave: 'hook-4-before-purge' });
  }
});

test('早中期抉择 Hook 5（event-256）：坦白身份写入 cindy-truth，继续隐瞒写入 cindy-lied', async () => {
  await withRuntime(async h => {
    assert.equal(h.session.status('quest-184'), 'active', '“野草莓”完成后应已自然接取“前往罗尼恩”');
    await driveRinoenArrivalChain(h);
    assert.equal(h.session.status('quest-185'), 'completed');
    assert.equal(h.session.status('quest-186'), 'completed');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-209'));
    assert.ok(h.session.runtimeState.completedEvents.includes('event-210'));
    assert.ok(h.session.runtimeState.completedEvents.includes('event-211'));
    assert.deepEqual(h.log.errors, []);
  }, { storySave: 'hook-5-rinoen-arrival' });

  const cases = [
    { choice: 'truth' as const, expected: 'story:sequel:cindy-truth', opposite: 'story:sequel:cindy-lied' },
    { choice: 'lied' as const, expected: 'story:sequel:cindy-lied', opposite: 'story:sequel:cindy-truth' },
  ];

  for (const spec of cases) {
    await withRuntime(async h => {
      await driveCindyHook(h, spec.choice);
      assert.ok(h.session.runtimeState.completedEvents.includes('event-256'));
      assert.equal(h.session.flags.has(spec.expected), true);
      assert.equal(h.session.flags.has(spec.opposite), false);
      assert.deepEqual(h.log.errors, []);
    }, { storySave: 'hook-5-reunion' });
  }
});

test('早中期抉择 Hook 6（event-372）：回应告白双向标记生效，且 cindy-truth 跳过凯恩震惊身份台词', async () => {
  const liedAccept = await runConfessionBranch('lied', 'opt-0');
  assert.equal(liedAccept.eventCompleted, true);
  assert.equal(liedAccept.shockedLineSpoken, true);
  assert.equal(liedAccept.acceptedFlag, true);
  assert.equal(liedAccept.declinedFlag, false);

  const truthDecline = await runConfessionBranch('truth', 'opt-1');
  assert.equal(truthDecline.eventCompleted, true);
  assert.equal(truthDecline.shockedLineSpoken, false);
  assert.equal(truthDecline.acceptedFlag, false);
  assert.equal(truthDecline.declinedFlag, true);

  const truthAccept = await runConfessionBranch('truth', 'opt-0');
  assert.equal(truthAccept.eventCompleted, true);
  assert.equal(truthAccept.shockedLineSpoken, false);
  assert.equal(truthAccept.acceptedFlag, true);
  assert.equal(truthAccept.declinedFlag, false);
});

test('早中期抉择 Hook 7（event-370）：直面体内黑暗三选项分别写入 mirror-denied / mirror-accepted / mirror-submitted', async () => {
  const mirrorFlags = [
    'story:sequel:mirror-denied',
    'story:sequel:mirror-accepted',
    'story:sequel:mirror-submitted',
  ] as const;
  const cases = [
    { choice: 'denied' as const, expected: 'story:sequel:mirror-denied' },
    { choice: 'accepted' as const, expected: 'story:sequel:mirror-accepted' },
    { choice: 'submitted' as const, expected: 'story:sequel:mirror-submitted' },
  ];

  for (const spec of cases) {
    await withRuntime(async h => {
      await driveMirrorHook(h, spec.choice);
      assert.ok(h.session.runtimeState.completedEvents.includes('event-370'));
      assert.deepEqual(
        mirrorFlags.filter(flag => h.session.flags.has(flag)),
        [spec.expected],
      );
      assert.deepEqual(h.log.errors, []);
    }, { storySave: 'hook-6-before-confession' });
  }
});

test('早中期抉择在续篇第 1–4 章实机回调分支生效（Ch1 鑫迪坦白 / Ch2 贝恩后续 / Ch3 告白回应 / Ch4 红帽驰援）', async () => {
  const scenarios: readonly {
    readonly label: string;
    readonly questId: string;
    readonly progressThrough: SequelProgressThrough;
    readonly phase: 'accept' | 'complete';
    readonly placementId: string;
    readonly flag: string;
    readonly falseMainlineSave: SequelMainlineSaveId;
    readonly choice?: string;
    readonly expectedWhenSet: string;
    readonly expectedWhenUnset?: string;
  }[] = [
    {
      label: 'Ch1 seq-12 Hook 5 (cindy-truth)',
      questId: 'quest-seq-12',
      progressThrough: 11,
      phase: 'complete',
      placementId: 'story-npc-seq-12-target',
      flag: 'story:sequel:cindy-truth',
      falseMainlineSave: 'mainline-complete-cindy-lied',
      expectedWhenSet: '我早该知道你不是贝勒塞的人了。不过……你那时候没有骗我，这就够了。',
    },
    {
      label: 'Ch2 seq-15 Hook 3 (bane-spared)',
      questId: 'quest-seq-15',
      progressThrough: 14,
      phase: 'accept',
      placementId: 'story-npc-seq-15-giver',
      flag: 'story:sequel:bane-spared',
      falseMainlineSave: 'mainline-complete-bane-killed',
      expectedWhenSet: '先前囤粮盘剥村子的贝恩，前阵子被人打晕',
    },
    {
      label: 'Ch3 seq-39 Hook 6 (confession-accepted)',
      questId: 'quest-seq-39',
      progressThrough: 32,
      phase: 'complete',
      placementId: 'story-npc-seq-39-target',
      flag: 'story:sequel:confession-accepted',
      falseMainlineSave: 'mainline-complete-confession-declined',
      choice: 'opt-0',
      expectedWhenSet: '那时候你说不会离开。现在换我留在这里等你出来，凯恩。',
      expectedWhenUnset: '我知道你从不轻易答应谁，也不是要你替我背什么责任。',
    },
    {
      label: 'Ch4 seq-60 Hook 2 (red-hat-spared)',
      questId: 'quest-seq-60',
      progressThrough: 59,
      phase: 'accept',
      placementId: 'story-npc-seq-60-giver',
      flag: 'story:sequel:red-hat-spared',
      falseMainlineSave: 'mainline-complete-red-hat-killed',
      expectedWhenSet: '别紧张，不是来抢劫的。',
    },
  ];

  for (const spec of scenarios) {
    const run = (withFlag: boolean) =>
      withRuntime(async h => {
        assert.equal(
          h.session.flags.has(spec.flag),
          withFlag,
          `${spec.label} 应使用${withFlag ? '含该标记' : '不含该标记'}的合法通关存档`,
        );
        const dialogueStart = h.log.dialogues.length;
        if (spec.phase === 'complete') {
          await acceptSequelQuestAtGiver(h, Number(spec.questId.slice('quest-seq-'.length)));
        }
        if (spec.choice) h.queueChoices(spec.choice);
        await interactPlacement(h, spec.placementId);
        assert.deepEqual(h.log.errors, [], `${spec.label} 不应产生运行错误`);
        return h.log.dialogues.slice(dialogueStart).map(line => line.text);
      }, {
        progressThrough: spec.progressThrough,
        mainlineSave: withFlag ? 'mainline-complete-default' : spec.falseMainlineSave,
      });

    const linesWithFlag = await run(true);
    const linesWithoutFlag = await run(false);
    assert.ok(
      linesWithFlag.some(text => text.includes(spec.expectedWhenSet)),
      `${spec.label} 持有 ${spec.flag} 时应触发专属回调台词`,
    );
    assert.equal(
      linesWithoutFlag.some(text => text.includes(spec.expectedWhenSet)),
      false,
      `${spec.label} 未持有 ${spec.flag} 时不应触发专属回调台词`,
    );
    if (spec.expectedWhenUnset) {
      assert.ok(
        linesWithoutFlag.some(text => text.includes(spec.expectedWhenUnset!)),
        `${spec.label} 未持有 ${spec.flag} 时应走回退台词`,
      );
    }
  }
});

test('零元文本与零剧透泄漏：全量 70 续篇任务、14 分组、187 续篇脚本及全部 11 份早中期补丁脚本', () => {
  const sequelQuests = content.campaign.quests.filter(q => q.id.startsWith('quest-seq-'));
  const sequelGroups = content.campaign.questGroups.filter(g => g.id.startsWith('sequel-group-'));
  const sequelScriptIds = Object.keys(content.campaign.scripts).filter(id => id.startsWith('event-seq-'));

  assert.equal(sequelQuests.length, 70);
  assert.equal(sequelGroups.length, 14);
  assert.equal(sequelScriptIds.length, 187);
  assert.equal(PATCHED_EARLY_HOOK_SCRIPTS.length, 11);

  const leaks: string[] = [];
  const checkText = (location: string, text: string | undefined): void => {
    if (!text) return;
    const match = FORBIDDEN_META_TEXT_RE.exec(text);
    if (match) leaks.push(`${location} 命中「${match[0]}」: ${text.slice(0, 60)}`);
  };

  for (const quest of sequelQuests) {
    checkText(`${quest.id}.title`, quest.title);
    checkText(`${quest.id}.description`, quest.description);
    checkText(`${quest.id}.guidance.available`, quest.guidance?.available);
    checkText(`${quest.id}.guidance.active`, quest.guidance?.active);
    checkText(`${quest.id}.guidance.ready`, quest.guidance?.ready);
    checkText(`${quest.id}.progressText`, quest.progressText);
    checkText(`${quest.id}.completeText`, quest.completeText);
  }
  for (const group of sequelGroups) {
    checkText(`${group.id}.title`, group.title);
  }

  for (const scriptId of [...sequelScriptIds, ...PATCHED_EARLY_HOOK_SCRIPTS]) {
    const script = content.campaign.scripts[scriptId];
    assert.ok(script, `缺少脚本 ${scriptId}`);
    for (const node of script.nodes) {
      for (const action of node.presentation) {
        scanPresentationAction(`${scriptId}/${node.id}`, action, checkText);
      }
    }
  }

  assert.deepEqual(leaks, [], `发现元文本/剧透泄漏（共 ${leaks.length} 处）：\n${leaks.slice(0, 10).join('\n')}`);
});