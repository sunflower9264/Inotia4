# LLM Wiki 编译与巡检日志（Log）

本文件按时间顺序追加记录仓库知识库（`docs/` 与 `AGENTS.md` 体系）的编译（`ingest`）、结构更新（`update`）与一致性巡检（`lint`）事件。面向玩家的游戏版本更新说明维护在 `public/content/changelog.json`，单次代码修复细节记录在 Git 提交历史。

---

## [2026-12-22] update | 同步人物显隐修复、按需物化与内容边界契约

- **显隐单一真源与投影修复**：新增 `src/domain/world-entity-visibility.ts`，收口正式世界实体显隐判断（含宝箱渐隐与已拔古剑）；刷新签名按需纳入物品、金币与队伍修订号；舞台回接正式世界时存活单位保持落位与移动碰撞启用；在队剧情伙伴改为声明式隐藏同图 NPC 副本（移除舞台提交的永久 `remove-character` 写入，存档恢复口径变化，`SAVE_FORMAT` 升至 `2`）。
- **按需物化与回收**：正式世界只物化当前可见实体，保留完整 `baseEntities` 与存档 `generatedEntities`；进图贴图预载按显式实体收窄；宝箱渐隐结束后按需回收；神灯商人由统一投影物化。
- **内容边界与工具基线**：`parseMap` 禁止静态地图实体声明 `condition`（改用 `campaign.entityRules`），`event.entity` 存在性由引用校验统一检查；补齐 `tests/fixtures/story-contract-snapshot.json` 契约审计基线。
- **实体规则边界收紧**：`campaign.entityRules` 引用校验收紧为仅接受地图静态实体；`campaign.placements` 与 `mapEntryPlacements` 的显隐必须写各自 `condition`，与运行期 `SessionWorldRules` 跳过非静态实体的口径一致。
- **边缘显隐口径**：区域触发障碍读取真实移动碰撞启用状态（宝箱渐隐期不再阻挡）；选中圈只对可见目标绘制；`restoreScenePositions` 跳过 `stageHidden` 演员。
- **页面同步**：更新 [剧情编排、任务状态机与电影舞台](story-and-quests.md) 的实体显隐、按需物化与声明式伙伴条款。
- **提交门禁与受影响测试**：新增仓库自带的 `.githooks/pre-commit`、`.githooks/pre-push`、`tools/test-affected.ts` 与 `tools/setup-hooks.ts`（`core.hooksPath` 设为相对路径 `.githooks`）；`tools/lint-code.ts` 支持 `--files` 增量检查，`tools/test.ts` 支持 `--affected` 委托，新增 `npm run test:affected` 与 `npm run hooks:install`。

## [2026-12-16] ingest | 初始化可复用 2.5D ARPG 纸娃娃 Starter Framework 知识库

- **项目身份与配置化（`config/game.config.json`、`src/application/game-config.ts`、`tools/sync-game-config.ts`）**：收敛全部应用标识、标题、存储前缀、IndexedDB 库名、SW 壳缓存前缀与 Android 包名/内置内容域名至单一配置文件；浏览器注入全局对象与原生桥统一命名为 `__gameEndpoints`、`GameNative` 与 `X-Game-Cache`。
- **引擎内容解耦（`src/domain/save-format.ts`、`src/domain/weather-climate.ts`、`src/domain/combat-threat.ts`）**：`SAVE_FORMAT` 重置为 `1`；地图气候由地图 JSON `climate` 字段声明，职业基础仇恨倍率由 `character-stats.json` 的 `classThreatRates` 声明；工作台统一精简为角色与纸娃娃、任务剧情、天气效果三个内容驱动只读工作台。
- **文档与护栏刷新**：移除特定项目设计稿与专职数值文档，重写 `AGENTS.md`、`README.md`、`README.zh-CN.md`、全部 `docs/*.md` 概念页及目录级 `AGENTS.md`，对齐真实源码、Starter Pack 工作流与测试索引。
