import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Session } from '../src/domain/session.ts';
import { encounterSpawnId } from '../src/domain/world-enemies.ts';
import { StoryDirector } from '../src/domain/story-director.ts';
import type { StoryUI } from '../src/domain/story-director.ts';
import { canStandOnTerrain, ExitTrigger } from '../src/domain/navigation.ts';
import { NavigationWorld } from '../src/domain/navigation-world.ts';
import type { Campaign, CampaignQuest } from '../src/domain/campaign.ts';
const campaign=JSON.parse(fs.readFileSync(new URL('../public/content/campaign.json',import.meta.url),'utf8')) as Campaign;

test('nested atomic joins the outer rollback and restores subsystems declared by the inner call',()=>{
 const session=new Session(campaign);
 session.gainMoney(100);session.bag.add('healing-potion-s',1);
 const before=session.captureState();
 let updates=0;session.subscribe(()=>updates++);
 assert.throws(()=>session.atomic(()=>{
   session.gainMoney(5);
   session.atomic(()=>{session.bag.add('healing-potion-s',2);throw new Error('内层失败');},['bag']);
 },['coins']),/内层失败/);
 assert.deepEqual(session.captureState(),before,'外层统一回滚，内层新碰到的背包也恢复');
 assert.equal(updates,0,'失败的事务不通知界面');
});

test('native assassination progress requires a defeat and markers follow its delivery state',()=>{
 const session=new Session(campaign);
 assert.equal(session.marker('darius','npc-40'),null);
 assert.equal(session.interact('earl-grafton','cave-grafton','npc-109'),false);
 assert.equal(session.complete('grafton-mission'),false);
 assert.equal(session.accept('grafton-mission'),true);assert.equal(session.marker('darius','npc-40'),'active');
 assert.equal(session.markerActor('darius','npc-40'),false,'只挂进行中图标时不算可交互对象');
 assert.equal(session.accept('grafton-mission'),false);
 assert.equal(session.interact('earl-grafton','cave-grafton','npc-109'),false);
 session.enemyDefeated({id:'earl',enemyId:'enemy-earl-grafton-1',x:0,y:0});
 assert.equal(session.marker('darius','npc-40'),'ready');
 assert.equal(session.markerActor('darius','npc-40'),true,'待交付时恢复交互');
 assert.equal(session.complete('grafton-mission'),true);assert.equal(session.complete('grafton-mission'),false);
 assert.equal(session.marker('darius','npc-40'),null);
 assert.equal(session.markerActor('darius','npc-40'),false,'任务完成后不再把交付人算作可交互对象');
 assert.equal(session.status('cardinal-summons'),'available');
 assert.equal(session.marker('janus','npc-55'),null,'event-granted quests have no offer marker before their script grants them');
});
test('进行中交付人不可对话，收集齐全后才恢复交付交互',()=>{
 const sample=structuredClone(campaign);
 const ku=sample.quests.find(quest=>quest.id==='knight-uniform')!;
 ku.completion='all';
 ku.goals=[{id:'objective',kind:'item',target:'ectoplasm',quantity:5,label:'灵魂物质'}];
 ku.handoverItems=[{item:'ectoplasm',quantity:5,removal:'quantity'}];
 const session=new Session(sample);
 session.storyWorld.apply({kind:'travel',destination:{map:'shadow-hall',x:16,y:16,facing:'south'}});
 assert.equal(session.accept('knight-uniform'),true);
 assert.equal(session.status('knight-uniform'),'active');
 assert.equal(session.marker('portia','npc-54'),'active','进行中仍保留头顶任务图标');
 assert.equal(session.markerActor('portia','npc-54'),false,'进行中不进入对话候选');
 session.bag.add('ectoplasm',5);
 session.refresh();
 assert.equal(session.status('knight-uniform'),'ready');
 assert.equal(session.marker('portia','npc-54'),'ready');
 assert.equal(session.markerActor('portia','npc-54'),true,'待交付时恢复交互');
});
test('迁移后的路障与密室开关走原生 near 事件且受地图与旗标门控',()=>{
 const session=new Session(campaign);
 const barricade={id:'barricade-a1eb664e-006',actor:'barricade-a1eb664e',characterId:'npc-120',x:312,y:152};
 assert.equal(session.hasNearEvent(barricade,'shadow-forest-east'),false,'event-2 完成前路障未激活');
 session.adoptRuntime({...session.runtimeState,completedEvents:[...session.runtimeState.completedEvents,'event-2']});
 assert.equal(session.hasNearEvent(barricade,'shadow-forest-east'),true,'event-2 完成后路障激活 event-13');
 assert.equal(session.hasNearEvent(barricade,'berkel-capital'),false,'同编号路障在其他地图不激活');

 const sw={id:'switch-81c1a471-014',actor:'switch-81c1a471',characterId:'npc-297',x:104,y:488};
 assert.equal(session.hasNearEvent(sw,'redhoods-hideout-basement-6ad1e625'),false,'event-123 完成前开关未激活');
 session.adoptRuntime({...session.runtimeState,completedEvents:[...session.runtimeState.completedEvents,'event-123']});
 assert.equal(session.hasNearEvent(sw,'redhoods-hideout-basement-6ad1e625'),true,'event-123 完成后开关激活 event-bandit-switch-1');
 session.mark('story:bandit-switch-1');
 assert.equal(session.hasNearEvent(sw,'redhoods-hideout-basement-6ad1e625'),false,'按下开关设置旗标后不再激活');
});

test('talk and interact goal markers disappear once the goal is complete',()=>{
 const rules:CampaignQuest={id:'goal-marker',title:'目标标记',description:'',giver:'giver',delivery:'delivery',
   guidance:{available:'接取',active:'进行中'},completion:'all',
   goals:[{id:'talk',kind:'talk',target:'target',quantity:1}],progressText:'',completeText:''};
 const session=new Session({...campaign,quests:[rules],placements:[],questGroups:[],events:[]} as Campaign);
 assert.equal(session.accept('goal-marker'),true);
 assert.equal(session.status('goal-marker'),'active');
 assert.equal(session.marker('target','target-instance'),'talk');
 assert.equal(session.markerActor('target','target-instance'),true);
 session.interact('target','target-instance');
 assert.equal(session.marker('target','target-instance'),null,'目标完成后不挂标记');
 assert.equal(session.markerActor('target','target-instance'),false);
});

test('an arrival next to an exit does not re-trigger before the player walks clear',()=>{
 const exits=[{x:32,y:32,width:16,height:16,destination:'next'},{x:32,y:48,width:16,height:16,destination:'next'}];
 const gate=new ExitTrigger(exits,{x:24,y:40});
 assert.equal(gate.update({x:25,y:40},true),null,'贴门落点先锁住');
 assert.equal(gate.update({x:40,y:40},true),null,'没走满 80 像素前仍然锁住');
 assert.equal(gate.update({x:0,y:40},true),null);
 assert.equal(gate.update({x:40,y:40},true),exits[0]);
 assert.equal(gate.update({x:40,y:40},true),null);
 gate.update({x:0,y:40},true);
 assert.equal(gate.update({x:40,y:40},true),exits[0]);
});

test('an exit away from the arrival point still triggers on first entry',()=>{
 const exit={x:96,y:32,width:16,height:16,destination:'next'},gate=new ExitTrigger([exit],{x:0,y:40});
 assert.equal(gate.update({x:90,y:40},true),exit);
});

test('an exit only fires after the player has walked the rearm distance',()=>{
 const exit={x:0,y:0,width:200,height:200,destination:'next'},gate=new ExitTrigger([exit],{x:50,y:50});
 assert.equal(gate.update({x:129,y:50},true),null,'累计 79px，还差 1px');
 assert.equal(gate.update({x:130,y:50},true),exit,'累计满 80px 后脚底压住出口就触发');
});
test('the foot can reach a blocked edge exit from its walkable approach',()=>{
 const map={name:'fixture',tileSize:16,columns:4,rows:3,blocked:Array.from({length:12},(_,i)=>i%4===3)};
 const exit={x:48,y:16,width:16,height:16},gate=new ExitTrigger([exit],{x:0,y:24});
 const p=new NavigationWorld(map).constrainTerrain({x:24,y:24},30,0);
 assert.ok(p.x<48&&canStandOnTerrain(map,p.x,p.y));
 assert.equal(gate.update({x:0,y:104},true),null);
 assert.equal(gate.update(p,true),exit);
});
test('dialogue work serializes and always releases the input lock',async()=>{
 const session=new Session(campaign),locks: boolean[]=[];
 const ui: StoryUI={closeDialogue(){},skipDialogue(){},dialogue:async()=>{},choice:async()=>{throw new Error('unused');},questPopup:async()=>{}};
 const director=new StoryDirector(campaign,session,ui,v=>locks.push(v));
 let release!: (value?: void | PromiseLike<void>) => void;const work=director.run(()=>new Promise(resolve=>release=resolve));
 assert.equal(await director.run(()=>{throw new Error('duplicate');}),false);
 release();await work;assert.deepEqual(locks,[true,false]);
 await assert.rejects(director.run(()=>Promise.reject(new Error('failed'))));assert.equal(director.busy,false);
});
test('blocking cells, diagonal sliding, bounds and long frames cannot be crossed',()=>{
 const map={name:'fixture',tileSize:16,columns:5,rows:5,blocked:Array.from({length:25},(_,i)=>i%5===2)};
 assert.equal(canStandOnTerrain(map,40,24),false);assert.equal(canStandOnTerrain(map,-2,24),false);
 const end=new NavigationWorld(map).constrainTerrain({x:8,y:24},200,12);assert.ok(end.x<32);assert.ok(end.y>24);
 const corrected=new NavigationWorld(map).nearest({}, {x:40,y:24});assert.equal(canStandOnTerrain(map,corrected.x,corrected.y),true);
});

test('actor markers reuse the quest book version instead of rescanning every quest',()=>{
  const isolated=structuredClone(campaign),quests=isolated.quests;
  let scans=0;
  Object.defineProperty(isolated,'quests',{configurable:true,get(){scans++;return quests;}});
  const session=new Session(isolated);
  session.accept('grafton-mission');
  assert.equal(session.marker('darius','npc-40'),'active');
  const base=scans;
  session.markerActor('darius','npc-40');session.markerActor('darius','npc-40');
  assert.equal(scans,base,'任务簿版本不变时不再扫描任务表');
});

function settleEncounter(session:Session,id:string,map:string):string{
  const enemyId='enemy-wild-wolf-1';
  session.applyStoryCommands([{type:'encounter',encounter:{id,map,status:'active',spawns:[{id:'mob',enemyId,x:128,y:128}]}}]);
  const key=encounterSpawnId(id,'mob');
  session.enemyDefeated({id:key,enemyId,x:128,y:128,respawn:false});
  session.applyStoryCommands([{type:'world',command:{kind:'encounter-result',id,result:'won'}}]);
  return key;
}

test('the encounter-result receipt restores both the world and the enemy states it pruned',()=>{
  const session=new Session(campaign),map=campaign.start.map;
  for(let index=0;index<64;index++)settleEncounter(session,`receipt-${index}`,map);
  const active='receipt-late';
  session.applyStoryCommands([{type:'encounter',encounter:{id:active,map,status:'active',spawns:[{id:'mob',enemyId:'enemy-wild-wolf-1',x:128,y:128}]}}]);
  const activeKey=encounterSpawnId(active,'mob');
  session.enemyDefeated({id:activeKey,enemyId:'enemy-wild-wolf-1',x:128,y:128,respawn:false});
  const before=session.captureState();
  const receipt=session.applyStoryCommands([{type:'world',command:{kind:'encounter-result',id:active,result:'won'}}],undefined,{deferFinalize:true});
  assert.equal(session.storyWorld.encounter('receipt-0'),undefined,'新完成的一条把最旧历史挤出去');
  assert.deepEqual(session.enemyVitals(encounterSpawnId('receipt-0','mob')),{});
  receipt.rollback();
  assert.deepEqual(session.captureState(),before,'世界和敌人状态一起回到提交前');
  assert.equal(session.storyWorld.encounter('receipt-0')?.status,'won');
  assert.equal(session.enemyVitals(encounterSpawnId('receipt-0','mob')).deadUntil,'permanent');
});

test('loading a save keeps completed encounters and their enemy states as written',()=>{
  const session=new Session(campaign),map=campaign.start.map;
  const state=session.captureState();
  const completed=Array.from({length:66},(_,index)=>({
    id:`legacy-${index}`,map,status:'won' as const,spawns:[{id:'mob',enemyId:'enemy-wild-wolf-1',x:128,y:128}],
  }));
  state.storyWorld.encounters=[...completed,{id:'legacy-active',map,status:'active' as const,spawns:[]}];
  state.enemies=completed.map(encounter=>[encounterSpawnId(encounter.id,'mob'),{deadUntil:'permanent' as const}]);
  session.restoreState(state);
  assert.equal(session.storyWorld.encounter('legacy-0')?.status,'won');
  assert.equal(session.storyWorld.encounter('legacy-65')?.status,'won');
  assert.equal(session.storyWorld.encounter('legacy-active')?.status,'active');
  assert.equal(session.enemyVitals(encounterSpawnId('legacy-0','mob')).deadUntil,'permanent');
  assert.equal(session.enemyVitals(encounterSpawnId('legacy-65','mob')).deadUntil,'permanent');
  assert.equal(session.captureState().storyWorld.encounters.length,67);
});

test('Session.marker prioritizes ready and available over talk, and talk over active', () => {
  for (const kind of ['talk', 'interact'] as const) {
    const baseQuest = (overrides: Partial<CampaignQuest>): CampaignQuest => ({
      id: 'q', title: '任务', description: '', giver: 'npc', giverCharacterId: 'npc-1',
      guidance: { available: '接取', active: '进行中' }, completion: 'all',
      goals: [], progressText: '', completeText: '', ...overrides,
    });
    const activeGiverQuest = baseQuest({
      id: 'q-giver',
      goals: [{ id: 'g-other', kind: 'interact', target: 'other', characterId: 'other-1', quantity: 1 }],
    });
    const goalQuest = baseQuest({
      id: 'q-goal', giver: 'other-giver', giverCharacterId: 'other-giver-1',
      goals: [{ id: 'g-target', kind, target: 'npc', characterId: 'npc-1', quantity: 1 }],
    });
    const availableQuest = baseQuest({
      id: 'q-available',
      availableWhen: { type: 'flag', flag: 'unlock-available' },
      goals: [{ id: 'g-none', kind: 'interact', target: 'other', characterId: 'other-1', quantity: 1 }],
    });
    const readyQuest = baseQuest({
      id: 'q-ready', giver: 'other-giver', giverCharacterId: 'other-giver-1',
      delivery: 'npc', deliveryCharacterId: 'npc-1',
      completion: 'talk',
    });
    const session = new Session({
      ...campaign,
      quests: [activeGiverQuest, goalQuest, availableQuest, readyQuest],
      placements: [], questGroups: [], events: [],
    } as Campaign);

    assert.equal(session.accept('q-giver'), true);
    assert.equal(session.status('q-giver'), 'active');
    assert.equal(session.marker('npc', 'npc-1'), 'active');

    assert.equal(session.accept('q-goal'), true);
    assert.equal(session.marker('npc', 'npc-1'), 'talk', `未完成 ${kind} 目标优先于 active 任务槽`);

    session.mark('unlock-available');
    assert.equal(session.status('q-available'), 'available');
    assert.equal(session.marker('npc', 'npc-1'), 'available', 'available 任务槽优先于 talk 目标');

    assert.equal(session.accept('q-ready'), true);
    assert.equal(session.status('q-ready'), 'ready');
    assert.equal(session.marker('npc', 'npc-1'), 'ready', 'ready 任务槽优先于 available 与 talk');

    assert.equal(session.complete('q-ready'), true);
    assert.equal(session.marker('npc', 'npc-1'), 'available');
    assert.equal(session.accept('q-available'), true);
    assert.equal(session.marker('npc', 'npc-1'), 'talk');

    assert.equal(session.interact('npc', 'npc-1', 'npc-1'), true);
    assert.equal(session.marker('npc', 'npc-1'), 'active', `${kind} 目标完成后回落到 active 任务槽`);
  }
});
