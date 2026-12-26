import assert from 'node:assert/strict';
import test from 'node:test';
import {
  parseBattle,
  parseCampaign,
  parseItemCatalog,
  validateStoryItems,
} from '../src/application/content-validation.ts';
import { validateStoryReferences } from '../src/application/story-reference-validation.ts';
import { breakableKindOf, parseDrops, type DropCatalog } from '../src/domain/drops.ts';
import { evaluateStoryCondition, storyConditionReferences } from '../src/domain/story-condition.ts';
import { battleTriggerEnemy, battleTriggerKey, eventBattleKey } from '../src/domain/story-graph.ts';
import { Session } from '../src/domain/session.ts';
import { StoryDirector } from '../src/domain/story-director.ts';
import { StoryWorldState } from '../src/domain/story-world.ts';
import { applyStorySceneAction } from '../src/domain/story-scene.ts';
import type { Campaign } from '../src/domain/campaign.ts';
import type { BattleCatalog } from '../src/domain/battle.ts';
import type { ItemCatalog } from '../src/domain/items.ts';
import type { WorldIndex } from '../src/domain/content.ts';
import type { StoryPresentationPort, StoryStageSnapshot } from '../src/domain/story-performance.ts';
import { loadBattleCatalog, loadCampaignCatalog, loadDropCatalog, loadItemCatalog } from './support/combat-test-harness.ts';
import { makeTestMap } from './support/world-entity-fixtures.ts';

function minimalCampaign(): Campaign {
  return {
    version: 2,
    contentVersion: 1,
    start: { map: 'map-a', x: 32, y: 32, actor: 'hero', facing: 'south', script: 'event-intro' },
    questGroups: [],
    quests: [],
    placements: [],
    events: [{ id: 'ev-intro', source: 'start', script: 'event-intro', questIds: [], storyQuestIds: [], storyRole: 'world' }],
    scripts: {
      'event-intro': {
        owner: { kind: 'event', event: 'ev-intro' },
        entry: 'n1',
        nodes: [{ id: 'n1', presentation: [], commands: [], exit: { type: 'end' } }],
      },
    },
  };
}

test('flag-count condition evaluates weighted totals, tracks references, and validates schema bounds', () => {
  const cond = {
    type: 'flag-count' as const,
    flags: [{ flag: 'f-a' }, { flag: 'f-b', weight: 2 }, { flag: 'f-c', weight: -1 }],
    atLeast: 2,
    atMost: 3,
    label: '声望',
  };
  const evalWith = (active: string[]) => evaluateStoryCondition(cond, {
    questStatus: () => 'locked',
    eventStatus: () => 'idle',
    choice: () => undefined,
    flag: id => active.includes(id),
    world: () => undefined,
  });

  assert.equal(evalWith(['f-a']), false);
  assert.equal(evalWith(['f-b']), true);
  assert.equal(evalWith(['f-a', 'f-b']), true);
  assert.equal(evalWith(['f-b', 'f-c']), false);
  assert.deepEqual([...storyConditionReferences(cond).flags].sort(), ['f-a', 'f-b', 'f-c']);

  const valid = minimalCampaign();
  valid.scripts['event-intro'].nodes[0]!.commands = [
    { type: 'flag', flag: 'f-a', value: true },
    { type: 'flag', flag: 'f-b', value: true },
  ];
  valid.events.push({
    id: 'ev-cond',
    source: 'event',
    script: 'event-cond',
    questIds: [],
    storyQuestIds: [],
    storyRole: 'world',
    condition: { type: 'flag-count', flags: [{ flag: 'f-a' }, { flag: 'f-b', weight: 2 }], atLeast: 2 },
  });
  valid.scripts['event-cond'] = {
    owner: { kind: 'event', event: 'ev-cond' },
    entry: 'n1',
    nodes: [{ id: 'n1', presentation: [], commands: [], exit: { type: 'end' } }],
  };
  assert.doesNotThrow(() => parseCampaign(valid));

  for (const badCondition of [
    { type: 'flag-count', flags: [], atLeast: 1 },
    { type: 'flag-count', flags: [{ flag: 'f-a', weight: 0 }], atLeast: 1 },
    { type: 'flag-count', flags: [{ flag: 'f-a' }] },
    { type: 'flag-count', flags: [{ flag: 'f-a' }], atLeast: 3, atMost: 1 },
  ]) {
    const bad = structuredClone(valid);
    bad.events[1]!.condition = badCondition as never;
    assert.throws(() => parseCampaign(bad));
  }
});

test('battleTrigger replaces key on battle events and validates encounter/enemy references', () => {
  assert.equal(battleTriggerKey({ kind: 'encounter', encounter: 'enc-1' }), 'enc-1');
  assert.equal(battleTriggerKey({ kind: 'defeat', enemy: 'slime' }), 'defeat:slime');
  assert.equal(battleTriggerKey({ kind: 'health-below', enemy: 'boss', percent: 45 }), 'health-below-45:boss');
  assert.equal(battleTriggerEnemy({ kind: 'encounter', encounter: 'enc-1' }), undefined);
  assert.equal(battleTriggerEnemy({ kind: 'health-below', enemy: 'boss', percent: 45 }), 'boss');
  assert.equal(eventBattleKey({ source: 'battle', battleTrigger: { kind: 'defeat', enemy: 'slime' } }), 'defeat:slime');

  const base = minimalCampaign();
  base.scripts['event-battle'] = {
    owner: { kind: 'event', event: 'ev-battle' },
    entry: 'n1',
    nodes: [{ id: 'n1', presentation: [], commands: [], exit: { type: 'end' } }],
  };

  const missingTrigger = structuredClone(base);
  missingTrigger.events.push({ id: 'ev-battle', source: 'battle', key: 'defeat:slime', script: 'event-battle', questIds: [], storyQuestIds: [], storyRole: 'world' });
  assert.throws(() => parseCampaign(missingTrigger), /battleTrigger/);

  const bothKeyAndTrigger = structuredClone(base);
  bothKeyAndTrigger.events.push({
    id: 'ev-battle',
    source: 'battle',
    key: 'defeat:slime',
    battleTrigger: { kind: 'defeat', enemy: 'slime' },
    script: 'event-battle',
    questIds: [],
    storyQuestIds: [],
    storyRole: 'world',
  });
  assert.throws(() => parseCampaign(bothKeyAndTrigger), /只通过 battleTrigger/);

  const valid = structuredClone(base);
  valid.events.push({
    id: 'ev-battle',
    source: 'battle',
    battleTrigger: { kind: 'health-below', enemy: 'missing-boss', percent: 50 },
    script: 'event-battle',
    questIds: [],
    storyQuestIds: [],
    storyRole: 'world',
  });
  const parsed = parseCampaign(valid);
  const world = {
    version: 2,
    maps: [{ id: 'map-a', name: 'A', file: 'content/maps/map-a.json' }],
    actors: { hero: { id: 'hero', name: 'Hero' } },
    portraits: {},
    props: [],
  } as unknown as WorldIndex;
  const battle = { enemies: [{ id: 'slime', name: 'Slime' }] } as unknown as BattleCatalog;
  const items = { items: {} } as unknown as ItemCatalog;
  const maps = new Map([['map-a', makeTestMap('map-a')]]);
  assert.throws(() => validateStoryReferences(parsed, world, battle, maps, items), /战斗事件敌人不存在 missing-boss/);
});

test('targetChanges captureBelowPercent triggers at configured percentage and records explicit captureSourceId', async () => {
  const campaign = minimalCampaign();
  campaign.questGroups = [{ id: 'g1', title: 'G', kind: 'main', questIds: ['q-cap'] }];
  campaign.quests = [{
    id: 'q-cap',
    groupId: 'g1',
    eventIds: [],
    storyEventIds: [],
    nextQuestIds: [],
    title: 'Capture',
    description: 'Capture',
    guidance: { available: '', active: '' },
    completion: 'all',
    goals: [{ id: 'cap', kind: 'interact', target: 'captive-actor', quantity: 1 }],
    targetChanges: [{
      goal: 'cap',
      enemyId: 'slime-boss',
      actor: 'captive-actor',
      removeAfterInteraction: true,
      changedText: 'weakened',
      interactText: 'captured',
      captureBelowPercent: 50,
    }],
    progressText: '',
  }];
  const parsed = parseCampaign(campaign);
  const session = new Session(parsed);
  assert.equal(session.accept('q-cap'), true);
  session.applyStoryCommands([{ type: 'travel', destination: { map: 'map-a', x: 32, y: 32, facing: 'south' } }]);

  const presentation: StoryPresentationPort = {
    begin() {},
    async execute() {},
    async finish() {},
    async release() {},
  };
  const director = new StoryDirector(parsed, session, {
    dialogue: async () => {},
    choice: async (_prompt, options) => options[0]!,
    questPopup: async () => {},
    closeDialogue: () => {},
    skipDialogue: () => {},
  }, () => {}, presentation);

  try {
    assert.equal(director.healthChanged('slime-boss', 80, 60, 100, { id: 'spawn-1', map: 'map-a', x: 48, y: 48 }), false);
    assert.equal(director.healthChanged('slime-boss', 60, 45, 100, { id: 'spawn-1', map: 'map-a', x: 48, y: 48 }), true);
    const captured = session.storyWorld.entity('quest-target:spawn-1');
    assert.equal(captured?.captureSourceId, 'spawn-1');
    assert.equal(captured?.visible, true);

    session.storyWorld.apply({ kind: 'travel', destination: { map: 'map-b', x: 16, y: 16, facing: 'south' } });
    const afterTravel = session.storyWorld.entity('quest-target:spawn-1');
    assert.equal(afterTravel?.removed, true);
    assert.equal(afterTravel?.visible, false);
  } finally {
    director.dispose();
  }
});

test('StoryWorldState.prepareRestore validates captureSourceId and StoryScene applies appear.flip', () => {
  const world = new StoryWorldState();
  const snap = world.captureState();
  snap.entities.push({ id: 'cap-1', captureSourceId: '' });
  assert.throws(() => world.prepareRestore(snap), /剧情捕捉来源无效/);

  const stage: StoryStageSnapshot = {
    type: 'stage',
    map: 'map-a',
    x: 16,
    y: 16,
    facing: 'south',
    playerVisible: true,
    cast: [{ id: 'ally', actor: 'npc', x: 16, y: 16, facing: 'south', visible: false }],
    scene: {
      map: 'map-a',
      actors: [
        { id: 'player', ref: { source: 'party', memberId: 'player' }, actor: 'hero', x: 16, y: 16, facing: 'south', visible: true },
        { id: 'actor:ally', ref: { source: 'story', runId: 'r', instanceId: 'ally' }, actor: 'npc', x: 16, y: 16, facing: 'south', visible: false },
      ],
    },
    bindings: [['player', 'player'], ['ally', 'actor:ally']],
  };
  const updated = applyStorySceneAction(stage, { type: 'appear', target: 'ally', x: 32, y: 48, facing: 'east', flip: true, scenery: true });
  const ally = updated.scene.actors.find(entry => entry.id === 'actor:ally');
  assert.equal(ally?.flip, true);
  assert.equal(ally?.visible, true);
});

test('validateStoryItems respects allowReserved on quest rewards and parseItemCatalog validates skill-point and revive.recoveryRate', () => {
  const items = structuredClone(loadItemCatalog());
  items.items['reserved-gift'] = {
    ...structuredClone(items.items['herb-leaf']),
    name: '限定礼盒',
    storeListed: false,
  };
  items.reservedItems = ['reserved-gift'];
  items.items['elixir-sp'] = {
    ...structuredClone(items.items['health-potion']),
    name: '技能点秘药',
    use: { kind: 'skill-point' },
  };
  items.items['revive-half'] = {
    ...structuredClone(items.items['health-potion']),
    name: '复苏卷轴',
    use: { kind: 'revive', recoveryRate: 0.5 },
  };
  const parsedItems = parseItemCatalog(items);
  assert.equal(parsedItems.items['revive-half']?.use?.recoveryRate, 0.5);

  const badRevive = structuredClone(items);
  badRevive.items['revive-half']!.use = { kind: 'revive' };
  assert.throws(() => parseItemCatalog(badRevive), /复活道具需要恢复比例定义/);

  const badSp = structuredClone(items);
  badSp.items['elixir-sp']!.use = { kind: 'skill-point', elite: true };
  assert.throws(() => parseItemCatalog(badSp), /技能点道具不能声明其它效果/);

  const campaign = structuredClone(loadCampaignCatalog());
  campaign.quests[0]!.rewards!.items = [{ item: 'reserved-gift', quantity: 1 }];
  assert.throws(() => validateStoryItems(campaign, parsedItems), /不可正常获取/);
  campaign.quests[0]!.rewards!.items = [{ item: 'reserved-gift', quantity: 1, allowReserved: true }];
  assert.doesNotThrow(() => validateStoryItems(campaign, parsedItems));
});

test('parseDrops validates explicit breakables[].enemyId and parseBattle accepts friendlySummonRole', () => {
  const items = loadItemCatalog();
  const baseDrops = structuredClone(loadDropCatalog());
  const baseRule = structuredClone(baseDrops.chests.ordinary);
  const withBreakables: DropCatalog = {
    ...baseDrops,
    breakables: {
      bush: { ...structuredClone(baseRule), enemyId: 'prop-bush' },
      jar: { ...structuredClone(baseRule), enemyId: 'prop-jar' },
      box: { ...structuredClone(baseRule), enemyId: 'prop-box' },
      'fortunate-box': structuredClone(baseRule),
    },
  };
  const enemyIds = ['slime-scout', 'slime-chief', 'prop-bush', 'prop-jar', 'prop-box'];
  const parsed = parseDrops(withBreakables, items, enemyIds);
  assert.equal(breakableKindOf(parsed, 'prop-bush'), 'bush');
  assert.equal(breakableKindOf(parsed, 'prop-jar'), 'jar');
  assert.equal(breakableKindOf(parsed, 'prop-box'), 'box');
  assert.equal(breakableKindOf(parsed, 'slime-scout'), undefined);

  const missingEnemyId = structuredClone(withBreakables);
  delete missingEnemyId.breakables!.bush.enemyId;
  assert.throws(() => parseDrops(missingEnemyId, items, enemyIds), /景物敌人掉落无效/);

  const battleRaw = structuredClone(loadBattleCatalog());
  battleRaw.enemies[0]!.friendlySummonRole = 'beast';
  const parsedBattle = parseBattle(battleRaw);
  assert.equal(parsedBattle.enemies[0]?.friendlySummonRole, 'beast');
});
