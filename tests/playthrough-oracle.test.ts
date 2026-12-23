// @playthrough-sim 模拟真实游玩测试：除非用户明确要求，不要运行
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ORACLE_CODES,
  createPlaythroughOracle,
  type OracleCheckContext,
  type OracleIssue,
  type OracleObservation,
} from './support/playthrough-oracle.ts';
import type { CampaignQuest } from '../src/domain/campaign.ts';
import {
  buildCalibrationScenarios,
  independentOfficialLedger,
  makeActor,
  makeCampaign,
  makeMap,
  makeState,
  minimalContent,
} from './support/playthrough-oracle-fixtures.ts';
import { createPlaythroughHarness } from './support/playthrough-harness.ts';
import { observePlaythroughHarness } from './support/playthrough-oracle-harness.ts';
import { loadOfficialQuestContent } from './support/quest-content.ts';

function issuesOf(context: OracleCheckContext, codes?: readonly string[]) {
  const oracle = createPlaythroughOracle();
  const disabled = codes === undefined
    ? undefined
    : ORACLE_CODES.map(entry => entry.code).filter(code => !codes.includes(code));
  return oracle.evaluate(context, disabled ? { disabledCodes: disabled } : {});
}

function onlyCode(context: OracleCheckContext, code: string) {
  return issuesOf(context, [code]);
}

function codeSet(issues: ReturnType<typeof issuesOf>) {
  return [...new Set(issues.map(issue => issue.code))].sort();
}

function issueText(issues: readonly OracleIssue[]): string {
  return issues.map(issue => `[${issue.code}] ${issue.message}`).join('；');
}

function scenario() {
  return buildCalibrationScenarios();
}

test('可注册式断言器：关闭默认检查后只运行手动注册的检查器', () => {
  const oracle = createPlaythroughOracle({ registerDefaultChecks: false });
  assert.deepEqual(oracle.registeredCodes(), []);
  let called = 0;
  oracle.register('I-01', () => {
    called += 1;
    return [{ code: 'I-01', message: 'custom' }];
  });
  const issues = oracle.evaluate({});
  assert.equal(called, 1);
  assert.deepEqual(issues.map(issue => issue.code), ['I-01']);
});

test('I-01：跨图移动必须真实经过 ExitTrigger 且目的地一致', () => {
  const clean = scenario()['region-trigger-barrier-collision'].clean;
  const base = clean.observation!;
  const notTriggered: OracleObservation = {
    ...base,
    path: {
      target: { kind: 'map', mapId: 'other' },
      crossMap: { required: true, fromMap: 'field', toMap: 'other', exitTriggered: false },
    },
  };
  const notTriggeredIssues = onlyCode({ observation: notTriggered }, 'I-01');
  assert.ok(notTriggeredIssues.length > 0);
  assert.ok(notTriggeredIssues.every(issue => issue.code === 'I-01'));
  const triggered: OracleObservation = {
    ...base,
    path: {
      target: { kind: 'map', mapId: 'other' },
      crossMap: {
        required: true,
        fromMap: 'field',
        toMap: 'other',
        exitTriggered: true,
        exit: {
          id: 'e1',
          x: 0,
          y: 0,
          width: 16,
          height: 16,
          destination: 'other',
          spawn: { x: 8, y: 8 },
          exitFacing: 'any',
          facing: 'any',
        },
      },
    },
  };
  assert.deepEqual(onlyCode({ observation: triggered }, 'I-01'), []);
});

test('I-02：session.marker 与头顶图标必须符合独立预期，不可见时为空', () => {
  const base = scenario()['interaction-action-truth-table'].clean.observation!;
  const consistent: OracleObservation = {
    ...base,
    interaction: {
      ...base.interaction!,
      marker: { entityId: 'innkeeper-1', marker: 'available', iconMarker: 'available', iconVisible: true },
    },
  };
  assert.deepEqual(onlyCode({ observation: consistent }, 'I-02'), []);
  const stale: OracleObservation = {
    ...base,
    interaction: {
      ...base.interaction!,
      marker: { entityId: 'innkeeper-1', marker: 'available', iconMarker: null, iconVisible: true },
    },
  };
  assert.deepEqual(onlyCode({ observation: stale }, 'I-02').map(issue => issue.code), ['I-02']);
  const wrongMarker: OracleObservation = {
    ...base,
    interaction: {
      ...base.interaction!,
      marker: { entityId: 'innkeeper-1', marker: 'ready', iconMarker: 'ready', iconVisible: true },
    },
  };
  assert.deepEqual(codeSet(onlyCode({ observation: wrongMarker }, 'I-02')), ['I-02']);
  const hiddenEntity = { id: 'hidden-npc', actor: 'innkeeper', authority: 'static' as const, x: 120, y: 88, visible: false };
  const hidden = (
    marker: 'available' | null,
    iconMarker: 'available' | null,
    iconVisible: boolean,
  ): OracleObservation => ({
    ...base,
    runtimeEntities: [...(base.runtimeEntities ?? []), hiddenEntity],
    interaction: {
      ...base.interaction!,
      marker: { entityId: 'hidden-npc', marker, iconMarker, iconVisible },
    },
  });
  assert.deepEqual(onlyCode({ observation: hidden(null, null, false) }, 'I-02'), []);
  assert.deepEqual(codeSet(onlyCode({ observation: hidden('available', 'available', true) }, 'I-02')), ['I-02']);
});

test('I-02：交付脚本等待遭遇战时任务槽隐去，动作退回服务类型', () => {
  const calibrated = scenario()['interaction-quest-script-waiting'];
  assert.deepEqual(onlyCode(calibrated.clean, 'I-02'), []);
  assert.deepEqual(onlyCode(calibrated.defect, 'I-02').map(issue => issue.code), ['I-02']);
});

test('I-02：带 objective 的商店 NPC 有任务槽时仍走剧情动作', () => {
  const map = makeMap('field', {
    entities: [{ id: 'shop-1', actor: 'shopkeeper', authority: 'static', x: 88, y: 88, objective: 'other-npc' }],
  });
  const campaign = makeCampaign({
    quests: [{
      id: 'side-talk',
      title: 'side-talk',
      description: '',
      giver: 'shopkeeper',
      completion: 'talk',
      goals: [],
      guidance: { available: '', active: '' },
      progressText: '',
    }] as CampaignQuest[],
  });
  const content = minimalContent({
    map,
    actors: [makeActor('hero'), makeActor('shopkeeper')],
    campaign,
    shopActors: ['shopkeeper'],
  });
  const observation = (actionKind: string): OracleObservation => ({
    content,
    mapId: 'field',
    state: makeState({ quests: { 'side-talk': 'available' } }),
    player: { x: 24, y: 88 },
    runtimeEntities: [{ id: 'shop-1', actor: 'shopkeeper', authority: 'static', x: 88, y: 88, visible: true, objective: 'other-npc' }],
    interaction: {
      targetEntityId: 'shop-1',
      actualActionKind: actionKind,
      probedCells: [{ x: 72, y: 88, actualSelectedEntityId: 'shop-1' }],
    },
  });
  assert.deepEqual(onlyCode({ observation: observation('story') }, 'I-02'), []);
  assert.deepEqual(onlyCode({ observation: observation('shop') }, 'I-02').map(issue => issue.code), ['I-02']);
});

test('I-04：战斗任务没有存活目标怪时失败', () => {
  const base = scenario()['defeat-target-blocked'].clean.observation!;
  const dead: OracleObservation = {
    ...base,
    combat: {
      ...base.combat!,
      defeat: {
        ...base.combat!.defeat!,
        enemies: base.combat!.defeat!.enemies.map(enemy => ({ ...enemy, alive: false })),
      },
    },
  };
  assert.deepEqual(onlyCode({ observation: dead }, 'I-04').map(issue => issue.code), ['I-04']);
});

test('I-04：targetChanges 使用 Math.trunc(maxHealth * 3 / 10) 阈值', () => {
  const base = scenario()['target-change-threshold-30'].clean.observation!;
  const target = base.combat!.targetChanges![0]!.projectedEntities[0]!;
  const probe = (afterHealth: number, projectedEntities: readonly typeof target[]) => ({
    ...base,
    combat: {
      targetChanges: [{ ...base.combat!.targetChanges![0]!, maxHealth: 35, beforeHealth: 35, afterHealth, projectedEntities }],
    },
  });
  const atThreshold: OracleObservation = probe(10, [target]);
  assert.deepEqual(onlyCode({ observation: atThreshold }, 'I-04'), []);
  const aboveTruncThreshold: OracleObservation = probe(11, [target]);
  assert.deepEqual(onlyCode({ observation: aboveTruncThreshold }, 'I-04').map(issue => issue.code), ['I-04']);
});

test('I-05：主线断链不被已完成周期、支线等待和残留遭遇遮蔽；主线等待状态合法', () => {
  const base = scenario()['mainline-chain-masked-by-side'].defect.observation!;
  assert.deepEqual(onlyCode({ observation: base }, 'I-05').map(issue => issue.code), ['I-05']);
  const mainEventWaiting: OracleObservation = {
    ...base,
    state: {
      ...base.state,
      eventStatuses: { ...base.state.eventStatuses, 'main-wait-event': 'waiting' },
      runningEventIds: ['main-wait-event'],
      waitingEventIds: ['main-wait-event'],
      waitingRuns: [{ id: 'main-event-run', eventId: 'main-wait-event', script: 'intro' }],
    },
  };
  assert.deepEqual(onlyCode({ observation: mainEventWaiting }, 'I-05'), []);
  const mainScriptWaiting: OracleObservation = {
    ...base,
    state: {
      ...base.state,
      waitingRuns: [{ id: 'main-script-run', script: 'complete:main-2' }],
    },
  };
  assert.deepEqual(onlyCode({ observation: mainScriptWaiting }, 'I-05'), []);
  const mainQuestOpen: OracleObservation = {
    ...base,
    state: {
      ...base.state,
      quests: { 'main-1': 'completed', 'main-2': 'active', 'side-1': 'available' },
    },
  };
  assert.deepEqual(onlyCode({ observation: mainQuestOpen }, 'I-05'), []);
});

test('I-04：回血或血量未下降时 targetChanges 不误报', () => {
  const base = scenario()['target-change-threshold-30'].clean.observation!;
  const target = base.combat!.targetChanges![0]!.projectedEntities[0]!;
  const withHealth = (beforeHealth: number, afterHealth: number): OracleObservation => ({
    ...base,
    combat: {
      targetChanges: [{ ...base.combat!.targetChanges![0]!, maxHealth: 35, beforeHealth, afterHealth, projectedEntities: [target] }],
    },
  });
  assert.deepEqual(onlyCode({ observation: withHealth(10, 20) }, 'I-04'), []);
  assert.deepEqual(onlyCode({ observation: withHealth(20, 20) }, 'I-04'), []);
});

test('I-07：登场后必须清除 stageHidden 且可见；普通 cast 隐藏无需 stageHidden', () => {
  const base = scenario()['restore-scene-positions-stage-hidden'].clean.observation!;
  const shown: OracleObservation = {
    ...base,
    pendingEntrance: {
      ...base.pendingEntrance!,
      records: [{
        ...base.pendingEntrance!.records[0]!,
        appeared: true,
        afterAppear: { actorId: 'world-saint', visible: true, stageHidden: false },
      }],
    },
  };
  assert.deepEqual(onlyCode({ observation: shown }, 'I-07'), []);
  const residue: OracleObservation = {
    ...base,
    pendingEntrance: {
      ...base.pendingEntrance!,
      records: [{
        ...base.pendingEntrance!.records[0]!,
        appeared: true,
        afterAppear: { actorId: 'world-saint', visible: true, stageHidden: true },
      }],
    },
  };
  assert.deepEqual(onlyCode({ observation: residue }, 'I-07').map(issue => issue.code), ['I-07']);
  const ordinaryHidden: OracleObservation = {
    ...base,
    pendingEntrance: {
      ...base.pendingEntrance!,
      actionsAfterStage: [],
      observedPendingAliases: [],
      records: [{
        alias: 'saint',
        sourceWorldCopy: false,
        appeared: false,
        before: { actorId: 'world-saint', visible: false, stageHidden: false },
      }],
    },
  };
  assert.deepEqual(onlyCode({ observation: ordinaryHidden }, 'I-07'), []);
});

test('I-08：无法解析的立绘观察资源必须失败', () => {
  const base = scenario()['speaker-unpositioned'].clean.observation!;
  const missing: OracleObservation = {
    ...base,
    presentation: {
      ...base.presentation!,
      observedAssets: [{ kind: 'portrait', key: 'missing-portrait', resolved: false }],
    },
  };
  const missingIssues = onlyCode({ observation: missing }, 'I-08');
  assert.ok(missingIssues.length > 0);
  assert.ok(missingIssues.every(issue => issue.code === 'I-08'));
});

test('I-09：基线内走位兜底诊断不失败，新诊断失败', () => {
  const base = scenario()['walk-fallback-over-baseline'].defect.observation!;
  const known: OracleObservation = {
    ...base,
    walk: {
      ...base.walk!,
      baseline: ['field:player:story-walk-fallback'],
      diagnostics: [{ kind: 'story-walk-fallback', map: 'field', target: 'player' }],
    },
  };
  assert.deepEqual(onlyCode({ observation: known }, 'I-09'), []);
  const unknown: OracleObservation = {
    ...base,
    walk: {
      ...base.walk!,
      baseline: [],
      diagnostics: [{ kind: 'story-walk-fallback', map: 'field', target: 'player' }],
    },
  };
  assert.deepEqual(onlyCode({ observation: unknown }, 'I-09').map(issue => issue.code), ['I-09']);
  const overlap: OracleObservation = {
    ...base,
    walk: {
      ...base.walk!,
      baseline: ['field:player:story-walk-fallback'],
      records: [{ ...base.walk!.records[0]!, resolved: { x: 16, y: 16 } }],
      diagnostics: [{ kind: 'story-walk-fallback', map: 'field', target: 'player' }],
    },
  };
  assert.deepEqual(onlyCode({ observation: overlap }, 'I-09'), []);
  const wrongKind: OracleObservation = {
    ...overlap,
    walk: {
      ...overlap.walk!,
      baseline: [],
      diagnostics: [{ kind: 'story-walk-foot-overlap', map: 'field', target: 'player' }],
    },
  };
  assert.deepEqual(codeSet(onlyCode({ observation: wrongKind }, 'I-09')), ['I-09']);
});

test('I-10：舞台视觉与音频差异不影响等价判定，持久差异才失败', () => {
  const base = scenario()['skip-persistent-mismatch'].clean.observation!;
  const visualOnly: OracleObservation = structuredClone(base);
  visualOnly.skipEquivalence!.full.stageVisual = 'different-full';
  visualOnly.skipEquivalence!.skipped.audio = 'different-audio';
  assert.deepEqual(onlyCode({ observation: visualOnly }, 'I-10'), []);
});

test('I-10：背包持久数量差异同样判定不等价', () => {
  const base = scenario()['skip-persistent-mismatch'].clean.observation!;
  const changed: OracleObservation = structuredClone(base);
  changed.skipEquivalence!.full.persistent.bagCounts = { potion: 1 };
  changed.skipEquivalence!.skipped.persistent.bagCounts = { potion: 0 };
  assert.deepEqual(onlyCode({ observation: changed }, 'I-10').map(issue => issue.code), ['I-10']);
});

test('I-11：SceneSnapshot 残留 stageHidden 或丢失渐隐宝箱都失败', () => {
  const base = scenario()['lamp-merchant-duplicate-summon'].clean.observation!;
  const residue: OracleObservation = structuredClone(base);
  residue.postStage!.sceneSnapshot = {
    ...residue.postStage!.sceneSnapshot,
    actors: [...residue.postStage!.sceneSnapshot.actors, {
      id: 'entity:ghost',
      ref: { source: 'world', map: 'field', entityId: 'ghost' },
      actor: 'hero',
      authority: 'story',
      x: 24,
      y: 24,
      facing: 'south',
      visible: false,
      stageHidden: true,
    }],
  };
  assert.deepEqual(onlyCode({ observation: residue }, 'I-11').map(issue => issue.code), ['I-11']);
  const missingChest: OracleObservation = structuredClone(base);
  missingChest.postStage!.sceneSnapshot.actors = [];
  assert.deepEqual(onlyCode({ observation: missingChest }, 'I-11').map(issue => issue.code), ['I-11']);
});

test('I-12：允许经自指向出口连通的主区域与副区域，rescuePlayer 无需移动', () => {
  const columns = 10;
  const rows = 3;
  const blocked = new Array(columns * rows).fill(true);
  for (let col = 0; col < columns; col++) {
    if (col !== 5) blocked[columns + col] = false;
  }
  const map = makeMap('field', {
    columns,
    rows,
    width: columns * 16,
    height: rows * 16,
    blocked,
    exits: [
      {
        id: 'warp',
        x: 16,
        y: 16,
        width: 16,
        height: 16,
        destination: 'field',
        spawn: { x: 136, y: 24 },
        exitFacing: 'any',
        facing: 'any',
      },
      {
        id: 'main-exit',
        x: 0,
        y: 16,
        width: 16,
        height: 16,
        destination: 'elsewhere',
        spawn: { x: 8, y: 24 },
        exitFacing: 'any',
        facing: 'any',
      },
    ],
  });
  const content = minimalContent({ map });
  const side: OracleObservation = {
    content,
    mapId: 'field',
    state: makeState({ location: { map: 'field', x: 136, y: 24, facing: 'south' } }),
    landing: { mapId: 'field', player: { x: 136, y: 24 }, rescue: { ok: true, moved: false } },
  };
  assert.deepEqual(onlyCode({ observation: side }, 'I-12'), []);
  const rescued: OracleObservation = {
    ...side,
    landing: { ...side.landing!, rescue: { ok: true, moved: true } },
  };
  assert.deepEqual(onlyCode({ observation: rescued }, 'I-12').map(issue => issue.code), ['I-12']);
});

test('I-12：无出口地图仍检查可站立连通分量', () => {
  const columns = 10;
  const rows = 3;
  const blocked = new Array(columns * rows).fill(true);
  for (let col = 0; col < columns; col++) {
    if (col !== 5) blocked[columns + col] = false;
  }
  const map = makeMap('field', {
    columns,
    rows,
    width: columns * 16,
    height: rows * 16,
    blocked,
    exits: [],
  });
  const content = minimalContent({ map });
  const at = (x: number): OracleObservation => ({
    content,
    mapId: 'field',
    state: makeState({ location: { map: 'field', x, y: 24, facing: 'south' } }),
    landing: { mapId: 'field', player: { x, y: 24 }, rescue: { ok: true, moved: false } },
  });
  assert.deepEqual(onlyCode({ observation: at(40) }, 'I-12'), []);
  assert.deepEqual(onlyCode({ observation: at(120) }, 'I-12').map(issue => issue.code), ['I-12']);
});

test('I-13：最终覆盖检查缺失台账时禁止静默通过', () => {
  const base = scenario()['coverage-missing-choice-case'].clean.observation!;
  const missing: OracleObservation = { ...base, coverage: undefined };
  assert.deepEqual(onlyCode({ observation: missing }, 'I-13'), []);
  const required = issuesOf({ observation: missing, requireCoverage: true });
  assert.deepEqual(required.map(issue => issue.code), ['I-13']);
  assert.deepEqual(onlyCode({ requireCoverage: true }, 'I-13').map(issue => issue.code), ['I-13']);
});

test('I-13：missing ID 需要明确不适用原因，未知 ID 必须失败', () => {
  const content = loadOfficialQuestContent();
  const ledger = independentOfficialLedger(content);
  const removed = ledger.events[0]!;
  const base: OracleObservation = {
    content,
    mapId: 'guardpost-floor-3-de2fa89d',
    state: makeState(),
    coverage: {
      ...ledger,
      events: ledger.events.filter(id => id !== removed),
      notApplicable: [{ category: 'events', id: removed, reason: '校准用明确不适用原因' }],
    },
  };
  assert.deepEqual(onlyCode({ observation: base }, 'I-13'), []);
  const blankReason: OracleObservation = {
    ...base,
    coverage: {
      ...base.coverage!,
      notApplicable: [{ category: 'events', id: removed, reason: '   ' }],
    },
  };
  assert.deepEqual(onlyCode({ observation: blankReason }, 'I-13').map(issue => issue.code), ['I-13']);
  const extra: OracleObservation = {
    content,
    mapId: 'guardpost-floor-3-de2fa89d',
    state: makeState(),
    coverage: { ...ledger, events: [...ledger.events, 'event-does-not-exist'] },
  };
  assert.deepEqual(onlyCode({ observation: extra }, 'I-13').map(issue => issue.code), ['I-13']);
});

test('真实序章宿主适配器干净基线：新局与接取任务后全部断言零误报', async () => {
  const harness = createPlaythroughHarness({ targetQuestId: 'grafton-mission' });
  const oracle = createPlaythroughOracle();
  try {
    await harness.startNewGame();
    const opening = observePlaythroughHarness(harness);
    assert.equal(opening.mapId, 'shadow-camp');
    assert.equal(opening.state.completedEvents.includes('event-0'), true);
    const openingIssues = oracle.evaluate({ harness, observation: opening, stepName: 'opening' });
    assert.deepEqual(openingIssues, [], `新局观察应零误报：${issueText(openingIssues)}`);

    await harness.triggerEvent('event-1');
    await harness.confirmPopup();
    const accepted = observePlaythroughHarness(harness);
    assert.equal(accepted.state.quests['grafton-mission'], 'active');
    assert.equal(accepted.state.completedEvents.includes('event-1'), true);
    const acceptedIssues = oracle.evaluate({ harness, stepName: 'accepted' });
    assert.deepEqual(acceptedIssues, [], `自动从宿主读取观察时也应零误报：${issueText(acceptedIssues)}`);
  } finally {
    harness.dispose();
  }
});