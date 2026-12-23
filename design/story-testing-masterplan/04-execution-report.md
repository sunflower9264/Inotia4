# 测试体系评审、落地与自动通关执行报告

日期：2026-12-23。本报告记录两份方案的评审结果、实际落地的代码与门禁、真实运行数据、检出的问题及未覆盖项。结论只依据仓库内可复跑的测试与 CLI 输出。

## 1. 已完成的评审与方案修订

6 个只读评审核对两份原方案，分别覆盖方案一事实、方案二接口与计数、架构可行性、测试可信度、方案一执行顺序、剧情内容覆盖。评审结论与逐项修订记录在 [03-review-findings.md](03-review-findings.md)。两份施工图已同步修订为 [01-test-gate-remediation-plan.md](01-test-gate-remediation-plan.md) 与 [02-automated-story-playthrough-plan.md](02-automated-story-playthrough-plan.md)。

评审确认并修正的主要事实包括：192 个 `waitEncounter` 对应 191 个唯一遭遇（145 个带 `barriers`、47 个无墙）；`lost` 出口不是生产公开玩家路径，团灭真实流程是败回检查点重打；`health-below-30` 阈值是 30%；Node 不能直接加载真实 Phaser 场景；`tests/` 存量有 100 处显式 `any`、13 处内联 `import(...)` 类型与 18 个文件的原型篡改；原 `audit:story:full` 不是 `audit:story:fast` 的超集。

## 2. 已落地的测试底座与门禁

- **可见实体与交互单点**：`src/domain/world-entity-visibility.ts` 导出 `projectVisibleMapEntities`，`src/domain/interaction.ts` 导出 `resolveWorldEntityInteraction` 与 `InteractionAction`。正式场景、`quest-e2e-navigation.ts`、`story-playthrough.ts`、`story-test-runtime.ts` 改为同一实现；导航可见性缓存键补上宝箱与古剑修订号。
- **移除测试造假驱动**：`quest-segment-save.test.ts` 与 `main-story-presentation-batch3.test.ts` 迁移到自然前置运行，随后删除 `tests/support/quest-segment.ts`；`story-headless-content.ts`、`story-headless-parity.ts`、`quest-e2e-indexes.ts`、`quest-definition-index.ts` 清理命令式摆放与敌怪分支；`tests/support/sequel-test-helpers.ts` 的 `forceAvailable`、`forceProgress` 调用清零。
- **测试目录清理与 AST 门禁**：清理 18 个文件的 `t.mock.method(生产类.prototype)`、原型赋值/删除与 `Object.setPrototypeOf`；清理 100 处显式 `any` 与 13 处内联 `import(...)` 类型。`tools/lint-code.ts` 对 `tests/**` 启用 `no-explicit-any`、`no-empty-catch`、`no-ts-suppression`、`no-inline-import-type`、`no-prototype-tampering`、`no-browser-automation`、`no-imperative-test-speaker-fabrication` 与 `no-quest-debug-override-leak`。`tools/lint-code-ratchet.json` 冻结 20 个集成测试文件共 100 次调用，`tests/support/**` 与 `tests/helpers/**` 配额为 0；`pre-commit` 拒绝调高基线。
- **内容桶与门禁**：`tools/content-read-scan.ts` 用 TypeScript AST 识别 `contentUrl`、模板字符串、`path.join`、目录扫描等读取方式；`tools/test-affected.ts` 新增 `audit:stage-maps`、`story:generators-check`（四个生成器 `--check`）、`.githooks/**` 与 `package.json` 映射；`audit:story:fast` 纳入生成器校验，`audit:story:full` 成为真超集；`.githooks/pre-commit` 用 `git status --porcelain=v1 -z` 拦截半暂存，`pre-push` 使用推送输入、`merge-base`、本地 `main` 或空树基线，不能确定时拒绝推送。
- **自动通关宿主与断言器**：`tests/support/playthrough-harness.ts` 封装真实 `Session`、`StoryDirector`、`GameUI`、剧情演出与遭遇/寻路规则，提供玩家动作原语、稳定检查点、`prepareSavedGame` 校验、随机种子与动作日志；`tests/support/playthrough-oracle.ts` 及 `playthrough-oracle-*.ts` 实现 I-01 至 I-13 独立检查器（独立 BFS、交互真值表、内容推导期望、资产目录校验等），`tests/story-oracle-calibration.test.ts` 用 23 个缺陷种子、13 个断言码校准，并验证禁用断言后校准失败。
- **真实玩家路径测试**：`tests/story-ui-dom-playthrough.test.ts` 通过 `installMenuDom` 驱动真实 `StoryUI`/`FormalUiView`/`GameUI` 点击对白、跳过、选项、任务弹窗确认/取消、菜单与存档页；`tests/playthrough-save-persistence.test.ts` 覆盖正式存档编码、JSON 持久化、读档恢复进行中任务、宝箱、触发接触、跨图落点与演出清场状态，连续两次读档不重演事件。

## 3. 自动通关实测结果

### 3.1 路线结果

| 路线 | 起点 | 结果 | 步数 | 耗时 | quests | events | choiceCases | encounters | repeat | reset | resetSide | skipHandover | endings | classes |
|---|---|---|---|---:|---|---:|---:|---:|---:|---:|---:|---|---:|---:|---:|
| 序章 `prologue` | 新局 | 到达 `grafton-mission` 完成 | 25 | 约 7s | - | - | - | 3 | - | - | - | - | - | - |
| 主路线 `main` | 新局 | 到达 `quest-453` 完成（主线 253/253） | 1256 | 337s | 256/422 | 522/859 | 53/254 | 116/191 | 0/11 | 7/7 | 13/13 | 1/2 | 0/4 | 1/7 |
| 真结局 `true` | 新局 | 到达 `event-seq-70-end-true`（主线 317/317） | 1546 | 732s | 319/422 | 690/859 | 64/254 | 152/191 | 0/11 | 7/7 | 13/13 | 1/2 | 1/4 | 1/7 |
| 暗线 `dark` | 新局 | 到达 `event-seq-70-end-dark`（主线 317/317） | 1549 | 714s | 319/422 | 690/859 | 64/254 | 153/191 | 0/11 | 7/7 | 13/13 | 1/2 | 1/4 | 1/7 |
| 冬季 `winter` | 新局 | 到达 `event-seq-70-end-winter`（主线 317/317） | 1549 | 728s | 319/422 | 690/859 | 64/254 | 153/191 | 0/11 | 7/7 | 13/13 | 1/2 | 1/4 | 1/7 |
| 苦甜 `bittersweet` | 新局 | 到达 `event-seq-70-end-bittersweet`（主线 317/317） | 1549 | 703s | 319/422 | 690/859 | 64/254 | 153/191 | 0/11 | 7/7 | 13/13 | 1/2 | 1/4 | 1/7 |
| 真结局 + 途中支线 `true --complete-side-quests` | 新局 | 到达 `event-seq-70-end-true`，支线 105/105，重复任务第二周期 11/11 | 2272 | 846s | 422/422 | 757/859 | 67/254 | 189/191 | 11/11 | 7/7 | 13/13 | 1/2 | 1/4 | 1/7 |

四条结局路线均在一次真实新局中完成 317/317 条主线并触发各自结局事件，`issues = 0`。`endings 1/4` 是单条路线覆盖值，四条路线合计覆盖 4/4 个结局事件。四条路线并行运行共约 12 分钟；串行运行会更久，因此 `audit:story:matrix` 不进入 pre-commit。

### 3.2 覆盖扩展运行

- **职业矩阵**：`--matrix-classes` 在 7 个正式职业上各跑到 `quest-44`，共约 132 秒，`classes 7/7`。每个职业都完成 `knight-uniform`、取得对应 `classIds` 奖励装备、自动穿戴并完成 `equipped-item-shortcut` 任务 `quest-32`，实际执行换装姿态 `attack, fall-down, idle, lie-down, lie-side, sway`。
- **支线途中接取与重复任务**：`--complete-side-quests` 默认启用 `--side-quests-during-route`，在推进途中接取支线。真结局路线完整新局实测支线 `105/105`、`quests 422/422`、`events 757/859`、`encounters 189/191`、`repeat 11/11`、`reset 7/7`、`resetSide 13/13`，`issues = 0`，耗时 846 秒。11 个 `repeat: true` 任务均完成第二周期（`completedCycles = 2`，`receiptCycle = 1`），奖励收据未异常重复。到达终局后再补支线的旧模式仍为 96/105，因为部分接取 NPC 在终局地图不可达；途中接取已全部解决。
- **选择分叉**：主路线 `--forks` 记录 60 个选择前稳定检查点，重放 102 个 case，`choiceCases 161/254`；真结局、暗线、冬季、苦甜续跑分叉分别重放 16、11、11、10 个 case；`quest-44` 分叉切片重放 27 个 case，覆盖 `skipHandover 2/2`（`event-quest-29-negotiation#threaten-won` 与 `#bribe-success`），循环菜单 `event-408/409/410/415/416/417` 的全部 option 已覆盖。分叉运行合并后 `choiceCases 207/254`；再并入完整真结局途中支线路线直接观测到的 3 个 case（`event-544` option-1、`quest-471` 完成分支 `tease`、`event-seq-38-complete` opt-0）后为 `210/254`，剩余 44 个缺口的原因见第 5 节。分叉或续跑结果里的 `quests/events/encounters` 计数是恢复与重放模式的局部计数，不与完整新局路线直接比较，只合并 `executedChoiceCases` 等实际执行标识。
- **证据文件位置**：完整报告的 JSON 与本地日志属于本次运行的临时产物（`/tmp` 与 `.diagnostics/`），提交进仓库的是本报告、测试和 CLI；`/tmp/repeat-final-result.json` 记录了重复任务第二周期的 `receiptCycle=1` 明细，`full-true-side-result.json` 的 `repeatQuests` 保存状态、周期与奖励简化字段。

### 3.3 里程碑

20 个显式里程碑定义在 `tests/support/campaign-route-profiles.ts`，由 `tools/run-story-playthrough.ts --export-milestones` 导出到 `.diagnostics/playthrough/milestones/`，全部通过 `prepareSavedGame` 校验，`_manifest.json` 记录 `missingMilestones: []`。`.diagnostics/` 被 `.gitignore` 忽略，存档属于本地产物。

## 4. 检出的问题与根因修复

所有问题都由真实运行或断言失败暴露，并在最低层修复；没有在测试里加任务白名单，也没有改生产内容或降低断言来制造绿灯。截至本报告未发现可复现的生产游戏内容缺陷。

| 问题 | 根因 | 修复与验证 |
|---|---|---|
| 可堆叠地面物品永远拾取失败 | `PlaythroughHarness` 把返回 `void` 的背包调用包成 `Boolean(...)`，恒为 false，`collectNearby` 不丢弃物品 | 改为显式 `acceptGroundReward` 回调并补回归测试 `地面可堆叠任务物品拾取会真正进入背包` |
| 链式任务弹窗确认后误报状态不稳定 | 确认 `complete:quest-305` 时脚本立即打开 `start:quest-306`，稳定检查早于二次 `settle` | 确认后先 `settle()`，无新弹窗再检查稳定；从检查点推进 `quest-305 → quest-320` |
| `quest-96` 卡在流放之地 6→9 层六扇门 | 无任务归属世界事件 `event-549` 解锁 `itemDropRules` 钥匙掉落，`event-550/551/552` 消耗钥匙并隐藏门，规划器此前不探索无归属世界事件 | 增加可达世界事件回退、条件掉落规则刷取与无进展保护；自然完成 `quest-96` 后续推进 |
| `health-below-30` 等待事件被重复派发 | `event-360` 已处于 waiting 且已创建遭遇，规划器仍反复选 `weakenEnemy` | 事件候选跳过 running/waiting run，`advanceEvent` 拒绝重复派发活跃事件 |
| 待交付任务先交付导致前置剧情永久丢失 | `quest-219` ready 时区域事件 `event-256` 应先触发，旧策略先交付 | ready 任务先执行可触发关联事件再交付，`quest-219 → quest-235` 自然通过 |
| 记忆层菜单重复接取已完成主线 | 无路由选择评分复用默认策略反复选 option-0，已完成任务进入新周期 | 按任务效果评分，重接已完成主线扣分并纳入 frontier 距离 |
| 主线卡在 `quest-318` | 依赖闭包不解析 `encounter` 条件，无法从 `event-401-battle` 回查 `event-401 → event-400 → quest-340` | 依赖闭包加入 encounter/战斗触发事件/关联任务回溯，主路线打通至 `quest-453` |
| 结局路线卡在 `quest-seq-39` | 记忆之门选择把 2 层得分算得高于 1 层，传送后无法回到 1 层 | `directChoiceMaps` 对 direct 目标加权，选择 `option-0`；四条结局路线均跑通 |
| 里程碑漏导出 `main-08-final-memory` | `quest-453` 完成后立即被事件重置，旧判断不看 `completedCycles` | 里程碑捕获改用 `questCompleted()` 支持 `completedCycles` |
| 途中支线阻塞 9 条 | 终局后部分接取 NPC 所在地图已不可达，且部分交互被暂时路障阻挡会被当作永久失败 | 支线改为推进途中接取（`--side-quests-during-route` 默认随 `--complete-side-quests` 启用），增加 NPC 交互资格与可达交互格预检；真结局路线支线 105/105、quests 422/422 |

## 5. 未覆盖项与人工验收边界

- **自动化未能证明的部分**：不启动浏览器，不验证真实 WebGL 像素观感、CSS 布局精度、音频听感和真机触屏手势；这些由用户在浏览器或真机验收，使用导出的里程碑存档可快速到达现场。
- **覆盖缺口**：真结局 + 途中支线模式覆盖 `quests 422/422`、`repeat 11/11`、`reset 7/7`、`resetSide 13/13`、`encounters 189/191`、`events 757/859`；分叉运行合并后 `choiceCases 207/254`，并入完整真结局路线观测后为 `210/254`，`skipHandover 2/2` 在 `quest-44` 分叉切片中验证。剩余 44 个 choice case 为：可选 NPC 菜单 18 个（`event-128/146/177/186/189/192/195/259/319` 未在主路线触发）、记忆层任务组菜单 16 个（`event-455/471/496/515` 被 `event-452` 自动完成）、记忆之门菜单 8 个（`event-488` 3 个、`event-508` 4 个、`event-544` 剩余 1 个，未走早期楼层入口）、`quest-471` 完成分支 `deny` 1 个、续篇支线 `event-seq-38-complete` 剩余 1 个。未覆盖的 2 个遭遇是 `event-quest-11-ambush-retry-battle` 与 `event-quest-29-guards-battle`，分别属于重试与谈判分支；其余 102 个未触发事件多数是未走的分支/可选事件，覆盖台账对缺失事件给出粗粒度原因（“依赖事件或分支未在该路线触发”），精确到机制的缺口以本节分类为准。`main` 与四条结局路线未带 `--complete-side-quests` 时的覆盖值较低，是路线选项差异，不是断言放水。没有通过强制状态或跳过断言补数。
- **移动与战斗边界**：自动通关的移动验证的是地图出口连通、可达站立格、交互范围与优先级、剧情区域覆盖；交互时运行时直接把玩家放到可达交互格，不验证连续行走、Arcade 碰撞物理、朝向路径与每帧速度。遭遇战使用真实 `settleEnemyDefeat`、掉落、任务事实和导演判胜，但战利品在敌人落点调用 `collectNearby`，不要求玩家逐件走到掉落旁；`weakenEnemy` 通过调用 `director.healthChanged` 把敌人降到 30% 阈值来触发对应事件，不模拟逐帧战斗伤害。真实 `WorldCombat` 表现与物理移动由现有场景/战斗单测与人工验收覆盖。
- **随机性**：遭遇与掉落使用注入的固定种子 PRNG；正式存档的 `savedAt` 时间戳仍使序列化字节哈希每次不同，状态比较不受影响。

## 6. 复现命令

```bash
npm run lint:code
npm run typecheck
npm run typecheck:tools
npm run lint:wiki
npm run audit:story:fast
npm run audit:story:full
npm run test:story-playthrough
node tools/run-story-playthrough.ts --route main --until-quest quest-453
node tools/run-story-playthrough.ts --route true --complete-side-quests
node tools/run-story-playthrough.ts --route main --until-quest quest-44 --forks
node tools/run-story-playthrough.ts --matrix-classes
node tools/run-story-playthrough.ts --route all --export-milestones
```

故障台账与完整报告写入 `.diagnostics/playthrough/`（`issues.jsonl`、`last-stable.json`、`milestones/` 与 `--out` 指定文件），这些本地文件不进 Git。