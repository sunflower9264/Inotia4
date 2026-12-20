export interface WeightedTag {
  readonly tag: string;
  readonly weight: number;
}

export interface ResolvedSpeakerActor {
  readonly actor: string;
  readonly portrait: string | null;
}

export interface EncounterEnemyEntry {
  readonly enemyId: string;
  readonly count: number;
  readonly boss?: boolean;
}

interface EncounterTemplate {
  readonly kind: 'mob' | 'elite' | 'boss';
  readonly entries: readonly EncounterEnemyEntry[];
}

export type MilestoneTier = 1 | 2 | 3 | 4;

export const HUMANITY_AXIS_TAGS: readonly WeightedTag[] = [
  { tag: 'cindy-truth', weight: 1 },
  { tag: 'confession-accepted', weight: 1 },
  { tag: 'mirror-accepted', weight: 1 },
  { tag: 'confessed-to-snow-elves', weight: 1 },
  { tag: 'acknowledged-sandstorm', weight: 1 },
  { tag: 'yushia-promise-ch3', weight: 1 },
  { tag: 'sword-reforged-humanity', weight: 1 },
  { tag: 'belondo-trial', weight: 1 },
  { tag: 'ch4-reach-for-kesar', weight: 1 },
];

export const BOND_AXIS_TAGS: readonly WeightedTag[] = [
  { tag: 'red-hat-spared', weight: 1 },
  { tag: 'purge-warned', weight: 1 },
  { tag: 'all-prisoners-saved', weight: 2 },
  { tag: 'baskin-returned', weight: 1 },
  { tag: 'orc-alliance-secured', weight: 2 },
  { tag: 'trust-ferozepne', weight: 1 },
  { tag: 'sword-reforged-bond', weight: 1 },
  { tag: 'ch4-reach-for-kesar', weight: 1 },
];

export const DARKNESS_AXIS_TAGS: readonly WeightedTag[] = [
  { tag: 'rofi-threatened', weight: 1 },
  { tag: 'red-hat-killed', weight: 1 },
  { tag: 'bane-killed', weight: 1 },
  { tag: 'purge-hidden', weight: 1 },
  { tag: 'mirror-submitted', weight: 2 },
  { tag: 'baskin-left', weight: 1 },
  { tag: 'distrust-ferozepne', weight: 1 },
  { tag: 'belondo-killed-by-kiyan', weight: 1 },
  { tag: 'belondo-killed-by-kaisal', weight: 1 },
  { tag: 'ch4-let-kesar-fall', weight: 1 },
  { tag: 'ch4-side-with-kesar', weight: 3 },
];

export const SEQUEL_LOCATION_MAP_OVERRIDES: Readonly<Record<string, string>> = {
  '冰海之村外围': 'endless-snowfield-2-3f6ae6b6',
  '冰海之村': 'endless-snowfield-3-7aae3af7',
  '冰海之村地下实验室外围': 'ice-fortress-cde704d5',
  '冰海之村地下实验室 · 长廊': 'noxious-sanctum-floor-b1-047319bf',
  '冰海之村地下实验室 · 培养区深处': 'noxious-sanctum-floor-b2-06be5919',
  '冰海之村地下实验室 · 中枢大厅': 'noxious-sanctum-floor-b3-a2b38108',
  '冰海之村地下实验室 · 核心密室': 'noxious-sanctum-floor-b4-17f15794',
  '帝国前线营地': 'piolren-meadows-9-8fb6c766',
  '帝国边境高坡': 'ronarck-cliffs-4f1b6c32',
  '悲鸣要塞1层 / 悲鸣要塞2层 / 悲鸣要塞3层': 'fort-of-screams-floor-1-c9fd5293',
  '矿山下游新村': 'dwarf-village-east-30be1f8e',
  '神圣骑士团地牢': 'underground-prison-guardpost-358b2781',
  '记忆之门': 'kiyan-s-memory-layer-1-631d46d8',
  '贝勒塞教团礼堂': 'sanctus-church',
  '走私用秘密通道1 / 帝国首都地下水道': 'smugglers-secret-entrance-1-e71dddea',
  '长老之家': 'healer-s-house-d95340da',
  '黑暗骑士团地下训练场2 / 贝勒塞审问所偏牢': 'shadow-training-dungeon-2-a6b8293b',
};

export const SEQUEL_SPEAKER_ACTORS: Readonly<Record<string, ResolvedSpeakerActor>> = {
  '凯恩': { actor: 'kiyan', portrait: 'kiyan' },
  '尤希娅': { actor: 'story-eara-e221699c', portrait: 'saint' },
  '凯萨尔': { actor: 'story-azad-c7a37952', portrait: 'azad-053' },
  '暗噬的凯萨尔': { actor: 'story-azad-c7a37952', portrait: 'azad-053' },
  '费罗赛普妮': { actor: 'portia', portrait: 'portia' },
  '贝伦多': { actor: 'janus', portrait: 'janus' },
  '卓拉德': { actor: 'darius', portrait: 'darius' },
  '鑫迪': { actor: 'shinty', portrait: 'shinty' },
  '卡娜': { actor: 'story-cornette-db80543f', portrait: 'cornette-199' },
  '沃尔达克': { actor: 'story-olaf-d48a31ff', portrait: 'olaf' },
  '约哈洛': { actor: 'story-yuhar-c13293b8', portrait: null },
  '半龙多巴洛克': { actor: 'story-alexander-ed2defb7', portrait: 'alexander-057' },
  '亚尔文': { actor: 'story-veteran-eaf2cb52', portrait: 'veteran-498' },
  '白发退役骑士': { actor: 'story-veteran-eaf2cb52', portrait: 'veteran-498' },
  '艾丽尼娅': { actor: 'story-elinia-8ac11fea', portrait: null },
  '艾丽恩': { actor: 'story-yirien-27c6ae81', portrait: null },
  '雷顿': { actor: 'story-leiden-the-alchemist-599a73ef', portrait: null },
  '教皇 埃洛斯沃斯': { actor: 'story-pope-erasmus-6425bd68', portrait: null },
  '高斯克': { actor: 'goshak-a258846f', portrait: null },
  '基尔格恩': { actor: 'sahir-3dd7b1b2', portrait: null },
  '卡茵': { actor: 'dark-sorcerer-kane-369ccd17', portrait: null },
  '马洛德': { actor: 'story-chief-guard-marduk-9f22e5ce', portrait: null },
  '钢之兽人长老': { actor: 'steel-orc-s-elder-318', portrait: null },
  '兹赫库鲁夏': { actor: 'zahad-kuruhatt-319', portrait: null },
  '雪之精灵长老': { actor: 'story-snow-fey-s-elder-48224184', portrait: null },
  '雪之精灵青年': { actor: 'story-snow-fey-s-youngman-9d7d2cb8', portrait: null },
  '精灵大长老': { actor: 'senior-elf-497', portrait: null },
  '精灵队长': { actor: 'fey-leader-434', portrait: null },
  '鲤鱼仙人': { actor: 'carp-sage-7311190b', portrait: null },
  '幸福的牛头怪': { actor: 'story-happy-minotaur-b83e6a31', portrait: null },
  '矮人村长': { actor: 'dwarf-village-mayor-c541de1b', portrait: null },
  '多普': { actor: 'mine-specialist-dolpe-9e540a7c', portrait: null },
  '沃特': { actor: 'story-walter-ed91aa2d', portrait: null },
  '厨师 罗飞': { actor: 'chef-robbie-3401d91d', portrait: null },
  '红帽盗贼团头领': { actor: 'redhood-bandits-boss-5083cde5', portrait: null },
  '拉宾斯': { actor: 'robbins-76d09f5c', portrait: null },
  '米莉儿': { actor: 'milriah-2e303d53', portrait: null },
  '贝思金': { actor: 'story-brutal-deserter-eef3302c', portrait: null },
  '巨大的黑暗力量堆': { actor: 'enemy-dark-forces-of-evil-1', portrait: 'purple-demon' },
  '年幼的凯恩': { actor: 'story-kid-0e50a6f8', portrait: null },
  '年幼的凯萨尔': { actor: 'story-kid-0e50a6f8', portrait: null },
  '艾伦尼追击队长': { actor: 'captain-of-arnen-chasers-c9df1bc7', portrait: null },
  '艾伦尼士兵队长': { actor: 'story-arnen-guard-c413bb4b', portrait: null },
  '艾伦尼俘虏': { actor: 'story-arnen-soldier-4d35dd27', portrait: null },
  '贝勒塞卫兵': { actor: 'story-berkel-soldier-1b19f909', portrait: null },
  '贝勒塞巡逻兵': { actor: 'berkel-soldier-4e2d15b4', portrait: null },
  '贝勒塞搜查兵': { actor: 'story-chasers-soldier-28387be1', portrait: null },
  '帝国士兵': { actor: 'berkel-soldier-48d3f50d', portrait: null },
  '帝国骑士': { actor: 'story-berkel-dispatch-soldier-1dce097c', portrait: null },
  '帝国百夫长': { actor: 'story-heket-forces-captain-70b1d33a', portrait: null },
  '帝国逃兵': { actor: 'enemy-brutal-deserter-1', portrait: null },
  '审问院护卫': { actor: 'story-inquisitor-s-legionnaire-ae03d69a', portrait: null },
  '审问院暗哨': { actor: 'story-chasers-scout-captain-0a9dd359', portrait: null },
  '审问院看守': { actor: 'story-inquisitor-s-legionnaire-08371657', portrait: null },
  '审问院祭司': { actor: 'story-holy-priest-0d7bab2e', portrait: null },
  '审问院精锐亲卫': { actor: 'story-heresy-leader-9af7359d', portrait: null },
  '受侵蚀的审问官': { actor: 'story-heresy-leader-d5dbb9bf', portrait: null },
  '牢区看守': { actor: 'story-guard-zone-5f102cfd', portrait: null },
  '黑暗教团暗哨': { actor: 'story-shadow-soldier-c3eb793a', portrait: null },
  '失控的魔族哨兵': { actor: 'enemy-lunatic-djinn-1', portrait: null },
  '先王护卫残影': { actor: 'enemy-elven-kings-guard-1', portrait: null },
  '古代圣坛守卫': { actor: 'enemy-sanctuary-guardian-1', portrait: null },
  '失控的封印守卫': { actor: 'enemy-seal-protector-1', portrait: null },
  '骨之兽人亲卫': { actor: 'bone-orc-guard-315', portrait: null },
  '骨之兽人先锋': { actor: 'enemy-bone-orc-guard-1', portrait: null },
  '骨之兽人斥候': { actor: 'enemy-night-hunters-scout-1', portrait: null },
  '骨之兽人精锐': { actor: 'story-bone-orc-guard-21817694', portrait: null },
  '魔族老人': { actor: 'story-old-man-a0644a4e', portrait: null },
  '帝国市民': { actor: 'man-0e5eefd0', portrait: null },
  '新村村民': { actor: 'village-man-389', portrait: null },
  '年轻旅人': { actor: 'story-man-c9a1f606', portrait: null },
  '过路商人': { actor: 'merchandise-dealer-b09d9585', portrait: null },
  '商路信使': { actor: 'story-hunter-a227ec65', portrait: null },
  '黑市打手': { actor: 'story-blackhood-thieves-83a5ef6e', portrait: null },
};

export const SEQUEL_ENCOUNTER_POOLS: Readonly<Record<string, EncounterTemplate>> = {
  'ch1-snowfield-patrol': {
    kind: 'mob',
    entries: [
      { enemyId: 'enemy-chasers-soldier-2', count: 2 },
      { enemyId: 'enemy-greedy-chaser-1', count: 1 },
    ],
  },
  'ch1-snow-village-defense': {
    kind: 'elite',
    entries: [
      { enemyId: 'enemy-chasers-elite-soldier-1', count: 2 },
      { enemyId: 'enemy-chasers-elite-archer-1', count: 2 },
    ],
  },
  'ch1-purification-cave': {
    kind: 'elite',
    entries: [
      { enemyId: 'enemy-spring-protector-minotaur-1', count: 1, boss: true },
      { enemyId: 'enemy-starved-wolf-1', count: 2 },
    ],
  },
  'ch1-forest-sparring': {
    kind: 'boss',
    entries: [{ enemyId: 'enemy-senior-elf-1', count: 1, boss: true }],
  },
  'ch1-cornette-duel': {
    kind: 'boss',
    entries: [{ enemyId: 'enemy-lunatic-chasers-captain-1', count: 1, boss: true }],
  },
  'ch1-frontier-outpost': {
    kind: 'mob',
    entries: [
      { enemyId: 'enemy-chasers-elite-soldier-1', count: 2 },
      { enemyId: 'enemy-royal-family-s-knight-1', count: 1 },
    ],
  },
  'ch2-capital-sewer': {
    kind: 'mob',
    entries: [
      { enemyId: 'enemy-shadow-soldier-1', count: 2 },
      { enemyId: 'enemy-dark-knight-2', count: 1 },
    ],
  },
  'ch2-deserters': {
    kind: 'mob',
    entries: [{ enemyId: 'enemy-brutal-deserter-1', count: 3 }],
  },
  'ch2-lab-aberrations': {
    kind: 'elite',
    entries: [
      { enemyId: 'enemy-incomplete-flagellum-1', count: 2 },
      { enemyId: 'enemy-shadow-elite-knight-1', count: 2 },
    ],
  },
  'ch2-prison-breakout': {
    kind: 'elite',
    entries: [
      { enemyId: 'enemy-lunatic-berkel-soldier-1', count: 2 },
      { enemyId: 'enemy-lunatic-berkel-archer-1', count: 2 },
    ],
  },
  'ch2-half-dragon-intercept': {
    kind: 'boss',
    entries: [
      { enemyId: 'enemy-alexander-1', count: 1, boss: true },
      { enemyId: 'enemy-royal-family-s-knight-1', count: 2 },
    ],
  },
  'ch2-plaza-eve-sentries': {
    kind: 'mob',
    entries: [
      { enemyId: 'enemy-royal-family-s-knight-1', count: 1 },
      { enemyId: 'enemy-lunatic-berkel-soldier-1', count: 1 },
      { enemyId: 'enemy-lunatic-berkel-archer-1', count: 1 },
    ],
  },
  'ch2-plaza-vanguard': {
    kind: 'elite',
    entries: [
      { enemyId: 'enemy-yuhar-s-pet-1', count: 2 },
      { enemyId: 'enemy-yuhar-s-pet-2', count: 1 },
      { enemyId: 'enemy-shadow-elite-knight-1', count: 1 },
    ],
  },
  'ch2-dragon-alexander-boss': {
    kind: 'boss',
    entries: [
      { enemyId: 'enemy-dragon-alexander-1', count: 1, boss: true },
      { enemyId: 'enemy-yuhar-s-pet-2', count: 2 },
    ],
  },
  'ch2-side-orc-skirmish': {
    kind: 'mob',
    entries: [
      { enemyId: 'enemy-bone-orc-warrior-ghoul-1', count: 2 },
      { enemyId: 'enemy-bone-orc-sorcerer-spirit-1', count: 1 },
    ],
  },
  'ch2-side-fort-assault': {
    kind: 'elite',
    entries: [
      { enemyId: 'enemy-bone-orc-warrior-ghoul-1', count: 2 },
      { enemyId: 'enemy-bone-orc-sorcerer-spirit-1', count: 2 },
    ],
  },
  'ch2-side-zahad-boss': {
    kind: 'boss',
    entries: [
      { enemyId: 'enemy-zahad-kuruhatt-s-spirit-1', count: 1, boss: true },
      { enemyId: 'enemy-bone-orc-warrior-ghoul-1', count: 2 },
    ],
  },
  'ch3-mist-and-dwarf-defense': {
    kind: 'mob',
    entries: [
      { enemyId: 'enemy-drow-warrior-ghoul-1', count: 2 },
      { enemyId: 'enemy-drow-sorcerer-spirit-1', count: 1 },
    ],
  },
  'ch3-shard-1-altar-boss': {
    kind: 'boss',
    entries: [
      { enemyId: 'enemy-sanctuary-guardian-1', count: 1, boss: true },
      { enemyId: 'enemy-mithril-guardian-1', count: 2 },
    ],
  },
  'ch3-shard-2-elven-kings-boss': {
    kind: 'boss',
    entries: [
      { enemyId: 'enemy-elven-kings-soul-1', count: 1, boss: true },
      { enemyId: 'enemy-elven-kings-guard-1', count: 2 },
    ],
  },
  'ch3-exile-expedition': {
    kind: 'elite',
    entries: [
      { enemyId: 'enemy-dark-warrior-1', count: 2 },
      { enemyId: 'enemy-dark-priest-1', count: 2 },
    ],
  },
  'ch3-shard-3-seal-boss': {
    kind: 'boss',
    entries: [
      { enemyId: 'enemy-lunatic-golem-1', count: 1, boss: true },
      { enemyId: 'enemy-uncontrollable-guardian-1', count: 1 },
    ],
  },
  'ch3-ice-village-lab': {
    kind: 'elite',
    entries: [
      { enemyId: 'enemy-snowfield-protector-1', count: 2 },
      { enemyId: 'enemy-dark-death-taker-1', count: 2 },
    ],
  },
  'ch3-goshak-boss': {
    kind: 'boss',
    entries: [{ enemyId: 'enemy-raging-minotaur-1', count: 1, boss: true }],
  },
  'ch3-sahir-boss': {
    kind: 'boss',
    entries: [
      { enemyId: 'enemy-demon-lord-1', count: 1, boss: true },
      { enemyId: 'enemy-dark-priest-1', count: 2 },
    ],
  },
  'ch3-belondo-boss': {
    kind: 'boss',
    entries: [
      { enemyId: 'enemy-dark-forces-of-evil-1', count: 1, boss: true },
      { enemyId: 'enemy-dark-warrior-1', count: 2 },
    ],
  },
  'ch4-siege-vanguard': {
    kind: 'elite',
    entries: [
      { enemyId: 'enemy-remains-of-a-forgotten-soldier-1', count: 2 },
      { enemyId: 'enemy-book-of-evil-darkness-1', count: 2 },
    ],
  },
  'ch4-burning-capital': {
    kind: 'elite',
    entries: [
      { enemyId: 'enemy-evil-spirit-of-abyss-1', count: 1, boss: true },
      { enemyId: 'enemy-deceased-remains-1', count: 2 },
      { enemyId: 'enemy-lost-ghost-1', count: 1 },
    ],
  },
  'ch4-yohalo-phase-1': {
    kind: 'boss',
    entries: [
      { enemyId: 'enemy-demon-lord-1', count: 1, boss: true },
      { enemyId: 'enemy-evil-spirit-of-abyss-1', count: 2 },
    ],
  },
  'ch4-yohalo-phase-2': {
    kind: 'boss',
    entries: [
      { enemyId: 'enemy-shadow-of-darkness-1', count: 1, boss: true },
      { enemyId: 'enemy-book-of-evil-darkness-1', count: 2 },
    ],
  },
  'ch4-void-corridor': {
    kind: 'elite',
    entries: [
      { enemyId: 'enemy-evil-spirit-of-abyss-1', count: 2 },
      { enemyId: 'enemy-doppelganger-1', count: 1, boss: true },
    ],
  },
  'ch4-final-showdown': {
    kind: 'boss',
    entries: [
      { enemyId: 'enemy-shadow-of-darkness-1', count: 1, boss: true },
      { enemyId: 'enemy-evil-spirit-of-abyss-1', count: 2 },
    ],
  },
};

export const QUEST_ORDER_POOL_KEY: Readonly<Record<number, string>> = {
  1: 'ch1-snowfield-patrol',
  3: 'ch1-snow-village-defense',
  5: 'ch1-purification-cave',
  6: 'ch1-forest-sparring',
  8: 'ch1-cornette-duel',
  10: 'ch1-frontier-outpost',
  11: 'ch1-frontier-outpost',
  15: 'ch2-capital-sewer',
  16: 'ch2-deserters',
  17: 'ch2-deserters',
  19: 'ch2-lab-aberrations',
  20: 'ch2-lab-aberrations',
  23: 'ch2-prison-breakout',
  24: 'ch2-half-dragon-intercept',
  27: 'ch2-plaza-eve-sentries',
  28: 'ch2-plaza-vanguard',
  29: 'ch2-plaza-vanguard',
  30: 'ch2-dragon-alexander-boss',
  33: 'ch2-side-orc-skirmish',
  34: 'ch2-side-orc-skirmish',
  35: 'ch2-side-fort-assault',
  36: 'ch2-side-fort-assault',
  37: 'ch2-side-zahad-boss',
  41: 'ch3-mist-and-dwarf-defense',
  42: 'ch3-mist-and-dwarf-defense',
  43: 'ch3-shard-1-altar-boss',
  45: 'ch3-shard-2-elven-kings-boss',
  47: 'ch3-exile-expedition',
  48: 'ch3-shard-3-seal-boss',
  49: 'ch3-mist-and-dwarf-defense',
  51: 'ch3-ice-village-lab',
  52: 'ch3-ice-village-lab',
  53: 'ch3-goshak-boss',
  54: 'ch3-sahir-boss',
  56: 'ch3-belondo-boss',
  59: 'ch4-siege-vanguard',
  62: 'ch4-siege-vanguard',
  63: 'ch4-burning-capital',
  65: 'ch4-yohalo-phase-1',
  66: 'ch4-yohalo-phase-2',
  68: 'ch4-void-corridor',
  70: 'ch4-final-showdown',
};

export const SEQUEL_COMBAT_QUEST_ORDERS: ReadonlySet<number> = new Set(
  Object.keys(QUEST_ORDER_POOL_KEY).map(Number),
);

export const MILESTONE_CLASS_REWARDS: Readonly<Record<MilestoneTier, Readonly<Record<string, string>>>> = {
  1: {
    'dark-knight': 'soul-river',
    assassin: 'colossus-nails',
    warlock: 'staff-of-anubis',
    priest: 'prophet-s-staff',
    ranger: 'wind-conqueror-s-bow',
    warrior: 'mjollnir',
    lancer: 'sky-piercer-spear',
  },
  2: {
    'dark-knight': 'mortal-slayer',
    assassin: 'blood-raven',
    warlock: 'desolator',
    priest: 'holy-tablet',
    ranger: 'bone-stinger',
    warrior: 'destruction-scepter',
    lancer: 'abyss-dragon-spear',
  },
  3: {
    'dark-knight': 'chaos-armor',
    assassin: 'elven-leather',
    warlock: 'twilight-suit',
    priest: 'twilight-suit',
    ranger: 'elven-leather',
    warrior: 'chaos-armor',
    lancer: 'chaos-armor',
  },
  4: {
    'dark-knight': 'obsidian-laser',
    assassin: 'blood-drinker',
    warlock: 'destructive-totem',
    priest: 'mind-crier',
    ranger: 'sharpshooter',
    warrior: 'emperor-s-sword',
    lancer: 'sovereign-dragon-spear',
  },
};
