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
import { createFakePhaserScene, createTestWorldCombat, installPhaserStubHooks } from './support/world-combat-fixture.ts';

const phaserHook = installPhaserStubHooks();
const { TargetFocus } = await import('../src/rendering/target-focus.ts');
phaserHook.deregister();

function stripActorFiles(actor: ActorDefinition): ActorDefinition {
  const clips: ActorDefinition['clips'] = {};
  for (const [name, clip] of Object.entries(actor.clips) as [keyof ActorDefinition['clips'], AnimationClip | undefined][]) {
    if (!clip) continue;
    clips[name] = { ...clip, layers: clip.layers.map(layer => ({ ...layer, file: '' })) };
  }
  return { ...actor, clips };
}

function completePhaserScene() {
  const base = createFakePhaserScene();
  const baseAdd = base.add as unknown as {
    sprite: (...args: unknown[]) => Record<string, unknown>;
    container: (x?: number, y?: number, children?: unknown[]) => Record<string, unknown>;
  };
  const baseTweens = base.tweens as unknown as Record<string, unknown>;
  const containers: Record<string, unknown>[] = [];
  const scene = createFakePhaserScene({
    tweens: { ...baseTweens, killTweensOf: () => {}, getTweensOf: () => [] },
    add: {
      ...baseAdd,
      container: (...args: [number?, number?, unknown[]?]) => {
        const container = baseAdd.container(...args);
        containers.push(container);
        return container;
      },
      sprite: (...args: unknown[]) => {
        const sprite = baseAdd.sprite(...args);
        const anims = sprite.anims as Record<string, unknown>;
        Object.assign(anims, {
          isPlaying: false,
          getProgress: () => 0,
          create: (config: unknown) => { const anim = { ...(config as object), destroy: () => {} }; anims.currentAnim = anim; return anim; },
        });
        return Object.assign(sprite, {
          scene,
          texture: sprite.texture ?? { key: '' },
          setTexture() { return sprite; },
          play() { anims.isPlaying = true; return sprite; },
          setPosition() { return sprite; },
          setOrigin() { return sprite; },
          setBlendMode() { return sprite; },
          setScale() { return sprite; },
          setVisible() { return sprite; },
        });
      },
    },
  });
  return { scene, containers };
}

function localBattleCatalog(base = loadBattleCatalog()): BattleCatalog {
  return {
    ...base,
    classes: base.classes.map(entry => ({ ...entry, actor: stripActorFiles(entry.actor) })),
    enemies: base.enemies.map(entry => ({ ...entry, actor: stripActorFiles(entry.actor) })),
  };
}

async function focusWorld(t: test.TestContext) {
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
  const calls: unknown[][] = [];
  const originalUpdate = TargetFocus.prototype.update;
  t.mock.method(TargetFocus.prototype, 'update', function (this: InstanceType<typeof TargetFocus>, ...args: Parameters<InstanceType<typeof TargetFocus>['update']>) {
    calls.push(args);
    return originalUpdate.apply(this, args);
  });
  const phaser = completePhaserScene();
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
  const enemyContainer = () => {
    const position = enemyPos();
    const container = phaser.containers.find(
      candidate => candidate.x === position.x && candidate.y === position.y,
    );
    assert.ok(container, '敌人容器应已创建');
    return container as { visible: boolean; setVisible(value: boolean): unknown };
  };
  return { world, calls, playerPos, enemyPos, enemyContainer };
}

test('a hidden living enemy target clears the focus ring target point until visible again', async t => {
  const { world, calls, playerPos, enemyPos, enemyContainer } = await focusWorld(t);
  world.combat.selectEnemy('slot');
  world.combat.update(16, true);
  assert.deepEqual(calls.at(-1), [playerPos(), enemyPos(), 'slot', true, 16]);

  const container = enemyContainer();
  container.setVisible(false);
  world.combat.update(16, true);
  assert.deepEqual(calls.at(-1), [playerPos(), undefined, undefined, true, 16], '存活但隐藏的敌人不再绘制选中圈');
  container.setVisible(true);
  world.combat.update(16, true);
  assert.deepEqual(calls.at(-1), [playerPos(), enemyPos(), 'slot', true, 16], '敌人重新可见后恢复选中圈');
  world.combat.destroy();
});

test('a hidden controlled character clears the player focus ring point', async t => {
  const { world, calls } = await focusWorld(t);
  world.combat.update(16, true);
  assert.ok(calls.at(-1)?.[0], '可见时绘制玩家圈');
  world.playerVisual.container.setVisible(false);
  world.combat.update(16, true);
  assert.deepEqual(calls.at(-1), [undefined, undefined, undefined, true, 16], '受控角色隐藏后不绘制玩家圈');
  world.combat.destroy();
});