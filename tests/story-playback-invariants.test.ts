import assert from 'node:assert/strict';
import test from 'node:test';
import type { Campaign } from '../src/domain/campaign.ts';
import { mapPlacementCandidates } from '../src/domain/map-placement.ts';
import { NavigationWorld } from '../src/domain/navigation-world.ts';
import { collectStoryWorldChanges } from '../src/domain/scene-delta.ts';
import type { SceneActorState, SceneSnapshot } from '../src/domain/scene-snapshot.ts';
import { storyCommitCommands } from '../src/domain/story-commit.ts';
import type { PerformanceAction, StoryStage, StoryStageSnapshot } from '../src/domain/story-performance.ts';
import { applyStorySceneAction, hidePendingEntrances, resolveStoryScene } from '../src/domain/story-scene.ts';
import { flattenStoryActions } from '../src/domain/story-script.ts';
import { StoryWorldState } from '../src/domain/story-world.ts';
import { headlessContent } from './helpers/story-playthrough.ts';

const NON_SCENE_ACTIONS = new Set(['dialogue', 'choice', 'quest-popup', 'sound', 'music', 'wait', 'fade', 'camera-point']);

function baseSceneForStage(stage: StoryStage, campaign: Campaign): SceneSnapshot {
  const map = headlessContent.maps.get(stage.map);
  assert.ok(map, `舞台地图不存在：${stage.map}`);
  const actors: SceneActorState[] = [
    {
      id: 'player',
      ref: { source: 'party', memberId: 'player' },
      actor: campaign.start.actor,
      x: stage.x,
      y: stage.y,
      facing: stage.facing,
      visible: stage.playerVisible,
    },
    ...mapPlacementCandidates(map, campaign).map(entity => ({
      id: `entity:${entity.id}`,
      ref: { source: 'world' as const, map: stage.map, entityId: entity.id },
      authority: entity.authority,
      actor: entity.actor,
      characterId: entity.characterId,
      x: entity.x ?? 0,
      y: entity.y ?? 0,
      facing: (entity as typeof entity & { facing?: 'north' | 'south' | 'east' | 'west' }).facing ?? 'south',
      visible: true,
    })),
  ];
  return { map: stage.map, actors };
}

function replayStageActions(
  stage: StoryStage,
  actions: readonly PerformanceAction[],
  campaign: Campaign,
  skipFlattened: boolean,
): { snapshot: StoryStageSnapshot; worldChanges: ReturnType<typeof collectStoryWorldChanges> } {
  const base = baseSceneForStage(stage, campaign);
  const committed = new Map<string, SceneSnapshot>([[stage.map, structuredClone(base)]]);
  let snapshot = resolveStoryScene(stage, base);
  const pendingEntrances = flattenStoryActions(actions as never)
    .flatMap(action => (action.type === 'appear' || action.type === 'show') ? [action.target] : []);
  if (pendingEntrances.length) snapshot = hidePendingEntrances(snapshot, stage, pendingEntrances);

  const sequence = skipFlattened ? flattenStoryActions(actions as never) : actions;
  for (const action of sequence) {
    if (action === stage) continue;
    if (action.type === 'stage') break;
    if (NON_SCENE_ACTIONS.has(action.type)) continue;
    snapshot = applyStorySceneAction(snapshot, action as PerformanceAction);
  }
  const scenes = new Map<string, SceneSnapshot>([[stage.map, snapshot.scene]]);
  return { snapshot, worldChanges: collectStoryWorldChanges(scenes, committed) };
}

function verifyStageLandingContract(campaign: Campaign): number {
  const { maps, world } = headlessContent;
  const heroShape = world.actors[campaign.start.actor]!;
  const navCache = new Map<string, NavigationWorld>();
  const navFor = (mapId: string) => {
    let nav = navCache.get(mapId);
    if (!nav) {
      nav = new NavigationWorld(maps.get(mapId)!);
      navCache.set(mapId, nav);
    }
    return nav;
  };

  let verified = 0;
  for (const [scriptId, script] of Object.entries(campaign.scripts)) {
    for (const node of script.nodes) {
      const stages = (node.presentation ?? []).filter((action): action is StoryStage => action.type === 'stage');
      if (!stages.length) continue;
      const lastStage = stages.at(-1)!;
      const lastStageIndex = node.presentation.lastIndexOf(lastStage);
      const trailingActions = node.presentation.slice(lastStageIndex + 1) as PerformanceAction[];
      const { snapshot, worldChanges } = replayStageActions(lastStage, trailingActions, campaign, false);

      const explicitTravel = node.commands.some(
        command => command.type === 'travel' || (command.type === 'world' && command.command.kind === 'travel'),
      );
      if (explicitTravel) {
        verified++;
        continue;
      }

      // 模拟跨图触发该舞台：无论是否 retainPlayerPosition，收尾交还控制权时必须落到 stage.map 且在地图合法范围
      const otherMap = lastStage.map === 'shadow-camp' ? 'shadow-forest-west' : 'shadow-camp';
      const baselineLocation = { map: otherMap, x: 64, y: 64, facing: 'south' as const };
      const storyWorld = new StoryWorldState();
      storyWorld.apply({ kind: 'travel', destination: baselineLocation });
      const committed = storyCommitCommands(
        {
          runId: 'run-probe',
          node: { script: scriptId, node: node.id },
          commands: node.commands,
          stage: snapshot,
          checkpoint: {
            version: 2,
            sequence: 1,
            completedEvents: [],
            encounterResults: [],
            handledOccurrences: [],
            occurrenceSequences: [],
            pendingOccurrences: [],
            runs: [{
              id: 'run-probe',
              occurrence: 'occ-probe',
              script: scriptId,
              cursor: { script: scriptId, node: node.id },
              stack: [],
              status: 'completed',
              stage: snapshot,
            }],
          },
        },
        storyWorld,
        worldChanges,
        () => false,
        { baselineLocation },
      );

      const travelCmd = committed.find(cmd => cmd.type === 'travel');
      assert.ok(travelCmd && travelCmd.type === 'travel', `${scriptId}/${node.id}: 跨图演出收尾缺少正式世界 travel 命令`);
      assert.equal(
        travelCmd.destination.map,
        lastStage.map,
        `${scriptId}/${node.id}: 跨图演出收尾必须落到舞台地图 ${lastStage.map}，而不是留在 ${travelCmd.destination.map}`,
      );
      const map = maps.get(lastStage.map)!;
      const { x, y } = travelCmd.destination;
      assert.ok(
        x >= 0 && y >= 0 && x <= map.width && y <= map.height,
        `${scriptId}/${node.id}: 舞台落点 (${x},${y}) 超出地图 ${lastStage.map} 边界 (${map.width}x${map.height})`,
      );
      // 仅对主角可见、不离场且未用显式 teleport 离开地形的常规落地舞台校核地形可站立
      const playerActor = snapshot.scene.actors.find(a => a.id === 'player');
      if (playerActor?.visible && !playerActor.removed && lastStage.playerVisible) {
        const nav = navFor(lastStage.map);
        const nearbyWalkable = nav.terrainFree({ x, y }) || !!nav.nearest(heroShape, { x, y });
        assert.ok(nearbyWalkable, `${scriptId}/${node.id}: 地图 ${lastStage.map} 落点 (${x},${y}) 周围无可行走落脚点`);
      }
      verified++;
    }
  }
  return verified;
}

test('全部 1198 段脚本 / 1113 张舞台：正常步进与跳过展平的最终逻辑快照与世界变更集完全一致', () => {
  const { campaign } = headlessContent;
  assert.equal(Object.keys(campaign.scripts).length, 1198);
  let stagesChecked = 0;

  for (const [scriptId, script] of Object.entries(campaign.scripts)) {
    for (const node of script.nodes) {
      const presentation = node.presentation ?? [];
      for (let i = 0; i < presentation.length; i++) {
        const action = presentation[i]!;
        if (action.type !== 'stage') continue;
        stagesChecked++;
        const slice: PerformanceAction[] = [];
        for (let j = i + 1; j < presentation.length; j++) {
          const next = presentation[j]!;
          if (next.type === 'stage') break;
          slice.push(next as PerformanceAction);
        }
        const normal = replayStageActions(action, slice, campaign, false);
        const skipped = replayStageActions(action, slice, campaign, true);

        assert.deepEqual(
          skipped.snapshot.scene,
          normal.snapshot.scene,
          `${scriptId}/${node.id}(stage#${i}): 跳过展平与逐步执行的最终逻辑舞台快照不一致`,
        );
        assert.deepEqual(
          skipped.worldChanges,
          normal.worldChanges,
          `${scriptId}/${node.id}(stage#${i}): 跳过展平与逐步执行的世界实体变更集不一致`,
        );

        // 任何在本幕执行了 appear/show 的演员，收尾时不得残留 stageHidden
        const shownTargets = new Set(
          flattenStoryActions(slice as never)
            .flatMap(a => (a.type === 'appear' || a.type === 'show') ? [a.target] : []),
        );
        for (const [alias, actorId] of normal.snapshot.bindings) {
          if (!shownTargets.has(alias)) continue;
          const actor = normal.snapshot.scene.actors.find(a => a.id === actorId);
          if (actor && !actor.removed && actor.visible) {
            assert.equal(actor.stageHidden, undefined, `${scriptId}/${node.id}: 演员 ${alias} 出场后仍残留 stageHidden`);
          }
        }
      }
    }
  }
  assert.equal(stagesChecked, 1113, `应覆盖全部 1113 张舞台，实际 ${stagesChecked}`);
});

test('全部演出节点跨图触发收尾均通过 storyCommitCommands 正确落回舞台地图与合法边界', () => {
  const verified = verifyStageLandingContract(headlessContent.campaign);
  assert.ok(verified >= 500, `应覆盖全部含舞台的演出节点，实际 ${verified}`);
});

test('演出不变式反作弊自证：越界落点必报错，且 collectStoryWorldChanges 绝不写回已移除演员', () => {
  const mutated = structuredClone(headlessContent.campaign);
  const firstStageNode = Object.values(mutated.scripts)
    .flatMap(s => s.nodes)
    .find(n => (n.presentation ?? []).some(a => a.type === 'stage') && !n.commands.some(c => c.type === 'travel'))!;
  const st = firstStageNode.presentation.find(a => a.type === 'stage')!;
  if (st.type === 'stage') st.x = -64;
  assert.throws(() => verifyStageLandingContract(mutated), /超出地图.*边界/, '越界舞台落点必须被落图契约拦截');

  const before: SceneSnapshot = {
    map: 'shadow-camp',
    actors: [{
      id: 'entity:npc-1',
      ref: { source: 'world', map: 'shadow-camp', entityId: 'npc-1' },
      actor: 'darius',
      x: 100,
      y: 100,
      facing: 'south',
      visible: true,
    }],
  };
  const after: SceneSnapshot = {
    map: 'shadow-camp',
    actors: [{
      ...before.actors[0]!,
      x: 140,
      visible: false,
      removed: true,
    }],
  };
  assert.deepEqual(
    collectStoryWorldChanges(new Map([['shadow-camp', after]]), new Map([['shadow-camp', before]])),
    [],
    '共享 collectStoryWorldChanges 必须跳过 removed 演员，防止演出器和无头测试分叉',
  );
});
