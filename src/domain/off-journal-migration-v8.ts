/**
 * 135 个日志外任务（journal: false）退役的单一事实来源（SAVE_FORMAT 7 → 8）。
 *
 * 消费者：
 * - `tools/eliminate-off-journal-quests.ts`：确定性、幂等改写 `public/content/campaign.json`；
 * - `src/domain/save-migrations.ts`（`saveMigrationV7ToV8`）：把 v7 存档里的日志外任务状态翻译为标记、事件或遭遇结果；
 * - 内容契约与迁移测试。
 */

export type OffJournalMigrationKind =
  | 'encounter-battle'
  | 'world-kill'
  | 'confirm-gate'
  | 'near-prop'
  | 'near-talk'
  | 'bandit-switches'
  | 'well-draw'
  | 'monotonic-state'
  | 'active-window-state'
  | 'dead-state';

export interface OffJournalSpot {
  readonly map: string;
  readonly x: number;
  readonly y: number;
  readonly source: string;
}

export interface OffJournalRewardGrant {
  readonly experience?: number;
  readonly item?: string;
  readonly quantity?: number;
}

export interface OffJournalItemRequirement {
  readonly item: string;
  readonly quantity: number;
  readonly dropRuleId?: string;
}

export interface OffJournalSwitchSpec {
  readonly goalId: string;
  readonly eventId: string;
  readonly flag: string;
  readonly near: string;
  readonly nearCharacterId: string;
  readonly x: number;
  readonly y: number;
  readonly stageX: number;
  readonly stageY: number;
}

export interface EncounterBattleMigrationV8 {
  readonly kind: 'encounter-battle';
  readonly quest: string;
  readonly encounterId: string;
  readonly map: string;
  readonly startEvent: string;
  readonly victoryEvent?: string;
  readonly repeat?: true;
  readonly doneFlag?: string;
  readonly convergeEvent?: string;
  readonly deleteScript?: string;
  readonly nearDelivery?: {
    readonly map: string;
    readonly near: string;
    readonly nearCharacterId: string;
    readonly spot: OffJournalSpot;
    readonly inlineCompleteScript: string;
  };
}

export interface WorldKillMigrationV8 {
  readonly kind: 'world-kill';
  readonly quest: string;
  readonly enemyId: string;
  readonly map: string;
  readonly startEvent: string;
  readonly victoryEvent: string;
  readonly enemyPlacementId: string;
  readonly doneFlag?: string;
  readonly hideEnemyAfterVictory?: true;
}

export interface ConfirmGateMigrationV8 {
  readonly kind: 'confirm-gate';
  readonly quest: string;
  readonly flag: string;
  readonly gateEvent: string;
  readonly map: string;
  readonly near: string;
  readonly nearCharacterId: string;
}

export interface NearPropMigrationV8 {
  readonly kind: 'near-prop' | 'near-talk';
  readonly quest: string;
  readonly eventId: string;
  readonly activatorEvent: string;
  readonly allowWaitingActivator?: true;
  readonly map: string;
  readonly near: string;
  readonly nearCharacterId: string;
  readonly spot: OffJournalSpot;
  readonly itemRequirement?: OffJournalItemRequirement;
  readonly reward?: OffJournalRewardGrant;
  readonly inlineCompleteScript?: string;
}

export interface BanditSwitchesMigrationV8 {
  readonly kind: 'bandit-switches';
  readonly quest: 'quest-150';
  readonly activatorEvent: 'event-123';
  readonly doorEvent: 'event-124';
  readonly map: 'redhoods-hideout-basement-6ad1e625';
  readonly doorNear: 'bandit-door-295';
  readonly doorNearCharacterId: 'npc-295';
  readonly doorSpot: OffJournalSpot;
  readonly ownerQuest: 'quest-78';
  readonly switches: readonly OffJournalSwitchSpec[];
}

export interface WellDrawMigrationV8 {
  readonly kind: 'well-draw';
  readonly quest: 'quest-198';
  readonly activatorEvent: 'event-229';
  readonly newEventId: 'event-quest-198-well';
  readonly map: 'takal-woods-51810b26';
  readonly near: 'well-dc439825';
  readonly nearCharacterId: 'npc-137';
  readonly spot: OffJournalSpot;
  readonly stageX: number;
  readonly stageY: number;
  readonly ownerQuest: 'quest-197';
  readonly inlineCompleteScript: 'complete:quest-198';
  readonly reward: { readonly experience: 2134; readonly item: 'pure-water'; readonly quantity: 1 };
}

export interface MonotonicStateMigrationV8 {
  readonly kind: 'monotonic-state';
  readonly quest: string;
  readonly doneFlag: string;
  readonly startEvent?: string;
  readonly convergeEvent?: string;
}

export interface ActiveWindowStateMigrationV8 {
  readonly kind: 'active-window-state';
  readonly quest: string;
  readonly flag: string;
  /**
   * - `active-is-true`：accept 置 true、script-complete 置 false；v7 `active`/`ready` 时迁出 true。
   * - `completed-is-true`：script-complete 置 true、accept 置 false（记忆层回汇报点）；v7 `completed` 时迁出 true。
   */
  readonly polarity: 'active-is-true' | 'completed-is-true';
}

export interface DeadStateMigrationV8 {
  readonly kind: 'dead-state';
  readonly quest: 'quest-389';
}

export type OffJournalQuestMigrationV8 =
  | EncounterBattleMigrationV8
  | WorldKillMigrationV8
  | ConfirmGateMigrationV8
  | NearPropMigrationV8
  | BanditSwitchesMigrationV8
  | WellDrawMigrationV8
  | MonotonicStateMigrationV8
  | ActiveWindowStateMigrationV8
  | DeadStateMigrationV8;

export type EventOwnershipOverrideV8 =
  | { readonly storyQuestIds: readonly string[] }
  | { readonly storyRole: 'world' };

export interface V7ToV8PendingBattleOccurrence {
  readonly key: string;
  readonly eventId: string;
  readonly encounterId?: string;
  readonly map?: string;
}

export interface V7ToV8SaveEffects {
  readonly setFlags: readonly string[];
  readonly completedEvents: readonly string[];
  readonly wonEncounters: readonly { readonly definitionId: string; readonly map: string }[];
  readonly pendingBattleOccurrences: readonly V7ToV8PendingBattleOccurrence[];
}

/** 随日志外任务退役而被内联或删除的 4 段 `complete:quest-*` 脚本。 */
export const RETIRED_OFF_JOURNAL_SCRIPTS_V8: readonly string[] = [
  'complete:quest-90',
  'complete:quest-198',
  'complete:quest-221',
  'complete:quest-293',
];

const battle = (
  quest: string, startEvent: string, encounterId: string, map: string, victoryEvent?: string,
  extra: Omit<EncounterBattleMigrationV8, 'kind' | 'quest' | 'startEvent' | 'encounterId' | 'map' | 'victoryEvent'> = {},
): EncounterBattleMigrationV8 => ({
  kind: 'encounter-battle', quest, startEvent, encounterId, map, ...(victoryEvent ? { victoryEvent } : {}), ...extra,
});

const ENCOUNTER_BATTLES_V8: readonly EncounterBattleMigrationV8[] = [
  battle('quest-21', 'event-13', 'event-13-battle', 'shadow-forest-east', 'event-14'),
  battle('quest-22', 'event-4', 'event-4-battle', 'silent-cave-depths', 'event-5'),
  battle('quest-25', 'event-21', 'event-21-battle', 'hakan-desert-4-7c711a9e', 'event-22'),
  battle('quest-31', 'event-27', 'event-27-battle', 'spider-s-lair-2-ba4a24b9', 'event-28'),
  battle('quest-36', 'event-40', 'event-40-battle', 'goblin-s-lair-3-c6e77244', 'event-42'),
  battle('quest-82', 'event-140', 'event-140-battle', 'guardpost-floor-3-de2fa89d', 'event-141'),
  battle('quest-90', 'event-144', 'event-144-battle', 'south-pendrik-6312caf9', 'event-145', {
    deleteScript: 'complete:quest-90',
    nearDelivery: {
      map: 'south-pendrik-6312caf9', near: 'ben-a380d77f', nearCharacterId: 'npc-239',
      spot: { map: 'south-pendrik-6312caf9', x: 376, y: 248, source: 'quest-delivery' },
      inlineCompleteScript: 'complete:quest-90',
    },
  }),
  battle('quest-98', 'event-140', 'event-140-battle', 'guardpost-floor-3-de2fa89d', 'event-141'),
  battle('quest-108', 'event-162', 'event-162-battle', 'leiden-s-house-42b05b3c', 'event-163'),
  battle('quest-114', 'event-94', 'event-94-battle', 'shadow-swamp-7f52a3b0', 'event-95'),
  battle('quest-126', 'event-115', 'event-115-battle', 'noxious-sanctum-main-hall-2e80d907', 'event-116'),
  battle('quest-137', 'event-165', 'event-165-battle', 'berkel-church-monastery-4-73f46059', 'event-166'),
  battle('quest-141', 'event-172', 'event-172-battle', 'empire-capital-alley-4-6f3073bb', 'event-173'),
  battle('quest-155', 'event-86', 'event-86-battle', 'leap-gate-district-1da2f793', 'event-87'),
  battle('quest-178', 'event-202', 'event-202-battle', 'eternal-world-3-a8c872e8', 'event-203'),
  battle('quest-182', 'event-206', 'event-206-battle', 'eldorn-forest-clearings-9c7ba488', 'event-207'),
  battle('quest-194', 'event-224', 'event-224-battle', 'piolren-meadows-4-391c0785', 'event-225'),
  battle('quest-202', 'event-233', 'event-233-battle', 'ronarck-cliffs-4f1b6c32', 'event-234'),
  battle('quest-206', 'event-237', 'event-237-battle', 'beacon-hill-floor-3-d41d0a7d', 'event-238'),
  battle('quest-211', 'event-214', 'event-214-battle', 'blackhoods-boss-room-2b6ae48c', 'event-215'),
  battle('quest-218', 'event-253', 'event-253-battle', 'oogle-queen-s-room-e76e8b18', 'event-254', { doneFlag: 'story:battle:q218:done' }),
  battle('quest-221', 'event-260', 'event-260-battle', 'north-rinoen-e6f9b31f', 'event-261', { doneFlag: 'story:battle:q221:done', deleteScript: 'complete:quest-221' }),
  battle('quest-256', 'event-277', 'event-277-battle', 'drow-fortress-3-ed91ddeb', 'event-278'),
  battle('quest-259', 'event-281', 'event-281-battle', 'eternal-forest-bounds-2-ab6dcdea', 'event-282'),
  battle('quest-263', 'event-284', 'event-284-battle', 'eternal-forest-bounds-3-422e3aba', 'event-285'),
  battle('quest-270', 'event-293', 'event-293-battle', 'snowfield-east-crossroad-45fcbc15', 'event-296', { doneFlag: 'story:battle:q270:done', convergeEvent: 'event-299' }),
  battle('quest-271', 'event-294', 'event-294-battle', 'snowfield-north-crossroad-1ebeeab2', 'event-297', { doneFlag: 'story:battle:q271:done', convergeEvent: 'event-299' }),
  battle('quest-272', 'event-295', 'event-295-battle', 'snowfield-west-crossroad-c7b20634', 'event-298', { doneFlag: 'story:battle:q272:done', convergeEvent: 'event-299' }),
  battle('quest-291', 'event-330', 'event-330-battle', 'hall-of-afterlife-0780bd4c', 'event-331'),
  battle('quest-296', 'event-335', 'event-335-battle', 'snowfield-cliffs-caf97633', 'event-336'),
  battle('quest-297', 'event-336', 'event-336-battle', 'snowfield-cliffs-caf97633'),
  battle('quest-308', 'event-352', 'event-352-battle', 'royal-burial-chamber-3-3572199d', 'event-353'),
  battle('quest-310', 'event-356', 'event-356-battle', 'room-of-regression-e6dc8769', 'event-357'),
  battle('quest-332', 'event-381', 'event-381-battle', 'mayor-s-house-basement-3-b330d29e', 'event-382'),
  battle('quest-338', 'event-386', 'event-386-battle', 'sealed-dungeon-3-3-11ff2101', 'event-387'),
  battle('quest-341', 'event-392', 'event-392-battle', 'sealed-room-east-eeb848fc', 'event-396', { doneFlag: 'story:battle:q341:done', convergeEvent: 'event-400' }),
  battle('quest-342', 'event-393', 'event-393-battle', 'sealed-room-south-52aee6b4', 'event-397', { doneFlag: 'story:battle:q342:done', convergeEvent: 'event-400' }),
  battle('quest-343', 'event-394', 'event-394-battle', 'sealed-room-west-a0be4dae', 'event-398', { doneFlag: 'story:battle:q343:done', convergeEvent: 'event-400' }),
  battle('quest-344', 'event-395', 'event-395-battle', 'sealed-room-north-83f01435', 'event-399', { doneFlag: 'story:battle:q344:done', convergeEvent: 'event-400' }),
  battle('quest-345', 'event-401', 'event-401-battle', 'final-sealed-boss-room-0a1ba3bd', 'event-402'),
  battle('quest-346', 'event-364', 'event-364-battle', 'forest-of-enlightenment-b4fad832', 'event-414'),
  battle('quest-386', 'event-459', 'event-459-battle', 'eternal-world-3-9676ac48', 'event-462', { repeat: true, doneFlag: 'story:mem1:boss-1:done' }),
  battle('quest-387', 'event-460', 'event-460-battle', 'dark-woods-3-2bda69eb', 'event-463', { repeat: true, doneFlag: 'story:mem1:boss-2:done' }),
  battle('quest-388', 'event-461', 'event-461-battle', 'goblin-s-lair-3-c47d6e5f', 'event-464', { repeat: true, doneFlag: 'story:mem1:boss-3:done' }),
  battle('quest-411', 'event-482', 'event-482-battle', 'abandoned-mines-3-219fbb39', 'event-485', { repeat: true, doneFlag: 'story:mem2:boss-1:done' }),
  battle('quest-412', 'event-483', 'event-483-battle', 'blazing-desert-3-c9bdc250', 'event-486', { repeat: true, doneFlag: 'story:mem2:boss-2:done' }),
  battle('quest-413', 'event-484', 'event-484-battle', 'lonely-plateaus-3-949e4555', 'event-487', { repeat: true, doneFlag: 'story:mem2:boss-3:done' }),
  battle('quest-430', 'event-500', 'event-500-battle', 'wrecked-castle-3-8c106224', 'event-503', { repeat: true, doneFlag: 'story:mem3:boss-1:done' }),
  battle('quest-431', 'event-501', 'event-501-battle', 'land-of-death-3-69219137', 'event-504', { repeat: true, doneFlag: 'story:mem3:boss-2:done' }),
  battle('quest-432', 'event-502', 'event-502-battle', 'spiritual-forest-3-972c267b', 'event-505', { repeat: true, doneFlag: 'story:mem3:boss-3:done' }),
  battle('quest-448', 'event-519', 'event-519-battle', 'endless-snowfield-3-7aae3af7', 'event-522', { repeat: true, doneFlag: 'story:mem4:boss-1:done' }),
  battle('quest-449', 'event-520', 'event-520-battle', 'cave-of-trials-3-e9363ac6', 'event-523', { repeat: true, doneFlag: 'story:mem4:boss-2:done' }),
  battle('quest-450', 'event-521', 'event-521-battle', 'forgotten-ruins-3-39193752', 'event-524', { repeat: true, doneFlag: 'story:mem4:boss-3:done' }),
  battle('quest-457', 'event-539', 'event-539-battle', 'kiyan-s-final-memory-layer-3-2d9382f1', 'event-540', { repeat: true }),
  battle('quest-458', 'event-541', 'event-541-battle', 'kiyan-s-final-memory-layer-4-a5a86c30', 'event-542', { repeat: true }),
];

const WORLD_KILLS_V8: readonly WorldKillMigrationV8[] = [
  {
    kind: 'world-kill', quest: 'quest-217', enemyId: 'enemy-oogle-guardsman-1',
    map: 'oogle-habitat-3-85b56ac1', startEvent: 'event-251', victoryEvent: 'event-252',
    enemyPlacementId: 'story-located-enemy-oogle-guardsman-1', doneFlag: 'story:battle:q217:done',
  },
  {
    kind: 'world-kill', quest: 'quest-326', enemyId: 'enemy-elf-seal-protector-1',
    map: 'sealed-dungeon-1-3-3275afd4', startEvent: 'event-373', victoryEvent: 'event-374',
    enemyPlacementId: 'story-located-enemy-elf-seal-protector-1', hideEnemyAfterVictory: true,
  },
];

const CONFIRM_GATES_V8: readonly ConfirmGateMigrationV8[] = [
  { kind: 'confirm-gate', quest: 'quest-164', flag: 'story:gate:q164', gateEvent: 'event-186', map: 'training-dungeon-one', near: 'story-lehman-90989efd', nearCharacterId: 'npc-59' },
  { kind: 'confirm-gate', quest: 'quest-165', flag: 'story:gate:q165', gateEvent: 'event-189', map: 'leap-gate-district-1da2f793', near: 'leap-gate-253891b2', nearCharacterId: 'npc-111' },
  { kind: 'confirm-gate', quest: 'quest-166', flag: 'story:gate:q166', gateEvent: 'event-192', map: 'noxious-sanctum-hall-94557645', near: 'chapel-s-steel-door-257', nearCharacterId: 'npc-257' },
  { kind: 'confirm-gate', quest: 'quest-167', flag: 'story:gate:q167', gateEvent: 'event-195', map: 'south-pendrik-6312caf9', near: 'boulder-blocking-the-cave-fc43f63b', nearCharacterId: 'npc-601' },
  { kind: 'confirm-gate', quest: 'quest-220', flag: 'story:gate:q220', gateEvent: 'event-259', map: 'rinoen-safehouse-109e5fcb', near: 'shinty', nearCharacterId: 'npc-56' },
  { kind: 'confirm-gate', quest: 'quest-283', flag: 'story:gate:q283', gateEvent: 'event-319', map: 'cure-room-f01a2e90', near: 'story-healer-0ea2b701', nearCharacterId: 'npc-455' },
  { kind: 'confirm-gate', quest: 'quest-371', flag: 'story:gate:q371', gateEvent: 'event-443', map: 'eternal-forest-bounds-3-422e3aba', near: 'enchanted-stone-418e8345', nearCharacterId: 'npc-409' },
  { kind: 'confirm-gate', quest: 'quest-415', flag: 'story:gate:q415', gateEvent: 'event-389', map: 'forest-graveyard-5c61d015', near: 'gravestone-3635b2b6', nearCharacterId: 'npc-116' },
];

const prop = (
  kind: 'near-prop' | 'near-talk', quest: string, activatorEvent: string, eventId: string,
  map: string, near: string, nearCharacterId: string, x: number, y: number,
  extra: Omit<NearPropMigrationV8, 'kind' | 'quest' | 'activatorEvent' | 'eventId' | 'map' | 'near' | 'nearCharacterId' | 'spot'> = {},
): NearPropMigrationV8 => ({
  kind, quest, activatorEvent, eventId, map, near, nearCharacterId,
  spot: { map, x, y, source: 'native-placement' }, ...extra,
});

const NEAR_PROPS_AND_TALKS_V8: readonly NearPropMigrationV8[] = [
  prop('near-prop', 'quest-50', 'event-62', 'event-63', 'mine-undergrounds-b1-2a701c06', 'barricade-a63be1c1', 'npc-341', 56, 376, {
    itemRequirement: { item: 'west-mine-key', quantity: 1 }, reward: { experience: 500 },
  }),
  prop('near-prop', 'quest-61', 'event-72', 'event-80', 'east-kamuran-b52d2b0e', 'barricade-221', 'npc-221', 312, 296, { allowWaitingActivator: true }),
  prop('near-prop', 'quest-62', 'event-80', 'event-81', 'east-kamuran-b52d2b0e', 'bundle-of-straw-at-the-storage-3be2dd3c', 'npc-350', 520, 136),
  prop('near-talk', 'quest-153', 'event-44', 'event-45', 'leap-gate-district-1da2f793', 'story-lehman-7f389159', 'npc-246', 184, 248),
  prop('near-prop', 'quest-154', 'event-84', 'event-187', 'leap-gate-district-1da2f793', 'leap-gate-253891b2', 'npc-111', 264, 104, { reward: { experience: 876 } }),
  prop('near-talk', 'quest-203', 'event-234', 'event-235', 'ronarck-cliffs-4f1b6c32', 'story-fainted-arnen-soldier-9c962b05', 'npc-426', 296, 72),
  prop('near-prop', 'quest-252', 'event-312', 'event-313', 'purification-cave-3-f9fbfeae', 'well-dc439825', 'npc-137', 184, 104),
  prop('near-talk', 'quest-293', 'event-332', 'event-333', 'east-room-of-afterlife-1a5eb722', 'wrecked-guardian-846f6da3', 'npc-495', 504, 328, { inlineCompleteScript: 'complete:quest-293' }),
  prop('near-prop', 'quest-381', 'event-2', 'event-13', 'shadow-forest-east', 'barricade-a1eb664e', 'npc-120', 312, 152),
  prop('near-talk', 'quest-414', 'event-256', 'event-257', 'rinoen-safehouse-109e5fcb', 'shinty', 'npc-56', 200, 120),
  prop('near-prop', 'quest-460', 'event-549', 'event-550', 'land-of-exile-6-d87a215d', 'closed-door-f859a8ad', 'npc-602', 72, 88, { itemRequirement: { item: 'key', quantity: 1, dropRuleId: 'exile-door-1-key' } }),
  prop('near-prop', 'quest-461', 'event-549', 'event-551', 'land-of-exile-6-d87a215d', 'closed-door-1ce9564b', 'npc-613', 264, 88, { itemRequirement: { item: 'key-2', quantity: 1, dropRuleId: 'exile-door-2-key' } }),
  prop('near-prop', 'quest-462', 'event-549', 'event-552', 'land-of-exile-6-d87a215d', 'closed-door-e7764435', 'npc-614', 456, 88, { itemRequirement: { item: 'key-3', quantity: 1, dropRuleId: 'exile-door-3-key' } }),
  prop('near-prop', 'quest-463', 'event-553', 'event-554', 'land-of-exile-7-78b5df46', 'unidentified-switch-1af7ecfc', 'npc-615', 120, 152),
  prop('near-prop', 'quest-464', 'event-553', 'event-555', 'land-of-exile-7-78b5df46', 'unidentified-switch-40f96743', 'npc-616', 184, 120),
  prop('near-prop', 'quest-465', 'event-553', 'event-556', 'land-of-exile-7-78b5df46', 'unidentified-switch-f3ba53ae', 'npc-617', 248, 152),
  prop('near-prop', 'quest-466', 'event-145', 'event-193', 'south-pendrik-6312caf9', 'boulder-blocking-the-cave-fc43f63b', 'npc-601', 488, 72),
  prop('near-prop', 'quest-467', 'event-215', 'event-247', 'blackhoods-hideout-86afa206', 'barricade-a1eb664e', 'npc-120', 440, 376),
  prop('near-prop', 'quest-468', 'event-247', 'event-216', 'blackhoods-storage-0bf7e1a1', 'supplies-46445ec0', 'npc-392', 488, 136),
  prop('near-prop', 'quest-474', 'event-561', 'event-276', 'drow-s-soul-district-1-0a15bce1', 'barricade-a1eb664e', 'npc-120', 440, 88),
  prop('near-prop', 'quest-481', 'event-280', 'event-281', 'eternal-forest-bounds-2-ab6dcdea', 'enchanted-stone-3509eb9a', 'npc-408', 232, 216),
];

export const BANDIT_SWITCHES_MIGRATION_V8: BanditSwitchesMigrationV8 = {
  kind: 'bandit-switches',
  quest: 'quest-150',
  activatorEvent: 'event-123',
  doorEvent: 'event-124',
  map: 'redhoods-hideout-basement-6ad1e625',
  doorNear: 'bandit-door-295',
  doorNearCharacterId: 'npc-295',
  doorSpot: { map: 'redhoods-hideout-basement-6ad1e625', x: 280, y: 72, source: 'native-placement' },
  ownerQuest: 'quest-78',
  switches: [
    { goalId: 'objective', eventId: 'event-bandit-switch-1', flag: 'story:bandit-switch-1', near: 'switch-81c1a471', nearCharacterId: 'npc-297', x: 104, y: 488, stageX: 104, stageY: 504 },
    { goalId: 'objective-1', eventId: 'event-bandit-switch-2', flag: 'story:bandit-switch-2', near: 'switch-697e2a44', nearCharacterId: 'npc-298', x: 488, y: 488, stageX: 488, stageY: 504 },
    { goalId: 'objective-2', eventId: 'event-bandit-switch-3', flag: 'story:bandit-switch-3', near: 'switch-2bef1b1d', nearCharacterId: 'npc-299', x: 120, y: 216, stageX: 120, stageY: 232 },
    { goalId: 'objective-3', eventId: 'event-bandit-switch-4', flag: 'story:bandit-switch-4', near: 'switch-13827c9a', nearCharacterId: 'npc-300', x: 488, y: 216, stageX: 488, stageY: 232 },
  ],
};

export const WELL_DRAW_MIGRATION_V8: WellDrawMigrationV8 = {
  kind: 'well-draw',
  quest: 'quest-198',
  activatorEvent: 'event-229',
  newEventId: 'event-quest-198-well',
  map: 'takal-woods-51810b26',
  near: 'well-dc439825',
  nearCharacterId: 'npc-137',
  spot: { map: 'takal-woods-51810b26', x: 616, y: 328, source: 'native-placement' },
  stageX: 616,
  stageY: 344,
  ownerQuest: 'quest-197',
  inlineCompleteScript: 'complete:quest-198',
  reward: { experience: 2134, item: 'pure-water', quantity: 1 },
};

const MONOTONIC_STATES_V8: readonly MonotonicStateMigrationV8[] = [
  { kind: 'monotonic-state', quest: 'quest-81', doneFlag: 'story:state:ben-negotiation-done', startEvent: 'event-137' },
  { kind: 'monotonic-state', quest: 'quest-180', doneFlag: 'story:state:ch1-barricade-cleared' },
  { kind: 'monotonic-state', quest: 'quest-367', doneFlag: 'story:state:mayor-riddle-1', startEvent: 'event-380', convergeEvent: 'event-430' },
  { kind: 'monotonic-state', quest: 'quest-368', doneFlag: 'story:state:mayor-riddle-2', startEvent: 'event-380', convergeEvent: 'event-430' },
  { kind: 'monotonic-state', quest: 'quest-369', doneFlag: 'story:state:mayor-riddle-3', startEvent: 'event-380', convergeEvent: 'event-430' },
  { kind: 'monotonic-state', quest: 'quest-370', doneFlag: 'story:state:mayor-riddle-4', startEvent: 'event-380', convergeEvent: 'event-430' },
  { kind: 'monotonic-state', quest: 'quest-484', doneFlag: 'story:state:house-riddle-1', startEvent: 'event-591', convergeEvent: 'event-577' },
  { kind: 'monotonic-state', quest: 'quest-485', doneFlag: 'story:state:house-riddle-2', startEvent: 'event-591', convergeEvent: 'event-577' },
  { kind: 'monotonic-state', quest: 'quest-486', doneFlag: 'story:state:house-riddle-3', startEvent: 'event-591', convergeEvent: 'event-577' },
  { kind: 'monotonic-state', quest: 'quest-487', doneFlag: 'story:state:house-riddle-4', startEvent: 'event-591', convergeEvent: 'event-577' },
];

const win = (
  quest: string, flag: string, polarity: ActiveWindowStateMigrationV8['polarity'] = 'active-is-true',
): ActiveWindowStateMigrationV8 => ({ kind: 'active-window-state', quest, flag, polarity });

const ACTIVE_WINDOW_STATES_V8: readonly ActiveWindowStateMigrationV8[] = [
  win('quest-145', 'story:state:ch6a-shadow-hall-exit'),
  win('quest-151', 'story:state:goblin-lair-switch-pending'),
  win('quest-382', 'story:state:hanun-forest-blocked'),
  win('quest-383', 'story:state:hanun-forest-breach'),
  win('quest-384', 'story:state:oogle-boulder-blocked'),
  win('quest-472', 'story:mem:door-unlocked'),
  win('quest-473', 'story:state:deponin-checkpoint-blocked'),
  win('quest-385', 'story:mem1:altar-open'),
  win('quest-399', 'story:mem1:report-1', 'completed-is-true'),
  win('quest-400', 'story:mem1:report-2', 'completed-is-true'),
  win('quest-401', 'story:mem1:report-3', 'completed-is-true'),
  win('quest-402', 'story:mem1:idle'),
  win('quest-403', 'story:mem1:active'),
  win('quest-404', 'story:mem2:report-1', 'completed-is-true'),
  win('quest-405', 'story:mem2:report-2', 'completed-is-true'),
  win('quest-406', 'story:mem2:report-3', 'completed-is-true'),
  win('quest-407', 'story:mem2:idle'),
  win('quest-408', 'story:mem2:active'),
  win('quest-409', 'story:mem2:altar-open'),
  win('quest-410', 'story:mem3:active'),
  win('quest-425', 'story:mem3:report-1', 'completed-is-true'),
  win('quest-426', 'story:mem3:report-2', 'completed-is-true'),
  win('quest-427', 'story:mem3:report-3', 'completed-is-true'),
  win('quest-428', 'story:mem3:idle'),
  win('quest-429', 'story:mem3:altar-open'),
  win('quest-442', 'story:mem4:report-1', 'completed-is-true'),
  win('quest-443', 'story:mem4:report-2', 'completed-is-true'),
  win('quest-444', 'story:mem4:report-3', 'completed-is-true'),
  win('quest-445', 'story:mem4:idle'),
  win('quest-446', 'story:mem4:active'),
  win('quest-447', 'story:mem4:altar-open'),
  win('quest-452', 'story:mem5:idle'),
  win('quest-454', 'story:mem5:darius-pending'),
  win('quest-455', 'story:mem5:portia-pending'),
  win('quest-456', 'story:mem5:darkgod-pending'),
  win('quest-459', 'story:mem5:active'),
];

const DEAD_STATES_V8: readonly DeadStateMigrationV8[] = [
  { kind: 'dead-state', quest: 'quest-389' },
];

/** 全部 135 个退役日志外任务的完整声明表。 */
export const OFF_JOURNAL_MIGRATIONS_V8: readonly OffJournalQuestMigrationV8[] = [
  ...ENCOUNTER_BATTLES_V8,
  ...WORLD_KILLS_V8,
  ...CONFIRM_GATES_V8,
  ...NEAR_PROPS_AND_TALKS_V8,
  BANDIT_SWITCHES_MIGRATION_V8,
  WELL_DRAW_MIGRATION_V8,
  ...MONOTONIC_STATES_V8,
  ...ACTIVE_WINDOW_STATES_V8,
  ...DEAD_STATES_V8,
];

export const RETIRED_OFF_JOURNAL_BY_ID_V8: ReadonlyMap<string, OffJournalQuestMigrationV8> = new Map(
  OFF_JOURNAL_MIGRATIONS_V8.map(entry => [entry.quest, entry]),
);

export const RETIRED_OFF_JOURNAL_QUEST_IDS_V8: ReadonlySet<string> = new Set(
  OFF_JOURNAL_MIGRATIONS_V8.map(entry => entry.quest),
);

function buildEventOwnershipMap(): ReadonlyMap<string, EventOwnershipOverrideV8> {
  const map = new Map<string, EventOwnershipOverrideV8>();
  const assignQuest = (questId: string, eventIds: readonly string[]): void => {
    for (const id of eventIds) map.set(id, { storyQuestIds: [questId] });
  };
  const assignWorld = (eventIds: readonly string[]): void => {
    for (const id of eventIds) map.set(id, { storyRole: 'world' });
  };

  assignQuest('cardinal-summons', ['event-0', 'event-204', 'event-205']);
  assignQuest('grafton-mission', ['event-2', 'event-4', 'event-13', 'event-14']);
  assignQuest('quest-12', ['event-185', 'event-186']);
  assignQuest('quest-41', ['event-55']);
  assignQuest('quest-24', ['event-21']);
  assignQuest('quest-30', ['event-27']);
  assignQuest('quest-35', ['event-35', 'event-36', 'event-40']);
  assignQuest('quest-152', ['event-43']);
  assignQuest('quest-48', ['event-63']);
  assignQuest('quest-59', ['event-80']);
  assignQuest('quest-60', ['event-86', 'event-87', 'event-187', 'event-188', 'event-189']);
  assignQuest('quest-125', ['event-115']);
  assignQuest('quest-128', ['event-191', 'event-192']);
  assignQuest('quest-78', ['event-124', 'event-bandit-switch-1', 'event-bandit-switch-2', 'event-bandit-switch-3', 'event-bandit-switch-4']);
  assignQuest('quest-79', ['event-139', 'event-146']);
  assignQuest('quest-91', ['event-147', 'event-193', 'event-194', 'event-195']);
  assignQuest('quest-107', ['event-449']);
  assignQuest('quest-136', ['event-450']);
  assignQuest('quest-140', ['event-172']);
  assignQuest('quest-143', ['event-175', 'event-177']);
  assignQuest('quest-197', ['event-quest-198-well']);
  assignQuest('quest-201', ['event-234']);
  assignQuest('quest-205', ['event-238']);
  assignQuest('quest-210', ['event-247']);
  assignQuest('quest-213', ['event-262']);
  assignQuest('quest-216', ['event-248', 'event-251', 'event-252', 'event-253', 'event-254', 'event-255']);
  assignQuest('quest-219', ['event-257', 'event-258', 'event-259', 'event-260', 'event-261', 'event-267']);
  assignQuest('quest-258', ['event-281']);
  assignQuest('quest-262', ['event-284', 'event-443']);
  assignQuest('quest-269', ['event-296', 'event-297', 'event-298']);
  assignQuest('quest-253', ['event-318', 'event-319']);
  assignQuest('quest-276', ['event-336']);
  assignQuest('quest-295', ['event-353']);
  assignQuest('quest-315', ['event-414']);
  assignQuest('quest-331', [
    'event-426', 'event-427', 'event-428', 'event-429', 'event-430', 'event-431', 'event-432',
    'event-433', 'event-434', 'event-435', 'event-436', 'event-437', 'event-438', 'event-439',
    'event-440', 'event-441', 'event-442',
  ]);
  assignQuest('quest-336', [
    'event-573', 'event-574', 'event-575', 'event-576', 'event-577', 'event-578', 'event-579',
    'event-580', 'event-581', 'event-582', 'event-583', 'event-584', 'event-585', 'event-586',
    'event-587', 'event-588', 'event-589',
  ]);
  assignQuest('quest-339', ['event-389']);
  assignQuest('quest-340', ['event-396', 'event-397', 'event-398', 'event-399', 'event-400', 'event-401']);

  assignWorld([
    'event-445', 'event-456', 'event-458', 'event-462', 'event-463', 'event-464',
    'event-472', 'event-474', 'event-478', 'event-479', 'event-480', 'event-481',
    'event-485', 'event-486', 'event-487', 'event-488', 'event-489',
    'event-497', 'event-499', 'event-503', 'event-504', 'event-505', 'event-506', 'event-507', 'event-508',
    'event-516', 'event-517', 'event-518', 'event-522', 'event-523', 'event-524', 'event-525', 'event-526', 'event-527',
    'event-528', 'event-529', 'event-530', 'event-531', 'event-532', 'event-533', 'event-534', 'event-535', 'event-536',
    'event-538', 'event-539', 'event-540', 'event-541', 'event-542', 'event-543', 'event-544', 'event-545', 'event-546',
    'event-549', 'event-550', 'event-551', 'event-552', 'event-553', 'event-554', 'event-555', 'event-556',
    'event-560', 'event-564', 'event-565', 'event-566', 'event-567', 'event-568', 'event-569', 'event-570', 'event-571', 'event-572',
  ]);

  return map;
}

/** 退役日志外任务后失去直接任务引用的事件（含 5 个新增机关/取水事件）的归属表。 */
export const OFF_JOURNAL_EVENT_OWNERSHIP_V8: ReadonlyMap<string, EventOwnershipOverrideV8> = buildEventOwnershipMap();

/**
 * 把 v7 存档中单条已退役日志外任务的状态翻译为 v8 需要的世界标记、已完成事件与已获胜遭遇。
 * 供 `saveMigrationV7ToV8` 逐条归并，不直接修改存档对象。
 */
export function collectV7ToV8QuestEffects(
  questId: string,
  status: string,
  goals?: Readonly<Record<string, number>>,
): V7ToV8SaveEffects {
  const rule = RETIRED_OFF_JOURNAL_BY_ID_V8.get(questId);
  const setFlags: string[] = [];
  const completedEvents: string[] = [];
  const wonEncounters: { readonly definitionId: string; readonly map: string }[] = [];
  const pendingBattleOccurrences: V7ToV8PendingBattleOccurrence[] = [];
  if (!rule) return { setFlags, completedEvents, wonEncounters, pendingBattleOccurrences };

  const isRunning = status === 'active' || status === 'ready';
  switch (rule.kind) {
    case 'encounter-battle':
      if (status === 'completed') {
        if (rule.doneFlag) setFlags.push(rule.doneFlag);
        if (rule.victoryEvent && !rule.repeat) completedEvents.push(rule.victoryEvent);
      } else if (status === 'ready' && rule.victoryEvent) {
        wonEncounters.push({ definitionId: rule.encounterId, map: rule.map });
        if (!rule.nearDelivery) {
          pendingBattleOccurrences.push({ key: rule.encounterId, eventId: rule.victoryEvent, encounterId: rule.encounterId });
        }
      }
      break;
    case 'world-kill':
      if (status === 'completed') {
        if (rule.doneFlag) setFlags.push(rule.doneFlag);
        completedEvents.push(rule.victoryEvent);
      } else if (status === 'ready') {
        completedEvents.push(rule.startEvent);
        pendingBattleOccurrences.push({ key: `defeat:${rule.enemyId}`, eventId: rule.victoryEvent, map: rule.map });
      } else if (status === 'active') {
        completedEvents.push(rule.startEvent);
      }
      break;
    case 'confirm-gate':
      if (isRunning) setFlags.push(rule.flag);
      break;
    case 'near-prop':
    case 'near-talk':
      if (status === 'completed') completedEvents.push(rule.eventId);
      else if (isRunning && !rule.allowWaitingActivator) completedEvents.push(rule.activatorEvent);
      break;
    case 'bandit-switches':
      if (status === 'completed') {
        completedEvents.push(rule.doorEvent);
        for (const sw of rule.switches) { setFlags.push(sw.flag); completedEvents.push(sw.eventId); }
      } else if (status === 'ready') {
        completedEvents.push(rule.activatorEvent);
        for (const sw of rule.switches) { setFlags.push(sw.flag); completedEvents.push(sw.eventId); }
      } else if (status === 'active') {
        completedEvents.push(rule.activatorEvent);
        for (const sw of rule.switches) {
          if ((goals?.[sw.goalId] ?? 0) >= 1) { setFlags.push(sw.flag); completedEvents.push(sw.eventId); }
        }
      }
      break;
    case 'well-draw':
      if (status === 'completed') completedEvents.push(rule.newEventId);
      else if (isRunning) completedEvents.push(rule.activatorEvent);
      break;
    case 'monotonic-state':
      if (status === 'completed') setFlags.push(rule.doneFlag);
      else if (isRunning && rule.startEvent) completedEvents.push(rule.startEvent);
      break;
    case 'active-window-state':
      if (rule.polarity === 'active-is-true' && isRunning) setFlags.push(rule.flag);
      else if (rule.polarity === 'completed-is-true' && status === 'completed') setFlags.push(rule.flag);
      break;
    case 'dead-state':
      break;
  }
  return { setFlags, completedEvents, wonEncounters, pendingBattleOccurrences };
}
