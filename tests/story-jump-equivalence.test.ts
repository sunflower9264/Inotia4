import assert from 'node:assert/strict';
import test from 'node:test';
import { planQuestStart, type QuestStartMode } from '../src/debug/quest-jump.ts';
import { applyQuestStartPlan } from './helpers/quest-jump-fixture.ts';
import { advanceStoryHeadless } from '../src/debug/story-headless.ts';
import type { Session } from '../src/domain/session.ts';
import type { SessionState } from '../src/domain/session-state-snapshot.ts';
import { newStorySession } from '../src/domain/story-class.ts';
import { headlessContent } from './helpers/story-playthrough.ts';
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

/**
 * 跳转契约：只推进目标任务链，不主动触发路线之外的环境事件。
 * 例如 quest-40 ready 路线会经过 `event-57`，它是走路清路障时顺带触发的；跳转不替玩家走那段路，
 * 所以不会提前完成它。玩家之后自然经过时，事件仍会按正式触发条件正常开演。
 * 这是有意的边界，不是遗漏。
 */

function questStatus(state: SessionState, questId: string): string | undefined {
  return state.questBook.quests.find(([id]) => id === questId)?.[1].status;
}

function runningQuestIds(state: SessionState): ReadonlySet<string> {
  return new Set(state.questBook.runningQuestIds);
}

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

/**
 * 旧静态规划只用来搭测试起点：真实跑通前置要以分钟计，而起点不是本测试的被测对象。
 * 被测的跳转本身（`applyJump`）必须走正式无头驱动器。
 */
function applyStaticCheckpoint(session: Session, questId: string, mode: QuestStartMode): void {
  const plan = planQuestStart(campaign, session, questId, mode);
  applyQuestStartPlan(session, plan);
  if (plan.destination) session.applyStoryCommands([{ type: 'travel', destination: plan.destination }]);
}

function checkpointFixture(questId: string, mode: QuestStartMode): SessionState {
  const session = newSession();
  applyStaticCheckpoint(session, questId, mode);
  return session.captureState();
}

/** 与 GM 跳转调用方一致：从当前存档经正式无头驱动器向前推进，不播放任何演出。 */
async function applyJump(session: Session, questId: string, mode: QuestStartMode): Promise<void> {
  const result = await advanceStoryHeadless({
    content: official,
    state: session.captureState(),
    questId,
    stopAt: mode,
  });
  assert.equal(
    result.reached,
    true,
    `无头推进未到达 ${questId} ${mode}，停在 ${result.status}：${result.warnings.join('；')}`,
  );
  session.restoreState(result.state);
}

async function jumpFrom(checkpoint: SessionState, questId: string, mode: QuestStartMode): Promise<SessionState> {
  const session = newSession();
  session.restoreState(checkpoint);
  await applyJump(session, questId, mode);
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

/**
 * 比较口径收窄了两类纯表现字段：已移除实体的坐标，以及所有实体的 `facing`。
 * 它们不影响任务状态、完成事件、世界可见性、背包或队伍；朝向还依赖舞台演出是否播放。
 * `handledOccurrences` 与 `pendingOccurrences` 仍按完整标识比较，没有放宽。
 */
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

test('跳转到 quest-206（event-237 会推进到完成）与真实打完 event-237 后的状态一致', async () => {
  // event-237 没有稳定的 active 停点：接取后立刻进入战斗并一路完成，所以这里比较的是完成态。
  // GM 可选阶段只有 available/active/ready，因此 stopAt 仍传 active，由驱动器一直跑到事件收尾。
  const checkpoint = checkpointFixture('quest-205', 'active');
  const natural = restoreHarness(checkpoint);
  try {
    await playEvent(natural, 'event-237');
    assert.equal(natural.session.status('quest-206'), 'completed', 'event-237 应让 quest-206 完成');

    const jump = await jumpFrom(checkpoint, 'quest-206', 'active');
    assertEquivalent(natural.session.captureState(), jump, '真实打完 event-237 与跳转 quest-206（推到完成）');
  } finally {
    natural.dispose();
  }
});

test('跳转到 quest-205 ready 与自然打完烽火台哥布林线后的状态一致', async () => {
  const checkpoint = checkpointFixture('quest-205', 'active');
  const natural = restoreHarness(checkpoint);
  try {
    await playEvent(natural, 'event-237');
    assert.equal(natural.session.status('quest-205'), 'ready', '自然推进后 quest-205 应待交付');
    assert.equal(natural.session.status('quest-206'), 'completed', '自然推进后 quest-206 应已完成');

    const jump = await jumpFrom(checkpoint, 'quest-205', 'ready');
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
    applyStaticCheckpoint(harness.session, 'quest-44', 'active');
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
    const after = comparableStoryState(await jumpFrom(checkpoint, 'quest-40', 'active'));
    assertQuestSubsetEquivalent(before, after, SIDE_QUESTS, '跳转到 quest-40 后并发支线被重置');
  } finally {
    harness.dispose();
  }
});

test('跳转到 quest-40 ready 与真实接取并推进到待交付的状态一致', async () => {
  const checkpoint = checkpointFixture('quest-40', 'available');
  const natural = restoreHarness(checkpoint);
  try {
    await playEvent(natural, 'event-51');
    assert.equal(natural.session.status('quest-40'), 'active', 'event-51 应让 quest-40 进入进行中');
    // 直接触发 ready 区域事件：无头驱动器同样不模拟走路与清路障，不把 event-57 的解锁并进比较。
    const readyEvent = eventById('event-52');
    assert.ok(readyEvent.map, 'event-52 有地图');
    natural.travelToMapEntrance(readyEvent.map!);
    await natural.settle();
    assert.equal(await natural.director.enterRegion('event-52', readyEvent.map!), true, 'event-52 应正式开演');
    await natural.settle();
    assert.equal(natural.session.status('quest-40'), 'ready', 'event-52 应让 quest-40 待交付');

    const jump = await jumpFrom(checkpoint, 'quest-40', 'ready');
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
    const checkpoint = checkpointFixture(questId, 'available');
    const natural = restoreHarness(checkpoint);
    try {
      await playEvent(natural, acceptEventId);
      assert.equal(natural.session.status(questId), 'active', `${acceptEventId} 应让 ${questId} 进入进行中`);

      const jump = await jumpFrom(checkpoint, questId, 'active');
      assertEquivalent(natural.session.captureState(), jump, `任务 ${questId} 真实接取后`);
    } finally {
      natural.dispose();
    }
  });
}

test('自然补齐共享前置后，跳转到另一条主线不会覆盖仍在进行中的主线', async () => {
  const checkpoint = checkpointFixture('quest-24', 'ready');
  const natural = restoreHarness(checkpoint);
  try {
    // 先真实触发 event-265（雪妖村区域），把合成起点推进成自然游玩会到达的状态：
    // quest-24/25 完成、quest-26 接取，quest-180 仍然进行中。
    const event = eventById('event-265');
    assert.ok(event.map && event.region, 'event-265 有地图与区域');
    const map = official.maps.get(event.map);
    assert.ok(map, 'event-265 地图存在');
    natural.session.applyStoryCommands([{ type: 'travel', destination: {
      map: event.map, x: event.region.x + 8, y: event.region.y + 8, facing: 'south',
    } }]);
    natural.session.enterMap(map.id, map.questItemSpawns ?? [], map, map.enemySpawns);
    await natural.settle();
    assert.equal(await natural.director.enterRegion('event-265', event.map), true, 'event-265 应真实开演');
    await natural.settle();

    const source = natural.session.captureState();
    assert.equal(questStatus(source, 'quest-180'), 'active', '补完共享前置后另一条主线仍在进行');
    assert.equal(questStatus(source, 'quest-26'), 'active');
    const unrelated = ['quest-180', 'quest-26', 'quest-243'];
    for (const id of unrelated) assert.ok(runningQuestIds(source).has(id), `${id} 仍应在进行中`);

    // 这里不跳 quest-191：补完 event-265 后它虽然 available，但 quest-190 的交付 NPC npc-413
    // 还需要更晚的 quest-156/event-219 链路摆放，本次无头推进无法自然到达；quest-191 的跳转
    // 等价性由上面的阶段任务用例覆盖。改用同一起点可真实推进的另一条主线 quest-31（蜘蛛女王线）。
    const before = comparableStoryState(source);
    const jumpState = await jumpFrom(source, 'quest-31', 'active');
    assert.notEqual(questStatus(jumpState, 'quest-31'), 'available', '目标任务确实前进了');
    assertQuestSubsetEquivalent(before, comparableStoryState(jumpState), unrelated, '跳转到另一条主线后仍在进行中的主线被覆盖');
  } finally {
    natural.dispose();
  }
});
