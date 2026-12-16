# tests

平铺单元测试与独立构建烟雾验收。

## 文件与前缀索引

- `tests/*.test.ts`：全部测试入口平铺在根目录，按子系统前缀检索：
  - 架构与文档：`domain-dag-and-session-collaborators`、`code-lint`、`wiki-lint`、`test-runner`、`cache-revisions`。
  - 剧情与任务：`story-*`、`quest-*`、`actor-*`、`interaction*`、`scene-delta`、`declarative-contract-validation-review`、`formal-*`。
  - 战斗、AI 与寻路：`combat-*`、`physical-hit*`、`dual-wield`、`attack-*`、`basic-attack-repeat`、`buff-reactions`、`skill-reactions`、`enemy-ai*`、`party-*`、`friendly-summon-ai*`、`flow-field`、`sliced-pathfinding`、`navigation-connectivity`、`walk-route`、`movement-*`。
  - 物品与经济：`loot-pity`、`ground-loot-auto`、`enhancement-odds-lines`。
  - 界面、渲染、图集与工作台：`dom-*`、`menu-*`、`world-hud`、`minimap`、`viewport`、`prompt-shell`、`texture-lifecycle`、`effect-pool`、`*-atlas`、`phaser-*`、`weather*`、`warrior-viewer`。
  - 存档、云端、构建、更新与调试：`save-game`、`saved-game*`、`save-page`、`auto-save`、`cloud-save*`、`endpoints`、`serve-built`、`deploy`、`update-manifest`、`web-pack-*`、`web-asset-cache`、`gm-scene`、`diagnostics-report`。
- `standalone.mjs`（`npm run test:standalone` 独立安装与生产构建验收）与 `content-build-smoke.mjs`（`npm run test:content-build` 编译产物战斗/剧情烟雾测试）。
- `helpers/`、`support/`：共用测试驱动、替身、内容索引与场景运行时（非测试入口）。

## 红线与不变量

- **平铺入口与可擦除语法**：`tools/test.ts` 只接受 `tests/*.test.ts` 文件参数（不带参数打印用法退出）。Node 直接剥离类型运行 `.ts`；平铺与可擦除语法由 `tools/lint-code.ts` 强制。
- **行为契约与替身同步**：断言面向外部可观察行为与状态边界，不绑死私有实现；生产共享接口新增/修改方法时同步补齐测试替身；不得通过 `.prototype` 反射篡改生产类私有方法。
- **验收纪律**：全量 `npm run test:all` 仅在用户明确要求时执行；自动化测试严禁自行启动浏览器或 headless Chrome。

## 关联 Wiki 与验证

- 关联概念页：[知识库总目录](../docs/index.md)、[剧情与任务](../docs/story-and-quests.md)、[战斗与 AI](../docs/combat-and-ai.md)。
- 验证：`npm test -- tests/combat-kernel.test.ts`；`npm run test:content-build`；`npm run lint:wiki`。
