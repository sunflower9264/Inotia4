import assert from 'node:assert/strict';
import test from 'node:test';
import { createStoryTestRuntime, loadOfficialQuestContent } from './support/story-test-runtime.ts';

const content = loadOfficialQuestContent();

function quest(id: string) {
  const entry = content.campaign.quests.find(candidate => candidate.id === id);
  assert.ok(entry, `缺少任务：${id}`);
  return entry;
}

function script(id: string) {
  const entry = content.campaign.scripts[id];
  assert.ok(entry, `缺少脚本：${id}`);
  return entry;
}

function node(scriptId: string, nodeId: string) {
  const entry = script(scriptId).nodes.find(candidate => candidate.id === nodeId);
  assert.ok(entry, `缺少节点：${scriptId}/${nodeId}`);
  return entry;
}

function nodeDialogues(scriptId: string, nodeId: string) {
  const dialogues: { speaker: string; actor: string | null; text: string }[] = [];
  for (const action of node(scriptId, nodeId).presentation ?? []) {
    if (action.type === 'dialogue') {
      dialogues.push({ speaker: action.speaker ?? '', actor: action.actor ?? null, text: action.text });
    }
  }
  return dialogues;
}

function scriptTexts(scriptId: string): string {
  return script(scriptId).nodes
    .flatMap(entry => (entry.presentation ?? []).filter(action => action.type === 'dialogue').map(action => action.text))
    .join('\n');
}

function assertCleanText(label: string, text: string, forbidden: readonly string[], required: readonly string[]): void {
  for (const needle of forbidden) {
    assert.equal(text.includes(needle), false, `${label} 不应仍包含旧文案：${needle}`);
  }
  for (const needle of required) {
    assert.equal(text.includes(needle), true, `${label} 应包含新文案：${needle}`);
  }
}

test('quest-49 升降机的动力：event-64 结算对白与检查齿轮/铜线/总闸一致，不再写铅块铜块发电', () => {
  const text = nodeDialogues('event-64', 'scene-1').map(line => line.text).join('\n');
  assertCleanText('event-64/scene-1', text, ['铅块', '铜块', '电流'], ['齿轮', '铜线', '总闸']);
});

test('quest-214 & quest-215：交付台词契合伤情诊断与样本取样，补齐 quest-215 交付发言', () => {
  const q214Text = nodeDialogues('complete:quest-214', 'settle').map(line => line.text).join('\n');
  assertCleanText('complete:quest-214/settle', q214Text, ['药单', '收集药材'], ['伤口', '药袋', '样本']);
  assertCleanText('quest-214.completeText', quest('quest-214').completeText ?? '', ['收集'], ['药袋', '伤口', '样本']);

  const q215Dialogues = nodeDialogues('complete:quest-215', 'settle');
  assert.ok(q215Dialogues.length >= 1, 'complete:quest-215/settle 应包含莫贝尔交付台词');
  const q215Text = q215Dialogues.map(line => line.text).join('\n');
  assertCleanText('complete:quest-215/settle', q215Text, [], ['魔力袋']);
  assertCleanText('quest-215.completeText', quest('quest-215').completeText ?? '', [], ['魔力袋']);
});

test('quest-102 雷顿的委托：对白与分支围绕铠甲注魔而非配药', () => {
  const text = scriptTexts('complete:quest-102');
  assertCleanText('complete:quest-102', text, ['救急的药', '等药的人', '药凝不住'], ['铠甲', '注魔', '魔力']);
});

test('quest-109 降灵术的材料：结清对白承接仪式点布置与唤魂问骑士', () => {
  const q109Settle = nodeDialogues('complete:quest-109', 'settle').map(line => line.text).join('\n');
  assertCleanText(
    'complete:quest-109/settle',
    q109Settle,
    ['材料齐了', '他在哈怒恩丛林尽头的修道院'],
    ['祭坛', '引魂火', '灵位', '亡魂'],
  );
  assertCleanText(
    'quest-109.completeText',
    quest('quest-109').completeText ?? '',
    ['材料', '他在'],
    ['仪式点', '唤魂'],
  );
});

test('quest-105 打通地下训练场的路：交付首句贴合护送全员到齐而非独身折返', () => {
  const text = nodeDialogues('complete:quest-105', 'settle').map(line => line.text).join('\n');
  assertCleanText('complete:quest-105/settle', text, ['这么快就回来了'], ['人都到齐了']);
});

test('quest-76 被抢的交易品：指派台词、任务说明、3 处线索收束与交付回报完全围绕探查巢口而非凑 10 个交易品', async () => {
  const ev129 = nodeDialogues('event-129', 'scene-1').map(line => `${line.speaker}:${line.text}`).join('\n');
  assertCleanText(
    'event-129/scene-1',
    ev129,
    ['找回$R10个$B左右的$R交易品', '干掉'],
    ['痕迹', '巢口', '摸清楚再回来报信'],
  );

  const q76 = quest('quest-76');
  assertCleanText('quest-76.description', q76.description, ['找回被$R狡猾的魔箱怪$B偷走的交易品'], ['查明', '痕迹', '巢口']);
  assertCleanText('quest-76.progressText', q76.progressText ?? '', ['找回被$R狡猾的魔箱怪$B偷走的交易品'], ['查明', '痕迹', '巢口']);
  assertCleanText('quest-76.completeText', q76.completeText ?? '', [], ['嘿~挺快嘛', '巢口', '把货抬回来']);

  const settleLines = nodeDialogues('complete:quest-76', 'settle');
  assert.ok(settleLines.some(line => line.speaker === '凯恩' && line.text.includes('巢口位置和绕开箱子堆的路线')), '凯恩应向贝恩汇报洞穴线索与巢口路线');
  assert.ok(settleLines.some(line => line.speaker === '贝恩' && line.text.includes('把巢口清了、把货抬回来')), '贝恩应承接派人清巢搬货');

  const h = createStoryTestRuntime(content);
  try {
    h.session.questBook.forceAvailable('quest-76', true);
    assert.equal(h.session.accept('quest-76'), true);
    h.director.holdTriggers();
    h.placeAtDestination({ map: 'delos-cave-9172c82a', x: 104, y: 456, facing: 'north' });
    h.director.releaseTriggers();
    await h.settle();

    const findTrace = (id: string) => {
      const ent = h.visibleEntities('delos-cave-9172c82a').find(candidate => candidate.id === id);
      assert.ok(ent, `德罗斯洞穴缺少线索实体 ${id}`);
      return ent;
    };

    // 非顺序探查（trace-1 -> trace-3 -> trace-2）：前两处只报各自细节，最后一处触发统一收束
    await h.interactWithEntity(findTrace('q76-trace-1'), 'delos-cave-9172c82a');
    assert.ok(h.log.dialogues.some(d => d.text.includes('火漆记号')));
    assert.equal(h.log.dialogues.some(d => d.text.includes('三条线索全对上了')), false, '只查第一处时不应提前总结');

    await h.interactWithEntity(findTrace('q76-trace-3'), 'delos-cave-9172c82a');
    assert.ok(h.log.dialogues.some(d => d.text.includes('金属摩擦的声音')));
    assert.equal(h.log.dialogues.some(d => d.text.includes('三条线索全对上了')), false, '只查两处时不应提前总结');

    await h.interactWithEntity(findTrace('q76-trace-2'), 'delos-cave-9172c82a');
    assert.ok(h.log.dialogues.some(d => d.text.includes('锁扣是从里头顶开的')));
    assert.ok(h.log.dialogues.some(d => d.text.includes('三条线索全对上了')), '查完第 3 处应触发统一收束对白');
    assert.ok(h.log.dialogues.some(d => d.text.includes('回去找贝恩复命吧')));
    assert.equal(h.session.status('quest-76'), 'ready');

    h.travelToMapEntrance('ben-s-mansion-6cab4760');
    await h.settle();
    const ben = h.visibleEntities('ben-s-mansion-6cab4760').find(candidate => candidate.characterId === 'npc-239');
    assert.ok(ben, '贝恩宅邸缺少交付目标贝恩');
    await h.interactWithEntity(ben, 'ben-s-mansion-6cab4760');

    assert.equal(h.session.status('quest-76'), 'completed');
    assert.ok(h.log.dialogues.some(d => d.speaker === '凯恩' && d.text.includes('巢口位置和绕开箱子堆的路线我记下了')));
    assert.ok(h.log.dialogues.some(d => d.speaker === '贝恩' && d.text.includes('把巢口清了、把货抬回来')));
    assert.equal(h.session.status('quest-77'), 'active', '交付后应顺畅接上击退黛罗斯沼泽蛇');
  } finally {
    h.dispose();
  }
});

test('quest-76 -> quest-77 击退黛罗斯沼泽蛇：战前指派与战后复命统一为沼泽蛇王', () => {
  const ev130 = nodeDialogues('event-130', 'scene-1').map(line => line.text).join('\n');
  assertCleanText('event-130/scene-1', ev130, ['12只德罗斯湿地蛇'], ['沼泽蛇王']);
  const ev132 = nodeDialogues('event-132', 'scene-1').map(line => line.text).join('\n');
  assertCleanText('event-132/scene-1', ev132, ['把德罗斯湿地蛇都解决完了'], ['沼泽蛇王']);
});

test('quest-183 野草莓：尤希娅不在森林空地，描述与交付演出零引用尤希娅且不致谢吃草莓', () => {
  const q183 = quest('quest-183');
  assertCleanText('quest-183.description', q183.description, ['尤希娅'], ['森林空地']);
  assertCleanText('quest-183.progressText', q183.progressText ?? '', ['尤希娅'], ['森林空地']);

  const lines = script('complete:quest-183').nodes.flatMap(entry =>
    (entry.presentation ?? []).filter(action => action.type === 'dialogue'),
  );
  assert.equal(lines.some(line => line.speaker === '尤希娅' || line.actor === 'story-eara-e221699c'), false, 'complete:quest-183 不应由尤希娅发言');
  assert.equal(scriptTexts('complete:quest-183').includes('尤希娅'), false, 'complete:quest-183 台词不应提及尤希娅');

  const ev208 = nodeDialogues('event-208', 'scene-1').map(line => line.text).join('\n');
  assertCleanText('event-208/scene-1', ev208, ['好吃的野草莓'], []);
});

test('quest-196 蝎子地狱：event-424 保留破障对白，仅改丁达罗斯结语为摸出落脚路', () => {
  const ev424 = nodeDialogues('event-424', 'scene-1').map(line => line.text).join('\n');
  assertCleanText('event-424/scene-1', ev424, ['蝎子虽然消灭了很多'], ['一碰就碎', '落脚的路']);
});

test('quest-224 决心：event-198 收尾台词与挡住追兵而非杀光一致', () => {
  const ev198 = nodeDialogues('event-198', 'scene-1').map(line => line.text).join('\n');
  assertCleanText('event-198/scene-1', ev198, ['全都干掉了'], ['把他们都挡住了']);
});

test('quest-237 & quest-238：精灵之树确认种子藏点并布置 3 处结界石仪式点', () => {
  const c237 = nodeDialogues('complete:quest-237', 'settle').map(line => line.text).join('\n');
  assertCleanText('complete:quest-237/settle', c237, [], ['藏起来']);
  const ev271 = nodeDialogues('event-271', 'scene-1').map(line => line.text).join('\n');
  assertCleanText('event-271/scene-1', ev271, ['干掉那些怪兽收集$R10个$B'], ['3处仪式点']);
});

test('quest-243 应急治疗：三条分支统一由治愈师煎老方子并自然衔接 event-304', () => {
  for (const branchId of ['case-stabilize', 'case-better-medicine', 'case-both'] as const) {
    const branchText = nodeDialogues('complete:quest-243', branchId).map(line => line.text).join('\n');
    assertCleanText(`complete:quest-243/${branchId}`, branchText, [], ['老方子']);
  }
  const betterLines = nodeDialogues('complete:quest-243', 'case-better-medicine');
  assert.equal(betterLines.length, 3, 'case-better-medicine 应保持 3 句完整对白');
  const ev304 = nodeDialogues('event-304', 'scene-1').map(line => line.text).join('\n');
  assertCleanText('event-304/scene-1', ev304, [], ['老方子']);
});

test('quest-307 -> quest-317 被弄坏的桥：不提用收集材料制衣与砍树修桥', () => {
  const s1 = nodeDialogues('event-342', 'scene-1').map(line => line.text).join('\n');
  assertCleanText('event-342/scene-1', s1, ['用你弄来的材料做的皮衣'], ['旧皮衣']);
  const s2 = nodeDialogues('event-342', 'scene-2').map(line => line.text).join('\n');
  assertCleanText('event-342/scene-2', s2, ['只要你砍来一些树'], ['桥板', '绳索']);
});

test('quest-314 难得的平稳：失忆阶段任务摘要、选项与回应不提前提及圣女', () => {
  const q314 = quest('quest-314');
  assertCleanText('quest-314.description', q314.description, ['圣女'], ['失忆']);
  assertCleanText('quest-314.progressText', q314.progressText ?? '', ['圣女'], ['失忆']);
  const settleChoice = (node('complete:quest-314', 'settle').presentation ?? []).find(action => action.type === 'choice');
  assert.ok(settleChoice && settleChoice.type === 'choice');
  const askOption = settleChoice.options.find(option => option.value === 'ask');
  assert.ok(askOption && !askOption.label.includes('圣女'), '选项 ask 不应提及失忆中未想起的圣女');
  const askText = nodeDialogues('complete:quest-314', 'case-ask').map(line => line.text).join('\n');
  assertCleanText('complete:quest-314/case-ask', askText, ['圣女'], ['忘掉的过去']);
});

test('quest-274 -> quest-275 前往雪原山丘：改为引线就位与主起爆点衔接', () => {
  const ev301 = nodeDialogues('event-301', 'scene-1').map(line => line.text).join('\n');
  assertCleanText('event-301/scene-1', ev301, ['这些量应该够了'], ['引线', '主起爆点']);
  const q275 = quest('quest-275');
  assertCleanText('quest-275.description', q275.description, ['已收集$R爆破$B所需物品'], ['引线', '主起爆点']);
  assertCleanText('quest-275.progressText', q275.progressText ?? '', ['已收集$R爆破$B所需物品'], ['引线', '主起爆点']);
});

test('quest-246 -> event-308：承接谈成先开炉而非带回冰元素结晶', () => {
  const ev308 = nodeDialogues('event-308', 'scene-1').map(line => line.text).join('\n');
  assertCleanText('event-308/scene-1', ev308, ['冰元素结晶'], ['先开炉', '空着手']);
});

test('quest-170 为家族报仇：intro 先问询，settle 再吐露复仇落空感与发奖前独白', () => {
  const intro = nodeDialogues('complete:quest-170', 'intro').map(line => line.text).join('\n');
  assertCleanText('complete:quest-170/intro', intro, ['没我想的那么痛快'], ['问清楚了吗']);
  const settle = nodeDialogues('complete:quest-170', 'settle').map(line => line.text).join('\n');
  assertCleanText('complete:quest-170/settle', settle, [], ['没我想的那么痛快']);
});

test('quest-223 猎手的遗物：intro 的偷猎判断收拢为凯恩内心独白，不剧透欺瞒与沉默分支', () => {
  const introLines = nodeDialogues('complete:quest-223', 'intro');
  const innerLine = introLines[2]?.text ?? '';
  assertCleanText('complete:quest-223/intro[2]', innerLine, [], ['$G（', '要告诉莫贝尔吗？', '）$B']);
});

test('quest-232 寻找补给品的材料：completeText 呼应查账揭穿补给未发出', () => {
  assertCleanText('quest-232.completeText', quest('quest-232').completeText ?? '', ['都弄齐了'], ['账本', '货签']);
});
