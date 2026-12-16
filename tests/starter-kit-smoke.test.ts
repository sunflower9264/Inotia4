import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  parseBattle,
  parseCampaign,
  parseCharacterStats,
  parseCompanions,
  parseItemCatalog,
  parseMenuPanels,
  parseStoryClasses,
  parseWardrobe,
  parseWorld,
} from '../src/application/content-validation.ts';
import { captureSessionSave, prepareSavedGame, type SavedGameContent } from '../src/application/saved-game.ts';
import type { StoryWorldViewSnapshot } from '../src/application/world-snapshot.ts';
import { SAVE_FORMAT, SaveSlots } from '../src/domain/save-game.ts';
import { newStorySession } from '../src/domain/story-class.ts';
import { costumeRecipe } from '../src/domain/wardrobe.ts';
import { resolveMapClimate } from '../src/domain/weather-climate.ts';
import type { WorldMap } from '../src/domain/content.ts';
import { validateContent } from '../tools/validate-content.ts';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const publicRoot = path.join(repoRoot, 'public');
const readContent = (name: string): unknown =>
  JSON.parse(readFileSync(path.join(publicRoot, 'content', `${name}.json`), 'utf8'));

function loadStarterKit() {
  const campaign = parseCampaign(readContent('campaign'));
  const world = parseWorld(readContent('world'));
  const items = parseItemCatalog(readContent('items'));
  const characterStats = parseCharacterStats(readContent('character-stats'));
  const battleCatalog = parseBattle(readContent('battle'));
  const storyClasses = parseStoryClasses(readContent('story-classes'));
  const companions = parseCompanions(readContent('companions'));
  const wardrobe = parseWardrobe(readContent('wardrobe'));
  const menuPanels = parseMenuPanels(readContent('menu-panels'));
  const maps = new Map<string, WorldMap>(
    world.maps.map(entry => [
      entry.id,
      JSON.parse(readFileSync(path.join(publicRoot, entry.file), 'utf8')) as WorldMap,
    ]),
  );
  return {
    campaign,
    world,
    items,
    characterStats,
    battleCatalog,
    storyClasses,
    companions,
    wardrobe,
    menuPanels,
    maps,
  };
}

test('validateContent("public") passes cleanly on the starter kit', () => {
  const summary = validateContent(publicRoot);
  assert.ok(summary.maps >= 2, 'starter kit should ship at least starter-town and starter-field');
  assert.ok(summary.assets > 0);

  const kit = loadStarterKit();
  assert.equal(resolveMapClimate(kit.maps.get('starter-town')), 'sheltered');
  assert.equal(kit.maps.get('starter-town')?.townPose, true);
  assert.equal(resolveMapClimate(kit.maps.get('starter-field')), 'outdoor');
});

test('both starter classes (vanguard, arcanist) create valid sessions via newStorySession', () => {
  const kit = loadStarterKit();
  const heroActor = kit.world.actors[kit.campaign.start.actor];
  assert.ok(heroActor, 'start actor hero must exist in world.actors');
  assert.equal(heroActor.id, 'hero');
  assert.equal(heroActor.portrait, 'hero');

  for (const classId of ['vanguard', 'arcanist'] as const) {
    const classDef = kit.storyClasses.classes.find(entry => entry.id === classId);
    assert.ok(classDef, `story-classes must include ${classId}`);
    const session = newStorySession(
      kit.campaign,
      heroActor,
      classDef,
      kit.items,
      kit.characterStats,
      kit.battleCatalog,
      kit.companions,
    );
    assert.equal(session.hero?.classId, classId);
    assert.ok((session.hero?.player.health ?? 0) > 0);
    assert.ok((session.hero?.player.maxHealth ?? 0) > 0);
    const equipped = session.bag.equipmentItems(session.bag.equipmentFor('player'));
    assert.ok(equipped['main-hand'], `${classId} should start with a main-hand weapon equipped`);
  }
});

test('paper-doll costumeRecipe resolves starter vanguard equipment and updates weapon/body variants on equip', () => {
  const kit = loadStarterKit();
  const starterEquipment = {
    'main-hand': 'starter-sword',
    'off-hand': 'wooden-shield',
    body: 'starter-tunic',
  };
  const baseRecipe = costumeRecipe(kit.wardrobe, kit.items, starterEquipment, 'vanguard');
  assert.ok(baseRecipe.poses['idle-south'], 'vanguard sword+shield stance must provide idle-south');
  assert.ok(baseRecipe.poses['walk-south'], 'vanguard sword+shield stance must provide walk-south');
  assert.ok(baseRecipe.poses['attack-south'], 'vanguard sword+shield stance must provide attack-south');

  const upgradedEquipment = {
    'main-hand': 'iron-sword',
    'off-hand': 'wooden-shield',
    body: 'iron-armor',
  };
  const upgradedRecipe = costumeRecipe(kit.wardrobe, kit.items, upgradedEquipment, 'vanguard');
  assert.notEqual(
    upgradedRecipe.variants['weapon-main'],
    baseRecipe.variants['weapon-main'],
    'equipping iron-sword must change the weapon-main paper-doll variant',
  );
  assert.notEqual(
    upgradedRecipe.variants.body,
    baseRecipe.variants.body,
    'equipping iron-armor must change the body paper-doll variant',
  );
  assert.equal(
    upgradedRecipe.variants['weapon-off'],
    baseRecipe.variants['weapon-off'],
    'keeping wooden-shield preserves the weapon-off variant',
  );

  for (const variant of Object.values(upgradedRecipe.variants)) {
    assert.ok(kit.wardrobe.variants[variant], `resolved variant must exist in wardrobe.variants: ${variant}`);
  }
});

test('quest-starter-01 accepts, progresses on slime-scout defeats and slime-core acquisition, and completes cleanly', () => {
  const kit = loadStarterKit();
  const heroActor = kit.world.actors[kit.campaign.start.actor]!;
  const vanguard = kit.storyClasses.classes.find(entry => entry.id === 'vanguard')!;
  const session = newStorySession(
    kit.campaign,
    heroActor,
    vanguard,
    kit.items,
    kit.characterStats,
    kit.battleCatalog,
    kit.companions,
  );

  assert.equal(session.status('quest-starter-01'), 'available');
  assert.equal(session.accept('quest-starter-01'), true);
  assert.equal(session.status('quest-starter-01'), 'active');

  session.recordStoryDefeat('slime-scout');
  assert.equal(session.status('quest-starter-01'), 'active');
  session.recordStoryDefeat('slime-scout');
  assert.equal(session.status('quest-starter-01'), 'active', 'still needs slime-core item');

  session.bag.add('slime-core', 1);
  session.refresh();
  assert.equal(session.status('quest-starter-01'), 'ready');

  const moneyBefore = session.money;
  const ironSwordBefore = session.bag.count('iron-sword');
  assert.equal(session.complete('quest-starter-01'), true);
  assert.equal(session.status('quest-starter-01'), 'completed');
  assert.ok(session.money > moneyBefore, 'quest completion should grant gold reward');
  assert.equal(session.bag.count('iron-sword'), ironSwordBefore + 1, 'quest completion should grant iron-sword');
});

test('save & restore roundtrip succeeds with SAVE_FORMAT === 1 and neutral portrait resolution', () => {
  assert.equal(SAVE_FORMAT, 1);
  const kit = loadStarterKit();
  const heroActor = kit.world.actors[kit.campaign.start.actor]!;
  const vanguard = kit.storyClasses.classes.find(entry => entry.id === 'vanguard')!;
  const session = newStorySession(
    kit.campaign,
    heroActor,
    vanguard,
    kit.items,
    kit.characterStats,
    kit.battleCatalog,
    kit.companions,
  );
  session.gainMoney(250);
  session.accept('quest-starter-01');
  session.recordStoryDefeat('slime-scout');

  const town = kit.maps.get('starter-town')!;
  const facing = kit.campaign.start.facing === 'any' ? 'south' : kit.campaign.start.facing;
  const worldSnapshot: StoryWorldViewSnapshot = {
    location: { map: town.id, x: kit.campaign.start.x, y: kit.campaign.start.y, facing },
    generatedEntities: [],
    scene: {
      map: town.id,
      actors: [{
        id: 'player',
        ref: { source: 'party', memberId: 'player' },
        actor: heroActor.id,
        x: kit.campaign.start.x,
        y: kit.campaign.start.y,
        facing,
        visible: true,
      }],
    },
  };

  const captured = captureSessionSave(session, kit.world, {
    storyClasses: kit.storyClasses,
    menuPanels: kit.menuPanels,
    captureSaveWorld: () => ({ ok: true as const, map: { id: town.id, name: town.name }, world: worldSnapshot }),
  });
  assert.equal(captured.ok, true);
  if (!captured.ok) return;

  assert.equal(captured.record.format, 1);
  assert.equal(captured.record.summary.classId, 'vanguard');
  assert.equal(captured.record.summary.mapId, 'starter-town');
  assert.equal(captured.record.summary.portrait, kit.menuPanels.character.portraits.hero!.image);
  assert.ok(captured.record.summary.portrait.includes('hero'), 'neutral hero portrait should be used');

  const entries = new Map<string, string>();
  const slots = new SaveSlots<StoryWorldViewSnapshot>({
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => { entries.set(key, value); },
    removeItem: key => { entries.delete(key); },
  });
  slots.write(0, captured.record);

  const loaded = slots.inspect(0);
  assert.equal(loaded.kind, 'ok');
  if (loaded.kind !== 'ok') return;

  const savedContent: SavedGameContent = {
    campaign: kit.campaign,
    world: kit.world,
    storyClasses: kit.storyClasses,
    items: kit.items,
    characterStats: kit.characterStats,
    battleCatalog: kit.battleCatalog,
    companions: kit.companions,
  };
  const restored = prepareSavedGame(loaded.game, savedContent);
  assert.equal(restored.session.hero?.classId, 'vanguard');
  assert.equal(restored.session.money, session.money);
  assert.equal(restored.session.status('quest-starter-01'), 'active');
  assert.deepEqual(restored.world, worldSnapshot);
});
