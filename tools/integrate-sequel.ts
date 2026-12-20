#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import {
  parseBattle,
  parseCampaign,
  parseItemCatalog,
  parseMap,
  parseWorld,
  validateStoryItems,
} from '../src/application/content-validation.ts';
import {
  validateDeclarativeWorldContract,
  validateStoryReferences,
} from '../src/application/story-reference-validation.ts';
import type { Campaign } from '../src/domain/campaign.ts';
import type { WorldMap } from '../src/domain/content.ts';
import { auditQuestPlaces, type QuestPlaceChange } from './derive-quest-places.ts';
import { applyEarlyHooks } from './sequel-integration/early-hooks-patch.ts';
import { applySequelCampaign } from './sequel-integration/sequel-compiler.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const CAMPAIGN_PATH = path.join(PUBLIC_DIR, 'content', 'campaign.json');

function readJson(relativeToPublic: string): unknown {
  const fullPath = path.join(PUBLIC_DIR, relativeToPublic);
  return JSON.parse(fs.readFileSync(fullPath, 'utf8'));
}

function applyPlaceChanges(campaign: Campaign, changes: readonly QuestPlaceChange[]): void {
  const questById = new Map(campaign.quests.map(quest => [quest.id, quest]));
  for (const change of changes) {
    const quest = questById.get(change.questId);
    if (!quest?.places) continue;
    quest.places[change.phase] = change.nextPlace;
  }
}

function buildIntegratedCampaign(): {
  readonly serialized: string;
  readonly currentSerialized: string;
  readonly summary: string;
} {
  const currentSerialized = fs.readFileSync(CAMPAIGN_PATH, 'utf8');
  const campaign = parseCampaign(JSON.parse(currentSerialized));
  const world = parseWorld(readJson('content/world.json'));
  const battle = parseBattle(readJson('content/battle.json'));
  const items = parseItemCatalog(readJson('content/items.json'));
  const maps = new Map<string, WorldMap>();
  for (const ref of world.maps) {
    maps.set(ref.id, parseMap(readJson(ref.file)));
  }

  const hooksResult = applyEarlyHooks(campaign, world);
  const sequelStats = applySequelCampaign(campaign, world, battle, items, maps);

  const placeAudit = auditQuestPlaces(campaign, maps);
  if (placeAudit.errors.length) {
    throw new Error(`任务地点推导报错：\n${placeAudit.errors.join('\n')}`);
  }
  if (placeAudit.changes.length) {
    applyPlaceChanges(campaign, placeAudit.changes);
  }

  const parsed = parseCampaign(campaign);
  validateStoryItems(parsed, items);
  validateStoryReferences(parsed, world, battle, maps, items);
  validateDeclarativeWorldContract(parsed);

  const serialized = `${JSON.stringify(campaign, null, 2)}\n`;
  const summary =
    `早中期钩子脚本 ${hooksResult.patchedScripts.length} 段（抉择 ${hooksResult.addedChoices.length}、标记 ${hooksResult.addedFlags.length}）；` +
    `续篇任务 ${sequelStats.quests} 个、分组 ${sequelStats.questGroups} 组、事件 ${sequelStats.events} 条、` +
    `脚本 ${sequelStats.scripts} 段、遭遇战 ${sequelStats.encounters} 场、摆放 ${sequelStats.placements} 处、` +
    `标记 ${sequelStats.flagsWritten} 个、抉择 ${sequelStats.choices} 处、分支 ${sequelStats.branches} 处、` +
    `对白/旁白 ${sequelStats.dialogueLines} 句（地点校准 ${placeAudit.changes.length} 处）`;

  return { serialized, currentSerialized, summary };
}

function main(): void {
  const mode = process.argv[2];
  if (mode !== '--check' && mode !== '--write') {
    console.error('用法：node tools/integrate-sequel.ts --check | --write');
    process.exitCode = 2;
    return;
  }

  const { serialized, currentSerialized, summary } = buildIntegratedCampaign();
  if (mode === '--check') {
    if (serialized !== currentSerialized) {
      console.error('✖ public/content/campaign.json 与续篇编译产物不一致；请运行 node tools/integrate-sequel.ts --write');
      console.error(`  编译摘要：${summary}`);
      process.exitCode = 1;
      return;
    }
    console.log(`✔ public/content/campaign.json 已与续篇编译结果同步（${summary}）`);
    return;
  }

  fs.writeFileSync(CAMPAIGN_PATH, serialized, 'utf8');
  console.log(`✔ 已写入 public/content/campaign.json（${summary}）`);
  console.log('提示：如后续调整任务地点，可运行 node tools/derive-quest-places.ts --check 复核。');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
