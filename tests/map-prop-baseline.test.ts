import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { contentDigest } from '../src/application/content-hash.ts';

interface MapFeature {
  texture: string;
  x: number;
  y: number;
  offsetX: number;
  offsetY: number;
  width: number;
  flip?: boolean;
  blend?: string;
}
interface MapDocument { id: string; features: MapFeature[] }
interface PropBaseline {
  records: number;
  manifestHash: string;
  duplicateGroups: number;
  flips: number;
  nonNormal: number;
}

const read = (file: string): unknown => JSON.parse(fs.readFileSync(new URL(`../public/${file}`, import.meta.url), 'utf8')) as unknown;
const world = read('content/world.json') as { maps: { file: string }[] };
const fixture = JSON.parse(fs.readFileSync(new URL('./fixtures/map-prop-baseline.json', import.meta.url), 'utf8')) as PropBaseline;

test('map prop feature manifest stays unchanged', () => {
  const records: unknown[] = [];
  let duplicateGroups = 0, flips = 0, nonNormal = 0;
  for (const reference of world.maps) {
    const map = read(reference.file) as MapDocument;
    const counts = new Map<string, number>();
    map.features.forEach((feature, index) => {
      counts.set(feature.texture, (counts.get(feature.texture) ?? 0) + 1);
      if (feature.flip) flips++;
      if (feature.blend !== 'normal') nonNormal++;
      records.push([map.id, index, feature.texture, feature.x, feature.y, feature.offsetX, feature.offsetY,
        feature.width, feature.flip, feature.blend,
        feature.x - (feature.flip ? feature.width - feature.offsetX : feature.offsetX), feature.y - feature.offsetY]);
    });
    for (const count of counts.values()) if (count > 1) duplicateGroups++;
  }
  const manifestHash = contentDigest(records);
  assert.equal(records.length, fixture.records);
  assert.equal(manifestHash, fixture.manifestHash);
  assert.equal(duplicateGroups, fixture.duplicateGroups);
  assert.equal(flips, fixture.flips);
  assert.equal(nonNormal, fixture.nonNormal);
});
