import assert from 'node:assert/strict';
import test from 'node:test';
import type { SceneActorState } from '../src/domain/scene-snapshot.ts';
import { buildTestWorldScene, loadWorldSceneClass } from './support/world-scene-fixture.ts';

const WorldScene = await loadWorldSceneClass();

interface Calls {
  visible: boolean[];
  alpha: number[];
  clips: string[];
}

function makeCharacter(id: string, x: number, y: number): { entity: { id: string }; container: Record<string, unknown>; calls: Calls } {
  const calls: Calls = { visible: [], alpha: [], clips: [] };
  const container = {
    x,
    y,
    visible: true,
    alpha: 1,
    setVisible(value: boolean) {
      calls.visible.push(value);
      container.visible = value;
      return container;
    },
    setAlpha(value: number) {
      calls.alpha.push(value);
      container.alpha = value;
      return container;
    },
  };
  return { entity: { id }, container, calls };
}

test('restoreScenePositions skips stageHidden actors while still restoring the rest of the scene', () => {
  const hidden = makeCharacter('hidden-npc', 10, 20);
  const visible = makeCharacter('visible-npc', 30, 40);
  const placed: { visual: unknown; position: { x: number; y: number }; enabled: boolean }[] = [];
  const scene = buildTestWorldScene(WorldScene, {
    map: { id: 'arena' } as never,
    characters: [hidden, visible] as never,
    movement: {
      placeAll(entries: { visual: unknown; position: { x: number; y: number }; enabled: boolean }[]) {
        placed.push(...entries);
      },
      refreshShape() {},
      position: (visual: { container: { x: number; y: number } }) => ({ x: visual.container.x, y: visual.container.y }),
    },
    app: {},
    sceneOverrides: {
      setClip(character: { entity: { id: string } }, name: string) {
        const target = character === hidden ? hidden : visible;
        target.calls.clips.push(name);
      },
      rebuildInteractionIndex() {},
      refreshMinimapInteractions() {},
    },
  });

  const actors: SceneActorState[] = [
    {
      id: 'entity:hidden-npc',
      ref: { source: 'world', map: 'arena', entityId: 'hidden-npc' },
      authority: 'npc',
      actor: 'npc',
      x: 200,
      y: 210,
      facing: 'east',
      visible: true,
      alpha: 0.4,
      stageHidden: true,
    },
    {
      id: 'entity:visible-npc',
      ref: { source: 'world', map: 'arena', entityId: 'visible-npc' },
      authority: 'npc',
      actor: 'npc',
      x: 80,
      y: 90,
      facing: 'north',
      visible: true,
      alpha: 0.7,
    },
  ];

  scene.restoreScenePositions({ map: 'arena', actors });

  assert.deepEqual(hidden.calls, { visible: [], alpha: [], clips: [] }, '舞台临时隐藏的角色不写显隐、透明度和动作');
  assert.equal(placed.some(entry => entry.visual === hidden), false, '舞台临时隐藏的角色不参与落位');
  assert.deepEqual(visible.calls.alpha, [0.7]);
  assert.deepEqual(visible.calls.visible, [true]);
  assert.deepEqual(visible.calls.clips, ['idle-north']);
  assert.deepEqual(placed, [{ visual: visible, position: { x: 80, y: 90 }, enabled: true }]);
});
