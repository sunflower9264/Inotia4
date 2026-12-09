import assert from 'node:assert/strict';
import test from 'node:test';
import { FIRST_SAVE_FORMAT, SAVE_FORMAT } from '../src/domain/save-format.ts';
import {
  defineSaveMigrations,
  hasSaveMigrationChain,
  migrateSaveRecord,
  saveFormatStatus,
} from '../src/domain/save-migrations.ts';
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
