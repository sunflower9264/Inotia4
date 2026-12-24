import type { BattleCatalog } from '../../src/domain/battle.ts';
import type { Campaign } from '../../src/domain/campaign.ts';
import type { QuestReward, StoryCondition, StoryEncounterConditionStatus, WorldIndex } from '../../src/domain/content.ts';
import type { ItemCatalog } from '../../src/domain/items.ts';
import type { QuestGoal } from '../../src/domain/quest-book.ts';
import { storyConditionReferences } from '../../src/domain/story-condition.ts';
import type { StoryEvent, StoryNode, StoryNodeRef, StoryPlace, StoryScript } from '../../src/domain/story-graph.ts';
import type { StoryEncounter } from '../../src/domain/story-world.ts';
import { moneyText } from '../../src/domain/money.ts';
import { textRuns } from '../../src/domain/text-markup.ts';

/** 去掉文本里的颜色与格式控制码，只留玩家看得到的字。 */
export function plainText(value: string): string {
  return textRuns(value).map(run => run.text).join('');
}

/** 剧情遭遇战的可读摘要：去重敌人中文名与所在地图中文名。 */
export interface EncounterMeta {
  enemies: string;
  map?: string;
}

/** 任务页只读名称簿：所有展示都经过这里，内部标识不直接出现在页面上。 */
export interface NameBook {
  questOrder: readonly string[];
  questTitles: Readonly<Record<string, string>>;
  questGroups: Readonly<Record<string, string>>;
  maps: Readonly<Record<string, string>>;
  actors: Readonly<Record<string, string>>;
  mapActors?: Readonly<Record<string, string>>;
  items: Readonly<Record<string, string>>;
  enemies: Readonly<Record<string, string>>;
  classes: Readonly<Record<string, string>>;
  events: Readonly<Record<string, string>>;
  choices: Readonly<Record<string, string>>;
  encounters: Readonly<Record<string, EncounterMeta>>;
  flags: Readonly<Record<string, string>>;
}

const STORY_STATE_FLAG_LABELS: Readonly<Record<string, string>> = {
  'story:state:ben-negotiation-done': '贝恩的大豪宅谈判已完成',
  'story:state:ch1-barricade-cleared': '帝国首都外围路障已解除',
  'story:state:ch6a-shadow-hall-exit': '黑暗教团礼堂撤离阶段',
  'story:state:deponin-checkpoint-blocked': '德普尼恩关卡暂时封锁',
  'story:state:goblin-lair-switch-pending': '哥布林根据地2开关待开启',
  'story:state:hanun-forest-blocked': '哈怒恩丛林3道路封锁中',
  'story:state:hanun-forest-breach': '哈怒恩丛林3突围阶段',
  'story:state:house-riddle-1': '浓雾村庄旧宅2第 1 处封印祭坛谜题已解开',
  'story:state:house-riddle-2': '浓雾村庄旧宅2第 2 处封印祭坛谜题已解开',
  'story:state:house-riddle-3': '浓雾村庄旧宅2第 3 处封印祭坛谜题已解开',
  'story:state:house-riddle-4': '浓雾村庄旧宅2第 4 处封印祭坛谜题已解开',
  'story:state:mayor-riddle-1': '村长之家地下室白熊雕像谜题已解开',
  'story:state:mayor-riddle-2': '村长之家地下室黑熊雕像谜题已解开',
  'story:state:mayor-riddle-3': '村长之家地下室赫熊雕像谜题已解开',
  'story:state:mayor-riddle-4': '村长之家地下室红熊雕像谜题已解开',
  'story:state:oogle-boulder-blocked': '眼球怪栖息地3巨石阻路',
};

const STORY_MEM5_FLAG_LABELS: Readonly<Record<string, string>> = {
  'story:mem5:active': '凯恩的记忆最终层已开启',
  'story:mem5:idle': '凯恩的记忆最终层待出发',
  'story:mem5:darius-pending': '凯恩的记忆最终层待挑战「卓拉德」',
  'story:mem5:portia-pending': '凯恩的记忆最终层待挑战「费罗赛普妮」',
  'story:mem5:darkgod-pending': '凯恩的记忆最终层待挑战「黑暗的影子」',
};

export const STORY_SEQUEL_FLAG_LABELS: Readonly<Record<string, string>> = {
  'story:sequel:rofi-threatened': '逼供厨师罗飞',
  'story:sequel:rofi-bribed': '付钱向罗飞买路',
  'story:sequel:red-hat-spared': '放过红帽盗贼团头领',
  'story:sequel:red-hat-killed': '处决红帽盗贼团头领',
  'story:sequel:bane-spared': '留贝恩活口',
  'story:sequel:bane-killed': '处决贝恩',
  'story:sequel:purge-warned': '上报清剿令',
  'story:sequel:purge-hidden': '隐瞒清剿令',
  'story:sequel:cindy-truth': '向鑫迪坦白身份',
  'story:sequel:cindy-lied': '对鑫迪隐瞒身份',
  'story:sequel:confession-accepted': '回应尤希娅告白',
  'story:sequel:confession-declined': '婉拒尤希娅告白',
  'story:sequel:mirror-denied': '否认自身镜像',
  'story:sequel:mirror-accepted': '承认自身镜像',
  'story:sequel:mirror-submitted': '放任黑暗镜像',
  'story:sequel:confessed-to-snow-elves': '向雪之精灵担责',
  'story:sequel:silent-to-snow-elves': '对雪之精灵沉默',
  'story:sequel:acknowledged-sandstorm': '承认昔日屠村',
  'story:sequel:silent-on-sandstorm': '对屠村指控沉默',
  'story:sequel:all-prisoners-saved': '救出全部艾伦尼俘虏',
  'story:sequel:cindy-only': '只带鑫迪突围',
  'story:sequel:baskin-returned': '护送贝思金回家',
  'story:sequel:baskin-left': '放弃护送贝思金',
  'story:sequel:orc-alliance-secured': '缔结兽人同盟之誓',
  'story:sequel:yushia-promise-ch3': '立下护佑尤希娅之约',
  'story:sequel:yushia-promise-silent': '门前未立誓约',
  'story:sequel:trust-ferozepne': '信任费罗赛普妮同行',
  'story:sequel:distrust-ferozepne': '提防费罗赛普妮',
  'story:sequel:sword-reforged': '重铸誓约古剑',
  'story:sequel:sword-reforged-humanity': '誓约古剑铭记人心',
  'story:sequel:sword-reforged-bond': '誓约古剑铭记情义',
  'story:sequel:belondo-killed-by-kiyan': '凯恩亲手斩杀贝伦多',
  'story:sequel:belondo-killed-by-kaisal': '让凯萨尔手刃贝伦多',
  'story:sequel:belondo-trial': '留贝伦多活口审问',
  'story:sequel:ch4-reach-for-kesar': '向坠落的凯萨尔伸手',
  'story:sequel:ch4-let-kesar-fall': '任由凯萨尔坠入裂隙',
  'story:sequel:ch4-side-with-kesar': '站到凯萨尔一边',
  'story:sequel:ending-true': '达成海滩之约结局',
  'story:sequel:ending-bittersweet': '达成无名守望结局',
  'story:sequel:ending-dark': '达成最后的王结局',
  'story:sequel:ending-winter': '达成滞停之冬结局',
};

export function choiceLabelKey(choice: string, value: string): string {
  return `${choice}\u0000${value}`;
}

function mapActorKey(map: string, actor: string): string {
  return `${map}\u0000${actor}`;
}

function eventPlaceMap(event: StoryEvent): string | undefined {
  return event.map ?? (event.place?.type === 'fixed' ? event.place.map : undefined);
}

function resolveNearActor(
  event: StoryEvent,
  actors: Readonly<Record<string, string>>,
  mapActors?: Readonly<Record<string, string>>,
): string | undefined {
  if (event.nearCharacterId && actors[event.nearCharacterId]) return actors[event.nearCharacterId];
  const map = eventPlaceMap(event);
  if (map && event.near && mapActors) {
    const mapSpecific = mapActors[mapActorKey(map, event.near)];
    if (mapSpecific) return mapSpecific;
  }
  if (event.near && actors[event.near]) return actors[event.near];
  return undefined;
}

function encounterMetaFrom(
  encounter: StoryEncounter,
  maps: Readonly<Record<string, string>>,
  enemies: Readonly<Record<string, string>>,
): EncounterMeta {
  const enemyList = [...new Set(encounter.spawns.map(spawn => enemies[spawn.enemyId] ?? '敌人'))];
  return {
    enemies: enemyList.length ? enemyList.join('、') : '敌人',
    ...(maps[encounter.map] ? { map: maps[encounter.map] } : {}),
  };
}

function buildEncounters(
  campaign: Campaign,
  maps: Readonly<Record<string, string>>,
  enemies: Readonly<Record<string, string>>,
): Record<string, EncounterMeta> {
  const encounters: Record<string, EncounterMeta> = {};
  const record = (encounter: StoryEncounter): void => {
    const meta = encounterMetaFrom(encounter, maps, enemies);
    encounters[encounter.id] = meta;
    if (encounter.definitionId) encounters[encounter.definitionId] = meta;
  };
  for (const script of Object.values(campaign.scripts)) {
    for (const node of script.nodes) {
      for (const command of node.commands) {
        if (command.type === 'encounter') record(command.encounter);
        else if (command.type === 'world' && command.command.kind === 'encounter') record(command.command.encounter);
      }
      if (node.exit.type === 'waitEncounter') record(node.exit.encounter);
    }
  }
  return encounters;
}

function scriptStageMaps(
  script: StoryScript | undefined,
  maps: Readonly<Record<string, string>>,
): string[] {
  if (!script) return [];
  const result: string[] = [];
  const seen = new Set<string>();
  const add = (mapId: string | undefined): void => {
    if (!mapId || !maps[mapId] || seen.has(mapId)) return;
    seen.add(mapId);
    result.push(mapId);
  };
  const visitAction = (action: StoryNode['presentation'][number]): void => {
    if (action.type === 'stage') add(action.map);
    else if (action.type === 'parallel') {
      for (const child of action.actions) visitAction(child);
    }
  };
  for (const node of script.nodes) {
    add(node.stage?.map);
    for (const action of node.presentation) visitAction(action);
  }
  return result;
}

function singleChoiceConditionLabel(
  condition: StoryCondition | undefined,
  choices: Readonly<Record<string, string>>,
): string | undefined {
  if (!condition) return undefined;
  const found: string[] = [];
  const visit = (cond: StoryCondition): void => {
    if (cond.type === 'choice') {
      const label = choices[choiceLabelKey(cond.choice, cond.value)];
      if (label) found.push(label);
    } else if (cond.type === 'all' || cond.type === 'any') {
      for (const child of cond.conditions) visit(child);
    }
  };
  visit(condition);
  return found.length === 1 ? found[0] : undefined;
}

function battleEncounterId(event: StoryEvent): string | undefined {
  return event.source === 'battle' && event.battleTrigger?.kind === 'encounter' ? event.battleTrigger.encounter : undefined;
}

function battleTriggerLabel(event: StoryEvent, enemies: Readonly<Record<string, string>>): string {
  const trigger = event.battleTrigger;
  if (!trigger) return '战斗触发剧情';
  if (trigger.kind === 'encounter') return '战斗触发剧情';
  const enemy = enemies[trigger.enemy] ?? '敌人';
  return trigger.kind === 'defeat' ? `战斗中击败「${enemy}」` : `「${enemy}」生命低于 ${trigger.percent}% 时`;
}

function eventLabel(
  event: StoryEvent,
  campaign: Campaign,
  maps: Readonly<Record<string, string>>,
  enemies: Readonly<Record<string, string>>,
  actors: Readonly<Record<string, string>>,
  mapActors: Readonly<Record<string, string>>,
  questTitles: Readonly<Record<string, string>>,
  encounters: Readonly<Record<string, EncounterMeta>>,
  choices: Readonly<Record<string, string>>,
): string {
  if (event.source === 'battle') {
    const encounterId = battleEncounterId(event);
    const enc = encounterId ? encounters[encounterId] : undefined;
    if (enc) return enc.map ? `「${enc.map}」「${enc.enemies}」战后剧情` : `「${enc.enemies}」战后剧情`;
    return battleTriggerLabel(event, enemies);
  }
  const map = eventPlaceMap(event);
  if (map) return `「${maps[map] ?? '某张地图'}」的剧情`;

  const stageMaps = scriptStageMaps(campaign.scripts[event.script], maps);
  if (event.storyQuestIds?.length === 1 && stageMaps.length > 1) {
    const title = questTitles[event.storyQuestIds[0]];
    if (title) return `「${title}」汇聚剧情`;
  }
  if (stageMaps.length > 0) return `「${maps[stageMaps[0]]}」的剧情`;

  if (event.source === 'near') {
    const actor = resolveNearActor(event, actors, mapActors);
    return actor ? `与「${actor}」的交谈` : '一次近身交谈';
  }
  const ownerQuests = [...new Set([...(event.questIds ?? []), ...(event.storyQuestIds ?? [])])];
  if (event.source === 'choice') {
    const choiceText = singleChoiceConditionLabel(event.condition, choices);
    if (ownerQuests.length === 1 && questTitles[ownerQuests[0]] && choiceText) {
      return `「${questTitles[ownerQuests[0]]}」选择「${choiceText}」后的剧情`;
    }
    if (choiceText) return `选择「${choiceText}」后的剧情`;
    return '一次选择之后的剧情';
  }
  if (ownerQuests.length === 1 && questTitles[ownerQuests[0]]) {
    return `「${questTitles[ownerQuests[0]]}」的前置剧情`;
  }
  if (event.storyRole === 'world') return '世界后续剧情';
  return '相关前置剧情';
}

interface FlagWriter {
  scriptName: string;
  node: StoryNode;
}

interface ChoiceReachHit {
  label: string;
  branchSide?: 'then' | 'otherwise';
}

function findChoiceReaching(
  campaign: Campaign,
  scriptName: string,
  targetNodeId: string,
  includeWaitEncounter = false,
): ChoiceReachHit[] {
  const script = campaign.scripts[scriptName];
  if (!script) return [];
  const hits: ChoiceReachHit[] = [];
  for (const node of script.nodes) {
    if (node.exit.type !== 'choice') continue;
    const presentation = node.presentation.find(action => action.type === 'choice');
    if (!presentation || presentation.type !== 'choice') continue;
    for (const option of presentation.options) {
      const start = node.exit.cases[option.value] ?? node.exit.otherwise;
      if (!start) continue;
      const queue: { ref: StoryNodeRef; branchSide?: 'then' | 'otherwise' }[] = [{ ref: start }];
      const seen = new Set<string>();
      while (queue.length > 0) {
        const current = queue.shift();
        if (!current) break;
        const visitKey = `${current.ref.script}\u0000${current.ref.node}\u0000${current.branchSide ?? ''}`;
        if (seen.has(visitKey)) continue;
        seen.add(visitKey);
        if (current.ref.script === scriptName && current.ref.node === targetNodeId) {
          hits.push({ label: plainText(option.label), branchSide: current.branchSide });
          break;
        }
        const targetScript = campaign.scripts[current.ref.script];
        const targetNode = targetScript?.nodes.find(candidate => candidate.id === current.ref.node);
        if (!targetNode) continue;
        const exit = targetNode.exit;
        if (exit.type === 'next') queue.push({ ref: exit.target, branchSide: current.branchSide });
        else if (exit.type === 'call') {
          queue.push({ ref: exit.target, branchSide: current.branchSide });
          queue.push({ ref: exit.then, branchSide: current.branchSide });
        } else if (exit.type === 'branch') {
          queue.push({ ref: exit.then, branchSide: 'then' });
          queue.push({ ref: exit.otherwise, branchSide: 'otherwise' });
        } else if (includeWaitEncounter && exit.type === 'waitEncounter') {
          for (const outcome of Object.values(exit.outcomes)) {
            queue.push({ ref: outcome, branchSide: current.branchSide });
          }
        }
      }
    }
  }
  return hits;
}

function buildChoices(campaign: Campaign): Record<string, string> {
  const choices: Record<string, string> = {};
  const commandWriters = new Map<string, { scriptName: string; nodeId: string }[]>();
  const addCommandWriter = (key: string, scriptName: string, nodeId: string): void => {
    const list = commandWriters.get(key);
    if (list) list.push({ scriptName, nodeId });
    else commandWriters.set(key, [{ scriptName, nodeId }]);
  };
  for (const [scriptName, script] of Object.entries(campaign.scripts)) {
    for (const node of script.nodes) {
      if (node.exit.type === 'choice') {
        const choice = node.exit.choice;
        const presentation = node.presentation.find(action => action.type === 'choice');
        if (presentation && presentation.type === 'choice') {
          for (const option of presentation.options) {
            choices[choiceLabelKey(choice, option.value)] = plainText(option.label);
          }
        }
      }
      for (const command of node.commands) {
        if (command.type === 'choice') {
          addCommandWriter(choiceLabelKey(command.choice, command.value), scriptName, node.id);
        } else if (command.type === 'world' && command.command.kind === 'choice') {
          addCommandWriter(choiceLabelKey(command.command.id, command.command.value), scriptName, node.id);
        }
      }
    }
  }
  for (const [key, writers] of commandWriters) {
    if (choices[key]) continue;
    const labels = [...new Set(
      writers.flatMap(writer => findChoiceReaching(campaign, writer.scriptName, writer.nodeId, true).map(hit => hit.label)),
    )];
    if (labels.length === 1) choices[key] = labels[0];
  }
  return choices;
}

function findWaitEncounterForWonNode(
  campaign: Campaign,
  scriptName: string,
  targetNodeId: string,
  maps: Readonly<Record<string, string>>,
  enemies: Readonly<Record<string, string>>,
): EncounterMeta | undefined {
  const script = campaign.scripts[scriptName];
  if (!script) return undefined;
  for (const node of script.nodes) {
    if (node.exit.type !== 'waitEncounter') continue;
    const won = node.exit.outcomes.won;
    if (won && won.script === scriptName && won.node === targetNodeId) {
      return encounterMetaFrom(node.exit.encounter, maps, enemies);
    }
  }
  return undefined;
}

function battleFlagLabel(
  writers: readonly FlagWriter[],
  eventsByScript: ReadonlyMap<string, readonly StoryEvent[]>,
  encounters: Readonly<Record<string, EncounterMeta>>,
  maps: Readonly<Record<string, string>>,
  enemies: Readonly<Record<string, string>>,
): string | undefined {
  for (const writer of writers) {
    for (const event of eventsByScript.get(writer.scriptName) ?? []) {
      const eventMap = eventPlaceMap(event);
      const encounterId = battleEncounterId(event);
      if (encounterId && encounters[encounterId]) {
        const enc = encounters[encounterId];
        const map = enc.map ?? (eventMap ? maps[eventMap] : undefined);
        return map ? `击败「${map}」的「${enc.enemies}」` : `击败「${enc.enemies}」`;
      }
      if (event.battleTrigger?.kind === 'defeat') {
        const enemy = enemies[event.battleTrigger.enemy];
        const map = eventMap ? maps[eventMap] : undefined;
        if (enemy) return map ? `击败「${map}」的「${enemy}」` : `击败「${enemy}」`;
      }
      for (const encId of storyConditionReferences(event.condition).encounters) {
        const enc = encounters[encId];
        if (!enc) continue;
        const map = enc.map ?? (eventMap ? maps[eventMap] : undefined);
        return map ? `击败「${map}」的「${enc.enemies}」` : `击败「${enc.enemies}」`;
      }
    }
  }
  return undefined;
}

function memoryLayerFlagLabel(
  layer: string,
  sub: string,
  writers: readonly FlagWriter[],
  readers: readonly StoryEvent[],
  eventsByScript: ReadonlyMap<string, readonly StoryEvent[]>,
  encounters: Readonly<Record<string, EncounterMeta>>,
  questTitles: Readonly<Record<string, string>>,
): string | undefined {
  if (sub === 'active') return `凯恩的记忆第 ${layer} 层已开启`;
  if (sub === 'idle') return `凯恩的记忆第 ${layer} 层待出发`;
  if (sub === 'altar-open') return `凯恩的记忆第 ${layer} 层通往下一层的祭坛已开启`;
  if (/^boss-\d+:done$/.test(sub)) {
    for (const writer of writers) {
      for (const event of eventsByScript.get(writer.scriptName) ?? []) {
        const encounterId = battleEncounterId(event);
        const enc = encounterId ? encounters[encounterId] : undefined;
        if (enc) return `凯恩的记忆第 ${layer} 层击败「${enc.enemies}」`;
      }
    }
  }
  if (/^report-\d+$/.test(sub)) {
    const singleQuestNear = readers.find(event => event.source === 'near' && event.questIds?.length === 1);
    const anyNear = singleQuestNear ?? readers.find(event => event.source === 'near' && (event.questIds?.length ?? 0) > 0);
    const questId = anyNear?.questIds?.[0];
    if (questId && questTitles[questId]) return `凯恩的记忆第 ${layer} 层「${questTitles[questId]}」待汇报`;
  }
  return undefined;
}

function buildFlags(
  campaign: Campaign,
  maps: Readonly<Record<string, string>>,
  actors: Readonly<Record<string, string>>,
  mapActors: Readonly<Record<string, string>>,
  enemies: Readonly<Record<string, string>>,
  questTitles: Readonly<Record<string, string>>,
  encounters: Readonly<Record<string, EncounterMeta>>,
): Record<string, string> {
  const allFlags = new Set<string>();
  const trueWriters = new Map<string, FlagWriter[]>();
  const readerEvents = new Map<string, StoryEvent[]>();
  const eventsByScript = new Map<string, StoryEvent[]>();

  for (const event of campaign.events) {
    const list = eventsByScript.get(event.script);
    if (list) list.push(event);
    else eventsByScript.set(event.script, [event]);
  }

  const recordWriter = (flag: string, writer: FlagWriter): void => {
    const list = trueWriters.get(flag);
    if (list) list.push(writer);
    else trueWriters.set(flag, [writer]);
  };

  const scanCondition = (condition: StoryCondition | undefined, reader?: StoryEvent): void => {
    if (!condition) return;
    for (const flag of storyConditionReferences(condition).flags) {
      allFlags.add(flag);
      if (!reader) continue;
      const list = readerEvents.get(flag);
      if (!list) readerEvents.set(flag, [reader]);
      else if (!list.includes(reader)) list.push(reader);
    }
  };

  for (const [scriptName, script] of Object.entries(campaign.scripts)) {
    for (const node of script.nodes) {
      for (const command of node.commands) {
        if (command.type === 'flag') {
          allFlags.add(command.flag);
          if (command.value !== false) recordWriter(command.flag, { scriptName, node });
        } else if (command.type === 'world' && command.command.kind === 'flag') {
          allFlags.add(command.command.id);
          if (command.command.value !== false) recordWriter(command.command.id, { scriptName, node });
        }
      }
      if (node.exit.type === 'branch') scanCondition(node.exit.condition);
    }
  }
  for (const event of campaign.events) scanCondition(event.condition, event);
  for (const quest of campaign.quests) scanCondition(quest.availableWhen);
  for (const rule of campaign.itemDropRules ?? []) scanCondition(rule.condition);
  for (const rule of campaign.exitRules ?? []) scanCondition(rule.condition);
  for (const rule of campaign.entityRules ?? []) scanCondition(rule.condition);
  for (const rule of campaign.enemyRules ?? []) scanCondition(rule.condition);
  for (const placement of campaign.placements) scanCondition(placement.condition);
  for (const placement of campaign.mapEntryPlacements ?? []) scanCondition(placement.condition);

  const flags: Record<string, string> = {};
  const pendingChoices: { flag: string; base: string; branchSide?: 'then' | 'otherwise' }[] = [];
  const choiceBaseCount = new Map<string, number>();

  for (const flag of allFlags) {
    const switchMatch = /^story:bandit-switch-(\d+)$/.exec(flag);
    if (switchMatch) {
      flags[flag] = `红帽盗贼团山寨地下开关 #${switchMatch[1]} 已开启`;
      continue;
    }
    if (flag === 'story:mem:door-unlocked') {
      flags[flag] = '帝国首都记忆之门已开启';
      continue;
    }
    if (STORY_MEM5_FLAG_LABELS[flag]) {
      flags[flag] = STORY_MEM5_FLAG_LABELS[flag];
      continue;
    }
    if (STORY_STATE_FLAG_LABELS[flag]) {
      flags[flag] = STORY_STATE_FLAG_LABELS[flag];
      continue;
    }
    if (STORY_SEQUEL_FLAG_LABELS[flag]) {
      flags[flag] = STORY_SEQUEL_FLAG_LABELS[flag];
      continue;
    }

    const writers = trueWriters.get(flag) ?? [];
    const readers = readerEvents.get(flag) ?? [];

    const memMatch = /^story:mem([1-4]):(.+)$/.exec(flag);
    if (memMatch) {
      const label = memoryLayerFlagLabel(memMatch[1], memMatch[2], writers, readers, eventsByScript, encounters, questTitles);
      if (label) {
        flags[flag] = label;
        continue;
      }
    }

    if (flag.startsWith('story:battle:')) {
      const label = battleFlagLabel(writers, eventsByScript, encounters, maps, enemies);
      if (label) {
        flags[flag] = label;
        continue;
      }
    }

    if (flag.startsWith('story:gate:')) {
      const nearEvent = readers.find(event => event.source === 'near');
      if (nearEvent) {
        const map = eventPlaceMap(nearEvent);
        const actor = resolveNearActor(nearEvent, actors, mapActors);
        if (map && maps[map] && actor) {
          flags[flag] = `开启「${maps[map]}」「${actor}」通行确认`;
          continue;
        }
        if (actor) {
          flags[flag] = `开启「${actor}」通行确认`;
          continue;
        }
      }
    }

    const questMatch = /^(?:q|quest-)(\d+)-/.exec(flag);
    const title = questMatch ? questTitles[`quest-${questMatch[1]}`] : undefined;
    const prefix = title ? `「${title}」` : '';

    let encounterLabel: string | undefined;
    for (const writer of writers) {
      if (writer.node.exit.type === 'waitEncounter') {
        const meta = encounterMetaFrom(writer.node.exit.encounter, maps, enemies);
        encounterLabel = `${prefix}正在与「${meta.enemies}」战斗`;
        break;
      }
      const wonMeta = findWaitEncounterForWonNode(campaign, writer.scriptName, writer.node.id, maps, enemies);
      if (wonMeta) {
        encounterLabel = `${prefix}已击败「${wonMeta.enemies}」`;
        break;
      }
    }
    if (encounterLabel) {
      flags[flag] = encounterLabel;
      continue;
    }

    const choiceHits = writers.flatMap(writer => findChoiceReaching(campaign, writer.scriptName, writer.node.id));
    const uniqueChoiceLabels = [...new Set(choiceHits.map(hit => hit.label))];
    if (uniqueChoiceLabels.length === 1) {
      const base = `${prefix}选择「${uniqueChoiceLabels[0]}」`;
      const branchSide = choiceHits.length === 1 ? choiceHits[0].branchSide : undefined;
      pendingChoices.push({ flag, base, branchSide });
      choiceBaseCount.set(base, (choiceBaseCount.get(base) ?? 0) + 1);
      continue;
    }

    const nearActors = [...new Set(
      writers
        .flatMap(writer => (eventsByScript.get(writer.scriptName) ?? []).filter(event => event.source === 'near'))
        .map(event => resolveNearActor(event, actors, mapActors))
        .filter((name): name is string => Boolean(name)),
    )];
    if (nearActors.length === 1) {
      flags[flag] = `${prefix}完成「${nearActors[0]}」交互`;
      continue;
    }

    flags[flag] = prefix ? `${prefix}剧情状态` : '剧情状态';
  }

  for (const item of pendingChoices) {
    const count = choiceBaseCount.get(item.base) ?? 0;
    if (count > 1 && item.branchSide === 'then') flags[item.flag] = `${item.base}（达成前置条件）`;
    else if (count > 1 && item.branchSide === 'otherwise') flags[item.flag] = `${item.base}（未达成前置条件）`;
    else flags[item.flag] = item.base;
  }

  return flags;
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
  const mapActors: Record<string, string> = {};
  for (const actor of Object.values(world.actors)) actors[actor.id] = actor.name;
  for (const placement of [...campaign.placements, ...(campaign.mapEntryPlacements ?? [])]) {
    const name = placement.name
      ?? world.actors[placement.actor]?.name
      ?? (placement.characterId ? actors[placement.characterId] : undefined);
    if (!name) continue;
    if (!actors[placement.actor]) actors[placement.actor] = name;
    if (placement.characterId) actors[placement.characterId] = name;
    if (placement.name && !placement.characterId) {
      mapActors[mapActorKey(placement.map, placement.actor)] = placement.name;
    }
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

  const choices = buildChoices(campaign);

  const encounters = buildEncounters(campaign, maps, enemyNames);

  const events: Record<string, string> = {};
  for (const event of campaign.events) {
    events[event.id] = eventLabel(
      event, campaign, maps, enemyNames, actors, mapActors, questTitles, encounters, choices,
    );
  }

  const flags = buildFlags(campaign, maps, actors, mapActors, enemyNames, questTitles, encounters);

  return {
    questOrder,
    questTitles,
    questGroups,
    maps,
    actors,
    mapActors,
    items: itemNames,
    enemies: enemyNames,
    classes: classNames,
    events,
    choices,
    encounters,
    flags,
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
  return names.events[id] ?? '相关前置剧情';
}

export function choiceLabel(names: NameBook, choice: string, value: string): string {
  return names.choices[choiceLabelKey(choice, value)] ?? '某个选择';
}

export function flagLabel(names: NameBook, flag: string): string {
  return names.flags[flag] ?? STORY_SEQUEL_FLAG_LABELS[flag] ?? '剧情状态';
}

export function encounterMeta(names: NameBook, encounterId: string): EncounterMeta | undefined {
  return names.encounters[encounterId];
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

function encounterConditionText(
  names: NameBook,
  encounterId: string,
  status: StoryEncounterConditionStatus,
): string {
  const meta = encounterMeta(names, encounterId);
  if (meta) {
    if (status === 'won') return `在「${meta.enemies}」战斗中获胜`;
    if (status === 'lost') return `在「${meta.enemies}」战斗中落败`;
    return `正在与「${meta.enemies}」战斗`;
  }
  if (status === 'won') return '在剧情战斗中获胜';
  if (status === 'lost') return '在剧情战斗中落败';
  return '正在进行剧情战斗';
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
    case 'encounter':
      return encounterConditionText(names, condition.encounter, condition.status);
    case 'choice':
      return `选择「${choiceLabel(names, condition.choice, condition.value)}」`;
    case 'flag': {
      const label = flagLabel(names, condition.flag);
      return condition.value === false ? `尚未达成「${label}」` : `已达成「${label}」`;
    }
    case 'flag-count': {
      const trimmedLabel = condition.label?.trim();
      const subject = trimmedLabel
        ? `「${trimmedLabel}」`
        : condition.flags.length === 0
          ? '累计项'
          : `累计（${condition.flags.map(entry => {
              const name = flagLabel(names, entry.flag);
              const weight = entry.weight ?? 1;
              if (weight === 1) return `「${name}」`;
              return weight < 0 ? `「${name}」×（${weight}）` : `「${name}」×${weight}`;
            }).join('、')}）`;
      if (condition.atLeast !== undefined && condition.atMost !== undefined) {
        if (condition.atLeast === condition.atMost) {
          return `${subject}恰好为 ${condition.atLeast}`;
        }
        return `${subject}在 ${condition.atLeast}～${condition.atMost} 之间`;
      }
      if (condition.atLeast !== undefined) return `${subject}达到 ${condition.atLeast}`;
      if (condition.atMost !== undefined) return `${subject}不超过 ${condition.atMost}`;
      return `${subject}满足计数条件`;
    }
    case 'world':
      if (condition.key === 'map' && typeof condition.value === 'string') {
        return `身处「${mapLabel(names, condition.value)}」`;
      }
      return '特定世界条件满足';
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
      const actor = resolveNearActor(event, names.actors, names.mapActors);
      if (map && actor) return { type: '交互触发', label: `在「${mapLabel(names, map)}」与「${actor}」交互` };
      if (actor) return { type: '交互触发', label: `与「${actor}」交互` };
      if (map) return { type: '交互触发', label: `在「${mapLabel(names, map)}」与角色交互` };
      return { type: '交互触发', label: '与角色交互' };
    }
    case 'quest':
      return { type: '剧情触发', label: '剧情推进时自动播放' };
    case 'choice':
      return { type: '选择触发', label: '做出选择后' };
    case 'battle': {
      const encounterId = battleEncounterId(event);
      const enc = encounterId ? encounterMeta(names, encounterId) : undefined;
      if (enc) {
        return {
          type: '战斗触发',
          label: enc.map ? `「${enc.map}」与「${enc.enemies}」的剧情战斗结束后` : `与「${enc.enemies}」的剧情战斗结束后`,
        };
      }
      return { type: '战斗触发', label: battleTriggerLabel(event, names.enemies) };
    }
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
