import assert from 'node:assert/strict';
import test from 'node:test';
import type { QuestStatus, StoryEventConditionStatus } from '../src/domain/content.ts';
import { evaluateStoryCondition, type StoryConditionContext } from '../src/domain/story-condition.ts';
import { loadOfficialQuestContent } from './support/story-test-runtime.ts';

const content = loadOfficialQuestContent();

function context(
  quests: Record<string, QuestStatus>,
  events: Record<string, StoryEventConditionStatus> = {},
  flags: readonly string[] = [],
): StoryConditionContext {
  const flagSet = new Set(flags);
  return {
    questStatus: id => quests[id] ?? 'locked',
    eventStatus: id => events[id] ?? 'idle',
    choice: () => undefined,
    flag: id => flagSet.has(id),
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

test('哈怒恩丛林 3 的两名贝勒塞士兵只在封锁与突破窗口旗标激活期间出现', () => {
  for (const id of [
    'entity-vis:hanun-forest-3-3a1017a4:npc-62',
    'entity-vis:hanun-forest-3-3a1017a4:npc-63',
  ]) {
    const soldiers = rule(id);
    assert.equal(
      evaluateStoryCondition(soldiers.condition, context({}, {}, ['story:state:hanun-forest-breach'])),
      true,
      `${id} 在突破阶段旗标激活时应可见`,
    );
    assert.equal(
      evaluateStoryCondition(soldiers.condition, context({}, {}, ['story:state:hanun-forest-blocked'])),
      true,
      `${id} 在拦路阶段旗标激活时也应可见`,
    );
    assert.equal(
      evaluateStoryCondition(soldiers.condition, context({ 'quest-18': 'active' })),
      false,
      `${id} 在封锁窗口之前不应可见`,
    );
    assert.equal(
      evaluateStoryCondition(
        soldiers.condition,
        context({}, { 'event-450': 'completed' }, ['story:state:hanun-forest-breach']),
      ),
      false,
      `${id} 在 event-450 完成后不应可见`,
    );
  }
});
