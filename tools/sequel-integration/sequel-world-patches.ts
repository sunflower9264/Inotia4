import { computeStoryOwnership } from '../../src/application/story-ownership-validation.ts';
import type { Campaign, CampaignPlacement } from '../../src/domain/campaign.ts';
import type { StoryCondition, WorldIndex } from '../../src/domain/content.ts';
import type { SequelEndingId } from '../warrior-viewer/sequel/index.ts';
import {
  endingBittersweetCondition,
  endingDarkCondition,
  endingTrueCondition,
  endingWinterCondition,
} from './branch-conditions.ts';
import type { MapPlacementResolver, TilePoint } from './map-resolver.ts';
import { ensureActorPlaceable } from './scene-builder.ts';
import type { MilestoneTier } from './world-bindings.ts';

const SEQUEL_QUEST_PREFIX = 'quest-seq-';
export const SEQUEL_GROUP_PREFIX = 'sequel-group-';
export const SEQUEL_EVENT_PREFIX = 'event-seq-';
export const SEQUEL_PLACEMENT_PREFIX = 'story-npc-seq-';
const SEQUEL_DARK_SPACE_RIFT_EXIT_ID = 'seq-dark-space-rift';

export const AUTO_ACCEPT_PREREQ_EVENTS: Readonly<Record<number, string>> = {
  1: 'event-548',
  68: 'event-seq-67-complete',
};

export const MAP_ENTRY_ACCEPT_ORDERS: ReadonlySet<number> = new Set([7]);

/** 与续篇遭遇战共用同一 Boss 敌怪 ID 的原版 battle 事件，必须按原版 Boss 地图限定，避免跨图劫持。 */
const BASE_BOSS_BATTLE_EVENT_MAPS: Readonly<Record<string, string>> = {
  'event-360': 'room-of-resurrection-394abb48',
  'event-361': 'room-of-resurrection-394abb48',
  'event-370': 'room-of-trials-14ea25e4',
  'event-371': 'room-of-trials-14ea25e4',
  'event-546': 'kiyan-s-final-memory-layer-5-b43f5857',
};

/** 终末记忆 2 层三扇铁门对应的可见规则（原版按 quest-453 未接取封门，通关后需对续篇放行）。 */
const FINAL_MEMORY_LAYER_2_DOOR_RULE_IDS: ReadonlySet<string> = new Set([
  'entity-vis:kiyan-s-final-memory-layer-2-ecc3d1ca:npc-306',
  'entity-vis:kiyan-s-final-memory-layer-2-ecc3d1ca:npc-320',
]);

export const SINGLE_SCENE_ACCEPT_BEATS: Readonly<Record<number, readonly [string, string]>> = {
  4: ['你走进长老之家，重伤的雪之精灵长老正靠在屋里休息。', '守在一旁的艾丽恩侧过身，示意你走近听长老说话。'],
  9: ['穿过比奥利安草原7时，周围一直静悄悄的。', '走在前面的卡娜忽然在草原中央停下脚步，转身盯着你。'],
  13: ['在雪原洞穴里，鑫迪收好兄长的家书，神色渐渐沉静下来。', '一旁的卡娜抬起头，示意大家把各自打听到的线索凑到一起对一对。'],
  61: ['决战前夜的营地渐渐安静下来，远方正是帝国首都的方向。', '尤希娅独自站在哈怒恩丛林北侧望向王城，你迈步走近她身旁。'],
  67: ['约哈洛倒下后，祭坛后方出现了一道漆黑的空间裂隙。', '重伤的凯萨尔正被拖向裂隙边缘，生死抉择就在眼前。'],
  69: ['黑暗神的残影退去后，漆黑的空间里走出了两道熟悉的身影。', '退役骑士亚尔文与艾丽尼娅并肩站在前方，正静静看着你们。'],
};

export const ORDER_BATTLE_INTRO_LINES: Readonly<Record<number, string>> = {
  8: '卡娜停下脚步，摆开了交手的架势。',
  10: '巡逻斥候围了上来，退路已被堵住。',
  17: '暗巷深处杀气逼近，数道人影已封住巷口。',
  59: '几只狂躁的怪物突然从林间扑了出来，挡住了去路。',
  62: '城门前敌阵森严，必须强行闯过去。',
  66: '大殿中的黑暗气息骤然暴涨，决战已无可回避。',
  68: '通道尽头浮现出漆黑的人影，正一步步逼近身前。',
  70: '光与暗的力量在空间里剧烈碰撞，最终一战就此打响。',
};

export const MILESTONE_REWARD_TIERS: Readonly<Record<number, MilestoneTier>> = { 14: 1, 32: 2, 38: 2, 58: 3, 70: 4 };

export const ENDING_SPECS: readonly {
  readonly id: SequelEndingId;
  readonly eventId: string;
  readonly condition: () => StoryCondition;
}[] = [
  { id: 'dark', eventId: 'event-seq-70-end-dark', condition: endingDarkCondition },
  { id: 'winter', eventId: 'event-seq-70-end-winter', condition: endingWinterCondition },
  { id: 'true', eventId: 'event-seq-70-end-true', condition: endingTrueCondition },
  { id: 'bittersweet', eventId: 'event-seq-70-end-bittersweet', condition: endingBittersweetCondition },
];

export const padOrder = (order: number): string => String(order).padStart(2, '0');
export const questIdForOrder = (order: number): string => `${SEQUEL_QUEST_PREFIX}${padOrder(order)}`;

export function stripExistingSequelArtifacts(campaign: Campaign): void {
  campaign.quests = campaign.quests.filter(quest => !quest.id.startsWith(SEQUEL_QUEST_PREFIX));
  campaign.questGroups = campaign.questGroups.filter(group => !group.id.startsWith(SEQUEL_GROUP_PREFIX));
  campaign.events = campaign.events.filter(event => !event.id.startsWith(SEQUEL_EVENT_PREFIX));
  for (const key of Object.keys(campaign.scripts)) {
    if (key.startsWith(SEQUEL_EVENT_PREFIX)) delete campaign.scripts[key];
  }
  campaign.placements = campaign.placements.filter(p => !p.id.startsWith(SEQUEL_PLACEMENT_PREFIX));
  if (campaign.mapEntryPlacements) {
    campaign.mapEntryPlacements = campaign.mapEntryPlacements.filter(p => !p.id.startsWith(SEQUEL_PLACEMENT_PREFIX));
  }
  if (campaign.exitRules) {
    campaign.exitRules = campaign.exitRules.filter(rule => rule.id !== SEQUEL_DARK_SPACE_RIFT_EXIT_ID);
  }
  for (const quest of campaign.quests) {
    if (quest.eventIds?.some(id => id.startsWith(SEQUEL_EVENT_PREFIX))) {
      quest.eventIds = quest.eventIds.filter(id => !id.startsWith(SEQUEL_EVENT_PREFIX));
    }
    if (quest.storyEventIds?.some(id => id.startsWith(SEQUEL_EVENT_PREFIX))) {
      quest.storyEventIds = quest.storyEventIds.filter(id => !id.startsWith(SEQUEL_EVENT_PREFIX));
    }
  }
}

export function scopeSharedBaseBossBattleEvents(campaign: Campaign): void {
  const eventById = new Map(campaign.events.map(event => [event.id, event]));
  for (const [eventId, expectedMap] of Object.entries(BASE_BOSS_BATTLE_EVENT_MAPS)) {
    const event = eventById.get(eventId);
    if (!event) throw new Error(`续篇编译失败：缺少原版 Boss 战斗事件 ${eventId}`);
    if (event.source !== 'battle') {
      throw new Error(`续篇编译失败：${eventId} 预期为 battle 事件，实际为 ${event.source}`);
    }
    if (event.map && event.map !== expectedMap) {
      throw new Error(`续篇编译失败：${eventId} 地图 "${event.map}" 与预期 "${expectedMap}" 冲突`);
    }
    event.map = expectedMap;
  }
}

export function applyPostGameWorldUnlocks(campaign: Campaign): void {
  campaign.exitRules ??= [];
  for (const rule of campaign.exitRules) {
    if (rule.condition.type === 'quest' && rule.condition.quest === 'quest-453' && rule.condition.status === 'completed') {
      rule.condition = { type: 'quest', quest: 'quest-453', status: 'settled' };
    }
  }
  campaign.exitRules.push({
    id: SEQUEL_DARK_SPACE_RIFT_EXIT_ID,
    map: 'sanctus-church',
    condition: { type: 'quest', quest: questIdForOrder(67), status: 'settled' },
  });
  for (const rule of campaign.entityRules ?? []) {
    if (!FINAL_MEMORY_LAYER_2_DOOR_RULE_IDS.has(rule.id)) continue;
    const baseHide = { type: 'not' as const, condition: { type: 'quest' as const, quest: 'quest-453', status: 'accepted' as const } };
    const hideAfterClear = { type: 'not' as const, condition: { type: 'event' as const, event: 'event-548', status: 'completed' as const } };
    rule.condition = rule.id === 'entity-vis:kiyan-s-final-memory-layer-2-ecc3d1ca:npc-320'
      ? {
          type: 'all',
          conditions: [
            baseHide,
            {
              type: 'any',
              conditions: [hideAfterClear, { type: 'quest', quest: 'quest-482', status: 'ready' }],
            },
          ],
        }
      : { type: 'all', conditions: [baseHide, hideAfterClear] };
  }
}

export function seedOccupiedSpots(campaign: Campaign): Map<string, TilePoint[]> {
  const occupiedByMap = new Map<string, TilePoint[]>();
  const record = (mapId: string, point: TilePoint): void => {
    const list = occupiedByMap.get(mapId);
    if (list) list.push(point);
    else occupiedByMap.set(mapId, [point]);
  };
  for (const placement of campaign.placements) {
    record(placement.map, { x: placement.x, y: placement.y });
  }
  for (const placement of campaign.mapEntryPlacements ?? []) {
    if (placement.x !== undefined && placement.y !== undefined) {
      record(placement.map, { x: placement.x, y: placement.y });
    }
  }
  return occupiedByMap;
}

export function reserveSafeNpcSpot(
  mapId: string,
  actorId: string,
  occupiedByMap: Map<string, TilePoint[]>,
  world: WorldIndex,
  resolver: MapPlacementResolver,
): TilePoint {
  const occupied = occupiedByMap.get(mapId);
  const raw = resolver.findSafeNpcSpot(mapId, occupied);
  const safe = ensureActorPlaceable(mapId, actorId, raw, world, resolver);
  if (occupied) occupied.push(safe);
  else occupiedByMap.set(mapId, [safe]);
  return safe;
}

export function buildRegisteredPlacement(
  id: string, mapId: string, spot: TilePoint, speakerName: string, actorId: string, condition: StoryCondition,
): CampaignPlacement {
  return { id, map: mapId, x: spot.x, y: spot.y, facing: 'south', actor: actorId, characterId: id, authority: 'registered', name: speakerName, condition };
}

export function syncOwnershipIndices(campaign: Campaign): void {
  const computed = computeStoryOwnership(campaign);
  for (const event of campaign.events) {
    const questIds = computed.events.get(event.id) ?? [];
    event.questIds = questIds;
    const questIdSet = new Set(questIds);
    event.storyQuestIds = [...new Set(event.storyQuestIds ?? [])]
      .filter(id => !questIdSet.has(id))
      .sort();
  }

  const storyEventsByQuest = new Map<string, string[]>();
  for (const event of campaign.events) {
    for (const questId of event.storyQuestIds ?? []) {
      const list = storyEventsByQuest.get(questId);
      if (list) list.push(event.id);
      else storyEventsByQuest.set(questId, [event.id]);
    }
  }

  for (const quest of campaign.quests) {
    const fields = computed.quests.get(quest.id);
    if (!fields) continue;
    quest.groupId = fields.groupId;
    quest.eventIds = fields.eventIds;
    quest.nextQuestIds = fields.nextQuestIds;
    quest.storyEventIds = [...new Set(storyEventsByQuest.get(quest.id) ?? [])].sort();
  }

  for (const [name, script] of Object.entries(campaign.scripts)) {
    const owner = computed.scripts.get(name);
    if (owner) script.owner = owner;
  }
}
