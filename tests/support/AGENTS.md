# tests/support

单元测试与剧情/任务场景共用的驱动、轻量替身及夹具底座。

## 文件

- 战斗与场景替身：`combat-driver.ts`、`combat-test-harness.ts`（纯领域战斗支撑，禁引 Phaser/`world-combat.ts`）、`world-combat-fixture.ts`（含完整战斗 Phaser 场景桩工厂 `createFakeCombatPhaserScene`）、`world-entity-fixtures.ts`（世界实体测试夹具：角色/物品/剧情/地图/索引/掉落/属性与假世界角色 `FakeWorldCharacter`）、`world-scene-fixture.ts`、`fake-sprite.ts`。
- 界面与图集辅助：`menu-dom.ts`（模拟 DOM 视口/指针并在文件结束恢复全局对象）、`atlas-image.ts`（校验 `VP8L` 无损 WebP 尺寸）、`story-fixtures.ts`。
- 剧情与任务测试运行时：`quest-content.ts`（官方内容加载）、`quest-definition-index.ts`（静态定义索引）、`quest-segment.ts`（段场景驱动）、`quest-e2e-indexes.ts`、`quest-e2e-navigation.ts`（纯几何可达与跨图动态路障连通性）、`quest-e2e-stage.ts`、`story-test-runtime.ts`（不含任务求解器的聚焦演出与机制运行时）、`quest-mini-world.ts`（合成小世界）。

## 红线与不变量

- **真实构造禁反射**：场景级测试统一经 `world-combat-fixture` / `world-scene-fixture` 真实构造并注入端口替身，严禁 `Object.setPrototypeOf` 或 `.prototype` 反射调用私有方法。
- **最小替身与环境清理**：共用替身只实现重合方法面，单测特殊计数在本地覆写；安装了浏览器全局替身的用例必须在结束时调用恢复函数；场景测试准备完因果前置后立即调 `clearDebugOverrides()` 强制走真实游戏规则核验。

## 关联 Wiki 与验证

- 关联概念页：[剧情与任务](../../docs/story-and-quests.md)、[战斗与 AI](../../docs/combat-and-ai.md)。
- 验证：`npm test -- tests/combat-runtime.test.ts tests/story-runtime.test.ts`。
