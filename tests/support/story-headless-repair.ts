import type { Campaign, CampaignQuest } from '../../src/domain/campaign.ts';
import type { Session } from '../../src/domain/session.ts';

/**
 * `prepareAndAdmitQuest` 用静态推导补出来的现场，可能把之后才发生的永久移除提前写成事实。
 * 这里只修复目标任务需要的发布人、交付人和目标角色；正常游玩不会走这条路径。
 */
export function repairSyntheticPlacements(campaign: Campaign, session: Session, quest: CampaignQuest): void {
  const characterIds = new Set<string>();
  for (const value of [quest.giverCharacterId, quest.deliveryCharacterId]) if (value) characterIds.add(value);
  for (const goal of quest.goals) if (goal.characterId) characterIds.add(goal.characterId);
  for (const placement of [...campaign.placements, ...(campaign.mapEntryPlacements ?? [])]) {
    if (!placement.characterId || !characterIds.has(placement.characterId)) continue;
    if (!session.evaluateCondition(placement.condition)) continue;
    if (!session.storyWorld.entity(placement.id)?.removed) continue;
    session.storyWorld.clearRemovedPlacement(placement);
    session.applyStoryCommands([{ type: 'world', command: { kind: 'place', entity: { ...placement, visible: true } } }]);
  }
  session.refresh();
}
