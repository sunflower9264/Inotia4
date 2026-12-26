import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import type { Campaign } from '../src/domain/campaign.ts';
import type { WorldIndex, WorldMap } from '../src/domain/content.ts';
import type { WardrobeCatalog } from '../src/domain/wardrobe.ts';
import {
  parseBattle,
  parseCampaign,
  parseItemCatalog,
  parseMap,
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
  const actorDef = world.actors.kiyan;
  const npcDef = world.actors.darius;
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
    ground: 'assets/maps/shadow-camp-ground.png',
    canopy: 'assets/maps/shadow-camp-canopy.png',
    features: [],
    exits: [],
    entities,
  });

  const allMaps = new Map<string, WorldMap>([
    ['start-map', makeMap('start-map', [])],
    ['fixed-place-map', makeMap('fixed-place-map', [{ id: 'ent-fixed', actor: 'darius', characterId: 'npc-fixed', x: 48, y: 48 }])],
    ['alt-place-map', makeMap('alt-place-map', [{ id: 'ent-alt', actor: 'darius', characterId: 'npc-alt', x: 48, y: 48 }])],
    ['event-place-map', makeMap('event-place-map', [{ id: 'ent-event', actor: 'darius', characterId: 'npc-event', x: 48, y: 48 }])],
    ['unreferenced-map', makeMap('unreferenced-map', [{ id: 'ent-hidden', actor: 'darius', characterId: 'npc-hidden', x: 48, y: 48 }])],
  ]);

  const synthWorld: WorldIndex = {
    version: 1,
    maps: [...allMaps.keys()].map(id => ({ id, name: id, file: `content/maps/${id}.json` })),
    actors: { kiyan: actorDef, darius: npcDef },
    portraits: world.portraits,
    props: [],
  };

  const synthCampaign: Campaign = {
    version: 2,
    contentVersion: 1,
    start: { map: 'start-map', x: 32, y: 32, actor: 'kiyan', facing: 'south', script: 'event-start' },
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
      giver: 'darius',
      giverCharacterId: 'npc-fixed',
      delivery: 'darius',
      deliveryCharacterId: 'npc-fixed',
      places: {
        available: { type: 'fixed', map: 'fixed-place-map', x: 48, y: 48, source: 'quest-giver' },
        active: { type: 'alternatives', spots: [{ map: 'alt-place-map', x: 48, y: 48, source: 'quest-goal' }] },
        ready: { type: 'fixed', map: 'fixed-place-map', x: 48, y: 48, source: 'quest-delivery' },
      },
      guidance: { available: '接取', active: '目标' },
      goals: [{ id: 'g-talk', kind: 'talk', target: 'darius', characterId: 'npc-alt', quantity: 1 }],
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
        near: 'darius',
        nearCharacterId: 'npc-event',
        place: { type: 'fixed', map: 'event-place-map', x: 48, y: 48, source: 'near-event' },
        questIds: [],
        storyQuestIds: [],
        storyRole: 'world',
      },
    ],
  };

  return { synthWorld, synthCampaign, allMaps };
}

test('浏览器 ?gm / 开发模式仅加载 storyReferenceMaps 子集时通过正式 422 任务剧情引用与演出校验', () => {
  assert.equal(campaign.quests.length, 422);
  const referenceMapIds = storyReferenceMaps(campaign);
  assert.ok(referenceMapIds.size < world.maps.length, 'storyReferenceMaps 应仅加载剧情相关地图子集');

  for (const mapId of [
    'maze-of-death-3-9ec0d0d0',
    'ronarck-canyon-1-ae9578a7',
    'deponin-dealers-union-d78b718f',
    'blackhoods-prison-1edb468e',
    'eldorn-forest-1-2ed30fcf',
    'eternal-forest-2-a10ecefa',
  ]) {
    assert.ok(referenceMapIds.has(mapId), `storyReferenceMaps 缺少任务地点地图：${mapId}`);
  }

  const storyMaps = loadMapSubset(referenceMapIds);
  assert.doesNotThrow(() => validateStoryReferences(campaign, world, battle, storyMaps, items));
  assert.doesNotThrow(() => validateStoryPerformance(world, campaign, storyMaps, audio));

  const withoutQuestPlaces = structuredClone(campaign);
  for (const quest of withoutQuestPlaces.quests) delete quest.places;
  const subsetWithoutQuestPlaces = new Map(
    [...storyReferenceMaps(withoutQuestPlaces)].map(id => [id, storyMaps.get(id)!]),
  );
  assert.equal(subsetWithoutQuestPlaces.has('maze-of-death-3-9ec0d0d0'), false);
  assert.throws(
    () => validateStoryReferences(withoutQuestPlaces, world, battle, subsetWithoutQuestPlaces, items),
    /任务目标人物身份不存在 npc-432/,
  );
});

test('规则单测：storyReferenceMaps 覆盖 quest.places（fixed/alternatives）与 event.place 且拒绝缺失人物或地图', () => {
  const { synthWorld, synthCampaign, allMaps } = syntheticPlaceFixture();
  const refIds = storyReferenceMaps(synthCampaign);
  assert.deepEqual(
    [...refIds].sort(),
    ['alt-place-map', 'event-place-map', 'fixed-place-map', 'start-map'],
  );

  const subsetMaps = new Map([...refIds].map(id => [id, allMaps.get(id)!]));
  assert.doesNotThrow(() => validateStoryReferences(synthCampaign, synthWorld, battle, subsetMaps, items));

  const missingGoalChar = structuredClone(synthCampaign);
  missingGoalChar.quests[0]!.goals[0]!.characterId = 'npc-missing';
  assert.throws(
    () => validateStoryReferences(missingGoalChar, synthWorld, battle, subsetMaps, items),
    /任务目标人物身份不存在 npc-missing/,
  );

  const missingGiverChar = structuredClone(synthCampaign);
  missingGiverChar.quests[0]!.giverCharacterId = 'npc-missing-giver';
  assert.throws(
    () => validateStoryReferences(missingGiverChar, synthWorld, battle, subsetMaps, items),
    /任务发布人物身份不存在 npc-missing-giver/,
  );

  const missingPlaceMap = structuredClone(synthCampaign);
  missingPlaceMap.quests[0]!.places!.active = {
    type: 'alternatives',
    spots: [{ map: 'missing-place-map', x: 16, y: 16, source: 'test' }],
  };
  assert.ok(storyReferenceMaps(missingPlaceMap).has('missing-place-map'));
  assert.throws(
    () => validateStoryReferences(missingPlaceMap, synthWorld, battle, subsetMaps, items),
    /地图不存在 missing-place-map/,
  );

  const missingEventPlaceMap = structuredClone(synthCampaign);
  missingEventPlaceMap.events[1]!.place = { type: 'fixed', map: 'missing-event-map', x: 16, y: 16, source: 'test' };
  assert.ok(storyReferenceMaps(missingEventPlaceMap).has('missing-event-map'));
  assert.throws(
    () => validateStoryReferences(missingEventPlaceMap, synthWorld, battle, subsetMaps, items),
    /地图不存在 missing-event-map/,
  );
});

test('validateStoryReferences 与 validateContentRelations 在传入全量地图时也执行 storyReferenceMaps 子集门禁', () => {
  const { synthWorld, synthCampaign, allMaps } = syntheticPlaceFixture();
  const synthAudio: AudioCatalog = {
    ...audio,
    maps: Object.fromEntries(synthWorld.maps.map(ref => [ref.id, { music: null, ambience: null }])),
  };
  const emptyWardrobe: WardrobeCatalog = {
    attacks: {},
    skills: {},
    skillStances: {},
    textures: [],
    sprites: {},
    variants: {},
    defaults: {},
    equipment: {},
    poses: {},
    stances: {},
  };

  const drifted = structuredClone(synthCampaign);
  drifted.quests[0]!.goals[0]!.characterId = 'npc-hidden';
  assert.equal(storyReferenceMaps(drifted).has('unreferenced-map'), false);

  assert.throws(
    () => validateStoryReferences(drifted, synthWorld, battle, allMaps, items),
    /任务目标人物身份不存在 npc-hidden/,
  );
  assert.throws(
    () => validateContentRelations({
      world: synthWorld,
      battle,
      campaign: drifted,
      items,
      wardrobe: emptyWardrobe,
      audio: synthAudio,
      maps: allMaps,
    }),
    /任务目标人物身份不存在 npc-hidden/,
  );
});
