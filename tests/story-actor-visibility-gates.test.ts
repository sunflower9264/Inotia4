import assert from 'node:assert/strict';
import test from 'node:test';
import type { QuestStatus, StoryEventConditionStatus } from '../src/domain/content.ts';
import { evaluateStoryCondition, type StoryConditionContext } from '../src/domain/story-condition.ts';
import { loadOfficialQuestContent } from './support/story-test-runtime.ts';

const content = loadOfficialQuestContent();

function context(
  quests: Record<string, QuestStatus>,
  events: Record<string, StoryEventConditionStatus> = {},
): StoryConditionContext {
  return {
    questStatus: id => quests[id] ?? 'locked',
    eventStatus: id => events[id] ?? 'idle',
    choice: () => undefined,
    flag: () => false,
    world: () => undefined,
  };
}

function rule(id: string) {
  const found = content.campaign.entityRules?.find(entry => entry.id === id);
  assert.ok(found, `缺少实体可见性规则 ${id}`);
  return found;
}

test('红帽盗贼团首领只在 quest-78 进行中出现，胜利后消失、战败后恢复', () => {
  const boss = rule('entity-vis:redhoods-boss-room-c9f73fd1:npc-261');
  assert.equal(
    evaluateStoryCondition(boss.condition, context({ 'quest-78': 'active' })),
    true,
    'quest-78 进行中首领应在房间里等待',
  );
  assert.equal(
    evaluateStoryCondition(boss.condition, context({ 'quest-77': 'active' })),
    false,
    'quest-78 尚未接取时首领不应可见',
  );
  assert.equal(
    evaluateStoryCondition(boss.condition, context({ 'quest-78': 'active' }, { 'event-134': 'waiting' })),
    false,
    'event-134 演出和战斗期间静态首领应隐藏',
  );
  assert.equal(
    evaluateStoryCondition(boss.condition, context({ 'quest-78': 'active' }, { 'event-134': 'completed' })),
    true,
    '战败后 quest-78 仍为 active，首领应恢复可见以便重试',
  );
  assert.equal(
    evaluateStoryCondition(boss.condition, context({ 'quest-78': 'completed' }, { 'event-134': 'completed' })),
    false,
    '胜利后 event-135 完成 quest-78，首领不应重新出现',
  );
});

test('哈怒恩丛林 3 的两名贝勒塞士兵只在 quest-382/383 期间出现', () => {
  for (const id of [
    'entity-vis:hanun-forest-3-3a1017a4:npc-62',
    'entity-vis:hanun-forest-3-3a1017a4:npc-63',
  ]) {
    const soldiers = rule(id);
    assert.equal(
      evaluateStoryCondition(soldiers.condition, context({ 'quest-383': 'active' })),
      true,
      `${id} 在 quest-383 进行中应可见`,
    );
    assert.equal(
      evaluateStoryCondition(soldiers.condition, context({ 'quest-382': 'active' })),
      true,
      `${id} 在 quest-382 的拦路演出中也应可见`,
    );
    assert.equal(
      evaluateStoryCondition(soldiers.condition, context({ 'quest-18': 'active' })),
      false,
      `${id} 在 quest-382 之前不应可见`,
    );
    assert.equal(
      evaluateStoryCondition(soldiers.condition, context({ 'quest-383': 'active' }, { 'event-450': 'completed' })),
      false,
      `${id} 在 event-450 完成后不应可见`,
    );
  }
});
