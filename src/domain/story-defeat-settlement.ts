import { emitDomainDiagnostic, reportDomainError } from './domain-diagnostics.ts';
import type { Session } from './session.ts';
import type { StoryCondition } from './story-condition.ts';
import type { StoryDirector } from './story-director.ts';
import type { StoryEncounter } from './story-world.ts';

/** 重试事件的触发条件是否明确要求某场遭遇处于 lost 状态。 */
function conditionRequiresEncounterLost(condition: StoryCondition | undefined, definitionId: string): boolean {
  if (!condition) return false;
  switch (condition.type) {
    case 'encounter':
      return condition.encounter === definitionId && condition.status === 'lost';
    case 'all':
      return condition.conditions.some(child => conditionRequiresEncounterLost(child, definitionId));
    case 'any':
      return condition.conditions.length > 0 && condition.conditions.every(child => conditionRequiresEncounterLost(child, definitionId));
    default:
      return false;
  }
}

/** 重试事件的触发条件是否明确要求原本等待中的事件已经不再是 waiting。 */
function conditionRequiresEventNotWaiting(condition: StoryCondition | undefined, eventId: string): boolean {
  if (!condition) return false;
  switch (condition.type) {
    case 'event':
      return condition.event === eventId && condition.status !== 'waiting';
    case 'not':
      return condition.condition.type === 'event'
        && condition.condition.event === eventId
        && condition.condition.status === 'waiting';
    case 'all':
      return condition.conditions.some(child => conditionRequiresEventNotWaiting(child, eventId));
    case 'any':
      return condition.conditions.length > 0 && condition.conditions.every(child => conditionRequiresEventNotWaiting(child, eventId));
    default:
      return false;
  }
}

function hasDefeatRetryContract(
  session: Session,
  encounter: StoryEncounter,
  waitingEventId: string | undefined,
): boolean {
  const definitionId = encounter.definitionId ?? encounter.id;
  return (session.campaign?.events ?? []).some(event =>
    event.repeat === true
    && (conditionRequiresEncounterLost(event.condition, definitionId)
      || (waitingEventId !== undefined && conditionRequiresEventNotWaiting(event.condition, waitingEventId))));
}

/**
 * 团灭时只把配置了明确败退重试契约的当前地图剧情遭遇按 `lost` 结算。
 * 任一结算返回 false 或 reject 都返回 false，调用方不得合并半成品进度。
 */
export async function settleDefeatRetryEncounters(
  director: StoryDirector,
  session: Session,
  mapId: string | undefined,
): Promise<boolean> {
  const storyWorld = session.storyWorld;
  const waitingEventIds = new Map<string, string>();
  for (const run of session.runtimeState?.runs ?? []) {
    if (run.status === 'waiting' && run.waiting?.encounter && run.eventId) {
      waitingEventIds.set(run.waiting.encounter, run.eventId);
    }
  }
  const encounters = (storyWorld?.activeEncounters ?? []).filter(encounter =>
    (!mapId || encounter.map === mapId)
    && hasDefeatRetryContract(session, encounter, waitingEventIds.get(encounter.id)));
  if (!encounters.length) return false;
  const results = await Promise.allSettled(encounters.map(encounter =>
    director.encounterResult(encounter.id, 'lost', `result:${encounter.id}:lost`)));
  let failed = false;
  for (const [index, result] of results.entries()) {
    if (result.status === 'fulfilled') {
      if (!result.value) failed = true;
      continue;
    }
    failed = true;
    const encounter = encounters[index];
    if (!encounter) continue;
    emitDomainDiagnostic('defeat-encounter-result-error', {
      encounter: encounter.id,
      map: encounter.map,
      message: result.reason instanceof Error ? result.reason.message : String(result.reason),
    }, false);
    reportDomainError('defeat encounter result', result.reason);
  }
  return !failed;
}
