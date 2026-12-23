import type { ActorDefinition, AnimationClip, EntityPlacement, WorldMap } from '../../src/domain/content.ts';
import type { Campaign, CampaignQuest } from '../../src/domain/campaign.ts';
import type {
  OracleCheckContext,
  OracleContent,
  OracleCoverageLedger,
  OracleEntity,
  OracleObservation,
  OracleSceneActor,
  OracleSessionState,
  OracleStageObservation,
  OracleWorldCharacterObservation,
} from './playthrough-oracle-types.ts';
import { loadOfficialQuestContent, type OfficialQuestContent } from './quest-content.ts';

export interface CalibrationScenario {
  clean: OracleCheckContext;
  defect: OracleCheckContext;
}

export function makeClip(key: string, file = ''): AnimationClip {
  return {
    frameWidth: 16,
    frameHeight: 16,
    frames: 1,
    originX: 0.5,
    originY: 1,
    frameRate: 6,
    mirrorX: false,
    layers: [{ key, file, blend: 'normal' }],
  };
}

export function makeActor(id: string, extra: Partial<ActorDefinition> = {}): ActorDefinition {
  return {
    id,
    name: id,
    description: id,
    portrait: null,
    collision: { x: -8, y: -8, width: 16, height: 16 },
    clips: {
      'idle-south': makeClip(`${id}-idle-south`),
      'idle-north': makeClip(`${id}-idle-north`),
      'idle-east': makeClip(`${id}-idle-east`),
      'idle-west': makeClip(`${id}-idle-west`),
      ...(extra.clips ?? {}),
    },
    ...extra,
  };
}

export function makeMap(id: string, patch: Partial<WorldMap> = {}): WorldMap {
  const columns = patch.columns ?? 20;
  const rows = patch.rows ?? 20;
  const tileSize = patch.tileSize ?? 16;
  return {
    id,
    name: id,
    width: columns * tileSize,
    height: rows * tileSize,
    tileSize,
    columns,
    rows,
    ground: '',
    canopy: '',
    features: [],
    entities: [],
    exits: [],
    ...patch,
    blocked: patch.blocked ?? new Array(columns * rows).fill(false),
  };
}

export function makeCampaign(patch: Partial<Campaign> = {}): Campaign {
  return {
    version: 2,
    contentVersion: 1,
    start: { map: 'field', x: 24, y: 24, actor: 'hero', facing: 'south', script: 'intro' },
    scripts: {
      intro: { entry: 'n1', nodes: [{ id: 'n1', presentation: [], commands: [], exit: { type: 'end' } }] },
    },
    events: [],
    quests: [],
    questGroups: [],
    placements: [],
    ...patch,
  };
}

export function makeState(patch: Partial<OracleSessionState> = {}): OracleSessionState {
  return {
    quests: {},
    completedEvents: [],
    choices: {},
    flags: [],
    money: 0,
    itemCounts: {},
    partyMemberIds: [],
    storyEntities: [],
    mapVisit: 0,
    activeEncounters: [],
    ...patch,
  };
}

export interface MinimalContentOptions {
  map?: WorldMap;
  actors?: readonly ActorDefinition[];
  shopActors?: readonly string[];
  campaign?: Partial<Campaign>;
  wardrobe?: OracleContent['wardrobe'];
  extraMaps?: readonly WorldMap[];
}

export function minimalContent(options: MinimalContentOptions = {}): OracleContent {
  const map = options.map ?? makeMap('field');
  const actors = options.actors ?? [makeActor('hero'), makeActor('npc')];
  const actorMap = Object.fromEntries(actors.map(actor => [actor.id, actor]));
  const maps = new Map<string, WorldMap>([[map.id, map], ...(options.extraMaps ?? []).map(extra => [extra.id, extra] as [string, WorldMap])]);
  return {
    campaign: makeCampaign({
      ...(options.campaign ?? {}),
      start: { map: map.id, x: 24, y: 24, actor: 'hero', facing: 'south', script: 'intro', ...(options.campaign?.start ?? {}) },
    }),
    maps,
    world: {
      version: 1,
      maps: [...maps.keys()].map(id => ({ id, name: id, file: `content/maps/${id}.json` })),
      actors: actorMap,
      portraits: {},
      props: [],
    },
    storyClasses: { classes: [{ id: 'dark-knight' }] },
    shopActors: new Set(options.shopActors ?? []),
    ...(options.wardrobe ? { wardrobe: options.wardrobe } : {}),
  };
}

function mapRuntimeEntities(entities: readonly EntityPlacement[], visible = true): OracleEntity[] {
  return entities.map(entity => ({
    id: entity.id,
    actor: entity.actor,
    ...(entity.characterId !== undefined ? { characterId: entity.characterId } : {}),
    authority: entity.authority ?? 'static',
    x: entity.x,
    y: entity.y,
    ...(entity.facing !== undefined ? { facing: entity.facing } : {}),
    ...(entity.flip !== undefined ? { flip: entity.flip } : {}),
    visible,
    ...(entity.objective !== undefined ? { objective: entity.objective } : {}),
    ...(entity.hint !== undefined ? { hint: entity.hint } : {}),
    ...(entity.spring ? { spring: true } : {}),
  }));
}

function corridorMap(blockedColumn?: number): WorldMap {
  const columns = 10;
  const rows = 3;
  const blocked = new Array(columns * rows).fill(true);
  for (let col = 0; col < columns; col++) blocked[columns + col] = false;
  if (blockedColumn !== undefined) blocked[columns + blockedColumn] = true;
  return makeMap('field', { columns, rows, width: columns * 16, height: rows * 16, blocked });
}

function context(observation: OracleObservation, stepName: string): OracleCheckContext {
  return { observation, stepName };
}

function officialContent(): OracleContent {
  return loadOfficialQuestContent() as OfficialQuestContent;
}

/** 独立从官方 campaign.json 构造完整覆盖台账（不调用 oracle 推导函数）。 */
export function independentOfficialLedger(content: OracleContent = officialContent()): OracleCoverageLedger {
  const quests = content.campaign.quests.map(quest => quest.id);
  const repeats = content.campaign.quests.filter(quest => quest.repeat).map(quest => quest.id);
  const events = content.campaign.events.map(event => event.id);
  const choiceCases: string[] = [];
  const encounters = new Set<string>();
  const resets: string[] = [];
  const skipHandover: string[] = [];
  for (const [scriptId, script] of Object.entries(content.campaign.scripts)) {
    for (const node of script.nodes) {
      if (node.exit.type === 'choice') {
        for (const value of Object.keys(node.exit.cases)) {
          choiceCases.push(`${scriptId}/${node.id}:${node.exit.choice}=${value}`);
        }
      }
      if (node.exit.type === 'waitEncounter') encounters.add(node.exit.encounter.id);
      for (const command of node.commands) {
        if (command.type !== 'quest') continue;
        if (command.command.type === 'reset-side-quests') resets.push(`${scriptId}/${node.id}:reset-side-quests`);
        else if (command.command.type === 'reset') resets.push(`${scriptId}/${node.id}:reset:${command.command.quest}`);
        else if (command.command.type === 'script-complete' && command.command.skipHandover) {
          skipHandover.push(`${scriptId}/${node.id}:${command.command.quest}`);
        }
      }
    }
  }
  const endings = content.campaign.events
    .filter(event => {
      const script = content.campaign.scripts[event.script];
      return script?.nodes.some(node => node.commands.some(command =>
        command.type === 'flag' && command.flag.startsWith('story:sequel:ending-')));
    })
    .map(event => event.id);
  const classes = content.storyClasses.classes.map(entry => entry.id);
  return {
    quests,
    events,
    choiceCases,
    encounters: [...encounters],
    repeats,
    resets,
    skipHandover,
    endings,
    classes,
  };
}

function pathObstacleState(withBarrier: boolean): OracleSessionState {
  return makeState(withBarrier
    ? {
        activeEncounters: [{
          id: 'enc-gate',
          map: 'field',
          status: 'active',
          barriers: [{ id: 'gate', actor: 'barrier', x: 88, y: 24 }],
        }],
      }
    : {});
}

function barrierEntity(): OracleEntity {
  return {
    id: 'enc-gate:barrier:gate',
    actor: 'barrier',
    authority: 'story',
    x: 88,
    y: 24,
    visible: true,
  };
}

function buildPathScenario(): CalibrationScenario {
  const map = corridorMap();
  const content = minimalContent({ map, actors: [makeActor('hero'), makeActor('barrier')] });
  const clean: OracleObservation = {
    content,
    mapId: 'field',
    state: pathObstacleState(false),
    player: { x: 24, y: 24 },
    runtimeEntities: [],
    path: { target: { kind: 'region', region: { x: 112, y: 16, width: 32, height: 16 } } },
  };
  const defect: OracleObservation = {
    content,
    mapId: 'field',
    state: pathObstacleState(true),
    player: { x: 24, y: 24 },
    runtimeEntities: [barrierEntity()],
    path: { target: { kind: 'region', region: { x: 112, y: 16, width: 32, height: 16 } } },
  };
  return { clean: context(clean, 'path-clean'), defect: context(defect, 'path-barrier') };
}

function buildLeavePendingScenario(): CalibrationScenario {
  const content = minimalContent({ map: makeMap('field'), actors: [makeActor('hero'), makeActor('npc')] });
  const stage = (): OracleStageObservation => ({
    mapId: 'field',
    bindings: [['player', 'player'], ['lehman', 'world-lehman']],
    actors: [
      { id: 'player', ref: { source: 'party', memberId: 'player' }, actor: 'hero', x: 24, y: 24, facing: 'south', visible: true },
      {
        id: 'world-lehman',
        ref: { source: 'world', map: 'field', entityId: 'lehman-1' },
        actor: 'npc',
        authority: 'npc',
        x: 184,
        y: 248,
        facing: 'south',
        visible: true,
      },
    ],
    cast: [{ id: 'lehman', actor: 'npc', worldEntityId: 'lehman-1', x: 184, y: 248, facing: 'south', visible: false }],
  });
  const actions = [
    { type: 'leave' as const, target: 'lehman' },
    { type: 'appear' as const, target: 'lehman', x: 184, y: 248, facing: 'south' as const },
  ];
  const clean: OracleObservation = {
    content,
    mapId: 'field',
    state: makeState(),
    pendingEntrance: {
      stage: stage(),
      actionsAfterStage: actions,
      observedPendingAliases: ['lehman'],
      records: [{
        alias: 'lehman',
        sourceWorldCopy: true,
        appeared: false,
        before: { actorId: 'world-lehman', visible: false, stageHidden: true },
      }],
    },
  };
  const defect: OracleObservation = {
    content,
    mapId: 'field',
    state: makeState(),
    pendingEntrance: {
      stage: stage(),
      actionsAfterStage: actions,
      observedPendingAliases: [],
      records: [{
        alias: 'lehman',
        sourceWorldCopy: true,
        appeared: false,
        before: { actorId: 'world-lehman', visible: true, stageHidden: false },
      }],
    },
  };
  return { clean: context(clean, 'pending-clean'), defect: context(defect, 'pending-leave-bug') };
}

function buildRestoreStageHiddenScenario(): CalibrationScenario {
  const content = minimalContent({ map: makeMap('field'), actors: [makeActor('hero'), makeActor('npc')] });
  const base = (before: { visible: boolean; stageHidden: boolean }): OracleObservation => ({
    content,
    mapId: 'field',
    state: makeState(),
    pendingEntrance: {
      stage: {
        mapId: 'field',
        bindings: [['player', 'player'], ['saint', 'world-saint']],
        actors: [
          { id: 'player', ref: { source: 'party', memberId: 'player' }, actor: 'hero', x: 24, y: 24, facing: 'south', visible: true },
          {
            id: 'world-saint',
            ref: { source: 'world', map: 'field', entityId: 'saint-1' },
            actor: 'npc',
            authority: 'npc',
            x: 360,
            y: 136,
            facing: 'south',
            visible: before.visible,
            stageHidden: before.stageHidden,
          },
        ],
        cast: [{ id: 'saint', actor: 'npc', worldEntityId: 'saint-1', x: 360, y: 136, facing: 'south', visible: false }],
      },
      actionsAfterStage: [{ type: 'appear', target: 'saint', x: 360, y: 136, facing: 'south' }],
      observedPendingAliases: ['saint'],
      records: [{
        alias: 'saint',
        sourceWorldCopy: true,
        appeared: false,
        before: { actorId: 'world-saint', ...before },
      }],
    },
  });
  return {
    clean: context(base({ visible: false, stageHidden: true }), 'pending-restore-clean'),
    defect: context(base({ visible: true, stageHidden: false }), 'pending-restore-defect'),
  };
}

function buildProjectionScenario(): CalibrationScenario {
  const map = makeMap('field', {
    entities: [
      { id: 'hidden-npc', actor: 'npc', characterId: 'npc-hidden', authority: 'static', x: 40, y: 40 },
      { id: 'opened-chest', actor: 'chest', authority: 'static', x: 80, y: 40 },
      { id: 'pulled-sword', actor: 'sword', authority: 'static', x: 120, y: 40 },
      { id: 'fading-chest', actor: 'chest', authority: 'static', x: 160, y: 40 },
      { id: 'shown-npc', actor: 'npc', authority: 'static', x: 200, y: 40 },
      { id: 'alias-chest', actor: 'chest-alias', authority: 'static', x: 240, y: 40 },
      { id: 'world-ally', actor: 'ally', characterId: 'npc-ally', authority: 'static', x: 280, y: 40 },
    ],
  });
  const content = minimalContent({
    map,
    actors: [
      makeActor('hero'),
      makeActor('npc'),
      makeActor('chest', { chest: 'ordinary' }),
      makeActor('chest-alias'),
      makeActor('sword', { service: 'legendary-sword' }),
      makeActor('ally'),
    ],
    campaign: {
      entityRules: [{
        id: 'hide-hidden-npc',
        map: 'field',
        actor: 'npc',
        characterId: 'npc-hidden',
        condition: { type: 'flag', flag: 'show-npc', value: true },
      }],
      scripts: {
        intro: {
          entry: 'n1',
          nodes: [{
            id: 'n1',
            stage: {
              type: 'stage',
              map: 'field',
              x: 24,
              y: 24,
              facing: 'south',
              playerVisible: true,
              cast: [{ id: 'ally-cast', actor: 'ally', memberId: 'story-ally', characterId: 'npc-ally', x: 0, y: 0, facing: 'south', visible: true }],
            },
            presentation: [],
            commands: [],
            exit: { type: 'end' },
          }],
        },
      },
    },
  });
  const state = makeState({
    chests: { opened: ['field:opened-chest', 'field:fading-chest', 'field:alias-chest'], consumed: [] },
    pulledSwords: ['field:pulled-sword'],
    fadingEntityIds: ['fading-chest'],
    appearanceOverrides: { 'chest-alias': 'chest' },
    partyMemberIds: ['story-ally'],
  });
  const cleanVisible = mapRuntimeEntities(map.entities.filter(entity => entity.id === 'fading-chest' || entity.id === 'shown-npc'));
  const allProjected = mapRuntimeEntities(map.entities, true).map(entity => ({
    ...entity,
    visible: cleanVisible.some(visible => visible.id === entity.id),
  }));
  const clean: OracleObservation = {
    content,
    mapId: 'field',
    state,
    runtimeEntities: cleanVisible,
    projectedEntities: allProjected,
  };
  const defect: OracleObservation = {
    content,
    mapId: 'field',
    state,
    runtimeEntities: [...cleanVisible, ...mapRuntimeEntities(map.entities.filter(entity => entity.id === 'opened-chest'))],
    projectedEntities: allProjected.filter(entity => entity.id !== 'hidden-npc'),
  };
  return { clean: context(clean, 'projection-clean'), defect: context(defect, 'projection-mismatch') };
}

function buildEvent141Scenario(): CalibrationScenario {
  const content = officialContent();
  const base = (mapId: string): OracleObservation => ({
    content,
    mapId,
    state: makeState({ quests: { 'quest-80': 'completed', 'quest-83': 'active' } }),
    chain: {
      lastCompletion: { kind: 'event', id: 'event-141', mapId },
    },
  });
  return {
    clean: context(base('guardpost-floor-3-de2fa89d'), 'event-141-clean'),
    defect: context(base('ben-s-mansion-6cab4760'), 'event-141-hijack'),
  };
}

function buildChainSideMaskedScenario(): CalibrationScenario {
  const campaign = makeCampaign({
    quests: [
      { id: 'main-1', title: 'main-1', description: '', completion: 'story', goals: [], guidance: { available: '', active: '' }, progressText: '' },
      { id: 'main-2', title: 'main-2', description: '', completion: 'story', goals: [], completeScript: 'complete:main-2', guidance: { available: '', active: '' }, progressText: '' },
      { id: 'side-1', title: 'side-1', description: '', completion: 'story', goals: [], repeat: true, guidance: { available: '', active: '' }, progressText: '' },
    ] as CampaignQuest[],
    questGroups: [
      { id: 'main-group', title: 'main', kind: 'main', questIds: ['main-1', 'main-2'] },
      { id: 'side-group', title: 'side', kind: 'side', questIds: ['side-1'] },
    ],
    events: [
      { id: 'main-wait-event', source: 'region', script: 'intro', questIds: ['main-1'] },
      { id: 'side-wait-event', source: 'region', script: 'intro', questIds: ['side-1'] },
    ],
  });
  const content = minimalContent({ map: makeMap('field'), campaign });
  const clean: OracleObservation = {
    content,
    mapId: 'field',
    state: makeState({
      quests: { 'main-1': 'completed', 'main-2': 'available', 'side-1': 'available' },
      questCompletedCycles: { 'main-1': 1 },
      repeatCycles: { 'side-1': 1 },
    }),
    chain: {},
  };
  const defect: OracleObservation = {
    content,
    mapId: 'field',
    state: makeState({
      quests: { 'main-1': 'completed', 'main-2': 'locked', 'side-1': 'available' },
      questCompletedCycles: { 'main-1': 1 },
      repeatCycles: { 'side-1': 1 },
      activeEncounters: [{ id: 'residual-encounter', map: 'field', status: 'active' }],
      eventStatuses: { 'side-wait-event': 'waiting' },
      runningEventIds: ['side-wait-event'],
      waitingEventIds: ['side-wait-event'],
      waitingRuns: [{ id: 'side-run', eventId: 'side-wait-event', script: 'intro' }],
    }),
    chain: {},
  };
  return { clean: context(clean, 'chain-clean'), defect: context(defect, 'chain-side-masked') };
}

function buildLampMerchantDuplicateScenario(): CalibrationScenario {
  const content = minimalContent({
    map: makeMap('field'),
    actors: [makeActor('hero'), makeActor('chest', { chest: 'ordinary' }), makeActor('lamp-dealer')],
  });
  const chestActor: OracleSceneActor = {
    id: 'entity:chest-1',
    ref: { source: 'world', map: 'field', entityId: 'chest-1' },
    actor: 'chest',
    authority: 'static',
    x: 40,
    y: 40,
    facing: 'south',
    visible: true,
  };
  const base = (characters: readonly OracleWorldCharacterObservation[]): OracleObservation => ({
    content,
    mapId: 'field',
    state: makeState(),
    postStage: {
      mapId: 'field',
      released: true,
      stageLayerRemaining: false,
      sceneSnapshot: { map: 'field', actors: [chestActor] },
      worldCharacters: characters,
      fadingChestEntityIds: ['chest-1'],
    },
  });
  const chestWorld = {
    id: 'entity:chest-1',
    entityId: 'chest-1',
    ref: { source: 'world' as const, map: 'field', entityId: 'chest-1' },
    actor: 'chest',
    visible: true,
    bodyEnabled: true,
  };
  const lamp = {
    id: 'lamp-merchant-1',
    entityId: 'lamp-merchant-1',
    actorId: 'lamp-dealer',
    actor: 'lamp-dealer',
    visible: true,
    bodyEnabled: true,
  };
  return {
    clean: context(base([lamp, chestWorld]), 'post-stage-clean'),
    defect: context(base([lamp, { ...lamp, id: 'lamp-merchant-1:duplicate' }, chestWorld]), 'post-stage-duplicate'),
  };
}

function buildPostStageLivingScenario(): CalibrationScenario {
  const content = minimalContent({ map: makeMap('field'), actors: [makeActor('hero'), makeActor('ally'), makeActor('wolf')] });
  const base = (bodyEnabled: boolean): OracleObservation => ({
    content,
    mapId: 'field',
    state: makeState({ partyMemberIds: ['ally-1'] }),
    postStage: {
      mapId: 'field',
      released: true,
      stageLayerRemaining: false,
      sceneSnapshot: { map: 'field', actors: [] },
      worldCharacters: [
        { id: 'member:ally-1', ref: { source: 'party', memberId: 'ally-1' }, actor: 'ally', visible: true, bodyEnabled },
        { id: 'enemy:e-1', ref: { source: 'combat', map: 'field', enemyKey: 'e-1' }, actor: 'wolf', visible: true, bodyEnabled: true },
      ],
      livingPartyIds: ['ally-1'],
      livingEnemyKeys: ['e-1'],
    },
  });
  return {
    clean: context(base(true), 'post-stage-living-clean'),
    defect: context(base(false), 'post-stage-body-disabled'),
  };
}

function buildInteractionMarkerScenario(): CalibrationScenario {
  const truth = buildInteractionTruthTableScenario();
  const base = truth.clean.observation!;
  const withMarker = (marker: 'available' | 'ready'): OracleObservation => ({
    ...base,
    interaction: {
      ...base.interaction!,
      marker: { entityId: 'innkeeper-1', marker, iconMarker: marker, iconVisible: true },
    },
  });
  return {
    clean: context(withMarker('available'), 'interaction-marker-clean'),
    defect: context(withMarker('ready'), 'interaction-marker-wrong'),
  };
}

function buildInteractionQuestScriptWaitingScenario(): CalibrationScenario {
  const map = makeMap('field', {
    entities: [{ id: 'innkeeper-1', actor: 'innkeeper', authority: 'static', x: 88, y: 88 }],
  });
  const campaign = makeCampaign({
    quests: [{
      id: 'q-ready',
      title: 'q-ready',
      description: '',
      giver: 'innkeeper',
      delivery: 'innkeeper',
      completion: 'talk',
      completeScript: 'complete:q-ready',
      goals: [],
      guidance: { available: '', active: '' },
      progressText: '',
    }] as CampaignQuest[],
  });
  const content = minimalContent({
    map,
    actors: [makeActor('hero'), makeActor('innkeeper', { service: 'innkeeper', description: 'innkeeper' })],
    campaign,
  });
  const base = (actionKind: string): OracleObservation => ({
    content,
    mapId: 'field',
    state: makeState({
      quests: { 'q-ready': 'ready' },
      waitingRuns: [{ id: 'run-1', script: 'complete:q-ready', encounterId: 'enc-1' }],
      activeEncounters: [{ id: 'enc-1', map: 'field', status: 'active' }],
    }),
    player: { x: 24, y: 88 },
    runtimeEntities: mapRuntimeEntities(map.entities),
    interaction: {
      targetEntityId: 'innkeeper-1',
      actualActionKind: actionKind,
      probedCells: [{ x: 72, y: 88, actualSelectedEntityId: 'innkeeper-1' }],
    },
  });
  return {
    clean: context(base('innkeeper'), 'interaction-wait-clean'),
    defect: context(base('story'), 'interaction-wait-defect'),
  };
}

function buildEncounterDefinitionProjectionScenario(): CalibrationScenario {
  const map = makeMap('field', {
    entities: [{ id: 'npc-1', actor: 'npc', characterId: 'npc-hidden', authority: 'static', x: 40, y: 40 }],
  });
  const content = minimalContent({
    map,
    actors: [makeActor('hero'), makeActor('npc')],
    campaign: {
      entityRules: [{
        id: 'show-after-encounter-win',
        map: 'field',
        actor: 'npc',
        characterId: 'npc-hidden',
        condition: { type: 'encounter', encounter: 'enc-def', status: 'won' },
      }],
    },
  });
  const base = (withDefinitionId: boolean): OracleObservation => ({
    content,
    mapId: 'field',
    state: makeState({
      encounterStatuses: withDefinitionId
        ? { 'run-1': 'won', 'enc-def': 'won' }
        : { 'run-1': 'won' },
    }),
    runtimeEntities: mapRuntimeEntities(map.entities),
  });
  return {
    clean: context(base(true), 'encounter-definition-clean'),
    defect: context(base(false), 'encounter-definition-missing'),
  };
}

function buildInteractionTruthTableScenario(): CalibrationScenario {
  const map = makeMap('field', {
    entities: [{ id: 'innkeeper-1', actor: 'innkeeper', authority: 'static', x: 88, y: 88 }],
  });
  const campaign = makeCampaign({
    quests: [{
      id: 'q-talk',
      title: 'q-talk',
      description: '',
      giver: 'innkeeper',
      completion: 'talk',
      goals: [],
      guidance: { available: '', active: '' },
      progressText: '',
    }] as CampaignQuest[],
  });
  const content = minimalContent({
    map,
    actors: [makeActor('hero'), makeActor('innkeeper', { service: 'innkeeper', description: 'innkeeper' })],
    campaign,
  });
  const base = (actionKind: string): OracleObservation => ({
    content,
    mapId: 'field',
    state: makeState({ quests: { 'q-talk': 'available' } }),
    player: { x: 24, y: 88 },
    runtimeEntities: mapRuntimeEntities(map.entities),
    interaction: {
      targetEntityId: 'innkeeper-1',
      actualActionKind: actionKind,
      probedCells: [{ x: 72, y: 88, actualSelectedEntityId: 'innkeeper-1' }],
    },
  });
  return {
    clean: context(base('story'), 'interaction-truth-clean'),
    defect: context(base('innkeeper'), 'interaction-truth-defect'),
  };
}

function buildInteractionShadowedScenario(): CalibrationScenario {
  const blocked = corridorMap(5);
  const npcA: EntityPlacement = { id: 'npc-a', actor: 'npc', authority: 'static', x: 88, y: 24 };
  const npcB: EntityPlacement = { id: 'npc-b', actor: 'npc', authority: 'static', x: 72, y: 24 };
  const content = (withB: boolean) => {
    const map = makeMap('field', {
      columns: blocked.columns,
      rows: blocked.rows,
      width: blocked.width,
      height: blocked.height,
      blocked: blocked.blocked,
      entities: withB ? [npcB, npcA] : [npcA],
    });
    return minimalContent({ map, actors: [makeActor('hero'), makeActor('npc')] });
  };
  const obs = (withB: boolean): OracleObservation => {
    const map = withB ? [npcB, npcA] : [npcA];
    return {
      content: content(withB),
      mapId: 'field',
      state: makeState(),
      player: { x: 24, y: 24 },
      runtimeEntities: mapRuntimeEntities(map),
      interaction: { targetEntityId: 'npc-a' },
    };
  };
  return {
    clean: context(obs(false), 'interaction-priority-clean'),
    defect: context(obs(true), 'interaction-priority-shadowed'),
  };
}

function buildPartyWorldDuplicateScenario(): CalibrationScenario {
  const campaign = makeCampaign({
    scripts: {
      intro: {
        entry: 'n1',
        nodes: [{
          id: 'n1',
          stage: {
            type: 'stage',
            map: 'field',
            x: 24,
            y: 24,
            facing: 'south',
            playerVisible: true,
            cast: [{ id: 'ally-cast', actor: 'ally', memberId: 'story-ally', characterId: 'npc-ally', x: 32, y: 24, facing: 'south', visible: true }],
          },
          presentation: [],
          commands: [],
          exit: { type: 'end' },
        }],
      },
    },
  });
  const content = minimalContent({ map: makeMap('field'), actors: [makeActor('hero'), makeActor('ally')], campaign });
  const base = (worldVisible: boolean): OracleObservation => ({
    content,
    mapId: 'field',
    state: makeState({ partyMemberIds: ['story-ally'] }),
    stage: {
      mapId: 'field',
      bindings: [['player', 'player'], ['ally', 'member:ally']],
      actors: [
        { id: 'player', ref: { source: 'party', memberId: 'player' }, actor: 'hero', x: 24, y: 24, facing: 'south', visible: true },
        {
          id: 'member:ally',
          ref: { source: 'party', memberId: 'story-ally' },
          actor: 'ally',
          characterId: 'npc-ally',
          x: 32,
          y: 24,
          facing: 'south',
          visible: true,
        },
        {
          id: 'entity:world-ally',
          ref: { source: 'world', map: 'field', entityId: 'world-ally' },
          actor: 'ally',
          characterId: 'npc-ally',
          authority: 'npc',
          x: 48,
          y: 24,
          facing: 'south',
          visible: worldVisible,
        },
      ],
    },
  });
  return {
    clean: context(base(false), 'unique-cast-clean'),
    defect: context(base(true), 'unique-cast-duplicate'),
  };
}

function targetChangesScenario(kind: 'threshold' | 'above'): CalibrationScenario {
  const map = makeMap('field');
  const quest = {
    id: 'q-capture',
    title: 'q-capture',
    description: '',
    completion: 'all',
    goals: [{ id: 'cap', kind: 'interact' as const, target: 'captured-npc', quantity: 1 }],
    targetChanges: [{
      goal: 'cap',
      enemyId: 'enemy-x',
      actor: 'captured-npc',
      removeAfterInteraction: true,
      changedText: '',
      interactText: '',
    }],
    guidance: { available: '', active: '' },
    progressText: '',
  } as CampaignQuest;
  const content = minimalContent({ map, actors: [makeActor('hero'), makeActor('captured-npc')], campaign: makeCampaign({ quests: [quest] }) });
  const target: OracleEntity = {
    id: 'quest-target:source-1',
    actor: 'captured-npc',
    authority: 'story',
    x: 88,
    y: 88,
    visible: true,
  };
  const obs = (captured: boolean): OracleObservation => ({
    content,
    mapId: 'field',
    state: makeState({ quests: { 'q-capture': 'active' }, questProgress: { 'q-capture': { cap: 0 } } }),
    combat: {
      targetChanges: [{
        enemyId: 'enemy-x',
        sourceKey: 'source-1',
        questId: 'q-capture',
        maxHealth: 100,
        beforeHealth: 100,
        afterHealth: kind === 'threshold' ? 28 : 50,
        projectionCompleted: true,
        projectedEntities: captured ? [target] : [],
      }],
    },
  });
  if (kind === 'threshold') {
    return { clean: context(obs(true), 'target-change-clean'), defect: context(obs(false), 'target-change-threshold') };
  }
  return { clean: context(obs(false), 'target-change-above-clean'), defect: context(obs(true), 'target-change-above') };
}

function buildDefeatBlockedScenario(): CalibrationScenario {
  const map = corridorMap();
  const quest = {
    id: 'q-hunt',
    title: 'q-hunt',
    description: '',
    completion: 'all',
    goals: [{ id: 'kill', kind: 'defeat' as const, target: 'enemy-x', quantity: 1 }],
    guidance: { available: '', active: '' },
    progressText: '',
  } as CampaignQuest;
  const content = minimalContent({
    map,
    actors: [makeActor('hero'), makeActor('barrier')],
    campaign: makeCampaign({ quests: [quest] }),
  });
  const enemy = { key: 'e1', enemyId: 'enemy-x', x: 136, y: 24, alive: true };
  const base = (withBarrier: boolean): OracleObservation => ({
    content,
    mapId: 'field',
    state: makeState({
      quests: { 'q-hunt': 'active' },
      ...(withBarrier
        ? {
            activeEncounters: [{
              id: 'enc-gate',
              map: 'field',
              status: 'active',
              barriers: [{ id: 'gate', actor: 'barrier', x: 88, y: 24 }],
            }],
          }
        : {}),
    }),
    player: { x: 24, y: 24 },
    runtimeEntities: withBarrier ? [barrierEntity()] : [],
    combat: { defeat: { questId: 'q-hunt', enemyId: 'enemy-x', enemies: [enemy] } },
  });
  return { clean: context(base(false), 'defeat-clean'), defect: context(base(true), 'defeat-blocked') };
}

function buildSpeakerScenario(): CalibrationScenario {
  const content = minimalContent({ map: makeMap('field'), actors: [makeActor('hero'), makeActor('npc')] });
  const base = (located: boolean): OracleObservation => ({
    content,
    mapId: 'field',
    state: makeState(),
    presentation: {
      speakerChecks: [{
        alias: 'lehman',
        actorId: 'world-lehman',
        boundActorId: 'world-lehman',
        located,
        unpositioned: !located,
        removed: false,
        visible: located,
      }],
    },
  });
  return { clean: context(base(true), 'speaker-clean'), defect: context(base(false), 'speaker-unpositioned') };
}

function buildMissingAssetScenario(): CalibrationScenario {
  const map = makeMap('field');
  const poseActor = makeActor('pose-actor');
  const contentWithWardrobe = (wardrobe: OracleContent['wardrobe']): OracleContent => minimalContent({
    map,
    actors: [makeActor('hero'), poseActor],
    wardrobe,
    campaign: makeCampaign({
      scripts: {
        intro: { entry: 'n1', nodes: [{ id: 'n1', presentation: [], commands: [], exit: { type: 'end' } }] },
        'asset-script': {
          entry: 'n1',
          nodes: [{
            id: 'n1',
            presentation: [
              {
                type: 'stage',
                map: 'field',
                x: 24,
                y: 24,
                facing: 'south',
                playerVisible: true,
                cast: [{ id: 'actor-1', actor: 'pose-actor', x: 40, y: 40, facing: 'south', visible: true }],
              },
              { type: 'pose', target: 'actor-1', pose: 'look-around', durationMs: 100 },
            ],
            commands: [],
            exit: { type: 'end' },
          }],
        },
      },
    }),
  });
  const fullPoses = {
    'look-around-south': 'pose-1',
    'look-around-north': 'pose-1',
    'look-around-east': 'pose-1',
    'look-around-west': 'pose-1',
  };
  const cleanWardrobe = { storyPoses: fullPoses, poses: { 'pose-1': { mirrorX: false, frameRate: 6, frames: [[]] } } };
  const defectWardrobe = {
    storyPoses: { ...fullPoses, 'look-around-east': undefined },
    poses: { 'pose-1': { mirrorX: false, frameRate: 6, frames: [[]] } },
  };
  const observation = (content: OracleContent): OracleObservation => ({
    content,
    mapId: 'field',
    state: makeState(),
    presentation: { assetScope: { script: 'asset-script', node: 'n1' } },
  });
  return {
    clean: context(observation(contentWithWardrobe(cleanWardrobe)), 'asset-clean'),
    defect: context(observation(contentWithWardrobe(defectWardrobe)), 'asset-missing-pose'),
  };
}

function buildWalkFallbackScenario(): CalibrationScenario {
  const content = minimalContent({ map: makeMap('field') });
  const base = (resolved: { x: number; y: number }, diagnostics: readonly { kind: string; map: string; target: string }[] | undefined): OracleObservation => ({
    content,
    mapId: 'field',
    state: makeState(),
    walk: {
      mapId: 'field',
      baseline: [],
      records: [{
        target: 'player',
        actorUnpositioned: false,
        actorRemoved: false,
        from: { x: 16, y: 16 },
        requested: { x: 100, y: 16 },
        resolved,
      }],
      ...(diagnostics ? { diagnostics } : {}),
    },
  });
  return {
    clean: context(base({ x: 100, y: 16 }, undefined), 'walk-clean'),
    defect: context(base({ x: 72, y: 16 }, undefined), 'walk-fallback'),
  };
}

function buildWalkErrorScenario(): CalibrationScenario {
  const content = minimalContent({ map: makeMap('field') });
  const base = (threw: string | undefined): OracleObservation => ({
    content,
    mapId: 'field',
    state: makeState(),
    walk: {
      mapId: 'field',
      baseline: [],
      records: [
        {
          target: 'unpositioned-actor',
          actorUnpositioned: true,
          actorRemoved: false,
          requested: { x: 100, y: 16 },
          silent: true,
        },
        {
          target: 'player',
          actorUnpositioned: false,
          actorRemoved: false,
          from: { x: 16, y: 16 },
          requested: { x: 100, y: 16 },
          resolved: { x: 100, y: 16 },
          ...(threw ? { threw } : {}),
        },
      ],
    },
  });
  return {
    clean: context(base(undefined), 'walk-error-clean'),
    defect: context(base('剧情道路不可达'), 'walk-real-error'),
  };
}

function persistentBase(choiceValue: string) {
  return {
    quests: { 'q-1': 'active' as const },
    completedEvents: ['event-1'],
    choices: { 'choice-1': choiceValue },
    flags: ['flag-1'],
    encounters: [],
    location: { map: 'field', x: 40, y: 40, facing: 'south' as const },
    mapVisit: 1,
    storyEntities: [],
    partyMemberIds: ['player'],
    money: 12,
  };
}

function buildSkipMismatchScenario(): CalibrationScenario {
  const content = minimalContent({ map: makeMap('field') });
  const snapshot = (choiceValue: string, visual: string, audio: string) => ({
    persistent: persistentBase(choiceValue),
    projectedEntities: [{ id: 'npc-1', actor: 'npc', authority: 'static' as const, x: 40, y: 40, visible: true }],
    landing: { map: 'field', x: 40, y: 40, facing: 'south' as const },
    stageVisual: visual,
    audio,
  });
  const base = (skippedChoice: string): OracleObservation => ({
    content,
    mapId: 'field',
    state: makeState({
      quests: { 'q-1': 'active' },
      completedEvents: ['event-1'],
      choices: { 'choice-1': skippedChoice },
      flags: ['flag-1'],
      location: { map: 'field', x: 40, y: 40, facing: 'south' },
      mapVisit: 1,
      partyMemberIds: ['player'],
      money: 12,
    }),
    skipEquivalence: {
      trigger: { awaitingModal: false, flushStageAwaited: true, skipRequested: true },
      full: snapshot('left', 'curtain-full', 'music-full'),
      skipped: snapshot(skippedChoice, 'curtain-skip', 'music-skip'),
    },
  });
  return {
    clean: context(base('left'), 'skip-clean'),
    defect: context(base('right'), 'skip-mismatch'),
  };
}

function buildSkipTimingScenario(): CalibrationScenario {
  const content = minimalContent({ map: makeMap('field') });
  const snapshot = {
    persistent: persistentBase('left'),
    projectedEntities: [{ id: 'npc-1', actor: 'npc', authority: 'static' as const, x: 40, y: 40, visible: true }],
    landing: { map: 'field', x: 40, y: 40, facing: 'south' as const },
  };
  const base = (awaitingModal: boolean): OracleObservation => ({
    content,
    mapId: 'field',
    state: makeState({
      quests: { 'q-1': 'active' },
      completedEvents: ['event-1'],
      choices: { 'choice-1': 'left' },
      flags: ['flag-1'],
      location: { map: 'field', x: 40, y: 40, facing: 'south' },
      mapVisit: 1,
      partyMemberIds: ['player'],
      money: 12,
    }),
    skipEquivalence: {
      trigger: { awaitingModal, flushStageAwaited: true, skipRequested: true },
      full: snapshot,
      skipped: snapshot,
    },
  });
  return {
    clean: context(base(false), 'skip-timing-clean'),
    defect: context(base(true), 'skip-timing-modal'),
  };
}

function buildSafeLandingBlockedScenario(): CalibrationScenario {
  const blocked = new Array(20 * 20).fill(false);
  blocked[2 * 20 + 2] = true;
  const map = makeMap('field', { blocked });
  const content = minimalContent({ map });
  const base = (playerY: number, rescueMoved: boolean): OracleObservation => ({
    content,
    mapId: 'field',
    state: makeState({ location: { map: 'field', x: 40, y: playerY, facing: 'south' } }),
    landing: { mapId: 'field', player: { x: 40, y: playerY }, rescue: { ok: true, moved: rescueMoved } },
  });
  return {
    clean: context(base(24, false), 'landing-clean'),
    defect: context(base(40, true), 'landing-blocked'),
  };
}

function buildSafeLandingDisconnectedScenario(): CalibrationScenario {
  const columns = 10;
  const rows = 3;
  const blocked = new Array(columns * rows).fill(true);
  for (let col = 0; col < columns; col++) {
    if (col !== 5) blocked[columns + col] = false;
  }
  blocked[columns + 5] = true;
  const map = makeMap('field', {
    columns,
    rows,
    width: columns * 16,
    height: rows * 16,
    blocked,
    exits: [{
      id: 'main-exit',
      x: 0,
      y: 16,
      width: 16,
      height: 16,
      destination: 'elsewhere',
      spawn: { x: 8, y: 24 },
      exitFacing: 'any',
      facing: 'any',
    }],
  });
  const content = minimalContent({ map });
  const base = (playerX: number, rescueMoved: boolean): OracleObservation => ({
    content,
    mapId: 'field',
    state: makeState({ location: { map: 'field', x: playerX, y: 24, facing: 'south' } }),
    landing: { mapId: 'field', player: { x: playerX, y: 24 }, rescue: { ok: true, moved: rescueMoved } },
  });
  return {
    clean: context(base(40, false), 'landing-main-clean'),
    defect: context(base(120, true), 'landing-side-disconnected'),
  };
}

function buildCoverageScenario(ledger: OracleCoverageLedger): CalibrationScenario {
  const content = officialContent();
  const clean: OracleObservation = { content, mapId: 'guardpost-floor-3-de2fa89d', state: makeState(), coverage: ledger };
  const broken: OracleCoverageLedger = {
    ...ledger,
    choiceCases: ledger.choiceCases.slice(1),
  };
  const defect: OracleObservation = { content, mapId: 'guardpost-floor-3-de2fa89d', state: makeState(), coverage: broken };
  return { clean: context(clean, 'coverage-clean'), defect: context(defect, 'coverage-missing-choice') };
}

export function buildCalibrationScenarios(): Readonly<Record<string, CalibrationScenario>> {
  const ledger = independentOfficialLedger();
  return {
    'restore-scene-positions-stage-hidden': buildRestoreStageHiddenScenario(),
    'region-trigger-barrier-collision': buildPathScenario(),
    'leave-cancels-entrance': buildLeavePendingScenario(),
    'visibility-triple-projection': buildProjectionScenario(),
    'event-141-map-hijack': buildEvent141Scenario(),
    'lamp-merchant-duplicate-summon': buildLampMerchantDuplicateScenario(),
    'interaction-action-truth-table': buildInteractionTruthTableScenario(),
    'interaction-marker-wrong-state': buildInteractionMarkerScenario(),
    'interaction-quest-script-waiting': buildInteractionQuestScriptWaitingScenario(),
    'interaction-priority-shadowed': buildInteractionShadowedScenario(),
    'encounter-definition-status-projection': buildEncounterDefinitionProjectionScenario(),
    'party-world-duplicate': buildPartyWorldDuplicateScenario(),
    'target-change-threshold-30': targetChangesScenario('threshold'),
    'target-change-above-threshold': targetChangesScenario('above'),
    'defeat-target-blocked': buildDefeatBlockedScenario(),
    'speaker-unpositioned': buildSpeakerScenario(),
    'missing-presentation-asset': buildMissingAssetScenario(),
    'walk-fallback-over-baseline': buildWalkFallbackScenario(),
    'walk-real-error': buildWalkErrorScenario(),
    'skip-persistent-mismatch': buildSkipMismatchScenario(),
    'skip-trigger-awaiting-modal': buildSkipTimingScenario(),
    'safe-landing-blocked': buildSafeLandingBlockedScenario(),
    'safe-landing-disconnected-side-region': buildSafeLandingDisconnectedScenario(),
    'coverage-missing-choice-case': buildCoverageScenario(ledger),
    'mainline-chain-masked-by-side': buildChainSideMaskedScenario(),
    'post-stage-living-body-disabled': buildPostStageLivingScenario(),
  };
}
