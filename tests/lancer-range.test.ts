import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BASIC_COMBO_WINDOW_FRAMES,
  resolveBasicAttack,
} from '../src/domain/basic-attack.ts';
import type { BasicAttackTargeting, SkillEffectCue } from '../src/domain/battle.ts';
import { CombatActionDispatcher } from '../src/domain/combat-action-dispatcher.ts';
import { CombatCooldownStore } from '../src/domain/combat-cooldowns.ts';
import { CombatRuntime } from '../src/domain/combat-runtime.ts';
import {
  CombatController,
  resolveCueTargets,
  type ActionPlayback,
  type CombatPort,
  type Combatant,
} from '../src/domain/combat.ts';
import { executeSkillUnits } from '../src/domain/combat-unit-execution.ts';
import type { Facing } from '../src/domain/content.ts';
import { NavigationWorld, type NavigationActor } from '../src/domain/navigation-world.ts';
import type { CollisionMap, Point } from '../src/domain/navigation.ts';
import { passiveModifiers } from '../src/domain/passive-skills.ts';
import { compileSkillDisplay, skillDetailEntries } from '../src/domain/skill-display.ts';
import { equipmentAttackFor } from '../src/domain/wardrobe.ts';
import { skillNextLevelPreview } from '../src/ui/skill-detail-lines.ts';
import {
  createCombatTestHarness,
  createTestEnemy,
  createTestMember,
  loadBattleCatalog,
  loadItemCatalog,
  loadWardrobeCatalog,
} from './support/combat-test-harness.ts';

const battle = loadBattleCatalog();
const items = loadItemCatalog();
const wardrobe = loadWardrobeCatalog();
const lancerClass = battle.classes.find(entry => entry.id === 'lancer')!;

const UNIT_BOX = { x: -8, y: -8, width: 16, height: 16 } as const;
const CARDINALS: readonly Facing[] = ['north', 'south', 'east', 'west'];
const FACING_AXES: Record<Facing, { fx: number; fy: number; rx: number; ry: number }> = {
  east: { fx: 1, fy: 0, rx: 0, ry: 1 },
  west: { fx: -1, fy: 0, rx: 0, ry: -1 },
  south: { fx: 0, fy: 1, rx: -1, ry: 0 },
  north: { fx: 0, fy: -1, rx: 1, ry: 0 },
};

function actorAt(id: string, x: number, y: number, team: 'party' | 'hostile' = 'hostile', facing: Facing = 'south'): Combatant {
  return { id, team, position: { x, y }, bounds: UNIT_BOX, facing };
}

function relativeActor(
  origin: Point,
  facing: Facing,
  id: string,
  forward: number,
  right = 0,
  team: 'party' | 'hostile' = 'hostile',
): Combatant {
  const { fx, fy, rx, ry } = FACING_AXES[facing];
  return actorAt(id, origin.x + fx * forward + rx * right, origin.y + fy * forward + ry * right, team);
}

function skillUnitCues(skillId: string): Array<{ frame: number; cue: SkillEffectCue }> {
  const action = battle.skills[skillId]!.action!;
  return action.events
    .filter((event): event is Extract<typeof event, { kind: 'units' }> => event.kind === 'units')
    .map(event => ({ frame: event.frame, cue: event.cues[0]! }));
}

function createSkillRunner(options: {
  caster: Combatant;
  enemies: Combatant[];
  rangeBonusUnits?: number;
  hasLineOfAttack?: (from: Point, to: Point) => boolean;
  onUnit?: (casterId: string, skillId: string, cueIndex: number, targetId: string) => void;
  onContact?: (targetId: string) => void;
  onAreaContact?: (event: { facing?: Facing; targeting: BasicAttackTargeting }) => void;
  onMoveToward?: (position: Point) => void;
}) {
  let frame = 0;
  let mana = 1000;
  const runtime = new CombatRuntime(() => frame);
  const cooldowns = new CombatCooldownStore(() => frame);
  const actors = new Map<string, Combatant>([options.caster, ...options.enemies].map(a => [a.id, a]));
  const playedSteps: number[] = [];

  const dispatcher = new CombatActionDispatcher({
    runtime,
    catalog: battle,
    actor: id => actors.get(id),
    candidates: () => [...actors.values()],
    hasLineOfAttack: options.hasLineOfAttack,
    random: () => 0.5,
    viewport: () => ({ width: 320, height: 213 }),
    pose: () => {},
    effect: () => {},
    flight: () => {},
    screen: () => {},
    notify: () => {},
    canSummonAt: () => true,
    nearestSummonSpot: (_p, _b, preferred) => preferred,
    beginSummons: () => {},
    summon: () => undefined,
  });

  const step0 = resolveBasicAttack(battle, lancerClass, undefined, 0);
  const port: CombatPort = {
    cooldowns: cooldowns.forActor(options.caster.id),
    isPaused: () => runtime.paused,
    actor: id => actors.get(id),
    candidates: () => [...actors.values()],
    hasLineOfAttack: options.hasLineOfAttack,
    rangeBonusUnits: () => options.rangeBonusUnits ?? 0,
    facing: () => options.caster.facing ?? 'south',
    face: direction => { options.caster.facing = direction; },
    canStand: () => true,
    stop: () => {},
    moveToward: pos => { options.onMoveToward?.(pos); },
    relocate: pos => { options.caster.position = { ...pos }; },
    clearEffects: () => runtime.cancel(options.caster.id),
    canSelectSkill: () => true,
    canSpendMana: cost => mana >= cost,
    spendMana: cost => {
      if (mana < cost) return false;
      mana -= cost;
      return true;
    },
    selectBasicAttack: (_normal, step) => resolveBasicAttack(battle, lancerClass, undefined, step),
    play: (action: ActionPlayback, onFrame, onComplete) => {
      if (!action.skill && action.basicAttack) playedSteps.push(action.basicAttack.step);
      const sourceFrames = action.skill
        ? lancerClass.actor.clips[`skill-${action.skill.id}-${action.facing}`]?.frames ?? 28
        : action.basicAttack!.effectiveCycleFrames;
      return runtime.play(action, { sourceFrames, frameDurationMs: 60 }, onFrame, onComplete);
    },
    frame: (action, index, contact, ready, area) => dispatcher.frame(action, index, contact, ready, () => {}, undefined, area),
    unit: event => {
      options.onUnit?.(event.casterId, event.skill.id, event.cueIndex, event.targetId);
      return 'success';
    },
    contact: event => {
      if (!event.skillId) options.onContact?.(event.targetId);
    },
    areaContact: event => {
      if (event.basicAttack.targeting) {
        options.onAreaContact?.({ facing: event.facing, targeting: event.basicAttack.targeting });
      }
    },
  };

  const controller = new CombatController(options.caster.id, step0, port);
  runtime.registerActor(options.caster.id, controller);

  return {
    controller,
    runtime,
    actors,
    playedSteps,
    get frame() { return frame; },
    get mana() { return mana; },
    stepFrames(count: number) {
      for (let i = 0; i < count; i++) runtime.step(++frame);
    },
    runUntilIdle(limit = 60) {
      for (let i = 0; i < limit && !runtime.idle; i++) runtime.step(++frame);
    },
  };
}

test('lancer basic attack step 1 reach, search radius, combo window reset, and mid-swing target death', () => {
  const origin = { x: 200, y: 200 };

  for (const facing of CARDINALS) {
    let moved = false;
    const caster = actorAt('player', origin.x, origin.y, 'party', facing);
    const edgeIn = relativeActor(origin, facing, 'edge-in', 55, 0);
    const edgeOut = relativeActor(origin, facing, 'edge-out', 56, 0);
    const runner = createSkillRunner({
      caster,
      enemies: [edgeIn, edgeOut],
      onMoveToward: () => { moved = true; },
    });

    assert.equal(runner.controller.requestTarget('edge-in'), 'started', `55px cardinal should start immediately (${facing})`);
    assert.equal(runner.controller.actionState(), 'attacking', facing);
    assert.equal(moved, false, facing);
    runner.runUntilIdle();

    assert.equal(runner.controller.requestTarget('edge-out'), 'started', `56px cardinal should begin approaching (${facing})`);
    assert.equal(runner.controller.actionState(), 'approaching', facing);
    assert.equal(moved, true, facing);
    runner.runtime.dispose();
  }

  // Diagonal approach boundary for 16x16 boxes: gap (23, 23) -> floor(23/8)+floor(23/8)+2 = 6; gap (24, 23) -> 3+2+2 = 7
  {
    const caster = actorAt('player', origin.x, origin.y, 'party', 'east');
    const diagIn = actorAt('diag-in', origin.x + 39, origin.y + 39);
    const diagOut = actorAt('diag-out', origin.x + 40, origin.y + 39);
    const runner = createSkillRunner({ caster, enemies: [diagIn, diagOut] });
    assert.equal(runner.controller.requestTarget('diag-in'), 'started');
    assert.equal(runner.controller.actionState(), 'attacking');
    runner.runUntilIdle();
    assert.equal(runner.controller.requestTarget('diag-out'), 'started');
    assert.equal(runner.controller.actionState(), 'approaching');
    runner.runtime.dispose();
  }

  // Auto-target search radius (80px octagonal)
  {
    const caster = actorAt('player', origin.x, origin.y, 'party', 'east');
    const at80 = actorAt('at-80', origin.x + 80, origin.y);
    const at81 = actorAt('at-81', origin.x + 81, origin.y);
    const rIn = createSkillRunner({ caster, enemies: [at80] });
    assert.equal(rIn.controller.request(), 'started');
    assert.equal(rIn.controller.selectedTargetId(), 'at-80');
    rIn.runtime.dispose();

    const rOut = createSkillRunner({ caster: actorAt('player', origin.x, origin.y, 'party', 'east'), enemies: [at81] });
    assert.equal(rOut.controller.request(), 'no-target');
    rOut.runtime.dispose();
  }

  // Combo progression (0 -> 1 -> 2 -> 0), reset after > BASIC_COMBO_WINDOW_FRAMES, and reset after skill cast
  {
    const caster = actorAt('player', origin.x, origin.y, 'party', 'east');
    const target = actorAt('target', origin.x + 40, origin.y);
    const runner = createSkillRunner({ caster, enemies: [target] });

    assert.equal(runner.controller.requestTarget('target'), 'started');
    runner.runUntilIdle();
    runner.stepFrames(BASIC_COMBO_WINDOW_FRAMES);
    assert.equal(runner.controller.requestTarget('target'), 'started');
    runner.runUntilIdle();
    runner.stepFrames(BASIC_COMBO_WINDOW_FRAMES);
    assert.equal(runner.controller.requestTarget('target'), 'started');
    runner.runUntilIdle();
    runner.stepFrames(BASIC_COMBO_WINDOW_FRAMES);
    assert.equal(runner.controller.requestTarget('target'), 'started');
    runner.runUntilIdle();
    assert.deepEqual(runner.playedSteps, [0, 1, 2, 0]);

    // Waiting 3 frames (> 2-frame combo window) resets back to step 0
    runner.stepFrames(BASIC_COMBO_WINDOW_FRAMES + 1);
    assert.equal(runner.controller.requestTarget('target'), 'started');
    runner.runUntilIdle();
    assert.deepEqual(runner.playedSteps, [0, 1, 2, 0, 0]);

    // Casting a skill after step 0 clears combo memory
    const focusEdge = battle.skills['focus-edge']!;
    assert.equal(
      runner.controller.requestManualSkill({ id: 'focus-edge', action: focusEdge.action!, level: 1, manaCost: 0 }),
      'started',
    );
    runner.runUntilIdle();
    assert.equal(runner.controller.requestTarget('target'), 'started');
    runner.runUntilIdle();
    assert.deepEqual(runner.playedSteps, [0, 1, 2, 0, 0, 0]);
    runner.runtime.dispose();
  }

  // Target dying mid-swing (before strikeFrame 3) cancels step 0, but lets step 1 & step 2 finish area contact
  {
    const caster = actorAt('player', origin.x, origin.y, 'party', 'east');
    const primary = actorAt('primary', origin.x + 40, origin.y);
    const neighbor = actorAt('neighbor', origin.x + 36, origin.y + 20);
    const contacts: string[] = [];
    const areaHits: string[][] = [];
    const runner = createSkillRunner({
      caster,
      enemies: [primary, neighbor],
      onContact: id => contacts.push(id),
      onAreaContact: event => {
        const hits = resolveCueTargets(
          event.targeting,
          { ...caster, facing: event.facing ?? caster.facing },
          undefined,
          [...runner.actors.values()],
        ).map(a => a.id);
        areaHits.push(hits);
      },
    });

    // Step 0: remove target at frame 1 (before strikeFrame 3) -> cancels immediately
    assert.equal(runner.controller.requestTarget('primary'), 'started');
    runner.stepFrames(1);
    runner.actors.delete('primary');
    runner.controller.targetRemoved('primary');
    assert.equal(runner.controller.actionState(), 'idle');
    runner.stepFrames(8);
    assert.deepEqual(contacts, []);

    // Re-add primary, finish step 0 cleanly, then kill primary mid-swing during step 1 (sweep)
    runner.actors.set('primary', primary);
    assert.equal(runner.controller.requestTarget('primary'), 'started');
    runner.runUntilIdle();
    assert.deepEqual(contacts, ['primary']);

    assert.equal(runner.controller.requestTarget('primary'), 'started');
    runner.stepFrames(1);
    runner.actors.delete('primary');
    runner.controller.targetRemoved('primary');
    assert.equal(runner.controller.actionState(), 'attacking', 'step 1 area swing must keep executing when locked target dies');
    runner.runUntilIdle();
    assert.deepEqual(areaHits, [['neighbor']]);

    // Step 2 (lift, 96° sector): re-add primary, chain into step 2, kill primary before frame 3 -> still executes area contact
    runner.actors.set('primary', primary);
    assert.equal(runner.controller.requestTarget('primary'), 'started');
    runner.stepFrames(1);
    runner.actors.delete('primary');
    runner.controller.targetRemoved('primary');
    assert.equal(runner.controller.actionState(), 'attacking', 'step 2 area swing must keep executing when locked target dies');
    runner.runUntilIdle();
    assert.deepEqual(areaHits, [['neighbor'], ['neighbor']]);
    runner.runtime.dispose();
  }
});

test('lancer basic attack step 2 (180° r=64, cap 3) and step 3 (96° r=66, cap 2) exact boundaries across all 4 facings', () => {
  const step2Cue = resolveBasicAttack(battle, lancerClass, undefined, 1).targeting!;
  const step3Cue = resolveBasicAttack(battle, lancerClass, undefined, 2).targeting!;
  const origin = { x: 240, y: 240 };

  for (const facing of CARDINALS) {
    const caster = actorAt('player', origin.x, origin.y, 'party', facing);

    // Step 2: 180° sector, radius 64px, full-width rear strip forward >= -8
    const step2Candidates = [
      caster,
      relativeActor(origin, facing, 'front-64', 64, 0),
      relativeActor(origin, facing, 'front-65', 65, 0),
      relativeActor(origin, facing, 'flank-r-64', 0, 64),
      relativeActor(origin, facing, 'flank-l-64', 0, -64),
      relativeActor(origin, facing, 'flank-r-65', 0, 65),
      relativeActor(origin, facing, 'rear-center-8', -8, 0),
      relativeActor(origin, facing, 'rear-center-9', -9, 0),
      relativeActor(origin, facing, 'rear-strip-edge', -8, 63), // hypot(-8, 63) = 63.51 <= 64
      relativeActor(origin, facing, 'rear-strip-over-r', -8, 64), // hypot(-8, 64) = 64.50 > 64
      relativeActor(origin, facing, 'rear-strip-past-back', -9, 20), // forward = -9 < -8
    ];
    for (const [id, expectHit] of [
      ['front-64', true],
      ['front-65', false],
      ['flank-r-64', true],
      ['flank-l-64', true],
      ['flank-r-65', false],
      ['rear-center-8', true],
      ['rear-center-9', false],
      ['rear-strip-edge', true],
      ['rear-strip-over-r', false],
      ['rear-strip-past-back', false],
    ] as const) {
      const target = step2Candidates.find(a => a.id === id)!;
      const hits = resolveCueTargets(step2Cue, caster, undefined, [caster, target]).map(a => a.id);
      assert.deepEqual(hits, expectHit ? [id] : [], `step 2 ${id} facing ${facing}`);
    }

    // Step 2 maxTargets = 3 (closest-first)
    const step2Crowd = [
      caster,
      relativeActor(origin, facing, 'd55', 55, 0),
      relativeActor(origin, facing, 'd25', 25, 0),
      relativeActor(origin, facing, 'd45', 45, 0),
      relativeActor(origin, facing, 'd15', 15, 0),
      relativeActor(origin, facing, 'd35', 35, 0),
    ];
    assert.deepEqual(
      resolveCueTargets(step2Cue, caster, undefined, step2Crowd).map(a => a.id),
      ['d15', 'd25', 'd35'],
      `step 2 cap=3 facing ${facing}`,
    );

    // Step 3: 96° sector (±48°), radius 66px, rear tolerance is 8px foot-circle only (NOT a full rear strip)
    const step3Candidates = [
      caster,
      relativeActor(origin, facing, 'front-66', 66, 0),
      relativeActor(origin, facing, 'front-67', 67, 0),
      relativeActor(origin, facing, 'cone-in-r', 40, 44), // atan2(44, 40) = 47.73° <= 48°
      relativeActor(origin, facing, 'cone-in-l', 40, -44),
      relativeActor(origin, facing, 'cone-out-r', 40, 45), // atan2(45, 40) = 48.37° > 48°
      relativeActor(origin, facing, 'cone-out-l', 40, -45),
      relativeActor(origin, facing, 'rear-foot-8', -8, 0), // dist = 8 <= 8
      relativeActor(origin, facing, 'rear-foot-9', -9, 0), // dist = 9 > 8
      relativeActor(origin, facing, 'rear-diag-out', -6, 6), // dist = 8.49 > 8 (would hit 180°, must miss 96°)
      relativeActor(origin, facing, 'rear-strip-miss', -8, 20), // dist = 21.54 > 8
    ];
    for (const [id, expectHit] of [
      ['front-66', true],
      ['front-67', false],
      ['cone-in-r', true],
      ['cone-in-l', true],
      ['cone-out-r', false],
      ['cone-out-l', false],
      ['rear-foot-8', true],
      ['rear-foot-9', false],
      ['rear-diag-out', false],
      ['rear-strip-miss', false],
    ] as const) {
      const target = step3Candidates.find(a => a.id === id)!;
      const hits = resolveCueTargets(step3Cue, caster, undefined, [caster, target]).map(a => a.id);
      assert.deepEqual(hits, expectHit ? [id] : [], `step 3 ${id} facing ${facing}`);
    }

    // Step 3 maxTargets = 2 (closest-first)
    const step3Crowd = [
      caster,
      relativeActor(origin, facing, 'd48', 48, 0),
      relativeActor(origin, facing, 'd24', 24, 0),
      relativeActor(origin, facing, 'd36', 36, 0),
      relativeActor(origin, facing, 'd12', 12, 0),
    ];
    assert.deepEqual(
      resolveCueTargets(step3Cue, caster, undefined, step3Crowd).map(a => a.id),
      ['d12', 'd24'],
      `step 3 cap=2 facing ${facing}`,
    );
  }
});

test('basic attack steps 2 & 3 settle through CombatSettlementEngine.basicAreaContact with polearm-reach and LoA', () => {
  const dummyEnemyDef = battle.enemies.find(e => e.basicAttack !== null)!;
  const step2Attack = resolveBasicAttack(battle, lancerClass, undefined, 1);
  const step3Attack = resolveBasicAttack(battle, lancerClass, undefined, 2);

  // Build map with a vertical wall at col 6 (x = 96..112)
  const columns = 20;
  const rows = 12;
  const blocked = Array<boolean>(columns * rows).fill(false);
  for (let row = 0; row < 6; row++) blocked[row * columns + 6] = true;
  const wallMap: CollisionMap = { name: 'lancer-basic-wall', tileSize: 16, columns, rows, blocked };
  const nav = new NavigationWorld(wallMap);

  const runAreaBasic = (
    polearmLevel: number,
    attack: typeof step2Attack,
    casterPos: Point,
    enemyPositions: Record<string, Point>,
    withWall: boolean,
  ) => {
    const member = createTestMember({
      id: 'player',
      classId: 'lancer',
      equipmentItems: { 'main-hand': 'basic-spear' },
      skillLevels: polearmLevel > 0 ? { 'polearm-reach': polearmLevel } : {},
    });
    const enemies = new Map(
      Object.keys(enemyPositions).map(key => [key, createTestEnemy({ key, definition: dummyEnemyDef, maxHealth: 500 })]),
    );
    const combatants: Combatant[] = [
      actorAt('player', casterPos.x, casterPos.y, 'party', 'east'),
      ...Object.entries(enemyPositions).map(([key, pos]) => actorAt(key, pos.x, pos.y, 'hostile')),
    ];
    const harness = createCombatTestHarness({
      battleCatalog: battle,
      items,
      wardrobe,
      hero: member,
      members: new Map([['player', member]]),
      enemies,
      combatants: () => combatants,
      random: () => 0.5,
      settlementOverrides: withWall
        ? { hasLineOfAttack: (from, to) => nav.hasLineOfAttack(from, to) }
        : undefined,
    });
    harness.settlement.basicAreaContact({ casterId: 'player', basicAttack: attack, facing: 'east' });
    return Object.fromEntries([...enemies.entries()].map(([key, enemy]) => [key, enemy.health < 500]));
  };

  // Step 2 radius: 64 (L0) -> 72 (L1) -> 80 (L4)
  assert.deepEqual(runAreaBasic(0, step2Attack, { x: 40, y: 144 }, { e70: { x: 110, y: 144 } }, false), { e70: false });
  assert.deepEqual(runAreaBasic(1, step2Attack, { x: 40, y: 144 }, { e70: { x: 110, y: 144 }, e78: { x: 118, y: 144 } }, false), { e70: true, e78: false });
  assert.deepEqual(runAreaBasic(4, step2Attack, { x: 40, y: 144 }, { e78: { x: 118, y: 144 }, e81: { x: 121, y: 144 } }, false), { e78: true, e81: false });

  // Step 3 radius: 66 (L0) -> 74 (L1) -> 82 (L4)
  assert.deepEqual(runAreaBasic(1, step3Attack, { x: 40, y: 144 }, { e74: { x: 114, y: 144 }, e80: { x: 120, y: 144 } }, false), { e74: true, e80: false });
  assert.deepEqual(runAreaBasic(4, step3Attack, { x: 40, y: 144 }, { e82: { x: 122, y: 144 }, e83: { x: 123, y: 144 } }, false), { e82: true, e83: false });

  // Wall blocking on step 2 & step 3 via real NavigationWorld.hasLineOfAttack
  const wallPositions = { behindWall: { x: 124, y: 48 }, openFront: { x: 92, y: 58 } };
  assert.deepEqual(runAreaBasic(0, step2Attack, { x: 80, y: 48 }, wallPositions, true), { behindWall: false, openFront: true });
  assert.deepEqual(runAreaBasic(0, step3Attack, { x: 80, y: 48 }, wallPositions, true), { behindWall: false, openFront: true });
});

test('passive polearm-reach progression L0..L8, weapon gating, stats cache updates, unarmed fallback, and basic step 1 extension', () => {
  // Exact passiveModifiers curve across L0..L8 and weapon kinds
  const expectedCurve = [0, 1, 1, 1, 2, 2, 2, 2, 2] as const;
  for (let level = 0; level <= 8; level++) {
    const levels: Record<string, number> = level > 0 ? { 'polearm-reach': level } : {};
    const loadout = { levels };
    const spearMods = passiveModifiers(battle, 'lancer', loadout, 'spear');
    const rangeMod = spearMods.find(m => m.attribute === 'attackRangeBonusUnits');
    const bonus = rangeMod?.operation.kind === 'add' ? rangeMod.operation.amount : 0;
    assert.equal(bonus, expectedCurve[level], `polearm-reach L${level} with spear`);

    for (const otherWeapon of ['longsword', 'two-handed', 'dagger', 'unarmed'] as const) {
      const otherMods = passiveModifiers(battle, 'lancer', loadout, otherWeapon);
      assert.equal(
        otherMods.some(m => m.attribute === 'attackRangeBonusUnits'),
        false,
        `polearm-reach L${level} must not grant range with ${otherWeapon}`,
      );
    }
  }

  // CombatActorStats end-to-end cache invalidation across equip swaps & skill upgrades
  let equippedMain: string | undefined = 'basic-spear';
  let polearmLevel = 0;
  const bag = {
    revision: 0,
    equipmentFor: () => (equippedMain ? { 'main-hand': equippedMain } : {}),
    equipmentItems: (eq: Record<string, string | undefined>) => eq,
    get: () => undefined,
  };
  const member = createTestMember({ id: 'player', classId: 'lancer', bag });
  member.skills = {
    version: 1,
    resetVersion: 0,
    draft: () => {
      const levels: Record<string, number> = polearmLevel > 0 ? { 'polearm-reach': polearmLevel } : {};
      return { levels };
    },
  };
  const harness = createCombatTestHarness({
    battleCatalog: battle,
    items,
    wardrobe,
    hero: member,
    members: new Map([['player', member]]),
    sessionSkills: () => member.skills as never,
  });

  assert.equal(harness.stats.actorAttribute('player', 'attackRangeBonusUnits'), 0);

  polearmLevel = 3;
  member.skills.version++;
  assert.equal(harness.stats.actorAttribute('player', 'attackRangeBonusUnits'), 1);

  polearmLevel = 4;
  member.skills.version++;
  assert.equal(harness.stats.actorAttribute('player', 'attackRangeBonusUnits'), 2);

  // Swap to high-tier spear keeps +2
  equippedMain = 'dragon-fang-spear';
  bag.revision++;
  assert.equal(harness.stats.actorAttribute('player', 'attackRangeBonusUnits'), 2);

  // Swap to non-spear weapon zeroes bonus
  equippedMain = 'basic-greatsword';
  bag.revision++;
  assert.equal(harness.stats.actorAttribute('player', 'attackRangeBonusUnits'), 0);

  // Unequip to unarmed zeroes bonus
  equippedMain = undefined;
  bag.revision++;
  assert.equal(harness.stats.actorAttribute('player', 'attackRangeBonusUnits'), 0);

  // Re-equip spear restores +2
  equippedMain = 'basic-spear';
  bag.revision++;
  assert.equal(harness.stats.actorAttribute('player', 'attackRangeBonusUnits'), 2);

  // equipmentAttackFor unarmed fallback vs spear 3-hit profile
  const spearAttack = equipmentAttackFor(wardrobe, items, {
    equipmentFor: () => ({ 'main-hand': 'basic-spear' }),
    equipmentItems: (eq = {}) => eq,
  }, lancerClass.actor, 'player', 0);
  assert.equal(spearAttack.approachDistanceUnits, 6);
  assert.equal(spearAttack.searchRadiusPx, 80);
  assert.equal(spearAttack.stepCount, 3);

  const unarmedAttack = equipmentAttackFor(wardrobe, items, {
    equipmentFor: () => ({}),
    equipmentItems: (eq = {}) => eq,
  }, lancerClass.actor, 'player', 0);
  assert.equal(unarmedAttack.approachDistanceUnits, 4);
  assert.equal(unarmedAttack.searchRadiusPx, 64);
  assert.equal(unarmedAttack.stepCount, 1);
  assert.equal(unarmedAttack.targeting, undefined);

  // CombatController basic step 1 approach & search radius scaling under L0 / L1 / L4
  for (const { bonus, maxAttackPx, maxSearchPx } of [
    { bonus: 0, maxAttackPx: 55, maxSearchPx: 80 },
    { bonus: 1, maxAttackPx: 63, maxSearchPx: 88 },
    { bonus: 2, maxAttackPx: 71, maxSearchPx: 96 },
  ]) {
    const caster = actorAt('player', 100, 100, 'party', 'east');
    const inReach = actorAt('in-reach', 100 + maxAttackPx, 100);
    const outReach = actorAt('out-reach', 100 + maxAttackPx + 1, 100);
    const rReach = createSkillRunner({ caster, enemies: [inReach, outReach], rangeBonusUnits: bonus });
    assert.equal(rReach.controller.requestTarget('in-reach'), 'started');
    assert.equal(rReach.controller.actionState(), 'attacking', `bonus=${bonus} at ${maxAttackPx}px`);
    rReach.runUntilIdle();
    assert.equal(rReach.controller.requestTarget('out-reach'), 'started');
    assert.equal(rReach.controller.actionState(), 'approaching', `bonus=${bonus} at ${maxAttackPx + 1}px`);
    rReach.runtime.dispose();

    const rSearchIn = createSkillRunner({
      caster: actorAt('player', 100, 100, 'party', 'east'),
      enemies: [actorAt('search-in', 100 + maxSearchPx, 100)],
      rangeBonusUnits: bonus,
    });
    assert.equal(rSearchIn.controller.request(), 'started', `bonus=${bonus} search at ${maxSearchPx}px`);
    rSearchIn.runtime.dispose();

    const rSearchOut = createSkillRunner({
      caster: actorAt('player', 100, 100, 'party', 'east'),
      enemies: [actorAt('search-out', 100 + maxSearchPx + 1, 100)],
      rangeBonusUnits: bonus,
    });
    assert.equal(rSearchOut.controller.request(), 'no-target', `bonus=${bonus} search at ${maxSearchPx + 1}px`);
    rSearchOut.runtime.dispose();
  }
});

test('passive polearm-reach (+8px / +16px) extends hit geometry across all 6 offensive Lancer active skills without widening lines or crosses', () => {
  const caster = actorAt('player', 400, 400, 'party', 'east');
  const hitsAt = (cue: SkillEffectCue, dx: number, dy: number, bonusUnits: number) => {
    const target = actorAt('t', caster.position.x + dx, caster.position.y + dy);
    return resolveCueTargets(cue, caster, undefined, [caster, target], [], bonusUnits).length === 1;
  };

  const cases: Array<{ label: string; cue: SkillEffectCue; baseReach: number; lateralMiss?: [number, number] }> = [
    { label: 'dragon-pierce line', cue: skillUnitCues('dragon-pierce')[0]!.cue, baseReach: 72, lateralMiss: [40, 19] },
    { label: 'whirl-sweep inner circle', cue: skillUnitCues('whirl-sweep')[0]!.cue, baseReach: 46 },
    { label: 'whirl-sweep gale sector', cue: skillUnitCues('whirl-sweep')[2]!.cue, baseReach: 68 },
    { label: 'spin-storm spin circle', cue: skillUnitCues('spin-storm')[0]!.cue, baseReach: 58 },
    { label: 'spin-storm finisher circle', cue: skillUnitCues('spin-storm')[3]!.cue, baseReach: 66 },
    { label: 'flurry-thrust thrust sector', cue: skillUnitCues('flurry-thrust')[0]!.cue, baseReach: 74 },
    { label: 'flurry-thrust finisher line', cue: skillUnitCues('flurry-thrust')[2]!.cue, baseReach: 80, lateralMiss: [40, 21] },
    { label: 'dragon-slam front-circle', cue: skillUnitCues('dragon-slam')[0]!.cue, baseReach: 66 },
    { label: 'sovereign-pierce dome', cue: skillUnitCues('sovereign-pierce')[0]!.cue, baseReach: 56 },
    { label: 'sovereign-pierce cross horiz', cue: skillUnitCues('sovereign-pierce')[3]!.cue, baseReach: 320, lateralMiss: [100, 25] },
  ];

  for (const entry of cases) {
    assert.equal(hitsAt(entry.cue, entry.baseReach, 0, 0), true, `${entry.label}: L0 at ${entry.baseReach}`);
    assert.equal(hitsAt(entry.cue, entry.baseReach + 1, 0, 0), false, `${entry.label}: L0 misses ${entry.baseReach + 1}`);
    assert.equal(hitsAt(entry.cue, entry.baseReach + 8, 0, 1), true, `${entry.label}: L1-3 hits ${entry.baseReach + 8}`);
    assert.equal(hitsAt(entry.cue, entry.baseReach + 9, 0, 1), false, `${entry.label}: L1-3 misses ${entry.baseReach + 9}`);
    assert.equal(hitsAt(entry.cue, entry.baseReach + 16, 0, 2), true, `${entry.label}: L4-8 hits ${entry.baseReach + 16}`);
    assert.equal(hitsAt(entry.cue, entry.baseReach + 17, 0, 2), false, `${entry.label}: L4-8 misses ${entry.baseReach + 17}`);
    if (entry.lateralMiss) {
      const [lx, ly] = entry.lateralMiss;
      assert.equal(hitsAt(entry.cue, lx, ly, 2), false, `${entry.label}: halfWidth must NOT grow under L4-8`);
    }
  }

  // sovereign-pierce vertical cross arm: 230 -> 238 -> 246 (halfWidth 24 unchanged)
  const crossCue = skillUnitCues('sovereign-pierce')[3]!.cue;
  assert.equal(hitsAt(crossCue, 0, 230, 0), true);
  assert.equal(hitsAt(crossCue, 0, 231, 0), false);
  assert.equal(hitsAt(crossCue, 0, 238, 1), true);
  assert.equal(hitsAt(crossCue, 0, 239, 1), false);
  assert.equal(hitsAt(crossCue, 0, 246, 2), true);
  assert.equal(hitsAt(crossCue, 0, 247, 2), false);
  assert.equal(hitsAt(crossCue, 25, 100, 2), false);

  // Cast-range approach boundaries (approachDistanceUnits + polearm-reach) & hit confirmation at max cast range on 16x16 enemies
  for (const spec of [
    { skillId: 'dragon-pierce' as const, baseMaxPx: 63, expectedHitsAtMax: 2 }, // physical + armor-break reuse-previous
    { skillId: 'flurry-thrust' as const, baseMaxPx: 63, expectedHitsAtMax: 3 }, // 2 sector + 1 line
    { skillId: 'dragon-slam' as const, baseMaxPx: 55, expectedHitsAtMax: 2 }, // physical + stun reuse-previous
    { skillId: 'whirl-sweep' as const, baseMaxPx: 55, expectedHitsAtMax: 1 }, // frame 10 gale sector lands at max approach
  ]) {
    const action = battle.skills[spec.skillId]!.action!;
    for (const { bonus, offset } of [{ bonus: 0, offset: 0 }, { bonus: 1, offset: 8 }, { bonus: 2, offset: 16 }]) {
      const maxPx = spec.baseMaxPx + offset;
      const inTarget = actorAt('in-cast', 100 + maxPx, 100);
      const outTarget = actorAt('out-cast', 100 + maxPx + 1, 100);
      let hitsOnTarget = 0;
      const runnerIn = createSkillRunner({
        caster: actorAt('player', 100, 100, 'party', 'east'),
        enemies: [inTarget],
        rangeBonusUnits: bonus,
        onUnit: (_c, _s, _q, id) => { if (id === 'in-cast') hitsOnTarget++; },
      });
      assert.equal(
        runnerIn.controller.requestManualSkill({ id: spec.skillId, action, level: 1, manaCost: 0 }, 'in-cast'),
        'started',
        `${spec.skillId} bonus=${bonus} at ${maxPx}px`,
      );
      assert.equal(runnerIn.controller.actionState(), 'attacking', `${spec.skillId} bonus=${bonus} casts without approaching at ${maxPx}px`);
      runnerIn.runUntilIdle();
      assert.ok(
        hitsOnTarget >= spec.expectedHitsAtMax,
        `${spec.skillId} bonus=${bonus} at max approach ${maxPx}px must land hits (got ${hitsOnTarget})`,
      );
      runnerIn.runtime.dispose();

      const runnerOut = createSkillRunner({
        caster: actorAt('player', 100, 100, 'party', 'east'),
        enemies: [outTarget],
        rangeBonusUnits: bonus,
      });
      assert.equal(
        runnerOut.controller.requestManualSkill({ id: spec.skillId, action, level: 1, manaCost: 0 }, 'out-cast'),
        'started',
      );
      assert.equal(runnerOut.controller.actionState(), 'approaching', `${spec.skillId} bonus=${bonus} approaches at ${maxPx + 1}px`);
      runnerOut.runtime.dispose();
    }
  }
});

test('dragon-pierce (line) and dragon-slam (front-circle): exact boundaries, 4-facing symmetry, diagonal aim-assist, and reuse-previous debuff/stun', () => {
  const origin = { x: 250, y: 250 };
  const pierceCue = skillUnitCues('dragon-pierce')[0]!.cue;
  const slamCue = skillUnitCues('dragon-slam')[0]!.cue;

  for (const facing of CARDINALS) {
    const caster = actorAt('player', origin.x, origin.y, 'party', facing);

    // dragon-pierce line: length 72, halfWidth 18, backSlack 8
    for (const [id, fwd, right, expectHit] of [
      ['len-in', 72, 0, true],
      ['len-out', 73, 0, false],
      ['width-r-in', 40, 18, true],
      ['width-l-in', 40, -18, true],
      ['width-r-out', 40, 19, false],
      ['width-l-out', 40, -19, false],
      ['back-in', -8, 18, true],
      ['back-out', -9, 0, false],
    ] as const) {
      const target = relativeActor(origin, facing, id, fwd, right);
      const hits = resolveCueTargets(pierceCue, caster, undefined, [caster, target]).map(a => a.id);
      assert.deepEqual(hits, expectHit ? [id] : [], `dragon-pierce ${id} facing ${facing}`);
    }

    // dragon-pierce maxTargets=2 sorts by forward + perp * 0.25 (favors centerline)
    const piercePool = [
      caster,
      relativeActor(origin, facing, 'off-center', 22, 16), // 22 + 4 = 26
      relativeActor(origin, facing, 'center-far', 25, 0), // 25
      relativeActor(origin, facing, 'center-near', 20, 0), // 20
    ];
    assert.deepEqual(
      resolveCueTargets(pierceCue, caster, undefined, piercePool).map(a => a.id),
      ['center-near', 'center-far'],
      `dragon-pierce centerline cap=2 facing ${facing}`,
    );

    // dragon-slam front-circle: forwardOffset 30, radius 36 (forward edge 66, rear edge -6, lateral edge ±36 at fwd 30)
    for (const [id, fwd, right, expectHit] of [
      ['fwd-66', 66, 0, true],
      ['fwd-67', 67, 0, false],
      ['rear-6', -6, 0, true],
      ['rear-7', -7, 0, false],
      ['side-r-36', 30, 36, true],
      ['side-l-36', 30, -36, true],
      ['side-r-37', 30, 37, false],
    ] as const) {
      const target = relativeActor(origin, facing, id, fwd, right);
      const hits = resolveCueTargets(slamCue, caster, undefined, [caster, target]).map(a => a.id);
      assert.deepEqual(hits, expectHit ? [id] : [], `dragon-slam ${id} facing ${facing}`);
    }

    // dragon-slam maxTargets=4 sorts by distance from impact center (+30, 0), NOT caster origin
    const slamPool = [
      caster,
      relativeActor(origin, facing, 'caster-close-but-edge', -5, 0), // dist to impact = 35
      relativeActor(origin, facing, 'impact-center', 30, 0), // dist = 0
      relativeActor(origin, facing, 'impact-20', 50, 0), // dist = 20
      relativeActor(origin, facing, 'impact-25', 55, 0), // dist = 25
      relativeActor(origin, facing, 'impact-30', 60, 0), // dist = 30
    ];
    assert.deepEqual(
      resolveCueTargets(slamCue, caster, undefined, slamPool).map(a => a.id),
      ['impact-center', 'impact-20', 'impact-25', 'impact-30'],
      `dragon-slam impact-center cap=4 facing ${facing}`,
    );
  }

  // Diagonal selected aim-assist vs cardinal fallback on line & front-circle
  {
    const caster = actorAt('player', origin.x, origin.y, 'party', 'east');
    const diagSel = actorAt('diag-sel', origin.x + 40, origin.y + 40); // sDist = 56.57 <= 72 & <= 66, sForward = 40 >= 0
    const diagBeyond = actorAt('diag-far', origin.x + 50, origin.y + 50); // dist = 70.71 <= 72
    const eastLine = actorAt('east-60', origin.x + 60, origin.y);
    const pool = [caster, diagSel, diagBeyond, eastLine];

    assert.deepEqual(
      resolveCueTargets(pierceCue, caster, diagSel, pool).map(a => a.id),
      ['diag-sel', 'diag-far'],
      'dragon-pierce bends axis toward front diagonal selected target',
    );
    const behindSel = actorAt('behind-sel', origin.x - 20, origin.y);
    assert.deepEqual(
      resolveCueTargets(pierceCue, caster, behindSel, [...pool, behindSel]).map(a => a.id),
      ['east-60'],
      'dragon-pierce falls back to cardinal when selected is behind caster',
    );
    const farSel = actorAt('far-sel', origin.x + 73, origin.y + 10); // sDist = 73.68 > 72
    assert.deepEqual(
      resolveCueTargets(pierceCue, caster, farSel, [...pool, farSel]).map(a => a.id),
      ['east-60'],
      'dragon-pierce falls back to cardinal when selected exceeds maxAim',
    );

    const diagSlamNeighbor = actorAt('diag-slam-2', origin.x + 46, origin.y + 46); // dist to (21.21, 21.21) = 35.05 <= 36
    const eastSlamMiss = actorAt('east-58', origin.x + 58, origin.y); // dist to (21.21, 21.21) = 42.47 > 36
    const slamAimPool = [caster, diagSel, diagSlamNeighbor, eastSlamMiss];
    assert.deepEqual(
      resolveCueTargets(slamCue, caster, diagSel, slamAimPool).map(a => a.id),
      ['diag-sel', 'diag-slam-2'],
      'dragon-slam rotates impact center toward diagonal selected target',
    );
    assert.deepEqual(
      resolveCueTargets(slamCue, caster, farSel, [...slamAimPool, farSel]).map(a => a.id),
      ['east-58'],
      'dragon-slam falls back to cardinal impact center when selected exceeds maxAim',
    );
  }

  // End-to-end reuse-previous verification: armor-break (dragon-pierce) and stun (dragon-slam) hit exact same capped targets
  {
    const dummyEnemyDef = battle.enemies.find(e => e.basicAttack !== null)!;
    const member = createTestMember({ id: 'player', classId: 'lancer', equipmentItems: { 'main-hand': 'basic-spear' } });
    const e1 = createTestEnemy({ key: 'e1', definition: dummyEnemyDef, maxHealth: 1000 });
    const e2 = createTestEnemy({ key: 'e2', definition: dummyEnemyDef, maxHealth: 1000 });
    const e3 = createTestEnemy({ key: 'e3', definition: dummyEnemyDef, maxHealth: 1000 });
    const caster = actorAt('player', origin.x, origin.y, 'party', 'east');
    const combatants = [
      caster,
      actorAt('e1', origin.x + 20, origin.y),
      actorAt('e2', origin.x + 40, origin.y),
      actorAt('e3', origin.x + 60, origin.y),
    ];
    const harness = createCombatTestHarness({
      battleCatalog: battle,
      items,
      wardrobe,
      hero: member,
      members: new Map([['player', member]]),
      enemies: new Map([['e1', e1], ['e2', e2], ['e3', e3]]),
      combatants: () => combatants,
      random: () => 0.5,
    });

    const pierceAction = battle.skills['dragon-pierce']!.action!;
    const pierceEvent = pierceAction.events.find((e): e is Extract<typeof e, { kind: 'units' }> => e.kind === 'units')!;
    executeSkillUnits(
      { casterId: 'player', skill: { id: 'dragon-pierce', level: 1, action: pierceAction }, cues: pierceEvent.cues, facing: 'east' },
      {
        actor: id => combatants.find(a => a.id === id),
        candidates: () => combatants,
        prepareUnit: start => harness.settlement.prepareSkillUnit(start),
        unit: hit => harness.settlement.skillUnit(hit),
      },
    );
    assert.equal(harness.conditions.hasBuff('e1', 'armor-break'), true);
    assert.equal(harness.conditions.hasBuff('e2', 'armor-break'), true);
    assert.equal(harness.conditions.hasBuff('e3', 'armor-break'), false, '3rd enemy beyond cap=2 must not receive armor-break');

    const slamAction = battle.skills['dragon-slam']!.action!;
    const slamEvent = slamAction.events.find((e): e is Extract<typeof e, { kind: 'units' }> => e.kind === 'units')!;
    executeSkillUnits(
      { casterId: 'player', skill: { id: 'dragon-slam', level: 1, action: slamAction }, cues: slamEvent.cues, facing: 'east' },
      {
        actor: id => combatants.find(a => a.id === id),
        candidates: () => combatants,
        prepareUnit: start => harness.settlement.prepareSkillUnit(start),
        unit: hit => harness.settlement.skillUnit(hit),
      },
    );
    assert.equal(harness.conditions.hasState('e1', 'stun'), true);
    assert.equal(harness.conditions.hasState('e2', 'stun'), true);
    assert.equal(harness.conditions.hasState('e3', 'stun'), true);
  }
});

test('whirl-sweep and flurry-thrust: every multi-step cue boundary, cap, 4-facing symmetry, and mid-cast target death fallback', () => {
  const origin = { x: 260, y: 260 };

  // whirl-sweep: frames 2 & 4 (Euclidean circle r=46, cap 4) + frame 10 (190° sector r=68, backSlack 8, cap 5)
  const whirlCues = skillUnitCues('whirl-sweep');
  assert.deepEqual(whirlCues.map(c => c.frame), [2, 4, 10]);

  {
    const caster = actorAt('player', origin.x, origin.y, 'party', 'south');
    for (const circleCue of [whirlCues[0]!.cue, whirlCues[1]!.cue]) {
      for (const [id, dx, dy, expectHit] of [
        ['east-46', 46, 0, true],
        ['west-46', -46, 0, true],
        ['north-46', 0, -46, true],
        ['east-47', 47, 0, false],
        ['diag-32', 32, 32, true], // hypot = 45.25 <= 46
        ['diag-33', 33, 33, false], // hypot = 46.67 > 46 (octagonal-grid would have matched 5<=5)
      ] as const) {
        const target = actorAt(id, origin.x + dx, origin.y + dy);
        assert.deepEqual(
          resolveCueTargets(circleCue, caster, undefined, [caster, target]).map(a => a.id),
          expectHit ? [id] : [],
          `whirl-sweep inner circle ${id}`,
        );
      }

      const crowd = [caster, ...[40, 12, 35, 20, 44, 28].map(d => actorAt(`d${d}`, origin.x + d, origin.y))];
      assert.deepEqual(
        resolveCueTargets(circleCue, caster, undefined, crowd).map(a => a.id),
        ['d12', 'd20', 'd28', 'd35'],
        'whirl-sweep inner circle cap=4 closest-first',
      );
    }

    // Frame 10: 190° sector (halfAngle 95°), r=68, backSlack=8, cap=5 across all 4 facings
    const galeCue = whirlCues[2]!.cue;
    for (const facing of CARDINALS) {
      const fCaster = actorAt('player', origin.x, origin.y, 'party', facing);
      for (const [id, fwd, right, expectHit] of [
        ['front-68', 68, 0, true],
        ['front-69', 69, 0, false],
        ['wide-190-in', -5, 65, true], // atan2(65, -5) = 94.40° <= 95°, dist = 65.19 <= 68
        ['rear-strip-in', -8, 60, true], // angleDeg >= 180 && forward >= -8, dist = 60.53 <= 68
        ['rear-out', -10, 60, false], // atan2(60, -10) = 99.46° > 95° and forward = -10 < -8
      ] as const) {
        const target = relativeActor(origin, facing, id, fwd, right);
        assert.deepEqual(
          resolveCueTargets(galeCue, fCaster, undefined, [fCaster, target]).map(a => a.id),
          expectHit ? [id] : [],
          `whirl-sweep gale sector ${id} facing ${facing}`,
        );
      }
      const crowd = [fCaster, ...[62, 10, 50, 20, 65, 30, 40].map(d => relativeActor(origin, facing, `g${d}`, d, 0))];
      assert.deepEqual(
        resolveCueTargets(galeCue, fCaster, undefined, crowd).map(a => a.id),
        ['g10', 'g20', 'g30', 'g40', 'g50'],
        `whirl-sweep gale sector cap=5 facing ${facing}`,
      );
    }
  }

  // flurry-thrust: frames 2 & 6 (92° sector r=74, backSlack 8, cap 3) + frame 12 (line len 80, halfWidth 20, backSlack 8, cap 3)
  const flurryCues = skillUnitCues('flurry-thrust');
  assert.deepEqual(flurryCues.map(c => c.frame), [2, 6, 12]);

  for (const facing of CARDINALS) {
    const caster = actorAt('player', origin.x, origin.y, 'party', facing);

    for (const sectorCue of [flurryCues[0]!.cue, flurryCues[1]!.cue]) {
      for (const [id, fwd, right, expectHit] of [
        ['front-74', 74, 0, true],
        ['front-75', 75, 0, false],
        ['diag-45-in', 50, 50, true], // 45° <= 46°, dist = 70.71 <= 74
        ['cone-out', 45, 48, false], // atan2(48, 45) = 46.85° > 46°
        ['rear-8-in', -8, 0, true],
        ['rear-9-out', -9, 0, false],
        ['rear-diag-out', -6, 6, false], // dist = 8.49 > 8
      ] as const) {
        const target = relativeActor(origin, facing, id, fwd, right);
        assert.deepEqual(
          resolveCueTargets(sectorCue, caster, undefined, [caster, target]).map(a => a.id),
          expectHit ? [id] : [],
          `flurry-thrust sector ${id} facing ${facing}`,
        );
      }
      const crowd = [caster, ...[60, 15, 45, 30, 70].map(d => relativeActor(origin, facing, `f${d}`, d, 0))];
      assert.deepEqual(
        resolveCueTargets(sectorCue, caster, undefined, crowd).map(a => a.id),
        ['f15', 'f30', 'f45'],
        `flurry-thrust sector cap=3 facing ${facing}`,
      );
    }

    const lineCue = flurryCues[2]!.cue;
    for (const [id, fwd, right, expectHit] of [
      ['len-80', 80, 0, true],
      ['len-81', 81, 0, false],
      ['half-20', 40, 20, true],
      ['half-21', 40, 21, false],
      ['back-8', -8, 20, true],
      ['back-9', -9, 0, false],
    ] as const) {
      const target = relativeActor(origin, facing, id, fwd, right);
      assert.deepEqual(
        resolveCueTargets(lineCue, caster, undefined, [caster, target]).map(a => a.id),
        expectHit ? [id] : [],
        `flurry-thrust line ${id} facing ${facing}`,
      );
    }
  }

  // Full 3-hit playback + mid-cast target death: frame 12 keeps playing and snaps from diagonal selected back to cardinal east
  {
    const caster = actorAt('player', origin.x, origin.y, 'party', 'east');
    const diagTarget = actorAt('diag-target', origin.x + 40, origin.y + 30); // faceTarget -> east (|40|>|30|), within approach 7 & 92° sector
    const eastFinisherTarget = actorAt('east-70', origin.x + 70, origin.y);
    const hitLog: Array<{ frame: number; targetId: string }> = [];
    const runner = createSkillRunner({
      caster,
      enemies: [diagTarget, eastFinisherTarget],
      onUnit: (_c, _s, _q, targetId) => { hitLog.push({ frame: runner.frame, targetId }); },
    });

    const flurry = battle.skills['flurry-thrust']!;
    assert.equal(
      runner.controller.requestManualSkill({ id: 'flurry-thrust', action: flurry.action!, level: 1, manaCost: 56 }, 'diag-target'),
      'started',
    );
    // Advance past frames 2 and 6 (both sector hits land on diag-target & east-70)
    runner.stepFrames(7);
    assert.deepEqual(
      hitLog.filter(h => h.frame === 2).map(h => h.targetId),
      ['diag-target', 'east-70'],
    );
    assert.deepEqual(
      hitLog.filter(h => h.frame === 6).map(h => h.targetId),
      ['diag-target', 'east-70'],
    );

    // Kill diag-target before frame 12: skill continues and finisher line snaps back to cardinal east
    runner.actors.delete('diag-target');
    runner.controller.targetRemoved('diag-target');
    assert.equal(runner.controller.actionState(), 'attacking');
    runner.runUntilIdle();
    assert.deepEqual(
      hitLog.filter(h => h.frame === 12).map(h => h.targetId),
      ['east-70'],
    );
    runner.runtime.dispose();
  }
});

test('spin-storm and sovereign-pierce: Euclidean/cross hit counts, caps, and no-target / immobilized castability', () => {
  const origin = { x: 400, y: 400 };

  // spin-storm: 4 frames (3, 7, 11 @ Euclidean 58px; 14 @ Euclidean 66px), cap 5, requiresTarget: false
  {
    const caster = actorAt('player', origin.x, origin.y, 'party', 'south');
    const enemies = [
      actorAt('inner-cardinal', origin.x + 58, origin.y), // 4 hits
      actorAt('inner-diag-in', origin.x + 41, origin.y + 41), // hypot = 57.98 <= 58 -> 4 hits
      actorAt('inner-diag-out-outer-in', origin.x + 42, origin.y + 42), // hypot = 59.40 (>58, <=66; octagonal=7<=7!) -> 1 hit (frame 14 only)
      actorAt('outer-edge', origin.x - 66, origin.y), // 1 hit (frame 14 only)
      actorAt('outside-67', origin.x + 67, origin.y), // 0 hits
      actorAt('outside-diag', origin.x - 47, origin.y - 47), // hypot = 66.47 > 66 -> 0 hits
    ];
    const counts = new Map<string, number>();
    const runner = createSkillRunner({
      caster,
      enemies,
      onUnit: (_c, _s, _q, id) => counts.set(id, (counts.get(id) ?? 0) + 1),
    });
    const spin = battle.skills['spin-storm']!;
    assert.equal(runner.controller.requestManualSkill({ id: 'spin-storm', action: spin.action!, level: 1, manaCost: 64 }), 'started');
    runner.runUntilIdle();
    assert.equal(counts.get('inner-cardinal'), 4);
    assert.equal(counts.get('inner-diag-in'), 4);
    assert.equal(counts.get('inner-diag-out-outer-in'), 1, 'diagonal (42,42) proves Euclidean 58px rather than octagonal-grid');
    assert.equal(counts.get('outer-edge'), 1);
    assert.equal(counts.get('outside-67'), undefined);
    assert.equal(counts.get('outside-diag'), undefined);
    runner.runtime.dispose();

    // maxTargets = 5 closest-first on both spin and finisher cues
    const spinCues = skillUnitCues('spin-storm');
    const crowd = [caster, ...[55, 10, 48, 22, 52, 34, 42].map(d => actorAt(`s${d}`, origin.x + d, origin.y))];
    assert.deepEqual(resolveCueTargets(spinCues[0]!.cue, caster, undefined, crowd).map(a => a.id), ['s10', 's22', 's34', 's42', 's48']);
    assert.deepEqual(resolveCueTargets(spinCues[3]!.cue, caster, undefined, crowd).map(a => a.id), ['s10', 's22', 's34', 's42', 's48']);
  }

  // sovereign-pierce: 3x dome (r=56, cap 8) + 2x world-axis cross (±320 horiz, ±230 vert, halfWidth 24, cap 12)
  for (const facing of ['east', 'north'] as const) {
    const caster = actorAt('player', origin.x, origin.y, 'party', facing);
    const enemies = [
      actorAt('axis-close', origin.x + 40, origin.y), // dome + cross = 5 hits
      actorAt('cross-center-corner', origin.x + 24, origin.y + 24), // inside dome & BOTH cross arms -> still 5 hits (no double-count)
      actorAt('diag-close', origin.x + 25, origin.y + 25), // hypot = 35.36 <= 56, outside cross -> 3 hits
      actorAt('dome-edge', origin.x - 56, origin.y), // dome + cross = 5 hits
      actorAt('diag-outside-dome', origin.x - 40, origin.y + 40), // hypot = 56.57 > 56, outside cross -> 0 hits
      actorAt('horiz-edge', origin.x + 320, origin.y + 24), // cross only = 2 hits
      actorAt('horiz-past-len', origin.x + 321, origin.y), // 0 hits
      actorAt('horiz-past-width', origin.x + 200, origin.y + 25), // 0 hits
      actorAt('vert-edge', origin.x - 24, origin.y - 230), // cross only = 2 hits
      actorAt('vert-past-len', origin.x, origin.y + 231), // 0 hits
      actorAt('vert-past-width', origin.x + 25, origin.y - 150), // 0 hits
    ];
    const counts = new Map<string, number>();
    const runner = createSkillRunner({
      caster,
      enemies,
      onUnit: (_c, _s, _q, id) => counts.set(id, (counts.get(id) ?? 0) + 1),
    });
    const sovereign = battle.skills['sovereign-pierce']!;
    assert.equal(
      runner.controller.requestManualSkill({ id: 'sovereign-pierce', action: sovereign.action!, level: 1, manaCost: 90 }),
      'started',
    );
    runner.runUntilIdle();
    assert.equal(counts.get('axis-close'), 5, `facing ${facing}`);
    assert.equal(counts.get('cross-center-corner'), 5, `central intersection must not double-count (${facing})`);
    assert.equal(counts.get('diag-close'), 3, `facing ${facing}`);
    assert.equal(counts.get('dome-edge'), 5, `facing ${facing}`);
    assert.equal(counts.get('diag-outside-dome'), undefined, `facing ${facing}`);
    assert.equal(counts.get('horiz-edge'), 2, `facing ${facing}`);
    assert.equal(counts.get('horiz-past-len'), undefined, `facing ${facing}`);
    assert.equal(counts.get('horiz-past-width'), undefined, `facing ${facing}`);
    assert.equal(counts.get('vert-edge'), 2, `facing ${facing}`);
    assert.equal(counts.get('vert-past-len'), undefined, `facing ${facing}`);
    assert.equal(counts.get('vert-past-width'), undefined, `facing ${facing}`);
    runner.runtime.dispose();
  }

  // sovereign-pierce maxTargets: dome cap=8, cross cap=12
  {
    const caster = actorAt('player', origin.x, origin.y, 'party', 'south');
    const cues = skillUnitCues('sovereign-pierce');
    const domeCrowd = [caster, ...Array.from({ length: 10 }, (_, i) => actorAt(`d${i}`, origin.x + (i + 1) * 5, origin.y))];
    assert.equal(resolveCueTargets(cues[0]!.cue, caster, undefined, domeCrowd).length, 8);

    const crossCrowd = [caster, ...Array.from({ length: 15 }, (_, i) => actorAt(`c${i}`, origin.x + (i + 1) * 20, origin.y))];
    const crossHits = resolveCueTargets(cues[3]!.cue, caster, undefined, crossCrowd);
    assert.equal(crossHits.length, 12);
    assert.deepEqual(crossHits.map(a => a.id), Array.from({ length: 12 }, (_, i) => `c${i}`));
  }

  // no-target & immobilized castability for both spin-storm and sovereign-pierce
  for (const skillId of ['spin-storm', 'sovereign-pierce'] as const) {
    const skill = battle.skills[skillId]!;

    // 0 enemies on map -> casts immediately in place
    let movedEmpty = false;
    const emptyRunner = createSkillRunner({
      caster: actorAt('player', origin.x, origin.y, 'party', 'east'),
      enemies: [],
      onMoveToward: () => { movedEmpty = true; },
    });
    assert.equal(
      emptyRunner.controller.requestManualSkill({ id: skillId, action: skill.action!, level: 1, manaCost: 50 }),
      'started',
      `${skillId} casts with 0 enemies`,
    );
    assert.equal(emptyRunner.controller.actionState(), 'attacking');
    assert.equal(movedEmpty, false);
    assert.equal(emptyRunner.mana, 950);
    assert.equal(emptyRunner.controller.skillReady(skillId), false);
    emptyRunner.runtime.dispose();

    // Immobilized with distant selected target -> casts in place and keeps selected target intact
    let movedRooted = false;
    const rootedCaster: Combatant = { ...actorAt('player', origin.x, origin.y, 'party', 'east'), states: ['immobilized'] };
    const farEnemy = actorAt('far-boss', origin.x + 500, origin.y);
    const rootedRunner = createSkillRunner({
      caster: rootedCaster,
      enemies: [farEnemy],
      onMoveToward: () => { movedRooted = true; },
    });
    assert.equal(rootedRunner.controller.selectTarget('far-boss'), true);
    assert.equal(
      rootedRunner.controller.requestManualSkill({ id: skillId, action: skill.action!, level: 1, manaCost: 50 }),
      'started',
      `${skillId} casts while immobilized`,
    );
    assert.equal(rootedRunner.controller.actionState(), 'attacking');
    assert.equal(rootedRunner.controller.selectedTargetId(), 'far-boss');
    assert.equal(movedRooted, false);
    rootedRunner.runtime.dispose();
  }
});

test('NavigationWorld.hasLineOfAttack terrain walls and lineOfAttackBarrier obstacles block Lancer attacks, approach, and all 6 offensive skills', () => {
  // Map layout: 24x16 tiles (384x256px)
  // - Vertical terrain wall at col 6, rows 0..5 (x=96..112, y=0..96)
  // - Diagonal staircase cliff pinch at (col 14, row 2) and (col 15, row 3)
  const columns = 24;
  const rows = 16;
  const blocked = Array<boolean>(columns * rows).fill(false);
  for (let row = 0; row < 6; row++) blocked[row * columns + 6] = true;
  blocked[2 * columns + 14] = true;
  blocked[3 * columns + 15] = true;
  const map: CollisionMap = { name: 'lancer-loa-arena', tileSize: 16, columns, rows, blocked };
  const nav = new NavigationWorld(map);

  // Interactive barrier gate at (112, 160) blocking west->east in the lower corridor
  let gateClosed = true;
  const barrierGate: NavigationActor = {
    shape: () => ({ collision: { x: -8, y: -16, width: 16, height: 32 } }),
    position: () => ({ x: 112, y: 160 }),
    enabled: () => gateClosed,
    faction: () => 'neutral',
    content: () => true,
    blocksLineOfAttack: () => true,
  };
  // Non-barrier neutral prop (like a treasure box) at (112, 208) must NOT block LoA
  const chestProp: NavigationActor = {
    shape: () => ({ collision: { x: -8, y: -8, width: 16, height: 16 } }),
    position: () => ({ x: 112, y: 208 }),
    enabled: () => true,
    faction: () => 'neutral',
    content: () => true,
    blocksLineOfAttack: () => false,
  };
  nav.register(barrierGate);
  nav.register(chestProp);

  const hasLine = (from: Point, to: Point) => nav.hasLineOfAttack(from, to);

  // 1. Terrain wall blocks Lancer basic attack, auto-search, targeted skills, and all 6 AoE skill shapes
  {
    const caster = actorAt('player', 80, 48, 'party', 'east');
    const behindWall = actorAt('behind-wall', 124, 48); // dist=44px, within every Lancer hitbox
    const openFront = actorAt('open-front', 92, 52); // dx=12, dy=4 (x<96), clear LoA and inside every Lancer hitbox
    const pool = [caster, behindWall, openFront];

    const runner = createSkillRunner({ caster, enemies: [behindWall, openFront], hasLineOfAttack: hasLine });

    assert.equal(runner.controller.requestTarget('behind-wall'), 'no-target');
    assert.equal(runner.controller.actionState(), 'idle');

    // Auto-search skips enemy behind wall and picks visible enemy
    assert.equal(runner.controller.request(), 'started');
    assert.equal(runner.controller.selectedTargetId(), 'open-front');
    runner.controller.cancel(true);

    // Targeted active skills refuse wall-blocked target without spending mana or cooldown
    const manaBefore = runner.mana;
    for (const skillId of ['dragon-pierce', 'whirl-sweep', 'flurry-thrust', 'dragon-slam'] as const) {
      const skill = battle.skills[skillId]!;
      assert.equal(
        runner.controller.requestManualSkill({ id: skillId, action: skill.action!, level: 1, manaCost: 40 }, 'behind-wall'),
        'no-target',
        `${skillId} must reject wall-blocked target`,
      );
      assert.equal(runner.controller.skillReady(skillId), true, `${skillId} cooldown intact`);
    }
    assert.equal(runner.mana, manaBefore);
    runner.runtime.dispose();

    // Every Lancer offensive cue (basic steps 2/3 + all 6 active skills) hits openFront and excludes behindWall
    const cuesToCheck: Array<{ name: string; cue: Parameters<typeof resolveCueTargets>[0] }> = [
      { name: 'basic-step-2', cue: resolveBasicAttack(battle, lancerClass, undefined, 1).targeting! },
      { name: 'basic-step-3', cue: resolveBasicAttack(battle, lancerClass, undefined, 2).targeting! },
      { name: 'dragon-pierce', cue: skillUnitCues('dragon-pierce')[0]!.cue },
      { name: 'whirl-sweep-circle', cue: skillUnitCues('whirl-sweep')[0]!.cue },
      { name: 'whirl-sweep-sector', cue: skillUnitCues('whirl-sweep')[2]!.cue },
      { name: 'spin-storm-inner', cue: skillUnitCues('spin-storm')[0]!.cue },
      { name: 'spin-storm-outer', cue: skillUnitCues('spin-storm')[3]!.cue },
      { name: 'flurry-thrust-sector', cue: skillUnitCues('flurry-thrust')[0]!.cue },
      { name: 'flurry-thrust-line', cue: skillUnitCues('flurry-thrust')[2]!.cue },
      { name: 'dragon-slam', cue: skillUnitCues('dragon-slam')[0]!.cue },
      { name: 'sovereign-pierce-dome', cue: skillUnitCues('sovereign-pierce')[0]!.cue },
      { name: 'sovereign-pierce-cross', cue: skillUnitCues('sovereign-pierce')[3]!.cue },
    ];
    for (const { name, cue } of cuesToCheck) {
      const hits = resolveCueTargets(cue, caster, behindWall, pool, [], 0, undefined, undefined, hasLine).map(a => a.id);
      assert.deepEqual(hits, ['open-front'], `${name} must hit open-front and not pierce terrain wall`);
    }

    // Diagonal staircase cliff pinch blocks Lancer line & cross rays
    const pinchCaster = actorAt('pinch-caster', 248, 40, 'party', 'south');
    const pinchTarget = actorAt('pinch-target', 232, 56);
    assert.equal(hasLine(pinchCaster.position, pinchTarget.position), false);
    assert.deepEqual(
      resolveCueTargets(skillUnitCues('dragon-pierce')[0]!.cue, pinchCaster, pinchTarget, [pinchCaster, pinchTarget], [], 0, undefined, undefined, hasLine),
      [],
    );
  }

  // 2. Mid-approach cancellation when a barrier closes and obstructs line-of-attack
  {
    gateClosed = false;
    const caster = actorAt('player', 80, 160, 'party', 'east');
    const runnerTarget = actorAt('runner', 148, 160); // dist=68px (>55px), initially clear LoA through open gate
    const runner = createSkillRunner({ caster, enemies: [runnerTarget], hasLineOfAttack: hasLine });
    assert.equal(runner.controller.requestTarget('runner'), 'started');
    assert.equal(runner.controller.actionState(), 'approaching');

    // Barrier slams shut between caster and target while caster is stalled -> approach cancels immediately
    gateClosed = true;
    runner.controller.update();
    assert.equal(runner.controller.actionState(), 'idle', 'stalled obstructed approach must cancel instead of wall-locking');
    runner.runtime.dispose();
  }

  // 3. lineOfAttackBarrier gate toggles blocking vs non-barrier chest prop
  {
    const caster = actorAt('player', 80, 160, 'party', 'east');
    const behindGate = actorAt('behind-gate', 132, 160); // dist=52px <= 55px basic reach & <= 72px dragon-pierce
    const pierceCue = skillUnitCues('dragon-pierce')[0]!.cue;
    const crossCue = skillUnitCues('sovereign-pierce')[3]!.cue;
    const step2Cue = resolveBasicAttack(battle, lancerClass, undefined, 1).targeting!;

    assert.equal(hasLine(caster.position, behindGate.position), false);
    assert.deepEqual(resolveCueTargets(step2Cue, caster, undefined, [caster, behindGate], [], 0, undefined, undefined, hasLine), []);
    assert.deepEqual(resolveCueTargets(pierceCue, caster, behindGate, [caster, behindGate], [], 0, undefined, undefined, hasLine), []);
    assert.deepEqual(resolveCueTargets(crossCue, caster, undefined, [caster, behindGate], [], 0, undefined, undefined, hasLine), []);

    const blockedRunner = createSkillRunner({ caster, enemies: [behindGate], hasLineOfAttack: hasLine });
    assert.equal(blockedRunner.controller.requestTarget('behind-gate'), 'no-target');
    assert.equal(
      blockedRunner.controller.requestManualSkill(
        { id: 'dragon-pierce', action: battle.skills['dragon-pierce']!.action!, level: 1, manaCost: 38 },
        'behind-gate',
      ),
      'no-target',
    );
    blockedRunner.runtime.dispose();

    // Non-barrier neutral prop (blocksLineOfAttack=false) does NOT block Lancer attacks
    const chestCaster = actorAt('player', 80, 208, 'party', 'east');
    const behindChest = actorAt('behind-chest', 132, 208);
    assert.equal(hasLine(chestCaster.position, behindChest.position), true);
    assert.deepEqual(
      resolveCueTargets(pierceCue, chestCaster, behindChest, [chestCaster, behindChest], [], 0, undefined, undefined, hasLine).map(a => a.id),
      ['behind-chest'],
    );

    // Open barrier gate -> attacks and skills immediately pass through
    gateClosed = false;
    assert.equal(hasLine(caster.position, behindGate.position), true);
    assert.deepEqual(
      resolveCueTargets(step2Cue, caster, undefined, [caster, behindGate], [], 0, undefined, undefined, hasLine).map(a => a.id),
      ['behind-gate'],
    );
    assert.deepEqual(
      resolveCueTargets(pierceCue, caster, behindGate, [caster, behindGate], [], 0, undefined, undefined, hasLine).map(a => a.id),
      ['behind-gate'],
    );
    assert.deepEqual(
      resolveCueTargets(crossCue, caster, undefined, [caster, behindGate], [], 0, undefined, undefined, hasLine).map(a => a.id),
      ['behind-gate'],
    );
    const openRunner = createSkillRunner({ caster, enemies: [behindGate], hasLineOfAttack: hasLine });
    assert.equal(openRunner.controller.requestTarget('behind-gate'), 'started');
    assert.equal(openRunner.controller.actionState(), 'attacking');
    openRunner.runtime.dispose();
  }
});

test('polearm-reach UI skill detail lines match +8px (L1-L3) / +16px (L4-L8) range bonus and next-level previews', () => {
  const skill = battle.skills['polearm-reach']!;
  const compiled = compileSkillDisplay(skill.ranks);
  const expectedTexts = ['+8像素', '+8像素', '+8像素', '+16像素', '+16像素', '+16像素', '+16像素', '+16像素'] as const;

  for (let i = 0; i < expectedTexts.length; i++) {
    const rank = skill.ranks[i]!;
    const expectedText = expectedTexts[i]!;

    const authorEntries = skillDetailEntries(skill, rank);
    assert.equal(authorEntries[0]!.label, '长枪攻击距离增加：');
    assert.equal(authorEntries[0]!.text, expectedText, `author detail L${i + 1}`);

    const compiledEntries = skillDetailEntries(
      { display: compiled.display },
      { displayValues: compiled.displayValues[i]! },
    );
    assert.equal(compiledEntries[0]!.text, expectedText, `compiled detail L${i + 1}`);
  }

  const l0To1 = skillNextLevelPreview(skill.ranks, 0, skill.kind, skill.ranks.length, compiled.display);
  assert.deepEqual(
    { from: l0To1[0]!.from, to: l0To1[0]!.to },
    { from: '+0像素', to: '+8像素' },
  );

  const l1To2 = skillNextLevelPreview(skill.ranks, 1, skill.kind, skill.ranks.length, compiled.display);
  assert.deepEqual(
    { from: l1To2[0]!.from, to: l1To2[0]!.to },
    { from: '+8像素', to: '+8像素' },
  );

  const l3To4 = skillNextLevelPreview(skill.ranks, 3, skill.kind, skill.ranks.length, compiled.display);
  assert.deepEqual(
    { from: l3To4[0]!.from, to: l3To4[0]!.to },
    { from: '+8像素', to: '+16像素' },
  );

  const l4To5 = skillNextLevelPreview(skill.ranks, 4, skill.kind, skill.ranks.length, compiled.display);
  assert.deepEqual(
    { from: l4To5[0]!.from, to: l4To5[0]!.to },
    { from: '+16像素', to: '+16像素' },
  );
});

test('line areaShape ranks rear-slack targets strictly after forward targets on dragon-pierce and flurry-thrust', () => {
  const origin = { x: 250, y: 250 };
  const pierceCue = skillUnitCues('dragon-pierce')[0]!.cue;
  const flurryLineCue = skillUnitCues('flurry-thrust')[2]!.cue;

  for (const facing of CARDINALS) {
    const caster = actorAt('player', origin.x, origin.y, 'party', facing);

    // dragon-pierce (cap 2): rear-slack enemy (-8, 0) must not steal a slot from 2 front enemies (+20, 0) & (+50, 0)
    const pierceFullFront = [
      caster,
      relativeActor(origin, facing, 'rear-8', -8, 0),
      relativeActor(origin, facing, 'front-50', 50, 0),
      relativeActor(origin, facing, 'front-20', 20, 0),
    ];
    assert.deepEqual(
      resolveCueTargets(pierceCue, caster, undefined, pierceFullFront).map(a => a.id),
      ['front-20', 'front-50'],
      `dragon-pierce cap=2 keeps both front enemies ahead of rear slack (${facing})`,
    );

    // dragon-pierce (cap 2): with only 1 front enemy (+20, 0) and 1 rear-slack enemy (-8, 0), both are still hit (front first)
    const pierceSpareSlot = [
      caster,
      relativeActor(origin, facing, 'rear-8', -8, 0),
      relativeActor(origin, facing, 'front-20', 20, 0),
    ];
    assert.deepEqual(
      resolveCueTargets(pierceCue, caster, undefined, pierceSpareSlot).map(a => a.id),
      ['front-20', 'rear-8'],
      `dragon-pierce still hits rear slack when a slot remains (${facing})`,
    );

    // dragon-pierce (cap 2): closer rear-slack target beats farther rear-slack target for remaining slot,
    // and extreme forward corner (+72, 18) still outranks closest rear-slack target (-1, 0)
    const pierceRearOrder = [
      caster,
      relativeActor(origin, facing, 'rear-8', -8, 0),
      relativeActor(origin, facing, 'rear-3', -3, 0),
      relativeActor(origin, facing, 'front-20', 20, 0),
    ];
    assert.deepEqual(
      resolveCueTargets(pierceCue, caster, undefined, pierceRearOrder).map(a => a.id),
      ['front-20', 'rear-3'],
      `dragon-pierce ranks closer rear target ahead of farther rear target (${facing})`,
    );
    const pierceCornerVsNearRear = [
      caster,
      relativeActor(origin, facing, 'rear-1', -1, 0),
      relativeActor(origin, facing, 'front-corner', 72, 18),
      relativeActor(origin, facing, 'front-20', 20, 0),
    ];
    assert.deepEqual(
      resolveCueTargets(pierceCue, caster, undefined, pierceCornerVsNearRear).map(a => a.id),
      ['front-20', 'front-corner'],
      `dragon-pierce farthest forward corner still beats closest rear slack (${facing})`,
    );

    // dragon-pierce with polearm-reach L4 (+16px -> length 88): extended forward corner still beats rear slack
    const pierceExtended = [
      caster,
      relativeActor(origin, facing, 'rear-1', -1, 0),
      relativeActor(origin, facing, 'front-ext-corner', 88, 18),
      relativeActor(origin, facing, 'front-20', 20, 0),
    ];
    assert.deepEqual(
      resolveCueTargets(pierceCue, caster, undefined, pierceExtended, [], 2).map(a => a.id),
      ['front-20', 'front-ext-corner'],
      `dragon-pierce extended forward corner (+16px) still beats rear slack (${facing})`,
    );

    // flurry-thrust frame 12 (cap 3): rear-slack enemy (-8, 0) must not steal a slot from 3 front enemies
    const flurryFullFront = [
      caster,
      relativeActor(origin, facing, 'rear-8', -8, 0),
      relativeActor(origin, facing, 'front-70', 70, 0),
      relativeActor(origin, facing, 'front-45', 45, 0),
      relativeActor(origin, facing, 'front-20', 20, 0),
    ];
    assert.deepEqual(
      resolveCueTargets(flurryLineCue, caster, undefined, flurryFullFront).map(a => a.id),
      ['front-20', 'front-45', 'front-70'],
      `flurry-thrust frame 12 cap=3 keeps all 3 front enemies ahead of rear slack (${facing})`,
    );

    // flurry-thrust frame 12 (cap 3): spare slots still hit rear slack, ordered front-first then closer-rear-first
    const flurrySpareSlot = [
      caster,
      relativeActor(origin, facing, 'rear-8', -8, 0),
      relativeActor(origin, facing, 'front-20', 20, 0),
    ];
    assert.deepEqual(
      resolveCueTargets(flurryLineCue, caster, undefined, flurrySpareSlot).map(a => a.id),
      ['front-20', 'rear-8'],
      `flurry-thrust frame 12 still hits rear slack when slots remain (${facing})`,
    );
    const flurryTwoFrontTwoRear = [
      caster,
      relativeActor(origin, facing, 'rear-8', -8, 0),
      relativeActor(origin, facing, 'rear-2', -2, 0),
      relativeActor(origin, facing, 'front-50', 50, 0),
      relativeActor(origin, facing, 'front-20', 20, 0),
    ];
    assert.deepEqual(
      resolveCueTargets(flurryLineCue, caster, undefined, flurryTwoFrontTwoRear).map(a => a.id),
      ['front-20', 'front-50', 'rear-2'],
      `flurry-thrust frame 12 fills remaining slot with closer rear target (${facing})`,
    );
  }
});
