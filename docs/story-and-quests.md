---
type: subsystem
title: 剧情编排、任务状态机与电影舞台
updated: 2026-12-24
sources:
  - public/content/campaign.json
  - src/domain/content.ts
  - src/domain/campaign.ts
  - src/domain/session-quests.ts
  - src/domain/session.ts
  - src/domain/story-script.ts
  - src/domain/story-condition.ts
  - src/domain/story-scene.ts
  - src/domain/quest-book.ts
  - src/domain/story-runtime.ts
  - src/domain/story-director.ts
  - src/domain/story-event-watcher.ts
  - src/domain/story-presentation-driver.ts
  - src/domain/story-npc-interactions.ts
  - src/domain/story-world.ts
  - src/domain/session-world-rules.ts
  - src/domain/world-entity-visibility.ts
  - src/domain/actor-ref.ts
  - src/domain/actor-census.ts
  - src/domain/scene-snapshot.ts
  - src/domain/scene-delta.ts
  - src/domain/scene-plan.ts
  - src/domain/interaction.ts
  - src/domain/chests.ts
  - src/domain/map-placement.ts
  - src/domain/navigation.ts
  - src/domain/story-commit.ts
  - src/rendering/story-presenter.ts
  - src/rendering/story-presenter-types.ts
  - src/rendering/characters.ts
  - src/rendering/quest-marker.ts
  - src/scenes/story-stage-scene.ts
  - src/scenes/world-scene.ts
  - src/scenes/world-entry.ts
  - src/scenes/world-interactions.ts
  - src/scenes/world-checkpoint.ts
  - src/scenes/world-story-projection.ts
  - src/scenes/world-triggers.ts
  - src/application/content-validation.ts
  - src/application/validation-primitives.ts
  - src/application/battle-schema-validation.ts
  - src/application/battle-validation.ts
  - src/application/item-catalog-validation.ts
  - src/application/ui-skin-validation.ts
  - src/application/world-campaign-validation.ts
  - src/application/content-relations.ts
  - src/application/story-reference-validation.ts
  - src/application/story-performance-validation.ts
  - src/application/story-ownership-validation.ts
  - tests/quest-definition-contract.test.ts
  - tests/quest-places.test.ts
  - tests/off-journal-runtime-e2e.test.ts
  - tests/quest-segment-save.test.ts
  - tests/quest-mechanisms.test.ts
  - tests/story-contract.test.ts
  - tests/story-quest-matrix.test.ts
  - tests/story-negative-matrix.test.ts
  - tests/story-playback-invariants.test.ts
  - tests/story-director.test.ts
  - tests/story-presenter.test.ts
  - tests/story-stage-scene.test.ts
  - tests/story-wardrobe-poses.test.ts
  - tests/quest-condition-and-handover.test.ts
  - tests/main-quest-overhaul-phase1.test.ts
  - tests/main-quest-overhaul-phase2.test.ts
  - tests/declarative-world-state.test.ts
  - tests/world-entity-visibility.test.ts
  - tests/encounter-actor-exclusivity.test.ts
  - tests/world-quest-marker.test.ts
  - tests/story-ownership.test.ts
  - tools/audit-story-contract.ts
  - tools/story-map.ts
  - tools/wire-complete-text.ts
  - tools/complete-text-wiring.ts
  - tools/migrate-lit-narration.ts
  - tools/apply-quest-dialogues.ts
  - tools/derive-quest-places.ts
  - tools/integrate-sequel.ts
  - tools/sequel-integration/early-hooks-patch.ts
  - tools/sequel-integration/sequel-compiler.ts
  - tools/quest-dialogue-packs/index.ts
  - src/ui/formal-ui-view.ts
  - tools/warrior-viewer/quest-model.ts
  - tools/warrior-viewer/quest-format.ts
  - tools/warrior-viewer/quest-script.ts
  - tools/warrior-viewer/quests-main.ts
  - tools/warrior-viewer/story-changes-types.ts
  - tools/warrior-viewer/story-changes-baseline.ts
  - tools/warrior-viewer/story-changes-notes.ts
  - tools/warrior-viewer/story-changes-model.ts
  - tools/warrior-viewer/story-changes-main.ts
  - tools/generate-story-changes-baseline.ts
  - tests/quest-workbench.test.ts
  - tests/story-changes-workbench.test.ts
  - tests/sequel-workbench.test.ts
  - tests/support/sequel-story-saves.ts
  - tools/generate-sequel-story-saves.ts
  - tests/support/playthrough-harness.ts
  - tests/support/playthrough-routes.ts
  - tests/support/playthrough-oracle.ts
  - tests/support/playthrough-oracle-runtime.ts
  - tests/support/campaign-planner.ts
  - tests/support/campaign-coverage.ts
  - tests/support/campaign-route-profiles.ts
  - tests/story-full-playthrough.test.ts
  - tests/campaign-playthrough.test.ts
  - tests/story-oracle-calibration.test.ts
  - tools/lint-code.ts
  - tools/audit-story-actors.ts
  - tests/playthrough-oracle.test.ts
  - tests/playthrough-oracle-runtime.test.ts
  - tests/story-ui-dom-playthrough.test.ts
  - tests/playthrough-save-persistence.test.ts
  - tools/run-story-playthrough.ts
  - tests/formal-ui-narration.test.ts
related:
  - architecture.md
  - combat-and-ai.md
  - dialogue-style-guide.md
  - items-and-economy.md
  - ui-and-rendering.md
---

# 剧情编排、任务状态机与电影舞台

`public/content/campaign.json` 是全游戏剧情、任务、触发事件与永久世界摆放的唯一源文件（当前包含 422 个正式任务（352 条原篇 + 70 条续篇）、199 个任务组、859 条触发事件、1198 段脚本与 1113 张舞台；所有任务均为玩家可见的正式主线/支线，关卡战斗、路障/铁门/开关交互、章节确认门与状态标记全部由原生遭遇战、`source: 'near'` 事件、`itemDropRules` 与 `StoryWorldState.flags` 表达）。

2026-12-15 完成第 7 章至终章主线、凯恩的记忆 25 任务、终局 14 任务与 43 条单次支线的去刷子化重构：单次支线统一收束为单场锁区遭遇战（`StoryEncounter` + `barriers`，败退撤墙可重打）、原生精英/1 至 2 目标短猎，或保留 `targetChanges` 的低频残血活捉；9 条可重复融合器支线只润色接取台词，目标、奖励与原版完成台词保持不变（详见 [log.md](log.md)）。

2026-12-20 完成续篇战役正式合入（`SAVE_FORMAT` 保持 `100`）：由幂等编译器 `tools/integrate-sequel.ts`（`node tools/integrate-sequel.ts --check | --write`）统一编译，在原篇 7 处早中期剧情节点写入抉择钩子并在 `#60`（`event-141`）补入独自越狱分支，接续合入 70 条续篇任务（64 主线 + 6 支线、14 个任务组、187 条事件/脚本、42 场遭遇战与 137 处声明式摆放），经纯无状态加权计数条件 `flag-count` 收束为 4 条互斥结局（详见 [log.md](log.md)）。

## 1. 一条剧情从触发到落地的完整链路

可以把剧情系统理解为一个“临时摄影棚与正式片场分离”的剧组：

```text
触发发生（start / map-entry / region / interaction / near / quest / inventory / choice / battle / event）
  │
  ▼
StoryDirector（联合 story-event-watcher.ts / story-presentation-driver.ts / story-npc-interactions.ts）判断资格并请求播放
  │
  ▼
StoryRuntime 定位脚本节点（保存运行游标、调用栈与遭遇等待）
  │
  ▼
StoryPresenter（契约定义见 story-presenter-types.ts）→ StoryStageScene（独立临时摄影棚播放 presentation：对白、走位、镜头、动作）
  │
  ▼
节点收尾提交：storyCommitCommands 编译显式 commands + 演员差量 → Session.applyStoryCommands（两阶段子系统快照事务 StoryCommitReceipt）
  │
  ▼
StoryDirector.project → WorldScene.projectStoryWorld()（委托 world-story-projection.ts）把永久世界结果投影回正式地图
```

**核心铁律**：
1. **舞台不直接改正式世界**：`StoryStageScene` 拥有独立的地图、移动世界、衣柜与纹理租约，演出跨图不改变正式地图的访问计数、宝箱或泉水状态；只有节点提交成功才修改 `Session` 与 `StoryWorldState`。真正切图必须通过节点的 `travel` 命令完成。
2. **任务完成看 `QuestBook`，不看演出是否播完**：节点需要先播放完 `presentation`，再同步提交 `commands` 与下一游标；状态需在两句对白之间改变时必须拆成两个节点。演出以伙伴入队或人物退场收尾并交还操作时，应在执行该动作的节点直接 `end`，让存档同时记住人物变化和事件完成。
3. **空结束节点自动折叠**：当 `next` 指向的目标节点没有 `presentation`、`commands` 和 `stage` 且出口为 `end`，同时当前无 `call` 调用栈时，`StoryRuntime` 在当前节点同一次提交内直接完成事件（有调用栈时不折叠，防止把弹栈返回误判为事件结束）。
4. **每张舞台写明具体地图**：`stage.map` 是演出的真实地图，舞台主角、演员和走位终点都按这张图校验；内容里不存在“沿用当前地图”的舞台，单图事件脚本均声明具体舞台（多图任意顺序触发的事件如 4 间封印室的 `event-400` 与雪原东/西/北三岔口的 `event-299` 均按 `world.map` 分支到各自具体舞台）。演出从声明地图准备场景，手动触发与自然触发播放同一张图；跨图触发（含 `retainPlayerPosition: true` 舞台）在交还控制权时统一将正式世界落到该舞台的 `stage.map`。静态走位校验与 `StoryStageScene` 的 `setGhost(visual, controlled)` 一致按地形判定（受控演员互不阻挡），且同时校验 `retainPlayerPosition` 回退坐标 `terrainFree`。全量核对用 `npm run audit:stage-maps`（1113 张舞台、0 缺失地图、0 无舞台事件脚本、0 残留旧标记）。

## 2. 任务状态机（`QuestBook`）与 `campaign.json` 规范

任务生命周期为 `locked → available → active → ready → completed`（`QuestBookState` 版本 5，用按接取追加、完成时尾项替位的 `runningQuestIds` 维护运行池，任务掉落按此顺序逐任务尝试；跨章 `reset-side-quests` 只重置仍在池中的未完支线，已交付记录保留；调试 `forceProgress` 同步维护 `runningQuestIds` 与周期字段，并支持 `clearForcedProgress` 独立解除）。

| 关键字段 | 语义与规则 |
|---|---|
| `availableWhen` | 开放条件（`StoryCondition`，定义在 `src/domain/story-condition.ts`）；支持 `quest`（`accepted` 已接取、`completed` 当前周期已结算、`settled` 曾结算过）、`event`、`encounter`（`active` / `won` / `lost`）、`choice`、`flag`、`flag-count`（纯无状态加权计数条件，统计 `flags` 数组中已触发标记的 `weight` 之和并校验 `atLeast` / `atMost`，用于续篇多路因果汇聚与 4 结局分支）、`world`、`money`（原始铜币下限 `atLeast`）与 `item`（指定物品背包持有数下限 `atLeast`） |
| `completion` | `talk`（接取即待交付）、`all`（全部目标达成后交付）、`story`（由 `script-ready` 推进后交付）；脚本结算命令 `script-complete` 支持可选 `skipHandover: true`（跳过常规 `handoverItems` 校验与扣除，只用于非重复任务的药水/替代方案捷径交付；可重复任务禁止使用，避免每周期无成本刷奖励，不改动核心奖励与 `SAVE_FORMAT`）；经验直发使用剧情命令 `{ type: "exp-give", amount }` |
| `completeText` | 作者写好的任务完成台词，可选字段。保留时必须逐字写进交付剧情的 `dialogue` 节点，玩家才会在交付时看到；亮地图上的系统提示、环境描写与教程旁白用 `presentation: "narration"`（复用现有底部经典对话框，隐藏立绘与说话人，与角色对白共享底部框壳层），黑幕独白/日记/时间转场/演职员表保留 `presentation: "screen"`（无框 28px 居中黑幕旁白），两种旁白均强制 `actor: null`、`!portrait` 且 `speaker: ""`。已有交付对白改写覆盖原意或原文只是任务名/导航提示时直接删除字段。工作台按六种状态显示接入情况：已作为 NPC 对白写入、已作为系统旁白写入、已作为黑幕旁白写入、原文未逐字出现使用改写版、没有登记完成台词、尚未接入 |
| `repeat` | 可重复任务每次接取开启新周期，奖励收据每个任务只保留最新周期的一张防重 |
| `interactionEvent` | 确认门任务显式指定承接点击/靠近的近身事件；由 `script-complete` 结算，取消确认后保留再次进入资格 |
| `itemCompletion: "equipped-item-shortcut"` | 有序目标的穿戴快捷满足例外；常规物品目标随背包真实数量动态升降（数量减少可从 `ready` 退回 `active`） |
| `handoverItems` / `onAcceptItems` | 交付扣除（固定 `quantity` 或 `all-matching`）与接取发放；奖励按主角职业分支选择 |
| `rewards.items[].classIds` | 职业分支奖励必须覆盖该装备 `equipment.classes` 里的所有可玩职业；新增职业时逐条补齐按职业分支发装备的任务，测试见 `tests/quest-lancer-rewards.test.ts` |
| `places.available` / `places.ready` | 可接取 / 待交付任务允许出现的地图；任务槽与头顶图标按此门禁，同款 NPC 的复制图不会串任务 |

- **标识稳定性**：任务 `id`、目标 `goals[].id`、事件 `id`、脚本名与节点 `id`、摆放与敌怪落点 `id`、舞台世界实体绑定以及 `flag`/`choice` 标识均写入存档恢复引用，正式内容只新增不改名；若改写标识或恢复口径（含给已有任务增删目标、改变目标类型/目标/数量），必须递增 `SAVE_FORMAT`，旧版本存档不再读取（见 [本地存档与云存档](save-and-cloud.md)）。
- **角色摆放条件必填**：`campaign.json` 中角色摆放的 `condition` 不得省略，常驻显示显式写 `{"type":"always","value":true}`；`mapEntryPlacements` 在每次进图时采样，满足条件的实体以 `scope: "visit"` 加入本次访问（如 489 号露娜评价任务），离图清理。
- **三层世界归属模型（方案 B）**：全战役 422 任务与 1198 脚本全部解耦，正式剧本只产出语义剧情事实（任务状态、事件完成、遭遇胜负、标志与选择），不向世界写入命令式摆放、显隐或刷怪状态；正式内容契约由 `validateDeclarativeWorldContract` 在构建与加载双端强制门禁，拒绝在脚本中回流已迁移的 8 类命令式世界命令、拒绝 `authority: "registered"` 使用无条件 `always` 或在 `appear` 动作中绑定 `worldEntityId`，以及在标记、摆放标识或舞台绑定中残留旧前缀 `quest-npc-located-*`（脚本内仅保留 `remove-enemy` 战斗中途撤怪、`actor-appearance` 外观伪装与 `party-buff` 增益三类即时世界命令）：
  1. **第一层（进度驱动声明式状态与按需物化）**：所有跨访问持久化世界变化（路障、铁门、开关、祭坛、13 个 BOSS 宝箱、478 处剧情与迁徙摆放——其中 384 处 `registered`、94 处 `story`，零冗余 `npc` 覆盖——159 条静态实体显隐规则 `campaign.entityRules`、16 处阶段性剧情敌怪落点 `campaign.enemyPlacements`、111 条静态刷怪档位规则 `campaign.enemyRules` 与 3 条剧情物品掉落条件规则 `campaign.itemDropRules`）全部声明在 `campaign.json` 中（`parseMap` 禁止静态地图 JSON 声明 `entity.condition`），由 `SessionWorldRules`（`src/domain/session-world-rules.ts`）建 O(1) 静态索引并在运行时直接由 `(Quests, CompletedEvents, Encounters, Flags, Choices, Party)` 投影（含在队剧情伙伴声明式屏蔽同图 NPC 副本）；`SAVE_FORMAT` 为 101，读取规则见 [本地存档与云存档](save-and-cloud.md)。正式世界实体可见性统一收口在纯函数 `isWorldEntityVisible`（`src/domain/world-entity-visibility.ts`，综合 `isActorVisible`、`visible`、宝箱开启/淡出与古剑拔取），`world-entry.ts` 与 `WorldStoryProjectionSync` 仅按需物化当前可见实体并在条件翻转时增量创建/销毁（`baseEntities` 仍保留完整访问随机结果供存读档复现，`captureStoryScene` 为未物化实体输出轻量不可见记录以兼容舞台 `worldEntityId` 绑定，`planMapVisuals` 同步按显式可见实体收窄进图预载）；`WorldStoryProjectionSync.refreshStateSignature` 按当前地图条件依赖按需纳入 `bag.revision` / `money` 与 `party.activeRevision`、`chestFades.size`，保持拾取金币与普通物品零 NPC 重扫。
  2. **第二层（遭遇作用域阻挡）**：全战役 191 场剧情锁定战场中带空气墙/路障的 145 场（共 2022 条）全部挂在 `StoryEncounter.barriers` 上，随 `encounter.status === "active"` 自动投影（绕过 `absent-actor`/`located`），战斗胜负或被后继事件结清时自动撤除，零跨脚本 `remove-character` 清理。
  3. **第三层（纯舞台瞬态）**：过场演员与演出期视觉摆件只活在 `StoryStageScene` 内，全部舞台显隐动作统一使用 `appear`（支持 `scenery` / `flip`）、`show` 与 `leave`；`StoryDirector` 提交节点时启用 `skipStageBindings: true`，绝不把舞台差量反写进 `StoryWorldState`，且 `WorldCombatSnapshotCoordinator.adoptStoryPositions` 对存活战斗单位仅采纳位置与朝向（固定 `enabled: true`）。
  4. **内容契约与引擎底层能力边界**：上述禁令作用于正式内容源文件与加载校验；引擎底层（`story-world.ts`）保留通用 `StoryWorldCommand` 执行原语，运行时实时玩法通过 `scope: "visit"` 临时投放与移除（残血捕捉目标 `quest-target:*`、神灯商人 `lamp-merchant-*` 与唯一进图采样摆放 `review-invitation-37`）。
- **选择事件计数**：`choice` 事件按选择标识的**写入次数**（`choiceWriteRevision`）触发，同一选项再次选中仍产生新发生；一次选择只消费一条选择事件。
- **任务阶段地图门禁**：`session-quests.ts` 对 `available` 状态的任务按 `places.available` 过滤地图，对 `ready` 状态的任务按 `places.ready` 过滤地图；声明了 `interactionEvent` 的任务严格以事件地图为准（非事件地图直接拦截，不再回落 `places.ready`）。每座城都摆着的同款 NPC（如路障）只会在交付剧情所在地图亮任务图标，避免在别处交付后被后续剧情拉回原地图。条件门控的 `authority: "registered"` 声明式迁徙摆放（经 `SessionWorldRules.isRegisteredPlacementActive` 判定）及运行时放置实例不受 `places.ready` 地图门禁，按剧情当前所在位置交付；地图原生静态复制实例与常驻居民仍受门禁。`Session.npcQuestSlot` / `marker` / `markerActor` 与 `nearEvent` 一致支持显式 `mapId`。多地图合法交付的任务必须把每个交付点都写进 `places.ready`。

### 内容归属与关联字段

任务、事件、脚本的归属关系直接写在 `campaign.json` 里，不靠命名约定或运行时反查。除可选的 `storyRole` 外，以下字段全部必填；没有关联时显式写空数组，不省略。

| 实体 | 字段 | 含义与规则 |
|---|---|---|
| `CampaignQuest` | `groupId` | 所属任务组 ID，必须正好出现在该组的 `questIds` 中 |
| `CampaignQuest` | `eventIds` | 推进事件 ID 数组，按 ID 排序；等于所有 `questIds` 包含本任务的事件 |
| `CampaignQuest` | `storyEventIds` | 剧情归属事件 ID 数组；和 `event.storyQuestIds` 双向一致 |
| `CampaignQuest` | `nextQuestIds` | 后续任务 ID 数组，按 ID 排序；等于所有 `next:<本任务>:<目标>` 链式脚本的目标 |
| `StoryEvent` | `questIds` | 事件条件与脚本里引用到的全部任务 ID 数组，包含接取、完成、`script-ready`、`quest-popup` 与条件引用 |
| `StoryEvent` | `storyQuestIds` | 剧情归属任务 ID 数组；用于不直接推进任务的世界场景，和 `quest.storyEventIds` 双向一致 |
| `StoryEvent` | `storyRole` | 可选 `world`；表示没有任务归属的世界事件，此时两个任务数组都为空 |
| `StoryScript` | `owner` | 脚本归属，四种形态见下 |

两层关联：

- `questIds` / `eventIds` 是机械引用。事件条件或脚本里真的接取、完成、`script-ready` 或弹窗某个任务，才进这一层，由校验器自动比对。
- `storyQuestIds` / `storyEventIds` 是剧情归属。世界场景可以不直接推进任务，但剧情上属于某个任务；这一层人工标注，和机械引用不重叠。
- 两条数组都按 ID 排序去重。删掉一边不改另一边，`validate:content` 和 `story:audit` 都会失败。
- 确实只是环境演出、没有任务归属的事件写 `storyRole: "world"`，审计按世界事件处理。

世界事件清单（`storyRole: "world"`，共 82 条，无任务归属，在工作台聚合成 9 个主题世界剧情组）：

| 主题分类 | 数量 | 涵盖内容 |
|---|---:|---|
| 终局与片尾 | 3 | 主线终局逃亡途中尤希娅回忆、贝伦多揭示凯恩身世与结局演出、片尾演职员表 |
| 凯恩的记忆 · 入口与跨层传送 | 25 | 记忆之门开启与首次进入演出、5 处记忆之门入口近身交互、各层跨层传送选择与取消分支 |
| 凯恩的记忆 · 第 1 层 | 8 | 艾丽尼娅出发确认与拒绝、3 场记忆首领战后剧情、通往第 2 层祭坛的确认/拒绝与入口 |
| 凯恩的记忆 · 第 2 层 | 8 | 艾丽尼娅出发确认与拒绝、3 场记忆首领战后剧情、通往第 3 层祭坛的确认/拒绝与入口 |
| 凯恩的记忆 · 第 3 层 | 8 | 艾丽尼娅出发确认与拒绝、3 场记忆首领战后剧情、通往第 4 层祭坛的确认/拒绝与入口 |
| 凯恩的记忆 · 第 4 层 | 8 | 艾丽尼娅出发确认与拒绝、3 场记忆首领战后剧情、通往最终层祭坛的确认/拒绝与入口 |
| 凯恩的记忆 · 最终层 | 8 | 艾丽尼娅出发确认与拒绝，以及卓拉德、费罗赛普妮、黑暗的影子 3 场挑战与战后剧情 |
| 流放之地 6–7 层机关与锁门 | 8 | 6 层封门发现与 3 扇紧闭大门开锁（配合 3 条 `campaign.itemDropRules` 钥匙掉落规则）、7 层机关发现与 3 个未知开关 |
| 其他世界路障与空白事件 | 6 | 4 条跨任务章节封锁路障（第 1 章地下训练场 1 封锁区、哈怒恩丛林 1 与 3 圣周封锁、德普尼恩关口），以及序幕后空事件与哥布林根据地 3 监狱旁空白近身触发 |

需要定位具体条目时，用 `jq -r '.events[] | select(.storyRole == "world") | .id' public/content/campaign.json` 查完整清单。

脚本 `owner`（`ScriptOwner`）：

```ts
type ScriptOwner =
  | { kind: 'event'; event: string }
  | { kind: 'quest'; quest: string; role: 'offer' | 'complete' }
  | { kind: 'quest-chain'; from: string; to: string }
  | { kind: 'shared'; owners: Exclude<ScriptOwner, { kind: 'shared' }>[] };
```

- `event-*` 脚本：`event` 指向唯一一条 `script` 引用它的剧情事件。
- `offer:quest-X` / `complete:quest-X`：`quest` 指向任务 X，`role` 区分接取与完成。接取脚本还要与任务的 `offerScript` 对上；完成脚本允许任务的 `completeScript` 不指向它（例如只由任务链或事件调用的完成脚本），归属仍然明确。
- `next:quest-A:quest-B`：`from` / `to` 指向任务链两端，并校验脚本确实接取了 B。
- `shared`：`owners` 列出被多处共用的脚本的全部归属；校验器保留这种形态，但正式内容现在没有共用脚本。
- 没有 owner 的脚本直接判校验失败，不靠命名猜。

双向一致性由 `story-ownership-validation.ts` 在内容加载与构建时强制：

- `event.questIds` 与所有 `quest.eventIds` 互为反向并集，任一边改动而另一边未改都会失败。
- `event.storyQuestIds` 与所有 `quest.storyEventIds` 互为反向并集，且不能和机械引用重复。
- `quest.groupId` 必须出现在唯一的 `questGroups[].questIds` 里，组侧 `questIds` 也必须包含该任务。
- `quest.nextQuestIds` 必须与 `next:` 链式脚本的目标一致。
- 脚本 `owner` 必须与脚本名前缀，以及父级 `event.script` / `quest.offerScript` / `quest.completeScript` 引用一致；引用的任务或事件必须存在。
- 演出不单独建表：`脚本名/节点名` 就是演出 ID，节点属于脚本，脚本有 owner，因此“演出 → 脚本 → 任务/事件”的链条完整可追。

查询与审计：

```bash
npm run story:map -- --quest quest-301      # 推进事件、剧情事件、后续任务、接取/完成脚本与节点演出
npm run story:map -- --event event-5        # 推进任务、剧情归属、脚本、owner、节点与舞台
npm run story:map -- --script complete:quest-301
npm run story:map -- --group native-group-152
npm run story:map -- --format mermaid       # 实线是推进关系，虚线是剧情归属
npm run story:audit                         # 归属校验；结构统计不作为错误
```

剧情归属由内容作者逐条标注，不按地图硬匹配；机械引用与剧情归属都靠校验器守住。

### 任务日志排序

玩家任务日志（`ui/panels/quest-panel.ts`）保持原来的单列表：主线组在前、支线组在后，各自按任务在 `campaign.quests` 里的位置排列。

### 任务剧情工作台

改任务对白、世界事件或表现形式前，先打开任务剧情工作台看全貌。开发服运行 `npm run dev` 后访问 `http://localhost:4003/tools/warrior-viewer/quests.html`。

工作台覆盖全部 422 条正式任务（主线 317、支线 105，按 `campaign.quests` 正式游玩顺序从 `#1` 编号到 `#422`）以及 9 个主题世界剧情组（汇聚全部 82 条 `storyRole: "world"` 世界事件，并按事件条件自动关联 3 条 `campaign.itemDropRules` 钥匙掉落规则），合计精确覆盖 `campaign.events` 全部 859 条事件（零遗漏、世界组零重复归属）。选中正式任务后，右栏用可折叠剧本卡片分成六块：

1. 任务头：序号、任务名、任务组、主线或支线、是否可重复、完成方式。
2. 一眼看全：接取方式、任务目标、交付方式、奖励、发布人和交付人、开放条件，以及完整三段地点（可接取地点、进行中地点、待交付地点）。
3. 任务文本：日志说明、追踪提示、进度文本、作者完成台词和完成台词接入状态。
4. 按真实游玩时间线排布的四段剧情：接取剧情 → 途中推进与关卡事件（合并 `eventIds` 与 `storyEventIds` 中的途中项，按事件/遭遇战/标记依赖做稳定拓扑并按自然序号排序，用徽章区分「推进事件」「关卡场景」「可重复」）→ 交付剧情 → 交付后剧情（仅存在任务 `completed` 后触发且未并入交付卡片的事件时展示）。
5. 前置任务、后续任务和同组任务，按任务名跳转。
6. 缺口提示：只统计真正待补全的对白与流程缺口——没有专属接取对白、没有专属交付对白（若任务走默认交付人交付但存在条件要求该任务 `completed` 且含对白的 `source: "quest"` 即时后续事件，则归入交付卡片「完成后触发」而不误报交付缺口），以及任务意外缺少交付人与完成脚本而停在待交付；进度文本（仅内部占位）与完成台词不计入缺口。当前 422 条正式任务工作台缺口已全部清零，补齐的对白数据包由 `tools/quest-dialogue-packs/` 维护并经 `node tools/apply-quest-dialogues.ts --check` 保持幂等。

选中世界剧情组后，右栏展示覆盖地图、事件数、对白行数、可重复触发数、关联的 `campaign.itemDropRules` 掉落规则（掉落物品、数量与中文触发条件）以及按依赖拓扑与自然序号排布的可折叠事件卡片。

完成台词按六种状态显示：已作为 NPC 对白写入交付剧情、已作为系统旁白写入交付剧情、已作为黑幕旁白写入交付剧情、原文未逐字出现使用改写版、没有登记完成台词、尚未接入。前四种说明这条台词已经决定好去向；「尚未接入」只应出现在分类清单里还没处理的任务上。剧本卡片说话人标签同步区分「系统旁白」（`narration`）、「黑幕旁白」（`screen`）与无说话人兜底「旁白」。

触发方式、接取对白、途中推进与关卡事件、交付对白与全部语义标签都从脚本命令和 `campaign.json` 内容图谱自动反查推导，不靠命名猜测：接取与交付分别扫描 `accept` 与 `complete` / `script-complete` 命令；全部 181 个剧情标记（`flag`）、遭遇战元信息（地图、敌人与战斗封锁场地）、`source: "near"` 近身交互（带地图名及同图多机关编号）、无显式 `event.map` 的前置事件、`world.map` 地图条件、`exp-give` 以及三类即时世界命令（`remove-enemy` / `actor-appearance` / `party-buff`）均推导为玩家可读中文，不退化为「这个剧情印记」「一个剧情印记」「战斗中触发」「世界状态符合要求」「场景物件发生了变化」「一段前置剧情」等低信息文案。

左栏搜索覆盖任务名、人物名、地图名、交互对象、掉落物品和对白正文，提供 `全部 / 主线 / 支线 / 世界剧情` 四项筛选（`全部` 态搜索同时命中世界剧情组并以独立分隔区展示）；URL 哈希 `#1`–`#422` 记住当前正式任务、`#world-<组键>` 记住当前世界剧情组。全量 422 条任务与 9 个世界剧情组（含掉落规则）均保持零内部 ID 泄露，不显示 `quest-*`、`event-*`、`npc-*`、`enemy-*`、`map-*`、`story:*` 等内部 ID 与文本控制码。

工作台只读：它不修改 `campaign.json`，也不影响游戏运行时。要改任务、对白或演出，仍然编辑 `public/content/campaign.json`，刷新页面即可看到最新内容。页面源码是 `quest-model.ts`、`quest-format.ts`、`quest-script.ts`、`quests-main.ts`、`quests.html` 与 `quests.css`，职责见 [tools/warrior-viewer/AGENTS.md](../tools/warrior-viewer/AGENTS.md)，回归测试（含 859 事件与 3 掉落规则全覆盖、零退化文案与零内部 ID 泄露不变量）用 `npm test -- tests/quest-workbench.test.ts` 运行。

同目录另设「剧情改动工作台」（`http://localhost:4003/tools/warrior-viewer/story-changes.html`，通过顶部 `.workbench-tabs` 与其余五个工作台互通）：由 `tools/generate-story-changes-baseline.ts` 从原版基线（`7f5578b6`）与重构前基线（`5e356d69`）提取只读快照 `story-changes-baseline.ts`，运行时实时读取 `public/content/*.json` 并在双栏对照卡中写明「原版是啥」与「现在咋改的」，覆盖全部 271 条改动任务（主线重构 37、凯恩的记忆重构与勘误 26、终局任务链 14、单次支线重构 43、融合器台词润色 9、前置对白/演出/奖励/完成台词补全 142，其中 132 条核心改造配有独立人工对照摘要，54 条仅接入完成台词默认折叠勾选可看）与 5 项世界机制迁移，支持分类筛选、关键词搜索、直接展开新增/改写剧本卡片及一键跳往 `quests.html#<序号>` 查看完整时间线。基线一致性用 `node tools/generate-story-changes-baseline.ts --check` 验证，回归测试用 `npm test -- tests/story-changes-workbench.test.ts` 运行。

## 3. 演员身份（`ActorRef`）、来源（`authority`）与舞台隔离

`characterId` 只是“人物外观/角色编号”，不是唯一实例键（同图可有两个同编号士兵）。场景快照的每个演员直接携带 `ref`，由 `src/domain/actor-ref.ts` 按作用域编码：
- 地图实体：`world` + `map` + `entityId`
- 队伍成员：`party` + `memberId`（主角为 `player`，剧情伙伴为 `story-<伙伴ID>`）
- 战斗敌人：`combat` + `map` + `encounterId?`（静态怪省略）+ `enemyKey`
- 剧情临时演员：`story` + `runId` + `instanceId`

非 `world` 身份的演员需要把位置写回正式世界时，额外携带 `placement`（`map` + `entityId`）；身份与写回目标是两个字段，不再用 `worldEntityId` 兼任。`planScene()` / `diffSceneActors()` 直接读 `actor.ref`，不再逐层适配。

每个地图实体与舞台演员携带 `authority`（内容编译期在 `parseCampaign()` 按显式字段或旧 ID 约定解析一次；运行期只读字段，不再拼前缀判断）：
- `registered`：剧情位置登记（角色在本图的正式副本）
- `npc`：普通任务 NPC
- `story`：仅属于本次演出的临时演员（不写回正式世界；需永久改变正式实例时在 `stage.cast[]` 同时填 `worldEntityId`）
- `static`：地图原生静态物件
- **常驻与剧情实体的摆放归属**：地图上的常驻 NPC、迁徙 NPC、开关、路障、BOSS 宝箱与锁区道具统一写在 `campaign.placements`（或进图采样的 `mapEntryPlacements`），静态物件的显隐写在 `campaign.entityRules`，战斗锁区空气墙挂在 `StoryEncounter.barriers`。脚本演出通过 `world` 绑定复用现成实例，或以纯舞台临时演员播放；`validateDeclarativeWorldContract` 禁止在脚本 `node.commands` 中回流 `place` / `remove` / `hide` / `show` / `remove-character` / `actor-visibility` / `enemy-location` / `enemy-availability`，禁止 `quest-npc-located-*` 作为标记或实体/舞台绑定标识出现，并由 `validateEncounterDeclarativeExclusivity` 强制校对三类遭遇战等待期互斥不变量：(a) `waitEncounter` 之前在舞台上 `leave` 且带 `worldEntityId` 的角色，其同图 `campaign.placements` 或匹配静态 `campaign.entityRules` 必须在对应事件 `waiting` 期间求值为隐藏；(b) 同图条件引用战前刚接取任务、且与舞台离场角色共用 `actor` 的摆放必须在事件 `waiting` 期间隐藏；(c) 与遭遇战刷怪共享 `enemyId` 的同图 `campaign.enemyPlacements` 不得在事件 `waiting` 期间必为激活。

`planScene()` / `assertScenePlan()`（`scene-plan.ts`，导出 `PlannedActor`）从场景快照派生只读演员计划；`actor-census.ts` 的 `actorInstanceKey()` 把 `world` 身份或 `placement` 按世界实体算重复，其他身份按 `ref` 算，在舞台、检查点与读档边界强制拒绝重复可见实例。
- **舞台点名机制**：舞台只绘制主角与本幕 `cast` 显式点名的演员；正式世界的召唤物一律不进舞台，未被点名的佣兵和剧情伙伴留在正式世界。同时声明 `memberId` 与 `characterId` 时由队伍成员接管，同图旧 NPC 副本由 `SessionWorldRules` 按在队状态声明式屏蔽，离队后恢复显示；节点执行 `party-leave` 则保留为地图 NPC。
- **临时隐藏（`stageHidden`）**：`cast` 声明 `visible: false` 且本幕稍后有 `appear` / `show` 的角色，开场先在舞台快照中临时隐藏地图现成实例，出场或 `resolveStoryScene` 显式可见重绑时清除标记，绝不写回正式世界。
- **收放武器（`town-pose`）**：只覆盖主角站立/行走姿态并局部刷新主角外观（`refreshActorAppearance`），同图未设 `resetActors` 的分镜保留，真实换图或舞台声明 `resetActors: true` 时恢复地图默认。
- **左右镜像（`flip`）**：地图实体与舞台 `appear` 动作的 `flip` 字段（`scenery` 摆件同样适用）都表示「这个摆放点要水平镜像」。四向角色用它表达朝东；只有一张贴图的躺床人物、灯和火把则靠它真正翻转画面。演员定义的 `sharedFacingArt: true` 显式声明四个朝向复用同一张贴图，`clipMirrored` 只读这个标记，`parseWorld` 校验它与东西向 `idle`/`walk` 素材一致。剧情摆放省略 `flip` 时沿用演员已有值。
- **换装演员剧情姿态（`wardrobe.storyPoses`）**：主角与已入队伙伴在舞台执行 `look-around`、`cry`、`give`、`pick-up`、`fall-down`、`lie-down`、`lie-side` 等剧情姿态（含保持姿态期间 `face` 转向与跳过后 `flushStage` 补画）时，经 `StoryStageScene.prepareActorClip` / `showStage` 按当前实时装备单条合成纸娃娃贴图，全程保留头盔/面具、盔甲与披风装扮。开场后才入队的队员开场时只有基础外观，`StoryPresenter.execute` 会在其下一次非跳过动作前经 `refreshPendingMemberAppearances` 补合成实时穿戴，避免中段整段裸装。

## 4. 跳过剧情、世界交互与区域阻拦

- **跳过只省表现、不省逻辑**：按下跳过后，`StoryPresenter` 中止在途贴图/走位等待（在 `refreshPendingMemberAppearances` 途中触发跳过时也会先切入逻辑模式再执行当前动作），后续节点只推进逻辑舞台快照（含 `retainPlayerPosition: true` 跨图返回时沿用缓存逻辑舞台、走位终点按真实舞台地形 `storyWalkOrigin` 解析，音乐切换与停音照常执行）；遇到 `choice` 或 `quest-popup` 前，先收起旧对白框、挂起跳过黑底（`setSkipBackdrop`，不遮挡弹窗层），调 `flushStage` 按逻辑快照补齐资源并画出当前帧（渲染异常时仍保持跳过态），撤黑底后再弹出交互框。
- **世界交互距离与优先级（`domain/interaction.ts`、`domain/chests.ts`、`scenes/world-scene.ts`）**：
  - 正式世界与测试驱动共用 `resolveWorldEntityInteraction` 统一交互分流（宝箱、泉水、服务面板、商店与剧情优先级；任务槽按 `mapId` 与实体 `characterId` 判定，`objective` 统一走 `session.canInteract`），可见实体过滤共用 `projectVisibleMapEntities`，`quest-e2e-navigation.ts` 的缓存键包含宝箱与古剑修订号；`story-headless-*` 只保留声明式索引。
  - 交互前角色自动转向目标，**朝向不参与能否交互的判定**；
  - 距离门槛（由 `domain/chests.ts` 统一判定）：宝箱与古剑按脚点曼哈顿距离 `<= 24px`；其余人物与泉水先判脚点曼哈顿 `<= 24px`，超出且目标带碰撞盒时再按 16×16 玩家脚盒与目标碰撞盒的轴向间距和（`bodyGap`）判定——商店、旅店与神灯商人（`lamp`）隔柜台 `<= 32px`，普通人物与泉水贴身 `<= 8px`；开宝箱（`openChest`）与喝泉水（`drinkSpring`）还须满足脚盒间距 `canReachChest <= 48px`（直接点击宝箱只检 `<= 48px`，按键交互同时检 `<= 24px` 与 `<= 48px`）；
  - 选人先比距离，同距离比优先级档位：`0`（推进任务目标或待交付）> `1`（头顶有任务图标或存在就绪 `source: 'near'` 近身事件）> `2`（宝箱、泉水、古剑/可调查物件、普通服务/商店/闲聊）；
  - **近身事件（`source: 'near'`）与未完成 `talk` / `interact` 任务目标**：近身事件走路经过不自动弹窗，由按键/点击 `WorldScene.interact()` 主动触发（多张地图共用同款人物或祭坛时，事件必须显式声明 `map` 防串图）；进行中的 `talk` / `interact` 任务目标（如悲鸣要塞 2 层号角、山寨地下开关）在目标完成前由 `Session.marker()` 返回 `'talk'`（`ActorMarker` 优先级为 `ready` / `available` > `talk` > `active`），与就绪近身事件共用头顶 `minimap-talk` 对话气泡（`assets/ui/minimap/talk.png`）和小地图 `minimap-interact` 交互圆环（不进 `updateTasks`），目标完成后清除或回落到 `active` 任务槽。`Session.markerActor()` 只把 `ready` / `available` / `talk` 算作可交互对象，纯 `active` 槽只保留头顶图标，不因任务标记进入交互候选；带自身 `description` / `hint` / 商店服务的 NPC 仍可像普通对象一样交互。任务进行中不再把 `progressText` 作为 NPC 台词，NPC 只说自身的 `hint` / `description`，任务进度以任务面板的目标计数为准。
- **区域阻拦、出口重武装与舞台收尾（`navigation.ts` / `world-triggers.ts` / `story-commit.ts`）**：
  - 区域触发用闭线段扫掠脚底碰撞盒（`segmentOverlapsFootRect`，定义在 `domain/navigation.ts`），防掉帧大步长漏判 16px 窄条带；扫掠的每个命中采样点若脚底矩形正压在可见实体障碍（路障、栅栏、NPC）里，则不算踏入，避免贴着障碍切角时误触发它背后的剧情区；重叠区域中新剧情优先于已播过的可重复剧情；正式世界进图出口经 `ExitTrigger`（`domain/navigation.ts`，开启 `arrivalGuard`）累计走过 `80px` 重新武装，且 `WorldScene` 的 `entryInputGate` 要求方向键回中一次才触发；
  - `WorldScene.activeStoryRegions` 由 `world-scene.ts` 与 `world-combat.ts` 联合约束非受控队友与友方召唤物的跟随、追击、冲锋/背刺位移、召唤生成与复活落点，**严禁非受控单位提前踩入待触发剧情区或越过阻拦带**；
  - 常规舞台收尾交还控制权时默认归还 `'player'`（主角倒地时前置 10% 生命复苏命令，实现在 `domain/story-commit.ts` 的 `storyCommitCommands`），并由 `story-presenter.ts` 捕获的 `baselineLocation` 交 `WorldScene.projectStoryWorld` 判定阻拦回退点；
  - **首领战挂起结清**：含 `waitEncounter` 的首领战若被后续残血/击败/切图事件（如 `health-below-30:`、`defeat:`）接手收尾，`findSupersededWaitingEncounters`（`domain/story-runtime.ts`，由 `session.ts` 调用）在同一提交内按不动点自动以 `won` 结清挂起运行，防止残留 `waiting` 阻塞后续检查点；
  - **团灭败退结算**：玩家全队阵亡时，`WorldScene.handleCombatDefeat` 对当前地图进行中的剧情遭遇调用正式 `director.encounterResult(id, 'lost', 'result:<id>:lost')`，走剧本 `battle-lost` 分支并把遭遇 `lost` 状态、事件完成记账与等待运行清退写入会话；结算结果会合入内存检查点，检查点恢复与团灭面板读档都保留这份败退进度，让重试事件在恢复后照常可见；
  - **战斗后的舞台重新声明**：`waitEncounter` 节点结算后，下一段演出节点必须显式声明 `stage` 和本幕所需的 `cast`。`story-performance-validation.ts` 把战斗视为本次舞台结束；运行时在等待期间保留旧舞台只是实现细节，不作为内容复用契约。

## 5. 三层内容校验与任务定义契约门禁

内容校验分三层递进（开发服务、测试与构建共用）：
1. `content-validation.ts`（统一编排门面，协同 `validation-primitives.ts`、`battle-schema-validation.ts`、`battle-validation.ts`、`item-catalog-validation.ts`、`ui-skin-validation.ts`、`world-campaign-validation.ts` 与 `domain/drops.ts` 的 `parseDrops`）：按领域分组完成单文件字段类型/枚举/数值范围（含安全整数奖励上限与 `QuestBook` 对齐）、角色摆放必填 `condition`、锁定装备与 `storyEquipment` 精确相等、`interactionEvent`、职业分支任务奖励全职业覆盖与装备职业匹配、物品/商店/衣柜/伙伴与掉落等基础跨表校验；
2. `content-relations.ts` + `story-reference-validation.ts`：跨文件地图、出口、人物、敌人、音效、剧情脚本引用一致性，`storyActions` 递归展开 `parallel`，校验 `event.near`、`scope: 'visit'` / `mapFromStage` 多图近身作用域、`mapFromStage` 遭遇舞台地图匹配与生成坐标、`item-drop`/`remove-enemy` 地图与坐标，以及 `validateInteractiveFacilityBoundaries` 禁止近身事件、`interact`/`talk` 任务目标、任务发布/交付或实体 `objective` 绑定可开启宝箱（`actor.chest`）与泉水（`spring: true`）；
3. `story-performance-validation.ts`：全分支舞台演员可达性、不可达脚本节点检测、未定位世界绑定演员多候选起点走位路径校验、`travel`/`waitEncounter` 后舞台重置并要求后续节点重新声明舞台、`appear` 地形/道具落位校验及并行动作汇合校验（调用深度上限同为 32 层）。

任务定义静态契约按运行时语义判断交付现场：任务有完成事件时，完成事件的触发地图、声明落点或脚本舞台覆盖 `places.ready` 即视为在交付地点结清；`authority: "registered"` 的剧情迁徙摆放按运行时规则不受 `places.ready` 地图门禁；`interactionEvent` 的完成命令可以落在由交互脚本写出的选择值触发的后续事件里。契约仍不证明完成事件条件在整条任务链里可达。

行为契约与全量自动化校对分两档执行（全部仓库自包含，不依赖外部目录）：
- **Tier 1 快速日常门禁（`npm run audit:story:fast`，约 40 秒）**：静态三层校验 + `audit:stage-maps` + 任务阶段地点审计（`tools/derive-quest-places.ts` 与 `tests/quest-places.test.ts`，按地理连通、出口/摆放条件、支配关系与事件舞台确保 422 个任务的 `places.available` / `places.ready` 不混入跨阶段地图）+ 演员台账/cast/舞台动作审计（`story-actor-ledger.test.ts` 用源文件哈希与硬不变量替代仅靠自产哈希；源内容变化后用 `node tools/audit-story-actors.ts --update` 显式刷新）+ 行为契约快照比对（`tools/audit-story-contract.ts` 对照 `tests/fixtures/story-contract-snapshot.json`，只锁任务前置/交付图/后续链/分职业奖励与事件/舞台地图/走位终点/关键命令，纯对白润色零噪音；确认有意变动后用 `npm run audit:story:contract -- --update` 刷新基线）+ 422×7 职业奖励矩阵（`story-quest-matrix.test.ts`，期望金币/经验/物品独立计算，坏种子覆盖金币、经验、奖励物品与职业分支）+ 跨图负向门禁/取消重入/缺前置早点交互/近身路障跨图隔离矩阵（`story-negative-matrix.test.ts`）+ 1198 脚本 / 1113 舞台跳过终态等价与跨图落图契约（`story-playback-invariants.test.ts`，与演出器共用 `src/domain/scene-delta.ts` 的 `collectStoryWorldChanges`）。旧主线/演出/支线/任务段集成测试已去掉 `force*`、直接 `Session.accept`/`complete`、`adoptRuntime`、`item-give`、直改背包与瞬移：内容值保留为纯静态断言，唯一机制用合成小世界的规则测试覆盖（`quest-overhaul-phase12-rules.test.ts`、`quest-overhaul-phase34-rules.test.ts`、`quest-side-mechanics.test.ts`、`quest-environment-rules.test.ts`、`story-payment-gates.test.ts`、`story-implicit-actors-rules.test.ts` 等），quest-184 演出场景从合法存档 `hook-5-rinoen-arrival` 继续真实交互。`tools/lint-code.ts` 的 `no-fake-story-state` 门禁禁止使用场景驱动器的测试直接调用剧情状态接口，使用场景驱动器的纯 API/规则测试必须在 `STORY_RULE_TEST_ALLOWLIST` 逐条登记理由，未使用场景驱动器的规则/界面单测必须在测试名和断言上明确是规则或界面测试；`force*` 棘轮只保留 3 个 QuestBook API 契约单测文件共 17 次；`test.skip`/`only`/`todo` 与 `{ skip: true }` 被禁止。
- **任务段存档与发版门禁（`npm run audit:story:full` / `npm run release:story`）**：叠加任务定义静态契约、任务段存档回归、机制与存读档回归及生产构建；带 `// @playthrough-sim` 标记的模拟真实游玩测试不会被 `npm test`、`test:all`、`test:affected`、`audit:story:full` 或 `release:story` 自动选中，只在用户明确要求时通过 `npm run test:story-playthrough`、`npm run story:playthrough` 或 `npm run audit:story:matrix` 启动；`audit:story:fast` 还运行 `story:generators-check`（`integrate-sequel.ts --check`、`apply-quest-dialogues.ts --check`、`generate-story-changes-baseline.ts --check`、`derive-quest-places.ts --check`），防止手改生成物被下次生成覆盖。
- **自动通关与玩家路径核验**：`tests/support/playthrough-harness.ts` 在真实 `Session`、`StoryDirector`、`GameUI`、剧情演出逻辑、遭遇战与寻路规则上执行玩家动作原语，不调用 `forceAvailable`、`forceProgress`、`installTrustedState` 或 `kind:'place'`。`tests/support/playthrough-oracle.ts` 用独立预期检查 `I-01` 至 `I-13`（路径与出口、交互优先级、投影一致、战斗与 30% 捕获、主线可推进、舞台唯一演员、待入场、说话人与资产、走位、跳过等价、演后清场、安全落点、覆盖台账）；纯逻辑校准与独立台账基准在 `tests/story-oracle-calibration.test.ts` 中默认运行，真实宿主适配器用例在 `tests/playthrough-oracle.test.ts` 中随模拟测试运行。`tests/support/playthrough-oracle-runtime.ts` 把无头宿主可诚实观测的内联检查接到规划器边界：稳定状态去重后核对 `I-03`，任务/事件收尾与路线结束核对 `I-05`，真实交互返回的命中实体与 finalized actionKind 核对 `I-01`/`I-02`，`weaken-enemy` 真实血线与 `quest-target` 投影及当前地图战斗目标核对 `I-04`，仅在显式 `oracleCoverageGate`（CLI 参数 `--oracle-coverage-gate`）时于路线结束核对 `I-13`；必需观察表缺失会生成 `ORACLE_OBSERVATION_MISSING` 并使路线失败，无头宿主无法观测的舞台/走位/跳过/物理体/救援等检查始终列入结果 `oracle.unobserved`，不静默通过。CLI 路线报告同时打印已评估/缺失/未内联断言器账目并写入 `oracle` 汇总。`tests/support/campaign-planner.ts` 自然推进任务与事件，支持 `--class`/`--matrix-classes`（7 职业）、`--complete-side-quests`（途中接取并完成支线与可重复任务第二周期）、`--forks`（选择前稳定检查点重放其余 option，含循环菜单与分叉台账合并；强制选择后有限跟进由选择解锁的 `source=choice` 与近身/区域事件）、`--cover-all-events`/`--max-cover-events`（优先触发条件满足且可达的未完成事件，包括瞬态 `ready`/`active` 任务窗口、即将被关闭的 placement 窗口、纯演出与当前地图事件，并在真实团灭 `lost` 结算后走重试事件）、`--from-save`、`--until-quest` 与 20 个里程碑导出；规划器的 `StateBoundFailureTracker` 与分叉台账只把真实完成的节点和已执行选择计入覆盖；`tests/support/campaign-coverage.ts` 直接由 `campaign.json` 推导期望 ID 集并核对实际执行，故障写入 `.diagnostics/playthrough/issues.jsonl`。真实新局主路线已跑通 `quest-453`，四条结局路线可自然到达 `event-seq-70-end-*`。本轮完整新局（`--complete-side-quests --cover-all-events --forks`）（2493 步、2520 动作、`issues = 0`）一次完成 317/317 主线、422/422 任务、105/105 支线、11/11 重复任务第二周期，覆盖 850/859 事件、251/254 `choiceCases`、189/191 遭遇、6/7 reset、13/13 resetSide、2/2 skipHandover；与同轮定向切片（`event-197/246/266/406`）、第二周期终局跑（`event-547` 与 reset 7/7）、四条结局路线和七职业矩阵合并后，覆盖 859/859 事件、254/254 `choiceCases`、191/191 遭遇、7/7 reset、4/4 endings、7/7 职业；`audit:story:matrix` 是全职业、全路线、支线收尾与选择分叉的夜间/发布前总验，耗时较长，不进 pre-commit；它不等于 100% 覆盖门禁，100% 合并口径来自多次报告用 `--merge-report` 合并 `executedIds`（命令见 `node tools/run-story-playthrough.ts --help`）。DOM 点击链与正式存档落盘恢复由 `tests/story-ui-dom-playthrough.test.ts` 与 `tests/playthrough-save-persistence.test.ts` 覆盖；续篇早期抉择与终局测试通过 `tools/generate-sequel-story-saves.ts` 永续化的合法存档夹具（`tests/fixtures/story-saves/`，含默认线与各早期抉择分支通关、完成/跳过第二章兽人支线 #S33–#S38 的两套续篇进度快照，以及真实分支推进到 #S69 的结局前置档，`--check` 校验 `SAVE_FORMAT` 与契约）继续真实交互；四结局的暗线低情义、冬季优先于真结局、自然低情义冬季、暗蚀 6 未站边与人心 4 边界由这些合法存档真实触发并核对尾声，只有内容规则上不可达的边界（空标记、站边但暗蚀 <6、缺 `sword-reforged`）保留带内容证据的纯规则断言，共享驱动与 `tests/sequel-*.test.ts` 不得直接调用 `Session.accept`/`Session.complete`；无浏览器环境下不验证 WebGL 像素、CSS 布局精度、音频与真机触屏，这些由人工验收。

```bash
npm run audit:story:fast                          # Tier 1：日常改剧情/任务全项校对（含生成器幂等检查）
npm run audit:story:contract -- --update          # 审阅行为契约差异确认无误后更新快照基线
npm run test:quest-contract                       # 任务定义静态契约：全部任务的这一段自己有没有问题
npm run test:quest-scenarios                      # 任务段存档往返：进行中目标与待交付状态恢复
npm run test:story-playthrough                    # 模拟真实游玩测试（仅用户明确要求时运行）
npm run story:playthrough -- --route main --until-quest quest-453  # 自动玩家自然推进主路线并输出覆盖台账
npm run story:playthrough -- --matrix-classes     # 7 职业真实切片、奖励装备穿戴与换装姿态
npm run story:playthrough -- --route true --complete-side-quests  # 真结局 + 途中支线 + 重复任务二周期
npm run story:playthrough -- --route true --complete-side-quests --cover-all-events --forks --max-steps 7000  # 完整覆盖路线（可选事件、瞬态窗口、分叉重放）
npm run story:playthrough -- --route main --until-quest quest-44 --forks  # 选择前检查点重放与 skipHandover 双分支
npm run story:milestones                          # 导出 20 份经过 prepareSavedGame 校验的里程碑存档
npm run audit:story:full                          # 全量静态/任务段/机制审计（不含默认跳过的模拟真实游玩测试）
npm run audit:story:matrix                        # 夜间/发布前全矩阵总验（全职业 + 全路线 + 支线 + 分叉）
npm run release:story                             # 发版门禁：全闭环审计 + 存读档回归 + 生产构建
```

## 6. 支线改造原则（内容设计）

单轴收集或击杀任务本身不是问题；通马桶感来自「一连串单轴任务 + 多张地图往返」。改造时先找有名字、有处境、文本里已有矛盾或关系的侧线，不要只追加对白。

### 五步流水线

1. **读到人的处境**：从任务说明和 `completeText` 找 NPC 的欲望、恐惧、谎言或代价。没有人的处境的任务不强行改造。
2. **找到一句谎言或一个代价**：优先选文本里已有矛盾的任务，例如补给商说“补给早就发过了”，任务却让你再送一趟。
3. **选一个主模板**：一个任务只选一个主模板，不把所有玩法都塞进去。同一批改造要覆盖多种主模板，不能整批套同一个模板。
4. **先删再加**：先删掉无意义返程、重复计数或链上多余一跳，再补场景和选择。
5. **接上一条线**：链式任务要有贯穿物和一次中途转折；用 flag/choice 让第一幕的选择影响第三幕，而不是每幕各说各话。

### 主模板

| 模板 | 玩家做什么 | 现成能力 |
|---|---|---|
| 调查取证 | 任意顺序查看 2–3 处线索，最后做判断 | `interact` 目标 + `placements` + `flag` |
| 交付抉择 | 交任务时选择真相/安慰、宽恕/复仇、揭发/包庇 | `completeScript` + `choice` + `flag` |
| 指名对峙 | 把“击杀多只”换成一次有名有姓的对峙，胜后可杀/可放 | `targetChanges` + 可选 `waitEncounter` |
| 现场结清 | 目标完成后原地收尾，不再折返 | `source:'quest'` 事件 + `script-complete` + `retainPlayerPosition` |
| 交易取舍 | 交东西、付钱/药水替代、或留下部分；不足不锁死 | `branch` + `item-take`/`money-take` + `skipHandover` |
| 竞技场防守 | 进场即战，场地锁住，胜/负分支，败退可重试 | `waitEncounter` + `StoryEncounter.barriers` |

场景调度（`stage`/`cast`/`camera`/`sound`/`effect`/`pose`）是每类都可叠加的表现层，不是独立模板。

### 选择标准

优先改造侧线，且满足：不是可重复的系统性刷子；有名字、有处境的 NPC 和具体地点；当前是单轴收集/击杀或 2 跳以上的直线链；文本里已有矛盾或情绪；能复用现有地图、NPC、物件。

不改造：章节确认门事件、系统性刷子（可重复融合器支线）、纯教程或纯开关交互，以及需要新增地图、角色美术或新引擎字段的任务。主线默认只补表现形式；在不改故事走向、任务链和核心奖励的前提下，允许替换主线推进方式（击杀/收集改成调查、交易、机关、对峙、潜入、护送、仪式或纯对话），但必须同批升 `SAVE_FORMAT` 并刷新契约基线，旧版本存档不再读取（见第 7 节）。

### 标识与存档

- 不改 `quest.id`、`goals[].id`、`event.id`、脚本名与节点 id；新增目标用新 id。
- 给已有任务新增或删除目标、改变目标 `kind`/`target`/`quantity` 都会改变旧档的恢复口径；必须递增 `SAVE_FORMAT`，旧版本存档不再读取。新增一个全新任务不受这条限制。`tools/audit-story-contract.ts -- --update` 会拦截未升格式的目标定义变化。主线推进方式改造同样受这条约束，目标改动与测试必须同批落地。
- 核心奖励保持不变；分支只改对白、flag 与结局文本，避免奖励漂移。
- 改造后的 `completeScript` 要在对应分支保留作者 `completeText`，避免完成台词覆盖倒退。

## 7. 主线表现与推进方式（按节拍）

主线是所有玩家的共同路径，优先补关键节拍，而不是逐个任务加文本。审计显示 249/375 个主线完成时刻已有丰富演出，真正的缺口是第一次遇到关键 NPC、区域转场、结界激活和 BOSS 战后收尾。

### 八条规则

1. **先找节拍**：章节开场、第一次遇到关键 NPC、区域转场、仪式/结界激活、BOSS 战后。节拍比任务重要。
2. **用作者已有的句子做锚点**：`completeText`、前后事件里的对白、任务说明里的原句；不新造设定。
3. **让节拍有物理感**：`stage`、`camera`、`sound`、`effect`、`fade`、`appear`/`leave`，全部用现有资源。
4. **一次只改一个信息或情绪**：让玩家多知道一件事，或多感受到一层关系，不堆设定。
5. **不改故事走向、任务链与核心奖励**：主线默认优先补表现形式；在不改故事走向、任务链和核心奖励的前提下，允许替换推进方式（击杀/收集改成调查、交易、机关、对峙、潜入、护送、仪式或纯对话）。改已有任务目标必须同批升 `SAVE_FORMAT`，并用 `npm run audit:story:contract -- --update` 刷新契约基线，改完用任务定义契约与任务段存档回归验证。
6. **把独白变成对话**：只有主角独白的过场，优先补一句在场角色的回应；没有在场角色时，补一句具体感受，不新增设定。
7. **能靠对话完成就不要硬塞操作**：任务如果能靠剧情对白完成，就不要强行加一个世界操作；把对白、选择和后果写足，让玩家在对话里做决定并看到结果。
8. **一批改造用多种推进方式**：同一批任务改造不能只套一个模板，至少覆盖多种推进方式（调查、交易、机关、对峙、潜入、护送、仪式、对话），避免把一种新模板刷成新的重复。

### 动之前的检查

- 关卡途中的路障、开关、伏兵战斗与章节确认门直接改对应的 `source: 'near'` / `source: 'battle'` 事件本身，不再伪装为任务。
- 由战斗事件直接结算的任务，改原有战斗事件；不新增独立完成脚本。
- 已有大段演出的主线不再加戏；先确认完成时刻是否已有 3 行以上对白或 2 张以上舞台。
- 需要新 BOSS 场、新枢纽室内、新 NPC/服装的节点不做；优先复用现有地图、演员、音效和特效。
