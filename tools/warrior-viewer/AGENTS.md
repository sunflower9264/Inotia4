# tools/warrior-viewer

角色与纸娃娃、任务剧情、天气效果三个只读开发调试工作台，共用 `style.css`、Vite 开发服与 `http://localhost:4003` 入口。三个工作台分别是角色与纸娃娃工作台 `index.html`、任务剧情工作台 `quests.html` 与天气效果工作台 `weather.html`，页面顶部统一用 `.workbench-tabs` 链接切换，当前页高亮为 `aria-current="page"`：

- 角色与纸娃娃工作台：动态读取 `battle.json` / `story-classes.json` / `items.json` / `wardrobe.json` 等内容数据，可视化检查任意职业与角色预设的纸娃娃部位切片、主副手武器与装备搭配、四向动作、战斗与技能特效叠加、状态染色、残影、关键帧与音效试听，并生成当前职业的素材规格总清单与 Markdown/JSON 导出（`http://localhost:4003/tools/warrior-viewer/index.html`）。
- 任务剧情工作台：动态读取 `campaign.json`、`world.json`、`items.json` 与 `battle.json`，展示全部正式任务（主线 / 支线）及按地图自动聚合的 `storyRole: 'world'` 世界剧情组与 `campaign.itemDropRules` 掉落规则；按真实游玩时间线查看触发方式、接取/途中/交付/交付后剧情、完成台词与内容缺口（`http://localhost:4003/tools/warrior-viewer/quests.html`）。
- 天气效果工作台：动态读取 `world.json` 的真实地图作为背景（默认加载首张地图，按需懒加载其他地图并展示 `map.climate` 气候配置），实时预览六种环境贴图效果（雾、云影、阳光光束、阳光光斑、灯光、阴影）与雨雪降水粒子，可调强度、大小、不透明度、风力、下落速度、地面溅射与落地轻融（`http://localhost:4003/tools/warrior-viewer/weather.html`）。

## 文件

- `index.html`、`style.css`：提供「动作与换装调试」与「素材规格总清单」双视图界面及共用工作台样式。
- `main.ts`、`model.ts`、`tsconfig.json`：复用领域层 `costumeRecipe` / `townMovementPoses` / `sharedWardrobePoses`、`statusColorMatrix` 与特效图集，驱动 Phaser 不透明底（`transparent: false`，保证 `add/screen/multiply` 黑底特效混合正确）逐帧预览与当前职业素材规格汇总导出。
- `quests.html`、`quests.css`：任务剧情工作台的页面骨架与两栏布局，承载任务列表、搜索筛选、详情和可折叠剧本卡片。
- `quests-main.ts`：读取内容 JSON，渲染任务列表、世界剧情组与详情，维护 URL 哈希（`#1..#N` 对应正式任务、`#world-<组键>` 对应世界剧情组）、`全部 / 主线 / 支线 / 世界剧情` 筛选（`全部` 态搜索同时命中世界剧情组）和折叠状态，兼容 0 世界事件或极简任务包。
- `quest-format.ts`：由 `campaign.json` 内容图谱自动推导任务、人物、地图、物品、敌人、遭遇战、剧情标记、近身交互、地图条件与事件来源的玩家可读名称和文案。
- `quest-script.ts`：把脚本节点渲染成对白、选择、演出、分支、遭遇战与结果命令等只读剧本卡片。
- `quest-model.ts`：不依赖 DOM 的纯数据模型，建立索引并扫描脚本命令反查接取与交付，按地图动态聚合世界剧情组并关联 `campaign.itemDropRules`，按真实游玩时间线排序事件，生成三段地点、剧情卡片、缺口与统计。
- `weather.html`、`weather.css`：天气效果工作台的页面骨架与两栏预览布局。
- `weather-model.ts`：纯数据层，定义工作台效果清单与确定性摆放，并复用 `src/domain/weather-precipitation.ts` 的参数与粒子计划，不依赖 DOM 或 Phaser。
- `weather-preview.ts`：Phaser 预览层，直接复用 `src/rendering/weather-textures.ts` 与 `src/rendering/weather-precipitation.ts` 渲染六种环境贴图效果与雨雪降水。
- `weather-main.ts`：DOM 控件、基于 `world.json` 与 `resolveMapClimate` 的地图背景按需加载及 Phaser 场景装配。

## 红线与不变量

- **内容驱动、无硬编码项目特例**：三个工作台只读 `public/content/`，不写回内容，也不硬编码特定职业 ID、武器 ID、地图 ID、任务 ID 或世界事件分组；切换任意 Starter Pack 或新游戏内容包均直接生效。
- **异步版本校验**：切换职业、动作、装备、武器图标或背景地图的异步加载在安装前必须核对当前请求版本号，防止过期请求覆盖画面。
- **纯模型与视图分离**：`model.ts`、`quest-model.ts`、`quest-format.ts`、`quest-script.ts`、`weather-model.ts` 不依赖 DOM 或 Phaser，可直接被 Node 单测导入验证。
- **单一数据源渲染**：角色换装与动作复用 `src/domain/wardrobe.ts`，天气环境与雨雪降水直接复用 `src/domain/weather*.ts`、`src/rendering/weather-textures.ts` 与 `src/rendering/weather-precipitation.ts`，保证工作台调参画面与游戏内一致。
- **语义推导与零内部 ID 泄露**：任务剧情工作台的所有任务名、人物名、地图名、物品名、战斗遭遇、剧情标记、近身交互与世界命令均由内容图谱自动推导为可读中文，避免将内部 ID 直接暴露给审稿视角。

## 关联 Wiki 与验证

- 关联概念页与技能：[剧情与任务](../../docs/story-and-quests.md)、[音频与资产管线](../../docs/audio-and-assets.md)、[角色动画与特效工坊技能](../../.agents/skills/character-animation-craft/SKILL.md)。
- 验证：`npx tsc --noEmit -p tools/warrior-viewer/tsconfig.json`；`npm run lint:code`。
