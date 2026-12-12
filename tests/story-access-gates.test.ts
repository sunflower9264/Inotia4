import assert from 'node:assert/strict';
import test from 'node:test';
import type { QuestStatus } from '../src/domain/content.ts';
import { evaluateStoryCondition, type StoryConditionContext } from '../src/domain/story-condition.ts';
import { loadOfficialQuestContent } from './support/story-test-runtime.ts';

const content = loadOfficialQuestContent();
const oldHouseEntranceRule = content.campaign.entityRules?.find(
  entry => entry.id === 'entity-vis:pendrik-village-14276a64:npc-303',
);

function context(quest81: QuestStatus, event137Completed: boolean): StoryConditionContext {
  return {
    questStatus: id => (id === 'quest-81' ? quest81 : 'locked'),
    eventStatus: id => (id === 'event-137' && event137Completed ? 'completed' : 'idle'),
    choice: () => undefined,
    flag: () => false,
    world: () => undefined,
  };
}

test('贝恩对话结束后、付钱之前，旧宅入口仍然封闭', () => {
  assert.ok(oldHouseEntranceRule, '缺少潘德利村旧宅入口路障规则');
  assert.equal(
    evaluateStoryCondition(oldHouseEntranceRule.condition, context('active', true)),
    true,
    '没付钱时巨石必须可见，否则玩家可以绕过贝恩直接进入哨所',
  );
});

test('付钱之后旧宅入口解锁', () => {
  assert.ok(oldHouseEntranceRule, '缺少潘德利村旧宅入口路障规则');
  assert.equal(
    evaluateStoryCondition(oldHouseEntranceRule.condition, context('completed', true)),
    false,
    '付钱后巨石必须消失，否则剧情无法继续',
  );
});
