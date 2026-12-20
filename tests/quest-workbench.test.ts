import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { BattleCatalog } from '../src/domain/battle.ts';
import type { Campaign, CampaignQuest } from '../src/domain/campaign.ts';
import type { WorldIndex } from '../src/domain/content.ts';
import type { ItemCatalog } from '../src/domain/items.ts';
import type { QuestTextPart } from '../src/domain/quest-text.ts';
import { storyConditionReferences, type StoryCondition } from '../src/domain/story-condition.ts';
import type { StoryEvent, StoryScript } from '../src/domain/story-graph.ts';
import {
  eventLabelFor,
  eventTriggerText,
} from '../tools/warrior-viewer/quest-format.ts';
import {
  buildQuestDetail,
  buildQuestWorkbench,
  buildWorldStoryDetail,
  sortEventsChronologically,
  type QuestDetail,
  type QuestWorkbench,
  type WorldStoryGroupDetail,
} from '../tools/warrior-viewer/quest-model.ts';
import {
  dialogueSpeakerLabel,
  renderScript,
  storyConditionText,
  type DialogueBlock,
  type ScriptBlock,
  type ScriptView,
} from '../tools/warrior-viewer/quest-script.ts';

const root = new URL('../public/', import.meta.url);
const readJson = <T>(file: string): T => JSON.parse(fs.readFileSync(new URL(file, root), 'utf8')) as T;

const campaign = readJson<Campaign>('content/campaign.json');
const world = readJson<WorldIndex>('content/world.json');
const items = readJson<ItemCatalog>('content/items.json');
const battle = readJson<BattleCatalog>('content/battle.json');
const workbench: QuestWorkbench = buildQuestWorkbench(campaign, world, items, battle);

function detailFor(id: string): QuestDetail {
  const index = campaign.quests.findIndex(quest => quest.id === id);
  assert.ok(index >= 0, `任务不存在：${id}`);
  const detail = buildQuestDetail(workbench, index + 1);
  assert.ok(detail, `任务详情不存在：${id}`);
  return detail;
}

function worldDetailFor(key: string): WorldStoryGroupDetail {
  const detail = buildWorldStoryDetail(workbench, key);
  assert.ok(detail, `世界剧情组不存在：${key}`);
  return detail;
}

function cloneCampaign(): Campaign {
  return JSON.parse(JSON.stringify(campaign)) as Campaign;
}

function findQuest(campaignData: Campaign, id: string): CampaignQuest {
  const quest = campaignData.quests.find(candidate => candidate.id === id);
  assert.ok(quest, `任务不存在：${id}`);
  return quest;
}

function testCompleteScript(
  questId: string,
  presentation: StoryScript['nodes'][number]['presentation'],
): StoryScript {
  return {
    owner: { kind: 'quest', quest: questId, role: 'complete' },
    entry: 'settle',
    nodes: [{
      id: 'settle',
      presentation,
      commands: [{ type: 'quest', command: { type: 'complete', quest: questId } }],
      exit: { type: 'end' },
    }],
  };
}

const NPC_STATUS_QUEST = 'grafton-mission';
const NARRATION_STATUS_QUEST = 'quest-33';
const SCREEN_STATUS_QUEST = 'quest-32';
const REWRITTEN_STATUS_QUEST = 'quest-38';
const NOT_WIRED_STATUS_QUEST = 'test-not-wired';
const PENDING_DELIVERY_QUEST = 'test-pending-delivery';
const GIVER_FALLBACK_QUEST = 'test-giver-fallback';
const INTERACTION_GATE_QUEST = 'test-interaction-gate';
const POST_COMPLETE_MULTI_GATE_QUEST = 'test-multi-gate-delivery';
const POST_COMPLETE_TEXT_QUEST = 'test-post-complete-text';
const MISSING_STATUS_QUEST = 'quest-79';
const npcStatusText = '测试完成台词：作为 NPC 对白说出。';
const narrationStatusText = '测试完成台词：作为系统旁白显示。';
const screenStatusText = '测试完成台词：作为黑幕旁白显示。';
const rewrittenStatusText = '测试完成台词：作者原文。';
const notWiredStatusText = '测试完成台词：内容登记了，但交付剧情没有对白。';

const syntheticCampaign = cloneCampaign();

const npcStatusQuest = findQuest(syntheticCampaign, NPC_STATUS_QUEST);
npcStatusQuest.completeText = npcStatusText;
npcStatusQuest.completeScript = `test-complete:${NPC_STATUS_QUEST}`;
syntheticCampaign.scripts[`test-complete:${NPC_STATUS_QUEST}`] = testCompleteScript(NPC_STATUS_QUEST, [
  { type: 'dialogue', speaker: '测试 NPC', text: npcStatusText, actor: 'test-actor' },
]);

const narrationStatusQuest = findQuest(syntheticCampaign, NARRATION_STATUS_QUEST);
narrationStatusQuest.completeText = narrationStatusText;
narrationStatusQuest.completeScript = `test-complete:${NARRATION_STATUS_QUEST}`;
syntheticCampaign.scripts[`test-complete:${NARRATION_STATUS_QUEST}`] = testCompleteScript(NARRATION_STATUS_QUEST, [
  { type: 'dialogue', speaker: '', text: narrationStatusText, actor: null, portrait: null, presentation: 'narration' },
]);

const screenStatusQuest = findQuest(syntheticCampaign, SCREEN_STATUS_QUEST);
screenStatusQuest.completeText = screenStatusText;
screenStatusQuest.completeScript = `test-complete:${SCREEN_STATUS_QUEST}`;
syntheticCampaign.scripts[`test-complete:${SCREEN_STATUS_QUEST}`] = testCompleteScript(SCREEN_STATUS_QUEST, [
  { type: 'dialogue', speaker: '', text: screenStatusText, actor: null, portrait: null, presentation: 'screen' },
]);

const rewrittenStatusQuest = findQuest(syntheticCampaign, REWRITTEN_STATUS_QUEST);
rewrittenStatusQuest.completeText = rewrittenStatusText;
rewrittenStatusQuest.completeScript = `test-complete:${REWRITTEN_STATUS_QUEST}`;
syntheticCampaign.scripts[`test-complete:${REWRITTEN_STATUS_QUEST}`] = testCompleteScript(REWRITTEN_STATUS_QUEST, [
  { type: 'dialogue', speaker: '测试 NPC', text: '交付剧情换了一种说法，没有逐字引用原文。', actor: 'test-actor' },
]);

const notWiredTemplate = findQuest(syntheticCampaign, 'quest-75');
const notWiredStatusQuest: CampaignQuest = {
  ...JSON.parse(JSON.stringify(notWiredTemplate)) as CampaignQuest,
  id: NOT_WIRED_STATUS_QUEST,
  title: '测试尚未接入',
  completeText: notWiredStatusText,
  completeScript: `test-complete:${NOT_WIRED_STATUS_QUEST}`,
  groupId: undefined,
  eventIds: [],
  storyEventIds: [],
  nextQuestIds: [],
};
syntheticCampaign.quests.push(notWiredStatusQuest);
syntheticCampaign.scripts[`test-complete:${NOT_WIRED_STATUS_QUEST}`] = testCompleteScript(NOT_WIRED_STATUS_QUEST, []);

const pendingDeliveryQuest: CampaignQuest = {
  ...JSON.parse(JSON.stringify(notWiredTemplate)) as CampaignQuest,
  id: PENDING_DELIVERY_QUEST,
  title: '测试停在待交付',
  completion: 'all',
  delivery: undefined,
  deliveryCharacterId: undefined,
  completeScript: undefined,
  offerScript: `test-offer:${PENDING_DELIVERY_QUEST}`,
  groupId: undefined,
  eventIds: [],
  storyEventIds: [],
  nextQuestIds: [],
};
syntheticCampaign.quests.push(pendingDeliveryQuest);
syntheticCampaign.scripts[`test-offer:${PENDING_DELIVERY_QUEST}`] = {
  owner: { kind: 'quest', quest: PENDING_DELIVERY_QUEST, role: 'offer' },
  entry: 'briefing',
  nodes: [{
    id: 'briefing',
    presentation: [{ type: 'dialogue', speaker: '测试 NPC', text: '接取对白。', actor: 'test-actor' }],
    commands: [{ type: 'quest', command: { type: 'accept', quest: PENDING_DELIVERY_QUEST } }],
    exit: { type: 'end' },
  }],
};

const giverFallbackTemplate = findQuest(syntheticCampaign, 'quest-18');
const giverFallbackQuest: CampaignQuest = {
  ...JSON.parse(JSON.stringify(giverFallbackTemplate)) as CampaignQuest,
  id: GIVER_FALLBACK_QUEST,
  title: '测试发布人通用接取',
  offerScript: undefined,
  groupId: undefined,
  eventIds: [],
  storyEventIds: [],
  nextQuestIds: [],
};
syntheticCampaign.quests.push(giverFallbackQuest);

const interactionGateQuest: CampaignQuest = {
  ...JSON.parse(JSON.stringify(giverFallbackTemplate)) as CampaignQuest,
  id: INTERACTION_GATE_QUEST,
  title: '测试确认门接取',
  offerScript: undefined,
  interactionEvent: 'test-interaction-gate-event',
  groupId: undefined,
  eventIds: ['test-interaction-gate-event'],
  storyEventIds: [],
  nextQuestIds: [],
};
syntheticCampaign.quests.push(interactionGateQuest);
syntheticCampaign.scripts['test-interaction-gate-event'] = {
  owner: { kind: 'event', event: 'test-interaction-gate-event' },
  entry: 'scene-1',
  nodes: [{
    id: 'scene-1',
    presentation: [{ type: 'dialogue', speaker: '测试 NPC', text: '确认是否通过此处？', actor: 'test-actor' }],
    commands: [{ type: 'quest', command: { type: 'complete', quest: INTERACTION_GATE_QUEST } }],
    exit: { type: 'end' },
  }],
};
syntheticCampaign.events.push({
  id: 'test-interaction-gate-event',
  source: 'near',
  script: 'test-interaction-gate-event',
  questIds: [INTERACTION_GATE_QUEST],
  storyQuestIds: [],
} as Campaign['events'][number]);

const postCompleteTextClone: CampaignQuest = {
  ...JSON.parse(JSON.stringify(giverFallbackTemplate)) as CampaignQuest,
  id: POST_COMPLETE_TEXT_QUEST,
  title: '测试完成后事件覆盖完成台词',
  completeScript: undefined,
  completeText: '测试完成后事件里的旁白。',
  groupId: undefined,
  eventIds: ['test-post-complete-single'],
  storyEventIds: [],
  nextQuestIds: [],
};
syntheticCampaign.quests.push(postCompleteTextClone);
syntheticCampaign.scripts['test-post-complete-single'] = {
  owner: { kind: 'event', event: 'test-post-complete-single' },
  entry: 'scene-1',
  nodes: [{
    id: 'scene-1',
    presentation: [{ type: 'dialogue', speaker: '', actor: null, portrait: null, presentation: 'narration', text: '测试完成后事件里的旁白。' }],
    commands: [],
    exit: { type: 'end' },
  }],
};
syntheticCampaign.events.push({
  id: 'test-post-complete-single',
  source: 'quest',
  script: 'test-post-complete-single',
  condition: { type: 'all', conditions: [{ type: 'quest', quest: POST_COMPLETE_TEXT_QUEST, status: 'completed' }] },
  questIds: [POST_COMPLETE_TEXT_QUEST],
  storyQuestIds: [],
} as Campaign['events'][number]);

const multiGateQuest: CampaignQuest = {
  ...JSON.parse(JSON.stringify(giverFallbackTemplate)) as CampaignQuest,
  id: POST_COMPLETE_MULTI_GATE_QUEST,
  title: '测试多任务汇聚事件不掩盖交付缺口',
  completeScript: undefined,
  completeText: undefined,
  groupId: undefined,
  eventIds: ['test-post-complete-multi'],
  storyEventIds: [],
  nextQuestIds: [],
};
syntheticCampaign.quests.push(multiGateQuest);
syntheticCampaign.scripts['test-post-complete-multi'] = {
  owner: { kind: 'event', event: 'test-post-complete-multi' },
  entry: 'scene-1',
  nodes: [{
    id: 'scene-1',
    presentation: [{ type: 'dialogue', speaker: '测试 NPC', actor: 'test-actor', text: '两个任务都完成后才会触发。' }],
    commands: [],
    exit: { type: 'end' },
  }],
};
syntheticCampaign.events.push({
  id: 'test-post-complete-multi',
  source: 'quest',
  script: 'test-post-complete-multi',
  condition: {
    type: 'all',
    conditions: [
      { type: 'quest', quest: POST_COMPLETE_MULTI_GATE_QUEST, status: 'completed' },
      { type: 'quest', quest: 'quest-18', status: 'completed' },
    ],
  },
  questIds: [POST_COMPLETE_MULTI_GATE_QUEST, 'quest-18'],
  storyQuestIds: [],
} as Campaign['events'][number]);

const missingStatusQuest = findQuest(syntheticCampaign, MISSING_STATUS_QUEST);
delete (missingStatusQuest as Partial<CampaignQuest>).completeText;
missingStatusQuest.completeScript = `test-complete:${MISSING_STATUS_QUEST}`;
syntheticCampaign.scripts[`test-complete:${MISSING_STATUS_QUEST}`] = testCompleteScript(MISSING_STATUS_QUEST, [
  { type: 'dialogue', speaker: '测试 NPC', text: '没有登记完成台词时，交付剧情仍然可以有自己的对白。', actor: 'test-actor' },
]);

const syntheticWorkbench: QuestWorkbench = buildQuestWorkbench(syntheticCampaign, world, items, battle);

function syntheticDetailFor(id: string): QuestDetail {
  const index = syntheticCampaign.quests.findIndex(quest => quest.id === id);
  assert.ok(index >= 0, `任务不存在：${id}`);
  const detail = buildQuestDetail(syntheticWorkbench, index + 1);
  assert.ok(detail, `任务详情不存在：${id}`);
  return detail;
}

function scriptTexts(blocks: readonly ScriptBlock[]): string[] {
  const texts: string[] = [];
  for (const block of blocks) {
    if (block.type === 'dialogue') {
      texts.push(block.speaker, ...block.runs.map(run => run.text));
    } else if (block.type === 'direction') {
      texts.push(block.label, block.text);
    } else if (block.type === 'choice') {
      texts.push(block.prompt, block.description ?? '');
      for (const option of block.options) {
        texts.push(option.label, ...scriptTexts(option.lines));
      }
    } else if (block.type === 'branch') {
      texts.push(block.condition, ...scriptTexts(block.then), ...scriptTexts(block.otherwise));
    } else {
      texts.push(block.text);
    }
  }
  return texts;
}

function scriptTypes(blocks: readonly ScriptBlock[]): Set<ScriptBlock['type']> {
  const types = new Set<ScriptBlock['type']>();
  for (const block of blocks) {
    types.add(block.type);
    if (block.type === 'choice') {
      for (const option of block.options) for (const type of scriptTypes(option.lines)) types.add(type);
    } else if (block.type === 'branch') {
      for (const type of scriptTypes(block.then)) types.add(type);
      for (const type of scriptTypes(block.otherwise)) types.add(type);
    }
  }
  return types;
}

function scriptViewTexts(script: ScriptView | undefined): string[] {
  return script ? scriptTexts(script.blocks) : [];
}

function textPartTexts(parts: readonly QuestTextPart[]): string[] {
  return parts.map(part => ('break' in part ? ' ' : part.text));
}

function branchConditions(blocks: readonly ScriptBlock[]): string[] {
  const conditions: string[] = [];
  for (const block of blocks) {
    if (block.type === 'branch') {
      conditions.push(block.condition, ...branchConditions(block.then), ...branchConditions(block.otherwise));
    }
  }
  return conditions;
}

function collectAllCampaignFlags(source: Campaign): Set<string> {
  const out = new Set<string>();
  const addCondition = (condition: StoryCondition | undefined): void => {
    for (const flag of storyConditionReferences(condition).flags) out.add(flag);
  };
  for (const script of Object.values(source.scripts)) {
    for (const node of script.nodes) {
      for (const command of node.commands) {
        if (command.type === 'flag') out.add(command.flag);
        else if (command.type === 'world' && command.command.kind === 'flag') out.add(command.command.id);
      }
      if (node.exit.type === 'branch') addCondition(node.exit.condition);
    }
  }
  for (const event of source.events) addCondition(event.condition);
  for (const quest of source.quests) addCondition(quest.availableWhen);
  for (const rule of source.itemDropRules ?? []) addCondition(rule.condition);
  for (const rule of source.exitRules ?? []) addCondition(rule.condition);
  for (const rule of source.entityRules ?? []) addCondition(rule.condition);
  for (const rule of source.enemyRules ?? []) addCondition(rule.condition);
  for (const placement of source.placements) addCondition(placement.condition);
  for (const placement of source.mapEntryPlacements ?? []) addCondition(placement.condition);
  for (const placement of source.enemyPlacements ?? []) addCondition(placement.condition);
  return out;
}

/**
 * 禁止出现在展示文本里的内部标识与真实游戏格式控制码。
 * 控制码集合对齐 `src/domain/text-markup.ts`（`$A`..`$Y`、`&N`、`&P`、`&C`），
 * 避免用宽泛 `&[A-Z]` 误伤片尾职员表 `event-559` 里的原版英文字面量 `scenario&Game Design`。
 */
const FORBIDDEN_DISPLAY = /(?:quest|event|npc|enemy|native-group|barricade|bandit-door|well)-|story:|\$[A-Z]|&[NPC]/;

function displayTexts(detail: QuestDetail): string[] {
  const texts: string[] = [
    detail.header.title,
    detail.header.groupTitle,
    detail.header.kindLabel,
    detail.header.repeatText,
    detail.header.completionText,
    detail.overview.acceptText,
    detail.overview.acceptDetail ?? '',
    ...detail.overview.goals,
    detail.overview.deliverText,
    detail.overview.deliverDetail ?? '',
    detail.overview.rewards,
    detail.overview.giver,
    detail.overview.delivery,
    detail.overview.availableWhen,
    detail.overview.availablePlace,
    detail.overview.activePlace,
    detail.overview.readyPlace,
    ...textPartTexts(detail.texts.description),
    detail.texts.guidance.available,
    detail.texts.guidance.active,
    detail.texts.guidance.ready ?? '',
    detail.texts.guidance.completed ?? '',
    ...textPartTexts(detail.texts.progress),
    detail.texts.progressNote,
    ...textPartTexts(detail.texts.completeText),
    detail.texts.completeTextNote,
    ...detail.summary.gaps,
    ...detail.relations.previous.map(link => link.title),
    ...detail.relations.next.map(link => link.title),
    ...detail.relations.group.map(link => link.title),
  ];
  for (const card of [...detail.accept.cards, ...detail.complete.cards]) {
    texts.push(card.type, card.label, card.detail ?? '', card.condition ?? '');
    texts.push(...scriptViewTexts(card.script));
  }
  for (const event of [...detail.during.events, ...detail.afterComplete.events]) {
    texts.push(event.eventLabel, event.triggerType, event.triggerLabel, event.condition ?? '');
    texts.push(...scriptViewTexts(event.script));
  }
  return texts;
}

function worldDisplayTexts(detail: WorldStoryGroupDetail): string[] {
  const texts: string[] = [
    detail.summary.title,
    detail.summary.subtitle,
    ...detail.summary.maps,
  ];
  for (const rule of detail.dropRules) {
    texts.push(rule.label, rule.itemName, rule.condition);
  }
  for (const event of detail.events) {
    texts.push(event.eventLabel, event.triggerType, event.triggerLabel, event.condition ?? '');
    texts.push(...scriptViewTexts(event.script));
  }
  return texts;
}

test('workbench follows campaign quest order and has no prerequisite direction issues', () => {
  assert.equal(workbench.total.quests, 422);
  assert.equal(workbench.total.main, 317);
  assert.equal(workbench.total.side, 105);
  assert.equal(workbench.total.withGaps, 0);
  assert.equal(workbench.total.quests, campaign.quests.length);
  assert.equal('journalOutside' in workbench.total, false);
  assert.deepEqual(workbench.quests.map(quest => quest.id), campaign.quests.map(quest => quest.id));
  assert.deepEqual(workbench.quests.map(quest => quest.title), campaign.quests.map(quest => quest.title));
  assert.deepEqual(workbench.quests.map(quest => quest.order), campaign.quests.map((_, index) => index + 1));
  assert.deepEqual(workbench.orderIssues, []);
  assert.equal(workbench.total.orderIssues, 0);
});

test('刺杀格里普顿伯爵包含完整序章剧情时间线、三段地点与战斗语义文案', () => {
  const detail = detailFor('grafton-mission');
  assert.equal(detail.overview.availablePlace, '「影子丛林1」');
  assert.equal(detail.overview.activePlace, '「沉默之洞2」');
  assert.equal(detail.overview.readyPlace, '「黑暗骑士团营地」');
  const accept = detail.accept.cards[0];
  assert.equal(accept.type, '区域触发');
  assert.match(accept.label, /剧情区域/);
  const delivery = detail.complete.cards.find(card => card.kind === 'complete-script');
  assert.ok(delivery);
  assert.equal(delivery.hasDedicatedDialogue, true);
  assert.ok(delivery.script);
  assert.ok(scriptTexts(delivery.script.blocks).some(text => text.includes('嗯，回来了啊？')));

  const detailEventScripts = new Set([
    ...detail.accept.cards.map(card => card.script?.scriptName),
    ...detail.during.events.map(event => event.script?.scriptName),
    ...detail.complete.cards.map(card => card.script?.scriptName),
    ...detail.afterComplete.events.map(event => event.script?.scriptName),
  ].filter((name): name is string => name !== undefined));
  for (const eventId of [
    'event-1', 'event-11', 'event-2', 'event-13', 'event-14',
    'event-3', 'event-4', 'event-5', 'event-6', 'event-408', 'event-409', 'event-410',
  ]) {
    assert.ok(detailEventScripts.has(eventId), `刺杀格里普顿伯爵详情应包含剧情事件 ${eventId}`);
  }

  const duringOrder = detail.during.events.map(event => event.script?.scriptName);
  assert.ok(duringOrder.indexOf('event-2') >= 0);
  assert.ok(duringOrder.indexOf('event-13') > duringOrder.indexOf('event-2'));
  assert.ok(duringOrder.indexOf('event-14') > duringOrder.indexOf('event-13'));
  assert.ok(duringOrder.indexOf('event-4') >= 0);
  assert.ok(duringOrder.indexOf('event-5') > duringOrder.indexOf('event-4'));

  const event14 = detail.during.events.find(event => event.script?.scriptName === 'event-14');
  assert.ok(event14);
  assert.equal(event14.condition, '在「贝勒塞士兵、贝勒塞派遣骑士」战斗中获胜');
  assert.match(event14.triggerLabel, /影子丛林2/);
  assert.match(event14.triggerLabel, /贝勒塞士兵/);
  assert.match(event14.triggerLabel, /贝勒塞派遣骑士/);

  const event5 = detail.during.events.find(event => event.script?.scriptName === 'event-5');
  assert.ok(event5);
  assert.equal(event5.condition, '「刺杀格里普顿伯爵」等待交付，并且在「格里普顿伯爵、贝勒塞士兵」战斗中获胜');
  assert.match(event5.triggerLabel, /沉默之洞2/);
  assert.match(event5.triggerLabel, /格里普顿伯爵/);
  assert.match(event5.triggerLabel, /贝勒塞士兵/);

  const event13 = detail.during.events.find(event => event.script?.scriptName === 'event-13');
  assert.ok(event13?.script);
  const event13WaitNote = event13.script.blocks.find(
    block => block.type === 'note' && block.text.includes('等待战斗结果'),
  );
  assert.ok(event13WaitNote && event13WaitNote.type === 'note');
  assert.match(event13WaitNote.text, /影子丛林2/);
  assert.match(event13WaitNote.text, /贝勒塞士兵/);
  assert.match(event13WaitNote.text, /贝勒塞派遣骑士/);

  const event4 = detail.during.events.find(event => event.script?.scriptName === 'event-4');
  assert.ok(event4?.script);
  const event4WaitNote = event4.script.blocks.find(
    block => block.type === 'note' && block.text.includes('等待战斗结果'),
  );
  assert.ok(event4WaitNote && event4WaitNote.type === 'note');
  assert.match(event4WaitNote.text, /沉默之洞2/);
  assert.match(event4WaitNote.text, /格里普顿伯爵/);
  assert.match(event4WaitNote.text, /贝勒塞士兵/);

  const afterOrder = detail.afterComplete.events.map(event => event.script?.scriptName);
  for (const eventId of ['event-6', 'event-408', 'event-409', 'event-410']) {
    assert.ok(afterOrder.includes(eventId), `交付后事件应包含 ${eventId}`);
  }
  assert.ok(afterOrder.indexOf('event-6') < afterOrder.indexOf('event-408'));
});

test('encounter 条件与 exp-give 命令均渲染为可读中文文案且不泄露内部 id', () => {
  assert.equal(
    storyConditionText({ type: 'encounter', encounter: 'event-13-battle', status: 'won' }, workbench.names, workbench.index.encounterLabels),
    '在「贝勒塞士兵、贝勒塞派遣骑士」战斗中获胜',
  );
  assert.equal(
    storyConditionText({ type: 'encounter', encounter: 'unknown-battle-id', status: 'lost' }, workbench.names, workbench.index.encounterLabels),
    '在剧情战斗中落败',
  );
  assert.equal(
    storyConditionText({ type: 'encounter', encounter: 'unknown-battle-id', status: 'active' }, workbench.names, workbench.index.encounterLabels),
    '正在进行剧情战斗',
  );

  const mineDoorDetail = detailFor('quest-48');
  const event63 = mineDoorDetail.during.events.find(event => event.script?.scriptName === 'event-63');
  assert.ok(event63?.script);
  assert.ok(scriptTexts(event63.script.blocks).includes('获得经验值 500'));

  const wellDetail = detailFor('quest-197');
  const wellEvent = wellDetail.during.events.find(event => event.script?.scriptName === 'event-quest-198-well');
  assert.ok(wellEvent?.script);
  assert.ok(scriptTexts(wellEvent.script.blocks).includes('获得经验值 2134'));
});

test('去找费罗赛普妮 is auto-accepted after a prerequisite quest completion and names that quest', () => {
  const detail = detailFor('meet-portia');
  const accept = detail.accept.cards.find(card => card.kind === 'event');
  assert.ok(accept);
  assert.equal(accept.type, '剧情触发');
  assert.match(accept.condition ?? '', /完成「黑暗教团教主的差事」/);
});

test('坤特的狼狗 has a dedicated offer dialogue with the named guard, and quests without offerScript fall back to giver-fallback', () => {
  const detail = detailFor('quest-18');
  const accept = detail.accept.cards[0];
  assert.equal(accept.kind, 'offer-script');
  assert.equal(accept.hasDedicatedDialogue, true);
  assert.ok(accept.script);
  assert.ok(scriptTexts(accept.script.blocks).includes('警卫兵 坤特'));

  const fallbackDetail = syntheticDetailFor(GIVER_FALLBACK_QUEST);
  const fallback = fallbackDetail.accept.cards[0];
  assert.equal(fallback.kind, 'giver-fallback');
  assert.match(fallback.label, /警卫兵 坤特/);
  assert.equal(fallback.hasDedicatedDialogue, false);
  assert.match(fallback.detail ?? '', /没有专属接取对白/);
});

test('女妖的笑声 complete script contains a choice and a completion effect', () => {
  const detail = detailFor('quest-471');
  const complete = detail.complete.cards.find(card => card.script);
  assert.ok(complete?.script);
  const types = scriptTypes(complete.script.blocks);
  assert.ok(types.has('choice'));
  assert.ok(types.has('effect'));
  const effects = scriptTexts(complete.script.blocks);
  assert.ok(effects.some(text => text.includes('完成任务「女妖的笑声」')));
});

test('完成其他任务后自动接取时按前置任务显示，不冒充发布人对话', () => {
  const detail = detailFor('quest-139');
  const fromComplete = detail.accept.cards.find(card => card.script?.scriptName === 'complete:quest-138');
  assert.ok(fromComplete);
  assert.match(fromComplete.label, /完成「前往雷顿之家」后自动接取/);
});

test('确认门任务不额外显示发布人通用接取', () => {
  const detail = syntheticDetailFor(INTERACTION_GATE_QUEST);
  assert.ok(detail.accept.cards.length > 0);
  assert.equal(detail.accept.cards.some(card => card.kind === 'giver-fallback'), false);
});

test('有事件接取但没有专属接取脚本时保留发布人对话这条真实路径', () => {
  const detail = detailFor('knight-uniform');
  const fallback = detail.accept.cards.find(card => card.kind === 'giver-fallback');
  assert.ok(fallback);
  assert.match(fallback.label, /也可以与「费罗赛普妮」对话直接接取/);
  assert.match(fallback.detail ?? '', /没有专属接取对白/);
});

test('剧本结果卡片显示选择和剧情印记等状态变化', () => {
  const detail = detailFor('quest-471');
  const complete = detail.complete.cards.find(card => card.script);
  assert.ok(complete?.script);
  const texts = scriptTexts(complete.script.blocks);
  assert.ok(texts.some(text => text.includes('记录状态「')));
});

test('接取和交付事件不会在推进或交付后剧情里重复出现', () => {
  const detail = detailFor('meet-portia');
  const cardScripts = new Set([
    ...detail.accept.cards.map(card => card.script?.scriptName),
    ...detail.complete.cards.map(card => card.script?.scriptName),
  ].filter((name): name is string => name !== undefined));
  for (const event of [...detail.during.events, ...detail.afterComplete.events]) {
    if (event.script) assert.ok(!cardScripts.has(event.script.scriptName));
  }
});

test('完成台词状态区分缺失、NPC 对白、系统旁白、黑幕旁白、改写和尚未接入', () => {
  const npc = syntheticDetailFor(NPC_STATUS_QUEST);
  assert.equal(npc.texts.completeTextStatus, 'npc-dialogue');
  assert.equal(npc.texts.completeTextNote, '已作为 NPC 对白写入交付剧情');
  assert.deepEqual(textPartTexts(npc.texts.completeText), [npcStatusText]);

  const narration = syntheticDetailFor(NARRATION_STATUS_QUEST);
  assert.equal(narration.texts.completeTextStatus, 'narration');
  assert.equal(narration.texts.completeTextNote, '已作为系统旁白写入交付剧情');
  assert.deepEqual(textPartTexts(narration.texts.completeText), [narrationStatusText]);

  const screen = syntheticDetailFor(SCREEN_STATUS_QUEST);
  assert.equal(screen.texts.completeTextStatus, 'screen-narration');
  assert.equal(screen.texts.completeTextNote, '已作为黑幕旁白写入交付剧情');
  assert.deepEqual(textPartTexts(screen.texts.completeText), [screenStatusText]);

  const rewritten = syntheticDetailFor(REWRITTEN_STATUS_QUEST);
  assert.equal(rewritten.texts.completeTextStatus, 'rewritten');
  assert.equal(rewritten.texts.completeTextNote, '原文未逐字出现，交付剧情使用改写版');
  assert.deepEqual(textPartTexts(rewritten.texts.completeText), [rewrittenStatusText]);

  const notWired = syntheticDetailFor(NOT_WIRED_STATUS_QUEST);
  assert.equal(notWired.texts.completeTextStatus, 'not-wired');
  assert.equal(notWired.texts.completeTextNote, '尚未接入');
  assert.deepEqual(textPartTexts(notWired.texts.completeText), [notWiredStatusText]);

  const missing = syntheticDetailFor(MISSING_STATUS_QUEST);
  assert.equal(missing.texts.completeTextStatus, 'missing');
  assert.equal(missing.texts.completeTextNote, '没有登记完成台词');
  assert.deepEqual(missing.texts.completeText, []);
  assert.doesNotMatch(missing.texts.completeTextNote, /不会在运行时显示/);

  // 真实内容中迁移为 narration 的完成台词任务显示「已作为系统旁白写入交付剧情」
  const realNarration = detailFor('quest-32');
  assert.equal(realNarration.texts.completeTextStatus, 'narration');
  assert.equal(realNarration.texts.completeTextNote, '已作为系统旁白写入交付剧情');
});

test('全量 422 个任务缺口清零，且待交付与即时完成后事件口径正确', () => {
  assert.equal(workbench.total.quests, 422);
  assert.equal(workbench.total.main, 317);
  assert.equal(workbench.total.side, 105);
  assert.equal(workbench.total.withGaps, 0);
  assert.deepEqual(
    workbench.quests.filter(summary => summary.gaps.length > 0).map(summary => summary.id),
    [],
    '全部 422 个任务的工作台缺口应已清零',
  );
  const fusionQuestIds = [
    'quest-353', 'quest-354', 'quest-355', 'quest-356', 'quest-357', 'quest-358',
    'quest-362', 'quest-363', 'quest-364', 'quest-365', 'quest-366',
  ];
  for (const id of fusionQuestIds) {
    const fusionDetail = detailFor(id);
    const fusionOffer = fusionDetail.accept.cards.find(card => card.kind === 'offer-script');
    assert.ok(fusionOffer?.script, `${id} 应有专属接取脚本`);
    assert.ok(scriptTexts(fusionOffer.script.blocks).includes('融合器'), `${id} 接取对白应保留说话人「融合器」`);
  }

  // 任务若没有交付剧情且停在待交付，应报缺口
  const pendingDelivery = syntheticDetailFor(PENDING_DELIVERY_QUEST);
  assert.ok(pendingDelivery.gaps.some(gap => gap.includes('停在待交付')));

  // 单任务 post-complete-event 归入交付卡片、不重复出现在推进剧情中、不误报交付缺口，并计入 completeTextStatus
  const postTextDetail = syntheticDetailFor(POST_COMPLETE_TEXT_QUEST);
  assert.ok(
    !postTextDetail.gaps.some(gap => gap.includes('交付')),
    '已有即时完成后事件的任务不应误报交付缺口',
  );
  const postCards = postTextDetail.complete.cards.filter(card => card.kind === 'post-complete-event');
  assert.ok(postCards.length > 0);
  assert.ok(postCards.every(card => card.type === '完成后触发' && card.hasDedicatedDialogue && (card.script?.lineCount ?? 0) > 0));
  const postScripts = new Set(postCards.map(card => card.script?.scriptName).filter((name): name is string => name !== undefined));
  for (const event of [...postTextDetail.during.events, ...postTextDetail.afterComplete.events]) {
    if (event.script) {
      assert.ok(!postScripts.has(event.script.scriptName), `完成后事件 ${event.script.scriptName} 不应在途中或交付后剧情重复显示`);
    }
  }
  assert.equal(postTextDetail.texts.completeTextStatus, 'narration');
  assert.equal(postTextDetail.texts.completeTextNote, '已作为系统旁白写入交付剧情');

  // 多任务汇聚事件不会掩盖单个任务的交付对白缺口
  const multiGateDetail = syntheticDetailFor(POST_COMPLETE_MULTI_GATE_QUEST);
  assert.ok(
    multiGateDetail.gaps.some(gap => gap.includes('交付')),
    '多任务汇聚的 source:quest 事件不应掩盖单个任务的交付缺口',
  );
  assert.equal(multiGateDetail.complete.cards.some(card => card.kind === 'post-complete-event'), false);
});

test('剧本渲染保留旁白表现类型并映射为系统旁白、黑幕旁白与兜底旁白标签', () => {
  const narrationView = renderScript('complete:quest-32', campaign, workbench.names);
  const narrationBlock = narrationView.blocks.find((block): block is DialogueBlock => block.type === 'dialogue');
  assert.ok(narrationBlock);
  assert.equal(narrationBlock.presentation, 'narration');
  assert.equal(dialogueSpeakerLabel(narrationBlock), '系统旁白');

  const screenView = renderScript('event-0', campaign, workbench.names);
  const screenBlock = screenView.blocks.find((block): block is DialogueBlock => block.type === 'dialogue' && block.presentation === 'screen');
  assert.ok(screenBlock);
  assert.equal(dialogueSpeakerLabel(screenBlock), '黑幕旁白');

  assert.equal(dialogueSpeakerLabel({ speaker: '', presentation: undefined }), '旁白');
  assert.equal(dialogueSpeakerLabel({ speaker: '凯恩', presentation: undefined }), '凯恩');
});

test('缺口列表不再把完成台词算成缺口', () => {
  for (const summary of workbench.quests) {
    assert.ok(
      !summary.gaps.some(gap => gap.includes('完成台词')),
      `第 ${summary.order} 个任务「${summary.title}」仍把完成台词算成缺口`,
    );
  }
  for (const summary of syntheticWorkbench.quests) {
    assert.ok(
      !summary.gaps.some(gap => gap.includes('完成台词')),
      `合成任务「${summary.title}」仍把完成台词算成缺口`,
    );
  }
  const notWired = syntheticDetailFor(NOT_WIRED_STATUS_QUEST);
  assert.ok(notWired.gaps.every(gap => !gap.includes('完成台词')));
  assert.ok(notWired.summary.gaps.every(gap => !gap.includes('完成台词')));
});

test('displayed quest detail text never exposes internal ids', () => {
  for (const id of ['grafton-mission', 'meet-portia', 'quest-18', 'quest-37', 'quest-48', 'quest-78', 'quest-197']) {
    const detail = detailFor(id);
    const text = displayTexts(detail).join('\n');
    assert.doesNotMatch(text, FORBIDDEN_DISPLAY, `${id} 的展示文本出现了内部标识或未解析控制码`);
    assert.ok(!text.includes('grafton-mission'));
    assert.ok(!text.includes('shadow-camp'));
    assert.ok(!text.includes('story-guard-zone'));
  }
});

test('全量事件与掉落规则覆盖不变量：422 任务与 9 组世界剧情 100% 精确覆盖 859 条事件', () => {
  assert.equal(workbench.total.quests, 422);
  assert.equal(workbench.total.worldGroups, 9);
  assert.equal(workbench.total.worldEvents, 82);
  assert.equal(workbench.total.itemDropRules, 3);
  assert.equal(workbench.worldGroups.length, 9);
  assert.equal(campaign.events.length, 859);
  assert.equal((campaign.itemDropRules ?? []).length, 3);

  const questEventIds = new Set<string>();
  for (const quest of campaign.quests) {
    for (const id of quest.eventIds ?? []) questEventIds.add(id);
    for (const id of quest.storyEventIds ?? []) questEventIds.add(id);
  }
  assert.equal(questEventIds.size, 777, '422 条正式任务应覆盖 777 条独立事件');

  const worldEventIds = new Set<string>();
  let worldEventSlots = 0;
  for (const group of workbench.worldGroups) {
    const ids = workbench.index.worldGroupEvents.get(group.key) ?? [];
    const detail = worldDetailFor(group.key);
    assert.equal(group.eventCount, ids.length, `世界剧情组 ${group.key} 的 summary.eventCount 应与索引事件数一致`);
    assert.equal(detail.events.length, group.eventCount, `世界剧情组 ${group.key} 的详情事件数应与摘要一致`);
    assert.equal(detail.dropRules.length, group.dropRuleCount, `世界剧情组 ${group.key} 的掉落规则数应与摘要一致`);
    for (const id of ids) {
      assert.equal(worldEventIds.has(id), false, `世界事件 ${id} 在世界剧情组中重复出现`);
      assert.equal(questEventIds.has(id), false, `世界事件 ${id} 与正式任务事件跨界重叠`);
      worldEventIds.add(id);
      worldEventSlots++;
    }
  }
  assert.equal(worldEventSlots, 82);
  assert.equal(worldEventIds.size, 82);

  const allCampaignEventIds = new Set(campaign.events.map(event => event.id));
  const coveredEventIds = new Set([...questEventIds, ...worldEventIds]);
  const missingEvents = [...allCampaignEventIds].filter(id => !coveredEventIds.has(id));
  const unknownEvents = [...coveredEventIds].filter(id => !allCampaignEventIds.has(id));
  assert.deepEqual(missingEvents, [], '不应有未被任务或世界剧情组覆盖的 campaign.events');
  assert.deepEqual(unknownEvents, [], '覆盖集合不应出现 campaign.events 之外的事件');
  assert.equal(coveredEventIds.size, 859);

  // 全部 3 条 itemDropRules 必须全部落入 exile-doors，且 label 与 condition 互不相同
  for (const group of workbench.worldGroups) {
    const detail = worldDetailFor(group.key);
    if (group.key === 'exile-doors') {
      assert.equal(detail.dropRules.length, 3);
      assert.equal(new Set(detail.dropRules.map(rule => rule.label)).size, 3, 'exile-doors 掉落规则 label 应互不相同');
      assert.equal(new Set(detail.dropRules.map(rule => rule.condition)).size, 3, 'exile-doors 掉落规则 condition 应互不相同');
    } else {
      assert.equal(detail.dropRules.length, 0, `非流放之地世界组 ${group.key} 不应错误挂载钥匙掉落规则`);
    }
  }

  // 每个 QuestSummary.eventCount 与 detail.during.events.length + detail.afterComplete.events.length 精确相等
  for (const summary of workbench.quests) {
    const detail = buildQuestDetail(workbench, summary.order);
    assert.ok(detail);
    assert.equal(
      summary.eventCount,
      detail.during.events.length + detail.afterComplete.events.length,
      `第 ${summary.order} 个任务「${summary.title}」的 summary.eventCount 应等于途中与交付后事件数之和`,
    );
  }
});

test('零低信息退化不变量：全量任务、世界剧情组与 181 个剧情标记均无退化文案', () => {
  const forbiddenDegraded = [
    '这个剧情印记',
    '一个剧情印记',
    '世界状态符合要求',
    '场景物件发生了变化',
    '一段前置剧情',
    '某个选择',
  ];

  for (const summary of workbench.quests) {
    const detail = buildQuestDetail(workbench, summary.order);
    assert.ok(detail);
    const text = displayTexts(detail).join('\n');
    for (const phrase of forbiddenDegraded) {
      assert.equal(
        text.includes(phrase),
        false,
        `第 ${summary.order} 个任务「${summary.title}」出现了退化文案「${phrase}」`,
      );
    }
    for (const event of [...detail.during.events, ...detail.afterComplete.events]) {
      assert.notEqual(event.triggerLabel, '战斗中触发', `任务「${summary.title}」存在退化 triggerLabel「战斗中触发」`);
      assert.notEqual(event.eventLabel, '战斗中触发', `任务「${summary.title}」存在退化 eventLabel「战斗中触发」`);
    }
  }

  for (const group of workbench.worldGroups) {
    const detail = worldDetailFor(group.key);
    const text = worldDisplayTexts(detail).join('\n');
    for (const phrase of forbiddenDegraded) {
      assert.equal(
        text.includes(phrase),
        false,
        `世界剧情组「${group.title}」出现了退化文案「${phrase}」`,
      );
    }
    for (const event of detail.events) {
      assert.notEqual(event.triggerLabel, '战斗中触发', `世界组「${group.title}」存在退化 triggerLabel「战斗中触发」`);
      assert.notEqual(event.eventLabel, '战斗中触发', `世界组「${group.title}」存在退化 eventLabel「战斗中触发」`);
    }
  }

  // 直接巡检全部 source === 'battle' 事件的触发文案与事件名
  const battleEvents = campaign.events.filter(event => event.source === 'battle');
  assert.ok(battleEvents.length > 0);
  for (const event of battleEvents) {
    const trigger = eventTriggerText(event, workbench.names);
    const label = eventLabelFor(workbench.names, event.id);
    assert.notEqual(trigger.label, '战斗中触发', `战斗事件 ${event.id} 的 triggerLabel 不得退化为「战斗中触发」`);
    assert.notEqual(label, '战斗中触发', `战斗事件 ${event.id} 的 eventLabel 不得退化为「战斗中触发」`);
  }

  // 全仓 181 个 flag 均在 NameBook.flags 中有非空唯一中文名（无回退、无 ASCII slug）
  const allFlags = collectAllCampaignFlags(campaign);
  assert.equal(allFlags.size, 181);
  assert.equal(Object.keys(workbench.names.flags).length, 181);
  const seenLabels = new Map<string, string>();
  for (const flag of allFlags) {
    const label = workbench.names.flags[flag];
    assert.ok(typeof label === 'string' && label.trim().length > 0, `flag ${flag} 缺少中文名`);
    assert.match(label, /[\u4e00-\u9fff]/, `flag ${flag} 的名称「${label}」应包含中文`);
    assert.doesNotMatch(label, /[A-Za-z]|story:/, `flag ${flag} 的名称「${label}」不得含 ASCII slug`);
    assert.notEqual(label, '剧情状态', `flag ${flag} 不得回退为「剧情状态」`);
    assert.equal(label.endsWith('剧情状态'), false, `flag ${flag} 的名称「${label}」不得回退为通用剧情状态`);
    assert.equal(
      seenLabels.has(label),
      false,
      `flag ${flag} 与 ${seenLabels.get(label)} 复用了相同名称「${label}」`,
    );
    seenLabels.set(label, flag);
  }
});

test('全量任务与世界剧情组（含掉落规则）的展示文本都不出现内部 id 或未解析控制码', () => {
  assert.equal(workbench.quests.length, 422);
  for (const summary of workbench.quests) {
    const detail = buildQuestDetail(workbench, summary.order);
    assert.ok(detail);
    const text = displayTexts(detail).join('\n');
    assert.doesNotMatch(text, FORBIDDEN_DISPLAY, `第 ${summary.order} 个任务「${summary.title}」的展示文本出现了内部标识或控制码`);
    const listText = [
      summary.title, summary.groupTitle, summary.kindLabel, summary.acceptType,
      summary.deliveryType, summary.giverName, summary.deliveryName,
    ].join('\n');
    assert.doesNotMatch(listText, FORBIDDEN_DISPLAY, `第 ${summary.order} 个任务的列表文本出现了内部标识或控制码`);
  }

  assert.equal(workbench.worldGroups.length, 9);
  for (const group of workbench.worldGroups) {
    const detail = worldDetailFor(group.key);
    const text = worldDisplayTexts(detail).join('\n');
    assert.doesNotMatch(text, FORBIDDEN_DISPLAY, `世界剧情组「${group.title}」的展示文本出现了内部标识或控制码`);
    const listText = [group.title, group.subtitle, ...group.maps].join('\n');
    assert.doesNotMatch(listText, FORBIDDEN_DISPLAY, `世界剧情组「${group.title}」的列表文本出现了内部标识或控制码`);
  }

  // 确认片尾职员表 event-559 的原版英文字面量完整保留，且未被控制码正则误伤
  const epilogueText = worldDisplayTexts(worldDetailFor('epilogue')).join('\n');
  assert.ok(epilogueText.includes('scenario&Game Design'));
  assert.doesNotMatch(epilogueText, FORBIDDEN_DISPLAY);
});

test('刺杀盗贼团首领：4 个地下开关按 #1..#4 消歧且均排在盗贼之门之前', () => {
  const detail = detailFor('quest-78');
  const during = detail.during.events;
  const gateIndex = during.findIndex(event => event.script?.scriptName === 'event-124');
  assert.ok(gateIndex >= 0, '应包含 event-124（盗贼之门）');

  const gate = during[gateIndex];
  assert.match(gate.triggerLabel, /盗贼之门/);

  for (let seq = 1; seq <= 4; seq++) {
    const switchIndex = during.findIndex(event => event.script?.scriptName === `event-bandit-switch-${seq}`);
    assert.ok(switchIndex >= 0, `应包含开关事件 event-bandit-switch-${seq}`);
    assert.ok(switchIndex < gateIndex, `开关 #${seq} 应排在盗贼之门之前`);
    assert.equal(during[switchIndex].triggerLabel, `在「红帽盗贼团山寨地下」与「开关」交互 #${seq}`);
    assert.ok(
      (gate.condition ?? '').includes(`红帽盗贼团山寨地下开关 #${seq} 已开启`),
      `event-124 条件应包含具名开关状态 #${seq}`,
    );
  }
});

test('最后的封印：4 间封印室战后事件带方位地图名，汇聚事件在战后与中心祭坛之间', () => {
  const detail = detailFor('quest-340');
  const during = detail.during.events;
  const expectedRooms: readonly [string, string][] = [
    ['event-396', '封印之屋东部'],
    ['event-397', '封印之屋南部'],
    ['event-398', '封印之屋西部'],
    ['event-399', '封印之屋北部'],
  ];

  const convergeIndex = during.findIndex(event => event.script?.scriptName === 'event-400');
  const centerIndex = during.findIndex(event => event.script?.scriptName === 'event-401');
  assert.ok(convergeIndex >= 0, '应包含汇聚事件 event-400');
  assert.ok(centerIndex > convergeIndex, 'event-400 应排在 event-401 之前');

  for (const [scriptName, mapName] of expectedRooms) {
    const roomIndex = during.findIndex(event => event.script?.scriptName === scriptName);
    assert.ok(roomIndex >= 0, `应包含封印室战后事件 ${scriptName}`);
    assert.ok(roomIndex < convergeIndex, `${scriptName} 应排在 event-400 之前`);
    assert.ok(during[roomIndex].triggerLabel.includes(mapName), `${scriptName} 触发文案应包含「${mapName}」`);
    assert.ok(during[roomIndex].eventLabel.includes(mapName), `${scriptName} 事件名应包含「${mapName}」`);
  }

  const event400 = during[convergeIndex];
  assert.ok(event400.script);
  const mapBranches = branchConditions(event400.script.blocks).filter(cond => cond.startsWith('身处「封印之屋'));
  assert.deepEqual(mapBranches, ['身处「封印之屋北部」', '身处「封印之屋南部」', '身处「封印之屋西部」']);
});

test('村长之家地下室：4 座雕像谜题状态互不相同且陷阱命令渲染为可读文案', () => {
  const detail = detailFor('quest-331');
  const event430 = detail.during.events.find(event => event.script?.scriptName === 'event-430');
  assert.ok(event430?.condition);
  const statueLabels = [
    '村长之家地下室白熊雕像谜题已解开',
    '村长之家地下室黑熊雕像谜题已解开',
    '村长之家地下室赫熊雕像谜题已解开',
    '村长之家地下室红熊雕像谜题已解开',
  ];
  assert.equal(new Set(statueLabels).size, 4);
  for (const statue of statueLabels) {
    assert.ok(event430.condition.includes(statue), `event-430 条件应包含「${statue}」`);
  }

  const event431 = detail.during.events.find(event => event.script?.scriptName === 'event-431');
  assert.ok(event431?.script);
  assert.ok(scriptTexts(event431.script.blocks).includes('触发剧情陷阱效果'));
});

test('世界剧情组回归：终局演出、流放之地封门与钥匙掉落、凯恩的记忆最终层', () => {
  // epilogue：3 条，精确时间线 event-412 → event-413 → event-559
  const epilogue = worldDetailFor('epilogue');
  assert.equal(epilogue.events.length, 3);
  assert.deepEqual(
    epilogue.events.map(event => event.script?.scriptName),
    ['event-412', 'event-413', 'event-559'],
  );

  // exile-doors：8 条事件 + 3 条钥匙掉落规则，3 扇门与 3 个开关均 #1..#3 消歧
  const exileDoors = worldDetailFor('exile-doors');
  assert.equal(exileDoors.events.length, 8);
  assert.equal(exileDoors.dropRules.length, 3);
  for (let seq = 1; seq <= 3; seq++) {
    const door = exileDoors.events.find(event => event.script?.scriptName === `event-${549 + seq}`);
    assert.ok(door);
    assert.equal(door.triggerLabel, `在「流放之地6」与「紧闭着的门」交互 #${seq}`);

    const switchEvent = exileDoors.events.find(event => event.script?.scriptName === `event-${553 + seq}`);
    assert.ok(switchEvent);
    assert.equal(switchEvent.triggerLabel, `在「流放之地7」与「未知的开关」交互 #${seq}`);

    const rule = exileDoors.dropRules[seq - 1];
    assert.equal(rule.itemName, '钥匙');
    assert.ok(rule.label.includes(`#${seq}`), `钥匙掉落规则 ${seq} 标题应带消歧编号 #${seq}`);
    assert.ok(rule.condition.includes(`#${seq}`), `钥匙掉落规则 ${seq} 条件应带消歧编号 #${seq}`);
  }

  // memory-5：8 条事件均带 repeat: true，且覆盖卓拉德 / 费罗赛普妮 / 黑暗的影子
  const memory5 = worldDetailFor('memory-5');
  assert.equal(memory5.events.length, 8);
  assert.equal(memory5.summary.repeatCount, 8);
  assert.ok(memory5.events.every(event => event.repeat === true));
  const memory5Text = worldDisplayTexts(memory5).join('\n');
  for (const boss of ['卓拉德', '费罗赛普妮', '黑暗的影子']) {
    assert.ok(memory5Text.includes(boss), `凯恩的记忆最终层应包含首领「${boss}」`);
  }

  // memory-1..memory-5：全部 5 层中艾丽尼娅交互均排在拒绝出发选择之前
  const memoryNearChoicePairs: readonly [string, string, string][] = [
    ['memory-1', 'event-479', 'event-478'],
    ['memory-2', 'event-489', 'event-481'],
    ['memory-3', 'event-507', 'event-506'],
    ['memory-4', 'event-526', 'event-525'],
    ['memory-5', 'event-544', 'event-538'],
  ];
  for (const [groupKey, nearScript, choiceScript] of memoryNearChoicePairs) {
    const group = worldDetailFor(groupKey);
    const nearIndex = group.events.findIndex(event => event.script?.scriptName === nearScript);
    const choiceIndex = group.events.findIndex(event => event.script?.scriptName === choiceScript);
    assert.ok(nearIndex >= 0, `${groupKey} 应包含艾丽尼娅交互事件 ${nearScript}`);
    assert.ok(choiceIndex >= 0, `${groupKey} 应包含拒绝出发选择事件 ${choiceScript}`);
    assert.ok(nearIndex < choiceIndex, `${groupKey} 中 ${nearScript} 应排在 ${choiceScript} 之前`);
    assert.match(group.events[nearIndex].triggerLabel, /艾丽尼娅/);
    assert.equal(group.events[choiceIndex].triggerType, '选择触发');
  }

  // memory-hub：event-445 排第一，6 扇记忆之门按推进层序依次编号 #1..#6
  const memoryHub = worldDetailFor('memory-hub');
  assert.equal(memoryHub.events[0]?.script?.scriptName, 'event-445');
  const expectedDoors = ['event-560', 'event-480', 'event-488', 'event-508', 'event-527', 'event-543'];
  let prevDoorIndex = 0;
  for (let i = 0; i < expectedDoors.length; i++) {
    const scriptName = expectedDoors[i];
    const doorIndex = memoryHub.events.findIndex(event => event.script?.scriptName === scriptName);
    assert.ok(doorIndex > prevDoorIndex, `memory-hub 中记忆之门 ${scriptName} 应排在前一扇门之后`);
    assert.equal(memoryHub.events[doorIndex].triggerLabel, `在「帝国首都」与「记忆之门」交互 #${i + 1}`);
    prevDoorIndex = doorIndex;
  }
});

test('交付后事件归属、条件消歧、waiting 依赖与命令写入选择文案防回归', () => {
  // P1-1 + P2-2：quest-210 的 event-247 归入 afterComplete，event-245 条件清晰区分开关 #1 与开关 #2
  const q210 = detailFor('quest-210');
  const q210DuringNames = q210.during.events.map(event => event.script?.scriptName);
  const q210AfterNames = q210.afterComplete.events.map(event => event.script?.scriptName);
  assert.equal(q210DuringNames.includes('event-247'), false, 'quest-210 的 event-247 不应在 during');
  assert.ok(q210AfterNames.includes('event-247'), 'quest-210 的 event-247 应在 afterComplete');
  const event245 = q210.during.events.find(event => event.script?.scriptName === 'event-245');
  assert.ok(event245?.condition);
  assert.ok(event245.condition.includes('开关 #1'), 'event-245 条件应区分「开关 #1」');
  assert.ok(event245.condition.includes('开关 #2'), 'event-245 条件应区分「开关 #2」');

  // P1-1：quest-219 的 6 条交付后事件全部归入 afterComplete
  const q219 = detailFor('quest-219');
  const q219DuringNames = q219.during.events.map(event => event.script?.scriptName);
  const q219AfterNames = q219.afterComplete.events.map(event => event.script?.scriptName);
  for (const eventId of ['event-257', 'event-259', 'event-258', 'event-260', 'event-261', 'event-267']) {
    assert.equal(q219DuringNames.includes(eventId), false, `quest-219 的 ${eventId} 不应在 during`);
    assert.ok(q219AfterNames.includes(eventId), `quest-219 的 ${eventId} 应在 afterComplete`);
  }

  // P1-1：quest-339 的 event-389 归入 afterComplete
  const q339 = detailFor('quest-339');
  assert.equal(q339.during.events.some(event => event.script?.scriptName === 'event-389'), false);
  assert.ok(q339.afterComplete.events.some(event => event.script?.scriptName === 'event-389'));

  // P1-2：quest-59 的 event-80 依赖 event-72 waiting/completed，event-72 应排在 event-80 之前
  const q59 = detailFor('quest-59');
  const q59DuringNames = q59.during.events.map(event => event.script?.scriptName);
  const e72Index = q59DuringNames.indexOf('event-72');
  const e80Index = q59DuringNames.indexOf('event-80');
  assert.ok(e72Index >= 0, 'quest-59 during 应包含 event-72');
  assert.ok(e80Index > e72Index, 'quest-59 中 event-72 应排在 event-80 之前');

  // P2-1：quest-471 交付剧本分支显示具体中文选项文案，不退化为「某个选择」
  const q471 = detailFor('quest-471');
  const q471Complete = q471.complete.cards.find(card => card.script?.scriptName === 'complete:quest-471');
  assert.ok(q471Complete?.script);
  const q471Branches = branchConditions(q471Complete.script.blocks);
  assert.ok(q471Branches.includes('选择「顺着她的话，点头」'));
  assert.ok(q471Branches.every(cond => !cond.includes('某个选择')));
});

test('sortEventsChronologically 遇到环依赖时安全退出、不丢事件且保持确定性顺序', () => {
  const emptyScript = (id: string): StoryScript => ({
    owner: { kind: 'event', event: id },
    entry: 'n1',
    nodes: [{ id: 'n1', presentation: [], commands: [], exit: { type: 'end' } }],
  });
  const makeEvent = (id: string, dep?: string): StoryEvent => ({
    id,
    source: 'event',
    script: id,
    questIds: [],
    storyQuestIds: [],
    ...(dep ? { condition: { type: 'event', event: dep, status: 'completed' } } : {}),
  } as StoryEvent);

  // event-5 (前置) -> 3 节点环 (event-10 -> event-20 -> event-30 -> event-10，加自环校验) -> event-40 (后置)
  const syntheticEvents: StoryEvent[] = [
    makeEvent('event-5'),
    {
      id: 'event-10',
      source: 'event',
      script: 'event-10',
      questIds: [],
      storyQuestIds: [],
      condition: {
        type: 'all',
        conditions: [
          { type: 'event', event: 'event-5', status: 'completed' },
          { type: 'event', event: 'event-30', status: 'completed' },
          { type: 'event', event: 'event-10', status: 'completed' },
        ],
      },
    } as StoryEvent,
    makeEvent('event-20', 'event-10'),
    makeEvent('event-30', 'event-20'),
    makeEvent('event-40', 'event-30'),
  ];
  const scripts: Record<string, StoryScript> = {};
  for (const event of syntheticEvents) scripts[event.id] = emptyScript(event.id);

  const syntheticSortCampaign = { ...campaign, events: syntheticEvents, scripts };
  const eventById = new Map(syntheticEvents.map(event => [event.id, event]));
  const index = { campaign: syntheticSortCampaign, eventById };

  const orderA = sortEventsChronologically(
    ['event-40', 'event-30', 'event-20', 'event-10', 'event-5'],
    index,
  );
  const orderB = sortEventsChronologically(
    ['event-20', 'event-5', 'event-40', 'event-10', 'event-30'],
    index,
  );

  assert.deepEqual(orderA, ['event-5', 'event-10', 'event-20', 'event-30', 'event-40']);
  assert.deepEqual(orderB, orderA, '不同输入排列遇到环依赖时应输出完全相同的确定性顺序');
});

test('renderScript 识别菱形汇合并折叠纯防重弹窗的任务守卫分支', () => {
  const collectBranchConditions = (blocks: readonly ScriptBlock[]): string[] => {
    const out: string[] = [];
    for (const block of blocks) {
      if (block.type === 'branch') {
        out.push(block.condition);
        out.push(...collectBranchConditions(block.then));
        out.push(...collectBranchConditions(block.otherwise));
      } else if (block.type === 'choice') {
        for (const option of block.options) out.push(...collectBranchConditions(option.lines));
      }
    }
    return out;
  };

  const q80 = detailFor('quest-80');
  const acceptScript = q80.accept.cards.find(card => card.script?.scriptName === 'event-138')?.script;
  assert.ok(acceptScript);
  assert.deepEqual(collectBranchConditions(acceptScript.blocks), [
    '已达成「贝恩的大豪宅谈判已完成」',
    '持有至少 3银',
  ]);
  assert.ok(scriptTexts(acceptScript.blocks).some(text => text.includes('接取任务「潜入警卫哨所」')));

  const completeScript = q80.complete.cards.find(card => card.script?.scriptName === 'event-141')?.script;
  assert.ok(completeScript);
  assert.deepEqual(collectBranchConditions(completeScript.blocks), [
    '已达成「处决红帽盗贼团头领」',
  ]);
  assert.ok(scriptTexts(completeScript.blocks).some(text => text.includes('完成任务「潜入警卫哨所」')));
  assert.ok(scriptTexts(completeScript.blocks).some(text => text.includes('接取任务「救出圣女」')));
});
