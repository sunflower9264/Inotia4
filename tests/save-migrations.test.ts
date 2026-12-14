import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyShortcutRow } from '../src/domain/shortcut-bar.ts';
import { FIRST_SAVE_FORMAT, SAVE_FORMAT } from '../src/domain/save-format.ts';
import {
  defineSaveMigrations,
  hasSaveMigrationChain,
  migrateSaveRecord,
  saveFormatStatus,
  saveMigrationV2ToV3,
  saveMigrationV5ToV6,
  saveMigrationV6ToV7,
  saveMigrationV7ToV8,
  saveMigrationV8ToV9,
  saveMigrationV9ToV10,
  saveMigrationV10ToV11,
  saveMigrationV11ToV12,
  saveMigrationV12ToV13,
  saveMigrationV13ToV14,
  saveMigrationV14ToV15,
  saveMigrationV15ToV16,
} from '../src/domain/save-migrations.ts';
import { readSaveRecord } from '../src/domain/save-game.ts';
import type { StoryWorldViewSnapshot } from '../src/application/world-snapshot.ts';
import type { SceneSnapshot } from '../src/domain/scene-snapshot.ts';
import { findSceneActor } from '../src/domain/story-scene.ts';
import { StoryWorldState, type StoryWorldSnapshot } from '../src/domain/story-world.ts';
import { createStoryTestRuntime, loadOfficialQuestContent } from './support/story-test-runtime.ts';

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

interface QuestProgressSample {
  status: string;
  cycle: number;
  completedCycles: number;
  goals: Record<string, number>;
}

interface V2Record {
  format: number;
  session: {
    questBook?: { version: number; quests: [string, unknown][]; runningQuestIds: string[]; factSequences: unknown[] };
    bag?: {
      instances: { id: string; item: string; quantity: number }[];
      pouches: Record<string, (string | undefined)[]>;
      allCells: (string | undefined)[];
      pinnedItems: Record<string, string[]>;
      shortcuts: [string, unknown[]][];
    };
  };
}

function v2Record(
  quests: [string, QuestProgressSample][],
  bag?: V2Record['session']['bag'],
  runningQuestIds: string[] = [],
): V2Record {
  return {
    format: 2,
    session: {
      questBook: { version: 5, quests, runningQuestIds, factSequences: [] },
      ...(bag === undefined ? {} : { bag }),
    },
  };
}

function migrateV2(record: V2Record): V2Record {
  const migrated = saveMigrationV2ToV3.migrate(structuredClone(record) as unknown as Record<string, unknown>);
  migrated.format = 3;
  return migrated as unknown as V2Record;
}

function questState(record: V2Record, id: string): QuestProgressSample | undefined {
  return record.session.questBook?.quests.find(([questId]) => questId === id)?.[1] as QuestProgressSample | undefined;
}

function sampleBag(): NonNullable<V2Record['session']['bag']> {
  return {
    instances: [
      { id: 'roots', item: 'swamp-plant-roots', quantity: 7 },
      { id: 'water', item: 'pure-water', quantity: 1 },
      { id: 'ore', item: 'iron-ore', quantity: 3 },
    ],
    pouches: { weapon: [], armor: [], consumable: [], material: ['roots', 'water', 'ore'], quest: [] },
    allCells: ['roots', 'water', 'ore'],
    pinnedItems: { all: ['roots', 'water'], material: ['roots', 'water', 'ore'] },
    shortcuts: [['player', [{ kind: 'item', id: 'roots' }, null]]],
  };
}

test('registry requires contiguous steps and rejects duplicate sources', () => {
  assert.throws(() => defineSaveMigrations([{ from: 1, to: 3, migrate: record => record }]), /步进无效/);
  assert.throws(() => defineSaveMigrations([
    { from: 1, to: 2, migrate: record => record },
    { from: 1, to: 2, migrate: record => record },
  ]), /重复/);
  assert.ok(hasSaveMigrationChain(FIRST_SAVE_FORMAT));
  assert.ok(hasSaveMigrationChain(2));
  assert.ok(hasSaveMigrationChain(3));
  assert.ok(hasSaveMigrationChain(4));
  assert.ok(hasSaveMigrationChain(5));
  assert.ok(hasSaveMigrationChain(6));
  assert.ok(hasSaveMigrationChain(7));
  assert.ok(hasSaveMigrationChain(8));
  assert.ok(hasSaveMigrationChain(9));
  assert.ok(hasSaveMigrationChain(10));
  assert.ok(hasSaveMigrationChain(11));
  assert.ok(hasSaveMigrationChain(12));
  assert.ok(hasSaveMigrationChain(13));
  assert.ok(hasSaveMigrationChain(14));
  assert.ok(hasSaveMigrationChain(15));
  assert.equal(hasSaveMigrationChain(FIRST_SAVE_FORMAT - 1), false);
});

test('save format status distinguishes current, migratable, obsolete, future and unknown', () => {
  assert.equal(SAVE_FORMAT, 16);
  assert.equal(saveFormatStatus(SAVE_FORMAT), 'ok');
  assert.equal(saveFormatStatus(FIRST_SAVE_FORMAT), 'migratable');
  assert.equal(saveFormatStatus(FIRST_SAVE_FORMAT - 1), 'obsolete');
  assert.equal(saveFormatStatus(SAVE_FORMAT + 1), 'future');
  assert.equal(saveFormatStatus(1.5), 'unknown');
  assert.equal(saveFormatStatus('1'), 'unknown');
});

test('v3 migrates to v4 without changing the save structure', () => {
  const record = {
    format: 3,
    summary: { name: '保留槽名' },
    session: { marker: 1 },
    world: { marker: 2 },
  };
  const result = migrateSaveRecord(record);
  assert.equal(result.kind, 'ok');
  if (result.kind !== 'ok') return;
  assert.equal(result.record.format, SAVE_FORMAT);
  assert.deepEqual(result.record.summary, record.summary);
  assert.deepEqual(result.record.session, record.session);
  assert.deepEqual(result.record.world, record.world);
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

test('v2 migration resets redesigned quest goals and keeps running ids consistent', () => {
  const record = v2Record([
    ['quest-215', { status: 'active', cycle: 1, completedCycles: 0, goals: { objective: 2, 'objective-1': 1, 'objective-2': 3 } }],
    ['quest-102', { status: 'ready', cycle: 1, completedCycles: 0, goals: { objective: 4 } }],
    ['quest-216', { status: 'ready', cycle: 1, completedCycles: 0, goals: { objective: 1 } }],
    ['quest-197', { status: 'completed', cycle: 2, completedCycles: 1, goals: { objective: 1, 'objective-1': 4, 'objective-2': 2 } }],
  ], undefined, ['quest-215', 'quest-102', 'quest-216', 'quest-197']);

  const migrated = migrateV2(record);

  assert.equal(migrated.format, 3);
  assert.deepEqual(questState(migrated, 'quest-215'), {
    status: 'active', cycle: 1, completedCycles: 0, goals: { 'trace-1': 0, 'trace-2': 0, 'trace-3': 0 },
  });
  assert.deepEqual(questState(migrated, 'quest-102'), {
    status: 'ready', cycle: 1, completedCycles: 0, goals: {},
  });
  assert.deepEqual(questState(migrated, 'quest-216'), {
    status: 'active', cycle: 1, completedCycles: 0, goals: { queen: 0 },
  });
  assert.deepEqual(questState(migrated, 'quest-197'), {
    status: 'completed', cycle: 2, completedCycles: 1, goals: { trade: 0 },
  });
  assert.deepEqual(migrated.session.questBook?.runningQuestIds, ['quest-215', 'quest-102', 'quest-216']);

  assert.equal(record.format, 2);
  assert.deepEqual(record.session.questBook?.quests[0]?.[1], {
    status: 'active', cycle: 1, completedCycles: 0, goals: { objective: 2, 'objective-1': 1, 'objective-2': 3 },
  });
});

test('v2 migration turns a running dialogue quest into a ready empty goal set', () => {
  const migrated = migrateV2(v2Record([
    ['quest-102', { status: 'active', cycle: 1, completedCycles: 0, goals: { objective: 3 } }],
  ]));
  assert.deepEqual(questState(migrated, 'quest-102'), {
    status: 'ready', cycle: 1, completedCycles: 0, goals: {},
  });
});

test('v2 migration removes only the manifest obsolete items and their cell references', () => {
  const record = v2Record([], sampleBag());
  const migrated = migrateV2(record);
  const bag = migrated.session.bag!;

  assert.deepEqual(bag.instances.map(instance => instance.item), ['pure-water', 'iron-ore']);
  assert.deepEqual(bag.pouches.material, [undefined, 'water', 'ore']);
  assert.deepEqual(bag.allCells, [undefined, 'water', 'ore']);
  assert.deepEqual(bag.pinnedItems.all, [undefined, 'water']);
  assert.deepEqual(bag.pinnedItems.material, [undefined, 'water', 'ore']);
  assert.equal((bag.shortcuts[0]?.[1][0] as { kind: string; id: string } | null), null);

  assert.deepEqual(record.session.bag?.instances.map(instance => instance.item),
    ['swamp-plant-roots', 'pure-water', 'iron-ore'], '迁移不修改调用方传入的背包');
});

test('v2 migration leaves a bag without obsolete stacks untouched', () => {
  const bag = sampleBag();
  bag.instances = [{ id: 'water', item: 'pure-water', quantity: 1 }];
  bag.pouches.material = ['water'];
  bag.allCells = ['water'];
  bag.pinnedItems = { all: ['water'], material: ['water'] };
  bag.shortcuts = [];
  const migrated = migrateV2(v2Record([], bag));
  assert.deepEqual(migrated.session.bag?.instances.map(instance => instance.item), ['pure-water']);
});

test('v2 migration is idempotent and accepts already-new goal keys', () => {
  const record = v2Record([
    ['quest-215', { status: 'active', cycle: 1, completedCycles: 0, goals: { 'trace-1': 0, 'trace-2': 0, 'trace-3': 0 } }],
  ], sampleBag());
  const first = migrateV2(record);
  const again = saveMigrationV2ToV3.migrate(first as unknown as Record<string, unknown>) as unknown as V2Record;
  assert.deepEqual(again, first);
  assert.deepEqual(migrateV2(record), first);
});

test('v2 migration tolerates missing quest books, missing quests and non-object states', () => {
  assert.equal(migrateV2({ format: 2, session: {} }).format, 3);
  assert.equal(migrateV2({ format: 2, session: {
    questBook: { version: 5, quests: [], runningQuestIds: [], factSequences: [] },
  } }).format, 3);

  const malformed = v2Record([]);
  const quests: [string, unknown][] = [['quest-215', null], ['quest-216', 'broken'], ['quest-197', undefined]];
  malformed.session.questBook!.quests = quests;
  const migrated = migrateV2(malformed);
  assert.deepEqual(migrated.session.questBook?.quests, quests);
});

test('a failing migration returns unreadable without touching the input', () => {
  const sample = v1Record();
  const failing = defineSaveMigrations([{
    from: 1,
    to: 2,
    migrate() { throw new Error('boom'); },
  }, {
    from: 2,
    to: 3,
    migrate(record) { return record; },
  }, {
    from: 3,
    to: 4,
    migrate(record) { return record; },
  }, {
    from: 4,
    to: 5,
    migrate(record) { return record; },
  }, {
    from: 5,
    to: 6,
    migrate(record) { return record; },
  }, {
    from: 6,
    to: 7,
    migrate(record) { return record; },
  }, {
    from: 7,
    to: 8,
    migrate(record) { return record; },
  }, {
    from: 8,
    to: 9,
    migrate(record) { return record; },
  }, {
    from: 9,
    to: 10,
    migrate(record) { return record; },
  }, {
    from: 10,
    to: 11,
    migrate(record) { return record; },
  }, {
    from: 11,
    to: 12,
    migrate(record) { return record; },
  }, {
    from: 12,
    to: 13,
    migrate(record) { return record; },
  }, {
    from: 13,
    to: 14,
    migrate(record) { return record; },
  }, {
    from: 14,
    to: 15,
    migrate(record) { return record; },
  }, {
    from: 15,
    to: 16,
    migrate(record) { return record; },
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
  }, {
    from: 2,
    to: 3,
    migrate(record) { return { ...record, payload: `${String(record.payload)}-again` }; },
  }, {
    from: 3,
    to: 4,
    migrate(record) { return record; },
  }, {
    from: 4,
    to: 5,
    migrate(record) { return record; },
  }, {
    from: 5,
    to: 6,
    migrate(record) { return record; },
  }, {
    from: 6,
    to: 7,
    migrate(record) { return record; },
  }, {
    from: 7,
    to: 8,
    migrate(record) { return record; },
  }, {
    from: 8,
    to: 9,
    migrate(record) { return record; },
  }, {
    from: 9,
    to: 10,
    migrate(record) { return record; },
  }, {
    from: 10,
    to: 11,
    migrate(record) { return record; },
  }, {
    from: 11,
    to: 12,
    migrate(record) { return record; },
  }, {
    from: 12,
    to: 13,
    migrate(record) { return record; },
  }, {
    from: 13,
    to: 14,
    migrate(record) { return record; },
  }, {
    from: 14,
    to: 15,
    migrate(record) { return record; },
  }, {
    from: 15,
    to: 16,
    migrate(record) { return record; },
  }]);
  const result = migrateSaveRecord({ format: 1, payload: 'old' }, registry);
  assert.equal(result.kind, 'ok');
  if (result.kind !== 'ok') return;
  assert.equal(result.record.format, SAVE_FORMAT);
  assert.equal(result.record.payload, 'migrated-again');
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

test('v4 migrates to v5, strips retired border-gateway placements across every section, keeps guards/tout, and is idempotent', () => {
  const gateway = 'border-gateway-67e044a2';
  const retiredIds = ['story-character-npc-58', 'story-character-npc-2', 'story-object-125-22'];
  const keptIds = ['story-npc-240', 'story-npc-223', 'story-npc-224'];
  const mkEntity = (id: string) => ({ id, map: gateway, actor: 'actor-' + id, x: 136, y: 120, authority: 'registered' });
  const mkActor = (id: string) => ({
    id: `entity:${id}`,
    ref: { source: 'world', map: gateway, entityId: id },
    actor: 'actor-' + id,
    x: 136,
    y: 120,
    facing: 'south',
    visible: true,
  });
  const record = {
    format: 4,
    summary: { name: '国境关口存档' },
    session: {
      storyWorld: {
        entities: [...retiredIds, ...keptIds].map(mkEntity),
        exits: [],
        flags: [
          JSON.stringify(['removed-entity', 'story-character-npc-58']),
          JSON.stringify(['removed-placement', gateway, 'story-character-npc-2', 'merchandise-dealer-b09d9585', 'npc-2', 296, 152]),
          JSON.stringify(['removed-entity', 'story-npc-240']),
          'event-125',
        ],
        choices: [],
        encounters: [],
        mapVisit: 1,
      },
      runtime: {
        pendingOccurrences: [
          { occurrence: { id: 'near:retired', entity: 'story-character-npc-58' }, nextEventIndex: 0 },
          { occurrence: { id: 'near:kept', entity: 'story-npc-240' }, nextEventIndex: 0 },
        ],
        runs: [{
          id: 'run-1',
          stage: {
            scene: {
              map: gateway,
              actors: [
                ...retiredIds.map(mkActor),
                ...keptIds.map(mkActor),
                { id: 'member:companion-1', ref: { source: 'party', memberId: 'companion-1' }, placement: { map: gateway, entityId: 'story-character-npc-58' } },
              ],
              visit: { generatedEntities: [...retiredIds, ...keptIds].map(mkEntity) },
            },
            scenes: [{ map: gateway, actors: [...retiredIds, ...keptIds].map(mkActor) }],
            cast: [
              { id: 'eara', actor: 'story-eara-e221699c', worldEntityId: 'story-character-npc-58' },
              { id: 'tout', actor: 'story-tout-be9354dd', worldEntityId: 'story-npc-240' },
            ],
            bindings: [
              ['eara', 'entity:story-character-npc-58'],
              ['tout', 'entity:story-npc-240'],
            ],
          },
        }],
      },
    },
    world: {
      location: { map: gateway, x: 280, y: 216, facing: 'west' },
      generatedEntities: [...retiredIds, ...keptIds].map(mkEntity),
      scene: {
        map: gateway,
        actors: [...retiredIds, ...keptIds].map(mkActor),
        visit: { generatedEntities: [...retiredIds, ...keptIds].map(mkEntity) },
      },
      triggerContacts: {
        regions: ['event-422'],
        characters: [...retiredIds, ...keptIds],
        nearEvents: ['event-128'],
      },
    },
  };

  const snapshotBefore = JSON.stringify(record);
  const result = migrateSaveRecord(record as unknown as Record<string, unknown>);
  assert.equal(result.kind, 'ok');
  if (result.kind !== 'ok') return;
  const migrated = result.record as typeof record;

  assert.equal(JSON.stringify(record), snapshotBefore, 'v4→v5 迁移不能修改原输入对象');
  assert.equal(migrated.format, SAVE_FORMAT);
  assert.deepEqual(migrated.session.storyWorld.entities.map(e => e.id), keptIds);
  assert.deepEqual(migrated.session.storyWorld.flags, [
    JSON.stringify(['removed-entity', 'story-npc-240']),
    'event-125',
  ]);
  assert.deepEqual(migrated.world.generatedEntities.map(e => e.id), keptIds);
  assert.deepEqual(migrated.world.scene.visit.generatedEntities.map(e => e.id), keptIds);
  assert.deepEqual(migrated.world.scene.actors.map(a => a.id), keptIds.map(id => `entity:${id}`));
  assert.deepEqual(migrated.world.triggerContacts.characters, keptIds);

  const stage = migrated.session.runtime.runs[0]!.stage;
  assert.deepEqual(stage.scene.actors.map(a => a.id), keptIds.map(id => `entity:${id}`));
  assert.deepEqual(stage.scene.visit.generatedEntities.map(e => e.id), keptIds);
  assert.deepEqual(stage.scenes[0]!.actors.map(a => a.id), keptIds.map(id => `entity:${id}`));
  assert.equal(stage.cast[0]!.worldEntityId, undefined);
  assert.equal(stage.cast[1]!.worldEntityId, 'story-npc-240');
  assert.deepEqual(stage.bindings, [['tout', 'entity:story-npc-240']]);
  assert.deepEqual(migrated.session.runtime.pendingOccurrences.map(p => p.occurrence.entity), ['story-npc-240']);

  const second = migrateSaveRecord(migrated as unknown as Record<string, unknown>);
  assert.equal(second.kind, 'ok');
  assert.deepEqual(second.kind === 'ok' ? second.record : undefined, migrated);
});

test('v5 migrates to v6, unconsumes q76-trace-2 chest record, swaps it to treasure-box-5ea1dd1f, restores visibility/alpha, and is idempotent', () => {
  const cave = 'delos-cave-9172c82a';
  const oldActor = 'treasure-box-a0caef88';
  const storyActor = 'treasure-box-5ea1dd1f';
  const mkEntity = (id: string, actor: string) => ({
    id, map: cave, actor, x: 264, y: 88, authority: 'story',
  });
  const mkActor = (id: string, actor: string, extra: Record<string, unknown> = {}) => ({
    id: `entity:${id}`,
    ref: { source: 'world', map: cave, entityId: id },
    actor,
    characterId: id === 'q76-trace-2' ? 'npc-76-trace-2' : 'npc-other',
    authority: 'story',
    x: 264,
    y: 88,
    facing: 'south',
    visible: id === 'q76-trace-2' ? false : true,
    alpha: id === 'q76-trace-2' ? 0 : 1,
    ...extra,
  });

  const record = {
    format: 5,
    summary: { name: '德罗斯洞穴' },
    session: {
      chests: {
        map: cave,
        visit: 2,
        opened: [`${cave}:q76-trace-2`, `${cave}:treasure-box-a0caef88-000`],
        consumed: [`${cave}:q76-trace-2`, 'silent-cave-entrance:story-object-5-113'],
        enemies: [{ id: `chest:2:${cave}:q76-trace-2:0`, enemyId: 'mimic', x: 264, y: 88, respawn: false }],
      },
      questBook: {
        version: 3,
        quests: [['quest-76', { status: 'active', cycle: 1, completedCycles: 0, goals: { 'trace-1': 1, 'trace-2': 0, 'trace-3': 1 } }]],
        runningQuestIds: ['quest-76'],
        factSequences: [],
      },
      storyWorld: {
        entities: [mkEntity('q76-trace-2', oldActor), mkEntity('q76-trace-1', 'old-box-1d5f38b4')],
        exits: [],
        flags: ['event-q76-trace-1', 'event-q76-trace-3'],
        choices: [],
        encounters: [],
        mapVisit: 2,
      },
      runtime: {
        runs: [{
          id: 'run-1',
          stage: {
            scene: {
              map: cave,
              actors: [mkActor('q76-trace-2', oldActor, { appearance: { id: oldActor, chest: 'ordinary' } })],
              visit: { generatedEntities: [mkEntity('q76-trace-2', oldActor)] },
            },
            scenes: [{
              map: cave,
              actors: [mkActor('q76-trace-2', oldActor)],
            }],
          },
        }],
      },
    },
    world: {
      location: { map: cave, x: 308, y: 300, facing: 'south' },
      generatedEntities: [
        mkEntity('q76-trace-2', oldActor),
        mkEntity('treasure-box-a0caef88-000', oldActor),
      ],
      scene: {
        map: cave,
        actors: [
          mkActor('q76-trace-2', oldActor, { appearance: { id: oldActor, chest: 'ordinary' } }),
          mkActor('treasure-box-a0caef88-000', oldActor, { visible: false, alpha: 0 }),
        ],
        visit: { generatedEntities: [mkEntity('q76-trace-2', oldActor), mkEntity('treasure-box-a0caef88-000', oldActor)] },
      },
    },
  };

  const beforeJson = JSON.stringify(record);
  const migrated = saveMigrationV5ToV6.migrate(structuredClone(record) as unknown as Record<string, unknown>) as typeof record;
  migrated.format = 6;

  assert.equal(JSON.stringify(record), beforeJson, 'v5→v6 迁移不能修改原输入对象');
  assert.equal(migrated.format, 6);
  assert.deepEqual(migrated.session.chests.consumed, ['silent-cave-entrance:story-object-5-113'], '只撤销 q76-trace-2 一次性消耗');
  assert.deepEqual(migrated.session.chests.opened, [`${cave}:treasure-box-a0caef88-000`], '静态宝箱开启记录不受影响');
  assert.deepEqual(migrated.session.questBook.quests, record.session.questBook.quests, '任务进度保持原状');

  assert.equal(migrated.session.storyWorld.entities[0]!.actor, storyActor);
  assert.equal(migrated.session.storyWorld.entities[1]!.actor, 'old-box-1d5f38b4');
  assert.equal(migrated.world.generatedEntities[0]!.actor, storyActor);
  assert.equal(migrated.world.generatedEntities[1]!.actor, oldActor, '同图静态宝箱外观不变');
  assert.equal(migrated.world.scene.visit.generatedEntities[0]!.actor, storyActor);
  assert.equal(migrated.world.scene.visit.generatedEntities[1]!.actor, oldActor);

  const trace2Actor = migrated.world.scene.actors[0]!;
  assert.equal(trace2Actor.actor, storyActor);
  assert.equal(trace2Actor.visible, true);
  assert.equal(trace2Actor.alpha, 1);
  assert.equal('appearance' in trace2Actor, false, '清理残留旧宝箱外观对象');

  const staticChestActor = migrated.world.scene.actors[1]!;
  assert.equal(staticChestActor.actor, oldActor);
  assert.equal(staticChestActor.visible, false);
  assert.equal(staticChestActor.alpha, 0);

  const stage = migrated.session.runtime.runs[0]!.stage;
  assert.equal(stage.scene.actors[0]!.actor, storyActor);
  assert.equal(stage.scene.actors[0]!.visible, true);
  assert.equal(stage.scene.actors[0]!.alpha, 1);
  assert.equal(stage.scene.visit.generatedEntities[0]!.actor, storyActor);
  assert.equal(stage.scenes[0]!.actors[0]!.actor, storyActor);

  const second = saveMigrationV5ToV6.migrate(structuredClone(migrated) as unknown as Record<string, unknown>) as typeof record;
  assert.deepEqual(second, migrated);

  // Tolerates minimal records with missing optional sections
  const minimal = migrateSaveRecord({ format: 5, session: {}, world: {} });
  assert.equal(minimal.kind, 'ok');
  if (minimal.kind === 'ok') assert.equal(minimal.record.format, SAVE_FORMAT);
});

test('v6 migrates to v7 without changing quest progress', () => {
  const record = {
    format: 6,
    summary: { name: '保留槽名' },
    session: {
      questBook: {
        version: 5,
        quests: [
          ['quest-130', { status: 'active', cycle: 0, completedCycles: 0, goals: { objective: 3 } }],
        ],
        runningQuestIds: ['quest-130'],
        factSequences: [],
      },
    },
    world: { marker: 2 },
  };
  const beforeJson = JSON.stringify(record);
  const step = saveMigrationV6ToV7.migrate(structuredClone(record) as unknown as Record<string, unknown>) as typeof record;
  assert.deepEqual(step.session, record.session, 'quest-130 的抓取计数按击杀计数沿用');
  const result = migrateSaveRecord(record as unknown as Record<string, unknown>);
  assert.equal(result.kind, 'ok');
  if (result.kind !== 'ok') return;
  assert.equal(JSON.stringify(record), beforeJson, 'v6→v7 迁移不能修改原输入对象');
  assert.equal(result.record.format, SAVE_FORMAT);
  const expectedSession = structuredClone(record.session);
  const expectedState = expectedSession.questBook.quests[0]![1];
  if (typeof expectedState !== 'string') expectedState.goals.objective = 0;
  assert.deepEqual(result.record.session, expectedSession, '全链后 v16 将 quest-130 换敌目标旧进度归零');
  assert.deepEqual(result.record.world, record.world);

  const second = migrateSaveRecord(result.record);
  assert.equal(second.kind, 'ok');
  assert.deepEqual(second.kind === 'ok' ? second.record : undefined, result.record);
});

interface V7Record {
  format: number;
  summary?: Record<string, unknown>;
  session: {
    questBook: {
      version: number;
      quests: [string, QuestProgressSample][];
      runningQuestIds: string[];
      factSequences: unknown[];
    };
    receipts: { quest: string; cycle: number; reward: { experience: number; money: number; items: unknown[] } }[];
    trackedQuest?: string;
    storyWorld: {
      entities: unknown[];
      exits: unknown[];
      flags: string[];
      choices: unknown[];
      encounters: { id: string; definitionId?: string; map: string; status: string; spawns: unknown[] }[];
      mapVisit: number;
    };
    runtime: {
      completedEvents: string[];
      runs: { id: string; script?: string; cursor?: { script: string; node: string }; status?: string }[];
    };
  };
  world?: Record<string, unknown>;
}

function progressOf(status: string, goals: Record<string, number> = {}): QuestProgressSample {
  return {
    status,
    cycle: status === 'completed' ? 1 : 0,
    completedCycles: status === 'completed' ? 1 : 0,
    goals,
  };
}

function v7Record(
  quests: [string, QuestProgressSample][],
  options: {
    runningQuestIds?: string[];
    receipts?: V7Record['session']['receipts'];
    trackedQuest?: string;
    flags?: string[];
    completedEvents?: string[];
    encounters?: V7Record['session']['storyWorld']['encounters'];
    runs?: V7Record['session']['runtime']['runs'];
  } = {},
): V7Record {
  return {
    format: 7,
    summary: { name: 'v7 存档' },
    session: {
      questBook: {
        version: 5,
        quests,
        runningQuestIds: options.runningQuestIds ?? quests
          .filter(([, p]) => p.status === 'active' || p.status === 'ready')
          .map(([id]) => id),
        factSequences: [],
      },
      receipts: options.receipts ?? [],
      ...(options.trackedQuest !== undefined ? { trackedQuest: options.trackedQuest } : {}),
      storyWorld: {
        entities: [],
        exits: [],
        flags: options.flags ?? [],
        choices: [],
        encounters: options.encounters ?? [],
        mapVisit: 1,
      },
      runtime: {
        completedEvents: options.completedEvents ?? [],
        runs: options.runs ?? [],
      },
    },
    world: { location: { map: 'shadow-camp', x: 64, y: 64, facing: 'south' } },
  };
}

function migrateV7(record: V7Record): V7Record {
  const result = migrateSaveRecord(record as unknown as Record<string, unknown>);
  if (result.kind !== 'ok') throw new Error(result.reason);
  return result.record as unknown as V7Record;
}

test('v7→v8 迁移序章中段进度（quest-381 / quest-21 / quest-22），清理退役任务槽、收据、追踪与脚本运行', () => {
  const midReady = v7Record(
    [
      ['grafton-mission', progressOf('active', { earl: 0 })],
      ['quest-381', progressOf('ready')],
      ['quest-21', progressOf('ready')],
      ['quest-22', progressOf('completed')],
    ],
    {
      runningQuestIds: ['grafton-mission', 'quest-381', 'quest-21'],
      receipts: [
        { quest: 'quest-22', cycle: 0, reward: { experience: 0, money: 0, items: [] } },
        { quest: 'grafton-mission', cycle: 0, reward: { experience: 100, money: 50, items: [] } },
      ],
      trackedQuest: 'quest-381',
      runs: [
        { id: 'story:1', script: 'complete:quest-90', cursor: { script: 'complete:quest-90', node: 'done' }, status: 'running' },
        { id: 'story:2', script: 'event-1', cursor: { script: 'event-1', node: 'done' }, status: 'completed' },
      ],
    },
  );
  const beforeJson = JSON.stringify(midReady);
  const migrated = migrateV7(midReady);

  assert.equal(JSON.stringify(midReady), beforeJson, 'v7→v8 迁移不得修改输入记录');
  assert.equal(migrated.format, SAVE_FORMAT);
  assert.deepEqual(migrated.session.questBook.quests.map(([id]) => id), ['grafton-mission']);
  assert.deepEqual(migrated.session.questBook.runningQuestIds, ['grafton-mission']);
  assert.deepEqual(migrated.session.receipts.map(r => r.quest), ['grafton-mission']);
  assert.equal('trackedQuest' in migrated.session, false, '退役任务作为追踪槽时必须清空');
  assert.deepEqual(migrated.session.runtime.runs.map(r => r.id), ['story:2'], '退役 complete:quest-90 脚本运行应被清理');
  assert.ok(migrated.session.runtime.completedEvents.includes('event-2'), 'quest-381 ready 应迁出激活事件 event-2');
  assert.ok(migrated.session.runtime.completedEvents.includes('event-5'), 'quest-22 completed 应迁出胜利事件 event-5');
  assert.deepEqual(migrated.session.storyWorld.encounters, [
    { id: 'event-13-battle', definitionId: 'event-13-battle', map: 'shadow-forest-east', status: 'won', spawns: [] },
  ], 'quest-21 ready 应迁出已获胜遭遇 event-13-battle');

  const completedQ21 = migrateV7(v7Record([
    ['grafton-mission', progressOf('active')],
    ['quest-21', progressOf('completed')],
  ], { trackedQuest: 'grafton-mission' }));
  assert.equal(completedQ21.session.trackedQuest, 'grafton-mission', '正式任务作为追踪槽时应原样保留');
  assert.ok(completedQ21.session.runtime.completedEvents.includes('event-14'), 'quest-21 completed 应迁出胜利事件 event-14');
  assert.deepEqual(completedQ21.session.storyWorld.encounters, [], 'quest-21 已完成时无需补写 won 遭遇');
});

test('v7→v8 迁移盗贼团地下室四开关（quest-150）：2/4、ready、completed 精确映射旗标与事件', () => {
  const partial = migrateV7(v7Record([
    ['quest-150', progressOf('active', { objective: 1, 'objective-1': 0, 'objective-2': 1, 'objective-3': 0 })],
  ]));
  assert.deepEqual(partial.session.storyWorld.flags.sort(), ['story:bandit-switch-1', 'story:bandit-switch-3']);
  assert.deepEqual(
    partial.session.runtime.completedEvents.sort(),
    ['event-123', 'event-bandit-switch-1', 'event-bandit-switch-3'],
  );

  const ready = migrateV7(v7Record([
    ['quest-150', progressOf('ready', { objective: 1, 'objective-1': 1, 'objective-2': 1, 'objective-3': 1 })],
  ]));
  assert.deepEqual(ready.session.storyWorld.flags.sort(), [
    'story:bandit-switch-1',
    'story:bandit-switch-2',
    'story:bandit-switch-3',
    'story:bandit-switch-4',
  ]);
  assert.deepEqual(ready.session.runtime.completedEvents.sort(), [
    'event-123',
    'event-bandit-switch-1',
    'event-bandit-switch-2',
    'event-bandit-switch-3',
    'event-bandit-switch-4',
  ]);
  assert.equal(ready.session.runtime.completedEvents.includes('event-124'), false, 'ready 尚未开门，不得补 event-124');

  const done = migrateV7(v7Record([
    ['quest-150', progressOf('completed', { objective: 1, 'objective-1': 1, 'objective-2': 1, 'objective-3': 1 })],
  ]));
  assert.deepEqual(done.session.storyWorld.flags.sort(), [
    'story:bandit-switch-1',
    'story:bandit-switch-2',
    'story:bandit-switch-3',
    'story:bandit-switch-4',
  ]);
  assert.ok(done.session.runtime.completedEvents.includes('event-124'), 'completed 应标记开门事件 event-124');
  for (let i = 1; i <= 4; i++) {
    assert.ok(done.session.runtime.completedEvents.includes(`event-bandit-switch-${i}`));
  }
});

test('v7→v8 迁移谜题进度（quest-367..370 与 quest-484..487）：2/4 已解时只置位对应两枚旗标', () => {
  const migrated = migrateV7(v7Record([
    ['quest-367', progressOf('completed')],
    ['quest-368', progressOf('active')],
    ['quest-369', progressOf('completed')],
    ['quest-370', progressOf('active')],
    ['quest-484', progressOf('active')],
    ['quest-485', progressOf('completed')],
    ['quest-486', progressOf('active')],
    ['quest-487', progressOf('completed')],
  ]));
  assert.deepEqual(migrated.session.storyWorld.flags.sort(), [
    'story:state:house-riddle-2',
    'story:state:house-riddle-4',
    'story:state:mayor-riddle-1',
    'story:state:mayor-riddle-3',
  ]);
  assert.deepEqual(migrated.session.runtime.completedEvents.sort(), ['event-380', 'event-591']);
  assert.deepEqual(migrated.session.questBook.quests, []);
});

test('v7→v8 迁移确认门（quest-164 / quest-167）：ready 置位旗标、completed 不留旗标', () => {
  const ready = migrateV7(v7Record([
    ['quest-164', progressOf('ready')],
    ['quest-167', progressOf('ready')],
  ]));
  assert.deepEqual(ready.session.storyWorld.flags.sort(), ['story:gate:q164', 'story:gate:q167']);

  const completed = migrateV7(v7Record([
    ['quest-164', progressOf('completed')],
    ['quest-167', progressOf('completed')],
  ]));
  assert.deepEqual(completed.session.storyWorld.flags, []);
});

test('v7→v8 迁移记忆第 1 层（quest-399 / 402 / 403 / 386..388）：active 与 completed 极性与可重复首领规则准确', () => {
  const activeRun = migrateV7(v7Record([
    ['quest-399', progressOf('active')],
    ['quest-402', progressOf('active')],
    ['quest-403', progressOf('active')],
    ['quest-386', progressOf('active')],
    ['quest-387', progressOf('ready')],
    ['quest-388', progressOf('completed')],
  ]));
  assert.deepEqual(activeRun.session.storyWorld.flags.sort(), [
    'story:mem1:active',
    'story:mem1:boss-3:done',
    'story:mem1:idle',
  ]);
  assert.deepEqual(activeRun.session.storyWorld.encounters, [
    { id: 'event-460-battle', definitionId: 'event-460-battle', map: 'dark-woods-3-2bda69eb', status: 'won', spawns: [] },
  ]);
  assert.equal(
    activeRun.session.runtime.completedEvents.includes('event-464'),
    false,
    '可重复记忆首领胜利事件 event-464 不应被永久写入 completedEvents',
  );

  const completedRun = migrateV7(v7Record([
    ['quest-399', progressOf('completed')],
    ['quest-402', progressOf('completed')],
    ['quest-403', progressOf('completed')],
    ['quest-386', progressOf('completed')],
    ['quest-387', progressOf('completed')],
    ['quest-388', progressOf('completed')],
  ]));
  assert.deepEqual(completedRun.session.storyWorld.flags.sort(), [
    'story:mem1:boss-1:done',
    'story:mem1:boss-2:done',
    'story:mem1:boss-3:done',
    'story:mem1:report-1',
  ]);
  assert.deepEqual(completedRun.session.runtime.completedEvents, []);
});

test('v7→v8 迁移第一章路障（quest-180）：active 不置位，completed 置位 story:state:ch1-barricade-cleared', () => {
  const active = migrateV7(v7Record([['quest-180', progressOf('active')]]));
  assert.deepEqual(active.session.storyWorld.flags, []);

  const completed = migrateV7(v7Record([['quest-180', progressOf('completed')]]));
  assert.deepEqual(completed.session.storyWorld.flags, ['story:state:ch1-barricade-cleared']);
});

test('v7→v8 实机存档往返：伪造含退役任务的 v7 存档经 readSaveRecord 升级后可零错误拉起正式运行时', () => {
  const content = loadOfficialQuestContent();
  const h = createStoryTestRuntime(content);
  let restored: ReturnType<typeof createStoryTestRuntime> | undefined;
  try {
    assert.equal(h.session.accept('grafton-mission'), true);
    const v8 = h.saveGame();
    assert.equal(v8.format, SAVE_FORMAT);

    // 伪造一份 v7 旧档，注入多类退役日志外任务、收据、追踪槽与退役脚本运行
    const forged = structuredClone(v8) as unknown as Record<string, unknown> & {
      format: number;
      session: {
        questBook: { quests: [string, QuestProgressSample][]; runningQuestIds: string[] };
        receipts: { quest: string; cycle: number; reward: { experience: number; money: number; items: unknown[] } }[];
        trackedQuest?: string;
        runtime: { runs: unknown[] };
      };
    };
    forged.format = 7;
    forged.session.questBook.quests.push(
      ['quest-381', progressOf('ready')],
      ['quest-21', progressOf('ready')],
      ['quest-150', progressOf('active', { objective: 1, 'objective-1': 1, 'objective-2': 0, 'objective-3': 0 })],
      ['quest-164', progressOf('ready')],
      ['quest-180', progressOf('completed')],
      ['quest-399', progressOf('completed')],
      ['quest-403', progressOf('active')],
    );
    forged.session.questBook.runningQuestIds.push('quest-381', 'quest-21', 'quest-150', 'quest-164', 'quest-403');
    forged.session.receipts.push({
      quest: 'quest-180',
      cycle: 0,
      reward: { experience: 0, money: 0, items: [] },
    });
    forged.session.trackedQuest = 'quest-381';
    forged.session.runtime.runs.push({
      id: 'story:999',
      script: 'complete:quest-198',
      occurrence: 'legacy:1',
      cursor: { script: 'complete:quest-198', node: 'done' },
      status: 'running',
    });

    const reading = readSaveRecord<StoryWorldViewSnapshot>(forged);
    assert.equal(reading.kind, 'ok', reading.kind === 'ok' ? '' : reading.reason);
    if (reading.kind !== 'ok') return;
    assert.equal(reading.game.format, SAVE_FORMAT);

    restored = createStoryTestRuntime(content, { saved: reading.game });
    assert.deepEqual(restored.log.errors, []);
    assert.equal(restored.session.status('grafton-mission'), 'active');
    assert.equal(restored.session.captureState().trackedQuest, undefined);
    assert.equal(restored.session.flags.has('story:bandit-switch-1'), true);
    assert.equal(restored.session.flags.has('story:bandit-switch-2'), true);
    assert.equal(restored.session.flags.has('story:bandit-switch-3'), false);
    assert.equal(restored.session.flags.has('story:gate:q164'), true);
    assert.equal(restored.session.flags.has('story:state:ch1-barricade-cleared'), true);
    assert.equal(restored.session.flags.has('story:mem1:report-1'), true);
    assert.equal(restored.session.flags.has('story:mem1:active'), true);
    assert.ok(restored.session.runtimeState.completedEvents.includes('event-2'));
    assert.ok(restored.session.runtimeState.completedEvents.includes('event-123'));
    assert.equal(restored.session.storyWorld.encounter('event-13-battle')?.status, 'won');
  } finally {
    restored?.dispose();
    h.dispose();
  }
});

test('v7→v8 幂等性与 v1→v8 完整迁移链校验', () => {
  const sampleV7 = v7Record(
    [
      ['grafton-mission', progressOf('active')],
      ['quest-381', progressOf('ready')],
      ['quest-21', progressOf('ready')],
      ['quest-150', progressOf('active', { objective: 1, 'objective-1': 0, 'objective-2': 0, 'objective-3': 1 })],
      ['quest-180', progressOf('completed')],
    ],
    { trackedQuest: 'quest-381' },
  );
  const once = saveMigrationV7ToV8.migrate(sampleV7 as unknown as Record<string, unknown>);
  const twice = saveMigrationV7ToV8.migrate(once);
  assert.deepEqual(twice, once, 'saveMigrationV7ToV8 必须严格幂等');

  // v1 → v8 全链：同时携带 v1 实体改名、v2 重构任务、v4 国境关口残留、v5 宝箱修复、v7 日志外任务
  const chainInput = {
    format: 1,
    summary: { name: 'v1全链存档' },
    session: {
      chests: {
        map: 'delos-cave-9172c82a',
        visit: 1,
        opened: ['delos-cave-9172c82a:q76-trace-2'],
        consumed: ['delos-cave-9172c82a:q76-trace-2'],
        enemies: [],
      },
      questBook: {
        version: 5,
        quests: [
          ['quest-215', progressOf('active', { objective: 2, 'objective-1': 1, 'objective-2': 3 })],
          ['quest-381', progressOf('ready')],
          ['quest-180', progressOf('completed')],
        ],
        runningQuestIds: ['quest-215', 'quest-381'],
        factSequences: [],
      },
      receipts: [{ quest: 'quest-180', cycle: 0, reward: { experience: 0, money: 0, items: [] } }],
      trackedQuest: 'quest-381',
      storyWorld: {
        entities: [
          { id: OLD, actor: 'amarok-walter-197', characterId: 'npc-197', map: MAP, x: 120, y: 184, authority: 'registered' },
          { id: 'story-character-npc-58', actor: 'eara', map: 'border-gateway-67e044a2', x: 136, y: 120, authority: 'registered' },
          { id: 'q76-trace-2', actor: 'treasure-box-a0caef88', map: 'delos-cave-9172c82a', x: 264, y: 88, authority: 'story' },
        ],
        exits: [],
        flags: [] as string[],
        choices: [],
        encounters: [],
        mapVisit: 1,
      },
      runtime: {
        completedEvents: [] as string[],
        runs: [],
      },
    },
    world: { location: { map: MAP, x: 120, y: 184, facing: 'south' }, generatedEntities: [] },
  };
  const chainResult = migrateSaveRecord(chainInput as unknown as Record<string, unknown>);
  assert.equal(chainResult.kind, 'ok');
  if (chainResult.kind !== 'ok') return;
  const out = chainResult.record as typeof chainInput;
  assert.equal(out.format, SAVE_FORMAT);
  assert.deepEqual(
    out.session.storyWorld.entities.map(e => [e.id, e.actor]),
    [[NEW, 'amarok-walter-197']],
  );
  assert.deepEqual(out.session.chests.consumed, []);
  assert.deepEqual(out.session.questBook.quests, [
    ['quest-215', { status: 'active', cycle: 0, completedCycles: 0, goals: {} }],
  ]);
  assert.deepEqual(out.session.questBook.runningQuestIds, ['quest-215']);
  assert.deepEqual(out.session.receipts, []);
  assert.equal('trackedQuest' in out.session, false);
  assert.ok(out.session.storyWorld.flags.includes('story:state:ch1-barricade-cleared'));
  assert.ok(out.session.runtime.completedEvents.includes('event-2'));
});

test('v7→v8 击杀瞬间存盘（encounter-battle 与 world-kill ready）读档后自动续播战后剧情不软锁', async () => {
  const content = loadOfficialQuestContent();
  const h = createStoryTestRuntime(content);
  let restoredEnc: ReturnType<typeof createStoryTestRuntime> | undefined;
  let restoredKill: ReturnType<typeof createStoryTestRuntime> | undefined;
  try {
    // 1. encounter-battle: quest-21 ready，event-13 已完成但 event-14 尚未播放
    const baseEnc = h.saveGame();
    const forgedEnc = structuredClone(baseEnc) as unknown as Record<string, unknown>;
    forgedEnc.format = 7;
    const encSession = forgedEnc.session as Record<string, unknown>;
    const encQb = encSession.questBook as { quests: [string, unknown][]; runningQuestIds: string[] };
    encQb.quests.push(['quest-21', progressOf('ready')]);
    encQb.runningQuestIds.push('quest-21');
    (encSession.runtime as { completedEvents: string[] }).completedEvents.push('event-1', 'event-2', 'event-13');

    const readEnc = readSaveRecord<StoryWorldViewSnapshot>(forgedEnc);
    assert.equal(readEnc.kind, 'ok', readEnc.kind === 'ok' ? '' : readEnc.reason);
    if (readEnc.kind !== 'ok') return;
    restoredEnc = createStoryTestRuntime(content, { saved: readEnc.game });
    await restoredEnc.director.runtime.resume();
    await restoredEnc.settle();
    assert.ok(
      restoredEnc.session.runtimeState.completedEvents.includes('event-14'),
      'quest-21 ready 旧档恢复后必须自动续播 event-14 防软锁',
    );

    // 2. world-kill: quest-326 ready，敌怪已永久阵亡，玩家仍在封印地下城 1-3，event-373 已完成但 event-374 未播
    h.director.holdTriggers();
    h.placeAtDestination({ map: 'sealed-dungeon-1-3-3275afd4', x: 216, y: 248, facing: 'south' });
    const baseKill = h.saveGame();
    h.director.releaseTriggers();
    const forgedKill = structuredClone(baseKill) as unknown as Record<string, unknown>;
    forgedKill.format = 7;
    const killSession = forgedKill.session as Record<string, unknown>;
    const killQb = killSession.questBook as { quests: [string, unknown][]; runningQuestIds: string[] };
    killQb.quests.push(['quest-326', progressOf('ready')]);
    killQb.runningQuestIds.push('quest-326');
    (killSession.runtime as { completedEvents: string[] }).completedEvents.push('event-373');

    const readKill = readSaveRecord<StoryWorldViewSnapshot>(forgedKill);
    assert.equal(readKill.kind, 'ok', readKill.kind === 'ok' ? '' : readKill.reason);
    if (readKill.kind !== 'ok') return;
    restoredKill = createStoryTestRuntime(content, { saved: readKill.game });
    await restoredKill.director.runtime.resume();
    await restoredKill.settle();
    assert.ok(
      restoredKill.session.runtimeState.completedEvents.includes('event-374'),
      'quest-326 ready 旧档恢复后必须自动续播 event-374 防软锁',
    );
  } finally {
    restoredEnc?.dispose();
    restoredKill?.dispose();
    h.dispose();
  }
});

test('v7→v8 防护：进行中双任务遭遇不注入伪 won、越界 pendingOccurrences 归零、waiting 事件不写入 completedEvents', () => {
  const content = loadOfficialQuestContent();
  const h = createStoryTestRuntime(content);
  let restored: ReturnType<typeof createStoryTestRuntime> | undefined;
  try {
    const base = h.saveGame();
    const forged = structuredClone(base) as unknown as Record<string, unknown>;
    forged.format = 7;
    const session = forged.session as Record<string, unknown>;
    const qb = session.questBook as { quests: [string, unknown][]; runningQuestIds: string[] };
    // 1. 双任务遭遇：event-4-battle 仍处于 active（伯爵未死），但护卫兵 quest-22 已 ready
    qb.quests.push(['quest-22', progressOf('ready')]);
    qb.runningQuestIds.push('quest-22');
    // 2. waiting 中的 event-13 与已完成的 quest-381 同时存在
    qb.quests.push(['quest-381', progressOf('completed')]);

    const sw = session.storyWorld as { encounters: unknown[] };
    sw.encounters.push({
      id: 'event-4-battle#1',
      definitionId: 'event-4-battle',
      map: 'silent-cave-depths',
      status: 'active',
      spawns: [{ id: 's1', enemyId: 'enemy-earl-grafton-1', x: 184, y: 184 }],
    });

    const rt = session.runtime as {
      completedEvents: string[];
      runs: unknown[];
      pendingOccurrences: unknown[];
    };
    rt.runs.push({
      id: 'run:event-13',
      eventId: 'event-13',
      occurrence: 'occ:event-13',
      cursor: { script: 'event-13', node: 'done' },
      status: 'waiting',
      waiting: {
        encounter: 'run:event-13:done:event-13-battle',
        outcomes: {
          won: { script: 'event-13', node: 'battle-won' },
          lost: { script: 'event-13', node: 'battle-lost' },
        },
      },
    });
    sw.encounters.push({
      id: 'run:event-13:done:event-13-battle',
      definitionId: 'event-13-battle',
      map: 'shadow-forest-east',
      status: 'active',
      spawns: [{ id: 's1', enemyId: 'enemy-berkel-soldier-2', x: 312, y: 152 }],
    });
    // 3. v7 中 196 条 source:'quest' 事件产生的 nextEventIndex=180（超出 v8 的 115）与退役任务 key
    rt.pendingOccurrences.push(
      { occurrence: { id: 'pending-real', source: 'quest', key: 'grafton-mission', sequence: 1 }, nextEventIndex: 180 },
      { occurrence: { id: 'pending-retired', source: 'quest', key: 'quest-381', sequence: 2 }, nextEventIndex: 190 },
    );

    const reading = readSaveRecord<StoryWorldViewSnapshot>(forged);
    assert.equal(reading.kind, 'ok', reading.kind === 'ok' ? '' : reading.reason);
    if (reading.kind !== 'ok') return;

    restored = createStoryTestRuntime(content, { saved: reading.game });
    // 不得给 active 中的 event-4-battle 注入伪 won 或排队 battle occurrence
    assert.equal(restored.session.evaluateCondition({ type: 'encounter', encounter: 'event-4-battle', status: 'active' }), true);
    assert.equal(restored.session.evaluateCondition({ type: 'encounter', encounter: 'event-4-battle', status: 'won' }), false);
    assert.equal(
      reading.game.session.runtime.pendingOccurrences.some(p => p.occurrence.key === 'event-4-battle'),
      false,
    );
    // waiting 中的 event-13 不得同时出现在 completedEvents
    assert.equal(reading.game.session.runtime.completedEvents.includes('event-13'), false);
    // 退役任务 pending 被清理，正式任务 pending 的 nextEventIndex 已重置为 0 且不抛 剧情待处理候选无效
    const remainingQuestPending = reading.game.session.runtime.pendingOccurrences.filter(p => p.occurrence.source === 'quest');
    assert.deepEqual(
      remainingQuestPending.map(p => [p.occurrence.key, p.nextEventIndex]),
      [['grafton-mission', 0]],
    );
  } finally {
    restored?.dispose();
    h.dispose();
  }
});

test('v8→v9 回滚全部 51 个改造任务并防软锁恢复 quest-214/216/192/224、quest-93/94/95 与清理退役引用（严格幂等）', async () => {
  const content = loadOfficialQuestContent();
  const h = createStoryTestRuntime(content);
  let restored: ReturnType<typeof createStoryTestRuntime> | undefined;
  try {
    h.session.applyStoryCommands([{ type: 'item-give', item: 'jose-s-farming-tools', quantity: 1 }]);
    const base = h.saveGame();
    const forged = structuredClone(base) as unknown as Record<string, unknown>;
    forged.format = 8;
    const session = forged.session as Record<string, unknown>;
    const qb = session.questBook as { quests: [string, unknown][]; runningQuestIds: string[] };
    const setQ = (id: string, state: unknown) => {
      const idx = qb.quests.findIndex(([qid]) => qid === id);
      if (idx >= 0) qb.quests[idx] = [id, state];
      else qb.quests.push([id, state]);
    };
    setQ('quest-214', { status: 'active', cycle: 1, completedCycles: 0, goals: { 'clue-1': 1, 'clue-2': 0 } });
    setQ('quest-216', { status: 'active', cycle: 1, completedCycles: 0, goals: { queen: 0 } });
    setQ('quest-192', { status: 'active', cycle: 1, completedCycles: 0, goals: { 'anchor-1': 1, 'anchor-2': 0, 'anchor-3': 0 } });
    setQ('quest-224', { status: 'active', cycle: 1, completedCycles: 0, goals: { standoff: 0 } });
    setQ('quest-93', { status: 'completed', cycle: 1, completedCycles: 1, goals: {} });
    setQ('quest-94', { status: 'completed', cycle: 1, completedCycles: 1, goals: { objective: 0, 'objective-1': 0 } });
    setQ('quest-95', { status: 'ready', cycle: 1, completedCycles: 0, goals: { objective: 1 } });
    setQ('quest-476', { status: 'active', cycle: 1, completedCycles: 0, goals: { objective: 3 } });
    qb.runningQuestIds.push('quest-214', 'quest-216', 'quest-192', 'quest-224', 'quest-95', 'quest-476');

    const sw = session.storyWorld as {
      entities: unknown[];
      flags: string[];
      choices: [string, unknown][];
      encounters: unknown[];
    };
    sw.entities.push(
      { id: 'q76-trace-2', actor: 'treasure-box-5ea1dd1f', map: 'delos-cave-9172c82a', x: 264, y: 88, authority: 'story' },
      { id: 'run:93:force:q93-mansion-guards:barrier:0', actor: 'boulder3-dc017f0f', map: 'ben-s-mansion-6cab4760', x: 100, y: 100 },
    );
    sw.flags.push(
      'story:battle:q218:done',
      'q93-guards-cleared',
      'q224-standoff',
      JSON.stringify(['removed-entity', 'q76-trace-2']),
    );
    sw.choices.push(['q93-method', 'force'], ['q102-approach', 'recipe']);
    sw.encounters.push(
      { id: 'run:222:scene:event-222-battle', definitionId: 'event-222-battle', map: 'piolren-meadows-3', status: 'won', spawns: [] },
      { id: 'run:264:scene:event-264-battle', definitionId: 'event-264-battle', map: 'eldorn-forest-3-6672bfd8', status: 'won', spawns: [] },
      { id: 'run:93:force:q93-mansion-guards', definitionId: 'q93-mansion-guards', map: 'ben-s-mansion-6cab4760', status: 'active', spawns: [] },
    );

    const rt = session.runtime as {
      completedEvents: string[];
      handledOccurrences: [string, unknown][];
      encounterResults: string[];
      runs: unknown[];
      pendingOccurrences: unknown[];
    };
    rt.completedEvents.push('event-254', 'event-222', 'event-264', 'event-quest-65-beehive', 'event-q76-trace-1');
    rt.handledOccurrences.push(['event-quest-65-beehive', 'occ-65']);
    rt.encounterResults.push('result:run:93:force:q93-mansion-guards:won');
    rt.runs.push({
      id: 'run-q93',
      script: 'complete:quest-93',
      cursor: { script: 'complete:quest-93', node: 'force-ambush' },
      status: 'waiting',
      waiting: { encounter: 'run:93:force:q93-mansion-guards', outcomes: { won: { script: 'complete:quest-93', node: 'force-won' } } },
    });
    rt.pendingOccurrences.push({
      occurrence: { id: 'pending-other', source: 'near', key: 'some-near', sequence: 1 },
      nextEventIndex: 99,
    });
    const forgedWorld = forged.world as Record<string, unknown>;
    forgedWorld.world = {
      roster: {
        enemies: [{ key: 'run:93:force:q93-mansion-guards:guard-1', enemyId: 'enemy-thug', x: 10, y: 10 }],
        sequence: 1,
        partySize: 1,
      },
    };

    const once = saveMigrationV8ToV9.migrate(forged);
    const twice = saveMigrationV8ToV9.migrate(once);
    assert.deepEqual(twice, once, 'saveMigrationV8ToV9 必须严格幂等');

    const reading = readSaveRecord<StoryWorldViewSnapshot>(forged);
    assert.equal(reading.kind, 'ok', reading.kind === 'ok' ? '' : reading.reason);
    if (reading.kind !== 'ok') return;

    restored = createStoryTestRuntime(content, { saved: reading.game });
    // quest-214 补发 prescription 且为 ready
    assert.equal(restored.session.bag.count('prescription'), 1);
    assert.equal(restored.session.status('quest-214'), 'ready');
    // quest-216 补发魔力袋且为 ready
    assert.equal(restored.session.bag.count('oogle-queen-s-charm-pouch'), 1);
    assert.equal(restored.session.status('quest-216'), 'ready');
    // quest-192 & quest-224 遭遇已胜 -> 满目标 ready 且排队完成事件，不软锁
    assert.equal(restored.session.status('quest-192'), 'ready');
    assert.equal(restored.session.status('quest-224'), 'ready');
    assert.ok(reading.game.session.runtime.pendingOccurrences.some(p => p.occurrence.id === 'migrate-v9:quest:quest-192'));
    assert.ok(reading.game.session.runtime.pendingOccurrences.some(p => p.occurrence.id === 'migrate-v9:quest:quest-224'));
    // quest-93/94 保持完成，quest-95 保持 ready，quest-476 回到 active（后由 v16 清空 story 目标）
    assert.equal(restored.session.status('quest-93'), 'completed');
    assert.equal(restored.session.status('quest-94'), 'completed');
    assert.equal(restored.session.status('quest-95'), 'ready');
    assert.equal(restored.session.status('quest-476'), 'active');
    assert.deepEqual(restored.session.questBook.state('quest-476')?.goals, {});
    // 退役事件、标记、选择、摆放与遭遇已清理，且 pendingOccurrences.nextEventIndex 已归零
    assert.equal(reading.game.session.runtime.completedEvents.includes('event-quest-65-beehive'), false);
    assert.equal(reading.game.session.runtime.handledOccurrences.some(([id]) => id === 'event-quest-65-beehive'), false);
    assert.equal(reading.game.session.runtime.encounterResults.includes('result:run:93:force:q93-mansion-guards:won'), false);
    assert.equal(reading.game.session.runtime.runs.length, 0);
    assert.equal(reading.game.session.storyWorld.flags.includes('q93-guards-cleared'), false);
    assert.equal(reading.game.session.storyWorld.flags.includes('q224-standoff'), false);
    assert.equal(reading.game.session.storyWorld.flags.includes(JSON.stringify(['removed-entity', 'q76-trace-2'])), false);
    assert.equal(reading.game.session.storyWorld.flags.includes('story:battle:q218:done'), true);
    assert.equal(reading.game.session.storyWorld.choices.some(([k]) => k === 'q93-method' || k === 'q102-approach'), false);
    assert.equal(reading.game.session.storyWorld.encounters.some(e => e.definitionId === 'q93-mansion-guards'), false);
    assert.equal(reading.game.session.storyWorld.entities.some(e => e.id === 'q76-trace-2' || e.id.startsWith('run:93:force:q93-mansion-guards:')), false);
    assert.equal(reading.game.world.world, undefined);
    assert.equal(
      reading.game.session.runtime.pendingOccurrences.find(p => p.occurrence.id === 'pending-other')?.nextEventIndex,
      0,
    );
  } finally {
    restored?.dispose();
    h.dispose();
  }
});

test('v8→v9 边界防护：quest-216 未播 event-254 不预发魔力袋、stage.scenes/bindings 同步清理、同图恢复波文多可见', () => {
  const record: Record<string, unknown> = {
    format: 8,
    session: {
      questBook: {
        quests: [['quest-216', { status: 'active', cycle: 1, completedCycles: 0, goals: { queen: 0 } }]],
        runningQuestIds: ['quest-216'],
      },
      bag: { instances: [], pouches: { quest: [] }, allCells: [], serial: 0 },
      storyWorld: {
        entities: [{ id: 'quest-npc-npc-627', visible: false, map: 'rocky-mountain-pass' }],
        flags: [],
        choices: [],
        encounters: [
          { id: 'run:253:scene:event-253-battle', definitionId: 'event-253-battle', map: 'dark-dungeon', status: 'won', spawns: [] },
        ],
      },
      runtime: {
        completedEvents: [],
        handledOccurrences: [],
        encounterResults: [],
        pendingOccurrences: [],
        runs: [
          {
            id: 'run-waiting-scoped',
            script: 'event-1',
            cursor: { script: 'event-1', node: 'scene-1' },
            status: 'waiting',
            waiting: { encounter: 'run-waiting-scoped:fight:q93-mansion-guards', outcomes: {} },
          },
          {
            id: 'run-surviving',
            script: 'event-1',
            cursor: { script: 'event-1', node: 'scene-1' },
            status: 'running',
            stage: {
              scene: {
                actors: [
                  { id: 'player', ref: { source: 'party', memberId: 'player' } },
                  { id: 'entity:q76-trace-2', ref: { source: 'world', map: 'delos-cave-9172c82a', entityId: 'q76-trace-2' } },
                ],
                visit: { generatedEntities: [{ id: 'q76-trace-2' }] },
              },
              scenes: [
                {
                  actors: [{ id: 'entity:q76-trace-2', ref: { source: 'world', map: 'delos-cave-9172c82a', entityId: 'q76-trace-2' } }],
                  visit: { generatedEntities: [{ id: 'q76-trace-2' }] },
                },
              ],
              cast: [{ id: 'trace', worldEntityId: 'q76-trace-2' }, { id: 'ally', worldEntityId: 'q76-trace-1' }],
              bindings: [['player', 'player'], ['trace', 'entity:q76-trace-2'], ['ally', 'story:run-surviving:ally']],
            },
          },
        ],
      },
    },
    world: {
      scene: {
        actors: [
          { id: 'entity:quest-npc-npc-627', ref: { source: 'world', map: 'rocky-mountain-pass', entityId: 'quest-npc-npc-627' }, visible: false, alpha: 0 },
        ],
      },
    },
  };

  const migrated = saveMigrationV8ToV9.migrate(record) as typeof record;
  assert.deepEqual(saveMigrationV8ToV9.migrate(migrated), migrated);

  const session = migrated.session as Record<string, unknown>;
  const bag = session.bag as { instances: unknown[] };
  assert.equal(bag.instances.length, 0, 'event-254 未完成前不应预发魔力袋，避免与 event-254 双发');

  const rt = session.runtime as { runs: Array<Record<string, unknown>> };
  assert.equal(rt.runs.length, 1);
  assert.equal(rt.runs[0]?.id, 'run-surviving');
  const stage = rt.runs[0]?.stage as {
    scene: { actors: unknown[]; visit: { generatedEntities: unknown[] } };
    scenes: Array<{ actors: unknown[]; visit: { generatedEntities: unknown[] } }>;
    cast: Array<{ id: string; worldEntityId?: string }>;
    bindings: [string, string][];
  };
  assert.equal(stage.scene.actors.length, 1);
  assert.equal(stage.scene.visit.generatedEntities.length, 0);
  assert.equal(stage.scenes[0]?.actors.length, 0);
  assert.equal(stage.scenes[0]?.visit.generatedEntities.length, 0);
  assert.deepEqual(stage.bindings, [['player', 'player'], ['ally', 'story:run-surviving:ally']]);
  assert.deepEqual(stage.cast, [{ id: 'ally' }]);

  const worldScene = (migrated.world as { scene: { actors: Array<{ visible: boolean; alpha: number }> } }).scene;
  assert.equal(worldScene.actors[0]?.visible, true);
  assert.equal(worldScene.actors[0]?.alpha, 1);
});

test('v9→v10 主线 Phase 1 迁移：全部 8 个任务状态转换、清退旧专属道具与地面掉落、清退退役脚本运行（严格幂等且可拉起运行时）', () => {
  const content = loadOfficialQuestContent();
  const h = createStoryTestRuntime(content);
  let restored: ReturnType<typeof createStoryTestRuntime> | undefined;
  try {
    h.session.applyStoryCommands([
      { type: 'item-give', item: 'ectoplasm', quantity: 3 },
      { type: 'item-give', item: 'lumps-of-copper', quantity: 2 },
      { type: 'item-give', item: 'ben-s-goods', quantity: 5 },
      { type: 'item-give', item: 'healing-potion-s', quantity: 2 },
    ]);
    const base = h.saveGame();
    const forged = structuredClone(base) as unknown as Record<string, unknown>;
    forged.format = 9;
    const session = forged.session as Record<string, unknown>;
    const qb = session.questBook as { quests: [string, unknown][]; runningQuestIds: string[] };
    const setQ = (id: string, state: unknown) => {
      const idx = qb.quests.findIndex(([qid]) => qid === id);
      if (idx >= 0) qb.quests[idx] = [id, state];
      else qb.quests.push([id, state]);
    };
    setQ('knight-uniform', { status: 'ready', cycle: 1, completedCycles: 0, goals: { objective: 5 } });
    setQ('quest-11', { status: 'ready', cycle: 1, completedCycles: 0, goals: { objective: 5 } });
    setQ('quest-29', { status: 'active', cycle: 1, completedCycles: 0, goals: { objective: 2, 'objective-1': 1 } });
    setQ('quest-39', { status: 'ready', cycle: 1, completedCycles: 0, goals: { objective: 8 } });
    setQ('quest-49', { status: 'active', cycle: 1, completedCycles: 0, goals: { objective: 3, 'objective-1': 2 } });
    setQ('quest-58', { status: 'ready', cycle: 1, completedCycles: 0, goals: { objective: 10 } });
    setQ('quest-76', { status: 'ready', cycle: 1, completedCycles: 0, goals: { objective: 10 } });
    setQ('quest-77', { status: 'completed', cycle: 1, completedCycles: 1, goals: { objective: 12 } });
    qb.runningQuestIds.push('knight-uniform', 'quest-11', 'quest-29', 'quest-39', 'quest-49', 'quest-58', 'quest-76');
    session.trackedQuest = 'quest-29';

    session.groundLoot = {
      nextId: 2,
      drops: [
        { id: 'drop-1', map: 'mines-west-section2-b1-83d7f81e', x: 56, y: 120, reward: { kind: 'item', item: 'lumps-of-copper', quantity: 1 } },
        { id: 'drop-2', map: 'mines-west-section2-b1-83d7f81e', x: 88, y: 120, reward: { kind: 'money', amount: 15 } },
      ],
    };
    session.questItemGeneration = {
      map: 'mines-west-section2-b1-83d7f81e',
      mapVisit: 1,
      nextCheckFrame: 150,
      generators: [
        { id: 'quest-item-0', remainingFrames: 0, dropId: 'drop-1', exhausted: false },
      ],
    };

    const rt = session.runtime as { runs: unknown[]; pendingOccurrences: unknown[] };
    rt.runs.push({
      id: 'run-retired-q29',
      script: 'offer:quest-29',
      cursor: { script: 'offer:quest-29', node: 'briefing' },
      status: 'running',
    });
    rt.pendingOccurrences.push({
      occurrence: { id: 'pending-v9', source: 'quest', key: 'quest-49', sequence: 1 },
      nextEventIndex: 77,
    });

    const once = saveMigrationV9ToV10.migrate(forged);
    const twice = saveMigrationV9ToV10.migrate(once);
    assert.deepEqual(twice, once, 'saveMigrationV9ToV10 必须严格幂等');

    const reading = readSaveRecord<StoryWorldViewSnapshot>(forged);
    assert.equal(reading.kind, 'ok', reading.kind === 'ok' ? '' : reading.reason);
    if (reading.kind !== 'ok') return;

    restored = createStoryTestRuntime(content, { saved: reading.game });
    // 各任务状态转换
    assert.equal(restored.session.status('knight-uniform'), 'ready');
    assert.equal(restored.session.status('quest-11'), 'active');
    assert.equal(restored.session.status('quest-29'), 'available');
    assert.equal(restored.session.status('quest-39'), 'active');
    assert.deepEqual(restored.session.questBook.state('quest-39')?.goals, { objective: 0 });
    assert.equal(restored.session.status('quest-49'), 'active');
    assert.equal(restored.session.status('quest-58'), 'ready');
    assert.equal(restored.session.status('quest-76'), 'ready');
    assert.equal(restored.session.status('quest-77'), 'completed');
    assert.equal(reading.game.session.trackedQuest, undefined);
    // 旧专属道具已清，非任务药水保留
    assert.equal(restored.session.bag.count('ectoplasm'), 0);
    assert.equal(restored.session.bag.count('lumps-of-copper'), 0);
    assert.equal(restored.session.bag.count('ben-s-goods'), 0);
    assert.ok(restored.session.bag.count('healing-potion-s') >= 2);
    // 地面铜块清理且生成器条目保留、dropId 解绑
    assert.equal(reading.game.session.groundLoot.drops.length, 1);
    assert.equal(reading.game.session.groundLoot.drops[0]?.id, 'drop-2');
    assert.equal(reading.game.session.questItemGeneration.generators.length, 1);
    assert.equal(reading.game.session.questItemGeneration.generators[0]?.dropId, undefined);
    // 退役脚本运行已清且 pendingOccurrences.nextEventIndex 归零
    assert.equal(reading.game.session.runtime.runs.length, 0);
    assert.equal(reading.game.session.runtime.pendingOccurrences[0]?.nextEventIndex, 0);
  } finally {
    restored?.dispose();
    h.dispose();
  }
});

test('v10→v11 主线 Phase 2 迁移：对齐 11 个任务 goals 并保留状态，quest-197 ready 补齐纯净的水，清退 14 个退役物品、快捷栏与地面掉落（严格幂等且可经 v1→v11 全链读档）', () => {
  const content = loadOfficialQuestContent();
  const h = createStoryTestRuntime(content);
  let restoredV10: ReturnType<typeof createStoryTestRuntime> | undefined;
  let restoredV1: ReturnType<typeof createStoryTestRuntime> | undefined;
  try {
    h.session.applyStoryCommands([
      { type: 'item-give', item: 'black-giant-maggot-eggs', quantity: 4 },
      { type: 'item-give', item: 'orichalcum', quantity: 3 },
      { type: 'item-give', item: 'supplejack-roots', quantity: 2 },
      { type: 'item-give', item: 'flesh-fragment', quantity: 6 },
      { type: 'item-give', item: 'whiffy-mud', quantity: 5 },
      { type: 'item-give', item: 'healing-potion-m', quantity: 2 },
    ]);
    const row = emptyShortcutRow();
    row[0] = { kind: 'item', id: 'orichalcum' };
    row[1] = { kind: 'item', id: 'healing-potion-m' };
    h.session.bag.setShortcuts('player', row);

    const base = h.saveGame();
    const v10Save = structuredClone(base) as unknown as Record<string, unknown>;
    v10Save.format = 10;
    const session = v10Save.session as Record<string, unknown>;
    const qb = session.questBook as { quests: [string, unknown][]; runningQuestIds: string[] };
    const setQ = (id: string, state: unknown) => {
      const idx = qb.quests.findIndex(([qid]) => qid === id);
      if (idx >= 0) qb.quests[idx] = [id, state];
      else qb.quests.push([id, state]);
    };
    const phase2Ids = [
      'quest-102', 'quest-105', 'quest-109', 'quest-117', 'quest-119',
      'quest-175', 'quest-176', 'quest-183', 'quest-188', 'quest-196',
    ];
    for (const qid of phase2Ids) {
      setQ(qid, {
        status: qid === 'quest-119' || qid === 'quest-188' ? 'ready' : 'active',
        cycle: 1,
        completedCycles: 0,
        goals: { objective: 3, 'objective-1': 2 },
      });
    }
    setQ('quest-197', {
      status: 'ready',
      cycle: 1,
      completedCycles: 0,
      goals: { objective: 1, 'objective-1': 5, 'objective-2': 3 },
    });
    qb.runningQuestIds.push(...phase2Ids, 'quest-197');

    session.groundLoot = {
      nextId: 3,
      drops: [
        { id: 'drop-10', map: 'hwagan-canyon-3-3ce58aef', x: 56, y: 120, reward: { kind: 'item', item: 'orichalcum', quantity: 1 } },
        { id: 'drop-11', map: 'hwagan-canyon-3-3ce58aef', x: 104, y: 120, reward: { kind: 'item', item: 'pure-water', quantity: 1 } },
        { id: 'drop-12', map: 'eldorn-forest-4-280f2bf7', x: 88, y: 120, reward: { kind: 'money', amount: 25 } },
      ],
    };
    session.questItemGeneration = {
      map: 'hwagan-canyon-3-3ce58aef',
      mapVisit: 2,
      nextCheckFrame: 120,
      generators: [
        { id: 'quest-item-0', remainingFrames: 0, dropId: 'drop-10', exhausted: false },
        { id: 'quest-item-1', remainingFrames: 0, dropId: 'drop-11', exhausted: false },
      ],
    };
    const rt = session.runtime as { pendingOccurrences: unknown[] };
    rt.pendingOccurrences.push({
      occurrence: { id: 'pending-v10', source: 'quest', key: 'quest-196', sequence: 1 },
      nextEventIndex: 14,
    });

    const snapshotBefore = structuredClone(v10Save);
    const once = saveMigrationV10ToV11.migrate(v10Save);
    assert.deepEqual(v10Save, snapshotBefore, 'saveMigrationV10ToV11 不得原地修改输入');
    const twice = saveMigrationV10ToV11.migrate(once);
    assert.deepEqual(twice, once, 'saveMigrationV10ToV11 必须严格幂等');

    const readingV10 = readSaveRecord<StoryWorldViewSnapshot>(v10Save);
    assert.equal(readingV10.kind, 'ok', readingV10.kind === 'ok' ? '' : readingV10.reason);
    if (readingV10.kind !== 'ok') return;

    restoredV10 = createStoryTestRuntime(content, { saved: readingV10.game });
    for (const qid of phase2Ids) {
      assert.deepEqual(restoredV10.session.questBook.state(qid)?.goals, {});
      assert.equal(restoredV10.session.status(qid), qid === 'quest-119' || qid === 'quest-188' ? 'ready' : 'active');
    }
    assert.equal(restoredV10.session.status('quest-197'), 'ready');
    assert.deepEqual(restoredV10.session.questBook.state('quest-197')?.goals, {});
    assert.equal(restoredV10.session.bag.count('pure-water'), 1, 'quest-197 ready 缺失时应自动补 1 桶纯净的水');

    assert.equal(restoredV10.session.bag.count('black-giant-maggot-eggs'), 0);
    assert.equal(restoredV10.session.bag.count('orichalcum'), 0);
    assert.equal(restoredV10.session.bag.count('supplejack-roots'), 0);
    assert.equal(restoredV10.session.bag.count('flesh-fragment'), 0);
    assert.equal(restoredV10.session.bag.count('whiffy-mud'), 0);
    assert.ok(restoredV10.session.bag.count('healing-potion-m') >= 2);
    const shortcuts = restoredV10.session.bag.ensureShortcuts('player', emptyShortcutRow());
    assert.equal(shortcuts[0], null, '退役道具快捷栏引用应清空');
    assert.deepEqual(shortcuts[1], { kind: 'item', id: 'healing-potion-m' });

    assert.equal(readingV10.game.session.groundLoot.drops.length, 2);
    assert.deepEqual(readingV10.game.session.groundLoot.drops.map(d => d.id), ['drop-11', 'drop-12']);
    assert.equal(readingV10.game.session.questItemGeneration.generators.length, 2);
    assert.equal(readingV10.game.session.questItemGeneration.generators[0]?.dropId, undefined);
    assert.equal(readingV10.game.session.questItemGeneration.generators[1]?.dropId, 'drop-11');
    assert.equal(readingV10.game.session.runtime.pendingOccurrences[0]?.nextEventIndex, 0);

    // 验证 quest-197 active 状态保留已有纯净的水
    const activeClone = structuredClone(v10Save);
    const activeSession = activeClone.session as Record<string, unknown>;
    const activeQb = activeSession.questBook as { quests: [string, Record<string, unknown>][] };
    const idx197 = activeQb.quests.findIndex(([qid]) => qid === 'quest-197');
    activeQb.quests[idx197]![1] = { status: 'active', cycle: 1, completedCycles: 0, goals: { objective: 1, 'objective-1': 4 } };
    const bagInst = (activeSession.bag as { instances: Array<Record<string, unknown>> }).instances;
    bagInst.push({ id: 'owned-water', item: 'pure-water', quantity: 1, enhancement: 0, gems: [] });
    const migratedActive = saveMigrationV10ToV11.migrate(activeClone);
    const migratedBagInst = ((migratedActive.session as Record<string, unknown>).bag as { instances: Array<Record<string, unknown>> }).instances;
    assert.equal(migratedBagInst.filter(e => e.item === 'pure-water').reduce((s, e) => s + Number(e.quantity ?? 0), 0), 1);

    // 验证 format 1 完整全链升级到 format 11
    const syntheticV1 = readSaveRecord<StoryWorldViewSnapshot>(v1Record() as unknown as Record<string, unknown>);
    assert.equal(syntheticV1.kind, 'ok', syntheticV1.kind === 'ok' ? '' : syntheticV1.reason);
    if (syntheticV1.kind !== 'ok') return;
    assert.equal(syntheticV1.game.format, SAVE_FORMAT);

    const fullV1 = structuredClone(v10Save);
    fullV1.format = 1;
    const fullChain = readSaveRecord<StoryWorldViewSnapshot>(fullV1);
    assert.equal(fullChain.kind, 'ok', fullChain.kind === 'ok' ? '' : fullChain.reason);
    if (fullChain.kind !== 'ok') return;
    assert.equal(fullChain.game.format, SAVE_FORMAT);
    restoredV1 = createStoryTestRuntime(content, { saved: fullChain.game });
    // format<=8 经 v8→v9 回滚会将旧版 v3 改造任务 quest-197 的 ready 重置回 active，再经 v10→v11 清空 goals
    assert.equal(restoredV1.session.status('quest-197'), 'active');
    assert.deepEqual(restoredV1.session.questBook.state('quest-197')?.goals, {});
    assert.equal(restoredV1.session.status('quest-119'), 'ready');
    assert.equal(restoredV1.session.bag.count('orichalcum'), 0);
  } finally {
    restoredV1?.dispose();
    restoredV10?.dispose();
    h.dispose();
  }
});

test('v11→v12 第 7 章 Phase 3 迁移：清空 story 任务 goals、压缩活捉数量并转 ready、清退 11 种退役物品与地面掉落（严格幂等且可拉起运行时）', () => {
  const content = loadOfficialQuestContent();
  const h = createStoryTestRuntime(content);
  let restored: ReturnType<typeof createStoryTestRuntime> | undefined;
  try {
    h.session.applyStoryCommands([
      { type: 'item-give', item: 'wheat', quantity: 4 },
      { type: 'item-give', item: 'seeds', quantity: 3 },
      { type: 'item-give', item: 'invisible-wingslime-crystal', quantity: 2 },
      { type: 'item-give', item: 'ice-elemental-crystal', quantity: 5 },
      { type: 'item-give', item: 'healing-potion-m', quantity: 2 },
    ]);
    const row = emptyShortcutRow();
    row[0] = { kind: 'item', id: 'wheat' };
    row[1] = { kind: 'item', id: 'healing-potion-m' };
    h.session.bag.setShortcuts('player', row);

    const base = h.saveGame();
    const v11Save = structuredClone(base) as unknown as Record<string, unknown>;
    v11Save.format = 11;
    const session = v11Save.session as Record<string, unknown>;
    const qb = session.questBook as { quests: [string, unknown][]; runningQuestIds: string[] };
    const setQ = (id: string, state: unknown) => {
      const idx = qb.quests.findIndex(([qid]) => qid === id);
      if (idx >= 0) qb.quests[idx] = [id, state];
      else qb.quests.push([id, state]);
    };
    setQ('quest-215', { status: 'active', cycle: 1, completedCycles: 0, goals: { objective: 3, 'objective-1': 2, 'objective-2': 1 } });
    setQ('quest-237', { status: 'ready', cycle: 1, completedCycles: 0, goals: { objective: 12 } });
    setQ('quest-243', { status: 'active', cycle: 1, completedCycles: 0, goals: { objective: 6, 'objective-1': 3 } });
    setQ('quest-248', { status: 'active', cycle: 1, completedCycles: 0, goals: { objective: 5 } });
    setQ('quest-261', { status: 'active', cycle: 1, completedCycles: 0, goals: { objective: 1 } });
    qb.runningQuestIds.push('quest-215', 'quest-237', 'quest-243', 'quest-248', 'quest-261');

    session.groundLoot = {
      nextId: 4,
      drops: [
        { id: 'drop-20', map: 'southern-deponin-2c09661f', x: 40, y: 40, reward: { kind: 'item', item: 'wheat', quantity: 1 } },
        { id: 'drop-21', map: 'southern-deponin-2c09661f', x: 56, y: 40, reward: { kind: 'item', item: 'healing-potion-m', quantity: 1 } },
        { id: 'drop-22', map: 'ice-fortress-cde704d5', x: 72, y: 40, reward: { kind: 'money', amount: 30 } },
      ],
    };
    session.questItemGeneration = {
      map: 'southern-deponin-2c09661f',
      mapVisit: 2,
      nextCheckFrame: 60,
      generators: [
        { id: 'quest-item-0', remainingFrames: 0, dropId: 'drop-20', exhausted: false },
        { id: 'quest-item-1', remainingFrames: 0, dropId: 'drop-21', exhausted: false },
      ],
    };
    const rt = session.runtime as { pendingOccurrences: unknown[] };
    rt.pendingOccurrences.push({ occurrence: { id: 'pending-v11', source: 'quest', key: 'quest-248', sequence: 1 }, nextEventIndex: 9 });

    const snapshotBefore = structuredClone(v11Save);
    const once = saveMigrationV11ToV12.migrate(v11Save);
    assert.deepEqual(v11Save, snapshotBefore, 'saveMigrationV11ToV12 不得原地修改输入');
    const twice = saveMigrationV11ToV12.migrate(once);
    assert.deepEqual(twice, once, 'saveMigrationV11ToV12 必须严格幂等');

    const reading = readSaveRecord<StoryWorldViewSnapshot>(v11Save);
    assert.equal(reading.kind, 'ok', reading.kind === 'ok' ? '' : reading.reason);
    if (reading.kind !== 'ok') return;
    restored = createStoryTestRuntime(content, { saved: reading.game });

    assert.equal(restored.session.status('quest-215'), 'active');
    assert.deepEqual(restored.session.questBook.state('quest-215')?.goals, {});
    assert.equal(restored.session.status('quest-237'), 'ready');
    assert.deepEqual(restored.session.questBook.state('quest-237')?.goals, {});
    assert.equal(restored.session.status('quest-243'), 'active');
    assert.deepEqual(restored.session.questBook.state('quest-243')?.goals, {});
    assert.equal(restored.session.status('quest-248'), 'ready');
    assert.deepEqual(restored.session.questBook.state('quest-248')?.goals, { objective: 2 });
    assert.equal(restored.session.status('quest-261'), 'active');
    assert.deepEqual(restored.session.questBook.state('quest-261')?.goals, { objective: 1 });

    assert.equal(restored.session.bag.count('wheat'), 0);
    assert.equal(restored.session.bag.count('seeds'), 0);
    assert.equal(restored.session.bag.count('invisible-wingslime-crystal'), 0);
    assert.equal(restored.session.bag.count('ice-elemental-crystal'), 0);
    assert.ok(restored.session.bag.count('healing-potion-m') >= 2);
    const shortcuts = restored.session.bag.ensureShortcuts('player', emptyShortcutRow());
    assert.equal(shortcuts[0], null);
    assert.deepEqual(shortcuts[1], { kind: 'item', id: 'healing-potion-m' });

    assert.equal(reading.game.session.groundLoot.drops.length, 2);
    assert.deepEqual(reading.game.session.groundLoot.drops.map(d => d.id), ['drop-21', 'drop-22']);
    assert.equal(reading.game.session.questItemGeneration.generators.length, 2);
    assert.equal(reading.game.session.questItemGeneration.generators[0]?.dropId, undefined);
    assert.equal(reading.game.session.questItemGeneration.generators[1]?.dropId, 'drop-21');
    assert.equal(reading.game.session.runtime.pendingOccurrences[0]?.nextEventIndex, 0);
  } finally {
    restored?.dispose();
    h.dispose();
  }
});

test('v12→v13 终章 Phase 4 迁移：清空 8 个任务 goals、保留状态并清退 10 种退役物品与地面掉落（严格幂等且可拉起运行时）', () => {
  const content = loadOfficialQuestContent();
  const h = createStoryTestRuntime(content);
  let restored: ReturnType<typeof createStoryTestRuntime> | undefined;
  try {
    h.session.applyStoryCommands([
      { type: 'item-give', item: 'powder', quantity: 3 },
      { type: 'item-give', item: 'thick-wood', quantity: 2 },
      { type: 'item-give', item: 'bear-meat', quantity: 4 },
      { type: 'item-give', item: 'healing-potion-m', quantity: 2 },
    ]);
    const row = emptyShortcutRow();
    row[0] = { kind: 'item', id: 'bear-meat' };
    row[1] = { kind: 'item', id: 'healing-potion-m' };
    h.session.bag.setShortcuts('player', row);

    const base = h.saveGame();
    const v12Save = structuredClone(base) as unknown as Record<string, unknown>;
    v12Save.format = 12;
    const session = v12Save.session as Record<string, unknown>;
    const qb = session.questBook as { quests: [string, unknown][]; runningQuestIds: string[] };
    const setQ = (id: string, state: unknown) => {
      const idx = qb.quests.findIndex(([qid]) => qid === id);
      if (idx >= 0) qb.quests[idx] = [id, state];
      else qb.quests.push([id, state]);
    };
    setQ('quest-274', { status: 'active', cycle: 1, completedCycles: 0, goals: { objective: 4, 'objective-1': 2 } });
    setQ('quest-307', { status: 'adaptive', cycle: 1, completedCycles: 0, goals: {} });
    setQ('quest-307', { status: 'active', cycle: 1, completedCycles: 0, goals: { objective: 5, 'objective-1': 3 } });
    setQ('quest-317', { status: 'ready', cycle: 1, completedCycles: 0, goals: { objective: 10 } });
    qb.runningQuestIds.push('quest-274', 'quest-307', 'quest-317');

    session.groundLoot = {
      nextId: 3,
      drops: [
        { id: 'drop-30', map: 'snowfield-1-2c795118', x: 40, y: 40, reward: { kind: 'item', item: 'powder', quantity: 1 } },
        { id: 'drop-31', map: 'snowfield-1-2c795118', x: 56, y: 40, reward: { kind: 'item', item: 'healing-potion-m', quantity: 1 } },
      ],
    };
    session.questItemGeneration = {
      map: 'snowfield-1-2c795118',
      mapVisit: 2,
      nextCheckFrame: 60,
      generators: [{ id: 'quest-item-0', remainingFrames: 0, dropId: 'drop-30', exhausted: false }],
    };
    const rt = session.runtime as { pendingOccurrences: unknown[] };
    rt.pendingOccurrences.push({ occurrence: { id: 'pending-v12', source: 'quest', key: 'quest-317', sequence: 1 }, nextEventIndex: 5 });

    const snapshotBefore = structuredClone(v12Save);
    const once = saveMigrationV12ToV13.migrate(v12Save);
    assert.deepEqual(v12Save, snapshotBefore, 'saveMigrationV12ToV13 不得原地修改输入');
    const twice = saveMigrationV12ToV13.migrate(once);
    assert.deepEqual(twice, once, 'saveMigrationV12ToV13 必须严格幂等');

    const reading = readSaveRecord<StoryWorldViewSnapshot>(v12Save);
    assert.equal(reading.kind, 'ok', reading.kind === 'ok' ? '' : reading.reason);
    if (reading.kind !== 'ok') return;
    restored = createStoryTestRuntime(content, { saved: reading.game });

    assert.equal(restored.session.status('quest-274'), 'active');
    assert.deepEqual(restored.session.questBook.state('quest-274')?.goals, {});
    assert.equal(restored.session.status('quest-307'), 'active');
    assert.deepEqual(restored.session.questBook.state('quest-307')?.goals, {});
    assert.equal(restored.session.status('quest-317'), 'ready');
    assert.deepEqual(restored.session.questBook.state('quest-317')?.goals, {});

    assert.equal(restored.session.bag.count('powder'), 0);
    assert.equal(restored.session.bag.count('thick-wood'), 0);
    assert.equal(restored.session.bag.count('bear-meat'), 0);
    assert.ok(restored.session.bag.count('healing-potion-m') >= 2);
    const shortcuts = restored.session.bag.ensureShortcuts('player', emptyShortcutRow());
    assert.equal(shortcuts[0], null);
    assert.deepEqual(shortcuts[1], { kind: 'item', id: 'healing-potion-m' });

    assert.equal(reading.game.session.groundLoot.drops.length, 1);
    assert.deepEqual(reading.game.session.groundLoot.drops.map(d => d.id), ['drop-31']);
    assert.equal(reading.game.session.questItemGeneration.generators[0]?.dropId, undefined);
    assert.equal(reading.game.session.runtime.pendingOccurrences[0]?.nextEventIndex, 0);
  } finally {
    restored?.dispose();
    h.dispose();
  }
});

test('v13→v14 凯恩的记忆迁移：25 个任务目标数量收束、已达标的 active 转 ready 并收束多余碎片（严格幂等且不修改输入）', () => {
  const v13Save = {
    format: 13,
    summary: { name: '记忆迁移' },
    session: {
      questBook: {
        version: 5,
        quests: [
          ['quest-374', { status: 'active', cycle: 1, completedCycles: 0, goals: { objective: 5, 'objective-1': 2, 'objective-2': 7 } }],
          ['quest-373', { status: 'active', cycle: 1, completedCycles: 0, goals: { objective: 30 } }],
          ['quest-391', { status: 'ready', cycle: 1, completedCycles: 0, goals: { objective: 30 } }],
          ['quest-482', { status: 'active', cycle: 1, completedCycles: 0, goals: { objective: 9, 'objective-1': 4 } }],
          ['quest-180', { status: 'active', cycle: 1, completedCycles: 0, goals: { objective: 1 } }],
        ],
        runningQuestIds: ['quest-374', 'quest-373', 'quest-391', 'quest-482', 'quest-180'],
        factSequences: [],
      },
      bag: {
        instances: [
          { id: 'old-memory', item: 'memory-pieces', quantity: 30, enhancement: 0, gems: [] },
          { id: 'keep-potion', item: 'healing-potion-m', quantity: 2, enhancement: 0, gems: [] },
        ],
      },
      groundLoot: {
        drops: [
          { id: 'drop-memory', map: 'eternal-world-1-e47b51f2', x: 16, y: 16, reward: { kind: 'item', item: 'memory-pieces', quantity: 1 } },
          { id: 'drop-potion', map: 'eternal-world-1-e47b51f2', x: 32, y: 16, reward: { kind: 'item', item: 'healing-potion-m', quantity: 1 } },
        ],
      },
    },
    world: {},
  };
  const snapshotBefore = structuredClone(v13Save);
  const once = saveMigrationV13ToV14.migrate(v13Save as unknown as Record<string, unknown>) as typeof v13Save;
  assert.deepEqual(v13Save, snapshotBefore, 'saveMigrationV13ToV14 不得原地修改输入');
  const twice = saveMigrationV13ToV14.migrate(once as unknown as Record<string, unknown>);
  assert.deepEqual(twice, once, 'saveMigrationV13ToV14 必须严格幂等');

  const states = new Map(once.session.questBook.quests as [string, { status: string; goals: Record<string, number> }][]);
  assert.deepEqual(states.get('quest-374'), { status: 'ready', cycle: 1, completedCycles: 0, goals: { objective: 3, 'objective-1': 2, 'objective-2': 3 } });
  assert.deepEqual(states.get('quest-373'), { status: 'ready', cycle: 1, completedCycles: 0, goals: { objective: 4 } });
  assert.deepEqual(states.get('quest-391'), { status: 'ready', cycle: 1, completedCycles: 0, goals: { objective: 5 } });
  assert.deepEqual(states.get('quest-482'), { status: 'ready', cycle: 1, completedCycles: 0, goals: { objective: 4, 'objective-1': 4 } });
  assert.deepEqual(states.get('quest-180'), { status: 'active', cycle: 1, completedCycles: 0, goals: { objective: 1 } });
  assert.deepEqual(once.session.questBook.runningQuestIds, ['quest-374', 'quest-373', 'quest-391', 'quest-482', 'quest-180']);
  const bag = once.session.bag as { instances: { id: string; quantity: number }[] };
  assert.deepEqual(bag.instances.map(entry => [entry.id, entry.quantity]), [['old-memory', 4], ['keep-potion', 2]]);
  const ground = once.session.groundLoot as { drops: { id: string }[] };
  assert.deepEqual(ground.drops.map(entry => entry.id), ['drop-potion']);
});

test('v14→v15 终局 14 任务迁移：收束目标与材料余量、清退退役脚本/节点运行与事件索引（严格幂等且不修改输入）', () => {
  const v14Save = {
    format: 14,
    summary: { name: '终局迁移' },
    session: {
      questBook: {
        version: 5,
        quests: [
          ['quest-490', { status: 'active', cycle: 1, completedCycles: 0, goals: { objective: 10 } }],
          ['quest-494', { status: 'active', cycle: 1, completedCycles: 0, goals: { objective: 12 } }],
          ['quest-499', { status: 'active', cycle: 1, completedCycles: 0, goals: { objective: 20, 'objective-1': 1, 'objective-2': 1 } }],
          ['quest-498', { status: 'ready', cycle: 1, completedCycles: 0, goals: { objective: 15, 'objective-1': 15, 'objective-2': 1 } }],
          ['quest-503', { status: 'active', cycle: 1, completedCycles: 0, goals: { objective: 2, 'objective-1': 0, 'objective-2': 1 } }],
        ],
        runningQuestIds: ['quest-490', 'quest-494', 'quest-499', 'quest-498', 'quest-503'],
        factSequences: [],
      },
      runtime: {
        runs: [
          { id: 'retired', script: 'next:quest-498:quest-502', cursor: { script: 'next:quest-498:quest-502', node: 'accept' }, stack: [] },
          { id: 'retired-node', script: 'complete:quest-498', cursor: { script: 'complete:quest-498', node: 'link-0' }, stack: [] },
          { id: 'kept', script: 'complete:quest-490', cursor: { script: 'complete:quest-490', node: 'settle' }, stack: [] },
        ],
        pendingOccurrences: [{ occurrence: { id: 'pending', source: 'quest', key: 'quest-499', sequence: 1 }, nextEventIndex: 7 }],
      },
      bag: {
        instances: [
          { id: 'old-fang', item: 'wolf-fang', quantity: 20, enhancement: 0, gems: [] },
          { id: 'old-crystal', item: 'slime-crystal', quantity: 20, enhancement: 0, gems: [] },
          { id: 'old-heart', item: 'heart-of-crimson-agouara', quantity: 3, enhancement: 0, gems: [] },
          { id: 'old-sap', item: 'black-sap', quantity: 20, enhancement: 0, gems: [] },
          { id: 'keep-potion', item: 'healing-potion-m', quantity: 1, enhancement: 0, gems: [] },
        ],
      },
      groundLoot: {
        drops: [
          { id: 'drop-fang', map: 'berkel-capital', x: 16, y: 16, reward: { kind: 'item', item: 'wolf-fang', quantity: 1 } },
          { id: 'drop-potent', map: 'berkel-capital', x: 32, y: 16, reward: { kind: 'item', item: 'healing-potion-m', quantity: 1 } },
        ],
      },
    },
    world: {},
  };
  const snapshotBefore = structuredClone(v14Save);
  const once = saveMigrationV14ToV15.migrate(v14Save as unknown as Record<string, unknown>) as typeof v14Save;
  assert.deepEqual(v14Save, snapshotBefore, 'saveMigrationV14ToV15 不得原地修改输入');
  const twice = saveMigrationV14ToV15.migrate(once as unknown as Record<string, unknown>);
  assert.deepEqual(twice, once, 'saveMigrationV14ToV15 必须严格幂等');

  const states = new Map(once.session.questBook.quests as [string, { status: string; goals: Record<string, number> }][]);
  assert.deepEqual(states.get('quest-490'), { status: 'ready', cycle: 1, completedCycles: 0, goals: { objective: 4 } });
  assert.deepEqual(states.get('quest-494'), { status: 'ready', cycle: 1, completedCycles: 0, goals: { objective: 3 } });
  assert.deepEqual(states.get('quest-499'), { status: 'active', cycle: 1, completedCycles: 0, goals: { objective: 2, 'objective-1': 1, 'objective-2': 1 } });
  assert.deepEqual(states.get('quest-498'), { status: 'ready', cycle: 1, completedCycles: 0, goals: { objective: 2, 'objective-1': 2, 'objective-2': 1 } });
  assert.deepEqual(states.get('quest-503'), { status: 'active', cycle: 1, completedCycles: 0, goals: { objective: 2, 'objective-1': 0, 'objective-2': 1 } });
  assert.deepEqual(once.session.runtime.runs.map(run => run.id), ['kept']);
  assert.equal(once.session.runtime.pendingOccurrences[0]?.nextEventIndex, 0);
  const bag = once.session.bag as { instances: { id: string; quantity: number }[] };
  assert.deepEqual(bag.instances.map(entry => [entry.id, entry.quantity]), [
    ['old-fang', 2], ['old-crystal', 2], ['old-heart', 1], ['keep-potion', 1],
  ]);
  const ground = once.session.groundLoot as { drops: { id: string }[] };
  assert.deepEqual(ground.drops.map(entry => entry.id), ['drop-potent']);
});

test('v15→v16 单次支线迁移：story 任务清空目标、短猎数量收束、换敌归零、清退退役物品并重置事件索引（严格幂等且不修改输入）', () => {
  const v15Save = {
    format: 15,
    summary: { name: '支线迁移' },
    session: {
      questBook: {
        version: 5,
        quests: [
          ['quest-67', { status: 'active', cycle: 1, completedCycles: 0, goals: { objective: 3 } }],
          ['quest-471', { status: 'ready', cycle: 1, completedCycles: 0, goals: { objective: 10 } }],
          ['quest-37', { status: 'active', cycle: 1, completedCycles: 0, goals: { objective: 4 } }],
          ['quest-94', { status: 'active', cycle: 1, completedCycles: 0, goals: { objective: 4, 'objective-1': 6 } }],
          ['quest-282', { status: 'active', cycle: 1, completedCycles: 0, goals: { objective: 1, 'objective-1': 0 } }],
          ['quest-69', { status: 'active', cycle: 1, completedCycles: 0, goals: { objective: 5 } }],
          ['quest-279', { status: 'ready', cycle: 1, completedCycles: 0, goals: { objective: 3 } }],
          ['quest-180', { status: 'active', cycle: 1, completedCycles: 0, goals: { objective: 1 } }],
        ],
        runningQuestIds: ['quest-67', 'quest-471', 'quest-37', 'quest-94', 'quest-282', 'quest-69', 'quest-279', 'quest-180'],
        factSequences: [],
      },
      runtime: {
        pendingOccurrences: [{ occurrence: { id: 'pending', source: 'near', key: 'some-near', sequence: 1 }, nextEventIndex: 9 }],
      },
      bag: {
        instances: [
          { id: 'old-platinum', item: 'solid-platinum', quantity: 1, enhancement: 0, gems: [] },
          { id: 'old-chest', item: 'treasure-chest', quantity: 1, enhancement: 0, gems: [] },
          { id: 'old-daisies', item: 'daisies', quantity: 3, enhancement: 0, gems: [] },
          { id: 'old-shell', item: 'iceshell-turtle-s-shell', quantity: 3, enhancement: 0, gems: [] },
          { id: 'old-mouse', item: 'cave-mice-meat', quantity: 4, enhancement: 0, gems: [] },
          { id: 'keep-potion', item: 'healing-potion-m', quantity: 1, enhancement: 0, gems: [] },
        ],
      },
      groundLoot: {
        drops: [
          { id: 'drop-old', map: 'mine-undergrounds-b2-9407459c', x: 16, y: 16, reward: { kind: 'item', item: 'treasure-chest', quantity: 1 } },
          { id: 'drop-daisies', map: 'training-dungeon-one', x: 16, y: 16, reward: { kind: 'item', item: 'daisies', quantity: 1 } },
          { id: 'drop-mouse', map: 'goblin-s-lair-3-82cc1474', x: 16, y: 16, reward: { kind: 'item', item: 'cave-mice-meat', quantity: 1 } },
          { id: 'drop-keep', map: 'mine-undergrounds-b2-9407459c', x: 32, y: 16, reward: { kind: 'item', item: 'healing-potion-m', quantity: 1 } },
        ],
      },
      questItemGeneration: {
        map: 'mine-undergrounds-b2-9407459c',
        mapVisit: 1,
        nextCheckFrame: 0,
        generators: [{ id: 'quest-item-8', remainingFrames: 0, exhausted: false }, { id: 'quest-item-79', remainingFrames: 0, exhausted: false }, { id: 'keep-generator', remainingFrames: 0, exhausted: false }],
      },
    },
    world: {},
  };
  const snapshotBefore = structuredClone(v15Save);
  const once = saveMigrationV15ToV16.migrate(v15Save as unknown as Record<string, unknown>) as typeof v15Save;
  assert.deepEqual(v15Save, snapshotBefore, 'saveMigrationV15ToV16 不得原地修改输入');
  const twice = saveMigrationV15ToV16.migrate(once as unknown as Record<string, unknown>);
  assert.deepEqual(twice, once, 'saveMigrationV15ToV16 必须严格幂等');

  const states = new Map(once.session.questBook.quests as [string, { status: string; goals: Record<string, number> }][]);
  assert.deepEqual(states.get('quest-67'), { status: 'active', cycle: 1, completedCycles: 0, goals: {} });
  assert.deepEqual(states.get('quest-471'), { status: 'ready', cycle: 1, completedCycles: 0, goals: {} });
  assert.deepEqual(states.get('quest-37'), { status: 'ready', cycle: 1, completedCycles: 0, goals: { objective: 1 } });
  assert.deepEqual(states.get('quest-94'), { status: 'ready', cycle: 1, completedCycles: 0, goals: { objective: 1, 'objective-1': 2 } });
  assert.deepEqual(states.get('quest-282'), { status: 'active', cycle: 1, completedCycles: 0, goals: { objective: 1, 'objective-1': 0 } });
  assert.deepEqual(states.get('quest-69'), { status: 'active', cycle: 1, completedCycles: 0, goals: { objective: 0 } });
  assert.deepEqual(states.get('quest-279'), { status: 'active', cycle: 1, completedCycles: 0, goals: { objective: 0 } });
  assert.deepEqual(states.get('quest-180'), { status: 'active', cycle: 1, completedCycles: 0, goals: { objective: 1 } });
  assert.deepEqual(once.session.questBook.runningQuestIds, [
    'quest-67', 'quest-471', 'quest-37', 'quest-94', 'quest-282', 'quest-69', 'quest-279', 'quest-180',
  ]);
  assert.equal((once.session.runtime as { pendingOccurrences: { nextEventIndex: number }[] }).pendingOccurrences[0]?.nextEventIndex, 0);
  const bag = once.session.bag as { instances: { id: string; quantity: number }[] };
  assert.deepEqual(bag.instances.map(entry => [entry.id, entry.quantity]), [['old-mouse', 1], ['keep-potion', 1]]);
  const ground = once.session.groundLoot as { drops: { id: string }[] };
  assert.deepEqual(ground.drops.map(entry => entry.id), ['drop-keep']);
  const generation = once.session.questItemGeneration as { generators: { id: string }[] };
  assert.deepEqual(generation.generators.map(entry => entry.id), ['keep-generator']);
});
