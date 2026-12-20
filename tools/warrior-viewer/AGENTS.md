# tools/warrior-viewer

角色、剧情、剧情改动、续篇剧本、天气与挑战模式地图的只读调试工作台，共用 `style.css`、Vite 开发服和 `http://localhost:4003` 入口。六个工作台分别是动作工作台 `index.html`、任务剧情工作台 `quests.html`、剧情改动工作台 `story-changes.html`、续篇剧情工作台 `sequel.html`、天气效果工作台 `weather.html` 与地图连接工作台 `challenge.html`，页面顶部统一用 `.workbench-tabs` 链接切换，当前页高亮为 `aria-current="page"`：

- 龙枪武士动作工作台：可视化检查纸娃娃 7 部位切片、14 把长枪武器资产、四向动作、枪芒特效/状态染色叠加、外观测试预设及长枪原型实时导出（`http://localhost:4003/tools/warrior-viewer/index.html`）。
- 任务剧情工作台：覆盖全部 422 条正式任务（主线 317、支线 105）与 82 条 `storyRole: 'world'` 世界事件（聚合成 9 个主题世界剧情组，自动关联 3 条 `campaign.itemDropRules`），合计 100% 覆盖 `campaign.events` 全部 859 条事件；按真实游玩时间线查看触发方式、接取/途中/交付/交付后剧情、完成台词与内容缺口（`http://localhost:4003/tools/warrior-viewer/quests.html`）。
- 剧情改动工作台：对照原版基线（`7f5578b6` / `5e356d69`）与当前 `public/content/` 实时内容，逐条展示全部 271 条改动任务（含 129 条主线/记忆/终局/支线/融合器重构与 142 条前置对白/演出/奖励/完成台词补全）及 5 项世界机制迁移，双栏写明「原版是啥」与「现在咋改的」并可直跳任务剧情工作台查看完整剧本（`http://localhost:4003/tools/warrior-viewer/story-changes.html`）。
- 续篇剧情工作台：只读校对四章 70 条续篇新增任务（主线 64、骨之兽人可选大支线 6）、7 处前期主线插桩选择、6 条世界真相、3 条命运轴、27 位角色命运账本与 4 条多结局加全员后日谈卡片，支持按章筛选、全文搜索、设计注释开关、`←`/`→` 逐条翻页与直跳任务剧情工作台对照原任务（`http://localhost:4003/tools/warrior-viewer/sequel.html`）。
- 天气效果工作台：在真实地图背景上实时预览原版六种环境效果（雾、云影、阳光光束、阳光光斑、灯光、阴影）与雨雪粒子原型，可调强度、大小、不透明度、风力与下落速度（`http://localhost:4003/tools/warrior-viewer/weather.html`）。
- 地图连接工作台：按游戏真实顺序（`ground` → `map.features` 景物 → `canopy`）预览自在探索全图 43 张地图、49 扇新增出口的原图与挑战模式覆盖贴图，支持按章节筛选、搜索、单键跳往对端地图、原图 / 挑战模式 / 左右对比、聚焦入口与整图视野、景物开关以及原出口、当前触发格、同图兄弟出口与落点标注（`http://localhost:4003/tools/warrior-viewer/challenge.html`）。

## 文件

- `index.html`、`style.css`：提供「动作与武器调试」与「龙枪素材总清单」双视图界面。
- `main.ts`、`model.ts`、`tsconfig.json`：复用领域层 `costumeRecipe` / `townMovementPoses` / `sharedWardrobePoses`，加载拆包或完整内容并驱动 Phaser 不透明底（`transparent: false`，保证 `add/screen/multiply` 黑底特效混合正确）逐帧预览与龙枪全量规格导出。
- `quests.html`、`quests.css`：任务剧情工作台的页面骨架与两栏布局，承载任务列表、搜索筛选、详情和可折叠剧本卡片。
- `quests-main.ts`：读取内容 JSON，渲染任务列表、世界剧情组与详情，维护 URL 哈希（`#1..#422` 对应正式任务、`#world-<组键>` 对应世界剧情组）、`全部 / 主线 / 支线 / 世界剧情` 筛选（`全部` 态搜索同时命中世界剧情组）和折叠状态。
- `quest-format.ts`：由 `campaign.json` 内容图谱自动推导任务、人物、地图、物品、敌人、遭遇战、全部 181 个剧情标记、近身交互、地图条件与事件来源的玩家可读名称和文案。
- `quest-script.ts`：把脚本节点渲染成对白、选择、演出、分支、遭遇战（含地图/敌人/场地封锁）与结果命令（含 `exp-give`、剧情标记与即时世界命令）等只读剧本卡片。
- `quest-model.ts`：不依赖 DOM 的纯数据模型，建立索引并扫描脚本命令反查接取与交付，聚合 9 个世界剧情组并关联 3 条 `campaign.itemDropRules`，按真实游玩时间线排序事件，生成三段地点、剧情卡片、缺口与统计。
- `story-changes.html`、`story-changes.css`、`story-changes-main.ts`、`story-changes-model.ts`、`story-changes-types.ts`、`story-changes-baseline.ts`、`story-changes-notes*.ts`：剧情改动工作台页面、纯数据模型、由 `tools/generate-story-changes-baseline.ts` 生成的原版基线数据与 132 条核心改造人工摘要（主线/记忆/终局 77 条 + 支线/融合器/第 5 批 55 条）。
- `sequel.html`、`sequel.css`、`sequel-main.ts`、`sequel-render.ts`、`sequel-model.ts`、`sequel-audit.ts`、`sequel/*.ts`：续篇剧情工作台页面、状态与路由控制器（`sequel-main.ts`）、纯 DOM 视图渲染（`sequel-render.ts`）、无 DOM 纯数据模型（`sequel-model.ts`）与零泄露/对白规范审计函数（`sequel-audit.ts`），以及四章 70 任务（`chapter1.ts`、`chapter2.ts`、`chapter2-side.ts`、`chapter3-a.ts`、`chapter3-b.ts`、`chapter4.ts`）、7 处前期主线插桩（`early-hooks.ts`）、4 条多结局与后日谈（`endings.ts`）、世界真相与角色账本（`overview.ts`）和类型契约（`types.ts`、`index.ts`）。
- `weather.html`、`weather.css`：天气效果工作台的页面骨架与两栏预览布局。
- `weather-model.ts`：纯数据层，定义工作台效果清单与确定性摆放，并复用 `src/domain/weather-precipitation.ts` 的参数与粒子计划，不依赖 DOM 或 Phaser。
- `weather-preview.ts`：Phaser 预览层，直接复用 `src/rendering/weather-textures.ts` 与 `src/rendering/weather-precipitation.ts` 渲染原版六种效果与雨雪降水。
- `weather-main.ts`：DOM 控件、地图背景加载与 Phaser 场景装配。
- `challenge.html`、`challenge.css`：地图连接工作台的页面骨架与左栏信息、右栏画布布局。
- `challenge-model.ts`：汇总 `tools/challenge-regions/*-entries.ts` 全图 49 扇出口目录（编号、章节、地图、对端、门型、连接、墙侧、触发矩形、落点、说明）、对端跳转查找、地图 JSON 纯解析器、景物定位与排序、原出口聚类、触发包含判定与聚焦视野裁切纯函数；同时供 `tools/paint-challenge-maps.ts`、`tools/inspect-challenge-map.ts` 与 `tools/verify-challenge-visuals.ts` 复用。
- `challenge-main.ts`：加载原地图贴图、`public/assets/challenge/maps/<地图id>/` 覆盖贴图、地图 JSON 与物件图集页，提供按章筛选、搜索与跳往对端，按 `ground -> features -> canopy` 顺序绘制原图 / 挑战模式 / 对比分割，并叠加原出口、当前触发区、同图兄弟出口与落点标注。
- `prototypes/spear/`：龙枪武士可编辑像素与骨骼源数据（`weapons.ts` 及 `weapon-styles-early.ts` / `weapon-styles-mid.ts` / `weapon-styles-endgame.ts` 共 14 把长枪武器款式注册表及 32×32 图标 / 16×16 地面掉落像素网格、`held-slices/style-01-basic.ts` 至 `style-14-sovereign-dragon.ts` 共 14×30=420 张手绘多角度像素图章组装的静态手持动作像素切片、`slice-contract.ts` 与 `verify-spear-slices.ts` 切片像素与握持校验、`source.ts` 动态握把/头披风联动与动作配方、`effects-source.ts` 18 套像素特效、`export.ts` 导出脚本及生成的 `spear-prototype.json` / 透明 PNG）。

## 红线与不变量

- **只改源数据不手改生成物**：页面内外观覆盖仅限当前浏览会话；修改长枪或新武器切片、握点与特效只改 `prototypes/<weapon>/*source.ts` 与 `export.ts`，导出后必须运行动画工坊技能的 `inspect-animation-quality.ts` 体检脚本。
- **异步版本校验**：切换动作或装备的异步加载在安装前必须核对当前选择版本，防止过期请求覆盖画面。
- **任务与剧情改动页只读、全覆盖与零退化**：`quest-model.ts` / `quest-format.ts` / `quest-script.ts` / `story-changes-model.ts` 不依赖 DOM 或 Phaser；`quests.html` 与 `story-changes.html` 只读 `public/content/`，不写回内容，改内容仍改 `public/content/campaign.json` 并刷新页面（原版基线由 `node tools/generate-story-changes-baseline.ts --write` 生成并用 `--check` 守门）。任务页覆盖全部 422 条正式任务（主线 317、支线 105）与 82 条 `storyRole: 'world'` 世界事件（聚合成 9 个主题世界剧情组，自动关联 3 条 `campaign.itemDropRules`），合计 100% 覆盖 `campaign.events` 全部 859 条事件；左栏支持 `全部 / 主线 / 支线 / 世界剧情` 筛选（`全部` 态搜索同时命中世界剧情组），URL 哈希 `#1..#422` 对应正式任务、`#world-<组键>` 对应世界剧情组。任务详情按真实游玩时间线排布（接取剧情 → 途中推进与关卡事件 → 交付剧情 → 交付后剧情），「一眼看全」包含可接取 / 进行中 / 待交付三段地点。
- **天气页只读与单一数据源**：`weather.html` 只读 `public/content/`，不写回内容。六种原版环境效果与雨、雪降水均直接复用 `src/domain/weather*.ts`、`src/rendering/weather-textures.ts` 与 `src/rendering/weather-precipitation.ts`，保证工作台调参画面与游戏内一致。
- **地图连接页只读与贴图分离**：`challenge.html` 只读原地图贴图与 `public/assets/challenge/maps/` 下的挑战模式覆盖贴图，不写回原地图文件；覆盖贴图由 `tools/paint-challenge-maps.ts` 从 `challenge-model.ts` 目录生成，触发格与落点标注只在工作台显示。
- **语义推导与零内部 ID 泄露**：所有任务名、人物名、地图名、物品名、战斗遭遇、181 个剧情标记、近身交互、地图条件与即时世界命令均由内容图谱自动推导为可读中文，不退化为「这个剧情印记」「战斗中触发」「世界状态符合要求」「场景物件发生了变化」「一段前置剧情」，且全量任务与世界组均保持零内部 ID 泄露（不显示 `quest-*`、`event-*`、`npc-*`、`enemy-*`、`story:*` 等内部 ID）。
- **完成台词与缺口口径**：全部 422 条正式任务统一在任务日志与工作台展示。`CampaignQuest.completeText` 是可选字段，工作台按六种状态显示：已作为 NPC 对白写入交付剧情、已作为系统旁白写入交付剧情、已作为黑幕旁白写入交付剧情、原文未逐字出现使用改写版、没有登记完成台词、尚未接入；剧本说话人标签区分「系统旁白」「黑幕旁白」与「旁白」，`encounter` 条件与 `exp-give` 命令均转为可读中文文案。缺口只统计缺少专属接取对白、缺少专属交付对白（有 `source: 'quest'` 即时 `completed` 后续事件的交付归入交付卡片不误报）与任务停在待交付；完成台词不计入缺口。

## 关联 Wiki 与验证

- 关联概念页与技能：[剧情与任务](../../docs/story-and-quests.md)、[音频与资产管线](../../docs/audio-and-assets.md)、[角色动画与特效工坊技能](../../.agents/skills/character-animation-craft/SKILL.md)。
- 验证：`npx tsc --noEmit -p tools/warrior-viewer/tsconfig.json`；`npm run typecheck:tools`；`npm run lint:code`；`npm test -- tests/warrior-viewer.test.ts tests/spear-class-integration.test.ts`；`npm test -- tests/quest-workbench.test.ts tests/story-changes-workbench.test.ts tests/sequel-workbench.test.ts`；`npm test -- tests/weather-workbench.test.ts`；`npm test -- tests/challenge-workbench.test.ts`；`npm test -- tests/quest-redesign-batch5.test.ts`；`node tools/generate-story-changes-baseline.ts --check`；`node tools/migrate-lit-narration.ts --check`；`node tools/wire-complete-text.ts --check`；`npm run validate:content`。
