import assert from 'node:assert/strict';
import test from 'node:test';
import type { Campaign, CampaignQuest } from '../src/domain/campaign.ts';
import type { ChoiceOption } from '../src/domain/content.ts';
import { Session } from '../src/domain/session.ts';
import { StoryDirector, type StoryUI } from '../src/domain/story-director.ts';
import type { StoryPresentationPort } from '../src/domain/story-performance.ts';
import type { StoryCondition } from '../src/domain/story-condition.ts';
import type { StoryEvent, StoryNode, StoryScript } from '../src/domain/story-graph.ts';

const tick = () => new Promise<void>(resolve => setImmediate(resolve));

function makeUi(choose: () => string): StoryUI {
  return {
    async dialogue() {},
    async choice(_prompt: string, options: ChoiceOption[]) {
      const value = choose();
      const option = options.find(entry => entry.value === value);
      assert.ok(option, `合成剧情缺少预期选项：${value}`);
      return option;
    },
    async questPopup() {},
    closeDialogue() {},
    skipDialogue() {},
  };
}

function noopPresentation(): StoryPresentationPort {
  return {
    begin() {},
    async execute() {},
    async finish() {},
    async release() {},
  };
}

async function settle(director: StoryDirector): Promise<void> {
  for (let round = 0; round < 20; round++) {
    await tick();
    await director.whenIdle();
    if (!director.busy) {
      await tick();
      if (!director.busy) return;
    }
  }
  assert.fail('剧情导演在限定调度内未静止');
}

function makeQuest(id: string, patch: Partial<CampaignQuest> = {}): CampaignQuest {
  return {
    id,
    groupId: 'g-main',
    eventIds: [],
    storyEventIds: [],
    nextQuestIds: [],
    title: id,
    description: id,
    guidance: { available: id, active: id },
    completion: 'talk',
    repeat: false,
    goals: [],
    onAcceptItems: [],
    itemCompletion: 'all',
    availableWhen: { type: 'all', conditions: [] },
    handoverItems: [],
    rewards: { experience: 0, money: 0, items: [] },
    offerScript: null,
    completeScript: null,
    progressText: id,
    completeText: id,
    ...patch,
  };
}

function endNode(id = 'end'): StoryNode {
  return { id, presentation: [], commands: [], exit: { type: 'end' } };
}

function makeCampaign(options: {
  quests: CampaignQuest[];
  events: StoryEvent[];
  scripts: Record<string, StoryScript>;
}): Campaign {
  return {
    version: 2,
    contentVersion: 1,
    start: { map: 'synthetic-map', x: 16, y: 16, facing: 'south', actor: 'hero', script: 'start-script' },
    quests: options.quests,
    questGroups: [{ id: 'g-main', title: '主线', kind: 'main', questIds: options.quests.map(quest => quest.id) }],
    placements: [],
    events: options.events,
    scripts: options.scripts,
  };
}

function readyEventCampaign(readyCondition: StoryCondition): Campaign {
  const hunt = makeQuest('q-hunt', {
    completion: 'all',
    goals: [{ id: 'objective', kind: 'interact', target: 'npc-hunt', characterId: 'npc-hunt', quantity: 2, label: '调查线索' }],
  });
  return makeCampaign({
    quests: [hunt],
    events: [
      { id: 'ev-start', source: 'start', script: 'start-script' },
      {
        id: 'ev-ready',
        source: 'quest',
        script: 'ready-script',
        condition: readyCondition,
        place: { type: 'current' },
      },
    ],
    scripts: {
      'start-script': {
        entry: 'accept',
        nodes: [{
          id: 'accept',
          presentation: [],
          commands: [{ type: 'quest', command: { type: 'accept', quest: 'q-hunt' } }],
          exit: { type: 'end' },
        }],
      },
      'ready-script': {
        entry: 'settle',
        nodes: [
          {
            id: 'settle',
            presentation: [
              { type: 'dialogue', speaker: '', actor: null, portrait: null, presentation: 'narration', text: '线索都调查完了。' },
            ],
            commands: [{ type: 'quest', command: { type: 'script-complete', quest: 'q-hunt' } }],
            exit: { type: 'end' },
          },
        ],
      },
    },
  });
}

test('规则测试：任务进入 ready 会原地触发 quest 源事件并 script-complete 结算', async () => {
  const campaign = readyEventCampaign({ type: 'quest', quest: 'q-hunt', status: 'ready' });
  const session = new Session(campaign);
  const director = new StoryDirector(campaign, session, makeUi(() => ''), () => {}, noopPresentation());
  try {
    assert.equal(await director.start(), true);
    await settle(director);
    assert.equal(session.status('q-hunt'), 'active');

    assert.equal(session.interact('npc-hunt', 'npc-hunt', 'npc-hunt'), true);
    await settle(director);
    assert.equal(session.status('q-hunt'), 'active', '只调查 1 处时任务尚未 ready');
    assert.equal(director.runtime.eventStatus('ev-ready'), 'idle', '未 ready 时不得提前触发原地结算');

    assert.equal(session.interact('npc-hunt', 'npc-hunt', 'npc-hunt'), true);
    await settle(director);
    assert.equal(session.status('q-hunt'), 'completed', '任务 ready 后应由 quest 源事件原地结算');
    assert.equal(director.runtime.eventStatus('ev-ready'), 'completed');
  } finally {
    director.dispose();
  }
});

test('规则测试反例：quest 源事件条件不是 ready 时，任务进入 ready 不会触发脚本', async () => {
  const campaign = readyEventCampaign({ type: 'quest', quest: 'q-hunt', status: 'completed' });
  const session = new Session(campaign);
  const director = new StoryDirector(campaign, session, makeUi(() => ''), () => {}, noopPresentation());
  try {
    assert.equal(await director.start(), true);
    await settle(director);
    assert.equal(session.interact('npc-hunt', 'npc-hunt', 'npc-hunt'), true);
    assert.equal(session.interact('npc-hunt', 'npc-hunt', 'npc-hunt'), true);
    await settle(director);
    assert.equal(session.status('q-hunt'), 'ready', '条件不匹配时任务应停留在待交付');
    assert.equal(director.runtime.eventStatus('ev-ready'), 'idle');
    assert.equal(session.runtimeState.completedEvents.includes('ev-ready'), false);
  } finally {
    director.dispose();
  }
});

function branchCampaign(): Campaign {
  const branchQuest = makeQuest('q-branch', {
    completion: 'story',
    completeScript: 'complete:q-branch',
    completeText: '谢谢你，我不会说出去的。',
  });
  return makeCampaign({
    quests: [branchQuest],
    events: [
      { id: 'ev-start', source: 'start', script: 'start-script' },
      {
        id: 'ev-ready',
        source: 'interaction',
        key: 'npc-ready',
        condition: { type: 'quest', quest: 'q-branch', status: 'active' },
        script: 'ready-script',
      },
      {
        id: 'ev-deliver',
        source: 'interaction',
        key: 'npc-deliver',
        condition: { type: 'quest', quest: 'q-branch', status: 'ready' },
        script: 'complete:q-branch',
      },
    ],
    scripts: {
      'start-script': {
        entry: 'accept',
        nodes: [{
          id: 'accept',
          presentation: [],
          commands: [{ type: 'quest', command: { type: 'accept', quest: 'q-branch' } }],
          exit: { type: 'end' },
        }],
      },
      'ready-script': {
        entry: 'ready',
        nodes: [{
          id: 'ready',
          presentation: [],
          commands: [{ type: 'quest', command: { type: 'script-ready', quest: 'q-branch' } }],
          exit: { type: 'end' },
        }],
      },
      'complete:q-branch': {
        entry: 'choice',
        nodes: [
          {
            id: 'choice',
            presentation: [{
              type: 'choice',
              prompt: '怎么回答？',
              options: [
                { label: '顺着她的话', value: 'tease' },
                { label: '反问她', value: 'deny' },
              ],
            }],
            commands: [],
            exit: {
              type: 'choice',
              choice: 'q-branch-complete',
              cases: {
                tease: { script: 'complete:q-branch', node: 'tease' },
                deny: { script: 'complete:q-branch', node: 'deny' },
              },
            },
          },
          {
            id: 'tease',
            presentation: [
              { type: 'dialogue', speaker: '赫尔兰', actor: 'helen', text: '哼，算你识相。' },
            ],
            commands: [{ type: 'flag', flag: 'flag-teased', value: true }],
            exit: { type: 'next', target: { script: 'complete:q-branch', node: 'settle' } },
          },
          {
            id: 'deny',
            presentation: [
              { type: 'dialogue', speaker: '赫尔兰', actor: 'helen', text: '你少胡说！' },
            ],
            commands: [{ type: 'flag', flag: 'flag-denied', value: true }],
            exit: { type: 'next', target: { script: 'complete:q-branch', node: 'settle' } },
          },
          {
            id: 'settle',
            presentation: [],
            commands: [{ type: 'quest', command: { type: 'complete', quest: 'q-branch' } }],
            exit: { type: 'end' },
          },
        ],
      },
    },
  });
}

for (const variant of [
  { choice: 'tease', flag: 'flag-teased', otherFlag: 'flag-denied' },
  { choice: 'deny', flag: 'flag-denied', otherFlag: 'flag-teased' },
] as const) {
  test(`规则测试：交付选择 ${variant.choice} 只写对应旗标并完成任务`, async () => {
    const campaign = branchCampaign();
    const session = new Session(campaign);
    const director = new StoryDirector(campaign, session, makeUi(() => variant.choice), () => {}, noopPresentation());
    try {
      assert.equal(await director.start(), true);
      await settle(director);
      assert.equal(session.status('q-branch'), 'active');

      assert.equal(await director.notify('interaction', 'npc-deliver'), false, '未 ready 时交付事件不应触发');
      await settle(director);
      assert.equal(session.status('q-branch'), 'active');
      assert.equal(session.storyWorld.hasFlag(variant.flag), false);

      assert.equal(await director.notify('interaction', 'npc-ready'), true);
      await settle(director);
      assert.equal(session.status('q-branch'), 'ready');

      assert.equal(await director.notify('interaction', 'npc-deliver'), true);
      await settle(director);
      assert.equal(session.status('q-branch'), 'completed');
      assert.equal(session.storyWorld.choice('q-branch-complete'), variant.choice);
      assert.equal(session.storyWorld.hasFlag(variant.flag), true);
      assert.equal(session.storyWorld.hasFlag(variant.otherFlag), false);
    } finally {
      director.dispose();
    }
  });
}

function chainCampaign(nextAvailable: boolean): Campaign {
  const first = makeQuest('q-a', {
    completion: 'talk',
    completeScript: 'complete:q-a',
    nextQuestIds: ['q-b'],
  });
  const second = makeQuest('q-b', {
    completion: 'all',
    goals: [{ id: 'objective', kind: 'defeat', target: 'enemy-q-b', quantity: 1, label: '后续目标' }],
    availableWhen: nextAvailable
      ? { type: 'quest', quest: 'q-a', status: 'completed' }
      : { type: 'flag', flag: 'unlock-q-b', value: true },
  });
  return makeCampaign({
    quests: [first, second],
    events: [
      { id: 'ev-start', source: 'start', script: 'start-script' },
      {
        id: 'ev-deliver-a',
        source: 'interaction',
        key: 'npc-a',
        condition: { type: 'quest', quest: 'q-a', status: 'ready' },
        script: 'complete:q-a',
      },
    ],
    scripts: {
      'start-script': {
        entry: 'accept',
        nodes: [{
          id: 'accept',
          presentation: [],
          commands: [{ type: 'quest', command: { type: 'accept', quest: 'q-a' } }],
          exit: { type: 'end' },
        }],
      },
      'complete:q-a': {
        entry: 'settle',
        nodes: [
          {
            id: 'settle',
            presentation: [],
            commands: [{ type: 'quest', command: { type: 'complete', quest: 'q-a' } }],
            exit: { type: 'next', target: { script: 'complete:q-a', node: 'link' } },
          },
          {
            id: 'link',
            presentation: [],
            commands: [],
            exit: {
              type: 'branch',
              condition: { type: 'quest', quest: 'q-b', status: 'available' },
              then: { script: 'next:q-a:q-b', node: 'accept' },
              otherwise: { script: 'complete:q-a', node: 'done' },
            },
          },
          endNode('done'),
        ],
      },
      'next:q-a:q-b': {
        entry: 'accept',
        nodes: [{
          id: 'accept',
          presentation: [],
          commands: [{ type: 'quest', command: { type: 'accept', quest: 'q-b' } }],
          exit: { type: 'end' },
        }],
      },
    },
  });
}

test('规则测试：任务链完成剧本在下一任务可接取时自动接取后续任务', async () => {
  const campaign = chainCampaign(true);
  const session = new Session(campaign);
  const director = new StoryDirector(campaign, session, makeUi(() => ''), () => {}, noopPresentation());
  try {
    assert.equal(await director.start(), true);
    await settle(director);
    assert.equal(session.status('q-a'), 'ready');
    assert.equal(await director.notify('interaction', 'npc-a'), true);
    await settle(director);
    assert.equal(session.status('q-a'), 'completed');
    assert.equal(session.status('q-b'), 'active', '后续任务应由 next 链脚本自动接取');
  } finally {
    director.dispose();
  }
});

test('规则测试反例：下一任务不满足开放条件时，任务链只完成当前任务而不强行接取', async () => {
  const campaign = chainCampaign(false);
  const session = new Session(campaign);
  const director = new StoryDirector(campaign, session, makeUi(() => ''), () => {}, noopPresentation());
  try {
    assert.equal(await director.start(), true);
    await settle(director);
    assert.equal(await director.notify('interaction', 'npc-a'), true);
    await settle(director);
    assert.equal(session.status('q-a'), 'completed');
    assert.equal(session.status('q-b'), 'locked', '后续任务未开放时不得被链脚本强行接取');
  } finally {
    director.dispose();
  }
});