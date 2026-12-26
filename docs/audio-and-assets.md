---
type: subsystem
title: 音频管理、五类无损 WebP 图集与内容构建管线
updated: 2026-12-25
sources:
  - public/content/audio.json
  - src/application/game-audio.ts
  - src/application/content-loader.ts
  - src/application/content-bootstrap.ts
  - src/application/menu-images.ts
  - src/application/entry-plan.ts
  - src/application/web-pack-format.ts
  - src/application/web-pack-sw.ts
  - src/application/web-asset-cache.ts
  - src/domain/story-preparation.ts
  - src/domain/weather.ts
  - src/domain/weather-climate.ts
  - src/domain/weather-precipitation.ts
  - src/rendering/challenge-overlays.ts
  - src/rendering/map-assets.ts
  - src/rendering/weather-textures.ts
  - src/rendering/weather-precipitation.ts
  - src/scenes/audio-scene.ts
  - tools/build.ts
  - tools/build-web-packs.ts
  - tools/convert-maps-webp.ts
  - tools/content-build.ts
  - tools/content-manifest.ts
  - tools/asset-keep.ts
  - tools/prune-assets.ts
  - tools/atlas-codegen.ts
  - tools/atlas-image.ts
  - tests/game-audio.test.ts
  - tests/prop-atlas.test.ts
  - tests/challenge-workbench.test.ts
  - tests/content-loader.test.ts
  - tests/web-pack-format.test.ts
  - tests/build-web-packs.test.ts
  - tests/web-pack-sw.test.ts
  - tests/web-asset-cache.test.ts
related:
  - architecture.md
  - ui-and-rendering.md
  - deployment-and-endpoints.md
  - patches.md
---

# 音频管理、五类无损 WebP 图集与内容构建管线

本页涵盖运行时音频生命周期、从 `asset-source/` 到无损 WebP 图集与地图底图转换、保留集裁剪与内容编译哨兵、Web 端 `INPK` 资源包本地持久化缓存管线，以及进图素材预载策略。

## 1. 音频生命周期与移动端恢复（`GameAudio` & `AudioScene`）

`public/content/audio.json`（结构版本 3）定义曲目与音效映射；常驻 `AudioScene`（`src/scenes/audio-scene.ts`）持有 `GameAudio`（`src/application/game-audio.ts`），跨地图重启不打断播放：

- **地图保留语义 vs 剧情显式停音**：原版用 255 表示进图不换曲，导出为 `music: null` / `ambience: null`，因此在地图配置中 `null` 表示**沿用上一张图的持续音轨**；只有返回标题、进入剧情或调用 `setStoryMusic(null)` 才是明确停止音乐。音量设置（音乐 0–1、音效+环境音 0–1）存于 `localStorage` 的 `inotia4.audio.v1`。
- **分批准备、补播与缓存上限**：
  - 启动常驻基础界面音与通用战斗反馈；`prepareCombat` 按当前队伍已学技能、武器与地图怪种替换清单，`prepareStoryEffects` 按当前剧情段落替换清单；正在加载批次中的音频键在 `complete` 前受保护，批次结束时同步注销挂起请求后再释放无主缓存。
  - 未加载完的音效在当前上下文内补播一次（换图、进剧情或回标题递增上下文编号，自动丢弃过期补播）；背景音乐只保留**当前及上一首**解码缓存（`MUSIC_CACHE_RETENTION = 1`），回标题清空旧局历史。
- **两条硬性防崩红线**：
  1. **声音销毁只从“自然播完”发起**：Phaser `sound.destroy()` 内部会同步触发 `stop` 事件；`stop` 回调只允许做记账与清缓存，**严禁再次调用 `destroy()`**，否则内层置空 `muteNode` 会导致外层 `disconnect()` 空指针崩溃。
  2. **iOS WebAudio 解锁与前后台恢复**：指针捕获阶段监听真实手势恢复音频（跳过首次被拒后锁死的 `locked` 快照）；iOS 17/18 切回前台可能报 `running` 却无声，必须在页面可见时走带 `catch` 的 `suspend() → resume()`（`resetAudioContext`），并摘除 Phaser 默认无错误捕获的 `VISIBLE` 处理器。

## 2. 源图隔离、五类无损 WebP 图集与未引用素材裁剪

- **源图与运行时资源分离**：
  - `asset-source/`（进 Git，不随生产包发布）：存放图标、地图物件（props）、界面、特效、角色动作及龙枪技能原图（`asset-source/raw-art/`）；图集打包、内容构建去重与逐像素测试**只读 `asset-source/`**。
  - `public/assets/`：只存放运行时真正加载的 `*.webp` 图集页、无损 WebP 地图底图、MP3 音频及少数明确不进图集的独立小图（如 24×18 脚下选中圈）。
- **387 张地图地面与树冠图无损 WebP（`tools/convert-maps-webp.ts`）**：
  - 全部 387 张地图的 `ground` 与 `canopy`（共 774 张）采用与 `tools/atlas-image.ts` 相同的 `sharp` `{ lossless: true, exact: true, effort: 6 }` 确定性无损编码，逐图解码原始 RGBA 断言逐字节一致后再将地图 JSON 路径切换为 `.webp` 并清理旧 PNG（当前合计 15.86 MiB）。
  - 变更或新增地图图片后运行 `node tools/convert-maps-webp.ts --check` 校验 RIFF `VP8L` 无损容器、路径引用与零残留旧 PNG。
- **43 张自在探索地图的覆盖贴图（`src/rendering/challenge-overlays.ts`）**：这 43 张地图在游戏运行时改用 `public/assets/challenge/maps/<mapId>/{ground,canopy}.webp`，原 `public/assets/maps/` 贴图保留给工作台与离线校验；地图素材清单、预取、`asset-keep.ts` 保留集与 `build-web-packs.ts` 地图包分组均同时登记两套路径。
- **五类无损 WebP 图集与紧凑生成代码（`npm run atlas:all`）**：
  - 依次执行 `atlas:icons` → `atlas:props` → `atlas:ui` → `atlas:effects` → `atlas:characters`（`npm run build` 的 `prebuild` 自动运行，并连带执行 `patch:phaser` 应用 Phaser 4.3.0 运行时补丁 P-001 / P-003，详见 [补丁管理](patches.md)）。
  - 五个脚本经 `tools/atlas-image.ts` 使用 `sharp` 内置固定版 `libwebp` 编码为保留透明像素 RGB 的**无损 WebP**（确定性字节输出）：角色图集按 `1024` 页装箱（其余四类为 `2048`），角色与特效多页大图集经 `AtlasImageQueue` 按 CPU 核数限流编码，其余三类直调 `encodeAtlasImage`。
  - 映射表经 `tools/atlas-codegen.ts` 输出紧凑模板/游程编码到 `src/generated/*.ts`（模块加载时内联解码还原完整对象，主包体积减少约 570 KB），消费方统一读导出常量，严禁手改 `src/generated/*` 或硬编码 `.png` 扩展名。
- **构建期保留集计算与自动裁剪（`asset-keep.ts`、`prune-assets.ts`）**：
  - 保留集取三处并集：编译后内容 JSON 里的资源路径 + 代码固定界面路径 + 运行时 `PendingAsset`（已被图集替代的原图只保留对应图集页）；任何被引用却缺失的文件直接令构建失败。
  - `npm run build` 将 `dist/assets` 中未被保留集命中的文件移入本地 `asset-archive/`（不进 Git）并生成 `asset-archive/report.json`；只检查不移动用 `npm run audit:assets`，保留全量对比排查用 `npm run build -- --no-prune`。

## 3. 内容编译拆包与生产信任哨兵（`content-build` & `content-manifest`）

`tools/content-build.ts` 在构建期（及 4003 Vite 开发服务的 `/content` 中间件）将 `public/content/` 编译为轻量运行时目录：
- 全部 JSON 压缩去空白，角色贴图按解码像素、尺寸和切帧去重共用；
- `battle.json` 的技能说明预编译为 `display` 模板 + 每级 `displayValues`，全部技能与怪物动作预计算 `requiresTarget` / `effectNames` / `soundNames` / `summonNames` / `eventFrames`；
- `shops.equipment` 独立拆至 `shops-equipment.json` 并剥离重复品质变体；
- `wardrobe.poses` 按动作 ID 拆成 `content/wardrobe/poses/*.json`（另写 `pose-index.json` 供开发/GM 完整校验），运行时 `Wardrobe.prepare()` 仅拉取当前武器与职业实际用到的十几个动作文件。

**生产启动免重算哈希**：`tools/build.ts` 在 `content/` 目录外写出 `dist/content-manifest.json` 生产哨兵（记录 `contentVersion` 与 `campaign.json` / `battle.json` 必需顶层键）。生产环境注入 `__STORY_TRUST_CONTENT__`，`ContentLoader` 启动时只核对哨兵清单版本与顶层键（不匹配则明确报错提示刷新/更新），跳过 30+ MB 内容的全量解析校验；开发服务、Node 单测与 `?gm` 仍走完整三层校验，`npm run test:content-build` 负责对编译后产物做真实战斗与剧情烟雾验收。

## 4. 标题预载与进图素材边界（`entry-plan.ts`）

- **标题页后台分批预载**：菜单图片拆为 `core`（开局前必等框架、职业预览、立绘及 `menu-icons.webp` 图集整页）与 `extra`（**335 个物品图标 + 105 个职业技能图标 + 24 个组队技能图标 = 464 项** `domAssets` 帧映射租约后台补齐）；同时 `commonAssetBatches` 在标题页空闲且页面可见时分小批预载 HUD、衣柜部件图集、全职业/伙伴非技能基础动作与通用战斗反馈，进游戏或读档时立即停掉剩余批次并直接复用已入库纹理。
- **进图严格按当前图定界**：`application/entry-plan.ts` 只纳入当前地图视觉/战斗资源、主角与已拥有成员职业动作/已学技能特效/召唤物，以及**本图可触发脚本**沿控制流会用到的舞台演员、立绘与音效，不再预拉无关后续地图 JSON（跨图舞台声明的 `map` 及当前剧情游标确定性路径上的跨图 `travel` 目标地图会通过 `story-preparation.ts` 的 `nextStoryMap` 提前准备一次）。开场即演剧情时加载页一直遮到第一幕画出，杜绝“闪一下地图又弹二次加载”。

## 5. Web 端 INPK 资源包与 SW/IndexedDB 本地持久化缓存

为消除网页端换图/首载时的零散小文件请求延迟并支持二次打开与离线瞬启，生产构建会打包面向浏览器的二进制资源包并由 Service Worker + IndexedDB 托管：

- **INPK v1 格式与构建分包（`web-pack-format.ts`、`build-web-packs.ts`、`build.ts`）**：
  - `tools/build.ts` 在写出 Android 热更新清单（`writeUpdateArtifacts`）**之后**，依次经 Vite 编译无外部导入的独立 IIFE `dist/sw.js`（源为 `src/application/web-pack-sw.ts`），并由 `tools/build-web-packs.ts` 打包生成 `dist/_packs/<id>-<hex16>.inpk` 与 `dist/_packs/manifest.json`（`schema: 1`），确保 Android 热更清单与 `buildId` 不受影响。
  - 壳文件（`index.html`、`diagnostics.js`、`manifest.webmanifest`、`bundles/*`）归入 `manifest.shell` 走 Cache API（`inoita-shell-v1`）；其余全部编译后内容与素材按 `core`（`core-content`、`maps-content`、`wardrobe-content`、`ui-core`、`ui-extra`、`characters`、`effects`、`audio-sfx`）与 `world`（按确定性桶动态拆分的 `audio-bgm-*`、`maps-art-*`，控制单包 `<= 5.5 MiB`）分层装箱。
  - 每个 `.inpk` 以 `INPK` 魔数、版本 `1` 与 JSON 索引头前置，文本类条目经 `deterministicGzip`（固定 `mtime=0`、`OS=3`）确定性压缩，图片与 MP3 原样写入，支持运行时按字节偏移切片读取。
- **主线程启动同步、降级兜底与设置页清理（`web-asset-cache.ts`、`src/main.ts`、`src/ui/title-menu-controller.ts`）**：
  - `webPackCacheSupported()` 严格限定仅在 Web 生产构建生效（自动跳过 Android 宿主壳、`inoita.invalid`、Vite 开发服、`?no-cache` 及缺少 Service Worker / IndexedDB / `DecompressionStream` 的环境）。
  - `src/main.ts` 启动时先运行 `TextureLoaderScene` 与 `FormalUiScene`，默认以 `mode: 'all'` 执行 `syncWebAssetPacks`（亦支持 `core` 模式）：注册 `/sw.js`、拉取 `/_packs/manifest.json` 校验 `assetVersion`/`contentVersion`、以 3 并发流式拉取缺失分包并展示真实字节进度、逐包核验 SHA-256 与头部后即时断点写入 IndexedDB（`inotia4-asset-packs`）、同步壳缓存与 `active-index`（上一版保留为 `previous-index`），向当前活跃 SW 发 `reload-index` 后再启动 `AudioScene` 与 `MenuScene`，并在安全时最佳努力回收旧包。
  - 断网重进且已有有效本地索引与受控 SW 时直接走离线缓存启动；下载失败弹出「重试」与「在线模式继续」双按钮兜底（触发次按钮立即切离失败态防双触发）；存储配额不足或 IDB 异常自动降级直连网络；标题页「环境设置」仅在 Web 生产环境展示「本地资源缓存」占用与确认清理入口。
- **Service Worker 拦截与多标签页快照兼容（`web-pack-sw.ts`）**：
  - 仅拦截同源 `GET` 内容与静态素材，放行 `/__cloud`、`/__diagnostics`、`/__build`、`/update/*`、`/_packs/*` 等接口路径；文件命中前严格核验 `?v=` 版本（`content-loader.ts` 同步以 `versionedContent('content-manifest.json')` 请求生产哨兵）。
  - 同时加载 `active-index` 与 `previous-index`：发版过渡期若旧标签页携带上一版 `?v=`，可直接命中 `previous-index` 指向的本地保留分包而不回源断链；读取时对 `Blob` 按偏移切片并以 `DecompressionStream('gzip')` 流式解压，任何 IDB 断连或读取异常均透明回退网络。

## 6. 角色动画工作台与像素工坊技能

- 浏览器访问开发服 `http://localhost:4003/tools/warrior-viewer/index.html` 可打开龙枪武士专属调试工作台（源码见 `tools/warrior-viewer/`），支持逐帧检查 7 部位纸娃娃切片、14 把长枪武器资产、四向动作与枪芒特效事件帧、外观兼容预设与龙枪全量素材规格导出。
- 三个工作台（动作工作台、任务剧情工作台、天气效果工作台）共用 `style.css`，页面顶部通过统一的 `.workbench-tabs` 选项卡互相切换，当前页以 `aria-current="page"` 高亮。
- 浏览器访问 `http://localhost:4003/tools/warrior-viewer/weather.html` 可打开天气效果工作台：雾、云影、阳光光束、阳光光斑、灯光、阴影六种原版效果与雨、雪两种降水效果统一复用 `src/domain/weather*.ts` 与 `src/rendering/weather-*.ts`，可在真实地图背景上实时预览与调参（强度、大小、不透明度、风力、下落速度及地面溅射/落地轻融开关）。
- 修改或新建职业纸娃娃握点、遮挡层序、像素刀光特效与几何防回归检查时，必须先阅读项目内置技能 `.agents/skills/character-animation-craft/SKILL.md` 并运行其 `inspect-animation-quality.ts` 像素体检脚本。
