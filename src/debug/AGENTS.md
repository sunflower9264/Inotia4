# src/debug

纯 TypeScript 调试能力层：提供单一 GM 动作实现、无头剧情推进引擎与全战役任务因果推导，Node 测试与浏览器共用。

## 文件

- `gm-actions.ts`、`gm-quest-completion.ts`：GM 动作唯一入口；剧情跳转和「完成任务」都从当前存档调用 `advanceStoryHeadless` 跑到目标阶段，只安装状态并投影世界（触摸面板、`globalThis.gm` 与无头测试共用）。
- `story-headless.ts`、`story-headless-content.ts`、`story-headless-items.ts`、`story-headless-parity.ts`：唯一剧情推进引擎。用真实 `StoryDirector`、真实 `Session`、关闭表现和固定战斗结算，把存档向前推进到 `available` / `active` / `ready` / `completed`；`npm run test:quest` 与等价性测试共用。
- `quest-catalog.ts`：230 个任务组目录。
- `quest-jump.ts`、`quest-jump-derivation.ts`、`quest-jump-index.ts`、`quest-jump-replay.ts`、`quest-jump-visibility.ts`、`quest-jump-history.ts`：因果依赖图推导、世界摆放/刷怪开关重放与落点计算；`planQuestStart` 只读，给 `previewQuestDebug` 和跳转阶段判定用，不写会话状态。

## 红线与不变量

- **零 Phaser / 零 UI 依赖**：严禁引入 `phaser`、`scenes/`、`rendering/` 或 `ui/`；诊断上报地址只从 `application/endpoints.ts` 读取，不硬编码域名；会话关闭时调 `GmActions.dispose()` 释放日志引用。
- **推进只有一个引擎**：正线跳转、GM「完成任务」和工具验证都通过 `advanceStoryHeadless` 向前推进；`quest-jump*` 只提供预览、因果历史与落点推导，不直接写任务簿或运行时状态。推进只走目标任务链，不主动触发路线之外的环境事件（例如走路清路障顺带触发的 `event-57`），玩家之后自然经过时仍按正式条件触发；请求比当前更早的阶段时无法向前到达，按失败回滚。
- **跳转交接事务与锁顺序**：面板跳转先经手动存档落盘再执行；设置期挂 `holdTriggers()` 与 `setAutomaticEventFilter(() => false)` 并暂停自动存档，`travel` 结束的 `finally` 块中（`holdTriggers()` 仍生效期间）先恢复 `setAutomaticEventFilter(undefined)`，随后 `releaseTriggers()` 与显式 `play()` **同步衔接（中间禁插 `await`）**，等待 `settled()`（含剧情战斗真正结束）后清 `clearDebugOverrides()`、刷新检查点与自动存档。
- **边界保护**：状态页「完成任务」按正式完成通道执行（`interactionEvent` → 事件索引里结算该任务的事件/脚本；有交付 NPC 时才优先 `completeScript`），只补接取、交付物和目标条件，不另发奖励；同步结算的任务补播正式完成弹窗；同一完成事件会结算的兄弟任务，其交付物按全部待结算任务的总量补齐；遇到挂起的剧情战斗（含事件级 `waitEncounter`）必须优先结算该战斗；完成剧情启动失败时撤回临时补入的交付物；道具发放过滤仅地面拾取物与 `storyEquipment` 剧情专属装备；无敌/无限蓝/无 CD/一击必杀/10 倍技能点开关均为运行时态，不写入存档结构。

## 关联 Wiki 与验证

- 关联概念页：[GM 调试与诊断日志](../../docs/debugging-and-diagnostics.md)、[剧情与任务](../../docs/story-and-quests.md)。
- 验证：`npm test -- tests/gm-actions.test.ts tests/gm-quest-jump.test.ts tests/gm-complete-golem.test.ts tests/quest-jump.test.ts tests/quest-jump-history.test.ts tests/story-headless.test.ts`。
