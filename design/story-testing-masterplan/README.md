# 剧情与任务自动化测试总控说明书（评审修订版）

本目录保存两份施工图、多视角评审结论、评审修订记录与执行报告。计划在落地前经过 6 个只读评审会话核对仓库事实，修订记录见 [03-review-findings.md](03-review-findings.md)，实际落地内容、实测数据与问题台账见 [04-execution-report.md](04-execution-report.md)。

## 两份方案解决的问题

1. **旧测试为什么会假绿**
   部分旧测试驱动会强制开放任务、直接改任务进度、凭空放置说话人或瞬移跳过路障。门禁也存在漏跑，例如 `audit:story:full` 当前没有串上 `audit:story:fast`，`test-affected` 漏识别若干间接读取 `public/content` 的测试。这些做法让测试通过，却无法证明玩家能按正常流程走到任务。

2. **方案一：先修测试底座与门禁**
   [01-test-gate-remediation-plan.md](01-test-gate-remediation-plan.md) 收敛可见实体投影与交互分流的唯一实现，迁移并删除造假任务段驱动，清理生产类原型篡改和测试目录的禁用写法，补齐内容桶静态分析、Git 钩子和生成器幂等门禁。

3. **方案二：建立可复现自动通关测试**
   [02-automated-story-playthrough-plan.md](02-automated-story-playthrough-plan.md) 基于真实 `Session`、`StoryDirector`、`StoryRuntime`、`GameUI`、剧情演出逻辑、遭遇战与寻路规则，构建确定性的无头自动玩家。它使用玩家可达动作推进任务，按 4 条结局路线、抉择分叉、重复任务、跨章重置、7 职业和存档检查点运行，并把检出的问题记入故障台账，按根因修复。

## 旧测试清理与迁移

旧的主线剧情、演出和负面集成测试的后续处理见 [05-legacy-story-test-migration-plan.md](05-legacy-story-test-migration-plan.md)：先删除重复和只锁静态数据的旧断言，再只为保留下来的独特行为生成合法存档并改用真实玩家动作，最后把强制接口调用清到只剩 API 契约测试。

## 明确的验收边界

- 自动化测试覆盖可以证明的部分：任务能否自然接取、推进和交付，事件与遭遇战能否触发，地图连通与交互优先级，舞台演员显隐与走位，跳过等价性，存读档恢复，DOM 面板点击链，资源目录完整性。
- 自动化测试不启动浏览器，不验证真实 WebGL 像素观感、CSS 布局精度、音频听感和真机触屏手势。这些项目由用户在浏览器或真机验收。里程碑存档用于 10 秒进入现场。
- 团灭按内容契约区分：存在败退重试链的遭遇（例如 `event-quest-11-ambush-retry`、`event-seq-11-retry`）走正式 `lost` 结算并保留败退进度；普通非重试遭遇仍回到战前检查点重新挑战，不把战前事件永久标记完成。详见 [04-execution-report.md](04-execution-report.md) 与当前 `WorldScene.handleCombatDefeat`。

## 执行顺序

先完成方案一，再执行方案二。两份方案按阶段独立提交，每阶段结束运行对应验证命令。改 `public/content/campaign.json`、续篇生成器或对白包时只允许一个写者，并在修完后运行 `node tools/integrate-sequel.ts --check`、`node tools/apply-quest-dialogues.ts --check`、`node tools/generate-story-changes-baseline.ts --check`。

## 一键验收命令

```bash
npm run test:affected
npm run lint:code
npm run typecheck
npm run typecheck:tools
npm run audit:story:fast
npm run audit:story:full
npm run lint:wiki
```

带 `// @playthrough-sim` 标记的模拟真实游玩测试（`campaign-playthrough`、`story-full-playthrough`、`playthrough-oracle`、`story-oracle-calibration`、`story-ui-dom-playthrough`、`playthrough-save-persistence`）默认不运行；只有用户明确要求时才执行 `npm run test:story-playthrough`、`npm run story:playthrough` 或 `npm run audit:story:matrix`。

自动通关命令见 `node tools/run-story-playthrough.ts --help`：`main`、`true`、`dark`、`winter`、`bittersweet` 路线、`--matrix-classes`、`--complete-side-quests`、`--forks`、`--cover-all-events`/`--max-cover-events`、`--from-save`、`--until-quest`、`--export-milestones` 与 `--merge-report`（合并多份报告 `executedIds`）。`npm run audit:story:matrix` 是全职业、全路线、支线收尾与选择分叉的夜间/发布前总验，耗时较长，不进 pre-commit；故障台账与复现命令写入 `.diagnostics/playthrough/`。
