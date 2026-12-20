/**
 * Batch 2：静默交付任务的中文对白数据（原 10 条已退役日志外任务条目已移除，仅保留 quest-30）。
 * 供对白注入工具消费，不直接修改运行时源码或内容文件。
 */

import type { DialoguePackEntry } from './types.ts';

export const BATCH2_DIALOGUES: readonly DialoguePackEntry[] = [
  // #18 通过蜘蛛洞穴 + #19 第2章战斗_蜘蛛女王（同脚本结算两任务）
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-30',
    script: 'event-28',
    nodeId: 'scene-1',
    position: 'end',
    lines: [
      {
        kind: 'kiyan',
        text: '多亏罗飞的解毒剂，总算解决了这只蜘蛛女王。前面就是$R哥布林根据地$B了。',
      },
    ],
  },
];
