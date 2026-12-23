import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseCampaign } from '../src/application/content-validation.ts';
import type { Campaign, CampaignQuest } from '../src/domain/campaign.ts';
import type { DialogueLine, StoryCondition } from '../src/domain/content.ts';
import { Session } from '../src/domain/session.ts';
import { SessionWorldRules } from '../src/domain/session-world-rules.ts';
import { StoryDirector, type StoryUI } from '../src/domain/story-director.ts';
import type { StoryNode, StoryScript } from '../src/domain/story-graph.ts';

const BEN_PAID_FLAG = 'story:state:ben-negotiation-done';
const BOULDER_ENTITY = 'boulder-rule';

const endNode = (id: string): StoryNode => ({ id, presentation: [], commands: [], exit: { type: 'end' } });

function quest(id: string, completion: CampaignQuest['completion'], eventIds: string[]): CampaignQuest {
  return {
    id,
    groupId: 'g-payment',
    eventIds,
    nextQuestIds: [],
    storyEventIds: [],
    title: id,
    description: id,
    guidance: { available: '接取', active: '进行' },
    goals: [],
    completion,
    progressText: '继续',
  };
}

function promptScript(eventId: string, choice: string): StoryScript {
  return {
    owner: { kind: 'event', event: eventId },
    entry: 'ask',
    nodes: [
      {
        id: 'ask',
        presentation: [{
          type: 'choice',
          prompt: '选择',
          options: [{ label: '选项一', value: 'option-0' }, { label: '选项二', value: 'option-1' }],
        }],
        commands: [],
        exit: {
          type: 'choice',
          choice,
          cases: {
            'option-0': { script: eventId, node: 'done' },
            'option-1': { script: eventId, node: 'done' },
          },
        },
      },
      endNode('done'),
    ],
  };
}

/**
 * 合成最小战役：复刻真实 event-126 / event-138 的付钱门禁结构。
 * 真实内容里的条件、命令、旗标与巨石规则由下面的静态内容测试单独锁定。
 */
function makePaymentCampaign(): Campaign {
  const greeterScript: StoryScript = {
    owner: { kind: 'event', event: 'event-greeter-pay' },
    entry: 'check-state',
    nodes: [
      {
        id: 'check-state', presentation: [], commands: [],
        exit: {
          type: 'branch',
          condition: { type: 'quest', quest: 'quest-75', status: 'accepted' },
          then: { script: 'event-greeter-pay', node: 'scene-4' },
          otherwise: { script: 'event-greeter-pay', node: 'check-money' },
        },
      },
      {
        id: 'check-money', presentation: [], commands: [],
        exit: {
          type: 'branch',
          condition: { type: 'money', atLeast: 500 },
          then: { script: 'event-greeter-pay', node: 'scene-1' },
          otherwise: { script: 'event-greeter-pay', node: 'short' },
        },
      },
      {
        id: 'scene-1', presentation: [], commands: [{ type: 'money-take', amount: 500 }],
        exit: {
          type: 'branch',
          condition: { type: 'quest', quest: 'quest-75', status: 'active' },
          then: { script: 'event-greeter-pay', node: 'scene-4' },
          otherwise: { script: 'event-greeter-pay', node: 'scene-2' },
        },
      },
      {
        id: 'scene-2', presentation: [],
        commands: [{ type: 'quest', command: { type: 'accept', quest: 'quest-75' } }],
        exit: { type: 'next', target: { script: 'event-greeter-pay', node: 'scene-3' } },
      },
      { id: 'scene-3', presentation: [], commands: [], exit: { type: 'next', target: { script: 'event-greeter-pay', node: 'scene-4' } } },
      { id: 'scene-4', presentation: [], commands: [], exit: { type: 'next', target: { script: 'event-greeter-pay', node: 'done' } } },
      {
        id: 'short', presentation: [{ type: 'dialogue', speaker: '迎宾员', text: '金币不够', actor: null }],
        commands: [], exit: { type: 'end' },
      },
      endNode('done'),
    ],
  };
  const benScript: StoryScript = {
    owner: { kind: 'event', event: 'event-ben-pay' },
    entry: 'check-state',
    nodes: [
      {
        id: 'check-state', presentation: [], commands: [],
        exit: {
          type: 'branch',
          condition: { type: 'flag', flag: BEN_PAID_FLAG },
          then: { script: 'event-ben-pay', node: 'scene-3' },
          otherwise: { script: 'event-ben-pay', node: 'check-money' },
        },
      },
      {
        id: 'check-money', presentation: [], commands: [],
        exit: {
          type: 'branch',
          condition: { type: 'money', atLeast: 300 },
          then: { script: 'event-ben-pay', node: 'scene-1' },
          otherwise: { script: 'event-ben-pay', node: 'short' },
        },
      },
      {
        id: 'scene-1', presentation: [], commands: [{ type: 'money-take', amount: 300 }],
        exit: { type: 'next', target: { script: 'event-ben-pay', node: 'scene-2' } },
      },
      {
        id: 'scene-2', presentation: [], commands: [{ type: 'flag', flag: BEN_PAID_FLAG, value: true }],
        exit: { type: 'next', target: { script: 'event-ben-pay', node: 'scene-3' } },
      },
      {
        id: 'scene-3', presentation: [], commands: [],
        exit: {
          type: 'branch',
          condition: { type: 'quest', quest: 'quest-80', status: 'active' },
          then: { script: 'event-ben-pay', node: 'scene-6' },
          otherwise: { script: 'event-ben-pay', node: 'scene-4' },
        },
      },
      {
        id: 'scene-4', presentation: [],
        commands: [{ type: 'quest', command: { type: 'accept', quest: 'quest-80' } }],
        exit: { type: 'next', target: { script: 'event-ben-pay', node: 'scene-5' } },
      },
      { id: 'scene-5', presentation: [], commands: [], exit: { type: 'next', target: { script: 'event-ben-pay', node: 'scene-6' } } },
      { id: 'scene-6', presentation: [], commands: [], exit: { type: 'next', target: { script: 'event-ben-pay', node: 'done' } } },
      {
        id: 'short', presentation: [{ type: 'dialogue', speaker: '贝恩', text: '金币不够', actor: null }],
        commands: [], exit: { type: 'end' },
      },
      endNode('done'),
    ],
  };
  const choiceEvent = (id: string, source: 'choice' | 'interaction', key: string, _script: StoryScript, extra: Record<string, unknown> = {}) => ({
    id,
    source,
    key,
    script: id,
    questIds: [],
    storyQuestIds: [],
    storyRole: 'world' as const,
    ...extra,
  });
  const startEvent = { id: 'event-start', source: 'interaction' as const, key: 'start', script: 'event-start', questIds: [], storyQuestIds: [], storyRole: 'world' as const };
  const emptyScript = (eventId: string): StoryScript => ({
    owner: { kind: 'event', event: eventId },
    entry: 'done',
    nodes: [endNode('done')],
  });
  return {
    version: 2,
    contentVersion: 1,
    start: { map: 'village', x: 32, y: 32, actor: 'hero', facing: 'south', script: 'event-start' },
    scripts: {
      'event-start': emptyScript('event-start'),
      'event-choice-zero': promptScript('event-choice-zero', 'choice-0'),
      'event-choice-one': promptScript('event-choice-one', 'choice-1'),
      'event-greeter-pay': greeterScript,
      'event-greeter-refuse': emptyScript('event-greeter-refuse'),
      'event-ben-pay': benScript,
      'event-ben-refuse': emptyScript('event-ben-refuse'),
    },
    questGroups: [{ id: 'g-payment', title: '付钱门禁', kind: 'side', questIds: ['quest-75', 'quest-80'] }],
    quests: [
      quest('quest-75', 'talk', ['event-greeter-pay']),
      quest('quest-80', 'story', ['event-ben-pay']),
    ],
    placements: [],
    entityRules: [{
      id: BOULDER_ENTITY,
      map: 'village',
      actor: 'boulder',
      characterId: 'npc-303',
      condition: { type: 'not', condition: { type: 'flag', flag: BEN_PAID_FLAG } },
    }],
    events: [
      startEvent,
      choiceEvent('event-choice-zero', 'interaction', 'ask-zero', promptScript('event-choice-zero', 'choice-0')),
      choiceEvent('event-choice-one', 'interaction', 'ask-one', promptScript('event-choice-one', 'choice-1')),
      {
        ...choiceEvent('event-greeter-pay', 'choice', 'choice-0', greeterScript),
        questIds: ['quest-75'],
        storyRole: undefined,
        repeat: true,
        condition: { type: 'all', conditions: [{ type: 'choice', choice: 'choice-0', value: 'option-0' }] },
      },
      {
        ...choiceEvent('event-greeter-refuse', 'choice', 'choice-0', emptyScript('event-greeter-refuse')),
        repeat: true,
        condition: { type: 'all', conditions: [{ type: 'choice', choice: 'choice-0', value: 'option-1' }] },
      },
      {
        ...choiceEvent('event-ben-pay', 'choice', 'choice-1', benScript),
        questIds: ['quest-80'],
        storyRole: undefined,
        repeat: true,
        condition: { type: 'all', conditions: [{ type: 'choice', choice: 'choice-1', value: 'option-0' }] },
      },
      {
        ...choiceEvent('event-ben-refuse', 'choice', 'choice-1', emptyScript('event-ben-refuse')),
        repeat: true,
        condition: { type: 'all', conditions: [{ type: 'choice', choice: 'choice-1', value: 'option-1' }] },
      },
    ],
  };
}

interface RuleWorld {
  campaign: ReturnType<typeof parseCampaign>;
  session: Session;
  director: StoryDirector;
  lines: string[];
  choose(script: string, option: 'option-0' | 'option-1'): Promise<void>;
  dispose(): void;
}

function createRuleWorld(): RuleWorld {
  const campaign = parseCampaign(makePaymentCampaign());
  const session = new Session(campaign);
  session.refresh();
  const lines: string[] = [];
  let nextChoice: 'option-0' | 'option-1' = 'option-0';
  const ui: StoryUI = {
    async dialogue(line: DialogueLine) { lines.push(line.text); },
    async choice(_prompt, options) {
      const selected = options.find(option => option.value === nextChoice);
      assert.ok(selected, `缺少选项 ${nextChoice}`);
      return selected;
    },
    async questPopup() {},
    closeDialogue() {},
    skipDialogue() {},
  };
  const presentation = { begin() {}, async execute() {}, async finish() {}, async release() {} };
  const errors: unknown[] = [];
  const director = new StoryDirector(campaign, session, ui, () => {}, presentation);
  director.onError = error => errors.push(error);
  const settle = async () => {
    for (let round = 0; round < 5; round++) {
      await new Promise<void>(resolve => setImmediate(resolve));
      await director.whenIdle();
    }
    assert.deepEqual(errors, [], '自动剧情链路不应报错');
  };
  return {
    campaign,
    session,
    director,
    lines,
    async choose(script, option) {
      lines.length = 0;
      nextChoice = option;
      assert.equal(await director.script(script), true, `选择脚本 ${script} 应播放`);
      await settle();
    },
    dispose() { director.dispose(); },
  };
}

const boulderVisible = (world: RuleWorld): boolean =>
  new SessionWorldRules(world.campaign).isActorVisible(
    world.session.storyWorld,
    'village',
    { id: BOULDER_ENTITY, actor: 'boulder', characterId: 'npc-303', authority: 'static' },
    condition => world.session.evaluateCondition(condition),
  );

const accepted = (session: Session, questId: string): boolean =>
  ['active', 'ready', 'completed'].includes(session.status(questId));

test('规则测试：错误选项不会触发付钱事件（反例）', async () => {
  const world = createRuleWorld();
  try {
    world.session.gainMoney(400);
    await world.choose('event-choice-one', 'option-1');
    assert.equal(world.session.money, 400, '错误选项不应扣钱');
    assert.equal(world.session.flags.has(BEN_PAID_FLAG), false, '错误选项不应置位协商旗标');
    assert.equal(accepted(world.session, 'quest-80'), false, '错误选项不应接取 quest-80');
    assert.equal(world.director.runtime.eventStatus('event-ben-pay'), 'idle', '错误 choice 条件不满足，付钱事件不应触发');
    assert.deepEqual(world.lines, [], '未触发付钱事件时不会走到钱不够的短剧本');

    await world.choose('event-choice-zero', 'option-1');
    assert.equal(world.session.money, 400, '迎宾员错误选项不应扣钱');
    assert.equal(accepted(world.session, 'quest-75'), false, '迎宾员错误选项不应接取 quest-75');
    assert.equal(world.director.runtime.eventStatus('event-greeter-pay'), 'idle');
  } finally {
    world.dispose();
  }
});

test('规则测试：贝恩钱不够时不扣钱、不置旗、不接任务，巨石仍可见', async () => {
  const world = createRuleWorld();
  try {
    assert.equal(world.session.money, 0);
    assert.equal(boulderVisible(world), true, '初始巨石可见');
    await world.choose('event-choice-one', 'option-0');
    assert.equal(world.session.money, 0, '没付钱不应扣钱');
    assert.equal(world.session.flags.has(BEN_PAID_FLAG), false, '没付钱不应置位协商完成旗标');
    assert.equal(accepted(world.session, 'quest-80'), false, '没付钱不应接取 quest-80');
    assert.equal(boulderVisible(world), true, '没付钱时巨石必须仍然可见');
    assert.deepEqual(world.lines, ['金币不够'], '事件通过条件触发后应走钱不够分支');
    assert.equal(world.director.runtime.eventStatus('event-ben-pay'), 'completed');
  } finally {
    world.dispose();
  }
});

test('规则测试：贝恩钱够时扣 3 银币、置位协商旗标、接取任务并移除巨石', async () => {
  const world = createRuleWorld();
  try {
    world.session.gainMoney(400);
    await world.choose('event-choice-one', 'option-0');
    assert.equal(world.session.money, 100, '应只扣掉 300 铜币');
    assert.equal(world.session.flags.has(BEN_PAID_FLAG), true, '付钱后应置位协商完成旗标');
    assert.equal(accepted(world.session, 'quest-80'), true, '付钱后应接取 quest-80');
    assert.equal(boulderVisible(world), false, '付钱后巨石应消失');
    assert.equal(world.director.runtime.eventStatus('event-ben-pay'), 'completed');
  } finally {
    world.dispose();
  }
});

test('规则测试：边境迎宾员钱不够时不扣钱、不接取 quest-75', async () => {
  const world = createRuleWorld();
  try {
    await world.choose('event-choice-zero', 'option-0');
    assert.equal(world.session.money, 0, '没付钱不应扣钱');
    assert.equal(accepted(world.session, 'quest-75'), false, '没付钱不应接取 quest-75');
    assert.deepEqual(world.lines, ['金币不够'], '事件通过条件触发后应走钱不够分支');
    assert.equal(world.director.runtime.eventStatus('event-greeter-pay'), 'completed');
  } finally {
    world.dispose();
  }
});

test('规则测试：边境迎宾员钱够时扣 5 银币并接取 quest-75', async () => {
  const world = createRuleWorld();
  try {
    world.session.gainMoney(600);
    await world.choose('event-choice-zero', 'option-0');
    assert.equal(world.session.money, 100, '应只扣掉 500 铜币');
    assert.equal(accepted(world.session, 'quest-75'), true, '付钱后 quest-75 应已接取');
    assert.equal(world.director.runtime.eventStatus('event-greeter-pay'), 'completed');
  } finally {
    world.dispose();
  }
});

test('规则测试：贝恩已付过钱后再选择不会重复扣钱', async () => {
  const world = createRuleWorld();
  try {
    world.session.gainMoney(600);
    await world.choose('event-choice-one', 'option-0');
    assert.equal(world.session.money, 300, '第一次应付 3 银币');
    assert.equal(world.session.flags.has(BEN_PAID_FLAG), true);

    await world.choose('event-choice-one', 'option-0');
    assert.equal(world.session.money, 300, '已付过钱后再次触发不应重复扣钱');
    assert.equal(world.session.flags.has(BEN_PAID_FLAG), true);
    assert.equal(accepted(world.session, 'quest-80'), true);
  } finally {
    world.dispose();
  }
});

test('规则测试：边境迎宾员已接取 quest-75 后再选择不会重复扣钱', async () => {
  const world = createRuleWorld();
  try {
    world.session.gainMoney(1000);
    await world.choose('event-choice-zero', 'option-0');
    assert.equal(world.session.money, 500, '第一次应付 5 银币');

    await world.choose('event-choice-zero', 'option-0');
    assert.equal(world.session.money, 500, '已接取 quest-75 后再次触发不应重复扣钱');
    assert.equal(accepted(world.session, 'quest-75'), true);
  } finally {
    world.dispose();
  }
});

test('规则测试：贝恩钱不够后凑够钱可以再次付钱', async () => {
  const world = createRuleWorld();
  try {
    await world.choose('event-choice-one', 'option-0');
    assert.equal(world.session.flags.has(BEN_PAID_FLAG), false, '第一次钱不够，协商旗标保持未置位');
    assert.equal(boulderVisible(world), true);

    world.session.gainMoney(300);
    await world.choose('event-choice-one', 'option-0');
    assert.equal(world.session.money, 0, '凑够钱后应扣掉 3 银币');
    assert.equal(world.session.flags.has(BEN_PAID_FLAG), true, '凑够钱后应置位协商完成旗标');
    assert.equal(accepted(world.session, 'quest-80'), true);
    assert.equal(boulderVisible(world), false);
  } finally {
    world.dispose();
  }
});

test('规则测试：边境迎宾员钱不够后凑够钱可以再次付钱', async () => {
  const world = createRuleWorld();
  try {
    await world.choose('event-choice-zero', 'option-0');
    assert.equal(accepted(world.session, 'quest-75'), false, '第一次钱不够，不应接取 quest-75');

    world.session.gainMoney(500);
    await world.choose('event-choice-zero', 'option-0');
    assert.equal(world.session.money, 0, '凑够钱后应扣掉 5 银币');
    assert.equal(accepted(world.session, 'quest-75'), true, '凑够钱后应接取 quest-75');
  } finally {
    world.dispose();
  }
});

const rawCampaign = parseCampaign(JSON.parse(
  readFileSync(new URL('../public/content/campaign.json', import.meta.url), 'utf8'),
));

const node = (script: string, id: string): StoryNode => {
  const entry = rawCampaign.scripts[script]?.nodes.find(candidate => candidate.id === id);
  assert.ok(entry, `缺少节点 ${script}/${id}`);
  return entry;
};

const branch = (script: string, id: string): StoryCondition => {
  const exit = node(script, id).exit;
  assert.equal(exit.type, 'branch', `${script}/${id} 应为分支节点`);
  if (exit.type !== 'branch') throw new Error('unreachable');
  return exit.condition;
};

test('静态内容：真实付钱事件的条件、命令、旗标与巨石规则保持锁定', () => {
  const event = (id: string) => {
    const found = rawCampaign.events.find(candidate => candidate.id === id);
    assert.ok(found, `缺少事件 ${id}`);
    return found;
  };

  assert.deepEqual(event('event-126').condition, {
    type: 'all', conditions: [{ type: 'choice', choice: 'choice-0', value: 'option-0' }],
  });
  assert.equal(event('event-126').source, 'choice');
  assert.equal(event('event-126').key, 'choice-0');
  assert.equal(event('event-126').repeat, true);
  assert.deepEqual(event('event-127').condition, {
    type: 'all', conditions: [{ type: 'choice', choice: 'choice-0', value: 'option-1' }],
  });
  assert.equal(event('event-128').source, 'near');
  assert.equal(event('event-128').near, 'story-tout-be9354dd');
  assert.equal(event('event-128').nearCharacterId, 'npc-240');
  assert.deepEqual(event('event-137').condition, {
    type: 'all', conditions: [{ type: 'quest', quest: 'quest-79', status: 'completed' }],
  });
  assert.deepEqual(event('event-138').condition, {
    type: 'all', conditions: [{ type: 'choice', choice: 'choice-1', value: 'option-0' }],
  });
  assert.equal(event('event-138').source, 'choice');
  assert.equal(event('event-138').key, 'choice-1');
  assert.equal(event('event-138').repeat, true);
  assert.deepEqual(event('event-139').condition, {
    type: 'all', conditions: [{ type: 'choice', choice: 'choice-1', value: 'option-1' }],
  });

  assert.deepEqual(branch('event-126', 'check-state-126'), {
    type: 'quest', quest: 'quest-75', status: 'accepted',
  });
  assert.deepEqual(branch('event-126', 'check-money-126'), { type: 'money', atLeast: 500 });
  assert.deepEqual(node('event-126', 'scene-1').commands, [{ type: 'money-take', amount: 500 }]);
  assert.deepEqual(node('event-126', 'scene-2').commands, [
    { type: 'quest', command: { type: 'accept', quest: 'quest-75' } },
  ]);
  assert.deepEqual(node('event-126', 'short-126').commands, []);
  assert.ok(rawCampaign.scripts['event-127']?.nodes.every(entry => entry.commands.length === 0));

  assert.deepEqual(branch('event-138', 'check-state-138'), {
    type: 'flag', flag: BEN_PAID_FLAG,
  });
  assert.deepEqual(branch('event-138', 'check-money-138'), { type: 'money', atLeast: 300 });
  assert.deepEqual(node('event-138', 'scene-1').commands, [{ type: 'money-take', amount: 300 }]);
  assert.deepEqual(node('event-138', 'scene-2').commands, [{ type: 'flag', flag: BEN_PAID_FLAG, value: true }]);
  assert.deepEqual(node('event-138', 'scene-4').commands, [
    { type: 'quest', command: { type: 'accept', quest: 'quest-80' } },
  ]);
  assert.deepEqual(node('event-138', 'scene-8').commands, [{ type: 'flag', flag: BEN_PAID_FLAG, value: true }]);
  assert.deepEqual(node('event-138', 'scene-10').commands, [
    { type: 'quest', command: { type: 'accept', quest: 'quest-80' } },
  ]);
  assert.deepEqual(node('event-138', 'short-138').commands, []);
  assert.ok(rawCampaign.scripts['event-139']?.nodes.every(entry => entry.commands.length === 0));

  const choiceExit = (script: string, id: string) => {
    const exit = node(script, id).exit;
    assert.equal(exit.type, 'choice');
    if (exit.type !== 'choice') throw new Error('unreachable');
    return exit;
  };
  assert.equal(choiceExit('event-137', 'choice-4').choice, 'choice-1');
  assert.deepEqual(Object.keys(choiceExit('event-137', 'choice-4').cases).sort(), ['option-0', 'option-1']);
  assert.equal(choiceExit('event-128', 'choice-2').choice, 'choice-0');
  assert.deepEqual(Object.keys(choiceExit('event-128', 'choice-2').cases).sort(), ['option-0', 'option-1']);

  const boulder = rawCampaign.entityRules?.find(rule => rule.id === 'entity-vis:pendrik-village-14276a64:npc-303');
  assert.ok(boulder, '缺少潘德利村旧宅入口路障规则');
  assert.deepEqual(boulder.condition, {
    type: 'not', condition: { type: 'flag', flag: BEN_PAID_FLAG },
  });
  assert.equal(boulder.map, 'pendrik-village-14276a64');
  assert.equal(boulder.characterId, 'npc-303');
});
