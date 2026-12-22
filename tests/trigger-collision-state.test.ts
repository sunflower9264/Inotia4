import assert from 'node:assert/strict';
import test from 'node:test';
import type { StoryContext } from '../src/application/ports.ts';
import type { Campaign } from '../src/domain/campaign.ts';
import type { ActorDefinition, EntityPlacement } from '../src/domain/content.ts';
import { WorldTriggerCoordinator, type TriggerCharacter } from '../src/scenes/world-triggers.ts';
import { buildTestWorldScene, loadWorldSceneClass } from './support/world-scene-fixture.ts';

const WorldScene = await loadWorldSceneClass();

function makeCampaign(): Campaign {
  return {
    version: 2,
    contentVersion: 1,
    start: { map: 'arena', x: 0, y: 0, actor: 'hero', facing: 'south', script: 'intro' },
    scripts: {
      intro: { entry: 'n1', nodes: [{ id: 'n1', presentation: [], commands: [], exit: { type: 'end' } }] },
    },
    events: [
      {
        id: 'corridor',
        source: 'region',
        map: 'arena',
        region: { x: 100, y: 0, width: 8, height: 64 },
        script: 'intro',
      },
    ],
    quests: [],
    questGroups: [],
    placements: [],
  };
}

function makeBlocker(options: { visible?: boolean; collisionEnabled?: boolean }): TriggerCharacter {
  return {
    entity: { id: 'chest-1', actor: 'chest', flip: false },
    actor: { collision: { x: -16, y: -20, width: 32, height: 40 } },
    container: { x: 104, y: 30, visible: options.visible ?? true },
    ...(options.collisionEnabled === undefined ? {} : { collisionEnabled: () => options.collisionEnabled! }),
  };
}

function stepWithBlocker(character: TriggerCharacter): 'region' | 'exit' | 'none' {
  const coordinator = new WorldTriggerCoordinator();
  const director = {
    allowsAutomaticEvent: () => true,
    runtime: { eventStatus: () => 'idle' },
    enterRegion: async () => true,
  };
  return coordinator.stepAfterMovement({
    map: { id: 'arena' },
    campaign: makeCampaign(),
    session: {} as StoryContext['session'],
    director: director as never,
    characters: [character],
    pos: { x: 140, y: 30 },
    previousPos: { x: 60, y: 30 },
    moving: true,
    playStory: () => {},
    onExit: () => {},
  });
}

test('a visible character whose collision is disabled does not block region triggers', () => {
  assert.equal(stepWithBlocker(makeBlocker({ collisionEnabled: true })), 'none', '碰撞启用时障碍挡住整段扫掠');
  assert.equal(stepWithBlocker(makeBlocker({ collisionEnabled: false })), 'region', '宝箱渐隐期物理体禁用后不再当作实体障碍');
});

test('visibility and omitted collisionEnabled keep the previous blocking behavior', () => {
  assert.equal(stepWithBlocker(makeBlocker({})), 'none', '缺少 collisionEnabled 时按碰撞启用处理');
  assert.equal(stepWithBlocker(makeBlocker({ visible: false, collisionEnabled: true })), 'region', '容器隐藏时不阻挡');
});

test('WorldScene.createActor wires collisionEnabled to the registered movement actor state', () => {
  const actor: ActorDefinition = {
    id: 'npc',
    name: 'npc',
    description: '',
    portrait: null,
    collision: { x: -8, y: -8, width: 16, height: 16 },
    clips: {},
  };
  const entity: EntityPlacement = { id: 'npc-1', actor: 'npc', authority: 'static', x: 40, y: 50 };
  let enabled = true;
  let registered: unknown;
  const scene = buildTestWorldScene(WorldScene, {
    map: { id: 'arena', width: 320, height: 320 } as never,
    app: {
      session: {
        storyWorld: {
          actorAppearance: (id: string) => id,
          entity: () => undefined,
        },
      },
      world: { actors: { npc: actor } },
    },
    movement: {
      register(character: unknown) { registered = character; },
      actor() { return { enabled: () => enabled }; },
      setEnabled() {},
      remove() {},
      placeAll() {},
    },
  }) as unknown as {
    createActor(entity: EntityPlacement): { collisionEnabled?: () => boolean };
  };

  const character = scene.createActor(entity);
  assert.equal(character, registered);
  assert.equal(typeof character.collisionEnabled, 'function');
  assert.equal(character.collisionEnabled!(), true);
  enabled = false;
  assert.equal(character.collisionEnabled!(), false);
});
