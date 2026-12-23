import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import type { Campaign, CampaignQuest } from '../src/domain/campaign.ts';
import type { StoryCondition } from '../src/domain/story-condition.ts';
import { Session } from '../src/domain/session.ts';

const official = JSON.parse(
  fs.readFileSync(new URL('../public/content/campaign.json', import.meta.url), 'utf8'),
) as Campaign;

function officialQuest(id: string): CampaignQuest {
  const found = official.quests.find(quest => quest.id === id);
  assert.ok(found, `缺少官方任务：${id}`);
  return found;
}

function conditionMatches(condition: StoryCondition | undefined, predicate: (value: StoryCondition) => boolean): boolean {
  if (!condition) return false;
  if (predicate(condition)) return true;
  if (condition.type === 'all' || condition.type === 'any') {
    return condition.conditions.some(child => conditionMatches(child, predicate));
  }
  if (condition.type === 'not') return conditionMatches(condition.condition, predicate);
  return false;
}

function makeQuest(id: string, patch: Partial<CampaignQuest> = {}): CampaignQuest {
  return {
    id,
    groupId: 'grp-main',
    eventIds: [],
    storyEventIds: [],
    nextQuestIds: [],
    title: id,
    description: '',
    giver: 'guard',
    giverCharacterId: 'npc-1',
    delivery: 'guard',
    deliveryCharacterId: 'npc-1',
    guidance: { available: '', active: '' },
    goals: [],
    completion: 'talk',
    availableWhen: { type: 'all', conditions: [] },
    progressText: '',
    completeText: '',
    ...patch,
  };
}

function makeCampaign(
  quests: CampaignQuest[],
  overrides: Partial<Campaign> = {},
): Campaign {
  return {
    version: 2,
    contentVersion: 1,
    start: { map: 'map-a', actor: 'player', x: 16, y: 16, facing: 'south', script: 'opening' },
    quests,
    questGroups: [{ id: 'grp-main', title: '主线', kind: 'main', questIds: quests.map(quest => quest.id) }],
    placements: [],
    events: [],
    scripts: {
      opening: { entry: 'entry', nodes: [{ id: 'entry', presentation: [], commands: [], exit: { type: 'end' } }] },
    },
    ...overrides,
  };
}

function travel(session: Session, map: string): void {
  session.storyWorld.apply({ kind: 'travel', destination: { map, x: 0, y: 0, facing: 'south' } });
}

/** 合成规则用例里经生产 QuestBook 接取任务，等价于剧情接取命令落库。 */
function acceptForRuleTest(session: Session, questId: string): void {
  session.refresh();
  const state = session.questBook.state(questId);
  assert.ok(state, `缺少任务状态：${questId}`);
  session.questBook.commit(session.questBook.plan({
    type: 'accept', quest: questId, cycle: state.cycle, source: 'script',
  }));
  session.refresh();
}

test('跨图复用的交付 NPC，只在任务声明的交付地图亮起交付槽与标记', () => {
  const session = new Session(makeCampaign([
    makeQuest('q-ready-a', {
      places: { ready: { type: 'fixed', map: 'map-a', x: 16, y: 16, source: 'test' } },
    }),
    makeQuest('q-ready-b', {
      places: { ready: { type: 'fixed', map: 'map-b', x: 16, y: 16, source: 'test' } },
    }),
  ]));
  acceptForRuleTest(session, 'q-ready-a');
  acceptForRuleTest(session, 'q-ready-b');
  assert.equal(session.status('q-ready-a'), 'ready');
  assert.equal(session.status('q-ready-b'), 'ready');

  travel(session, 'map-a');
  assert.equal(session.npcQuestSlot('guard', 'npc-1')?.id, 'q-ready-a', 'map-a 只亮属于它的交付槽');
  assert.equal(session.marker('guard', 'npc-1'), 'ready');
  assert.equal(session.markerActor('guard', 'npc-1'), true);
  assert.equal(session.npcQuestSlot('guard', 'npc-1')?.id === 'q-ready-b', false);

  travel(session, 'map-b');
  assert.equal(session.npcQuestSlot('guard', 'npc-1')?.id, 'q-ready-b');
  assert.equal(session.npcQuestSlot('guard', 'npc-1')?.id === 'q-ready-a', false);

  travel(session, 'map-c');
  assert.equal(session.npcQuestSlot('guard', 'npc-1'), undefined, '未声明交付的地图不得亮交付槽');
  assert.equal(session.marker('guard', 'npc-1'), null);
  assert.equal(session.markerActor('guard', 'npc-1'), false);
});

test('places.ready 列出多张地图的任务，在每张声明地图都能交付，其他地图被拦截', () => {
  const session = new Session(makeCampaign([
    makeQuest('multi-ready-quest', {
      places: {
        ready: {
          type: 'alternatives',
          spots: [
            { map: 'map-a', x: 16, y: 16, source: 'test' },
            { map: 'map-b', x: 32, y: 32, source: 'test' },
          ],
        },
      },
    }),
  ]));
  acceptForRuleTest(session, 'multi-ready-quest');
  for (const map of ['map-a', 'map-b']) {
    travel(session, map);
    assert.equal(session.npcQuestSlot('guard', 'npc-1')?.id, 'multi-ready-quest', map);
    assert.equal(session.marker('guard', 'npc-1'), 'ready', map);
  }
  travel(session, 'map-c');
  assert.equal(session.npcQuestSlot('guard', 'npc-1'), undefined);
});

test('剧情亲手放置的剧情实例按剧情位置交付，不受 places.ready 门禁', () => {
  const session = new Session(makeCampaign([
    makeQuest('q-story-placed', {
      places: { ready: { type: 'fixed', map: 'map-a', x: 16, y: 16, source: 'test' } },
    }),
  ]));
  acceptForRuleTest(session, 'q-story-placed');
  travel(session, 'map-b');
  session.storyWorld.apply({
    kind: 'place',
    scope: 'visit',
    entity: {
      id: 'story-guard-test', actor: 'guard', characterId: 'npc-1',
      map: 'map-b', x: 20, y: 20, visible: true, authority: 'story',
    },
  });
  assert.equal(session.npcQuestSlot('guard', 'npc-1', 'story-guard-test')?.id, 'q-story-placed',
    '剧情放置的实例允许在原地交付');
  assert.equal(session.marker('guard', 'npc-1', 'story-guard-test'), 'ready');
  assert.equal(session.npcQuestSlot('guard', 'npc-1', 'native-guard-elsewhere'), undefined,
    '地图原生实例仍受 places.ready 门禁');
});

test('被移除、static 权威与其他地图的剧情实体都不能绕过 places.ready', () => {
  const session = new Session(makeCampaign([
    makeQuest('q-guard', {
      places: { ready: { type: 'fixed', map: 'map-a', x: 16, y: 16, source: 'test' } },
    }),
  ]));
  acceptForRuleTest(session, 'q-guard');
  travel(session, 'map-b');

  // 1. 剧情实例被移除后不再算剧情放置。
  session.storyWorld.apply({
    kind: 'place',
    scope: 'visit',
    entity: {
      id: 'removed-guard', actor: 'guard', characterId: 'npc-1',
      map: 'map-b', x: 20, y: 20, visible: true, authority: 'story',
    },
  });
  assert.equal(session.storyWorld.isPlaced('removed-guard', 'map-b'), true);
  assert.equal(session.npcQuestSlot('guard', 'npc-1', 'removed-guard', 'map-b')?.id, 'q-guard', '未移除前剧情实例可跨境交付');
  session.storyWorld.apply({ kind: 'remove', id: 'removed-guard' });
  assert.equal(session.storyWorld.isPlaced('removed-guard', 'map-b'), false);
  assert.equal(session.npcQuestSlot('guard', 'npc-1', 'removed-guard', 'map-b'), undefined);
  assert.equal(session.marker('guard', 'npc-1', 'removed-guard', 'map-b'), null);

  // 2. 放在其他地图的剧情实例不在当前地图生效。
  session.storyWorld.apply({
    kind: 'place',
    scope: 'visit',
    entity: {
      id: 'other-map-guard', actor: 'guard', characterId: 'npc-1',
      map: 'map-a', x: 20, y: 20, visible: true, authority: 'story',
    },
  });
  assert.equal(session.storyWorld.isPlaced('other-map-guard', 'map-b'), false);
  assert.equal(session.npcQuestSlot('guard', 'npc-1', 'other-map-guard', 'map-b'), undefined);

  // 3. static 权威的地图实体不是剧情放置，不能绕过 places.ready。
  session.storyWorld.apply({
    kind: 'place',
    scope: 'visit',
    entity: {
      id: 'static-guard', actor: 'guard', characterId: 'npc-1',
      map: 'map-b', x: 24, y: 24, visible: true, authority: 'static',
    },
  });
  assert.equal(session.storyWorld.isPlaced('static-guard', 'map-b'), false);
  assert.equal(session.npcQuestSlot('guard', 'npc-1', 'static-guard', 'map-b'), undefined);
});

test('interactionEvent 指定地图优先于 places.ready，非事件地图不再回落', () => {
  const campaign = makeCampaign(
    [
      makeQuest('ev-quest', {
        interactionEvent: 'ev-turnin',
        places: { ready: { type: 'fixed', map: 'map-b', x: 0, y: 0, source: 'test' } },
      }),
    ],
    {
      events: [{ id: 'ev-turnin', source: 'interaction', map: 'map-a', script: 'opening', questIds: ['ev-quest'], storyQuestIds: [] }],
    },
  );
  const session = new Session(campaign);
  travel(session, 'map-a');
  acceptForRuleTest(session, 'ev-quest');
  assert.equal(session.npcQuestSlot('guard', 'npc-1')?.id, 'ev-quest', '事件地图优先于 places.ready');
  assert.equal(session.marker('guard', 'npc-1'), 'ready');

  travel(session, 'map-b');
  assert.equal(session.npcQuestSlot('guard', 'npc-1'), undefined, '非事件地图即使在 places.ready 里也不亮');
  assert.equal(session.marker('guard', 'npc-1'), null);
});

test('可接取任务只在 places.available 声明的接取地图亮起', () => {
  const session = new Session(makeCampaign([
    makeQuest('q-available', {
      places: {
        available: { type: 'fixed', map: 'map-a', x: 16, y: 16, source: 'test' },
        ready: { type: 'fixed', map: 'map-a', x: 16, y: 16, source: 'test' },
      },
    }),
  ]));
  assert.equal(session.status('q-available'), 'available');
  assert.equal(session.npcQuestSlot('guard', 'npc-1', undefined, 'map-a')?.id, 'q-available', '声明的接取地图正常亮起');
  assert.equal(session.marker('guard', 'npc-1', undefined, 'map-a'), 'available');
  assert.equal(session.npcQuestSlot('guard', 'npc-1', undefined, 'map-b'), undefined, '未声明接取的地图不得亮起');
  assert.equal(session.marker('guard', 'npc-1', undefined, 'map-b'), null);
});

test('门禁反例：删掉合成任务的 places.ready 后，同款 NPC 会在其他地图漏出交付槽', () => {
  const campaign = makeCampaign([
    makeQuest('q-leak', {
      places: { ready: { type: 'fixed', map: 'map-a', x: 16, y: 16, source: 'test' } },
    }),
  ]);
  const guarded = new Session(campaign);
  acceptForRuleTest(guarded, 'q-leak');
  travel(guarded, 'map-b');
  assert.equal(guarded.npcQuestSlot('guard', 'npc-1'), undefined, '带 places.ready 时 map-b 不得漏出');

  const mutated = structuredClone(campaign);
  delete mutated.quests[0]!.places!.ready;
  const leaky = new Session(mutated);
  acceptForRuleTest(leaky, 'q-leak');
  travel(leaky, 'map-b');
  assert.equal(leaky.npcQuestSlot('guard', 'npc-1')?.id, 'q-leak', '去掉 places.ready 后 map-b 会漏出交付槽，证明门禁确实生效');
});

test('官方内容静态锁：关键任务的 places 与露娜进图摆放', () => {
  const quest12 = officialQuest('quest-12');
  assert.deepEqual(quest12.places?.ready, {
    type: 'fixed', map: 'training-dungeon-one', x: 200, y: 408, source: 'quest-delivery',
  });
  assert.equal(quest12.places?.available?.type, 'fixed');
  if (quest12.places?.available?.type === 'fixed') assert.equal(quest12.places.available.map, 'training-dungeon-two');

  for (const [questId, map] of [['cardinal-summons', 'sanctus-church'], ['meet-portia', 'shadow-hall']] as const) {
    const places = officialQuest(questId).places;
    assert.equal(places?.ready?.type, 'fixed', `${questId}.ready 应为固定地点`);
    if (places?.ready?.type === 'fixed') assert.equal(places.ready.map, map, `${questId}.ready 地图`);
  }

  const quest115 = officialQuest('quest-115');
  assert.equal(quest115.places?.ready?.type, 'fixed');
  if (quest115.places?.ready?.type === 'fixed') assert.equal(quest115.places.ready.map, 'steel-orc-village-guardpost-296888b5');
  assert.equal(quest115.places?.available?.type, 'fixed');
  if (quest115.places?.available?.type === 'fixed') assert.equal(quest115.places.available.map, 'shadow-swamp-7f52a3b0');

  const quest489 = officialQuest('quest-489');
  for (const key of ['available', 'ready'] as const) {
    const place = quest489.places?.[key];
    assert.equal(place?.type, 'alternatives', `quest-489.${key} 应为 alternatives`);
    if (place?.type === 'alternatives') {
      assert.deepEqual([...new Set(place.spots.map(spot => spot.map))], ['berkel-capital'], `quest-489.${key} 只能在首都`);
    }
  }
  const entry = official.mapEntryPlacements?.find(placement => placement.id === 'review-invitation-37');
  assert.ok(entry, '缺少露娜进图摆放 review-invitation-37');
  assert.equal(entry.map, 'berkel-capital');
  assert.equal(entry.actor, 'busybody-luna');
  assert.equal(entry.characterId, 'npc-651');
  assert.equal(
    conditionMatches(entry.condition, value => value.type === 'quest' && value.quest === 'quest-489' && value.status === 'available'),
    true,
  );
  assert.equal(
    conditionMatches(entry.condition, value => value.type === 'quest' && value.quest === 'quest-489' && value.status === 'ready'),
    true,
  );

  const quest29 = officialQuest('quest-29');
  assert.equal(quest29.places?.available?.type, 'fixed');
  if (quest29.places?.available?.type === 'fixed') assert.equal(quest29.places.available.map, 'goblin-s-lair-2-86774f0b');
});