import assert from 'node:assert/strict';
import test from 'node:test';
import type { BattleCatalog } from '../src/domain/battle.ts';
import { BattleCharacter } from '../src/domain/character-stats.ts';
import type { EntityPlacement } from '../src/domain/content.ts';
import type { SceneActorState } from '../src/domain/scene-snapshot.ts';
import { prepareSceneVisit } from '../src/domain/scene-visit.ts';
import { Session } from '../src/domain/session.ts';
import { isWorldEntityVisible } from '../src/domain/world-entity-visibility.ts';
import { createFakePhaserScene, installPhaserStubHooks } from './support/world-combat-fixture.ts';
import {
  loadRealItems as realItems,
  makeTestActor as makeActor,
  makeTestCampaign as makeCampaign,
  makeTestCharacter as makeCharacter,
  makeTestDrops as makeDrops,
  makeTestItemCatalog as makeItemCatalog,
  makeTestMap as makeMap,
  makeTestSprings as makeSprings,
  makeTestStats as makeStats,
  makeTestWorldIndex as makeWorldIndex,
} from './support/world-entity-fixtures.ts';
import { buildTestWorldScene, loadWorldSceneClass } from './support/world-scene-fixture.ts';

const WorldScene = await loadWorldSceneClass();
const phaserHook = installPhaserStubHooks();
const { WorldCombatSnapshotCoordinator } = await import('../src/scenes/world-combat-snapshot.ts');
phaserHook.deregister();

test('isWorldEntityVisible enforces actor rules, entity condition, chest fade/open state, and pulled legendary swords', () => {
  const chestActor = makeActor('chest', { chest: 'ordinary' });
  const swordActor = makeActor('sword', { service: 'legendary-sword' });
  const npcActor = makeActor('npc');
  const campaign = makeCampaign({
    entityRules: [
      { id: 'rule-npc', map: 'arena', actor: 'npc', characterId: 'npc-1', condition: { type: 'flag', flag: 'show-npc', value: true } },
    ],
  });
  const items = realItems();
  const stats = makeStats();
  const hero = new BattleCharacter('vanguard', stats, items);
  const session = new Session(campaign, undefined, { classId: 'vanguard', appearance: makeActor('hero') }, items, hero, undefined, stats);
  session.enterMap('arena');

  const npcEntity: EntityPlacement = { id: 'static-npc', actor: 'npc', characterId: 'npc-1', authority: 'static', x: 32, y: 32 };
  assert.equal(isWorldEntityVisible(session, { mapId: 'arena', entity: npcEntity, actor: npcActor }), false);
  session.mark('show-npc');
  assert.equal(isWorldEntityVisible(session, { mapId: 'arena', entity: npcEntity, actor: npcActor }), true);

  const condEntity: EntityPlacement = {
    id: 'cond-npc',
    actor: 'npc',
    authority: 'story',
    x: 64,
    y: 32,
    condition: { type: 'money', atLeast: 50 },
  };
  assert.equal(isWorldEntityVisible(session, { mapId: 'arena', entity: condEntity, actor: npcActor }), false);
  assert.equal(isWorldEntityVisible(session, { entity: condEntity, actor: npcActor }), false, '无 mapId 时仍检查实体条件');
  session.gainMoney(50);
  assert.equal(isWorldEntityVisible(session, { mapId: 'arena', entity: condEntity, actor: npcActor }), true);
  assert.equal(isWorldEntityVisible(session, { entity: condEntity, actor: npcActor }), true);

  const chestEntity: EntityPlacement = { id: 'chest-1', actor: 'chest', authority: 'static', x: 96, y: 32 };
  assert.equal(isWorldEntityVisible(session, { mapId: 'arena', entity: chestEntity, actor: chestActor }), true);
  assert.equal(
    session.openChest({
      map: makeMap('arena'),
      entity: 'chest-1',
      kind: 'ordinary',
      position: { x: 96, y: 32 },
      catalog: makeDrops(),
      stats,
      landing: () => ({ x: 96, y: 32 }),
    }),
    true,
  );
  assert.equal(isWorldEntityVisible(session, { mapId: 'arena', entity: chestEntity, actor: chestActor }), false);
  assert.equal(isWorldEntityVisible(session, { mapId: 'arena', entity: chestEntity, actor: chestActor, isFadingOut: true }), true);

  const swordEntity: EntityPlacement = { id: 'ancient-sword-1', actor: 'sword', authority: 'static', x: 128, y: 32 };
  assert.equal(isWorldEntityVisible(session, { mapId: 'arena', entity: swordEntity, actor: swordActor }), true);
  session.legendaryWeapons.markPulled('arena', 'ancient-sword-1');
  assert.equal(isWorldEntityVisible(session, { mapId: 'arena', entity: swordEntity, actor: swordActor }), false);
  assert.equal(isWorldEntityVisible(session, { mapId: 'other', entity: swordEntity, actor: swordActor }), true);
});

test('prepareSceneVisit keeps a pulled legendary sword hidden when preparing a scene', () => {
  const swordActor = makeActor('ancient-sword', { service: 'legendary-sword' });
  const campaign = makeCampaign();
  const session = new Session(campaign, undefined, undefined, makeItemCatalog());
  const arena = makeMap('arena', {
    entities: [{ id: 'sword-1', actor: 'ancient-sword', x: 128, y: 128 }],
  });
  const world = makeWorldIndex(['arena'], {
    hero: makeActor('hero'),
    'ancient-sword': swordActor,
    'spring-empty': makeActor('spring-empty'),
  });
  const player: SceneActorState = {
    id: 'player',
    ref: { source: 'party', memberId: 'player' },
    actor: 'hero',
    x: 32,
    y: 32,
    facing: 'south',
    visible: true,
  };
  const battleCatalog = { enemies: [] } as unknown as BattleCatalog;

  const before = prepareSceneVisit(
    { session, campaign, world, battleCatalog, drops: makeDrops(), springs: makeSprings() },
    arena,
    player,
    () => 0.99,
  );
  assert.equal(before.actors.find(actor => actor.id === 'entity:sword-1')?.visible, true);

  session.legendaryWeapons.markPulled('arena', 'sword-1');
  const after = prepareSceneVisit(
    { session, campaign, world, battleCatalog, drops: makeDrops(), springs: makeSprings() },
    arena,
    player,
    () => 0.99,
  );
  assert.equal(after.actors.find(actor => actor.id === 'entity:sword-1')?.visible, false, '已拔古剑在剧情预备地图中必须保持隐藏');
});

test('refreshStateSignature and refreshState react to bag item and money changes without missing a refresh', () => {
  const campaign = makeCampaign();
  const session = new Session(campaign, undefined, undefined, makeItemCatalog(['quest-gem']));
  const itemEntity: EntityPlacement = {
    id: 'item-npc',
    actor: 'npc',
    authority: 'story',
    x: 64,
    y: 64,
    condition: { type: 'item', item: 'quest-gem', atLeast: 1 },
  };
  const moneyEntity: EntityPlacement = {
    id: 'money-npc',
    actor: 'npc',
    authority: 'story',
    x: 96,
    y: 64,
    condition: { type: 'money', atLeast: 100 },
  };
  const itemChar = makeCharacter(itemEntity);
  const moneyChar = makeCharacter(moneyEntity);
  const scene = buildTestWorldScene(WorldScene, {
    map: makeMap('arena'),
    characters: [itemChar, moneyChar],
    player: { entity: { id: 'player' }, container: { x: 16, y: 16, active: true } },
    app: {
      session,
      campaign,
      storyInterface: { assets: {} },
      director: {},
      world: { actors: { npc: makeActor('npc') } },
      ui: {},
    },
    movement: { setEnabled() {}, remove() {}, placeAll() {}, register() {} },
    sceneOverrides: { refreshLoadout() {}, noticeQuestChanges() {}, syncHud() {}, syncControlledCharacter() {} },
  });

  scene.refreshState();
  const initialSig = scene.refreshStateSignature();
  assert.equal(itemChar.container.visible, false);
  assert.equal(moneyChar.container.visible, false);

  session.bag.add('quest-gem', 1);
  assert.notEqual(scene.refreshStateSignature(), initialSig, '背包变化必须推进刷新签名');
  scene.refreshState();
  assert.equal(itemChar.container.visible, true);
  assert.equal(moneyChar.container.visible, false);

  const afterBagSig = scene.refreshStateSignature();
  session.gainMoney(100);
  assert.notEqual(scene.refreshStateSignature(), afterBagSig, '金币变化必须推进刷新签名');
  scene.refreshState();
  assert.equal(itemChar.container.visible, true);
  assert.equal(moneyChar.container.visible, true);

  session.spendMoney(10);
  scene.refreshState();
  assert.equal(moneyChar.container.visible, false);

  session.bag.remove('quest-gem', 1);
  scene.refreshState();
  assert.equal(itemChar.container.visible, false);
});

test('adoptStoryPositions keeps living allies and living enemies placed with movement enabled even when stage actor had visible: false', () => {
  const allyVisual = makeCharacter({ id: 'member:ally-1', actor: 'ally', x: 10, y: 10 });
  const deadAllyVisual = makeCharacter({ id: 'member:ally-dead', actor: 'ally', x: 12, y: 12 });
  const hiddenAllyVisual = makeCharacter({ id: 'member:ally-hidden', actor: 'ally', x: 14, y: 14 });
  const enemyVisual = makeCharacter({ id: 'enemy:e-1', actor: 'wolf', x: 20, y: 20 });
  const deadEnemyVisual = makeCharacter({ id: 'enemy:e-dead', actor: 'wolf', x: 24, y: 24 });
  const pendingEnemyVisual = makeCharacter({ id: 'enemy:e-pending', actor: 'wolf', x: 28, y: 28 });
  const removedEnemyVisual = makeCharacter({ id: 'enemy:e-removed', actor: 'wolf', x: 30, y: 30 });
  const playerVisual = makeCharacter({ id: 'player', actor: 'hero', x: 0, y: 0 });

  const ally = { id: 'ally-1', member: { alive: true }, visual: allyVisual, facing: 'south' as const };
  const deadAlly = { id: 'ally-dead', member: { alive: false }, visual: deadAllyVisual, facing: 'south' as const };
  const hiddenAlly = { id: 'ally-hidden', member: { alive: true }, visual: hiddenAllyVisual, facing: 'south' as const };
  const livingEnemy = { key: 'e-1', visual: enemyVisual, facing: 'south' as const };
  const deadEnemy = { key: 'e-dead', visual: deadEnemyVisual, facing: 'south' as const };
  const pendingEnemy = { key: 'e-pending', visual: pendingEnemyVisual, facing: 'south' as const };
  const removedEnemy = { key: 'e-removed', visual: removedEnemyVisual, facing: 'south' as const };

  const placed: { visual: unknown; position: { x: number; y: number }; enabled: boolean }[][] = [];
  const coordinator = new WorldCombatSnapshotCoordinator({
    scene: { phaserScene: createFakePhaserScene() },
    player: playerVisual,
    party: { allies: [ally, deadAlly, hiddenAlly] },
    enemies: { arena: [livingEnemy, deadEnemy, pendingEnemy, removedEnemy] },
    pendingDefeats: { has: (key: string) => key === 'e-pending' },
    isActorAlive: (key: string) => key !== 'e-dead',
    movement: {
      placeAll(entries: { visual: unknown; position: { x: number; y: number }; enabled: boolean }[]) {
        placed.push(entries);
      },
    },
  } as never);

  const stageActors: SceneActorState[] = [
    {
      id: 'member:ally-1',
      ref: { source: 'party', memberId: 'ally-1' },
      actor: 'ally',
      x: 80,
      y: 90,
      facing: 'east',
      visible: false,
    },
    {
      id: 'member:ally-dead',
      ref: { source: 'party', memberId: 'ally-dead' },
      actor: 'ally',
      x: 84,
      y: 90,
      facing: 'north',
      visible: false,
    },
    {
      id: 'member:ally-hidden',
      ref: { source: 'party', memberId: 'ally-hidden' },
      actor: 'ally',
      x: 86,
      y: 90,
      facing: 'west',
      visible: false,
      removed: true,
    },
    {
      id: 'enemy:e-1',
      ref: { source: 'combat', map: 'arena', enemyKey: 'e-1' },
      actor: 'wolf',
      enemyId: 'wolf',
      x: 120,
      y: 130,
      facing: 'west',
      visible: false,
    },
    {
      id: 'enemy:e-dead',
      ref: { source: 'combat', map: 'arena', enemyKey: 'e-dead' },
      actor: 'wolf',
      enemyId: 'wolf',
      x: 124,
      y: 130,
      facing: 'north',
      visible: true,
    },
    {
      id: 'enemy:e-pending',
      ref: { source: 'combat', map: 'arena', enemyKey: 'e-pending' },
      actor: 'wolf',
      enemyId: 'wolf',
      x: 128,
      y: 130,
      facing: 'north',
      visible: true,
    },
    {
      id: 'enemy:e-removed',
      ref: { source: 'combat', map: 'arena', enemyKey: 'e-removed' },
      actor: 'wolf',
      enemyId: 'wolf',
      x: 132,
      y: 130,
      facing: 'east',
      visible: false,
      stageHidden: true,
    },
  ];

  coordinator.adoptStoryPositions(stageActors);

  assert.equal(placed.length, 1);
  assert.deepEqual(
    placed[0],
    [
      { visual: allyVisual, position: { x: 80, y: 90 }, enabled: true },
      { visual: enemyVisual, position: { x: 120, y: 130 }, enabled: true },
    ],
    '存活队友与敌怪从剧情舞台回接时只采纳位置和朝向，enabled 必须保持 true',
  );
  assert.equal(ally.facing, 'east');
  assert.equal(livingEnemy.facing, 'west');
  assert.equal(deadAlly.facing, 'south');
  assert.equal(deadEnemy.facing, 'south');
  assert.equal(pendingEnemy.facing, 'south');
  assert.equal(hiddenAlly.facing, 'south');
  assert.equal(removedEnemy.facing, 'south');
});
