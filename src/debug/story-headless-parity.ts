import type { Campaign } from '../domain/campaign.ts';
import type { StoryEvent } from '../domain/story-graph.ts';
import { positiveEventRefs } from './story-headless-content.ts';

/** 该事件会摆放/移动角色的地图，用于优先选一个落在任务交付现场的摆放事件。 */
export function placementMapsOfEvent(campaign: Campaign, event: StoryEvent): string[] {
  const maps = new Set<string>();
  if (event.map) maps.add(event.map);
  if (event.place?.type === 'fixed') maps.add(event.place.map);
  else if (event.place?.type === 'alternatives') for (const spot of event.place.spots) maps.add(spot.map);
  for (const node of campaign.scripts[event.script]?.nodes ?? []) {
    for (const command of node.commands) {
      if (command.type === 'travel') maps.add(command.destination.map);
      else if (command.type === 'world' && command.command.kind === 'travel') maps.add(command.command.destination.map);
      else if (command.type === 'world' && command.command.kind === 'place') maps.add(command.command.entity.map);
    }
  }
  for (const placement of campaign.placements) {
    if (positiveEventRefs(placement.condition).has(event.id)) maps.add(placement.map);
  }
  return [...maps];
}
