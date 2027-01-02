# src/debug

纯 TypeScript 调试能力层：提供游戏内 GM 动作与测试、审计装配用的剧情内容索引，Node 测试与浏览器共用。

## 文件

- `gm-actions.ts`：游戏内 GM 动作唯一入口（人物、道具、穿墙、倍速、脱困与状态上报），同时供 `globalThis.gm` 与无头单测使用。
- `gm-mode.ts`：调试开关判定。
- `quest-jump-index.ts`：供 `tools/audit-story-contract.ts` 使用的剧情内容索引（事件、脚本命令与任务完成来源查询）；只读，不写会话状态。

## 红线与不变量

- **零 Phaser / 零 UI 依赖**：严禁引入 `phaser`、`scenes/`、`rendering/` 或 `ui/`；诊断上报地址只从 `application/endpoints.ts` 读取，不硬编码域名；会话关闭时调 `GmActions.dispose()` 释放日志引用。
- **游戏内 GM 只保留动作层**：面板与 `globalThis.gm` 不暴露任务跳转、任务完成或无头推进；`quest-jump-index.ts` 只由审计工具导入。
- **索引查询只读**：`quest-jump-index.ts` 只返回查询结果，不写任务簿或运行时状态。
- **道具与开关边界**：道具发放过滤仅地面拾取物与 `storyEquipment` 剧情专属装备；无敌/无限蓝/无 CD/一击必杀/10 倍技能点开关均为运行时态，不写入存档结构。

## 关联 Wiki 与验证

- 关联概念页：[GM 调试与诊断日志](../../docs/debugging-and-diagnostics.md)、[剧情与任务](../../docs/story-and-quests.md)。
- 验证：`npm test -- tests/gm-scene.test.ts tests/declarative-contract-validation-review.test.ts`。
