import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHAPTER1_QUESTS,
  CHAPTER2_QUESTS,
  CHAPTER2_SIDE_QUESTS,
  CHAPTER3_PART_A_QUESTS,
  CHAPTER3_PART_B_QUESTS,
  CHAPTER4_QUESTS,
  CHARACTER_FATES,
  DESTINY_AXES,
  EARLY_CHOICE_HOOKS,
  SEQUEL_CHAPTERS,
  SEQUEL_ENDINGS,
  SEQUEL_QUESTS,
  WORLD_TRUTHS,
  type EarlyChoiceHook,
  type SequelEnding,
  type SequelEndingId,
  type SequelQuest,
  type SequelScriptBlock,
} from '../tools/warrior-viewer/sequel/index.ts';
import {
  collectAllSequelDisplayTexts,
  findInternalIdLeaks,
  findStyleGuideViolations,
} from '../tools/warrior-viewer/sequel-audit.ts';
import {
  buildSequelWorkbench,
  countBlocksChoicePoints,
  countBlocksDialogueLines,
  filterSequelWorkbench,
  findSelectionNeighbors,
  formatSequelFlagTag,
  hasSelection,
  isSequelFilter,
  optionFlagTags,
  parseSelectionHash,
  selectionKey,
  selectionToHash,
  visitBlocks,
} from '../tools/warrior-viewer/sequel-model.ts';
import { conditionText, type NameBook } from '../tools/warrior-viewer/quest-format.ts';

const workbench = buildSequelWorkbench({
  chapters: SEQUEL_CHAPTERS,
  worldTruths: WORLD_TRUTHS,
  destinyAxes: DESTINY_AXES,
  characterFates: CHARACTER_FATES,
  earlyHooks: EARLY_CHOICE_HOOKS,
  quests: SEQUEL_QUESTS,
  endings: SEQUEL_ENDINGS,
});

const EMPTY_NAME_BOOK: NameBook = {
  questOrder: [],
  questTitles: {},
  questGroups: {},
  maps: {},
  actors: {},
  items: {},
  enemies: {},
  classes: {},
  events: {},
  choices: {},
  encounters: {},
  flags: {},
};

test('续篇任务总量 70 条，order 连续 1..70，ID 为唯一 seq-01..seq-70，各章节数量准确', () => {
  assert.equal(CHAPTER1_QUESTS.length, 14, '第一章应包含 14 条任务');
  assert.equal(CHAPTER2_QUESTS.length, 18, '第二章主线应包含 18 条任务');
  assert.equal(CHAPTER2_SIDE_QUESTS.length, 6, '兽人支线应包含 6 条任务');
  assert.equal(
    CHAPTER3_PART_A_QUESTS.length + CHAPTER3_PART_B_QUESTS.length,
    20,
    '第三章上下半程合计应包含 20 条任务',
  );
  assert.equal(CHAPTER4_QUESTS.length, 12, '第四章应包含 12 条任务');
  assert.equal(SEQUEL_QUESTS.length, 70, 'SEQUEL_QUESTS 合计应为 70 条');

  const seenIds = new Set<string>();
  const chapterCounts = new Map<string, number>();

  for (let i = 0; i < SEQUEL_QUESTS.length; i++) {
    const quest = SEQUEL_QUESTS[i];
    const expectedOrder = i + 1;
    const expectedId = `seq-${String(expectedOrder).padStart(2, '0')}`;
    assert.equal(quest.order, expectedOrder, `第 ${expectedOrder} 条任务 order 异常：${quest.id}`);
    assert.equal(quest.id, expectedId, `第 ${expectedOrder} 条任务 ID 应为 ${expectedId}，实际 ${quest.id}`);
    assert.equal(seenIds.has(quest.id), false, `任务 ID 重复：${quest.id}`);
    seenIds.add(quest.id);
    chapterCounts.set(quest.chapter, (chapterCounts.get(quest.chapter) ?? 0) + 1);
  }

  assert.equal(chapterCounts.get('ch1'), 14);
  assert.equal(chapterCounts.get('ch2'), 18);
  assert.equal(chapterCounts.get('ch2-side'), 6);
  assert.equal(chapterCounts.get('ch3'), 20);
  assert.equal(chapterCounts.get('ch4'), 12);
});

test('前期主线插桩 7 处，原任务序号与续篇回收序号全部有效', () => {
  const expectedOriginalOrders = [13, 58, 62, 112, 167, 247, 248];
  assert.equal(EARLY_CHOICE_HOOKS.length, 7, '前期主线插桩应为 7 处');

  const actualOrders = EARLY_CHOICE_HOOKS.map(hook => hook.originalOrder).sort((a, b) => a - b);
  assert.deepEqual(actualOrders, expectedOriginalOrders);

  const seenHookIds = new Set<string>();
  for (const hook of EARLY_CHOICE_HOOKS) {
    assert.ok(hook.id.trim().length > 0, '插桩 id 不能为空');
    assert.equal(seenHookIds.has(hook.id), false, `插桩 id 重复：${hook.id}`);
    seenHookIds.add(hook.id);

    assert.ok(hook.originalTitle.trim().length > 0, `${hook.id} 缺少 originalTitle`);
    assert.ok(hook.map.trim().length > 0, `${hook.id} 缺少 map`);
    assert.ok(hook.cast.length > 0, `${hook.id} 缺少 cast`);
    assert.ok(hook.insertContext.trim().length > 0, `${hook.id} 缺少 insertContext`);
    assert.ok(hook.designIntent.trim().length > 0, `${hook.id} 缺少 designIntent`);
    assert.ok(hook.callbackSummary.trim().length > 0, `${hook.id} 缺少 callbackSummary`);
    assert.ok(hook.blocks.length > 0, `${hook.id} 缺少剧本 blocks`);
    assert.ok(countBlocksDialogueLines(hook.blocks) > 0, `${hook.id} 对白行数应大于 0`);
    assert.ok(countBlocksChoicePoints(hook.blocks) > 0, `${hook.id} 应包含至少 1 个抉择节点`);

    assert.ok(hook.callbackQuestOrders.length > 0, `${hook.id} 缺少续篇回收任务序号`);
    for (const order of hook.callbackQuestOrders) {
      assert.ok(
        Number.isInteger(order) && order >= 1 && order <= 70,
        `${hook.id} 包含非法续篇回收序号：${order}`,
      );
      assert.ok(workbench.questByOrder.has(order), `${hook.id} 指向不存在的续篇任务 S${order}`);
    }
  }
});

test('四条多结局（true / bittersweet / dark / winter）结构完整且每条后日谈不少于 10 张', () => {
  const expectedIds: readonly SequelEndingId[] = ['true', 'bittersweet', 'dark', 'winter'];
  assert.equal(SEQUEL_ENDINGS.length, 4, '续篇结局应为 4 条');
  assert.deepEqual(
    SEQUEL_ENDINGS.map(ending => ending.id),
    expectedIds,
    '结局 ID 集合与顺序应为 true / bittersweet / dark / winter',
  );

  for (const ending of SEQUEL_ENDINGS) {
    assert.ok(ending.title.trim().length > 0, `结局 ${ending.id} 缺少 title`);
    assert.ok(ending.subtitle.trim().length > 0, `结局 ${ending.id} 缺少 subtitle`);
    assert.ok(ending.toneLabel.trim().length > 0, `结局 ${ending.id} 缺少 toneLabel`);
    assert.ok(ending.requirements.length > 0, `结局 ${ending.id} 缺少触发条件`);
    assert.ok(ending.summary.trim().length > 0, `结局 ${ending.id} 缺少 summary`);
    assert.ok(ending.scenes.length > 0, `结局 ${ending.id} 缺少演出场景`);

    let dialogueLines = 0;
    for (const scene of ending.scenes) {
      assert.ok(scene.title.trim().length > 0, `结局 ${ending.id} 存在无标题场景`);
      assert.ok(scene.map.trim().length > 0, `结局 ${ending.id} 场景「${scene.title}」缺少 map`);
      assert.ok(scene.blocks.length > 0, `结局 ${ending.id} 场景「${scene.title}」blocks 为空`);
      dialogueLines += countBlocksDialogueLines(scene.blocks);
    }
    assert.ok(dialogueLines > 0, `结局 ${ending.id} 总对白行数应大于 0`);

    assert.ok(
      ending.epilogueCards.length >= 10,
      `结局 ${ending.id} 后日谈卡片不足 10 张（实际 ${ending.epilogueCards.length} 张）`,
    );
    for (const card of ending.epilogueCards) {
      assert.ok(card.character.trim().length > 0, `结局 ${ending.id} 后日谈卡片缺少 character`);
      assert.ok(card.role.trim().length > 0, `结局 ${ending.id} 后日谈「${card.character}」缺少 role`);
      assert.ok(card.text.trim().length > 0, `结局 ${ending.id} 后日谈「${card.character}」缺少 text`);
    }
  }
});

test('全部 70 条续篇任务均具备完整场景、地图、非空节点与对白行数', () => {
  for (const quest of SEQUEL_QUESTS) {
    assert.ok(quest.title.trim().length > 0, `S${quest.order} 缺少 title`);
    assert.ok(quest.actTitle.trim().length > 0, `S${quest.order} 缺少 actTitle`);
    assert.ok(quest.gameplayType.trim().length > 0, `S${quest.order} 缺少 gameplayType`);
    assert.ok(quest.acceptCondition.trim().length > 0, `S${quest.order} 缺少 acceptCondition`);
    assert.ok(quest.goals.length > 0, `S${quest.order} 缺少 goals`);
    assert.ok(quest.maps.length > 0, `S${quest.order} 缺少 maps`);
    assert.ok(quest.delivery.trim().length > 0, `S${quest.order} 缺少 delivery`);
    assert.ok(quest.description.trim().length > 0, `S${quest.order} 缺少 description`);
    assert.ok(quest.summary.trim().length > 0, `S${quest.order} 缺少 summary`);
    assert.ok(quest.scenes.length > 0, `S${quest.order}「${quest.title}」缺少 scenes`);

    let totalLines = 0;
    for (const scene of quest.scenes) {
      assert.ok(scene.title.trim().length > 0, `S${quest.order} 存在空标题场景`);
      assert.ok(scene.map.trim().length > 0, `S${quest.order} 场景「${scene.title}」缺少 map`);
      assert.ok(scene.blocks.length > 0, `S${quest.order} 场景「${scene.title}」blocks 为空`);
      totalLines += countBlocksDialogueLines(scene.blocks);
    }
    assert.ok(totalLines > 0, `S${quest.order}「${quest.title}」总对白与旁白行数应大于 0`);
  }
});

test('零内部 ID 与原始控制码泄露，且全部选项 flagTag 均映射为可读中文', () => {
  const displayEntries = collectAllSequelDisplayTexts(workbench);
  assert.ok(displayEntries.length > 500, '应收集到完整的续篇展示文本集合');

  const leaks = findInternalIdLeaks(workbench);
  assert.equal(
    leaks.length,
    0,
    `发现 ${leaks.length} 处内部 ID 或原始控制码泄露：\n${leaks
      .slice(0, 10)
      .map(v => `  - [${v.source}] 命中 "${v.matched}"：${v.text}`)
      .join('\n')}`,
  );

  const seenFlagTags = new Set<string>();
  const collectTags = (blocks: readonly SequelScriptBlock[]): void => {
    visitBlocks(blocks, '', block => {
      if (block.kind !== 'choice') return;
      for (const option of block.options) {
        for (const tag of optionFlagTags(option)) seenFlagTags.add(tag);
      }
    });
  };
  for (const hook of EARLY_CHOICE_HOOKS) collectTags(hook.blocks);
  for (const quest of SEQUEL_QUESTS) for (const scene of quest.scenes) collectTags(scene.blocks);
  for (const ending of SEQUEL_ENDINGS) for (const scene of ending.scenes) collectTags(scene.blocks);

  assert.ok(seenFlagTags.size > 0, '续篇剧本应包含选项标记');
  for (const tag of seenFlagTags) {
    const label = formatSequelFlagTag(tag);
    assert.notEqual(label, tag, `选项标记 ${tag} 未映射到中文文案`);
    assert.match(label, /[\u4e00-\u9fff]/, `选项标记 ${tag} 映射结果应包含中文：${label}`);
    assert.doesNotMatch(label, /[A-Za-z]|story:/, `选项标记 ${tag} 映射结果不应含英文或前缀：${label}`);
  }
  assert.equal(formatSequelFlagTag('ch4_reach_for_kesar'), '向坠落的凯萨尔伸手');
});

test('全部对白、旁白与黑幕严格遵守 docs/dialogue-style-guide.md 禁用词与凯恩口吻约束', () => {
  const violations = findStyleGuideViolations(workbench);
  assert.equal(
    violations.length,
    0,
    `发现 ${violations.length} 处对白风格违规：\n${violations
      .slice(0, 15)
      .map(v => `  - [${v.kind}] ${v.source}（${v.speaker ?? ''}）命中「${v.matched}」：${v.text}`)
      .join('\n')}`,
  );
});

test('审计函数可覆盖总览、插桩、任务与结局全部分区，检出对白/旁白/黑幕违规与内部 ID 泄露', () => {
  const sampleHook: EarlyChoiceHook = {
    id: 'hook-test',
    originalOrder: 1,
    originalTitle: '测试插桩',
    originalGroup: '测试组',
    chapterHint: '第一章',
    map: '卡姆兰',
    cast: ['凯恩'],
    insertContext: '测试时机',
    designIntent: '测试意图',
    callbackSummary: '测试回收',
    callbackQuestOrders: [99],
    blocks: [
      { kind: 'narration', text: '他们顺路经过城门。' },
      { kind: 'dialogue', speaker: '路人', text: '去查查 event-42 的去向。' },
    ],
  };

  const sampleQuest: SequelQuest = {
    id: 'seq-99',
    order: 99,
    chapter: 'ch1',
    actTitle: '测试幕',
    title: '测试任务',
    kind: 'main',
    gameplayType: '剧情对话',
    acceptCondition: '无',
    goals: ['推进剧情'],
    maps: ['雪之精灵部落'],
    delivery: '自动交付',
    description: '包含泄露标识 quest-123 的描述',
    summary: '用于验证审计函数',
    scenes: [
      {
        phase: 'accept',
        title: '测试场景',
        map: '雪之精灵部落',
        cast: ['凯恩', '路人'],
        blocks: [
          {
            kind: 'dialogue',
            speaker: '路人',
            text: '$R合法高亮$B与&N换行不应误报，但$Z非法控制码应被拦下。请问你往哪里走？这把短刃掉了。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '$G（合法灰绿独白与&P换拍应放行。）$B',
          },
          {
            kind: 'dialogue',
            speaker: '路人',
            text: '这儿的魔物——可不好对付。',
          },
          {
            kind: 'choice',
            prompt: '怎么回应？',
            options: [
              {
                label: '顺口答应',
                effects: [{ axis: 'humanity', delta: 1 }],
                impactSummary: '触发 story:test',
                blocks: [
                  { kind: 'dialogue', speaker: '凯恩', text: '麻烦您让开，先问过我的刀。' },
                  { kind: 'dialogue', speaker: '路人', text: '既然顺路，清干净就回来交差吧。' },
                ],
              },
            ],
          },
        ],
      },
    ],
  };

  const sampleEnding: SequelEnding = {
    id: 'true',
    order: 1,
    title: '测试结局',
    subtitle: '副标题',
    toneLabel: '测试基调',
    requirements: ['测试条件'],
    summary: '测试摘要',
    scenes: [
      {
        phase: 'after',
        title: '终幕',
        map: '雪之精灵部落',
        cast: ['凯恩'],
        blocks: [
          { kind: 'screen', text: '风雪之中，无人折返。' },
        ],
      },
    ],
    epilogueCards: [
      {
        character: '测试角色',
        role: '同伴',
        text: '留下控制码&N的尾声。',
        variants: [
          {
            conditionKey: 'orc-alliance-secured',
            then: { character: '测试角色', role: '同伴', text: '触发 complete:test 的变体尾声。' },
          },
        ],
      },
    ],
  };

  const synthetic = buildSequelWorkbench({
    chapters: SEQUEL_CHAPTERS,
    worldTruths: [
      {
        id: 'truth-test',
        title: '测试真相',
        summary: '涉及 npc-old-guard 的秘密',
        details: ['无泄露详情'],
        connectedOriginalQuests: [],
      },
    ],
    destinyAxes: [
      {
        axis: 'humanity',
        label: '人心',
        meaning: '含义',
        howEarned: '途径',
        payoff: '关联 offer:test',
      },
    ],
    characterFates: [
      {
        name: '测试人物',
        faction: '阵营',
        fixedFate: '固定走向',
        branchingFate: '击败 enemy-slime-1 后分叉',
        coreChapters: '第一章',
      },
    ],
    earlyHooks: [sampleHook],
    quests: [sampleQuest],
    endings: [sampleEnding],
  });

  const styleHits = findStyleGuideViolations(synthetic);
  assert.ok(styleHits.some(v => v.kind === 'style-kane' && v.matched === '麻烦您'));
  assert.ok(styleHits.some(v => v.kind === 'style-kane' && v.matched === '我的刀'));
  assert.ok(styleHits.some(v => v.kind === 'style-dialogue' && v.speaker === '系统旁白' && v.matched === '顺路'));
  assert.ok(styleHits.some(v => v.kind === 'style-dialogue' && v.speaker === '路人' && v.matched === '顺路'));
  assert.ok(styleHits.some(v => v.kind === 'style-dialogue' && v.matched === '清干净'));
  assert.ok(styleHits.some(v => v.kind === 'style-dialogue' && v.matched === '交差'));
  assert.ok(styleHits.some(v => v.kind === 'style-dialogue' && v.speaker === '黑幕旁白' && v.matched === '折返'));
  assert.ok(styleHits.some(v => v.kind === 'style-dialogue' && v.speaker === '路人' && v.matched === '这儿'));
  assert.ok(styleHits.some(v => v.kind === 'style-dialogue' && v.speaker === '路人' && v.matched === '魔物'));
  assert.ok(styleHits.some(v => v.kind === 'style-dialogue' && v.speaker === '路人' && v.matched === '——'));
  assert.equal(
    styleHits.some(v => v.speaker === '路人' && (v.matched === '请问' || v.matched === '短刃')),
    false,
    '凯恩限定禁用词不应误伤非凯恩角色',
  );

  const leakHits = findInternalIdLeaks(synthetic);
  for (const expectedMatch of ['npc-', 'offer:', 'enemy-', 'event-', 'quest-', 'story:', '&N', '$Z', 'complete:']) {
    assert.ok(
      leakHits.some(v => v.matched === expectedMatch),
      `应检出内部标识/控制码泄露 ${expectedMatch}`,
    );
  }
  assert.equal(
    leakHits.some(v => v.text.includes('$G（合法灰绿独白与&P换拍应放行。）$B')),
    false,
    '对白内合法控制码（$G/$B/&P 等）不应误报为控制码泄露',
  );
});

test('buildSequelWorkbench 统计、筛选计数、搜索、哈希路由与上一条/下一条顺序正确', () => {
  const { stats } = workbench;
  assert.equal(stats.totalQuests, 70);
  assert.equal(stats.mainQuests, 64);
  assert.equal(stats.sideQuests, 6);
  assert.equal(stats.earlyHooks, 7);
  assert.equal(stats.endings, 4);
  assert.equal(stats.totalItems, 1 + 7 + 70 + 4);
  assert.ok(stats.totalDialogueLines > 0);
  assert.ok(stats.totalChoicePoints > 0);

  assert.deepEqual(stats.filterCounts, {
    all: 82,
    overview: 1,
    hooks: 7,
    ch1: 14,
    ch2: 18,
    'ch2-side': 6,
    ch3: 20,
    ch4: 12,
    endings: 4,
  });

  assert.equal(workbench.orderedSelections.length, 82);
  assert.equal(workbench.orderedSelections[0].key, 'overview');
  assert.equal(workbench.orderedSelections[1].key, 'hook-1');
  assert.equal(workbench.orderedSelections[1].hash, '#hook-1');
  assert.equal(workbench.orderedSelections[1].filterGroup, 'hooks');
  assert.equal(workbench.orderedSelections[8].key, 'S1');
  assert.equal(workbench.orderedSelections[77].key, 'S70');
  assert.equal(workbench.orderedSelections[78].key, 'ending-true');
  assert.equal(workbench.orderedSelections[81].key, 'ending-winter');

  const firstNav = findSelectionNeighbors(workbench, { kind: 'overview' });
  assert.equal(firstNav.index, 0);
  assert.equal(firstNav.prev, undefined);
  assert.equal(firstNav.next?.key, 'hook-1');

  const lastNav = findSelectionNeighbors(workbench, { kind: 'ending', id: 'winter' });
  assert.equal(lastNav.index, 81);
  assert.equal(lastNav.next, undefined);
  assert.equal(lastNav.prev?.key, 'ending-dark');

  const midNav = findSelectionNeighbors(workbench, { kind: 'quest', order: 1 });
  assert.equal(midNav.prev?.filterGroup, 'hooks');
  assert.equal(midNav.next?.key, 'S2');

  const ch2SideOnly = filterSequelWorkbench(workbench, 'ch2-side', '');
  assert.equal(ch2SideOnly.visibleCount, 6);
  assert.equal(ch2SideOnly.showOverview, false);
  assert.equal(ch2SideOnly.hooks.length, 0);
  assert.equal(ch2SideOnly.endings.length, 0);
  assert.equal(
    ch2SideOnly.orderedSelections[0],
    ch2SideOnly.questsByChapter.get('ch2-side')?.[0]?.nav,
  );

  const orcSearch = filterSequelWorkbench(workbench, 'all', '沃尔达克');
  assert.ok(orcSearch.visibleCount > 0, '搜索「沃尔达克」应命中总览与相关任务');

  const emptySearch = filterSequelWorkbench(workbench, 'all', '不可能存在的续篇测试关键词XYZ');
  assert.equal(emptySearch.visibleCount, 0);

  assert.equal(selectionToHash({ kind: 'hook', id: 'hook-1' }), '#hook-1');
  assert.deepEqual(parseSelectionHash(workbench, '#hook-1'), { kind: 'hook', id: 'hook-1' });
  assert.equal(parseSelectionHash(workbench, '#hook-hook-1'), undefined);

  const sampleSelections = [
    { kind: 'overview' } as const,
    { kind: 'hook', id: EARLY_CHOICE_HOOKS[0].id } as const,
    { kind: 'quest', order: 1 } as const,
    { kind: 'quest', order: 70 } as const,
    { kind: 'ending', id: 'true' } as const,
  ];
  for (const sel of sampleSelections) {
    assert.equal(hasSelection(workbench, sel), true);
    const hash = selectionToHash(sel);
    const parsed = parseSelectionHash(workbench, hash);
    assert.ok(parsed, `应能解析合法哈希 ${hash}`);
    assert.equal(selectionKey(parsed), selectionKey(sel));
  }
  assert.equal(hasSelection(workbench, { kind: 'hook', id: 'hook-999' }), false);
  assert.equal(hasSelection(workbench, { kind: 'quest', order: 999 }), false);
  assert.equal(isSequelFilter('ch2-side'), true);
  assert.equal(isSequelFilter('not-a-filter'), false);
  assert.equal(parseSelectionHash(workbench, '#S0'), undefined);
  assert.equal(parseSelectionHash(workbench, '#S999'), undefined);
  assert.equal(parseSelectionHash(workbench, '#hook-unknown'), undefined);
  assert.equal(parseSelectionHash(workbench, '#ending-unknown'), undefined);
});

test('conditionText 正确处理 flag-count 空白标签、精确相等、空列表与负权重边界', () => {
  assert.equal(
    conditionText(
      {
        type: 'flag-count',
        flags: [{ flag: 'story:sequel:bane-spared' }],
        atLeast: 2,
        atMost: 2,
        label: '  人心值  ',
      },
      EMPTY_NAME_BOOK,
    ),
    '「人心值」恰好为 2',
  );
  assert.equal(
    conditionText(
      {
        type: 'flag-count',
        flags: [],
        atMost: 0,
        label: '   ',
      },
      EMPTY_NAME_BOOK,
    ),
    '累计项不超过 0',
  );
  assert.equal(
    conditionText(
      {
        type: 'flag-count',
        flags: [
          { flag: 'story:sequel:bane-spared', weight: 2 },
          { flag: 'story:sequel:bane-killed', weight: -2 },
        ],
        atLeast: 0,
      },
      EMPTY_NAME_BOOK,
    ),
    '累计（「留贝恩活口」×2、「处决贝恩」×（-2））达到 0',
  );
});
