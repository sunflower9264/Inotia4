import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { BattleCatalog } from '../src/domain/battle.ts';
import type { Campaign } from '../src/domain/campaign.ts';
import type { WorldIndex } from '../src/domain/content.ts';
import type { ItemCatalog } from '../src/domain/items.ts';
import { dialogueSpeakerLabel, type ScriptBlock, type ScriptView } from '../tools/warrior-viewer/quest-script.ts';
import {
  STORY_CHANGES_BASELINE,
  STORY_CHANGES_BASELINE_META,
  WORLD_STORY_MIGRATIONS,
} from '../tools/warrior-viewer/story-changes-baseline.ts';
import { STORY_CHANGES_NOTES } from '../tools/warrior-viewer/story-changes-notes.ts';
import {
  buildStoryChangeQuestDetail,
  buildStoryChangesWorkbench,
  buildWorldMigrationDetail,
  filterStoryChangeQuests,
  filterWorldMigrations,
  type StoryChangeQuestDetail,
  type StoryChangeQuestSummary,
  type WorldMigrationDetail,
  type WorldMigrationSummary,
} from '../tools/warrior-viewer/story-changes-model.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = <T>(relPath: string): T =>
  JSON.parse(fs.readFileSync(path.join(ROOT, 'public', relPath), 'utf8')) as T;

const campaign = readJson<Campaign>('content/campaign.json');
const world = readJson<WorldIndex>('content/world.json');
const items = readJson<ItemCatalog>('content/items.json');
const battle = readJson<BattleCatalog>('content/battle.json');

const workbench = buildStoryChangesWorkbench(campaign, world, items, battle);

const FORBIDDEN_DISPLAY =
  /(?:quest|event|npc|enemy|native-group|barricade|bandit-door|well)-|story:|offer:|complete:|next:|\$[A-Z]|&[NPC]/;

function scriptDisplayTexts(script: ScriptView | undefined, out: string[]): void {
  if (!script) return;
  const walk = (blocks: readonly ScriptBlock[]): void => {
    for (const block of blocks) {
      if (block.type === 'dialogue') {
        out.push(dialogueSpeakerLabel(block));
        out.push(block.runs.map(run => run.text).join(''));
      } else if (block.type === 'direction') {
        out.push(block.label, block.text);
      } else if (block.type === 'effect' || block.type === 'note') {
        out.push(block.text);
      } else if (block.type === 'choice') {
        out.push(block.prompt);
        if (block.description) out.push(block.description);
        for (const opt of block.options) {
          out.push(opt.label);
          walk(opt.lines);
        }
      } else if (block.type === 'branch') {
        out.push(block.condition);
        walk(block.then);
        walk(block.otherwise);
      }
    }
  };
  walk(script.blocks);
}

function questSummaryDisplayTexts(summary: StoryChangeQuestSummary): string[] {
  return [
    summary.title,
    summary.groupTitle,
    summary.kindLabel,
    summary.categoryLabel,
    summary.batchLabel,
    ...summary.tagLabels,
    summary.originalSummary,
    summary.currentSummary,
    summary.questWorkbenchHref,
  ];
}

function questDetailDisplayTexts(detail: StoryChangeQuestDetail): string[] {
  const out: string[] = [
    ...questSummaryDisplayTexts(detail.summary),
    ...detail.highlights,
    detail.completeTextStatusLabel,
    detail.questWorkbenchHref,
    detail.originalFacts.completion,
    ...detail.originalFacts.goals,
    detail.originalFacts.handover,
    detail.originalFacts.activePlaces,
    detail.originalFacts.dialogueSummary,
    detail.originalFacts.rewardSummary,
    detail.originalFacts.description,
    ...(detail.originalFacts.completeText ? [detail.originalFacts.completeText] : []),
    detail.currentFacts.completion,
    ...detail.currentFacts.goals,
    detail.currentFacts.handover,
    detail.currentFacts.activePlaces,
    detail.currentFacts.dialogueSummary,
    detail.currentFacts.rewardSummary,
    detail.currentFacts.description,
    detail.currentFacts.completeTextNote,
    ...(detail.currentFacts.completeText ? [detail.currentFacts.completeText] : []),
    ...detail.currentFacts.encounters,
  ];
  for (const ev of detail.eventChanges) {
    out.push(ev.changeLabel, ev.title, ev.triggerType, ev.trigger);
    if (ev.condition) out.push(ev.condition);
    scriptDisplayTexts(ev.script, out);
  }
  for (const sc of detail.scriptChanges) {
    out.push(sc.roleLabel, sc.changeLabel, ...sc.beforeSamples, ...sc.afterSamples);
    scriptDisplayTexts(sc.currentScript, out);
  }
  for (const data of detail.dataChanges) {
    out.push(data.kindLabel, data.text);
  }
  return out;
}

function worldMigrationSummaryDisplayTexts(summary: WorldMigrationSummary): string[] {
  return [
    summary.title,
    summary.batchLabel,
    ...summary.tagLabels,
    summary.originalSummary,
    summary.currentSummary,
  ];
}

function worldMigrationDetailDisplayTexts(detail: WorldMigrationDetail): string[] {
  const out: string[] = [
    ...worldMigrationSummaryDisplayTexts(detail.summary),
    ...detail.originalPoints,
    ...detail.currentPoints,
  ];
  for (const link of detail.relatedQuests) out.push(link.title, link.href);
  for (const link of detail.relatedWorldGroups) out.push(link.title, link.href);
  if (detail.externalLink) out.push(detail.externalLink.label, detail.externalLink.href);
  for (const ev of detail.relatedEvents) {
    out.push(ev.changeLabel, ev.title, ev.triggerType, ev.trigger);
    if (ev.condition) out.push(ev.condition);
    scriptDisplayTexts(ev.script, out);
  }
  return out;
}

function detailByQuestId(questId: string): StoryChangeQuestDetail {
  const summary = workbench.quests.find(item => item.questId === questId);
  assert.ok(summary, `未找到任务改动摘要：${questId}`);
  const detail = buildStoryChangeQuestDetail(workbench, summary.order);
  assert.ok(detail, `未找到任务改动详情：${questId} (#${summary.order})`);
  return detail;
}

test('统计口径与基线元数据精确一致，并支持自定义编辑摘要覆写', () => {
  assert.equal(STORY_CHANGES_BASELINE.length, 271);
  assert.equal(WORLD_STORY_MIGRATIONS.length, 5);
  assert.equal(STORY_CHANGES_BASELINE_META.rawOriginalSha, '7f5578b6');
  assert.equal(STORY_CHANGES_BASELINE_META.preOverhaulSha, '5e356d69');
  assert.equal(STORY_CHANGES_BASELINE_META.totalQuestChanges, 271);
  assert.equal(STORY_CHANGES_BASELINE_META.postOverhaulCount, 129);
  assert.equal(STORY_CHANGES_BASELINE_META.preOverhaulOnlyCount, 142);
  assert.equal(STORY_CHANGES_BASELINE_META.completeTextOnlyCount, 54);
  assert.equal(STORY_CHANGES_BASELINE_META.worldMigrationCount, 5);
  assert.equal(workbench.meta.rawOriginalSha, '7f5578b6');
  assert.equal(workbench.meta.preOverhaulSha, '5e356d69');
  assert.equal(workbench.meta.totalQuestChanges, 271);
  assert.equal(workbench.meta.completeTextOnlyCount, 54);
  assert.equal(workbench.meta.worldMigrationCount, 5);
  assert.equal(workbench.counts.totalQuests, 271);
  assert.equal(workbench.counts.totalQuests, STORY_CHANGES_BASELINE_META.totalQuestChanges);
  assert.equal(workbench.counts.completeTextOnlyQuests, 54);
  assert.equal(workbench.counts.completeTextOnlyQuests, STORY_CHANGES_BASELINE_META.completeTextOnlyCount);
  assert.equal(workbench.counts.defaultVisibleQuests, 217);

  assert.equal(workbench.counts.mainOverhaul, 37);
  assert.equal(workbench.counts.memoryOverhaul, 26);
  assert.equal(workbench.counts.endgameOverhaul, 14);
  assert.equal(workbench.counts.postgameOverhaul, 40);
  assert.equal(workbench.counts.sideOverhaul, 43);
  assert.equal(workbench.counts.fusionPolish, 9);
  assert.equal(workbench.counts.sideAll, 52);
  assert.equal(workbench.counts.storyPolishDefault, 88);
  assert.equal(workbench.counts.storyPolishAll, 142);
  assert.equal(workbench.counts.worldMigrations, 5);
  assert.equal(workbench.counts.worldMigrations, STORY_CHANGES_BASELINE_META.worldMigrationCount);

  assert.equal(
    workbench.counts.mainOverhaul
      + workbench.counts.memoryOverhaul
      + workbench.counts.endgameOverhaul
      + workbench.counts.sideOverhaul
      + workbench.counts.fusionPolish
      + workbench.counts.storyPolishAll,
    271,
  );

  // 全部 129 条重构/勘误任务 + 3 条纯第 5 批支线均有独立编辑摘要（共 132 条）
  assert.equal(Object.keys(STORY_CHANGES_NOTES).length, 132);
  const notedQuests = workbench.quests.filter(item => item.hasEditorialNote);
  assert.equal(notedQuests.length, 132);
  for (const item of workbench.quests) {
    if (item.overhaulStage === 'post-v9' || item.batchLabel === '支线第 5 批重制') {
      assert.equal(item.hasEditorialNote, true, `${item.questId} 应命中人工编辑摘要`);
    }
  }

  // notesOverride 优先于自动合成摘要
  const overridden = buildStoryChangesWorkbench(campaign, world, items, battle, {
    'knight-uniform': {
      originalSummary: '手工原版摘要：地下训练场刷 5 个灵魂物质。',
      currentSummary: '手工现版摘要：改为封锁试炼战，奖励新增龙枪武士。',
      highlights: ['试炼封锁战', '龙枪武士职业适配'],
    },
  });
  const kuSummary = overridden.quests.find(item => item.questId === 'knight-uniform');
  assert.ok(kuSummary);
  assert.equal(kuSummary.hasEditorialNote, true);
  assert.equal(kuSummary.originalSummary, '手工原版摘要：地下训练场刷 5 个灵魂物质。');
  assert.equal(kuSummary.currentSummary, '手工现版摘要：改为封锁试炼战，奖励新增龙枪武士。');
  const kuDetail = buildStoryChangeQuestDetail(overridden, kuSummary.order);
  assert.ok(kuDetail);
  assert.deepEqual(kuDetail.highlights, ['试炼封锁战', '龙枪武士职业适配']);
});

test('全部 271 条任务与 5 项世界机制迁移的序号、链接与关联事件均可精确解析', () => {
  assert.equal(workbench.quests.length, STORY_CHANGES_BASELINE.length);
  const seenOrders = new Set<number>();
  let previousOrder = 0;

  for (const summary of workbench.quests) {
    assert.ok(
      Number.isInteger(summary.order) && summary.order >= 1 && summary.order <= campaign.quests.length,
      `${summary.questId} 序号越界：${summary.order}`,
    );
    assert.ok(summary.order > previousOrder, '任务改动列表必须按游玩序号升序排列');
    previousOrder = summary.order;
    assert.equal(seenOrders.has(summary.order), false, `重复序号：${summary.order}`);
    seenOrders.add(summary.order);
    assert.equal(summary.questWorkbenchHref, `./quests.html#${summary.order}`);

    const detail = buildStoryChangeQuestDetail(workbench, summary.order);
    assert.ok(detail, `无法构建 #${summary.order} ${summary.questId} 详情`);
    assert.equal(detail.questWorkbenchHref, `./quests.html#${summary.order}`);
  }

  assert.equal(workbench.worldMigrations.length, WORLD_STORY_MIGRATIONS.length);
  for (const raw of WORLD_STORY_MIGRATIONS) {
    const detail = buildWorldMigrationDetail(workbench, raw.key);
    assert.ok(detail, `无法构建世界机制迁移详情：${raw.key}`);
    assert.equal(detail.relatedQuests.length, raw.relatedQuestIds.length, `${raw.key} 关联任务未全部解析`);
    assert.equal(detail.relatedWorldGroups.length, raw.relatedWorldGroupKeys.length, `${raw.key} 关联世界组未全部解析`);
    assert.equal(detail.relatedEvents.length, raw.relatedEventIds.length, `${raw.key} 关联事件未全部解析`);
    for (const qLink of detail.relatedQuests) {
      assert.match(qLink.href, /^\.\/quests\.html#\d+$/);
    }
    for (const wgLink of detail.relatedWorldGroups) {
      assert.match(wgLink.href, /^\.\/quests\.html#world-[a-z0-9-]+$/);
    }
  }
});

test('零内部标识与控制码泄漏：全量 271 条任务与 5 项世界机制迁移展示文本均干净可读', () => {
  for (const summary of workbench.quests) {
    const detail = buildStoryChangeQuestDetail(workbench, summary.order);
    assert.ok(detail);
    const texts = questDetailDisplayTexts(detail);
    for (const text of texts) {
      assert.doesNotMatch(
        text,
        FORBIDDEN_DISPLAY,
        `任务 #${summary.order}「${summary.title}」展示文本泄漏内部标识或控制码：${text}`,
      );
    }
    assert.ok(summary.originalSummary.trim().length > 0, `任务 #${summary.order} 缺少 originalSummary`);
    assert.ok(summary.currentSummary.trim().length > 0, `任务 #${summary.order} 缺少 currentSummary`);
  }

  for (const migration of workbench.worldMigrations) {
    const detail = buildWorldMigrationDetail(workbench, migration.key);
    assert.ok(detail);
    const texts = worldMigrationDetailDisplayTexts(detail);
    for (const text of texts) {
      assert.doesNotMatch(
        text,
        FORBIDDEN_DISPLAY,
        `世界机制「${migration.title}」展示文本泄漏内部标识或控制码：${text}`,
      );
    }
  }
});

test('分类筛选、完成台词开关与关键词搜索行为精确', () => {
  assert.equal(filterStoryChangeQuests(workbench, 'all', '', false).length, 217);
  assert.equal(filterStoryChangeQuests(workbench, 'all', '', true).length, 271);
  assert.equal(filterStoryChangeQuests(workbench, 'main-overhaul', '', false).length, 37);
  assert.equal(filterStoryChangeQuests(workbench, 'postgame-overhaul', '', false).length, 40);
  assert.equal(filterStoryChangeQuests(workbench, 'side-all', '', false).length, 52);
  assert.equal(filterStoryChangeQuests(workbench, 'story-polish', '', false).length, 88);
  assert.equal(filterStoryChangeQuests(workbench, 'story-polish', '', true).length, 142);
  assert.equal(filterStoryChangeQuests(workbench, 'world-migration', '', true).length, 0);

  assert.equal(filterWorldMigrations(workbench, 'all', '').length, 5);
  assert.equal(filterWorldMigrations(workbench, 'world-migration', '').length, 5);
  assert.equal(filterWorldMigrations(workbench, 'main-overhaul', '').length, 0);
  assert.equal(filterWorldMigrations(workbench, 'side-all', '').length, 0);

  // 按任务名搜索
  assert.ok(filterStoryChangeQuests(workbench, 'all', '哥布林厨师', false).some(q => q.questId === 'quest-29'));
  // 按地图搜索
  assert.ok(filterStoryChangeQuests(workbench, 'all', '封印地下城2', false).some(q => q.questId === 'quest-471'));
  // 按敌人搜索（含错别字勘误）
  assert.ok(filterStoryChangeQuests(workbench, 'all', '变异的丧尸', false).some(q => q.questId === 'quest-372'));
  // 按原版/现版摘要内容搜索
  assert.ok(filterStoryChangeQuests(workbench, 'all', '灵魂物质', false).some(q => q.questId === 'knight-uniform'));
  assert.ok(filterStoryChangeQuests(workbench, 'all', '龙枪武士', false).some(q => q.questId === 'knight-uniform'));
  // 世界机制搜索
  const wellMatches = filterWorldMigrations(workbench, 'world-migration', '塔拉加丛林古井');
  assert.equal(wellMatches.length, 1);
  assert.equal(wellMatches[0].key, 'bandit-and-well-switches');
});

test('代表性任务与世界机制抽检：原版 vs 现版结构化事实与改动准确', () => {
  // 1. knight-uniform：原版 5 灵魂物质 -> 现版剧情试炼战，奖励含龙枪武士
  const ku = detailByQuestId('knight-uniform');
  assert.equal(ku.summary.category, 'main-overhaul');
  assert.ok(ku.originalFacts.goals.some(g => g.includes('灵魂物质') && g.includes('5')));
  assert.equal(ku.currentFacts.completion, '顺着剧情交付');
  assert.ok(ku.currentFacts.encounters.length > 0, 'knight-uniform 应识别到新增剧情试炼战');
  assert.equal(ku.currentFacts.rewardUnchanged, false);
  assert.ok(ku.currentFacts.rewardSummary.includes('龙枪武士'));
  assert.ok(!ku.originalFacts.rewardSummary.includes('龙枪武士'));

  // 2. quest-29：原版 5+5 材料 -> 现版厨师罗飞谈判抉择
  const q29 = detailByQuestId('quest-29');
  assert.equal(q29.summary.category, 'main-overhaul');
  assert.ok(q29.originalFacts.goals.some(g => g.includes('石灰洞蛆虫肉') && g.includes('5')));
  assert.ok(q29.originalFacts.goals.some(g => g.includes('吸血蝙蝠之脆骨') && g.includes('5')));
  assert.ok(q29.summary.tags.includes('choice-added'));
  assert.equal(q29.currentFacts.completion, '顺着剧情交付');
  assert.ok(q29.eventChanges.some(ev => ev.changeKind === 'added'));

  // 3. quest-215：原版 3x7 沼泽药材 -> 现版封锁沼泽剧情战
  const q215 = detailByQuestId('quest-215');
  assert.equal(q215.originalFacts.goals.length, 3);
  assert.ok(q215.originalFacts.goals.every(g => g.includes('7')));
  assert.equal(q215.currentFacts.completion, '顺着剧情交付');
  assert.ok(q215.currentFacts.encounters.some(enc => enc.includes('封锁场地')));

  // 4. quest-248：原版 7 只锯齿老鼠 -> 现版减量 2 只，保留 targetChanges
  const q248 = detailByQuestId('quest-248');
  assert.ok(q248.summary.tags.includes('goal-compressed'));
  assert.ok(q248.originalFacts.goals.some(g => g.includes('锯齿老鼠') && g.includes('7')));
  assert.ok(q248.currentFacts.goals.some(g => g.includes('锯齿老鼠') && g.includes('2')));
  assert.ok(q248.currentFacts.targetChangesCount > 0);

  // 5. quest-372：敌人名称勘误「变异的丧失 -> 变异的丧尸」
  const q372 = detailByQuestId('quest-372');
  assert.ok(q372.summary.tags.includes('bugfix-typo'));
  assert.ok(
    q372.dataChanges.some(item => item.kind === 'battle-name' && item.text.includes('变异的丧失') && item.text.includes('变异的丧尸')),
  );

  // 6. quest-471：原版静默杀 10 只女妖 -> 现版剧情战 + 抉择分支
  const q471 = detailByQuestId('quest-471');
  assert.equal(q471.summary.category, 'side-overhaul');
  assert.ok(q471.originalFacts.goals.some(g => g.includes('魅惑的女妖') && g.includes('10')));
  assert.ok(q471.summary.tags.includes('encounter-added'));
  assert.ok(q471.summary.tags.includes('choice-added'));
  assert.ok(q471.currentFacts.encounters.length > 0);

  // 7. quest-353：融合器支线台词润色（目标与奖励不变，接取对白补齐）
  const q353 = detailByQuestId('quest-353');
  assert.equal(q353.summary.category, 'fusion-polish');
  assert.equal(q353.currentFacts.rewardUnchanged, true);
  assert.deepEqual(q353.originalFacts.goals, q353.currentFacts.goals);
  assert.ok(q353.scriptChanges.some(sc => sc.role === 'offer' && sc.afterLines > 0));

  // 8. quest-301：重构前支线第 5 批重制对白升级
  const q301 = detailByQuestId('quest-301');
  assert.equal(q301.summary.category, 'story-polish');
  assert.equal(q301.summary.overhaulStage, 'pre-v9-only');
  assert.equal(q301.summary.batchLabel, '支线第 5 批重制');
  assert.ok(q301.scriptChanges.some(sc => sc.role === 'offer' && sc.afterLines > 0));
  assert.ok(q301.scriptChanges.some(sc => sc.role === 'complete' && sc.afterLines > 0));

  // 9. quest-12：仅接入完成台词，默认隐藏、勾选后显示
  const q12 = detailByQuestId('quest-12');
  assert.equal(q12.summary.completeTextOnly, true);
  assert.equal(filterStoryChangeQuests(workbench, 'all', '', false).some(q => q.questId === 'quest-12'), false);
  assert.equal(filterStoryChangeQuests(workbench, 'all', '', true).some(q => q.questId === 'quest-12'), true);

  // 10. 世界机制迁移 bandit-and-well-switches 链接 quest-197 与 quest-78
  const wellMigration = buildWorldMigrationDetail(workbench, 'bandit-and-well-switches');
  assert.ok(wellMigration);
  const q197Order = workbench.questWorkbench.index.orderById.get('quest-197');
  const q78Order = workbench.questWorkbench.index.orderById.get('quest-78');
  assert.ok(q197Order && q78Order);
  assert.ok(wellMigration.relatedQuests.some(link => link.order === q197Order && link.href === `./quests.html#${q197Order}`));
  assert.ok(wellMigration.relatedQuests.some(link => link.order === q78Order && link.href === `./quests.html#${q78Order}`));

  // 11. event-0 归属刺杀格里普顿伯爵，黑暗教团教主的差事仅剩完成台词接入
  const cardinal = detailByQuestId('cardinal-summons');
  assert.equal(cardinal.summary.completeTextOnly, true);
  assert.equal(cardinal.eventChanges.length, 0);
  const grafton = detailByQuestId('grafton-mission');
  assert.ok(grafton.summary.tags.includes('bugfix-typo'));
});

test('全部 6 个工作台 HTML 的 .workbench-tabs 导航链接顺序与 aria-current 完全一致', () => {
  const expectedTabs = [
    { href: './index.html', label: '动作工作台', file: 'index.html' },
    { href: './quests.html', label: '任务剧情工作台', file: 'quests.html' },
    { href: './story-changes.html', label: '剧情改动工作台', file: 'story-changes.html' },
    { href: './sequel.html', label: '续篇剧情工作台', file: 'sequel.html' },
    { href: './weather.html', label: '天气效果工作台', file: 'weather.html' },
    { href: './challenge.html', label: '地图连接工作台', file: 'challenge.html' },
  ];

  const viewerDir = path.join(ROOT, 'tools', 'warrior-viewer');
  const navPattern = /<nav class="workbench-tabs"[^>]*>([\s\S]*?)<\/nav>/;
  const linkPattern = /<a\s+([^>]*)>([^<]*)<\/a>/g;

  for (const page of expectedTabs) {
    const html = fs.readFileSync(path.join(viewerDir, page.file), 'utf8');
    const navMatch = navPattern.exec(html);
    assert.ok(navMatch, `${page.file} 缺少 .workbench-tabs 导航栏`);

    const anchors: { href: string; label: string; isCurrent: boolean }[] = [];
    for (const match of navMatch[1].matchAll(linkPattern)) {
      const attrs = match[1];
      const label = match[2].trim();
      const hrefMatch = /href="([^"]+)"/.exec(attrs);
      assert.ok(hrefMatch, `${page.file} 导航项缺少 href：${match[0]}`);
      anchors.push({
        href: hrefMatch[1],
        label,
        isCurrent: /aria-current="page"/.test(attrs),
      });
    }

    assert.deepEqual(
      anchors.map(({ href, label }) => ({ href, label })),
      expectedTabs.map(({ href, label }) => ({ href, label })),
      `${page.file} 的 .workbench-tabs 链接顺序或文案与规范不一致`,
    );

    const currentAnchors = anchors.filter(anchor => anchor.isCurrent);
    assert.equal(currentAnchors.length, 1, `${page.file} 必须且只能有一个 aria-current="page"`);
    assert.equal(currentAnchors[0].href, page.href, `${page.file} 的 aria-current="page" 必须指向自身`);
  }
});
