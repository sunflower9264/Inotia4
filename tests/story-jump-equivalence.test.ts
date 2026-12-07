import assert from 'node:assert/strict';
import test from 'node:test';
import { applyQuestStartPlan, planQuestStart, type QuestStartMode } from '../src/debug/quest-jump.ts';
import type { Session } from '../src/domain/session.ts';
import type { SessionState } from '../src/domain/session-state-snapshot.ts';
import { newStorySession } from '../src/domain/story-class.ts';
import { headlessContent, playthrough } from './helpers/story-playthrough.ts';
import {
  comparableQuestSubset,
  comparableStoryState,
  compareStoryStates,
  describeStoryStateDifference,
  type ComparableStoryState,
} from './helpers/story-state-equivalence.ts';
import {
  buildCampaignIndexes,
  createQuestE2EHarness,
  loadOfficialQuestContent,
} from './support/quest-e2e-harness.ts';

const official = loadOfficialQuestContent();
const campaign = official.campaign;
const indexes = buildCampaignIndexes(campaign);

function newSession(): Session {
  return newStorySession(
    campaign,
    headlessContent.world.actors[campaign.start.actor],
    headlessContent.storyClasses.classes[0],
    headlessContent.items,
    headlessContent.stats,
    headlessContent.battle,
    headlessContent.companions,
  );
}

/** 与 GM 跳转调用方一致：先写状态，再把玩家放到推导出的现场。 */
function applyJump(session: Session, questId: string, mode: QuestStartMode): void {
  const plan = planQuestStart(campaign, session, questId, mode);
  applyQuestStartPlan(session, plan);
  if (plan.destination) session.applyStoryCommands([{ type: 'travel', destination: plan.destination }]);
}

function jumpCheckpoint(questId: string, mode: QuestStartMode): SessionState {
  const session = newSession();
  applyJump(session, questId, mode);
  return session.captureState();
}

function jumpFrom(checkpoint: SessionState, questId: string, mode: QuestStartMode): SessionState {
  const session = newSession();
  session.restoreState(checkpoint);
  applyJump(session, questId, mode);
  return session.captureState();
}

/** 在真实导演上恢复同一份现场，后续剧情用正式事件推进。 */
function restoreHarness(checkpoint: SessionState): ReturnType<typeof createQuestE2EHarness> {
  const harness = createQuestE2EHarness(official, {});
  harness.session.restoreState(checkpoint);
  harness.director.runtime.restore(harness.session.runtimeState);
  return harness;
}

function eventById(eventId: string) {
  const event = campaign.events.find(candidate => candidate.id === eventId);
  assert.ok(event, `剧情事件不存在：${eventId}`);
  return event;
}

async function playEvent(harness: ReturnType<typeof createQuestE2EHarness>, eventId: string): Promise<void> {
  await harness.fireStoryEvent(eventById(eventId));
  await harness.settleActiveEncounters();
}

function assertEquivalent(natural: SessionState, jump: SessionState, context: string): void {
  const difference = compareStoryStates(comparableStoryState(natural), comparableStoryState(jump));
  assert.equal(difference, null, `${context}\n${describeStoryStateDifference(difference, '自然推进', '任务跳转')}`);
}

function assertQuestSubsetEquivalent(
  natural: ComparableStoryState,
  jump: ComparableStoryState,
  questIds: readonly string[],
  context: string,
): void {
  const difference = compareStoryStates(
    comparableQuestSubset(natural, questIds),
    comparableQuestSubset(jump, questIds),
  );
  assert.equal(difference, null, `${context}\n${describeStoryStateDifference(difference, '跳转前', '跳转后')}`);
}

test('跳转到 quest-206 active 与真实触发 event-237 后的状态一致', async () => {
  const checkpoint = jumpCheckpoint('quest-205', 'active');
  const natural = playthrough(checkpoint);
  await natural.travel('beacon-hill-floor-3-d41d0a7d');
  await natural.region('event-237');
  assert.equal(natural.session.status('quest-206'), 'active', 'event-237 应让 quest-206 进入进行中');

  const jump = jumpFrom(checkpoint, 'quest-206', 'active');
  assertEquivalent(natural.session.captureState(), jump, '真实触发 event-237 与跳转 quest-206 active');
});

test('跳转到 quest-205 ready 与自然打完烽火台哥布林线后的状态一致', async () => {
  const checkpoint = jumpCheckpoint('quest-205', 'active');
  const natural = restoreHarness(checkpoint);
  try {
    await playEvent(natural, 'event-237');
    assert.equal(natural.session.status('quest-205'), 'ready', '自然推进后 quest-205 应待交付');
    assert.equal(natural.session.status('quest-206'), 'completed', '自然推进后 quest-206 应已完成');

    const jump = jumpFrom(checkpoint, 'quest-205', 'ready');
    assertEquivalent(natural.session.captureState(), jump, '自然打完烽火台线后');
  } finally {
    natural.dispose();
  }
});

const SIDE_QUESTS = ['quest-64', 'quest-65', 'quest-66'] as const;

test('跳转到无关任务不会重置并发支线 quest-64/65/66 的进行中状态', async () => {
  // 自然路线需要从开局跑到兽人部落章节，耗时以分钟计。这里用跳转到 quest-44 的现场快照作为起点，
  // 再经真实 NPC 接取三条支线，只验证“跳转是否保留无关任务”这一段。
  const harness = createQuestE2EHarness(official, {});
  try {
    applyJump(harness.session, 'quest-44', 'active');
    for (const id of SIDE_QUESTS) {
      const quest = indexes.questById.get(id);
      assert.ok(quest, `任务不存在：${id}`);
      await harness.admitViaGiver(quest);
      assert.ok(
        ['active', 'ready'].includes(harness.session.status(id)),
        `支线 ${id} 应已自然接取，当前为 ${harness.session.status(id)}`,
      );
    }
    const checkpoint = harness.session.captureState();
    const before = comparableStoryState(checkpoint);
    const after = comparableStoryState(jumpFrom(checkpoint, 'quest-40', 'active'));
    assertQuestSubsetEquivalent(before, after, SIDE_QUESTS, '跳转到 quest-40 后并发支线被重置');
  } finally {
    harness.dispose();
  }
});

test('跳转到 quest-40 ready 与真实接取并推进到待交付的状态一致', async () => {
  const checkpoint = jumpCheckpoint('quest-40', 'available');
  const natural = restoreHarness(checkpoint);
  try {
    await playEvent(natural, 'event-51');
    assert.equal(natural.session.status('quest-40'), 'active', 'event-51 应让 quest-40 进入进行中');
    await playEvent(natural, 'event-52');
    assert.equal(natural.session.status('quest-40'), 'ready', 'event-52 应让 quest-40 待交付');

    const jump = jumpFrom(checkpoint, 'quest-40', 'ready');
    assertEquivalent(natural.session.captureState(), jump, 'quest-40 真实接取并推进到 ready 后');
  } finally {
    natural.dispose();
  }
});

/** completion: story 的阶段任务：真实接取事件把任务推进到 active。 */
const STAGE_QUESTS: [questId: string, acceptEventId: string][] = [
  ['quest-24', 'event-20'],
  ['quest-26', 'event-22'],
  ['quest-35', 'event-32'],
  ['quest-191', 'event-221'],
  ['quest-193', 'event-223'],
  ['quest-195', 'event-225'],
  ['quest-199', 'event-230'],
];

for (const [questId, acceptEventId] of STAGE_QUESTS) {
  test(`跳转到 ${questId} active 与真实接取事件 ${acceptEventId} 后的状态一致`, async () => {
    const checkpoint = jumpCheckpoint(questId, 'available');
    const natural = restoreHarness(checkpoint);
    try {
      await playEvent(natural, acceptEventId);
      assert.equal(natural.session.status(questId), 'active', `${acceptEventId} 应让 ${questId} 进入进行中`);

      const jump = jumpFrom(checkpoint, questId, 'active');
      assertEquivalent(natural.session.captureState(), jump, `任务 ${questId} 真实接取后`);
    } finally {
      natural.dispose();
    }
  });
}

test('跳转到另一条主线不会覆盖圣女偷跑后同时进行中的主线', () => {
  // 自然跑到圣女偷跑需要先通关第一章，耗时以分钟计。这里用跳转到 quest-24 ready 的现场快照，
  // 它已经同时持有 quest-24、quest-25 与 quest-180 三条进行中/待交付主线。
  const checkpoint = jumpCheckpoint('quest-24', 'ready');
  const before = comparableStoryState(checkpoint);
  const unrelated = Object.keys(before.runningQuestIds);
  for (const id of ['quest-24', 'quest-25', 'quest-180']) {
    assert.ok(unrelated.includes(id), `跳转现场应同时持有主线 ${id}`);
  }

  const after = comparableStoryState(jumpFrom(checkpoint, 'quest-191', 'active'));
  assertQuestSubsetEquivalent(before, after, unrelated, '跳转到 quest-191 后圣女偷跑时进行中的主线被覆盖');
});
