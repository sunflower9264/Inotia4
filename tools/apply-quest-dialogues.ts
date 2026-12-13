import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Campaign, CampaignQuest } from '../src/domain/campaign.ts';
import type { DialogueAction, WorldIndex } from '../src/domain/content.ts';
import type { StoryNode } from '../src/domain/story-graph.ts';
import { findUnexpectedMarkup } from '../src/domain/text-markup.ts';
import { QUEST_DIALOGUE_PACKS } from './quest-dialogue-packs/index.ts';
import type { DialoguePackEntry, PackDialogueLine } from './quest-dialogue-packs/types.ts';

const CAMPAIGN_PATH = fileURLToPath(new URL('../public/content/campaign.json', import.meta.url));
const WORLD_PATH = fileURLToPath(new URL('../public/content/world.json', import.meta.url));
const FORBIDDEN_INTERNAL_ID = /(?:quest|event|npc|enemy|native-group)-/;
const TERMINAL_LANDMARKS = new Set(['quest-178', 'quest-296', 'quest-297', 'quest-459', 'quest-472']);

type ApplyOp =
  | {
      kind: 'insert-node-dialogue';
      questId: string;
      script: string;
      nodeId: string;
      position: 'start' | 'end' | 'before-quest-popup';
      actions: DialogueAction[];
    }
  | {
      kind: 'create-offer-script';
      quest: CampaignQuest;
      script: string;
      actions: DialogueAction[];
    }
  | {
      kind: 'create-complete-script';
      quest: CampaignQuest;
      script: string;
      actions: DialogueAction[];
    };

function buildDialogueActions(
  entry: DialoguePackEntry,
  quest: CampaignQuest,
  world: WorldIndex,
  errors: string[],
): DialogueAction[] | undefined {
  if (!entry.lines.length) {
    errors.push(`${entry.questId}: 对白条目不能为空`);
    return undefined;
  }
  const actions: DialogueAction[] = [];
  for (const [index, line] of entry.lines.entries()) {
    const label = `${entry.questId}[${index}]`;
    const action = toDialogueAction(entry, quest, line, label, world, errors);
    if (!action) return undefined;
    actions.push(action);
  }
  return actions;
}

function toDialogueAction(
  entry: DialoguePackEntry,
  quest: CampaignQuest,
  line: PackDialogueLine,
  label: string,
  world: WorldIndex,
  errors: string[],
): DialogueAction | undefined {
  if (!line.text.trim()) {
    errors.push(`${label}: 对白正文不能为空`);
    return undefined;
  }
  const unexpected = findUnexpectedMarkup(line.text);
  if (unexpected.length) {
    errors.push(`${label}: 残留非法控制码 ${unexpected.join('、')}`);
    return undefined;
  }
  if (FORBIDDEN_INTERNAL_ID.test(line.text)) {
    errors.push(`${label}: 对白正文包含内部 ID`);
    return undefined;
  }
  if (line.kind === 'narration') {
    return { type: 'dialogue', speaker: '', actor: null, portrait: null, presentation: 'narration', text: line.text };
  }
  if (line.kind === 'kiyan') {
    return { type: 'dialogue', actor: 'kiyan', portrait: 'kiyan', speaker: '凯恩', text: line.text };
  }
  const fallbackActor = entry.kind === 'create-offer-script'
    ? quest.giver
    : entry.kind === 'create-complete-script'
      ? quest.delivery
      : undefined;
  const actor = line.actor ?? fallbackActor;
  if (!actor || !world.actors[actor]) {
    errors.push(`${label}: NPC 演员不存在 (${actor ?? '空'})`);
    return undefined;
  }
  const speaker = line.speaker ?? world.actors[actor]!.name;
  if (!speaker.trim()) {
    errors.push(`${label}: NPC 说话人为空`);
    return undefined;
  }
  const portrait = line.portrait ?? null;
  if (portrait && !world.portraits[portrait]) {
    errors.push(`${label}: NPC 立绘不存在 (${portrait})`);
    return undefined;
  }
  return { type: 'dialogue', actor, portrait, speaker, text: line.text };
}

function nodeDialogueTexts(node: StoryNode): string[] {
  return node.presentation
    .filter((action): action is DialogueAction => action.type === 'dialogue')
    .map(action => action.text);
}

function hasAllTextsInOrder(existing: readonly string[], expected: readonly string[]): boolean {
  let cursor = 0;
  for (const text of existing) {
    if (text === expected[cursor]) cursor++;
    if (cursor === expected.length) return true;
  }
  return false;
}

export function planQuestDialoguePacks(
  campaign: Campaign,
  world: WorldIndex,
  entries: readonly DialoguePackEntry[] = QUEST_DIALOGUE_PACKS,
): { operations: ApplyOp[]; errors: string[] } {
  const operations: ApplyOp[] = [];
  const errors: string[] = [];
  const questById = new Map(campaign.quests.map(quest => [quest.id, quest]));

  for (const entry of entries) {
    if (TERMINAL_LANDMARKS.has(entry.questId)) {
      errors.push(`${entry.questId}: 终态路标任务禁止注入交付/对白脚本`);
      continue;
    }
    const quest = questById.get(entry.questId);
    if (!quest) {
      errors.push(`${entry.questId}: 任务不存在`);
      continue;
    }
    const actions = buildDialogueActions(entry, quest, world, errors);
    if (!actions) continue;
    const expectedTexts = actions.map(action => action.text);

    if (entry.kind === 'insert-node-dialogue') {
      const script = campaign.scripts[entry.script];
      const node = script?.nodes.find(candidate => candidate.id === entry.nodeId);
      if (!script || !node) {
        errors.push(`${entry.questId}: 找不到目标节点 ${entry.script}/${entry.nodeId}`);
        continue;
      }
      if (hasAllTextsInOrder(nodeDialogueTexts(node), expectedTexts)) continue;
      operations.push({
        kind: 'insert-node-dialogue',
        questId: entry.questId,
        script: entry.script,
        nodeId: entry.nodeId,
        position: entry.position,
        actions,
      });
      continue;
    }

    if (entry.kind === 'create-offer-script') {
      if (quest.journal === false) {
        errors.push(`${entry.questId}: 日志外任务不能使用带 start-popup 的 create-offer-script`);
        continue;
      }
      const scriptName = `offer:${entry.questId}`;
      const existing = campaign.scripts[scriptName];
      const briefing = existing?.nodes.find(node => node.id === 'briefing');
      if (quest.offerScript === scriptName && briefing && hasAllTextsInOrder(nodeDialogueTexts(briefing), expectedTexts)) {
        continue;
      }
      operations.push({ kind: 'create-offer-script', quest, script: scriptName, actions });
      continue;
    }

    if (quest.journal !== false) {
      errors.push(`${entry.questId}: 日志内任务不应使用无弹窗 create-complete-script`);
      continue;
    }
    const scriptName = `complete:${entry.questId}`;
    const existing = campaign.scripts[scriptName];
    const settle = existing?.nodes.find(node => node.id === 'settle');
    if (quest.completeScript === scriptName && settle && hasAllTextsInOrder(nodeDialogueTexts(settle), expectedTexts)) {
      continue;
    }
    operations.push({ kind: 'create-complete-script', quest, script: scriptName, actions });
  }

  return { operations, errors };
}

function applyOperations(campaign: Campaign, operations: readonly ApplyOp[]): void {
  for (const op of operations) {
    if (op.kind === 'insert-node-dialogue') {
      const node = campaign.scripts[op.script]!.nodes.find(candidate => candidate.id === op.nodeId)!;
      if (op.position === 'start') {
        node.presentation.unshift(...op.actions);
      } else if (op.position === 'before-quest-popup') {
        const popupIndex = node.presentation.findIndex(action => action.type === 'quest-popup');
        if (popupIndex === -1) node.presentation.push(...op.actions);
        else node.presentation.splice(popupIndex, 0, ...op.actions);
      } else {
        node.presentation.push(...op.actions);
      }
      continue;
    }

    if (op.kind === 'create-offer-script') {
      const briefing: StoryNode = {
        id: 'briefing',
        presentation: [...op.actions],
        commands: [{ type: 'quest', command: { type: 'accept', quest: op.quest.id } }],
        exit: { type: 'next', target: { script: op.script, node: 'start-popup' } },
      };
      const startPopup: StoryNode = {
        id: 'start-popup',
        presentation: [{ type: 'quest-popup', kind: 'start', quest: op.quest.id }],
        commands: [],
        exit: { type: 'end' },
      };
      campaign.scripts[op.script] = {
        entry: 'briefing',
        nodes: [briefing, startPopup],
        owner: { kind: 'quest', quest: op.quest.id, role: 'offer' },
      };
      op.quest.offerScript = op.script;
      continue;
    }

    const settle: StoryNode = {
      id: 'settle',
      presentation: [...op.actions],
      commands: [{ type: 'quest', command: { type: 'complete', quest: op.quest.id } }],
      exit: { type: 'end' },
    };
    campaign.scripts[op.script] = {
      entry: 'settle',
      nodes: [settle],
      owner: { kind: 'quest', quest: op.quest.id, role: 'complete' },
    };
    op.quest.completeScript = op.script;
  }
}

function main(): void {
  const argument = process.argv[2];
  if (argument !== '--check' && argument !== '--apply') {
    console.error('用法：node tools/apply-quest-dialogues.ts --check | --apply');
    process.exitCode = 2;
    return;
  }

  const campaign = JSON.parse(readFileSync(CAMPAIGN_PATH, 'utf8')) as Campaign;
  const world = JSON.parse(readFileSync(WORLD_PATH, 'utf8')) as WorldIndex;
  const { operations, errors } = planQuestDialoguePacks(campaign, world);

  if (argument === '--apply') {
    if (errors.length) {
      for (const error of errors) console.error(`✖ ${error}`);
      process.exitCode = 1;
      return;
    }
    if (operations.length > 0) {
      applyOperations(campaign, operations);
      writeFileSync(CAMPAIGN_PATH, `${JSON.stringify(campaign, null, 2)}\n`);
    }
    console.log(`✔ 已执行 ${operations.length} 条任务对白注入（登记条目共 ${QUEST_DIALOGUE_PACKS.length} 条）`);
    return;
  }

  const checkErrors = [...errors];
  if (operations.length > 0) {
    checkErrors.push(`写入结果不幂等：还有 ${operations.length} 条任务对白待注入`);
    for (const op of operations) {
      if (op.kind === 'insert-node-dialogue') checkErrors.push(`  待插入：${op.questId} -> ${op.script}/${op.nodeId}`);
      else checkErrors.push(`  待新建：${op.quest.id} -> ${op.script}`);
    }
  }
  if (checkErrors.length) {
    for (const error of checkErrors) console.error(`✖ ${error}`);
    process.exitCode = 1;
    return;
  }
  console.log(`✔ ${QUEST_DIALOGUE_PACKS.length} 条任务对白数据包已全部注入且幂等`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main();
}
