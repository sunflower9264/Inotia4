import type { Campaign } from './domain/campaign.ts';
import type { TravelDestination } from './domain/content.ts';
import type { Session } from './domain/session.ts';
import type { StoryDirector } from './domain/story-director.ts';
import type { StoryStageSnapshot } from './domain/story-performance.ts';
import { createGmActions, type GmActions } from './debug/gm-actions.ts';
import type { StoryWorldViewSnapshot } from './application/world-snapshot.ts';
import { buildStatusDigest, sendStatusReport, type StatusReportResult } from './application/status-report.ts';

type GmResult = { ok: boolean; reason?: string };

declare global {
  /** GM 打开时才挂上的调试动作层，agent 经 CDP 驱动它（与游戏内面板同一份实现）。 */
  var gm: GmActions | undefined;
}

/** GM 与正式剧情播放访问正式世界场景的最小能力接口；与 Phaser 场景实现解耦。 */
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
  readonly storyUI?: {
    diagnosticState(): unknown;
  };
  gm?: GmActions;
  reportStatus?: () => Promise<StatusReportResult>;
  gmNoclip: boolean;
  gmSpeedMultiplier: number;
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
 * 为已装配好的会话绑定状态上报入口，并在调试开关打开时装配 GM 动作层；
 * 调试开关关闭时显式保持 `app.gm` 与 `globalThis.gm` 为空。
 */
export function attachGmSessionBridge(input: GmSessionBridgeInput): GmActions | undefined {
  const { app, session, campaign, director, signal, gmOn, worldScene, runtimeDiagnostics } = input;
  app.gm = gmOn() ? createGmActions({
    session,
    campaign,
    director,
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
