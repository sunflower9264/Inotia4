import assert from 'node:assert/strict';
import test from 'node:test';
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

test('每座城都摆着的路障，只在任务声明的交付地图亮起', () => {
  const h = playthrough();
  try {
    acceptReady(h, 'quest-381');
    atMap(h, 'berkel-capital');
    assert.equal(h.session.npcQuestSlot('barricade-a1eb664e', 'npc-120'), undefined,
      '首都路障不能接丛林路障的交付');
    assert.equal(h.session.marker('barricade-a1eb664e', 'npc-120'), null);
    assert.equal(h.session.markerActor('barricade-a1eb664e', 'npc-120'), false);
    atMap(h, 'shadow-forest-east');
    assert.equal(h.session.npcQuestSlot('barricade-a1eb664e', 'npc-120')?.id, 'quest-381',
      '丛林路障仍是正式交付点');
    assert.equal(h.session.marker('barricade-a1eb664e', 'npc-120'), 'ready');

    acceptReady(h, 'quest-467');
    atMap(h, 'berkel-capital');
    assert.equal(h.session.npcQuestSlot('barricade-a1eb664e', 'npc-120'), undefined);
    atMap(h, 'blackhoods-hideout-86afa206');
    assert.equal(h.session.npcQuestSlot('barricade-a1eb664e', 'npc-120')?.id, 'quest-467');

    acceptReady(h, 'quest-474');
    atMap(h, 'berkel-capital');
    assert.equal(h.session.npcQuestSlot('barricade-a1eb664e', 'npc-120'), undefined);
    atMap(h, 'drow-s-soul-district-1-0a15bce1');
    assert.equal(h.session.npcQuestSlot('barricade-a1eb664e', 'npc-120')?.id, 'quest-474');
  } finally {
    h.director.dispose();
  }
});

test('剧情亲手放置的实例按剧情位置交付，不受 places.ready 门禁', () => {
  const h = playthrough();
  try {
    acceptReady(h, 'quest-381');
    atMap(h, 'berkel-capital');
    h.session.storyWorld.apply({
      kind: 'place',
      scope: 'visit',
      entity: {
        id: 'story-barricade-test', actor: 'barricade-a1eb664e', characterId: 'npc-120',
        map: 'berkel-capital', x: 40, y: 696, visible: true, authority: 'story',
      },
    });
    assert.equal(h.session.npcQuestSlot('barricade-a1eb664e', 'npc-120', 'story-barricade-test')?.id, 'quest-381',
      '剧情放置的实例允许在原地交付');
    assert.equal(h.session.npcQuestSlot('barricade-a1eb664e', 'npc-120', 'native-barricade-elsewhere'), undefined,
      '地图原生实例仍受 places.ready 门禁');
  } finally {
    h.director.dispose();
  }
});

test('places.ready 列出多张地图的任务，在每张声明地图都能交付', () => {
  const h = playthrough();
  try {
    acceptReady(h, 'quest-115');
    for (const map of ['steel-orc-village-57c67f8c', 'steel-orc-village-guardpost-296888b5']) {
      atMap(h, map);
      assert.equal(h.session.npcQuestSlot('story-chief-guard-marduk-9f22e5ce', 'npc-250')?.id, 'quest-115', map);
    }
    atMap(h, 'berkel-capital');
    assert.equal(h.session.npcQuestSlot('story-chief-guard-marduk-9f22e5ce', 'npc-250'), undefined);
  } finally {
    h.director.dispose();
  }
});
