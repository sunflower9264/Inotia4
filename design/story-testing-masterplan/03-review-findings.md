# 方案评审结论与修订记录

评审日期：2026-12-23。6 个只读评审并行核对仓库，分别负责方案一事实、方案二接口与计数、方案二架构、测试可信度、方案一执行顺序、剧情内容覆盖。所有问题按仓库源码、脚本或内容统计取证，没有采纳无法复现的猜测。

## 已修正的主要问题

| 编号 | 原方案问题 | 评审证据 | 修订位置 |
|---|---|---|---|
| R-01 | 方案一把 7 个测试列为内容桶漏跑，其中 3 个只读临时目录；`maps` 桶清单混入只读 campaign 的测试 | `tests/content-build.test.ts`、`tests/asset-report.test.ts`、`tests/build-version.test.ts` 使用临时目录；`story-contract` 等只读 `campaign.json` | 方案一 2.4、阶段 4 |
| R-02 | 新增投影函数的类型名与参数不兼容，遗漏 authored/base 差异与导航缓存失效 | `world-entity-visibility.ts` 导出 `WorldEntityVisibilityPort`；`world-story-projection.ts`、`quest-e2e-navigation.ts`、`story-playthrough.ts` 三处合并逻辑不同；`quest-e2e-navigation.ts` 缓存键缺宝箱与古剑修订 | 方案一 2.1 |
| R-03 | 交互统一未定义真值表，`InteractionAction` 未导出，`mapId` 与 `objective` 语义有行为差异 | `src/domain/interaction.ts`、`src/scenes/world-interactions.ts`、`tests/support/story-test-runtime.ts` | 方案一 2.1 |
| R-04 | 原型篡改只列 13 个文件且规则不拦 `t.mock.method`；`any` 与内联 import 类型数量被低估 | 原型写入涉及 18 个文件，包含赋值、mock 和 `setPrototypeOf`；tests 中显式 `any` 100 处 / 19 文件，内联 import 类型 13 处 / 9 文件 | 方案一 1、2.3、阶段 2、3 |
| R-05 | debug override 棘轮与 `tests/support/sequel-test-helpers.ts` 冲突，且表可被同提交改高 | 全仓 114 次，删除 `quest-segment.ts` 后 107 次；`sequel-test-helpers.ts` 有 3 次 | 方案一 1、2.3，改为独立基线文件加钩子只降不升校验 |
| R-06 | 方案一阶段 3 启用规则后必定失败，旧断言迁移与弹窗类型不一致 | tests 现有 100 处 `any`；`PopupRecord` 与字符串断言不同；`meet-portia`、`quest-184` 需要自然前置链 | 方案一 2.2、阶段 2 先清存量 |
| R-07 | 钩子半暂存正则漏状态，pre-push 回退可能空跑 | `.githooks/pre-push` 无上游时直接 `exit 0`；`--base main` 在 main 上为空 diff；多根 rev-list 结果是多行 | 方案一 2.4，改用 `status -z` 与推送输入/merge-base |
| R-08 | 生成器校验未进发版门禁 | `deploy.ts` 使用 `--skip-static`，`release:story` 不走 `test-affected` | 方案一 2.4、2.5，加入 `audit:story:fast` 与 `release:story` |
| R-09 | 方案二宣称 Node 中运行真实 Phaser `WorldScene`、`StoryStageScene` 与 1 至 2 分钟全通 | Node 导入 Phaser 报 `window is not defined`；现有 fixture 提供整套假 Phaser；单次内容加载与 5077 节点成本高 | 方案二 2.1、5，改为无头真实逻辑层加 DOM 点击链、少量场景集成与人工边界 |
| R-10 | 战败重打按 `lost` 出口设计，不是公开玩家路径 | 生产代码只上报 `won`；团灭走败北界面和检查点回滚；191 个 `battle-lost` 节点为空 | 方案二 2.3、1、3 |
| R-11 | 断言规格存在 API 与语义错误 | `WorldCombat.party.allies` 与 `enabled()` 不存在；`marker` 是图标对象；`resolveWalk` 私有且不可达时抛错；`health-below-30` 为 30% 不是 25%；`stageHidden` 只用于待入场演员；`rescuePlayer` 对副区域会误判 | 方案二 2.5 |
| R-12 | 检查点与故障包过度承诺 | 正式存档不含舞台与演出中段；`prepareSavedGame` 不调用 `restoreStoryWorld`；`director.busy` 时不能存档 | 方案二 2.4，改为稳定检查点、动作日志与随机种子 |
| R-13 | 随机掉落、离屏重生与物品消耗未建模 | 17 个任务物品掉率低于 100%，最低 20%；重生 60 秒，离屏 20 秒；69 个任务使用 `equipped-item-shortcut` | 方案二 2.2、2.3 |
| R-14 | 覆盖口径混用 | 192 个 `waitEncounter` 对应 191 个唯一遭遇，47 个无 `barriers`；13 条 `reset-side-quests` 不是 13 个章节边界；`skipHandover` 是 `quest-29` 两条分支；`#60` 是 `quest-80`，`event-135` 在 #58/#59；20 个里程碑没有定义 | 方案二 1、2.2、3，新增覆盖台账 `I-13` |
| R-15 | 断言自证循环，校准测试用同一实现算期望 | I-02/I-03/I-06/I-11 直接调用生产函数 | 方案二 2.5、4，改为独立预期、golden 或内容推导；历史缺陷种子加禁用断言自检 |
| R-16 | 漏测 DOM 屏幕界面与真实输入路径 | 规则要求屏幕文字/按钮用 DOM，原方案只驱动 `GameUI` 状态机；仓库没有 jsdom | 方案二 2.1，新增 DOM 玩家操作链测试层，并明确真实浏览器人工边界 |
| R-17 | 20 秒与 1 至 2 分钟耗时没有依据 | 内容约 34MB，5077 节点；每节点投影、寻路、存档成本未知 | 方案二 阶段 1，先测单章基准再定预算 |
| R-18 | 现有测试并非“完全没测演出清场” | 16 个测试文件已有 `worldCovered`、`stageOccluded`、`stageHidden`、`rescuePlayer`、`flushStage` 覆盖 | 方案二 1，改为补全战役真实路径串联与独立预期 |

## 已排除的无效建议

- 不在无头测试里启动真实或无头浏览器。根目录规则禁止自动化启动浏览器，修订后的方案把真实渲染、CSS 布局、音频与真机触屏列为人工验收。
- 不改动已锁定的 `SAVE_FORMAT` 规则，不手改续篇与对白包管辖的 `campaign.json` 区域。修复阶段修改相关内容时走对应生成器并执行 `--check`。
- 不在巡航器里为任何任务、事件或角色加跳过白名单。无法覆盖的内容必须作为问题或明确的不适用原因进入覆盖台账。
