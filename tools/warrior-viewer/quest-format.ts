import type { BattleCatalog } from '../../src/domain/battle.ts';
import type { Campaign } from '../../src/domain/campaign.ts';
import type { QuestReward, StoryCondition, WorldIndex } from '../../src/domain/content.ts';
import type { ItemCatalog } from '../../src/domain/items.ts';
import type { QuestGoal } from '../../src/domain/quest-book.ts';
import type { StoryEvent, StoryPlace } from '../../src/domain/story-graph.ts';
import { moneyText } from '../../src/domain/money.ts';
import { textRuns } from '../../src/domain/text-markup.ts';

/** 去掉文本里的颜色与格式控制码，只留玩家看得到的字。 */
export function plainText(value: string): string {
  return textRuns(value).map(run => run.text).join('');
}

/** 任务页只读名称簿：所有展示都经过这里，内部标识不直接出现在页面上。 */
export interface NameBook {
  questOrder: readonly string[];
  questTitles: Readonly<Record<string, string>>;
  questGroups: Readonly<Record<string, string>>;
  maps: Readonly<Record<string, string>>;
  actors: Readonly<Record<string, string>>;
  items: Readonly<Record<string, string>>;
  enemies: Readonly<Record<string, string>>;
  classes: Readonly<Record<string, string>>;
  events: Readonly<Record<string, string>>;
  choices: Readonly<Record<string, string>>;
}

export function choiceLabelKey(choice: string, value: string): string {
  return `${choice}\u0000${value}`;
}

function eventPlaceMap(event: StoryEvent): string | undefined {
  return event.map ?? (event.place?.type === 'fixed' ? event.place.map : undefined);
}

function battleKeyLabel(key: string | undefined, enemies: Readonly<Record<string, string>>): string {
  if (!key) return '战斗中触发';
  const separator = key.indexOf(':');
  const kind = separator >= 0 ? key.slice(0, separator) : key;
  const target = separator >= 0 ? key.slice(separator + 1) : '';
  const enemy = target ? (enemies[target] ?? '敌人') : '敌人';
  if (kind === 'defeat') return `战斗中击败「${enemy}」`;
  if (kind === 'health-below-30') return `「${enemy}」生命低于 30% 时`;
  return '战斗中触发';
}

function eventLabel(
  event: StoryEvent,
  maps: Readonly<Record<string, string>>,
  enemies: Readonly<Record<string, string>>,
  actors: Readonly<Record<string, string>>,
): string {
  if (event.source === 'battle') return battleKeyLabel(event.key, enemies);
  const map = eventPlaceMap(event);
  if (map) return `「${maps[map] ?? '某张地图'}」的剧情`;
  if (event.source === 'near') {
    const actor = event.near ?? event.nearCharacterId;
    if (actor) return `与「${actors[actor] ?? '人物'}」的交谈`;
    return '一次近身交谈';
  }
  if (event.source === 'choice') return '一次选择之后的剧情';
  return '一段前置剧情';
}

export function buildNameBook(
  campaign: Campaign,
  world: WorldIndex,
  items: ItemCatalog,
  battle: BattleCatalog,
): NameBook {
  const maps: Record<string, string> = {};
  for (const map of world.maps) maps[map.id] = map.name;

  const actors: Record<string, string> = {};
  for (const actor of Object.values(world.actors)) actors[actor.id] = actor.name;
  for (const placement of [...campaign.placements, ...(campaign.mapEntryPlacements ?? [])]) {
    const name = placement.name
      ?? actors[placement.actor]
      ?? (placement.characterId ? actors[placement.characterId] : undefined);
    if (!name) continue;
    actors[placement.actor] = name;
    if (placement.characterId) actors[placement.characterId] = name;
  }

  const itemNames: Record<string, string> = {};
  for (const [id, item] of Object.entries(items.items)) itemNames[id] = item.name;

  const enemyNames: Record<string, string> = {};
  for (const enemy of battle.enemies) enemyNames[enemy.id] = enemy.name;

  const classNames: Record<string, string> = {};
  for (const battleClass of battle.classes) classNames[battleClass.id] = battleClass.name;

  const questTitles: Record<string, string> = {};
  const questOrder: string[] = [];
  for (const quest of campaign.quests) {
    questTitles[quest.id] = quest.title;
    questOrder.push(quest.id);
  }

  const questGroups: Record<string, string> = {};
  for (const group of campaign.questGroups) questGroups[group.id] = group.title;

  const events: Record<string, string> = {};
  for (const event of campaign.events) events[event.id] = eventLabel(event, maps, enemyNames, actors);

  const choices: Record<string, string> = {};
  for (const script of Object.values(campaign.scripts)) {
    for (const node of script.nodes) {
      if (node.exit.type !== 'choice') continue;
      const choice = node.exit.choice;
      const presentation = node.presentation.find(action => action.type === 'choice');
      if (!presentation || presentation.type !== 'choice') continue;
      for (const option of presentation.options) choices[choiceLabelKey(choice, option.value)] = plainText(option.label);
    }
  }

  return {
    questOrder,
    questTitles,
    questGroups,
    maps,
    actors,
    items: itemNames,
    enemies: enemyNames,
    classes: classNames,
    events,
    choices,
  };
}

export function questTitle(names: NameBook, id: string | undefined): string {
  if (!id) return '没有指定任务';
  return names.questTitles[id] ?? '未知任务';
}

export function questGroupTitle(names: NameBook, id: string | undefined): string {
  if (!id) return '未分组';
  return names.questGroups[id] ?? '未分组';
}

export function mapLabel(names: NameBook, id: string | undefined): string {
  if (!id) return '未知地图';
  return names.maps[id] ?? '未知地图';
}

export function actorLabel(names: NameBook, id: string | undefined): string {
  if (!id) return '未知人物';
  return names.actors[id] ?? '未知人物';
}

export function itemLabel(names: NameBook, id: string | undefined): string {
  if (!id) return '未知物品';
  return names.items[id] ?? '未知物品';
}

export function enemyLabel(names: NameBook, id: string | undefined): string {
  if (!id) return '未知敌人';
  return names.enemies[id] ?? '未知敌人';
}

export function classLabel(names: NameBook, id: string | undefined): string {
  if (!id) return '未知职业';
  return names.classes[id] ?? '未知职业';
}

export function eventLabelFor(names: NameBook, id: string | undefined): string {
  if (!id) return '一段剧情';
  return names.events[id] ?? '一段前置剧情';
}

export function choiceLabel(names: NameBook, choice: string, value: string): string {
  return names.choices[choiceLabelKey(choice, value)] ?? '某个选择';
}

function questStatusText(names: NameBook, quest: string, status: string): string {
  const title = questTitle(names, quest);
  switch (status) {
    case 'locked': return `「${title}」尚未开放`;
    case 'available': return `「${title}」已经开放`;
    case 'accepted': return `已经接取「${title}」`;
    case 'active': return `「${title}」正在进行`;
    case 'ready': return `「${title}」等待交付`;
    case 'completed': return `完成「${title}」`;
    case 'settled': return `曾经完成「${title}」`;
    default: return `「${title}」状态满足`;
  }
}

function eventStatusText(names: NameBook, event: string, status: string): string {
  const label = eventLabelFor(names, event);
  switch (status) {
    case 'idle': return `还没有看到${label}`;
    case 'running': return `${label}正在播放`;
    case 'waiting': return `${label}正在等待战斗结果`;
    case 'completed': return `${label}已经结束`;
    default: return `${label}状态满足`;
  }
}

/** 把剧情条件翻译成玩家能读懂的中文。任务、人物、地图和物品都显示名称。 */
export function conditionText(condition: StoryCondition | undefined, names: NameBook): string {
  if (!condition) return '没有额外条件';
  switch (condition.type) {
    case 'always':
      return condition.value ? '始终满足' : '永远不会满足';
    case 'all': {
      if (!condition.conditions.length) return '始终满足';
      return condition.conditions.map(child => conditionText(child, names)).join('，并且');
    }
    case 'any': {
      if (!condition.conditions.length) return '不会满足';
      return condition.conditions.map(child => conditionText(child, names)).join('，或者');
    }
    case 'not':
      return `不满足（${conditionText(condition.condition, names)}）`;
    case 'quest':
      return questStatusText(names, condition.quest, condition.status);
    case 'event':
      return eventStatusText(names, condition.event, condition.status);
    case 'choice':
      return `选择「${choiceLabel(names, condition.choice, condition.value)}」`;
    case 'flag':
      return condition.value === false ? '这个剧情印记没有留下' : '已经留下这个剧情印记';
    case 'world':
      return '世界状态符合要求';
    case 'money':
      return `持有至少 ${moneyText(condition.atLeast)}`;
    case 'item':
      return `持有「${itemLabel(names, condition.item)}」至少 ${condition.atLeast} 个`;
    default:
      return '条件满足';
  }
}

export interface TriggerDescription {
  type: string;
  label: string;
}

export function eventTriggerText(event: StoryEvent, names: NameBook): TriggerDescription {
  const map = eventPlaceMap(event);
  switch (event.source) {
    case 'start':
      return { type: '开局触发', label: '游戏开始时' };
    case 'map-entry':
      return { type: '进图触发', label: map ? `进入「${mapLabel(names, map)}」时` : '进入地图时' };
    case 'region':
      return { type: '区域触发', label: map ? `踏入「${mapLabel(names, map)}」的剧情区域` : '踏入剧情区域' };
    case 'near': {
      const actor = event.near ?? event.nearCharacterId;
      return { type: '交互触发', label: actor ? `与「${actorLabel(names, actor)}」交互` : '与角色交互' };
    }
    case 'quest':
      return { type: '剧情触发', label: '剧情推进时自动播放' };
    case 'choice':
      return { type: '选择触发', label: '做出选择后' };
    case 'battle':
      return { type: '战斗触发', label: battleKeyLabel(event.key, names.enemies) };
    case 'event':
      return { type: '前置剧情触发', label: '前置剧情结束后' };
    case 'interaction':
      return { type: '交互触发', label: '与角色交互时' };
    case 'inventory':
      return { type: '背包触发', label: '背包发生变化时' };
    default:
      return { type: '剧情触发', label: '剧情推进时' };
  }
}

function goalTarget(goal: QuestGoal, names: NameBook): string {
  if (goal.label) return goal.label;
  switch (goal.kind) {
    case 'defeat': return enemyLabel(names, goal.target);
    case 'item': return itemLabel(names, goal.target);
    default: return actorLabel(names, goal.target);
  }
}

export function goalText(goal: QuestGoal, names: NameBook): string {
  const target = goalTarget(goal, names);
  switch (goal.kind) {
    case 'talk':
    case 'interact':
      return target;
    case 'item': return `收集「${target}」×${goal.quantity}`;
    case 'defeat': return `击败「${target}」×${goal.quantity}`;
    case 'recruit': return `招募「${target}」`;
    default: return `完成「${target}」`;
  }
}

export function completionLabel(completion: string): string {
  switch (completion) {
    case 'talk': return '对话即完成';
    case 'all': return '完成目标后交付';
    case 'story': return '顺着剧情交付';
    case 'internal': return '剧情内直接结算';
    default: return '按剧情结算';
  }
}

export interface RewardView {
  experience: number;
  money: number;
  moneyText: string;
  items: { name: string; quantity: number; classes: string[] }[];
  text: string;
}

export function rewardView(reward: QuestReward | undefined, names: NameBook): RewardView {
  const experience = reward?.experience ?? 0;
  const money = reward?.money ?? 0;
  const items = (reward?.items ?? []).map(item => ({
    name: itemLabel(names, item.item),
    quantity: item.quantity,
    classes: (item.classIds ?? []).map(id => classLabel(names, id)),
  }));
  const parts: string[] = [];
  if (experience) parts.push(`经验值 ${experience}`);
  if (money) parts.push(moneyText(money));
  for (const item of items) {
    const classes = item.classes.length ? `（${item.classes.join('、')}）` : '';
    parts.push(`「${item.name}」×${item.quantity}${classes}`);
  }
  return { experience, money, moneyText: moneyText(money), items, text: parts.length ? parts.join(' · ') : '没有奖励' };
}

/** 任务地点只显示地图名；没有地点时直说，不显示内部证据字段。 */
export function placeText(place: StoryPlace | undefined, names: NameBook): string {
  if (!place) return '没有地点记录';
  if (place.type === 'fixed') return `「${mapLabel(names, place.map)}」`;
  if (place.type === 'alternatives') {
    const maps = [...new Set(place.spots.map(spot => mapLabel(names, spot.map)))];
    return maps.length ? maps.map(name => `「${name}」`).join('、') : '没有地点记录';
  }
  if (place.type === 'current') return '当前地图';
  return '暂时没有地点';
}
