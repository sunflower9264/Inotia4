/**
 * GM 动作层（面板、`globalThis.gm` 与无头测试共用）。
 * 硬约束：严禁依赖 Phaser 或 UI 模块；除编程错误外统一返回 `{ok, reason}`。
 */
import type { Campaign, CampaignQuest } from '../domain/campaign.ts';
import type { Session, SessionState } from '../domain/session.ts';
import type { StoryDirector } from '../domain/story-director.ts';
import type { TravelDestination } from '../domain/content.ts';
import type { ItemCategory } from '../domain/story-interface.ts';
import { buildQuestCatalog, projectQuestCatalog, type QuestCatalogGroup } from './quest-catalog.ts';
import { planQuestStart, type QuestStartMode, type QuestStartPlan } from './quest-jump.ts';
import { advanceStoryHeadless, type HeadlessStoryContent, type HeadlessStoryResult } from './story-headless.ts';
import { organizedDebugInventory } from '../domain/inventory.ts';
import { completeCurrentQuestAction } from './gm-quest-completion.ts';
import { buildStatusDigest, sendStatusReport } from '../application/status-report.ts';

interface GmResult { ok: boolean; reason?: string }

/** 跳转前快照；world/checkpoint 的字段由装配方解释，动作层不依赖 application。 */
export interface GmStoryJumpSnapshot {
  session: SessionState;
  world: unknown;
  checkpoint?: unknown;
}

/** 场景侧提供的剧情跳转能力；动作层只负责流程和状态，不碰 Phaser。 */
export interface GmStoryJumpPort {
  ready(): boolean;
  capture(): GmStoryJumpSnapshot;
  /** 挡住设置阶段的自动触发，并标记跳转事务进行中（暂停自动存档）。 */
  begin(): void;
  /** 把无头推进出的存档安装回正式会话，并让正式导演恢复运行态；不切图。 */
  applyState(state: SessionState): void;
  /** 只把正式场景投影到目标地图，不再写 travel 命令，避免重复 bump mapVisit 与清掉 visit 作用域实体。 */
  project(destination: TravelDestination): Promise<void>;
  closeMenu(): void;
  restore(snapshot: GmStoryJumpSnapshot): Promise<void>;
  /** 交接后把当前现场记为新的回滚检查点。 */
  checkpoint?(): void;
  /** 结束跳转事务，恢复自动存档与触发。 */
  finish(): void;
  dispose(): void;
}

/** 无头推进需要的内容装配端口；由装配方按目标任务链加载地图，动作层不直接读内容文件。 */
export interface GmStoryHeadlessPort {
  content(questId: string): Promise<HeadlessStoryContent>;
}

interface GmRescueResult extends GmResult { from?: unknown; to?: unknown; moved?: boolean }

export type GmItemFilter = 'all' | ItemCategory;

/** 人物页一行：面板只显示，不自己推算角色数值。 */
export interface GmCharacterState {
  id: string;
  name: string;
  level: number;
  experience: number;
  nextLevelExperience: number;
  health: number;
  maxHealth: number;
  mana: number;
  maxMana: number;
  alive: boolean;
  invincible: boolean;
  infiniteMana: boolean;
  oneHitKill: boolean;
  noCooldown: boolean;
}

/** 道具页一格：只列出能真正进背包的物品。 */
export interface GmItemEntry {
  id: string;
  name: string;
  category: ItemCategory;
  icon: string;
  stackable: boolean;
  level: number;
  owned: number;
}

interface GmLevelResult extends GmResult { level?: number; gained?: number }
interface GmSkillResult extends GmResult { learned?: number; maxed?: number }
interface GmGiveResult extends GmResult { item?: string; name?: string; requested?: number; total?: number }
interface GmMoneyResult extends GmResult { money?: number }

/**
 * 战斗侧能力。headless 没有场景时不注入，相关动作如实返回失败，
 * 不假装成功——agent 与面板看到的是同一份结论。
 */
export interface GmCombatPort {
  setInvincible(actorId: string, enabled: boolean): GmResult;
  isInvincible(actorId: string): boolean;
  setInfiniteMana(actorId: string, enabled: boolean): GmResult;
  isInfiniteMana(actorId: string): boolean;
  setOneHitKill(actorId: string, enabled: boolean): GmResult;
  isOneHitKill(actorId: string): boolean;
  /** 把倒下角色救回来并做表现收尾；没有战斗场景时省略。 */
  revive?(actorId: string): GmResult;
}

interface GmActionLogEntry {
  at: string;
  call: string;
  args: readonly unknown[];
  ok: boolean;
  reason?: string;
}

interface GmPorts {
  session: Session;
  campaign: Campaign;
  director?: StoryDirector;
  /** 运行态（模式、锁、就绪…）由装配方提供——动作层不依赖 UI，也不该知道 app 的存在。 */
  status?: () => Record<string, unknown>;
  /** 把当前操控者从墙里/障碍里搬到最近可站点；由装配方注入，动作层不碰 Phaser。 */
  rescue?: () => GmRescueResult;
  /** 无敌、复活这些要落到战斗场景的能力；headless 省略。 */
  combat?: GmCombatPort;
  /** 上报通道。默认走既有的报错收集端点；测试与 Node 里替换掉。 */
  report?: (payload: unknown) => Promise<boolean>;
  setNoclip?: (enabled: boolean) => GmResult;
  isNoclip?: () => boolean;
  setSpeedMultiplier?: (multiplier: number) => GmResult;
  getSpeedMultiplier?: () => number;
  /** 菜单显示对象的诊断快照；正式 UI 场景提供，headless 省略。 */
  ui?: () => unknown;
  /** 剧情跳转的场景侧能力；headless/纯 Node 测试可以省略。 */
  storyJump?: GmStoryJumpPort;
  /** 剧情跳转的无头内容装配；缺少时跳转明确失败，不回退到旧静态写档。 */
  storyHeadless?: GmStoryHeadlessPort;
  /** 跳转交接后补一次自动存档请求；装配方接现有的 AutoSaver。 */
  requestAutoSave?: () => void;
}

const LOG_LIMIT = 40;
const MAX_GM_ITEM_QUANTITY = 999;
const MAX_GM_MONEY_GAIN = 100_000_000;
const GM_LEVEL_UP_SKILL_POINTS = 10;

export interface GmStatusDigest extends Record<string, unknown> {
  at: string;
  runtime: Record<string, unknown>;
  location: (TravelDestination & { visit: number }) | null;
  player: { classId: string | null; level?: number; health?: number; maxHealth?: number; mana?: number; maxMana?: number };
  party: {
    controlled: string;
    active: readonly string[];
    members: { id: string; level?: number; health?: number; maxHealth?: number; mana?: number; maxMana?: number; alive: boolean }[];
  } | null;
  money: number;
  quests: { counts: Record<string, number>; active: { id: string; title: string }[]; ready: { id: string; title: string }[]; current?: string };
  world: {
    flags: string[];
    choices: [string, string][];
    entities: { id: string; map: string; actor: string; x: number; y: number }[];
    encounters: { id: string; map: string; status: string }[];
  };
  story: {
    completedEvents: number;
    lastCompleted: string[];
    pendingOccurrences: number;
    runs: { id: string; event?: string; script: string; node: string; source?: string; status: string; waiting?: string }[];
    busy: boolean;
  };
  ui: unknown;
  gm?: { actions: readonly GmActionLogEntry[] };
}

export interface GmActions {
  digest(): GmStatusDigest;
  rescue(): GmRescueResult;
  characters(): readonly GmCharacterState[];
  levelUp(id: string): GmLevelResult;
  maxSkills(id: string): GmSkillResult;
  restoreHealth(id: string): GmResult;
  restoreMana(id: string): GmResult;
  recoverParty(): GmResult;
  setInvincible(id: string, enabled: boolean): GmResult;
  setInfiniteMana(id: string, enabled: boolean): GmResult;
  setOneHitKill(id: string, enabled: boolean): GmResult;
  setNoCooldown(id: string, enabled: boolean): GmResult;
  setTenSkillPointsPerLevel(enabled: boolean): GmResult;
  isTenSkillPointsPerLevel(): boolean;
  items(filter?: GmItemFilter): readonly GmItemEntry[];
  giveItem(item: string, quantity?: number): GmGiveResult;
  gainMoney(amount: number): GmMoneyResult;
  money(): number;
  dispose(): void;
  completeCurrentQuest(questId?: string): Promise<GmResult>;
  questCatalog(): QuestCatalogGroup[];
  previewQuestDebug(questId: string, mode?: QuestStartMode): GmResult & { plan?: QuestStartPlan };
  startStoryJump(target: string | QuestStartPlan, mode?: QuestStartMode): Promise<GmResult & { plan?: QuestStartPlan }>;
  setNoclip(enabled: boolean): GmResult;
  isNoclip(): boolean;
  setDoubleSpeed(enabled: boolean): GmResult;
  isDoubleSpeed(): boolean;
  actions(): readonly GmActionLogEntry[];
  report(): Promise<GmResult>;
}

interface GmActionContext {
  readonly ports: GmPorts;
  readonly session: Session;
  readonly campaign: Campaign;
  readonly director?: StoryDirector;
  readonly log: GmActionLogEntry[];
  /** 剧情跳转/完成任务进行中；同步动作入口据此拒绝会改实时会话的请求。 */
  readonly storyBusy: { active: boolean };
  readonly isDisposed: () => boolean;
  readonly record: (call: string, args: readonly unknown[], result: GmResult) => void;
  readonly run: <T extends GmResult>(call: string, args: readonly unknown[], work: () => T) => T;
  readonly runAsync: <T extends GmResult>(call: string, args: readonly unknown[], work: () => Promise<T>) => Promise<T>;
}

const memberOf = (session: Session, id: string) => id === 'player' ? session.hero : session.party?.get(id);
const activeIds = (session: Session): readonly string[] => session.party?.activeIds ?? (session.hero ? ['player'] : []);
const activeMember = (session: Session, id: string) => activeIds(session).includes(id) ? memberOf(session, id) : undefined;

function characterOf(ports: GmPorts, session: Session, id: string, member: NonNullable<ReturnType<typeof memberOf>>): GmCharacterState {
  const player = member.player;
  return {
    id, name: id === 'player' ? '主角' : session.party?.get(id)?.definition.name ?? id,
    level: player.level, experience: player.experience, nextLevelExperience: player.nextLevelExperience,
    health: player.health, maxHealth: player.maxHealth, mana: player.mana, maxMana: player.maxMana,
    alive: player.health > 0,
    invincible: ports.combat?.isInvincible(id) ?? false,
    infiniteMana: ports.combat?.isInfiniteMana(id) ?? false,
    oneHitKill: ports.combat?.isOneHitKill(id) ?? false,
    noCooldown: session.cooldowns.isFree(id),
  };
}

function createCharacterGmActions(ctx: GmActionContext): Pick<
  GmActions,
  'characters' | 'levelUp' | 'maxSkills' | 'restoreHealth' | 'restoreMana' | 'recoverParty'
  | 'setInvincible' | 'setInfiniteMana' | 'setOneHitKill' | 'setNoCooldown' | 'setTenSkillPointsPerLevel' | 'isTenSkillPointsPerLevel'
> {
  const { ports, session, run } = ctx;
  const combatToggle = (call: string, label: string, apply: (combat: GmCombatPort, id: string, enabled: boolean) => GmResult) =>
    (id: string, enabled: boolean) => run(call, [id, enabled], () => {
      if (!activeMember(session, id)) return { ok: false, reason: `没有上阵角色：${id}` };
      if (!ports.combat) return { ok: false, reason: `当前会话没有战斗场景，无法切换${label}` };
      return apply(ports.combat, id, enabled);
    });
  return {
    characters: () => activeIds(session).flatMap(id => {
      const member = memberOf(session, id);
      return member ? [characterOf(ports, session, id, member)] : [];
    }),
    levelUp: id => run('levelUp', [id], () => {
      const member = activeMember(session, id);
      if (!member) return { ok: false, reason: `没有上阵角色：${id}` };
      const player = member.player;
      if (player.health <= 0) return { ok: false, reason: '角色已倒下，请先回满 HP 复活' };
      if (player.nextLevelExperience <= 0) return { ok: false, reason: '已经满级' };
      const delta = player.nextLevelExperience - player.experience;
      if (delta <= 0) return { ok: false, reason: '经验数据不可用，无法计算到下一级' };
      const gained = member.addExperience(delta);
      if (gained <= 0) return { ok: false, reason: '升级未生效' };
      return { ok: true, level: member.player.level, gained };
    }),
    maxSkills: id => run('maxSkills', [id], () => {
      if (!activeMember(session, id)) return { ok: false, reason: `没有上阵角色：${id}` };
      let result: { learned: number; maxed: number };
      if (id === 'player') result = session.skills.maxAll();
      else {
        const companion = session.party?.get(id);
        if (!companion) return { ok: false, reason: `没有该角色：${id}` };
        const catalog = session.battleCatalog;
        if (!catalog) return { ok: false, reason: '当前会话没有战斗目录，无法拉满佣兵技能' };
        result = companion.skills.maxAll(catalog, companion.classId);
      }
      session.emit();
      return { ok: true, ...result };
    }),
    restoreHealth: id => run('restoreHealth', [id], () => {
      const member = activeMember(session, id);
      if (!member) return { ok: false, reason: `没有上阵角色：${id}` };
      if (member.player.health > 0) { member.setHealth(member.player.maxHealth); return { ok: true }; }
      const revive = ports.combat?.revive;
      if (!revive) return { ok: false, reason: '角色已倒下，当前会话无法完成复活' };
      return revive(id);
    }),
    restoreMana: id => run('restoreMana', [id], () => {
      const member = activeMember(session, id);
      if (!member) return { ok: false, reason: `没有上阵角色：${id}` };
      if (member.player.health <= 0) return { ok: false, reason: '角色已倒下，请先回满 HP 复活' };
      member.setMana(member.player.maxMana);
      return { ok: true };
    }),
    recoverParty: () => run('recoverParty', [], () => {
      const ids = activeIds(session);
      if (!ids.length) return { ok: false, reason: '当前会话没有角色' };
      const revive = ports.combat?.revive;
      let healed = 0, revived = 0, blocked = 0, blockedReason = '';
      for (const id of ids) {
        const member = memberOf(session, id);
        if (!member) continue;
        if (member.player.health > 0) { member.recover(); healed += 1; continue; }
        if (!revive) { blocked += 1; continue; }
        const result = revive(id);
        if (result.ok) revived += 1; else { blocked += 1; blockedReason ||= result.reason ?? ''; }
      }
      if (!healed && !revived) return { ok: false, reason: blockedReason || '没有可恢复的角色' };
      return { ok: true, ...(blocked ? { reason: `${blocked} 名倒下角色未能复活` } : {}) };
    }),
    setInvincible: combatToggle('setInvincible', '无敌', (combat, id, enabled) => combat.setInvincible(id, enabled)),
    setInfiniteMana: combatToggle('setInfiniteMana', '无限蓝', (combat, id, enabled) => combat.setInfiniteMana(id, enabled)),
    setOneHitKill: combatToggle('setOneHitKill', '一击必杀', (combat, id, enabled) => combat.setOneHitKill(id, enabled)),
    setNoCooldown: (id, enabled) => run('setNoCooldown', [id, enabled], () => {
      if (!activeMember(session, id)) return { ok: false, reason: `没有上阵角色：${id}` };
      session.cooldowns.setFree(id, enabled);
      return { ok: true };
    }),
    setTenSkillPointsPerLevel: enabled => run('setTenSkillPointsPerLevel', [enabled], () => {
      session.setLevelUpSkillPoints(enabled ? GM_LEVEL_UP_SKILL_POINTS : undefined);
      return { ok: true };
    }),
    isTenSkillPointsPerLevel: () => session.levelUpSkillPoints === GM_LEVEL_UP_SKILL_POINTS,
  };
}

function createInventoryGmActions(ctx: GmActionContext): Pick<GmActions, 'items' | 'giveItem' | 'gainMoney' | 'money'> {
  const { session, run } = ctx;
  return {
    items: (filter = 'all') => {
      const definitions = session.bag.catalog.items;
      const counts = session.bag.counts;
      const eligible = Object.entries(definitions).filter(([, definition]) =>
        !definition.pickup && !definition.equipment?.locked && (filter === 'all' || definition.category === filter));
      return organizedDebugInventory(new Map(eligible.map(([id]) => [id, 1] as const)), definitions)
        .map(([id]) => {
          const definition = definitions[id]!;
          return { id, name: definition.name, category: definition.category, icon: definition.icon,
            stackable: definition.stackable, level: definition.level, owned: counts.get(id) ?? 0 };
        });
    },
    giveItem: (item, quantity = 1) => run('giveItem', [item, quantity], () => {
      const definition = session.bag.catalog.items[item];
      if (!definition) return { ok: false, reason: `未找到物品：${item}` };
      if (definition.pickup) return { ok: false, reason: '该物品只能在地面拾取，不能直接发放' };
      if (definition.equipment?.locked) return { ok: false, reason: '剧情专属装备不能放入背包' };
      if (!Number.isSafeInteger(quantity) || quantity <= 0) return { ok: false, reason: '数量必须是正整数' };
      if (quantity > MAX_GM_ITEM_QUANTITY) return { ok: false, reason: '单次最多发放 999 个' };
      session.bag.add(item, quantity);
      session.emit();
      return { ok: true, item, name: definition.name, requested: quantity, total: session.bag.count(item) };
    }),
    gainMoney: amount => run('gainMoney', [amount], () => {
      if (!Number.isSafeInteger(amount) || amount <= 0) return { ok: false, reason: '金币数量必须是正整数' };
      if (amount > MAX_GM_MONEY_GAIN) return { ok: false, reason: '单次最多增加 100,000,000' };
      session.gainMoney(amount);
      return { ok: true, money: session.money };
    }),
    money: () => session.money,
  };
}

function settleJumpSession(ctx: GmActionContext): void {
  const { ports, session, director } = ctx;
  director?.holdTriggers();
  try {
    session.questBook.clearDebugOverrides();
    session.emit();
    ports.storyJump?.finish();
    ports.storyJump?.checkpoint?.();
    ports.requestAutoSave?.();
  } finally {
    director?.releaseTriggers();
  }
}

async function rollbackStoryJump(
  ctx: GmActionContext, before: GmStoryJumpSnapshot, plan: QuestStartPlan, reason: string,
): Promise<GmResult & { plan?: QuestStartPlan }> {
  if (ctx.isDisposed()) return { ok: false, reason: '会话已经关闭', plan };
  ctx.director?.holdTriggers();
  try {
    ctx.session.questBook.clearDebugOverrides();
    await ctx.ports.storyJump?.restore(before);
  } finally { ctx.ports.storyJump?.finish(); }
  return { ok: false, reason, plan };
}

async function rollbackHeadlessProgress(
  ctx: GmActionContext, before: GmStoryJumpSnapshot, reason: string,
): Promise<GmResult> {
  if (ctx.isDisposed()) return { ok: false, reason: '会话已经关闭' };
  ctx.director?.holdTriggers();
  try {
    ctx.session.questBook.clearDebugOverrides();
    await ctx.ports.storyJump?.restore(before);
  } finally { ctx.ports.storyJump?.finish(); }
  return { ok: false, reason };
}

function hasUnfinishedJumpRun(session: Session, director?: StoryDirector): boolean {
  return director?.runtime.snapshot().runs.some(run => {
    if (run.status !== 'waiting') return run.status === 'running';
    const encounter = run.waiting && session.storyWorld.encounter(run.waiting.encounter);
    return !run.eventId || !encounter || encounter.map === session.storyWorld.currentLocation?.map;
  }) ?? false;
}

async function performStoryJump(
  ctx: GmActionContext, target: string | QuestStartPlan, mode?: QuestStartMode,
): Promise<GmResult & { plan?: QuestStartPlan }> {
  const { ports, session, campaign, director } = ctx;
  const storyJump = ports.storyJump;
  const headless = ports.storyHeadless;
  if (!storyJump) return { ok: false, reason: '当前环境没有剧情跳转能力' };
  if (!headless) return { ok: false, reason: '当前环境没有剧情无头推进能力' };
  if (!storyJump.ready()) return { ok: false, reason: '请等待地图加载完成' };
  if (director?.busy) return { ok: false, reason: '剧情正在播放，请先结束当前剧情' };
  let plan: QuestStartPlan;
  try { plan = typeof target === 'string' ? planQuestStart(campaign, session, target, mode) : target; }
  catch (error) { return { ok: false, reason: error instanceof Error ? error.message : String(error) }; }
  if (hasUnfinishedJumpRun(session, director)) return { ok: false, reason: '当前有未结束的剧情运行，请先处理', plan };
  let before: GmStoryJumpSnapshot;
  try { before = storyJump.capture(); }
  catch (error) { return { ok: false, reason: error instanceof Error ? error.message : String(error), plan }; }
  const questId = typeof target === 'string' ? target : target.questId;
  let result: HeadlessStoryResult;
  try {
    director?.setAutomaticEventFilter(() => false);
    storyJump.begin();
    const content = await headless.content(questId);
    result = await advanceStoryHeadless({ content, state: session.captureState(), questId, stopAt: plan.mode });
    if (ctx.isDisposed()) return { ok: false, reason: '会话已经关闭', plan };
    if (!result.reached) {
      const detail = result.warnings.length ? `：${result.warnings.join('；')}` : '';
      return await rollbackStoryJump(ctx, before, plan, `「${plan.quest.title}」未到达${plan.mode}阶段${detail}`);
    }
    storyJump.applyState(result.state);
    if (result.destination) await storyJump.project(result.destination);
  } catch (error) {
    return await rollbackStoryJump(ctx, before, plan, error instanceof Error ? error.message : String(error));
  } finally {
    director?.setAutomaticEventFilter(undefined);
  }
  if (ctx.isDisposed()) return { ok: false, reason: '会话已经关闭', plan };
  storyJump.closeMenu();
  settleJumpSession(ctx);
  const warnings = [...plan.warnings, ...result.warnings].filter(Boolean);
  return { ok: true, reason: warnings.join('；') || undefined, plan };
}

/** 完成任务与剧情跳转共用同一条无头推进：从当前存档跑到 completed，只安装状态并投影世界。 */
async function performQuestCompletion(
  ctx: GmActionContext, questId: string, quest: CampaignQuest,
): Promise<GmResult> {
  const { ports, session, director } = ctx;
  const cyclesBefore = session.questBook.completedCycles(questId);
  const storyJump = ports.storyJump;
  const headless = ports.storyHeadless;
  if (!storyJump) return { ok: false, reason: '当前环境没有剧情交接能力' };
  if (!headless) return { ok: false, reason: '当前环境没有剧情无头推进能力' };
  if (director?.busy) return { ok: false, reason: '剧情正在播放，请先结束当前剧情' };
  let before: GmStoryJumpSnapshot;
  try { before = storyJump.capture(); }
  catch (error) { return { ok: false, reason: error instanceof Error ? error.message : String(error) }; }
  let result: HeadlessStoryResult;
  try {
    director?.setAutomaticEventFilter(() => false);
    storyJump.begin();
    const content = await headless.content(questId);
    result = await advanceStoryHeadless({ content, state: session.captureState(), questId, stopAt: 'completed' });
    if (ctx.isDisposed()) return { ok: false, reason: '会话已经关闭' };
    if (!result.reached) {
      const detail = result.warnings.length ? `：${result.warnings.join('；')}` : '';
      return await rollbackHeadlessProgress(ctx, before, `「${quest.title}」未能完成${detail}`);
    }
    storyJump.applyState(result.state);
    if (result.destination) await storyJump.project(result.destination);
  } catch (error) {
    return await rollbackHeadlessProgress(ctx, before, error instanceof Error ? error.message : String(error));
  } finally {
    director?.setAutomaticEventFilter(undefined);
  }
  if (ctx.isDisposed()) return { ok: false, reason: '会话已经关闭' };
  // 可重复任务或完成后被剧情重置的任务会立刻重新开放为 available；用完成周期数判断这个周期确实完成过。
  const completedThisCycle = session.status(questId) === 'completed'
    || session.questBook.completedCycles(questId) > cyclesBefore;
  if (!completedThisCycle) {
    return await rollbackHeadlessProgress(ctx, before, `「${quest.title}」未能完成，当前为 ${session.status(questId)}`);
  }
  // 正式完成弹窗：日志内任务由导演展示，日志外任务由展示驱动自行跳过。
  try { await director?.questNotice('complete', quest); }
  catch (error) { return { ok: false, reason: error instanceof Error ? error.message : String(error) }; }
  if (ctx.isDisposed()) return { ok: false, reason: '会话已经关闭' };
  settleJumpSession(ctx);
  return { ok: true, reason: result.warnings.join('；') || undefined };
}

function createQuestAndWorldGmActions(ctx: GmActionContext): Pick<
  GmActions,
  'digest' | 'rescue' | 'completeCurrentQuest' | 'questCatalog' | 'previewQuestDebug' | 'startStoryJump'
  | 'setNoclip' | 'isNoclip' | 'setDoubleSpeed' | 'isDoubleSpeed' | 'actions' | 'report'
> {
  const { ports, session, campaign, director, log, record, run, runAsync } = ctx;
  const questCatalogIndex = buildQuestCatalog(campaign);
  let questCatalogCache: { version: number; value: QuestCatalogGroup[] } | undefined;
  const storyBusy = ctx.storyBusy;
  const digest = (): GmStatusDigest =>
    buildStatusDigest({ session, campaign, director, status: ports.status, ui: ports.ui, gmActions: log }) as GmStatusDigest;
  return {
    digest,
    rescue: () => {
      let result: GmRescueResult;
      try { result = ports.rescue?.() ?? { ok: false, reason: '当前会话不支持脱困' }; }
      catch (error) { result = { ok: false, reason: error instanceof Error ? error.message : String(error) }; }
      record('rescue', [], result);
      return result;
    },
    completeCurrentQuest: (questId?: string) => {
      if (storyBusy.active) return Promise.resolve({ ok: false, reason: '剧情推进中，请稍后再试' });
      storyBusy.active = true;
      return runAsync('completeCurrentQuest', [questId], () => completeCurrentQuestAction({
        session,
        campaign,
        advance: (id, quest) => performQuestCompletion(ctx, id, quest),
      }, questId)).finally(() => { storyBusy.active = false; });
    },
    questCatalog: () => {
      const version = session.questBook.version;
      if (questCatalogCache?.version === version) return questCatalogCache.value;
      const value = projectQuestCatalog(questCatalogIndex, session.quests);
      questCatalogCache = { version, value };
      return value;
    },
    previewQuestDebug: (questId, mode) => run('previewQuestDebug', [questId, mode], (): GmResult & { plan?: QuestStartPlan } => {
      try { return { ok: true, plan: planQuestStart(campaign, session, questId, mode) }; }
      catch (error) { return { ok: false, reason: error instanceof Error ? error.message : String(error) }; }
    }),
    startStoryJump: (target, mode) => {
      if (storyBusy.active) return Promise.resolve({ ok: false, reason: '剧情推进中，请稍后再试' });
      storyBusy.active = true;
      const questId = typeof target === 'string' ? target : target.questId;
      return runAsync('startStoryJump', [questId, mode], () => performStoryJump(ctx, target, mode))
        .finally(() => { storyBusy.active = false; });
    },
    setNoclip: enabled => run('setNoclip', [enabled], () => ports.setNoclip ? ports.setNoclip(enabled) : { ok: true }),
    isNoclip: () => ports.isNoclip?.() ?? false,
    setDoubleSpeed: enabled => run('setDoubleSpeed', [enabled], () => ports.setSpeedMultiplier ? ports.setSpeedMultiplier(enabled ? 2 : 1) : { ok: true }),
    isDoubleSpeed: () => (ports.getSpeedMultiplier?.() ?? 1) > 1,
    actions: () => [...log],
    report: () => runAsync('report', [], () => sendStatusReport({ kind: 'gm-state', digest: digest(), send: ports.report })),
  };
}

export function createGmActions(ports: GmPorts): GmActions {
  const { session, director } = ports;
  const log: GmActionLogEntry[] = [];
  const storyBusy = { active: false };
  let disposed = false;

  const record = (call: string, args: readonly unknown[], result: GmResult): void => {
    log.push({ at: new Date().toISOString(), call, args, ok: result.ok, ...(result.reason ? { reason: result.reason } : {}) });
    if (log.length > LOG_LIMIT) log.splice(0, log.length - LOG_LIMIT);
  };
  const run = <T extends GmResult>(call: string, args: readonly unknown[], work: () => T): T => {
    // 无头推进期间实时会话只是旧快照的对照；任何同步写操作都会在 applyState 时被覆盖，
    // 所以统一在这里挡住，而不是依赖面板禁用按钮。
    if (storyBusy.active) {
      const result = { ok: false, reason: '剧情推进中，请稍后再试' } as T;
      record(call, args, result);
      return result;
    }
    let result: T;
    try { result = work(); }
    catch (error) { result = { ok: false, reason: error instanceof Error ? error.message : String(error) } as T; }
    record(call, args, result);
    return result;
  };
  const runAsync = async <T extends GmResult>(call: string, args: readonly unknown[], work: () => Promise<T>): Promise<T> => {
    let result: T;
    try { result = await work(); }
    catch (error) { result = { ok: false, reason: error instanceof Error ? error.message : String(error) } as T; }
    record(call, args, result);
    return result;
  };

  const ctx: GmActionContext = {
    ports, session, campaign: ports.campaign, director, log, storyBusy,
    isDisposed: () => disposed, record, run, runAsync,
  };

  return {
    ...createCharacterGmActions(ctx),
    ...createInventoryGmActions(ctx),
    ...createQuestAndWorldGmActions(ctx),
    dispose: () => {
      disposed = true;
      session.questBook.clearDebugOverrides();
      director?.setAutomaticEventFilter(undefined);
      ports.storyJump?.dispose();
      log.length = 0;
    },
  };
}
