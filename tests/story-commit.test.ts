import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stageSnapshot } from './helpers/story-stage.ts';
import { headlessContent } from './helpers/story-playthrough.ts';
import { newStorySession } from '../src/domain/story-class.ts';
import { storyCommitCommands } from '../src/domain/story-commit.ts';
import { StoryWorldState, type StoryWorldSnapshot } from '../src/domain/story-world.ts';
import type { StoryNodeCommit, StoryRuntimeSnapshot } from '../src/domain/story-runtime.ts';
import type { StoryCommand, StoryScript } from '../src/domain/story-graph.ts';
import { applyStorySceneAction, resolveStoryScene } from '../src/domain/story-scene.ts';
import { validateStoryStageSnapshot, type StoryStage } from '../src/domain/story-performance.ts';

const runtime: StoryRuntimeSnapshot = { version: 2, sequence: 0, runs: [], completedEvents: [],
  handledOccurrences: [], encounterResults: [], pendingOccurrences: [], occurrenceSequences: [] };
const ENTITY = { id: 'quest-npc-located-npc-121', map: 'castle02', actor: 'barricade-307ed4dd',
  characterId: 'npc-121', x: 568, y: 216, facing: 'south' as const, visible: true };

function world(snapshot: Partial<StoryWorldSnapshot> = {}): StoryWorldState {
  const state = new StoryWorldState();
  state.restoreState({ entities: [ENTITY], exits: [], flags: [], choices: [], encounters: [], mapVisit: 0, ...snapshot });
  return state;
}
function commit(commands: StoryNodeCommit['commands'] = [], stage?: StoryNodeCommit['stage']): StoryNodeCommit {
  return { commands, checkpoint: runtime, node: { script: 'event-57', node: 'done' }, runId: 'run', stage };
}
const placesOf = (commands: readonly StoryCommand[], id = ENTITY.id): number =>
  commands.filter(command => command.type === 'world' && command.command.kind === 'place'
    && command.command.entity.id === id).length;

test('stage cast with a party member does not emit permanent remove-character tombstones', () => {
  const stage = stageSnapshot({type:'stage',map:ENTITY.map,x:1,y:2,facing:'south',playerVisible:true,
    cast:[{id:'olaf',actor:'olaf',characterId:'npc-249',memberId:'story-mercenary-olaf',x:1,y:2,facing:'south',visible:true}]});
  const state = world();
  const commands = storyCommitCommands(commit([], stage), state, []);
  assert.equal(commands.some(command => command.type === 'world' && command.command.kind === 'remove-character'), false,
    '在队伙伴不再写入永久 remove-character 墓碑');
  for (const command of commands) if (command.type === 'world') state.apply(command.command);
  assert.equal(state.flagIds.size, 0, 'StoryWorldState.flags 保持零墓碑');
});

test('回到兽人部落交接后，离队的奥尔夫留在长老屋且不残留缺席墓碑', () => {
  const { scripts, placements }: { scripts: Record<string, StoryScript>; placements: { id: string; map: string; characterId?: string; authority?: string }[] } = JSON.parse(readFileSync(new URL('../public/content/campaign.json', import.meta.url), 'utf8'));
  const handoff = scripts['event-113'].nodes.find(node => node.id === 'scene-2')!;
  const declaration = handoff.presentation.find(action => action.type === 'stage')!;
  let stage = resolveStoryScene(declaration, {
    map: declaration.map,
    actors: [
      { id: 'player', ref: { source: 'party', memberId: 'player' }, actor: 'kiyan', x: declaration.x, y: declaration.y, facing: declaration.facing, visible: true },
      { id: 'member:story-mercenary-olaf', ref: { source: 'party', memberId: 'story-mercenary-olaf' }, actor: 'mercenary-olaf', x: 216, y: 184, facing: 'south', visible: true },
      { id: 'entity:story-npc-249', ref: { source: 'world', map: declaration.map, entityId: 'story-npc-249' }, authority: 'registered', actor: 'story-olaf-d48a31ff', characterId: 'npc-249', x: 216, y: 184, facing: 'south', visible: true },
    ],
  });
  for (const action of handoff.presentation) {
    if (action.type === 'stage' || action.type === 'dialogue' || action.type === 'choice' || action.type === 'quest-popup') continue;
    stage = applyStorySceneAction(stage, action);
  }
  assert.equal(stage.cast.find(member => member.memberId === 'story-mercenary-olaf')?.characterId, 'npc-249');
  validateStoryStageSnapshot(stage);
  const state = world();
  const commands = storyCommitCommands(commit(handoff.commands, stage), state, []);
  assert.equal(commands.some(command => command.type === 'world' && command.command.kind === 'remove-character'
    && command.command.characterId === 'npc-249'), false, '离队节点不清理奥尔夫的地图副本');
  for (const command of commands) if (command.type === 'world') state.apply(command.command);
  assert.equal(state.actorVisible(declaration.map, 'story-olaf-d48a31ff', 'npc-249'), true);
  assert.ok(placements.some(p => p.id === 'story-npc-249' && p.map === declaration.map && p.characterId === 'npc-249' && p.authority === 'registered'),
    '长老屋奥尔夫由声明式 campaign.placements 承接');
});

test('所有含队伍成员 cast 的演出收尾均不写入 remove-character 永久墓碑', () => {
  const { scripts }: { scripts: Record<string, StoryScript> } = JSON.parse(readFileSync(new URL('../public/content/campaign.json', import.meta.url), 'utf8'));
  let checked = 0;
  for (const [name, script] of Object.entries(scripts)) {
    for (const node of script.nodes) {
      const declaration = node.presentation.find(action => action.type === 'stage'
        && action.cast.some(member => member.memberId && member.characterId)) as StoryStage | undefined;
      if (!declaration) continue;
      checked++;
      const stage = resolveStoryScene(declaration, {
        map: declaration.map,
        actors: [
          { id: 'player', ref: { source: 'party', memberId: 'player' }, actor: 'kiyan', x: declaration.x, y: declaration.y, facing: declaration.facing, visible: true },
          { id: 'member:story-mercenary-olaf', ref: { source: 'party', memberId: 'story-mercenary-olaf' }, actor: 'mercenary-olaf',
            x: declaration.x, y: declaration.y, facing: 'south', visible: true },
        ],
      });
      const commands = storyCommitCommands(commit(node.commands, stage), world(), []);
      assert.equal(
        commands.some(command => command.type === 'world' && command.command.kind === 'remove-character'
          && command.command.characterId === 'npc-249'),
        false,
        `${name} 不应写入命令式 remove-character 墓碑`,
      );
    }
  }
  assert.ok(checked >= 22, '应覆盖全战役所有含队伍成员 cast 的演出节点');
});

test('在队剧情伙伴通过 Session.isActorVisible 声明式隐藏同名地图 NPC，离队后零墓碑恢复显示', () => {
  const { campaign, world: worldIndex, items, battle, stats, storyClasses, companions } = headlessContent;
  const session = newStorySession(
    campaign,
    worldIndex.actors[campaign.start.actor],
    storyClasses.classes[0]!,
    items,
    stats,
    battle,
    companions,
  );
  const map = 'steel-orc-elder-s-house-8c51a1ae';
  const olafRegistered = { id: 'story-npc-249', actor: 'story-olaf-d48a31ff', characterId: 'npc-249', authority: 'registered' as const };
  const olafStory = { id: 'story-character-npc-249', actor: 'story-olaf-d48a31ff', characterId: 'npc-249', authority: 'story' as const };
  const olafStatic = { id: 'static-npc-249', actor: 'story-olaf-d48a31ff', characterId: 'npc-249', authority: 'static' as const };
  const olafDirectActor = { id: 'direct-olaf', actor: 'mercenary-olaf', authority: 'static' as const };
  const bystander = { id: 'elder', actor: 'orc-elder', characterId: 'npc-999', authority: 'static' as const };

  assert.equal(session.isActorVisible(map, olafRegistered), true, '入队前地图 NPC 可见');
  assert.equal(session.isActorVisible(map, olafStory), true);
  assert.equal(session.isActorVisible(map, olafStatic), true);
  assert.equal(session.isActorVisible(map, olafDirectActor), true);
  assert.equal(session.isActorVisible(map, bystander), true);

  session.applyStoryCommands([{ type: 'party-join', companion: 'mercenary-olaf' }]);
  assert.ok(session.party?.get('story-mercenary-olaf'), '奥尔夫应已入队');
  assert.equal(session.isActorVisible(map, olafRegistered), false, '在队期间隐藏 registered 副本');
  assert.equal(session.isActorVisible(map, olafStory), false, '在队期间隐藏 story 副本');
  assert.equal(session.isActorVisible(map, olafStatic), false, '在队期间隐藏 static 副本');
  assert.equal(session.isActorVisible(map, olafDirectActor), false, '在队期间隐藏同 actor 副本');
  assert.equal(session.isActorVisible(map, bystander), true, '不影响无关 NPC');
  assert.equal(
    [...session.storyWorld.flagIds].some(flag => flag.includes('absent-actor') || flag.includes('permanently-cleared')),
    false,
    '声明式隐藏不得向 StoryWorldState.flags 写入任何墓碑',
  );

  session.applyStoryCommands([{ type: 'party-leave', companion: 'mercenary-olaf' }]);
  assert.equal(session.party?.get('story-mercenary-olaf'), undefined, '奥尔夫应已离队');
  assert.equal(session.isActorVisible(map, olafRegistered), true, '离队后地图 NPC 干净恢复显示');
  assert.equal(session.isActorVisible(map, olafStory), true);
  assert.equal(session.isActorVisible(map, olafStatic), true);
  assert.equal(session.isActorVisible(map, olafDirectActor), true);
  assert.equal(
    [...session.storyWorld.flagIds].some(flag => flag.includes('absent-actor') || flag.includes('permanently-cleared')),
    false,
    '离队后 StoryWorldState.flags 依然零墓碑',
  );
});

test('implicit stage bindings do not revive an entity the script removed', () => {
  const state = world();
  state.apply({ kind: 'remove', id: ENTITY.id });
  assert.equal(state.entity(ENTITY.id)!.removed, true);
  const commands = storyCommitCommands(commit(), state, [ENTITY]);
  assert.equal(placesOf(commands), 0, '已移除的角色不再被隐式绑定写回');
  for (const command of commands) if (command.type === 'world') state.apply(command.command);
  assert.equal(state.entity(ENTITY.id)!.removed, true, '提交后仍保持移除');
});

test('implicit stage bindings still place actors that are only hidden or moved', () => {
  const state = world();
  state.apply({ kind: 'hide', id: ENTITY.id });
  const commands = storyCommitCommands(commit(), state, [{ ...ENTITY, x: 600, y: 240 }]);
  assert.equal(placesOf(commands), 1, '只是隐藏或换位的角色照常写回');
  for (const command of commands) if (command.type === 'world') state.apply(command.command);
  assert.equal(state.entity(ENTITY.id)!.x, 600);
  assert.equal(state.entity(ENTITY.id)!.visible, true);
});

test('bindings still skip entities registered on another map', () => {
  const state = world();
  state.apply({ kind: 'place', entity: { ...ENTITY, map: 'castle01' } });
  const commands = storyCommitCommands(commit(), state, [ENTITY]);
  assert.equal(placesOf(commands), 0, '跨图实体不参与本图绑定');
  assert.equal(state.entity(ENTITY.id)!.map, 'castle01');
});

const caveStage = (x: number, y: number, facing: 'south' | 'east' = 'south'): NonNullable<StoryNodeCommit['stage']> => stageSnapshot({
  type: 'stage', map: 'silent-cave-depths', x, y, facing, playerVisible: true,
  retainPlayerPosition: true, cast: []
});
const committedRun = (stage: StoryNodeCommit['stage']): StoryRuntimeSnapshot => ({
  ...runtime, runs: [{ id: 'run', script: 'event-4', occurrence: 'event-4', cursor: { script: 'event-4', node: 'scene-1' },
    status: 'completed', stage }]
});
const atEntrance = () => world({ location: { map: 'silent-cave-depths', x: 40, y: 168, facing: 'east' } });

test('retained player position still writes back where the performance walks him', () => {
  const performed = caveStage(104, 184, 'east');
  const node: StoryNodeCommit = { commands: [], checkpoint: committedRun(performed), node: { script: 'event-4', node: 'scene-1' }, runId: 'run', stage: performed };
  const commands = storyCommitCommands(node, atEntrance(), []);
  const travel = commands.find(command => command.type === 'travel');
  assert.deepEqual(travel && travel.type === 'travel' && travel.destination,
    { map: 'silent-cave-depths', x: 104, y: 184, facing: 'east' },
    '事件 4 的凯恩从洞口走进来后，战斗应当从他停下的位置开始');
});

test('retained player position without a performance frame is not treated as a move', () => {
  const anchor = caveStage(200, 184);
  const node: StoryNodeCommit = { commands: [], checkpoint: committedRun(anchor), node: { script: 'event-4', node: 'scene-1' }, runId: 'run', stage: undefined };
  const commands = storyCommitCommands(node, atEntrance(), []);
  assert.equal(commands.some(command => command.type === 'travel'), false,
    '无表现层时只能拿到脚本兜底锚点，不能把主角传送过去');
});

test('a retained stage that leaves the player standing still does not submit a move', () => {
  const performed = caveStage(40, 168, 'east');
  const node: StoryNodeCommit = { commands: [], checkpoint: committedRun(performed), node: { script: 'event-4', node: 'scene-1' }, runId: 'run', stage: performed };
  const commands = storyCommitCommands(node, atEntrance(), []);
  assert.equal(commands.some(command => command.type === 'travel'), false);
});

test('a retained stage played from another map travels the formal world to the stage map', () => {
  const performed = caveStage(200, 184, 'east');
  const node: StoryNodeCommit = { commands: [], checkpoint: committedRun(performed), node: { script: 'event-4', node: 'scene-1' }, runId: 'run', stage: performed };
  const fromCamp = world({ location: { map: 'shadow-camp', x: 264, y: 344, facing: 'south' } });
  const commands = storyCommitCommands(node, fromCamp, []);
  const travel = commands.find(command => command.type === 'travel');
  assert.deepEqual(travel && travel.type === 'travel' && travel.destination,
    { map: 'silent-cave-depths', x: 200, y: 184, facing: 'east' },
    '跨图触发保留主角位演出后，正式世界应落到该舞台声明的具体地图');
});

test('an explicit reuse replaces the old world binding without duplicating its static instance',()=>{
  const state=world();
  const destination={...ENTITY,id:'new-binding',x:300};
  const performed=stageSnapshot({type:'stage',map:ENTITY.map,x:1,y:2,facing:'south',playerVisible:true,cast:[]});
  performed.scene.actors.push({id:`entity:${ENTITY.id}`,ref:{source:'world',map:ENTITY.map,entityId:destination.id},authority:'story',actor:ENTITY.actor,
    characterId:ENTITY.characterId,x:300,y:ENTITY.y,facing:'south',visible:true});
  const commands=storyCommitCommands(commit([{type:'world',command:{kind:'place',entity:destination}}],performed),state,[]);
  assert.deepEqual(commands.slice(0,2),[
    {type:'world',command:{kind:'remove',id:ENTITY.id}},
    {type:'world',command:{kind:'place',entity:destination}}
  ]);
  for(const command of commands)if(command.type==='world')state.apply(command.command);
  assert.equal(state.entity(ENTITY.id)?.removed,true);
  const projected=state.projectEntities(ENTITY.map,[ENTITY]);
  assert.deepEqual(projected.map(entity=>entity.id),[destination.id]);
});

test('explicit create and a re-registered actor on another map preserve unrelated old instances',()=>{
  for(const [canonical,map] of [[`story:new`,ENTITY.map],[`entity:${ENTITY.id}`,'other-map']]){
    const state=world();
    state.apply({kind:'place',entity:{...ENTITY,map}});
    const destination={...ENTITY,id:'new-binding'};
    const performed=stageSnapshot({type:'stage',map:ENTITY.map,x:1,y:2,facing:'south',playerVisible:true,cast:[]});
    performed.scene.actors.push({id:canonical,ref:{source:'world',map:ENTITY.map,entityId:destination.id},authority:'story',actor:ENTITY.actor,
      x:ENTITY.x,y:ENTITY.y,facing:'south',visible:true});
    const commands=storyCommitCommands(commit([{type:'world',command:{kind:'place',entity:destination}}],performed),state,[]);
    assert.equal(commands.some(command=>command.type==='world'&&command.command.kind==='remove'),false);
    for(const command of commands)if(command.type==='world')state.apply(command.command);
    assert.equal(state.entity(ENTITY.id)?.removed,false);
  }
});

test('commits each world instance at its performed final position without mutating source commands', () => {
  const first = { ...ENTITY, id: 'world-instance-a', x: 488, y: 328, facing: 'east' as const, visible: true };
  const second = { ...ENTITY, id: 'world-instance-b', x: 168, y: 296, facing: 'west' as const, visible: false };
  const stage = stageSnapshot({ type: 'stage', map: ENTITY.map, x: 1, y: 2, facing: 'south', playerVisible: true, cast: [] });
  for (const final of [first, second]) {
    stage.scene.actors.push({ ...final, id: `entity:${final.id}`, ref: { source: 'world', map: ENTITY.map, entityId: final.id }, authority: 'story' });
  }
  const source: StoryCommand[] = [
    { type: 'world', command: { kind: 'place', scope: 'visit', entity: { ...ENTITY, id: first.id, x: 100, y: 100 } } },
    { type: 'world', command: { kind: 'place', scope: 'visit', entity: { ...ENTITY, id: second.id, x: 120, y: 120 } } },
  ];
  const state = world({ entities: [], location: { map: ENTITY.map, x: 1, y: 2, facing: 'south' } });
  const commands = storyCommitCommands(commit(source, stage), state, [first, second]);
  for (const command of commands) if (command.type === 'world') state.apply(command.command);
  for (const [final, expected] of [[first, [488, 328]], [second, [168, 296]]] as const) {
    const placed = state.entity(final.id)!;
    assert.deepEqual([placed.x, placed.y], expected, `${final.id} 应按演出最终站位提交`);
    assert.equal(placed.facing, final.facing);
    assert.equal(placed.visible, final.visible);
    assert.equal(placed.mapVisit, state.visit, '原 place 的 visit 生命周期必须保留');
  }
  assert.deepEqual(source, [
    { type: 'world', command: { kind: 'place', scope: 'visit', entity: { ...ENTITY, id: first.id, x: 100, y: 100 } } },
    { type: 'world', command: { kind: 'place', scope: 'visit', entity: { ...ENTITY, id: second.id, x: 120, y: 120 } } },
  ], '提交投影不能改写源内容');
});

test('final pose merging preserves the order of subsequent removal and cross-map registration', () => {
  for (const ending of ['remove', 'migrate'] as const) {
    const state = world();
    const final = { ...ENTITY, x: 600, y: 240, facing: 'east' as const, visible: false };
    const stage = stageSnapshot({ type: 'stage', map: ENTITY.map, x: 1, y: 2, facing: 'south', playerVisible: true, cast: [] });
    stage.scene.actors.push({ ...final, id: `entity:${ENTITY.id}`, ref: { source: 'world', map: ENTITY.map, entityId: ENTITY.id }, authority: 'story' });
    const terminal: StoryCommand = ending === 'remove'
      ? { type: 'world', command: { kind: 'remove', id: ENTITY.id } }
      : { type: 'world', command: { kind: 'place', entity: { ...ENTITY, map: 'castle01', x: 80 } } };
    const source: StoryCommand[] = [
      { type: 'world', command: { kind: 'place', scope: 'visit', entity: ENTITY } },
      { type: 'world', command: { kind: 'place', scope: 'visit', entity: { ...ENTITY, x: 580 } } }, terminal,
    ];
    const commands = storyCommitCommands(commit(source, stage), state, [final]);
    assert.deepEqual(commands.at(-1), terminal, '后续显式删除或跨图注册保持原义');
    assert.deepEqual(commands[1], source[0], '只合并本图最后一次落位');
    assert.deepEqual(commands[2], { type: 'world', command: { kind: 'place', scope: 'visit', entity: final } });
    for (const command of commands) if (command.type === 'world') state.apply(command.command);
    assert.equal(state.entity(ENTITY.id)!.removed, ending === 'remove');
    if (ending === 'migrate') {
      assert.equal(state.entity(ENTITY.id)!.map, 'castle01');
      assert.equal(state.entity(ENTITY.id)!.x, 80);
    }
  }
});
