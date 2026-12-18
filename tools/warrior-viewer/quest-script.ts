import type { Campaign } from '../../src/domain/campaign.ts';
import type { ChoiceAction, DialogueLine, Facing, StoryCondition, StoryEncounterConditionStatus } from '../../src/domain/content.ts';
import type { QuestCommand } from '../../src/domain/quest-book.ts';
import { moneyText } from '../../src/domain/money.ts';
import { storyExitTargets, type StoryCommand, type StoryNode, type StoryNodeRef } from '../../src/domain/story-graph.ts';
import type { PerformanceAction, StoryStage } from '../../src/domain/story-performance.ts';
import type { StoryEncounter, StoryWorldCommand } from '../../src/domain/story-world.ts';
import { textRuns } from '../../src/domain/text-markup.ts';
import {
  actorLabel, conditionText, encounterMeta, enemyLabel, flagLabel,
  itemLabel, mapLabel, plainText, questTitle, type NameBook,
} from './quest-format.ts';

export interface TextRunView {
  text: string;
  color: string;
}

export interface DialogueBlock {
  type: 'dialogue';
  speaker: string;
  presentation?: 'screen' | 'narration';
  runs: TextRunView[];
}

/** 剧本卡片中显示的说话人标签：系统旁白、黑幕旁白、角色名或兜底「旁白」。 */
export function dialogueSpeakerLabel(block: Pick<DialogueBlock, 'speaker' | 'presentation'>): string {
  if (block.presentation === 'narration') return '系统旁白';
  if (block.presentation === 'screen') return '黑幕旁白';
  return block.speaker.trim() || '旁白';
}

export interface DirectionBlock {
  type: 'direction';
  label: string;
  text: string;
}

export interface ChoiceOptionView {
  label: string;
  value: string;
  lines: DialogueBlock[];
}

export interface ChoiceBlock {
  type: 'choice';
  prompt: string;
  description?: string;
  options: ChoiceOptionView[];
}

export interface NoteBlock {
  type: 'note';
  text: string;
}

export interface EffectBlock {
  type: 'effect';
  text: string;
}

export type BranchKind = 'condition' | 'won' | 'lost' | 'otherwise';

export interface BranchBlock {
  type: 'branch';
  kind: BranchKind;
  condition: string;
  then: ScriptBlock[];
  otherwise: ScriptBlock[];
}

export type ScriptBlock = DialogueBlock | DirectionBlock | ChoiceBlock | NoteBlock | EffectBlock | BranchBlock;

export interface ScriptView {
  scriptName: string;
  blocks: ScriptBlock[];
  lineCount: number;
  stageCount: number;
  truncated: boolean;
}

export const MAX_SCRIPT_DEPTH = 32;
const MAX_SCRIPT_BLOCKS = 1200;

const FACING_LABELS: Record<Facing, string> = {
  north: '北',
  south: '南',
  east: '东',
  west: '西',
};

const POSE_LABELS: Record<string, string> = {
  stand: '站定',
  'fall-down': '倒地',
  'heavy-blow': '重击',
  recovery: '起身',
  'lie-down': '躺下',
  'lie-side': '侧躺',
  sway: '摇晃',
  cry: '哭泣',
  'look-around': '环顾四周',
  'pick-up': '拾取',
  give: '递出',
  'demon-lord-attack': '魔王攻击',
  'demon-lord-skill': '魔王技能',
  'skill-2': '技能动作',
};

function encounterEnemyLabel(encounter: StoryEncounter, names: NameBook): string | undefined {
  const enemies = [...new Set(encounter.spawns.map(spawn => {
    const label = enemyLabel(names, spawn.enemyId);
    return label === '未知敌人' ? '敌人' : label;
  }))];
  return enemies.length ? enemies.join('、') : undefined;
}

function encounterActionText(encounter: StoryEncounter, names: NameBook): string {
  const enemies = encounterEnemyLabel(encounter, names) ?? '敌人';
  const map = encounter.map ? names.maps[encounter.map] : undefined;
  const base = map ? `进入剧情战斗：「${map}」对抗「${enemies}」` : `进入剧情战斗：对抗「${enemies}」`;
  return encounter.barriers?.length ? `${base}（战斗期间封锁场地）` : base;
}

/** 从剧本的战斗命令与等待战斗节点提取每场战斗对应的敌人中文名，避免展示内部 encounter id。 */
export function buildEncounterLabels(campaign: Campaign, names: NameBook): Map<string, string> {
  const labels = new Map<string, string>();
  for (const [id, meta] of Object.entries(names.encounters)) labels.set(id, meta.enemies);
  const record = (encounter: StoryEncounter): void => {
    const label = encounterEnemyLabel(encounter, names);
    if (!label) return;
    if (!labels.has(encounter.id)) labels.set(encounter.id, label);
    if (encounter.definitionId && !labels.has(encounter.definitionId)) labels.set(encounter.definitionId, label);
  };
  for (const script of Object.values(campaign.scripts)) {
    for (const node of script.nodes) {
      for (const command of node.commands) {
        if (command.type === 'encounter') record(command.encounter);
        else if (command.type === 'world' && command.command.kind === 'encounter') record(command.command.encounter);
      }
      if (node.exit.type === 'waitEncounter') record(node.exit.encounter);
    }
  }
  return labels;
}

function encounterStatusText(
  encounterId: string,
  status: StoryEncounterConditionStatus,
  names: NameBook,
  encounterLabels?: ReadonlyMap<string, string>,
): string {
  const label = encounterMeta(names, encounterId)?.enemies ?? encounterLabels?.get(encounterId);
  if (label) {
    if (status === 'won') return `在「${label}」战斗中获胜`;
    if (status === 'lost') return `在「${label}」战斗中落败`;
    return `正在与「${label}」战斗`;
  }
  if (status === 'won') return '在剧情战斗中获胜';
  if (status === 'lost') return '在剧情战斗中落败';
  return '正在进行剧情战斗';
}

/** 补齐 encounter 条件的中文文案，优先读取 NameBook.encounters 并兼容传入的 encounterLabels。 */
export function storyConditionText(
  condition: StoryCondition | undefined,
  names: NameBook,
  encounterLabels?: ReadonlyMap<string, string>,
): string {
  if (!condition) return conditionText(condition, names);
  switch (condition.type) {
    case 'all':
      return condition.conditions.length
        ? condition.conditions.map(child => storyConditionText(child, names, encounterLabels)).join('，并且')
        : '始终满足';
    case 'any':
      return condition.conditions.length
        ? condition.conditions.map(child => storyConditionText(child, names, encounterLabels)).join('，或者')
        : '不会满足';
    case 'not':
      return `不满足（${storyConditionText(condition.condition, names, encounterLabels)}）`;
    case 'encounter':
      return encounterStatusText(condition.encounter, condition.status, names, encounterLabels);
    default:
      return conditionText(condition, names);
  }
}


function dialogueBlock(action: DialogueLine): DialogueBlock {
  return {
    type: 'dialogue',
    speaker: action.speaker,
    ...(action.presentation ? { presentation: action.presentation } : {}),
    runs: textRuns(action.text),
  };
}

function aliasFallback(names: NameBook, target: string): string {
  if (target === 'player') return '主角';
  const label = actorLabel(names, target);
  return label === '未知人物' ? '角色' : label;
}

function stageDirection(stage: StoryStage, names: NameBook): DirectionBlock {
  const cast = [...new Set(stage.cast.map(member => castNameForMember(member, names)))];
  const details = [`地图「${mapLabel(names, stage.map)}」`];
  if (!stage.playerVisible) details.push('主角不在画面里');
  if (cast.length) details.push(`出场人物：${cast.join('、')}`);
  else if (stage.playerVisible) details.push('画面里只有主角');
  else details.push('画面里没有其他人物');
  if (stage.camera) details.push(`镜头对准 (${stage.camera.x}, ${stage.camera.y})`);
  return { type: 'direction', label: '舞台', text: details.join('；') };
}

function castNameForMember(member: StoryStage['cast'][number], names: NameBook): string {
  if (member.id === 'player') return '主角';
  const candidates = [member.id, member.actor, member.characterId, member.memberId];
  for (const candidate of candidates) if (candidate && names.actors[candidate]) return names.actors[candidate];
  return '角色';
}

function performanceDirection(
  action: Exclude<PerformanceAction, { type: 'stage' }>,
  names: NameBook,
  aliasNames: ReadonlyMap<string, string>,
): DirectionBlock | undefined {
  const nameOf = (target: string): string => aliasNames.get(target) ?? aliasFallback(names, target);
  switch (action.type) {
    case 'appear':
      return { type: 'direction', label: '出场', text: `「${nameOf(action.target)}」出场，站在 (${action.x}, ${action.y})` };
    case 'show':
      return { type: 'direction', label: '出场', text: `「${nameOf(action.target)}」在原地现身` };
    case 'leave':
      return { type: 'direction', label: '退场', text: `「${nameOf(action.target)}」离开画面` };
    case 'walk':
      return { type: 'direction', label: '走位', text: `「${nameOf(action.target)}」走到 (${action.x}, ${action.y})` };
    case 'face':
      return { type: 'direction', label: '朝向', text: `「${nameOf(action.target)}」转向${FACING_LABELS[action.facing]}方` };
    case 'pose':
      return {
        type: 'direction',
        label: '动作',
        text: `「${nameOf(action.target)}」做出「${POSE_LABELS[action.pose] ?? '剧情动作'}」`,
      };
    case 'effect':
      return { type: 'direction', label: '特效', text: `「${nameOf(action.target)}」身上播放特效` };
    case 'location-effect':
      return { type: 'direction', label: '特效', text: `地图 (${action.x}, ${action.y}) 处播放一次特效` };
    case 'camera':
      return {
        type: 'direction',
        label: '镜头',
        text: `镜头${action.motion === 'pan' ? '平移' : '切'}到「${nameOf(action.target)}」`,
      };
    case 'camera-point':
      return {
        type: 'direction',
        label: '镜头',
        text: `镜头${action.motion === 'pan' ? '平移' : '切'}到 (${action.x}, ${action.y})`,
      };
    case 'fade': {
      const seconds = (action.durationMs / 1000).toFixed(1);
      return {
        type: 'direction',
        label: '淡入淡出',
        text: action.opacity > 0 ? `画面淡出，用 ${seconds} 秒遮住地图` : `画面淡入，用 ${seconds} 秒露出地图`,
      };
    }
    case 'instant-message':
      return { type: 'direction', label: '屏幕文字', text: plainText(action.text) };
    case 'world-object':
      return { type: 'direction', label: '场景', text: `场景物件${action.command.kind === 'place' ? '出现' : action.command.kind === 'show' ? '显现' : '变化'}` };
    case 'town-pose':
      return { type: 'direction', label: '演出', text: action.enabled ? '主角收起武器' : '主角拿出武器' };
    case 'refresh-appearance':
      return { type: 'direction', label: '演出', text: '角色外观刷新' };
    case 'map-effect':
      return { type: 'direction', label: '演出', text: action.enabled ? '地图画面进入褪色效果' : '地图画面恢复正常颜色' };
    default:
      return undefined;
  }
}

function questCommandBlock(command: QuestCommand, names: NameBook): EffectBlock | undefined {
  switch (command.type) {
    case 'accept':
      return { type: 'effect', text: `接取任务「${questTitle(names, command.quest)}」` };
    case 'complete':
    case 'script-complete':
      return { type: 'effect', text: `完成任务「${questTitle(names, command.quest)}」` };
    case 'script-ready':
      return { type: 'effect', text: `任务「${questTitle(names, command.quest)}」进入待交付` };
    case 'reset':
      return { type: 'effect', text: `重置任务「${questTitle(names, command.quest)}」` };
    case 'reset-side-quests':
      return { type: 'effect', text: '重置进行中的支线任务' };
    case 'fact':
      return { type: 'effect', text: '推进任务进度' };
    default:
      return undefined;
  }
}

function worldCommandEffect(command: StoryWorldCommand, names: NameBook): EffectBlock {
  switch (command.kind) {
    case 'remove-enemy': {
      const enemy = enemyLabel(names, command.enemyId);
      const enemyText = enemy === '未知敌人' ? '敌人' : enemy;
      return {
        type: 'effect',
        text: command.map ? `撤除「${mapLabel(names, command.map)}」的「${enemyText}」` : `撤除「${enemyText}」`,
      };
    }
    case 'actor-appearance': {
      const actor = actorLabel(names, command.actor);
      const actorText = actor === '未知人物' ? '角色' : actor;
      return { type: 'effect', text: `切换「${actorText}」的外观造型` };
    }
    case 'party-buff':
      return {
        type: 'effect',
        text: command.buff === 'story-trap' ? '触发剧情陷阱效果' : '施加队伍状态效果',
      };
    case 'encounter':
      return { type: 'effect', text: encounterActionText(command.encounter, names) };
    case 'flag': {
      const label = flagLabel(names, command.id);
      return { type: 'effect', text: command.value ? `记录状态「${label}」` : `清除状态「${label}」` };
    }
    default:
      return { type: 'effect', text: '世界状态发生变化' };
  }
}

function commandEffect(command: StoryCommand, names: NameBook): EffectBlock | undefined {
  switch (command.type) {
    case 'quest':
      return questCommandBlock(command.command, names);
    case 'item-give':
      return { type: 'effect', text: `获得「${itemLabel(names, command.item)}」×${command.quantity}` };
    case 'item-take':
      return { type: 'effect', text: `失去「${itemLabel(names, command.item)}」×${command.quantity}` };
    case 'money-give':
      return { type: 'effect', text: `获得 ${moneyText(command.amount)}` };
    case 'money-take':
      return { type: 'effect', text: `失去 ${moneyText(command.amount)}` };
    case 'exp-give':
      return { type: 'effect', text: `获得经验值 ${command.amount}` };
    case 'party-join':
      return { type: 'effect', text: `「${actorLabel(names, command.companion) === '未知人物' ? '伙伴' : actorLabel(names, command.companion)}」加入队伍` };
    case 'party-leave':
      return { type: 'effect', text: `「${actorLabel(names, command.companion) === '未知人物' ? '伙伴' : actorLabel(names, command.companion)}」离开队伍` };
    case 'equip':
      return { type: 'effect', text: `装备「${itemLabel(names, command.item)}」` };
    case 'unequip-destroy':
      return { type: 'effect', text: `移除「${itemLabel(names, command.item)}」` };
    case 'health':
      return { type: 'effect', text: '调整了生命值' };
    case 'mana':
      return { type: 'effect', text: '调整了魔力值' };
    case 'party-control':
      return { type: 'effect', text: '切换了操控角色' };
    case 'world':
      return worldCommandEffect(command.command, names);
    case 'flag': {
      const label = flagLabel(names, command.flag);
      return { type: 'effect', text: command.value === false ? `清除状态「${label}」` : `记录状态「${label}」` };
    }
    case 'choice':
      return { type: 'effect', text: '记录一次选择' };
    case 'item-drop':
      return { type: 'effect', text: `掉落「${itemLabel(names, command.item)}」×${command.quantity}` };
    case 'travel':
      return { type: 'effect', text: `前往「${mapLabel(names, command.destination.map)}」` };
    case 'encounter':
      return { type: 'effect', text: encounterActionText(command.encounter, names) };
    case 'interaction':
    case 'talk':
      return { type: 'effect', text: '推进任务进度' };
    default:
      return undefined;
  }
}

interface RenderState {
  blocks: ScriptBlock[];
  lineCount: number;
  stageCount: number;
  truncated: boolean;
}

function nodeKey(ref: StoryNodeRef): string {
  return `${ref.script}\u0000${ref.node}`;
}

function lookupNode(campaign: Campaign, ref: StoryNodeRef): StoryNode | undefined {
  return campaign.scripts[ref.script]?.nodes.find(candidate => candidate.id === ref.node);
}

function reachableNodes(
  campaign: Campaign,
  start: StoryNodeRef,
  stopAt?: string,
): Map<string, { ref: StoryNodeRef; dist: number }> {
  const visited = new Map<string, { ref: StoryNodeRef; dist: number }>();
  const queue: { ref: StoryNodeRef; dist: number }[] = [{ ref: start, dist: 0 }];
  while (queue.length > 0) {
    const current = queue.shift()!;
    const key = nodeKey(current.ref);
    if (key === stopAt || visited.has(key)) continue;
    visited.set(key, current);
    const node = lookupNode(campaign, current.ref);
    if (!node) continue;
    for (const target of storyExitTargets(node.exit)) {
      const targetKey = nodeKey(target);
      if (targetKey !== stopAt && !visited.has(targetKey)) {
        queue.push({ ref: target, dist: current.dist + 1 });
      }
    }
  }
  return visited;
}

function allPathsReach(
  campaign: Campaign,
  start: StoryNodeRef,
  targetKey: string,
  stopAt: string | undefined,
  visiting: Set<string>,
  memo: Map<string, boolean>,
): boolean {
  const key = nodeKey(start);
  if (key === targetKey) return true;
  if (key === stopAt || visiting.has(key)) return false;
  const cached = memo.get(key);
  if (cached !== undefined) return cached;
  const node = lookupNode(campaign, start);
  if (!node) return false;
  const targets = storyExitTargets(node.exit);
  if (targets.length === 0) {
    memo.set(key, false);
    return false;
  }
  visiting.add(key);
  const ok = targets.every(next => allPathsReach(campaign, next, targetKey, stopAt, visiting, memo));
  visiting.delete(key);
  memo.set(key, ok);
  return ok;
}

/** 找出 branch 两条分支最近的严格后支配汇合点（所有未提前终止的路径都必经该节点）。 */
function findBranchJoin(
  campaign: Campaign,
  thenRef: StoryNodeRef,
  otherwiseRef: StoryNodeRef,
  stopAt?: string,
): StoryNodeRef | undefined {
  const thenReach = reachableNodes(campaign, thenRef, stopAt);
  const otherwiseReach = reachableNodes(campaign, otherwiseRef, stopAt);
  const candidates: { key: string; ref: StoryNodeRef; dist: number }[] = [];
  for (const [key, entry] of thenReach) {
    const other = otherwiseReach.get(key);
    if (other) candidates.push({ key, ref: entry.ref, dist: entry.dist + other.dist });
  }
  candidates.sort((left, right) => left.dist - right.dist);
  for (const candidate of candidates) {
    const memoThen = new Map<string, boolean>();
    const memoElse = new Map<string, boolean>();
    if (
      allPathsReach(campaign, thenRef, candidate.key, stopAt, new Set(), memoThen)
      && allPathsReach(campaign, otherwiseRef, candidate.key, stopAt, new Set(), memoElse)
    ) {
      return candidate.ref;
    }
  }
  return undefined;
}

function isQuestIdempotentGuard(
  condition: StoryCondition,
  thenBlocks: readonly ScriptBlock[],
  otherwiseBlocks: readonly ScriptBlock[],
): boolean {
  if (condition.type !== 'quest') return false;
  if (condition.status !== 'active' && condition.status !== 'completed') return false;
  return thenBlocks.length === 0
    && otherwiseBlocks.length > 0
    && otherwiseBlocks.every(block => block.type === 'effect');
}

function renderNode(
  campaign: Campaign,
  names: NameBook,
  ref: StoryNodeRef,
  depth: number,
  path: ReadonlySet<string>,
  state: RenderState,
  aliasNames: Map<string, string>,
  encounterLabels?: ReadonlyMap<string, string>,
  stopAt?: string,
): void {
  const key = nodeKey(ref);
  if (stopAt && key === stopAt) return;
  if (state.truncated) return;
  if (depth > MAX_SCRIPT_DEPTH) {
    state.blocks.push({ type: 'note', text: '这段剧情分叉太深，后面的内容已省略。' });
    state.truncated = true;
    return;
  }
  const script = campaign.scripts[ref.script];
  const node = script?.nodes.find(candidate => candidate.id === ref.node);
  if (!script || !node) {
    state.blocks.push({ type: 'note', text: '这段剧情里有一个找不到的节点，后面的内容已省略。' });
    state.truncated = true;
    return;
  }
  if (path.has(key)) {
    state.blocks.push({ type: 'note', text: '剧情回到之前看过的节点，后续内容省略。' });
    return;
  }
  const nextPath = new Set(path);
  nextPath.add(key);

  const push = (block: ScriptBlock): void => {
    if (state.blocks.length >= MAX_SCRIPT_BLOCKS) {
      state.blocks.push({ type: 'note', text: '这段剧情太长，后面的内容已省略。' });
      state.truncated = true;
      return;
    }
    state.blocks.push(block);
  };

  const pushPerformance = (action: PerformanceAction): void => {
    if (action.type === 'stage') {
      state.stageCount++;
      for (const member of action.cast) {
        if (member.id !== 'player') aliasNames.set(member.id, castNameForMember(member, names));
      }
      push(stageDirection(action, names));
      return;
    }
    if (action.type === 'parallel') {
      for (const child of action.actions) pushPerformance(child);
      return;
    }
    const direction = performanceDirection(action, names, aliasNames);
    if (direction) push(direction);
  };

  let choiceBlock: ChoiceBlock | undefined;
  for (const action of node.presentation) {
    if (state.truncated) return;
    if (action.type === 'dialogue') {
      const block = dialogueBlock(action);
      push(block);
      state.lineCount++;
    } else if (action.type === 'choice') {
      choiceBlock = choiceView(action);
      push(choiceBlock);
      state.lineCount += choiceBlock.options.reduce((count, option) => count + option.lines.length, 0);
    } else if (action.type === 'quest-popup') {
      push({
        type: 'effect',
        text: action.kind === 'start'
          ? `任务面板弹出：接取「${questTitle(names, action.quest)}」`
          : `任务面板弹出：完成「${questTitle(names, action.quest)}」`,
      });
    } else {
      pushPerformance(action);
    }
  }

  for (const command of node.commands) {
    if (state.truncated) return;
    const effect = commandEffect(command, names);
    if (effect) push(effect);
  }

  renderExit(campaign, names, node, choiceBlock, depth, nextPath, state, aliasNames, encounterLabels, stopAt);
}

function choiceView(action: ChoiceAction): ChoiceBlock {
  return {
    type: 'choice',
    prompt: plainText(action.prompt),
    description: action.description ? plainText(action.description) : undefined,
    options: action.options.map(option => ({
      label: plainText(option.label),
      value: option.value,
      lines: (option.lines ?? []).map(line => dialogueBlock(line)),
    })),
  };
}

function renderRef(
  campaign: Campaign,
  names: NameBook,
  ref: StoryNodeRef,
  depth: number,
  path: ReadonlySet<string>,
  state: RenderState,
  aliasNames: Map<string, string>,
  encounterLabels?: ReadonlyMap<string, string>,
  stopAt?: string,
): void {
  renderNode(campaign, names, ref, depth + 1, path, state, aliasNames, encounterLabels, stopAt);
}

function renderExit(
  campaign: Campaign,
  names: NameBook,
  node: StoryNode,
  choiceBlock: ChoiceBlock | undefined,
  depth: number,
  path: ReadonlySet<string>,
  state: RenderState,
  aliasNames: Map<string, string>,
  encounterLabels?: ReadonlyMap<string, string>,
  stopAt?: string,
): void {
  const exit = node.exit;
  if (state.truncated) return;
  switch (exit.type) {
    case 'next':
      renderRef(campaign, names, exit.target, depth, path, state, aliasNames, encounterLabels, stopAt);
      break;
    case 'call':
      renderRef(campaign, names, exit.target, depth, path, state, aliasNames, encounterLabels);
      renderRef(campaign, names, exit.then, depth, path, state, aliasNames, encounterLabels, stopAt);
      break;
    case 'branch': {
      const joinRef = findBranchJoin(campaign, exit.then, exit.otherwise, stopAt);
      const innerStop = joinRef ? nodeKey(joinRef) : stopAt;
      const thenBlocks: ScriptBlock[] = [];
      const otherwiseBlocks: ScriptBlock[] = [];
      const thenState: RenderState = { blocks: thenBlocks, lineCount: 0, stageCount: 0, truncated: false };
      const otherwiseState: RenderState = { blocks: otherwiseBlocks, lineCount: 0, stageCount: 0, truncated: false };
      const thenAlias = new Map(aliasNames);
      const otherwiseAlias = new Map(aliasNames);
      renderRef(campaign, names, exit.then, depth, new Set(path), thenState, thenAlias, encounterLabels, innerStop);
      renderRef(campaign, names, exit.otherwise, depth, new Set(path), otherwiseState, otherwiseAlias, encounterLabels, innerStop);
      if (joinRef && isQuestIdempotentGuard(exit.condition, thenBlocks, otherwiseBlocks)) {
        state.blocks.push(...otherwiseBlocks);
      } else if (thenBlocks.length > 0 || otherwiseBlocks.length > 0) {
        state.blocks.push({
          type: 'branch',
          kind: 'condition',
          condition: storyConditionText(exit.condition, names, encounterLabels),
          then: thenBlocks,
          otherwise: otherwiseBlocks,
        });
      }
      state.lineCount += thenState.lineCount + otherwiseState.lineCount;
      state.stageCount += thenState.stageCount + otherwiseState.stageCount;
      if (thenState.truncated || otherwiseState.truncated) state.truncated = true;
      if (joinRef && !state.truncated) {
        for (const [aliasKey, aliasVal] of thenAlias) aliasNames.set(aliasKey, aliasVal);
        for (const [aliasKey, aliasVal] of otherwiseAlias) aliasNames.set(aliasKey, aliasVal);
        renderRef(campaign, names, joinRef, depth, path, state, aliasNames, encounterLabels, stopAt);
      }
      break;
    }
    case 'choice':
      renderChoiceExit(campaign, names, exit.cases, exit.otherwise, choiceBlock, depth, path, state, aliasNames, encounterLabels, stopAt);
      break;
    case 'waitEncounter': {
      state.blocks.push({ type: 'note', text: `${encounterActionText(exit.encounter, names)}，等待战斗结果。` });
      const wonBlocks: ScriptBlock[] = [];
      const lostBlocks: ScriptBlock[] = [];
      const wonState: RenderState = { blocks: wonBlocks, lineCount: 0, stageCount: 0, truncated: false };
      const lostState: RenderState = { blocks: lostBlocks, lineCount: 0, stageCount: 0, truncated: false };
      if (exit.outcomes.won) renderRef(campaign, names, exit.outcomes.won, depth, new Set(path), wonState, new Map(aliasNames), encounterLabels, stopAt);
      if (exit.outcomes.lost) renderRef(campaign, names, exit.outcomes.lost, depth, new Set(path), lostState, new Map(aliasNames), encounterLabels, stopAt);
      state.blocks.push({ type: 'branch', kind: 'won', condition: '战斗胜利后', then: wonBlocks, otherwise: [] });
      state.blocks.push({ type: 'branch', kind: 'lost', condition: '战斗失败后', then: lostBlocks, otherwise: [] });
      state.lineCount += wonState.lineCount + lostState.lineCount;
      state.stageCount += wonState.stageCount + lostState.stageCount;
      if (wonState.truncated || lostState.truncated) state.truncated = true;
      break;
    }
    default:
      break;
  }
}

function renderChoiceExit(
  campaign: Campaign,
  names: NameBook,
  cases: Readonly<Record<string, StoryNodeRef>>,
  otherwise: StoryNodeRef | undefined,
  choiceBlock: ChoiceBlock | undefined,
  depth: number,
  path: ReadonlySet<string>,
  state: RenderState,
  aliasNames: Map<string, string>,
  encounterLabels?: ReadonlyMap<string, string>,
  stopAt?: string,
): void {
  const options = choiceBlock?.options ?? [];
  const rendered = new Set<string>();
  for (const option of options) {
    const target = cases[option.value];
    if (!target) continue;
    rendered.add(option.value);
    const branchBlocks: ScriptBlock[] = [];
    const branchState: RenderState = { blocks: branchBlocks, lineCount: 0, stageCount: 0, truncated: false };
    renderRef(campaign, names, target, depth, new Set(path), branchState, new Map(aliasNames), encounterLabels, stopAt);
    state.blocks.push({ type: 'branch', kind: 'condition', condition: `选择「${plainText(option.label)}」`, then: branchBlocks, otherwise: [] });
    state.lineCount += branchState.lineCount;
    state.stageCount += branchState.stageCount;
    if (branchState.truncated) state.truncated = true;
  }
  const unhandled = options.filter(option => !rendered.has(option.value));
  if (otherwise) {
    const branchBlocks: ScriptBlock[] = [];
    const branchState: RenderState = { blocks: branchBlocks, lineCount: 0, stageCount: 0, truncated: false };
    renderRef(campaign, names, otherwise, depth, new Set(path), branchState, new Map(aliasNames), encounterLabels, stopAt);
    state.blocks.push({
      type: 'branch',
      kind: 'otherwise',
      condition: unhandled.length ? `其他选择（${unhandled.map(option => plainText(option.label)).join('、')}）` : '其他情况',
      then: branchBlocks,
      otherwise: [],
    });
    state.lineCount += branchState.lineCount;
    state.stageCount += branchState.stageCount;
    if (branchState.truncated) state.truncated = true;
  }
}

/** 从脚本入口开始展开，遇到分支、选择和多选剧情就分别列出。 */
export function renderScript(
  scriptName: string,
  campaign: Campaign,
  names: NameBook,
  encounterLabels?: ReadonlyMap<string, string>,
): ScriptView {
  const script = campaign.scripts[scriptName];
  if (!script) {
    return {
      scriptName,
      blocks: [{ type: 'note', text: '这段剧情在内容里找不到。' }],
      lineCount: 0,
      stageCount: 0,
      truncated: false,
    };
  }
  const state: RenderState = { blocks: [], lineCount: 0, stageCount: 0, truncated: false };
  renderNode(campaign, names, { script: scriptName, node: script.entry }, 0, new Set(), state, new Map(), encounterLabels);
  return {
    scriptName,
    blocks: state.blocks,
    lineCount: state.lineCount,
    stageCount: state.stageCount,
    truncated: state.truncated,
  };
}

/** 只数一段脚本里的对白和舞台，不展开分支；用于任务列表的汇总数字。 */
export function scriptStats(scriptName: string, campaign: Campaign): { dialogueLines: number; stageCount: number } {
  const script = campaign.scripts[scriptName];
  if (!script) return { dialogueLines: 0, stageCount: 0 };
  let dialogueLines = 0;
  let stageCount = 0;
  for (const node of script.nodes) {
    for (const action of node.presentation) {
      if (action.type === 'dialogue') dialogueLines++;
      else if (action.type === 'choice') {
        dialogueLines += action.options.reduce((count, option) => count + (option.lines?.length ?? 0), 0);
      } else if (action.type === 'stage') stageCount++;
    }
  }
  return { dialogueLines, stageCount };
}

/** 搜索用的脚本正文，只拼接人物会说出口的文字和出场人物名。 */
export function scriptSearchText(scriptName: string, campaign: Campaign, names: NameBook): string {
  const script = campaign.scripts[scriptName];
  if (!script) return '';
  const parts: string[] = [];
  for (const node of script.nodes) {
    for (const action of node.presentation) {
      if (action.type === 'dialogue') parts.push(`${action.speaker} ${plainText(action.text)}`);
      else if (action.type === 'choice') {
        parts.push(plainText(action.prompt));
        for (const option of action.options) {
          parts.push(plainText(option.label));
          for (const line of option.lines ?? []) parts.push(`${line.speaker} ${plainText(line.text)}`);
        }
      } else if (action.type === 'stage') {
        for (const member of action.cast) {
          const candidates = [member.id, member.actor, member.characterId, member.memberId];
          for (const candidate of candidates) if (candidate && names.actors[candidate]) parts.push(names.actors[candidate]);
        }
      }
    }
  }
  return parts.join('\n');
}
