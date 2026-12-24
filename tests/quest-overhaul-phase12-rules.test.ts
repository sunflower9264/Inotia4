import assert from 'node:assert/strict';
import test from 'node:test';
import { parseCampaign, parseWorld, validateStoryItems } from '../src/application/content-validation.ts';
import type { WorldMap } from '../src/domain/content.ts';
import type { StoryEncounter } from '../src/domain/story-world.ts';
import { encounterSpawnId } from '../src/domain/world-enemies.ts';
import { WorldLootCoordinator } from '../src/scenes/world-loot.ts';
import { createMiniQuestWorld } from './support/quest-mini-world.ts';
import { findVisibleEntity, type QuestHarness } from './support/quest-content-helpers.ts';
import { createStoryTestRuntime, type QuestHarnessContent } from './support/story-test-runtime.ts';

/**
 * 合成规则世界：只构造验证阶段 1/2 独特规则所需的任务、事件与敌人可用规则，
 * 全部经正式 parseWorld / parseCampaign / validateStoryItems 校验；不读取或冒充真实主线。
 */
function createOverhaulRulesWorld(): QuestHarnessContent {
  const base = createMiniQuestWorld();
  const actorTemplate = base.world.actors.captain!;
  const makeActor = (id: string, name: string, description: string) => ({
    ...actorTemplate,
    id,
    name,
    description,
    portrait: null,
  });

  const world = parseWorld({
    version: base.world.version,
    actors: {
      kiyan: base.world.actors.kiyan!,
      officer: makeActor('officer', '营地队长', '负责指派奇袭任务。'),
      medic: makeActor('medic', '营地军医', '需要解毒材料。'),
      warden: makeActor('warden', '训练兵组长', '带队守住出口。'),
      well: makeActor('well', '古井', '清澈的古井。'),
      root: makeActor('root', '药根丛', '周围有蓝毒蛛。'),
    },
    portraits: base.world.portraits,
    props: [],
    maps: [{ id: 'camp', name: '合成营地', file: 'content/maps/camp.json' }],
  });

  const map: WorldMap = {
    climate: 'sheltered' as const,
    id: 'camp',
    name: '合成营地',
    width: 160,
    height: 160,
    tileSize: 16,
    columns: 10,
    rows: 10,
    blocked: Array.from({ length: 100 }, () => false),
    ground: 'assets/maps/shadow-camp/ground.png',
    canopy: 'assets/maps/shadow-camp/canopy.png',
    features: [],
    entities: [
      { id: 'ent-officer', actor: 'officer', characterId: 'npc-officer', x: 64, y: 64, flip: false },
      { id: 'ent-medic', actor: 'medic', characterId: 'npc-medic', x: 96, y: 64, flip: false },
      { id: 'ent-warden', actor: 'warden', characterId: 'npc-warden', x: 128, y: 64, flip: false },
      { id: 'ent-well', actor: 'well', characterId: 'npc-well', x: 48, y: 112, flip: false },
      { id: 'ent-root', actor: 'root', characterId: 'npc-root', x: 112, y: 112, flip: false },
    ],
    exits: [],
    enemySpawns: [
      { id: 'native-flank-leader', enemyId: 'enemy-arnen-guard-leader-2', x: 144, y: 144 },
      { id: 'native-blockade-boss', enemyId: 'enemy-boss-skeleton-1', x: 144, y: 20 },
    ],
    lootLevel: 1,
    townPose: true,
  };

  const campaign = parseCampaign({
    version: 2,
    contentVersion: 1,
    start: { map: 'camp', x: 64, y: 80, facing: 'south', actor: 'kiyan', script: 'event-start' },
    questGroups: [
      { id: 'grp-rules', title: '合成规则主线', kind: 'main', questIds: ['q-blockade', 'q-flank', 'q-materials'] },
    ],
    quests: [
      {
        id: 'q-flank',
        groupId: 'grp-rules',
        eventIds: ['ev-flank-ambush', 'ev-flank-complete'],
        storyEventIds: [],
        nextQuestIds: [],
        title: '合成侧翼斩首',
        description: '击败侧翼守卫队长。',
        guidance: { available: '找队长', active: '斩首破围' },
        giver: 'officer',
        giverCharacterId: 'npc-officer',
        completion: 'all',
        repeat: false,
        goals: [{ id: 'leader', kind: 'defeat', target: 'enemy-arnen-guard-leader-2', quantity: 1, label: '守卫队长' }],
        availableWhen: { type: 'all', conditions: [] },
        handoverItems: [],
        onAcceptItems: [],
        itemCompletion: 'all',
        rewards: { experience: 0, money: 0, items: [] },
        offerScript: null,
        completeScript: null,
        progressText: '击败侧翼守卫队长。',
        completeText: '',
        places: {
          available: { type: 'fixed', map: 'camp', x: 64, y: 64, source: 'quest-available-event' },
          active: { type: 'fixed', map: 'camp', x: 32, y: 136, source: 'event-region' },
          ready: { type: 'fixed', map: 'camp', x: 32, y: 136, source: 'quest-ready-event' },
        },
      },
      {
        id: 'q-blockade',
        groupId: 'grp-rules',
        eventIds: ['ev-blockade'],
        storyEventIds: [],
        nextQuestIds: [],
        title: '合成出口封锁战',
        description: '打通被头领堵住的出口。',
        guidance: { available: '找训练兵组长', active: '打通出口' },
        giver: 'warden',
        giverCharacterId: 'npc-warden',
        delivery: 'warden',
        deliveryCharacterId: 'npc-warden',
        completion: 'story',
        repeat: false,
        goals: [],
        availableWhen: { type: 'all', conditions: [] },
        handoverItems: [],
        onAcceptItems: [],
        itemCompletion: 'all',
        rewards: { experience: 0, money: 0, items: [] },
        offerScript: null,
        completeScript: 'complete:q-blockade',
        progressText: '打通出口。',
        completeText: '',
        places: {
          available: { type: 'fixed', map: 'camp', x: 128, y: 64, source: 'quest-available-event' },
          active: { type: 'fixed', map: 'camp', x: 96, y: 136, source: 'event-region' },
          ready: { type: 'fixed', map: 'camp', x: 128, y: 64, source: 'quest-delivery' },
        },
      },
      {
        id: 'q-materials',
        groupId: 'grp-rules',
        eventIds: ['ev-order-ready', 'ev-order-spiders', 'ev-order-well'],
        storyEventIds: [],
        nextQuestIds: [],
        title: '合成解毒材料',
        description: '取得井水并清理守株的蓝毒蛛。',
        guidance: { available: '找军医', active: '收集材料' },
        giver: 'medic',
        giverCharacterId: 'npc-medic',
        delivery: 'medic',
        deliveryCharacterId: 'npc-medic',
        completion: 'story',
        repeat: false,
        goals: [],
        availableWhen: { type: 'all', conditions: [] },
        handoverItems: [{ item: 'pure-water', quantity: 1, removal: 'quantity' }],
        onAcceptItems: [],
        itemCompletion: 'all',
        rewards: { experience: 0, money: 0, items: [] },
        offerScript: null,
        completeScript: 'complete:q-materials',
        progressText: '收集井水与药根。',
        completeText: '',
        places: {
          available: { type: 'fixed', map: 'camp', x: 96, y: 64, source: 'quest-available-event' },
          active: { type: 'fixed', map: 'camp', x: 112, y: 112, source: 'authored-placement' },
          ready: { type: 'fixed', map: 'camp', x: 96, y: 64, source: 'quest-delivery' },
        },
      },
    ],
    placements: [],
    mapEntryPlacements: [],
    enemyPlacements: [],
    exitRules: [],
    enemyRules: [
      {
        id: 'rule-flank-leader-hold',
        map: 'camp',
        enemyId: 'enemy-arnen-guard-leader-2',
        condition: {
          type: 'not',
          condition: {
            type: 'any',
            conditions: [
              { type: 'quest', quest: 'q-flank', status: 'active' },
              { type: 'quest', quest: 'q-flank', status: 'ready' },
            ],
          },
        },
      },
      {
        id: 'rule-blockade-boss-hold',
        map: 'camp',
        enemyId: 'enemy-boss-skeleton-1',
        condition: {
          type: 'not',
          condition: { type: 'quest', quest: 'q-blockade', status: 'active' },
        },
      },
    ],
    scripts: {
      'event-start': {
        owner: { kind: 'event', event: 'ev-start' },
        entry: 'done',
        nodes: [{ id: 'done', presentation: [], commands: [], exit: { type: 'end' } }],
      },
      'event-flank-ambush': {
        owner: { kind: 'event', event: 'ev-flank-ambush' },
        entry: 'scene-1',
        nodes: [
          {
            id: 'scene-1',
            presentation: [],
            commands: [],
            exit: {
              type: 'waitEncounter',
              encounter: {
                id: 'flank-ambush-battle',
                map: 'camp',
                status: 'prepared',
                spawns: [
                  { id: 'leader', enemyId: 'enemy-arnen-guard-leader-2', x: 24, y: 136 },
                  { id: 'sentinel-0', enemyId: 'enemy-arnen-sentinel-1', x: 40, y: 136 },
                  { id: 'sentinel-1', enemyId: 'enemy-arnen-sentinel-1', x: 32, y: 148 },
                ],
              },
              outcomes: {
                won: { script: 'event-flank-ambush', node: 'battle-won' },
                lost: { script: 'event-flank-ambush', node: 'battle-lost' },
              },
            },
          },
          {
            id: 'battle-won',
            presentation: [],
            commands: [{ type: 'flag', flag: 'flank-cleared', value: true }],
            exit: { type: 'end' },
          },
          { id: 'battle-lost', presentation: [], commands: [], exit: { type: 'end' } },
        ],
      },
      'event-flank-complete': {
        owner: { kind: 'event', event: 'ev-flank-complete' },
        entry: 'settle',
        nodes: [
          {
            id: 'settle',
            presentation: [],
            commands: [{ type: 'quest', command: { type: 'complete', quest: 'q-flank' } }],
            exit: { type: 'end' },
          },
        ],
      },
      'event-blockade': {
        owner: { kind: 'event', event: 'ev-blockade' },
        entry: 'scene-1',
        nodes: [
          {
            id: 'scene-1',
            presentation: [],
            commands: [],
            exit: {
              type: 'waitEncounter',
              encounter: {
                id: 'blockade-battle',
                map: 'camp',
                status: 'prepared',
                spawns: [
                  { id: 'boss', enemyId: 'enemy-boss-skeleton-1', x: 88, y: 136 },
                  { id: 'skeleton-0', enemyId: 'enemy-black-skeleton-1', x: 104, y: 136 },
                ],
              },
              outcomes: {
                won: { script: 'event-blockade', node: 'battle-won' },
                lost: { script: 'event-blockade', node: 'battle-lost' },
              },
            },
          },
          {
            id: 'battle-won',
            presentation: [],
            commands: [
              { type: 'flag', flag: 'blockade-cleared', value: true },
              { type: 'quest', command: { type: 'script-ready', quest: 'q-blockade' } },
            ],
            exit: { type: 'end' },
          },
          { id: 'battle-lost', presentation: [], commands: [], exit: { type: 'end' } },
        ],
      },
      'complete:q-blockade': {
        owner: { kind: 'quest', quest: 'q-blockade', role: 'complete' },
        entry: 'settle',
        nodes: [
          {
            id: 'settle',
            presentation: [{ type: 'dialogue', speaker: '训练兵组长', actor: 'warden', text: '路开了，带大家撤离。' }],
            commands: [{ type: 'quest', command: { type: 'complete', quest: 'q-blockade' } }],
            exit: { type: 'end' },
          },
        ],
      },
      'event-order-well': {
        owner: { kind: 'event', event: 'ev-order-well' },
        entry: 'scene-1',
        nodes: [
          {
            id: 'scene-1',
            presentation: [{ type: 'dialogue', speaker: '', actor: null, text: '从古井里打起了一桶清澈的水。' }],
            commands: [],
            exit: { type: 'end' },
          },
        ],
      },
      'event-order-spiders': {
        owner: { kind: 'event', event: 'ev-order-spiders' },
        entry: 'scene-1',
        nodes: [
          {
            id: 'scene-1',
            presentation: [],
            commands: [],
            exit: {
              type: 'waitEncounter',
              encounter: {
                id: 'order-spiders-battle',
                map: 'camp',
                status: 'prepared',
                spawns: [
                  { id: 'spider-0', enemyId: 'enemy-blue-bushspider-1', x: 104, y: 128 },
                  { id: 'spider-1', enemyId: 'enemy-blue-bushspider-1', x: 120, y: 128 },
                  { id: 'spider-2', enemyId: 'enemy-blue-bushspider-1', x: 112, y: 136 },
                ],
              },
              outcomes: {
                won: { script: 'event-order-spiders', node: 'battle-won' },
                lost: { script: 'event-order-spiders', node: 'battle-lost' },
              },
            },
          },
          {
            id: 'battle-won',
            presentation: [],
            commands: [{ type: 'flag', flag: 'root-secured', value: true }],
            exit: {
              type: 'branch',
              condition: { type: 'item', item: 'pure-water', atLeast: 1 },
              then: { script: 'event-order-spiders', node: 'ready-now' },
              otherwise: { script: 'event-order-spiders', node: 'need-water' },
            },
          },
          {
            id: 'ready-now',
            presentation: [
              { type: 'dialogue', speaker: '凯恩', actor: 'kiyan', text: '井水、毒囊和药根都齐了。回营交给医疗兵。' },
            ],
            commands: [{ type: 'quest', command: { type: 'script-ready', quest: 'q-materials' } }],
            exit: { type: 'end' },
          },
          {
            id: 'need-water',
            presentation: [
              { type: 'dialogue', speaker: '凯恩', actor: 'kiyan', text: '毒囊和药根到手了。再去古井打一桶水就能回营。' },
            ],
            commands: [],
            exit: { type: 'end' },
          },
          { id: 'battle-lost', presentation: [], commands: [], exit: { type: 'end' } },
        ],
      },
      'event-order-ready': {
        owner: { kind: 'event', event: 'ev-order-ready' },
        entry: 'scene-1',
        nodes: [
          {
            id: 'scene-1',
            presentation: [
              { type: 'dialogue', speaker: '凯恩', actor: 'kiyan', text: '井水、毒囊和药根都齐了。回营交给医疗兵。' },
            ],
            commands: [{ type: 'quest', command: { type: 'script-ready', quest: 'q-materials' } }],
            exit: { type: 'end' },
          },
        ],
      },
      'complete:q-materials': {
        owner: { kind: 'quest', quest: 'q-materials', role: 'complete' },
        entry: 'settle',
        nodes: [
          {
            id: 'settle',
            presentation: [{ type: 'dialogue', speaker: '营地军医', actor: 'medic', text: '请稍等，很快就做好了。' }],
            commands: [{ type: 'quest', command: { type: 'complete', quest: 'q-materials' } }],
            exit: { type: 'end' },
          },
        ],
      },
    },
    events: [
      {
        id: 'ev-start',
        source: 'start',
        storyRole: 'world',
        questIds: [],
        storyQuestIds: [],
        script: 'event-start',
        place: { type: 'fixed', map: 'camp', x: 64, y: 80, source: 'campaign-start' },
      },
      {
        id: 'ev-flank-ambush',
        source: 'region',
        key: 'ev-flank-ambush',
        questIds: ['q-flank'],
        storyQuestIds: [],
        map: 'camp',
        region: { x: 16, y: 128, width: 48, height: 32 },
        repeat: true,
        script: 'event-flank-ambush',
        condition: {
          type: 'all',
          conditions: [
            {
              type: 'any',
              conditions: [
                { type: 'quest', quest: 'q-flank', status: 'active' },
                { type: 'quest', quest: 'q-flank', status: 'ready' },
              ],
            },
            { type: 'not', condition: { type: 'flag', flag: 'flank-cleared', value: true } },
          ],
        },
        place: { type: 'fixed', map: 'camp', x: 32, y: 136, source: 'event-region' },
      },
      {
        id: 'ev-flank-complete',
        source: 'battle',
        battleTrigger: { kind: 'encounter', encounter: 'flank-ambush-battle' },
        questIds: ['q-flank'],
        storyQuestIds: [],
        script: 'event-flank-complete',
        condition: {
          type: 'all',
          conditions: [
            { type: 'quest', quest: 'q-flank', status: 'ready' },
            { type: 'encounter', encounter: 'flank-ambush-battle', status: 'won' },
          ],
        },
        place: { type: 'current' },
      },
      {
        id: 'ev-blockade',
        source: 'region',
        key: 'ev-blockade',
        questIds: ['q-blockade'],
        storyQuestIds: [],
        map: 'camp',
        region: { x: 80, y: 128, width: 48, height: 32 },
        repeat: true,
        script: 'event-blockade',
        condition: {
          type: 'all',
          conditions: [
            { type: 'quest', quest: 'q-blockade', status: 'active' },
            { type: 'not', condition: { type: 'flag', flag: 'blockade-cleared', value: true } },
          ],
        },
        place: { type: 'fixed', map: 'camp', x: 96, y: 136, source: 'event-region' },
      },
      {
        id: 'ev-order-well',
        source: 'near',
        key: 'ev-order-well',
        questIds: ['q-materials'],
        storyQuestIds: [],
        map: 'camp',
        near: 'well',
        nearCharacterId: 'npc-well',
        script: 'event-order-well',
        condition: { type: 'quest', quest: 'q-materials', status: 'active' },
        place: { type: 'fixed', map: 'camp', x: 48, y: 112, source: 'native-placement' },
      },
      {
        id: 'ev-order-spiders',
        source: 'near',
        key: 'ev-order-spiders',
        questIds: ['q-materials'],
        storyQuestIds: [],
        map: 'camp',
        near: 'root',
        nearCharacterId: 'npc-root',
        repeat: true,
        script: 'event-order-spiders',
        condition: {
          type: 'all',
          conditions: [
            { type: 'quest', quest: 'q-materials', status: 'active' },
            { type: 'not', condition: { type: 'flag', flag: 'root-secured', value: true } },
          ],
        },
        place: { type: 'fixed', map: 'camp', x: 112, y: 112, source: 'authored-placement' },
      },
      {
        id: 'ev-order-ready',
        source: 'event',
        questIds: ['q-materials'],
        storyQuestIds: [],
        script: 'event-order-ready',
        condition: {
          type: 'all',
          conditions: [
            { type: 'quest', quest: 'q-materials', status: 'active' },
            { type: 'flag', flag: 'root-secured', value: true },
            { type: 'item', item: 'pure-water', atLeast: 1 },
          ],
        },
        place: { type: 'current' },
      },
    ],
  });

  validateStoryItems(campaign, base.items);

  return { ...base, campaign, world, maps: new Map([['camp', map]]) };
}

const rulesContent = createOverhaulRulesWorld();

function activeEncounter(h: QuestHarness, definitionId: string): StoryEncounter | undefined {
  return h.session.storyWorld.activeEncounters.find(encounter => encounter.definitionId === definitionId);
}

/**
 * 合成规则测试不启动逐帧 WorldCombat：逐个敌人击杀走 Session.settleEnemyDefeat
 * 生产结算路径，遭遇胜负在 StoryDirector.encounterResult 边界上报（与 WorldScene 调用同一接口）。
 */
function settleEncounterSpawn(h: QuestHarness, encounter: StoryEncounter, spawn: StoryEncounter['spawns'][number]): void {
  const map = h.content.maps.get(encounter.map);
  assert.ok(map, `合成规则世界缺少遭遇地图 ${encounter.map}`);
  const enemy = h.content.battle.enemies.find(entry => entry.id === spawn.enemyId);
  assert.ok(enemy, `合成规则世界缺少敌人定义 ${spawn.enemyId}`);
  const key = encounterSpawnId(encounter.id, spawn.id);
  const result = h.session.settleEnemyDefeat({
    key,
    spawn: { id: key, enemyId: spawn.enemyId, x: spawn.x, y: spawn.y, respawn: false },
    enemy,
    map: map.id,
    x: spawn.x,
    y: spawn.y,
    lootLevel: map.lootLevel ?? 1,
    enemyLevel: enemy.level ?? 1,
    elite: false,
    earnsExperience: true,
    drops: h.content.drops,
    stats: h.content.stats,
    random: () => 0,
    landing: (x, y) => ({ x, y }),
  });
  assert.ok(result, `敌人 ${spawn.enemyId} 应完成击杀结算`);
  result.notify();
}

function settleRemainingSpawns(h: QuestHarness, encounter: StoryEncounter): void {
  for (const spawn of encounter.spawns) {
    if (h.session.isEncounterSpawnDefeated(encounter.id, spawn.id)) continue;
    settleEncounterSpawn(h, encounter, spawn);
  }
}

async function winEncounter(h: QuestHarness, encounter: StoryEncounter): Promise<void> {
  settleRemainingSpawns(h, encounter);
  assert.equal(
    await h.director.encounterResult(encounter.id, 'won', `result:${encounter.id}:won`),
    true,
    `遭遇 ${encounter.definitionId} 应被生产导演接收为胜利`,
  );
  await h.settle();
}

async function loseEncounter(h: QuestHarness, encounter: StoryEncounter): Promise<void> {
  assert.equal(
    await h.director.encounterResult(encounter.id, 'lost', `result:${encounter.id}:lost`),
    true,
    `遭遇 ${encounter.definitionId} 应被生产导演接收为败退`,
  );
  await h.settle();
}

async function acceptQuestFromNpc(h: QuestHarness, actor: string, characterId: string, questId: string): Promise<void> {
  const entity = findVisibleEntity(h, 'camp', actor, characterId);
  await h.interactWithEntity(entity, 'camp');
  assert.equal(h.session.status(questId), 'active', `与 ${characterId} 交互后应接取 ${questId}`);
}

async function deliverQuestToNpc(h: QuestHarness, actor: string, characterId: string, questId: string): Promise<void> {
  const entity = findVisibleEntity(h, 'camp', actor, characterId);
  await h.interactWithEntity(entity, 'camp');
  assert.equal(h.session.status(questId), 'completed', `与 ${characterId} 交互后应交付 ${questId}`);
}

/**
 * 合成世界没有配置掉落表与逐帧 WorldScene 自动拾取：古井打水用生产 WorldLootCoordinator.receiveReward
 * 把井水入包，再由古井近身事件完成触发 keyless ready 事件，模拟正式内容「事件里发水并完成事件」的顺序。
 */
function pickUpWater(h: QuestHarness): void {
  const mapId = h.session.storyWorld.currentLocation?.map;
  assert.ok(mapId, '合成规则世界应有当前地图');
  const map = h.content.maps.get(mapId);
  assert.ok(map, `缺少地图 ${mapId}`);
  const loot = new WorldLootCoordinator({
    app: { session: h.session, items: h.content.items, ui: h.ui },
    destroyed: false,
    loadingWorld: false,
    map: { id: map.id, exits: map.exits ?? [] },
    dropCatalog: undefined,
    navigation: undefined,
    combat: undefined,
    player: undefined,
    syncView() {},
    enqueuePickup() {},
  });
  assert.equal(loot.receiveReward({ kind: 'item', item: 'pure-water', quantity: 1 }), true, '井水应能经生产拾取通道入包');
  h.session.emit();
}

async function drawWellWater(h: QuestHarness): Promise<void> {
  pickUpWater(h);
  const well = findVisibleEntity(h, 'camp', 'well', 'npc-well');
  await h.interactWithEntity(well, 'camp');
  await h.settle();
}

test('合成规则测试 / quest-39 侧翼斩首：目标先 ready 但遭遇未胜不发完成事件，原生队长屏蔽跨 active 与 ready', async () => {
  const h = createStoryTestRuntime(rulesContent);
  try {
    assert.equal(h.session.isEnemyAvailable('camp', 'enemy-arnen-guard-leader-2'), true, '任务开始前原生队长可用');
    await acceptQuestFromNpc(h, 'officer', 'npc-officer', 'q-flank');
    assert.equal(
      h.session.isEnemyAvailable('camp', 'enemy-arnen-guard-leader-2'),
      false,
      '任务进行中应屏蔽同图原生队长',
    );

    const entered = await h.stepWorldTriggersAt('camp', { x: 32, y: 136 });
    assert.equal(entered?.eventId, 'ev-flank-ambush', '踏入侧翼区域应触发伏兵事件');
    const encounter = activeEncounter(h, 'flank-ambush-battle');
    assert.ok(encounter, '伏兵事件应启动遭遇战');
    const leader = encounter.spawns.find(spawn => spawn.enemyId === 'enemy-arnen-guard-leader-2');
    assert.ok(leader, '遭遇战应包含警卫队长');

    settleEncounterSpawn(h, encounter, leader);
    await h.settle();
    assert.equal(h.session.status('q-flank'), 'ready', '击杀队长后目标已达成');
    assert.equal(
      h.session.isEnemyAvailable('camp', 'enemy-arnen-guard-leader-2'),
      false,
      '队长倒地但小队未清完时仍须屏蔽原生队长',
    );
    assert.ok(activeEncounter(h, 'flank-ambush-battle'), '队长倒下时遭遇战仍应处于进行中');
    assert.equal(
      h.session.runtimeState.completedEvents.includes('ev-flank-complete'),
      false,
      '遭遇未胜利前不得提前触发完成事件',
    );

    await winEncounter(h, encounter);
    assert.equal(h.session.status('q-flank'), 'completed', '全歼合围小队后完成事件应结清任务');
    assert.ok(h.session.runtimeState.completedEvents.includes('ev-flank-complete'), '胜利后应触发完成事件');
    assert.equal(
      h.session.isEnemyAvailable('camp', 'enemy-arnen-guard-leader-2'),
      true,
      '任务完成后恢复原生队长',
    );
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});

test('合成规则测试 / quest-105 出口封锁战：败退原地不重触发、离区再入可重打，原生头领屏蔽随 active 解除', async () => {
  const h = createStoryTestRuntime(rulesContent);
  try {
    assert.equal(h.session.isEnemyAvailable('camp', 'enemy-boss-skeleton-1'), true, '任务开始前原生头领可用');
    await acceptQuestFromNpc(h, 'warden', 'npc-warden', 'q-blockade');
    assert.equal(h.session.isEnemyAvailable('camp', 'enemy-boss-skeleton-1'), false, '任务 active 时屏蔽原生头领');

    const entered = await h.stepWorldTriggersAt('camp', { x: 96, y: 136 });
    assert.equal(entered?.eventId, 'ev-blockade', '踏入封锁区域应触发出口封锁战');
    const firstEncounter = activeEncounter(h, 'blockade-battle');
    assert.ok(firstEncounter, '封锁事件应启动遭遇战');

    await loseEncounter(h, firstEncounter);
    assert.equal(h.session.status('q-blockade'), 'active', '败退后任务保持 active 供重试');
    assert.equal(h.session.isEnemyAvailable('camp', 'enemy-boss-skeleton-1'), false, '败退后仍在 active 继续屏蔽原生头领');

    const stayed = await h.stepWorldTriggersAt('camp', { x: 96, y: 136 });
    assert.equal(stayed, null, '败退后原地停留不得立刻重新触发封锁事件');
    assert.equal(activeEncounter(h, 'blockade-battle'), undefined, '原地停留不得重新启动遭遇战');

    await h.stepWorldTriggersAt('camp', { x: 64, y: 80 });
    const reEntered = await h.stepWorldTriggersAt('camp', { x: 96, y: 136 });
    assert.equal(reEntered?.eventId, 'ev-blockade', '离开区域后再进入应允许重新挑战');
    const secondEncounter = activeEncounter(h, 'blockade-battle');
    assert.ok(secondEncounter, '重新进入应启动新的封锁遭遇战');

    await winEncounter(h, secondEncounter);
    assert.equal(h.session.flags.has('blockade-cleared'), true, '胜利后应记录封锁已清除');
    assert.equal(h.session.status('q-blockade'), 'ready', '胜利后任务进入待交付');
    assert.equal(h.session.isEnemyAvailable('camp', 'enemy-boss-skeleton-1'), true, '离开 active 后原生头领恢复');

    await deliverQuestToNpc(h, 'warden', 'npc-warden', 'q-blockade');
    assert.equal(h.session.isEnemyAvailable('camp', 'enemy-boss-skeleton-1'), true, '任务完成后原生头领可用');
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});

test('合成规则测试 / quest-197 顺序 A：先打水再清蓝毒蛛，战斗胜利分支直接就绪且 keyless ready 事件不重复派发', async () => {
  const h = createStoryTestRuntime(rulesContent);
  try {
    await acceptQuestFromNpc(h, 'medic', 'npc-medic', 'q-materials');
    assert.equal(h.session.questItemRemaining('q-materials', 'pure-water'), 0);

    await drawWellWater(h);
    assert.equal(h.session.itemCount('pure-water'), 1, '古井事件后应持有井水');
    assert.ok(h.session.runtimeState.completedEvents.includes('ev-order-well'), '古井近身事件应完成');
    assert.equal(h.session.status('q-materials'), 'active', '只有井水时任务仍应进行中');
    assert.equal(
      h.session.runtimeState.completedEvents.includes('ev-order-ready'),
      false,
      '缺少药根条件时 keyless ready 事件不得触发',
    );

    const root = findVisibleEntity(h, 'camp', 'root', 'npc-root');
    await h.interactWithEntity(root, 'camp');
    const encounter = activeEncounter(h, 'order-spiders-battle');
    assert.ok(encounter, '与药根交互应启动蓝毒蛛遭遇战');
    await winEncounter(h, encounter);

    assert.equal(h.session.flags.has('root-secured'), true, '胜利后应记录药根已到手');
    assert.equal(h.session.status('q-materials'), 'ready', '已持有井水时战斗胜利应立即就绪');
    assert.equal(
      h.session.runtimeState.completedEvents.includes('ev-order-ready'),
      false,
      '分支已直接就绪时不得再派发 keyless ready 事件',
    );

    await deliverQuestToNpc(h, 'medic', 'npc-medic', 'q-materials');
    assert.equal(h.session.itemCount('pure-water'), 0, '交付应扣除井水');
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});

test('合成规则测试 / quest-197 顺序 B：先清蓝毒蛛再打水，两条件齐备后 keyless ready 事件派发并完成交付', async () => {
  const h = createStoryTestRuntime(rulesContent);
  try {
    await acceptQuestFromNpc(h, 'medic', 'npc-medic', 'q-materials');

    const root = findVisibleEntity(h, 'camp', 'root', 'npc-root');
    await h.interactWithEntity(root, 'camp');
    const encounter = activeEncounter(h, 'order-spiders-battle');
    assert.ok(encounter, '与药根交互应启动蓝毒蛛遭遇战');
    await winEncounter(h, encounter);

    assert.equal(h.session.flags.has('root-secured'), true, '战斗胜利应记录药根已到手');
    assert.equal(h.session.status('q-materials'), 'active', '缺少井水时战斗胜利不得提前就绪');
    assert.ok(
      h.log.dialogues.some(dialogue => dialogue.text === '毒囊和药根到手了。再去古井打一桶水就能回营。'),
      '缺少井水时应提示再打一桶水',
    );
    assert.equal(
      h.session.runtimeState.completedEvents.includes('ev-order-ready'),
      false,
      '只有药根时 keyless ready 事件不得触发',
    );

    await drawWellWater(h);
    assert.equal(h.session.itemCount('pure-water'), 1, '古井事件后应持有井水');
    assert.ok(
      h.session.runtimeState.completedEvents.includes('ev-order-ready'),
      '药根与井水齐备且古井事件完成后应派发 keyless ready 事件',
    );
    assert.equal(h.session.status('q-materials'), 'ready', 'keyless ready 事件应把任务推进为待交付');

    await deliverQuestToNpc(h, 'medic', 'npc-medic', 'q-materials');
    assert.equal(h.session.itemCount('pure-water'), 0, '交付应扣除井水');
    assert.deepEqual(h.log.errors, []);
  } finally {
    h.dispose();
  }
});
