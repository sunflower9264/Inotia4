---
type: governance
title: 长期补丁管理、Phaser 4.3.0 引擎坑与 Bug Done 清单
updated: 2026-12-25
sources:
  - tools/patch-phaser.ts
  - tools/validate-content.ts
  - src/domain/save-game.ts
  - src/domain/session.ts
  - src/application/save-storage.ts
  - src/application/frame-pacing.ts
  - src/application/game-timing.ts
  - src/application/game-audio.ts
  - src/application/browser-lifecycle.ts
  - src/ui/dom/dom-ui.ts
  - public/content/campaign.json
  - tests/phaser-framebuffer.test.ts
  - tests/waiting-encounter-settlement.test.ts
  - tests/save-storage-idb.test.ts
  - tests/movement-world.test.ts
related:
  - architecture.md
  - ui-and-rendering.md
  - save-and-cloud.md
  - audio-and-assets.md
  - android-and-update.md
---

# 长期补丁管理、Phaser 4.3.0 引擎坑与 Bug Done 清单

本文件记录 **Active / 待处理长期补丁**、**Phaser 4.3.0 已知引擎坑速查** 与日常缺陷处置规矩。补丁达到退役条件时，在同一提交内一并删除修补代码、专项测试与本表对应条目；Git 提交历史即为归档记录，仓库内不保留“已废弃”墓碑。

## 1. 补丁分类与准入规矩

| 类型 | 典型例子 | 必须做到 | 退役结束条件 |
|---|---|---|---|
| **运行时 / 上游补丁** | `tools/patch-phaser.ts`、引擎 API 绕过 | 锁定上游包版本、记录上游 PR 或源码位置、幂等应用或严格核验、专项单测、登记本表 | 上游发版包含修复并完成引擎升级后 |
| **存档修补** | 已上线当前格式的已知坏状态 | 只检测并修当前格式的已知坏状态；最小动作、幂等、写单条 `save-repaired-*` 诊断、复现 fixture；不靠版本迁移处理 | 兼容窗口结束且线上不再出现该诊断后 |
| **内容 / 数据待核项** | 剧情走位坐标、掉落表偏差 | 直接修正 `public/content/`，跑 `validate:content` 与剧情回归；禁止用运行时代码兜底掩盖内容错误 | 根因内容核对修正后 |
| **普通 Bug** | 日常功能与交互修复 | 一问题一提交；先复现/写失败用例；修根因；清死代码与临时日志 | 修复提交合入即结束（不进本表） |

## 2. Active / 待处理补丁台账

| ID | 类型 | 作用范围 | 落地位置 | 根因 / 上游参考 | 应用与自动化验证 | 退役条件 | 状态 | 最近复核 |
|---|---|---|---|---|---|---|---|---|
| **P-001** | 运行时/上游 | Phaser 4.3.0 帧缓冲构造失败显存清理 | `tools/patch-phaser.ts` | `WebGLFramebufferWrapper` 构造函数在 `createResource()` 检查 `FRAMEBUFFER_COMPLETE` 失败抛错时未调用 `this.destroy()`，导致已创建的颜色纹理与帧缓冲绑定泄漏 | `postinstall` / `predev` / `prebuild` 自动幂等执行（`try/catch` 调 `this.destroy()` 后重抛）；`tests/phaser-framebuffer.test.ts`；升级 Phaser 时先核对锚点 | 升级至修复 `WebGLFramebufferWrapper` 构造失败清理的 Phaser 版本后 | active | 2026-12-25 |
| **P-003** | 运行时/上游 | Phaser 4.3.0 `ImageFile.onProcess` 上传 WebGL 前调用 `HTMLImageElement.decode()` 后台异步解码 | `tools/patch-phaser.ts` | iOS WebKit 在 `img.onload` 时仅解析头部未解压像素，`addToCache` 调 `gl.texImage2D` 迫使主线程同步解压 PNG / `2048×2048` 无损 WebP 图集导致跑图与预载掉帧 | `postinstall` / `predev` / `prebuild` 自动幂等执行（`decode()` 落定后再 `revokeObjectURL` 与 `onProcessComplete`）；`tests/phaser-framebuffer.test.ts` | 升级至原生支持 `img.decode()` 或 `createImageBitmap` 预解码的 Phaser 版本后 | active | 2026-12-25 |
| **C-001** | 内容/数据 | `event-145` / `event-341` / `event-342` 固定走位落点待核 | `public/content/campaign.json` | 目标格受阻时演出已按实际地图就近可站点落位，但剧本原始预期站位仍待人工核对 | `npm run validate:content`、`tests/movement-world.test.ts` 及剧情测试 | 三处剧本坐标核对修正后 | active | 2026-11-17 |
| **S-001** | 存档修补 | 读档结清已被后续战斗剧情接管的残留 `waiting` 遭遇 | `src/domain/save-game.ts`、`src/domain/session.ts` | 旧版 `waitEncounter` 在血量阈值/击败战斗事件或击杀切图后未结清，导致 `hasWaitingStoryRun` 常真 | `restoreSaveGame` 幂等调 `repairSupersededWaitingEncounters` 并记 `save-repaired-waiting-encounters`；`tests/waiting-encounter-settlement.test.ts` | 兼容窗口结束、线上不再出现该诊断后删除读档修补入口（保留运行时实时结清） | active | 2026-11-28 |
| **S-002** | 存档修补 | 启动时将 `localStorage` 旧键 `inotia4.story.v1.*` 搬迁至 `IndexedDB` 并清理 | `src/application/save-storage.ts` | 旧版将 11 个存档槽存于 `localStorage` 触顶浏览器 5 MiB 配额 | `saves.ready()` 比较 `savedAt` 搬入 IndexedDB 后删旧键并记 `save-storage-migrated`；`tests/save-storage-idb.test.ts` | 兼容窗口结束、线上不再出现 `save-storage-migrated` 后删除搬迁分支 | active | 2026-11-28 |

## 3. Phaser 4.3.0 已知行为陷阱速查（开发避坑与升级复核）

以下并非需要改动引擎源码的缺陷，而是开发新渲染/音频/输入特性时极易踩中的 Phaser 4.3.0 行为边界；升级 Phaser 时一并复核：

| 现象 / 陷阱 | 规避方式 | 权威源码锚点 |
|---|---|---|
| 图集帧名缺失时不抛错，**静默退回该页第一帧**显示成错图 | 内容构建与校验逐帧核对图集帧存在性，禁止跳过校验自拼帧名 | `tools/validate-content.ts` |
| 屏幕刷新率与 `fps.limit` 相等时，单帧 rAF 抖动略小于 `1000 / limit` 仍会跳过该次回调并出现节奏跳帧（即使 4.3.0 已用 `_limitDelta %= _limitRate` 保留相位） | 60 档仅在 `refreshHz >= 72 Hz` 高刷屏上传 `60`，其余传 `90`；30 档在 `refreshHz - chosen <= 2 Hz` 时交由 vsync（`0`），并由 `installFrameLimitClock` 限幅失焦/卡顿帧差 | `src/application/frame-pacing.ts`、`src/application/game-timing.ts` |
| 移动端弹出系统软键盘触发窗口 `blur` 误停声音；iOS 上 Phaser 默认 `VISIBLE` 监听（`onGameVisible`）未捕获 `suspend`/`resume` 异步拒绝 | 关闭 WebAudio `sound.pauseOnBlur`、聚焦输入框时拦截 `onblur`，统一由 `visibilitychange` + 带 `catch` 的 `resetAudioContext` 恢复 | `src/application/browser-lifecycle.ts`、`src/application/game-audio.ts` |
| Phaser 在 `window` 捕获画布外 `mousedown`/`touchstart`，点击 DOM HUD 间隙会穿透到背后地图 | `#ui-hud` 与技能轮盘透明挡板拦截冒泡，禁止裸放无拦截控件区 | `src/ui/dom/dom-ui.ts` |
| Phaser 声音 `stop` 回调中再次调用 `destroy()` 会重入异常（`BaseSound.destroy` 先发 `stop` 后置 `pendingRemove`） | 声音实例仅在自然播完路径调用 `destroy()`，禁止在 `stop` 监听中销毁 | `src/application/game-audio.ts` |

## 4. 上线后存档修补 7 条标准

1. **只命中已知坏状态**：精确写出任务、事件、遭遇、死亡记录与地图访问组合条件，健康存档与正常通关档零改动。
2. **最小修复动作**：优先清除过期的永久死亡/挂起遭遇让事件可重新触发；仅在击杀已确认且不会重复发奖时才补结算。
3. **严格幂等**：反复存读同一份档不重复发奖、不污染其他字段。
4. **可观测诊断**：每次触发只记一条精简 `save-repaired-...` 诊断，不附全量存档正文。
5. **复现 Fixture**：在测试中先复现坏档卡死，再断言修补后可正常推进且健康档不受影响。
6. **格式号边界**：同结构值级修补留在当前 `SAVE_FORMAT`；结构或存档引用标识变更按 [本地存档与云存档](save-and-cloud.md) 升格式号，旧版本存档不再读取。
7. **到期彻底清理**：兼容窗口结束后整块删除修补分支、测试、诊断与本表行。

## 5. 普通 Bug 的 Done 清单

1. **先复现**：写出失败单测或拿到明确可复现的诊断轨迹。
2. **修根因**：不复制第二套旧实现，不为“以防万一”留无条件兜底分支。
3. **当场打扫干净**：同一提交内删掉临时日志、死代码、注释块与未用导入，不留“已废弃 / 不要用 XXX”墓碑注释。
4. **确需兼容或兜底时**：明确命名、补单测并登记入本表第 2 节及退役条件；否则不进主干。
5. **知识同步**：若改动了模块职责、跨文件契约、命令或内容规则，同步编译进对应 [Wiki 概念页](index.md) / 局部 `AGENTS.md`（需要面向玩家说明时更新 `public/content/changelog.json`），并运行 `npm run lint:wiki`。
6. **最小充分验证**：运行 `npm run typecheck` + 相关单测；涉及内容或素材引用额外跑 `npm run validate:content` / `npm run audit:assets`。
7. **严守验收边界**：不自行启动浏览器自动化，未获指令不主动执行部署或打 APK。
