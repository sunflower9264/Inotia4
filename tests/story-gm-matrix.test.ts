import assert from 'node:assert/strict';
import test from 'node:test';
import { createGmActions } from '../src/debug/gm-actions.ts';
import type { Campaign, CampaignQuest } from '../src/domain/campaign.ts';
import { moneyGain } from '../src/domain/economy.ts';
import { newStorySession } from '../src/domain/story-class.ts';
import { StoryDirector, type StoryUI } from '../src/domain/story-director.ts';
import { encounterSpawnId } from '../src/domain/world-enemies.ts';
import { headlessContent } from './helpers/story-playthrough.ts';

function createFastGmHarness(campaign: Campaign = headlessContent.campaign) {
  const { world, items, stats, battle, storyClasses, companions } = headlessContent;
  const session = newStorySession(campaign, world.actors[campaign.start.actor], storyClasses.classes[0], items, stats, battle, companions);
  session.applyStoryCommands([{ type: 'travel', destination: { ...campaign.start, facing: 'south' } }]);
  const popups: string[] = [];
  const errors: unknown[] = [];
  const ui: StoryUI = {
    async dialogue() {},
    async choice(prompt, options) {
      // 升级教学是循环提问菜单，最后一项是退出；章节确认等单次分支第一项是继续。
      if (prompt.includes('想知道些什么') || prompt.includes('疑问')) return options.at(-1)!;
      return options[0]!;
    },
    async questPopup(kind, quest) {
      popups.push(`${kind}:${quest.id}`);
    },
    closeDialogue() {},
    skipDialogue() {},
  };
  const presentation = {
    begin() {},
    async execute() {},
    async finish() {},
    async release() {},
  };
  const director = new StoryDirector(campaign, session, ui, () => {}, presentation);
  director.onError = error => errors.push(error);
  const gm = createGmActions({
    session,
    campaign,
    director,
    status: () => ({ mode: 'game', ready: true }),
    report: async () => true,
  });

  const drain = async () => {
    for (let step = 0; step < 8; step++) {
      await director.whenIdle();
      await new Promise<void>(resolve => setImmediate(resolve));
      await director.whenIdle();
      const active = session.storyWorld.activeEncounters;
      if (!active.length) break;
      for (const encounter of active) {
        for (const spawn of encounter.spawns) {
          session.enemyDefeated({ ...spawn, id: encounterSpawnId(encounter.id, spawn.id), respawn: false });
        }
        await director.encounterResult(encounter.id, 'won', `result:${encounter.id}:won`);
      }
    }
    if (errors.length) throw errors[0];
  };

  const baseState = session.captureState();
  const reset = () => {
    director.holdTriggers();
    director.cancel();
    session.questBook.clearDebugOverrides();
    session.restoreState(baseState);
    popups.length = 0;
    errors.length = 0;
    director.releaseTriggers();
  };

  return { session, director, gm, popups, errors, drain, reset };
}

async function checkQuestGmCompletion(
  h: ReturnType<typeof createFastGmHarness>,
  quest: CampaignQuest,
): Promise<{ completed: boolean; reason?: string }> {
  h.reset();
  const result = h.gm.completeCurrentQuest(quest.id);
  await h.drain();

  const stuckRuns = h.director.runtime.snapshot().runs.filter(run => run.status === 'running');
  assert.deepEqual(stuckRuns, [], `任务 ${quest.id}「${quest.title}」留下僵尸 running 剧情运行`);

  if (!result.ok) {
    assert.ok(result.reason && result.reason.length > 0, `任务 ${quest.id} 失败必须给出明确原因`);
    return { completed: false, reason: result.reason };
  }

  const settled = h.session.status(quest.id) === 'completed' || h.session.questBook.completedCycles(quest.id) >= 1;
  if (!settled) return { completed: false, reason: `未进入完成态：${h.session.status(quest.id)}` };

  if (quest.journal !== false) {
    assert.ok(
      h.popups.includes(`complete:${quest.id}`),
      `日志内任务 ${quest.id}「${quest.title}」GM 完成后缺少完成弹窗（popups=[${h.popups.join(',')}]）`,
    );
  } else {
    assert.equal(
      h.popups.includes(`complete:${quest.id}`),
      false,
      `日志外任务 ${quest.id}「${quest.title}」不应弹出完成弹窗`,
    );
  }

  const receipt = h.session.rewardReceiptFor(quest.id);
  if (receipt) {
    assert.equal(receipt.experience, quest.rewards?.experience ?? 0, `${quest.id} 经验收据不一致`);
    assert.equal(receipt.money, moneyGain(quest.rewards?.money ?? 0), `${quest.id} 金币收据不一致`);
  }

  const captured = h.session.captureState();
  assert.doesNotThrow(() => h.session.restoreState(captured), `${quest.id} 完成后状态快照必须可无损读回`);
  return { completed: true };
}

test('全部 487 条任务的 GM 完成通道无崩溃、无僵尸运行、弹窗与收据正确且可存读档', async () => {
  const { campaign } = headlessContent;
  const h = createFastGmHarness(campaign);
  let completed = 0;
  const unresolved: string[] = [];

  try {
    for (const quest of campaign.quests) {
      const outcome = await checkQuestGmCompletion(h, quest);
      if (outcome.completed) completed++;
      else unresolved.push(`${quest.id}「${quest.title}」(${outcome.reason ?? 'unknown'})`);
    }
  } finally {
    h.gm.dispose();
    h.director.dispose();
  }

  // 只有两条天然无完成入口的终态日志外任务允许单点失败；集合必须精确，新增失败或修好一条都要显式更新。
  const knownUnresolved = new Set(['quest-459', 'quest-472']);
  const failedIds = unresolved.map(line => line.slice(0, line.indexOf('「')));
  assert.deepEqual([...failedIds].sort(), [...knownUnresolved].sort(),
    `GM 完成通道未完成集合变化，未完成=[${unresolved.join('; ')}]`);
  for (const quest of campaign.quests) {
    if (!knownUnresolved.has(quest.id)) continue;
    assert.equal(quest.journal, false, `日志内任务不应在 GM 完成通道失败：${quest.id}`);
  }
  assert.equal(completed, campaign.quests.length - knownUnresolved.size,
    `GM 完成通道应完成 ${campaign.quests.length - knownUnresolved.size} 条任务，当前 ${completed}`);
});

test('全部带交付物的任务在完成剧情被阻断时零物品泄漏且不把 all 任务钉死在 ready', () => {
  const { campaign } = headlessContent;
  const withHandover = campaign.quests.filter(q => (q.handoverItems?.length ?? 0) > 0);
  assert.ok(withHandover.length >= 100, `应覆盖全部带交付物任务，当前 ${withHandover.length}`);

  const h = createFastGmHarness(campaign);
  try {
    for (const quest of withHandover) {
      h.reset();
      h.director.holdTriggers();
      const before = new Map((quest.handoverItems ?? []).map(item => [item.item, h.session.bag.count(item.item)]));
      const grantedOnAccept = new Map<string, number>();
      for (const gift of quest.onAcceptItems ?? []) {
        grantedOnAccept.set(gift.item, (grantedOnAccept.get(gift.item) ?? 0) + gift.quantity);
      }
      const result = h.gm.completeCurrentQuest(quest.id);
      if (result.ok) continue;
      const acceptedNow = h.session.status(quest.id) === 'active' || h.session.status(quest.id) === 'ready';
      let supplementedAny = false;
      for (const item of quest.handoverItems ?? []) {
        const expected = (before.get(item.item) ?? 0) + (acceptedNow ? (grantedOnAccept.get(item.item) ?? 0) : 0);
        if (acceptedNow && expected < item.quantity) supplementedAny = true;
        assert.equal(
          h.session.bag.count(item.item),
          expected,
          `任务 ${quest.id}「${quest.title}」触发被阻断后泄漏交付物 ${item.item}`,
        );
      }
      if (quest.completion === 'all' && supplementedAny) {
        assert.notEqual(
          h.session.status(quest.id),
          'ready',
          `任务 ${quest.id}「${quest.title}」撤回交付物后不能钉死在 ready`,
        );
      }
    }
  } finally {
    h.gm.dispose();
    h.director.dispose();
  }
});

test('GM 完成矩阵反作弊自证：删掉完成脚本里的 quest-popup 时日志内任务必报错', async () => {
  const mutated = structuredClone(headlessContent.campaign);
  const quest = mutated.quests.find(q => q.journal !== false && q.completeScript && mutated.scripts[q.completeScript])!;
  const script = mutated.scripts[quest.completeScript!]!;
  for (const node of script.nodes) {
    node.presentation = node.presentation.filter(action => action.type !== 'quest-popup');
  }
  const h = createFastGmHarness(mutated);
  try {
    await assert.rejects(
      () => checkQuestGmCompletion(h, quest),
      /缺少完成弹窗/,
      '删掉日志内任务的完成弹窗后矩阵必须报错',
    );
  } finally {
    h.gm.dispose();
    h.director.dispose();
  }
});
