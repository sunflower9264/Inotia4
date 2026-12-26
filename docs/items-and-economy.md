---
type: subsystem
title: 物品、掉落保底、保留道具与经济系统
updated: 2026-12-25
sources:
  - public/content
  - src/application/world-campaign-validation.ts
  - src/application/item-catalog-validation.ts
  - src/domain/items.ts
  - src/domain/bag.ts
  - src/domain/drops.ts
  - src/domain/loot-pity.ts
  - src/domain/ground-loot.ts
  - src/domain/combat-rewards.ts
  - src/domain/shop.ts
  - src/domain/crafting.ts
  - src/domain/enhancement.ts
  - src/domain/economy.ts
  - src/domain/money.ts
  - tests/loot-pity.test.ts
  - tests/ground-loot-auto.test.ts
  - tests/enhancement-odds-lines.test.ts
related:
  - architecture.md
  - combat-and-ai.md
  - progression-and-economy-numbers.md
  - character-and-combat-numbers.md
  - story-and-quests.md
  - ui-and-rendering.md
---

# 物品、掉落保底、保留道具与经济系统

物品定义、掉落池、商店与合成配方统一由 `public/content/` 维护（`items.json`、`drops.json`、`shops.json`、`crafting.json`、`springs.json`），框架不接入任何真实货币、内购入口或广告。品级抽样权重、温和保底步长、强化概率、混沌加工区间、装备估值与恢复设施公式见 [成长、装备强化与经济恢复数值](progression-and-economy-numbers.md)。

## 1. 背包存储、堆叠合并键与地面掉落

- **无容量上限与增量维护（`src/domain/bag.ts`）**：普通物品与任务物品均不限携带格数，网格随实际持有量扩展；`remove` / `consume` 直接操作目标容器并增量更新分类计数，不复制全部散装实例。
- **堆叠合并键**：同 `id` 物品仅当目录声明 `stackable: true` 且实例**无强化、无镶嵌宝石、无随机词条、未手动上锁且无掉落来源等级（`lootLevel === undefined`）**时合并；绑定技能（如技能解锁书）不阻止合并，但参与合并键——同 `id` 同技能合并，不同技能分格存放。
- **玩家锁定 vs 剧情锁定**：
  - 实例级 `locked` 由玩家在详情面板手动切换，仅阻止出售与丢弃（商店批量清理同时自动排除已穿戴、已锁定、已强化、镶嵌宝石和混沌装备）。
  - 目录级 `equipment.locked = true` 表示剧情人物专属装备（`Bag.slotsFor()` 返回空槽，玩家不可穿戴），详见第 4 节。
- **地面掉落（`src/domain/ground-loot.ts`、`src/scenes/world-loot.ts`）**：
  - 落地前飞行阶段不参与拾取，落地后在操控者横纵各 12px 内自动拾取（`collectNearby` 按位置、掉落版本与可拾取条件版本短路扫描；满蓝不阻断魔法宝石拾取）；落点通过 `resolveLootLanding` 避开地图出口门洞。
  - 每张地图按生成顺序最多保留最近 **64 件普通掉落**，换图时清空其他地图的非任务掉落；`category: "quest"` 的任务掉落跨图保留（地图 `questItemSpawns` 生成点仅在对应任务 `active` 时按共享逻辑帧刷新并随存档保存绑定）。只读渲染使用 `dropsOnMap` 直接读表，存档或对外返回副本才调 `forMap`。

## 2. 装备等级筛选、共享保底与首杀保障

掉落由 `drops.json` 配置，`src/domain/drops.ts` 与 `src/domain/loot-pity.ts` 结算：

- **来源等级与筛选窗口**：怪物取战斗实际等级；地图宝箱取 `chestLevel ?? max(1, lootLevel)`；可破坏景物取地图 `lootLevel`（`<= 0` 时回退为主角等级 `heroLevel`）；古剑取地图 `lootLevel`（0 兜底为 1；带 `ancient-legendary-chance` 组队技能时在拔剑基础结算后额外掷一次升级唯一物品）。装备候选窗口为 `[max(1, 来源等级 - 15), 来源等级]`，其中最近 5 级的候选权重为其他档的 **3 倍**。固定掉落按敌人配置直发，不受此等级窗限制。
- **池权重与空位**：`drops.json` 的 `pools` 中每个分类权重总和允许小于 10000，差值作为命中后的空位比例。
- **紫装候选与常规掉落**：普通紫装池由 `equipment.epic` 中未被保留道具过滤的条目和 15 级窗口共同决定；一次击杀仅首位存活队员（`slot === 0`）保留其各装备槽位掷骰中品质最高的一件常规装备，2/3 号位队友剥离常规掷骰装备（仅各自结算金币、消耗品与强化/材料/杂项道具），任务掉落全队结算一次。
- **全队共享保底与首杀**：
  - 当怪物等级 `>= 主角等级 - 10` 且对应池存在合格候选时，精英击杀记 **1 点**、Boss 击杀记 **2 点**（普通怪与宝箱不推进怪物黄紫保底；宝箱按箱型独立记保底；放逐佣兵清除其个人保底计数，移入预备队保留）：
    - **黄装保底**：累计达到配置的阈值（默认 25 点）未出必掉黄装或更高；
    - **紫装保底**：累计达到配置的阈值（默认 40 点）未出必掉紫装（出紫装同时清零黄装与紫装进度）。
  - **首杀保障**：Boss 与一次性剧情精英首次击败必出高品装备（优先敌人固定装备 → 同档黄装 → 稀有装备），首杀记录按敌人 ID 写入存档。

## 3. 独立保留道具通道（`reservedDrops`）

`items.json` 的 `reservedItems` 与 `drops.json` 的 `reservedDrops` 提供与普通刷怪/商店隔离的高级/特殊道具产出通道：

- **普通渠道隔离**：普通怪物掉落（`parseDrops`）和常规商店新货架（`Storefront`）自动剔除保留道具。
- **精英/Boss 独立掉落通道**：仅精英、Boss 及显式标记 `paidDropEligible` 的特殊头目每次击杀全队结算一次；带装备奖励的礼盒与封印盒按怪物等级筛穿戴等级（封印盒保存来源等级，开盒时按该等级窗抽装备），其余道具按主角等级筛选；一次性道具在拾取或发放时记入存档 `reservedDrops.claimed`。
- **可控放行机制**：融合器常驻药水配方可标 `allowReservedResult` 放行合成；配方书或显式声明 `allowReserved: true` 的任务奖励项可放行保留物品发放；被封印技能书开封后可全局永久解锁对应职业一门未解锁技能，供当前及未来同职业佣兵加点学习；技能点消耗品通过 `use.kind: "skill-point"` 声明，复活卷轴通过 `use.recoveryRate` 声明恢复比例；可破坏景物通过 `drops.json` 的 `breakables[kind].enemyId` 声明对应敌人标识。
- **纯单机规则边界**：能力点与技能点重置、混沌合成、佣兵名册槽位均为游戏内规则直接可用，内容目录禁止出现 `InApp` / `in-app` 字段。

## 4. 剧情人物专属装备（`storyEquipment`）与离队退役表

- `items.json` 的 `storyEquipment` 必须**精确等于**全部 `equipment.locked = true` 的装备（`npm run validate:content` 强制核对）。
- 普通掉落、商店、合成、任务奖励、初始物品与商人货架统一经 `blockedNormalAcquisitionIds()` 拦截（同时包含保留道具与剧情专属装备）。剧情中仅通过 `equip`（直接创建并穿戴）与 `unequip-destroy`（卸下并销毁）操作；`item-give` 与 `item-drop` 在内容校验期即拒绝，`bag.add` 与玩家拾取在运行时同样抛错拦截；正式存档散装背包格若出现剧情专属装备，读档校验直接判无效。
- **伙伴离队防刷装备（退役装备表）**：剧情伙伴离队时，剧情专属装备直接销毁；身上**全部非锁定的普通装备**退回背包，并按物品实例登记到背包存档的**退役装备表**（`retiredEquipment`）。伙伴再次入队时优先从背包穿回原实例，仅当已被出售或条件不符时才补发初始装备，防止反复离队/入队复制可售装备。

## 5. 世界设施、融合强化与货币口径

- **宝箱与恢复泉水**：宝箱开启状态以 `地图:实体ID` 持久写入存档，跨图与读档不重置（仅箱中衍生怪属于当次访问）；泉水与随机货架按正式地图访问重置。泉水回血回蓝与正面 Buff 作用于全体存活上阵队员（技能点仅给主角），负面效果只施加给喝泉水的当前操控者。
- **神灯商人（`src/domain/lamp-merchant.ts`）**：背包使用召唤商人道具先在操控者 64px 内找可达空位并加载图集，成功后原子扣除 1 枚道具并生成当次访问的商人实体（共用商店库存，同图读档保留，离图清理；无落点或加载失败不扣道具）。
- **融合开孔与强化（`src/domain/crafting.ts`、`src/domain/enhancement.ts`）**：融合器「宝石孔」模式每次给散装装备 `+1` 孔，上限取 `crafting.json` 的 `socketLimits`，满孔拒绝不扣材料；强化概率文案由 `src/ui/enhancement-odds-lines.ts` 统一格式化展示。
- **货币与倍率（`src/domain/economy.ts`、`src/domain/money.ts`）**：内部存储一律以**铜币**整数为单位，界面展示统一经 `moneyText` / `splitMoney` 换算金银铜，禁止把裸数值直接拼上“金币”；怪物掉落、宝箱金币与任务金币奖励统一经过 `economy.ts` 倍率入口，剧情 `money-give`、商店出售与 GM 发放保持原值。
