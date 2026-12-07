# src/debug

纯 TypeScript 调试能力层：提供单一 GM 动作实现、无头剧情推进引擎与全战役任务因果推导，Node 测试与浏览器共用。

## 文件

- `gm-actions.ts`、`gm-quest-completion.ts`：GM 动作唯一入口；剧情跳转和「完成任务」都从当前存档调用 `advanceStoryHeadless` 跑到目标阶段，只安装状态并投影世界（触摸面板、`globalThis.gm` 与无头测试共用）。
- `story-headless.ts`、`story-headless-content.ts`、`story-headless-load.ts`、`story-headless-items.ts`、`story-headless-parity.ts`：唯一剧情推进引擎。用真实 `StoryDirector`、真实 `Session`、关闭表现和固定战斗结算，把存档向前推进到 `available` / `active` / `ready` / `completed`；`story-headless-load.ts` 按任务链读取内容，扫描地图刷怪表与任务物品生成点，只把任务链会消费的地图交给引擎；`npm run test:quest` 与等价性测试共用。
- `quest-catalog.ts`：230 个任务组目录。
- `quest-jump.ts`、`quest-jump-derivation.ts`、`quest-jump-index.ts`、`quest-jump-replay.ts`、`quest-jump-visibility.ts`、`quest-jump-history.ts`：因果依赖图推导、世界摆放/刷怪开关重放与落点计算；`planQuestStart` 只读，给 `previewQuestDebug` 和跳转阶段判定用，不写会话状态。

## 红线与不变量

- **零 Phaser / 零 UI 依赖**：严禁引入 `phaser`、`scenes/`、`rendering/` 或 `ui/`；诊断上报地址只从 `application/endpoints.ts` 读取，不硬编码域名；会话关闭时调 `GmActions.dispose()` 释放日志引用。
- **推进只有一个引擎**：正线跳转、GM「完成任务」和工具验证都通过 `advanceStoryHeadless` 向前推进；`quest-jump*` 只提供预览、因果历史与落点推导，不直接写任务簿或运行时状态。推进只走目标任务链，不主动触发路线之外的环境事件（例如走路清路障顺带触发的 `event-57`），玩家之后自然经过时仍按正式条件触发；请求比当前更早的阶段时无法向前到达，按失败回滚。
- **跳转交接事务与锁顺序**：面板跳转先经手动存档落盘再执行；动作层按以下顺序交接：`capture()` 拍会话、世界与检查点快照 → `holdTriggers()`、`storyJumpActive` 标记与 `setAutomaticEventFilter(false)` 挡住自动触发并暂停自动存档 → `content(questId)` 按目标任务链加载内容 → `advanceStoryHeadless` 从事务开始的那份 `before.session` 向前推进 → 未到达目标阶段时还原快照回滚 → `applyState` 安装推进结果并恢复导演运行态 → `project` 只把正式场景投影到目标地图（不写 `travel` 命令）→ `finish` 释放触发锁、刷新检查点并补写一次自动存档。加载期间不另拍推进会覆盖的源状态，回滚与安装都只认 `before`。
- **边界保护**：状态页「完成任务」也从当前存档调用 `advanceStoryHeadless` 推进到 `completed`，走真实接取、战斗、采集、购买与交付。推进期间 `storyBusy` 全局互斥，同步 GM 动作、脱困与另一次跳转或完成都直接返回「剧情推进中」。成功后用 `StoryDirector.questNotice('complete', quest)` 补播正式完成弹窗，日志外任务由展示驱动自行跳过；弹窗抛错只作为警告返回，不撤销任务结果，仍释放触发锁并补存档。无头推进为购买任务物品临时补足金币时，把补足金额写进 warnings，并合并进 `completeCurrentQuest` 的最终返回原因，不静默改状态。道具发放过滤仅地面拾取物与 `storyEquipment` 剧情专属装备；无敌/无限蓝/无 CD/一击必杀/10 倍技能点开关均为运行时态，不写入存档结构。

## 关联 Wiki 与验证

- 关联概念页：[GM 调试与诊断日志](../../docs/debugging-and-diagnostics.md)、[剧情与任务](../../docs/story-and-quests.md)。
- 验证：`npm test -- tests/gm-actions.test.ts tests/gm-quest-jump.test.ts tests/gm-complete-golem.test.ts tests/quest-jump.test.ts tests/quest-jump-history.test.ts tests/story-headless.test.ts`；`npm run audit:story:jump` 比较跳转与完成同自然游玩的等价性。
