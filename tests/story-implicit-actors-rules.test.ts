import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {registerHooks} from 'node:module';
import test from 'node:test';
import {resolveStoryScene} from '../src/domain/story-scene.ts';
import type {SceneActorState, SceneSnapshot} from '../src/domain/scene-snapshot.ts';
import type {StoryStage} from '../src/domain/story-performance.ts';
import type {ActorDefinition, WorldMap} from '../src/domain/content.ts';
import type {Campaign} from '../src/domain/campaign.ts';
import type {StoryNode} from '../src/domain/story-graph.ts';
import {StoryWorldState} from '../src/domain/story-world.ts';
import {Session} from '../src/domain/session.ts';
import {StoryDirector, type StoryUI} from '../src/domain/story-director.ts';
import type {StoryContext} from '../src/application/ports.ts';
import type {CharacterVisual} from '../src/rendering/characters.ts';
import type {StoryStageHost, StoryWorldHost} from '../src/rendering/story-presenter-types.ts';

const hook=registerHooks({resolve(specifier,context,next){
  return specifier==='phaser'?{shortCircuit:true,url:`data:text/javascript,${encodeURIComponent(`
    export default {Scene:class{},BlendModes:{NORMAL:0,MULTIPLY:1,SCREEN:2,ADD:3},
      Scenes:{Events:{SHUTDOWN:'shutdown',POST_UPDATE:'postupdate'}},
      Cameras:{Scene2D:{Events:{PAN_COMPLETE:'pancomplete'}}}};
  `)}`}:next(specifier,context);
}});
const {StoryPresenter}=await import('../src/rendering/story-presenter.ts');
hook.deregister();

const actorDefinition=(id:string):ActorDefinition=>({id,name:id,description:id,clips:{},portrait:null});
const playerActor=():SceneActorState=>({id:'player',ref:{source:'party',memberId:'player'},actor:'hero',x:0,y:0,facing:'south',visible:true});
const worldActor=(entityId:string,actor:string,characterId:string,x:number,y:number):SceneActorState=>({
  id:`entity:${entityId}`,ref:{source:'world',map:'camp',entityId},authority:'registered',
  actor,characterId,x,y,facing:'south',visible:true,
});
const castMember=(id:string,characterId:string):StoryStage['cast'][number]=>({
  id,actor:id,characterId,binding:'world',x:2048,y:2048,facing:'south',
  visible:false,unpositioned:true,inheritPosition:true,
});
const inheritStage=(cast:StoryStage['cast']):StoryStage=>({
  type:'stage',map:'camp',x:184,y:232,facing:'south',playerVisible:true,cast,
});

test('规则测试：同一外观的不同人物编号各自绑定世界实体并继承其位置',()=>{
  const declaration=inheritStage([castMember('soldier-66','npc-66'),castMember('soldier-67','npc-67')]);
  const source:SceneSnapshot={map:'camp',actors:[
    playerActor(),
    worldActor('story-npc-66','soldier','npc-66',120,568),
    worldActor('story-npc-67','soldier','npc-67',168,568),
  ]};
  const resolved=resolveStoryScene(declaration,source);
  const bound=(id:string)=>resolved.cast.find(member=>member.id===id)!;
  assert.deepEqual(
    [bound('soldier-66').x,bound('soldier-66').y,bound('soldier-66').visible,bound('soldier-66').unpositioned,bound('soldier-66').worldEntityId],
    [120,568,true,undefined,'story-npc-66'],
  );
  assert.deepEqual(
    [bound('soldier-67').x,bound('soldier-67').y,bound('soldier-67').visible,bound('soldier-67').unpositioned,bound('soldier-67').worldEntityId],
    [168,568,true,undefined,'story-npc-67'],
  );
  assert.notEqual(bound('soldier-66').worldEntityId,bound('soldier-67').worldEntityId);
});

test('规则测试：继承位置复用当前舞台上的实际位置，重置后采用抵达场景的登记落点',()=>{
  const declaration=inheritStage([castMember('ivan','npc-451')]);
  const live=resolveStoryScene(declaration,{map:'camp',actors:[
    playerActor(),
    {...worldActor('story-npc-451','ivan','npc-451',224,192),facing:'east'},
  ]});
  const liveIvan=live.cast.find(member=>member.id==='ivan')!;
  assert.deepEqual([liveIvan.x,liveIvan.y,liveIvan.facing,liveIvan.visible,liveIvan.unpositioned,liveIvan.worldEntityId],
    [224,192,'east',true,undefined,'story-npc-451']);

  const reloaded=resolveStoryScene({...declaration,resetActors:true},{map:'camp',actors:[
    playerActor(),
    worldActor('story-npc-451','ivan','npc-451',216,184),
  ]});
  const reloadedIvan=reloaded.cast.find(member=>member.id==='ivan')!;
  assert.deepEqual([reloadedIvan.x,reloadedIvan.y,reloadedIvan.visible,reloadedIvan.unpositioned,reloadedIvan.worldEntityId],
    [216,184,true,undefined,'story-npc-451']);
});

test('规则测试：继承演员保留世界里的可见性与位置，并隐藏同人物的旧静态副本',()=>{
  const declaration=inheritStage([castMember('saint','npc-79')]);
  const oldCopy:SceneActorState={
    id:'entity:story-npc-79-old',ref:{source:'world',map:'camp',entityId:'story-npc-79-old'},authority:'static',
    actor:'saint',characterId:'npc-79',x:200,y:200,facing:'south',visible:true,
  };
  const resolved=resolveStoryScene(declaration,{map:'camp',actors:[
    playerActor(),
    worldActor('story-npc-79','saint','npc-79',360,136),
    oldCopy,
  ]});
  const saint=resolved.cast.find(member=>member.id==='saint')!;
  assert.deepEqual([saint.x,saint.y,saint.visible,saint.unpositioned,saint.worldEntityId],
    [360,136,true,undefined,'story-npc-79']);
  const duplicate=resolved.scene.actors.find(actor=>actor.id==='entity:story-npc-79-old')!;
  assert.deepEqual([duplicate.visible,duplicate.stageHidden],[false,true]);
});

test('规则测试：纯舞台的临时演员与走位差量不反写正式世界状态',async()=>{
  const end:StoryNode={id:'done',presentation:[],commands:[],exit:{type:'end'}};
  const campaign:Campaign={
    version:2,contentVersion:1,
    start:{map:'camp',x:24,y:24,actor:'hero',facing:'south',script:'event-start'},
    scripts:{
      'event-start':{owner:{kind:'event',event:'event-start'},entry:'done',nodes:[end]},
      'event-stage':{owner:{kind:'event',event:'event-stage'},entry:'done',nodes:[
        {id:'done',presentation:[{type:'wait',durationMs:0}],commands:[],exit:{type:'end'}},
      ]},
    },
    questGroups:[],quests:[],placements:[],
    events:[
      {id:'event-start',source:'event',script:'event-start',questIds:[],storyQuestIds:[],storyRole:'world'},
      {id:'event-stage',source:'event',script:'event-stage',questIds:[],storyQuestIds:[],storyRole:'world'},
    ],
  };
  const session=new Session(campaign);
  session.movePlayer({map:'camp',x:24,y:24,facing:'south'});
  const ordinary={id:'ordinary',map:'camp',actor:'guard',characterId:'npc-63',x:80,y:80,visible:true};
  session.storyWorld.apply({kind:'place',entity:ordinary});
  const moved=[{...ordinary,x:160},{...ordinary,id:'story-npc-63',x:200}];
  const ui:StoryUI={async dialogue(){},async choice(_prompt,options){return options[0]!;},async questPopup(){},closeDialogue(){},skipDialogue(){}};
  const director=new StoryDirector(campaign,session,ui,()=>{},{
    begin(){},async execute(){},async finish(){},getWorldChanges:()=>moved,
  });
  try{
    await director.script('event-stage');
    assert.equal(session.storyWorld.entity('ordinary')?.x,80,'舞台走位差量不改写正式世界实体坐标');
    assert.equal(session.storyWorld.entity('story-npc-63'),undefined,'舞台新增的临时角色不反写 StoryWorldState');
  }finally{
    director.dispose();
  }
});

function makeContainer(x:number,y:number){
  return {
    x,y,visible:true,alpha:1,depth:0,scene:{} as object|undefined,
    setVisible(value:boolean){this.visible=value;return this;},
    setAlpha(value:number){this.alpha=value;return this;},
    setDepth(value:number){this.depth=value;return this;},
    setOrigin(){return this;},
    setScrollFactor(){return this;},
    setPosition(nextX:number,nextY:number){this.x=nextX;this.y=nextY;return this;},
    setSize(){return this;},
    setFillStyle(){return this;},
    destroy(){this.scene=undefined;},
  };
}

function makeVisual(actor:ActorDefinition,entityId:string,x:number,y:number,visible:boolean):CharacterVisual{
  const container=makeContainer(x,y);
  container.visible=visible;
  return {
    entity:{id:entityId,actor:actor.id,x,y},
    actor,
    container:container as unknown as CharacterVisual['container'],
    layers:[],
    clipName:null,
    facing:'south',
  };
}

function createPresenterStage(){
  const hero=actorDefinition('hero');
  const ivan=actorDefinition('ivan');
  const map:WorldMap={
    climate: 'sheltered' as const,
    id:'camp',name:'营地',width:320,height:320,tileSize:16,columns:20,rows:20,
    blocked:Array(400).fill(false),ground:'',canopy:'',features:[],entities:[],exits:[],
  };
  const placements:{visual:{container:{x:number;y:number}};position:{x:number;y:number}}[]=[];
  const events=new EventEmitter();
  const characters=new Map<string,CharacterVisual>();
  const movement={
    stop(){},remove(){},register(){},setEnabled(){},setGhost(){},
    position(visual:{container:{x:number;y:number}}){return {x:visual.container.x,y:visual.container.y};},
    placeAll(values:{visual:{container:{x:number;y:number}};position:{x:number;y:number}}[]){placements.push(...values);},
    place(){throw new Error('未落位演员不应被放进地图');},
    placeContent(){throw new Error('未落位演员不应通过内容摆放放进地图');},
    walkTo(){throw new Error('未落位演员不应开始走位');},
    actor(target:{container:{visible:boolean}}){return {enabled:()=>target.container.visible!==false};},
    body(){throw new Error('未落位演员不应接触物理体');},
  };
  const camera={
    scrollX:0,scrollY:0,width:320,height:240,zoom:1,
    setScroll(x:number,y:number){this.scrollX=x;this.scrollY=y;},
    stopFollow(){},startFollow(){},centerOn(){},
    getScroll(x:number,y:number){return {x:x-160,y:y-120};},
  };
  const stageHost={
    map:undefined as WorldMap|undefined,
    movement,characters,events,
    cameras:{main:camera},
    sys:{isActive:()=>true,isPaused:()=>false,isSleeping:()=>false},
    scale:{width:320,height:240},
    tweens:{add(){return {remove(){}};}},
    time:{delayedCall(){return {remove(){}};}},
    add:{rectangle:(x:number,y:number)=>makeContainer(x,y),existing(){}},
    clearEarlyCurtain(){},
    async showStage(snapshot:ReturnType<typeof resolveStoryScene>){
      this.map=map;
      this.characters.clear();
      for(const actor of snapshot.scene.actors){
        const visual=makeVisual(actor.id==='player'?hero:ivan,actor.id,actor.x,actor.y,actor.visible);
        this.characters.set(actor.id,visual);
      }
    },
    ensureActors(snapshot:ReturnType<typeof resolveStoryScene>){
      for(const actor of snapshot.scene.actors)if(!this.characters.has(actor.id)){
        this.characters.set(actor.id,makeVisual(actor.id==='player'?hero:ivan,actor.id,actor.x,actor.y,actor.visible));
      }
    },
    appearanceFor(actor:SceneActorState){return actor.id==='player'?hero:ivan;},
    async refreshActorAppearance(){return undefined;},
    async prepareActorAssets(){},async prepareClipAssets(){},async prepareEffectAssets(){},
    releaseStage(){this.map=undefined;},
    scene:{stop(){events.emit('shutdown');}},
  };
  const worldHost={
    map,
    player:{actor:hero,container:{x:10,y:20}},
    facing:'south' as const,
    cameras:{main:{scrollX:0,scrollY:0}},
    scene:{get:()=>stageHost,launch(){},moveAbove(){}},
    worldReady:()=>true,
    captureStoryScene:():SceneSnapshot=>({map:map.id,actors:[
      {id:'player',ref:{source:'party',memberId:'player'},actor:'hero',x:10,y:20,facing:'south',visible:true},
    ]}),
    prefetchMap(){},
  };
  const app={
    session:{storyWorld:new StoryWorldState()},
    world:{maps:[{id:'camp',name:'营地',file:'camp'}],actors:{hero,ivan}},
    content:{map:async()=>map},
    campaign:{start:{actor:'hero'}},
    audio:{enterMap(){},restoreStoryAudio(){},captureStoryAudio:()=>({music:null,ambience:null}),stopStoryAudio(){},setStoryMusic(){}},
  } as unknown as StoryContext;
  const presenter=new StoryPresenter(app,()=>worldHost as unknown as StoryWorldHost,()=>stageHost as unknown as StoryStageHost);
  return {presenter,placements,characters};
}

test('规则测试：StoryPresenter 从不为未落位演员落位，跳过并行播放时也保持场外',async()=>{
  const {presenter,placements,characters}=createPresenterStage();
  const signal=new AbortController().signal;
  await presenter.begin(signal);
  await presenter.execute({
    type:'stage',map:'camp',x:10,y:20,facing:'south',playerVisible:true,
    cast:[{
      id:'absent',actor:'ivan',characterId:'npc-451',binding:'world',
      x:2048,y:2048,facing:'south',visible:false,unpositioned:true,inheritPosition:true,
    }],
  },{signal,skipSignal:signal});
  const snapshot=presenter.captureStage()!;
  const absent=snapshot.cast.find(member=>member.id==='absent')!;
  assert.deepEqual([absent.x,absent.y,absent.visible,absent.unpositioned],[2048,2048,false,true]);
  const canonical=snapshot.bindings.find(([alias])=>alias==='absent')![1];
  const visual=characters.get(canonical)!;
  placements.length=0;

  const walk={type:'walk' as const,target:'absent',x:216,y:184,speedPxPerSecond:100};
  await presenter.execute(walk,{signal,skipSignal:signal});
  assert.deepEqual(placements,[],'普通走位不应给未落位演员落位');

  await presenter.parallel([walk],{signal,skipSignal:signal});
  assert.deepEqual(placements,[],'并行走位不应给未落位演员落位');

  const skipped=new AbortController();
  skipped.abort();
  await presenter.parallel([walk],{signal,skipSignal:skipped.signal});
  assert.deepEqual(placements,[],'跳过并行播放不应给未落位演员落位');
  assert.deepEqual([visual.container.x,visual.container.y,visual.container.visible],[2048,2048,false]);
  await presenter.finish(false,signal);
});
