import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { evaluateStoryCondition, storyConditionReferences, type StoryCondition, type StoryConditionContext } from '../src/domain/story-condition.ts';
import type { Campaign } from '../src/domain/campaign.ts';
import type { WorldIndex, WorldMap } from '../src/domain/content.ts';
import type { BattleCatalog } from '../src/domain/battle.ts';
import type { ItemCatalog } from '../src/domain/items.ts';
import type { WardrobeCatalog } from '../src/domain/wardrobe.ts';
import { Session } from '../src/domain/session.ts';
import { AUDIO_CATALOG_VERSION, type AudioCatalog } from '../src/application/game-audio.ts';
import { parseCampaign, validateStoryItems } from '../src/application/world-campaign-validation.ts';
import { validateContentRelations } from '../src/application/content-relations.ts';

const context: StoryConditionContext = {
  questStatus: id => id === 'active' ? 'active' : id === 'ready' ? 'ready' : id === 'done' ? 'completed' : 'available',
  questCompletedCycles: id => id === 'repeat' ? 2 : 0,
  eventStatus: id => id === 'encounter' ? 'waiting' : 'completed',
  encounterStatus: id => id === 'boss-active' ? 'active' : id === 'boss-won' ? 'won' : id === 'boss-lost' ? 'lost' : id === 'boss-prep' ? 'prepared' : undefined,
  choice: id => id === 'offer' ? 'accept' : undefined,
  flag: id => id === 'opened', world: key => key === 'gate' ? true : key === 'branch' ? 'north' : undefined,
};

test('shared conditions combine quest, event, choice, flags and world state without side effects', () => {
  const condition: StoryCondition = { type: 'all', conditions: [
    { type: 'quest', quest: 'active', status: 'accepted' }, { type: 'event', event: 'encounter', status: 'waiting' },
    { type: 'choice', choice: 'offer', value: 'accept' }, { type: 'flag', flag: 'opened' },
    { type: 'world', key: 'gate', value: true }, { type: 'not', condition: { type: 'world', key: 'branch', value: 'south' } },
    { type: 'any', conditions: [{ type: 'quest', quest: 'ready', status: 'ready' }, { type: 'always', value: false }] },
  ] };
  assert.equal(evaluateStoryCondition(condition, context), true);
  assert.equal(evaluateStoryCondition({ type: 'not', condition }, context), false);
  assert.equal(evaluateStoryCondition({ type: 'flag', flag: 'missing', value: false }, context), true);
});

test('accepted and settled distinguish running, ready, completed and repeated history', () => {
  for (const quest of ['active', 'ready', 'done']) assert.equal(evaluateStoryCondition({ type: 'quest', quest, status: 'accepted' }, context), true);
  assert.equal(evaluateStoryCondition({ type: 'quest', quest: 'available', status: 'accepted' }, context), false);
  assert.equal(evaluateStoryCondition({ type: 'quest', quest: 'repeat', status: 'settled' }, context), true);
  assert.equal(evaluateStoryCondition({ type: 'quest', quest: 'active', status: 'settled' }, context), false);
  assert.equal(evaluateStoryCondition({ type: 'quest', quest: 'done', status: 'settled' }, context), true);
});

test('world values compare exactly, missing choices fail and empty any is false', () => {
  assert.equal(evaluateStoryCondition({ type: 'world', key: 'gate', value: 1 }, context), false);
  assert.equal(evaluateStoryCondition({ type: 'choice', choice: 'missing', value: 'accept' }, context), false);
  assert.equal(evaluateStoryCondition({ type: 'any', conditions: [] }, context), false);
  assert.equal(evaluateStoryCondition({ type: 'all', conditions: [] }, context), true);
  assert.equal(evaluateStoryCondition(undefined, context), true);
});

test('reference indexing visits both sides of conditional expressions without evaluating them', () => {
  const references = storyConditionReferences({ type: 'all', conditions: [
    { type: 'always', value: false }, { type: 'quest', quest: 'first', status: 'completed' },
    { type: 'not', condition: { type: 'quest', quest: 'first', status: 'active' } },
    { type: 'any', conditions: [
      { type: 'event', event: 'battle', status: 'completed' },
      { type: 'encounter', encounter: 'arena-1', status: 'won' },
      { type: 'choice', choice: 'choice', value: 'x' },
    ] },
    { type: 'flag', flag: 'flag' }, { type: 'world', key: 'door', value: true },
  ] });
  assert.deepEqual([...references.quests], ['first']); assert.deepEqual([...references.events], ['battle']);
  assert.deepEqual([...references.encounters], ['arena-1']);
  assert.deepEqual([...references.choices], ['choice']); assert.deepEqual([...references.flags], ['flag']);
  assert.deepEqual([...references.world], ['door']);
});

test('encounter condition evaluates active, won, lost and fails safely when missing or prepared', () => {
  assert.equal(evaluateStoryCondition({ type: 'encounter', encounter: 'boss-active', status: 'active' }, context), true);
  assert.equal(evaluateStoryCondition({ type: 'encounter', encounter: 'boss-active', status: 'won' }, context), false);
  assert.equal(evaluateStoryCondition({ type: 'encounter', encounter: 'boss-won', status: 'won' }, context), true);
  assert.equal(evaluateStoryCondition({ type: 'encounter', encounter: 'boss-lost', status: 'lost' }, context), true);
  assert.equal(evaluateStoryCondition({ type: 'encounter', encounter: 'boss-prep', status: 'active' }, context), false);
  assert.equal(evaluateStoryCondition({ type: 'encounter', encounter: 'unknown', status: 'won' }, context), false);
  const minimal: StoryConditionContext = {
    questStatus: () => 'locked', eventStatus: () => 'idle', choice: () => undefined, flag: () => false, world: () => undefined,
  };
  assert.equal(evaluateStoryCondition({ type: 'encounter', encounter: 'boss-won', status: 'won' }, minimal), false);
});

test('Session encounter condition handles active, won, lost, replay won -> active -> won, and quest refresh', () => {
  const campaign: Campaign = {
    version: 2,
    contentVersion: 1,
    start: { map: 'camp', actor: 'player', x: 16, y: 16, facing: 'south', script: 'opening' },
    scripts: { opening: { entry: 'entry', nodes: [{ id: 'entry', presentation: [], commands: [], exit: { type: 'end' } }] } },
    questGroups: [{ id: 'main', title: '主线', kind: 'main', questIds: ['after-boss'] }],
    quests: [{
      id: 'after-boss', groupId: 'main', eventIds: [], nextQuestIds: [], storyEventIds: [],
      title: '击退强敌之后', description: '战后汇报', giver: 'npc',
      guidance: { available: '对话', active: '继续' }, goals: [], completion: 'talk',
      availableWhen: { type: 'encounter', encounter: 'boss-arena', status: 'won' },
      progressText: '继续', completeText: '完成',
    }],
    placements: [],
    events: [],
  };
  const session = new Session(campaign);
  const check = (encounter: string, status: 'active' | 'won' | 'lost') =>
    session.evaluateCondition({ type: 'encounter', encounter, status });

  assert.deepEqual([check('boss-arena', 'active'), check('boss-arena', 'won'), check('boss-arena', 'lost')], [false, false, false]);
  assert.equal(session.status('after-boss'), 'locked');

  // Run 1: active -> won
  session.applyStoryCommands([{
    type: 'encounter',
    encounter: { id: 'story:1:fight:boss-arena', definitionId: 'boss-arena', map: 'camp', status: 'active', spawns: [] },
  }]);
  assert.deepEqual([check('boss-arena', 'active'), check('boss-arena', 'won'), check('boss-arena', 'lost')], [true, false, false]);
  assert.equal(session.status('after-boss'), 'locked');

  session.applyStoryCommands([{ type: 'world', command: { kind: 'encounter-result', id: 'story:1:fight:boss-arena', result: 'won' } }]);
  assert.deepEqual([check('boss-arena', 'active'), check('boss-arena', 'won'), check('boss-arena', 'lost')], [false, true, false]);
  assert.equal(session.status('after-boss'), 'available', '遭遇胜利后自动刷新任务可用状态');

  // Run 2 replay: won -> active -> won
  session.applyStoryCommands([{
    type: 'encounter',
    encounter: { id: 'story:2:fight:boss-arena', definitionId: 'boss-arena', map: 'camp', status: 'active', spawns: [] },
  }]);
  assert.deepEqual([check('boss-arena', 'active'), check('boss-arena', 'won'), check('boss-arena', 'lost')], [true, false, false]);
  assert.equal(session.status('after-boss'), 'locked', '重播遭遇回到 active 后条件立即失效');

  session.applyStoryCommands([{ type: 'world', command: { kind: 'encounter-result', id: 'story:2:fight:boss-arena', result: 'won' } }]);
  assert.deepEqual([check('boss-arena', 'active'), check('boss-arena', 'won'), check('boss-arena', 'lost')], [false, true, false]);
  assert.equal(session.status('after-boss'), 'available');

  // Run 3 replay: lost
  session.applyStoryCommands([{
    type: 'encounter',
    encounter: { id: 'story:3:fight:boss-arena', definitionId: 'boss-arena', map: 'camp', status: 'active', spawns: [] },
  }]);
  session.applyStoryCommands([{ type: 'world', command: { kind: 'encounter-result', id: 'story:3:fight:boss-arena', result: 'lost' } }]);
  assert.deepEqual([check('boss-arena', 'active'), check('boss-arena', 'won'), check('boss-arena', 'lost')], [false, false, true]);
  assert.equal(session.status('after-boss'), 'locked');

  // Direct encounter command without definitionId
  session.applyStoryCommands([{
    type: 'encounter',
    encounter: { id: 'direct-enc', map: 'camp', status: 'active', spawns: [] },
  }]);
  assert.equal(check('direct-enc', 'active'), true);
  session.applyStoryCommands([{ type: 'world', command: { kind: 'encounter-result', id: 'direct-enc', result: 'won' } }]);
  assert.equal(check('direct-enc', 'won'), true);
});

function validationCampaign(): Campaign {
  return {
    version: 2,
    contentVersion: 1,
    start: { map: 'camp', actor: 'hero', x: 16, y: 16, facing: 'south', script: 'event-start' },
    scripts: {
      'event-start': {
        owner: { kind: 'event', event: 'event-start' },
        entry: 'fight',
        nodes: [
          {
            id: 'fight',
            presentation: [],
            commands: [
              { type: 'exp-give', amount: 500 },
              { type: 'encounter', encounter: { id: 'cmd-enc', map: 'camp', status: 'active', spawns: [{ id: 's1', enemyId: 'slime', x: 16, y: 16 }] } },
              { type: 'world', command: { kind: 'encounter', encounter: { id: 'world-enc', map: 'camp', status: 'active', spawns: [{ id: 's2', enemyId: 'slime', x: 24, y: 16 }] } } },
            ],
            exit: {
              type: 'waitEncounter',
              encounter: { id: 'wait-enc', map: 'camp', status: 'active', spawns: [{ id: 's3', enemyId: 'slime', x: 32, y: 16 }] },
              outcomes: { won: { script: 'event-start', node: 'done' } },
            },
          },
          { id: 'done', presentation: [], commands: [], exit: { type: 'end' } },
        ],
      },
      'event-after': {
        owner: { kind: 'event', event: 'event-after' },
        entry: 'done',
        nodes: [{ id: 'done', presentation: [], commands: [], exit: { type: 'end' } }],
      },
    },
    questGroups: [{ id: 'g-main', title: '主线', kind: 'main', questIds: ['q-main'] }],
    quests: [{
      id: 'q-main', groupId: 'g-main', eventIds: [], nextQuestIds: [], storyEventIds: ['event-after', 'event-start'],
      title: '主线', description: '说明', giver: 'hero',
      guidance: { available: '接取', active: '进行' }, goals: [], completion: 'talk',
      availableWhen: { type: 'encounter', encounter: 'cmd-enc', status: 'active' },
      progressText: '继续', completeText: '完成',
    }],
    placements: [],
    events: [
      { id: 'event-start', source: 'start', script: 'event-start', questIds: [], storyQuestIds: ['q-main'] },
      {
        id: 'event-after', source: 'battle', battleTrigger: { kind: 'encounter', encounter: 'wait-enc' }, script: 'event-after',
        questIds: [], storyQuestIds: ['q-main'],
        condition: {
          type: 'all',
          conditions: [
            { type: 'encounter', encounter: 'wait-enc', status: 'won' },
            { type: 'not', condition: { type: 'encounter', encounter: 'world-enc', status: 'lost' } },
          ],
        },
      },
    ],
  };
}

test('parseCampaign validates encounter conditions, declared encounter IDs, and exp-give bounds', () => {
  const valid = validationCampaign();
  assert.doesNotThrow(() => parseCampaign(valid));

  for (const status of ['prepared', 'idle', '']) {
    const badStatus = structuredClone(valid);
    badStatus.events[1]!.condition = { type: 'encounter', encounter: 'wait-enc', status } as unknown as StoryCondition;
    assert.throws(() => parseCampaign(badStatus), /active\/won\/lost/);
  }

  const emptyId = structuredClone(valid);
  emptyId.events[1]!.condition = { type: 'encounter', encounter: '', status: 'won' };
  assert.throws(() => parseCampaign(emptyId), /不能为空/);

  const unknownId = structuredClone(valid);
  unknownId.events[1]!.condition = { type: 'encounter', encounter: 'missing-encounter', status: 'won' };
  assert.throws(() => parseCampaign(unknownId), /条件遭遇不存在 missing-encounter/);

  const safeMax = structuredClone(valid);
  safeMax.scripts['event-start']!.nodes[0]!.commands[0] = { type: 'exp-give', amount: Number.MAX_SAFE_INTEGER };
  assert.doesNotThrow(() => parseCampaign(safeMax));

  for (const amount of [0, -10, 1.5, Number.MAX_SAFE_INTEGER + 2]) {
    const badAmount = structuredClone(valid);
    badAmount.scripts['event-start']!.nodes[0]!.commands[0] = { type: 'exp-give', amount };
    assert.throws(() => parseCampaign(badAmount), /整数/);
  }

  // itemDropRules validation in parseCampaign
  const withDropRule = structuredClone(valid);
  withDropRule.itemDropRules = [{ id: 'rule-key-1', item: 'key', quantity: 1, condition: { type: 'encounter', encounter: 'wait-enc', status: 'won' } }];
  assert.doesNotThrow(() => parseCampaign(withDropRule));

  const dupDropRule = structuredClone(withDropRule);
  dupDropRule.itemDropRules!.push({ id: 'rule-key-1', item: 'key', quantity: 1, condition: { type: 'always', value: true } });
  assert.throws(() => parseCampaign(dupDropRule), /标识重复/);

  const unknownCondDropRule = structuredClone(withDropRule);
  unknownCondDropRule.itemDropRules![0]!.condition = { type: 'encounter', encounter: 'missing-rule-enc', status: 'won' };
  assert.throws(() => parseCampaign(unknownCondDropRule), /条件遭遇不存在 missing-rule-enc/);

  for (const quantity of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 2]) {
    const badQty = structuredClone(withDropRule);
    badQty.itemDropRules![0]!.quantity = quantity;
    assert.throws(() => parseCampaign(badQty), /整数/);
  }
});

test('validateContentRelations cross-checks encounter conditions across campaign and map entities', () => {
  const read = <T>(file: string): T => JSON.parse(readFileSync(new URL(`../public/content/${file}.json`, import.meta.url), 'utf8')) as T;
  const items = read<ItemCatalog>('items');
  const wardrobe = read<WardrobeCatalog>('wardrobe');
  const battle = read<BattleCatalog>('battle');
  const audio = read<AudioCatalog>('audio');
  const firstEnemy = battle.enemies[0]!;
  const campaign = validationCampaign();
  campaign.scripts['event-start']!.nodes[0]!.commands[1] = {
    type: 'encounter',
    encounter: { id: 'cmd-enc', map: 'camp', status: 'active', spawns: [{ id: 's1', enemyId: firstEnemy.id, x: 16, y: 16 }] },
  };
  campaign.scripts['event-start']!.nodes[0]!.commands[2] = {
    type: 'world',
    command: { kind: 'encounter', encounter: { id: 'world-enc', map: 'camp', status: 'active', spawns: [{ id: 's2', enemyId: firstEnemy.id, x: 24, y: 16 }] } },
  };
  const exit = campaign.scripts['event-start']!.nodes[0]!.exit;
  if (exit.type === 'waitEncounter') exit.encounter.spawns = [{ id: 's3', enemyId: firstEnemy.id, x: 32, y: 16 }];

  const map: WorldMap = {
    climate: 'sheltered' as const,
    id: 'camp', name: '营地', width: 64, height: 64, tileSize: 16, columns: 4, rows: 4,
    blocked: Array<boolean>(16).fill(false), ground: 'assets/maps/camp.png', canopy: 'assets/maps/camp.png',
    features: [],
    entities: [{ id: 'flag-post', actor: 'hero', x: 16, y: 16, condition: { type: 'encounter', encounter: 'wait-enc', status: 'won' } }],
    exits: [],
  };
  const world: WorldIndex = {
    version: 1,
    maps: [{ id: 'camp', name: '营地', file: 'content/maps/camp.json' }],
    actors: { hero: { id: 'hero', name: '主角', description: '', clips: {}, portrait: null } },
    portraits: {},
    props: [],
  };
  const miniAudio: AudioCatalog = {
    ...audio,
    version: AUDIO_CATALOG_VERSION,
    maps: { camp: { music: null, ambience: null } },
  };
  const maps = new Map<string, WorldMap>([['camp', map]]);
  assert.doesNotThrow(() => validateContentRelations({ world, battle, campaign, items, wardrobe, audio: miniAudio, maps }));

  const badMap = structuredClone(map);
  badMap.entities[0]!.condition = { type: 'encounter', encounter: 'missing-map-enc', status: 'won' };
  assert.throws(
    () => validateContentRelations({ world, battle, campaign, items, wardrobe, audio: miniAudio, maps: new Map([['camp', badMap]]) }),
    /条件遭遇不存在 missing-map-enc/,
  );

  const badCampaign = structuredClone(campaign);
  badCampaign.events[1]!.condition = { type: 'encounter', encounter: 'missing-event-enc', status: 'active' };
  assert.throws(
    () => validateContentRelations({ world, battle, campaign: badCampaign, items, wardrobe, audio: miniAudio, maps }),
    /条件遭遇不存在 missing-event-enc/,
  );

  const firstItemId = Object.keys(items.items)[0]!;
  const withDropRule = structuredClone(campaign);
  withDropRule.itemDropRules = [{ id: 'rule-1', item: firstItemId, quantity: 1, condition: { type: 'encounter', encounter: 'wait-enc', status: 'won' } }];
  assert.doesNotThrow(() => validateStoryItems(withDropRule, items));
  assert.doesNotThrow(() => validateContentRelations({ world, battle, campaign: withDropRule, items, wardrobe, audio: miniAudio, maps }));

  const unknownItemRule = structuredClone(withDropRule);
  unknownItemRule.itemDropRules![0]!.item = 'no-such-item';
  assert.throws(() => validateStoryItems(unknownItemRule, items), /掉落规则物品不存在 no-such-item/);
  assert.throws(
    () => validateContentRelations({ world, battle, campaign: unknownItemRule, items, wardrobe, audio: miniAudio, maps }),
    /物品掉落规则物品不存在 no-such-item/,
  );

  const badRuleEnc = structuredClone(withDropRule);
  badRuleEnc.itemDropRules![0]!.condition = { type: 'encounter', encounter: 'missing-drop-enc', status: 'won' };
  assert.throws(
    () => validateContentRelations({ world, battle, campaign: badRuleEnc, items, wardrobe, audio: miniAudio, maps }),
    /条件遭遇不存在 missing-drop-enc/,
  );
});
