import assert from 'node:assert/strict';
import type {
  PlaythroughAction,
  PlaythroughHarness,
  PlaythroughStateSummary,
  PendingPopup,
  StableSave,
} from './playthrough-harness.ts';

export const PLAYTHROUGH_ROUTE_NAMES = ['prologue', 'main', 'true', 'dark', 'winter', 'bittersweet', 'all'] as const;
export type PlaythroughRouteName = (typeof PLAYTHROUGH_ROUTE_NAMES)[number];

interface RouteStepBase {
  readonly name: string;
}

export type PlaythroughRouteStep =
  | (RouteStepBase & { readonly kind: 'start-new-game' })
  | (RouteStepBase & { readonly kind: 'trigger-event'; readonly eventId: string })
  | (RouteStepBase & { readonly kind: 'travel'; readonly mapId: string })
  | (RouteStepBase & { readonly kind: 'interact'; readonly actor: string; readonly characterId?: string; readonly mapId?: string })
  | (RouteStepBase & { readonly kind: 'win-encounter'; readonly target: string })
  | (RouteStepBase & { readonly kind: 'choose'; readonly value: string })
  | (RouteStepBase & { readonly kind: 'confirm-popup'; readonly popupKind: 'start' | 'complete'; readonly questId: string })
  | (RouteStepBase & { readonly kind: 'checkpoint'; readonly label: string });

export const PROLOGUE_ROUTE: readonly PlaythroughRouteStep[] = [
  { name: 'new-game', kind: 'start-new-game' },
  { name: 'camp-ambush-region', kind: 'trigger-event', eventId: 'event-1' },
  { name: 'confirm-grafton-offer', kind: 'confirm-popup', popupKind: 'start', questId: 'grafton-mission' },
  { name: 'checkpoint-grafton-accepted', kind: 'checkpoint', label: 'prologue:accepted' },
  { name: 'travel-shadow-forest-west', kind: 'travel', mapId: 'shadow-forest-west' },
  { name: 'patrol-encounter-region', kind: 'trigger-event', eventId: 'event-11' },
  { name: 'win-patrol-encounter', kind: 'win-encounter', target: 'event-11-battle' },
  { name: 'follow-tracks-region', kind: 'trigger-event', eventId: 'event-2' },
  { name: 'travel-shadow-forest-east', kind: 'travel', mapId: 'shadow-forest-east' },
  {
    name: 'interact-barricade',
    kind: 'interact',
    actor: 'barricade-a1eb664e',
    characterId: 'npc-120',
    mapId: 'shadow-forest-east',
  },
  { name: 'win-barricade-encounter', kind: 'win-encounter', target: 'event-13-battle' },
  { name: 'eavesdrop-region', kind: 'trigger-event', eventId: 'event-3' },
  { name: 'travel-silent-cave-entrance', kind: 'travel', mapId: 'silent-cave-entrance' },
  { name: 'enter-silent-cave-depths', kind: 'travel', mapId: 'silent-cave-depths' },
  { name: 'checkpoint-before-earl', kind: 'checkpoint', label: 'prologue:before-earl' },
  { name: 'win-earl-encounter', kind: 'win-encounter', target: 'event-4-battle' },
  { name: 'checkpoint-grafton-ready', kind: 'checkpoint', label: 'prologue:grafton-ready' },
  { name: 'return-shadow-forest-east', kind: 'travel', mapId: 'shadow-forest-east' },
  { name: 'return-shadow-forest-west', kind: 'travel', mapId: 'shadow-forest-west' },
  { name: 'return-shadow-camp', kind: 'travel', mapId: 'shadow-camp' },
  {
    name: 'deliver-to-darius',
    kind: 'interact',
    actor: 'darius',
    characterId: 'npc-40',
    mapId: 'shadow-camp',
  },
  { name: 'choose-training-done', kind: 'choose', value: 'option-3' },
  { name: 'confirm-grafton-complete', kind: 'confirm-popup', popupKind: 'complete', questId: 'grafton-mission' },
  { name: 'confirm-cardinal-summons', kind: 'confirm-popup', popupKind: 'start', questId: 'cardinal-summons' },
  { name: 'checkpoint-prologue-complete', kind: 'checkpoint', label: 'prologue:complete' },
];

const ROUTES: Readonly<Partial<Record<PlaythroughRouteName, readonly PlaythroughRouteStep[]>>> = {
  prologue: PROLOGUE_ROUTE,
};

export const STATIC_PLAYTHROUGH_ROUTE_NAMES = ['prologue'] as const;
export type StaticPlaythroughRouteName = (typeof STATIC_PLAYTHROUGH_ROUTE_NAMES)[number];

export function isPlaythroughRouteName(value: string): value is PlaythroughRouteName {
  return (PLAYTHROUGH_ROUTE_NAMES as readonly string[]).includes(value);
}

export function isStaticPlaythroughRouteName(value: string): value is StaticPlaythroughRouteName {
  return (STATIC_PLAYTHROUGH_ROUTE_NAMES as readonly string[]).includes(value);
}

export function routeSteps(name: string): readonly PlaythroughRouteStep[] {
  if (!isStaticPlaythroughRouteName(name)) {
    throw new Error(`未知静态路线：${name}（支持：${STATIC_PLAYTHROUGH_ROUTE_NAMES.join(', ')}）`);
  }
  return ROUTES[name]!;
}

export interface RouteStepObservation {
  index: number;
  name: string;
  kind: PlaythroughRouteStep['kind'];
  durationMs: number;
  gameTimeMs: number;
  actionIndex: number | null;
  summary: PlaythroughStateSummary;
  pendingPopup?: PendingPopup;
  pendingChoices: string[];
  popups: { kind: 'start' | 'complete'; questId: string; statusAtOpen: string }[];
  dialogues: number;
  instants: number;
}

export interface RouteFailure {
  stepIndex: number;
  stepName: string;
  message: string;
  actionIndex: number | null;
  lastCheckpoint?: string;
  stack?: string;
}

export interface PlaythroughRouteResult {
  route: StaticPlaythroughRouteName;
  status: 'completed' | 'failed';
  plannedSteps: number;
  executedSteps: number;
  durationMs: number;
  observations: RouteStepObservation[];
  checkpoints: StableSave[];
  actions: PlaythroughAction[];
  failure?: RouteFailure;
}

export interface RunRouteOptions {
  maxSteps?: number;
}

function observeStep(
  harness: PlaythroughHarness,
  step: PlaythroughRouteStep,
  index: number,
  durationMs: number,
): RouteStepObservation {
  const popup = harness.pendingPopup();
  return {
    index,
    name: step.name,
    kind: step.kind,
    durationMs,
    gameTimeMs: harness.session.nowMs,
    actionIndex: harness.actions.at(-1)?.index ?? null,
    summary: harness.summary(),
    ...(popup ? { pendingPopup: popup } : {}),
    pendingChoices: harness.pendingChoiceValues,
    popups: harness.log.popups.map(record => ({
      kind: record.kind,
      questId: record.questId,
      statusAtOpen: record.statusAtOpen,
    })),
    dialogues: harness.log.dialogues.length,
    instants: harness.log.instants.length,
  };
}

async function executeStep(harness: PlaythroughHarness, step: PlaythroughRouteStep): Promise<void> {
  switch (step.kind) {
    case 'start-new-game':
      await harness.startNewGame();
      return;
    case 'trigger-event':
      await harness.triggerEvent(step.eventId);
      return;
    case 'travel':
      await harness.travel(step.mapId);
      return;
    case 'interact':
      await harness.interact({
        actor: step.actor,
        ...(step.characterId !== undefined ? { characterId: step.characterId } : {}),
        ...(step.mapId !== undefined ? { mapId: step.mapId } : {}),
      });
      return;
    case 'win-encounter':
      await harness.winEncounter(step.target);
      return;
    case 'choose':
      await harness.choose(step.value);
      return;
    case 'confirm-popup':
      await harness.confirmPopup({ kind: step.popupKind, questId: step.questId });
      return;
    case 'checkpoint':
      await harness.checkpoint(step.label);
      return;
  }
}

/** 按路线步骤调用自动通关原语；任何断言失败都会转成 failed 结果并保留现场。 */
export async function runPlaythroughRoute(
  harness: PlaythroughHarness,
  route: string,
  options: RunRouteOptions = {},
): Promise<PlaythroughRouteResult> {
  const steps = routeSteps(route);
  const maxSteps = options.maxSteps ?? Math.max(steps.length, 1);
  assert.ok(Number.isSafeInteger(maxSteps) && maxSteps > 0, `最大步数必须是正整数：${maxSteps}`);
  const startedAtMs = performance.now();
  const observations: RouteStepObservation[] = [];
  let failure: RouteFailure | undefined;
  try {
    for (let index = 0; index < steps.length; index++) {
      if (index >= maxSteps) {
        throw new Error(`路线 ${route} 超过最大步数 ${maxSteps}（计划 ${steps.length} 步）`);
      }
      const step = steps[index]!;
      const stepStartedAtMs = performance.now();
      try {
        await executeStep(harness, step);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        failure = {
          stepIndex: index,
          stepName: step.name,
          message,
          actionIndex: harness.actions.at(-1)?.index ?? null,
          ...(harness.latestCheckpoint ? { lastCheckpoint: harness.latestCheckpoint.label } : {}),
          ...(error instanceof Error && error.stack ? { stack: error.stack } : {}),
        };
        break;
      }
      observations.push(observeStep(harness, step, index, performance.now() - stepStartedAtMs));
    }
  } catch (error) {
    const lastStep = steps[Math.min(observations.length, steps.length - 1)];
    failure = {
      stepIndex: observations.length,
      stepName: lastStep?.name ?? 'unknown',
      message: error instanceof Error ? error.message : String(error),
      actionIndex: harness.actions.at(-1)?.index ?? null,
      ...(harness.latestCheckpoint ? { lastCheckpoint: harness.latestCheckpoint.label } : {}),
      ...(error instanceof Error && error.stack ? { stack: error.stack } : {}),
    };
  }
  return {
    route: route as StaticPlaythroughRouteName,
    status: failure ? 'failed' : 'completed',
    plannedSteps: steps.length,
    executedSteps: observations.length,
    durationMs: performance.now() - startedAtMs,
    observations,
    checkpoints: [...harness.checkpoints],
    actions: [...harness.actions],
    ...(failure ? { failure } : {}),
  };
}