import type { BattleCatalog } from '../../src/domain/battle.ts';
import type { Campaign } from '../../src/domain/campaign.ts';
import type { WorldIndex } from '../../src/domain/content.ts';
import type { ItemCatalog } from '../../src/domain/items.ts';
import type { QuestTextPart } from '../../src/domain/quest-text.ts';
import {
  buildQuestDetail, buildQuestWorkbench, buildWorldStoryDetail,
  type ItemDropRuleView, type ProgressEventView, type QuestDetail, type QuestSummary,
  type QuestWorkbench, type TriggerCard, type WorldStoryGroupDetail, type WorldStoryGroupSummary,
} from './quest-model.ts';
import { dialogueSpeakerLabel, type DialogueBlock, type ScriptBlock } from './quest-script.ts';

type QuestFilter = 'all' | 'main' | 'side' | 'world';

type Selection =
  | { kind: 'quest'; order: number }
  | { kind: 'world'; key: string };

type HistoryMode = 'push' | 'replace' | 'none';

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`页面控件缺失：${id}`);
  return found as T;
}

function create<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const item = document.createElement(tag);
  if (className) item.className = className;
  if (text !== undefined) item.textContent = text;
  return item;
}

async function readJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`读取失败 ${response.status}：${url}`);
  return response.json() as Promise<T>;
}

let workbench: QuestWorkbench | undefined;
let selected: Selection = { kind: 'quest', order: 1 };
let filter: QuestFilter = 'all';
let query = '';

const statusElement = element('status');
const listElement = element('quest-list');
const listSummary = element('list-summary');
const detailElement = element('quest-detail');
const searchInput = element<HTMLInputElement>('quest-search');
const filterButtons = [...element('quest-filters').querySelectorAll<HTMLButtonElement>('button')];

function setStatus(text: string, error = false): void {
  statusElement.textContent = text;
  statusElement.classList.toggle('error', error);
}

function selectionFromHash(): Selection | undefined {
  if (!workbench) return undefined;
  const raw = window.location.hash.replace(/^#/, '');
  if (!raw) return undefined;
  if (raw.startsWith('world-')) {
    const key = raw.slice('world-'.length);
    if (workbench.worldGroups.some(group => group.key === key)) {
      return { kind: 'world', key };
    }
    return undefined;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > workbench.quests.length) return undefined;
  return { kind: 'quest', order: value };
}

function matchesSearch(searchText: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return searchText.toLowerCase().includes(needle);
}

function visibleQuests(): QuestSummary[] {
  if (!workbench || filter === 'world') return [];
  return workbench.quests.filter(summary =>
    (filter === 'all' || summary.kind === filter)
    && matchesSearch(summary.searchText));
}

function visibleWorldGroups(): WorldStoryGroupSummary[] {
  if (!workbench) return [];
  return workbench.worldGroups.filter(summary => matchesSearch(summary.searchText));
}

function markActiveRow(): void {
  for (const row of listElement.querySelectorAll<HTMLButtonElement>('.quest-row')) {
    const active = selected.kind === 'quest'
      ? row.dataset.order !== undefined && Number(row.dataset.order) === selected.order
      : row.dataset.worldKey !== undefined && row.dataset.worldKey === selected.key;
    row.setAttribute('aria-current', String(active));
  }
}

function questRow(summary: QuestSummary): HTMLButtonElement {
  const row = create('button', 'quest-row');
  row.type = 'button';
  row.dataset.order = String(summary.order);
  row.append(create('span', 'quest-row-order', String(summary.order)));
  const body = create('span', 'quest-row-body');
  body.append(create('strong', 'quest-row-title', summary.title));
  const subtitle = create('span', 'quest-row-subtitle');
  subtitle.append(create('span', 'badge muted', summary.kindLabel));
  subtitle.append(create('span', undefined, summary.groupTitle));
  body.append(subtitle);
  row.append(body);
  const meta = create('span', 'quest-row-meta');
  meta.append(create('span', undefined, `接取：${summary.acceptType}`));
  meta.append(create('span', undefined, `交付：${summary.deliveryType}`));
  if (summary.eventCount > 0) meta.append(create('span', undefined, `事件 ${summary.eventCount} 段`));
  meta.append(create('span', undefined, `对白 ${summary.dialogueLines} 行 · 舞台 ${summary.stageCount}`));
  row.append(meta);
  row.append(create(
    'span',
    summary.gaps.length ? 'quest-gap' : 'quest-gap complete',
    summary.gaps.length ? `缺口 ${summary.gaps.length}` : '完整',
  ));
  row.addEventListener('click', () => selectOrder(summary.order));
  return row;
}

function worldGroupRow(summary: WorldStoryGroupSummary): HTMLButtonElement {
  const row = create('button', 'quest-row world-row');
  row.type = 'button';
  row.dataset.worldKey = summary.key;
  row.append(create('span', 'quest-row-order', `世${summary.order}`));
  const body = create('span', 'quest-row-body');
  body.append(create('strong', 'quest-row-title', summary.title));
  const subtitle = create('span', 'quest-row-subtitle');
  subtitle.append(create('span', 'badge world', '世界剧情'));
  const mapsText = summary.maps.length
    ? `${summary.maps.slice(0, 3).join('、')}${summary.maps.length > 3 ? ` 等 ${summary.maps.length} 图` : ''}`
    : summary.subtitle;
  subtitle.append(create('span', undefined, mapsText));
  body.append(subtitle);
  row.append(body);
  const meta = create('span', 'quest-row-meta');
  meta.append(create('span', undefined, `事件 ${summary.eventCount} 条 · 对白 ${summary.dialogueLines} 行`));
  if (summary.dropRuleCount > 0) meta.append(create('span', undefined, `掉落规则 ${summary.dropRuleCount} 条`));
  row.append(meta);
  row.append(create('span', 'quest-gap complete', `${summary.eventCount} 条`));
  row.addEventListener('click', () => selectWorldGroup(summary.key));
  return row;
}

function renderList(): void {
  if (!workbench) return;
  if (filter === 'world') {
    const visibleWorlds = visibleWorldGroups();
    const matchedEvents = visibleWorlds.reduce((sum, group) => sum + group.eventCount, 0);
    listElement.replaceChildren(...visibleWorlds.map(worldGroupRow));
    listSummary.textContent = workbench.worldGroups.length === 0
      ? '当前内容包没有世界剧情事件'
      : `显示 ${visibleWorlds.length} / ${workbench.worldGroups.length} 组世界剧情（共 ${matchedEvents} 条事件）`;
    markActiveRow();
    return;
  }

  const visible = visibleQuests();
  const hasQuery = query.trim().length > 0;
  const matchedWorlds = filter === 'all' && hasQuery ? visibleWorldGroups() : [];
  const items: HTMLElement[] = visible.map(questRow);
  if (matchedWorlds.length > 0) {
    items.push(create('div', 'quest-list-divider', `世界剧情 · ${matchedWorlds.length} 组`));
    items.push(...matchedWorlds.map(worldGroupRow));
    listSummary.textContent = `显示 ${visible.length} / ${workbench.quests.length} 个任务 · 世界剧情 ${matchedWorlds.length} 组`;
  } else {
    listSummary.textContent = `显示 ${visible.length} / ${workbench.quests.length} 个任务`;
  }
  listElement.replaceChildren(...items);
  markActiveRow();
}

function overviewItem(label: string, value: string | readonly string[]): HTMLElement {
  const item = create('div', 'overview-item');
  item.append(create('dt', undefined, label));
  const dd = create('dd');
  if (typeof value === 'string') {
    dd.textContent = value;
  } else {
    const list = create('ul', 'overview-list');
    for (const entry of value) list.append(create('li', undefined, entry));
    dd.append(list);
  }
  item.append(dd);
  return item;
}

function appendTextParts(parent: HTMLElement, parts: readonly QuestTextPart[]): void {
  for (const part of parts) {
    if ('break' in part) {
      parent.append(create('br'));
    } else {
      parent.append(create('span', `tone-${part.tone}`, part.text));
    }
  }
}

function detailSection(title: string, hint?: string): HTMLElement {
  const section = create('section', 'detail-section');
  const heading = create('div', 'detail-section-head');
  heading.append(create('h2', undefined, title));
  if (hint) heading.append(create('span', 'detail-section-hint', hint));
  section.append(heading);
  return section;
}

const LIGHT_BACKGROUND_COLORS: Readonly<Record<string, string>> = {
  '#ffffff': 'inherit',
  '#00ff00': '#1c7a1c',
  '#4eff00': '#2f7a00',
  '#00b4ff': '#0a6f9e',
  '#7878ff': '#5050c8',
  '#fcff00': '#8a7c00',
  '#ff6c00': '#b34a00',
  '#ff00c0': '#a00078',
  '#9c00ff': '#6d00b8',
  '#808080': '#6a6a6a',
  '#bd9e6b': '#7a6236',
  '#ff0000': '#bf0000',
};

function appendDialogue(parent: HTMLElement, block: DialogueBlock): void {
  const line = create('p', 'script-dialogue');
  const isNarration = block.presentation === 'narration' || block.presentation === 'screen' || !block.speaker.trim();
  line.append(create('span', isNarration ? 'script-speaker narration' : 'script-speaker', dialogueSpeakerLabel(block)));
  const body = create('span', 'script-line');
  for (const run of block.runs) {
    const span = create('span', undefined, run.text);
    const color = LIGHT_BACKGROUND_COLORS[run.color.toLowerCase()] ?? run.color;
    if (color !== 'inherit') span.style.color = color;
    body.append(span);
  }
  line.append(body);
  parent.append(line);
}

function appendScriptBlocks(parent: HTMLElement, blocks: readonly ScriptBlock[]): void {
  for (const block of blocks) {
    if (block.type === 'dialogue') {
      appendDialogue(parent, block);
    } else if (block.type === 'direction') {
      const line = create('p', 'script-direction');
      line.append(create('span', 'script-tag', block.label));
      line.append(create('span', undefined, block.text));
      parent.append(line);
    } else if (block.type === 'choice') {
      const wrap = create('div', 'script-choice');
      wrap.append(create('p', 'script-choice-prompt', `选择：${block.prompt}`));
      if (block.description) wrap.append(create('p', 'script-choice-description', block.description));
      const list = create('ul', 'script-choice-options');
      for (const option of block.options) {
        const item = create('li');
        item.append(create('strong', undefined, option.label));
        if (option.lines.length) appendScriptBlocks(item, option.lines);
        list.append(item);
      }
      wrap.append(list);
      parent.append(wrap);
    } else if (block.type === 'branch') {
      const wrap = create('div', 'script-branch');
      const label = block.kind === 'won' || block.kind === 'lost'
        ? block.condition
        : block.kind === 'otherwise'
          ? `否则：${block.condition}`
          : `如果${block.condition}`;
      wrap.append(create('p', 'script-branch-label', label));
      const thenBody = create('div', 'script-branch-body');
      appendScriptBlocks(thenBody, block.then);
      wrap.append(thenBody);
      if (block.otherwise.length) {
        wrap.append(create('p', 'script-branch-label', '否则'));
        const otherwiseBody = create('div', 'script-branch-body');
        appendScriptBlocks(otherwiseBody, block.otherwise);
        wrap.append(otherwiseBody);
      }
      parent.append(wrap);
    } else if (block.type === 'effect') {
      const line = create('p', 'script-effect');
      line.append(create('span', 'script-tag', '结果'));
      line.append(create('span', undefined, block.text));
      parent.append(line);
    } else {
      parent.append(create('p', 'script-note', block.text));
    }
  }
}

function cardToggle(wrap: HTMLDetailsElement, summary: HTMLElement): void {
  summary.addEventListener('click', event => {
    event.preventDefault();
    wrap.open = !wrap.open;
  });
}

function scriptCard(card: TriggerCard, open: boolean): HTMLElement {
  const wrap = create('details', 'script-card');
  wrap.open = open;
  const summary = create('summary', 'script-card-head');
  cardToggle(wrap, summary);
  summary.append(create('span', 'script-card-kind', card.type));
  summary.append(create('strong', undefined, card.label));
  if (card.detail) summary.append(create('span', 'script-card-detail', card.detail));
  if (card.condition) summary.append(create('span', 'script-card-condition', `条件：${card.condition}`));
  wrap.append(summary);
  const body = create('div', 'script-card-body');
  if (card.script && card.script.blocks.length) {
    appendScriptBlocks(body, card.script.blocks);
  } else if (card.kind === 'pending') {
    body.append(create('p', 'detail-note', '任务进入待交付后不会自动弹完成面板，由后续剧情读取这个状态。'));
  } else {
    body.append(create('p', 'detail-note', '这条接取或交付方式没有专属剧本。'));
  }
  wrap.append(body);
  return wrap;
}

function eventCard(event: ProgressEventView, open: boolean): HTMLElement {
  const wrap = create('details', 'script-card');
  wrap.open = open;
  const summary = create('summary', 'script-card-head');
  cardToggle(wrap, summary);
  summary.append(create('span', 'script-card-kind', event.triggerType));
  summary.append(create('strong', undefined, event.triggerLabel));
  summary.append(create('span', 'script-card-detail', event.eventLabel));
  if (event.relation === 'quest-progress') summary.append(create('span', 'badge', '推进事件'));
  else if (event.relation === 'story-scene') summary.append(create('span', 'badge scene', '关卡场景'));
  if (event.repeat) summary.append(create('span', 'badge repeat', '可重复'));
  if (event.condition) summary.append(create('span', 'script-card-condition', `条件：${event.condition}`));
  wrap.append(summary);
  const body = create('div', 'script-card-body');
  if (event.script && event.script.blocks.length) appendScriptBlocks(body, event.script.blocks);
  else body.append(create('p', 'detail-note', '这段剧情没有对白或演出节点。'));
  wrap.append(body);
  return wrap;
}

function dropRuleCard(rule: ItemDropRuleView): HTMLElement {
  const card = create('article', 'drop-rule-card');
  const head = create('div', 'drop-rule-head');
  head.append(create('strong', undefined, rule.label));
  head.append(create('span', 'badge', `「${rule.itemName}」×${rule.quantity}`));
  card.append(head);
  card.append(create('p', 'script-card-condition', `触发条件：${rule.condition}`));
  return card;
}

function relationList(title: string, links: readonly { order: number; title: string }[]): HTMLElement {
  const block = create('div', 'relation-block');
  block.append(create('h3', undefined, title));
  if (!links.length) {
    block.append(create('p', 'detail-note', '没有'));
    return block;
  }
  const list = create('div', 'relation-links');
  for (const link of links) {
    const button = create('button', 'quest-link', `${link.order}. ${link.title}`);
    button.type = 'button';
    button.addEventListener('click', () => selectOrder(link.order));
    list.append(button);
  }
  block.append(list);
  return block;
}

function appendExpandCollapseButtons(toolbar: HTMLElement): void {
  const expand = create('button', 'text-button', '展开全部剧情');
  expand.type = 'button';
  const collapse = create('button', 'text-button', '收起全部剧情');
  collapse.type = 'button';
  expand.addEventListener('click', () => {
    for (const item of detailElement.querySelectorAll<HTMLDetailsElement>('details.script-card')) item.open = true;
  });
  collapse.addEventListener('click', () => {
    for (const item of detailElement.querySelectorAll<HTMLDetailsElement>('details.script-card')) item.open = false;
  });
  toolbar.append(expand, collapse);
}

function renderQuestDetail(detail: QuestDetail): void {
  detailElement.replaceChildren();

  const header = create('header', 'quest-detail-header');
  const eyebrow = create('div', 'quest-detail-eyebrow');
  eyebrow.append(create('span', 'eyebrow', `第 ${detail.order} / ${detail.total} 个任务`));
  eyebrow.append(create('span', 'badge', detail.header.kindLabel));
  eyebrow.append(create('span', 'badge muted', detail.header.groupTitle));
  if (detail.summary.repeat) eyebrow.append(create('span', 'badge repeat', '可重复'));
  header.append(eyebrow);
  header.append(create('h2', undefined, detail.header.title));
  const headerMeta = create('p', 'detail-meta');
  headerMeta.append(create('span', undefined, `完成方式：${detail.header.completionText}`));
  headerMeta.append(create('span', undefined, detail.header.repeatText));
  header.append(headerMeta);

  const toolbar = create('div', 'detail-toolbar');
  const previous = create('button', undefined, '← 上一个');
  previous.type = 'button';
  previous.disabled = detail.order <= 1;
  previous.title = detail.order > 1 ? workbench?.quests[detail.order - 2]?.title ?? '' : '';
  previous.addEventListener('click', () => selectOrder(detail.order - 1));
  const next = create('button', undefined, '下一个 →');
  next.type = 'button';
  next.disabled = detail.order >= detail.total;
  next.title = detail.order < detail.total ? workbench?.quests[detail.order]?.title ?? '' : '';
  next.addEventListener('click', () => selectOrder(detail.order + 1));
  toolbar.append(previous, next);
  appendExpandCollapseButtons(toolbar);
  header.append(toolbar);
  detailElement.append(header);

  const overview = detailSection('一眼看全');
  const overviewGrid = create('dl', 'overview-grid');
  overviewGrid.append(
    overviewItem('接取方式', detail.overview.acceptDetail ? `${detail.overview.acceptText}（${detail.overview.acceptDetail}）` : detail.overview.acceptText),
    overviewItem('任务目标', detail.overview.goals),
    overviewItem('交付方式', detail.overview.deliverDetail ? `${detail.overview.deliverText}（${detail.overview.deliverDetail}）` : detail.overview.deliverText),
    overviewItem('奖励', detail.overview.rewards),
    overviewItem('发布人', detail.overview.giver),
    overviewItem('交付人', detail.overview.delivery),
    overviewItem('开放条件', detail.overview.availableWhen),
    overviewItem('可接取地点', detail.overview.availablePlace),
    overviewItem('进行中地点', detail.overview.activePlace),
    overviewItem('待交付地点', detail.overview.readyPlace),
  );
  overview.append(overviewGrid);
  detailElement.append(overview);

  const texts = detailSection('任务文本');
  const description = create('p', 'quest-description');
  appendTextParts(description, detail.texts.description);
  texts.append(description);
  const guidance = create('dl', 'overview-grid compact');
  guidance.append(
    overviewItem('可接取提示', detail.texts.guidance.available),
    overviewItem('进行中提示', detail.texts.guidance.active),
  );
  if (detail.texts.guidance.ready) guidance.append(overviewItem('待交付提示', detail.texts.guidance.ready));
  if (detail.texts.guidance.completed) guidance.append(overviewItem('完成提示', detail.texts.guidance.completed));
  texts.append(guidance);
  const progress = create('div', 'text-block');
  progress.append(create('h3', undefined, '进度文本'));
  const progressText = create('p');
  appendTextParts(progressText, detail.texts.progress);
  progress.append(progressText, create('p', 'detail-note', detail.texts.progressNote));
  texts.append(progress);
  if (detail.texts.completeText.length) {
    const complete = create('div', 'text-block');
    complete.append(create('h3', undefined, '作者完成台词'));
    const completeText = create('p');
    appendTextParts(completeText, detail.texts.completeText);
    complete.append(completeText, create('p', 'detail-note', detail.texts.completeTextNote));
    texts.append(complete);
  } else {
    texts.append(create('p', 'detail-note', detail.texts.completeTextNote));
  }
  detailElement.append(texts);

  const accept = detailSection('接取剧情', '默认展开');
  for (const card of detail.accept.cards) accept.append(scriptCard(card, true));
  detailElement.append(accept);

  const duringSection = detailSection('途中推进与关卡事件', '默认收起');
  if (!detail.during.events.length) {
    duringSection.append(create('p', 'detail-note', '没有单独的途中推进或关卡事件。'));
  }
  for (const event of detail.during.events) duringSection.append(eventCard(event, false));
  detailElement.append(duringSection);

  const completeSection = detailSection('交付剧情', '默认展开');
  for (const card of detail.complete.cards) completeSection.append(scriptCard(card, true));
  detailElement.append(completeSection);

  if (detail.afterComplete.events.length > 0) {
    const afterSection = detailSection('交付后剧情', '默认收起');
    for (const event of detail.afterComplete.events) afterSection.append(eventCard(event, false));
    detailElement.append(afterSection);
  }

  const relations = detailSection('前置、后续与同组任务');
  const relationGrid = create('div', 'relation-grid');
  relationGrid.append(
    relationList('前置任务', detail.relations.previous),
    relationList('后续任务', detail.relations.next),
    relationList('同组任务', detail.relations.group),
  );
  relations.append(relationGrid);
  detailElement.append(relations);

  const gaps = detailSection('缺口', `${detail.gaps.length} 项`);
  if (!detail.gaps.length) {
    gaps.append(create('p', 'detail-note', '没有发现缺口。'));
  } else {
    const list = create('ul', 'gap-list');
    for (const gap of detail.gaps) list.append(create('li', undefined, gap));
    gaps.append(list);
  }
  detailElement.append(gaps);
}

function renderWorldDetail(detail: WorldStoryGroupDetail): void {
  detailElement.replaceChildren();

  const header = create('header', 'quest-detail-header');
  const eyebrow = create('div', 'quest-detail-eyebrow');
  eyebrow.append(create('span', 'eyebrow', `第 ${detail.order} / ${detail.total} 组世界剧情`));
  eyebrow.append(create('span', 'badge world', '世界剧情'));
  if (detail.summary.dropRuleCount > 0) {
    eyebrow.append(create('span', 'badge scene', `含 ${detail.summary.dropRuleCount} 条掉落规则`));
  }
  header.append(eyebrow);
  header.append(create('h2', undefined, detail.summary.title));
  const headerMeta = create('p', 'detail-meta');
  headerMeta.append(create('span', undefined, detail.summary.subtitle));
  headerMeta.append(create(
    'span',
    undefined,
    `事件 ${detail.summary.eventCount} 条 · 对白 ${detail.summary.dialogueLines} 行 · 舞台 ${detail.summary.stageCount}`,
  ));
  header.append(headerMeta);

  const toolbar = create('div', 'detail-toolbar');
  const prevGroup = detail.order > 1 ? workbench?.worldGroups[detail.order - 2] : undefined;
  const nextGroup = detail.order < detail.total ? workbench?.worldGroups[detail.order] : undefined;
  const previous = create('button', undefined, '← 上一组');
  previous.type = 'button';
  previous.disabled = !prevGroup;
  previous.title = prevGroup?.title ?? '';
  previous.addEventListener('click', () => {
    if (prevGroup) selectWorldGroup(prevGroup.key);
  });
  const next = create('button', undefined, '下一组 →');
  next.type = 'button';
  next.disabled = !nextGroup;
  next.title = nextGroup?.title ?? '';
  next.addEventListener('click', () => {
    if (nextGroup) selectWorldGroup(nextGroup.key);
  });
  toolbar.append(previous, next);
  appendExpandCollapseButtons(toolbar);
  header.append(toolbar);
  detailElement.append(header);

  const overview = detailSection('一眼看全');
  const overviewGrid = create('dl', 'overview-grid');
  overviewGrid.append(
    overviewItem('涉及地图', detail.summary.maps.length ? detail.summary.maps.map(name => `「${name}」`).join('、') : '没有固定地图'),
    overviewItem('事件数量', `${detail.summary.eventCount} 条`),
    overviewItem('对白行数', `${detail.summary.dialogueLines} 行`),
    overviewItem('舞台演出', `${detail.summary.stageCount} 处`),
    overviewItem('可重复触发', `${detail.summary.repeatCount} / ${detail.summary.eventCount} 条`),
    overviewItem('关联掉落规则', detail.summary.dropRuleCount > 0 ? `${detail.summary.dropRuleCount} 条` : '无'),
  );
  overview.append(overviewGrid);
  detailElement.append(overview);

  if (detail.dropRules.length > 0) {
    const drops = detailSection('关联掉落规则', `${detail.dropRules.length} 条`);
    const list = create('div', 'drop-rule-list');
    for (const rule of detail.dropRules) list.append(dropRuleCard(rule));
    drops.append(list);
    detailElement.append(drops);
  }

  const eventsSection = detailSection('世界剧情与机关事件', '默认收起');
  if (!detail.events.length) {
    eventsSection.append(create('p', 'detail-note', '这一组没有世界剧情事件。'));
  }
  for (const event of detail.events) eventsSection.append(eventCard(event, false));
  detailElement.append(eventsSection);
}

function updateLocationHash(hash: string, mode: HistoryMode): void {
  if (mode === 'none') return;
  if (mode === 'push') {
    if (window.location.hash !== hash) history.pushState(null, '', hash);
  } else {
    history.replaceState(null, '', hash);
  }
}

function selectOrder(order: number, historyMode: HistoryMode = 'push'): void {
  if (!workbench) return;
  const detail = buildQuestDetail(workbench, order);
  if (!detail) return;
  selected = { kind: 'quest', order };
  updateLocationHash(`#${order}`, historyMode);
  if (filter === 'world' || (filter !== 'all' && detail.summary.kind !== filter)) {
    filter = 'all';
    renderFilters();
    renderList();
  }
  renderQuestDetail(detail);
  detailElement.scrollTop = 0;
  markActiveRow();
}

function selectWorldGroup(key: string, historyMode: HistoryMode = 'push'): void {
  if (!workbench) return;
  const detail = buildWorldStoryDetail(workbench, key);
  if (!detail) return;
  selected = { kind: 'world', key };
  updateLocationHash(`#world-${key}`, historyMode);
  const shownInAllSearch = filter === 'all' && query.trim().length > 0 && matchesSearch(detail.summary.searchText);
  if (filter !== 'world' && !shownInAllSearch) {
    filter = 'world';
    renderFilters();
    renderList();
  }
  renderWorldDetail(detail);
  detailElement.scrollTop = 0;
  markActiveRow();
}

function syncFromHash(): void {
  const target = selectionFromHash();
  if (!target) return;
  if (target.kind === 'quest') {
    if (selected.kind !== 'quest' || selected.order !== target.order) selectOrder(target.order, 'none');
  } else if (selected.kind !== 'world' || selected.key !== target.key) {
    selectWorldGroup(target.key, 'none');
  }
}

function renderFilters(): void {
  for (const button of filterButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.filter === filter));
  }
}

function wireControls(): void {
  searchInput.addEventListener('input', () => {
    query = searchInput.value;
    renderList();
  });
  for (const button of filterButtons) {
    button.addEventListener('click', () => {
      const value = button.dataset.filter;
      if (value === 'all' || value === 'main' || value === 'side' || value === 'world') filter = value;
      renderFilters();
      renderList();
    });
  }
  window.addEventListener('hashchange', syncFromHash);
  window.addEventListener('popstate', syncFromHash);
}

async function boot(): Promise<void> {
  setStatus('正在读取剧情内容…');
  const [campaign, world, items, battle] = await Promise.all([
    readJson<Campaign>('/content/campaign.json'),
    readJson<WorldIndex>('/content/world.json'),
    readJson<ItemCatalog>('/content/items.json'),
    readJson<BattleCatalog>('/content/battle.json'),
  ]);
  workbench = buildQuestWorkbench(campaign, world, items, battle);
  const fromHash = selectionFromHash();
  const initial: Selection | undefined = fromHash
    ?? (workbench.quests.length > 0
      ? { kind: 'quest', order: 1 }
      : workbench.worldGroups.length > 0
        ? { kind: 'world', key: workbench.worldGroups[0]!.key }
        : undefined);
  if (initial?.kind === 'world') filter = 'world';
  renderFilters();
  wireControls();
  renderList();
  const orderIssues = workbench.orderIssues.length
    ? ` · 顺序检查发现 ${workbench.orderIssues.length} 处问题`
    : ' · 顺序检查通过';
  setStatus(
    `共 ${workbench.total.quests} 个任务 · 主线 ${workbench.total.main} · 支线 ${workbench.total.side}`
    + ` · 世界剧情 ${workbench.total.worldEvents} 条 · 有缺口 ${workbench.total.withGaps}${orderIssues}`,
  );
  const initialMode: HistoryMode = fromHash ? 'none' : 'replace';
  if (!initial) {
    detailElement.replaceChildren(create('p', 'detail-placeholder', '当前内容包暂无任务与世界剧情。'));
  } else if (initial.kind === 'world') {
    selectWorldGroup(initial.key, initialMode);
  } else {
    selectOrder(initial.order, initialMode);
  }
}

void boot().catch(error => {
  const message = error instanceof Error ? error.message : String(error);
  setStatus(message, true);
  detailElement.replaceChildren(create('p', 'detail-placeholder', `任务剧情读取失败：${message}`));
});
