import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseCampaign } from '../src/application/content-validation.ts';
import { baseMapEntities } from '../src/domain/map-placement.ts';
import type { WorldMap } from '../src/domain/content.ts';
import { StoryWorldState } from '../src/domain/story-world.ts';

const campaign = parseCampaign(JSON.parse(readFileSync(
  new URL('../public/content/campaign.json', import.meta.url), 'utf8')));

test('campaign compilation resolves authority for every declarative placement', () => {
  const all = [...campaign.placements, ...(campaign.mapEntryPlacements ?? [])];
  assert.ok(all.length > 0, '正式内容里应当有声明式世界摆放');
  for (const placement of all) {
    assert.ok(placement.authority, `声明式摆放缺少 authority：${placement.id}`);
  }
});

test('campaign compilation resolves authority for stage cast world references', () => {
  for (const script of Object.values(campaign.scripts)) {
    for (const node of script.nodes) {
      for (const member of node.stage?.cast ?? []) {
        if (member.worldEntityId) assert.ok(member.authority, `舞台演员缺少 authority：${member.worldEntityId}`);
      }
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
    id: 'authority-map', name: 'authority-map', width: 16, height: 16, tileSize: 16,
    columns: 1, rows: 1, blocked: [false], ground: 'ground', canopy: 'canopy', features: [],
    entities: [{ id: 'rock', actor: 'rock', x: 0, y: 0 }], exits: [],
  } satisfies WorldMap;
  assert.deepEqual(baseMapEntities(map, campaign, () => false).map(entity => entity.authority), ['static']);
});
