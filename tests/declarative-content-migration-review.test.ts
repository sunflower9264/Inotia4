import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Session } from '../src/domain/session.ts';
import type { Campaign } from '../src/domain/campaign.ts';

const campaign=JSON.parse(fs.readFileSync(new URL('../public/content/campaign.json',import.meta.url),'utf8')) as Campaign;
const placement=(id:string)=>{
  const found=campaign.placements.find(entry=>entry.id===id);
  assert.ok(found,`missing placement ${id}`);
  return found;
};
const complete=(session:Session,...events:string[])=>{
  session.runtimeState={...session.runtimeState,completedEvents:[...new Set([...session.runtimeState.completedEvents,...events])]};
};

test('story-npc-93 retires from inside-arnen-castle02 once event-327 relocates it to the abyss engine room',()=>{
  const session=new Session(campaign);
  complete(session,'event-57');
  assert.equal(session.visible(placement('story-npc-93')),true,'trigger appears on its original map');
  complete(session,'event-327');
  assert.equal(session.visible(placement('story-npc-93--p2')),true,'relocated trigger appears on the new map');
  assert.equal(session.visible(placement('story-npc-93')),false,'original trigger must not remain after relocation');
});

test('story-npc-243 retires from goblin-s-lair-2 once event-243 relocates it to the blackhoods stronghold',()=>{
  const session=new Session(campaign);
  complete(session,'event-36');
  assert.equal(session.visible(placement('story-npc-243')),true,'switch appears on its original map');
  complete(session,'event-243');
  assert.equal(session.visible(placement('story-npc-243--p2')),true,'relocated switch appears on the new map');
  assert.equal(session.visible(placement('story-npc-243')),false,'original switch must not remain after relocation');
});

test('story-npc-244 retires from goblin-s-lair-2 once event-244 relocates it to the blackhoods stronghold',()=>{
  const session=new Session(campaign);
  complete(session,'event-38');
  assert.equal(session.visible(placement('story-npc-244')),true,'switch appears on its original map');
  complete(session,'event-244');
  assert.equal(session.visible(placement('story-npc-244--p2')),true,'relocated switch appears on the new map');
  assert.equal(session.visible(placement('story-npc-244')),false,'original switch must not remain after relocation');
});
