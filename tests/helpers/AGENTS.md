# tests/helpers

无头剧情测试共用驱动：自动推进剧情路线并生成舞台快照，避免各用例重复搭建导演与舞台接线。

## 文件

- `story-playthrough.ts`：导出 `headlessContent` 与 `playthrough`，通过 `StoryDirector` 与 `WorldEnemyRoster.isPresent` 沿路线确定性推进。
- `story-state-equivalence.ts`：剧情跳转与自然游玩的状态等价比较。
- `story-stage.ts`：导出 `stageSnapshot`，将舞台状态整理为可断言快照。
- `quest-jump-fixture.ts`：测试专用 `applyQuestStartPlan`，把旧静态跳转计划写进会话，只用来便宜地搭任务起点。生产跳转和完成任务走 `src/debug/story-headless.ts`，`src/` 不得导入本文件。

## 红线与不变量

- **确定性无头驱动**：统一使用注入时钟、固定内容与显式输入推进，不依赖真实定时器、渲染器或非受控随机数。
- **不复制业务规则**：本目录只做测试装配，判定与状态迁移一律调用 `src/domain/` 导出函数；扩展能力用可选参数保持现有调用面兼容。`quest-jump-fixture.ts` 是唯一例外：原样保留旧静态跳转写入，仅供测试搭起点，不得被生产代码引用。

## 关联 Wiki 与验证

- 关联概念页：[剧情编排、任务状态机与电影舞台](../../docs/story-and-quests.md)。
- 验证：`npm test -- tests/story-runtime.test.ts`。
