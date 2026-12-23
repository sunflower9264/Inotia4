import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

interface PresentationAction {
  type: string;
  speaker?: string;
  actor?: string | null;
  text?: string;
}

interface StoryNode {
  id: string;
  presentation: PresentationAction[];
}

interface CampaignContent {
  scripts: Record<string, { nodes: StoryNode[] }>;
}

const campaign = JSON.parse(
  readFileSync(new URL('../public/content/campaign.json', import.meta.url), 'utf8'),
) as CampaignContent;

function dialogueLines(scriptName: string, nodeId: string) {
  const script = campaign.scripts[scriptName];
  assert.ok(script, `缺少脚本 ${scriptName}`);
  const node = script.nodes.find(entry => entry.id === nodeId);
  assert.ok(node, `脚本 ${scriptName} 缺少节点 ${nodeId}`);
  return node.presentation
    .filter(action => action.type === 'dialogue')
    .map(action => ({ speaker: action.speaker, actor: action.actor, text: action.text }));
}

function assertDialogue(
  scriptName: string,
  nodeId: string,
  index: number,
  expected: { speaker: string; actor: string; textIncludes: string },
) {
  const lines = dialogueLines(scriptName, nodeId);
  const line = lines[index];
  assert.ok(line, `${scriptName}/${nodeId} 缺少第 ${index + 1} 句对白`);
  assert.equal(line.speaker, expected.speaker, `${scriptName}/${nodeId} 第 ${index + 1} 句说话人不符`);
  assert.equal(line.actor, expected.actor, `${scriptName}/${nodeId} 第 ${index + 1} 句演员不符`);
  assert.ok(
    line.text?.includes(expected.textIncludes),
    `${scriptName}/${nodeId} 第 ${index + 1} 句应包含「${expected.textIncludes}」，实际为「${line.text ?? ''}」`,
  );
  return lines;
}

test('Phase 1 静态内容 / knight-uniform 试炼胜利台词仍由凯恩在战斗胜利节点说出', () => {
  const lines = assertDialogue('event-knight-uniform-trial', 'battle-won', 0, {
    speaker: '凯恩',
    actor: 'kiyan',
    textIncludes: '灵核到手',
  });
  assert.equal(lines.length, 1);
});

test('Phase 1 静态内容 / quest-76 假货箱与 quest-77 蛇巢的凯恩独白保留在战斗胜利节点第二句', () => {
  const q76 = assertDialogue('event-q76-cargo-ambush', 'battle-won', 1, {
    speaker: '凯恩',
    actor: 'kiyan',
    textIncludes: '红帽盗贼团',
  });
  assert.ok(q76[0]?.text?.includes('交易品倒是完整'), '红帽盗贼团独白应排在交易品检查之后');
  assert.equal(q76.length, 2);

  const q77 = assertDialogue('event-q77-serpent-nest', 'battle-won', 1, {
    speaker: '凯恩',
    actor: 'kiyan',
    textIncludes: '贝恩在刻意支开我',
  });
  assert.ok(q77[0]?.text?.includes('这里根本不像走过货车的样子'), '贝恩支开独白应排在商道观察之后');
  assert.equal(q77.length, 2);
});
