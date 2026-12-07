import assert from 'node:assert/strict';
import test from 'node:test';
import { createGmActions } from '../src/debug/gm-actions.ts';
import { advanceStoryHeadless } from '../src/debug/story-headless.ts';
import type { SessionState } from '../src/domain/session-state-snapshot.ts';
import { gmStoryPorts } from './helpers/story-playthrough.ts';
import {
  comparableQuestSubset,
  comparableStoryState,
  compareStoryStates,
  describeStoryStateDifference,
} from './helpers/story-state-equivalence.ts';
import { createQuestE2EHarness, loadOfficialQuestContent } from './support/quest-e2e-harness.ts';

const content = loadOfficialQuestContent();

function restore(h: ReturnType<typeof createQuestE2EHarness>, state: SessionState): void {
  h.session.restoreState(state);
  h.director.runtime.restore(h.session.runtimeState);
}

function freshState(): SessionState {
  const h = createQuestE2EHarness(content, {});
  try { return h.session.captureState(); } finally { h.dispose(); }
}

/** 自然完成：走正式 E2E 底座的任务闭环（真实导演、真实掉落与交付）。 */
async function naturalCompletion(source: SessionState, questId: string): Promise<SessionState> {
  const h = createQuestE2EHarness(content, {});
  restore(h, source);
  try {
    const quest = h.indexes.questById.get(questId);
    assert.ok(quest, `任务不存在：${questId}`);
    await h.completeQuest(quest);
    return h.session.captureState();
  } finally {
    h.dispose();
  }
}

/** GM 完成：从同一份存档走与任务跳转相同的无头推进路径。 */
async function gmCompletion(source: SessionState, questId: string): Promise<SessionState> {
  const h = createQuestE2EHarness(content, {});
  restore(h, source);
  try {
    const gm = createGmActions({ session: h.session, campaign: content.campaign, director: h.director, ...gmStoryPorts(h, content) });
    const result = await gm.completeCurrentQuest(questId);
    assert.equal(result.ok, true, `GM 完成 ${questId} 失败：${result.reason}`);
    assert.equal(h.session.status(questId), 'completed', `${questId} 未完成`);
    return h.session.captureState();
  } finally {
    h.dispose();
  }
}

function assertEquivalent(natural: SessionState, gm: SessionState, context: string): void {
  const difference = compareStoryStates(comparableStoryState(natural), comparableStoryState(gm));
  assert.equal(difference, null, `${context}\n${describeStoryStateDifference(difference, '自然完成', 'GM 完成')}`);
}

/**
 * 只忽略剧情舞台提交的演员坐标、朝向与临时可见性。舞台演出会先把演员放到 cast 坐标，
 * 无头完成按契约不播放舞台，因此这些表现字段会停在注册值；实体是否存在、在哪个地图、
 * 是否被移除仍然严格比较。
 */
function withoutStageEntityState(state: ReturnType<typeof comparableStoryState>) {
  return {
    ...state,
    storyWorld: {
      ...state.storyWorld,
      entities: Object.fromEntries(Object.entries(state.storyWorld.entities).map(([id, entity]) => [
        id,
        { ...entity, x: undefined, y: undefined, visible: undefined, flip: undefined },
      ])),
    },
  };
}

async function preparedSource(questId: string, moveToReadyPlace = false): Promise<SessionState> {
  const h = createQuestE2EHarness(content, {});
  try {
    await h.prepareAndAdmitQuest(questId);
    if (moveToReadyPlace) {
      const place = content.campaign.quests.find(candidate => candidate.id === questId)?.places?.ready;
      const spot = place?.type === 'fixed' ? place : place?.type === 'alternatives' ? place.spots[0] : undefined;
      if (spot) {
        h.placeAtDestination({ map: spot.map, x: spot.x, y: spot.y, facing: 'south' });
        await h.settle();
      }
    }
    return h.session.captureState();
  } finally {
    h.dispose();
  }
}

test('击杀任务：quest-39 从进行中自然完成与 GM 完成的状态一致', async () => {
  const active = await advanceStoryHeadless({ content, state: freshState(), questId: 'quest-39', stopAt: 'active' });
  assert.equal(active.reached, true, active.warnings.join('；'));
  const source = active.state;
  const natural = await naturalCompletion(source, 'quest-39');
  const gm = await gmCompletion(source, 'quest-39');
  assert.equal(comparableStoryState(natural).quests['quest-39']?.status, 'completed');
  assertEquivalent(natural, gm, 'quest-39 击杀任务');
});

test('剧情完成事件：quest-242 自然完成的完成事件与世界变化和 GM 完成一致', async () => {
  // 把玩家放到待交付现场，避免自然 harness 为了走到事件舞台去清路障，
  // 顺带完成无关的 ready talk 任务；那不是完成事件本身的世界变化。
  const source = await preparedSource('quest-242', true);
  const natural = await naturalCompletion(source, 'quest-242');
  const gm = await gmCompletion(source, 'quest-242');
  assert.equal(comparableStoryState(natural).quests['quest-242']?.status, 'completed');
  assertEquivalent(natural, gm, 'quest-242 剧情完成事件');
});

test('交付 NPC 的 talk 任务：quest-190 会走正式摆放事件补齐 npc-413，状态和 GM 完成一致', async () => {
  const prepared = await preparedSource('quest-156');
  const ready = await advanceStoryHeadless({ content, state: prepared, questId: 'quest-190', stopAt: 'ready' });
  assert.equal(ready.reached, true, ready.warnings.join('；'));
  const source = ready.state;
  assert.equal(comparableStoryState(source).quests['quest-190']?.status, 'ready');
  assert.equal(
    source.storyWorld.entities.some(entity => entity.characterId === 'npc-413'),
    false,
    '源状态里还没有 npc-413',
  );
  const natural = await naturalCompletion(source, 'quest-190');
  const gm = await gmCompletion(source, 'quest-190');
  assert.equal(comparableStoryState(natural).quests['quest-190']?.status, 'completed');
  assertEquivalent(natural, gm, 'quest-190 交付 NPC talk 任务');
});

test('等待中的剧情战斗：quest-46 按真实 encounterResult won 结算，状态和 GM 完成一致', async () => {
  const seed = createQuestE2EHarness(content, {});
  let source: SessionState;
  try {
    seed.session.applyStoryCommands([{ type: 'quest', command: { type: 'accept', quest: 'quest-46' } }]);
    await seed.settle();
    const event = content.campaign.events.find(candidate => candidate.id === 'event-60')!;
    assert.equal(await seed.director.trigger({ id: event.id, script: event.script }), true, 'event-60 应开演');
    await seed.settle();
    assert.equal(seed.session.storyWorld.activeEncounters.length, 1, '应挂着 1 场剧情战斗');
    source = seed.session.captureState();
  } finally {
    seed.dispose();
  }

  const natural = await naturalCompletion(source, 'quest-46');
  const gm = await gmCompletion(source, 'quest-46');
  assert.equal(comparableStoryState(natural).quests['quest-46']?.status, 'completed');
  const difference = compareStoryStates(
    withoutStageEntityState(comparableStoryState(natural)),
    withoutStageEntityState(comparableStoryState(gm)),
  );
  assert.equal(difference, null, `quest-46 等待剧情战斗\n${describeStoryStateDifference(difference, '自然完成', 'GM 完成')}`);
});

test('并发支线：完成 quest-39 不改变同时进行中的 quest-64/65/66', async () => {
  const active = await advanceStoryHeadless({ content, state: freshState(), questId: 'quest-39', stopAt: 'active' });
  assert.equal(active.reached, true, active.warnings.join('；'));
  const sideQuests = ['quest-64', 'quest-65', 'quest-66'] as const;
  const seed = createQuestE2EHarness(content, {});
  let source: SessionState;
  try {
    restore(seed, active.state);
    seed.director.holdTriggers();
    for (const id of sideQuests) {
      seed.session.questBook.forceAvailable(id, true);
      assert.equal(seed.session.accept(id), true, `支线 ${id} 应能接取`);
    }
    seed.director.releaseTriggers();
    source = seed.session.captureState();
    for (const id of sideQuests) {
      assert.ok(['active', 'ready'].includes(comparableStoryState(source).quests[id]!.status), `${id} 应进行中`);
    }
  } finally {
    seed.dispose();
  }

  const natural = await naturalCompletion(source, 'quest-39');
  const gm = await gmCompletion(source, 'quest-39');
  const before = comparableQuestSubset(comparableStoryState(source), sideQuests);
  const afterNatural = comparableQuestSubset(comparableStoryState(natural), sideQuests);
  const afterGm = comparableQuestSubset(comparableStoryState(gm), sideQuests);
  assert.deepEqual(afterNatural, before, '自然完成不改变并发支线');
  assert.deepEqual(afterGm, before, 'GM 完成不改变并发支线');
  assertEquivalent(natural, gm, 'quest-39 与并发支线');
});
