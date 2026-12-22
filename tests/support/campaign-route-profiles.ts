export const CAMPAIGN_ROUTE_NAMES = ['main', 'true', 'dark', 'winter', 'bittersweet'] as const;

export type CampaignRouteName = (typeof CAMPAIGN_ROUTE_NAMES)[number];

export interface CampaignRouteProfile {
  readonly name: CampaignRouteName;
  readonly label: string;
  /** 路线目标：完成该任务即达到暂定终点；续篇路线还需要结局事件收束。 */
  readonly untilQuest: string;
  readonly endingEvent?: string;
  /** 达到该 flag-count 阈值才算满足对应结局的轴条件（由 campaign.json 校验/说明用）。 */
  readonly flagCountThreshold?: { readonly axis: string; readonly atLeast?: number; readonly atMost?: number };
  readonly choices: Readonly<Record<string, string>>;
  /** 7 个早中期钩子在此路线上的明确选项值（choiceKey -> value）。 */
  readonly hooks: Readonly<Record<string, string>>;
  readonly classId?: string;
}

const SEQUEL_TRUE_CHOICES: Readonly<Record<string, string>> = {
  'choice-event-seq-02-accept-0': 'opt-0',
  'choice-event-seq-09-complete-0': 'opt-0',
  'choice-event-seq-11-during-0': 'opt-0',
  'choice-event-seq-17-accept-0': 'opt-0',
  'choice-event-seq-38-complete-0': 'opt-0',
  'choice-event-seq-39-complete-0': 'opt-0',
  'choice-event-seq-46-accept-0': 'opt-0',
  'choice-event-seq-50-accept-0': 'opt-0',
  'choice-event-seq-57-accept-0': 'opt-2',
};

const SEQUEL_DARK_CHOICES: Readonly<Record<string, string>> = {
  'choice-event-seq-02-accept-0': 'opt-1',
  'choice-event-seq-09-complete-0': 'opt-1',
  'choice-event-seq-11-during-0': 'opt-1',
  'choice-event-seq-17-accept-0': 'opt-1',
  'choice-event-seq-38-complete-0': 'opt-0',
  'choice-event-seq-39-complete-0': 'opt-1',
  'choice-event-seq-46-accept-0': 'opt-1',
  'choice-event-seq-50-accept-0': 'opt-0',
  'choice-event-seq-57-accept-0': 'opt-0',
};

const SEQUEL_WINTER_CHOICES: Readonly<Record<string, string>> = {
  'choice-event-seq-02-accept-0': 'opt-1',
  'choice-event-seq-09-complete-0': 'opt-1',
  'choice-event-seq-11-during-0': 'opt-1',
  'choice-event-seq-17-accept-0': 'opt-1',
  'choice-event-seq-38-complete-0': 'opt-1',
  'choice-event-seq-39-complete-0': 'opt-1',
  'choice-event-seq-46-accept-0': 'opt-1',
  'choice-event-seq-50-accept-0': 'opt-0',
  'choice-event-seq-57-accept-0': 'opt-2',
};

const BASE_MAIN_CHOICES: Readonly<Record<string, string>> = {
  'choice-10': 'option-3',
  'choice-11': 'option-3',
  'choice-3': 'option-0',
  'quest-29-approach': 'threaten',
};

export const CAMPAIGN_ROUTE_PROFILES: Readonly<Record<CampaignRouteName, CampaignRouteProfile>> = {
  main: {
    name: 'main',
    label: '原篇主线（新局到 quest-453）',
    untilQuest: 'quest-453',
    choices: {
      ...BASE_MAIN_CHOICES,
      ...SEQUEL_TRUE_CHOICES,
      'choice-sequel-hook-2': 'opt-0',
      'choice-sequel-hook-3': 'opt-0',
      'choice-sequel-hook-4': 'opt-0',
      'choice-sequel-hook-5': 'opt-0',
      'choice-sequel-hook-6': 'opt-0',
      'choice-sequel-hook-7': 'opt-1',
      'choice-event-seq-67-complete-0': 'opt-0',
      'choice-event-seq-67-complete-0-base': 'opt-0',
    },
    hooks: {
      'quest-29-approach': 'threaten',
      'choice-sequel-hook-2': 'opt-0',
      'choice-sequel-hook-3': 'opt-0',
      'choice-sequel-hook-4': 'opt-0',
      'choice-sequel-hook-5': 'opt-0',
      'choice-sequel-hook-6': 'opt-0',
      'choice-sequel-hook-7': 'opt-1',
    },
  },
  true: {
    name: 'true',
    label: '真结局「海滩之约」',
    untilQuest: 'quest-seq-70',
    endingEvent: 'event-seq-70-end-true',
    flagCountThreshold: { axis: 'humanity', atLeast: 5 },
    choices: {
      ...BASE_MAIN_CHOICES,
      ...SEQUEL_TRUE_CHOICES,
      'quest-29-approach': 'bribe',
      'choice-sequel-hook-2': 'opt-0',
      'choice-sequel-hook-3': 'opt-0',
      'choice-sequel-hook-4': 'opt-0',
      'choice-sequel-hook-5': 'opt-0',
      'choice-sequel-hook-6': 'opt-0',
      'choice-sequel-hook-7': 'opt-1',
      'choice-event-seq-67-complete-0': 'opt-0',
      'choice-event-seq-67-complete-0-base': 'opt-0',
    },
    hooks: {
      'quest-29-approach': 'bribe',
      'choice-sequel-hook-2': 'opt-0',
      'choice-sequel-hook-3': 'opt-0',
      'choice-sequel-hook-4': 'opt-0',
      'choice-sequel-hook-5': 'opt-0',
      'choice-sequel-hook-6': 'opt-0',
      'choice-sequel-hook-7': 'opt-1',
    },
  },
  dark: {
    name: 'dark',
    label: '暗线结局「最后的王」',
    untilQuest: 'quest-seq-70',
    endingEvent: 'event-seq-70-end-dark',
    flagCountThreshold: { axis: 'darkness', atLeast: 6 },
    choices: {
      ...BASE_MAIN_CHOICES,
      ...SEQUEL_DARK_CHOICES,
      'choice-sequel-hook-2': 'opt-1',
      'choice-sequel-hook-3': 'opt-1',
      'choice-sequel-hook-4': 'opt-1',
      'choice-sequel-hook-5': 'opt-1',
      'choice-sequel-hook-6': 'opt-1',
      'choice-sequel-hook-7': 'opt-2',
      'choice-event-seq-67-complete-0': 'opt-2',
      'choice-event-seq-67-complete-0-base': 'opt-2',
    },
    hooks: {
      'quest-29-approach': 'threaten',
      'choice-sequel-hook-2': 'opt-1',
      'choice-sequel-hook-3': 'opt-1',
      'choice-sequel-hook-4': 'opt-1',
      'choice-sequel-hook-5': 'opt-1',
      'choice-sequel-hook-6': 'opt-1',
      'choice-sequel-hook-7': 'opt-2',
    },
  },
  winter: {
    name: 'winter',
    label: '遗憾结局「滞停之冬」',
    untilQuest: 'quest-seq-70',
    endingEvent: 'event-seq-70-end-winter',
    flagCountThreshold: { axis: 'bond', atMost: 2 },
    choices: {
      ...BASE_MAIN_CHOICES,
      ...SEQUEL_WINTER_CHOICES,
      'choice-sequel-hook-2': 'opt-1',
      'choice-sequel-hook-3': 'opt-1',
      'choice-sequel-hook-4': 'opt-1',
      'choice-sequel-hook-5': 'opt-1',
      'choice-sequel-hook-6': 'opt-1',
      'choice-sequel-hook-7': 'opt-0',
      'choice-event-seq-67-complete-0': 'opt-1',
      'choice-event-seq-67-complete-0-base': 'opt-1',
    },
    hooks: {
      'quest-29-approach': 'threaten',
      'choice-sequel-hook-2': 'opt-1',
      'choice-sequel-hook-3': 'opt-1',
      'choice-sequel-hook-4': 'opt-1',
      'choice-sequel-hook-5': 'opt-1',
      'choice-sequel-hook-6': 'opt-1',
      'choice-sequel-hook-7': 'opt-0',
    },
  },
  bittersweet: {
    name: 'bittersweet',
    label: '苦涩结局「未竟的约定」',
    untilQuest: 'quest-seq-70',
    endingEvent: 'event-seq-70-end-bittersweet',
    flagCountThreshold: { axis: 'humanity', atMost: 4 },
    choices: {
      ...BASE_MAIN_CHOICES,
      ...SEQUEL_TRUE_CHOICES,
      'choice-sequel-hook-2': 'opt-0',
      'choice-sequel-hook-3': 'opt-0',
      'choice-sequel-hook-4': 'opt-0',
      'choice-sequel-hook-5': 'opt-0',
      'choice-sequel-hook-6': 'opt-0',
      'choice-sequel-hook-7': 'opt-0',
      'choice-event-seq-67-complete-0': 'opt-0',
      'choice-event-seq-67-complete-0-base': 'opt-0',
    },
    hooks: {
      'quest-29-approach': 'threaten',
      'choice-sequel-hook-2': 'opt-0',
      'choice-sequel-hook-3': 'opt-0',
      'choice-sequel-hook-4': 'opt-0',
      'choice-sequel-hook-5': 'opt-0',
      'choice-sequel-hook-6': 'opt-0',
      'choice-sequel-hook-7': 'opt-0',
    },
  },
};

export function isCampaignRouteName(value: string): value is CampaignRouteName {
  return (CAMPAIGN_ROUTE_NAMES as readonly string[]).includes(value);
}

export function campaignRouteProfile(name: CampaignRouteName): CampaignRouteProfile {
  return CAMPAIGN_ROUTE_PROFILES[name];
}

export interface PlaythroughMilestone {
  readonly id: string;
  readonly route: CampaignRouteName;
  readonly untilQuest: string;
  readonly label: string;
}

/** 4 条路线共 20 个显式稳定里程碑；导出前逐项验证任务存在与存档可读。 */
export const PLAYTHROUGH_MILESTONES: readonly PlaythroughMilestone[] = [
  { id: 'main-01-grafton', route: 'main', untilQuest: 'grafton-mission', label: '序章·刺杀格里普顿伯爵' },
  { id: 'main-02-cardinal', route: 'main', untilQuest: 'cardinal-summons', label: '序章·黑暗教团教主的差事' },
  { id: 'main-03-orc-tribe', route: 'main', untilQuest: 'quest-44', label: '第一章·前往兽人部落' },
  { id: 'main-04-ragnarok', route: 'main', untilQuest: 'quest-80', label: '第二章·潜入警卫哨所' },
  { id: 'main-05-human-land', route: 'main', untilQuest: 'quest-129', label: '第三章·前往人类领地' },
  { id: 'main-06-medicine-2', route: 'main', untilQuest: 'quest-216', label: '第四章·治疗药的材料2' },
  { id: 'main-07-village', route: 'main', untilQuest: 'quest-320', label: '第五章·陌生的村庄' },
  { id: 'main-08-final-memory', route: 'main', untilQuest: 'quest-453', label: '原篇终局·最后的记忆2' },
  { id: 'true-01-camp', route: 'true', untilQuest: 'quest-seq-10', label: '真结局线·前线营地' },
  { id: 'true-02-dragon-bones', route: 'true', untilQuest: 'quest-seq-30', label: '真结局线·龙骸' },
  { id: 'true-03-oath-sword', route: 'true', untilQuest: 'quest-seq-50', label: '真结局线·誓约古剑' },
  { id: 'true-04-dawn', route: 'true', untilQuest: 'quest-seq-70', label: '真结局线·破晓之抉' },
  { id: 'dark-01-dragon-bones', route: 'dark', untilQuest: 'quest-seq-30', label: '暗线·龙骸' },
  { id: 'dark-02-debt', route: 'dark', untilQuest: 'quest-seq-60', label: '暗线·欠下的人，还清的债' },
  { id: 'dark-03-dawn', route: 'dark', untilQuest: 'quest-seq-70', label: '暗线·破晓之抉' },
  { id: 'winter-01-dragon-bones', route: 'winter', untilQuest: 'quest-seq-30', label: '遗憾线·龙骸' },
  { id: 'winter-02-dawn', route: 'winter', untilQuest: 'quest-seq-70', label: '遗憾线·破晓之抉' },
  { id: 'bittersweet-01-dragon-bones', route: 'bittersweet', untilQuest: 'quest-seq-30', label: '苦涩线·龙骸' },
  { id: 'bittersweet-02-debt', route: 'bittersweet', untilQuest: 'quest-seq-60', label: '苦涩线·欠下的人，还清的债' },
  { id: 'bittersweet-03-dawn', route: 'bittersweet', untilQuest: 'quest-seq-70', label: '苦涩线·破晓之抉' },
];

/** 校验 20 个里程碑配置互不重复且引用的任务在内容中存在。 */
export function validateMilestones(questIds: ReadonlySet<string>): void {
  if (PLAYTHROUGH_MILESTONES.length !== 20) {
    throw new Error(`里程碑配置必须恰好 20 项，当前 ${PLAYTHROUGH_MILESTONES.length}`);
  }
  const seen = new Set<string>();
  for (const milestone of PLAYTHROUGH_MILESTONES) {
    if (seen.has(milestone.id)) throw new Error(`里程碑标识重复：${milestone.id}`);
    seen.add(milestone.id);
    if (!questIds.has(milestone.untilQuest)) {
      throw new Error(`里程碑 ${milestone.id} 引用了不存在的任务：${milestone.untilQuest}`);
    }
  }
}
