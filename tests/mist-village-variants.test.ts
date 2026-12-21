import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseMap } from '../src/application/content-validation.ts';
import type { Campaign } from '../src/domain/campaign.ts';
import type { QuestStatus, StoryEventConditionStatus, WorldMap } from '../src/domain/content.ts';
import { evaluateStoryCondition, type StoryConditionContext } from '../src/domain/story-condition.ts';

const read = (name: string) => JSON.parse(readFileSync(new URL(`../public/content/${name}.json`, import.meta.url), 'utf8'));
const campaign: Campaign = read('campaign');
const map: WorldMap = read('maps/mist-village-1b503cf0');

function context(
  quest255: QuestStatus,
  quest334: QuestStatus,
  quest335: QuestStatus,
  events: Partial<Record<'event-339' | 'event-384', StoryEventConditionStatus>> = {},
): StoryConditionContext {
  const statuses: Record<string, QuestStatus> = { 'quest-255': quest255, 'quest-334': quest334, 'quest-335': quest335 };
  return {
    questStatus: id => statuses[id] ?? 'locked',
    eventStatus: id => events[id as 'event-339' | 'event-384'] ?? 'idle',
    choice: () => undefined,
    flag: () => false,
    world: () => undefined,
  };
}

function visible(
  id: string,
  quest255: QuestStatus,
  quest334: QuestStatus,
  quest335: QuestStatus,
  events?: Partial<Record<'event-339' | 'event-384', StoryEventConditionStatus>>,
): boolean {
  const entity = map.entities.find(value => value.id === id);
  assert.ok(entity, `缺少静态实体 ${id}`);
  assert.equal(entity.condition, undefined, `静态地图实体 ${id} 不应携带 entity.condition`);
  const rules = (campaign.entityRules ?? []).filter(
    rule => rule.map === map.id && rule.actor === entity.actor
      && (rule.characterId === undefined || rule.characterId === entity.characterId),
  );
  const ctx = context(quest255, quest334, quest335, events);
  return rules.every(rule => evaluateStoryCondition(rule.condition, ctx));
}

const postRevealIds = ['charles-a302dcb7-012', 'claude-654192ed-002', 'felix-a1cb422a-011'];
const preRevealIds = ['claude-e6e221a8-017', 'felix-3fb0f273-021', 'charles-d7fb0023-022'];
const monicaId = 'monica-5a307cb2-018';

test('mist village static map has no entity.condition and dead/duplicate entries are removed', () => {
  assert.equal(map.entities.some(entity => entity.condition !== undefined), false);
  assert.equal(map.entities.some(entity => entity.id === 'monica-6ffc2d17-009'), false);
  assert.equal(
    (campaign.entityRules ?? []).some(rule => rule.map === map.id && rule.characterId === 'npc-480'),
    false,
  );
  for (const removedId of ['quest-npc-npc-447', 'quest-npc-npc-449', 'quest-npc-npc-483']) {
    assert.equal(campaign.placements.some(placement => placement.id === removedId), false, `冗余摆放 ${removedId} 应已移除`);
  }

  const badMap = structuredClone(map);
  badMap.entities[0]!.condition = { type: 'always', value: true };
  assert.throws(() => parseMap(badMap), /静态地图实体禁止声明 condition/);
});

test('mist village variants switch visibility by quest phase and event rules', () => {
  for (const id of postRevealIds) assert.equal(visible(id, 'available', 'locked', 'locked'), false, `${id} 在 quest-334 就绪前应隐藏`);
  for (const id of preRevealIds) assert.equal(visible(id, 'available', 'locked', 'locked'), true, `${id} 在 quest-334 就绪前应可见`);
  assert.equal(visible(monicaId, 'available', 'locked', 'locked'), true, '莫妮卡在 quest-334 就绪前应可见');

  for (const id of postRevealIds) assert.equal(visible(id, 'completed', 'active', 'locked'), false, `${id} 在 quest-334 就绪前应隐藏`);
  for (const id of preRevealIds) assert.equal(visible(id, 'completed', 'active', 'locked'), true, `${id} 在 quest-334 就绪前应可见`);

  for (const id of postRevealIds) assert.equal(visible(id, 'completed', 'ready', 'locked'), true, `${id} 在 quest-334 就绪后应可见`);
  for (const id of preRevealIds) assert.equal(visible(id, 'completed', 'ready', 'locked'), false, `${id} 在 quest-334 就绪后应隐藏`);
  assert.equal(visible(monicaId, 'completed', 'ready', 'locked'), true, '莫妮卡在 quest-334 就绪后仍保留');

  assert.equal(visible('claude-654192ed-002', 'completed', 'active', 'active'), true, 'quest-335 接取后静态版应可见');
  assert.equal(visible('claude-e6e221a8-017', 'completed', 'active', 'active'), false, 'quest-335 接取后剧情版应隐藏');

  // event-339 完成后（event-384 未完成前）隐藏后期变体；event-384 完成后恢复后期变体并隐藏前期变体
  for (const id of postRevealIds) {
    assert.equal(visible(id, 'completed', 'ready', 'locked', { 'event-339': 'completed' }), false, `${id} 在 event-339 完成后应隐藏`);
    assert.equal(visible(id, 'completed', 'ready', 'locked', { 'event-339': 'completed', 'event-384': 'completed' }), true, `${id} 在 event-384 完成后应恢复可见`);
  }
  for (const id of preRevealIds) {
    assert.equal(visible(id, 'available', 'locked', 'locked', { 'event-384': 'completed' }), false, `${id} 在 event-384 完成后应隐藏`);
  }
});
