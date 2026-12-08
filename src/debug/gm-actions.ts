/**
 * GM 动作层（面板、`globalThis.gm` 与无头测试共用）。
 * 硬约束：严禁依赖 Phaser 或 UI 模块；除编程错误外统一返回 `{ok, reason}`。
 */
import type { Campaign } from '../domain/campaign.ts';
import type { Session } from '../domain/session.ts';
import type { StoryDirector } from '../domain/story-director.ts';
import type { TravelDestination } from '../domain/content.ts';
import type { ItemCategory } from '../domain/story-interface.ts';
import { organizedDebugInventory } from '../domain/inventory.ts';
import { buildStatusDigest, sendStatusReport } from '../application/status-report.ts';

interface GmResult { ok: boolean; reason?: string }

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

function createWorldGmActions(ctx: GmActionContext): Pick<
  GmActions,
  'digest' | 'rescue' | 'setNoclip' | 'isNoclip' | 'setDoubleSpeed' | 'isDoubleSpeed' | 'actions' | 'report'
> {
  const { ports, session, campaign, director, log, run, runAsync } = ctx;
  const digest = (): GmStatusDigest =>
    buildStatusDigest({ session, campaign, director, status: ports.status, ui: ports.ui, gmActions: log }) as GmStatusDigest;
  return {
    digest,
    rescue: () => run('rescue', [], () => {
      return ports.rescue?.() ?? { ok: false, reason: '当前会话不支持脱困' };
    }),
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
  let disposed = false;

  const record = (call: string, args: readonly unknown[], result: GmResult): void => {
    log.push({ at: new Date().toISOString(), call, args, ok: result.ok, ...(result.reason ? { reason: result.reason } : {}) });
    if (log.length > LOG_LIMIT) log.splice(0, log.length - LOG_LIMIT);
  };
  const run = <T extends GmResult>(call: string, args: readonly unknown[], work: () => T): T => {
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
    ports, session, campaign: ports.campaign, director, log,
    isDisposed: () => disposed, record, run, runAsync,
  };

  return {
    ...createCharacterGmActions(ctx),
    ...createInventoryGmActions(ctx),
    ...createWorldGmActions(ctx),
    dispose: () => {
      disposed = true;
      session.questBook.clearDebugOverrides();
      director?.setAutomaticEventFilter(undefined);
      log.length = 0;
    },
  };
}
