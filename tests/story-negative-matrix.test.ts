import assert from 'node:assert/strict';
import test from 'node:test';
import type { Campaign, CampaignQuest } from '../src/domain/campaign.ts';
import type { EntityPlacement } from '../src/domain/content.ts';
import type { StoryPlace } from '../src/domain/story-graph.ts';
import { newStorySession } from '../src/domain/story-class.ts';
import { StoryDirector, type StoryUI } from '../src/domain/story-director.ts';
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

function auditWrongMapDeliveryLeaks(campaign: Campaign, staticByMap: Map<string, EntityPlacement[]>): string[] {
  const { world, items, stats, battle, storyClasses, companions } = headlessContent;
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

    const session = newStorySession(campaign, world.actors[campaign.start.actor], storyClasses.classes[0], items, stats, battle, companions);
    session.questBook.forceAvailable(quest.id, true);
    session.accept(quest.id);
    const current = session.questBook.state(quest.id)!;
    session.questBook.forceProgress(quest.id, {
      ...current,
      status: 'ready',
      goals: Object.fromEntries(quest.goals.map(goal => [goal.id, goal.quantity])),
    });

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

test('负向矩阵 1 反作弊自证：把 quest-50 的 places.ready 放宽到无关矿山图时必检出串图', () => {
  const staticByMap = buildStaticEntitiesByMap();
  const mutated = structuredClone(headlessContent.campaign);
  const q50 = mutated.quests.find(q => q.id === 'quest-50')!;
  const otherMapWithSameNpc = [...staticByMap.entries()].find(([mapId, entities]) =>
    mapId !== 'mine-undergrounds-b1-2a701c06' && entities.some(e => e.characterId === q50.deliveryCharacterId))?.[0];
  assert.ok(otherMapWithSameNpc, '应存在其他地图拥有同编号路障');
  // 模拟回归：故意将 quest-50 的 interactionEvent 清掉并放宽 places.ready
  delete q50.places!.ready;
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
  session.questBook.forceAvailable(q50.id, true);
  session.accept(q50.id);
  const st = session.questBook.state(q50.id)!;
  session.questBook.forceProgress(q50.id, { ...st, status: 'ready', goals: Object.fromEntries(q50.goals.map(g => [g.id, g.quantity])) });
  const wrongEntity = staticByMap.get(otherMapWithSameNpc)!.find(e => e.characterId === q50.deliveryCharacterId)!;
  assert.equal(session.npcQuestSlot(wrongEntity.actor, wrongEntity.characterId, wrongEntity.id, otherMapWithSameNpc)?.id, q50.id);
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
