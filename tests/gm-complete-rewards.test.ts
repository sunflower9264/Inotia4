import assert from 'node:assert/strict';
import test from 'node:test';
import { createGmActions, type GmStoryHeadlessPort } from '../src/debug/gm-actions.ts';
import { completeCurrentQuestAction } from '../src/debug/gm-quest-completion.ts';
import { moneyGain } from '../src/domain/economy.ts';
import { gmStoryPorts } from './helpers/story-playthrough.ts';
import { createQuestE2EHarness, loadOfficialQuestContent } from './support/quest-e2e-harness.ts';

const content = loadOfficialQuestContent();

/** 用正式 E2E 底座把目标任务推进到自然完成前的现场，再从同一份存档走 GM 完成。 */
async function preparedGm(questId: string, options: { storyHeadless?: GmStoryHeadlessPort } = {}) {
  const h = createQuestE2EHarness(content, {});
  await h.prepareAndAdmitQuest(questId);
  const ports = gmStoryPorts(h, content);
  const gm = createGmActions({
    session: h.session,
    campaign: content.campaign,
    director: h.director,
    status: () => ({ mode: 'game', ready: true }),
    report: async () => true,
    storyJump: ports.storyJump,
    storyHeadless: options.storyHeadless ?? ports.storyHeadless,
  });
  return { h, gm };
}

test('GM 完成任务执行正式完成脚本，发放奖励并播放完成弹窗', async () => {
  const { h, gm } = await preparedGm('quest-489');
  try {
    const result = await gm.completeCurrentQuest('quest-489');
    assert.equal(result.ok, true, result.reason);
    assert.equal(h.session.status('quest-489'), 'completed');
    assert.deepEqual(h.session.rewardReceiptFor('quest-489'),
      { experience: 0, money: 0, items: [{ item: 'adventurer-set', quantity: 1 }] });
    assert.equal(h.session.bag.count('adventurer-set'), 1);
    assert.ok(h.log.popups.some(popup => popup.kind === 'complete' && popup.questId === 'quest-489'),
      `完成弹窗应出现：${h.log.popups.map(popup => `${popup.kind}:${popup.questId}`).join(',')}`);
  } finally {
    h.dispose();
  }
});

test('GM 完成任务第一次点击就发放经验与金币', async () => {
  const { h, gm } = await preparedGm('quest-240');
  try {
    const result = await gm.completeCurrentQuest('quest-240');
    assert.equal(result.ok, true, result.reason);
    assert.equal(h.session.status('quest-240'), 'completed');
    assert.deepEqual(h.session.rewardReceiptFor('quest-240'), { experience: 2678, money: 1100, items: [] });
  } finally {
    h.dispose();
  }
});

test('GM 完成任务结算后扣掉交付物，并接取完成脚本里的下一任务', async () => {
  const { h, gm } = await preparedGm('quest-302');
  try {
    h.session.applyStoryCommands([{ type: 'item-give', item: 'rusty-sword', quantity: 1 }]);
    assert.equal(h.session.bag.count('rusty-sword'), 1);
    const result = await gm.completeCurrentQuest('quest-302');
    assert.equal(result.ok, true, result.reason);
    assert.equal(h.session.status('quest-302'), 'completed');
    assert.deepEqual(h.session.rewardReceiptFor('quest-302'), { experience: 13560, money: 0, items: [] });
    assert.equal(h.session.bag.count('rusty-sword'), 0, '交付物必须被结算扣掉');
    assert.equal(h.session.status('quest-303'), 'active', '完成脚本接取的下一任务应进入进行中');
  } finally {
    h.dispose();
  }
});

test('GM 完成任务补齐同一完成事件里兄弟任务的交付物并接取后续任务', async () => {
  const { h, gm } = await preparedGm('quest-374');
  try {
    const result = await gm.completeCurrentQuest('quest-374');
    assert.equal(result.ok, true, result.reason);
    assert.equal(h.session.status('quest-374'), 'completed');
    assert.equal(h.session.status('quest-373'), 'completed', '同一事件结算的兄弟任务也应完成');
    const sibling = h.session.definition('quest-373')!;
    assert.deepEqual(h.session.rewardReceiptFor('quest-373'), {
      experience: sibling.rewards?.experience ?? 0,
      money: moneyGain(sibling.rewards?.money ?? 0),
      items: [],
    });
    assert.equal(h.session.bag.count('memory-pieces'), 0, '兄弟任务的记忆碎片应被结算扣掉');
    assert.ok(['active', 'ready', 'completed'].includes(h.session.status('quest-386')),
      `后续任务应已接取并继续推进：${h.session.status('quest-386')}`);
  } finally {
    h.dispose();
  }
});

test('GM 完成任务同步结算后补播正式完成弹窗', async () => {
  const first = await preparedGm('quest-157');
  try {
    const result = await first.gm.completeCurrentQuest('quest-157');
    assert.equal(result.ok, true, result.reason);
    assert.equal(first.h.session.status('quest-157'), 'completed');
    assert.ok(first.h.log.popups.some(popup => popup.kind === 'complete' && popup.questId === 'quest-157'));
  } finally {
    first.h.dispose();
  }

  const second = await preparedGm('quest-242');
  try {
    await second.gm.completeCurrentQuest('quest-242');
    assert.equal(second.h.session.status('quest-242'), 'completed');
    assert.ok(second.h.log.popups.some(popup => popup.kind === 'complete' && popup.questId === 'quest-242'));
  } finally {
    second.h.dispose();
  }
});

test('GM 完成任务在没有交付 NPC 时走正式完成事件并接取下一任务', async () => {
  const { h, gm } = await preparedGm('quest-208');
  try {
    const result = await gm.completeCurrentQuest('quest-208');
    assert.equal(result.ok, true, result.reason);
    assert.equal(h.session.status('quest-208'), 'completed');
    assert.ok(['active', 'ready'].includes(h.session.status('quest-209')), `quest-209=${h.session.status('quest-209')}`);
  } finally {
    h.dispose();
  }
});

test('GM 完成任务交付 quest-138 时接取 quest-139', async () => {
  const { h, gm } = await preparedGm('quest-138');
  try {
    const result = await gm.completeCurrentQuest('quest-138');
    assert.equal(result.ok, true, result.reason);
    assert.equal(h.session.status('quest-138'), 'completed');
    assert.ok(['active', 'ready'].includes(h.session.status('quest-139')), `quest-139=${h.session.status('quest-139')}`);
  } finally {
    h.dispose();
  }
});

test('无头推进失败时回滚到完成前状态，不留下半完成的交付物或任务进度', async () => {
  const { h, gm } = await preparedGm('quest-373', {
    storyHeadless: { content: async () => { throw new Error('无头推进失败'); } },
  });
  try {
    const before = h.session.captureState();
    const result = await gm.completeCurrentQuest('quest-373');
    assert.equal(result.ok, false);
    assert.match(result.reason ?? '', /无头推进失败/);
    const after = h.session.captureState();
    assert.equal(after.questBook.quests.find(([id]) => id === 'quest-373')?.[1].status,
      before.questBook.quests.find(([id]) => id === 'quest-373')?.[1].status,
      '回滚后任务状态不变');
    assert.equal(h.session.bag.count('memory-pieces'), 0, '失败不能补入交付物');
  } finally {
    h.dispose();
  }
});

test('完成任务把无头推进的补足金币警告合并进 GM 返回原因', async () => {
  const h = createQuestE2EHarness(content, {});
  try {
    await h.prepareAndAdmitQuest('quest-157');
    const result = await completeCurrentQuestAction({
      session: h.session,
      campaign: content.campaign,
      advance: async () => ({ ok: true, reason: '为购买任务物品 healing-potion-s 补足金币 12。' }),
    }, 'quest-157');

    assert.equal(result.ok, true, result.reason);
    assert.match(result.reason ?? '', /已完成任务「/);
    assert.match(result.reason ?? '', /补足金币 12/, '补足金币警告不能只留在推进器内部');
  } finally {
    h.dispose();
  }
});
