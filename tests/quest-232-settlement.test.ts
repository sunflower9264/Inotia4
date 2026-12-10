import assert from 'node:assert/strict';
import test from 'node:test';
import { loadOfficialQuestContent } from './support/quest-content.ts';
import { createStoryTestRuntime } from './support/story-test-runtime.ts';

const content = loadOfficialQuestContent();

const QUEST_ID = 'quest-232';
const SUPPLIER_ACTOR = 'deponin-s-supply-chief-d3772532';
const SUPPLIER_CHARACTER = 'npc-398';
const SUPPLIER_ENTITY = 'deponin-s-supply-chief-d3772532-003';
const UNION_MAP = 'deponin-dealers-union-d78b718f';

type Runtime = ReturnType<typeof createStoryTestRuntime>;

/**
 * 把 quest-232 直接置为 ready（三个现场目标全部完成）。
 * 走 questBook 调试覆盖，不经过会话命令，因此不会触发自动剧情抢先结算。
 */
function placeQuest232Ready(runtime: Runtime): void {
  const definition = runtime.session.definition(QUEST_ID);
  assert.ok(definition, `${QUEST_ID} 定义缺失`);
  const state = runtime.session.questBook.state(QUEST_ID);
  assert.ok(state, `${QUEST_ID} 状态缺失`);
  runtime.session.questBook.forceProgress(QUEST_ID, {
    ...state,
    status: 'ready',
    goals: Object.fromEntries(definition.goals.map(goal => [goal.id, goal.quantity])),
  });
  runtime.session.questBook.clearDebugOverrides();
  assert.equal(runtime.session.status(QUEST_ID), 'ready');
}

test('ready 状态下，补给商在商人协会不提供 quest-232 的交付槽', () => {
  const runtime = createStoryTestRuntime(content);
  try {
    placeQuest232Ready(runtime);
    // 补给商的正式摆放 authority 是 npc，受 places.ready 地图门禁；
    // places.ready 在 western-deponin，所以商人协会这里永远亮不起交付槽。
    assert.equal(
      runtime.session.npcQuestSlot(SUPPLIER_ACTOR, SUPPLIER_CHARACTER, SUPPLIER_ENTITY, UNION_MAP),
      undefined,
      '商人协会的补给商不应提供 quest-232 交付槽',
    );
    assert.equal(
      runtime.session.marker(SUPPLIER_ACTOR, SUPPLIER_CHARACTER, SUPPLIER_ENTITY, UNION_MAP),
      null,
      '商人协会的补给商不应显示 quest-232 交付标记',
    );
  } finally {
    runtime.dispose();
  }
});

test('event-quest-232-depot-truth 现场结清 quest-232', async () => {
  const runtime = createStoryTestRuntime(content);
  try {
    placeQuest232Ready(runtime);

    const script = content.campaign.scripts['event-quest-232-depot-truth'];
    assert.ok(script, 'event-quest-232-depot-truth 脚本缺失');
    const completes = script.nodes
      .flatMap(node => node.commands ?? [])
      .filter(command => command.type === 'quest' && command.command.type === 'script-complete' && command.command.quest === QUEST_ID);
    assert.ok(completes.length >= 1, 'event-quest-232-depot-truth 应含 script-complete quest-232 命令');

    const event = content.campaign.events.find(entry => entry.id === 'event-quest-232-depot-truth');
    assert.ok(event, 'event-quest-232-depot-truth 事件缺失');
    const fired = await runtime.fireStoryEvent(event);
    assert.equal(fired, true, 'event-quest-232-depot-truth 应能触发');
    assert.equal(runtime.session.status(QUEST_ID), 'completed', '触发事件后 quest-232 应完成');
  } finally {
    runtime.dispose();
  }
});

test('quest-232 不声明 completeScript，交付槽由现场事件接走', () => {
  const quest = content.campaign.quests.find(entry => entry.id === QUEST_ID);
  assert.ok(quest, `${QUEST_ID} 定义缺失`);
  assert.equal(
    quest.completeScript ?? null,
    null,
    'quest-232 不应声明 completeScript（现场结清由 event-quest-232-depot-truth 完成，声明只会制造走不到的交付槽）',
  );
});
