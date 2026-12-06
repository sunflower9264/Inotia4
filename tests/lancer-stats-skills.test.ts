import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import type { StoryApp } from '../src/app.ts';
import {
  parseBattle,
  parseCharacterStats,
  parseItemCatalog,
  parseStoryClasses,
  parseWardrobe,
} from '../src/application/content-validation.ts';
import { resolveBasicAttack } from '../src/domain/basic-attack.ts';
import type { BattleStatKey } from '../src/domain/battle-semantics.ts';
import { LOGIC_FRAME_MS, type BattleCatalog, type EnemyDefinition, type SkillAction } from '../src/domain/battle.ts';
import type { Campaign } from '../src/domain/campaign.ts';
import {
  BattleCharacter,
  calculateCharacter,
  effectiveCharacterPanel,
  type PrimaryAttributes,
} from '../src/domain/character-stats.ts';
import { CombatActionDispatcher } from '../src/domain/combat-action-dispatcher.ts';
import { CombatConditions } from '../src/domain/combat-conditions.ts';
import { CombatCooldownStore } from '../src/domain/combat-cooldowns.ts';
import { CombatResourceRecovery, RESOURCE_RECOVERY_INTERVAL_MS } from '../src/domain/combat-resources.ts';
import { CombatRuntime } from '../src/domain/combat-runtime.ts';
import {
  FULL_ATTACK_SPEED_RATE,
  attackCycleFrames,
  basicAttackFrames,
  combatMovementSpeed,
} from '../src/domain/combat-tempo.ts';
import { executeSkillUnits } from '../src/domain/combat-unit-execution.ts';
import { CombatController, type ActionPlayback, type Combatant } from '../src/domain/combat.ts';
import { plainDescription } from '../src/domain/description-text.ts';
import { baseOffhandAttackChance, chooseDualWield } from '../src/domain/dual-wield.ts';
import { calculateEnemy, type EnemySnapshot } from '../src/domain/enemy-stats.ts';
import type { ItemInstance } from '../src/domain/items.ts';
import { memberCombatModifiers, partyCombatModifiers } from '../src/domain/party-combat.ts';
import { passiveModifiers } from '../src/domain/passive-skills.ts';
import { rollPhysicalHit, type PhysicalFighter } from '../src/domain/physical-hit.ts';
import { Session } from '../src/domain/session.ts';
import { compileSkillDisplay, formatSkillDetail, skillDetailEntries } from '../src/domain/skill-display.ts';
import { learnedSkillReactions, resolveSkillReactions } from '../src/domain/skill-reactions.ts';
import { StorySkillProgression } from '../src/domain/story-skills.ts';
import { installSessionRuntime } from '../src/session-handover.ts';
import type { LifecycleWorldScene, SessionRuntimeContext } from '../src/session-lifecycle-types.ts';
import { skillDescriptionParts, skillNextLevelPreview } from '../src/ui/skill-detail-lines.ts';
import {
  createCombatTestHarness,
  createTestEnemy,
  createTestMember,
  type TestEnemyState,
} from './support/combat-test-harness.ts';
import { createTestWorldScene } from './support/world-scene-fixture.ts';

const readJson = (file: string): unknown =>
  JSON.parse(fs.readFileSync(new URL(`../public/content/${file}`, import.meta.url), 'utf8'));

const statsCatalog = parseCharacterStats(readJson('character-stats.json'));
const itemCatalog = parseItemCatalog(readJson('items.json'));
const wardrobeCatalog = parseWardrobe(readJson('wardrobe.json'));
const battleCatalog: BattleCatalog = parseBattle(readJson('battle.json'), wardrobeCatalog);
const storyClasses = parseStoryClasses(readJson('story-classes.json'));

const ZERO_ALLOCATION: PrimaryAttributes = {
  strength: 0,
  dexterity: 0,
  vitality: 0,
  intelligence: 0,
  mentality: 0,
};

const BOX = { x: -8, y: -8, width: 16, height: 16 } as const;

function cleanWeaponInstance(itemId: string, baseAttack?: number, magicPercent = 0): ItemInstance {
  const def = statsCatalog.equipment[itemId];
  assert.ok(def, `equipment definition missing: ${itemId}`);
  return {
    id: `inst-${itemId}`,
    item: itemId,
    quantity: 1,
    enhancement: 0,
    gems: [],
    numbers: {
      baseAttack: baseAttack ?? def.attack,
      baseDefense: def.defense,
      magicPercent,
      modifiers: [],
      gemModifiers: [],
      sockets: 0,
      enhancementUses: 0,
    },
  };
}

function createLancerProgression(level = 1) {
  const hero = new BattleCharacter('lancer', statsCatalog, itemCatalog);
  const skills = new StorySkillProgression(hero, battleCatalog);
  hero.setSkillUseHandler((item, skillId) => skills.applyItem(item, skillId));
  while (hero.level < level) {
    const needed = hero.catalog.experience[hero.level - 1];
    assert.equal(typeof needed, 'number', `missing exp threshold at level ${hero.level}`);
    hero.addExperience(needed!);
  }
  return { hero, skills };
}

function advanceSkillToLevel(skills: StorySkillProgression, skillId: string, targetLevel: number): void {
  const skill = battleCatalog.skills[skillId]!;
  while (skills.level(skillId) < targetLevel) {
    if (skills.level(skillId) < skill.normalMaxLevel) {
      skills.learn(skillId);
    } else {
      skills.book(skillId);
    }
  }
  assert.equal(skills.level(skillId), targetLevel);
}

function snapshotFromEnemy(enemy: TestEnemyState): EnemySnapshot {
  const calc = calculateEnemy(enemy.definition, { level: enemy.level, elite: enemy.elite });
  return {
    ...calc,
    id: enemy.definition.id,
    name: enemy.definition.name,
    health: enemy.health,
    mana: enemy.mana,
  };
}

function createZeroDefenseSnapshot(
  enemy: TestEnemyState,
  overrides: Partial<EnemySnapshot> = {},
): EnemySnapshot {
  return {
    id: enemy.definition.id,
    name: enemy.definition.name,
    level: enemy.level,
    sceneLevel: false,
    elite: false,
    partySize: 1,
    health: enemy.health,
    maxHealth: enemy.maxHealth,
    mana: enemy.mana,
    maxMana: enemy.maxMana,
    physicalAttack: 10,
    magicAttack: 0,
    defense: 0,
    defenseRate: 0,
    physicalResistanceBonus: 0,
    hitBase: 100,
    hitBonus: 0,
    hitRate: 100,
    evasionBase: 0,
    evasionBonus: 0,
    evasionRate: 0,
    criticalRate: 0,
    criticalResistance: 0,
    criticalDamage: 1000,
    criticalDamageResistance: 0,
    weaponBlock: 0,
    shieldBlock: 0,
    physicalResistance: 0,
    magicResistance: 0,
    baseExperience: 0,
    experience: 0,
    ...overrides,
  };
}

function dispatchSkillAction(
  harness: ReturnType<typeof createCombatTestHarness>,
  caster: Combatant,
  target: Combatant | undefined,
  combatants: Combatant[],
  skillId: string,
  level: number,
): void {
  const skill = battleCatalog.skills[skillId]!;
  const action = skill.action!;
  const dispatcher = new CombatActionDispatcher({
    runtime: new CombatRuntime(() => 0),
    catalog: battleCatalog,
    actor: id => combatants.find(c => c.id === id),
    candidates: () => combatants,
    random: () => 0.9,
    viewport: () => ({ width: 320, height: 213 }),
    pose: () => {},
    effect: () => {},
    flight: () => {},
    screen: () => {},
    notify: () => {},
    canSummonAt: () => true,
    nearestSummonSpot: (_p, _b, pref) => pref,
    beginSummons: () => {},
    summon: () => undefined,
  });

  const playback: ActionPlayback = {
    caster,
    target,
    basicAttack: null,
    skill: { id: skillId, level, action },
    facing: caster.facing ?? 'east',
  };
  const maxEventFrame = action.events.reduce((max, ev) => Math.max(max, ev.frame), 0);
  for (let frame = 0; frame <= maxEventFrame; frame++) {
    dispatcher.frame(
      playback,
      frame,
      () => {},
      arrival =>
        executeSkillUnits(
          {
            casterId: caster.id,
            skill: { id: skillId, level, action },
            cues: arrival.event.cues,
            origin: arrival.impactCenter,
            launchOrigin: arrival.launchOrigin,
            transitionKind: arrival.transitionKind,
            selectedTargetId: arrival.selectedTargetId,
            facing: arrival.facing ?? playback.facing,
          },
          {
            actor: id => combatants.find(c => c.id === id),
            candidates: () => combatants,
            partySlots: () => harness.settlement.partyBuffSlots(),
            rangeBonusUnits: id => harness.stats.actorAttribute(id, 'attackRangeBonusUnits'),
            healScore: id => harness.settlement.healScoreFor(id),
            healCandidates: () => harness.settlement.healCandidates(),
            currentTargetId: () => target?.id,
            prepareUnit: start => harness.settlement.prepareSkillUnit(start),
            unit: hit => harness.settlement.skillUnit(hit),
            runUnitSequence: work => harness.hitResolution.run(work),
          },
        ),
    );
  }
}

test('lancer initial stats, basic-spear derivation and 650‰ STR / 500‰ DEX / 1000‰ INT&MEN spear scaling', () => {
  const storyLancer = storyClasses.classes.find(c => c.id === 'lancer')!;
  assert.deepEqual(
    storyLancer.attributes.map(a => a.value),
    [12, 13, 11, 5, 6],
  );

  const unarmed = calculateCharacter(statsCatalog, itemCatalog, 'lancer', 1, ZERO_ALLOCATION, {});
  assert.deepEqual(unarmed.attributes, {
    strength: 12,
    dexterity: 13,
    vitality: 11,
    intelligence: 5,
    mentality: 6,
  });
  assert.equal(unarmed.maxHealth, 1592);
  assert.equal(unarmed.maxMana, 200);
  assert.equal(unarmed.physicalAttack, 12);
  assert.equal(unarmed.magicAttack, 0);
  assert.equal(unarmed.baseDefense, 11);
  assert.equal(unarmed.defense, 11);
  assert.equal(unarmed.physicalResistance, 120);
  assert.equal(unarmed.hitBase, 76);
  assert.equal(unarmed.hitBonus, 0);
  assert.equal(unarmed.hitRate, 957);
  assert.equal(unarmed.evasionBase, 13);
  assert.equal(unarmed.evasionBonus, 0);
  assert.equal(unarmed.evasionRate, 175);
  assert.equal(unarmed.criticalRate, 30);
  assert.equal(unarmed.criticalDamage, 1000);
  assert.equal(unarmed.weaponBlock, 30);
  assert.equal(unarmed.shieldBlock, 0);
  assert.equal(unarmed.offhandShield, false);

  const basicSpear = cleanWeaponInstance('basic-spear', 10, 80);
  const withSpear = calculateCharacter(statsCatalog, itemCatalog, 'lancer', 1, ZERO_ALLOCATION, {
    'main-hand': basicSpear,
  });
  assert.equal(withSpear.physicalAttack, 23);
  assert.equal(withSpear.magicAttack, 19);
  assert.equal(withSpear.criticalRate, 65);
  assert.equal(withSpear.hitBase, 76);
  assert.equal(withSpear.hitBonus, 30);
  assert.equal(withSpear.hitRate, 987);
  assert.equal(withSpear.evasionRate, 175);

  // STR 650‰ truncation step check: 12->7 (PA 23), 13->8 (PA 24), 14->9 (PA 25), 15->9 (PA 25), 16->10 (PA 26)
  for (const [addedStr, expectedPa] of [
    [0, 23],
    [1, 24],
    [2, 25],
    [3, 25],
    [4, 26],
  ] as const) {
    const stepPanel = calculateCharacter(
      statsCatalog,
      itemCatalog,
      'lancer',
      1,
      { ...ZERO_ALLOCATION, strength: addedStr },
      { 'main-hand': basicSpear },
    );
    assert.equal(stepPanel.physicalAttack, expectedPa, `STR=${12 + addedStr}`);
  }

  const allocated: PrimaryAttributes = {
    strength: 101,
    dexterity: 88,
    vitality: 0,
    intelligence: 35,
    mentality: 24,
  };
  const weaponScalingCases: readonly [string | undefined, number, number][] = [
    [undefined, 106, 0],
    ['basic-spear', 123, 70],
    ['basic-greatsword', 129, 70],
    ['basic-longsword', 117, 70],
    ['basic-dagger', 106, 70],
    ['basic-staff', 106, 42],
    ['basic-orb', 106, 46],
  ];
  for (const [weaponId, expectedPhys, expectedMagic] of weaponScalingCases) {
    const equipped = weaponId ? { 'main-hand': cleanWeaponInstance(weaponId, 0, 0) } : {};
    const panel = calculateCharacter(statsCatalog, itemCatalog, 'lancer', 60, allocated, equipped);
    assert.equal(panel.physicalAttack, expectedPhys, `physicalAttack with ${weaponId ?? 'unarmed'}`);
    assert.equal(panel.magicAttack, expectedMagic, `magicAttack with ${weaponId ?? 'unarmed'}`);
  }

  const endGameAlloc: PrimaryAttributes = {
    strength: 312,
    dexterity: 208,
    vitality: 0,
    intelligence: 0,
    mentality: 0,
  };
  const lv105Std = calculateCharacter(statsCatalog, itemCatalog, 'lancer', 105, endGameAlloc, {
    'main-hand': cleanWeaponInstance('sovereign-dragon-spear', 226, 80),
  });
  assert.equal(lv105Std.physicalAttack, 546);
  assert.equal(lv105Std.hitBase, 908);
  assert.equal(lv105Std.hitBonus, 58);
  assert.equal(lv105Std.criticalRate, 98);
  const masteryL8 = passiveModifiers(battleCatalog, 'lancer', { levels: { 'spear-mastery': 8 } }, 'spear');
  const withMasteryStd = effectiveCharacterPanel(lv105Std, 105, masteryL8);
  assert.equal(withMasteryStd.physicalAttack, 666);
  assert.equal(withMasteryStd.hitBonus, 183);

  const lv105Max = calculateCharacter(statsCatalog, itemCatalog, 'lancer', 105, endGameAlloc, {
    'main-hand': cleanWeaponInstance('sovereign-dragon-spear', 310, 80),
  });
  assert.equal(lv105Max.physicalAttack, 630);
  assert.equal(effectiveCharacterPanel(lv105Max, 105, masteryL8).physicalAttack, 768);
});

test('lancer two-handed spear excludes offhand shield, dual-wield and two-hand-damage aura, and crosses tank threat threshold in plate', () => {
  assert.equal(itemCatalog.dualWieldClasses.includes('lancer'), false);
  assert.equal(baseOffhandAttackChance('lancer', 'dagger', 'leather', itemCatalog.dualWieldClasses), 0);
  assert.equal(
    chooseDualWield('lancer', true, { random: () => 0, chance: () => 500 }, itemCatalog.dualWieldClasses),
    false,
  );
  assert.deepEqual(partyCombatModifiers({ 'two-hand-damage': 100 }, 'spear', '', 100, 100), []);
  assert.deepEqual(partyCombatModifiers({ 'two-hand-damage': 100 }, 'two-handed', '', 100, 100), [
    { attribute: 'physicalDamageRate', operation: { kind: 'add', amount: 100 } },
  ]);

  const { hero, skills } = createLancerProgression(20);
  advanceSkillToLevel(skills, 'spear-mastery', 4);
  advanceSkillToLevel(skills, 'polearm-reach', 1);
  hero.bag.add('basic-spear');
  hero.bag.add('wooden-shield');
  hero.bag.add('leather-armor');
  hero.bag.add('chain-mail');

  const spearEntry = hero.bag.entries.find(e => e.item === 'basic-spear')!;
  const shieldEntry = hero.bag.entries.find(e => e.item === 'wooden-shield')!;
  const leatherEntry = hero.bag.entries.find(e => e.item === 'leather-armor')!;
  const plateEntry = hero.bag.entries.find(e => e.item === 'chain-mail')!;

  const harness = createCombatTestHarness({
    battleCatalog,
    items: itemCatalog,
    wardrobe: wardrobeCatalog,
    characterStats: statsCatalog,
    hero,
    members: new Map([['player', hero]]),
    sessionSkills: () => skills,
  });

  hero.bag.equip(spearEntry.id, 'main-hand');
  assert.equal(harness.stats.isTwoHanded('player'), true);
  assert.equal(harness.stats.actorAttribute('player', 'offhandAttackChance'), 0);
  assert.equal(harness.stats.actorAttribute('player', 'attackRangeBonusUnits'), 1);
  assert.equal(hero.panel.offhandShield, false);
  assert.equal(hero.panel.shieldBlock, 0);
  assert.equal(harness.stats.actorAttribute('player', 'threatGenerationRate'), 1300);
  assert.equal(harness.stats.isTankRole('player'), false);

  hero.bag.equip(leatherEntry.id, 'body');
  assert.equal(harness.stats.actorAttribute('player', 'threatGenerationRate'), 1300);
  assert.equal(harness.stats.isTankRole('player'), false);

  hero.bag.equip(plateEntry.id, 'body');
  assert.equal(harness.stats.actorAttribute('player', 'threatGenerationRate'), 1500);
  assert.equal(harness.stats.isTankRole('player'), true);

  // Equipping a shield auto-unequips the 2H spear, disables spear passives, activates shieldBlock and raises threat
  hero.bag.equip(shieldEntry.id, 'off-hand');
  assert.equal(hero.bag.equipment['main-hand'], undefined);
  assert.equal(harness.stats.isTwoHanded('player'), false);
  assert.equal(harness.stats.actorAttribute('player', 'attackRangeBonusUnits'), 0);
  assert.equal(hero.panel.offhandShield, true);
  assert.equal(hero.panel.shieldBlock, 120);
  assert.equal(harness.stats.actorAttribute('player', 'threatGenerationRate'), 2000);
  assert.equal(harness.stats.isTankRole('player'), true);

  hero.bag.unequip('body');
  assert.equal(harness.stats.actorAttribute('player', 'threatGenerationRate'), 1800);
  assert.equal(harness.stats.isTankRole('player'), true);

  hero.bag.equip(spearEntry.id, 'main-hand');
  assert.equal(hero.bag.equipment['off-hand'], undefined);
  assert.equal(hero.panel.shieldBlock, 0);
  assert.equal(harness.stats.actorAttribute('player', 'attackRangeBonusUnits'), 1);
  assert.equal(harness.stats.actorAttribute('player', 'threatGenerationRate'), 1300);
  assert.equal(harness.stats.isTankRole('player'), false);
});

test('lancer 3-hit basic attack cadence scales with attackSpeedRate, clamps at strikeFrame + 1, and settles spear-thrust damage', () => {
  const lancerClass = battleCatalog.classes.find(c => c.id === 'lancer')!;
  const comboSteps = [0, 1, 2].map(step => resolveBasicAttack(battleCatalog, lancerClass, undefined, step));

  assert.deepEqual(
    comboSteps.map(s => [s.cycleFrames, s.strikeFrame]),
    [
      [8, 3],
      [7, 3],
      [8, 3],
    ],
  );
  assert.deepEqual(
    comboSteps.map(s => basicAttackFrames(s, FULL_ATTACK_SPEED_RATE)),
    [8, 7, 8],
  );
  assert.deepEqual(
    comboSteps.map(s => basicAttackFrames(s, 1240)),
    [7, 6, 7],
  );
  assert.deepEqual(
    comboSteps.map(s => basicAttackFrames(s, 1370)),
    [6, 5, 6],
  );
  assert.deepEqual(
    comboSteps.map(s => basicAttackFrames(s, 1470)),
    [5, 4, 5],
  );
  assert.deepEqual(
    comboSteps.map(s => basicAttackFrames(s, 2500)),
    [4, 4, 4],
  );
  assert.deepEqual(
    comboSteps.map(s => basicAttackFrames(s, 780)),
    [9, 8, 9],
  );

  const conditions = new CombatConditions();
  const galeUnit = battleCatalog.skills['gale-stance']!.action!.combatUnits![0]!;
  assert.equal(galeUnit.effect, 'buff');
  const galeL8 = galeUnit.ranks[7]!;
  conditions.applyBuff('player', galeUnit.buff, galeL8.strength, galeL8.effect, 'player');
  const speedRate = conditions.attribute('player', 'attackSpeedRate', FULL_ATTACK_SPEED_RATE);
  assert.equal(speedRate, 1470);

  let nowFrame = 0;
  let onComplete: (() => void) | undefined;
  const caster: Combatant = { id: 'player', team: 'party', position: { x: 100, y: 100 }, bounds: BOX, facing: 'east' };
  const target: Combatant = { id: 'enemy', team: 'hostile', position: { x: 140, y: 100 }, bounds: BOX, facing: 'west' };
  const cooldowns = new CombatCooldownStore(() => nowFrame);

  const selectedSteps: number[] = [];
  const controller = new CombatController('player', comboSteps[0]!, {
    cooldowns: cooldowns.forActor('player'),
    actor: id => (id === 'player' ? caster : id === 'enemy' ? target : undefined),
    candidates: () => [caster, target],
    facing: () => 'east',
    moveToward: () => {
      throw new Error('target already within spear reach');
    },
    stop: () => {},
    canStand: () => true,
    relocate: () => {},
    selectBasicAttack: (_normal, step) => {
      selectedSteps.push(step);
      return resolveBasicAttack(battleCatalog, lancerClass, undefined, step);
    },
    play: (action, _onFrame, done) => {
      action.getAttackSpeedRate = () => conditions.attribute('player', 'attackSpeedRate', FULL_ATTACK_SPEED_RATE);
      onComplete = done;
      return () => {};
    },
    frame: () => {},
    clearEffects: () => {},
  });
  controller.useClock(() => nowFrame);

  assert.equal(controller.requestTarget('enemy'), 'started');
  nowFrame = 4;
  onComplete!();
  assert.equal(controller.requestTarget('enemy'), 'busy');
  nowFrame = 5;
  assert.equal(controller.requestTarget('enemy'), 'started');
  nowFrame = 8;
  onComplete!();
  assert.equal(controller.requestTarget('enemy'), 'busy');
  nowFrame = 9;
  assert.equal(controller.requestTarget('enemy'), 'started');
  assert.deepEqual(selectedSteps, [0, 1, 2]);

  // Basic attack settlement: spear-mastery PA scaling + focus-edge criticalRate apply,
  // while dragon-spirit + focus-edge skillDamageBonus does NOT inflate basic attack damage.
  const basicMember = createTestMember({
    id: 'player',
    classId: 'lancer',
    level: 20,
    panel: {
      physicalAttack: 100,
      hitBase: 1000,
      hitBonus: 1000,
      criticalRate: 65,
      criticalDamage: 1000,
      attributes: { strength: 12, dexterity: 13, vitality: 11, intelligence: 5, mentality: 6 },
    },
    skillLevels: {
      'spear-mastery': 8,
      'polearm-reach': 8,
      'piercing-momentum': 8,
      'dragon-spirit': 8,
    },
    equipmentItems: { 'main-hand': 'basic-spear' },
  });
  const enemyDef = battleCatalog.enemies.find(e => e.id === 'enemy-maggot-1')!;
  const dummy = createTestEnemy({ key: 'dummy', definition: enemyDef, level: 20, health: 50_000, maxHealth: 50_000 });
  let roll = 0.99;
  const basicHarness = createCombatTestHarness({
    battleCatalog,
    items: itemCatalog,
    wardrobe: wardrobeCatalog,
    characterStats: statsCatalog,
    hero: basicMember,
    members: new Map([['player', basicMember]]),
    enemies: new Map([['dummy', dummy]]),
    memberActorDefinition: () => lancerClass.actor,
    random: () => roll,
    statsOverrides: {
      enemySnapshot: id => (id === 'dummy' ? createZeroDefenseSnapshot(dummy) : undefined),
    },
    settlementOverrides: {
      enemySnapshot: id => (id === 'dummy' ? createZeroDefenseSnapshot(dummy) : undefined),
    },
  });

  const focusUnit = battleCatalog.skills['focus-edge']!.action!.combatUnits![0]!;
  assert.equal(focusUnit.effect, 'buff');
  basicHarness.settlement.applyActorBuff('player', focusUnit.buff, focusUnit.ranks[7]!.strength, focusUnit.ranks[7]!.effect, 'player');

  // PA = trunc(100 * 1220 / 1000) = 122; skillDamageBonus = 640 ignored on basic attack; critRate = 390
  roll = 390 / 1000;
  basicHarness.settlement.attackContact({ casterId: 'player', targetId: 'dummy', basicAttack: comboSteps[0]! });
  assert.equal(basicHarness.log.hits.at(-1)!.hit.kind, 'hit');
  assert.equal(basicHarness.log.hits.at(-1)!.hit.damage, 122);

  // Critical basic attack uses focus-edge + polearm-reach critRate (390) and piercing-momentum critDamage (1580 -> 258%)
  roll = 389 / 1000;
  basicHarness.settlement.attackContact({ casterId: 'player', targetId: 'dummy', basicAttack: comboSteps[0]! });
  assert.equal(basicHarness.log.hits.at(-1)!.hit.kind, 'critical');
  assert.equal(basicHarness.log.hits.at(-1)!.hit.damage, 314);
});

test('all 6 lancer passives match exact L1..L8 curves, enforce spear vs always gating and never mutate maxHealth/maxMana', () => {
  const expectedCurves = [
    {
      id: 'spear-mastery',
      spearGated: true,
      units: [
        { attr: 'physicalAttack', kind: 'increase-thousandth', values: [60, 85, 110, 140, 160, 180, 200, 220] },
        { attr: 'hitBonus', kind: 'add', values: [35, 50, 65, 85, 95, 105, 115, 125] },
      ],
    },
    {
      id: 'polearm-reach',
      spearGated: true,
      units: [
        { attr: 'attackRangeBonusUnits', kind: 'add', values: [1, 1, 1, 2, 2, 2, 2, 2] },
        { attr: 'criticalRate', kind: 'add', values: [30, 45, 60, 75, 85, 95, 105, 120] },
      ],
    },
    {
      id: 'shaft-parry',
      spearGated: false,
      units: [
        { attr: 'weaponBlock', kind: 'add', values: [45, 65, 85, 110, 125, 140, 155, 170] },
        { attr: 'physicalResistanceBonus', kind: 'add', values: [25, 40, 55, 75, 85, 95, 105, 115] },
      ],
    },
    {
      id: 'piercing-momentum',
      spearGated: false,
      units: [
        { attr: 'criticalDamage', kind: 'add', values: [150, 220, 290, 380, 430, 480, 530, 580] },
        { attr: 'armorBreakChance', kind: 'add', values: [50, 70, 90, 120, 135, 150, 165, 180] },
      ],
    },
    {
      id: 'coiling-dragon-footwork',
      spearGated: false,
      units: [
        { attr: 'evasionBonus', kind: 'add', values: [40, 60, 80, 105, 120, 135, 150, 165] },
        { attr: 'criticalResistance', kind: 'add', values: [40, 60, 80, 100, 115, 130, 145, 160] },
      ],
    },
    {
      id: 'dragon-spirit',
      spearGated: false,
      units: [
        { attr: 'skillDamageBonus', kind: 'add', values: [60, 90, 125, 165, 190, 215, 240, 270] },
        { attr: 'manaRecoveryPerPulse', kind: 'add', values: [4, 6, 8, 11, 13, 15, 17, 20] },
      ],
    },
  ] as const;

  for (const spec of expectedCurves) {
    for (let rank = 1; rank <= 8; rank++) {
      const expected = spec.units.map(u => ({
        attribute: u.attr,
        operation:
          u.kind === 'increase-thousandth'
            ? { kind: 'increase-thousandth' as const, ratePerThousand: u.values[rank - 1]! }
            : { kind: 'add' as const, amount: u.values[rank - 1]! },
      }));
      assert.deepEqual(
        passiveModifiers(battleCatalog, 'lancer', { levels: { [spec.id]: rank } }, 'spear'),
        expected,
        `${spec.id} L${rank} with spear`,
      );
      for (const nonSpear of ['unarmed', 'longsword', 'two-handed', 'dagger', 'mace']) {
        assert.deepEqual(
          passiveModifiers(battleCatalog, 'lancer', { levels: { [spec.id]: rank } }, nonSpear),
          spec.spearGated ? [] : expected,
          `${spec.id} L${rank} with ${nonSpear}`,
        );
      }
    }
  }

  const { hero, skills } = createLancerProgression(105);
  hero.bag.add('basic-spear');
  const spearEntry = hero.bag.entries.find(e => e.item === 'basic-spear')!;
  hero.bag.equip(spearEntry.id, 'main-hand');

  const basePanel = hero.panel;
  const baseMaxHealth = basePanel.maxHealth;
  const baseMaxMana = basePanel.maxMana;
  const harness = createCombatTestHarness({
    battleCatalog,
    items: itemCatalog,
    wardrobe: wardrobeCatalog,
    characterStats: statsCatalog,
    hero,
    members: new Map([['player', hero]]),
    sessionSkills: () => skills,
  });

  for (const spec of expectedCurves) {
    advanceSkillToLevel(skills, spec.id, 8);
    const effective = effectiveCharacterPanel(hero.panel, hero.level, harness.stats.partyPassives('player'));
    assert.equal(effective.maxHealth, baseMaxHealth, `${spec.id} must not mutate maxHealth`);
    assert.equal(effective.maxMana, baseMaxMana, `${spec.id} must not mutate maxMana`);
    assert.deepEqual(harness.stats.readResourceCapacities('player'), {
      maxHealth: baseMaxHealth,
      maxMana: baseMaxMana,
    });
  }

  const fighterSpear = harness.stats.partyFighter('player')!;
  assert.equal(fighterSpear.physicalAttack, Math.trunc((basePanel.physicalAttack * 1220) / 1000));
  assert.equal(fighterSpear.hitBonus, basePanel.hitBonus + 125);
  assert.equal(fighterSpear.criticalRate, basePanel.criticalRate + 120);
  assert.equal(fighterSpear.weaponBlock, basePanel.weaponBlock + 170);
  assert.equal(fighterSpear.physicalResistance, basePanel.physicalResistance + 115);
  assert.equal(fighterSpear.criticalDamage, basePanel.criticalDamage + 580);
  assert.equal(fighterSpear.evasionBonus, basePanel.evasionBonus + 165);
  assert.equal(fighterSpear.criticalResistance, basePanel.criticalResistance + 160);
  assert.equal(harness.stats.actorAttribute('player', 'attackRangeBonusUnits'), 2);
  assert.equal(harness.stats.actorAttribute('player', 'armorBreakChance'), 180);
  assert.equal(harness.stats.actorAttribute('player', 'skillDamageBonus'), 270);
  assert.equal(harness.stats.actorAttribute('player', 'manaRecoveryPerPulse'), 28);

  hero.bag.unequip('main-hand');
  const unarmedPanel = hero.panel;
  const fighterUnarmed = harness.stats.partyFighter('player')!;
  assert.equal(fighterUnarmed.physicalAttack, unarmedPanel.physicalAttack);
  assert.equal(fighterUnarmed.hitBonus, unarmedPanel.hitBonus);
  assert.equal(fighterUnarmed.criticalRate, unarmedPanel.criticalRate);
  assert.equal(harness.stats.actorAttribute('player', 'attackRangeBonusUnits'), 0);
  assert.equal(fighterUnarmed.weaponBlock, unarmedPanel.weaponBlock + 170);
  assert.equal(fighterUnarmed.physicalResistance, unarmedPanel.physicalResistance + 115);
  assert.equal(fighterUnarmed.criticalDamage, unarmedPanel.criticalDamage + 580);
  assert.equal(fighterUnarmed.evasionBonus, unarmedPanel.evasionBonus + 165);
  assert.equal(fighterUnarmed.criticalResistance, unarmedPanel.criticalResistance + 160);
  assert.equal(harness.stats.actorAttribute('player', 'armorBreakChance'), 180);
  assert.equal(harness.stats.actorAttribute('player', 'skillDamageBonus'), 270);
  assert.equal(harness.stats.actorAttribute('player', 'manaRecoveryPerPulse'), 28);
});

test('dragon-spirit integrates with 1860ms CombatResourceRecovery pulses and stacks with spring buff and regen potion', () => {
  const { hero, skills } = createLancerProgression(80);
  advanceSkillToLevel(skills, 'spear-mastery', 4);
  advanceSkillToLevel(skills, 'polearm-reach', 4);
  advanceSkillToLevel(skills, 'shaft-parry', 4);
  const recovery = new CombatResourceRecovery();
  let frame = 0;
  let potionRegen: { remainingMs: number; healthRecoveryPerPulse: number; manaRecoveryPerPulse: number } | undefined;

  const harness = createCombatTestHarness({
    battleCatalog,
    items: itemCatalog,
    wardrobe: wardrobeCatalog,
    characterStats: statsCatalog,
    hero,
    members: new Map([['player', hero]]),
    sessionSkills: () => skills,
    settlementOverrides: {
      recoveryPulseDue: () => recovery.pulseDueAtFrame(frame),
      advanceRecoveryClock: () => {
        recovery.advanceToFrame(frame, []);
      },
      activeRegeneration: () => potionRegen,
      recoverCombatResources: actors => recovery.advanceToFrame(frame, actors),
    },
  });

  hero.setMana(50);
  assert.equal(RESOURCE_RECOVERY_INTERVAL_MS, 1860);

  frame = 30;
  harness.settlement.recoverResources();
  assert.equal(hero.player.mana, 50);

  frame = 31;
  harness.settlement.recoverResources();
  assert.equal(hero.player.mana, 58);

  advanceSkillToLevel(skills, 'dragon-spirit', 1);
  frame = 62;
  harness.settlement.recoverResources();
  assert.equal(hero.player.mana, 70);

  advanceSkillToLevel(skills, 'dragon-spirit', 8);
  frame = 93;
  harness.settlement.recoverResources();
  assert.equal(hero.player.mana, 98);

  // Additive stacking with active regeneration potion (+15 -> +43 MP/pulse)
  potionRegen = { remainingMs: 5000, healthRecoveryPerPulse: 0, manaRecoveryPerPulse: 15 };
  frame = 124;
  harness.settlement.recoverResources();
  assert.equal(hero.player.mana, 141);
  potionRegen = undefined;

  // Multiplicative stacking with spring-mana-recovery (+50%: trunc((8 + 20) * 1500 / 1000) = 42 MP/pulse)
  hero.setMana(20);
  assert.equal(harness.settlement.applySpringBuff('spring-mana-recovery', 'single'), true);
  assert.equal(harness.stats.actorAttribute('player', 'manaRecoveryPerPulse'), 42);
  frame = 155;
  harness.settlement.recoverResources();
  assert.equal(hero.player.mana, 62);

  hero.setMana(190);
  frame = 186;
  harness.settlement.recoverResources();
  assert.equal(hero.player.mana, 200);
});

test('piercing-momentum proc boundary (1..999), all hit outcomes, zero-defense/zero-phys-resist settlement and priority over dragon-pierce', () => {
  const member = createTestMember({
    id: 'player',
    classId: 'lancer',
    level: 106,
    panel: {
      physicalAttack: 200,
      hitBase: 1000,
      hitBonus: 1000,
      criticalRate: 0,
      attributes: { strength: 20, dexterity: 20, vitality: 11, intelligence: 5, mentality: 6 },
    },
    skillLevels: { 'piercing-momentum': 1 },
    equipmentItems: { 'main-hand': 'basic-spear' },
  });
  const reactionsL1 = learnedSkillReactions(battleCatalog, 'lancer', { levels: { 'piercing-momentum': 1 } }, 'hero');
  const reactionsL8 = learnedSkillReactions(battleCatalog, 'lancer', { levels: { 'piercing-momentum': 8 } }, 'hero');

  const checkThreshold = (
    reactions: typeof reactionsL1,
    level: number,
    chance: number,
    randomValue: number,
    outcome: 'hit' | 'critical' | 'weapon-block' | 'shield-block' | 'miss' = 'hit',
  ) => {
    const buff = battleCatalog.skills['piercing-momentum']!.reactionsByRank![level - 1]![0]!;
    assert.equal(buff.kind, 'armor-penetration');
    return resolveSkillReactions(
      reactions,
      {
        kind: 'physical-attack-effects',
        ownerId: 'player',
        opponentId: 'enemy',
        damageKind: 'physical',
        outcome,
        armorBreakChance: chance,
      },
      {
        random: () => randomValue,
        learnedBuff: (_id, key) => (key === 'armor-penetration' ? buff.buff : undefined),
      },
    );
  };

  assert.equal(checkThreshold(reactionsL1, 1, 50, 48 / 999).length, 1);
  assert.equal(checkThreshold(reactionsL1, 1, 50, 49 / 999).length, 0);
  assert.equal(checkThreshold(reactionsL8, 8, 180, 178 / 999).length, 1);
  assert.equal(checkThreshold(reactionsL8, 8, 180, 179 / 999).length, 0);
  assert.equal(checkThreshold(reactionsL8, 8, 180, 0, 'miss').length, 0);
  for (const outcome of ['hit', 'critical', 'weapon-block', 'shield-block'] as const) {
    assert.equal(checkThreshold(reactionsL8, 8, 180, 0, outcome).length, 1, `procs on ${outcome}`);
  }

  const dariusDef = battleCatalog.enemies.find(e => e.id === 'enemy-darius-2')!;
  const enemy = createTestEnemy({
    key: 'darius',
    definition: dariusDef,
    level: 106,
    health: 50_000,
    maxHealth: 50_000,
  });
  const rolls: number[] = [];
  const nextRoll = () => rolls.shift() ?? 0.99;
  const lancerClass = battleCatalog.classes.find(c => c.id === 'lancer')!;
  const baseBasic = resolveBasicAttack(battleCatalog, lancerClass, undefined, 0);

  const harness = createCombatTestHarness({
    battleCatalog,
    items: itemCatalog,
    wardrobe: wardrobeCatalog,
    characterStats: statsCatalog,
    hero: member,
    members: new Map([['player', member]]),
    enemies: new Map([['darius', enemy]]),
    memberActorDefinition: () => lancerClass.actor,
    random: nextRoll,
    statsOverrides: {
      enemySnapshot: id => (id === 'darius' ? snapshotFromEnemy(enemy) : undefined),
    },
    settlementOverrides: {
      enemySnapshot: id => (id === 'darius' ? snapshotFromEnemy(enemy) : undefined),
    },
  });

  assert.equal(harness.stats.fighterOf('darius')!.physicalResistance, 400);

  // Misses proc threshold (hit 0.99, flare dummy 0.99, armor-break 49/999 -> roll 50 >= 50)
  rolls.push(0.99, 0.99, 49 / 999);
  harness.settlement.attackContact({ casterId: 'player', targetId: 'darius', basicAttack: baseBasic });
  assert.equal(harness.log.hits.at(-1)!.hit.damage, 120);
  assert.equal(harness.conditions.hasBuff('darius', 'armor-break'), false);

  // Apply dragon-pierce L8 armor-break (-28% physicalResistanceBonus: 400 -> 288, strength 1807)
  const dpBuffUnit = battleCatalog.skills['dragon-pierce']!.action!.combatUnits![1]!;
  assert.equal(dpBuffUnit.effect, 'buff');
  const dpL8 = dpBuffUnit.ranks[7]!;
  assert.equal(harness.settlement.applyActorBuff('darius', dpBuffUnit.buff, dpL8.strength, dpL8.effect, 'player'), true);
  assert.equal(harness.stats.fighterOf('darius')!.physicalResistance, 288);

  // Piercing-momentum L1 (strength 1900 > 1807) overwrites dragon-pierce's armor-break
  rolls.push(0.99, 0.99, 48 / 999);
  harness.settlement.attackContact({ casterId: 'player', targetId: 'darius', basicAttack: baseBasic });
  assert.equal(harness.log.hits.at(-1)!.hit.damage, 142);
  assert.equal(harness.conditions.hasBuff('darius', 'armor-break'), true);
  assert.equal(harness.stats.fighterOf('darius')!.physicalResistance, 0);

  // Subsequent hit deals full 200 unmitigated damage against 0 physicalResistance
  rolls.push(0.99, 0.99, 0.99);
  harness.settlement.attackContact({ casterId: 'player', targetId: 'darius', basicAttack: baseBasic });
  assert.equal(harness.log.hits.at(-1)!.hit.damage, 200);

  // Dragon-pierce L8 (strength 1807 < 1900) is rejected while piercing-momentum is active
  assert.equal(harness.settlement.applyActorBuff('darius', dpBuffUnit.buff, dpL8.strength, dpL8.effect, 'player'), false);
  assert.equal(harness.stats.fighterOf('darius')!.physicalResistance, 0);

  // Verify armored target with BOTH defense > 0 and physicalResistanceBonus > 0 is zeroed on both
  const armoredFighter: PhysicalFighter = {
    level: 20,
    physicalAttack: 100,
    defense: 200,
    defenseRate: 100,
    physicalResistanceBonus: 150,
    hitBase: 100,
    hitBonus: 0,
    evasionBase: 10,
    evasionBonus: 0,
    criticalRate: 0,
    criticalResistance: 0,
    criticalDamage: 1000,
    criticalDamageResistance: 0,
    weaponBlock: 0,
    shieldBlock: 0,
    physicalResistance: 0,
  };
  const pmReaction = battleCatalog.skills['piercing-momentum']!.reactionsByRank![0]![0]!;
  assert.equal(pmReaction.kind, 'armor-penetration');
  const armorConditions = new CombatConditions();
  const beforeArmored = armorConditions.fighter('armored', armoredFighter);
  assert.ok(beforeArmored.defense! > 0 && beforeArmored.physicalResistance > 400);
  armorConditions.applyBuff('armored', pmReaction.buff.key, pmReaction.buff.rankPriority, pmReaction.buff.effect, 'player');
  const afterArmored = armorConditions.fighter('armored', armoredFighter);
  assert.equal(afterArmored.defense, 0);
  assert.equal(afterArmored.physicalResistance, 0);

  // Piercing-momentum lasts 61 active frames (lastActiveFrame = 60 = 3660ms), expires on tick 62 (3720ms)
  harness.conditions.update(61 * LOGIC_FRAME_MS);
  assert.equal(harness.conditions.hasBuff('darius', 'armor-break'), true);
  assert.equal(harness.stats.fighterOf('darius')!.physicalResistance, 0);
  harness.conditions.update(LOGIC_FRAME_MS);
  assert.equal(harness.conditions.hasBuff('darius', 'armor-break'), false);
  assert.equal(harness.stats.fighterOf('darius')!.physicalResistance, 400);

  // After expiry, dragon-pierce L8 applies cleanly again
  assert.equal(harness.settlement.applyActorBuff('darius', dpBuffUnit.buff, dpL8.strength, dpL8.effect, 'player'), true);
  assert.equal(harness.stats.fighterOf('darius')!.physicalResistance, 288);
});

test('all 3 lancer self-buffs deliver exact L1/L8 deltas, mana/cooldowns, coexistence, refresh, stacking and expiry', () => {
  const { hero, skills } = createLancerProgression(105);
  hero.bag.add('basic-spear');
  const spearEntry = hero.bag.entries.find(e => e.item === 'basic-spear')!;
  hero.bag.equip(spearEntry.id, 'main-hand');
  for (const pid of [
    'spear-mastery',
    'polearm-reach',
    'shaft-parry',
    'piercing-momentum',
    'coiling-dragon-footwork',
    'dragon-spirit',
  ]) {
    advanceSkillToLevel(skills, pid, 8);
  }

  const enemyDef = battleCatalog.enemies.find(e => e.id === 'enemy-maggot-1')!;
  const enemy = createTestEnemy({ key: 'dummy', definition: enemyDef, level: 105, health: 50_000, maxHealth: 50_000 });
  const casterActor: Combatant = { id: 'player', team: 'party', position: { x: 100, y: 100 }, bounds: BOX, facing: 'east' };
  const dummyActor: Combatant = { id: 'dummy', team: 'hostile', position: { x: 132, y: 100 }, bounds: BOX, facing: 'west' };
  const combatants = [casterActor, dummyActor];

  const harness = createCombatTestHarness({
    battleCatalog,
    items: itemCatalog,
    wardrobe: wardrobeCatalog,
    characterStats: statsCatalog,
    hero,
    members: new Map([['player', hero]]),
    enemies: new Map([['dummy', enemy]]),
    sessionSkills: () => skills,
    combatants: () => combatants,
    random: () => 0.99,
    statsOverrides: {
      enemySnapshot: id => (id === 'dummy' ? createZeroDefenseSnapshot(enemy) : undefined),
    },
    settlementOverrides: {
      enemySnapshot: id => (id === 'dummy' ? createZeroDefenseSnapshot(enemy) : undefined),
    },
  });

  // Verify self-buff mana costs (L1 & L8) and cooldown frames
  assert.equal(harness.stats.skillManaCost('player', 'focus-edge', 1), 34);
  assert.equal(harness.stats.skillManaCost('player', 'focus-edge', 8), 48);
  assert.equal(battleCatalog.skills['focus-edge']!.action!.cooldownFrames, 250);
  assert.equal(harness.stats.skillManaCost('player', 'dragon-step', 1), 32);
  assert.equal(harness.stats.skillManaCost('player', 'dragon-step', 8), 46);
  assert.equal(battleCatalog.skills['dragon-step']!.action!.cooldownFrames, 240);
  assert.equal(harness.stats.skillManaCost('player', 'gale-stance', 1), 44);
  assert.equal(harness.stats.skillManaCost('player', 'gale-stance', 8), 66);
  assert.equal(battleCatalog.skills['gale-stance']!.action!.cooldownFrames, 300);

  const baseCrit = harness.stats.partyFighter('player')!.criticalRate;
  const baseEvasion = harness.stats.partyFighter('player')!.evasionBonus;
  const baseHitBonus = harness.stats.partyFighter('player')!.hitBonus;
  assert.equal(harness.stats.actorAttribute('player', 'skillDamageBonus'), 270);
  assert.equal(harness.stats.actorAttribute('player', 'moveSpeed'), 1000);
  assert.equal(harness.stats.actorAttribute('player', 'attackSpeedRate'), 1000);
  assert.equal(
    harness.conditions.attribute('player', 'attackSpeedRate', FULL_ATTACK_SPEED_RATE, harness.stats.partyPassives('player')),
    1000,
  );

  // 1. focus-edge L1 -> L8 overwrite -> L1 weak rejection -> equal-rank refresh (stackCount=1) -> persists across skill hits -> expires at tick 101
  dispatchSkillAction(harness, casterActor, undefined, combatants, 'focus-edge', 1);
  assert.equal(harness.stats.actorAttribute('player', 'skillDamageBonus'), 270 + 160);
  assert.equal(harness.stats.partyFighter('player')!.criticalRate, baseCrit + 80);

  dispatchSkillAction(harness, casterActor, undefined, combatants, 'focus-edge', 8);
  assert.equal(harness.stats.actorAttribute('player', 'skillDamageBonus'), 270 + 370);
  assert.equal(harness.stats.partyFighter('player')!.criticalRate, baseCrit + 205);

  dispatchSkillAction(harness, casterActor, undefined, combatants, 'focus-edge', 1);
  assert.equal(harness.stats.actorAttribute('player', 'skillDamageBonus'), 640);
  assert.equal(harness.stats.partyFighter('player')!.criticalRate, baseCrit + 205);

  // Advance halfway, then refresh equal rank L8: stackCount stays 1 and duration resets to full 100 active frames
  harness.conditions.update(50 * LOGIC_FRAME_MS);
  dispatchSkillAction(harness, casterActor, undefined, combatants, 'focus-edge', 8);
  const focusSnap = harness.conditions.snapshot('player').find(c => c.id === 'focus-edge');
  assert.equal(focusSnap?.stackCount, 1);

  dispatchSkillAction(harness, casterActor, dummyActor, combatants, 'dragon-pierce', 1);
  const firstHitDamage = harness.log.hits.at(-1)!.hit.damage;
  assert.equal(harness.conditions.hasBuff('player', 'focus-edge'), true);
  dispatchSkillAction(harness, casterActor, dummyActor, combatants, 'dragon-pierce', 1);
  assert.equal(harness.log.hits.at(-1)!.hit.damage, firstHitDamage);
  assert.equal(harness.conditions.hasBuff('player', 'focus-edge'), true);

  harness.conditions.update(100 * LOGIC_FRAME_MS);
  assert.equal(harness.conditions.hasBuff('player', 'focus-edge'), true);
  harness.conditions.update(LOGIC_FRAME_MS);
  assert.equal(harness.conditions.hasBuff('player', 'focus-edge'), false);
  assert.equal(harness.stats.actorAttribute('player', 'skillDamageBonus'), 270);
  assert.equal(harness.stats.partyFighter('player')!.criticalRate, baseCrit);

  // 2. dragon-step L1 (80 active ticks, 4.8s) & L8 (120 active ticks, 7.2s) including normal & water movement speed
  dispatchSkillAction(harness, casterActor, undefined, combatants, 'dragon-step', 1);
  assert.equal(harness.stats.actorAttribute('player', 'moveSpeed'), 1220);
  assert.equal(combatMovementSpeed(100, harness.stats.actorAttribute('player', 'moveSpeed')), 122);
  assert.equal(combatMovementSpeed(100, harness.stats.actorAttribute('player', 'moveSpeed'), { onWater: true }), 61);
  assert.equal(harness.stats.partyFighter('player')!.evasionBonus, baseEvasion + 120);
  harness.conditions.update(80 * LOGIC_FRAME_MS);
  assert.equal(harness.conditions.hasBuff('player', 'dragon-step'), true);
  harness.conditions.update(LOGIC_FRAME_MS);
  assert.equal(harness.conditions.hasBuff('player', 'dragon-step'), false);

  dispatchSkillAction(harness, casterActor, undefined, combatants, 'dragon-step', 8);
  assert.equal(harness.stats.actorAttribute('player', 'moveSpeed'), 1400);
  assert.equal(combatMovementSpeed(100, harness.stats.actorAttribute('player', 'moveSpeed')), 140);
  assert.equal(combatMovementSpeed(100, harness.stats.actorAttribute('player', 'moveSpeed'), { onWater: true }), 70);
  assert.equal(harness.stats.partyFighter('player')!.evasionBonus, baseEvasion + 260);
  assert.equal(harness.stats.partyFighter('player')!.evasionBonus, 425);
  harness.conditions.update(120 * LOGIC_FRAME_MS);
  assert.equal(harness.conditions.hasBuff('player', 'dragon-step'), true);
  harness.conditions.update(LOGIC_FRAME_MS);
  assert.equal(harness.conditions.hasBuff('player', 'dragon-step'), false);
  assert.equal(harness.stats.actorAttribute('player', 'moveSpeed'), 1000);
  assert.equal(harness.stats.partyFighter('player')!.evasionBonus, baseEvasion);

  // 3. gale-stance L1 (100 active ticks, 6.0s) & L8 (150 active ticks, 9.0s) stacking with spear-mastery
  dispatchSkillAction(harness, casterActor, undefined, combatants, 'gale-stance', 1);
  assert.equal(harness.stats.actorAttribute('player', 'attackSpeedRate'), 1240);
  assert.equal(
    harness.conditions.attribute('player', 'attackSpeedRate', FULL_ATTACK_SPEED_RATE, harness.stats.partyPassives('player')),
    1240,
  );
  assert.equal(harness.stats.partyFighter('player')!.hitBonus, baseHitBonus + 80);
  harness.conditions.update(100 * LOGIC_FRAME_MS);
  assert.equal(harness.conditions.hasBuff('player', 'gale-stance'), true);
  harness.conditions.update(LOGIC_FRAME_MS);
  assert.equal(harness.conditions.hasBuff('player', 'gale-stance'), false);

  // Simultaneous coexistence of all 3 self-buffs at L8
  dispatchSkillAction(harness, casterActor, undefined, combatants, 'focus-edge', 8);
  dispatchSkillAction(harness, casterActor, undefined, combatants, 'dragon-step', 8);
  dispatchSkillAction(harness, casterActor, undefined, combatants, 'gale-stance', 8);
  assert.equal(harness.conditions.hasBuff('player', 'focus-edge'), true);
  assert.equal(harness.conditions.hasBuff('player', 'dragon-step'), true);
  assert.equal(harness.conditions.hasBuff('player', 'gale-stance'), true);
  assert.equal(harness.stats.actorAttribute('player', 'skillDamageBonus'), 640);
  assert.equal(harness.stats.partyFighter('player')!.criticalRate, baseCrit + 205);
  assert.equal(harness.stats.actorAttribute('player', 'moveSpeed'), 1400);
  assert.equal(harness.stats.partyFighter('player')!.evasionBonus, 425);
  assert.equal(harness.stats.actorAttribute('player', 'attackSpeedRate'), 1470);
  assert.equal(
    harness.conditions.attribute('player', 'attackSpeedRate', FULL_ATTACK_SPEED_RATE, harness.stats.partyPassives('player')),
    1470,
  );
  assert.equal(harness.stats.partyFighter('player')!.hitBonus, baseHitBonus + 210);

  // Staggered expiry: focus-edge (tick 101) -> dragon-step (tick 121) -> gale-stance (tick 151)
  harness.conditions.update(101 * LOGIC_FRAME_MS);
  assert.equal(harness.conditions.hasBuff('player', 'focus-edge'), false);
  assert.equal(harness.conditions.hasBuff('player', 'dragon-step'), true);
  assert.equal(harness.conditions.hasBuff('player', 'gale-stance'), true);

  harness.conditions.update(20 * LOGIC_FRAME_MS);
  assert.equal(harness.conditions.hasBuff('player', 'dragon-step'), false);
  assert.equal(harness.conditions.hasBuff('player', 'gale-stance'), true);

  harness.conditions.update(29 * LOGIC_FRAME_MS);
  assert.equal(harness.conditions.hasBuff('player', 'gale-stance'), true);
  harness.conditions.update(LOGIC_FRAME_MS);
  assert.equal(harness.conditions.hasBuff('player', 'gale-stance'), false);
  assert.equal(harness.stats.actorAttribute('player', 'attackSpeedRate'), 1000);
  assert.equal(
    harness.conditions.attribute('player', 'attackSpeedRate', FULL_ATTACK_SPEED_RATE, harness.stats.partyPassives('player')),
    1000,
  );
  assert.equal(harness.stats.partyFighter('player')!.hitBonus, baseHitBonus);
});

test('attribute and passive caches invalidate on equip swap, passive learn/book/reset, and lancer buff apply/reject/expire', () => {
  const { hero, skills } = createLancerProgression(80);
  hero.bag.add('basic-spear');
  hero.bag.add('chain-mail');
  const spearEntry = hero.bag.entries.find(e => e.item === 'basic-spear')!;
  const plateEntry = hero.bag.entries.find(e => e.item === 'chain-mail')!;
  hero.bag.equip(spearEntry.id, 'main-hand');
  advanceSkillToLevel(skills, 'spear-mastery', 4);
  advanceSkillToLevel(skills, 'polearm-reach', 4);

  const harness = createCombatTestHarness({
    battleCatalog,
    items: itemCatalog,
    wardrobe: wardrobeCatalog,
    characterStats: statsCatalog,
    hero,
    members: new Map([['player', hero]]),
    sessionSkills: () => skills,
  });

  // Warm caches with equipped spear
  assert.equal(harness.stats.actorAttribute('player', 'attackRangeBonusUnits'), 2);
  assert.equal(harness.stats.actorAttribute('player', 'hitBonus'), hero.panel.hitBonus + 85);
  assert.equal(harness.stats.actorAttribute('player', 'threatGenerationRate'), 1300);

  // Equip swap invalidates passivesCache & panelCache immediately
  hero.bag.unequip('main-hand');
  assert.equal(harness.stats.actorAttribute('player', 'attackRangeBonusUnits'), 0);
  assert.equal(harness.stats.actorAttribute('player', 'hitBonus'), hero.panel.hitBonus);

  hero.bag.equip(spearEntry.id, 'main-hand');
  hero.bag.equip(plateEntry.id, 'body');
  assert.equal(harness.stats.actorAttribute('player', 'attackRangeBonusUnits'), 2);
  assert.equal(harness.stats.actorAttribute('player', 'threatGenerationRate'), 1500);

  // Passive learn/book invalidates passivesCache & reactionSkillCache immediately
  assert.equal(harness.stats.actorAttribute('player', 'skillDamageBonus'), 0);
  assert.equal(harness.stats.learnedReactionBuff('player', 'armor-penetration'), undefined);
  advanceSkillToLevel(skills, 'shaft-parry', 4);
  skills.learn('piercing-momentum');
  assert.equal(harness.stats.actorAttribute('player', 'armorBreakChance'), 50);
  assert.equal(harness.stats.learnedReactionBuff('player', 'armor-penetration')?.rankPriority, 1900);
  skills.learn('piercing-momentum');
  assert.equal(harness.stats.actorAttribute('player', 'armorBreakChance'), 70);
  assert.equal(harness.stats.learnedReactionBuff('player', 'armor-penetration')?.rankPriority, 1901);

  advanceSkillToLevel(skills, 'coiling-dragon-footwork', 2);
  skills.learn('dragon-spirit');
  assert.equal(harness.stats.actorAttribute('player', 'skillDamageBonus'), 60);
  assert.equal(harness.stats.actorAttribute('player', 'manaRecoveryPerPulse'), 12);
  advanceSkillToLevel(skills, 'dragon-spirit', 4);
  skills.book('dragon-spirit');
  assert.equal(harness.stats.actorAttribute('player', 'skillDamageBonus'), 190);
  assert.equal(harness.stats.actorAttribute('player', 'manaRecoveryPerPulse'), 21);

  // Skill reset invalidates passivesCache & reactionSkillCache immediately
  skills.reset();
  assert.equal(harness.stats.actorAttribute('player', 'skillDamageBonus'), 0);
  assert.equal(harness.stats.actorAttribute('player', 'attackRangeBonusUnits'), 0);
  assert.equal(harness.stats.actorAttribute('player', 'armorBreakChance'), 0);
  assert.equal(harness.stats.actorAttribute('player', 'manaRecoveryPerPulse'), 8);
  assert.equal(harness.stats.learnedReactionBuff('player', 'armor-penetration'), undefined);

  // CombatConditions temporary cache invalidates on lancer buff apply & expiry, preserved on weak rejection
  const buffCacheCases = [
    { skillId: 'focus-edge' as const, attrs: ['skillDamageBonus', 'criticalRate'] as const, expireTicks: 101 },
    { skillId: 'dragon-step' as const, attrs: ['moveSpeed', 'evasionBonus'] as const, expireTicks: 121 },
    { skillId: 'gale-stance' as const, attrs: ['attackSpeedRate', 'hitBonus'] as const, expireTicks: 151 },
  ];
  for (const entry of buffCacheCases) {
    const unit = battleCatalog.skills[entry.skillId]!.action!.combatUnits![0]!;
    assert.equal(unit.effect, 'buff');
    const rank1 = unit.ranks[0]!;
    const rank8 = unit.ranks[7]!;
    const conditions = new CombatConditions();
    for (const attr of entry.attrs) conditions.setTemporaryAttribute('player', attr, 9999);
    conditions.setTemporaryAttribute('player', 'magicAttack', 7777);

    assert.equal(conditions.applyBuff('player', unit.buff, rank8.strength, rank8.effect, 'player'), true);
    for (const attr of entry.attrs) {
      assert.equal(conditions.cachedAttribute('player', attr), undefined, `${entry.skillId} apply invalidates ${attr}`);
    }
    assert.equal(conditions.cachedAttribute('player', 'magicAttack'), 7777, `${entry.skillId} preserves unrelated cache`);

    // Weak rank rejection preserves temporary cache
    for (const attr of entry.attrs) conditions.setTemporaryAttribute('player', attr, 8888);
    assert.equal(conditions.applyBuff('player', unit.buff, rank1.strength, rank1.effect, 'player'), false);
    for (const attr of entry.attrs) {
      assert.equal(conditions.cachedAttribute('player', attr), 8888, `${entry.skillId} weak reject preserves ${attr}`);
    }

    // Natural expiry invalidates affected keys while preserving unrelated sentinel
    conditions.update(entry.expireTicks * LOGIC_FRAME_MS);
    assert.equal(conditions.hasBuff('player', unit.buff), false);
    for (const attr of entry.attrs) {
      assert.equal(conditions.cachedAttribute('player', attr), undefined, `${entry.skillId} expiry invalidates ${attr}`);
    }
    assert.equal(conditions.cachedAttribute('player', 'magicAttack'), 7777);
  }
});

test('all 6 offensive lancer skills compute exact STR/DEX weighted trunc(.../10) damage and multi-hit totals at L1 and L8', () => {
  // STR=13, DEX=16 chosen specifically so flurry-thrust trunc((6*13 + 14*16)/10) = trunc(302/10) = 30
  // rather than separate truncation trunc(7.8) + trunc(22.4) = 29.
  const member = createTestMember({
    id: 'player',
    classId: 'lancer',
    level: 20,
    panel: {
      physicalAttack: 100,
      hitBase: 1000,
      hitBonus: 1000,
      criticalRate: 0,
      attributes: { strength: 13, dexterity: 16, vitality: 11, intelligence: 5, mentality: 6 },
    },
    equipmentItems: { 'main-hand': 'basic-spear' },
  });
  const enemyDef = battleCatalog.enemies.find(e => e.id === 'enemy-maggot-1')!;

  const cases: readonly {
    skillId: string;
    enemyPos: { x: number; y: number };
    hits: number;
    l1PerHit: number;
    l8PerHit: number;
  }[] = [
    { skillId: 'dragon-pierce', enemyPos: { x: 136, y: 100 }, hits: 1, l1PerHit: 261, l8PerHit: 423 },
    { skillId: 'whirl-sweep', enemyPos: { x: 132, y: 100 }, hits: 3, l1PerHit: 118, l8PerHit: 193 },
    { skillId: 'spin-storm', enemyPos: { x: 132, y: 100 }, hits: 4, l1PerHit: 89, l8PerHit: 149 },
    { skillId: 'flurry-thrust', enemyPos: { x: 136, y: 100 }, hits: 3, l1PerHit: 123, l8PerHit: 202 },
    { skillId: 'dragon-slam', enemyPos: { x: 132, y: 100 }, hits: 1, l1PerHit: 243, l8PerHit: 399 },
    { skillId: 'sovereign-pierce', enemyPos: { x: 132, y: 100 }, hits: 5, l1PerHit: 168, l8PerHit: 294 },
    { skillId: 'sovereign-pierce', enemyPos: { x: 132, y: 132 }, hits: 3, l1PerHit: 168, l8PerHit: 294 },
  ];

  for (const spec of cases) {
    for (const [level, expectedPerHit] of [
      [1, spec.l1PerHit],
      [8, spec.l8PerHit],
    ] as const) {
      const enemy = createTestEnemy({ key: 'dummy', definition: enemyDef, level: 20, health: 50_000, maxHealth: 50_000 });
      const casterActor: Combatant = { id: 'player', team: 'party', position: { x: 100, y: 100 }, bounds: BOX, facing: 'east' };
      const targetActor: Combatant = { id: 'dummy', team: 'hostile', position: spec.enemyPos, bounds: BOX, facing: 'west' };
      const combatants = [casterActor, targetActor];

      const harness = createCombatTestHarness({
        battleCatalog,
        items: itemCatalog,
        wardrobe: wardrobeCatalog,
        characterStats: statsCatalog,
        hero: member,
        members: new Map([['player', member]]),
        enemies: new Map([['dummy', enemy]]),
        combatants: () => combatants,
        random: () => 0.9,
        statsOverrides: {
          enemySnapshot: id => (id === 'dummy' ? createZeroDefenseSnapshot(enemy) : undefined),
        },
        settlementOverrides: {
          enemySnapshot: id => (id === 'dummy' ? createZeroDefenseSnapshot(enemy) : undefined),
        },
      });

      dispatchSkillAction(harness, casterActor, targetActor, combatants, spec.skillId, level);
      const damages = harness.log.hits.map(h => h.hit.damage);
      assert.equal(damages.length, spec.hits, `${spec.skillId} L${level} at (${spec.enemyPos.x},${spec.enemyPos.y}) hit count`);
      assert.deepEqual(
        damages,
        Array.from({ length: spec.hits }, () => expectedPerHit),
        `${spec.skillId} L${level} per-hit damage`,
      );
      assert.equal(50_000 - enemy.health, expectedPerHit * spec.hits, `${spec.skillId} L${level} total HP lost`);
    }
  }
});

test('offensive skills stack passives and focus-edge across multi-hit segments, crits and criticalDamageResistance', () => {
  const member = createTestMember({
    id: 'player',
    classId: 'lancer',
    level: 20,
    panel: {
      physicalAttack: 100,
      hitBase: 1000,
      hitBonus: 1000,
      criticalRate: 65,
      criticalDamage: 1000,
      attributes: { strength: 13, dexterity: 16, vitality: 11, intelligence: 5, mentality: 6 },
    },
    skillLevels: {
      'spear-mastery': 8,
      'polearm-reach': 8,
      'piercing-momentum': 8,
      'dragon-spirit': 8,
    },
    equipmentItems: { 'main-hand': 'basic-spear' },
  });
  const enemyDef = battleCatalog.enemies.find(e => e.id === 'enemy-maggot-1')!;
  const enemy = createTestEnemy({ key: 'dummy', definition: enemyDef, level: 20, health: 50_000, maxHealth: 50_000 });
  const casterActor: Combatant = { id: 'player', team: 'party', position: { x: 100, y: 100 }, bounds: BOX, facing: 'east' };
  const targetActor: Combatant = { id: 'dummy', team: 'hostile', position: { x: 136, y: 100 }, bounds: BOX, facing: 'west' };
  const combatants = [casterActor, targetActor];

  let currentRoll = 0.99;
  let targetCritDmgRes = 0;
  const harness = createCombatTestHarness({
    battleCatalog,
    items: itemCatalog,
    wardrobe: wardrobeCatalog,
    characterStats: statsCatalog,
    hero: member,
    members: new Map([['player', member]]),
    enemies: new Map([['dummy', enemy]]),
    combatants: () => combatants,
    random: () => currentRoll,
    statsOverrides: {
      enemySnapshot: id =>
        id === 'dummy'
          ? createZeroDefenseSnapshot(enemy, { criticalDamageResistance: targetCritDmgRes })
          : undefined,
    },
    settlementOverrides: {
      enemySnapshot: id =>
        id === 'dummy'
          ? createZeroDefenseSnapshot(enemy, { criticalDamageResistance: targetCritDmgRes })
          : undefined,
    },
  });

  dispatchSkillAction(harness, casterActor, undefined, combatants, 'focus-edge', 8);

  // PA = trunc(100 * 1220 / 1000) = 122
  // skillDamageBonus = 270 (dragon-spirit L8) + 370 (focus-edge L8) = 640
  // criticalRate = 65 + 120 (polearm-reach L8) + 205 (focus-edge L8) = 390
  // criticalDamage = 1000 + 580 (piercing-momentum L8) = 1580
  // dragon-pierce L8 base = trunc((122 + 16) * 3650 / 1000) = 503
  // non-crit: trunc(503 * 1640 / 1000) = 824
  // crit (0 critDmgRes): trunc(824 * 2580 / 1000) = 2125
  // crit (200‰ critDmgRes): trunc(2125 * 800 / 1000) = 1700
  const fighter = harness.stats.partyFighter('player')!;
  assert.equal(fighter.physicalAttack, 122);
  assert.equal(fighter.criticalRate, 390);
  assert.equal(fighter.criticalDamage, 1580);
  assert.equal(harness.stats.actorAttribute('player', 'skillDamageBonus'), 640);

  currentRoll = 390 / 1000;
  dispatchSkillAction(harness, casterActor, targetActor, combatants, 'dragon-pierce', 8);
  assert.equal(harness.log.hits.at(-1)!.hit.kind, 'hit');
  assert.equal(harness.log.hits.at(-1)!.hit.damage, 824);

  currentRoll = 389 / 1000;
  dispatchSkillAction(harness, casterActor, targetActor, combatants, 'dragon-pierce', 8);
  assert.equal(harness.log.hits.at(-1)!.hit.kind, 'critical');
  assert.equal(harness.log.hits.at(-1)!.hit.damage, 2125);

  targetCritDmgRes = 200;
  currentRoll = 389 / 1000;
  dispatchSkillAction(harness, casterActor, targetActor, combatants, 'dragon-pierce', 8);
  assert.equal(harness.log.hits.at(-1)!.hit.kind, 'critical');
  assert.equal(harness.log.hits.at(-1)!.hit.damage, 1700);

  // Multi-hit skill flurry-thrust L8: focus-edge stays active across all 3 hits without being consumed
  // base = trunc((122 + 30) * 1560 / 1000) = 237; with +640‰ skillDamageBonus -> trunc(237 * 1640 / 1000) = 388 per hit
  targetCritDmgRes = 0;
  currentRoll = 0.99;
  const beforeFlurryHits = harness.log.hits.length;
  dispatchSkillAction(harness, casterActor, targetActor, combatants, 'flurry-thrust', 8);
  const flurryDamages = harness.log.hits.slice(beforeFlurryHits).map(h => h.hit.damage);
  assert.deepEqual(flurryDamages, [388, 388, 388]);
  assert.equal(harness.conditions.hasBuff('player', 'focus-edge'), true);
});

test('dragon-pierce armor-break and dragon-slam stun settle, expire, respect boss/immune rules and skip on miss or 0 damage', () => {
  const member = createTestMember({
    id: 'player',
    classId: 'lancer',
    level: 106,
    panel: {
      physicalAttack: 100,
      hitBase: 1000,
      hitBonus: 1000,
      criticalRate: 0,
      attributes: { strength: 10, dexterity: 10, vitality: 11, intelligence: 5, mentality: 6 },
    },
    equipmentItems: { 'main-hand': 'basic-spear' },
  });
  const dariusDef = battleCatalog.enemies.find(e => e.id === 'enemy-darius-2')!;
  const darius = createTestEnemy({ key: 'darius', definition: dariusDef, level: 106, health: 50_000, maxHealth: 50_000 });
  const casterActor: Combatant = { id: 'player', team: 'party', position: { x: 100, y: 100 }, bounds: BOX, facing: 'east' };
  const dariusActor: Combatant = { id: 'darius', team: 'hostile', position: { x: 136, y: 100 }, bounds: BOX, facing: 'west' };
  const combatants = [casterActor, dariusActor];

  const harness = createCombatTestHarness({
    battleCatalog,
    items: itemCatalog,
    wardrobe: wardrobeCatalog,
    characterStats: statsCatalog,
    hero: member,
    members: new Map([['player', member]]),
    enemies: new Map([['darius', darius]]),
    combatants: () => combatants,
    random: () => 0.99,
    statsOverrides: {
      enemySnapshot: id => (id === 'darius' ? snapshotFromEnemy(darius) : undefined),
    },
    settlementOverrides: {
      enemySnapshot: id => (id === 'darius' ? snapshotFromEnemy(darius) : undefined),
    },
  });

  // dragon-pierce L8 base = trunc((100 + 13) * 3650 / 1000) = 412
  // 1st hit vs 400‰ resist -> trunc(412 * 600 / 1000) = 247, then shreds 400 -> 288
  dispatchSkillAction(harness, casterActor, dariusActor, combatants, 'dragon-pierce', 8);
  assert.equal(harness.log.hits.at(-1)!.hit.damage, 247);
  assert.equal(harness.stats.fighterOf('darius')!.physicalResistance, 288);

  // 2nd hit vs 288‰ resist -> trunc(412 * 712 / 1000) = 293
  dispatchSkillAction(harness, casterActor, dariusActor, combatants, 'dragon-pierce', 8);
  assert.equal(harness.log.hits.at(-1)!.hit.damage, 293);

  // armor-break persists through tick 100 (6000ms), expires on tick 101 (6060ms)
  harness.conditions.update(100 * LOGIC_FRAME_MS);
  assert.equal(harness.conditions.hasBuff('darius', 'armor-break'), true);
  harness.conditions.update(LOGIC_FRAME_MS);
  assert.equal(harness.conditions.hasBuff('darius', 'armor-break'), false);
  assert.equal(harness.stats.fighterOf('darius')!.physicalResistance, 400);

  // dragon-slam stun duration: normal L1 (16 ticks = 0.96s), L8 (24 ticks = 1.44s),
  // shortened target (durationScale: 0.5) L1 (8 ticks) / L8 (12 ticks), and stun-immune boss enemy-shin-1.
  const maggotDef = battleCatalog.enemies.find(e => e.id === 'enemy-maggot-1')!;
  const shortenedDef: EnemyDefinition = {
    ...maggotDef,
    id: 'test-shortened-target',
    stateRules: { durationScale: 0.5 },
  };
  const shinDef = battleCatalog.enemies.find(e => e.id === 'enemy-shin-1')!;

  const runStunCase = (definition: EnemyDefinition, level: number, expectedActiveTicks: number) => {
    const enemy = createTestEnemy({ key: 'target', definition, level: 20, health: 50_000, maxHealth: 50_000 });
    const targetActor: Combatant = { id: 'target', team: 'hostile', position: { x: 132, y: 100 }, bounds: BOX, facing: 'west' };
    const pool = [casterActor, targetActor];
    const stunHarness = createCombatTestHarness({
      battleCatalog,
      items: itemCatalog,
      wardrobe: wardrobeCatalog,
      characterStats: statsCatalog,
      hero: member,
      members: new Map([['player', member]]),
      enemies: new Map([['target', enemy]]),
      combatants: () => pool,
      random: () => 0.99,
      statsOverrides: {
        enemySnapshot: id => (id === 'target' ? createZeroDefenseSnapshot(enemy) : undefined),
      },
      settlementOverrides: {
        enemySnapshot: id => (id === 'target' ? createZeroDefenseSnapshot(enemy) : undefined),
      },
    });
    dispatchSkillAction(stunHarness, casterActor, targetActor, pool, 'dragon-slam', level);
    assert.ok(stunHarness.log.hits.at(-1)!.hit.damage > 0, 'physical hit still deals damage');
    if (expectedActiveTicks === 0) {
      assert.equal(stunHarness.conditions.hasState('target', 'stun'), false);
      assert.equal(stunHarness.conditions.canAct('target'), true);
      return;
    }
    assert.equal(stunHarness.conditions.hasState('target', 'stun'), true);
    assert.equal(stunHarness.conditions.canAct('target'), false);
    assert.equal(stunHarness.conditions.canMove('target'), false);
    stunHarness.conditions.update(expectedActiveTicks * LOGIC_FRAME_MS);
    assert.equal(stunHarness.conditions.hasState('target', 'stun'), true);
    stunHarness.conditions.update(LOGIC_FRAME_MS);
    assert.equal(stunHarness.conditions.hasState('target', 'stun'), false);
    assert.equal(stunHarness.conditions.canAct('target'), true);
  };

  runStunCase(maggotDef, 1, 16);
  runStunCase(maggotDef, 8, 24);
  runStunCase(shortenedDef, 1, 8);
  runStunCase(shortenedDef, 8, 12);
  runStunCase(shinDef, 8, 0);

  // Miss and 0-damage physical hits skip secondary armor-break (dragon-pierce) and stun (dragon-slam)
  const lowHitMember = createTestMember({
    id: 'player',
    classId: 'lancer',
    level: 20,
    panel: {
      physicalAttack: 100,
      hitBase: 20,
      hitBonus: 0,
      criticalRate: 0,
      attributes: { strength: 10, dexterity: 10, vitality: 11, intelligence: 5, mentality: 6 },
    },
    equipmentItems: { 'main-hand': 'basic-spear' },
  });
  for (const [mode, snapshotOverrides, rollVal] of [
    ['miss', { evasionBase: 50, evasionBonus: 750 }, 0],
    ['zero-damage', { physicalResistanceBonus: 1000, physicalResistance: 1000 }, 0.99],
  ] as const) {
    for (const skillId of ['dragon-pierce', 'dragon-slam'] as const) {
      const targetEnemy = createTestEnemy({ key: 'target', definition: maggotDef, level: 20, health: 50_000, maxHealth: 50_000 });
      const targetActor: Combatant = { id: 'target', team: 'hostile', position: { x: 132, y: 100 }, bounds: BOX, facing: 'west' };
      const pool = [casterActor, targetActor];
      const skipHarness = createCombatTestHarness({
        battleCatalog,
        items: itemCatalog,
        wardrobe: wardrobeCatalog,
        characterStats: statsCatalog,
        hero: mode === 'miss' ? lowHitMember : member,
        members: new Map([['player', mode === 'miss' ? lowHitMember : member]]),
        enemies: new Map([['target', targetEnemy]]),
        combatants: () => pool,
        random: () => rollVal,
        statsOverrides: {
          enemySnapshot: id => (id === 'target' ? createZeroDefenseSnapshot(targetEnemy, snapshotOverrides) : undefined),
        },
        settlementOverrides: {
          enemySnapshot: id => (id === 'target' ? createZeroDefenseSnapshot(targetEnemy, snapshotOverrides) : undefined),
        },
      });
      dispatchSkillAction(skipHarness, casterActor, targetActor, pool, skillId, 8);
      assert.equal(skipHarness.log.hits.at(-1)!.hit.damage, 0, `${skillId} ${mode} deals 0 damage`);
      assert.equal(skipHarness.conditions.hasBuff('target', 'armor-break'), false, `${skillId} ${mode} skips armor-break`);
      assert.equal(skipHarness.conditions.hasState('target', 'stun'), false, `${skillId} ${mode} skips stun`);
    }
  }
});

test('lancer evasion stacking respects 750‰ cap in effectiveCharacterPanel and rollPhysicalHit', () => {
  const footwork = passiveModifiers(battleCatalog, 'lancer', { levels: { 'coiling-dragon-footwork': 8 } }, 'spear');
  const stepUnit = battleCatalog.skills['dragon-step']!.action!.combatUnits![0]!;
  assert.equal(stepUnit.effect, 'buff');
  const stepL8 = stepUnit.ranks[7]!;

  // effectiveCharacterPanel clamps evasionBonus at 750‰
  const basePanel = {
    ...calculateCharacter(statsCatalog, itemCatalog, 'lancer', 50, ZERO_ALLOCATION, {}),
    evasionBonus: 500,
  };
  const stackedPanel = effectiveCharacterPanel(basePanel, 50, [...footwork, ...stepL8.effect.modifiers]);
  assert.equal(stackedPanel.evasionBonus, 750);

  // rollPhysicalHit also caps defender evasionBonus at 750‰ even when conditions.fighter holds raw 925
  const attacker: PhysicalFighter = {
    level: 50,
    physicalAttack: 100,
    hitBase: 80,
    hitBonus: 0,
    evasionBase: 10,
    evasionBonus: 0,
    criticalRate: 0,
    criticalResistance: 0,
    criticalDamage: 1000,
    criticalDamageResistance: 0,
    weaponBlock: 0,
    shieldBlock: 0,
    physicalResistance: 0,
  };
  const defenderBase: PhysicalFighter = {
    level: 50,
    physicalAttack: 100,
    hitBase: 80,
    hitBonus: 0,
    evasionBase: 13,
    evasionBonus: 500,
    criticalRate: 0,
    criticalResistance: 0,
    criticalDamage: 1000,
    criticalDamageResistance: 0,
    weaponBlock: 0,
    shieldBlock: 0,
    physicalResistance: 0,
  };
  const conditions = new CombatConditions();
  conditions.applyBuff('defender', stepUnit.buff, stepL8.strength, stepL8.effect, 'defender');
  const defender = conditions.fighter('defender', defenderBase, footwork);
  assert.equal(defender.evasionBonus, 925);

  // H = trunc((80*1000 + 20000) / (80 + 13 + 25)) + 100 = 847 + 100 = 947
  // missChance = max(0, 1000 - 947 + min(750, 925)) = 803 (would be 978 if uncapped)
  assert.equal(rollPhysicalHit(attacker, defender, () => 802 / 1000).kind, 'miss');
  assert.equal(rollPhysicalHit(attacker, defender, () => 803 / 1000).kind, 'hit');
});

test('all 15 lancer skills detail lines, compileSkillDisplay round-trip and previews align with runtime values', () => {
  const lancerClass = battleCatalog.classes.find(c => c.id === 'lancer')!;
  assert.equal(lancerClass.skills.length, 15);

  const formatCooldown = (frames: number) => {
    const seconds = (frames * LOGIC_FRAME_MS) / 1000;
    return Number.isInteger(seconds) ? `${seconds}秒` : `${seconds.toFixed(1)}秒`;
  };
  const formatSeconds = (ms: number, decimals = 1) => `${(ms / 1000).toFixed(decimals)}秒`;

  for (const skillId of lancerClass.skills) {
    const skill = battleCatalog.skills[skillId]!;
    assert.equal(skill.ranks.length, 8, skillId);
    const expectedNormalCap = skillId === 'spin-storm' || skillId === 'sovereign-pierce' ? 3 : 4;
    assert.equal(skill.normalMaxLevel, expectedNormalCap, `${skillId} normalMaxLevel`);

    const compiled = compileSkillDisplay(skill.ranks);
    assert.equal(compiled.displayValues.length, 8, `${skillId} compiled rank count`);

    for (let rankIndex = 0; rankIndex < 8; rankIndex++) {
      const rank = skill.ranks[rankIndex]!;
      const entries = skillDetailEntries(skill, rank);
      entries.forEach((entry, idx) => {
        const formatted = formatSkillDetail(compiled.display[idx]!, compiled.displayValues[rankIndex]![idx]!);
        assert.equal(formatted.text, entry.text, `${skillId} L${rankIndex + 1} row ${idx} compile round-trip`);
      });

      if (skill.kind === 'active') {
        const action: SkillAction = skill.action!;
        assert.equal(entries[0]!.text, String(rank.manaCost), `${skillId} L${rankIndex + 1} mana display`);
        assert.equal(entries[1]!.text, formatCooldown(action.cooldownFrames), `${skillId} L${rankIndex + 1} cooldown display`);

        const phys = action.combatUnits?.find(u => u.effect === 'physical');
        if (phys && phys.effect === 'physical') {
          const op = phys.ranks[rankIndex]!.operation;
          assert.equal(op.kind, 'multiply-thousandth');
          const pct = `${(op.ratePerThousand / 10).toFixed(1)}%`;
          assert.equal(entries[2]!.text, pct, `${skillId} L${rankIndex + 1} damage text ${entries[2]!.text}`);
        }

        const buff = action.combatUnits?.find(u => u.effect === 'buff');
        if (buff && buff.effect === 'buff') {
          const buffRank = buff.ranks[rankIndex]!;
          const durEntry = entries.find(e => e.label === '持续时间：');
          assert.ok(durEntry, `${skillId} L${rankIndex + 1} missing duration detail`);
          assert.equal(durEntry.text, formatSeconds(buffRank.effect.durationMs), `${skillId} L${rankIndex + 1} buff duration`);
          assert.equal(
            (buffRank.effect.simulationFrames!.lastActiveFrame + 1) * LOGIC_FRAME_MS,
            buffRank.effect.durationMs,
            `${skillId} L${rankIndex + 1} simulationFrames matches durationMs`,
          );
          if (skillId === 'dragon-pierce') {
            const defMod = buffRank.effect.modifiers[0]!.operation;
            assert.equal(defMod.kind, 'decrease-thousandth');
            assert.equal(entries[3]!.text, `-${(defMod.ratePerThousand / 10).toFixed(1)}%`);
          } else {
            buffRank.effect.modifiers.forEach((mod, modIndex) => {
              const rate =
                mod.operation.kind === 'add'
                  ? mod.operation.amount
                  : mod.operation.kind === 'increase-thousandth'
                    ? mod.operation.ratePerThousand
                    : -1;
              assert.equal(entries[2 + modIndex]!.text, `+${(rate / 10).toFixed(1)}%`, `${skillId} L${rankIndex + 1} mod ${modIndex}`);
            });
          }
        }

        const state = action.combatUnits?.find(u => u.effect === 'state');
        if (state && state.effect === 'state') {
          const stateRank = state.ranks[rankIndex]!;
          const stunEntry = entries.find(e => e.label === '眩晕时间：');
          assert.ok(stunEntry, `${skillId} L${rankIndex + 1} missing stun duration detail`);
          assert.equal(stunEntry.text, formatSeconds(stateRank.durationMs, 2));
          assert.equal(
            (stateRank.stateDurationProfile!.normal.lastActiveFrame + 1) * LOGIC_FRAME_MS,
            stateRank.durationMs,
          );
        }
      } else {
        const units = skill.passiveUnits!;
        assert.equal(entries.length, units.length, `${skillId} L${rankIndex + 1} passive row count`);
        units.forEach((unit, unitIndex) => {
          const op = unit.ranks[rankIndex]!;
          const amount = op.kind === 'add' ? op.amount : op.kind === 'increase-thousandth' ? op.ratePerThousand : -1;
          const expectedText =
            unit.attribute === 'attackRangeBonusUnits'
              ? `+${amount * 8}像素`
              : unit.attribute === 'manaRecoveryPerPulse'
                ? `+${amount}`
                : `+${(amount / 10).toFixed(1)}%`;
          assert.equal(entries[unitIndex]!.text, expectedText, `${skillId} L${rankIndex + 1} passive row ${unitIndex}`);
        });
      }
    }

    const preview0to1 = skillNextLevelPreview(skill.ranks, 0, skill.kind, skill.normalMaxLevel);
    assert.ok(preview0to1.length > 0, `${skillId} L0->L1 preview`);
    assert.equal(preview0to1.some(row => row.label === '冷却时间'), false, `${skillId} cooldown excluded from upgrade preview`);
    assert.equal(skillNextLevelPreview(skill.ranks, skill.normalMaxLevel, skill.kind, skill.normalMaxLevel).length, 0);
    assert.ok(skillNextLevelPreview(skill.ranks, skill.normalMaxLevel, skill.kind, 8).length > 0);
    assert.equal(skillNextLevelPreview(skill.ranks, 8, skill.kind, 8).length, 0);

    const descL8 = plainDescription(skillDescriptionParts(skill, 8));
    assert.ok(descL8.includes(`${skill.name} (LV 8)`));
  }
});

test('CombatActorStats.actorAttribute resolves attackSpeedRate from base 1000 across gale-stance, attack-slow, enemies, and live swings', () => {
  const { hero, skills } = createLancerProgression(40);
  const lancerClass = battleCatalog.classes.find(c => c.id === 'lancer')!;
  const comboSteps = [0, 1, 2].map(step => resolveBasicAttack(battleCatalog, lancerClass, undefined, step));
  const enemyDef = battleCatalog.enemies.find(e => e.id === 'enemy-maggot-1')!;
  const enemy = createTestEnemy({ key: 'dummy', definition: enemyDef, health: 50_000, maxHealth: 50_000, level: 40 });
  const casterActor: Combatant = { id: 'player', team: 'party', position: { x: 100, y: 100 }, bounds: BOX, facing: 'east' };
  const dummyActor: Combatant = { id: 'dummy', team: 'hostile', position: { x: 140, y: 100 }, bounds: BOX, facing: 'west' };
  const combatants = [casterActor, dummyActor];

  const harness = createCombatTestHarness({
    battleCatalog,
    items: itemCatalog,
    wardrobe: wardrobeCatalog,
    characterStats: statsCatalog,
    hero,
    members: new Map([['player', hero]]),
    enemies: new Map([['dummy', enemy]]),
    activeParty: () => ['player'],
    combatant: id => combatants.find(c => c.id === id),
    combatants: () => combatants,
    sessionSkills: () => skills,
  });

  // Base rate is 1000 for both party members and enemies
  assert.equal(harness.stats.actorAttribute('player', 'attackSpeedRate'), FULL_ATTACK_SPEED_RATE);
  assert.equal(harness.stats.actorAttribute('dummy', 'attackSpeedRate'), FULL_ATTACK_SPEED_RATE);
  assert.deepEqual(
    comboSteps.map(step => basicAttackFrames(step, harness.stats.actorAttribute('player', 'attackSpeedRate'))),
    [8, 7, 8],
  );
  assert.equal(attackCycleFrames(8, harness.stats.actorAttribute('player', 'attackSpeedRate'), 3), 8);

  // gale-stance L1 (+240 -> 1240) and L8 (+470 -> 1470)
  dispatchSkillAction(harness, casterActor, undefined, combatants, 'gale-stance', 1);
  assert.equal(harness.stats.actorAttribute('player', 'attackSpeedRate'), 1240);
  assert.deepEqual(
    comboSteps.map(step => basicAttackFrames(step, harness.stats.actorAttribute('player', 'attackSpeedRate'))),
    [7, 6, 7],
  );
  assert.equal(attackCycleFrames(8, harness.stats.actorAttribute('player', 'attackSpeedRate'), 3), 7);

  dispatchSkillAction(harness, casterActor, undefined, combatants, 'gale-stance', 8);
  assert.equal(harness.stats.actorAttribute('player', 'attackSpeedRate'), 1470);
  assert.deepEqual(
    comboSteps.map(step => basicAttackFrames(step, harness.stats.actorAttribute('player', 'attackSpeedRate'))),
    [5, 4, 5],
  );
  assert.equal(attackCycleFrames(8, harness.stats.actorAttribute('player', 'attackSpeedRate'), 3), 5);

  // Live CombatController swing cadence reads stats.actorAttribute('player', 'attackSpeedRate') directly
  let nowFrame = 0;
  let onComplete: (() => void) | undefined;
  const cooldowns = new CombatCooldownStore(() => nowFrame);
  const controller = new CombatController('player', comboSteps[0]!, {
    cooldowns: cooldowns.forActor('player'),
    actor: id => combatants.find(c => c.id === id),
    candidates: () => combatants,
    facing: () => 'east',
    moveToward: () => {
      throw new Error('target already within spear reach');
    },
    stop: () => {},
    canStand: () => true,
    relocate: () => {},
    selectBasicAttack: (_normal, step) => resolveBasicAttack(battleCatalog, lancerClass, undefined, step),
    play: (action, _onFrame, done) => {
      action.getAttackSpeedRate = () => harness.stats.actorAttribute('player', 'attackSpeedRate');
      onComplete = done;
      return () => {};
    },
    frame: () => {},
    clearEffects: () => {},
  });
  controller.useClock(() => nowFrame);
  assert.equal(controller.requestTarget('dummy'), 'started');
  nowFrame = 4;
  onComplete!();
  assert.equal(controller.requestTarget('dummy'), 'busy');
  nowFrame = 5;
  assert.equal(controller.requestTarget('dummy'), 'started');
  nowFrame = 8;
  onComplete!();
  assert.equal(controller.requestTarget('dummy'), 'busy');
  nowFrame = 9;
  assert.equal(controller.requestTarget('dummy'), 'started');

  // attack-slow (multiply-thousandth: 500) halves base 1000 -> 500 for both player and enemy
  harness.conditions.removeBuff('player', 'gale-stance');
  const attackSlow = battleCatalog.statusAttackBuffs!['attack-slow']!;
  assert.equal(harness.conditions.applyBuff('player', 'attack-slow', 0, attackSlow, 'dummy'), true);
  assert.equal(harness.conditions.applyBuff('dummy', 'attack-slow', 0, attackSlow, 'player'), true);
  assert.equal(harness.stats.actorAttribute('player', 'attackSpeedRate'), 500);
  assert.equal(harness.stats.actorAttribute('dummy', 'attackSpeedRate'), 500);
  assert.deepEqual(
    comboSteps.map(step => basicAttackFrames(step, harness.stats.actorAttribute('player', 'attackSpeedRate'))),
    [12, 10, 12],
  );
  assert.equal(attackCycleFrames(8, harness.stats.actorAttribute('player', 'attackSpeedRate'), 3), 12);

  // Unclamped match with conditions.attribute when heavy debuff subtracts past 1000 (attackCycleFrames clamps at 0)
  harness.conditions.removeBuff('player', 'attack-slow');
  harness.conditions.applyBuff(
    'player',
    'shouts-of-threat',
    1,
    {
      durationMs: 1000,
      tickMs: 0,
      states: [],
      periodic: [],
      modifiers: [{ attribute: 'attackSpeedRate', operation: { kind: 'subtract', amount: 1500 } }],
    },
    'dummy',
  );
  assert.equal(
    harness.stats.actorAttribute('player', 'attackSpeedRate'),
    harness.conditions.attribute('player', 'attackSpeedRate', FULL_ATTACK_SPEED_RATE, harness.stats.partyPassives('player')),
  );
  assert.equal(harness.stats.actorAttribute('player', 'attackSpeedRate'), -500);
  assert.equal(attackCycleFrames(8, harness.stats.actorAttribute('player', 'attackSpeedRate'), 3), 16);
});

test('WorldScene.combatAttribute and session handover app.combatAttribute preserve passive bonuses when combat or scene is unavailable', async () => {
  const { hero, skills } = createLancerProgression(105);
  hero.bag.add('basic-spear');
  const spearEntry = hero.bag.entries.find(e => e.item === 'basic-spear')!;
  hero.bag.equip(spearEntry.id, 'main-hand');
  for (const pid of [
    'spear-mastery',
    'polearm-reach',
    'shaft-parry',
    'piercing-momentum',
    'coiling-dragon-footwork',
    'dragon-spirit',
  ]) {
    advanceSkillToLevel(skills, pid, 8);
  }

  const modifiers = memberCombatModifiers({
    catalog: battleCatalog,
    classId: hero.classId,
    loadout: skills.draft(battleCatalog, hero.classId),
    weaponKind: 'spear',
    armorKind: '',
    health: hero.player.health,
    maxHealth: hero.player.maxHealth,
    groupEffects: {},
    growth: 'hero',
    stealthed: false,
  });
  const expectedPanel = effectiveCharacterPanel(hero.panel, hero.level, modifiers);
  // Sanity check: passives materially change physicalAttack, hitBonus, criticalRate, criticalDamage, weaponBlock, evasionBonus
  assert.ok(expectedPanel.physicalAttack > hero.panel.physicalAttack);
  assert.equal(expectedPanel.hitBonus, hero.panel.hitBonus + 125);
  assert.equal(expectedPanel.criticalRate, hero.panel.criticalRate + 120);
  assert.equal(expectedPanel.criticalDamage, hero.panel.criticalDamage + 580);
  assert.equal(expectedPanel.weaponBlock, hero.panel.weaponBlock + 170);
  assert.equal(expectedPanel.evasionBonus, hero.panel.evasionBonus + 165);

  // 1. WorldScene.combatAttribute fallback when this.combat is undefined
  const worldScene = await createTestWorldScene({ combat: undefined });
  const sceneFallbackPanel = effectiveCharacterPanel(
    hero.panel,
    hero.level,
    modifiers,
    (key, base) => worldScene.combatAttribute('player', key as BattleStatKey, base, modifiers),
  );
  assert.deepEqual(sceneFallbackPanel, expectedPanel);

  // 2. session-handover app.combatAttribute fallback when rawWorldScene() is undefined
  let currentWorld: LifecycleWorldScene | undefined;
  const campaign: Campaign = {
    version: 2,
    contentVersion: 1,
    start: { actor: 'kiyan', map: 'start', x: 0, y: 0, facing: 'south', script: '' },
    quests: [],
    questGroups: [],
    placements: [],
    scripts: {},
    events: [],
  };
  const session = new Session(campaign, undefined, undefined, itemCatalog, hero, battleCatalog, statsCatalog);
  const app = {
    mode: 'game',
    pressureMode: false,
    campaign,
    world: { maps: [], actors: {} },
    items: itemCatalog,
    storyInterface: { assets: {}, portraits: {} },
    content: { clearSessionCaches() {} },
    checkpoint: { clear() {} },
    storyAssetPreparation: { clear() {} },
    releaseResidentCombat() {},
    clearMapHistory() {},
    clearStoryPrefetch() {},
    resetGmSessionOverrides() {},
    storyUI: { bind() {} },
    ui: {
      playerActor: '',
      questItemName: () => '',
      lock() {},
      error() {},
      loaded() {},
      closeDialogue() {},
      skipDialogue() {},
    },
  } as unknown as StoryApp;
  const ctx: SessionRuntimeContext = {
    app,
    hooks: {
      lifetime: { current: new AbortController() },
      worldScene: () => currentWorld,
      currentScene: () => undefined,
      gmOn: () => false,
      runtimeDiagnostics: () => ({}),
      prepareStory: async () => {},
      prepareMenuCore: async () => {},
      refreshMenuWhenReady() {},
      cancelCommonPreload() {},
      clearMenuPreparations() {},
      recordSceneChange() {},
      remeasureRefreshAfterStart() {},
      startAutoSave() {},
      stopAutoSave() {},
      autoSaver: () => undefined,
    },
    savedGameLoader: {} as SessionRuntimeContext['savedGameLoader'],
    lifetime: { current: new AbortController() },
    rawWorldScene: () => currentWorld,
    currentScene: () => undefined,
    beginEntry: () => new AbortController().signal,
    stopStoryStage() {},
    stopCurrentWork() {},
    installSession() {},
    returnToMenu() {},
    applyScenePaused() {},
  };

  try {
    installSessionRuntime(ctx, session);
    assert.ok(app.combatAttribute);

    // No worldScene mounted yet: must still apply passives instead of returning raw base
    const noScenePanel = effectiveCharacterPanel(
      hero.panel,
      hero.level,
      modifiers,
      (key, base) => app.combatAttribute!('player', key as BattleStatKey, base, modifiers),
    );
    assert.deepEqual(noScenePanel, expectedPanel);

    // WorldScene mounted without combat: delegates to worldScene.combatAttribute and preserves passives
    currentWorld = worldScene as unknown as LifecycleWorldScene;
    const mountedNoCombatPanel = effectiveCharacterPanel(
      hero.panel,
      hero.level,
      modifiers,
      (key, base) => app.combatAttribute!('player', key as BattleStatKey, base, modifiers),
    );
    assert.deepEqual(mountedNoCombatPanel, expectedPanel);

    // WorldScene mounted WITH live combat: delegates to combat.effectiveAttribute (includes active buffs)
    const conditions = new CombatConditions();
    const focusUnit = battleCatalog.skills['focus-edge']!.action!.combatUnits![0]!;
    assert.equal(focusUnit.effect, 'buff');
    const focusL8 = focusUnit.ranks[7]!;
    conditions.applyBuff('player', focusUnit.buff, focusL8.strength, focusL8.effect, 'player');
    worldScene.combat = {
      effectiveAttribute: (id: string, attribute: BattleStatKey, base: number, passives: readonly { attribute: BattleStatKey; operation: unknown }[]) =>
        conditions.attribute(id, attribute, base, passives as typeof modifiers),
    } as unknown as typeof worldScene.combat;

    const liveCombatPanel = effectiveCharacterPanel(
      hero.panel,
      hero.level,
      modifiers,
      (key, base) => app.combatAttribute!('player', key as BattleStatKey, base, modifiers),
    );
    assert.equal(liveCombatPanel.criticalRate, expectedPanel.criticalRate + 205);
    assert.equal(liveCombatPanel.physicalAttack, expectedPanel.physicalAttack);
  } finally {
    app.director?.dispose();
  }
});
