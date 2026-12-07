import type { BattleCatalog } from '../domain/battle.ts';
import type { Campaign, CampaignQuest } from '../domain/campaign.ts';
import type { CharacterStatsCatalog } from '../domain/character-stats.ts';
import type {
  ActorDefinition,
  ChoiceOption,
  EntityPlacement,
  QuestStatus,
  TravelDestination,
  WorldIndex,
  WorldMap,
} from '../domain/content.ts';
import type { DropCatalog } from '../domain/drops.ts';
import { groundLootFor } from '../domain/ground-loot.ts';
import type { ItemCatalog } from '../domain/items.ts';
import { authoredPlacements } from '../domain/map-placement.ts';
import type { CompanionCatalog } from '../domain/party.ts';
import { QuestEnemyWatch } from '../domain/quest-enemies.ts';
import type { Session } from '../domain/session.ts';
import type { SessionState } from '../domain/session-state-snapshot.ts';
import type { ShopCatalog } from '../domain/shop.ts';
import type { SpringCatalog } from '../domain/springs.ts';
import { newStorySession, type StoryClassCatalog } from '../domain/story-class.ts';
import { storyConditionReferences, type StoryCondition } from '../domain/story-condition.ts';
import { StoryDirector, type StoryUI } from '../domain/story-director.ts';
import type { StoryEvent } from '../domain/story-graph.ts';
import { encounterSpawnId, WorldEnemyRoster } from '../domain/world-enemies.ts';
import { buildHeadlessIndexes, type HeadlessIndexes } from './story-headless-content.ts';
import {
  buyQuestItemFromShops,
  collectGroundLoot,
  harvestQuestItemSpawns,
  itemNeededByRunningQuest,
  locateEnemyWithMapReset,
  type QuestItemSourceHost,
} from './story-headless-items.ts';
import {
  captureQuestTarget,
  createHeadlessPresentation,
  currentChoiceId,
  extractChoiceExpectations,
  extractFlagExpectations,
  extractQuestStatuses,
  makeWorldRoster,
  placementMapsOfEvent,
  questDefeatProgress,
  questPlaceMaps,
  selectPlacementEvent,
  weakenCaptureTarget,
} from './story-headless-parity.ts';

/** 无头推进需要的全部正式内容；调用方负责从 `public/content` 解析后传入。 */
export interface HeadlessStoryContent {
  campaign: Campaign;
  world: WorldIndex;
  maps: ReadonlyMap<string, WorldMap>;
  items: ItemCatalog;
  stats: CharacterStatsCatalog;
  battle: BattleCatalog;
  storyClasses: StoryClassCatalog;
  companions: CompanionCatalog;
  drops: DropCatalog;
  springs: SpringCatalog;
  /** 地图采集与商店购买需要；缺省时这两类来源退回各自的探测逻辑。 */
  shops?: ShopCatalog;
}

export type HeadlessStoryStage = 'available' | 'active' | 'ready' | 'completed';

export interface HeadlessStoryRequest {
  content: HeadlessStoryContent;
  /** 当前正式存档的会话快照；驱动在影子会话上推进，不会写回这里。 */
  state: SessionState;
  questId: string;
  stopAt: HeadlessStoryStage;
  classId?: string;
}

export interface HeadlessStoryResult {
  state: SessionState;
  destination?: TravelDestination;
  reached: boolean;
  status: QuestStatus;
  warnings: string[];
}

interface QuestLocation {
  mapId: string;
  entity: EntityPlacement;
  actor: ActorDefinition;
}

interface EnemyLocation {
  mapId: string;
  key: string;
  x: number;
  y: number;
  spawn: NonNullable<ReturnType<WorldEnemyRoster['source']>>;
  roster: WorldEnemyRoster;
}

class HeadlessStoryDriver {
  private readonly content: HeadlessStoryContent;
  private readonly indexes: HeadlessIndexes;
  private readonly session: Session;
  private readonly director: StoryDirector;
  private readonly questEnemies: QuestEnemyWatch;
  private readonly targetQuestId: string;
  private readonly stopAt: HeadlessStoryStage;
  private readonly warnings: string[] = [];
  private readonly errors: unknown[] = [];
  private readonly triggerSources = new Map<string, Set<string>>();
  private readonly choiceFallbacks = new Set<string>();
  /** 目标条件要求的选项值，按选择标识记录；选项回调按当前选择标识取用。 */
  private readonly desiredChoices = new Map<string, string>();
  /** 正在补齐摆放的角色，避免摆放事件的条件又反过来要求摆放他自己。 */
  private readonly placingCharacters = new Set<string>();
  /** 本趟是否真的驱动过正式剧情；驱动过就保留剧情交接后的现场，不另按阶段地点覆盖。 */
  private droveStory = false;

  constructor(request: HeadlessStoryRequest) {
    this.content = request.content;
    this.indexes = buildHeadlessIndexes(request.content);
    this.targetQuestId = request.questId;
    this.stopAt = request.stopAt;
    const classId = request.classId ?? request.state.classId;
    const selected = request.content.storyClasses.classes.find(entry => entry.id === classId) ?? request.content.storyClasses.classes[0];
    if (!selected) throw new Error('没有可用的剧情职业');
    const hero = request.content.world.actors[request.content.campaign.start.actor];
    if (!hero) throw new Error(`主角定义缺失：${request.content.campaign.start.actor}`);
    this.session = newStorySession(
      request.content.campaign,
      hero,
      selected,
      request.content.items,
      request.content.stats,
      request.content.battle,
      request.content.companions,
    );
    this.session.restoreState(request.state);
    this.questEnemies = new QuestEnemyWatch(this.session, request.content.drops.questItems);
    const ui: StoryUI = {
      dialogue: async () => {},
      choice: async (_prompt, options) => this.chooseOption(options),
      questPopup: async () => {},
      closeDialogue: () => {},
      skipDialogue: () => {},
    };
    this.director = new StoryDirector(request.content.campaign, this.session, ui, () => {}, createHeadlessPresentation(request.content.campaign, this.session));
    this.director.setAutomaticEventFilter(event => !(event.repeat && event.source === 'choice'));
    this.director.onError = error => { this.errors.push(error); };
  }
  async run(): Promise<HeadlessStoryResult> {
    const quest = this.indexes.questById.get(this.targetQuestId);
    if (!quest) throw new Error(`未知任务：${this.targetQuestId}`);
    const cycles = this.session.questBook.completedCycles(this.targetQuestId);
    this.ensureSessionLocation();
    this.session.refresh();
    await this.settle();
    try {
      if (this.stopAt === 'available') await this.ensureAvailable(quest);
      else if (this.stopAt === 'active') await this.ensureActive(quest);
      else if (this.stopAt === 'ready') await this.ensureReady(quest);
      else await this.ensureCompleted(quest);
    } finally {
      await this.settle();
    }
    const status = this.session.status(this.targetQuestId);
    const current = this.session.storyWorld.currentLocation;
    const alreadyAtTarget = this.stopAt !== 'available' && status === this.stopAt && !!current;
    // 驱动过剧情就跟真实收尾现场；本来就在目标阶段（如已在进行中/待交付）则原地不动，
    // 只有 available 停点仍按任务地点定位，方便玩家到场触发接取。
    const destination = (this.droveStory || alreadyAtTarget) && current
      ? { ...current }
      : this.stageDestination(quest);
    if (destination && !this.droveStory && !alreadyAtTarget) this.placeAt(destination);
    const reached = this.isReached(status, cycles);
    if (!reached) this.warnings.push(`任务 ${this.targetQuestId} 停在 ${status}，未到达 ${this.stopAt}（向前快进不回头）。`);
    return {
      state: this.session.captureState(),
      ...(destination ? { destination } : {}),
      reached,
      status,
      warnings: this.finalWarnings(),
    };
  }

  private recordTrigger(source: string, eventId: string): void {
    const events = this.triggerSources.get(source) ?? new Set<string>();
    events.add(eventId);
    this.triggerSources.set(source, events);
  }

  private finalWarnings(): string[] {
    const labels: Record<string, string> = { region: '区域', near: '近身', 'map-entry': '进图', battle: '战斗', quest: '任务', inventory: '背包', event: '事件完成' };
    const warnings = [...this.warnings, '无头快进直接切图并按剧情 source/key 触发，未模拟走路、出口接触、镜头与对白演出。'];
    for (const [source, events] of this.triggerSources) warnings.push(`${labels[source] ?? source}事件按 source/key 直接触发：${[...events].join('、')}`);
    if (this.choiceFallbacks.size) warnings.push(`分支无目标任务相关选项，取首个规范分支：${[...this.choiceFallbacks].join('、')}`);
    return warnings;
  }

  private isReached(status: QuestStatus, startCycles: number): boolean {
    const completed = status === 'completed' || this.session.questBook.completedCycles(this.targetQuestId) > startCycles;
    if (this.stopAt === 'available') return status === 'available';
    if (this.stopAt === 'active') return completed || status === 'active' || status === 'ready';
    if (this.stopAt === 'ready') return completed || status === 'ready';
    return completed;
  }

  private currentMapId(): string | undefined {
    return this.session.storyWorld.currentLocation?.map;
  }

  private enterMap(mapId: string): void {
    const map = this.content.maps.get(mapId);
    if (!map) throw new Error(`地图不存在：${mapId}`);
    this.session.enterMap(map.id, map.questItemSpawns ?? [], map, map.enemySpawns);
  }

  private placeAt(destination: TravelDestination): void {
    this.session.applyStoryCommands([{ type: 'travel', destination }]);
    this.enterMap(destination.map);
    this.session.refresh();
  }

  private ensureSessionLocation(): void {
    const location = this.session.storyWorld.currentLocation;
    if (location) {
      this.enterMap(location.map);
      return;
    }
    const start = this.content.campaign.start;
    this.placeAt({ map: start.map, x: start.x, y: start.y, facing: 'south' });
  }

  private travelTo(mapId: string): void {
    if (this.currentMapId() === mapId) {
      this.enterMap(mapId);
      return;
    }
    const entrance = this.indexes.entrances.get(mapId) ?? { x: 64, y: 64 };
    this.placeAt({ map: mapId, x: entrance.x, y: entrance.y, facing: 'south' });
  }

  private async settle(): Promise<void> {
    for (let attempt = 0; attempt < 800; attempt++) {
      for (let step = 0; step < 4; step++) await Promise.resolve();
      if (this.errors.length) throw this.errors[0];
      if (this.director.busy) continue;
      for (let step = 0; step < 4; step++) await Promise.resolve();
      if (this.errors.length) throw this.errors[0];
      if (!this.director.busy) return;
    }
    throw new Error(`无头剧情调度未静止（目标任务 ${this.targetQuestId}）`);
  }

  private visibleEntities(mapId: string): EntityPlacement[] {
    const map = this.content.maps.get(mapId);
    if (!map) return [];
    const authored = authoredPlacements(map, this.content.campaign);
    const activeAuthored = authored.filter(entity => this.session.visible(entity));
    const base = map.entities.filter(entity => !activeAuthored.some(authoredEntity =>
      authoredEntity.characterId && entity.characterId
        ? authoredEntity.characterId === entity.characterId
        : authoredEntity.actor === entity.actor));
    return this.session.storyWorld
      .projectEntities(map.id, [...base, ...authored], authored)
      .filter(entity => this.session.visible(entity) && this.session.storyWorld.actorVisible(map.id, entity.actor, entity.characterId));
  }

  private tryLocateEntity(actorOrId: string, characterId: string | undefined, preferredMaps: readonly string[]): QuestLocation | undefined {
    const candidates: string[] = [];
    for (const mapId of [this.currentMapId(), ...preferredMaps, ...this.content.maps.keys()]) {
      if (mapId && this.content.maps.has(mapId) && !candidates.includes(mapId)) candidates.push(mapId);
    }
    const matches = (entity: EntityPlacement): boolean => characterId
      ? entity.characterId === characterId
      : entity.actor === actorOrId || entity.characterId === actorOrId || entity.id === actorOrId || entity.objective === actorOrId;
    for (const mapId of candidates) {
      const entity = this.visibleEntities(mapId).find(matches);
      if (!entity) continue;
      const actor = this.content.world.actors[entity.actor];
      if (!actor) throw new Error(`角色定义缺失：${entity.actor}`);
      return { mapId, entity, actor };
    }
    return undefined;
  }

  private locateEntity(actorOrId: string, characterId: string | undefined, preferredMaps: readonly string[]): QuestLocation {
    const located = this.tryLocateEntity(actorOrId, characterId, preferredMaps);
    if (located) return located;
    throw new Error(`在可见实体中找不到目标角色：actor=${actorOrId} characterId=${characterId ?? '无'}`);
  }

  /**
   * 交付/接取 NPC 不在源状态里可见时，按正式剧情事件把他摆出来。
   * 选事件时优先落在任务现场地图；没有合适的再退回满足条件的第一个摆放事件。
   */
  /**
   * 静态推导会把已满足条件的 authored 摆放记成 removed；把这条正式摆放重新落地，
   * 否则跨图采集后交付 NPC 会凭空消失。
   */
  private async ensureCharacterPlaced(characterId: string | undefined, preferredMaps: readonly string[], visited: Set<string>): Promise<void> {
    if (!characterId || this.placingCharacters.has(characterId)) return;
    if (this.tryLocateEntity(characterId, characterId, preferredMaps)) return;
    const candidate = selectPlacementEvent({
      indexes: this.indexes,
      campaign: this.content.campaign,
      characterId,
      preferredMaps,
      visited,
      isCompleted: eventId => this.director.runtime.eventStatus(eventId) === 'completed',
      evaluate: condition => this.session.evaluateCondition(condition),
    });
    if (!candidate) return;
    this.placingCharacters.add(characterId);
    try {
      visited.add(candidate.id);
      if (candidate.condition && !this.session.evaluateCondition(candidate.condition)) {
        await this.satisfyEventCondition(candidate.condition, visited);
      }
      if (this.canFire(candidate)) await this.fireEvent(candidate, visited);
    } finally {
      this.placingCharacters.delete(characterId);
    }
  }

  private async interactEntity(location: QuestLocation): Promise<boolean> {
    this.travelTo(location.mapId);
    await this.settle();
    const played = await this.director.interact(location.entity, location.actor);
    if (played) this.droveStory = true;
    await this.settle();
    await this.settleActiveEncounters();
    return played;
  }

  private isRunningOrDone(questId: string): boolean {
    return ['active', 'ready', 'completed'].includes(this.session.status(questId));
  }

  private async ensureAvailable(quest: CampaignQuest): Promise<void> {
    const status = this.session.status(quest.id);
    if (status === 'available' || status === 'active' || status === 'ready' || status === 'completed') return;
    if (quest.availableWhen) await this.satisfyEventCondition(quest.availableWhen, new Set([quest.id]));
    this.session.refresh();
    if (this.session.status(quest.id) === 'locked' && quest.completion !== 'internal') {
      throw new Error(`任务 ${quest.id} 的解锁条件无法在无头推进中满足`);
    }
  }

  private async ensureActive(quest: CampaignQuest): Promise<void> {
    if (this.isRunningOrDone(quest.id)) return;
    await this.ensureAvailable(quest);
    const visited = new Set<string>([quest.id]);
    for (const event of this.indexes.eventsAcceptingQuest.get(quest.id) ?? []) {
      if (!event.repeat && this.director.runtime.eventStatus(event.id) === 'completed') continue;
      if (event.condition && !this.session.evaluateCondition(event.condition)) await this.satisfyEventCondition(event.condition, visited);
      if (!this.canFire(event)) continue;
      await this.fireEvent(event, visited);
      if (this.isRunningOrDone(quest.id)) return;
    }
    if (quest.giver) await this.admitViaGiver(quest, visited);
    this.session.refresh();
    if (!this.isRunningOrDone(quest.id)) throw new Error(`任务 ${quest.id} 经正式入口接取后仍未进入进行中，当前为 ${this.session.status(quest.id)}`);
  }

  private async ensureReady(quest: CampaignQuest): Promise<void> {
    if (this.session.status(quest.id) === 'ready' || this.session.status(quest.id) === 'completed') return;
    await this.ensureActive(quest);
    const visited = new Set<string>([quest.id]);
    if (quest.completion === 'all' && quest.goals.length > 0) await this.fulfillQuestGoals(quest, visited);
    this.session.refresh();
    for (const event of this.indexes.eventsReadyingQuest.get(quest.id) ?? []) {
      if (this.session.status(quest.id) !== 'active') break;
      if (event.condition && !this.session.evaluateCondition(event.condition)) await this.satisfyEventCondition(event.condition, visited);
      if (this.canFire(event)) await this.fireEvent(event, visited);
    }
    this.session.refresh();
    if (this.session.status(quest.id) !== 'ready' && this.session.status(quest.id) !== 'completed') {
      // 有些任务没有独立 ready 阶段，由完成事件直接从 active 结算（例如 quest-262 由 event-285 完成）。
      // 只要有正式完成出口就交给 ensureCompleted 去尝试，最终没完成会在那里报出明确原因。
      const hasCompletionExit = !!quest.interactionEvent || !!quest.completeScript || !!quest.delivery
        || (this.indexes.eventsCompletingQuest.get(quest.id)?.length ?? 0) > 0;
      if (!hasCompletionExit) {
        throw new Error(`任务 ${quest.id} 目标完成后仍未进入待交付，当前为 ${this.session.status(quest.id)}`);
      }
    }
  }

  private async ensureCompleted(quest: CampaignQuest): Promise<void> {
    const startCycles = this.session.questBook.completedCycles(quest.id);
    const settled = (): boolean => this.session.status(quest.id) === 'completed'
      || this.session.questBook.completedCycles(quest.id) > startCycles;
    if (settled()) return;
    // 源状态里可能正挂着剧情战斗等待（例如石魔战）。按真实结果胜利结算后，
    // 事件会继续走自己的完成分支，和自然游玩同一条链路。
    await this.settleActiveEncounters();
    if (settled()) return;
    await this.ensureReady(quest);
    if (settled()) return;
    const visited = new Set<string>([quest.id]);
    const completing = [...(this.indexes.eventsCompletingQuest.get(quest.id) ?? [])];
    const terminal = !quest.delivery && !quest.completeScript && !quest.interactionEvent && completing.length === 0;
    if (terminal) {
      if (quest.journal === false) {
        this.warnings.push(`任务 ${quest.id} 是终态日志外任务，停在 ${this.session.status(quest.id)}。`);
        return;
      }
      throw new Error(`任务 ${quest.id} 缺少交付或完成出口`);
    }
    if (quest.interactionEvent) {
      const event = this.indexes.eventById.get(quest.interactionEvent);
      if (!event) throw new Error(`任务 ${quest.id} 的 interactionEvent 不存在：${quest.interactionEvent}`);
      await this.fireEvent(event, visited);
    } else if (quest.delivery && quest.deliveryCharacterId && (quest.completion !== 'story' || !!quest.completeScript)) {
      const deliveryMaps = questPlaceMaps(quest, 'ready');
      await this.ensureCharacterPlaced(quest.deliveryCharacterId, deliveryMaps, visited);
      await this.interactEntity(this.locateEntity(quest.delivery, quest.deliveryCharacterId, deliveryMaps));
    } else {
      for (const event of completing) {
        if (settled()) break;
        if (event.condition && !this.session.evaluateCondition(event.condition)) await this.satisfyEventCondition(event.condition, visited);
        if (this.canFire(event)) await this.fireEvent(event, visited);
      }
    }
    this.session.refresh();
    if (!settled()) throw new Error(`任务 ${quest.id} 执行交付/完成后仍处于 ${this.session.status(quest.id)}`);
  }

  private async admitViaGiver(quest: CampaignQuest, visited: Set<string>): Promise<void> {
    if (!quest.giver) return;
    const giverMaps = questPlaceMaps(quest, 'available');
    await this.ensureCharacterPlaced(quest.giverCharacterId, giverMaps, visited);
    let attempts = 0;
    while (this.session.status(quest.id) === 'available' && attempts++ < 8) {
      await this.interactEntity(this.locateEntity(quest.giver, quest.giverCharacterId, giverMaps));
      await this.settleActiveEncounters();
    }
    this.session.refresh();
  }

  private stageDestination(quest: CampaignQuest): TravelDestination | undefined {
    const current = this.session.storyWorld.currentLocation;
    if (this.stopAt === 'completed') return current ? { ...current } : undefined;
    const place = this.stopAt === 'available' ? quest.places?.available : this.stopAt === 'active' ? quest.places?.active : quest.places?.ready;
    const spot = place?.type === 'fixed' ? place : place?.type === 'alternatives' ? place.spots[0] : undefined;
    if (!spot) return current ? { ...current } : undefined;
    return { map: spot.map, x: spot.x, y: spot.y, facing: 'south' };
  }

  private canFire(event: StoryEvent): boolean {
    if (!event.repeat && this.director.runtime.eventStatus(event.id) === 'completed') return false;
    return !event.condition || this.session.evaluateCondition(event.condition);
  }

  private eventMap(event: StoryEvent): string | undefined {
    if (event.map) return event.map;
    if (event.place?.type === 'fixed') return event.place.map;
    return event.place?.type === 'alternatives' ? event.place.spots[0]?.map : undefined;
  }

  private async fireEvent(event: StoryEvent, _visited = new Set<string>()): Promise<boolean> {
    if (!event.repeat && this.director.runtime.eventStatus(event.id) === 'completed') return true;
    if (event.condition && !this.session.evaluateCondition(event.condition)) return false;
    const mapId = this.eventMap(event);
    if (mapId) this.travelTo(mapId);
    await this.settle();
    const fired = await this.triggerEvent(event, mapId);
    if (fired) this.droveStory = true;
    await this.settle();
    await this.settleActiveEncounters();
    this.session.refresh();
    return fired || (!event.repeat && this.director.runtime.eventStatus(event.id) === 'completed');
  }

  private async triggerEvent(event: StoryEvent, mapId: string | undefined): Promise<boolean> {
    switch (event.source) {
      case 'start':
        return this.director.start();
      case 'region':
        this.recordTrigger('region', event.id);
        return this.director.enterRegion(event.id, event.map ?? mapId ?? this.requireMap());
      case 'map-entry':
        this.recordTrigger('map-entry', event.id);
        return this.director.enterMap(event.key ?? mapId ?? this.requireMap());
      case 'near': {
        this.recordTrigger('near', event.id);
        const located = this.locateEntity(event.entity ?? event.near ?? '', event.entity ? undefined : event.nearCharacterId, [event.map, ...placementMapsOfEvent(this.content.campaign, event)].filter((map): map is string => !!map));
        this.travelTo(located.mapId);
        await this.settle();
        return this.director.approach(event, located.entity, located.mapId);
      }
      case 'interaction': {
        const located = this.locateEntity(event.key ?? '', undefined, [event.map, ...placementMapsOfEvent(this.content.campaign, event)].filter((map): map is string => !!map));
        this.travelTo(located.mapId);
        await this.settle();
        return this.director.interact(located.entity, located.actor);
      }
      case 'battle':
        return this.triggerBattleEvent(event, mapId);
      case 'choice':
        // 选择事件的自动派发被无头过滤（避免同一选择重复起演），完成流程要显式按事件标识起演。
        return this.director.trigger(event);
      default:
        return this.director.notify(event.source, event.key, mapId);
    }
  }

  private requireMap(): string {
    const map = this.currentMapId();
    if (!map) throw new Error('剧情事件缺少地图上下文');
    return map;
  }

  private async triggerBattleEvent(event: StoryEvent, mapId: string | undefined): Promise<boolean> {
    const key = event.key ?? '';
    if (key.startsWith('defeat:')) {
      await this.defeatRealEnemy(key.slice('defeat:'.length), [mapId, ...placementMapsOfEvent(this.content.campaign, event)].filter((map): map is string => !!map));
      return true;
    }
    return this.director.notify('battle', event.key, mapId);
  }

  /** 条件要求了该选择的值就选它；没有目标要求时保持原有取首项行为并记录回退。 */
  private chooseOption(options: ChoiceOption[]): ChoiceOption {
    const choiceId = currentChoiceId(this.director.runtime, this.content.campaign);
    const wanted = choiceId ? this.desiredChoices.get(choiceId) : undefined;
    const picked = (wanted ? options.find(option => option.value === wanted) : undefined) ?? options[0]!;
    if (picked.value !== wanted) this.choiceFallbacks.add(picked.value);
    return picked;
  }

  private async satisfyEventCondition(
    condition: StoryCondition | undefined,
    visitedQuests: Set<string>,
    visitedEvents = new Set<string>(),
  ): Promise<void> {
    if (!condition || this.session.evaluateCondition(condition)) return;
    const flags = extractFlagExpectations(condition);
    const statuses = extractQuestStatuses(condition);
    const references = storyConditionReferences(condition);
    for (const flag of references.flags) {
      const wanted = flags.get(flag) ?? true;
      if (this.session.storyWorld.hasFlag(flag) === wanted) continue;
      const writer = (this.indexes.eventsSettingFlag.get(`${flag}=${wanted}`) ?? []).find(event =>
        !visitedEvents.has(event.id) && (event.repeat || this.director.runtime.eventStatus(event.id) !== 'completed'));
      if (!writer) continue;
      visitedEvents.add(writer.id);
      await this.satisfyEventCondition(writer.condition, visitedQuests, visitedEvents);
      await this.fireEvent(writer, visitedQuests);
      if (this.session.evaluateCondition(condition)) return;
    }
    const choices = extractChoiceExpectations(condition);
    for (const choiceId of references.choices) {
      const wanted = choices.get(choiceId);
      if (wanted === undefined || this.session.storyWorld.choice(choiceId) === wanted) continue;
      const offerers = (this.indexes.eventsOfferingChoice.get(choiceId) ?? []).filter(event =>
        !visitedEvents.has(event.id) && (event.repeat || this.director.runtime.eventStatus(event.id) !== 'completed'));
      // 条件本来就成立的事件先试；不成立的事件再按正式条件补齐，避免无谓地推进别的任务。
      const ordered = [
        ...offerers.filter(event => !event.condition || this.session.evaluateCondition(event.condition)),
        ...offerers.filter(event => !!event.condition && !this.session.evaluateCondition(event.condition)),
      ];
      for (const event of ordered) {
        if (visitedEvents.has(event.id)) continue;
        visitedEvents.add(event.id);
        if (event.condition && !this.session.evaluateCondition(event.condition)) {
          await this.satisfyEventCondition(event.condition, visitedQuests, visitedEvents);
        }
        if (event.nearCharacterId) {
          await this.ensureCharacterPlaced(event.nearCharacterId, placementMapsOfEvent(this.content.campaign, event), visitedEvents);
        }
        if (event.source === 'near') {
          const maps = [event.map, ...placementMapsOfEvent(this.content.campaign, event)].filter((map): map is string => !!map);
          const target = event.entity ?? event.near ?? '';
          if (!this.tryLocateEntity(target, event.entity ? undefined : event.nearCharacterId, maps)) continue;
        }
        this.desiredChoices.set(choiceId, wanted);
        if (this.canFire(event)) await this.fireEvent(event, visitedQuests);
        if (this.session.storyWorld.choice(choiceId) === wanted && this.session.evaluateCondition(condition)) return;
      }
      if (this.session.evaluateCondition(condition)) return;
    }
    for (const eventId of references.events) {
      if (visitedEvents.has(eventId) || this.director.runtime.eventStatus(eventId) === 'completed') continue;
      visitedEvents.add(eventId);
      const event = this.indexes.eventById.get(eventId);
      if (!event) continue;
      await this.satisfyEventCondition(event.condition, visitedQuests, visitedEvents);
      if (this.director.runtime.eventStatus(eventId) !== 'completed') await this.fireEvent(event, visitedQuests);
      if (this.session.evaluateCondition(condition)) return;
    }
    for (const questId of references.quests) {
      if (visitedQuests.has(questId)) continue;
      visitedQuests.add(questId);
      const quest = this.indexes.questById.get(questId);
      if (!quest) continue;
      const expected = statuses.get(questId);
      const wantsRunning = !!expected && (expected.has('ready') || expected.has('active'));
      if (this.session.status(questId) === 'locked') await this.satisfyEventCondition(quest.availableWhen, visitedQuests, visitedEvents);
      if (this.session.status(questId) === 'available' || this.session.status(questId) === 'locked') {
        const accepting = [...(this.indexes.eventsAcceptingQuest.get(questId) ?? [])];
        const event = accepting.find(candidate => this.canFire(candidate))
          ?? accepting.find(candidate => candidate.repeat || this.director.runtime.eventStatus(candidate.id) !== 'completed');
        if (event) {
          if (event.condition && !this.session.evaluateCondition(event.condition)) await this.satisfyEventCondition(event.condition, visitedQuests, visitedEvents);
          await this.fireEvent(event, visitedQuests);
        } else if (quest.giver && this.session.status(questId) === 'available') {
          await this.admitViaGiver(quest, visitedQuests);
        }
      }
      if (this.session.status(questId) === 'active') {
        await this.fulfillQuestGoals(quest, visitedQuests);
        for (const event of this.indexes.eventsReadyingQuest.get(questId) ?? []) {
          if (this.session.status(questId) !== 'active') break;
          if (event.condition && !this.session.evaluateCondition(event.condition)) await this.satisfyEventCondition(event.condition, visitedQuests, visitedEvents);
          if (this.canFire(event)) await this.fireEvent(event, visitedQuests);
        }
      }
      if (this.session.evaluateCondition(condition)) return;
      if (!wantsRunning && (this.session.status(questId) === 'ready' || this.session.status(questId) === 'active')) await this.ensureCompleted(quest);
      if (this.session.evaluateCondition(condition)) return;
    }
  }

  private async fulfillQuestGoals(quest: CampaignQuest, visited: Set<string>): Promise<void> {
    const activeMaps = questPlaceMaps(quest, 'active');
    for (const goal of quest.goals) {
      if (this.session.status(quest.id) !== 'active') break;
      const count = (): number => this.session.quests.get(quest.id)?.goals[goal.id] ?? 0;
      if (goal.kind === 'defeat') {
        let guard = 0;
        while (count() < goal.quantity && this.session.status(quest.id) === 'active' && guard++ < goal.quantity + 10) {
          await this.defeatRealEnemy(goal.target, activeMaps, visited);
        }
      } else if (goal.kind === 'item') {
        await this.acquireQuestItem(quest, goal.target, goal.quantity, visited);
      } else if (goal.kind === 'interact' || goal.kind === 'talk') {
        const capture = (quest.targetChanges ?? []).find(change => change.goal === goal.id && change.actor === goal.target);
        if (capture) {
          // 捕捉目标是“打残一只 → 交互捕获一只”，目标数量大于 1 时要逐个复现。
          let guard = 0;
          while (count() < goal.quantity && this.session.status(quest.id) === 'active' && guard++ < goal.quantity + 10) {
            await captureQuestTarget({
              locateEnemy: (enemyId, maps) => this.locateEnemyForCapture(enemyId, maps),
              travelTo: map => this.travelTo(map),
              settle: () => this.settle(),
              damageEnemy: (enemyId, located) => weakenCaptureTarget({
                session: this.session,
                roster: located.roster,
                battle: this.content.battle,
                heroLevel: this.session.hero?.level ?? 1,
                healthChanged: (enemy, before, after, maximum, source) =>
                  this.director.healthChanged(enemy, before, after, maximum, source),
              }, enemyId, located),
              clearPlacementRemoval: entity => this.session.storyWorld.clearRemovedPlacement(entity),
              visibleEntities: map => this.visibleEntities(map),
              actor: actorId => this.content.world.actors[actorId],
              interact: (entity, actor) => this.director.interact(entity, actor),
              settleEncounters: () => this.settleActiveEncounters(),
            }, quest.id, capture, activeMaps, goal.characterId);
          }
          continue;
        }
        await this.ensureCharacterPlaced(goal.characterId, activeMaps, visited);
        let guard = 0;
        while (count() < goal.quantity && this.session.status(quest.id) === 'active' && guard++ < goal.quantity + 10) {
          await this.interactEntity(this.locateEntity(goal.target, goal.characterId, activeMaps));
          await this.settleActiveEncounters();
        }
      } else if (goal.kind === 'recruit') {
        const emblem = this.session.bag.entries.find(entry => entry.item === goal.target);
        if (!emblem || !this.session.party) throw new Error(`任务 ${quest.id} 缺少招募徽章 ${goal.target}`);
        this.session.party.recruit(emblem.id, () => 0);
        await this.settle();
      }
    }
    for (const handover of quest.handoverItems ?? []) {
      if (this.session.status(quest.id) !== 'active') break;
      await this.acquireQuestItem(quest, handover.item, handover.quantity, visited);
    }
  }

  private itemSourceHost(): QuestItemSourceHost {
    return {
      indexes: this.indexes,
      session: this.session,
      shops: this.content.shops,
      items: this.content.items,
      stats: this.content.stats,
      travelTo: mapId => this.travelTo(mapId),
      settle: () => this.settle(),
      collectLoot: mapId => this.collectLoot(mapId),
      locateEntity: actorOrId => this.tryLocateEntity(actorOrId, undefined, []),
      warn: message => this.warnings.push(message),
    };
  }

  /** 按正式来源补齐任务物品：击杀掉落、地图采集点、剧情发物、商店购买。 */
  private async acquireQuestItem(quest: CampaignQuest, itemId: string, quantity: number, visited: Set<string>): Promise<void> {
    const settled = (): boolean => this.session.status(quest.id) === 'completed';
    const enough = (): boolean => this.session.itemCount(itemId) >= quantity;
    if (enough() || settled()) return;
    for (const enemyId of this.indexes.droppersByQuestItem.get(itemId) ?? []) {
      let guard = 0;
      while (!enough() && !settled() && guard++ < quantity + 20) {
        const before = this.session.itemCount(itemId);
        const dropped = await this.defeatRealEnemy(enemyId, questPlaceMaps(quest, 'active'), visited);
        // 任务掉落按“第一个还缺的任务”轮转：先掉到别的高优先级任务物品时继续打，直到轮到目标物品。
        if (!settled() && this.session.itemCount(itemId) === before
          && !dropped.some(id => this.content.items.items[id]?.category === 'quest')) break;
      }
      if (enough()) return;
    }
    const host = this.itemSourceHost();
    await harvestQuestItemSpawns(host, quest, itemId, quantity, questPlaceMaps(quest, 'active'), settled);
    if (enough() || settled()) return;
    for (const event of this.indexes.eventsGivingItem.get(itemId) ?? []) {
      if (enough()) return;
      if (!event.repeat && this.director.runtime.eventStatus(event.id) === 'completed') continue;
      if (event.condition && !this.session.evaluateCondition(event.condition)) await this.satisfyEventCondition(event.condition, visited);
      if (this.canFire(event)) await this.fireEvent(event, visited);
    }
    if (enough() || settled()) return;
    for (const rewardQuest of this.indexes.questsRewardingItem.get(itemId) ?? []) {
      if (enough() || settled()) break;
      if (visited.has(rewardQuest.id)) continue;
      visited.add(rewardQuest.id);
      if (this.session.status(rewardQuest.id) === 'locked') {
        await this.satisfyEventCondition(rewardQuest.availableWhen, visited);
      }
      if (['available', 'locked'].includes(this.session.status(rewardQuest.id))) await this.ensureActive(rewardQuest);
      if (['active', 'ready'].includes(this.session.status(rewardQuest.id))) await this.ensureCompleted(rewardQuest);
    }
    if (enough() || settled()) return;
    await buyQuestItemFromShops(host, itemId, quantity, settled);
    if (enough() || settled()) return;
    throw new Error(`任务 ${quest.id} 所需物品 ${itemId}（需 ${quantity}，当前 ${this.session.itemCount(itemId)}）在可达掉落、地图采集点、剧情发物与商店中均无可用来源`);
  }

  private collectLoot(mapId: string): number {
    return collectGroundLoot(this.session, mapId, itemId =>
      itemNeededByRunningQuest(this.indexes, this.content.items, this.session, itemId));
  }

  private locateEnemyForCapture(enemyId: string, preferredMaps: readonly string[]): EnemyLocation | undefined {
    return locateEnemyWithMapReset(
      () => this.locateEnemy(enemyId, preferredMaps),
      this.indexes.mapsByEnemy.get(enemyId) ?? [],
      this.content.maps.keys(),
      mapId => this.travelTo(mapId),
    );
  }
  private locateEnemy(enemyId: string, preferredMaps: readonly string[]): EnemyLocation | undefined {
    for (const encounter of this.session.storyWorld.activeEncounters) {
      const spawn = encounter.spawns.find(entry => entry.enemyId === enemyId && this.session.enemyVitals(encounterSpawnId(encounter.id, entry.id)).deadUntil === undefined);
      if (!spawn) continue;
      this.travelTo(encounter.map);
      const map = this.content.maps.get(encounter.map);
      if (!map) continue;
      const roster = makeWorldRoster(this.session, map, this.content.campaign, this.questEnemies);
      const key = encounterSpawnId(encounter.id, spawn.id);
      return { mapId: encounter.map, key, x: spawn.x, y: spawn.y, spawn: roster.source(key) ?? { id: key, enemyId, x: spawn.x, y: spawn.y, respawn: false as const }, roster };
    }
    const candidates: string[] = [];
    for (const mapId of [this.currentMapId(), ...preferredMaps, ...(this.indexes.mapsByEnemy.get(enemyId) ?? [])]) {
      if (mapId && this.content.maps.has(mapId) && !candidates.includes(mapId)) candidates.push(mapId);
    }
    for (const location of this.session.storyWorld.captureState().enemyLocations ?? []) {
      if (location.enemyId === enemyId && !candidates.includes(location.map)) candidates.push(location.map);
    }
    for (const mapId of candidates) {
      const map = this.content.maps.get(mapId)!;
      this.travelTo(mapId);
      let roster = makeWorldRoster(this.session, map, this.content.campaign, this.questEnemies);
      let placed = roster.enemies.find(enemy => enemy.enemyId === enemyId && roster.isPresent(enemy.key));
      if (!placed && roster.spawns.some(spawn => spawn.enemyId === enemyId && spawn.respawn !== false)) {
        this.session.advanceGameTime(65_000);
        roster.refresh();
        placed = roster.enemies.find(enemy => enemy.enemyId === enemyId && roster.isPresent(enemy.key));
      }
      if (!placed) continue;
      const source = roster.source(placed.key);
      if (source) return { mapId, key: placed.key, x: placed.spawn.x, y: placed.spawn.y, spawn: source, roster };
    }
    return undefined;
  }

  private async defeatRealEnemy(enemyId: string, preferredMaps: readonly string[] = [], visited = new Set<string>()): Promise<string[]> {
    let found = this.locateEnemy(enemyId, preferredMaps);
    if (!found) {
      const spawner = (this.indexes.eventsSpawningEnemy.get(enemyId) ?? []).find(event =>
        !visited.has(event.id) && (event.repeat || this.director.runtime.eventStatus(event.id) !== 'completed'));
      if (spawner) {
        const progress = (): number => questDefeatProgress(
          this.indexes.questById.get(this.targetQuestId), this.session.quests.get(this.targetQuestId), enemyId,
        );
        const progressBefore = progress();
        const statusBefore = this.session.status(this.targetQuestId);
        visited.add(spawner.id);
        if (spawner.condition && !this.session.evaluateCondition(spawner.condition)) await this.satisfyEventCondition(spawner.condition, visited);
        if (this.canFire(spawner)) await this.fireEvent(spawner, visited);
        // waitEncounter 的胜利由事件自己的战斗结算，击败后敌人实体已经消失；
        // 只要目标任务的击杀进度或状态前进了，就说明这场仗已经打完，不再要求现场还有敌人。
        if (progress() > progressBefore || this.session.status(this.targetQuestId) !== statusBefore) return [];
        found = this.locateEnemy(enemyId, [this.currentMapId(), ...preferredMaps].filter((map): map is string => !!map));
      }
    }
    if (!found) throw new Error(`在当前可达地图与剧情刷怪事件中找不到敌人 ${enemyId}`);
    const enemy = this.content.battle.enemies.find(entry => entry.id === enemyId);
    if (!enemy) throw new Error(`敌人定义缺失：${enemyId}`);
    const map = this.content.maps.get(found.mapId);
    if (!map) throw new Error(`敌人所在地图不存在：${found.mapId}`);
    const beforeDropIds = new Set(groundLootFor(this.session).dropsOnMap(found.mapId).map(drop => drop.id));
    const result = this.session.settleEnemyDefeat({
      key: found.key,
      spawn: found.spawn,
      enemy,
      map: found.mapId,
      x: found.x,
      y: found.y,
      lootLevel: map.lootLevel ?? 1,
      enemyLevel: enemy.level ?? 1,
      elite: false,
      earnsExperience: true,
      pressureMode: false,
      drops: this.content.drops,
      stats: this.content.stats,
      random: () => 0,
      landing: (x, y) => ({ x, y }),
    });
    if (!result) throw new Error(`敌人 ${enemyId} (${found.key}) 结算失败`);
    result.notify();
    const droppedItems = groundLootFor(this.session)
      .dropsOnMap(found.mapId)
      .filter(drop => !beforeDropIds.has(drop.id) && drop.reward.kind === 'item')
      .map(drop => (drop.reward.kind === 'item' ? drop.reward.item : ''));
    this.collectLoot(found.mapId);
    await this.settle();
    await this.settleActiveEncounters();
    return droppedItems;
  }

  private async settleActiveEncounters(): Promise<void> {
    let guard = 0;
    while (this.session.storyWorld.activeEncounters.length > 0 && guard++ < 20) {
      const encounter = this.session.storyWorld.activeEncounters[0]!;
      this.travelTo(encounter.map);
      const map = this.content.maps.get(encounter.map);
      if (!map) throw new Error(`遭遇地图不存在：${encounter.map}`);
      const roster = makeWorldRoster(this.session, map, this.content.campaign, this.questEnemies);
      for (const spawn of encounter.spawns) {
        const key = encounterSpawnId(encounter.id, spawn.id);
        const enemy = this.content.battle.enemies.find(entry => entry.id === spawn.enemyId);
        if (!enemy) throw new Error(`遭遇敌人定义缺失：${spawn.enemyId}`);
        const source = roster.source(key) ?? { id: key, enemyId: spawn.enemyId, x: spawn.x, y: spawn.y, respawn: false as const };
        const result = this.session.settleEnemyDefeat({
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
          drops: this.content.drops,
          stats: this.content.stats,
          random: () => 0,
          landing: (x, y) => ({ x, y }),
        });
        result?.notify();
        this.collectLoot(map.id);
        await this.settle();
      }
      for (const done of roster.completedEncounters()) {
        await this.director.encounterResult(done.id, 'won', `headless:${done.id}:won`);
        await this.settle();
      }
      if (this.session.storyWorld.encounter(encounter.id)?.status === 'active') {
        await this.director.encounterResult(encounter.id, 'won', `headless:${encounter.id}:won`);
        await this.settle();
      }
    }
  }
}

/**
 * 用真实 `StoryDirector` 和影子 `Session` 把一份存档向前推进到目标任务阶段。
 * 只推进目标任务及其条件引用的前置；无关任务、另一条主线与背包事实保持原样。
 */
export async function advanceStoryHeadless(request: HeadlessStoryRequest): Promise<HeadlessStoryResult> {
  return new HeadlessStoryDriver(request).run();
}
