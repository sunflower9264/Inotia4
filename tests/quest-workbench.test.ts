import test from 'node:test';
import assert from 'node:assert/strict';
import type { BattleCatalog } from '../src/domain/battle.ts';
import type { Campaign, CampaignQuest } from '../src/domain/campaign.ts';
import type { WorldIndex } from '../src/domain/content.ts';
import type { ItemCatalog } from '../src/domain/items.ts';
import type { StoryEvent, StoryScript } from '../src/domain/story-graph.ts';
import {
  buildQuestDetail,
  buildQuestWorkbench,
  buildWorldStoryDetail,
  sortEventsChronologically,
} from '../tools/warrior-viewer/quest-model.ts';
import {
  dialogueSpeakerLabel,
  renderScript,
  storyConditionText,
  type DialogueBlock,
  type ScriptBlock,
} from '../tools/warrior-viewer/quest-script.ts';

function createQuestFixture() {
  const world = {
    version: 1,
    maps: [
      { id: 'starter-town', name: '新手村', file: 'content/maps/starter-town.json' },
      { id: 'starter-field', name: '新手郊外', file: 'content/maps/starter-field.json' },
    ],
    actors: {
      hero: { id: 'hero', name: '冒险者' },
      'npc-guide': { id: 'npc-guide', name: '向导艾琳' },
      'npc-merchant': { id: 'npc-merchant', name: '杂货商' },
    },
    portraits: {},
    props: [],
  } as unknown as WorldIndex;

  const items = {
    items: {
      'slime-core': { id: 'slime-core', name: '史莱姆核心', kind: 'material', level: 1 },
      'health-potion': { id: 'health-potion', name: '生命药水', kind: 'consumable', level: 1 },
      'iron-sword': { id: 'iron-sword', name: '铁剑', kind: 'sword', level: 3 },
    },
  } as unknown as ItemCatalog;

  const battle = {
    classes: [{ id: 'vanguard', name: '先锋', skills: [] }],
    skills: {},
    attackEffects: {},
    enemies: [
      { id: 'slime-scout', name: '侦察史莱姆' },
      { id: 'slime-chief', name: '史莱姆首领' },
    ],
  } as unknown as BattleCatalog;

  const campaign: Campaign = {
    version: 2,
    contentVersion: 1,
    start: { map: 'starter-town', x: 64, y: 64, actor: 'hero', facing: 'south', script: 'event-world-intro' },
    questGroups: [
      { id: 'group-main', title: '启程篇', kind: 'main', questIds: ['quest-starter-01', 'quest-starter-02'] },
      { id: 'group-side', title: '村落委托', kind: 'side', questIds: ['quest-side-01'] },
    ],
    quests: [
      {
        id: 'quest-starter-01',
        groupId: 'group-main',
        eventIds: ['event-field-ambush'],
        nextQuestIds: ['quest-starter-02'],
        storyEventIds: [],
        title: '清理郊外史莱姆',
        description: '前往新手郊外击败史莱姆并带回核心。',
        giver: 'npc-guide',
        offerScript: 'offer:quest-starter-01',
        completeScript: 'complete:quest-starter-01',
        guidance: { available: '找向导艾琳接取任务', active: '前往新手郊外清理史莱姆' },
        goals: [
          { id: 'kill-slime', kind: 'defeat', target: 'slime-scout', quantity: 2, label: '击败侦察史莱姆' },
          { id: 'collect-core', kind: 'item', target: 'slime-core', quantity: 1, label: '收集史莱姆核心' },
        ],
        completion: 'talk',
        progressText: '郊外的史莱姆还在骚扰商路。',
        completeText: '干得漂亮，收下这把铁剑吧！',
        rewards: { experience: 100, money: 50, items: [{ item: 'iron-sword', quantity: 1 }] },
      },
      {
        id: 'quest-starter-02',
        groupId: 'group-main',
        eventIds: [],
        nextQuestIds: [],
        storyEventIds: [],
        title: '讨伐首领',
        description: '击败郊外深处的史莱姆首领。',
        giver: 'npc-guide',
        completeScript: 'complete:quest-starter-02',
        availableWhen: { type: 'quest', quest: 'quest-starter-01', status: 'completed' },
        guidance: { available: '自动接取', active: '击败史莱姆首领' },
        goals: [
          { id: 'kill-chief', kind: 'defeat', target: 'slime-chief', quantity: 1, label: '击败史莱姆首领' },
        ],
        completion: 'talk',
        progressText: '首领就在郊外深处。',
        completeText: '新手郊外终于恢复了宁静。',
        rewards: { experience: 250, money: 120, items: [] },
      },
      {
        id: 'quest-side-01',
        groupId: 'group-side',
        eventIds: [],
        nextQuestIds: [],
        storyEventIds: [],
        title: '收集补给药水',
        description: '帮杂货商确认药水库存。',
        giver: 'npc-merchant',
        completeScript: 'complete:quest-side-01',
        guidance: { available: '找杂货商对话', active: '带回一瓶生命药水' },
        goals: [
          { id: 'bring-potion', kind: 'item', target: 'health-potion', quantity: 1 },
        ],
        completion: 'talk',
        progressText: '有生命药水的话请带来给我。',
        completeText: '黑暗悄然退去，旅程正式开始。',
        rewards: { experience: 0, money: 30, items: [] },
      },
    ],
    placements: [],
    itemDropRules: [
      {
        id: 'drop-slime-core',
        item: 'slime-core',
        quantity: 1,
        condition: { type: 'event', event: 'world-intro', status: 'completed' },
      },
    ],
    events: [
      {
        id: 'world-intro',
        source: 'map-entry',
        map: 'starter-town',
        script: 'event-world-intro',
        questIds: [],
        storyQuestIds: [],
        storyRole: 'world',
      },
      {
        id: 'event-field-ambush',
        source: 'region',
        map: 'starter-field',
        region: { x: 16, y: 16, width: 64, height: 64 },
        condition: { type: 'quest', quest: 'quest-starter-01', status: 'active' },
        script: 'event-field-ambush',
        questIds: ['quest-starter-01'],
        storyQuestIds: [],
      },
    ],
    scripts: {
      'event-world-intro': {
        owner: { kind: 'event', event: 'world-intro' },
        entry: 'n1',
        nodes: [{
          id: 'n1',
          presentation: [
            { type: 'dialogue', speaker: '', actor: null, portrait: null, presentation: 'narration', text: '微风拂过新手村广场。' },
          ],
          commands: [{ type: 'flag', flag: 'saw-town-intro', value: true }],
          exit: { type: 'end' },
        }],
      },
      'offer:quest-starter-01': {
        owner: { kind: 'quest', quest: 'quest-starter-01', role: 'offer' },
        entry: 'ask',
        nodes: [
          {
            id: 'ask',
            presentation: [
              { type: 'dialogue', speaker: '向导艾琳', actor: 'npc-guide', text: '郊外出现了一群史莱姆，能帮个忙吗？' },
              {
                type: 'choice',
                prompt: '是否接受委托？',
                options: [
                  { value: 'yes', label: '没问题，交给我', lines: [] },
                  { value: 'no', label: '稍后再说', lines: [] },
                ],
              },
            ],
            commands: [],
            exit: {
              type: 'choice',
              choice: 'accept-slime',
              cases: {
                yes: { script: 'offer:quest-starter-01', node: 'accepted' },
                no: { script: 'offer:quest-starter-01', node: 'declined' },
              },
            },
          },
          {
            id: 'accepted',
            presentation: [{ type: 'dialogue', speaker: '向导艾琳', actor: 'npc-guide', text: '太好了，路上小心！' }],
            commands: [{ type: 'quest', command: { type: 'accept', quest: 'quest-starter-01' } }],
            exit: { type: 'end' },
          },
          {
            id: 'declined',
            presentation: [],
            commands: [],
            exit: { type: 'end' },
          },
        ],
      },
      'event-field-ambush': {
        owner: { kind: 'event', event: 'event-field-ambush' },
        entry: 'ambush',
        nodes: [
          {
            id: 'ambush',
            presentation: [{ type: 'dialogue', speaker: '冒险者', actor: 'hero', text: '前方有伏击！' }],
            commands: [],
            exit: {
              type: 'waitEncounter',
              encounter: {
                id: 'enc-field-slimes',
                map: 'starter-field',
                status: 'prepared',
                spawns: [{ id: 's1', enemyId: 'slime-scout', x: 64, y: 64 }],
              },
              outcomes: {
                won: { script: 'event-field-ambush', node: 'after' },
              },
            },
          },
          {
            id: 'after',
            presentation: [{ type: 'dialogue', speaker: '', actor: null, portrait: null, presentation: 'narration', text: '击退了史莱姆伏击。' }],
            commands: [{ type: 'exp-give', amount: 25 }],
            exit: { type: 'end' },
          },
        ],
      },
      'complete:quest-starter-01': {
        owner: { kind: 'quest', quest: 'quest-starter-01', role: 'complete' },
        entry: 'done',
        nodes: [{
          id: 'done',
          presentation: [{ type: 'dialogue', speaker: '向导艾琳', actor: 'npc-guide', text: '干得漂亮，收下这把铁剑吧！' }],
          commands: [
            { type: 'quest', command: { type: 'complete', quest: 'quest-starter-01' } },
            { type: 'quest', command: { type: 'accept', quest: 'quest-starter-02' } },
          ],
          exit: { type: 'end' },
        }],
      },
      'complete:quest-starter-02': {
        owner: { kind: 'quest', quest: 'quest-starter-02', role: 'complete' },
        entry: 'done',
        nodes: [{
          id: 'done',
          presentation: [{ type: 'dialogue', speaker: '', actor: null, portrait: null, presentation: 'narration', text: '新手郊外终于恢复了宁静。' }],
          commands: [{ type: 'quest', command: { type: 'complete', quest: 'quest-starter-02' } }],
          exit: { type: 'end' },
        }],
      },
      'complete:quest-side-01': {
        owner: { kind: 'quest', quest: 'quest-side-01', role: 'complete' },
        entry: 'done',
        nodes: [{
          id: 'done',
          presentation: [{ type: 'dialogue', speaker: '', actor: null, portrait: null, presentation: 'screen', text: '黑暗悄然退去，旅程正式开始。' }],
          commands: [{ type: 'quest', command: { type: 'complete', quest: 'quest-side-01' } }],
          exit: { type: 'end' },
        }],
      },
    },
  };

  return { campaign, world, items, battle };
}

function collectBlocks(blocks: readonly ScriptBlock[]): ScriptBlock[] {
  const result: ScriptBlock[] = [];
  for (const block of blocks) {
    result.push(block);
    if (block.type === 'branch') {
      result.push(...collectBlocks(block.then), ...collectBlocks(block.otherwise));
    }
  }
  return result;
}

test('quest workbench indexes main quests, side quests, prerequisite chains, world story groups, and item drop rules dynamically', () => {
  const { campaign, world, items, battle } = createQuestFixture();
  const workbench = buildQuestWorkbench(campaign, world, items, battle);

  assert.equal(workbench.total.quests, 3);
  assert.equal(workbench.total.main, 2);
  assert.equal(workbench.total.side, 1);
  assert.equal(workbench.total.worldEvents, 1);
  assert.equal(workbench.total.worldGroups, 1);
  assert.equal(workbench.total.itemDropRules, 1);
  assert.equal(workbench.total.orderIssues, 0);

  const q1 = buildQuestDetail(workbench, 1)!;
  assert.equal(q1.summary.id, 'quest-starter-01');
  assert.equal(q1.summary.kind, 'main');
  assert.equal(q1.texts.completeTextStatus, 'npc-dialogue');
  assert.ok(q1.accept.cards.some(card => card.kind === 'offer-script' && card.hasDedicatedDialogue));
  assert.equal(q1.during.events.length, 1);
  assert.ok(q1.relations.next.some(link => link.order === 2 && link.title === '讨伐首领'));

  const q2 = buildQuestDetail(workbench, 2)!;
  assert.equal(q2.summary.id, 'quest-starter-02');
  assert.equal(q2.texts.completeTextStatus, 'narration');
  assert.ok(q2.accept.cards.some(card => card.kind === 'offer-script' && card.label.includes('清理郊外史莱姆')));
  assert.ok(q2.relations.previous.some(link => link.order === 1 && link.title === '清理郊外史莱姆'));

  const q3 = buildQuestDetail(workbench, 3)!;
  assert.equal(q3.summary.id, 'quest-side-01');
  assert.equal(q3.summary.kind, 'side');
  assert.equal(q3.texts.completeTextStatus, 'screen-narration');
  assert.ok(q3.accept.cards.some(card => card.kind === 'giver-fallback'));

  const worldGroup = workbench.worldGroups[0]!;
  const worldDetail = buildWorldStoryDetail(workbench, worldGroup.key)!;
  assert.equal(worldDetail.events.length, 1);
  assert.equal(worldDetail.dropRules.length, 1);
  assert.equal(worldDetail.dropRules[0]!.itemName, '史莱姆核心');
});

test('script rendering formats dialogue speakers, narrations, choices, encounters, and exp-give without leaking raw IDs', () => {
  const { campaign, world, items, battle } = createQuestFixture();
  const workbench = buildQuestWorkbench(campaign, world, items, battle);

  assert.equal(dialogueSpeakerLabel({ speaker: '主角', presentation: undefined }), '主角');
  assert.equal(dialogueSpeakerLabel({ speaker: '', presentation: 'narration' }), '系统旁白');
  assert.equal(dialogueSpeakerLabel({ speaker: '', presentation: 'screen' }), '黑幕旁白');
  assert.equal(dialogueSpeakerLabel({ speaker: '', presentation: undefined }), '旁白');

  const ambush = renderScript('event-field-ambush', campaign, workbench.names);
  const allBlocks = collectBlocks(ambush.blocks);
  const dialogues = allBlocks.filter((b): b is DialogueBlock => b.type === 'dialogue');
  assert.ok(dialogues.some(d => d.speaker === '冒险者'));
  assert.ok(dialogues.some(d => d.presentation === 'narration'));
  const effects = allBlocks.filter(b => b.type === 'effect');
  assert.ok(effects.some(e => e.text.includes('25') && e.text.includes('经验')));

  const cond = storyConditionText(
    { type: 'encounter', encounter: 'enc-field-slimes', status: 'won' },
    workbench.names,
    workbench.index.encounterLabels,
  );
  assert.ok(!cond.includes('enc-field-slimes'), `不应暴露内部遭遇 ID：${cond}`);
});

test('quest workbench handles minimal campaigns with zero world events cleanly', () => {
  const { campaign, world, items, battle } = createQuestFixture();
  const minimal: Campaign = {
    ...campaign,
    events: campaign.events.filter(e => e.storyRole !== 'world'),
    itemDropRules: [],
  };
  const workbench = buildQuestWorkbench(minimal, world, items, battle);
  assert.equal(workbench.total.worldEvents, 0);
  assert.equal(workbench.total.worldGroups, 0);
  assert.equal(workbench.worldGroups.length, 0);
  assert.equal(buildWorldStoryDetail(workbench, 'nonexistent'), undefined);
});

test('completion text statuses distinguish npc-dialogue, narration, screen-narration, rewritten, missing, and not-wired', () => {
  const { campaign, world, items, battle } = createQuestFixture();
  const extraQuests: CampaignQuest[] = [
    {
      id: 'quest-rewritten',
      groupId: 'group-side',
      eventIds: [],
      nextQuestIds: [],
      storyEventIds: [],
      title: '改写测试',
      description: '测试改写态。',
      giver: 'npc-guide',
      completeScript: 'complete:quest-rewritten',
      guidance: { available: '', active: '' },
      goals: [],
      completion: 'talk',
      progressText: '',
      completeText: '原始登记文案。',
    },
    {
      id: 'quest-not-wired',
      groupId: 'group-side',
      eventIds: [],
      nextQuestIds: [],
      storyEventIds: [],
      title: '未接入测试',
      description: '测试未接入态。',
      giver: 'npc-guide',
      completeScript: 'complete:quest-not-wired',
      guidance: { available: '', active: '' },
      goals: [],
      completion: 'talk',
      progressText: '',
      completeText: '登记了文案但脚本无对白。',
    },
    {
      id: 'quest-missing',
      groupId: 'group-side',
      eventIds: [],
      nextQuestIds: [],
      storyEventIds: [],
      title: '缺省测试',
      description: '测试无文案。',
      giver: 'npc-guide',
      guidance: { available: '', active: '' },
      goals: [],
      completion: 'talk',
      progressText: '',
      completeText: '',
    },
  ];
  campaign.quests.push(...extraQuests);
  campaign.questGroups[1]!.questIds.push('quest-rewritten', 'quest-not-wired', 'quest-missing');
  campaign.scripts['complete:quest-rewritten'] = {
    owner: { kind: 'quest', quest: 'quest-rewritten', role: 'complete' },
    entry: 'n1',
    nodes: [{
      id: 'n1',
      presentation: [{ type: 'dialogue', speaker: '向导艾琳', actor: 'npc-guide', text: '完全不同的改写对白。' }],
      commands: [{ type: 'quest', command: { type: 'complete', quest: 'quest-rewritten' } }],
      exit: { type: 'end' },
    }],
  };
  campaign.scripts['complete:quest-not-wired'] = {
    owner: { kind: 'quest', quest: 'quest-not-wired', role: 'complete' },
    entry: 'n1',
    nodes: [{
      id: 'n1',
      presentation: [],
      commands: [{ type: 'quest', command: { type: 'complete', quest: 'quest-not-wired' } }],
      exit: { type: 'end' },
    }],
  };

  const workbench = buildQuestWorkbench(campaign, world, items, battle);
  assert.equal(buildQuestDetail(workbench, 4)!.texts.completeTextStatus, 'rewritten');
  assert.equal(buildQuestDetail(workbench, 5)!.texts.completeTextStatus, 'not-wired');
  assert.equal(buildQuestDetail(workbench, 6)!.texts.completeTextStatus, 'missing');
});

test('sortEventsChronologically handles dependency cycles deterministically without dropping events', () => {
  const { campaign } = createQuestFixture();
  const emptyScript = (id: string): StoryScript => ({
    owner: { kind: 'event', event: id },
    entry: 'n1',
    nodes: [{ id: 'n1', presentation: [], commands: [], exit: { type: 'end' } }],
  });
  const makeEvent = (id: string, dep?: string): StoryEvent => ({
    id,
    source: 'event',
    script: id,
    questIds: [],
    storyQuestIds: [],
    ...(dep ? { condition: { type: 'event', event: dep, status: 'completed' } } : {}),
  } as StoryEvent);

  const syntheticEvents: StoryEvent[] = [
    makeEvent('event-5'),
    {
      id: 'event-10',
      source: 'event',
      script: 'event-10',
      questIds: [],
      storyQuestIds: [],
      condition: {
        type: 'all',
        conditions: [
          { type: 'event', event: 'event-5', status: 'completed' },
          { type: 'event', event: 'event-30', status: 'completed' },
          { type: 'event', event: 'event-10', status: 'completed' },
        ],
      },
    } as StoryEvent,
    makeEvent('event-20', 'event-10'),
    makeEvent('event-30', 'event-20'),
    makeEvent('event-40', 'event-30'),
  ];
  const scripts: Record<string, StoryScript> = {};
  for (const event of syntheticEvents) scripts[event.id] = emptyScript(event.id);

  const syntheticSortCampaign = { ...campaign, events: syntheticEvents, scripts };
  const eventById = new Map(syntheticEvents.map(event => [event.id, event]));
  const index = { campaign: syntheticSortCampaign, eventById };

  const orderA = sortEventsChronologically(['event-40', 'event-30', 'event-20', 'event-10', 'event-5'], index);
  const orderB = sortEventsChronologically(['event-20', 'event-5', 'event-40', 'event-10', 'event-30'], index);

  assert.deepEqual(orderA, ['event-5', 'event-10', 'event-20', 'event-30', 'event-40']);
  assert.deepEqual(orderB, orderA);
});
