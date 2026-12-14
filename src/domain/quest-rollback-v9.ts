/**
 * v8 → v9 存档迁移：回滚 51 个任务改造（26 个主线刷子改造 + 25 个支线重制）至原版目标与剧情。
 * 独立放在领域子模块内，供 `saveMigrationV8ToV9` 调用，保持幂等且不修改输入记录。
 */

type JsonObject = Record<string, unknown>;

const isObject = (value: unknown): value is JsonObject =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

interface GoalSpec {
  readonly id: string;
  readonly quantity: number;
  readonly item?: string;
  readonly enemy?: string;
}

interface EncounterRecoverySpec {
  readonly eventId: string;
  readonly encounterId: string;
  readonly completionEventId: string;
}

interface QuestRollbackSpec {
  readonly quest: string;
  readonly goals: readonly GoalSpec[];
  readonly encounterRecovery?: EncounterRecoverySpec;
}

const QUEST_ROLLBACK_SPECS_V9: readonly QuestRollbackSpec[] = [
  // 5 个目标改变的支线任务
  { quest: 'quest-476', goals: [{ id: 'objective', quantity: 5, item: 'roderick-s-gold' }] },
  { quest: 'quest-232', goals: [{ id: 'objective', quantity: 4, item: 'forest-spider-s-sting' }] },
  { quest: 'quest-223', goals: [{ id: 'objective', quantity: 1, item: 'hunter-s-possessions' }] },
  {
    quest: 'quest-170',
    goals: [
      { id: 'objective', quantity: 5, enemy: 'enemy-berkelan-church-priest-1' },
      { id: 'objective-1', quantity: 5, enemy: 'enemy-berkel-soldier-9' },
    ],
  },
  { quest: 'quest-225', goals: [{ id: 'objective', quantity: 10, item: 'vendor-s-goods' }] },

  // 26 个目标改变的主线任务（回滚 QUEST_REDESIGN_V3）
  { quest: 'quest-214', goals: [{ id: 'objective', quantity: 1, item: 'prescription' }] },
  {
    quest: 'quest-215',
    goals: [
      { id: 'objective', quantity: 7, item: 'swamp-plant-roots' },
      { id: 'objective-1', quantity: 7, item: 'swamp-snake-s-poison' },
      { id: 'objective-2', quantity: 7, item: 'damp-slime-jelly' },
    ],
  },
  { quest: 'quest-216', goals: [{ id: 'objective', quantity: 1, item: 'oogle-queen-s-charm-pouch' }] },
  {
    quest: 'quest-49',
    goals: [
      { id: 'objective', quantity: 10, item: 'lumps-of-zinc' },
      { id: 'objective-1', quantity: 5, item: 'lumps-of-copper' },
    ],
  },
  {
    quest: 'quest-102',
    goals: [
      { id: 'objective', quantity: 10, item: 'black-giant-maggot-eggs' },
      { id: 'objective-1', quantity: 10, item: 'phantom-soul-stone' },
      { id: 'objective-2', quantity: 10, item: 'contaminated-cactus' },
    ],
  },
  {
    quest: 'quest-109',
    goals: [
      { id: 'objective', quantity: 10, item: 'red-serpent-s-tongue' },
      { id: 'objective-1', quantity: 5, item: 'black-wolf-s-heart' },
      { id: 'objective-2', quantity: 7, item: 'red-herbs' },
    ],
  },
  {
    quest: 'quest-105',
    goals: [
      { id: 'objective', quantity: 10, enemy: 'enemy-black-skeleton-1' },
      { id: 'objective-1', quantity: 1, enemy: 'enemy-boss-skeleton-1' },
    ],
  },
  { quest: 'quest-76', goals: [{ id: 'objective', quantity: 10, item: 'ben-s-goods' }] },
  { quest: 'quest-77', goals: [{ id: 'objective', quantity: 12, enemy: 'enemy-delos-swamp-snake-1' }] },
  { quest: 'quest-39', goals: [{ id: 'objective', quantity: 8, enemy: 'enemy-arnen-sentinel-1' }] },
  { quest: 'quest-183', goals: [{ id: 'objective', quantity: 10, item: 'raspberries' }] },
  { quest: 'quest-188', goals: [{ id: 'objective', quantity: 10, enemy: 'enemy-blackhood-thieves-2' }] },
  { quest: 'quest-196', goals: [{ id: 'objective', quantity: 10, enemy: 'enemy-arnen-s-poisonous-scorpion-1' }] },
  {
    quest: 'quest-224',
    goals: [
      { id: 'objective', quantity: 1, enemy: 'enemy-chasers-adjutant-1' },
      { id: 'objective-1', quantity: 1, enemy: 'enemy-tindalrose-1' },
      { id: 'objective-2', quantity: 4, enemy: 'enemy-chasers-elite-crew-member-1' },
    ],
    encounterRecovery: {
      eventId: 'event-264',
      encounterId: 'event-264-battle',
      completionEventId: 'event-198',
    },
  },
  { quest: 'quest-237', goals: [{ id: 'objective', quantity: 12, item: 'seeds' }] },
  {
    quest: 'quest-192',
    goals: [{ id: 'objective', quantity: 5, enemy: 'enemy-summoned-elementals-1' }],
    encounterRecovery: {
      eventId: 'event-222',
      encounterId: 'event-222-battle',
      completionEventId: 'event-223',
    },
  },
  {
    quest: 'quest-197',
    goals: [
      { id: 'objective', quantity: 1, item: 'pure-water' },
      { id: 'objective-1', quantity: 10, item: 'blue-bushspider-s-fangs' },
      { id: 'objective-2', quantity: 5, item: 'supplejack-roots' },
    ],
  },
  {
    quest: 'quest-243',
    goals: [
      { id: 'objective', quantity: 10, item: 'invisible-wingslime-crystal' },
      { id: 'objective-1', quantity: 5, item: 'snowy-snakefangs' },
    ],
  },
  {
    quest: 'quest-307',
    goals: [
      { id: 'objective', quantity: 10, item: 'fire-crystal' },
      { id: 'objective-1', quantity: 10, item: 'wolfskin' },
    ],
  },
  { quest: 'quest-314', goals: [{ id: 'objective', quantity: 10, item: 'bear-meat' }] },
  { quest: 'quest-317', goals: [{ id: 'objective', quantity: 10, item: 'thick-wood' }] },
  {
    quest: 'quest-274',
    goals: [
      { id: 'objective', quantity: 10, item: 'powder' },
      { id: 'objective-1', quantity: 5, item: 'firecracker' },
    ],
  },
  { quest: 'quest-238', goals: [{ id: 'objective', quantity: 10, item: 'eternal-crystal' }] },
  { quest: 'quest-246', goals: [{ id: 'objective', quantity: 10, item: 'ice-elemental-crystal' }] },
  { quest: 'quest-249', goals: [{ id: 'objective', quantity: 12, item: 'wheat' }] },
  { quest: 'quest-58', goals: [{ id: 'objective', quantity: 10, item: 'poisonous-cactus-oil' }] },
];

const QUEST_ROLLBACK_BY_ID = new Map(QUEST_ROLLBACK_SPECS_V9.map(spec => [spec.quest, spec]));

export const RETIRED_EVENTS_V9: ReadonlySet<string> = new Set([
  'event-quest-42-field-complete', 'event-quest-226-burial', 'event-quest-477-field-complete',
  'event-quest-65-beehive', 'event-quest-74-clue-pickaxe', 'event-quest-74-clue-log', 'event-quest-74-relic-hat',
  'event-quest-87-schmitt-standoff', 'event-quest-360-ancient-desk', 'event-quest-232-depot-truth',
  'event-quest-214-medicine-bag', 'event-quest-214-wound',
  'event-quest-215-roots', 'event-quest-215-snake-trace', 'event-quest-215-slime-trace',
  'event-quest-237-cache-1', 'event-quest-237-cache-2', 'event-quest-237-cache-3', 'event-quest-197-trade',
  'event-quest-109-rite-1', 'event-quest-109-rite-2', 'event-quest-109-rite-3',
  'event-quest-238-rite-1', 'event-quest-238-rite-2', 'event-quest-238-rite-3',
  'event-q49-lift-gear', 'event-q49-copper-wire', 'event-q49-start-switch',
  'event-q58-cactus', 'event-q58-oil', 'event-q58-ignition',
  'event-q192-fire-anchor', 'event-q192-water-anchor', 'event-q192-earth-anchor',
  'event-q196-foothold-1', 'event-q196-foothold-2', 'event-q196-foothold-3',
  'event-q274-charge-campfire', 'event-q274-charge-woodpile', 'event-q274-charge-barricade',
  'event-q317-bridge-wood', 'event-q317-bridge-plank', 'event-q317-bridge-rope',
  'event-q39-gate-1', 'event-q39-gate-2', 'event-q39-gate-3',
  'event-q76-trace-1', 'event-q76-trace-2', 'event-q76-trace-3',
  'event-q188-clue-1', 'event-q188-clue-2', 'event-q188-clue-3',
  'event-q105-escort-1', 'event-q105-escort-2', 'event-q105-escort-3',
  'event-q307-survival-1', 'event-q307-survival-2', 'event-q307-survival-3',
  'event-quest-216-pouch-fallback', 'event-q216-oogle-queen', 'event-q224-chasers-adjutant',
]);

const RETIRED_SCRIPT_NODES_V9: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ['complete:quest-102', new Set(['case-substitute', 'case-advance', 'case-recipe'])],
  ['complete:quest-170', new Set(['intro', 'choice', 'bring', 'spare', 'lie'])],
  ['complete:quest-183', new Set(['case-promise', 'case-snack', 'case-later'])],
  ['complete:quest-223', new Set(['intro', 'choice', 'truth', 'lie', 'silent'])],
  ['complete:quest-225', new Set(['intro', 'choice', 'expose', 'play-along', 'shakedown'])],
  ['complete:quest-233', new Set(['intro', 'choice', 'expose', 'expose-strong', 'expose-weak', 'cover', 'divert'])],
  ['complete:quest-243', new Set(['case-stabilize', 'case-better-medicine', 'case-both'])],
  ['complete:quest-246', new Set(['case-cake-first', 'case-bet', 'case-bargain'])],
  ['complete:quest-249', new Set(['case-expose', 'case-deal', 'case-demand'])],
  ['complete:quest-277', new Set(['intro', 'choice', 'confront', 'comfort', 'conceal'])],
  ['complete:quest-314', new Set(['case-stay', 'case-guard', 'case-ask'])],
  [
    'complete:quest-93',
    new Set([
      'intro', 'settle-exchange', 'reward-popup-exchange', 'check-ransom', 'ransom-short',
      'ransom-settle-93', 'ransom-popup-93', 'check-force', 'force-ambush', 'force-won',
      'force-after-cleared', 'force-popup-93', 'force-lost', 'skip-94-check', 'skip-94-settle',
      'skip-94-popup', 'link-95', 'accept-95', 'popup-95',
    ]),
  ],
  ['complete:quest-230', new Set(['intro', 'checked', 'sealed'])],
  ['complete:quest-71', new Set(['intro', 'truth', 'conceal'])],
  ['complete:quest-131', new Set(['intro', 'discreet', 'loud'])],
  ['complete:quest-89', new Set(['intro', 'taste', 'pack'])],
  ['complete:quest-169', new Set(['intro', 'confront', 'hush'])],
  ['complete:quest-483', new Set(['intro', 'taste', 'decline'])],
  ['complete:quest-65', new Set(['intro', 'full', 'donate'])],
  ['complete:quest-74', new Set(['check-diary', 'with-diary', 'standard'])],
  ['complete:quest-87', new Set(['intro', 'decline', 'salary'])],
  ['offer:quest-37', new Set(['intro', 'accept-hunt', 'check-potion', 'lack-potion', 'give-potion', 'complete-popup'])],
  ['complete:quest-95', new Set(['check-ransom', 'check-force', 'dialogue-ransom', 'dialogue-force', 'dialogue-exchange'])],
  ['complete:quest-476', new Set(['intro', 'settle-standard', 'settle-tease'])],
  ['offer:quest-478', new Set(['intro'])],
  ['complete:quest-478', new Set(['intro', 'settle-hilt', 'settle-salute'])],
  ['offer:quest-230', new Set(['choice', 'inspect', 'seal'])],
]);

export const RETIRED_PLACEMENTS_V9: ReadonlySet<string> = new Set([
  'q65-intact-beehive', 'q74-relic-pickaxe', 'q74-relic-log', 'q74-relic-hat',
  'q87-schmitt-standoff', 'q360-ancient-desk', 'q232-empty-crate', 'q232-forged-tag', 'q232-ledger',
  'q223-satchel', 'q223-cage', 'q225-stolen-crate', 'q225-price-ledger',
  'q214-medicine-bag', 'q214-wound', 'q215-roots', 'q215-snake-trace', 'q215-slime-trace',
  'q237-cache-1', 'q237-cache-2', 'q237-cache-3', 'q197-trade',
  'q109-rite-1', 'q109-rite-2', 'q109-rite-3', 'q238-rite-1', 'q238-rite-2', 'q238-rite-3',
  'q49-lift-gear', 'q49-copper-wire', 'q49-start-switch', 'q58-cactus', 'q58-oil', 'q58-ignition',
  'q192-fire-anchor', 'q192-water-anchor', 'q192-earth-anchor',
  'q196-foothold-1', 'q196-foothold-2', 'q196-foothold-3',
  'q274-charge-campfire', 'q274-charge-woodpile', 'q274-charge-barricade',
  'q317-bridge-wood', 'q317-bridge-plank', 'q317-bridge-rope',
  'q39-gate-1', 'q39-gate-2', 'q39-gate-3', 'q76-trace-1', 'q76-trace-2', 'q76-trace-3',
  'q188-clue-1', 'q188-clue-2', 'q188-clue-3', 'q105-escort-1', 'q105-escort-2', 'q105-escort-3',
  'q307-survival-1', 'q307-survival-2', 'q307-survival-3', 'q216-oogle-queen', 'q224-chasers-adjutant',
]);

export const RETIRED_ENCOUNTERS_V9: ReadonlySet<string> = new Set([
  'q65-wasp-ambush', 'q87-schmitt-duel', 'q360-book-trap', 'q93-mansion-guards',
]);

export const RETIRED_FLAGS_V9: ReadonlySet<string> = new Set([
  'quest-71-told-truth', 'q65-wasp-cleared', 'q74-clue-pickaxe', 'q74-clue-log', 'q87-got-intel',
  'q87-schmitt-defeated', 'q87-schmitt-fighting', 'q360-trap-cleared', 'q93-guards-cleared',
  'quest-230-checked-manifest', 'quest-230-sealed-manifest', 'quest-232-kept-ledger', 'quest-232-burned-ledger',
  'quest-233-exposed', 'quest-233-exposed-weak', 'quest-233-covered', 'quest-233-diverted',
  'quest-223-told-truth', 'quest-223-told-lie', 'quest-223-silent',
  'quest-277-confronted-wizard', 'quest-277-comforted-wizard', 'quest-277-concealed-wizard',
  'quest-170-brought-prisoners', 'quest-170-spared-soldier', 'quest-170-lied-about-death',
  'quest-225-exposed', 'quest-225-played-along', 'quest-225-shakedown',
  'q214-medicine-bag', 'q214-wound', 'q215-roots', 'q215-snake-trace', 'q215-slime-trace',
  'q237-cache-1', 'q237-cache-2', 'q237-cache-3', 'q197-trade',
  'q109-rite-1', 'q109-rite-2', 'q109-rite-3', 'q238-rite-1', 'q238-rite-2', 'q238-rite-3',
  'q49-lift-gear', 'q49-copper-wire', 'q49-start-switch', 'q58-cactus', 'q58-oil', 'q58-ignition',
  'q192-fire-anchor', 'q192-water-anchor', 'q192-earth-anchor',
  'q196-foothold-1', 'q196-foothold-2', 'q196-foothold-3',
  'q274-charge-campfire', 'q274-charge-woodpile', 'q274-charge-barricade',
  'q317-bridge-wood', 'q317-bridge-plank', 'q317-bridge-rope',
  'q39-gate-1', 'q39-gate-2', 'q39-gate-3', 'q76-trace-1', 'q76-trace-2', 'q76-trace-3',
  'q188-clue-1', 'q188-clue-2', 'q188-clue-3', 'q105-escort-1', 'q105-escort-2', 'q105-escort-3',
  'q307-survival-1', 'q307-survival-2', 'q307-survival-3', 'q216-queen', 'q224-standoff',
  'q102-substitute', 'q102-advance', 'q102-recipe', 'q183-promise', 'q183-snack', 'q183-later',
  'q243-stabilize', 'q243-better-medicine', 'q243-both', 'q246-cake-first', 'q246-bet', 'q246-bargain',
  'q249-expose', 'q249-deal', 'q249-demand', 'q314-stay', 'q314-guard', 'q314-ask',
]);

export const RETIRED_CHOICES_V9: ReadonlySet<string> = new Set([
  'quest-71-complete', 'quest-131-complete', 'quest-89-complete', 'quest-169-complete', 'quest-483-complete',
  'quest-226-burial', 'quest-65-beehive', 'quest-65-complete', 'quest-87-standoff', 'quest-87-complete',
  'quest-360-desk', 'q37-offer', 'q37-path', 'q93-offer', 'q93-method', 'q476-reply', 'q476-choice',
  'q478-reply', 'q478-choice', 'q230-manifest', 'q232-ledger', 'q233-ending', 'q223-truth', 'q277-confront',
  'q170-verdict', 'q225-deal', 'q102-approach', 'q183-response', 'q243-decision', 'q246-persuasion',
  'q249-confront', 'q314-fireside', 'q197-trade',
]);

const Q76_CHEST_KEY = 'delos-cave-9172c82a:q76-trace-2';
const RETIRED_PLACEMENT_HANDLES = new Set([...RETIRED_PLACEMENTS_V9].map(id => `entity:${id}`));

function isRunningStatus(status: unknown): boolean {
  return status === 'active' || status === 'ready';
}

function countBagItem(bag: unknown, itemId: string): number {
  if (!isObject(bag) || !Array.isArray(bag.instances)) return 0;
  let total = 0;
  for (const entry of bag.instances) {
    if (isObject(entry) && entry.item === itemId && typeof entry.quantity === 'number' && entry.quantity > 0) {
      total += entry.quantity;
    }
  }
  return total;
}

export function ensureQuestBagItem(bag: unknown, itemId: string, minQty: number): void {
  if (!isObject(bag) || !Array.isArray(bag.instances)) return;
  const current = countBagItem(bag, itemId);
  if (current >= minQty) return;
  const needed = minQty - current;
  for (const entry of bag.instances) {
    if (
      isObject(entry)
      && entry.item === itemId
      && !entry.locked
      && entry.lootLevel === undefined
      && entry.numbers === undefined
      && entry.enhancement === 0
      && Array.isArray(entry.gems)
      && entry.gems.length === 0
      && typeof entry.quantity === 'number'
    ) {
      entry.quantity += needed;
      return;
    }
  }
  if (!isObject(bag.pouches) || !Array.isArray(bag.pouches.quest) || !Array.isArray(bag.allCells)) return;
  const usedIds = new Set<string>();
  for (const entry of bag.instances) {
    if (isObject(entry) && typeof entry.id === 'string') usedIds.add(entry.id);
  }
  let serial = typeof bag.serial === 'number' && Number.isSafeInteger(bag.serial) && bag.serial >= 0
    ? bag.serial
    : 0;
  let id = '';
  do {
    serial += 1;
    id = `owned-${serial}`;
  } while (usedIds.has(id));
  bag.serial = serial;
  bag.instances.push({ id, item: itemId, quantity: needed, enhancement: 0, gems: [] });
  placeInSlot(bag.pouches.quest, id);
  placeInSlot(bag.allCells, id);
}

function placeInSlot(cells: unknown[], id: string): void {
  const emptyIndex = cells.findIndex(cell => cell === null || cell === undefined);
  if (emptyIndex >= 0) cells[emptyIndex] = id;
  else cells.push(id);
}

function matchesEncounterDef(encounter: JsonObject, targetDefId: string): boolean {
  if (encounter.definitionId === targetDefId) return true;
  if (encounter.id === targetDefId) return true;
  return typeof encounter.id === 'string' && encounter.id.endsWith(`:${targetDefId}`);
}

function findEncounterStatus(encounters: unknown, targetDefId: string): { status: string; encounter: JsonObject } | undefined {
  if (!Array.isArray(encounters)) return undefined;
  let wonMatch: { status: string; encounter: JsonObject } | undefined;
  for (const entry of encounters) {
    if (!isObject(entry) || !matchesEncounterDef(entry, targetDefId)) continue;
    if (entry.status === 'active') return { status: 'active', encounter: entry };
    if (entry.status === 'won') wonMatch = { status: 'won', encounter: entry };
  }
  return wonMatch;
}

function countDefeatedEncounterEnemies(
  sessionEnemies: unknown,
  encounter: JsonObject,
): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  if (!Array.isArray(sessionEnemies) || typeof encounter.id !== 'string' || !Array.isArray(encounter.spawns)) {
    return counts;
  }
  const spawnEnemyByKey = new Map<string, string>();
  for (const spawn of encounter.spawns) {
    if (isObject(spawn) && typeof spawn.id === 'string' && typeof spawn.enemyId === 'string') {
      spawnEnemyByKey.set(`${encounter.id}:${spawn.id}`, spawn.enemyId);
    }
  }
  for (const pair of sessionEnemies) {
    if (!Array.isArray(pair) || pair.length < 2 || typeof pair[0] !== 'string' || !isObject(pair[1])) continue;
    const enemyId = spawnEnemyByKey.get(pair[0]);
    if (!enemyId) continue;
    if (pair[1].deadUntil !== undefined && !pair[1].capture) {
      counts.set(enemyId, (counts.get(enemyId) ?? 0) + 1);
    }
  }
  return counts;
}

function hasActiveRunForEvent(runtime: JsonObject, eventId: string): boolean {
  if (!Array.isArray(runtime.runs)) return false;
  return runtime.runs.some(run => isObject(run) && run.eventId === eventId);
}

function enqueueReadyQuestOccurrence(runtime: JsonObject, questId: string): void {
  if (!Array.isArray(runtime.pendingOccurrences)) runtime.pendingOccurrences = [];
  const list = runtime.pendingOccurrences as unknown[];
  const occId = `migrate-v9:quest:${questId}`;
  const alreadyQueued = list.some(
    entry => isObject(entry) && isObject(entry.occurrence) && entry.occurrence.id === occId,
  );
  if (alreadyQueued) return;
  list.push({
    occurrence: { id: occId, source: 'quest', key: questId, sequence: 0 },
    nextEventIndex: 0,
  });
}

function isRetiredScriptNodeRef(ref: unknown): boolean {
  if (!isObject(ref) || typeof ref.script !== 'string') return false;
  if (RETIRED_EVENTS_V9.has(ref.script)) return true;
  if (typeof ref.node === 'string') {
    const retiredNodes = RETIRED_SCRIPT_NODES_V9.get(ref.script);
    if (retiredNodes?.has(ref.node)) return true;
  }
  return false;
}

function matchesRetiredEncounterId(id: unknown): boolean {
  if (typeof id !== 'string') return false;
  if (RETIRED_ENCOUNTERS_V9.has(id)) return true;
  for (const def of RETIRED_ENCOUNTERS_V9) {
    if (id.endsWith(`:${def}`)) return true;
  }
  return false;
}

function isRetiredRun(run: unknown): boolean {
  if (!isObject(run)) return false;
  if (typeof run.eventId === 'string' && RETIRED_EVENTS_V9.has(run.eventId)) return true;
  if (typeof run.script === 'string' && RETIRED_EVENTS_V9.has(run.script)) return true;
  if (isRetiredScriptNodeRef(run.cursor)) return true;
  if (Array.isArray(run.stack) && run.stack.some(isRetiredScriptNodeRef)) return true;
  if (isObject(run.waiting)) {
    if (matchesRetiredEncounterId(run.waiting.encounter)) return true;
    if (isObject(run.waiting.outcomes)) {
      for (const target of Object.values(run.waiting.outcomes)) {
        if (isRetiredScriptNodeRef(target)) return true;
      }
    }
  }
  return false;
}

function prunePlacementFromArray(list: unknown, idField: string, ids: ReadonlySet<string>): void {
  if (!Array.isArray(list)) return;
  const kept = list.filter(entry => !(isObject(entry) && typeof entry[idField] === 'string' && ids.has(entry[idField])));
  if (kept.length !== list.length) list.splice(0, list.length, ...kept);
}

function pruneRetiredSceneActors(actors: unknown): void {
  if (!Array.isArray(actors)) return;
  const kept = actors.filter(actor => {
    if (!isObject(actor)) return true;
    if (typeof actor.id === 'string' && RETIRED_PLACEMENT_HANDLES.has(actor.id)) return false;
    if (isObject(actor.ref) && actor.ref.source === 'world' && typeof actor.ref.entityId === 'string' && RETIRED_PLACEMENTS_V9.has(actor.ref.entityId)) {
      return false;
    }
    if (isObject(actor.placement) && typeof actor.placement.entityId === 'string' && RETIRED_PLACEMENTS_V9.has(actor.placement.entityId)) {
      return false;
    }
    return true;
  });
  if (kept.length !== actors.length) actors.splice(0, actors.length, ...kept);
}

function pruneRetiredScene(scene: unknown): void {
  if (!isObject(scene)) return;
  pruneRetiredSceneActors(scene.actors);
  if (isObject(scene.visit)) prunePlacementFromArray(scene.visit.generatedEntities, 'id', RETIRED_PLACEMENTS_V9);
}

function pruneRetiredStage(stage: unknown): void {
  if (!isObject(stage)) return;
  pruneRetiredScene(stage.scene);
  if (Array.isArray(stage.scenes)) {
    for (const scene of stage.scenes) pruneRetiredScene(scene);
  }
  const removedAliases = new Set<string>();
  if (Array.isArray(stage.bindings)) {
    const kept = stage.bindings.filter(pair => {
      if (!Array.isArray(pair) || pair.length < 2) return true;
      if (typeof pair[1] === 'string' && RETIRED_PLACEMENT_HANDLES.has(pair[1])) {
        if (typeof pair[0] === 'string') removedAliases.add(pair[0]);
        return false;
      }
      return true;
    });
    if (kept.length !== stage.bindings.length) stage.bindings.splice(0, stage.bindings.length, ...kept);
  }
  if (Array.isArray(stage.cast)) {
    if (removedAliases.size > 0) {
      const kept = stage.cast.filter(member => !(isObject(member) && typeof member.id === 'string' && removedAliases.has(member.id)));
      if (kept.length !== stage.cast.length) stage.cast.splice(0, stage.cast.length, ...kept);
    }
    for (const member of stage.cast) {
      if (isObject(member) && typeof member.worldEntityId === 'string' && RETIRED_PLACEMENTS_V9.has(member.worldEntityId)) {
        delete member.worldEntityId;
      }
    }
  }
}

function pruneRetiredEncounters(session: JsonObject, storyWorld: JsonObject, runtime: JsonObject | undefined, world: JsonObject | undefined): void {
  const removedIds = new Set<string>();
  if (Array.isArray(storyWorld.encounters)) {
    const kept: unknown[] = [];
    for (const enc of storyWorld.encounters) {
      if (isObject(enc) && [...RETIRED_ENCOUNTERS_V9].some(def => matchesEncounterDef(enc, def))) {
        if (typeof enc.id === 'string') removedIds.add(enc.id);
        continue;
      }
      kept.push(enc);
    }
    if (kept.length !== storyWorld.encounters.length) {
      storyWorld.encounters.splice(0, storyWorld.encounters.length, ...kept);
    }
  }
  if (removedIds.size === 0) return;

  if (runtime && Array.isArray(runtime.encounterResults)) {
    const kept = runtime.encounterResults.filter(
      entry => !(typeof entry === 'string' && [...removedIds].some(id => entry === id || entry.includes(`:${id}:`) || entry.startsWith(`${id}:`))),
    );
    if (kept.length !== runtime.encounterResults.length) {
      runtime.encounterResults.splice(0, runtime.encounterResults.length, ...kept);
    }
  }

  const startsWithRemoved = (key: string): boolean => {
    for (const id of removedIds) {
      if (key.startsWith(`${id}:`)) return true;
    }
    return false;
  };

  if (Array.isArray(session.enemies)) {
    const kept = session.enemies.filter(pair => !(Array.isArray(pair) && typeof pair[0] === 'string' && startsWithRemoved(pair[0])));
    if (kept.length !== session.enemies.length) session.enemies.splice(0, session.enemies.length, ...kept);
  }
  if (Array.isArray(storyWorld.entities)) {
    const kept = storyWorld.entities.filter(e => !(isObject(e) && typeof e.id === 'string' && startsWithRemoved(e.id)));
    if (kept.length !== storyWorld.entities.length) storyWorld.entities.splice(0, storyWorld.entities.length, ...kept);
  }
  if (world && isObject(world.scene)) {
    if (Array.isArray(world.scene.actors)) {
      const kept = world.scene.actors.filter(
        actor => !(isObject(actor) && isObject(actor.ref) && actor.ref.source === 'combat' && typeof actor.ref.enemyKey === 'string' && startsWithRemoved(actor.ref.enemyKey)),
      );
      if (kept.length !== world.scene.actors.length) world.scene.actors.splice(0, world.scene.actors.length, ...kept);
    }
    if (isObject(world.scene.visit) && isObject(world.scene.visit.roster) && Array.isArray(world.scene.visit.roster.enemies)) {
      const enemies = world.scene.visit.roster.enemies;
      const kept = enemies.filter(entry => !(isObject(entry) && typeof entry.key === 'string' && startsWithRemoved(entry.key)));
      if (kept.length !== enemies.length) enemies.splice(0, enemies.length, ...kept);
    }
  }
  if (world && isObject(world.world) && isObject(world.world.roster) && Array.isArray(world.world.roster.enemies)) {
    const hasStale = world.world.roster.enemies.some(
      entry => isObject(entry) && typeof entry.key === 'string' && startsWithRemoved(entry.key),
    );
    if (hasStale) delete world.world;
  }
}

function isRetiredPlacementTombstone(flag: string): boolean {
  if (!flag.startsWith('[')) return false;
  try {
    const parsed: unknown = JSON.parse(flag);
    if (!Array.isArray(parsed)) return false;
    if (parsed[0] === 'removed-entity' && typeof parsed[1] === 'string') return RETIRED_PLACEMENTS_V9.has(parsed[1]);
    if (parsed[0] === 'removed-placement' && typeof parsed[2] === 'string') return RETIRED_PLACEMENTS_V9.has(parsed[2]);
  } catch {
    return false;
  }
  return false;
}

function pruneRetiredFlagsAndChoices(storyWorld: JsonObject): void {
  if (Array.isArray(storyWorld.flags)) {
    const kept = storyWorld.flags.filter(
      entry => !(typeof entry === 'string' && (RETIRED_FLAGS_V9.has(entry) || isRetiredPlacementTombstone(entry))),
    );
    if (kept.length !== storyWorld.flags.length) storyWorld.flags.splice(0, storyWorld.flags.length, ...kept);
  }
  if (Array.isArray(storyWorld.choices)) {
    const kept = storyWorld.choices.filter(pair => !(Array.isArray(pair) && typeof pair[0] === 'string' && RETIRED_CHOICES_V9.has(pair[0])));
    if (kept.length !== storyWorld.choices.length) storyWorld.choices.splice(0, storyWorld.choices.length, ...kept);
  }
}

function pruneRetiredRuntime(runtime: JsonObject): void {
  if (Array.isArray(runtime.completedEvents)) {
    const kept = runtime.completedEvents.filter(id => !(typeof id === 'string' && RETIRED_EVENTS_V9.has(id)));
    if (kept.length !== runtime.completedEvents.length) {
      runtime.completedEvents.splice(0, runtime.completedEvents.length, ...kept);
    }
  }
  if (Array.isArray(runtime.handledOccurrences)) {
    const kept = runtime.handledOccurrences.filter(
      pair => !(Array.isArray(pair) && typeof pair[0] === 'string' && RETIRED_EVENTS_V9.has(pair[0])),
    );
    if (kept.length !== runtime.handledOccurrences.length) {
      runtime.handledOccurrences.splice(0, runtime.handledOccurrences.length, ...kept);
    }
  }
  if (Array.isArray(runtime.runs)) {
    const kept = runtime.runs.filter(run => !isRetiredRun(run));
    if (kept.length !== runtime.runs.length) runtime.runs.splice(0, runtime.runs.length, ...kept);
    for (const run of runtime.runs) {
      if (isObject(run)) pruneRetiredStage(run.stage);
    }
  }
  if (Array.isArray(runtime.pendingOccurrences)) {
    const kept = runtime.pendingOccurrences.filter(entry => {
      if (!isObject(entry) || !isObject(entry.occurrence)) return true;
      const entity = entry.occurrence.entity;
      return !(typeof entity === 'string' && RETIRED_PLACEMENTS_V9.has(entity));
    });
    if (kept.length !== runtime.pendingOccurrences.length) {
      runtime.pendingOccurrences.splice(0, runtime.pendingOccurrences.length, ...kept);
    }
    for (const entry of runtime.pendingOccurrences) {
      if (isObject(entry) && typeof entry.nextEventIndex === 'number') {
        entry.nextEventIndex = 0;
      }
    }
  }
}

function pruneRetiredWorld(world: JsonObject): void {
  prunePlacementFromArray(world.generatedEntities, 'id', RETIRED_PLACEMENTS_V9);
  if (isObject(world.scene)) {
    pruneRetiredSceneActors(world.scene.actors);
    if (isObject(world.scene.visit)) {
      prunePlacementFromArray(world.scene.visit.generatedEntities, 'id', RETIRED_PLACEMENTS_V9);
    }
  }
  if (isObject(world.triggerContacts)) {
    if (Array.isArray(world.triggerContacts.characters)) {
      const kept = world.triggerContacts.characters.filter(id => !(typeof id === 'string' && RETIRED_PLACEMENTS_V9.has(id)));
      if (kept.length !== world.triggerContacts.characters.length) {
        world.triggerContacts.characters.splice(0, world.triggerContacts.characters.length, ...kept);
      }
    }
    for (const field of ['regions', 'nearEvents'] as const) {
      const list = world.triggerContacts[field];
      if (!Array.isArray(list)) continue;
      const kept = list.filter(id => !(typeof id === 'string' && RETIRED_EVENTS_V9.has(id)));
      if (kept.length !== list.length) list.splice(0, list.length, ...kept);
    }
  }
}

function pruneQ76Chest(session: JsonObject): void {
  if (!isObject(session.chests)) return;
  for (const field of ['consumed', 'opened'] as const) {
    const list = session.chests[field];
    if (!Array.isArray(list)) continue;
    const kept = list.filter(key => key !== Q76_CHEST_KEY);
    if (kept.length !== list.length) list.splice(0, list.length, ...kept);
  }
}

function migrateRolledBackQuests(
  session: JsonObject,
  storyWorld: JsonObject | undefined,
  runtime: JsonObject | undefined,
): void {
  if (!isObject(session.questBook) || !Array.isArray(session.questBook.quests)) return;
  const completedEvents = new Set<string>(
    Array.isArray(runtime?.completedEvents)
      ? runtime.completedEvents.filter((id): id is string => typeof id === 'string')
      : [],
  );
  const flagTruthy = new Set<string>(
    Array.isArray(storyWorld?.flags)
      ? storyWorld.flags.filter((flag): flag is string => typeof flag === 'string')
      : [],
  );
  const encounters = storyWorld?.encounters;

  const runningSet = new Set<string>();
  for (const pair of session.questBook.quests) {
    if (!Array.isArray(pair) || pair.length < 2 || typeof pair[0] !== 'string' || !isObject(pair[1])) continue;
    const questId = pair[0];
    const state = pair[1];
    const spec = QUEST_ROLLBACK_BY_ID.get(questId);
    if (!spec) {
      if (isRunningStatus(state.status)) runningSet.add(questId);
      continue;
    }

    const zeroGoals: Record<string, number> = {};
    for (const g of spec.goals) zeroGoals[g.id] = 0;

    if (!isRunningStatus(state.status)) {
      state.goals = zeroGoals;
      continue;
    }

    // 1. 关键任务物品防软锁补发
    if (questId === 'quest-214') {
      ensureQuestBagItem(session.bag, 'prescription', 1);
    } else if (questId === 'quest-216' && (completedEvents.has('event-254') || flagTruthy.has('story:battle:q218:done'))) {
      ensureQuestBagItem(session.bag, 'oogle-queen-s-charm-pouch', 1);
    } else if (questId === 'quest-197' && completedEvents.has('event-quest-198-well')) {
      ensureQuestBagItem(session.bag, 'pure-water', 1);
    } else if (questId === 'quest-223' && completedEvents.has('event-263')) {
      ensureQuestBagItem(session.bag, 'hunter-s-possessions', 1);
    }

    // 2. 一次性遭遇战目标防软锁恢复（quest-192 / quest-224）
    if (spec.encounterRecovery) {
      const { eventId, encounterId, completionEventId } = spec.encounterRecovery;
      const encMatch = findEncounterStatus(encounters, encounterId);
      if (completedEvents.has(eventId) || encMatch?.status === 'won') {
        const fullGoals: Record<string, number> = {};
        for (const g of spec.goals) fullGoals[g.id] = g.quantity;
        state.goals = fullGoals;
        state.status = 'ready';
        if (runtime && !completedEvents.has(completionEventId) && !hasActiveRunForEvent(runtime, completionEventId)) {
          enqueueReadyQuestOccurrence(runtime, questId);
        }
      } else if (encMatch?.status === 'active') {
        const defeated = countDefeatedEncounterEnemies(session.enemies, encMatch.encounter);
        const seededGoals: Record<string, number> = {};
        let allMet = true;
        for (const g of spec.goals) {
          const count = g.enemy ? Math.min(defeated.get(g.enemy) ?? 0, g.quantity) : 0;
          seededGoals[g.id] = count;
          if (count < g.quantity) allMet = false;
        }
        state.goals = seededGoals;
        state.status = allMet ? 'ready' : 'active';
        if (allMet && runtime && !completedEvents.has(completionEventId) && !hasActiveRunForEvent(runtime, completionEventId)) {
          enqueueReadyQuestOccurrence(runtime, questId);
        }
      } else {
        state.goals = zeroGoals;
        state.status = 'active';
      }
      runningSet.add(questId);
      continue;
    }

    // 3. 物品收集目标按当前背包同步，击杀目标归零回到 active
    const allItems = spec.goals.every(g => g.item !== undefined);
    if (allItems) {
      const syncedGoals: Record<string, number> = {};
      let allMet = true;
      for (const g of spec.goals) {
        const count = Math.min(countBagItem(session.bag, g.item!), g.quantity);
        syncedGoals[g.id] = count;
        if (count < g.quantity) allMet = false;
      }
      state.goals = syncedGoals;
      state.status = allMet ? 'ready' : 'active';
    } else {
      state.goals = zeroGoals;
      state.status = 'active';
    }
    runningSet.add(questId);
  }

  // 保持 runningQuestIds 与进行中/待交付任务一致
  if (Array.isArray(session.questBook.runningQuestIds)) {
    const existing = session.questBook.runningQuestIds.filter(
      (id): id is string => typeof id === 'string' && runningSet.has(id),
    );
    const seen = new Set(existing);
    for (const id of runningSet) {
      if (!seen.has(id)) existing.push(id);
    }
    session.questBook.runningQuestIds = existing;
  } else {
    session.questBook.runningQuestIds = [...runningSet];
  }
}

export function migrateSaveRecordV8ToV9(record: JsonObject): JsonObject {
  const next = structuredClone(record);
  const session = isObject(next.session) ? next.session : undefined;
  const world = isObject(next.world) ? next.world : undefined;
  if (!session) return next;

  const storyWorld = isObject(session.storyWorld) ? session.storyWorld : undefined;
  const runtime = isObject(session.runtime) ? session.runtime : undefined;

  // 先基于 v8 既有事件/遭遇状态完成任务目标与防软锁补发
  migrateRolledBackQuests(session, storyWorld, runtime);

  // 再清理退役的遭遇战、摆放、标记、选择、事件、脚本与宝箱记录
  if (storyWorld) {
    pruneRetiredEncounters(session, storyWorld, runtime, world);
    prunePlacementFromArray(storyWorld.entities, 'id', RETIRED_PLACEMENTS_V9);
    // 清理 Wave 2 在 event-quest-477-field-complete 中给波文多写入的隐藏状态
    if (Array.isArray(storyWorld.entities)) {
      const kept = storyWorld.entities.filter(
        e => !(isObject(e) && e.id === 'quest-npc-npc-627' && e.visible === false),
      );
      if (kept.length !== storyWorld.entities.length) {
        storyWorld.entities.splice(0, storyWorld.entities.length, ...kept);
        if (world && isObject(world.scene) && Array.isArray(world.scene.actors)) {
          for (const actor of world.scene.actors) {
            if (!isObject(actor) || actor.visible !== false) continue;
            const matches = actor.id === 'entity:quest-npc-npc-627'
              || (isObject(actor.ref) && actor.ref.source === 'world' && actor.ref.entityId === 'quest-npc-npc-627');
            if (matches) {
              actor.visible = true;
              if (typeof actor.alpha === 'number') actor.alpha = 1;
            }
          }
        }
      }
    }
    pruneRetiredFlagsAndChoices(storyWorld);
  }
  if (runtime) pruneRetiredRuntime(runtime);
  if (world) pruneRetiredWorld(world);
  pruneQ76Chest(session);

  return next;
}
