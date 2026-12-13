import type { ClipName, DialogueLine, WorldIndex, WorldMap } from '../domain/content.ts';
import type { Campaign } from '../domain/campaign.ts';
import type { AudioCatalog } from './game-audio.ts';
import { MAX_STORY_CALL_DEPTH, storyExitTargets, type StoryNodeRef } from '../domain/story-graph.ts';
import { flattenStoryActions } from '../domain/story-script.ts';
import type { PerformanceAction } from '../domain/story-performance.ts';
import { mapPlacementCandidates } from '../domain/map-placement.ts';
import { NavigationWorld } from '../domain/navigation-world.ts';
import { findUnexpectedMarkup } from '../domain/text-markup.ts';

const MAX_BRANCH_VISITS = 100_000;

interface WorldPlacementPoint {
  readonly id: string;
  readonly actor: string;
  readonly characterId?: string;
  readonly x: number;
  readonly y: number;
}

interface ScriptValidationMember {
  actor: string;
  x: number;
  y: number;
  visible: boolean;
  unpositioned?: boolean;
  candidatePositions?: readonly { x: number; y: number }[];
  characterId?: string;
  worldEntityId?: string;
  scenery?: boolean;
}

interface ScriptStageState {
  map: string;
  camera?: { x: number; y: number };
  members: [string, ScriptValidationMember][];
}

interface SharedValidationCaches {
  readonly worldMapIds: ReadonlySet<string>;
  readonly navigationCache: Map<string, NavigationWorld>;
  readonly candidatesCache: Map<string, readonly WorldPlacementPoint[]>;
  readonly scriptPlacesByMap: ReadonlyMap<string, readonly WorldPlacementPoint[]>;
}

interface ScriptValidationContext extends SharedValidationCaches {
  readonly name: string;
  readonly world: WorldIndex;
  readonly campaign: Campaign;
  readonly maps?: ReadonlyMap<string, WorldMap>;
  readonly audio?: Pick<AudioCatalog, 'music' | 'effects'>;
  mapId: string;
  readonly cast: Map<string, ScriptValidationMember>;
  cameraFocus?: { x: number; y: number };
  readonly freshAppears: Map<string, { x: number; y: number; camera: { x: number; y: number } }>;
  navigation?: NavigationWorld;
}

function ensureScript(ctx: ScriptValidationContext, condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`剧情 ${ctx.name}: ${message}`);
}

function getNavigation(ctx: ScriptValidationContext, mapId: string): NavigationWorld | undefined {
  if (!ctx.maps) return undefined;
  const map = ctx.maps.get(mapId);
  ensureScript(ctx, map, `地图未载入 ${mapId}`);
  let cached = ctx.navigationCache.get(mapId);
  if (!cached) {
    cached = new NavigationWorld(map);
    ctx.navigationCache.set(mapId, cached);
  }
  return cached;
}

function getMapCandidates(ctx: ScriptValidationContext, map: WorldMap): readonly WorldPlacementPoint[] {
  let cached = ctx.candidatesCache.get(map.id);
  if (!cached) {
    cached = mapPlacementCandidates(map, ctx.campaign);
    ctx.candidatesCache.set(map.id, cached);
  }
  return cached;
}

function collectScriptPlacesByMap(campaign: Campaign): Map<string, WorldPlacementPoint[]> {
  const byMap = new Map<string, WorldPlacementPoint[]>();
  const add = (mapId: string, entry: WorldPlacementPoint): void => {
    const list = byMap.get(mapId);
    if (list) list.push(entry);
    else byMap.set(mapId, [entry]);
  };
  for (const placement of campaign.mapEntryPlacements ?? []) add(placement.map, placement);
  for (const script of Object.values(campaign.scripts)) {
    for (const node of script.nodes) {
      let currentMap = node.stage?.map;
      for (const action of flattenStoryActions(node.presentation)) {
        if (action.type === 'stage') {
          currentMap = action.map;
          continue;
        }
        if (action.type === 'world-object' && action.command.kind === 'place') {
          const mapId = action.command.mapFromStage && currentMap ? currentMap : action.command.entity.map;
          add(mapId, action.command.entity);
        }
      }
      for (const command of node.commands) {
        if (command.type === 'world' && command.command.kind === 'place') {
          const mapId = command.command.mapFromStage && currentMap ? currentMap : command.command.entity.map;
          add(mapId, command.command.entity);
        }
      }
    }
  }
  return byMap;
}

function validateQuestTextMarkup(quests: Campaign['quests']): void {
  for (const quest of quests) {
    const fields: [string, string | undefined][] = [
      ['标题', quest.title],
      ['说明', quest.description],
      ['进行中文本', quest.progressText],
      ['完成文本', quest.completeText],
      ...quest.goals.map((goal, idx): [string, string | undefined] => [`目标[${idx}]`, goal.label]),
      ...(quest.targetChanges ?? []).flatMap((change, idx): [string, string | undefined][] => [
        [`目标变化[${idx}].changedText`, change.changedText],
        [`目标变化[${idx}].interactText`, change.interactText],
      ]),
    ];
    for (const [label, text] of fields) {
      if (!text) continue;
      const unexpected = findUnexpectedMarkup(text);
      if (unexpected.length) throw new Error(`任务 ${quest.id} ${label}残留未解析控制码 ${unexpected.join('、')}：${text}`);
    }
  }
}

function validateCastPositions(ctx: ScriptValidationContext): void {
  if (!ctx.navigation) return;
  for (const [id, member] of ctx.cast) {
    ensureScript(ctx, member.scenery || !member.visible || ctx.navigation.canPlace(ctx.world.actors[member.actor], member),
      `人物落位被地形阻挡 ${id} (${member.x},${member.y})`);
  }
}

function validateStageAction(ctx: ScriptValidationContext, action: Extract<PerformanceAction, { type: 'stage' }>): void {
  if (action.audio) {
    ensureScript(ctx, action.audio.music === null || !ctx.audio || ctx.audio.music[action.audio.music], `音乐缺失 ${action.audio.music}`);
    ensureScript(ctx, action.audio.ambience === null || !ctx.audio || ctx.audio.effects[action.audio.ambience], `环境音缺失 ${action.audio.ambience}`);
  }
  if (action.camera) ensureScript(ctx, Number.isFinite(action.camera.x) && Number.isFinite(action.camera.y), '镜头位置无效');
  if (action.curtain) {
    ensureScript(ctx, Number.isFinite(action.curtain.opacity) && action.curtain.opacity >= 0 && action.curtain.opacity <= 1
      && Number.isSafeInteger(action.curtain.color) && action.curtain.color >= 0 && action.curtain.color <= 0xffffff, '幕布状态无效');
  }
  ensureScript(ctx, ctx.worldMapIds.has(action.map), `地图缺失 ${action.map}`);
  ctx.navigation = undefined;
  ctx.mapId = action.map;
  ctx.cast.clear();
  ctx.cameraFocus = action.camera ? { x: action.camera.x, y: action.camera.y } : { x: action.x, y: action.y };
  ctx.freshAppears.clear();
  ctx.cast.set('player', { actor: ctx.campaign.start.actor, x: action.x, y: action.y, visible: action.playerVisible });
  for (const member of action.cast) {
    ensureScript(ctx, !ctx.cast.has(member.id), `出场标识重复 ${member.id}`);
    ensureScript(ctx, ctx.world.actors[member.actor], `人物资源缺失 ${member.actor}`);
    ctx.cast.set(member.id, member);
  }
  for (const member of ctx.cast.values()) {
    for (const facing of ['north', 'south', 'east', 'west']) {
      ensureScript(ctx, ctx.world.actors[member.actor]?.clips[`idle-${facing}` as ClipName], `待机动画缺失 ${member.actor}/${facing}`);
    }
  }
  if (!ctx.maps) return;
  const map = ctx.maps.get(ctx.mapId);
  ensureScript(ctx, map, `地图未载入 ${ctx.mapId}`);
  ensureScript(ctx, action.x >= 0 && action.x < map.width && action.y >= 0 && action.y < map.height,
    `舞台主角坐标越界 (${action.x},${action.y})，地图 ${ctx.mapId} (${map.width}×${map.height})`);
  for (const member of action.cast) {
    if (member.unpositioned) continue;
    ensureScript(ctx, member.x >= 0 && member.x < map.width && member.y >= 0 && member.y < map.height,
      `舞台演员坐标越界 ${member.id} (${member.x},${member.y})，地图 ${ctx.mapId} (${map.width}×${map.height})`);
  }
  const candidates = getMapCandidates(ctx, map);
  const allWorldPlaces = [...candidates, ...(ctx.scriptPlacesByMap.get(ctx.mapId) ?? [])];
  const bound = new Map<string, string>();
  for (const member of action.cast) {
    if (member.memberId || member.enemyId) continue;
    const matches = member.worldEntityId
      ? candidates.filter(entity => entity.id === member.worldEntityId)
      : member.characterId
        ? candidates.filter(entity => entity.characterId === member.characterId)
        : candidates.filter(entity => entity.actor === member.actor);
    if (matches.length > 1) {
      ensureScript(ctx, false, `人物来源不唯一 ${member.id}（${member.characterId ?? member.actor}）：${matches.slice(0, 6).map(entity => entity.id).join('、')}；请补 worldEntityId`);
    }
    if (matches.length === 1) {
      const owner = bound.get(matches[0].id);
      ensureScript(ctx, !owner, `人物实例重复绑定 ${owner} / ${member.id}（${matches[0].id}）`);
      bound.set(matches[0].id, member.id);
    }
    if (member.unpositioned && (member.binding === 'world' || member.inheritPosition || member.worldEntityId || member.characterId)) {
      const worldMatches = member.worldEntityId
        ? allWorldPlaces.filter(entity => entity.id === member.worldEntityId)
        : member.characterId
          ? allWorldPlaces.filter(entity => entity.characterId === member.characterId)
          : allWorldPlaces.filter(entity => entity.actor === member.actor);
      const positions = [...new Map(worldMatches.map(entity => [`${entity.x},${entity.y}`, { x: entity.x, y: entity.y }])).values()];
      if (positions.length === 1) {
        ctx.cast.set(member.id, { ...member, x: positions[0]!.x, y: positions[0]!.y, unpositioned: false });
      } else if (positions.length > 1) {
        ctx.cast.set(member.id, {
          ...member, x: positions[0]!.x, y: positions[0]!.y, unpositioned: false, candidatePositions: positions,
        });
      }
    }
  }
  ctx.navigation = getNavigation(ctx, ctx.mapId);
  if (action.retainPlayerPosition && !action.playerVisible) {
    ensureScript(ctx, ctx.navigation!.terrainFree(action),
      `人物落位被地形阻挡 player (${action.x},${action.y})`);
  }
  validateCastPositions(ctx);
}

function applyActionPosition(ctx: ScriptValidationContext, action: Exclude<PerformanceAction, { type: 'parallel' }>): void {
  if (action.type === 'camera-point') {
    ctx.cameraFocus = { x: action.x, y: action.y };
    ctx.freshAppears.clear();
    return;
  }
  if (action.type === 'world-object') {
    const command = action.command;
    if (command.kind === 'place' && action.target) {
      const target = ctx.cast.get(action.target);
      if (target) {
        ctx.cast.set(action.target, {
          ...target, ...command.entity, worldEntityId: command.entity.id,
          visible: command.entity.visible !== false, unpositioned: false, candidatePositions: undefined, scenery: true,
        });
      }
    } else {
      for (const [id, target] of ctx.cast) {
        const matches = command.kind === 'remove-character' ? target.characterId === command.characterId
          : 'id' in command && target.worldEntityId === command.id;
        if (matches) {
          ctx.cast.set(id, { ...target, visible: command.kind === 'show' });
          if (command.kind === 'remove-character' && !command.all) break;
        }
      }
    }
    return;
  }
  if (!('target' in action)) return;
  const target = ctx.cast.get(action.target);
  if (!target) return;
  if (action.type === 'camera') {
    if (!target.unpositioned && !target.candidatePositions) ctx.cameraFocus = { x: target.x, y: target.y };
    ctx.freshAppears.clear();
    return;
  }
  if (action.type === 'walk' && target.unpositioned) return;
  if (action.type === 'walk' || action.type === 'appear') {
    ctx.cast.set(action.target, {
      ...target, x: action.x, y: action.y,
      visible: action.type === 'appear' || target.visible,
      unpositioned: action.type === 'appear' ? false : target.unpositioned,
      candidatePositions: undefined,
    });
  }
  if (action.type === 'appear' && ctx.cameraFocus) {
    ctx.freshAppears.set(action.target, { x: action.x, y: action.y, camera: { ...ctx.cameraFocus } });
  }
  if (action.type === 'walk') {
    ctx.freshAppears.delete(action.target);
    if (action.followCamera) ctx.cameraFocus = { x: action.x, y: action.y };
  }
  if (action.type === 'show') ctx.cast.set(action.target, { ...target, visible: true });
  if (action.type === 'leave') {
    ctx.freshAppears.delete(action.target);
    ctx.cast.set(action.target, { ...target, visible: false });
  }
}

function visitPerformanceAction(ctx: ScriptValidationContext, action: PerformanceAction, validateEnd = true): void {
  if (action.type === 'parallel') {
    const children = flattenStoryActions(action.actions);
    const before = new Map(ctx.cast);
    const beforeCamera = ctx.cameraFocus ? { ...ctx.cameraFocus } : undefined;
    const beforeFresh = new Map(ctx.freshAppears);
    const resetSubState = () => {
      ctx.cast.clear(); for (const [id, member] of before) ctx.cast.set(id, member);
      ctx.cameraFocus = beforeCamera ? { ...beforeCamera } : undefined;
      ctx.freshAppears.clear(); for (const [id, entry] of beforeFresh) ctx.freshAppears.set(id, entry);
    };
    for (const child of children) { resetSubState(); visitPerformanceAction(ctx, child, false); }
    resetSubState();
    for (const child of children) applyActionPosition(ctx, child);
    validateCastPositions(ctx);
    return;
  }
  if (action.type === 'sound') { ensureScript(ctx, !ctx.audio || ctx.audio.effects[action.sound], `音效缺失 ${action.sound}`); return; }
  if (action.type === 'music') { ensureScript(ctx, action.sound === null || !ctx.audio || ctx.audio.music[action.sound], `音乐缺失 ${action.sound}`); return; }
  if (action.type === 'stage') { validateStageAction(ctx, action); return; }
  if (action.type === 'instant-message') {
    const unexpected = findUnexpectedMarkup(action.text);
    ensureScript(ctx, !unexpected.length, `即时提示残留未解析控制码 ${unexpected.join('、')}：${action.text}`);
    return;
  }
  if (action.type === 'location-effect') { ensureScript(ctx, !!ctx.world.storyEffects?.[action.effect]?.clips.default, `特效缺失 ${action.effect}`); return; }
  if (action.type === 'map-effect') { ensureScript(ctx, typeof action.enabled === 'boolean', '地图效果开关状态无效'); return; }
  if (action.type === 'world-object') {
    if (action.command.kind === 'place') {
      const entity = action.command.entity;
      ensureScript(ctx, ctx.world.actors[entity.actor], `人物资源缺失 ${entity.actor}`);
      if (ctx.maps) {
        if (ctx.mapId) {
          ensureScript(ctx, entity.map === ctx.mapId,
            `场景物件摆放地图与舞台不一致 ${entity.id}（声明 ${entity.map}，舞台 ${ctx.mapId}）`);
        }
        const mapId = action.command.mapFromStage && ctx.mapId ? ctx.mapId : entity.map;
        const map = ctx.maps.get(mapId);
        ensureScript(ctx, map, `地图未载入 ${mapId}`);
        ensureScript(ctx, entity.x >= 0 && entity.x < map.width && entity.y >= 0 && entity.y < map.height,
          `场景物件坐标越界 ${entity.id} (${entity.x},${entity.y})，地图 ${mapId} (${map.width}×${map.height})`);
      }
    }
    if (action.target) ensureScript(ctx, ctx.cast.has(action.target), `人物未出场 ${action.target}`);
    applyActionPosition(ctx, action);
    return;
  }
  if (action.type === 'camera-point') { applyActionPosition(ctx, action); return; }
  if (!('target' in action)) return;
  const target = ctx.cast.get(action.target);
  ensureScript(ctx, target, `人物未出场 ${action.target}`);
  if (action.type === 'effect') ensureScript(ctx, ctx.world.storyEffects?.[action.effect]?.clips.default, `特效缺失 ${action.effect}`);
  if (action.type === 'walk' || action.type === 'pose') {
    const pose = action.type === 'walk' ? 'walk' : action.pose;
    for (const facing of ['north', 'south', 'east', 'west']) {
      ensureScript(ctx, ctx.world.actors[target.actor].clips[`${pose}-${facing}` as ClipName], `动作缺失 ${target.actor}/${pose}-${facing}`);
    }
  }
  if (action.type === 'appear' && ctx.maps) {
    const map = ctx.maps.get(ctx.mapId)!;
    ensureScript(ctx, action.x >= 0 && action.x < map.width && action.y >= 0 && action.y < map.height,
      `人物出场坐标越界 ${action.target} (${action.x},${action.y})，地图 ${ctx.mapId} (${map.width}×${map.height})`);
  }
  if (action.type === 'walk' && ctx.maps && !target.unpositioned) {
    const starts = target.candidatePositions ?? [target];
    for (const start of starts) {
      const path = ctx.navigation!.path({
        shape: () => ctx.world.actors[target.actor],
        position: () => start,
        enabled: () => true,
        ghost: () => true,
      }, action);
      ensureScript(ctx, path, `道路不可达 ${action.target} (${start.x},${start.y}) → (${action.x},${action.y})`);
    }
    const fresh = ctx.freshAppears.get(action.target);
    if (fresh) {
      const appearDist = Math.abs(fresh.x - fresh.camera.x) + Math.abs(fresh.y - fresh.camera.y);
      const walkDist = Math.abs(action.x - fresh.camera.x) + Math.abs(action.y - fresh.camera.y);
      const span = Math.abs(action.x - fresh.x) + Math.abs(action.y - fresh.y);
      ensureScript(ctx, !(appearDist > 160 && walkDist < appearDist && span >= 160),
        `人物出场位置偏离当前镜头并触发长距离折返走位 ${action.target} (${fresh.x},${fresh.y}) → (${action.x},${action.y})，镜头 (${fresh.camera.x},${fresh.camera.y})`);
    }
  }
  applyActionPosition(ctx, action);
  if (validateEnd) validateCastPositions(ctx);
}

function cloneMember(member: ScriptValidationMember): ScriptValidationMember {
  return member.candidatePositions
    ? { ...member, candidatePositions: member.candidatePositions.map(pos => ({ ...pos })) }
    : { ...member };
}

function captureScriptState(ctx: ScriptValidationContext): ScriptStageState {
  return {
    map: ctx.mapId,
    ...(ctx.cameraFocus ? { camera: { ...ctx.cameraFocus } } : {}),
    members: [...ctx.cast].map(([id, member]) => [id, cloneMember(member)]),
  };
}

function restoreScriptState(ctx: ScriptValidationContext, state: ScriptStageState): void {
  ctx.mapId = state.map;
  ctx.cameraFocus = state.camera ? { ...state.camera } : undefined;
  ctx.freshAppears.clear();
  ctx.cast.clear();
  ctx.navigation = undefined;
  for (const [id, member] of state.members) ctx.cast.set(id, cloneMember(member));
  if (ctx.maps && ctx.cast.size) {
    ctx.navigation = getNavigation(ctx, ctx.mapId);
  }
}

function validateNodePresentation(ctx: ScriptValidationContext, node: Campaign['scripts'][string]['nodes'][number]): void {
  if (node.stage) visitPerformanceAction(ctx, node.stage);
  const validateMarkup = (label: string, text: string | undefined): void => {
    if (!text) return;
    const unexpected = findUnexpectedMarkup(text);
    ensureScript(ctx, !unexpected.length, `${label}残留未解析控制码 ${unexpected.join('、')}：${text}`);
  };
  const validateLine = (line: DialogueLine): void => {
    ensureScript(ctx, !line.actor || ctx.world.actors[line.actor], `对白人物缺失 ${line.actor}`);
    ensureScript(ctx, !line.portrait || ctx.world.portraits[line.portrait], `对白立绘缺失 ${line.portrait}`);
    if (line.presentation === 'screen' || line.presentation === 'narration') {
      ensureScript(ctx, line.actor === null, `旁白不应指定人物 ${line.actor}`);
      ensureScript(ctx, line.portrait == null, `旁白不应携带立绘 ${line.portrait}`);
      ensureScript(ctx, line.speaker === '', `旁白不应设置说话人 ${line.speaker}`);
    }
    validateMarkup('对白', line.text);
  };
  for (const action of node.presentation) {
    if (action.type === 'dialogue') { ctx.freshAppears.clear(); validateLine(action); }
    else if (action.type === 'choice') {
      ctx.freshAppears.clear();
      validateMarkup('选项提示', action.prompt);
      validateMarkup('选项说明', action.description);
      for (const option of action.options) validateMarkup('选项标签', option.label);
      action.options.flatMap(option => option.lines ?? []).forEach(validateLine);
    } else if (action.type === 'quest-popup') {
      ctx.freshAppears.clear();
      const quest = ctx.campaign.quests.find(q => q.id === action.quest);
      ensureScript(ctx, quest?.journal !== false, `日志外任务不应有任务面板 ${action.quest}`);
    } else visitPerformanceAction(ctx, action);
  }
}

function validateScriptPerformance(
  name: string, world: WorldIndex, campaign: Campaign, caches: SharedValidationCaches,
  maps?: ReadonlyMap<string, WorldMap>, audio?: Pick<AudioCatalog, 'music' | 'effects'>,
): void {
  const ctx: ScriptValidationContext = {
    ...caches,
    name, world, campaign, maps, audio, mapId: '',
    cast: new Map(), freshAppears: new Map(),
  };
  const pending: { reference: StoryNodeRef; state: ScriptStageState; stack: StoryNodeRef[] }[] = [
    { reference: { script: name, node: campaign.scripts[name].entry }, state: captureScriptState(ctx), stack: [] },
  ];
  const seen = new Set<string>();
  let visits = 0;
  while (pending.length) {
    const { reference, state, stack } = pending.pop()!;
    const identity = JSON.stringify([reference.script, reference.node, stack, state]);
    if (seen.has(identity)) continue;
    seen.add(identity);
    restoreScriptState(ctx, state);
    ensureScript(ctx, ++visits <= MAX_BRANCH_VISITS, '演出分支校验超过节点限制');
    const node = campaign.scripts[reference.script]?.nodes.find(entry => entry.id === reference.node);
    ensureScript(ctx, node, `剧情节点缺失 ${reference.script}/${reference.node}`);
    validateNodePresentation(ctx, node);
    const clearsStage = node.exit.type === 'waitEncounter'
      || node.commands.some(command => command.type === 'travel' || (command.type === 'world' && command.command.kind === 'travel'));
    if (clearsStage) {
      ctx.mapId = '';
      ctx.cast.clear();
      ctx.cameraFocus = undefined;
      ctx.freshAppears.clear();
      ctx.navigation = undefined;
    }
    const after = captureScriptState(ctx);
    if (node.exit.type === 'call') {
      ensureScript(ctx, stack.length < MAX_STORY_CALL_DEPTH, '剧情调用层级超过限制');
      pending.push({ reference: node.exit.target, state: after, stack: [...stack, node.exit.then] });
    } else if (node.exit.type === 'end' && stack.length) {
      pending.push({ reference: stack.at(-1)!, state: after, stack: stack.slice(0, -1) });
    } else {
      for (const target of storyExitTargets(node.exit)) pending.push({ reference: target, state: after, stack });
    }
  }
}

function findUnreachableScriptNodes(campaign: Campaign): { script: string; nodes: string[] }[] {
  const reachable = new Set<string>();
  const nodeKey = (ref: StoryNodeRef): string => JSON.stringify([ref.script, ref.node]);
  const queue: StoryNodeRef[] = Object.entries(campaign.scripts)
    .map(([script, definition]) => ({ script, node: definition.entry }));
  while (queue.length) {
    const ref = queue.pop()!;
    const key = nodeKey(ref);
    if (reachable.has(key)) continue;
    reachable.add(key);
    const node = campaign.scripts[ref.script]?.nodes.find(entry => entry.id === ref.node);
    if (!node) continue;
    for (const target of storyExitTargets(node.exit)) queue.push(target);
  }
  const unreachable: { script: string; nodes: string[] }[] = [];
  for (const [script, definition] of Object.entries(campaign.scripts)) {
    const missing = definition.nodes
      .filter(node => !reachable.has(nodeKey({ script, node: node.id })))
      .map(node => node.id);
    if (missing.length) unreachable.push({ script, nodes: missing });
  }
  return unreachable;
}

/** 核对剧本引用与静态走位合法性；传入 report 时收集全部剧本错误后继续。 */
export function validateStoryPerformance(
  world: WorldIndex, campaign: Campaign,
  maps?: ReadonlyMap<string, WorldMap>, audio?: Pick<AudioCatalog, 'music' | 'effects'>,
  report?: (error: Error) => void,
): void {
  validateQuestTextMarkup(campaign.quests);
  const caches: SharedValidationCaches = {
    worldMapIds: new Set(world.maps.map(map => map.id)),
    navigationCache: new Map(),
    candidatesCache: new Map(),
    scriptPlacesByMap: collectScriptPlacesByMap(campaign),
  };
  for (const name of Object.keys(campaign.scripts)) {
    try {
      validateScriptPerformance(name, world, campaign, caches, maps, audio);
    } catch (error) {
      if (!report) throw error;
      report(error instanceof Error ? error : new Error(String(error)));
    }
  }
  for (const { script, nodes } of findUnreachableScriptNodes(campaign)) {
    const error = new Error(`剧情 ${script}: 存在不可达节点 ${nodes.join('、')}`);
    if (!report) throw error;
    report(error);
  }
}
