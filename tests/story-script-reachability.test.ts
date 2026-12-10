import assert from 'node:assert/strict';
import test from 'node:test';
import { storyExitTargets, type StoryNode, type StoryNodeRef, type StoryScript } from '../src/domain/story-graph.ts';
import { loadOfficialQuestContent } from './support/quest-content.ts';

const content = loadOfficialQuestContent();
const scripts = content.campaign.scripts;

const nodeIndex = new Map(Object.entries(scripts).map(([name, script]) => [
  name,
  new Map(script.nodes.map(node => [node.id, node])),
]));

/** 内容里所有正式的脚本入口：事件、任务脚本、摆放交互脚本。 */
function externalEntryScripts(): Set<string> {
  const entries = new Set<string>();
  for (const event of content.campaign.events) entries.add(event.script);
  for (const quest of content.campaign.quests) {
    if (quest.offerScript) entries.add(quest.offerScript);
    if (quest.completeScript) entries.add(quest.completeScript);
  }
  for (const placement of [...content.campaign.placements, ...(content.campaign.mapEntryPlacements ?? [])]) {
    if (placement.afterInteractScript) entries.add(placement.afterInteractScript);
  }
  for (const map of content.maps.values()) {
    for (const entity of map.entities ?? []) {
      if (entity.afterInteractScript) entries.add(entity.afterInteractScript);
    }
  }
  return entries;
}

/** 所有脚本出口指向的 script/node。 */
function targetedNodes(): Set<string> {
  const targets = new Set<string>();
  for (const script of Object.values(scripts)) {
    for (const node of script.nodes) {
      for (const target of storyExitTargets(node.exit)) targets.add(`${target.script}/${target.node}`);
    }
  }
  return targets;
}

/** 从某个脚本入口出发，跨脚本跟踪所有出口，返回实际到达的 script/node。 */
function reachableNodes(startScript: string): Set<string> {
  const reached = new Set<string>();
  const stack: StoryNodeRef[] = [{ script: startScript, node: scripts[startScript]!.entry }];
  while (stack.length) {
    const ref = stack.pop()!;
    const key = `${ref.script}/${ref.node}`;
    if (reached.has(key)) continue;
    reached.add(key);
    const node: StoryNode | undefined = nodeIndex.get(ref.script)?.get(ref.node);
    if (!node) continue;
    for (const target of storyExitTargets(node.exit)) stack.push(target);
  }
  return reached;
}

test('每个剧情脚本入口都有外部调用者，或本身被其他脚本明确跳入', () => {
  const entries = externalEntryScripts();
  const targets = targetedNodes();
  const orphans = Object.entries(scripts)
    .filter(([name, script]: [string, StoryScript]) =>
      !entries.has(name) && !targets.has(`${name}/${script.entry}`))
    .map(([name]) => name);
  assert.deepEqual(orphans, [], `发现入口无人调用的剧情脚本：\n${orphans.join('\n')}`);
});

test('每个脚本节点都能从脚本入口到达', () => {
  const dead: string[] = [];
  for (const [name, script] of Object.entries(scripts)) {
    const reached = reachableNodes(name);
    for (const node of script.nodes) {
      if (!reached.has(`${name}/${node.id}`)) dead.push(`${name}/${node.id}`);
    }
  }
  assert.deepEqual(dead, [], `发现不可达的剧情节点：\n${dead.join('\n')}`);
});
