import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import type { Campaign } from '../src/domain/campaign.ts';
import type { WorldMap } from '../src/domain/content.ts';
import { Session } from '../src/domain/session.ts';
import type { StoryCondition } from '../src/domain/story-condition.ts';

const read = <T>(name: string): T => JSON.parse(fs.readFileSync(
  new URL(`../public/content/${name}.json`, import.meta.url), 'utf8'));
const campaign = read<Campaign>('campaign');
const drops = read<{ questItems: Record<string, { item: string }[]> }>('drops');

const KNOWN_REMOVALS = [
  'quest-18|training-dungeon-two|enemy-shaggy-grayfang-1|disabled',
  'quest-157|training-dungeon-one|enemy-acid-slime-1|disabled',
  'quest-157|training-dungeon-two|enemy-starving-boss-wolf-1|disabled',
  'quest-347|hanun-forest-4-3a7b18ae|enemy-geyorgk-the-cruel-enemy-1|disabled',
  'quest-357|piolren-meadows-7-4c61d9fe|enemy-meadow-turtle-1|remove-all',
  'quest-94|south-pendrik-6312caf9|enemy-black-rattlesnake-1|remove-all',
  'quest-94|south-pendrik-6312caf9|enemy-red-flower-cactus-1|remove-all',
];

/** 规则从开局开启、在全任务/全事件完成后的终态永久关闭（排除开局即关闭的多档切换规则）。 */
function permanentlyDisabledAtEndgame(condition: StoryCondition): boolean {
  const evalAt = (c: StoryCondition, phase: 'start' | 'endgame'): boolean => {
    switch (c.type) {
      case 'always': return c.value;
      case 'not': return !evalAt(c.condition, phase);
      case 'all': return c.conditions.every(child => evalAt(child, phase));
      case 'any': return c.conditions.some(child => evalAt(child, phase));
      case 'quest':
        return phase === 'endgame' && (c.status === 'completed' || c.status === 'accepted' || c.status === 'settled');
      case 'event':
        return phase === 'endgame' ? c.status === 'completed' : c.status === 'idle';
      case 'flag':
        return phase === 'endgame' ? (c.value ?? true) : !(c.value ?? true);
      default: return true;
    }
  };
  return evalAt(condition, 'start') && !evalAt(condition, 'endgame');
}

test('剧情永久清场的任务目标怪组合保持登记状态', () => {
  const maps = new Map<string, WorldMap>();
  const mapDir = new URL('../public/content/maps/', import.meta.url);
  for (const name of fs.readdirSync(mapDir)) {
    if (!name.endsWith('.json')) continue;
    const map = JSON.parse(fs.readFileSync(new URL(name, mapDir), 'utf8')) as WorldMap;
    maps.set(map.id, map);
  }

  const staticSources = new Map<string, Set<string>>();
  for (const map of maps.values()) for (const spawn of map.enemySpawns ?? []) {
    if (!staticSources.has(spawn.enemyId)) staticSources.set(spawn.enemyId, new Set());
    staticSources.get(spawn.enemyId)!.add(map.id);
  }

  const removedAll = new Set<string>();
  for (const script of Object.values(campaign.scripts ?? {})) {
    for (const node of script.nodes ?? []) for (const command of node.commands ?? []) {
      if (command.type === 'world' && command.command?.kind === 'remove-enemy' && command.command.map && command.command.all) {
        removedAll.add(`${command.command.map}|${command.command.enemyId}`);
      }
    }
  }
  const disabled = new Set<string>();
  for (const rule of campaign.enemyRules ?? []) {
    if (permanentlyDisabledAtEndgame(rule.condition)) disabled.add(`${rule.map}|${rule.enemyId}`);
  }

  const actual: string[] = [];
  for (const quest of campaign.quests ?? []) {
    const enemies = new Set<string>();
    for (const goal of quest.goals ?? []) {
      if (goal.kind === 'defeat') enemies.add(goal.target);
      else if (goal.kind === 'item') for (const [enemyId, rules] of Object.entries(drops.questItems))
        if (rules.some(rule => rule.item === goal.target)) enemies.add(enemyId);
    }
    for (const change of quest.targetChanges ?? []) enemies.add(change.enemyId);
    for (const enemyId of enemies) for (const mapId of staticSources.get(enemyId) ?? []) {
      const key = `${mapId}|${enemyId}`;
      if (removedAll.has(key)) actual.push(`${quest.id}|${mapId}|${enemyId}|remove-all`);
      else if (disabled.has(key)) actual.push(`${quest.id}|${mapId}|${enemyId}|disabled`);
    }
  }

  assert.deepEqual([...new Set(actual)].sort(), [...KNOWN_REMOVALS].sort(),
    '新增或移除了“任务目标怪被剧情永久清场”的组合，请先确认运行时保护覆盖它');
});

const QUEST_476_GUARDS = [
  ['empire-capital-alley-1-81ac0655', 'enemy-berkelen-castle-guards-1'],
  ['empire-capital-alley-1-81ac0655', 'enemy-berkelen-guards-1'],
  ['empire-capital-alley-2-fedba5da', 'enemy-berkelen-guards-1'],
  ['empire-capital-alley-2-fedba5da', 'enemy-berkel-wizard-guards-1'],
  ['empire-capital-alley-3-b7bc4d6b', 'enemy-berkelen-castle-guards-1'],
  ['empire-capital-alley-3-b7bc4d6b', 'enemy-berkelen-guards-1'],
  ['empire-capital-alley-5-30743650', 'enemy-berkelen-castle-guards-1'],
  ['empire-capital-alley-5-30743650', 'enemy-berkel-wizard-guards-1'],
] as const;

test('规则夹具：quest-493 通过生产接取与剧情结算，进行期关闭、完成后恢复 quest-476 需要的贝勒塞警卫', () => {
  // 规则测试夹具：正式内容里 quest-493 要等 quest-316 且收集 3 把武器；
  // 这里只把它改成开局可接、无目标、由剧情结算，enemyRules 与地图数据保持正式内容不变。
  const fixture: Campaign = {
    ...campaign,
    quests: campaign.quests.map(quest => quest.id === 'quest-493'
      ? {
          ...quest,
          availableWhen: { type: 'always' as const, value: true },
          goals: [],
          completion: 'story' as const,
          itemCompletion: 'all' as const,
          handoverItems: [],
          onAcceptItems: [],
        }
      : quest),
  };
  const session = new Session(fixture);
  assert.equal(session.accept('quest-493'), true);
  assert.equal(session.status('quest-493'), 'active');
  for (const [map, enemyId] of QUEST_476_GUARDS) {
    assert.equal(session.isEnemyAvailable(map, enemyId), false, `${enemyId} 在 ${map} 应先在 quest-493 进行期关闭`);
  }

  session.applyStoryCommands([{ type: 'quest', command: { type: 'script-complete', quest: 'quest-493' } }]);
  assert.equal(session.status('quest-493'), 'completed');
  for (const [map, enemyId] of QUEST_476_GUARDS) {
    assert.equal(session.isEnemyAvailable(map, enemyId), true, `${enemyId} 在 ${map} 应在 quest-493 完成后恢复`);
  }
});
