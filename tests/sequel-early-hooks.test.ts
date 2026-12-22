import assert from 'node:assert/strict';
import test from 'node:test';
import type { StoryNode } from '../src/domain/story-graph.ts';
import type { PerformanceAction } from '../src/domain/story-performance.ts';
import { findVisibleEntity, type QuestHarness } from './support/quest-content-helpers.ts';
import {
  acceptAvailableQuest,
  activeEncounterByPrefix,
  FORBIDDEN_META_TEXT_RE,
  interactPlacement,
  PATCHED_EARLY_HOOK_SCRIPTS,
  placeAt,
  recordStageActors,
  sequelContent as content,
  setFlags,
  winActiveEncounter,
  withRuntime,
  type SequelProgressThrough,
} from './support/sequel-test-helpers.ts';

function prepareQuest219Ready(h: QuestHarness): void {
  acceptAvailableQuest(h, 'quest-214');
  if (h.session.status('quest-214') !== 'ready') {
    h.session.applyStoryCommands([{ type: 'item-give', item: 'prescription', quantity: 1 }]);
  }
  assert.equal(h.session.status('quest-214'), 'ready', 'quest-214 交付处方后应 ready');
  assert.equal(h.session.complete('quest-214'), true, '应完成 quest-214');

  acceptAvailableQuest(h, 'quest-215');
  h.session.applyStoryCommands([{ type: 'quest', command: { type: 'script-complete', quest: 'quest-215' } }]);
  assert.equal(h.session.status('quest-215'), 'completed', 'quest-215 应完成');

  acceptAvailableQuest(h, 'quest-216');
  if (h.session.status('quest-216') !== 'ready') {
    h.session.applyStoryCommands([{ type: 'item-give', item: 'oogle-queen-s-charm-pouch', quantity: 1 }]);
  }
  assert.equal(h.session.status('quest-216'), 'ready', 'quest-216 交付魔力袋后应 ready');
  assert.equal(h.session.complete('quest-216'), true, '应完成 quest-216');

  acceptAvailableQuest(h, 'quest-219');
  assert.equal(h.session.status('quest-219'), 'ready', 'quest-219 接取后应 ready');
}

type PresentationAction = StoryNode['presentation'][number];

async function runRedHatHookAndPrisonEscape(choice: 'opt-0' | 'opt-1') {
  const stageActions: PerformanceAction[] = [];
  let recordingEvent141 = false;
  return withRuntime(
    async h => {
      placeAt(h, 'redhoods-boss-room-c9f73fd1', 152, 168);
      h.queueChoices(choice);
      await h.director.notify('battle', 'defeat:enemy-redhood-bandits-boss-1', 'redhoods-boss-room-c9f73fd1');
      await h.settle();
      assert.ok(h.session.runtimeState.completedEvents.includes('event-135'), 'event-135 应完成');

      const sparedFlag = h.session.flags.has('story:sequel:red-hat-spared');
      const killedFlag = h.session.flags.has('story:sequel:red-hat-killed');

      h.director.holdTriggers();
      acceptAvailableQuest(h, 'quest-80');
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
      onStageAction: action => {
        if (recordingEvent141) stageActions.push(action);
      },
    },
  );
}

async function runEvent142WithRedHatFlag(flag: 'story:sequel:red-hat-spared' | 'story:sequel:red-hat-killed') {
  const stageActions: PerformanceAction[] = [];
  return withRuntime(
    async h => {
      h.director.holdTriggers();
      setFlags(h, [flag]);
      acceptAvailableQuest(h, 'quest-83');
      h.placeAtDestination({ map: 'pendrik-village-14276a64', x: 88, y: 200, facing: 'south' });
      h.director.releaseTriggers();

      await h.director.enterRegion('event-142', 'pendrik-village-14276a64');
      await h.settle();
      assert.deepEqual(h.log.errors, []);
      return {
        completed: h.session.runtimeState.completedEvents.includes('event-142'),
        bossAppeared: recordStageActors(stageActions).has('redhood-bandits-boss-5083cde5'),
        bossSpoke: h.log.dialogues.some(line => line.speaker.includes('头领')),
      };
    },
    { onStageAction: action => { stageActions.push(action); } },
  );
}

async function runEvent147WithRedHatFlag(flag: 'story:sequel:red-hat-spared' | 'story:sequel:red-hat-killed') {
  const stageActions: PerformanceAction[] = [];
  return withRuntime(
    async h => {
      h.director.holdTriggers();
      setFlags(h, [flag]);
      h.session.applyStoryCommands([{ type: 'choice', choice: 'choice-6', value: 'option-0' }]);
      h.director.releaseTriggers();

      await h.director.notify('choice', 'choice-6', h.session.storyWorld.currentLocation?.map);
      await h.settle();
      assert.deepEqual(h.log.errors, []);
      return {
        completed: h.session.runtimeState.completedEvents.includes('event-147'),
        bossAppeared: recordStageActors(stageActions).has('redhood-bandits-boss-5083cde5'),
        bossSpoke: h.log.dialogues.some(line => line.speaker.includes('头领')),
      };
    },
    { onStageAction: action => { stageActions.push(action); } },
  );
}

async function runConfessionBranch(priorFlags: readonly string[], choice: 'opt-0' | 'opt-1') {
  return withRuntime(async h => {
    h.director.holdTriggers();
    setFlags(h, priorFlags);
    acceptAvailableQuest(h, 'quest-315');
    h.placeAtDestination({ map: 'road-of-truth-4458f0db', x: 248, y: 184, facing: 'south' });
    h.director.releaseTriggers();

    h.queueChoices(choice);
    await h.director.enterRegion('event-372', 'road-of-truth-4458f0db');
    await h.settle();
    assert.deepEqual(h.log.errors, []);

    return {
      acceptedFlag: h.session.flags.has('story:sequel:confession-accepted'),
      declinedFlag: h.session.flags.has('story:sequel:confession-declined'),
      shockedLineSpoken: h.log.dialogues.some(line => line.text.includes('黑暗教团？你知道我是黑暗教团的人了')),
      eventCompleted: h.session.runtimeState.completedEvents.includes('event-372'),
    };
  });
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
    placeAt(h, 'goblin-s-lair-2-86774f0b', 152, 104);
    h.queueChoices('threaten');
    const robbie = findVisibleEntity(h, 'goblin-s-lair-2-86774f0b', 'chef-robbie-3401d91d', 'npc-164');
    await h.director.interact(robbie, content.world.actors[robbie.actor]!);
    await h.settle();

    await winActiveEncounter(h, 'event-quest-29-guards-battle');
    assert.equal(h.session.flags.has('story:sequel:rofi-threatened'), true);
    assert.equal(h.session.flags.has('story:sequel:rofi-bribed'), false);
    assert.deepEqual(h.log.errors, []);
  });

  await withRuntime(async h => {
    assert.equal(h.session.status('quest-29'), 'available');
    h.session.applyStoryCommands([{ type: 'money-give', amount: 150 }]);
    placeAt(h, 'goblin-s-lair-2-86774f0b', 152, 104);
    h.queueChoices('bribe');
    const robbie = findVisibleEntity(h, 'goblin-s-lair-2-86774f0b', 'chef-robbie-3401d91d', 'npc-164');
    await h.director.interact(robbie, content.world.actors[robbie.actor]!);
    await h.settle();

    assert.equal(h.session.flags.has('story:sequel:rofi-bribed'), true);
    assert.equal(h.session.flags.has('story:sequel:rofi-threatened'), false);
    assert.deepEqual(h.log.errors, []);
  });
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
    { choice: 'opt-0' as const, expected: 'story:sequel:bane-spared', opposite: 'story:sequel:bane-killed' },
    { choice: 'opt-1' as const, expected: 'story:sequel:bane-killed', opposite: 'story:sequel:bane-spared' },
  ];

  for (const spec of cases) {
    await withRuntime(async h => {
      acceptAvailableQuest(h, 'quest-83');
      assert.equal(h.session.complete('quest-83'), true, 'quest-83 应可完成并触发 event-143');
      await h.settle();
      assert.ok(h.session.runtimeState.completedEvents.includes('event-143'));
      assert.equal(h.session.status('quest-84'), 'active', 'event-143 应接取 quest-84');

      h.director.holdTriggers();
      h.placeAtDestination({ map: 'south-pendrik-6312caf9', x: 376, y: 376, facing: 'north' });
      h.director.releaseTriggers();

      await h.director.enterRegion('event-144', 'south-pendrik-6312caf9');
      await h.settle();
      await winActiveEncounter(h, 'event-144-battle');

      const ben = findVisibleEntity(h, 'south-pendrik-6312caf9', 'ben-a380d77f', 'npc-239');
      h.queueChoices(spec.choice);
      await h.director.interact(ben, content.world.actors[ben.actor]!);
      await h.settle();

      assert.ok(h.session.runtimeState.completedEvents.includes('event-145'));
      assert.equal(h.session.flags.has(spec.expected), true);
      assert.equal(h.session.flags.has(spec.opposite), false);
      assert.deepEqual(h.log.errors, []);
    });
  }
});

test('早中期抉择 Hook 4（event-174）：如实上报写入 purge-warned，隐瞒不报写入 purge-hidden', async () => {
  const cases = [
    { choice: 'opt-0' as const, expected: 'story:sequel:purge-warned', opposite: 'story:sequel:purge-hidden' },
    { choice: 'opt-1' as const, expected: 'story:sequel:purge-hidden', opposite: 'story:sequel:purge-warned' },
  ];

  for (const spec of cases) {
    await withRuntime(async h => {
      h.director.holdTriggers();
      acceptAvailableQuest(h, 'quest-142');
      h.placeAtDestination({ map: 'shadow-hall', x: 216, y: 264, facing: 'south' });
      h.director.releaseTriggers();

      h.queueChoices(spec.choice);
      assert.equal(h.session.complete('quest-142'), true);
      await h.settle();

      assert.ok(h.session.runtimeState.completedEvents.includes('event-174'));
      assert.equal(h.session.flags.has(spec.expected), true);
      assert.equal(h.session.flags.has(spec.opposite), false);
      assert.deepEqual(h.log.errors, []);
    });
  }
});

test('早中期抉择 Hook 5（event-256）：坦白身份写入 cindy-truth，继续隐瞒写入 cindy-lied', async () => {
  const cases = [
    { choice: 'opt-0' as const, expected: 'story:sequel:cindy-truth', opposite: 'story:sequel:cindy-lied' },
    { choice: 'opt-1' as const, expected: 'story:sequel:cindy-lied', opposite: 'story:sequel:cindy-truth' },
  ];

  for (const spec of cases) {
    await withRuntime(async h => {
      h.director.holdTriggers();
      prepareQuest219Ready(h);
      h.placeAtDestination({ map: 'rinoen-village-07e6707c', x: 152, y: 200, facing: 'south' });
      h.director.releaseTriggers();

      h.queueChoices(spec.choice);
      await h.director.enterRegion('event-256', 'rinoen-village-07e6707c');
      await h.settle();

      assert.ok(h.session.runtimeState.completedEvents.includes('event-256'));
      assert.equal(h.session.flags.has(spec.expected), true);
      assert.equal(h.session.flags.has(spec.opposite), false);
      assert.deepEqual(h.log.errors, []);
    });
  }
});

test('早中期抉择 Hook 6（event-372）：回应告白双向标记生效，且 cindy-truth 跳过凯恩震惊身份台词', async () => {
  const liedAccept = await runConfessionBranch(['story:sequel:cindy-lied'], 'opt-0');
  assert.equal(liedAccept.eventCompleted, true);
  assert.equal(liedAccept.shockedLineSpoken, true);
  assert.equal(liedAccept.acceptedFlag, true);
  assert.equal(liedAccept.declinedFlag, false);

  const truthDecline = await runConfessionBranch(['story:sequel:cindy-truth'], 'opt-1');
  assert.equal(truthDecline.eventCompleted, true);
  assert.equal(truthDecline.shockedLineSpoken, false);
  assert.equal(truthDecline.acceptedFlag, false);
  assert.equal(truthDecline.declinedFlag, true);

  const truthAccept = await runConfessionBranch(['story:sequel:cindy-truth'], 'opt-0');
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
    { choice: 'opt-0' as const, expected: 'story:sequel:mirror-denied' },
    { choice: 'opt-1' as const, expected: 'story:sequel:mirror-accepted' },
    { choice: 'opt-2' as const, expected: 'story:sequel:mirror-submitted' },
  ];

  for (const spec of cases) {
    await withRuntime(async h => {
      placeAt(h, 'room-of-trials-14ea25e4', 200, 200);
      h.queueChoices(spec.choice);
      await h.director.notify('battle', 'health-below-30:enemy-doppelganger-1', 'room-of-trials-14ea25e4');
      await h.settle();

      assert.ok(activeEncounterByPrefix(h, 'event-370-battle'), '抉择后应开启试炼之屋镜像决战');
      assert.deepEqual(
        mirrorFlags.filter(flag => h.session.flags.has(flag)),
        [spec.expected],
      );

      await winActiveEncounter(h, 'event-370-battle');
      assert.ok(h.session.runtimeState.completedEvents.includes('event-370'));
      assert.deepEqual(h.log.errors, []);
    });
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
      expectedWhenSet: '我早该知道你不是贝勒塞的人了。不过……你那时候没有骗我，这就够了。',
    },
    {
      label: 'Ch2 seq-15 Hook 3 (bane-spared)',
      questId: 'quest-seq-15',
      progressThrough: 14,
      phase: 'accept',
      placementId: 'story-npc-seq-15-giver',
      flag: 'story:sequel:bane-spared',
      expectedWhenSet: '先前囤粮盘剥村子的贝恩，前阵子被人打晕',
    },
    {
      label: 'Ch3 seq-39 Hook 6 (confession-accepted)',
      questId: 'quest-seq-39',
      progressThrough: 32,
      phase: 'complete',
      placementId: 'story-npc-seq-39-target',
      flag: 'story:sequel:confession-accepted',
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
      expectedWhenSet: '别紧张，不是来抢劫的。',
    },
  ];

  for (const spec of scenarios) {
    const run = (withFlag: boolean) =>
      withRuntime(async h => {
        h.director.holdTriggers();
        if (withFlag) setFlags(h, [spec.flag]);
        if (spec.phase === 'complete') acceptAvailableQuest(h, spec.questId);
        h.director.releaseTriggers();

        if (spec.choice) h.queueChoices(spec.choice);
        await interactPlacement(h, spec.placementId);
        assert.deepEqual(h.log.errors, [], `${spec.label} 不应产生运行错误`);
        return h.log.dialogues.map(line => line.text);
      }, { progressThrough: spec.progressThrough });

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
