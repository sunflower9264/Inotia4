import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  evaluateStoryCondition,
  storyConditionReferences,
  type StoryCondition,
  type StoryConditionContext,
} from '../src/domain/story-condition.ts';
import type { Campaign } from '../src/domain/campaign.ts';
import { parseCampaign } from '../src/application/world-campaign-validation.ts';
import {
  scriptChoiceAndFlagSources,
  validateDeclarativeWorldContract,
} from '../src/application/story-reference-validation.ts';
import { conditionReferencesFlag } from '../src/debug/quest-jump-index.ts';
import { buildStoryContractSnapshot } from '../tools/audit-story-contract.ts';
import { conditionText, flagLabel, type NameBook } from '../tools/warrior-viewer/quest-format.ts';

function contextWithFlags(activeFlags: readonly string[]): StoryConditionContext {
  const set = new Set(activeFlags);
  return {
    questStatus: () => 'locked',
    eventStatus: () => 'idle',
    choice: () => undefined,
    flag: id => set.has(id),
    world: () => undefined,
  };
}

const emptyNameBook: NameBook = {
  questOrder: [],
  questTitles: {},
  questGroups: {},
  maps: {},
  actors: {},
  items: {},
  enemies: {},
  classes: {},
  events: {},
  choices: {},
  encounters: {},
  flags: {},
};

function minimalCampaignWithCondition(condition: StoryCondition, flagsToAuthor: readonly string[]): Campaign {
  return {
    version: 2,
    contentVersion: 1,
    start: { map: 'camp', actor: 'player', x: 16, y: 16, facing: 'south', script: 'event-start' },
    scripts: {
      'event-start': {
        owner: { kind: 'event', event: 'event-start' },
        entry: 'entry',
        nodes: [{
          id: 'entry',
          presentation: [],
          commands: flagsToAuthor.map(flag => ({ type: 'flag', flag, value: true })),
          exit: { type: 'end' },
        }],
      },
      'event-check': {
        owner: { kind: 'event', event: 'event-check' },
        entry: 'check',
        nodes: [
          {
            id: 'check',
            presentation: [],
            commands: [],
            exit: {
              type: 'branch',
              condition,
              then: { script: 'event-check', node: 'done' },
              otherwise: { script: 'event-check', node: 'done' },
            },
          },
          { id: 'done', presentation: [], commands: [], exit: { type: 'end' } },
        ],
      },
    },
    questGroups: [],
    quests: [],
    placements: [],
    events: [
      { id: 'event-start', source: 'start', script: 'event-start', questIds: [], storyQuestIds: [], storyRole: 'world' },
      { id: 'event-check', source: 'quest', script: 'event-check', questIds: [], storyQuestIds: [], storyRole: 'world', condition },
    ],
  };
}

function branchOnlyCampaignWithCondition(condition: StoryCondition, flagsToAuthor: readonly string[]): Campaign {
  const campaign = minimalCampaignWithCondition(condition, flagsToAuthor);
  delete campaign.events[1]!.condition;
  return campaign;
}

function encounterExclusivityCampaign(
  placementCondition: StoryCondition,
  enemyPlacementCondition?: StoryCondition,
): Campaign {
  return {
    version: 2,
    contentVersion: 1,
    start: { map: 'camp', actor: 'player', x: 16, y: 16, facing: 'south', script: 'event-fight' },
    scripts: {
      'event-fight': {
        owner: { kind: 'event', event: 'event-fight' },
        entry: 'pre-fight',
        nodes: [
          {
            id: 'pre-fight',
            stage: {
              type: 'stage',
              map: 'camp',
              x: 16,
              y: 16,
              facing: 'south',
              playerVisible: true,
              cast: [
                {
                  id: 'npc',
                  actor: 'guard',
                  worldEntityId: 'story-npc-guard',
                  x: 32,
                  y: 16,
                  facing: 'north',
                  visible: true,
                },
              ],
            },
            presentation: [{ type: 'leave', target: 'npc' }],
            commands: [{ type: 'flag', flag: 'battle-started', value: true }],
            exit: {
              type: 'waitEncounter',
              encounter: {
                id: 'enc-guard',
                map: 'camp',
                status: 'active',
                spawns: [{ id: 's1', enemyId: 'bandit', x: 48, y: 16 }],
              },
              outcomes: { won: { script: 'event-fight', node: 'done' } },
            },
          },
          { id: 'done', presentation: [], commands: [], exit: { type: 'end' } },
        ],
      },
    },
    questGroups: [],
    quests: [],
    placements: [
      {
        id: 'story-npc-guard',
        actor: 'guard',
        map: 'camp',
        x: 32,
        y: 16,
        condition: placementCondition,
      },
    ],
    ...(enemyPlacementCondition
      ? {
          enemyPlacements: [
            {
              id: 'story-enemy-bandit',
              enemyId: 'bandit',
              map: 'camp',
              x: 48,
              y: 16,
              condition: enemyPlacementCondition,
            },
          ],
        }
      : {}),
    events: [
      { id: 'event-fight', source: 'start', script: 'event-fight', questIds: [], storyQuestIds: [], storyRole: 'world' },
    ],
  };
}

test('evaluateStoryCondition evaluates flag-count with atLeast, atMost, both, default weights, custom weights, negative weights/bounds, exact bounds, and empty/unset flags', () => {
  const defaultWeights: StoryCondition = {
    type: 'flag-count',
    flags: [{ flag: 'a' }, { flag: 'b' }, { flag: 'c' }],
    atLeast: 2,
  };
  assert.equal(evaluateStoryCondition(defaultWeights, contextWithFlags([])), false);
  assert.equal(evaluateStoryCondition(defaultWeights, contextWithFlags(['a'])), false);
  assert.equal(evaluateStoryCondition(defaultWeights, contextWithFlags(['a', 'b'])), true);
  assert.equal(evaluateStoryCondition(defaultWeights, contextWithFlags(['a', 'b', 'c'])), true);

  const upperBounded: StoryCondition = {
    type: 'flag-count',
    flags: [{ flag: 'a' }, { flag: 'b' }],
    atMost: 1,
  };
  assert.equal(evaluateStoryCondition(upperBounded, contextWithFlags([])), true);
  assert.equal(evaluateStoryCondition(upperBounded, contextWithFlags(['a'])), true);
  assert.equal(evaluateStoryCondition(upperBounded, contextWithFlags(['a', 'b'])), false);

  const rangeBounded: StoryCondition = {
    type: 'flag-count',
    flags: [{ flag: 'a', weight: 2 }, { flag: 'b', weight: 3 }, { flag: 'c' }],
    atLeast: 3,
    atMost: 5,
  };
  assert.equal(evaluateStoryCondition(rangeBounded, contextWithFlags([])), false);
  assert.equal(evaluateStoryCondition(rangeBounded, contextWithFlags(['a'])), false);
  assert.equal(evaluateStoryCondition(rangeBounded, contextWithFlags(['a', 'c'])), true);
  assert.equal(evaluateStoryCondition(rangeBounded, contextWithFlags(['b'])), true);
  assert.equal(evaluateStoryCondition(rangeBounded, contextWithFlags(['a', 'b'])), true);
  assert.equal(evaluateStoryCondition(rangeBounded, contextWithFlags(['a', 'b', 'c'])), false);

  const emptyFlags: StoryCondition = {
    type: 'flag-count',
    flags: [],
    atMost: 0,
  };
  assert.equal(evaluateStoryCondition(emptyFlags, contextWithFlags(['a'])), true);
  assert.equal(evaluateStoryCondition({ type: 'flag-count', flags: [], atLeast: 1 }, contextWithFlags(['a'])), false);

  const negativeWeights: StoryCondition = {
    type: 'flag-count',
    flags: [{ flag: 'good', weight: 2 }, { flag: 'cruel', weight: -2 }, { flag: 'mercy', weight: 1 }],
    atLeast: -1,
    atMost: 1,
  };
  assert.equal(evaluateStoryCondition(negativeWeights, contextWithFlags([])), true);
  assert.equal(evaluateStoryCondition(negativeWeights, contextWithFlags(['cruel'])), false);
  assert.equal(evaluateStoryCondition(negativeWeights, contextWithFlags(['cruel', 'mercy'])), true);
  assert.equal(evaluateStoryCondition(negativeWeights, contextWithFlags(['good', 'cruel'])), true);
  assert.equal(evaluateStoryCondition(negativeWeights, contextWithFlags(['good'])), false);

  const negativeUpperBound: StoryCondition = {
    type: 'flag-count',
    flags: [{ flag: 'cruel', weight: -2 }, { flag: 'cold', weight: -1 }],
    atMost: -2,
  };
  assert.equal(evaluateStoryCondition(negativeUpperBound, contextWithFlags([])), false);
  assert.equal(evaluateStoryCondition(negativeUpperBound, contextWithFlags(['cold'])), false);
  assert.equal(evaluateStoryCondition(negativeUpperBound, contextWithFlags(['cruel'])), true);
  assert.equal(evaluateStoryCondition(negativeUpperBound, contextWithFlags(['cruel', 'cold'])), true);

  const exactBound: StoryCondition = {
    type: 'flag-count',
    flags: [{ flag: 'a' }, { flag: 'b' }, { flag: 'c' }],
    atLeast: 2,
    atMost: 2,
  };
  assert.equal(evaluateStoryCondition(exactBound, contextWithFlags(['a'])), false);
  assert.equal(evaluateStoryCondition(exactBound, contextWithFlags(['a', 'b'])), true);
  assert.equal(evaluateStoryCondition(exactBound, contextWithFlags(['a', 'b', 'c'])), false);

  const exactNegativeBound: StoryCondition = {
    type: 'flag-count',
    flags: [{ flag: 'a', weight: -1 }, { flag: 'b', weight: -2 }],
    atLeast: -1,
    atMost: -1,
  };
  assert.equal(evaluateStoryCondition(exactNegativeBound, contextWithFlags([])), false);
  assert.equal(evaluateStoryCondition(exactNegativeBound, contextWithFlags(['a'])), true);
  assert.equal(evaluateStoryCondition(exactNegativeBound, contextWithFlags(['a', 'b'])), false);
});

test('storyConditionReferences collects all flags inside flag-count conditions', () => {
  const condition: StoryCondition = {
    type: 'all',
    conditions: [
      {
        type: 'flag-count',
        flags: [
          { flag: 'story:sequel:bane-spared', weight: 2 },
          { flag: 'story:sequel:cindy-truth', weight: 3 },
          { flag: 'story:sequel:baskin-returned' },
        ],
        atLeast: 3,
        label: '人心值',
      },
    ],
  };
  const refs = storyConditionReferences(condition);
  assert.deepEqual(
    [...refs.flags].sort(),
    ['story:sequel:bane-spared', 'story:sequel:baskin-returned', 'story:sequel:cindy-truth'],
  );
});

test('conditionText formats flag-count into clean Chinese without ASCII letters or flag IDs', () => {
  const labeledAtLeast: StoryCondition = {
    type: 'flag-count',
    flags: [
      { flag: 'story:sequel:bane-spared', weight: 2 },
      { flag: 'story:sequel:cindy-truth', weight: 3 },
    ],
    atLeast: 3,
    label: '人心值',
  };
  const labeledAtMost: StoryCondition = {
    type: 'flag-count',
    flags: [{ flag: 'story:sequel:bane-killed' }],
    atMost: 0,
    label: '冷酷倾向',
  };
  const labeledRange: StoryCondition = {
    type: 'flag-count',
    flags: [{ flag: 'story:sequel:confession-accepted', weight: 2 }],
    atLeast: 2,
    atMost: 4,
    label: '情义值',
  };
  const unlabeled: StoryCondition = {
    type: 'flag-count',
    flags: [
      { flag: 'story:sequel:bane-spared' },
      { flag: 'story:sequel:cindy-truth', weight: 2 },
    ],
    atLeast: 2,
  };

  assert.equal(conditionText(labeledAtLeast, emptyNameBook), '「人心值」达到 3');
  assert.equal(conditionText(labeledAtMost, emptyNameBook), '「冷酷倾向」不超过 0');
  assert.equal(conditionText(labeledRange, emptyNameBook), '「情义值」在 2～4 之间');

  const unlabeledText = conditionText(unlabeled, emptyNameBook);
  assert.match(unlabeledText, /留贝恩活口/);
  assert.match(unlabeledText, /向鑫迪坦白身份/);
  for (const text of [
    conditionText(labeledAtLeast, emptyNameBook),
    conditionText(labeledAtMost, emptyNameBook),
    conditionText(labeledRange, emptyNameBook),
    unlabeledText,
  ]) {
    assert.match(text, /[\u4e00-\u9fff]/);
    assert.doesNotMatch(text, /[A-Za-z]|story:/);
  }
});

test('all canonical sequel flags in campaign.json have unique pure-Chinese labels without fallback', () => {
  const campaign = JSON.parse(
    readFileSync(new URL('../public/content/campaign.json', import.meta.url), 'utf8'),
  ) as Campaign;
  const sequelFlags = [...scriptChoiceAndFlagSources(campaign).flags]
    .filter(flag => flag.startsWith('story:sequel:'))
    .sort();
  assert.ok(sequelFlags.length >= 41, `expected at least 41 sequel flags in campaign.json, got ${sequelFlags.length}`);
  const seen = new Set<string>();
  for (const flag of sequelFlags) {
    const label = flagLabel(emptyNameBook, flag);
    assert.notEqual(label, '剧情状态', `${flag} fell back to 剧情状态`);
    assert.match(label, /[\u4e00-\u9fff]/, `${flag} label must be Chinese`);
    assert.doesNotMatch(label, /[A-Za-z]|story:/, `${flag} label must not contain ASCII or IDs`);
    assert.equal(seen.has(label), false, `duplicate label ${label} for ${flag}`);
    seen.add(label);
  }
});

test('parseCampaign validates flag-count schema, edge cases, isolated branch conditions, and deterministic audit snapshot', () => {
  const validCondition: StoryCondition = {
    type: 'flag-count',
    flags: [
      { flag: 'story:sequel:cindy-truth', weight: 2 },
      { flag: 'story:sequel:bane-spared' },
    ],
    atLeast: 2,
    atMost: 3,
    label: '人心值',
  };
  const parsed = parseCampaign(minimalCampaignWithCondition(
    validCondition,
    ['story:sequel:bane-spared', 'story:sequel:cindy-truth'],
  ));
  const snapshot = buildStoryContractSnapshot(parsed);
  assert.equal(snapshot.saveFormat, 100);
  assert.equal(
    snapshot.events['event-check']?.condition,
    'flag-count(story:sequel:bane-spared,story:sequel:cindy-truth*2)>=2&<=3',
  );
  assert.ok(snapshot.saveIdentity.includes('flag:story:sequel:bane-spared'));
  assert.ok(snapshot.saveIdentity.includes('flag:story:sequel:cindy-truth'));

  assert.doesNotThrow(() => parseCampaign(minimalCampaignWithCondition(
    {
      type: 'flag-count',
      flags: [
        { flag: 'story:sequel:bane-spared', weight: 2 },
        { flag: 'story:sequel:bane-killed', weight: -2 },
      ],
      atLeast: -2,
      atMost: -2,
      label: '净倾向',
    },
    ['story:sequel:bane-spared', 'story:sequel:bane-killed'],
  )));

  assert.doesNotThrow(() => parseCampaign(branchOnlyCampaignWithCondition(
    {
      type: 'flag-count',
      flags: [{ flag: 'story:sequel:bane-spared', weight: -1 }],
      atLeast: -1,
      atMost: 0,
    },
    ['story:sequel:bane-spared'],
  )));
  assert.throws(
    () => parseCampaign(branchOnlyCampaignWithCondition(
      { type: 'flag-count', flags: [{ flag: 'story:sequel:missing' }], atLeast: 1 },
      ['story:sequel:bane-spared'],
    )),
    /条件标记没有来源/,
  );
  assert.throws(
    () => parseCampaign(branchOnlyCampaignWithCondition(
      { type: 'flag-count', flags: [{ flag: 'story:sequel:bane-spared', weight: 0 }], atLeast: 0 },
      ['story:sequel:bane-spared'],
    )),
    /权重不能为 0/,
  );

  assert.throws(
    () => parseCampaign(minimalCampaignWithCondition(
      { type: 'flag-count', flags: [{ flag: 'story:sequel:missing' }], atLeast: 1 },
      ['story:sequel:bane-spared'],
    )),
    /条件标记没有来源/,
  );
  assert.throws(
    () => parseCampaign(minimalCampaignWithCondition(
      { type: 'flag-count', flags: [], atLeast: 1 },
      [],
    )),
    /标记计数列表不能为空/,
  );
  assert.throws(
    () => parseCampaign(minimalCampaignWithCondition(
      { type: 'flag-count', flags: [{ flag: 'story:sequel:bane-spared' }] },
      ['story:sequel:bane-spared'],
    )),
    /至少需要指定 atLeast 或 atMost/,
  );
  assert.throws(
    () => parseCampaign(minimalCampaignWithCondition(
      { type: 'flag-count', flags: [{ flag: 'story:sequel:bane-spared' }], atLeast: 3, atMost: 1 },
      ['story:sequel:bane-spared'],
    )),
    /atLeast 不能大于 atMost/,
  );

  assert.throws(
    () => parseCampaign(minimalCampaignWithCondition(
      { type: 'flag-count', flags: [{ flag: 'story:sequel:bane-spared', weight: 0 }], atLeast: 0 },
      ['story:sequel:bane-spared'],
    )),
    /权重不能为 0/,
  );
  assert.throws(
    () => parseCampaign(minimalCampaignWithCondition(
      {
        type: 'flag-count',
        flags: [
          { flag: 'story:sequel:bane-spared', weight: 1 },
          { flag: 'story:sequel:bane-spared', weight: 2 },
        ],
        atLeast: 1,
      },
      ['story:sequel:bane-spared'],
    )),
    /标识重复/,
  );
  assert.throws(
    () => parseCampaign(minimalCampaignWithCondition(
      { type: 'flag-count', flags: [{ flag: 'story:sequel:bane-spared' }], atLeast: 1, label: '   \t\n ' },
      ['story:sequel:bane-spared'],
    )),
    /不能为空白/,
  );
  assert.throws(
    () => parseCampaign(minimalCampaignWithCondition(
      { type: 'flag-count', flags: [{ flag: 'story:sequel:bane-spared' }], atLeast: 1, label: '' },
      ['story:sequel:bane-spared'],
    )),
    /不能为空/,
  );
  assert.throws(
    () => parseCampaign(minimalCampaignWithCondition(
      { type: 'flag-count', flags: [{ flag: '' }], atLeast: 1 },
      ['story:sequel:bane-spared'],
    )),
    /不能为空/,
  );
  const nonIntegerConditions: readonly StoryCondition[] = [
    { type: 'flag-count', flags: [{ flag: 'story:sequel:bane-spared', weight: 1.5 }], atLeast: 1 },
    { type: 'flag-count', flags: [{ flag: 'story:sequel:bane-spared' }], atLeast: 1.5 },
    { type: 'flag-count', flags: [{ flag: 'story:sequel:bane-spared' }], atMost: 2.5 },
  ];
  for (const badCondition of nonIntegerConditions) {
    assert.throws(
      () => parseCampaign(minimalCampaignWithCondition(badCondition, ['story:sequel:bane-spared'])),
      /需要整数/,
    );
  }
  const nonFiniteConditions: readonly StoryCondition[] = [
    { type: 'flag-count', flags: [{ flag: 'story:sequel:bane-spared', weight: Number.NaN }], atLeast: 1 },
    { type: 'flag-count', flags: [{ flag: 'story:sequel:bane-spared' }], atLeast: Number.NaN },
    { type: 'flag-count', flags: [{ flag: 'story:sequel:bane-spared' }], atMost: Number.POSITIVE_INFINITY },
  ];
  for (const badCondition of nonFiniteConditions) {
    assert.throws(
      () => parseCampaign(minimalCampaignWithCondition(badCondition, ['story:sequel:bane-spared'])),
      /需要有限数字/,
    );
  }
});

test('validateDeclarativeWorldContract rejects legacy located flags and checks flagCountBounds with mixed/negative/duplicate weights', () => {
  assert.throws(
    () => validateDeclarativeWorldContract(minimalCampaignWithCondition(
      {
        type: 'all',
        conditions: [
          { type: 'flag-count', flags: [{ flag: 'quest-npc-located-old' }], atLeast: 1 },
        ],
      },
      ['quest-npc-located-old'],
    )),
    /声明式世界契约违规.*quest-npc-located-old/,
  );

  // Negative/mixed weights strictly forbid placement while waitSetFlags has 'battle-started' (-2 + 1 = -1 < 0).
  assert.doesNotThrow(() => validateDeclarativeWorldContract(encounterExclusivityCampaign({
    type: 'flag-count',
    flags: [{ flag: 'battle-started', weight: -2 }, { flag: 'bonus', weight: 1 }],
    atLeast: 0,
  })));

  // If unknown positive weight can still lift total to >= 0 (-2 + 2 = 0), placement is NOT guaranteed hidden.
  assert.throws(
    () => validateDeclarativeWorldContract(encounterExclusivityCampaign({
      type: 'flag-count',
      flags: [{ flag: 'battle-started', weight: -2 }, { flag: 'bonus', weight: 2 }],
      atLeast: 0,
    })),
    /在等待战斗期间未声明隐藏条件/,
  );

  // Duplicate flag weights aggregate per unique flag on direct calls (+2 and -2 cancel to 0, leaving -1 < 0).
  assert.doesNotThrow(() => validateDeclarativeWorldContract(encounterExclusivityCampaign({
    type: 'flag-count',
    flags: [
      { flag: 'other', weight: 2 },
      { flag: 'other', weight: -2 },
      { flag: 'battle-started', weight: -1 },
    ],
    atLeast: 0,
  })));

  // Inverted bounds (atLeast > atMost) are unsatisfiable, so placement is guaranteed hidden while waiting.
  assert.doesNotThrow(() => validateDeclarativeWorldContract(encounterExclusivityCampaign({
    type: 'flag-count',
    flags: [{ flag: 'bonus', weight: 1 }],
    atLeast: 2,
    atMost: 1,
  })));

  // Enemy placement ghosting check with mixed/negative weights: minTotal = 3 + (-1) = 2 >= 2 -> guaranteed true -> throws.
  const hidePlacement: StoryCondition = {
    type: 'flag-count',
    flags: [{ flag: 'battle-started', weight: -1 }],
    atLeast: 0,
  };
  assert.throws(
    () => validateDeclarativeWorldContract(encounterExclusivityCampaign(hidePlacement, {
      type: 'flag-count',
      flags: [{ flag: 'battle-started', weight: 3 }, { flag: 'penalty', weight: -1 }],
      atLeast: 2,
    })),
    /与遭遇战刷怪重影/,
  );
  // With penalty -2, minTotal = 3 + (-2) = 1 < 2 -> not guaranteed true -> allowed.
  assert.doesNotThrow(() => validateDeclarativeWorldContract(encounterExclusivityCampaign(hidePlacement, {
    type: 'flag-count',
    flags: [{ flag: 'battle-started', weight: 3 }, { flag: 'penalty', weight: -2 }],
    atLeast: 2,
  })));
});

test('conditionReferencesFlag detects flags inside both flag and nested flag-count conditions', () => {
  const nested: StoryCondition = {
    type: 'all',
    conditions: [
      { type: 'flag', flag: 'direct-flag' },
      {
        type: 'not',
        condition: {
          type: 'any',
          conditions: [
            {
              type: 'flag-count',
              flags: [
                { flag: 'counted-a', weight: 2 },
                { flag: 'counted-b', weight: -1 },
              ],
              atLeast: 1,
            },
          ],
        },
      },
    ],
  };
  assert.equal(conditionReferencesFlag(undefined, 'direct-flag'), false);
  assert.equal(conditionReferencesFlag(nested, 'direct-flag'), true);
  assert.equal(conditionReferencesFlag(nested, 'counted-a'), true);
  assert.equal(conditionReferencesFlag(nested, 'counted-b'), true);
  assert.equal(conditionReferencesFlag(nested, 'absent-flag'), false);
});
