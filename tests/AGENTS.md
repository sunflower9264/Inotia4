# tests

平铺单元测试、任务定义静态契约、段场景与独立构建烟雾验收。

## 文件与前缀索引

- `tests/*.test.ts`：全部测试入口平铺在根目录，按子系统前缀检索：
  - 架构与文档：`domain-dag-and-session-collaborators`、`composition-services`、`session-*`、`wiki-lint`。
  - 剧情与任务：`quest-definition-contract`、`quest-segment-save`（任务定义契约与任务段存档回归）、`quest-mechanisms`、`story-*`、`campaign-playthrough`、`playthrough-oracle`、`playthrough-save-persistence`、`quest-*`、`interaction`、`world-interaction`。
  - 自动通关与玩家路径（带 `// @playthrough-sim` 标记的默认不运行，只在用户明确要求时跑）：`story-full-playthrough`、`campaign-playthrough`、`story-ui-dom-playthrough`、`playthrough-save-persistence`、`playthrough-oracle`；`story-oracle-calibration` 已拆出纯校准与独立台账测试，默认执行，真实宿主适配器用例在 `playthrough-oracle` 中随模拟测试运行。
  - 战斗、AI 与职业：`combat-*`、`skill-*`、`action-*`、`buff-*`、`enemy-*`、`party-*`、`mercenary-*`、`spear-class-integration`。
  - 物品与经济：`bag*`、`inventory`、`drops*`、`loot-*`、`reserved-*`、`story-equipment`、`shop*`、`crafting`、`material-gifts`、`lamp-merchant`。
  - 界面、渲染与图集：`dom-*`、`story-menu-interactions`、`world-hud`、`wardrobe`、`texture-lifecycle`、`*-atlas`、`phaser-framebuffer`、`warrior-viewer`。
  - 存档、云端、更新与调试：`save-game`、`saved-game*`、`save-storage-idb`、`cloud-save*`、`endpoints`、`serve-built`、`update-manifest`、`gm-*`。
- `standalone.mjs`（`npm run test:standalone` 独立安装与生产构建验收）与 `content-build-smoke.mjs`（`npm run test:content-build` 编译产物战斗/剧情烟雾测试）。
- `helpers/`、`support/`：共用测试驱动、替身、内容索引、自动通关宿主/规划器/断言器与 DOM 夹具（非测试入口）。
- `fixtures/`：`map-prop-baseline.json`、`story-actor-ledger.json` 与 `challenge-terrain-collision.json` 台账基线（变更时须显式更新并说明原因）。`story-actor-ledger.json` 记录 `campaign.json`、`world.json` 与全部地图文件的 `sourceHash`，源内容变化后用 `node tools/audit-story-actors.ts --update` 显式刷新；`ambiguous`、`multipleSelectors` 与重复摆放 ID 是测试硬断言，不随基线更新。`fixtures/story-saves/` 是续篇测试读取的合法存档夹具与 `manifest.json`，由 `node tools/generate-sequel-story-saves.ts` 用真实自动通关和分支续跑生成；默认续篇进度存档走完第二章兽人支线 #S33–#S38，同时保留显式跳过该支线的 `orcBranch: 'skipped'` 两套进度档，并保存真实分支跑到 #S69 的结局前置存档；`SAVE_FORMAT` 递增或主线/早中期抉择变化后运行 `node tools/generate-sequel-story-saves.ts --check` 与重新生成，测试不得用 `Session.accept`/`Session.complete` 伪造接取或交付。

## 红线与不变量

- **平铺入口与可擦除语法**：`tools/test.ts` 只接受 `tests/*.test.ts` 文件参数（不带参数打印用法退出）。Node 直接剥离类型运行 `.ts`；平铺与可擦除语法由 `tools/lint-code.ts` 强制。
- **行为契约与替身同步**：断言面向外部可观察行为与状态边界，不绑死私有实现；生产共享接口新增/修改方法时同步补齐测试替身；`tools/lint-code.ts` 禁止 `tests/**` 对生产原型的赋值、删除、mock 与 `Reflect`/`Object` 写入，也禁止显式 `any`、空 `catch`、`@ts-*` 抑制、内联 `import(...)` 类型和浏览器自动化。
- **自然推进与棘轮**：共享剧情测试驱动不得用 `kind:'place'` 造假说话人；`forceAvailable`、`forceProgress`、`installTrustedState` 只允许留在 `tools/lint-code-ratchet.json` 冻结的 QuestBook API 契约单测（当前 3 个文件、17 次），`tests/support/**`、`tests/helpers/**` 与所有剧情场景测试配额为 0，只降不升。`tools/lint-code.ts` 的 `no-fake-story-state` 对使用 `createStoryTestRuntime`、`PlaythroughHarness`、`playthrough` 助手等场景驱动器的测试禁止 `Session.accept`/`complete`、`adoptRuntime`、`applyStoryCommands`、`recordQuestFact`、`director.notify`、`Session.mark` 与直接改背包/`runtimeState`；使用场景驱动器的纯 API/规则测试若必须直接构造状态，必须在 `STORY_RULE_TEST_ALLOWLIST` 逐条登记理由，按前缀批量放行不允许。未使用场景驱动器的规则/界面单测必须在测试名和断言上明确是规则或界面测试，不冒充剧情自然推进。测试不得使用 `test.skip`/`only`/`todo` 或 `{ skip: true }` 隐藏用例。自动通关只调用玩家可观察动作原语，不写 Session 或跳过真实规则。
- **验收纪律**：全量 `npm run test:all` 仅在用户明确要求时执行；自动化测试严禁自行启动浏览器或 headless Chrome。
- **防造假工作流**：写或改剧情、任务、任务存档或自动通关测试前，先读 [剧情测试防造假技能](../.agents/skills/story-testing-integrity/SKILL.md)；新增失败类型时把约束落到 `tools/lint-code.ts`、oracle 校准或门禁测试。
- **任务段存档与自动通关**：任务定义静态契约进入 `audit:story:fast`；`audit:story:full` 依次跑静态契约、`npm run test:quest-scenarios` 与其余非模拟回归。带 `// @playthrough-sim` 标记的模拟真实游玩测试由 `test:all` 与 `test:affected` 自动过滤跳过，显式点名带标记文件会被拒绝并提示加 `--allow-playthrough-sim`；`audit:story:full` 与 `release:story` 不包含它们。只有用户明确要求时才用 `npm run test:story-playthrough`（或显式传 `--allow-playthrough-sim`）运行。

## 关联 Wiki 与验证

- 关联概念页：[知识库总目录](../docs/index.md)、[剧情与任务](../docs/story-and-quests.md)、[战斗与 AI](../docs/combat-and-ai.md)。
- 验证：`npm test -- tests/combat.test.ts`；`npm run audit:story`；`npm run test:quest-contract` / `npm run test:quest-scenarios`（任务定义契约与任务段存档）；`npm run test:story-playthrough`（仅用户明确要求时）；`npm run story:playthrough -- --route main --until-quest quest-453`（仅用户明确要求时）；`npm run test:content-build`；`npm run lint:wiki`。
