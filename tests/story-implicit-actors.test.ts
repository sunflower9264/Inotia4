import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {parseCampaign} from '../src/application/content-validation.ts';
import type {StoryStage} from '../src/domain/story-performance.ts';
import {applyStorySceneAction, resolveStoryScene} from '../src/domain/story-scene.ts';
import {generateMapEntities} from '../src/domain/scene-visit.ts';
import {stageSnapshot} from './helpers/story-stage.ts';
import {StoryWorldState} from '../src/domain/story-world.ts';
import type {StoryCondition, WorldMap} from '../src/domain/content.ts';
import type {Session} from '../src/domain/session.ts';

const read=(name:string)=>JSON.parse(readFileSync(new URL('../public/content/'+name+'.json',import.meta.url),'utf8'));
const campaign=parseCampaign(read('campaign'));
const firstStage=(event:number)=>campaign.scripts['event-'+event].nodes.flatMap(node=>node.presentation).find(action=>action.type==='stage')!;
const stage=(map:string,cast:StoryStage['cast']=[]):StoryStage=>({type:'stage',map,x:232,y:232,facing:'south',playerVisible:true,cast});
const projected=(state:StoryWorldState,map:WorldMap,reset=false,session?:Session):StoryStage['cast']=>{
  const visit=state.visit+(reset||state.currentLocation?.map!==map.id?1:0);
  const base=generateMapEntities(map,campaign,read('springs'),1,()=>0)
    .filter(entity=>!session||session.visible(entity));
  const authored=campaign.placements.filter(p=>p.map===map.id&&(!session||session.visible(p)));
  return state.projectEntities(map.id,[...base,...authored],campaign.placements,visit).filter(entity=>state.visible(entity.id,visit))
    .map(entity=>({id:entity.id,worldEntityId:entity.id,actor:entity.actor,characterId:entity.characterId,x:entity.x,y:entity.y,
      facing:'south',visible:true}));
};
const resolve=(declaration:StoryStage,current:StoryStage,arrived?:StoryStage['cast'])=>resolveStoryScene(declaration,
  stageSnapshot(arrived?{...current,map:declaration.map,cast:arrived}:current).scene);
const placement=(id:string)=>{
  const found=campaign.placements.find(entry=>entry.id===id);
  assert.ok(found,`缺少声明式摆放 ${id}`);
  return found;
};
const eventCompleted=(event:string,status:'completed'|'waiting'='completed'):StoryCondition=>({type:'event',event,status});

test('事件 287→290：舞台不臆造位置，登记摆放提供互不相同的身份与落点',()=>{
  const declaration=firstStage(290);
  assert.equal(declaration.map,'snowfield-2-669b8e3a');
  assert.equal(declaration.cast.length,8,'event-290 本幕应点名 8 个继承位置的演员');
  const identities=declaration.cast.map(member=>member.characterId);
  assert.deepEqual(identities,['npc-62','npc-63','npc-64','npc-65','npc-66','npc-67','npc-57','npc-396']);
  for(const member of declaration.cast){
    assert.deepEqual([member.x,member.y,member.visible,member.unpositioned,member.inheritPosition,member.worldEntityId],
      [2048,2048,false,true,true,undefined],`${member.id} 应只继承世界位置而不写死坐标`);
  }
  const expected=[
    ['npc-62','story-npc-62--p7',72,520],
    ['npc-63','story-npc-63--p9',120,520],
    ['npc-64','story-npc-64--p8',168,520],
    ['npc-65','story-npc-65--p8',72,568],
    ['npc-66','story-npc-66--p3',120,568],
    ['npc-67','story-npc-67--p2',168,568],
    ['npc-57','story-npc-57',88,472],
    ['npc-396','story-npc-396',136,472],
  ] as const;
  const activeCondition:StoryCondition={type:'all',conditions:[
    eventCompleted('event-287'),
    {type:'not',condition:eventCompleted('event-290')},
  ]};
  for(const [characterId,id,x,y] of expected){
    const entry=placement(id);
    assert.equal(entry.characterId,characterId);
    assert.equal(entry.map,declaration.map);
    assert.deepEqual([entry.x,entry.y,entry.authority],[x,y,'registered']);
    assert.deepEqual(entry.condition,activeCondition);
  }
  const ids=expected.map(([,id])=>id);
  assert.equal(new Set(ids).size,expected.length,'同一人物编号的多个副本必须各有独立摆放标识');
});

test('事件 385→386：386 舞台继承伊万当前位置，跨图登记摆放提供重置落点',()=>{
  const declaration=firstStage(386);
  assert.equal(declaration.map,'sealed-dungeon-3-3-11ff2101');
  const ivan=declaration.cast.find(member=>member.characterId==='npc-451')!;
  assert.deepEqual([ivan.x,ivan.y,ivan.visible,ivan.unpositioned,ivan.inheritPosition],[2048,2048,false,true,true]);
  const entry=placement('story-npc-451--p2');
  assert.equal(entry.map,declaration.map);
  assert.deepEqual([entry.x,entry.y,entry.authority],[216,184,'registered']);
  assert.deepEqual(entry.condition,{type:'all',conditions:[
    eventCompleted('event-385'),
    {type:'not',condition:{type:'any',conditions:[
      eventCompleted('event-386','waiting'),
      eventCompleted('event-386','completed'),
    ]}},
  ]});
});

test('a missing NPC stays offstage after a map change and its checkpoint flag survives JSON content parsing',()=>{
  const declaration=firstStage(386),ivan=declaration.cast.find(member=>member.characterId==='npc-451')!;
  const old=stage('shadow-camp',[{...ivan,x:24,y:40,visible:true,unpositioned:undefined}]);
  const resolved=resolve({...declaration,resetActors:true},old,[]);
  const member=resolved.cast.find(member=>member.characterId==='npc-451')!;
  assert.deepEqual([member.x,member.y,member.visible,member.unpositioned],[2048,2048,false,true]);
  const {scene: _scene,bindings: _bindings,...authored}=resolved;
  const restored=parseCampaign(JSON.parse(JSON.stringify({...campaign,
    events:[...campaign.events,{id:'event-implicit-checkpoint',source:'event',script:'event-implicit-checkpoint',questIds:[],storyQuestIds:[],storyRole:'world'}],
    scripts:{...campaign.scripts,
      'event-implicit-checkpoint':{owner:{kind:'event',event:'event-implicit-checkpoint'},entry:'end',nodes:[{id:'end',presentation:[authored],commands:[],exit:{type:'end'}}]}}})));
  const saved=restored.scripts['event-implicit-checkpoint'].nodes[0].presentation[0];
  assert.equal(saved.type,'stage');if(saved.type==='stage')assert.equal(saved.cast.find(member=>member.characterId==='npc-451')?.unpositioned,true);
});

test('explicit healer placement binds NPC 478 independently of inheriting its position',()=>{
  const declaration=campaign.scripts['event-384'].nodes.flatMap(node=>node.presentation)
    .find(action=>action.type==='stage'&&action.cast.some(member=>member.characterId==='npc-478'))!;
  assert.equal(declaration.type,'stage');if(declaration.type!=='stage')return;
  const healer=declaration.cast.find(member=>member.characterId==='npc-478')!;
  assert.notEqual(healer.inheritPosition,true);
  const existing={...healer,id:'story-npc-478',worldEntityId:'story-npc-478',x:120,y:136};
  const resolved=resolve(declaration,stage('shadow-camp'),[existing]);
  const bound=resolved.cast.find(member=>member.characterId==='npc-478')!;
  assert.equal(bound.worldEntityId,existing.id);
  assert.deepEqual([bound.x,bound.y],[healer.x,healer.y]);
});

test('事件 98：陌生人的迁徙由声明式摆放翻转，舞台不写回显隐',()=>{
  const declaration=firstStage(98);
  assert.equal(declaration.map,'hwagan-canyon-2-c2fa2ee1');
  const stranger=declaration.cast.find(member=>member.characterId==='npc-288')!;
  assert.deepEqual([stranger.x,stranger.y,stranger.visible,stranger.unpositioned,stranger.inheritPosition],
    [2048,2048,false,true,true]);
  const before=placement('story-npc-288');
  assert.deepEqual([before.map,before.x,before.y,before.authority],['hwagan-canyon-2-c2fa2ee1',664,152,'registered']);
  assert.deepEqual(before.condition,{type:'all',conditions:[
    eventCompleted('event-97'),
    {type:'not',condition:eventCompleted('event-98')},
  ]});
  const after=placement('story-npc-288--p2');
  assert.deepEqual([after.map,after.x,after.y,after.authority],['stranger-s-house-b201c183',216,136,'registered']);
  assert.deepEqual(after.condition,{type:'all',conditions:[
    eventCompleted('event-98'),
    {type:'not',condition:eventCompleted('event-99')},
  ]});
  const scene1=campaign.scripts['event-98']!.nodes.find(entry=>entry.id==='scene-1')!;
  assert.equal(scene1.exit.type,'branch');
  if(scene1.exit.type==='branch')assert.deepEqual(scene1.exit.condition,{type:'quest',quest:'quest-117',status:'active'});
  const scene2=campaign.scripts['event-98']!.nodes.find(entry=>entry.id==='scene-2')!;
  assert.deepEqual(scene2.commands,[{type:'quest',command:{type:'accept',quest:'quest-117'}}]);
  const worldCommands=campaign.scripts['event-98']!.nodes.flatMap(entry=>entry.commands).filter(command=>command.type==='world');
  assert.deepEqual(worldCommands,[],'迁徙必须由摆放条件表达，脚本不能带世界写回命令');
});

test('arrival projection reads the next visit without mutating the formal map and a reload excludes old visit actors',()=>{
  const state=new StoryWorldState(),map=read('maps/sealed-dungeon-3-3-11ff2101') as WorldMap;
  state.apply({kind:'travel',destination:{map:'shadow-camp',x:24,y:24,facing:'south'}});
  state.apply({kind:'place',scope:'visit',entity:{id:'arrival-ivan',map:map.id,actor:'ivan-451',characterId:'npc-451',x:216,y:184}});
  const before=state.captureState();
  assert.ok(projected(state,map).some(member=>member.id==='arrival-ivan'));
  assert.deepEqual(state.captureState(),before);
  state.apply({kind:'travel',destination:{map:map.id,x:24,y:24,facing:'south'}});
  assert.ok(projected(state,map).some(member=>member.id==='arrival-ivan'));
  assert.ok(!projected(state,map,true).some(member=>member.id==='arrival-ivan'));
});

test('reloading restores the original map NPC underneath expired visit overrides and locations',()=>{
  const state=new StoryWorldState(),map=read('maps/berkel-capital') as WorldMap;
  const base=map.entities.find(entity=>entity.characterId==='npc-611')!;
  state.apply({kind:'travel',destination:{map:map.id,x:232,y:312,facing:'south'}});
  state.apply({kind:'place',scope:'visit',entity:{...base,map:map.id,x:520,y:184,visible:false}});
  state.apply({kind:'place',scope:'visit',entity:{...base,id:'quest-npc-located-transient-door',map:map.id,x:504,y:184}});
  const hidden=map.entities.find(entity=>entity.id!==base.id)!;
  state.apply({kind:'hide',id:hidden.id});
  const reset=projected(state,map,true);
  assert.ok(!reset.some(member=>member.id===hidden.id),'persistent hide still applies');
  assert.deepEqual(reset.filter(member=>member.characterId==='npc-611').map(member=>[member.id,member.x,member.y]),[[base.id,base.x,base.y]]);
});

test('事件 4：圣女位置从抵达地图继承，登记摆放给出明确落点',()=>{
  const declaration=firstStage(4);
  assert.equal(declaration.map,'silent-cave-depths');
  assert.equal(declaration.retainPlayerPosition,true,'保留主角位的舞台仍然沿用正式世界位置');
  const map=read('maps/silent-cave-depths') as WorldMap;
  assert.ok(declaration.x>=0&&declaration.x<map.width&&declaration.y>=0&&declaration.y<map.height,'舞台必须写死本图的具体地图和落点');
  const saint=declaration.cast.find(member=>member.characterId==='npc-79')!;
  assert.deepEqual([saint.x,saint.y,saint.visible,saint.unpositioned,saint.inheritPosition],
    [2048,2048,false,true,true]);
  const entry=placement('story-npc-79');
  assert.deepEqual([entry.map,entry.x,entry.y,entry.authority],['silent-cave-depths',360,136,'registered']);
  assert.deepEqual(entry.condition,{type:'all',conditions:[
    eventCompleted('event-3'),
    {type:'not',condition:{type:'any',conditions:[
      eventCompleted('event-4','waiting'),
      eventCompleted('event-4','completed'),
    ]}},
  ]});
});

test('开场过场士兵仅属于纯舞台瞬态，脚本与舞台都不绑定世界实体',()=>{
  const script=campaign.scripts['event-0']!;
  const worldCommands=script.nodes.flatMap(node=>node.commands).filter(command=>command.type==='world');
  assert.deepEqual(worldCommands,[],'开场脚本不应写入世界状态');
  const declaration=campaign.scripts['event-0']!.nodes.flatMap(node=>node.presentation)
    .find(action=>action.type==='stage'&&action.cast.some(member=>member.characterId==='npc-41'))!;
  assert.equal(declaration.type,'stage');
  if(declaration.type!=='stage')return;
  const soldier=declaration.cast.find(member=>member.characterId==='npc-41')!;
  assert.equal(soldier.worldEntityId,undefined);
  assert.notEqual(soldier.authority,'registered');
  assert.notEqual(soldier.authority,'static');
  const state=new StoryWorldState();
  for(const node of script.nodes)for(const command of node.commands)if(command.type==='world')state.apply(command.command);
  assert.equal(state.entity('story-character-npc-41'),undefined);
});

test('圣女登记摆放由事件 3/4 条件驱动，临时演员不写进世界状态',()=>{
  assert.deepEqual(campaign.placements.filter(entry=>entry.map==='silent-cave-depths').map(entry=>entry.id),['story-npc-79']);
  for(const event of [2,3,4,5]){
    const script=campaign.scripts['event-'+event]!;
    const worldCommands=script.nodes.flatMap(node=>node.commands).filter(command=>command.type==='world');
    assert.deepEqual(worldCommands,[],`event-${event} 不应以脚本命令写回世界`);
  }
  const declaration=firstStage(2);
  for(const characterId of ['npc-56','npc-79','npc-84']){
    const member=declaration.cast.find(entry=>entry.characterId===characterId)!;
    assert.ok(member);
    assert.equal(member.worldEntityId,undefined,`${characterId} 只是舞台演员，不绑定正式世界实体`);
  }
  const entry=placement('story-npc-79');
  assert.deepEqual([entry.map,entry.x,entry.y],[ 'silent-cave-depths',360,136]);
  assert.deepEqual(entry.condition,{type:'all',conditions:[
    eventCompleted('event-3'),
    {type:'not',condition:{type:'any',conditions:[
      eventCompleted('event-4','waiting'),
      eventCompleted('event-4','completed'),
    ]}},
  ]});
});

test('party followers follow the player visibility unless the script controls them',()=>{
  const declaration:StoryStage={type:'stage',map:'camp',x:10,y:20,facing:'south',playerVisible:false,cast:[]};
  const source={map:'camp',actors:[
    {id:'player',ref:{source:'party' as const,memberId:'player'},actor:'hero',x:10,y:20,facing:'south' as const,visible:true},
    {id:'member:ally',ref:{source:'party' as const,memberId:'ally'},actor:'ally',followsPlayer:true,x:12,y:22,facing:'south' as const,visible:true},
    {id:'member:dead',ref:{source:'party' as const,memberId:'dead'},actor:'ally',followsPlayer:true,x:14,y:24,facing:'south' as const,visible:false},
    {id:'entity:npc',ref:{source:'world' as const,map:'camp',entityId:'npc'},authority:'static' as const,actor:'npc',x:30,y:40,facing:'south' as const,visible:true}
  ]};
  const actor=(snapshot:ReturnType<typeof resolveStoryScene>,id:string)=>snapshot.scene.actors.find(value=>value.id===id)!;
  const hidden=resolveStoryScene(declaration,source);
  assert.equal(actor(hidden,'player').visible,false);
  assert.equal(actor(hidden,'member:ally').visible,false,'主角不在场时佣兵也不单独显示');
  assert.equal(actor(hidden,'member:ally').followVisibility,true);
  assert.equal(actor(hidden,'member:dead').visible,false);
  assert.equal(actor(hidden,'member:dead').followVisibility,undefined,'阵亡队员本来就不显示');
  assert.equal(actor(hidden,'entity:npc').visible,true,'NPC 不受队伍显隐联动影响');

  const shown=applyStorySceneAction(hidden,{type:'show',target:'player'});
  assert.equal(actor(shown,'member:ally').visible,true);
  assert.equal(actor(shown,'member:ally').followVisibility,undefined);
  assert.equal(actor(shown,'member:dead').visible,false,'阵亡队员不会因主角出现而复活');

  const left=applyStorySceneAction(shown,{type:'leave',target:'player'});
  assert.equal(actor(left,'member:ally').visible,false);
  assert.equal(actor(left,'member:ally').followVisibility,true);
});

test('an explicitly staged companion keeps its own visibility while the player is hidden',()=>{
  const declaration:StoryStage={type:'stage',map:'camp',x:10,y:20,facing:'south',playerVisible:false,cast:[
    {id:'olaf',actor:'ally',memberId:'ally',x:12,y:22,facing:'south',visible:true}
  ]};
  const source={map:'camp',actors:[
    {id:'player',ref:{source:'party' as const,memberId:'player'},actor:'hero',x:10,y:20,facing:'south' as const,visible:true},
    {id:'member:ally',ref:{source:'party' as const,memberId:'ally'},actor:'ally',followsPlayer:true,x:12,y:22,facing:'south' as const,visible:true}
  ]};
  const hidden=resolveStoryScene(declaration,source);
  const ally=hidden.scene.actors.find(value=>value.ref.source==='party'&&value.ref.memberId==='ally')!;
  assert.equal(ally.visible,true,'脚本点名了佣兵，他按声明留在场上');
  assert.equal(ally.followsPlayer,false);
  assert.equal(hidden.scene.actors.find(value=>value.id==='player')!.visible,false);
});

test('an explicitly shown companion is not hidden again when the player returns',()=>{
  const declaration:StoryStage={type:'stage',map:'camp',x:10,y:20,facing:'south',playerVisible:false,cast:[
    {id:'olaf',actor:'ally',memberId:'ally',x:12,y:22,facing:'south',visible:false}
  ]};
  const source={map:'camp',actors:[
    {id:'player',ref:{source:'party' as const,memberId:'player'},actor:'hero',x:10,y:20,facing:'south' as const,visible:true},
    {id:'member:ally',ref:{source:'party' as const,memberId:'ally'},actor:'ally',followsPlayer:true,x:12,y:22,facing:'south' as const,visible:true}
  ]};
  const hidden=resolveStoryScene(declaration,source);
  const olafShown=applyStorySceneAction(hidden,{type:'show',target:'olaf'});
  assert.equal(olafShown.scene.actors.find(value=>value.ref.source==='party'&&value.ref.memberId==='ally')!.visible,true);
  const playerShown=applyStorySceneAction(olafShown,{type:'show',target:'player'});
  assert.equal(playerShown.scene.actors.find(value=>value.ref.source==='party'&&value.ref.memberId==='ally')!.visible,true,'剧情显式 show 过的佣兵不再跟随主角显隐');
});
