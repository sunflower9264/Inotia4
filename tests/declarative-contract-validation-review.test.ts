import assert from 'node:assert/strict';
import test from 'node:test';
import type { Campaign } from '../src/domain/campaign.ts';
import type { WorldIndex, WorldMap } from '../src/domain/content.ts';
import type { BattleCatalog } from '../src/domain/battle.ts';
import type { ItemCatalog } from '../src/domain/items.ts';
import { parseCampaign, parseMap } from '../src/application/content-validation.ts';
import { validateDeclarativeWorldContract, validateStoryReferences } from '../src/application/story-reference-validation.ts';

function makeMap(id: string, entities: WorldMap['entities'] = []): WorldMap {
  return {
    id,
    name: id,
    width: 160,
    height: 160,
    tileSize: 16,
    columns: 10,
    rows: 10,
    blocked: new Array(100).fill(false),
    ground: `assets/${id}-ground.png`,
    canopy: `assets/${id}-canopy.png`,
    features: [],
    entities,
    exits: [],
  };
}

function fixture() {
  const mapA = makeMap('map-a', [{ id: 'static-a', actor: 'guard', characterId: 'npc-a', x: 32, y: 32 }]);
  const mapB = makeMap('map-b');
  const world = {
    version: 1,
    maps: [
      { id: 'map-a', name: 'A', file: 'content/maps/map-a.json' },
      { id: 'map-b', name: 'B', file: 'content/maps/map-b.json' },
    ],
    actors: {
      hero: { id: 'hero', name: 'Hero' },
      guard: { id: 'guard', name: 'Guard' },
      boulder: { id: 'boulder', name: 'Boulder' },
    },
    portraits: {},
    props: [],
  } as unknown as WorldIndex;
  const battle = { enemies: [{ id: 'slime', name: 'Slime' }] } as unknown as BattleCatalog;
  const items = { items: {} } as unknown as ItemCatalog;
  const maps = new Map<string, WorldMap>([['map-a', mapA], ['map-b', mapB]]);
  const campaign: Campaign = {
    version: 2,
    contentVersion: 1,
    start: { map: 'map-a', x: 32, y: 32, actor: 'hero', facing: 'south', script: 'event-intro' },
    scripts: {
      'event-intro': {
        owner: { kind: 'event', event: 'intro' },
        entry: 'n1',
        nodes: [{ id: 'n1', presentation: [], commands: [], exit: { type: 'end' } }],
      },
    },
    questGroups: [],
    quests: [],
    placements: [],
    events: [{ id: 'intro', source: 'event', script: 'event-intro', questIds: [], storyQuestIds: [], storyRole: 'world' }],
  };
  return { campaign, world, battle, maps, items };
}

test('validateDeclarativeWorldContract rejects every banned command in call, branch, choice, and entry node shapes', () => {
  const banned = [
    { kind: 'place', mapFromStage: false, entity: { id: 'p1', map: 'map-a', actor: 'guard', x: 16, y: 16 } },
    { kind: 'remove', id: 'p1' },
    { kind: 'hide', id: 'p1' },
    { kind: 'show', id: 'p1' },
    { kind: 'remove-character', characterId: 'npc-a', map: 'map-a', all: false },
    { kind: 'actor-visibility', map: 'map-a', actor: 'guard', visible: false },
    { kind: 'enemy-location', enemyId: 'slime', location: { map: 'map-a', x: 16, y: 16 } },
    { kind: 'enemy-availability', map: 'map-a', enemyId: 'slime', available: false },
  ] as const;
  for (const command of banned) {
    const { campaign } = fixture();
    campaign.scripts.walk = {
      entry: 'entry',
      nodes: [
        {
          id: 'entry', presentation: [], commands: [],
          exit: { type: 'call', target: { script: 'walk', node: 'called' }, then: { script: 'walk', node: 'branch' } },
        },
        {
          id: 'called', presentation: [], commands: [{ type: 'world', command }], exit: { type: 'end' },
        },
        {
          id: 'branch', presentation: [], commands: [],
          exit: {
            type: 'branch', condition: { type: 'always', value: true },
            then: { script: 'walk', node: 'chosen' }, otherwise: { script: 'walk', node: 'done' },
          },
        },
        {
          id: 'chosen', presentation: [], commands: [],
          exit: { type: 'choice', choice: 'pick', cases: { yes: { script: 'walk', node: 'done' } } },
        },
        {
          id: 'done', presentation: [], commands: [{ type: 'world', command }], exit: { type: 'end' },
        },
      ],
    };
    assert.throws(() => validateDeclarativeWorldContract(campaign), /声明式世界契约违规/, command.kind);
  }
});

test('validateDeclarativeWorldContract rejects legacy quest-npc-located ids in markers, placements, nested parallel cast/appear bindings, and rule conditions', () => {
  const legacyFlag = { type: 'flag', flag: 'quest-npc-located-npc-9', value: true } as const;
  const { campaign } = fixture();
  campaign.scripts.walk = {
    entry: 'branch',
    nodes: [
      {
        id: 'branch', presentation: [], commands: [],
        exit: {
          type: 'branch', condition: { type: 'all', conditions: [{ type: 'not', condition: legacyFlag }] },
          then: { script: 'walk', node: 'done' }, otherwise: { script: 'walk', node: 'done' },
        },
      },
      { id: 'done', presentation: [], commands: [], exit: { type: 'end' } },
    ],
  };
  assert.throws(() => validateDeclarativeWorldContract(campaign), /旧定位标记/);

  const cast = fixture().campaign;
  cast.scripts.walk = {
    entry: 'n1',
    nodes: [{
      id: 'n1',
      presentation: [{
        type: 'parallel', actions: [{
          type: 'stage', map: 'map-a', x: 16, y: 16, facing: 'south', playerVisible: true,
          cast: [{ id: 'g', actor: 'guard', binding: 'world', worldEntityId: 'quest-npc-located-npc-9', x: 16, y: 16, facing: 'south', visible: true }],
        }],
      }],
      commands: [], exit: { type: 'end' },
    }],
  };
  assert.throws(() => validateDeclarativeWorldContract(cast), /旧定位标识前缀/);

  const appearance = fixture().campaign;
  appearance.scripts['event-intro'].nodes[0]!.presentation = [{
    type: 'parallel',
    actions: [{ type: 'appear', target: 'guard', x: 16, y: 16, facing: 'south', worldEntityId: 'quest-npc-located-npc-9' }],
  }];
  assert.throws(() => validateDeclarativeWorldContract(appearance), /旧定位标识前缀/);

  for (const mutate of [
    (value: Campaign) => { value.placements = [{ id: 'p1', map: 'map-a', actor: 'guard', x: 16, y: 16, condition: legacyFlag }]; },
    (value: Campaign) => { value.mapEntryPlacements = [{ id: 'p1', map: 'map-a', actor: 'guard', x: 16, y: 16, condition: legacyFlag }]; },
    (value: Campaign) => { value.entityRules = [{ id: 'r1', map: 'map-a', actor: 'guard', condition: legacyFlag }]; },
    (value: Campaign) => { value.enemyRules = [{ id: 'r1', map: 'map-a', enemyId: 'slime', condition: legacyFlag }]; },
    (value: Campaign) => { value.enemyPlacements = [{ id: 'e1', map: 'map-a', enemyId: 'slime', x: 16, y: 16, condition: legacyFlag }]; },
    (value: Campaign) => { value.events = [{ id: 'ev', source: 'event', script: 'intro', condition: legacyFlag }]; },
    (value: Campaign) => { value.quests = [{ id: 'q1', title: 'q', description: 'q', guidance: { available: 'a', active: 'b' }, goals: [], completion: 'talk', progressText: 'a', completeText: 'b', availableWhen: legacyFlag }]; },
    (value: Campaign) => { value.placements = [{ id: 'quest-npc-located-npc-9', map: 'map-a', actor: 'guard', x: 16, y: 16, condition: { type: 'always', value: true } }]; },
  ]) {
    const bad = fixture().campaign;
    mutate(bad);
    assert.throws(() => validateDeclarativeWorldContract(bad), /声明式世界契约违规/);
  }
});

test('world-campaign validation rejects duplicate rule ids, unknown maps/actors/enemies, missing placement conditions, invalid authority, and malformed conditions', () => {
  const base = fixture();
  const valid = parseCampaign(base.campaign);
  assert.doesNotThrow(() => validateStoryReferences(valid, base.world, base.battle, base.maps, base.items));

  const cases: [string, (campaign: Campaign) => void, RegExp][] = [
    ['duplicate enemyRule id', value => { value.enemyRules = [
      { id: 'er', map: 'map-a', enemyId: 'slime', condition: { type: 'always', value: true } },
      { id: 'er', map: 'map-a', enemyId: 'slime', condition: { type: 'always', value: true } },
    ]; }, /重复/],
    ['duplicate entityRule id', value => { value.entityRules = [
      { id: 'vr', map: 'map-a', actor: 'guard', condition: { type: 'always', value: true } },
      { id: 'vr', map: 'map-a', actor: 'guard', condition: { type: 'always', value: true } },
    ]; }, /重复/],
    ['duplicate placement id', value => { value.placements = [
      { id: 'p', map: 'map-a', actor: 'guard', x: 16, y: 16, condition: { type: 'always', value: true } },
      { id: 'p', map: 'map-b', actor: 'guard', x: 16, y: 16, condition: { type: 'always', value: true } },
    ]; }, /重复/],
    ['missing placement condition', value => { value.placements = [{ id: 'p', map: 'map-a', actor: 'guard', x: 16, y: 16 } as never]; }, /需要剧情条件/],
    ['invalid authority', value => { value.placements = [{ id: 'p', map: 'map-a', actor: 'guard', x: 16, y: 16, authority: 'bogus' as never, condition: { type: 'always', value: true } }]; }, /需要/],
    ['malformed condition', value => { value.entityRules = [{ id: 'vr', map: 'map-a', actor: 'guard', condition: { type: 'quest' } as never }]; }, /需要/],
    ['enemy placement without gate', value => { value.enemyPlacements = [{ id: 'e', map: 'map-a', enemyId: 'slime', x: 16, y: 16 }]; }, /activeQuest 或 condition/],
  ];
  for (const [label, mutate, pattern] of cases) {
    const campaign = fixture().campaign;
    mutate(campaign);
    assert.throws(() => parseCampaign(campaign), pattern, label);
  }

  const validRule = fixture().campaign;
  validRule.entityRules = [{ id: 'vr', map: 'map-a', actor: 'guard', condition: { type: 'always', value: true } }];
  validRule.enemyRules = [{ id: 'er', map: 'map-a', enemyId: 'slime', condition: { type: 'always', value: true } }];
  const parsedRule = parseCampaign(validRule);

  const badMap = structuredClone(parsedRule);
  badMap.enemyRules![0]!.map = 'no-such-map';
  assert.throws(() => validateStoryReferences(badMap, base.world, base.battle, base.maps, base.items), /地图不存在/);

  const badActor = structuredClone(parsedRule);
  badActor.entityRules![0]!.actor = 'missing-actor';
  assert.throws(() => validateStoryReferences(badActor, base.world, base.battle, base.maps, base.items), /实体规则人物不存在/);

  const badPlacementMap = structuredClone(parsedRule);
  badPlacementMap.placements = [{ id: 'p', map: 'no-such-map', actor: 'guard', x: 16, y: 16, condition: { type: 'always', value: true } }];
  assert.throws(() => validateStoryReferences(badPlacementMap, base.world, base.battle, base.maps, base.items), /地图不存在/);

  const badPlacementPoint = structuredClone(parsedRule);
  badPlacementPoint.placements = [{ id: 'p', map: 'map-a', actor: 'guard', x: 9999, y: 16, condition: { type: 'always', value: true } }];
  assert.throws(() => validateStoryReferences(badPlacementPoint, base.world, base.battle, base.maps, base.items), /位置超出地图/);

  const badPlacementActor = structuredClone(parsedRule);
  badPlacementActor.placements = [{ id: 'p', map: 'map-a', actor: 'missing-actor', x: 16, y: 16, condition: { type: 'always', value: true } }];
  assert.throws(() => validateStoryReferences(badPlacementActor, base.world, base.battle, base.maps, base.items), /人物不存在/);

  const badEnemy = structuredClone(parsedRule);
  badEnemy.enemyRules![0]!.enemyId = 'missing-enemy';
  assert.throws(() => validateStoryReferences(badEnemy, base.world, base.battle, base.maps, base.items), /敌人规则怪物不存在/);
});

test('campaign.entityRules characterId must resolve to a character identity on its map', () => {
  const { campaign, world, battle, maps, items } = fixture();
  campaign.entityRules = [{
    id: 'vr', map: 'map-a', actor: 'guard', characterId: 'npc-ghost',
    condition: { type: 'always', value: true },
  }];
  const parsed = parseCampaign(campaign);
  assert.throws(
    () => validateStoryReferences(parsed, world, battle, maps, items),
    /实体规则人物身份不存在 npc-ghost/,
  );

  const sameCharacterOnOtherMap = fixture();
  sameCharacterOnOtherMap.campaign.entityRules = [{
    id: 'vr', map: 'map-b', actor: 'guard', characterId: 'npc-a',
    condition: { type: 'always', value: true },
  }];
  assert.throws(
    () => validateStoryReferences(parseCampaign(sameCharacterOnOtherMap.campaign), world, battle, maps, items),
    /实体规则人物身份不存在 npc-a/,
  );

  const valid = fixture();
  valid.campaign.entityRules = [{
    id: 'vr', map: 'map-a', actor: 'guard', characterId: 'npc-a',
    condition: { type: 'always', value: true },
  }];
  assert.doesNotThrow(() => validateStoryReferences(parseCampaign(valid.campaign), world, battle, maps, items));
});

test('campaign.entityRules only accepts static map entities, rejecting placement-only characterId and actor targets', () => {
  const placementCharacter = fixture();
  placementCharacter.campaign.placements = [{
    id: 'placed-npc', map: 'map-b', actor: 'guard', characterId: 'npc-placed',
    x: 32, y: 32, condition: { type: 'always', value: true },
  }];
  placementCharacter.campaign.entityRules = [{
    id: 'vr', map: 'map-b', actor: 'guard', characterId: 'npc-placed',
    condition: { type: 'always', value: true },
  }];
  assert.throws(
    () => validateStoryReferences(
      parseCampaign(placementCharacter.campaign),
      placementCharacter.world, placementCharacter.battle, placementCharacter.maps, placementCharacter.items,
    ),
    /实体规则人物身份不存在 npc-placed/,
  );

  const mapEntryCharacter = fixture();
  mapEntryCharacter.campaign.mapEntryPlacements = [{
    id: 'entry-npc', map: 'map-b', actor: 'guard', characterId: 'npc-entry',
    x: 32, y: 32, condition: { type: 'always', value: true },
  }];
  mapEntryCharacter.campaign.entityRules = [{
    id: 'vr', map: 'map-b', actor: 'guard', characterId: 'npc-entry',
    condition: { type: 'always', value: true },
  }];
  assert.throws(
    () => validateStoryReferences(
      parseCampaign(mapEntryCharacter.campaign),
      mapEntryCharacter.world, mapEntryCharacter.battle, mapEntryCharacter.maps, mapEntryCharacter.items,
    ),
    /实体规则人物身份不存在 npc-entry/,
  );

  const placementActor = fixture();
  placementActor.campaign.placements = [{
    id: 'placed-boulder', map: 'map-b', actor: 'boulder',
    x: 32, y: 32, condition: { type: 'always', value: true },
  }];
  placementActor.campaign.entityRules = [{
    id: 'vr', map: 'map-b', actor: 'boulder',
    condition: { type: 'always', value: true },
  }];
  assert.throws(
    () => validateStoryReferences(
      parseCampaign(placementActor.campaign),
      placementActor.world, placementActor.battle, placementActor.maps, placementActor.items,
    ),
    /实体规则人物不在静态地图实体中 boulder/,
  );

  const staticTargets = fixture();
  staticTargets.campaign.entityRules = [
    { id: 'vr-character', map: 'map-a', actor: 'guard', characterId: 'npc-a', condition: { type: 'always', value: true } },
    { id: 'vr-actor', map: 'map-a', actor: 'guard', condition: { type: 'always', value: true } },
  ];
  assert.doesNotThrow(() => validateStoryReferences(
    parseCampaign(staticTargets.campaign),
    staticTargets.world, staticTargets.battle, staticTargets.maps, staticTargets.items,
  ));
});

test('world:show must reject a missing story-npc entity instead of matching an actor key by character name', () => {
  const base = fixture();
  const world = structuredClone(base.world);
  (world.actors as Record<string, unknown>)['npc-ghost'] = { id: 'npc-ghost', name: 'Ghost' };
  const campaign = structuredClone(base.campaign);
  campaign.scripts['event-intro'].nodes[0]!.commands = [{ type: 'world', command: { kind: 'show', id: 'story-npc-ghost' } }];
  const parsed = parseCampaign(campaign);
  assert.throws(
    () => validateStoryReferences(parsed, world, base.battle, base.maps, base.items),
    /操作实体不存在 story-npc-ghost/,
  );

  const existing = structuredClone(base.campaign);
  existing.placements = [{ id: 'story-npc-real', map: 'map-a', actor: 'guard', x: 16, y: 16, condition: { type: 'always', value: true } }];
  existing.scripts['event-intro'].nodes[0]!.commands = [{ type: 'world', command: { kind: 'show', id: 'story-npc-real' } }];
  assert.doesNotThrow(() => validateStoryReferences(parseCampaign(existing), base.world, base.battle, base.maps, base.items));
});

test('encounter barrier characterId must resolve to a known character identity', () => {
  const { campaign, world, battle, maps, items } = fixture();
  campaign.scripts['event-intro'].nodes = [
    {
      id: 'n1',
      presentation: [],
      commands: [],
      exit: {
        type: 'waitEncounter',
        encounter: {
          id: 'enc', map: 'map-a', status: 'prepared',
          spawns: [{ id: 's1', enemyId: 'slime', x: 16, y: 16 }],
          barriers: [{ id: 'b1', actor: 'guard', characterId: 'npc-ghost', x: 16, y: 16 }],
        },
        outcomes: { won: { script: 'event-intro', node: 'done' } },
      },
    },
    { id: 'done', presentation: [], commands: [], exit: { type: 'end' } },
  ];
  const parsed = parseCampaign(campaign);
  assert.throws(
    () => validateStoryReferences(parsed, world, battle, maps, items),
    /遭遇阻挡人物身份不存在 npc-ghost/,
  );
});

test('encounter barrier characterId resolves against map entities and stage cast identities', () => {
  const { campaign, world, battle, maps, items } = fixture();
  campaign.scripts['event-intro'].nodes = [
    {
      id: 'n1',
      presentation: [{
        type: 'stage', map: 'map-a', x: 16, y: 16, facing: 'south', playerVisible: true,
        cast: [{ id: 'b', actor: 'boulder', characterId: 'npc-boulder', x: 16, y: 16, facing: 'south', visible: true }],
      }],
      commands: [],
      exit: {
        type: 'waitEncounter',
        encounter: {
          id: 'enc', map: 'map-a', status: 'prepared',
          spawns: [{ id: 's1', enemyId: 'slime', x: 16, y: 16 }],
          barriers: [
            { id: 'b1', actor: 'guard', characterId: 'npc-a', x: 16, y: 16 },
            { id: 'b2', actor: 'boulder', characterId: 'npc-boulder', x: 32, y: 32 },
          ],
        },
        outcomes: { won: { script: 'event-intro', node: 'done' } },
      },
    },
    { id: 'done', presentation: [], commands: [], exit: { type: 'end' } },
  ];
  const parsed = parseCampaign(campaign);
  assert.doesNotThrow(() => validateStoryReferences(parsed, world, battle, maps, items));
});

test('validateDeclarativeWorldContract rejects registered placements with always:true and appear.worldEntityId bindings', () => {
  for (const assign of [
    (value: Campaign) => {
      value.placements = [{
        id: 'story-npc-extra',
        map: 'map-a',
        actor: 'guard',
        characterId: 'npc-a',
        authority: 'registered',
        x: 16,
        y: 16,
        condition: { type: 'always', value: true },
      }];
    },
    (value: Campaign) => {
      value.mapEntryPlacements = [{
        id: 'story-npc-extra',
        map: 'map-a',
        actor: 'guard',
        characterId: 'npc-a',
        authority: 'registered',
        x: 16,
        y: 16,
        condition: { type: 'always', value: true },
      }];
    },
  ]) {
    const { campaign } = fixture();
    assign(campaign);
    assert.throws(() => validateDeclarativeWorldContract(campaign), /authority 为 registered，禁止使用无条件 always/);
  }

  const appearBinding = fixture().campaign;
  appearBinding.scripts['event-intro'].nodes[0]!.presentation = [{
    type: 'parallel',
    actions: [{ type: 'appear', target: 'guard', x: 16, y: 16, facing: 'south', worldEntityId: 'story-npc-1' }],
  }];
  assert.throws(() => validateDeclarativeWorldContract(appearBinding), /禁止在 appear 动作中绑定世界实体/);
});

test('validateStoryReferences rejects near events, quest goals, givers, or objectives bound to chest actors or springs', () => {
  const chestBase = () => {
    const data = fixture();
    (data.world.actors as Record<string, unknown>)['ordinary-chest'] = {
      id: 'ordinary-chest',
      name: '宝箱',
      chest: 'ordinary',
    };
    (data.world.actors as Record<string, unknown>)['clear-spring'] = {
      id: 'clear-spring',
      name: '清泉',
    };
    return data;
  };

  // 1. near event via event.near pointing to chest actor
  {
    const { campaign, world, battle, maps, items } = chestBase();
    campaign.placements = [{
      id: 'q-box', map: 'map-a', actor: 'ordinary-chest', characterId: 'npc-box',
      authority: 'story', x: 48, y: 48, condition: { type: 'always', value: true },
    }];
    campaign.events.push({
      id: 'ev-box', source: 'near', map: 'map-a', near: 'ordinary-chest',
      nearCharacterId: 'npc-box', entity: 'q-box', script: 'event-ev-box',
      questIds: [], storyQuestIds: [], storyRole: 'world',
    });
    campaign.scripts['event-ev-box'] = {
      owner: { kind: 'event', event: 'ev-box' }, entry: 'n1',
      nodes: [{ id: 'n1', presentation: [], commands: [], exit: { type: 'end' } }],
    };
    assert.throws(() => validateStoryReferences(parseCampaign(campaign), world, battle, maps, items), /近身剧情事件不能绑定可开启宝箱角色/);
  }

  // 2. near event pointing to a spring placement (event.entity) and a static spring entity (event.nearCharacterId)
  {
    const { campaign, world, battle, maps, items } = chestBase();
    campaign.placements = [{
      id: 'spring-1', map: 'map-a', actor: 'clear-spring', characterId: 'npc-spring',
      authority: 'story', spring: true, x: 48, y: 48, condition: { type: 'always', value: true },
    }];
    campaign.events.push({
      id: 'ev-spring', source: 'near', map: 'map-a', near: 'clear-spring',
      nearCharacterId: 'npc-spring', entity: 'spring-1', script: 'event-ev-spring',
      questIds: [], storyQuestIds: [], storyRole: 'world',
    });
    campaign.scripts['event-ev-spring'] = {
      owner: { kind: 'event', event: 'ev-spring' }, entry: 'n1',
      nodes: [{ id: 'n1', presentation: [], commands: [], exit: { type: 'end' } }],
    };
    assert.throws(() => validateStoryReferences(parseCampaign(campaign), world, battle, maps, items), /近身剧情事件实体不能使用宝箱或泉水/);
  }
  {
    const { campaign, world, battle, maps, items } = chestBase();
    maps.get('map-a')!.entities.push({
      id: 'spring-static-1', actor: 'clear-spring', characterId: 'npc-spring', spring: true, x: 48, y: 48,
    });
    campaign.events.push({
      id: 'ev-spring-static', source: 'near', map: 'map-a', near: 'clear-spring',
      nearCharacterId: 'npc-spring', script: 'event-ev-spring-static',
      questIds: [], storyQuestIds: [], storyRole: 'world',
    });
    campaign.scripts['event-ev-spring-static'] = {
      owner: { kind: 'event', event: 'ev-spring-static' }, entry: 'n1',
      nodes: [{ id: 'n1', presentation: [], commands: [], exit: { type: 'end' } }],
    };
    assert.throws(() => validateStoryReferences(parseCampaign(campaign), world, battle, maps, items), /近身剧情事件实体不能使用宝箱或泉水/);
  }

  // 3. quest interact goal targeting a chest actor or spring entity
  {
    const { campaign, world, battle, maps, items } = chestBase();
    campaign.questGroups = [{ id: 'g-1', title: 'G', kind: 'main', questIds: ['q-box'] }];
    campaign.quests = [{
      id: 'q-box',
      groupId: 'g-1',
      eventIds: [],
      nextQuestIds: [],
      storyEventIds: [],
      title: 'T',
      description: 'D',
      guidance: { available: '', active: '' },
      goals: [{ id: 'g1', kind: 'interact', target: 'ordinary-chest', quantity: 1 }],
      completion: 'all',
      progressText: '',
      completeText: '',
    }];
    assert.throws(() => validateStoryReferences(parseCampaign(campaign), world, battle, maps, items), /任务交互\/对话目标不能使用可开启宝箱角色/);
  }
  {
    const { campaign, world, battle, maps, items } = chestBase();
    campaign.questGroups = [{ id: 'g-1', title: 'G', kind: 'main', questIds: ['q-spring'] }];
    campaign.placements = [{
      id: 'spring-p', map: 'map-a', actor: 'clear-spring', characterId: 'npc-spring',
      authority: 'story', spring: true, x: 48, y: 48, condition: { type: 'always', value: true },
    }];
    campaign.quests = [{
      id: 'q-spring',
      groupId: 'g-1',
      eventIds: [],
      nextQuestIds: [],
      storyEventIds: [],
      title: 'T',
      description: 'D',
      guidance: { available: '', active: '' },
      goals: [{ id: 'g1', kind: 'interact', target: 'clear-spring', characterId: 'npc-spring', quantity: 1 }],
      completion: 'all',
      progressText: '',
      completeText: '',
    }];
    assert.throws(() => validateStoryReferences(parseCampaign(campaign), world, battle, maps, items), /任务交互\/对话目标实体不能使用宝箱或泉水/);
  }

  // 4. quest giver/delivery targeting a chest actor
  {
    const { campaign, world, battle, maps, items } = chestBase();
    campaign.questGroups = [{ id: 'g-1', title: 'G', kind: 'main', questIds: ['q-delivery'] }];
    campaign.quests = [{
      id: 'q-delivery',
      groupId: 'g-1',
      eventIds: [],
      nextQuestIds: [],
      storyEventIds: [],
      title: 'T',
      description: 'D',
      giver: 'ordinary-chest',
      guidance: { available: '', active: '' },
      goals: [],
      completion: 'talk',
      progressText: '',
      completeText: '',
    }];
    assert.throws(() => validateStoryReferences(parseCampaign(campaign), world, battle, maps, items), /任务发布或交付对象不能使用可开启宝箱角色/);
  }

  // 5. chest placement or spring placement with objective set
  {
    const { campaign, world, battle, maps, items } = chestBase();
    campaign.placements = [{
      id: 'q-obj-box', map: 'map-a', actor: 'ordinary-chest', objective: 'obj-1',
      authority: 'story', x: 48, y: 48, condition: { type: 'always', value: true },
    }];
    assert.throws(() => validateStoryReferences(parseCampaign(campaign), world, battle, maps, items), /宝箱或泉水不能绑定任务交互目标/);
  }

  // 6. Legitimate BOSS loot chest (authority: story, chest: improved, no near/quest/objective) passes
  {
    const { campaign, world, battle, maps, items } = chestBase();
    (world.actors as Record<string, unknown>)['boss-chest'] = {
      id: 'boss-chest',
      name: 'BOSS之宝箱',
      chest: 'improved',
    };
    campaign.placements = [{
      id: 'story-object-boss-1', map: 'map-a', actor: 'boss-chest', characterId: 'npc-212',
      authority: 'story', x: 64, y: 64, condition: { type: 'always', value: true },
    }];
    assert.doesNotThrow(() => validateStoryReferences(parseCampaign(campaign), world, battle, maps, items));
  }
});

test('parseMap rejects condition on static map entities and accepts plain static entities', () => {
  const plain = makeMap('map-plain', [{ id: 'static-a', actor: 'guard', characterId: 'npc-a', x: 32, y: 32 }]);
  assert.doesNotThrow(() => parseMap(plain));

  const conditioned = makeMap('map-cond', [{
    id: 'static-a', actor: 'guard', characterId: 'npc-a', x: 32, y: 32,
    condition: { type: 'always', value: true },
  }]);
  assert.throws(
    () => parseMap(conditioned),
    /内容无效 map\.map-cond\.entities\.static-a: 静态地图实体禁止声明 condition，请改用 campaign\.entityRules/,
  );
});

test('event.entity may reference a static map entity and missing entities are rejected by reference validation', () => {
  const staticEvent = fixture();
  staticEvent.campaign.events[0]!.entity = 'static-a';
  const staticParsed = parseCampaign(staticEvent.campaign);
  assert.doesNotThrow(() => validateStoryReferences(
    staticParsed,
    staticEvent.world,
    staticEvent.battle,
    staticEvent.maps,
    staticEvent.items,
  ));

  const missingEvent = fixture();
  missingEvent.campaign.events[0]!.entity = 'missing-entity';
  const parsed = parseCampaign(missingEvent.campaign);
  assert.throws(
    () => validateStoryReferences(parsed, missingEvent.world, missingEvent.battle, missingEvent.maps, missingEvent.items),
    /事件实体不存在 missing-entity/,
  );
});
