import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { Campaign } from '../src/domain/campaign.ts';
import type { WorldIndex } from '../src/domain/content.ts';
import { planQuestDialoguePacks } from '../tools/apply-quest-dialogues.ts';
import type { DialoguePackEntry } from '../tools/quest-dialogue-packs/types.ts';

const readJson = <T>(file: string): T =>
  JSON.parse(fs.readFileSync(new URL(`../public/${file}`, import.meta.url), 'utf8')) as T;

const baseCampaign = readJson<Campaign>('content/campaign.json');
const world = readJson<WorldIndex>('content/world.json');

function cloneCampaign(): Campaign {
  return JSON.parse(JSON.stringify(baseCampaign)) as Campaign;
}

test('the checked-in campaign already matches every dialogue pack', () => {
  const result = planQuestDialoguePacks(cloneCampaign(), world);
  assert.deepEqual(result.errors, []);
  assert.equal(result.operations.length, 0, '数据包与 campaign.json 不一致；改包后运行 --apply');
});

test('planQuestDialoguePacks detects metadata drift on create-offer-script instead of silently passing', () => {
  const campaign = cloneCampaign();
  const briefing = campaign.scripts['offer:quest-353']!.nodes.find(node => node.id === 'briefing')!;
  const first = briefing.presentation[0];
  assert.ok(first && first.type === 'dialogue');
  first.speaker = '被篡改的说话人';
  first.actor = 'kiyan';

  const result = planQuestDialoguePacks(campaign, world);
  assert.deepEqual(result.errors, []);
  assert.ok(
    result.operations.some(op => op.kind === 'create-offer-script' && op.script === 'offer:quest-353'),
    '说话人/演员元数据漂移时必须识别为待同步操作',
  );
});

test('planQuestDialoguePacks rejects partial overlap on insert-node-dialogue instead of duplicating lines', () => {
  const campaign = cloneCampaign();
  const entries: DialoguePackEntry[] = [{
    kind: 'insert-node-dialogue',
    questId: 'quest-35',
    script: 'event-36',
    nodeId: 'scene-1',
    position: 'end',
    lines: [
      { kind: 'narration', text: '拉动$R开关$B后，远处的通道打开了。' },
      { kind: 'kiyan', text: '额外一句。' },
    ],
  }];

  const result = planQuestDialoguePacks(campaign, world, entries);
  assert.equal(result.operations.length, 0);
  assert.ok(
    result.errors.some(error => error.includes('部分重叠或元数据漂移')),
    '部分文本重叠时必须报错而非重复追加对白',
  );
});

test('planQuestDialoguePacks rejects conflicting offerScript, duplicate pack entries, and unreachable missing giver', () => {
  const campaign = cloneCampaign();
  const quest18 = campaign.quests.find(quest => quest.id === 'quest-18')!;
  quest18.offerScript = 'custom-existing-offer';

  const conflicting: DialoguePackEntry[] = [{
    kind: 'create-offer-script',
    questId: 'quest-18',
    lines: [{ kind: 'kiyan', text: '测试。' }],
  }];
  const conflictResult = planQuestDialoguePacks(campaign, world, conflicting);
  assert.equal(conflictResult.operations.length, 0);
  assert.ok(conflictResult.errors.some(error => error.includes('已绑定其他接取脚本')));

  const dupCampaign = cloneCampaign();
  const duplicateEntries: DialoguePackEntry[] = [
    { kind: 'create-offer-script', questId: 'quest-18', lines: [{ kind: 'kiyan', text: '一。' }] },
    { kind: 'create-offer-script', questId: 'quest-18', lines: [{ kind: 'kiyan', text: '二。' }] },
  ];
  const dupResult = planQuestDialoguePacks(dupCampaign, world, duplicateEntries);
  assert.ok(dupResult.errors.some(error => error.includes('重复登记了 create-offer-script')));

  const noGiverCampaign = cloneCampaign();
  const noGiverQuest = noGiverCampaign.quests.find(quest => quest.id === 'quest-18')!;
  delete noGiverQuest.giver;
  delete noGiverQuest.offerScript;
  delete noGiverCampaign.scripts['offer:quest-18'];
  const noGiverResult = planQuestDialoguePacks(noGiverCampaign, world, [{
    kind: 'create-offer-script',
    questId: 'quest-18',
    lines: [{ kind: 'narration', text: '测试旁白。' }],
  }]);
  assert.equal(noGiverResult.operations.length, 0);
  assert.ok(noGiverResult.errors.some(error => error.includes('缺少发布人 giver')));
});
