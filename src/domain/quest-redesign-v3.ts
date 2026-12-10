export type QuestRedesignMethod =
  | 'dialogue'
  | 'investigation'
  | 'trade'
  | 'puzzle'
  | 'standoff'
  | 'stealth'
  | 'escort'
  | 'ritual';

/**
 * 主线刷子任务改造清单。内容、存档迁移和测试共用这一张表：
 * - 内容必须使用这里列出的新目标 ID；
 * - v2→v3 迁移按 oldGoals/newGoals 重置旧档；
 * - 测试据此检查没有击杀/收集目标、八种方式都有覆盖、对话任务不再有目标。
 */
export interface QuestRedesignV3 {
  readonly quest: string;
  readonly method: QuestRedesignMethod;
  readonly oldGoals: readonly string[];
  readonly newGoals: readonly string[];
  /** 只被这个任务引用、改造后不再使用的任务物品；共享物品不要列进来。 */
  readonly obsoleteItems: readonly string[];
  /** 为 true 时任务靠 completeScript 的剧情对白完成，goals 必须为空。 */
  readonly dialogueOnly?: boolean;
}

export const QUEST_REDESIGN_V3: readonly QuestRedesignV3[] = [
  {
    quest: 'quest-214',
    method: 'investigation',
    oldGoals: ['objective'],
    newGoals: ['clue-1', 'clue-2'],
    obsoleteItems: ['prescription'],
  },
  {
    quest: 'quest-215',
    method: 'investigation',
    oldGoals: ['objective', 'objective-1', 'objective-2'],
    newGoals: ['trace-1', 'trace-2', 'trace-3'],
    obsoleteItems: ['swamp-plant-roots', 'swamp-snake-s-poison', 'damp-slime-jelly'],
  },
  {
    quest: 'quest-216',
    method: 'standoff',
    oldGoals: ['objective'],
    newGoals: ['queen'],
    obsoleteItems: ['oogle-queen-s-charm-pouch'],
  },
  {
    quest: 'quest-49',
    method: 'puzzle',
    oldGoals: ['objective', 'objective-1'],
    newGoals: ['part-1', 'part-2', 'part-3'],
    obsoleteItems: ['lumps-of-zinc', 'lumps-of-copper'],
  },
  {
    quest: 'quest-102',
    method: 'dialogue',
    oldGoals: ['objective', 'objective-1', 'objective-2'],
    newGoals: [],
    obsoleteItems: ['black-giant-maggot-eggs', 'phantom-soul-stone', 'contaminated-cactus'],
    dialogueOnly: true,
  },
  {
    quest: 'quest-109',
    method: 'ritual',
    oldGoals: ['objective', 'objective-1', 'objective-2'],
    newGoals: ['rite-1', 'rite-2', 'rite-3'],
    obsoleteItems: ['red-serpent-s-tongue', 'black-wolf-s-heart', 'red-herbs'],
  },
  {
    quest: 'quest-105',
    method: 'escort',
    oldGoals: ['objective', 'objective-1'],
    newGoals: ['escort-1', 'escort-2', 'escort-3'],
    obsoleteItems: [],
  },
  {
    quest: 'quest-76',
    method: 'stealth',
    oldGoals: ['objective'],
    newGoals: ['trace-1', 'trace-2', 'trace-3'],
    obsoleteItems: ['ben-s-goods'],
  },
  {
    quest: 'quest-77',
    method: 'standoff',
    oldGoals: ['objective'],
    newGoals: ['standoff'],
    obsoleteItems: [],
  },
  {
    quest: 'quest-39',
    method: 'stealth',
    oldGoals: ['objective'],
    newGoals: ['gate-1', 'gate-2', 'gate-3'],
    obsoleteItems: [],
  },
  {
    quest: 'quest-183',
    method: 'dialogue',
    oldGoals: ['objective'],
    newGoals: [],
    obsoleteItems: ['raspberries'],
    dialogueOnly: true,
  },
  {
    quest: 'quest-188',
    method: 'stealth',
    oldGoals: ['objective'],
    newGoals: ['clue-1', 'clue-2', 'clue-3'],
    obsoleteItems: [],
  },
  {
    quest: 'quest-196',
    method: 'puzzle',
    oldGoals: ['objective'],
    newGoals: ['path-1', 'path-2', 'path-3'],
    obsoleteItems: [],
  },
  {
    quest: 'quest-224',
    method: 'standoff',
    oldGoals: ['objective', 'objective-1', 'objective-2'],
    newGoals: ['standoff'],
    obsoleteItems: [],
  },
  {
    quest: 'quest-237',
    method: 'investigation',
    oldGoals: ['objective'],
    newGoals: ['cache-1', 'cache-2', 'cache-3'],
    obsoleteItems: ['seeds'],
  },
  {
    quest: 'quest-192',
    method: 'puzzle',
    oldGoals: ['objective'],
    newGoals: ['anchor-1', 'anchor-2', 'anchor-3'],
    obsoleteItems: [],
  },
  {
    quest: 'quest-197',
    method: 'trade',
    oldGoals: ['objective', 'objective-1', 'objective-2'],
    newGoals: ['trade'],
    obsoleteItems: ['blue-bushspider-s-fangs', 'supplejack-roots'],
  },
  {
    quest: 'quest-243',
    method: 'dialogue',
    oldGoals: ['objective', 'objective-1'],
    newGoals: [],
    obsoleteItems: ['invisible-wingslime-crystal', 'snowy-snakefangs'],
    dialogueOnly: true,
  },
  {
    quest: 'quest-307',
    method: 'escort',
    oldGoals: ['objective', 'objective-1'],
    newGoals: ['survival-1', 'survival-2', 'survival-3'],
    obsoleteItems: ['fire-crystal', 'wolfskin'],
  },
  {
    quest: 'quest-314',
    method: 'dialogue',
    oldGoals: ['objective'],
    newGoals: [],
    obsoleteItems: ['bear-meat'],
    dialogueOnly: true,
  },
  {
    quest: 'quest-317',
    method: 'puzzle',
    oldGoals: ['objective'],
    newGoals: ['part-1', 'part-2', 'part-3'],
    obsoleteItems: ['thick-wood'],
  },
  {
    quest: 'quest-274',
    method: 'puzzle',
    oldGoals: ['objective', 'objective-1'],
    newGoals: ['charge-1', 'charge-2', 'charge-3'],
    obsoleteItems: ['powder', 'firecracker'],
  },
  {
    quest: 'quest-238',
    method: 'ritual',
    oldGoals: ['objective'],
    newGoals: ['rite-1', 'rite-2', 'rite-3'],
    obsoleteItems: ['eternal-crystal'],
  },
  {
    quest: 'quest-246',
    method: 'dialogue',
    oldGoals: ['objective'],
    newGoals: [],
    obsoleteItems: ['ice-elemental-crystal'],
    dialogueOnly: true,
  },
  {
    quest: 'quest-249',
    method: 'dialogue',
    oldGoals: ['objective'],
    newGoals: [],
    obsoleteItems: ['wheat'],
    dialogueOnly: true,
  },
  {
    quest: 'quest-58',
    method: 'puzzle',
    oldGoals: ['objective'],
    newGoals: ['decoy-1', 'decoy-2', 'decoy-3'],
    obsoleteItems: ['poisonous-cactus-oil'],
  },
];
