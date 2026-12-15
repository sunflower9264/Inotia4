# 挑战模式自在探索贴图交接说明

状态：全图 43 张地图、49 扇出口已在地图连接工作台全部完成绘制、离线三栏视觉对比与全图可达性测试，待用户在工作台复核后接入挑战模式运行时。

## 背景与目标

挑战模式「自在探索」把 382 张有效玩法地图用 49 扇可见的新出入口（分布在 43 张地图上）连成一张可步行往返的世界图，故事模式的出口与画面保持不变。完整连接表与剔除清单见 `design/world-connections.md`。

全部 43 张地图都在真实游戏渲染顺序（`ground` → 按 `y` 排序的 `map.features` 景物 → `canopy`）下先做网格/景物/实体勘察，再复用同生物群系原版地图切片或 `asset-source/` 原版精灵合成覆盖贴图，并通过 `verify-challenge-visuals.ts` 完成 49 扇门逐门目视验收。

## 硬约束

- 不修改原地图 JSON 与 `public/assets/maps/<id>/ground.webp`、`canopy.webp`，只在 `public/assets/challenge/maps/<id>/` 输出挑战模式覆盖贴图。
- 故事模式仍只读取原地图与原出口。
- 新出口在原地图已有出口之外单独开设，触发格与落点都必须落在干燥可走地面（非 `blocked` 且非 `water`），落点位于触发区外，所有触发格距原出口与同图兄弟出口的切比雪夫距离不少于 3 格，且同图内可经可走地面步行直达原出口或兄弟出口。
- 新出口在完整景物层与实体层下清晰可见，全部 49 扇门 `triggerFeatureOverlaps = 0`，不遮挡宝箱、祭坛、墓碑或 NPC。
- 贴图直接复用同画风原版地图或 `asset-source/` 原版精灵像素，按墙面斜角与光照调色，拱顶越过通道的门同步写入 `canopy.webp` 并标注 `canopyChanged: true`。

## 工作台与离线视觉验证

开发服运行后打开：

`http://localhost:4003/tools/warrior-viewer/challenge.html`

工作台支持按章节（全部 / 第1-2章 / 第3-5章 / 第6-8章 / 第9章 / 记忆与内部）筛选与关键字搜索、单键跳往对端地图、原图 / 挑战模式 / 左右对比、聚焦入口 / 整张地图、景物开关，以及原出口（绿虚线）、当前新触发区（品红虚线）、同图另一新增出口（琥珀虚线）与落点（青色准星）标注。

## 文件结构

- `tools/challenge-regions/types.ts`：浏览器安全的出口目录类型与章节常量。
- `tools/challenge-regions/canvas.ts`：Node 侧通用像素画布、柔边蒙版拼接、原版精灵门与符文传送门合成工具。
- `tools/challenge-regions/{act1-2,act3-5,act6-8,act9,internal}-{entries,paint}.ts`：按 5 个片区拆分的 49 扇出口数据与 43 张地图绘制配方。
- `tools/inspect-challenge-map.ts`：离线输出带真实 `map.features`、`canopy`、阻挡格、水域、原出口、实体位置与 64px 坐标网格的勘察图。
- `tools/paint-challenge-maps.ts`：汇总 5 个片区配方，按全量或指定 `mapId` 生成 `public/assets/challenge/maps/<mapId>/{ground,canopy}.webp`。
- `tools/verify-challenge-visuals.ts`：按门校验干地、水格、原出口/兄弟出口间距与局部像素变化，输出 49 张 3 倍三栏对比图、43 张全图标注图与分页总览拼图。
- `tools/warrior-viewer/challenge.{html,css}`、`challenge-model.ts`、`challenge-main.ts`：地图连接工作台前端与纯数据模型。
- `public/assets/challenge/maps/<mapId>/{ground,canopy}.webp`：全部 43 张地图的无损 WebP 覆盖贴图（由脚本生成，不要手改）。
- `tests/challenge-workbench.test.ts`：校验 49 扇门 / 43 张图唯一性、双向对称性、几何与间距约束、同图步行 BFS 可达性、全大陆 382 张有效地图自营地双向可达、以及 43 张覆盖贴图尺寸与像素变化。
- `design/world-connections.md`：全图 382 张有效地图与 49 扇新出口定稿清单。

## 后续事项

1. 用户在工作台复核全部 49 扇出口的落位与画风（如对单扇门有微调诉求，改对应片区 `*-entries.ts` / `*-paint.ts` 重跑脚本即可）。
2. 接入挑战模式运行时：把 `CHALLENGE_PREVIEW_ENTRIES` 导出/接入挑战内容清单、运行时出口解析、覆盖贴图加载与故事模式隔离测试。

## 常用命令

```bash
npm run challenge:paint
node tools/paint-challenge-maps.ts shadow-forest-west
npm run challenge:verify-visuals
node tools/inspect-challenge-map.ts shadow-forest-west --out test-results/challenge-inspect
npx tsc --noEmit -p tools/warrior-viewer/tsconfig.json
npm run typecheck:tools
npm run lint:code
npm run lint:wiki
npm test -- tests/challenge-workbench.test.ts
```

工作台预览地址：`http://localhost:4003/tools/warrior-viewer/challenge.html`。
