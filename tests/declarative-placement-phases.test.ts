import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import type { Campaign, CampaignPlacement } from '../src/domain/campaign.ts';
import {
  evaluateStoryCondition,
  storyConditionReferences,
  type StoryConditionContext,
} from '../src/domain/story-condition.ts';

const campaign = JSON.parse(fs.readFileSync(new URL('../public/content/campaign.json', import.meta.url), 'utf8')) as Campaign;

/**
 * 构造“所有剧情事件都已完成、所有任务都已完成、摆放条件引用的 flag 都为 true”的终局条件上下文。
 * 多阶段摆放如果缺少互斥保护，在这个状态下就会同时可见；这正是 story-npc-93/243/244 暴露的问题。
 */
function terminalContext(source: Campaign): StoryConditionContext {
  const eventIds = new Set(source.events.map(event => event.id));
  const questIds = new Set(source.quests.map(quest => quest.id));
  const flags = new Set<string>();
  for (const placement of source.placements) {
    for (const flag of storyConditionReferences(placement.condition).flags) flags.add(flag);
  }
  return {
    questStatus: id => (questIds.has(id) ? 'completed' : 'locked'),
    eventStatus: id => (eventIds.has(id) ? 'completed' : 'idle'),
    choice: () => undefined,
    flag: id => flags.has(id),
    world: () => undefined,
  };
}

/** 同一剧情演员的 registered 摆放，在终局状态里最多只能有一处可见。 */
function phaseConflicts(source: Campaign): string[] {
  const context = terminalContext(source);
  const groups = new Map<string, CampaignPlacement[]>();
  for (const placement of source.placements) {
    if (placement.authority !== 'registered' || !placement.condition) continue;
    const key = `${placement.actor}\0${placement.characterId ?? ''}`;
    const list = groups.get(key) ?? [];
    list.push(placement);
    groups.set(key, list);
  }
  const conflicts: string[] = [];
  for (const [key, placements] of groups) {
    if (placements.length < 2) continue;
    const visible = placements.filter(placement => evaluateStoryCondition(placement.condition, context));
    const maps = new Set(visible.map(placement => placement.map));
    if (maps.size > 1) conflicts.push(`${key}: ${visible.map(placement => `${placement.id}@${placement.map}`).join(', ')}`);
  }
  return conflicts;
}

test('official content never shows two phases of one registered actor at once', () => {
  assert.deepEqual(phaseConflicts(campaign), []);
});

test('the phase invariant catches a missing relocation guard on story-npc-243', () => {
  const stale: Campaign = {
    ...campaign,
    placements: campaign.placements.map(placement => placement.id === 'story-npc-243'
      ? { ...placement, condition: { type: 'event', event: 'event-36', status: 'completed' } }
      : placement),
  };
  // 种子自检：条件求值器必须能判定两阶段摆放同时在终局可见，否则下面的冲突断言会失去意义。
  const context = terminalContext(stale);
  const first = stale.placements.find(placement => placement.id === 'story-npc-243')!;
  const second = stale.placements.find(placement => placement.id === 'story-npc-243--p2')!;
  assert.equal(evaluateStoryCondition(first.condition, context), true, '坏种子第一阶段条件应在终局为真');
  assert.equal(evaluateStoryCondition(second.condition, context), true, '坏种子第二阶段条件应在终局为真');
  const conflicts = phaseConflicts(stale);
  assert.equal(conflicts.length, 1, conflicts.join('\n'));
  assert.match(conflicts[0]!, /npc-243/);
  assert.match(conflicts[0]!, /story-npc-243@/);
  assert.match(conflicts[0]!, /story-npc-243--p2@/);
});

test('the phase invariant catches an unconditional always registered placement duplicating npc-58', () => {
  const duplicate: Campaign = {
    ...campaign,
    placements: [
      ...campaign.placements,
      {
        id: 'story-character-npc-58',
        actor: 'story-eara-e221699c',
        characterId: 'npc-58',
        map: 'border-gateway-67e044a2',
        x: 136,
        y: 120,
        facing: 'south',
        authority: 'registered',
        condition: { type: 'always', value: true },
      },
    ],
  };
  // 种子自检：无条件 always 摆放必须求值为 true，已有 p5 阶段也必须在终局可见。
  const context = terminalContext(duplicate);
  const unconditional = duplicate.placements.find(placement => placement.id === 'story-character-npc-58')!;
  const existingPhase = duplicate.placements.find(placement => placement.id === 'story-npc-58--p5')!;
  assert.equal(evaluateStoryCondition(unconditional.condition, context), true, 'always 条件应为真');
  assert.equal(evaluateStoryCondition(existingPhase.condition, context), true, 'p5 阶段条件应在终局为真');
  const conflicts = phaseConflicts(duplicate);
  assert.equal(conflicts.length, 1, conflicts.join('\n'));
  assert.match(conflicts[0]!, /npc-58/);
  assert.match(conflicts[0]!, /story-character-npc-58@border-gateway-67e044a2/);
  assert.match(conflicts[0]!, /story-npc-58--p5@rinoen-safehouse-109e5fcb/);
});