import { STORY_SEQUEL_FLAG_LABELS, plainText } from './quest-format.ts';
import type {
  CharacterFateEntry, DestinyAxis, DestinyAxisEntry, EarlyChoiceHook, EpilogueCard,
  SequelChapterId, SequelChapterMeta, SequelChoiceOption, SequelEnding,
  SequelEndingId, SequelQuest, SequelScene, SequelScenePhase,
  SequelScriptBlock, WorldTruthEntry,
} from './sequel/types.ts';

export type SequelFilter = 'all' | 'overview' | 'hooks' | SequelChapterId | 'endings';

export const SEQUEL_CHAPTER_ORDER: readonly SequelChapterId[] = ['ch1', 'ch2', 'ch2-side', 'ch3', 'ch4'];

export const SEQUEL_FILTER_ORDER: readonly SequelFilter[] = [
  'all', 'overview', 'hooks', ...SEQUEL_CHAPTER_ORDER, 'endings',
];

const SEQUEL_FILTER_SET: ReadonlySet<string> = new Set(SEQUEL_FILTER_ORDER);

export function isSequelFilter(value: string | undefined): value is SequelFilter {
  return value !== undefined && SEQUEL_FILTER_SET.has(value);
}

export const SEQUEL_FILTER_LABELS: Readonly<Record<SequelFilter, string>> = {
  all: '全部',
  overview: '总览',
  hooks: '前期插桩',
  ch1: '第一章',
  ch2: '第二章',
  'ch2-side': '兽人支线',
  ch3: '第三章',
  ch4: '第四章',
  endings: '四结局',
};

export const DESTINY_AXIS_LABELS: Readonly<Record<DestinyAxis, string>> = {
  humanity: '人心',
  bond: '情义',
  darkness: '暗',
};

export const SCENE_PHASE_LABELS: Readonly<Record<SequelScenePhase, string>> = {
  accept: '接取剧情',
  during: '途中推进',
  complete: '交付剧情',
  after: '交付后',
  interlude: '幕间演出',
};

export type SequelSelection =
  | { readonly kind: 'overview' }
  | { readonly kind: 'hook'; readonly id: string }
  | { readonly kind: 'quest'; readonly order: number }
  | { readonly kind: 'ending'; readonly id: SequelEndingId };

export interface SequelNavItem {
  readonly selection: SequelSelection;
  readonly key: string;
  readonly hash: string;
  readonly code: string;
  readonly title: string;
  readonly filterGroup: Exclude<SequelFilter, 'all'>;
}

export interface SequelWorkbenchInput {
  readonly chapters: readonly SequelChapterMeta[];
  readonly worldTruths: readonly WorldTruthEntry[];
  readonly destinyAxes: readonly DestinyAxisEntry[];
  readonly characterFates: readonly CharacterFateEntry[];
  readonly earlyHooks: readonly EarlyChoiceHook[];
  readonly quests: readonly SequelQuest[];
  readonly endings: readonly SequelEnding[];
}

export interface BlockMetrics {
  readonly dialogueLines: number;
  readonly choicePoints: number;
}

export interface SequelOverviewSummary {
  readonly kind: 'overview';
  readonly title: string;
  readonly subtitle: string;
  readonly nav: SequelNavItem;
  readonly searchText: string;
}

export interface EarlyHookSummary extends BlockMetrics {
  readonly kind: 'hook';
  readonly id: string;
  readonly index: number;
  readonly hook: EarlyChoiceHook;
  readonly nav: SequelNavItem;
  readonly searchText: string;
}

export interface SequelQuestSummary extends BlockMetrics {
  readonly kind: 'quest';
  readonly order: number;
  readonly id: string;
  readonly chapter: SequelChapterId;
  readonly chapterLabel: string;
  readonly kindLabel: string;
  readonly quest: SequelQuest;
  readonly sceneCount: number;
  readonly nav: SequelNavItem;
  readonly searchText: string;
}

export interface SequelEndingSummary extends BlockMetrics {
  readonly kind: 'ending';
  readonly id: SequelEndingId;
  readonly order: number;
  readonly ending: SequelEnding;
  readonly sceneCount: number;
  readonly epilogueCount: number;
  readonly nav: SequelNavItem;
  readonly searchText: string;
}

export interface SequelWorkbenchStats {
  readonly totalItems: number;
  readonly totalQuests: number;
  readonly mainQuests: number;
  readonly sideQuests: number;
  readonly earlyHooks: number;
  readonly endings: number;
  readonly totalDialogueLines: number;
  readonly totalChoicePoints: number;
  readonly filterCounts: Readonly<Record<SequelFilter, number>>;
}

export interface SequelWorkbench {
  readonly input: SequelWorkbenchInput;
  readonly overview: SequelOverviewSummary;
  readonly chaptersById: ReadonlyMap<SequelChapterId, SequelChapterMeta>;
  readonly hooks: readonly EarlyHookSummary[];
  readonly hookById: ReadonlyMap<string, EarlyHookSummary>;
  readonly quests: readonly SequelQuestSummary[];
  readonly questsByChapter: ReadonlyMap<SequelChapterId, readonly SequelQuestSummary[]>;
  readonly questByOrder: ReadonlyMap<number, SequelQuestSummary>;
  readonly endings: readonly SequelEndingSummary[];
  readonly endingById: ReadonlyMap<SequelEndingId, SequelEndingSummary>;
  readonly orderedSelections: readonly SequelNavItem[];
  readonly stats: SequelWorkbenchStats;
}

export interface FilteredSequelItems {
  readonly showOverview: boolean;
  readonly hooks: readonly EarlyHookSummary[];
  readonly questsByChapter: ReadonlyMap<SequelChapterId, readonly SequelQuestSummary[]>;
  readonly endings: readonly SequelEndingSummary[];
  readonly orderedSelections: readonly SequelNavItem[];
  readonly visibleCount: number;
}

export interface SequelSelectionNeighbors {
  readonly prev?: SequelNavItem;
  readonly next?: SequelNavItem;
  readonly index: number;
  readonly total: number;
}

export interface SequelTextEntry {
  readonly source: string;
  readonly text: string;
  readonly allowMarkup?: boolean;
}

export type SequelTextEntity =
  | { readonly kind: 'overview'; readonly input: SequelWorkbenchInput }
  | { readonly kind: 'hook'; readonly hook: EarlyChoiceHook }
  | { readonly kind: 'quest'; readonly quest: SequelQuest }
  | { readonly kind: 'ending'; readonly ending: SequelEnding };

export function selectionKey(selection: SequelSelection): string {
  switch (selection.kind) {
    case 'overview': return 'overview';
    case 'hook': return selection.id;
    case 'quest': return `S${selection.order}`;
    case 'ending': return `ending-${selection.id}`;
  }
}

export function selectionToHash(selection: SequelSelection): string {
  return `#${selectionKey(selection)}`;
}

export function hasSelection(workbench: SequelWorkbench, target: SequelSelection): boolean {
  switch (target.kind) {
    case 'overview': return true;
    case 'hook': return workbench.hookById.has(target.id);
    case 'quest': return workbench.questByOrder.has(target.order);
    case 'ending': return workbench.endingById.has(target.id);
  }
}

export function parseSelectionHash(
  workbench: SequelWorkbench,
  rawHash: string,
): SequelSelection | undefined {
  const cleaned = rawHash.replace(/^#/, '').trim();
  if (!cleaned) return undefined;
  if (cleaned === 'overview') return { kind: 'overview' };
  if (workbench.hookById.has(cleaned)) return { kind: 'hook', id: cleaned };

  const questMatch = /^[sS](\d+)$/.exec(cleaned);
  if (questMatch) {
    const order = Number(questMatch[1]);
    return workbench.questByOrder.has(order) ? { kind: 'quest', order } : undefined;
  }

  if (cleaned.startsWith('ending-')) {
    const rawId = cleaned.slice('ending-'.length);
    const matched = workbench.endings.find(entry => entry.id === rawId);
    return matched ? { kind: 'ending', id: matched.id } : undefined;
  }

  return undefined;
}

export function optionFlagTags(option: SequelChoiceOption): readonly string[] {
  const tags: string[] = [];
  if (option.flagTag) tags.push(option.flagTag);
  if (option.extraFlagTags) {
    for (const tag of option.extraFlagTags) {
      if (tag.length > 0 && !tags.includes(tag)) tags.push(tag);
    }
  }
  return tags;
}

export function formatSequelFlagTag(flagTag: string): string {
  const normalized = flagTag.trim().replace(/_/g, '-');
  if (!normalized) return flagTag;
  const canonical = normalized.startsWith('story:sequel:') ? normalized : `story:sequel:${normalized}`;
  return STORY_SEQUEL_FLAG_LABELS[canonical] ?? flagTag;
}

export function visitBlocks(
  blocks: readonly SequelScriptBlock[],
  source: string,
  onBlock: (block: SequelScriptBlock, source: string) => void,
): void {
  for (const block of blocks) {
    onBlock(block, source);
    if (block.kind === 'choice') {
      for (const option of block.options) {
        visitBlocks(option.blocks, `${source} · 选项「${option.label}」`, onBlock);
      }
    } else if (block.kind === 'branch') {
      const branchSource = `${source} · 分支「${block.condition}」`;
      visitBlocks(block.blocks, branchSource, onBlock);
      if (block.otherwise) visitBlocks(block.otherwise, `${branchSource} · 否则`, onBlock);
    }
  }
}

export function countBlockMetrics(blocks: readonly SequelScriptBlock[]): BlockMetrics {
  let dialogueLines = 0;
  let choicePoints = 0;
  visitBlocks(blocks, '', block => {
    if (block.kind === 'dialogue' || block.kind === 'narration' || block.kind === 'screen') dialogueLines += 1;
    else if (block.kind === 'choice') choicePoints += 1;
  });
  return { dialogueLines, choicePoints };
}

export function countBlocksDialogueLines(blocks: readonly SequelScriptBlock[]): number {
  return countBlockMetrics(blocks).dialogueLines;
}

export function countBlocksChoicePoints(blocks: readonly SequelScriptBlock[]): number {
  return countBlockMetrics(blocks).choicePoints;
}

function pushTexts(out: SequelTextEntry[], source: string, ...values: readonly (string | undefined)[]): void {
  for (const text of values) {
    if (text && text.length > 0) out.push({ source, text });
  }
}

function pushMarkupText(out: SequelTextEntry[], source: string, text: string | undefined): void {
  if (text && text.length > 0) out.push({ source, text, allowMarkup: true });
}

function collectBlockTexts(blocks: readonly SequelScriptBlock[], source: string, out: SequelTextEntry[]): void {
  visitBlocks(blocks, source, (block, src) => {
    if (block.kind === 'dialogue') {
      pushTexts(out, src, block.speaker);
      pushMarkupText(out, src, block.text);
      pushTexts(out, `${src} · 注释`, block.note);
    } else if (block.kind === 'narration' || block.kind === 'screen') {
      pushMarkupText(out, src, block.text);
      pushTexts(out, `${src} · 注释`, block.note);
    } else if (block.kind === 'direction') {
      pushTexts(out, src, block.text);
      pushTexts(out, `${src} · 注释`, block.note);
    } else if (block.kind === 'choice') {
      pushTexts(out, `${src} · 抉择`, block.prompt);
      pushTexts(out, `${src} · 抉择注释`, block.note);
      for (const option of block.options) {
        const optSource = `${src} · 选项「${option.label}」`;
        pushTexts(
          out,
          optSource,
          option.label,
          ...optionFlagTags(option).map(formatSequelFlagTag),
          option.impactSummary,
          ...option.effects.flatMap(effect => [DESTINY_AXIS_LABELS[effect.axis], effect.note]),
        );
      }
    } else if (block.kind === 'branch') {
      const branchSource = `${src} · 分支「${block.condition}」`;
      pushTexts(out, branchSource, block.condition);
      pushTexts(out, `${branchSource} · 注释`, block.note);
    }
  });
}

function collectSceneTexts(scene: SequelScene, owner: string, out: SequelTextEntry[]): void {
  const source = `${owner} · ${SCENE_PHASE_LABELS[scene.phase]}「${scene.title}」`;
  pushTexts(out, source, SCENE_PHASE_LABELS[scene.phase], scene.title, scene.map, ...scene.cast, scene.trigger);
  collectBlockTexts(scene.blocks, source, out);
}

export function collectEntityTexts(entity: SequelTextEntity, out: SequelTextEntry[] = []): SequelTextEntry[] {
  if (entity.kind === 'overview') {
    const { input } = entity;
    for (const ch of input.chapters) {
      pushTexts(out, `总览 · 篇章「${ch.shortLabel}」`, ch.shortLabel, ch.title, ch.subtitle, ch.coreQuestion, ch.emotionalArc);
    }
    for (const t of input.worldTruths) {
      pushTexts(out, `总览 · 世界真相「${t.title}」`, t.title, t.summary, ...t.details, ...t.connectedOriginalQuests);
    }
    for (const a of input.destinyAxes) {
      pushTexts(out, `总览 · 命运轴「${a.label}」`, a.label, a.meaning, a.howEarned, a.payoff);
    }
    for (const f of input.characterFates) {
      pushTexts(out, `总览 · 角色账本「${f.name}」`, f.name, f.faction, f.fixedFate, f.branchingFate, f.coreChapters);
    }
    return out;
  }

  if (entity.kind === 'hook') {
    const { hook } = entity;
    const src = `前期插桩 #${hook.originalOrder}「${hook.originalTitle}」`;
    pushTexts(
      out, src, hook.originalTitle, hook.originalGroup, hook.chapterHint,
      hook.map, ...hook.cast, hook.insertContext, hook.designIntent, hook.callbackSummary,
    );
    collectBlockTexts(hook.blocks, src, out);
    return out;
  }

  if (entity.kind === 'quest') {
    const { quest } = entity;
    const src = `续篇 S${quest.order}「${quest.title}」`;
    pushTexts(
      out, src, quest.actTitle, quest.title, quest.gameplayType, quest.acceptCondition,
      ...quest.goals, ...quest.maps, quest.delivery, quest.description, quest.summary,
      ...(quest.callbacks ?? []), ...(quest.assetChecks ?? []),
    );
    for (const scene of quest.scenes) collectSceneTexts(scene, src, out);
    return out;
  }

  const { ending } = entity;
  const src = `结局 ${ending.order}「${ending.title}」`;
  pushTexts(out, src, ending.title, ending.subtitle, ending.toneLabel, ...ending.requirements, ending.summary);
  for (const scene of ending.scenes) collectSceneTexts(scene, src, out);
  for (const card of ending.epilogueCards) {
    collectEpilogueCardTexts(card, `${src} · 后日谈「${card.character}」`, out);
  }
  return out;
}

function collectEpilogueCardTexts(card: EpilogueCard, cardSrc: string, out: SequelTextEntry[]): void {
  pushTexts(out, cardSrc, card.character, card.role, card.text);
  if (!card.variants) return;
  for (const variant of card.variants) {
    if (variant.then) collectEpilogueCardTexts(variant.then, cardSrc, out);
    if (variant.otherwise) collectEpilogueCardTexts(variant.otherwise, cardSrc, out);
  }
}

function buildSearchText(entries: readonly SequelTextEntry[], extras: readonly string[] = []): string {
  const parts = [...extras];
  for (const entry of entries) {
    const visible = entry.allowMarkup ? plainText(entry.text) : entry.text;
    if (visible.trim().length > 0) parts.push(visible);
  }
  return parts.join('\n').toLowerCase();
}

function createNavItem(
  selection: SequelSelection,
  code: string,
  title: string,
  filterGroup: Exclude<SequelFilter, 'all'>,
): SequelNavItem {
  return { selection, key: selectionKey(selection), hash: selectionToHash(selection), code, title, filterGroup };
}

function countScenesMetrics(scenes: readonly SequelScene[]): BlockMetrics {
  let dialogueLines = 0;
  let choicePoints = 0;
  for (const scene of scenes) {
    const metrics = countBlockMetrics(scene.blocks);
    dialogueLines += metrics.dialogueLines;
    choicePoints += metrics.choicePoints;
  }
  return { dialogueLines, choicePoints };
}

export function buildSequelWorkbench(input: SequelWorkbenchInput): SequelWorkbench {
  const chaptersById = new Map(input.chapters.map(chapter => [chapter.id, chapter] as const));

  const overviewTitle = '续篇总览 · 世界真相与角色账本';
  const overview: SequelOverviewSummary = {
    kind: 'overview',
    title: overviewTitle,
    subtitle: `${input.chapters.length} 个篇章 · ${input.worldTruths.length} 条世界真相 · ${input.characterFates.length} 位核心角色`,
    nav: createNavItem({ kind: 'overview' }, '总览', overviewTitle, 'overview'),
    searchText: buildSearchText(collectEntityTexts({ kind: 'overview', input }), [
      '总览与世界设定', '四章蓝图', '世界真相', '命运隐藏轴', '角色命运账本',
    ]),
  };

  const hooks: EarlyHookSummary[] = input.earlyHooks.map((hook, idx) => ({
    kind: 'hook',
    id: hook.id,
    index: idx + 1,
    hook,
    ...countBlockMetrics(hook.blocks),
    nav: createNavItem({ kind: 'hook', id: hook.id }, `桩${idx + 1}`, `原#${hook.originalOrder} ${hook.originalTitle}`, 'hooks'),
    searchText: buildSearchText(collectEntityTexts({ kind: 'hook', hook }), [
      `#${hook.originalOrder}`,
      ...hook.callbackQuestOrders.map(order => `S${order}`),
    ]),
  }));
  const hookById = new Map(hooks.map(summary => [summary.id, summary] as const));

  const quests: SequelQuestSummary[] = input.quests.map(quest => {
    const chapterLabel = chaptersById.get(quest.chapter)?.shortLabel ?? SEQUEL_FILTER_LABELS[quest.chapter];
    const kindLabel = quest.kind === 'main' ? '主线' : '支线';
    return {
      kind: 'quest',
      order: quest.order,
      id: quest.id,
      chapter: quest.chapter,
      chapterLabel,
      kindLabel,
      quest,
      sceneCount: quest.scenes.length,
      ...countScenesMetrics(quest.scenes),
      nav: createNavItem({ kind: 'quest', order: quest.order }, `S${quest.order}`, quest.title, quest.chapter),
      searchText: buildSearchText(collectEntityTexts({ kind: 'quest', quest }), [`S${quest.order}`, chapterLabel, kindLabel]),
    };
  });

  const questByOrder = new Map<number, SequelQuestSummary>();
  const questsByChapter = new Map<SequelChapterId, SequelQuestSummary[]>(
    SEQUEL_CHAPTER_ORDER.map(chapterId => [chapterId, []]),
  );
  let mainQuests = 0;
  let sideQuests = 0;
  for (const summary of quests) {
    questByOrder.set(summary.order, summary);
    questsByChapter.get(summary.chapter)?.push(summary);
    if (summary.quest.kind === 'main') mainQuests += 1;
    else sideQuests += 1;
  }

  const endings: SequelEndingSummary[] = input.endings.map(ending => ({
    kind: 'ending',
    id: ending.id,
    order: ending.order,
    ending,
    sceneCount: ending.scenes.length,
    ...countScenesMetrics(ending.scenes),
    epilogueCount: ending.epilogueCards.length,
    nav: createNavItem({ kind: 'ending', id: ending.id }, `局${ending.order}`, ending.title, 'endings'),
    searchText: buildSearchText(collectEntityTexts({ kind: 'ending', ending }), [`结局${ending.order}`]),
  }));
  const endingById = new Map(endings.map(summary => [summary.id, summary] as const));

  const allMetricSummaries: readonly BlockMetrics[] = [...hooks, ...quests, ...endings];
  let totalDialogueLines = 0;
  let totalChoicePoints = 0;
  for (const summary of allMetricSummaries) {
    totalDialogueLines += summary.dialogueLines;
    totalChoicePoints += summary.choicePoints;
  }

  const orderedSelections: SequelNavItem[] = [
    overview.nav,
    ...hooks.map(summary => summary.nav),
    ...quests.map(summary => summary.nav),
    ...endings.map(summary => summary.nav),
  ];

  const filterCounts: Record<SequelFilter, number> = {
    all: orderedSelections.length,
    overview: 1,
    hooks: hooks.length,
    ch1: questsByChapter.get('ch1')?.length ?? 0,
    ch2: questsByChapter.get('ch2')?.length ?? 0,
    'ch2-side': questsByChapter.get('ch2-side')?.length ?? 0,
    ch3: questsByChapter.get('ch3')?.length ?? 0,
    ch4: questsByChapter.get('ch4')?.length ?? 0,
    endings: endings.length,
  };

  return {
    input, overview, chaptersById, hooks, hookById, quests, questsByChapter, questByOrder,
    endings, endingById, orderedSelections,
    stats: {
      totalItems: orderedSelections.length,
      totalQuests: quests.length,
      mainQuests,
      sideQuests,
      earlyHooks: hooks.length,
      endings: endings.length,
      totalDialogueLines,
      totalChoicePoints,
      filterCounts,
    },
  };
}

function matchesQuery(searchText: string, tokens: readonly string[]): boolean {
  return tokens.every(token => searchText.includes(token));
}

export function filterSequelWorkbench(
  workbench: SequelWorkbench,
  filter: SequelFilter,
  query: string,
): FilteredSequelItems {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(token => token.length > 0);
  const showOverview = (filter === 'all' || filter === 'overview') && matchesQuery(workbench.overview.searchText, tokens);
  const hooks = filter === 'all' || filter === 'hooks'
    ? workbench.hooks.filter(summary => matchesQuery(summary.searchText, tokens))
    : [];

  const questsByChapter = new Map<SequelChapterId, readonly SequelQuestSummary[]>();
  const orderedSelections: SequelNavItem[] = [];
  if (showOverview) orderedSelections.push(workbench.overview.nav);
  for (const hook of hooks) orderedSelections.push(hook.nav);

  for (const chapterId of SEQUEL_CHAPTER_ORDER) {
    if (filter !== 'all' && filter !== chapterId) {
      questsByChapter.set(chapterId, []);
      continue;
    }
    const chapterPool = workbench.questsByChapter.get(chapterId) ?? [];
    const matched = tokens.length === 0 ? chapterPool : chapterPool.filter(summary => matchesQuery(summary.searchText, tokens));
    questsByChapter.set(chapterId, matched);
    for (const quest of matched) orderedSelections.push(quest.nav);
  }

  const endings = filter === 'all' || filter === 'endings'
    ? workbench.endings.filter(summary => matchesQuery(summary.searchText, tokens))
    : [];
  for (const ending of endings) orderedSelections.push(ending.nav);

  return { showOverview, hooks, questsByChapter, endings, orderedSelections, visibleCount: orderedSelections.length };
}

export function findSelectionNeighbors(
  workbench: SequelWorkbench,
  current: SequelSelection,
  pool?: readonly SequelNavItem[],
): SequelSelectionNeighbors {
  const targetKey = selectionKey(current);
  const candidatePool = pool && pool.some(item => item.key === targetKey) ? pool : workbench.orderedSelections;
  const index = candidatePool.findIndex(item => item.key === targetKey);
  if (index < 0) return { index: -1, total: candidatePool.length };
  return {
    prev: index > 0 ? candidatePool[index - 1] : undefined,
    next: index + 1 < candidatePool.length ? candidatePool[index + 1] : undefined,
    index,
    total: candidatePool.length,
  };
}
