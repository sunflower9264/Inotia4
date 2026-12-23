# 测试体系评审、落地与自动通关执行报告

日期：2026-12-23。本报告记录两份方案的评审结果、实际落地的代码与门禁、真实运行数据、检出的问题及未覆盖项。结论只依据仓库内可复跑的测试与 CLI 输出。

## 1. 已完成的评审与方案修订

6 个只读评审核对两份原方案，分别覆盖方案一事实、方案二接口与计数、架构可行性、测试可信度、方案一执行顺序、剧情内容覆盖。评审结论与逐项修订记录在 [03-review-findings.md](03-review-findings.md)。两份施工图已同步修订为 [01-test-gate-remediation-plan.md](01-test-gate-remediation-plan.md) 与 [02-automated-story-playthrough-plan.md](02-automated-story-playthrough-plan.md)。

评审确认并修正的主要事实包括：192 个 `waitEncounter` 对应 191 个唯一遭遇（145 个带 `barriers`、47 个无墙）；评审当时 `lost` 出口还不是生产公开玩家路径，团灭只开失败界面回检查点（本轮已把生产团灭改成正式 `lost` 结算，见第 4 节）；`health-below-30` 阈值是 30%；Node 不能直接加载真实 Phaser 场景；`tests/` 存量有 100 处显式 `any`、13 处内联 `import(...)` 类型与 18 个文件的原型篡改；原 `audit:story:full` 不是 `audit:story:fast` 的超集。

## 2. 已落地的测试底座与门禁

- **可见实体与交互单点**：`src/domain/world-entity-visibility.ts` 导出 `projectVisibleMapEntities`，`src/domain/interaction.ts` 导出 `resolveWorldEntityInteraction` 与 `InteractionAction`。正式场景、`quest-e2e-navigation.ts`、`story-playthrough.ts`、`story-test-runtime.ts` 改为同一实现；导航可见性缓存键补上宝箱与古剑修订号。
- **移除测试造假驱动**：`quest-segment-save.test.ts` 与 `main-story-presentation-batch3.test.ts` 迁移到自然前置运行，随后删除 `tests/support/quest-segment.ts`；`story-headless-content.ts`、`story-headless-parity.ts`、`quest-e2e-indexes.ts`、`quest-definition-index.ts` 清理命令式摆放与敌怪分支；`tests/support/sequel-test-helpers.ts` 的 `forceAvailable`、`forceProgress` 调用清零。
- **测试目录清理与 AST 门禁**：清理 18 个文件的 `t.mock.method(生产类.prototype)`、原型赋值/删除与 `Object.setPrototypeOf`；清理 100 处显式 `any` 与 13 处内联 `import(...)` 类型。`tools/lint-code.ts` 对 `tests/**` 启用 `no-explicit-any`、`no-empty-catch`、`no-ts-suppression`、`no-inline-import-type`、`no-prototype-tampering`、`no-browser-automation`、`no-imperative-test-speaker-fabrication` 与 `no-quest-debug-override-leak`。`tools/lint-code-ratchet.json` 冻结 20 个集成测试文件共 100 次调用，`tests/support/**` 与 `tests/helpers/**` 配额为 0；`pre-commit` 拒绝调高基线。
- **内容桶与门禁**：`tools/content-read-scan.ts` 用 TypeScript AST 识别 `contentUrl`、模板字符串、`path.join`、目录扫描等读取方式；`tools/test-affected.ts` 新增 `audit:stage-maps`、`story:generators-check`（四个生成器 `--check`）、`.githooks/**` 与 `package.json` 映射；`audit:story:fast` 纳入生成器校验，`audit:story:full` 成为真超集；`.githooks/pre-commit` 用 `git status --porcelain=v1 -z` 拦截半暂存，`pre-push` 使用推送输入、`merge-base`、本地 `main` 或空树基线，不能确定时拒绝推送。
- **自动通关宿主与断言器**：`tests/support/playthrough-harness.ts` 封装真实 `Session`、`StoryDirector`、`GameUI`、剧情演出与遭遇/寻路规则，提供玩家动作原语、稳定检查点、`prepareSavedGame` 校验、随机种子与动作日志；`tests/support/playthrough-oracle.ts` 及 `playthrough-oracle-*.ts` 实现 I-01 至 I-13 独立检查器（独立 BFS、交互真值表、内容推导期望、资产目录校验等），`tests/story-oracle-calibration.test.ts` 用 26 个缺陷种子、13 个断言码校准，并验证禁用断言后校准失败；当前 `observePlaythroughHarness` 直接提供基础状态与投影观测，I-01/I-04/I-06/I-07/I-08/I-09/I-10/I-11/I-12 的路径、舞台、战斗与落点观察仍需 planner 调用方注入，尚未在每个稳定检查点全量接入，属于后续工作。
- **真实玩家路径测试**：`tests/story-ui-dom-playthrough.test.ts` 通过 `installMenuDom` 驱动真实 `StoryUI`/`FormalUiView`/`GameUI` 点击对白、跳过、选项、任务弹窗确认/取消、菜单与存档页；`tests/playthrough-save-persistence.test.ts` 覆盖正式存档编码、JSON 持久化、读档恢复进行中任务、宝箱、触发接触、跨图落点与演出清场状态，连续两次读档不重演事件。
- **覆盖模式与生产败退**：`--cover-all-events` 在真实路线上优先触发条件满足且可达的未完成事件（纯演出、易失 placement 窗口、当前地图、瞬态 `ready`/`active` 任务窗口、记忆层回访与真实战败重试），`--forks` 对每个选择前稳定检查点重放其余 option 并在强制选择后有限跟进由选择解锁的 `source=choice` 与近身/区域事件；`WorldScene.handleCombatDefeat` 在团灭时只对带重试契约的遭遇向正式导演上报 `lost`，并通过 `mergePreservedCheckpointProgress` 让检查点恢复保留败退进度；普通遭遇保持战前检查点重打，读旧档不混入当前局进度。

## 3. 自动通关实测结果

### 3.1 最终路线的真实运行

| 路线 / 切片 | 起点 | 结果 | 步数 | 耗时 | quests | events | choiceCases | encounters | repeat | reset | resetSide | skipHandover | endings | classes |
|---|---|---|---:|---|---:|---:|---:|---:|---:|---:|---:|---|---:|---:|
| 序章 `prologue` | 新局 | 到达 `grafton-mission` 完成 | 25 | 约 7s | - | - | - | 3 | - | - | - | - | - | - |
| 主路线 `main` | 新局 | 到达 `quest-453` 完成（主线 253/253） | 1256 | 337s | 256/422 | 522/859 | 53/254 | 116/191 | 0/11 | - | 13/13 | 1/2 | 0/4 | 1/7 |
| 真结局 `true` | 新局 | 到达 `event-seq-70-end-true`（主线 317/317） | 1546 | 732s | 319/422 | 690/859 | 64/254 | 152/191 | 0/11 | - | 13/13 | 1/2 | 1/4 | 1/7 |
| 暗线 `dark` | 新局 | 到达 `event-seq-70-end-dark`（主线 317/317） | 1549 | 714s | 319/422 | 690/859 | 64/254 | 153/191 | 0/11 | - | 13/13 | 1/2 | 1/4 | 1/7 |
| 冬季 `winter` | 新局 | 到达 `event-seq-70-end-winter`（主线 317/317） | 1549 | 728s | 319/422 | 690/859 | 64/254 | 153/191 | 0/11 | - | 13/13 | 1/2 | 1/4 | 1/7 |
| 苦甜 `bittersweet` | 新局 | 到达 `event-seq-70-end-bittersweet`（主线 317/317） | 1549 | 703s | 319/422 | 690/859 | 64/254 | 153/191 | 0/11 | - | 13/13 | 1/2 | 1/4 | 1/7 |
| 真结局 + 途中支线 + 覆盖 + 分叉 `true --complete-side-quests --cover-all-events --forks --max-steps 7000` | 新局 | 到达 `event-seq-70-end-true`，支线 105/105，重复任务 11/11，`issues = 0` | 2493 | 1758s | 422/422 | 850/859 | 251/254 | 189/191 | 11/11 | 6/7 | 13/13 | 2/2 | 2/4 | 1/7 |

四条结局路线均在一次真实新局中完成 317/317 条主线并触发各自结局事件，`issues = 0`。表中旧路线行的 `reset` 因旧台账口径未更新而记为 `-`，最终精确口径以覆盖模式与 `second-cycle` 运行为准。完整覆盖新局一次跑通 422/422 任务、105/105 支线与 11/11 重复任务二周期，记录 254 个选择前检查点并重放 151 个 case。

### 3.2 覆盖补齐运行与合并结果

- **瞬态窗口切片**：`--route main --until-quest quest-107 --cover-all-events --max-cover-events 1000` 从新局 382 步（84.6 秒，`issues = 0`）触发 `event-197`；从合法里程碑存档继续到 `quest-325` 的切片触发 `event-246/266/406`（`issues = 0`）。这 4 个事件在完整覆盖新局里因为默认 `--max-cover-events 300` 上限被截断，单独放宽上限后全部在各自 `quest-107 ready`、`quest-210 active`、`quest-325 active` 窗口内由真实玩家动作触发。
- **第二周期终局**：从合法终局存档 `--complete-side-quests --cover-all-events --max-cover-events 1000` 运行 65 步（51 秒，`issues = 0`），真实走通 `event-544` 重接 `quest-482 → quest-453` 并触发 `event-547` 与 `reset 7/7`，证明 `event-547` 依赖的终局第二周期可自然到达。
- **职业矩阵**：`--matrix-classes` 在 7 个正式职业上各跑到 `quest-44`，本轮 7 行全部完成（`classes 7/7`，总计 146.8 秒，`issues = 0`）。每个职业都完成 `knight-uniform`、取得对应 `classIds` 奖励装备、自动穿戴并完成 `equipped-item-shortcut` 任务 `quest-32`，实际执行换装姿态 `attack, fall-down, idle, lie-down, lie-side, sway`。
- **选择分叉与多路线合并**：本索引中 `true --complete-side-quests --cover-all-events --forks` 重放 151 个 case；覆盖 `skipHandover 2/2`、记忆层/回答菜单/门菜单等分支。单次完整跑覆盖 251/254 个 choice case，剩余 3 个是暗线/冬季路线的 `event-seq-67-complete` n-3 分支（已由同日暗线/冬季新局报告覆盖）；四条结局路线的运行合计覆盖 `endings 4/4`。
- **最终合并覆盖**：用 `node tools/run-story-playthrough.ts --merge-report <报告> ...` 合并本轮完整新局、`cover-197` 切片、`cover-transient5` 切片、`second-cycle`、暗线/冬季路线、分叉结果与七职业矩阵报告的 `executedIds`，得到 `quests 422/422`、`events 859/859`、`choiceCases 254/254`、`encounters 191/191`、`repeatQuests 11/11`、`resetQuests 7/7`、`resetSideQuests 13/13`、`skipHandover 2/2`、`endings 4/4`、`classes 7/7`，全部运行 `issues = 0`。CLI 只读取各报告的真实 `executedIds`，不手工补 id；`audit:story:matrix` 本身不是 100% 覆盖单一命令，完整并集需要显式合并这些报告。合并旧 `/tmp/second-cycle.json` 时会提示 `repeatQuests` 多出 7 个重置驱动任务 ID，这是台账修复前写入的旧报告；当前台账只把 `quest.repeat` 任务记入 `repeatQuests`，重新运行该切片后提示消失。
- **证据文件位置**：完整报告 JSON 与日志属于本次运行的临时产物（`/tmp` 与 `.diagnostics/`），提交进仓库的是本报告、测试和 CLI；关键输入为 `/tmp/final-true-cover.json`、`/tmp/cover-197.json`、`/tmp/cover-transient5.json`、`/tmp/second-cycle.json`、`/tmp/final-matrix.json`、`/tmp/final-dark.json`、`/tmp/final-winter.json` 与 `/tmp/forks-dark-result.json`，可用 `--merge-report` 复跑并集。

### 3.3 里程碑

20 个显式里程碑定义在 `tests/support/campaign-route-profiles.ts`，由 `tools/run-story-playthrough.ts --export-milestones` 导出到 `.diagnostics/playthrough/milestones/`，全部通过 `prepareSavedGame` 校验，`_manifest.json` 记录 `missingMilestones: []`。`.diagnostics/` 被 `.gitignore` 忽略，存档属于本地产物。

## 4. 检出的问题与根因修复

所有问题都由真实运行或断言失败暴露，并在最低层修复；没有在测试里加任务白名单，也没有降低断言来制造绿灯。本轮修正了 3 类生产/内容缺陷与一批覆盖规划器缺陷。

| 问题 | 根因 | 修复与验证 |
|---|---|---|
| 生产团灭后重试事件永远无法出现 | `WorldScene.handleCombatDefeat` 只开失败界面并回检查点，`world-triggers` 只上报 `won`，`event-quest-11-ambush-retry` / `event-seq-11-retry` 的 `lost` 条件永远不成立 | `ac9c4cd0` 引入正式 `lost` 结算；评审后由 `dab14bc1` 收紧为只对带明确败退重试契约的遭遇（`repeat` 事件条件要求该遭遇 `lost` 或对应等待事件不为 `waiting`）结算并保留进度，普通非重试遭遇（如 `event-4`）恢复检查点回到战前重新挑战；团灭面板读旧档不再合并当前局的古剑或败退进度；新增 `story-encounter-defeat-lost.test.ts` 两组回归与投影测试更新 |
| `event-197` 永不触发 | 条件要求 `quest-107=active`，但 `quest-107` 的完成方式是 `talk`，流程直接从 `available` 到 `ready`，从不经过 `active` | `adf3ae52`：条件改为 `quest-107=ready`，同步契约快照并补内容回归测试；`cover-197` 切片在 ready 窗口触发 |
| 记忆层报告菜单（`event-453/454/455/469/470/471/494/495/496/513/514/515`）被清理事件抢跑且报告旗标被清空 | 同 NPC 的近身事件按数组顺序命中，`event-452/468/493/512` 排在报告菜单前并清掉 `report-1/2/3` | `679d4c2d`：给报告菜单事件设 `priority: 1`，近身解析优先命中菜单；补内容回归断言 |
| 记忆 2 层钢门在 `event-548` 后永久隐藏，`quest-482/453` 第二周期与 `event-547` 无法完成 | `entity-vis:kiyan-s-final-memory-layer-2-ecc3d1ca:npc-320` 规则用 `not event-548 completed` 永久封门 | `679d4c2d`：钢门条件改为 `not quest-453 accepted AND (not event-548 completed OR quest-482 ready)`；生成器 `sequel-world-patches.ts` 同步更新并刷新契约快照；`second-cycle` 跑通 `event-547` 与 `reset 7/7` |
| 22 个推回守卫区域事件在测试寻路中不可达 | 导航把所有 pushback 守卫区域当墙，连事件自身的触发格也不可达 | `3dfc91c7`：区域事件可达性检查忽略自身守卫区域（`ignoreGuardEventIds`），守卫事件由真实进入区域触发 |
| 分叉只驱动 `source=choice` 事件，近身/区域选择后果不触发 | `driveChoiceConsequences` 只执行自动选择事件，不触发由选择解锁的近身/区域事件 | `ee92a768`：`driveForkCoverFollowup` 在分叉稳定后按新状态有限跟进近身/区域/事件并并入覆盖台账；补 `event-146` 分支回归测试 |
| 覆盖新局在终局后无限循环 `event-595/choice-34/quest-499` | `fallbackEventCandidates` 把已完成的 source=choice 事件 `event-596` 当作通往目标地图的路径，反复驱动重复近身事件并接取/完成/重置 `quest-499` | `b1d24617`：跳过已完成 choiceEvent、允许 repeat 事件在状态变化后回访、补选择目标地图加权与回归测试 |
| 覆盖跑在 `event-450` 之后永久卡在 `hanun-forest-3` | 重复近身记忆门 `event-527` 无状态变化后 `failedCounts=1` 永久屏蔽，回记忆层的唯一通道被封 | `8ec01b89`：失败记录绑定 `semanticStateSignature()`，状态改变后允许重试、同状态仍屏蔽、总失败次数封顶；`event-527 option-3` 恢复为记忆4层通道 |
| `event-266` / `event-406` 等瞬态窗口仍漏触发 | `event-243/244` 的 placement 是“完成后隐藏自己”被误判为即将关闭窗口；纯演出事件被带 `needed` 加分的推进事件压过；当前地图可触发区域在离开后不可回到 | `8ec01b89` + 本轮收尾：自身隐藏条件不计易失窗口；closing 窗口、纯演出事件与当前地图事件优先级提升；`cover-transient5` 触发 `event-246/266/406` |
| 覆盖台账在加载存档/分叉重放时把整段历史按 reset 记账 | 旧台账只按事件完成粗记 reset/skip，不区分具体节点与真实选择 | `5f9c8a63`：reset/skipHandover 按具体事件节点与 flag 条件精确记账，仅计已获胜遭遇；`58a77ca8` 分叉跟进事件并入台账 |

### 4.1 评审与 deslop 后的关键修正

- **生产败退收紧（`dab14bc1`）**：只对带败退重试契约的遭遇上报 `lost`；普通非重试遭遇恢复检查点回到战前，不再把 `event-4` 这类事件永久标记完成；团灭面板读旧档不再混入当前局古剑/败退进度。
- **规划器/宿主/台账（`a1ce5c37`）**：修复 `weaken-enemy` 未触发死循环、覆盖依赖 400 项截断、`saveLoadRoundtrip` 随机抽取丢失、`replayActions` 不支持 `lose-encounter`、覆盖计数口径与成功前记账、分叉失败未进入 issues、分叉台账未按 baseline 取 delta；另清理死代码与过期注释。
- **独立断言器（`389a1ad8`）**：修复 I-05 任意任务完成周期遮蔽主线断链、I-02 从 `probe.marker` 反推期望的自证循环、遭遇 `definitionId` 观测丢失、真值表缺 `questScriptWaiting`、回血误报、无出口地图落点跳过、`requireCoverage` 空观测通过等问题；校准种子增至 26 个。后续接入项已由 `playthrough-oracle-runtime.ts` 按下述专家评审结论落地。
- **门禁与扫描（`a35d6c29`）**：`@playthrough-sim` 标记扫描支持完整前导注释/BOM/块注释并 fail-closed；拒绝删除 ratchet 基线；内容扫描支持别名/命名空间导入和字面量 `for...of`；生成器/地点审计触发覆盖传递依赖；pre-push 逐 ref 校验并优先 `origin/main`；增量与全量 lint 纳入 `.mjs/.js`；补齐 debug override/prototype/browser 规则绕过，`test:story-playthrough` 自动发现标记测试。
- **CLI 与文档**：`run-story-playthrough` 战役模式按 `success` 判定退出码；`--export-milestones`/`--matrix-classes`/`--cover-all-events` 等选项组合做显式校验，未知任务/职业/存档返回参数错误码 2；移除死别名 `--side-quests-during-route`；新增 `--merge-report` 复跑多报告并集；内容契约快照纳入事件 `priority`；清理过期/矛盾文档与底部重复日志条目。
- **分叉跟进失败入账（`1c5b7ac3`）**：`driveForkCoverFollowup` 汇总触发失败与消息并在结束时抛出，弹窗/结算异常向上传播；`executeForks` 外层捕获后记入 `FORK_REPLAY_FAILED` 并计入 `failed`，不再出现跟进失败但总报告 `issues = 0`。
- **续篇测试去假状态（`291fab7e`、`9e2d940f` 与本轮合法存档夹具）**：`tests/sequel-*.test.ts` 与 `tests/support/sequel-test-helpers.ts` 删除 `script-complete`、`setFlags`、`item-give`/`money-give`、`recordQuestFact` 与 `director.notify`；进度存档从新局自然战斗起步，按真实摆放交互、遭遇战与选择推进续篇主线；早期抉择改由真实事件/战斗/选择产生标记，交付改到真实 NPC/摆放；四结局拆为纯条件规则测试与自然通关 E2E。原版前置改由 `tools/generate-sequel-story-saves.ts` 生成并校验的 `tests/fixtures/story-saves/` 合法存档继续真实交互，`Session.accept`/`Session.complete` 在续篇测试与共享驱动中的配额归零。

### 4.2 续篇兽人支线与结局边界合法存档覆盖

- **默认进度走完第二章兽人支线**：`tests/support/sequel-test-helpers.ts` 的 `runSequelMainline` 默认在 #S32 之后通过真实 giver/target 交互、五场遭遇战与 #S38 选择完成 #S33–#S38，再继续 #S39–#S69；需要没有兽人标记的旧路径时显式传 `orcBranch: 'skipped'`。`tools/generate-sequel-story-saves.ts` 为 23 个进度节点分别生成完成/跳过两套合法存档（共 46 份进度档），默认档在 #S39 之后同时满足 #S33–#S38 均完成且写入 `story:sequel:orc-alliance-secured`，跳过档保留 #S33 available、#S34–#S38 locked 且无该标记。
- **结局边界用真实分支存档实跑**：新增 5 份从合法通关存档真实推进到 #S69 的 `ending-*.json.gz` 前置档，覆盖暗蚀 8/情义 2 仍优先暗线、非暗线情义 2 且真结局硬条件齐备优先滞停之冬、自然低情义（暗蚀 5/情义 1）滞停之冬、暗蚀 6 但未站边凯萨尔（情义 3）无名守望、三项真结局硬条件齐备但人心 4 的无名守望。`tests/sequel-endings.test.ts` 在真实 runtime 触发对应结局事件，断言结局标记、落脚点与尾声文本；真/苦甜结局在兽人支线完成时断言兽人同盟卡，暗线/真结局/缺伸手三条路径分别验证 #S68 站边、伸手与未伸手真实台词。
- **不可达组合的内容证据**：字面空标记 `[]` 在真实内容里不存在（7 个早中期钩子与续篇强制选择必写标记）；`event-seq-67-complete` 的 n-5 暗蚀门槛为 `atLeast: 3`，`opt-2` 写入权重 3 的 `ch4-side-with-kesar`，因此站边必然使暗蚀至少为 6，纯规则中的“站边但暗蚀 5”不可达；`event-seq-50-accept` 的 `opt-0`/`opt-1` 两个分支都写 `story:sequel:sword-reforged`，且 `quest-seq-51..70` 逐级要求前一任务完成，因此不能带着缺失 `sword-reforged` 到达 #S70。这三条保留带内容结构断言与原因说明的纯规则用例，不冒充真实游玩覆盖。
- **夹具契约与校验**：`tests/sequel-story-saves.test.ts` 校验 25 份场景存档、46 份进度存档的 `SAVE_FORMAT`、任务/标记契约，并执行 `tools/generate-sequel-story-saves.ts --check` 核对 `manifest.json` 中全部哈希。

### 4.3 独立断言器接入的专家评审与钢人论证

- **互补专家会诊**：测试真实性专家强调“可选字段缺失直接返回空数组等于假绿”，主张把已承诺检查的缺观测作为失败并区分已验证/失败/不适用/未观测；性能专家用读码成本指出每步全量观察加 BFS/全事件扫描会在数千步和分叉重放上失控，主张动作定向采集 + 稳定状态签名去重 + 内容级缓存；可观测性架构专家指出无头宿主根本没有真实 ExitTrigger 行走、逐帧走位诊断、Phaser 物理体与场景 `rescuePlayer`，并建议把记录器、调度器与纯断言器分离，禁止拿规划意图或被测实现补观测。
- **双向钢人论证**：支持“逐检查点全量 13 项”的最强理由是单命令即可获得全部证据、避免专项探针漂移；其代价是无头宿主无法诚实观测 I-09/I-10/I-11 物理体/I-12 救援/I-01 真实出口，要么补假值要么大改宿主，且成本与中间态误报高。支持“分层接入 + 未观测记账 + 专项探针”的最强理由是每项检查放在真实可观测边界、缺证据显式失败、运行成本可控；其风险是专项探针可能被遗忘或与主流程脱节，因此用 `CampaignPlaythroughResult.oracle` 的 evaluated/missing/notApplicable/unobserved/gaps 账目、必需观察表和负向测试把它结构化为不可静默跳过。
- **最终判断**：采用分层方案。规划器在真实动作边界内联 `I-01`/`I-02`/`I-03`/`I-04`/`I-05`，仅在显式 `oracleCoverageGate` 时运行 `I-13`；`I-06` 至 `I-12` 的无头宿主不可诚实观测部分明确列入 `oracle.unobserved` 并由场景/舞台/走位/跳过/资源专项探针覆盖，不补假值。任何必需观察缺失生成 `ORACLE_OBSERVATION_MISSING` 并使路线失败，oracle 问题以 `ORACLE_<code>` 写入 `issues`/`issues.jsonl` 并保留动作日志、检查点与复现命令。适用条件是无头逻辑通关；若以后宿主能直接提供真实 ExitTrigger/舞台走位/物理体/救援观测，可把这些 code 迁回内联。最大风险是无头宿主与真实场景语义差异导致误报或专项探针被绕过，退出/复核条件是出现系统性误报或必需观察长期缺失。第一步行动已完成：`tests/playthrough-oracle-runtime.test.ts` 覆盖干净小世界零误报、真实内容缺陷负向（I-05 断链、I-04 目标错配）、断开观察来源必报缺失、I-13 覆盖门禁和覆盖命名全等。

## 5. 未覆盖项与人工验收边界

- **自动化未能证明的部分**：不启动浏览器，不验证真实 WebGL 像素观感、CSS 布局精度、音频听感和真机触屏手势；这些由用户在浏览器或真机验收，使用导出的里程碑存档可快速到达现场。
- **覆盖口径**：单次完整覆盖新局（默认上限 300 可选事件）覆盖 `850/859` 事件与 `251/254` choiceCases，被上限截断的 `event-197/246/266/406/35/547/p2-q197-well-ready` 与结局分支通过本轮定向切片、第二周期终局跑、其他结局路线补齐；合并报告后 10 类预期 ID 全部 100% 覆盖且 `issues = 0`。没有通过强制状态或跳过断言补数。
- **移动与战斗边界**：自动通关的移动验证的是地图出口连通、可达站立格、交互范围与优先级、剧情区域覆盖；交互时运行时直接把玩家放到可达交互格，不验证连续行走、Arcade 碰撞物理、朝向路径与每帧速度。遭遇战使用真实 `settleEnemyDefeat`、掉落、任务事实和导演判胜，但战利品在敌人落点调用 `collectNearby`，不要求玩家逐件走到掉落旁；`weakenEnemy` 通过调用 `director.healthChanged` 把敌人降到 30% 阈值来触发对应事件，不模拟逐帧战斗伤害。真实 `WorldCombat` 表现与物理移动由现有场景/战斗单测与人工验收覆盖。
- **独立断言器边界**：无头自动通关内联评估 `I-01` 至 `I-05`（显式覆盖门禁时含 `I-13`），但 `I-01` 跨图只核对目标地图内路径、`I-02` 不含实际选中格/头顶图标、`I-04` 跨图战斗前缀等缺口写入 `oracle.gaps`；`I-06` 至 `I-12` 的舞台快照/走位诊断/跳过等价/物理体/救援由场景或专项探针覆盖并列入 `oracle.unobserved`，报告不会把未观测项显示为通过。
- **随机性**：遭遇与掉落使用注入的固定种子 PRNG；正式存档的 `savedAt` 时间戳仍使序列化字节哈希每次不同，状态比较不受影响。

## 6. 复现命令

```bash
npm run lint:code
npm run typecheck
npm run typecheck:tools
npm run lint:wiki
npm run audit:story:fast
npm run audit:story:full
npm run test:story-playthrough  # 仅用户明确要求时运行带 @playthrough-sim 的模拟真实游玩测试
node tools/run-story-playthrough.ts --merge-report /tmp/final-true-cover.json --merge-report /tmp/cover-197.json --merge-report /tmp/cover-transient5.json --merge-report /tmp/second-cycle.json --merge-report /tmp/final-matrix.json --merge-report /tmp/final-dark.json --merge-report /tmp/final-winter.json --merge-report /tmp/forks-dark-result.json --out /tmp/merged-coverage.json
node tools/run-story-playthrough.ts --route main --until-quest quest-453
node tools/run-story-playthrough.ts --route true --complete-side-quests
node tools/run-story-playthrough.ts --route true --complete-side-quests --cover-all-events --forks --max-steps 7000
node tools/run-story-playthrough.ts --route main --until-quest quest-107 --cover-all-events --max-cover-events 1000
node tools/run-story-playthrough.ts --route main --until-quest quest-44 --forks
node tools/run-story-playthrough.ts --matrix-classes
node tools/run-story-playthrough.ts --route all --export-milestones
```

故障台账与完整报告写入 `.diagnostics/playthrough/`（`issues.jsonl`、`last-stable.json`、`milestones/` 与 `--out` 指定文件），这些本地文件不进 Git。
