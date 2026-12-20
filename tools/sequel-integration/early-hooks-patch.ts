import type { Campaign } from '../../src/domain/campaign.ts';
import type { WorldIndex } from '../../src/domain/content.ts';
import type { StoryCommand, StoryNode, StoryScript } from '../../src/domain/story-graph.ts';
import type { PerformanceAction } from '../../src/domain/story-performance.ts';
import { EARLY_CHOICE_HOOKS } from '../warrior-viewer/sequel/early-hooks.ts';
import type { EarlyChoiceHook, SequelChoiceOption, SequelScriptBlock } from '../warrior-viewer/sequel/types.ts';
import { applyRedHatBanditAftermath } from './early-hooks-bandit-aftermath.ts';
import {
  choiceNode,
  ensureFlagCommand,
  faceDir,
  findDialogueIndex,
  flagCommand,
  fxOn,
  hasNode,
  narrate,
  panTo,
  requireNode,
  requireScript,
  speak,
  upsertNode,
  walkTo,
  type PresentationAction,
} from './early-hooks-utils.ts';
import { sequelFlag } from './world-bindings.ts';

interface ApplyEarlyHooksResult {
  readonly patchedScripts: readonly string[];
  readonly addedChoices: readonly string[];
  readonly addedFlags: readonly string[];
}

interface PatchStatsCollector {
  readonly scripts: string[];
  readonly choices: string[];
  readonly flags: string[];
}

interface HookLineInserts {
  readonly before?: Readonly<Record<number, readonly PresentationAction[]>>;
  readonly after?: readonly PresentationAction[];
}

interface AuthoredChoiceBranchSpec {
  readonly nodeId: string;
  readonly exit: StoryNode['exit'];
  readonly inserts?: HookLineInserts;
}

const HOOK_SPEAKER_ACTORS: Readonly<Record<string, string>> = {
  '凯恩': 'kiyan',
  '尤希娅': 'story-eara-e221699c',
  '费罗赛普妮': 'portia',
  '鑫迪': 'shinty',
  '贝恩': 'ben-a380d77f',
  '红帽盗贼团头领': 'redhood-bandits-boss-5083cde5',
  '巨大的黑暗力量堆': 'enemy-dark-forces-of-evil-1',
};

const EARA = 'story-eara-e221699c';
const RED_HAT_BOSS = 'redhood-bandits-boss-5083cde5';
const BEN = 'ben-a380d77f';

function requireAuthoredHook(hookId: string): {
  readonly hook: EarlyChoiceHook;
  readonly choiceIndex: number;
  readonly choice: Extract<SequelScriptBlock, { kind: 'choice' }>;
} {
  const hook = EARLY_CHOICE_HOOKS.find(entry => entry.id === hookId);
  if (!hook) throw new Error(`早中期抉择补丁失败：EARLY_CHOICE_HOOKS 缺少 ${hookId}`);
  const choiceIndex = hook.blocks.findIndex(block => block.kind === 'choice');
  const choice = hook.blocks[choiceIndex];
  if (!choice || choice.kind !== 'choice') {
    throw new Error(`早中期抉择补丁失败：${hookId} 缺少 choice 块`);
  }
  return { hook, choiceIndex, choice };
}

function requireOptionFlag(hookId: string, option: SequelChoiceOption | undefined): string {
  if (!option?.flagTag) throw new Error(`早中期抉择补丁失败：${hookId} 选项缺少 flagTag`);
  return sequelFlag(option.flagTag);
}

function compileHookBlocks(
  blocks: readonly SequelScriptBlock[],
  world: WorldIndex,
  inserts: HookLineInserts = {},
): PresentationAction[] {
  const actions: PresentationAction[] = [];
  let lineIndex = 0;
  for (const block of blocks) {
    if (block.kind !== 'dialogue' && block.kind !== 'narration') continue;
    const leading = inserts.before?.[lineIndex];
    if (leading) actions.push(...leading);
    if (block.kind === 'dialogue') {
      const actor = HOOK_SPEAKER_ACTORS[block.speaker];
      if (!actor) throw new Error(`早中期抉择补丁失败：未注册的插桩说话人「${block.speaker}」`);
      actions.push(speak(world, actor, block.speaker, block.text.trim()));
    } else {
      actions.push(narrate(block.text.trim()));
    }
    lineIndex++;
  }
  if (inserts.before) {
    for (const rawKey of Object.keys(inserts.before)) {
      const key = Number(rawKey);
      if (!Number.isInteger(key) || key < 0 || key >= lineIndex) {
        throw new Error(`早中期抉择补丁失败：inserts.before 索引 ${rawKey} 超出有效对白行数（0..${lineIndex - 1}）`);
      }
    }
  }
  if (inserts.after) actions.push(...inserts.after);
  return actions;
}

function applyAuthoredChoice(
  script: StoryScript,
  spec: {
    readonly scriptId: string;
    readonly hookId: string;
    readonly choiceNodeId: string;
    readonly choiceId: string;
    readonly authoredChoice: Extract<SequelScriptBlock, { kind: 'choice' }>;
    readonly branches: readonly AuthoredChoiceBranchSpec[];
  },
  world: WorldIndex,
  stats: PatchStatsCollector,
): string[] {
  const { scriptId, hookId, choiceNodeId, choiceId, authoredChoice, branches } = spec;
  if (authoredChoice.options.length !== branches.length) {
    throw new Error(`早中期抉择补丁失败：${hookId} 选项数与分支配置不一致`);
  }
  const choiceSpecs = branches.map((branch, idx) => ({
    value: `opt-${idx}`,
    label: authoredChoice.options[idx]!.label.trim(),
    targetNode: branch.nodeId,
  }));
  upsertNode(script, choiceNode(scriptId, choiceNodeId, choiceId, authoredChoice.prompt.trim(), choiceSpecs));
  const flags: string[] = [];
  for (let idx = 0; idx < branches.length; idx++) {
    const branch = branches[idx]!;
    const option = authoredChoice.options[idx]!;
    const flag = requireOptionFlag(hookId, option);
    upsertNode(script, {
      id: branch.nodeId,
      presentation: compileHookBlocks(option.blocks, world, branch.inserts),
      commands: [flagCommand(flag)],
      exit: structuredClone(branch.exit),
    });
    flags.push(flag);
  }
  stats.scripts.push(scriptId);
  stats.choices.push(choiceId);
  stats.flags.push(...flags);
  return flags;
}

function patchHook1Rofi(campaign: Campaign, stats: PatchStatsCollector): void {
  const scriptId = 'event-quest-29-negotiation';
  const { choice: authoredChoice } = requireAuthoredHook('hook-1');
  const threatenOpt = authoredChoice.options[0];
  const bribeOpt = authoredChoice.options[1];
  const threatenFlag = requireOptionFlag('hook-1', threatenOpt);
  const bribeFlag = requireOptionFlag('hook-1', bribeOpt);

  const script = requireScript(campaign, scriptId);
  const choice = requireNode(script, scriptId, 'choose-approach');
  const action = choice.presentation.find(entry => entry.type === 'choice');
  if (!action || action.type !== 'choice' || choice.exit.type !== 'choice') {
    throw new Error(`早中期抉择补丁失败：脚本 ${scriptId}/choose-approach 缺少选项动作或出口`);
  }

  let updatedThreaten = false;
  let updatedBribe = false;
  for (const option of action.options) {
    if (option.value === 'threaten') {
      option.label = threatenOpt!.label.trim();
      updatedThreaten = true;
    } else if (option.value === 'bribe') {
      option.label = bribeOpt!.label.trim();
      updatedBribe = true;
    }
  }
  if (!updatedThreaten || !updatedBribe) {
    throw new Error(`早中期抉择补丁失败：脚本 ${scriptId}/choose-approach 缺少 threaten 或 bribe 选项`);
  }

  ensureFlagCommand(requireNode(script, scriptId, 'threaten-won'), threatenFlag);
  ensureFlagCommand(requireNode(script, scriptId, 'bribe-success'), bribeFlag);
  stats.scripts.push(scriptId);
  stats.choices.push(choice.exit.choice);
  stats.flags.push(threatenFlag, bribeFlag);
}

function patchHook2RedHat(campaign: Campaign, world: WorldIndex, stats: PatchStatsCollector): string {
  const scriptId = 'event-135';
  const { hook, choiceIndex, choice: authoredChoice } = requireAuthoredHook('hook-2');
  const script = requireScript(campaign, scriptId);
  const scene1 = requireNode(script, scriptId, 'scene-1');
  const introBlock = hook.blocks[choiceIndex - 1];
  if (!introBlock || introBlock.kind !== 'dialogue') {
    throw new Error('早中期抉择补丁失败：hook-2 抉择前缺少凯恩引入对白');
  }
  const introLine = speak(world, 'kiyan', introBlock.speaker, introBlock.text.trim());

  let originalExit: StoryNode['exit'];
  if (hasNode(script, 'hook-2-choice')) {
    originalExit = structuredClone(requireNode(script, scriptId, 'hook-2-spared').exit);
    const lastAction = scene1.presentation.at(-1);
    if (lastAction?.type === 'dialogue' && lastAction.text.includes('那我回到帝国就没有任何意义了')) {
      scene1.presentation[scene1.presentation.length - 1] = introLine;
    }
  } else {
    const splitIndex = findDialogueIndex(scene1, scriptId, line => line.text.includes('算你走运'));
    let cutIndex = splitIndex;
    while (cutIndex > 0 && scene1.presentation[cutIndex - 1]?.type !== 'effect') cutIndex--;
    scene1.presentation = [...scene1.presentation.slice(0, cutIndex), introLine];
    originalExit = structuredClone(scene1.exit);
  }
  scene1.exit = { type: 'next', target: { script: scriptId, node: 'hook-2-choice' } };

  const leaveExit: readonly PresentationAction[] = [
    panTo('player'),
    walkTo('player', 152, 280, true),
    { type: 'leave', target: 'player' },
    { type: 'fade', opacity: 1, color: 0, durationMs: 600 },
  ];
  const [, killedFlag] = applyAuthoredChoice(
    script,
    {
      scriptId,
      hookId: 'hook-2',
      choiceNodeId: 'hook-2-choice',
      choiceId: 'choice-sequel-hook-2',
      authoredChoice,
      branches: [
        {
          nodeId: 'hook-2-spared',
          exit: originalExit,
          inserts: {
            before: {
              0: [{ type: 'town-pose', enabled: true }],
              4: [walkTo('player', 152, 136), { type: 'wait', durationMs: 300 }, walkTo('player', 152, 232, true), faceDir('player', 'north'), panTo(RED_HAT_BOSS)],
            },
            after: leaveExit,
          },
        },
        {
          nodeId: 'hook-2-killed',
          exit: originalExit,
          inserts: {
            before: {
              1: [panTo(RED_HAT_BOSS)],
              2: [{ type: 'fade', opacity: 1, color: 0, durationMs: 400 }, { type: 'leave', target: RED_HAT_BOSS }, { type: 'fade', opacity: 0, color: 0, durationMs: 400 }],
            },
            after: [{ type: 'town-pose', enabled: true }, ...leaveExit],
          },
        },
      ],
    },
    world,
    stats,
  );
  return killedFlag!;
}

function patchHook3Bane(campaign: Campaign, world: WorldIndex, stats: PatchStatsCollector): void {
  const scriptId = 'event-145';
  const { choice: authoredChoice } = requireAuthoredHook('hook-3');
  const script = requireScript(campaign, scriptId);
  const scene1 = requireNode(script, scriptId, 'scene-1');

  let originalExit: StoryNode['exit'];
  if (hasNode(script, 'hook-3-choice')) {
    originalExit = structuredClone(requireNode(script, scriptId, 'hook-3-spared').exit);
  } else {
    const yushiaIndex = findDialogueIndex(scene1, scriptId, line => line.text.includes('我们走吧'));
    const kiyanPauseIndex = findDialogueIndex(
      scene1,
      scriptId,
      (line, idx) => idx > yushiaIndex && line.actor === 'kiyan' && line.text.includes('...'),
    );
    scene1.presentation = scene1.presentation.slice(0, kiyanPauseIndex + 1);
    originalExit = structuredClone(scene1.exit);
  }
  scene1.exit = { type: 'next', target: { script: scriptId, node: 'hook-3-choice' } };

  const removeBen: PerformanceAction = {
    type: 'world-object',
    command: { kind: 'remove-character', characterId: 'npc-239', map: 'south-pendrik-6312caf9', mapFromStage: true, all: false },
  };
  const earaLeave: readonly PresentationAction[] = [walkTo(EARA, 456, 248), { type: 'leave', target: EARA }];

  applyAuthoredChoice(
    script,
    {
      scriptId,
      hookId: 'hook-3',
      choiceNodeId: 'hook-3-choice',
      choiceId: 'choice-sequel-hook-3',
      authoredChoice,
      branches: [
        {
          nodeId: 'hook-3-spared',
          exit: originalExit,
          inserts: {
            before: {
              0: [faceDir('player', 'east'), { type: 'pose', target: 'player', pose: 'attack', durationMs: 0 }],
              1: [removeBen, fxOn(EARA, 'story-surprise')],
              2: [faceDir('player', 'south')],
            },
            after: [...earaLeave, faceDir('player', 'west')],
          },
        },
        {
          nodeId: 'hook-3-killed',
          exit: originalExit,
          inserts: {
            before: {
              2: [...earaLeave, faceDir('player', 'east'), panTo(BEN)],
              4: [{ type: 'fade', opacity: 1, color: 0, durationMs: 400 }, removeBen, { type: 'fade', opacity: 0, color: 0, durationMs: 400 }, panTo('player'), faceDir('player', 'west')],
            },
          },
        },
      ],
    },
    world,
    stats,
  );
}

function patchHook4Purge(campaign: Campaign, world: WorldIndex, stats: PatchStatsCollector): void {
  const scriptId = 'event-174';
  const { hook, choiceIndex, choice: authoredChoice } = requireAuthoredHook('hook-4');
  const script = requireScript(campaign, scriptId);
  const scene1 = requireNode(script, scriptId, 'scene-1');

  const anchorIndex = findDialogueIndex(
    scene1,
    scriptId,
    line => line.text.includes('男爵呢') || line.text.includes('审问记录和案卷都已经烧干净了'),
  );
  const originalExit = hasNode(script, 'hook-4-choice')
    ? structuredClone(requireNode(script, scriptId, 'hook-4-warned').exit)
    : structuredClone(scene1.exit);

  scene1.presentation = [
    ...scene1.presentation.slice(0, anchorIndex),
    ...compileHookBlocks(hook.blocks.slice(0, choiceIndex), world),
  ];
  scene1.exit = { type: 'next', target: { script: scriptId, node: 'hook-4-choice' } };

  const portiaStep: readonly PresentationAction[] = [walkTo('portia', 216, 296)];
  applyAuthoredChoice(
    script,
    {
      scriptId,
      hookId: 'hook-4',
      choiceNodeId: 'hook-4-choice',
      choiceId: 'choice-sequel-hook-4',
      authoredChoice,
      branches: [
        { nodeId: 'hook-4-warned', exit: originalExit, inserts: { after: portiaStep } },
        { nodeId: 'hook-4-hidden', exit: originalExit, inserts: { after: portiaStep } },
      ],
    },
    world,
    stats,
  );
}

function patchHook5Cindy(campaign: Campaign, world: WorldIndex, stats: PatchStatsCollector): string {
  const scriptId = 'event-256';
  const { choice: authoredChoice } = requireAuthoredHook('hook-5');
  const script = requireScript(campaign, scriptId);
  const scene2 = requireNode(script, scriptId, 'scene-2');

  let originalExit: StoryNode['exit'];
  if (hasNode(script, 'hook-5-choice')) {
    originalExit = structuredClone(requireNode(script, scriptId, 'hook-5-truth').exit);
  } else {
    const splitIndex = findDialogueIndex(scene2, scriptId, line => line.text.includes('贝勒塞的骑士'));
    scene2.presentation = scene2.presentation.slice(0, splitIndex);
    originalExit = structuredClone(scene2.exit);
  }
  scene2.exit = { type: 'next', target: { script: scriptId, node: 'hook-5-choice' } };

  const endFaces: readonly PresentationAction[] = [faceDir('shinty', 'west'), faceDir(EARA, 'east')];
  const [truthFlag] = applyAuthoredChoice(
    script,
    {
      scriptId,
      hookId: 'hook-5',
      choiceNodeId: 'hook-5-choice',
      choiceId: 'choice-sequel-hook-5',
      authoredChoice,
      branches: [
        {
          nodeId: 'hook-5-truth',
          exit: originalExit,
          inserts: {
            before: { 2: [fxOn('shinty', 'story-surprise')], 6: [fxOn('shinty', 'story-thought')] },
            after: endFaces,
          },
        },
        { nodeId: 'hook-5-lied', exit: originalExit, inserts: { after: endFaces } },
      ],
    },
    world,
    stats,
  );
  return truthFlag!;
}

function patchHook6Confession(
  campaign: Campaign,
  world: WorldIndex,
  cindyTruthFlag: string,
  stats: PatchStatsCollector,
): void {
  const scriptId = 'event-372';
  const { choice: authoredChoice } = requireAuthoredHook('hook-6');
  const script = requireScript(campaign, scriptId);
  const scene5 = requireNode(script, scriptId, 'scene-5');

  let revealSlice: PresentationAction[];
  let tailSlice: PresentationAction[];
  let tailCommands: StoryCommand[];
  let originalExit: StoryNode['exit'];

  if (hasNode(script, 'hook-6-choice')) {
    revealSlice = structuredClone(requireNode(script, scriptId, 'hook-6-identity-reveal').presentation);
    const existingTail = requireNode(script, scriptId, 'hook-6-tail');
    tailSlice = structuredClone(existingTail.presentation);
    tailCommands = structuredClone(existingTail.commands);
    originalExit = structuredClone(existingTail.exit);
  } else {
    const confessIndex = findDialogueIndex(scene5, scriptId, line => line.text.includes('即使你是') && line.text.includes('黑暗教团'));
    const revealEndIndex = findDialogueIndex(scene5, scriptId, line => line.text.includes('不管怎样我都是喜欢着凯恩的'));
    const walkToHiltIndex = scene5.presentation.findIndex(
      (action, index) => index > revealEndIndex && action.type === 'walk' && action.target === 'player' && action.x === 376,
    );
    if (walkToHiltIndex < 0) throw new Error('早中期抉择补丁失败：event-372/scene-5 缺少捡剑把走位锚点');

    revealSlice = scene5.presentation.slice(confessIndex + 1, revealEndIndex + 1);
    tailSlice = scene5.presentation.slice(walkToHiltIndex);
    tailCommands = structuredClone(scene5.commands);
    originalExit = structuredClone(scene5.exit);
    scene5.presentation = scene5.presentation.slice(0, confessIndex + 1);
    scene5.commands = [];
  }

  scene5.exit = {
    type: 'branch',
    condition: { type: 'flag', flag: cindyTruthFlag, value: true },
    then: { script: scriptId, node: 'hook-6-choice' },
    otherwise: { script: scriptId, node: 'hook-6-identity-reveal' },
  };

  const tailRef: StoryNode['exit'] = { type: 'next', target: { script: scriptId, node: 'hook-6-tail' } };
  upsertNode(script, { id: 'hook-6-identity-reveal', presentation: revealSlice, commands: [], exit: { type: 'next', target: { script: scriptId, node: 'hook-6-choice' } } });
  applyAuthoredChoice(
    script,
    {
      scriptId,
      hookId: 'hook-6',
      choiceNodeId: 'hook-6-choice',
      choiceId: 'choice-sequel-hook-6',
      authoredChoice,
      branches: [
        {
          nodeId: 'hook-6-accepted',
          exit: tailRef,
          inserts: { before: { 0: [fxOn('player', 'story-thought')], 2: [fxOn(EARA, 'story-attention')] } },
        },
        {
          nodeId: 'hook-6-declined',
          exit: tailRef,
          inserts: {
            before: {
              0: [fxOn('player', 'story-thought'), walkTo('player', 472, 168), faceDir('player', 'east')],
              3: [fxOn(EARA, 'story-thought')],
            },
          },
        },
      ],
    },
    world,
    stats,
  );
  upsertNode(script, { id: 'hook-6-tail', presentation: tailSlice, commands: tailCommands, exit: structuredClone(originalExit) });
}

function patchHook7Mirror(campaign: Campaign, world: WorldIndex, stats: PatchStatsCollector): void {
  const scriptId = 'event-370';
  const { choice: authoredChoice } = requireAuthoredHook('hook-7');
  const script = requireScript(campaign, scriptId);
  const scene1 = requireNode(script, scriptId, 'scene-1');

  let originalExit: StoryNode['exit'];
  if (hasNode(script, 'hook-7-choice')) {
    originalExit = structuredClone(requireNode(script, scriptId, 'hook-7-denied').exit);
  } else {
    const denyIndex = findDialogueIndex(scene1, scriptId, line => line.text.includes('绝对不是像你这样的怪物'));
    let cutIndex = denyIndex;
    while (cutIndex > 0 && scene1.presentation[cutIndex - 1]?.type === 'wait') cutIndex--;
    scene1.presentation = scene1.presentation.slice(0, cutIndex);
    originalExit = structuredClone(scene1.exit);
  }
  scene1.exit = { type: 'next', target: { script: scriptId, node: 'hook-7-choice' } };

  applyAuthoredChoice(
    script,
    {
      scriptId,
      hookId: 'hook-7',
      choiceNodeId: 'hook-7-choice',
      choiceId: 'choice-sequel-hook-7',
      authoredChoice,
      branches: [
        { nodeId: 'hook-7-denied', exit: originalExit },
        { nodeId: 'hook-7-accepted', exit: originalExit },
        { nodeId: 'hook-7-submitted', exit: originalExit },
      ],
    },
    world,
    stats,
  );
}

const EV548_MSG_1_OLD = '你已经完成了艾诺迪亚4的所有剧情。';
const EV548_MSG_1_NEW = '记忆的尘埃落定，现实世界的钟声正在逼近。';
const EV548_MSG_2_OLD = '后续的故事，请期待下一部作品^^';
const EV548_MSG_2_NEW = '新的篇章已开启：门外的灰烬';

function patchEvent548Epilogue(campaign: Campaign, stats: PatchStatsCollector): void {
  const scriptId = 'event-548';
  const script = requireScript(campaign, scriptId);
  const scene4 = requireNode(script, scriptId, 'scene-4');
  let matchedFirst = false;
  let matchedSecond = false;

  for (const action of scene4.presentation) {
    if (action.type !== 'instant-message') continue;
    if (action.text === EV548_MSG_1_OLD || action.text === EV548_MSG_1_NEW) {
      action.text = EV548_MSG_1_NEW;
      matchedFirst = true;
    } else if (action.text === EV548_MSG_2_OLD || action.text === EV548_MSG_2_NEW) {
      action.text = EV548_MSG_2_NEW;
      matchedSecond = true;
    }
  }

  if (!matchedFirst || !matchedSecond) {
    throw new Error('早中期抉择补丁失败：event-548/scene-4 缺少预期的通关提示文案');
  }
  stats.scripts.push(scriptId);
}

export function applyEarlyHooks(campaign: Campaign, world: WorldIndex): ApplyEarlyHooksResult {
  const stats: PatchStatsCollector = { scripts: [], choices: [], flags: [] };

  patchHook1Rofi(campaign, stats);
  const redHatKilledFlag = patchHook2RedHat(campaign, world, stats);
  stats.scripts.push(...applyRedHatBanditAftermath(campaign, world, redHatKilledFlag));
  patchHook3Bane(campaign, world, stats);
  patchHook4Purge(campaign, world, stats);
  const cindyTruthFlag = patchHook5Cindy(campaign, world, stats);
  patchHook6Confession(campaign, world, cindyTruthFlag, stats);
  patchHook7Mirror(campaign, world, stats);
  patchEvent548Epilogue(campaign, stats);

  return {
    patchedScripts: stats.scripts,
    addedChoices: stats.choices,
    addedFlags: stats.flags,
  };
}
