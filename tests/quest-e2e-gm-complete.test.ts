import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createGmActions } from '../src/debug/gm-actions.ts';
import { loadStoryHeadlessContent } from '../src/debug/story-headless-load.ts';
import { moneyGain } from '../src/domain/economy.ts';
import { gmStoryPorts } from './helpers/story-playthrough.ts';
import { createQuestE2EHarness, loadOfficialQuestContent } from './support/quest-e2e-harness.ts';

/**
 * GM 完成任务全量闭环（单独运行，不进入 test:all）。
 * 每条任务先用正式 E2E 底座 prepareAndAdmitQuest 推到自然完成现场，再走 GM completeCurrentQuest，
 * 校验完成态、完成收据、日志内完成弹窗与存读档往返。
 * `GM_COMPLETE_SAMPLE=20` 可只跑抽样并打印单条耗时与全量预估。
 */
const content = loadOfficialQuestContent();
const rawDrops = () => JSON.parse(readFileSync(new URL('../public/content/drops.json', import.meta.url), 'utf8'));
const mapsByFile = new Map(content.world.maps.map(reference => [reference.file, content.maps.get(reference.id)!]));

/** 与 GM 桥接一致：每条任务只加载任务链所需的地图子集，而不是测试用的全量内容。 */
async function loadedContent(questId: string, currentMap?: string) {
  return loadStoryHeadlessContent({
    campaign: content.campaign,
    world: content.world,
    source: {
      drops: async () => rawDrops(),
      springs: async () => content.springs,
      map: async file => {
        const map = mapsByFile.get(file);
        if (!map) throw new Error(`测试内容缺少地图文件：${file}`);
        return map;
      },
    },
    items: content.items,
    stats: content.stats,
    battle: content.battle,
    storyClasses: content.storyClasses,
    companions: content.companions,
    shops: content.shops,
    currentMap,
  }, questId);
}

function sampleQuests(size: number) {
  const all = content.campaign.quests;
  if (size >= all.length) return all;
  const step = all.length / size;
  return Array.from({ length: size }, (_, index) => all[Math.floor(index * step)]!);
}

const requestedSample = Number.parseInt(process.env.GM_COMPLETE_SAMPLE ?? '', 10);
const quests = Number.isSafeInteger(requestedSample) && requestedSample > 0
  ? sampleQuests(requestedSample)
  : content.campaign.quests;

test(`GM 完成任务全量闭环（${quests.length}/${content.campaign.quests.length} 条）`, { timeout: 30 * 60 * 1000 }, async () => {
  const failures: string[] = [];
  const timings: { id: string; milliseconds: number }[] = [];
  let gmCompleted = 0;
  let alreadyCompleted = 0;
  const expectedUnresolved: string[] = [];

  for (const [index, quest] of quests.entries()) {
    const started = performance.now();
    console.error(`[gm-complete] ${index + 1}/${quests.length} ${quest.id}「${quest.title}」开始`);
    let harness: ReturnType<typeof createQuestE2EHarness> | undefined;
    try {
      harness = createQuestE2EHarness(content, {});
      await harness.prepareAndAdmitQuest(quest.id);
      const session = harness.session;
      const cyclesBefore = session.questBook.completedCycles(quest.id);
      if (session.status(quest.id) === 'completed') {
        alreadyCompleted += 1;
      } else {
        const gm = createGmActions({
          session,
          campaign: content.campaign,
          director: harness.director,
          ...gmStoryPorts(harness, await loadedContent(quest.id, session.storyWorld.currentLocation?.map)),
        });
        const result = await gm.completeCurrentQuest(quest.id);
        if (!result.ok) {
          const completing = harness.indexes.eventsCompletingQuest.get(quest.id) ?? [];
          const terminalLandmark = !quest.delivery && !quest.completeScript && !quest.interactionEvent
            && completing.length === 0;
          if (terminalLandmark && quest.journal === false) {
            expectedUnresolved.push(quest.id);
            continue;
          }
          throw new Error(result.reason ?? '未知原因');
        }
        gmCompleted += 1;
      }

      // 可重复任务或完成后被剧情重置的任务会重新开放为 available；用完成周期数而不是当前状态判断。
      assert.ok(
        session.status(quest.id) === 'completed' || session.questBook.completedCycles(quest.id) > cyclesBefore,
        `${quest.id} 未完成任何新周期（当前 ${session.status(quest.id)}）`,
      );
      const receipt = session.rewardReceiptFor(quest.id);
      if (receipt) {
        assert.equal(receipt.experience, quest.rewards?.experience ?? 0, `${quest.id} 经验收据不一致`);
        assert.equal(receipt.money, moneyGain(quest.rewards?.money ?? 0), `${quest.id} 金币收据不一致`);
      }
      const completions = harness.log.popups.filter(popup => popup.kind === 'complete' && popup.questId === quest.id);
      assert.equal(completions.length > 0, quest.journal !== false, `${quest.id} 完成弹窗与日志可见性不一致`);

      const state = session.captureState();
      assert.doesNotThrow(() => session.restoreState(state), `${quest.id} 完成后状态快照必须可无损读回`);
    } catch (error) {
      const message = `${quest.id}「${quest.title}」：${error instanceof Error ? error.message : String(error)}`;
      console.error(`[gm-complete] 失败 ${message}`);
      failures.push(message);
    } finally {
      harness?.dispose();
      timings.push({ id: quest.id, milliseconds: performance.now() - started });
      console.error(`[gm-complete] ${index + 1}/${quests.length} ${quest.id} ${Math.round(performance.now() - started)}ms`);
    }
  }

  const total = timings.reduce((sum, entry) => sum + entry.milliseconds, 0);
  const average = timings.length ? total / timings.length : 0;
  const fullEstimate = average * content.campaign.quests.length / 1000;
  const slowest = [...timings].sort((left, right) => right.milliseconds - left.milliseconds).slice(0, 5);
  console.error([
    `GM 完成任务闭环：样本 ${timings.length} 条，GM 完成 ${gmCompleted} 条，准备态已天然完成 ${alreadyCompleted} 条，`,
    `终态日志外任务 ${expectedUnresolved.length} 条${expectedUnresolved.length ? `（${expectedUnresolved.join('、')}）` : ''}。`,
    `总耗时 ${(total / 1000).toFixed(1)}s，平均 ${Math.round(average)}ms/条，全量 ${content.campaign.quests.length} 条预估 ${(fullEstimate / 60).toFixed(1)} 分钟。`,
    `最慢：${slowest.map(entry => `${entry.id} ${Math.round(entry.milliseconds)}ms`).join('；')}`,
  ].join(''));
  assert.deepEqual(failures, [], failures.join('\n'));
});
