import assert from 'node:assert/strict';
import test from 'node:test';
import type {ShortcutSlot} from '../src/ui/hud/action-controls.ts';
import type {WorldHud} from '../src/ui/world-hud.ts';
import {buildTestWorldScene, loadWorldSceneClass} from './support/world-scene-fixture.ts';

const WorldScene=await loadWorldSceneClass();

type HudSyncState=Parameters<WorldHud['sync']>[0];

function createHudDouble(preview:ShortcutSlot[],calls:string[]){
  const synced:HudSyncState[]=[];
  const hud:Pick<WorldHud,'sync'|'resetInput'|'snapshot'|'updateFps'|'updateStatus'|'layout'|'setTarget'|'setShortcutPage'|'destroy'|'axis'|'minimap'|'ready'>={
    get minimap(){return undefined;},
    get axis(){return {x:0,y:0};},
    get ready(){return true;},
    sync(state){synced.push({...state});},
    resetInput(){calls.push('hud-reset');},
    snapshot(){return preview;},
    updateFps(){},
    updateStatus(){},
    layout(){},
    setTarget(){},
    setShortcutPage(){},
    destroy(){},
  };
  return {hud,synced};
}

function fixture(){
  const calls:string[]=[];
  let overheadVisible:boolean|undefined;
  const preview:ShortcutSlot[]=[
    {entry:{kind:'skill',id:'current-companion-skill'},icon:'companion-icon',quantity:0,enabled:true},
    {entry:null,quantity:0,enabled:false}
  ];
  const sys={isActive:()=>true};
  const app={locked:true,suspended:false,ui:{ready:true,controlLayoutEditing:true},session:{combatTick:0},director:undefined as {busy:boolean}|undefined};
  const worldHud=createHudDouble(preview,calls);
  const scene=buildTestWorldScene(WorldScene,{
    app,
    worldHud:worldHud.hud as unknown as WorldHud,
    player:{},
    movement:{stop:()=>calls.push('stop')},
    combat:{hasHostileTarget:()=>false,setPaused:(value:boolean)=>calls.push(`paused:${value}`),
      update:(_delta:number,enabled:boolean)=>calls.push(`combat:${enabled}`)},
    sceneOverrides:{sys,overheadStatus:{setVisible:(value:boolean)=>{overheadVisible=value;}},refreshCombatTarget:()=>{}},
  });
  return {
    scene,
    state:{app,sys,get loadingWorld(){return scene.loadingWorld;},set loadingWorld(v:boolean){scene.loadingWorld=v;}},
    synced:worldHud.synced,
    overheadVisible:()=>overheadVisible,
    calls,
    preview,
  };
}

test('control layout editing keeps background HUD visible without enabling gameplay or actual controls',()=>{
  const {scene,state,synced,overheadVisible}=fixture();
  scene.syncHud();
  assert.equal(scene.canControl,false);
  assert.equal(scene.canCombatControl,false);
  assert.equal(synced.at(-1)?.enabled,false);
  assert.equal(synced.at(-1)?.backgroundVisible,true);
  assert.equal(overheadVisible(),true);
  state.app.locked=false;
  assert.equal(scene.canControl,false,'即使菜单锁正在切换，编辑状态也不开放游戏操作');
});

test('ordinary menus and suspension hide all world HUD, and the owner must be active and ready',()=>{
  const {scene,state,synced,overheadVisible}=fixture();
  const allHidden=()=>{
    scene.syncHud();
    assert.equal(synced.at(-1)?.enabled,false);
    assert.equal(synced.at(-1)?.backgroundVisible,false);
    assert.equal(overheadVisible(),false);
  };
  state.app.ui.controlLayoutEditing=false;allHidden();
  state.app.ui.controlLayoutEditing=true;state.app.suspended=true;allHidden();
  state.app.suspended=false;state.sys.isActive=()=>false;allHidden();
  state.sys.isActive=()=>true;state.app.ui.ready=false;allHidden();
  state.app.ui.ready=true;state.loadingWorld=true;allHidden();
});

test('editing uses the same paused combat and movement path as the menu',()=>{
  const {scene,calls}=fixture();
  scene.resetInput();
  assert.deepEqual(calls,['stop','paused:true','hud-reset']);
  calls.length=0;
  scene.update(0,60);
  assert.deepEqual(calls,['combat:false','stop']);
});

test('control editor captures the actual controls snapshot without replacing the selected actor or page',()=>{
  const {scene,preview}=fixture();
  assert.equal(scene.getControlLayoutPreview(),preview);
  assert.equal(scene.getControlLayoutPreview()[0].icon,'companion-icon');
  assert.equal(scene.getControlLayoutPreview()[1].entry,null);
});

test('story playback hides interactive controls even when the UI lock has not landed yet',()=>{
  const {scene,state,synced}=fixture();
  const app=state.app as typeof state.app & {director?:{busy:boolean}};
  state.app.locked=false;state.app.ui.controlLayoutEditing=false;
  app.director={busy:true};
  scene.syncHud();
  assert.equal(scene.canControl,false,'导演接管时不能开放移动');
  assert.equal(synced.at(-1)?.enabled,false,'剧情演出期间不开放摇杆与按钮');
  assert.equal(synced.at(-1)?.backgroundVisible,false);
  app.director.busy=false;
  scene.syncHud();
  assert.equal(scene.canControl,true);
  assert.equal(synced.at(-1)?.enabled,true);
  assert.equal(synced.at(-1)?.backgroundVisible,true);
});

test('a replaced WorldHud still receives the current hidden state on the next sync even when nothing else changed',()=>{
  const {scene,state,calls,preview}=fixture();
  const app=state.app as typeof state.app & {director?:{busy:boolean}};
  state.app.locked=false;state.app.ui.controlLayoutEditing=false;
  app.director={busy:true};
  scene.syncHud();

  const rebuilt=createHudDouble(preview,calls);
  scene.worldHud=rebuilt.hud as unknown as WorldHud;
  scene.syncHud();
  assert.equal(rebuilt.synced.length,1,'新挂载的 WorldHud 在状态未变化时也必须收到同步');
  assert.equal(rebuilt.synced[0]!.enabled,false,'新 HUD 必须按当前演出状态收起操作控件');
  assert.equal(rebuilt.synced[0]!.backgroundVisible,false);
});
