import assert from 'node:assert/strict';
import test from 'node:test';
import { parseCampaign } from '../src/application/content-validation.ts';
import type { SessionState } from '../src/domain/session-state-snapshot.ts';
import type { StoryCommand } from '../src/domain/story-graph.ts';
import { createMiniQuestWorld } from './support/quest-mini-world.ts';
import { createStoryTestRuntime, type QuestHarnessContent } from './support/story-test-runtime.ts';

function createSegmentContent(): QuestHarnessContent {
  const mini = createMiniQuestWorld();
  const acceptNode = (id: string, quest: string) => ({
    id,
    presentation: [],
    commands: [{ type: 'quest' as const, command: { type: 'accept' as const, quest } }] as StoryCommand[],
    exit: { type: 'end' as const },
  });
  const questBase = {
    groupId: 'grp-segment',
    nextQuestIds: [],
    title: '',
    description: '',
    giver: 'captain',
    giverCharacterId: 'npc-captain',
    delivery: 'captain',
    deliveryCharacterId: 'npc-captain',
    guidance: { available: '', active: '' },
    availableWhen: { type: 'all' as const, conditions: [] },
    handoverItems: [],
    rewards: { experience: 0, money: 0, items: [] },
    offerScript: null,
    completeScript: null,
    progressText: '',
    completeText: '',
  };
  const campaign = parseCampaign({
    version: 2,
    contentVersion: 1,
    start: { map: 'camp', x: 64, y: 80, facing: 'south', actor: 'kiyan', script: 'event-start' },
    questGroups: [{ id: 'grp-segment', title: '段场景', kind: 'main', questIds: ['q-progress', 'q-talk'] }],
    quests: [
      {
        ...questBase,
        id: 'q-progress',
        title: '吹响两处号角',
        eventIds: ['ev-accept-progress'],
        storyEventIds: [],
        completion: 'all',
        repeat: false,
        goals: [{ id: 'horn', kind: 'interact', target: 'horn', characterId: 'npc-horn', quantity: 2, label: '警戒号角' }],
      },
      {
        ...questBase,
        id: 'q-talk',
        title: '向队长报到',
        eventIds: ['ev-accept-talk'],
        storyEventIds: [],
        completion: 'talk',
        repeat: false,
        goals: [],
      },
    ],
    placements: [],
    scripts: {
      'event-start': {
        owner: { kind: 'event', event: 'ev-start' },
        entry: 'done',
        nodes: [{ id: 'done', presentation: [], commands: [], exit: { type: 'end' } }],
      },
      'event-accept-progress': {
        owner: { kind: 'event', event: 'ev-accept-progress' },
        entry: 'accept',
        nodes: [acceptNode('accept', 'q-progress')],
      },
      'event-accept-talk': {
        owner: { kind: 'event', event: 'ev-accept-talk' },
        entry: 'accept',
        nodes: [acceptNode('accept', 'q-talk')],
      },
    },
    events: [
      {
        id: 'ev-start',
        source: 'start',
        script: 'event-start',
        questIds: [],
        storyQuestIds: [],
        storyRole: 'world',
        place: { type: 'fixed', map: 'camp', x: 64, y: 80, source: 'campaign-start' },
      },
      {
        id: 'ev-accept-progress',
        source: 'near',
        map: 'camp',
        near: 'captain',
        nearCharacterId: 'npc-captain',
        script: 'event-accept-progress',
        questIds: ['q-progress'],
        storyQuestIds: [],
        place: { type: 'fixed', map: 'camp', x: 64, y: 64, source: 'event-near' },
      },
      {
        id: 'ev-accept-talk',
        source: 'near',
        map: 'camp',
        near: 'captain',
        nearCharacterId: 'npc-captain',
        script: 'event-accept-talk',
        questIds: ['q-talk'],
        storyQuestIds: [],
        place: { type: 'fixed', map: 'camp', x: 64, y: 64, source: 'event-near' },
      },
    ],
  });
  return { ...mini, campaign };
}

const segmentContent = createSegmentContent();
const captain = segmentContent.maps.get('camp')!.entities.find(entity => entity.characterId === 'npc-captain')!;
const horns = segmentContent.maps.get('wilds')!.entities.filter(entity => entity.actor === 'horn');

function comparePersistentState(before: SessionState, after: SessionState, label: string): void {
  assert.deepEqual(after.questBook, before.questBook, `${label}：任务簿不一致`);
  assert.deepEqual(after.storyWorld, before.storyWorld, `${label}：剧情世界不一致`);
  assert.deepEqual(after.bag, before.bag, `${label}：背包不一致`);
  assert.equal(after.money, before.money, `${label}：金币不一致`);
  assert.deepEqual(after.factSequences, before.factSequences, `${label}：任务事实序号不一致`);
  assert.deepEqual(after.runtime.completedEvents, before.runtime.completedEvents, `${label}：已完成事件不一致`);
}

test('段场景存档往返：真实交互产生的进行中目标进度完整恢复', async () => {
  const h = createStoryTestRuntime(segmentContent);
  try {
    await h.interactWithEntity(captain, 'camp');
    assert.equal(h.session.status('q-progress'), 'active', '与队长交互后应接取进行中任务');
    assert.ok(h.session.runtimeState.completedEvents.includes('ev-accept-progress'));

    await h.interactWithEntity(horns[0]!, 'wilds');
    assert.equal(h.session.quests.get('q-progress')?.goals.horn, 1, '交互第一处号角应记录目标进度 1/2');
    assert.equal(h.session.status('q-progress'), 'active');

    const before = h.session.capturePersistentState();
    const { restored } = h.roundtripSaveLoad();
    try {
      const after = restored.session.capturePersistentState();
      comparePersistentState(before, after, '进行中');
      assert.equal(restored.session.status('q-progress'), 'active');
      assert.equal(restored.session.quests.get('q-progress')?.goals.horn, 1, '读档后目标进度应保持 1/2');
      assert.equal(restored.session.runtimeState.completedEvents.includes('ev-accept-progress'), true);
      assert.equal(restored.session.runtimeState.completedEvents.includes('ev-accept-talk'), false, '未交互的第二条接取事件不应被带入');
    } finally {
      restored.dispose();
    }
  } finally {
    h.dispose();
  }
});

test('段场景存档往返：真实交互接取的纯对话待交付状态完整恢复', async () => {
  const h = createStoryTestRuntime(segmentContent);
  try {
    await h.interactWithEntity(captain, 'camp');
    assert.equal(h.session.status('q-progress'), 'active');
    await h.interactWithEntity(captain, 'camp');
    assert.equal(h.session.status('q-talk'), 'ready', '纯对话任务接取后应处于待交付');
    assert.equal(h.session.status('q-progress'), 'active', '第二条接取事件不应改变已接取任务的进度状态');
    assert.ok(h.session.runtimeState.completedEvents.includes('ev-accept-talk'));

    const before = h.session.capturePersistentState();
    const { restored } = h.roundtripSaveLoad();
    try {
      const after = restored.session.capturePersistentState();
      comparePersistentState(before, after, '待交付');
      assert.equal(restored.session.status('q-talk'), 'ready');
      assert.equal(restored.session.runtimeState.completedEvents.includes('ev-accept-talk'), true);
    } finally {
      restored.dispose();
    }
  } finally {
    h.dispose();
  }
});