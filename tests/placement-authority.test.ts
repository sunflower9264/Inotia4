import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseCampaign } from '../src/application/content-validation.ts';
import { baseMapEntities } from '../src/domain/map-placement.ts';
import type { Campaign } from '../src/domain/campaign.ts';
import type { WorldMap } from '../src/domain/content.ts';
import type { StoryNode } from '../src/domain/story-graph.ts';
import { StoryWorldState } from '../src/domain/story-world.ts';

const rawCampaign = (): Campaign => JSON.parse(readFileSync(
  new URL('../public/content/campaign.json', import.meta.url), 'utf8')) as Campaign;
const campaign = parseCampaign(rawCampaign());

test('campaign parsing requires explicit authority for placements and world-bound casts', () => {
  const missingPlacement = rawCampaign();
  delete missingPlacement.placements[0].authority;
  assert.throws(() => parseCampaign(missingPlacement), /authority/);

  const missingCast = rawCampaign();
  let found = false;
  for (const script of Object.values(missingCast.scripts)) {
    for (const node of script.nodes) {
      for (const action of node.presentation) {
        if (action.type !== 'stage') continue;
        const member = action.cast.find(entry => entry.worldEntityId && entry.authority);
        if (member) { delete member.authority; found = true; break; }
      }
      if (found) break;
    }
    if (found) break;
  }
  assert.ok(found, '正式内容里应当存在绑定世界实体的舞台演员');
  assert.throws(() => parseCampaign(missingCast), /authority/);
});

test('campaign content carries explicit authority for every declarative placement and stage world reference', () => {
  const all = [...campaign.placements, ...(campaign.mapEntryPlacements ?? [])];
  assert.ok(all.length > 0, '正式内容里应当有声明式世界摆放');
  for (const placement of all) assert.ok(placement.authority, `声明式摆放缺少 authority：${placement.id}`);

  const visit = (actions: readonly StoryNode['presentation'][number][]): void => {
    for (const action of actions) {
      if (action.type === 'stage') {
        for (const member of action.cast) if (member.worldEntityId) assert.ok(member.authority, `舞台演员缺少 authority：${member.worldEntityId}`);
      } else if (action.type === 'parallel') {
        visit(action.actions);
      }
    }
  };
  for (const script of Object.values(campaign.scripts)) {
    for (const node of script.nodes) {
      visit(node.presentation);
      for (const member of node.stage?.cast ?? []) if (member.worldEntityId) assert.ok(member.authority, `舞台演员缺少 authority：${member.worldEntityId}`);
    }
  }
});

test('story world no longer guesses authority from an id prefix at runtime', () => {
  const world = new StoryWorldState();
  world.apply({ kind: 'place', entity: {
    id: 'quest-npc-located-npc-999', map: 'hall', actor: 'npc', x: 8, y: 8,
  } });
  assert.equal(world.entity('quest-npc-located-npc-999')?.authority, undefined);
});

test('base map entities always carry static authority', () => {
  const map = {
    climate: 'sheltered' as const,
    id: 'authority-map', name: 'authority-map', width: 16, height: 16, tileSize: 16,
    columns: 1, rows: 1, blocked: [false], ground: 'ground', canopy: 'canopy', features: [],
    entities: [{ id: 'rock', actor: 'rock', x: 0, y: 0 }], exits: [],
  } satisfies WorldMap;
  assert.deepEqual(baseMapEntities(map, campaign, () => false).map(entity => entity.authority), ['static']);
});
