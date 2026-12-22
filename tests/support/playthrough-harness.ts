import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { prepareSavedGame, type SavedGameContent } from '../../src/application/saved-game.ts';
import type { StoryWorldViewSnapshot } from '../../src/application/world-snapshot.ts';
import type { ChoiceOption, QuestRewardReceipt, QuestStatus, TravelDestination } from '../../src/domain/content.ts';
import { groundLootFor } from '../../src/domain/ground-loot.ts';
import type { SaveGame } from '../../src/domain/save-game.ts';
import type { StoryEvent } from '../../src/domain/story-graph.ts';
import type { StoryEncounter } from '../../src/domain/story-world.ts';
import { encounterSpawnId } from '../../src/domain/world-enemies.ts';
import {
  createStoryTestRuntime,
  loadOfficialQuestContent,
  type QuestHarnessContent,
  type QuestHarnessOptions,
} from './story-test-runtime.ts';

export const DEFAULT_PLAYTHROUGH_SEED = 0x5eed_1234;

type StoryTestRuntime = ReturnType<typeof createStoryTestRuntime>;
type PopupGate = ReturnType<StoryTestRuntime['pauseOnPopup']>;

export interface SeededRandom {
  readonly seed: number;
  readonly draws: number;
  next(): number;
}

/** 小型确定性随机源：同一个种子总是产生同一串 [0, 1) 浮点数。 */
export function createSeededRandom(seed: number): SeededRandom {
  let state = seed >>> 0;
  let draws = 0;
  return {
    get seed() {
      return seed >>> 0;
    },
    get draws() {
      return draws;
    },
    next() {
      draws += 1;
      state = (state + 0x6d2b79f5) >>> 0;
      let mixed = state;
      mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
      mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    },
  };
}

export interface PlaythroughHarnessOptions {
  content?: QuestHarnessContent;
  classId?: string;
  targetQuestId?: string;
  seed?: number;
  validateStages?: boolean;
  saved?: SaveGame<StoryWorldViewSnapshot>;
  /** 默认 false：任务弹窗会停在等待确认，必须显式调用 confirmPopup 才继续。 */
  autoConfirmPopups?: boolean;
  allowRecursiveConditionSolve?: boolean;
  onStageAction?: QuestHarnessOptions['onStageAction'];
}

export interface PendingPopup {
  kind: 'start' | 'complete';
  questId: string;
  reward?: QuestRewardReceipt;
}

export interface PlaythroughAction {
  index: number;
  kind: string;
  name: string;
  params: Record<string, unknown>;
  startedAtMs: number;
  durationMs: number;
  gameTimeMs: number;
  result?: Record<string, unknown>;
  error?: string;
}

export interface PlaythroughStateSummary {
  location: TravelDestination | undefined;
  classId: string | undefined;
  level: number;
  money: number;
  quests: Record<string, QuestStatus>;
  completedEvents: string[];
  activeEncounters: { id: string; definitionId?: string; map: string; status: string }[];
  choices: Record<string, string>;
  bagEntries: number;
}

export interface StableSave {
  label: string;
  actionIndex: number;
  capturedAtMs: number;
  gameTimeMs: number;
  seed: number;
  draws: number;
  format: number;
  savedAt: number | undefined;
  bytes: number;
  sha256: string;
  serialized: string;
  record: SaveGame<StoryWorldViewSnapshot>;
  summary: PlaythroughStateSummary;
  preparedSummary: PlaythroughStateSummary;
}

export interface InteractOutcome {
  mapId: string;
  entityId: string;
  actor: string;
  characterId: string | undefined;
  nearEvent: string | undefined;
  /** 弹窗暂停时尚未决定动作类型；确认弹窗后动作日志会补齐实际类型。 */
  actionKind?: string;
}

export interface EntitySelector {
  actor: string;
  characterId?: string;
  /** 期望所在/优先搜索地图；传了会在定位后断言一致，避免同名实体串图。 */
  mapId?: string;
  preferredMaps?: readonly string[];
}

export interface EncounterOutcome {
  encounters: {
    id: string;
    definitionId?: string;
    map: string;
    spawns: { key: string; enemyId: string; pickedDrops: number; rewards: string[] }[];
  }[];
}

export interface RecordedChoice {
  value: string;
  choiceKey?: string;
  options: string[];
  actionIndex: number;
}

export interface SaveRoundtrip<T extends PlaythroughHarness = PlaythroughHarness> {
  save: StableSave;
  restored: T;
  restoredSummary: PlaythroughStateSummary;
}

type ActionOutcome = { ok: true; value: unknown } | { ok: false; error: unknown };

interface DeferredAction {
  action: PlaythroughAction;
  outcome: Promise<ActionOutcome>;
  errorsBefore: number;
  summarize?: (result: unknown) => Record<string, unknown>;
}

const PLAYER_TRIGGERABLE_EVENT_SOURCES = new Set<StoryEvent['source']>([
  'start',
  'region',
  'near',
  'interaction',
  'map-entry',
]);

function savedGameContent(content: QuestHarnessContent): SavedGameContent {
  return {
    campaign: content.campaign,
    world: content.world,
    storyClasses: content.storyClasses,
    items: content.items,
    characterStats: content.stats,
    battleCatalog: content.battle,
    companions: content.companions,
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function summarizeSession(
  session: StoryTestRuntime['session'],
  content: QuestHarnessContent,
  location: TravelDestination | undefined = session.storyWorld.currentLocation,
): PlaythroughStateSummary {
  const world = session.storyWorld.captureState();
  const quests: Record<string, QuestStatus> = {};
  for (const quest of content.campaign.quests) {
    const status = session.status(quest.id);
    if (status !== 'locked') quests[quest.id] = status;
  }
  const choices = Object.fromEntries([...world.choices].sort(([left], [right]) => left.localeCompare(right)));
  return {
    location: location ? { ...location } : undefined,
    classId: session.character?.classId ?? session.hero?.classId,
    level: session.hero?.level ?? session.player?.level ?? 1,
    money: session.money,
    quests,
    completedEvents: [...session.runtimeState.completedEvents],
    activeEncounters: session.storyWorld.activeEncounters.map(encounter => ({
      id: encounter.id,
      ...(encounter.definitionId !== undefined ? { definitionId: encounter.definitionId } : {}),
      map: encounter.map,
      status: encounter.status,
    })),
    choices,
    bagEntries: session.bag.entries.length,
  };
}

/**
 * 无头真实剧情自动通关宿主：封装 createStoryTestRuntime 与真实 Session/StoryDirector/GameUI，
 * 只暴露玩家可观察动作原语，不调用 forceAvailable/forceProgress/installTrustedState 或 kind:'place'。
 */
export class PlaythroughHarness {
  readonly content: QuestHarnessContent;
  readonly runtime: StoryTestRuntime;
  readonly session: StoryTestRuntime['session'];
  readonly director: StoryTestRuntime['director'];
  readonly ui: StoryTestRuntime['ui'];
  readonly log: StoryTestRuntime['log'];
  readonly seed: number;
  readonly autoConfirmPopups: boolean;
  readonly classId: string | undefined;
  readonly targetQuestId: string | undefined;
  readonly validateStages: boolean;
  readonly allowRecursiveConditionSolve: boolean;
  readonly startedFromSave: boolean;
  readonly actions: PlaythroughAction[] = [];
  readonly checkpoints: StableSave[] = [];
  readonly recordedChoices: RecordedChoice[] = [];

  private readonly random: SeededRandom;
  private readonly startedAtMs: number;
  private readonly pendingChoices: { value: string; actionIndex: number }[] = [];
  private readonly popupWaiters: (() => void)[] = [];
  private readonly deferredActions: DeferredAction[] = [];
  private pauseGate: PopupGate | undefined;

  constructor(options: PlaythroughHarnessOptions = {}) {
    this.content = options.content ?? loadOfficialQuestContent();
    this.seed = options.seed ?? DEFAULT_PLAYTHROUGH_SEED;
    this.random = createSeededRandom(this.seed);
    this.autoConfirmPopups = options.autoConfirmPopups ?? false;
    this.classId = options.classId;
    this.targetQuestId = options.targetQuestId;
    this.validateStages = options.validateStages ?? true;
    this.allowRecursiveConditionSolve = options.allowRecursiveConditionSolve ?? true;
    this.startedFromSave = options.saved !== undefined;
    this.startedAtMs = performance.now();

    // onPopupOpen 在运行时检查暂停门前执行；在这里给每个弹窗重新装门，
    // 这样确认上一个弹窗后自动触发的下一个弹窗也仍然等待玩家确认。
    let pauseOnPopup: ((kind: 'start' | 'complete' | 'any') => PopupGate) | undefined;
    const created = createStoryTestRuntime(this.content, {
      classId: options.classId,
      targetQuestId: options.targetQuestId,
      saved: options.saved,
      validateStages: this.validateStages,
      allowRecursiveConditionSolve: this.allowRecursiveConditionSolve,
      onStageAction: options.onStageAction,
      chooseOption: (choices, context) => this.pickChoice(choices, context),
      onPopupOpen: () => {
        if (this.autoConfirmPopups) return;
        this.pauseGate = pauseOnPopup?.('any');
        for (const resolve of this.popupWaiters.splice(0)) resolve();
      },
    });
    pauseOnPopup = kind => created.pauseOnPopup(kind);
    this.runtime = created;
    this.session = created.session;
    this.director = created.director;
    this.ui = created.ui;
    this.log = created.log;
  }

  get currentLocation(): TravelDestination | undefined {
    return this.session.storyWorld.currentLocation;
  }

  get randomDraws(): number {
    return this.random.draws;
  }

  get pendingChoiceValues(): string[] {
    return this.pendingChoices.map(entry => entry.value);
  }

  get latestCheckpoint(): StableSave | undefined {
    return this.checkpoints.at(-1);
  }

  pendingPopup(): PendingPopup | undefined {
    const quest = this.ui.quest;
    if (!quest) return undefined;
    return {
      kind: quest.kind,
      questId: quest.definition.id,
      ...(quest.reward !== undefined ? { reward: quest.reward } : {}),
    };
  }

  visibleEntities(mapId?: string): ReturnType<StoryTestRuntime['visibleEntities']> {
    return this.runtime.visibleEntities(mapId);
  }

  summary(): PlaythroughStateSummary {
    return summarizeSession(this.session, this.content);
  }

  assertStable(): void {
    const popup = this.pendingPopup();
    assert.equal(
      popup,
      undefined,
      popup ? `有任务弹窗等待确认：${popup.kind}:${popup.questId}` : '有任务弹窗等待确认',
    );
    assert.equal(this.director.busy, false, '真实导演仍在演出中，当前不是稳定检查点');
    assert.equal(this.ui.pending, null, '对白仍在等待推进');
    assert.equal(this.ui.choices, undefined, '存在等待选择的选项');
    this.assertNoDirectorErrors();
  }

  assertNoDirectorErrors(): void {
    const errors = this.log.errors.map(entry => errorMessage(entry.error));
    assert.deepEqual(errors, [], `导演记录了错误：${errors.join('；')}`);
  }

  assertNoPendingChoices(): void {
    assert.deepEqual(
      this.pendingChoices,
      [],
      `还有尚未被游戏消费的选项队列：${this.pendingChoices.map(entry => entry.value).join(', ')}`,
    );
  }

  async startNewGame(): Promise<void> {
    assert.equal(this.startedFromSave, false, '读档宿主不能调用 startNewGame');
    const startScript = this.content.campaign.start.script;
    const startEvent = this.content.campaign.events.find(
      event => event.source === 'start' && (event.script === startScript || event.id === startScript),
    );
    assert.ok(startEvent, `找不到新局开场事件：${startScript}`);
    await this.runAction('new-game', 'startNewGame', { eventId: startEvent.id }, async () => {
      await this.fireEvent(startEvent);
      return {};
    }, {
      raceAtPopup: true,
      summarize: () => ({
        eventId: startEvent.id,
        map: this.currentLocation?.map ?? null,
      }),
    });
  }

  async triggerEvent(eventId: string): Promise<void> {
    const event = this.content.campaign.events.find(entry => entry.id === eventId);
    assert.ok(event, `缺少剧情事件：${eventId}`);
    assert.ok(
      PLAYER_TRIGGERABLE_EVENT_SOURCES.has(event.source),
      `triggerEvent 只接受玩家可直接触发的事件源；${eventId} 的来源是 ${event.source}`,
    );
    await this.runAction('trigger-event', `triggerEvent:${eventId}`, { eventId }, async () => {
      await this.fireEvent(event);
      return {};
    }, {
      raceAtPopup: true,
      summarize: () => ({
        eventId,
        source: event.source,
        map: this.currentLocation?.map ?? null,
        completed: this.session.runtimeState.completedEvents.includes(eventId),
      }),
    });
  }

  async travel(mapId: string): Promise<void> {
    const map = this.content.maps.get(mapId);
    assert.ok(map, `目标地图不存在：${mapId}`);
    await this.runAction('travel', `travel:${mapId}`, { mapId }, async () => {
      const from = this.currentLocation?.map;
      if (from !== mapId && from && !this.runtime.reachableMapsFrom(from).has(mapId)) {
        assert.fail(`跨图不可达：${from} 经已开启出口无法到达 ${mapId}`);
      }
      this.runtime.travelToMapEntrance(mapId);
      await this.runtime.settle();
      return {};
    }, {
      raceAtPopup: true,
      summarize: () => ({
        map: this.currentLocation?.map ?? null,
        x: this.currentLocation?.x ?? null,
        y: this.currentLocation?.y ?? null,
      }),
    });
  }

  async interact(selector: EntitySelector): Promise<InteractOutcome> {
    const preferredMaps = selector.preferredMaps ?? (selector.mapId ? [selector.mapId] : []);
    let partial: InteractOutcome | undefined;
    return this.runAction(
      'interact',
      `interact:${selector.actor}${selector.characterId ? `(${selector.characterId})` : ''}`,
      {
        actor: selector.actor,
        ...(selector.characterId !== undefined ? { characterId: selector.characterId } : {}),
        ...(selector.mapId !== undefined ? { mapId: selector.mapId } : {}),
        preferredMaps: [...preferredMaps],
      },
      async () => {
        const found = this.runtime.locateEntity(selector.actor, selector.characterId, preferredMaps);
        if (selector.mapId) {
          assert.equal(
            found.mapId,
            selector.mapId,
            `目标 ${selector.actor}(${selector.characterId ?? found.entity.id}) 出现在 ${found.mapId}，不在期望地图 ${selector.mapId}`,
          );
        }
        const nearEvent = this.session.nearEvent(found.entity, found.mapId)?.id;
        partial = {
          mapId: found.mapId,
          entityId: found.entity.id,
          actor: found.entity.actor,
          characterId: found.entity.characterId,
          nearEvent,
        };
        const actionKind = await this.runtime.interactWithEntity(found.entity, found.mapId);
        return { ...partial, actionKind };
      },
      {
        raceAtPopup: true,
        onPaused: () => partial ?? {
          mapId: this.currentLocation?.map ?? '',
          entityId: '',
          actor: selector.actor,
          characterId: selector.characterId,
          nearEvent: undefined,
        },
        summarize: result => ({
          map: result.mapId,
          entityId: result.entityId,
          nearEvent: result.nearEvent ?? null,
          actionKind: result.actionKind ?? 'paused-at-popup',
        }),
      },
    );
  }

  async choose(value: string): Promise<void> {
    await this.runAction(
      'choose',
      `choose:${value}`,
      { value },
      () => {
        const actionIndex = this.actions.at(-1)?.index ?? 0;
        this.pendingChoices.push({ value, actionIndex });
        return undefined;
      },
      {
        requiresStable: false,
        allowPendingPopup: true,
        summarize: () => ({ queued: value, pending: this.pendingChoiceValues }),
      },
    );
  }

  async confirmPopup(expected?: { kind?: 'start' | 'complete'; questId?: string }): Promise<PendingPopup> {
    const pending = this.pendingPopup();
    assert.ok(pending, '当前没有等待确认的任务弹窗');
    if (expected?.kind) assert.equal(pending.kind, expected.kind, `弹窗类型不符：期望 ${expected.kind}，实际 ${pending.kind}`);
    if (expected?.questId) {
      assert.equal(pending.questId, expected.questId, `弹窗任务不符：期望 ${expected.questId}，实际 ${pending.questId}`);
    }
    return this.runAction(
      'confirm-popup',
      `confirmPopup:${pending.kind}:${pending.questId}`,
      { kind: pending.kind, questId: pending.questId },
      async () => {
        const gate = this.pauseGate;
        assert.ok(gate, '任务弹窗没有挂在可确认的暂停门上');
        assert.equal(gate.isOpen(), true, '任务弹窗暂停门尚未打开');
        this.pauseGate = undefined;
        await gate.confirm();
        if (!this.pendingPopup()) {
          await this.drainDeferredActions();
          this.assertStable();
        }
        return pending;
      },
      {
        requiresStable: false,
        allowPendingPopup: true,
        summarize: result => ({
          kind: result.kind,
          questId: result.questId,
          pendingAfter: this.pendingPopup()?.questId ?? null,
        }),
      },
    );
  }

  async winEncounter(target?: string): Promise<EncounterOutcome> {
    let partial: EncounterOutcome = { encounters: [] };
    return this.runAction(
      'win-encounter',
      `winEncounter:${target ?? 'all'}`,
      { target: target ?? null },
      async () => {
        const active = [...this.session.storyWorld.activeEncounters].filter(
          encounter =>
            target === undefined ||
            encounter.definitionId === target ||
            encounter.id === target ||
            encounter.id.endsWith(`:${target}`),
        );
        assert.ok(
          active.length > 0,
          `当前没有匹配的进行中遭遇战：${target ?? '任意'}（在场：${this.session.storyWorld.activeEncounters
            .map(encounter => encounter.definitionId ?? encounter.id)
            .join(', ') || '无'}）`,
        );
        const encounters: EncounterOutcome['encounters'] = [];
        partial = { encounters };
        for (const encounter of active) encounters.push(await this.settleEncounter(encounter));
        return { encounters };
      },
      {
        raceAtPopup: true,
        onPaused: () => partial,
        summarize: result => ({
          encounters: result.encounters.map(entry => ({
            id: entry.id,
            definitionId: entry.definitionId ?? null,
            map: entry.map,
            kills: entry.spawns.length,
            pickedDrops: entry.spawns.reduce((sum, spawn) => sum + spawn.pickedDrops, 0),
          })),
        }),
      },
    );
  }

  async winActiveEncounters(): Promise<EncounterOutcome> {
    return this.winEncounter(undefined);
  }

  async wait(milliseconds: number): Promise<void> {
    assert.ok(Number.isFinite(milliseconds) && milliseconds >= 0, `等待时间无效：${milliseconds}`);
    await this.runAction(
      'wait',
      `wait:${milliseconds}ms`,
      { milliseconds },
      async () => {
        this.advanceTime(milliseconds);
        await this.runtime.settle();
      },
      { raceAtPopup: true, summarize: () => ({ gameTimeMs: this.session.nowMs }) },
    );
  }

  async pickup(
    item: string,
    quantity = 1,
    options: { maxRounds?: number } = {},
  ): Promise<{ item: string; received: number; rounds: number }> {
    assert.ok(quantity > 0, `拾取数量必须大于 0：${quantity}`);
    const maxRounds = options.maxRounds ?? 4;
    return this.runAction(
      'pickup',
      `pickup:${item}x${quantity}`,
      { item, quantity, maxRounds },
      async () => {
        const location = this.currentLocation;
        assert.ok(location, '玩家没有当前地图位置');
        const map = this.content.maps.get(location.map);
        assert.ok(map, `当前地图不存在：${location.map}`);
        let received = 0;
        let rounds = 0;
        let stalled = 0;
        while (received < quantity) {
          const store = groundLootFor(this.session);
          const drop = store.forMap(map.id).find(
            entry => entry.reward.kind === 'item' && entry.reward.item === item,
          );
          if (!drop) {
            assert.ok(rounds < maxRounds, `地面物品 ${item} 在 ${map.id} 等待 ${rounds} 轮后仍未出现（${received}/${quantity}）`);
            this.advanceTime(60_000);
            await this.runtime.settle();
            rounds += 1;
            continue;
          }
          const { cells } = this.runtime.reachableCellsWithDynamicObstacles(map.id);
          const candidates = cells.filter(
            point => Math.abs(point.x - drop.x) <= 12 && Math.abs(point.y - drop.y) <= 12,
          );
          assert.ok(
            candidates.length > 0,
            `地面物品 ${item} 在 ${map.id}@(${drop.x},${drop.y}) 附近没有可站立拾取格`,
          );
          const current = this.currentLocation!;
          candidates.sort(
            (left, right) =>
              Math.hypot(left.x - current.x, left.y - current.y) - Math.hypot(right.x - current.x, right.y - current.y),
          );
          const stand = candidates[0]!;
          this.session.movePlayer({ ...current, x: stand.x, y: stand.y });
          const picked = store.collectNearby(map.id, stand.x, stand.y, reward => {
            if (reward.kind === 'money') {
              this.session.gainMoney(reward.amount);
              return true;
            }
            return reward.instance
              ? Boolean(this.session.bag.receiveDrop(reward.instance))
              : Boolean(this.session.bag.add(reward.item, reward.quantity));
          });
          assert.ok(picked.length > 0, `到达拾取格 (${stand.x},${stand.y}) 后没有收到地面物品 ${item}`);
          this.session.questItemGenerators.collected(picked.map(entry => entry.id), this.session.combatTick);
          const gained = picked.reduce(
            (sum, entry) =>
              sum + (entry.reward.kind === 'item' && entry.reward.item === item ? entry.reward.quantity : 0),
            0,
          );
          received += gained;
          if (gained === 0) {
            stalled += 1;
            assert.ok(stalled < 3, `拾取 ${item} 连续 ${stalled} 次没有进展（${received}/${quantity}）`);
          } else stalled = 0;
          this.session.emit();
          await this.runtime.settle();
        }
        return { item, received, rounds };
      },
      {
        summarize: result => ({ item: result.item, received: result.received, rounds: result.rounds }),
      },
    );
  }

  async checkpoint(label: string): Promise<StableSave> {
    return this.runAction(
      'checkpoint',
      `checkpoint:${label}`,
      { label },
      () => {
        const save = this.captureStableSave(label);
        this.checkpoints.push(save);
        return save;
      },
      {
        summarize: save => ({
          label: save.label,
          bytes: save.bytes,
          format: save.format,
          sha256: save.sha256,
          actionIndex: save.actionIndex,
        }),
      },
    );
  }

  captureStableSave(label: string): StableSave {
    this.assertStable();
    const record = this.runtime.saveGame();
    const serialized = JSON.stringify(record);
    const bytes = Buffer.byteLength(serialized, 'utf8');
    const parsed = JSON.parse(serialized) as SaveGame<StoryWorldViewSnapshot>;
    const prepared = prepareSavedGame(parsed, savedGameContent(this.content));
    const preparedSummary = summarizeSession(
      prepared.session,
      this.content,
      prepared.world.location ?? prepared.session.storyWorld.currentLocation,
    );
    const summary = this.summary();
    assert.deepEqual(
      preparedSummary,
      summary,
      `稳定存档 ${label} 经 captureSessionSave -> 序列化 -> prepareSavedGame 读回后状态不一致`,
    );
    return {
      label,
      actionIndex: this.actions.at(-1)?.index ?? this.actions.length,
      capturedAtMs: performance.now() - this.startedAtMs,
      gameTimeMs: this.session.nowMs,
      seed: this.seed,
      draws: this.random.draws,
      format: record.format,
      savedAt: record.summary.savedAt,
      bytes,
      sha256: createHash('sha256').update(serialized).digest('hex'),
      serialized,
      record: parsed,
      summary,
      preparedSummary,
    };
  }

  /** 走完真实存档链：captureSessionSave -> JSON 序列化 -> prepareSavedGame -> 新宿主安装并读回。 */
  async saveLoadRoundtrip(label: string): Promise<SaveRoundtrip> {
    const save = await this.runAction(
      'save',
      `save:${label}`,
      { label },
      () => {
        const stable = this.captureStableSave(label);
        this.checkpoints.push(stable);
        return stable;
      },
      {
        summarize: stable => ({
          label: stable.label,
          bytes: stable.bytes,
          format: stable.format,
          sha256: stable.sha256,
        }),
      },
    );
    const restored = new PlaythroughHarness({
      content: this.content,
      classId: this.classId,
      targetQuestId: this.targetQuestId,
      seed: save.seed,
      validateStages: this.validateStages,
      allowRecursiveConditionSolve: this.allowRecursiveConditionSolve,
      saved: save.record,
      autoConfirmPopups: this.autoConfirmPopups,
    });
    try {
      restored.recordLoadAction(save);
      restored.assertStable();
      const restoredSummary = restored.summary();
      assert.deepEqual(restoredSummary, save.summary, `读档宿主 ${label} 安装后的状态与存档摘要不一致`);
      return { save, restored, restoredSummary };
    } catch (error) {
      restored.dispose();
      throw error;
    }
  }

  dispose(): void {
    this.runtime.dispose();
  }

  private recordLoadAction(save: StableSave): void {
    this.actions.push({
      index: 0,
      kind: 'load',
      name: `load:${save.label}`,
      params: { label: save.label, bytes: save.bytes, format: save.format, sha256: save.sha256 },
      startedAtMs: 0,
      durationMs: 0,
      gameTimeMs: this.session.nowMs,
      result: {
        map: this.currentLocation?.map ?? null,
        seed: save.seed,
        draws: save.draws,
      },
    });
  }

  private async fireEvent(event: StoryEvent): Promise<void> {
    const fired = await this.runtime.fireStoryEvent(event);
    assert.equal(
      fired,
      true,
      `事件未触发：${event.id}（source=${event.source}，当前地图=${this.currentLocation?.map ?? '未知'}）`,
    );
  }

  private async settleEncounter(encounter: StoryEncounter): Promise<EncounterOutcome['encounters'][number]> {
    if (this.currentLocation?.map !== encounter.map) {
      this.runtime.travelToMapEntrance(encounter.map);
      await this.runtime.settle();
    }
    const map = this.content.maps.get(encounter.map);
    assert.ok(map, `遭遇战地图不存在：${encounter.map}`);
    const spawns: EncounterOutcome['encounters'][number]['spawns'] = [];
    for (const spawn of encounter.spawns) {
      const enemy = this.content.battle.enemies.find(entry => entry.id === spawn.enemyId);
      assert.ok(enemy, `遭遇战敌人定义不存在：${spawn.enemyId}`);
      const key = encounterSpawnId(encounter.id, spawn.id);
      const source = { id: key, enemyId: spawn.enemyId, x: spawn.x, y: spawn.y, respawn: false as const };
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
        drops: this.content.drops,
        stats: this.content.stats,
        random: () => this.random.next(),
        landing: (x, y) => ({ x, y }),
      });
      assert.ok(result, `遭遇战敌人无法结算（已死亡或落点无效）：${key}`);
      result.notify();
      const picked = groundLootFor(this.session).collectNearby(map.id, spawn.x, spawn.y, reward => {
        if (reward.kind === 'money') {
          this.session.gainMoney(reward.amount);
          return true;
        }
        return reward.instance
          ? Boolean(this.session.bag.receiveDrop(reward.instance))
          : Boolean(this.session.bag.add(reward.item, reward.quantity));
      });
      if (picked.length > 0) {
        this.session.questItemGenerators.collected(picked.map(drop => drop.id), this.session.combatTick);
      }
      spawns.push({
        key,
        enemyId: spawn.enemyId,
        pickedDrops: picked.length,
        rewards: picked.map(drop =>
          drop.reward.kind === 'item'
            ? `${drop.reward.item}x${drop.reward.quantity}`
            : `money:${drop.reward.kind === 'money' ? drop.reward.amount : 0}`,
        ),
      });
    }
    const resolved = await this.director.encounterResult(encounter.id, 'won', `playthrough:${encounter.id}:won`);
    assert.equal(resolved, true, `导演未接受遭遇战胜利结果：${encounter.id}`);
    await this.runtime.settle();
    return {
      id: encounter.id,
      ...(encounter.definitionId !== undefined ? { definitionId: encounter.definitionId } : {}),
      map: encounter.map,
      spawns,
    };
  }

  private advanceTime(milliseconds: number): void {
    const location = this.currentLocation;
    assert.ok(location, '玩家没有当前地图位置');
    const map = this.content.maps.get(location.map);
    assert.ok(map, `当前地图不存在：${location.map}`);
    this.session.enterMap(map.id, map.questItemSpawns ?? [], map);
    this.session.advanceGameTime(milliseconds);
    this.session.advanceCombatFrames(milliseconds, () => {});
  }

  private pickChoice(
    choices: ChoiceOption[],
    context: { choiceKey?: string; casesMap?: Record<string, { script: string; node: string }> },
  ): ChoiceOption | undefined {
    const queued = this.pendingChoices.shift();
    if (!queued) return undefined;
    const picked = choices.find(option => option.value === queued.value);
    if (!picked) {
      assert.fail(
        `玩家选项 ${queued.value} 不在当前选择中（choice=${context.choiceKey ?? '未知'}，可选=[${choices
          .map(option => option.value)
          .join(', ')}]）`,
      );
    }
    this.recordedChoices.push({
      value: picked.value,
      ...(context.choiceKey !== undefined ? { choiceKey: context.choiceKey } : {}),
      options: choices.map(option => option.value),
      actionIndex: queued.actionIndex,
    });
    return picked;
  }

  private async runAction<T>(
    kind: string,
    name: string,
    params: Record<string, unknown>,
    work: () => Promise<T> | T,
    options: {
      requiresStable?: boolean;
      allowPendingPopup?: boolean;
      raceAtPopup?: boolean;
      onPaused?: () => T;
      summarize?: (result: T) => Record<string, unknown>;
    } = {},
  ): Promise<T> {
    const requiresStable = options.requiresStable ?? true;
    if (requiresStable) {
      this.assertStable();
    } else if (!options.allowPendingPopup) {
      assert.equal(this.pendingPopup(), undefined, '存在未确认的任务弹窗');
    }
    const action: PlaythroughAction = {
      index: this.actions.length,
      kind,
      name,
      params,
      startedAtMs: performance.now() - this.startedAtMs,
      durationMs: 0,
      gameTimeMs: this.session.nowMs,
    };
    this.actions.push(action);
    const errorsBefore = this.log.errors.length;
    const outcome: Promise<ActionOutcome> = Promise.resolve()
      .then(work)
      .then(
        value => ({ ok: true as const, value }),
        error => ({ ok: false as const, error }),
      );
    if (!options.raceAtPopup || this.autoConfirmPopups) {
      const result = await outcome;
      const failure = this.finalizeActionOutcome(
        action,
        result,
        errorsBefore,
        options.summarize as ((result: unknown) => Record<string, unknown>) | undefined,
      );
      if (failure !== undefined) throw failure;
      return result.ok ? result.value as T : (undefined as T);
    }
    let resolvePopup: (() => void) | undefined;
    const popupPromise = new Promise<void>(resolve => {
      resolvePopup = resolve;
      this.popupWaiters.push(resolve);
    });
    const first = await Promise.race([
      outcome.then(result => ({ kind: 'outcome' as const, result })),
      popupPromise.then(() => ({ kind: 'popup' as const })),
    ]);
    if (resolvePopup) {
      const at = this.popupWaiters.indexOf(resolvePopup);
      if (at >= 0) this.popupWaiters.splice(at, 1);
    }
    if (first.kind === 'outcome') {
      const failure = this.finalizeActionOutcome(
        action,
        first.result,
        errorsBefore,
        options.summarize as ((result: unknown) => Record<string, unknown>) | undefined,
      );
      if (failure !== undefined) throw failure;
      return first.result.ok ? first.result.value as T : (undefined as T);
    }
    const pausedAt = this.pendingPopup();
    assert.ok(pausedAt, '弹窗暂停信号触发，但当前没有打开的任务弹窗');
    action.result = { pausedAtPopup: `${pausedAt.kind}:${pausedAt.questId}` };
    action.durationMs = performance.now() - this.startedAtMs - action.startedAtMs;
    action.gameTimeMs = this.session.nowMs;
    this.deferredActions.push({
      action,
      outcome,
      errorsBefore,
      summarize: options.summarize as ((result: unknown) => Record<string, unknown>) | undefined,
    });
    return options.onPaused ? options.onPaused() : (undefined as T);
  }

  private finalizeActionOutcome(
    action: PlaythroughAction,
    outcome: ActionOutcome,
    errorsBefore: number,
    summarize?: (result: unknown) => Record<string, unknown>,
  ): unknown {
    let failure: unknown;
    if (outcome.ok) {
      action.result = summarize ? summarize(outcome.value) : {};
      if (this.log.errors.length > errorsBefore) {
        failure = this.log.errors[errorsBefore]!.error;
      }
    } else {
      failure = outcome.error;
    }
    if (failure !== undefined) action.error = errorMessage(failure);
    action.durationMs = performance.now() - this.startedAtMs - action.startedAtMs;
    action.gameTimeMs = this.session.nowMs;
    return failure;
  }

  private async drainDeferredActions(): Promise<void> {
    let firstFailure: unknown;
    while (this.deferredActions.length > 0) {
      const deferred = this.deferredActions.shift()!;
      const outcome = await deferred.outcome;
      const failure = this.finalizeActionOutcome(
        deferred.action,
        outcome,
        deferred.errorsBefore,
        deferred.summarize,
      );
      if (failure !== undefined && firstFailure === undefined) firstFailure = failure;
    }
    if (firstFailure !== undefined) throw firstFailure;
  }
}

export function createPlaythroughHarness(options: PlaythroughHarnessOptions = {}): PlaythroughHarness {
  return new PlaythroughHarness(options);
}