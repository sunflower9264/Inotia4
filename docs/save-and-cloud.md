---
type: subsystem
title: 本地存档、检查点与云存档服务
updated: 2026-12-15
sources:
  - src/domain/save-format.ts
  - src/domain/save-migrations.ts
  - src/domain/quest-redesign-v3.ts
  - src/domain/off-journal-migration-v8.ts
  - src/domain/quest-rollback-v9.ts
  - src/domain/main-quest-overhaul-v10.ts
  - src/domain/main-quest-overhaul-v11.ts
  - src/domain/quest-overhaul-batch3-v12.ts
  - src/domain/quest-overhaul-batch4-v13.ts
  - src/domain/quest-overhaul-batch5-v14.ts
  - src/domain/quest-overhaul-batch6-v15.ts
  - src/domain/quest-overhaul-batch7-v16.ts
  - src/domain/save-game.ts
  - tools/audit-story-contract.ts
  - src/domain/enemy-roster.ts
  - src/domain/scene-snapshot.ts
  - src/domain/session-checkpoint.ts
  - src/domain/cloud-save.ts
  - src/session-lifecycle.ts
  - src/session-handover.ts
  - src/application/save-storage.ts
  - src/application/browser-lifecycle.ts
  - src/application/saved-game.ts
  - src/application/saved-game-loader.ts
  - src/application/auto-save.ts
  - src/application/session-auto-save.ts
  - src/application/cloud-save.ts
  - src/application/cloud-save-sync.ts
  - src/scenes/world-combat-snapshot.ts
  - src/ui/save-page.ts
  - tools/cloud-save-store.ts
  - tools/cloud-save-service.ts
  - tests/save-migrations.test.ts
  - tests/save-game.test.ts
  - tests/saved-game.test.ts
  - tests/story-contract.test.ts
  - tests/save-page.test.ts
  - tests/checkpoint.test.ts
  - tests/checkpoint-rewrite.test.ts
  - tests/save-storage-idb.test.ts
  - tests/cloud-save-service.test.ts
  - tests/cloud-save-sync.test.ts
related:
  - architecture.md
  - story-and-quests.md
  - deployment-and-endpoints.md
  - patches.md
---

# 本地存档、检查点与云存档服务

存档系统严格区分三类数据：**内存检查点**（本局死亡/重试恢复）、**本机 IndexedDB 持久存档槽**（10 个手动槽 + 1 个自动槽）以及**旁路云存档服务**（`/__cloud`）。

## 1. 存档格式契约与版本化迁移

- **外层结构（`src/domain/save-game.ts`）**：存档记录为 `{ format, summary, session, world }`，当前 `SAVE_FORMAT = 16`，最早可迁移版本为 `FIRST_SAVE_FORMAT = 1`（`src/domain/save-format.ts`）：
  - **场景演员身份形状**：`world.scene` 与 `session.runtime.runs[].stage.scene/scenes[]` 的演员直接存 `ref`（可选 `placement`）。`worldEntityId`/`memberId`/`enemyKey` 是旧实现留下的可忽略字段，不参与读取，也不承担形状区分；缺 `ref` 的记录由候选读档校验拒绝。
  - **读取版本语义**：当前版本正常读取；更旧但拥有完整迁移链的版本标记为 `migratable`，在 `readSaveRecord` 结构校验前于内存中升级；版本 0 或缺少完整迁移链的旧格式按空槽（EMPTY）显示，比当前新的版本显示「版本过新」。更新或结构损坏的记录在绘制 `EMPTY` 底图的同时**叠画槽位标题与具体不可读原因**（如版本号过新、迁移失败或 JSON 损坏，不可仅显示无字空槽图；内部详细领域校验句仅写入 `load-validation-failed` 诊断，给玩家统一提示“游戏存档出错”）。
  - **版本化迁移（`src/domain/save-migrations.ts`）**：注册表以源版本为键，每步只允许 `to = from + 1`，运行器使用每步返回的记录并在每步写回 `format`。v1→v2 把 `quest-npc-located-npc-*` 实体 ID 与 `entity:` 舞台句柄改成 `story-npc-*`，覆盖 `session.storyWorld.entities`、`world.generatedEntities`、`world.scene`（含 `visit.generatedEntities`）、`world.triggerContacts.characters`、`session.runtime.runs[].stage.scene/scenes/cast/bindings` 与 `runtime.pendingOccurrences[].occurrence.entity`；新旧 ID 同时存在时按目标 ID 合并，并保留 `removed` 的单调事实。`removed-entity` / `removed-placement` 墓碑里的实体 ID 也改写并按目标去重；普通 `flags`、`choices`、`summary`、运行 ID 与任务/脚本引用不改。
  - **v2→v3（`saveMigrationV2ToV3`）**：按共享改造清单 `src/domain/quest-redesign-v3.ts` 的 `QUEST_REDESIGN_V3`（26 个任务、八种推进方式）重置任务目标。`active` / `ready` 的改造任务把 `goals` 换成清单里的 `newGoals`，每个新目标从 0 开始；非对话任务状态回到 `active`，对话任务回到 `ready`，否则空目标会让 `talk` 任务永远停在 `active`；`completed` 的任务保持完成、`completedCycles` 不动，新目标同样写 0；`dialogueOnly` 任务的 `goals` 写成空对象。`runningQuestIds` 只保留进行中的任务。背包只移除清单 `obsoleteItems` 里列出、改造后不再作为交付目标的旧任务物品；共享物品不在清单里，保持不动。迁移幂等且容错，没有任务书或背包的记录原样返回。
  - **v3→v4（`saveMigrationV3ToV4`）**：存档结构不变，迁移原样返回记录；版本号随剧情脚本节点引用清理递增，旧档读取后写回当前格式。
  - **v4→v5（`saveMigrationV4ToV5`）**：随边境关口 3 处过场误升格摆放（`story-character-npc-58`、`story-character-npc-2`、`story-object-125-22`）退役，幂等清理 `session.storyWorld.entities`、`removed-entity`/`removed-placement` 墓碑、`world.generatedEntities`、`world.scene`（含 `visit.generatedEntities` 与 `actors`）、`world.triggerContacts.characters`、`session.runtime.runs[].stage`（`scene`/`scenes`/`cast.worldEntityId`/`bindings`）及 `pendingOccurrences` 中的对应残留引用。
  - **v5→v6（`saveMigrationV5ToV6`）**：随 `quest-76`「被抢的交易品」的 `q76-trace-2` 从可开启宝箱 `treasure-box-a0caef88` 换用非宝箱外观 `treasure-box-5ea1dd1f`，幂等清除 `session.chests.consumed`/`opened` 中的 `'delos-cave-9172c82a:q76-trace-2'` 一次性消耗记录，将 `session.storyWorld.entities`、`world.generatedEntities`、`world.scene`（含 `visit.generatedEntities` 与 `actors`，同步恢复 `visible: true`、`alpha: 1` 并清理残存旧宝箱 `appearance`）及 `session.runtime.runs[].stage` 中对应实例迁至 `treasure-box-5ea1dd1f`，不影响同图静态宝箱及 `quest-76` 既有进度。
  - **v6→v7（`saveMigrationV6ToV7`）**：随 `quest-130`「奇异之书」的目标从交互抓书改为击杀 `enemy-bizarre-flying-book-1`，存档结构不变，迁移原样返回记录；目标 id 与数量未变，旧档中的抓取计数按击杀计数沿用，旧档读取后写回当前格式。
  - **v7→v8（`saveMigrationV7ToV8`）**：随全部 135 条历史日志外任务彻底退役为原生遭遇战、近身事件与语义标记，按单一事实源 `src/domain/off-journal-migration-v8.ts`（`collectV7ToV8QuestEffects`）将旧档中退役任务的 `status`/`goals` 无损翻译到 `session.storyWorld.flags`、`session.storyWorld.encounters`、`session.runtime.completedEvents` 与 `session.runtime.pendingOccurrences`（覆盖击杀瞬间 `ready` 旧档自动续播战后剧情、跳过已有 `active` 遭遇防提前判胜、排除运行/等待中事件避免写入 `completedEvents`、清理退役任务 `pendingOccurrences` 并将剩余 `source: 'quest'` 的 `nextEventIndex` 归零防越界，以及清理 4 段已退役 `complete:quest-*` 脚本运行），并从 `questBook.quests`、`runningQuestIds`、`receipts` 与 `trackedQuest` 中剥离退役任务 ID。迁移严格幂等。
  - **v8→v9（`saveMigrationV8ToV9`）**：随 51 个改造任务（26 主线 + 25 支线）全部回滚至原版玩法与剧情，按 `src/domain/quest-rollback-v9.ts` 将 31 个目标变更任务（含 `active` / `ready` / `completed`）重置回原版目标键与状态（`talk` 回到 `ready`、非 `talk` 回到 `active` 并同步 `runningQuestIds`）；针对 4 类潜在卡关点做无损防软锁恢复——已开启改造分支或持有旧进度的「解药」(`quest-214`) 补发 `prescription`、`quest-216` 补发 `oogle-queen-s-charm-pouch`、`quest-192` 与 `quest-224` 按战后与战中场景补齐原版非重复遭遇战与 `pendingOccurrences`；保护「强盗的威胁」(`quest-93` / `quest-94` / `quest-95`) 赎金与强攻分支进度；幂等清理全部 61 条退役改造事件（`completedEvents` / `handledOccurrences` / `triggerContacts` / `runs`）、27 段改造脚本的已删节点、63 处退役摆放、4 场退役遭遇战（含 `world.world` 战斗快照）、97 个退役标记、33 个退役选择、`q76-trace-2` 一次性宝箱记录与 `quest-npc-npc-627` 隐藏实体状态，并将剩余 `pendingOccurrences[].nextEventIndex` 归零。迁移严格幂等。
  - **v9→v10（`saveMigrationV9ToV10`）**：随主线 Phase 1（序章至第 3 章共 8 个刷子任务：`knight-uniform`、`quest-11`、`quest-29`、`quest-39`、`quest-49`、`quest-58`、`quest-76`、`quest-77`）去刷子化重构，按 `src/domain/main-quest-overhaul-v10.ts` 对齐 8 个任务目标（`quest-39` 保持 `{ objective: 0 }`，其余 7 个转为 `{}`）；保留 `knight-uniform` / `quest-49` / `quest-58` / `quest-76` / `quest-77` 的 `ready` 可直接交付原 NPC，将 `quest-11` 与 `quest-39` 的 `ready` 重置回 `active` 以防跳过新遭遇战软锁，将 `quest-29` 的 `active`/`ready` 重置回 `available`（并同步 `runningQuestIds` 与 `trackedQuest`）让旧档进入新的双手段交涉；同步清退背包与地面掉落中已退役的 7 种专属任务物品（同时解绑 `questItemGeneration.generators[].dropId` 保留生成器数量不变）、清理退役脚本运行（`complete:quest-11` / `offer:quest-29` / `complete:quest-29`），并将 `pendingOccurrences[].nextEventIndex` 归零。迁移严格幂等。
  - **v10→v11（`saveMigrationV10ToV11`）**：随主线 Phase 2（第 4–6 章共 11 个刷子任务：`quest-102`、`quest-105`、`quest-109`、`quest-117`、`quest-119`、`quest-175`、`quest-176`、`quest-183`、`quest-188`、`quest-196`、`quest-197`）去刷子化重构，按 `src/domain/main-quest-overhaul-v11.ts` 将 11 个任务目标全部对齐为空对象 `{}` 并完整保留已有 `available`/`active`/`ready`/`completed` 状态（9 项交付型任务保留原 NPC/容器交付路径；事件推进型 `quest-188`/`quest-196` 在 `ready` 时直接接通 `event-213`/`event-424`）；若 `quest-197` 已处于 `ready` 且背包缺 `pure-water`，通过 `ensureQuestBagItem` 补发 1 桶防交付扣水卡死；同步清退背包、快捷栏、地面掉落与生成器 `dropId` 中已退役的 14 种独占道具（保留 `pure-water` 不动），并将 `pendingOccurrences[].nextEventIndex` 归零。迁移严格幂等。
  - **v11→v12（`saveMigrationV11ToV12`）**：随主线 Phase 3（第 7 章 10 任务）重构，清空 8 个 `story` 任务的目标、把 `quest-248`/`quest-261` 活捉目标压缩为 2，清退 11 种退役任务物品的背包与地面掉落并重置事件索引。
  - **v12→v13（`saveMigrationV12ToV13`）**：随主线 Phase 4（第 8 章至终章 8 任务）重构，清空 8 个 `story` 任务目标，清退 10 种退役物品并重置事件索引。
  - **v13→v14（`saveMigrationV13ToV14`）**：随凯恩的记忆 25 任务重构，按 `MEMORY_OVERHAUL_GOAL_LIMITS_V14` 收束目标数量上限，已达标 `active` 转 `ready`；同时把进行中任务背包与地面掉落里的记忆碎片收束到新交付数量。
  - **v14→v15（`saveMigrationV14ToV15`）**：随终局三组任务链 14 任务重构，按 `ENDGAME_OVERHAUL_GOAL_LIMITS_V15` 收束目标上限与进行中材料的背包/地面掉落余量，清退已删除的 `next:quest-498:quest-502` 脚本运行及 `complete:quest-498` 已删节点运行并归零事件索引。
  - **v15→v16（`saveMigrationV15ToV16`）**：随 43 条单次支线重构，清空 29 个 `story` 任务目标；压缩短猎与残血活捉目标数量（`quest-37/66/72/89/92/94/231/282`）并让已达标的 `active` 转 `ready`，同时收束进行中任务的背包/地面掉落余量；更换敌人或目标类型的 `quest-69/130/132/279` 旧进度归零（`ready` 退回 `active`）；清退 20 种退役支线独占任务物品的背包、快捷栏与地面掉落及已删除的 11 个任务物品生成器，并归零事件索引。
  - **写回边界**：预览（`peek`）只读外层摘要、不迁移；读档（`inspect`）只在内存中迁移；两者都不写存储。覆盖保存、改名、云备份与云恢复写入当前格式。迁移失败返回不可读原因，不删除或覆盖原档。
  - **任务目标按当前内容对齐（`src/application/saved-game.ts`）**：内容更新可能给任务增删目标或改变数量，旧档随之出现缺失目标、已删除目标或超过新数量的进度。正常读档路径里 `SaveSlots.inspect` 已把旧格式升到当前格式，所以不能用“源格式更旧”判断；`prepareSavedGame` 在 `restoreSaveGame` 之前对每份存档按当前 `campaign.quests` 检查结构，只有出现差异才修：缺失目标补 0、已删除目标丢弃、超数量夹到目标数量。结构一致的存档完全不动，因此玩家本次读档后的正常进度不会被反复清零。未知任务仍按原有校验拒绝。
  - **代码约束**：`tests/save-migrations.test.ts` 要求每个低于当前版本的格式都有连续迁移；`tools/audit-story-contract.ts -- --update` 在存档引用标识（摆放、敌怪落点、任务/目标、事件、脚本/节点、舞台演员与世界实体绑定、flag/choice）被删除或改名，或已有任务的目标被增删、目标类型/目标/数量变化，而 `SAVE_FORMAT` 未升时拒绝写入，升格式时必须存在完整迁移链；新增一个全新任务及其目标允许直接写入。存档存储键前缀 `inotia4.story.v1` 是命名空间，不随 `SAVE_FORMAT` 改变。
  - **敌人名册坐标语义**：`world.world.roster.enemies[].x/y` 与 `world.scene.visit.roster.enemies[].x/y` 是捕获瞬间的场上坐标，恢复时作为敌人落位点；运行期名册只持有 `spawn` 落位点。该语义不改变存档 JSON 形状。
- **有效存档前提与体积裁剪**：
  - 仅在队伍至少有一人存活时允许写存档与检查点；读档遇到全灭存档、已删除任务/事件引用或散装剧情专属装备时直接拒绝。
  - **持久快照剥离可重建外观**：仅运行中的剧情舞台快照保留演员 `appearance` 引用（`StoryRuntimeSnapshot` v2）；写盘存档（`captureSaveWorld`）与内存检查点（`captureCheckpoint`）统一采用 `capturePersistentState()` + `captureStoryWorld(false)`（`StoryRuntimeSnapshot` v3），剥离主角、伙伴、怪物和地图实体的可重建外观，读档或回检查点重建场景时由衣柜与 `world.actors` 重新解析。
  - `summary` 在保存时即展开职业名、地图名、等级、立绘路径、`savedAt`、手动槽名（仅保留中英文与数字，覆盖保存沿用原槽名）以及可选游戏画面缩略图（Phaser 画布 `postrender` 硬件缩放后 `toBlob` 异步编码 JPEG data URL，同局共享 `game-thumbnail.ts`，DOM 菜单不入镜），标题页无需加载世界目录即可渲染槽位列表。

## 2. 本机 `IndexedDB` 镜像存储、检查点与自动存档

- **11 个槽位与 `IndexedDbSaveStorage`（`src/application/save-storage.ts`）**：
  - 10 个手动槽为 `inotia4.story.v1.slot0..9`（可读、可覆盖、可删除、可改名），唯一自动槽为 `inotia4.story.v1.auto`（固定在**读档列表与游戏内手动存档页首行**；手动存档页仅作只读展示，不可覆盖、删除或改名）。
  - 存储采用**内存同步镜像 + IndexedDB 异步事务落盘**（建库打开超时 **8 秒**，超时或禁用 IndexedDB 时自动降级读写 **`localStorage`**；若 `localStorage` 也不可用，写入/删除直接抛 `'当前环境不支持本地存档'`）。读写事务均设 **10 秒超时**防挂起死锁；遭遇后台挂起引起的连接断开（`InvalidStateError`、`UnknownError`、`AbortError`、`TransactionInactiveError` 或事务超时，排除磁盘配额/数据错误）时自动关闭旧句柄并重连重试 1 次（记录 `save-storage-reconnect`）。标题页启动时并行等待 `saves.ready()` 完成预热及旧版 `localStorage` 存档一次性搬迁清理（补丁 S-002）；运行期通过同源 `BroadcastChannel`（`inotia4-saves-sync:<dbName>`）及前台恢复、打开存/读档页、读档前与云备份/恢复前的 `saves.refresh()` 拉齐跨标签页镜像（保留搬迁失败留在 `localStorage` 的未搬迁旧档、跳过仍在途的本地写入键，并通过 `saves.subscribe()` 触发已打开的标题存档槽页与游戏内存/读档页自动重绘）。
  - **手动存档确认即承诺（`src/ui/save-page.ts`、`src/application/browser-lifecycle.ts`）**：手动保存、删除、改名与云端恢复均等待 `saves.flush()` 落盘确认后才更新成功状态。手动存档在玩家点击空槽或确认覆盖后即登记待提交记录：等待下一帧缩略图及落盘期间屏蔽 `Esc` 关菜单；若期间触发关页、切页、切后台或 `pagehide` 退出，优先以 `latestSaveThumbnail` 兜底立即进入落盘队列（先于自动存档冲刷），菜单关闭后的落盘结果经 `GameUI.showInstant` 如实反馈并同步刷新当前槽位与安全检查点，全程写入 `save`（`mode: 'manual'`）/ `save-error` 诊断日志。
- **内存安全检查点 vs 自动存档合并去抖**：
  - **检查点（`session-checkpoint.ts`、`saved-game.ts`、`session-lifecycle.ts`）**：
    - 仅存于当次运行内存，附带 `CheckpointSummary`（地图名与记录时刻，供阵亡面板与确认弹窗展示），与持久存档共用 v3 快照格式并统一走 `WorldScene.captureCheckpoint()` 守卫入口；捕获前先调 `settleForSave()` 冲刷待结算死亡单。
    - **安全门控与记录时机**：严禁在场景或战斗结构未就绪（`canCaptureCheckpointSnapshot`）、演出舞台/运行中剧情、本图挂起等待遭遇（`hasWaitingEncounterOnMap`）、全队阵亡或交战活跃期覆盖检查点（其中手动存档页持 `story-menu` 锁时仍允许 `manual-save` 刷新，而帧循环里的补抓与定时巡检额外要求 `canControl`）。常规新图落地立即先抓安全入口点（待触发 `map-entry` 剧情的地图除外，保留进图前检查点防软锁）；剧情播完或神官/旅店/非演出任务推进解完锁后、拔出远古武器后、手动存档成功后均尝试刷新；探索期间每隔 60 秒且脱战安全健康（无仇恨、主控血量 ≥ 50%、存活全员无有害持续伤害或硬控）且关键进度有变化时自动前推检查点。
    - **原子重建恢复**：全队阵亡选择「返回检查点」走 `session-lifecycle.ts` 的 `restoreCheckpoint` + `prepareCheckpointGame`，与读档共用「隔离候选会话校验与预加载目标地图 → 停止旧舞台/世界场景 → 洁净重建 `WorldScene`」流水线；成功切换时保留当前检查点、`saveSlot` 与同职业常驻战斗/地图资源缓存，通过 `mergePreservedCheckpointProgress` 保留已拔出的远古武器且不触发 `autoSave`，中途失败或取消不污染原局。
  - **自动存档（`auto-save.ts`、`session-auto-save.ts`）**：在进新图、剧情事件播完（世界投影后）、任务接取/完成及每 5 分钟定时触发，在 **1.2 秒窗口内合并去抖**（两次写入至少间隔 2 秒），并通过子系统版本号复用未变部分的深拷贝（`captureStateWith(..., true)`）。**战斗交战期（`WorldScene.inCombat`：仇恨在身、动作/弹道/死亡结算未完或敌我追击出手中）**、演出、菜单锁定或进图加载页未收起时禁止写入（常规自动存档与在途异步截图推迟至脱战解锁后重抓；内存安全检查点不受此自动存档门控影响）；**自动存档只走 `writeAsync`，写盘前截一张当前画面**；**切后台、切竖屏与回前台都不写自动存档**，挂起时暂停自动存档器并取消待写请求，回前台重新开始 5 分钟计时，手动存档的待提交记录仍在挂起前冲刷，并用写入代次守卫防止早先挂起的异步截图反向覆盖新进度。

## 3. 旁路云存档协议、鉴权与安全边界（`/__cloud`）

云存档完全旁路化：客户端构造不发网络请求，仅在玩家进入「开始游戏 → 存档槽 → 云存档」面板、登录或点击上传/下载时请求（12 秒超时，离开云页立即 `abort`，网络/5xx/429 错误绝不清本地 token，仅鉴权 401 清 token；云服务不可达或 503 只在云页状态行提示，不影响离线游玩）。

- **账号、密码与单会话续期链（`domain/cloud-save.ts`、`tools/cloud-save-store.ts`）**：
  - 账号 3–24 码点（字母/数字/下划线/汉字，NFKC 归一化且大小写不敏感）；密码 6–64 码点且不超过 `512` UTF-8 字节（区分大小写，无找回渠道，改密需验当前密码）。
  - 密码采用 `scrypt`（`N=32768, r=8, p=1, maxmem=64 MiB`，最多并发 2 个，不存在账号同样跑 dummy scrypt 防枚举时序差）+ `timingSafeEqual`；连续输错 **3 次锁定 15 分钟**（锁状态落盘，重启不重置，且输错密码不踢掉已登录设备）。
  - **单有效会话 + 30/90 天续期链**：每账号只保留 1 个有效随机 32 字节 token（服务端仅存 SHA-256 哈希）；新设备登录或改密会使旧 token 立即失效。单次 token 有效期 **30 天**；玩家打开云页且剩余不足 **7 天**时懒触发 `POST /__cloud/refresh` 换发新 token，但整条登录链最长 **90 天**封顶，到期必须重新登录。
- **HTTP 接口与配额（`tools/cloud-save-service.ts`）**：
  - 路由位于 `/__cloud/{register,login,password,refresh,logout,saves,saves/:slot}`，全部响应 `Cache-Control: no-store`。
  - 限流与配额：按 IP 对 `login`/`password`/`refresh` 共用 10 次/5 分钟限流、对 `register` 限 3 次/小时；账号请求体上限 8 KiB，单槽上限 **2 MiB**，单账号最多 11 槽、总配额 **16 MiB**（nginx 须配 `client_max_body_size 4m`）。
  - 数据落盘于项目根 `.cloud-save/`（开发服为 `.cloud-save-dev/`，Vite `server.fs.deny` 屏蔽访问）：含 `accounts/`、`saves/` 与 `sessions.json`，权限 `0700/0600`，同目录临时文件 + `rename` 原子写入，整目录可直接冷备恢复（不支持多进程并发写同一目录）。
- **逐槽安全恢复（`application/cloud-save-sync.ts`）**：点击「下载云存档」确认覆盖后，每个云端槽位都必须先走正式读档候选准备（校验格式、会话不变量并成功预加载目标地图），通过后才覆盖本机同号槽；单槽损坏保留本机原档并继续处理其余槽位。失败结果在云页状态行按原因分组、连续槽位压成区间，状态行随内容展开并自动滚到完整可见的位置。
