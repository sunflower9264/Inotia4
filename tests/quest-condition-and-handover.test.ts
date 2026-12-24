import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { BattleCatalog } from '../src/domain/battle.ts';
import type { Campaign, CampaignQuest } from '../src/domain/campaign.ts';
import { BattleCharacter, type CharacterStatsCatalog } from '../src/domain/character-stats.ts';
import type { ActorDefinition, StoryCondition, WorldIndex, WorldMap } from '../src/domain/content.ts';
import type { ItemCatalog, ItemDefinition } from '../src/domain/items.ts';
import { QuestBook, type QuestContext, type QuestRules } from '../src/domain/quest-book.ts';
import {
  SAVE_FORMAT,
  SaveSlots,
  captureSaveGame,
  restoreSaveGame,
  saveSummary,
  type SaveStorage,
} from '../src/domain/save-game.ts';
import { Session } from '../src/domain/session.ts';
import {
  evaluateStoryCondition,
  storyConditionReferences,
  type StoryConditionContext,
} from '../src/domain/story-condition.ts';
import type { StoryCommand, StoryNode } from '../src/domain/story-graph.ts';
import { StoryRuntime, type StoryNodeCommit } from '../src/domain/story-runtime.ts';
import { parseCampaign } from '../src/application/world-campaign-validation.ts';
import { validateStoryReferences } from '../src/application/story-reference-validation.ts';
import { buildStoryContractSnapshot } from '../tools/audit-story-contract.ts';

function makeConsumable(name: string): ItemDefinition {
  return {
    name,
    description: name,
    category: 'consumable',
    icon: 'assets/ui/icons/potion.png',
    groundSprite: { file: 'assets/ui/icons/potion.png', width: 16, height: 16, anchorX: 0.5, anchorY: 1 },
    kind: 'consumable',
    typeName: '消耗品',
    stackable: true,
    discardable: true,
    shortcut: true,
    level: 1,
    basePrice: 10,
    storeListed: false,
  };
}

function makeItemCatalog(): ItemCatalog {
  return {
    items: {
      'healing-potion-small': makeConsumable('恢复药水（小）'),
      'cave-rat-meat': makeConsumable('洞穴老鼠肉'),
      'resurrection-scroll': makeConsumable('复活卷轴'),
      'pass-token': makeConsumable('通行证'),
    },
    startingEquipment: {},
    startingInventory: [],
    startingShortcut: '',
    dualWieldClasses: [],
    merchantItems: [],
    classSkills: { warrior: [] },
    recipes: {},
  };
}

function makeActor(id: string, name: string): ActorDefinition {
  return { id, name, description: name, clips: {}, portrait: null };
}

function makeWorldAndMap(): { world: WorldIndex; maps: Map<string, WorldMap>; battle: BattleCatalog } {
  const map: WorldMap = {
    climate: 'sheltered' as const,
    id: 'village',
    name: '村庄',
    width: 160,
    height: 160,
    tileSize: 16,
    columns: 10,
    rows: 10,
    blocked: Array(100).fill(false),
    ground: 'assets/maps/ground.png',
    canopy: 'assets/maps/canopy.png',
    features: [],
    entities: [],
    exits: [{
      id: 'exit-north',
      x: 0,
      y: 0,
      width: 16,
      height: 16,
      destination: 'village',
      spawn: { x: 32, y: 32 },
      exitFacing: 'north',
      facing: 'south',
    }],
  };
  const world: WorldIndex = {
    version: 1,
    maps: [{ id: 'village', name: '村庄', file: 'content/maps/village.json' }],
    actors: {
      hero: makeActor('hero', '主角'),
      npc: makeActor('npc', '委托人'),
    },
    portraits: {},
    props: [],
  };
  const battle = JSON.parse(readFileSync(new URL('../public/content/battle.json', import.meta.url), 'utf8')) as BattleCatalog;
  return { world, maps: new Map([[map.id, map]]), battle };
}

function makeQuest(id: string, patch: Partial<CampaignQuest> = {}): CampaignQuest {
  return {
    id,
    groupId: 'g-side',
    eventIds: [],
    nextQuestIds: [],
    storyEventIds: [],
    title: id,
    description: id,
    giver: 'npc',
    guidance: { available: '接取', active: '进行' },
    goals: [{ id: 'objective', kind: 'item', target: 'cave-rat-meat', quantity: 4 }],
    completion: 'all',
    handoverItems: [{ item: 'cave-rat-meat', quantity: 4 }],
    rewards: { experience: 120, money: 50, items: [{ item: 'resurrection-scroll', quantity: 1 }] },
    progressText: '继续收集',
    completeText: '完成交付',
    ...patch,
  };
}

function makeCampaign(overrides: Partial<Campaign> = {}): Campaign {
  const startNode: StoryNode = { id: 'end', presentation: [], commands: [], exit: { type: 'end' } };
  return {
    version: 2,
    contentVersion: 1,
    start: { map: 'village', x: 32, y: 32, actor: 'hero', facing: 'south', script: 'event-start' },
    scripts: {
      'event-start': { owner: { kind: 'event', event: 'ev-start' }, entry: 'end', nodes: [startNode] },
      ...overrides.scripts,
    },
    questGroups: overrides.questGroups ?? [{ id: 'g-side', title: '支线', kind: 'side', questIds: ['q-rat-meat'] }],
    quests: overrides.quests ?? [makeQuest('q-rat-meat')],
    placements: overrides.placements ?? [],
    events: overrides.events ?? [
      { id: 'ev-start', source: 'event', script: 'event-start', questIds: [], storyQuestIds: [], storyRole: 'world' },
    ],
    ...(overrides.exitRules ? { exitRules: overrides.exitRules } : {}),
  };
}

function createSession(campaign: Campaign, items = makeItemCatalog()): Session {
  return new Session(
    campaign,
    { level: 1, health: 100, maxHealth: 100, mana: 50, maxMana: 50, experience: 0, nextLevelExperience: 100 },
    { classId: 'warrior', appearance: makeActor('hero', '主角') },
    items,
  );
}

function createRuntime(campaign: Campaign, session: Session): StoryRuntime {
  return new StoryRuntime(campaign, {
    prepare: async () => {},
    capture: () => undefined,
    present: async () => ({}),
    finish: async () => {},
    apply: (commit: StoryNodeCommit) => {
      session.applyStoryCommands(commit.commands, commit.checkpoint);
    },
    commit: () => {},
    rollback: () => {},
    evaluate: condition => session.evaluateCondition(condition),
  });
}

function memoryStorage(): SaveStorage {
  const entries = new Map<string, string>();
  return {
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => { entries.set(key, value); },
    removeItem: key => { entries.delete(key); },
  };
}

test('money and item StoryCondition boundaries hold via evaluateStoryCondition, Session.evaluateCondition, and StoryRuntime branches', async () => {
  const minimalCtx: StoryConditionContext = {
    questStatus: () => 'locked',
    eventStatus: () => 'idle',
    choice: () => undefined,
    flag: () => false,
    world: () => undefined,
  };
  assert.equal(evaluateStoryCondition({ type: 'money', atLeast: 1 }, minimalCtx), false, '缺省 money 上下文应安全返回 false');
  assert.equal(evaluateStoryCondition({ type: 'item', item: 'healing-potion-small', atLeast: 1 }, minimalCtx), false, '缺省 itemCount 上下文应安全返回 false');

  const refs = storyConditionReferences({
    type: 'all',
    conditions: [
      { type: 'money', atLeast: 2000 },
      { type: 'not', condition: { type: 'item', item: 'healing-potion-small', atLeast: 2 } },
      { type: 'any', conditions: [{ type: 'item', item: 'pass-token', atLeast: 1 }] },
    ],
  });
  assert.equal(refs.money, true);
  assert.deepEqual([...refs.items], ['healing-potion-small', 'pass-token']);

  const campaign = makeCampaign({
    scripts: {
      'event-check-money': {
        owner: { kind: 'event', event: 'ev-check-money' },
        entry: 'branch',
        nodes: [
          {
            id: 'branch',
            presentation: [],
            commands: [],
            exit: {
              type: 'branch',
              condition: { type: 'money', atLeast: 2000 },
              then: { script: 'event-check-money', node: 'rich' },
              otherwise: { script: 'event-check-money', node: 'poor' },
            },
          },
          { id: 'rich', presentation: [], commands: [{ type: 'flag', flag: 'paid-branch' }], exit: { type: 'end' } },
          { id: 'poor', presentation: [], commands: [{ type: 'flag', flag: 'short-money-branch' }], exit: { type: 'end' } },
        ],
      },
      'event-check-item': {
        owner: { kind: 'event', event: 'ev-check-item' },
        entry: 'branch',
        nodes: [
          {
            id: 'branch',
            presentation: [],
            commands: [],
            exit: {
              type: 'branch',
              condition: { type: 'item', item: 'healing-potion-small', atLeast: 2 },
              then: { script: 'event-check-item', node: 'enough' },
              otherwise: { script: 'event-check-item', node: 'lacking' },
            },
          },
          { id: 'enough', presentation: [], commands: [{ type: 'flag', flag: 'potion-enough' }], exit: { type: 'end' } },
          { id: 'lacking', presentation: [], commands: [{ type: 'flag', flag: 'potion-lacking' }], exit: { type: 'end' } },
        ],
      },
    },
    events: [
      { id: 'ev-start', source: 'event', script: 'event-start', questIds: [], storyQuestIds: [], storyRole: 'world' },
      { id: 'ev-check-money', source: 'event', script: 'event-check-money', questIds: [], storyQuestIds: [], storyRole: 'world' },
      { id: 'ev-check-item', source: 'event', script: 'event-check-item', questIds: [], storyQuestIds: [], storyRole: 'world' },
    ],
  });
  const parsed = parseCampaign(campaign);

  // money boundary: atLeast - 1, atLeast, atLeast + 1
  for (const [coins, expected, flag] of [
    [1999, false, 'short-money-branch'],
    [2000, true, 'paid-branch'],
    [2001, true, 'paid-branch'],
  ] as const) {
    const session = createSession(parsed);
    session.gainMoney(coins);
    assert.equal(session.evaluateCondition({ type: 'money', atLeast: 2000 }), expected);
    const runtime = createRuntime(parsed, session);
    await runtime.start('event-check-money');
    assert.equal(session.storyWorld.hasFlag(flag), true, `money=${coins} 应走 ${flag}`);
  }

  // item boundary: atLeast - 1, atLeast, atLeast + 1
  for (const [qty, expected, flag] of [
    [1, false, 'potion-lacking'],
    [2, true, 'potion-enough'],
    [3, true, 'potion-enough'],
  ] as const) {
    const session = createSession(parsed);
    session.bag.add('healing-potion-small', qty);
    assert.equal(session.evaluateCondition({ type: 'item', item: 'healing-potion-small', atLeast: 2 }), expected);
    const runtime = createRuntime(parsed, session);
    await runtime.start('event-check-item');
    assert.equal(session.storyWorld.hasFlag(flag), true, `item=${qty} 应走 ${flag}`);
  }
});

test('quests using money or item in availableWhen refresh cleanly on money, reward, and bag changes', () => {
  const campaign = makeCampaign({
    questGroups: [{ id: 'g-side', title: '支线', kind: 'side', questIds: ['q-payer', 'q-rich', 'q-token'] }],
    quests: [
      makeQuest('q-payer', {
        completion: 'talk',
        goals: [],
        handoverItems: [],
        rewards: { experience: 0, money: 15, items: [{ item: 'pass-token', quantity: 2 }] },
      }),
      makeQuest('q-rich', {
        completion: 'talk',
        goals: [],
        handoverItems: [],
        availableWhen: { type: 'money', atLeast: 100 },
      }),
      makeQuest('q-token', {
        completion: 'talk',
        goals: [],
        handoverItems: [],
        availableWhen: { type: 'item', item: 'pass-token', atLeast: 2 },
      }),
    ],
  });
  const session = createSession(parseCampaign(campaign));
  assert.equal(session.status('q-rich'), 'locked');
  assert.equal(session.status('q-token'), 'locked');

  session.gainMoney(99);
  assert.equal(session.status('q-rich'), 'locked');
  session.gainMoney(1);
  assert.equal(session.status('q-rich'), 'available');
  session.spendMoney(100);
  assert.equal(session.status('q-rich'), 'locked');

  session.bag.add('pass-token', 1);
  session.refresh();
  assert.equal(session.status('q-token'), 'locked');
  session.bag.add('pass-token', 1);
  session.refresh();
  assert.equal(session.status('q-token'), 'available');
  session.applyStoryCommands([{ type: 'item-take', item: 'pass-token', quantity: 2 }]);
  assert.equal(session.status('q-token'), 'locked');

  // Settling a quest that grants money (15 -> 150 copper) and items unlocks both conditioned quests immediately
  session.applyStoryCommands([{ type: 'quest', command: { type: 'script-complete', quest: 'q-payer' } }]);
  assert.equal(session.money, 150);
  assert.equal(session.status('q-rich'), 'available');
  assert.equal(session.status('q-token'), 'available');
});

test('validation rejects invalid atLeast, empty item, unknown item IDs, and invalid skipHandover usage', () => {
  const items = makeItemCatalog();
  const { world, maps, battle } = makeWorldAndMap();

  const campaignWithBranchCondition = (condition: unknown) => makeCampaign({
    scripts: {
      'event-probe': {
        owner: { kind: 'event', event: 'ev-probe' },
        entry: 'b',
        nodes: [
          {
            id: 'b',
            presentation: [],
            commands: [],
            exit: {
              type: 'branch',
              condition: condition as StoryCondition,
              then: { script: 'event-probe', node: 'done' },
              otherwise: { script: 'event-probe', node: 'done' },
            },
          },
          { id: 'done', presentation: [], commands: [], exit: { type: 'end' } },
        ],
      },
    },
    events: [
      { id: 'ev-start', source: 'event', script: 'event-start', questIds: [], storyQuestIds: [], storyRole: 'world' },
      { id: 'ev-probe', source: 'event', script: 'event-probe', questIds: [], storyQuestIds: [], storyRole: 'world' },
    ],
  });

  // Invalid money.atLeast: 0, -1, float, NaN
  for (const bad of [0, -1, 1.5, Number.NaN]) {
    assert.throws(() => parseCampaign(campaignWithBranchCondition({ type: 'money', atLeast: bad })), /内容无效/);
  }
  // Invalid item.atLeast: 0, -1, float; empty item
  for (const bad of [0, -1, 2.5]) {
    assert.throws(() => parseCampaign(campaignWithBranchCondition({ type: 'item', item: 'healing-potion-small', atLeast: bad })), /内容无效/);
  }
  assert.throws(() => parseCampaign(campaignWithBranchCondition({ type: 'item', item: '', atLeast: 1 })), /不能为空/);

  // Valid money & item pass both parseCampaign and validateStoryReferences
  const validCampaign = parseCampaign(campaignWithBranchCondition({
    type: 'all',
    conditions: [
      { type: 'money', atLeast: 500 },
      { type: 'item', item: 'healing-potion-small', atLeast: 2 },
    ],
  }));
  assert.doesNotThrow(() => validateStoryReferences(validCampaign, world, battle, maps, items));

  // Unknown item ID rejected in branch, availableWhen, event, placement, and exitRules
  const unknownBranch = parseCampaign(campaignWithBranchCondition({ type: 'item', item: 'ghost-potion', atLeast: 1 }));
  assert.throws(() => validateStoryReferences(unknownBranch, world, battle, maps, items), /条件物品不存在 ghost-potion/);

  const unknownAvailable = parseCampaign(makeCampaign({
    quests: [makeQuest('q-rat-meat', { availableWhen: { type: 'item', item: 'ghost-key', atLeast: 1 } })],
  }));
  assert.throws(() => validateStoryReferences(unknownAvailable, world, battle, maps, items), /条件物品不存在 ghost-key/);

  const unknownEvent = parseCampaign(makeCampaign({
    scripts: {
      'event-1': {
        owner: { kind: 'event', event: 'ev-1' },
        entry: 'end',
        nodes: [{ id: 'end', presentation: [], commands: [], exit: { type: 'end' } }],
      },
    },
    events: [
      { id: 'ev-start', source: 'event', script: 'event-start', questIds: [], storyQuestIds: [], storyRole: 'world' },
      { id: 'ev-1', source: 'map-entry', map: 'village', script: 'event-1', questIds: [], storyQuestIds: [], storyRole: 'world', condition: { type: 'item', item: 'ghost-ev-item', atLeast: 1 } },
    ],
  }));
  assert.throws(() => validateStoryReferences(unknownEvent, world, battle, maps, items), /条件物品不存在 ghost-ev-item/);

  const unknownPlacement = parseCampaign(makeCampaign({
    placements: [{ id: 'p-1', map: 'village', actor: 'npc', authority: 'static', x: 32, y: 32, condition: { type: 'item', item: 'ghost-place-item', atLeast: 1 } }],
  }));
  assert.throws(() => validateStoryReferences(unknownPlacement, world, battle, maps, items), /条件物品不存在 ghost-place-item/);

  const unknownExit = parseCampaign(makeCampaign({
    exitRules: [{ id: 'exit-north', map: 'village', condition: { type: 'item', item: 'ghost-exit-item', atLeast: 1 } }],
  }));
  assert.throws(() => validateStoryReferences(unknownExit, world, battle, maps, items), /条件物品不存在 ghost-exit-item/);

  // skipHandover schema checks on QuestCommand
  const campaignWithQuestCommand = (command: unknown) => makeCampaign({
    scripts: {
      'complete:q-rat-meat': {
        owner: { kind: 'quest', quest: 'q-rat-meat', role: 'complete' },
        entry: 'end',
        nodes: [{ id: 'end', presentation: [], commands: [{ type: 'quest', command } as StoryCommand], exit: { type: 'end' } }],
      },
    },
  });
  assert.doesNotThrow(() => parseCampaign(campaignWithQuestCommand({ type: 'script-complete', quest: 'q-rat-meat', skipHandover: true })));
  assert.doesNotThrow(() => parseCampaign(campaignWithQuestCommand({ type: 'script-complete', quest: 'q-rat-meat', skipHandover: false })));
  assert.throws(() => parseCampaign(campaignWithQuestCommand({ type: 'script-complete', quest: 'q-rat-meat', skipHandover: 'yes' })), /需要布尔值/);
  assert.throws(() => parseCampaign(campaignWithQuestCommand({ type: 'complete', quest: 'q-rat-meat', skipHandover: true })), /未定义字段/);
  assert.throws(() => parseCampaign(campaignWithQuestCommand({ type: 'accept', quest: 'q-rat-meat', skipHandover: true })), /未定义字段/);

  const repeatSkip = makeCampaign({
    questGroups: [{ id: 'g-side', title: '支线', kind: 'side', questIds: ['q-repeat'] }],
    quests: [makeQuest('q-repeat', { repeat: true })],
    scripts: {
      'complete:q-repeat': {
        owner: { kind: 'quest', quest: 'q-repeat', role: 'complete' },
        entry: 'end',
        nodes: [{
          id: 'end', presentation: [],
          commands: [{ type: 'quest', command: { type: 'script-complete', quest: 'q-repeat', skipHandover: true } } as StoryCommand],
          exit: { type: 'end' },
        }],
      },
    },
  });
  assert.throws(() => parseCampaign(repeatSkip), /可重复任务不能跳过交付物/);
});

test('script-complete with skipHandover succeeds for one-time quests, while repeatable quests are rejected and default settlement stays strict', () => {
  const campaign = parseCampaign(makeCampaign({
    questGroups: [{ id: 'g-side', title: '支线', kind: 'side', questIds: ['q-rat-meat', 'q-repeat'] }],
    quests: [
      makeQuest('q-rat-meat'),
      makeQuest('q-repeat', {
        repeat: true,
        rewards: { experience: 80, money: 20, items: [{ item: 'pass-token', quantity: 1 }] },
      }),
    ],
  }));

  // 1. skipHandover: true succeeds even with 0 handoverItems in bag, and preserves partial handoverItems if owned
  const altSession = createSession(campaign);
  altSession.bag.add('healing-potion-small', 2);
  altSession.bag.add('cave-rat-meat', 1); // partial handover item should NOT be removed when skipHandover is true
  altSession.applyStoryCommands([
    { type: 'item-take', item: 'healing-potion-small', quantity: 2 },
    { type: 'quest', command: { type: 'script-complete', quest: 'q-rat-meat', skipHandover: true } },
  ]);
  assert.equal(altSession.status('q-rat-meat'), 'completed');
  assert.equal(altSession.questBook.completedCycles('q-rat-meat'), 1);
  assert.equal(altSession.bag.count('healing-potion-small'), 0);
  assert.equal(altSession.bag.count('cave-rat-meat'), 1, 'skipHandover: true 不应扣除原 handoverItems');
  assert.equal(altSession.bag.count('resurrection-scroll'), 1, '仍应发放任务奖励物品');
  assert.equal(altSession.money, 500, '仍应按 moneyGain 发放任务奖励金币');
  assert.deepEqual(altSession.rewardReceiptFor('q-rat-meat'), {
    experience: 120,
    money: 500,
    items: [{ item: 'resurrection-scroll', quantity: 1 }],
  });

  // Calling script-complete again on already completed quest is a no-op with no duplicate rewards
  altSession.applyStoryCommands([
    { type: 'quest', command: { type: 'script-complete', quest: 'q-rat-meat', skipHandover: true } },
  ]);
  assert.equal(altSession.bag.count('resurrection-scroll'), 1);
  assert.equal(altSession.money, 500);
  assert.equal(altSession.questBook.completedCycles('q-rat-meat'), 1);

  // Repeatable quests must not skip handover: they would otherwise farm rewards every cycle.
  assert.throws(() => altSession.applyStoryCommands([
    { type: 'quest', command: { type: 'script-complete', quest: 'q-repeat', skipHandover: true } },
  ]), /可重复任务不能跳过交付物/);
  assert.equal(altSession.status('q-repeat'), 'available');
  assert.equal(altSession.bag.count('pass-token'), 0);

  // 2. Default script-complete and explicit skipHandover: false MUST fail when handoverItems are missing
  const strictSession = createSession(campaign);
  strictSession.accept('q-rat-meat');
  strictSession.bag.add('cave-rat-meat', 3);
  assert.throws(
    () => strictSession.applyStoryCommands([{ type: 'quest', command: { type: 'script-complete', quest: 'q-rat-meat' } }]),
    /交付物品 cave-rat-meat 不足/,
  );
  assert.throws(
    () => strictSession.applyStoryCommands([{ type: 'quest', command: { type: 'script-complete', quest: 'q-rat-meat', skipHandover: false } }]),
    /交付物品 cave-rat-meat 不足/,
  );
  assert.equal(strictSession.status('q-rat-meat'), 'active');
  assert.equal(strictSession.bag.count('cave-rat-meat'), 3);
  assert.equal(strictSession.rewardReceiptFor('q-rat-meat'), undefined);

  // 3. Normal complete MUST fail when handoverItems are missing (even on QuestBook directly with ready status)
  const bookInventory = new Map<string, number>();
  const bookContext: QuestContext = {
    classId: 'warrior',
    itemCount: id => bookInventory.get(id) ?? 0,
    questStatus: () => 'locked',
    eventStatus: () => 'idle',
    choice: () => undefined,
    flag: () => false,
    world: () => undefined,
  };
  const talkWithHandover: QuestRules = {
    id: 'q-handover',
    completion: 'talk',
    goals: [],
    handoverItems: [{ item: 'cave-rat-meat', quantity: 4 }],
    rewards: { experience: 50, money: 10, items: [{ item: 'resurrection-scroll', quantity: 1 }] },
  };
  const book = new QuestBook([talkWithHandover], () => bookContext, new Set());
  book.commit(book.plan({ type: 'accept', quest: 'q-handover' }));
  assert.equal(book.status('q-handover'), 'ready');
  assert.throws(() => book.plan({ type: 'complete', quest: 'q-handover' }), /交付物品 cave-rat-meat 不足/);

  // And when items are present, default script-complete removes them as usual
  strictSession.bag.add('cave-rat-meat', 1);
  strictSession.refresh();
  assert.equal(strictSession.status('q-rat-meat'), 'ready');
  strictSession.applyStoryCommands([{ type: 'quest', command: { type: 'script-complete', quest: 'q-rat-meat' } }]);
  assert.equal(strictSession.status('q-rat-meat'), 'completed');
  assert.equal(strictSession.bag.count('cave-rat-meat'), 0);
  assert.equal(strictSession.bag.count('resurrection-scroll'), 1);
});

test('audit-story-contract formats money/item conditions and script-complete skipHandover cleanly', () => {
  const campaign = parseCampaign(makeCampaign({
    scripts: {
      'offer:q-rat-meat': {
        owner: { kind: 'quest', quest: 'q-rat-meat', role: 'offer' },
        entry: 'check',
        nodes: [
          {
            id: 'check',
            presentation: [],
            commands: [],
            exit: {
              type: 'branch',
              condition: {
                type: 'all',
                conditions: [
                  { type: 'money', atLeast: 2000 },
                  { type: 'item', item: 'healing-potion-small', atLeast: 2 },
                ],
              },
              then: { script: 'offer:q-rat-meat', node: 'alt' },
              otherwise: { script: 'offer:q-rat-meat', node: 'normal' },
            },
          },
          {
            id: 'alt',
            presentation: [],
            commands: [{ type: 'quest', command: { type: 'script-complete', quest: 'q-rat-meat', skipHandover: true } }],
            exit: { type: 'end' },
          },
          {
            id: 'normal',
            presentation: [],
            commands: [{ type: 'quest', command: { type: 'script-complete', quest: 'q-rat-meat' } }],
            exit: { type: 'end' },
          },
        ],
      },
    },
  }));
  const snapshot = buildStoryContractSnapshot(campaign);
  assert.equal(
    snapshot.scripts['offer:q-rat-meat'].nodes.check.exit,
    'branch:(money>=2000&item:healing-potion-small>=2)?offer:q-rat-meat/alt:offer:q-rat-meat/normal',
  );
  assert.deepEqual(snapshot.scripts['offer:q-rat-meat'].nodes.alt.commands, ['quest:script-complete:q-rat-meat[skipHandover]']);
  assert.deepEqual(snapshot.scripts['offer:q-rat-meat'].nodes.normal.commands, ['quest:script-complete:q-rat-meat']);
});

test('save/load roundtrips cleanly after skipHandover settlement and condition branching', async () => {

  const read = <T>(name: string): T => JSON.parse(readFileSync(new URL(`../public/content/${name}.json`, import.meta.url), 'utf8')) as T;
  const realCampaign = read<Campaign>('campaign');
  const realItems = read<ItemCatalog>('items');
  const realStats = read<CharacterStatsCatalog>('character-stats');
  const realBattle = read<BattleCatalog>('battle');

  const createRealSession = () => new Session(
    realCampaign,
    undefined,
    undefined,
    realItems,
    new BattleCharacter('dark-knight', realStats, realItems),
    realBattle,
    realStats,
  );

  // Pick a real quest with handoverItems (quest-37: 瞎眼的鲸肯) and settle it via skipHandover: true
  const targetQuest = realCampaign.quests.find(quest => quest.id === 'quest-37')!;
  assert.ok(targetQuest.handoverItems && targetQuest.handoverItems.length > 0, 'quest-37 应有 handoverItems');

  const session = createRealSession();
  session.enterMap(realCampaign.start.map);
  const initialPotions = session.itemCount('healing-potion-s');
  session.gainMoney(2000);
  session.bag.add('healing-potion-s', 2);
  assert.equal(session.evaluateCondition({ type: 'money', atLeast: 2000 }), true);
  assert.equal(session.evaluateCondition({ type: 'item', item: 'healing-potion-s', atLeast: initialPotions + 2 }), true);

  session.applyStoryCommands([
    { type: 'item-take', item: 'healing-potion-s', quantity: 2 },
    { type: 'quest', command: { type: 'script-complete', quest: 'quest-37', skipHandover: true } },
  ]);
  assert.equal(session.status('quest-37'), 'completed');
  const expectedReceipt = session.rewardReceiptFor('quest-37');
  assert.ok(expectedReceipt);

  const slots = new SaveSlots<{ location: { map: string } }>(memoryStorage());
  const saved = captureSaveGame(
    session,
    { location: { map: realCampaign.start.map } },
    saveSummary(session, { id: realCampaign.start.map, name: '营地' }, { name: '黑暗骑士', portrait: 'assets/ui/menus/character-kiyan.png' }),
  );
  assert.equal(saved.format, SAVE_FORMAT);
  slots.write(1, saved);

  const reading = slots.inspect(1);
  assert.equal(reading.kind, 'ok');
  if (reading.kind !== 'ok') return;

  const loaded = createRealSession();
  restoreSaveGame(loaded, reading.game);
  assert.equal(loaded.status('quest-37'), 'completed');
  assert.equal(loaded.questBook.completedCycles('quest-37'), 1);
  assert.deepEqual(loaded.rewardReceiptFor('quest-37'), expectedReceipt);
  assert.equal(loaded.evaluateCondition({ type: 'money', atLeast: 2000 }), true);
  assert.equal(loaded.evaluateCondition({ type: 'item', item: 'healing-potion-s', atLeast: initialPotions + 1 }), false);
  assert.deepEqual(loaded.captureState(), session.captureState());
});
