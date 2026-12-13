import assert from 'node:assert/strict';
import test from 'node:test';
import { newStorySession } from '../src/domain/story-class.ts';
import { StoryDirector, type StoryUI } from '../src/domain/story-director.ts';
import { headlessContent } from './helpers/story-playthrough.ts';

const { campaign, world, items, stats, battle, storyClasses, companions } = headlessContent;

function createSession() {
  const session = newStorySession(
    campaign,
    world.actors[campaign.start.actor]!,
    storyClasses.classes[0]!,
    items,
    stats,
    battle,
    companions,
  );
  session.applyStoryCommands([{ type: 'travel', destination: { ...campaign.start, facing: 'south' } }]);
  return session;
}

const ui: StoryUI = {
  async dialogue() {},
  async choice(_prompt, options) { return options[0]!; },
  async questPopup() {},
  closeDialogue() {},
  skipDialogue() {},
};
const presentation = { begin() {}, async execute() {}, async finish() {}, async release() {} };

async function runEvent(session: ReturnType<typeof createSession>, eventId: string): Promise<void> {
  const errors: unknown[] = [];
  const director = new StoryDirector(campaign, session, ui, () => {}, presentation);
  director.onError = error => errors.push(error);
  try {
    assert.equal(await director.trigger({ id: eventId, script: eventId }), true, `事件 ${eventId} 应可触发`);
    await director.whenIdle();
    await new Promise<void>(resolve => setImmediate(resolve));
    await director.whenIdle();
  } finally {
    director.dispose();
  }
  assert.deepEqual(errors, [], `事件 ${eventId} 不应报错`);
}

const BEN_NEGOTIATION_DONE_FLAG = 'story:state:ben-negotiation-done';

test('贝恩付钱：0 铜币时不给消息，也不设置协商完成旗标', async () => {
  const session = createSession();
  session.adoptRuntime({
    ...session.runtimeState,
    completedEvents: [...session.runtimeState.completedEvents, 'event-137'],
  });
  assert.equal(session.money, 0, '新会话没有钱');

  await runEvent(session, 'event-138');

  assert.equal(session.money, 0, '没付钱不应扣钱');
  assert.equal(session.flags.has(BEN_NEGOTIATION_DONE_FLAG), false, '没付钱不应置位协商完成旗标');
  const boulder = campaign.entityRules?.find(
    entry => entry.id === 'entity-vis:pendrik-village-14276a64:npc-303',
  );
  assert.ok(boulder, '缺少潘德利村旧宅入口路障规则');
  assert.equal(session.evaluateCondition(boulder.condition), true, '没付钱时巨石必须仍然可见');
});

test('贝恩付钱：钱够时扣 3 银币、置位协商完成旗标并移除旧宅入口巨石', async () => {
  const session = createSession();
  session.adoptRuntime({
    ...session.runtimeState,
    completedEvents: [...session.runtimeState.completedEvents, 'event-137'],
  });
  session.applyStoryCommands([{ type: 'money-give', amount: 300 }]);

  await runEvent(session, 'event-138');

  assert.equal(session.money, 0, '应扣掉 3 银币');
  assert.equal(session.flags.has(BEN_NEGOTIATION_DONE_FLAG), true, '付钱后应置位协商完成旗标');
  const boulder = campaign.entityRules?.find(
    entry => entry.id === 'entity-vis:pendrik-village-14276a64:npc-303',
  );
  assert.ok(boulder);
  assert.equal(session.evaluateCondition(boulder.condition), false, '付钱后巨石应消失');
});

test('边境迎宾员：0 铜币时不接取 quest-75', async () => {
  const session = createSession();
  assert.equal(session.money, 0, '新会话没有钱');

  await runEvent(session, 'event-126');

  assert.equal(session.money, 0, '没付钱不应扣钱');
  assert.ok(
    !['active', 'ready', 'completed'].includes(session.status('quest-75')),
    '没付钱不应接取 quest-75',
  );
});

test('边境迎宾员：钱够时扣 5 银币并接取 quest-75', async () => {
  const session = createSession();
  session.applyStoryCommands([{ type: 'money-give', amount: 500 }]);

  await runEvent(session, 'event-126');

  assert.equal(session.money, 0, '应扣掉 5 银币');
  assert.ok(
    ['active', 'ready', 'completed'].includes(session.status('quest-75')),
    '付钱后 quest-75 应已接取',
  );
});

test('贝恩付钱：已付过钱后再触发不会重复扣钱', async () => {
  const session = createSession();
  session.adoptRuntime({
    ...session.runtimeState,
    completedEvents: [...session.runtimeState.completedEvents, 'event-137'],
  });
  session.applyStoryCommands([{ type: 'money-give', amount: 600 }]);

  await runEvent(session, 'event-138');
  assert.equal(session.money, 300, '第一次应付 3 银币');
  assert.equal(session.flags.has(BEN_NEGOTIATION_DONE_FLAG), true);

  await runEvent(session, 'event-138');
  assert.equal(session.money, 300, '已付过钱后再次触发不应重复扣钱');
});

test('边境迎宾员：已接取 quest-75 后再触发不会重复扣钱', async () => {
  const session = createSession();
  session.applyStoryCommands([{ type: 'money-give', amount: 1000 }]);

  await runEvent(session, 'event-126');
  assert.equal(session.money, 500, '第一次应付 5 银币');

  await runEvent(session, 'event-126');
  assert.equal(session.money, 500, '已接取 quest-75 后再次触发不应重复扣钱');
});

test('贝恩付钱：钱不够后凑够钱可以再次付钱', async () => {
  const session = createSession();
  session.adoptRuntime({
    ...session.runtimeState,
    completedEvents: [...session.runtimeState.completedEvents, 'event-137'],
  });

  await runEvent(session, 'event-138');
  assert.equal(session.flags.has(BEN_NEGOTIATION_DONE_FLAG), false, '第一次钱不够，协商旗标保持未置位');

  session.applyStoryCommands([{ type: 'money-give', amount: 300 }]);
  await runEvent(session, 'event-138');
  assert.equal(session.money, 0, '凑够钱后应扣掉 3 银币');
  assert.equal(session.flags.has(BEN_NEGOTIATION_DONE_FLAG), true, '凑够钱后应置位协商完成旗标');
});

test('边境迎宾员：钱不够后凑够钱可以再次付钱', async () => {
  const session = createSession();

  await runEvent(session, 'event-126');
  assert.ok(
    !['active', 'ready', 'completed'].includes(session.status('quest-75')),
    '第一次钱不够，不应接取 quest-75',
  );

  session.applyStoryCommands([{ type: 'money-give', amount: 500 }]);
  await runEvent(session, 'event-126');
  assert.equal(session.money, 0, '凑够钱后应扣掉 5 银币');
  assert.ok(
    ['active', 'ready', 'completed'].includes(session.status('quest-75')),
    '凑够钱后应接取 quest-75',
  );
});
