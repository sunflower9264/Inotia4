import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { BattleCatalog } from '../src/domain/battle.ts';
import type { Campaign } from '../src/domain/campaign.ts';
import type { WorldIndex } from '../src/domain/content.ts';
import type { ItemCatalog } from '../src/domain/items.ts';
import type { QuestTextPart } from '../src/domain/quest-text.ts';
import {
  buildQuestDetail,
  buildQuestWorkbench,
  type QuestDetail,
  type QuestWorkbench,
} from '../tools/warrior-viewer/quest-model.ts';
import type { ScriptBlock, ScriptView } from '../tools/warrior-viewer/quest-script.ts';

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

function displayTexts(detail: QuestDetail): string[] {
  const texts: string[] = [
    detail.header.title,
    detail.header.groupTitle,
    detail.header.kindLabel,
    detail.header.journalText,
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
    detail.texts.journalNote ?? '',
    ...detail.summary.gaps,
    ...detail.relations.previous.map(link => link.title),
    ...detail.relations.next.map(link => link.title),
    ...detail.relations.group.map(link => link.title),
  ];
  for (const card of [...detail.accept.cards, ...detail.complete.cards]) {
    texts.push(card.type, card.label, card.detail ?? '', card.condition ?? '');
    texts.push(...scriptViewTexts(card.script));
  }
  for (const event of [...detail.progress.events, ...detail.storyScenes]) {
    texts.push(event.eventLabel, event.triggerType, event.triggerLabel, event.condition ?? '');
    texts.push(...scriptViewTexts(event.script));
  }
  return texts;
}

test('workbench follows campaign quest order and has no prerequisite direction issues', () => {
  assert.equal(workbench.total.quests, campaign.quests.length);
  assert.deepEqual(workbench.quests.map(quest => quest.id), campaign.quests.map(quest => quest.id));
  assert.deepEqual(workbench.quests.map(quest => quest.title), campaign.quests.map(quest => quest.title));
  assert.deepEqual(workbench.quests.map(quest => quest.order), campaign.quests.map((_, index) => index + 1));
  assert.deepEqual(workbench.orderIssues, []);
  assert.equal(workbench.total.orderIssues, 0);
});

test('格里普顿伯爵 is accepted by stepping into a story region and uses a plain delivery fallback', () => {
  const detail = detailFor('grafton-mission');
  const accept = detail.accept.cards[0];
  assert.equal(accept.type, '区域触发');
  assert.match(accept.label, /剧情区域/);
  assert.ok(detail.complete.cards.length > 0);
  const delivery = detail.complete.cards[0];
  assert.equal(delivery.kind, 'delivery-fallback');
  assert.equal(delivery.hasDedicatedDialogue, false);
  assert.match(delivery.detail ?? '', /没有专属交付对白/);
});

test('去找费罗赛普妮 is auto-accepted after a prerequisite quest completion and names that quest', () => {
  const detail = detailFor('meet-portia');
  const accept = detail.accept.cards.find(card => card.kind === 'event');
  assert.ok(accept);
  assert.equal(accept.type, '剧情触发');
  assert.match(accept.condition ?? '', /完成「黑暗教团教主的差事」/);
});

test('坤特的狼狗 shows a fallback conversation with the named guard and no dedicated offer dialogue', () => {
  const detail = detailFor('quest-18');
  const accept = detail.accept.cards[0];
  assert.equal(accept.kind, 'giver-fallback');
  assert.match(accept.label, /警卫兵 坤特/);
  assert.equal(accept.hasDedicatedDialogue, false);
  assert.match(accept.detail ?? '', /没有专属接取对白/);
});

test('瞎眼的鲸肯 offer script contains a choice, a branch and a direct settlement branch', () => {
  const detail = detailFor('quest-37');
  const offer = detail.accept.cards.find(card => card.script);
  assert.ok(offer?.script);
  const types = scriptTypes(offer.script.blocks);
  assert.ok(types.has('choice'));
  assert.ok(types.has('branch'));
  assert.ok(types.has('effect'));
  const effects = scriptTexts(offer.script.blocks);
  assert.ok(effects.some(text => text.includes('完成任务「瞎眼的鲸肯」')));
  assert.ok(detail.complete.cards.some(card => card.script && card.script.lineCount > 0));
});

test('完成其他任务后自动接取时按前置任务显示，不冒充发布人对话', () => {
  const detail = detailFor('quest-95');
  const fromComplete = detail.accept.cards.find(card => card.script?.scriptName === 'complete:quest-93');
  assert.ok(fromComplete);
  assert.match(fromComplete.label, /完成「贝恩的暴行」后自动接取/);
});

test('确认门任务不额外显示发布人通用接取', () => {
  const detail = detailFor('quest-164');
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
  const detail = detailFor('quest-37');
  const offer = detail.accept.cards.find(card => card.script);
  assert.ok(offer?.script);
  assert.ok(scriptTexts(offer.script.blocks).includes('记录一次选择'));
});

test('接取和交付事件不会在推进剧情里重复出现', () => {
  const detail = detailFor('meet-portia');
  const acceptScripts = new Set(
    detail.accept.cards.map(card => card.script?.scriptName).filter((name): name is string => name !== undefined),
  );
  for (const event of detail.progress.events) {
    if (event.script) assert.ok(!acceptScripts.has(event.script.scriptName));
  }
});

test('displayed quest detail text never exposes internal ids', () => {
  const forbidden = /(?:quest|event|npc|enemy|native-group)-/;
  for (const id of ['grafton-mission', 'meet-portia', 'quest-18', 'quest-37']) {
    const detail = detailFor(id);
    const text = displayTexts(detail).join('\n');
    assert.doesNotMatch(text, forbidden, `${id} 的展示文本出现了内部标识`);
    assert.ok(!text.includes('grafton-mission'));
    assert.ok(!text.includes('shadow-camp'));
    assert.ok(!text.includes('story-guard-zone'));
  }
});

test('全部任务的详情展示文本都不出现内部 id', () => {
  const forbidden = /(?:quest|event|npc|enemy|native-group)-/;
  for (const summary of workbench.quests) {
    const detail = buildQuestDetail(workbench, summary.order);
    assert.ok(detail);
    const text = displayTexts(detail).join('\n');
    assert.doesNotMatch(text, forbidden, `第 ${summary.order} 个任务「${summary.title}」的展示文本出现了内部标识`);
  }
});
