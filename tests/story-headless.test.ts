import assert from 'node:assert/strict';
import test from 'node:test';
import { advanceStoryHeadless } from '../src/debug/story-headless.ts';
import { planQuestStart, type QuestStartMode } from '../src/debug/quest-jump.ts';
import { applyQuestStartPlan } from './helpers/quest-jump-fixture.ts';
import type { QuestStatus } from '../src/domain/content.ts';
import { mapPlacementCandidates, resolveMapActors } from '../src/domain/map-placement.ts';
import type { SessionState } from '../src/domain/session-state-snapshot.ts';
import { newStorySession } from '../src/domain/story-class.ts';
import {
  buildCampaignIndexes,
  createQuestE2EHarness,
  loadOfficialQuestContent,
} from './support/quest-e2e-harness.ts';

const content = loadOfficialQuestContent();
const campaign = content.campaign;

function createSession() {
  const hero = content.world.actors[campaign.start.actor];
  const selected = content.storyClasses.classes[0];
  assert.ok(hero, '主角定义存在');
  assert.ok(selected, '剧情职业存在');
  const session = newStorySession(campaign, hero, selected, content.items, content.stats, content.battle, content.companions);
  session.applyStoryCommands([{ type: 'travel', destination: { ...campaign.start, facing: 'south' } }]);
  return session;
}

function freshState(): SessionState {
  return createSession().captureState();
}

function jumpState(questId: string, mode: QuestStartMode): SessionState {
  const session = createSession();
  const plan = planQuestStart(campaign, session, questId, mode);
  applyQuestStartPlan(session, plan);
  if (plan.destination) session.applyStoryCommands([{ type: 'travel', destination: plan.destination }]);
  return session.captureState();
}

interface QuestProgressView {
  status: QuestStatus;
  goals: Record<string, number>;
}

function questProgress(state: SessionState, questId: string): QuestProgressView | undefined {
  return state.questBook.quests.find(([id]) => id === questId)?.[1];
}

function statusOf(state: SessionState, questId: string): QuestStatus | undefined {
  return questProgress(state, questId)?.status;
}

function statusMap(state: SessionState, questIds: readonly string[]): Record<string, QuestStatus | undefined> {
  return Object.fromEntries(questIds.map(questId => [questId, statusOf(state, questId)]));
}

function running(state: SessionState): ReadonlySet<string> {
  return new Set(state.questBook.runningQuestIds);
}

function completed(state: SessionState, eventId: string): boolean {
  return state.runtime.completedEvents.includes(eventId);
}

const SIDE_QUESTS = ['quest-64', 'quest-65', 'quest-66'] as const;
const UNRELATED_MAINLINE = ['quest-99', 'quest-198', 'quest-383', 'quest-466'] as const;

test('普通击杀任务：quest-39 从空档推进到待交付，8 个目标按真实敌人结算', async () => {
  const source = freshState();
  assert.equal(statusOf(source, 'quest-39'), 'available');

  const result = await advanceStoryHeadless({ content, state: source, questId: 'quest-39', stopAt: 'ready' });

  assert.equal(result.reached, true);
  const progress = questProgress(result.state, 'quest-39');
  assert.ok(progress, '任务进度存在');
  assert.equal(progress.goals.objective, 8, '8 只艾伦尼哨兵全部计入真实击杀目标');
  assert.ok(['ready', 'completed'].includes(progress.status), `quest-39 应停在待交付或已完成，实际 ${progress.status}`);
  assert.ok(completed(result.state, 'event-50'), '接取事件由区域源触发并完成');
  assert.ok((result.state.hero?.experience ?? 0) > (source.hero?.experience ?? 0), '击杀结算了经验');
  assert.ok(result.warnings.some(warning => warning.includes('区域事件')), '跳过了踏入区域，并写进警告');
  assert.ok(running(result.state).has('quest-39') || statusOf(result.state, 'quest-39') === 'completed');
});

test('剧情战斗：quest-206 的 waitEncounter 按胜利结算，再走完成事件', async () => {
  const source = jumpState('quest-205', 'active');
  assert.equal(statusOf(source, 'quest-205'), 'active');
  const beforeRunning = running(source);

  const result = await advanceStoryHeadless({ content, state: source, questId: 'quest-206', stopAt: 'completed' });

  assert.equal(result.reached, true);
  assert.equal(result.status, 'completed');
  assert.ok(completed(result.state, 'event-237'), '烽火台开场事件已触发');
  assert.ok(completed(result.state, 'event-238'), '战后的完成事件已触发');
  const encounter = result.state.storyWorld.encounters.find(entry => entry.definitionId === 'event-237-battle');
  assert.equal(encounter?.status, 'won', '剧情遭遇按胜利结算');
  assert.equal(statusOf(result.state, 'quest-205'), 'ready', '战后给予的太阳之水晶把前置任务推到待交付');
  assert.ok(
    result.state.bag.instances.some(instance => instance.item === 'solar-crystal'),
    'event-238 发放的太阳之水晶进入背包',
  );
  for (const questId of UNRELATED_MAINLINE) {
    assert.ok(beforeRunning.has(questId), `起点本就持有主线 ${questId}`);
    assert.ok(running(result.state).has(questId), `无关主线 ${questId} 推进后仍在进行中`);
  }
  assert.ok((result.state.hero?.experience ?? 0) > (source.hero?.experience ?? 0), '剧情战斗结算了经验');
});

test('多阶段主线：quest-40 available 只解锁，不触发任何接取演出', async () => {
  const source = freshState();
  assert.equal(statusOf(source, 'quest-40'), 'available');

  const result = await advanceStoryHeadless({ content, state: source, questId: 'quest-40', stopAt: 'available' });

  assert.equal(result.reached, true);
  assert.equal(result.status, 'available');
  assert.equal(result.destination?.map, 'inside-arnen-castle01-8b6ce276');
  assert.equal(completed(result.state, 'event-50'), false, 'available 停点不应接取 quest-39');
  assert.equal(statusOf(result.state, 'quest-39'), 'available');
});

test('多阶段主线：quest-40 ready 由真实前置击杀、接取与 ready 事件共同到达', async () => {
  const result = await advanceStoryHeadless({ content, state: freshState(), questId: 'quest-40', stopAt: 'ready' });

  assert.equal(result.reached, true);
  assert.equal(result.status, 'ready');
  assert.equal(statusOf(result.state, 'quest-39'), 'completed');
  for (const eventId of ['event-50', 'event-51', 'event-52']) {
    assert.ok(completed(result.state, eventId), `${eventId} 应完成`);
  }
  const restored40 = createSession();
  restored40.restoreState(result.state);
  assert.ok(
    campaign.placements.some(p => p.characterId === 'npc-59' && p.map === 'inside-arnen-castle01-8b6ce276' && restored40.visible(p)),
    '接取事件摆出的声明式 NPC 应可见',
  );
  assert.ok(
    campaign.placements.some(p => p.characterId === 'npc-63' && p.map === 'inside-arnen-castle01-8b6ce276' && restored40.visible(p)),
    'ready 事件摆出的声明式 NPC 应可见',
  );
  assert.ok(running(result.state).has('quest-40'));
  assert.ok(result.destination, '返回了跳转落点');
  // 落点跟随 ready 事件真正的收尾舞台（scene-5 把玩家放回城堡二层），而不是静态规划的阶段地点。
  assert.equal(result.destination.map, 'inside-arnen-castle02-9a1430d7', `落点应来自 ready 事件收尾现场，实际 ${result.destination.map}`);
});

test('多阶段主线：圣女线 quest-24 从 available 推进到 active', async () => {
  const source = freshState();
  assert.equal(statusOf(source, 'quest-24'), 'available');

  const result = await advanceStoryHeadless({ content, state: source, questId: 'quest-24', stopAt: 'active' });

  assert.equal(result.reached, true);
  assert.equal(result.status, 'active');
  assert.ok(completed(result.state, 'event-20'));
  const restored24 = createSession();
  restored24.restoreState(result.state);
  assert.ok(
    campaign.placements.some(p => p.id === 'story-npc-154' && p.map === 'hakan-desert-4-7c711a9e' && restored24.visible(p)),
    'event-20 完成后圣女随从声明式摆放应可见',
  );
  assert.equal(result.destination?.map, 'hakan-desert-3-60e61eaf');
});

test('并发支线：推进 quest-40 不改变 quest-64/65/66 与 quest-44 的状态', async () => {
  const harness = createQuestE2EHarness(content, {});
  try {
    const plan = planQuestStart(campaign, harness.session, 'quest-44', 'active');
    applyQuestStartPlan(harness.session, plan);
    if (plan.destination) harness.session.applyStoryCommands([{ type: 'travel', destination: plan.destination }]);
    harness.director.runtime.restore(harness.session.runtimeState);
    const indexes = buildCampaignIndexes(campaign);
    for (const questId of SIDE_QUESTS) {
      const quest = indexes.questById.get(questId);
      assert.ok(quest, `任务存在：${questId}`);
      await harness.admitViaGiver(quest);
      assert.ok(['active', 'ready'].includes(harness.session.status(questId)), `支线 ${questId} 已自然接取`);
    }
    const source = harness.session.captureState();
    const beforeStatuses = statusMap(source, [...SIDE_QUESTS, 'quest-44']);

    const result = await advanceStoryHeadless({ content, state: source, questId: 'quest-40', stopAt: 'active' });

    assert.equal(result.reached, true);
    assert.equal(result.status, 'active');
    assert.deepEqual(statusMap(result.state, [...SIDE_QUESTS, 'quest-44']), beforeStatuses, '无关任务状态不变');
    for (const questId of [...SIDE_QUESTS, 'quest-44']) {
      assert.ok(running(result.state).has(questId), `${questId} 仍在 runningQuestIds 中`);
    }
  } finally {
    harness.dispose();
  }
});

test('交付 NPC 不在源状态里可见时，无头驱动器按正式摆放事件补齐现场', async () => {
  // quest-190 的交付人 npc-413 由 quest-156 的 event-219 摆放。源状态只到 quest-156 active，
  // 所以无头推进 quest-191 完成时必须先走 event-219，而不是直接改任务状态。
  const seed = createQuestE2EHarness(content, {});
  let source: SessionState;
  try {
    await seed.prepareAndAdmitQuest('quest-156');
    source = seed.session.captureState();
    assert.equal(seed.session.status('quest-156'), 'active');
    assert.equal(seed.session.status('quest-190'), 'available');
    assert.equal(
      seed.session.storyWorld.captureState().entities.some(entity => entity.characterId === 'npc-413'),
      false,
      '源状态里还没有 npc-413',
    );
  } finally {
    seed.dispose();
  }

  const result = await advanceStoryHeadless({ content, state: source, questId: 'quest-191', stopAt: 'completed' });

  assert.equal(result.reached, true, result.warnings.join('；'));
  assert.equal(statusOf(result.state, 'quest-190'), 'completed', '交付人补齐后 quest-190 应完成');
  assert.equal(statusOf(result.state, 'quest-191'), 'completed');
});

test('available 跳转时接取现场 NPC 由正式摆放常驻，且不接取任务', async () => {
  const result = await advanceStoryHeadless({ content, state: freshState(), questId: 'quest-75', stopAt: 'available' });

  assert.equal(result.reached, true, result.warnings.join('；'));
  assert.equal(result.status, 'available', 'available 停点不能接取 quest-75');
  assert.equal(result.destination?.map, 'border-gateway-67e044a2');
  assert.equal(result.destination?.x, 72);
  assert.equal(result.destination?.y, 232);

  const session = createSession();
  session.restoreState(result.state);
  const map = content.maps.get('border-gateway-67e044a2');
  assert.ok(map);
  const projected = session.storyWorld.projectEntities(
    map.id,
    resolveMapActors({
      base: mapPlacementCandidates(map, content.campaign),
      map,
      campaign: content.campaign,
      active: entity => session.visible(entity),
    }),
    content.campaign.placements,
  );
  for (const characterId of ['npc-240', 'npc-58']) {
    assert.ok(
      projected.some(entity => entity.characterId === characterId),
      `${characterId} 应由正式摆放常驻接取现场，而不是依赖演出命令`,
    );
  }
});

test('并发主线：推进圣女线 quest-24 完成不覆盖同时进行的另一条主线 quest-180', async () => {
  const source = jumpState('quest-24', 'ready');
  assert.equal(statusOf(source, 'quest-24'), 'ready');
  assert.equal(statusOf(source, 'quest-25'), 'ready');
  assert.equal(statusOf(source, 'quest-180'), 'active');

  const result = await advanceStoryHeadless({ content, state: source, questId: 'quest-24', stopAt: 'completed' });

  assert.equal(result.reached, true);
  assert.equal(statusOf(result.state, 'quest-24'), 'completed');
  assert.equal(statusOf(result.state, 'quest-25'), 'completed');
  assert.equal(statusOf(result.state, 'quest-26'), 'active');
  assert.equal(statusOf(result.state, 'quest-180'), 'active', '另一条主线保持原状态');
  assert.ok(running(result.state).has('quest-180'));
  assert.ok(running(result.state).has('quest-26'));
  assert.equal(running(result.state).has('quest-24'), false);
});
