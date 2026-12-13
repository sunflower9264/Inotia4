#!/usr/bin/env node
/**
 * 确定性、幂等迁移工具：消除 `public/content/campaign.json` 中全部 135 个日志外任务（journal: false）。
 *
 * 用法：
 *   node tools/eliminate-off-journal-quests.ts --report   # 仅内存试跑并输出完整核验报告
 *   node tools/eliminate-off-journal-quests.ts --check    # 检查 campaign.json 是否已处于迁移后的洁净状态
 *   node tools/eliminate-off-journal-quests.ts --apply    # 校验全部通过后写回 public/content/campaign.json
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import type { Campaign, CampaignItemDropRule, CampaignQuest, ParsedCampaign } from '../src/domain/campaign.ts';
import type { WorldIndex, WorldMap } from '../src/domain/content.ts';
import type { BattleCatalog } from '../src/domain/battle.ts';
import type { ItemCatalog } from '../src/domain/items.ts';
import type { WardrobeCatalog } from '../src/domain/wardrobe.ts';
import {
  BANDIT_SWITCHES_MIGRATION_V8,
  OFF_JOURNAL_EVENT_OWNERSHIP_V8,
  OFF_JOURNAL_MIGRATIONS_V8,
  RETIRED_OFF_JOURNAL_BY_ID_V8,
  RETIRED_OFF_JOURNAL_QUEST_IDS_V8,
  RETIRED_OFF_JOURNAL_SCRIPTS_V8,
  WELL_DRAW_MIGRATION_V8,
  type EncounterBattleMigrationV8,
  type NearPropMigrationV8,
  type OffJournalQuestMigrationV8,
  type WorldKillMigrationV8,
} from '../src/domain/off-journal-migration-v8.ts';
import { storyConditionReferences, type StoryCondition } from '../src/domain/story-condition.ts';
import {
  storyExitTargets,
  validateStoryGraph,
  type StoryCommand,
  type StoryNode,
  type StoryNodeRef,
  type StoryScript,
} from '../src/domain/story-graph.ts';
import { wardrobePoseRelativeFile } from '../src/domain/wardrobe.ts';
import {
  parseBattle,
  parseCampaign,
  parseItemCatalog,
  parseMap,
  parseWardrobe,
  parseWorld,
  validateStoryItems,
} from '../src/application/content-validation.ts';
import { validateContentRelations } from '../src/application/content-relations.ts';
import {
  computeStoryOwnership,
  validateStoryOwnership,
  type StoryOwnershipDiagnostics,
} from '../src/application/story-ownership-validation.ts';
import { validateStoryPerformance } from '../src/application/story-performance-validation.ts';

type AudioCatalogInput = Parameters<typeof validateContentRelations>[0]['audio'];
type LegacyQuest = CampaignQuest & { journal?: boolean };

interface LoadedContentBundle {
  readonly world: WorldIndex;
  readonly battle: BattleCatalog;
  readonly items: ItemCatalog;
  readonly wardrobe: WardrobeCatalog;
  readonly audio: AudioCatalogInput;
  readonly maps: ReadonlyMap<string, WorldMap>;
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_CAMPAIGN_PATH = path.join(ROOT, 'public/content/campaign.json');

const WELL_NARRATION_FALLBACK = '从塔拉加丛林的古井中打起一桶$R清澈的水$B，井水冰凉透亮，正好用来配制药剂。';
const SWITCH_NARRATION_TEXT = '扳下开关后，地下深处传来一阵沉闷的机关咬合声。';

const sortedUnique = (values: Iterable<string>): string[] => [...new Set(values)].sort();

function collectAllFlags(value: unknown, out: Set<string>): void {
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (const item of value) collectAllFlags(item, out);
    return;
  }
  const record = value as Record<string, unknown>;
  if (record.type === 'flag' && typeof record.flag === 'string') out.add(record.flag);
  if (record.kind === 'flag' && typeof record.id === 'string') out.add(record.id);
  for (const child of Object.values(record)) collectAllFlags(child, out);
}

function collectRetiredRefs(value: unknown, trail: string, out: string[]): void {
  if (typeof value === 'string') {
    if (RETIRED_OFF_JOURNAL_QUEST_IDS_V8.has(value)) out.push(`${trail}=${value}`);
    return;
  }
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index++) collectRetiredRefs(value[index], `${trail}[${index}]`, out);
    return;
  }
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (RETIRED_OFF_JOURNAL_QUEST_IDS_V8.has(key)) out.push(`${trail}.${key}`);
    collectRetiredRefs(child, `${trail}.${key}`, out);
  }
}

function dedupeConditions(list: readonly StoryCondition[]): StoryCondition[] {
  const seen = new Set<string>();
  const result: StoryCondition[] = [];
  for (const item of list) {
    const key = JSON.stringify(item);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

function makeAll(conditions: readonly StoryCondition[], keepWrapper = false): StoryCondition {
  const flat: StoryCondition[] = [];
  for (const child of conditions) {
    if (child.type === 'all') flat.push(...child.conditions);
    else flat.push(child);
  }
  const unique = dedupeConditions(flat);
  if (!keepWrapper && unique.length === 1) return unique[0]!;
  return { type: 'all', conditions: unique };
}

function makeAny(conditions: readonly StoryCondition[]): StoryCondition {
  const flat: StoryCondition[] = [];
  for (const child of conditions) {
    if (child.type === 'any') flat.push(...child.conditions);
    else flat.push(child);
  }
  const unique = dedupeConditions(flat);
  if (unique.length === 1) return unique[0]!;
  return { type: 'any', conditions: unique };
}

function rewriteRetiredQuestCondition(questId: string, status: string, owner: string): StoryCondition {
  const rule = RETIRED_OFF_JOURNAL_BY_ID_V8.get(questId);
  if (!rule) throw new Error(`未知退役任务：${questId}（位置 ${owner}）`);

  switch (rule.kind) {
    case 'encounter-battle':
      if (status === 'ready') return { type: 'encounter', encounter: rule.encounterId, status: 'won' };
      if (status === 'completed' && rule.doneFlag) return { type: 'flag', flag: rule.doneFlag };
      break;
    case 'world-kill':
      if (status === 'completed' && rule.doneFlag) return { type: 'flag', flag: rule.doneFlag };
      if (status === 'ready') return { type: 'event', event: rule.startEvent, status: 'completed' };
      break;
    case 'confirm-gate':
      if (status === 'ready' || status === 'active') return { type: 'flag', flag: rule.flag };
      break;
    case 'near-prop':
    case 'near-talk':
      if (status === 'completed') {
        const activator: StoryCondition = rule.allowWaitingActivator
          ? makeAny([
            { type: 'event', event: rule.activatorEvent, status: 'waiting' },
            { type: 'event', event: rule.activatorEvent, status: 'completed' },
          ])
          : { type: 'event', event: rule.activatorEvent, status: 'completed' };
        if (rule.itemRequirement) {
          return makeAll([
            activator,
            { type: 'item', item: rule.itemRequirement.item, atLeast: rule.itemRequirement.quantity },
          ]);
        }
        return activator;
      }
      break;
    case 'bandit-switches':
      if (status === 'completed') {
        return makeAll([
          { type: 'event', event: rule.activatorEvent, status: 'completed' },
          ...rule.switches.map((sw): StoryCondition => ({ type: 'flag', flag: sw.flag })),
        ]);
      }
      break;
    case 'monotonic-state':
      if (status === 'completed') return { type: 'flag', flag: rule.doneFlag };
      if (status === 'active') {
        const notDone: StoryCondition = { type: 'not', condition: { type: 'flag', flag: rule.doneFlag } };
        return rule.startEvent
          ? makeAll([{ type: 'event', event: rule.startEvent, status: 'completed' }, notDone])
          : notDone;
      }
      break;
    case 'active-window-state':
      if (rule.polarity === 'active-is-true' && status === 'active') return { type: 'flag', flag: rule.flag };
      if (rule.polarity === 'completed-is-true' && status === 'completed') return { type: 'flag', flag: rule.flag };
      break;
    case 'well-draw':
    case 'dead-state':
      break;
  }
  throw new Error(`无法改写日志外任务条件：${questId}:${status}（kind=${rule.kind}, 位置=${owner}）`);
}

function rewriteCondition(
  condition: StoryCondition | undefined,
  owner: string,
  keepTopAll = false,
): StoryCondition | undefined {
  if (!condition) return undefined;
  switch (condition.type) {
    case 'quest':
      if (!RETIRED_OFF_JOURNAL_QUEST_IDS_V8.has(condition.quest)) return condition;
      return rewriteRetiredQuestCondition(condition.quest, condition.status, owner);
    case 'not': {
      const inner = rewriteCondition(condition.condition, owner, false)!;
      return { type: 'not', condition: inner };
    }
    case 'all': {
      const children = condition.conditions.map(child => rewriteCondition(child, owner, false)!);
      return makeAll(children, keepTopAll);
    }
    case 'any': {
      const children = condition.conditions.map(child => rewriteCondition(child, owner, false)!);
      return makeAny(children);
    }
    default:
      return condition;
  }
}

function translateRetiredQuestCommand(command: StoryCommand, owner: string): StoryCommand | null | 'keep' {
  if (command.type !== 'quest' || !('quest' in command.command)) return 'keep';
  const questId = command.command.quest;
  if (!RETIRED_OFF_JOURNAL_QUEST_IDS_V8.has(questId)) return 'keep';
  const rule = RETIRED_OFF_JOURNAL_BY_ID_V8.get(questId)!;
  const cmdType = command.command.type;

  if (cmdType === 'accept') {
    if (rule.kind === 'confirm-gate') return { type: 'flag', flag: rule.flag, value: true };
    if (rule.kind === 'active-window-state') {
      return { type: 'flag', flag: rule.flag, value: rule.polarity === 'active-is-true' };
    }
    return null;
  }
  if (cmdType === 'complete' || cmdType === 'script-complete') {
    if (rule.kind === 'encounter-battle' || rule.kind === 'world-kill') {
      return rule.doneFlag ? { type: 'flag', flag: rule.doneFlag, value: true } : null;
    }
    if (rule.kind === 'confirm-gate') return { type: 'flag', flag: rule.flag, value: false };
    if (rule.kind === 'monotonic-state') return { type: 'flag', flag: rule.doneFlag, value: true };
    if (rule.kind === 'active-window-state') {
      return { type: 'flag', flag: rule.flag, value: rule.polarity === 'completed-is-true' };
    }
    return null;
  }
  throw new Error(`未预期的日志外任务命令：${cmdType}:${questId}（位置=${owner}）`);
}

function prependInlineCompleteDialogue(
  campaign: Campaign,
  targetScriptId: string,
  completeScriptId: string,
  introNodeId: string,
): void {
  const target = campaign.scripts[targetScriptId];
  if (!target) throw new Error(`目标脚本不存在：${targetScriptId}`);
  if (target.nodes.some(node => node.id === introNodeId)) {
    delete campaign.scripts[completeScriptId];
    return;
  }
  const source = campaign.scripts[completeScriptId];
  if (!source) throw new Error(`待内联交付脚本不存在：${completeScriptId}`);
  const entryNode = source.nodes.find(node => node.id === source.entry);
  if (!entryNode) throw new Error(`待内联脚本缺少入口节点：${completeScriptId}`);

  const introNode: StoryNode = {
    id: introNodeId,
    presentation: structuredClone(entryNode.presentation),
    commands: [],
    exit: { type: 'next', target: { script: targetScriptId, node: target.entry } },
  };
  target.nodes.unshift(introNode);
  target.entry = introNodeId;
  delete campaign.scripts[completeScriptId];
}

function installWellDrawEvent(campaign: Campaign): void {
  const spec = WELL_DRAW_MIGRATION_V8;
  const completeScript = campaign.scripts[spec.inlineCompleteScript];
  const narrationAction = completeScript?.nodes
    .find(node => node.id === completeScript.entry)
    ?.presentation.find(action => action.type === 'dialogue');
  delete campaign.scripts[spec.inlineCompleteScript];

  if (!campaign.scripts[spec.newEventId]) {
    const dialogue = narrationAction ? structuredClone(narrationAction) : {
      type: 'dialogue' as const,
      speaker: '',
      actor: null,
      portrait: null,
      presentation: 'narration' as const,
      text: WELL_NARRATION_FALLBACK,
    };
    campaign.scripts[spec.newEventId] = {
      owner: { kind: 'event', event: spec.newEventId },
      entry: 'scene-1',
      nodes: [
        {
          id: 'scene-1',
          presentation: [
            {
              type: 'stage',
              map: spec.map,
              x: spec.stageX,
              y: spec.stageY,
              facing: 'north',
              playerVisible: true,
              cast: [],
              retainPlayerPosition: true,
            },
            dialogue,
          ],
          commands: [
            { type: 'item-give', item: spec.reward.item, quantity: spec.reward.quantity },
            { type: 'exp-give', amount: spec.reward.experience },
          ],
          exit: { type: 'next', target: { script: spec.newEventId, node: 'done' } },
        },
        { id: 'done', presentation: [], commands: [], exit: { type: 'end' } },
      ],
    };
  }

  if (!campaign.events.some(event => event.id === spec.newEventId)) {
    const newEvent: Campaign['events'][number] = {
      id: spec.newEventId,
      source: 'near',
      script: spec.newEventId,
      questIds: [],
      storyQuestIds: [spec.ownerQuest],
      map: spec.map,
      place: { type: 'fixed', ...spec.spot },
      near: spec.near,
      nearCharacterId: spec.nearCharacterId,
      condition: { type: 'all', conditions: [{ type: 'event', event: spec.activatorEvent, status: 'completed' }] },
    };
    const afterIndex = campaign.events.findIndex(event => event.id === spec.activatorEvent);
    if (afterIndex >= 0) campaign.events.splice(afterIndex + 1, 0, newEvent);
    else campaign.events.push(newEvent);
  }
}

function installBanditSwitchEvents(campaign: Campaign): void {
  const spec = BANDIT_SWITCHES_MIGRATION_V8;
  for (const sw of spec.switches) {
    if (!campaign.scripts[sw.eventId]) {
      campaign.scripts[sw.eventId] = {
        owner: { kind: 'event', event: sw.eventId },
        entry: 'scene-1',
        nodes: [
          {
            id: 'scene-1',
            presentation: [
              {
                type: 'stage',
                map: spec.map,
                x: sw.stageX,
                y: sw.stageY,
                facing: 'north',
                playerVisible: true,
                cast: [],
                retainPlayerPosition: true,
              },
              { type: 'sound', sound: 'UI_Item_Iron_Weapon' },
              {
                type: 'dialogue',
                speaker: '',
                actor: null,
                portrait: null,
                presentation: 'narration',
                text: SWITCH_NARRATION_TEXT,
              },
            ],
            commands: [{ type: 'flag', flag: sw.flag, value: true }],
            exit: { type: 'next', target: { script: sw.eventId, node: 'done' } },
          },
          { id: 'done', presentation: [], commands: [], exit: { type: 'end' } },
        ],
      };
    }
    if (!campaign.events.some(event => event.id === sw.eventId)) {
      const switchEvent: Campaign['events'][number] = {
        id: sw.eventId,
        source: 'near',
        script: sw.eventId,
        questIds: [],
        storyQuestIds: [spec.ownerQuest],
        map: spec.map,
        place: { type: 'fixed', map: spec.map, x: sw.x, y: sw.y, source: 'native-placement' },
        near: sw.near,
        nearCharacterId: sw.nearCharacterId,
        condition: {
          type: 'all',
          conditions: [
            { type: 'event', event: spec.activatorEvent, status: 'completed' },
            { type: 'not', condition: { type: 'flag', flag: sw.flag } },
          ],
        },
      };
      const doorIndex = campaign.events.findIndex(event => event.id === spec.doorEvent);
      if (doorIndex >= 0) campaign.events.splice(doorIndex, 0, switchEvent);
      else campaign.events.push(switchEvent);
    }
  }
}

function prependCommandsIdempotent(node: StoryNode, additions: readonly StoryCommand[]): void {
  const existing = new Set(node.commands.map(command => JSON.stringify(command)));
  const toAdd = additions.filter(command => !existing.has(JSON.stringify(command)));
  if (toAdd.length) node.commands = [...toAdd, ...node.commands];
}

function pruneUnreachableEmptyNodes(script: StoryScript, scriptId: string): void {
  const reachable = new Set<string>();
  const stack: string[] = [script.entry];
  while (stack.length) {
    const id = stack.pop()!;
    if (reachable.has(id)) continue;
    reachable.add(id);
    const node = script.nodes.find(candidate => candidate.id === id);
    if (!node) continue;
    for (const target of storyExitTargets(node.exit)) {
      if (target.script === scriptId) stack.push(target.node);
    }
  }
  script.nodes = script.nodes.filter(node =>
    reachable.has(node.id) || node.presentation.length > 0 || node.commands.length > 0,
  );
}

function transformScripts(campaign: Campaign): void {
  for (const rule of OFF_JOURNAL_MIGRATIONS_V8) {
    if (rule.kind === 'encounter-battle') {
      if (rule.nearDelivery && rule.victoryEvent) {
        prependInlineCompleteDialogue(
          campaign,
          rule.victoryEvent,
          rule.nearDelivery.inlineCompleteScript,
          `intro-${rule.quest}`,
        );
      } else if (rule.deleteScript) {
        delete campaign.scripts[rule.deleteScript];
      }
    } else if ((rule.kind === 'near-prop' || rule.kind === 'near-talk') && rule.inlineCompleteScript) {
      prependInlineCompleteDialogue(campaign, rule.eventId, rule.inlineCompleteScript, `intro-${rule.quest}`);
    }
  }

  installWellDrawEvent(campaign);
  installBanditSwitchEvents(campaign);

  for (const [scriptId, script] of Object.entries(campaign.scripts)) {
    const nodeById = new Map(script.nodes.map(node => [node.id, node]));
    let modified = false;

    for (const node of script.nodes) {
      if (node.exit.type === 'branch') {
        const cond = node.exit.condition;
        const elseNode = node.exit.otherwise.script === scriptId ? nodeById.get(node.exit.otherwise.node) : undefined;
        const isSimpleGuard = cond.type === 'quest'
          && RETIRED_OFF_JOURNAL_QUEST_IDS_V8.has(cond.quest)
          && (cond.status === 'active' || cond.status === 'completed')
          && elseNode !== undefined
          && elseNode.presentation.length === 0
          && elseNode.commands.length === 1
          && elseNode.commands[0]!.type === 'quest'
          && 'quest' in elseNode.commands[0]!.command
          && elseNode.commands[0]!.command.quest === cond.quest
          && elseNode.exit.type === 'next'
          && elseNode.exit.target.script === node.exit.then.script
          && elseNode.exit.target.node === node.exit.then.node;

        if (isSimpleGuard) {
          const translated = translateRetiredQuestCommand(elseNode.commands[0]!, `${scriptId}/${elseNode.id}`);
          node.exit = {
            type: 'next',
            target: translated === null ? node.exit.then : node.exit.otherwise,
          };
          modified = true;
        } else {
          const rewritten = rewriteCondition(node.exit.condition, `${scriptId}/${node.id}`);
          if (rewritten) node.exit = { ...node.exit, condition: rewritten };
        }
      }
    }

    for (const node of script.nodes) {
      const nextCommands: StoryCommand[] = [];
      for (const command of node.commands) {
        const translated = translateRetiredQuestCommand(command, `${scriptId}/${node.id}`);
        if (translated === 'keep') nextCommands.push(command);
        else if (translated !== null) {
          nextCommands.push(translated);
          modified = true;
        } else {
          modified = true;
        }
      }
      node.commands = nextCommands;
    }

    if (modified) pruneUnreachableEmptyNodes(script, scriptId);
  }

  for (const rule of OFF_JOURNAL_MIGRATIONS_V8) {
    if (rule.kind !== 'near-prop' && rule.kind !== 'near-talk') continue;
    const additions: StoryCommand[] = [];
    if (rule.itemRequirement) {
      additions.push({ type: 'item-take', item: rule.itemRequirement.item, quantity: rule.itemRequirement.quantity });
    }
    if (rule.reward?.experience) {
      additions.push({ type: 'exp-give', amount: rule.reward.experience });
    }
    if (rule.reward?.item && rule.reward.quantity) {
      additions.push({ type: 'item-give', item: rule.reward.item, quantity: rule.reward.quantity });
    }
    if (!additions.length) continue;
    const script = campaign.scripts[rule.eventId];
    const entryNode = script?.nodes.find(node => node.id === script.entry);
    if (!entryNode) throw new Error(`找不到奖励/道具注入脚本入口：${rule.eventId}`);
    prependCommandsIdempotent(entryNode, additions);
  }
}

function transformEvents(campaign: Campaign): void {
  const battleByVictoryEvent = new Map<string, EncounterBattleMigrationV8>();
  const worldKillByVictoryEvent = new Map<string, WorldKillMigrationV8>();
  const propByEvent = new Map<string, NearPropMigrationV8>();
  const gateByEvent = new Map<string, Extract<OffJournalQuestMigrationV8, { kind: 'confirm-gate' }>>();
  const convergeEvents = new Set<string>();

  for (const rule of OFF_JOURNAL_MIGRATIONS_V8) {
    if (rule.kind === 'encounter-battle') {
      if (rule.victoryEvent) battleByVictoryEvent.set(rule.victoryEvent, rule);
      if (rule.convergeEvent) convergeEvents.add(rule.convergeEvent);
    } else if (rule.kind === 'world-kill') {
      worldKillByVictoryEvent.set(rule.victoryEvent, rule);
    } else if (rule.kind === 'near-prop' || rule.kind === 'near-talk') {
      propByEvent.set(rule.eventId, rule);
    } else if (rule.kind === 'confirm-gate') {
      gateByEvent.set(rule.gateEvent, rule);
    } else if (rule.kind === 'monotonic-state' && rule.convergeEvent) {
      convergeEvents.add(rule.convergeEvent);
    }
  }

  for (const event of campaign.events) {
    const battleRule = battleByVictoryEvent.get(event.id);
    if (battleRule) {
      if (battleRule.nearDelivery) {
        event.source = 'near';
        delete event.key;
        event.map = battleRule.nearDelivery.map;
        event.near = battleRule.nearDelivery.near;
        event.nearCharacterId = battleRule.nearDelivery.nearCharacterId;
        event.place = { type: 'fixed', ...battleRule.nearDelivery.spot };
        event.condition = {
          type: 'all',
          conditions: [{ type: 'encounter', encounter: battleRule.encounterId, status: 'won' }],
        };
      } else {
        event.source = 'battle';
        event.key = battleRule.encounterId;
        event.condition = rewriteCondition(event.condition, `event:${event.id}`, true);
      }
      continue;
    }

    const killRule = worldKillByVictoryEvent.get(event.id);
    if (killRule) {
      event.source = 'battle';
      event.key = `defeat:${killRule.enemyId}`;
      event.map = killRule.map;
      event.condition = {
        type: 'all',
        conditions: [{ type: 'event', event: killRule.startEvent, status: 'completed' }],
      };
      continue;
    }

    const gateRule = gateByEvent.get(event.id);
    if (gateRule) {
      event.map = gateRule.map;
      event.near = gateRule.near;
      event.nearCharacterId = gateRule.nearCharacterId;
      event.condition = rewriteCondition(event.condition, `event:${event.id}`, true);
      continue;
    }

    const propRule = propByEvent.get(event.id);
    if (propRule) {
      event.source = 'near';
      delete event.key;
      event.map = propRule.map;
      event.near = propRule.near;
      event.nearCharacterId = propRule.nearCharacterId;
      event.place = { type: 'fixed', ...propRule.spot };
      event.condition = rewriteCondition(event.condition, `event:${event.id}`, true);
      continue;
    }

    if (event.id === BANDIT_SWITCHES_MIGRATION_V8.doorEvent) {
      const spec = BANDIT_SWITCHES_MIGRATION_V8;
      event.source = 'near';
      delete event.key;
      event.map = spec.map;
      event.near = spec.doorNear;
      event.nearCharacterId = spec.doorNearCharacterId;
      event.place = { type: 'fixed', ...spec.doorSpot };
      event.condition = rewriteCondition(event.condition, `event:${event.id}`, true);
      continue;
    }

    if (convergeEvents.has(event.id)) {
      event.source = 'event';
      delete event.key;
      event.condition = rewriteCondition(event.condition, `event:${event.id}`, true);
      continue;
    }

    if (event.condition) {
      event.condition = rewriteCondition(event.condition, `event:${event.id}`, event.condition.type === 'all');
    }
  }
}

function transformWorldRulesAndQuests(campaign: Campaign): void {
  const worldKillByPlacement = new Map<string, WorldKillMigrationV8>();
  for (const rule of OFF_JOURNAL_MIGRATIONS_V8) {
    if (rule.kind === 'world-kill') worldKillByPlacement.set(rule.enemyPlacementId, rule);
  }

  for (const placement of [...campaign.placements, ...(campaign.mapEntryPlacements ?? [])]) {
    placement.condition = rewriteCondition(placement.condition, `placement:${placement.id}`)!;
  }

  for (const enemy of campaign.enemyPlacements ?? []) {
    const killRule = worldKillByPlacement.get(enemy.id);
    if (killRule) {
      enemy.condition = killRule.hideEnemyAfterVictory
        ? {
          type: 'all',
          conditions: [
            { type: 'event', event: killRule.startEvent, status: 'completed' },
            { type: 'not', condition: { type: 'event', event: killRule.victoryEvent, status: 'completed' } },
          ],
        }
        : { type: 'event', event: killRule.startEvent, status: 'completed' };
      if (enemy.activeQuest && RETIRED_OFF_JOURNAL_QUEST_IDS_V8.has(enemy.activeQuest)) {
        delete enemy.activeQuest;
      }
    } else if (enemy.condition) {
      enemy.condition = rewriteCondition(enemy.condition, `enemyPlacement:${enemy.id}`);
    }
  }

  for (const rule of campaign.enemyRules ?? []) {
    rule.condition = rewriteCondition(rule.condition, `enemyRule:${rule.id}`)!;
  }
  for (const rule of campaign.entityRules ?? []) {
    rule.condition = rewriteCondition(rule.condition, `entityRule:${rule.id}`)!;
  }
  for (const rule of campaign.exitRules ?? []) {
    rule.condition = rewriteCondition(rule.condition, `exitRule:${rule.id}`)!;
  }

  const dropRules: CampaignItemDropRule[] = [...(campaign.itemDropRules ?? [])];
  const existingDropRuleIds = new Set(dropRules.map(rule => rule.id));
  for (const rule of OFF_JOURNAL_MIGRATIONS_V8) {
    if (rule.kind !== 'near-prop' || !rule.itemRequirement?.dropRuleId) continue;
    if (existingDropRuleIds.has(rule.itemRequirement.dropRuleId)) continue;
    dropRules.push({
      id: rule.itemRequirement.dropRuleId,
      item: rule.itemRequirement.item,
      quantity: rule.itemRequirement.quantity,
      condition: {
        type: 'all',
        conditions: [
          { type: 'event', event: rule.activatorEvent, status: 'completed' },
          { type: 'not', condition: { type: 'event', event: rule.eventId, status: 'completed' } },
        ],
      },
    });
    existingDropRuleIds.add(rule.itemRequirement.dropRuleId);
  }
  if (dropRules.length) campaign.itemDropRules = dropRules;

  campaign.quests = campaign.quests.filter(quest => !RETIRED_OFF_JOURNAL_QUEST_IDS_V8.has(quest.id));
  for (const quest of campaign.quests) {
    if (quest.availableWhen) {
      quest.availableWhen = rewriteCondition(
        quest.availableWhen,
        `quest:${quest.id}`,
        quest.availableWhen.type === 'all',
      );
    }
  }

  campaign.questGroups = campaign.questGroups
    .map(group => ({
      ...group,
      questIds: group.questIds.filter(questId => !RETIRED_OFF_JOURNAL_QUEST_IDS_V8.has(questId)),
    }))
    .filter(group => group.questIds.length > 0);
}

function recomputeOwnership(campaign: Campaign): StoryOwnershipDiagnostics {
  for (const event of campaign.events) {
    const cleaned = (event.storyQuestIds ?? []).filter(id => !RETIRED_OFF_JOURNAL_QUEST_IDS_V8.has(id));
    event.storyQuestIds = sortedUnique(cleaned);
    const override = OFF_JOURNAL_EVENT_OWNERSHIP_V8.get(event.id);
    if (override) {
      if ('storyRole' in override) {
        event.storyQuestIds = [];
        event.storyRole = override.storyRole;
      } else {
        delete event.storyRole;
        event.storyQuestIds = sortedUnique(override.storyQuestIds);
      }
    }
  }

  const computed = computeStoryOwnership(campaign);
  const storyEventsByQuest = new Map<string, string[]>();

  for (const event of campaign.events) {
    const questIds = computed.events.get(event.id) ?? [];
    event.questIds = questIds;
    const questIdSet = new Set(questIds);
    const storyQuestIds = sortedUnique((event.storyQuestIds ?? []).filter(id => !questIdSet.has(id)));
    event.storyQuestIds = storyQuestIds;
    if (event.storyRole === 'world' && (questIds.length || storyQuestIds.length)) {
      delete event.storyRole;
    }
    for (const questId of storyQuestIds) {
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
    quest.storyEventIds = sortedUnique(storyEventsByQuest.get(quest.id) ?? []);
  }

  for (const [name, script] of Object.entries(campaign.scripts)) {
    const owner = computed.scripts.get(name);
    if (owner) script.owner = owner;
  }

  return computeStoryOwnership(campaign).diagnostics;
}

export function eliminateOffJournalQuests(input: Campaign): Campaign {
  const campaign = structuredClone(input);
  transformScripts(campaign);
  transformEvents(campaign);
  transformWorldRulesAndQuests(campaign);
  recomputeOwnership(campaign);
  return campaign;
}

interface StageAuditResult {
  readonly stages: number;
  readonly stagelessEvents: readonly string[];
  readonly performanceErrors: readonly string[];
}

function runStageAndPerformanceAudit(campaign: Campaign, world: WorldIndex, maps: ReadonlyMap<string, WorldMap>): StageAuditResult {
  const perfErrors: Error[] = [];
  validateStoryPerformance(world, campaign, maps, undefined, error => perfErrors.push(error));

  type NodeAction = StoryNode['presentation'][number];
  const nonVisual = new Set<NodeAction['type']>(['sound', 'music', 'stop-audio', 'quest-popup', 'fade', 'wait', 'camera-point']);
  const hasVisibleAction = (action: NodeAction): boolean =>
    action.type === 'parallel' ? action.actions.some(hasVisibleAction) : !nonVisual.has(action.type);

  let stages = 0;
  for (const script of Object.values(campaign.scripts)) {
    for (const node of script.nodes) {
      if (node.stage) stages++;
      for (const action of node.presentation) {
        if (action.type === 'stage') stages++;
      }
    }
  }

  const stagelessEvents: string[] = [];
  for (const scriptName of new Set(campaign.events.map(event => event.script))) {
    const entryScript = campaign.scripts[scriptName];
    if (!entryScript) continue;
    const visited = new Set<string>();
    const queue: StoryNodeRef[] = [{ script: scriptName, node: entryScript.entry }];
    let hasStage = false;
    let hasVisible = false;
    while (queue.length) {
      const ref = queue.pop()!;
      const key = `${ref.script}/${ref.node}`;
      if (visited.has(key)) continue;
      visited.add(key);
      const node = campaign.scripts[ref.script]?.nodes.find(candidate => candidate.id === ref.node);
      if (!node) continue;
      if (node.stage || node.presentation.some(action => action.type === 'stage')) hasStage = true;
      if (node.presentation.some(hasVisibleAction)) hasVisible = true;
      for (const target of storyExitTargets(node.exit)) queue.push(target);
    }
    if (hasVisible && !hasStage) stagelessEvents.push(scriptName);
  }

  return {
    stages,
    stagelessEvents,
    performanceErrors: perfErrors.map(error => error.message),
  };
}

function auditScriptReachability(campaign: Campaign, maps: ReadonlyMap<string, WorldMap>): {
  readonly orphanScripts: readonly string[];
  readonly deadNodes: readonly string[];
} {
  const entries = new Set<string>();
  for (const event of campaign.events) entries.add(event.script);
  for (const quest of campaign.quests) {
    if (quest.offerScript) entries.add(quest.offerScript);
    if (quest.completeScript) entries.add(quest.completeScript);
  }
  for (const placement of [...campaign.placements, ...(campaign.mapEntryPlacements ?? [])]) {
    if (placement.afterInteractScript) entries.add(placement.afterInteractScript);
  }
  for (const map of maps.values()) {
    for (const entity of map.entities) {
      if (entity.afterInteractScript) entries.add(entity.afterInteractScript);
    }
  }
  const targets = new Set<string>();
  const nodeIndex = new Map<string, Map<string, StoryNode>>();
  for (const [name, script] of Object.entries(campaign.scripts)) {
    nodeIndex.set(name, new Map(script.nodes.map(node => [node.id, node])));
    for (const node of script.nodes) {
      for (const target of storyExitTargets(node.exit)) targets.add(`${target.script}/${target.node}`);
    }
  }
  const orphanScripts = Object.entries(campaign.scripts)
    .filter(([name, script]) => !entries.has(name) && !targets.has(`${name}/${script.entry}`))
    .map(([name]) => name);
  const deadNodes: string[] = [];
  for (const [name, script] of Object.entries(campaign.scripts)) {
    const reached = new Set<string>();
    const stack: StoryNodeRef[] = [{ script: name, node: script.entry }];
    while (stack.length) {
      const ref = stack.pop()!;
      const key = `${ref.script}/${ref.node}`;
      if (reached.has(key)) continue;
      reached.add(key);
      const node = nodeIndex.get(ref.script)?.get(ref.node);
      if (!node) continue;
      for (const target of storyExitTargets(node.exit)) stack.push(target);
    }
    for (const node of script.nodes) {
      if (!reached.has(`${name}/${node.id}`)) deadNodes.push(`${name}/${node.id}`);
    }
  }
  return { orphanScripts, deadNodes };
}

function auditStoryFlagBalance(campaign: Campaign): {
  readonly readWithoutWrite: readonly string[];
  readonly writeWithoutRead: readonly string[];
} {
  const written = new Set<string>();
  const read = new Set<string>();
  const markRead = (condition: StoryCondition | undefined): void => {
    for (const flag of storyConditionReferences(condition).flags) {
      if (flag.startsWith('story:')) read.add(flag);
    }
  };
  for (const script of Object.values(campaign.scripts)) {
    for (const node of script.nodes) {
      for (const command of node.commands) {
        if (command.type === 'flag' && command.flag.startsWith('story:')) written.add(command.flag);
      }
      if (node.exit.type === 'branch') markRead(node.exit.condition);
    }
  }
  for (const event of campaign.events) markRead(event.condition);
  for (const quest of campaign.quests) markRead(quest.availableWhen);
  for (const placement of [...campaign.placements, ...(campaign.mapEntryPlacements ?? [])]) markRead(placement.condition);
  for (const enemy of campaign.enemyPlacements ?? []) markRead(enemy.condition);
  for (const rule of campaign.enemyRules ?? []) markRead(rule.condition);
  for (const rule of campaign.entityRules ?? []) markRead(rule.condition);
  for (const rule of campaign.exitRules ?? []) markRead(rule.condition);
  for (const rule of campaign.itemDropRules ?? []) markRead(rule.condition);
  return {
    readWithoutWrite: [...read].filter(flag => !written.has(flag)).sort(),
    writeWithoutRead: [...written].filter(flag => !read.has(flag)).sort(),
  };
}

export interface MigrationReport {
  readonly ok: boolean;
  readonly specQuestCount: number;
  readonly beforeQuests: number;
  readonly beforeOffJournal: number;
  readonly afterQuests: number;
  readonly afterOffJournal: number;
  readonly retiredCount: number;
  readonly beforeGroups: number;
  readonly afterGroups: number;
  readonly beforeEvents: number;
  readonly afterEvents: number;
  readonly beforeScripts: number;
  readonly afterScripts: number;
  readonly itemDropRuleCount: number;
  readonly newFlagCount: number;
  readonly flagCollisions: readonly string[];
  readonly danglingRetiredRefs: readonly string[];
  readonly idempotent: boolean;
  readonly storyGraphError?: string;
  readonly campaignParseError?: string;
  readonly contentRelationsError?: string;
  readonly orphanScripts: readonly string[];
  readonly deadNodes: readonly string[];
  readonly beforeMultiGroupEvents: number;
  readonly ownership: StoryOwnershipDiagnostics;
  readonly stageAudit: StageAuditResult;
  readonly errors: readonly string[];
}

function collectSpecFlags(): string[] {
  const flags: string[] = [];
  for (const rule of OFF_JOURNAL_MIGRATIONS_V8) {
    if (rule.kind === 'encounter-battle' && rule.doneFlag) flags.push(rule.doneFlag);
    else if (rule.kind === 'world-kill' && rule.doneFlag) flags.push(rule.doneFlag);
    else if (rule.kind === 'confirm-gate') flags.push(rule.flag);
    else if (rule.kind === 'bandit-switches') flags.push(...rule.switches.map(sw => sw.flag));
    else if (rule.kind === 'monotonic-state') flags.push(rule.doneFlag);
    else if (rule.kind === 'active-window-state') flags.push(rule.flag);
  }
  return flags;
}

export function buildMigrationReport(raw: Campaign, bundle: LoadedContentBundle): {
  readonly migrated: Campaign;
  readonly report: MigrationReport;
} {
  const beforeOffJournal = (raw.quests as readonly LegacyQuest[]).filter(quest => quest.journal === false).length;
  const beforeMultiGroupEvents = computeStoryOwnership(raw).diagnostics.multiGroupEvents.length;
  const existingFlags = new Set<string>();
  collectAllFlags(raw, existingFlags);
  const specFlags = collectSpecFlags();
  const uniqueSpecFlags = new Set(specFlags);
  const flagCollisions = beforeOffJournal > 0
    ? specFlags.filter(flag => existingFlags.has(flag))
    : [];

  const migrated = eliminateOffJournalQuests(raw);
  const secondPass = eliminateOffJournalQuests(migrated);
  const idempotent = JSON.stringify(migrated) === JSON.stringify(secondPass);

  const danglingRetiredRefs: string[] = [];
  collectRetiredRefs(migrated, 'campaign', danglingRetiredRefs);
  for (const retiredScript of RETIRED_OFF_JOURNAL_SCRIPTS_V8) {
    if (retiredScript in migrated.scripts) danglingRetiredRefs.push(`campaign.scripts.${retiredScript}`);
  }

  let storyGraphError: string | undefined;
  try {
    validateStoryGraph(migrated);
  } catch (error) {
    storyGraphError = error instanceof Error ? error.message : String(error);
  }

  let parsed: ParsedCampaign | undefined;
  let campaignParseError: string | undefined;
  try {
    parsed = parseCampaign(migrated);
    validateStoryOwnership(parsed);
    validateStoryItems(parsed, bundle.items);
  } catch (error) {
    campaignParseError = error instanceof Error ? error.message : String(error);
  }

  let contentRelationsError: string | undefined;
  if (parsed) {
    try {
      validateContentRelations({
        world: bundle.world,
        battle: bundle.battle,
        campaign: parsed,
        items: bundle.items,
        wardrobe: bundle.wardrobe,
        audio: bundle.audio,
        maps: bundle.maps,
      });
    } catch (error) {
      contentRelationsError = error instanceof Error ? error.message : String(error);
    }
  }

  const ownership = computeStoryOwnership(migrated).diagnostics;
  const stageAudit = runStageAndPerformanceAudit(migrated, bundle.world, bundle.maps);
  const reachability = auditScriptReachability(migrated, bundle.maps);
  const flagBalance = auditStoryFlagBalance(migrated);
  const afterOffJournal = (migrated.quests as readonly LegacyQuest[]).filter(quest => quest.journal === false).length;

  const errors: string[] = [];
  if (OFF_JOURNAL_MIGRATIONS_V8.length !== 135) errors.push(`规范条目数为 ${OFF_JOURNAL_MIGRATIONS_V8.length}，应为 135`);
  if (RETIRED_OFF_JOURNAL_QUEST_IDS_V8.size !== OFF_JOURNAL_MIGRATIONS_V8.length) errors.push('规范存在重复的任务 ID');
  if (uniqueSpecFlags.size !== specFlags.length) errors.push('规范存在重复的新增标记名');
  if (afterOffJournal !== 0) errors.push(`迁移后仍剩余 ${afterOffJournal} 个日志外任务`);
  if (flagCollisions.length) errors.push(`新增标记与现有标记冲突：${flagCollisions.join('、')}`);
  if (danglingRetiredRefs.length) errors.push(`存在 ${danglingRetiredRefs.length} 处退役任务残留引用`);
  if (!idempotent) errors.push('迁移结果不满足幂等性（二次运行产生差异）');
  if (storyGraphError) errors.push(`validateStoryGraph 失败：${storyGraphError}`);
  if (campaignParseError) errors.push(`parseCampaign / 归属 / 物品校验失败：${campaignParseError}`);
  if (contentRelationsError) errors.push(`validateContentRelations 失败：${contentRelationsError}`);
  if (ownership.unknownScripts.length) errors.push(`unknownScripts: ${ownership.unknownScripts.join('、')}`);
  if (ownership.eventScriptErrors.length) errors.push(`eventScriptErrors: ${ownership.eventScriptErrors.join('、')}`);
  if (ownership.ungroupedQuests.length) errors.push(`ungroupedQuests: ${ownership.ungroupedQuests.join('、')}`);
  if (ownership.duplicateQuestGroups.length) errors.push(`duplicateQuestGroups: ${ownership.duplicateQuestGroups.join('、')}`);
  if (ownership.eventsWithoutQuests.length) errors.push(`eventsWithoutQuests: ${ownership.eventsWithoutQuests.join('、')}`);
  if (ownership.chainErrors.length) errors.push(`chainErrors: ${ownership.chainErrors.join('、')}`);
  if (ownership.offerFieldErrors.length) errors.push(`offerFieldErrors: ${ownership.offerFieldErrors.join('、')}`);
  if (reachability.orphanScripts.length) errors.push(`orphanScripts: ${reachability.orphanScripts.join('、')}`);
  if (reachability.deadNodes.length) errors.push(`deadNodes: ${reachability.deadNodes.join('、')}`);
  if (flagBalance.readWithoutWrite.length) errors.push(`无写入源的标记：${flagBalance.readWithoutWrite.join('、')}`);
  if (flagBalance.writeWithoutRead.length) errors.push(`无人读取的冗余标记：${flagBalance.writeWithoutRead.join('、')}`);
  if (stageAudit.stagelessEvents.length) errors.push(`stagelessEvents: ${stageAudit.stagelessEvents.join('、')}`);
  if (stageAudit.performanceErrors.length) errors.push(`performanceErrors (${stageAudit.performanceErrors.length}): ${stageAudit.performanceErrors.slice(0, 5).join(' ; ')}`);

  return {
    migrated,
    report: {
      ok: errors.length === 0,
      specQuestCount: OFF_JOURNAL_MIGRATIONS_V8.length,
      beforeQuests: raw.quests.length,
      beforeOffJournal,
      afterQuests: migrated.quests.length,
      afterOffJournal,
      retiredCount: raw.quests.length - migrated.quests.length,
      beforeGroups: raw.questGroups.length,
      afterGroups: migrated.questGroups.length,
      beforeEvents: raw.events.length,
      afterEvents: migrated.events.length,
      beforeScripts: Object.keys(raw.scripts).length,
      afterScripts: Object.keys(migrated.scripts).length,
      itemDropRuleCount: migrated.itemDropRules?.length ?? 0,
      newFlagCount: uniqueSpecFlags.size,
      flagCollisions,
      danglingRetiredRefs,
      idempotent,
      storyGraphError,
      campaignParseError,
      contentRelationsError,
      orphanScripts: reachability.orphanScripts,
      deadNodes: reachability.deadNodes,
      beforeMultiGroupEvents,
      ownership,
      stageAudit,
      errors,
    },
  };
}

function loadContentBundle(): LoadedContentBundle {
  const read = <T = unknown>(relativePath: string): T =>
    JSON.parse(fs.readFileSync(path.join(ROOT, 'public', relativePath), 'utf8')) as T;
  const world = parseWorld(read('content/world.json'));
  const battle = parseBattle(read('content/battle.json'));
  const items = parseItemCatalog(read('content/items.json'));
  const audio = read<AudioCatalogInput>('content/audio.json');
  const wardrobeJson = read<{ poses?: Record<string, unknown> }>('content/wardrobe.json');
  if (!Object.keys(wardrobeJson.poses ?? {}).length && fs.existsSync(path.join(ROOT, 'public/content/wardrobe/pose-index.json'))) {
    wardrobeJson.poses = Object.fromEntries(
      read<string[]>('content/wardrobe/pose-index.json').map(id => [id, read(`content/${wardrobePoseRelativeFile(id)}`)]),
    );
  }
  const wardrobe = parseWardrobe(wardrobeJson);
  const maps = new Map<string, WorldMap>();
  for (const reference of world.maps) {
    const map = parseMap(read(reference.file));
    maps.set(map.id, map);
  }
  return { world, battle, items, wardrobe, audio, maps };
}

function printReport(report: MigrationReport): void {
  console.log('=== 日志外任务消除迁移试跑报告（v7 → v8） ===');
  console.log(`规范覆盖：${report.specQuestCount} 个日志外任务`);
  console.log(`任务数量：${report.beforeQuests} -> ${report.afterQuests}（退役 ${report.retiredCount}，剩余日志外 ${report.afterOffJournal}）`);
  console.log(`任务分组：${report.beforeGroups} -> ${report.afterGroups}`);
  console.log(`剧情事件：${report.beforeEvents} -> ${report.afterEvents}（新增机关/取水 5 个）`);
  console.log(`剧情脚本：${report.beforeScripts} -> ${report.afterScripts}（删除 4 个 complete:quest-*，新增 5 个）`);
  console.log(`物品掉落规则（itemDropRules）：${report.itemDropRuleCount} 条`);
  console.log(`新增语义标记：${report.newFlagCount} 个（冲突 ${report.flagCollisions.length}）`);
  console.log(`退役引用残留：${report.danglingRetiredRefs.length} 处`);
  console.log(`幂等性检查：${report.idempotent ? 'PASS' : 'FAIL'}`);
  console.log(`validateStoryGraph：${report.storyGraphError ? `FAIL (${report.storyGraphError})` : 'PASS'}`);
  console.log(`parseCampaign + validateStoryOwnership + validateStoryItems：${report.campaignParseError ? `FAIL (${report.campaignParseError})` : 'PASS'}`);
  console.log(`validateContentRelations（含遭遇/掉落/引用/声明式世界契约）：${report.contentRelationsError ? `FAIL (${report.contentRelationsError})` : 'PASS'}`);
  console.log(`脚本可达性：orphanScripts=${report.orphanScripts.length}, deadNodes=${report.deadNodes.length}`);
  console.log(
    `computeStoryOwnership：unknownScripts=${report.ownership.unknownScripts.length}, `
    + `eventScriptErrors=${report.ownership.eventScriptErrors.length}, `
    + `ungroupedQuests=${report.ownership.ungroupedQuests.length}, `
    + `duplicateQuestGroups=${report.ownership.duplicateQuestGroups.length}, `
    + `eventsWithoutQuests=${report.ownership.eventsWithoutQuests.length}, `
    + `multiGroupEvents=${report.beforeMultiGroupEvents}->${report.ownership.multiGroupEvents.length}, `
    + `chainErrors=${report.ownership.chainErrors.length}, `
    + `offerFieldErrors=${report.ownership.offerFieldErrors.length}`,
  );
  console.log(
    `舞台与演出审计：stages=${report.stageAudit.stages}, `
    + `stagelessEvents=${report.stageAudit.stagelessEvents.length}, `
    + `performanceErrors=${report.stageAudit.performanceErrors.length}`,
  );
  if (report.errors.length) {
    console.error(`核验失败（共 ${report.errors.length} 项）：`);
    for (const error of report.errors) console.error(`  - ${error}`);
  } else {
    console.log('全部核验通过：PASS');
  }
}

function main(): void {
  const args = new Set(process.argv.slice(2));
  const mode = args.has('--apply') ? 'apply' : args.has('--check') ? 'check' : 'report';
  const rawText = fs.readFileSync(DEFAULT_CAMPAIGN_PATH, 'utf8');
  const raw = JSON.parse(rawText) as ParsedCampaign;
  const bundle = loadContentBundle();
  const { migrated, report } = buildMigrationReport(raw, bundle);

  if (mode === 'report') {
    printReport(report);
    process.exitCode = report.ok ? 0 : 1;
    return;
  }

  if (mode === 'check') {
    const formatted = `${JSON.stringify(migrated, null, 2)}\n`;
    const alreadyApplied = rawText === formatted && report.beforeOffJournal === 0 && report.ok;
    printReport(report);
    if (!alreadyApplied) {
      console.error('check 失败：public/content/campaign.json 尚未应用最新迁移结果。');
      process.exitCode = 1;
    } else {
      console.log('check 通过：public/content/campaign.json 已与迁移输出完全一致。');
    }
    return;
  }

  if (!report.ok) {
    printReport(report);
    console.error('拒绝写回：存在未通过的核验错误。');
    process.exitCode = 1;
    return;
  }
  fs.writeFileSync(DEFAULT_CAMPAIGN_PATH, `${JSON.stringify(migrated, null, 2)}\n`, 'utf8');
  printReport(report);
  console.log(`已写入迁移结果：${DEFAULT_CAMPAIGN_PATH}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
