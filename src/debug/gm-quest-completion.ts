/**
 * GM 当前任务正式完成逻辑（由 `gm-actions.ts` 委托）。
 * 硬约束：严禁依赖 Phaser 或 UI 模块；除编程错误外统一返回 `{ ok, reason }`。
 */
import type { Campaign, CampaignQuest } from '../domain/campaign.ts';
import type { QuestStatus } from '../domain/content.ts';
import type { Session } from '../domain/session.ts';
import { evaluateStoryCondition } from '../domain/story-condition.ts';
import type { StoryDirector } from '../domain/story-director.ts';
import type { StoryCommand, StoryEvent } from '../domain/story-graph.ts';
import { encounterSpawnId } from '../domain/world-enemies.ts';
import { indexFor, positiveQuestRefs, questHasDelivery } from './quest-jump-index.ts';

export interface GmCompletionResult { ok: boolean; reason?: string }

export interface GmQuestCompletionDeps {
  readonly session: Session;
  readonly campaign: Campaign;
  readonly director?: StoryDirector;
}

/**
 * 正式完成通道，按可达性优先序解析：
 * 先走 NPC 交互事件；有交付/发布 NPC 时再走完成脚本；否则优先走脚本里直接结算该任务的事件，
 * 跳过会因前置任务未完成而导致后续 accept 报错的候选，最后才回退到完成脚本或会话直接结算。
 * `indexFor(campaign).completers` 已排除「任务完成之后才触发」的后续事件，
 * 不会再把布景事件或接取下一任务的事件误当成完成事件。
 */
type CompletionChannel =
  | { kind: 'event'; event: StoryEvent }
  | { kind: 'script'; script: string }
  | { kind: 'session' }
  | { kind: 'internal' };

type ResolvedCompletionChannel = CompletionChannel | { kind: 'blocked'; reason: string };

interface QuestSupplement { item: string; quantity: number }

function unmetAcceptPrerequisites(
  campaign: Campaign,
  session: Session,
  channel: Extract<CompletionChannel, { kind: 'event' | 'script' }>,
  targetId: string,
): { accepted: CampaignQuest; missing: string[] } | undefined {
  const index = indexFor(campaign);
  const commands = channel.kind === 'event'
    ? index.events.get(channel.event.id)?.commands ?? []
    : index.commandsByScript.get(channel.script) ?? [];
  const completedByChannel = new Set(channelCompletedQuests(campaign, channel));
  completedByChannel.add(targetId);
  const baseContext = session.conditionContext();
  const projectedContext = {
    ...baseContext,
    questStatus: (id: string) => completedByChannel.has(id) ? 'completed' as const : baseContext.questStatus(id),
    questCompletedCycles: (id: string) => completedByChannel.has(id)
      ? Math.max(1, baseContext.questCompletedCycles?.(id) ?? 0)
      : baseContext.questCompletedCycles?.(id) ?? 0,
  };
  for (const command of commands) {
    if (command.type !== 'quest' || command.command.type !== 'accept') continue;
    const acceptedId = command.command.quest;
    if (acceptedId === targetId || completedByChannel.has(acceptedId)) continue;
    const accepted = index.quests.get(acceptedId);
    if (!accepted || accepted.completion === 'internal') continue;
    const currentStatus = session.status(acceptedId);
    if (currentStatus === 'active' || currentStatus === 'ready' || currentStatus === 'completed') continue;
    if (evaluateStoryCondition(accepted.availableWhen, projectedContext)) continue;
    const missing = positiveQuestRefs(accepted.availableWhen)
      .filter(ref => !evaluateStoryCondition({ type: 'quest', quest: ref.quest, status: ref.status as QuestStatus }, projectedContext))
      .map(ref => {
        const prereq = index.quests.get(ref.quest);
        return prereq ? `「${prereq.title}」(${ref.quest})` : ref.quest;
      });
    return { accepted, missing };
  }
  return undefined;
}

function completionChannel(campaign: Campaign, session: Session, quest: CampaignQuest): ResolvedCompletionChannel | undefined {
  const index = indexFor(campaign);
  let blockedReason: string | undefined;
  const acceptCandidate = (candidate: Extract<CompletionChannel, { kind: 'event' | 'script' }>): CompletionChannel | undefined => {
    const gap = unmetAcceptPrerequisites(campaign, session, candidate, quest.id);
    if (!gap) return candidate;
    blockedReason ??= gap.missing.length
      ? `完成剧情将接取「${gap.accepted.title}」，请先完成前置任务 ${gap.missing.join('、')}`
      : `完成剧情将接取「${gap.accepted.title}」，但其前置条件尚未满足`;
    return undefined;
  };
  if (quest.interactionEvent) {
    const event = index.events.get(quest.interactionEvent)?.event;
    if (event) {
      const usable = acceptCandidate({ kind: 'event', event });
      if (usable) return usable;
    }
  }
  if (questHasDelivery(quest) && quest.completeScript) {
    const usable = acceptCandidate({ kind: 'script', script: quest.completeScript });
    if (usable) return usable;
  }
  for (const producer of index.completers.get(quest.id) ?? []) {
    if (producer.kind === 'event' && producer.event) {
      const usable = acceptCandidate({ kind: 'event', event: producer.event });
      if (usable) return usable;
    }
    if (producer.kind === 'script' && producer.script) {
      const usable = acceptCandidate({ kind: 'script', script: producer.script });
      if (usable) return usable;
    }
  }
  if (quest.completeScript) {
    const usable = acceptCandidate({ kind: 'script', script: quest.completeScript });
    if (usable) return usable;
  }
  if (blockedReason) return { kind: 'blocked', reason: blockedReason };
  if (quest.completion === 'talk' || quest.completion === 'all') return { kind: 'session' };
  if (quest.completion === 'internal') return { kind: 'internal' };
  return undefined;
}

/** 完成事件/脚本会同时结算哪些任务；它们的交付物也要在触发前补齐。 */
function channelCompletedQuests(campaign: Campaign, channel: CompletionChannel): string[] {
  if (channel.kind !== 'event' && channel.kind !== 'script') return [];
  const commands: readonly StoryCommand[] = channel.kind === 'event'
    ? indexFor(campaign).events.get(channel.event.id)?.commands ?? []
    : indexFor(campaign).commandsByScript.get(channel.script) ?? [];
  const quests = new Set<string>();
  for (const command of commands) {
    if (command.type !== 'quest' || !('quest' in command.command)) continue;
    if (command.command.type === 'complete' || command.command.type === 'script-complete')
      quests.add(command.command.quest);
  }
  return [...quests];
}

/** 只补条件：接取、物品和目标进度都走正式命令，不再直接改任务快照。 */
function supplementQuest(
  session: Session, quest: CampaignQuest, siblings: readonly CampaignQuest[] = [],
): { ok: true; items: QuestSupplement[]; forcedProgress: boolean }
  | { ok: false; reason: string; items: QuestSupplement[]; forcedProgress: boolean } {
  const items: QuestSupplement[] = [];
  let forcedProgress = false;
  let status = session.status(quest.id);
  if (status === 'locked') {
    session.questBook.forceAvailable(quest.id, true);
    status = session.status(quest.id);
  }
  try {
    if (status === 'available' && quest.completion !== 'internal') {
      if (!session.accept(quest.id)) return { ok: false, reason: `任务「${quest.title}」尚不可接取`, items, forcedProgress };
    }
    // 同一个完成事件会按顺序结算多条任务，交付物要按全部待结算任务的总量补，
    // 否则先结算的任务会把后结算兄弟任务的份额扣走。
    const pendingSiblings = siblings.filter(other => other.id !== quest.id && session.status(other.id) !== 'completed');
    const required = new Map<string, number>();
    for (const handover of [...quest.handoverItems ?? [], ...pendingSiblings.flatMap(other => other.handoverItems ?? [])])
      required.set(handover.item, (required.get(handover.item) ?? 0) + handover.quantity);
    for (const [item, quantity] of required) {
      const missing = quantity - session.bag.count(item);
      if (missing <= 0) continue;
      session.applyStoryCommands([{ type: 'item-give', item, quantity: missing }]);
      items.push({ item, quantity: missing });
    }
    // 目标进度是调试补的条件，只钉住当前任务。用全局 fact 补进度会同时推进
    // 所有同类目标的任务（四间封印室共享同一个石魔目标），所以这里走强制进度。
    if (quest.completion === 'all') {
      const state = session.questBook.state(quest.id);
      if (!state) return { ok: false, reason: `任务「${quest.title}」没有进度快照`, items, forcedProgress };
      session.questBook.forceProgress(quest.id, {
        ...state,
        status: 'ready',
        goals: Object.fromEntries(quest.goals.map(goal => [goal.id, goal.quantity])),
      });
      forcedProgress = true;
      // forceProgress 只提交任务簿快照；待交付人投影要收到一次会话通知才会刷新。
      session.emit();
    } else {
      session.applyStoryCommands([{
        type: 'quest',
        command: { type: 'script-ready', quest: quest.id, cycle: session.questBook.state(quest.id)?.cycle },
      }]);
    }
    session.refresh();
    status = session.status(quest.id);
    if (status !== 'ready' && status !== 'completed')
      return { ok: false, reason: `任务「${quest.title}」未进入待交付状态`, items, forcedProgress };
    return { ok: true, items, forcedProgress };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error), items, forcedProgress };
  } finally {
    session.questBook.forceAvailable(quest.id, false);
  }
}

/** 完成剧情没能启动时，撤回本次为补条件临时发出的物品，并在需要时解除强制就绪覆写。 */
function restoreSupplement(
  session: Session,
  items: readonly QuestSupplement[],
  clearForcedQuestId?: string,
): void {
  for (const entry of items) {
    const held = session.bag.count(entry.item);
    if (held > 0) session.bag.remove(entry.item, Math.min(held, entry.quantity));
  }
  if (clearForcedQuestId) {
    session.questBook.clearForcedProgress(clearForcedQuestId);
    session.refresh();
  }
}

/** 已经同步结算的任务，直接说清实际发了什么。 */
function completionRewardText(session: Session, quest: CampaignQuest): string {
  const receipt = session.rewardReceiptFor(quest.id);
  const parts: string[] = [];
  if (receipt?.experience) parts.push(`经验 +${receipt.experience}`);
  if (receipt?.money) parts.push(`金币 +${receipt.money}`);
  if (receipt?.items.length) parts.push(`物品 ${receipt.items.map(item => `${item.item}×${item.quantity}`).join('、')}`);
  return `已完成任务「${quest.title}」${parts.length ? `：${parts.join('、')}` : ''}`;
}

/** 当前被剧情等待的遭遇；事件级遭遇没有任务 defeat 目标时也要能结算。 */
function waitingStoryCombatState(session: Session) {
  const waiting = new Set(
    session.runtimeState.runs
      .filter(run => run.status === 'waiting' && run.waiting?.encounter)
      .map(run => run.waiting!.encounter),
  );
  const encounters = session.storyWorld.activeEncounters.filter(encounter => waiting.has(encounter.id));
  const enemyIds = new Set(encounters.flatMap(encounter => encounter.spawns.map(spawn => spawn.enemyId)));
  const driven = new Set<string>();
  for (const [id, state] of session.quests) {
    if (state.status !== 'active' && state.status !== 'ready') continue;
    if ((session.definition(id)?.goals ?? []).some(goal => goal.kind === 'defeat' && enemyIds.has(goal.target))) driven.add(id);
  }
  return { encounters, driven };
}

function selectCompletionTarget(
  session: Session,
  waitingCombats: ReturnType<typeof waitingStoryCombatState>,
  questId?: string,
): string | undefined {
  if (questId) return questId;
  let firstActiveId: string | undefined;
  for (const [id, state] of session.quests) {
    if (state.status !== 'active' || session.definition(id)?.journal === false) continue;
    firstActiveId = id;
    break;
  }
  const drivenJournalId = [...waitingCombats.driven].find(id => session.definition(id)?.journal !== false);
  const drivenAnyId = waitingCombats.driven.values().next().value;
  let targetId = session.currentQuest()?.id ?? drivenJournalId ?? drivenAnyId ?? firstActiveId;
  // 无参调用是控制台兜底；面板始终传显式 id。兜底不碰日志外任务，除非它正驱动等待中的剧情战斗。
  if (targetId && session.definition(targetId)?.journal === false && !waitingCombats.driven.has(targetId))
    targetId = drivenJournalId ?? firstActiveId ?? drivenAnyId;
  if (targetId && waitingCombats.encounters.length) {
    const current = session.definition(targetId);
    const wrapper = !!current && (current.completion === 'story' || current.goals.length === 0);
    if (!wrapper && !waitingCombats.driven.has(targetId)) targetId = drivenJournalId ?? drivenAnyId ?? targetId;
  }
  return targetId;
}

function channelBlockedReason(
  director: StoryDirector | undefined,
  channel: CompletionChannel,
  quest: CampaignQuest,
): string | undefined {
  if (!director) return undefined;
  if (channel.kind === 'event' && !director.canTrigger(channel.event.id))
    return `任务「${quest.title}」的完成剧情暂不可触发（剧情播放中或触发器挂起），请稍后再点一次完成任务`;
  if (channel.kind === 'script' && director.busy)
    return `任务「${quest.title}」的完成剧情暂不可触发（剧情播放中），请稍后再点一次完成任务`;
  if (channel.kind === 'session' && director.busy)
    return `任务「${quest.title}」暂不可结算（剧情播放中），请稍后再点一次完成任务`;
  return undefined;
}

function executeQuestCompletion(
  deps: GmQuestCompletionDeps,
  quest: CampaignQuest,
  channel: CompletionChannel,
  prepared: { readonly items: readonly QuestSupplement[]; readonly forcedProgress: boolean },
  settledCount: number,
): GmCompletionResult {
  const { session, director } = deps;
  const clearId = prepared.forcedProgress ? quest.id : undefined;
  try {
    if (channel.kind === 'event' || channel.kind === 'script') {
      if (!director) {
        restoreSupplement(session, prepared.items, clearId);
        return { ok: false, reason: '当前环境没有剧情导演，无法播放完成剧情' };
      }
      const started = channel.kind === 'event'
        ? director.trigger({ id: channel.event.id, script: channel.event.script })
        : director.script(channel.script);
      void started.then(played => {
        if (!played) restoreSupplement(session, prepared.items, clearId);
      }).catch(error => {
        restoreSupplement(session, prepared.items, clearId);
        console.error('GM 完成任务剧情触发失败', error);
      });
      return {
        ok: true,
        reason: `任务「${quest.title}」的正式完成剧情已开始播放${settledCount ? `；已结算 ${settledCount} 场剧情战斗` : ''}`,
      };
    }
    if (channel.kind === 'session') {
      const settlement = director?.runSessionQuestCompletion(quest, () => session.complete(quest.id));
      void settlement?.done.catch(error => console.error('GM 完成提示失败', error));
      if (!(settlement ? settlement.ok : session.complete(quest.id))) {
        restoreSupplement(session, prepared.items, clearId);
        return { ok: false, reason: `任务「${quest.title}」未进入可结算状态` };
      }
      return { ok: true, reason: completionRewardText(session, quest) };
    }
    session.applyStoryCommands([{
      type: 'quest',
      command: { type: 'script-complete', quest: quest.id, cycle: session.questBook.state(quest.id)?.cycle },
    }]);
    return { ok: true, reason: completionRewardText(session, quest) };
  } catch (error) {
    restoreSupplement(session, prepared.items, clearId);
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
}

export function completeCurrentQuestAction(deps: GmQuestCompletionDeps, questId?: string): GmCompletionResult {
  const { session, campaign, director } = deps;
  const waitingCombats = waitingStoryCombatState(session);
  const targetId = selectCompletionTarget(session, waitingCombats, questId);
  if (!targetId) return { ok: false, reason: '当前没有进行中的任务' };
  const quest = session.definition(targetId);
  if (!quest) return { ok: false, reason: `未找到任务定义：${targetId}` };
  if (session.status(targetId) === 'completed') return { ok: false, reason: `任务「${quest.title}」已完成` };

  const resolvedChannel = completionChannel(campaign, session, quest);
  if (resolvedChannel?.kind === 'blocked') return { ok: false, reason: resolvedChannel.reason };
  const channel = resolvedChannel;
  const siblings = (channel ? channelCompletedQuests(campaign, channel) : []).flatMap(id => {
    const other = id === targetId ? undefined : session.definition(id);
    return other ? [other] : [];
  });
  const wrapper = quest.completion === 'story' || quest.goals.length === 0;
  const storyCombats = waitingCombats.encounters.length && (wrapper || waitingCombats.driven.has(targetId))
    ? waitingCombats.encounters
    : [];
  if (storyCombats.length && !director) return { ok: false, reason: '当前环境没有剧情导演，无法结算剧情战斗' };
  if (storyCombats.length && director?.busy) return { ok: false, reason: '剧情正在播放，请稍后再点一次完成任务' };
  if (!storyCombats.length) {
    if (!channel) return { ok: false, reason: `任务「${quest.title}」在剧情和任务数据里都没有找到正式完成入口` };
    if ((channel.kind === 'event' || channel.kind === 'script') && !director)
      return { ok: false, reason: '当前环境没有剧情导演，无法播放完成剧情' };
    if (channel.kind === 'session' && director?.busy)
      return { ok: false, reason: `任务「${quest.title}」暂不可结算（剧情播放中），请稍后再点一次完成任务` };
  }
  let settledCount = 0;
  if (storyCombats.length && director) {
    for (const encounter of storyCombats) {
      for (const spawn of encounter.spawns) {
        session.enemyDefeated({ ...spawn, id: encounterSpawnId(encounter.id, spawn.id), respawn: false });
      }
      void director.encounterResult(encounter.id, 'won', `result:${encounter.id}:won`)
        .catch(error => console.error('GM 剧情战斗结算失败', error));
    }
    settledCount = storyCombats.length;
  }

  const prepared = supplementQuest(session, quest, siblings);
  const clearId = prepared.forcedProgress ? quest.id : undefined;
  if (!prepared.ok) {
    restoreSupplement(session, prepared.items, clearId);
    return { ok: false, reason: prepared.reason };
  }
  if (settledCount > 0 && (waitingCombats.driven.has(targetId) || director?.busy))
    return { ok: true, reason: `已结算 ${settledCount} 场剧情战斗，任务「${quest.title}」等待剧情完成` };
  if (!channel) {
    restoreSupplement(session, prepared.items, clearId);
    return { ok: false, reason: `任务「${quest.title}」在剧情和任务数据里都没有找到正式完成入口` };
  }
  const blocked = channelBlockedReason(director, channel, quest);
  if (blocked) {
    // 没补发交付物时保留待交付状态以便触发解除后重试；撤回了临时交付物时同步解除 forcedProgress，避免背包缺货却显示待交付。
    restoreSupplement(session, prepared.items, prepared.items.length ? clearId : undefined);
    return { ok: false, reason: blocked };
  }
  return executeQuestCompletion(deps, quest, channel, prepared, settledCount);
}
