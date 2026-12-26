import assert from 'node:assert/strict';
import test from 'node:test';
import type { BattleCatalog } from '../src/domain/battle.ts';
import { BattleCharacter } from '../src/domain/character-stats.ts';
import type { ActorDefinition, AnimationClip, WorldMap } from '../src/domain/content.ts';
import { Session } from '../src/domain/session.ts';
import {
  loadBattleCatalog,
  loadCampaignCatalog,
  loadCharacterStatsCatalog,
  loadCompanionCatalog,
  loadItemCatalog,
  loadWardrobeCatalog,
} from './support/combat-test-harness.ts';
import { PLAYER_RING_FILE, TARGET_RING_FILE } from '../src/rendering/target-focus-assets.ts';
import { createFakeCombatPhaserScene, createTestWorldCombat, type FakeDisplayNode } from './support/world-combat-fixture.ts';

function stripActorFiles(actor: ActorDefinition): ActorDefinition {
  const clips: ActorDefinition['clips'] = {};
  for (const [name, clip] of Object.entries(actor.clips) as [keyof ActorDefinition['clips'], AnimationClip | undefined][]) {
    if (!clip) continue;
    clips[name] = { ...clip, layers: clip.layers.map(layer => ({ ...layer, file: '' })) };
  }
  return { ...actor, clips };
}

function localBattleCatalog(base = loadBattleCatalog()): BattleCatalog {
  return {
    ...base,
    classes: base.classes.map(entry => ({ ...entry, actor: stripActorFiles(entry.actor) })),
    enemies: base.enemies.map(entry => ({ ...entry, actor: stripActorFiles(entry.actor) })),
  };
}

async function focusWorld() {
  const battleCatalog = localBattleCatalog();
  const items = loadItemCatalog();
  const wardrobe = loadWardrobeCatalog();
  const statsCatalog = loadCharacterStatsCatalog();
  const campaign = loadCampaignCatalog();
  const companions = loadCompanionCatalog();
  const hero = new BattleCharacter('vanguard', statsCatalog, items);
  const session = new Session(campaign, undefined, undefined, items, hero, battleCatalog, statsCatalog, companions);
  session.skills.maxAll();
  const classActor = battleCatalog.classes.find(entry => entry.id === 'vanguard')!.actor;
  const enemy = battleCatalog.enemies.find(entry => entry.id === 'slime-scout')!;
  const actors: Record<string, unknown> = { [classActor.id]: classActor, [enemy.actor.id]: enemy.actor };
  const map: WorldMap = {
    id: 'focus-map',
    name: 'focus-map',
    climate: 'sheltered',
    width: 320,
    height: 320,
    tileSize: 16,
    columns: 20,
    rows: 20,
    blocked: Array<boolean>(400).fill(false),
    ground: '',
    canopy: '',
    features: [],
    entities: [],
    exits: [],
    enemySpawns: [{ id: 'slot', enemyId: 'slime-scout', x: 80, y: 64 }],
  };
  const phaser = createFakeCombatPhaserScene();
  const world = await createTestWorldCombat({
    phaserScene: phaser.scene,
    hero,
    session,
    map,
    battleCatalog,
    items,
    wardrobe,
    characterStats: statsCatalog,
    appOverrides: { world: { actors } as never },
  });
  await world.combat.start();
  const playerPos = () => world.combat.captureState().party.find(member => member.id === 'player')!.position;
  const enemyPos = () => {
    const entry = world.combat.captureState().roster.enemies.find(candidate => candidate.key === 'slot')!;
    return { x: entry.x, y: entry.y };
  };
  const ring = (key: string) => {
    const image = phaser.images.find(candidate => candidate.key === key);
    assert.ok(image, `缺少选中圈贴图：${key}`);
    return image.node;
  };
  const enemyContainer = (): FakeDisplayNode => {
    const position = enemyPos();
    const container = phaser.containers.find(
      candidate => candidate.x === position.x && candidate.y === position.y,
    );
    assert.ok(container, '敌人容器应已创建');
    return container;
  };
  return {
    world,
    playerPos,
    enemyPos,
    playerRing: () => ring(PLAYER_RING_FILE),
    targetRing: () => ring(TARGET_RING_FILE),
    enemyContainer,
  };
}

test('a hidden living enemy target clears the focus ring target point until visible again', async () => {
  const { world, playerPos, enemyPos, playerRing, targetRing, enemyContainer } = await focusWorld();
  world.combat.selectEnemy('slot');
  world.combat.update(16, true);
  assert.equal(playerRing().visible, true);
  assert.deepEqual({ x: playerRing().x, y: playerRing().y }, playerPos());
  assert.equal(targetRing().visible, true);
  assert.deepEqual({ x: targetRing().x, y: targetRing().y }, enemyPos());

  const container = enemyContainer();
  container.setVisible(false);
  world.combat.update(16, true);
  assert.equal(targetRing().visible, false, '存活但隐藏的敌人不再绘制选中圈');
  assert.equal(playerRing().visible, true);
  container.setVisible(true);
  world.combat.update(16, true);
  assert.equal(targetRing().visible, true, '敌人重新可见后恢复选中圈');
  assert.deepEqual({ x: targetRing().x, y: targetRing().y }, enemyPos());
  world.combat.destroy();
});

test('a hidden controlled character clears the player focus ring point', async () => {
  const { world, playerRing, targetRing } = await focusWorld();
  world.combat.update(16, true);
  assert.equal(playerRing().visible, true, '可见时绘制玩家圈');
  world.playerVisual.container.setVisible(false);
  world.combat.update(16, true);
  assert.equal(playerRing().visible, false, '受控角色隐藏后不绘制玩家圈');
  assert.equal(targetRing().visible, false);
  world.combat.destroy();
});

test('an inactive controlled character or enemy target clears its focus ring', async () => {
  const { world, playerRing, targetRing, enemyContainer } = await focusWorld();
  world.combat.selectEnemy('slot');
  world.combat.update(16, true);
  assert.equal(playerRing().visible, true);
  assert.equal(targetRing().visible, true);

  world.playerVisual.container.setActive(false);
  world.combat.update(16, true);
  assert.equal(playerRing().visible, false, '失活的受控角色容器不绘制玩家圈');
  assert.equal(targetRing().visible, false, '战斗更新停止时选中圈一并隐藏');
  world.playerVisual.container.setActive(true);
  world.combat.update(16, true);
  assert.equal(playerRing().visible, true);
  assert.equal(targetRing().visible, true);

  enemyContainer().setActive(false);
  world.combat.update(16, true);
  assert.equal(targetRing().visible, false, '失活的敌人容器不绘制选中圈');
  assert.equal(playerRing().visible, true);
  world.combat.destroy();
});
