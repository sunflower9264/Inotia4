import {resolveStoryScene} from '../src/domain/story-scene.ts';
import {stageSnapshot} from './helpers/story-stage.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { StoryDirector, type StoryUI } from '../src/domain/story-director.ts';
import { Session } from '../src/domain/session.ts';
import { parseCampaign, parseWorld } from '../src/application/content-validation.ts';
import { validateStoryPerformance } from '../src/application/story-performance-validation.ts';
import { cameraDuration, pendingEntranceAliases, type PerformancePlayback, type StoryPresentationPort } from '../src/domain/story-performance.ts';
import { compileScript, storyScriptActions } from './support/story-fixtures.ts';
import type { Campaign } from '../src/domain/campaign.ts';
import type { ChoiceOption } from '../src/domain/content.ts';
import type { ScriptAction } from '../src/domain/story-performance.ts';

const read = (file: string) => JSON.parse(fs.readFileSync(new URL(`../public/${file}`, import.meta.url), 'utf8'));
const campaign = parseCampaign(read('content/campaign.json')), world = parseWorld(read('content/world.json'));
const tick = () => new Promise(resolve => setImmediate(resolve));
test('black-screen and lit-map narration are marked distinctly and normal dialogue keeps its frame', () => {
  const allDialogues = Object.keys(campaign.scripts).flatMap(name => storyScriptActions(campaign, name)
    .filter(action => action.type === 'dialogue').map(action => ({ name, action })));
  const screenLines = allDialogues.filter(entry => entry.action.presentation === 'screen');
  const narrationLines = allDialogues.filter(entry => entry.action.presentation === 'narration');
  const baseScreenLines = screenLines.filter(entry => !entry.name.startsWith('event-seq-'));
  const sequelScreenLines = screenLines.filter(entry => entry.name.startsWith('event-seq-'));
  assert.equal(baseScreenLines.length, 65);
  assert.ok(sequelScreenLines.length >= 90, `续篇黑幕旁白数量不足：${sequelScreenLines.length}`);
  assert.equal(screenLines.filter(entry => entry.name === 'event-0').length, 6);
  assert.equal(screenLines.filter(entry => entry.name === 'event-2').length, 4);
  assert.ok(narrationLines.length >= 79);
  assert.equal(
    allDialogues.filter(entry => entry.action.actor === null && entry.action.speaker === '' && entry.action.presentation === undefined).length,
    0,
  );
  for (const { name, action } of [...screenLines, ...narrationLines]) {
    assert.equal(action.actor, null, `${name} 的旁白不该点角色`);
    assert.ok(!action.portrait, `${name} 的旁白不该带立绘`);
    assert.equal(action.speaker, '', `${name} 的旁白不该设说话人`);
  }
  const firstCharacterLine = storyScriptActions(campaign, 'event-0').find(action => action.type === 'dialogue' && action.actor === 'kiyan');
  assert.equal(firstCharacterLine?.type === 'dialogue' ? firstCharacterLine.presentation : undefined, undefined);
  const invalid = read('content/campaign.json');
  invalid.scripts['event-0'].nodes.flatMap((node: { presentation: { type: string; presentation?: string }[] }) => node.presentation).find((action: { type: string }) => action.type === 'dialogue').presentation = 'unknown';
  assert.throws(() => parseCampaign(invalid), /presentation/);

  const validPortrait = Object.keys(world.portraits)[0]!;
  for (const presentation of ['screen', 'narration'] as const) {
    const withActor = structuredClone(campaign) as Campaign;
    withActor.scripts.demo = compileScript('demo', [{ type: 'dialogue', speaker: '', actor: 'kiyan', portrait: null, presentation, text: '测试' }]);
    assert.throws(() => validateStoryPerformance(world, withActor), /旁白不应指定人物/);

    const withPortrait = structuredClone(campaign) as Campaign;
    withPortrait.scripts.demo = compileScript('demo', [{ type: 'dialogue', speaker: '', actor: null, portrait: validPortrait, presentation, text: '测试' }]);
    assert.throws(() => validateStoryPerformance(world, withPortrait), /旁白不应携带立绘/);

    const withEmptyPortrait = structuredClone(campaign) as Campaign;
    withEmptyPortrait.scripts.demo = compileScript('demo', [{ type: 'dialogue', speaker: '', actor: null, portrait: '', presentation, text: '测试' }]);
    assert.throws(() => validateStoryPerformance(world, withEmptyPortrait), /旁白不应携带立绘/);

    const withSpeaker = structuredClone(campaign) as Campaign;
    withSpeaker.scripts.demo = compileScript('demo', [{ type: 'dialogue', speaker: '旁白', actor: null, portrait: null, presentation, text: '测试' }]);
    assert.throws(() => validateStoryPerformance(world, withSpeaker), /旁白不应设置说话人/);

    const inChoice = structuredClone(campaign) as Campaign;
    inChoice.scripts.demo = compileScript('demo', [{
      type: 'choice',
      prompt: '测试',
      options: [{ label: '确认', value: 'yes', lines: [{ speaker: '旁白', actor: null, portrait: null, presentation, text: '测试' }] }],
    }]);
    assert.throws(() => validateStoryPerformance(world, inChoice), /旁白不应设置说话人/);
  }
});
function harness(actions: ScriptAction[], presentation: StoryPresentationPort) {
  const content: Campaign = { ...campaign, scripts: { ...campaign.scripts, demo: compileScript('demo', actions) } };
  const session = new Session(content), locks: boolean[] = [], popups: string[] = [];
  let choose: ((option: ChoiceOption) => void) | undefined;
  const ui: StoryUI = { async dialogue() {}, choice: () => new Promise(resolve => { choose = resolve; }), async questPopup(kind, quest) { popups.push(`${kind}:${quest.id}`); }, closeDialogue() {}, skipDialogue() {} };
  const director = new StoryDirector(content, session, ui, locked => locks.push(locked), presentation);
  return { director, session, locks, popups, choose: (option: ChoiceOption) => choose!(option) };
}
test('parallel actions finish before the next action; skip settles every active action and stops at a choice', async () => {
  const events: string[] = [], pending: (() => void)[] = [];
  const option = { label: '继续', value: 'go' };
  const h = harness([
    { type: 'parallel', actions: [{ type: 'camera', target: 'earl', motion: 'pan' }, { type: 'walk', target: 'player', x: 8, y: 8, speedPxPerSecond: 100 }] },
    { type: 'choice', prompt: '选择', options: [option] }, { type: 'wait', durationMs: 60 }
  ], { begin() {}, execute: (action, playback) => new Promise(resolve => {
    events.push(action.type); assert.equal(playback.skipSignal.aborted, false);
    const done = () => { events.push('done:' + action.type); resolve(); };
    pending.push(done); playback.skipSignal.addEventListener('abort', done, { once: true });
  }), async finish(completed) { assert.equal(completed, true); events.push('finish'); } });
  const run = h.director.run(() => h.director.script('demo')); await tick();
  assert.deepEqual(events, ['camera', 'walk']);
  h.director.skip(); await tick(); assert.equal(h.director.canSkip, false);
  h.director.skip(); h.choose(option); await tick();
  assert.equal(events.at(-1), 'wait'); pending.at(-1)!();
  assert.equal(await run, true); assert.equal(events.at(-1), 'finish'); assert.deepEqual(h.locks, [true, false]);
});
test('cancellation aborts a pending stage and restores presentation before releasing the input lock', async () => {
  let playback: PerformancePlayback | undefined, finish: (() => void) | undefined;
  const shutdown = new Promise<void>(resolve => { finish = resolve; });
  const h = harness([{ type: 'stage', map: 'shadow-camp', x: 120, y: 312, facing: 'south', playerVisible: true, cast: [] }], {
    begin() {}, execute: (_action, value) => new Promise((_resolve, reject) => {
      playback = value; value.signal.addEventListener('abort', () => reject(value.signal.reason), { once: true });
    }), async finish() {}, release: () => shutdown
  });
  const run = h.director.trigger({ id: 'demo-trigger', script: 'demo', map: 'shadow-camp', x: 0, y: 0, width: 10, height: 10 });
  await tick(); h.director.cancel(); await tick();
  assert.equal(playback!.signal.aborted, true); assert.equal(h.director.busy, true); assert.deepEqual(h.locks, [true]);
  finish!(); assert.equal(await run, false); assert.equal(h.session.flags.has('demo-trigger'), false); assert.deepEqual(h.locks, [true, false]);
});
test('a failed objective performance can be retried without consuming the objective', async () => {
  const quest={...campaign.quests[0],id:'fixture-objective',completion:'all' as const,
    goals:[{id:'objective',kind:'interact' as const,target:'fixture-target',quantity:1}]};
  const content:Campaign={...campaign,quests:[quest],events:[],scripts:{...campaign.scripts,
    objective:compileScript('objective',[{type:'wait',durationMs:60}])}};
  content.scripts.objective.nodes.find(node=>node.exit.type==='end')!.commands.push({type:'quest',command:{type:'fact',fact:{kind:'interact',target:'fixture-target',occurrence:{source:'fixture',sequence:1}}}});
  let fail=true;
  const session=new Session(content),ui:StoryUI={async dialogue(){},async choice(){throw new Error('unused');},async questPopup(){},closeDialogue(){},skipDialogue(){}};
  const director=new StoryDirector(content,session,ui,()=>{},{begin(){},async execute(){if(fail)throw new Error('asset failed');},async finish(){}});
  session.accept(quest.id);
  const entity={id:'fixture-entity',actor:'earl-grafton',objective:'fixture-target',afterInteractScript:'objective',x:0,y:0};
  await assert.rejects(director.interact(entity,world.actors[entity.actor]),/asset failed/);
  assert.equal(session.status(quest.id),'active');assert.equal(session.questBook.state(quest.id)!.goals.objective,0);
  assert.equal(await director.interact(entity,world.actors[entity.actor]),false);
  fail=false;assert.equal(await director.retry(),true);
  assert.equal(session.status(quest.id),'ready');assert.notEqual(session.storyWorld.entity(entity.id)?.removed,true);
});
test('the native forest event grants the assassination after Darius departs', async () => {
  let departures=0;
  const h=harness([],{begin(){},async execute(action){if(action.type==='leave'&&action.target==='darius')departures++;},async finish(){}});
  await h.director.enterRegion('event-1','shadow-camp');
  assert.equal(h.session.status('grafton-mission'),'active');assert.equal(departures,1);
});
test('native reporting defers the next main quest until the tutorial continuation', () => {
  const commands=campaign.scripts['event-6'].nodes.flatMap(node=>node.commands);
  assert.equal(commands.some(command=>command.type==='quest'&&command.command.type==='accept'),false);
  const choice=campaign.scripts['event-6'].nodes.find(node=>node.exit.type==='choice')!.exit;
  assert.ok(choice.type==='choice');assert.equal(choice.choice,'choice-10');
  const continuation=campaign.scripts['event-411'].nodes.flatMap(node=>node.commands);
  assert.ok(continuation.some(command=>command.type==='quest'&&command.command.type==='accept'&&command.command.quest==='cardinal-summons'));
  const scene1 = campaign.scripts['event-411'].nodes.find(node => node.id === 'scene-1')!;
  const scene1Stage = scene1.presentation.find(action => action.type === 'stage');
  assert.ok(scene1Stage && scene1Stage.type === 'stage');
  assert.deepEqual([scene1Stage.map, scene1Stage.x, scene1Stage.y], ['shadow-camp', 264, 344]);
  const playerWalk = scene1.presentation
    .flatMap(action => action.type === 'parallel' ? action.actions.filter(child => child.type === 'walk') : action.type === 'walk' ? [action] : [])
    .find(action => action.target === 'player');
  assert.ok(playerWalk);
  assert.deepEqual([playerWalk.x, playerWalk.y], [280, 344], '击杀伯爵交付后选现在没事了，凯恩应沿营地东侧走到 (280, 344) 而非右上角');
});
test('all authored performances and acceptance continuations resolve actors, animations, effects and walkable routes', () => {
  const maps = new Map(world.maps.map(m => [m.id, read(m.file)]));
  validateStoryPerformance(world, campaign, maps);
  const broken=structuredClone(campaign) as Campaign;
  broken.scripts.demo=compileScript('demo',[
    {type:'stage',map:'shadow-camp',x:120,y:312,facing:'south',playerVisible:true,cast:[]},
    {type:'camera',target:'missing',motion:'pan'}]);
  assert.throws(()=>validateStoryPerformance(world,broken),/人物未出场 missing/);
  broken.scripts.demo=compileScript('demo',[
    {type:'stage',map:'shadow-camp',x:120,y:312,facing:'south',playerVisible:true,cast:[]},
    {type:'walk',target:'player',x:-8,y:-8,speedPxPerSecond:100}]);
  assert.throws(()=>validateStoryPerformance(world,broken,maps),/道路不可达/);
});
test('parallel groups reject conflicting camera control and nested stage replacement', () => {
  const broken = structuredClone(campaign) as Campaign;
  broken.scripts.demo = compileScript('demo', [{ type: 'parallel', actions: [{ type: 'walk', target: 'player', x: 8, y: 8, speedPxPerSecond: 100, followCamera: true }, { type: 'camera', target: 'darius', motion: 'pan' }] }]);
  assert.throws(() => parseCampaign(broken));
  broken.scripts.demo = compileScript('demo', [{ type: 'parallel', actions: [{ type: 'parallel', actions: [{ type: 'stage', map: 'shadow-camp', x: 120, y: 312, facing: 'south', playerVisible: true, cast: [] }] }] }]);
  assert.throws(() => parseCampaign(broken));
  assert.equal(cameraDuration(24), 120); assert.equal(cameraDuration(240), 600);
});
test('performance validation matches stage ghost physics and rejects blocked terrain endpoints including retainPlayerPosition fallbacks', () => {
  const maps = new Map(world.maps.map(m => [m.id, read(m.file)])), content = structuredClone(campaign) as Campaign;
  const stage = { type: 'stage' as const, map: 'shadow-camp', x: 120, y: 312, facing: 'south' as const, playerVisible: true,
    cast: [{ id: 'soldier', actor: 'shadow-soldier', x: 184, y: 312, facing: 'west' as const, visible: true }] };
  content.scripts.demo = compileScript('demo', [stage, { type: 'walk', target: 'soldier', x: 120, y: 312, speedPxPerSecond: 133 }, { type: 'leave', target: 'soldier' }]);
  assert.doesNotThrow(() => validateStoryPerformance(world, content, maps), '受控演员与舞台运行态一致使用 ghost 地形寻路，允许同伴走入主角位置后离场');
  content.scripts.demo = compileScript('demo', [stage, { type: 'appear', target: 'soldier', x: 8, y: 8, facing: 'west' }]);
  assert.throws(() => validateStoryPerformance(world, content, maps), /人物落位被地形阻挡/);
  content.scripts.demo = compileScript('demo', [{ ...stage, x: 8, y: 8, playerVisible: false, retainPlayerPosition: true }]);
  assert.throws(() => validateStoryPerformance(world, content, maps), /人物落位被地形阻挡/);
});

test('resource validation checks every incoming cast at a branch merge and verifies story audio cues', () => {
  const content = structuredClone(campaign) as Campaign;
  const stage = { type: 'stage' as const, map: 'shadow-camp', x: 120, y: 312, facing: 'south' as const, playerVisible: true, cast: [] };
  content.scripts.demo = { entry: 'entry', nodes: [
    { id: 'entry', presentation: [stage], commands: [], exit: { type: 'branch', condition: { type: 'always', value: true }, then: { script: 'demo', node: 'with-soldier' }, otherwise: { script: 'demo', node: 'merge' } } },
    { id: 'with-soldier', presentation: [{ ...stage, cast: [{ id: 'soldier', actor: 'shadow-soldier', x: 184, y: 312, facing: 'west', visible: true }] }], commands: [], exit: { type: 'next', target: { script: 'demo', node: 'merge' } } },
    { id: 'merge', presentation: [{ type: 'face', target: 'soldier', facing: 'east' }], commands: [], exit: { type: 'end' } }
  ] };
  assert.throws(() => validateStoryPerformance(world, content), /人物未出场 soldier/);
  const audio = read('content/audio.json');
  content.scripts.demo = compileScript('demo', [{ type: 'sound', sound: 'unknown' }]);
  assert.throws(() => validateStoryPerformance(world, content, undefined, audio), /音效缺失 unknown/);
  content.scripts.demo = compileScript('demo', [{ type: 'music', sound: 'unknown' }]);
  assert.throws(() => validateStoryPerformance(world, content, undefined, audio), /音乐缺失 unknown/);
  content.scripts.demo = compileScript('demo', [{ ...stage, audio: { music: null, ambience: 'unknown' } }]);
  assert.throws(() => validateStoryPerformance(world, content, undefined, audio), /环境音缺失 unknown/);
});

test('resource validation returns a called script cast to its caller', () => {
  const content = structuredClone(campaign) as Campaign;
  content.scripts.demo = { entry: 'call', nodes: [
    { id: 'call', presentation: [], commands: [], exit: { type: 'call', target: { script: 'callee', node: 'stage' }, then: { script: 'demo', node: 'return' } } },
    { id: 'return', presentation: [{ type: 'face', target: 'soldier', facing: 'east' }], commands: [], exit: { type: 'end' } }
  ] };
  content.scripts.callee = { entry: 'stage', nodes: [
    { id: 'stage', presentation: [{ type: 'stage', map: 'shadow-camp', x: 120, y: 312, facing: 'south', playerVisible: true,
      cast: [{ id: 'soldier', actor: 'shadow-soldier', x: 184, y: 312, facing: 'west', visible: true }] }], commands: [], exit: { type: 'end' } }
  ] };
  assert.doesNotThrow(() => validateStoryPerformance(world, content));
  const stage = content.scripts.callee.nodes[0].presentation[0];
  if (stage.type === 'stage') stage.cast = [];
  assert.throws(() => validateStoryPerformance(world, content), /人物未出场 soldier/);
});


test('a concrete stage keeps its declared map while inheritPosition follows the live actor',()=>{
  const current={type:'stage' as const,map:'actual-battlefield',x:120,y:88,facing:'east' as const,playerVisible:true,
    cast:[{id:'world-elder',actor:'elder',x:60,y:40,facing:'west' as const,visible:true}]};
  const declaration={type:'stage' as const,map:'actual-battlefield',x:8,y:8,facing:'south' as const,
    playerVisible:true,retainPlayerPosition:true,cast:[
      {id:'elder',actor:'elder',x:8,y:8,facing:'south' as const,visible:true,inheritPosition:true},
      {id:'absent',actor:'absent',x:8,y:8,facing:'south' as const,visible:true,inheritPosition:true},
      {id:'arrival',actor:'guard',x:200,y:72,facing:'north' as const,visible:true},
    ]};
  const stage=resolveStoryScene(declaration,stageSnapshot(current).scene);
  assert.equal(stage.map,'actual-battlefield');
  assert.deepEqual([stage.x,stage.y,stage.facing],[120,88,'east']);
  assert.deepEqual([stage.cast[0].x,stage.cast[0].y,stage.cast[0].facing],[60,40,'west']);
  assert.equal(stage.cast[1].visible,false);
  assert.deepEqual([stage.cast[2].x,stage.cast[2].y],[200,72]);
});

test('pending entrances flatten parallels and stop at the next stage', () => {
  const actions = [
    { type: 'appear' as const, target: 'now', x: 1, y: 2, facing: 'south' as const },
    { type: 'parallel' as const, actions: [
      { type: 'appear' as const, target: 'parallel', x: 3, y: 4, facing: 'south' as const },
      { type: 'show' as const, target: 'shown' },
    ] },
    { type: 'stage' as const, map: 'next', x: 5, y: 6, facing: 'south' as const, playerVisible: true, cast: [] },
    { type: 'appear' as const, target: 'next-act', x: 7, y: 8, facing: 'south' as const },
  ];
  assert.deepEqual(pendingEntranceAliases(actions), ['now', 'parallel', 'shown']);
});

test('a leave does not cancel a later entrance in the same act', () => {
  const actions = [
    { type: 'leave' as const, target: 'reentered' },
    { type: 'appear' as const, target: 'reentered', x: 1, y: 2, facing: 'south' as const },
    { type: 'leave' as const, target: 'shown-again' },
    { type: 'parallel' as const, actions: [
      { type: 'show' as const, target: 'shown-again' },
      { type: 'leave' as const, target: 'parallel-reentered' },
      { type: 'appear' as const, target: 'parallel-reentered', x: 3, y: 4, facing: 'south' as const },
    ] },
    { type: 'appear' as const, target: 'reentered', x: 5, y: 6, facing: 'south' as const },
    { type: 'stage' as const, map: 'next', x: 7, y: 8, facing: 'south' as const, playerVisible: true, cast: [] },
    { type: 'leave' as const, target: 'next-act' },
    { type: 'appear' as const, target: 'next-act', x: 9, y: 10, facing: 'south' as const },
  ];
  assert.deepEqual(pendingEntranceAliases(actions), ['reentered', 'shown-again', 'parallel-reentered']);
});

test('a stage receives the aliases that still have an entrance before the next stage', async () => {
  const received: (readonly string[] | undefined)[] = [];
  const h = harness([
    { type: 'stage', map: 'camp', x: 8, y: 8, facing: 'south', playerVisible: true, cast: [] },
    { type: 'appear', target: 'guard', x: 16, y: 24, facing: 'south' },
    { type: 'parallel', actions: [{ type: 'appear', target: 'ally', x: 24, y: 32, facing: 'south' }] },
    { type: 'stage', map: 'camp', x: 40, y: 48, facing: 'south', playerVisible: true, cast: [] },
    { type: 'appear', target: 'later', x: 56, y: 64, facing: 'south' },
  ], {
    begin() {},
    async execute(action, _playback, pendingEntrances) {
      if (action.type === 'stage') received.push(pendingEntrances);
    },
    async finish() {},
  });
  assert.equal(await h.director.run(() => h.director.script('demo')), true);
  assert.deepEqual(received, [['guard', 'ally'], ['later']]);
});

function syntheticPerfFixture() {
  const blocked = Array<boolean>(100).fill(false);
  // Wall separating left half (cols 0-4) from right half (cols 6-9) along col 5
  for (let row = 0; row < 10; row++) blocked[row * 10 + 5] = true;
  const mapA = {
    climate: 'sheltered' as const,
    id: 'perf-a', name: 'A', width: 160, height: 160, tileSize: 16, columns: 10, rows: 10,
    blocked, ground: 'assets/maps/shadow-camp-ground.png', canopy: 'assets/maps/shadow-camp-canopy.png',
    features: [], entities: [{ id: 'ent-soldier', actor: 'shadow-soldier', characterId: 'npc-s', x: 24, y: 24 }], exits: [],
  };
  const mapB = {
    climate: 'sheltered' as const,
    id: 'perf-b', name: 'B', width: 160, height: 160, tileSize: 16, columns: 10, rows: 10,
    blocked: Array<boolean>(100).fill(false), ground: 'assets/maps/shadow-camp-ground.png', canopy: 'assets/maps/shadow-camp-canopy.png',
    features: [], entities: [], exits: [],
  };
  const synthWorld = {
    version: 1,
    maps: [
      { id: 'perf-a', name: 'A', file: 'content/maps/shadow-camp.json' },
      { id: 'perf-b', name: 'B', file: 'content/maps/shadow-hall.json' },
    ],
    actors: { kiyan: world.actors.kiyan, 'shadow-soldier': world.actors['shadow-soldier'] },
    portraits: world.portraits,
    props: [],
  };
  const maps = new Map([['perf-a', mapA], ['perf-b', mapB]]);
  const makeCampaign = (scripts: Campaign['scripts']): Campaign => ({
    version: 2,
    contentVersion: 1,
    start: { map: 'perf-a', x: 24, y: 24, actor: 'kiyan', facing: 'south', script: Object.keys(scripts)[0]! },
    scripts,
    questGroups: [],
    quests: [],
    placements: [],
    events: [],
  });
  return { synthWorld, maps, makeCampaign };
}

test('validateStoryPerformance resolves unpositioned world-bound cast members for walk pathfinding', () => {
  const { synthWorld, maps, makeCampaign } = syntheticPerfFixture();
  const stage = {
    type: 'stage' as const, map: 'perf-a', x: 24, y: 24, facing: 'south' as const, playerVisible: true,
    cast: [{
      id: 'soldier', actor: 'shadow-soldier', binding: 'world' as const, worldEntityId: 'ent-soldier',
      characterId: 'npc-s', x: 2048, y: 2048, facing: 'south' as const, visible: false, unpositioned: true,
    }],
  };
  const ok = makeCampaign({ demo: compileScript('demo', [stage, { type: 'walk', target: 'soldier', x: 56, y: 24, speedPxPerSecond: 100 }]) });
  assert.doesNotThrow(() => validateStoryPerformance(synthWorld, ok, maps));
  const blockedWalk = makeCampaign({ demo: compileScript('demo', [stage, { type: 'walk', target: 'soldier', x: 120, y: 24, speedPxPerSecond: 100 }]) });
  assert.throws(() => validateStoryPerformance(synthWorld, blockedWalk, maps), /道路不可达 soldier \(24,24\) → \(120,24\)/);
  const multiCandidateBlocked = makeCampaign({
    demo: compileScript('demo', [stage, { type: 'walk', target: 'soldier', x: 56, y: 24, speedPxPerSecond: 100 }]),
    other: {
      entry: 'p1',
      nodes: [{
        id: 'p1', presentation: [],
        commands: [{ type: 'world', command: { kind: 'place', entity: { id: 'ent-soldier', map: 'perf-a', actor: 'shadow-soldier', characterId: 'npc-s', x: 120, y: 24 } } }],
        exit: { type: 'end' },
      }],
    },
  });
  assert.throws(() => validateStoryPerformance(synthWorld, multiCandidateBlocked, maps), /道路不可达 soldier \(120,24\) → \(56,24\)/);
});

test('validateStoryPerformance clears cast and mapId after travel command or waitEncounter exit', () => {
  const { synthWorld, maps, makeCampaign } = syntheticPerfFixture();
  const stage = {
    type: 'stage' as const, map: 'perf-a', x: 24, y: 24, facing: 'south' as const, playerVisible: true,
    cast: [{ id: 'soldier', actor: 'shadow-soldier', x: 40, y: 24, facing: 'west' as const, visible: true }],
  };
  const afterTravel = makeCampaign({
    demo: {
      entry: 'n1',
      nodes: [
        {
          id: 'n1', presentation: [stage],
          commands: [{ type: 'travel', destination: { map: 'perf-b', x: 24, y: 24, facing: 'south' } }],
          exit: { type: 'next', target: { script: 'demo', node: 'n2' } },
        },
        { id: 'n2', presentation: [{ type: 'face', target: 'soldier', facing: 'east' }], commands: [], exit: { type: 'end' } },
      ],
    },
  });
  assert.throws(() => validateStoryPerformance(synthWorld, afterTravel, maps), /人物未出场 soldier/);

  const afterEncounter = makeCampaign({
    demo: {
      entry: 'n1',
      nodes: [
        {
          id: 'n1', presentation: [stage], commands: [],
          exit: {
            type: 'waitEncounter',
            encounter: { id: 'e1', map: 'perf-a', status: 'prepared', spawns: [] },
            outcomes: { won: { script: 'demo', node: 'n2' } },
          },
        },
        { id: 'n2', presentation: [{ type: 'face', target: 'soldier', facing: 'east' }], commands: [], exit: { type: 'end' } },
      ],
    },
  });
  assert.throws(() => validateStoryPerformance(synthWorld, afterEncounter, maps), /人物未出场 soldier/);

  // Re-establishing a stage on n2 passes
  afterEncounter.scripts.demo.nodes[1]!.presentation.unshift({ ...stage, map: 'perf-b' });
  assert.doesNotThrow(() => validateStoryPerformance(synthWorld, afterEncounter, maps));
});

test('validateStoryPerformance reports unreachable script nodes and validates appear bounds and scenery placement', () => {
  const { synthWorld, maps, makeCampaign } = syntheticPerfFixture();
  const withDeadNode = makeCampaign({
    demo: {
      entry: 'n1',
      nodes: [
        { id: 'n1', presentation: [], commands: [], exit: { type: 'end' } },
        { id: 'dead', presentation: [], commands: [], exit: { type: 'end' } },
      ],
    },
  });
  assert.throws(() => validateStoryPerformance(synthWorld, withDeadNode, maps), /存在不可达节点 dead/);
  const collected: string[] = [];
  validateStoryPerformance(synthWorld, withDeadNode, maps, undefined, error => collected.push(error.message));
  assert.deepEqual(collected, ['剧情 demo: 存在不可达节点 dead']);

  const stage = {
    type: 'stage' as const, map: 'perf-a', x: 24, y: 24, facing: 'south' as const, playerVisible: true,
    cast: [{ id: 'obj-1', actor: 'shadow-soldier', x: 2048, y: 2048, facing: 'south' as const, visible: false, unpositioned: true }],
  };
  const validPlace = makeCampaign({
    demo: compileScript('demo', [
      stage,
      { type: 'appear', target: 'obj-1', mode: 'reuse', x: 40, y: 40, facing: 'south', scenery: true },
    ]),
  });
  assert.doesNotThrow(() => validateStoryPerformance(synthWorld, validPlace, maps));

  const oobPlace = makeCampaign({
    demo: compileScript('demo', [
      stage,
      { type: 'appear', target: 'obj-1', mode: 'reuse', x: 200, y: 40, facing: 'south', scenery: true },
    ]),
  });
  assert.throws(() => validateStoryPerformance(synthWorld, oobPlace, maps), /人物出场坐标越界 obj-1/);
});
