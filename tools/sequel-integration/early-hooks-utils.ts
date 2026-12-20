import type { Campaign } from '../../src/domain/campaign.ts';
import type { ChoiceOption, DialogueAction, Facing, WorldIndex } from '../../src/domain/content.ts';
import type { StoryCommand, StoryNode, StoryScript } from '../../src/domain/story-graph.ts';

export type PresentationAction = StoryNode['presentation'][number];

const WALK_SPEED = 133.33333333333334;

export const walkTo = (target: string, x: number, y: number, followCamera = false): PresentationAction => ({
  type: 'walk', target, ensure: true, x, y, speedPxPerSecond: WALK_SPEED, followCamera,
});

export const faceDir = (target: string, facing: Facing): PresentationAction => ({
  type: 'face', target, ensure: true, facing,
});

export const panTo = (target: string): PresentationAction => ({ type: 'camera', target, motion: 'pan' });

export const fxOn = (target: string, effect: string): PresentationAction => ({ type: 'effect', target, effect });

export function requireScript(campaign: Campaign, scriptId: string): StoryScript {
  const script = campaign.scripts[scriptId];
  if (!script) throw new Error(`早中期抉择补丁失败：缺少脚本 ${scriptId}`);
  return script;
}

export function requireNode(script: StoryScript, scriptId: string, nodeId: string): StoryNode {
  const node = script.nodes.find(entry => entry.id === nodeId);
  if (!node) throw new Error(`早中期抉择补丁失败：脚本 ${scriptId} 缺少节点 ${nodeId}`);
  return node;
}

export function hasNode(script: StoryScript, nodeId: string): boolean {
  return script.nodes.some(entry => entry.id === nodeId);
}

export function upsertNode(script: StoryScript, node: StoryNode): void {
  const index = script.nodes.findIndex(entry => entry.id === node.id);
  if (index >= 0) script.nodes[index] = node;
  else script.nodes.push(node);
}

export function findDialogueIndex(
  node: StoryNode,
  scriptId: string,
  predicate: (action: DialogueAction, index: number) => boolean,
): number {
  const index = node.presentation.findIndex(
    (action, idx): action is DialogueAction => action.type === 'dialogue' && predicate(action, idx),
  );
  if (index < 0) throw new Error(`早中期抉择补丁失败：脚本 ${scriptId}/${node.id} 缺少预期锚点对白`);
  return index;
}

export function flagCommand(flag: string): StoryCommand {
  return { type: 'flag', flag, value: true };
}

export function ensureFlagCommand(node: StoryNode, flag: string): void {
  if (!node.commands.some(command => command.type === 'flag' && command.flag === flag && (command.value ?? true))) {
    node.commands.push(flagCommand(flag));
  }
}

export function speak(world: WorldIndex, actor: string, speaker: string, text: string): DialogueAction {
  const def = world.actors[actor];
  if (!def) throw new Error(`早中期抉择补丁失败：人物资源不存在 ${actor}`);
  const portrait = def.portrait && world.portraits[def.portrait] ? def.portrait : null;
  return { type: 'dialogue', speaker, actor, portrait, text };
}

export function narrate(text: string): DialogueAction {
  return { type: 'dialogue', speaker: '', actor: null, portrait: null, presentation: 'narration', text };
}

export function choiceNode(
  scriptId: string,
  nodeId: string,
  choiceId: string,
  prompt: string,
  branches: readonly { value: string; label: string; targetNode: string }[],
): StoryNode {
  const options: ChoiceOption[] = branches.map(entry => ({ value: entry.value, label: entry.label }));
  const cases: Record<string, { script: string; node: string }> = {};
  for (const entry of branches) cases[entry.value] = { script: scriptId, node: entry.targetNode };
  return {
    id: nodeId,
    presentation: [{ type: 'choice', prompt, options }],
    commands: [],
    exit: { type: 'choice', choice: choiceId, cases },
  };
}
