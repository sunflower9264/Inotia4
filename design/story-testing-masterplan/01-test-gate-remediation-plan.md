# 方案一：测试底座收口、存量清理与门禁加固（评审修订版）

状态：已执行（历史施工图，最终落地与验证以 [04-execution-report.md](04-execution-report.md) 和当前脚本为准）。本版已按 6 个只读评审会话修正事实、接口、规则范围与阶段顺序。

## 1. 目标与可证伪验收

1. `tests/support/quest-segment.ts` 已删除，`src/debug/story-headless-content.ts`、`src/debug/story-headless-parity.ts` 中不再处理已废弃的命令式摆放、敌怪位置和敌怪可用性分支；`tests/support/quest-e2e-indexes.ts` 中不再索引这些分支。
2. `src/domain/world-entity-visibility.ts` 导出 `projectVisibleMapEntities`，`src/domain/interaction.ts` 导出 `resolveWorldEntityInteraction` 与 `InteractionAction`。生产场景与测试驱动统一调用这两个函数，测试目录不再复制可见实体过滤或交互分流公式。
3. `tests/**/*.ts` 对生产类原型的写入和篡改清零，包括原型属性赋值、`t.mock.method(Class.prototype, ...)`、`Object.defineProperty`、`Object.setPrototypeOf`、`Reflect.set`、`Object.assign` 等写法；只读调用保留并登记在白名单中。
4. `tools/lint-code.ts` 对 `tests/**/*.ts` 启用禁用写法规则，清单里的存量违规已清零：显式 `any` 100 处 / 19 个文件，内联 `import(...)` 类型 13 处 / 9 个文件，原型篡改 18 个文件，空 `catch` 与 `@ts-*` 抑制清零。规则上线后全仓 lint-code 0 处违规。
5. `DEBUG_OVERRIDE_RATCHET` 按“文件 + 方法”冻结现有调用数，`tests/support/**` 与 `tests/helpers/**` 归零。删除 `quest-segment.ts` 并重构 `tests/support/sequel-test-helpers.ts` 后，最终基线为 20 个测试文件 100 次调用（记录在 `tools/lint-code-ratchet.json`），只减不增。
6. `package.json` 的 `audit:story:full` 是 `audit:story:fast` 的真超集。`tools/test-affected.ts` 能识别 `contentUrl(...)`、模板字符串、`path.join`、目录扫描等真实内容读取，接入生成器 `--check` 校验器（`story:generators-check` 共 4 个），并把 `.githooks/**` 与 `package.json` 映射到门禁测试。`tests/test-affected-gate.test.ts` 用独立扫描规则与夹具证明没有漏网。
7. `.githooks/pre-commit` 用 `git status --porcelain=v1 -z` 拦截所有暂存区与工作区同时有变更的已跟踪文件。`.githooks/pre-push` 逐个读取推送 ref，优先使用上游、`origin/main` 或本地 `main` 计算基线，无法确定时拒绝推送，不静默退回 `HEAD~1`。

## 2. 锁定的实现决策

### 2.1 可见实体与交互的单一实现

`projectVisibleMapEntities` 的输入必须覆盖三个现有调用方的差异：

```ts
export interface ProjectVisibleMapEntitiesInput {
	readonly session: WorldEntityVisibilityPort & {
		visible(entity: EntityPlacement): boolean;
		isActorVisible(mapId: string, entity: EntityPlacement): boolean;
		readonly storyWorld: {
			projectEntities(
				mapId: string,
				base: readonly EntityPlacement[],
				authored: readonly EntityPlacement[],
			): EntityPlacement[];
		};
	};
	readonly map: WorldMap;
	readonly campaign: Campaign;
	readonly actors: Readonly<Record<string, ActorDefinition>>;
	readonly authoredEntities?: readonly EntityPlacement[];
	readonly baseEntities?: readonly EntityPlacement[];
	readonly fadingEntityIds?: ReadonlySet<string>;
	readonly actorAppearance?: (actorId: string) => string;
}
```

- 默认从 `campaign.placements` 与 `map.entities` 取数据；调用方已有预解析列表时通过可选字段传入，保持 `scene-visit.ts`、`world-story-projection.ts`、`quest-e2e-navigation.ts`、`story-playthrough.ts` 的既有实体集合。
- 内部复用 `map-placement.ts` 的 `authoredPlacements`、`baseMapEntities` 或 `resolveMapActors`，不再各写一遍合并逻辑。
- 返回全部投影结果并保留 `visible` 字段；调用方自行按可见性过滤，`captureStoryScene` 继续为不可见实体生成 `visible:false` 记录。
- `tests/support/quest-e2e-navigation.ts` 的 `visCacheByMap` 缓存键补上 `session.chests.revision`、`session.legendaryWeapons.revision` 与相关宝箱淡出状态。

`resolveWorldEntityInteraction` 的最终语义如下，并用单元测试覆盖真值表：

```ts
export type InteractionAction =
	| { kind: 'chest' }
	| { kind: 'spring' }
	| { kind: 'crafting' }
	| { kind: 'soul-healer' }
	| { kind: 'legendary-sword' }
	| { kind: 'innkeeper' }
	| { kind: 'shop' }
	| { kind: 'story' };

export interface ResolveWorldEntityInteractionOptions {
	readonly mapId?: string;
	readonly hasShop: boolean;
	readonly canInteractObjective?: boolean;
}

export function resolveWorldEntityInteraction(
	session: Pick<Session, 'canInteract' | 'npcQuestSlot' | 'status' | 'hasNearEvent'>,
	entity: EntityPlacement,
	actor: ActorDefinition,
	options: ResolveWorldEntityInteractionOptions,
): InteractionAction;
```

- `npcQuestSlot`、`canInteract`、`hasNearEvent` 一律传入 `options.mapId` 与实体 `characterId`；同一套规则同时服务 `world-interactions.ts` 和 `story-test-runtime.ts`。
- `objective` 判定入口统一为 `session.canInteract(entity.objective ?? entity.actor, entity.id, entity.characterId)`，`takesQuestSlot` 同时计入就绪的 `available`、`ready` 任务槽与 `hasNearEvent`。
- 现有 `tests/interaction.test.ts`、`tests/world-interaction.test.ts`、`tests/near-event-interaction.test.ts` 的断言若与统一后的真值表不同，先确认哪边符合玩家行为，再改实现与测试，不保留双轨。

### 2.2 删除造假驱动与清理死分支

- 先迁移 `tests/quest-segment-save.test.ts` 与 `tests/main-story-presentation-batch3.test.ts` 的 4 个运行时用例到 `createStoryTestRuntime`，用自然前置事件推进到 `meet-portia` 与 `quest-184`。迁移时把旧的字符串弹窗断言改为 `PopupRecord` 断言，把 `h.lines` 改为 `log.dialogues`。确认 4 个用例不调用任何 debug override 后删除 `tests/support/quest-segment.ts`。
- 清理 `story-headless-content.ts`、`story-headless-parity.ts` 的 `collectCharacterPlacement`、`quest-npc-located-*`、`kind:'place'`、`enemy-location`、`enemy-availability` 分支，同时清理 `quest-e2e-indexes.ts` 中对应的索引字段。领域单测里合法构造 `StoryWorldCommand` 的用例不受影响。

### 2.3 测试目录规则与棘轮

在 `tools/lint-code.ts` 新增以下规则，并把 `tests/**/*.ts` 纳入注释与写法检查：

| 规则 | 作用域 | 拦截内容 | 允许的例外 |
|---|---|---|---|
| `no-explicit-any`、`no-empty-catch`、`no-ts-suppression`、`no-inline-import-type` | `tests/**/*.ts` | 显式 `any`、空 `catch`、`@ts-ignore` 等、内联 `import(...)` 类型 | 无 |
| `no-prototype-tampering` | `tests/**/*.ts` | 对任意 `.prototype` 的赋值、删除、`Object.defineProperty`、`Object.setPrototypeOf`、`Object.assign`、`Reflect.set`/`deleteProperty`/`defineProperty`，以及 `mock.method/getter/setter(X.prototype, ...)` | `tests/phaser-framebuffer.test.ts` 的只读调用、`Object.hasOwn`、`tests/browser-compat.test.ts` 中降级内置原型的受控测试（显式白名单并写明原因） |
| `no-browser-automation` | `tests/**/*.ts`、`tools/**/*.ts`、`tests/*.mjs` | 导入或执行 Playwright、Puppeteer、Selenium、WebDriver、Chrome、Chromium、Firefox 等 | 无 |
| `no-imperative-test-speaker-fabrication` | `tests/support/**/*.ts`、`tests/helpers/**/*.ts` | 出现 `kind: 'place'` 或调用伪造说话人的辅助函数 | 无 |
| `no-quest-debug-override-leak` | `tests/**/*.ts` | 用 AST 统计真实调用 `forceAvailable`、`forceProgress`、`installTrustedState` 的次数，与 `tools/lint-code-ratchet.json` 的“文件 + 方法”上限比对 | 基线内文件保留上限；`tests/support/**` 与 `tests/helpers/**` 上限为 0 |

防篡改约束：`tools/lint-code-ratchet.json` 只允许下降。`.githooks/pre-commit` 在基线文件有变更时用 `git show HEAD:tools/lint-code-ratchet.json` 比较总额与逐文件上限，增加即失败。规则测试 `tests/lint-code-test-rules.test.ts` 覆盖每条规则的正向放行和负向拦截夹具，包括 `mock.method`、元素访问赋值、`Object.assign`、`Reflect`、只读调用与 `Object.hasOwn`。

### 2.4 内容桶分析、校验器与钩子

- `tools/test-affected.ts` 用 TypeScript 词法加局部常量折叠识别 `contentUrl('campaign.json')`、`content(name)`、`path.join(ROOT, 'public', 'content', ...)`、模板字符串和读取整个内容目录的工具。临时目录测试（`content-build`、`asset-report`、`build-version`）不归入内容桶。
- `maps` 桶的跨文件依赖用显式表维护并写测试；只列真正读取 `maps/*.json` 的测试，不把只读 `campaign.json` 的 `story-contract` 等硬塞进来。
- 新增 `ValidatorId`：`audit:stage-maps` 在 `campaign.json`、`world.json`、`maps/**`、`src/application/story-performance-validation.ts` 或 `tools/audit-stage-maps.ts` 变更时运行。`story:generators-check` 在内容文件、`tools/sequel-integration/**`、`tools/quest-dialogue-packs/**`、`tools/integrate-sequel.ts`、`tools/apply-quest-dialogues.ts`、`tools/generate-story-changes-baseline.ts`、`tools/derive-quest-places.ts` 变更时依次运行生成器 `--check`。两个校验器都接入 `executePlan`，并有失败传播单测。
- 生成器校验同时加入 `audit:story:fast` 与 `release:story`，因为 `deploy.ts` 会以 `--skip-static` 调用 `test-affected`，不能依赖它拦截。
- `.githooks/**`、`package.json` 加入受影响映射，映射到门禁测试与 `lint:wiki`。
- `tests/test-affected-gate.test.ts` 用独立词法扫描和手写非仓库内容读取 allowlist 作对照，复用一份 `RepoGraph`，为每个桶调用一次 `analyzeAffected(root, ['public/content/...'], { mode: 'full', graph })`。正向夹具覆盖 helper、模板、`path.join`、目录扫描；负向夹具覆盖临时目录测试。测试还递归展开 `audit:story:full` 的嵌套 npm 脚本，断言它包含 `audit:story:fast` 的全部测试与校验器。
- `pre-commit` 用 `git status --porcelain=v1 -z` 解析两列，X、Y 都非空格且都不是 `?` 或 `!` 时拒绝提交并列出文件。`pre-push` 读取 stdin 的推送行：远端 oid 非全零时用它做基线；新分支取 `git merge-base main HEAD`；仍无结果且当前不在 `main` 时用 `main`；只有一个提交时用空树对比；全部失败时非零退出。钩子行为在临时 git 仓库测试中验证。

### 2.5 脚本调整

```json
"audit:story:fast": "npm run validate:content && npm run story:audit && npm run audit:stage-maps && npm run story:generators-check && node --test tests/quest-definition-contract.test.ts tests/quest-places.test.ts tests/story-ownership.test.ts tests/story-script-reachability.test.ts tests/story-actor-ledger.test.ts tests/story-cast-audit.test.ts tests/story-stage-action-audit.test.ts tests/story-contract.test.ts tests/story-quest-matrix.test.ts tests/story-negative-matrix.test.ts tests/story-playback-invariants.test.ts",
"audit:story:full": "npm run audit:story:fast && npm run test:quest-scenarios && node tools/test.ts tests/quest-mechanisms.test.ts tests/combat-defeat-ticket.test.ts tests/declarative-world-state.test.ts tests/world-entity-visibility.test.ts tests/encounter-actor-exclusivity.test.ts tests/off-journal-runtime-e2e.test.ts tests/sequel-early-hooks.test.ts tests/sequel-endings.test.ts tests/sequel-integration-e2e.test.ts"
```

## 3. 阶段与验证

1. **阶段 1：单一实现与驱动迁移**
   完成 2.1 与 2.2。验证：`npm run typecheck && npm test -- tests/world-entity-visibility.test.ts tests/interaction.test.ts tests/world-interaction.test.ts tests/near-event-interaction.test.ts tests/story-world-projection.test.ts tests/quest-segment-save.test.ts tests/main-story-presentation-batch3.test.ts tests/off-journal-runtime-e2e.test.ts tests/quest-mechanisms.test.ts && npm run test:affected`。单独提交。
2. **阶段 2：清理测试存量违规**
   清 19 个文件 100 处 `any`、9 个文件 13 处内联 `import(...)` 类型、18 个文件的原型篡改与 `sequel-test-helpers.ts` 的 3 处 debug override。验证：`npm run typecheck && npm test -- <全部被改文件>`。单独提交。
3. **阶段 3：上线测试 AST 规则**
   新增规则、基线文件、规则测试与基线只降不升检查。验证：`npm run lint:code && npm test -- tests/code-lint.test.ts tests/lint-code-test-rules.test.ts && npm run typecheck:tools`。单独提交。
4. **阶段 4：内容桶、校验器、钩子与脚本**
   完成 2.4 与 2.5 及门禁测试。验证：`npm run typecheck:tools && npm test -- tests/test-affected.test.ts tests/test-affected-gate.test.ts tests/test-runner.test.ts && npm run audit:story:fast && npm run audit:story:full`。单独提交。
5. **阶段 5：同步文档**
   更新 `docs/story-and-quests.md`、`docs/architecture.md`、`docs/index.md`、`docs/log.md`、`tests/AGENTS.md`、`tests/support/AGENTS.md`、`tools/AGENTS.md`、`src/debug/AGENTS.md`，补页面头部 `updated` 与 `sources`。验证：`npm run lint:wiki && npm run test:affected`。单独提交。
