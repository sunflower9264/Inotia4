import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { parseCampaign } from '../src/application/content-validation.ts';
import { storyItemNetGrants } from '../src/application/quest-item-grants.ts';
import type { Campaign } from '../src/domain/campaign.ts';
import type { CharacterStatsCatalog } from '../src/domain/character-stats.ts';
import type { StoryCommand } from '../src/domain/story-graph.ts';
import type { StoryCondition } from '../src/domain/story-condition.ts';
import { createMiniQuestWorld } from './support/quest-mini-world.ts';
import { createStoryTestRuntime, type QuestHarnessContent } from './support/story-test-runtime.ts';

const official = JSON.parse(
  fs.readFileSync(new URL('../public/content/campaign.json', import.meta.url), 'utf8'),
) as Campaign;

function officialEvent(id: string) {
  const found = official.events.find(event => event.id === id);
  assert.ok(found, `缺少官方事件：${id}`);
  return found;
}

function officialScript(name: string) {
  const found = official.scripts[name];
  assert.ok(found, `缺少官方脚本：${name}`);
  return found;
}

function scriptCommands(name: string): StoryCommand[] {
  return officialScript(name).nodes.flatMap(node => node.commands);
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

function hasCommand(
  commands: readonly StoryCommand[],
  predicate: (command: StoryCommand) => boolean,
): boolean {
  return commands.some(predicate);
}

/** 合成小世界直接复用官方脚本节点里的发放命令，避免手抄物品发放数值。 */
const syntheticKeyGrantCommands = officialScript('event-62').nodes.find(node => node.id === 'scene-2')?.commands ?? [];
assert.ok(syntheticKeyGrantCommands.length > 0, '官方 event-62/scene-2 应存在钥匙发放命令');
const syntheticWellCommands = officialScript('event-quest-198-well').nodes.find(node => node.id === 'scene-1')?.commands ?? [];
assert.ok(syntheticWellCommands.length > 0, '官方 event-quest-198-well/scene-1 应存在取水命令');

function createEnvironmentContent(): QuestHarnessContent {
  const mini = createMiniQuestWorld();
  const template = mini.world.actors.captain!;
  const actor = (id: string, name: string, description: string) => ({
    ...template,
    id,
    name,
    description,
    portrait: null,
  });
  const world = {
    ...mini.world,
    actors: {
      ...mini.world.actors,
      giver: actor('giver', '矿工', '递来一把矿山西区钥匙。'),
      switch_1: actor('switch_1', '开关一', '墙上的旧开关。'),
      switch_2: actor('switch_2', '开关二', '墙上的旧开关。'),
      switch_3: actor('switch_3', '开关三', '墙上的旧开关。'),
      switch_4: actor('switch_4', '开关四', '墙上的旧开关。'),
      door: actor('door', '机关铁门', '锁着的铁门。'),
      well: actor('well', '古井', '井水清冽。'),
    },
  };
  const camp = structuredClone(mini.maps.get('camp')!);
  camp.entities = [
    ...camp.entities,
    { id: 'ent-giver', actor: 'giver', characterId: 'npc-giver', x: 32, y: 128, flip: false },
    { id: 'ent-switch-1', actor: 'switch_1', characterId: 'npc-switch-1', x: 56, y: 128, flip: false },
    { id: 'ent-switch-2', actor: 'switch_2', characterId: 'npc-switch-2', x: 80, y: 128, flip: false },
    { id: 'ent-switch-3', actor: 'switch_3', characterId: 'npc-switch-3', x: 104, y: 128, flip: false },
    { id: 'ent-switch-4', actor: 'switch_4', characterId: 'npc-switch-4', x: 128, y: 128, flip: false },
    { id: 'ent-door', actor: 'door', characterId: 'npc-door', x: 40, y: 112, flip: false },
    { id: 'ent-well', actor: 'well', characterId: 'npc-well', x: 72, y: 112, flip: false },
  ];
  const maps = new Map(mini.maps);
  maps.set('camp', camp);

  const emptyNode = (id: string, commands: StoryCommand[] = []) => ({
    id,
    presentation: [],
    commands,
    exit: { type: 'end' as const },
  });
  const nearEvent = (
    id: string,
    near: string,
    nearCharacterId: string,
    script: string,
    condition?: StoryCondition,
  ) => ({
    id,
    source: 'near' as const,
    map: 'camp',
    near,
    nearCharacterId,
    script,
    questIds: [],
    storyQuestIds: [],
    storyRole: 'world' as const,
    ...(condition ? { condition } : {}),
    place: { type: 'fixed' as const, map: 'camp', x: 32, y: 128, source: 'event-near' },
  });

  const campaign = parseCampaign({
    version: 2,
    contentVersion: 1,
    start: { map: 'camp', x: 64, y: 80, facing: 'south', actor: 'kiyan', script: 'event-start' },
    questGroups: [],
    quests: [],
    placements: [],
    scripts: {
      'event-start': {
        owner: { kind: 'event', event: 'ev-start' },
        entry: 'done',
        nodes: [emptyNode('done')],
      },
      'event-give-key': {
        owner: { kind: 'event', event: 'ev-give-key' },
        entry: 'give',
        nodes: [emptyNode('give', [...syntheticKeyGrantCommands])],
      },
      'event-open-mine': {
        owner: { kind: 'event', event: 'ev-open-mine' },
        entry: 'unlock',
        nodes: [emptyNode('unlock', [
          { type: 'item-take', item: 'west-mine-key', quantity: 1 },
          { type: 'exp-give', amount: 500 },
        ])],
      },
      ...Object.fromEntries([1, 2, 3, 4].flatMap(index => {
        const eventId = `ev-switch-${index}`;
        return [[`event-switch-${index}`, {
          owner: { kind: 'event' as const, event: eventId },
          entry: 'press',
          nodes: [emptyNode('press', [{ type: 'flag' as const, flag: `env:switch-${index}`, value: true }])],
        }]];
      })),
      'event-open-door': {
        owner: { kind: 'event', event: 'ev-open-door' },
        entry: 'open',
        nodes: [emptyNode('open', [{ type: 'flag', flag: 'env:door-open', value: true }])],
      },
      'event-well': {
        owner: { kind: 'event', event: 'ev-well' },
        entry: 'draw',
        nodes: [emptyNode('draw', [...syntheticWellCommands])],
      },
    },
    events: [
      { id: 'ev-start', source: 'start', script: 'event-start', questIds: [], storyQuestIds: [], storyRole: 'world', place: { type: 'fixed', map: 'camp', x: 64, y: 80, source: 'campaign-start' } },
      nearEvent('ev-give-key', 'giver', 'npc-giver', 'event-give-key'),
      nearEvent('ev-open-mine', 'barricade', 'npc-barricade', 'event-open-mine', {
        type: 'item', item: 'west-mine-key', atLeast: 1,
      }),
      ...([1, 2, 3, 4] as const).map(index => nearEvent(
        `ev-switch-${index}`,
        `switch_${index}`,
        `npc-switch-${index}`,
        `event-switch-${index}`,
        { type: 'not', condition: { type: 'flag', flag: `env:switch-${index}` } },
      )),
      nearEvent('ev-open-door', 'door', 'npc-door', 'event-open-door', {
        type: 'all',
        conditions: [1, 2, 3, 4].map(index => ({
          type: 'flag' as const, flag: `env:switch-${index}`, value: true,
        })),
      }),
      nearEvent('ev-well', 'well', 'npc-well', 'event-well'),
    ],
    entityRules: [
      {
        id: 'env-hide-barricade',
        map: 'camp',
        actor: 'barricade',
        characterId: 'npc-barricade',
        condition: { type: 'not', condition: { type: 'event', event: 'ev-open-mine', status: 'completed' } },
      },
      {
        id: 'env-hide-door',
        map: 'camp',
        actor: 'door',
        characterId: 'npc-door',
        condition: { type: 'not', condition: { type: 'event', event: 'ev-open-door', status: 'completed' } },
      },
    ],
  });

  return { ...mini, campaign, world, maps };
}

const env = createEnvironmentContent();

function totalExperience(
  session: ReturnType<typeof createStoryTestRuntime>['session'],
  stats: CharacterStatsCatalog,
): number {
  const player = session.hero!.player;
  let total = player.experience;
  for (let level = 1; level < player.level; level++) {
    total += stats.experience[level - 1] ?? 0;
  }
  return total;
}

test('环境规则：物品门槛 near 事件在无钥匙时拦截，持钥匙交互消耗钥匙、发 500 经验并隐藏路障', async () => {
  const h = createStoryTestRuntime(env);
  try {
    const giver = env.maps.get('camp')!.entities.find(entity => entity.id === 'ent-giver')!;
    const barricade = env.maps.get('camp')!.entities.find(entity => entity.id === 'ent-barricade')!;
    assert.equal(h.visibleEntities('camp').some(entity => entity.id === 'ent-barricade'), true, '解锁前路障应可见');
    assert.equal(h.session.hasNearEvent(barricade, 'camp'), false, '缺少 west-mine-key 时 near 事件不得激活');
    await h.director.interact(barricade, env.world.actors[barricade.actor]!);
    await h.settle();
    assert.equal(h.session.runtimeState.completedEvents.includes('ev-open-mine'), false, '无钥匙交互不得解锁');
    assert.equal(h.session.itemCount('west-mine-key'), 0);

    await h.interactWithEntity(giver, 'camp');
    assert.equal(h.session.itemCount('west-mine-key'), 1, '与矿工交互应获得 1 把钥匙');

    assert.equal(h.session.hasNearEvent(barricade, 'camp'), true, '持有钥匙后 near 事件应激活');
    assert.equal(h.session.nearEvent(barricade, 'camp')?.id, 'ev-open-mine');

    const expBefore = totalExperience(h.session, env.stats);
    const popupsBefore = h.log.popups.length;
    await h.interactWithEntity(barricade, 'camp');

    assert.ok(h.session.runtimeState.completedEvents.includes('ev-open-mine'));
    assert.equal(h.session.itemCount('west-mine-key'), 0, '解锁应消耗 1 把钥匙');
    assert.equal(totalExperience(h.session, env.stats) - expBefore, 500, '解锁应发放 500 经验');
    assert.equal(h.log.popups.length, popupsBefore, '原生路障解锁不弹任务弹窗');
    assert.equal(h.session.hasNearEvent(barricade, 'camp'), false, '解锁完成后事件不再重复激活');
    assert.equal(
      h.visibleEntities('camp').some(entity => entity.id === 'ent-barricade'),
      false,
      '解锁后路障应由实体规则隐藏',
    );
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});

test('环境规则：四开关门只有第 4 个 flag 置位后才激活，每个开关单次触发', async () => {
  const h = createStoryTestRuntime(env);
  const door = env.maps.get('camp')!.entities.find(entity => entity.id === 'ent-door')!;
  try {
    assert.equal(h.visibleEntities('camp').some(entity => entity.id === 'ent-door'), true, '未开门前门应可见');
    assert.equal(h.session.hasNearEvent(door, 'camp'), false, '没有开关 flag 时门不得解锁');

    for (let index = 1; index <= 3; index++) {
      const entity = env.maps.get('camp')!.entities.find(item => item.id === `ent-switch-${index}`)!;
      assert.equal(h.session.nearEvent(entity, 'camp')?.id, `ev-switch-${index}`);
      await h.interactWithEntity(entity, 'camp');
      assert.equal(h.session.storyWorld.hasFlag(`env:switch-${index}`), true, `按下后应置位开关 ${index}`);
      assert.equal(h.session.hasNearEvent(entity, 'camp'), false, `开关 ${index} 单次触发，不应重复激活`);
      assert.equal(h.session.hasNearEvent(door, 'camp'), false, `只按 ${index} 个开关时门不得解锁`);
    }
    await h.director.interact(door, env.world.actors[door.actor]!);
    await h.settle();
    assert.equal(h.session.runtimeState.completedEvents.includes('ev-open-door'), false, '3 个开关后门仍保持关闭');

    const fourth = env.maps.get('camp')!.entities.find(item => item.id === 'ent-switch-4')!;
    await h.interactWithEntity(fourth, 'camp');
    assert.equal(h.session.storyWorld.hasFlag('env:switch-4'), true);
    assert.equal(h.session.nearEvent(door, 'camp')?.id, 'ev-open-door', '第 4 个开关后门激活开门事件');

    await h.interactWithEntity(door, 'camp');
    assert.ok(h.session.runtimeState.completedEvents.includes('ev-open-door'));
    assert.equal(h.session.storyWorld.hasFlag('env:door-open'), true);
    assert.equal(h.visibleEntities('camp').some(entity => entity.id === 'ent-door'), false, '开门后门应隐藏');
    assert.equal(h.session.hasNearEvent(door, 'camp'), false, '开门事件完成后门不再激活');
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});

test('环境规则：一次性水井 near 事件发 1 份纯净的水与 2134 经验且不弹窗，二次交互不重复发放', async () => {
  const h = createStoryTestRuntime(env);
  const well = env.maps.get('camp')!.entities.find(entity => entity.id === 'ent-well')!;
  try {
    assert.equal(h.session.nearEvent(well, 'camp')?.id, 'ev-well');
    const waterBefore = h.session.itemCount('pure-water');
    const expBefore = totalExperience(h.session, env.stats);
    const popupsBefore = h.log.popups.length;

    await h.interactWithEntity(well, 'camp');

    assert.ok(h.session.runtimeState.completedEvents.includes('ev-well'));
    assert.equal(h.session.itemCount('pure-water') - waterBefore, 1, '取水应发放 1 份 pure-water');
    assert.equal(totalExperience(h.session, env.stats) - expBefore, 2134, '取水应发放 2134 经验');
    assert.equal(h.log.popups.length, popupsBefore, '水井取水不应弹出任何任务弹窗');
    assert.equal(h.session.hasNearEvent(well, 'camp'), false, '一次性取水事件完成后不再重复触发');

    await h.director.interact(well, env.world.actors[well.actor]!);
    await h.settle();
    assert.equal(h.session.itemCount('pure-water') - waterBefore, 1, '二次交互不得重复发水');
    assert.equal(totalExperience(h.session, env.stats) - expBefore, 2134, '二次交互不得重复发经验');
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});

test('官方内容静态锁：矿山木栅栏、四开关与水井的事件条件、脚本命令与实体规则', () => {
  // 矿山地下室木栅栏（event-62 -> event-63）
  const event62 = officialEvent('event-62');
  assert.equal(event62.source, 'quest');
  assert.equal(
    conditionMatches(event62.condition, value => value.type === 'quest' && value.quest === 'quest-47' && value.status === 'completed'),
    true,
    'event-62 需要 quest-47 已完成',
  );
  const commands62 = scriptCommands(event62.script);
  const event62NetGrants = storyItemNetGrants({ quests: [], scripts: { 'event-62': officialScript(event62.script) } });
  assert.equal(event62NetGrants.get('west-mine-key'), 1, 'event-62 脚本净发放 1 把 west-mine-key');
  assert.equal(
    hasCommand(commands62, command => command.type === 'quest' && command.command.type === 'accept' && command.command.quest === 'quest-48'),
    true,
  );

  const event63 = officialEvent('event-63');
  assert.equal(event63.source, 'near');
  assert.equal(event63.map, 'mine-undergrounds-b1-2a701c06');
  assert.equal(event63.near, 'barricade-a63be1c1');
  assert.equal(event63.nearCharacterId, 'npc-341');
  assert.equal(
    conditionMatches(event63.condition, value => value.type === 'event' && value.event === 'event-62' && value.status === 'completed'),
    true,
  );
  assert.equal(
    conditionMatches(event63.condition, value => value.type === 'item' && value.item === 'west-mine-key' && value.atLeast === 1),
    true,
    'event-63 需要持有 west-mine-key',
  );
  const commands63 = scriptCommands(event63.script);
  assert.equal(hasCommand(commands63, command => command.type === 'item-take' && command.item === 'west-mine-key' && command.quantity === 1), true);
  assert.equal(hasCommand(commands63, command => command.type === 'exp-give' && command.amount === 500), true);
  const mineHideRule = (official.entityRules ?? []).find(rule =>
    rule.map === 'mine-undergrounds-b1-2a701c06' && rule.characterId === 'npc-341');
  assert.ok(mineHideRule, '缺少矿山地下室路障显隐规则');
  assert.equal(
    conditionMatches(mineHideRule.condition, value => value.type === 'event' && value.event === 'event-63' && value.status === 'completed'),
    true,
    '路障应随 event-63 完成隐藏',
  );
  assert.equal(conditionMatches(mineHideRule.condition, value => value.type === 'not'), true, '显隐规则应对完成事件取反');

  // 红帽盗贼团地下室四开关（event-123 -> 4 个 flag -> event-124）
  const event123 = officialEvent('event-123');
  assert.equal(event123.source, 'region');
  assert.equal(
    conditionMatches(event123.condition, value => value.type === 'quest' && value.quest === 'quest-78' && value.status === 'active'),
    true,
  );
  const switches = [
    ['event-bandit-switch-1', 'switch-81c1a471', 'npc-297', 'story:bandit-switch-1'],
    ['event-bandit-switch-2', 'switch-697e2a44', 'npc-298', 'story:bandit-switch-2'],
    ['event-bandit-switch-3', 'switch-2bef1b1d', 'npc-299', 'story:bandit-switch-3'],
    ['event-bandit-switch-4', 'switch-13827c9a', 'npc-300', 'story:bandit-switch-4'],
  ] as const;
  for (const [eventId, actor, characterId, flag] of switches) {
    const event = officialEvent(eventId);
    assert.equal(event.source, 'near');
    assert.equal(event.map, 'redhoods-hideout-basement-6ad1e625');
    assert.equal(event.near, actor);
    assert.equal(event.nearCharacterId, characterId);
    assert.equal(
      conditionMatches(event.condition, value => value.type === 'event' && value.event === 'event-123' && value.status === 'completed'),
      true,
      `${eventId} 需要 event-123 已完成`,
    );
    assert.equal(
      conditionMatches(event.condition, value => value.type === 'flag' && value.flag === flag),
      true,
      `${eventId} 需要读取 ${flag}`,
    );
    assert.equal(conditionMatches(event.condition, value => value.type === 'not'), true, `${eventId} 应对开关标记取反防重触`);
    assert.equal(
      hasCommand(scriptCommands(event.script), command => command.type === 'flag' && command.flag === flag && command.value === true),
      true,
      `${eventId} 脚本应置位 ${flag}`,
    );
  }
  const event124 = officialEvent('event-124');
  assert.equal(event124.source, 'near');
  assert.equal(event124.map, 'redhoods-hideout-basement-6ad1e625');
  assert.equal(event124.near, 'bandit-door-295');
  assert.equal(event124.nearCharacterId, 'npc-295');
  assert.equal(
    conditionMatches(event124.condition, value => value.type === 'event' && value.event === 'event-123' && value.status === 'completed'),
    true,
  );
  for (const [, , , flag] of switches) {
    assert.equal(
      conditionMatches(event124.condition, value => value.type === 'flag' && value.flag === flag),
      true,
      `event-124 需要 ${flag}`,
    );
  }
  const doorPlacement = official.placements.find(placement => placement.id === 'story-npc-295');
  assert.ok(doorPlacement, '缺少机关门剧情摆放 story-npc-295');
  assert.equal(
    conditionMatches(doorPlacement.condition, value => value.type === 'event' && value.event === 'event-123' && value.status === 'completed'),
    true,
  );
  assert.equal(
    conditionMatches(doorPlacement.condition, value => value.type === 'event' && value.event === 'event-124' && value.status === 'completed'),
    true,
  );

  // 塔卡尔森林水井（event-229 -> event-quest-198-well）
  const event229 = officialEvent('event-229');
  assert.equal(event229.source, 'region');
  assert.equal(
    conditionMatches(event229.condition, value => value.type === 'quest' && value.quest === 'quest-196' && value.status === 'ready'),
    true,
  );
  const eventWell = officialEvent('event-quest-198-well');
  assert.equal(eventWell.source, 'near');
  assert.equal(eventWell.map, 'takal-woods-51810b26');
  assert.equal(eventWell.near, 'well-dc439825');
  assert.equal(eventWell.nearCharacterId, 'npc-137');
  assert.equal(
    conditionMatches(eventWell.condition, value => value.type === 'event' && value.event === 'event-229' && value.status === 'completed'),
    true,
  );
  const wellCommands = scriptCommands(eventWell.script);
  const wellNetGrants = storyItemNetGrants({ quests: [], scripts: { 'event-quest-198-well': officialScript(eventWell.script) } });
  assert.equal(wellNetGrants.get('pure-water'), 1, '水井脚本净发放 1 份 pure-water');
  assert.equal(hasCommand(wellCommands, command => command.type === 'exp-give' && command.amount === 2134), true);
});

test('官方内容静态锁：流放之地 6 三条钥匙掉落规则、event-550 条件与 item-take；通用机制由规则测试覆盖', () => {
  // 通用 itemDropRules 条件求值与掉落要求由 tests/session-story-command-scope.test.ts:135 覆盖。
  const rules = official.itemDropRules ?? [];
  assert.equal(rules.length, 3, '流放之地 6 应恰好有 3 条钥匙掉落规则');
  const expected = [
    ['exile-door-1-key', 'key', 'event-550'],
    ['exile-door-2-key', 'key-2', 'event-551'],
    ['exile-door-3-key', 'key-3', 'event-552'],
  ] as const;
  for (const [id, item, unlockEvent] of expected) {
    const rule = rules.find(entry => entry.id === id);
    assert.ok(rule, `缺少掉落规则 ${id}`);
    assert.equal(rule.item, item);
    assert.equal(rule.quantity, 1);
    assert.equal(
      conditionMatches(rule.condition, value => value.type === 'event' && value.event === 'event-549' && value.status === 'completed'),
      true,
      `${id} 应在 event-549 完成后生效`,
    );
    assert.equal(
      conditionMatches(rule.condition, value => value.type === 'event' && value.event === unlockEvent && value.status === 'completed'),
      true,
      `${id} 应读取 ${unlockEvent} 是否完成`,
    );
    const negated = (rule.condition.type === 'all' ? rule.condition.conditions : []).some(child =>
      child.type === 'not'
      && child.condition.type === 'event'
      && child.condition.event === unlockEvent
      && child.condition.status === 'completed');
    assert.equal(negated, true, `${id} 应对 ${unlockEvent} 完成取反`);
  }

  const event550 = officialEvent('event-550');
  assert.equal(event550.source, 'near');
  assert.equal(event550.map, 'land-of-exile-6-d87a215d');
  assert.equal(event550.near, 'closed-door-f859a8ad');
  assert.equal(event550.nearCharacterId, 'npc-602');
  assert.equal(
    conditionMatches(event550.condition, value => value.type === 'event' && value.event === 'event-549' && value.status === 'completed'),
    true,
  );
  assert.equal(
    conditionMatches(event550.condition, value => value.type === 'item' && value.item === 'key' && value.atLeast === 1),
    true,
    'event-550 需要持有 key',
  );
  assert.equal(
    hasCommand(scriptCommands(event550.script), command => command.type === 'item-take' && command.item === 'key' && command.quantity === 1),
    true,
    'event-550 脚本应消耗 1 把 key',
  );
});