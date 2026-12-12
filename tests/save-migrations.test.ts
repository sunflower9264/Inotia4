import assert from 'node:assert/strict';
import test from 'node:test';
import { FIRST_SAVE_FORMAT, SAVE_FORMAT } from '../src/domain/save-format.ts';
import {
  defineSaveMigrations,
  hasSaveMigrationChain,
  migrateSaveRecord,
  saveFormatStatus,
  saveMigrationV2ToV3,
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
  const result = migrateSaveRecord(record as unknown as Record<string, unknown>);
  if (result.kind !== 'ok') throw new Error(result.reason);
  return result.record as unknown as V2Record;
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
  assert.equal(hasSaveMigrationChain(FIRST_SAVE_FORMAT - 1), false);
});

test('save format status distinguishes current, migratable, obsolete, future and unknown', () => {
  assert.equal(SAVE_FORMAT, 7);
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

  assert.equal(migrated.format, SAVE_FORMAT);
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
  assert.equal(migrateV2({ format: 2, session: {} }).format, SAVE_FORMAT);
  assert.equal(migrateV2({ format: 2, session: {
    questBook: { version: 5, quests: [], runningQuestIds: [], factSequences: [] },
  } }).format, SAVE_FORMAT);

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
  const result = migrateSaveRecord(record as unknown as Record<string, unknown>);
  assert.equal(result.kind, 'ok');
  if (result.kind !== 'ok') return;
  const migrated = result.record as typeof record;

  assert.equal(JSON.stringify(record), beforeJson, 'v5→v6 迁移不能修改原输入对象');
  assert.equal(migrated.format, SAVE_FORMAT);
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

  const second = migrateSaveRecord(migrated as unknown as Record<string, unknown>);
  assert.equal(second.kind, 'ok');
  assert.deepEqual(second.kind === 'ok' ? second.record : undefined, migrated);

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
  const result = migrateSaveRecord(record as unknown as Record<string, unknown>);
  assert.equal(result.kind, 'ok');
  if (result.kind !== 'ok') return;
  assert.equal(JSON.stringify(record), beforeJson, 'v6→v7 迁移不能修改原输入对象');
  assert.equal(result.record.format, SAVE_FORMAT);
  assert.deepEqual(result.record.session, record.session, 'quest-130 的抓取计数按击杀计数沿用');
  assert.deepEqual(result.record.world, record.world);

  const second = migrateSaveRecord(result.record);
  assert.equal(second.kind, 'ok');
  assert.deepEqual(second.kind === 'ok' ? second.record : undefined, result.record);
});
