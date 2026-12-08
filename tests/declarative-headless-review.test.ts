import assert from 'node:assert/strict';
import test from 'node:test';
import { planQuestStart } from '../src/debug/quest-jump.ts';
import { questJumpHistory } from '../src/debug/quest-jump-history.ts';
import { buildHeadlessIndexes, positiveEventRefs } from '../src/debug/story-headless-content.ts';
import { placementMapsOfEvent } from '../src/debug/story-headless-parity.ts';
import { loadOfficialQuestContent } from './support/quest-e2e-harness.ts';
import { headlessContent, playthrough } from './helpers/story-playthrough.ts';
import { applyQuestStartPlan } from './helpers/quest-jump-fixture.ts';
import type { Campaign, CampaignQuest } from '../src/domain/campaign.ts';
import type { StoryCommand } from '../src/domain/story-graph.ts';

const campaign = headlessContent.campaign;

function mkQuest(id: string, extra: Partial<CampaignQuest> = {}): CampaignQuest {
  return {
    id, title: id, description: id, guidance: { available: id, active: id },
    progressText: id, completeText: id, goals: [],
    availableWhen: { type: 'always', value: true }, completion: 'story',
    ...extra,
  };
}

function emptyScript(_id: string): { entry: string; nodes: { id: string; presentation: never[]; commands: never[]; exit: { type: 'end' } }[] } {
  return { entry: 'n', nodes: [{ id: 'n', presentation: [], commands: [], exit: { type: 'end' } }] };
}

/** Synthetic campaign with a start event, a no-op prefix event, and a downstream availability switch. */
function noOpStartChainCampaign(options: { presentationOnPrefix?: boolean } = {}): Campaign {
  const prefixNodes = options.presentationOnPrefix
    ? [{
      id: 'n', presentation: [{ type: 'stage' as const, map: 'm1', x: 16, y: 16, playerVisible: true, cast: [] }],
      commands: [], exit: { type: 'end' as const },
    }]
    : emptyScript('s-noop').nodes;
  return {
    version: 2, contentVersion: 1,
    start: { map: 'm1', x: 16, y: 16, actor: 'kiyan', facing: 'south', script: 's-start' },
    quests: [mkQuest('q-target', {
      places: { available: { type: 'fixed', map: 'm1', x: 32, y: 32, source: 'test' } },
      delivery: 'npc-a', deliveryCharacterId: 'npc-a',
    })],
    questGroups: [{ id: 'g', title: 'g', kind: 'main', questIds: ['q-target'] }],
    placements: [],
    scripts: {
      's-start': emptyScript('s-start'),
      's-accept': {
        entry: 'n',
        nodes: [{ id: 'n', presentation: [], commands: [{ type: 'quest', command: { type: 'accept', quest: 'q-target' } }], exit: { type: 'end' } }],
      },
      's-noop': { entry: 'n', nodes: prefixNodes as never },
      's-noop-2': emptyScript('s-noop-2'),
      's-switch': {
        entry: 'n',
        nodes: [{
          id: 'n', presentation: [],
          commands: [{ type: 'world', command: { kind: 'enemy-availability', map: 'm1', enemyId: 'e1', available: true } }],
          exit: { type: 'end' },
        }],
      },
    },
    events: [
      { id: 'ev-start', source: 'start', script: 's-start' },
      { id: 'ev-accept', source: 'event', script: 's-accept', condition: { type: 'always', value: true } },
      { id: 'ev-noop', source: 'event', script: 's-noop', condition: { type: 'event', event: 'ev-start', status: 'completed' } },
      { id: 'ev-noop-2', source: 'event', script: 's-noop-2', condition: { type: 'event', event: 'ev-noop', status: 'completed' } },
      { id: 'ev-switch', source: 'event', script: 's-switch', condition: { type: 'event', event: 'ev-noop-2', status: 'completed' } },
    ],
  };
}

function availabilityCommands(history: { world: readonly StoryCommand[] }, enemyId: string): StoryCommand[] {
  return history.world.filter(command =>
    command.type === 'world' && command.command.kind === 'enemy-availability' && command.command.enemyId === enemyId);
}

test('debug jump step 6a walks a multi-hop no-op start chain exactly once', () => {
  const history = questJumpHistory(noOpStartChainCampaign(), 'q-target', 'available');
  assert.deepEqual(availabilityCommands(history, 'e1').length, 1, '下游刷怪开关只应写入一次');
  assert.equal(history.completedEvents.has('ev-noop'), true, '无操作前缀事件应记为已完成');
  assert.equal(history.completedEvents.has('ev-noop-2'), true, '多跳无操作链应逐跳推进');
  assert.equal(history.completedEvents.has('ev-switch'), true, '下游开关事件应记为已完成');
});

test('debug jump step 6a does not treat a presentation event as a no-op switch', () => {
  const history = questJumpHistory(noOpStartChainCampaign({ presentationOnPrefix: true }), 'q-target', 'available');
  assert.deepEqual(availabilityCommands(history, 'e1').length, 0, '有演出的事件不是无操作开关，不应静默吞掉它的下游链');
  assert.equal(history.completedEvents.has('ev-noop'), false);
});

test('declarative placement backfill recognizes not(event idle): quest-103 places npc-364 in shadow-hall', () => {
  const h = playthrough();
  try {
    const plan = planQuestStart(campaign, h.session, 'quest-103', 'ready');
    assert.ok(plan.conditionPatch.completedEvents.includes('event-156'), 'not(event-156 idle) 需要回填 event-156 完成');
    applyQuestStartPlan(h.session, plan);
    const placement = campaign.placements.find(entry => entry.id === 'quest-npc-npc-364');
    assert.ok(placement, 'npc-364 的声明式摆放存在');
    assert.equal(placement.map, 'shadow-hall');
    assert.equal(h.session.visible(placement), true, 'npc-364 应出现在 shadow-hall');
  } finally { h.director.dispose(); }
});

test('debug jump barrier projection hides prior entityRule obstacles without completing unrelated events', () => {
  const h = playthrough();
  try {
    const plan = planQuestStart(campaign, h.session, 'quest-146');
    assert.equal(plan.destination?.map, 'berkel-capital');
    applyQuestStartPlan(h.session, plan);
    assert.equal(
      h.session.isActorVisible('berkel-capital', {
        actor: 'barricade-a1eb664e', characterId: 'npc-120', authority: 'static',
      }),
      false,
      '跳转应投影前序剧情已清掉的路障',
    );
    assert.equal(
      h.session.runtimeState.completedEvents.includes('event-19'),
      false,
      '清障投影不得把无关的 event-19 写进 completedEvents',
    );
  } finally { h.director.dispose(); }
});

test('headless indexes source conditional registered placements from their declarative condition', () => {
  const official = loadOfficialQuestContent();
  const indexes = buildHeadlessIndexes(official);
  const npc318 = (indexes.eventsPlacingCharacter.get('npc-318') ?? []).map(event => event.id);
  assert.ok(npc318.includes('event-106'), 'npc-318 的 event-106 条件应登记为摆放事件');
  assert.equal(positiveEventRefs(campaign.placements.find(p => p.id === 'story-npc-318')!.condition).has('event-106'), true);

  const event106 = campaign.events.find(event => event.id === 'event-106');
  assert.ok(event106, 'event-106 存在');
  assert.ok(
    placementMapsOfEvent(campaign, event106).includes('fort-of-screams-floor-3-c78c50b3'),
    '摆放事件的现场地图应包含 fort-of-screams-floor-3',
  );

  // 负极性撤除事件不能当成“会摆放该角色”的事件登记。
  const clearer = campaign.events.find(event => event.id === 'event-113');
  assert.ok(clearer, 'event-113 存在');
  const placement318 = campaign.placements.find(entry => entry.id === 'story-npc-318')!;
  assert.equal(
    positiveEventRefs(placement318.condition).has('event-113'),
    false,
    'not(completed) 的撤除事件不应进入该摆放条件的正向事件引用',
  );
});

test('debug jump plan applies declarative NPC phases without leaking visit-only placement state', () => {
  const h = playthrough();
  try {
    const plan = planQuestStart(campaign, h.session, 'quest-124', 'ready');
    applyQuestStartPlan(h.session, plan);
    const placement = campaign.placements.find(entry => entry.id === 'story-npc-318');
    assert.ok(placement);
    assert.equal(h.session.visible(placement), true, 'npc-318 应按 event-106 阶段出现在要塞三层');
    // 摆放来自声明式世界规则，不应额外写入命令式 place 命令。
    assert.equal(
      plan.worldCommands.some(command => command.type === 'world' && command.command.kind === 'place'),
      false,
      '声明式摆放不应再产生 world:place 命令',
    );
  } finally { h.director.dispose(); }
});
