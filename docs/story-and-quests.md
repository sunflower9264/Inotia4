---
type: subsystem
title: 剧情编排、任务状态机与电影舞台
updated: 2026-12-25
sources:
  - public/content
  - src/domain/content.ts
  - src/domain/campaign.ts
  - src/domain/session-quests.ts
  - src/domain/session.ts
  - src/domain/world-entity-visibility.ts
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
  - src/rendering/map-assets.ts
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
  - src/ui/formal-ui-view.ts
  - tools/audit-story-contract.ts
  - tools/audit-stage-maps.ts
  - tools/story-map.ts
  - tools/derive-quest-places.ts
  - tools/warrior-viewer/quest-model.ts
  - tools/warrior-viewer/quest-format.ts
  - tools/warrior-viewer/quest-script.ts
  - tools/warrior-viewer/quests-main.ts
  - tests/story-runtime.test.ts
  - tests/story-director.test.ts
  - tests/story-presenter.test.ts
  - tests/story-stage-scene.test.ts
  - tests/story-wardrobe-poses.test.ts
  - tests/quest-book.test.ts
  - tests/quest-workbench.test.ts
  - tests/declarative-contract-validation-review.test.ts
  - tests/formal-ui-narration.test.ts
  - tests/world-entity-visibility.test.ts
  - tests/world-entity-materialization.test.ts
  - tests/story-companion-visibility.test.ts
  - tests/chest-fade-materialization.test.ts
  - tests/restore-stage-hidden.test.ts
  - tests/target-focus-visibility.test.ts
  - tests/trigger-collision-state.test.ts
related:
  - architecture.md
  - combat-and-ai.md
  - items-and-economy.md
  - ui-and-rendering.md
---

# 剧情编排、任务状态机与电影舞台

`campaign.json`（位于 `public/content/`）是全游戏剧情、任务、触发事件与声明式世界摆放的唯一源文件。任务日志展示主线/支线任务，而关卡战斗、路障/铁门/开关交互、确认门与状态标记全部由原生遭遇战、`source: 'near'` 事件、`itemDropRules` 与 `StoryWorldState.flags` 表达。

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
4. **每张舞台写明具体地图**：`stage.map` 是演出的真实地图，舞台主角、演员和走位终点都按这张图校验；跨图触发（含 `retainPlayerPosition: true` 舞台）在交还控制权时统一将正式世界落到该舞台的 `stage.map`。静态走位校验与 `StoryStageScene` 一致按地形判定，并校验 `retainPlayerPosition` 回退坐标 `terrainFree`。全量核对可用 `npm run audit:stage-maps`。

## 2. 任务状态机（`QuestBook`）与 `campaign.json` 规范

任务生命周期为 `locked → available → active → ready → completed`（`QuestBookState` 用按接取追加、完成时尾项替位的 `runningQuestIds` 维护运行池，任务掉落按此顺序逐任务尝试；`reset-side-quests` 只重置仍在池中的未完支线，已交付记录保留）。

| 关键字段 | 语义与规则 |
|---|---|
| `availableWhen` | 开放条件（`StoryCondition`，定义在 `src/domain/story-condition.ts`）；支持 `quest`（`accepted` / `completed` / `settled`）、`event`、`encounter`（`active` / `won` / `lost`）、`choice`、`flag`、`flag-count`（按权累加标记计数并校验 `atLeast`/`atMost`）、`world`、`money`（原始铜币下限 `atLeast`）与 `item`（指定物品背包持有数下限 `atLeast`） |
| `completion` | `talk`（接取即待交付）、`all`（全部目标达成后交付）、`story`（由 `script-ready` 推进后交付）；脚本结算命令 `script-complete` 支持可选 `skipHandover: true`（仅用于非重复任务的替代方案捷径交付）；经验直发使用 `{ type: "exp-give", amount }` |
| `completeText` | 作者写好的任务完成台词（可选）；亮地图上的系统提示与环境旁白用 `presentation: "narration"`（复用经典底部对话框，隐藏立绘与说话人），黑幕独白/转场用 `presentation: "screen"`（无框居中黑幕旁白），两种旁白均强制 `actor: null`、`!portrait` 且 `speaker: ""` |
| `repeat` | 可重复任务每次接取开启新周期，奖励收据每个任务只保留最新周期的一张防重 |
| `interactionEvent` | 确认门任务显式指定承接点击/靠近的近身事件；由 `script-complete` 结算，取消确认后保留再次进入资格 |
| `itemCompletion: "equipped-item-shortcut"` | 有序目标的穿戴快捷满足例外；常规物品目标随背包真实数量动态升降（数量减少可从 `ready` 退回 `active`） |
| `handoverItems` / `onAcceptItems` | 交付扣除（固定 `quantity` 或 `all-matching`）与接取发放；奖励按主角职业分支选择 |
| `rewards.items[].classIds` | 职业分支奖励必须覆盖该装备 `equipment.classes` 里的所有可玩职业；需放行保留物品时显式声明 `allowReserved: true` |
| `targetChanges[].captureBelowPercent` | 残血捕捉任务的触发血量阈值（1–100 整数）；生成的临时交互实体显式携带 `captureSourceId` 关联敌人实例 |
| `events[].battleTrigger` | `source: "battle"` 事件的必填结构化触发器（`encounter` / `defeat` / `health-below`），禁止再用 `key` 拼前缀 |
| `places.available` / `places.ready` | 可接取 / 待交付任务允许出现的地图；任务槽与头顶图标按此门禁，避免多图同款 NPC 串任务 |

- **标识稳定性**：任务 `id`、目标 `goals[].id`、事件 `id`、脚本名与节点 `id`、摆放与敌怪落点 `id`、舞台世界实体绑定以及 `flag`/`choice` 标识均写入存档恢复引用；若改写标识或修改已有任务的目标定义，必须递增 `SAVE_FORMAT`（当前为 `3`），旧版本存档不再读取（见 [本地存档与云存档](save-and-cloud.md)）。
- **角色摆放条件与来源必填**：`campaign.json` 中 `placements` 与 `mapEntryPlacements` 必须显式声明 `authority`（`registered` / `npc` / `story` / `static`）与 `condition`，舞台 `cast` 绑定 `worldEntityId` 时同样必填 `authority`（不再按 ID 前缀推断），常驻显示显式写 `{"type":"always","value":true}`；`mapEntryPlacements` 在每次进图时采样，满足条件的实体以 `scope: "visit"` 加入本次访问，离图清理。静态地图 JSON 的 `entities` 禁止声明 `condition`，静态实体显隐统一写入 `campaign.entityRules`；`campaign.entityRules` 只作用于地图静态实体，不能指向 `campaign.placements` 或 `campaign.mapEntryPlacements` 中的角色，条件摆放的显隐直接写各自的 `condition`；事件的 `entity` 可引用地图静态实体、`campaign.placements` 或 `campaign.mapEntryPlacements`，存在性由引用校验按全部实体统一检查。
- **正式世界实体按需物化**：进图与 `refreshState` 依据 `isWorldEntityVisible`（`src/domain/world-entity-visibility.ts`，综合地图缺席、实体规则、条件可见性、宝箱开启/渐隐与已拔古剑）只创建当前可见的 `WorldCharacter`，完整摆放仍保存在 `baseEntities` 与存档 `generatedEntities`；未物化实体在舞台快照中输出轻量记录（不含 Phaser 容器，可见性仍按同一判定入口计算）。`planMapVisuals` 传入显式可见实体列表时，实体部分只预载列表中的角色，存在泉水时补载喝空外观；主角起点外观与玩家基础外观始终预载。宝箱渐隐结束后由按需投影立即回收容器、移动与触发索引。
- **三层声明式世界归属模型**：正式剧本只产出语义剧情事实（任务状态、事件完成、遭遇胜负、标志与选择），不向世界写入命令式摆放、显隐或刷怪状态；`validateDeclarativeWorldContract` 在构建与加载双端拒绝已废弃的 8 类命令式世界命令（脚本内仅保留 `remove-enemy` 战斗中途撤怪、`actor-appearance` 外观伪装与 `party-buff` 增益三类即时世界命令）：
  1. **第一层（进度驱动声明式状态）**：跨访问持久化世界变化（路障、开关、祭坛、BOSS 宝箱、常驻/迁徙 NPC、`campaign.entityRules`、`campaign.enemyPlacements`、`campaign.enemyRules`、`campaign.itemDropRules`）全部声明在 `campaign.json` 中，由 `SessionWorldRules`（`src/domain/session-world-rules.ts`）建 O(1) 静态索引并在运行时直接由 `(Quests, CompletedEvents, Encounters, Flags, Choices)` 投影；在队剧情伙伴按同一索引声明式隐藏同 `characterId` / `actor` 的地图 NPC 副本，离队自动恢复。
  2. **第二层（遭遇作用域阻挡）**：剧情锁定战场的空气墙/路障全部挂在 `StoryEncounter.barriers` 上，随 `encounter.status === "active"` 自动投影，战斗胜负或被后继事件结清时自动撤除。
  3. **第三层（纯舞台瞬态）**：过场演员与演出期 `world-object` 视觉道具只活在 `StoryStageScene` 内；`StoryDirector` 提交节点时启用 `skipStageBindings: true`，绝不把舞台差量反写进 `StoryWorldState`。
  4. **引擎底层运行时原语**：`story-world.ts` 与 `story-commit.ts` 保留对应运行时原语，用于支撑实时玩法（残血捕捉目标以 `scope: "visit"` 临时投放与移除）。
- **选择事件计数与待交付人释放**：`choice` 事件按选择标识的写入次数（`choiceWriteRevision`）触发；任务进入待交付时自动解除交付人在本次进图的临时缺席并推进 `visitorReleaseRevision`。
- **任务阶段地图门禁**：`session-quests.ts` 对 `available` 与 `ready` 状态分别按 `places.available` / `places.ready` 过滤地图；声明了 `interactionEvent` 的任务严格以事件地图为准；条件门控的 `authority: "registered"` 声明式迁徙摆放不受 `places.ready` 门禁，按剧情当前位置交付。

### 内容归属与关联字段

任务、事件、脚本的归属关系直接写在 `campaign.json` 中，除可选 `storyRole` 外全部必填，无关联时显式写空数组：

| 实体 | 字段 | 含义与规则 |
|---|---|---|
| `CampaignQuest` | `groupId` | 所属任务组 ID，必须正好出现在该组的 `questIds` 中 |
| `CampaignQuest` | `eventIds` | 推进事件 ID 数组，按 ID 排序；等于所有 `questIds` 包含本任务的事件 |
| `CampaignQuest` | `storyEventIds` | 剧情归属事件 ID 数组；和 `event.storyQuestIds` 双向一致 |
| `CampaignQuest` | `nextQuestIds` | 后续任务 ID 数组，按 ID 排序；等于所有 `next:<本任务>:<目标>` 链式脚本的目标 |
| `StoryEvent` | `questIds` | 事件条件与脚本里引用到的全部任务 ID 数组 |
| `StoryEvent` | `storyQuestIds` | 剧情归属任务 ID 数组；用于不直接推进任务的世界场景，和 `quest.storyEventIds` 双向一致 |
| `StoryEvent` | `storyRole` | 可选 `world`；表示无任务归属的世界事件，此时两个任务数组都为空 |
| `StoryScript` | `owner` | 脚本归属：`event` / `quest`（`offer` \| `complete`） / `quest-chain` / `shared` |

双向一致性由 `src/application/story-ownership-validation.ts` 在内容加载与构建时强制校验，并可用命令行查询与审计：

```bash
npm run story:map -- --quest <questId>      # 查询推进事件、剧情事件、后续任务、接取/完成脚本
npm run story:map -- --format mermaid       # 导出任务与事件归属图（实线推进，虚线归属）
npm run story:audit                         # 归属断链审计
```

### 任务剧情工作台

运行 `npm run dev` 后访问 `http://localhost:4003/tools/warrior-viewer/quests.html` 可打开只读任务剧情工作台：
- 动态读取当前 `public/content/` 下的全部正式任务（主线/支线）及按地图自动聚合的 `storyRole: "world"` 世界剧情组与 `campaign.itemDropRules`；
- 按真实游玩时间线排布接取剧情 → 途中推进与关卡事件 → 交付剧情 → 交付后剧情，展示触发方式、三段地点、奖励、完成台词接入状态与对白缺口；
- 全部名称与条件由内容图谱自动推导为玩家可读文案，不暴露内部 ID；源码与护栏见 [tools/warrior-viewer/AGENTS.md](../tools/warrior-viewer/AGENTS.md)，回归测试用 `npm test -- tests/quest-workbench.test.ts`。

## 3. 演员身份（`ActorRef`）、来源（`authority`）与舞台隔离

`characterId` 只是人物外观/角色编号，不是唯一实例键。场景快照的每个演员直接携带 `ref`（`src/domain/actor-ref.ts`）：
- 地图实体：`world` + `map` + `entityId`
- 队伍成员：`party` + `memberId`（主角为 `player`，剧情伙伴为 `story-<伙伴ID>`）
- 战斗敌人：`combat` + `map` + `encounterId?` + `enemyKey`
- 剧情临时演员：`story` + `runId` + `instanceId`

每个地图实体与舞台演员携带 `authority`（`registered` / `npc` / `story` / `static`）；`planScene()` / `assertScenePlan()`（`src/domain/scene-plan.ts`）与 `actor-census.ts` 在舞台、检查点与读档边界强制拒绝重复可见实例：
- **舞台点名机制**：舞台只绘制主角与本幕 `cast` 显式点名的演员（世界敌人绑定显式声明 `enemyId`，不按演员名前缀推断）；正式世界的召唤物不进舞台，未被点名的伙伴留在正式世界。`appear` 支持可选 `flip` 与 `scenery`。
- **临时隐藏（`stageHidden`）**：`cast` 声明 `visible: false` 且稍后有 `appear` / `show` 的角色在舞台快照中临时隐藏，绝不写回正式世界。
- **收放武器（`town-pose`）与左右镜像（`flip`）**：`town-pose` 只局部刷新主角外观；`flip` 表示摆放点水平镜像，四向共享单图演员显式声明 `sharedFacingArt: true`。
- **换装演员剧情姿态（`wardrobe.storyPoses`）**：主角与已入队伙伴在舞台执行剧情姿态时按实时装备单条按需合成纸娃娃贴图，全程保留头盔、盔甲与披风装扮。

## 4. 跳过剧情、世界交互与区域阻拦

- **跳过只省表现、不省逻辑**：按下跳过后，`StoryPresenter` 中止在途贴图/走位等待，后续节点只推进逻辑舞台快照（音乐切换与停音照常执行）；遇到 `choice` 或 `quest-popup` 前先挂起跳过黑底（`setSkipBackdrop`）并调 `flushStage` 按逻辑快照补画当前帧，再弹出交互框。
- **世界交互距离与优先级（`domain/interaction.ts`、`domain/chests.ts`、`scenes/world-scene.ts`）**：
  - 交互前角色自动转向目标，朝向不参与能否交互判定；
  - 距离门槛由 `domain/chests.ts` 统一判定（脚点曼哈顿 `<= 24px` 或按脚盒与碰撞盒间距：商店/旅店/神灯商人 `<= 32px`，普通人物/泉水 `<= 8px`，宝箱/泉水须满足 `canReachChest <= 48px`）；
  - 选人先比距离，同距离比优先级：`0`（推进任务目标或待交付）> `1`（头顶有任务图标或就绪 `source: 'near'` 近身事件）> `2`（宝箱、泉水、可调查物件、普通服务/闲聊）；
  - 近身事件（`source: 'near'`）走路经过不自动弹窗，由按键/点击 `WorldScene.interact()` 主动触发；进行中的 `talk`/`interact` 任务目标与就绪近身事件共用头顶对话气泡与小地图交互圆环。
- **区域阻拦、出口重武装与舞台收尾（`navigation.ts` / `world-triggers.ts` / `story-commit.ts`）**：
  - 区域触发用闭线段扫掠脚底碰撞盒（`segmentOverlapsFootRect`）防漏判，命中点压在可见障碍内时不误触；进图出口经 `ExitTrigger`（`arrivalGuard`）走过 `80px` 重新武装，且 `entryInputGate` 要求方向键回中一次才触发；
  - `WorldScene.activeStoryRegions` 约束非受控队友与友方召唤物，严禁提前踩入待触发剧情区；
  - 含 `waitEncounter` 的首领战若被后续残血/击败/切图事件接手收尾，`findSupersededWaitingEncounters` 在同一提交内按不动点自动以 `won` 结清；`waitEncounter` 之后的下一段演出节点必须显式重新声明 `stage` 与 `cast`。

## 5. 三层内容校验

内容校验分三层递进（开发服务、测试与构建共用，入口 `npm run validate:content`）：
1. `content-validation.ts`（编排 `validation-primitives.ts`、`battle-schema-validation.ts`、`battle-validation.ts`、`item-catalog-validation.ts`、`ui-skin-validation.ts`、`world-campaign-validation.ts` 与 `domain/drops.ts`）：单文件字段类型/枚举/数值范围、角色摆放必填 `condition`、锁定装备与 `storyEquipment` 精确相等、`interactionEvent`、职业分支任务奖励全职业覆盖及物品/商店/衣柜/伙伴/掉落基础跨表校验；
2. `content-relations.ts` + `story-reference-validation.ts` + `story-ownership-validation.ts`：跨文件地图、出口、人物、敌人、音效、剧情脚本引用、归属双向一致性，以及禁止近身事件或任务交互绑定可开启宝箱与泉水；
3. `story-performance-validation.ts`：全分支舞台演员可达性、不可达脚本节点检测、走位路径地形校验、`travel`/`waitEncounter` 后舞台重置、并行动作汇合及 32 层子脚本调用深度上限校验。

## 6. 剧情与任务设计建议

使用本框架创作任务与支线时，推荐优先利用框架已内置的六种任务模板避免单调刷怪往返：

| 模板 | 玩家体验 | 现成引擎能力 |
|---|---|---|
| 调查取证 | 任意顺序查看 2–3 处线索，最后做判断 | `interact` 目标 + `placements` + `flag` |
| 交付抉择 | 交任务时做立场或结局选择 | `completeScript` + `choice` + `flag` |
| 指名对峙 | 单场有名有姓的目标对峙，胜后分支处理 | `targetChanges` + 可选 `waitEncounter` |
| 现场结清 | 目标完成后原地收尾，减少无意义折返 | `source:'quest'` 事件 + `script-complete` + `retainPlayerPosition` |
| 交易取舍 | 提交物品、付费/替代方案或保留部分 | `branch` + `item-take`/`money-take` + `skipHandover` |
| 竞技场防守 | 进场锁区战斗，胜负分支，败退撤墙可重试 | `waitEncounter` + `StoryEncounter.barriers` |
