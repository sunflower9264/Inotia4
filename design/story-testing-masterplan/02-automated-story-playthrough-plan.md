# 方案二：可复现自动通关与玩家路径核验（评审修订版）

状态：已执行（历史施工图，最终实现与验证以 [04-execution-report.md](04-execution-report.md) 和当前代码为准）。本版按 6 个只读评审会话修正了宿主能力、战败流程、存档链、断言语义、随机性与覆盖口径。

## 1. 目标与验收定义

建立一个不启动浏览器、运行时不调用大模型、结果可复现的自动玩家，用真实游戏逻辑推进剧情与任务，并把检出的问题按根因修复。

验收谓词如下：

1. 自动玩家从 `event-0` 开始，只执行玩家可观察动作和合法规则入口，不调用 `forceAvailable`、`forceProgress`、`installTrustedState`、`kind:'place'` 造假或调试瞬移。斜向/跨图移动必须经过地图连通和障碍校验，交互必须通过可达交互格与优先级竞争。
2. 4 条结局路线推进到各自结局事件，覆盖全部 422 个正式任务、82 条世界事件、88 个抉择节点的 254 条分支、192 处 `waitEncounter` 触发（191 个唯一遭遇，其中 145 个带 `barriers`、47 个无墙）、13 条 `reset-side-quests` 命令、11 个可重复任务与 7 条 `reset` 驱动的第二周期任务、`quest-29` 两条 `skipHandover` 分支、7 个可玩职业。任何一项没有实际执行记录时，覆盖报告必须写明未覆盖 ID 和原因。
3. 每条主干与分叉记录实际执行的 quest、event、choice case、encounter、repeat/reset、ending、class 到覆盖台账。台账与直接解析 `campaign.json` 得到的 ID 集合比对，少一项即判失败，不靠“跑绿”代替覆盖。
4. 12 项断言 `I-01` 至 `I-12` 加覆盖断言 `I-13` 在每一步检查玩家能观察到的状态。校准测试证明每类历史缺陷在干净版本通过、在植入缺陷的临时副本失败。
5. 检出的问题写入 `.diagnostics/playthrough/issues.jsonl`，每项包含断言码、任务/事件/节点、地图坐标、随机种子、动作日志、最后一个稳定存档路径与确定性复现命令。修复只改生产代码、内容或上游生成器，不在巡航器里加白名单。每个独立问题单独提交并补最低层回归测试。

## 2. 已锁定的架构与边界

### 2.1 测试范围分层

| 层 | 使用的真实代码 | 替代内容 | 负责验证 |
|---|---|---|---|
| 无头剧情自动通关 | `Session`、`QuestBook`、`StoryDirector`、`StoryRuntime`、`StoryEventWatcher`、`GameUI` 状态机、`createStoryPresentationPorts`、`story-scene.ts`、`scene-plan.ts`、`scene-delta.ts`、`WorldEnemyRoster`、`WorldTriggerCoordinator`、`NavigationWorld`、`WorldEnemyRoster` 与掉落/商店/合成规则 | 不运行 Phaser 渲染、真实贴图解码、音频播放、浏览器布局 | 任务推进、事件触发、分支、遭遇战结算、显隐、走位、跳过、存档、资源引用、覆盖 |
| DOM 玩家操作链 | `GameUI`、`FormalUi`、`DomUi` 及各面板控制器、`input-router`、`menu-dom.ts` 的 DOM 替身和事件分发 | 不启动浏览器；`menu-dom.ts` 提供节点、事件冒泡、指针捕获与真实图片尺寸 | 对白推进、选择、任务弹窗确认与取消、菜单、背包、商店、存档槽、败北界面的点击链 |
| 真实 Phaser 场景集成 | `WorldScene`、`WorldCombat`、`StoryStageScene` 等已有单测与少量集成测试 | 现有 `world-scene-fixture`、`world-combat-fixture` 的显式假 Phaser 宿主 | 场景接线与生命周期；不代表全战役全量运行 |
| 人工验收 | 浏览器或真机上的真实运行 | 无 | WebGL 像素、CSS 布局、音频听感、真机触屏和帧率 |

自动玩家在无头层运行，不在 Node `worker_threads` 中加载 Phaser。worker 只处理纯 `Session` 与领域状态的检查点分叉。报告不得把无头层结果称为“与真人手动测试完全等价”。它能证明的是玩家路径规则、状态迁移、内容可玩性和 DOM 交互逻辑；视觉与手感由人工负责。

### 2.2 自动玩家与宿主

基于 `tests/support/story-test-runtime.ts` 的真实运行时和 `tests/helpers/story-playthrough.ts` 的舞台快照逻辑，抽取或新增以下模块：

1. `tests/support/playthrough-harness.ts`：注入固定时钟、确定性随机源和动作日志，提供 `walkToEntity`、`interact`、`fightEncounter`、`pickup`、`advanceDialogue`、`choose`、`confirmPopup`、`waitForRespawn`、`captureStableSave`、`restoreSave`、`replayActions` 等玩家原语。随机源覆盖掉落、商店、合成、招募与战斗结算，种子写入检查点和故障包。默认种子为固定常量，不在测试里读 `Math.random`。
2. `tests/support/campaign-route-planner.ts`：读取内容图与当前状态，按章节和任务闭包选择下一步动作。支持 `talk`、`all`、`story` 三种完成方式，`defeat`、`item`、`interact`、`recruit` 四种目标，`equipped-item-shortcut` 的穿戴与交付顺序，`itemCompletion` 动态回退，`repeat` 与 `reset` 周期，`interactionEvent` 取消重入，`skipHandover` 分支，`money`、`item`、`flag-count`、`world` 条件，以及循环选择菜单与答错重试谜题。规划器不持有 Session 写引用，只返回纯玩家动作意图。
3. `tests/support/campaign-route-profiles.ts`：5 条路线配置（主路线 + 4 条结局路线）和分叉配置。每条路线写死 7 个早中期钩子、`#S67` 选项、`flag-count` 阈值与结局目标事件。分支任务必须完成该选项接取的任务组。里程碑配置显式列出 20 个 `{ id, route, untilQuest, label }`，导出前逐个验证任务存在与存档可读。
4. `tools/run-story-playthrough.ts`：命令行入口，支持 `--route main|true|dark|winter|bittersweet|all`、`--forks`、`--class`/`--matrix-classes`、`--cover-all-events`/`--max-cover-events`、`--complete-side-quests`、`--from-save`、`--until-quest`、`--export-milestones`、`--merge-report`、`--max-steps`、`--out`。输出包含覆盖台账、断言失败和 `issues.jsonl`，并在 stdout 打印摘要。

### 2.3 随机性、战斗与战败

- 所有掉落、商店、招募、合成和战斗随机通过注入源产生。概率掉落任务支持离屏和推进游戏时钟触发重生，带最大重试轮次与库存预留，避免消耗品被其他任务吃光。
- 普通战斗通过真实领域结算路径推进：选可接近且在场的目标，先用真实攻击与技能结算打到 30% 阈值测试 `health-below-30` 与 `targetChanges`，再走死亡单、掉落与步行拾取。代表性遭遇使用真实 `WorldCombat` 驱动的单测或集成测试补强，不在全量巡航里逐帧模拟所有战斗。
- 战败按内容契约验证：存在败退重试链的遭遇（`event-quest-11-ambush-retry`、`event-seq-11-retry`）团灭时通过正式 `encounterResult('lost')` 结算并在检查点恢复后保留败退进度；普通非重试遭遇仍恢复到战前检查点重新挑战，事件不被永久完成。
- `health-below-30` 阈值为 `Math.trunc(maxHealth * 3 / 10)`。`targetChanges` 交互目标在投影完成后检查 `quest-target:*` 实体，不写死“立即同步”。

### 2.4 检查点、故障包与复现

- 稳定检查点在任务接取、目标推进、交付、事件完成、进入遭遇战前、跨图完成和不可逆命令（`item-take`、`money-take`、`unequip-destroy`、开箱、`reset-side-quests`）前捕获。`choice` 检查点记录“节点前存档 + 待选值”，回放时重新进入选择节点。
- 正式存档链固定为 `captureSessionSave -> 序列化为 JSON -> prepareSavedGame -> 安装会话 -> restoreStoryWorld(snapshot.world, signal)`。读取保存的 `SAVE_FORMAT` 常量，不写死数字。若计划期内递增格式，重建全部检查点与里程碑。
- 故障包不承诺一份正式存档能回到演出中段。它包含最后一个稳定存档、之后的动作与时钟日志、随机种子、失败断言与栈、地图坐标和复现命令。`--from-save` 读取稳定存档与 `.meta.json` 的随机 draws 继续自然推进，不重放旧动作日志。

### 2.5 断言规格

| 断言码 | 检查内容与独立预期 |
|---|---|
| `I-01_PATH_AND_EXIT` | 从当前受控坐标到目标交互格、区域或出口，经过注册可见实体碰撞与活跃 `barriers` 后存在可站立路径；跨图实际经过 `ExitTrigger`。 |
| `I-02_INTERACT_PRIORITY` | 目标实体至少存在一个可达交互格，在该格 `pickNearestInteractionTarget` 选中目标，`resolveWorldEntityInteraction` 的动作类型符合真值表，`session.marker` 状态与头顶图标状态一致。 |
| `I-03_PROJECTION_PARITY` | 运行时实体集合与按内容声明独立计算的预期集合一致，包含开箱、拔剑、外观覆盖、淡出宝箱和已投影不可见记录；不允许用被测函数自己算期望。 |
| `I-04_ENEMY_AND_CAPTURE` | 战斗任务存在存活且可达的目标怪；`targetChanges` 目标血线低于 30% 后，投影完成时生成可交互 `quest-target:*`。 |
| `I-05_CHAIN_LIVENESS` | 每次任务或事件收尾后，存在可推进的主线动作，或处于合法的等待、第二周期与跨章重置状态。主线断链不能被可接支线掩盖。 |
| `I-06_STAGE_UNIQUE_CAST` | 基于 `stage.bindings` 解析后的演员身份检查重复可见实例；队伍成员由 `party` 接管时不同时保留同图 `world` 副本；合法镜像和幻影按 `ActorRef` 与 `authority` 区分。 |
| `I-07_PENDING_ENTRANCE` | 仅对处于待入场集合且被 `stageHidden` 标记的演员断言：登场前不可见，登场后可见且清除标记。普通 `cast` 隐藏角色不要求 `stageHidden`。 |
| `I-08_SPEAKER_AND_ASSETS` | 绑定本幕演员的对白要求演员已定位、未移除且可见；立绘、动作、特效、音频、地图特效目标与 `wardrobe.storyPoses` 按文件目录和图集 key 独立校验。 |
| `I-09_STAGE_WALK` | 捕获真实走位抛错；`unpositioned` 与 `removed` 演员的静默返回是合法的。`story-walk-fallback` 和脚点完全重合写入带基线的诊断，出现新项即失败。 |
| `I-10_SKIP_EQUIVALENCE` | 同一检查点完整播放与中途 `director.skip()` 加 `await presenter.flushStage(signal)` 后，提交的 Session 持久状态、投影实体集合和落点一致；在 `awaitingModal` 前的可选时机触发，比较字段不含舞台视觉与音频。 |
| `I-11_POST_STAGE_CLEAN` | `StoryPresenter.release()` 与 `WorldScene.projectStoryWorld(stage, signal)` 结束后，舞台层释放、`SceneSnapshot` 无 `stageHidden` 残留、存活队员与存活敌怪可见且物理体启用、世界演员无重复实例、渐隐宝箱按自身进度保留。 |
| `I-12_SAFE_LANDING` | 交还控制权前独立检查受控角色脚点处于合法连通区域，允许经自指向出口连接的主区域和副区域；要求 `rescuePlayer()` 不需要移动。 |
| `I-13_COVERAGE_LEDGER` | 实际执行的 quest、event、choice case、encounter、repeat/reset、ending、class 与 `campaign.json` 推导集合全等；未覆盖项必须有断言失败或明确的不适用原因。 |

## 3. 分叉与路线

- **主干路线**：`true` 全收集真结局、`dark` 暗线、`winter` 弃支线跨章重置、`bittersweet` 负向试探与人心边界。路线配置写死事件与选项，不由规划器临时猜。
- **抉择分叉**：除主干外逐一执行 88 个节点的每个 `cases` 分支。涉及 `choice-17/19/21/23` 的任务组必须完成分支接取的任务；`choice-10/11` 循环菜单先走返回项再退出；答错重试谜题先答错再答对；分支的预期终态按结局或任务组分别断言，不要求全部汇合。
- **机制分叉**：11 个 `repeat` 任务的第二周期、7 条 `reset` 驱动的第二周期任务、13 条 `reset-side-quests` 命令、`quest-29` 两条 `skipHandover` 分支、确认门先取消再重入、锁区遭遇战战败重打。
- **职业分叉**：7 个职业各跑主线关键章节与全部 `classIds` 职业分支奖励任务，再覆盖 `wardrobe.storyPoses` 换装姿态。
- **里程碑导出**：5 条路线共 20 个稳定检查点，经 `prepareSavedGame` 校验可读后写入 `.diagnostics/playthrough/milestones/`。

## 4. 校准与故障修复流程

- `tests/story-oracle-calibration.test.ts` 从真实历史缺陷选取种子，例如 `restoreScenePositions` 跳过 `stageHidden`、区域触发障碍碰撞、`leave` 抵消入场、可见性三处显隐、`event-141` 跨图劫持、神灯商人重复召唤等。每个种子在临时副本修改生产实现或内容，不改测试期望；断言目标断言码必失败，干净副本必通过。另加“临时禁用该断言会让校准失败”的自检，防止断言空转。
- 故障处理流程：运行 -> 写 `issues.jsonl` -> 按根因分层（内容、生成器、场景交接、存档、领域规则）-> 先补最低层回归测试证明失败 -> 修复生产代码或内容 -> 用故障包重放通过 -> 跑 `npm run test:affected` -> 单独提交。禁止在巡航器里加任务白名单或放宽断言阈值。修改 `campaign.json` 只允许单写者，续篇与对白包改动必须走生成器并过 `--check`。

## 5. 阶段与验证

1. **阶段 1：自动玩家与单章垂直切片**
   实现 `playthrough-harness.ts`，跑通序章 `event-0` 到《刺杀格里普顿伯爵》交付，记录单步耗时、内存与存档大小。验证：`npm run lint:code && npm run typecheck && npm test -- tests/story-full-playthrough.test.ts`。单独提交。
2. **阶段 2：断言器与校准**
   实现 `I-01` 至 `I-13`，通过历史缺陷校准测试。验证：`npm test -- tests/story-oracle-calibration.test.ts tests/story-full-playthrough.test.ts`。单独提交。
3. **阶段 3：规划器、主路线与 DOM 玩家操作链**
   实现规划器、5 条路线配置与 CLI，跑通原篇主线并记录真实故障；补 DOM 对白/选择/弹窗/菜单/存档点击链与存档往返测试。验证（仅用户明确要求时）：`npm run test:story-playthrough && npm run audit:story:matrix`。单独提交工具代码。
4. **阶段 4：续篇、全分支、机制与职业矩阵**
   打通续篇 70 任务、4 结局、254 分支、遭遇战、跨章重置、重复周期与 7 职业矩阵，输出覆盖台账。单独提交工具代码。
5. **阶段 5：按根因修复检出的问题**
   逐项修复并补回归测试，每个独立问题单独提交；每批运行 `--from-save` 重放与 `npm run test:affected`。
6. **阶段 6：门禁挂载、里程碑与文档**
   带 `// @playthrough-sim` 标记的模拟真实游玩测试默认不进入 `npm test`、`test:all`、`test:affected`、`audit:story:full` 与 `release:story`，只在用户明确要求时用 `npm run test:story-playthrough` 运行；导出 20 份里程碑存档，更新 `docs/story-and-quests.md`、`docs/log.md`、`tests/AGENTS.md`、`tests/support/AGENTS.md`、`tools/AGENTS.md`。验证：`npm run audit:story:full && npm run lint:wiki`；用户明确要求时再跑 `npm run test:story-playthrough && npm run audit:story:matrix`。单独提交。
