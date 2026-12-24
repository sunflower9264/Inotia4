import type { BattleCatalog } from '../../src/domain/battle.ts';
import type { Campaign, CampaignQuest } from '../../src/domain/campaign.ts';
import type { QuestGroupDefinition, StoryCondition, WorldIndex, WorldMap } from '../../src/domain/content.ts';
import type { ItemCatalog } from '../../src/domain/items.ts';
import type { StoryEvent, StoryPlace } from '../../src/domain/story-graph.ts';
import {
  SEQUEL_ENDINGS,
  SEQUEL_QUESTS,
  type SequelQuest,
  type SequelScene,
  type SequelScriptBlock,
} from '../warrior-viewer/sequel/index.ts';
import { EXPECTED_SEQUEL_AUTHORED_FLAGS } from './branch-conditions.ts';
import { createMapPlacementResolver, type MapPlacementResolver, type TilePoint } from './map-resolver.ts';
import {
  compileScenesToScript,
  findLeadSpeaker,
  selectLeadSpeaker,
  type ScriptCompileMetrics,
} from './scene-builder.ts';
import {
  applyPostGameWorldUnlocks,
  AUTO_ACCEPT_PREREQ_EVENTS,
  buildRegisteredPlacement,
  ENDING_SPECS,
  MAP_ENTRY_ACCEPT_ORDERS,
  MILESTONE_REWARD_TIERS,
  ORDER_BATTLE_INTRO_LINES,
  padOrder,
  questIdForOrder,
  reserveSafeNpcSpot,
  scopeSharedBaseBossBattleEvents,
  seedOccupiedSpots,
  SEQUEL_EVENT_PREFIX,
  SEQUEL_GROUP_PREFIX,
  SEQUEL_PLACEMENT_PREFIX,
  SINGLE_SCENE_ACCEPT_BEATS,
  stripExistingSequelArtifacts,
  syncOwnershipIndices,
} from './sequel-world-patches.ts';
import {
  createWorldBindings,
  getMilestoneClassRewards,
  getSpeakerFromCastName,
  SEQUEL_COMBAT_QUEST_ORDERS,
  sequelFlag,
  type WorldBindings,
} from './world-bindings.ts';

interface ApplySequelStats {
  readonly quests: number;
  readonly questGroups: number;
  readonly events: number;
  readonly scripts: number;
  readonly encounters: number;
  readonly placements: number;
  readonly flagsWritten: number;
  readonly choices: number;
  readonly branches: number;
  readonly dialogueLines: number;
}

function prerequisiteOrderFor(order: number): number | undefined {
  if (order === 1) return undefined;
  return order === 33 || order === 39 ? 32 : order - 1;
}

function assertPrerequisiteMatchesAcceptCondition(orderedQuests: readonly SequelQuest[]): void {
  const byOrder = new Map(orderedQuests.map(quest => [quest.order, quest]));
  const titleSet = new Set(orderedQuests.map(quest => quest.title));
  for (const quest of orderedQuests) {
    const prereqOrder = prerequisiteOrderFor(quest.order);
    if (prereqOrder === undefined) continue;
    const prereq = byOrder.get(prereqOrder);
    if (!prereq) throw new Error(`续篇任务 ${quest.id} 指向不存在的前置序号 ${prereqOrder}`);
    const referencedTitles = [...quest.acceptCondition.matchAll(/「([^」]+)」/g)]
      .map(match => match[1]!)
      .filter(title => titleSet.has(title));
    if (referencedTitles.length > 0 && !referencedTitles.includes(prereq.title)) {
      throw new Error(
        `续篇任务 ${quest.id}（${quest.title}）的 acceptCondition 引用了「${referencedTitles.join(' / ')}」，` +
        `但编译前置为 ${prereq.id}（${prereq.title}）`,
      );
    }
  }
}

function buildSequelQuestGroups(quests: readonly SequelQuest[]): {
  groups: QuestGroupDefinition[];
  groupIdByQuestId: Map<string, string>;
} {
  const groups: QuestGroupDefinition[] = [];
  const groupIdByQuestId = new Map<string, string>();
  const keyToGroup = new Map<string, QuestGroupDefinition>();

  for (const quest of quests) {
    const key = `${quest.chapter}::${quest.actTitle}`;
    let group = keyToGroup.get(key);
    if (!group) {
      group = {
        id: `${SEQUEL_GROUP_PREFIX}${padOrder(groups.length + 1)}`,
        title: quest.actTitle.replace(/^可选大支线\s*·\s*/, ''),
        kind: quest.chapter === 'ch2-side' ? 'side' : 'main',
        questIds: [],
      };
      keyToGroup.set(key, group);
      groups.push(group);
    }
    const qId = questIdForOrder(quest.order);
    group.questIds.push(qId);
    groupIdByQuestId.set(qId, group.id);
  }
  for (const group of groups) group.questIds.sort();
  return { groups, groupIdByQuestId };
}

function countLineBlocks(blocks: readonly SequelScriptBlock[]): number {
  let count = 0;
  for (const block of blocks) {
    if (block.kind === 'dialogue' || block.kind === 'narration' || block.kind === 'screen') {
      count++;
    } else if (block.kind === 'choice') {
      for (const option of block.options) count += countLineBlocks(option.blocks);
    } else if (block.kind === 'branch') {
      count += countLineBlocks(block.blocks);
      if (block.otherwise) count += countLineBlocks(block.otherwise);
    }
  }
  return count;
}

function scenesLineCount(scenes: readonly SequelScene[]): number {
  let total = 0;
  for (const scene of scenes) total += countLineBlocks(scene.blocks);
  return total;
}

function partitionQuestScenes(quest: SequelQuest): {
  acceptScenes: SequelScene[];
  duringScenes: SequelScene[];
  completeScenes: SequelScene[];
} {
  const acceptScenes = quest.scenes.filter(scene => scene.phase === 'accept');
  const duringScenes = quest.scenes.filter(scene => scene.phase === 'during');
  const completeScenes = quest.scenes.filter(
    scene => scene.phase === 'complete' || scene.phase === 'after' || scene.phase === 'interlude',
  );

  if (scenesLineCount(acceptScenes) > 0 && scenesLineCount(completeScenes) > 0) {
    return { acceptScenes, duringScenes, completeScenes };
  }
  if (scenesLineCount(acceptScenes) === 0 && completeScenes.length > 0) {
    const source = completeScenes[0]!;
    const arrivalBeats = SINGLE_SCENE_ACCEPT_BEATS[quest.order];
    if (arrivalBeats) {
      return {
        acceptScenes: [{
          phase: 'accept',
          title: source.title,
          map: source.map,
          cast: source.cast,
          blocks: arrivalBeats.map(text => ({ kind: 'narration', text })),
        }],
        duringScenes,
        completeScenes,
      };
    }
    const splitAt = findCleanBlockSplit(source.blocks);
    return {
      acceptScenes: [{ ...source, phase: 'accept', blocks: source.blocks.slice(0, splitAt) }],
      duringScenes,
      completeScenes: [{ ...source, phase: 'complete', blocks: source.blocks.slice(splitAt) }, ...completeScenes.slice(1)],
    };
  }
  throw new Error(`续篇任务 ${quest.id}（${quest.title}）无法同时为接取与交付分配对白场景`);
}

function findCleanBlockSplit(blocks: readonly SequelScriptBlock[]): number {
  let seenLines = 0;
  let candidate = -1;
  for (let i = 0; i < blocks.length - 1; i++) {
    const block = blocks[i]!;
    if (block.kind === 'choice' || block.kind === 'branch') break;
    if (block.kind === 'dialogue' || block.kind === 'narration' || block.kind === 'screen') {
      seenLines++;
      if (seenLines >= 1) candidate = i + 1;
      if (seenLines >= 2) break;
    }
  }
  if (candidate <= 0 || candidate >= blocks.length) {
    throw new Error('单幕续篇任务无法在首个分支/抉择之前找到合法的对白切分点');
  }
  return candidate;
}

function availableWhenForOrder(order: number): StoryCondition {
  const prereqOrder = prerequisiteOrderFor(order);
  if (prereqOrder === undefined) {
    return { type: 'all', conditions: [{ type: 'event', event: 'event-548', status: 'completed' }] };
  }
  return { type: 'all', conditions: [{ type: 'quest', quest: questIdForOrder(prereqOrder), status: 'completed' }] };
}

function rewardsForQuest(
  quest: SequelQuest,
  isCombat: boolean,
  items: ItemCatalog,
): NonNullable<CampaignQuest['rewards']> {
  const milestoneTier = MILESTONE_REWARD_TIERS[quest.order];
  const progress = (quest.order - 1) / 69;
  const experience = 12000 + Math.round(progress * 20000) + (isCombat ? 2500 : 0) + (milestoneTier ? 4000 : 0);
  const money = 2500 + Math.round(progress * 5500) + (isCombat ? 500 : 0) + (milestoneTier ? 1500 : 0);
  return { experience, money, items: milestoneTier ? getMilestoneClassRewards(milestoneTier, items) : [] };
}

function buildQuestProgressText(quest: SequelQuest): string {
  return quest.goals[0]?.trim() || quest.delivery.trim() || quest.description.trim();
}

function findFirstSpokenText(blocks: readonly SequelScriptBlock[]): string | undefined {
  for (const block of blocks) {
    if (block.kind === 'dialogue' || block.kind === 'narration' || block.kind === 'screen') {
      const trimmed = block.text.trim();
      if (trimmed) return trimmed;
    } else if (block.kind === 'branch') {
      const found = findFirstSpokenText(block.blocks)
        ?? (block.otherwise ? findFirstSpokenText(block.otherwise) : undefined);
      if (found) return found;
    } else if (block.kind === 'choice') {
      for (const option of block.options) {
        const found = findFirstSpokenText(option.blocks);
        if (found) return found;
      }
    }
  }
  return undefined;
}

function pickCompleteText(scenes: readonly SequelScene[]): string | undefined {
  for (const scene of scenes) {
    const found = findFirstSpokenText(scene.blocks);
    if (found) return found;
  }
  return undefined;
}

function buildSyntheticBattleIntroScene(
  quest: SequelQuest,
  mapName: string,
  leadSpeaker: string,
  isRetry = false,
): SequelScene {
  const text = isRetry
    ? '敌阵尚未溃散，再次迎上前去。'
    : ORDER_BATTLE_INTRO_LINES[quest.order];
  if (!text) {
    throw new Error(`战斗续篇任务 ${quest.id}（${quest.title}）缺少 during 场景且未配置 ORDER_BATTLE_INTRO_LINES 战前旁白`);
  }
  return {
    phase: 'during',
    title: isRetry ? '再战' : '迎战',
    map: mapName,
    cast: leadSpeaker === '凯恩' ? ['凯恩'] : ['凯恩', leadSpeaker],
    blocks: [{ kind: 'narration', text }],
  };
}

function selectCombatLeadSpeaker(
  duringScenes: readonly SequelScene[],
  completeScenes: readonly SequelScene[],
  acceptScenes: readonly SequelScene[],
  bindings: WorldBindings,
  questId: string,
): string {
  const direct = findLeadSpeaker(duringScenes) ?? findLeadSpeaker(completeScenes);
  if (direct) return direct;

  for (const scene of acceptScenes) {
    for (const rawCast of scene.cast) {
      const name = getSpeakerFromCastName(rawCast);
      if (!name || name === '凯恩') continue;
      if (bindings.resolveSpeakerActor(name).actor.startsWith('enemy-')) return name;
    }
  }
  return selectLeadSpeaker(acceptScenes, `${questId} 战斗触发`);
}

interface CompileQuestContext {
  readonly campaign: Campaign;
  readonly world: WorldIndex;
  readonly bindings: WorldBindings;
  readonly items: ItemCatalog;
  readonly resolver: MapPlacementResolver;
  readonly groupIdByQuestId: ReadonlyMap<string, string>;
  readonly occupiedByMap: Map<string, TilePoint[]>;
  readonly metrics: ScriptCompileMetrics;
  addedEvents: number;
  addedScripts: number;
  addedEncounters: number;
  addedPlacements: number;
}

function pushNearStoryEvent(
  ctx: CompileQuestContext,
  options: {
    readonly id: string;
    readonly map: string;
    readonly near: string;
    readonly nearCharacterId: string;
    readonly condition: StoryCondition;
    readonly place: StoryPlace;
    readonly questId: string;
    readonly repeat?: true;
  },
): void {
  ctx.campaign.events.push({
    id: options.id,
    source: 'near',
    script: options.id,
    map: options.map,
    near: options.near,
    nearCharacterId: options.nearCharacterId,
    ...(options.repeat ? { repeat: true } : {}),
    condition: options.condition,
    place: options.place,
    questIds: [options.questId],
    storyQuestIds: [],
  });
  ctx.addedEvents++;
}

function compileScriptAndRegister(
  ctx: CompileQuestContext,
  options: Omit<Parameters<typeof compileScenesToScript>[0], 'world' | 'bindings' | 'resolver' | 'metrics'>,
) {
  const compiled = compileScenesToScript({
    ...options,
    world: ctx.world,
    bindings: ctx.bindings,
    resolver: ctx.resolver,
    metrics: ctx.metrics,
  });
  ctx.campaign.scripts[options.scriptId] = compiled.script;
  ctx.addedScripts++;
  return compiled;
}

function compileQuestAcceptPhase(
  quest: SequelQuest,
  questId: string,
  tag: string,
  acceptScenes: readonly SequelScene[],
  fallbackReturnMapId: string,
  ctx: CompileQuestContext,
): StoryPlace {
  const { campaign, world, bindings, resolver, occupiedByMap } = ctx;
  const acceptEventId = `${SEQUEL_EVENT_PREFIX}${tag}-accept`;
  const acceptMapId = bindings.resolveMapId(acceptScenes[0]!.map);
  const autoPrereqEventId = AUTO_ACCEPT_PREREQ_EVENTS[quest.order];
  const isMapEntryAccept = MAP_ENTRY_ACCEPT_ORDERS.has(quest.order);
  const acceptCompiled = compileScriptAndRegister(ctx, {
    scriptId: acceptEventId,
    eventId: acceptEventId,
    scenes: acceptScenes,
    fallbackReturnMapId,
    finalCommands: [{ type: 'quest', command: { type: 'accept', quest: questId, source: 'script' } }],
    finalPopup: { kind: 'start', quest: questId },
  });

  if (autoPrereqEventId) {
    const acceptEvent: StoryEvent = {
      id: acceptEventId,
      source: 'event',
      script: acceptEventId,
      place: { type: 'current' },
      condition: {
        type: 'all',
        conditions: [
          { type: 'event', event: autoPrereqEventId, status: 'completed' },
          { type: 'quest', quest: questId, status: 'available' },
        ],
      },
      questIds: [questId],
      storyQuestIds: [],
    };
    campaign.events.push(acceptEvent);
    ctx.addedEvents++;
    return {
      type: 'fixed',
      map: acceptCompiled.firstStageMap,
      x: acceptCompiled.firstPlayerAnchor.x,
      y: acceptCompiled.firstPlayerAnchor.y,
      source: 'quest-available-event',
    };
  }

  if (isMapEntryAccept) {
    const place: StoryPlace = {
      type: 'fixed',
      map: acceptCompiled.firstStageMap,
      x: acceptCompiled.firstPlayerAnchor.x,
      y: acceptCompiled.firstPlayerAnchor.y,
      source: 'quest-available-event',
    };
    campaign.events.push({
      id: acceptEventId,
      source: 'map-entry',
      map: acceptMapId,
      script: acceptEventId,
      condition: { type: 'all', conditions: [{ type: 'quest', quest: questId, status: 'available' }] },
      place,
      questIds: [questId],
      storyQuestIds: [],
    });
    ctx.addedEvents++;
    return place;
  }

  const giverSpeaker = selectLeadSpeaker(acceptScenes, `${quest.id} 接取`);
  const giverActor = bindings.resolveSpeakerActor(giverSpeaker).actor;
  const giverId = `${SEQUEL_PLACEMENT_PREFIX}${tag}-giver`;
  const giverSpot = reserveSafeNpcSpot(acceptMapId, giverActor, occupiedByMap, world, resolver);
  const giverCondition: StoryCondition = {
    type: 'all',
    conditions: [{ type: 'quest', quest: questId, status: 'available' }],
  };
  campaign.placements.push(
    buildRegisteredPlacement(giverId, acceptMapId, giverSpot, giverSpeaker, giverActor, giverCondition),
  );
  ctx.addedPlacements++;

  const place: StoryPlace = { type: 'fixed', map: acceptMapId, x: giverSpot.x, y: giverSpot.y, source: 'sequel-placement' };
  pushNearStoryEvent(ctx, {
    id: acceptEventId, map: acceptMapId, near: giverActor, nearCharacterId: giverId,
    condition: structuredClone(giverCondition), place, questId,
  });
  return place;
}

function compileCombatRetryEvent(
  params: {
    readonly quest: SequelQuest;
    readonly questId: string;
    readonly retryEventId: string;
    readonly encounterId: string;
    readonly triggerMapId: string;
    readonly battleMapId: string;
    readonly battleMapName: string;
    readonly targetActor: string;
    readonly targetId: string;
    readonly battleLeadSpeaker: string;
    readonly targetPlace: StoryPlace;
    readonly spawns: readonly string[];
  },
  ctx: CompileQuestContext,
): void {
  compileScriptAndRegister(ctx, {
    scriptId: params.retryEventId,
    eventId: params.retryEventId,
    scenes: [buildSyntheticBattleIntroScene(params.quest, params.battleMapName, params.battleLeadSpeaker, true)],
    trailingEncounter: { id: params.encounterId, map: params.battleMapId, spawns: params.spawns },
  });
  pushNearStoryEvent(ctx, {
    id: params.retryEventId,
    map: params.triggerMapId,
    near: params.targetActor,
    nearCharacterId: params.targetId,
    repeat: true,
    condition: {
      type: 'all',
      conditions: [
        { type: 'quest', quest: params.questId, status: 'active' },
        { type: 'encounter', encounter: params.encounterId, status: 'lost' },
      ],
    },
    place: params.targetPlace,
    questId: params.questId,
  });
}

function compileCombatResolutionPhase(
  quest: SequelQuest,
  questId: string,
  tag: string,
  acceptScenes: readonly SequelScene[],
  duringScenes: readonly SequelScene[],
  completeScenes: readonly SequelScene[],
  fallbackReturnMapId: string,
  ctx: CompileQuestContext,
): { targetPlace: StoryPlace; readyPlace: StoryPlace } {
  const { campaign, world, bindings, resolver, occupiedByMap } = ctx;
  const completeEventId = `${SEQUEL_EVENT_PREFIX}${tag}-complete`;
  const duringEventId = `${SEQUEL_EVENT_PREFIX}${tag}-during`;
  const encounterId = `${SEQUEL_EVENT_PREFIX}${tag}-battle`;
  const targetId = `${SEQUEL_PLACEMENT_PREFIX}${tag}-target`;
  const battleLeadSpeaker = selectCombatLeadSpeaker(duringScenes, completeScenes, acceptScenes, bindings, quest.id);
  const effectiveDuringScenes = duringScenes.length
    ? duringScenes
    : [buildSyntheticBattleIntroScene(quest, completeScenes[0]!.map, battleLeadSpeaker)];

  const triggerMapId = bindings.resolveMapId(effectiveDuringScenes[0]!.map);
  const battleMapName = effectiveDuringScenes.at(-1)!.map;
  const battleMapId = bindings.resolveMapId(battleMapName);
  const targetActor = bindings.resolveSpeakerActor(battleLeadSpeaker).actor;
  const targetSpot = reserveSafeNpcSpot(triggerMapId, targetActor, occupiedByMap, world, resolver);
  const encounterSpec = bindings.resolveEncounterSpec(quest.order, quest.title, quest.gameplayType);

  const duringCompiled = compileScriptAndRegister(ctx, {
    scriptId: duringEventId,
    eventId: duringEventId,
    scenes: effectiveDuringScenes,
    trailingEncounter: { id: encounterId, map: battleMapId, spawns: encounterSpec.spawns },
  });
  ctx.addedEncounters++;
  const duringHasChoice = duringCompiled.script.nodes.some(node => node.exit.type === 'choice');
  const retryEventId = `${SEQUEL_EVENT_PREFIX}${tag}-retry`;

  const placementConditions: StoryCondition[] = [
    { type: 'quest', quest: questId, status: 'active' },
    { type: 'not', condition: { type: 'event', event: duringEventId, status: 'waiting' } },
    { type: 'not', condition: { type: 'encounter', encounter: encounterId, status: 'won' } },
  ];
  if (duringHasChoice) {
    placementConditions.push({ type: 'not', condition: { type: 'event', event: retryEventId, status: 'waiting' } });
  }
  campaign.placements.push(
    buildRegisteredPlacement(targetId, triggerMapId, targetSpot, battleLeadSpeaker, targetActor, {
      type: 'all',
      conditions: placementConditions,
    }),
  );
  ctx.addedPlacements++;

  const targetPlace: StoryPlace = { type: 'fixed', map: triggerMapId, x: targetSpot.x, y: targetSpot.y, source: 'sequel-placement' };
  pushNearStoryEvent(ctx, {
    id: duringEventId,
    map: triggerMapId,
    near: targetActor,
    nearCharacterId: targetId,
    ...(duringHasChoice ? {} : { repeat: true }),
    condition: {
      type: 'all',
      conditions: [
        { type: 'quest', quest: questId, status: 'active' },
        { type: 'not', condition: { type: 'encounter', encounter: encounterId, status: 'won' } },
      ],
    },
    place: targetPlace,
    questId,
  });

  if (duringHasChoice) {
    compileCombatRetryEvent(
      {
        quest, questId, retryEventId, encounterId, triggerMapId, battleMapId,
        battleMapName, targetActor, targetId, battleLeadSpeaker, targetPlace,
        spawns: encounterSpec.spawns,
      },
      ctx,
    );
  }

  campaign.events.push({
    id: completeEventId,
    source: 'battle',
    battleTrigger: { kind: 'encounter', encounter: encounterId },
    script: completeEventId,
    place: { type: 'current' },
    condition: {
      type: 'all',
      conditions: [
        { type: 'quest', quest: questId, status: 'active' },
        { type: 'encounter', encounter: encounterId, status: 'won' },
      ],
    },
    questIds: [questId],
    storyQuestIds: [],
  });
  ctx.addedEvents++;

  const completeCompiled = compileScriptAndRegister(ctx, {
    scriptId: completeEventId,
    eventId: completeEventId,
    scenes: completeScenes,
    fallbackReturnMapId,
    finalCommands: [{ type: 'quest', command: { type: 'script-complete', quest: questId } }],
    finalPopup: { kind: 'complete', quest: questId },
  });

  return {
    targetPlace,
    readyPlace: {
      type: 'fixed',
      map: completeCompiled.firstStageMap,
      x: completeCompiled.firstPlayerAnchor.x,
      y: completeCompiled.firstPlayerAnchor.y,
      source: 'quest-ready-event',
    },
  };
}

function compileNonCombatResolutionPhase(
  quest: SequelQuest,
  questId: string,
  tag: string,
  duringScenes: readonly SequelScene[],
  completeScenes: readonly SequelScene[],
  fallbackReturnMapId: string,
  ctx: CompileQuestContext,
): { targetPlace: StoryPlace; readyPlace: StoryPlace } {
  const { campaign, world, bindings, resolver, occupiedByMap } = ctx;
  const completeEventId = `${SEQUEL_EVENT_PREFIX}${tag}-complete`;
  const mergedCompleteScenes = [...duringScenes, ...completeScenes];
  const completeMapId = bindings.resolveMapId(mergedCompleteScenes[0]!.map);
  const targetSpeaker = selectLeadSpeaker(mergedCompleteScenes, `${quest.id} 交付`);
  const targetActor = bindings.resolveSpeakerActor(targetSpeaker).actor;
  const targetId = `${SEQUEL_PLACEMENT_PREFIX}${tag}-target`;
  const targetSpot = reserveSafeNpcSpot(completeMapId, targetActor, occupiedByMap, world, resolver);
  const activeCondition: StoryCondition = {
    type: 'all',
    conditions: [{ type: 'quest', quest: questId, status: 'active' }],
  };

  campaign.placements.push(
    buildRegisteredPlacement(targetId, completeMapId, targetSpot, targetSpeaker, targetActor, activeCondition),
  );
  ctx.addedPlacements++;

  const targetPlace: StoryPlace = { type: 'fixed', map: completeMapId, x: targetSpot.x, y: targetSpot.y, source: 'sequel-placement' };
  pushNearStoryEvent(ctx, {
    id: completeEventId, map: completeMapId, near: targetActor, nearCharacterId: targetId,
    condition: structuredClone(activeCondition), place: targetPlace, questId,
  });

  compileScriptAndRegister(ctx, {
    scriptId: completeEventId,
    eventId: completeEventId,
    scenes: mergedCompleteScenes,
    fallbackReturnMapId,
    finalCommands: [{ type: 'quest', command: { type: 'script-complete', quest: questId } }],
    finalPopup: { kind: 'complete', quest: questId },
  });
  return { targetPlace, readyPlace: targetPlace };
}

function compileSingleSequelQuest(quest: SequelQuest, ctx: CompileQuestContext): void {
  const tag = padOrder(quest.order);
  const questId = questIdForOrder(quest.order);
  const groupId = ctx.groupIdByQuestId.get(questId);
  if (!groupId) throw new Error(`续篇任务 ${questId} 缺少任务分组`);

  const { acceptScenes, duringScenes, completeScenes } = partitionQuestScenes(quest);
  const isCombat = SEQUEL_COMBAT_QUEST_ORDERS.has(quest.order);
  const fallbackReturnMapId = ctx.bindings.resolveMapId(acceptScenes[0]!.map);
  const availablePlace = compileQuestAcceptPhase(quest, questId, tag, acceptScenes, fallbackReturnMapId, ctx);
  const { targetPlace, readyPlace } = isCombat
    ? compileCombatResolutionPhase(quest, questId, tag, acceptScenes, duringScenes, completeScenes, fallbackReturnMapId, ctx)
    : compileNonCombatResolutionPhase(quest, questId, tag, duringScenes, completeScenes, fallbackReturnMapId, ctx);

  const completeText = pickCompleteText(completeScenes);
  ctx.campaign.quests.push({
    id: questId,
    title: quest.title,
    description: quest.description.trim(),
    guidance: { available: quest.title, active: quest.title },
    completion: 'story',
    repeat: false,
    goals: [],
    onAcceptItems: [],
    itemCompletion: 'all',
    availableWhen: availableWhenForOrder(quest.order),
    handoverItems: [],
    rewards: rewardsForQuest(quest, isCombat, ctx.items),
    offerScript: null,
    completeScript: null,
    progressText: buildQuestProgressText(quest),
    ...(completeText ? { completeText } : {}),
    places: { available: availablePlace, active: targetPlace, ready: readyPlace },
    groupId,
    eventIds: [],
    nextQuestIds: [],
    storyEventIds: [],
  });
}

function compileSequelEndings(ctx: CompileQuestContext): void {
  const { campaign, metrics } = ctx;
  const endingById = new Map(SEQUEL_ENDINGS.map(ending => [ending.id, ending]));
  const finalQuestId = questIdForOrder(70);

  for (const spec of ENDING_SPECS) {
    const ending = endingById.get(spec.id);
    if (!ending) throw new Error(`缺少续篇结局定义：${spec.id}`);
    const endingFlag = sequelFlag(`ending-${ending.id}`);
    metrics.flagsWritten.add(endingFlag);

    campaign.events.push({
      id: spec.eventId,
      source: 'quest',
      script: spec.eventId,
      condition: {
        type: 'all',
        conditions: [{ type: 'quest', quest: finalQuestId, status: 'completed' }, spec.condition()],
      },
      place: { type: 'current' },
      questIds: [finalQuestId],
      storyQuestIds: [],
    });
    ctx.addedEvents++;

    compileScriptAndRegister(ctx, {
      scriptId: spec.eventId,
      eventId: spec.eventId,
      scenes: ending.scenes,
      epilogueCards: ending.epilogueCards,
      landingStage: { map: 'berkel-capital', x: 344, y: 312, facing: 'south' },
      finalCommands: [{ type: 'flag', flag: endingFlag, value: true }],
    });
  }
}

export function applySequelCampaign(
  campaign: Campaign,
  world: WorldIndex,
  battle: BattleCatalog,
  items: ItemCatalog,
  maps?: ReadonlyMap<string, WorldMap>,
): ApplySequelStats {
  stripExistingSequelArtifacts(campaign);
  scopeSharedBaseBossBattleEvents(campaign);
  applyPostGameWorldUnlocks(campaign);

  const orderedQuests = [...SEQUEL_QUESTS].sort((a, b) => a.order - b.order);
  assertPrerequisiteMatchesAcceptCondition(orderedQuests);
  const { groups, groupIdByQuestId } = buildSequelQuestGroups(orderedQuests);
  campaign.questGroups.push(...groups);

  const bindings = createWorldBindings(world, battle);
  const resolver = createMapPlacementResolver(world, { maps, startPoint: campaign.start });
  const occupiedByMap = seedOccupiedSpots(campaign);
  const metrics: ScriptCompileMetrics = {
    dialogueLines: 0,
    choices: 0,
    branches: 0,
    flagsWritten: new Set<string>(),
  };
  const ctx: CompileQuestContext = {
    campaign,
    world,
    bindings,
    items,
    resolver,
    groupIdByQuestId,
    occupiedByMap,
    metrics,
    addedEvents: 0,
    addedScripts: 0,
    addedEncounters: 0,
    addedPlacements: 0,
  };

  for (const quest of orderedQuests) {
    compileSingleSequelQuest(quest, ctx);
  }
  compileSequelEndings(ctx);

  const missingFlags = EXPECTED_SEQUEL_AUTHORED_FLAGS.filter(flag => !metrics.flagsWritten.has(flag));
  if (missingFlags.length) {
    throw new Error(`续篇编译缺少预期标记写入：${missingFlags.join('、')}`);
  }

  syncOwnershipIndices(campaign);

  return {
    quests: orderedQuests.length,
    questGroups: groups.length,
    events: ctx.addedEvents,
    scripts: ctx.addedScripts,
    encounters: ctx.addedEncounters,
    placements: ctx.addedPlacements,
    flagsWritten: metrics.flagsWritten.size,
    choices: metrics.choices,
    branches: metrics.branches,
    dialogueLines: metrics.dialogueLines,
  };
}
