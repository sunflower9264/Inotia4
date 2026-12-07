#!/usr/bin/env node
/**
 * 舞台地图审计：逐个剧本核对舞台是否写死具体地图，并收集全部静态走位错误。
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import type { WorldMap } from '../src/domain/content.ts';
import { storyExitTargets, type StoryNode, type StoryNodeRef } from '../src/domain/story-graph.ts';
import { parseCampaign, parseMap, parseWorld } from '../src/application/content-validation.ts';
import { validateStoryPerformance } from '../src/application/story-performance-validation.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relative: string): unknown =>
  JSON.parse(fs.readFileSync(path.join(ROOT, 'public', relative), 'utf8'));

const campaign = parseCampaign(read('content/campaign.json'));
const world = parseWorld(read('content/world.json'));
const maps = new Map<string, WorldMap>();
for (const reference of world.maps) {
  const map = parseMap(read(reference.file));
  maps.set(map.id, map);
}

const errors: Error[] = [];
validateStoryPerformance(world, campaign, maps, undefined, error => errors.push(error));

type NodeAction = StoryNode['presentation'][number];
const NON_VISUAL_ACTIONS = new Set<NodeAction['type']>(['sound', 'music', 'stop-audio', 'quest-popup', 'fade', 'wait', 'camera-point']);
const hasVisibleAction = (action: NodeAction): boolean =>
  action.type === 'parallel' ? action.actions.some(hasVisibleAction) : !NON_VISUAL_ACTIONS.has(action.type);

let stages = 0;
for (const script of Object.values(campaign.scripts)) {
  for (const node of script.nodes) {
    if (node.stage) stages++;
    for (const action of node.presentation) {
      if (action.type === 'stage') stages++;
    }
  }
}

const stagelessEvents: string[] = [];
for (const scriptName of new Set(campaign.events.map(event => event.script))) {
  const entryScript = campaign.scripts[scriptName];
  if (!entryScript) continue;
  const visited = new Set<string>();
  const queue: StoryNodeRef[] = [{ script: scriptName, node: entryScript.entry }];
  let hasStage = false;
  let hasVisiblePresentation = false;
  while (queue.length) {
    const ref = queue.pop()!;
    const key = `${ref.script}/${ref.node}`;
    if (visited.has(key)) continue;
    visited.add(key);
    const node = campaign.scripts[ref.script]?.nodes.find(candidate => candidate.id === ref.node);
    if (!node) continue;
    if (node.stage || node.presentation.some(action => action.type === 'stage')) hasStage = true;
    if (node.presentation.some(hasVisibleAction)) hasVisiblePresentation = true;
    for (const target of storyExitTargets(node.exit)) queue.push(target);
  }
  if (hasVisiblePresentation && !hasStage) stagelessEvents.push(scriptName);
}

const raw = fs.readFileSync(path.join(ROOT, 'public', 'content', 'campaign.json'), 'utf8');
const dynamicMarkers = (raw.match(/"mapFromWorld"/g) ?? []).length;
console.log(`舞台动作 ${stages} 个，无舞台事件脚本 ${stagelessEvents.length} 个，残留 mapFromWorld ${dynamicMarkers} 处`);
if (!errors.length && !dynamicMarkers && !stagelessEvents.length) {
  console.log('舞台地图审计通过');
  process.exitCode = 0;
} else {
  for (const name of stagelessEvents) console.error(`- 事件脚本缺少具体舞台地图：${name}`);
  for (const error of errors) console.error(`- ${error.message}`);
  process.exitCode = 1;
}
