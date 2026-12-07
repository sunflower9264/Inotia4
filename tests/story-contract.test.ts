import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { Campaign } from '../src/domain/campaign.ts';
import {
  buildStoryContractSnapshot,
  diffStoryContractSnapshots,
  formatStoryContractDiffs,
  type StoryContractSnapshot,
} from '../tools/audit-story-contract.ts';

const campaign = JSON.parse(readFileSync(new URL('../public/content/campaign.json', import.meta.url), 'utf8')) as Campaign;
const baseline = JSON.parse(readFileSync(new URL('./fixtures/story-contract-snapshot.json', import.meta.url), 'utf8')) as StoryContractSnapshot;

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

test('契约快照锁定世界命令的完整字段：party-buff 强度与 enemy-location 坐标变化必须报出差异', () => {
  const before = buildStoryContractSnapshot(campaign);
  const mutated = structuredClone(campaign);
  let buffScript = '';
  let buffNode = '';
  let enemyScript = '';
  let enemyNode = '';
  for (const [scriptId, script] of Object.entries(mutated.scripts)) {
    for (const node of script.nodes) {
      for (const command of node.commands ?? []) {
        if (command.type !== 'world') continue;
        if (!buffScript && command.command.kind === 'party-buff') {
          command.command.strength += 1;
          buffScript = scriptId;
          buffNode = node.id;
        } else if (!enemyScript && command.command.kind === 'enemy-location' && command.command.location) {
          command.command.location.x += 1;
          enemyScript = scriptId;
          enemyNode = node.id;
        }
      }
    }
  }
  assert.ok(buffScript, '内容里应存在 party-buff 世界命令');
  assert.ok(enemyScript, '内容里应存在带坐标的 enemy-location 世界命令');

  const diffs = diffStoryContractSnapshots(before, buildStoryContractSnapshot(mutated));
  assert.ok(
    diffs.some(diff => diff.section === 'scripts' && diff.id === buffScript),
    `party-buff 强度变化必须被抓出（${buffScript}/${buffNode}）`,
  );
  assert.ok(
    diffs.some(diff => diff.section === 'scripts' && diff.id === enemyScript),
    `enemy-location 坐标变化必须被抓出（${enemyScript}/${enemyNode}）`,
  );
});
