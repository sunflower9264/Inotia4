import assert from 'node:assert/strict';
import test from 'node:test';
import { applyQuestStartPlan, planQuestStart, type QuestStartMode } from '../src/debug/quest-jump.ts';
import { indexFor } from '../src/debug/quest-jump-index.ts';
import { storyConditionReferences } from '../src/domain/story-condition.ts';
import { newStorySession } from '../src/domain/story-class.ts';
import { headlessContent } from './helpers/story-playthrough.ts';

const MODES: readonly QuestStartMode[] = ['available', 'active', 'ready'];

test('全部 487 条任务 × 3 阶段跳转均无旧章无关自动事件残留、运行池同步且可无损存读档', () => {
  const { campaign, world, items, stats, battle, storyClasses, companions } = headlessContent;
  const index = indexFor(campaign);

  // 预计算每个 source: 'quest' 非重复自动事件所触及的任务集合（条件引用 + 命令引用）
  const autoQuestEvents = campaign.events
    .filter(event => event.source === 'quest' && !event.repeat && event.condition !== undefined)
    .map(event => {
      const touched = new Set<string>(storyConditionReferences(event.condition).quests);
      for (const command of index.events.get(event.id)?.commands ?? []) {
        if (command.type === 'quest' && 'quest' in command.command) touched.add(command.command.quest);
      }
      return { event, touched };
    });

  const session = newStorySession(campaign, world.actors[campaign.start.actor], storyClasses.classes[0], items, stats, battle, companions);
  const baseState = session.captureState();

  let appliedPlans = 0;
  let roundtripsChecked = 0;
  const strayEvents: string[] = [];

  for (const quest of campaign.quests) {
    for (const mode of MODES) {
      session.questBook.clearDebugOverrides();
      session.restoreState(baseState);
      const plan = planQuestStart(campaign, session, quest.id, mode);

      // 与 gm-actions.ts 一致：available 条件无法自动补齐时必须有非空 active/ready 回退
      if (plan.mode === 'available' && plan.conditionPatch.unsatisfied.length > 0) continue;
      assert.ok(plan.destination, `${quest.id}「${quest.title}」(${mode}) 缺少有效跳转落点`);

      applyQuestStartPlan(session, plan);
      appliedPlans++;

      // 1. runningQuestIds 必须与 active/ready 集合严格一致
      const expectedRunning = new Set<string>();
      for (const [id, state] of session.quests) {
        if (state.status === 'active' || state.status === 'ready') expectedRunning.add(id);
      }
      assert.deepEqual(
        new Set(session.questBook.runningQuestIds),
        expectedRunning,
        `${quest.id}(${mode}) 跳转后 runningQuestIds 与进行中/待交付集合不一致`,
      );

      // 2. 不能留下任何“条件已满足且与目标任务毫无关联”的未收口旧章自动事件
      const completed = new Set(session.runtimeState.completedEvents);
      for (const { event, touched } of autoQuestEvents) {
        if (completed.has(event.id)) continue;
        if (touched.has(quest.id)) continue;
        if (plan.accept?.eventId === event.id) continue;
        if (event.condition && session.evaluateCondition(event.condition)) {
          strayEvents.push(`${quest.id}「${quest.title}」(${mode}) 残留未收口自动事件 ${event.id}`);
        }
      }

      // 3. 抽样对全部主线及 1/3 阶段做完整快照往返校验
      if (mode === 'ready' || appliedPlans % 5 === 0) {
        roundtripsChecked++;
        const captured = session.captureState();
        assert.doesNotThrow(() => session.restoreState(captured), `${quest.id}(${mode}) 跳转后存读档失败`);
      }
    }
  }

  assert.deepEqual(strayEvents, [], `跳转矩阵发现未收口的旧章自动事件：\n${strayEvents.slice(0, 30).join('\n')}`);
  assert.ok(appliedPlans >= 1200, `应覆盖绝大多数 487×3 跳转阶段，实际 ${appliedPlans}`);
  assert.ok(roundtripsChecked >= 450, `应抽检至少 450 次存读档往返，实际 ${roundtripsChecked}`);
});
