import assert from 'node:assert/strict';
import test from 'node:test';
import type { StoryEventConditionStatus } from '../src/domain/content.ts';
import { evaluateStoryCondition, type StoryConditionContext } from '../src/domain/story-condition.ts';
import { storyExitId } from '../src/domain/story-world.ts';
import { loadOfficialQuestContent } from './support/story-test-runtime.ts';

const content = loadOfficialQuestContent();
const square = 'berkel-capital-square-3807c990';
const alley5 = 'empire-capital-alley-5-30743650';

function context(event169: StoryEventConditionStatus): StoryConditionContext {
  return {
    questStatus: () => 'locked',
    eventStatus: id => (id === 'event-169' ? event169 : 'idle'),
    choice: () => undefined,
    flag: () => false,
    world: () => undefined,
  };
}

test('首都广场东侧胡同出口在 event-169 完成前关闭', () => {
  const map = content.maps.get(square);
  assert.ok(map, `缺少地图 ${square}`);
  const exits = map.exits.filter(exit => exit.destination === alley5);
  assert.equal(exits.length, 4, '首都广场东侧应有 4 个通往胡同 5 的出口格');
  for (const exit of exits) {
    const id = storyExitId(square, exit);
    const rule = content.campaign.exitRules?.find(entry => entry.map === square && entry.id === id);
    assert.ok(rule, `缺少出口门禁 ${id}`);
    assert.equal(
      evaluateStoryCondition(rule.condition, context('idle')),
      false,
      `event-169 未完成时出口 ${id} 必须锁住，否则可以反向进入后续追击的触发区`,
    );
    assert.equal(
      evaluateStoryCondition(rule.condition, context('completed')),
      true,
      `event-169 完成后出口 ${id} 应解锁`,
    );
  }
});
