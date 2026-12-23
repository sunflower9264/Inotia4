import { readFileSync } from 'node:fs';
import type { StoryEventConditionStatus } from '../../src/domain/content.ts';
import type {
  OracleAudioCatalog,
  OracleContent,
  OracleEntity,
  OracleObservation,
  OracleSessionState,
  OracleWaitingRun,
  OracleWardrobeCatalog,
} from './playthrough-oracle-types.ts';
import type { PlaythroughHarness } from './playthrough-harness.ts';

let extraCatalogs: { wardrobe?: OracleWardrobeCatalog; audio?: OracleAudioCatalog } | undefined;
const contentCache = new WeakMap<object, OracleContent>();

function loadExtraCatalogs(): { wardrobe?: OracleWardrobeCatalog; audio?: OracleAudioCatalog } {
  if (extraCatalogs) return extraCatalogs;
  const read = <T>(name: string): T => JSON.parse(readFileSync(new URL(`../../public/content/${name}.json`, import.meta.url), 'utf8')) as T;
  extraCatalogs = {
    wardrobe: read<OracleWardrobeCatalog>('wardrobe'),
    audio: read<OracleAudioCatalog>('audio'),
  };
  return extraCatalogs;
}

function buildContent(harness: PlaythroughHarness, override?: OracleContent): OracleContent {
  if (override) return override;
  const cached = contentCache.get(harness.content);
  if (cached) return cached;
  const extras = loadExtraCatalogs();
  const content: OracleContent = {
    campaign: harness.content.campaign,
    maps: harness.content.maps,
    world: harness.content.world,
    storyClasses: harness.content.storyClasses,
    companions: harness.content.companions,
    shopActors: harness.content.shopActors,
    ...(extras.wardrobe ? { wardrobe: extras.wardrobe } : {}),
    ...(extras.audio ? { audio: extras.audio } : {}),
  };
  contentCache.set(harness.content, content);
  return content;
}

function controlledPlayerActor(harness: PlaythroughHarness, content: OracleContent): string {
  const session = harness.session;
  const controlledId = session.party?.controlledId ?? 'player';
  if (controlledId === 'player') {
    return session.character?.appearance?.id ?? content.campaign.start.actor;
  }
  return session.party?.get(controlledId)?.definition.actor
    ?? session.character?.appearance?.id
    ?? content.campaign.start.actor;
}

/** 读取指定地图当前真实可见实体，并转换成断言器中性实体结构。 */
export function observeRuntimeEntities(harness: PlaythroughHarness, mapId: string): OracleEntity[] {
  return (harness.visibleEntities(mapId) ?? []).map(entity => ({
    id: entity.id,
    actor: entity.actor,
    ...(entity.characterId !== undefined ? { characterId: entity.characterId } : {}),
    ...(entity.authority !== undefined ? { authority: entity.authority } : {}),
    x: entity.x,
    y: entity.y,
    ...(entity.facing !== undefined ? { facing: entity.facing } : {}),
    ...(entity.flip !== undefined ? { flip: entity.flip } : {}),
    visible: true,
    ...(entity.objective !== undefined ? { objective: entity.objective } : {}),
    ...(entity.hint !== undefined ? { hint: entity.hint } : {}),
    ...(entity.spring ? { spring: true } : {}),
    ...(entity.condition !== undefined ? { condition: entity.condition } : {}),
  }));
}

/** 从真实自动通关宿主公开成员读取中性状态快照；不调用投影/交互函数生成预期。 */
export function observePlaythroughHarness(
  harness: PlaythroughHarness,
  contentOverride?: OracleContent,
  extras: Partial<OracleObservation> = {},
): OracleObservation {
  const content = buildContent(harness, contentOverride);
  const session = harness.session;
  const location = session.storyWorld.currentLocation;
  const mapId = location?.map ?? content.campaign.start.map;
  const worldSnapshot = session.storyWorld.captureState();
  const quests: Record<string, ReturnType<typeof session.status>> = {};
  const progress: Record<string, Record<string, number>> = {};
  const completedCycles: Record<string, number> = {};
  const repeatCycles: Record<string, number> = {};
  for (const quest of content.campaign.quests) {
    quests[quest.id] = session.status(quest.id);
    const state = session.quests.get(quest.id);
    if (state) progress[quest.id] = { ...state.goals };
    completedCycles[quest.id] = session.questBook.completedCycles(quest.id);
    if (quest.repeat) repeatCycles[quest.id] = completedCycles[quest.id]!;
  }
  const eventStatuses: Record<string, StoryEventConditionStatus> = {};
  const runningEventIds: string[] = [];
  const waitingEventIds: string[] = [];
  const waitingRuns: OracleWaitingRun[] = [];
  for (const id of session.runtimeState.completedEvents) eventStatuses[id] = 'completed';
  for (const run of session.runtimeState.runs) {
    if (run.eventId && (run.status === 'running' || run.status === 'waiting')) {
      eventStatuses[run.eventId] = run.status;
      runningEventIds.push(run.eventId);
    }
    if (run.status !== 'waiting') continue;
    if (run.eventId) waitingEventIds.push(run.eventId);
    waitingRuns.push({
      id: run.id,
      ...(run.eventId !== undefined ? { eventId: run.eventId } : {}),
      script: run.script ?? run.cursor.script,
      ...(run.waiting?.encounter !== undefined ? { encounterId: run.waiting.encounter } : {}),
    });
  }
  const encounterStatuses: Record<string, string> = {};
  for (const [id, status] of session.storyWorld.encounterStatuses()) {
    encounterStatuses[id] = status.status;
    if (status.definitionId) encounterStatuses[status.definitionId] = status.status;
  }
  const chestState = session.chests.captureState();
  const state: OracleSessionState = {
    quests,
    questProgress: progress,
    runningQuestIds: [...session.questBook.runningQuestIds],
    questCompletedCycles: completedCycles,
    repeatCycles,
    completedEvents: [...session.runtimeState.completedEvents],
    eventStatuses,
    runningEventIds,
    waitingEventIds,
    waitingRuns,
    encounterStatuses,
    choices: Object.fromEntries(worldSnapshot.choices),
    flags: [...worldSnapshot.flags],
    money: session.money,
    itemCounts: Object.fromEntries(session.bag.counts),
    partyMemberIds: [...(session.party?.activeIds ?? [])],
    appearanceOverrides: Object.fromEntries(worldSnapshot.appearances ?? []),
    chests: { opened: [...chestState.opened], consumed: [...chestState.consumed] },
    pulledSwords: [...session.legendaryWeapons.captureState().used],
    storyEntities: worldSnapshot.entities,
    mapVisit: worldSnapshot.mapVisit,
    activeEncounters: session.storyWorld.activeEncounters.map(encounter => ({
      id: encounter.id,
      ...(encounter.definitionId !== undefined ? { definitionId: encounter.definitionId } : {}),
      map: encounter.map,
      status: encounter.status,
      spawns: encounter.spawns,
      ...(encounter.barriers ? { barriers: encounter.barriers } : {}),
    })),
    exits: worldSnapshot.exits,
    ...(location ? { location: { ...location } } : {}),
  };
  const runtimeEntities = observeRuntimeEntities(harness, mapId);
  const base: OracleObservation = {
    content,
    mapId,
    state,
    ...(location ? { player: { x: location.x, y: location.y } } : {}),
    playerActor: controlledPlayerActor(harness, content),
    runtimeEntities,
    unobserved: ['state.fadingEntityIds'],
  };
  return { ...base, ...extras };
}
