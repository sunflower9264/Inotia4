/**
 * Batch 2：10 个静默交付任务 + 2 个日志外接取任务（共 11 条条目覆盖 12 个任务）的中文对白数据。
 * 供对白注入工具消费，不直接修改运行时源码或内容文件。
 */

export interface PackDialogueLine {
  kind: 'npc' | 'kiyan' | 'narration';
  actor?: string;
  speaker?: string;
  portrait?: string | null;
  text: string;
}

export type DialoguePackEntry =
  | {
      kind: 'insert-node-dialogue';
      questId: string;
      script: string;
      nodeId: string;
      position: 'start' | 'end' | 'before-quest-popup';
      lines: readonly PackDialogueLine[];
    }
  | {
      kind: 'create-offer-script';
      questId: string;
      lines: readonly PackDialogueLine[];
    }
  | {
      kind: 'create-complete-script';
      questId: string;
      lines: readonly PackDialogueLine[];
    };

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
        text: '多亏罗飞的解毒剂，总算摆平了这只蜘蛛女王。前面就是$R哥布林根据地$B了。',
      },
    ],
  },
  // #38 打开地下矿山之门
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-50',
    script: 'event-63',
    nodeId: 'scene-1',
    position: 'end',
    lines: [
      {
        kind: 'narration',
        text: '用$R矿山西区的钥匙$B解开锁扣，挡路的木栅栏轰然移开，通往矿山西部区域的路打开了。',
      },
    ],
  },
  // #137 哥布林根据地的机关
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-151',
    script: 'event-36',
    nodeId: 'scene-1',
    position: 'end',
    lines: [
      {
        kind: 'narration',
        text: '拉动$R开关$B后，石壁深处传来一阵机括闷响，远处的暗门缓缓敞开了。',
      },
      {
        kind: 'kiyan',
        text: '路开了。过去看看。',
      },
    ],
  },
  // #184 盛水（无后续事件的日志外任务，单节点无弹窗 settle）
  {
    kind: 'create-complete-script',
    questId: 'quest-198',
    lines: [
      {
        kind: 'narration',
        text: '从塔拉加丛林的古井中打起一桶$R清澈的水$B，井水冰凉透亮，正好用来配制药剂。',
      },
    ],
  },
  // #332 领悟之森_战斗
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-346',
    script: 'event-414',
    nodeId: 'scene-3',
    position: 'end',
    lines: [
      {
        kind: 'kiyan',
        text: '我没有背叛教团……只是在找回那件遗失的东西之前，我不能停在这里。',
      },
      {
        kind: 'kiyan',
        text: '通往$R古代精灵神殿$B的路开了。答案一定就在里面。',
      },
    ],
  },
  // #445 打开放逐之地之门1（三扇门顺序任意）
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-460',
    script: 'event-550',
    nodeId: 'scene-1',
    position: 'end',
    lines: [
      {
        kind: 'narration',
        text: '将$R钥匙$B插入锈蚀的锁孔，这扇紧闭的大门伴着沉闷的摩擦声向一侧敞开。',
      },
    ],
  },
  // #446 打开放逐之地之门2
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-461',
    script: 'event-551',
    nodeId: 'scene-1',
    position: 'end',
    lines: [
      {
        kind: 'narration',
        text: '转动$R钥匙$B解开暗锁，厚重的门扉缓缓退开，露出了门后的通道。',
      },
    ],
  },
  // #447 打开放逐之地之门3
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-462',
    script: 'event-552',
    nodeId: 'scene-1',
    position: 'end',
    lines: [
      {
        kind: 'narration',
        text: '清脆的落锁声响起，沉重的门闩随之松开，面前的封门终于打开了。',
      },
    ],
  },
  // #448 放逐之地开关1
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-463',
    script: 'event-554',
    nodeId: 'scene-3',
    position: 'end',
    lines: [
      {
        kind: 'narration',
        text: '扳下$R未知的开关$B后，机关发出低沉的回响，远处封路的大门缓缓敞开。',
      },
      {
        kind: 'kiyan',
        text: '没被传回前面，大门也真的开了……看来这一个才是真正的机关。',
      },
    ],
  },
  // #459 打开暗精灵之门任务（日志外接取）
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-474',
    script: 'event-561',
    nodeId: 'scene-1',
    position: 'end',
    lines: [
      {
        kind: 'kiyan',
        text: '$R暗精灵的钥匙$B到手了。去北边把要塞大门打开吧。',
      },
    ],
  },
  // #466 与结界石对话（日志外接取）
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-481',
    script: 'event-280',
    nodeId: 'scene-1',
    position: 'end',
    lines: [
      {
        kind: 'narration',
        text: '挥动$R暗精灵魔法短剑$B劈开粘稠的防御墙，通往$R第二结界石$B的通道显现出来。',
      },
    ],
  },
];
