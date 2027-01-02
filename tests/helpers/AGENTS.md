# tests/helpers

无头剧情测试共用辅助：提供预解析的官方内容快照与舞台状态快照，避免各用例重复加载与拼装。

## 文件

- `story-playthrough.ts`：导出 `headlessContent`（预解析的 `campaign`、`world`、`maps`、`items`、`battle`、`stats`、`storyClasses`、`companions`、`drops`、`springs`）。
- `story-stage.ts`：导出 `stageSnapshot`，将舞台状态整理为可断言快照。

## 红线与不变量

- **确定性无头驱动**：统一使用注入时钟、固定内容与显式输入推进，不依赖真实定时器、渲染器或非受控随机数。
- **不复制业务规则**：本目录只做测试装配，判定与状态迁移一律调用 `src/domain/` 导出函数；扩展能力用可选参数保持现有调用面兼容。

## 关联 Wiki 与验证

- 关联概念页：[剧情编排、任务状态机与电影舞台](../../docs/story-and-quests.md)。
- 验证：`npm test -- tests/story-runtime.test.ts`。
