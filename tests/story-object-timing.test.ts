import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { StoryScript } from '../src/domain/story-graph.ts';
import type { PerformanceAction } from '../src/domain/story-performance.ts';

const campaign = JSON.parse(readFileSync(new URL('../public/content/campaign.json', import.meta.url), 'utf8')) as {
  scripts: Record<string, StoryScript>;
};
type PresentationAction = StoryScript['nodes'][number]['presentation'][number];
const flatten = (actions: readonly PresentationAction[]): PresentationAction[] =>
  actions.flatMap(action => action.type === 'parallel' ? flatten(action.actions) : [action]);

test('published native object appearances and removals use pure stage appear/leave without world-object actions', () => {
  let sceneryAppears = 0, leaves = 0;
  for (const [id, script] of Object.entries(campaign.scripts)) {
    if (!id.startsWith('event-')) continue;
    for (const node of script.nodes) {
      assert.equal(
        node.commands.some(command => command.type === 'world' && (command.command.kind === 'place' || command.command.kind === 'remove-character')),
        false,
        `${id}/${node.id} 不再通过命令写入世界摆放或清场`,
      );
      for (const action of flatten(node.presentation)) {
        assert.notEqual((action as { type: string }).type, 'world-object', `${id}/${node.id} 不得残留 world-object 演出动作`);
        if (action.type === 'appear' && action.scenery) {
          sceneryAppears++;
          assert.ok(action.target);
          assert.ok(action.mode === 'create' || action.mode === 'reuse');
          assert.equal(action.worldEntityId, undefined);
        } else if (action.type === 'leave') leaves++;
      }
    }
  }
  assert.ok(sceneryAppears > 0);
  assert.ok(leaves > 0);
});

test('the mine gate disappears after its location effect and before the next dialogue', () => {
  const actions = flatten(campaign.scripts['event-64'].nodes[0].presentation);
  const stage = actions.find((action): action is Extract<PerformanceAction, { type: 'stage' }> => action.type === 'stage');
  assert.ok(stage);
  const gateAliases = new Set(stage.cast.filter(member => member.characterId === 'npc-98').map(member => member.id));
  assert.equal(gateAliases.size, 3);
  const removed = actions.findIndex(action => action.type === 'leave' && gateAliases.has(action.target));
  assert.ok(removed > 0);
  assert.ok(actions.slice(0, removed).some(action => action.type === 'location-effect'));
  assert.ok(actions.slice(removed + 1).some(action => action.type === 'dialogue'));
});

test('late static placements declare aliases without showing the veteran, gates, or campfire at scene entry', () => {
  for (const event of [23, 123, 362, 363]) {
    let stage: Extract<PerformanceAction, { type: 'stage' }> | undefined;
    let checked = 0;
    for (const node of campaign.scripts[`event-${event}`].nodes) {
      for (const action of flatten(node.presentation)) {
        if (action.type === 'stage') stage = action;
        if (action.type !== 'appear' || !action.scenery) continue;
        const alias = stage?.cast.find(member => member.id === action.target);
        assert.ok(alias, `${event}/${node.id}/${action.target}`);
        assert.equal(alias.binding, 'world');
        assert.equal(alias.visible, false);
        checked++;
      }
    }
    assert.ok(checked > 0, `event-${event} 应当包含延期出场的静态场景物件`);
  }
});

test('same-kind repeated goblins retain explicit create intent instead of collapsing into one reused actor', () => {
  const appearances = campaign.scripts['event-23'].nodes.flatMap(node => flatten(node.presentation))
    .filter((action): action is Extract<PerformanceAction, {type:'appear'}> => action.type === 'appear' && action.mode === 'create');
  assert.ok(appearances.length >= 6);
  const counts = new Map<string, number>();
  for (const action of appearances) counts.set(action.target, (counts.get(action.target) ?? 0) + 1);
  assert.ok([...counts.values()].some(count => count >= 6));
  const repeated = appearances.filter(action => counts.get(action.target)! >= 6);
  assert.ok(repeated.length >= 6);
  assert.ok(repeated.every(action => action.mode === 'create' && action.worldEntityId === undefined));
});
