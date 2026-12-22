import assert from 'node:assert/strict';
import test from 'node:test';
import type { StoryStage } from '../src/domain/story-performance.ts';
import { storyExitId } from '../src/domain/story-world.ts';
import { createWorldBindings } from '../tools/sequel-integration/world-bindings.ts';
import { SEQUEL_QUESTS } from '../tools/warrior-viewer/sequel/index.ts';
import { findVisibleEntity } from './support/quest-content-helpers.ts';
import {
  acceptAvailableQuest,
  activeEncounterByPrefix,
  bfsReachableMaps,
  completeQuest453,
  eventOf,
  exitAvailableInSession,
  interactPlacement,
  loseActiveEncounter,
  placeAt,
  sequelContent as content,
  setFlags,
  winActiveEncounter,
  withRuntime,
  type SequelProgressThrough,
} from './support/sequel-test-helpers.ts';

const POSTGAME_SHORTCUT_EXIT_RE = /^(?:L\d+[AB]|S\d+)$/;

test('原版终局无缝交接续篇（quest-453 -> event-548 -> #S01 门外的灰烬）：重置原版终战、弹出续篇提示并自动接取', async () => {
  const emittedMessages: string[] = [];
  await withRuntime(
    async h => {
      assert.equal(h.session.status('quest-seq-01'), 'locked', '完成 event-548 前 quest-seq-01 必须锁定');
      await completeQuest453(h);

      assert.equal(h.session.status('quest-453'), 'available', 'event-548 应将 quest-453 重置为 available');
      assert.equal(h.session.questBook.completedCycles('quest-453'), 1, 'quest-453 completedCycles 应递增为 1');
      assert.ok(emittedMessages.includes('新的篇章已开启：门外的灰烬'), '实机运行 event-548 应弹出续篇开启提示');
      assert.equal(emittedMessages.some(text => text.includes('请期待下一部作品')), false);
      assert.equal(emittedMessages.some(text => text.includes('完成了艾诺迪亚4的所有剧情')), false);

      assert.ok(h.session.runtimeState.completedEvents.includes('event-seq-01-accept'));
      assert.equal(h.session.status('quest-seq-01'), 'active');
      assert.ok(h.log.popups.some(popup => popup.kind === 'start' && popup.questId === 'quest-seq-01'));
      assert.deepEqual(h.log.errors, []);
    },
    {
      onStageAction: action => {
        if (action.type === 'instant-message') emittedMessages.push(action.text);
      },
    },
  );

  await withRuntime(async h => {
    await completeQuest453(h);
    assert.equal(h.session.status('quest-seq-01'), 'active');
    const startPopups = h.log.popups.filter(popup => popup.kind === 'start' && popup.questId === 'quest-seq-01').length;

    await h.director.notify('event', 'event-548', h.session.storyWorld.currentLocation?.map);
    await h.settle();
    assert.equal(h.session.status('quest-seq-01'), 'active', '重复通知已完成事件不得重复接取续篇首任务');
    assert.equal(
      h.log.popups.filter(popup => popup.kind === 'start' && popup.questId === 'quest-seq-01').length,
      startPopups,
      '重复通知不得重复弹出同一任务的开始提示',
    );
    assert.deepEqual(h.log.errors, []);
  });
});

test('通关后世界通路与全续篇地图 100% BFS 可达性（含黑暗空间双向裂隙，零豁免）', async () => {
  await withRuntime(async h => {
    assert.equal(h.session.status('quest-seq-67'), 'available', '#S67 应可接取');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-548'), '存档应已通关原版终局');

    const postGameRules = (content.campaign.exitRules ?? []).filter(rule => POSTGAME_SHORTCUT_EXIT_RE.test(rule.id));
    assert.equal(postGameRules.length, 49, 'campaign.exitRules 应包含全部 49 条通关捷径');
    for (const rule of postGameRules) {
      const map = content.maps.get(rule.map);
      assert.ok(map, `通关捷径地图不存在：${rule.map}`);
      const matchingExits = map.exits.filter(exit => storyExitId(rule.map, exit) === rule.id);
      assert.ok(matchingExits.length > 0, `地图 ${rule.map} 缺少捷径出口 ${rule.id}`);
      for (const exit of matchingExits) {
        assert.equal(exitAvailableInSession(h, rule.map, exit), true, `通关后捷径 ${rule.id} 必须开放`);
      }
    }

    const layer2Id = 'kiyan-s-final-memory-layer-2-ecc3d1ca';
    const steelDoors = content.maps.get(layer2Id)!.entities.filter(e => e.characterId === 'npc-306' || e.characterId === 'npc-320');
    assert.equal(steelDoors.length, 3);
    for (const door of steelDoors) {
      assert.equal(h.session.isActorVisible(layer2Id, { ...door, authority: 'static' }), false);
    }
    assert.equal(h.visibleEntities(layer2Id).some(e => e.characterId === 'npc-306' || e.characterId === 'npc-320'), false);

    const churchRift = content.maps.get('sanctus-church')!.exits.find(e => e.id === 'seq-dark-space-rift');
    const darkReturn = content.maps.get('dark-space-b5a13a13')!.exits.find(e => e.id === 'seq-dark-space-return');
    assert.ok(churchRift && churchRift.destination === 'dark-space-b5a13a13', '圣堂必须存在通往黑暗空间的 seq-dark-space-rift');
    assert.ok(darkReturn && darkReturn.destination === 'sanctus-church', '黑暗空间必须存在返回圣堂的 seq-dark-space-return');

    const riftRule = content.campaign.exitRules?.find(r => r.map === 'sanctus-church' && r.id === 'seq-dark-space-rift');
    assert.deepEqual(riftRule?.condition, { type: 'quest', quest: 'quest-seq-67', status: 'settled' });
    assert.equal(exitAvailableInSession(h, 'sanctus-church', churchRift), false, '完成 #S67 前黑暗空间裂隙应关闭');
    assert.equal(exitAvailableInSession(h, 'dark-space-b5a13a13', darkReturn), true, '黑暗空间返回出口必须始终开放');

    h.director.holdTriggers();
    acceptAvailableQuest(h, 'quest-seq-67');
    h.session.applyStoryCommands([{ type: 'quest', command: { type: 'script-complete', quest: 'quest-seq-67' } }]);
    h.director.releaseTriggers();
    assert.equal(h.session.status('quest-seq-67'), 'completed');
    assert.equal(exitAvailableInSession(h, 'sanctus-church', churchRift), true, '结算 #S67 后黑暗空间裂隙应开启');

    const reachable = bfsReachableMaps(h, 'berkel-capital');
    const allSequelPlacementMaps = new Set(
      content.campaign.placements
        .filter(p => /^story-npc-seq-\d+-(?:giver|target)$/.test(p.id))
        .map(p => p.map),
    );
    assert.ok(allSequelPlacementMaps.has('dark-space-b5a13a13'), '续篇摆放地图集合应包含 dark-space-b5a13a13');
    const unreachable = [...allSequelPlacementMaps].filter(mapId => !reachable.has(mapId));
    assert.deepEqual(unreachable, [], `存在从 berkel-capital 经开放出口不可达的续篇地图：[${unreachable.join(', ')}]`);
    assert.deepEqual(h.log.errors, []);
  }, { progressThrough: 66 });
});

test('第二章兽人支线（#S33–#S38）：前置为 #S32（非 #S16）、不阻塞第三章，且全链路实机通关写入 orc-alliance-secured', async () => {
  await withRuntime(h => {
    assert.equal(h.session.status('quest-seq-16'), 'completed');
    assert.equal(h.session.status('quest-seq-33'), 'locked', '仅完成 #S16 不得提前开放 #S33');
    assert.equal(h.session.status('quest-seq-39'), 'locked', '未完成 #S32 前 #S39 不得开放');
    assert.deepEqual(h.log.errors, []);
  }, { progressThrough: 16 });

  await withRuntime(h => {
    assert.equal(h.session.status('quest-seq-32'), 'completed');
    assert.equal(h.session.status('quest-seq-33'), 'available', '完成 #S32「破局的起点」后应开放 #S33');
    assert.equal(h.session.status('quest-seq-39'), 'available', '未碰 #S33–#S38 时完成 #S32 应直接开放 #S39');
    for (let order = 34; order <= 38; order++) {
      assert.equal(h.session.status(`quest-seq-${order}`), 'locked');
    }
    assert.deepEqual(h.log.errors, []);
  }, { progressThrough: 32 });

  await withRuntime(async h => {
    assert.equal(h.session.status('quest-seq-33'), 'available');

    for (const order of [33, 34, 35, 36, 37] as const) {
      const questId = `quest-seq-${order}`;
      await interactPlacement(h, `story-npc-seq-${order}-giver`);
      assert.equal(h.session.status(questId), 'active', `${questId} 接取后应为 active`);

      await interactPlacement(h, `story-npc-seq-${order}-target`);
      assert.ok(activeEncounterByPrefix(h, `event-seq-${order}-battle`), `${questId} 应开启遭遇战`);
      await winActiveEncounter(h, `event-seq-${order}-battle`);
      assert.equal(h.session.status(questId), 'completed', `${questId} 战胜后应完成`);
    }

    assert.equal(h.session.status('quest-seq-38'), 'available');
    await interactPlacement(h, 'story-npc-seq-38-giver');
    assert.equal(h.session.status('quest-seq-38'), 'active');

    h.queueChoices('opt-0');
    await interactPlacement(h, 'story-npc-seq-38-target');
    assert.equal(h.session.status('quest-seq-38'), 'completed');
    assert.equal(h.session.flags.has('story:sequel:orc-alliance-secured'), true, '完成 #S38 必须写入 orc-alliance-secured');
    assert.ok((h.session.rewardReceiptFor('quest-seq-38')?.experience ?? 0) > 0);
    assert.deepEqual(h.log.errors, []);
  }, { progressThrough: 32 });
});

test('续篇实机战斗任务（quest-seq-01）：waitEncounter 开战、战败无锁死可重打、战胜结算并发放奖励', async () => {
  await withRuntime(async h => {
    assert.equal(h.session.status('quest-seq-01'), 'active');

    await interactPlacement(h, 'story-npc-seq-01-target');
    assert.ok(activeEncounterByPrefix(h, 'event-seq-01-battle'));

    await loseActiveEncounter(h, 'event-seq-01-battle');
    assert.equal(h.session.status('quest-seq-01'), 'active', '战败后任务必须保持 active');
    assert.equal(h.session.runtimeState.completedEvents.includes('event-seq-01-complete'), false);
    assert.equal(activeEncounterByPrefix(h, 'event-seq-01-battle'), undefined);

    await interactPlacement(h, 'story-npc-seq-01-target');
    assert.ok(activeEncounterByPrefix(h, 'event-seq-01-battle'), '战败后应可重新开战');

    const dialoguesBeforeWin = h.log.dialogues.length;
    await winActiveEncounter(h, 'event-seq-01-battle');

    assert.ok(h.session.runtimeState.completedEvents.includes('event-seq-01-complete'));
    assert.ok(h.log.dialogues.length > dialoguesBeforeWin);
    assert.equal(h.session.status('quest-seq-01'), 'completed');
    assert.ok(h.log.popups.some(popup => popup.kind === 'complete' && popup.questId === 'quest-seq-01'));
    assert.ok((h.session.rewardReceiptFor('quest-seq-01')?.experience ?? 0) > 0);
    assert.deepEqual(h.log.errors, []);
  }, { progressThrough: 0 });
});

test('原版 Boss 战斗事件地图限定与 event-546 防劫持：在 #S66 圣堂与 #S70 黑暗空间击败暗影 Boss 绝不触发 event-546', async () => {
  const expectedBossMaps: Readonly<Record<string, string>> = {
    'event-360': 'room-of-resurrection-394abb48',
    'event-361': 'room-of-resurrection-394abb48',
    'event-370': 'room-of-trials-14ea25e4',
    'event-371': 'room-of-trials-14ea25e4',
    'event-546': 'kiyan-s-final-memory-layer-5-b43f5857',
  };
  for (const [eventId, mapId] of Object.entries(expectedBossMaps)) {
    const ev = eventOf(eventId);
    assert.equal(ev.source, 'battle');
    assert.equal(ev.map, mapId, `${eventId} 必须限定在原版 Boss 地图 ${mapId}`);
  }

  await withRuntime(async h => {
    h.director.holdTriggers();
    acceptAvailableQuest(h, 'quest-seq-66');
    h.director.releaseTriggers();

    await interactPlacement(h, 'story-npc-seq-66-target');
    const enc66 = activeEncounterByPrefix(h, 'event-seq-66-battle');
    assert.ok(enc66?.spawns.some(s => s.enemyId === 'enemy-shadow-of-darkness-1'));

    await winActiveEncounter(h, 'event-seq-66-battle');
    assert.equal(h.session.runtimeState.completedEvents.includes('event-546'), false, '#S66 严禁误触发 event-546');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-seq-66-complete'));
    assert.equal(h.session.status('quest-seq-66'), 'completed');
    assert.equal(h.session.storyWorld.currentLocation?.map, 'sanctus-church', '#S66 胜利后应留在 sanctus-church');
    assert.deepEqual(h.log.errors, []);
  }, { progressThrough: 65 });

  await withRuntime(async h => {
    h.director.holdTriggers();
    acceptAvailableQuest(h, 'quest-seq-70');
    h.director.releaseTriggers();

    await interactPlacement(h, 'story-npc-seq-70-target');
    const enc70 = activeEncounterByPrefix(h, 'event-seq-70-battle');
    assert.ok(enc70?.spawns.some(s => s.enemyId === 'enemy-shadow-of-darkness-1'));

    await winActiveEncounter(h, 'event-seq-70-battle');
    assert.equal(h.session.runtimeState.completedEvents.includes('event-546'), false, '#S70 严禁误触发 event-546');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-seq-70-complete'));
    assert.equal(h.session.status('quest-seq-70'), 'completed');
    assert.deepEqual(h.log.errors, []);
  }, { progressThrough: 69 });
});

test('终局连贯实机 E2E（#S67 -> #S68 -> #S69 -> #S70 -> 真结局）：自动传送入黑暗空间并最终落脚 berkel-capital@(344,312)', async () => {
  await withRuntime(async h => {
    h.director.holdTriggers();
    setFlags(h, [
      'story:sequel:all-prisoners-saved',
      'story:sequel:cindy-truth',
      'story:sequel:confession-accepted',
      'story:sequel:mirror-accepted',
      'story:sequel:confessed-to-snow-elves',
      'story:sequel:sword-reforged',
    ]);
    acceptAvailableQuest(h, 'quest-seq-67');
    h.director.releaseTriggers();

    h.queueChoices('opt-0');
    await interactPlacement(h, 'story-npc-seq-67-target');
    assert.equal(h.session.status('quest-seq-67'), 'completed');
    assert.equal(h.session.flags.has('story:sequel:ch4-reach-for-kesar'), true);
    assert.ok(h.session.runtimeState.completedEvents.includes('event-seq-68-accept'));
    assert.equal(h.session.status('quest-seq-68'), 'active');
    assert.equal(h.session.storyWorld.currentLocation?.map, 'dark-space-b5a13a13');

    await interactPlacement(h, 'story-npc-seq-68-target', { moveToMap: false });
    await winActiveEncounter(h, 'event-seq-68-battle');
    assert.equal(h.session.status('quest-seq-68'), 'completed');
    assert.equal(h.session.status('quest-seq-69'), 'available');
    assert.equal(h.session.storyWorld.currentLocation?.map, 'dark-space-b5a13a13');

    await interactPlacement(h, 'story-npc-seq-69-giver', { moveToMap: false });
    assert.equal(h.session.status('quest-seq-69'), 'active');
    await interactPlacement(h, 'story-npc-seq-69-target', { moveToMap: false });
    assert.equal(h.session.status('quest-seq-69'), 'completed');
    assert.equal(h.session.status('quest-seq-70'), 'available');

    await interactPlacement(h, 'story-npc-seq-70-giver', { moveToMap: false });
    assert.equal(h.session.status('quest-seq-70'), 'active');
    await interactPlacement(h, 'story-npc-seq-70-target', { moveToMap: false });
    await winActiveEncounter(h, 'event-seq-70-battle');

    assert.equal(h.session.runtimeState.completedEvents.includes('event-546'), false);
    assert.equal(h.session.status('quest-seq-70'), 'completed');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-seq-70-end-true'));
    assert.equal(h.session.flags.has('story:sequel:ending-true'), true);
    const loc = h.session.storyWorld.currentLocation;
    assert.equal(loc?.map, 'berkel-capital');
    assert.equal(loc?.x, 344);
    assert.equal(loc?.y, 312);
    assert.deepEqual(h.log.errors, []);
  }, { progressThrough: 66 });
});

test('反派幕间剧不传送玩家（event-seq-14 / 32 / 58-complete）：反派舞台隐藏主角且尾幕回归凯恩所在地图', async () => {
  const cases: readonly {
    readonly questId: string;
    readonly progressThrough: SequelProgressThrough;
    readonly scriptId: string;
    readonly targetPlacementId: string;
    readonly villainMaps: readonly string[];
    readonly expectedReturnMap: string;
  }[] = [
    {
      questId: 'quest-seq-14',
      progressThrough: 13,
      scriptId: 'event-seq-14-complete',
      targetPlacementId: 'story-npc-seq-14-target',
      villainMaps: ['land-of-exile-9-1c78a4b7', 'ronarck-cliffs-4f1b6c32'],
      expectedReturnMap: 'snow-fey-village-entrance-b3b45a65',
    },
    {
      questId: 'quest-seq-32',
      progressThrough: 31,
      scriptId: 'event-seq-32-complete',
      targetPlacementId: 'story-npc-seq-32-target',
      villainMaps: ['endless-snowfield-2-3f6ae6b6'],
      expectedReturnMap: 'shadow-training-dungeon-2-a6b8293b',
    },
    {
      questId: 'quest-seq-58',
      progressThrough: 57,
      scriptId: 'event-seq-58-complete',
      targetPlacementId: 'story-npc-seq-58-target',
      villainMaps: ['berkel-capital-square-3807c990'],
      expectedReturnMap: 'endless-snowfield-3-7aae3af7',
    },
  ];

  for (const spec of cases) {
    const script = content.campaign.scripts[spec.scriptId];
    assert.ok(script, `缺少脚本 ${spec.scriptId}`);
    const stages = script.nodes.flatMap(node =>
      node.presentation.filter((action): action is StoryStage => action.type === 'stage'),
    );
    for (const villainMap of spec.villainMaps) {
      const villainStages = stages.filter(stage => stage.map === villainMap);
      assert.ok(villainStages.length > 0, `${spec.scriptId} 应包含反派幕间舞台 ${villainMap}`);
      for (const stage of villainStages) {
        assert.equal(stage.playerVisible, false, `${spec.scriptId} 的反派幕间舞台 ${villainMap} 必须隐藏主角`);
      }
    }

    const settleNode = script.nodes.find(node => node.id === 'settle');
    const landingStage = settleNode?.presentation.find((action): action is StoryStage => action.type === 'stage');
    assert.ok(landingStage, `${spec.scriptId} 必须在 settle 节点设置回归舞台`);
    assert.equal(landingStage.map, spec.expectedReturnMap);
    assert.equal(landingStage.playerVisible, true);

    await withRuntime(async h => {
      h.director.holdTriggers();
      acceptAvailableQuest(h, spec.questId);
      h.director.releaseTriggers();

      await interactPlacement(h, spec.targetPlacementId);
      assert.equal(h.session.status(spec.questId), 'completed');
      assert.equal(
        h.session.storyWorld.currentLocation?.map,
        spec.expectedReturnMap,
        `${spec.scriptId} 结束后玩家应回到凯恩地图 ${spec.expectedReturnMap}，不得滞留反派地图`,
      );
      assert.deepEqual(h.log.errors, []);
    }, { progressThrough: spec.progressThrough });
  }
});

test('无伪造替身说话人：#S07 由踏入罗尼恩村自动接取无多余尤希娅摆放，#S70 战前交互指向黑暗力量堆而非卫兵', async () => {
  const ev07Accept = eventOf('event-seq-07-accept');
  assert.equal(ev07Accept.source, 'map-entry');
  assert.equal(ev07Accept.map, 'rinoen-village-07e6707c');
  assert.equal(
    content.campaign.placements.some(p => p.id === 'story-npc-seq-07-giver'),
    false,
    '#S07 不得存在多余的 story-npc-seq-07-giver 摆放',
  );

  await withRuntime(async h => {
    assert.equal(h.session.status('quest-seq-06'), 'completed');
    assert.equal(h.session.status('quest-seq-07'), 'available');

    placeAt(h, 'rinoen-village-07e6707c', 328, 424);
    await h.director.enterMap('rinoen-village-07e6707c');
    await h.settle();

    assert.ok(h.session.runtimeState.completedEvents.includes('event-seq-07-accept'));
    assert.equal(h.session.status('quest-seq-07'), 'active', '踏入罗尼恩村应自动接取 quest-seq-07');
    assert.deepEqual(h.log.errors, []);
  }, { progressThrough: 6 });

  const ev70During = eventOf('event-seq-70-during');
  assert.equal(ev70During.near, 'enemy-dark-forces-of-evil-1');
  assert.notEqual(ev70During.near, 'story-berkel-soldier-1b19f909');
  const target70 = content.campaign.placements.find(p => p.id === 'story-npc-seq-70-target');
  assert.ok(target70);
  assert.equal(target70.actor, 'enemy-dark-forces-of-evil-1');
  assert.notEqual(target70.actor, 'story-berkel-soldier-1b19f909');

  await withRuntime(async h => {
    h.director.holdTriggers();
    acceptAvailableQuest(h, 'quest-seq-70');
    h.director.releaseTriggers();
    placeAt(h, 'dark-space-b5a13a13', target70.x, target70.y);
    const visibleTarget70 = findVisibleEntity(h, 'dark-space-b5a13a13', 'enemy-dark-forces-of-evil-1', 'story-npc-seq-70-target');
    assert.equal(visibleTarget70.actor, 'enemy-dark-forces-of-evil-1');
  }, { progressThrough: 69 });
});

test('全量 70 续篇任务地图一致性与摆放最小间距（>= 16px，零重叠）', () => {
  const bindings = createWorldBindings(content.world, content.battle);

  const mapMismatches: string[] = [];
  for (const quest of SEQUEL_QUESTS) {
    const tag = String(quest.order).padStart(2, '0');
    const authoredMaps = new Set(quest.scenes.map(scene => bindings.resolveMapId(scene.map)));

    for (const role of ['giver', 'target'] as const) {
      const placement = content.campaign.placements.find(p => p.id === `story-npc-seq-${tag}-${role}`);
      if (placement && !authoredMaps.has(placement.map)) {
        mapMismatches.push(`${quest.id} ${role} 摆放地图 ${placement.map} 不在剧本场景中`);
      }
    }
    for (const suffix of ['accept', 'during', 'retry', 'complete'] as const) {
      const script = content.campaign.scripts[`event-seq-${tag}-${suffix}`];
      if (!script) continue;
      for (const node of script.nodes) {
        for (const action of node.presentation) {
          if (action.type === 'stage' && !authoredMaps.has(action.map)) {
            mapMismatches.push(`${quest.id} ${suffix}/${node.id} 舞台地图 ${action.map} 不在剧本场景中`);
          }
        }
        if (node.exit.type === 'waitEncounter' && !authoredMaps.has(node.exit.encounter.map)) {
          mapMismatches.push(`${quest.id} ${suffix}/${node.id} 遭遇战地图 ${node.exit.encounter.map} 不在剧本场景中`);
        }
      }
    }
  }
  assert.deepEqual(mapMismatches, [], `续篇地图一致性失败：\n${mapMismatches.join('\n')}`);

  const placementsByMap = new Map<string, typeof content.campaign.placements>();
  for (const placement of content.campaign.placements) {
    const list = placementsByMap.get(placement.map);
    if (list) list.push(placement);
    else placementsByMap.set(placement.map, [placement]);
  }

  const spacingViolations: string[] = [];
  for (const [mapId, list] of placementsByMap) {
    const map = content.maps.get(mapId);
    assert.ok(map, `摆放引用了不存在的地图：${mapId}`);
    for (const sequelPlacement of list) {
      if (!sequelPlacement.id.startsWith('story-npc-seq-')) continue;
      for (const other of list) {
        if (other.id === sequelPlacement.id) continue;
        const dist = Math.hypot(sequelPlacement.x - other.x, sequelPlacement.y - other.y);
        if (dist < 16) {
          spacingViolations.push(`${mapId}: ${sequelPlacement.id} 与 ${other.id} 间距 ${dist.toFixed(1)}px < 16px`);
        }
      }
      for (const entity of map.entities) {
        const dist = Math.hypot(sequelPlacement.x - entity.x, sequelPlacement.y - entity.y);
        if (dist < 16) {
          spacingViolations.push(`${mapId}: ${sequelPlacement.id} 与静态实体 ${entity.id} 间距 ${dist.toFixed(1)}px < 16px`);
        }
      }
    }
  }
  assert.deepEqual(spacingViolations, [], `续篇摆放间距不足 16px：\n${spacingViolations.join('\n')}`);
});
