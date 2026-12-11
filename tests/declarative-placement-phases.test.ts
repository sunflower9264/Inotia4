import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import { Session } from '../src/domain/session.ts';
import type { Campaign, CampaignPlacement } from '../src/domain/campaign.ts';
import type { StoryCondition } from '../src/domain/story-condition.ts';

const campaign = JSON.parse(fs.readFileSync(new URL('../public/content/campaign.json', import.meta.url), 'utf8')) as Campaign;

function collectConditions(condition: StoryCondition | undefined, out: StoryCondition[] = []): StoryCondition[] {
  if (!condition) return out;
  out.push(condition);
  if (condition.type === 'all' || condition.type === 'any') for (const child of condition.conditions) collectConditions(child, out);
  if (condition.type === 'not') collectConditions(condition.condition, out);
  return out;
}

/**
 * 构造“所有剧情事件都已完成”的终局状态。
 * 多阶段摆放如果缺少互斥保护，在这个状态下就会同时可见；这正是 story-npc-93/243/244 暴露的问题。
 */
function terminalSession(source: Campaign): Session {
  const session = new Session(source);
  session.runtimeState = { ...session.runtimeState, completedEvents: source.events.map(event => event.id) };
  for (const [id, state] of session.quests) session.questBook.forceProgress(id, { ...state, status: 'completed' });
  const flags = new Set<string>();
  for (const placement of source.placements) {
    for (const condition of collectConditions(placement.condition)) if (condition.type === 'flag') flags.add(condition.flag);
  }
  for (const flag of flags) session.storyWorld.apply({ kind: 'flag', id: flag, value: true });
  return session;
}

/** 同一剧情演员的 registered 摆放，在终局状态里最多只能有一处可见。 */
function phaseConflicts(source: Campaign): string[] {
  const session = terminalSession(source);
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
    const visible = placements.filter(placement => session.evaluateCondition(placement.condition!));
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
  const conflicts = phaseConflicts(duplicate);
  assert.equal(conflicts.length, 1, conflicts.join('\n'));
  assert.match(conflicts[0]!, /npc-58/);
  assert.match(conflicts[0]!, /story-character-npc-58@border-gateway-67e044a2/);
  assert.match(conflicts[0]!, /story-npc-58--p5@rinoen-safehouse-109e5fcb/);
});
