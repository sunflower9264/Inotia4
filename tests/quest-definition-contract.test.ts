import assert from 'node:assert/strict';
import test from 'node:test';
import { choiceRefs, reachableNodes } from '../src/debug/quest-jump-index.ts';
import { QUEST_REDESIGN_V3 } from '../src/domain/quest-redesign-v3.ts';
import type { CampaignQuest } from '../src/domain/campaign.ts';
import type { QuestGoal } from '../src/domain/quest-book.ts';
import type { StoryCondition } from '../src/domain/story-condition.ts';
import type { StoryEvent, StoryNode } from '../src/domain/story-graph.ts';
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
  // 与运行时 matchesQuestActor 一致：两侧都有 characterId 时按身份比较，否则按 actor 比较。
  if (characterId !== undefined && source.characterId !== undefined) return source.characterId === characterId;
  if (actor) return source.actor === actor || source.characterId === actor;
  return characterId !== undefined && source.characterId === characterId;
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

/** 脚本里所有舞台声明的地图，包含 parallel 里的舞台。 */
function presentationStageMaps(ctx: CheckContext, script: string | undefined): Set<string> {
  const maps = new Set<string>();
  if (!script) return maps;
  const walk = (actions: readonly StoryNode['presentation'][number][]): void => {
    for (const action of actions) {
      if (action.type === 'stage') maps.add(action.map);
      else if (action.type === 'parallel') walk(action.actions);
    }
  };
  for (const node of ctx.content.campaign.scripts[script]?.nodes ?? []) {
    if (node.stage?.map) maps.add(node.stage.map);
    walk(node.presentation);
  }
  return maps;
}

/** 完成事件实际落地的地图，包含触发地图、声明落点和脚本舞台。 */
function storyEventMaps(ctx: CheckContext, event: StoryEvent): Set<string> {
  const maps = new Set<string>();
  if (event.map) maps.add(event.map);
  for (const map of placesToMaps(event.place)) maps.add(map);
  for (const map of presentationStageMaps(ctx, event.script)) maps.add(map);
  return maps;
}

/** 任务有完成事件，且事件在声明的交付地图上触发或演出。 */
function completionCoversMaps(ctx: CheckContext, questId: string, maps: readonly string[]): boolean {
  if (!maps.length) return false;
  const completers = ctx.index.eventsCompletingQuest.get(questId) ?? [];
  return completers.some(event => {
    const covered = storyEventMaps(ctx, event);
    return maps.some(map => covered.has(map));
  });
}

/** 脚本中每个选择 id 实际提供的选项值。 */
function choiceValuesForScript(ctx: CheckContext, script: string | undefined): Map<string, Set<string>> {
  const values = new Map<string, Set<string>>();
  if (!script) return values;
  const nodes = new Map(Object.entries(ctx.content.campaign.scripts).map(([name, definition]) => [
    name,
    new Map(definition.nodes.map(node => [node.id, node])),
  ]));
  for (const node of reachableNodes(ctx.content.campaign.scripts, nodes, script)) {
    if (node.exit.type !== 'choice') continue;
    const offered = values.get(node.exit.choice) ?? new Set<string>();
    for (const value of Object.keys(node.exit.cases)) offered.add(value);
    values.set(node.exit.choice, offered);
  }
  return values;
}

/** 交互事件本身不结算时，允许由它写出的选择值触发后续事件完成。 */
function interactionSettlesViaChoice(ctx: CheckContext, quest: CampaignQuest, event: StoryEvent): boolean {
  const offered = choiceValuesForScript(ctx, event.script);
  if (!offered.size) return false;
  const completers = ctx.index.eventsCompletingQuest.get(quest.id) ?? [];
  return completers.some(completer => choiceRefs(completer.condition).some(ref =>
    offered.get(ref.choice)?.has(ref.value) ?? false,
  ));
}

function checkSpeaker(
  ctx: CheckContext,
  quest: CampaignQuest,
  actor: string | undefined,
  characterId: string | undefined,
  maps: readonly string[],
  label: string,
  allowEventSettlement: boolean,
): void {
  if (!actor && !characterId) return;
  const settled = allowEventSettlement && completionCoversMaps(ctx, quest.id, maps);
  const matches = ctx.index.speakers.filter(source => speakerMatches(source, actor, characterId));
  if (!matches.length) {
    if (settled) return;
    fail(ctx, quest, `缺少${label} ${characterId ?? actor} 的任何摆放`);
    return;
  }
  const onDeclaredMap = matches.find(source =>
    source.source === 'event-place'
    || source.authority === 'registered'
    || maps.includes(source.map ?? ''),
  );
  if (!onDeclaredMap && !settled) {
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
  checkSpeaker(ctx, quest, quest.giver, quest.giverCharacterId, availableMaps, '发布人', false);
  const needsPhysicalDelivery = quest.completion !== 'story'
    && quest.completion !== 'internal'
    && !quest.interactionEvent;
  if (needsPhysicalDelivery) {
    checkSpeaker(ctx, quest, quest.delivery ?? quest.giver, quest.deliveryCharacterId ?? quest.giverCharacterId, readyMaps, '交付人', true);
  }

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
      ) || interactionSettlesViaChoice(ctx, quest, event);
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
 * 已知警告基线。当前没有已知警告；任何新增警告都会让清单测试失败，
 * 修掉警告后也要同步维护这里，避免基线悄悄腐化。
 */
const KNOWN_WARNINGS = new Set<string>();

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

test('任务定义静态契约反作弊：事件完成链被破坏时必须重新警告', () => {
  const base = loadOfficialQuestContent();

  const choiceCampaign = structuredClone(base.campaign);
  const choiceCompleter = choiceCampaign.events.find(event => event.id === 'event-49');
  assert.ok(choiceCompleter, '反作弊种子需要 event-49');
  const choiceCondition = choiceCompleter.condition;
  assert.ok(choiceCondition?.type === 'all', 'event-49 条件应为 all');
  const choiceRef = choiceCondition.conditions.find(
    (condition): condition is Extract<StoryCondition, { type: 'choice' }> => condition.type === 'choice',
  );
  assert.ok(choiceRef, 'event-49 条件里需要 choice');
  choiceRef.choice = 'choice-not-in-content';
  const choiceQuest = choiceCampaign.quests.find(quest => quest.id === 'quest-164');
  assert.ok(choiceQuest, '反作弊种子需要 quest-164');
  const choiceIssues = collectIssues({ ...base, campaign: choiceCampaign }, [choiceQuest]);
  assert.ok(
    choiceIssues.warnings.some(line => line.includes('interactionEvent 脚本')),
    `选择链被改坏后必须重新警告，实际：${choiceIssues.warnings.join('；')}`,
  );

  const mapCampaign = structuredClone(base.campaign);
  const mapQuest = mapCampaign.quests.find(quest => quest.id === 'quest-232');
  assert.ok(mapQuest, '反作弊种子需要 quest-232');
  const mapCompleter = mapCampaign.events.find(event => event.id === 'event-quest-232-depot-truth');
  assert.ok(mapCompleter, '反作弊种子需要 event-quest-232-depot-truth');
  mapCompleter.map = 'map-not-in-content';
  for (const node of mapCampaign.scripts[mapCompleter.script]?.nodes ?? []) {
    for (const action of node.presentation) {
      if (action.type === 'stage' && action.map === 'western-deponin-9159ab84') action.map = 'map-not-in-content';
    }
  }
  const mapIssues = collectIssues({ ...base, campaign: mapCampaign }, [mapQuest]);
  assert.ok(
    mapIssues.warnings.some(line => line.includes('只出现在')),
    `完成事件离开交付地图后必须重新警告，实际：${mapIssues.warnings.join('；')}`,
  );
});

test('任务定义静态契约：registered 剧情摆放按运行时规则豁免交付地图门禁', () => {
  const base = loadOfficialQuestContent();
  const campaign = structuredClone(base.campaign);
  const quest = campaign.quests.find(candidate => candidate.id === 'quest-232');
  assert.ok(quest, '测试种子需要 quest-232');
  const placement = campaign.placements.find(candidate => candidate.characterId === 'npc-398');
  assert.ok(placement, '测试种子需要补给商摆放');
  placement.authority = 'registered';

  // 让完成事件也离开交付地图，只留下 registered 摆放这一条合法路径。
  const completer = campaign.events.find(event => event.id === 'event-quest-232-depot-truth');
  assert.ok(completer, '测试种子需要 event-quest-232-depot-truth');
  completer.map = 'map-not-in-content';
  for (const node of campaign.scripts[completer.script]?.nodes ?? []) {
    for (const action of node.presentation) {
      if (action.type === 'stage' && action.map === 'western-deponin-9159ab84') action.map = 'map-not-in-content';
    }
  }

  const issues = collectIssues({ ...base, campaign }, [quest]);
  assert.ok(
    !issues.warnings.some(line => line.includes('只出现在')),
    `registered 摆放不应再报交付地图警告，实际：${issues.warnings.join('；')}`,
  );
});
