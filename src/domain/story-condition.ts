import type { QuestStatus, StoryCondition, StoryEncounterConditionStatus, StoryEventConditionStatus, StoryWorldValue } from './content.ts';

export type { StoryCondition, StoryEncounterConditionStatus, StoryEventConditionStatus, StoryWorldValue } from './content.ts';

export interface StoryConditionContext {
  questStatus(id: string): QuestStatus;
  questCompletedCycles?(id: string): number;
  eventStatus(id: string): StoryEventConditionStatus;
  encounterStatus?(id: string): 'prepared' | StoryEncounterConditionStatus | undefined;
  choice(id: string): string | undefined;
  flag(id: string): boolean;
  world(key: string): StoryWorldValue | undefined;
  money?(): number;
  itemCount?(item: string): number;
}

export function evaluateStoryCondition(condition: StoryCondition | undefined, context: StoryConditionContext): boolean {
  if (!condition) return true;
  switch (condition.type) {
    case 'always': return condition.value;
    case 'all': return condition.conditions.every(value => evaluateStoryCondition(value, context));
    case 'any': return condition.conditions.some(value => evaluateStoryCondition(value, context));
    case 'not': return !evaluateStoryCondition(condition.condition, context);
    case 'quest': {
      const status = context.questStatus(condition.quest);
      if (condition.status === 'accepted') return status === 'active' || status === 'ready' || status === 'completed';
      if (condition.status === 'settled') return status === 'completed' || (context.questCompletedCycles?.(condition.quest) ?? 0) > 0;
      return status === condition.status;
    }
    case 'event': return context.eventStatus(condition.event) === condition.status;
    case 'encounter': return context.encounterStatus?.(condition.encounter) === condition.status;
    case 'choice': return context.choice(condition.choice) === condition.value;
    case 'flag': return context.flag(condition.flag) === (condition.value ?? true);
    case 'flag-count': {
      let total = 0;
      for (const entry of condition.flags) {
        if (context.flag(entry.flag)) total += entry.weight ?? 1;
      }
      if (condition.atLeast !== undefined && total < condition.atLeast) return false;
      if (condition.atMost !== undefined && total > condition.atMost) return false;
      return true;
    }
    case 'world': return context.world(condition.key) === condition.value;
    case 'money': return (context.money?.() ?? 0) >= condition.atLeast;
    case 'item': return (context.itemCount?.(condition.item) ?? 0) >= condition.atLeast;
  }
}

interface StoryConditionReferences {
  quests: Set<string>;
  events: Set<string>;
  encounters: Set<string>;
  choices: Set<string>;
  flags: Set<string>;
  world: Set<string>;
  items: Set<string>;
  money: boolean;
}

/** Used by content validation and indexing, without evaluating a player's state. */
export function storyConditionReferences(condition: StoryCondition | undefined): StoryConditionReferences {
  const result: StoryConditionReferences = {
    quests: new Set(), events: new Set(), encounters: new Set(), choices: new Set(), flags: new Set(), world: new Set(),
    items: new Set(), money: false,
  };
  const visit = (value: StoryCondition): void => {
    switch (value.type) {
      case 'all': case 'any': value.conditions.forEach(visit); break;
      case 'not': visit(value.condition); break;
      case 'quest': result.quests.add(value.quest); break;
      case 'event': result.events.add(value.event); break;
      case 'encounter': result.encounters.add(value.encounter); break;
      case 'choice': result.choices.add(value.choice); break;
      case 'flag': result.flags.add(value.flag); break;
      case 'flag-count':
        for (const entry of value.flags) result.flags.add(entry.flag);
        break;
      case 'world': result.world.add(value.key); break;
      case 'item': result.items.add(value.item); break;
      case 'money': result.money = true; break;
      case 'always': break;
    }
  };
  if (condition) visit(condition);
  return result;
}
