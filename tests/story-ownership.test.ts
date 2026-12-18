import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeStoryOwnership,
  validateStoryOwnership,
  type ComputedStoryOwnership,
} from '../src/application/story-ownership-validation.ts';
import type { Campaign, ParsedCampaign } from '../src/domain/campaign.ts';
import { storyExitTargets, type ScriptOwner } from '../src/domain/story-graph.ts';
import { loadOfficialQuestContent } from './support/quest-content.ts';

const content = loadOfficialQuestContent();
const campaign = content.campaign;
const questById = new Map(campaign.quests.map(quest => [quest.id, quest]));
const eventById = new Map(campaign.events.map(event => [event.id, event]));
const groupById = new Map(campaign.questGroups.map(group => [group.id, group]));
const eventIdsByScript = new Map<string, string[]>();
for (const event of campaign.events) {
  const list = eventIdsByScript.get(event.script) ?? [];
  list.push(event.id);
  eventIdsByScript.set(event.script, list);
}

function ownerOf(script: string): ScriptOwner {
  const owner = campaign.scripts[script]?.owner;
  assert.ok(owner, `${script} 缺少 owner`);
  return owner;
}

function reachesAccept(start: string, questId: string): boolean {
  const seen = new Set<string>();
  const stack = [{ script: start, node: campaign.scripts[start]?.entry ?? '' }];
  while (stack.length) {
    const ref = stack.pop()!;
    const key = `${ref.script}/${ref.node}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const node = campaign.scripts[ref.script]?.nodes.find(candidate => candidate.id === ref.node);
    if (!node) continue;
    const accepts = node.commands.some(command =>
      command.type === 'quest' && command.command.type === 'accept' && command.command.quest === questId);
    if (accepts) return true;
    for (const target of storyExitTargets(node.exit)) stack.push(target);
  }
  return false;
}

function expectInvalid(mutate: (candidate: Campaign) => void): void {
  const candidate = structuredClone(campaign);
  mutate(candidate);
  assert.throws(
    () => validateStoryOwnership(candidate as ParsedCampaign),
    (error: unknown) => error instanceof Error && error.message.trim().length > 0,
  );
}

function serializeOwnership(ownership: ComputedStoryOwnership): string {
  const sortedEntries = <T>(map: Map<string, T>): [string, T][] =>
    [...map.entries()].sort(([left], [right]) => left.localeCompare(right));
  return JSON.stringify({
    quests: sortedEntries(ownership.quests),
    events: sortedEntries(ownership.events),
    scripts: sortedEntries(ownership.scripts),
  });
}

test('任务、事件与脚本都带显式归属字段', () => {
  assert.equal(campaign.quests.length, 352);
  assert.equal(campaign.events.length, 672);
  assert.equal(Object.keys(campaign.scripts).length, 1011);

  for (const quest of campaign.quests) {
    assert.ok(typeof quest.groupId === 'string' && quest.groupId.length > 0, `${quest.id} 缺少 groupId`);
    assert.ok(Array.isArray(quest.eventIds), `${quest.id} 缺少 eventIds`);
    assert.ok(Array.isArray(quest.storyEventIds), `${quest.id} 缺少 storyEventIds`);
    assert.ok(Array.isArray(quest.nextQuestIds), `${quest.id} 缺少 nextQuestIds`);
  }
  for (const event of campaign.events) {
    assert.ok(Array.isArray(event.questIds), `${event.id} 缺少 questIds`);
    assert.ok(Array.isArray(event.storyQuestIds), `${event.id} 缺少 storyQuestIds`);
  }
  for (const [name, script] of Object.entries(campaign.scripts)) {
    assert.ok(script.owner, `${name} 缺少 owner`);
  }
});

test('官方内容的归属校验通过', () => {
  assert.doesNotThrow(() => validateStoryOwnership(campaign as ParsedCampaign));
});

test('事件与任务的关联双向一致', () => {
  for (const event of campaign.events) {
    for (const questId of event.questIds ?? []) {
      const quest = questById.get(questId);
      assert.ok(quest, `${event.id} 关联了不存在的任务 ${questId}`);
      assert.ok(quest.eventIds?.includes(event.id), `${questId} 的 eventIds 未包含 ${event.id}`);
    }
  }
  for (const quest of campaign.quests) {
    for (const eventId of quest.eventIds ?? []) {
      const event = eventById.get(eventId);
      assert.ok(event, `${quest.id} 关联了不存在的事件 ${eventId}`);
      assert.ok(event.questIds?.includes(quest.id), `${eventId} 的 questIds 未包含 ${quest.id}`);
    }
  }
});

test('剧情归属与推进引用分离且双向一致', () => {
  const storyEventsByQuest = new Map<string, string[]>();
  for (const event of campaign.events) {
    const storyQuestIds = event.storyQuestIds ?? [];
    assert.ok(!storyQuestIds.some(questId => (event.questIds ?? []).includes(questId)),
      `${event.id} 的 storyQuestIds 不能和 questIds 重复`);
    if (event.storyRole === 'world') {
      assert.equal((event.questIds ?? []).length + storyQuestIds.length, 0,
        `${event.id} 是世界事件，不能关联任务`);
    }
    for (const questId of storyQuestIds) {
      assert.ok(questById.has(questId), `${event.id} 的剧情归属任务不存在 ${questId}`);
      storyEventsByQuest.set(questId, [...(storyEventsByQuest.get(questId) ?? []), event.id]);
    }
  }
  for (const quest of campaign.quests) {
    const expected = [...new Set(storyEventsByQuest.get(quest.id) ?? [])].sort();
    assert.deepEqual([...(quest.storyEventIds ?? [])].sort(), expected,
      `${quest.id} 的 storyEventIds 与事件剧情归属不一致`);
  }
});

test('没有推进引用的世界事件都有剧情归属或 world 标记', () => {
  const unlinked = campaign.events.filter(event =>
    !(event.questIds ?? []).length && !(event.storyQuestIds ?? []).length && event.storyRole !== 'world');
  assert.deepEqual(unlinked.map(event => event.id), []);
});

test('任务分组双向一致，每个任务只属于一个组', () => {
  const groupsByQuest = new Map<string, string[]>();
  for (const group of campaign.questGroups) {
    for (const questId of group.questIds) {
      const groups = groupsByQuest.get(questId) ?? [];
      groups.push(group.id);
      groupsByQuest.set(questId, groups);
    }
  }
  for (const quest of campaign.quests) {
    assert.equal(groupsByQuest.get(quest.id)?.length, 1, `${quest.id} 应正好属于一个任务组`);
    assert.equal(groupsByQuest.get(quest.id)?.[0], quest.groupId, `${quest.id} 的 groupId 与任务组不一致`);
    const group = groupById.get(quest.groupId ?? '');
    assert.ok(group, `${quest.id} 的 groupId ${quest.groupId} 不存在`);
    assert.ok(group.questIds.includes(quest.id), `${group.id} 的 questIds 未包含 ${quest.id}`);
  }
});

test('脚本 owner 与命名、父引用和链式接取一致', () => {
  for (const [name, script] of Object.entries(campaign.scripts)) {
    const owner = script.owner;
    assert.ok(owner, `${name} 缺少 owner`);
    const entries = owner.kind === 'shared' ? owner.owners : [owner];
    if (owner.kind === 'shared') assert.ok(owner.owners.length >= 2, `${name} 的共用归属少于两项`);

    if (/^event-/.test(name)) {
      const eventIds = eventIdsByScript.get(name) ?? [];
      assert.equal(eventIds.length, 1, `${name} 应只被一条剧情事件引用`);
      assert.deepEqual(owner, { kind: 'event', event: eventIds[0] }, `${name} 的 owner 与事件不一致`);
      assert.equal(eventById.get(eventIds[0]!)?.script, name);
    }

    const offer = /^offer:(.+)$/.exec(name);
    const complete = /^complete:(.+)$/.exec(name);
    const questScript = offer ?? complete;
    if (questScript) {
      const questId = questScript[1]!;
      const role = offer ? 'offer' : 'complete';
      assert.ok(questById.has(questId), `${name} 指向不存在的任务 ${questId}`);
      assert.ok(
        entries.some(entry => entry.kind === 'quest' && entry.quest === questId && entry.role === role),
        `${name} 的 owner 未包含 ${questId} 的 ${role}`,
      );
    }

    const chain = /^next:([^:]+):(.+)$/.exec(name);
    if (chain) {
      const from = chain[1]!;
      const to = chain[2]!;
      assert.ok(questById.has(from) && questById.has(to), `${name} 指向不存在的任务 ${from} -> ${to}`);
      assert.ok(
        entries.some(entry => entry.kind === 'quest-chain' && entry.from === from && entry.to === to),
        `${name} 的 owner 未包含 ${from} -> ${to} 的任务链`,
      );
      assert.ok(reachesAccept(name, to), `${name} 的脚本没有接取 ${to}`);
    }
  }
});

test('关键归属字段与拆开的脚本保持稳定', () => {
  const quest301 = questById.get('quest-301');
  assert.ok(quest301);
  assert.equal(quest301.groupId, 'native-group-152');
  assert.deepEqual(quest301.nextQuestIds, ['quest-302']);

  const event5 = eventById.get('event-5');
  assert.ok(event5);
  assert.deepEqual(event5.questIds, ['grafton-mission']);
  assert.deepEqual(eventById.get('event-13')?.storyQuestIds, ['grafton-mission']);
  assert.deepEqual(eventById.get('event-14')?.storyQuestIds, ['grafton-mission']);

  assert.deepEqual(ownerOf('complete:quest-232'), { kind: 'quest', quest: 'quest-232', role: 'complete' });
  assert.deepEqual(ownerOf('event-quest-198-well'), { kind: 'event', event: 'event-quest-198-well' });

  assert.deepEqual(ownerOf('complete:quest-93'), { kind: 'quest', quest: 'quest-93', role: 'complete' });
  assert.deepEqual(ownerOf('complete:quest-94'), { kind: 'quest', quest: 'quest-94', role: 'complete' });
  assert.deepEqual(ownerOf('next:quest-94:quest-95'), { kind: 'quest-chain', from: 'quest-94', to: 'quest-95' });
  assert.deepEqual(computeStoryOwnership(campaign).diagnostics.sharedScripts, []);

  const complete93 = campaign.scripts['complete:quest-93'];
  assert.ok(complete93);
  const link94 = complete93.nodes.find(node => node.id === 'link-0');
  assert.ok(link94 && link94.exit.type === 'branch');
  assert.deepEqual(link94.exit.then, { script: 'next:quest-93:quest-94', node: 'accept' });

  const quest94 = questById.get('quest-94');
  assert.ok(quest94);
  assert.ok(quest94.nextQuestIds?.includes('quest-95'));

  const event3 = eventById.get('event-3');
  assert.ok(event3);
  assert.deepEqual([...(event3.storyQuestIds ?? [])].sort(), ['grafton-mission']);
  assert.equal(eventById.get('event-41')?.storyRole, 'world');
  assert.equal(eventById.get('event-559')?.storyRole, 'world');
  assert.deepEqual(eventById.get('event-328')?.storyQuestIds, ['quest-290']);
  assert.deepEqual(eventById.get('event-578')?.storyQuestIds, ['quest-336']);
  assert.ok(questById.get('quest-336')?.storyEventIds?.includes('event-578'));

  assert.deepEqual(eventById.get('event-0')?.storyQuestIds, ['grafton-mission']);
  assert.deepEqual(eventById.get('event-119')?.storyQuestIds, ['quest-129']);
  assert.deepEqual(eventById.get('event-120')?.storyQuestIds, ['quest-129']);
  assert.deepEqual(eventById.get('event-444')?.storyQuestIds, ['quest-262']);
  assert.deepEqual(eventById.get('event-390')?.storyQuestIds, ['quest-339']);
  assert.deepEqual(eventById.get('event-249')?.storyQuestIds, ['quest-216']);
  assert.deepEqual(eventById.get('event-250')?.storyQuestIds, ['quest-216']);
  for (const barricadeId of ['event-204', 'event-205', 'event-449', 'event-262']) {
    assert.equal(eventById.get(barricadeId)?.storyRole, 'world');
  }
  assert.equal(questById.get('quest-33')?.groupId, 'native-group-32');
  assert.equal(questById.get('quest-34')?.groupId, 'native-group-32');
});

test('归属字段与计算规则不一致时校验失败', () => {
  expectInvalid(candidate => {
    const quest = candidate.quests.find(candidateQuest => candidateQuest.id === 'quest-301');
    assert.ok(quest);
    delete quest.eventIds;
  });

  expectInvalid(candidate => {
    const owner = candidate.scripts['event-5']?.owner;
    assert.ok(owner?.kind === 'event');
    owner.event = 'event-does-not-exist';
  });

  expectInvalid(candidate => {
    const quest = candidate.quests.find(candidateQuest => candidateQuest.id === 'quest-301');
    assert.ok(quest);
    delete quest.groupId;
  });

  expectInvalid(candidate => {
    const event = candidate.events.find(candidateEvent => candidateEvent.id === 'event-5');
    assert.ok(event?.questIds);
    event.questIds.push('quest-does-not-exist');
  });

  expectInvalid(candidate => {
    const quest = candidate.quests.find(candidateQuest => candidateQuest.id === 'grafton-mission');
    assert.ok(quest?.eventIds);
    quest.eventIds.splice(quest.eventIds.indexOf('event-5'), 1);
  });

  expectInvalid(candidate => {
    const quest = candidate.quests.find(candidateQuest => candidateQuest.id === 'quest-301');
    assert.ok(quest);
    delete quest.storyEventIds;
  });

  expectInvalid(candidate => {
    const event = candidate.events.find(candidateEvent => candidateEvent.id === 'event-5');
    assert.ok(event);
    event.storyQuestIds = ['grafton-mission'];
  });

  expectInvalid(candidate => {
    const event = candidate.events.find(candidateEvent => candidateEvent.id === 'event-3');
    assert.ok(event);
    event.storyRole = 'world';
    event.storyQuestIds = ['grafton-mission'];
  });
});

test('computeStoryOwnership 对同一内容输出确定结果', () => {
  const first = serializeOwnership(computeStoryOwnership(campaign));
  const second = serializeOwnership(computeStoryOwnership(campaign));
  assert.deepEqual(JSON.parse(first), JSON.parse(second));
});
