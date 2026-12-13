import type { Campaign, CampaignQuest } from '../src/domain/campaign.ts';
import type { StoryNode } from '../src/domain/story-graph.ts';

export type CompleteTextWiringMode =
  | 'keep-npc'
  | 'keep-narration'
  | 'drop-covered'
  | 'drop-title'
  | 'drop-journal'
  | 'already-wired';

export interface CompleteTextWiringEntry {
  mode: CompleteTextWiringMode;
  reason: string;
  /** keep-npc 时可覆盖说话演员（world.actors 的键）。 */
  actor?: string;
  speaker?: string;
  portrait?: string | null;
}

/**
 * 完成台词的唯一人工分类清单。
 *
 * 自动分类只负责两件事：脚本里已经逐字出现（already-wired）和日志外任务（drop-journal）。
 * 其余任务必须在这里明确写出模式与原因；新增任务出现没分类的 completeText 时，
 * `node tools/wire-complete-text.ts --check` 会直接失败。
 */
export const COMPLETE_TEXT_WIRING: Readonly<Record<string, CompleteTextWiringEntry>> = {
  'grafton-mission': { mode: 'keep-npc', reason: '交付给卓拉德；完成台词是 NPC 原话，接入交付剧情' },
  'quest-9': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-23': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-24': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-26': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-28': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-30': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-32': { mode: 'keep-narration', reason: '交付物是监狱门，按屏幕旁白展示' },
  'quest-33': { mode: 'keep-narration', reason: '交付物是监狱门，按屏幕旁白展示' },
  'quest-34': { mode: 'keep-narration', reason: '交付物是监狱门，按屏幕旁白展示' },
  'quest-35': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-37': { mode: 'drop-covered', reason: '现有交付对白已改写覆盖原意，保留改写' },
  'quest-38': { mode: 'keep-npc', reason: '交付给尼罗妮蒂；完成台词是 NPC 原话，接入交付剧情' },
  'quest-39': { mode: 'keep-narration', reason: '结算事件没有交付 NPC，按屏幕旁白展示' },
  'quest-40': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-41': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-42': { mode: 'drop-covered', reason: '结算事件对白已改写覆盖原意（年轻人，干得漂亮……），保留改写' },
  'quest-43': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-46': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-51': { mode: 'keep-narration', reason: '交付物是净化石，按屏幕旁白展示' },
  'quest-52': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-56': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-57': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-59': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-60': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-63': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-65': { mode: 'drop-covered', reason: '现有交付对白已改写覆盖原意，保留改写' },
  'quest-71': { mode: 'drop-covered', reason: '现有交付对白已改写覆盖原意，保留改写' },
  'quest-74': { mode: 'drop-covered', reason: '现有交付对白已改写覆盖原意，保留改写' },
  'quest-75': { mode: 'keep-npc', reason: '交付给贝恩；完成台词是 NPC 原话，接入交付剧情' },
  'quest-76': { mode: 'drop-covered', reason: '现有交付对白已改写覆盖原意，保留改写' },
  'quest-77': { mode: 'keep-npc', reason: '交付给贝恩；完成台词是 NPC 原话，接入交付剧情' },
  'quest-78': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-79': { mode: 'keep-npc', reason: '交付给贝恩；完成台词是 NPC 原话，接入交付剧情' },
  'quest-80': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-84': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-85': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-87': { mode: 'drop-covered', reason: '现有交付对白已改写覆盖原意，保留改写' },
  'quest-89': { mode: 'drop-covered', reason: '现有交付对白已改写覆盖原意，保留改写' },
  'quest-91': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-93': { mode: 'drop-covered', reason: '现有交付对白已改写覆盖原意，保留改写' },
  'quest-95': { mode: 'drop-covered', reason: '现有交付对白已改写覆盖原意，保留改写' },
  'quest-96': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-97': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-102': { mode: 'drop-covered', reason: '现有交付对白已改写覆盖原意，保留改写' },
  'quest-107': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-109': { mode: 'drop-covered', reason: '现有交付对白已改写覆盖原意，保留改写' },
  'quest-110': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-111': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-112': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-113': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-118': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-119': { mode: 'keep-narration', reason: '交付物是清澈的泉水，按屏幕旁白展示' },
  'quest-121': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-122': { mode: 'keep-narration', reason: '交付物是铁门，按屏幕旁白展示' },
  'quest-123': { mode: 'keep-npc', reason: '交付给兹赫库鲁夏；完成台词是 NPC 原话，接入交付剧情' },
  'quest-125': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-127': { mode: 'keep-narration', reason: '交付物是染血的书房，按屏幕旁白展示' },
  'quest-128': { mode: 'keep-narration', reason: '交付物是礼堂铁门，按屏幕旁白展示' },
  'quest-129': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-130': { mode: 'keep-npc', reason: '交付给警备队员 图罗纳克；完成台词是 NPC 原话，接入交付剧情' },
  'quest-131': { mode: 'drop-covered', reason: '现有交付对白已改写覆盖原意，保留改写' },
  'quest-136': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-138': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-139': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-140': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-143': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-144': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-146': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-148': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-149': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-152': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-156': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-168': { mode: 'keep-npc', actor: 'darius', portrait: 'darius', reason: '交付给卓拉德；完成台词是卓拉德的佣兵召唤教学原话，接入交付剧情' },
  'quest-169': { mode: 'drop-covered', reason: '现有交付对白已改写覆盖原意，保留改写' },
  'quest-170': { mode: 'drop-covered', reason: '现有交付对白已改写覆盖原意，保留改写' },
  'quest-175': { mode: 'keep-narration', reason: '交付物是肉体之容器，按屏幕旁白展示' },
  'quest-176': { mode: 'keep-narration', reason: '交付物是灵魂之容器，按屏幕旁白展示' },
  'quest-177': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-179': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-183': { mode: 'drop-covered', reason: '现有交付对白已改写覆盖原意，保留改写' },
  'quest-184': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-187': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-188': { mode: 'keep-narration', reason: '结算事件没有交付 NPC，按屏幕旁白展示' },
  'quest-189': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-191': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-192': { mode: 'keep-narration', reason: '结算事件没有交付 NPC，按屏幕旁白展示' },
  'quest-193': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-195': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-196': { mode: 'keep-narration', reason: '结算事件没有交付 NPC，按屏幕旁白展示' },
  'quest-197': { mode: 'drop-covered', reason: '现有交付对白已改写覆盖原意，保留改写' },
  'quest-199': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-200': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-201': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-204': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-205': { mode: 'keep-narration', reason: '交付物是火把，按屏幕旁白展示' },
  'quest-207': { mode: 'keep-npc', reason: '交付给圣女追击队副官；完成台词是 NPC 原话，接入交付剧情' },
  'quest-208': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-209': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-210': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-213': { mode: 'keep-npc', reason: '交付给尤希娅；完成台词是 NPC 原话，接入交付剧情' },
  'quest-214': { mode: 'drop-covered', reason: '现有交付对白已改写覆盖原意，保留改写' },
  'quest-219': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-224': { mode: 'keep-narration', reason: '结算事件没有交付 NPC，按屏幕旁白展示' },
  'quest-226': { mode: 'drop-covered', reason: '结算事件对白已改写覆盖原意（终于可以安心离开这个世界），保留改写' },
  'quest-232': { mode: 'keep-npc', reason: '交付给德普尼恩 补给品商人；完成台词是 NPC 原话，接入交付剧情' },
  'quest-235': { mode: 'keep-npc', reason: '交付给塞伊莲；完成台词是 NPC 原话，接入交付剧情' },
  'quest-237': { mode: 'drop-covered', reason: '现有交付对白已改写覆盖原意，保留改写' },
  'quest-238': { mode: 'keep-narration', reason: '交付物是结界石，按屏幕旁白展示' },
  'quest-239': { mode: 'keep-narration', reason: '交付物是结界地点防御墙，按屏幕旁白展示' },
  'quest-242': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-243': { mode: 'drop-covered', reason: '现有交付对白已改写覆盖原意，保留改写' },
  'quest-246': { mode: 'drop-covered', reason: '现有交付对白已改写覆盖原意，保留改写' },
  'quest-249': { mode: 'drop-covered', reason: '现有交付对白已改写覆盖原意，保留改写' },
  'quest-251': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-253': { mode: 'keep-npc', reason: '交付给治愈师；完成台词是 NPC 原话，接入交付剧情' },
  'quest-254': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-255': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-257': { mode: 'keep-npc', reason: '交付给暗精灵队长；完成台词是 NPC 原话，接入交付剧情' },
  'quest-258': { mode: 'keep-narration', reason: '教程说明（在防御墙上使用短剑），按屏幕旁白展示' },
  'quest-262': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-264': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-265': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-266': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-267': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-268': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-269': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-273': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-274': { mode: 'drop-covered', reason: '事件对白已改写覆盖原意（三处引线都接好了……），保留改写' },
  'quest-275': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-276': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-284': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-288': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-289': { mode: 'keep-npc', reason: '交付给多米尼克；完成台词是 NPC 原话，接入交付剧情' },
  'quest-292': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-295': { mode: 'keep-narration', reason: '交付物是誓约之祭坛，按屏幕旁白展示' },
  'quest-298': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-301': { mode: 'drop-covered', reason: '现有交付对白已改写覆盖原意，保留改写' },
  'quest-302': { mode: 'drop-covered', reason: '现有交付对白已改写覆盖原意，保留改写' },
  'quest-305': { mode: 'keep-narration', reason: '交付物是熊的尸体，按屏幕旁白展示' },
  'quest-307': { mode: 'keep-npc', reason: '交付给猎手；完成台词是 NPC 原话，接入交付剧情' },
  'quest-309': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-312': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-313': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-314': { mode: 'drop-covered', reason: '现有交付对白已改写覆盖原意，保留改写' },
  'quest-315': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-316': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-318': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-319': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-321': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-322': { mode: 'keep-npc', reason: '交付给艾尔凡；完成台词是 NPC 原话，接入交付剧情' },
  'quest-324': { mode: 'keep-npc', reason: '交付给多米尼克；完成台词是 NPC 原话，接入交付剧情' },
  'quest-325': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-327': { mode: 'keep-npc', reason: '交付给医生 法兰兹；完成台词是 NPC 原话，接入交付剧情' },
  'quest-328': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-329': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-330': { mode: 'keep-narration', reason: '交付物是书柜，按屏幕旁白展示' },
  'quest-331': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-333': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-334': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-336': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-337': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-339': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-340': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-360': { mode: 'drop-covered', reason: '现有交付对白已改写覆盖原意，保留改写' },
  'quest-372': { mode: 'keep-npc', reason: '交付给艾丽尼娅；完成台词是 NPC 原话，接入交付剧情' },
  'quest-373': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-374': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-375': { mode: 'keep-npc', reason: '交付给艾丽尼娅；完成台词是 NPC 原话，接入交付剧情' },
  'quest-376': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-377': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-378': { mode: 'keep-npc', reason: '交付给艾丽尼娅；完成台词是 NPC 原话，接入交付剧情' },
  'quest-379': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-380': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-390': { mode: 'keep-npc', reason: '交付给艾丽尼娅；完成台词是 NPC 原话，接入交付剧情' },
  'quest-391': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-392': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-393': { mode: 'keep-npc', reason: '交付给艾丽尼娅；完成台词是 NPC 原话，接入交付剧情' },
  'quest-394': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-395': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-396': { mode: 'keep-npc', reason: '交付给艾丽尼娅；完成台词是 NPC 原话，接入交付剧情' },
  'quest-397': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-398': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-416': { mode: 'keep-npc', reason: '交付给艾丽尼娅；完成台词是 NPC 原话，接入交付剧情' },
  'quest-417': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-418': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-419': { mode: 'keep-npc', reason: '交付给艾丽尼娅；完成台词是 NPC 原话，接入交付剧情' },
  'quest-420': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-421': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-422': { mode: 'keep-npc', reason: '交付给艾丽尼娅；完成台词是 NPC 原话，接入交付剧情' },
  'quest-423': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-424': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-433': { mode: 'keep-npc', reason: '交付给艾丽尼娅；完成台词是 NPC 原话，接入交付剧情' },
  'quest-434': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-435': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-436': { mode: 'keep-npc', reason: '交付给艾丽尼娅；完成台词是 NPC 原话，接入交付剧情' },
  'quest-437': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-438': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-439': { mode: 'keep-npc', reason: '交付给艾丽尼娅；完成台词是 NPC 原话，接入交付剧情' },
  'quest-440': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-441': { mode: 'drop-title', reason: '完成台词就是任务名，标题不作为台词展示' },
  'quest-453': { mode: 'keep-npc', reason: '交付给艾丽尼娅；完成台词是 NPC 原话，接入交付剧情' },
  'quest-476': { mode: 'drop-covered', reason: '现有交付对白已改写覆盖原意，保留改写' },
  'quest-477': { mode: 'drop-covered', reason: '结算事件对白已改写覆盖原意（下山道谢与醉酒由来），保留改写' },
  'quest-478': { mode: 'drop-covered', reason: '现有交付对白已改写覆盖原意，保留改写' },
  'quest-482': { mode: 'drop-covered', reason: '事件对白已改写覆盖原意（门后是最不愿面对的记忆），保留改写' },
  'quest-483': { mode: 'drop-covered', reason: '现有交付对白已改写覆盖原意，保留改写' },
};

/** 自动分类的结论；`review` 表示需要清单给出人工决定。 */
export type CompleteTextResolution = CompleteTextWiringMode | 'review';

export interface CompletionNodeRef {
  script: string;
  node: StoryNode;
}

/** 遍历演出动作，包括 `parallel` 里嵌套的动作。 */
export function walkPresentation(
  actions: readonly StoryNode['presentation'][number][],
  visit: (action: StoryNode['presentation'][number]) => void,
): void {
  for (const action of actions) {
    visit(action);
    if (action.type === 'parallel') walkPresentation(action.actions, visit);
  }
}

/** 一段演出里所有对白的文本，按播放顺序。 */
export function dialogueTexts(actions: readonly StoryNode['presentation'][number][]): string[] {
  const texts: string[] = [];
  walkPresentation(actions, action => {
    if (action.type === 'dialogue') texts.push(action.text);
  });
  return texts;
}

/** 整段脚本里所有对白的文本，按节点顺序。 */
export function scriptDialogueTexts(campaign: Campaign, scriptId: string): string[] {
  const script = campaign.scripts[scriptId];
  if (!script) return [];
  return script.nodes.flatMap(node => dialogueTexts(node.presentation));
}

/** 所有包含本任务 `complete` 或 `script-complete` 命令的节点。 */
export function completionNodesFor(campaign: Campaign, questId: string): CompletionNodeRef[] {
  const refs: CompletionNodeRef[] = [];
  for (const [script, definition] of Object.entries(campaign.scripts)) {
    for (const node of definition.nodes) {
      const completes = node.commands.some(command =>
        command.type === 'quest'
        && (command.command.type === 'complete' || command.command.type === 'script-complete')
        && command.command.quest === questId);
      if (completes) refs.push({ script, node });
    }
  }
  return refs;
}

/** 交付路径上已经存在的对白：完成脚本全文，加上各完成节点的对白。 */
export function existingCompletionDialogues(campaign: Campaign, quest: CampaignQuest): string[] {
  const texts = quest.completeScript ? scriptDialogueTexts(campaign, quest.completeScript) : [];
  for (const ref of completionNodesFor(campaign, quest.id)) texts.push(...dialogueTexts(ref.node.presentation));
  return [...new Set(texts)];
}

function normalizeForSimilarity(text: string): string {
  return text.replace(/\$[A-Z]/g, '').replace(/&[A-Z]/g, '').replace(/\s+/g, '');
}

function bigramCounts(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  const normalized = normalizeForSimilarity(text);
  for (let index = 0; index < normalized.length - 1; index++) {
    const gram = normalized.slice(index, index + 2);
    counts.set(gram, (counts.get(gram) ?? 0) + 1);
  }
  return counts;
}

/** 字符二元组的 Dice 相似度，0 到 1；只用于报告和自动建议。 */
export function textSimilarity(left: string, right: string): number {
  const a = bigramCounts(left);
  const b = bigramCounts(right);
  let total = 0;
  for (const count of a.values()) total += count;
  for (const count of b.values()) total += count;
  if (!total) return normalizeForSimilarity(left) === normalizeForSimilarity(right) ? 1 : 0;
  let common = 0;
  for (const [gram, count] of a) common += Math.min(count, b.get(gram) ?? 0);
  return (2 * common) / total;
}

/** 既有交付对白与作者完成台词的最高相似度。 */
export function completionTextSimilarity(campaign: Campaign, quest: CampaignQuest): number {
  if (!quest.completeText) return 0;
  return existingCompletionDialogues(campaign, quest)
    .reduce((best, text) => Math.max(best, textSimilarity(quest.completeText!, text)), 0);
}

export function isTitleLikeCompleteText(quest: CampaignQuest): boolean {
  if (!quest.completeText) return false;
  return quest.completeText === quest.title;
}

/**
 * 自动分类：只处理能确定的情况，其余交给清单人工审阅。
 */
export function autoCompleteTextMode(campaign: Campaign, quest: CampaignQuest): CompleteTextResolution | undefined {
  const completeText = quest.completeText;
  if (!completeText) return undefined;
  const existing = existingCompletionDialogues(campaign, quest);
  if (existing.some(text => text === completeText)) return 'already-wired';
  if (quest.journal === false) return 'drop-journal';
  if (isTitleLikeCompleteText(quest)) return 'drop-title';
  if (!existing.length) return 'review';
  if (completionTextSimilarity(campaign, quest) >= 0.6) return 'drop-covered';
  return 'review';
}

/** 自动结论只有“已逐字出现”和“日志外任务”可以直接生效，其余必须由清单人工决定。 */
export function resolveCompleteTextMode(
  campaign: Campaign,
  quest: CampaignQuest,
): CompleteTextResolution | undefined {
  const listed = COMPLETE_TEXT_WIRING[quest.id]?.mode;
  if (listed) return listed;
  const auto = autoCompleteTextMode(campaign, quest);
  return auto === 'already-wired' || auto === 'drop-journal' ? auto : undefined;
}
