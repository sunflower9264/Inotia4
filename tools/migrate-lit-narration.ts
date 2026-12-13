import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Campaign } from '../src/domain/campaign.ts';
import type { DialogueLine } from '../src/domain/content.ts';
import type { StoryNode } from '../src/domain/story-graph.ts';

const CAMPAIGN_PATH = fileURLToPath(new URL('../public/content/campaign.json', import.meta.url));

/** 全脚本均为黑幕独白/日记/时间转场/演职员表，保持 `presentation: 'screen'`。 */
export const BLACK_SCREEN_SCRIPTS: ReadonlySet<string> = new Set([
  'event-0',
  'event-2',
  'event-119',
  'event-158',
  'event-219',
  'event-226',
  'event-264',
  'event-337',
  'event-372',
  'event-375',
  'event-377',
  'event-385',
  'event-413',
  'event-559',
]);

/** 脚本内仅部分节点为黑幕旁白，其余亮地图旁白迁为 `presentation: 'narration'`。 */
export const BLACK_SCREEN_NODES: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ['event-117', new Set(['scene-2', 'scene-3'])],
  ['event-198', new Set(['scene-1'])],
]);

export function isBlackScreenLocation(scriptId: string, nodeId: string): boolean {
  return BLACK_SCREEN_SCRIPTS.has(scriptId) || (BLACK_SCREEN_NODES.get(scriptId)?.has(nodeId) ?? false);
}

interface NarrationRef {
  scriptId: string;
  nodeId: string;
  line: DialogueLine;
}

interface MigrationPlan {
  pendingMigrations: NarrationRef[];
  screenCount: number;
  narrationCount: number;
  errors: string[];
}

function walkNodeDialogues(node: StoryNode, visit: (line: DialogueLine) => void): void {
  for (const action of node.presentation) {
    if (action.type === 'dialogue') {
      visit(action);
    } else if (action.type === 'choice') {
      for (const option of action.options) {
        for (const line of option.lines ?? []) visit(line);
      }
    }
  }
}

export function planLitNarrationMigration(campaign: Campaign): MigrationPlan {
  const pendingMigrations: NarrationRef[] = [];
  const errors: string[] = [];
  let screenCount = 0;
  let narrationCount = 0;
  const keptScriptHits = new Map<string, number>();
  const keptNodeHits = new Map<string, number>();

  for (const [scriptId, script] of Object.entries(campaign.scripts)) {
    for (const node of script.nodes) {
      const blackScreen = isBlackScreenLocation(scriptId, node.id);
      walkNodeDialogues(node, line => {
        if (line.presentation === 'screen') {
          if (blackScreen) {
            screenCount++;
            if (BLACK_SCREEN_SCRIPTS.has(scriptId)) {
              keptScriptHits.set(scriptId, (keptScriptHits.get(scriptId) ?? 0) + 1);
            } else {
              const key = `${scriptId}/${node.id}`;
              keptNodeHits.set(key, (keptNodeHits.get(key) ?? 0) + 1);
            }
          } else {
            pendingMigrations.push({ scriptId, nodeId: node.id, line });
          }
        } else if (line.presentation === 'narration') {
          if (blackScreen) {
            errors.push(`${scriptId}/${node.id}: 黑幕旁白节点不应被标记为 narration`);
          } else {
            narrationCount++;
          }
        }
      });
    }
  }

  for (const scriptId of BLACK_SCREEN_SCRIPTS) {
    if (!campaign.scripts[scriptId]) {
      errors.push(`白名单黑幕脚本不存在：${scriptId}`);
    } else if (!keptScriptHits.get(scriptId)) {
      errors.push(`白名单黑幕脚本未找到 screen 旁白：${scriptId}`);
    }
  }
  for (const [scriptId, nodes] of BLACK_SCREEN_NODES) {
    const script = campaign.scripts[scriptId];
    if (!script) {
      errors.push(`白名单黑幕脚本不存在：${scriptId}`);
      continue;
    }
    for (const nodeId of nodes) {
      if (!script.nodes.some(node => node.id === nodeId)) {
        errors.push(`白名单黑幕节点不存在：${scriptId}/${nodeId}`);
      } else if (!keptNodeHits.get(`${scriptId}/${nodeId}`)) {
        errors.push(`白名单黑幕节点未找到 screen 旁白：${scriptId}/${nodeId}`);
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
    for (const item of plan.pendingMigrations) {
      item.line.presentation = 'narration';
    }
    if (plan.pendingMigrations.length > 0) {
      writeCampaign(campaign);
    }
    console.log(
      `✔ 已迁移 ${plan.pendingMigrations.length} 处亮地图旁白为 narration`
      + `（黑幕 screen 保持 ${plan.screenCount} 处，亮地图 narration 共 ${plan.narrationCount + plan.pendingMigrations.length} 处）`,
    );
    return;
  }

  const errors = [...plan.errors];
  if (plan.pendingMigrations.length > 0) {
    errors.push(`仍有 ${plan.pendingMigrations.length} 处亮地图 screen 旁白待迁移为 narration：`);
    for (const item of plan.pendingMigrations) {
      errors.push(`  待迁移：${item.scriptId}/${item.nodeId}`);
    }
  }
  if (errors.length) {
    for (const error of errors) console.error(`✖ ${error}`);
    process.exitCode = 1;
    return;
  }
  console.log(
    `✔ 黑幕旁白 ${plan.screenCount} 处保持 screen，亮地图系统旁白 ${plan.narrationCount} 处已为 narration，迁移结果幂等`,
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main();
}
