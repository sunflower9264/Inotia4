import test from 'node:test';
import assert from 'node:assert/strict';
import type { BattleCatalog } from '../src/domain/battle.ts';
import type { Facing } from '../src/domain/content.ts';
import type { ItemCatalog } from '../src/domain/items.ts';
import { costumeRecipe, type CostumePose, type WardrobeCatalog } from '../src/domain/wardrobe.ts';
import {
  actionChoices,
  actionNotices,
  actionTimeline,
  activeEffectsAtFrame,
  armorChoices,
  characterPresets,
  classAssetInventory,
  classChoices,
  classPartSpecs,
  classPoseIds,
  classPoseMatrix,
  classWeaponCatalog,
  compatibleOffhands,
  defaultClassId,
  effectOverlayBounds,
  formatInventoryMarkdown,
  framePieces,
  Playback,
  poseBounds,
  PoseRepository,
  variantChoices,
  viewerRecipe,
  weaponChoices,
} from '../tools/warrior-viewer/model.ts';
import type {
  AudioCatalogLite,
  CompanionCatalogLite,
  EquipmentSelection,
  MenuPanelsLite,
  StatusHudLite,
  StoryClassesLite,
} from '../tools/warrior-viewer/model.ts';

const DIRECTIONS: Facing[] = ['south', 'west', 'north', 'east'];

function makePose(parts: string[], frames = 4, mirrorX = false): CostumePose {
  return {
    frameRate: 10,
    mirrorX,
    frames: Array.from({ length: frames }, (_, index) =>
      parts.map(part => ({
        part,
        piece: index % 2,
        x: index * 2,
        y: -4,
        scaleX: 1,
        scaleY: 1,
        angle: 0,
        alpha: 1,
      })),
    ),
  };
}

function createWorkbenchFixture() {
  const poses: Record<string, CostumePose> = {};
  const fourDir = (prefix: string, parts: string[], frames = 4): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const dir of DIRECTIONS) {
      const id = `${prefix}-${dir}`;
      poses[id] = makePose(parts, frames, dir === 'east');
      out[`${prefix.split(':').at(-1)}-${dir}`] = id;
    }
    return out;
  };

  const unarmedStance: Record<string, string> = {
    ...fourDir('unarmed:idle', ['body', 'head-front'], 2),
    ...fourDir('unarmed:walk', ['body', 'head-front'], 4),
    ...fourDir('unarmed:attack', ['body', 'head-front'], 4),
  };
  const swordShieldStance: Record<string, string> = {
    ...fourDir('swsh:idle', ['body', 'head-front', 'sword', 'shield'], 2),
    ...fourDir('swsh:walk', ['body', 'head-front', 'sword', 'shield'], 4),
    ...fourDir('swsh:attack', ['body', 'head-front', 'sword', 'shield'], 5),
    ...fourDir('swsh:skill-cleave', ['body', 'head-front', 'sword', 'shield'], 6),
    ...fourDir('swsh:town-idle', ['body', 'head-front'], 2),
    ...fourDir('swsh:town-walk', ['body', 'head-front'], 4),
  };
  const staffStance: Record<string, string> = {
    ...fourDir('staff:idle', ['body', 'head-front', 'staff'], 2),
    ...fourDir('staff:walk', ['body', 'head-front', 'staff'], 4),
    ...fourDir('staff:attack', ['body', 'head-front', 'staff'], 4),
  };
  const sharedPoses: Record<string, string> = {};
  for (const dir of DIRECTIONS) {
    const id = `shared-die-${dir}`;
    poses[id] = makePose(['body', 'head-front'], 6, dir === 'east');
    sharedPoses[`die-${dir}`] = id;
  }

  const catalog = {
    version: 1,
    textures: [{ key: 'sheet-0', file: 'assets/wardrobe/sheet-0.webp' }],
    sprites: {
      'body-0': { texture: 'sheet-0', x: 0, y: 0, width: 16, height: 24, anchorX: 8, anchorY: 20 },
      'body-1': { texture: 'sheet-0', x: 16, y: 0, width: 16, height: 24, anchorX: 8, anchorY: 20 },
      'body-iron-0': { texture: 'sheet-0', x: 32, y: 0, width: 16, height: 24, anchorX: 8, anchorY: 20 },
      'body-iron-1': { texture: 'sheet-0', x: 48, y: 0, width: 16, height: 24, anchorX: 8, anchorY: 20 },
      'head-0': { texture: 'sheet-0', x: 64, y: 0, width: 14, height: 14, anchorX: 7, anchorY: 12 },
      'head-1': { texture: 'sheet-0', x: 80, y: 0, width: 14, height: 14, anchorX: 7, anchorY: 12 },
      'sword-0': { texture: 'sheet-0', x: 0, y: 24, width: 18, height: 18, anchorX: 4, anchorY: 14 },
      'sword-1': { texture: 'sheet-0', x: 18, y: 24, width: 18, height: 18, anchorX: 4, anchorY: 14 },
      'sword-iron-0': { texture: 'sheet-0', x: 36, y: 24, width: 20, height: 20, anchorX: 4, anchorY: 15 },
      'sword-iron-1': { texture: 'sheet-0', x: 56, y: 24, width: 20, height: 20, anchorX: 4, anchorY: 15 },
      'shield-0': { texture: 'sheet-0', x: 0, y: 48, width: 12, height: 14, anchorX: 6, anchorY: 7 },
      'shield-1': { texture: 'sheet-0', x: 12, y: 48, width: 12, height: 14, anchorX: 6, anchorY: 7 },
      'staff-0': { texture: 'sheet-0', x: 24, y: 48, width: 22, height: 22, anchorX: 11, anchorY: 18 },
      'staff-1': { texture: 'sheet-0', x: 46, y: 48, width: 22, height: 22, anchorX: 11, anchorY: 18 },
    },
    defaults: {
      body: 'body',
      'head-front': 'head-front',
    },
    variants: {
      body: ['body-0', 'body-1'],
      'body-style-iron': ['body-iron-0', 'body-iron-1'],
      'head-front': ['head-0', 'head-1'],
      'sword-style-starter': ['sword-0', 'sword-1'],
      'sword-style-iron': ['sword-iron-0', 'sword-iron-1'],
      'shield-style-wood': ['shield-0', 'shield-1'],
      'staff-style-starter': ['staff-0', 'staff-1'],
    },
    equipment: {
      'starter-sword': { main: { sword: 'sword-style-starter' }, offHand: {} },
      'iron-sword': { main: { sword: 'sword-style-iron' }, offHand: {} },
      'wooden-shield': { main: { shield: 'shield-style-wood' }, offHand: {} },
      'starter-staff': { main: { staff: 'staff-style-starter' }, offHand: {} },
      'starter-tunic': { main: { body: 'body' }, offHand: {} },
      'iron-armor': { main: { body: 'body-style-iron' }, offHand: {} },
    },
    companions: {
      'ally-guard': {
        variants: { body: 'body-style-iron' },
        fixedParts: ['head-front'],
      },
    },
    stances: {
      'unarmed:empty': unarmedStance,
      'sword:shield': swordShieldStance,
      'sword:empty': swordShieldStance,
      'staff:empty': staffStance,
    },
    skills: {},
    skillStances: {},
    attacks: {
      'unarmed:empty': { clip: 'attack', strikeFrame: 2, cycleFrames: 8, range: 24 },
      'sword:shield': { clip: 'attack', swingFrame: 2, swings: ['slash-arc'], strikeFrame: 3, cycleFrames: 10, range: 32 },
      'sword:empty': { clip: 'attack', swingFrame: 2, swings: ['slash-arc'], strikeFrame: 3, cycleFrames: 10, range: 32 },
      'staff:empty': { clip: 'attack', strikeFrame: 2, cycleFrames: 12, range: 80 },
    },
    frenzyWaitFrames: {
      'sword:shield': 6,
    },
    sharedPoses,
    poses,
  } as unknown as WardrobeCatalog;

  const items = {
    dualWieldClasses: [],
    groundSprites: {
      sword: { file: 'assets/props/sword.png', width: 16, height: 16 },
      shield: { file: 'assets/props/shield.png', width: 16, height: 16 },
      staff: { file: 'assets/props/staff.png', width: 16, height: 16 },
      plate: { file: 'assets/props/armor.png', width: 16, height: 16 },
    },
    startingEquipment: {
      vanguard: { 'main-hand': 'starter-sword', 'off-hand': 'wooden-shield', body: 'starter-tunic' },
      arcanist: { 'main-hand': 'starter-staff', body: 'starter-tunic' },
    },
    items: {
      'starter-sword': {
        id: 'starter-sword', name: '训练长剑', kind: 'sword', level: 1, icon: 'assets/icons/sword-1.png',
        equipment: { slot: 'main-hand', classes: ['vanguard'], twoHanded: false, dualWield: false },
      },
      'iron-sword': {
        id: 'iron-sword', name: '铁制长剑', kind: 'sword', level: 5, icon: 'assets/icons/sword-2.png',
        equipment: { slot: 'main-hand', classes: ['vanguard'], twoHanded: false, dualWield: false },
      },
      'wooden-shield': {
        id: 'wooden-shield', name: '木盾', kind: 'shield', level: 1, icon: 'assets/icons/shield-1.png',
        equipment: { slot: 'off-hand', classes: ['vanguard'], twoHanded: false, dualWield: false },
      },
      'starter-staff': {
        id: 'starter-staff', name: '学徒法杖', kind: 'staff', level: 1, icon: 'assets/icons/staff-1.png',
        equipment: { slot: 'main-hand', classes: ['arcanist'], twoHanded: true, dualWield: false },
      },
      'starter-tunic': {
        id: 'starter-tunic', name: '旅人轻甲', kind: 'plate', level: 1, icon: 'assets/icons/armor-1.png',
        equipment: { slot: 'body', classes: ['vanguard', 'arcanist'], twoHanded: false, dualWield: false },
      },
      'iron-armor': {
        id: 'iron-armor', name: '铁鳞胸甲', kind: 'plate', level: 5, icon: 'assets/icons/armor-2.png',
        equipment: { slot: 'body', classes: ['vanguard'], twoHanded: false, dualWield: false },
      },
    },
  } as unknown as ItemCatalog;

  const battle = {
    classes: [
      { id: 'vanguard', name: '先锋', skills: ['cleave', 'fortify'] },
      { id: 'arcanist', name: '秘术师', skills: ['bolt'] },
    ],
    skills: {
      cleave: {
        id: 'cleave',
        name: '顺劈斩',
        kind: 'active',
        icon: 'assets/icons/skill-cleave.png',
        requiredPoints: 0,
        ranks: [{ cooldownFrames: 40 }],
        action: {
          clip: 'skill-cleave',
          durationFrames: 6,
          events: [
            { kind: 'swing', frame: 2, effects: [{ effect: 'slash-arc', recipient: 'caster', placement: 'above-characters' }] },
            { kind: 'sound', frame: 2, sound: 'sword-hit' },
          ],
        },
      },
      fortify: {
        id: 'fortify',
        name: '坚守',
        kind: 'passive',
        icon: 'assets/icons/skill-fortify.png',
        requiredPoints: 1,
        ranks: [{}],
      },
      bolt: {
        id: 'bolt',
        name: '奥术箭',
        kind: 'active',
        icon: 'assets/icons/skill-bolt.png',
        requiredPoints: 0,
        ranks: [{ cooldownFrames: 25 }],
        action: {
          clip: 'attack',
          durationFrames: 4,
          events: [],
        },
      },
    },
    attackEffects: {
      'slash-arc': {
        clips: Object.fromEntries(DIRECTIONS.map(dir => [dir, {
          frames: 3,
          frameWidth: 32,
          frameHeight: 32,
          originX: 0.5,
          originY: 0.5,
          frameRate: 12,
          mirrorX: dir === 'east',
          layers: [{ file: `assets/effects/slash-${dir}.png`, blend: 'add' }],
        }])),
      },
    },
    enemies: [],
  } as unknown as BattleCatalog;

  const storyClasses: StoryClassesLite = {
    classes: [
      { id: 'vanguard', name: '先锋', icon: 'assets/icons/class-vanguard.png' },
      { id: 'arcanist', name: '秘术师', icon: 'assets/icons/class-arcanist.png' },
    ],
  };
  const menuPanels: MenuPanelsLite = {
    classes: {
      vanguard: { preview: 'assets/ui/preview-vanguard.png' },
      arcanist: { preview: 'assets/ui/preview-arcanist.png' },
    },
    assets: { 'party-class-vanguard': 'assets/ui/party-vanguard.png' },
    character: { classPortraits: { vanguard: 'assets/portraits/vanguard.png' } },
  };
  const statusHud: StatusHudLite = { buffIcons: { size: 16, catalog: { 'status-buff': 'assets/ui/status-buff.png' } } };
  const companions: CompanionCatalogLite = {
    definitions: {
      guard: { id: 'guard', name: '哨兵', actor: 'ally-guard', classId: 'vanguard' },
    },
  };
  const audio: AudioCatalogLite = {
    effects: { 'sword-hit': 'assets/audio/sword-hit.ogg' },
    combat: {
      weapons: {
        sword: { normal: [{ sound: 'sword-hit', weight: 1 }] },
      },
    },
    skills: { cleave: 'sword-hit' },
  };

  return { catalog, items, battle, storyClasses, menuPanels, statusHud, companions, audio };
}

test('workbench lists classes, weapons, offhands, armor, and presets dynamically from content', () => {
  const { catalog, items, battle, storyClasses, companions } = createWorkbenchFixture();

  const classes = classChoices(battle, storyClasses);
  assert.deepEqual(classes.map(c => c.id), ['vanguard', 'arcanist']);
  assert.equal(defaultClassId(battle, storyClasses), 'vanguard');

  const vanguardWeapons = weaponChoices(catalog, items, 'vanguard');
  assert.deepEqual(vanguardWeapons.map(w => w.id), ['starter-sword', 'iron-sword']);
  assert.equal(vanguardWeapons[0]!.styleId, 'sword-style-starter');
  assert.equal(vanguardWeapons[1]!.styleId, 'sword-style-iron');

  const arcanistWeapons = weaponChoices(catalog, items, 'arcanist');
  assert.deepEqual(arcanistWeapons.map(w => w.id), ['starter-staff']);

  assert.deepEqual(compatibleOffhands(catalog, items, 'vanguard', 'starter-sword').map(w => w.id), ['wooden-shield']);
  assert.deepEqual(compatibleOffhands(catalog, items, 'arcanist', 'starter-staff'), [], 'two-handed weapons accept no offhand');

  assert.deepEqual(armorChoices(catalog, items, 'body', 'vanguard').map(a => a.id), ['starter-tunic', 'iron-armor']);
  assert.deepEqual(armorChoices(catalog, items, 'body', 'arcanist').map(a => a.id), ['starter-tunic']);

  const presets = characterPresets(catalog, companions, '先锋');
  assert.equal(presets[0]!.id, 'hero');
  assert.equal(presets[0]!.label, '主角 · 先锋');
  assert.equal(presets[1]!.id, 'ally-guard');
  assert.equal(presets[1]!.label, '外观预设 · 哨兵');
  assert.deepEqual(presets[1]!.fixedParts, ['head-front']);
});

test('viewerRecipe, actionChoices, actionNotices, variantChoices, framePieces and poseBounds resolve cleanly', () => {
  const { catalog, items, battle } = createWorkbenchFixture();
  const skillNames = Object.fromEntries(Object.entries(battle.skills).map(([id, value]) => [id, value.name]));
  const equipment: EquipmentSelection = { 'main-hand': 'starter-sword', 'off-hand': 'wooden-shield', body: 'starter-tunic' };

  const baseRecipe = costumeRecipe(catalog, items, equipment, 'vanguard');
  assert.equal(baseRecipe.variants.sword, 'sword-style-starter');
  assert.equal(baseRecipe.variants.body, 'body');

  const overridden = viewerRecipe(catalog, items, equipment, { body: 'body-style-iron', shield: null }, 'vanguard');
  assert.equal(overridden.variants.body, 'body-style-iron');
  assert.equal(overridden.variants.shield, undefined);

  const presetRecipe = viewerRecipe(catalog, items, { 'main-hand': 'starter-sword', 'off-hand': 'wooden-shield' }, {}, 'vanguard', 'ally-guard');
  assert.equal(presetRecipe.variants.body, 'body-style-iron');

  for (const facing of DIRECTIONS) {
    const actions = actionChoices(catalog, items, equipment, facing, skillNames, 'vanguard');
    assert.ok(actions.some(a => a.key === 'idle' && a.group === '基础动作'));
    assert.ok(actions.some(a => a.key === 'attack' && a.group === '普通攻击'));
    assert.ok(actions.some(a => a.key === 'skill-cleave' && a.group === '主动技能' && a.label === '顺劈斩'));
    assert.ok(actions.some(a => a.key === 'town-idle' && a.group === '地图动作'));
    assert.ok(actions.some(a => a.key === 'die' && a.group === '阵亡动作'));
  }

  const townPose = catalog.poses['swsh:town-idle-south']!;
  const notices = actionNotices(catalog, items, equipment, 'town-idle', townPose);
  assert.ok(notices.some(n => n.includes('狂暴攻击')));
  assert.ok(notices.some(n => n.includes('主手武器会隐藏')));
  assert.ok(notices.some(n => n.includes('副手装备会隐藏')));

  const bodyVariants = variantChoices(catalog, items, 'body', 'vanguard');
  assert.deepEqual(bodyVariants.map(v => v.id), ['body', 'body-style-iron']);
  assert.ok(bodyVariants.every(v => v.classUsable));

  const attackPose = catalog.poses['swsh:attack-south']!;
  const pieces = framePieces(catalog, baseRecipe.variants, attackPose.frames[0]!);
  assert.equal(pieces.length, 4);
  assert.deepEqual(pieces.map(p => p.order), [0, 1, 2, 3]);

  const bounds = poseBounds(catalog, baseRecipe.variants, attackPose);
  assert.ok(bounds.right > bounds.left && bounds.bottom > bounds.top);
});

test('actionTimeline, activeEffectsAtFrame, effectOverlayBounds, inventory and markdown export work for any class', () => {
  const { catalog, items, battle, storyClasses, menuPanels, statusHud, audio } = createWorkbenchFixture();
  const equipment: EquipmentSelection = { 'main-hand': 'starter-sword', 'off-hand': 'wooden-shield', body: 'starter-tunic' };

  const attackTl = actionTimeline(catalog, items, battle, equipment, 'attack', 'south', audio, 'vanguard');
  assert.ok(attackTl.effects.some(e => e.effect === 'slash-arc' && e.variant === 'south'));
  assert.ok(attackTl.sounds.includes('sword-hit'));
  assert.equal(attackTl.cycleFrames, 10);

  const skillTl = actionTimeline(catalog, items, battle, equipment, 'skill-cleave', 'west', audio, 'vanguard');
  assert.ok(skillTl.effects.some(e => e.effect === 'slash-arc' && e.variant === 'west' && e.startFrame === 2));
  assert.ok(skillTl.sounds.includes('sword-hit'));
  assert.equal(activeEffectsAtFrame(skillTl, battle, 1).length, 0);
  const active = activeEffectsAtFrame(skillTl, battle, 3);
  assert.equal(active.length, 1);
  assert.equal(active[0]!.effectFrame, 1);
  assert.ok(effectOverlayBounds(battle, skillTl, 'west'));

  assert.equal(classWeaponCatalog(catalog, items, 'vanguard').length, 3);
  assert.ok(classPoseIds(catalog, items, 'vanguard').length > 0);
  assert.ok(classPoseMatrix(catalog, items, { cleave: '顺劈斩' }, 'vanguard').length > 0);
  assert.ok(classPartSpecs(catalog, items, 'vanguard').length > 0);

  const inventory = classAssetInventory(catalog, items, battle, storyClasses, menuPanels, statusHud, audio, 'vanguard');
  assert.equal(inventory.classId, 'vanguard');
  assert.equal(inventory.className, '先锋');
  assert.equal(inventory.weapons.length, 3);
  assert.equal(inventory.supplemental.skills.length, 2);
  const markdown = formatInventoryMarkdown(inventory);
  assert.ok(markdown.includes('# 先锋（vanguard）'));
  assert.ok(markdown.includes('`starter-sword`'));
  assert.ok(markdown.includes('顺劈斩'));
});

test('PoseRepository caches and deduplicates loads, and Playback advances/seeks/toggles cleanly', async () => {
  const { catalog } = createWorkbenchFixture();
  let calls = 0;
  const repo = new PoseRepository(catalog, async () => {
    calls += 1;
    return makePose(['body'], 3);
  });

  const cached = await repo.get('swsh:idle-south');
  assert.equal(cached, catalog.poses['swsh:idle-south']);
  assert.equal(calls, 0);

  const [a, b] = await Promise.all([repo.get('lazy-pose'), repo.get('lazy-pose')]);
  assert.equal(a, b);
  assert.equal(calls, 1);

  const playback = new Playback();
  playback.configure(4, 10);
  assert.equal(playback.frame, 0);
  assert.equal(playback.advance(50), false);
  assert.equal(playback.advance(60), true);
  assert.equal(playback.frame, 1);
  playback.seek(3);
  assert.equal(playback.frame, 3);
  assert.equal(playback.playing, false);
  assert.equal(playback.advance(200), false);
  playback.toggle();
  assert.equal(playback.playing, true);
  assert.equal(playback.advance(100), true);
  assert.equal(playback.frame, 0);
});
