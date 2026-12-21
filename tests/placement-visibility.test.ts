import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { evaluateStoryCondition, type StoryConditionContext } from '../src/domain/story-condition.ts';
import type { Campaign } from '../src/domain/campaign.ts';

const campaign = JSON.parse(readFileSync(new URL('../public/content/campaign.json', import.meta.url), 'utf8')) as Campaign;
const context = (completedEvents: ReadonlySet<string>): StoryConditionContext => ({
  questStatus: () => 'available', questCompletedCycles: () => 0,
  eventStatus: id => completedEvents.has(id) ? 'completed' : 'idle',
  choice: () => undefined, flag: () => false, world: () => undefined,
});

test('every placement declares its visibility and registered locations use declarative non-flag conditions', () => {
  const storyNpcs = campaign.placements.filter(placement => placement.id.startsWith('story-npc-'));
  assert.ok(storyNpcs.length > 0);
  for (const placement of campaign.placements) {
    assert.ok(placement.condition, `摆放点 ${placement.id} 缺少 condition`);
    assert.equal(placement.id.startsWith('quest-npc-located-'), false, `旧定位前缀不应残留：${placement.id}`);
  }
  for (const placement of storyNpcs) {
    assert.equal(JSON.stringify(placement.condition).includes('quest-npc-located-'), false, `旧定位标记不应残留：${placement.id}`);
  }
});

test('declarative event conditions drive visibility for opening quest NPCs without script place commands', () => {
  for (const [eventId, characterId, map] of [
    ['event-1', 'npc-40', 'shadow-camp'],
    ['event-411', 'npc-55', 'sanctus-church'],
    ['event-8', 'npc-54', 'shadow-hall'],
    ['event-10', 'npc-126', 'training-dungeon-one'],
  ]) {
    const placement = campaign.placements.find(value => value.characterId === characterId && value.map === map)!;
    assert.ok(placement, `${eventId}: ${characterId} @ ${map}`);
    assert.equal(evaluateStoryCondition(placement.condition, context(new Set())), false, `${eventId} 完成前 ${characterId} 应隐藏`);
    assert.equal(evaluateStoryCondition(placement.condition, context(new Set([eventId]))), true, `${eventId} 完成后 ${characterId} 应可见`);
    const commands = campaign.scripts[eventId].nodes.flatMap(node => node.commands);
    assert.equal(commands.some(command => command.type === 'world' && command.command.kind === 'place'), false, `${eventId} 不应含命令式 world:place`);
  }
});

test('permanent map residents live in static map.entities instead of redundant always campaign.placements', () => {
  const redundantNpc = campaign.placements.filter(placement => placement.authority === 'npc');
  assert.deepEqual(redundantNpc, [], '常驻任务 NPC 应归属静态地图实体，不应在 campaign.placements 中重复摆放');
  const alwaysPlacements = campaign.placements.filter(placement => placement.condition.type === 'always' && placement.condition.value);
  assert.deepEqual(alwaysPlacements, [], 'campaign.placements 不应残留无条件 always 冗余摆放');
  const goblinLair2 = JSON.parse(readFileSync(new URL('../public/content/maps/goblin-s-lair-2-86774f0b.json', import.meta.url), 'utf8')) as {
    entities: { id: string; characterId?: string; flip?: boolean; condition?: unknown }[];
  };
  const chef = goblinLair2.entities.find(entity => entity.id === 'chef-robbie-3401d91d-003');
  assert.ok(chef, '静态地图实体 chef-robbie-3401d91d-003 应存在');
  assert.equal(chef.flip, true, '静态地图实体应保留原版 flip: true 朝向镜像');
  assert.equal(chef.condition, undefined, '静态地图实体不应携带 condition');
});

test('the cave encounter declares separate native identities for the earl and guards', () => {
  const stage=campaign.scripts['event-4'].nodes.flatMap(node=>node.presentation).find(action=>action.type==='stage');
  assert.ok(stage?.type==='stage');
  assert.equal(stage.map,'silent-cave-depths');
  const members=stage.cast.filter(member=>['npc-109','npc-62','npc-63'].includes(member.characterId??''));
  assert.equal(members.length,3);
  assert.equal(new Set(members.map(member=>member.characterId)).size,3);
  const encounter=campaign.scripts['event-4'].nodes.find(node=>node.exit.type==='waitEncounter');
  assert.ok(encounter?.exit.type==='waitEncounter');
  assert.deepEqual(encounter.exit.encounter.spawns.map(spawn=>spawn.enemyId).sort(),
    ['enemy-earl-grafton-1','enemy-berkel-soldier-2','enemy-berkel-soldier-3'].sort());
});
