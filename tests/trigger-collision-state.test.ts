import assert from 'node:assert/strict';
import test from 'node:test';
import type { Campaign } from '../src/domain/campaign.ts';
import type { ActorDefinition, EntityPlacement } from '../src/domain/content.ts';
import { WorldTriggerCoordinator, type TriggerCharacter } from '../src/scenes/world-triggers.ts';
import { buildTestWorldScene, loadWorldSceneClass } from './support/world-scene-fixture.ts';

const WorldScene = await loadWorldSceneClass();

const REGION = { x: 100, y: 100, width: 32, height: 32 };
const MAP = { id: 'trigger-map' };
const CAMPAIGN = {
  events: [
    {
      id: 'region-gate',
      source: 'region',
      map: MAP.id,
      key: 'region-gate',
      script: 'event-region',
      region: REGION,
      repeat: true,
    },
  ],
} as unknown as Campaign;

function stepThroughRegion(character: TriggerCharacter) {
  const coordinator = new WorldTriggerCoordinator();
  const entered: string[] = [];
  const result = coordinator.stepAfterMovement({
    map: MAP,
    campaign: CAMPAIGN,
    session: { storyWorld: { exitEnabled: () => true }, evaluateCondition: () => true } as never,
    director: {
      allowsAutomaticEvent: () => true,
      runtime: { eventStatus: () => 'idle' } as never,
      enterRegion: async id => {
        entered.push(id);
        return true;
      },
    },
    characters: [character],
    previousPos: { x: 116, y: 80 },
    pos: { x: 116, y: 120 },
    moving: true,
    playStory: work => work(),
    onExit: () => {},
  });
  return { result, entered };
}

function obstacle(options: { visible?: boolean; collisionEnabled?: () => boolean } = {}): TriggerCharacter {
  return {
    entity: { id: 'obstacle', actor: 'chest' },
    actor: { collision: { x: -32, y: -32, width: 64, height: 64 } },
    container: { x: 116, y: 100, visible: options.visible ?? true },
    ...(options.collisionEnabled ? { collisionEnabled: options.collisionEnabled } : {}),
  };
}

test('a visible character with disabled collision does not block region triggers', () => {
  const { result, entered } = stepThroughRegion(obstacle({ collisionEnabled: () => false }));
  assert.equal(result, 'region');
  assert.deepEqual(entered, ['region-gate']);
});

test('a visible character with enabled collision still blocks region triggers', () => {
  const { result, entered } = stepThroughRegion(obstacle({ collisionEnabled: () => true }));
  assert.equal(result, 'none');
  assert.deepEqual(entered, []);
});

test('a character without collisionEnabled keeps blocking region triggers', () => {
  const { result, entered } = stepThroughRegion(obstacle());
  assert.equal(result, 'none');
  assert.deepEqual(entered, []);
});

test('an invisible character does not block region triggers even when collision stays enabled', () => {
  const { result, entered } = stepThroughRegion(obstacle({ visible: false, collisionEnabled: () => true }));
  assert.equal(result, 'region');
  assert.deepEqual(entered, ['region-gate']);
});

class Display {
  x: number;
  y: number;
  visible = true;
  active = true;
  alpha = 1;
  list: unknown[] = [];
  anims = { timeScale: 1, accumulator: 0 };
  constructor(x = 0, y = 0) {
    this.x = x;
    this.y = y;
  }
  setDepth() { return this; }
  setOrigin() { return this; }
  setBlendMode() { return this; }
  setScale() { return this; }
  setAlpha(value: number) { this.alpha = value; return this; }
  setVisible(value: boolean) { this.visible = value; return this; }
  addAt(value: Display, index: number) { this.list.splice(index, 0, value); return this; }
  play() { return this; }
  destroy() { this.active = false; }
}

function makeActorDefinition(): ActorDefinition {
  return {
    id: 'npc',
    name: 'npc',
    description: '',
    portrait: null,
    collision: { x: -8, y: -8, width: 16, height: 16 },
    clips: {
      'idle-south': {
        frameWidth: 16,
        frameHeight: 16,
        frames: 1,
        originX: 0.5,
        originY: 1,
        frameRate: 6,
        mirrorX: false,
        layers: [{ key: 'npc-south', file: '', blend: 'normal' }],
      },
    },
  };
}

test('WorldScene.createActor wires collisionEnabled to the movement actor state', () => {
  const actor = makeActorDefinition();
  const animations = new Set<string>();
  let enabled = true;
  let registered: unknown;
  const scene = buildTestWorldScene(WorldScene, {
    app: {
      session: {
        storyWorld: {
          actorAppearance: (id: string) => id,
          entity: () => undefined,
        },
      },
      world: { actors: { npc: actor } },
    },
    characters: [],
    movement: {
      register(character: unknown) { registered = character; },
      actor() { return { enabled: () => enabled }; },
    },
    sceneOverrides: {
      add: {
        container: (x?: number, y?: number) => new Display(x, y),
        sprite: () => new Display(),
      },
      anims: {
        exists: (key: string) => animations.has(key),
        create: ({ key }: { key: string }) => animations.add(key),
        generateFrameNumbers: () => [],
      },
    },
  });
  const entity: EntityPlacement = { id: 'npc-1', actor: 'npc', x: 40, y: 60 };
  const character = scene.createActor(entity);
  const collisionEnabled = (character as { collisionEnabled?: () => boolean }).collisionEnabled;
  assert.equal(registered, character);
  assert.equal(collisionEnabled?.(), true);
  enabled = false;
  assert.equal(collisionEnabled?.(), false);
});