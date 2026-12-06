import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PNG } from 'pngjs';
import {
  SPEAR_WEAPON_STYLES,
  resolveSpearWeaponStyle,
} from '../tools/warrior-viewer/prototypes/spear/weapons.ts';
import {
  parseBattle,
  parseCampaign,
  parseCharacterStats,
  parseCompanions,
  parseItemCatalog,
  parseMenuPanels,
  parseShops,
  parseStoryClasses,
  parseWardrobe,
  parseWorld,
} from '../src/application/content-validation.ts';
import { parseDrops } from '../src/domain/drops.ts';
import { Session } from '../src/domain/session.ts';
import { Storefront } from '../src/domain/shop.ts';
import { resolveBasicAttack } from '../src/domain/basic-attack.ts';
import { BattleCharacter } from '../src/domain/character-stats.ts';
import { CombatActionDispatcher } from '../src/domain/combat-action-dispatcher.ts';
import { CombatConditions } from '../src/domain/combat-conditions.ts';
import { CombatCooldownStore } from '../src/domain/combat-cooldowns.ts';
import { CombatEffectExecutor, type CombatEffectPort } from '../src/domain/combat-effect-executor.ts';
import { CombatRuntime } from '../src/domain/combat-runtime.ts';
import { CombatController, resolveCueTargets, type Combatant } from '../src/domain/combat.ts';
import type { Facing } from '../src/domain/content.ts';
import { calculateEnemy } from '../src/domain/enemy-stats.ts';
import { passiveModifiers } from '../src/domain/passive-skills.ts';
import { learnedSkillReactions, resolveSkillReactions } from '../src/domain/skill-reactions.ts';
import { newStorySession, visibleStoryClasses } from '../src/domain/story-class.ts';
import { costumeRecipe } from '../src/domain/wardrobe.ts';
import {
  createCombatTestHarness,
  createTestMember,
} from './support/combat-test-harness.ts';
import {
  createFakeContainer,
  createFakePhaserScene,
  installPhaserStubHooks,
} from './support/world-combat-fixture.ts';

const phaserHook = installPhaserStubHooks();
const { CombatPresenter } = await import('../src/rendering/combat-presenter.ts');
phaserHook.deregister();

const read = (file: string) => JSON.parse(fs.readFileSync(new URL('../public/content/' + file, import.meta.url), 'utf8'));

const storyClasses = parseStoryClasses(read('story-classes.json'));
const items = parseItemCatalog(read('items.json'));
const stats = parseCharacterStats(read('character-stats.json'));
const wardrobe = parseWardrobe(read('wardrobe.json'));
const battle = parseBattle(read('battle.json'), wardrobe);
const campaign = parseCampaign(read('campaign.json'));
const world = parseWorld(read('world.json'));
const companions = parseCompanions(read('companions.json'));
const menuPanels = parseMenuPanels(read('menu-panels.json'));
const shops = parseShops(read('shops.json'));
const drops = parseDrops(read('drops.json'), items, battle.enemies.map(enemy => enemy.id));

const SPEAR_LADDER = [
  { id: 'basic-spear', level: 1, standard: 10, min: 1, unique: 26, max: 35, crit: 35, hit: 30, uses: [1, 2], socketLimit: 4 },
  { id: 'militia-spear', level: 5, standard: 16, min: 7, unique: 33, max: 42, crit: 38, hit: 32, uses: [1, 1], socketLimit: 4 },
  { id: 'iron-spear', level: 10, standard: 29, min: 18, unique: 47, max: 58, crit: 41, hit: 35, uses: [1, 1], socketLimit: 4 },
  { id: 'hunter-spear', level: 17, standard: 45, min: 32, unique: 67, max: 78, crit: 46, hit: 38, uses: [1, 1], socketLimit: 4 },
  { id: 'steel-spear', level: 24, standard: 57, min: 44, unique: 80, max: 93, crit: 51, hit: 42, uses: [1, 2], socketLimit: 4 },
  { id: 'serpent-spear', level: 28, standard: 66, min: 51, unique: 91, max: 105, crit: 54, hit: 44, uses: [4, 7], socketLimit: 4 },
  { id: 'dragon-fang-spear', level: 30, standard: 66, min: 51, unique: 91, max: 105, crit: 55, hit: 45, uses: [1, 2], socketLimit: 1 },
  { id: 'cavalry-spear', level: 38, standard: 87, min: 70, unique: 116, max: 132, crit: 56, hit: 46, uses: [1, 2], socketLimit: 4 },
  { id: 'armor-piercer-spear', level: 47, standard: 105, min: 87, unique: 136, max: 154, crit: 58, hit: 48, uses: [1, 3], socketLimit: 4 },
  { id: 'moonlight-spear', level: 61, standard: 136, min: 115, unique: 172, max: 194, crit: 60, hit: 50, uses: [1, 3], socketLimit: 4 },
  { id: 'dragon-blood-spear', level: 70, standard: 153, min: 130, unique: 191, max: 216, crit: 62, hit: 52, uses: [1, 4], socketLimit: 4 },
  { id: 'sky-piercer-spear', level: 80, standard: 174, min: 148, unique: 216, max: 243, crit: 64, hit: 54, uses: [1, 4], socketLimit: 1 },
  { id: 'abyss-dragon-spear', level: 100, standard: 216, min: 187, unique: 264, max: 297, crit: 67, hit: 57, uses: [1, 5], socketLimit: 1 },
  { id: 'sovereign-dragon-spear', level: 105, standard: 226, min: 195, unique: 275, max: 310, crit: 68, hit: 58, uses: [1, 6], socketLimit: 1 },
] as const;

const BOX = { x: -8, y: -8, width: 16, height: 16 } as const;

function actorAt(id: string, x: number, y: number, team = 'hostile', facing: Facing = 'south'): Combatant {
  return { id, team, position: { x, y }, bounds: BOX, facing };
}

test('lancer class is visible in normal mode and its current spear entries stay out of shops', () => {
  const normal = visibleStoryClasses(storyClasses, false);
  const debug = visibleStoryClasses(storyClasses, true);

  assert.deepEqual(
    normal.map(entry => entry.id),
    ['dark-knight', 'assassin', 'warlock', 'priest', 'ranger', 'warrior', 'lancer'],
  );
  assert.equal(debug.length, 7);
  const lancer = normal.find(entry => entry.id === 'lancer');
  assert.ok(lancer);
  assert.equal(lancer.debugOnly, undefined);
  assert.equal(lancer.name, '龙枪武士');

  for (const spearId of ['basic-spear', 'dragon-fang-spear', 'sky-piercer-spear', 'abyss-dragon-spear', 'sovereign-dragon-spear']) {
    assert.equal(items.items[spearId]?.storeListed, false, spearId);
  }
  for (const spearId of ['militia-spear', 'iron-spear', 'hunter-spear', 'steel-spear', 'serpent-spear', 'cavalry-spear', 'armor-piercer-spear', 'moonlight-spear', 'dragon-blood-spear']) {
    assert.equal(items.items[spearId]?.storeListed, true, spearId);
  }
  assert.equal(
    Object.values(companions.definitions).some(def => def.classId === 'lancer'),
    false,
    '佣兵池当前没有龙枪佣兵',
  );
  assert.ok(menuPanels.classes.lancer);
  assert.ok(menuPanels.character.classPortraits.lancer);
  assert.ok(menuPanels.assets['party-class-lancer']);
});

test('spear ladder keeps 1-105 weapons on the same 15-grade curve with 14 unique visuals and polished copy', () => {
  const spearIds = Object.keys(items.items).filter(id => items.items[id]!.kind === 'spear');
  assert.equal(spearIds.length, SPEAR_LADDER.length);
  assert.equal(SPEAR_WEAPON_STYLES.length, SPEAR_LADDER.length);

  const seenStyles = new Set<string>();
  const seenIcons = new Set<string>();
  const seenGrounds = new Set<string>();

  const references: Record<number, string> = {
    5: 'greatsword',
    10: 'bulova',
    17: 'double-crescent-blade',
    24: 'giant-destruction-sword',
    28: 'dragon-tooth-2',
    30: 'dragon-tooth-2',
    38: 'great-sword',
    47: 'giant-extreme-sword',
    61: 'bloody-dragon',
    70: 'giant-genocide-sword',
    80: 'lance-of-longinus',
    100: 'destruction-scepter',
    105: 'giant-sword-of-truth',
  };

  for (const entry of SPEAR_LADDER) {
    const item = items.items[entry.id]!;
    const numbers = stats.equipment[entry.id]!;
    const style = resolveSpearWeaponStyle(entry.id);
    assert.equal(item.level, entry.level, entry.id);
    assert.equal(item.icon, style.icon.file, entry.id);
    assert.deepEqual(item.groundSprite, {
      file: style.ground.file,
      width: style.ground.width,
      height: style.ground.height,
      anchorX: style.ground.anchorX,
      anchorY: style.ground.anchorY,
    }, entry.id);
    assert.deepEqual(item.equipment?.classes, ['lancer'], entry.id);
    assert.equal(item.equipment?.twoHanded, true, entry.id);
    assert.equal(numbers.gradeVariants?.length, 15, entry.id);
    assert.equal(numbers.gradeVariants![0]!.attack, entry.min, entry.id);
    assert.equal(numbers.gradeVariants![2]!.attack, entry.standard, entry.id);
    assert.equal(numbers.gradeVariants![10]!.attack, entry.unique, entry.id);
    assert.equal(numbers.gradeVariants![14]!.attack, entry.max, entry.id);
    assert.equal(numbers.criticalRate, entry.crit, entry.id);
    assert.equal(numbers.hitBonus, entry.hit, entry.id);
    assert.deepEqual(numbers.enhancementUses, entry.uses, entry.id);
    assert.equal(numbers.socketLimit, entry.socketLimit, entry.id);

    const appearance = wardrobe.equipment[entry.id];
    assert.ok(appearance, entry.id);
    assert.deepEqual(appearance.main, { spear: style.styleId }, entry.id);
    assert.equal(wardrobe.variants[style.styleId]?.length, 30, entry.id);
    seenStyles.add(style.styleId);
    seenIcons.add(style.icon.file);
    seenGrounds.add(style.ground.file);
    assert.equal(item.description.includes('调试模式'), false, `${entry.id} 不应含调试备注`);
    assert.equal(item.description.includes('过渡武器'), false, `${entry.id} 不应含开发备注`);

    const reference = references[entry.level];
    if (reference) {
      const referenceStandard = stats.equipment[reference]!.gradeVariants![2]!.attack;
      assert.equal(entry.standard, Math.round(referenceStandard * 0.866), `${entry.id} 应取同级双手武器的 86.6%`);
    }
  }

  assert.equal(items.items['militia-spear']!.name, '青铜战矛');
  assert.equal(seenStyles.size, SPEAR_LADDER.length, '14 把长枪应各自对应独立手持款式');
  assert.equal(seenIcons.size, SPEAR_LADDER.length, '14 把长枪应各自对应独立背包图标');
  assert.equal(seenGrounds.size, SPEAR_LADDER.length, '14 把长枪应各自对应独立地面掉落图');
  for (let i = 1; i <= SPEAR_LADDER.length; i++) {
    assert.equal(wardrobe.variants[`spear-style-${i}`]?.length, 30, `spear-style-${i}`);
  }
  assert.equal(stats.equipment['sovereign-dragon-spear']!.gradeVariants![14]!.attack, 310);
});

test('spears join the two-handed shop tab and the weapon, unique and epic drop pools', () => {
  for (const entry of SPEAR_LADDER) {
    const shopEquipment = shops.equipment[entry.id];
    assert.ok(shopEquipment, entry.id);
    assert.equal(shopEquipment.variants.length, 15, entry.id);
    assert.equal(shopEquipment.concealedPrices.length, 128, entry.id);
    assert.equal(shopEquipment.dropLevel, entry.level, entry.id);
    assert.equal(shopEquipment.randomListed, items.items[entry.id]!.storeListed, entry.id);
  }

  for (const id of ['dragon-fang-spear', 'sky-piercer-spear']) {
    assert.equal(shops.equipment[id]!.uniqueListed, true, id);
    assert.ok(drops.equipment.unique.some(choice => choice.item === id), id);
  }
  for (const id of ['abyss-dragon-spear', 'sovereign-dragon-spear']) {
    assert.equal(shops.equipment[id]!.uniqueListed, false, id);
    assert.ok(drops.equipment.epic.some(choice => choice.item === id), id);
  }
  for (const entry of SPEAR_LADDER) {
    if (!items.items[entry.id]!.storeListed) continue;
    assert.ok(drops.equipment.weapon.some(choice => choice.item === entry.id), entry.id);
  }

  const session = new Session(campaign, undefined, undefined, items);
  const store = new Storefront(shops, items, stats, session, 'weapons-dealer-f31d78ce', 'shadow-camp');
  assert.equal(store.shop.categories.includes('spear'), false);
  store.selectCategory('two-handed');
  assert.ok(store.offers.some(offer => items.items[offer.instance.item]!.kind === 'spear'), '双手武器页签应包含长枪');
  assert.ok(store.offers.some(offer => offer.instance.item === 'serpent-spear'), '28 级常规长枪应在货架上');
});

test('starting a story as lancer equips basic-spear, applies 650‰ spear strength scaling and keeps story poses', () => {
  const hero = world.actors[campaign.start.actor]!;
  const lancer = storyClasses.classes.find(entry => entry.id === 'lancer')!;
  const session = newStorySession(campaign, hero, lancer, items, stats, battle, companions);

  assert.equal(session.character?.classId, 'lancer');
  assert.deepEqual(session.bag.equipmentItems(), { 'main-hand': 'basic-spear' });
  assert.ok(session.character?.appearance.clips['lie-side-south']);

  const fighter = new BattleCharacter('lancer', stats, items);
  assert.ok(fighter.panel.physicalAttack >= 20);
});

test('wardrobe composes spear combat carry, town back-slung carry and multi-style weapon swap', () => {
  const combatRecipe = costumeRecipe(wardrobe, items, { 'main-hand': 'basic-spear' }, 'lancer', undefined, undefined, false);
  assert.equal(combatRecipe.variants.spear, 'spear-style-1');
  assert.equal(combatRecipe.poses['idle-south'], 'spear-idle-south');
  assert.equal(combatRecipe.poses['walk-north'], 'spear-walk-north');
  assert.equal(combatRecipe.poses['town-idle-south'], undefined, '内部城镇键不应直接混入运行时动画列表');

  const townRecipe = costumeRecipe(wardrobe, items, { 'main-hand': 'basic-spear' }, 'lancer', undefined, undefined, true);
  assert.equal(townRecipe.poses['idle-south'], 'spear-town-idle-south');
  assert.equal(townRecipe.poses['walk-north'], 'spear-town-walk-north');

  const dragonRecipe = costumeRecipe(wardrobe, items, { 'main-hand': 'dragon-fang-spear' }, 'lancer', undefined, undefined, false);
  assert.equal(dragonRecipe.variants.spear, 'spear-style-7');

  const sovereignRecipe = costumeRecipe(wardrobe, items, { 'main-hand': 'sovereign-dragon-spear' }, 'lancer', undefined, undefined, false);
  assert.equal(sovereignRecipe.variants.spear, 'spear-style-14');

  // 原版职业在城镇仍保持徒手城镇姿态不变
  const warriorTown = costumeRecipe(wardrobe, items, { 'main-hand': 'basic-greatsword' }, 'warrior', undefined, undefined, true);
  assert.equal(warriorTown.poses['idle-south'], wardrobe.stances['unarmed:empty']?.['idle-south']);
});

test('directional line, sector and front-circle hitboxes match spear reach across all 4 facings without hitting behind', () => {
  const vectors: Record<Facing, [number, number]> = {
    east: [1, 0],
    west: [-1, 0],
    south: [0, 1],
    north: [0, -1],
  };

  for (const facing of ['east', 'west', 'south', 'north'] as const) {
    const [fx, fy] = vectors[facing];
    const px = -fy;
    const py = fx;
    const caster = actorAt('player', 200, 200, 'party', facing);

    const nearFront = actorAt('near-front', 200 + fx * 32, 200 + fy * 32);
    const midFront = actorAt('mid-front', 200 + fx * 58 + px * 10, 200 + fy * 58 + py * 10);
    const farFront = actorAt('far-front', 200 + fx * 86, 200 + fy * 86);
    const flankLeft = actorAt('flank-left', 200 + fx * 18 + px * 44, 200 + fy * 18 + py * 44);
    const behind = actorAt('behind', 200 - fx * 24, 200 - fy * 24);
    const pool = [caster, farFront, flankLeft, behind, midFront, nearFront];

    const dragonCue = battle.skills['dragon-pierce']!.action!.events.find(e => e.kind === 'units')!;
    assert.equal(dragonCue.kind, 'units');
    const extraMid = actorAt('mid-2', 200 + fx * 46, 200 + fy * 46);
    const pierceHits = resolveCueTargets(dragonCue.cues[0]!, caster, undefined, [...pool, extraMid]).map(a => a.id);
    assert.deepEqual(pierceHits, ['near-front', 'mid-2'], `pierce cap facing ${facing}`);

    const flurryUnits = battle.skills['flurry-thrust']!.action!.events.filter(e => e.kind === 'units');
    const flurryFinisherCue = flurryUnits[2]!;
    assert.equal(flurryFinisherCue.kind, 'units');
    const lineHits = resolveCueTargets(flurryFinisherCue.cues[0]!, caster, undefined, pool).map(a => a.id);
    assert.deepEqual(lineHits, ['near-front', 'mid-front'], `line facing ${facing}`);

    const whirlEvents = battle.skills['whirl-sweep']!.action!.events;
    const sweepUnits = whirlEvents.filter(e => e.kind === 'units');
    assert.deepEqual(sweepUnits.map(e => e.frame), [2, 4, 10]);
    assert.ok(whirlEvents.some(e => e.kind === 'swing' && e.frame === 0 && e.effects.some(fx => fx.effect === 'spear-flower-spin')));
    assert.ok(whirlEvents.some(e => e.kind === 'swing' && e.frame === 9 && e.effects.some(fx => fx.effect === 'spear-gale-sweep')));
    const lancerClassForSweep = battle.classes.find(c => c.id === 'lancer')!;
    assert.equal(lancerClassForSweep.actor.clips[`skill-whirl-sweep-${facing}`]?.frames, 18, facing);
    assert.equal(wardrobe.poses[`spear-skill-whirl-sweep-${facing}`]?.frames.length, 18, facing);
    const galeSweepCue = sweepUnits[2]!;
    assert.equal(galeSweepCue.kind, 'units');
    const sweepHits = resolveCueTargets(galeSweepCue.cues[0]!, caster, undefined, pool).map(a => a.id);
    assert.deepEqual(sweepHits, ['near-front', 'flank-left', 'mid-front'], `sector facing ${facing}`);

    const slamCue = battle.skills['dragon-slam']!.action!.events.find(e => e.kind === 'units')!;
    assert.equal(slamCue.kind, 'units');
    const slamHits = resolveCueTargets(slamCue.cues[0]!, caster, undefined, pool).map(a => a.id);
    assert.deepEqual(slamHits, ['near-front', 'mid-front'], `front-circle facing ${facing}`);
  }
});

test('sovereign-pierce executes 3-act dome pulses, full-screen 4-way cross shockwaves and explicit directional visuals without tinting', () => {
  const skill = battle.skills['sovereign-pierce']!;
  const action = skill.action!;
  assert.equal(action.requiresTarget, false);

  const unitEvents = action.events.filter(e => e.kind === 'units');
  assert.deepEqual(unitEvents.map(e => e.frame), [3, 6, 9, 17, 19]);

  const caster = actorAt('player', 400, 400, 'party', 'south');
  const domeTouch = actorAt('dome-touch', 400 + 48, 400 - 20);
  const farEast = actorAt('far-east', 400 + 300, 400 + 12);
  const farWest = actorAt('far-west', 400 - 290, 400 - 10);
  const farSouth = actorAt('far-south', 400 + 8, 400 + 215);
  const farNorth = actorAt('far-north', 400 - 12, 400 - 210);
  const diagCorner = actorAt('diag-corner', 400 + 110, 400 + 110);
  const pool = [caster, farEast, farWest, farSouth, farNorth, diagCorner, domeTouch];

  for (const domeEvent of unitEvents.slice(0, 3)) {
    const domeHits = resolveCueTargets(domeEvent.cues[0]!, caster, undefined, pool).map(a => a.id);
    assert.deepEqual(domeHits, ['dome-touch']);
  }

  for (const crossEvent of unitEvents.slice(3)) {
    assert.equal(crossEvent.cues[0]!.areaShape?.kind, 'cross');
    const crossHits = resolveCueTargets(crossEvent.cues[0]!, caster, undefined, pool).map(a => a.id);
    assert.deepEqual(new Set(crossHits), new Set(['dome-touch', 'far-north', 'far-south', 'far-west', 'far-east']));
    assert.equal(crossHits.includes('diag-corner'), false);
  }

  assert.ok(battle.attackEffects['spear-sovereign-beam']!.clips.west!.frameWidth >= 320);
  assert.ok(battle.attackEffects['spear-sovereign-beam']!.clips.south!.frameHeight >= 220);
  assert.ok(battle.attackEffects['spear-sovereign-dome-back']!.clips.default);
  assert.ok(battle.attackEffects['spear-sovereign-dome']!.clips.default);
  assert.ok(battle.attackEffects['spear-sovereign-charge']!.clips.default);

  const spawned: { name: string; variant: string; placement?: string }[] = [];
  const dispatcher = new CombatActionDispatcher({
    runtime: new CombatRuntime(() => 0),
    catalog: battle,
    actor: id => (id === caster.id ? caster : undefined),
    candidates: () => pool,
    random: () => 0.5,
    viewport: () => ({ width: 320, height: 213 }),
    pose: () => {},
    effect: (name, variant, _pos, placement) => { spawned.push({ name, variant, placement }); },
    flight: () => {},
    screen: () => {},
    notify: () => {},
    canSummonAt: () => true,
    nearestSummonSpot: (_p, _b, pref) => pref,
    beginSummons: () => {},
    summon: () => undefined,
  });

  const playback = { caster, basicAttack: null, skill: { id: 'sovereign-pierce', level: 1, action }, facing: 'west' as Facing };
  dispatcher.frame(playback, 0);
  dispatcher.frame(playback, 12);
  dispatcher.frame(playback, 16);

  assert.ok(spawned.some(e => e.name === 'spear-sovereign-dome-back' && e.variant === 'default' && e.placement === 'ground'));
  assert.ok(spawned.some(e => e.name === 'spear-sovereign-dome' && e.variant === 'default' && e.placement === 'above-characters'));
  assert.ok(spawned.some(e => e.name === 'spear-sovereign-charge' && e.variant === 'default'));
  assert.ok(spawned.some(e => e.name === 'spear-sovereign-beam' && e.variant === 'north' && e.placement === 'ground'));
  assert.ok(spawned.some(e => e.name === 'spear-sovereign-beam' && e.variant === 'west' && e.placement === 'above-characters'));
  assert.ok(spawned.some(e => e.name === 'spear-sovereign-beam' && e.variant === 'east' && e.placement === 'above-characters'));
  assert.ok(spawned.some(e => e.name === 'spear-sovereign-beam' && e.variant === 'south' && e.placement === 'above-characters'));

  const lancerClass = battle.classes.find(c => c.id === 'lancer')!;
  for (const facing of ['south', 'west', 'north', 'east'] as const) {
    assert.equal(lancerClass.actor.clips[`skill-sovereign-pierce-${facing}`]?.frames, 28, facing);
  }
  assert.equal(action.combatUnits!.some(u => u.effect === 'buff'), false, '万圣龙王破不应附带令角色变色的 buff');

  const shakeSummary: Record<string, number[]> = {};
  for (const sid of lancerClass.skills) {
    const sk = battle.skills[sid]!;
    if (!sk.action) continue;
    const frames = sk.action.events
      .filter(ev => (ev.kind === 'feedback' && ev.shake) || (ev.kind === 'units' && ev.dispatch?.shake))
      .map(ev => ev.frame);
    if (frames.length) shakeSummary[sid] = frames;
  }
  assert.deepEqual(shakeSummary, { 'dragon-slam': [4], 'sovereign-pierce': [17] });
});

test('spear passive polearm-reach extends directional hitbox reach only when wielding a spear', () => {
  const loadout = { levels: { 'spear-mastery': 4, 'polearm-reach': 4 } };
  const withSpear = passiveModifiers(battle, 'lancer', loadout, 'spear');
  const withSword = passiveModifiers(battle, 'lancer', loadout, 'longsword');
  assert.ok(withSpear.some(m => m.attribute === 'attackRangeBonusUnits'));
  assert.equal(withSword.length, 0);

  const bonusUnits = 2;
  const caster = actorAt('player', 100, 100, 'party', 'east');
  const edgeEnemy = actorAt('edge-enemy', 184, 100);
  const dragonCue = battle.skills['dragon-pierce']!.action!.events.find(e => e.kind === 'units')!;
  assert.equal(dragonCue.kind, 'units');
  assert.deepEqual(resolveCueTargets(dragonCue.cues[0]!, caster, undefined, [caster, edgeEnemy], [], 0), []);
  assert.deepEqual(
    resolveCueTargets(dragonCue.cues[0]!, caster, undefined, [caster, edgeEnemy], [], bonusUnits).map(a => a.id),
    ['edge-enemy'],
  );
});

test('spear 3-hit basic attack combo chains mid-range thrust into 180-degree sweep and forward lift', () => {
  const lancerClass = battle.classes.find(c => c.id === 'lancer')!;
  const step0 = resolveBasicAttack(battle, lancerClass, undefined, 0);
  const step1 = resolveBasicAttack(battle, lancerClass, undefined, 1);
  const step2 = resolveBasicAttack(battle, lancerClass, undefined, 2);

  assert.equal(step0.approachDistanceUnits, 6);
  assert.equal(step0.targeting, undefined);
  assert.equal(step1.targeting?.areaShape?.kind, 'sector');
  assert.equal(step2.targeting?.areaShape?.kind, 'sector');

  const caster = actorAt('player', 100, 100, 'party', 'east');
  const frontA = actorAt('front-a', 148, 100);
  const frontB = actorAt('front-b', 132, 128);
  const behind = actorAt('behind', 72, 100);
  const combatants = [caster, frontA, frontB, behind];

  let nowFrame = 0;
  let playFrame: ((index: number) => void) | undefined;
  let playComplete: (() => void) | undefined;
  const hitLog: string[][] = [];
  const cooldowns = new CombatCooldownStore(() => nowFrame);

  const controller = new CombatController('player', step0, {
    cooldowns: cooldowns.forActor('player'),
    actor: id => combatants.find(c => c.id === id),
    candidates: () => combatants,
    facing: () => 'east',
    moveToward: () => { throw new Error('长枪在 48px 中距离应直接出枪无需继续贴脸'); },
    stop: () => {},
    canStand: () => true,
    relocate: () => {},
    selectBasicAttack: (_normal, step) => resolveBasicAttack(battle, lancerClass, undefined, step),
    play: (_action, onFrame, onComplete) => {
      playFrame = onFrame;
      playComplete = onComplete;
      return () => {};
    },
    frame: (action, index, contact, _unitsReady, areaContact) => {
      if (!action.basicAttack || index !== action.basicAttack.strikeFrame) return;
      if (action.basicAttack.targeting) areaContact?.();
      else if (action.target) contact(action.target.id);
    },
    contact: event => { hitLog.push([event.targetId]); },
    areaContact: event => {
      const targets = resolveCueTargets(
        event.basicAttack.targeting!,
        { ...caster, facing: event.facing ?? caster.facing },
        undefined,
        combatants,
      );
      hitLog.push(targets.map(t => t.id));
    },
    clearEffects: () => {},
  });
  controller.useClock(() => nowFrame);

  assert.equal(controller.requestTarget('front-a'), 'started');
  playFrame!(step0.strikeFrame);
  nowFrame += step0.effectiveCycleFrames;
  playComplete!();
  assert.deepEqual(hitLog[0], ['front-a']);

  assert.equal(controller.requestTarget('front-a'), 'started');
  playFrame!(step1.strikeFrame);
  nowFrame += step1.effectiveCycleFrames;
  playComplete!();
  assert.deepEqual(new Set(hitLog[1]), new Set(['front-a', 'front-b']));
  assert.equal(hitLog[1]!.includes('behind'), false);

  assert.equal(controller.requestTarget('front-a'), 'started');
  playFrame!(step2.strikeFrame);
  nowFrame += step2.effectiveCycleFrames;
  playComplete!();
  assert.deepEqual(new Set(hitLog[2]), new Set(['front-a', 'front-b']));
  assert.equal(hitLog[2]!.includes('behind'), false);
});

test('CombatEffectExecutor reads passive skillDamageBonus via port.attribute rather than buffs-only conditions', () => {
  const conditions = new CombatConditions();
  const baseFighter = {
    level: 10, physicalAttack: 100, defense: 0, defenseRate: 0, physicalResistanceBonus: 0,
    magicAttack: 100, maxHealth: 500, hitBase: 1000, hitBonus: 0, evasionBase: 0, evasionBonus: 0,
    criticalRate: 0, criticalResistance: 1000, criticalDamage: 1500, criticalDamageResistance: 0,
    weaponBlock: 0, shieldBlock: 0, physicalResistance: 0, magicResistance: 0,
  };
  const runWithSkillDamageBonus = (passiveBonus: number): number => {
    let dealt = 0;
    const port: CombatEffectPort = {
      conditions,
      random: () => 0.5,
      run: work => work(),
      available: () => true,
      partySide: id => id === 'player',
      fighter: () => baseFighter,
      position: () => ({ x: 0, y: 0 }),
      vitals: () => ({ health: 500, mana: 100, maxMana: 100 }),
      attribute: (_id, key) => (key === 'skillDamageBonus' ? passiveBonus : key === 'physicalAttack' ? 100 : 0),
      valueSourceId: id => id,
      prepare: () => ({ source: 'physicalAttack', weightedAddition: 0, fixedAddition: 0, operation: { kind: 'multiply-thousandth', ratePerThousand: 1000 } }),
      applyBuff: () => true,
      stateRequest: (_s, _t, state) => ({ state, sourceRelation: 'hostile' }),
      stateAccepted: () => {},
      commandSummons: () => 'success',
      summon: () => 'success',
      restoreHealth: () => {},
      setMana: () => {},
      healAccepted: () => {},
      learnedBuff: () => undefined,
      rearBonus: () => 0,
      reactions: () => {},
      hit: (_ev, hit) => { dealt = hit.damage; },
      dropMana: () => {},
      showHit: () => {},
    };
    const executor = new CombatEffectExecutor(port);
    const unit = battle.skills['dragon-pierce']!.action!.combatUnits![0]!;
    executor.execute({
      casterId: 'player',
      targetId: 'enemy',
      cueIndex: 0,
      skill: {
        id: 'dragon-pierce',
        level: 1,
        action: { ...battle.skills['dragon-pierce']!.action!, combatUnits: [unit] },
      },
    });
    return dealt;
  };

  const withoutPassive = runWithSkillDamageBonus(0);
  const withDragonSpirit = runWithSkillDamageBonus(270);
  assert.ok(withDragonSpirit > withoutPassive, `被动技能增伤应提高伤害：${withoutPassive} -> ${withDragonSpirit}`);
});

test('CombatActionDispatcher and CombatPresenter honor explicit visual effect variants across all dispatch paths', () => {
  const caster = actorAt('player', 100, 100, 'party', 'east');
  const target = actorAt('enemy', 140, 100, 'hostile', 'west');
  const spawned: { name: string; variant: string; recipientId?: string }[] = [];
  const dispatcher = new CombatActionDispatcher({
    runtime: new CombatRuntime(() => 0),
    catalog: battle,
    actor: id => (id === 'player' ? caster : id === 'enemy' ? target : undefined),
    candidates: () => [caster, target],
    random: () => 0.5,
    viewport: () => ({ width: 320, height: 213 }),
    pose: () => {},
    effect: (name, variant, _pos, _placement, recipientId) => { spawned.push({ name, variant, recipientId }); },
    flight: () => {},
    screen: () => {},
    notify: () => {},
    canSummonAt: () => true,
    nearestSummonSpot: (_p, _b, pref) => pref,
    beginSummons: () => {},
    summon: () => undefined,
  });

  const basic = {
    ...resolveBasicAttack(battle, battle.classes[0]!),
    strikeFrame: 0,
    swingFrame: null,
    targetEffects: [{ effect: 'spear-sovereign-beam', recipient: 'target' as const, placement: 'above-characters' as const, variant: 'south' as const }],
    dispatch: {
      breaksStealth: true,
      casterEffects: [{ effect: 'spear-sovereign-beam', recipient: 'caster' as const, placement: 'ground' as const, variant: 'north' as const }],
    },
  };
  dispatcher.frame({ caster, target, basicAttack: basic, facing: 'east' }, 0);

  const syntheticAction = {
    ...battle.skills['sovereign-pierce']!.action!,
    events: [
      {
        kind: 'units' as const,
        frame: 0,
        cues: [],
        dispatch: {
          breaksStealth: true,
          casterEffects: [{ effect: 'spear-sovereign-beam', recipient: 'caster' as const, placement: 'above-characters' as const, variant: 'west' as const }],
        },
      },
      {
        kind: 'summon' as const,
        frame: 1,
        creatures: [],
        placement: { searchGapPx: 8, searchExtentPx: 16, offsetChoices: [{ x: 0, y: 0 }], jitterPx: 0 },
        effect: 'impact-spark',
        dispatch: {
          breaksStealth: false,
          casterEffects: [{ effect: 'spear-sovereign-beam', recipient: 'caster' as const, placement: 'above-characters' as const, variant: 'east' as const }],
        },
      },
    ],
  };
  dispatcher.frame({ caster, target, basicAttack: null, skill: { id: 'test', level: 1, action: syntheticAction }, facing: 'east' }, 0);
  dispatcher.frame({ caster, target, basicAttack: null, skill: { id: 'test', level: 1, action: syntheticAction }, facing: 'east' }, 1);

  assert.deepEqual(
    spawned.map(s => `${s.variant}:${s.recipientId}`),
    ['south:enemy', 'north:player', 'west:player', 'east:player'],
  );

  const presenterCalls: { name: string; variant: string }[] = [];
  const phaserScene = createFakePhaserScene();
  phaserScene.events.on('skill-effect', (event: { name: string; variant: string }) => {
    presenterCalls.push({ name: event.name, variant: event.variant });
  });
  const lancerActor = battle.classes.find(c => c.id === 'lancer')!.actor;
  const fakeVisual = (x: number, y: number) =>
    ({
      entity: { id: 'actor', actor: lancerActor.id, x, y, flip: false },
      actor: lancerActor,
      layers: [],
      container: createFakeContainer(x, y),
    }) as never;
  const presenter = new CombatPresenter(
    phaserScene,
    battle,
    id => (id === 'player' ? fakeVisual(100, 100) : id === 'enemy' ? fakeVisual(140, 100) : undefined),
    () => [caster, target],
  );

  presenter.showEffects('player', [{ effect: 'spear-sovereign-beam', recipient: 'caster', placement: 'ground', variant: 'north' }]);
  presenter.showUnitFeedback(
    { casterId: 'player', targetId: 'enemy', cueIndex: 0, skill: { id: 'test', level: 1, action: syntheticAction } },
    'success',
    { target: 'area', targetRangePx: 80, effects: [{ effect: 'spear-sovereign-beam', recipient: 'target', placement: 'above-characters', variant: 'west' }] },
  );
  assert.deepEqual(presenterCalls, [
    { name: 'spear-sovereign-beam', variant: 'north' },
    { name: 'spear-sovereign-beam', variant: 'west' },
  ]);
});

test('CombatActorStats.learnedReactionBuff resolves armor-penetration from learned class passive reactions when prepared', () => {
  let prepared: Map<string, Set<string>> = new Map([['player', new Set(['piercing-momentum'])]]);
  const member = createTestMember({
    id: 'player',
    classId: 'lancer',
    skillLevels: { 'piercing-momentum': 1 },
  });
  const harness = createCombatTestHarness({
    battleCatalog: battle,
    hero: member,
    members: new Map([['player', member]]),
    sessionSkills: () => member.skills as never,
    preparedSkills: id => prepared.get(id),
    requiresPreparedSkills: true,
  });
  const rank1 = battle.skills['piercing-momentum']!.reactionsByRank![0]![0]!;
  assert.equal(rank1.kind, 'armor-penetration');
  if (rank1.kind === 'armor-penetration') {
    assert.deepEqual(harness.stats.learnedReactionBuff('player', 'armor-penetration'), rank1.buff);
  }

  prepared = new Map([['player', new Set()]]);
  assert.equal(harness.stats.learnedReactionBuff('player', 'armor-penetration'), undefined);
});

test('dragon-pierce armor shred reduces real enemy physicalResistance and displays 6.0s duration', () => {
  const skill = battle.skills['dragon-pierce']!;
  const rank1 = skill.ranks[0]!;
  assert.ok(rank1.details?.some(d => d.label === '持续时间：' && d.value === '6.0秒'));

  const buffUnit = skill.action!.combatUnits!.find(u => u.effect === 'buff');
  assert.ok(buffUnit && buffUnit.effect === 'buff');
  const enemy = battle.enemies.find(e => e.attributes.physicalResistanceBonus > 100)!;
  assert.ok(enemy, 'should find a real enemy with positive physicalResistanceBonus');

  const conditions = new CombatConditions();
  const baseFighter = calculateEnemy(enemy);
  const before = conditions.fighter('enemy', baseFighter).physicalResistance;
  conditions.applyBuff('enemy', buffUnit.buff, buffUnit.ranks[0]!.strength, buffUnit.ranks[0]!.effect, 'player');
  const after = conditions.fighter('enemy', baseFighter).physicalResistance;
  assert.ok(after < before, `狂龙穿心破破甲应降低怪物物理抗性：${before} -> ${after}`);
});

test('piercing-momentum declares 8-rank armor-penetration reactions and triggers armor-break on physical hit', () => {
  const skill = battle.skills['piercing-momentum']!;
  assert.equal(skill.reactionsByRank?.length, 8);
  assert.equal(skill.companion?.reactionsByRank?.length, 8);
  assert.ok(skill.description.includes('物理攻击'));

  const loadout = { levels: { 'piercing-momentum': 4 } };
  const reactions = learnedSkillReactions(battle, 'lancer', loadout, 'hero');
  const armorPen = reactions.find(r => r.kind === 'armor-penetration');
  assert.ok(armorPen && armorPen.kind === 'armor-penetration');

  const member = createTestMember({
    id: 'player',
    classId: 'lancer',
    skillLevels: loadout.levels,
  });
  const harness = createCombatTestHarness({
    battleCatalog: battle,
    hero: member,
    members: new Map([['player', member]]),
    sessionSkills: () => member.skills as never,
    preparedSkills: new Map([['player', new Set(['piercing-momentum'])]]),
    requiresPreparedSkills: true,
  });

  const commands = resolveSkillReactions(
    reactions,
    { kind: 'physical-attack-effects', ownerId: 'player', opponentId: 'enemy', damageKind: 'physical', outcome: 'hit', armorBreakChance: 120 },
    {
      random: () => 0.01,
      learnedBuff: (id, sid) => harness.stats.learnedReactionBuff(id, sid),
    },
  );
  assert.equal(commands.length, 1);
  assert.equal(commands[0]!.kind, 'apply-buff');
  if (commands[0]!.kind === 'apply-buff') {
    assert.equal(commands[0]!.buff.key, 'armor-break');
    assert.equal(commands[0]!.buff.effect.applicationEffect, 'armor-break-impact');
  }
});

test('wardrobe spear stance excludes die poses and lancer preview wears dragon-scale-armor', () => {
  const spearStance = wardrobe.stances['spear:empty']!;
  for (const facing of ['south', 'west', 'north', 'east'] as const) {
    assert.equal(spearStance[`die-${facing}` as keyof typeof spearStance], undefined);
  }
  const previewPng = fs.readFileSync(new URL('../asset-source/assets/characters/story-preview-lancer/idle-south-normal.png', import.meta.url));
  const battlePng = fs.readFileSync(new URL('../asset-source/assets/characters/battle-lancer/idle-south-normal.png', import.meta.url));
  assert.equal(previewPng.equals(battlePng), false, '龙枪选职预览应身着龙鳞板甲，与无甲战斗默认图不同');
});

test('lancer active buffs keep character untinted, swap focus-edge and dragon-step VFX, and loop cast effects throughout duration', () => {
  assert.equal(battle.attackEffects['spear-focus-edge-back']?.clips.default?.frames, 10);
  assert.equal(battle.attackEffects['spear-focus-edge']?.clips.default?.frames, 10);
  assert.equal(battle.attackEffects['spear-dragon-step-back']?.clips.default?.frames, 12);
  assert.equal(battle.attackEffects['spear-dragon-step']?.clips.default?.frames, 12);

  const expected = [
    {
      skillId: 'focus-edge' as const,
      castEffects: [
        { effect: 'spear-focus-edge-back', recipient: 'caster', placement: 'ground' },
        { effect: 'spear-focus-edge', recipient: 'caster', placement: 'above-characters' },
      ],
      loopEffects: [
        { effect: 'spear-focus-edge-back', firstFrameAge: 10, placement: 'ground' },
        { effect: 'spear-focus-edge', firstFrameAge: 10, placement: 'above-characters' },
      ],
    },
    {
      skillId: 'dragon-step' as const,
      castEffects: [
        { effect: 'spear-dragon-step-back', recipient: 'caster', placement: 'ground' },
        { effect: 'spear-dragon-step', recipient: 'caster', placement: 'above-characters' },
      ],
      loopEffects: [
        { effect: 'spear-dragon-step-back', firstFrameAge: 12, placement: 'ground' },
        { effect: 'spear-dragon-step', firstFrameAge: 12, placement: 'above-characters' },
      ],
    },
    {
      skillId: 'gale-stance' as const,
      castEffects: [
        { effect: 'aura-ring', recipient: 'caster', placement: 'ground' },
        { effect: 'curse-wind-ring', recipient: 'caster', placement: 'above-characters' },
      ],
      loopEffects: [
        { effect: 'aura-ring', firstFrameAge: 8, placement: 'ground' },
        { effect: 'curse-wind-ring', firstFrameAge: 5, placement: 'above-characters' },
      ],
    },
  ] as const;

  const focusJson = JSON.stringify(battle.skills['focus-edge']);
  assert.equal(focusJson.includes('starburst-gold'), false, '凝锋不应再使用 starburst-gold 竖枪拖影');
  assert.equal(focusJson.includes('flash-gold'), false, '凝锋不应再使用 flash-gold');
  assert.equal(battle.skills['focus-edge']!.action!.afterimages, undefined);
  assert.equal(JSON.stringify(battle.skills['dragon-step']).includes('curse-wind-ring'), false, '游龙步不应与疾风枪势共用 curse-wind-ring');

  for (const spec of expected) {
    const skill = battle.skills[spec.skillId]!;
    const action = skill.action!;
    assert.equal(action.events.length, 1, `${spec.skillId} 只需 F2 统一触发施放特效与增益`);
    const unitEvent = action.events[0]!;
    assert.equal(unitEvent.kind, 'units');
    assert.equal(unitEvent.frame, 2);
    assert.deepEqual(unitEvent.cues[0]!.effects, spec.castEffects, `${spec.skillId} F2 施放特效`);

    const buffUnit = action.combatUnits!.find(u => u.effect === 'buff');
    assert.ok(buffUnit && buffUnit.effect === 'buff', `${spec.skillId} 缺少增益单元`);
    for (const rank of buffUnit.ranks) {
      assert.equal(rank.effect.appearanceColors, undefined, `${spec.skillId} 不应改变人物颜色`);
      assert.deepEqual(rank.effect.loopEffects, spec.loopEffects, `${spec.skillId} 持续循环特效`);
    }

    const buffKey = buffUnit.buff;
    const rank1 = buffUnit.ranks[0]!;
    const lastActiveFrame = rank1.effect.simulationFrames!.lastActiveFrame;
    const conditions = new CombatConditions();
    conditions.applyBuff('player', buffKey, rank1.strength, rank1.effect, 'player');
    assert.equal(conditions.appearanceColors('player'), undefined, `${spec.skillId} 生效时不应产出染色数组`);
    assert.equal(conditions.activeAppearances().get('player')?.loops, true, `${spec.skillId} 生效时应标记存在持续循环表现`);

    const minFirstAge = Math.min(...spec.loopEffects.map(loop => loop.firstFrameAge));
    const maxFirstAge = Math.max(...spec.loopEffects.map(loop => loop.firstFrameAge));
    for (let age = 1; age < minFirstAge; age++) {
      conditions.update(60);
      assert.deepEqual(conditions.buffLoopFrames('player'), [], `${spec.skillId} age=${age} 仍在首轮施放期内`);
    }
    for (let age = minFirstAge; age <= maxFirstAge; age++) {
      conditions.update(60);
      const active = conditions.buffLoopFrames('player');
      const expectedAtAge = spec.loopEffects
        .filter(loop => age >= loop.firstFrameAge)
        .map(loop => ({ buff: buffKey, effect: loop.effect, frameAge: age, placement: loop.placement }));
      assert.deepEqual(active, expectedAtAge, `${spec.skillId} age=${age} 循环衔接`);
      for (const loop of spec.loopEffects) {
        if (age === loop.firstFrameAge) {
          const clipFrames = battle.attackEffects[loop.effect]!.clips.default!.frames;
          assert.equal(age % clipFrames, 0, `${spec.skillId} ${loop.effect} 接棒帧应对齐第 0 帧`);
        }
      }
    }

    for (let age = maxFirstAge + 1; age <= lastActiveFrame + 1; age++) conditions.update(60);
    assert.equal(conditions.buffLoopFrames('player').length, spec.loopEffects.length, `${spec.skillId} 末尾帧仍保持循环`);

    conditions.update(60);
    assert.deepEqual(conditions.buffLoopFrames('player'), [], `${spec.skillId} 结束后循环特效自动回收`);
  }
});

test('spear weapon style icons and ground drop sprites satisfy crisp pixel-art QA invariants', () => {
  const repoRoot = new URL('../', import.meta.url);
  assert.equal(fs.existsSync(new URL('asset-source/assets/items/ground/spear.png', repoRoot)), false);
  assert.equal(fs.existsSync(new URL('public/assets/items/ground/spear.png', repoRoot)), false);

  for (const style of SPEAR_WEAPON_STYLES) {
    const iconBytes = fs.readFileSync(new URL(`asset-source/${style.icon.file}`, repoRoot));
    const icon = PNG.sync.read(iconBytes);
    assert.equal(icon.width, 64, `${style.styleId} icon width`);
    assert.equal(icon.height, 64, `${style.styleId} icon height`);

    let iconSemi = 0;
    const iconColors = new Set<string>();
    for (let i = 0; i < icon.data.length; i += 4) {
      const a = icon.data[i + 3]!;
      if (a === 0) continue;
      if (a < 255) iconSemi++;
      iconColors.add(`${icon.data[i]},${icon.data[i + 1]},${icon.data[i + 2]}`);
    }
    assert.equal(iconSemi, 0, `${style.styleId} icon must have zero semi-transparent pixels`);
    assert.ok(iconColors.size > 0 && iconColors.size <= 16, `${style.styleId} icon color count ${iconColors.size}`);

    const iconWidth: number = icon.width;
    const iconHeight: number = icon.height;
    for (let y = 0; y < iconHeight; y += 2) {
      for (let x = 0; x < iconWidth; x += 2) {
        const i0: number = (y * iconWidth + x) * 4;
        for (const [dx, dy] of [[1, 0], [0, 1], [1, 1]] as const) {
          const i1: number = ((y + dy) * iconWidth + (x + dx)) * 4;
          for (let c = 0; c < 4; c++) {
            assert.equal(icon.data[i1 + c], icon.data[i0 + c], `${style.styleId} icon must use exact 2x2 blocks at (${x},${y})`);
          }
        }
      }
    }

    const groundSrcBytes = fs.readFileSync(new URL(`asset-source/${style.ground.file}`, repoRoot));
    const groundPubBytes = fs.readFileSync(new URL(`public/${style.ground.file}`, repoRoot));
    assert.equal(groundSrcBytes.equals(groundPubBytes), true, `${style.styleId} ground asset-source/public parity`);

    const ground = PNG.sync.read(groundSrcBytes);
    assert.equal(ground.width, 16, `${style.styleId} ground width`);
    assert.equal(ground.height, 16, `${style.styleId} ground height`);

    let groundSemi = 0;
    let shadowCount = 0;
    const groundColors = new Set<string>();
    for (let i = 0; i < ground.data.length; i += 4) {
      const r = ground.data[i]!;
      const g = ground.data[i + 1]!;
      const b = ground.data[i + 2]!;
      const a = ground.data[i + 3]!;
      if (a === 0) continue;
      if (a < 255) groundSemi++;
      groundColors.add(`${r},${g},${b}`);
      if (r === 0x18 && g === 0x1c && b === 0x18 && a === 255) shadowCount++;
    }
    assert.equal(groundSemi, 0, `${style.styleId} ground must have zero semi-transparent pixels`);
    assert.ok(groundColors.size > 0 && groundColors.size <= 16, `${style.styleId} ground color count ${groundColors.size}`);
    assert.ok(shadowCount > 0, `${style.styleId} ground must include #181c18 cast shadow pixels`);
  }
});
