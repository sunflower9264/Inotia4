# LLM Wiki 编译与巡检日志（Log）

本文件按时间顺序追加记录仓库知识库（`docs/` 与 `AGENTS.md` 体系）的编译（`ingest`）、结构更新（`update`）与一致性巡检（`lint`）事件。面向玩家的游戏版本更新说明维护在 `public/content/changelog.json`，单次代码修复细节记录在 Git 提交历史。

---

## [2026-12-16] ingest | 初始化可复用 2.5D ARPG 纸娃娃 Starter Framework 知识库

- **项目身份与配置化（`config/game.config.json`、`src/application/game-config.ts`、`tools/sync-game-config.ts`）**：收敛全部应用标识、标题、存储前缀、IndexedDB 库名、SW 壳缓存前缀与 Android 包名/内置内容域名至单一配置文件；浏览器注入全局对象与原生桥统一命名为 `__gameEndpoints`、`GameNative` 与 `X-Game-Cache`。
- **引擎内容解耦（`src/domain/save-format.ts`、`src/domain/weather-climate.ts`、`src/domain/combat-threat.ts`）**：`SAVE_FORMAT` 重置为 `1`；地图气候由地图 JSON `climate` 字段声明，职业基础仇恨倍率由 `character-stats.json` 的 `classThreatRates` 声明；工作台统一精简为角色与纸娃娃、任务剧情、天气效果三个内容驱动只读工作台。
- **文档与护栏刷新**：移除特定项目设计稿与专职数值文档，重写 `AGENTS.md`、`README.md`、`README.zh-CN.md`、全部 `docs/*.md` 概念页及目录级 `AGENTS.md`，对齐真实源码、Starter Pack 工作流与测试索引。
