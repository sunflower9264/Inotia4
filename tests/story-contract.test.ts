import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseCampaign } from '../src/application/world-campaign-validation.ts';
import type { Campaign } from '../src/domain/campaign.ts';
import type { StoryCondition } from '../src/domain/story-condition.ts';
import type { StoryNode } from '../src/domain/story-graph.ts';
import {
  buildStoryContractSnapshot,
  diffStoryContractSnapshots,
  formatStoryContractDiffs,
  reviewContractUpdate,
  type StoryContractSnapshot,
} from '../tools/audit-story-contract.ts';
import { FIRST_SAVE_FORMAT, SAVE_FORMAT } from '../src/domain/save-format.ts';

const campaign = parseCampaign(JSON.parse(readFileSync(new URL('../public/content/campaign.json', import.meta.url), 'utf8')));
const baseline = JSON.parse(readFileSync(new URL('./fixtures/story-contract-snapshot.json', import.meta.url), 'utf8')) as StoryContractSnapshot;

interface CastBinding {
  scriptId: string;
  nodeId: string;
  memberId: string;
  worldEntityId: string;
}

function collectCastBindings(source: Campaign): CastBinding[] {
  const bindings: CastBinding[] = [];
  for (const [scriptId, script] of Object.entries(source.scripts)) {
    for (const node of script.nodes) {
      const stages = [
        ...(node.stage ? [node.stage] : []),
        ...(node.presentation ?? []).filter(action => action.type === 'stage'),
      ];
      for (const stage of stages) {
        for (const member of stage.cast ?? []) {
          if (member.worldEntityId) {
            bindings.push({ scriptId, nodeId: node.id, memberId: member.id, worldEntityId: member.worldEntityId });
          }
        }
      }
    }
  }
  return bindings;
}

function buildAfter(mutate: (draft: Campaign) => void): StoryContractSnapshot {
  const draft = structuredClone(campaign);
  mutate(draft);
  return buildStoryContractSnapshot(draft);
}

test('正式剧情与任务行为契约与基线完全一致', () => {
  const actual = buildStoryContractSnapshot(campaign);
  const diffs = diffStoryContractSnapshots(baseline, actual);
  assert.equal(diffs.length, 0, `剧情行为契约偏离基线：\n${formatStoryContractDiffs(diffs)}`);
});

test('契约快照反作弊自证：注入历史逃逸缺陷种子时必报出精确位置', () => {
  const mutated = structuredClone(campaign);

  // 种子 1：篡改一条舞台地图（模拟 736381d8 误改 stage.map）
  const ev299 = mutated.scripts['event-299']!.nodes.find(node => node.id === 'scene-east')!;
  const stageAction = ev299.presentation.find(action => action.type === 'stage')!;
  if (stageAction.type === 'stage') stageAction.map = 'shadow-camp';

  // 种子 2：篡改一条走位终点坐标（模拟 66fe42d5 走位偏移）
  const ev411 = mutated.scripts['event-411']!.nodes.find(node => node.id === 'scene-1')!;
  const walkAction = ev411.presentation.find(action => action.type === 'walk')!;
  if (walkAction.type === 'walk') walkAction.x += 16;

  // 种子 3：删掉 quest-138 完成脚本里的 quest-139 接取（模拟 6786d702）
  const q138Script = mutated.scripts['complete:quest-138']!;
  for (const node of q138Script.nodes) {
    node.commands = node.commands.filter(cmd => !(cmd.type === 'quest' && cmd.command.type === 'accept' && cmd.command.quest === 'quest-139'));
  }

  // 种子 4：删掉一条职业分支任务奖励里的 lancer（模拟 6786d702）
  const branchedQuest = mutated.quests.find(q => (q.rewards?.items ?? []).some(it => it.classIds?.includes('lancer')))!;
  const lancerReward = branchedQuest.rewards!.items!.find(it => it.classIds?.includes('lancer'))!;
  lancerReward.classIds = lancerReward.classIds!.filter(id => id !== 'lancer');

  // 种子 5：删掉 event-175 的 repeat: true（模拟 09579dd4）
  const ev175 = mutated.events.find(e => e.id === 'event-175')!;
  delete ev175.repeat;

  // 种子 6（控制组）：只改一句对白文本，行为契约必须 0 噪音
  const ev0Node = mutated.scripts['event-0']!.nodes[0]!;
  const dialogueAction = ev0Node.presentation.find(action => action.type === 'dialogue');
  if (dialogueAction && dialogueAction.type === 'dialogue') dialogueAction.text = `${dialogueAction.text}（润色）`;

  const diffs = diffStoryContractSnapshots(baseline, buildStoryContractSnapshot(mutated));
  assert.ok(diffs.some(d => d.section === 'scripts' && d.id === 'event-299'), '必须抓出 stage.map 篡改');
  assert.ok(diffs.some(d => d.section === 'scripts' && d.id === 'event-411'), '必须抓出走位终点篡改');
  assert.ok(diffs.some(d => d.section === 'quests' && d.id === 'quest-138' && d.field === 'nextAccepted'), '必须抓出后续任务接取丢失');
  assert.ok(diffs.some(d => d.section === 'quests' && d.id === branchedQuest.id && d.field === 'rewards'), '必须抓出职业奖励变动');
  assert.ok(diffs.some(d => d.section === 'events' && d.id === 'event-175' && d.field === 'repeat'), '必须抓出 repeat 丢失');
  assert.equal(diffs.some(d => d.section === 'scripts' && d.id === 'event-0'), false, '纯对白润色不应触发行为契约噪音');
});

test('契约快照锁定声明式世界数据：party-buff、enemyPlacements、placements 条件与 barrier 坐标变化必须报出差异', () => {
  const before = buildStoryContractSnapshot(campaign);
  const mutated = structuredClone(campaign);
  let buffScript = '';
  let buffNode = '';
  for (const [scriptId, script] of Object.entries(mutated.scripts)) {
    for (const node of script.nodes) {
      for (const command of node.commands ?? []) {
        if (command.type === 'world' && !buffScript && command.command.kind === 'party-buff') {
          command.command.strength += 1;
          buffScript = scriptId;
          buffNode = node.id;
        }
      }
    }
  }
  assert.ok(buffScript, '内容里应存在 party-buff 世界命令');
  const enemyPlacement = mutated.enemyPlacements?.[0];
  assert.ok(enemyPlacement, '内容里应存在声明式 enemyPlacements 条目');
  enemyPlacement.x += 1;

  const placement = mutated.placements.find(entry => entry.id === 'story-npc-243');
  assert.ok(placement?.condition, '内容里应存在 story-npc-243 的分阶段摆放');
  placement.condition = { type: 'event', event: 'event-36', status: 'completed' };

  const encounterNode = mutated.scripts['event-4']!.nodes.find(node => node.id === 'done')!;
  assert.equal(encounterNode.exit.type, 'waitEncounter');
  const barrier = encounterNode.exit.type === 'waitEncounter' ? encounterNode.exit.encounter.barriers?.[0] : undefined;
  assert.ok(barrier, '内容里应存在遭遇阻挡');
  barrier.x += 1;

  const diffs = diffStoryContractSnapshots(before, buildStoryContractSnapshot(mutated));
  assert.ok(
    diffs.some(diff => diff.section === 'scripts' && diff.id === buffScript),
    `party-buff 强度变化必须被抓出（${buffScript}/${buffNode}）`,
  );
  assert.ok(
    diffs.some(diff => diff.section === 'enemyPlacements' && diff.id === enemyPlacement.id),
    `enemyPlacements 坐标变化必须被抓出（${enemyPlacement.id}）`,
  );
  assert.ok(
    diffs.some(diff => diff.section === 'placements' && diff.id === placement.id),
    `摆放条件变化必须被抓出（${placement.id}）`,
  );
  assert.ok(
    diffs.some(diff => diff.section === 'barriers' && diff.id === `event-4-battle/${barrier.id}`),
    `遭遇阻挡坐标变化必须被抓出（event-4-battle/${barrier.id}）`,
  );
});

test('存档门禁：摆放 ID 改名但未递增 SAVE_FORMAT 时拒绝并点名', () => {
  const previous = buildStoryContractSnapshot(campaign);
  const placementId = campaign.placements[0]!.id;
  const actual = buildAfter(draft => {
    draft.placements[0]!.id = `${placementId}-renamed`;
  });
  const review = reviewContractUpdate(previous, actual);
  assert.equal(review.ok, false);
  assert.ok(
    (review.reason ?? '').includes(`placement:${placementId}`),
    `拒绝原因必须点名被删的摆放 ID，实际：${review.reason}`,
  );
});

test('存档门禁：舞台演员改绑另一个已存在的世界实体时拒绝并点名绑定', () => {
  const bindings = collectCastBindings(campaign);
  assert.ok(bindings.length >= 2, '内容里应存在至少两条舞台世界实体绑定');
  const original = bindings[0]!;
  const replacement = bindings.find(binding => binding.worldEntityId !== original.worldEntityId)!.worldEntityId;
  const previous = buildStoryContractSnapshot(campaign);
  const actual = buildAfter(draft => {
    const node = draft.scripts[original.scriptId]!.nodes.find(candidate => candidate.id === original.nodeId)!;
    const stages = [
      ...(node.stage ? [node.stage] : []),
      ...(node.presentation ?? []).filter(action => action.type === 'stage'),
    ];
    for (const stage of stages) {
      const member = (stage.cast ?? []).find(candidate => candidate.id === original.memberId);
      if (member) member.worldEntityId = replacement;
    }
  });
  const review = reviewContractUpdate(previous, actual);
  assert.equal(review.ok, false);
  assert.ok(
    (review.reason ?? '').includes(`${original.memberId}=${original.worldEntityId}`),
    `拒绝原因必须点名被改绑的绑定，实际：${review.reason}`,
  );
});

test('存档门禁：任务目标 ID 改名但未递增 SAVE_FORMAT 时拒绝并点名目标', () => {
  const quest = campaign.quests.find(candidate => candidate.goals.length > 0)!;
  const goalId = quest.goals[0]!.id;
  const previous = buildStoryContractSnapshot(campaign);
  const actual = buildAfter(draft => {
    const target = draft.quests.find(candidate => candidate.id === quest.id)!;
    target.goals[0]!.id = `${goalId}-renamed`;
  });
  const review = reviewContractUpdate(previous, actual);
  assert.equal(review.ok, false);
  assert.ok(
    (review.reason ?? '').includes(`quest-goal:${quest.id}/${goalId}`),
    `拒绝原因必须点名被删的目标，实际：${review.reason}`,
  );
  assert.ok(
    diffStoryContractSnapshots(previous, actual).some(diff =>
      diff.section === 'saveIdentity' && diff.id === `quest-goal:${quest.id}/${goalId}` && diff.field === 'removed'),
    '普通快照差异必须逐条列出被删的目标 ID',
  );
});

test('存档门禁：给已有任务新增目标但未递增 SAVE_FORMAT 时拒绝并点名定义', () => {
  const quest = campaign.quests.find(candidate => candidate.goals.length > 0)!;
  const addedGoalId = `${quest.goals[0]!.id}-extra`;
  const previous = buildStoryContractSnapshot(campaign);
  const actual = buildAfter(draft => {
    const target = draft.quests.find(candidate => candidate.id === quest.id)!;
    target.goals.push({ ...structuredClone(target.goals[0]!), id: addedGoalId });
  });
  const review = reviewContractUpdate(previous, actual);
  assert.equal(review.ok, false);
  assert.ok(
    (review.reason ?? '').includes(`quest-goal-definition:${quest.id}/${addedGoalId}`),
    `拒绝原因必须点名新增的目标定义，实际：${review.reason}`,
  );
});

test('存档门禁：任务目标数量变化但未递增 SAVE_FORMAT 时拒绝并点名旧定义', () => {
  const quest = campaign.quests.find(candidate => candidate.goals.length > 0)!;
  const goal = quest.goals[0]!;
  const previous = buildStoryContractSnapshot(campaign);
  const actual = buildAfter(draft => {
    const target = draft.quests.find(candidate => candidate.id === quest.id)!;
    target.goals[0]!.quantity += 1;
  });
  const review = reviewContractUpdate(previous, actual);
  assert.equal(review.ok, false);
  assert.ok(
    (review.reason ?? '').includes(
      `quest-goal-definition:${quest.id}/${goal.id}:${goal.kind}:${goal.characterId ?? goal.target}x${goal.quantity}`),
    `拒绝原因必须点名被改变的目标定义，实际：${review.reason}`,
  );
});

test('存档门禁：只改任务目标文案时允许更新', () => {
  const quest = campaign.quests.find(candidate => candidate.goals.length > 0)!;
  const previous = buildStoryContractSnapshot(campaign);
  const actual = buildAfter(draft => {
    const target = draft.quests.find(candidate => candidate.id === quest.id)!;
    target.goals[0]!.label = '契约测试文案';
  });
  const review = reviewContractUpdate(previous, actual);
  assert.equal(review.ok, true, review.reason);
  assert.equal(diffStoryContractSnapshots(previous, actual).length, 0);
});

function firstScriptCommand(type: 'flag' | 'choice'): { scriptId: string; nodeId: string; value: string } {
  for (const [scriptId, script] of Object.entries(campaign.scripts)) {
    for (const node of script.nodes) {
      for (const command of node.commands ?? []) {
        if (command.type === 'flag' && type === 'flag') return { scriptId, nodeId: node.id, value: command.flag };
        if (command.type === 'choice' && type === 'choice') return { scriptId, nodeId: node.id, value: command.choice };
      }
    }
  }
  throw new Error(`内容里缺少 ${type} 命令`);
}

function renameChoiceCondition(condition: StoryCondition | undefined, from: string, to: string): void {
  if (!condition) return;
  switch (condition.type) {
    case 'choice': if (condition.choice === from) condition.choice = to; return;
    case 'not': renameChoiceCondition(condition.condition, from, to); return;
    case 'all':
    case 'any':
      for (const child of condition.conditions) renameChoiceCondition(child, from, to);
      return;
  }
}

function renameChoiceInNode(node: StoryNode, from: string, to: string): void {
  for (const command of node.commands ?? []) {
    if (command.type === 'choice' && command.choice === from) command.choice = to;
    else if (command.type === 'world' && command.command.kind === 'choice' && command.command.id === from)
      command.command.id = to;
  }
}

function renameChoiceEverywhere(source: Campaign, from: string, to: string): void {
  for (const quest of source.quests) renameChoiceCondition(quest.availableWhen, from, to);
  for (const event of source.events) renameChoiceCondition(event.condition, from, to);
  for (const placement of source.placements) renameChoiceCondition(placement.condition, from, to);
  for (const placement of source.mapEntryPlacements ?? []) renameChoiceCondition(placement.condition, from, to);
  for (const enemy of source.enemyPlacements ?? []) renameChoiceCondition(enemy.condition, from, to);
  for (const rule of source.entityRules ?? []) renameChoiceCondition(rule.condition, from, to);
  for (const rule of source.enemyRules ?? []) renameChoiceCondition(rule.condition, from, to);
  for (const script of Object.values(source.scripts)) {
    for (const node of script.nodes) renameChoiceInNode(node, from, to);
  }
}

test('存档门禁：敌怪落点 ID 改名但未递增 SAVE_FORMAT 时拒绝并点名', () => {
  const enemy = (campaign.enemyPlacements ?? [])[0];
  assert.ok(enemy, '内容里应存在敌怪落点');
  const previous = buildStoryContractSnapshot(campaign);
  const actual = buildAfter(draft => {
    draft.enemyPlacements![0]!.id = `${enemy.id}-renamed`;
  });
  const review = reviewContractUpdate(previous, actual);
  assert.equal(review.ok, false);
  assert.ok(
    (review.reason ?? '').includes(`enemy-placement:${enemy.id}`),
    `拒绝原因必须点名敌怪落点，实际：${review.reason}`,
  );
});

test('存档门禁：flag 改名但未递增 SAVE_FORMAT 时拒绝并点名', () => {
  const found = firstScriptCommand('flag');
  const previous = buildStoryContractSnapshot(campaign);
  const actual = buildAfter(draft => {
    const node = draft.scripts[found.scriptId]!.nodes.find(candidate => candidate.id === found.nodeId)!;
    for (const command of node.commands ?? []) {
      if (command.type === 'flag' && command.flag === found.value) command.flag = `${found.value}-renamed`;
    }
  });
  const review = reviewContractUpdate(previous, actual);
  assert.equal(review.ok, false);
  assert.ok(
    (review.reason ?? '').includes(`flag:${found.value}`),
    `拒绝原因必须点名 flag，实际：${review.reason}`,
  );
});

test('存档门禁：choice 改名但未递增 SAVE_FORMAT 时拒绝并点名', () => {
  const previous = buildStoryContractSnapshot(campaign);
  const choiceEntry = previous.saveIdentity.find(entry => entry.startsWith('choice:'));
  assert.ok(choiceEntry, '内容里应存在至少一个 choice 引用');
  const choiceId = choiceEntry.slice('choice:'.length);
  const actual = buildAfter(draft => {
    renameChoiceEverywhere(draft, choiceId, `${choiceId}-renamed`);
  });
  const review = reviewContractUpdate(previous, actual);
  assert.equal(review.ok, false);
  assert.ok(
    (review.reason ?? '').includes(`choice:${choiceId}`),
    `拒绝原因必须点名 choice，实际：${review.reason}`,
  );
});

test('存档门禁：只改对白文本时允许更新', () => {
  const previous = buildStoryContractSnapshot(campaign);
  const actual = buildAfter(draft => {
    const node = draft.scripts['offer:quest-301']!.nodes.find(candidate => candidate.id === 'briefing')!;
    const dialogue = node.presentation.find(action => action.type === 'dialogue');
    if (!dialogue || dialogue.type !== 'dialogue') throw new Error('内容里应存在对白动作');
    dialogue.text = `${dialogue.text}（润色）`;
  });
  const review = reviewContractUpdate(previous, actual);
  assert.equal(review.ok, true, review.reason);
  assert.equal(diffStoryContractSnapshots(previous, actual).length, 0);
});

test('存档门禁：递增 SAVE_FORMAT 且有连续迁移链时允许含 ID 改名的更新', () => {
  const previous = { ...buildStoryContractSnapshot(campaign), saveFormat: FIRST_SAVE_FORMAT };
  const placementId = campaign.placements[0]!.id;
  const actual = buildAfter(draft => {
    draft.placements[0]!.id = `${placementId}-renamed`;
  });
  assert.equal(actual.saveFormat, SAVE_FORMAT);
  const review = reviewContractUpdate(previous, actual);
  assert.equal(review.ok, true, review.reason);
});

test('存档门禁：递增 SAVE_FORMAT 但没有连续迁移链时拒绝', () => {
  const previous = { ...buildStoryContractSnapshot(campaign), saveFormat: 0 };
  const actual = buildStoryContractSnapshot(campaign);
  const review = reviewContractUpdate(previous, actual);
  assert.equal(review.ok, false);
  assert.ok(
    (review.reason ?? '').includes('迁移链'),
    `拒绝原因必须说明缺少迁移链，实际：${review.reason}`,
  );
});
