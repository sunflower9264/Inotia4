import type { OracleCode, OracleIssue, OracleCheck, OracleCheckContext, OracleObservation, OracleEntity, OracleSceneActor, OracleWorldCharacterObservation, OracleSessionState } from './playthrough-oracle-types.ts';
import {
  evaluateOracleCondition,
  oracleEncounterBarriersForMap,
  oracleEventExpectedMaps,
  oracleExpectedMapProjection,
  oracleHasNearEvent,
  oracleInteractionActionKind,
  oracleInteractionFacts,
  oracleMainQuestIds,
  oracleMarker,
  oraclePendingEntranceAliases,
  oracleStatus,
  oracleWaitingGoalEntries,
  deriveOracleCoverageExpectations,
} from './playthrough-oracle-content.ts';
import {
  oracleCheckSafeLanding,
  oracleInteractionRange,
  oracleOverlapsFootRect,
  oraclePickInteractionTarget,
  oracleReachableCells,
} from './playthrough-oracle-navigation.ts';
import { validateObservedAssets, validateOraclePresentationAssets } from './playthrough-oracle-assets.ts';

function issue(context: OracleCheckContext, observation: OracleObservation | undefined, code: OracleCode, message: string): OracleIssue {
  return {
    code,
    message,
    ...(context.stepName !== undefined ? { step: context.stepName } : {}),
    ...(observation?.mapId !== undefined ? { mapId: observation.mapId } : {}),
    ...(observation?.player ? { x: observation.player.x, y: observation.player.y } : {}),
  };
}

function entityCore(entity: Pick<OracleEntity, 'id' | 'actor' | 'characterId' | 'authority' | 'x' | 'y' | 'facing' | 'flip'>): string {
  return JSON.stringify([
    entity.id,
    entity.actor,
    entity.characterId ?? '',
    entity.authority ?? '',
    entity.x,
    entity.y,
    entity.facing ?? '',
    !!entity.flip,
  ]);
}

function compareEntitySets(
  expected: readonly OracleEntity[],
  actual: readonly OracleEntity[],
  label: string,
): string[] {
  const expectedById = new Map(expected.map(entity => [entity.id, entity]));
  const actualById = new Map(actual.map(entity => [entity.id, entity]));
  const failures: string[] = [];
  for (const [id, expectedEntity] of expectedById) {
    const actualEntity = actualById.get(id);
    if (!actualEntity) {
      failures.push(`${label} 缺少实体 ${id}（${expectedEntity.actor}@${expectedEntity.x},${expectedEntity.y}）`);
      continue;
    }
    const expectedCore = entityCore(expectedEntity);
    const actualCore = entityCore(actualEntity);
    if (expectedCore !== actualCore) {
      failures.push(`${label} 实体 ${id} 字段不一致：期望 ${expectedCore}，实际 ${actualCore}`);
    }
  }
  for (const id of actualById.keys()) {
    if (!expectedById.has(id)) failures.push(`${label} 多出实体 ${id}`);
  }
  return failures;
}

function sceneActorIdentity(actor: OracleSceneActor): string {
  if (actor.ref.source === 'world') return `world:${actor.ref.map}:${actor.ref.entityId}`;
  if (actor.placement) return `world:${actor.placement.map}:${actor.placement.entityId}`;
  if (actor.ref.source === 'party') return `party:${actor.ref.memberId}`;
  if (actor.ref.source === 'combat') return `combat:${actor.ref.map}:${actor.ref.enemyKey}`;
  return `story:${actor.ref.runId}:${actor.ref.instanceId}`;
}

function checkPath(observation: OracleObservation, context: OracleCheckContext): OracleIssue[] {
  const path = observation.path;
  if (!path) return [];
  const { content, state, mapId } = observation;
  const issues: OracleIssue[] = [];
  const map = content.maps.get(mapId);
  if (!map) return [issue(context, observation, 'I-01', `地图不存在：${mapId}`)];
  const start = observation.player ?? (state.location?.map === mapId ? state.location : undefined);
  if (!start) return [issue(context, observation, 'I-01', '缺少当前受控坐标')];
  const { cells } = oracleReachableCells(content, state, mapId, {
    start,
    playerActor: observation.playerActor,
    runtimeEntities: observation.runtimeEntities,
    includeBarriers: true,
  });
  let reachable = false;
  const targetSpec = path.target;
  if (targetSpec.kind === 'interaction') {
    const target = (observation.runtimeEntities ?? []).find(entity => entity.id === targetSpec.entityId);
    if (!target) {
      issues.push(issue(context, observation, 'I-01', `目标交互实体不存在：${targetSpec.entityId}`));
    } else {
      const actor = content.world.actors[target.actor];
      if (!actor) {
        issues.push(issue(context, observation, 'I-01', `目标角色定义缺失：${target.actor}`));
      } else {
        const hasShop = content.shopActors?.has(target.actor) ?? false;
        reachable = cells.some(cell => oracleInteractionRange(cell, target, actor, !!target.flip, hasShop));
      }
    }
  } else if (targetSpec.kind === 'region') {
    reachable = cells.some(cell => oracleOverlapsFootRect(cell, targetSpec.region));
  } else if (targetSpec.kind === 'exit') {
    reachable = cells.some(cell => oracleOverlapsFootRect(cell, targetSpec.exit));
  } else {
    const exits = map.exits.filter(exit => exit.destination === targetSpec.mapId);
    if (path.crossMap) {
      reachable = path.crossMap.exitTriggered;
    } else {
      reachable = exits.some(exit => cells.some(cell => oracleOverlapsFootRect(cell, exit)));
    }
  }
  if (!reachable) {
    const blockers = [
      ...(observation.runtimeEntities ?? []).map(entity => `${entity.actor}(${entity.id})@${entity.x},${entity.y}`),
      ...oracleEncounterBarriersForMap(state, mapId).map(barrier => `${barrier.actor}(barrier:${barrier.id})@${barrier.x},${barrier.y}`),
    ];
    issues.push(issue(context, observation, 'I-01', `目标不可达：从 (${start.x},${start.y}) 经可见实体碰撞与活跃路障无可站路径；附近对象=[${blockers.slice(0, 8).join(', ')}]`));
  }
  if (path.crossMap) {
    const cross = path.crossMap;
    if (cross.required) {
      if (!cross.exitTriggered) {
        issues.push(issue(context, observation, 'I-01', `跨图 ${cross.fromMap} → ${cross.toMap} 未经过 ExitTrigger`));
      } else if (cross.exit && cross.exit.destination !== cross.toMap) {
        issues.push(issue(context, observation, 'I-01', `跨图经过出口 ${cross.exit.destination}，目标却是 ${cross.toMap}`));
      }
    }
  }
  return issues;
}

function checkInteraction(observation: OracleObservation, context: OracleCheckContext): OracleIssue[] {
  const interaction = observation.interaction;
  if (!interaction) return [];
  const { content, state, mapId } = observation;
  const issues: OracleIssue[] = [];
  const entities = observation.runtimeEntities ?? [];
  const target = entities.find(entity => entity.id === interaction.targetEntityId);
  if (!target) {
    return [issue(context, observation, 'I-02', `交互目标不在可见实体集合中：${interaction.targetEntityId}`)];
  }
  const actor = content.world.actors[target.actor];
  if (!actor) return [issue(context, observation, 'I-02', `交互目标角色定义缺失：${target.actor}`)];
  const start = observation.player ?? (state.location?.map === mapId ? state.location : undefined);
  const { cells } = oracleReachableCells(content, state, mapId, {
    ...(start ? { start } : {}),
    playerActor: observation.playerActor,
    runtimeEntities: entities,
    includeBarriers: true,
  });
  if (cells.length === 0) {
    issues.push(issue(context, observation, 'I-02', `目标 ${target.actor}(${target.id}) 没有可达交互格`));
  }
  const winnerCells = cells.filter(cell => oraclePickInteractionTarget(cell, entities, content, state, mapId)?.id === target.id);
  if (cells.length > 0 && winnerCells.length === 0) {
    const selected = new Set(
      cells.slice(0, 64).map(cell => {
        const picked = oraclePickInteractionTarget(cell, entities, content, state, mapId);
        return picked ? `${picked.actor}(${picked.id})` : 'null';
      }),
    );
    issues.push(issue(context, observation, 'I-02', `目标 ${target.actor}(${target.id}) 在全部可达交互格都未被选中（实际可选中=[${[...selected].join(', ')}]）`));
  }
  const facts = oracleInteractionFacts(content, state, target, mapId);
  const expectedAction = oracleInteractionActionKind(facts);
  for (const probe of interaction.probedCells ?? []) {
    const point = { x: probe.x, y: probe.y };
    if (probe.actualSelectedEntityId !== undefined) {
      const expectedSelected = oraclePickInteractionTarget(point, entities, content, state, mapId);
      if ((expectedSelected?.id ?? null) !== probe.actualSelectedEntityId) {
        issues.push(issue(context, observation, 'I-02', `交互格 (${probe.x},${probe.y}) 选中 ${probe.actualSelectedEntityId ?? 'null'}，独立优先级应选 ${expectedSelected?.id ?? 'null'}`));
      }
    }
    if (probe.actualActionKind !== undefined && interaction.actualActionKind === undefined) {
      if (probe.actualActionKind !== expectedAction) {
        issues.push(issue(context, observation, 'I-02', `交互动作类型 ${probe.actualActionKind} 不符合真值表，期望 ${expectedAction}`));
      }
    }
  }
  if (interaction.actualActionKind !== undefined && interaction.actualActionKind !== expectedAction) {
    issues.push(issue(context, observation, 'I-02', `交互动作类型 ${interaction.actualActionKind} 不符合真值表，期望 ${expectedAction}`));
  }
  if (interaction.marker) {
    const probe = interaction.marker;
    const markerEntity = entities.find(entity => entity.id === probe.entityId) ?? target;
    const visible = markerEntity.visible !== false && !markerEntity.removed;
    const expectedMarker = visible
      ? oracleMarker(content, state, markerEntity.actor, markerEntity.characterId, markerEntity.id, mapId)
      : null;
    const expectedIcon = visible
      ? expectedMarker === 'available' || expectedMarker === 'active' || expectedMarker === 'ready'
        ? expectedMarker
        : expectedMarker === 'talk'
          || (markerEntity.id !== 'player' && oracleHasNearEvent(content, state, markerEntity, mapId))
          ? 'talk'
          : null
      : null;
    if (probe.marker !== expectedMarker) {
      issues.push(issue(context, observation, 'I-02', `session.marker=${probe.marker ?? '无'} 与独立预期=${expectedMarker ?? '无'} 不一致（可见=${visible}）`));
    }
    if ((probe.iconMarker ?? null) !== expectedIcon) {
      issues.push(issue(context, observation, 'I-02', `头顶图标 ${probe.iconMarker ?? '无'} 与独立预期 ${expectedIcon ?? '无'} 不一致（marker=${expectedMarker ?? '无'}、可见=${visible}）`));
    }
    if (probe.iconVisible === true && !visible) {
      issues.push(issue(context, observation, 'I-02', `不可见实体 ${probe.entityId} 仍显示头顶图标`));
    }
  }
  return issues;
}

function checkProjection(observation: OracleObservation, context: OracleCheckContext): OracleIssue[] {
  const { content, state, mapId } = observation;
  const issues: OracleIssue[] = [];
  const expected = oracleExpectedMapProjection(content, state, mapId);
  if (observation.runtimeEntities) {
    issues.push(...compareEntitySets(expected.visible, observation.runtimeEntities, '可见实体投影').map(message =>
      issue(context, observation, 'I-03', message)));
  }
  if (observation.projectedEntities) {
    issues.push(...compareEntitySets(expected.projected, observation.projectedEntities, '完整投影实体').map(message =>
      issue(context, observation, 'I-03', message)));
    const expectedVisible = new Set(expected.visible.map(entity => entity.id));
    for (const actual of observation.projectedEntities) {
      if (actual.visible !== undefined) {
        const shouldBeVisible = expectedVisible.has(actual.id);
        if (actual.visible !== shouldBeVisible) {
          issues.push(issue(context, observation, 'I-03', `投影记录 ${actual.id} 可见性=${actual.visible}，按内容与状态应为 ${shouldBeVisible}`));
        }
      }
    }
  }
  return issues;
}

function checkCombat(observation: OracleObservation, context: OracleCheckContext): OracleIssue[] {
  const combat = observation.combat;
  if (!combat) return [];
  const { content, state, mapId } = observation;
  const issues: OracleIssue[] = [];
  if (combat.defeat && oracleStatus(state, combat.defeat.questId) === 'active') {
    const defeat = combat.defeat;
    const start = observation.player ?? (state.location?.map === mapId ? state.location : undefined);
    const { cells } = oracleReachableCells(content, state, mapId, {
      ...(start ? { start } : {}),
      playerActor: observation.playerActor,
      runtimeEntities: observation.runtimeEntities,
      includeBarriers: true,
    });
    const alive = defeat.enemies.filter(enemy => enemy.enemyId === defeat.enemyId && enemy.alive);
    if (alive.length === 0) {
      issues.push(issue(context, observation, 'I-04', `战斗任务 ${defeat.questId} 缺少存活目标怪 ${defeat.enemyId}`));
    } else if (!alive.some(enemy => cells.some(cell => Math.hypot(cell.x - enemy.x, cell.y - enemy.y) <= 48))) {
      issues.push(issue(context, observation, 'I-04', `战斗任务 ${defeat.questId} 的目标怪 ${defeat.enemyId} 存活但不可达`));
    }
  }
  for (const probe of combat.targetChanges ?? []) {
    if (probe.afterHealth >= probe.beforeHealth) continue;
    const threshold = Math.trunc((probe.maxHealth * 3) / 10);
    const captured = probe.afterHealth <= 0 || (probe.beforeHealth > threshold && probe.afterHealth <= threshold);
    if (!probe.projectionCompleted) continue;
    const changes = content.campaign.quests.flatMap(quest => {
      if (probe.questId !== undefined && quest.id !== probe.questId) return [];
      if (oracleStatus(state, quest.id) !== 'active') return [];
      return (quest.targetChanges ?? [])
        .filter(change => change.enemyId === probe.enemyId)
        .map(change => ({ quest, change }));
    });
    if (captured && changes.length === 0) {
      issues.push(issue(context, observation, 'I-04', `targetChanges 目标 ${probe.enemyId} 在内容中没有进行中的转换定义`));
      continue;
    }
    const targetId = `quest-target:${probe.sourceKey}`;
    const target = probe.projectedEntities.find(entity => entity.id === targetId);
    if (!captured) {
      if (target) {
        issues.push(issue(context, observation, 'I-04', `敌人 ${probe.enemyId} 血量 ${probe.afterHealth}/${probe.maxHealth} 高于 30% 阈值 ${threshold}，仍生成 ${targetId}`));
      }
      continue;
    }
    if (!target) {
      issues.push(issue(context, observation, 'I-04', `敌人 ${probe.enemyId} 血量 ${probe.afterHealth}/${probe.maxHealth} 已低于 30% 阈值 ${threshold}，投影完成后缺少 ${targetId}`));
      continue;
    }
    if (target.removed || target.visible === false) {
      issues.push(issue(context, observation, 'I-04', `${targetId} 已生成但不可见或已移除`));
    }
    if (changes.length > 0 && !changes.some(({ change }) => change.actor === target.actor)) {
      issues.push(issue(context, observation, 'I-04', `${targetId} 造型为 ${target.actor}，不符合内容声明的转换目标 [${[...new Set(changes.map(entry => entry.change.actor))].join(', ')}]`));
    }
    const interactable = changes.some(({ quest, change }) =>
      oracleWaitingGoalEntries(content, state, change.actor).some(entry =>
        entry.quest.id === quest.id && entry.goal.id === change.goal && entry.goal.kind === 'interact'));
    if (changes.length > 0 && !interactable) {
      issues.push(issue(context, observation, 'I-04', `${targetId} 对应的交互任务目标尚未处于可交互状态`));
    }
  }
  return issues;
}

function eventAdvancesMain(
  eventId: string,
  content: OracleObservation['content'],
  state: OracleSessionState,
  mainIds: ReadonlySet<string>,
): boolean {
  const event = content.campaign.events.find(candidate => candidate.id === eventId);
  if (!event) return false;
  const mainQuests = new Set([
    ...(event.questIds ?? []),
    ...(event.storyQuestIds ?? []),
  ].filter(id => mainIds.has(id)));
  for (const questId of mainQuests) if (oracleStatus(state, questId) !== 'completed') return true;
  const script = content.campaign.scripts[event.script];
  if (!script) return false;
  for (const node of script.nodes) {
    for (const command of node.commands) {
      if (command.type !== 'quest') continue;
      const questCommand = command.command;
      if (!('quest' in questCommand)) continue;
      if (!mainIds.has(questCommand.quest)) continue;
      const questStatus = oracleStatus(state, questCommand.quest);
      if (questStatus === 'completed') continue;
      if (questCommand.type === 'accept' && (questStatus === 'available' || questStatus === 'locked')) return true;
      if ((questCommand.type === 'complete' || questCommand.type === 'script-ready' || questCommand.type === 'script-complete')
        && (questStatus === 'active' || questStatus === 'ready')) return true;
      if (questCommand.type === 'reset') return true;
    }
  }
  return false;
}

function mainChainReferences(
  content: OracleObservation['content'],
  mainIds: ReadonlySet<string>,
): { eventIds: Set<string>; scripts: Set<string> } {
  const eventIds = new Set<string>();
  const scripts = new Set<string>();
  for (const event of content.campaign.events) {
    if (![...(event.questIds ?? []), ...(event.storyQuestIds ?? [])].some(id => mainIds.has(id))) continue;
    eventIds.add(event.id);
    scripts.add(event.script);
  }
  for (const quest of content.campaign.quests) {
    if (!mainIds.has(quest.id)) continue;
    if (quest.completeScript) scripts.add(quest.completeScript);
    if (quest.offerScript) scripts.add(quest.offerScript);
    if (!quest.interactionEvent) continue;
    const event = content.campaign.events.find(candidate => candidate.id === quest.interactionEvent);
    if (!event) continue;
    eventIds.add(event.id);
    scripts.add(event.script);
  }
  return { eventIds, scripts };
}

function checkChainLiveness(observation: OracleObservation, context: OracleCheckContext): OracleIssue[] {
  const chain = observation.chain;
  if (!chain) return [];
  const { content, state, mapId } = observation;
  const issues: OracleIssue[] = [];
  if (chain.lastCompletion?.kind === 'event' && chain.lastCompletion.mapId) {
    const expectedMaps = oracleEventExpectedMaps(content, chain.lastCompletion.id);
    if (expectedMaps.length > 0 && !expectedMaps.includes(chain.lastCompletion.mapId)) {
      issues.push(issue(context, observation, 'I-05', `事件 ${chain.lastCompletion.id} 在错误地图 ${chain.lastCompletion.mapId} 收尾（内容声明地图=[${expectedMaps.join(', ')}]），疑似跨图劫持`));
    }
  }
  const mainIds = oracleMainQuestIds(content);
  const openMain = [...mainIds].filter(id => ['available', 'active', 'ready'].includes(oracleStatus(state, id)));
  const mainRefs = mainChainReferences(content, mainIds);
  const isMainEvent = (eventId: string) => mainRefs.eventIds.has(eventId)
    || eventAdvancesMain(eventId, content, state, mainIds);
  const rawWaitingEvents = new Set([
    ...(state.runningEventIds ?? []),
    ...(state.waitingEventIds ?? []),
    ...(chain.waiting?.runtimeWaitingEventIds ?? []),
  ]);
  for (const [eventId, status] of Object.entries(state.eventStatuses ?? {})) {
    if (status === 'running' || status === 'waiting') rawWaitingEvents.add(eventId);
  }
  const waitingEvents = new Set([...rawWaitingEvents].filter(isMainEvent));
  const waitingRuns = (state.waitingRuns ?? []).filter(run =>
    run.eventId !== undefined ? isMainEvent(run.eventId) : mainRefs.scripts.has(run.script));
  const mainRepeatWaiting = Object.entries(state.repeatCycles ?? {}).some(([questId, cycle]) => cycle > 0 && mainIds.has(questId));
  const legalWaiting = waitingEvents.size > 0
    || waitingRuns.length > 0
    || chain.waiting?.crossChapterReset === true
    || chain.waiting?.endingReached === true
    || mainRepeatWaiting
    || (mainIds.size > 0 && [...mainIds].every(id => oracleStatus(state, id) === 'completed'));
  if (openMain.length > 0 || legalWaiting) return issues;
  const hasMainAction = content.campaign.events.some(event => {
    if (oracleStatus(state, event.id) === 'completed' && !event.repeat) return false;
    if (rawWaitingEvents.has(event.id)) return false;
    if (event.condition && !evaluateOracleCondition(event.condition, content, state)) return false;
    const maps = new Set<string>();
    if (event.map) maps.add(event.map);
    if (event.place?.type === 'fixed') maps.add(event.place.map);
    if (event.place?.type === 'alternatives') for (const spot of event.place.spots) maps.add(spot.map);
    if (maps.size > 0 && !maps.has(mapId)) return false;
    return eventAdvancesMain(event.id, content, state, mainIds);
  });
  if (!hasMainAction) {
    const sideOpen = content.campaign.quests
      .filter(quest => !mainIds.has(quest.id) && ['available', 'active', 'ready'].includes(oracleStatus(state, quest.id)))
      .map(quest => quest.id);
    issues.push(issue(context, observation, 'I-05', `主线收尾后没有可推进的主线动作或合法等待状态${sideOpen.length ? `；可接支线 [${sideOpen.join(', ')}] 不能掩盖主线断链` : ''}`));
  }
  return issues;
}

function checkStageUniqueCast(observation: OracleObservation, context: OracleCheckContext): OracleIssue[] {
  const stage = observation.stage ?? observation.pendingEntrance?.stage;
  if (!stage) return [];
  const issues: OracleIssue[] = [];
  const bindings = new Map(stage.bindings);
  for (const [alias, actorId] of bindings) {
    if (!stage.actors.some(actor => actor.id === actorId)) {
      issues.push(issue(context, observation, 'I-06', `舞台绑定 ${alias} → ${actorId} 指向不存在的演员`));
    }
  }
  const groups = new Map<string, OracleSceneActor[]>();
  for (const actor of stage.actors) {
    if (!actor.visible || actor.removed || actor.stageHidden) continue;
    const key = sceneActorIdentity(actor);
    const list = groups.get(key) ?? [];
    list.push(actor);
    groups.set(key, list);
  }
  for (const [key, actors] of groups) {
    if (actors.length > 1) {
      issues.push(issue(context, observation, 'I-06', `舞台可见实例重复：${key} → ${actors.map(actor => actor.id).join(', ')}`));
    }
  }
  const reverseLinks = new Map<string, { characterIds: Set<string>; actors: Set<string> }>();
  const addLink = (memberId: string, actor?: string, characterId?: string) => {
    const entry = reverseLinks.get(memberId) ?? { characterIds: new Set(), actors: new Set() };
    if (characterId) entry.characterIds.add(characterId);
    if (actor) entry.actors.add(actor);
    reverseLinks.set(memberId, entry);
  };
  for (const script of Object.values(observation.content.campaign.scripts)) {
    for (const node of script.nodes) {
      const casts = [
        ...(node.stage ? node.stage.cast : []),
        ...node.presentation.flatMap(action => action.type === 'stage' ? action.cast : []),
      ];
      for (const member of casts) if (member.memberId) addLink(member.memberId, member.actor, member.characterId);
    }
  }
  for (const definition of Object.values(observation.content.companions?.definitions ?? {})) {
    if (definition.source === 'story') addLink(`story-${definition.id}`, definition.actor);
  }
  const partyActors = stage.actors.filter(actor =>
    actor.visible && !actor.removed && !actor.stageHidden && actor.ref.source === 'party' && actor.ref.memberId !== 'player');
  for (const partyActor of partyActors) {
    const memberId = partyActor.ref.source === 'party' ? partyActor.ref.memberId : '';
    const links = reverseLinks.get(memberId);
    const partyWorld = partyActor.placement ?? (partyActor.ref.source === 'world' ? { map: partyActor.ref.map, entityId: partyActor.ref.entityId } : undefined);
    for (const other of stage.actors) {
      if (other === partyActor || !other.visible || other.removed || other.stageHidden) continue;
      const otherWorld = other.ref.source === 'world'
        ? { map: other.ref.map, entityId: other.ref.entityId }
        : other.placement;
      if (!otherWorld) continue;
      if (partyWorld && partyWorld.map === otherWorld.map && partyWorld.entityId === otherWorld.entityId) continue;
      const sameCharacter = partyActor.characterId !== undefined && other.characterId !== undefined
        ? partyActor.characterId === other.characterId
        : partyActor.actor === other.actor;
      const linked = links
        ? (other.characterId !== undefined && links.characterIds.has(other.characterId)) || links.actors.has(other.actor)
        : false;
      if (linked || sameCharacter) {
        issues.push(issue(context, observation, 'I-06', `队伍成员 ${memberId}（${partyActor.actor}）接管时仍保留同图世界副本 ${other.id}@${other.x},${other.y}`));
      }
    }
  }
  return issues;
}

function checkPendingEntrance(observation: OracleObservation, context: OracleCheckContext): OracleIssue[] {
  const pending = observation.pendingEntrance;
  if (!pending) return [];
  const issues: OracleIssue[] = [];
  const expectedPending = oraclePendingEntranceAliases(pending.actionsAfterStage);
  const stage = pending.stage;
  const bindings = new Map(stage.bindings);
  if (pending.observedPendingAliases) {
    const observed = new Set(pending.observedPendingAliases);
    const expected = new Set(expectedPending);
    const missing = expectedPending.filter(alias => !observed.has(alias));
    const extra = [...observed].filter(alias => !expected.has(alias));
    if (missing.length || extra.length) {
      issues.push(issue(context, observation, 'I-07', `待入场集合不一致：缺少 [${missing.join(', ')}]，多出 [${extra.join(', ')}]`));
    }
  }
  const cast = stage.cast ?? [];
  for (const alias of expectedPending) {
    const member = cast.find(candidate => candidate.id === alias);
    if (!member || member.visible !== false) continue;
    const boundActorId = bindings.get(alias);
    if (!boundActorId) {
      issues.push(issue(context, observation, 'I-07', `待入场演员 ${alias} 在 stage.bindings 中没有解析到 actor.id`));
      continue;
    }
    const actor = stage.actors.find(candidate => candidate.id === boundActorId);
    if (!actor) {
      issues.push(issue(context, observation, 'I-07', `待入场演员 ${alias} 绑定的 actor.id=${boundActorId} 不在场景里`));
      continue;
    }
    const record = pending.records.find(candidate => candidate.alias === alias);
    if (!record) {
      issues.push(issue(context, observation, 'I-07', `待入场演员 ${alias} 缺少登场前后观察记录`));
      continue;
    }
    if (record.before.actorId !== boundActorId || record.afterAppear?.actorId !== undefined && record.afterAppear.actorId !== boundActorId) {
      issues.push(issue(context, observation, 'I-07', `待入场演员 ${alias} 观察记录 actorId=${record.before.actorId} 不是 bindings 解析的 ${boundActorId}`));
    }
    if (record.before.visible) {
      issues.push(issue(context, observation, 'I-07', `待入场演员 ${alias}（${boundActorId}）登场前提前可见`));
    }
    if (record.sourceWorldCopy) {
      if (!record.before.stageHidden) {
        issues.push(issue(context, observation, 'I-07', `待入场演员 ${alias}（${boundActorId}）的地图副本未被 stageHidden 临时隐藏`));
      }
      if (record.before.stageHidden && record.before.visible) {
        issues.push(issue(context, observation, 'I-07', `待入场演员 ${alias}（${boundActorId}）带 stageHidden 仍可见`));
      }
    } else if (record.before.stageHidden && record.before.visible) {
      issues.push(issue(context, observation, 'I-07', `待入场演员 ${alias}（${boundActorId}）带 stageHidden 仍可见`));
    }
    if (record.appeared) {
      if (!record.afterAppear) {
        issues.push(issue(context, observation, 'I-07', `待入场演员 ${alias} 登场后缺少观察记录`));
      } else {
        if (record.afterAppear.stageHidden) {
          issues.push(issue(context, observation, 'I-07', `待入场演员 ${alias}（${boundActorId}）登场后仍保留 stageHidden 标记`));
        }
        if (!record.afterAppear.visible) {
          issues.push(issue(context, observation, 'I-07', `待入场演员 ${alias}（${boundActorId}）登场后仍不可见`));
        }
      }
    }
  }
  return issues;
}

function checkPresentation(observation: OracleObservation, context: OracleCheckContext): OracleIssue[] {
  const presentation = observation.presentation;
  if (!presentation) return [];
  const issues: OracleIssue[] = [];
  for (const probe of presentation.speakerChecks ?? []) {
    if (probe.narration) continue;
    const bound = probe.boundActorId ?? probe.actorId;
    if (!bound) continue;
    if (!probe.located || probe.unpositioned) {
      issues.push(issue(context, observation, 'I-08', `对白绑定演员 ${probe.alias ?? bound} 尚未定位`));
    }
    if (probe.removed) {
      issues.push(issue(context, observation, 'I-08', `对白绑定演员 ${probe.alias ?? bound} 已移除`));
    }
    if (!probe.visible) {
      issues.push(issue(context, observation, 'I-08', `对白绑定演员 ${probe.alias ?? bound} 当前不可见`));
    }
  }
  const scopeResult = validateOraclePresentationAssets(observation.content, presentation.assetScope);
  for (const failure of scopeResult.failures) issues.push(issue(context, observation, 'I-08', failure));
  for (const failure of validateObservedAssets(observation.content, presentation.observedAssets)) {
    issues.push(issue(context, observation, 'I-08', failure));
  }
  return issues;
}

function checkStageWalk(observation: OracleObservation, context: OracleCheckContext): OracleIssue[] {
  const walk = observation.walk;
  if (!walk) return [];
  const issues: OracleIssue[] = [];
  const baseline = new Set(walk.baseline ?? []);
  const diagnostics = walk.diagnostics ?? [];
  for (const record of walk.records) {
    if (record.actorUnpositioned || record.actorRemoved) {
      if (record.threw) {
        issues.push(issue(context, observation, 'I-09', `未定位/已移除演员 ${record.target} 走位应静默返回，却抛错：${record.threw}`));
      }
      if (record.resolved) {
        issues.push(issue(context, observation, 'I-09', `未定位/已移除演员 ${record.target} 不应产生走位落点`));
      }
      continue;
    }
    if (record.threw) {
      issues.push(issue(context, observation, 'I-09', `真实走位失败：${record.target} → (${record.requested.x},${record.requested.y})：${record.threw}`));
      continue;
    }
    if (record.silent || !record.resolved) {
      issues.push(issue(context, observation, 'I-09', `真实走位静默返回无落点：${record.target} → (${record.requested.x},${record.requested.y})`));
      continue;
    }
    const fallbackKey = `${walk.mapId}:${record.target}:story-walk-fallback`;
    const hasFallbackDiagnostic = diagnostics.some(diag =>
      diag.kind === 'story-walk-fallback' && diag.map === walk.mapId && diag.target === record.target);
    if (record.resolved.x !== record.requested.x || record.resolved.y !== record.requested.y) {
      if (!baseline.has(fallbackKey) && !hasFallbackDiagnostic) {
        issues.push(issue(context, observation, 'I-09', `走位兜底 ${record.target} 想走 (${record.requested.x},${record.requested.y})，实际落到 (${record.resolved.x},${record.resolved.y})，且无基线诊断`));
      }
    }
    if (record.from && record.resolved.x === record.from.x && record.resolved.y === record.from.y
      && (record.requested.x !== record.from.x || record.requested.y !== record.from.y)) {
      if (!baseline.has(fallbackKey) && !hasFallbackDiagnostic) {
        issues.push(issue(context, observation, 'I-09', `走位脚点完全重合：${record.target} 想离开 (${record.from.x},${record.from.y}) 却停在原地，且无基线诊断`));
      }
    }
  }
  for (const diag of diagnostics) {
    if (diag.kind !== 'story-walk-fallback') continue;
    const key = `${diag.map}:${diag.target}:${diag.kind}`;
    if (!baseline.has(key)) {
      issues.push(issue(context, observation, 'I-09', `出现新的走位诊断 ${key}`));
    }
  }
  return issues;
}

function canonicalPersistent(state: OracleObservation['state']): string {
  const entities = [...state.storyEntities]
    .map(entity => JSON.stringify(entity))
    .sort();
  return JSON.stringify({
    quests: Object.fromEntries(Object.entries(state.quests).sort(([left], [right]) => left.localeCompare(right))),
    completedEvents: [...state.completedEvents].sort(),
    choices: Object.fromEntries(Object.entries(state.choices).sort(([left], [right]) => left.localeCompare(right))),
    flags: [...state.flags].sort(),
    encounters: [...state.activeEncounters]
      .map(encounter => ({ id: encounter.id, map: encounter.map, status: encounter.status, definitionId: encounter.definitionId }))
      .sort((left, right) => left.id.localeCompare(right.id)),
    location: state.location,
    mapVisit: state.mapVisit,
    storyEntities: entities,
    appearances: Object.fromEntries(Object.entries(state.appearanceOverrides ?? {}).sort(([left], [right]) => left.localeCompare(right))),
    partyMemberIds: [...state.partyMemberIds].sort(),
    money: state.money,
  });
}

function checkSkipEquivalence(observation: OracleObservation, context: OracleCheckContext): OracleIssue[] {
  const skip = observation.skipEquivalence;
  if (!skip) return [];
  const issues: OracleIssue[] = [];
  if (!skip.trigger.skipRequested) {
    issues.push(issue(context, observation, 'I-10', '未观察到 director.skip() 请求，无法比较跳过等价性'));
  }
  if (skip.trigger.awaitingModal) {
    issues.push(issue(context, observation, 'I-10', '跳过触发时机在 awaitingModal 之后；必须在弹窗等待前触发'));
  }
  if (!skip.trigger.flushStageAwaited) {
    issues.push(issue(context, observation, 'I-10', '跳过比较前未执行 await presenter.flushStage(signal)'));
  }
  const fullState: OracleSessionState = {
    ...observation.state,
    quests: skip.full.persistent.quests,
    completedEvents: skip.full.persistent.completedEvents,
    choices: skip.full.persistent.choices,
    flags: skip.full.persistent.flags,
    activeEncounters: skip.full.persistent.encounters.map(encounter => ({
      id: encounter.id,
      map: encounter.map,
      status: encounter.status as 'prepared' | 'active' | 'won' | 'lost',
      ...(encounter.definitionId !== undefined ? { definitionId: encounter.definitionId } : {}),
    })),
    location: skip.full.persistent.location,
    mapVisit: skip.full.persistent.mapVisit,
    storyEntities: skip.full.persistent.storyEntities,
    appearanceOverrides: skip.full.persistent.appearances,
    partyMemberIds: skip.full.persistent.partyMemberIds,
    money: skip.full.persistent.money,
  };
  const skippedState: OracleSessionState = {
    ...observation.state,
    quests: skip.skipped.persistent.quests,
    completedEvents: skip.skipped.persistent.completedEvents,
    choices: skip.skipped.persistent.choices,
    flags: skip.skipped.persistent.flags,
    activeEncounters: skip.skipped.persistent.encounters.map(encounter => ({
      id: encounter.id,
      map: encounter.map,
      status: encounter.status as 'prepared' | 'active' | 'won' | 'lost',
      ...(encounter.definitionId !== undefined ? { definitionId: encounter.definitionId } : {}),
    })),
    location: skip.skipped.persistent.location,
    mapVisit: skip.skipped.persistent.mapVisit,
    storyEntities: skip.skipped.persistent.storyEntities,
    appearanceOverrides: skip.skipped.persistent.appearances,
    partyMemberIds: skip.skipped.persistent.partyMemberIds,
    money: skip.skipped.persistent.money,
  };
  const fullPersistent = canonicalPersistent(fullState);
  const skippedPersistent = canonicalPersistent(skippedState);
  if (fullPersistent !== skippedPersistent) {
    issues.push(issue(context, observation, 'I-10', '完整播放与跳过后的持久 Session 状态不一致'));
  }
  const fullEntities = skip.full.projectedEntities.map(entityCore).sort();
  const skippedEntities = skip.skipped.projectedEntities.map(entityCore).sort();
  if (JSON.stringify(fullEntities) !== JSON.stringify(skippedEntities)) {
    issues.push(issue(context, observation, 'I-10', '完整播放与跳过后的投影实体集合不一致'));
  }
  if (JSON.stringify(skip.full.landing) !== JSON.stringify(skip.skipped.landing)) {
    issues.push(issue(context, observation, 'I-10', `完整播放与跳过后的落点不一致：${JSON.stringify(skip.full.landing)} vs ${JSON.stringify(skip.skipped.landing)}`));
  }
  const sortRecord = (value: Readonly<Record<string, number>> | undefined) =>
    Object.fromEntries(Object.entries(value ?? {}).sort(([left], [right]) => left.localeCompare(right)));
  if (JSON.stringify(sortRecord(skip.full.persistent.bagCounts)) !== JSON.stringify(sortRecord(skip.skipped.persistent.bagCounts))) {
    issues.push(issue(context, observation, 'I-10', '完整播放与跳过后的背包持久数量不一致'));
  }
  return issues;
}

function characterIdentity(character: OracleWorldCharacterObservation): string {
  if (character.ref?.source === 'world') return `world:${character.ref.map}:${character.ref.entityId}`;
  if (character.placement) return `world:${character.placement.map}:${character.placement.entityId}`;
  if (character.entityId) return `world:${character.entityId}`;
  if (character.ref?.source === 'party') return `party:${character.ref.memberId}`;
  if (character.ref?.source === 'combat') return `combat:${character.ref.map}:${character.ref.enemyKey}`;
  return `id:${character.id}`;
}

function checkPostStageClean(observation: OracleObservation, context: OracleCheckContext): OracleIssue[] {
  const post = observation.postStage;
  if (!post) return [];
  const issues: OracleIssue[] = [];
  if (!post.released) issues.push(issue(context, observation, 'I-11', '演出结束后 StoryPresenter.release() 尚未释放舞台'));
  if (post.stageLayerRemaining) issues.push(issue(context, observation, 'I-11', '演出结束后舞台层仍然残留'));
  if (post.sceneSnapshot.map !== post.mapId) {
    issues.push(issue(context, observation, 'I-11', `场景快照地图 ${post.sceneSnapshot.map} 与当前地图 ${post.mapId} 不一致`));
  }
  for (const actor of post.sceneSnapshot.actors) {
    if (actor.stageHidden) {
      issues.push(issue(context, observation, 'I-11', `SceneSnapshot 残留 stageHidden 标记：${actor.id}`));
    }
  }
  const visibleGroups = new Map<string, OracleWorldCharacterObservation[]>();
  for (const character of post.worldCharacters) {
    if (!character.visible) continue;
    const key = characterIdentity(character);
    const list = visibleGroups.get(key) ?? [];
    list.push(character);
    visibleGroups.set(key, list);
  }
  for (const [key, characters] of visibleGroups) {
    if (characters.length > 1) {
      issues.push(issue(context, observation, 'I-11', `世界可见实例重复：${key} → ${characters.map(character => character.id).join(', ')}`));
    }
  }
  const checkLiving = (kind: '队员' | '敌怪', id: string, predicate: (character: OracleWorldCharacterObservation) => boolean) => {
    const matches = post.worldCharacters.filter(predicate);
    if (matches.length === 0) {
      issues.push(issue(context, observation, 'I-11', `存活${kind} ${id} 在世界中缺失`));
      return;
    }
    for (const character of matches) {
      if (!character.visible) issues.push(issue(context, observation, 'I-11', `存活${kind} ${id} 不可见`));
      if (character.bodyEnabled !== true) issues.push(issue(context, observation, 'I-11', `存活${kind} ${id} 物理体未启用`));
    }
  };
  for (const id of post.livingPartyIds ?? []) {
    checkLiving('队员', id, character =>
      (character.ref?.source === 'party' && character.ref.memberId === id)
      || character.id === id || character.id === `member:${id}`);
  }
  for (const key of post.livingEnemyKeys ?? []) {
    checkLiving('敌怪', key, character =>
      (character.ref?.source === 'combat' && character.ref.enemyKey === key)
      || character.id === `enemy:${key}` || character.id === key);
  }
  for (const id of post.fadingChestEntityIds ?? []) {
    const snapshotActor = post.sceneSnapshot.actors.find(actor =>
      actor.ref.source === 'world' && actor.ref.entityId === id || actor.placement?.entityId === id);
    const worldCharacter = post.worldCharacters.find(character => character.entityId === id
      || character.placement?.entityId === id
      || character.ref?.source === 'world' && character.ref.entityId === id);
    if (!snapshotActor || snapshotActor.removed) {
      issues.push(issue(context, observation, 'I-11', `渐隐宝箱 ${id} 在 SceneSnapshot 中丢失`));
    }
    if (!worldCharacter) {
      issues.push(issue(context, observation, 'I-11', `渐隐宝箱 ${id} 在世界角色中丢失`));
    } else if (!worldCharacter.visible) {
      issues.push(issue(context, observation, 'I-11', `渐隐宝箱 ${id} 尚未结束渐隐却被隐藏`));
    }
  }
  return issues;
}

function checkSafeLanding(observation: OracleObservation, context: OracleCheckContext): OracleIssue[] {
  const landing = observation.landing;
  if (!landing) return [];
  const { content, state } = observation;
  const issues: OracleIssue[] = [];
  const obstacles = (observation.runtimeEntities ?? [])
    .filter(entity => entity.visible !== false && !entity.removed)
    .map(entity => ({ actor: entity.actor, x: entity.x, y: entity.y, ...(entity.flip !== undefined ? { flip: entity.flip } : {}) }));
  const result = oracleCheckSafeLanding(content, state, landing.mapId, landing.player, obstacles);
  for (const reason of result.reasons) issues.push(issue(context, observation, 'I-12', reason));
  if (landing.rescue) {
    if (!landing.rescue.ok) {
      issues.push(issue(context, observation, 'I-12', `rescuePlayer 失败：${landing.rescue.reason ?? '未知原因'}`));
    } else if (landing.rescue.moved !== false) {
      issues.push(issue(context, observation, 'I-12', 'rescuePlayer 需要移动才能把受控角色放回合法区域'));
    }
  }
  return issues;
}

function checkCoverage(observation: OracleObservation, context: OracleCheckContext): OracleIssue[] {
  const coverage = observation.coverage;
  if (!coverage) {
    return context.requireCoverage
      ? [issue(context, observation, 'I-13', '最终覆盖检查缺少 coverage 台账，禁止静默跳过')]
      : [];
  }
  const expected = deriveOracleCoverageExpectations(observation.content);
  const issues: OracleIssue[] = [];
  const categories = Object.keys(expected) as (keyof typeof expected)[];
  for (const category of categories) {
    const expectedIds = new Set(expected[category]);
    const executed = new Set(coverage[category]);
    const explicitSkip = new Map(
      (coverage.notApplicable ?? [])
        .filter(entry => entry.category === category && entry.reason.trim().length > 0)
        .map(entry => [entry.id, entry.reason]),
    );
    const missing = [...expectedIds].filter(id => !executed.has(id) && !explicitSkip.has(id));
    if (missing.length > 0) {
      const shown = missing.slice(0, 8).join(', ');
      issues.push(issue(context, observation, 'I-13', `覆盖台账缺少 ${category}：${shown}${missing.length > 8 ? ` 等共 ${missing.length} 项` : ''}`));
    }
    const extra = [...executed].filter(id => !expectedIds.has(id));
    if (extra.length > 0) {
      const shown = extra.slice(0, 8).join(', ');
      issues.push(issue(context, observation, 'I-13', `覆盖台账出现 ${category} 中不存在的标识：${shown}${extra.length > 8 ? ` 等共 ${extra.length} 项` : ''}`));
    }
  }
  return issues;
}

export const ORACLE_CHECKS: Readonly<Record<OracleCode, OracleCheck>> = {
  'I-01': context => context.observation ? checkPath(context.observation, context) : [],
  'I-02': context => context.observation ? checkInteraction(context.observation, context) : [],
  'I-03': context => context.observation ? checkProjection(context.observation, context) : [],
  'I-04': context => context.observation ? checkCombat(context.observation, context) : [],
  'I-05': context => context.observation ? checkChainLiveness(context.observation, context) : [],
  'I-06': context => context.observation ? checkStageUniqueCast(context.observation, context) : [],
  'I-07': context => context.observation ? checkPendingEntrance(context.observation, context) : [],
  'I-08': context => context.observation ? checkPresentation(context.observation, context) : [],
  'I-09': context => context.observation ? checkStageWalk(context.observation, context) : [],
  'I-10': context => context.observation ? checkSkipEquivalence(context.observation, context) : [],
  'I-11': context => context.observation ? checkPostStageClean(context.observation, context) : [],
  'I-12': context => context.observation ? checkSafeLanding(context.observation, context) : [],
  'I-13': context => {
    if (context.observation) return checkCoverage(context.observation, context);
    return context.requireCoverage
      ? [issue(context, undefined, 'I-13', '最终覆盖检查缺少 observation 与 coverage 台账，禁止静默跳过')]
      : [];
  },
};
