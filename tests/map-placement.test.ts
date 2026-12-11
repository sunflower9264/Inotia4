import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {authoredPlacements,baseMapEntities,mapPlacementCandidates,placementMayBeInactive,withoutReplacedStatic} from '../src/domain/map-placement.ts';

const read=(name:string)=>JSON.parse(readFileSync(new URL(`../public/content/${name}.json`,import.meta.url),'utf8'));
const campaign=read('campaign');
const world=read('world');
const mapId='south-pendrik-6312caf9';
const map=JSON.parse(readFileSync(new URL(`../public/${world.maps.find((entry:{id:string})=>entry.id===mapId).file}`,import.meta.url),'utf8'));
const placement=campaign.placements.find((entry:{id:string})=>entry.id==='story-npc-100');
const staticBoulder='boulder2-01484abb-004';

test('a conditional story placement only replaces the static actor while it is active',()=>{
  const inactive=baseMapEntities(map,campaign,entity=>entity.id!==placement.id);
  assert(inactive.some(entity=>entity.id===staticBoulder),'条件不成立时静态巨石必须保留');
  const active=baseMapEntities(map,campaign);
  assert(!active.some(entity=>entity.id===staticBoulder),'条件成立时由剧情摆放接管');
  assert(mapPlacementCandidates(map,campaign).some(entity=>entity.id===placement.id));
  assert.equal(placementMayBeInactive(placement),true);
  assert.equal(placementMayBeInactive({...placement,condition:{type:'always'}}),false);
});

test('the formal map keeps both candidates and picks the active one at each projection',()=>{
  const full=[...baseMapEntities(map,campaign,()=>false),...authoredPlacements(map,campaign)];
  assert(full.some(entity=>entity.id===staticBoulder));
  assert(full.some(entity=>entity.id===placement.id));
  const active=withoutReplacedStatic(full,map,campaign,()=>true);
  assert(!active.some(entity=>entity.id===staticBoulder));
  assert(active.some(entity=>entity.id===placement.id));
  const inactive=withoutReplacedStatic(full,map,campaign,()=>false);
  assert(inactive.some(entity=>entity.id===staticBoulder));
  assert(inactive.some(entity=>entity.id===placement.id),'未生效的剧情摆放仍留给投影层过滤');
});

test('withoutReplacedStatic prunes stale serialized non-static placements removed from live campaign',()=>{
  const full=[...baseMapEntities(map,campaign,()=>false),...authoredPlacements(map,campaign)];
  const stale=[
    ...full,
    {id:'story-character-npc-58',actor:'story-eara-e221699c',characterId:'npc-58',authority:'registered' as const,x:136,y:120},
    {id:'story-temp-removed',actor:'guard',authority:'story' as const,x:48,y:48},
    {id:'npc-removed',actor:'guard',authority:'npc' as const,x:64,y:64},
  ];
  const resolved=withoutReplacedStatic(stale,map,campaign,()=>true);
  assert.equal(resolved.some(entity=>entity.id==='story-character-npc-58'),false);
  assert.equal(resolved.some(entity=>entity.id==='story-temp-removed'),false);
  assert.equal(resolved.some(entity=>entity.id==='npc-removed'),false);
  assert.equal(resolved.some(entity=>entity.id===placement.id),true,'现存剧情摆放保留');
});

test('withoutReplacedStatic syncs live actor for non-spring placements while preserving rolled spring appearance',()=>{
  const full=[...baseMapEntities(map,campaign,()=>false),...authoredPlacements(map,campaign)];
  const outdated=full.map(entity=>entity.id===placement.id?{...entity,actor:'stale-box-actor'}:entity);
  const springEntity={id:'spring-1',actor:'rolled-cool-spring',spring:true as const,authority:'static' as const,x:96,y:96};
  const liveWithSpring={
    ...campaign,
    placements:[
      ...campaign.placements,
      {id:'spring-p',map:mapId,actor:'base-spring',spring:true as const,authority:'story' as const,x:112,y:112,condition:{type:'always' as const,value:true}},
    ],
  };
  const authoredSpring={id:'spring-p',actor:'rolled-hot-spring',spring:true as const,authority:'story' as const,x:112,y:112};
  const resolved=withoutReplacedStatic([...outdated,springEntity,authoredSpring],map,liveWithSpring,()=>true);
  const synced=resolved.find(entity=>entity.id===placement.id);
  assert.equal(synced?.actor,placement.actor,'非泉水摆放读档时须同步最新 actor');
  assert.equal(resolved.find(entity=>entity.id==='spring-p')?.actor,'rolled-hot-spring','泉水摆放保留已抽取到的泉水外观');
});
