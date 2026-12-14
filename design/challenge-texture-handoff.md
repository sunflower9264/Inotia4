# 挑战模式自在探索贴图交接说明

状态：第二轮视觉重绘与景物感知工作台已完成，待用户通过工作台复核画风后再推进全量 51 张地图。

## 背景与目标

挑战模式「自在探索」把开放地图用可见的新出入口连成一张可步行往返的世界图，故事模式的出口与画面保持不变。完整连接方案见 `design/world-connections.md`（范围 394 张地图、22 对跨区域新出口、18 扇内部单向门入口，共 62 扇新门，分布在 51 张地图上）。

第二轮重构先在真实游戏渲染顺序（`ground` → 按 `y` 排序的 `map.features` 景物 → `canopy`）下重检 6 张代表性地图，修正了旧版洞口悬空、压在帐篷/长椅/水格上、跨生物群系硬拼贴以及误把墙面齿轮当木门的问题，并补上离线视觉验证脚本。

## 硬约束

- 不修改原地图 JSON 与 `public/assets/maps/<id>/ground.webp`、`canopy.webp`，只在 `public/assets/challenge/maps/<id>/` 输出挑战模式覆盖贴图。
- 故事模式仍只读取原地图与原出口。
- 新出口在原地图已有出口之外单独开设，触发格与落点都必须落在干燥可走地面（非 `blocked` 且非 `water`），落点位于触发区外，所有触发格距原出口的切比雪夫距离不少于 3 格。
- 新出口必须在完整景物层下清晰可见，不能被帐篷、长椅、围栏、雕像或石笋遮挡。
- 贴图直接复用同画风原版地图或 `asset-source/` 原版精灵像素，按墙面 2:1 斜角与地牢光照做蒙版拼接和压暗调色，拱顶越过通道的门同步写入 `canopy.webp`。

## 工作台与离线视觉验证

开发服运行后打开：

`http://localhost:4003/tools/warrior-viewer/challenge.html`

工作台默认按游戏真实顺序渲染 `ground` → `map.features`（经物件图集）→ `canopy`，支持原图 / 挑战模式 / 左右对比、聚焦入口 / 整张地图、景物显示开关，以及原出口（绿虚线）、新触发区（品红虚线）与落点（青色准星）标注。

运行 `npm run challenge:verify-visuals` 在 `test-results/challenge-visuals/` 输出 6 张地图的 3 倍三栏对比图、全图标注图与总览拼图 `overview-sheet.png`，同时校验干地可走、水格、落点外置、原出口间距与像素变化。

## 现有文件

- `tools/warrior-viewer/challenge.html`、`challenge.css`：工作台页面与样式（含景物开关与原出口图例）。
- `tools/warrior-viewer/challenge-model.ts`：代表性出口目录、地图 JSON 纯解析器、景物定位与排序、原出口聚类、触发判定与 `focusCrop` 裁切纯函数，同时被贴图与校验脚本复用。
- `tools/warrior-viewer/challenge-main.ts`：加载原图、覆盖贴图、地图 JSON 与物件图集页，按真实层级绘制对比与标注。
- `tools/paint-challenge-maps.ts`：按代表性出口目录与 `PAINT_BY_MAP` 注册表合成 6 张地图的覆盖贴图，支持同图集地图取材与 `asset-source/` 透明精灵合成。
- `tools/verify-challenge-visuals.ts`：离线合成真实游戏内对比图、全图标注图和总览拼图，并执行几何与像素硬校验。
- `tools/warrior-viewer/AGENTS.md`、`tools/AGENTS.md`：工作台与工具说明。
- `public/assets/challenge/maps/<mapId>/ground.webp`、`canopy.webp`：6 张代表性地图的覆盖贴图产物（由脚本生成，不要手改）。
- `tests/challenge-workbench.test.ts`：校验目录唯一、干地可走（非 `blocked` 且非 `water`）、落点在触发区外、距原出口不少于 3 格、覆盖贴图尺寸与像素变化、聚焦视野比例及景物/聚类纯函数。
- `design/world-connections.md`：全图连接方案审查稿。

## 代表性地图现状

| 地图 | 类型 | 位置与做法 | 触发矩形 `(x,y,w,h)` | 落点 `(x,y)` |
| --- | --- | --- | --- | --- |
| 影子丛林2 `shadow-forest-east` | 崖壁石洞 | 避开东北营地帐篷与木桶，在北侧岩壁中段蘑菇与木桩之间嵌入 `kiyan-s-memory-layer-1-631d46d8` 同图集正南向雕石岩洞，洞底平接地面 | `352,96,32,32` | `368,136` |
| 贝勒塞教团的教会 `sanctus-church` | 教堂内部木门 | 取消悬空红毯，在圣坛左侧石柱与挂旗之间空白墙面水平镜像嵌入 `berkel-church-monastery-1-16c1f7e2` 同画风木门框与暗色走廊石阶，避开长椅 | `272,128,32,32` | `264,168` |
| 卡姆兰荒野洞穴 `kamuran-wilderness-cave-018dc18d` | 洞窟通道 | 复用目标图 `hwagan-canyon-cave-1-bdaaf954` 同图集暗色钟乳石洞口，贴合北偏西斜墙底线平接洞窟地面，清除洞口重叠 `canopy` | `96,112,32,32` | `104,152` |
| 哈肯沙漠1 `hakan-desert-1-f08340a0` | 砂岩岩洞 | 在北侧砂岩崖壁棕榈与仙人掌之间的空段复用 `hakan-desert-4-7c711a9e` 同画风砂岩洞口，平接沙地，距东侧原出口 22 格 | `160,64,48,32` | `184,112` |
| 深渊之关大厅 `hall-of-abyss-f7a501f5` | 次元之门 | 弃用原墙面齿轮，在东南石砖空地立起原版 `leap-gate-253891b2` 石拱（按地牢光线压暗石体，保留青蓝符文与门内涡流），拱顶 55px 写入 `canopy.webp` | `496,304,32,32` | `464,328` |
| 封印地下城1-3 `sealed-dungeon-1-3-3275afd4` | 封印石门 | 移出东北水洼，在东侧干燥圆形石板广场立起镜像暗石紫晶封印拱门，与紫水晶和封印祭坛呼应，拱顶 55px 写入 `canopy.webp` | `304,272,32,32` | `276,296` |

## 后续事项

1. 经用户在工作台复核这 6 张代表性地图的落位与画风后，把 62 扇门落实到 `design/world-connections.md` 涉及的 51 张地图（每张图都先用景物完整渲染图确认落位，再跑 `verify-challenge-visuals.ts` 目视验收）。
2. 同步 `design/world-connections.md` 中的最终确认坐标与连接内容文件。
3. 接入挑战模式运行时：挑战内容文件、出口解析、覆盖贴图加载与故事模式隔离校验。

## 常用命令

```bash
npm run challenge:paint
node tools/paint-challenge-maps.ts shadow-forest-east
npm run challenge:verify-visuals
npx tsc --noEmit -p tools/warrior-viewer/tsconfig.json
npm run typecheck:tools
npm run lint:code
npm run lint:wiki
npm test -- tests/challenge-workbench.test.ts
```

工作台预览地址：`http://localhost:4003/tools/warrior-viewer/challenge.html`。
