import assert from 'node:assert/strict';
import test from 'node:test';
import type { Campaign } from '../src/domain/campaign.ts';
import { Session } from '../src/domain/session.ts';
import { playthrough } from './helpers/story-playthrough.ts';

/** 把任务临时置为可接取，接取后恢复条件，任务保持在接取时的状态。 */
function acceptReady(h: ReturnType<typeof playthrough>, questId: string): void {
  h.session.questBook.forceAvailable(questId, true);
  try {
    assert.equal(h.session.accept(questId), true, `应能接取 ${questId}`);
  } finally {
    h.session.questBook.forceAvailable(questId, false);
  }
  assert.equal(h.session.status(questId), 'ready', `${questId} 接取后应待交付`);
}

/** 直接切换当前所在地图；这里只验证任务槽门禁，不触发进图剧情。 */
function atMap(h: ReturnType<typeof playthrough>, map: string): void {
  h.session.storyWorld.apply({ kind: 'travel', destination: { map, x: 0, y: 0, facing: 'south' } });
}

test('跨图复用的交付 NPC，只在任务声明的交付地图亮起', () => {
  const h = playthrough();
  try {
    acceptReady(h, 'quest-12');
    atMap(h, 'inside-arnen-castle01-8b6ce276');
    assert.equal(h.session.npcQuestSlot('story-lehman-90989efd', 'npc-59'), undefined,
      '城堡内的雷曼不能接训练场的交付');
    assert.equal(h.session.marker('story-lehman-90989efd', 'npc-59'), null);
    assert.equal(h.session.markerActor('story-lehman-90989efd', 'npc-59'), false);
    atMap(h, 'training-dungeon-one');
    assert.equal(h.session.npcQuestSlot('story-lehman-90989efd', 'npc-59')?.id, 'quest-12',
      '训练场雷曼仍是正式交付点');
    assert.equal(h.session.marker('story-lehman-90989efd', 'npc-59'), 'ready');

    acceptReady(h, 'cardinal-summons');
    atMap(h, 'cardinal-study');
    assert.equal(h.session.npcQuestSlot('janus', 'npc-55'), undefined);
    atMap(h, 'sanctus-church');
    assert.equal(h.session.npcQuestSlot('janus', 'npc-55')?.id, 'cardinal-summons');

    acceptReady(h, 'meet-portia');
    atMap(h, 'leiden-s-house-42b05b3c');
    assert.equal(h.session.npcQuestSlot('portia', 'npc-54'), undefined);
    atMap(h, 'shadow-hall');
    assert.equal(h.session.npcQuestSlot('portia', 'npc-54')?.id, 'meet-portia');
  } finally {
    h.director.dispose();
  }
});

test('原生 near 路障只在各自所属地图激活，绝不在贝勒塞首都串图触发', () => {
  const h = playthrough();
  try {
    const barricadeEntity = { id: 'barricade-probe', actor: 'barricade-a1eb664e', characterId: 'npc-120', x: 0, y: 0 };

    // 1. 影子丛林2 路障（event-13，前置 event-2 完成）
    h.session.adoptRuntime({
      ...h.session.runtimeState,
      completedEvents: [...h.session.runtimeState.completedEvents, 'event-2'],
    });
    assert.equal(h.session.hasNearEvent(barricadeEntity, 'shadow-forest-east'), true, '影子丛林2 路障应激活 event-13');
    assert.equal(h.session.nearEvent(barricadeEntity, 'shadow-forest-east')?.id, 'event-13');
    assert.equal(h.session.hasNearEvent(barricadeEntity, 'berkel-capital'), false, '首都同款路障绝不激活 event-13');

    // 2. 黑帽盗贼团老巢 路障（event-247，前置 event-215 完成）
    h.session.adoptRuntime({
      ...h.session.runtimeState,
      completedEvents: [...h.session.runtimeState.completedEvents, 'event-215'],
    });
    assert.equal(h.session.hasNearEvent(barricadeEntity, 'blackhoods-hideout-86afa206'), true, '黑帽盗贼团路障应激活 event-247');
    assert.equal(h.session.nearEvent(barricadeEntity, 'blackhoods-hideout-86afa206')?.id, 'event-247');
    assert.equal(h.session.hasNearEvent(barricadeEntity, 'berkel-capital'), false, '首都同款路障绝不激活 event-247');

    // 3. 暗精灵魂之区域1 路障（event-276，前置 quest-242 active + event-561 完成）
    h.session.questBook.forceAvailable('quest-242', true);
    assert.equal(h.session.accept('quest-242'), true);
    h.session.questBook.forceAvailable('quest-242', false);
    h.session.adoptRuntime({
      ...h.session.runtimeState,
      completedEvents: [...h.session.runtimeState.completedEvents, 'event-561'],
    });
    assert.equal(h.session.hasNearEvent(barricadeEntity, 'drow-s-soul-district-1-0a15bce1'), true, '暗精灵区域路障应激活 event-276');
    assert.equal(h.session.nearEvent(barricadeEntity, 'drow-s-soul-district-1-0a15bce1')?.id, 'event-276');
    assert.equal(h.session.hasNearEvent(barricadeEntity, 'berkel-capital'), false, '首都同款路障绝不激活 event-276');
  } finally {
    h.director.dispose();
  }
});

test('剧情亲手放置的实例按剧情位置交付，不受 places.ready 门禁', () => {
  const h = playthrough();
  try {
    acceptReady(h, 'quest-12');
    atMap(h, 'inside-arnen-castle01-8b6ce276');
    h.session.storyWorld.apply({
      kind: 'place',
      scope: 'visit',
      entity: {
        id: 'story-lehman-test', actor: 'story-lehman-90989efd', characterId: 'npc-59',
        map: 'inside-arnen-castle01-8b6ce276', x: 200, y: 376, visible: true, authority: 'story',
      },
    });
    assert.equal(h.session.npcQuestSlot('story-lehman-90989efd', 'npc-59', 'story-lehman-test')?.id, 'quest-12',
      '剧情放置的实例允许在原地交付');
    assert.equal(h.session.npcQuestSlot('story-lehman-90989efd', 'npc-59', 'native-lehman-elsewhere'), undefined,
      '地图原生实例仍受 places.ready 门禁');
  } finally {
    h.director.dispose();
  }
});

test('places.ready 列出多张地图的任务，在每张声明地图都能交付', () => {
  const campaign: Campaign = {
    version: 2,
    contentVersion: 1,
    start: { map: 'map-a', actor: 'player', x: 16, y: 16, facing: 'south', script: 'opening' },
    quests: [{
      id: 'multi-ready-quest',
      title: '多图交付',
      description: '',
      giver: 'guard',
      giverCharacterId: 'npc-1',
      delivery: 'guard',
      deliveryCharacterId: 'npc-1',
      guidance: { available: '', active: '' },
      goals: [],
      completion: 'talk',
      places: {
        ready: {
          type: 'alternatives',
          spots: [
            { map: 'map-a', x: 16, y: 16, source: 'test' },
            { map: 'map-b', x: 32, y: 32, source: 'test' },
          ],
        },
      },
      progressText: '',
      completeText: '',
    }],
    placements: [],
    questGroups: [],
    events: [],
    scripts: { opening: { entry: 'entry', nodes: [{ id: 'entry', presentation: [], commands: [], exit: { type: 'end' } }] } },
  };
  const session = new Session(campaign);
  session.storyWorld.apply({ kind: 'travel', destination: { map: 'map-a', x: 0, y: 0, facing: 'south' } });
  assert.equal(session.accept('multi-ready-quest'), true);
  for (const map of ['map-a', 'map-b']) {
    session.storyWorld.apply({ kind: 'travel', destination: { map, x: 0, y: 0, facing: 'south' } });
    assert.equal(session.npcQuestSlot('guard', 'npc-1')?.id, 'multi-ready-quest', map);
  }
  session.storyWorld.apply({ kind: 'travel', destination: { map: 'map-c', x: 0, y: 0, facing: 'south' } });
  assert.equal(session.npcQuestSlot('guard', 'npc-1'), undefined);

  // 正式内容中长老的起居（quest-115）已收窄到守备哨所，不再于旧阶段地图亮起。
  const h = playthrough();
  try {
    acceptReady(h, 'quest-115');
    atMap(h, 'steel-orc-village-guardpost-296888b5');
    assert.equal(h.session.npcQuestSlot('story-chief-guard-marduk-9f22e5ce', 'npc-250')?.id, 'quest-115');
    atMap(h, 'steel-orc-village-57c67f8c');
    assert.equal(h.session.npcQuestSlot('story-chief-guard-marduk-9f22e5ce', 'npc-250'), undefined);
  } finally {
    h.director.dispose();
  }
});

test('removed, static-authority, and other-map story entities do not bypass places.ready', () => {
  const h = playthrough();
  try {
    acceptReady(h, 'quest-12');
    atMap(h, 'training-dungeon-one');
    h.session.storyWorld.apply({ kind: 'remove', id: 'story-npc-59' });
    h.session.storyWorld.apply({
      kind: 'place',
      entity: {
        id: 'dungeon-story-lehman', actor: 'story-lehman-90989efd', characterId: 'npc-59',
        map: 'training-dungeon-one', x: 200, y: 408, visible: true, authority: 'story',
      },
    });
    atMap(h, 'inside-arnen-castle01-8b6ce276');
    assert.equal(h.session.storyWorld.isPlaced('story-npc-59', 'inside-arnen-castle01-8b6ce276'), false);
    assert.equal(h.session.npcQuestSlot('story-lehman-90989efd', 'npc-59', 'story-npc-59'), undefined);
    assert.equal(h.session.marker('story-lehman-90989efd', 'npc-59', 'story-npc-59'), null);

    assert.equal(h.session.storyWorld.isPlaced('dungeon-story-lehman', 'inside-arnen-castle01-8b6ce276'), false);
    assert.equal(h.session.npcQuestSlot('story-lehman-90989efd', 'npc-59', 'dungeon-story-lehman'), undefined);

    h.session.storyWorld.apply({
      kind: 'place',
      scope: 'visit',
      entity: {
        id: 'castle-static-lehman', actor: 'story-lehman-90989efd', characterId: 'npc-59',
        map: 'inside-arnen-castle01-8b6ce276', x: 200, y: 376, visible: true, authority: 'static',
      },
    });
    assert.equal(h.session.storyWorld.isPlaced('castle-static-lehman', 'inside-arnen-castle01-8b6ce276'), false);
    assert.equal(h.session.npcQuestSlot('story-lehman-90989efd', 'npc-59', 'castle-static-lehman'), undefined);
  } finally {
    h.director.dispose();
  }
});

test('interactionEvent map takes precedence over places.ready without falling through', () => {
  const campaign: Campaign = {
    version: 2,
    contentVersion: 1,
    start: { map: 'berkel-capital', actor: 'player', x: 16, y: 16, facing: 'south', script: 'opening' },
    quests: [{
      id: 'ev-quest',
      title: '事件交付',
      description: '',
      giver: 'guard',
      giverCharacterId: 'npc-1',
      guidance: { available: '', active: '' },
      goals: [],
      completion: 'talk',
      interactionEvent: 'ev-turnin',
      places: { ready: { type: 'fixed', map: 'shadow-forest-east', x: 0, y: 0, source: 'test' } },
      progressText: '',
      completeText: '',
    }],
    placements: [],
    questGroups: [],
    events: [{ id: 'ev-turnin', source: 'interaction', map: 'berkel-capital', script: 'opening' }],
    scripts: { opening: { entry: 'entry', nodes: [{ id: 'entry', presentation: [], commands: [], exit: { type: 'end' } }] } },
  };
  const session = new Session(campaign);
  session.storyWorld.apply({ kind: 'travel', destination: { map: 'berkel-capital', x: 0, y: 0, facing: 'south' } });
  assert.equal(session.accept('ev-quest'), true);
  assert.equal(session.npcQuestSlot('guard', 'npc-1')?.id, 'ev-quest', '事件地图优先于 places.ready');
  assert.equal(session.marker('guard', 'npc-1'), 'ready');

  session.storyWorld.apply({ kind: 'travel', destination: { map: 'shadow-forest-east', x: 0, y: 0, facing: 'south' } });
  assert.equal(session.npcQuestSlot('guard', 'npc-1'), undefined, '非事件地图即使在 places.ready 里也不亮');
  assert.equal(session.marker('guard', 'npc-1'), null);
});

test('可接取任务只在 places.available 声明的接取地图亮起', () => {
  const h = playthrough();
  try {
    h.session.questBook.forceAvailable('quest-29', true);
    try {
      assert.equal(h.session.npcQuestSlot('chef-robbie-3401d91d', 'npc-164', undefined, 'goblin-s-lair-2-86774f0b')?.id,
        'quest-29', '任务声明的接取地图正常亮起');
      assert.equal(h.session.npcQuestSlot('chef-robbie-3401d91d', 'npc-164', undefined, 'goblin-s-kitchen-f55c20ca'), undefined,
        '同名厨师的厨房副本不在 places.available 里，不能接取');
      assert.equal(h.session.marker('chef-robbie-3401d91d', 'npc-164', undefined, 'goblin-s-kitchen-f55c20ca'), null);
    } finally {
      h.session.questBook.forceAvailable('quest-29', false);
    }
  } finally {
    h.director.dispose();
  }
});

test('露娜评价任务只在她被摆放的首都亮起', () => {
  const h = playthrough();
  try {
    h.session.questBook.forceAvailable('quest-489', true);
    try {
      const maps = [
        'berkel-capital', 'eldorn-forest-4-280f2bf7', 'forest-of-enlightenment-b4fad832',
        'hakan-desert-1-f08340a0', 'kamuran-wilderness-d37060c8', 'mist-forest-4-5479c20f',
        'pendrik-village-14276a64', 'sage-s-house-e9fc38c1', 'steel-swamp-1-4b04cba4',
      ];
      for (const map of maps) {
        const expected = map === 'berkel-capital' ? 'quest-489' : undefined;
        assert.equal(h.session.npcQuestSlot('busybody-luna', 'npc-651', undefined, map)?.id, expected, map);
        assert.equal(h.session.marker('busybody-luna', 'npc-651', undefined, map),
          expected ? 'available' : null, map);
      }
    } finally {
      h.session.questBook.forceAvailable('quest-489', false);
    }
  } finally {
    h.director.dispose();
  }
});
