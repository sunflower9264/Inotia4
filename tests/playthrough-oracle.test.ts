// @playthrough-sim 模拟真实游玩测试：除非用户明确要求，不要运行
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ORACLE_CODES,
  createPlaythroughOracle,
  type OracleCheckContext,
  type OracleObservation,
} from './support/playthrough-oracle.ts';
import {
  buildCalibrationScenarios,
  independentOfficialLedger,
  makeMap,
  makeState,
  minimalContent,
} from './support/playthrough-oracle-fixtures.ts';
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

test('I-02：头顶图标状态必须与 session.marker 一致', () => {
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

test('I-05：合法等待状态遮蔽主线未断链；没有等待状态时失败', () => {
  const base = scenario()['mainline-chain-masked-by-side'].defect.observation!;
  const waiting: OracleObservation = {
    ...base,
    state: {
      ...base.state,
      activeEncounters: [{ id: 'waiting-1', map: 'field', status: 'active' }],
    },
  };
  assert.deepEqual(onlyCode({ observation: waiting }, 'I-05'), []);
  assert.deepEqual(onlyCode({ observation: base }, 'I-05').map(issue => issue.code), ['I-05']);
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

test('I-13：最终覆盖检查缺失台账时禁止静默通过', () => {
  const base = scenario()['coverage-missing-choice-case'].clean.observation!;
  const missing: OracleObservation = { ...base, coverage: undefined };
  assert.deepEqual(onlyCode({ observation: missing }, 'I-13'), []);
  const required = issuesOf({ observation: missing, requireCoverage: true });
  assert.deepEqual(required.map(issue => issue.code), ['I-13']);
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