import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {parseCampaign} from '../src/application/content-validation.ts';
import type {StoryStage} from '../src/domain/story-performance.ts';
import {applyStorySceneAction, resolveStoryScene} from '../src/domain/story-scene.ts';
import {generateMapEntities} from '../src/domain/scene-visit.ts';
import {stageSnapshot} from './helpers/story-stage.ts';
import {StoryWorldState} from '../src/domain/story-world.ts';
import type {WorldMap} from '../src/domain/content.ts';
import {Session} from '../src/domain/session.ts';
import {StoryDirector,type StoryUI} from '../src/domain/story-director.ts';

const hook=registerHooks({resolve(specifier,context,next){return specifier==='phaser'?{shortCircuit:true,url:`data:text/javascript,${encodeURIComponent('export default {Scene:class{},BlendModes:{NORMAL:0,MULTIPLY:1,SCREEN:2,ADD:3},Scenes:{Events:{SHUTDOWN:"shutdown"}},Cameras:{Scene2D:{Events:{PAN_COMPLETE:"pancomplete"}}}};')}`} :next(specifier,context);}});
const {StoryPresenter}=await import('../src/rendering/story-presenter.ts');hook.deregister();
const read=(name:string)=>JSON.parse(readFileSync(new URL('../public/content/'+name+'.json',import.meta.url),'utf8'));
const campaign=parseCampaign(read('campaign'));
const firstStage=(event:number)=>campaign.scripts['event-'+event].nodes.flatMap(node=>node.presentation).find(action=>action.type==='stage')!;
const register=(session:Session,event:number)=>{
  session.runtimeState = { ...session.runtimeState, completedEvents: [...new Set([...session.runtimeState.completedEvents, 'event-'+event])] };
};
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
const arrival=(session:Session,map:string)=>projected(session.storyWorld,read('maps/'+map) as WorldMap,false,session);
const resolve=(declaration:StoryStage,current:StoryStage,arrived?:StoryStage['cast'])=>resolveStoryScene(declaration,
  stageSnapshot(arrived?{...current,map:declaration.map,cast:arrived}:current).scene);

test('287 registration supplies distinct NPC identities to event 290 without inventing positions',()=>{
  const session=new Session(campaign);register(session,287);
  const declaration=firstStage(290),actors=arrival(session,declaration.map);
  const resolved=resolve(declaration,stage('shadow-camp'),actors);
  for(const [id,x,y] of [['npc-57',88,472],['npc-396',136,472],['npc-66',120,568],['npc-67',168,568]] as const){
    const member=resolved.cast.find(member=>member.characterId===id)!;
    assert.deepEqual([member.x,member.y,member.visible,member.unpositioned],[x,y,true,undefined]);
    assert.ok(member.worldEntityId?.startsWith('story-'+id), `${id} -> ${member.worldEntityId}`);
  }
});

test('385→386 inherits the actual Ivan in this map; map loading uses its own projected NPC',()=>{
  const session=new Session(campaign);register(session,385);
  const declaration=firstStage(386),ivan=declaration.cast.find(member=>member.characterId==='npc-451')!;
  assert.deepEqual([ivan.x,ivan.y,ivan.visible,ivan.unpositioned],[2048,2048,false,true]);
  const current=stage(declaration.map,[{...ivan,x:224,y:192,facing:'east',visible:true,unpositioned:undefined}]);
  const live=resolve(declaration,current).cast.find(member=>member.characterId==='npc-451')!;
  assert.deepEqual([live.x,live.y,live.facing,live.visible,live.unpositioned],[224,192,'east',true,undefined]);
  const reloaded=resolve({...declaration,resetActors:true},current,arrival(session,declaration.map));
  assert.deepEqual(reloaded.cast.filter(member=>member.characterId==='npc-451').map(member=>[member.x,member.y]),[[216,184]]);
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

test('the presenter never moves an unpositioned actor into the map, including skipped parallel playback',async()=>{
  const placements:unknown[]=[];
  const visual={container:{x:2048,y:2048,visible:false}};
  const performer={visual,unpositioned:true,facing:'south'};
  const movement={position(){return {x:2048,y:2048};},placeAll(values:unknown[]){placements.push(...values);},place(){throw new Error('offstage walk must not place');},
    walkTo(){throw new Error('offstage walk must not navigate');}};
  const presenter=new StoryPresenter({} as never,()=>({} as never),()=>({movement} as never));
  Object.assign(presenter,{actors:new Map([['entity:ivan',performer]]),state:{
    bindings:[['player','player'],['ivan','entity:ivan']],
    scene:{actors:[{id:'player',actor:'hero',x:0,y:0,facing:'south',visible:true},
      {id:'entity:ivan',actor:'ivan',x:2048,y:2048,facing:'south',visible:false,unpositioned:true}]},
    cast:[]
  }});
  const signal=new AbortController().signal,skip=new AbortController();skip.abort();
  const action={type:'walk' as const,target:'ivan',x:216,y:184,speedPxPerSecond:100};
  await presenter.execute(action,{signal,skipSignal:signal});
  await presenter.parallel([action],{signal,skipSignal:skip.signal});
  assert.deepEqual(placements,[]);assert.deepEqual([visual.container.x,visual.container.y],[2048,2048]);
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

test('Tier 3 stage playback does not leak stage worldChanges back into StoryWorldState',async()=>{
  const content={...campaign,quests:[],questGroups:[],placements:[],enemyPlacements:[],exitRules:[],events:[],
    scripts:{binding:{entry:'done',nodes:[{id:'done',presentation:[{type:'wait' as const,durationMs:0}],commands:[],exit:{type:'end' as const}}]}}};
  const session=new Session(content);
  const map='berkel-capital',ordinary={id:'ordinary',map,actor:'guard',characterId:'npc-63',x:80,y:80,visible:true};
  session.applyStoryCommands([{type:'travel',destination:{map,x:24,y:24,facing:'south'}},
    {type:'world',command:{kind:'place',entity:{...ordinary,id:'story-npc-63',x:120}}}]);
  const moved=[{...ordinary,x:160},{...ordinary,id:'story-npc-63',x:200}];
  const ui:StoryUI={async dialogue(){},async choice(_prompt,options){return options[0];},async questPopup(){},closeDialogue(){},skipDialogue(){}};
  const director=new StoryDirector(content,session,ui,()=>{}, {begin(){},async execute(){},async finish(){},getWorldChanges:()=>moved});
  try{
    await director.script('binding');
    assert.equal(session.storyWorld.entity('ordinary'),undefined,'舞台新增的临时角色不反写 StoryWorldState');
    assert.equal(session.storyWorld.entity('story-npc-63')?.x,120,'舞台走位差量不改写正式世界实体坐标');
  }finally{director.dispose();}
});

test('event 98 transitions npc-288 declaratively to stranger-s-house without stage hide writeback',async()=>{
  const content={...campaign,events:campaign.events.filter(e=>e.id==='event-98'),scripts:{'event-98':campaign.scripts['event-98']}};
  const session=new Session(content);
  const entity={id:'story-npc-288',map:'hwagan-canyon-2-c2fa2ee1',actor:'story-stranger-of-hwagan-b390b261',characterId:'npc-288',x:664,y:152,visible:true};
  session.applyStoryCommands([{type:'travel',destination:{map:entity.map,x:664,y:200,facing:'north'}}]);
  const ui:StoryUI={async dialogue(){},async choice(_prompt,options){return options[0];},async questPopup(){},closeDialogue(){},skipDialogue(){}};
  const director=new StoryDirector(content,session,ui,()=>{}, {begin(){},async execute(){},async finish(){},getWorldChanges:()=>[{...entity,visible:false}]});
  try{
    await director.script('event-98');
    register(session,98);
    const active=campaign.placements.filter(p=>p.characterId==='npc-288'&&session.visible(p));
    assert.deepEqual(active.map(p=>[p.map,p.x,p.y]),[['stranger-s-house-b201c183',216,136]]);
    assert.equal(session.status('quest-117'),'active');
  }finally{director.dispose();}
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

test('event 4 inherits the saint from the arrival map when the current stage cast lacks her',()=>{
  const session=new Session(campaign);
  session.storyWorld.apply({kind:'travel',destination:{map:'silent-cave-depths',x:200,y:232,facing:'south'}});
  register(session,2);register(session,3);
  const declaration=firstStage(4);
  const resolved=resolve(declaration,stage('silent-cave-depths',[]),arrival(session,'silent-cave-depths'));
  const saint=resolved.cast.find(member=>member.characterId==='npc-79')!;
  assert.deepEqual([saint.x,saint.y,saint.visible,saint.unpositioned],[360,136,true,undefined]);
  assert.equal(saint.worldEntityId,'story-npc-79');
});

test('开场过场士兵仅属于纯舞台瞬态，不把临时角色写回 StoryWorldState',()=>{
  const state=new StoryWorldState();
  for(const node of campaign.scripts['event-0'].nodes)for(const command of node.commands)if(command.type==='world')state.apply(command.command);
  assert.equal(state.entity('story-character-npc-41'),undefined);
});

// 方案 B 下，过场临时演员只活在 StoryStageScene（Tier 3），跨访问保留的角色通过 campaign.placements
// 声明式条件驱动（Tier 1）：event-3 完成后圣女（story-npc-79）落在 (360,136) 并跨访问保留，
// event-4 结束后自动撤除，出洞再进洞不残留任何剧情幽灵。
test('剧情临时角色不入世界状态，声明式登记的圣女跨访问保留并在 event-4 结束后撤除',()=>{
  const session=new Session(campaign),map=read('maps/silent-cave-depths') as WorldMap;
  const actors=()=>projected(session.storyWorld,map,false,session);
  session.storyWorld.apply({kind:'travel',destination:{map:'silent-cave-depths',x:200,y:232,facing:'south'}});

  register(session,2);
  assert.ok(!actors().some(member=>member.characterId==='npc-79'),'事件 2 的圣女只是舞台角色，不写回世界');
  assert.ok(!actors().some(member=>member.characterId==='npc-84'),'纯舞台临时士兵不再写回世界');

  register(session,3);
  const registered=actors().find(member=>member.characterId==='npc-79')!;
  assert.ok(registered,'事件 3 完成后圣女声明式摆放生效');
  assert.deepEqual([registered.x,registered.y,registered.visible],[360,136,true]);

  session.storyWorld.apply({kind:'travel',destination:{map:'silent-cave-entrance',x:616,y:72,facing:'south'}});
  session.storyWorld.apply({kind:'travel',destination:{map:'silent-cave-depths',x:200,y:232,facing:'south'}});
  const afterVisits=actors();
  assert.ok(!afterVisits.some(member=>['npc-56','npc-83','npc-84','npc-85'].includes(member.characterId!)),'临时角色不跨访问');
  assert.ok(afterVisits.some(member=>member.characterId==='npc-79'),'登记角色跨访问保留');

  register(session,4);register(session,5);
  session.storyWorld.apply({kind:'travel',destination:{map:'silent-cave-entrance',x:616,y:72,facing:'south'}});
  session.storyWorld.apply({kind:'travel',destination:{map:'silent-cave-depths',x:200,y:232,facing:'south'}});
  const ghosts=actors().filter(member=>['npc-56','npc-79','npc-83','npc-84','npc-85'].includes(member.characterId!));
  assert.deepEqual(ghosts,[],'出洞再进洞不应留下任何剧情角色');

  const declaration=firstStage(4);
  assert.equal(declaration.map,'silent-cave-depths');
  assert.equal(declaration.retainPlayerPosition,true,'保留主角位的舞台仍然沿用正式世界位置');
  assert.ok(declaration.x>=0&&declaration.x<map.width&&declaration.y>=0&&declaration.y<map.height,'舞台必须写死本图的具体地图和落点');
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
