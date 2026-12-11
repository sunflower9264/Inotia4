import assert from 'node:assert/strict';
import { captureSessionSave, prepareSavedGame } from '../../src/application/saved-game.ts';
import type { SaveWorldResult, StoryWorldViewSnapshot } from '../../src/application/world-snapshot.ts';
import type { CampaignQuest } from '../../src/domain/campaign.ts';
import { nearInteractive } from '../../src/domain/chests.ts';
import type {
  ActorDefinition,
  ChoiceOption,
  EntityPlacement,
  QuestRewardReceipt,
  QuestStatus,
  TravelDestination,
} from '../../src/domain/content.ts';
import { groundLootFor } from '../../src/domain/ground-loot.ts';
import {
  interactionCandidateRank,
  pickNearestInteractionTarget,
  resolveInteraction,
  withinInteractionRange,
} from '../../src/domain/interaction.ts';
import { overlapsFootRect, type Point } from '../../src/domain/navigation.ts';
import type { SaveGame } from '../../src/domain/save-game.ts';
import type { Session } from '../../src/domain/session.ts';
import { newStorySession } from '../../src/domain/story-class.ts';
import { StoryDirector, type StoryWorldPort } from '../../src/domain/story-director.ts';
import type { StoryEvent } from '../../src/domain/story-graph.ts';
import type { PerformanceAction } from '../../src/domain/story-performance.ts';
import { buildStoryTriggerIndex } from '../../src/domain/story-trigger-index.ts';
import { claimStoryTrigger } from '../../src/domain/story-trigger-occupancy.ts';
import { encounterSpawnId } from '../../src/domain/world-enemies.ts';
import { GameUI } from '../../src/ui/game-ui.ts';
import { questNotices, type QuestNoticeState } from '../../src/ui/quest-progress.ts';
import {
  buildCampaignIndexes,
  buildContentSourceIndexes,
  extractChoiceCondition,
  loadOfficialQuestContent,
  type QuestHarnessContent,
} from './quest-e2e-indexes.ts';
import { createQuestNavigation } from './quest-e2e-navigation.ts';
import { createStoryPresentationPorts } from './quest-e2e-stage.ts';

export { buildCampaignIndexes, loadOfficialQuestContent, type QuestHarnessContent };

export interface PopupRecord {
  kind: 'start' | 'complete';
  questId: string;
  reward?: QuestRewardReceipt;
  statusAtOpen: QuestStatus;
  deferredHeldAtOpen: boolean;
}

export interface QuestHarnessOptions {
  classId?: string;
  targetQuestId?: string;
  saved?: SaveGame<StoryWorldViewSnapshot>;
  validateStages?: boolean;
  /** 是否允许单任务闭环按条件树反推前置事件/子任务；一镜到底连贯通关设为 false，强制 100% 自然前向推进。 */
  allowRecursiveConditionSolve?: boolean;
  chooseOption?: (
    options: ChoiceOption[],
    context: { choiceKey?: string; casesMap?: Record<string, { script: string; node: string }> },
  ) => ChoiceOption | undefined;
  onPopupOpen?: (kind: 'start' | 'complete', quest: CampaignQuest, reward: QuestRewardReceipt | undefined, ui: GameUI) => void | Promise<void>;
  onStageAction?: (action: PerformanceAction) => void | Promise<void>;
}

const flushTurn = () => new Promise<void>(resolve => setImmediate(resolve));

/**
 * 纯状态机任务闭环底座：不加载 Phaser、不模拟小人寻路跑图，
 * 直接连接真实 Session + StoryDirector + GameUI + 正式存档格式存读档。
 */
export function createStoryTestRuntime(content: QuestHarnessContent, options: QuestHarnessOptions = {}) {
  const indexes = buildCampaignIndexes(content.campaign);
  const sources = buildContentSourceIndexes(content);
  const kiyanActor = content.world.actors[content.campaign.start.actor] ?? content.world.actors.kiyan!;
  const validateStages = options.validateStages ?? true;
  const allowRecursiveSolve = options.allowRecursiveConditionSolve ?? true;
  const chosenClass = options.classId
    ? content.storyClasses.classes.find(entry => entry.id === options.classId) ?? content.storyClasses.classes[0]!
    : content.storyClasses.classes[0]!;

  let session: Session;
  let triggerContacts: { regions: string[]; characters: string[]; nearEvents: string[] } = {
    regions: [],
    characters: [],
    nearEvents: [],
  };

  if (options.saved) {
    const prepared = prepareSavedGame(options.saved, {
      campaign: content.campaign,
      world: content.world,
      storyClasses: content.storyClasses,
      items: content.items,
      characterStats: content.stats,
      battleCatalog: content.battle,
      companions: content.companions,
    });
    session = prepared.session;
    if (prepared.world.triggerContacts) {
      triggerContacts = structuredClone(prepared.world.triggerContacts);
    }
  } else {
    session = newStorySession(
      content.campaign,
      content.world.actors[content.campaign.start.actor]!,
      chosenClass,
      content.items,
      content.stats,
      content.battle,
      content.companions,
    );
    session.applyStoryCommands([{ type: 'travel', destination: { ...content.campaign.start, facing: 'south' } }]);
  }

  const nav = createQuestNavigation(content, sources, session, kiyanActor, {
    enforceOneShotRegionGates: !allowRecursiveSolve,
  });
  const {
    currentMapObj,
    visibleEntities,
    reachableMapsFrom,
    pickBestReachableEntrance,
    canStaticallyWalkBetween,
    hasFormalStoryBridgeToIsland,
    reachableCellsWithDynamicObstacles,
    assertRegionReachable,
    assertEntityApproachable,
  } = nav;

  const ui = new GameUI();
  ui.setMode('game');
  ui.loaded();

  let targetQuestId = options.targetQuestId;
  const choiceQueue: string[] = [];
  let pausePopupKind: 'start' | 'complete' | 'any' | undefined;
  let pausedPopupConfirm: (() => void) | undefined;
  let pauseDialogue = false;
  let expectErrors = false;

  const log = {
    dialogues: [] as { speaker: string; text: string }[],
    popups: [] as PopupRecord[],
    instants: [] as string[],
    shopsOpened: [] as string[],
    servicesOpened: [] as string[],
    eventsCompleted: [] as string[],
    skipPhases: [] as string[],
    crossIslandTransfers: [] as { questId?: string; from: string; to: string; reason: string }[],
    errors: [] as { error: unknown; retry: () => Promise<boolean> }[],
  };

  let questStatuses = new Map<string, QuestNoticeState>();
  let questStatusVersion = -1;
  let questNoticesArmed = false;

  const syncQuestNotices = () => {
    const version = session.questBook.version;
    if (version === questStatusVersion) return;
    const { snapshot, completions, progress } = questNotices(
      questStatuses,
      session.quests,
      id => session.definition(id),
    );
    questStatuses = snapshot;
    questStatusVersion = version;
    if (!questNoticesArmed) {
      questNoticesArmed = true;
      return;
    }
    for (const msg of completions) {
      ui.showInstant(msg);
      log.instants.push(msg);
    }
    if (!completions.length && progress) {
      ui.showInstant(progress);
      log.instants.push(progress);
    }
  };
  syncQuestNotices();
  session.subscribe(() => syncQuestNotices());

  const presentation = createStoryPresentationPorts({
    content,
    session,
    validateStages,
    onStageAction: options.onStageAction,
  });

  let activeTriggerMap = session.storyWorld.currentLocation?.map ?? content.campaign.start.map;
  const occupiedRegions = new Set<string>(triggerContacts.regions);
  const occupiedCharacters = new Set<string>(triggerContacts.characters);
  const occupiedNearEvents = new Set<string>(triggerContacts.nearEvents);
  const activeChoiceEvents = new Set<string>();
  const syncTriggerContacts = () => {
    triggerContacts = {
      regions: [...occupiedRegions],
      characters: [...occupiedCharacters],
      nearEvents: [...occupiedNearEvents],
    };
  };
  const resetMapTriggerContacts = (nextMapId: string) => {
    if (activeTriggerMap !== nextMapId) {
      activeTriggerMap = nextMapId;
      occupiedRegions.clear();
      occupiedCharacters.clear();
      occupiedNearEvents.clear();
      syncTriggerContacts();
    }
  };

  let worldBaseline: { location?: TravelDestination } = {};
  const worldPort: StoryWorldPort = {
    capture: () => ({ location: session.storyWorld.currentLocation ? { ...session.storyWorld.currentLocation } : undefined }),
    restore: async snapshot => {
      worldBaseline = (snapshot as typeof worldBaseline) ?? {};
      if (worldBaseline.location) {
        resetMapTriggerContacts(worldBaseline.location.map);
        session.storyWorld.apply({ kind: 'travel', destination: worldBaseline.location });
      }
    },
    project: async () => {
      const loc = session.storyWorld.currentLocation;
      if (loc && content.maps.has(loc.map)) {
        resetMapTriggerContacts(loc.map);
        const m = content.maps.get(loc.map)!;
        session.enterMap(m.id, m.questItemSpawns ?? [], m, m.enemySpawns);
      }
    },
    checkpoint: () => {},
  };

  const pickOptionForGoal = (optionsList: ChoiceOption[]): ChoiceOption => {
    while (choiceQueue.length > 0) {
      const queued = choiceQueue.shift()!;
      const hit = optionsList.find(o => o.value === queued);
      if (hit) return hit;
    }
    const runs = director.runtime.snapshot().runs;
    let choiceKey: string | undefined;
    let casesMap: Record<string, { script: string; node: string }> | undefined;
    for (const run of runs) {
      const script = content.campaign.scripts[run.cursor.script];
      const node = script?.nodes.find(n => n.id === run.cursor.node);
      if (node?.exit.type === 'choice') {
        choiceKey = node.exit.choice;
        casesMap = node.exit.cases;
        break;
      }
    }
    if (options.chooseOption) {
      const custom = options.chooseOption(optionsList, { choiceKey, casesMap });
      if (custom && optionsList.includes(custom)) return custom;
    }
    if (!choiceKey) return optionsList[0]!;

    let best = optionsList[0]!;
    let bestScore = -Infinity;
    for (const opt of optionsList) {
      let score = 0;
      const cEvents = indexes.choiceEvents.get(`${choiceKey}=${opt.value}`) ?? [];
      const cmds = cEvents.flatMap(ev => indexes.scriptQuestCommands.get(ev.script) ?? []);
      if (casesMap?.[opt.value]) {
        const targetNode = content.campaign.scripts[casesMap[opt.value]!.script]?.nodes.find(
          n => n.id === casesMap[opt.value]!.node,
        );
        for (const cmd of targetNode?.commands ?? []) {
          if (cmd.type === 'quest') cmds.push(cmd.command);
        }
      }
      for (const qc of cmds) {
        if ('quest' in qc && targetQuestId && qc.quest === targetQuestId) {
          if (qc.type === 'accept') {
            const targetStatus = session.status(targetQuestId);
            if (targetStatus === 'completed') {
              score -= 1000;
            } else if (targetStatus === 'available' || targetStatus === 'locked') {
              score += 1000;
            }
          } else if (qc.type === 'script-ready') {
            score += 1000;
          } else if (qc.type === 'complete' || qc.type === 'script-complete') {
            score += 1000;
          }
        } else if ('quest' in qc) {
          if ((qc.type === 'complete' || qc.type === 'script-complete') && ['active', 'ready'].includes(session.status(qc.quest))) {
            score += 200;
          }
          if (qc.type === 'accept' && session.status(qc.quest) === 'available') {
            score += 150;
          }
        }
      }
      for (const ev of cEvents) {
        if (!ev.repeat) score += 80;
        if (indexes.scriptHasTrap.get(ev.script)) score -= 500;
      }
      if (cEvents.length === 0 && cmds.length === 0) score -= 20;
      if (score > bestScore) {
        bestScore = score;
        best = opt;
      }
    }
    return best;
  };

  let handlingUi = false;
  let seenDialogueObj: unknown;
  let seenChoicesObj: unknown;
  let seenQuestObj: unknown;

  const pumpUi = () => {
    if (handlingUi) return;
    handlingUi = true;
    queueMicrotask(async () => {
      try {
        if (ui.dialogueLine && ui.dialogueState && ui.dialogueState !== seenDialogueObj) {
          seenDialogueObj = ui.dialogueState;
          log.dialogues.push({ speaker: ui.dialogueLine.speaker, text: ui.dialogueLine.text });
        }
        if (!pauseDialogue && ui.pending !== null) {
          while (ui.pending !== null && !pauseDialogue) ui.advance();
        }
        if (ui.choices && ui.choices !== seenChoicesObj) {
          seenChoicesObj = ui.choices;
          const currentChoices = ui.choices;
          const picked = pickOptionForGoal(currentChoices.options);
          currentChoices.choose(picked);
        }
        if (ui.quest && ui.quest !== seenQuestObj) {
          seenQuestObj = ui.quest;
          const currentPopup = ui.quest;
          const qid = currentPopup.definition.id;
          assert.notEqual(currentPopup.definition.journal, false, `日志外任务 ${qid} 不应弹出任务窗口`);
          const record: PopupRecord = {
            kind: currentPopup.kind,
            questId: qid,
            reward: currentPopup.reward,
            statusAtOpen: session.status(qid),
            deferredHeldAtOpen: director.runtime.busy === false && log.eventsCompleted.length >= 0,
          };
          log.popups.push(record);
          let popupHookError: unknown;
          try {
            await options.onPopupOpen?.(currentPopup.kind, currentPopup.definition, currentPopup.reward, ui);
          } catch (hookErr) {
            popupHookError = hookErr;
            log.errors.push({ error: hookErr, retry: () => director.retry() });
          }
          if (!popupHookError && (pausePopupKind === 'any' || pausePopupKind === currentPopup.kind)) {
            pausedPopupConfirm = () => {
              pausedPopupConfirm = undefined;
              pausePopupKind = undefined;
              currentPopup.confirm();
            };
          } else {
            currentPopup.confirm();
          }
        }
      } catch (err) {
        log.errors.push({ error: err, retry: () => director.retry() });
      } finally {
        handlingUi = false;
        if ((!pauseDialogue && ui.pending !== null) || (ui.choices && ui.choices !== seenChoicesObj) || (ui.quest && ui.quest !== seenQuestObj)) {
          pumpUi();
        }
      }
    });
  };

  ui.view = {
    sync() {
      pumpUi();
    },
    renderText() {},
    paginate(_ui, text) {
      return [{ text, end: text.length }];
    },
    async portrait() {},
  };

  const director = new StoryDirector(
    content.campaign,
    session,
    ui,
    locked => ui.lock(locked, 'story'),
    presentation,
    worldPort,
  );
  director.onEventCompleted = id => log.eventsCompleted.push(id);
  director.onSkipProgress = phase => log.skipPhases.push(phase);
  director.onError = (error, retry) => {
    log.errors.push({ error, retry });
    const message = error instanceof Error ? error.message : String(error);
    ui.error(message, () => {
      void retry();
    });
  };

  const loc0 = session.storyWorld.currentLocation;
  if (loc0 && content.maps.has(loc0.map)) {
    const m0 = content.maps.get(loc0.map)!;
    session.enterMap(m0.id, m0.questItemSpawns ?? [], m0, m0.enemySpawns);
  }

  const settle = async (): Promise<void> => {
    for (let micro = 0; micro < 12; micro++) {
      pumpUi();
      await Promise.resolve();
      if (!expectErrors && log.errors.length > 0) {
        throw log.errors[0]!.error;
      }
      if (pausedPopupConfirm || pauseDialogue) return;
      if (!handlingUi && !director.busy && !ui.pending && !ui.choices && !ui.quest) {
        await Promise.resolve();
        if (!handlingUi && !director.busy && !ui.pending && !ui.choices && !ui.quest) {
          if (!expectErrors && log.errors.length > 0) throw log.errors[0]!.error;
          return;
        }
      }
    }
    for (let step = 0; step < 600; step++) {
      pumpUi();
      await flushTurn();
      if (!expectErrors && log.errors.length > 0) {
        throw log.errors[0]!.error;
      }
      if (pausedPopupConfirm || pauseDialogue) return;
      if (!handlingUi && !director.busy && !ui.pending && !ui.choices && !ui.quest) {
        await flushTurn();
        if (!handlingUi && !director.busy && !ui.pending && !ui.choices && !ui.quest) {
          if (!expectErrors && log.errors.length > 0) throw log.errors[0]!.error;
          return;
        }
      }
    }
    throw new Error(`任务闭环在限定调度轮次内未静止（目标任务：${targetQuestId ?? '无'}）`);
  };

  const travelToMapEntrance = (mapId: string, targetHint?: Point) => {
    const curMap = session.storyWorld.currentLocation?.map;
    if (curMap === mapId && !targetHint) return;
    if (curMap === mapId && targetHint) {
      const curCells = reachableCellsWithDynamicObstacles(mapId).cells;
      if (curCells.some(pt => Math.hypot(pt.x - targetHint.x, pt.y - targetHint.y) <= 48)) return;
      const alt = pickBestReachableEntrance(mapId, curMap, targetHint);
      if (alt) {
        session.applyStoryCommands([{ type: 'travel', destination: { map: mapId, x: alt.x, y: alt.y, facing: 'south' } }]);
      }
      return;
    }
    const map = content.maps.get(mapId);
    assert.ok(map, `切换目标地图不存在：${mapId}`);
    if (curMap) {
      assert.equal(
        reachableMapsFrom(curMap).has(mapId),
        true,
        `禁止穿墙换图：从 ${curMap} 沿当前已开启且未被动态路障封锁的出口无法到达 ${mapId}`,
      );
    }
    const entrance =
      (curMap ? pickBestReachableEntrance(mapId, curMap, targetHint) : undefined) ??
      sources.upstreamIncomingExits.get(mapId)?.[0]?.point ??
      sources.mapEntrances.get(mapId)?.[0];
    const destX = entrance?.x ?? 64;
    const destY = entrance?.y ?? 64;
    resetMapTriggerContacts(mapId);
    session.applyStoryCommands([{ type: 'travel', destination: { map: mapId, x: destX, y: destY, facing: 'south' } }]);
    session.enterMap(map.id, map.questItemSpawns ?? [], map, map.enemySpawns);
    if (!director.busy) {
      void director.enterMap(map.id);
    }
  };

  const crossIslandToMap = (mapId: string, reason: string) => {
    const curMap = session.storyWorld.currentLocation?.map;
    if (!curMap || curMap === mapId || reachableMapsFrom(curMap).has(mapId)) {
      travelToMapEntrance(mapId);
      return;
    }
    const map = content.maps.get(mapId);
    assert.ok(map, `跨岛目标地图不存在：${mapId}`);
    assert.equal(
      canStaticallyWalkBetween(curMap, mapId),
      false,
      `同岛出口被锁死，严禁当作跨岛任务穿墙：${curMap} -> ${mapId}（原因：${reason}）`,
    );
    assert.equal(
      hasFormalStoryBridgeToIsland(mapId),
      true,
      `目标地图 ${mapId} 所在岛屿没有任何正式剧情切图桥接，严禁跨岛（来自 ${curMap}，原因：${reason}）`,
    );
    log.crossIslandTransfers.push({ questId: targetQuestId, from: curMap, to: mapId, reason });
    const entrance = sources.mapEntrances.get(mapId)?.[0];
    const destX = entrance?.x ?? 64;
    const destY = entrance?.y ?? 64;
    resetMapTriggerContacts(mapId);
    session.applyStoryCommands([{ type: 'travel', destination: { map: mapId, x: destX, y: destY, facing: 'south' } }]);
    session.enterMap(map.id, map.questItemSpawns ?? [], map, map.enemySpawns);
    if (!director.busy) {
      void director.enterMap(map.id);
    }
  };

  const placeAtDestination = (destination: TravelDestination) => {
    const map = content.maps.get(destination.map);
    assert.ok(map, `任务起点落点地图不存在：${destination.map}`);
    resetMapTriggerContacts(destination.map);
    let destX = destination.x;
    let destY = destination.y;
    const entranceSeeds = [
      ...(sources.upstreamIncomingExits.get(destination.map)?.map(e => e.point) ?? []),
      ...(sources.mapEntrances.get(destination.map) ?? []),
    ];
    if (entranceSeeds.length > 0) {
      const corridorCells = reachableCellsWithDynamicObstacles(destination.map, { extraStarts: entranceSeeds }).cells;
      const standsInCorridor = corridorCells.some(pt => Math.hypot(pt.x - destX, pt.y - destY) <= 12);
      if (!standsInCorridor) {
        let bestCell: Point | undefined;
        let bestDist = Infinity;
        for (const pt of corridorCells) {
          const d = Math.hypot(pt.x - destX, pt.y - destY);
          if (d <= 36 && d < bestDist) {
            bestDist = d;
            bestCell = pt;
          }
        }
        if (bestCell) {
          destX = bestCell.x;
          destY = bestCell.y;
        }
      }
    }
    session.applyStoryCommands([
      {
        type: 'travel',
        destination: {
          map: destination.map,
          x: destX,
          y: destY,
          facing: destination.facing ?? 'south',
        },
      },
    ]);
    session.enterMap(map.id, map.questItemSpawns ?? [], map, map.enemySpawns);
  };

  let cachedEntitiesRev = -1;
  let cachedStoryEntities: ReturnType<typeof session.storyWorld.captureState>['entities'] = [];
  const currentStoryEntities = () => {
    const rev = session.storyWorld.revision;
    if (rev !== cachedEntitiesRev) {
      cachedEntitiesRev = rev;
      cachedStoryEntities = session.storyWorld.captureState().entities;
    }
    return cachedStoryEntities;
  };

  const tryLocateVisibleEntity = (
    actorOrCharId: string,
    characterId?: string,
    preferredMaps: readonly string[] = [],
  ): { mapId: string; entity: EntityPlacement; actor: ActorDefinition } | undefined => {
    const currentId = session.storyWorld.currentLocation?.map ?? content.campaign.start.map;
    const candidateMaps: string[] = [];
    const addCand = (mid: string | undefined) => {
      if (mid && content.maps.has(mid) && !candidateMaps.includes(mid)) candidateMaps.push(mid);
    };
    addCand(currentId);
    for (const mid of preferredMaps) addCand(mid);
    for (const st of currentStoryEntities()) {
      if (st.map && !st.removed && ((characterId && st.characterId === characterId) || st.actor === actorOrCharId || st.characterId === actorOrCharId || st.id === actorOrCharId)) {
        addCand(st.map);
      }
    }
    if (characterId) {
      for (const mid of sources.mapsByChar.get(characterId) ?? []) addCand(mid);
    }
    for (const mid of sources.mapsByActor.get(actorOrCharId) ?? []) addCand(mid);
    for (const mid of sources.mapsByChar.get(actorOrCharId) ?? []) addCand(mid);

    const reachable = reachableMapsFrom();
    const searchWith = (pred: (e: EntityPlacement) => boolean): { mapId: string; entity: EntityPlacement; actor: ActorDefinition } | undefined => {
      const reachableCands = candidateMaps.filter(mid => mid === currentId || reachable.has(mid));
      for (const mid of reachableCands) {
        const needsEntryPlace =
          mid !== session.storyWorld.currentLocation?.map &&
          (content.campaign.mapEntryPlacements ?? []).some(
            p => p.map === mid && pred(p) && session.evaluateCondition(p.condition),
          );
        if (needsEntryPlace) travelToMapEntrance(mid);
        const hit = visibleEntities(mid).find(pred);
        if (hit) {
          const actor = content.world.actors[hit.actor];
          assert.ok(actor, `可见实体角色定义缺失：${hit.actor}`);
          return { mapId: mid, entity: hit, actor };
        }
      }
      return undefined;
    };

    if (characterId) {
      return searchWith(e => e.characterId === characterId);
    }
    return searchWith(
      e => e.actor === actorOrCharId || e.characterId === actorOrCharId || e.id === actorOrCharId || e.objective === actorOrCharId,
    );
  };

  const locateEntity = (
    actorOrCharId: string,
    characterId?: string,
    preferredMaps: readonly string[] = [],
  ): { mapId: string; entity: EntityPlacement; actor: ActorDefinition } => {
    const found = tryLocateVisibleEntity(actorOrCharId, characterId, preferredMaps);
    assert.ok(
      found,
      `在真实可见实体投影 visibleEntities 中找不到目标角色：actor=${actorOrCharId} characterId=${characterId ?? '无'} currentMap=${session.storyWorld.currentLocation?.map ?? '无'} preferredMaps=[${preferredMaps.join(',')}]`,
    );
    return found;
  };

  let onBeforeDirectorInteract: (() => void) | undefined;

  const selectInteractionTargetAt = (mapId: string, pos: Point) => {
    const candidates = visibleEntities(mapId).map(ent => ({
      entity: ent,
      actor: content.world.actors[ent.actor]!,
      container: { x: ent.x, y: ent.y, visible: true },
    }));
    return pickNearestInteractionTarget(pos, candidates, session, {
      mapId,
      hasShop: actorId => content.shopActors?.has(actorId) ?? false,
      isUnavailable: candidate =>
        (!!candidate.actor.chest &&
          session.chests.isOpened(mapId, candidate.entity.id, session.isOneTimeChest(mapId, candidate.entity.id))) ||
        (candidate.actor.service === 'legendary-sword' && session.legendaryWeapons.isPulled(mapId, candidate.entity.id)) ||
        !!(candidate.entity.spring && session.springs.isEmpty(mapId, candidate.entity.id)),
    });
  };

  const resolveEntityAction = (curEntity: EntityPlacement, actor: ActorDefinition, targetMap: string) => {
    const chest = !!actor.chest;
    const spring = !!curEntity.spring;
    const service = actor.service;
    const hasShop = content.shopActors?.has(curEntity.actor) ?? false;
    const shop = !chest && !spring && !service ? hasShop : false;
    const questInSlot = session.npcQuestSlot(curEntity.actor, curEntity.characterId, curEntity.id);
    const takesQuestSlot =
      session.canInteract(curEntity.objective ?? curEntity.actor, curEntity.id, curEntity.characterId) ||
      (!!questInSlot && ['available', 'ready'].includes(session.status(questInSlot.id))) ||
      !!session.hasNearEvent?.(curEntity, targetMap);
    const questSlot = Boolean(!chest && !spring && (service || (shop && !curEntity.objective)) && takesQuestSlot);
    return resolveInteraction({
      chest,
      spring,
      service,
      objective: !!curEntity.objective && session.canInteract(curEntity.objective, curEntity.id),
      questSlot,
      shop,
    });
  };

  const interactWithEntity = async (
    entity: EntityPlacement,
    mapId?: string,
    _visitedQuests = new Set<string>(),
  ): Promise<string> => {
    const targetMap = mapId ?? currentMapObj().id;
    travelToMapEntrance(targetMap);
    await settle();
    assert.ok(
      visibleEntities(targetMap).some(e => e.id === entity.id),
      `交互实体 ${entity.actor}(${entity.id}) 在地图 ${targetMap} 当前不可见`,
    );
    assertEntityApproachable(targetMap, entity, `interact:${entity.actor}(${entity.characterId ?? entity.id})`);
    const curEntity = visibleEntities(targetMap).find(e => e.id === entity.id) ?? entity;
    const actor = content.world.actors[curEntity.actor];
    assert.ok(actor, `角色定义缺失：${curEntity.actor}`);
    const hasShop = content.shopActors?.has(curEntity.actor) ?? false;
    const candidateRank = interactionCandidateRank(curEntity, actor, session, hasShop, targetMap);
    assert.notEqual(
      candidateRank,
      null,
      `交互实体 ${curEntity.actor}(${curEntity.characterId ?? curEntity.id}) 在地图 ${targetMap} 当前无任何正式交互资格（interactionCandidateRank=null）`,
    );
    const { cells } = reachableCellsWithDynamicObstacles(targetMap);
    const inRangeCells = cells.filter(pt => withinInteractionRange(pt, curEntity, actor, !!curEntity.flip, hasShop));
    const standPos = inRangeCells.find(pt => selectInteractionTargetAt(targetMap, pt)?.entity.id === curEntity.id);
    if (!standPos) {
      const winners = [
        ...new Set(
          inRangeCells.map(pt => {
            const w = selectInteractionTargetAt(targetMap, pt);
            return w ? `${w.entity.actor}(${w.entity.characterId ?? w.entity.id})` : 'null';
          }),
        ),
      ];
      assert.fail(
        `交互实体 ${curEntity.actor}(${curEntity.characterId ?? curEntity.id}) 在地图 ${targetMap} 的全部可达交互格均被其他高优先级对象抢占（实际选中=[${winners.join(', ')}]）`,
      );
    }
    session.storyWorld.apply({
      kind: 'travel',
      destination: {
        map: targetMap,
        x: standPos.x,
        y: standPos.y,
        facing: session.storyWorld.currentLocation?.facing ?? 'south',
      },
    });
    const action = resolveEntityAction(curEntity, actor, targetMap);
    if (action.kind === 'shop') {
      log.shopsOpened.push(curEntity.actor);
      return 'shop';
    }
    if (action.kind !== 'story') {
      log.servicesOpened.push(`${action.kind}:${curEntity.actor}`);
      return action.kind;
    }
    onBeforeDirectorInteract?.();
    await director.interact(curEntity, actor);
    await settle();
    return 'story';
  };

  const interactByIdentity = async (
    actorOrCharId: string,
    characterId?: string,
    preferredMaps: readonly string[] = [],
    visitedQuests = new Set<string>(),
  ): Promise<string> => {
    const found = tryLocateVisibleEntity(actorOrCharId, characterId, preferredMaps);
    if (found) return interactWithEntity(found.entity, found.mapId, visitedQuests);
    const candidateMaps = [
      ...new Set([
        ...preferredMaps,
        ...(characterId ? sources.mapsByChar.get(characterId) ?? [] : []),
        ...(sources.mapsByActor.get(actorOrCharId) ?? []),
        ...(sources.mapsByChar.get(actorOrCharId) ?? []),
      ]),
    ];
    for (const mapId of candidateMaps) {
      if (mapId === session.storyWorld.currentLocation?.map || !reachableMapsFrom().has(mapId)) continue;
      travelToMapEntrance(mapId);
      await settle();
      const located = tryLocateVisibleEntity(actorOrCharId, characterId, [mapId]);
      if (located) return interactWithEntity(located.entity, located.mapId, visitedQuests);
    }
    const located = locateEntity(actorOrCharId, characterId, preferredMaps);
    return interactWithEntity(located.entity, located.mapId, visitedQuests);
  };

  /** 测试用胜负结算：真实结算遭遇内每个敌人并收取敌人脚下的掉落，然后把遭遇判胜。 */
  const winActiveEncounters = async (): Promise<void> => {
    for (const encounter of [...session.storyWorld.activeEncounters]) {
      travelToMapEntrance(encounter.map);
      const map = currentMapObj();
      for (const spawn of encounter.spawns) {
        const enemy = content.battle.enemies.find(entry => entry.id === spawn.enemyId);
        if (!enemy) continue;
        const key = encounterSpawnId(encounter.id, spawn.id);
        const source = { id: key, enemyId: spawn.enemyId, x: spawn.x, y: spawn.y, respawn: false as const };
        const result = session.settleEnemyDefeat({
          key,
          spawn: source,
          enemy,
          map: map.id,
          x: spawn.x,
          y: spawn.y,
          lootLevel: map.lootLevel ?? 1,
          enemyLevel: enemy.level ?? 1,
          elite: false,
          earnsExperience: true,
          pressureMode: false,
          drops: content.drops,
          stats: content.stats,
          random: () => 0,
          landing: (x, y) => ({ x, y }),
        });
        result?.notify();
        const picked = groundLootFor(session).collectNearby(map.id, spawn.x, spawn.y, reward => {
          if (reward.kind === 'money') {
            session.gainMoney(reward.amount);
            return true;
          }
          return reward.instance ? Boolean(session.bag.receiveDrop(reward.instance)) : Boolean(session.bag.add(reward.item, reward.quantity));
        });
        if (picked.length) session.questItemGenerators.collected(picked.map(drop => drop.id), session.combatTick);
      }
      await director.encounterResult(encounter.id, 'won', `test:${encounter.id}:won`);
      await settle();
    }
  };

  const placesToMaps = (place: StoryEvent['place']): string[] => {
    if (!place) return [];
    if (place.type === 'fixed') return [place.map];
    if (place.type === 'alternatives') return place.spots.map(s => s.map);
    return [];
  };

  const buildMapTriggerContext = (mapId: string) => {
    const characters = visibleEntities(mapId).map(entity => ({
      entity,
      actor: content.world.actors[entity.actor]!,
      container: { x: entity.x, y: entity.y, visible: true },
    }));
    const triggerIndex = buildStoryTriggerIndex(content.campaign, mapId, characters);
    const availability = (ev: StoryEvent) => {
      if (!director.allowsAutomaticEvent(ev) || (ev.condition && !session.evaluateCondition(ev.condition))) return undefined;
      return director.runtime.eventStatus(ev.id);
    };
    return { triggerIndex, availability };
  };

  const releaseTriggerContactsAt = (mapId: string, pos: Point) => {
    resetMapTriggerContacts(mapId);
    const { triggerIndex } = buildMapTriggerContext(mapId);
    for (const ev of triggerIndex.regionEvents) {
      if (!ev.region || !overlapsFootRect(pos, ev.region)) {
        occupiedRegions.delete(ev.id);
      }
    }
    const touching = ({ character }: (typeof triggerIndex.nearCharacters)[number]) =>
      character.container.visible && nearInteractive(pos, character.container, character.actor.collision, !!character.entity.flip);
    for (const group of triggerIndex.nearCharacters) {
      if (!touching(group)) {
        occupiedCharacters.delete(group.id);
      }
    }
    for (const id of [...occupiedNearEvents]) {
      if (!triggerIndex.nearCharacters.some(group => group.events.some(ev => ev.id === id) && touching(group))) {
        occupiedNearEvents.delete(id);
      }
    }
    syncTriggerContacts();
  };

  const stepWorldTriggersAt = async (
    mapId: string,
    pos: Point,
  ): Promise<{ kind: 'region' | 'near'; eventId: string; played: boolean } | null> => {
    resetMapTriggerContacts(mapId);
    session.storyWorld.apply({
      kind: 'travel',
      destination: {
        map: mapId,
        x: pos.x,
        y: pos.y,
        facing: session.storyWorld.currentLocation?.facing ?? 'south',
      },
    });
    const { triggerIndex, availability } = buildMapTriggerContext(mapId);
    const region = claimStoryTrigger(
      triggerIndex.regionEvents,
      occupiedRegions,
      ev => !!ev.region && overlapsFootRect(pos, ev.region),
      ev => {
        const status = availability(ev);
        return status === 'idle' || (status === 'completed' && ev.repeat) ? status : false;
      },
      status => status === 'idle',
    );
    syncTriggerContacts();

    if (region) {
      const played = await director.enterRegion(region.event.id, region.event.map!);
      if (!played) {
        occupiedRegions.delete(region.event.id);
        syncTriggerContacts();
      }
      await settle();
      return { kind: 'region', eventId: region.event.id, played };
    }
    return null;
  };

  const fireStoryEvent = async (event: StoryEvent, visitedQuests = new Set<string>()): Promise<boolean> => {
    const spotMaps = placesToMaps(event.place);
    const candMaps = [...new Set([event.map, ...spotMaps].filter((m): m is string => !!m))];
    const spot =
      event.place?.type === 'fixed'
        ? event.place
        : event.place?.type === 'alternatives'
          ? event.place.spots[0]
          : undefined;
    const mapId = event.map ?? spot?.map ?? session.storyWorld.currentLocation?.map ?? content.campaign.start.map;

    const moveToEventMap = async (destMapId: string) => {
      const curMap = session.storyWorld.currentLocation?.map;
      if (!curMap || curMap === destMapId || reachableMapsFrom(curMap).has(destMapId)) {
        travelToMapEntrance(destMapId);
      } else if (!canStaticallyWalkBetween(curMap, destMapId)) {
        crossIslandToMap(destMapId, `event:${event.id}`);
      } else {
        travelToMapEntrance(destMapId);
      }
    };

    let fired = false;
    switch (event.source) {
      case 'start':
        await moveToEventMap(mapId);
        await settle();
        fired = await director.start();
        break;
      case 'region': {
        assert.ok(event.map && event.region, `区域事件 ${event.id} 缺少 map 或 region`);
        await moveToEventMap(event.map);
        await settle();
        if (!event.repeat && director.runtime.eventStatus(event.id) === 'completed') {
          fired = true;
          break;
        }
        assertRegionReachable(event.map, event.region, `event:${event.id}`);

        for (let attempt = 0; attempt < 6; attempt++) {
          if (session.storyWorld.currentLocation?.map !== event.map) {
            await moveToEventMap(event.map);
            await settle();
          }
          if (!event.repeat && director.runtime.eventStatus(event.id) === 'completed') {
            fired = true;
            break;
          }
          const { cells } = reachableCellsWithDynamicObstacles(event.map);
          const { triggerIndex, availability } = buildMapTriggerContext(event.map);
          const inTargetCells = cells.filter(pt => overlapsFootRect(pt, event.region!));
          assert.ok(inTargetCells.length > 0, `区域事件 ${event.id} 在地图 ${event.map} 无可达触发格`);
          const cleanPos =
            inTargetCells.find(
              pt =>
                !triggerIndex.regionEvents.some(
                  other =>
                    other.id !== event.id &&
                    !!other.region &&
                    overlapsFootRect(pt, other.region) &&
                    availability(other) !== undefined,
                ),
            ) ?? inTargetCells[0]!;
          if (occupiedRegions.has(event.id)) {
            const outsideCell = cells.find(pt => !overlapsFootRect(pt, event.region!));
            if (outsideCell) releaseTriggerContactsAt(event.map, outsideCell);
          }
          const stepped = await stepWorldTriggersAt(event.map, cleanPos);
          await settle();
          if (stepped?.kind === 'region' && stepped.eventId === event.id) {
            fired = stepped.played;
            break;
          }
          if (!stepped) {
            const eligibleNow =
              director.allowsAutomaticEvent(event) &&
              (!event.condition || session.evaluateCondition(event.condition)) &&
              (event.repeat || director.runtime.eventStatus(event.id) === 'idle');
            if (!eligibleNow) {
              fired = false;
              break;
            }
            assert.fail(`正式地图触发索引在 ${event.map}@(${cleanPos.x},${cleanPos.y}) 未选中区域事件 ${event.id}`);
          }
        }
        break;
      }
      case 'map-entry': {
        const completedBefore = log.eventsCompleted.length;
        await moveToEventMap(mapId);
        await settle();
        if (
          log.eventsCompleted.slice(completedBefore).includes(event.id) ||
          (!event.repeat && director.runtime.eventStatus(event.id) === 'completed')
        ) {
          fired = true;
        } else {
          fired = await director.enterMap(event.key ?? mapId);
        }
        break;
      }
      case 'near': {
        assert.ok(event.near || event.entity, `近身事件 ${event.id} 缺少 near/entity 标识`);
        if (event.nearCharacterId) {
          if (!event.repeat && director.runtime.eventStatus(event.id) === 'completed') {
            fired = true;
            break;
          }
          if (event.repeat && !tryLocateVisibleEntity(event.entity ?? event.near!, event.entity ? undefined : event.nearCharacterId, candMaps)) {
            fired = false;
            break;
          }
        }
        const located = event.entity
          ? locateEntity(event.entity, undefined, candMaps)
          : locateEntity(event.near!, event.nearCharacterId, candMaps);
        travelToMapEntrance(located.mapId);
        await settle();
        if (!event.repeat && director.runtime.eventStatus(event.id) === 'completed') {
          fired = true;
          break;
        }
        assertEntityApproachable(located.mapId, located.entity, `near:${event.id}`);

        for (let attempt = 0; attempt < 6; attempt++) {
          if (session.storyWorld.currentLocation?.map !== located.mapId) {
            travelToMapEntrance(located.mapId);
            await settle();
          }
          if (!event.repeat && director.runtime.eventStatus(event.id) === 'completed') {
            fired = true;
            break;
          }
          const curTarget =
            visibleEntities(located.mapId).find(e => e.id === located.entity.id) ??
            (event.entity
              ? locateEntity(event.entity, undefined, [located.mapId]).entity
              : locateEntity(event.near!, event.nearCharacterId, [located.mapId]).entity);
          const curActor = content.world.actors[curTarget.actor]!;
          const { cells } = reachableCellsWithDynamicObstacles(located.mapId);
          const { triggerIndex, availability } = buildMapTriggerContext(located.mapId);
          const nearCells = cells.filter(pt => nearInteractive(pt, curTarget, curActor.collision, !!curTarget.flip));
          assert.ok(nearCells.length > 0, `近身事件 ${event.id} 目标 ${curTarget.actor}(${curTarget.id}) 在 ${located.mapId} 无可达贴身格`);
          const cleanPos =
            nearCells.find(
              pt =>
                !triggerIndex.regionEvents.some(
                  reg => !!reg.region && overlapsFootRect(pt, reg.region) && availability(reg) !== undefined,
                ) &&
                !triggerIndex.nearCharacters.some(
                  grp =>
                    grp.id !== curTarget.id &&
                    nearInteractive(pt, grp.character.container, grp.character.actor.collision, !!grp.character.entity.flip) &&
                    grp.events.some(ev => availability(ev) !== undefined),
                ),
            ) ??
            nearCells.find(
              pt =>
                !triggerIndex.regionEvents.some(
                  reg => !!reg.region && overlapsFootRect(pt, reg.region) && availability(reg) !== undefined,
                ),
            ) ??
            nearCells[0]!;
          const stepped = await stepWorldTriggersAt(located.mapId, cleanPos);
          await settle();
          if (stepped) {
            continue;
          }
          const eligibleNow =
            director.allowsAutomaticEvent(event) &&
            (!event.condition || session.evaluateCondition(event.condition)) &&
            (event.repeat || director.runtime.eventStatus(event.id) === 'idle');
          if (!eligibleNow) {
            fired = false;
            break;
          }
          assert.equal(
            session.nearEvent(curTarget, located.mapId)?.id,
            event.id,
            `近身事件 ${event.id} 在 ${located.mapId}@(${cleanPos.x},${cleanPos.y}) 应由 session.nearEvent 命中目标 ${curTarget.actor}(${curTarget.id})`,
          );
          const nearAction = resolveEntityAction(curTarget, curActor, located.mapId);
          assert.equal(
            nearAction.kind,
            'story',
            `近身事件 ${event.id} 目标 ${curTarget.actor}(${curTarget.id}) 的交互被 ${nearAction.kind} 劫持`,
          );
          fired = await director.interact(curTarget, curActor);
          await settle();
          await settle();
          if (fired) break;
        }
        break;
      }
      case 'interaction': {
        const located = locateEntity(event.key ?? '', undefined, candMaps);
        travelToMapEntrance(located.mapId);
        assertEntityApproachable(located.mapId, located.entity, `interaction:${event.id}`);
        fired = await director.interact(located.entity, located.actor);
        break;
      }
      case 'battle': {
        const key = event.key ?? '';
        assert.ok(
          !key.startsWith('health-below-30:') && !key.startsWith('defeat:'),
          `干净测试运行时要求直接使用 director/session 推进战斗事件：${event.id}`,
        );
        travelToMapEntrance(mapId);
        fired = await director.notify('battle', key, mapId);
        break;
      }
      case 'choice': {
        const choiceCond = extractChoiceCondition(event.condition);
        const choiceKey = event.key ?? choiceCond?.choice;
        const choiceVal = choiceCond?.value;
        const parents = choiceKey
          ? (sources.choiceParentEvents.get(choiceKey) ?? []).filter(
              pe => pe.id !== event.id && (pe.repeat || director.runtime.eventStatus(pe.id) !== 'completed'),
            )
          : [];
        const parent =
          parents.find(pe => !pe.condition || session.evaluateCondition(pe.condition)) ?? parents[0];
        if (parent && choiceVal && !activeChoiceEvents.has(event.id) && (!event.condition || !session.evaluateCondition(event.condition))) {
          activeChoiceEvents.add(event.id);
          try {
            if (parent.condition && !session.evaluateCondition(parent.condition)) {
              fired = false;
            } else {
              choiceQueue.push(choiceVal);
              fired = await fireStoryEvent(parent, visitedQuests);
            }
          } finally {
            activeChoiceEvents.delete(event.id);
          }
        } else {
          travelToMapEntrance(mapId);
          fired = await director.notify('choice', event.key, mapId);
        }
        break;
      }
      case 'quest':
      case 'inventory':
      case 'event':
        travelToMapEntrance(mapId);
        fired = await director.notify(event.source, event.key, mapId);
        break;
    }
    await settle();
    return fired;
  };

  const saveGame = (): SaveGame<StoryWorldViewSnapshot> => {
    const loc = session.storyWorld.currentLocation ?? { ...content.campaign.start, facing: 'south' as const };
    const map = content.maps.get(loc.map)!;
    const portraits = Object.fromEntries(
      Object.keys(content.world.portraits).map(k => [k, { image: content.world.portraits[k]!.file, partyIcon: '' }]),
    );
    portraits.kiyan ??= { image: 'assets/portraits/kiyan.png', partyIcon: '' };
    const res = captureSessionSave(session, content.world, {
      storyClasses: content.storyClasses,
      menuPanels: {
        character: {
          portraits,
          classPortraits: {},
          combatLabels: [],
          labels: { statPoints: '', skillPoints: '', health: '', mana: '', experience: '' },
        },
      },
      captureSaveWorld: (): SaveWorldResult => ({
        ok: true,
        map: { id: map.id, name: map.name },
        world: {
          location: { ...loc },
          generatedEntities: [],
          triggerContacts: structuredClone(triggerContacts),
        },
      }),
    });
    assert.equal(res.ok, true, '正式存档写出失败');
    if (!res.ok) throw new Error('正式存档写出失败');
    return JSON.parse(JSON.stringify(res.record)) as SaveGame<StoryWorldViewSnapshot>;
  };

  const roundtripSaveLoad = (nextOptions: Omit<QuestHarnessOptions, 'saved'> = {}) => {
    const record = saveGame();
    return {
      record,
      restored: createStoryTestRuntime(content, {
        validateStages,
        allowRecursiveConditionSolve: allowRecursiveSolve,
        chooseOption: options.chooseOption,
        ...nextOptions,
        classId: chosenClass.id,
        saved: record,
      }),
    };
  };

  return {
    content,
    indexes,
    sources,
    session,
    director,
    ui,
    log,
    get triggerContacts() {
      return triggerContacts;
    },
    setTriggerContacts(next: { regions: string[]; characters: string[]; nearEvents: string[] }) {
      occupiedRegions.clear();
      for (const id of next.regions) occupiedRegions.add(id);
      occupiedCharacters.clear();
      for (const id of next.characters) occupiedCharacters.add(id);
      occupiedNearEvents.clear();
      for (const id of next.nearEvents) occupiedNearEvents.add(id);
      syncTriggerContacts();
    },
    stepWorldTriggersAt,
    releaseTriggerContactsAt,
    selectInteractionTargetAt,
    setTargetQuest(id?: string) {
      targetQuestId = id;
    },
    queueChoices(...values: string[]) {
      choiceQueue.push(...values);
    },
    pauseOnPopup(kind: 'start' | 'complete' | 'any' = 'any') {
      pausePopupKind = kind;
      return {
        isOpen: () => !!pausedPopupConfirm,
        confirm: async () => {
          assert.ok(pausedPopupConfirm, '当前没有挂起中的任务弹窗可确认');
          pausedPopupConfirm();
          await settle();
        },
      };
    },
    setPauseDialogue(paused: boolean) {
      pauseDialogue = paused;
      if (!paused) pumpUi();
    },
    setExpectErrors(expected: boolean) {
      expectErrors = expected;
    },
    pressSkip() {
      director.skip();
      pumpUi();
    },
    async pressRetry(): Promise<boolean> {
      if (ui.failed && ui.loadingState?.retry) {
        ui.loadingState.retry();
        await settle();
        return true;
      }
      const res = await director.retry();
      await settle();
      return res;
    },
    setCurrentMap: travelToMapEntrance,
    travelToMapEntrance,
    crossIslandToMap,
    placeAtDestination,
    visibleEntities,
    currentStoryEntities,
    reachableMapsFrom,
    canStaticallyWalkBetween,
    reachableCellsWithDynamicObstacles,
    assertRegionReachable,
    assertEntityApproachable,
    tryLocateVisibleEntity,
    locateEntity,
    interactWithEntity,
    interactByIdentity,
    winActiveEncounters,
    fireStoryEvent,
    saveGame,
    roundtripSaveLoad,
    settle,
    dispose() {
      director.dispose();
    },
  };
}
