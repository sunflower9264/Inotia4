import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { advanceStoryHeadless, type HeadlessStoryContent } from '../src/debug/story-headless.ts';
import { collectStoryHeadlessMapIds } from '../src/debug/story-headless-content.ts';
import { loadStoryHeadlessContent } from '../src/debug/story-headless-load.ts';
import { weakenCaptureTarget } from '../src/debug/story-headless-parity.ts';
import type { SessionState } from '../src/domain/session-state-snapshot.ts';
import { newStorySession } from '../src/domain/story-class.ts';
import { WorldEnemyRoster } from '../src/domain/world-enemies.ts';
import { createQuestE2EHarness, loadOfficialQuestContent } from './support/quest-e2e-harness.ts';

/**
 * GM“完成任务”无头推进的已知来源缺口。
 * 这些任务在 487 完成矩阵抽样里失败：残血捕捉目标没有按目标数量重复捕获、
 * 任务物品只认击杀掉落和剧情发物、分支条件没人去满足。
 */
const content = loadOfficialQuestContent();
const headless: HeadlessStoryContent = content;

async function preparedState(questId: string): Promise<SessionState> {
  const harness = createQuestE2EHarness(content, {});
  try {
    await harness.prepareAndAdmitQuest(questId);
    return harness.session.captureState();
  } finally {
    harness.dispose();
  }
}

async function completeFromPrepared(questId: string) {
  const state = await preparedState(questId);
  return advanceStoryHeadless({ content: headless, state, questId, stopAt: 'completed' });
}

function statusOf(state: SessionState, questId: string): string | undefined {
  return state.questBook.quests.find(([id]) => id === questId)?.[1].status;
}

function goalsOf(state: SessionState, questId: string): Record<string, number> | undefined {
  return state.questBook.quests.find(([id]) => id === questId)?.[1].goals;
}

const rawDrops = () => JSON.parse(readFileSync(new URL('../public/content/drops.json', import.meta.url), 'utf8'));
const mapsByFile = new Map(content.world.maps.map(reference => [reference.file, content.maps.get(reference.id)!]));

/** 模拟 GM 桥接的 `ContentLoader`：地图文件按引用读取，内容来自正式公开数据。 */
async function loadHeadless(questId: string, campaign = content.campaign): Promise<HeadlessStoryContent> {
  return loadStoryHeadlessContent({
    campaign,
    world: content.world,
    source: {
      drops: async () => rawDrops(),
      springs: async () => content.springs,
      map: async file => {
        const map = mapsByFile.get(file);
        if (!map) throw new Error(`测试内容缺少地图文件：${file}`);
        return map;
      },
    },
    items: content.items,
    stats: content.stats,
    battle: content.battle,
    storyClasses: content.storyClasses,
    companions: content.companions,
    shops: content.shops,
  }, questId);
}

function createSession() {
  const hero = content.world.actors[content.campaign.start.actor];
  const selected = content.storyClasses.classes[0];
  assert.ok(hero, '主角定义存在');
  assert.ok(selected, '剧情职业存在');
  const session = newStorySession(content.campaign, hero, selected, content.items, content.stats, content.battle, content.companions);
  session.applyStoryCommands([{ type: 'travel', destination: { ...content.campaign.start, facing: 'south' } }]);
  return session;
}

test('任务物品发放事件的舞台地图也进入生产加载器（quest-286）', async () => {
  const state = await preparedState('quest-286');
  const result = await advanceStoryHeadless({ content: await loadHeadless('quest-286'), state, questId: 'quest-286', stopAt: 'completed' });
  assert.equal(statusOf(result.state, 'quest-286'), 'completed');
});

test('任务状态触发的区域事件地图也进入生产加载器（quest-205）', async () => {
  const state = await preparedState('quest-205');
  const result = await advanceStoryHeadless({ content: await loadHeadless('quest-205'), state, questId: 'quest-205', stopAt: 'completed' });
  assert.equal(statusOf(result.state, 'quest-205'), 'completed');
});

test('残血捕捉任务 quest-282 按目标数量重复捕获白条蝙蝠与含露的蛆虫', async () => {
  const result = await completeFromPrepared('quest-282');

  assert.equal(result.reached, true, result.warnings.join('；'));
  assert.equal(statusOf(result.state, 'quest-282'), 'completed');
  assert.deepEqual(goalsOf(result.state, 'quest-282'), { objective: 3, 'objective-1': 3 });
});

test('任务物品 quest-355 的融合器固定装置从正式地图采集点获得', async () => {
  const result = await completeFromPrepared('quest-355');

  assert.equal(result.reached, true, result.warnings.join('；'));
  // 可重复任务完成一个周期后会立刻重新开放，用完成周期数校验。
  const cycles = result.state.questBook.quests.find(([id]) => id === 'quest-355')?.[1].completedCycles ?? 0;
  assert.ok(cycles >= 1);
});

test('日志外任务 quest-404 依赖的 quest-391 记忆碎片从正式地图采集点获得', async () => {
  const result = await completeFromPrepared('quest-404');

  assert.equal(result.reached, true, result.warnings.join('；'));
  assert.equal(statusOf(result.state, 'quest-391'), 'completed');
  assert.equal(statusOf(result.state, 'quest-404'), 'completed');
});

test('分支完成任务 quest-428 会选择满足完成事件条件的分支', async () => {
  const result = await completeFromPrepared('quest-428');

  assert.equal(result.reached, true, result.warnings.join('；'));
  assert.equal(statusOf(result.state, 'quest-428'), 'completed');
});

test('GM 桥接的内容加载器补齐捕捉目标刷怪地图，并用真实会话状态完成 quest-282', async () => {
  // 只靠 campaign 推导的地图集合包含净化之洞 3，但漏掉真正刷白条蝙蝠和含露蛆虫的净化之洞 1。
  const structural = collectStoryHeadlessMapIds(content.campaign, 'quest-282');
  assert.equal(structural.includes('purification-cave-1-9fd1733b'), false, '结构推导本身不含纯地图刷怪');

  const session = createSession();
  const start = session.captureState();
  const prerequisiteContent = await loadHeadless('quest-251');
  const prerequisite = await advanceStoryHeadless({
    content: prerequisiteContent,
    state: start,
    questId: 'quest-251',
    stopAt: 'active',
  });
  assert.equal(prerequisite.reached, true, prerequisite.warnings.join('；'));

  const targetContent = await loadHeadless('quest-282');
  assert.ok(targetContent.maps.has('purification-cave-1-9fd1733b'), '加载器要补上捕捉目标的刷怪地图');
  assert.ok(targetContent.maps.size < content.maps.size, '返回给推进引擎的仍是子集，不是全量地图');

  const result = await advanceStoryHeadless({
    content: targetContent,
    state: prerequisite.state,
    questId: 'quest-282',
    stopAt: 'completed',
  });
  assert.equal(result.reached, true, result.warnings.join('；'));
  assert.equal(statusOf(result.state, 'quest-282'), 'completed');
  assert.deepEqual(goalsOf(result.state, 'quest-282'), { objective: 3, 'objective-1': 3 });
});

test('内容加载器对任务链引用的缺失地图明确报错', async () => {
  const brokenCampaign = {
    ...content.campaign,
    start: { ...content.campaign.start, map: 'missing-capture-map' },
  };
  await assert.rejects(loadHeadless('quest-282', brokenCampaign), /缺少地图引用：missing-capture-map/);
});

test('残血捕捉用真实最大生命值落地血量后再通知导演', () => {
  const session = createSession();
  const map = content.maps.get('purification-cave-1-9fd1733b');
  assert.ok(map);
  session.applyStoryCommands([{ type: 'travel', destination: { map: map.id, x: 64, y: 64, facing: 'south' } }]);
  session.enterMap(map.id, map.questItemSpawns ?? []);
  const roster = new WorldEnemyRoster(session, map, [], undefined, () => 1);
  roster.refresh();

  const enemyId = 'enemy-white-striped-bat-1';
  const placed = roster.enemies.find(enemy => enemy.enemyId === enemyId && roster.isPresent(enemy.key));
  assert.ok(placed, '地图上要有一只可捕捉的白条蝙蝠');
  const definition = content.battle.enemies.find(enemy => enemy.id === enemyId);
  assert.ok(definition);
  const snapshot = roster.enemySnapshot(placed.key, definition, session.hero!.level);
  assert.ok(snapshot);

  let notified: { before: number; after: number; maximum: number } | undefined;
  const handled = weakenCaptureTarget({
    session,
    roster,
    battle: content.battle,
    heroLevel: session.hero!.level,
    healthChanged: (_enemy, before, after, maximum) => {
      notified = { before, after, maximum };
      assert.equal(session.enemyVitals(placed.key).health, after, '导演收到通知时血量已经写入会话');
      return true;
    },
  }, enemyId, { key: placed.key, mapId: map.id, x: placed.spawn.x, y: placed.spawn.y });

  assert.equal(handled, true);
  assert.equal(notified?.before, snapshot.maxHealth, '伤害前血量来自真实最大生命值');
  assert.equal(notified?.maximum, snapshot.maxHealth);
  assert.equal(notified?.after, Math.max(1, Math.floor(snapshot.maxHealth * 0.25)));
  assert.ok(notified!.after <= Math.floor(snapshot.maxHealth * 0.3), '残血值落在 30% 捕捉阈值内');
  assert.equal(session.enemyVitals(placed.key).health, notified!.after, '捕捉后敌人实际血量来自真实最大生命值');
});
