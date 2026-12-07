/**
 * GM 当前任务完成入口（由 `gm-actions.ts` 委托）。
 * 硬约束：严禁依赖 Phaser 或 UI 模块；这里只选目标任务，真正的推进由动作层交给唯一无头引擎。
 */
import type { Campaign, CampaignQuest } from '../domain/campaign.ts';
import type { Session } from '../domain/session.ts';

export interface GmCompletionResult { ok: boolean; reason?: string }

export interface GmQuestCompletionDeps {
  readonly session: Session;
  readonly campaign: Campaign;
  /** 交给与任务跳转同一条无头推进路径，把当前存档推进到该任务 completed。 */
  readonly advance: (questId: string, quest: CampaignQuest) => Promise<GmCompletionResult>;
}

/** 无参时按当前任务、再按日志内进行中的任务选择；显式 id 优先；已完成的不会被无参选择命中。 */
export function selectCompletionTarget(session: Session, questId?: string): string | undefined {
  if (questId) return questId;
  const current = session.currentQuest();
  if (current) return current.id;
  for (const [id, state] of session.quests) {
    if (state.status === 'active' && session.definition(id)?.journal !== false) return id;
  }
  for (const [id, state] of session.quests) {
    if (state.status === 'ready' && session.definition(id)?.journal !== false) return id;
  }
  return undefined;
}

export function completionRewardText(session: Session, quest: CampaignQuest): string {
  const receipt = session.rewardReceiptFor(quest.id);
  const parts: string[] = [];
  if (receipt?.experience) parts.push(`经验 +${receipt.experience}`);
  if (receipt?.money) parts.push(`金币 +${receipt.money}`);
  if (receipt?.items.length) parts.push(`物品 ${receipt.items.map(item => `${item.item}×${item.quantity}`).join('、')}`);
  return `已完成任务「${quest.title}」${parts.length ? `：${parts.join('、')}` : ''}`;
}

export async function completeCurrentQuestAction(
  deps: GmQuestCompletionDeps,
  questId?: string,
): Promise<GmCompletionResult> {
  const targetId = selectCompletionTarget(deps.session, questId);
  if (!targetId) return { ok: false, reason: '当前没有进行中的任务' };
  const quest = deps.session.definition(targetId) ?? deps.campaign.quests.find(candidate => candidate.id === targetId);
  if (!quest) return { ok: false, reason: `未找到任务定义：${targetId}` };
  if (deps.session.status(targetId) === 'completed') return { ok: false, reason: `任务「${quest.title}」已完成` };
  const result = await deps.advance(targetId, quest);
  if (!result.ok) return result;
  const reward = completionRewardText(deps.session, quest);
  // 推进器的 warnings（例如为购买任务物品补足金币）必须一起回到 GM 返回原因，不能只显示奖励。
  return { ok: true, reason: result.reason ? `${reward}；${result.reason}` : reward };
}
