import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import type { BattleCatalog } from '../src/domain/battle.ts';
import type { Campaign } from '../src/domain/campaign.ts';
import type { WorldIndex, WorldMap } from '../src/domain/content.ts';
import {
  parseBattle,
  parseCampaign,
  parseItemCatalog,
  parseMap,
  parseWardrobe,
  parseWorld,
} from '../src/application/content-validation.ts';
import { validateContentRelations } from '../src/application/content-relations.ts';
import type { AudioCatalog } from '../src/application/game-audio.ts';
import { validateStoryPerformance } from '../src/application/story-performance-validation.ts';
import { storyReferenceMaps, validateStoryReferences } from '../src/application/story-reference-validation.ts';

const PUBLIC_ROOT = fileURLToPath(new URL('../public/', import.meta.url));
const readPublicJson = <T>(file: string): T =>
  JSON.parse(fs.readFileSync(path.join(PUBLIC_ROOT, file), 'utf8')) as T;

const world = parseWorld(readPublicJson('content/world.json'));
const battle = parseBattle(readPublicJson('content/battle.json'));
const campaign = parseCampaign(readPublicJson('content/campaign.json'));
const items = parseItemCatalog(readPublicJson('content/items.json'));
const wardrobe = parseWardrobe(readPublicJson('content/wardrobe.json'));
const audio = readPublicJson<AudioCatalog>('content/audio.json');

function loadMapSubset(ids: Iterable<string>): Map<string, WorldMap> {
  const byId = new Map(world.maps.map(ref => [ref.id, ref]));
  const result = new Map<string, WorldMap>();
  for (const id of ids) {
    const reference = byId.get(id);
    assert.ok(reference, `剧情引用地图在 world.json 中不存在：${id}`);
    result.set(id, parseMap(readPublicJson(reference.file)));
  }
  return result;
}

function syntheticPlaceFixture() {
  const heroDef = world.actors.hero;
  const npcDef = world.actors['npc-guide'];
  assert.ok(heroDef && npcDef);
  const makeMap = (id: string, entities: WorldMap['entities']): WorldMap => ({
    climate: 'sheltered',
    id,
    name: id,
    width: 160,
    height: 160,
    tileSize: 16,
    columns: 10,
    rows: 10,
    blocked: Array<boolean>(100).fill(false),
    ground: `assets/maps/${id}-ground.png`,
    canopy: `assets/maps/${id}-canopy.png`,
    features: [],
    exits: [],
    entities,
  });

  const allMaps = new Map<string, WorldMap>([
    ['start-map', makeMap('start-map', [])],
    ['fixed-place-map', makeMap('fixed-place-map', [{ id: 'ent-fixed', actor: 'npc-guide', characterId: 'npc-fixed', x: 48, y: 48 }])],
    ['alt-place-map', makeMap('alt-place-map', [{ id: 'ent-alt', actor: 'npc-guide', characterId: 'npc-alt', x: 48, y: 48 }])],
    ['event-place-map', makeMap('event-place-map', [{ id: 'ent-event', actor: 'npc-guide', characterId: 'npc-event', x: 48, y: 48 }])],
    ['unreferenced-map', makeMap('unreferenced-map', [{ id: 'ent-hidden', actor: 'npc-guide', characterId: 'npc-hidden', x: 48, y: 48 }])],
  ]);

  const synthWorld: WorldIndex = {
    version: 1,
    maps: [...allMaps.keys()].map(id => ({ id, name: id, file: `content/maps/${id}.json` })),
    actors: { hero: heroDef, 'npc-guide': npcDef },
    portraits: world.portraits,
    props: [],
  };

  const synthBattle: BattleCatalog = {
    classes: [],
    skills: {},
    basicAttacks: {},
    enemies: [],
    effects: {},
  } as unknown as BattleCatalog;

  const synthCampaign: Campaign = {
    version: 2,
    contentVersion: 1,
    start: { map: 'start-map', x: 32, y: 32, actor: 'hero', facing: 'south', script: 'event-start' },
    scripts: {
      'event-start': {
        owner: { kind: 'event', event: 'ev-start' },
        entry: 'n1',
        nodes: [{ id: 'n1', presentation: [], commands: [], exit: { type: 'end' } }],
      },
      'event-near': {
        owner: { kind: 'event', event: 'ev-near' },
        entry: 'n1',
        nodes: [{ id: 'n1', presentation: [], commands: [], exit: { type: 'end' } }],
      },
    },
    questGroups: [{ id: 'g1', title: '测试组', kind: 'side', questIds: ['q-place'] }],
    quests: [{
      id: 'q-place',
      groupId: 'g1',
      eventIds: [],
      storyEventIds: [],
      nextQuestIds: [],
      title: '地点测试任务',
      description: '测试',
      giver: 'npc-guide',
      giverCharacterId: 'npc-fixed',
      delivery: 'npc-guide',
      deliveryCharacterId: 'npc-fixed',
      places: {
        available: { type: 'fixed', map: 'fixed-place-map', x: 48, y: 48, source: 'quest-giver' },
        active: { type: 'alternatives', spots: [{ map: 'alt-place-map', x: 48, y: 48, source: 'quest-goal' }] },
        ready: { type: 'fixed', map: 'fixed-place-map', x: 48, y: 48, source: 'quest-delivery' },
      },
      guidance: { available: '接取', active: '目标' },
      goals: [{ id: 'g-talk', kind: 'talk', target: 'npc-guide', characterId: 'npc-alt', quantity: 1 }],
      completion: 'all',
      progressText: '进行中',
      completeText: '完成',
    }],
    placements: [],
    events: [
      { id: 'ev-start', source: 'start', script: 'event-start', questIds: [], storyQuestIds: [], storyRole: 'world' },
      {
        id: 'ev-near',
        source: 'near',
        script: 'event-near',
        near: 'npc-guide',
        nearCharacterId: 'npc-event',
        place: { type: 'fixed', map: 'event-place-map', x: 48, y: 48, source: 'near-event' },
        questIds: [],
        storyQuestIds: [],
        storyRole: 'world',
      },
    ],
  };

  return { synthWorld, synthBattle, synthCampaign, allMaps };
}

test('starter kit passes storyReferenceMaps subset validation and includes quest.places maps', () => {
  const referenceMapIds = storyReferenceMaps(campaign);
  assert.ok(referenceMapIds.has('starter-town'));
  assert.ok(referenceMapIds.has('starter-field'));

  const storyMaps = loadMapSubset(referenceMapIds);
  assert.doesNotThrow(() => validateStoryReferences(campaign, world, battle, storyMaps, items));
  assert.doesNotThrow(() => validateStoryPerformance(world, campaign, storyMaps, audio));

  const allMaps = loadMapSubset(world.maps.map(ref => ref.id));
  assert.doesNotThrow(() => validateContentRelations({ world, battle, campaign, items, wardrobe, audio, maps: allMaps }));
});

test('storyReferenceMaps collects quest.places (fixed and alternatives) and event.place while rejecting missing characters or maps', () => {
  const { synthWorld, synthBattle, synthCampaign, allMaps } = syntheticPlaceFixture();
  const refIds = storyReferenceMaps(synthCampaign);
  assert.deepEqual(
    [...refIds].sort(),
    ['alt-place-map', 'event-place-map', 'fixed-place-map', 'start-map'],
  );

  const subsetMaps = new Map([...refIds].map(id => [id, allMaps.get(id)!]));
  assert.doesNotThrow(() => validateStoryReferences(synthCampaign, synthWorld, synthBattle, subsetMaps, items));

  const missingGoalChar = structuredClone(synthCampaign);
  missingGoalChar.quests[0]!.goals[0]!.characterId = 'npc-missing';
  assert.throws(
    () => validateStoryReferences(missingGoalChar, synthWorld, synthBattle, subsetMaps, items),
    /任务目标人物身份不存在 npc-missing/,
  );

  const missingGiverChar = structuredClone(synthCampaign);
  missingGiverChar.quests[0]!.giverCharacterId = 'npc-missing-giver';
  assert.throws(
    () => validateStoryReferences(missingGiverChar, synthWorld, synthBattle, subsetMaps, items),
    /任务发布人物身份不存在 npc-missing-giver/,
  );

  const missingPlaceMap = structuredClone(synthCampaign);
  missingPlaceMap.quests[0]!.places!.active = {
    type: 'alternatives',
    spots: [{ map: 'missing-place-map', x: 16, y: 16, source: 'test' }],
  };
  assert.ok(storyReferenceMaps(missingPlaceMap).has('missing-place-map'));
  assert.throws(
    () => validateStoryReferences(missingPlaceMap, synthWorld, synthBattle, subsetMaps, items),
    /地图不存在 missing-place-map/,
  );

  const missingEventPlaceMap = structuredClone(synthCampaign);
  missingEventPlaceMap.events[1]!.place = { type: 'fixed', map: 'missing-event-map', x: 16, y: 16, source: 'test' };
  assert.ok(storyReferenceMaps(missingEventPlaceMap).has('missing-event-map'));
  assert.throws(
    () => validateStoryReferences(missingEventPlaceMap, synthWorld, synthBattle, subsetMaps, items),
    /地图不存在 missing-event-map/,
  );
});

test('validateContentRelations enforces storyReferenceMaps subset parity even when given all maps', () => {
  const allMaps = loadMapSubset(world.maps.map(ref => ref.id));
  const fieldMap = structuredClone(allMaps.get('starter-field')!);
  fieldMap.entities.push({
    id: 'ent-field-guide',
    actor: 'npc-guide',
    characterId: 'npc-field-guide',
    x: 264,
    y: 240,
  });
  const mapsWithFieldNpc = new Map(allMaps);
  mapsWithFieldNpc.set('starter-field', fieldMap);

  const withPlace = structuredClone(campaign);
  withPlace.quests[0]!.goals.push({
    id: 'talk-field-guide',
    kind: 'talk',
    target: 'npc-guide',
    characterId: 'npc-field-guide',
    quantity: 1,
    label: '郊野向导',
  });
  assert.doesNotThrow(() =>
    validateContentRelations({ world, battle, campaign: withPlace, items, wardrobe, audio, maps: mapsWithFieldNpc }),
  );

  const withoutPlaces = structuredClone(withPlace);
  delete withoutPlaces.quests[0]!.places;
  assert.equal(storyReferenceMaps(withoutPlaces).has('starter-field'), false);
  assert.throws(
    () => validateStoryReferences(withoutPlaces, world, battle, mapsWithFieldNpc, items),
    /任务目标人物身份不存在 npc-field-guide/,
  );
  assert.throws(
    () => validateContentRelations({ world, battle, campaign: withoutPlaces, items, wardrobe, audio, maps: mapsWithFieldNpc }),
    /任务目标人物身份不存在 npc-field-guide/,
  );
});
