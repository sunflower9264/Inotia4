import assert from 'node:assert/strict';
import test from 'node:test';
import type { StoryNode } from '../src/domain/story-graph.ts';
import { StoryWorldState, type StoryWorldCommand } from '../src/domain/story-world.ts';
import { headlessContent } from './helpers/story-playthrough.ts';

// 烽火台三层的石头：event-237 摆放 npc-134，event-238 按角色永久清场。
const BOULDER_MAP = 'beacon-hill-floor-3-d41d0a7d';
const BOULDER_ACTOR = 'story-boulder-b21df031';
const BOULDER_CHARACTER = 'npc-134';

function nodeScript(scriptId: string): StoryNode[] {
  const script = headlessContent.campaign.scripts[scriptId];
  assert.ok(script, `剧情脚本不存在：${scriptId}`);
  return script.nodes;
}

/** 节点 `commands` 里的世界命令：正常推进时由会话统一提交。 */
function committedWorldCommands(scriptId: string): StoryWorldCommand[] {
  return nodeScript(scriptId)
    .flatMap(node => node.commands ?? [])
    .filter((command): command is Extract<typeof command, { type: 'world' }> => command.type === 'world')
    .map(command => command.command);
}

/** 演出 `world-object` 动作里的世界命令：交还控制权前由演出器提交。 */
function presentationWorldCommands(scriptId: string): StoryWorldCommand[] {
  return nodeScript(scriptId)
    .flatMap(node => node.presentation ?? [])
    .filter((action): action is Extract<typeof action, { type: 'world-object' }> => action.type === 'world-object')
    .map(action => action.command);
}

const boulderPlacements = (): Extract<StoryWorldCommand, { kind: 'place' }>[] =>
  committedWorldCommands('event-237').filter(
    (command): command is Extract<StoryWorldCommand, { kind: 'place' }> => command.kind === 'place'
      && command.entity.characterId === BOULDER_CHARACTER
      && command.entity.map === BOULDER_MAP,
  );

const boulderRemoval = (): Extract<StoryWorldCommand, { kind: 'remove-character' }> => {
  const command = presentationWorldCommands('event-238').find(
    (candidate): candidate is Extract<StoryWorldCommand, { kind: 'remove-character' }> => candidate.kind === 'remove-character'
      && candidate.characterId === BOULDER_CHARACTER
      && candidate.map === BOULDER_MAP
      && candidate.all,
  );
  assert.ok(command, 'event-238 应包含对 npc-134 的永久清场');
  return command;
};

function travelTo(world: StoryWorldState, map: string): void {
  world.apply({ kind: 'travel', destination: { map, x: 280, y: 312, facing: 'south' } });
}

function placeBoulders(world: StoryWorldState): void {
  for (const command of boulderPlacements()) world.apply(command);
}

function projectedBoulderIds(world: StoryWorldState): string[] {
  return world.projectEntities(BOULDER_MAP, [])
    .filter(entity => entity.characterId === BOULDER_CHARACTER)
    .map(entity => entity.id)
    .sort();
}

test('重播更早事件的摆放不会复活后续事件已永久移除的石头', () => {
  const world = new StoryWorldState();
  travelTo(world, BOULDER_MAP);
  placeBoulders(world);

  const boulderIds = [...new Set(boulderPlacements().map(command => command.entity.id))];
  assert.ok(boulderIds.length > 0, 'event-237 应摆放石头');
  assert.deepEqual(projectedBoulderIds(world), [...boulderIds].sort(), '摆放后石头在场');

  world.apply(boulderRemoval());
  for (const id of boulderIds) assert.equal(world.entity(id)?.removed, true, `${id} 应被永久移除`);
  assert.deepEqual(projectedBoulderIds(world), [], '移除后石头不在场');

  // 重播更早的 event-237：同样的摆放命令不能覆盖更晚的移除事实。
  placeBoulders(world);

  for (const id of boulderIds) {
    assert.equal(world.entity(id)?.removed, true, `${id} 重播后仍应保持 removed`);
    assert.equal(world.isPlaced(id, BOULDER_MAP), false, `${id} 重播后不能重新成为有效摆放`);
  }
  assert.deepEqual(projectedBoulderIds(world), [], '重播后石头仍不在场');
  assert.equal(world.actorVisible(BOULDER_MAP, BOULDER_ACTOR, BOULDER_CHARACTER), false,
    '重播不能清掉永久清场留下的角色缺席');
});

test('永久移除之后，更晚事件用新摆放重新放置同一角色仍然生效', () => {
  const world = new StoryWorldState();
  travelTo(world, BOULDER_MAP);
  placeBoulders(world);
  world.apply(boulderRemoval());

  world.apply({
    kind: 'place',
    scope: 'visit',
    entity: {
      id: 'story-object-later-1',
      map: BOULDER_MAP,
      actor: BOULDER_ACTOR,
      characterId: BOULDER_CHARACTER,
      authority: 'story',
      x: 400,
      y: 400,
      visible: true,
    },
  });

  assert.equal(world.isPlaced('story-object-later-1', BOULDER_MAP), true, '新摆放必须继续生效');
  assert.equal(world.actorVisible(BOULDER_MAP, BOULDER_ACTOR, BOULDER_CHARACTER), true,
    '新摆放应恢复角色在场');
  assert.ok(projectedBoulderIds(world).includes('story-object-later-1'));
});

test('同一标识在新位置重新摆放属于新事实，不被旧移除挡住', () => {
  const world = new StoryWorldState();
  travelTo(world, BOULDER_MAP);
  const original = boulderPlacements()[0]!;
  world.apply(original);
  world.apply(boulderRemoval());
  assert.equal(world.isPlaced(original.entity.id, BOULDER_MAP), false);

  world.apply({ ...original, entity: { ...original.entity, x: original.entity.x + 8 } });

  assert.equal(world.isPlaced(original.entity.id, BOULDER_MAP), true, '换了位置的摆放是新事实');
  assert.equal(world.entity(original.entity.id)?.removed, false);
});

test('离开再回到同一张图，重播旧摆放仍不能复活永久移除的物件', () => {
  const world = new StoryWorldState();
  travelTo(world, BOULDER_MAP);
  placeBoulders(world);
  world.apply(boulderRemoval());

  travelTo(world, 'shadow-camp');
  travelTo(world, BOULDER_MAP);
  placeBoulders(world);

  assert.equal(world.actorVisible(BOULDER_MAP, BOULDER_ACTOR, BOULDER_CHARACTER), false,
    '换图后重播旧摆放仍要保留永久清场');
  assert.deepEqual(projectedBoulderIds(world), [], '换图返回后石头仍不在场');
});

test('重播更早事件的 show 不能复活永久移除的实体', () => {
  const world = new StoryWorldState();
  travelTo(world, BOULDER_MAP);
  const placement = boulderPlacements()[0]!;
  world.apply(placement);
  world.apply(boulderRemoval());
  assert.equal(world.isPlaced(placement.entity.id, BOULDER_MAP), false);

  world.apply({ kind: 'show', id: placement.entity.id });

  assert.equal(world.entity(placement.entity.id)?.removed, true, '重播 show 不能把实体设回可见');
  assert.equal(world.isPlaced(placement.entity.id, BOULDER_MAP), false);
  assert.equal(world.visible(placement.entity.id), false);
});

test('重播更早事件的 show 不能复活按标识移除的实体', () => {
  const world = new StoryWorldState();
  travelTo(world, BOULDER_MAP);
  const placement = boulderPlacements()[0]!;
  world.apply(placement);
  world.apply({ kind: 'remove', id: placement.entity.id });
  assert.equal(world.isPlaced(placement.entity.id, BOULDER_MAP), false);

  world.apply({ kind: 'show', id: placement.entity.id });

  assert.equal(world.entity(placement.entity.id)?.removed, true);
  assert.equal(world.isPlaced(placement.entity.id, BOULDER_MAP), false);
});

test('重播更早事件的 actor-visibility 不能清掉永久清场', () => {
  const world = new StoryWorldState();
  travelTo(world, BOULDER_MAP);
  placeBoulders(world);
  world.apply(boulderRemoval());
  assert.equal(world.actorVisible(BOULDER_MAP, BOULDER_ACTOR, BOULDER_CHARACTER), false);

  world.apply({
    kind: 'actor-visibility',
    map: BOULDER_MAP,
    actor: BOULDER_ACTOR,
    characterId: BOULDER_CHARACTER,
    visible: true,
  });

  assert.equal(world.actorVisible(BOULDER_MAP, BOULDER_ACTOR, BOULDER_CHARACTER), false,
    '重播 actor-visibility 不能清掉永久清场留下的缺席标记');
  assert.deepEqual(projectedBoulderIds(world), [], '角色缺席时石头仍不在场');
});

test('永久移除之后，更晚事件的新摆放仍能让角色重新可见', () => {
  const world = new StoryWorldState();
  travelTo(world, BOULDER_MAP);
  placeBoulders(world);
  world.apply(boulderRemoval());

  world.apply({
    kind: 'place',
    scope: 'visit',
    entity: {
      id: 'story-object-later-2',
      map: BOULDER_MAP,
      actor: BOULDER_ACTOR,
      characterId: BOULDER_CHARACTER,
      authority: 'story',
      x: 400,
      y: 400,
      visible: true,
    },
  });

  assert.equal(world.actorVisible(BOULDER_MAP, BOULDER_ACTOR, BOULDER_CHARACTER), true);
  world.apply({ kind: 'show', id: 'story-object-later-2' });
  assert.equal(world.isPlaced('story-object-later-2', BOULDER_MAP), true, '新摆放之后的 show 照常生效');
});

test('重播更早事件的 hide 不能清掉永久移除状态，随后的 show 仍被拦住', () => {
  const world = new StoryWorldState();
  travelTo(world, BOULDER_MAP);
  const placement = boulderPlacements()[0]!;
  world.apply(placement);
  world.apply({ kind: 'remove', id: placement.entity.id });

  world.apply({ kind: 'hide', id: placement.entity.id });

  assert.equal(world.entity(placement.entity.id)?.removed, true, 'hide 只改可见性，不能把永久移除设回未移除');
  world.apply({ kind: 'show', id: placement.entity.id });
  assert.equal(world.entity(placement.entity.id)?.removed, true, '重播 show 仍应被永久移除墓碑拦住');
  assert.equal(world.isPlaced(placement.entity.id, BOULDER_MAP), false);
});

test('临时离场（all:false）之后的 show 仍然照常生效', () => {
  const world = new StoryWorldState();
  travelTo(world, BOULDER_MAP);
  const placement = boulderPlacements()[0]!;
  world.apply(placement);
  world.apply({ kind: 'remove-character', characterId: BOULDER_CHARACTER, map: BOULDER_MAP, all: false });
  assert.equal(world.isPlaced(placement.entity.id, BOULDER_MAP), false);

  world.apply({ kind: 'show', id: placement.entity.id });

  assert.equal(world.isPlaced(placement.entity.id, BOULDER_MAP), true, '临时离场不是永久事实，show 仍可恢复');
});
