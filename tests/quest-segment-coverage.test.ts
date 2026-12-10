import assert from 'node:assert/strict';
import test from 'node:test';
import type { CampaignQuest } from '../src/domain/campaign.ts';
import { loadOfficialQuestContent } from './support/quest-content.ts';
import { createQuestSegment } from './support/quest-segment.ts';

const content = loadOfficialQuestContent();

const SPECIAL_STATIC_ONLY = new Map<string, string>([
  ['quest-52', '战斗/路标任务，需要完整遭遇推进，段驱动不模拟'],
  ['quest-73', '战斗目标需要事件刷怪与遭遇推进'],
  ['quest-87', '任务物品只有商店/事件来源，段驱动不模拟购买'],
  ['quest-92', '战斗目标需要完整遭遇推进'],
  ['quest-93', '战斗/对话目标需要完整遭遇推进'],
  ['quest-94', '战斗/对话目标需要完整遭遇推进'],
  ['quest-107', '交付人摆放不在声明交付地图，段驱动不合成 NPC'],
  ['quest-122', '战斗目标需要事件刷怪与遭遇推进'],
  ['quest-130', '战斗目标需要完整遭遇推进'],
  ['quest-132', '战斗目标需要事件刷怪与遭遇推进'],
  ['quest-138', '交付人摆放不在声明交付地图，段驱动不合成 NPC'],
  ['quest-181', '战斗目标需要事件刷怪与遭遇推进'],
  ['quest-187', '接取路径需要前置剧情状态，段驱动不补前置'],
  ['quest-200', '战斗/路标任务，需要完整遭遇推进'],
  ['quest-222', '战斗目标需要完整遭遇推进'],
  ['quest-226', '战斗目标需要完整遭遇推进'],
  ['quest-231', '战斗目标需要完整遭遇推进'],
  ['quest-240', '交付人摆放依赖前置剧情状态'],
  ['quest-248', '战斗目标需要完整遭遇推进'],
  ['quest-261', '战斗目标需要完整遭遇推进'],
  ['quest-282', '战斗目标需要完整遭遇推进'],
  ['quest-285', '战斗目标需要事件刷怪与遭遇推进'],
  ['quest-360', '任务物品只有剧情/商店来源，段驱动不模拟购买'],
  ['quest-389', '交付人摆放不在声明交付地图，段驱动不合成 NPC'],
  ['quest-471', '战斗目标需要事件刷怪与遭遇推进'],
  ['quest-476', '战斗目标需要完整遭遇推进'],
  ['quest-490', '战斗目标需要事件刷怪与遭遇推进'],
  ['quest-494', '战斗目标需要完整遭遇推进'],
  ['quest-496', '战斗目标需要事件刷怪与遭遇推进'],
  ['quest-498', '捕捉目标需要多阶段战斗与门控任务，段驱动不模拟完整遭遇'],
  ['quest-499', '融合/合成目标，段驱动不模拟合成界面'],
  ['quest-501', '战斗目标需要完整遭遇推进'],
  ['quest-503', '捕捉目标需要多阶段战斗与门控任务，段驱动不模拟完整遭遇'],
]);

function systemStaticOnlyReason(quest: CampaignQuest): string | undefined {
  const json = JSON.stringify(quest);
  if (json.includes('memory-pieces')
    || /灵界|黑暗降临|哥布林巢穴|被遗弃的矿山|燃烧的沙漠|寂静的高原|破旧的城堡|死亡之地|幻影之森|无际的雪原|试炼之洞|被遗忘的遗迹|最后的记忆|无限地下城/.test(quest.title)) {
    return '记忆层任务，按约定不做运行时段场景';
  }
  if (quest.journal === false
    && quest.goals.length > 0
    && quest.goals.every(goal => goal.kind === 'defeat')
    && !quest.delivery
    && !quest.completeScript
    && !quest.interactionEvent) {
    return '战斗/终态路标任务，交给战斗测试与静态契约';
  }
  if ((quest.delivery ?? '').startsWith('fusion-machine-') || quest.title.includes('融合')) {
    return '融合系统任务，段驱动不重复融合界面';
  }
  return SPECIAL_STATIC_ONLY.get(quest.id);
}

test('段场景覆盖：静态契约覆盖全部任务，运行时段测试覆盖可独立执行的其余任务', async () => {
  const dynamic: string[] = [];
  const excluded: { id: string; reason: string }[] = [];
  const failures: { id: string; title: string; message: string }[] = [];
  for (const quest of content.campaign.quests) {
    const reason = systemStaticOnlyReason(quest);
    if (reason) {
      excluded.push({ id: quest.id, reason });
      continue;
    }
    dynamic.push(quest.id);
    const segment = createQuestSegment(quest.id);
    try {
      await segment.complete();
      segment.assertCompleted();
    } catch (error) {
      failures.push({ id: quest.id, title: quest.title, message: String((error as Error)?.message ?? error) });
    } finally {
      segment.h.director.dispose();
    }
  }
  if (failures.length) {
    assert.fail(`段场景失败 ${failures.length} 条：\n${failures.map(failure => `${failure.id}「${failure.title}」${failure.message}`).join('\n')}`);
  }
  assert.equal(
    dynamic.length + excluded.length,
    content.campaign.quests.length,
    '每个任务必须要么进入运行时段场景，要么登记静态例外',
  );
  assert.ok(dynamic.length >= 300, `运行时段场景覆盖过少：${dynamic.length}`);
  assert.ok(
    excluded.every(entry => entry.reason.length > 0),
    '静态例外必须写明原因',
  );
});
