import assert from 'node:assert/strict';
import test from 'node:test';
import type { Campaign, CampaignQuest } from '../src/domain/campaign.ts';
import type { EntityPlacement } from '../src/domain/content.ts';
import type { StoryPlace } from '../src/domain/story-graph.ts';
import { newStorySession } from '../src/domain/story-class.ts';
import { StoryDirector, type StoryUI } from '../src/domain/story-director.ts';
import { buildStoryTriggerIndex } from '../src/domain/story-trigger-index.ts';
import { headlessContent } from './helpers/story-playthrough.ts';

function placeMaps(place: StoryPlace | undefined): string[] {
  if (!place) return [];
  if (place.type === 'fixed') return [place.map];
  if (place.type === 'alternatives') return [...new Set(place.spots.map(spot => spot.map))];
  return [];
}

function allowedReadyMaps(campaign: Campaign, quest: CampaignQuest): string[] {
  if (quest.interactionEvent) {
    const ev = campaign.events.find(candidate => candidate.id === quest.interactionEvent);
    if (ev?.map) return [ev.map];
    return placeMaps(ev?.place);
  }
  return placeMaps(quest.places?.ready);
}

function buildStaticEntitiesByMap(): Map<string, EntityPlacement[]> {
  const byMap = new Map<string, EntityPlacement[]>();
  for (const [mapId, map] of headlessContent.maps) {
    byMap.set(mapId, [...map.entities]);
  }
  for (const placement of headlessContent.campaign.placements) {
    const list = byMap.get(placement.map) ?? [];
    list.push(placement);
    byMap.set(placement.map, list);
  }
  return byMap;
}

/**
 * 规则夹具：只把每个任务改成开局可接、无目标、接取即待交付（由生产 accept 命令进入 ready），
 * places.ready / delivery / interactionEvent 等被测门禁字段与地图实体保持正式内容不变。
 */
function readyFixtureCampaign(source: Campaign): Campaign {
  return {
    ...source,
    quests: source.quests.map(quest => ({
      ...quest,
      availableWhen: { type: 'always' as const, value: true },
      goals: [],
      completion: 'talk' as const,
      itemCompletion: 'all' as const,
      handoverItems: [],
    })),
  };
}

function auditWrongMapDeliveryLeaks(campaign: Campaign, staticByMap: Map<string, EntityPlacement[]>): string[] {
  const { world, items, stats, battle, storyClasses, companions } = headlessContent;
  const fixture = readyFixtureCampaign(campaign);
  const leaks: string[] = [];

  for (const quest of campaign.quests) {
    if (!quest.delivery && !quest.deliveryCharacterId) continue;
    const allowed = new Set(allowedReadyMaps(campaign, quest));
    if (!allowed.size) continue;

    // 找出其他地图上同 characterId/actor 的原生静态或常驻实体
    const wrongMapMatches: { mapId: string; entity: EntityPlacement }[] = [];
    for (const [mapId, entities] of staticByMap) {
      if (allowed.has(mapId)) continue;
      for (const entity of entities) {
        const matched = quest.deliveryCharacterId && entity.characterId
          ? entity.characterId === quest.deliveryCharacterId
          : entity.actor === quest.delivery;
        if (matched) {
          wrongMapMatches.push({ mapId, entity });
          break;
        }
      }
    }
    if (!wrongMapMatches.length) continue;

    const session = newStorySession(fixture, world.actors[fixture.start.actor], storyClasses.classes[0], items, stats, battle, companions);
    assert.equal(session.accept(quest.id), true, `规则夹具任务 ${quest.id} 应能通过生产 accept 接取`);
    assert.equal(session.status(quest.id), 'ready', `规则夹具任务 ${quest.id} 接取后应处于 ready`);

    for (const { mapId, entity } of wrongMapMatches) {
      const slot = session.npcQuestSlot(entity.actor, entity.characterId, entity.id, mapId);
      if (slot?.id === quest.id) {
        leaks.push(`${quest.id}「${quest.title}」在非交付图 ${mapId} 的 ${entity.id} 上穿透了待交付门禁`);
      }
    }
  }
  return leaks;
}

test('负向矩阵 1：全部任务在非合法交付地图的同款 NPC/路障上绝不穿透待交付门禁', () => {
  const staticByMap = buildStaticEntitiesByMap();
  const leaks = auditWrongMapDeliveryLeaks(headlessContent.campaign, staticByMap);
  assert.deepEqual(leaks, [], `发现跨图待交付门禁穿透：\n${leaks.join('\n')}`);
});

test('负向矩阵 1 反作弊自证：把 quest-12 的 places.ready 放宽到无关城堡图时必检出串图', () => {
  const staticByMap = buildStaticEntitiesByMap();
  const mutated = structuredClone(headlessContent.campaign);
  const q12 = mutated.quests.find(q => q.id === 'quest-12')!;
  const otherMapWithSameNpc = [...staticByMap.entries()].find(([mapId, entities]) =>
    mapId !== 'training-dungeon-one' && entities.some(e => e.characterId === q12.deliveryCharacterId))?.[0];
  assert.ok(otherMapWithSameNpc, '应存在其他地图拥有同编号雷曼 NPC');
  // 模拟回归：故意将 quest-12 的 places.ready 删掉
  delete q12.places!.ready;
  // 没有 places.ready 约束时，在 otherMapWithSameNpc 上一定会漏出交付槽
  const session = newStorySession(
    mutated,
    headlessContent.world.actors[mutated.start.actor],
    headlessContent.storyClasses.classes[0],
    headlessContent.items,
    headlessContent.stats,
    headlessContent.battle,
    headlessContent.companions,
  );
  assert.equal(session.accept(q12.id), true);
  assert.equal(session.status(q12.id), 'ready');
  const wrongEntity = staticByMap.get(otherMapWithSameNpc)!.find(e => e.characterId === q12.deliveryCharacterId)!;
  assert.equal(session.npcQuestSlot(wrongEntity.actor, wrongEntity.characterId, wrongEntity.id, otherMapWithSameNpc)?.id, q12.id);
});

async function verifyCancelReentry(campaign: Campaign): Promise<number> {
  const { world, items, stats, battle, storyClasses, companions } = headlessContent;
  const interactionEventIds = new Set(campaign.quests.flatMap(q => q.interactionEvent ? [q.interactionEvent] : []));
  const choiceEvents = campaign.events.filter(event => {
    const script = campaign.scripts[event.script];
    const hasChoice = script?.nodes.some(node => node.exit.type === 'choice');
    return !!hasChoice && (event.repeat === true || interactionEventIds.has(event.id));
  });
  assert.ok(choiceEvents.length >= 8, `应覆盖所有可重复与确认门选择事件，当前 ${choiceEvents.length}`);

  let checked = 0;
  for (const event of choiceEvents) {
    checked++;
    const session = newStorySession(campaign, world.actors[campaign.start.actor], storyClasses.classes[0], items, stats, battle, companions);
    session.applyStoryCommands([{ type: 'travel', destination: { ...campaign.start, facing: 'south' } }]);
    const errors: unknown[] = [];
    const ui: StoryUI = {
      async dialogue() {},
      async choice(_prompt, options) {
        // 选最后一项（通常是「否 / 暂不 / 离开」取消分支）
        return options.at(-1)!;
      },
      async questPopup() {},
      closeDialogue() {},
      skipDialogue() {},
    };
    const presentation = { begin() {}, async execute() {}, async finish() {}, async release() {} };
    const director = new StoryDirector(campaign, session, ui, () => {}, presentation);
    director.onError = err => errors.push(err);
    try {
      const first = await director.trigger({ id: event.id, script: event.script });
      assert.equal(first, true, `事件 ${event.id} 首次触发应成功`);
      await director.whenIdle();
      await new Promise<void>(resolve => setImmediate(resolve));
      await director.whenIdle();
      assert.deepEqual(errors, [], `事件 ${event.id} 取消分支不应报错`);
      const canRetry = director.canTrigger(event.id);
      if (event.repeat) {
        assert.equal(canRetry, true, `可重复选择事件 ${event.id} 选取消后必须仍可再次触发`);
        assert.equal(await director.trigger({ id: event.id, script: event.script }), true, `可重复事件 ${event.id} 第二次触发应成功`);
        await director.whenIdle();
      }
    } finally {
      director.dispose();
    }
  }
  return checked;
}

test('负向矩阵 2：全部可重复选择事件与确认门选“否/取消”后不锁死且可再次触发', async () => {
  const checked = await verifyCancelReentry(headlessContent.campaign);
  assert.ok(checked >= 8);
});

test('负向矩阵 2 反作弊自证：删掉 event-175 的 repeat 后选取消重入必失败', () => {
  const mutated = structuredClone(headlessContent.campaign);
  const ev175 = mutated.events.find(e => e.id === 'event-175')!;
  delete ev175.repeat;
  // 把 event-175 当作目标单独验证：未标 repeat 时，触发一次后 canTrigger 变 false
  const { world, items, stats, battle, storyClasses, companions } = headlessContent;
  const session = newStorySession(mutated, world.actors[mutated.start.actor], storyClasses.classes[0], items, stats, battle, companions);
  session.applyStoryCommands([{ type: 'travel', destination: { ...mutated.start, facing: 'south' } }]);
  const ui: StoryUI = {
    async dialogue() {},
    async choice(_prompt, options) { return options.at(-1)!; },
    async questPopup() {},
    closeDialogue() {},
    skipDialogue() {},
  };
  const director = new StoryDirector(mutated, session, ui, () => {}, { begin() {}, async execute() {}, async finish() {}, async release() {} });
  return (async () => {
    try {
      await director.trigger({ id: 'event-175', script: ev175.script });
      assert.equal(director.canTrigger('event-175'), false, '删掉 repeat 后首次取消即被锁死，验证反例成立');
    } finally {
      director.dispose();
    }
  })();
});

async function verifyPrematureEventSafety(campaign: Campaign): Promise<number> {
  const { world, items, stats, battle, storyClasses, companions } = headlessContent;
  const gatedWorldEvents = campaign.events.filter(
    event => (event.source === 'near' || event.source === 'interaction' || event.source === 'region') && event.condition !== undefined,
  );
  assert.ok(gatedWorldEvents.length >= 50, `应覆盖全部有条件门控的世界触发事件，当前 ${gatedWorldEvents.length}`);

  let checked = 0;
  for (const event of gatedWorldEvents) {
    const session = newStorySession(campaign, world.actors[campaign.start.actor], storyClasses.classes[0], items, stats, battle, companions);
    const mapId = event.map ?? campaign.start.map;
    session.applyStoryCommands([{ type: 'travel', destination: { map: mapId, x: 64, y: 64, facing: 'south' } }]);
    if (event.condition && session.evaluateCondition(event.condition)) continue;
    checked++;
    const errors: unknown[] = [];
    const ui: StoryUI = {
      async dialogue() {},
      async choice(_p, options) { return options.at(-1)!; },
      async questPopup() {},
      closeDialogue() {},
      skipDialogue() {},
    };
    const director = new StoryDirector(campaign, session, ui, () => {}, { begin() {}, async execute() {}, async finish() {}, async release() {} });
    director.onError = err => errors.push(err);
    try {
      const fired = event.source === 'near'
        ? await director.notify('near', event.id, mapId, event.entity ?? 'probe-entity')
        : event.source === 'region'
          ? await director.enterRegion(event.id, mapId)
          : await director.notify('interaction', event.key ?? event.id, mapId, event.entity ?? 'probe-entity');
      assert.deepEqual(errors, [], `前置未满足时尝试触发 ${event.id} 不应抛错`);
      assert.equal(fired, false, `前置未满足时事件 ${event.id} 不应起演`);
    } finally {
      director.dispose();
    }
  }
  return checked;
}

test('负向矩阵 3：全部条件门控的 near/interaction/region 事件在前置未满足时安全拒触发、零崩溃', async () => {
  const checked = await verifyPrematureEventSafety(headlessContent.campaign);
  assert.ok(checked >= 50);
});

test('负向矩阵 3 反作弊自证：删掉 event-263（猎手的遗物）前置条件后早点交互必暴露崩溃', async () => {
  const mutated = structuredClone(headlessContent.campaign);
  const ev263 = mutated.events.find(e => e.id === 'event-263')!;
  delete ev263.condition;
  const { world, items, stats, battle, storyClasses, companions } = headlessContent;
  const session = newStorySession(mutated, world.actors[mutated.start.actor], storyClasses.classes[0], items, stats, battle, companions);
  session.applyStoryCommands([{ type: 'travel', destination: { map: ev263.map ?? mutated.start.map, x: 64, y: 64, facing: 'south' } }]);
  const errors: unknown[] = [];
  const ui: StoryUI = {
    async dialogue() {},
    async choice(_p, options) { return options[0]!; },
    async questPopup() {},
    closeDialogue() {},
    skipDialogue() {},
  };
  const director = new StoryDirector(mutated, session, ui, () => {}, { begin() {}, async execute() {}, async finish() {}, async release() {} });
  director.onError = err => errors.push(err);
  try {
    await assert.rejects(
      () => director.notify('near', 'event-263', ev263.map, 'probe-entity'),
      /不可接取|任务/,
      '删掉 event-263 前置后直接点击猎手尸体必须复现未接前置崩溃',
    );
  } finally {
    director.dispose();
  }
});

function auditWrongMapNearLeaks(campaign: Campaign, staticByMap: Map<string, EntityPlacement[]>): { checked: number; leaks: string[] } {
  const { world, items, stats, battle, storyClasses, companions } = headlessContent;
  // 克隆一份把所有 near 事件的条件放开为 always:true，验证单靠 map 门禁就足以拦截全部跨图误触发
  const unconditional = structuredClone(campaign);
  for (const ev of unconditional.events) {
    if (ev.source === 'near' && ev.map) ev.condition = { type: 'always', value: true };
  }
  const session = newStorySession(
    unconditional,
    world.actors[unconditional.start.actor],
    storyClasses.classes[0],
    items,
    stats,
    battle,
    companions,
  );

  const leaks: string[] = [];
  let checked = 0;
  const scopedNearEvents = campaign.events.filter(ev => ev.source === 'near' && !!ev.map && (ev.near || ev.nearCharacterId));
  for (const ev of scopedNearEvents) {
    for (const [mapId, entities] of staticByMap) {
      if (mapId === ev.map) continue;
      const wrongEntity = entities.find(entity =>
        ev.nearCharacterId && entity.characterId
          ? entity.characterId === ev.nearCharacterId
          : entity.actor === ev.near,
      );
      if (!wrongEntity) continue;
      checked++;
      const indexed = buildStoryTriggerIndex(campaign, mapId, [{ entity: wrongEntity, container: { visible: true } }]);
      const indexedIds = indexed.nearCharacters.flatMap(group => group.events.map(item => item.id));
      if (indexedIds.includes(ev.id)) {
        leaks.push(`触发索引漏入：${ev.id}（限定 ${ev.map}）串入 ${mapId} 的 ${wrongEntity.id}`);
      }
      if (session.nearEvent(wrongEntity, mapId)?.id === ev.id) {
        leaks.push(`会话近身门禁穿透：${ev.id}（限定 ${ev.map}）在 ${mapId} 的 ${wrongEntity.id} 上激活`);
      }
    }
  }
  return { checked, leaks };
}

test('负向矩阵 4：全部限定地图的近身路障/门/开关在非所属地图的同款实体上绝不触发', () => {
  const staticByMap = buildStaticEntitiesByMap();
  const { checked, leaks } = auditWrongMapNearLeaks(headlessContent.campaign, staticByMap);
  assert.ok(checked >= 30, `应覆盖多张跨图共用机关/路障/门/开关组合，实际 ${checked}`);
  assert.deepEqual(leaks, [], `发现跨图近身机关穿透：\n${leaks.join('\n')}`);
});

test('负向矩阵 4 反作弊自证：删掉 event-13 的 map 限定后会在首都同款路障上串图穿透', () => {
  const staticByMap = buildStaticEntitiesByMap();
  const mutated = structuredClone(headlessContent.campaign);
  const ev13 = mutated.events.find(e => e.id === 'event-13')!;
  delete ev13.map;
  ev13.condition = { type: 'always', value: true };
  const capitalBarricade = staticByMap.get('berkel-capital')!.find(e => e.characterId === 'npc-120')!;
  assert.ok(capitalBarricade, '贝勒塞首都应存在同编号路障');
  const { world, items, stats, battle, storyClasses, companions } = headlessContent;
  const session = newStorySession(mutated, world.actors[mutated.start.actor], storyClasses.classes[0], items, stats, battle, companions);
  assert.equal(session.nearEvent(capitalBarricade, 'berkel-capital')?.id, 'event-13', '删掉 map 限定后应在首都串图激活');
});
