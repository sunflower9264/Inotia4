import { textRuns } from '../../src/domain/text-markup.ts';
import type { AxisDelta, SequelChapterId, SequelScene, SequelScriptBlock } from './sequel/types.ts';
import type { SequelAuditViolation } from './sequel-audit.ts';
import {
  DESTINY_AXIS_LABELS, SCENE_PHASE_LABELS, SEQUEL_CHAPTER_ORDER, SEQUEL_FILTER_LABELS,
  countBlocksDialogueLines, findSelectionNeighbors, formatSequelFlagTag, optionFlagTags, selectionKey,
  type EarlyHookSummary, type FilteredSequelItems, type SequelEndingSummary,
  type SequelQuestSummary, type SequelSelection, type SequelSelectionNeighbors, type SequelWorkbench,
} from './sequel-model.ts';

export interface SequelDetailCallbacks {
  readonly onStepNeighbor: (direction: 'prev' | 'next') => void;
  readonly onSelect: (selection: SequelSelection) => void;
  readonly onJumpToChapter: (chapterId: SequelChapterId) => void;
  readonly onFilterChapter: (chapterId: SequelChapterId) => void;
}

interface NavRowSpec {
  readonly selection: SequelSelection;
  readonly orderText: string;
  readonly title: string;
  readonly subtitleBadge?: string;
  readonly subtitleParts: readonly string[];
  readonly badgeClass: string;
  readonly badgeText: string;
  readonly snippet?: string;
}

interface HeaderBadge {
  readonly className: string;
  readonly text: string;
}

const AUDIT_KIND_LABELS: Readonly<Record<SequelAuditViolation['kind'], string>> = {
  'internal-id': '内部标识',
  'style-dialogue': '对白风格',
  'style-kane': '凯恩口吻',
};

export function create<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function formatAuditViolation(violation: SequelAuditViolation): string {
  const speaker = violation.speaker ? `（${violation.speaker}）` : '';
  return `[${AUDIT_KIND_LABELS[violation.kind]}] ${violation.source}${speaker} 命中「${violation.matched}」：${violation.text}`;
}

export function buildAuditDetails(violations: readonly SequelAuditViolation[]): HTMLElement {
  const details = create('details', 'sequel-audit-details');
  details.append(create('summary', undefined, `查看 ${violations.length} 处校对详情`), bulletList(violations.map(formatAuditViolation)));
  return details;
}

function bulletList(items: readonly string[], className?: string): HTMLUListElement {
  const list = create('ul', className);
  for (const item of items) list.append(create('li', undefined, item));
  return list;
}

function buildNavRow(spec: NavRowSpec, onSelect: (selection: SequelSelection) => void): HTMLButtonElement {
  const row = create('button', 'quest-row');
  row.type = 'button';
  row.dataset.navKey = selectionKey(spec.selection);
  row.append(create('span', 'quest-row-order', spec.orderText));

  const body = create('span', 'quest-row-body');
  body.append(create('strong', 'quest-row-title', spec.title));
  const subtitle = create('span', 'quest-row-subtitle');
  if (spec.subtitleBadge) subtitle.append(create('span', 'badge muted', spec.subtitleBadge));
  for (const part of spec.subtitleParts) subtitle.append(create('span', undefined, part));
  body.append(subtitle);

  row.append(body, create('span', `sequel-row-badge ${spec.badgeClass}`, spec.badgeText));
  if (spec.snippet) row.append(create('span', 'sequel-row-snippet', spec.snippet));
  row.addEventListener('click', () => onSelect(spec.selection));
  return row;
}

export function renderNavList(
  workbench: SequelWorkbench,
  filtered: FilteredSequelItems,
  onSelect: (selection: SequelSelection) => void,
): HTMLElement[] {
  const items: HTMLElement[] = [];

  if (filtered.showOverview) {
    const { overview } = workbench;
    items.push(
      create('div', 'quest-list-divider', '总览与设定'),
      buildNavRow({
        selection: overview.nav.selection, orderText: '总览', title: overview.title,
        subtitleParts: [overview.subtitle], badgeClass: 'kind-overview', badgeText: '设定总览',
      }, onSelect),
    );
  }

  if (filtered.hooks.length > 0) {
    items.push(create('div', 'quest-list-divider', `前期主线插桩 · ${filtered.hooks.length} 处`));
    for (const s of filtered.hooks) {
      items.push(buildNavRow({
        selection: s.nav.selection, orderText: `桩${s.index}`,
        title: `原#${s.hook.originalOrder} · ${s.hook.originalTitle}`,
        subtitleParts: [`${s.hook.chapterHint} · ${s.hook.map}`],
        badgeClass: 'kind-hook', badgeText: `插桩 · ${s.dialogueLines}行`, snippet: s.hook.callbackSummary,
      }, onSelect));
    }
  }

  for (const chapterId of SEQUEL_CHAPTER_ORDER) {
    const chapterQuests = filtered.questsByChapter.get(chapterId) ?? [];
    if (chapterQuests.length === 0) continue;
    const label = workbench.chaptersById.get(chapterId)?.title ?? SEQUEL_FILTER_LABELS[chapterId];
    items.push(create('div', 'quest-list-divider', `${label} · ${chapterQuests.length} 条`));
    for (const s of chapterQuests) {
      items.push(buildNavRow({
        selection: s.nav.selection, orderText: `S${s.order}`, title: s.quest.title,
        subtitleBadge: s.quest.actTitle,
        subtitleParts: s.choicePoints > 0 ? [`${s.dialogueLines} 行`, `· ${s.choicePoints} 抉择`] : [`${s.dialogueLines} 行`],
        badgeClass: s.quest.kind === 'main' ? 'kind-main' : 'kind-side',
        badgeText: s.kindLabel, snippet: s.quest.summary,
      }, onSelect));
    }
  }

  if (filtered.endings.length > 0) {
    items.push(create('div', 'quest-list-divider', `四条多结局 · ${filtered.endings.length} 条`));
    for (const s of filtered.endings) {
      items.push(buildNavRow({
        selection: s.nav.selection, orderText: `局${s.order}`, title: s.ending.title,
        subtitleParts: [`${s.ending.toneLabel} · 后日谈 ${s.epilogueCount} 张`],
        badgeClass: 'kind-ending', badgeText: `结局 ${s.ending.order}`, snippet: s.ending.summary,
      }, onSelect));
    }
  }

  if (items.length === 0) {
    items.push(create('p', 'detail-note', '没有匹配的续篇条目，请调整筛选分类或搜索关键词。'));
  }
  return items;
}

function detailSection(title: string, hint?: string): HTMLElement {
  const section = create('section', 'detail-section');
  const head = create('div', 'detail-section-head');
  head.append(create('h2', undefined, title));
  if (hint) head.append(create('span', 'detail-section-hint', hint));
  section.append(head);
  return section;
}

function buildDetailHeader(
  eyebrowText: string,
  badges: readonly HeaderBadge[],
  title: string,
  meta: string,
): HTMLElement {
  const header = create('header', 'quest-detail-header');
  const eyebrow = create('div', 'quest-detail-eyebrow');
  eyebrow.append(create('span', 'eyebrow', eyebrowText));
  for (const badge of badges) eyebrow.append(create('span', badge.className, badge.text));
  header.append(eyebrow, create('h2', undefined, title), create('p', 'detail-meta', meta));
  return header;
}

function overviewItem(label: string, value: string | readonly string[]): HTMLElement {
  const item = create('div', 'overview-item');
  const dd = create('dd');
  if (typeof value === 'string') dd.textContent = value;
  else if (value.length <= 1) dd.textContent = value[0] ?? '无';
  else dd.append(bulletList(value, 'overview-list'));
  item.append(create('dt', undefined, label), dd);
  return item;
}

export function updateProofBarNav(bar: HTMLElement, neighbors: SequelSelectionNeighbors): void {
  const prevBtn = bar.querySelector<HTMLButtonElement>('button[data-proof-role="prev"]');
  const nextBtn = bar.querySelector<HTMLButtonElement>('button[data-proof-role="next"]');
  const posSpan = bar.querySelector<HTMLElement>('.sequel-proof-pos');

  if (prevBtn) {
    prevBtn.disabled = !neighbors.prev;
    prevBtn.title = neighbors.prev ? `${neighbors.prev.code} ${neighbors.prev.title}` : '';
  }
  if (nextBtn) {
    nextBtn.disabled = !neighbors.next;
    nextBtn.title = neighbors.next ? `${neighbors.next.code} ${neighbors.next.title}` : '';
  }
  if (posSpan) {
    posSpan.textContent = neighbors.index >= 0
      ? `第 ${neighbors.index + 1} / ${neighbors.total} 项`
      : `共 ${neighbors.total} 项`;
  }
}

function buildProofBar(
  detailElement: HTMLElement,
  workbench: SequelWorkbench,
  current: SequelSelection,
  filtered: FilteredSequelItems,
  options: { readonly includeExpandToggle: boolean; readonly extraAction?: HTMLElement },
  onStepNeighbor: (direction: 'prev' | 'next') => void,
): HTMLElement {
  const bar = create('div', 'sequel-proof-bar');
  const nav = create('div', 'sequel-proof-nav');

  const navBtn = (role: 'prev' | 'next', label: string): HTMLButtonElement => {
    const btn = create('button', undefined, label);
    btn.type = 'button';
    btn.dataset.proofRole = role;
    btn.addEventListener('click', () => onStepNeighbor(role));
    return btn;
  };
  nav.append(
    navBtn('prev', '← 上一条'),
    navBtn('next', '下一条 →'),
    create('span', 'sequel-proof-pos', ''),
    create('span', 'sequel-kbd-hint', '键盘 ← / → 切换'),
  );

  const actions = create('div', 'sequel-proof-actions');
  if (options.extraAction) actions.append(options.extraAction);
  if (options.includeExpandToggle) {
    const toggleBtn = (label: string, open: boolean): HTMLButtonElement => {
      const btn = create('button', 'text-button', label);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        for (const card of detailElement.querySelectorAll<HTMLDetailsElement>('details.script-card')) {
          card.open = open;
        }
      });
      return btn;
    };
    actions.append(toggleBtn('展开全部剧情', true), toggleBtn('收起全部剧情', false));
  }

  bar.append(nav, actions);
  updateProofBarNav(bar, findSelectionNeighbors(workbench, current, filtered.orderedSelections));
  return bar;
}

function appendNote(parent: HTMLElement, note: string | undefined): void {
  if (note?.trim()) parent.append(create('p', 'sequel-note-callout', note));
}

function formatAxisDelta(effect: AxisDelta): string {
  const sign = effect.delta > 0 ? `+${effect.delta}` : String(effect.delta);
  const label = DESTINY_AXIS_LABELS[effect.axis];
  return effect.note ? `${label} ${sign}（${effect.note}）` : `${label} ${sign}`;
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

function appendLineBlock(
  parent: HTMLElement,
  pClass: string,
  tagClass: string,
  tagText: string,
  textClass: string | undefined,
  text: string,
  note: string | undefined,
  parseMarkup = false,
): void {
  const line = create('p', pClass);
  const body = create('span', textClass);
  if (parseMarkup) {
    for (const run of textRuns(text)) {
      const span = create('span', undefined, run.text);
      const color = LIGHT_BACKGROUND_COLORS[run.color.toLowerCase()] ?? run.color;
      if (color !== 'inherit') span.style.color = color;
      body.append(span);
    }
  } else {
    body.textContent = text;
  }
  line.append(create('span', tagClass, tagText), body);
  parent.append(line);
  appendNote(parent, note);
}

function appendSequelBlocks(parent: HTMLElement, blocks: readonly SequelScriptBlock[]): void {
  for (const block of blocks) {
    if (block.kind === 'dialogue') {
      appendLineBlock(parent, 'script-dialogue', 'script-speaker', block.speaker, 'script-line', block.text, block.note, true);
    } else if (block.kind === 'narration') {
      appendLineBlock(parent, 'sequel-narration', 'script-speaker narration', '系统旁白', 'script-line', block.text, block.note, true);
    } else if (block.kind === 'screen') {
      appendLineBlock(parent, 'sequel-screen', 'script-speaker', '黑幕旁白', 'script-line', block.text, block.note, true);
    } else if (block.kind === 'direction') {
      appendLineBlock(parent, 'script-direction', 'script-tag', '演出', undefined, block.text, block.note);
    } else if (block.kind === 'choice') {
      const box = create('div', 'sequel-choice-box');
      box.append(create('p', 'sequel-choice-prompt', `抉择：${block.prompt}`));
      appendNote(box, block.note);
      const optionsWrap = create('div', 'sequel-choice-options');
      block.options.forEach((option, idx) => {
        const card = create('div', 'sequel-choice-option');
        const head = create('div', 'sequel-option-head');
        const badges = create('div', 'sequel-option-badges');
        for (const effect of option.effects) {
          badges.append(create('span', `axis-badge axis-${effect.axis}`, formatAxisDelta(effect)));
        }
        for (const tag of optionFlagTags(option)) {
          badges.append(create('span', 'flag-tag', `标记：${formatSequelFlagTag(tag)}`));
        }
        head.append(
          create('span', 'sequel-option-letter', String.fromCharCode(65 + idx)),
          create('span', 'sequel-option-label', option.label),
          badges,
        );
        card.append(head, create('p', 'sequel-option-impact', `影响：${option.impactSummary}`));
        if (option.blocks.length > 0) {
          const body = create('div', 'sequel-option-body');
          appendSequelBlocks(body, option.blocks);
          card.append(body);
        }
        optionsWrap.append(card);
      });
      box.append(optionsWrap);
      parent.append(box);
    } else if (block.kind === 'branch') {
      const box = create('div', 'script-branch');
      box.append(create('p', 'script-branch-label', `分支条件：${block.condition}`));
      appendNote(box, block.note);
      const thenBody = create('div', 'script-branch-body');
      appendSequelBlocks(thenBody, block.blocks);
      box.append(thenBody);
      if (block.otherwise && block.otherwise.length > 0) {
        const elseBody = create('div', 'script-branch-body');
        appendSequelBlocks(elseBody, block.otherwise);
        box.append(create('p', 'script-branch-label', '否则'), elseBody);
      }
      parent.append(box);
    }
  }
}

function buildChipGroup(label: string, values: readonly string[]): HTMLElement {
  const group = create('span', 'stage-cast-group');
  group.append(create('span', 'stage-cast-label', label));
  for (const value of values) group.append(create('span', 'stage-cast-chip', value));
  return group;
}

function buildSceneCard(scene: SequelScene, index: number): HTMLElement {
  const wrap = create('details', 'script-card');
  wrap.open = true;
  const summary = create('summary', 'script-card-head');
  summary.append(
    create('span', 'script-card-kind', SCENE_PHASE_LABELS[scene.phase]),
    create('strong', undefined, `${index}. ${scene.title}`),
    create('span', 'script-card-detail', `${scene.map} · ${countBlocksDialogueLines(scene.blocks)} 行`),
  );
  if (scene.trigger) summary.append(create('span', 'script-card-condition', `触发：${scene.trigger}`));

  const body = create('div', 'script-card-body');
  const stageBar = create('div', 'stage-cast-bar');
  stageBar.append(buildChipGroup('地图：', [scene.map]));
  if (scene.cast.length > 0) stageBar.append(buildChipGroup('出场：', scene.cast));
  body.append(stageBar);
  appendSequelBlocks(body, scene.blocks);

  wrap.append(summary, body);
  return wrap;
}

function buildScenesSection(title: string, scenes: readonly SequelScene[], hint?: string): HTMLElement {
  const sec = detailSection(title, hint ?? `共 ${scenes.length} 段场景，默认展开`);
  scenes.forEach((scene, idx) => sec.append(buildSceneCard(scene, idx + 1)));
  return sec;
}

function renderOverviewDetail(
  detailElement: HTMLElement,
  workbench: SequelWorkbench,
  filtered: FilteredSequelItems,
  callbacks: SequelDetailCallbacks,
): void {
  const { input, stats } = workbench;
  detailElement.replaceChildren(
    buildProofBar(detailElement, workbench, { kind: 'overview' }, filtered, { includeExpandToggle: false }, callbacks.onStepNeighbor),
  );

  const header = buildDetailHeader(
    '续篇总纲 · 架构与设定校验',
    [{ className: 'badge world', text: '四章 + 支线 + 四结局' }],
    '续篇剧情总览与角色命运账本',
    '紧接瑟林湖之战四十天后展开，收束原版遗留伏笔、兑现前期选择，并通向四条可验证的终局分支。',
  );
  const statsStrip = create('div', 'sequel-stats-strip');
  const metricCards = [
    { label: '新增续篇任务', value: String(stats.totalQuests), sub: `主线 ${stats.mainQuests} · 支线 ${stats.sideQuests}` },
    { label: '前期主线插桩', value: String(stats.earlyHooks), sub: '回溯原版关键节点' },
    { label: '续篇多结局', value: String(stats.endings), sub: '真 / 苦甜 / 暗 / 滞停之冬' },
    { label: '总对白与旁白', value: String(stats.totalDialogueLines), sub: '含分支与插桩台词行数' },
    { label: '关键抉择节点', value: String(stats.totalChoicePoints), sub: '驱动三条隐藏命运轴' },
  ];
  for (const card of metricCards) {
    const el = create('div', 'sequel-stat-card');
    el.append(
      create('span', 'sequel-stat-label', card.label),
      create('strong', 'sequel-stat-value', card.value),
      create('span', 'sequel-stat-sub', card.sub),
    );
    statsStrip.append(el);
  }
  header.append(statsStrip);

  const chapterSec = detailSection('四章与支线蓝图', `${input.chapters.length} 个篇章`);
  const chapterGrid = create('div', 'chapter-roadmap-grid');
  for (const chapter of input.chapters) {
    const card = create('article', 'chapter-roadmap-card');
    const head = create('div', 'chapter-roadmap-head');
    head.append(create('h3', undefined, chapter.title), create('span', 'badge muted', `${stats.filterCounts[chapter.id]} 条任务`));
    const qLine = create('p', 'chapter-roadmap-line');
    qLine.append(create('strong', undefined, '核心悬念：'), document.createTextNode(chapter.coreQuestion));
    const aLine = create('p', 'chapter-roadmap-line');
    aLine.append(create('strong', undefined, '情感弧线：'), document.createTextNode(chapter.emotionalArc));
    const btn = create('button', 'chapter-jump-btn', `进入${chapter.shortLabel} →`);
    btn.type = 'button';
    btn.addEventListener('click', () => callbacks.onJumpToChapter(chapter.id));
    card.append(head, create('p', 'chapter-roadmap-sub', chapter.subtitle), qLine, aLine, btn);
    chapterGrid.append(card);
  }
  chapterSec.append(chapterGrid);

  const truthSec = detailSection('六大世界真相与原版伏笔收束', `${input.worldTruths.length} 条核心真相`);
  const truthGrid = create('div', 'world-truth-grid');
  input.worldTruths.forEach((truth, idx) => {
    const card = create('article', 'world-truth-card');
    const head = create('div', 'world-truth-head');
    head.append(create('span', 'truth-index', String(idx + 1).padStart(2, '0')), create('h3', undefined, truth.title));
    card.append(head, create('p', 'world-truth-summary', truth.summary), bulletList(truth.details, 'world-truth-details'));
    if (truth.connectedOriginalQuests.length > 0) {
      const related = create('div', 'truth-related');
      related.append(create('span', undefined, '呼应原任务：'));
      for (const name of truth.connectedOriginalQuests) related.append(create('span', 'truth-related-chip', name));
      card.append(related);
    }
    truthGrid.append(card);
  });
  truthSec.append(truthGrid);

  const axesSec = detailSection('三条隐藏命运轴', '贯穿前期插桩与四章抉择');
  const axesGrid = create('div', 'destiny-axes-strip');
  for (const axis of input.destinyAxes) {
    const card = create('article', `destiny-axis-card axis-${axis.axis}`);
    const title = create('h3');
    title.append(create('span', `axis-badge axis-${axis.axis}`, axis.label), document.createTextNode(`${axis.label}轴`));
    const dl = create('dl');
    for (const [label, text] of [['内核含义', axis.meaning], ['主要获取途径', axis.howEarned], ['终局兑现方式', axis.payoff]] as const) {
      const wrap = create('div');
      wrap.append(create('dt', undefined, label), create('dd', undefined, text));
      dl.append(wrap);
    }
    card.append(title, dl);
    axesGrid.append(card);
  }
  axesSec.append(axesGrid);

  const ledgerSec = detailSection('核心角色命运账本', `共 ${input.characterFates.length} 位角色`);
  const tableWrap = create('div', 'fate-ledger-wrap');
  const table = create('table', 'fate-ledger-table');
  const thead = create('thead');
  const headRow = create('tr');
  for (const col of ['角色 / 阵营', '固定走向', '分支结局', '核心章节']) headRow.append(create('th', undefined, col));
  thead.append(headRow);
  const tbody = create('tbody');
  for (const entry of input.characterFates) {
    const tr = create('tr');
    const nameCell = create('td');
    nameCell.append(create('div', 'fate-char-name', entry.name), create('div', 'fate-char-faction', entry.faction));
    tr.append(nameCell, create('td', undefined, entry.fixedFate), create('td', undefined, entry.branchingFate), create('td', 'fate-char-chapters', entry.coreChapters));
    tbody.append(tr);
  }
  table.append(thead, tbody);
  tableWrap.append(table);
  ledgerSec.append(tableWrap);

  detailElement.append(header, chapterSec, truthSec, axesSec, ledgerSec);
}

function renderHookDetail(
  detailElement: HTMLElement,
  workbench: SequelWorkbench,
  summary: EarlyHookSummary,
  filtered: FilteredSequelItems,
  callbacks: SequelDetailCallbacks,
): void {
  const { hook } = summary;
  const originLink = create('a', 'origin-quest-link', `对照原任务（任务剧情工作台 #${hook.originalOrder}）→`);
  originLink.href = `./quests.html#${hook.originalOrder}`;

  const header = buildDetailHeader(
    `前期主线插桩 #${summary.index}`,
    [
      { className: 'badge badge-hook', text: `原任务 #${hook.originalOrder}` },
      { className: 'badge muted', text: hook.chapterHint },
      { className: 'badge muted', text: hook.originalGroup },
    ],
    hook.originalTitle,
    `地点：${hook.map} · 对白 ${summary.dialogueLines} 行 · 抉择 ${summary.choicePoints} 处`,
  );

  const overview = detailSection('插桩定位与续篇回收');
  const grid = create('div', 'sequel-intent-grid');
  for (const [title, text] of [['插入时机', hook.insertContext], ['设计意图', hook.designIntent], ['续篇回收摘要', hook.callbackSummary]] as const) {
    const card = create('div', 'sequel-intent-card');
    card.append(create('h3', undefined, title), create('p', undefined, text));
    grid.append(card);
  }
  overview.append(grid);

  if (hook.callbackQuestOrders.length > 0) {
    const cbBlock = create('div', 'text-block');
    const chips = create('div', 'callback-chips');
    for (const order of hook.callbackQuestOrders) {
      const target = workbench.questByOrder.get(order);
      const chip = create('button', 'callback-chip');
      chip.type = 'button';
      chip.append(create('span', 'callback-chip-code', `S${order}`), create('span', undefined, target ? target.quest.title : `续篇任务 #${order}`));
      chip.addEventListener('click', () => callbacks.onSelect({ kind: 'quest', order }));
      chips.append(chip);
    }
    cbBlock.append(create('h3', undefined, '直达续篇回收任务'), chips);
    overview.append(cbBlock);
  }

  const syntheticScene: SequelScene = {
    phase: 'interlude', title: `原任务「${hook.originalTitle}」插入演出`,
    map: hook.map, cast: hook.cast, trigger: hook.insertContext, blocks: hook.blocks,
  };

  detailElement.replaceChildren(
    buildProofBar(detailElement, workbench, { kind: 'hook', id: summary.id }, filtered, { includeExpandToggle: true, extraAction: originLink }, callbacks.onStepNeighbor),
    header,
    overview,
    buildScenesSection('插桩剧本与选项分支', [syntheticScene], '默认展开'),
  );
}

function renderQuestDetail(
  detailElement: HTMLElement,
  workbench: SequelWorkbench,
  summary: SequelQuestSummary,
  filtered: FilteredSequelItems,
  callbacks: SequelDetailCallbacks,
): void {
  const { quest } = summary;
  const chapterBtn = create('button', 'text-button', `筛选${summary.chapterLabel}`);
  chapterBtn.type = 'button';
  chapterBtn.addEventListener('click', () => callbacks.onFilterChapter(quest.chapter));

  const header = buildDetailHeader(
    `续篇 S${quest.order} / ${workbench.stats.totalQuests}`,
    [
      { className: 'badge', text: summary.chapterLabel },
      { className: quest.kind === 'main' ? 'badge' : 'badge badge-side', text: summary.kindLabel },
      { className: 'badge muted', text: quest.actTitle },
      { className: 'badge badge-gameplay', text: quest.gameplayType },
    ],
    quest.title,
    `场景 ${summary.sceneCount} 段 · 对白 ${summary.dialogueLines} 行 · 抉择 ${summary.choicePoints} 处 · 地图：${quest.maps.join('、')}`,
  );

  const overview = detailSection('一眼看全');
  const dl = create('dl', 'overview-grid compact');
  dl.append(
    overviewItem('接取条件', quest.acceptCondition),
    overviewItem('玩法类型', quest.gameplayType),
    overviewItem('涉及地图', quest.maps.join('、')),
    overviewItem('交付方式', quest.delivery),
    overviewItem('任务目标', quest.goals),
  );
  const descBlock = create('div', 'text-block');
  descBlock.append(create('h3', undefined, '任务日志描述'), create('p', 'quest-description', quest.description));
  overview.append(create('p', 'sequel-summary-lead', quest.summary), dl, descBlock);

  const sections: HTMLElement[] = [
    buildProofBar(detailElement, workbench, { kind: 'quest', order: summary.order }, filtered, { includeExpandToggle: true, extraAction: chapterBtn }, callbacks.onStepNeighbor),
    header,
    overview,
  ];

  const checkCards: HTMLElement[] = [];
  if (quest.callbacks && quest.callbacks.length > 0) {
    const card = create('div', 'sequel-check-card');
    card.append(create('h3', undefined, '回收的前期伏笔 / 抉择'), bulletList(quest.callbacks));
    checkCards.push(card);
  }
  if (quest.assetChecks && quest.assetChecks.length > 0) {
    const card = create('div', 'sequel-check-card');
    card.append(create('h3', undefined, '地图与像素素材核对'), bulletList(quest.assetChecks));
    checkCards.push(card);
  }
  if (checkCards.length > 0) {
    const metaSec = detailSection('伏笔回收与素材核对');
    const grid = create('div', 'sequel-check-grid');
    grid.append(...checkCards);
    metaSec.append(grid);
    sections.push(metaSec);
  }

  sections.push(buildScenesSection('完整剧本', quest.scenes));
  detailElement.replaceChildren(...sections);
}

function renderEndingDetail(
  detailElement: HTMLElement,
  workbench: SequelWorkbench,
  summary: SequelEndingSummary,
  filtered: FilteredSequelItems,
  callbacks: SequelDetailCallbacks,
): void {
  const { ending } = summary;
  const header = buildDetailHeader(
    `续篇结局 ${ending.order} / ${workbench.endings.length}`,
    [{ className: 'badge badge-ending', text: ending.toneLabel }],
    `${ending.title} · ${ending.subtitle}`,
    `终局演出 ${summary.sceneCount} 段 · 对白 ${summary.dialogueLines} 行 · 后日谈卡片 ${summary.epilogueCount} 张`,
  );

  const condSec = detailSection('结局定位与达成条件');
  const reqBox = create('div', 'ending-requirements-box');
  reqBox.append(create('h3', undefined, '触发条件'), bulletList(ending.requirements));
  condSec.append(create('p', 'sequel-summary-lead', ending.summary), reqBox);

  const epiSec = detailSection('后日谈角色卡片', `共 ${ending.epilogueCards.length} 位角色`);
  const epiGrid = create('div', 'epilogue-grid');
  for (const card of ending.epilogueCards) {
    const el = create('article', 'epilogue-card');
    const head = create('div', 'epilogue-card-head');
    head.append(create('strong', undefined, card.character), create('span', 'epilogue-card-role', card.role));
    el.append(head, create('p', undefined, card.text));
    epiGrid.append(el);
  }
  epiSec.append(epiGrid);

  detailElement.replaceChildren(
    buildProofBar(detailElement, workbench, { kind: 'ending', id: summary.id }, filtered, { includeExpandToggle: true }, callbacks.onStepNeighbor),
    header,
    condSec,
    buildScenesSection('终局演出剧本', ending.scenes),
    epiSec,
  );
}

export function renderSequelDetail(
  detailElement: HTMLElement,
  workbench: SequelWorkbench,
  selected: SequelSelection,
  filtered: FilteredSequelItems,
  callbacks: SequelDetailCallbacks,
): void {
  if (selected.kind === 'overview') {
    renderOverviewDetail(detailElement, workbench, filtered, callbacks);
    return;
  }
  if (selected.kind === 'hook') {
    const hook = workbench.hookById.get(selected.id);
    if (hook) renderHookDetail(detailElement, workbench, hook, filtered, callbacks);
    return;
  }
  if (selected.kind === 'quest') {
    const quest = workbench.questByOrder.get(selected.order);
    if (quest) renderQuestDetail(detailElement, workbench, quest, filtered, callbacks);
    return;
  }
  const ending = workbench.endingById.get(selected.id);
  if (ending) renderEndingDetail(detailElement, workbench, ending, filtered, callbacks);
}
