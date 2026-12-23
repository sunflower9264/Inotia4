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
  expected: { speaker: string; actor: string; textIncludes?: string; textEquals?: string },
) {
  const lines = dialogueLines(scriptName, nodeId);
  const line = lines[index];
  assert.ok(line, `${scriptName}/${nodeId} 缺少第 ${index + 1} 句对白`);
  assert.equal(line.speaker, expected.speaker, `${scriptName}/${nodeId} 第 ${index + 1} 句说话人不符`);
  assert.equal(line.actor, expected.actor, `${scriptName}/${nodeId} 第 ${index + 1} 句演员不符`);
  if (expected.textEquals !== undefined) {
    assert.equal(line.text, expected.textEquals, `${scriptName}/${nodeId} 第 ${index + 1} 句台词不符`);
  }
  if (expected.textIncludes !== undefined) {
    assert.ok(
      line.text?.includes(expected.textIncludes),
      `${scriptName}/${nodeId} 第 ${index + 1} 句应包含「${expected.textIncludes}」，实际为「${line.text ?? ''}」`,
    );
  }
  return lines;
}

test('Phase 2 静态内容 / quest-102、quest-105 与 quest-109 的委托、封路和降灵对白保留原说话人', () => {
  const q102Offer = assertDialogue('offer:quest-102', 'briefing', 0, {
    speaker: '炼金术师 雷顿',
    actor: 'story-leiden-the-alchemist-599a73ef',
    textIncludes: '旧封存药匣',
  });
  assert.equal(q102Offer.length, 2);
  assertDialogue('event-p2-q102-reagent-box', 'battle-won', 0, {
    speaker: '凯恩',
    actor: 'kiyan',
    textIncludes: '不像是给铠甲注魔用的',
  });

  const q105Offer = assertDialogue('offer:quest-105', 'briefing', 1, {
    speaker: '训练兵组长',
    actor: 'trainees-leader-324',
    textIncludes: '打通出口通道',
  });
  assert.ok(q105Offer[0]?.text?.includes('骷髅士兵头领'), '打通出口通道应接在骷髅头领堵路说明之后');
  assertDialogue('event-p2-q105-blockade', 'battle-won', 0, {
    speaker: '凯恩',
    actor: 'kiyan',
    textIncludes: '路开了。回去带他们撤。',
  });

  const q109 = assertDialogue('event-163', 'scene-1', 4, {
    speaker: '费罗赛普妮',
    actor: 'portia',
    textIncludes: '赤草主根',
  });
  assert.ok(q109[4]?.text?.includes('狼心'), '赤草主根与狼心应出现在同一句任务指派中');
  assert.ok(q109[3]?.text?.includes('降灵术'), '赤草主根与狼心的指派应接在降灵术说明之后');
});

test('Phase 2 静态内容 / quest-117、quest-119、quest-175、quest-176、quest-183 与 quest-197 的关键台词保留', () => {
  const q117 = assertDialogue('event-98', 'scene-1', 18, {
    speaker: '凯萨尔',
    actor: 'story-azad-c7a37952',
    textIncludes: '高纯钛金母矿',
  });
  assert.equal(q117.length, 19);
  assert.ok(q117[17]?.text?.includes('钛金'), '高纯钛金母矿要求应接在钛金产地说明之后');

  const q119 = assertDialogue('event-102', 'scene-1', 2, {
    speaker: '沃尔达克',
    actor: 'story-olaf-d48a31ff',
    textIncludes: '完整的巨熊头骨与沼泥',
  });
  assert.ok(q119[1]?.text?.includes('咒术'), '巨熊头骨与沼泥的材料要求应接在咒术说明之后');

  assertDialogue('event-p2-q175-flesh-guard', 'scene-1', 0, {
    speaker: '凯恩',
    actor: 'kiyan',
    textIncludes: '肉体之容器就在前面',
  });
  assertDialogue('event-p2-q176-soul-guard', 'battle-won', 0, {
    speaker: '凯恩',
    actor: 'kiyan',
    textIncludes: '……还差最后一个容器。我说过会回去找她。',
  });

  assertDialogue('event-p2-q183-berry-bush', 'scene-1', 0, {
    speaker: '凯恩',
    actor: 'kiyan',
    textIncludes: '……就为了几颗野草莓，还真麻烦。',
  });
  assertDialogue('event-p2-q183-berry-bush', 'battle-won', 0, {
    speaker: '凯恩',
    actor: 'kiyan',
    textIncludes: '够那小丫头吃一顿了。送完就动身。',
  });

  assertDialogue('event-p2-q197-spiders', 'need-water', 0, {
    speaker: '凯恩',
    actor: 'kiyan',
    textEquals: '毒囊和药根到手了。再去古井打一桶水就能回营。',
  });
});
