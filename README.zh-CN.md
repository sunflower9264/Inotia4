[English](README.md) | **简体中文**

# 2.5D ARPG 纸娃娃游戏启动框架

基于 **Phaser 4.2.1** 与 **TypeScript** 的可复用 2.5D 俯视角动作 RPG 框架。仓库内置完整的分层游戏引擎、可运行的最小 Starter Pack、网页端离线资源包缓存、可选云存档服务，以及自带 Chromium 156、支持签名增量热更新的 Android 宿主壳。

## 核心能力

- **0-SCC 严格分层架构**：纯 TypeScript `domain/` 规则核心（零 Phaser、零循环依赖），与 `application/`、`scenes/`、`rendering/`、`ui/` 单向解耦。
- **DOM + Phaser 双层渲染**：屏幕菜单、HUD、文字排版、滚动、拖拽与键位/摇杆编辑器采用 DOM/CSS/SVG；地图、角色纸娃娃、镜头、物理与战斗特效由 Phaser 4 绘制。
- **纸娃娃换装与像素特效**：支持 `OutfitPool` 动态换装合成（含 LRU/显存预算与 WebGL 丢失原地自愈）及五类无损 WebP 图集管线。
- **内容驱动剧情与任务**：声明式 `campaign.json` 任务状态机、对白/分支选择、隔离式 `StoryStageScene` 电影舞台与三层内容校验器。
- **实时战斗与队伍 AI**：固定 60 ms 逻辑帧、技能几何范围与攻击视线、仇恨账本、共享流场 + 公平预算 A\* 寻路、佣兵战术 AI 与召唤物体系。
- **存档、云同步与诊断闭环**：IndexedDB 本地槽位（`SAVE_FORMAT = 2`）、内存安全检查点、旁路云存档服务（`/__cloud`）、GM 调试模式（`?gm`）与抗崩溃客户端诊断上报。
- **Web / PWA / Android 全端交付**：Web 生产构建自动输出 `INPK` 分包 + Service Worker 离线缓存；Android 壳内置 Chromium 156 并支持 ECDSA P-256 增量热更新。

## 环境要求

- Node.js 24 或更高版本
- npm

## 快速开始

```bash
npm ci
npm run starter:generate   # 可选：生成或重置最小可运行 Starter Pack 内容与源图
npm run atlas:all          # 将 asset-source/ 打包为无损 WebP 图集与 src/generated/*.ts
npm run dev                # 启动 Vite 开发服，访问 http://localhost:4003/
```

浏览器打开 http://localhost:4003/ 。`npm run dev` 从源码直接加载代码，并按与生产构建相同的规则实时编译 `/content`。

## 如何基于本框架开始你的游戏

1. **修改项目身份配置**：编辑 `config/game.config.json`，设置你的 `appId`、`title`、`shortTitle`、`lang`、主题色、`storage.*` 存储前缀与 `android.*` 包名和内置域名（`contentHost` 发布后切勿更改）。
2. **同步配置到 PWA 与 Android 壳**：
   ```bash
   npm run sync:config
   ```
   该脚本会将 `config/game.config.json` 同步写入 `public/manifest.webmanifest` 与 `android/app/src/main/res/values/strings.xml`。
3. **配置服务端地址（可选）**：按需编辑 `config/endpoints.json`，填写 `androidRelease.serverBaseUrl` 用于云存档、诊断上报与 Android 热更新；保持 `web.serverBaseUrl` 为空串以确保网页端始终同源。
4. **创作你的内容与源图素材**：
   - 在 `public/content/` 下编辑或替换 `campaign.json`、`world.json`、`maps/*.json`、`battle.json`、`items.json`、`drops.json`、`shops.json`、`crafting.json`、`springs.json`、`companions.json`、`story-classes.json`、`character-stats.json`、`wardrobe.json`、`audio.json`、`changelog.json`。
   - 将图标、地图景物、UI、战斗特效和角色纸娃娃 PNG 切片放入 `asset-source/`。
5. **打包图集并执行校验**：
   ```bash
   npm run atlas:all
   npm run validate:content
   npm run audit:assets
   ```
6. **开发调试与生产构建**：
   ```bash
   npm run dev     # http://localhost:4003/（同端口提供 /tools/warrior-viewer/ 三大只读工作台）
   npm run build   # 校验内容、构建 dist/、裁剪未用素材、输出 INPK 资源包与热更清单
   npm run serve   # 在 http://127.0.0.1:4004/ 预览本地生产构建
   ```

## 常用命令

| 命令 | 作用 |
|---|---|
| `npm run sync:config` | 将 `config/game.config.json` 同步至 PWA 清单与 Android 字符串资源。 |
| `npm run starter:generate` | 生成最小可运行的 Starter Pack 内容 JSON 与源图。 |
| `npm run atlas:all` | 将图标、景物、UI、特效与角色源图打包为无损 WebP 图集。 |
| `npm run dev` | 启动开发服务，端口 4003。 |
| `npm run build` | 打包图集、校验内容、构建 `dist/`、裁剪未引用素材并生成热更清单。 |
| `npm run serve` | 提供本地 `dist/` 静态服务，端口 4004。 |
| `npm run deploy` | 类型检查、代码与 Wiki 巡检、构建并核对目标部署服务。 |
| `npm run typecheck` | 对 `src/` 执行 TypeScript 类型检查。 |
| `npm run typecheck:tools` | 对 `tools/` 构建与工程脚本执行类型检查。 |
| `npm run lint:code` | 运行 AST 代码风格与分层门禁检查。 |
| `npm run lint:wiki` | 校验 `docs/` LLM Wiki、`AGENTS.md` 护栏与文档链接一致性。 |
| `npm test -- tests/combat-kernel.test.ts` | 类型检查后运行指定测试文件。 |
| `npm run test:all` | 运行全量单元测试。 |
| `npm run validate:content` | 校验内容结构、跨表引用与素材路径。 |
| `npm run audit:assets` | 审计未引用运行时素材（只检查不移动文件）。 |
| `npm run test:content-build` | 对编译后的内容产物运行烟雾测试。 |
| `npm run test:standalone` | 验收全新安装、类型检查与生产构建。 |
| `npm run apk` | 打包内置 Chromium 156 的 arm64-v8a Android APK。 |
| `npm run verify:apk` | 校验 APK 类、原生库、16 KB 对齐与资产一致性。 |
| `npm run update:key` | 首次生成 ECDSA P-256 热更新签名密钥。 |
| `npm run verify:update` | 核对 APK 基线与线上更新清单的差量。 |

## 目录结构

```text
config/             项目身份（game.config.json）与服务地址配置（endpoints.json）
src/                游戏运行时源码
  domain/           纯规则核心：战斗、剧情、任务、背包、存档（零 Phaser、零循环）
  application/      能力端口、配置加载、内容校验、存档、云同步、音频与 Web 资源包
  rendering/        Phaser 世界、战斗特效、纸娃娃换装、天气与贴图生命周期
  scenes/           世界、电影舞台、菜单、音频与共享贴图下载场景
  ui/               DOM/CSS/SVG 菜单、HUD、对白、布局计算与 3 个 Phaser 适配
  debug/            GM 调试动作层与测试用剧情内容索引
  generated/        由 npm run atlas:all 生成的五类图集紧凑映射
public/             随游戏发布的运行时静态资源
  content/          剧情、任务、地图、战斗、物品、衣柜与音频内容 JSON
  assets/           无损 WebP 图集页、地图底图、音频与独立小图
asset-source/       图集打包与内容去重用的 PNG 源图（进 Git，不随发布包下发）
asset-archive/      构建裁剪出的未引用运行时旧图副本（不进 Git）
tests/              平铺单元测试、独立构建验收与测试夹具支撑
tools/              构建、Starter Pack 生成、图集打包、校验、静/云端服务与调试工作台
docs/               LLM Wiki 工程知识库（总入口见 docs/index.md）
android/            自带 Chromium 156 的 Cefrium Android 宿主壳
.agents/skills/     Phaser 4 开发技能与角色动画工坊技能
```

## 调试工作台与 GM 模式

运行 `npm run dev`（端口 4003）后可直接使用三套只读调试工作台：

- **角色与纸娃娃工作台**：`http://localhost:4003/tools/warrior-viewer/index.html`
- **任务剧情工作台**：`http://localhost:4003/tools/warrior-viewer/quests.html`
- **天气效果工作台**：`http://localhost:4003/tools/warrior-viewer/weather.html`
- **GM 调试模式**：在游戏 URL 附加 `?gm`（或点击标题页右下角版本号持久开启），即可在「系统」菜单进入「调试」面板并开放 `globalThis.gm`。

## 开发文档（LLM Wiki）

| 要做的工作 | 从哪里开始 |
|---|---|
| 浏览全仓知识地图与按任务路由 | [LLM Wiki 总目录](docs/index.md) |
| 改架构分层、`Session` 事务或生命周期 | [系统架构、分层与会话核心](docs/architecture.md) |
| 写对白、任务、事件或舞台演出 | [剧情编排、任务状态机与电影舞台](docs/story-and-quests.md) |
| 改战斗技能、刷怪、队伍 AI 或召唤物 | [战斗内核、敌人生命周期与队伍 AI](docs/combat-and-ai.md) |
| 查五维面板、命中减伤与仇恨公式 | [角色面板、战斗伤害公式与状态仇恨数值](docs/character-and-combat-numbers.md) |
| 查升级曲线、强化混沌与经济数值 | [成长、装备强化与经济恢复数值](docs/progression-and-economy-numbers.md) |
| 改背包、掉落保底、保留道具或商店合成 | [物品、掉落保底、保留道具与经济系统](docs/items-and-economy.md) |
| 改菜单、HUD、衣柜合成或贴图回收 | [DOM/Phaser 双层界面、衣柜合成与渲染生命周期](docs/ui-and-rendering.md) |
| 改音乐音效、图集打包、内容编译或 Web 分包 | [音频管理、五类无损 WebP 图集与内容构建管线](docs/audio-and-assets.md) |
| 改本地存档、检查点或云存档服务 | [本地存档、检查点与云存档服务](docs/save-and-cloud.md) |
| 部署、端口、缓存与服务地址注入 | [本地端口、服务地址注入、静态服务与部署缓存](docs/deployment-and-endpoints.md) |
| 安卓宿主壳与增量热更新 | [Android Cefrium 宿主壳与增量热更新](docs/android-and-update.md) |
| GM 调试与收集手机端报错 | [GM 调试与手机诊断日志](docs/debugging-and-diagnostics.md) |
| 引擎补丁、Phaser 4.2.1 避坑与收尾清单 | [长期补丁管理、Phaser 4.2.1 引擎坑与 Bug Done 清单](docs/patches.md) |

## Android 应用与热更新

`npm run apk` 会将 `dist/` 打入 `android/` 的 Cefrium 宿主壳（内置 Chromium 156，需 JDK 25、Gradle 9.7.1、AGP 9.4.0、Android SDK 37，目标架构 `arm64-v8a`）。应用包名、名称与内置域名均直接读取 `config/game.config.json`。

`npm run build` 会自动在 `dist/update/` 生成并签名热更新清单，私钥保存在仓库外的 `~/.config/<appId>/update-signing.pem`（请离线备份），公钥随仓库提交于 `android/update-public-key.txt`。详见 [Android Cefrium 宿主壳与增量热更新](docs/android-and-update.md)。

## 许可证

本仓库遵循 [MIT License](LICENSE) 开源许可。
