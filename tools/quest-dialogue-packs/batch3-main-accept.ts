/**
 * Batch 3：27 个主线接取缺口（A1a 7 个 + A1b 17 个 + A1c 3 个共 4 条路径，合计 28 条条目）的中文对白数据。
 * 供对白注入工具消费，不直接修改运行时源码或内容文件。
 */

import type { DialoguePackEntry } from './types.ts';

export const BATCH3_DIALOGUES: readonly DialoguePackEntry[] = [
  // ==================== A1a：纯发布人主线（7 个） ====================

  // #89 雷顿的委托
  {
    kind: 'create-offer-script',
    questId: 'quest-102',
    lines: [
      {
        kind: 'npc',
        actor: 'story-leiden-the-alchemist-599a73ef',
        speaker: '炼金术师 雷顿',
        text: '给卓拉德大人这副铠甲注魔还差几样阴性触媒。$R被封锁的地下城2$B深处留着一只$R旧封存药匣$B，里面备有浓缩幽灵晶与变异菌种，一次就够。',
      },
      {
        kind: 'npc',
        actor: 'story-leiden-the-alchemist-599a73ef',
        speaker: '炼金术师 雷顿',
        text: '只是游荡的怨灵太多，我实在下不去。从地下训练场深处就能进$R被封锁的地下城$B，位置就在二层东南深处。',
      },
      {
        kind: 'kiyan',
        text: '位置说清楚。等着。',
      },
    ],
  },
  // #92 打通地下训练场的路
  {
    kind: 'create-offer-script',
    questId: 'quest-105',
    lines: [
      {
        kind: 'npc',
        actor: 'trainees-leader-324',
        speaker: '训练兵组长',
        text: '凯恩大人，队里伤员走不动，那名$R骷髅士兵头领$B带着死兵把东边出口通道死死堵住了。',
      },
      {
        kind: 'npc',
        actor: 'trainees-leader-324',
        speaker: '训练兵组长',
        text: '单靠我们自己根本冲不过去，请您帮忙清理出口通道的封锁，再回来带我们撤离！',
      },
      {
        kind: 'kiyan',
        text: '守好伤员。我去把堵路的清了。',
      },
    ],
  },
  // #154 勇士徽章
  {
    kind: 'create-offer-script',
    questId: 'quest-168',
    lines: [
      {
        kind: 'npc',
        actor: 'darius',
        speaker: '卓拉德',
        portrait: 'darius',
        text: '把这枚$R教团勇士徽章$B收好，用它就能召唤受教团征召的勇士与你同行。',
      },
      {
        kind: 'npc',
        actor: 'darius',
        speaker: '卓拉德',
        portrait: 'darius',
        text: '光听我说不如亲手试一次。现在就在我面前用用看吧。',
      },
      {
        kind: 'narration',
        text: '获得了$R教团勇士徽章$B。打开菜单中的$R物品栏$B使用徽章，召唤第一位同伴吧。',
      },
    ],
  },
  // #226 暗精灵的灵魂
  {
    kind: 'create-offer-script',
    questId: 'quest-240',
    lines: [
      {
        kind: 'npc',
        actor: 'story-drow-adjutant-579de5c2',
        speaker: '暗精灵副官',
        text: '挡住$R第二个结界地点$B的那道$R防御墙$B，寻常兵刃根本劈不开，唯有$R暗精灵魔法短剑$B能撕裂它。',
      },
      {
        kind: 'npc',
        actor: 'story-drow-adjutant-579de5c2',
        speaker: '暗精灵副官',
        text: '我先一步回去禀报。你们进$R暗精灵灵魂区域$B找$S暗精灵队长$B吧，他手里正有那把短剑。',
      },
      {
        kind: 'kiyan',
        text: '明白了。我们这就过去见他。',
      },
    ],
  },
  // #474 巴斯金的项链1
  {
    kind: 'create-offer-script',
    questId: 'quest-490',
    lines: [
      {
        kind: 'npc',
        actor: 'robbins-76d09f5c',
        speaker: '拉宾斯',
        text: '嘿，我看你身手不错！我正打算照着大哥的手艺打造一条特别厉害的项链，可$R哈怒恩丛林$B里到处都是毒蛇，根本没法下手采料。',
      },
      {
        kind: 'npc',
        actor: 'robbins-76d09f5c',
        speaker: '拉宾斯',
        text: '能帮我先清掉$R30只猛毒眼镜蛇$B吗？等凑齐材料做出项链，绝不会亏待你~',
      },
      {
        kind: 'kiyan',
        text: '三十只毒蛇么……知道了，我去清理。',
      },
    ],
  },
  // #477 街边的小混混1
  {
    kind: 'create-offer-script',
    questId: 'quest-493',
    lines: [
      {
        kind: 'npc',
        actor: 'milriah-2e303d53',
        speaker: '米莉儿',
        text: '不好意思，能请您帮个忙吗？最近$R帝国首都小巷$B里来了不少逃兵，到处丢着他们藏匿的武器，附近居民连门都不敢出。',
      },
      {
        kind: 'npc',
        actor: 'milriah-2e303d53',
        speaker: '米莉儿',
        text: '请您去胡同里收缴$R25个被遗弃的武器$B交给我，至少别让那些兵器落到坏人手里。',
      },
      {
        kind: 'kiyan',
        text: '我知道了。我去胡同里把那些武器清回来。',
      },
    ],
  },
  // #479 危险的研究1
  {
    kind: 'create-offer-script',
    questId: 'quest-495',
    lines: [
      {
        kind: 'npc',
        actor: 'dark-sorcerer-kane-369ccd17',
        speaker: '黑魔法师 卡茵',
        text: '哦，凯恩，你来得正好~我正在做一项能召唤稀有武器的新研究，就缺个能打的帮手。',
      },
      {
        kind: 'npc',
        actor: 'dark-sorcerer-kane-369ccd17',
        speaker: '黑魔法师 卡茵',
        text: '去$R黑暗骑士团地下训练场$B帮我弄来$R20个邪恶的蝙蝠翼$B和$R20个坚硬的头骨$B吧。研究成了，少不了你的好处。',
      },
      {
        kind: 'kiyan',
        text: '你的研究总让人放心不下……算了，材料我会带回来。',
      },
    ],
  },

  // ==================== A1b：主线任务链（17 个） ====================

  // #7 孤立的格鲁曼
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-11',
    script: 'next:quest-10:quest-11',
    nodeId: 'accept',
    position: 'end',
    lines: [
      {
        kind: 'npc',
        actor: 'wizard-grumman-fe20dafb',
        speaker: '魔法师 格鲁曼',
        text: '别、别过来！外面全是狼，我一出去就会被撕碎的！',
      },
      {
        kind: 'kiyan',
        text: '……闭嘴，退后。狼群已经摸到坡口了。',
      },
    ],
  },
  // #33 终止采矿
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-45',
    script: 'next:quest-44:quest-45',
    nodeId: 'accept',
    position: 'end',
    lines: [
      {
        kind: 'kiyan',
        text: '我是来找矿山里的$R魔法石$B的。',
      },
      {
        kind: 'npc',
        actor: 'dwarf-village-guard-8826e45e',
        speaker: '矮人部落警卫兵',
        text: '魔法石？那你可来得不巧了。$R狼人$B闯进了矿山，所有采矿都停了。真有急事的话，进部落找$S村长$B谈谈吧。',
      },
      {
        kind: 'kiyan',
        text: '狼人入侵么……我去见村长。',
      },
    ],
  },
  // #37 升降机的动力
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-49',
    script: 'next:quest-48:quest-49',
    nodeId: 'accept',
    position: 'end',
    lines: [
      {
        kind: 'npc',
        actor: 'mine-specialist-dolpe-9e540a7c',
        speaker: '矿山技术员 多普',
        text: '升降机的蓄电池坏了，$R矿山地下一层西部2区$B深处的工棚里还封存着一整箱$R铅铜电极料$B，可那群$R坚硬的翅膀粘液怪$B霸着矿道不让靠近……',
      },
      {
        kind: 'kiyan',
        text: '箱子在西区深处？等着。',
      },
    ],
  },
  // #201 治疗药的材料
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-215',
    script: 'next:quest-214:quest-215',
    nodeId: 'accept',
    position: 'end',
    lines: [
      {
        kind: 'npc',
        actor: 'herbal-pharmicist-mabel-10b5f0ef',
        speaker: '药剂师 莫贝尔',
        text: '沼泽植物之根、沼泽蛇之毒、潮湿粘液怪之果冻，这三味店里全空了。要现采的话，德普尼恩南部深处的泥塘边都有，只是那片泥塘一直被沼泽怪占着。',
      },
      {
        kind: 'kiyan',
        text: '位置在哪。',
      },
      {
        kind: 'npc',
        actor: 'herbal-pharmicist-mabel-10b5f0ef',
        speaker: '药剂师 莫贝尔',
        text: '出村往南走到底，泥味最重的那片水洼就是。',
      },
      {
        kind: 'npc',
        actor: 'story-eara-e221699c',
        speaker: '尤希娅',
        text: '鑫迪还在等药，我们快去吧，凯恩。',
      },
      {
        kind: 'kiyan',
        text: '知道了。',
      },
    ],
  },
  // #202 治疗药的材料2
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-216',
    script: 'next:quest-215:quest-216',
    nodeId: 'accept',
    position: 'end',
    lines: [
      {
        kind: 'npc',
        actor: 'herbal-pharmicist-mabel-10b5f0ef',
        speaker: '药剂师 莫贝尔',
        text: '好，这三味先稳住伤势。最后还差一味眼球怪女王的魔力袋，在德普尼恩南边的眼球怪栖息地深处可以找到。',
      },
      {
        kind: 'kiyan',
        text: '知道了。',
      },
    ],
  },
  // #228 黑色灵魂之石
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-242',
    script: 'next:quest-241:quest-242',
    nodeId: 'accept',
    position: 'end',
    lines: [
      {
        kind: 'npc',
        actor: 'drow-leader-412',
        speaker: '暗精灵队长',
        text: '好了，$R暗精灵的钥匙$B已经重铸完毕，拿去吧。用它打开北边的$R暗精灵要塞$B，粉碎里面的$R黑色灵魂之石$B。',
      },
      {
        kind: 'kiyan',
        text: '交给我吧。',
      },
    ],
  },
  // #247 把尸体放回坟墓里
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-261',
    script: 'next:quest-260:quest-261',
    nodeId: 'accept',
    position: 'end',
    lines: [
      {
        kind: 'npc',
        actor: 'fey-leader-434',
        speaker: '精灵队长',
        text: '往前便是$R永恒之森7$B。当年战死的同胞化作$R精灵的亡灵$B，至今还困在那片林子里。',
      },
      {
        kind: 'npc',
        actor: 'fey-leader-434',
        speaker: '精灵队长',
        text: '替我将他们的遗体安置回$R坟墓$B吧。让同胞得以安息，我再告诉你们结界石的事。',
      },
      {
        kind: 'kiyan',
        text: '一言为定。我会让他们安息。',
      },
    ],
  },
  // #310 多米尼克（前置 complete:quest-323 已交代清楚）
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-324',
    script: 'next:quest-323:quest-324',
    nodeId: 'accept',
    position: 'end',
    lines: [
      {
        kind: 'kiyan',
        text: '村子西边的空地么……不管他有多古怪，去问问总比坐以待毙强。',
      },
    ],
  },
  // #322 旧宅（前置 complete:quest-335 已交代清楚）
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-336',
    script: 'next:quest-335:quest-336',
    nodeId: 'accept',
    position: 'end',
    lines: [
      {
        kind: 'kiyan',
        text: '多谢了。去$R浓雾村庄空地$B的$R旧宅$B找找吧。',
      },
    ],
  },
  // #475 巴斯金的项链2
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-491',
    script: 'next:quest-490:quest-491',
    nodeId: 'accept',
    position: 'end',
    lines: [
      {
        kind: 'npc',
        actor: 'robbins-76d09f5c',
        speaker: '拉宾斯',
        text: '毒蛇清干净了，总算能正式收集项链材料啦！先去$R哈怒恩丛林$B收拾饥饿的狼，帮我带回$R15个狼牙$B吧。',
      },
      {
        kind: 'kiyan',
        text: '十五个狼牙。我这就去。',
      },
    ],
  },
  // #476 巴斯金的项链3
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-492',
    script: 'next:quest-491:quest-492',
    nodeId: 'accept',
    position: 'end',
    lines: [
      {
        kind: 'npc',
        actor: 'robbins-76d09f5c',
        speaker: '拉宾斯',
        text: '现在只差最后两样主料就能完工啦~去$R哈怒恩丛林$B弄来$R15个粘液怪之结晶$B和$R1个红髻狼的心脏$B，我马上为你打造项链！',
      },
      {
        kind: 'kiyan',
        text: '最后两样了么。我去凑齐。',
      },
    ],
  },
  // #478 街边的小混混2
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-494',
    script: 'next:quest-493:quest-494',
    nodeId: 'accept',
    position: 'end',
    lines: [
      {
        kind: 'npc',
        actor: 'milriah-2e303d53',
        speaker: '米莉儿',
        text: '不过只要那些逃兵还躲在暗处，小巷里就永远安生不了。能再麻烦您去$R帝国首都小巷$B，把那$R30名凶恶的逃兵$B一并抓获吗？',
      },
      {
        kind: 'kiyan',
        text: '斩草除根也好。我去把他们清理干净。',
      },
    ],
  },
  // #480 危险的研究2
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-496',
    script: 'next:quest-495:quest-496',
    nodeId: 'accept',
    position: 'end',
    lines: [
      {
        kind: 'npc',
        actor: 'dark-sorcerer-kane-369ccd17',
        speaker: '黑魔法师 卡茵',
        text: '下一步实验得去$R被封锁的地下城$B取样，可里头到处是$R贪婪的魔箱怪$B，实在太碍事了。先帮我把它们清理掉吧！',
      },
      {
        kind: 'kiyan',
        text: '知道了。我这就去把路清出来。',
      },
    ],
  },
  // #481 危险的研究3
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-497',
    script: 'next:quest-496:quest-497',
    nodeId: 'accept',
    position: 'end',
    lines: [
      {
        kind: 'npc',
        actor: 'dark-sorcerer-kane-369ccd17',
        speaker: '黑魔法师 卡茵',
        text: '趁现在障碍少了，帮我再去$R被封锁的地下城$B除掉恶臭的蛆虫，收集$R20个黑色粘液$B回来。这可是炼成催化剂的关键。',
      },
      {
        kind: 'kiyan',
        text: '又是让人反胃的材料……我去收集。',
      },
    ],
  },
  // #482 危险的研究4
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-498',
    script: 'next:quest-497:quest-498',
    nodeId: 'accept',
    position: 'end',
    lines: [
      {
        kind: 'npc',
        actor: 'dark-sorcerer-kane-369ccd17',
        speaker: '黑魔法师 卡茵',
        text: '就差最后一步了！去$R被封锁的地下城$B除掉$R15个迷路者的亡灵$B、$R15个邪恶的黑暗典籍$B和$R深渊的恶灵$B。',
      },
      {
        kind: 'npc',
        actor: 'dark-sorcerer-kane-369ccd17',
        speaker: '黑魔法师 卡茵',
        text: '把它们的黑暗力量带回来，我就按约定为你召唤一把强力武器。',
      },
      {
        kind: 'kiyan',
        text: '话可别说空了。我去把它们解决掉。',
      },
    ],
  },
  // #485 街边的小混混4
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-501',
    script: 'next:quest-500:quest-501',
    nodeId: 'accept',
    position: 'end',
    lines: [
      {
        kind: 'npc',
        actor: 'milriah-2e303d53',
        speaker: '米莉儿',
        text: '武器收齐了，接下来就拜托您再把胡同里剩下的$R30名凶恶的逃兵$B也一并拿下吧。',
      },
      {
        kind: 'kiyan',
        text: '这就去。顺手把胡同彻底清静下来。',
      },
    ],
  },
  // #487 危险的研究6
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-503',
    script: 'next:quest-502:quest-503',
    nodeId: 'accept',
    position: 'end',
    lines: [
      {
        kind: 'npc',
        actor: 'dark-sorcerer-kane-369ccd17',
        speaker: '黑魔法师 卡茵',
        text: '基础材料齐了，这次需要更浓烈的黑暗力量——再去$R被封锁的地下城$B除掉$R20个迷路者的亡灵$B、$R20个邪恶的黑暗典籍$B和$R深渊的恶灵$B。',
      },
      {
        kind: 'kiyan',
        text: '轻车熟路了。等我带回来，别忘了准备武器。',
      },
    ],
  },

  // ==================== A1c：选择触发主线（3 个，共 4 条接取路径） ====================

  // #483 巴斯金的项链4
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-499',
    script: 'event-596',
    nodeId: 'scene-4',
    position: 'end',
    lines: [
      {
        kind: 'npc',
        actor: 'robbins-76d09f5c',
        speaker: '拉宾斯',
        text: '这次要做出更上乘的项链，材料得多备些——去$R哈怒恩丛林$B拿$R20个狼牙$B、$R20个粘液怪之结晶$B和$R1个红髻狼的心脏$B来吧~',
      },
      {
        kind: 'kiyan',
        text: '知道了。凑齐就拿回来给你。',
      },
    ],
  },
  // #484 街边的小混混3
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-500',
    script: 'event-598',
    nodeId: 'scene-4',
    position: 'end',
    lines: [
      {
        kind: 'npc',
        actor: 'milriah-2e303d53',
        speaker: '米莉儿',
        text: '太感谢您了！那还是先从$R帝国首都小巷$B收缴$R25个被遗弃的武器$B开始吧，路上一定当心。',
      },
      {
        kind: 'kiyan',
        text: '放心，很快回来。',
      },
    ],
  },
  // #486 危险的研究5（路径一：完成危险的研究4后链式接取）
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-502',
    script: 'next:quest-498:quest-502',
    nodeId: 'accept',
    position: 'end',
    lines: [
      {
        kind: 'npc',
        actor: 'dark-sorcerer-kane-369ccd17',
        speaker: '黑魔法师 卡茵',
        text: '对了，要是想让我再为你召唤更犀利的武器，就再备齐$R20个邪恶的蝙蝠翼$B、$R20个坚硬的头骨$B和$R20个黑色粘液$B送来。',
      },
      {
        kind: 'kiyan',
        text: '好，顺路遇到材料我就一并带回来。',
      },
    ],
  },
  // #486 危险的研究5（路径二：返回礼堂选择接取）
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-502',
    script: 'event-600',
    nodeId: 'scene-4',
    position: 'end',
    lines: [
      {
        kind: 'npc',
        actor: 'dark-sorcerer-kane-369ccd17',
        speaker: '黑魔法师 卡茵',
        text: '老样子，先去凑齐$R20个邪恶的蝙蝠翼$B、$R20个坚硬的头骨$B和$R20个黑色粘液$B。武器这边我替你留着位子~',
      },
      {
        kind: 'kiyan',
        text: '知道了，很快把材料带回来。',
      },
    ],
  },
];
