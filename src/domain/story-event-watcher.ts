import type { Campaign } from './campaign.ts';
import type { Session } from './session.ts';
import { battleTriggerKey, eventBattleKey, type StoryEvent, type StoryTriggerSource } from './story-graph.ts';
import type { StoryRuntime } from './story-runtime.ts';

export interface StoryTriggerChange {
  source: StoryTriggerSource;
  key: string;
}

export interface StoryHealthWatchHost {
  readonly session: Session;
  readonly runtime: StoryRuntime;
  allowsAutomaticEvent(event: StoryEvent): boolean;
  queueProjection(): void;
  notifyBattle(key: string, map?: string): void;
}

/** Indexes campaign events and tracks session revision diffs for automatic story triggers. */
export class StoryEventWatcher {
  private readonly eventsByKey = new Map<string, StoryEvent[]>();
  private readonly keylessEvents = new Map<string, StoryEvent[]>();
  private readonly healthEventsByEnemy = new Map<string, StoryEvent[]>();
  private observedEvents = new Set<string>();
  private observedQuests = new Map<string, string>();
  private observedQuestVersion?: number;
  private observedItems = new Map<string, number>();
  private observedBagRevision?: number;
  private observedChoiceWrites = new Map<string, number>();
  private observedEncounters = new Map<string, string>();
  private observedChoiceRevision?: number;
  private observedEncounterRevision?: number;
  private observedCompletedEvents?: readonly string[];

  constructor(campaign: Campaign) {
    for (const event of campaign.events) {
      const battleKey = eventBattleKey(event);
      const key = `${event.source}\0${battleKey ?? ''}`;
      const list = this.eventsByKey.get(key);
      if (list) list.push(event);
      else this.eventsByKey.set(key, [event]);
      if (battleKey === undefined) {
        const sourceList = this.keylessEvents.get(event.source);
        if (sourceList) sourceList.push(event);
        else this.keylessEvents.set(event.source, [event]);
      }
      if (event.source === 'battle' && event.battleTrigger?.kind === 'health-below') {
        const enemy = event.battleTrigger.enemy;
        const healthList = this.healthEventsByEnemy.get(enemy);
        if (healthList) healthList.push(event);
        else this.healthEventsByEnemy.set(enemy, [event]);
      }
    }
  }

  candidates(source: StoryTriggerSource, key?: string): StoryEvent[] {
    const exact = this.eventsByKey.get(`${source}\0${key ?? ''}`) ?? [];
    const keyless = key === undefined ? undefined : this.keylessEvents.get(source);
    return keyless?.length ? [...exact, ...keyless] : exact;
  }

  collectChanges(session: Session): StoryTriggerChange[] {
    const changes: StoryTriggerChange[] = [];
    const questVersion = session.questBook.version;
    if (questVersion !== this.observedQuestVersion) {
      const quests = new Map([...session.quests].map(([id, state]) => [id, JSON.stringify(state)]));
      for (const [id, state] of quests) {
        if (this.observedQuests.get(id) !== state) changes.push({ source: 'quest', key: id });
      }
      this.observedQuests = quests;
      this.observedQuestVersion = questVersion;
    }
    const bagRevision = session.bag.revision;
    if (bagRevision !== this.observedBagRevision) {
      const items = new Map<string, number>(session.bag.counts);
      for (const id of new Set([...items.keys(), ...this.observedItems.keys()])) {
        if ((items.get(id) ?? 0) !== (this.observedItems.get(id) ?? 0)) changes.push({ source: 'inventory', key: id });
      }
      this.observedItems = items;
      this.observedBagRevision = bagRevision;
    }
    const choiceRevision = session.choiceWriteRevision;
    if (choiceRevision !== this.observedChoiceRevision) {
      const choiceWrites = session.choiceWriteCounts();
      for (const [id, count] of choiceWrites) {
        const previous = this.observedChoiceWrites.get(id) ?? 0;
        if (count > previous) changes.push({ source: 'choice', key: id });
      }
      this.observedChoiceWrites = new Map(choiceWrites);
      this.observedChoiceRevision = choiceRevision;
    }
    const encounterRevision = session.storyWorld.encounterRevision;
    if (encounterRevision !== this.observedEncounterRevision) {
      const encounters = session.storyWorld.encounterStatuses();
      const encounterStatuses = new Map<string, string>();
      for (const [id, encounter] of encounters) {
        encounterStatuses.set(id, encounter.status);
        if (['won', 'lost'].includes(encounter.status) && this.observedEncounters.get(id) !== encounter.status) {
          changes.push({ source: 'battle', key: encounter.definitionId ?? id });
        }
      }
      this.observedEncounters = encounterStatuses;
      this.observedEncounterRevision = encounterRevision;
    }
    const completedEvents = session.runtimeState.completedEvents;
    if (completedEvents !== this.observedCompletedEvents) {
      const completedSet = new Set(completedEvents);
      for (const id of completedSet) {
        if (!this.observedEvents.has(id)) changes.push({ source: 'event', key: id });
      }
      this.observedEvents = completedSet;
      this.observedCompletedEvents = completedEvents;
    }
    return changes;
  }

  checkHealthChanged(
    enemy: string,
    before: number,
    after: number,
    maximum: number,
    source: { id: string; map: string; x: number; y: number } | undefined,
    host: StoryHealthWatchHost,
  ): boolean {
    if (after >= before || maximum <= 0) return false;
    if (source && host.session.weakenQuestTarget(enemy, source, before, after, maximum)) {
      host.queueProjection();
      return true;
    }
    const currentMap = host.session.storyWorld.currentLocation?.map;
    for (const event of this.healthEventsByEnemy.get(enemy) ?? []) {
      const trigger = event.battleTrigger;
      if (trigger?.kind !== 'health-below') continue;
      if (!host.allowsAutomaticEvent(event)
        || event.map && currentMap && event.map !== currentMap
        || event.condition && !host.session.evaluateCondition(event.condition)) continue;
      const status = host.runtime.eventStatus(event.id);
      if (status === 'completed' && !event.repeat) continue;
      if (status === 'running') return true;
      const threshold = Math.trunc((maximum * trigger.percent) / 100);
      if (status === 'waiting' || before <= threshold || after > threshold) continue;
      host.notifyBattle(battleTriggerKey(trigger), currentMap);
      return true;
    }
    return false;
  }
}
