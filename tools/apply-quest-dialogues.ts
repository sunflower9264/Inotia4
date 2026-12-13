import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Campaign, CampaignQuest } from '../src/domain/campaign.ts';
import type { DialogueAction, WorldIndex } from '../src/domain/content.ts';
import type { StoryNode, StoryScript } from '../src/domain/story-graph.ts';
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
  if (portrait != null && !world.portraits[portrait]) {
    errors.push(`${label}: NPC 立绘不存在 (${portrait})`);
    return undefined;
  }
  return { type: 'dialogue', actor, portrait, speaker, text: line.text };
}

function dialogueActionsEqual(left: DialogueAction, right: DialogueAction): boolean {
  return left.text === right.text
    && left.speaker === right.speaker
    && (left.actor ?? null) === (right.actor ?? null)
    && (left.portrait ?? null) === (right.portrait ?? null)
    && left.presentation === right.presentation;
}

function nodeDialogues(node: StoryNode): DialogueAction[] {
  return node.presentation.filter((action): action is DialogueAction => action.type === 'dialogue');
}

function dialogueListsEqual(existing: readonly DialogueAction[], expected: readonly DialogueAction[]): boolean {
  return existing.length === expected.length
    && existing.every((action, index) => dialogueActionsEqual(action, expected[index]!));
}

function hasContiguousActions(existing: readonly DialogueAction[], expected: readonly DialogueAction[]): boolean {
  if (expected.length === 0 || existing.length < expected.length) return false;
  for (let start = 0; start <= existing.length - expected.length; start++) {
    let matched = true;
    for (let offset = 0; offset < expected.length; offset++) {
      if (!dialogueActionsEqual(existing[start + offset]!, expected[offset]!)) {
        matched = false;
        break;
      }
    }
    if (matched) return true;
  }
  return false;
}

function isStandardOfferScript(script: StoryScript, questId: string, scriptName: string): boolean {
  if (script.entry !== 'briefing' || script.nodes.length !== 2) return false;
  const [briefing, startPopup] = script.nodes;
  if (!briefing || !startPopup || briefing.id !== 'briefing' || startPopup.id !== 'start-popup') return false;
  if (!briefing.presentation.every(action => action.type === 'dialogue')) return false;
  if (briefing.commands.length !== 1) return false;
  const acceptCmd = briefing.commands[0]!;
  if (acceptCmd.type !== 'quest' || acceptCmd.command.type !== 'accept' || acceptCmd.command.quest !== questId) {
    return false;
  }
  if (startPopup.commands.length !== 0 || startPopup.presentation.length !== 1) return false;
  const popup = startPopup.presentation[0]!;
  if (popup.type !== 'quest-popup' || popup.kind !== 'start' || popup.quest !== questId) return false;
  return briefing.exit.type === 'next'
    && briefing.exit.target.script === scriptName
    && briefing.exit.target.node === 'start-popup'
    && startPopup.exit.type === 'end';
}

function isStandardCompleteScript(script: StoryScript, questId: string): boolean {
  if (script.entry !== 'settle' || script.nodes.length !== 1) return false;
  const [settle] = script.nodes;
  if (!settle || settle.id !== 'settle') return false;
  if (!settle.presentation.every(action => action.type === 'dialogue')) return false;
  if (settle.commands.length !== 1) return false;
  const completeCmd = settle.commands[0]!;
  return completeCmd.type === 'quest'
    && completeCmd.command.type === 'complete'
    && completeCmd.command.quest === questId
    && settle.exit.type === 'end';
}

function planInsertNodeDialogue(
  campaign: Campaign,
  entry: Extract<DialoguePackEntry, { kind: 'insert-node-dialogue' }>,
  actions: DialogueAction[],
  operations: ApplyOp[],
  errors: string[],
): void {
  const script = campaign.scripts[entry.script];
  const node = script?.nodes.find(candidate => candidate.id === entry.nodeId);
  if (!script || !node) {
    errors.push(`${entry.questId}: 找不到目标节点 ${entry.script}/${entry.nodeId}`);
    return;
  }
  if (entry.position === 'before-quest-popup' && !node.presentation.some(action => action.type === 'quest-popup')) {
    errors.push(`${entry.questId}: ${entry.script}/${entry.nodeId} 没有任务弹窗，无法使用 before-quest-popup`);
    return;
  }
  const existing = nodeDialogues(node);
  if (hasContiguousActions(existing, actions)) return;
  const existingTexts = new Set(existing.map(action => action.text));
  if (actions.some(action => existingTexts.has(action.text))) {
    errors.push(
      `${entry.questId}: 目标节点 ${entry.script}/${entry.nodeId} 已存在部分重叠或元数据漂移的对白，请先清理旧注入再执行 --apply`,
    );
    return;
  }
  operations.push({
    kind: 'insert-node-dialogue',
    questId: entry.questId,
    script: entry.script,
    nodeId: entry.nodeId,
    position: entry.position,
    actions,
  });
}

function planCreateOfferScript(
  campaign: Campaign,
  quest: CampaignQuest,
  actions: DialogueAction[],
  seenOffers: Set<string>,
  operations: ApplyOp[],
  errors: string[],
): void {
  if (seenOffers.has(quest.id)) {
    errors.push(`${quest.id}: 重复登记了 create-offer-script`);
    return;
  }
  if (quest.journal === false) {
    errors.push(`${quest.id}: 日志外任务不能使用带 start-popup 的 create-offer-script`);
    return;
  }
  if (!quest.giver) {
    errors.push(`${quest.id}: 缺少发布人 giver，创建 offer 脚本将不可达`);
    return;
  }
  const scriptName = `offer:${quest.id}`;
  if (quest.offerScript && quest.offerScript !== scriptName) {
    errors.push(`${quest.id}: 已绑定其他接取脚本 (${quest.offerScript})，拒绝覆盖为 ${scriptName}`);
    return;
  }
  const existing = campaign.scripts[scriptName];
  if (existing && !isStandardOfferScript(existing, quest.id, scriptName)) {
    errors.push(`${quest.id}: 已有非标准脚本 ${scriptName}，拒绝整段覆盖`);
    return;
  }
  seenOffers.add(quest.id);
  const briefing = existing?.nodes.find(node => node.id === 'briefing');
  if (quest.offerScript === scriptName && briefing && dialogueListsEqual(nodeDialogues(briefing), actions)) {
    return;
  }
  operations.push({ kind: 'create-offer-script', quest, script: scriptName, actions });
}

function planCreateCompleteScript(
  campaign: Campaign,
  quest: CampaignQuest,
  actions: DialogueAction[],
  seenCompletes: Set<string>,
  operations: ApplyOp[],
  errors: string[],
): void {
  if (seenCompletes.has(quest.id)) {
    errors.push(`${quest.id}: 重复登记了 create-complete-script`);
    return;
  }
  if (quest.journal !== false) {
    errors.push(`${quest.id}: 日志内任务不应使用无弹窗 create-complete-script`);
    return;
  }
  if (!quest.delivery) {
    errors.push(`${quest.id}: 缺少交付人 delivery，创建 complete 脚本将不可达`);
    return;
  }
  if (quest.interactionEvent) {
    errors.push(`${quest.id}: 已绑定 interactionEvent (${quest.interactionEvent})，不能同时创建 completeScript`);
    return;
  }
  const scriptName = `complete:${quest.id}`;
  if (quest.completeScript && quest.completeScript !== scriptName) {
    errors.push(`${quest.id}: 已绑定其他交付脚本 (${quest.completeScript})，拒绝覆盖为 ${scriptName}`);
    return;
  }
  const existing = campaign.scripts[scriptName];
  if (existing && !isStandardCompleteScript(existing, quest.id)) {
    errors.push(`${quest.id}: 已有非标准脚本 ${scriptName}，拒绝整段覆盖`);
    return;
  }
  seenCompletes.add(quest.id);
  const settle = existing?.nodes.find(node => node.id === 'settle');
  if (quest.completeScript === scriptName && settle && dialogueListsEqual(nodeDialogues(settle), actions)) {
    return;
  }
  operations.push({ kind: 'create-complete-script', quest, script: scriptName, actions });
}

export function planQuestDialoguePacks(
  campaign: Campaign,
  world: WorldIndex,
  entries: readonly DialoguePackEntry[] = QUEST_DIALOGUE_PACKS,
): { operations: ApplyOp[]; errors: string[] } {
  const operations: ApplyOp[] = [];
  const errors: string[] = [];
  const questById = new Map(campaign.quests.map(quest => [quest.id, quest]));
  const seenOffers = new Set<string>();
  const seenCompletes = new Set<string>();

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

    if (entry.kind === 'insert-node-dialogue') {
      planInsertNodeDialogue(campaign, entry, actions, operations, errors);
    } else if (entry.kind === 'create-offer-script') {
      planCreateOfferScript(campaign, quest, actions, seenOffers, operations, errors);
    } else {
      planCreateCompleteScript(campaign, quest, actions, seenCompletes, operations, errors);
    }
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
        if (popupIndex === -1) throw new Error(`${op.script}/${op.nodeId} 没有任务弹窗`);
        node.presentation.splice(popupIndex, 0, ...op.actions);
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
