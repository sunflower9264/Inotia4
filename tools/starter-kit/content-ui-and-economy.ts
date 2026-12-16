import path from 'node:path';
import { writeFileEnsure } from './pixels.ts';

function writeJson(root: string, rel: string, value: unknown): void {
  writeFileEnsure(path.join(root, 'public/content', rel), JSON.stringify(value, null, 2) + '\n');
}

const FRAME_RATE = 1000 / 60;
const DIRS = ['south', 'west', 'north', 'east'] as const;

export function makeActorClips(
  actorId: string,
  frameW: number,
  frameH: number,
  originX: number,
  originY: number,
  options: { walk?: boolean; attack?: boolean; die?: boolean; skills?: readonly string[]; staticSingle?: boolean } = {},
): Record<string, unknown> {
  const clips: Record<string, unknown> = {};
  const add = (clipName: string, fileName: string, frames: number): void => {
    clips[clipName] = {
      frameWidth: frameW,
      frameHeight: frameH,
      frames,
      originX,
      originY,
      frameRate: FRAME_RATE,
      mirrorX: false,
      layers: [{ key: `${actorId}-${fileName}-normal`, file: `assets/characters/${actorId}/${fileName}-normal.png`, blend: 'normal' }],
    };
  };
  if (options.staticSingle) {
    const frames = actorId === 'chest-ordinary' || actorId === 'town-spring-empty' ? 1 : 4;
    for (const dir of DIRS) add(`idle-${dir}`, 'idle-south', frames);
    return clips;
  }
  for (const dir of DIRS) {
    add(`idle-${dir}`, `idle-${dir}`, 4);
    if (options.walk) add(`walk-${dir}`, `walk-${dir}`, 4);
    if (options.attack) add(`attack-${dir}`, `attack-${dir}`, 6);
    if (options.die) add(`die-${dir}`, `die-${dir}`, 4);
    for (const skill of options.skills ?? []) {
      add(`skill-${skill}-${dir}`, `skill-${skill}-${dir}`, 6);
    }
  }
  return clips;
}

function buildControlSkin(): Record<string, string> {
  const keys = [
    'stick-base', 'button', 'button-pressed', 'slot-shadow', 'slot-ring', 'slot-pressed',
    'quantity-badge', 'swap', 'swap-pressed', 'skip', 'skip-pressed',
    'arrow-up', 'arrow-up-glow', 'arrow-down', 'arrow-down-glow',
    'arrow-left', 'arrow-left-glow', 'arrow-right', 'arrow-right-glow',
  ];
  return Object.fromEntries(keys.map(k => [k, `assets/ui/controls/${k}.png`]));
}

function buildStatusHud(): Record<string, unknown> {
  const parts = [
    'player-shadow', 'player-frame', 'player-portrait', 'player-portrait-down',
    'member-shadow', 'member-frame', 'member-portrait', 'member-portrait-down',
    'health-start', 'health-fill', 'health-end', 'mana-start', 'mana-fill', 'mana-end',
    'experience-start', 'experience-fill', 'experience-end',
    'target-frame', 'target-start', 'target-fill', 'target-end', 'target-special',
    'overhead-frame', 'overhead-leader',
  ];
  return {
    assets: Object.fromEntries(parts.map(k => [k, `assets/ui/status/${k}.png`])),
    player: {
      width: 98,
      height: 104,
      inset: { left: 5.6, top: 7.43, right: 5.6, bottom: 6.5 },
      portrait: { x: 12.6, y: 14.39, width: 72.8, height: 75.21 },
      level: { x: 61.6, y: 68.71, width: 25.2, height: 22.29 },
      gauges: {
        health: { x: 13.53, y: 76.14, fillOffset: 2, fillWidth: 37, startWidth: 2, endWidth: 2, height: 4 },
        mana: { x: 13.53, y: 83.57, fillOffset: 2, fillWidth: 37, startWidth: 2, endWidth: 2, height: 4 },
        experience: { x: 13.53, y: 91, fillOffset: 2, fillWidth: 37, startWidth: 2, endWidth: 2, height: 2 },
      },
    },
    member: {
      slots: [10, 110, 210],
      width: 87,
      height: 92,
      inset: { left: 6.61, top: 6.57, right: 3.3, bottom: 6.57 },
      portrait: { x: 11.56, y: 12.6, width: 63.87, height: 66.81 },
      level: { x: 53.41, y: 57.5, width: 26.43, height: 24.1 },
      gauges: {
        health: { x: 13.77, y: 66.81, fillOffset: 2, fillWidth: 32, startWidth: 2, endWidth: 2, height: 4 },
        mana: { x: 13.77, y: 73.38, fillOffset: 2, fillWidth: 32, startWidth: 2, endWidth: 2, height: 4 },
        experience: { x: 13.77, y: 79.95, fillOffset: 2, fillWidth: 32, startWidth: 2, endWidth: 2, height: 2 },
      },
    },
    buffIcons: {
      size: 24,
      step: 27,
      catalog: {
        'guardian-of-darkness': 'assets/ui/status/buff-vanguard-guard.png',
        'spring-mana-recovery': 'assets/ui/status/buff-spring-mana-recovery.png',
        'spring-health-recovery': 'assets/ui/status/buff-spring-health-recovery.png',
        'spring-power-up': 'assets/ui/status/buff-spring-power-up.png',
      },
    },
    target: {
      width: 458,
      height: 123,
      name: { x: 24, y: 10, width: 410, height: 24 },
      gauge: { x: 116, y: 40, fillOffset: 5, fillWidth: 212, startWidth: 6, endWidth: 7, height: 16 },
      specialMark: { centerX: 229, centerY: 80, width: 77, height: 37 },
    },
    overhead: {
      frame: { x: -9, y: -20, width: 18, height: 7 },
      leader: { x: -16, y: -20, width: 8, height: 7 },
      health: { x: -8, y: -19, width: 16, height: 2, color: '#28c000' },
      mana: { x: -8, y: -16, width: 16, height: 2, color: '#0f7cf9' },
    },
    levelColors: [
      { minDifference: 8, color: '#9c00ff' },
      { minDifference: 5, color: '#ff0000' },
      { minDifference: 2, color: '#fcff00' },
      { minDifference: -1, color: '#ffffff' },
      { minDifference: -4, color: '#00ff00' },
      { minDifference: -7, color: '#00b4ff' },
    ],
  };
}

function buildMenuPanels(): Record<string, unknown> {
  const menuAssetKeys = [
    'edge-horizontal', 'edge-vertical', 'corner-nw', 'corner-ne', 'corner-sw', 'corner-se',
    'close', 'confirm', 'back', 'menu-back', 'menu-back-pressed', 'close-pressed',
    'inventory-slot', 'inventory-slot-rarity-1', 'inventory-slot-rarity-2', 'inventory-slot-rarity-3',
    'inventory-slot-rarity-4', 'inventory-slot-chaos', 'inventory-slot-epic-chaos', 'inventory-selected',
    'page-button-frame', 'page-button-selected', 'text-plate-left', 'text-plate-right',
    'popup-corner-nw', 'popup-corner-ne', 'popup-corner-sw', 'popup-corner-se',
    'popup-edge-horizontal', 'popup-edge-vertical', 'round-nw', 'round-ne', 'round-sw', 'round-se',
    'solid-nw', 'solid-ne', 'solid-sw', 'solid-se', 'solid-edge', 'column-cap-top', 'column-cap-bottom',
    'skill-slot', 'item-equip', 'item-unequip', 'item-use', 'item-discard',
    'skill-selected', 'skill-rank', 'skill-tab-directory', 'skill-tab-ai', 'skill-tab-settings',
    'skill-confirm', 'skill-learn', 'skill-shortcut', 'skill-shortcut-cancel', 'skill-button-pressed',
    'skill-compare-arrow', 'skill-rank-1', 'skill-rank-2', 'skill-rank-3', 'skill-rank-4',
    'skill-rank-5', 'skill-rank-6', 'skill-rank-7', 'skill-rank-8',
    'skill-level-none', 'skill-level-normal', 'skill-level-high', 'skill-level-pressed',
    'skill-locked', 'skill-selected-ai',
    'character-nw', 'character-ne', 'character-sw', 'character-se', 'character-gauge',
    'character-adjust', 'character-step', 'character-step-pressed',
    'character-health-start', 'character-health-fill', 'character-health-end',
    'character-mana-start', 'character-mana-fill', 'character-mana-end',
    'character-experience-start', 'character-experience-fill', 'character-experience-end',
    'character-party-frame',
    'quest-main', 'quest-ready', 'quest-row', 'quest-row-selected', 'quest-row-pressed',
    'party-slot', 'party-empty', 'party-frame', 'party-selected', 'party-deployed',
    'party-page-1', 'party-page-2', 'party-dismiss', 'party-join', 'party-reserve',
    'party-button-pressed', 'party-tab-info', 'party-tab-equipment', 'party-tab-skills',
    'party-skill-unavailable', 'party-class-vanguard', 'party-class-arcanist',
    'message-edge', 'message-ok', 'message-ok-pressed', 'message-yes', 'message-yes-pressed',
    'message-no', 'message-no-pressed',
    'craft-button', 'craft-button-pressed', 'craft-button-disabled',
    'craft-money-gold', 'craft-money-silver', 'craft-money-copper',
  ];
  return {
    assets: Object.fromEntries(menuAssetKeys.map(k => [k, `assets/ui/menus/${k}.png`])),
    equipmentSlots: [
      { id: 'head', name: '头部', x: 129, y: 27, emptyIcon: 'assets/ui/menus/equipment-empty-head.png' },
      { id: 'neck', name: '项链', x: 212, y: 27, emptyIcon: 'assets/ui/menus/equipment-empty-neck.png' },
      { id: 'ring', name: '戒指', x: 46, y: 68, emptyIcon: 'assets/ui/menus/equipment-empty-ring.png' },
      { id: 'accessory', name: '饰品', x: 295, y: 68, emptyIcon: 'assets/ui/menus/equipment-empty-accessory.png' },
      { id: 'body', name: '身体', x: 46, y: 151, emptyIcon: 'assets/ui/menus/equipment-empty-body.png' },
      { id: 'back', name: '披风', x: 295, y: 151, emptyIcon: 'assets/ui/menus/equipment-empty-back.png' },
      { id: 'main-hand', name: '主手', x: 46, y: 234, emptyIcon: 'assets/ui/menus/equipment-empty-main-hand.png' },
      { id: 'off-hand', name: '副手', x: 295, y: 234, emptyIcon: 'assets/ui/menus/equipment-empty-off-hand.png' },
      { id: 'hands', name: '手部', x: 129, y: 276, emptyIcon: 'assets/ui/menus/equipment-empty-hands.png' },
      { id: 'feet', name: '脚部', x: 212, y: 276, emptyIcon: 'assets/ui/menus/equipment-empty-feet.png' },
    ],
    skillPositions: [
      { column: 0, row: 0 }, { column: 0, row: 1 }, { column: 0, row: 2 },
      { column: 0, row: 3 }, { column: 0, row: 4 }, { column: 0, row: 5 },
      { column: 1, row: 0 }, { column: 1, row: 2 }, { column: 1, row: 4 },
      { column: 2, row: 0 }, { column: 2, row: 1 }, { column: 2, row: 2 },
      { column: 2, row: 3 }, { column: 2, row: 4 }, { column: 2, row: 5 },
    ],
    skillColumns: [
      { label: '主动技能1', image: 'assets/ui/menus/skill-column-primary.png' },
      { label: '主动技能2', image: 'assets/ui/menus/skill-column-secondary.png' },
      { label: '被动技能', image: 'assets/ui/menus/skill-column-passive.png' },
    ],
    classes: {
      vanguard: { preview: 'assets/characters/battle-vanguard/preview.png' },
      arcanist: { preview: 'assets/characters/battle-arcanist/preview.png' },
    },
    character: {
      portraits: {
        hero: { image: 'assets/ui/menus/character-hero.png', partyIcon: 'assets/ui/menus/character-party-hero.png' },
      },
      classPortraits: {
        vanguard: 'assets/ui/menus/class-vanguard.png',
        arcanist: 'assets/ui/menus/class-arcanist.png',
      },
      combatLabels: ['物理攻击', '魔法攻击', '暴击率', '命中率', '暴击伤害', '防御力', '物理抗性', '魔法抗性', '闪避率', '武器格挡率', '盾牌格挡率'],
      labels: { statPoints: '能力点:', skillPoints: '技能点:', health: '生命', mana: '魔法', experience: '经验' },
    },
    skillPanel: { labels: { initialSkillPoints: '初始技能点', resetButton: '能力初始化' } },
    itemMessages: {
      'enchant-double': '强化+2成功！',
      'enchant-level': '等级不符。',
      'enchant-durability': '耐久度不足。',
      'enchant-rule': '与一般的强化卷轴不同。',
      'enchant-first': '至少需要强化+1以上。',
      'enchant-chaos-durability': '混沌强化卷轴只有在耐久度为0的状态下才可以使用。',
      'socket-incompatible': '该道具不适合。',
      'socket-full': '宝石孔不足。',
      'purify-equipped-level': '请先卸下装备。',
      'craft-incompatible': '武器、防具类道具才可以进行合成。',
      'craft-needs-chaos': '深渊混沌道具只适用于混沌道具。',
      'craft-epic': '深渊混沌道具无法进行混沌合成。',
      'craft-max': '已经达到合成最大值，无法再次进行合成。',
      'craft-money': '您的金币不足。',
      'craft-confirm': '是否以当前的配方来合成？',
      'craft-materials': '材料不足。\n无法进行合成。',
      'craft-target': '需要在背包中\n选择要进行合成的道具。',
      'enchant-max': '强化已达到上限。',
      'craft-recipe': '还没有学会这个配方。',
      'craft-equipment': '只有装备类道具才可以进行合成。',
      'craft-socket': '宝石孔已达上限。',
    },
  };
}

function buildStoryInterface(): Record<string, unknown> {
  const storyKeys = [
    'edge-horizontal', 'edge-vertical', 'corner-nw', 'corner-ne', 'corner-sw', 'corner-se',
    'tab-status', 'tab-bag', 'tab-skills', 'tab-party', 'tab-quests', 'tab-system',
    'slot', 'close', 'confirm', 'back', 'dialogue-edge', 'menu', 'save', 'save-slot',
    'save-empty', 'quest-popup-rule', 'money-gold', 'money-silver', 'money-copper', 'quest-popup-window',
  ];
  const minimapKeys = [
    'edge-horizontal', 'edge-vertical', 'corner-nw', 'corner-ne', 'corner-sw', 'corner-se',
    'player', 'exit', 'ready', 'active', 'available', 'special', 'interact', 'talk',
  ];
  const assets: Record<string, string> = {};
  for (const k of storyKeys) assets[k] = `assets/ui/story/${k}.png`;
  for (const k of minimapKeys) assets[`minimap-${k}`] = `assets/ui/minimap/${k}.png`;
  return {
    assets,
    portraits: {
      hero: 'assets/ui/story/portrait-hero.png',
      'npc-guide': 'assets/ui/story/portrait-npc-guide.png',
      'npc-merchant': 'assets/ui/story/portrait-npc-merchant.png',
      'npc-healer': 'assets/ui/story/portrait-npc-healer.png',
      'npc-crafter': 'assets/ui/story/portrait-npc-crafter.png',
      'ally-scout': 'assets/ui/story/portrait-ally-scout.png',
    },
    player: { level: 1, health: 260, maxHealth: 260, mana: 100, maxMana: 100, experience: 0, nextLevelExperience: 100 },
  };
}

function buildStoryClasses(): Record<string, unknown> {
  const makePlayerActor = (id: string, name: string, skills: readonly string[]): Record<string, unknown> => ({
    id,
    name,
    description: '',
    clips: makeActorClips(id, 48, 48, 0.5, 0.85, { walk: true, attack: true, die: true, skills }),
    portrait: 'hero',
    effectAnchor: { x: 0, y: -4 },
    headAnchor: { x: 0, y: -26 },
    collision: { x: -8, y: -8, width: 16, height: 16 },
  });
  return {
    defaultClass: 'vanguard',
    background: 'assets/ui/story-classes/background.png',
    assets: {
      selected: 'assets/ui/story-classes/selected.png',
      title: 'assets/ui/story-classes/title.png',
      start: 'assets/ui/story-classes/start.png',
      startPressed: 'assets/ui/story-classes/start-pressed.png',
      descriptionTop: 'assets/ui/story-classes/description-top.png',
      attributesTop: 'assets/ui/story-classes/attributes-top.png',
      panelLeft: 'assets/ui/story-classes/panel-left.png',
      panelRight: 'assets/ui/story-classes/panel-right.png',
    },
    classes: [
      {
        id: 'vanguard',
        name: '先锋骑士',
        description: '手持长剑与盾牌的前排战士，兼顾稳健防守与强力近战斩击。',
        icon: 'assets/ui/story-classes/vanguard.png',
        attributes: [
          { name: '力量', value: 13 }, { name: '敏捷', value: 9 }, { name: '体力', value: 12 },
          { name: '智力', value: 7 }, { name: '精力', value: 6 },
        ],
        previewActor: makePlayerActor('battle-vanguard', '先锋骑士', ['vanguard-slash', 'vanguard-guard']),
        playerActor: makePlayerActor('battle-vanguard', '先锋骑士', ['vanguard-slash', 'vanguard-guard']),
        player: { level: 1, health: 280, maxHealth: 280, mana: 90, maxMana: 90, experience: 0, nextLevelExperience: 100 },
      },
      {
        id: 'arcanist',
        name: '秘法学者',
        description: '操控法杖释放奥术冲击与回复术的施法者，擅长中远距离压制与支援。',
        icon: 'assets/ui/story-classes/arcanist.png',
        attributes: [
          { name: '力量', value: 6 }, { name: '敏捷', value: 8 }, { name: '体力', value: 9 },
          { name: '智力', value: 15 }, { name: '精力', value: 9 },
        ],
        previewActor: makePlayerActor('battle-arcanist', '秘法学者', ['arcane-bolt', 'arcane-mend']),
        playerActor: makePlayerActor('battle-arcanist', '秘法学者', ['arcane-bolt', 'arcane-mend']),
        player: { level: 1, health: 220, maxHealth: 220, mana: 140, maxMana: 140, experience: 0, nextLevelExperience: 100 },
      },
    ],
  };
}

function buildAudio(): Record<string, unknown> {
  const sfxNames = [
    'se-ui-open', 'se-ui-move', 'se-ui-select', 'se-quest-start', 'se-quest-complete',
    'se-heal', 'se-loot', 'se-item-move', 'se-chest-open', 'se-enchant', 'se-craft',
    'se-sword-hit', 'se-sword-crit', 'se-staff-hit', 'se-staff-crit', 'se-miss',
    'se-block', 'se-dot', 'se-slime-attack', 'se-slime-hit', 'se-slime-die',
    'se-skill-slash', 'se-skill-guard', 'se-skill-bolt', 'se-skill-mend',
  ];
  const effects: Record<string, string> = { Common_LevelUp: 'assets/audio/se/se-level-up.wav' };
  for (const name of sfxNames) effects[name] = `assets/audio/se/${name}.wav`;
  return {
    version: 3,
    menuMusic: 'bgm-title',
    music: {
      'bgm-title': 'assets/audio/bgm/bgm-title.wav',
      'bgm-town': 'assets/audio/bgm/bgm-town.wav',
      'bgm-field': 'assets/audio/bgm/bgm-field.wav',
    },
    effects,
    maps: {
      'starter-town': { music: 'bgm-town', ambience: null },
      'starter-field': { music: 'bgm-field', ambience: null },
    },
    enemies: {
      'slime-scout': { attack: 'se-slime-attack', death: 'se-slime-die', struck: 'se-slime-hit' },
      'slime-chief': { attack: 'se-slime-attack', death: 'se-slime-die', struck: 'se-slime-hit' },
    },
    combat: {
      weapons: {
        unarmed: { normal: [{ sound: 'se-sword-hit', weight: 1 }], critical: 'se-sword-crit', miss: 'se-miss', blocked: 'se-block' },
        sword: { normal: [{ sound: 'se-sword-hit', weight: 1 }], critical: 'se-sword-crit', miss: 'se-miss', blocked: 'se-block' },
        staff: { normal: [{ sound: 'se-staff-hit', weight: 1 }], critical: 'se-staff-crit', miss: 'se-miss', blocked: 'se-block' },
      },
      shieldBlock: 'se-block',
      periodicDamage: 'se-dot',
    },
    skills: {
      'vanguard-slash': 'se-skill-slash',
      'vanguard-guard': 'se-skill-guard',
      'arcane-bolt': 'se-skill-bolt',
      'arcane-mend': 'se-skill-mend',
    },
    ui: {
      open: 'se-ui-open',
      move: 'se-ui-move',
      select: 'se-ui-select',
      questStart: 'se-quest-start',
      questComplete: 'se-quest-complete',
      heal: 'se-heal',
      loot: 'se-loot',
      itemMove: 'se-item-move',
      chestOpen: 'se-chest-open',
      enchant: 'se-enchant',
      craft: 'se-craft',
    },
    unbound: [],
  };
}

function buildItems(): Record<string, unknown> {
  const ground = (id: string) => ({ file: `assets/items/ground/${id}.png`, width: 16, height: 16, anchorX: 8, anchorY: 8 });
  const equipItem = (
    id: string,
    name: string,
    kind: string,
    typeName: string,
    slot: string,
    classes: readonly string[],
    priceKind: 'weapon' | 'armor',
    level: number,
    basePrice: number,
  ) => ({
    name,
    description: '',
    descriptionParts: [],
    category: 'equipment',
    kind,
    typeName,
    icon: `assets/items/${id}.png`,
    groundSprite: ground(id),
    stackable: false,
    discardable: true,
    sellable: true,
    priceKind,
    pricePremium: false,
    shortcut: false,
    level,
    basePrice,
    storeListed: true,
    equipment: {
      slot,
      classes: [...classes],
      twoHanded: false,
      dualWield: false,
      locked: false,
      socketCapacity: 3,
      enchantable: true,
      description: { showEnhancementUses: true, classAttributes: [] },
    },
  });

  return {
    items: {
      'starter-sword': equipItem('starter-sword', '新兵青铜剑', 'sword', '长剑', 'main-hand', ['vanguard'], 'weapon', 1, 60),
      'iron-sword': equipItem('iron-sword', '精钢长剑', 'sword', '长剑', 'main-hand', ['vanguard'], 'weapon', 3, 180),
      'wooden-shield': equipItem('wooden-shield', '橡木圆盾', 'shield', '盾牌', 'off-hand', ['vanguard'], 'armor', 1, 50),
      'starter-staff': equipItem('starter-staff', '学徒秘法杖', 'staff', '法杖', 'main-hand', ['arcanist'], 'weapon', 1, 60),
      'starter-tunic': equipItem('starter-tunic', '旅人布甲', 'cloth', '布甲', 'body', ['vanguard', 'arcanist'], 'armor', 1, 45),
      'iron-armor': equipItem('iron-armor', '精钢板甲', 'plate', '板甲', 'body', ['vanguard'], 'armor', 3, 210),
      'health-potion': {
        name: '生命药水',
        description: '恢复 120~160 点生命值。',
        descriptionParts: [{ text: '恢复 120~160 点生命值。', color: '#00b4ff' }],
        category: 'consumable',
        kind: 'potion',
        typeName: '恢复药水',
        icon: 'assets/items/health-potion.png',
        groundSprite: ground('health-potion'),
        stackable: true,
        discardable: true,
        sellable: true,
        priceKind: 'fixed',
        pricePremium: false,
        shortcut: true,
        level: 1,
        basePrice: 20,
        storeListed: true,
        use: { kind: 'recover-health', recovery: { mode: 'amount', minHealth: 120, maxHealth: 160, restoresMana: false, cooldownMs: 1200 } },
      },
      'mana-potion': {
        name: '魔力药水',
        description: '恢复 60~90 点魔法值。',
        descriptionParts: [{ text: '恢复 60~90 点魔法值。', color: '#00b4ff' }],
        category: 'consumable',
        kind: 'potion',
        typeName: '魔力药水',
        icon: 'assets/items/mana-potion.png',
        groundSprite: ground('mana-potion'),
        stackable: true,
        discardable: true,
        sellable: true,
        priceKind: 'fixed',
        pricePremium: false,
        shortcut: true,
        level: 1,
        basePrice: 25,
        storeListed: true,
        use: { kind: 'recover-health', recovery: { mode: 'amount', minHealth: 60, maxHealth: 90, restoresMana: true, cooldownMs: 1200 } },
      },
      'slime-core': {
        name: '史莱姆结晶',
        description: '郊野史莱姆体内凝结的晶核，可交予向导或用于合成。',
        descriptionParts: [{ text: '郊野史莱姆体内凝结的晶核。', color: '#9cf5a4' }],
        category: 'quest',
        kind: 'quest',
        typeName: '任务物品',
        icon: 'assets/items/slime-core.png',
        groundSprite: ground('slime-core'),
        stackable: true,
        discardable: false,
        sellable: false,
        priceKind: 'fixed',
        pricePremium: false,
        shortcut: false,
        level: 1,
        basePrice: 10,
        storeListed: false,
      },
      'mercenary-emblem': {
        name: '佣兵招募徽章',
        description: '使用后招募一名随机职业的佣兵伙伴。',
        descriptionParts: [{ text: '使用后招募一名佣兵伙伴。', color: '#ffd966' }],
        category: 'consumable',
        kind: 'seal',
        typeName: '招募徽章',
        icon: 'assets/items/mercenary-emblem.png',
        groundSprite: ground('mercenary-emblem'),
        stackable: true,
        discardable: true,
        sellable: true,
        priceKind: 'fixed',
        pricePremium: false,
        shortcut: false,
        level: 1,
        basePrice: 150,
        storeListed: true,
        use: { kind: 'recruit', elite: false },
      },
      'enhance-scroll': {
        name: '武器强化卷轴',
        description: '强化武器的攻击力（消耗强化次数）。',
        descriptionParts: [{ text: '强化武器的攻击力。', color: '#00b4ff' }],
        category: 'material',
        kind: 'scroll',
        typeName: '强化卷轴',
        icon: 'assets/items/enhance-scroll.png',
        groundSprite: ground('enhance-scroll'),
        stackable: true,
        discardable: true,
        sellable: true,
        priceKind: 'fixed',
        pricePremium: false,
        shortcut: false,
        level: 1,
        basePrice: 80,
        storeListed: true,
        use: { kind: 'enchant', target: 'weapon', maxLevel: 20, requiresEnhanced: false },
      },
      'chaos-scroll': {
        name: '混沌强化卷轴',
        description: '对已强化过的武器再次强化（不消耗强化次数）。',
        descriptionParts: [{ text: '对已强化过的武器再次强化。', color: '#d6a4ff' }],
        category: 'material',
        kind: 'scroll',
        typeName: '混沌卷轴',
        icon: 'assets/items/chaos-scroll.png',
        groundSprite: ground('chaos-scroll'),
        stackable: true,
        discardable: true,
        sellable: true,
        priceKind: 'fixed',
        pricePremium: false,
        shortcut: false,
        level: 1,
        basePrice: 300,
        storeListed: true,
        use: { kind: 'enchant', target: 'weapon', maxLevel: 0, requiresEnhanced: true },
      },
      'power-gem': {
        name: '力量宝石',
        description: '可镶嵌到带孔装备中以增加基础属性。',
        descriptionParts: [{ text: '镶嵌到装备中增加基础属性。', color: '#ffae66' }],
        category: 'material',
        kind: 'gem',
        typeName: '宝石',
        icon: 'assets/items/power-gem.png',
        groundSprite: ground('power-gem'),
        stackable: false,
        discardable: true,
        sellable: true,
        priceKind: 'fixed',
        pricePremium: false,
        shortcut: false,
        level: 1,
        basePrice: 90,
        storeListed: true,
        use: { kind: 'socket' },
      },
      'herb-leaf': {
        name: '晨露草叶',
        description: '清新的草药叶片，用于调制药水或装备融合。',
        descriptionParts: [],
        category: 'material',
        kind: 'material',
        typeName: '材料',
        icon: 'assets/items/herb-leaf.png',
        groundSprite: ground('herb-leaf'),
        stackable: true,
        discardable: true,
        sellable: true,
        priceKind: 'fixed',
        pricePremium: false,
        shortcut: false,
        level: 1,
        basePrice: 12,
        storeListed: true,
      },
      'iron-ore': {
        name: '铁矿石',
        description: '基础锻造矿石，用于打孔与融合。',
        descriptionParts: [],
        category: 'material',
        kind: 'material',
        typeName: '材料',
        icon: 'assets/items/iron-ore.png',
        groundSprite: ground('iron-ore'),
        stackable: true,
        discardable: true,
        sellable: true,
        priceKind: 'fixed',
        pricePremium: false,
        shortcut: false,
        level: 1,
        basePrice: 18,
        storeListed: true,
      },
      'magic-dust': {
        name: '秘法微尘',
        description: '蕴含微弱魔力的粉末。',
        descriptionParts: [],
        category: 'material',
        kind: 'material',
        typeName: '材料',
        icon: 'assets/items/magic-dust.png',
        groundSprite: ground('magic-dust'),
        stackable: true,
        discardable: true,
        sellable: true,
        priceKind: 'fixed',
        pricePremium: false,
        shortcut: false,
        level: 1,
        basePrice: 24,
        storeListed: true,
      },
      'chaos-crystal': {
        name: '混沌碎片',
        description: '用于混沌装备融合的稀有结晶。',
        descriptionParts: [],
        category: 'material',
        kind: 'material',
        typeName: '材料',
        icon: 'assets/items/chaos-crystal.png',
        groundSprite: ground('chaos-crystal'),
        stackable: true,
        discardable: true,
        sellable: true,
        priceKind: 'fixed',
        pricePremium: false,
        shortcut: false,
        level: 1,
        basePrice: 60,
        storeListed: true,
      },
    },
    startingEquipment: {
      vanguard: { 'main-hand': 'starter-sword', 'off-hand': 'wooden-shield', body: 'starter-tunic' },
      arcanist: { 'main-hand': 'starter-staff', body: 'starter-tunic' },
    },
    startingInventory: [
      { item: 'health-potion', quantity: 5 },
      { item: 'mana-potion', quantity: 3 },
      { item: 'mercenary-emblem', quantity: 1 },
      { item: 'enhance-scroll', quantity: 2 },
      { item: 'power-gem', quantity: 1 },
    ],
    startingShortcut: 'health-potion',
    dualWieldClasses: [],
    merchantItems: ['health-potion', 'mana-potion', 'mercenary-emblem', 'enhance-scroll', 'power-gem', 'herb-leaf', 'iron-ore'],
    reservedItems: [],
    storyEquipment: [],
    classSkills: {
      vanguard: ['vanguard-slash', 'vanguard-guard', 'vanguard-toughness'],
      arcanist: ['arcane-bolt', 'arcane-mend', 'arcane-insight'],
    },
    skillDescriptions: {
      'vanguard-slash': { name: '先锋重斩', className: '先锋骑士' },
      'vanguard-guard': { name: '铁壁守护', className: '先锋骑士' },
      'vanguard-toughness': { name: '坚韧体魄', className: '先锋骑士' },
      'arcane-bolt': { name: '秘法飞弹', className: '秘法学者' },
      'arcane-mend': { name: '生机愈合', className: '秘法学者' },
      'arcane-insight': { name: '奥术洞察', className: '秘法学者' },
    },
    recipes: {
      'brew-health-potion': {
        name: '生命药水',
        result: 'health-potion',
        materials: [{ item: 'herb-leaf', quantity: 2 }],
        cost: 10,
        book: false,
      },
    },
  };
}

const GRADE_NAMES = [
  '生锈的', '陈旧的', '粗糙的', '普通的', '标准的',
  '打磨的', '工匠的', '钢铁', '精炼', '秘银',
  '精良', '稀有', '史诗', '传说', '神话',
] as const;

function makeGradeVariants(baseAtk: number, baseDef: number) {
  return GRADE_NAMES.map((name, i) => ({
    attack: baseAtk > 0 ? Math.max(1, Math.round(baseAtk * (0.75 + i * 0.08))) : 0,
    defense: baseDef > 0 ? Math.max(1, Math.round(baseDef * (0.75 + i * 0.08))) : 0,
    name,
    rarity: i < 5 ? 0 : i < 10 ? 1 : i < 12 ? 2 : i < 14 ? 3 : 4,
    optionCount: i < 5 ? 0 : i < 10 ? 1 : i < 13 ? 2 : 3,
    socketLimit: i < 10 ? 2 : 3,
  }));
}

function buildCharacterStats(): Record<string, unknown> {
  const maxLevel = 20;
  const experience: (number | null)[] = Array.from({ length: maxLevel }, (_, i) => (i === maxLevel - 1 ? null : 100 + i * 75));
  const equipEntry = (attack: number, defense: number, shieldBlock = 0, magicAttackRate = 0) => ({
    attack,
    defense,
    gradeName: '标准的',
    defaultGrade: 4,
    defaultRarity: 0,
    gradeVariants: makeGradeVariants(attack, defense),
    magicPercent: [100, 100],
    criticalRate: attack > 0 ? 50 : 0,
    hitBonus: 0,
    magicAttackRate,
    shieldBlock,
    fixedOptions: [],
    randomOptions: [{ stat: 'strength', min: 1, max: 3 }, { stat: 'intelligence', min: 1, max: 3 }],
    optionCount: 1,
    socketLimit: 3,
    enhancementUses: [3, 5],
    fixedEnhancementUses: null,
  });

  return {
    maxLevel,
    statPointsPerLevel: 5,
    skillPointsPerLevel: 1,
    grades: GRADE_NAMES.map((name, index) => ({
      index,
      name,
      rarity: index < 5 ? 0 : index < 10 ? 1 : index < 12 ? 2 : index < 14 ? 3 : 4,
      weight: index < 10 ? 100 : 20,
    })),
    experience,
    classes: {
      vanguard: { strength: 13, dexterity: 9, vitality: 12, intelligence: 7, mentality: 6 },
      arcanist: { strength: 6, dexterity: 8, vitality: 9, intelligence: 15, mentality: 9 },
    },
    classThreatRates: { vanguard: 120, arcanist: 90 },
    modifiers: {
      strength: { label: '力量', percent: false },
      dexterity: { label: '敏捷', percent: false },
      vitality: { label: '体力', percent: false },
      intelligence: { label: '智力', percent: false },
      mentality: { label: '精力', percent: false },
    },
    equipment: {
      'starter-sword': equipEntry(16, 0),
      'iron-sword': equipEntry(28, 0),
      'wooden-shield': equipEntry(0, 10, 120),
      'starter-staff': equipEntry(14, 0, 0, 150),
      'starter-tunic': equipEntry(0, 12),
      'iron-armor': equipEntry(0, 26),
    },
    gems: {
      'power-gem': [[{ stat: 'strength', min: 2, max: 4 }, { stat: 'intelligence', min: 2, max: 4 }]],
    },
    enchantments: {
      'enhance-scroll': {
        sword: { step: 2, threshold: 10, extra: 1 },
        staff: { step: 2, threshold: 10, extra: 1 },
      },
      'chaos-scroll': {
        sword: { step: 3, threshold: 10, extra: 1 },
        staff: { step: 3, threshold: 10, extra: 1 },
      },
    },
  };
}

function buildShops(): Record<string, unknown> {
  const concealedPrices = Array.from({ length: 128 }, (_, i) => 50 + i * 25);
  const makeShopEquip = (attack: number, defense: number, dropLevel: number, randomGroup: 'weapon' | 'armor') => ({
    defaultGrade: 4,
    randomGrade: true,
    dropLevel,
    randomGroup,
    randomListed: true,
    uniqueListed: false,
    variants: makeGradeVariants(attack, defense).map(v => ({
      attack: v.attack,
      defense: v.defense,
      gradeName: v.name,
      optionCount: v.optionCount,
      socketLimit: v.socketLimit,
    })),
    concealedPrices,
  });
  const profile = {
    pools: {
      generic: [{ weight: 1000, item: 'health-potion' }],
      consumable: [{ weight: 600, item: 'health-potion' }, { weight: 400, item: 'mana-potion' }],
      upgrade: [{ weight: 700, item: 'enhance-scroll' }, { weight: 300, item: 'power-gem' }],
      crafting: [{ weight: 500, item: 'herb-leaf' }, { weight: 500, item: 'iron-ore' }],
      misc: [{ weight: 1000, item: 'mercenary-emblem' }],
    },
    chances: { generic: 200, equipment: 300, consumable: 250, upgrade: 100, crafting: 100, misc: 50 },
    uniqueChanceByLevel: Array.from({ length: 128 }, () => 50),
  };
  return {
    shops: {
      'npc-merchant': {
        name: '杂货商凯尔',
        priceRatePercent: 100,
        fixedStock: ['health-potion', 'mana-potion', 'mercenary-emblem', 'enhance-scroll', 'power-gem', 'starter-sword', 'starter-staff', 'wooden-shield', 'iron-armor'],
        categories: ['sword', 'staff', 'cloth', 'plate', 'shield'],
        stockRules: [
          { kind: 'level-range', minimumLevel: 1, maximumLevel: 20, category: 'weapons' },
          { kind: 'level-range', minimumLevel: 1, maximumLevel: 20, category: 'armor' },
          { kind: 'random-stock', attempts: 3, levelRadius: 5, profile: 'lamp' },
        ],
      },
    },
    lampShop: 'npc-merchant',
    mapShopLevels: { 'starter-town': 1, 'starter-field': 2 },
    categories: {
      sword: { name: '长剑', group: 'weapons' },
      staff: { name: '法杖', group: 'weapons' },
      cloth: { name: '布甲', group: 'armor' },
      plate: { name: '板甲', group: 'armor' },
      shield: { name: '盾牌', group: 'armor' },
    },
    assets: {
      slot: 'assets/ui/shop/slot.png',
      selection: 'assets/ui/shop/selection.png',
      gold: 'assets/ui/shop/gold.png',
      silver: 'assets/ui/shop/silver.png',
      copper: 'assets/ui/shop/copper.png',
      'merchant-title': 'assets/ui/shop/merchant-title.png',
      sword: 'assets/ui/shop/longsword.png',
      'sword-selected': 'assets/ui/shop/longsword-selected.png',
      staff: 'assets/ui/shop/staff.png',
      'staff-selected': 'assets/ui/shop/staff-selected.png',
      cloth: 'assets/ui/shop/cloth.png',
      'cloth-selected': 'assets/ui/shop/cloth-selected.png',
      plate: 'assets/ui/shop/plate.png',
      'plate-selected': 'assets/ui/shop/plate-selected.png',
      shield: 'assets/ui/shop/shield.png',
      'shield-selected': 'assets/ui/shop/shield-selected.png',
    },
    profiles: { lamp: profile, 'black-market': profile },
    equipment: {
      'starter-sword': makeShopEquip(16, 0, 1, 'weapon'),
      'iron-sword': makeShopEquip(28, 0, 3, 'weapon'),
      'wooden-shield': makeShopEquip(0, 10, 1, 'armor'),
      'starter-staff': makeShopEquip(14, 0, 1, 'weapon'),
      'starter-tunic': makeShopEquip(0, 12, 1, 'armor'),
      'iron-armor': makeShopEquip(0, 26, 3, 'armor'),
    },
    grades: GRADE_NAMES.map((name, i) => ({
      name,
      rarity: i < 5 ? 0 : i < 10 ? 1 : i < 12 ? 2 : i < 14 ? 3 : 4,
      weight: i < 10 ? 100 : 20,
    })),
    rarityWeights: { ordinary: [700, 220, 60, 15, 5], rare: [200, 400, 250, 110, 40] },
  };
}

function buildCrafting(): Record<string, unknown> {
  return {
    operations: {
      chaos: {
        name: '混沌融合',
        costPerLevel: 50,
        materials: [
          { item: 'herb-leaf', quantity: 1 },
          { item: 'iron-ore', quantity: 1 },
          { item: 'magic-dust', quantity: 1 },
          { item: 'chaos-crystal', quantity: 1 },
        ],
        rule: { valueDelta: [-15, 25], valueBounds: [0, 150], levelDiceDivisor: 20, levelClampDivisor: 10 },
      },
      'epic-chaos': {
        name: '深渊混沌',
        costPerLevel: 80,
        materials: [
          { item: 'herb-leaf', quantity: 2 },
          { item: 'iron-ore', quantity: 2 },
          { item: 'magic-dust', quantity: 2 },
          { item: 'chaos-crystal', quantity: 2 },
        ],
        rule: { valueDelta: [-10, 25], valueBounds: [0, 200], levelDiceDivisor: 15, levelClampDivisor: 5 },
      },
      socket: {
        name: '装备开孔',
        materials: [
          { item: 'iron-ore', quantity: 2 },
          { item: 'power-gem', quantity: 1 },
        ],
        cost: 20,
        socketLimits: [3, 3, 2, 1, 1],
      },
    },
  };
}

function buildDrops(): Record<string, unknown> {
  const chestChances = { money: 9000, equipment: 4000, consumable: 3000, upgrade: 1500, crafting: 1500, misc: 500, unique: 200, fixed: 0 };
  const enemyChances = { money: 6000, equipment: 2000, consumable: 1500, upgrade: 500, crafting: 2000, misc: 500, unique: 100, fixed: 0 };
  return {
    version: 3,
    rarityProfiles: {
      normal: [700, 220, 60, 15, 5],
      elite: [450, 320, 150, 60, 20],
      boss: [200, 350, 250, 140, 60],
    },
    chapterBands: [
      { id: 'starter-band', minLevel: 1, maxLevel: 20, rarityScale: [1000, 1000, 1000, 1000, 1000], luck: 100, profiles: { normal: 'normal', elite: 'elite', boss: 'boss' } },
    ],
    pity: {
      equipment: { stepPermille: 50, capPermille: 800 },
      unique: { stepPermille: 100, capPermille: 900, guaranteeAfter: 15 },
      epic: { stepPermille: 20, capPermille: 600, guaranteeAfter: 25 },
      levelWindow: 10,
      bossGuarantee: { equipment: true, minRarity: 1 },
    },
    chests: {
      ordinary: { pool: 'ordinary', rolls: 1, chances: chestChances, fixed: [], uniqueChance: { numerator: 1, levelOffset: 5 }, rarityProfile: 'normal' },
      improved: { pool: 'ordinary', rolls: 3, chances: chestChances, fixed: [], uniqueChance: { numerator: 2, levelOffset: 5 }, rarityProfile: 'elite' },
      boss: { pool: 'ordinary', rolls: 3, chances: chestChances, fixed: [], uniqueChance: { numerator: 3, levelOffset: 5 }, rarityProfile: 'boss' },
    },
    questItems: {
      'slime-scout': [{ item: 'slime-core', threshold: 100 }],
    },
    enemies: {
      'slime-scout': { level: 1, pool: 'ordinary', rolls: 1, threat: 'normal', chances: enemyChances, fixed: [] },
      'slime-chief': { level: 3, pool: 'ordinary', rolls: 2, threat: 'boss', chances: { ...enemyChances, equipment: 6000 }, fixed: [] },
    },
    pools: {
      ordinary: {
        consumable: [{ weight: 6000, item: 'health-potion' }, { weight: 4000, item: 'mana-potion' }],
        upgrade: [{ weight: 6000, item: 'enhance-scroll' }, { weight: 4000, item: 'power-gem' }],
        crafting: [{ weight: 4000, item: 'herb-leaf' }, { weight: 4000, item: 'iron-ore' }, { weight: 2000, item: 'magic-dust' }],
        misc: [{ weight: 5000, item: 'mercenary-emblem' }, { weight: 5000, item: 'chaos-crystal' }],
      },
    },
    equipment: {
      weapon: [{ item: 'starter-sword', dropLevel: 1 }, { item: 'starter-staff', dropLevel: 1 }, { item: 'iron-sword', dropLevel: 3 }],
      armor: [{ item: 'starter-tunic', dropLevel: 1 }, { item: 'wooden-shield', dropLevel: 1 }, { item: 'iron-armor', dropLevel: 3 }],
      special: [{ item: 'power-gem', dropLevel: 1 }],
      unique: [{ item: 'iron-sword', dropLevel: 3 }],
      epic: [{ item: 'iron-armor', dropLevel: 3 }],
    },
    epicDrops: { enemyChance: 50, chestChance: 150 },
  };
}

function buildSprings(): Record<string, unknown> {
  return {
    version: 1,
    empty: 'town-spring-empty',
    springs: [{ id: 'town-spring', name: '晨风清泉', unlockLevel: 1 }],
    effects: [
      { spring: 'town-spring', kind: 'heal', weight: 6000, text: '饮下清泉，生命值已完全恢复。', percent: 100 },
      { spring: 'town-spring', kind: 'buff', weight: 2500, text: '魔力随着泉水涌动而缓缓回复。', buff: 'spring-mana-recovery' },
      { spring: 'town-spring', kind: 'buff', weight: 1500, text: '感受到浑身充满力量！', buff: 'spring-power-up' },
    ],
  };
}

export function generateUiAndEconomyContent(root: string): void {
  writeJson(root, 'control-skin.json', buildControlSkin());
  writeJson(root, 'status-hud.json', buildStatusHud());
  writeJson(root, 'menu-panels.json', buildMenuPanels());
  writeJson(root, 'story-interface.json', buildStoryInterface());
  writeJson(root, 'story-classes.json', buildStoryClasses());
  writeJson(root, 'changelog.json', { version: 2, releases: [{ gameVersion: '0.1.0', entries: ['ARPG Paper-Doll Starter Kit 初始版本。'] }] });
  writeJson(root, 'audio.json', buildAudio());
  writeJson(root, 'items.json', buildItems());
  writeJson(root, 'character-stats.json', buildCharacterStats());
  writeJson(root, 'shops.json', buildShops());
  writeJson(root, 'crafting.json', buildCrafting());
  writeJson(root, 'drops.json', buildDrops());
  writeJson(root, 'springs.json', buildSprings());
}
