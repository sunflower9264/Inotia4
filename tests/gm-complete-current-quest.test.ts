import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createGmActions,
  type GmStoryHeadlessPort,
  type GmStoryJumpPort,
} from '../src/debug/gm-actions.ts';
import type { TravelDestination } from '../src/domain/content.ts';
import { gmStoryPorts } from './helpers/story-playthrough.ts';
import { createQuestE2EHarness, loadOfficialQuestContent } from './support/quest-e2e-harness.ts';

const content = loadOfficialQuestContent();

async function prepared(questId: string) {
  const h = createQuestE2EHarness(content, {});
  await h.prepareAndAdmitQuest(questId);
  return h;
}

function spiedGm(h: ReturnType<typeof createQuestE2EHarness>, headless?: GmStoryHeadlessPort) {
  const calls: string[] = [];
  let projected: TravelDestination | undefined;
  const base = gmStoryPorts(h, content);
  const storyJump: GmStoryJumpPort = {
    ...base.storyJump,
    capture: () => { calls.push('capture'); return base.storyJump.capture(); },
    begin: () => { calls.push('begin'); base.storyJump.begin(); },
    applyState: state => { calls.push('applyState'); base.storyJump.applyState(state); },
    project: async destination => { calls.push('project'); projected = destination; await base.storyJump.project(destination); },
    restore: async before => { calls.push('restore'); await base.storyJump.restore(before); },
    finish: () => { calls.push('finish'); base.storyJump.finish(); },
    checkpoint: () => { calls.push('checkpoint'); },
    closeMenu: () => { calls.push('closeMenu'); },
  };
  const gm = createGmActions({
    session: h.session,
    campaign: content.campaign,
    director: h.director,
    status: () => ({ mode: 'game', ready: true }),
    report: async () => true,
    rescue: () => ({ ok: true, moved: true }),
    storyJump,
    storyHeadless: headless ?? { content: async () => { calls.push('content'); return content; } },
    requestAutoSave: () => calls.push('autoSave'),
  });
  return { gm, calls, projected: () => projected };
}

test('完成任务从当前存档无头推进到 completed，只安装状态并投影世界，不播放演出', async () => {
  const h = await prepared('quest-157');
  try {
    const dialoguesBefore = h.log.dialogues.length;
    const { gm, calls, projected } = spiedGm(h);
    const result = await gm.completeCurrentQuest('quest-157');
    assert.equal(result.ok, true, result.reason);
    assert.equal(h.session.status('quest-157'), 'completed');
    assert.equal(h.log.dialogues.length, dialoguesBefore, '完成任务不重播对白');
    assert.ok(h.log.popups.some(popup => popup.kind === 'complete' && popup.questId === 'quest-157'),
      '正式完成弹窗不能静默吞掉');
    assert.deepEqual(calls.slice(0, 3), ['capture', 'begin', 'content']);
    assert.ok(calls.includes('applyState'));
    assert.ok(calls.includes('project'));
    assert.equal(projected()?.map, h.session.storyWorld.currentLocation?.map, '投影到推进后的现场');
    assert.deepEqual(calls.slice(-3), ['finish', 'checkpoint', 'autoSave']);
    assert.equal(calls.includes('restore'), false);
  } finally {
    h.dispose();
  }
});

test('完成弹窗抛错按警告返回，触发器仍释放并正常收尾', async () => {
  const h = await prepared('quest-157');
  try {
    const { gm, calls } = spiedGm(h);
    const notify = h.director.questNotice.bind(h.director);
    h.director.questNotice = async () => { throw new Error('弹窗坏了'); };
    try {
      const result = await gm.completeCurrentQuest('quest-157');
      assert.equal(result.ok, true, result.reason);
      assert.match(result.reason ?? '', /完成弹窗播放失败：弹窗坏了/);
      assert.equal(h.session.status('quest-157'), 'completed', '弹窗失败不撤销已提交的任务结果');
      assert.deepEqual(calls.slice(-3), ['finish', 'checkpoint', 'autoSave'], '仍要释放触发器并补存档');
      assert.equal(h.director.canTrigger('__trigger-lock-probe__'), true, '触发器锁已经释放');
    } finally {
      h.director.questNotice = notify;
    }
  } finally {
    h.dispose();
  }
});

test('无头推进抛错时回滚到捕获的存档，不交接检查点也不自动存档', async () => {
  const h = await prepared('quest-157');
  try {
    const before = h.session.captureState();
    const { gm, calls } = spiedGm(h, { content: async () => { throw new Error('无头推进失败'); } });
    const result = await gm.completeCurrentQuest('quest-157');
    assert.equal(result.ok, false);
    assert.match(result.reason ?? '', /无头推进失败/);
    assert.equal(h.session.status('quest-157'), 'active', '回滚恢复原始任务状态');
    assert.deepEqual(
      h.session.captureState().questBook.quests.find(([id]) => id === 'quest-157'),
      before.questBook.quests.find(([id]) => id === 'quest-157'),
    );
    assert.ok(calls.includes('restore'));
    assert.ok(calls.includes('finish'));
    assert.equal(calls.includes('checkpoint'), false);
    assert.equal(calls.includes('autoSave'), false);
  } finally {
    h.dispose();
  }
});

test('无头推进期间同步动作统一被拒绝，推进结束后恢复', async () => {
  const h = await prepared('quest-157');
  try {
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    const { gm } = spiedGm(h, {
      content: async () => { await held; return content; },
    });
    const running = gm.completeCurrentQuest('quest-157');
    await new Promise<void>(resolve => setImmediate(resolve));

    const blockedItem = gm.giveItem('healing-potion-s', 1);
    assert.equal(blockedItem.ok, false);
    assert.match(blockedItem.reason ?? '', /剧情推进中/);
    assert.equal(gm.levelUp('player').ok, false);
    assert.equal(gm.gainMoney(100).ok, false);
    assert.equal(gm.setNoclip(true).ok, false);
    assert.equal(gm.rescue().ok, false, '脱困也要走同一把互斥锁');
    assert.doesNotThrow(() => gm.digest(), '状态摘要仍可读取');

    release();
    const result = await running;
    assert.equal(result.ok, true, result.reason);
    assert.equal(gm.giveItem('healing-potion-s', 1).ok, true, '推进结束后恢复写入');
    assert.equal(gm.rescue().ok, true, '推进结束后恢复脱困');
  } finally {
    h.dispose();
  }
});

test('重复完成同一任务会明确报告已完成', async () => {
  const h = await prepared('quest-157');
  try {
    const { gm } = spiedGm(h);
    assert.equal((await gm.completeCurrentQuest('quest-157')).ok, true);
    const again = await gm.completeCurrentQuest('quest-157');
    assert.equal(again.ok, false);
    assert.match(again.reason ?? '', /已完成/);
  } finally {
    h.dispose();
  }
});

test('无参时按当前任务选择目标', async () => {
  const h = await prepared('quest-157');
  try {
    const { gm } = spiedGm(h);
    assert.equal(h.session.currentQuest()?.id, 'quest-157');
    const result = await gm.completeCurrentQuest();
    assert.equal(result.ok, true, result.reason);
    assert.equal(h.session.status('quest-157'), 'completed');
  } finally {
    h.dispose();
  }
});
