import type { ContentLoader } from './application/content-loader.ts';
import type { BattleCatalog } from './domain/battle.ts';
import type { Campaign } from './domain/campaign.ts';
import type { CharacterStatsCatalog } from './domain/character-stats.ts';
import type { TravelDestination, WorldIndex, WorldMap } from './domain/content.ts';
import type { ItemCatalog } from './domain/items.ts';
import type { CompanionCatalog } from './domain/party.ts';
import type { Session } from './domain/session.ts';
import type { ShopCatalog } from './domain/shop.ts';
import type { CheckpointSnapshot, SessionCheckpoint } from './domain/session-checkpoint.ts';
import type { StoryClassCatalog } from './domain/story-class.ts';
import type { StoryDirector } from './domain/story-director.ts';
import type { StoryStageSnapshot } from './domain/story-performance.ts';
import { parseDrops } from './domain/drops.ts';
import { collectStoryHeadlessMapIds, type HeadlessStoryContent } from './debug/story-headless.ts';
import {
  createGmActions,
  type GmActions,
  type GmStoryJumpPort,
  type GmStoryJumpSnapshot,
} from './debug/gm-actions.ts';
import type { StoryWorldViewSnapshot } from './application/world-snapshot.ts';
import { buildStatusDigest, sendStatusReport, type StatusReportResult } from './application/status-report.ts';

type GmResult = { ok: boolean; reason?: string };

declare global {
  /** GM 打开时才挂上的调试动作层，agent 经 CDP 驱动它（与游戏内面板同一份实现）。 */
  var gm: GmActions | undefined;
}

/** GM 与剧情跳转访问正式世界场景时的最小能力接口；与 Phaser 场景实现解耦。 */
export interface GmWorldScenePort {
  readonly map?: { readonly id: string };
  worldReady(): boolean;
  captureStoryWorld(includeEnemyAppearance?: boolean): StoryWorldViewSnapshot;
  projectStoryWorld(
    stage: StoryStageSnapshot | undefined,
    signal: AbortSignal,
    restoredLocation?: TravelDestination,
  ): Promise<void>;
  restoreStoryWorld(snapshot: unknown, signal: AbortSignal): Promise<void>;
  checkpointStoryWorld(reason?: 'entry' | 'story' | 'manual-save' | 'legendary-sword' | 'periodic' | 'gm'): void;
  rescuePlayer(): { ok: boolean; reason?: string; from?: unknown; to?: unknown; moved?: boolean };
  setNoclip(enabled: boolean): GmResult;
  setSpeedMultiplier(multiplier: number): GmResult;
  setInvincible(actorId: string, enabled: boolean): GmResult;
  setInfiniteMana(actorId: string, enabled: boolean): GmResult;
  setOneHitKill(actorId: string, enabled: boolean): GmResult;
  reviveMember(id: string): GmResult;
}

export interface GmSessionBridgeApp {
  readonly session: Session;
  readonly director: StoryDirector;
  readonly checkpoint: SessionCheckpoint<StoryWorldViewSnapshot>;
  /** 正式内容装配；缺少这些目录时剧情跳转明确失败，不退回旧静态写档。 */
  readonly content?: ContentLoader;
  readonly world?: WorldIndex;
  readonly items?: ItemCatalog;
  readonly characterStats?: CharacterStatsCatalog;
  readonly battleCatalog?: BattleCatalog;
  readonly storyClasses?: StoryClassCatalog;
  readonly companions?: CompanionCatalog;
  readonly shops?: ShopCatalog;
  readonly storyUI?: {
    close(): void;
    diagnosticState(): unknown;
  };
  gm?: GmActions;
  reportStatus?: () => Promise<StatusReportResult>;
  gmNoclip: boolean;
  gmSpeedMultiplier: number;
  storyJumpActive: boolean;
  autoSave?: () => void;
}

export interface GmSessionBridgeInput {
  readonly app: GmSessionBridgeApp;
  readonly session: Session;
  readonly campaign: Campaign;
  readonly director: StoryDirector;
  readonly signal: AbortSignal;
  readonly gmOn: () => boolean;
  readonly worldScene: () => GmWorldScenePort | undefined;
  readonly runtimeDiagnostics: () => Record<string, unknown>;
}

/** 摘除当前挂在应用与全局调试钩子上的 GM 动作层与状态上报入口。 */
export function detachGmSessionBridge(app: { gm?: GmActions; reportStatus?: () => Promise<StatusReportResult> }): void {
  app.gm?.dispose();
  app.gm = undefined;
  app.reportStatus = undefined;
  delete globalThis.gm;
}

/**
 * 为已装配好的会话绑定状态上报入口，并在调试开关打开时装配 GM 动作层和剧情跳转通道；
 * 调试开关关闭时显式保持 `app.gm` 与 `globalThis.gm` 为空。
 */
export function attachGmSessionBridge(input: GmSessionBridgeInput): GmActions | undefined {
  const { app, session, campaign, director, signal, gmOn, worldScene, runtimeDiagnostics } = input;
  const activeSession = (): boolean => app.session === session && !signal.aborted && app.director === director;

  const loadStoryHeadlessContent = async (questId: string): Promise<HeadlessStoryContent> => {
    const { content, world, items, characterStats, battleCatalog, storyClasses, companions } = app;
    if (!content || !world || !items || !characterStats || !battleCatalog || !storyClasses || !companions) {
      throw new Error('剧情无头推进所需内容尚未装配');
    }
    const [dropsRaw, springs] = await Promise.all([content.drops(signal), content.springs(signal)]);
    const drops = parseDrops(dropsRaw, items, battleCatalog.enemies.map(enemy => enemy.id));
    const maps = new Map<string, WorldMap>();
    const references = new Map(world.maps.map(entry => [entry.id, entry] as const));
    const mapIds = new Set(collectStoryHeadlessMapIds(campaign, questId));
    const currentMap = session.storyWorld.currentLocation?.map;
    if (currentMap) mapIds.add(currentMap);
    await Promise.all([...mapIds].map(async mapId => {
      const reference = references.get(mapId);
      if (reference) maps.set(mapId, await content.map(reference.file, signal));
    }));
    return {
      campaign, world, maps, items, stats: characterStats, battle: battleCatalog, storyClasses, companions, drops, springs,
      shops: app.shops,
    };
  };
  const storyHeadlessReady = !!(app.content && app.world && app.items && app.characterStats
    && app.battleCatalog && app.storyClasses && app.companions);

  const storyJump: GmStoryJumpPort = {
    ready: () => !!worldScene()?.worldReady(),
    capture: (): GmStoryJumpSnapshot => {
      const scene = worldScene();
      if (!scene?.worldReady()) throw new Error('正式地图尚未就绪');
      return { session: session.captureState(), world: scene.captureStoryWorld(), checkpoint: app.checkpoint.peek() };
    },
    begin: () => {
      director.holdTriggers();
      app.storyJumpActive = true;
    },
    applyState: state => {
      if (!activeSession()) throw new Error('会话已经关闭');
      session.restoreState(state);
      director.runtime.restore(session.runtimeState);
      director.acknowledgeWorldRestored();
    },
    project: async destination => {
      if (!activeSession()) throw new Error('会话已经关闭');
      const scene = worldScene();
      if (!scene) throw new Error('不在游戏场景里');
      await scene.projectStoryWorld(undefined, signal, destination);
      if (!activeSession()) throw new Error('会话已经关闭');
      if (!scene.worldReady() || scene.map?.id !== destination.map) throw new Error('所选阶段的地图尚未就绪');
    },
    closeMenu: () => {
      app.storyUI?.close();
    },
    restore: async (snapshot: GmStoryJumpSnapshot) => {
      const scene = worldScene();
      if (!scene) throw new Error('不在游戏场景里');
      director.holdTriggers();
      try {
        session.restoreState(snapshot.session);
        await scene.restoreStoryWorld(snapshot.world, signal);
        if (!activeSession()) throw new Error('会话已经关闭');
        director.acknowledgeWorldRestored();
        app.checkpoint.install(snapshot.checkpoint as CheckpointSnapshot<StoryWorldViewSnapshot> | undefined);
        app.storyJumpActive = false;
      } finally {
        director.releaseTriggers();
      }
    },
    checkpoint: () => {
      worldScene()?.checkpointStoryWorld('gm');
    },
    finish: () => {
      app.storyJumpActive = false;
      director.releaseTriggers();
    },
    dispose: () => {
      session.questBook.clearDebugOverrides();
      app.storyJumpActive = false;
      director.releaseTriggers();
    },
  };

  app.gm = gmOn() ? createGmActions({
    session,
    campaign,
    director,
    storyJump,
    storyHeadless: storyHeadlessReady ? { content: loadStoryHeadlessContent } : undefined,
    requestAutoSave: () => app.autoSave?.(),
    status: () => runtimeDiagnostics(),
    rescue: () => {
      const scene = worldScene();
      if (!scene) return { ok: false, reason: '不在游戏场景里' };
      return scene.rescuePlayer();
    },
    setNoclip: enabled => {
      signal.throwIfAborted();
      app.gmNoclip = enabled;
      const scene = worldScene();
      if (scene) scene.setNoclip(enabled);
      return { ok: true };
    },
    isNoclip: () => app.gmNoclip,
    setSpeedMultiplier: multiplier => {
      signal.throwIfAborted();
      app.gmSpeedMultiplier = multiplier;
      const scene = worldScene();
      if (scene) scene.setSpeedMultiplier(multiplier);
      return { ok: true };
    },
    getSpeedMultiplier: () => app.gmSpeedMultiplier ?? 1,
    ui: () => app.storyUI?.diagnosticState(),
    combat: {
      setInvincible: (id, enabled) => {
        const scene = worldScene();
        return scene ? scene.setInvincible(id, enabled) : { ok: false, reason: '不在游戏场景里' };
      },
      isInvincible: id => session.isInvincible(id),
      setInfiniteMana: (id, enabled) => {
        const scene = worldScene();
        return scene ? scene.setInfiniteMana(id, enabled) : { ok: false, reason: '不在游戏场景里' };
      },
      isInfiniteMana: id => session.isInfiniteMana(id),
      setOneHitKill: (id, enabled) => {
        const scene = worldScene();
        return scene ? scene.setOneHitKill(id, enabled) : { ok: false, reason: '不在游戏场景里' };
      },
      isOneHitKill: id => session.isOneHitKill(id),
      revive: id => {
        const scene = worldScene();
        return scene ? scene.reviveMember(id) : { ok: false, reason: '不在游戏场景里' };
      },
    },
  }) : undefined;

  if (app.gm) {
    const gm = app.gm;
    globalThis.gm = gm;
    app.reportStatus = () => gm.report();
  } else {
    delete globalThis.gm;
    app.reportStatus = async () => {
      try {
        return await sendStatusReport({
          kind: 'player-state',
          digest: buildStatusDigest({
            session,
            campaign,
            director,
            status: () => runtimeDiagnostics(),
            ui: () => app.storyUI?.diagnosticState(),
          }),
        });
      } catch (error) {
        return { ok: false, reason: error instanceof Error ? error.message : String(error) };
      }
    };
  }
  return app.gm;
}
