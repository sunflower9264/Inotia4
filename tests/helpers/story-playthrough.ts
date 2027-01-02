import { readFileSync } from 'node:fs';
import {
  parseBattle,
  parseCampaign,
  parseCharacterStats,
  parseCompanions,
  parseItemCatalog,
  parseStoryClasses,
  parseWorld,
} from '../../src/application/content-validation.ts';
import type { WorldMap } from '../../src/domain/content.ts';
import { parseDrops } from '../../src/domain/drops.ts';
import { parseSprings } from '../../src/domain/springs.ts';

const read = (name: string) => JSON.parse(readFileSync(new URL('../../public/content/' + name + '.json', import.meta.url), 'utf8'));
const campaign = parseCampaign(read('campaign'));
const world = parseWorld(read('world'));
const items = parseItemCatalog(read('items'));
const stats = parseCharacterStats(read('character-stats'));
const battle = parseBattle(read('battle'));
const classes = parseStoryClasses(read('story-classes'));
const companions = parseCompanions(read('companions'));
const drops = parseDrops(read('drops'), items, battle.enemies.map(enemy => enemy.id));
const springs = parseSprings(read('springs'));
const maps = new Map(world.maps.map(ref => [ref.id, read('maps/' + ref.id) as WorldMap]));
export const headlessContent = { campaign, world, maps, items, battle, stats, storyClasses: classes, companions, drops, springs };
