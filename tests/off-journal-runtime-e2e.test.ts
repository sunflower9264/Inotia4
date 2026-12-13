import assert from 'node:assert/strict';
import test from 'node:test';
import type { CharacterStatsCatalog } from '../src/domain/character-stats.ts';
import type { Session } from '../src/domain/session.ts';
import type { StoryEvent } from '../src/domain/story-graph.ts';
import { createStoryTestRuntime, loadOfficialQuestContent } from './support/story-test-runtime.ts';

const content = loadOfficialQuestContent();

function eventOf(id: string): StoryEvent {
  const found = content.campaign.events.find(event => event.id === id);
  assert.ok(found, `缺少剧情事件：${id}`);
  return found;
}

function totalExperience(session: Session, stats: CharacterStatsCatalog): number {
  const player = session.hero!.player;
  let total = player.experience;
  for (let level = 1; level < player.level; level++) {
    total += stats.experience[level - 1] ?? 0;
  }
  return total;
}

test('序章《刺杀格里普顿伯爵》端到端：原生路障、遭遇战胜利事件与交付串联全通', async () => {
  const h = createStoryTestRuntime(content, { targetQuestId: 'grafton-mission' });
  try {
    // 1. 开场与 event-1 接取《刺杀格里普顿伯爵》
    assert.equal(await h.fireStoryEvent(eventOf('event-0')), true);
    assert.equal(await h.fireStoryEvent(eventOf('event-1')), true);
    assert.equal(h.session.status('grafton-mission'), 'active');

    // 2. 巡逻 event-11（击败巡逻兵遭遇）与鑫迪 event-2
    assert.equal(await h.fireStoryEvent(eventOf('event-11')), true);
    await h.winActiveEncounters();
    assert.ok(h.session.runtimeState.completedEvents.includes('event-11'));
    assert.equal(await h.fireStoryEvent(eventOf('event-2')), true);
    assert.ok(h.session.runtimeState.completedEvents.includes('event-2'));

    // 3. 影子丛林2 路障（barricade-a1eb664e / npc-120）只在 shadow-forest-east 暴露 near 事件，绝不在首都激活
    h.travelToMapEntrance('shadow-forest-east');
    await h.settle();
    const barricade = h.visibleEntities('shadow-forest-east').find(
      entity => entity.actor === 'barricade-a1eb664e' && entity.characterId === 'npc-120',
    );
    assert.ok(barricade, 'shadow-forest-east 应存在可见路障 barricade-a1eb664e (npc-120)');
    assert.equal(h.session.hasNearEvent(barricade, 'shadow-forest-east'), true, 'event-2 完成后丛林路障应暴露 near 事件');
    assert.equal(h.session.nearEvent(barricade, 'shadow-forest-east')?.id, 'event-13');

    const capitalBarricade = content.maps.get('berkel-capital')!.entities.find(
      entity => entity.actor === 'barricade-a1eb664e' && entity.characterId === 'npc-120',
    );
    assert.ok(capitalBarricade, '贝勒塞首都应存在同款路障实体');
    assert.equal(
      h.session.hasNearEvent(capitalBarricade, 'berkel-capital'),
      false,
      '限定 shadow-forest-east 的 event-13 绝不能在 berkel-capital 激活',
    );

    // 4. 交互路障触发 event-13 并开启 event-13-battle，获胜后自动触发 event-14
    const popupsBeforeBarricade = h.log.popups.length;
    await h.interactWithEntity(barricade, 'shadow-forest-east');
    assert.equal(
      h.session.storyWorld.activeEncounters.some(enc => enc.definitionId === 'event-13-battle'),
      true,
      '交互路障后应开启遭遇战 event-13-battle',
    );
    assert.equal(h.log.popups.length, popupsBeforeBarricade, '原生路障遭遇不应弹出任何日志外任务面板');

    await h.winActiveEncounters();
    assert.ok(h.session.runtimeState.completedEvents.includes('event-13'), 'event-13 应在战后收尾');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-14'), '赢得 event-13-battle 后应自动触发 event-14');
    assert.equal(h.session.hasNearEvent(barricade, 'shadow-forest-east'), false, 'event-13 完成后路障不再重复触发');

    // 5. 偷听 event-3 -> 进入洞穴深处触发 event-4 并开启 event-4-battle
    assert.equal(await h.fireStoryEvent(eventOf('event-3')), true);
    h.travelToMapEntrance('silent-cave-entrance');
    await h.settle();
    h.travelToMapEntrance('silent-cave-depths');
    await h.settle();
    assert.equal(
      h.session.storyWorld.activeEncounters.some(enc => enc.definitionId === 'event-4-battle'),
      true,
      '进入寂静洞穴深处后 event-4 应开启 event-4-battle',
    );

    // 6. 击败格里普顿伯爵遭遇 -> 自动触发 event-5 且《刺杀格里普顿伯爵》进入待交付
    await h.winActiveEncounters();
    assert.ok(h.session.runtimeState.completedEvents.includes('event-4'));
    assert.ok(h.session.runtimeState.completedEvents.includes('event-5'), '赢得 event-4-battle 后应自动触发 event-5');
    assert.equal(h.session.status('grafton-mission'), 'ready', '击败格里普顿伯爵后任务进入待交付');

    // 7. 返回黑暗骑士团营地找达里乌斯交付 -> 完成 grafton-mission 并自动串联 event-6
    h.travelToMapEntrance('silent-cave-entrance');
    await h.settle();
    h.travelToMapEntrance('shadow-forest-east');
    await h.settle();
    h.travelToMapEntrance('shadow-forest-west');
    await h.settle();
    h.travelToMapEntrance('shadow-camp');
    await h.settle();

    const darius = h.locateEntity('darius', 'npc-40', ['shadow-camp']);
    assert.equal(darius.mapId, 'shadow-camp');
    await h.interactWithEntity(darius.entity, 'shadow-camp');

    assert.equal(h.session.status('grafton-mission'), 'completed', '交付给达里乌斯后应完成《刺杀格里普顿伯爵》');
    assert.ok(h.session.runtimeState.completedEvents.includes('event-6'), '完成《刺杀格里普顿伯爵》后应自动触发 event-6');
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});

test('矿山地下室木栅栏（event-62 → event-63）：无钥匙拦截，持钥匙解锁消耗 1 把并经 exp-give 发放 500 经验', async () => {
  const h = createStoryTestRuntime(content);
  const mapId = 'mine-undergrounds-b1-2a701c06';
  try {
    // 1. 完成 quest-47，真实触发 event-62（获得 1 把矿山西区钥匙并接取 quest-48）
    assert.equal(h.session.accept('quest-47'), true);
    assert.equal(h.session.complete('quest-47'), true);
    await h.settle();
    assert.ok(h.session.runtimeState.completedEvents.includes('event-62'), '完成 quest-47 应自动触发 event-62');
    assert.equal(h.session.itemCount('west-mine-key'), 1, 'event-62 应发放 1 把矿山西区钥匙');

    h.director.holdTriggers();
    h.placeAtDestination({ map: mapId, x: 88, y: 376, facing: 'west' });
    h.director.releaseTriggers();

    const gate = h.visibleEntities(mapId).find(
      entity => entity.actor === 'barricade-a63be1c1' && entity.characterId === 'npc-341',
    );
    assert.ok(gate, '矿山地下室 B1 应存在可见路障 barricade-a63be1c1 (npc-341)');

    // 2. 拿走矿山西区钥匙时无法解锁
    assert.equal(h.session.bag.remove('west-mine-key', 1), true);
    h.session.refresh();
    assert.equal(h.session.itemCount('west-mine-key'), 0);
    assert.equal(h.session.hasNearEvent(gate, mapId), false, '缺少 west-mine-key 时 event-63 不得激活');
    await h.director.interact(gate, content.world.actors[gate.actor]!);
    await h.settle();
    assert.equal(h.session.runtimeState.completedEvents.includes('event-63'), false, '无钥匙交互不得触发 event-63');

    // 3. 持有钥匙后开放 event-63，解锁消耗 1 把钥匙并发放 500 经验
    h.session.bag.add('west-mine-key', 1);
    h.session.refresh();
    assert.equal(h.session.hasNearEvent(gate, mapId), true, '持有 west-mine-key 后应激活 event-63');
    assert.equal(h.session.nearEvent(gate, mapId)?.id, 'event-63');

    const expBefore = totalExperience(h.session, content.stats);
    const popupsBefore = h.log.popups.length;
    await h.interactWithEntity(gate, mapId);

    assert.ok(h.session.runtimeState.completedEvents.includes('event-63'), '应完成解锁事件 event-63');
    assert.equal(h.session.itemCount('west-mine-key'), 0, '解锁应消耗 1 把 west-mine-key');
    assert.equal(totalExperience(h.session, content.stats) - expBefore, 500, 'event-63 应经 exp-give 精确发放 500 经验');
    assert.equal(h.log.popups.length, popupsBefore, '原生路障解锁不弹任务弹窗');
    assert.equal(
      h.visibleEntities(mapId).some(entity => entity.characterId === 'npc-341'),
      false,
      '解锁后路障应从矿山地下室移除',
    );
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});

test('红帽盗贼团地下室四开关（event-123 → event-bandit-switch-1..4 → event-124）：3 个开关不开门，第 4 个开关后开门', async () => {
  const h = createStoryTestRuntime(content);
  const hideoutMap = 'redhoods-hideout-59b7c357';
  const basementMap = 'redhoods-hideout-basement-6ad1e625';
  try {
    // 1. 激活 quest-78 并真实触发区域事件 event-123
    h.director.holdTriggers();
    h.session.questBook.forceAvailable('quest-78', true);
    assert.equal(h.session.accept('quest-78'), true);
    h.session.questBook.forceAvailable('quest-78', false);
    h.placeAtDestination({ map: hideoutMap, x: 552, y: 40, facing: 'north' });
    h.director.releaseTriggers();

    assert.equal(await h.fireStoryEvent(eventOf('event-123')), true);
    assert.ok(h.session.runtimeState.completedEvents.includes('event-123'));

    // 2. 进入地下室，验证门（bandit-door-295 / npc-295）可见但尚未解锁
    h.director.holdTriggers();
    h.placeAtDestination({ map: basementMap, x: 280, y: 120, facing: 'north' });
    h.director.releaseTriggers();

    const findDoor = () => h.visibleEntities(basementMap).find(
      entity => entity.actor === 'bandit-door-295' && entity.characterId === 'npc-295',
    );
    assert.ok(findDoor(), 'event-123 完成后地下室门 bandit-door-295 应可见');
    assert.equal(h.session.hasNearEvent(findDoor()!, basementMap), false, '未按开关前门不得解锁');

    const switchSpecs = [
      { actor: 'switch-81c1a471', cid: 'npc-297', flag: 'story:bandit-switch-1', eventId: 'event-bandit-switch-1' },
      { actor: 'switch-697e2a44', cid: 'npc-298', flag: 'story:bandit-switch-2', eventId: 'event-bandit-switch-2' },
      { actor: 'switch-2bef1b1d', cid: 'npc-299', flag: 'story:bandit-switch-3', eventId: 'event-bandit-switch-3' },
      { actor: 'switch-13827c9a', cid: 'npc-300', flag: 'story:bandit-switch-4', eventId: 'event-bandit-switch-4' },
    ] as const;

    // 3. 依次按下前 3 个开关，门必须保持关闭
    for (const sw of switchSpecs.slice(0, 3)) {
      const entity = h.visibleEntities(basementMap).find(e => e.actor === sw.actor && e.characterId === sw.cid);
      assert.ok(entity, `缺少开关 ${sw.actor}(${sw.cid})`);
      assert.equal(h.session.nearEvent(entity, basementMap)?.id, sw.eventId);
      await h.interactWithEntity(entity, basementMap);
      assert.equal(h.session.flags.has(sw.flag), true, `按下后应置位 ${sw.flag}`);
      assert.equal(h.session.hasNearEvent(entity, basementMap), false, `同一开关 ${sw.eventId} 不应重复激活`);
    }

    const doorAfter3 = findDoor();
    assert.ok(doorAfter3, '只按 3 个开关时门仍应保持可见');
    assert.equal(h.session.hasNearEvent(doorAfter3, basementMap), false, '只按 3 个开关时 event-124 不得激活');
    await h.director.interact(doorAfter3, content.world.actors[doorAfter3.actor]!);
    await h.settle();
    assert.equal(h.session.runtimeState.completedEvents.includes('event-124'), false, '3 个开关后门仍保持关闭');

    // 4. 按下第 4 个开关后门激活 event-124，交互后开启
    const fourth = switchSpecs[3];
    const fourthEntity = h.visibleEntities(basementMap).find(e => e.actor === fourth.actor && e.characterId === fourth.cid);
    assert.ok(fourthEntity, '缺少第 4 个开关');
    await h.interactWithEntity(fourthEntity, basementMap);
    assert.equal(h.session.flags.has(fourth.flag), true);

    const doorAfter4 = findDoor();
    assert.ok(doorAfter4, '第 4 个开关按下后门仍待玩家交互开启');
    assert.equal(h.session.hasNearEvent(doorAfter4, basementMap), true, '4 个开关全部按下后门应激活 event-124');
    assert.equal(h.session.nearEvent(doorAfter4, basementMap)?.id, 'event-124');

    await h.interactWithEntity(doorAfter4, basementMap);
    assert.ok(h.session.runtimeState.completedEvents.includes('event-124'), '交互后应完成开门事件 event-124');
    assert.equal(findDoor(), undefined, 'event-124 完成后门应移开');
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});

test('塔卡尔森林水井（event-229 → event-quest-198-well）：取水发放 1 份纯净的水与 2134 经验', async () => {
  const h = createStoryTestRuntime(content);
  const meadowMap = 'piolren-meadows-6-24b3a457';
  const woodsMap = 'takal-woods-51810b26';
  try {
    // 1. 使 quest-196 就绪并触发 event-229
    h.director.holdTriggers();
    h.session.questBook.forceAvailable('quest-196', true);
    assert.equal(h.session.accept('quest-196'), true);
    h.session.questBook.forceAvailable('quest-196', false);
    const st196 = h.session.questBook.state('quest-196')!;
    h.session.questBook.forceProgress('quest-196', { ...st196, status: 'ready' });
    h.placeAtDestination({ map: meadowMap, x: 216, y: 520, facing: 'south' });
    h.director.releaseTriggers();

    assert.equal(await h.fireStoryEvent(eventOf('event-229')), true);
    assert.ok(h.session.runtimeState.completedEvents.includes('event-229'));

    // 2. 前往塔卡尔森林，验证水井（well-dc439825 / npc-137）暴露 event-quest-198-well
    h.director.holdTriggers();
    h.placeAtDestination({ map: woodsMap, x: 616, y: 360, facing: 'north' });
    h.director.releaseTriggers();

    const well = h.visibleEntities(woodsMap).find(
      entity => entity.actor === 'well-dc439825' && entity.characterId === 'npc-137',
    );
    assert.ok(well, '塔卡尔森林应存在可见水井 well-dc439825 (npc-137)');
    assert.equal(h.session.hasNearEvent(well, woodsMap), true);
    assert.equal(h.session.nearEvent(well, woodsMap)?.id, 'event-quest-198-well');

    const waterBefore = h.session.itemCount('pure-water');
    const expBefore = totalExperience(h.session, content.stats);
    const popupsBefore = h.log.popups.length;

    await h.interactWithEntity(well, woodsMap);

    assert.ok(h.session.runtimeState.completedEvents.includes('event-quest-198-well'));
    assert.equal(h.session.itemCount('pure-water') - waterBefore, 1, '取水应发放 1 份 pure-water');
    assert.equal(totalExperience(h.session, content.stats) - expBefore, 2134, '取水应经 exp-give 精确发放 2134 经验');
    assert.equal(h.log.popups.length, popupsBefore, '水井取水不应弹出任何任务弹窗');
    assert.equal(h.session.hasNearEvent(well, woodsMap), false, '一次性取水事件完成后不再重复触发');
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});

test('流放之地 6 钥匙掉落规则（exile-door-1..3-key）：event-549 后生效，event-550 开门后停止要求 key', async () => {
  const h = createStoryTestRuntime(content);
  const mapId = 'land-of-exile-6-d87a215d';
  const requiredItems = () => h.session.questDropRequirements().flat().map(req => req.item);
  try {
    h.director.holdTriggers();
    h.placeAtDestination({ map: mapId, x: 472, y: 400, facing: 'north' });
    h.director.releaseTriggers();

    // 1. event-549 完成前不要求 3 把钥匙掉落
    for (const item of ['key', 'key-2', 'key-3']) {
      assert.equal(requiredItems().includes(item), false, `event-549 前不应要求 ${item}`);
    }

    // 2. 触发区域事件 event-549 后，3 条 itemDropRules 全部激活
    assert.equal(await h.fireStoryEvent(eventOf('event-549')), true);
    assert.ok(h.session.runtimeState.completedEvents.includes('event-549'));
    for (const item of ['key', 'key-2', 'key-3']) {
      assert.equal(requiredItems().includes(item), true, `event-549 后 questDropRequirements 应包含 ${item}`);
    }

    // 3. 1 号门在未持有 key 时不得开启；持有 key 后交互触发 event-550，消耗 key 并停止要求 key
    const door1 = h.visibleEntities(mapId).find(
      entity => entity.actor === 'closed-door-f859a8ad' && entity.characterId === 'npc-602',
    );
    assert.ok(door1, '流放之地 6 应存在 1 号锁门 closed-door-f859a8ad (npc-602)');
    assert.equal(h.session.hasNearEvent(door1, mapId), false, '缺少 key 时 1 号门不得解锁');

    h.session.bag.add('key', 1);
    h.session.refresh();
    assert.equal(h.session.hasNearEvent(door1, mapId), true, '持有 key 后 1 号门应激活 event-550');
    assert.equal(h.session.nearEvent(door1, mapId)?.id, 'event-550');

    await h.interactWithEntity(door1, mapId);
    assert.ok(h.session.runtimeState.completedEvents.includes('event-550'));
    assert.equal(h.session.itemCount('key'), 0, '开 1 号门应消耗 key');

    const afterDoor1 = requiredItems();
    assert.equal(afterDoor1.includes('key'), false, 'event-550 解锁 1 号门后应停止要求 key 掉落');
    assert.equal(afterDoor1.includes('key-2'), true, '2 号门未开时仍应要求 key-2');
    assert.equal(afterDoor1.includes('key-3'), true, '3 号门未开时仍应要求 key-3');
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});
