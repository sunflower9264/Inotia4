import assert from 'node:assert/strict';
import test from 'node:test';
import type { Campaign } from '../src/domain/campaign.ts';
import type { StoryPlace } from '../src/domain/story-graph.ts';
import { auditQuestPlaces, loadOfficialWorldAndMaps } from '../tools/derive-quest-places.ts';

const { campaign, mapsData } = loadOfficialWorldAndMaps();

function questOf(source: Campaign, id: string) {
  const quest = source.quests.find(entry => entry.id === id);
  assert.ok(quest, `任务不存在：${id}`);
  return quest;
}

function assertFixedMap(place: StoryPlace | undefined, expectedMap: string, label: string) {
  assert.equal(place?.type, 'fixed', `${label} 应为固定单图地点`);
  if (place?.type === 'fixed') {
    assert.equal(place.map, expectedMap, `${label} 地图不匹配`);
  }
}

test('全部 422 个任务的接取与待交付地点严格归属当前剧情阶段', () => {
  assert.equal(campaign.quests.length, 422);
  const result = auditQuestPlaces(campaign, mapsData);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.changes, [], 'campaign.json 中的 quest.places 与剧情阶段模型不一致，请运行 node tools/derive-quest-places.ts --apply');

  // 关键代表任务：跨章迁徙 NPC 绝不混入其他阶段地图
  assertFixedMap(questOf(campaign, 'grafton-mission').places?.available, 'shadow-forest-west', 'grafton-mission.available');
  assert.deepEqual(questOf(campaign, 'grafton-mission').places?.ready, {
    type: 'fixed',
    map: 'shadow-camp',
    x: 264,
    y: 344,
    source: 'quest-delivery',
  });
  assertFixedMap(questOf(campaign, 'cardinal-summons').places?.ready, 'sanctus-church', 'cardinal-summons.ready');
  assertFixedMap(questOf(campaign, 'meet-portia').places?.ready, 'shadow-hall', 'meet-portia.ready');
  assertFixedMap(questOf(campaign, 'knight-uniform').places?.available, 'shadow-hall', 'knight-uniform.available');
  assertFixedMap(questOf(campaign, 'knight-uniform').places?.ready, 'shadow-hall', 'knight-uniform.ready');
  assertFixedMap(questOf(campaign, 'quest-9').places?.available, 'shadow-hall', 'quest-9.available');
  assertFixedMap(questOf(campaign, 'quest-9').places?.ready, 'training-dungeon-one', 'quest-9.ready');
  assertFixedMap(questOf(campaign, 'quest-168').places?.available, 'shadow-hall', 'quest-168.available');
  assertFixedMap(questOf(campaign, 'quest-168').places?.ready, 'shadow-hall', 'quest-168.ready');
  assertFixedMap(questOf(campaign, 'quest-230').places?.available, 'rinoen-village-07e6707c', 'quest-230.available');
  assertFixedMap(questOf(campaign, 'quest-233').places?.ready, 'rinoen-village-07e6707c', 'quest-233.ready');
  assertFixedMap(questOf(campaign, 'quest-115').places?.ready, 'steel-orc-village-guardpost-296888b5', 'quest-115.ready');
  assertFixedMap(questOf(campaign, 'quest-80').places?.available, 'ben-s-mansion-6cab4760', 'quest-80.available');
  assertFixedMap(questOf(campaign, 'quest-80').places?.ready, 'guardpost-floor-3-de2fa89d', 'quest-80.ready');
  assertFixedMap(questOf(campaign, 'quest-35').places?.available, 'goblin-prison-1-cee53ab6', 'quest-35.available');
  assertFixedMap(questOf(campaign, 'quest-35').places?.ready, 'goblin-s-lair-3-c6e77244', 'quest-35.ready');
});

test('任务阶段地点审计反作弊自证：混入跨阶段地图、错误单图或无关事件地图时必须检出', () => {
  const mutated = structuredClone(campaign);
  const grafton = questOf(mutated, 'grafton-mission');
  grafton.places!.ready = {
    type: 'alternatives',
    spots: [
      { map: 'noxious-sanctum-floor-b2-06be5919', x: 248, y: 248, source: 'quest-delivery' },
      { map: 'shadow-camp', x: 264, y: 344, source: 'quest-delivery' },
      { map: 'shadow-hall', x: 264, y: 344, source: 'quest-delivery' },
    ],
  };

  // 单图误指到同一事件切图后的下游舞台（如 event-141 的哨所地下监狱），必须被 CFG 审计抓回真实结算地图
  const q80 = questOf(mutated, 'quest-80');
  q80.places!.ready = {
    type: 'fixed',
    map: 'underground-prison-guardpost-358b2781',
    x: 136,
    y: 280,
    source: 'quest-ready-event',
  };

  // 发布人跨章旧副本混入接取地点时必须检出
  const q230 = questOf(mutated, 'quest-230');
  q230.places!.available = {
    type: 'alternatives',
    spots: [
      { map: 'guardpost-floor-3-de2fa89d', x: 104, y: 216, source: 'quest-giver' },
      { map: 'rinoen-village-07e6707c', x: 136, y: 264, source: 'quest-giver' },
    ],
  };

  // 接取地点混入无关地图时必须检出
  const q9 = questOf(mutated, 'quest-9');
  q9.places!.available = {
    type: 'alternatives',
    spots: [
      { map: 'berkel-capital', x: 408, y: 184, source: 'quest-available-event' },
      { map: 'shadow-hall', x: 440, y: 184, source: 'quest-available-event' },
    ],
  };

  const result = auditQuestPlaces(mutated, mapsData);
  const graftonChange = result.changes.find(change => change.questId === 'grafton-mission' && change.phase === 'ready');
  assert.ok(graftonChange, '必须检出刺杀格里普顿伯爵混入神殿地下2层/礼堂');
  assert.deepEqual(graftonChange.afterMaps, ['shadow-camp']);

  const q80Change = result.changes.find(change => change.questId === 'quest-80' && change.phase === 'ready');
  assert.ok(q80Change, '必须检出潜入警卫哨所误指为下游切图舞台哨所地下监狱');
  assert.deepEqual(q80Change.afterMaps, ['guardpost-floor-3-de2fa89d']);

  const q230Change = result.changes.find(change => change.questId === 'quest-230' && change.phase === 'available');
  assert.ok(q230Change, '必须检出补给线接取混入警卫哨所3层旧副本');
  assert.deepEqual(q230Change.afterMaps, ['rinoen-village-07e6707c']);

  const q9Change = result.changes.find(change => change.questId === 'quest-9' && change.phase === 'available');
  assert.ok(q9Change, '必须检出汇合圣女救援队接取地点混入无关地图');
  assert.deepEqual(q9Change.afterMaps, ['shadow-hall']);
});
