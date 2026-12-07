#!/usr/bin/env node
/**
 * 单任务验证：用真实剧情导演把一个任务推到指定阶段。
 *
 * 用法：
 *   npm run test:quest -- quest-477
 *   npm run test:quest -- quest-40 ready
 *
 * 阶段：available | active | ready | completed（默认 completed）。
 * 每个阶段都从独立新局开始，经过正式接取、目标达成或交付事件，不依赖 487 全量 E2E。
 */
import assert from 'node:assert/strict';
import process from 'node:process';
import { advanceStoryHeadless } from '../src/debug/story-headless.ts';
import {
  buildCampaignIndexes,
  createQuestE2EHarness,
  loadOfficialQuestContent,
} from '../tests/support/quest-e2e-harness.ts';

const PHASES = ['available', 'active', 'ready', 'completed'] as const;
type Phase = (typeof PHASES)[number];
const STATUS_ORDER = ['locked', 'available', 'active', 'ready', 'completed'] as const;

const usage = `用法：npm run test:quest -- <questId> [${PHASES.join('|')}]\n示例：npm run test:quest -- quest-477\n      npm run test:quest -- quest-40 ready`;

function reached(status: string, phase: Phase): boolean {
  return STATUS_ORDER.indexOf(status as (typeof STATUS_ORDER)[number])
    >= STATUS_ORDER.indexOf(phase as (typeof STATUS_ORDER)[number]);
}

async function driveToReady(
  harness: ReturnType<typeof createQuestE2EHarness>,
  questId: string,
  indexes: ReturnType<typeof buildCampaignIndexes>,
  quest: NonNullable<ReturnType<typeof indexes.questById.get>>,
): Promise<void> {
  if (harness.session.status(questId) !== 'active') return;
  if (quest.goals.length > 0 || (quest.handoverItems?.length ?? 0) > 0) {
    await harness.fulfillQuestGoals(quest);
    await harness.settleActiveEncounters();
  }
  for (const event of indexes.eventsReadyingQuest.get(questId) ?? []) {
    if (harness.session.status(questId) !== 'active') break;
    if (event.condition && !harness.session.evaluateCondition(event.condition)) continue;
    await harness.fireStoryEvent(event);
    await harness.settleActiveEncounters();
  }
}

async function run(questId: string, phase: Phase): Promise<void> {
  const official = loadOfficialQuestContent();
  const campaign = official.campaign;
  const indexes = buildCampaignIndexes(campaign);
  const quest = indexes.questById.get(questId);
  assert.ok(quest, `未知任务：${questId}`);

  const startedAt = Date.now();
  const harness = createQuestE2EHarness(official, { targetQuestId: questId, validateStages: true });
  try {
    if (phase === 'available') {
      // 和 GM 跳转一致：从当前会话快照经正式无头驱动器推进到 available，再按落点放人。
      const result = await advanceStoryHeadless({
        content: official,
        state: harness.session.captureState(),
        questId,
        stopAt: 'available',
      });
      assert.equal(
        result.reached,
        true,
        `任务 ${questId} 无头推进未到达 available，停在 ${result.status}：${result.warnings.join('；')}`,
      );
      harness.session.restoreState(result.state);
      harness.director.runtime.restore(harness.session.runtimeState);
      if (result.destination) harness.placeAtDestination(result.destination);
    } else {
      await harness.prepareAndAdmitQuest(questId);
      if (phase === 'ready') await driveToReady(harness, questId, indexes, quest);
      if (phase === 'completed') {
        const outcome = await harness.completeQuest(quest);
        assert.ok(outcome === 'completed' || outcome === 'terminal-landmark', `任务 ${questId} 未结清：${outcome}`);
        assert.ok(
          harness.session.questBook.completedCycles(questId) >= 1 || outcome === 'terminal-landmark',
          `任务 ${questId} 没有产生完成记录`,
        );
      }
    }

    const status = harness.session.status(questId);
    assert.ok(reached(status, phase), `任务 ${questId} 未到达 ${phase}，当前为 ${status}`);
    const cycles = harness.session.questBook.completedCycles(questId);
    const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);
    console.log(`任务 ${questId}「${quest.title}」阶段 ${phase} 通过：状态 ${status}，完成轮次 ${cycles}，耗时 ${elapsed}s`);
  } finally {
    harness.dispose();
  }
}

async function main(): Promise<void> {
  const [questId, rawPhase = 'completed'] = process.argv.slice(2);
  if (!questId || questId === '--help' || questId === '-h') {
    console.error(usage);
    process.exitCode = questId ? 0 : 2;
    return;
  }
  if (!PHASES.includes(rawPhase as Phase)) {
    console.error(`未知阶段：${rawPhase}\n${usage}`);
    process.exitCode = 2;
    return;
  }
  try {
    await run(questId, rawPhase as Phase);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    if (process.env.DEBUG && error instanceof Error) console.error(error.stack);
    process.exitCode = 1;
  }
}

await main();
