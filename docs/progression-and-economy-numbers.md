---
type: subsystem
title: 成长、装备强化与经济恢复数值
updated: 2026-12-16
sources:
  - public/content
  - src/domain/character-stats.ts
  - src/domain/enemy-stats.ts
  - src/domain/combat-rewards.ts
  - src/domain/party.ts
  - src/domain/companion-progression.ts
  - src/domain/party-combat.ts
  - src/domain/skill-learning.ts
  - src/domain/equipment-grade.ts
  - src/domain/loot-pity.ts
  - src/domain/enhancement.ts
  - src/domain/chaos-equipment.ts
  - src/domain/crafting.ts
  - src/domain/legendary-weapon.ts
  - src/domain/shop.ts
  - src/domain/economy.ts
  - src/domain/money.ts
  - src/domain/recovery-items.ts
  - src/domain/mana-gems.ts
  - src/domain/springs.ts
  - src/domain/inns.ts
  - src/domain/party-revival.ts
  - tests/loot-pity.test.ts
  - tests/enhancement-odds-lines.test.ts
  - tests/ground-loot-auto.test.ts
related:
  - character-and-combat-numbers.md
  - items-and-economy.md
  - combat-and-ai.md
  - story-and-quests.md
---

# 成长、装备强化与经济恢复数值

本页汇总角色升级、怪物动态缩放、佣兵招募培养、装备品级/打孔/强化/混沌加工、货币定价以及药水/泉水/旅馆等养成与经济公式。具体曲线、道具价格与泉水档位由 `public/content/` 对应 JSON 目录驱动；单场战斗的面板换算与命中减伤见 [角色面板、战斗伤害公式与状态仇恨数值](character-and-combat-numbers.md)；背包与掉落渠道治理见 [物品、掉落保底、保留道具与经济系统](items-and-economy.md)。

---

## 1. 升级经验曲线、队伍分摊与怪物面板缩放

### 1.1 角色升级经验与全队分配规则

`character-stats.json` 的 `experience` 数组定义每一级升下一级所需的经验值，满 `maxLevel` 后经验归零不再增长。

- **全队经验发放规则（`PartyRoster.addExperience`）**：
  1. 先叠佣兵团组队经验加成（`experience` 效果键）：$\text{reward} = \lfloor \text{amount} \times (1000 + \text{expBonus}) / 1000 \rfloor$；
  2. 存活主角获得整份 `reward`；
  3. **候补名册中的伙伴无条件获得整份 `reward`**（后台同步升级）；**已上阵的伙伴仅在「当前存活且等级 `<= 主角等级`」时获得 `reward`**；
  4. 升级瞬间存活角色自动回满生命与法力（战斗中若带有提高上限的临时资源容量，按新旧面板比例平滑扩容）。

### 1.2 怪物精英倍率、人数缩放与击杀经验公式（`src/domain/enemy-stats.ts`）

怪物等级允许范围为 **`1 .. 107`**（`MAX_ENEMY_LEVEL = 107`）。怪物自带 `hitBase = 4 × Lv + 40`、`evasionBase = Lv + 10`、有效防御 `trunc(defense × (1000 + defenseRate) / 1000)`，物理减伤与面板命中/闪避公式与角色相同（魔抗封顶 `750‰`）。

1. **精英与上阵人数（`partySize ∈ {1, 2, 3}`）组合缩放**：
   - **精英怪（`elite: true`）**：基础生命先乘 **`360%`** 取整，物攻与魔攻先乘 **`120%`** 取整；
   - **队伍人数缩放**：上阵每多 1 名队员，怪物**生命与物理攻击**再加 `20%`（1/2/3 人分别为 `100% / 120% / 140%`；**怪物魔法攻击不随人数二次放大**），单次击杀**基础经验**按 `100% / 80% / 60%` 递减：

| 怪物类型 | 1 人上阵（生命 / 物攻 / 魔攻 / 经验） | 2 人上阵（生命 / 物攻 / 魔攻 / 经验） | 3 人上阵（生命 / 物攻 / 魔攻 / 经验） |
|---|---|---|---|
| 普通怪 | `100%` / `100%` / `100%` / `100%` | `120%` / `120%` / `100%` / `80%` | `140%` / `140%` / `100%` / `60%` |
| 精英怪 | `360%` / `120%` / `120%` / `100%` | `432%` / `144%` / `120%` / `80%` | `504%` / `168%` / `120%` / `60%` |

2. **击杀经验两段折算公式**：
   - **基础经验**（读未缩放原始定义）：$\text{baseExp} = \text{原始物攻} \times 10 + \text{原始生命}$；
   - **人数折算**：$\text{partyExp} = \text{trunc}(\text{baseExp} \times (100 - 20 \times (\text{partySize} - 1)) / 100)$；
   - **等级差修正**：设 $\Delta = \text{clamp}(\text{怪物 Lv} - \text{主角 Lv},\ -8,\ +5)$，每差 1 级加减 `10%`：
     $$\text{experience} = \text{partyExp} < 1 \ ?\ 0 : \text{trunc}\!\left(\frac{\text{partyExp} \times (100 + 10 \times \Delta)}{100}\right)$$
     打比主角低 8 级及以上的怪保底 **`20%`** 经验；越级打高 5 级及以上的怪封顶 **`150%`** 经验（可破坏景物怪固定为 `0` 经验）。

---

## 2. 伙伴成长、佣兵招募与组队技能机制

### 2.1 剧情伙伴 vs 招募佣兵五维计算公式（`src/domain/party.ts`）

佣兵名册上限为 **`18` 槽**（主角外最多同时上阵 `2` 名伙伴，组成 3 人小队）。`companions.json` 的 `growth[classId]` 存有各职业成长参考表，伙伴未穿装备时的五维计算统一为：

$$\text{五维}[s] = \text{growth}[\text{refLv} - 1][s] - \text{职业初始}[s] + \text{初始掷骰}[s] + \text{手动加点}[s]$$

- **剧情伙伴（`source === 'story'`）**：入队等级等于当前主角等级，`初始掷骰 = 职业初始`，`手动加点 = 0`，`refLv = 当前等级`，五维严格等于 `growth[当前等级 - 1]` 自动成长表，技能按 `requiredLevels` 自动升级。
- **招募佣兵（`source === 'mercenary'`）**：`refLv = allocationBaseLevel`（固定为 `1`），招募时初始等级随机取 **`[max(1, 主角等级 - 3), 主角等级]`**，入队即拥有 `(当前等级 - 1) × statPointsPerLevel` 点自由能力点与 `(当前等级 - 1) × skillPointsPerLevel` 点技能点供玩家手动分配。

### 2.2 招募纹章品质、属性骰面与技能上限衰减（`companion-progression.ts`）

- 使用纹章招募时按 `qualityWeights` 抽品质 `0..3`，**`quality >= 2` 视为稀有佣兵**（使用稀有 `d5` 骰面、带 2 个组队技能与专属技能表；普通佣兵 `quality < 2` 用 `d4` 骰面、带 1 个组队技能）。拥有 `rare-recruit-chance` 组队技能时，非必出稀有纹章将白品权重按配比移向稀有品质 2。
- 佣兵生成初始技能表后，随机保持 `4..7` 门满上限、`2..6` 门上限 `-1`、剩余上限 `-2`（最低保底 `1` 级）；由「被封印技能书」全局永久解锁的同职业技能直接使用主角普通上限。

### 2.3 佣兵团组队技能汇总规则（`companions.json`）

`PartyRoster.groupModifiers()` 遍历**名册内全部已拥有佣兵（含未上阵候补，只要未放逐即生效）**，且**同名效果键直接覆写、不叠加**。引擎内置支持的效果键涵盖：
- 伤害与暴击：`sword-damage`、`bow-damage`、`two-hand-damage`、`leather-physical-damage`、`cloth-magic-damage`、`magic-damage`、`critical-damage`；
- 防御、抗性与控制：`plate-defense`、`magic-resistance`、`low-health-resistance`、`status-resistance`、`critical-stun-chance`、`blunt-stun-chance`；
- 恢复与成长：`potion-recovery`、`potion-cooldown-ms`、`experience`、`rare-recruit-chance`；
- 掉落、寻宝与贸易：`equipment-drop`、`material-drop`、`scroll-drop`、`chest-quality`、`ancient-legendary-chance`、`buy-discount`、`sell-price`。

---

## 3. 装备品级、保底步长、打孔强化与混沌加工

### 3.1 稀有度权重、品级与温和保底参数

- **幸运值偏移（`src/domain/equipment-grade.ts`）**：上限 `50` 点，每点幸运把 `2` 点权重从白装（档 0）挪到蓝装（档 2），最多挪走白装当前权重的一半。
- **装备品级与孔位**：品级前缀与权重配置在 `character-stats.json` 的 `grades`，融合器开孔上限配置在 `crafting.json` 的 `socketLimits`。
- **温和保底递增参数（`src/domain/loot-pity.ts` + `drops.json` 的 `pity`）**：
  - 字段名 `stepPermille` / `capPermille` 实际单位一律为万分比（`1 / 10000`）；
  - 每次未出装备/黄装/紫装按配置步长温和递增直至封顶，累计满点必出后清零对应计数器（出紫装同时清零黄装与紫装进度）。

### 3.2 实例初始掷骰与宝石开孔（`rollEquipmentNumbers`、`crafting.ts`）

- **魔攻百分比**：在装备 `magicPercent[min, max]` 区间内独立掷两次取整数均值 $\text{trunc}((d_1 + d_2) / 2)$。
- **可强化次数（耐久度）**：若有 `fixedEnhancementUses` 直接采用，否则在 `enhancementUses[min, max]` 区间掷两次相加再 `+1`（$d_1 + d_2 + 1$）。
- **天然宝石孔**：生成装备时先过 **`80%`** 开孔检定；通过后在 `0..99` 内按累加权重 `[35, 30, 20, 15]` 依次判定 1～4 孔（超出该品级 `socketLimit` 则落空记 0 孔）。
- **融合器人工开孔**：按 `crafting.json` 的开孔配方稳定 `+1` 孔直至达到对应稀有度上限。

### 3.3 卷轴强化攻防加成与二段概率（`src/domain/enhancement.ts`、`src/domain/character-stats.ts`）

强化等级上限为 **`+30`**（`MAX_ENHANCEMENT_LEVEL = 30`）。普通/特级强化卷轴每次消耗 `1` 点可强化次数；**混沌强化卷轴只能在可强化次数恰好归 `0` 时使用**，且不消耗次数。

1. **强化攻防加成公式**（`threshold = 10`，从 `+10` 起每级触发额外跳增）：
   $$\text{bonus}(L) = L \times \text{step} + \max(0,\ L - 9) \times \text{extra}$$
2. **强化成败与跳 `+2` 大成功概率公式**（单次检定函数 $P(T) = \text{clamp}(\text{trunc}(T) - 1,\ 0,\ 998) / 998$）：
   - **第一段（仅混沌卷轴）**：阈值 $T_{\text{chaos}}(L) = \dfrac{50000}{10 + L^2}$，失败降为 `max(0, L - 1)` 并终止；普通与特级卷轴 **`100%` 至少 `+1` 不降级**。
   - **第二段（所有卷轴升至 `L + 1` 后检定是否再 `+1` 实现总 `+2`）**：阈值 $T_{\text{double}}(L + 1) = \dfrac{1500}{L + 6} + \text{bonusChance}$（普通/混沌 `0`，特级 `+300`；`+29` 封顶 `+30`）。

### 3.4 混沌加工、深渊混沌与远古传世武器（`chaos-equipment.ts`、`crafting.ts`、`legendary-weapon.ts`）

1. **融合器混沌与深渊混沌加工**（仅限武器与防具，饰品不可混沌；在 `valuePercent` 上叠加双骰均值，攻防最终按 `trunc((基础值 + 强化加成) × valuePercent / 100)` 缩放，武器保底 `1` 点攻）：
   - **混沌**（`< 150%`）：手续费 `700 × 装备等级`，数值增减双骰 `[-23, +25]`，上下界 `[0%, 150%]`，等级偏移半径 `trunc(Lv/40)` 夹在 `±trunc(Lv/10)`；
   - **深渊混沌**（已混沌且 `< 200%`）：手续费 `900 × 装备等级`，数值增减双骰 `[-20, +22]`，上下界 `[0%, 200%]`，等级偏移半径 `trunc(Lv/30)` 夹在 `±trunc(Lv/5)`；
   - **穿戴等级封顶**：原始等级 `<= 100` 最高需求 `100` 级；原始等级 `> 100` 最高需求 `105` 级。
2. **远古传世武器拔剑检定**：互动即永久标记已拔取；等概率（各 `1/3`）抽取主角力量、敏捷或智力之一，当 **`属性值 >= 2 × max(1, 地图 lootLevel)`** 时拔剑成功。

---

## 4. 货币汇率、商店定价、药水宝石与世界恢复设施

### 4.1 货币单位、倍率与装备估值回收价

- **铜币整数制（`src/domain/money.ts`、`src/domain/economy.ts`）**：内部全用铜币整数存储，**`1 金 = 100 银 = 10,000 铜`**（界面最高显示 `9999金99银99铜` = `99,999,999` 铜）。怪物掉落、宝箱与任务金币奖励走 `MONEY_GAIN_MULTIPLIER`；剧情 `money-give`、商店出售与 GM 调钱保持原值。
- **装备基准估值（`itemValue`）与商店买卖价（`src/domain/shop.ts`）**：
  - 非装备物品直接取 `basePrice`；装备按强化与混沌后的实际 `attack` / `defense` 计算估值 $V$（若 `pricePremium: true`，则 `V × 8 + 30,000`）：
    - **武器**：$V = \text{trunc}(\text{attack} \times (\text{Lv} + 140) / 10)$；
    - **防具**：$V = \text{trunc}(\text{defense} \times (\text{Lv} + 140) / 50)$；
    - **饰品**：$V = \text{trunc}((\text{Lv} + 5) \times (\text{Lv} + 140 + \text{总词条数} \times 50) / 40)$。
  - **商店买入价**：按商店档位倍率折算后再扣减 `buy-discount` 折扣 `price - trunc(price × discount / 1000)`；货架容量 `48` 格，随机装备池按 `20%` 武器 / `50%` 防具 / `30%` 饰品分配。
  - **商店出售回收价**：基础回收价 $\text{sale} = V > 0 \ ?\ \lfloor V \times 2 / 11 \rfloor + 1 : 0$（约 `18.18%`），再叠 `sell-price` 加成 `sale + trunc(sale × sellBonus / 1000)`。

### 4.2 恢复药水、复活卷轴与魔法药丸（`recovery-items.ts`、`mana-gems.ts`）

- **一次性恢复药水**：共用全队冷却（默认 `9900ms`，受 `potion-cooldown-ms` 缩短），受药水病阻断；固定点数型全队掷同一次随机值，先算虚弱折半 `floor(x / 2)`，再算 `potion-recovery` 加成，作用于全体存活上阵队员。
- **持续再生药水**：无使用冷却、不受药水病阻断，持续 `14460ms`（跨 7–8 次 `1860ms` 资源脉冲），直接把回血/回蓝点数加进每次脉冲。
- **复活卷轴**：救起 1 名阵亡上阵队员并清空临时上限与残留仇恨，仅队内仍有存活成员时可用。
- **战斗受击掉落魔法药丸**：直接命中造成正伤害时掷 `1..999 < 阈值`（主动技能 `10`；武器普攻按武器类型 `60 / 70 / 85 / 90`）；拾取后按**拾取者最大法力的 `20%`** 为全体存活上阵成员同步回蓝。

### 4.3 恢复泉水、旅馆休息与治疗师复活费用（`springs.ts`、`inns.ts`、`party-revival.ts`）

- **恢复泉水**：`springs.json` 定义若干按 `unlockLevel` 解锁的泉水档位与效果权重。喝泉水时先在所有已解锁档位中等概率抽一档，再按档内权重抽效果；回血回蓝与正面 Buff 作用于全体存活上阵成员（技能点仅给主角），负面状态只作用于当前操控者。
- **旅馆住宿费（`innRestQuote`）**：$\text{费用（铜）} = \text{当前存活上阵成员数} \times \text{主角等级}$（只回满存活上阵成员 HP/MP，不复活阵亡者、不清异常状态）。
- **治疗师复活费（`healerRevivalQuote`）**：$\text{费用（铜）} = 10 + 2 \times \sum (\text{阵亡上阵成员各自等级})$（基础费 `10` 铜每次结算只收一次，复活后回满血蓝并将操控权切回主角）。
