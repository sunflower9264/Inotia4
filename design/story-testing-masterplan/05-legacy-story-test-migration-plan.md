# 旧剧情测试清理与迁移方案

> 状态：待执行。目标不是把所有旧测试硬改成合法存档，而是先删除重复、过时、只锁静态数据的部分，再只为剩余的独立行为补合法存档和真实动作。

## 要解决的问题

续篇和自动通关测试已经停止用 `Session.accept`、`Session.complete`、`script-complete`、直接写旗标/物品/进度来伪造剧情。剩下的旧测试分成两类：

1. 旧的主线剧情、演出、负面集成测试仍用直接接口或调试入口准备状态。涉及文件包括：
   - `tests/main-quest-overhaul-{phase1,phase2,phase3,phase4,side,memory,endgame}.test.ts`
   - `tests/main-story-presentation-batch{1,2,3}.test.ts`
   - `tests/off-journal-runtime-e2e.test.ts`
   - `tests/quest-segment-save.test.ts`
   - `tests/quest-ready-map-gate.test.ts`
   - `tests/story-negative-matrix.test.ts`
   - `tests/story-menu-interactions.test.ts`
   - `tests/story-encounter-defeat-lost.test.ts`
2. `tools/lint-code-ratchet.json` 还冻结着 20 个文件、共 100 次 `forceAvailable`/`forceProgress`/`installTrustedState` 调用。

单纯把这些测试逐行搬到存档上没有必要。很多旧断言只是在重复锁内容表里的目标数量、地图、奖励、台词或已经由自动通关覆盖的标准流程；这类测试应该先删掉或并入内容契约校验，剩下的独特行为才值得生成合法存档来跑。

## 方案选择

比较过三种做法：

- **全部逐个迁到合法存档**：能把接口调用清零，但要为大量重复的标准流程生成存档，维护成本高，旧测试的重复断言也继续存在。
- **全部删除旧测试**：最省事，但失败重打、特殊捕获、目标顺序、负面内容校验、UI 点击等独特回归会丢。
- **先删重复与静态锁值，再做合法存档迁移（采用）**：先按“保留/合并/删除/迁移”四类逐条审每个旧测试；有替代覆盖的直接删除或并进契约快照，只有真正独立的行为才建合法存档并用真实玩家动作验证。

## 测试分类

执行前把 `tests/*.test.ts` 分成四类，分类结果写入 `tests/AGENTS.md` 和本方案执行记录：

| 类别 | 含义 | 是否允许直接调接口 |
|---|---|---|
| API/规则单测 | 测试 `Session`、`QuestBook`、导演、战斗、背包等单个 API 或规则语义，内容多为合成小世界 | 允许，因为接口本身就是被测对象 |
| 内容负面/静态契约 | 故意篡改内存中的内容声明，验证校验器拒绝非法内容；或只锁内容字段 | 允许最小构造，不能冒充真实剧情路线 |
| 剧情场景测试 | 用真实 `campaign.json` 验证接取、推进、演出、交付、失败重打、读档等剧情行为 | 不允许直接改任务/旗标/物品/进度，必须合法存档 + 真实动作 |
| UI/DOM 测试 | 用真实 UI/DOM 事件验证菜单、弹窗、背包、任务面板 | 剧情前置必须是合法存档；只允许非剧情的界面夹具操作 |

`tools/lint-code.ts` 的门禁按这个分类收口：所有导入官方内容并走 `createStoryTestRuntime`/`playthrough` 的测试默认禁止直接剧情状态接口，只对明确列出的 API/规则测试放行，每个放行项写明“被测对象就是该接口”。

## 删除优先原则

对每个旧测试文件先做逐条清单，不能整文件盲删。每条测试只按下面顺序判断：

1. **已经由契约快照、内容校验器或 lint 覆盖的静态断言** → 删除；需要补锁的字段并入 `tools/audit-story-contract.ts` 快照或 `tools/validate-content.ts`，不留在零散测试里。
2. **和其他测试重复的标准流程**（普通战斗、普通交付、普通结局、普通任务链完成，且自动通关/覆盖台账已经覆盖同一任务、事件和遭遇）→ 删除，并在清单里写出替代它的测试或覆盖项。
3. **只验证某条剧情状态机/规则、用合成内容就能测的** → 改为合成小世界规则测试，使用接口构造状态是允许的；不要为了测规则去跑真实主线。
4. **验证真实内容上独特行为的**（失败重打、捕获阈值、多目标顺序、原生怪屏蔽、目标转换、循环重置、唯一演出、读档边界、跨图门禁等）→ 保留并迁移到合法存档 + 真实动作。
5. **专门测试 `forceAvailable`/`forceProgress`/`installTrustedState` API 契约的** → 留在 API 单测，不迁移。

重点排查的删除/合并候选：

- `main-quest-overhaul-{phase1,phase2,phase3,phase4,side,memory,endgame}` 中的静态字段断言（目标数量、地图、奖励、台词存在性、任务顺序）：这些多数可由内容契约快照或自动通关覆盖替代，先删或并入契约。
- `main-quest-overhaul-side` 中按任务参数化的普通单遭遇/交付 E2E：标准流程与完整自动通关重叠，只保留特殊捕获、特殊掉落、重打和任务链断点的代表用例，重复部分删除。
- `main-quest-overhaul-{phase3,phase4}` 中重复的“一个任务、一场遭遇、一次交付”模板：合并成少量表驱动用例，只为真正有差异的机制保留单独断言。
- `main-story-presentation-batch{1,2,3}` 中重复的“对白文本存在、奖励数值、重复交付不重复发奖”：文本/奖励结构放契约快照，重复交付和读档边界合并到一个共享断言，只有独特演出分支保留。
- `quest-ready-map-gate`、`story-negative-matrix` 中纯门禁/负面契约部分归入规则或内容负面测试；真实剧情接取流程部分若已被其他测试覆盖就删除。
- 保留 `story-menu-interactions` 的 UI 覆盖，只改它准备任务前置的方式；不要删 4519 行里真实的面板行为测试。

删除的硬要求：每条被删测试都要在迁移清单里登记“删了什么、为什么不影响覆盖、由谁替代”；没有替代证据的不能删。

## 合法存档与真实动作底座

复用现有续篇存档基础设施，不另造一套：

- **扩展生成器**：把 `tools/generate-sequel-story-saves.ts` 的存档捕获能力抽成共享库，供新的主线场景生成器使用。生成器只从新局调用真实 `CampaignPlaythroughPlanner`/`PlaythroughHarness` 和真实选择、战斗、交互、掉落推进；不写状态、不改 flag、不调 `Session.accept`。
- **声明式存档请求**：迁移下来的场景测试登记需要的保存点，例如“某任务 active 且持有合法金币”“某任务 ready 且持有真实获得的交付物”“某早期选择后解锁的状态”。每条请求写明：存档 id、来源路线/选择配置、校验条件（任务状态、目标进度、物品、标记、地图）；生成器找不到该自然状态时必须失败，不能退化成手改状态。
- **数据格式**：沿用生产 `SaveGame` + gzip + `manifest.json`（`SAVE_FORMAT`、来源、选择配置、场景说明、文件大小、sha256）。加载器校验版本、哈希和场景契约；`--check` 一次校验所有夹具，`--only` 支持局部重建，CI 不重新跑长路线。
- **场景驱动**：新增共享辅助（例如 `withStoryScene(saveId, fn)`）加载合法存档，再只通过真实交互、区域/近身触发、选择、遭遇战、掉落拾取、交付 NPC 和存读档推进；不提供直接接任务、完成任务、发物品、写标记的捷径。现有的真实动作辅助可复用：真实交付摆放交互、真实遭遇战结算、真实选择队列、真实事件触发；唯一新增的是从合法存档打开测试会话。
- **规模控制**：只为迁移后保留的独特场景建存档，先删后建，避免为重复测试生成几十份无意义存档。夹具目录设总量预算（例如不超过 8 MB），生成器全量重建不进提交钩子，只要求 `--check` 校验和局部按需重建。

## 分批落地

| PR | 内容 | 依赖 | 修改范围 |
|---|---|---|---|
| PR-1 | 旧测试逐条分类清单与删除/合并；把重复静态断言并入契约快照或直接删除；保留项登记迁移需求 | 无 | `tests/*.test.ts`、`tools/audit-story-contract.ts`、快照文件、本方案/说明文档 |
| PR-2 | 共享主线合法存档生成库、加载器与场景辅助；用 `quest-segment-save.test.ts`、`story-encounter-defeat-lost.test.ts`、`off-journal-runtime-e2e.test.ts` 做试点迁移 | PR-1 | `tools/generate-*saves.ts`、`tests/support/*`、`tests/fixtures/story-saves/`、3 个小测试文件 |
| PR-3 | 迁移 `main-quest-overhaul-phase1` 到 `phase4` 中保留下来的独特场景；其余已判定重复的测试已删除 | PR-1, PR-2 | 对应 4 个测试文件、生成器请求清单、夹具 |
| PR-4 | 迁移 `main-quest-overhaul-side`、`main-quest-overhaul-memory`、`main-quest-overhaul-endgame` 中保留下来的独特场景；普通标准流程删除或表驱动化 | PR-1, PR-2 | 对应 3 个测试文件、生成器请求清单、夹具 |
| PR-5 | 迁移 `main-story-presentation-batch1` 到 `batch3` 的独特演出；修掉 `story-menu-interactions` 的 3 处前置接取；处理 `quest-ready-map-gate` 等剩余真实内容测试 | PR-1, PR-2 | 对应测试文件、夹具、必要的 UI 夹具加载辅助 |
| PR-6 | 门禁收口：默认禁止剧情场景测试直接状态接口、只放行 API/规则测试；把 `lint-code-ratchet.json` 从 20 文件/100 次缩到只保留测试 QuestBook 强制接口语义的 API 单测（目标 3–4 个文件、约 17–18 次）；更新 `tests/AGENTS.md`、`tests/support/AGENTS.md`、防造假技能、执行报告与日志 | PR-2 至 PR-5 | `tools/lint-code.ts`、`lint-code-ratchet.json`、相关文档与门禁校准 |

依赖关系：PR-1 必须先做，避免给最终会删掉的测试生成存档；PR-3、PR-4、PR-5 在 PR-2 后可以并行改代码，但夹具生成和写入按 PR-3 → PR-4 → PR-5 顺序合入，避免二进制夹具和清单冲突。改动交互/门禁的 PR-2、PR-5、PR-6 需要人工审阅后合入。

## 每个 PR 的验证

- **单元验证**：目标测试文件、`node tools/test.ts tests/lint-code-test-rules.test.ts tests/code-lint.test.ts`、`npm run typecheck`、`npm run typecheck:tools`、`npm run lint:code`、`npm run lint:wiki`。
- **实时路径**：迁移后的测试必须驱动真实 `Session`/`Director`/遭遇战/交互/存档接口；生成器用 `--check` 校验夹具；PR-6 用 lint 负向样本证明直接 `Session.accept`、`forceAvailable`、`script-complete`、`applyStoryCommands` 在剧情场景测试里会失败，API 规则测试不会被误伤。
- **性能/体积**：记录迁移前后目标测试耗时和夹具目录大小；测试套件总耗时不得比迁移前上升超过 20%，新增夹具总大小不超过 8 MB，加载一份夹具（含 gzip 解压和版本校验）目标低于 20 ms 且按进程缓存。全量生成器只在离线手动运行，不进入提交钩子。
- **覆盖不倒退**：PR-1 删除清单逐条有替代；PR-2 至 PR-5 删除的临时辅助函数与旧断言不能把覆盖带走；PR-6 跑受影响测试、`audit:story:fast`，如涉及内容契约跑 `story:contract`/`story:generators-check`。带 `@playthrough-sim` 的长线测试只有用户明确要求时才跑。

## 不会在本方案内处理的部分

- 纯 API/规则单测仍直接调用 `accept`/`complete`/`force*` 来测试接口本身；它们不是剧情自然性证明，也不会被伪装成剧情覆盖。
- UI 测试中非剧情状态准备（例如直接设置金钱展示、装备面板夹具）是否保留按逐条审阅决定；只要求剧情接取和剧情前置走合法存档。
- 真实画面、音频、触屏、逐帧走位和物理体仍由人工或专项测试负责，无头剧情测试不会补假观测。
- 完整 `@playthrough-sim` 长线自动通关仍只在用户明确要求时运行。
