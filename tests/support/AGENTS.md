# tests/support

单元测试与剧情/任务场景共用的驱动、轻量替身及夹具底座。

## 文件

- 战斗与场景替身：`combat-driver.ts`、`combat-test-harness.ts`（纯领域战斗支撑，禁引 Phaser/`world-combat.ts`）、`world-combat-fixture.ts`、`world-scene-fixture.ts`、`fake-sprite.ts`。
- 界面与图集辅助：`menu-dom.ts`（模拟 DOM 视口/指针并在文件结束恢复全局对象）、`dom-playthrough-fixture.ts`（DOM 点击链夹具）、`atlas-image.ts`（校验 `VP8L` 无损 WebP 尺寸）、`story-fixtures.ts`。
- 剧情与任务测试运行时：`quest-content.ts`（官方内容加载）、`quest-definition-index.ts`（静态定义索引）、`quest-e2e-indexes.ts`、`quest-e2e-navigation.ts`（复用 `projectVisibleMapEntities` 的几何可达与跨图动态路障连通性）、`quest-e2e-stage.ts`、`story-test-runtime.ts`（复用 `resolveWorldEntityInteraction` 的聚焦演出与机制运行时）、`quest-mini-world.ts`（合成小世界）。
- 续篇剧情测试驱动：`sequel-test-helpers.ts`（从合法存档继续真实交互推进早期抉择与续篇主线，禁止直接 `Session.accept`/`Session.complete`）、`sequel-story-saves.ts`（读取并校验 `tests/fixtures/story-saves/` 合法存档、完成/跳过兽人支线的两套续篇进度夹具与结局前置夹具）。

## 红线与不变量

- **真实构造禁反射**：场景级测试统一经 `world-combat-fixture` / `world-scene-fixture` 真实构造并注入端口替身，严禁 `Object.setPrototypeOf` 或 `.prototype` 反射调用私有方法。
- **最小替身与环境清理**：共用替身只实现重合方法面，单测特殊计数在本地覆写；安装了浏览器全局替身的用例必须在结束时调用恢复函数；剧情场景测试通过真实交互、真实触发、真实遭遇结算或合法存档推进，不用调试强开或直接状态写入准备前置。
- **真实规则与零作弊**：本目录 `forceAvailable`、`forceProgress`、`installTrustedState` 配额为 0，禁止 `kind:'place'` 造假说话人；剧情运行时只执行玩家可观察动作，不直接写 Session。`menu-dom.ts` 与 DOM 夹具不启动浏览器。

## 关联 Wiki 与验证

- 关联概念页：[剧情与任务](../../docs/story-and-quests.md)、[战斗与 AI](../../docs/combat-and-ai.md)。
- 验证：`npm test -- tests/combat-runtime.test.ts tests/quest-mechanisms.test.ts tests/quest-segment-save.test.ts`；`npm run lint:code`。
