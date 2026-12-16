import type { BattleCatalog } from '../../src/domain/battle.ts';
import type { Campaign } from '../../src/domain/campaign.ts';
import type { WorldIndex } from '../../src/domain/content.ts';
import type { ItemCatalog } from '../../src/domain/items.ts';
import { dialogueSpeakerLabel, type DialogueBlock, type ScriptBlock } from './quest-script.ts';
import {
  STORY_CHANGE_FILTER_LABELS,
  buildStoryChangeQuestDetail,
  buildStoryChangesWorkbench,
  buildWorldMigrationDetail,
  filterStoryChangeQuests,
  filterWorldMigrations,
  matchesCategoryFilter,
  type StoryChangeEventView,
  type StoryChangeFilter,
  type StoryChangeQuestDetail,
  type StoryChangeQuestSummary,
  type StoryChangeScriptView,
  type StoryChangesWorkbench,
  type WorldMigrationDetail,
  type WorldMigrationSummary,
} from './story-changes-model.ts';

type Selection =
  | { kind: 'quest'; order: number }
  | { kind: 'world'; key: string };

type HistoryMode = 'push' | 'replace' | 'none';

const VALID_FILTERS = new Set<StoryChangeFilter>([
  'all',
  'main-overhaul',
  'postgame-overhaul',
  'side-all',
  'story-polish',
  'world-migration',
]);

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

let workbench: StoryChangesWorkbench | undefined;
let selected: Selection | undefined;
let filter: StoryChangeFilter = 'all';
let query = '';
let includeCompleteTextOnly = false;

const statusElement = element('status');
const listElement = element('change-list');
const listSummary = element('list-summary');
const detailElement = element('change-detail');
const searchInput = element<HTMLInputElement>('change-search');
const includeCtOnlyCheckbox = element<HTMLInputElement>('include-ct-only');
const includeCtOnlyLabel = element('include-ct-only-label');
const filterButtons = [...element('change-filters').querySelectorAll<HTMLButtonElement>('button')];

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
    if (workbench.index.migrationByKey.has(key)) return { kind: 'world', key };
    return undefined;
  }
  const value = Number(raw);
  if (!Number.isInteger(value)) return undefined;
  if (workbench.index.recordByOrder.has(value)) return { kind: 'quest', order: value };
  return undefined;
}

function filterPillCount(target: StoryChangeFilter): number {
  if (!workbench) return 0;
  const { counts } = workbench;
  switch (target) {
    case 'all':
      return (includeCompleteTextOnly ? counts.totalQuests : counts.defaultVisibleQuests) + counts.worldMigrations;
    case 'main-overhaul':
      return counts.mainOverhaul;
    case 'postgame-overhaul':
      return counts.postgameOverhaul;
    case 'side-all':
      return counts.sideAll;
    case 'story-polish':
      return includeCompleteTextOnly ? counts.storyPolishAll : counts.storyPolishDefault;
    case 'world-migration':
      return counts.worldMigrations;
  }
}

function renderFilters(): void {
  for (const button of filterButtons) {
    const key = button.dataset.filter as StoryChangeFilter | undefined;
    if (!key || !VALID_FILTERS.has(key)) continue;
    button.setAttribute('aria-pressed', String(key === filter));
    button.replaceChildren(
      create('span', undefined, STORY_CHANGE_FILTER_LABELS[key]),
      create('span', 'filter-pill-count', String(filterPillCount(key))),
    );
  }
  if (workbench) {
    includeCtOnlyLabel.textContent = `含仅接入完成台词（+${workbench.counts.completeTextOnlyQuests}）`;
  }
  includeCtOnlyCheckbox.checked = includeCompleteTextOnly;
}

function markActiveRow(): void {
  for (const row of listElement.querySelectorAll<HTMLButtonElement>('.quest-row')) {
    const active = selected?.kind === 'quest'
      ? row.dataset.order !== undefined && Number(row.dataset.order) === selected.order
      : selected?.kind === 'world'
        ? row.dataset.worldKey !== undefined && row.dataset.worldKey === selected.key
        : false;
    row.setAttribute('aria-current', String(active));
  }
}

function rowBadgeClass(summary: StoryChangeQuestSummary): string {
  if (summary.completeTextOnly) return 'change-row-badge ct-only';
  if (summary.overhaulStage === 'post-v9') return 'change-row-badge overhaul';
  return 'change-row-badge polish';
}

function questChangeRow(summary: StoryChangeQuestSummary): HTMLButtonElement {
  const row = create('button', 'quest-row');
  row.type = 'button';
  row.dataset.order = String(summary.order);
  row.append(create('span', 'quest-row-order', `#${summary.order}`));
  const body = create('span', 'quest-row-body');
  body.append(create('strong', 'quest-row-title', summary.title));
  const subtitle = create('span', 'quest-row-subtitle');
  subtitle.append(create('span', 'badge muted', summary.kindLabel));
  subtitle.append(create('span', undefined, summary.groupTitle));
  body.append(subtitle);
  row.append(body);
  row.append(create('span', rowBadgeClass(summary), summary.categoryLabel));
  row.append(create('span', 'change-row-snippet', summary.currentSummary));
  row.addEventListener('click', () => selectQuest(summary.order));
  return row;
}

function worldMigrationRow(summary: WorldMigrationSummary): HTMLButtonElement {
  const row = create('button', 'quest-row world-row');
  row.type = 'button';
  row.dataset.worldKey = summary.key;
  row.append(create('span', 'quest-row-order', `世${summary.order}`));
  const body = create('span', 'quest-row-body');
  body.append(create('strong', 'quest-row-title', summary.title));
  const subtitle = create('span', 'quest-row-subtitle');
  subtitle.append(create('span', 'badge world', '世界机制'));
  subtitle.append(create('span', undefined, summary.batchLabel));
  body.append(subtitle);
  row.append(body);
  row.append(create('span', 'change-row-badge world', '机制迁移'));
  row.append(create('span', 'change-row-snippet', summary.currentSummary));
  row.addEventListener('click', () => selectWorldMigration(summary.key));
  return row;
}

function renderList(): void {
  if (!workbench) return;
  const visibleQuests = filterStoryChangeQuests(workbench, filter, query, includeCompleteTextOnly);
  const visibleWorlds = filterWorldMigrations(workbench, filter, query);
  const items: HTMLElement[] = visibleQuests.map(questChangeRow);

  if (filter === 'world-migration') {
    items.push(...visibleWorlds.map(worldMigrationRow));
    listSummary.textContent = `显示 ${visibleWorlds.length} / ${workbench.counts.worldMigrations} 项世界机制迁移`;
  } else if (filter === 'all' && visibleWorlds.length > 0) {
    items.push(create('div', 'quest-list-divider', `世界机制与演出迁移 · ${visibleWorlds.length} 项`));
    items.push(...visibleWorlds.map(worldMigrationRow));
    const totalPool = includeCompleteTextOnly ? workbench.counts.totalQuests : workbench.counts.defaultVisibleQuests;
    listSummary.textContent = `显示 ${visibleQuests.length} / ${totalPool} 条任务改动 · 世界机制 ${visibleWorlds.length} 项`;
  } else {
    const totalPool = includeCompleteTextOnly ? workbench.counts.totalQuests : workbench.counts.defaultVisibleQuests;
    listSummary.textContent = `显示 ${visibleQuests.length} 条任务改动（当前视图池 ${totalPool} 条）`;
  }

  if (items.length === 0) {
    items.push(create('p', 'detail-note', '没有匹配的剧情改动记录，请调整筛选条件或搜索关键词。'));
  }

  listElement.replaceChildren(...items);
  markActiveRow();
}

function detailSection(title: string, hint?: string, extraClass?: string): HTMLElement {
  const section = create('section', extraClass ? `detail-section ${extraClass}` : 'detail-section');
  const heading = create('div', 'detail-section-head');
  heading.append(create('h2', undefined, title));
  if (hint) heading.append(create('span', 'detail-section-hint', hint));
  section.append(heading);
  return section;
}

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

function appendExpandCollapseButtons(toolbar: HTMLElement): void {
  const expand = create('button', 'text-button', '展开全部剧本');
  expand.type = 'button';
  const collapse = create('button', 'text-button', '收起全部剧本');
  collapse.type = 'button';
  expand.addEventListener('click', () => {
    for (const item of detailElement.querySelectorAll<HTMLDetailsElement>('details.script-card')) item.open = true;
  });
  collapse.addEventListener('click', () => {
    for (const item of detailElement.querySelectorAll<HTMLDetailsElement>('details.script-card')) item.open = false;
  });
  toolbar.append(expand, collapse);
}

function factRow(label: string, value: string | readonly string[], badgeText?: string): HTMLElement {
  const row = create('div', 'compare-fact-row');
  row.append(create('dt', undefined, label));
  const dd = create('dd');
  if (typeof value === 'string') {
    dd.textContent = value;
  } else if (value.length <= 1) {
    dd.textContent = value[0] ?? '无';
  } else {
    const list = create('ul', 'compare-fact-list');
    for (const entry of value) list.append(create('li', undefined, entry));
    dd.append(list);
  }
  if (badgeText) dd.append(create('span', 'compare-unchanged', badgeText));
  row.append(dd);
  return row;
}

function renderEventChangeCard(event: StoryChangeEventView, open: boolean): HTMLElement {
  const wrap = create('details', 'script-card');
  wrap.open = open;
  const summary = create('summary', 'script-card-head');
  cardToggle(wrap, summary);
  summary.append(create('span', `badge ${event.changeKind === 'added' ? 'change-added' : 'change-modified'}`, event.changeLabel));
  summary.append(create('span', 'script-card-kind', event.triggerType));
  summary.append(create('strong', undefined, event.trigger));
  summary.append(create('span', 'script-card-detail', event.title));
  if (event.repeat) summary.append(create('span', 'badge repeat', '可重复'));
  if (event.condition) summary.append(create('span', 'script-card-condition', `条件：${event.condition}`));
  wrap.append(summary);

  const body = create('div', 'script-card-body');
  if (event.script.blocks.length > 0) {
    appendScriptBlocks(body, event.script.blocks);
  } else {
    body.append(create('p', 'detail-note', '这段事件没有对白或演出节点。'));
  }
  wrap.append(body);
  return wrap;
}

function renderScriptChangeCard(change: StoryChangeScriptView, open: boolean): HTMLElement {
  const wrap = create('details', 'script-card');
  wrap.open = open;
  const summary = create('summary', 'script-card-head');
  cardToggle(wrap, summary);
  summary.append(create('span', `badge ${change.changeKind === 'added' ? 'change-added' : 'change-modified'}`, change.changeLabel));
  summary.append(create('span', 'script-card-kind', change.roleLabel));
  summary.append(create('strong', undefined, `对白句数：原版 ${change.beforeLines} 句 → 现版 ${change.afterLines} 句`));
  wrap.append(summary);

  const body = create('div', 'script-card-body');
  if (change.beforeSamples.length > 0 || change.afterSamples.length > 0) {
    const diffBox = create('div', 'sample-diff-box');
    if (change.beforeSamples.length > 0) {
      const row = create('div', 'sample-diff-row');
      row.append(create('span', 'sample-diff-label before', '原版'));
      const list = create('ul', 'sample-diff-lines');
      for (const line of change.beforeSamples) list.append(create('li', undefined, line));
      row.append(list);
      diffBox.append(row);
    }
    if (change.afterSamples.length > 0) {
      const row = create('div', 'sample-diff-row');
      row.append(create('span', 'sample-diff-label after', '现版'));
      const list = create('ul', 'sample-diff-lines');
      for (const line of change.afterSamples) list.append(create('li', undefined, line));
      row.append(list);
      diffBox.append(row);
    }
    body.append(diffBox);
  }

  if (change.currentScript && change.currentScript.blocks.length > 0) {
    appendScriptBlocks(body, change.currentScript.blocks);
  } else {
    body.append(create('p', 'detail-note', '当前剧本没有可展开的对白或演出节点。'));
  }
  wrap.append(body);
  return wrap;
}

function questNavNeighbors(order: number): { prev?: StoryChangeQuestSummary; next?: StoryChangeQuestSummary } {
  if (!workbench) return {};
  const visible = filterStoryChangeQuests(workbench, filter, query, includeCompleteTextOnly);
  const fallbackPool = includeCompleteTextOnly
    ? workbench.quests
    : workbench.quests.filter(item => !item.completeTextOnly);
  const pool = visible.some(item => item.order === order) ? visible : fallbackPool;
  const idx = pool.findIndex(item => item.order === order);
  if (idx < 0) return {};
  return {
    prev: idx > 0 ? pool[idx - 1] : undefined,
    next: idx + 1 < pool.length ? pool[idx + 1] : undefined,
  };
}

function renderQuestChangeDetail(detail: StoryChangeQuestDetail): void {
  detailElement.replaceChildren();
  const { summary } = detail;

  const header = create('header', 'quest-detail-header');
  const eyebrow = create('div', 'quest-detail-eyebrow');
  eyebrow.append(create('span', 'eyebrow', `任务 #${detail.order}`));
  eyebrow.append(create('span', 'badge', summary.kindLabel));
  eyebrow.append(create('span', 'badge muted', summary.groupTitle));
  eyebrow.append(create('span', 'badge scene', summary.batchLabel));
  header.append(eyebrow);
  header.append(create('h2', undefined, summary.title));

  if (summary.tags.length > 0) {
    const tagStrip = create('div', 'tag-strip');
    for (let i = 0; i < summary.tags.length; i++) {
      tagStrip.append(create('span', `change-tag tag-${summary.tags[i]}`, summary.tagLabels[i]));
    }
    header.append(tagStrip);
  }

  const toolbar = create('div', 'detail-toolbar');
  const { prev, next } = questNavNeighbors(detail.order);
  const prevButton = create('button', undefined, '← 上一条');
  prevButton.type = 'button';
  prevButton.disabled = !prev;
  prevButton.title = prev ? `#${prev.order} ${prev.title}` : '';
  prevButton.addEventListener('click', () => {
    const target = questNavNeighbors(detail.order).prev;
    if (target) selectQuest(target.order);
  });
  const nextButton = create('button', undefined, '下一条 →');
  nextButton.type = 'button';
  nextButton.disabled = !next;
  nextButton.title = next ? `#${next.order} ${next.title}` : '';
  nextButton.addEventListener('click', () => {
    const target = questNavNeighbors(detail.order).next;
    if (target) selectQuest(target.order);
  });

  const fullScriptLink = create('a', 'full-script-link', '查看完整剧本 →');
  fullScriptLink.href = detail.questWorkbenchHref;

  toolbar.append(prevButton, nextButton, fullScriptLink);
  appendExpandCollapseButtons(toolbar);
  header.append(toolbar);
  detailElement.append(header);

  const compareSection = detailSection('原版是啥 vs 现在咋改的', '核心对照', 'compare-section');
  const compareGrid = create('div', 'compare-grid');

  const originalCard = create('article', 'compare-card original');
  const originalHead = create('div', 'compare-card-head');
  originalHead.append(create('h3', undefined, '原版是啥'));
  originalHead.append(create('span', 'compare-card-sub', '原版基线'));
  originalCard.append(originalHead);
  originalCard.append(create('p', 'compare-summary', summary.originalSummary));
  const originalFacts = create('dl', 'compare-facts');
  originalFacts.append(
    factRow('完成方式', detail.originalFacts.completion),
    factRow('任务目标', detail.originalFacts.goals),
    factRow('提交道具', detail.originalFacts.handover),
    factRow('活跃地点', detail.originalFacts.activePlaces),
    factRow('对白情况', detail.originalFacts.dialogueSummary),
    factRow('任务奖励', detail.originalFacts.rewardSummary),
  );
  originalCard.append(originalFacts);

  const currentCard = create('article', 'compare-card current');
  const currentHead = create('div', 'compare-card-head');
  currentHead.append(create('h3', undefined, '现在咋改的'));
  currentHead.append(create('span', 'compare-card-sub', summary.categoryLabel));
  currentCard.append(currentHead);
  currentCard.append(create('p', 'compare-summary', summary.currentSummary));
  if (detail.highlights.length > 0) {
    const highlightList = create('ul', 'compare-highlights');
    for (const item of detail.highlights) highlightList.append(create('li', undefined, item));
    currentCard.append(highlightList);
  }
  const currentFacts = create('dl', 'compare-facts');
  currentFacts.append(
    factRow('完成方式', detail.currentFacts.completion),
    factRow('任务目标', detail.currentFacts.goals),
    factRow('提交道具', detail.currentFacts.handover),
    factRow('活跃地点', detail.currentFacts.activePlaces),
    factRow('对白情况', detail.currentFacts.dialogueSummary),
    factRow(
      '任务奖励',
      detail.currentFacts.rewardSummary,
      detail.currentFacts.rewardUnchanged ? '与原版一致' : '已调整',
    ),
  );
  if (detail.currentFacts.encounters.length > 0) {
    currentFacts.append(factRow('剧情战斗', detail.currentFacts.encounters));
  }
  if (detail.currentFacts.targetChangesCount > 0) {
    currentFacts.append(factRow('交互变身', `保留 ${detail.currentFacts.targetChangesCount} 处目标交互变身`));
  }
  currentCard.append(currentFacts);

  compareGrid.append(originalCard, currentCard);
  compareSection.append(compareGrid);
  detailElement.append(compareSection);

  const descChanged = detail.originalFacts.description !== detail.currentFacts.description;
  const descSection = detailSection('任务描述对照', descChanged ? '已更新' : '未改动');
  const descCard = create('details', 'script-card');
  descCard.open = descChanged;
  const descHead = create('summary', 'script-card-head');
  cardToggle(descCard, descHead);
  descHead.append(create('span', 'script-card-kind', descChanged ? '描述已改写' : '描述未变'));
  descHead.append(create('strong', undefined, descChanged ? '展开查看原版与现版任务描述全文' : '任务描述与原版一致'));
  descCard.append(descHead);
  const descBody = create('div', 'script-card-body');
  if (descChanged) {
    const descGrid = create('div', 'desc-compare-grid');
    const origBox = create('div', 'desc-box');
    origBox.append(create('h4', undefined, '原版任务描述'));
    origBox.append(create('p', undefined, detail.originalFacts.description));
    const currBox = create('div', 'desc-box current');
    currBox.append(create('h4', undefined, '现版任务描述'));
    currBox.append(create('p', undefined, detail.currentFacts.description));
    descGrid.append(origBox, currBox);
    descBody.append(descGrid);
  } else {
    const sameBox = create('div', 'desc-box');
    sameBox.append(create('h4', undefined, '任务描述（原版与现版一致）'));
    sameBox.append(create('p', undefined, detail.currentFacts.description));
    descBody.append(sameBox);
  }
  descCard.append(descBody);
  descSection.append(descCard);
  detailElement.append(descSection);

  if (detail.eventChanges.length > 0) {
    const eventsSection = detailSection(
      '新增与改写事件剧本',
      `${detail.eventChanges.length} 段 · 默认收起`,
    );
    for (const ev of detail.eventChanges) {
      eventsSection.append(renderEventChangeCard(ev, false));
    }
    detailElement.append(eventsSection);
  }

  if (detail.scriptChanges.length > 0) {
    const scriptsSection = detailSection(
      '接取 / 交付 / 衔接剧本变动',
      `${detail.scriptChanges.length} 段`,
    );
    for (const sc of detail.scriptChanges) {
      scriptsSection.append(renderScriptChangeCard(sc, detail.eventChanges.length === 0));
    }
    detailElement.append(scriptsSection);
  }

  const ctSection = detailSection('原版完成台词处理', detail.completeTextStatusLabel);
  const ctPanel = create('div', 'complete-text-panel');
  ctPanel.append(create('p', 'detail-note', `处理结果：${detail.completeTextStatusLabel}（当前状态：${detail.currentFacts.completeTextNote}）`));
  if (detail.originalFacts.completeText) {
    ctPanel.append(create('blockquote', 'complete-text-quote', `原版完成台词：${detail.originalFacts.completeText}`));
  }
  if (detail.currentFacts.completeText && detail.currentFacts.completeText !== detail.originalFacts.completeText) {
    ctPanel.append(create('blockquote', 'complete-text-quote', `现版完成台词：${detail.currentFacts.completeText}`));
  }
  ctSection.append(ctPanel);
  detailElement.append(ctSection);

  if (detail.dataChanges.length > 0) {
    const dataSection = detailSection('关联数据变动与历史演进', `${detail.dataChanges.length} 项`);
    const list = create('ul', 'data-change-list');
    for (const item of detail.dataChanges) {
      const li = create('li', 'data-change-item');
      li.append(create('span', `data-change-kind kind-${item.kind}`, item.kindLabel));
      li.append(create('span', undefined, item.text));
      list.append(li);
    }
    dataSection.append(list);
    detailElement.append(dataSection);
  }
}

function renderWorldMigrationDetail(detail: WorldMigrationDetail): void {
  detailElement.replaceChildren();
  const { summary } = detail;

  const header = create('header', 'quest-detail-header');
  const eyebrow = create('div', 'quest-detail-eyebrow');
  eyebrow.append(create('span', 'eyebrow', `世界机制迁移 ${detail.order} / ${detail.total}`));
  eyebrow.append(create('span', 'badge world', '世界机制'));
  eyebrow.append(create('span', 'badge scene', summary.batchLabel));
  header.append(eyebrow);
  header.append(create('h2', undefined, summary.title));

  if (summary.tags.length > 0) {
    const tagStrip = create('div', 'tag-strip');
    for (let i = 0; i < summary.tags.length; i++) {
      tagStrip.append(create('span', `change-tag tag-${summary.tags[i]}`, summary.tagLabels[i]));
    }
    header.append(tagStrip);
  }

  const toolbar = create('div', 'detail-toolbar');
  const prevItem = detail.order > 1 ? workbench?.worldMigrations[detail.order - 2] : undefined;
  const nextItem = detail.order < detail.total ? workbench?.worldMigrations[detail.order] : undefined;
  const prevButton = create('button', undefined, '← 上一项');
  prevButton.type = 'button';
  prevButton.disabled = !prevItem;
  prevButton.title = prevItem?.title ?? '';
  prevButton.addEventListener('click', () => {
    if (prevItem) selectWorldMigration(prevItem.key);
  });
  const nextButton = create('button', undefined, '下一项 →');
  nextButton.type = 'button';
  nextButton.disabled = !nextItem;
  nextButton.title = nextItem?.title ?? '';
  nextButton.addEventListener('click', () => {
    if (nextItem) selectWorldMigration(nextItem.key);
  });
  toolbar.append(prevButton, nextButton);

  if (detail.externalLink) {
    const link = create('a', 'full-script-link', `${detail.externalLink.label} →`);
    link.href = detail.externalLink.href;
    toolbar.append(link);
  }
  if (detail.relatedEvents.length > 0) {
    appendExpandCollapseButtons(toolbar);
  }
  header.append(toolbar);
  detailElement.append(header);

  const compareSection = detailSection('原版是啥 vs 现在咋改的', '体系迁移对照', 'compare-section');
  const compareGrid = create('div', 'compare-grid');

  const originalCard = create('article', 'compare-card original');
  const originalHead = create('div', 'compare-card-head');
  originalHead.append(create('h3', undefined, '原版是啥'));
  originalHead.append(create('span', 'compare-card-sub', '原版机制'));
  originalCard.append(originalHead);
  originalCard.append(create('p', 'compare-summary', summary.originalSummary));
  if (detail.originalPoints.length > 0) {
    const list = create('ul', 'compare-points');
    for (const point of detail.originalPoints) list.append(create('li', undefined, point));
    originalCard.append(list);
  }

  const currentCard = create('article', 'compare-card current');
  const currentHead = create('div', 'compare-card-head');
  currentHead.append(create('h3', undefined, '现在咋改的'));
  currentHead.append(create('span', 'compare-card-sub', '现版体系'));
  currentCard.append(currentHead);
  currentCard.append(create('p', 'compare-summary', summary.currentSummary));
  if (detail.currentPoints.length > 0) {
    const list = create('ul', 'compare-points');
    for (const point of detail.currentPoints) list.append(create('li', undefined, point));
    currentCard.append(list);
  }

  compareGrid.append(originalCard, currentCard);
  compareSection.append(compareGrid);
  detailElement.append(compareSection);

  if (detail.relatedQuests.length > 0 || detail.relatedWorldGroups.length > 0) {
    const linksSection = detailSection('关联任务与世界剧情组', '点击跳转任务剧情工作台');
    const linksGrid = create('div', 'migration-links-grid');
    if (detail.relatedQuests.length > 0) {
      const group = create('div', 'migration-link-group');
      group.append(create('h3', undefined, `关联正式任务（${detail.relatedQuests.length}）`));
      const list = create('div', 'migration-link-list');
      for (const q of detail.relatedQuests) {
        const a = create('a', undefined, `#${q.order} ${q.title}`);
        a.href = q.href;
        list.append(a);
      }
      group.append(list);
      linksGrid.append(group);
    }
    if (detail.relatedWorldGroups.length > 0) {
      const group = create('div', 'migration-link-group');
      group.append(create('h3', undefined, `关联世界剧情组（${detail.relatedWorldGroups.length}）`));
      const list = create('div', 'migration-link-list');
      for (const wg of detail.relatedWorldGroups) {
        const a = create('a', undefined, wg.title);
        a.href = wg.href;
        list.append(a);
      }
      group.append(list);
      linksGrid.append(group);
    }
    linksSection.append(linksGrid);
    detailElement.append(linksSection);
  }

  if (detail.relatedEvents.length > 0) {
    const eventsSection = detailSection('关联世界事件剧本', `${detail.relatedEvents.length} 段 · 默认收起`);
    for (const ev of detail.relatedEvents) {
      eventsSection.append(renderEventChangeCard(ev, false));
    }
    detailElement.append(eventsSection);
  }
}

function updateLocationHash(hash: string, mode: HistoryMode): void {
  if (mode === 'none') return;
  if (mode === 'push') {
    if (window.location.hash !== hash) history.pushState(null, '', hash);
  } else {
    history.replaceState(null, '', hash);
  }
}

function selectQuest(order: number, historyMode: HistoryMode = 'push'): void {
  if (!workbench) return;
  const detail = buildStoryChangeQuestDetail(workbench, order);
  if (!detail) return;
  selected = { kind: 'quest', order };
  updateLocationHash(`#${order}`, historyMode);

  let needsListRefresh = false;
  if (detail.summary.completeTextOnly && !includeCompleteTextOnly) {
    includeCompleteTextOnly = true;
    needsListRefresh = true;
  }
  if (!matchesCategoryFilter(detail.summary.category, filter)) {
    filter = 'all';
    needsListRefresh = true;
  }
  if (needsListRefresh) {
    renderFilters();
    renderList();
  }
  renderQuestChangeDetail(detail);
  detailElement.scrollTop = 0;
  markActiveRow();
}

function selectWorldMigration(key: string, historyMode: HistoryMode = 'push'): void {
  if (!workbench) return;
  const detail = buildWorldMigrationDetail(workbench, key);
  if (!detail) return;
  selected = { kind: 'world', key };
  updateLocationHash(`#world-${key}`, historyMode);
  if (filter !== 'all' && filter !== 'world-migration') {
    filter = 'world-migration';
    renderFilters();
    renderList();
  }
  renderWorldMigrationDetail(detail);
  detailElement.scrollTop = 0;
  markActiveRow();
}

function syncFromHash(): void {
  const target = selectionFromHash();
  if (!target) return;
  if (target.kind === 'quest') {
    if (selected?.kind !== 'quest' || selected.order !== target.order) selectQuest(target.order, 'none');
  } else if (selected?.kind !== 'world' || selected.key !== target.key) {
    selectWorldMigration(target.key, 'none');
  }
}

function syncSelectionToCurrentView(): void {
  if (!workbench) return;
  if (filter === 'world-migration') {
    if (selected?.kind !== 'world' && workbench.worldMigrations[0]) {
      selectWorldMigration(workbench.worldMigrations[0].key);
    }
    return;
  }
  const visible = filterStoryChangeQuests(workbench, filter, query, includeCompleteTextOnly);
  if (selected?.kind === 'quest') {
    const selectedSummary = workbench.index.summaryByOrder.get(selected.order);
    const hiddenByToggle = Boolean(selectedSummary?.completeTextOnly && !includeCompleteTextOnly);
    const hiddenByCategory = Boolean(selectedSummary && !matchesCategoryFilter(selectedSummary.category, filter));
    if (hiddenByToggle || hiddenByCategory) {
      if (visible[0]) {
        selectQuest(visible[0].order);
        return;
      }
    } else {
      const detail = buildStoryChangeQuestDetail(workbench, selected.order);
      if (detail) renderQuestChangeDetail(detail);
      markActiveRow();
    }
    return;
  }
  if (selected?.kind === 'world' && filter !== 'all' && visible[0]) {
    selectQuest(visible[0].order);
  }
}

function wireControls(): void {
  searchInput.addEventListener('input', () => {
    query = searchInput.value;
    renderList();
  });
  includeCtOnlyCheckbox.addEventListener('change', () => {
    includeCompleteTextOnly = includeCtOnlyCheckbox.checked;
    renderFilters();
    renderList();
    syncSelectionToCurrentView();
  });
  for (const button of filterButtons) {
    button.addEventListener('click', () => {
      const value = button.dataset.filter as StoryChangeFilter | undefined;
      if (value && VALID_FILTERS.has(value)) {
        filter = value;
        renderFilters();
        renderList();
        syncSelectionToCurrentView();
      }
    });
  }
  window.addEventListener('hashchange', syncFromHash);
  window.addEventListener('popstate', syncFromHash);
}

async function boot(): Promise<void> {
  setStatus('正在读取剧情改动基线与现版内容…');
  const [campaign, world, items, battle] = await Promise.all([
    readJson<Campaign>('/content/campaign.json'),
    readJson<WorldIndex>('/content/world.json'),
    readJson<ItemCatalog>('/content/items.json'),
    readJson<BattleCatalog>('/content/battle.json'),
  ]);
  workbench = buildStoryChangesWorkbench(campaign, world, items, battle);
  const fromHash = selectionFromHash();
  const defaultQuest = workbench.quests.find(item => item.category === 'main-overhaul') ?? workbench.quests[0];
  const initial: Selection | undefined = fromHash
    ?? (defaultQuest ? { kind: 'quest', order: defaultQuest.order } : undefined);

  if (initial?.kind === 'world') filter = 'world-migration';
  if (initial?.kind === 'quest' && workbench.index.summaryByOrder.get(initial.order)?.completeTextOnly) {
    includeCompleteTextOnly = true;
  }

  renderFilters();
  wireControls();
  renderList();

  const { counts } = workbench;
  setStatus(
    `共 ${counts.totalQuests} 条任务改动（主线重构 ${counts.mainOverhaul} · 记忆与终局 ${counts.postgameOverhaul}`
    + ` · 支线重构 ${counts.sideAll} · 对白与补全 ${counts.storyPolishAll}）· 世界机制 ${counts.worldMigrations} 项`,
  );

  const initialMode: HistoryMode = fromHash ? 'none' : 'replace';
  if (initial?.kind === 'world') selectWorldMigration(initial.key, initialMode);
  else if (initial?.kind === 'quest') selectQuest(initial.order, initialMode);
}

void boot().catch(error => {
  const message = error instanceof Error ? error.message : String(error);
  setStatus(message, true);
  detailElement.replaceChildren(create('p', 'detail-placeholder', `剧情改动数据读取失败：${message}`));
});
