// @playthrough-sim 模拟真实游玩测试：除非用户明确要求，不要运行
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { prepareSavedGame } from '../src/application/saved-game.ts';
import { SAVE_FORMAT } from '../src/domain/save-format.ts';
import { expectedCampaignCoverage } from './support/campaign-coverage.ts';
import { runCampaignPlaythrough } from './support/campaign-planner.ts';
import { createPlaythroughHarness } from './support/playthrough-harness.ts';
import {
  PROLOGUE_ROUTE,
  runPlaythroughRoute,
  type PlaythroughRouteResult,
  type RouteStepObservation,
} from './support/playthrough-routes.ts';

function observation(result: PlaythroughRouteResult, name: string): RouteStepObservation {
  const found = result.observations.find(entry => entry.name === name);
  assert.ok(found, `路线观察缺少步骤：${name}`);
  return found;
}

test('序章自动通关：新局自然推进到《刺杀格里普顿伯爵》交付，弹窗/选择/遭遇战/存读档全链真实运行', async () => {
  const h = createPlaythroughHarness({ targetQuestId: 'grafton-mission' });
  try {
    const result = await runPlaythroughRoute(h, 'prologue');
    assert.equal(
      result.status,
      'completed',
      `路线失败在 ${result.failure?.stepName}：${result.failure?.message}`,
    );
    assert.equal(result.plannedSteps, PROLOGUE_ROUTE.length);
    assert.equal(result.executedSteps, PROLOGUE_ROUTE.length);

    // 开场：从新局自然地开始，不靠强制接取/推进。
    const opening = observation(result, 'new-game');
    assert.equal(opening.summary.location?.map, 'shadow-camp');
    assert.ok(opening.summary.completedEvents.includes('event-0'), '新局应完成开场事件 event-0');
    assert.equal(opening.summary.quests['grafton-mission'], 'available');
    assert.deepEqual(opening.popups, []);
    assert.equal(opening.pendingPopup, undefined);

    // event-1 区域触发接取《刺杀格里普顿伯爵》，弹窗真实挂起直到玩家确认。
    const ambush = observation(result, 'camp-ambush-region');
    assert.equal(ambush.summary.quests['grafton-mission'], 'active', '区域事件接取后任务应为进行中');
    assert.deepEqual(ambush.pendingPopup, { kind: 'start', questId: 'grafton-mission' });
    assert.deepEqual(
      ambush.popups.map(popup => `${popup.kind}:${popup.questId}`),
      ['start:grafton-mission'],
    );
    assert.equal(ambush.popups[0]?.statusAtOpen, 'active', '弹窗打开瞬间任务状态必须已提交为 active');

    const accepted = observation(result, 'confirm-grafton-offer');
    assert.equal(accepted.pendingPopup, undefined, '确认弹窗后不应还有挂起弹窗');
    assert.equal(accepted.summary.quests['grafton-mission'], 'active');
    assert.ok(accepted.summary.completedEvents.includes('event-1'), '确认弹窗后 event-1 才收尾完成');
    assert.equal(accepted.popups.length, 1);

    // 稳定检查点：真实 captureSessionSave 序列化并经 prepareSavedGame 读回一致。
    const acceptedStep = observation(result, 'checkpoint-grafton-accepted');
    assert.ok(acceptedStep.summary);
    const acceptedCheckpoint = result.checkpoints.find(checkpoint => checkpoint.label === 'prologue:accepted');
    assert.ok(acceptedCheckpoint, '缺少接取任务后的稳定检查点');
    assert.ok(acceptedCheckpoint.bytes > 0);
    assert.equal(acceptedCheckpoint.format, SAVE_FORMAT);
    assert.deepEqual(acceptedCheckpoint.preparedSummary, acceptedCheckpoint.summary);
    assert.equal(JSON.parse(acceptedCheckpoint.serialized).format, SAVE_FORMAT);

    // 巡逻遭遇战：真实 trigger -> 真实 settleEnemyDefeat -> 导演判胜完成事件。
    const patrolStart = observation(result, 'patrol-encounter-region');
    assert.deepEqual(
      patrolStart.summary.activeEncounters.map(encounter => encounter.definitionId),
      ['event-11-battle'],
    );
    assert.equal(patrolStart.summary.quests['grafton-mission'], 'active');
    const patrolWon = observation(result, 'win-patrol-encounter');
    assert.ok(patrolWon.summary.completedEvents.includes('event-11'));
    assert.deepEqual(patrolWon.summary.activeEncounters, []);

    // 追踪与影子丛林2 路障：原生 near 事件不弹日志外任务面板。
    const tracks = observation(result, 'follow-tracks-region');
    assert.ok(tracks.summary.completedEvents.includes('event-2'));
    const barricade = observation(result, 'interact-barricade');
    assert.deepEqual(
      barricade.summary.activeEncounters.map(encounter => encounter.definitionId),
      ['event-13-battle'],
    );
    assert.equal(barricade.popups.length, 1, '原生路障遭遇不应弹出任何日志外任务面板');
    const barricadeWon = observation(result, 'win-barricade-encounter');
    assert.ok(barricadeWon.summary.completedEvents.includes('event-13'));
    assert.ok(barricadeWon.summary.completedEvents.includes('event-14'));
    assert.deepEqual(barricadeWon.summary.activeEncounters, []);

    // 偷听后进入寂静洞穴深处，map-entry 自动开启伯爵遭遇战。
    const eavesdrop = observation(result, 'eavesdrop-region');
    assert.ok(eavesdrop.summary.completedEvents.includes('event-3'));
    const caveStart = observation(result, 'enter-silent-cave-depths');
    assert.equal(caveStart.summary.location?.map, 'silent-cave-depths');
    assert.deepEqual(
      caveStart.summary.activeEncounters.map(encounter => encounter.definitionId),
      ['event-4-battle'],
    );
    const caveCheckpoint = result.checkpoints.find(checkpoint => checkpoint.label === 'prologue:before-earl');
    assert.ok(caveCheckpoint, '缺少伯爵战前稳定检查点');
    assert.ok(caveCheckpoint.bytes > acceptedCheckpoint.bytes);

    // 击败格里普顿伯爵：任务进入待交付，无额外任务弹窗。
    const earlWon = observation(result, 'win-earl-encounter');
    assert.ok(earlWon.summary.completedEvents.includes('event-4'));
    assert.ok(earlWon.summary.completedEvents.includes('event-5'));
    assert.equal(earlWon.summary.quests['grafton-mission'], 'ready');
    assert.deepEqual(earlWon.summary.activeEncounters, []);
    assert.equal(earlWon.popups.length, 1, '任务推进到待交付不应弹任务面板');
    const readyCheckpoint = result.checkpoints.find(checkpoint => checkpoint.label === 'prologue:grafton-ready');
    assert.ok(readyCheckpoint);
    assert.ok(readyCheckpoint.bytes > caveCheckpoint.bytes);

    // 返回黑暗骑士团营地交付给达里乌斯：完成弹窗挂起，后续剧情等待确认。
    const returnedCamp = observation(result, 'return-shadow-camp');
    assert.equal(returnedCamp.summary.location?.map, 'shadow-camp');
    assert.equal(returnedCamp.summary.quests['grafton-mission'], 'ready');
    const delivered = observation(result, 'deliver-to-darius');
    assert.equal(delivered.summary.quests['grafton-mission'], 'completed');
    assert.deepEqual(delivered.pendingPopup, {
      kind: 'complete',
      questId: 'grafton-mission',
      reward: { experience: 1490, money: 0, items: [] },
    });
    assert.equal(delivered.summary.completedEvents.includes('event-6'), false, '完成弹窗确认前后续剧情不得抢跑');
    assert.deepEqual(
      delivered.popups.map(popup => `${popup.kind}:${popup.questId}`),
      ['start:grafton-mission', 'complete:grafton-mission'],
    );

    // 玩家选择“现在没事了”：弹窗确认后才推进 event-6 的 choice-10 并连接下一章。
    const chosen = observation(result, 'choose-training-done');
    assert.deepEqual(chosen.pendingChoices, ['option-3']);
    assert.equal(chosen.pendingPopup?.questId, 'grafton-mission');
    const confirmedComplete = observation(result, 'confirm-grafton-complete');
    assert.deepEqual(confirmedComplete.pendingChoices, []);
    assert.ok(confirmedComplete.summary.completedEvents.includes('event-6'));
    assert.equal(confirmedComplete.summary.completedEvents.includes('event-411'), false, '下一章衔接事件等待自己的接取弹窗确认');
    assert.equal(confirmedComplete.summary.quests['cardinal-summons'], 'ready');
    assert.deepEqual(confirmedComplete.pendingPopup, { kind: 'start', questId: 'cardinal-summons' });
    // 选择队列在弹窗确认后的自动剧情里被精确匹配消费。
    assert.deepEqual(
      confirmedComplete.popups.map(popup => `${popup.kind}:${popup.questId}`),
      ['start:grafton-mission', 'complete:grafton-mission', 'start:cardinal-summons'],
    );
    assert.deepEqual(
      h.recordedChoices.map(choice => ({ value: choice.value, choiceKey: choice.choiceKey })),
      [{ value: 'option-3', choiceKey: 'choice-10' }],
    );

    const confirmedNext = observation(result, 'confirm-cardinal-summons');
    assert.equal(confirmedNext.pendingPopup, undefined);
    assert.ok(confirmedNext.summary.completedEvents.includes('event-411'));
    assert.equal(confirmedNext.summary.location?.map, 'kiyan-s-room-3b44ed56');
    const completed = observation(result, 'checkpoint-prologue-complete');
    assert.equal(completed.summary.quests['grafton-mission'], 'completed');
    assert.deepEqual(completed.summary.activeEncounters, []);
    const completeCheckpoint = result.checkpoints.find(checkpoint => checkpoint.label === 'prologue:complete');
    assert.ok(completeCheckpoint);
    assert.ok(completeCheckpoint.bytes > readyCheckpoint.bytes);
    assert.deepEqual(completeCheckpoint.preparedSummary, completeCheckpoint.summary);

    // 最终玩家可观察状态与动作日志。
    assert.equal(h.session.status('grafton-mission'), 'completed');
    for (const eventId of ['event-0', 'event-1', 'event-11', 'event-2', 'event-13', 'event-14', 'event-3', 'event-4', 'event-5', 'event-6', 'event-411']) {
      assert.ok(h.session.runtimeState.completedEvents.includes(eventId), `缺少已完成事件：${eventId}`);
    }
    assert.deepEqual(
      h.log.popups.map(popup => `${popup.kind}:${popup.questId}`),
      ['start:grafton-mission', 'complete:grafton-mission', 'start:cardinal-summons'],
    );
    assert.deepEqual(h.log.errors, []);
    h.assertNoDirectorErrors();
    h.assertStable();
    h.assertNoPendingChoices();

    const actionKinds = result.actions.map(action => action.kind);
    assert.deepEqual(actionKinds, [
      'new-game',
      'trigger-event',
      'confirm-popup',
      'checkpoint',
      'travel',
      'trigger-event',
      'win-encounter',
      'trigger-event',
      'travel',
      'interact',
      'win-encounter',
      'trigger-event',
      'travel',
      'travel',
      'checkpoint',
      'win-encounter',
      'checkpoint',
      'travel',
      'travel',
      'travel',
      'interact',
      'choose',
      'confirm-popup',
      'confirm-popup',
      'checkpoint',
    ]);
    assert.deepEqual(
      result.actions.filter(action => action.error !== undefined),
      [],
      '动作日志不应记录失败动作',
    );
    const ambushAction = result.actions.find(action => action.name === 'triggerEvent:event-1');
    assert.equal(ambushAction?.result?.completed, true, '挂起在弹窗上的事件动作应在确认后补齐结果');
    const dariusAction = result.actions.find(action => action.name === 'interact:darius(npc-40)');
    assert.equal(dariusAction?.result?.actionKind, 'story', '交付对话应按真实剧情交互完成');
    assert.equal(dariusAction?.result?.map, 'shadow-camp');

    // 完整存读档往返：只保留持久状态，读回后仍处于同一完成态。
    const { save, restored, restoredSummary } = await h.saveLoadRoundtrip('prologue-complete-roundtrip');
    try {
      assert.ok(save.bytes > 0, '存读档检查点应写出真实存档大小');
      assert.equal(save.format, SAVE_FORMAT);
      assert.deepEqual(restoredSummary, save.summary);
      assert.equal(restored.startedFromSave, true);
      assert.equal(restored.session.status('grafton-mission'), 'completed');
      assert.equal(restored.session.status('cardinal-summons'), 'ready');
      assert.equal(restored.currentLocation?.map, 'kiyan-s-room-3b44ed56');
      for (const eventId of ['event-0', 'event-1', 'event-11', 'event-2', 'event-13', 'event-14', 'event-3', 'event-4', 'event-5', 'event-6', 'event-411']) {
        assert.ok(restored.session.runtimeState.completedEvents.includes(eventId), `读档后缺少已完成事件：${eventId}`);
      }
      assert.deepEqual(restored.log.errors, []);
      restored.assertNoDirectorErrors();
      restored.assertStable();
      assert.equal(restored.actions[0]?.kind, 'load');
      assert.equal(restored.actions[0]?.result?.seed, save.seed);
    } finally {
      restored.dispose();
    }
  } finally {
    h.dispose();
  }
});

test('主路线自动通关切片：规划器从真实新局自然推进到《前往兽人部落》并导出可读里程碑', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'inoita-playthrough-'));
  const milestoneDir = path.join(tempDir, 'milestones');
  const checkpointPath = path.join(tempDir, 'last-stable.json');
  try {
    const result = await runCampaignPlaythrough({
      route: 'main',
      untilQuest: 'quest-44',
      maxSteps: 300,
      issuesPath: false,
      checkpointPath,
      milestoneDir,
      milestones: [
        { id: 'slice-main-grafton', route: 'main', untilQuest: 'grafton-mission', label: '序章·刺杀格里普顿伯爵' },
      ],
    });
    const h = result.harness;
    try {
      assert.equal(
        result.status,
        'completed',
        `主路线切片失败：${result.stopReason}；问题=${JSON.stringify(result.issues.slice(0, 3))}`,
      );
      assert.equal(result.reachedTarget, true);
      assert.deepEqual(result.issues, [], '自然推进不应产生未解决的断言/动作问题');
      assert.equal(h.session.status('quest-44'), 'completed');
      assert.equal(h.session.status('grafton-mission'), 'completed');
      assert.equal(h.session.status('quest-29'), 'completed');
      assert.ok(result.mainCompleted >= 20, `应完成多章主线，当前 ${result.mainCompleted}`);

      // 动作日志全部来自公开玩家原语，未出现强制接取/推进/瞬移。
      const allowedKinds = new Set([
        'new-game', 'advance-event', 'confirm-popup', 'win-encounter', 'travel', 'interact',
        'fight-enemy', 'pickup', 'weaken-enemy', 'use-recruit', 'equip', 'unequip', 'wait', 'checkpoint', 'load',
      ]);
      for (const action of result.actions) {
        assert.ok(allowedKinds.has(action.kind), `出现未知或调试动作：${action.kind}:${action.name}`);
        assert.equal(action.error, undefined, `动作日志记录了失败动作：${action.name}:${action.error}`);
        assert.ok(!/forceAvailable|forceProgress|installTrustedState/.test(action.name));
      }
      assert.ok(result.actions.some(action => action.kind === 'confirm-popup'));
      assert.ok(result.actions.some(action => action.kind === 'advance-event'));
      assert.ok(result.actions.some(action => action.kind === 'interact'));

      // 选择分支与跳过交付机制按路线配置真实执行。
      const choices = h.recordedChoices.map(choice => `${choice.choiceKey}:${choice.value}`);
      assert.ok(choices.includes('choice-10:option-3'));
      assert.ok(choices.includes('choice-11:option-3'));
      assert.ok(choices.includes('choice-3:option-0'));
      assert.ok(choices.includes('quest-29-approach:threaten'));
      assert.deepEqual(result.coverage.executedIds.skipHandover, [
        'event-quest-29-negotiation#threaten-won:skipHandover:quest-29',
      ]);
      assert.ok(result.coverage.executedIds.choiceCases.includes('event-6#choice-3:choice-10:option-3'));
      assert.ok(result.coverage.executedIds.resetSideQuests.length >= 1, 'choice-3 的 reset-side-quests 应记录到台账');

      // 覆盖台账期望集合与 campaign.json 推导一致，缺失项必须带原因。
      const expected = expectedCampaignCoverage(h.content);
      assert.deepEqual(result.coverage.expectedIds, expected);
      assert.ok(result.coverage.executedIds.quests.includes('quest-44'));
      assert.ok(result.coverage.executedIds.events.includes('event-0'));
      assert.ok(result.coverage.executedIds.encounters.length >= 5);
      assert.equal(result.coverage.complete, false);
      assert.equal(result.coverage.diffs.quests.unexpected.length, 0);
      assert.ok(result.coverage.missingWithReasons.quests.every(entry => entry.reason.length > 0));

      // 稳定性与真实存读档可读性。
      assert.deepEqual(h.log.errors, []);
      h.assertNoDirectorErrors();
      h.assertStable();
      h.assertNoPendingChoices();
      assert.ok(result.lastCheckpointPath && fs.existsSync(result.lastCheckpointPath));
      const finalRecord = JSON.parse(fs.readFileSync(result.lastCheckpointPath, 'utf8')) as { format: number };
      assert.equal(finalRecord.format, SAVE_FORMAT);

      // 里程碑导出写入文件并用 prepareSavedGame 验证可读。
      assert.equal(result.exportedMilestones.length, 1);
      const milestone = result.exportedMilestones[0]!;
      assert.equal(milestone.id, 'slice-main-grafton');
      assert.ok(fs.existsSync(milestone.path));
      const milestoneRecord = JSON.parse(fs.readFileSync(milestone.path, 'utf8')) as Parameters<typeof prepareSavedGame>[0];
      const prepared = prepareSavedGame(milestoneRecord, {
        campaign: h.content.campaign,
        world: h.content.world,
        storyClasses: h.content.storyClasses,
        items: h.content.items,
        characterStats: h.content.stats,
        battleCatalog: h.content.battle,
        companions: h.content.companions,
      });
      assert.equal(prepared.session.status('grafton-mission'), 'completed');
      assert.ok(prepared.world.location);
    } finally {
      h.dispose();
    }

    // 从稳定存档读回并继续真实推进（不重新开新局）。
    const continued = await runCampaignPlaythrough({
      route: 'main',
      untilQuest: 'quest-45',
      fromSavePath: checkpointPath,
      maxSteps: 60,
      issuesPath: false,
      checkpointPath,
    });
    try {
      assert.equal(continued.harness.startedFromSave, true, '读档续跑不得重新开始新局');
      assert.equal(
        continued.status,
        'completed',
        `从稳定存档续跑失败：${continued.stopReason}`,
      );
      assert.ok(continued.actions.every(action => action.kind !== 'new-game'));
      assert.equal(continued.harness.session.status('quest-45'), 'completed');
      assert.deepEqual(continued.issues, []);
    } finally {
      continued.harness.dispose();
    }
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
