import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';
import type { BattleCatalog } from '../src/domain/battle.ts';
import type { Campaign, CampaignQuest } from '../src/domain/campaign.ts';
import { BattleCharacter, type CharacterStatsCatalog } from '../src/domain/character-stats.ts';
import type { ActorDefinition, CampaignEnemyPlacement, WorldIndex, WorldMap } from '../src/domain/content.ts';
import type { DropCatalog } from '../src/domain/drops.ts';
import type { ItemCatalog, ItemDefinition } from '../src/domain/items.ts';
import { SAVE_FORMAT, captureSaveGame, restoreSaveGame } from '../src/domain/save-game.ts';
import { prepareSceneVisit } from '../src/domain/scene-visit.ts';
import { DEFAULT_ENEMY_RESPAWN_MS, Session } from '../src/domain/session.ts';
import type { SpringCatalog } from '../src/domain/springs.ts';
import { StoryDirector } from '../src/domain/story-director.ts';
import { findSceneActor } from '../src/domain/story-scene.ts';
import type { SceneSnapshot } from '../src/domain/scene-snapshot.ts';
import { StoryWorldState, encounterBarrierId, type StoryEncounter } from '../src/domain/story-world.ts';
import { WorldEnemyRoster } from '../src/domain/world-enemies.ts';
import { parseCampaign, validateStoryItems } from '../src/application/world-campaign-validation.ts';
import { parseCharacterStats } from '../src/application/content-validation.ts';
import { validateDeclarativeWorldContract, validateStoryReferences, storyReferenceMaps } from '../src/application/story-reference-validation.ts';
import { buildHeadlessIndexes } from '../src/debug/story-headless-content.ts';
import { placementMapsOfEvent } from '../src/debug/story-headless-parity.ts';
import { buildStoryContractSnapshot } from '../tools/audit-story-contract.ts';

function makeActor(id: string, extra: Partial<ActorDefinition> = {}): ActorDefinition {
  return {
    id,
    name: id,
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
        layers: [{ key: `${id}-idle`, file: `assets/${id}.png`, blend: 'normal' }],
      },
    },
    ...extra,
  };
}

function makeItem(id: string): ItemDefinition {
  return {
    name: id,
    description: id,
    category: 'quest',
    icon: '',
    groundSprite: { file: '', width: 16, height: 16, anchorX: 0.5, anchorY: 1 },
    kind: 'quest',
    typeName: '任务物品',
    stackable: true,
    discardable: false,
    shortcut: false,
    level: 1,
    basePrice: 1,
    storeListed: false,
  };
}

function makeItemCatalog(itemIds: readonly string[] = ['quest-gem']): ItemCatalog {
  return {
    items: Object.fromEntries(itemIds.map(id => [id, makeItem(id)])),
    startingEquipment: {},
    startingInventory: [],
    startingShortcut: '',
    dualWieldClasses: [],
    merchantItems: [],
    classSkills: { warrior: [] },
    recipes: {},
  };
}

function makeStats(): CharacterStatsCatalog {
  return parseCharacterStats(JSON.parse(fs.readFileSync(new URL('../public/content/character-stats.json', import.meta.url), 'utf8')));
}

function makeMap(id: string, patch: Partial<WorldMap> = {}): WorldMap {
  return {
    id,
    name: id,
    width: 320,
    height: 320,
    tileSize: 16,
    columns: 20,
    rows: 20,
    blocked: new Array(400).fill(false),
    ground: `assets/${id}-ground.png`,
    canopy: `assets/${id}-canopy.png`,
    features: [],
    entities: [],
    exits: [],
    lootLevel: 1,
    ...patch,
  };
}

function makeQuest(id: string, patch: Partial<CampaignQuest> = {}): CampaignQuest {
  return {
    id,
    groupId: 'g-main',
    eventIds: [],
    nextQuestIds: [],
    storyEventIds: [],
    title: id,
    description: id,
    giver: 'elder',
    guidance: { available: '接取', active: '进行' },
    goals: [{ id: 'g-hunt', kind: 'defeat', target: 'wolf', quantity: 5 }],
    completion: 'all',
    progressText: '继续',
    completeText: '完成',
    ...patch,
  };
}

function makeCampaign(patch: Partial<Campaign> = {}): Campaign {
  return {
    version: 2,
    contentVersion: 1,
    start: { map: 'arena', x: 64, y: 64, actor: 'hero', facing: 'south', script: 'intro' },
    scripts: {
      intro: {
        entry: 'n1',
        nodes: [{ id: 'n1', presentation: [], commands: [], exit: { type: 'end' } }],
      },
      unlock: {
        entry: 'n1',
        nodes: [{ id: 'n1', presentation: [], commands: [{ type: 'flag', flag: 'flag-unlock', value: true }], exit: { type: 'end' } }],
      },
    },
    events: [
      { id: 'ev-unlock', source: 'event', map: 'arena', script: 'unlock' },
    ],
    quests: [makeQuest('q-hunt')],
    questGroups: [{ id: 'g-main', title: '主线', kind: 'main', questIds: ['q-hunt'] }],
    placements: [],
    ...patch,
  };
}

function makeBattleCatalog(enemyIds: readonly string[] = ['wolf', 'boss']): BattleCatalog {
  return {
    enemies: enemyIds.map(id => ({
      id,
      name: id,
      level: 1,
      maxHealth: 50,
      maxMana: 10,
      actor: makeActor(`actor-${id}`),
    })),
    classes: [],
    skills: {},
    statusAttackBuffs: {},
    attackEffects: {},
    feedback: { digits: {}, normalImpacts: [], skillImpact: '', criticalImpact: '', criticalRing: '', criticalBursts: [], missEffect: '' },
  } as unknown as BattleCatalog;
}

function makeWorldIndex(mapIds: readonly string[], actors: Record<string, ActorDefinition>): WorldIndex {
  return {
    version: 1,
    maps: mapIds.map(id => ({ id, name: id, file: `content/maps/${id}.json` })),
    actors,
    portraits: {},
    props: [],
  };
}

function makeDrops(): DropCatalog {
  return JSON.parse(fs.readFileSync(new URL('../public/content/drops.json', import.meta.url), 'utf8')) as DropCatalog;
}

function realItems(): ItemCatalog {
  return JSON.parse(fs.readFileSync(new URL('../public/content/items.json', import.meta.url), 'utf8')) as ItemCatalog;
}

function makeSprings(): SpringCatalog {
  return { version: 1, empty: 'spring-empty', springs: [], effects: [] };
}

test('StoryEncounter.barriers project on active encounter, bypass absent-actor/located, vanish on completion/prune, and round-trip in format 1 saves', () => {
  const world = new StoryWorldState();
  const activeEncounter: StoryEncounter = {
    id: 'run-1:n1:enc-arena',
    definitionId: 'enc-arena',
    map: 'arena',
    status: 'active',
    spawns: [{ id: 's1', enemyId: 'boss', x: 160, y: 120 }],
    barriers: [
      { id: 'north-gate', actor: 'fence', characterId: 'npc-219', x: 128, y: 32, facing: 'east', flip: true },
      { id: 'south-gate', actor: 'boulder', x: 128, y: 240 },
    ],
  };
  const preparedEncounter: StoryEncounter = {
    id: 'run-0:n1:enc-prep',
    map: 'arena',
    status: 'prepared',
    spawns: [{ id: 's1', enemyId: 'wolf', x: 80, y: 80 }],
    barriers: [{ id: 'prep-gate', actor: 'fence', x: 96, y: 96 }],
  };

  // Pre-existing absent-actor AND registered placement for npc-219 on the same map must not block barriers.
  world.apply({ kind: 'actor-visibility', map: 'arena', actor: 'fence', characterId: 'npc-219', visible: false });
  world.apply({
    kind: 'place',
    entity: { id: 'quest-npc-located-npc-219', map: 'arena', actor: 'fence', characterId: 'npc-219', authority: 'registered', x: 40, y: 40 },
  });
  world.apply({ kind: 'encounter', encounter: preparedEncounter });
  world.apply({ kind: 'encounter', encounter: activeEncounter });

  const northId = encounterBarrierId(activeEncounter.id, 'north-gate');
  const southId = encounterBarrierId(activeEncounter.id, 'south-gate');
  const prepId = encounterBarrierId(preparedEncounter.id, 'prep-gate');

  assert.equal(world.isEncounterBarrier(northId, 'arena'), true);
  assert.equal(world.isEncounterBarrier(northId, 'other-map'), false);
  assert.equal(world.isEncounterBarrier(prepId, 'arena'), false, 'prepared encounter barriers are not active');

  const projected = world.projectEntities('arena', []);
  assert.ok(projected.some(entity => entity.id === northId && entity.authority === 'story' && entity.x === 128 && entity.y === 32 && entity.flip === true));
  assert.ok(projected.some(entity => entity.id === southId && entity.authority === 'story' && entity.x === 128 && entity.y === 240));
  assert.equal(projected.some(entity => entity.id === prepId), false);
  assert.equal((projected.find(entity => entity.id === northId) as { visible?: boolean } | undefined)?.visible, true);

  // Session.isActorVisible returns true for encounter barrier even when absent-actor flag is set.
  const campaign = makeCampaign();
  const session = new Session(
    campaign,
    { level: 1, health: 100, maxHealth: 100, mana: 50, maxMana: 50, experience: 0, nextLevelExperience: 100 },
    { classId: 'warrior', appearance: makeActor('hero') },
    makeItemCatalog(),
  );
  session.storyWorld.restoreState(world.captureState());
  assert.equal(session.storyWorld.actorVisible('arena', 'fence', 'npc-219'), true, 'registered place cleared absence');
  session.storyWorld.apply({ kind: 'actor-visibility', map: 'arena', actor: 'fence', characterId: 'npc-219', visible: false });
  assert.equal(session.storyWorld.actorVisible('arena', 'fence', 'npc-219'), false);
  assert.equal(session.isActorVisible('arena', { id: northId, actor: 'fence', characterId: 'npc-219', authority: 'story' }), true);
  assert.ok(session.storyWorld.projectEntities('arena', []).some(entity => entity.id === northId));

  // Save/restore round-trip via format 1 SaveGame preserves active encounter barriers.
  const save = captureSaveGame(session, { location: { map: 'arena', x: 64, y: 64, facing: 'south' } }, {
    classId: 'warrior',
    className: '战士',
    portrait: 'hero',
    level: 1,
    mapId: 'arena',
    mapName: 'arena',
  });
  assert.equal(save.format, SAVE_FORMAT);

  const restoredSession = new Session(
    campaign,
    { level: 1, health: 100, maxHealth: 100, mana: 50, maxMana: 50, experience: 0, nextLevelExperience: 100 },
    { classId: 'warrior', appearance: makeActor('hero') },
    makeItemCatalog(),
  );
  restoreSaveGame(restoredSession, structuredClone(save));
  assert.equal(restoredSession.storyWorld.isEncounterBarrier(northId, 'arena'), true);
  assert.equal(restoredSession.storyWorld.projectEntities('arena', []).filter(e => e.id === northId || e.id === southId).length, 2);

  // Backwards compatibility: format 1 encounter without barriers restores cleanly.
  const legacyWorld = new StoryWorldState();
  legacyWorld.restoreState({
    entities: [],
    exits: [],
    flags: [],
    choices: [],
    encounters: [{ id: 'legacy-1', map: 'arena', status: 'active', spawns: [{ id: 's1', enemyId: 'wolf', x: 32, y: 32 }] }],
    mapVisit: 0,
  });
  assert.equal(legacyWorld.activeEncounters.length, 1);
  assert.equal(legacyWorld.isEncounterBarrier('legacy-1:barrier:x', 'arena'), false);

  // Completing encounter as 'won' removes barriers immediately.
  world.apply({ kind: 'encounter-result', id: activeEncounter.id, result: 'won' });
  assert.equal(world.isEncounterBarrier(northId, 'arena'), false);
  assert.equal(world.projectEntities('arena', []).some(entity => entity.id === northId || entity.id === southId), false);

  // Completing encounter as 'lost' also removes barriers immediately.
  const lostEncounter: StoryEncounter = {
    id: 'run-2:n1:enc-lost',
    map: 'arena',
    status: 'active',
    spawns: [{ id: 's1', enemyId: 'boss', x: 160, y: 120 }],
    barriers: [{ id: 'gate', actor: 'fence', x: 64, y: 64 }],
  };
  world.apply({ kind: 'encounter', encounter: lostEncounter });
  const lostBarrierId = encounterBarrierId(lostEncounter.id, 'gate');
  assert.equal(world.isEncounterBarrier(lostBarrierId, 'arena'), true);
  world.apply({ kind: 'encounter-result', id: lostEncounter.id, result: 'lost' });
  assert.equal(world.isEncounterBarrier(lostBarrierId, 'arena'), false);
  assert.equal(world.projectEntities('arena', []).some(entity => entity.id === lostBarrierId), false);

  // Superseded waiting encounter repair also removes barriers.
  const supersededCampaign = makeCampaign({
    scripts: {
      intro: { entry: 'n1', nodes: [{ id: 'n1', presentation: [], commands: [], exit: { type: 'end' } }] },
      fight: {
        entry: 'wait',
        nodes: [
          {
            id: 'wait',
            presentation: [],
            commands: [],
            exit: {
              type: 'waitEncounter',
              encounter: {
                id: 'enc-sup',
                map: 'arena',
                status: 'prepared',
                spawns: [{ id: 's1', enemyId: 'boss', x: 160, y: 120 }],
                barriers: [{ id: 'b1', actor: 'fence', x: 64, y: 64 }],
              },
              outcomes: { won: { script: 'fight', node: 'done' } },
            },
          },
          { id: 'done', presentation: [], commands: [], exit: { type: 'end' } },
        ],
      },
      after: { entry: 'n1', nodes: [{ id: 'n1', presentation: [], commands: [], exit: { type: 'end' } }] },
    },
    events: [
      { id: 'ev-fight', source: 'event', map: 'arena', script: 'fight' },
      { id: 'ev-boss-dead', source: 'battle', key: 'defeat:boss', map: 'arena', script: 'after' },
    ],
  });
  const supSession = new Session(supersededCampaign);
  const encInstanceId = 'story:1:wait:enc-sup';
  supSession.storyWorld.apply({
    kind: 'encounter',
    encounter: {
      id: encInstanceId,
      definitionId: 'enc-sup',
      map: 'arena',
      status: 'active',
      spawns: [{ id: 's1', enemyId: 'boss', x: 160, y: 120 }],
      barriers: [{ id: 'b1', actor: 'fence', x: 64, y: 64 }],
    },
  });
  supSession.runtimeState = {
    version: 2,
    sequence: 1,
    runs: [{
      id: 'story:1',
      script: 'fight',
      eventId: 'ev-fight',
      occurrence: 'manual:1',
      cursor: { script: 'fight', node: 'wait' },
      status: 'waiting',
      waiting: { encounter: encInstanceId, outcomes: { won: { script: 'fight', node: 'done' } } },
    }],
    completedEvents: ['ev-boss-dead'],
    handledOccurrences: [],
    encounterResults: [],
    pendingOccurrences: [],
    occurrenceSequences: [],
  };
  const supBarrierId = encounterBarrierId(encInstanceId, 'b1');
  assert.equal(supSession.storyWorld.isEncounterBarrier(supBarrierId, 'arena'), true);
  supSession.repairSupersededWaitingEncounters();
  assert.equal(supSession.storyWorld.isEncounterBarrier(supBarrierId, 'arena'), false);
  assert.equal(supSession.storyWorld.projectEntities('arena', []).some(entity => entity.id === supBarrierId), false);
});

test('campaign.enemyRules gate static enemies by quest/event/flag and invalidate roster immediately on revision changes', () => {
  const campaign = makeCampaign({
    enemyRules: [
      { id: 'rule-wolf-event', map: 'arena', enemyId: 'wolf', condition: { type: 'event', event: 'ev-unlock', status: 'completed' } },
      { id: 'rule-boss-quest', map: 'arena', enemyId: 'boss', condition: { type: 'quest', quest: 'q-hunt', status: 'active' } },
      { id: 'rule-boss-flag', map: 'arena', enemyId: 'boss', condition: { type: 'flag', flag: 'flag-unlock', value: true } },
    ],
  });
  const map = makeMap('arena', {
    enemySpawns: [
      { id: 'spawn-wolf', enemyId: 'wolf', x: 64, y: 64 },
      { id: 'spawn-boss', enemyId: 'boss', x: 128, y: 128 },
    ],
  });
  const session = new Session(campaign);
  const roster = new WorldEnemyRoster(session, map, []);

  assert.deepEqual(roster.enemies.map(e => e.key), [], 'both enemies start disabled by enemyRules');
  assert.equal(session.isEnemyAvailable('arena', 'wolf'), false);
  assert.equal(session.isEnemyAvailable('arena', 'boss'), false);

  // Completing event bumps runtimeRevision -> invalidates sourceProjection, presenceRevision, and refresh immediately.
  const revBeforeEvent = roster.presenceRevision;
  session.adoptRuntime({ ...session.runtimeState, completedEvents: ['ev-unlock'] });
  assert.ok(roster.presenceRevision > revBeforeEvent, 'runtimeRevision change invalidates presenceRevision');
  assert.equal(session.isEnemyAvailable('arena', 'wolf'), true);
  assert.deepEqual(roster.refresh().added.map(e => e.key), ['spawn-wolf']);

  // Accepting quest bumps questBook.version, still waiting on flag rule for boss.
  const revBeforeQuest = roster.presenceRevision;
  assert.equal(session.accept('q-hunt'), true);
  assert.ok(roster.presenceRevision > revBeforeQuest, 'questBook.version change invalidates presenceRevision');
  assert.equal(session.isEnemyAvailable('arena', 'boss'), false);
  assert.deepEqual(roster.refresh().added, []);

  // Setting flag bumps storyWorld.revision -> boss becomes available immediately.
  const revBeforeFlag = roster.presenceRevision;
  session.mark('flag-unlock');
  assert.ok(roster.presenceRevision > revBeforeFlag, 'storyWorld.revision change invalidates presenceRevision');
  assert.equal(session.isEnemyAvailable('arena', 'boss'), true);
  assert.deepEqual(roster.refresh().added.map(e => e.key), ['spawn-boss']);
});

test('generalized campaign.enemyPlacements support condition-only one-shot/respawning spawns and preserve legacy activeQuest + rewardItem', () => {
  const oneShot: CampaignEnemyPlacement = {
    id: 'cond-once',
    map: 'arena',
    enemyId: 'boss',
    x: 96,
    y: 96,
    respawn: false,
    condition: { type: 'event', event: 'ev-unlock', status: 'completed' },
  };
  const respawning: CampaignEnemyPlacement = {
    id: 'cond-respawn',
    map: 'arena',
    enemyId: 'wolf',
    x: 160,
    y: 96,
    condition: { type: 'flag', flag: 'flag-unlock', value: true },
  };
  const legacy: CampaignEnemyPlacement = {
    id: 'legacy-quest-spawn',
    map: 'arena',
    enemyId: 'wolf',
    x: 224,
    y: 96,
    activeQuest: 'q-hunt',
    rewardItem: 'quest-gem',
    respawn: false,
  };
  const campaign = makeCampaign({ enemyPlacements: [oneShot, respawning, legacy] });
  const map = makeMap('arena');
  const session = new Session(campaign, undefined, undefined, makeItemCatalog(['quest-gem']));
  const roster = new WorldEnemyRoster(session, map, campaign.enemyPlacements!);

  assert.deepEqual(roster.enemies.map(e => e.key), []);
  assert.equal(session.enemyDefeated(oneShot), false, 'inactive condition placement cannot be defeated');
  assert.equal(session.enemyDefeated(legacy), false, 'inactive quest placement cannot be defeated');

  // Condition-only one-shot enemy spawns on event completion and never respawns after defeat.
  const defeats: string[] = [];
  session.subscribeDefeats(enemyId => defeats.push(enemyId));
  session.adoptRuntime({ ...session.runtimeState, completedEvents: ['ev-unlock'] });
  assert.deepEqual(roster.refresh().added.map(e => e.key), ['cond-once']);
  assert.equal(session.enemyDefeated(oneShot), false, 'no rewardItem returns false');
  assert.deepEqual(defeats, ['boss']);
  assert.deepEqual(roster.refresh().removed, ['cond-once']);
  session.advanceGameTime(DEFAULT_ENEMY_RESPAWN_MS * 2);
  assert.deepEqual(roster.refresh().added, [], 'respawn: false stays permanently defeated');

  // Condition-only respawning enemy spawns on flag, respawns after timer, and despawns when flag turns false.
  session.mark('flag-unlock');
  assert.deepEqual(roster.refresh().added.map(e => e.key), ['cond-respawn']);
  assert.equal(session.enemyDefeated(respawning), false);
  assert.deepEqual(roster.refresh().removed, ['cond-respawn']);
  session.advanceGameTime(DEFAULT_ENEMY_RESPAWN_MS);
  assert.deepEqual(roster.refresh().added.map(e => e.key), ['cond-respawn'], 'omitted respawn allows respawning');
  session.storyWorld.apply({ kind: 'flag', id: 'flag-unlock', value: false });
  assert.deepEqual(roster.refresh().removed, ['cond-respawn'], 'despawns immediately when condition becomes false');

  // Legacy activeQuest + rewardItem behavior preserved.
  assert.equal(session.accept('q-hunt'), true);
  assert.deepEqual(roster.refresh().added.map(e => e.key), ['legacy-quest-spawn']);
  assert.equal(session.enemyDefeated(legacy), true, 'legacy rewardItem returns true');
  assert.equal(session.itemCount('quest-gem'), 1);
  assert.deepEqual(roster.refresh().removed, ['legacy-quest-spawn']);
});

test('campaign.entityRules hide/show static entities without clobbering registered placements on the same map and characterId', () => {
  const campaign = makeCampaign({
    placements: [
      {
        id: 'quest-npc-located-npc-120',
        map: 'arena',
        actor: 'barricade',
        characterId: 'npc-120',
        authority: 'registered',
        x: 200,
        y: 120,
        condition: { type: 'event', event: 'ev-unlock', status: 'completed' },
      },
    ],
    entityRules: [
      {
        id: 'rule-static-barricade',
        map: 'arena',
        actor: 'barricade',
        characterId: 'npc-120',
        condition: { type: 'not', condition: { type: 'event', event: 'ev-unlock', status: 'completed' } },
      },
      {
        id: 'rule-static-sign',
        map: 'arena',
        actor: 'signpost',
        condition: { type: 'flag', flag: 'flag-unlock', value: true },
      },
    ],
  });
  const map = makeMap('arena', {
    entities: [
      { id: 'static-barricade', actor: 'barricade', characterId: 'npc-120', x: 64, y: 64 },
      { id: 'static-sign', actor: 'signpost', x: 96, y: 64 },
    ],
  });
  const session = new Session(campaign);

  // Before ev-unlock and without flag: static barricade is visible, static sign is hidden.
  assert.equal(session.isActorVisible('arena', { id: 'static-barricade', actor: 'barricade', characterId: 'npc-120', authority: 'static' }), true);
  assert.equal(session.isActorVisible('arena', { id: 'static-sign', actor: 'signpost', authority: 'static' }), false);
  assert.equal(session.isActorVisible('arena', { id: 'static-sign', actor: 'signpost' }), false, 'undefined authority treated as static');

  // After ev-unlock: static barricade is hidden, but registered placement with SAME characterId stays visible!
  session.adoptRuntime({ ...session.runtimeState, completedEvents: ['ev-unlock'] });
  assert.equal(session.isActorVisible('arena', { id: 'static-barricade', actor: 'barricade', characterId: 'npc-120', authority: 'static' }), false);
  assert.equal(
    session.isActorVisible('arena', { id: 'quest-npc-located-npc-120', actor: 'barricade', characterId: 'npc-120', authority: 'registered' }),
    true,
    'registered placement owns its own condition and is not clobbered by entityRules',
  );

  // Setting flag reveals actor-only static sign; verify prepareSceneVisit reflects both rules.
  session.mark('flag-unlock');
  assert.equal(session.isActorVisible('arena', { id: 'static-sign', actor: 'signpost', authority: 'static' }), true);

  const world = makeWorldIndex(['arena'], {
    hero: makeActor('hero'),
    barricade: makeActor('barricade'),
    signpost: makeActor('signpost'),
    'spring-empty': makeActor('spring-empty'),
  });
  const prepared = prepareSceneVisit({
    session,
    campaign,
    world,
    battleCatalog: makeBattleCatalog(),
    drops: makeDrops(),
    springs: makeSprings(),
  }, map, { id: 'player', ref: { source: 'party', memberId: 'player' }, actor: 'hero', x: 16, y: 16, facing: 'south', visible: true }, () => 0.99);
  assert.equal(prepared.actors.find(a => a.id === 'entity:quest-npc-located-npc-120')?.visible, true);
  assert.equal(prepared.actors.find(a => a.id === 'entity:static-sign')?.visible, true);
});

test('isOneTimeChest persists story-authority campaign.placements chests in consumed across map revisits', () => {
  const chestActor = makeActor('boss-chest', { chest: 'improved' });
  const ordinaryChestActor = makeActor('ordinary-chest', { chest: 'ordinary' });
  const campaign = makeCampaign({
    placements: [
      {
        id: 'story-boss-chest-1',
        map: 'arena',
        actor: 'boss-chest',
        authority: 'story',
        x: 128,
        y: 128,
        condition: { type: 'always', value: true },
      },
    ],
  });
  const items = realItems();
  const stats = makeStats();
  const hero = new BattleCharacter('dark-knight', stats, items);
  const session = new Session(campaign, undefined, { classId: 'dark-knight', appearance: makeActor('hero') }, items, hero, undefined, stats);
  const arena = makeMap('arena', {
    entities: [{ id: 'static-chest-1', actor: 'ordinary-chest', x: 64, y: 64 }],
  });
  const town = makeMap('town');
  const drops = makeDrops();

  assert.equal(session.isOneTimeChest('arena', 'story-boss-chest-1'), true);
  assert.equal(session.isOneTimeChest('arena', 'static-chest-1'), false);

  session.enterMap('arena');
  const opened = session.openChest({
    map: arena,
    entity: 'story-boss-chest-1',
    kind: 'improved',
    position: { x: 128, y: 128 },
    catalog: drops,
    stats,
    landing: () => ({ x: 128, y: 128 }),
  });
  assert.equal(opened, true);
  assert.ok(session.chests.captureState().consumed.includes('arena:story-boss-chest-1'));
  assert.equal(session.chests.captureState().opened.includes('arena:story-boss-chest-1'), false);

  // Leave map and return: chest stays consumed and invisible in prepareSceneVisit.
  session.enterMap('town');
  session.enterMap('arena');
  assert.equal(session.chests.isOpened('arena', 'story-boss-chest-1', session.isOneTimeChest('arena', 'story-boss-chest-1')), true);
  assert.equal(session.openChest({
    map: arena,
    entity: 'story-boss-chest-1',
    kind: 'improved',
    position: { x: 128, y: 128 },
    catalog: drops,
    stats,
    landing: () => ({ x: 128, y: 128 }),
  }), false);

  const world = makeWorldIndex(['arena', 'town'], {
    hero: makeActor('hero'),
    'boss-chest': chestActor,
    'ordinary-chest': ordinaryChestActor,
    'spring-empty': makeActor('spring-empty'),
  });
  const visit = prepareSceneVisit({
    session,
    campaign,
    world,
    battleCatalog: makeBattleCatalog(),
    drops,
    springs: makeSprings(),
  }, arena, { id: 'player', ref: { source: 'party', memberId: 'player' }, actor: 'hero', x: 16, y: 16, facing: 'south', visible: true }, () => 0.99);
  assert.equal(visit.actors.find(a => a.id === 'entity:story-boss-chest-1')?.visible, false);
  assert.equal(visit.actors.find(a => a.id === 'entity:static-chest-1')?.visible, true);
  assert.ok(town.id === 'town');
});

test('content validation rejects invalid barriers, enemyRules, entityRules, and enemyPlacements, and formats story contracts cleanly', () => {
  const base = makeCampaign({
    start: { map: 'arena', x: 64, y: 64, actor: 'hero', facing: 'south', script: 'event-intro' },
    scripts: {
      'event-intro': {
        owner: { kind: 'event', event: 'ev-intro' },
        entry: 'n1',
        nodes: [{
          id: 'n1',
          presentation: [],
          commands: [],
          exit: {
            type: 'waitEncounter',
            encounter: {
              id: 'enc-1',
              map: 'arena',
              status: 'prepared',
              spawns: [{ id: 's1', enemyId: 'boss', x: 100, y: 100 }],
              barriers: [{ id: 'b1', actor: 'fence', x: 80, y: 80, facing: 'south', flip: false }],
            },
            outcomes: { won: { script: 'event-intro', node: 'done' } },
          },
        }, { id: 'done', presentation: [], commands: [], exit: { type: 'end' } }],
      },
      'event-unlock': {
        owner: { kind: 'event', event: 'ev-unlock' },
        entry: 'n1',
        nodes: [{ id: 'n1', presentation: [], commands: [{ type: 'flag', flag: 'flag-unlock', value: true }], exit: { type: 'end' } }],
      },
    },
    events: [
      { id: 'ev-intro', source: 'event', map: 'arena', script: 'event-intro', questIds: [], storyQuestIds: [], storyRole: 'world' },
      { id: 'ev-unlock', source: 'event', map: 'arena', script: 'event-unlock', questIds: [], storyQuestIds: [], storyRole: 'world' },
    ],
    enemyPlacements: [
      { id: 'ep-cond', map: 'arena', enemyId: 'boss', x: 120, y: 120, condition: { type: 'flag', flag: 'flag-unlock', value: true } },
    ],
    enemyRules: [
      { id: 'er-1', map: 'arena', enemyId: 'wolf', condition: { type: 'event', event: 'ev-unlock', status: 'completed' } },
    ],
    entityRules: [
      { id: 'vr-1', map: 'arena', actor: 'fence', characterId: 'npc-1', condition: { type: 'flag', flag: 'flag-unlock', value: true } },
    ],
  });

  const world = makeWorldIndex(['arena'], { hero: makeActor('hero'), elder: makeActor('elder'), fence: makeActor('fence') });
  const battle = makeBattleCatalog(['wolf', 'boss']);
  const maps = new Map([['arena', makeMap('arena', { entities: [{ id: 'static-npc-1', actor: 'fence', characterId: 'npc-1', x: 64, y: 64 }] })]]);
  const items = makeItemCatalog(['quest-gem']);

  // Valid campaign parses and validates cleanly.
  const parsed = parseCampaign(base);
  validateStoryItems(parsed, items);
  validateStoryReferences(parsed, world, battle, maps, items);
  assert.ok(storyReferenceMaps(parsed).has('arena'));

  // Contract formatting appends +b(N) only when barriers are non-empty.
  const withBarriers = buildStoryContractSnapshot(parsed);
  assert.ok(withBarriers.scripts['event-intro'].nodes.n1.exit.endsWith('+b(1)'));
  const noBarriers = structuredClone(parsed);
  delete (noBarriers.scripts['event-intro'].nodes[0].exit as { encounter: StoryEncounter }).encounter.barriers;
  assert.equal(buildStoryContractSnapshot(noBarriers).scripts['event-intro'].nodes.n1.exit.includes('+b('), false);

  // Invalid barriers: duplicate id in parseCampaign & out-of-bounds / unknown actor in validateStoryReferences & snapshot restore.
  const dupBarrier = structuredClone(base);
  (dupBarrier.scripts['event-intro'].nodes[0].exit as { encounter: StoryEncounter }).encounter.barriers!.push({ id: 'b1', actor: 'fence', x: 96, y: 96 });
  assert.throws(() => parseCampaign(dupBarrier), /重复/);

  const badBarrierActor = structuredClone(parsed);
  (badBarrierActor.scripts['event-intro'].nodes[0].exit as { encounter: StoryEncounter }).encounter.barriers![0]!.actor = 'missing-actor';
  assert.throws(() => validateStoryReferences(badBarrierActor, world, battle, maps, items), /遭遇阻挡人物不存在/);

  const badBarrierPoint = structuredClone(parsed);
  (badBarrierPoint.scripts['event-intro'].nodes[0].exit as { encounter: StoryEncounter }).encounter.barriers![0]!.x = 9999;
  assert.throws(() => validateStoryReferences(badBarrierPoint, world, battle, maps, items), /位置超出地图/);

  const badWorld = new StoryWorldState();
  assert.throws(() => badWorld.apply({
    kind: 'encounter',
    encounter: {
      id: 'bad-enc',
      map: 'arena',
      status: 'active',
      spawns: [{ id: 's1', enemyId: 'boss', x: 32, y: 32 }],
      barriers: [{ id: 'b1', actor: 'fence', x: Number.NaN, y: 32 }],
    },
  }), /剧情遭遇快照无效/);
  assert.throws(() => badWorld.apply({
    kind: 'encounter',
    encounter: {
      id: 'bad-enc-2',
      map: 'arena',
      status: 'active',
      spawns: [{ id: 's1', enemyId: 'boss', x: 32, y: 32 }],
      barriers: [{ id: 'b1', actor: 'fence', characterId: '', x: 32, y: 32 }],
    },
  }), /剧情遭遇快照无效/);

  // Invalid enemyRules: duplicate id, bad map, bad enemyId, dangling condition.
  const dupEnemyRule = structuredClone(base);
  dupEnemyRule.enemyRules!.push({ id: 'er-1', map: 'arena', enemyId: 'boss', condition: { type: 'always', value: true } });
  assert.throws(() => parseCampaign(dupEnemyRule), /重复/);

  const badEnemyRuleMap = structuredClone(parsed);
  badEnemyRuleMap.enemyRules![0]!.map = 'no-such-map';
  assert.throws(() => validateStoryReferences(badEnemyRuleMap, world, battle, maps, items), /地图不存在/);

  const badEnemyRuleEnemy = structuredClone(parsed);
  badEnemyRuleEnemy.enemyRules![0]!.enemyId = 'no-such-enemy';
  assert.throws(() => validateStoryReferences(badEnemyRuleEnemy, world, battle, maps, items), /敌人规则怪物不存在/);

  const badEnemyRuleCond = structuredClone(base);
  badEnemyRuleCond.enemyRules![0]!.condition = { type: 'event', event: 'missing-event', status: 'completed' };
  assert.throws(() => parseCampaign(badEnemyRuleCond), /条件事件不存在/);

  // Invalid entityRules: duplicate id, bad map, bad actor, dangling condition.
  const dupEntityRule = structuredClone(base);
  dupEntityRule.entityRules!.push({ id: 'vr-1', map: 'arena', actor: 'fence', condition: { type: 'always', value: true } });
  assert.throws(() => parseCampaign(dupEntityRule), /重复/);

  const badEntityRuleActor = structuredClone(parsed);
  badEntityRuleActor.entityRules![0]!.actor = 'missing-actor';
  assert.throws(() => validateStoryReferences(badEntityRuleActor, world, battle, maps, items), /实体规则人物不存在/);

  const badEntityRuleCond = structuredClone(base);
  badEntityRuleCond.entityRules![0]!.condition = { type: 'flag', flag: 'missing-flag' };
  assert.throws(() => parseCampaign(badEntityRuleCond), /条件标记没有来源/);

  // Invalid enemyPlacements: missing both activeQuest and condition, dangling condition, invalid rewardItem.
  const noGateEnemy = structuredClone(base);
  noGateEnemy.enemyPlacements = [{ id: 'ep-none', map: 'arena', enemyId: 'boss', x: 64, y: 64 }];
  assert.throws(() => parseCampaign(noGateEnemy), /activeQuest 或 condition/);
  assert.throws(() => validateStoryReferences(noGateEnemy, world, battle, maps, items), /任务敌人缺少激活条件/);

  const badEnemyCond = structuredClone(base);
  badEnemyCond.enemyPlacements = [{ id: 'ep-bad-cond', map: 'arena', enemyId: 'boss', x: 64, y: 64, condition: { type: 'quest', quest: 'no-quest', status: 'active' } }];
  assert.throws(() => parseCampaign(badEnemyCond), /条件任务不存在/);

  const badReward = structuredClone(parsed);
  badReward.enemyPlacements = [{ id: 'ep-bad-reward', map: 'arena', enemyId: 'boss', x: 64, y: 64, activeQuest: 'q-hunt', rewardItem: 'no-item', respawn: false }];
  assert.throws(() => validateStoryItems(badReward, items), /奖励物品不存在/);
  assert.throws(() => validateStoryReferences(badReward, world, battle, maps, items), /任务敌人奖励物品不存在/);
});

test('planMapVisuals preloads encounter barrier actors from activeEncounters and script encounters', async () => {
  const hook = registerHooks({
    resolve(specifier, context, next) {
      return specifier === 'phaser'
        ? { url: 'data:text/javascript,export default {Scene:class{},Physics:{Arcade:{Body:class{}}},BlendModes:{NORMAL:0,ADD:1,MULTIPLY:2,SCREEN:3}}', shortCircuit: true }
        : next(specifier, context);
    },
  });
  const { planMapVisuals } = await import('../src/rendering/map-assets.ts');
  hook.deregister();

  const world = makeWorldIndex(['arena', 'other'], {
    hero: makeActor('hero'),
    'active-barrier': makeActor('active-barrier'),
    'wait-barrier': makeActor('wait-barrier'),
    'cmd-barrier': makeActor('cmd-barrier'),
    'stage-barrier': makeActor('stage-barrier'),
    'other-barrier': makeActor('other-barrier'),
  });
  const campaign = makeCampaign({
    scripts: {
      intro: {
        entry: 'n1',
        nodes: [{
          id: 'n1',
          presentation: [],
          commands: [
            {
              type: 'encounter',
              encounter: {
                id: 'cmd-enc',
                map: 'arena',
                status: 'prepared',
                spawns: [{ id: 's1', enemyId: 'boss', x: 32, y: 32 }],
                barriers: [{ id: 'b-cmd', actor: 'cmd-barrier', x: 16, y: 16 }],
              },
            },
            {
              type: 'world',
              command: {
                kind: 'encounter',
                encounter: {
                  id: 'stage-enc',
                  map: 'other',
                  mapFromStage: true,
                  status: 'prepared',
                  spawns: [{ id: 's1', enemyId: 'boss', x: 32, y: 32 }],
                  barriers: [{ id: 'b-stage', actor: 'stage-barrier', x: 24, y: 24 }],
                },
              },
            },
            {
              type: 'encounter',
              encounter: {
                id: 'other-enc',
                map: 'other',
                status: 'prepared',
                spawns: [{ id: 's1', enemyId: 'boss', x: 32, y: 32 }],
                barriers: [{ id: 'b-other', actor: 'other-barrier', x: 24, y: 24 }],
              },
            },
          ],
          exit: {
            type: 'waitEncounter',
            encounter: {
              id: 'wait-enc',
              map: 'arena',
              status: 'prepared',
              spawns: [{ id: 's1', enemyId: 'boss', x: 32, y: 32 }],
              barriers: [{ id: 'b-wait', actor: 'wait-barrier', x: 48, y: 48 }],
            },
            outcomes: { won: { script: 'intro', node: 'done' } },
          },
        }, { id: 'done', presentation: [], commands: [], exit: { type: 'end' } }],
      },
    },
  });
  const storyWorld = new StoryWorldState();
  storyWorld.apply({
    kind: 'encounter',
    encounter: {
      id: 'active-enc',
      map: 'arena',
      status: 'active',
      spawns: [{ id: 's1', enemyId: 'boss', x: 64, y: 64 }],
      barriers: [{ id: 'b-active', actor: 'active-barrier', x: 64, y: 64 }],
    },
  });
  const plan = planMapVisuals(makeMap('arena'), {
    world,
    campaign,
    battle: makeBattleCatalog(),
    items: makeItemCatalog(),
    wardrobe: { textures: [], attacks: {}, dualWieldAttacks: {}, skillStances: {} },
    drops: makeDrops(),
    springs: makeSprings(),
    statusHud: { assets: {}, buffIcons: {} },
    controlSkin: {},
    storyInterface: { assets: {}, portraits: {}, player: {} },
    storyWorld,
    companions: { definitions: {} },
    hero: { level: 1, classId: 'warrior' },
    playerBase: world.actors['hero']!,
  } as unknown as Parameters<typeof planMapVisuals>[1], { scripts: ['intro'] });

  assert.equal(plan.actorIds.has('active-barrier'), true);
  assert.equal(plan.actorIds.has('wait-barrier'), true);
  assert.equal(plan.actorIds.has('cmd-barrier'), true);
  assert.equal(plan.actorIds.has('stage-barrier'), true);
  assert.equal(plan.actorIds.has('other-barrier'), false);
});

test('enemyRules disabling static enemyId does not suppress campaign.enemyPlacements for the same enemyId, and headless indexes positive spawner events', () => {
  const campaign = makeCampaign({
    scripts: {
      intro: { entry: 'n1', nodes: [{ id: 'n1', presentation: [], commands: [], exit: { type: 'end' } }] },
      unlock: { entry: 'n1', nodes: [{ id: 'n1', presentation: [], commands: [], exit: { type: 'end' } }] },
      clear: { entry: 'n1', nodes: [{ id: 'n1', presentation: [], commands: [], exit: { type: 'end' } }] },
    },
    events: [
      { id: 'ev-unlock', source: 'event', map: 'arena', script: 'unlock' },
      { id: 'ev-clear', source: 'event', map: 'arena', script: 'clear' },
    ],
    enemyRules: [
      {
        id: 'rule-disable-static-wolf',
        map: 'arena',
        enemyId: 'wolf',
        condition: { type: 'not', condition: { type: 'event', event: 'ev-unlock', status: 'completed' } },
      },
      {
        id: 'rule-enable-boss',
        map: 'arena',
        enemyId: 'boss',
        condition: { type: 'event', event: 'ev-unlock', status: 'completed' },
      },
    ],
    enemyPlacements: [
      {
        id: 'placed-wolf',
        map: 'arena',
        enemyId: 'wolf',
        x: 200,
        y: 160,
        condition: {
          type: 'all',
          conditions: [
            { type: 'event', event: 'ev-unlock', status: 'completed' },
            { type: 'not', condition: { type: 'event', event: 'ev-clear', status: 'completed' } },
          ],
        },
      },
    ],
  });
  const map = makeMap('arena', {
    enemySpawns: [{ id: 'static-wolf-1', enemyId: 'wolf', x: 64, y: 64 }],
  });
  const session = new Session(campaign);
  const roster = new WorldEnemyRoster(session, map, campaign.enemyPlacements!);

  assert.deepEqual(roster.enemies.map(e => e.key), ['static-wolf-1'], 'before ev-unlock only static wolf is active');

  // After ev-unlock: static wolf is disabled by enemyRules, but placed-wolf for the SAME enemyId spawns!
  session.adoptRuntime({ ...session.runtimeState, completedEvents: ['ev-unlock'] });
  roster.refresh();
  assert.equal(session.isEnemyAvailable('arena', 'wolf'), false);
  assert.deepEqual(roster.enemies.map(e => e.key), ['placed-wolf'], 'campaign.enemyPlacements must not be suppressed by static enemyRules');

  // After ev-clear: placed-wolf despawns cleanly.
  session.adoptRuntime({ ...session.runtimeState, completedEvents: ['ev-unlock', 'ev-clear'] });
  roster.refresh();
  assert.deepEqual(roster.enemies.map(e => e.key), []);

  // Headless indexes positive spawner events from enemyPlacements & enemyRules while ignoring negated clearing events.
  const indexes = buildHeadlessIndexes({ campaign, maps: new Map([['arena', map]]), drops: makeDrops() });
  assert.deepEqual(indexes.eventsSpawningEnemy.get('wolf')?.map(e => e.id), ['ev-unlock']);
  assert.deepEqual(indexes.eventsSpawningEnemy.get('boss')?.map(e => e.id), ['ev-unlock']);
});

test('Wave 4A prerequisites: semantic commit projection, active registered isStoryPlaced, visible phase findSceneActor, and declarative placement indexing', async () => {
  const campaign = makeCampaign({
    quests: [
      {
        id: 'q-deliver',
        title: 'q-deliver',
        description: '',
        guidance: { available: '', active: '' },
        progressText: '',
        completeText: '',
        delivery: 'guard',
        deliveryCharacterId: 'npc-55',
        goals: [],
        availableWhen: { type: 'always', value: true },
        completion: 'talk',
        places: { ready: { type: 'fixed', map: 'arena', x: 100, y: 100, source: 'test' } },
      },
    ],
    placements: [
      {
        id: 'npc-55--p1',
        map: 'town',
        actor: 'guard',
        characterId: 'npc-55',
        x: 64,
        y: 64,
        facing: 'east',
        authority: 'registered',
        condition: {
          type: 'all',
          conditions: [
            { type: 'event', event: 'ev-place', status: 'completed' },
            { type: 'not', condition: { type: 'event', event: 'ev-clear', status: 'completed' } },
          ],
        },
      },
    ],
    scripts: {
      intro: { entry: 'n1', nodes: [{ id: 'n1', presentation: [], commands: [], exit: { type: 'end' } }] },
      place: { entry: 'n1', nodes: [{ id: 'n1', presentation: [], commands: [], exit: { type: 'end' } }] },
      clear: { entry: 'n1', nodes: [{ id: 'n1', presentation: [], commands: [], exit: { type: 'end' } }] },
    },
    events: [
      { id: 'ev-place', source: 'map-entry', map: 'arena', script: 'place' },
      { id: 'ev-clear', source: 'event', map: 'arena', script: 'clear' },
    ],
  });

  // P4-1: completing a semantic-only event with 0 world commands still triggers world projection.
  const session = new Session(campaign);
  let projections = 0;
  const director = new StoryDirector(
    campaign,
    session,
    { async dialogue() {}, async choice(_p, o) { return o[0]!; }, async questPopup() {}, closeDialogue() {}, skipDialogue() {} },
    () => {},
    undefined,
    { capture: () => undefined, restore: async () => {}, project: async () => { projections++; }, checkpoint: () => {} },
  );
  await director.enterMap('arena');
  await director.whenIdle();
  assert.equal(session.runtimeState.completedEvents.includes('ev-place'), true);
  assert.ok(projections >= 1, 'completing semantic-only event must schedule world projection');
  director.dispose();

  // P4-2: active registered campaign.placement bypasses places.ready map gate without world:place.
  assert.equal(session.accept('q-deliver'), true);
  assert.equal(session.status('q-deliver'), 'ready');
  assert.equal(session.marker('guard', 'npc-55', 'npc-55--p1', 'town'), 'ready',
    'active registered placement should bypass places.ready map gate');
  session.adoptRuntime({ ...session.runtimeState, completedEvents: ['ev-place', 'ev-clear'] });
  assert.equal(session.marker('guard', 'npc-55', 'npc-55--p1', 'town'), null,
    'inactive registered placement must no longer bypass places.ready map gate');

  // P4-3: findSceneActor resolves multiple same-map registered phase placements via sole visible actor.
  const phaseScene: SceneSnapshot = {
    map: 'town',
    actors: [
      { id: 'entity:npc-55--p1', ref: { source: 'world', map: 'town', entityId: 'npc-55--p1' }, actor: 'guard', characterId: 'npc-55', authority: 'registered', x: 64, y: 64, facing: 'south', visible: false },
      { id: 'entity:npc-55--p2', ref: { source: 'world', map: 'town', entityId: 'npc-55--p2' }, actor: 'guard', characterId: 'npc-55', authority: 'registered', x: 160, y: 160, facing: 'south', visible: true },
    ],
  };
  const found = findSceneActor(phaseScene, { id: 'guard', actor: 'guard', binding: 'world', characterId: 'npc-55', x: 2048, y: 2048, facing: 'south', visible: true, unpositioned: true });
  assert.equal(found?.id, 'entity:npc-55--p2');

  // P4-4: buildHeadlessIndexes and placementMapsOfEvent discover declarative placement events and exclude negated clearers.
  const arenaMap = makeMap('arena');
  const townMap = makeMap('town');
  const indexes = buildHeadlessIndexes({ campaign, maps: new Map([['arena', arenaMap], ['town', townMap]]), drops: makeDrops() });
  assert.deepEqual(indexes.eventsPlacingCharacter.get('npc-55')?.map(e => e.id), ['ev-place']);
  assert.deepEqual(placementMapsOfEvent(campaign, campaign.events[0]!).sort(), ['arena', 'town']);
  assert.deepEqual(placementMapsOfEvent(campaign, campaign.events[1]!), ['arena']);
});

test('validateDeclarativeWorldContract passes on official campaign.json and rejects reintroduced imperative world commands or quest-npc-located flags', () => {
  const official = parseCampaign(JSON.parse(fs.readFileSync(new URL('../public/content/campaign.json', import.meta.url), 'utf8')));
  assert.doesNotThrow(() => validateDeclarativeWorldContract(official));

  const bannedCommands = [
    { type: 'world' as const, command: { kind: 'place' as const, entity: { id: 'p1', map: 'arena', actor: 'npc', x: 16, y: 16 } } },
    { type: 'world' as const, command: { kind: 'remove' as const, id: 'p1' } },
    { type: 'world' as const, command: { kind: 'hide' as const, id: 'p1' } },
    { type: 'world' as const, command: { kind: 'show' as const, id: 'p1' } },
    { type: 'world' as const, command: { kind: 'remove-character' as const, map: 'arena', characterId: 'npc-1', all: false } },
    { type: 'world' as const, command: { kind: 'actor-visibility' as const, map: 'arena', actor: 'npc', visible: false } },
    { type: 'world' as const, command: { kind: 'enemy-location' as const, enemyId: 'wolf', location: { map: 'arena', x: 16, y: 16 } } },
    { type: 'world' as const, command: { kind: 'enemy-availability' as const, map: 'arena', enemyId: 'wolf', available: false } },
    { type: 'flag' as const, flag: 'quest-npc-located-npc-1', value: true },
  ];
  for (const cmd of bannedCommands) {
    const bad = makeCampaign({
      scripts: { intro: { entry: 'n1', nodes: [{ id: 'n1', presentation: [], commands: [cmd], exit: { type: 'end' } }] } },
    });
    assert.throws(() => validateDeclarativeWorldContract(bad), /声明式世界契约违规/);
  }
  const badPlacement = makeCampaign({
    placements: [{
      id: 'legacy-p', map: 'arena', actor: 'guard', x: 32, y: 32, authority: 'registered',
      condition: { type: 'flag', flag: 'quest-npc-located-npc-99', value: true },
    }],
  });
  assert.throws(() => validateDeclarativeWorldContract(badPlacement), /旧定位标记/);

  const badPlacementId = makeCampaign({
    placements: [{
      id: 'quest-npc-located-npc-99', map: 'arena', actor: 'guard', x: 32, y: 32, authority: 'registered',
      condition: { type: 'always', value: true },
    }],
  });
  assert.throws(() => validateDeclarativeWorldContract(badPlacementId), /旧定位标识前缀/);

  const badCastWorldId = makeCampaign({
    scripts: {
      intro: {
        entry: 'n1',
        nodes: [{
          id: 'n1',
          presentation: [{
            type: 'stage', map: 'arena', x: 16, y: 16, facing: 'south', playerVisible: true,
            cast: [{ id: 'g', actor: 'guard', binding: 'world', worldEntityId: 'quest-npc-located-npc-99', x: 32, y: 32, facing: 'south', visible: true }],
          }],
          commands: [],
          exit: { type: 'end' },
        }],
      },
    },
  });
  assert.throws(() => validateDeclarativeWorldContract(badCastWorldId), /旧定位标识前缀/);
});

test('official east-kamuran enemyRule disables native enemy-arnen-guard-2 spawns without suppressing story-located enemyPlacement', () => {
  const official = parseCampaign(JSON.parse(fs.readFileSync(new URL('../public/content/campaign.json', import.meta.url), 'utf8')));
  const map = JSON.parse(fs.readFileSync(new URL('../public/content/maps/east-kamuran-b52d2b0e.json', import.meta.url), 'utf8')) as WorldMap;
  const mapPlacements = (official.enemyPlacements ?? []).filter(entry => entry.map === map.id);
  const session = new Session(official);
  const roster = new WorldEnemyRoster(session, map, mapPlacements, undefined, () => 0.99);
  const guard2Keys = () => {
    roster.refresh();
    return roster.enemies.filter(entry => entry.enemyId === 'enemy-arnen-guard-2').map(entry => entry.key).sort();
  };

  // Phase 1 (before event-71): all 4 native spawns active, story placement inactive.
  assert.deepEqual(guard2Keys(), [
    'east-kamuran-b52d2b0e-spawn-003',
    'east-kamuran-b52d2b0e-spawn-007',
    'east-kamuran-b52d2b0e-spawn-008',
    'east-kamuran-b52d2b0e-spawn-009',
  ]);

  // Phase 2 (after event-71 & event-72, before event-81): enemyRule suppresses native spawns,
  // while rawMapSpawnIds gating keeps story-located-enemy-arnen-guard-2 active at (488, 392).
  session.runtimeState = { ...session.runtimeState, completedEvents: ['event-71', 'event-72'] };
  assert.equal(session.isEnemyAvailable(map.id, 'enemy-arnen-guard-2'), false);
  assert.deepEqual(guard2Keys(), ['story-located-enemy-arnen-guard-2']);

  // Phase 3 (after event-81): enemyRule re-enables native spawns and story placement turns off.
  session.runtimeState = { ...session.runtimeState, completedEvents: ['event-71', 'event-72', 'event-81'] };
  assert.equal(session.isEnemyAvailable(map.id, 'enemy-arnen-guard-2'), true);
  assert.deepEqual(guard2Keys(), [
    'east-kamuran-b52d2b0e-spawn-003',
    'east-kamuran-b52d2b0e-spawn-007',
    'east-kamuran-b52d2b0e-spawn-008',
    'east-kamuran-b52d2b0e-spawn-009',
  ]);
});
