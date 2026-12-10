import assert from 'node:assert/strict';
import test from 'node:test';
import { QUEST_REDESIGN_V3 } from '../src/domain/quest-redesign-v3.ts';
import type { CampaignQuest } from '../src/domain/campaign.ts';
import type { QuestGoal } from '../src/domain/quest-book.ts';
import type { StoryNode } from '../src/domain/story-graph.ts';
import { loadOfficialQuestContent, placesToMaps, type OfficialQuestContent } from './support/quest-content.ts';
import {
  buildQuestDefinitionIndex,
  mapsForQuest,
  type EntitySource,
  type FactProducer,
  type QuestDefinitionIndex,
  type SpeakerSource,
} from './support/quest-definition-index.ts';

const TERMINAL_LANDMARKS = new Set(['quest-178', 'quest-296', 'quest-297', 'quest-459', 'quest-472']);
const DIALOGUE_ONLY = new Set(QUEST_REDESIGN_V3.filter(entry => entry.dialogueOnly).map(entry => entry.quest));

interface CheckContext {
  content: OfficialQuestContent;
  index: QuestDefinitionIndex;
  failures: string[];
  warnings: string[];
}

function fail(ctx: CheckContext, quest: CampaignQuest, message: string): void {
  ctx.failures.push(`${quest.id}「${quest.title}」${message}`);
}

function warn(ctx: CheckContext, quest: CampaignQuest, message: string): void {
  ctx.warnings.push(`${quest.id}「${quest.title}」${message}`);
}

function speakerMatches(source: SpeakerSource, actor: string | undefined, characterId: string | undefined): boolean {
  if (characterId) return source.characterId === characterId;
  if (!actor) return false;
  return source.actor === actor || source.characterId === actor;
}

function entityMatchesGoal(source: EntitySource, goal: QuestGoal): boolean {
  if (goal.characterId) return source.characterId === goal.characterId;
  return source.objective === goal.target
    || source.actor === goal.target
    || source.id === goal.target
    || source.characterId === goal.target;
}

function factMatchesGoal(producer: FactProducer, goal: QuestGoal): boolean {
  if (producer.kind !== goal.kind || producer.target !== goal.target) return false;
  return !goal.characterId || !producer.characterId || producer.characterId === goal.characterId;
}

function scriptExists(ctx: CheckContext, script: string | undefined): script is string {
  return !!script && !!ctx.content.campaign.scripts[script];
}

function commandsForScript(ctx: CheckContext, script: string | undefined, questId: string) {
  if (!script) return [];
  return (ctx.index.questCommands.get(questId) ?? []).filter(source => source.script === script);
}

function presentationStats(ctx: CheckContext, script: string): { lines: number; choices: number } {
  let lines = 0;
  let choices = 0;
  const walk = (actions: readonly StoryNode['presentation'][number][]): void => {
    for (const action of actions) {
      if (action.type === 'dialogue') lines++;
      else if (action.type === 'choice') choices++;
      else if (action.type === 'parallel') walk(action.actions);
    }
  };
  for (const node of ctx.content.campaign.scripts[script]?.nodes ?? []) walk(node.presentation);
  return { lines, choices };
}

function checkEntityOnQuestMaps(ctx: CheckContext, goal: QuestGoal, questMaps: ReadonlySet<string>): boolean {
  return ctx.index.entities.some(source =>
    entityMatchesGoal(source, goal) && (source.source === 'event-place' || questMaps.has(source.map)),
  );
}

function checkSpeaker(
  ctx: CheckContext,
  quest: CampaignQuest,
  actor: string | undefined,
  characterId: string | undefined,
  maps: readonly string[],
  label: string,
): void {
  if (!actor && !characterId) return;
  const matches = ctx.index.speakers.filter(source => speakerMatches(source, actor, characterId));
  if (!matches.length) {
    fail(ctx, quest, `缺少${label} ${characterId ?? actor} 的任何摆放`);
    return;
  }
  const onDeclaredMap = matches.find(source => source.source === 'event-place' || maps.includes(source.map ?? ''));
  if (!onDeclaredMap) {
    warn(
      ctx,
      quest,
      `${label} ${characterId ?? actor} 只出现在 [${[...new Set(matches.map(source => source.map ?? '未知'))].join(', ')}]，`
      + `不在声明地图 [${maps.join(', ') || '无'}]`,
    );
  }
}

function checkGoal(ctx: CheckContext, quest: CampaignQuest, goal: QuestGoal, questMaps: ReadonlySet<string>): void {
  if (goal.kind === 'interact') {
    const change = quest.targetChanges?.find(entry => entry.goal === goal.id);
    if (change) {
      if (!ctx.index.enemySources.some(source => source.enemyId === change.enemyId)) {
        fail(ctx, quest, `目标 ${goal.id} 的捕捉敌人 ${change.enemyId} 没有任何刷点或刷怪事件`);
      }
      return;
    }
    if (!checkEntityOnQuestMaps(ctx, goal, questMaps)) {
      fail(ctx, quest, `交互目标 ${goal.id} ${goal.target} 在声明地图上找不到实体摆放`);
    }
    return;
  }
  if (goal.kind === 'talk') {
    const fact = ctx.index.factProducers.some(producer => factMatchesGoal(producer, goal));
    if (!fact && !checkEntityOnQuestMaps(ctx, goal, questMaps)) {
      fail(ctx, quest, `对话目标 ${goal.id} ${goal.target} 找不到 talk 命令或实体摆放`);
    }
    return;
  }
  if (goal.kind === 'defeat') {
    if (!ctx.index.enemySources.some(source => source.enemyId === goal.target)) {
      fail(ctx, quest, `击杀目标 ${goal.id} ${goal.target} 没有任何刷点或刷怪事件`);
    }
    return;
  }
  if (goal.kind === 'item') {
    if (!ctx.index.itemSources.some(source => source.item === goal.target)) {
      fail(ctx, quest, `物品目标 ${goal.id} ${goal.target} 找不到合法来源`);
    }
  }
}

function checkQuest(ctx: CheckContext, quest: CampaignQuest): void {
  const questMaps = mapsForQuest(quest);
  for (const map of questMaps) {
    if (!ctx.content.maps.has(map)) fail(ctx, quest, `声明地图 ${map} 不存在`);
  }

  if (quest.completion === 'all' && !quest.goals.length) {
    fail(ctx, quest, 'completion=all 但没有目标');
  }
  if (quest.completion === 'talk' && quest.goals.length) {
    fail(ctx, quest, 'completion=talk 但仍有操作目标');
  }

  for (const goal of quest.goals) checkGoal(ctx, quest, goal, questMaps);
  for (const item of quest.handoverItems ?? []) {
    if (!ctx.index.itemSources.some(source => source.item === item.item)) {
      fail(ctx, quest, `交付物 ${item.item} 找不到合法来源`);
    }
  }

  const completionEvents = ctx.index.eventsCompletingQuest.get(quest.id) ?? [];
  const hasCompletionPath = !!quest.delivery || !!quest.completeScript || !!quest.interactionEvent || completionEvents.length > 0;
  if (!hasCompletionPath && !TERMINAL_LANDMARKS.has(quest.id)) {
    fail(ctx, quest, '没有交付、完成脚本、完成事件或 interactionEvent');
  }
  if (TERMINAL_LANDMARKS.has(quest.id)) {
    if (quest.delivery || quest.completeScript || quest.interactionEvent || completionEvents.length) {
      fail(ctx, quest, '已登记的终态路标出现了新的完成出口');
    }
  }

  const availableMaps = placesToMaps(quest.places?.available);
  const readyMaps = placesToMaps(quest.places?.ready);
  checkSpeaker(ctx, quest, quest.giver, quest.giverCharacterId, availableMaps, '发布人');
  checkSpeaker(ctx, quest, quest.delivery ?? quest.giver, quest.deliveryCharacterId ?? quest.giverCharacterId, readyMaps, '交付人');

  if (quest.interactionEvent) {
    const event = ctx.content.campaign.events.find(entry => entry.id === quest.interactionEvent);
    if (!event) {
      fail(ctx, quest, `interactionEvent ${quest.interactionEvent} 不存在`);
    } else {
      const eventMaps = [event.map, ...placesToMaps(event.place)].filter((map): map is string => !!map);
      if (eventMaps.length && readyMaps.length && !eventMaps.some(map => readyMaps.includes(map))) {
        warn(ctx, quest, `interactionEvent 地图 [${eventMaps.join(', ')}] 不在交付地图 [${readyMaps.join(', ')}]`);
      }
      const settles = commandsForScript(ctx, event.script, quest.id).some(source =>
        source.command.type === 'complete' || source.command.type === 'script-complete' || source.command.type === 'script-ready',
      );
      if (!settles) warn(ctx, quest, `interactionEvent 脚本 ${event.script} 找不到完成或就绪命令`);
    }
  }

  if (quest.offerScript) {
    if (!scriptExists(ctx, quest.offerScript)) {
      fail(ctx, quest, `offerScript ${quest.offerScript} 不存在`);
    } else if (!commandsForScript(ctx, quest.offerScript, quest.id).some(source => source.command.type === 'accept')) {
      fail(ctx, quest, `offerScript ${quest.offerScript} 里没有接取命令`);
    }
  }

  if (quest.completeScript) {
    if (!scriptExists(ctx, quest.completeScript)) {
      fail(ctx, quest, `completeScript ${quest.completeScript} 不存在`);
    } else if (!commandsForScript(ctx, quest.completeScript, quest.id).some(source =>
      source.command.type === 'complete' || source.command.type === 'script-complete' || source.command.type === 'script-ready',
    )) {
      fail(ctx, quest, `completeScript ${quest.completeScript} 里没有完成或就绪命令`);
    }
  }

  if (quest.completion === 'story' && !TERMINAL_LANDMARKS.has(quest.id)) {
    const produced = (ctx.index.eventsReadyingQuest.get(quest.id)?.length ?? 0) > 0
      || (ctx.index.eventsCompletingQuest.get(quest.id)?.length ?? 0) > 0
      || (ctx.index.questCommands.get(quest.id) ?? []).some(source =>
        source.command.type === 'script-ready' || source.command.type === 'script-complete',
      )
      || !!quest.completeScript
      || !!quest.interactionEvent;
    if (!produced) fail(ctx, quest, 'completion=story 但没有就绪或完成生产者');
  }
  if (quest.completion === 'internal') {
    const accept = (ctx.index.questCommands.get(quest.id) ?? []).some(source =>
      source.command.type === 'accept' && source.command.source === 'script',
    );
    const settle = (ctx.index.questCommands.get(quest.id) ?? []).some(source => source.command.type === 'script-complete');
    if (!accept) fail(ctx, quest, 'completion=internal 但没有脚本接取命令');
    if (!settle) fail(ctx, quest, 'completion=internal 但没有 script-complete 命令');
  }

  if (quest.repeat) {
    const accepts = (ctx.index.eventsAcceptingQuest.get(quest.id)?.length ?? 0) > 0
      || !!quest.giver
      || (ctx.index.questCommands.get(quest.id) ?? []).some(source => source.command.type === 'accept');
    if (!accepts) fail(ctx, quest, '可重复任务没有再次接取入口');
    const skipHandover = (ctx.index.questCommands.get(quest.id) ?? []).some(source =>
      source.command.type === 'script-complete' && source.command.skipHandover === true,
    );
    if (skipHandover) fail(ctx, quest, '可重复任务不得跳过交付物');
  }

  const dialogueScript = quest.completeScript ?? (quest.interactionEvent
    ? ctx.content.campaign.events.find(event => event.id === quest.interactionEvent)?.script
    : undefined);
  if (quest.journal === false) {
    for (const [scriptName, script] of Object.entries(ctx.content.campaign.scripts)) {
      for (const node of script.nodes) {
        for (const action of node.presentation) {
          if (action.type === 'quest-popup' && action.quest === quest.id) {
            fail(ctx, quest, `日志外任务在脚本 ${scriptName}/${node.id} 弹了任务面板`);
          }
        }
      }
    }
  }

  if (DIALOGUE_ONLY.has(quest.id)) {
    if (!scriptExists(ctx, dialogueScript)) {
      fail(ctx, quest, '纯对话任务缺少完成脚本');
    } else {
      const stats = presentationStats(ctx, dialogueScript);
      if (stats.lines < 5) fail(ctx, quest, `纯对话任务只有 ${stats.lines} 句对白，至少需要 5 句`);
      if (stats.choices < 1) fail(ctx, quest, `纯对话任务 ${dialogueScript} 没有选择`);
    }
  }
}

function collectIssues(
  content: OfficialQuestContent,
  quests: readonly CampaignQuest[],
): { failures: string[]; warnings: string[] } {
  const ctx: CheckContext = {
    content,
    index: buildQuestDefinitionIndex(content),
    failures: [],
    warnings: [],
  };
  for (const quest of quests) checkQuest(ctx, quest);
  return { failures: ctx.failures, warnings: ctx.warnings };
}

const content = loadOfficialQuestContent();
const selectedQuests = process.env.QUEST_ID
  ? content.campaign.quests.filter(quest => quest.id === process.env.QUEST_ID)
  : content.campaign.quests;

/**
 * 已知的静态缺口。它们不阻止契约通过，但必须显式登记：
 * 新增警告会失败，修掉一条也要同步删掉这里，避免警告清单悄悄腐化。
 */
const KNOWN_WARNINGS = new Set([
  'quest-56:speaker',
  'quest-107:speaker',
  'quest-138:speaker',
  'quest-232:speaker',
  'quest-242:speaker',
  'quest-262:speaker',
  'quest-336:speaker',
  'quest-389:speaker',
  'quest-164:interaction-settle',
  'quest-165:interaction-settle',
  'quest-166:interaction-settle',
  'quest-220:interaction-settle',
  'quest-283:interaction-settle',
  'quest-371:interaction-settle',
  'quest-415:interaction-settle',
]);

function warningKey(warning: string): string {
  const quest = warning.slice(0, warning.indexOf('「'));
  if (warning.includes('只出现在')) return `${quest}:speaker`;
  if (warning.includes('interactionEvent 脚本')) return `${quest}:interaction-settle`;
  if (warning.includes('interactionEvent 地图')) return `${quest}:interaction-map`;
  return `${quest}:other`;
}

test('任务定义静态契约：每个任务的这一段自己都有完整的目标来源、交付现场和完成出口', () => {
  const { failures, warnings } = collectIssues(content, selectedQuests);
  if (failures.length) {
    assert.fail(`发现 ${failures.length} 条任务定义问题：\n${failures.join('\n')}`);
  }
  if (warnings.length && process.env.VERBOSE_CONTRACT) {
    console.warn(`任务定义警告 ${warnings.length} 条：\n${warnings.join('\n')}`);
  }
});

test('任务定义静态契约的已知警告清单稳定', () => {
  const { warnings } = collectIssues(content, content.campaign.quests);
  assert.deepEqual(
    warnings.map(warningKey).sort(),
    [...KNOWN_WARNINGS].sort(),
    `已知警告清单变化：\n${warnings.join('\n')}`,
  );
});

test('任务定义静态契约反作弊：删掉发布人、击杀来源或物品来源时必须报错', () => {
  const base = loadOfficialQuestContent();

  const giverCampaign = structuredClone(base.campaign);
  const giverQuest = giverCampaign.quests.find(quest => quest.id === 'quest-102');
  assert.ok(giverQuest, '反作弊种子需要 quest-102');
  giverQuest.giverCharacterId = 'npc-not-in-content';
  const giverIssues = collectIssues({ ...base, campaign: giverCampaign }, [giverQuest]);
  assert.ok(
    giverIssues.failures.some(line => line.includes('缺少发布人')),
    `发布人缺失必须报错，实际：${giverIssues.failures.join('；')}`,
  );

  const defeatCampaign = structuredClone(base.campaign);
  const defeatQuest = defeatCampaign.quests.find(quest => quest.goals.some(goal => goal.kind === 'defeat'));
  assert.ok(defeatQuest, '反作弊种子需要带击杀目标的任务');
  const defeatGoal = defeatQuest.goals.find(goal => goal.kind === 'defeat')!;
  defeatGoal.target = 'enemy-not-in-content';
  const defeatIssues = collectIssues({ ...base, campaign: defeatCampaign }, [defeatQuest]);
  assert.ok(
    defeatIssues.failures.some(line => line.includes('没有任何刷点或刷怪事件')),
    `击杀来源缺失必须报错，实际：${defeatIssues.failures.join('；')}`,
  );

  const itemCampaign = structuredClone(base.campaign);
  const itemQuest = itemCampaign.quests.find(quest => quest.goals.some(goal => goal.kind === 'item'));
  assert.ok(itemQuest, '反作弊种子需要带物品目标的任务');
  const itemGoal = itemQuest.goals.find(goal => goal.kind === 'item')!;
  itemGoal.target = 'item-not-in-content';
  const itemIssues = collectIssues({ ...base, campaign: itemCampaign }, [itemQuest]);
  assert.ok(
    itemIssues.failures.some(line => line.includes('找不到合法来源')),
    `物品来源缺失必须报错，实际：${itemIssues.failures.join('；')}`,
  );
});
