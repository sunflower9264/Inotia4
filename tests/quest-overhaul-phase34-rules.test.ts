import assert from 'node:assert/strict';
import test from 'node:test';
import { parseCampaign } from '../src/application/world-campaign-validation.ts';
import type { Campaign, CampaignQuest } from '../src/domain/campaign.ts';
import type { ActorDefinition } from '../src/domain/content.ts';
import type { ItemCatalog, ItemDefinition } from '../src/domain/items.ts';
import { Session } from '../src/domain/session.ts';
import type { StoryCondition } from '../src/domain/story-condition.ts';
import type { StoryCommand, StoryEvent, StoryNode } from '../src/domain/story-graph.ts';
import { StoryRuntime, type StoryNodeCommit } from '../src/domain/story-runtime.ts';

function makeItem(name: string): ItemDefinition {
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
      'memory-shard': makeItem('记忆碎片'),
      'weapon-scrap': makeItem('被遗弃的武器'),
      'bat-wing': makeItem('邪恶的蝙蝠翼'),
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

function makeQuest(id: string, patch: Partial<CampaignQuest> = {}): CampaignQuest {
  return {
    id,
    groupId: 'g-rules',
    eventIds: [],
    nextQuestIds: [],
    storyEventIds: [],
    title: id,
    description: id,
    giver: 'npc',
    guidance: { available: '接取', active: '进行' },
    goals: [{ id: 'objective', kind: 'item', target: 'weapon-scrap', quantity: 3 }],
    completion: 'all',
    handoverItems: [{ item: 'weapon-scrap', quantity: 3 }],
    rewards: { experience: 120, money: 50, items: [] },
    progressText: '继续',
    completeText: '完成',
    ...patch,
  };
}

function node(id: string, commands: StoryCommand[] = [], exit: StoryNode['exit'] = { type: 'end' }): StoryNode {
  return { id, presentation: [], commands, exit };
}

function waitEncounterExit(
  scriptName: string,
  encounterId: string,
  wonNode: string,
  lostNode: string,
): StoryNode['exit'] {
  return {
    type: 'waitEncounter',
    encounter: {
      id: encounterId,
      map: 'camp',
      status: 'prepared',
      spawns: [{ id: 'enemy-0', enemyId: 'enemy-rules-target-1', x: 64, y: 64 }],
    },
    outcomes: {
      won: { script: scriptName, node: wonNode },
      lost: { script: scriptName, node: lostNode },
    },
  };
}

function branchToFlag(scriptName: string, flag: string, thenNode: string, otherwiseNode: string): StoryNode['exit'] {
  return {
    type: 'branch',
    condition: { type: 'flag', flag, value: true },
    then: { script: scriptName, node: thenNode },
    otherwise: { script: scriptName, node: otherwiseNode },
  };
}

function branchToQuest(
  scriptName: string,
  questId: string,
  thenNode: string,
  otherwiseNode: string,
): StoryNode['exit'] {
  return {
    type: 'branch',
    condition: { type: 'quest', quest: questId, status: 'completed' },
    then: { script: scriptName, node: thenNode },
    otherwise: { script: scriptName, node: otherwiseNode },
  };
}

function questEvent(id: string, script: string, questIds: string[]): StoryEvent {
  return { id, source: 'event', script, questIds: [...questIds].sort(), storyQuestIds: [] };
}

function makeCampaign(overrides: {
  quests: CampaignQuest[];
  scripts: Campaign['scripts'];
  events: StoryEvent[];
  enemyRules?: Campaign['enemyRules'];
}): Campaign {
  const startNode: StoryNode = { id: 'end', presentation: [], commands: [], exit: { type: 'end' } };
  const questIds = overrides.quests.map(quest => quest.id).sort();
  return {
    version: 2,
    contentVersion: 1,
    start: { map: 'camp', x: 32, y: 32, actor: 'hero', facing: 'south', script: 'event-start' },
    scripts: {
      'event-start': { owner: { kind: 'event', event: 'ev-start' }, entry: 'end', nodes: [startNode] },
      ...overrides.scripts,
    },
    questGroups: [{ id: 'g-rules', title: '规则', kind: 'side', questIds }],
    quests: overrides.quests,
    placements: [],
    events: [
      { id: 'ev-start', source: 'event', script: 'event-start', questIds: [], storyQuestIds: [], storyRole: 'world' },
      ...overrides.events,
    ],
    ...(overrides.enemyRules ? { enemyRules: overrides.enemyRules } : {}),
  };
}

function createSession(campaign: Campaign): Session {
  return new Session(
    campaign,
    { level: 1, health: 100, maxHealth: 100, mana: 50, maxMana: 50, experience: 0, nextLevelExperience: 100 },
    { classId: 'warrior', appearance: makeActor('hero', '主角') },
    makeItemCatalog(),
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
    evaluate: (condition: StoryCondition) => session.evaluateCondition(condition),
  });
}

function activeEncounterIds(session: Session): string[] {
  return session.storyWorld.activeEncounters.map(encounter => encounter.definitionId ?? encounter.id);
}

async function resolveWaiting(runtime: StoryRuntime, outcome: 'won' | 'lost'): Promise<void> {
  const waiting = runtime.snapshot().runs.find(run => run.status === 'waiting' && run.waiting !== undefined);
  assert.ok(waiting?.waiting, '应有一个等待遭遇战的剧情运行');
  const encounterId = waiting.waiting.encounter;
  await runtime.encounterResult(encounterId, outcome, `rule:${encounterId}:${outcome}`);
}

test('规则测试：双波遭遇第一波获胜后才开启第二波，败退不会推进任务', async () => {
  const campaign = parseCampaign(makeCampaign({
    quests: [
      makeQuest('q-wave', {
        completion: 'story',
        goals: [],
        handoverItems: [],
        eventIds: ['ev-wave-guard'],
        rewards: { experience: 0, money: 0, items: [] },
      }),
    ],
    scripts: {
      'event-wave-guard': {
        owner: { kind: 'event', event: 'ev-wave-guard' },
        entry: 'scene-1',
        nodes: [
          node('scene-1', [], waitEncounterExit('event-wave-guard', 'wave1', 'wave-broken', 'battle-lost')),
          node('wave-broken', [], waitEncounterExit('event-wave-guard', 'wave2', 'battle-won', 'battle-lost')),
          node('battle-won', [
            { type: 'flag', flag: 'p4-q285-guard-cleared', value: true },
            { type: 'quest', command: { type: 'script-ready', quest: 'q-wave' } },
          ]),
          node('battle-lost'),
        ],
      },
    },
    events: [questEvent('ev-wave-guard', 'event-wave-guard', ['q-wave'])],
  }));

  const session = createSession(campaign);
  const runtime = createRuntime(campaign, session);
  session.accept('q-wave');
  assert.equal(session.status('q-wave'), 'active');

  await runtime.start('event-wave-guard');
  assert.deepEqual(activeEncounterIds(session), ['wave1']);
  assert.equal(session.status('q-wave'), 'active');

  await resolveWaiting(runtime, 'lost');
  assert.deepEqual(activeEncounterIds(session), []);
  assert.equal(session.status('q-wave'), 'active', '第一波败退后任务仍保持进行中');
  assert.equal(session.flags.has('p4-q285-guard-cleared'), false);

  await runtime.start('event-wave-guard');
  assert.deepEqual(activeEncounterIds(session), ['wave1']);
  await resolveWaiting(runtime, 'won');
  assert.deepEqual(activeEncounterIds(session), ['wave2'], '第一波获胜后必须开启第二波');
  assert.equal(session.status('q-wave'), 'active', '第一波获胜不应直接让任务 ready');
  assert.equal(session.flags.has('p4-q285-guard-cleared'), false);

  await resolveWaiting(runtime, 'lost');
  assert.deepEqual(activeEncounterIds(session), []);
  assert.equal(session.status('q-wave'), 'active', '第二波败退也不应 ready');

  await runtime.start('event-wave-guard');
  await resolveWaiting(runtime, 'won');
  assert.deepEqual(activeEncounterIds(session), ['wave2']);
  await resolveWaiting(runtime, 'won');
  assert.deepEqual(activeEncounterIds(session), []);
  assert.equal(session.flags.has('p4-q285-guard-cleared'), true);
  assert.equal(session.status('q-wave'), 'ready');
});

test('规则测试：双点狩猎不限顺序且原生敌人只在任务进行且未夺结晶时屏蔽', async () => {
  const orderScript = (side: 'snakes' | 'etherin') => {
    const scriptName = `event-order-${side}`;
    const otherFlag = side === 'snakes' ? 'order-crystal-secured' : 'order-snakes-secured';
    return {
      owner: { kind: 'event' as const, event: `ev-order-${side}` },
      entry: 'scene-1',
      nodes: [
        node('scene-1', [], waitEncounterExit(scriptName, `${side}-battle`, 'battle-won', 'battle-lost')),
        node('battle-won', [
          { type: 'flag', flag: `order-${side === 'snakes' ? 'snakes' : 'crystal'}-secured`, value: true },
        ], branchToFlag(scriptName, otherFlag, 'all-ready', 'partial')),
        node('battle-lost'),
        node('all-ready', [{ type: 'quest', command: { type: 'script-ready', quest: 'q-order' } }]),
        node('partial'),
      ],
    };
  };

  const buildOrderWorld = () => {
    const campaign = parseCampaign(makeCampaign({
      quests: [
        makeQuest('q-order', {
          completion: 'story',
          goals: [],
          handoverItems: [],
          eventIds: ['ev-order-etherin', 'ev-order-snakes'],
          rewards: { experience: 0, money: 0, items: [] },
        }),
      ],
      scripts: {
        'event-order-snakes': orderScript('snakes'),
        'event-order-etherin': orderScript('etherin'),
      },
      events: [
        questEvent('ev-order-snakes', 'event-order-snakes', ['q-order']),
        questEvent('ev-order-etherin', 'event-order-etherin', ['q-order']),
      ],
      enemyRules: [{
        id: 'rule-order-etherin-hold',
        map: 'white-valley-1',
        enemyId: 'enemy-etherin',
        condition: {
          type: 'not',
          condition: {
            type: 'all',
            conditions: [
              { type: 'quest', quest: 'q-order', status: 'active' },
              { type: 'not', condition: { type: 'flag', flag: 'order-crystal-secured', value: true } },
            ],
          },
        },
      }],
    }));
    const session = createSession(campaign);
    return { session, runtime: createRuntime(campaign, session) };
  };

  for (const first of ['snakes', 'etherin'] as const) {
    const { session, runtime } = buildOrderWorld();
    assert.equal(session.isEnemyAvailable('white-valley-1', 'enemy-etherin'), true, '任务未接取时原生艾特林可见');
    session.accept('q-order');
    assert.equal(session.status('q-order'), 'active');
    assert.equal(session.isEnemyAvailable('white-valley-1', 'enemy-etherin'), false,
      '任务进行且未夺结晶时应屏蔽原生艾特林');

    const second = first === 'snakes' ? 'etherin' : 'snakes';
    await runtime.start(`event-order-${first}`);
    assert.deepEqual(activeEncounterIds(session), [`${first}-battle`]);
    await resolveWaiting(runtime, 'lost');
    assert.equal(session.status('q-order'), 'active', '单点败退不推进任务');
    assert.equal(session.flags.has(`order-${first === 'snakes' ? 'snakes' : 'crystal'}-secured`), false);

    await runtime.start(`event-order-${first}`);
    await resolveWaiting(runtime, 'won');
    assert.equal(session.status('q-order'), 'active', '只拿到一份材料不得把任务推进为 ready');
    if (first === 'snakes') {
      assert.equal(session.isEnemyAvailable('white-valley-1', 'enemy-etherin'), false,
        '只完成雪蛇点时仍应屏蔽原生艾特林');
    } else {
      assert.equal(session.isEnemyAvailable('white-valley-1', 'enemy-etherin'), true,
        '拿到结晶后应立即恢复原生艾特林');
    }

    await runtime.start(`event-order-${second}`);
    assert.deepEqual(activeEncounterIds(session), [`${second}-battle`]);
    await resolveWaiting(runtime, 'won');
    assert.equal(session.status('q-order'), 'ready');
    assert.equal(session.isEnemyAvailable('white-valley-1', 'enemy-etherin'), true);
  }
});

test('规则测试：记忆祭坛一次结清两条就绪任务并召出 Boss 遭遇', async () => {
  const campaign = parseCampaign(makeCampaign({
    quests: [
      makeQuest('q-memory-kill', {
        goals: [{ id: 'ghost', kind: 'defeat', target: 'enemy-ghost', quantity: 2 }],
        handoverItems: [],
        eventIds: ['ev-memory-altar'],
        rewards: { experience: 0, money: 7, items: [] },
      }),
      makeQuest('q-memory-pieces', {
        goals: [{ id: 'pieces', kind: 'item', target: 'memory-shard', quantity: 4 }],
        handoverItems: [{ item: 'memory-shard', quantity: 4 }],
        eventIds: ['ev-memory-altar'],
        rewards: { experience: 0, money: 11, items: [] },
      }),
    ],
    scripts: {
      'event-memory-altar': {
        owner: { kind: 'event', event: 'ev-memory-altar' },
        entry: 'scene-1',
        nodes: [
          node('scene-1', [], branchToQuest('event-memory-altar', 'q-memory-kill', 'scene-4', 'scene-2')),
          node('scene-2', [
            { type: 'quest', command: { type: 'script-complete', quest: 'q-memory-kill' } },
          ], { type: 'next', target: { script: 'event-memory-altar', node: 'scene-4' } }),
          node('scene-4', [], branchToQuest('event-memory-altar', 'q-memory-pieces', 'scene-7', 'scene-5')),
          node('scene-5', [
            { type: 'quest', command: { type: 'script-complete', quest: 'q-memory-pieces' } },
          ], { type: 'next', target: { script: 'event-memory-altar', node: 'scene-7' } }),
          node('scene-7', [], { type: 'next', target: { script: 'event-memory-altar', node: 'done' } }),
          node('done', [], waitEncounterExit('event-memory-altar', 'boss', 'battle-won', 'battle-lost')),
          node('battle-won'),
          node('battle-lost'),
        ],
      },
    },
    events: [{
      ...questEvent('ev-memory-altar', 'event-memory-altar', ['q-memory-kill', 'q-memory-pieces']),
      condition: {
        type: 'all',
        conditions: [
          { type: 'quest', quest: 'q-memory-kill', status: 'ready' },
          { type: 'quest', quest: 'q-memory-pieces', status: 'ready' },
        ],
      },
    }],
  }));

  const session = createSession(campaign);
  const runtime = createRuntime(campaign, session);
  const event = campaign.events.find(entry => entry.id === 'ev-memory-altar');
  assert.ok(event?.condition, '祭坛事件应有双就绪条件');
  session.accept('q-memory-kill');
  session.accept('q-memory-pieces');
  session.bag.add('memory-shard', 4);
  session.refresh();
  assert.equal(session.status('q-memory-pieces'), 'ready');
  assert.equal(session.status('q-memory-kill'), 'active');
  assert.equal(session.evaluateCondition(event.condition), false, '只有一条任务就绪时祭坛条件不成立');

  session.enemyDefeated({ id: 'ghost-0', enemyId: 'enemy-ghost', x: 0, y: 0 });
  session.enemyDefeated({ id: 'ghost-1', enemyId: 'enemy-ghost', x: 0, y: 0 });
  assert.equal(session.status('q-memory-kill'), 'ready');
  assert.equal(session.evaluateCondition(event.condition), true, '两条任务都就绪时祭坛条件成立');

  await runtime.start('event-memory-altar');
  assert.equal(session.status('q-memory-kill'), 'completed');
  assert.equal(session.status('q-memory-pieces'), 'completed');
  assert.deepEqual(session.rewardReceiptFor('q-memory-kill'), { experience: 0, money: 70, items: [] });
  assert.deepEqual(session.rewardReceiptFor('q-memory-pieces'), { experience: 0, money: 110, items: [] });
  assert.equal(session.bag.count('memory-shard'), 0, '祭坛结算应扣除交付碎片');
  assert.deepEqual(activeEncounterIds(session), ['boss']);
  assert.equal(session.storyWorld.activeEncounters[0]?.spawns[0]?.enemyId, 'enemy-rules-target-1');
});

test('规则测试：终局双环 reset 在同一剧情提交中重置任务链的两个任务', async () => {
  const campaign = parseCampaign(makeCampaign({
    quests: [
      makeQuest('q-loop-weapons', {
        eventIds: ['ev-double-reset'],
        rewards: { experience: 0, money: 5, items: [] },
      }),
      makeQuest('q-loop-bounty', {
        goals: [{ id: 'wings', kind: 'item', target: 'bat-wing', quantity: 2 }],
        handoverItems: [{ item: 'bat-wing', quantity: 2 }],
        availableWhen: { type: 'quest', quest: 'q-loop-weapons', status: 'completed' },
        eventIds: ['ev-double-reset'],
        rewards: { experience: 0, money: 0, items: [] },
      }),
    ],
    scripts: {
      'event-double-reset': {
        owner: { kind: 'event', event: 'ev-double-reset' },
        entry: 'reset',
        nodes: [node('reset', [
          { type: 'quest', command: { type: 'reset', quest: 'q-loop-weapons' } },
          { type: 'quest', command: { type: 'reset', quest: 'q-loop-bounty' } },
        ])],
      },
    },
    events: [questEvent('ev-double-reset', 'event-double-reset', ['q-loop-bounty', 'q-loop-weapons'])],
  }));

  const session = createSession(campaign);
  const runtime = createRuntime(campaign, session);
  session.accept('q-loop-weapons');
  session.bag.add('weapon-scrap', 3);
  session.refresh();
  assert.equal(session.status('q-loop-weapons'), 'ready');
  assert.equal(session.complete('q-loop-weapons'), true);
  assert.equal(session.status('q-loop-weapons'), 'completed');
  assert.equal(session.status('q-loop-bounty'), 'available');

  session.accept('q-loop-bounty');
  session.bag.add('bat-wing', 2);
  session.refresh();
  assert.equal(session.status('q-loop-bounty'), 'ready');
  assert.equal(session.complete('q-loop-bounty'), true);
  assert.equal(session.status('q-loop-bounty'), 'completed');
  assert.equal(session.bag.count('weapon-scrap'), 0);
  assert.equal(session.bag.count('bat-wing'), 0);

  await runtime.start('event-double-reset');
  assert.notEqual(session.status('q-loop-weapons'), 'completed');
  assert.notEqual(session.status('q-loop-bounty'), 'completed');
  assert.equal(session.status('q-loop-weapons'), 'available');
  assert.equal(session.status('q-loop-bounty'), 'locked');
  assert.equal(session.questBook.state('q-loop-weapons')?.cycle, 1);
  assert.equal(session.questBook.state('q-loop-bounty')?.cycle, 1);
  assert.equal(session.questBook.completedCycles('q-loop-weapons'), 1);
  assert.equal(session.questBook.completedCycles('q-loop-bounty'), 1);
});