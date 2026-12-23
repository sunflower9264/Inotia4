---
name: story-testing-integrity
description: >-
  剧情与任务自动化测试的防造假工作流。写、改、审 tests/ 下的剧情、任务、任务存档、
  自动通关或相关测试驱动时使用，避免用强开状态、伪造 NPC、白名单或自证断言制造假绿。
---

# 剧情测试防造假

测试通过不等于玩家能玩。写或改剧情测试时，让测试从新局或合法进度开始，用玩家可做的动作和真实规则推进，再从内容数据或文件系统独立算出预期。做不到覆盖时，记录缺口和原因，不修改预期迎合代码。

## 先读什么

- [tests/AGENTS.md](../../../tests/AGENTS.md)：测试目录结构、文件前缀与硬规则。
- 被测行为的源码与 [剧情与任务](../../../docs/story-and-quests.md)。
- 要改自动玩家时再读 `tests/support/playthrough-harness.ts`、`campaign-planner.ts`、`playthrough-oracle.ts` 与 `tools/run-story-playthrough.ts`。

## 选对测试驱动

| 要验证的东西 | 用哪个入口 | 起点 |
|---|---|---|
| 整段剧情、任务链或全流程 | `PlaythroughHarness` + `CampaignPlanner` 或 `tests/support/playthrough-routes.ts` | 新局，或 `PlaythroughHarness` 保存的稳定存档 |
| 单个事件、任务或演出 | `tests/support/story-test-runtime.ts` 的 `createStoryTestRuntime` | 用真实前置事件和真实 NPC 交互推进；需要中段状态时用生产任务命令生成合法 `SAVE_FORMAT = 101` 存档再 `createStoryTestRuntime({ saved })` 载入 |
| 屏幕菜单、对白、选项、弹窗或存档页 | `tests/support/menu-dom.ts` 与真实 `StoryUI`、`FormalUiView`、`GameUI`、`InputRouter` | 通过真实 DOM 事件点击或按键，断言 DOM 文本、显隐、状态迁移和存储写入 |
| 正式存档写入、落盘与读回 | `captureSessionSave`、JSON、`SaveSlots` 或 `IndexedDbSaveStorage` 替身、`prepareSavedGame` | 连续读档两次，检查状态稳定且不重演事件 |
| 纯领域规则 | 直接构造最小领域对象的单测 | 可以只构造所需领域对象，但测试名和位置要表明这是规则单测，不冒充端到端剧情证明 |

## 硬约束

1. **剧情测试不用调试强开**
   - 不用 `forceAvailable`、`forceProgress`、`installTrustedState`。它们只允许留在 `tools/lint-code-ratchet.json` 冻结的 QuestBook API 契约单测里（当前 3 个文件、17 次），且总额只降不升；`tests/support/**`、`tests/helpers/**` 与所有剧情场景测试配额为 0。
   - 需要任务进度时，先触发真实前置事件并和真实 NPC 交互。需要中段进度时，用生产 `QuestBook` 与剧情命令生成存档，再通过 `prepareSavedGame` 读入。
   - 不直接改 `completedEvents`、任务状态、旗标、物品或玩家位置来伪装前置；涉及这些的写法先改成玩家动作或合法存档。
   - 使用 `createStoryTestRuntime`、`PlaythroughHarness`、`playthrough` 助手等场景驱动器的测试受 `tools/lint-code.ts` 的 `no-fake-story-state` 门禁约束：禁止 `Session.accept`/`Session.complete`、`adoptRuntime`、`applyStoryCommands`、`recordQuestFact`、`director.notify`、`Session.mark` 与直接改背包/`runtimeState`。使用场景驱动器的纯 API/规则测试若必须直接构造状态，必须在 `STORY_RULE_TEST_ALLOWLIST` 逐条登记理由；未使用场景驱动器的规则/界面单测必须在测试名和断言上明确是规则或界面测试，不冒充剧情自然推进。测试不得使用 `test.skip`/`only`/`todo` 或 `{ skip: true }` 隐藏用例。
   - 旧主线、演出、支线与任务段集成测试的做法是：静态内容断言保留为纯静态测试，独特机制用合成小世界的规则测试覆盖（明确标为规则测试），真实内容流程交给合法存档、自动通关与独立断言器。不要为了让旧 E2E 变绿而恢复直接状态注入。

2. **不造假世界与说话人**
   - 共享剧情驱动不用 `kind: 'place'` 凭空造 NPC 或说话人，也不手抄地图实体合并或交互分流公式。
   - 地图上该出现谁、该隐藏谁、交互落到谁身上，统一走 `projectVisibleMapEntities`、`resolveWorldEntityInteraction` 等生产唯一实现；发现实现缺能力就补生产实现和测试。
   - 临时演员只放在 `StoryStageScene` 的舞台快照或纯领域单测里，不能写回正式世界。

3. **不篡改生产类内部**
   - 不用 `Class.prototype.x = ...`、`mock.method(Class.prototype, ...)`、`Object.setPrototypeOf` 或 `Reflect` 改生产类。用真实构造加注入的窄端口、实例级观察器或假 Phaser 宿主。
   - 不在测试里写 `any`、`@ts-ignore`、空 `catch` 或内联 `import(...)` 类型绕过检查；不启动浏览器或 headless Chrome。

4. **预期独立算出来**
   - 不用被测的生产函数自己算预期。比如对比可见实体时，从 `campaign.json` 的摆放、规则、宝箱和队伍状态独立推导；对比交互类型时，按玩家规则写独立真值表；检查资源时读文件和图集映射，不信永远返回 `true` 的 `textures.exists` 假桩。
   - 每个新断言要有能证明它会报错的样本：好数据通过，故意做坏的数据报对应断言码，禁用该断言后样本必须不再被捕获。校准见 `tests/story-oracle-calibration.test.ts`。

5. **玩家可观察，且正反都测**
   - 断言任务状态、弹窗记录、对白记录、可见实体、交互选中对象、舞台显隐、存档恢复结果、DOM 文本和 disabled/可见状态这类玩家能观察的结果。
   - 同时覆盖正向和负向：没带钥匙开不了门、非当前地图的同款路障不串触发、取消不入账且可重入、缺物品不能交付、读完档事件不重演。
   - 模拟移动时验证出口连通、可达站立格、交互范围与优先级；不要宣称验证了连续行走、碰撞物理或朝向路径。模拟战斗时说明走的是真实结算、掉落和导演判胜，还是用 `director.healthChanged` 注入血线；不要冒充逐帧 `WorldCombat` 操作。

6. **覆盖缺口要说实话**
   - 期望覆盖 ID 集直接从 `public/content/campaign.json` 与 `story-classes.json` 推导，实际执行记进台账，差集必须带原因输出。
   - 巡航器、规划器和断言器里不加任务或事件白名单，不静默跳过，不把未触发的分支算成已覆盖。实在没走到时，在报告里列出未覆盖 ID 与原因。
   - 失败写入 `.diagnostics/playthrough/issues.jsonl`，带断言码、任务/事件、地图坐标、随机种子、动作日志、最后稳定存档和复现命令。

7. **红灯先修根因**
   - 测试失败时先定位最早的错误决定。若是生产代码或内容缺陷，先补最低层回归测试，再在没有白名单或放宽断言的情况下修复，最后用故障包重放通过。
   - 不同一提交里同时修改修复代码和测试预期；断言或规划器规则需要调整时单独提交并重跑校准。
   - 能结构化的规则写进 `tools/lint-code.ts`、`tools/test-affected.ts`、oracle 校准或门禁测试，不靠口头提醒。

## 真实踩过的坑

| 现象 | 根因 | 正确做法 |
|---|---|---|
| 地面物品永远拾取失败 | 把返回 `void` 的背包方法包成 `Boolean(...)`，恒为 false | 拾取后断言背包真实物品数量，而不是只看回调返回值 |
| 连续任务弹窗误报状态不稳定 | 确认上一个弹窗后立即检查稳定，没等下一个弹窗打开 | 确认后等 `settle` 完整结束，再判断确实没有待确认弹窗 |
| 残血事件没触发 | 直接击杀绕过了 30% 血线事件 | 先下到真实阈值，再检查 `quest-target` 与事件是否出现 |
| 等待中的战斗事件被反复派发 | 规划器只看事件未完成，不看运行时已有 waiting run | 候选检查同时看事件状态和运行游标 |
| 记忆层选错楼层 | 选择评分按地图名称猜，选错后反复循环 | 按真实任务效果与目标依赖评分，并用存档验证分支结果 |
| 终局后补支线接不到 | 部分接取 NPC 只在前面章节可达 | 在路线推进途中一旦可接就接取，别把支线全留到结尾 |
| 团灭后重试事件永远不出现 | 生产战败只弹失败界面并回检查点，从不向导演上报 `lost` | 在生产团灭流程走正式 `encounterResult(id, 'lost', ...)`，并让检查点恢复保留败退进度；不要在测试里另造捷径 |
| 记忆层报告菜单进不去 | 同 NPC 的清理事件排在前面，近身解析永远先命中它并清掉报告旗标 | 用内容 `priority` 明确菜单事件优先，并加内容回归断言近身解析选择结果 |
| 覆盖跑卡在同一任务几百个周期 | 可重复近身事件无状态变化后仍被当成通往目标地图的路径，或失败屏蔽跨状态永久生效 | 重复事件失败记录绑定语义状态（状态变化后可重试、总次数封顶）；已完成的选择事件不得再被当作路径；分叉后有限跟进新解锁的近身/区域事件 |
| 瞬态窗口事件（如 quest ready）没触发 | 推进事件先执行并把任务状态改掉，纯演出选项事件没抢到窗口 | 在窗口仍有效时优先触发纯演出事件与即将被关闭的 placement 窗口，不靠事后补跑猜状态 |
| 覆盖模式的选择把主线带偏 | 为了覆盖未记录选项而选了一个不推进主线的分支 | 主线推进权重最高，其余选项交给选择分叉重放；只需把满足当前目标的选项加权 |

## 改动后的验证清单

- 改测试或测试驱动：`npm run lint:code`、`npm run typecheck`、目标测试、`npm run test:affected`。
- 改断言器或校准：`node tools/test.ts --allow-playthrough-sim tests/story-oracle-calibration.test.ts tests/playthrough-oracle.test.ts`（仅用户明确要求时运行标记测试）。
- 改规划器或路线：带 `// @playthrough-sim` 标记的模拟真实游玩测试默认不运行（`npm test`、`test:all`、`test:affected`、`audit:story:full` 都会跳过）；只有用户明确要求时才用 `npm run test:story-playthrough`、`node tools/run-story-playthrough.ts --route <路线>` 或 `npm run audit:story:matrix` 跑，并记录覆盖与缺口。
- 改门禁或工具：`npm run typecheck:tools`、`node --test tests/test-affected.test.ts tests/test-affected-gate.test.ts tests/lint-code-test-rules.test.ts tests/code-lint.test.ts`。
- 改文档、`AGENTS.md` 或参考路径：`npm run lint:wiki`。
