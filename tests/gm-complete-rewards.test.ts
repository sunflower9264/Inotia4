import assert from 'node:assert/strict';
import test from 'node:test';
import { createGmActions } from '../src/debug/gm-actions.ts';
import { moneyGain } from '../src/domain/economy.ts';
import { playthrough } from './helpers/story-playthrough.ts';

function gmFor(h: ReturnType<typeof playthrough>) {
  return createGmActions({
    session: h.session,
    campaign: h.session.campaign,
    director: h.director,
    status: () => ({ mode: 'game', ready: true }),
    report: async () => true,
  });
}

async function complete(h: ReturnType<typeof playthrough>, questId: string): Promise<void> {
  const result = gmFor(h).completeCurrentQuest(questId);
  assert.equal(result.ok, true, result.reason);
  await h.idle();
}

test('GM 完成任务执行正式完成脚本，并播放对白与完成弹窗', async () => {
  const h = playthrough();
  try {
    await complete(h, 'quest-489');
    assert.equal(h.session.status('quest-489'), 'completed');
    assert.deepEqual(h.session.rewardReceiptFor('quest-489'),
      { experience: 0, money: 0, items: [{ item: 'adventurer-set', quantity: 1 }] });
    assert.equal(h.session.bag.count('adventurer-set'), 1);
    assert.ok(h.popups.includes('complete:quest-489'), `完成弹窗应出现：${h.popups.join(',')}`);
    assert.ok(h.lines.some(line => line.includes('谢谢你喜欢这个同人作品')), `完成对白应出现：${h.lines.join(' | ')}`);
  } finally {
    h.director.dispose();
  }
});

test('GM 完成任务第一次点击就发放经验与金币', async () => {
  const h = playthrough();
  try {
    await complete(h, 'quest-240');
    assert.equal(h.session.status('quest-240'), 'completed');
    assert.deepEqual(h.session.rewardReceiptFor('quest-240'), { experience: 2678, money: 1100, items: [] });
  } finally {
    h.director.dispose();
  }
});

test('GM 完成任务结算后扣掉交付物，并接取完成脚本里的下一任务', async () => {
  const h = playthrough();
  try {
    await complete(h, 'quest-302');
    assert.equal(h.session.status('quest-302'), 'completed');
    assert.deepEqual(h.session.rewardReceiptFor('quest-302'), { experience: 13560, money: 0, items: [] });
    assert.equal(h.session.bag.count('rusty-sword'), 0, '临时补入的交付物必须被结算扣掉');
    assert.equal(h.session.status('quest-303'), 'active', '完成脚本接取的下一任务应进入进行中');
  } finally {
    h.director.dispose();
  }
});

test('GM 完成任务不会顺带完成另一个共享触发条件的待交付任务', async () => {
  const h = playthrough();
  try {
    h.session.questBook.forceAvailable('quest-22', true);
    assert.equal(h.session.accept('quest-22'), true);
    const quest22 = h.session.definition('quest-22')!;
    h.session.questBook.forceProgress('quest-22', {
      ...h.session.questBook.state('quest-22')!,
      status: 'ready',
      goals: Object.fromEntries(quest22.goals.map(goal => [goal.id, goal.quantity])),
    });
    h.session.questBook.forceAvailable('quest-22', false);
    assert.equal(h.session.status('quest-22'), 'ready');

    await complete(h, 'grafton-mission');
    assert.equal(h.session.status('grafton-mission'), 'completed');
    assert.deepEqual(h.session.rewardReceiptFor('grafton-mission'), { experience: 1490, money: 0, items: [] });
    assert.equal(h.session.status('quest-22'), 'ready', '另一个待交付任务不能被误结算');
  } finally {
    h.director.dispose();
  }
});

test('GM 完成任务让玩家正常选择章节分支，选继续后正式完成', async () => {
  const h = playthrough();
  try {
    h.choices(['option-0']);
    await complete(h, 'quest-164');
    assert.equal(h.session.status('quest-164'), 'completed');
  } finally {
    h.director.dispose();
  }
});

test('GM 完成任务在完成事件条件尚未满足时也能首次结算并发放奖励', async () => {
  const h = playthrough();
  try {
    await complete(h, 'quest-242');
    assert.equal(h.session.status('quest-242'), 'completed');
    assert.deepEqual(h.session.rewardReceiptFor('quest-242'), { experience: 13390, money: 1200, items: [] });
  } finally {
    h.director.dispose();
  }
});

test('GM 完成任务同步结算后补播正式完成弹窗', async () => {
  const h = playthrough();
  try {
    await complete(h, 'quest-157');
    assert.equal(h.session.status('quest-157'), 'completed');
    assert.ok(h.popups.includes('complete:quest-157'), `完成弹窗应出现：${h.popups.join(',')}`);
    await complete(h, 'quest-212');
    assert.ok(h.popups.includes('complete:quest-212'), `完成弹窗应出现：${h.popups.join(',')}`);
  } finally {
    h.director.dispose();
  }
});

test('GM 完成任务补齐同一完成事件里兄弟任务的交付物', async () => {
  const h = playthrough();
  try {
    await complete(h, 'quest-374');
    assert.equal(h.session.status('quest-374'), 'completed');
    assert.equal(h.session.status('quest-373'), 'completed', '同一事件结算的兄弟任务也应完成');
    const sibling = h.session.definition('quest-373')!;
    assert.deepEqual(h.session.rewardReceiptFor('quest-373'), {
      experience: sibling.rewards?.experience ?? 0,
      money: moneyGain(sibling.rewards?.money ?? 0),
      items: [],
    });
    assert.equal(h.session.bag.count('memory-pieces'), 0, '兄弟任务的记忆碎片应被结算扣掉');
    assert.ok(['active', 'ready'].includes(h.session.status('quest-386')), `下一任务应激活：${h.session.status('quest-386')}`);
  } finally {
    h.director.dispose();
  }
});

test('GM 完成任务在没有交付 NPC 时走正式完成事件并接取下一任务', async () => {
  const h = playthrough();
  try {
    await complete(h, 'quest-208');
    assert.equal(h.session.status('quest-208'), 'completed');
    assert.ok(['active', 'ready'].includes(h.session.status('quest-209')), `quest-209=${h.session.status('quest-209')}`);
  } finally {
    h.director.dispose();
  }
});

test('GM 完成任务交付 quest-138 时接取 quest-139', async () => {
  const h = playthrough();
  try {
    await complete(h, 'quest-138');
    assert.equal(h.session.status('quest-138'), 'completed');
    assert.ok(['active', 'ready'].includes(h.session.status('quest-139')), `quest-139=${h.session.status('quest-139')}`);
  } finally {
    h.director.dispose();
  }
});
