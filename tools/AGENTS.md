# tools

构建编译、无损 WebP 图集生成、内容/Wiki 门禁、打包静态服务、云存档后端、热更新清单与 APK 打包脚本（均不进入前端运行时包）。

## 职责分组与核心入口

- **构建、校验与巡检**：`build.ts`、`build-web-packs.ts`（Web INPK v1 确定性分包与清单生成）、`content-build.ts`、`content-manifest.ts`（生产哨兵）、`validate-content.ts`、`build-version.ts`、`deploy.ts`、`patch-phaser.ts`（Phaser P-001/P-003/P-004 补丁）、`lint-wiki.ts`（Wiki 与 `AGENTS.md` 巡检）、`lint-code.ts`（AST 代码门禁，支持 `--files` 增量检查；测试目录规则与 `lint-code-ratchet.json` 基线只降不升）、`content-read-scan.ts`（AST 内容读取路径与局部常量折叠）、`test.ts`、`test-affected.ts`（静态运行时逆依赖图、内容桶符号映射、生成器 `--check` 校验器与夹具/工具引用的受影响测试门禁）、`run-story-playthrough.ts`（自动通关路线、覆盖台账、里程碑导出与 `.diagnostics/playthrough` 故障台账）、`setup-hooks.ts`（幂等绑定 `.githooks`）、`audit-story-actors.ts`。
- **图集与素材裁剪**：`build-*-atlas.ts`（五类无损 WebP 图集）、`convert-maps-webp.ts`（387 张地图 ground/canopy 无损 WebP 转换与 `--check` 校验）、`challenge-regions/`（按 5 个章节片区拆分的 43 张地图 / 49 扇挑战模式出口目录与基于 `tilemap.ts` 原版 16×16 多层瓦片网格的合成配方）、`inspect-challenge-map.ts`（带真实 `map.features`、`canopy`、阻挡、水域、原出口与实体标注的勘察网格图生成器）、`inspect-tile-exits.ts`（按配色集输出原版出口图鉴、瓦片 ID 表与局部图层转储）、`paint-challenge-maps.ts`（基于 `asset-source/challenge-tiles/` 原版多层瓦片图与 9 套着色图集以 0 像素误差引擎合成 43 张挑战模式覆盖贴图，不改原地图文件）、`verify-challenge-visuals.ts`（离线渲染 `ground -> map.features -> canopy` 真实游戏内三栏对比图、全图标注图与分页总览拼图，并执行干地/水格/原出口与兄弟出口间距/局部像素差校验）、`atlas-{pack,codegen,image}.ts`、`asset-source.ts`、`asset-keep.ts`、`prune-assets.ts`、`asset-report.ts`、`build-spear-class.ts`、`character-atlas-aliases.ts`。
- **剧情归属与对白工具**：`story-map.ts`（`npm run story:map -- --quest|--event|--script|--group` 查询归属，`--format mermaid` 输出图；`npm run story:audit` 做归属断链审计）、`wire-complete-text.ts`、`migrate-lit-narration.ts`、`apply-quest-dialogues.ts`（搭配 `quest-dialogue-packs/` 幂等维护任务对白与系统旁白）、`derive-quest-places.ts`（按地理出口、摆放条件、剧情支配关系与事件舞台幂等推导并审计 422 个正式任务的 `places.available` / `places.ready`）、`integrate-sequel.ts`（搭配 `sequel-integration/` 将 7 处早中期抉择钩子与 70 个续篇任务及 4 结局幂等编译写入 `public/content/campaign.json`，支持 `--check` / `--write`）、`generate-sequel-story-saves.ts`（用真实自动通关与分支续跑生成 `tests/fixtures/story-saves/` 合法存档夹具，覆盖早期抉择通关、完成/跳过兽人支线的续篇进度与结局前置存档，支持 `--only`、`--manifest` 与 `--check`）。
- **服务端与 Android 分发**：`serve-built.ts`、`cloud-save-{store,service}.ts`、`diagnostic-collector.mjs`、`diagnostics-report.ts`、`update-{key,manifest}.ts`、`verify-update.ts`、`build-apk.ts`、`verify-apk.ts`；子目录 `warrior-viewer/` 为动作工作台。

## 红线与不变量

- **可擦除语法与生成物纪律**：`.ts` 脚本由 Node 直接剥离类型运行；可擦除语法与代码风格由 `tools/lint-code.ts` 强制，工具类型由 `npm run typecheck:tools` 校验。`dist/`、`src/generated/`、`tools/character-atlas-aliases.ts` 都由脚本产出，不要手改；`patch-phaser.ts` 必须保持幂等锚点检查。
- **源图隔离与无损编码**：图集打包与去重只读 `asset-source/`，编码统一走 `atlas-image.ts` 无损 WebP（角色与特效多页图集经 `AtlasImageQueue` 限并发，其余三类直调 `encodeAtlasImage`）；地图 `ground`/`canopy` 图经 `convert-maps-webp.ts` 统一保持无损 WebP。
- **保留集裁剪与分发隔离**：`build.ts` 按 `asset-keep.ts` 并集将未引用资源移入 `asset-archive/`，缺失被引用文件必须直接令构建失败；`dist/sw.js` 与 `dist/_packs/` 必须在 `writeUpdateArtifacts` 之后生成且被 `update-manifest.ts` 根目录排除，避免污染 Android 热更新清单。
- **服务降级与重启边界**：云存档初始化失败只能让 `/__cloud` 降级返回 `503`，不得拖垮静态服务（4014 / 4004）；改 `serve-built.ts`、`cloud-save-*.ts`、`diagnostic-collector.mjs` 或 `build-version.ts` 后须重启常驻服务；`.cloud-save*` 与 `.diagnostics/` 严禁进 Git。
- **钩子与棘轮纪律**：`.githooks/pre-commit` 拒绝暂存区与工作区双列修改的文件并校验 `tools/lint-code-ratchet.json` 只降不升；`.githooks/pre-push` 读取推送输入与基线，无法确定时拒绝推送。改内容或上游生成器后 `story:generators-check` 依次运行 `--check`，不用 `--no-verify` 绕过。

## 关联 Wiki 与验证

- 关联概念页：[音频与资产管线](../docs/audio-and-assets.md)、[端口与部署](../docs/deployment-and-endpoints.md)、[Android 与热更新](../docs/android-and-update.md)、[补丁管理](../docs/patches.md)。
- 验证：`npm run lint:wiki`；`npm run lint:code`；`npm run typecheck:tools`；`npm run validate:content`；`npm run story:generators-check`；`npm run audit:assets`；`npm run test:content-build`；`npm run test:story-playthrough`（仅用户明确要求时）；`npm test -- tests/cloud-save-service.test.ts tests/serve-built.test.ts tests/update-manifest.test.ts tests/build-web-packs.test.ts tests/deploy.test.ts tests/test-affected.test.ts tests/test-affected-gate.test.ts`。
