import {
  CHARACTER_FATES, DESTINY_AXES, EARLY_CHOICE_HOOKS,
  SEQUEL_CHAPTERS, SEQUEL_ENDINGS, SEQUEL_QUESTS, WORLD_TRUTHS,
  type SequelChapterId,
} from './sequel/index.ts';
import { findInternalIdLeaks, findStyleGuideViolations } from './sequel-audit.ts';
import {
  SEQUEL_FILTER_LABELS, SEQUEL_FILTER_ORDER,
  buildSequelWorkbench, filterSequelWorkbench, findSelectionNeighbors,
  hasSelection, isSequelFilter, parseSelectionHash, selectionKey, selectionToHash,
  type FilteredSequelItems, type SequelFilter, type SequelSelection, type SequelWorkbench,
} from './sequel-model.ts';
import {
  buildAuditDetails, create, formatAuditViolation,
  renderNavList, renderSequelDetail, updateProofBarNav,
  type SequelDetailCallbacks,
} from './sequel-render.ts';

type HistoryMode = 'push' | 'replace' | 'none';

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`页面控件缺失：${id}`);
  return found as T;
}

const statusElement = element('status');
const listElement = element('sequel-list');
const listSummary = element('list-summary');
const detailElement = element('sequel-detail');
const searchInput = element<HTMLInputElement>('sequel-search');
const showNotesCheckbox = element<HTMLInputElement>('show-notes');
const filtersContainer = element('sequel-filters');

let filterButtons: HTMLButtonElement[] = [];
let workbench: SequelWorkbench;
let filter: SequelFilter = 'all';
let query = '';
let selected: SequelSelection = { kind: 'overview' };
let currentFiltered: FilteredSequelItems;

function updateLocationHash(hash: string, mode: HistoryMode): void {
  if (mode === 'none') return;
  if (mode === 'push') {
    if (window.location.hash !== hash) history.pushState(null, '', hash);
  } else {
    history.replaceState(null, '', hash);
  }
}

function buildFilterButtons(): HTMLButtonElement[] {
  const buttons = SEQUEL_FILTER_ORDER.map(key => {
    const button = create('button');
    button.type = 'button';
    button.dataset.filter = key;
    button.setAttribute('aria-pressed', String(key === filter));
    button.addEventListener('click', () => {
      const value = button.dataset.filter;
      if (isSequelFilter(value)) applyFilter(value);
    });
    return button;
  });
  filtersContainer.replaceChildren(...buttons);
  return buttons;
}

function renderFilters(): void {
  for (const button of filterButtons) {
    const key = button.dataset.filter;
    if (!isSequelFilter(key)) continue;
    button.setAttribute('aria-pressed', String(key === filter));
    button.replaceChildren(
      create('span', undefined, SEQUEL_FILTER_LABELS[key]),
      create('span', 'filter-pill-count', String(workbench.stats.filterCounts[key])),
    );
  }
}

function markActiveRow(scrollIntoView = false): void {
  const activeKey = selectionKey(selected);
  for (const row of listElement.querySelectorAll<HTMLButtonElement>('.quest-row')) {
    const active = row.dataset.navKey === activeKey;
    row.setAttribute('aria-current', String(active));
    if (active && scrollIntoView) row.scrollIntoView({ block: 'nearest' });
  }
}

function renderList(): void {
  currentFiltered = filterSequelWorkbench(workbench, filter, query);
  listSummary.textContent = `显示 ${currentFiltered.visibleCount} / ${workbench.stats.totalItems} 项（任务 ${workbench.stats.totalQuests} · 插桩 ${workbench.stats.earlyHooks} · 结局 ${workbench.stats.endings}）`;
  listElement.replaceChildren(...renderNavList(workbench, currentFiltered, selectItem));
  markActiveRow();
}

function refreshProofBar(): void {
  const bar = detailElement.querySelector<HTMLElement>('.sequel-proof-bar');
  if (!bar) return;
  updateProofBarNav(bar, findSelectionNeighbors(workbench, selected, currentFiltered.orderedSelections));
}

function applyFilter(nextFilter: SequelFilter, clearQuery = false): void {
  filter = nextFilter;
  if (clearQuery) {
    query = '';
    searchInput.value = '';
  }
  renderFilters();
  renderList();
  refreshProofBar();
}

function jumpToChapter(chapterId: SequelChapterId): void {
  applyFilter(chapterId, true);
  const firstQuest = workbench.questsByChapter.get(chapterId)?.[0];
  if (firstQuest) selectItem({ kind: 'quest', order: firstQuest.order });
}

const detailCallbacks: SequelDetailCallbacks = {
  onStepNeighbor: stepNeighbor,
  onSelect: target => selectItem(target),
  onJumpToChapter: jumpToChapter,
  onFilterChapter: chapterId => applyFilter(chapterId, true),
};

function ensureSelectionVisibleInList(target: SequelSelection): void {
  const key = selectionKey(target);
  if (currentFiltered.orderedSelections.some(item => item.key === key)) return;
  if (filter !== 'all') {
    filter = 'all';
    renderFilters();
  }
  if (query.trim().length > 0) {
    query = '';
    searchInput.value = '';
  }
  renderList();
}

function selectItem(target: SequelSelection, historyMode: HistoryMode = 'push'): void {
  if (!hasSelection(workbench, target)) return;
  selected = target;
  updateLocationHash(selectionToHash(target), historyMode);
  ensureSelectionVisibleInList(target);
  renderSequelDetail(detailElement, workbench, selected, currentFiltered, detailCallbacks);
  if (window.matchMedia('(min-width: 901px)').matches) {
    window.scrollTo({ top: 0 });
    markActiveRow(true);
  } else {
    markActiveRow(false);
    if (historyMode !== 'replace') detailElement.scrollIntoView({ block: 'start' });
  }
}

function syncFromHash(): void {
  const parsed = parseSelectionHash(workbench, window.location.hash);
  if (parsed && selectionKey(parsed) !== selectionKey(selected)) {
    selectItem(parsed, 'none');
  }
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function stepNeighbor(direction: 'prev' | 'next'): void {
  const neighbors = findSelectionNeighbors(workbench, selected, currentFiltered.orderedSelections);
  const target = direction === 'prev' ? neighbors.prev : neighbors.next;
  if (target) selectItem(target.selection);
}

function wireControls(): void {
  searchInput.addEventListener('input', () => {
    query = searchInput.value;
    renderList();
    refreshProofBar();
  });

  showNotesCheckbox.addEventListener('change', () => {
    document.body.classList.toggle('hide-notes', !showNotesCheckbox.checked);
  });

  window.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || isEditableElement(event.target)) return;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      stepNeighbor('prev');
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      stepNeighbor('next');
    }
  });

  window.addEventListener('hashchange', syncFromHash);
  window.addEventListener('popstate', syncFromHash);
}

function boot(): void {
  workbench = buildSequelWorkbench({
    chapters: SEQUEL_CHAPTERS,
    worldTruths: WORLD_TRUTHS,
    destinyAxes: DESTINY_AXES,
    characterFates: CHARACTER_FATES,
    earlyHooks: EARLY_CHOICE_HOOKS,
    quests: SEQUEL_QUESTS,
    endings: SEQUEL_ENDINGS,
  });

  const idLeaks = findInternalIdLeaks(workbench);
  const styleViolations = findStyleGuideViolations(workbench);
  const violations = [...idLeaks, ...styleViolations];
  const issueCount = violations.length;
  const auditNote = issueCount === 0
    ? '风格与零泄露校对通过'
    : `发现 ${issueCount} 处校对提醒（泄露 ${idLeaks.length} · 风格 ${styleViolations.length}）`;

  const { stats } = workbench;
  statusElement.textContent = `新增 ${stats.totalQuests} 条任务（主线 ${stats.mainQuests} · 支线 ${stats.sideQuests}）`
    + ` · 插桩 ${stats.earlyHooks} 处 · ${stats.endings} 结局`
    + ` · 对白 ${stats.totalDialogueLines} 行 · 抉择 ${stats.totalChoicePoints} 处 · ${auditNote}`;
  statusElement.classList.toggle('error', issueCount > 0);
  statusElement.title = issueCount > 0
    ? violations.slice(0, 12).map(formatAuditViolation).join('\n')
      + (issueCount > 12 ? `\n…其余 ${issueCount - 12} 处` : '')
    : '';

  const mastheadRight = statusElement.parentElement;
  mastheadRight?.querySelector('.sequel-audit-details')?.remove();
  if (issueCount > 0 && mastheadRight) mastheadRight.append(buildAuditDetails(violations));

  document.body.classList.toggle('hide-notes', !showNotesCheckbox.checked);

  filterButtons = buildFilterButtons();
  renderFilters();
  wireControls();
  renderList();

  const fromHash = parseSelectionHash(workbench, window.location.hash);
  selectItem(fromHash ?? { kind: 'overview' }, fromHash ? 'none' : 'replace');
}

boot();
