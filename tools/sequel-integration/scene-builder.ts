import type {
  ChoiceOption,
  DialogueAction,
  Facing,
  WorldIndex,
} from '../../src/domain/content.ts';
import type {
  StoryCommand,
  StoryNode,
  StoryNodeRef,
  StoryScript,
} from '../../src/domain/story-graph.ts';
import type {
  StoryCastMember,
  StoryStage,
} from '../../src/domain/story-performance.ts';
import type { StoryEncounter } from '../../src/domain/story-world.ts';
import type {
  EpilogueCard,
  SequelScene,
  SequelScriptBlock,
} from '../warrior-viewer/sequel/types.ts';
import {
  resolveBranchCondition,
  resolveChoiceOptionFlags,
  resolveConditionKey,
} from './branch-conditions.ts';
import type { MapPlacementResolver, TilePoint } from './map-resolver.ts';
import { getSpeakerFromCastName, type WorldBindings } from './world-bindings.ts';

type PresentationAction = StoryNode['presentation'][number];

export interface ScriptCompileMetrics {
  dialogueLines: number;
  choices: number;
  branches: number;
  flagsWritten: Set<string>;
}

interface CompiledScriptResult {
  readonly script: StoryScript;
  readonly firstStageMap: string;
  readonly firstPlayerAnchor: TilePoint;
  readonly lastStageMap: string;
  readonly lastPlayerAnchor: TilePoint;
}

interface LandingStageSpec {
  readonly map: string;
  readonly x: number;
  readonly y: number;
  readonly facing: Facing;
}

interface CompileScriptOptions {
  readonly scriptId: string;
  readonly eventId: string;
  readonly scenes: readonly SequelScene[];
  readonly world: WorldIndex;
  readonly bindings: WorldBindings;
  readonly resolver: MapPlacementResolver;
  readonly metrics: ScriptCompileMetrics;
  readonly finalCommands?: readonly StoryCommand[];
  readonly finalPopup?: { readonly kind: 'start' | 'complete'; readonly quest: string };
  readonly epilogueCards?: readonly EpilogueCard[];
  readonly landingStage?: LandingStageSpec;
  readonly fallbackReturnMapId?: string;
  readonly trailingEncounter?: {
    readonly id: string;
    readonly map: string;
    readonly spawns: readonly string[];
  };
}

export function ensureActorPlaceable(
  mapId: string,
  actorId: string,
  point: TilePoint,
  world: WorldIndex,
  resolver: MapPlacementResolver,
): TilePoint {
  const actorDef = world.actors[actorId];
  const map = resolver.loadMap(mapId);
  const nav = resolver.getNavigation(mapId);
  const inBounds = (p: TilePoint): boolean => p.x >= 0 && p.x < map.width && p.y >= 0 && p.y < map.height;

  if (inBounds(point) && nav.canPlace(actorDef, point)) {
    return { x: point.x, y: point.y };
  }
  const nearest = nav.nearest(actorDef, point);
  if (nearest && inBounds(nearest) && nav.canPlace(actorDef, nearest)) {
    return { x: nearest.x, y: nearest.y };
  }
  throw new Error(`地图 "${mapId}" 上演员 "${actorId}" 在 (${point.x},${point.y}) 附近找不到可站立点`);
}

function sceneHasKiyan(scene: SequelScene): boolean {
  return scene.cast.some(raw => getSpeakerFromCastName(raw) === '凯恩');
}

function findFirstNonKiyanSpeaker(blocks: readonly SequelScriptBlock[]): string | undefined {
  for (const block of blocks) {
    if (block.kind === 'dialogue') {
      const name = getSpeakerFromCastName(block.speaker);
      if (name && name !== '凯恩') return name;
    } else if (block.kind === 'choice') {
      for (const option of block.options) {
        const found = findFirstNonKiyanSpeaker(option.blocks);
        if (found) return found;
      }
    } else if (block.kind === 'branch') {
      const found =
        findFirstNonKiyanSpeaker(block.blocks) ??
        (block.otherwise ? findFirstNonKiyanSpeaker(block.otherwise) : undefined);
      if (found) return found;
    }
  }
  return undefined;
}

export function findLeadSpeaker(scenes: readonly SequelScene[]): string | undefined {
  for (const scene of scenes) {
    for (const rawCast of scene.cast) {
      const name = getSpeakerFromCastName(rawCast);
      if (name && name !== '凯恩') return name;
    }
    const fromBlocks = findFirstNonKiyanSpeaker(scene.blocks);
    if (fromBlocks) return fromBlocks;
  }
  return undefined;
}

export function selectLeadSpeaker(scenes: readonly SequelScene[], context: string): string {
  const speaker = findLeadSpeaker(scenes);
  if (!speaker) {
    throw new Error(`续篇场景（${context}）缺少非凯恩角色，无法确定关键 NPC 演员`);
  }
  return speaker;
}

function collectSceneCastActors(
  scene: SequelScene,
  bindings: WorldBindings,
): { speaker: string; actor: string }[] {
  const seenSpeakers = new Set<string>();
  const result: { speaker: string; actor: string }[] = [];

  for (const raw of scene.cast) {
    const canonical = getSpeakerFromCastName(raw);
    if (!canonical || canonical === '凯恩' || seenSpeakers.has(canonical)) continue;
    seenSpeakers.add(canonical);
    const resolved = bindings.resolveSpeakerActor(canonical);
    result.push({ speaker: canonical, actor: resolved.actor });
  }
  return result;
}

function buildSceneStagePresentation(
  scene: SequelScene,
  stagePrefix: string,
  world: WorldIndex,
  bindings: WorldBindings,
  resolver: MapPlacementResolver,
): { actions: PresentationAction[]; mapId: string; playerAnchor: TilePoint; hasKiyan: boolean } {
  const mapId = bindings.resolveMapId(scene.map);
  const hasKiyan = sceneHasKiyan(scene);
  const castActors = collectSceneCastActors(scene, bindings);
  const layout = resolver.findStageLayout(mapId, castActors.length);
  if (layout.cast.length !== castActors.length) {
    throw new Error(
      `地图 "${mapId}" 舞台布局槽位数（${layout.cast.length}）与角色数（${castActors.length}）不一致`,
    );
  }
  const playerAnchor = ensureActorPlaceable(mapId, 'kiyan', layout.player, world, resolver);

  const cast: StoryCastMember[] = castActors.map((entry, idx) => {
    const safeSpot = ensureActorPlaceable(mapId, entry.actor, layout.cast[idx]!, world, resolver);
    const alias = `${stagePrefix}-c${idx}`;
    return {
      id: alias,
      actor: entry.actor,
      characterId: alias,
      authority: 'story',
      x: safeSpot.x,
      y: safeSpot.y,
      facing: 'south',
      visible: true,
    };
  });

  const stage: StoryStage = {
    type: 'stage',
    map: mapId,
    x: playerAnchor.x,
    y: playerAnchor.y,
    facing: 'south',
    playerVisible: hasKiyan,
    cast,
    resetActors: true,
  };

  return {
    mapId,
    playerAnchor,
    hasKiyan,
    actions: [
      stage,
      { type: 'camera', target: 'player', motion: 'cut' },
      { type: 'fade', opacity: 0, color: 0, durationMs: 400 },
    ],
  };
}

function compileDialogueAction(
  speaker: string,
  text: string,
  bindings: WorldBindings,
): DialogueAction {
  const canonical = getSpeakerFromCastName(speaker);
  const resolved = bindings.resolveSpeakerActor(canonical);
  return {
    type: 'dialogue',
    speaker: canonical,
    text: text.trim(),
    actor: resolved.actor,
    portrait: resolved.portrait,
  };
}

function compileNarrationAction(
  kind: 'narration' | 'screen',
  text: string,
): DialogueAction {
  return {
    type: 'dialogue',
    speaker: '',
    text: text.trim(),
    actor: null,
    portrait: null,
    presentation: kind,
  };
}

class NodeGraphBuilder {
  readonly nodes: StoryNode[] = [];
  private nextId = 0;
  private choiceCounter = 0;
  private readonly scriptId: string;
  private readonly bindings: WorldBindings;
  private readonly metrics: ScriptCompileMetrics;

  constructor(
    scriptId: string,
    bindings: WorldBindings,
    metrics: ScriptCompileMetrics,
  ) {
    this.scriptId = scriptId;
    this.bindings = bindings;
    this.metrics = metrics;
  }

  addNode(node: Omit<StoryNode, 'id'>, explicitId?: string): StoryNodeRef {
    const id = explicitId ?? `n-${this.nextId++}`;
    this.nodes.push({ id, ...node });
    return { script: this.scriptId, node: id };
  }

  compileBlocks(
    blocks: readonly SequelScriptBlock[],
    nextRef: StoryNodeRef,
    leadingPresentation: readonly PresentationAction[] = [],
    leadingCommands: readonly StoryCommand[] = [],
  ): StoryNodeRef {
    const presentation: PresentationAction[] = [...leadingPresentation];
    const commands: StoryCommand[] = [...leadingCommands];

    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i]!;
      if (block.kind === 'dialogue') {
        presentation.push(compileDialogueAction(block.speaker, block.text, this.bindings));
        this.metrics.dialogueLines++;
        continue;
      }
      if (block.kind === 'narration' || block.kind === 'screen') {
        presentation.push(compileNarrationAction(block.kind, block.text));
        this.metrics.dialogueLines++;
        continue;
      }
      if (block.kind === 'direction') {
        presentation.push({ type: 'wait', durationMs: 240 });
        continue;
      }

      const tail = blocks.slice(i + 1);
      const afterRef = tail.length ? this.compileBlocks(tail, nextRef) : nextRef;

      if (block.kind === 'choice') {
        return this.emitChoice(block, presentation, commands, afterRef);
      }
      if (block.kind === 'branch') {
        return this.emitBranch(block, presentation, commands, afterRef);
      }
      throw new Error(`未支持的续篇剧本块类型：${block.kind}`);
    }

    if (presentation.length === 0 && commands.length === 0) {
      return nextRef;
    }
    return this.addNode({
      presentation,
      commands,
      exit: { type: 'next', target: nextRef },
    });
  }

  private emitChoice(
    block: Extract<SequelScriptBlock, { kind: 'choice' }>,
    beforePresentation: PresentationAction[],
    beforeCommands: StoryCommand[],
    afterRef: StoryNodeRef,
  ): StoryNodeRef {
    this.metrics.choices++;
    const choiceIndex = this.choiceCounter++;
    const prompt = block.prompt.trim();
    const options: ChoiceOption[] = [];
    const cases: Record<string, StoryNodeRef> = {};
    const unlockKeys = new Set<string>();
    const ungatedIndices: number[] = [];

    for (let optIdx = 0; optIdx < block.options.length; optIdx++) {
      const option = block.options[optIdx]!;
      const value = `opt-${optIdx}`;
      options.push({ value, label: option.label.trim() });
      const flags = resolveChoiceOptionFlags(option);
      const flagCommands: StoryCommand[] = flags.map(flag => {
        this.metrics.flagsWritten.add(flag);
        return { type: 'flag', flag, value: true };
      });
      cases[value] = this.compileBlocks(option.blocks, afterRef, [], flagCommands);
      if (option.unlockConditionKey) unlockKeys.add(option.unlockConditionKey);
      else ungatedIndices.push(optIdx);
    }

    if (unlockKeys.size > 0) {
      if (unlockKeys.size > 1) {
        throw new Error(`续篇脚本 "${this.scriptId}" 同一抉择块暂不支持多个不同解锁条件键：${[...unlockKeys].join(', ')}`);
      }
      if (ungatedIndices.length === 0) {
        throw new Error(`续篇脚本 "${this.scriptId}" 抉择块至少需要一个无条件保底选项`);
      }
      const gateKey = [...unlockKeys][0]!;
      this.metrics.branches++;
      const fullChoiceId = `choice-${this.scriptId}-${choiceIndex}`;
      const baseChoiceId = `choice-${this.scriptId}-${choiceIndex}-base`;
      const baseOptions = ungatedIndices.map(idx => options[idx]!);
      const baseCases: Record<string, StoryNodeRef> = {};
      for (const idx of ungatedIndices) {
        const value = `opt-${idx}`;
        baseCases[value] = cases[value]!;
      }

      const fullChoiceRef = this.addNode({
        presentation: [{ type: 'choice', prompt, options }],
        commands: [],
        exit: { type: 'choice', choice: fullChoiceId, cases },
      });
      const baseChoiceRef = this.addNode({
        presentation: [{ type: 'choice', prompt, options: baseOptions }],
        commands: [],
        exit: { type: 'choice', choice: baseChoiceId, cases: baseCases },
      });
      return this.addNode({
        presentation: beforePresentation,
        commands: beforeCommands,
        exit: {
          type: 'branch',
          condition: resolveConditionKey(gateKey),
          then: fullChoiceRef,
          otherwise: baseChoiceRef,
        },
      });
    }

    const choiceId = `choice-${this.scriptId}-${choiceIndex}`;
    const choiceRef = this.addNode({
      presentation: [{ type: 'choice', prompt, options }],
      commands: [],
      exit: { type: 'choice', choice: choiceId, cases },
    });

    if (beforePresentation.length === 0 && beforeCommands.length === 0) {
      return choiceRef;
    }
    return this.addNode({
      presentation: beforePresentation,
      commands: beforeCommands,
      exit: { type: 'next', target: choiceRef },
    });
  }

  private emitBranch(
    block: Extract<SequelScriptBlock, { kind: 'branch' }>,
    beforePresentation: PresentationAction[],
    beforeCommands: StoryCommand[],
    afterRef: StoryNodeRef,
  ): StoryNodeRef {
    this.metrics.branches++;
    const condition = resolveBranchCondition(block);
    const thenRef = this.compileBlocks(block.blocks, afterRef);
    const elseRef = block.otherwise?.length
      ? this.compileBlocks(block.otherwise, afterRef)
      : afterRef;

    return this.addNode({
      presentation: beforePresentation,
      commands: beforeCommands,
      exit: {
        type: 'branch',
        condition,
        then: thenRef,
        otherwise: elseRef,
      },
    });
  }
}

function epilogueCardAction(card: EpilogueCard, metrics: ScriptCompileMetrics): PresentationAction {
  metrics.dialogueLines++;
  return compileNarrationAction('screen', `【${card.character} · ${card.role}】\n${card.text}`);
}

function compileEpilogueCards(
  builder: NodeGraphBuilder,
  cards: readonly EpilogueCard[],
  afterRef: StoryNodeRef,
  metrics: ScriptCompileMetrics,
): StoryNodeRef {
  let nextRef = afterRef;
  let pendingPlain: PresentationAction[] = [];

  const flushPlain = (): void => {
    if (pendingPlain.length === 0) return;
    nextRef = builder.addNode({
      presentation: pendingPlain,
      commands: [],
      exit: { type: 'next', target: nextRef },
    });
    pendingPlain = [];
  };

  for (let index = cards.length - 1; index >= 0; index--) {
    const card = cards[index]!;
    if (card.variants?.length) {
      flushPlain();
      for (let v = card.variants.length - 1; v >= 0; v--) {
        const variant = card.variants[v]!;
        const thenRef = variant.then
          ? builder.addNode({
              presentation: [epilogueCardAction(variant.then, metrics)],
              commands: [],
              exit: { type: 'next', target: nextRef },
            })
          : nextRef;
        const elseRef = variant.otherwise
          ? builder.addNode({
              presentation: [epilogueCardAction(variant.otherwise, metrics)],
              commands: [],
              exit: { type: 'next', target: nextRef },
            })
          : nextRef;
        metrics.branches++;
        nextRef = builder.addNode({
          presentation: [],
          commands: [],
          exit: {
            type: 'branch',
            condition: resolveConditionKey(variant.conditionKey),
            then: thenRef,
            otherwise: elseRef,
          },
        });
      }
      continue;
    }

    pendingPlain.unshift(epilogueCardAction(card, metrics));
  }

  flushPlain();
  return nextRef;
}

function resolveEffectiveLandingStage(
  scriptId: string,
  scenes: readonly SequelScene[],
  stageInfos: readonly { mapId: string; playerAnchor: TilePoint; hasKiyan: boolean }[],
  explicitLanding: LandingStageSpec | undefined,
  fallbackReturnMapId: string | undefined,
  resolver: MapPlacementResolver,
): LandingStageSpec | undefined {
  if (explicitLanding) return explicitLanding;
  const lastScene = scenes.at(-1)!;
  const lastInfo = stageInfos.at(-1)!;
  if (lastScene.phase !== 'interlude' && lastInfo.hasKiyan) {
    return undefined;
  }

  for (let i = scenes.length - 1; i >= 0; i--) {
    if (scenes[i]!.phase !== 'interlude' && stageInfos[i]!.hasKiyan) {
      return {
        map: stageInfos[i]!.mapId,
        x: stageInfos[i]!.playerAnchor.x,
        y: stageInfos[i]!.playerAnchor.y,
        facing: 'south',
      };
    }
  }
  if (fallbackReturnMapId) {
    const layout = resolver.findStageLayout(fallbackReturnMapId, 0);
    return {
      map: fallbackReturnMapId,
      x: layout.player.x,
      y: layout.player.y,
      facing: 'south',
    };
  }
  throw new Error(`续篇脚本 "${scriptId}" 以非凯恩幕间场景结尾，但未提供返回地图`);
}

export function compileScenesToScript(options: CompileScriptOptions): CompiledScriptResult {
  const {
    scriptId,
    eventId,
    scenes,
    world,
    bindings,
    resolver,
    metrics,
    finalCommands = [],
    finalPopup,
    epilogueCards,
    landingStage,
    fallbackReturnMapId,
    trailingEncounter,
  } = options;

  if (scenes.length === 0) {
    throw new Error(`续篇脚本 "${scriptId}" 缺少演出场景`);
  }
  if (trailingEncounter && epilogueCards?.length) {
    throw new Error(`续篇脚本 "${scriptId}" 不能同时配置尾随遭遇战与尾声卡片`);
  }

  const builder = new NodeGraphBuilder(scriptId, bindings, metrics);
  const stageInfos = scenes.map((scene, index) =>
    buildSceneStagePresentation(scene, `seq-cast-${scriptId}-s${index}`, world, bindings, resolver),
  );
  const firstStage = stageInfos[0]!;
  const lastStage = stageInfos.at(-1)!;

  let tailRef: StoryNodeRef;
  if (trailingEncounter) {
    if (trailingEncounter.map !== lastStage.mapId) {
      throw new Error(
        `续篇脚本 "${scriptId}" 遭遇战地图 "${trailingEncounter.map}" 与末幕舞台 "${lastStage.mapId}" 不一致`,
      );
    }
    const wonRef = builder.addNode({ presentation: [], commands: [], exit: { type: 'end' } }, 'battle-won');
    const lostRef = builder.addNode({ presentation: [], commands: [], exit: { type: 'end' } }, 'battle-lost');
    const layout = resolver.findEncounterLayout(
      trailingEncounter.map,
      trailingEncounter.spawns.length,
      lastStage.playerAnchor,
    );
    const encounter: StoryEncounter = {
      id: trailingEncounter.id,
      map: trailingEncounter.map,
      mapFromStage: true,
      status: 'prepared',
      spawns: trailingEncounter.spawns.map((enemyId, index) => ({
        id: `enemy-${index}`,
        enemyId,
        x: layout.spawns[index]!.x,
        y: layout.spawns[index]!.y,
      })),
    };
    tailRef = builder.addNode(
      {
        presentation: [],
        commands: [...finalCommands],
        exit: {
          type: 'waitEncounter',
          encounter,
          outcomes: { won: wonRef, lost: lostRef },
        },
      },
      'done',
    );
  } else {
    const effectiveLanding = resolveEffectiveLandingStage(
      scriptId,
      scenes,
      stageInfos,
      landingStage,
      fallbackReturnMapId,
      resolver,
    );
    const terminalPresentation: PresentationAction[] = [];
    if (effectiveLanding) {
      const landingAnchor = ensureActorPlaceable(
        effectiveLanding.map,
        'kiyan',
        { x: effectiveLanding.x, y: effectiveLanding.y },
        world,
        resolver,
      );
      terminalPresentation.push(
        {
          type: 'stage',
          map: effectiveLanding.map,
          x: landingAnchor.x,
          y: landingAnchor.y,
          facing: effectiveLanding.facing,
          playerVisible: true,
          cast: [],
          resetActors: true,
        },
        { type: 'camera', target: 'player', motion: 'cut' },
        { type: 'fade', opacity: 0, color: 0, durationMs: 600 },
      );
    }
    if (finalPopup) {
      const popupRef = builder.addNode(
        {
          presentation: [{ type: 'quest-popup', kind: finalPopup.kind, quest: finalPopup.quest }],
          commands: [],
          exit: { type: 'end' },
        },
        'done',
      );
      tailRef = builder.addNode(
        {
          presentation: terminalPresentation,
          commands: [...finalCommands],
          exit: { type: 'next', target: popupRef },
        },
        'settle',
      );
    } else {
      tailRef = builder.addNode(
        {
          presentation: terminalPresentation,
          commands: [...finalCommands],
          exit: { type: 'end' },
        },
        'done',
      );
    }
  }

  let nextRef = epilogueCards?.length
    ? compileEpilogueCards(builder, epilogueCards, tailRef, metrics)
    : tailRef;
  for (let index = scenes.length - 1; index >= 0; index--) {
    const scene = scenes[index]!;
    const stageInfo = stageInfos[index]!;
    nextRef = builder.compileBlocks(scene.blocks, nextRef, stageInfo.actions, []);
  }

  const entryIndex = builder.nodes.findIndex(node => node.id === nextRef.node);
  const orderedNodes = entryIndex > 0
    ? [builder.nodes[entryIndex]!, ...builder.nodes.slice(0, entryIndex), ...builder.nodes.slice(entryIndex + 1)]
    : builder.nodes;

  return {
    script: {
      owner: { kind: 'event', event: eventId },
      entry: nextRef.node,
      nodes: orderedNodes,
    },
    firstStageMap: firstStage.mapId,
    firstPlayerAnchor: firstStage.playerAnchor,
    lastStageMap: lastStage.mapId,
    lastPlayerAnchor: lastStage.playerAnchor,
  };
}
