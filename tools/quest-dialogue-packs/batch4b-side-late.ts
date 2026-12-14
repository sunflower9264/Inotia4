import type { DialoguePackEntry } from './types.ts';

export const BATCH4B_DIALOGUES: readonly DialoguePackEntry[] = [
  // =========================================================================
  // 一、中后期地区纯发布人支线（22 个）
  // =========================================================================

  // #208 消灭盗贼团（罗尼恩丛林路 · 贝勒塞士兵）
  {
    kind: 'create-offer-script',
    questId: 'quest-222',
    lines: [
      {
        kind: 'npc',
        text: '喂，那位佣兵！$R黑帽盗贼团$B的残余还在附近林子和据点里乱窜，我们人手实在抽不开身。',
      },
      {
        kind: 'npc',
        text: '拜托你帮我清理掉$R15名黑帽盗贼$B吧！只要把这帮家伙赶干净，驻军悬赏我马上给你结算！',
      },
    ],
  },

  // #212 安逸而终（亡者的迷宫1 · 乔斯的灵魂）
  {
    kind: 'create-offer-script',
    questId: 'quest-226',
    lines: [
      {
        kind: 'npc',
        text: '……请留步，活着的人啊。我是死在迷宫里的冒险者$S乔斯$B，魂魄一直困在这冰冷的一层，怎么也走不开。',
      },
      {
        kind: 'npc',
        text: '我的$R尸体$B大概还留在$R亡者的迷宫$B深处某处……如果你愿意替我找到它、让我入土为安，这份恩情我绝不会忘。',
      },
      {
        kind: 'kiyan',
        text: '迷宫深处吗……如果找到了，我会回来告诉你。',
      },
    ],
  },

  // #213 不屈的意志（比奥利安草原6 · 塞尔文）
  {
    kind: 'create-offer-script',
    questId: 'quest-227',
    lines: [
      {
        kind: 'npc',
        text: '哼，真正的冒险家讲究的是不屈的意志！我可不是怕了，只是前面$R比奥利安地下洞穴$B里蚊虫和粘液怪实在太碍脚了……',
      },
      {
        kind: 'npc',
        text: '咳，既然碰上了，你先替我进去清理$R4只巨针蚊子$B和$R4只石灰质粘液怪$B如何？等路清干净了，我立刻昂首挺胸地迈过去！',
      },
      {
        kind: 'kiyan',
        text: '……腿都在抖了还嘴硬。等着吧。',
      },
    ],
  },

  // #214 突获灵感！（卢安克峡谷1 · 罗林斯）
  {
    kind: 'create-offer-script',
    questId: 'quest-228',
    lines: [
      {
        kind: 'npc',
        text: '啊——妙极了！风掠过峡谷的瞬间，一首足以传世的伟大诗篇正要从我脑海里喷涌而出！',
      },
      {
        kind: 'npc',
        text: '只差最后一点野性的点缀——帮我去$R卢安克峡谷2$B对付$R食人花$B，采$R3片食人花的叶子$B来好吗？拿来之后，我立刻把新作献给你！',
      },
    ],
  },

  // #215 被抢的贵重物品（罗尼恩村 · 村里的男人）
  {
    kind: 'create-offer-script',
    questId: 'quest-229',
    lines: [
      {
        kind: 'npc',
        text: '哎呀，听说你要去$R黑帽盗贼团$B老巢找回被劫的$R补给品$B？太巧了，那帮混蛋前几天把我珍藏的宝石也顺手搬空了！',
      },
      {
        kind: 'npc',
        text: '你翻仓库的时候顺带帮我找回$R5个宝石箱子$B吧！只要我的宝贝能物归原主，酬金绝对让你满意~',
      },
    ],
  },

  // #217 眼球怪研究者（德普尼恩商人协会 · 眼球怪研究者）
  {
    kind: 'create-offer-script',
    questId: 'quest-231',
    lines: [
      {
        kind: 'npc',
        text: '哎呀，瞧你身手这么利落！姐姐我正在做一项跨时代的研究，急缺活蹦乱跳的实验对象——圆滚滚、水灵灵的那种~',
      },
      {
        kind: 'npc',
        text: '去德普尼恩南部的$R眼球怪栖息地$B帮我活捉$R3只眼球怪$B回来吧！记住别打死了，把它们收拾得没力气再带回来，姐姐重重有赏！',
      },
      {
        kind: 'kiyan',
        text: '……拿那种黏糊糊的家伙当宝贝。好吧，抓活的。',
      },
    ],
  },

  // #220 救出俘虏（罗尼恩村长之家 · 罗尼恩村村长）
  {
    kind: 'create-offer-script',
    questId: 'quest-234',
    lines: [
      {
        kind: 'npc',
        text: '唉，真是屋漏偏逢连夜雨……$R黑帽盗贼团$B不仅抢走了物资，还把村里$R3名村民$B掳进他们根据地的监狱里关了起来。',
      },
      {
        kind: 'npc',
        text: '村里如今没人敌得过那群亡命徒，只能厚着脸皮求你跑一趟——请务必把被抓走的$S村民$B平安救回$R罗尼恩村$B！',
      },
      {
        kind: 'kiyan',
        text: '我去趟黑帽盗贼团监狱，把人带回来。',
      },
    ],
  },

  // #265 结实的盾牌（雪之精灵部落 · 司法尼亚）
  {
    kind: 'create-offer-script',
    questId: 'quest-279',
    lines: [
      {
        kind: 'npc',
        text: '我是警卫队负责后勤的$S司法尼亚$B。最近巡逻损耗太大，战士们手上的木盾已经扛不住雪地魔兽的冲击了。',
      },
      {
        kind: 'npc',
        text: '麻烦你往白色山谷2东南边的$R冰之要塞$B走一趟，讨伐$R冰壳乌龟$B并收集$R3个冰壳乌龟的龟壳$B回来——那种壳又硬又轻，正适合做新盾牌。',
      },
    ],
  },

  // #266 女人的心理（制粉业者之家 · 贝雅特丽）
  {
    kind: 'create-offer-script',
    questId: 'quest-280',
    lines: [
      {
        kind: 'npc',
        text: '咳哦~别瞧我只是制粉业者的妻子，女人嘛，谁不想把皮肤养得水润润的！寒风吹得我脸都快起皮啦。',
      },
      {
        kind: 'npc',
        text: '听说$R永恒严冬湿地$B那边的$R雪花仙人掌之油$B涂上最滋润了！帮我弄$R5个$B回来吧，咔咔，少不了你的好处！',
      },
    ],
  },

  // #268 奇特的口味（白色山谷1 · 拉罗格）
  {
    kind: 'create-offer-script',
    questId: 'quest-282',
    lines: [
      {
        kind: 'npc',
        text: '嘘——小声点！部落里那帮古板精灵只懂啃果子喝露水，哪识得世间真正的珍馐美味……',
      },
      {
        kind: 'npc',
        text: '你悄悄帮我去$R净化之洞$B抓$R3只白条蝙蝠$B和$R3只含露的蛆虫$B回来！记住要抓新鲜活口，这事千万别让其他精灵知道！',
      },
      {
        kind: 'kiyan',
        text: '……白条蝙蝠配蛆虫？精灵里的怪人还真不少。',
      },
    ],
  },

  // #285 塞伊莲的委托（永恒之森1-2 · 塞伊莲）
  {
    kind: 'create-offer-script',
    questId: 'quest-299',
    lines: [
      {
        kind: 'npc',
        text: '喂~等一下嘛！好不容易遇上能帮忙的人类，能再替我跑个小腿吗？我馋$R香甜的蜜汁$B都馋好几天了~',
      },
      {
        kind: 'npc',
        text: '就在这片$R永恒之森1-2$B一带藏着$R蜜蜂的蜂窝$B，你帮我采$R3个香甜的蜜汁$B回来吧，我会备好谢礼等你的！',
      },
    ],
  },

  // #345 无精打采的人（浓雾村庄 · 莫飞）
  {
    kind: 'create-offer-script',
    questId: 'quest-359',
    lines: [
      {
        kind: 'npc',
        text: '哈啊……活得那么拼命干嘛呀，多累啊……可我的烟叶正好抽空了，连这点乐子都没了……',
      },
      {
        kind: 'npc',
        text: '我看你挺精神的，替我去$R浓雾森林2$B收拾$R雪花怪$B，顺手带$R3个雪花怪物的叶子$B回来吧……谢啦……',
      },
    ],
  },

  // #346 历史学家（浓雾村庄 · 费罗斯）
  {
    kind: 'create-offer-script',
    questId: 'quest-360',
    lines: [
      {
        kind: 'npc',
        text: '我正在编纂关于浓雾山谷封印的编年史，却始终缺了一段最关键的古籍记载。',
      },
      {
        kind: 'npc',
        text: '据传村庄西南边的$R洞穴$B深处遗留着两百多年前的$R古书$B，只是里面魔物横行，我实在进不去。若你能帮我把那份$R古代的文书$B带回来，必有厚报！',
      },
      {
        kind: 'kiyan',
        text: '村庄西南边的洞穴……我去替你找找看。',
      },
    ],
  },

  // #347 新的料理方法（浓雾村庄 · 莫妮卡）
  {
    kind: 'create-offer-script',
    questId: 'quest-361',
    lines: [
      {
        kind: 'npc',
        text: '整天吃村里那几样老菜太没意思了，我最近琢磨出一道绝对惊艳的新料理，就差主料还没凑齐！',
      },
      {
        kind: 'npc',
        text: '去村庄北边的$R封印地下城2$B帮我收集$R5个吸血蝙蝠的肉$B回来吧~等我试菜成功，谢礼绝不会小气！',
      },
    ],
  },

  // #454 法兰兹的委托（浓雾村庄医生 · 医生 法兰兹）
  {
    kind: 'create-offer-script',
    questId: 'quest-469',
    lines: [
      {
        kind: 'npc',
        text: '诊所里的器械和缝合针都快见底了，困在这座浓雾笼罩的村子里，想补货也没处买去。',
      },
      {
        kind: 'npc',
        text: '麻烦你去村子周围的$R浓雾森林3、4$B狩猎$R针鳞蜘蛛$B，帮我收集$R7个针刺$B回来吧。那东西细韧锋利，消毒后正好能应急。',
      },
    ],
  },

  // #455 蚊子的袭击（浓雾村庄 · 赫尔兰）
  {
    kind: 'create-offer-script',
    questId: 'quest-470',
    lines: [
      {
        kind: 'npc',
        text: '真是烦死人了！这几晚老有成群的$R白色毒针蚊子$B从林子里飞进村，嗡嗡叫得我一宿都没合过眼！',
      },
      {
        kind: 'npc',
        text: '既然你身手不错，快去$R浓雾森林1、2$B帮我处理掉$R5只白色毒针蚊子$B吧，让我清静清静！',
      },
    ],
  },

  // #460 终极补品（帝国首都 · 米莉儿）
  {
    kind: 'create-offer-script',
    questId: 'quest-475',
    lines: [
      {
        kind: 'npc',
        text: '最近帝国局势看着有些紧张，身子骨可不能垮！我打听到一道强身健体的终极补品做法，听说喝了力气大得连女军考核都过得了呢！',
      },
      {
        kind: 'npc',
        text: '能帮我去首都南侧的$R哈怒恩丛林1$B对付$R丛林蛇$B，收集$R7个蛇肉$B回来吗？作为回礼，我把准备好的报酬送给你！',
      },
    ],
  },

  // #461 缺德的士兵（帝国首都广场 · 大富豪 罗德利）
  {
    kind: 'create-offer-script',
    questId: 'quest-476',
    lines: [
      {
        kind: 'npc',
        text: '岂有此理！$R帝国首都小巷$B里那帮$R贝勒塞警卫兵$B和$R贝勒塞警卫弓手$B抢走了我家的金币！',
      },
      {
        kind: 'npc',
        text: '你去小巷里帮我把$R5个家族的金币$B要回来吧，酬劳少不了你的。',
      },
      {
        kind: 'kiyan',
        text: '知道了。',
      },
    ],
  },

  // #462 到下面去（比奥利安石山 · 登山爱好者 波文多）
  {
    kind: 'create-offer-script',
    questId: 'quest-477',
    lines: [
      {
        kind: 'npc',
        text: '救、救命啊！谢天谢地总算有人爬上来了！我本来是来欣赏石山风景的，结果一低头发现下山的路全被魔物堵死了……',
      },
      {
        kind: 'npc',
        text: '求你行行好，帮我把石山一带的$R4只比奥利安野鼠$B和$R4只蓝色翅膀粘液怪$B全清掉吧！路一通我马上就能安全下山了，报酬和药水都给你！',
      },
      {
        kind: 'kiyan',
        text: '连下山都不敢还自称登山爱好者……行吧，等我清完路。',
      },
    ],
  },

  // #464 爱国者的愤怒（艾多伦丛林1 · 爱国者 鲁德比）
  {
    kind: 'create-offer-script',
    questId: 'quest-479',
    lines: [
      {
        kind: 'npc',
        text: '可恶的艾伦尼人，居然敢把爪牙伸到我们帝国的土地上！我光看着$R艾多伦丛林1、2$B那些$R沙暴部队战士$B就气得血压直飙！',
      },
      {
        kind: 'npc',
        text: '你既然路过这里，替我狠狠教训那群$R沙暴部队战士$B，带回$R7个艾伦尼士兵的身份牌$B作证！——拿来之后我有大用，重重有赏！',
      },
    ],
  },

  // #465 被污染的灵魂（深渊之关大厅 · 精灵神殿守卫者 -> 转生之关大厅同伴）
  {
    kind: 'create-offer-script',
    questId: 'quest-480',
    lines: [
      {
        kind: 'npc',
        text: '人类，神殿深处的结界已被黑暗侵蚀，五股狂暴的污染之灵正在各处关隘肆虐，连防御体系都陷入了失控。',
      },
      {
        kind: 'npc',
        text: '若你愿伸出援手，请肃清$R歌颂黑暗的禁书$B、$R古代的变种毒蜘蛛$B、$R背叛者的遗骸$B、$R无法控制的石巨人$B与$R邪恶的精灵弓手之蜡像$B，之后前往$R转生之关大厅$B向我的同伴复命。',
      },
      {
        kind: 'kiyan',
        text: '五个失控的魔物……明白了，清完后我会去转生之关大厅找他。',
      },
    ],
  },

  // #468 更新的料理方法（浓雾村庄 · 莫妮卡）
  {
    kind: 'create-offer-script',
    questId: 'quest-483',
    lines: [
      {
        kind: 'npc',
        text: '呀！我上次的创意大受启发，这回又研发出更厉害的新派浓汤配方啦——光靠普通肉类已经满足不了我的灵感了！',
      },
      {
        kind: 'npc',
        text: '去村庄西南边$R浓雾森林4$B的$R封印地下城3$B，帮我找$R黑纹蛆虫$B收集$R5个黑纹蛆虫的汁液$B吧！熬出来保证让你眼前一亮~',
      },
      {
        kind: 'kiyan',
        text: '……黑纹蛆虫的汁液熬汤？但愿待会儿别让我试吃。',
      },
    ],
  },

  // 传递补给品（罗尼恩村 · 艾伦尼追击队长）
  {
    kind: 'create-offer-script',
    questId: 'quest-230',
    lines: [
      {
        kind: 'npc',
        text: '帮我把这份$R补给品清单$B送到$R德普尼恩村商人协会$B的$S补给商$B那里，他会把补给品交给你的。',
      },
      {
        kind: 'kiyan',
        text: '知道了。',
      },
    ],
  },

  // 无耻的强盗（比奥利安草原 · 霍金斯）
  {
    kind: 'create-offer-script',
    questId: 'quest-225',
    lines: [
      {
        kind: 'npc',
        text: '那帮$R越狱犯$B在$R比奥利安草原4、5$B一带抢走了我们的货物！帮我抓捕他们并找回$R10个商团物品$B吧。',
      },
      {
        kind: 'kiyan',
        text: '知道了。',
      },
    ],
  },

  // 副作用（雪之精灵部落 · 兹德吉尔）
  {
    kind: 'create-offer-script',
    questId: 'quest-277',
    lines: [
      {
        kind: 'npc',
        text: '我的弟子$S艾塔琳$B喝错了药，变成了$R翅膀粘液怪$B……麻烦你拿着解毒剂去喂给她吧。',
      },
      {
        kind: 'kiyan',
        text: '知道了。',
      },
    ],
  },

  // 政变（烽火台 · 格尔尼斯）
  {
    kind: 'create-offer-script',
    questId: 'quest-478',
    lines: [
      {
        kind: 'npc',
        text: '喂，人类！$R烽火台2层$B那$R4名勇猛的白发哥布林战士$B老挡本大爷的路，替我干掉他们吧。',
      },
      {
        kind: 'kiyan',
        text: '……知道了。',
      },
    ],
  },

  // =========================================================================
  // 二、支线任务链（9 个，承接前置交付台词）
  // =========================================================================

  // #82 贝恩的暴行2（承接 complete:quest-93）
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-94',
    script: 'next:quest-93:quest-94',
    nodeId: 'accept',
    position: 'end',
    lines: [
      {
        kind: 'npc',
        actor: 'ben-s-butler-4af2836d',
        speaker: '贝恩的管家',
        text: '听清楚数目——$R4只黑色响尾蛇$B、$R6个红花仙人掌$B，一样都不能少。办妥了带回宅子里，霍斯的农具我自然还你。',
      },
      {
        kind: 'kiyan',
        text: '数目记下了。我带东西回来的时候，农具最好完好无损。',
      },
    ],
  },

  // #83 贝恩的暴行3（承接 complete:quest-94）
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-95',
    script: 'next:quest-94:quest-95',
    nodeId: 'accept',
    position: 'end',
    lines: [
      {
        kind: 'npc',
        actor: 'ben-s-butler-4af2836d',
        speaker: '贝恩的管家',
        text: '行吧，按约定把$R霍斯的农具$B给你。拿去还给$S霍斯$B吧。',
      },
      {
        kind: 'kiyan',
        text: '知道了。',
      },
    ],
  },

  // #149 巴文迪猎人-潘德利2（承接 complete:quest-162）
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-163',
    script: 'next:quest-162:quest-163',
    nodeId: 'accept',
    position: 'end',
    lines: [
      {
        kind: 'npc',
        actor: 'bounty-hunter-clint-e88c2f99',
        speaker: '巴文迪猎人 克林特',
        text: '这次的悬赏可比荒野魔物棘手得多——躲在$R红帽盗贼团山寨$B的$R大盗贼格尼斯$B，还有潜伏在$R警卫哨所2层$B的$R被揭露的帝国间谍多哈莫尔$B。',
      },
      {
        kind: 'npc',
        actor: 'bounty-hunter-clint-e88c2f99',
        speaker: '巴文迪猎人 克林特',
        text: '替我把这两个祸害一并除掉，再回来找我领赏！',
      },
    ],
  },

  // #159 托尼的谢礼（承接 complete:quest-172）
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-173',
    script: 'next:quest-172:quest-173',
    nodeId: 'accept',
    position: 'end',
    lines: [
      {
        kind: 'npc',
        actor: 'tony-bf373568',
        speaker: '托尼',
        text: '是$S露西$B写给我的信！嘿嘿……我也想送她一份回礼，听说$R哈怒恩丛林$B到处开满了$R雏菊$B。',
      },
      {
        kind: 'npc',
        actor: 'tony-bf373568',
        speaker: '托尼',
        text: '哥哥，城外有魔物我不敢一个人去，能帮我摘$R3朵雏菊$B回来吗？拜托了！',
      },
      {
        kind: 'kiyan',
        text: '行，顺路替你摘几朵回来。',
      },
    ],
  },

  // #160 给露西的礼物（承接 complete:quest-173）
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-174',
    script: 'next:quest-173:quest-174',
    nodeId: 'accept',
    position: 'end',
    lines: [
      {
        kind: 'npc',
        actor: 'tony-bf373568',
        speaker: '托尼',
        text: '我把它们扎成$R雏菊束$B了！可、可是我一见着$S露西$B就紧张得说不出话……哥哥，能再帮我把花束送给她吗？',
      },
      {
        kind: 'kiyan',
        text: '好人做到底吧，拿来。',
      },
    ],
  },

  // #218 寻找补给品的材料（承接 complete:quest-230）
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-232',
    script: 'next:quest-230:quest-232',
    nodeId: 'accept',
    position: 'end',
    lines: [
      {
        kind: 'npc',
        actor: 'deponin-s-supply-chief-d3772532',
        speaker: '德普尼恩 补给品商人',
        text: '要是急着再配一批，去$R德普尼恩西部$B打$R丛林蜘蛛$B，收集$R4个丛林蜘蛛的毒针$B回来给我。',
      },
      {
        kind: 'kiyan',
        text: '知道了。',
      },
    ],
  },

  // #219 传递补给品（承接 complete:quest-232）
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-233',
    script: 'next:quest-232:quest-233',
    nodeId: 'accept',
    position: 'end',
    lines: [
      {
        kind: 'npc',
        actor: 'deponin-s-supply-chief-d3772532',
        speaker: '德普尼恩 补给品商人',
        text: '$R补给品$B已经配好了，赶紧送到$R罗尼恩村$B交给$S艾伦尼追击队长$B吧。',
      },
      {
        kind: 'kiyan',
        text: '知道了。',
      },
    ],
  },

  // #267 皮肤保养（承接 complete:quest-280）
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-281',
    script: 'next:quest-280:quest-281',
    nodeId: 'accept',
    position: 'end',
    lines: [
      {
        kind: 'npc',
        actor: 'beatrice-d4103820',
        speaker: '贝雅特丽',
        text: '咔咔！才刚擦了仙人掌油就亮得晃眼，要是再敷上$R冰霜毒蜘蛛的蛋$B，全雪原肯定没人比我更水嫩啦！',
      },
      {
        kind: 'npc',
        actor: 'beatrice-d4103820',
        speaker: '贝雅特丽',
        text: '顺手再帮帮我嘛~快去$R清霜平原$B找$R冰霜毒针蜘蛛$B，再帮我弄$R4个冰霜毒蜘蛛的蛋$B回来！',
      },
      {
        kind: 'kiyan',
        text: '……拿毒蜘蛛的蛋敷脸？行吧，给钱就行。',
      },
    ],
  },

  // #286 精灵之树的委托（承接 complete:quest-236）
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-300',
    script: 'next:quest-236:quest-300',
    nodeId: 'accept',
    position: 'end',
    lines: [
      {
        kind: 'npc',
        actor: 'spiritual-tree-fc28bf35',
        speaker: '精灵之树',
        text: '哎哟，难得来几个会动弹的客人~正好帮我这$S老树桩$B个忙，把$R永恒之森结界1$B里欺负小幼苗的$R4只凶恶的熊$B赶跑吧！',
      },
      {
        kind: 'kiyan',
        text: '顺路的事。先替你清掉就是。',
      },
    ],
  },

  // =========================================================================
  // 三、空接取脚本彩蛋支线（1 个）
  // =========================================================================

  // #473 亲~我需要你的评论~（帝国首都 · 八婆 露娜）
  {
    kind: 'insert-node-dialogue',
    questId: 'quest-489',
    script: 'offer:quest-489',
    nodeId: 'start-popup',
    position: 'before-quest-popup',
    lines: [
      {
        kind: 'npc',
        actor: 'busybody-luna',
        speaker: '八婆 露娜',
        text: '嗨~路过的帅哥等等呀！我叫$S露娜$B，悄悄告诉你个小秘密——眼前这个世界其实是基于艾诺迪亚4的$R同人作品$B，可不是官方游戏哦~',
      },
      {
        kind: 'npc',
        actor: 'busybody-luna',
        speaker: '八婆 露娜',
        text: '我的B站网名是$S夏日的晚风踩着云朵$B！要是玩得开心，或者有什么想吐槽的，欢迎随时来聊聊你的评价呀~',
      },
      {
        kind: 'kiyan',
        text: '……同人作品？虽然听不太明白你在说什么，不过评价的话，我记下了。',
      },
    ],
  },
];
