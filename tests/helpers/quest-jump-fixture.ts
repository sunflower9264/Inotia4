/**
 * 测试专用旧静态跳转写入。
 *
 * 生产跳转和完成任务已经统一走 `advanceStoryHeadless`；这里只保留旧的
 * `applyQuestStartPlan`，让单测能便宜地搭出任务起点，不必每次真实跑几分钟前置。
 * 本文件只被测试和测试工具引用，`src/` 不得导入它。
 */
import type { QuestStatus } from '../../src/domain/content.ts';
import { storyEquipmentAcquisitionIds } from '../../src/domain/items.ts';
import type { QuestBookState, QuestProgress, QuestRules } from '../../src/domain/quest-book.ts';
import type { Session } from '../../src/domain/session.ts';
import type { StoryCommand } from '../../src/domain/story-graph.ts';
import { encounterSpawnId } from '../../src/domain/world-enemies.ts';
import type { QuestStartPlan } from '../../src/debug/quest-jump.ts';

function zeroGoals(quest: QuestRules): Record<string, number> {
  return Object.fromEntries(quest.goals.map(goal => [goal.id, 0]));
}

function fullGoals(quest: QuestRules): Record<string, number> {
  return Object.fromEntries(quest.goals.map(goal => [goal.id, goal.quantity]));
}

function patchedProgress(quest: QuestRules, current: QuestProgress, status: QuestStatus, delivered: boolean): QuestProgress {
  const completedCycles = delivered ? Math.max(1, current.completedCycles) : 0;
  const cycle = delivered && status !== 'completed' ? Math.max(1, current.cycle + Number(current.status === 'completed'))
    : current.cycle + (current.completedCycles > 0 && !delivered ? 1 : 0);
  return { status, cycle, completedCycles, goals: status === 'completed' || status === 'ready' ? fullGoals(quest) : zeroGoals(quest) };
}

/**
 * 把计划写进会话：任务簿、选择/标志和运行时事件。
 * 这里不切图、不开演；调用方负责先暂停触发，再传送和播放。
 */
export function applyQuestStartPlan(session: Session, plan: QuestStartPlan): void {
  const { quest, mode, conditionPatch } = plan;
  const currentWorld = session.storyWorld.captureState();
  const completedEvents = new Set(conditionPatch.completedEvents);
  for (const event of session.campaign.events) if (event.source === 'start') completedEvents.add(event.id);
  if (plan.accept?.eventId) completedEvents.delete(plan.accept.eventId);
  session.runtimeState = { ...session.runtimeState, completedEvents: [...completedEvents],
    runs: [], pendingOccurrences: [], handledOccurrences: [], occurrenceSequences: [], encounterResults: [] };
  for (const encounter of currentWorld.encounters) for (const spawn of encounter.spawns)
    session.forgetEnemyVitals(encounterSpawnId(encounter.id, spawn.id));
  for (const entity of currentWorld.entities) if (entity.removed) session.forgetEnemyVitals(entity.id);
  for (const enemy of currentWorld.enemyLocations ?? []) session.forgetEnemyVitals(enemy.id);
  session.forgetEnemyVitalsByPrefix('story-located-');
  session.storyWorld.restoreState({ location: currentWorld.location, mapVisit: currentWorld.mapVisit,
    entities: [], flags: [], choices: [], exits: [], encounters: [] });

  session.questBook.clearDebugOverrides();
  const delivered = new Set(conditionPatch.completedQuests);
  delivered.delete(quest.id);
  session.retainQuestSettlements(delivered);
  const current = session.questBook.captureState();
  const desired = new Map(conditionPatch.quests.map(entry => [entry.id, entry.status]));
  desired.set(quest.id, quest.completion === 'internal' ? 'locked' : 'available');
  const runningQuestIds: string[] = [];
  const states: QuestBookState['quests'] = current.quests.map(([id, previous]) => {
    const status = desired.get(id)!;
    if (status === 'active' || status === 'ready') runningQuestIds.push(id);
    return [id, patchedProgress(session.questBook.definition(id)!, previous, status, delivered.has(id))];
  });
  session.questBook.installTrustedState({ ...current, quests: states, runningQuestIds });
  if (quest.completion !== 'internal') session.questBook.forceAvailable(quest.id, true);

  const commands: StoryCommand[] = [...plan.worldCommands.filter(action => {
    if (action.type === 'party-join' || action.type === 'party-leave')
      return session.party && !!session.party.get('story-' + action.companion) !== (action.type === 'party-join');
    if (action.type === 'equip' || action.type === 'unequip-destroy') {
      if (!storyEquipmentAcquisitionIds(session.bag.catalog).has(action.item)) return false;
      const wearing = Object.values(session.bag.equipmentItems(session.bag.equipmentFor(action.member))).includes(action.item);
      return wearing !== (action.type === 'equip');
    }
    return true;
  }),
    ...conditionPatch.flags.map(entry => ({ type: 'flag' as const, flag: entry.flag, value: entry.value })),
    ...conditionPatch.choices.map(entry => ({ type: 'choice' as const, choice: entry.choice, value: entry.value })),
  ];
  if (commands.length) session.applyStoryCommands(commands);
  if (mode !== 'available') {
    session.applyStoryCommands([{ type: 'quest', command: { type: 'accept', quest: quest.id,
      ...(quest.completion === 'internal' ? { source: 'script' as const } : {}) } }]);
  }
  for (const { item, quantity } of plan.storyItems) {
    const delta = quantity - session.bag.count(item);
    if (delta > 0) session.bag.add(item, delta);
    if (delta < 0) session.bag.remove(item, -delta);
  }
  const ready = conditionPatch.quests.filter(entry => entry.status === 'ready' && entry.id !== quest.id).map(entry => entry.id);
  if (mode === 'ready') ready.push(quest.id);
  for (const id of ready) {
    const definition = session.questBook.definition(id)!;
    const required = [...definition.handoverItems ?? [],
      ...definition.goals.filter(goal => goal.kind === 'item').map(goal => ({ item: goal.target, quantity: goal.quantity }))];
    for (const entry of required) {
      const missing = entry.quantity - session.bag.count(entry.item);
      if (missing > 0) session.bag.add(entry.item, missing);
    }
  }
  if (mode === 'ready' && session.status(quest.id) !== 'ready') {
    if (quest.completion === 'all') {
      const snapshot = session.questBook.captureState();
      const entry = snapshot.quests.find(([id]) => id === quest.id)!;
      entry[1] = patchedProgress(quest, entry[1], 'ready', false);
      session.questBook.installTrustedState(snapshot);
    } else session.applyStoryCommands([{ type: 'quest', command: { type: 'script-ready', quest: quest.id } }]);
  }
  for (const entry of conditionPatch.quests) {
    if (entry.id === quest.id || (entry.status !== 'active' && entry.status !== 'ready')) continue;
    const state = states.find(([id]) => id === entry.id)![1];
    session.questBook.forceProgress(entry.id, state);
  }
  session.questBook.commit(session.questBook.plan({ type: 'refresh' }));
  session.emit();
}
