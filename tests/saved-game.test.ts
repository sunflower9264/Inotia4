import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {AutoSaver} from '../src/application/auto-save.ts';
import {captureSessionSave,prepareSavedGame,type SavedGameContent} from '../src/application/saved-game.ts';
import type {MenuPanels} from '../src/domain/menu-panels.ts';
import {newStorySession} from '../src/domain/story-class.ts';
import {SAVE_FORMAT,captureSaveGame,saveSummary} from '../src/domain/save-game.ts';
import type {StoryWorldViewSnapshot} from '../src/application/world-snapshot.ts';
const read=<T>(name:string):T=>JSON.parse(readFileSync(new URL(`../public/content/${name}.json`,import.meta.url),'utf8')) as T;
const content:SavedGameContent={campaign:read('campaign'),world:read('world'),storyClasses:read('story-classes'),
  items:read('items'),characterStats:read('character-stats'),battleCatalog:read('battle'),companions:read('companions')};
function record(index=0){
  const character=content.storyClasses.classes[index],session=newStorySession(content.campaign,content.world.actors[content.campaign.start.actor],character,
    content.items,content.characterStats,content.battleCatalog,content.companions);
  session.gainMoney(321);session.hero!.setHealth(7);session.hero!.setMana(3);
  const map=content.world.maps.find(entry=>entry.id!==content.campaign.start.map)!;
  const world:StoryWorldViewSnapshot={location:{map:map.id,x:16,y:24,facing:'west'},generatedEntities:[],scene:{map:map.id,
    actors:[{id:'player',ref:{source:'party',memberId:'player'},actor:content.campaign.start.actor,x:16,y:24,facing:'west',visible:true}]}};
  return captureSaveGame(session,world,saveSummary(session,{id:map.id,name:map.name},{name:character.name,portrait:'assets/ui/menus/character-kiyan.png'}));
}

test('each class restores into a fresh candidate and retains its destination, resources and inventory',()=>{
  for(let index=0;index<content.storyClasses.classes.length;index++){
    const saved=record(index),before=structuredClone(saved),candidate=prepareSavedGame(saved,content);
    assert.equal(candidate.session.hero!.classId,saved.summary.classId);assert.equal(candidate.session.money,321);
    assert.equal(candidate.session.hero!.player.health,7);assert.equal(candidate.session.hero!.player.mana,3);
    assert.deepEqual(candidate.session.bag.captureState(),saved.session.bag);
    assert.deepEqual(candidate.world,saved.world);assert.equal(candidate.map.id,saved.world.location.map);
    assert.deepEqual(saved,before);
  }
});

test('未创建菜单时也能捕获当前职业和地图并存回',()=>{
  const {session,map,world}=prepareSavedGame(record(1),content);
  const source={storyClasses:content.storyClasses,menuPanels:read<MenuPanels>('menu-panels'),
    captureSaveWorld:()=>({ok:true as const,map,world})};
  const writes:ReturnType<typeof record>[]=[];
  const saver=new AutoSaver<StoryWorldViewSnapshot>({
    enabled:()=>true,
    capture:()=>{
      const captured=captureSessionSave(session,content.world,source);
      return captured.ok?captured.record:undefined;
    },
    writeAsync:async game=>{writes.push(game);},
  });
  saver.flush();
  assert.equal(writes.length,1);
  const saved=writes[0];
  assert.equal(saved.summary.classId,session.hero!.classId);
  assert.equal(saved.summary.mapId,map.id);
  assert.equal(saved.summary.screenshot,undefined);
  assert.deepEqual(prepareSavedGame(saved,content).world,world);
});

test('a save before the minotaur scene keeps its fishcake',()=>{
  const saved=record(),bag=saved.session.bag,id='legacy-fishcake';
  bag.instances.push({id,item:'special-fishcake',quantity:1,enhancement:0,gems:[]});
  bag.pouches.quest.push(id);bag.allCells.push(id);
  const candidate=prepareSavedGame(saved,content);
  assert.equal(candidate.session.bag.count('special-fishcake'),1,'还没走过那段剧情时保留任务道具');
});

test('invalid class, map, position and actors are rejected without changing the saved input',()=>{
  for(const change of [
    (game:ReturnType<typeof record>)=>{game.summary.classId='missing';},
    (game:ReturnType<typeof record>)=>{game.world.location.map='missing';},
    (game:ReturnType<typeof record>)=>{game.world.location.x=NaN;},
    (game:ReturnType<typeof record>)=>{game.world.generatedEntities.push({id:'ghost',actor:'missing',x:0,y:0});},
    (game:ReturnType<typeof record>)=>{game.world.scene!.map='another-map';},
    (game:ReturnType<typeof record>)=>{game.world.scene!.actors[0]!.x++;},
    (game:ReturnType<typeof record>)=>{game.world.scene!.actors.push({...game.world.scene!.actors[0]!});},
  ]){
    const saved=record();change(saved);const before=structuredClone(saved);
    assert.throws(()=>prepareSavedGame(saved,content));assert.deepEqual(saved,before);
  }
});

test('scene visit actors are validated before installation',()=>{
  const saved=record();
  saved.world.scene!.visit={generatedEntities:[{id:'visitor',actor:'missing',x:0,y:0}],
    breakableRolls:[],roster:{enemies:[],sequence:0,partySize:1}};
  const before=structuredClone(saved);
  assert.throws(()=>prepareSavedGame(saved,content),/存档记录的地图人物无效/);
  assert.deepEqual(saved,before);
  saved.world.scene!.visit.generatedEntities[0]!.actor=content.campaign.start.actor;
  assert.equal(prepareSavedGame(saved,content).world.scene!.visit!.generatedEntities[0]!.actor,content.campaign.start.actor);
});

test('scene visit enemy roster and breakable rolls are validated before installation',()=>{
  const enemy=content.battleCatalog.enemies[0]!.id;
  for(const invalid of ['roster','roll']){
    const saved=record();
    const visit=saved.world.scene!.visit={generatedEntities:[],
      breakableRolls:[['spawn',invalid==='roll'?'missing':enemy]],
      roster:{enemies:[{key:'enemy',enemyId:invalid==='roster'?'missing':enemy,x:0,y:0}],sequence:0,partySize:1}};
    const before=structuredClone(saved);
    assert.throws(()=>prepareSavedGame(saved,content),/存档记录的地图敌人无效/);
    assert.deepEqual(saved,before);
    visit.roster.enemies[0]!.enemyId=enemy;visit.breakableRolls[0]![1]=enemy;
    assert.deepEqual(prepareSavedGame(saved,content).world.scene!.visit,visit);
  }
});

test('current saves keep the per-map consumed sword list',()=>{
  const saved=record();saved.session.legendaryWeapons={used:['map-a:sword-001','map-a:sword-005']};
  const candidate=prepareSavedGame(saved,content);
  assert.deepEqual(candidate.session.legendaryWeapons.captureState(),{used:['map-a:sword-001','map-a:sword-005']});
});

test('equipment defaults unlocked and current equipment locks round trip',()=>{
  const candidate=prepareSavedGame(record(),content);
  assert.ok(candidate.session.bag.captureState().instances.every(entry=>!entry.locked));
  const saved=record(),equipment=saved.session.bag.instances.find(entry=>content.items.items[entry.item].equipment)!;
  equipment.locked=true;
  const loaded=prepareSavedGame(saved,content);
  assert.equal(loaded.session.bag.get(equipment.id)!.locked,true);
});

test('current saves retain explicit hero posture', () => {
  const current = record();
  current.world.scene!.actors[0].townPose = false;
  assert.equal(prepareSavedGame(current, content).world.scene!.actors[0].townPose, false);
});

test('migratable and current save formats install; obsolete and future formats are rejected',()=>{
  const saved=record();
  assert.equal(saved.format,SAVE_FORMAT);
  const legacy={...saved,format:SAVE_FORMAT-1};
  assert.doesNotThrow(()=>prepareSavedGame(legacy,content));
  assert.equal(legacy.format,SAVE_FORMAT-1,'迁移不修改调用方传入的记录');
  for(const format of [0,SAVE_FORMAT+1])
    assert.throws(()=>prepareSavedGame({...saved,format},content),/存档版本/);
});


test('a format 1 save missing newly added quest goals is reconciled against current definitions',()=>{
  const saved=record();
  saved.format=1;
  const questId='quest-225';
  const state={status:'active' as const,cycle:1,completedCycles:0,goals:{objective:4}};
  const states=saved.session.questBook.quests;
  const index=states.findIndex(([id])=>id===questId);
  if(index>=0) states[index]=[questId,state]; else states.push([questId,state]);
  if(!saved.session.questBook.runningQuestIds.includes(questId)) saved.session.questBook.runningQuestIds.push(questId);
  const candidate=prepareSavedGame(saved,content);
  assert.equal(candidate.session.status(questId),'active');
  assert.deepEqual(candidate.session.questBook.state(questId)?.goals,{objective:0,'objective-1':0,'objective-2':0});
});

test('a current-format record with old quest goals is still reconciled',()=>{
  const saved=record();
  saved.format=SAVE_FORMAT;
  const questId='quest-225';
  const state={status:'active' as const,cycle:1,completedCycles:0,goals:{objective:4}};
  const states=saved.session.questBook.quests;
  const index=states.findIndex(([id])=>id===questId);
  if(index>=0) states[index]=[questId,state]; else states.push([questId,state]);
  if(!saved.session.questBook.runningQuestIds.includes(questId)) saved.session.questBook.runningQuestIds.push(questId);
  const candidate=prepareSavedGame(saved,content);
  assert.deepEqual(candidate.session.questBook.state(questId)?.goals,{objective:0,'objective-1':0,'objective-2':0});
});

test('format 1 reconciliation adds missing goals and resets changed goal semantics',()=>{
  const saved=record();
  saved.format=1;
  const add=(questId:string,state:{status:'active';cycle:number;completedCycles:number;goals:Record<string,number>})=>{
    const states=saved.session.questBook.quests;
    const index=states.findIndex(([id])=>id===questId);
    if(index>=0) states[index]=[questId,state]; else states.push([questId,state]);
    if(!saved.session.questBook.runningQuestIds.includes(questId)) saved.session.questBook.runningQuestIds.push(questId);
  };
  add('quest-223',{status:'active',cycle:1,completedCycles:0,goals:{objective:1}});
  add('quest-170',{status:'active',cycle:1,completedCycles:0,goals:{objective:5,'objective-1':5}});
  const candidate=prepareSavedGame(saved,content);
  const goals223=candidate.session.questBook.state('quest-223')?.goals;
  assert.equal(goals223?.['objective-1'],0);
  assert.equal(goals223?.['objective-2'],0);
  assert.deepEqual(candidate.session.questBook.state('quest-170')?.goals,{objective:0,'objective-1':0});
});

test('a format 2 save with old redesign progress loads with new goals and keeps completed quests completed',()=>{
  const saved=record();
  saved.format=2;
  const add=(questId:string,state:{status:'active'|'completed';cycle:number;completedCycles:number;goals:Record<string,number>})=>{
    const states=saved.session.questBook.quests;
    const index=states.findIndex(([id])=>id===questId);
    if(index>=0) states[index]=[questId,state]; else states.push([questId,state]);
    if(!saved.session.questBook.runningQuestIds.includes(questId)) saved.session.questBook.runningQuestIds.push(questId);
  };
  add('quest-215',{status:'active',cycle:1,completedCycles:0,goals:{objective:2,'objective-1':1,'objective-2':3}});
  add('quest-197',{status:'completed',cycle:2,completedCycles:1,goals:{objective:1,'objective-1':4,'objective-2':2}});
  const candidate=prepareSavedGame(saved,content);
  assert.equal(candidate.session.status('quest-215'),'active');
  assert.deepEqual(candidate.session.questBook.state('quest-215')?.goals,{'trace-1':0,'trace-2':0,'trace-3':0});
  assert.equal(candidate.session.status('quest-197'),'completed');
  assert.equal(candidate.session.questBook.state('quest-197')?.completedCycles,1);
  assert.deepEqual(candidate.session.questBook.state('quest-197')?.goals,{trade:0});
  assert.equal(saved.format,2,'读档不修改调用方传入的记录');
});

test('a format 2 save with a running dialogue quest migrates to ready',()=>{
  const saved=record();
  saved.format=2;
  const states=saved.session.questBook.quests;
  const index=states.findIndex(([id])=>id==='quest-102');
  const state={status:'active' as const,cycle:1,completedCycles:0,goals:{objective:1}};
  if(index>=0) states[index]=['quest-102',state]; else states.push(['quest-102',state]);
  if(!saved.session.questBook.runningQuestIds.includes('quest-102')) saved.session.questBook.runningQuestIds.push('quest-102');
  const {session}=prepareSavedGame(saved,content);
  assert.equal(session.status('quest-102'),'ready');
  assert.deepEqual(session.questBook.state('quest-102')?.goals,{});
});

test('a save with no living member is rejected',()=>{
  const saved=record();saved.session.hero!.health=0;
  assert.throws(()=>prepareSavedGame(saved,content),/存档没有存活队员/);
});

test('a saved guardian quest resumes after four defeats and grants its reward once',()=>{
  const initial=record();
  const {session,world}=prepareSavedGame(initial,content);
  assert.equal(session.accept('quest-52'),true);
  for(let i=0;i<4;i++)session.recordStoryDefeat('enemy-purity-stone-protector-1');
  const checkpoint=captureSaveGame(session,world,initial.summary);
  const resumed=prepareSavedGame(checkpoint,content).session;
  assert.equal(resumed.status('quest-52'),'active');
  resumed.recordStoryDefeat('enemy-purity-stone-protector-1');
  assert.equal(resumed.status('quest-52'),'ready');
  const money=resumed.money;
  assert.equal(resumed.complete('quest-52'),true);
  const reward=resumed.rewardReceiptFor('quest-52')!;
  assert.ok(reward.experience>0);
  const restored=prepareSavedGame(captureSaveGame(resumed,world,initial.summary),content).session;
  assert.deepEqual(restored.rewardReceiptFor('quest-52'),reward);
  assert.equal(restored.complete('quest-52'),false);
  assert.equal(restored.money,money+reward.money);
});
