import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { CampaignQuest } from '../src/domain/campaign.ts';
import type { StoryCondition } from '../src/domain/story-condition.ts';
import { loadOfficialQuestContent } from './support/story-test-runtime.ts';

const content = loadOfficialQuestContent();
const campaign = content.campaign;

function questOf(id: string): CampaignQuest {
  const quest = campaign.quests.find(entry => entry.id === id);
  assert.ok(quest, `任务不存在：${id}`);
  return quest;
}

function eventOf(id: string) {
  const event = campaign.events.find(entry => entry.id === id);
  assert.ok(event, `事件不存在：${id}`);
  return event;
}

const SIDE_QUESTS = [
  'quest-37','quest-42','quest-66','quest-67','quest-69','quest-72','quest-73','quest-89','quest-92','quest-94',
  'quest-130','quest-132','quest-169','quest-170','quest-171','quest-173','quest-181','quest-222','quest-225','quest-227',
  'quest-228','quest-229','quest-231','quest-232','quest-278','quest-279','quest-280','quest-281','quest-282','quest-299',
  'quest-300','quest-303','quest-359','quest-361','quest-469','quest-470','quest-471','quest-475','quest-476','quest-477',
  'quest-478','quest-479','quest-483',
];

test('单次支线静态契约：43 条任务保留原版非空完成台词', () => {
  assert.equal(SIDE_QUESTS.length, 43);
  for (const questId of SIDE_QUESTS) {
    const quest = questOf(questId);
    assert.equal(typeof quest.completeText, 'string', `${questId} 保留原版完成台词`);
    assert.ok(quest.completeText!.length > 0, `${questId} 完成台词非空`);
  }
});

test('单次支线静态契约：浓雾村庄 6 条支线不提前剧透且 7 条任务掉落必掉', () => {
  for (const questId of ['quest-359', 'quest-361', 'quest-469', 'quest-470', 'quest-471', 'quest-483']) {
    const script = JSON.stringify(campaign.scripts[`offer:${questId}`]) + JSON.stringify(campaign.scripts[`complete:${questId}`]);
    assert.equal(script.includes('诅咒'), false, `${questId} 不可提前剧透村庄诅咒`);
    assert.equal(script.includes('走不出去'), false, `${questId} 不可提前剧透村庄真相`);
  }

  const drops = JSON.parse(readFileSync(new URL('../public/content/drops.json', import.meta.url), 'utf8')) as {
    questItems: Record<string, { item: string; threshold: number }[]>;
  };
  const threshold = (enemyId: string, item: string) =>
    drops.questItems[enemyId]?.find(rule => rule.item === item)?.threshold;
  const guaranteed: readonly [string, string][] = [
    ['enemy-cave-mouse-1', 'cave-mice-meat'],
    ['enemy-death-stalker-scorpion-1', 'gray-scorpion-s-tail'],
    ['enemy-gray-scorpion-1', 'gray-scorpion-s-tail'],
    ['enemy-red-winged-bat-1', 'bat-meat'],
    ['enemy-mine-bats-1', 'bat-meat'],
    ['enemy-rednosed-swamp-turtle-1', 'swamp-turtle-s-eggs'],
    ['enemy-swamp-turtle-1', 'swamp-turtle-s-eggs'],
  ];
  for (const [enemyId, item] of guaranteed) {
    assert.equal(threshold(enemyId, item), 100, `${enemyId} 的 ${item} 必须 100% 掉落`);
  }
});

const GUARDED_ENEMIES: readonly { questId: string; map: string; enemyId: string; condition: StoryCondition }[] = [
  {
    questId: 'quest-73',
    map: 'mine-undergrounds-b3-36207370',
    enemyId: 'enemy-starving-maggots-1',
    condition: { type: 'not', condition: { type: 'quest', quest: 'quest-73', status: 'active' } },
  },
  {
    questId: 'quest-169',
    map: 'training-dungeon-two',
    enemyId: 'enemy-enraged-shrubber-1',
    condition: {
      type: 'all',
      conditions: [
        { type: 'flag', flag: 'story:state:ch1-barricade-cleared' },
        { type: 'not', condition: { type: 'quest', quest: 'quest-490', status: 'accepted' } },
        { type: 'not', condition: { type: 'quest', quest: 'quest-169', status: 'active' } },
      ],
    },
  },
  {
    questId: 'quest-171',
    map: 'closed-dungeon-2-563efc16',
    enemyId: 'enemy-vicious-ghost-1',
    condition: {
      type: 'all',
      conditions: [
        { type: 'not', condition: { type: 'quest', quest: 'quest-495', status: 'accepted' } },
        { type: 'not', condition: { type: 'quest', quest: 'quest-171', status: 'active' } },
      ],
    },
  },
  {
    questId: 'quest-225',
    map: 'piolren-meadows-5-0f858895',
    enemyId: 'enemy-jeff-the-wanted-criminal-1',
    condition: { type: 'not', condition: { type: 'quest', quest: 'quest-225', status: 'active' } },
  },
  {
    questId: 'quest-232',
    map: 'western-deponin-9159ab84',
    enemyId: 'enemy-poisonous-forest-spider-1',
    condition: { type: 'not', condition: { type: 'quest', quest: 'quest-232', status: 'active' } },
  },
  {
    questId: 'quest-359',
    map: 'mist-forest-2-3df7a201',
    enemyId: 'enemy-cannibal-grauple-1',
    condition: { type: 'not', condition: { type: 'quest', quest: 'quest-359', status: 'active' } },
  },
  {
    questId: 'quest-478',
    map: 'beacon-hill-floor-2-62359518',
    enemyId: 'enemy-lunatic-white-goblin-warrior-1',
    condition: { type: 'not', condition: { type: 'quest', quest: 'quest-478', status: 'active' } },
  },
];

test('单次支线静态契约：7 处原生精英在任务进行中暂隐、完成后恢复', () => {
  for (const guarded of GUARDED_ENEMIES) {
    const rules = (campaign.enemyRules ?? []).filter(
      rule => rule.map === guarded.map && rule.enemyId === guarded.enemyId,
    );
    assert.equal(rules.length, 1, `${guarded.questId} 应对 ${guarded.map} 的 ${guarded.enemyId} 声明一条暂隐规则`);
    assert.deepEqual(
      rules[0]!.condition,
      guarded.condition,
      `${guarded.questId} 进行中 ${guarded.enemyId} 必须暂隐，完成后恢复`,
    );
  }
});

test('单次支线静态契约：quest-42 原地结清事件、完成台词与奖励', () => {
  const quest = questOf('quest-42');
  const event = eventOf('event-p7-q42-settle');
  assert.equal(event.source, 'quest');
  assert.equal(event.script, 'event-p7-q42-settle');
  assert.deepEqual(event.condition, {
    type: 'all',
    conditions: [{ type: 'quest', quest: 'quest-42', status: 'ready' }],
  });
  assert.deepEqual(event.place, { type: 'current' });

  const script = campaign.scripts[event.script]!;
  const settleNode = script.nodes.find(node =>
    node.commands.some(command =>
      command.type === 'quest'
      && command.command.type.endsWith('complete')
      && 'quest' in command.command
      && command.command.quest === 'quest-42'));
  assert.ok(settleNode, 'quest-42 的 ready 事件必须原地结算任务');
  const texts = settleNode.presentation.flatMap(action => action.type === 'dialogue' ? [action.text] : []);
  assert.ok(texts.includes(quest.completeText!), '原地结清节点应逐字播放作者完成台词');
  assert.deepEqual(quest.rewards, {
    experience: 1830,
    money: 0,
    items: [{ item: 'healing-potion-s', quantity: 3 }],
  });
});

test('单次支线静态契约：quest-280 遭遇战不含 quest-248 捕获目标', () => {
  const event = eventOf('event-p7-q280-cacti');
  const script = campaign.scripts[event.script]!;
  const spawns = script.nodes.flatMap(node =>
    node.exit.type === 'waitEncounter' ? node.exit.encounter.spawns.map(spawn => spawn.enemyId) : [],
  );
  assert.deepEqual([...new Set(spawns)], ['enemy-snow-cactus-1']);
  assert.equal(script.nodes.some(node =>
    node.exit.type === 'waitEncounter' && node.exit.encounter.spawns.some(spawn => spawn.enemyId === 'enemy-jagged-teeth-rats-1'),
  ), false, 'quest-280 遭遇战不得混入 quest-248 捕获目标');
});

const CAPTURE_TARGET_CHANGES: readonly { questId: string; changes: NonNullable<CampaignQuest['targetChanges']> }[] = [
  {
    questId: 'quest-92',
    changes: [{
      goal: 'objective',
      enemyId: 'enemy-trained-battle-turtle-1',
      actor: 'story-trained-battle-turtle-ab6187c8',
      removeAfterInteraction: true,
      changedText: '',
      interactText: '成功捕获战斗乌龟。',
      captureBelowPercent: 30,
    }],
  },
  {
    questId: 'quest-94',
    changes: [
      {
        goal: 'objective',
        enemyId: 'enemy-black-rattlesnake-1',
        actor: 'story-black-rattlesnake-ad67c0ea',
        removeAfterInteraction: true,
        changedText: '嘘！嘘！',
        interactText: '抓到了黑色响尾蛇。',
        captureBelowPercent: 30,
      },
      {
        goal: 'objective-1',
        enemyId: 'enemy-red-flower-cactus-1',
        actor: 'story-red-flower-cactus-b8b1567d',
        removeAfterInteraction: true,
        changedText: '',
        interactText: '抓到了红花仙人掌。',
        captureBelowPercent: 30,
      },
    ],
  },
  {
    questId: 'quest-231',
    changes: [{
      goal: 'objective',
      enemyId: 'enemy-oogle-2',
      actor: 'story-oogle-a7d26cba',
      removeAfterInteraction: true,
      changedText: '叽...',
      interactText: '抓到了眼球怪。',
      captureBelowPercent: 30,
    }],
  },
  {
    questId: 'quest-282',
    changes: [
      {
        goal: 'objective',
        enemyId: 'enemy-white-striped-bat-1',
        actor: 'story-white-striped-bat-a76ec306',
        removeAfterInteraction: true,
        changedText: '',
        interactText: '捕获了白条蝙蝠。',
        captureBelowPercent: 30,
      },
      {
        goal: 'objective-1',
        enemyId: 'enemy-dew-eating-maggots-1',
        actor: 'story-dew-eating-maggots-b91c4009',
        removeAfterInteraction: true,
        changedText: '',
        interactText: '捕获了含露的蛆虫。',
        captureBelowPercent: 30,
      },
    ],
  },
];

test('单次支线静态契约：quest-92/94/231/282 残血活捉 targetChanges 精确映射', () => {
  for (const { questId, changes } of CAPTURE_TARGET_CHANGES) {
    const quest = questOf(questId);
    assert.deepEqual(quest.targetChanges, changes, `${questId} 的残血活捉映射不得漂移`);
    for (const change of changes) {
      const goal = quest.goals.find(entry => entry.id === change.goal);
      assert.ok(goal, `${questId} 缺少目标 ${change.goal}`);
      assert.equal(goal.kind, 'interact', `${questId} 的 ${change.goal} 必须是交互捕捉目标`);
      assert.equal(goal.target, change.actor, `${questId} 的 ${change.goal} 必须捕捉映射后的演员`);
    }
  }
});

test('单次支线静态契约：任务链脚本与融合器 offer 台词同步', () => {
  const dialogueText = (scriptId: string) =>
    campaign.scripts[scriptId]!.nodes.flatMap(node =>
      node.presentation.flatMap(action => action.type === 'dialogue' ? [action.text] : []),
    );
  assert.ok(dialogueText('next:quest-93:quest-94').some(text => text.includes('一条黑色响尾蛇')));
  assert.ok(dialogueText('next:quest-94:quest-95').some(text => text.includes('按约定把霍斯的农具给你')));
  assert.ok(dialogueText('next:quest-172:quest-173').some(text => text.includes('白雏菊')));
  assert.ok(dialogueText('next:quest-173:quest-174').some(text => text.includes('雏菊束')));
  assert.ok(dialogueText('next:quest-230:quest-232').some(text => text.includes('猛毒丛林蜘蛛')));
  assert.ok(dialogueText('next:quest-280:quest-281').some(text => text.includes('冰霜毒针蜘蛛')));
  assert.ok(dialogueText('next:quest-236:quest-300').some(text => text.includes('两头凶恶的熊')));
  assert.ok(dialogueText('next:quest-302:quest-303').some(text => text.includes('各三份')));
  assert.ok(dialogueText('offer:quest-353').some(text => text.includes('黑暗教团的仓库') && text.includes('5 个铁块')));
  assert.ok(dialogueText('offer:quest-366').some(text => text.includes('不完整生命体的鞭毛')));
});