# 挑战模式自在探索贴图交接说明

状态：全图 43 张地图、49 扇出口已基于原版 16×16 多层瓦片编辑渲染引擎重构并接入主游戏运行时。覆盖贴图与同步后的地形碰撞始终生效，新增出口在主线终章任务 `quest-453` 交付后启用。

## 背景与目标

挑战模式「自在探索」把 382 张有效玩法地图用 49 扇可见的新出入口（分布在 43 张地图上）连成一张可步行往返的世界图。主游戏运行时对这 43 张地图改用覆盖贴图并同步地形碰撞，主线剧情完成前新出口不可触发。完整连接表与剔除清单见 `design/world-connections.md`。

全部 43 张地图都在真实游戏渲染顺序（`ground` → 按 `y` 排序的 `map.features` 景物 → `canopy`）下先查原版出口图鉴与勘察网格，再直接编辑 `asset-source/challenge-tiles/` 中的原版多层瓦片（`base`、`layer_slots[0..4]`、`shadow1`、`shadow2`、`top`、`featL1/L2`），按原版引擎 0 像素误差管线重新渲染 `ground.webp` 与 `canopy.webp`，并通过 `verify-challenge-visuals.ts` 完成 49 扇门去标注盲检验收。

## 硬约束

- 覆盖贴图输出到 `public/assets/challenge/maps/<id>/`，原 `public/assets/maps/<id>/ground.webp`、`canopy.webp` 保留给工作台与离线校验；主游戏运行时由 `src/rendering/challenge-overlays.ts` 为这 43 张地图切换覆盖贴图。
- 地图 JSON 的 `exits` 写入 49 扇新出口，`campaign.exitRules` 以 `quest-453` 完成为条件门控；主线剧情完成前新出口不可用，新增地形碰撞始终生效。
- 新出口在原地图已有出口之外单独开设，触发格与落点都必须落在干燥可走地面（非 `blocked` 且非 `water`），落点位于触发区外，所有触发格距原出口与同图兄弟出口的切比雪夫距离不少于 3 格，且同图内可经可走地面步行直达原出口或兄弟出口。
- 地图 JSON 的 `blocked` 格与覆盖贴图的新地形一致：打通的地面可走，新画的崖壁、台地边缘和墙体不可走。
- 新出口在完整景物层与实体层下清晰可见，全部 49 扇门 `triggerFeatureOverlaps = 0`，不遮挡宝箱、祭坛、墓碑或 NPC。
- 贴图直接复用同画风原版地图或 `asset-source/` 原版精灵像素，按墙面斜角与光照调色，拱顶越过通道的门同步写入 `canopy.webp` 并标注 `canopyChanged: true`。

## 工作台与离线视觉验证

开发服运行后打开：

`http://localhost:4003/tools/warrior-viewer/challenge.html`

工作台支持按章节（全部 / 第1-2章 / 第3-5章 / 第6-8章 / 第9章 / 记忆与内部）筛选与关键字搜索、单键跳往对端地图、原图 / 挑战模式 / 左右对比、聚焦入口 / 整张地图、景物开关，以及原出口（绿虚线）、当前新触发区（品红虚线）、同图另一新增出口（琥珀虚线）与落点（青色准星）标注。

## 文件结构

- `tools/challenge-regions/types.ts`：浏览器安全的出口目录类型与章节常量；单向补门通过 `arrival` 声明目标地图到达落点与朝向。
- `tools/challenge-regions/tilemap.ts`：原版 16×16 多层瓦片编辑与 0 像素误差渲染引擎（支持同配色集跨图复制瓦片块、水平镜像翻转、逐格修改与阴影/顶层/图层特征清理）。
- `tools/inspect-tile-exits.ts`：按配色集生成原版现有出口图鉴、瓦片编号表并转储任意区域多层瓦片 ID。
- `asset-source/challenge-tiles/`：自包含的原版 402 张紧凑多层瓦片图与 9 套着色瓦片/特征图集（进 Git，不进发布包）。
- `tools/challenge-regions/canvas.ts`：Node 侧通用像素画布与剧情传送门合成工具（仅用于 4 处正统剧情传送门）。
- `tools/challenge-regions/{act1-2,act3-5,act6-8,act9,internal}-{entries,paint}.ts`：按 5 个片区拆分的 49 扇出口数据与 43 张地图绘制配方。
- `tools/inspect-challenge-map.ts`：离线输出带真实 `map.features`、`canopy`、阻挡格、水域、原出口、实体位置与 64px 坐标网格的勘察图。
- `tools/paint-challenge-maps.ts`：汇总 5 个片区配方，按全量或指定 `mapId` 生成 `public/assets/challenge/maps/<mapId>/{ground,canopy}.webp`。
- `tools/verify-challenge-visuals.ts`：按门校验干地、水格、原出口/兄弟出口间距与局部像素变化，输出 49 张 3 倍三栏对比图、43 张全图标注图与分页总览拼图。
- `tools/warrior-viewer/challenge.{html,css}`、`challenge-model.ts`、`challenge-main.ts`：地图连接工作台前端与纯数据模型。
- `public/assets/challenge/maps/<mapId>/{ground,canopy}.webp`：全部 43 张地图的无损 WebP 覆盖贴图（由脚本生成，不要手改）。
- `tests/challenge-workbench.test.ts`：校验 49 扇门 / 43 张图唯一性、双向对称性、几何与间距约束、同图步行 BFS 可达性、全大陆 382 张有效地图自营地双向可达、43 张覆盖贴图尺寸与像素变化、运行时出口与主线完成门控同步。
- `src/rendering/challenge-overlays.ts`：主游戏运行时 43 张地图覆盖贴图路径切换。
- `design/world-connections.md`：全图 382 张有效地图与 49 扇新出口定稿清单。

## 调整方式

如对单扇门有微调诉求，改对应片区 `*-entries.ts` / `*-paint.ts` 后重跑 `npm run challenge:paint`，并同步地图 JSON 的出口、`campaign.exitRules` 与 `blocked` 碰撞格；再运行 `npm test -- tests/challenge-workbench.test.ts` 校验。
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
