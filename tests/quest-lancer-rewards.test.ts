import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { Campaign } from '../src/domain/campaign.ts';
import type { ItemCatalog } from '../src/domain/items.ts';
import { validateStoryItems } from '../src/application/world-campaign-validation.ts';

const read = <T>(name: string): T =>
  JSON.parse(readFileSync(new URL(`../public/content/${name}.json`, import.meta.url), 'utf8')) as T;
const campaign = read<Campaign>('campaign');
const items = read<ItemCatalog>('items');

/** 这些任务的奖励表按职业分支发装备，必须给新职业 lancer 一个可用分支。 */
const LANCER_REWARD_QUESTS = [
  'knight-uniform', 'quest-86', 'quest-124', 'quest-135',
  'quest-142', 'quest-169', 'quest-253', 'quest-318',
] as const;

test('按职业分支发装备的任务都覆盖 lancer', () => {
  for (const questId of LANCER_REWARD_QUESTS) {
    const quest = campaign.quests.find(candidate => candidate.id === questId);
    assert.ok(quest, `任务不存在：${questId}`);
    const rewards = (quest.rewards?.items ?? []).filter(reward => reward.classIds?.includes('lancer'));
    assert.ok(rewards.length > 0, `${questId}「${quest.title}」没有 lancer 奖励`);
    for (const reward of rewards) {
      const definition = items.items[reward.item];
      assert.ok(definition, `${questId} 的奖励物品不存在：${reward.item}`);
      assert.ok(definition.equipment?.classes?.includes('lancer'),
        `${questId} 的奖励 ${reward.item} 不能被 lancer 使用`);
    }
  }
});

test('validateStoryItems 在全量任务上统一校验按职业分支奖励覆盖所有可选职业与装备兼容', () => {
  assert.doesNotThrow(() => validateStoryItems(campaign, items));
});
