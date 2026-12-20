import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Campaign, CampaignQuest } from '../src/domain/campaign.ts';
import type { DialogueAction } from '../src/domain/content.ts';
import type { StoryNode } from '../src/domain/story-graph.ts';
import {
  computeScriptNodeFadeEntry,
  expectedNarrationPresentation,
} from './migrate-lit-narration.ts';
import {
  COMPLETE_TEXT_WIRING,
  autoCompleteTextMode,
  completionNodesFor,
  completionTextSimilarity,
  dialogueTexts,
  existingCompletionDialogues,
  resolveCompleteTextMode,
  type CompleteTextWiringEntry,
  type CompleteTextWiringMode,
} from './complete-text-wiring.ts';

const CAMPAIGN_PATH = fileURLToPath(new URL('../public/content/campaign.json', import.meta.url));
const WORLD_PATH = fileURLToPath(new URL('../public/content/world.json', import.meta.url));

interface WorldActor { name?: string }
interface WorldActors { actors?: Record<string, WorldActor> }

type WiringOperation =
  | { kind: 'delete-complete-text'; quest: CampaignQuest }
  | { kind: 'insert-dialogue'; quest: CampaignQuest; script: string; nodeId: string; action: DialogueAction }
  | { kind: 'replace-dialogue'; quest: CampaignQuest; script: string; nodeId: string; index: number; action: DialogueAction }
  | { kind: 'create-complete-script'; quest: CampaignQuest; script: string; action: DialogueAction };

function loadCampaign(): Campaign {
  return JSON.parse(readFileSync(CAMPAIGN_PATH, 'utf8')) as Campaign;
}

function loadWorld(): WorldActors {
  return JSON.parse(readFileSync(WORLD_PATH, 'utf8')) as WorldActors;
}

function completeScriptName(questId: string): string {
  return `complete:${questId}`;
}

function speakerFor(quest: CampaignQuest, entry: CompleteTextWiringEntry, world: WorldActors): string | null {
  const actor = entry.actor ?? quest.delivery;
  if (!actor) return entry.speaker ?? null;
  return entry.speaker ?? world.actors?.[actor]?.name ?? actor;
}

function buildDialogue(
  quest: CampaignQuest,
  entry: CompleteTextWiringEntry,
  world: WorldActors,
  errors: string[],
  faded = false,
): DialogueAction | undefined {
  const text = quest.completeText;
  if (!text) {
    errors.push(`${quest.id}: 分类为 ${entry.mode}，但没有 completeText`);
    return undefined;
  }
  if (entry.mode === 'keep-narration') {
    const presentation = expectedNarrationPresentation(faded, text);
    return { type: 'dialogue', speaker: '', actor: null, portrait: null, presentation, text };
  }
  const actor = entry.actor ?? quest.delivery;
  const speaker = speakerFor(quest, entry, world);
  if (!actor || !speaker) {
    errors.push(`${quest.id}: keep-npc 缺少交付人 actor 或 speaker 覆盖`);
    return undefined;
  }
  return { type: 'dialogue', actor, portrait: entry.portrait ?? null, speaker, text };
}

function nodeFadeAtIndex(campaign: Campaign, scriptName: string, node: StoryNode, stopIndex: number): boolean {
  const script = campaign.scripts[scriptName];
  const starts = script ? [...(computeScriptNodeFadeEntry(scriptName, script).get(node.id) ?? [false])] : [false];
  let faded = starts.length > 0 && starts.every(Boolean);
  for (let i = 0; i < stopIndex && i < node.presentation.length; i++) {
    const action = node.presentation[i]!;
    if (action.type === 'fade') faded = action.opacity > 0;
  }
  return faded;
}

function dialogueMatchesExpected(actual: DialogueAction, expected: DialogueAction): boolean {
  return actual.text === expected.text
    && actual.speaker === expected.speaker
    && (actual.actor ?? null) === (expected.actor ?? null)
    && actual.presentation === expected.presentation
    && (actual.portrait ?? null) === (expected.portrait ?? null);
}

function insertBeforeFirstQuestPopup(node: StoryNode, action: DialogueAction): void {
  const popupIndex = node.presentation.findIndex(candidate => candidate.type === 'quest-popup');
  if (popupIndex === -1) node.presentation.push(action);
  else node.presentation.splice(popupIndex, 0, action);
}

function baseQuestsOf(campaign: Campaign): CampaignQuest[] {
  return campaign.quests.filter(quest => !quest.id.startsWith('quest-seq-'));
}

function planWiring(campaign: Campaign, world: WorldActors): { operations: WiringOperation[]; errors: string[] } {
  const operations: WiringOperation[] = [];
  const errors: string[] = [];

  for (const quest of baseQuestsOf(campaign)) {
    const mode = resolveCompleteTextMode(campaign, quest);
    if (!mode || mode === 'review') {
      if (quest.completeText) errors.push(`${quest.id}: completeText 尚未分类`);
      continue;
    }

    if (quest.completeText === undefined) {
      if (mode === 'keep-npc' || mode === 'keep-narration' || mode === 'already-wired') {
        errors.push(`${quest.id}: 分类为 ${mode}，但 completeText 已缺失`);
      }
      continue;
    }

    if (mode === 'drop-covered' || mode === 'drop-title') {
      operations.push({ kind: 'delete-complete-text', quest });
      continue;
    }

    if (mode === 'already-wired') {
      const exact = existingCompletionDialogues(campaign, quest).some(text => text === quest.completeText);
      if (!exact) errors.push(`${quest.id}: 标记为 already-wired，但交付剧情里找不到逐字文本`);
      continue;
    }

    const entry = COMPLETE_TEXT_WIRING[quest.id];
    if (!entry) {
      errors.push(`${quest.id}: ${mode} 缺少清单条目`);
      continue;
    }
    const targets = completionNodesFor(campaign, quest.id);
    if (targets.length === 0) {
      const action = buildDialogue(quest, entry, world, errors, false);
      if (!action) continue;
      if (!quest.delivery) {
        errors.push(`${quest.id}: 没有完成脚本、交付人或现成完成事件，无法接入 ${mode}`);
        continue;
      }
      if (quest.interactionEvent) {
        errors.push(`${quest.id}: 已绑定 interactionEvent (${quest.interactionEvent})，不能同时新建完成脚本`);
        continue;
      }
      const scriptName = completeScriptName(quest.id);
      if (campaign.scripts[scriptName]) {
        errors.push(`${quest.id}: 完成脚本 ${scriptName} 已存在但没有本任务的完成命令`);
        continue;
      }
      operations.push({ kind: 'create-complete-script', quest, script: scriptName, action });
      continue;
    }

    for (const target of targets) {
      const existingIndex = target.node.presentation.findIndex(
        candidate => candidate.type === 'dialogue' && candidate.text === quest.completeText,
      );
      if (existingIndex !== -1) {
        const faded = nodeFadeAtIndex(campaign, target.script, target.node, existingIndex);
        const expected = buildDialogue(quest, entry, world, errors, faded);
        if (!expected) continue;
        const actual = target.node.presentation[existingIndex] as DialogueAction;
        if (dialogueMatchesExpected(actual, expected)) continue;
        operations.push({
          kind: 'replace-dialogue',
          quest,
          script: target.script,
          nodeId: target.node.id,
          index: existingIndex,
          action: expected,
        });
        continue;
      }
      if (dialogueTexts(target.node.presentation).includes(quest.completeText)) continue;
      const popupIndex = target.node.presentation.findIndex(candidate => candidate.type === 'quest-popup');
      const insertIndex = popupIndex === -1 ? target.node.presentation.length : popupIndex;
      const faded = nodeFadeAtIndex(campaign, target.script, target.node, insertIndex);
      const action = buildDialogue(quest, entry, world, errors, faded);
      if (!action) continue;
      operations.push({
        kind: 'insert-dialogue',
        quest,
        script: target.script,
        nodeId: target.node.id,
        action,
      });
    }
  }

  return { operations, errors };
}

function createCompleteScript(campaign: Campaign, operation: Extract<WiringOperation, { kind: 'create-complete-script' }>): void {
  const settle: StoryNode = {
    id: 'settle',
    presentation: [operation.action],
    commands: [{ type: 'quest', command: { type: 'complete', quest: operation.quest.id } }],
    exit: { type: 'next', target: { script: operation.script, node: 'reward-popup' } },
  };
  const rewardPopup: StoryNode = {
    id: 'reward-popup',
    presentation: [{ type: 'quest-popup', kind: 'complete', quest: operation.quest.id }],
    commands: [],
    exit: { type: 'end' },
  };
  campaign.scripts[operation.script] = {
    entry: 'settle',
    nodes: [settle, rewardPopup],
    owner: { kind: 'quest', quest: operation.quest.id, role: 'complete' },
  };
  operation.quest.completeScript = operation.script;
}

function applyOperations(campaign: Campaign, operations: readonly WiringOperation[]): void {
  for (const operation of operations) {
    if (operation.kind === 'delete-complete-text') {
      delete operation.quest.completeText;
      continue;
    }
    if (operation.kind === 'create-complete-script') {
      createCompleteScript(campaign, operation);
      continue;
    }
    const script = campaign.scripts[operation.script];
    const node = script?.nodes.find(candidate => candidate.id === operation.nodeId);
    if (!node) throw new Error(`找不到插入目标：${operation.script}/${operation.nodeId}`);
    if (operation.kind === 'replace-dialogue') {
      node.presentation[operation.index] = operation.action;
      continue;
    }
    insertBeforeFirstQuestPopup(node, operation.action);
  }
}

function writeCampaign(campaign: Campaign): void {
  writeFileSync(CAMPAIGN_PATH, `${JSON.stringify(campaign, null, 2)}\n`);
}

function cell(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\t/g, '\\t').replace(/\r/g, '\\r').replace(/\n/g, '\\n');
}

function formatMode(mode: CompleteTextWiringMode | 'review' | undefined): string {
  return mode ?? '(无)';
}

function report(campaign: Campaign): void {
  const quests = baseQuestsOf(campaign);
  console.log([
    'id', 'title', 'group', 'completion', 'delivery', 'interactionEvent', 'completeScript',
    'state', 'completeText', 'existingDialogue', 'auto', 'similarity', 'suggested',
  ].join('\t'));
  const counts = new Map<string, number>();
  for (const quest of quests) {
    const auto = autoCompleteTextMode(campaign, quest);
    const suggested = resolveCompleteTextMode(campaign, quest);
    const mode = formatMode(suggested);
    counts.set(mode, (counts.get(mode) ?? 0) + 1);
    console.log([
      quest.id,
      quest.title,
      quest.groupId ?? '',
      quest.completion,
      quest.delivery ?? '',
      quest.interactionEvent ?? '',
      quest.completeScript ?? '',
      quest.completeText === undefined ? 'deleted' : 'present',
      quest.completeText ?? '',
      existingCompletionDialogues(campaign, quest).join(' | '),
      formatMode(auto),
      completionTextSimilarity(campaign, quest).toFixed(3),
      mode,
    ].map(cell).join('\t'));
  }
  console.log(`\n# 任务 ${quests.length} 个`);
  for (const [mode, count] of [...counts].sort((left, right) => left[0].localeCompare(right[0]))) {
    console.log(`# ${mode}\t${count}`);
  }
}

function check(campaign: Campaign, world: WorldActors): boolean {
  const quests = baseQuestsOf(campaign);
  const { operations, errors } = planWiring(campaign, world);
  const questIds = new Set(quests.map(quest => quest.id));
  for (const id of Object.keys(COMPLETE_TEXT_WIRING)) {
    if (!questIds.has(id)) errors.push(`清单条目 ${id} 对应的任务不存在`);
  }
  if (operations.length > 0) {
    errors.push(`写入结果不幂等：还有 ${operations.length} 个操作待执行`);
    for (const operation of operations) {
      if (operation.kind === 'delete-complete-text') errors.push(`  待删除：${operation.quest.id}.completeText`);
      else if (operation.kind === 'insert-dialogue') errors.push(`  待插入：${operation.quest.id} -> ${operation.script}/${operation.nodeId}`);
      else if (operation.kind === 'replace-dialogue') errors.push(`  待更新：${operation.quest.id} -> ${operation.script}/${operation.nodeId}[${operation.index}]`);
      else errors.push(`  待新建脚本：${operation.quest.id} -> ${operation.script}`);
    }
  }
  if (errors.length) {
    for (const error of errors) console.error(`✖ ${error}`);
    return false;
  }
  console.log(`✔ ${quests.length} 个任务分类完整，写入结果幂等`);
  return true;
}

function main(): void {
  const argument = process.argv[2];
  const campaign = loadCampaign();
  const world = loadWorld();

  if (argument === '--report') {
    report(campaign);
  } else if (argument === '--apply') {
    const { operations, errors } = planWiring(campaign, world);
    if (errors.length) {
      for (const error of errors) console.error(`✖ ${error}`);
      process.exitCode = 1;
    } else {
      if (operations.length > 0) {
        applyOperations(campaign, operations);
        writeCampaign(campaign);
      }
      console.log(`✔ 已执行 ${operations.length} 个操作`);
    }
  } else if (argument === '--check') {
    if (!check(campaign, world)) process.exitCode = 1;
  } else {
    console.error('用法：node tools/wire-complete-text.ts --report | --apply | --check');
    process.exitCode = 2;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
