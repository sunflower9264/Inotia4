import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import test from 'node:test';
import {EventEmitter} from 'node:events';
import type Phaser from 'phaser';
import type {BattleBuffEffect,BattleCatalog} from '../src/domain/battle.ts';
import type {ActorDefinition} from '../src/domain/content.ts';
import type {CharacterVisual} from '../src/rendering/characters.ts';
import {CombatConditions} from '../src/domain/combat-conditions.ts';
import {parseBattle} from '../src/application/content-validation.ts';

const hook=registerHooks({resolve(specifier,context,next){return specifier==='phaser'
  ?{url:'data:text/javascript,export default {BlendModes:{NORMAL:0,MULTIPLY:1,SCREEN:2,ADD:3}}',shortCircuit:true}
  :next(specifier,context);}});
const {BuffLoopRenderer}=await import('../src/rendering/buff-loop-renderer.ts');
const {CombatEffects}=await import('../src/rendering/combat-effects.ts');
const {CombatStatusVisuals}=await import('../src/rendering/combat-status-visuals.ts');
const {BUFF_LOOP_GROUND_PREFIX,characterTopLayerIndex,groundBuffLoopCount,setCharacterClip}=await import('../src/rendering/characters.ts');hook.deregister();
const catalog=JSON.parse(readFileSync(new URL('../public/content/battle.json',import.meta.url),'utf8')) as BattleCatalog;
const unit=catalog.skills['dark-strike'].action!.combatUnits!.find(unit=>unit.effect==='buff')!;
assert.equal(unit.effect,'buff');if(unit.effect!=='buff')throw new Error('Dark Strike buff missing');
const rank=unit.ranks[0];

class Sprite {
  alpha=1;scaleX=1;repeat=0;origin={x:0,y:0};
  anims={accumulator:0,currentFrame:{index:1},currentAnim:{frames:Array.from({length:6},(_,frame)=>({index:frame+1}))},
    paused:false,pause(){this.paused=true;},setCurrentFrame(frame:{index:number}){this.currentFrame=frame;}};
  setOrigin(x:number,y:number){this.origin={x,y};return this;}
  setScale(x:number){this.scaleX=x;return this;}setBlendMode(){return this;}setTexture(){return this;}setVisible(){return this;}
  play(config:{repeat:number}){this.repeat=config.repeat;return this;}
}
class Effect extends EventEmitter {
  list:Sprite[]=[];active=true;name='';readonly x:number;readonly y:number;
  constructor(x:number,y:number){super();this.x=x;this.y=y;}
  get length(){return this.list.length;}setDepth(){return this;}setName(name:string){this.name=name;return this;}
  add(sprite:Sprite){this.list.push(sprite);return this;}removeAll(){this.list=[];return this;}
  destroy(){if(!this.active)return;this.active=false;this.emit('destroy');}
}
type FakeLoopContainer={active:boolean;x:number;y:number;list:Effect[];
  add:(effect:Effect)=>void;bringToTop:(effect:Effect)=>void};
function loopContainer(nodes:Effect[],order:Effect[]):FakeLoopContainer {
  const list:Effect[]=[];
  return {active:true,x:100,y:200,list,
    add:(effect:Effect)=>{list.push(effect);nodes.push(effect);},
    // 与 Phaser 一致：把已有子对象移到列表末尾，下一帧才能走层序已正确的快路径。
    bringToTop:(effect:Effect)=>{
      const index=list.indexOf(effect);if(index<0)return;
      list.splice(index,1);list.push(effect);order.push(effect);
    }};
}
function fakeVisual(nodes:Effect[],order:Effect[]):CharacterVisual {
  return {layers:[{alpha:.5}],entity:{flip:true},container:loopContainer(nodes,order)} as unknown as CharacterVisual;
}
function fixture(){
  const nodes:Effect[]=[],order:Effect[]=[];
  const target=fakeVisual(nodes,order);
  const scene={add:{container:(x:number,y:number)=>new Effect(x,y),sprite:()=>new Sprite()},
    anims:{exists:()=>false,create:()=>{},generateFrameNumbers:()=>[]}} as unknown as Phaser.Scene;
  const renderer=new BuffLoopRenderer(scene,catalog),conditions=new CombatConditions();
  const sync=()=>renderer.sync('actor',target,conditions.buffLoopFrames('actor'));
  const replaceContainer=()=>{
    const nextNodes:Effect[]=[],nextOrder:Effect[]=[];
    (target as unknown as {container:FakeLoopContainer}).container=loopContainer(nextNodes,nextOrder);
    return {nodes:nextNodes,order:nextOrder};
  };
  conditions.applyBuff('actor','dark-strike',rank.strength,rank.effect);
  return {scene,nodes,order,target,renderer,conditions,sync,replaceContainer};
}

test('loop sync reuses visuals, skips unchanged ages and avoids reordering an ordered tail',()=>{
  const f=fixture();f.conditions.update(60);f.sync();
  assert.equal(f.nodes.length,2);assert.equal(f.order.length,0,'创建时按顺序加入');
  const [magic,soul]=f.nodes;
  soul.list[0].anims.currentFrame={index:99};
  f.sync();
  assert.equal(f.nodes.length,2);assert.equal(f.nodes[0],magic);assert.equal(f.nodes[1],soul);
  assert.equal(soul.list[0].anims.currentFrame.index,99,'同一帧龄不重设动画帧');
  assert.equal(f.order.length,0,'层序正确时不重排');
  f.conditions.update(60);f.sync();
  assert.equal(f.nodes[0],magic);assert.equal(f.nodes[1],soul);
  assert.equal(magic.list[0].anims.currentFrame.index,3,'帧龄推进时仍更新动画帧');
  assert.equal(soul.list[0].anims.currentFrame.index,3);
});

test('temporary sync containers are reused across actors without sharing loop results',()=>{
  const f=fixture(),allyNodes:Effect[]=[],allyOrder:Effect[]=[],ally=fakeVisual(allyNodes,allyOrder);
  f.conditions.applyBuff('ally','dark-strike',rank.strength,rank.effect);
  f.conditions.update(60);
  f.sync();f.renderer.sync('ally',ally,f.conditions.buffLoopFrames('ally'));
  assert.equal(f.nodes.length,2);assert.equal(allyNodes.length,2);
  assert.ok(f.nodes.every((effect,index)=>effect!==allyNodes[index]),'每个角色持有自己的特效');
  f.sync();f.renderer.sync('ally',ally,f.conditions.buffLoopFrames('ally'));
  assert.equal(f.nodes.length,2);assert.equal(allyNodes.length,2);
  assert.equal(f.order.length,0);assert.equal(allyOrder.length,0);
});

test('destroyed or incomplete loop visuals are recreated without rebuilding siblings',()=>{
  const f=fixture();f.conditions.update(60);f.sync();
  const [magic,soul]=f.nodes;
  magic.destroy();f.sync();
  assert.ok(!magic.active);
  assert.equal(f.nodes.length,3);
  assert.equal(f.nodes[1],soul,'未受影响的同组特效继续复用');
  assert.equal(f.nodes[2].name,'buff-loop:soul-sword-magic');
  assert.ok(f.nodes[2].active);
  assert.deepEqual(f.order.map(effect=>effect.name),['buff-loop:soul-sword-magic','buff-loop:soul-sword']);
  const replacement=f.nodes[2];
  f.sync();assert.equal(f.nodes.length,3);assert.equal(f.nodes[2],replacement);
  assert.equal(f.order.length,2,'重排后层序正确时不重复调用');
  soul.list.pop();f.sync();
  assert.ok(!soul.active,'层数不符的旧特效被销毁');
  assert.equal(f.nodes.length,4);
  assert.equal(f.nodes[3].name,'buff-loop:soul-sword');
  assert.ok(f.nodes[3].active);
});

test('replacing the character visual moves loop membership to the new container',()=>{
  const f=fixture();f.conditions.update(60);f.sync();
  const old=f.nodes.slice();
  const replacement=f.replaceContainer();f.sync();
  assert.ok(old.every(effect=>!effect.active),'旧容器上的特效被销毁');
  assert.equal(f.nodes.length,2,'旧容器不再接收新特效');
  assert.equal(f.order.length,0,'旧容器不再重排');
  assert.equal(replacement.nodes.length,2);
  assert.deepEqual(replacement.nodes.map(effect=>effect.name),['buff-loop:soul-sword-magic','buff-loop:soul-sword']);
  assert.ok(replacement.nodes.every(effect=>effect.active));
  const first=replacement.nodes[0];f.sync();
  assert.equal(replacement.nodes.length,2);assert.equal(replacement.nodes[0],first);
  assert.equal(replacement.order.length,0,'新容器创建时按顺序加入，层序正确后不重排');
});

test('hidden character containers keep loop membership and keep advancing frames',()=>{
  const f=fixture();f.conditions.update(60);f.sync();
  const [magic,soul]=f.nodes;
  (f.target.container as unknown as {visible:boolean}).visible=false;
  f.conditions.update(60);f.sync();
  assert.equal(f.nodes.length,2);assert.equal(f.nodes[0],magic);assert.equal(f.nodes[1],soul);
  assert.equal(magic.list[0].anims.currentFrame.index,3);
});

test('buff loops use native age frames at the feet, preserve layer order and ignore actor stealth and facing',()=>{
  const f=fixture();f.sync();assert.equal(f.nodes.length,0);
  f.conditions.update(60);f.sync();assert.equal(f.nodes.length,2);
  assert.deepEqual(f.nodes.map(effect=>effect.name),['buff-loop:soul-sword-magic','buff-loop:soul-sword']);
  assert.equal(f.order.length,0,'创建时按顺序加入，层序正确不需要重排');
  for(const effect of f.nodes){
    assert.deepEqual([effect.x,effect.y],[0,0]);
    for(const layer of effect.list){
      assert.equal(layer.anims.currentFrame.index,2);assert.equal(layer.anims.paused,true);
      assert.equal(layer.repeat,-1);assert.equal(layer.alpha,1);assert.equal(layer.scaleX,1);
    }
  }
  f.conditions.update(5*60);f.sync();
  assert.equal(f.nodes[0].list[0].anims.currentFrame.index,1);
  f.sync();assert.equal(f.nodes.length,2);
  assert.equal(f.nodes[0].list[0].anims.currentFrame.index,1);
  f.conditions.removeBuff('actor','dark-strike');f.sync();assert.ok(f.nodes.every(node=>!node.active));
});

test('accepted refresh removes old visuals at age zero, while owner removal and scene disposal release remaining loops',()=>{
  const f=fixture();f.conditions.update(60);f.sync();
  f.conditions.applyBuff('actor','dark-strike',rank.strength,rank.effect);f.sync();
  assert.ok(f.nodes.every(node=>!node.active));
  f.conditions.update(60);f.sync();assert.equal(f.nodes.length,4);
  f.renderer.retainActors(new Set());assert.ok(f.nodes.every(node=>!node.active));
  f.sync();assert.equal(f.nodes.length,6);f.renderer.clear();assert.ok(f.nodes.every(node=>!node.active));
});

test('world rendering uses current condition ages, keeps paused frames and removes formal defeat visuals',()=>{
  const f=fixture();let health=10,awaitingDefeat=false;
  const statusVisuals=new CombatStatusVisuals(f.scene,catalog);
  const sync=()=>statusVisuals.syncBuffLoops(
    f.conditions.activeAppearances(),
    ()=>f.target,
    id=>f.conditions.buffLoopFrames(id),
    ()=>health>0||awaitingDefeat,
  );
  sync();assert.equal(f.nodes.length,0);f.conditions.update(60);sync();assert.equal(f.nodes.length,2);
  const frames=f.conditions.buffLoopFrames('actor');
  sync();assert.equal(f.nodes[0].list[0].anims.currentFrame.index,2);assert.equal(f.conditions.buffLoopFrames('actor'),frames,'暂停期间复用循环帧描述');
  health=0;awaitingDefeat=true;sync();assert.ok(f.nodes.every(node=>node.active));
  awaitingDefeat=false;sync();assert.ok(f.nodes.every(node=>!node.active));
});

test('loop assets and frame gates are validated with the active skill content',()=>{
  const data=structuredClone(catalog),buff=data.skills['dark-strike'].action!.combatUnits!.find(unit=>unit.effect==='buff')!;
  assert.equal(buff.effect,'buff');if(buff.effect!=='buff')return;
  buff.ranks[0].effect.loopEffects![0].effect='missing-loop';
  assert.throws(()=>parseBattle(data),/missing-loop/);
  buff.ranks[0].effect.loopEffects![0].effect='soul-sword-magic';
  buff.ranks[0].effect.loopEffects![0].firstFrameAge=-1;
  assert.throws(()=>parseBattle(data),/firstFrameAge/);
});


test('a loop missing on its first frame is created after textures arrive',()=>{
  const f=fixture();let loaded=false;
  Object.assign(f.scene,{textures:{exists:()=>loaded,get:()=>({has:()=>true}),remove(){}}});
  Object.assign(f.scene.anims,{generateFrameNumbers:()=>[0,1,2,3,4,5]});
  f.conditions.update(60);f.sync();
  assert.equal(f.nodes.length,0,'缺图期间不保存空容器');
  loaded=true;f.sync();
  assert.equal(f.nodes.length,2,'同一Buff后续刷新会重试');
  assert.ok(f.nodes.every(effect=>effect.list.length>0));
  f.renderer.clear();
});

class LayerSprite extends EventEmitter {
  scene:object|undefined={};alpha=1;scaleX=1;repeat=0;origin={x:0,y:0};name='';
  private onDestroy?:()=>void;
  anims={accumulator:0,timeScale:1,currentFrame:{index:1},currentAnim:{frames:Array.from({length:6},(_,frame)=>({index:frame+1}))},
    paused:false,pause(){this.paused=true;},stop(){this.paused=false;},setCurrentFrame(frame:{index:number}){this.currentFrame=frame;}};
  setOrigin(x:number,y:number){this.origin={x,y};return this;}
  setPosition(){return this;}
  setAlpha(alpha:number){this.alpha=alpha;return this;}
  setScale(x:number){this.scaleX=x;return this;}setBlendMode(){return this;}setTexture(){return this;}setVisible(){return this;}
  play(config:{repeat?:number}){if(config.repeat!==undefined)this.repeat=config.repeat;return this;}
  bindDestroy(fn:()=>void){this.onDestroy=fn;}
  destroy(){if(!this.scene)return;this.scene=undefined;this.onDestroy?.();this.emit('destroy');}
}

function layeredFixture(){
  type Child=Effect|LayerSprite;
  const list:Child[]=[],moves:{node:Child;index:number}[]=[],topMoves:Child[]=[];
  const removeFromList=(child:Child)=>{const index=list.indexOf(child);if(index>=0)list.splice(index,1);};
  const container={
    active:true,x:100,y:200,list,
    once(){return this;},
    add(child:Child){
      list.push(child);
      if(child instanceof Effect)child.once('destroy',()=>removeFromList(child));
      else child.bindDestroy(()=>removeFromList(child));
      return this;
    },
    addAt(child:Child,index:number){
      list.splice(index,0,child);
      if(child instanceof Effect)child.once('destroy',()=>removeFromList(child));
      else child.bindDestroy(()=>removeFromList(child));
      return this;
    },
    getIndex(child:Child){return list.indexOf(child);},
    moveTo(child:Child,index:number){
      const current=list.indexOf(child);
      if(current===-1||index<0||index>=list.length)throw new Error('Supplied index out of bounds');
      if(current!==index){list.splice(current,1);list.splice(index,0,child);}
      moves.push({node:child,index});
      return this;
    },
    bringToTop(child:Child){
      const current=list.indexOf(child);if(current<0)return this;
      list.splice(current,1);list.push(child);topMoves.push(child);
      return this;
    },
    destroy(){this.active=false;},
  };
  const actor={
    id:'hero',name:'hero',description:'',portrait:null,
    clips:{
      'idle-south':{frameWidth:32,frameHeight:32,frames:2,originX:0.5,originY:1,frameRate:6,mirrorX:false,
        layers:[{key:'hero-idle-0',blend:'normal'}]},
      'walk-east':{frameWidth:32,frameHeight:32,frames:2,originX:0.5,originY:1,frameRate:6,mirrorX:false,
        layers:[{key:'hero-walk-0',blend:'normal'},{key:'hero-walk-1',blend:'normal'}]},
    },
  } as unknown as ActorDefinition;
  const scene={
    add:{container:(x:number,y:number)=>new Effect(x,y),sprite:()=>new LayerSprite()},
    anims:{exists:()=>false,create:()=>{},generateFrameNumbers:()=>[0,1]},
  } as unknown as Phaser.Scene;
  const target={
    entity:{id:'hero',actor:'hero',x:100,y:200,facing:'south',flip:false},
    actor,container,layers:[],clipName:null,facing:null,
  } as unknown as CharacterVisual;
  setCharacterClip(scene,target,'idle-south');
  const renderer=new BuffLoopRenderer(scene,catalog),conditions=new CombatConditions();
  const sync=()=>renderer.sync('actor',target,conditions.buffLoopFrames('actor'));
  return {scene,container,list,moves,topMoves,target,renderer,conditions,sync};
}

test('ground placement renders behind character layers and skips redundant moveTo once ordered',()=>{
  const f=layeredFixture();
  const groundEffect:BattleBuffEffect={
    ...rank.effect,
    loopEffects:[{effect:'soul-sword-magic',firstFrameAge:1,placement:'ground'}],
  };
  f.conditions.applyBuff('actor','dark-strike',rank.strength,groundEffect);
  f.conditions.update(60);
  const frames=f.conditions.buffLoopFrames('actor');
  assert.equal(frames.length,1);
  assert.equal(frames[0].placement,'ground');
  f.sync();
  assert.equal(f.list.length,2);
  assert.equal(f.list[0].name,`${BUFF_LOOP_GROUND_PREFIX}soul-sword-magic`);
  assert.equal(f.list[1],f.target.layers[0]);
  assert.equal(f.moves.length,1);
  assert.equal(f.moves[0].index,0);
  assert.equal(f.topMoves.length,0);
  const groundNode=f.list[0] as Effect;
  f.sync();
  assert.equal(f.moves.length,1,'层序正确时不重复调用 moveTo');
  assert.equal(f.topMoves.length,0);
  f.conditions.update(60);f.sync();
  assert.equal(f.list[0],groundNode);
  assert.equal(f.moves.length,1,'帧龄推进时保持层序不重排');
  assert.equal(groundNode.list[0].anims.currentFrame.index,3);
});

test('mixed ground and above-characters loops survive clip switches and placement changes',()=>{
  const f=layeredFixture();
  const mixedEffect:BattleBuffEffect={
    ...rank.effect,
    loopEffects:[
      {effect:'soul-sword-magic',firstFrameAge:1,placement:'ground'},
      {effect:'soul-sword',firstFrameAge:1,placement:'above-characters'},
    ],
  };
  f.conditions.applyBuff('actor','dark-strike',rank.strength,mixedEffect);
  f.conditions.update(60);f.sync();
  assert.equal(f.list.length,3);
  const groundNode=f.list[0] as Effect,aboveNode=f.list[2] as Effect;
  assert.equal(groundNode.name,`${BUFF_LOOP_GROUND_PREFIX}soul-sword-magic`);
  assert.equal(f.list[1],f.target.layers[0]);
  assert.equal(aboveNode.name,'buff-loop:soul-sword');
  const movesBeforeSwitch=f.moves.length,topBeforeSwitch=f.topMoves.length;

  setCharacterClip(f.scene,f.target,'walk-east');
  assert.deepEqual(f.list,[groundNode,f.target.layers[0],f.target.layers[1],aboveNode]);
  f.sync();
  assert.equal(f.moves.length,movesBeforeSwitch,'切动作后地层顺序未乱，不触发 moveTo');
  assert.equal(f.topMoves.length,topBeforeSwitch,'切动作后顶层顺序未乱，不触发 bringToTop');

  setCharacterClip(f.scene,f.target,'idle-south');
  assert.deepEqual(f.list,[groundNode,f.target.layers[0],aboveNode]);
  f.sync();
  assert.equal(f.moves.length,movesBeforeSwitch);
  assert.equal(f.topMoves.length,topBeforeSwitch);

  f.renderer.sync('actor',f.target,[{buff:'dark-strike',effect:'soul-sword-magic',frameAge:2,placement:'above-characters'}]);
  assert.equal(groundNode.active,false,'切换放置层后旧地层特效被销毁');
  assert.equal(aboveNode.active,false);
  assert.equal(f.list.length,2);
  assert.equal(f.list[0],f.target.layers[0]);
  assert.equal(f.list[1].name,'buff-loop:soul-sword-magic');
});

test('parseBattle validates loopEffects placement values',()=>{
  const data=structuredClone(catalog),buff=data.skills['dark-strike'].action!.combatUnits!.find(unit=>unit.effect==='buff')!;
  assert.equal(buff.effect,'buff');if(buff.effect!=='buff')return;
  buff.ranks[0].effect.loopEffects![0].placement='ground';
  assert.doesNotThrow(()=>parseBattle(data));
  buff.ranks[0].effect.loopEffects![0].placement='above-characters';
  assert.doesNotThrow(()=>parseBattle(data));
  delete buff.ranks[0].effect.loopEffects![0].placement;
  assert.doesNotThrow(()=>parseBattle(data));
  (buff.ranks[0].effect.loopEffects![0] as {placement?:unknown}).placement='attached';
  assert.throws(()=>parseBattle(data),/placement/);
  (buff.ranks[0].effect.loopEffects![0] as {placement?:unknown}).placement='world';
  assert.throws(()=>parseBattle(data),/placement/);
});

test('attached effects land above character layers when ground buff loops occupy leading indices',()=>{
  const f=layeredFixture();
  assert.equal(groundBuffLoopCount(f.target.container),0);
  assert.equal(characterTopLayerIndex(f.target),1);
  f.renderer.sync('actor',f.target,[
    {buff:'dark-strike',effect:'soul-sword-magic',frameAge:1,placement:'ground'},
    {buff:'dark-strike',effect:'soul-sword',frameAge:1,placement:'ground'},
  ]);
  assert.equal(groundBuffLoopCount(f.target.container),2);
  assert.equal(characterTopLayerIndex(f.target),3);
  const effects=new CombatEffects({...f.scene,textures:{}} as unknown as Phaser.Scene);
  const attached=new Effect(0,0).setName('impact-slash');
  effects.addToCharacter(attached as unknown as Phaser.GameObjects.Container,f.target,[]);
  assert.equal(f.list[0].name,`${BUFF_LOOP_GROUND_PREFIX}soul-sword-magic`);
  assert.equal(f.list[1].name,`${BUFF_LOOP_GROUND_PREFIX}soul-sword`);
  assert.equal(f.list[2],f.target.layers[0]);
  assert.equal(f.list[3],attached,'附着特效必须位于角色图层之上而非被地层循环挤到角色背后');
  effects.clear();
});
