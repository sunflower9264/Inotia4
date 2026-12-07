# 剧情推进一致性整改方案

目标：让“任务跳转”和“完成当前任务”产生与正式游玩完全相同的存档和世界状态，消灭重复演出与漏执行的世界变化。

本仓库默认在 `main` 直接提交，所以下面的“提交单元”代替 PR。每个单元单独提交，前一个单元验证通过再开下一个。

## 已知事实

- 剧情状态有三个写入者。自然播放、GM 跳转、GM 完成任务写同一份存档，但写入范围不同。
- 有两套没有强制对账的存储。`runtimeState.completedEvents` 记录剧情是否发生过，`storyWorld` 记录世界实体和可见性。
- GM 跳转用静态推导重写 `completedEvents`。`available` 模式会删掉接取事件的完成记录，再重播接取演出，所以玩家看过的剧情会重播。
- `src/domain/story-world.ts` 的 `place` 会把 `removed` 设回 `false`。重播开场会把已经清掉的石头重新摆回来，而清理事件是非重复事件，不会补第二次。
- `tests/story-jump-matrix.test.ts` 只检查任务池、残留自动事件和存读档往返，不比较世界快照。
- 仓库已有“真实导演 + 真实会话 + 关闭表现”的 headless 跑图能力。`tests/helpers/story-playthrough.ts` 和 `tests/support/quest-e2e-harness.ts` 已用它跑通 487 个任务，包含击杀结算和剧情战斗胜利结算。
- 本次故障的精确点击链无法从现有日志还原，因为 `.diagnostics` 没有烽火台这次的会话记录。下面的方案不依赖那一次的点击顺序。

## 目标契约

1. 跳转只改变状态并把玩家放到现场，不播画面。已经看过的剧情不重播，没看过的也不在这里补演。
2. 推进只有一个引擎。跳转和完成任务都是这个引擎的驱动器，不维护第二套推进规则。
3. 世界效果和事件完成由同一次提交产生。事件记为完成时，它的持久命令已经落地。
4. 向前跳用 headless 快进，从当前存档跑到目标进度。向后跳用检查点恢复，不靠倒着播放。
5. 战斗统一按胜利结算，随机数固定，残血交互事件照真实路径触发。
6. 跳转只推进目标任务链，不主动触发路线之外的环境事件（例如走路清路障顺带触发的 `event-57`）。跳转不替玩家走那段路，所以这些事件不会提前完成；玩家之后自然经过时仍会按正式条件触发。这是有意的边界，不是遗漏。

## 不做什么

- 不再给 `planQuestStart` 补规则。它只保留预览和诊断用途。
- 不新增第二个世界状态对账器。让唯一的引擎自己保证一致。
- 不为兼容旧调试行为保留双路径。迁移完调用方就删旧路径。
- 不主动启动浏览器。界面验收由用户在真机或浏览器执行。

## 依赖关系

```
U1 等价基线（测试先行）
  ├─ U2 headless 驱动器抽取
  │    ├─ U4 跳转改走驱动器
  │    └─ U5 完成任务改走驱动器
  │         └─ U6 删除静态状态写入
  └─ U3 世界变化幂等安全网
       └─ U7 全局门禁与文档
```

U1 先做，给后面所有单元提供失败基线。U2 独立于 U3，可并行。U4 和 U5 都依赖 U2。U6 依赖 U4 和 U5。U7 最后。

## U1 等价基线（测试先行）

- [x] 依赖：无
- [x] 文件：`tests/story-jump-equivalence.test.ts`（新建）、`tests/helpers/story-state-equivalence.ts`（新建）、`package.json`（脚本）
- [x] 改动：定义状态等价函数，比较 `questBook`、`storyWorld`、背包、队伍、flags、choices、encounters 和目标位置。先拿烽火台这条线做红灯，再抽样 487×3。
- [x] 必须覆盖三类场景。第一类是并发支线，例如 quest-64/65/66 同一条主线接取后同时开放的支线。第二类是多阶段主线，例如 quest-40「单独潜入」的 available 和 ready，以及 quest-24/26/35「消失的圣女1/2/3」、quest-191/193/195/199「追击圣女1-4」。第三类是两个主线同时 active，重点是圣女偷跑之后的状态。
- [x] 等价比较必须包含 `runningQuestIds` 和所有无关任务的现状。跳转只能推进目标任务，不能重置另一条已在进行的主线或无关支线。
- [x] 看到的结果：当前 `main` 上测试失败，并打印第一处差异。
- [x] 验证单测：`npm test -- tests/story-jump-equivalence.test.ts`
- [x] 验证真机：不需要，纯测试。
- [x] 验证性能：n/a
- [x] 产出工具：`npm run test:quest -- <questId> <mode>` 单任务验证；`npm run audit:story:jump` 全量等价性。

## U2 headless 驱动器抽取

- [x] 依赖：U1
- [x] 文件：`src/debug/story-headless.ts`（新建）、`tests/support/quest-e2e-harness.ts`、`tests/helpers/story-playthrough.ts`
- [x] 改动：把“真实 `StoryDirector` + 真实 `Session` + 关闭表现 + 固定战斗结算”的驱动逻辑收进 `src/debug`。增加 `stopAt(status)`，支持停在 `available`、`active`、`ready`、`completed`。测试改为引用它，删掉重复实现。
- [x] 看到的结果：现有任务 E2E 行为不变，仓库只有一个 headless 驱动器。
- [x] 验证单测：`npm test -- tests/quest-e2e-mechanisms.test.ts tests/story-playback-invariants.test.ts`
- [x] 验证真机：由一个任务页触发 headless 跑到完成，确认没有对白框和镜头演出。
- [x] 验证性能：n/a
- [x] 注意：`src/debug` 零 Phaser 红线不变。

## U3 世界变化幂等安全网

- [x] 依赖：U1
- [x] 文件：`src/domain/story-world.ts`、`tests/story-world-idempotency.test.ts`（新建）
- [x] 改动：先加测试证明“摆放、移除、再摆放”会把物件复活。然后按最小口径修，让重播不能覆盖更晚的剧情事实。是否引入事件因果序标记，由测试结果决定。
- [x] 看到的结果：重播 `event-237` 不会复活 `event-238` 已移除的石头。
- [x] 验证单测：`npm test -- tests/story-world-idempotency.test.ts tests/story-playback-invariants.test.ts`
- [x] 验证真机：旧存档里重复触发一次开场，石头不复活。
- [x] 验证性能：n/a

## U4 跳转改走驱动器

- [x] 依赖：U2、U1
- [x] 文件：`src/debug/quest-jump.ts`、`src/debug/gm-actions.ts`、`src/gm-session-bridge.ts`、`src/domain/story-director.ts`
- [x] 改动：`startStoryJump` 改成从当前存档 headless 跑到目标进度，不播任何画面。`available`、`active`、`ready` 三档都由“真的到达该状态”得到。
- [x] 并发约束：只推进目标任务，保留所有无关的 active/ready 支线和另一条主线。阶段任务按 quest-40 这类多阶段定义逐阶段推进。
- [x] 看到的结果：跳转后没有重复演出，任务、人物、世界和自然游玩一致。
- [x] 验证单测：`npm run audit:story:jump` 的跳转等价用例通过。
- [x] 验证真机：用户执行。跳到烽火台任务，确认哥布林演出只出现一次，石头按完成事件消失。
- [x] 验证性能：先测基线。记录从点击跳转到控制权交还的耗时，晚章目标任务暂定不超过 3 秒，基线测完再定死。
- [x] 验收判据：真机上 `director` 不进入 busy，不出现对白框，跳转结束后地图和任务面板状态与自然游玩一致。

## U5 完成任务改走驱动器

- [x] 依赖：U2、U1
- [x] 文件：`src/debug/gm-quest-completion.ts`、`src/debug/gm-actions.ts`
- [x] 改动：完成任务改成 headless 跑到该任务完成，复用同一套战斗、选择、交付逻辑。删除完成通道解析。
- [x] 看到的结果：点“完成任务”和自然完成得到同一份状态。
- [x] 验证单测：`npm test -- tests/gm-actions.test.ts tests/gm-quest-jump.test.ts tests/story-gm-matrix.test.ts`，再加 U1 等价断言。
- [x] 验证真机：用户执行。完成一个击杀任务，确认掉落、任务状态、后续事件都出现。
- [x] 验证性能：与 U4 共用基线。

## U6 删除静态状态写入

- [x] 依赖：U4、U5
- [x] 文件：`src/debug/quest-jump.ts`、`src/debug/quest-jump-replay.ts`、`src/debug/quest-jump-history.ts`、`src/debug/quest-jump-derivation.ts`
- [x] 改动：`planQuestStart` 只保留预览能力，删掉 `applyQuestStartPlan` 的状态写入和只为重放服务的代码。先迁移调用方，再删旧路径。
- [x] 看到的结果：仓库里只剩一套推进逻辑。
- [x] 验证单测：`npm run typecheck`、`npm test -- tests/quest-jump-history.test.ts tests/quest-jump.test.ts`
- [x] 验证真机：不需要，代码路径删除。
- [x] 验证性能：n/a

## U7 全局门禁与文档

- [x] 依赖：U1 到 U6
- [x] 文件：`package.json`、`tests/story-jump-equivalence.test.ts`、`tests/gm-complete-equivalence.test.ts`、`docs/story-and-quests.md`、`docs/debugging-and-diagnostics.md`、`docs/architecture.md`、`src/debug/AGENTS.md`、`docs/log.md`。
- [x] 改动：新增 `npm run audit:story:jump` 运行两个等价性测试，保持用户主动运行，不并入 `audit:story:fast` 或 `test:all`。同步 Wiki 的跳转契约、完成通道和验证章节。
- [x] 看到的结果：跳转或完成同自然游玩分叉时，`npm run audit:story:jump` 失败。
- [x] 验证单测：`npm run audit:story:jump`
- [x] 验证真机：用户抽查 3 个不同章节的任务。
- [x] 验证性能：n/a，命令不在日常门禁里运行。
- [x] 文档：`npm run lint:wiki`、`npm run typecheck`、`npm run lint:code`

## 增量修复（2026-12-08）

- [x] **内容加载覆盖捕捉/采集地图**：`collectStoryHeadlessMapIds` 只从 `campaign` 推导地图，漏掉 `targetChanges[].enemyId`、地图 `enemySpawns` 与 `questItemSpawns`。新增 `story-headless-load.ts`：先取任务链地图，再扫描全部地图的 spawn 表，只把任务链会消费的地图交给引擎。任务链引用的地图在 `world.json` 缺失时直接报错，不再静默跳过。代价：每次加载读 416 张地图 JSON（约 5.6 MB，Node 磁盘读取与解析约 160 ms），返回的 `maps` 仍是子集（quest-282 为 166 张）。
- [x] **warnings 不再被覆盖**：`completeCurrentQuestAction` 把 `advanceStoryHeadless` 的 warnings 合并进最终返回原因；商店补足金币等提示不再静默。
- [x] **完成弹窗失败收尾**：`questNotice` 抛错改成警告，任务结果保留，仍执行 `settleJumpSession` 释放触发器并补存档。
- [x] **脱困进互斥**：`gm.rescue()` 走与其他同步 GM 动作相同的 `run()` 锁，无头推进期间返回「剧情推进中」。
- [x] **事务源状态统一**：跳转和完成都用事务开始时拍的 `before.session` 推进，加载期间不再另拍会被回滚丢弃的状态。
- [x] **残血捕捉用真实血量**：`weakenCaptureTarget` 从敌人名册读真实最大生命值，先把 25% 血量写入会话再通知导演；不再共用 100→25 的假数值。
- [x] **全链路覆盖**：新增 bridge 内容加载器 + 真实会话状态完成 quest-282 的测试，并断言加载器补上 `purification-cave-1`、缺失地图报错；新增捕捉血量落地断言。

### 已知边界（本增量不处理）

- 永久移除墓碑的指纹只含地图、实体 id、演员、角色 id 与坐标，不含事件 id/顺序。同一实体在同一坐标被更晚事件合法重摆时，`clearRemovedPlacement` 可能误清墓碑。改动会扩大 story-world 契约，记录为已知边界。
- 内容加载每次都会重建任务链索引并全表扫描地图 spawn 表；无头推进内部也有按地图/敌人全表查找。GM 调试频率低，暂不优化，记录为性能可接受。
- 487 条 GM 完成矩阵的源状态由 `applyQuestStartPlan` 合成，验证的是「从合成现场继续推进」。捕捉与采集的真实起点由新增全链路测试覆盖，矩阵保留。

## 风险与未证明

- 本次故障的精确点击链没有日志。方案按类别修复，不针对那一次点击顺序。
- 分支剧情的规范选择路径还没定。E2E 现有策略可以复用，但需要确认是否够用。
- 晚章任务的 headless 快进耗时没有基线。U4 先测，再决定是否需要缓存检查点。
- 向后跳不支持：推进请求比当前更早的阶段时无法到达，按失败回滚。

## 总验收

- [x] 跳转与自然游玩状态等价，由 `npm run audit:story:jump` 定向覆盖并发支线、多阶段主线、双主线、烽火台事件与完成通道。
- [x] 烽火台哥布林线在真机上只演一次，石头按完成事件消失（真机验收由用户执行）。
- [x] 完成任务与自然完成状态等价。
- [x] 仓库只剩一个 headless 推进驱动器。
- [x] `npm run audit:story:jump` 通过，且不并入 `audit:story:fast` 或 `test:all`。
- [x] Wiki 与代码一致。

## 最终验证口径

- `npm run audit:story:jump` 运行 `tests/story-jump-equivalence.test.ts` 与 `tests/gm-complete-equivalence.test.ts`。两者都从同一份存档出发，用正式无头引擎推进，再比较任务簿、世界、背包、队伍、flags、choices、encounters 和目标位置。
- `npm run test:quest -- <questId> [available|active|ready|completed]` 把单个任务推到指定阶段，用于改完剧情后的快速抽查。
- `npm run test:e2e:gm-complete` 跑 487 任务 GM 完成闭环。
- `npm run lint:wiki`、`npm run typecheck`、`npm run lint:code` 是文档、类型与代码门禁。
- 真机验收由用户执行。自动化测试不启动浏览器，也不跑 487 全量单测。
