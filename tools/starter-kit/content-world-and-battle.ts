import path from 'node:path';
import { HEADINGS } from '../../src/application/battle-schema-validation.ts';
import { writeFileEnsure } from './pixels.ts';
import { makeActorClips } from './content-ui-and-economy.ts';

function writeJson(root: string, rel: string, value: unknown): void {
  writeFileEnsure(path.join(root, 'public/content', rel), JSON.stringify(value, null, 2) + '\n');
}

const FRAME_RATE = 1000 / 60;
const DIRS = ['south', 'west', 'north', 'east'] as const;
const ZERO_WEIGHTS = { strength: 0, dexterity: 0, vitality: 0, intelligence: 0, mentality: 0 };

function makeEffectClip(
  name: string,
  clip: string,
  fw: number,
  fh: number,
  frames: number,
  ox = 0.5,
  oy = 0.8,
  fileClip = clip,
): Record<string, unknown> {
  return {
    version: 1,
    frameWidth: fw,
    frameHeight: fh,
    frames,
    originX: ox,
    originY: oy,
    frameRate: FRAME_RATE,
    mirrorX: false,
    layers: [{
      key: `${name}-${clip}-normal`,
      file: `assets/battle-effects/${name}/${fileClip}.png`,
      blend: 'normal',
      operations: [],
    }],
  };
}

function makeAttackEffects(): Record<string, unknown> {
  const simple: readonly [string, number, number, number, number, number][] = [
    ['magic-burst', 64, 64, 6, 0.5, 0.6],
    ['heal-ring', 64, 64, 6, 0.5, 0.8],
    ['guard-aura', 64, 64, 6, 0.5, 0.65],
    ['impact-spark', 40, 40, 4, 0.5, 0.5],
    ['skill-impact', 48, 48, 4, 0.5, 0.5],
    ['critical-impact', 56, 56, 5, 0.5, 0.5],
    ['critical-ring', 64, 64, 5, 0.5, 0.5],
    ['critical-burst-gold', 64, 64, 5, 0.5, 0.5],
    ['miss-ripple', 40, 40, 4, 0.5, 0.5],
    ['energy-column', 32, 80, 6, 0.5, 0.9],
    ['enemy-vanish', 48, 48, 6, 0.5, 0.7],
    ['level-up-aura', 64, 64, 6, 0.5, 0.8],
    ['level-up-light', 48, 80, 6, 0.5, 0.9],
    ['level-up-burst', 64, 64, 6, 0.5, 0.75],
    ['state-sleep', 24, 24, 4, 0.5, 1.5],
    ['state-stun', 36, 20, 4, 0.5, 1.6],
  ];
  const out: Record<string, unknown> = {};
  for (const [name, fw, fh, frames, ox, oy] of simple) {
    out[name] = { clips: { default: makeEffectClip(name, 'default', fw, fh, frames, ox, oy) } };
  }
  const slashClips: Record<string, unknown> = {
    default: makeEffectClip('slash-arc', 'default', 64, 64, 6, 0.5, 0.6, 'default'),
  };
  for (const dir of DIRS) slashClips[dir] = makeEffectClip('slash-arc', dir, 64, 64, 6, 0.5, 0.6, 'default');
  out['slash-arc'] = { clips: slashClips };

  const boltClips: Record<string, unknown> = {
    default: makeEffectClip('magic-bolt', 'default', 48, 48, 6, 0.5, 0.5, 'default'),
  };
  for (const heading of HEADINGS) boltClips[heading] = makeEffectClip('magic-bolt', heading, 48, 48, 6, 0.5, 0.5, 'default');
  out['magic-bolt'] = { clips: boltClips };

  for (const style of ['damage-enemy-0', 'damage-enemyCritical-0', 'damage-party-0', 'damage-partyCritical-0']) {
    const clips: Record<string, unknown> = {};
    for (let d = 0; d < 10; d++) clips[String(d)] = makeEffectClip(style, String(d), 24, 32, 6, 0.5, 1.5);
    out[style] = { clips };
  }
  out['damage-miss-0'] = { clips: { '10': makeEffectClip('damage-miss-0', '10', 44, 24, 6, 0.5, 1.4) } };
  return out;
}

function makeRanks(manaBase: number, cooldownText: string, damageRates: readonly number[]): Record<string, unknown>[] {
  return damageRates.map((rate, i) => ({
    level: i + 1,
    manaCost: manaBase + i * 4,
    pointCost: 1,
    details: [
      { label: '魔法消耗量', value: String(manaBase + i * 4), kind: 'mana', zeroValue: '0' },
      { label: '冷却时间', value: cooldownText, kind: 'cooldown' },
      {
        label: '技能倍率：',
        value: `${rate}%`,
        kind: 'effect',
        effectIndex: 0,
        valueSpacing: true,
        zeroValue: '0%',
        valueParts: [{ text: `${rate}%`, color: '#00b4ff' }],
      },
    ],
  }));
}

function buildBasicAttack(
  effect: 'physical' | 'magic',
  approachDistanceUnits: number,
  searchRadiusPx: number,
  swings: readonly string[],
  impacts: readonly string[],
  projectile: { effect: string; stepDistancePx: number; stepDurationMs: number; offsetX: number; offsetY: number } | null = null,
): Record<string, unknown> {
  return {
    damage: {
      effect,
      source: 'bestNormalDamage',
      attributeWeights: ZERO_WEIGHTS,
      ranks: [{ fixedAddition: 0, operation: { kind: 'keep' } }],
    },
    manaGemDrop: 'weapon',
    frameDurationMs: 60,
    cycleFrames: 6,
    approachDistanceUnits,
    searchRadiusPx,
    strikeFrame: 3,
    swingFrame: 2,
    swingPlacement: 'above-characters',
    impactPlacement: 'attached',
    swings: [...swings],
    impacts: [...impacts],
    projectile,
  };
}

function buildBattle(): Record<string, unknown> {
  const makeClassActor = (id: string, name: string, skills: readonly string[]) => ({
    id,
    name,
    description: '',
    clips: makeActorClips(id, 48, 48, 0.5, 0.85, { walk: true, attack: true, die: true, skills }),
    portrait: 'hero',
    effectAnchor: { x: 0, y: -4 },
    headAnchor: { x: 0, y: -26 },
    collision: { x: -8, y: -8, width: 16, height: 16 },
  });

  const makeSlime = (id: string, name: string, size: number, level: number, maxHealth: number, atk: number, specialRank: number) => ({
    id,
    name,
    level,
    maxHealth,
    attributes: {
      maxMana: 0,
      physicalAttack: atk,
      magicAttack: atk,
      defense: level * 4,
      defenseRate: 0,
      physicalResistanceBonus: 0,
      magicResistance: 0,
      hitBonus: 0,
      evasionBonus: 20,
      criticalRate: 50,
      criticalResistance: 0,
      criticalDamageResistance: 0,
      criticalDamage: 1000,
      weaponBlock: 0,
      shieldBlock: 0,
    },
    behavior: {
      aggression: 'active',
      awarenessRangeUnits: 6,
      moveSpeedPxPerSecond: 60,
      canMove: true,
      canTurn: true,
      wander: { idleDurationMs: 900 },
    },
    defeatPresentation: 'vanish',
    variant: '标准',
    actor: {
      id,
      name,
      description: '',
      clips: makeActorClips(id, size, size, 0.5, 0.82, { walk: true, attack: true }),
      portrait: null,
      effectAnchor: { x: 0, y: -4 },
      collision: { x: -8, y: -8, width: 16, height: 16 },
    },
    basicAttack: {
      profileId: 'slime-tackle',
      clips: { south: 'attack-south', west: 'attack-west', north: 'attack-north', east: 'attack-east' },
    },
    skills: [],
    specialRank,
  });

  const wrapSkill = (base: {
    id: string;
    name: string;
    kind: 'active' | 'passive';
    icon: string;
    description: string;
    normalMaxLevel: number;
    ranks: Record<string, unknown>[];
    action: Record<string, unknown> | null;
    passiveUnits?: Record<string, unknown>[];
  }) => ({
    ...base,
    companion: {
      ranks: base.ranks,
      action: base.action,
      ...(base.passiveUnits ? { passiveUnits: base.passiveUnits } : {}),
    },
  });

  const rates = [160, 190, 220, 250];
  return {
    classes: [
      {
        id: 'vanguard',
        name: '先锋骑士',
        description: '手持长剑与盾牌的前排战士，兼顾稳健防守与强力近战斩击。',
        actor: makeClassActor('battle-vanguard', '先锋骑士', ['vanguard-slash', 'vanguard-guard']),
        preview: 'assets/characters/battle-vanguard/preview.png',
        attributes: [
          { name: '力量', value: 13 }, { name: '敏捷', value: 9 }, { name: '体力', value: 12 },
          { name: '智力', value: 7 }, { name: '精力', value: 6 },
        ],
        skills: ['vanguard-slash', 'vanguard-guard', 'vanguard-toughness'],
        basicAttack: {
          profileId: 'sword-slash',
          clips: { south: 'attack-south', west: 'attack-west', north: 'attack-north', east: 'attack-east' },
        },
      },
      {
        id: 'arcanist',
        name: '秘法学者',
        description: '操控法杖释放奥术冲击与回复术的施法者，擅长中远距离压制与支援。',
        actor: makeClassActor('battle-arcanist', '秘法学者', ['arcane-bolt', 'arcane-mend']),
        preview: 'assets/characters/battle-arcanist/preview.png',
        attributes: [
          { name: '力量', value: 6 }, { name: '敏捷', value: 8 }, { name: '体力', value: 9 },
          { name: '智力', value: 15 }, { name: '精力', value: 9 },
        ],
        skills: ['arcane-bolt', 'arcane-mend', 'arcane-insight'],
        basicAttack: {
          profileId: 'staff-cast',
          clips: { south: 'attack-south', west: 'attack-west', north: 'attack-north', east: 'attack-east' },
        },
      },
    ],
    skills: {
      'vanguard-slash': wrapSkill({
        id: 'vanguard-slash',
        name: '先锋重斩',
        kind: 'active',
        icon: 'assets/skills/vanguard-slash.png',
        description: '凝聚剑气对前方敌人发动强力物理斩击。',
        normalMaxLevel: 4,
        ranks: makeRanks(16, '4秒', rates),
        action: {
          hitEffectStyle: 'skill',
          manaGemDrop: 'skill',
          requiresTarget: true,
          cooldownFrames: 67,
          approachDistanceUnits: 3,
          searchRadiusPx: 64,
          transition: null,
          combatUnits: [{
            effect: 'physical',
            source: 'physicalAttack',
            attributeWeights: { strength: 10, dexterity: 0, vitality: 0, intelligence: 0, mentality: 0 },
            ranks: rates.map(r => ({ fixedAddition: 10, operation: { kind: 'multiply-thousandth', ratePerThousand: r * 10 } })),
          }],
          events: [
            { kind: 'swing', frame: 2, effects: [{ effect: 'slash-arc', recipient: 'caster', placement: 'above-characters' }] },
            {
              kind: 'units',
              frame: 3,
              cues: [{
                target: 'current',
                targetRangePx: 56,
                effects: [{ effect: 'skill-impact', recipient: 'target', placement: 'attached' }],
              }],
            },
          ],
        },
      }),
      'vanguard-guard': wrapSkill({
        id: 'vanguard-guard',
        name: '铁壁守护',
        kind: 'active',
        icon: 'assets/skills/vanguard-guard.png',
        description: '展开防御光环，大幅提升自身防御力。',
        normalMaxLevel: 4,
        ranks: makeRanks(18, '8秒', [30, 45, 60, 75]),
        action: {
          requiresTarget: false,
          cooldownFrames: 133,
          approachDistanceUnits: 0,
          searchRadiusPx: 64,
          transition: null,
          combatUnits: [{
            effect: 'buff',
            buff: 'guardian-of-darkness',
            ranks: [30, 45, 60, 75].map((defBonus, i) => ({
              strength: i + 1,
              chanceThreshold: 1000,
              effect: {
                durationMs: 9000,
                tickMs: 0,
                modifiers: [{ attribute: 'defense', operation: { kind: 'add', amount: defBonus } }],
                states: [],
                periodic: [],
              },
            })),
          }],
          events: [
            {
              kind: 'units',
              frame: 2,
              cues: [{
                target: 'self',
                targetRangePx: 0,
                effects: [{ effect: 'guard-aura', recipient: 'caster', placement: 'above-characters' }],
              }],
            },
          ],
        },
      }),
      'vanguard-toughness': wrapSkill({
        id: 'vanguard-toughness',
        name: '坚韧体魄',
        kind: 'passive',
        icon: 'assets/skills/vanguard-toughness.png',
        description: '永久提升防御力。',
        normalMaxLevel: 4,
        ranks: [10, 20, 30, 40].map((v, i) => ({
          level: i + 1,
          manaCost: 0,
          pointCost: 1,
          details: [{ label: '防御力增加：', value: `+${v}`, kind: 'effect', effectIndex: 0, valueSpacing: true, zeroValue: '+0' }],
        })),
        action: null,
        passiveUnits: [{
          attribute: 'defense',
          condition: 'always',
          ranks: [10, 20, 30, 40].map(amount => ({ kind: 'add', amount })),
        }],
      }),
      'arcane-bolt': wrapSkill({
        id: 'arcane-bolt',
        name: '秘法飞弹',
        kind: 'active',
        icon: 'assets/skills/arcane-bolt.png',
        description: '从法杖释放凝聚的奥术光球，远程轰击目标。',
        normalMaxLevel: 4,
        ranks: makeRanks(18, '4秒', rates),
        action: {
          hitEffectStyle: 'skill',
          manaGemDrop: 'skill',
          requiresTarget: true,
          cooldownFrames: 67,
          approachDistanceUnits: 5,
          searchRadiusPx: 140,
          transition: null,
          combatUnits: [{
            effect: 'magic',
            source: 'magicAttack',
            attributeWeights: { strength: 0, dexterity: 0, vitality: 0, intelligence: 12, mentality: 0 },
            ranks: rates.map(r => ({ fixedAddition: 12, operation: { kind: 'multiply-thousandth', ratePerThousand: r * 10 } })),
          }],
          events: [
            { kind: 'cast', frame: 1, effect: { effect: 'magic-bolt', recipient: 'caster', placement: 'above-characters' } },
            {
              kind: 'units',
              frame: 3,
              cues: [{
                target: 'current',
                targetRangePx: 140,
                effects: [{ effect: 'magic-burst', recipient: 'target', placement: 'attached' }],
              }],
            },
          ],
        },
      }),
      'arcane-mend': wrapSkill({
        id: 'arcane-mend',
        name: '生机愈合',
        kind: 'active',
        icon: 'assets/skills/arcane-mend.png',
        description: '召唤治愈光环，恢复全队生命值。',
        normalMaxLevel: 4,
        ranks: makeRanks(22, '6秒', [140, 180, 220, 260]),
        action: {
          requiresTarget: false,
          cooldownFrames: 100,
          approachDistanceUnits: 0,
          searchRadiusPx: 120,
          transition: null,
          combatUnits: [{
            effect: 'heal',
            source: 'magicAttack',
            attributeWeights: { strength: 0, dexterity: 0, vitality: 0, intelligence: 8, mentality: 8 },
            ranks: [140, 180, 220, 260].map(r => ({ fixedAddition: 40, operation: { kind: 'multiply-thousandth', ratePerThousand: r * 10 } })),
          }],
          events: [
            {
              kind: 'units',
              frame: 3,
              cues: [{
                target: 'party',
                targetRangePx: 140,
                effects: [{ effect: 'heal-ring', recipient: 'target', placement: 'above-characters' }],
              }],
            },
          ],
        },
      }),
      'arcane-insight': wrapSkill({
        id: 'arcane-insight',
        name: '奥术洞察',
        kind: 'passive',
        icon: 'assets/skills/arcane-insight.png',
        description: '永久提升魔法攻击力。',
        normalMaxLevel: 4,
        ranks: [8, 16, 24, 32].map((v, i) => ({
          level: i + 1,
          manaCost: 0,
          pointCost: 1,
          details: [{ label: '魔法攻击增加：', value: `+${v}`, kind: 'effect', effectIndex: 0, valueSpacing: true, zeroValue: '+0' }],
        })),
        action: null,
        passiveUnits: [{
          attribute: 'magicAttack',
          condition: 'always',
          ranks: [8, 16, 24, 32].map(amount => ({ kind: 'add', amount })),
        }],
      }),
    },
    basicAttacks: {
      'sword-slash': buildBasicAttack('physical', 3, 56, ['slash-arc'], ['impact-spark']),
      'staff-cast': buildBasicAttack('magic', 4.5, 130, [], ['magic-burst'], {
        effect: 'magic-bolt', stepDistancePx: 24, stepDurationMs: 60, offsetX: 0, offsetY: -12,
      }),
      'slime-tackle': buildBasicAttack('physical', 2.5, 48, [], ['impact-spark']),
    },
    attackEffects: makeAttackEffects(),
    enemies: [
      makeSlime('slime-scout', '郊野史莱姆', 32, 1, 140, 24, 0),
      makeSlime('slime-chief', '史莱姆头领', 40, 3, 360, 42, 1),
    ],
    statusAttackBuffs: {},
    feedback: {
      digits: {
        enemy: ['damage-enemy-0'],
        enemyCritical: ['damage-enemyCritical-0'],
        party: ['damage-party-0'],
        partyCritical: ['damage-partyCritical-0'],
        miss: ['damage-miss-0'],
      },
      normalImpacts: ['impact-spark'],
      skillImpact: 'skill-impact',
      criticalImpact: 'critical-impact',
      criticalRing: 'critical-ring',
      criticalBursts: ['critical-burst-gold'],
      missEffect: 'miss-ripple',
      shakeOffsets: [
        { x: -6, y: -6 }, { x: 6, y: 6 }, { x: 4, y: -4 },
        { x: -3, y: 3 }, { x: 1, y: -2 }, { x: -1, y: 1 },
      ],
    },
  };
}

function buildWardrobe(): Record<string, unknown> {
  const sprite = (col: number, row: number, anchorX: number, anchorY: number) => ({
    texture: 'wardrobe-starter',
    x: col * 32,
    y: row * 32,
    width: 32,
    height: 32,
    anchorX,
    anchorY,
  });

  const makeFrame = (
    bobY: number,
    weaponAngle: number,
    weaponX: number,
    weaponY: number,
    shieldX: number,
    shieldY: number,
    armAngle: number,
    showWeapon = true,
    showShield = true,
  ) => {
    const parts = [
      { part: 'arm-back', piece: 0, x: -7, y: -14 + bobY, scaleX: 1, scaleY: 1, angle: -armAngle, alpha: 1 },
      { part: 'body', piece: 0, x: 0, y: bobY, scaleX: 1, scaleY: 1, angle: 0, alpha: 1 },
      { part: 'head', piece: 0, x: 0, y: -18 + bobY, scaleX: 1, scaleY: 1, angle: 0, alpha: 1 },
      { part: 'arm-front', piece: 0, x: 7, y: -14 + bobY, scaleX: 1, scaleY: 1, angle: armAngle, alpha: 1 },
    ];
    if (showWeapon) parts.push({ part: 'weapon-main', piece: 0, x: weaponX, y: weaponY + bobY, scaleX: 1, scaleY: 1, angle: weaponAngle, alpha: 1 });
    if (showShield) parts.push({ part: 'weapon-off', piece: 0, x: shieldX, y: shieldY + bobY, scaleX: 1, scaleY: 1, angle: 0, alpha: 1 });
    return parts;
  };

  const makeDirPose = (dir: 'south' | 'west' | 'north' | 'east', kind: 'idle' | 'walk' | 'attack' | 'skill' | 'town-idle' | 'town-walk' | 'die') => {
    const mirrorX = dir === 'west';
    if (kind === 'die') {
      return {
        mirrorX,
        frameRate: FRAME_RATE,
        frames: [0, 1, 2, 3].map(f => [
          { part: 'body', piece: 0, x: f * 2, y: f * 3, scaleX: 1, scaleY: 1, angle: f * 25, alpha: 1 - f * 0.1 },
          { part: 'head', piece: 0, x: f * 4, y: -16 + f * 5, scaleX: 1, scaleY: 1, angle: f * 25, alpha: 1 - f * 0.1 },
        ]),
      };
    }
    const armed = kind !== 'town-idle' && kind !== 'town-walk';
    if (kind === 'idle' || kind === 'town-idle') {
      return {
        mirrorX,
        frameRate: FRAME_RATE,
        frames: [0, -1, -2, -1].map(bob => makeFrame(bob, armed ? -12 : 0, 10, -10, -10, -10, 0, armed, armed)),
      };
    }
    if (kind === 'walk' || kind === 'town-walk') {
      return {
        mirrorX,
        frameRate: FRAME_RATE,
        frames: [
          makeFrame(-2, -18, 11, -11, -10, -10, 14, armed, armed),
          makeFrame(0, -10, 10, -10, -10, -10, 0, armed, armed),
          makeFrame(-2, -4, 9, -11, -10, -10, -14, armed, armed),
          makeFrame(0, -10, 10, -10, -10, -10, 0, armed, armed),
        ],
      };
    }
    const angles = kind === 'skill' ? [-45, -70, 35, 65, 25, -10] : [-35, -55, 25, 55, 15, -10];
    return {
      mirrorX,
      frameRate: FRAME_RATE,
      frames: angles.map((ang, i) => makeFrame(i === 3 ? -3 : -1, ang, 12 + (i === 3 ? 4 : 0), -12, -10, -10, ang * 0.5, true, true)),
    };
  };

  const poses: Record<string, unknown> = {};
  for (const dir of DIRS) {
    for (const kind of ['idle', 'walk', 'attack', 'skill', 'town-idle', 'town-walk', 'die'] as const) {
      poses[`${kind}-${dir}`] = makeDirPose(dir, kind);
    }
  }
  poses['story-stand'] = makeDirPose('south', 'town-idle');
  poses['story-fall'] = makeDirPose('south', 'die');

  const makeStance = (includeTown = false): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const dir of DIRS) {
      out[`idle-${dir}`] = `idle-${dir}`;
      out[`walk-${dir}`] = `walk-${dir}`;
      out[`attack-${dir}`] = `attack-${dir}`;
      if (includeTown) {
        out[`town-idle-${dir}`] = `town-idle-${dir}`;
        out[`town-walk-${dir}`] = `town-walk-${dir}`;
      }
    }
    return out;
  };

  const skillPoseMap = (skillIds: readonly string[]): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const id of skillIds) {
      for (const dir of DIRS) out[`skill-${id}-${dir}`] = `skill-${dir}`;
    }
    return out;
  };

  const swordAttack = buildBasicAttack('physical', 3, 56, ['slash-arc'], ['impact-spark']);
  const staffAttack = buildBasicAttack('magic', 4.5, 130, [], ['magic-burst'], {
    effect: 'magic-bolt', stepDistancePx: 24, stepDurationMs: 60, offsetX: 0, offsetY: -12,
  });
  const unarmedAttack = buildBasicAttack('physical', 2.5, 48, [], ['impact-spark']);

  return {
    defaultShield: false,
    textures: [{ key: 'wardrobe-starter', file: 'assets/wardrobe/starter-parts.png' }],
    sprites: {
      'body-tunic': sprite(0, 0, 0.5, 0.9),
      'body-iron': sprite(1, 0, 0.5, 0.9),
      'body-arcane': sprite(2, 0, 0.5, 0.9),
      'head-hero': sprite(0, 1, 0.5, 0.85),
      'head-merc-vanguard': sprite(1, 1, 0.5, 0.85),
      'head-merc-arcanist': sprite(2, 1, 0.5, 0.85),
      'head-ally-scout': sprite(3, 1, 0.5, 0.85),
      'arm-tunic': sprite(0, 2, 0.5, 0.45),
      'arm-iron': sprite(1, 2, 0.5, 0.45),
      'arm-arcane': sprite(2, 2, 0.5, 0.45),
      'weapon-bare': sprite(0, 3, 0.5, 0.7),
      'weapon-starter-sword': sprite(1, 3, 0.5, 0.82),
      'weapon-iron-sword': sprite(2, 3, 0.5, 0.82),
      'weapon-starter-staff': sprite(3, 3, 0.5, 0.82),
      'shield-wooden': sprite(4, 3, 0.5, 0.6),
    },
    variants: {
      'body-tunic': ['body-tunic'],
      'body-iron': ['body-iron'],
      'body-arcane': ['body-arcane'],
      'head-hero': ['head-hero'],
      'head-merc-vanguard': ['head-merc-vanguard'],
      'head-merc-arcanist': ['head-merc-arcanist'],
      'head-ally-scout': ['head-ally-scout'],
      'arm-tunic': ['arm-tunic'],
      'arm-iron': ['arm-iron'],
      'arm-arcane': ['arm-arcane'],
      'weapon-bare': ['weapon-bare'],
      'weapon-starter-sword': ['weapon-starter-sword'],
      'weapon-iron-sword': ['weapon-iron-sword'],
      'weapon-starter-staff': ['weapon-starter-staff'],
      'off-empty': [null],
      'off-wooden-shield': ['shield-wooden'],
    },
    defaults: {
      body: 'body-tunic',
      head: 'head-hero',
      'arm-back': 'arm-tunic',
      'arm-front': 'arm-tunic',
      'weapon-main': 'weapon-bare',
      'weapon-off': 'off-empty',
    },
    companions: {
      'merc-vanguard': { variants: { head: 'head-merc-vanguard', body: 'body-iron', 'arm-back': 'arm-iron', 'arm-front': 'arm-iron' }, fixedParts: ['head'] },
      'merc-arcanist': { variants: { head: 'head-merc-arcanist', body: 'body-arcane', 'arm-back': 'arm-arcane', 'arm-front': 'arm-arcane' }, fixedParts: ['head'] },
      'ally-scout': { variants: { head: 'head-ally-scout' }, fixedParts: ['head'] },
    },
    equipment: {
      'starter-sword': { main: { 'weapon-main': 'weapon-starter-sword' }, offHand: {} },
      'iron-sword': { main: { 'weapon-main': 'weapon-iron-sword' }, offHand: {} },
      'wooden-shield': { main: { 'weapon-off': 'off-wooden-shield' }, offHand: { 'weapon-off': 'off-wooden-shield' } },
      'starter-staff': { main: { 'weapon-main': 'weapon-starter-staff', body: 'body-arcane', 'arm-back': 'arm-arcane', 'arm-front': 'arm-arcane' }, offHand: {} },
      'starter-tunic': { main: { body: 'body-tunic', 'arm-back': 'arm-tunic', 'arm-front': 'arm-tunic' }, offHand: {} },
      'iron-armor': { main: { body: 'body-iron', 'arm-back': 'arm-iron', 'arm-front': 'arm-iron' }, offHand: {} },
    },
    poses,
    stances: {
      'unarmed:empty': makeStance(false),
      'sword:empty': makeStance(true),
      'sword:shield': makeStance(true),
      'staff:empty': makeStance(true),
    },
    sharedPoses: {
      'die-south': 'die-south',
      'die-west': 'die-west',
      'die-north': 'die-north',
      'die-east': 'die-east',
    },
    storyPoses: {
      stand: 'story-stand',
      'fall-down': 'story-fall',
      'heavy-blow': 'story-fall',
      recovery: 'story-stand',
      'lie-down': 'story-fall',
      'lie-side': 'story-fall',
    },
    skills: {
      vanguard: skillPoseMap(['vanguard-slash', 'vanguard-guard']),
      arcanist: skillPoseMap(['arcane-bolt', 'arcane-mend']),
    },
    attacks: {
      'unarmed:empty': unarmedAttack,
      'sword:empty': swordAttack,
      'sword:shield': swordAttack,
      'staff:empty': staffAttack,
    },
    skillStances: { vanguard: {}, arcanist: {} },
  };
}

function buildCompanions(): Record<string, unknown> {
  const growthFor = (base: [number, number, number, number, number]) => Array.from({ length: 20 }, (_, i) => ({
    strength: base[0] + Math.floor(i * 1.2),
    dexterity: base[1] + Math.floor(i * 0.9),
    vitality: base[2] + Math.floor(i * 1.1),
    intelligence: base[3] + Math.floor(i * 1.0),
    mentality: base[4] + Math.floor(i * 0.8),
  }));
  const dice = (sides: number) => Array.from({ length: 5 }, () => ({ sides, count: 1 }));
  return {
    definitions: {
      'merc-vanguard': { id: 'merc-vanguard', name: '先锋雇佣兵', actor: 'merc-vanguard', classId: 'vanguard', elite: false, source: 'mercenary', recruitable: true, defaultShield: true },
      'merc-arcanist': { id: 'merc-arcanist', name: '秘法雇佣兵', actor: 'merc-arcanist', classId: 'arcanist', elite: false, source: 'mercenary', recruitable: true },
      'ally-scout': { id: 'ally-scout', name: '斥候同伴', actor: 'ally-scout', classId: 'vanguard', elite: false, source: 'story', recruitable: false, fixedSkills: ['vanguard-slash'] },
    },
    growth: {
      vanguard: growthFor([13, 9, 12, 7, 6]),
      arcanist: growthFor([6, 8, 9, 15, 9]),
    },
    generation: {
      classOrder: ['vanguard', 'arcanist'],
      emblems: {
        'mercenary-emblem': { classId: null, qualityWeights: [55, 25, 15, 5], guaranteedRare: false },
      },
      training: {
        'vanguard-slash': { classId: 'vanguard', position: 0, maxLevel: 4, requiredLevels: [1, 5, 10, 15] },
        'vanguard-guard': { classId: 'vanguard', position: 1, maxLevel: 4, requiredLevels: [2, 6, 11, 16] },
        'vanguard-toughness': { classId: 'vanguard', position: 2, maxLevel: 4, requiredLevels: [3, 7, 12, 17] },
        'arcane-bolt': { classId: 'arcanist', position: 0, maxLevel: 4, requiredLevels: [1, 5, 10, 15] },
        'arcane-mend': { classId: 'arcanist', position: 1, maxLevel: 4, requiredLevels: [2, 6, 11, 16] },
        'arcane-insight': { classId: 'arcanist', position: 2, maxLevel: 4, requiredLevels: [3, 7, 12, 17] },
      },
      skillChoices: [[0, 1, 2], [0, 1, 2]],
      skillCountWeights: [[[70, 30], [70, 30]], [[40, 60], [50, 50]]],
      statDice: {
        vanguard: { ordinary: dice(4), rare: dice(6) },
        arcanist: { ordinary: dice(4), rare: dice(6) },
      },
      groupPools: {
        vanguard: ['group-blade-mastery', 'group-iron-wall', 'group-swift-step', 'group-arcane-focus'],
        arcanist: ['group-arcane-focus', 'group-swift-step', 'group-iron-wall', 'group-blade-mastery'],
      },
    },
    groupSkills: {
      'group-blade-mastery': { id: 'group-blade-mastery', effect: 'sword-damage', name: '剑术专精', description: '提升全队剑类武器伤害。', icon: 'assets/skills/group-blade-mastery.png', value: 10, unit: 'percent' },
      'group-iron-wall': { id: 'group-iron-wall', effect: 'plate-defense', name: '钢铁壁垒', description: '提升全队板甲防御力。', icon: 'assets/skills/group-iron-wall.png', value: 15, unit: 'percent' },
      'group-swift-step': { id: 'group-swift-step', effect: 'low-health-resistance', name: '迅捷护佑', description: '生命偏低时提高抗性。', icon: 'assets/skills/group-swift-step.png', value: 20, unit: 'percent' },
      'group-arcane-focus': { id: 'group-arcane-focus', effect: 'ancient-legendary-chance', name: '秘法感应', description: '提高战利品稀有度几率。', icon: 'assets/skills/group-arcane-focus.png', value: 15, unit: 'percent' },
    },
    autoSkills: {
      'vanguard-slash': { uses: ['damage'] },
      'vanguard-guard': { uses: ['defend', 'buff'] },
      'arcane-bolt': { uses: ['damage'] },
      'arcane-mend': { uses: ['heal'] },
    },
  };
}

function buildWorld(): Record<string, unknown> {
  const actor = (
    id: string,
    name: string,
    description: string,
    portrait: string | null,
    opts: {
      service?: string;
      chest?: string;
      sharedFacingArt?: boolean;
      walk?: boolean;
      attack?: boolean;
      die?: boolean;
      skills?: readonly string[];
      fw?: number;
      fh?: number;
      headAnchor?: { x: number; y: number };
    } = {},
  ) => ({
    id,
    name,
    description,
    portrait,
    ...(opts.service ? { service: opts.service } : {}),
    ...(opts.chest ? { chest: opts.chest } : {}),
    ...(opts.sharedFacingArt ? { sharedFacingArt: true } : {}),
    ...(opts.headAnchor ? { headAnchor: opts.headAnchor } : {}),
    effectAnchor: { x: 0, y: -4 },
    collision: { x: -8, y: -8, width: 16, height: 16 },
    clips: makeActorClips(id, opts.fw ?? 48, opts.fh ?? 48, 0.5, 0.85, {
      walk: opts.walk,
      attack: opts.attack,
      die: opts.die,
      skills: opts.skills,
      staticSingle: opts.sharedFacingArt,
    }),
  });

  const portraits = Object.fromEntries(
    ['hero', 'npc-guide', 'npc-merchant', 'npc-healer', 'npc-crafter', 'ally-scout'].map(id => [
      id,
      { file: `assets/portraits/${id}.png`, width: 96, height: 112 },
    ]),
  );

  return {
    version: 2,
    maps: [
      { id: 'starter-town', name: '晨风小镇', file: 'content/maps/starter-town.json' },
      { id: 'starter-field', name: '青草郊野', file: 'content/maps/starter-field.json' },
    ],
    actors: {
      hero: actor('hero', '冒险者', '', 'hero', { walk: true, attack: true, die: true, headAnchor: { x: 0, y: -26 } }),
      'npc-guide': actor('npc-guide', '向导艾伦', '欢迎来到晨风小镇！东边就是青草郊野。', 'npc-guide', { walk: true }),
      'npc-merchant': actor('npc-merchant', '杂货商凯尔', '需要补给或新装备吗？', 'npc-merchant', { walk: true }),
      'npc-healer': actor('npc-healer', '灵魂治疗师露娜', '愿微风抚平你的疲惫，要恢复状态吗？', 'npc-healer', { walk: true, service: 'soul-healer' }),
      'npc-crafter': actor('npc-crafter', '魔导融合器', '', 'npc-crafter', { sharedFacingArt: true, service: 'fusion-machine', fw: 32, fh: 40 }),
      'town-spring': actor('town-spring', '晨风清泉', '', null, { sharedFacingArt: true, fw: 32, fh: 32 }),
      'town-spring-empty': actor('town-spring-empty', '干涸石泉', '', null, { sharedFacingArt: true, fw: 32, fh: 32 }),
      'chest-ordinary': actor('chest-ordinary', '木制宝箱', '', null, { sharedFacingArt: true, chest: 'ordinary', fw: 32, fh: 32 }),
      'merc-vanguard': actor('merc-vanguard', '先锋雇佣兵', '', 'ally-scout', { walk: true, attack: true, die: true, skills: ['vanguard-slash', 'vanguard-guard'], headAnchor: { x: 0, y: -26 } }),
      'merc-arcanist': actor('merc-arcanist', '秘法雇佣兵', '', 'ally-scout', { walk: true, attack: true, die: true, skills: ['arcane-bolt', 'arcane-mend'], headAnchor: { x: 0, y: -26 } }),
      'ally-scout': actor('ally-scout', '斥候同伴', '', 'ally-scout', { walk: true, attack: true, die: true, skills: ['vanguard-slash', 'vanguard-guard'], headAnchor: { x: 0, y: -26 } }),
    },
    portraits,
    props: [
      { key: 'town-lantern', file: 'assets/props/town-lantern.png' },
      { key: 'town-signpost', file: 'assets/props/town-signpost.png' },
      { key: 'field-tree', file: 'assets/props/field-tree.png' },
    ],
    storyEffects: {},
  };
}

function buildMaps(): { town: Record<string, unknown>; field: Record<string, unknown> } {
  const cols = 36;
  const rows = 30;
  const townBlocked: boolean[] = [];
  const fieldBlocked: boolean[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      townBlocked.push(r < 3 || r >= 27 || c < 2 || (c >= 34 && (r < 13 || r > 16)));
      fieldBlocked.push(r < 2 || r >= 28 || c >= 34 || (c < 2 && (r < 13 || r > 16)));
    }
  }
  const town = {
    id: 'starter-town',
    name: '晨风小镇',
    width: 576,
    height: 480,
    tileSize: 16,
    columns: cols,
    rows,
    blocked: townBlocked,
    ground: 'assets/maps/starter-town/ground.webp',
    canopy: 'assets/maps/starter-town/canopy.webp',
    climate: 'sheltered',
    townPose: true,
    lootLevel: 1,
    features: [
      { texture: 'town-lantern', x: 184, y: 152, offsetX: 12, offsetY: 36, width: 24, flip: false, blend: 'normal' },
      { texture: 'town-lantern', x: 376, y: 152, offsetX: 12, offsetY: 36, width: 24, flip: false, blend: 'normal' },
      { texture: 'town-signpost', x: 488, y: 200, offsetX: 14, offsetY: 32, width: 28, flip: false, blend: 'normal' },
    ],
    entities: [
      { id: 'entity-npc-guide', actor: 'npc-guide', x: 248, y: 216 },
      { id: 'entity-npc-merchant', actor: 'npc-merchant', x: 168, y: 216 },
      { id: 'entity-npc-healer', actor: 'npc-healer', x: 328, y: 216 },
      { id: 'entity-npc-crafter', actor: 'npc-crafter', x: 392, y: 216 },
      { id: 'entity-town-spring', actor: 'town-spring', x: 280, y: 312, spring: true },
      { id: 'entity-town-chest', actor: 'chest-ordinary', x: 136, y: 312 },
    ],
    exits: [
      { x: 544, y: 208, width: 32, height: 64, destination: 'starter-field', spawn: { x: 56, y: 240 }, exitFacing: 'east', facing: 'east' },
    ],
    enemySpawns: [],
  };

  const field = {
    id: 'starter-field',
    name: '青草郊野',
    width: 576,
    height: 480,
    tileSize: 16,
    columns: cols,
    rows,
    blocked: fieldBlocked,
    ground: 'assets/maps/starter-field/ground.webp',
    canopy: 'assets/maps/starter-field/canopy.webp',
    climate: 'outdoor',
    lootLevel: 2,
    features: [
      { texture: 'field-tree', x: 168, y: 120, offsetX: 24, offsetY: 48, width: 48, flip: false, blend: 'normal' },
      { texture: 'field-tree', x: 424, y: 136, offsetX: 24, offsetY: 48, width: 48, flip: false, blend: 'normal' },
      { texture: 'field-tree', x: 392, y: 360, offsetX: 24, offsetY: 48, width: 48, flip: false, blend: 'normal' },
    ],
    entities: [
      { id: 'entity-field-chest', actor: 'chest-ordinary', x: 472, y: 240 },
    ],
    exits: [
      { x: 0, y: 208, width: 32, height: 64, destination: 'starter-town', spawn: { x: 504, y: 240 }, exitFacing: 'west', facing: 'west' },
    ],
    enemySpawns: [
      { id: 'spawn-slime-scout-1', enemyId: 'slime-scout', x: 232, y: 200 },
      { id: 'spawn-slime-scout-2', enemyId: 'slime-scout', x: 280, y: 280 },
      { id: 'spawn-slime-scout-3', enemyId: 'slime-scout', x: 344, y: 216 },
      { id: 'spawn-slime-chief-1', enemyId: 'slime-chief', x: 424, y: 248 },
    ],
  };

  return { town, field };
}

function buildCampaign(): Record<string, unknown> {
  return {
    version: 2,
    contentVersion: 1,
    start: { map: 'starter-town', x: 216, y: 264, actor: 'hero', facing: 'north', script: 'event-intro' },
    questGroups: [
      { id: 'group-starter-main', title: '启程试炼', kind: 'main', questIds: ['quest-starter-01'] },
    ],
    quests: [
      {
        id: 'quest-starter-01',
        groupId: 'group-starter-main',
        eventIds: [],
        nextQuestIds: [],
        storyEventIds: [],
        title: '初出茅庐的试炼',
        description: '向导艾伦希望你前往东边的$R青草郊野$B，击败$R2只郊野史莱姆$B并带回$R1颗史莱姆结晶$B。',
        guidance: { available: '找向导艾伦接取试炼', active: '前往青草郊野击败史莱姆并收集结晶' },
        giver: 'npc-guide',
        delivery: 'npc-guide',
        completion: 'all',
        repeat: false,
        goals: [
          { id: 'defeat-slimes', kind: 'defeat', target: 'slime-scout', quantity: 2, label: '郊野史莱姆' },
          { id: 'collect-core', kind: 'item', target: 'slime-core', quantity: 1, label: '史莱姆结晶' },
        ],
        availableWhen: { type: 'all', conditions: [] },
        onAcceptItems: [],
        handoverItems: [{ item: 'slime-core', quantity: 1 }],
        itemCompletion: 'all',
        rewards: {
          experience: 120,
          money: 150,
          items: [{ item: 'iron-sword', quantity: 1 }],
        },
        offerScript: 'offer:quest-starter-01',
        completeScript: 'complete:quest-starter-01',
        progressText: '郊野史莱姆就在东边的青草郊野，小心史莱姆头领！',
        completeText: '干得漂亮！这把精钢长剑送给你，祝你旅途顺利。',
        places: {
          available: { type: 'fixed', map: 'starter-town', x: 248, y: 216, source: 'quest-giver' },
          active: { type: 'fixed', map: 'starter-field', x: 264, y: 240, source: 'enemy-spawn' },
          ready: { type: 'fixed', map: 'starter-town', x: 248, y: 216, source: 'quest-delivery' },
        },
      },
    ],
    placements: [],
    events: [
      {
        id: 'event-intro',
        source: 'start',
        script: 'event-intro',
        questIds: [],
        storyQuestIds: [],
        storyRole: 'world',
        place: { type: 'fixed', map: 'starter-town', x: 216, y: 264, source: 'start' },
      },
    ],
    scripts: {
      'event-intro': {
        owner: { kind: 'event', event: 'event-intro' },
        entry: 'welcome',
        nodes: [
          {
            id: 'welcome',
            presentation: [
              { type: 'stage', map: 'starter-town', x: 216, y: 264, facing: 'north', playerVisible: true, cast: [], retainPlayerPosition: true },
              { type: 'dialogue', actor: 'npc-guide', portrait: 'npc-guide', speaker: '向导艾伦', text: '欢迎来到晨风小镇！准备好开始你的冒险了吗？' },
              { type: 'dialogue', actor: 'hero', portrait: 'hero', speaker: '冒险者', text: '我准备好了，先去和你聊聊今天的任务吧。' },
            ],
            commands: [],
            exit: { type: 'end' },
          },
        ],
      },
      'offer:quest-starter-01': {
        owner: { kind: 'quest', quest: 'quest-starter-01', role: 'offer' },
        entry: 'briefing',
        nodes: [
          {
            id: 'briefing',
            presentation: [
              { type: 'dialogue', actor: 'npc-guide', portrait: 'npc-guide', speaker: '向导艾伦', text: '镇子东边的青草郊野最近聚集了不少史莱姆。' },
              { type: 'dialogue', actor: 'npc-guide', portrait: 'npc-guide', speaker: '向导艾伦', text: '请帮我击败 2 只郊野史莱姆，并带回 1 颗史莱姆结晶。' },
            ],
            commands: [{ type: 'quest', command: { type: 'accept', quest: 'quest-starter-01' } }],
            exit: { type: 'next', target: { script: 'offer:quest-starter-01', node: 'start-popup' } },
          },
          {
            id: 'start-popup',
            presentation: [{ type: 'quest-popup', kind: 'start', quest: 'quest-starter-01' }],
            commands: [],
            exit: { type: 'end' },
          },
        ],
      },
      'complete:quest-starter-01': {
        owner: { kind: 'quest', quest: 'quest-starter-01', role: 'complete' },
        entry: 'settle',
        nodes: [
          {
            id: 'settle',
            presentation: [
              { type: 'dialogue', actor: 'npc-guide', portrait: 'npc-guide', speaker: '向导艾伦', text: '太棒了！你成功清理了郊野史莱姆并带回了结晶。' },
              { type: 'dialogue', actor: 'npc-guide', portrait: 'npc-guide', speaker: '向导艾伦', text: '这把精钢长剑请收下，你可以随时打开背包换上它！' },
            ],
            commands: [{ type: 'quest', command: { type: 'complete', quest: 'quest-starter-01' } }],
            exit: { type: 'next', target: { script: 'complete:quest-starter-01', node: 'reward-popup' } },
          },
          {
            id: 'reward-popup',
            presentation: [{ type: 'quest-popup', kind: 'complete', quest: 'quest-starter-01' }],
            commands: [],
            exit: { type: 'end' },
          },
        ],
      },
    },
  };
}

export function generateWorldAndBattleContent(root: string): void {
  writeJson(root, 'battle.json', buildBattle());
  writeJson(root, 'wardrobe.json', buildWardrobe());
  writeJson(root, 'companions.json', buildCompanions());
  writeJson(root, 'world.json', buildWorld());
  const { town, field } = buildMaps();
  writeJson(root, 'maps/starter-town.json', town);
  writeJson(root, 'maps/starter-field.json', field);
  writeJson(root, 'campaign.json', buildCampaign());
}
