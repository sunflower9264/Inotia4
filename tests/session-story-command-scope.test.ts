import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { Campaign, CampaignQuest } from '../src/domain/campaign.ts';
import { Session } from '../src/domain/session.ts';
import { groundLootFor } from '../src/domain/ground-loot.ts';
import type { ItemCatalog } from '../src/domain/items.ts';
import type { BattleCatalog } from '../src/domain/battle.ts';
import { BattleCharacter, type CharacterStatsCatalog } from '../src/domain/character-stats.ts';
import type { CompanionCatalog } from '../src/domain/party.ts';
import type { StoryCommand } from '../src/domain/story-graph.ts';
import { storyCommandSubsystems } from '../src/domain/session-story-commands.ts';

const read = <T>(file: string): T => JSON.parse(readFileSync(new URL(`../public/content/${file}.json`, import.meta.url), 'utf8')) as T;
const items = read<ItemCatalog>('items'), battle = read<BattleCatalog>('battle'), stats = read<CharacterStatsCatalog>('character-stats'), companions = read<CompanionCatalog>('companions');
function quest(id: string, patch: Partial<CampaignQuest> = {}): CampaignQuest {
  return { id, title: id, description: id, giver: 'npc', guidance: { available: 'offer', active: 'continue' }, goals: [], completion: 'talk',
    progressText: 'continue', completeText: 'thanks', ...patch };
}
function campaignOf(quests: CampaignQuest[]): Campaign {
  return { version: 2, contentVersion: 1, start: { map: 'camp', actor: 'player', x: 16, y: 16, facing: 'south', script: 'opening' }, quests, placements: [], questGroups: [], events: [],
    scripts: { opening: { entry: 'entry', nodes: [{ id: 'entry', presentation: [], commands: [], exit: { type: 'end' } }] } } };
}
function fixture(quests: CampaignQuest[]) {
  const hero = new BattleCharacter('dark-knight', stats, items);
  const session = new Session(campaignOf(quests), undefined, undefined, items, hero, battle, stats, companions);
  const snapshot = () => ({ world: session.storyWorld.captureState(), loot: groundLootFor(session).captureState(),
    bag: session.bag.captureState(), hero: hero.captureState(), party: session.party?.captureState(), money: session.money });
  return { session, hero, snapshot };
}

test('a quest-only batch leaves the world, loot, bag, hero, party and coins untouched', () => {
  const { session, snapshot } = fixture([quest('hunt', { completion: 'all', goals: [{ id: 'g', kind: 'defeat', target: 'wolf', quantity: 2 }] })]);
  session.accept('hunt');
  const before = snapshot();
  session.recordQuestFact('defeat', 'wolf', 'combat');
  assert.equal(session.questBook.state('hunt')!.goals.g, 1);
  assert.deepEqual(snapshot(), before);
});

test('a batch keeps the real stores untouched when a later quest command cannot be planned', () => {
  const { session, snapshot } = fixture([
    quest('locked-one', { availableWhen: { type: 'flag', flag: 'never' } }),
    quest('ready-one', { completion: 'all', goals: [{ id: 'g', kind: 'item', target: 'healing-potion-s', quantity: 1 }],
      handoverItems: [{ item: 'healing-potion-s', quantity: 1 }] }),
  ]);
  const before = snapshot();
  const batches: StoryCommand[][] = [
    [{ type: 'item-give', item: 'healing-potion-s', quantity: 1 }, { type: 'quest', command: { type: 'accept', quest: 'locked-one' } }],
    [{ type: 'quest', command: { type: 'accept', quest: 'locked-one' } }, { type: 'item-give', item: 'healing-potion-s', quantity: 1 }],
    [{ type: 'item-give', item: 'healing-potion-s', quantity: 1 }, { type: 'quest', command: { type: 'complete', quest: 'ready-one', cycle: 0 } }],
  ];
  for (const batch of batches) {
    assert.throws(() => session.applyStoryCommands(batch));
    assert.deepEqual(snapshot(), before);
    assert.equal(session.status('locked-one'), 'locked');
  }
});

test('one defeat does not run a second quest plan for the notification it publishes', (t) => {
  const { session } = fixture([quest('hunt', { completion: 'all', goals: [{ id: 'g', kind: 'defeat', target: 'wolf', quantity: 2 }] })]);
  session.accept('hunt');
  let plans = 0;
  const original = session.questBook.plan.bind(session.questBook);
  t.mock.method(session.questBook, 'plan', (command: Parameters<typeof original>[0]) => { plans++; return original(command); });
  session.enemyDefeated({ id: 'wolf-1', enemyId: 'wolf', x: 0, y: 0 });
  assert.equal(plans, 1, '提交击杀事实时规划一次，通知刷新不重复规划');
  assert.equal(session.questBook.state('hunt')!.goals.g, 1);
  session.bag.add('healing-potion-s', 1);
  session.emit();
  assert.equal(plans, 1);
});

test('movePlayer writes the same world state as a travel command batch', () => {
  const destination = { map: 'camp', x: 48, y: 32, facing: 'east' } as const;
  const viaBatch = fixture([quest('first')]);
  viaBatch.session.applyStoryCommands([{ type: 'travel', destination: { ...destination } }]);
  const viaMove = fixture([quest('first')]);
  assert.equal(viaMove.session.movePlayer({ ...destination }), true);
  assert.deepEqual(viaMove.session.storyWorld.captureState(), viaBatch.session.storyWorld.captureState());
  const visit = viaMove.session.storyWorld.visit;
  viaMove.session.movePlayer({ ...destination, x: 64 });
  assert.equal(viaMove.session.storyWorld.visit, visit);
  assert.equal(viaMove.session.movePlayer({ ...destination, x: 64 }), false, '位置没变就不再上报');
  assert.throws(() => viaMove.session.movePlayer({ ...destination, map: 'elsewhere' }), /换图/);
});

test('exp-give awards experience identically to quest rewards and rolls back atomically on batch failure', () => {
  assert.deepEqual(storyCommandSubsystems({ type: 'exp-give', amount: 500 }), ['hero', 'skills', 'party']);
  const storyCompanion = Object.values(companions.definitions).find(entry => entry.source === 'story')!;
  const levelUpXp = stats.experience[0]! + 250;

  const viaQuest = fixture([quest('reward-q', { rewards: { experience: levelUpXp, money: 0, items: [] } })]);
  const viaExp = fixture([quest('locked-one', { availableWhen: { type: 'flag', flag: 'never' } })]);
  viaQuest.session.applyStoryCommands([{ type: 'party-join', companion: storyCompanion.id }]);
  viaExp.session.applyStoryCommands([{ type: 'party-join', companion: storyCompanion.id }]);
  viaQuest.hero.setHealth(10);
  viaExp.hero.setHealth(10);

  viaQuest.session.accept('reward-q');
  assert.equal(viaQuest.session.complete('reward-q'), true);
  viaExp.session.applyStoryCommands([{ type: 'exp-give', amount: levelUpXp }]);

  assert.equal(viaExp.hero.level, 2, 'exp-give 应与任务经验一致触发升级');
  assert.deepEqual(viaExp.hero.captureState(), viaQuest.hero.captureState());
  assert.deepEqual(viaExp.session.skills.captureState(), viaQuest.session.skills.captureState());
  assert.deepEqual(viaExp.session.party!.captureState(), viaQuest.session.party!.captureState());

  // Atomic rollback when a later command throws
  const rollbackFixture = fixture([quest('locked-one', { availableWhen: { type: 'flag', flag: 'never' } })]);
  rollbackFixture.session.applyStoryCommands([{ type: 'party-join', companion: storyCompanion.id }]);
  const before = rollbackFixture.snapshot();
  const beforeSkills = rollbackFixture.session.skills.captureState();
  assert.throws(() => rollbackFixture.session.applyStoryCommands([
    { type: 'exp-give', amount: levelUpXp },
    { type: 'quest', command: { type: 'accept', quest: 'locked-one' } },
  ]));
  assert.deepEqual(rollbackFixture.snapshot(), before);
  assert.deepEqual(rollbackFixture.session.skills.captureState(), beforeSkills);

  // Invalid amounts throw and roll back earlier commands in the same batch
  for (const amount of [0, -10, 1.5, Number.MAX_SAFE_INTEGER + 2]) {
    assert.throws(() => rollbackFixture.session.applyStoryCommands([
      { type: 'money-give', amount: 50 },
      { type: 'exp-give', amount },
    ]), /剧情经验数量无效/);
    assert.deepEqual(rollbackFixture.snapshot(), before);
  }

  // Headless session without BattleCharacter does not crash
  const headless = new Session(campaignOf([]));
  assert.doesNotThrow(() => headless.applyStoryCommands([{ type: 'exp-give', amount: 500 }]));
});

test('itemDropRules gate questDropRequirements and questItemPickupRemaining on StoryCondition and quantities', () => {
  const campaign: Campaign = {
    ...campaignOf([]),
    itemDropRules: [{
      id: 'banished-door-1-key',
      item: 'key',
      quantity: 1,
      condition: {
        type: 'all',
        conditions: [
          { type: 'flag', flag: 'gate-armed' },
          { type: 'not', condition: { type: 'flag', flag: 'door-1-opened' } },
        ],
      },
    }],
  };
  const hero = new BattleCharacter('dark-knight', stats, items);
  const session = new Session(campaign, undefined, undefined, items, hero, battle, stats, companions);

  assert.deepEqual(session.questDropRequirements(), []);
  assert.equal(session.questItemPickupRemaining('key'), undefined);

  session.mark('gate-armed');
  assert.deepEqual(session.questDropRequirements(), [[{ item: 'key', quantity: 1, owned: 0 }]]);
  assert.equal(session.questItemPickupRemaining('key'), 1);

  // Pending ground drop suppresses duplicate drops while still allowing pickup
  groundLootFor(session).add('camp', 16, 16, [{ kind: 'item', item: 'key', quantity: 1 }]);
  assert.deepEqual(session.questDropRequirements(), []);
  assert.equal(session.questItemPickupRemaining('key'), 1);

  // Holding the required quantity suppresses drops and blocks extra pickup
  session.bag.add('key', 1);
  assert.deepEqual(session.questDropRequirements(new Map()), []);
  assert.equal(session.questItemPickupRemaining('key'), 0);

  // Once the rule condition turns false, drops and pickup cap deactivate
  session.bag.remove('key', 1);
  session.mark('door-1-opened');
  assert.deepEqual(session.questDropRequirements(new Map()), []);
  assert.equal(session.questItemPickupRemaining('key'), undefined);
});
