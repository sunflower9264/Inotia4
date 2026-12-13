import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Campaign } from '../src/domain/campaign.ts';
import type { DialogueLine } from '../src/domain/content.ts';
import { storyExitTargets, type StoryScript } from '../src/domain/story-graph.ts';

const CAMPAIGN_PATH = fileURLToPath(new URL('../public/content/campaign.json', import.meta.url));

/** 按脚本节点图推进 fade 覆盖状态（`opacity > 0` 视为黑/白幕覆盖）。 */
export function computeScriptNodeFadeEntry(scriptId: string, script: StoryScript): Map<string, Set<boolean>> {
  const nodes = new Map(script.nodes.map(node => [node.id, node]));
  const inFaded = new Map<string, Set<boolean>>();
  const queue: { id: string; faded: boolean }[] = [{ id: script.entry, faded: false }];
  while (queue.length > 0) {
    const current = queue.shift()!;
    const seen = inFaded.get(current.id);
    if (seen?.has(current.faded)) continue;
    if (!seen) inFaded.set(current.id, new Set([current.faded]));
    else seen.add(current.faded);

    const node = nodes.get(current.id);
    if (!node) continue;
    let faded = current.faded;
    for (const action of node.presentation) {
      if (action.type === 'fade') faded = action.opacity > 0;
    }
    const nextFaded = node.exit.type === 'waitEncounter' ? false : faded;
    for (const target of storyExitTargets(node.exit)) {
      if (target.script === scriptId && nodes.has(target.node)) {
        queue.push({ id: target.node, faded: nextFaded });
      }
    }
  }
  return inFaded;
}

/**
 * 幕布覆盖（`fade.opacity > 0`）或显式黑字控制码 `$D`（避免黑底黑字不可见）保持 `'screen'`，
 * 其余亮地图旁白统一走底部对话框 `'narration'`。
 */
export function expectedNarrationPresentation(faded: boolean, text: string): 'screen' | 'narration' {
  return faded || text.includes('$D') ? 'screen' : 'narration';
}

interface NarrationRef {
  scriptId: string;
  nodeId: string;
  line: DialogueLine;
  target: 'screen' | 'narration';
}

interface MigrationPlan {
  pendingMigrations: NarrationRef[];
  screenCount: number;
  narrationCount: number;
  errors: string[];
}

export function planLitNarrationMigration(campaign: Campaign): MigrationPlan {
  const pendingMigrations: NarrationRef[] = [];
  const errors: string[] = [];
  let screenCount = 0;
  let narrationCount = 0;

  for (const [scriptId, script] of Object.entries(campaign.scripts)) {
    const fadeEntry = computeScriptNodeFadeEntry(scriptId, script);
    for (const node of script.nodes) {
      const starts = [...(fadeEntry.get(node.id) ?? [false])];
      let faded = starts.length > 0 && starts.every(Boolean);
      const mixedEntry = starts.length > 1;
      const checkLine = (line: DialogueLine): void => {
        if (line.presentation !== 'screen' && line.presentation !== 'narration') return;
        if (mixedEntry) {
          errors.push(`${scriptId}/${node.id}: 节点同时存在亮地图与黑幕两条入口，无法判定旁白表现模式`);
          return;
        }
        const expected = expectedNarrationPresentation(faded, line.text);
        if (line.presentation === expected) {
          if (expected === 'screen') screenCount++;
          else narrationCount++;
        } else {
          pendingMigrations.push({ scriptId, nodeId: node.id, line, target: expected });
        }
      };

      for (const action of node.presentation) {
        if (action.type === 'fade') {
          faded = action.opacity > 0;
        } else if (action.type === 'dialogue') {
          checkLine(action);
        } else if (action.type === 'choice') {
          for (const option of action.options) {
            for (const line of option.lines ?? []) checkLine(line);
          }
        }
      }
    }
  }

  return { pendingMigrations, screenCount, narrationCount, errors };
}

function loadCampaign(): Campaign {
  return JSON.parse(readFileSync(CAMPAIGN_PATH, 'utf8')) as Campaign;
}

function writeCampaign(campaign: Campaign): void {
  writeFileSync(CAMPAIGN_PATH, `${JSON.stringify(campaign, null, 2)}\n`);
}

function main(): void {
  const argument = process.argv[2];
  if (argument !== '--check' && argument !== '--apply') {
    console.error('用法：node tools/migrate-lit-narration.ts --check | --apply');
    process.exitCode = 2;
    return;
  }

  const campaign = loadCampaign();
  const plan = planLitNarrationMigration(campaign);

  if (argument === '--apply') {
    if (plan.errors.length) {
      for (const error of plan.errors) console.error(`✖ ${error}`);
      process.exitCode = 1;
      return;
    }
    let nextScreen = plan.screenCount;
    let nextNarration = plan.narrationCount;
    for (const item of plan.pendingMigrations) {
      item.line.presentation = item.target;
      if (item.target === 'screen') nextScreen++;
      else nextNarration++;
    }
    if (plan.pendingMigrations.length > 0) {
      writeCampaign(campaign);
    }
    console.log(
      `✔ 已同步 ${plan.pendingMigrations.length} 处旁白表现模式`
      + `（黑幕/白幕 screen 共 ${nextScreen} 处，亮地图 narration 共 ${nextNarration} 处）`,
    );
    return;
  }

  const errors = [...plan.errors];
  if (plan.pendingMigrations.length > 0) {
    errors.push(`仍有 ${plan.pendingMigrations.length} 处旁白与幕布状态不一致：`);
    for (const item of plan.pendingMigrations) {
      errors.push(`  待同步：${item.scriptId}/${item.nodeId} (${item.line.presentation} -> ${item.target})`);
    }
  }
  if (errors.length) {
    for (const error of errors) console.error(`✖ ${error}`);
    process.exitCode = 1;
    return;
  }
  console.log(
    `✔ 黑幕/白幕旁白 ${plan.screenCount} 处保持 screen，亮地图系统旁白 ${plan.narrationCount} 处已为 narration，迁移结果幂等`,
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main();
}
