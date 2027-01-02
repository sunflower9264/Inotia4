import assert from 'node:assert/strict';
import test from 'node:test';
import type { Campaign, CampaignQuest } from '../src/domain/campaign.ts';
import type { TravelDestination } from '../src/domain/content.ts';
import { Session } from '../src/domain/session.ts';
import { StoryDirector, type StoryWorldPort } from '../src/domain/story-director.ts';
import type { StoryUI } from '../src/domain/story-presentation-driver.ts';
import type { StoryEvent, StoryScript } from '../src/domain/story-graph.ts';

const tick = () => new Promise<void>(resolve => setImmediate(resolve));

function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function makeQuest(id: string, overrides: Partial<CampaignQuest> = {}): CampaignQuest {
  return {
    id,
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
    ...overrides,
  };
}

function makeCampaign(options: {
  quests?: CampaignQuest[];
  events?: StoryEvent[];
  scripts?: Record<string, StoryScript>;
} = {}): Campaign {
  return {
    version: 2,
    contentVersion: 1,
    start: { map: 'map-a', x: 16, y: 16, facing: 'south', actor: 'hero', script: '' },
    quests: options.quests ?? [],
    questGroups: [],
    placements: [],
    events: options.events ?? [],
    scripts: options.scripts ?? {},
  };
}

function silentUi(): StoryUI {
  return {
    async dialogue() {},
    async choice(_prompt, options) { return options[0]!; },
    async questPopup() {},
    closeDialogue() {},
    skipDialogue() {},
  };
}

function noopPresentation() {
  return { begin() {}, async execute() {}, async finish() {}, async release() {} };
}

test('questNotice runs inside director lifecycle after cancel() and defers follow-up quest events until popup closes', async () => {
  const q1 = makeQuest('q1', { giver: 'npc-a', delivery: 'npc-a' });
  const campaign = makeCampaign({
    quests: [q1],
    events: [{
      id: 'ev-after-q1',
      source: 'quest',
      key: 'q1',
      script: 'sc-after-q1',
      condition: { type: 'quest', quest: 'q1', status: 'completed' },
    }],
    scripts: {
      'sc-after-q1': {
        entry: 'n1',
        nodes: [{
          id: 'n1',
          presentation: [],
          commands: [{ type: 'flag', flag: 'after-q1-ran', value: true }],
          exit: { type: 'end' },
        }],
      },
    },
  });
  const session = new Session(campaign);
  const locks: boolean[] = [];
  const popupGate = deferred<void>();
  const popups: string[] = [];
  const ui: StoryUI = {
    ...silentUi(),
    async questPopup(kind, quest, _rewards, signal) {
      popups.push(`${kind}:${quest.id}`);
      assert.equal(signal?.aborted, false, 'cancel 后新启动的弹窗应拿到未中止的新 signal');
      await popupGate.promise;
    },
  };
  const director = new StoryDirector(campaign, session, ui, locked => locks.push(locked), noopPresentation());
  try {
    director.cancel();
    assert.equal(session.accept('q1'), true);
    const pending = director.questNotice('complete', q1);
    assert.equal(director.busy, true);
    assert.equal(locks[0], true);

    assert.equal(session.complete('q1'), true);
    await tick();
    assert.equal(session.flags.has('after-q1-ran'), false, '弹窗未关闭前后续 quest 事件不能抢跑');

    popupGate.resolve();
    await pending;
    await director.whenIdle();
    assert.deepEqual(popups, ['complete:q1']);
    assert.equal(session.flags.has('after-q1-ran'), true, '弹窗关闭后应自动补播延后的 quest 事件');
    assert.equal(locks.at(-1), false);
  } finally {
    director.dispose();
  }
});

test('canTrigger allows repeat campaign events even when their flag is set, but blocks non-repeat completed events', async () => {
  const campaign = makeCampaign({
    events: [
      { id: 'ev-repeat', source: 'interaction', script: 'sc-repeat', repeat: true },
      { id: 'ev-once', source: 'interaction', script: 'sc-once' },
    ],
    scripts: {
      'sc-repeat': {
        entry: 'n1',
        nodes: [{ id: 'n1', presentation: [], commands: [{ type: 'flag', flag: 'repeat-ran', value: true }], exit: { type: 'end' } }],
      },
      'sc-once': {
        entry: 'n1',
        nodes: [{ id: 'n1', presentation: [], commands: [{ type: 'flag', flag: 'once-ran', value: true }], exit: { type: 'end' } }],
      },
    },
  });
  const session = new Session(campaign);
  const director = new StoryDirector(campaign, session, silentUi(), () => {}, noopPresentation());
  try {
    assert.equal(await director.trigger({ id: 'ev-repeat', script: 'sc-repeat' }), true);
    assert.equal(session.flags.has('ev-repeat'), true);
    assert.equal(director.canTrigger('ev-repeat'), true, 'repeat 事件写过同名 flag 后仍可再次触发');
    assert.equal(await director.trigger({ id: 'ev-repeat', script: 'sc-repeat' }), true);

    assert.equal(await director.trigger({ id: 'ev-once', script: 'sc-once' }), true);
    assert.equal(session.flags.has('ev-once'), true);
    assert.equal(director.canTrigger('ev-once'), false, '非 repeat 事件完成后不能再次触发');
  } finally {
    director.dispose();
  }
});

test('provisional branch apply rollback does not leak travelPending, projectionPending, or phantom pendingOccurrences', async () => {
  const q1 = makeQuest('q1', { completion: 'story' });
  const campaign = makeCampaign({
    quests: [q1],
    events: [{
      id: 'ev-follow',
      source: 'quest',
      key: 'q1',
      script: 'sc-follow',
      condition: { type: 'quest', quest: 'q1', status: 'active' },
    }],
    scripts: {
      'sc-main': {
        entry: 'n1',
        nodes: [
          {
            id: 'n1',
            presentation: [],
            commands: [
              { type: 'travel', destination: { map: 'map-b', x: 32, y: 32, facing: 'south' } },
              { type: 'quest', command: { type: 'accept', quest: 'q1' } },
            ],
            exit: {
              type: 'branch',
              condition: { type: 'quest', quest: 'q1', status: 'active' },
              then: { script: 'sc-main', node: 'n2' },
              otherwise: { script: 'sc-main', node: 'n2' },
            },
          },
          {
            id: 'n2',
            presentation: [],
            commands: [{ type: 'flag', flag: 'finished', value: true }],
            exit: { type: 'end' },
          },
        ],
      },
      'sc-follow': {
        entry: 'n1',
        nodes: [{ id: 'n1', presentation: [], commands: [{ type: 'flag', flag: 'follow-ran', value: true }], exit: { type: 'end' } }],
      },
    },
  });
  const session = new Session(campaign);
  let failFirstEvaluate = true;
  let retryFn: (() => Promise<boolean>) | undefined;
  const travels: TravelDestination[] = [];
  let projections = 0;
  const origEvaluate = session.evaluateCondition.bind(session);
  session.evaluateCondition = condition => {
    if (failFirstEvaluate) {
      failFirstEvaluate = false;
      throw new Error('simulated branch evaluate failure after provisional apply');
    }
    return origEvaluate(condition);
  };
  const world: StoryWorldPort = {
    capture: () => ({}),
    async restore() {},
    async project() { projections++; },
    checkpoint() {},
  };
  const director = new StoryDirector(campaign, session, silentUi(), () => {}, noopPresentation(), world);
  director.onTravel = destination => { travels.push(destination); };
  director.onError = (_err, retry) => { retryFn = retry; };
  try {
    await assert.rejects(() => director.script('sc-main'), /simulated branch evaluate failure/);
    await tick();
    assert.equal(travels.length, 0, '回滚期间不能提前触发 onTravel');
    assert.equal(projections, 0, '回滚期间不能泄漏 projectionPending');
    assert.equal(session.status('q1'), 'available', '回滚后任务状态必须还原');
    assert.equal(session.flags.has('follow-ran'), false, '回滚期间产生的任务变化不能漏出幽灵后续触发');
    assert.equal(director.runtime.snapshot().pendingOccurrences.length, 0, '回滚后不应残留幽灵 pendingOccurrences');

    // retry 失败前的无副作用分支节点恢复后，不应多跑重复的 travel/projection
    const retried = await (retryFn ? retryFn() : director.retry());
    assert.equal(retried, true);
    await tick();
    await director.whenIdle();
    assert.equal(session.flags.has('finished'), true);
    assert.equal(session.flags.has('follow-ran'), true, '正式提交后的后续事件正常执行');
    assert.equal(travels.length, 1, '正式提交后只触发一次 travel，没有回滚泄漏');
    assert.ok(projections >= 1);
  } finally {
    director.dispose();
  }
});

test('idle queueProjection drains a second visitor release arriving mid-projection and clears on restore', async () => {
  const q1 = makeQuest('q1', { giver: 'npc-a', delivery: 'npc-a', deliveryCharacterId: 'npc-a' });
  const q2 = makeQuest('q2', { giver: 'npc-a', delivery: 'npc-a', deliveryCharacterId: 'npc-a' });
  const campaign = makeCampaign({ quests: [q1, q2] });
  const session = new Session(campaign);
  session.applyStoryCommands([{ type: 'travel', destination: { map: 'map-a', x: 16, y: 16, facing: 'south' } }]);
  const firstProjection = deferred<void>();
  let projectCalls = 0;
  const world: StoryWorldPort = {
    capture: () => ({}),
    async restore() {},
    async project() {
      projectCalls++;
      if (projectCalls === 1) await firstProjection.promise;
    },
    checkpoint() {},
  };
  const director = new StoryDirector(campaign, session, silentUi(), () => {}, noopPresentation(), world);
  try {
    const saved = session.captureState();
    session.storyWorld.apply({ kind: 'remove-character', map: 'map-a', characterId: 'npc-a', all: false });
    assert.equal(session.accept('q1'), true);
    await tick();
    assert.equal(projectCalls, 1, '首次访问释放应立即触发投影');

    session.storyWorld.apply({ kind: 'remove-character', map: 'map-a', characterId: 'npc-a', all: false });
    assert.equal(session.accept('q2'), true);
    await tick();
    assert.equal(projectCalls, 1);

    firstProjection.resolve();
    await tick();
    await tick();
    assert.equal(projectCalls, 2, '首轮投影结束后应排空期间新到的 visitorProjectionPending');

    const beforeRestore = projectCalls;
    session.restoreState(saved);
    await tick();
    assert.equal(projectCalls, beforeRestore, '读档恢复不应触发残留的 visitor 投影');
  } finally {
    director.dispose();
  }
});

test('map-scoped and global quest events sharing the same key do not drop the global candidate after a map travel', async () => {
  const q1 = makeQuest('q1', { completion: 'story' });
  const campaign = makeCampaign({
    quests: [q1],
    events: [
      {
        id: 'ev-map-a',
        source: 'quest',
        key: 'q1',
        map: 'map-a',
        script: 'sc-map-a',
        condition: { type: 'quest', quest: 'q1', status: 'active' },
      },
      {
        id: 'ev-global',
        source: 'quest',
        key: 'q1',
        script: 'sc-global',
        condition: { type: 'quest', quest: 'q1', status: 'active' },
      },
    ],
    scripts: {
      'sc-map-a': {
        entry: 'n1',
        nodes: [{
          id: 'n1',
          presentation: [],
          commands: [
            { type: 'flag', flag: 'map-a-ran', value: true },
            { type: 'travel', destination: { map: 'map-b', x: 16, y: 16, facing: 'south' } },
          ],
          exit: { type: 'end' },
        }],
      },
      'sc-global': {
        entry: 'n1',
        nodes: [{
          id: 'n1',
          presentation: [],
          commands: [{ type: 'flag', flag: 'global-ran', value: true }],
          exit: { type: 'end' },
        }],
      },
    },
  });
  const session = new Session(campaign);
  session.applyStoryCommands([{ type: 'travel', destination: { map: 'map-a', x: 16, y: 16, facing: 'south' } }]);
  const director = new StoryDirector(campaign, session, silentUi(), () => {}, noopPresentation());
  try {
    assert.equal(session.accept('q1'), true);
    await tick();
    await director.whenIdle();
    assert.equal(session.flags.has('map-a-ran'), true);
    assert.equal(session.storyWorld.currentLocation?.map, 'map-b');
    assert.equal(session.flags.has('global-ran'), true, '前一个事件切图后，同 key 的全局事件不应被当作地图绑定事件丢弃');
  } finally {
    director.dispose();
  }
});

test('settling a superseded waiting encounter records both completedEvents and its event flag', async () => {
  const campaign = makeCampaign({
    events: [
      { id: 'ev-battle', source: 'interaction', script: 'sc-battle' },
      { id: 'ev-later', source: 'battle', battleTrigger: { kind: 'defeat', enemy: 'boss-1' }, script: 'sc-later' },
    ],
    scripts: {
      'sc-battle': {
        entry: 'n1',
        nodes: [
          {
            id: 'n1',
            presentation: [],
            commands: [],
            exit: {
              type: 'waitEncounter',
              encounter: { id: 'enc-1', map: 'map-a', status: 'prepared', spawns: [{ id: 's1', enemyId: 'boss-1', x: 16, y: 16 }] },
              outcomes: { won: { script: 'sc-battle', node: 'n2' } },
            },
          },
          {
            id: 'n2',
            presentation: [],
            commands: [{ type: 'flag', flag: 'battle-won', value: true }],
            exit: { type: 'end' },
          },
        ],
      },
      'sc-later': {
        entry: 'n1',
        nodes: [{
          id: 'n1',
          presentation: [],
          commands: [{ type: 'flag', flag: 'later-ran', value: true }],
          exit: { type: 'end' },
        }],
      },
    },
  });
  const session = new Session(campaign);
  const director = new StoryDirector(campaign, session, silentUi(), () => {}, noopPresentation());
  try {
    assert.equal(await director.trigger({ id: 'ev-battle', script: 'sc-battle' }), true);
    assert.equal(director.runtime.eventStatus('ev-battle'), 'waiting');

    assert.equal(await director.trigger({ id: 'ev-later', script: 'sc-later' }), true);
    assert.equal(director.runtime.eventStatus('ev-battle'), 'completed');
    assert.equal(session.flags.has('ev-battle'), true, '被替代收口的等待遭遇也必须写同名事件 flag');
  } finally {
    director.dispose();
  }
});

test('manual run errors release deferred triggers and idle waiters', async () => {
  const campaign = makeCampaign();
  const session = new Session(campaign);
  const director = new StoryDirector(campaign, session, silentUi(), () => {}, noopPresentation());
  try {
    await assert.rejects(director.run(async () => { throw new Error('boom'); }), /boom/);
    assert.equal(director.busy, false, '失败后导演必须回到空闲');
    const idle = await Promise.race([
      director.whenIdle().then(() => 'idle'),
      new Promise<string>(resolve => setTimeout(() => resolve('timeout'), 200)),
    ]);
    assert.equal(idle, 'idle', '失败后 whenIdle 不能永久挂起');
    assert.equal(await director.run(async () => {}), true, '失败后下一次手动演出仍应能开始');
  } finally {
    director.dispose();
  }
});
