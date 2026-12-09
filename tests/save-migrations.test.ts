import assert from 'node:assert/strict';
import test from 'node:test';
import { FIRST_SAVE_FORMAT, SAVE_FORMAT } from '../src/domain/save-format.ts';
import {
  defineSaveMigrations,
  hasSaveMigrationChain,
  migrateSaveRecord,
  saveFormatStatus,
} from '../src/domain/save-migrations.ts';
import type { SceneSnapshot } from '../src/domain/scene-snapshot.ts';
import { findSceneActor } from '../src/domain/story-scene.ts';
import { StoryWorldState, type StoryWorldSnapshot } from '../src/domain/story-world.ts';

interface SampleEntity {
  id: string;
  actor?: string;
  characterId?: string;
  map?: string;
  x?: number;
  y?: number;
  authority?: string;
  removed?: boolean;
}

interface SampleActor {
  id: string;
  ref?: Record<string, unknown>;
  placement?: Record<string, unknown>;
  actor?: string;
  characterId?: string;
  x?: number;
  y?: number;
  facing?: string;
  visible?: boolean;
  removed?: boolean;
}

interface SampleStage {
  scene?: { map: string; actors: SampleActor[]; visit?: { generatedEntities: SampleEntity[] } };
  scenes?: { map: string; actors: SampleActor[] }[];
  cast?: { id: string; actor: string; characterId?: string; worldEntityId?: string; x?: number; y?: number; facing?: string; visible?: boolean }[];
  bindings?: [string, string][];
}

interface SampleRecord {
  format: number;
  summary: Record<string, unknown> & { name?: string };
  session: {
    storyWorld: {
      entities: SampleEntity[];
      exits: [string, boolean][];
      flags: string[];
      choices: [string, string][];
      encounters: unknown[];
      mapVisit: number;
    };
    runtime: {
      runs: { id: string; stage: SampleStage }[];
      pendingOccurrences?: { occurrence: { id: string; entity?: string }; nextEventIndex: number }[];
    };
  };
  world: {
    location: Record<string, unknown>;
    generatedEntities: SampleEntity[];
    scene: { map: string; actors: SampleActor[]; visit?: { generatedEntities: SampleEntity[] } };
    triggerContacts?: { regions: string[]; characters: string[]; nearEvents: string[] };
  };
}

const MAP = 'werewolf-lair-43f5b4c5';
const OLD = 'quest-npc-located-npc-197';
const NEW = 'story-npc-197';

function v1Record(): SampleRecord {
  const entity = (id: string): SampleEntity => ({
    id, actor: 'amarok-walter-197', characterId: 'npc-197', map: MAP, x: 120, y: 184, authority: 'registered',
  });
  const actor = (id: string, entityId: string): SampleActor => ({
    id,
    ref: { source: 'world', map: MAP, entityId },
    actor: 'amarok-walter-197',
    characterId: 'npc-197',
    x: 120,
    y: 184,
    facing: 'south',
    visible: true,
  });
  return {
    format: 1,
    summary: { classId: 'dark-knight', className: '黑暗骑士', portrait: 'p.png', level: 1, mapId: MAP, mapName: '狼人巢穴', name: '保留槽名' },
    session: {
      storyWorld: {
        entities: [entity(OLD), entity(NEW), { id: 'unrelated-entity', actor: 'unrelated-actor' }],
        exits: [],
        flags: [OLD],
        choices: [['choice', OLD]],
        encounters: [],
        mapVisit: 1,
      },
      runtime: {
        pendingOccurrences: [{ occurrence: { id: 'near:1', entity: OLD }, nextEventIndex: 0 }],
        runs: [{
          id: 'run-1',
          stage: {
            scene: {
              map: MAP,
              actors: [actor(`entity:${OLD}`, OLD), actor(`entity:${NEW}`, NEW)],
              visit: { generatedEntities: [entity(OLD)] },
            },
            scenes: [{ map: MAP, actors: [actor(`entity:${OLD}`, OLD)] }],
            cast: [{ id: 'amarok-walter-197', actor: 'amarok-walter-197', characterId: 'npc-197', worldEntityId: OLD, x: 120, y: 184, facing: 'south', visible: true }],
            bindings: [['amarok-walter-197', `entity:${OLD}`]],
          },
        }],
      },
    },
    world: {
      location: { map: MAP, x: 120, y: 184, facing: 'south' },
      generatedEntities: [entity(OLD)],
      scene: {
        map: MAP,
        actors: [actor(`entity:${OLD}`, OLD)],
        visit: { generatedEntities: [entity(OLD)] },
      },
      triggerContacts: {
        regions: ['event-region'],
        characters: [OLD],
        nearEvents: ['event-near'],
      },
    },
  };
}

function migrate(sample: SampleRecord) {
  const result = migrateSaveRecord(sample as unknown as Record<string, unknown>);
  if (result.kind !== 'ok') throw new Error(result.reason);
  return result.record as unknown as SampleRecord;
}

test('registry requires contiguous steps and rejects duplicate sources', () => {
  assert.throws(() => defineSaveMigrations([{ from: 1, to: 3, migrate: record => record }]), /步进无效/);
  assert.throws(() => defineSaveMigrations([
    { from: 1, to: 2, migrate: record => record },
    { from: 1, to: 2, migrate: record => record },
  ]), /重复/);
  assert.ok(hasSaveMigrationChain(FIRST_SAVE_FORMAT));
  assert.equal(hasSaveMigrationChain(FIRST_SAVE_FORMAT - 1), false);
});

test('save format status distinguishes current, migratable, obsolete, future and unknown', () => {
  assert.equal(SAVE_FORMAT, 2);
  assert.equal(saveFormatStatus(SAVE_FORMAT), 'ok');
  assert.equal(saveFormatStatus(FIRST_SAVE_FORMAT), 'migratable');
  assert.equal(saveFormatStatus(FIRST_SAVE_FORMAT - 1), 'obsolete');
  assert.equal(saveFormatStatus(SAVE_FORMAT + 1), 'future');
  assert.equal(saveFormatStatus(1.5), 'unknown');
  assert.equal(saveFormatStatus('1'), 'unknown');
});

test('v1 migrates every persisted entity reference and leaves semantic fields alone', () => {
  const sample = v1Record();
  const migrated = migrate(sample);

  assert.equal(migrated.format, SAVE_FORMAT);
  assert.equal(migrated.summary.name, '保留槽名');
  assert.deepEqual(migrated.session.storyWorld.flags, [OLD]);
  assert.deepEqual(migrated.session.storyWorld.choices, [['choice', OLD]]);
  assert.equal(migrated.session.runtime.runs[0]!.id, 'run-1');

  const entities = migrated.session.storyWorld.entities;
  assert.deepEqual(entities.map(entity => entity.id).sort(), [NEW, 'unrelated-entity']);
  const storyEntity = entities.find(entity => entity.id === NEW)!;
  assert.equal(storyEntity.actor, 'amarok-walter-197');
  assert.equal(storyEntity.characterId, 'npc-197');
  assert.equal(storyEntity.authority, 'registered');

  assert.deepEqual(migrated.world.generatedEntities.map(entity => entity.id), [NEW]);
  assert.deepEqual(migrated.world.scene.visit?.generatedEntities.map(entity => entity.id), [NEW]);
  assert.deepEqual(migrated.world.triggerContacts, {
    regions: ['event-region'],
    characters: [NEW],
    nearEvents: ['event-near'],
  });
  const worldActor = migrated.world.scene.actors[0]!;
  assert.equal(worldActor.id, `entity:${NEW}`);
  assert.equal(worldActor.ref?.entityId, NEW);

  const stage = migrated.session.runtime.runs[0]!.stage;
  const sceneActor = stage.scene!.actors[0]!;
  assert.equal(sceneActor.id, `entity:${NEW}`);
  assert.equal(sceneActor.ref?.entityId, NEW);
  assert.equal(sceneActor.placement?.entityId, undefined);
  assert.deepEqual(stage.scene!.visit?.generatedEntities.map(entity => entity.id), [NEW]);
  assert.equal(stage.scenes![0]!.actors[0]!.id, `entity:${NEW}`);
  assert.equal(stage.cast![0]!.worldEntityId, NEW);
  assert.equal(stage.bindings![0]![1], `entity:${NEW}`);
  assert.equal(migrated.session.runtime.pendingOccurrences![0]!.occurrence.entity, NEW);
});

test('migration is idempotent and does not mutate the input record', () => {
  const sample = v1Record();
  const migrated = migrate(sample);
  assert.equal(sample.format, 1);
  assert.equal(sample.session.storyWorld.entities[0]!.id, OLD);
  const again = migrateSaveRecord(migrated as unknown as Record<string, unknown>);
  assert.equal(again.kind, 'ok');
  assert.deepEqual(again.kind === 'ok' ? again.record : undefined, migrated);
});

test('merging preserves a removed entity so a departed NPC cannot come back', () => {
  const sample = v1Record();
  sample.session.storyWorld.entities[0]!.removed = true;
  const migrated = migrate(sample);
  const merged = migrated.session.storyWorld.entities.find(entity => entity.id === NEW)!;
  assert.equal(merged.removed, true);
});

test('migrated world projects only one current entity and findSceneActor can bind it', () => {
  const migrated = migrate(v1Record());
  const state = new StoryWorldState();
  state.restoreState(migrated.session.storyWorld as unknown as StoryWorldSnapshot);
  const base = [{
    id: NEW,
    map: MAP,
    actor: 'amarok-walter-197',
    characterId: 'npc-197',
    authority: 'registered' as const,
    x: 120,
    y: 184,
  }];
  const projected = state.projectEntities(MAP, base);
  assert.deepEqual(projected.map(entity => entity.id), [NEW]);
  assert.equal(projected[0]!.x, 120);
  assert.equal(projected[0]!.authority, 'registered');
  assert.equal(
    findSceneActor(migrated.world.scene as unknown as SceneSnapshot, {
      id: 'amarok-walter-197',
      actor: 'amarok-walter-197',
      characterId: 'npc-197',
      x: 120,
      y: 184,
      facing: 'south',
      visible: true,
    })?.id,
    `entity:${NEW}`,
  );
});

test('a failing migration returns unreadable without touching the input', () => {
  const sample = v1Record();
  const failing = defineSaveMigrations([{
    from: 1,
    to: 2,
    migrate() { throw new Error('boom'); },
  }]);
  const result = migrateSaveRecord(sample as unknown as Record<string, unknown>, failing);
  assert.equal(result.kind, 'unreadable');
  assert.equal(sample.format, 1);
  assert.equal(sample.session.storyWorld.entities[0]!.id, OLD);
});

test('old formats without a complete migration chain stay obsolete', () => {
  const empty = defineSaveMigrations([]);
  assert.equal(saveFormatStatus(1, empty), 'obsolete');
  const sample = v1Record();
  const result = migrateSaveRecord(sample as unknown as Record<string, unknown>, empty);
  assert.equal(result.kind, 'obsolete');
});

test('migration runner advances to the record returned by each step', () => {
  const registry = defineSaveMigrations([{
    from: 1,
    to: 2,
    migrate(record) { return { ...record, payload: 'migrated' }; },
  }]);
  const result = migrateSaveRecord({ format: 1, payload: 'old' }, registry);
  assert.equal(result.kind, 'ok');
  if (result.kind !== 'ok') return;
  assert.equal(result.record.format, 2);
  assert.equal(result.record.payload, 'migrated');
});

test('permanent-removal flags are renamed so a removed NPC cannot be shown or re-placed', () => {
  const state = new StoryWorldState();
  state.apply({ kind: 'place', entity: { id: OLD, map: MAP, actor: 'amarok-walter-197', characterId: 'npc-197', x: 120, y: 184 } });
  state.apply({ kind: 'remove', id: OLD });
  const record = {
    format: 1,
    summary: { classId: 'dark-knight', className: '黑暗骑士', portrait: 'p.png', level: 1, mapId: MAP, mapName: '狼人巢穴' },
    session: { storyWorld: state.captureState() },
    world: { location: { map: MAP, x: 120, y: 184, facing: 'south' }, generatedEntities: [] },
  };
  const result = migrateSaveRecord(record as unknown as Record<string, unknown>);
  assert.equal(result.kind, 'ok');
  if (result.kind !== 'ok') return;
  const migrated = result.record as unknown as { session: { storyWorld: StoryWorldSnapshot } };
  const restored = new StoryWorldState();
  restored.restoreState(migrated.session.storyWorld);
  restored.apply({ kind: 'show', id: NEW });
  assert.equal(
    restored.projectEntities(MAP, []).some(entity => entity.id === NEW),
    false,
    'show must not revive a permanently removed NPC',
  );
  restored.apply({ kind: 'place', entity: { id: NEW, map: MAP, actor: 'amarok-walter-197', characterId: 'npc-197', x: 120, y: 184 } });
  assert.equal(
    restored.projectEntities(MAP, []).some(entity => entity.id === NEW),
    false,
    'place must not revive a permanently removed NPC',
  );
});
