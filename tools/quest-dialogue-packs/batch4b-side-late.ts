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
        actor: 'berkel-soldier-4e2d15b4',
        speaker: '贝勒塞士兵',
        text: '喂，那位佣兵！黑帽盗贼团的残余还在据点门口乱窜，我们关口人手抽不开身。',
      },
      {
        kind: 'npc',
        actor: 'berkel-soldier-4e2d15b4',
        speaker: '贝勒塞士兵',
        text: '替我清理掉十五个吧，驻军悬赏五银十铜马上结算！',
      },
      {
        kind: 'kiyan',
        text: '杀散兵没完没了。把聚在根据地门口带头的解决掉，剩下的自然会散。',
      },
      {
        kind: 'npc',
        actor: 'berkel-soldier-4e2d15b4',
        speaker: '贝勒塞士兵',
        text: '只要他们不再靠近关口就行！拜托了！',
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
        actor: 'adventurer-simon-a81b6e1f',
        speaker: '塞尔文',
        text: '哼，真正的冒险家讲究的是不屈的意志！我站在这儿可不是怕了，是在观察洞口风向！',
      },
      {
        kind: 'npc',
        actor: 'adventurer-simon-a81b6e1f',
        speaker: '塞尔文',
        text: '只是前面洞口那些巨针蚊子和石灰质粘液怪太碍脚了。既然碰上了，你先替我把洞口清出一条路，我马上昂首挺胸走进去！',
      },
      {
        kind: 'kiyan',
        text: '（...腿都在抖了还嘴硬。）',
      },
      {
        kind: 'kiyan',
        text: '正好要进洞，顺路。',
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
        actor: 'lawrence-f5eb5c6d',
        speaker: '罗林斯',
        text: '妙极了！热风掠过峡谷的刹那，一首传世诗篇正从我胸口喷涌而出！',
      },
      {
        kind: 'npc',
        actor: 'lawrence-f5eb5c6d',
        speaker: '罗林斯',
        text: '只差最后一点野性的实感，帮我去卢安克峡谷2斩三片新鲜的食人花叶子回来吧！拿来之后，我立刻把新作献给你！',
      },
      {
        kind: 'kiyan',
        text: '（...真是个怪人。反正要去峡谷2。）',
      },
      {
        kind: 'kiyan',
        text: '顺路。三片，记下了。',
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
        actor: 'village-man-389',
        speaker: '村里的男人',
        text: '听说你要去黑帽盗贼团的仓库找补给品？太巧了！那帮没眼光的混蛋前几天把我珍藏的五箱宝石也搬走了！',
      },
      {
        kind: 'npc',
        actor: 'village-man-389',
        speaker: '村里的男人',
        text: '你翻仓库的时候顺带帮我找回来吧，酬金绝对让你满意！',
      },
      {
        kind: 'kiyan',
        text: '正好去仓库。看到了就带回来。',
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
        actor: 'oogle-researcher-10d39548',
        speaker: '眼球怪研究者',
        text: '哎呀，你这身手一看就利落！姐姐我缸里那两只眼球怪最近蔫头耷脑的，急需一只活蹦乱跳的新伙伴陪它们做研究！',
      },
      {
        kind: 'npc',
        actor: 'oogle-researcher-10d39548',
        speaker: '眼球怪研究者',
        text: '去德普尼恩南边的眼球怪栖息地1，帮我活捉一只回来吧。别打死了，把它们收拾得没力气再装袋，姐姐重重有赏！',
      },
      {
        kind: 'kiyan',
        text: '（拿那种黏糊糊的东西当宝贝...）',
      },
      {
        kind: 'kiyan',
        text: '知道了。抓一只活的。',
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
        actor: 'spania-f98b4640',
        speaker: '司法尼亚',
        text: '我是警卫队负责后勤的司法尼亚。前线巡逻损耗太大，战士们手里的木盾冻脆了，扛不住魔兽冲撞。',
      },
      {
        kind: 'npc',
        actor: 'spania-f98b4640',
        speaker: '司法尼亚',
        text: '白色山谷2东南边的冰之要塞深处，盘着一只体格最大的冰弹乌龟。普通小龟的壳太薄，只有它背上那层老甲能拆出三块盾坯。替我取回来吧，报酬和装备都备好了。',
      },
      {
        kind: 'kiyan',
        text: '知道了。冰之要塞，顺路。',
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
        actor: 'beatrice-d4103820',
        speaker: '贝雅特丽',
        text: '咳哦，小声点，别让磨坊里那个老糊涂听见！寒风吹得我脸都快起皮了，女人哪能真糙成树皮！',
      },
      {
        kind: 'npc',
        actor: 'beatrice-d4103820',
        speaker: '贝雅特丽',
        text: '永恒严冬湿地入口东边长着最肥的雪花仙人掌，里头的油涂脸最润。帮我弄五份回来，我有私房钱答谢你！',
      },
      {
        kind: 'kiyan',
        text: '知道了。顺路。',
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
        actor: 'largal-8104ad1c',
        speaker: '拉罗格',
        text: '嘘，小声点！部落里那些精灵只懂啃果子喝冷露，哪识得真正的野味！',
      },
      {
        kind: 'npc',
        actor: 'largal-8104ad1c',
        speaker: '拉罗格',
        text: '前头净化之洞1里有白条蝙蝠和含露的蛆虫，帮我悄悄活捉各一只回来！要活的，死肉太柴！千万别往部落里说！',
      },
      {
        kind: 'kiyan',
        text: '（...蝙蝠配蛆虫。）',
      },
      {
        kind: 'kiyan',
        text: '各一只活的。知道了。',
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
        actor: 'story-sailen-81e5bc90',
        speaker: '塞伊莲',
        text: '喂，等一下！好不容易遇上不怕虫子的人类，能再帮我采一点香甜的蜜汁吗？',
      },
      {
        kind: 'kiyan',
        text: '（刚被蜘蛛追着喊救命，转头就惦记吃蜜...）',
      },
      {
        kind: 'npc',
        actor: 'story-sailen-81e5bc90',
        speaker: '塞伊莲',
        text: '就在这片林子角落里挂着两窝蜜蜂的蜂窝，替我敲下来带一份新鲜蜜汁回来就行，不会让你白跑的！',
      },
      {
        kind: 'kiyan',
        text: '知道了。',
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
        actor: 'murphy-0ab6d138',
        speaker: '莫飞',
        text: '哈啊...干嘛那么卖力啊，多累啊...可我卷烟的叶子抽光了，连这点乐子都没了。',
      },
      {
        kind: 'npc',
        actor: 'murphy-0ab6d138',
        speaker: '莫飞',
        text: '浓雾森林2那只大个头食人雪花怪守着最好的一丛嫩叶，我可懒得跟它耗。你顺路替我拿三片回来吧，报酬少不了。',
      },
      {
        kind: 'kiyan',
        text: '顺路。知道了。',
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
        actor: 'monica-5a307cb2',
        speaker: '莫妮卡',
        text: '村里那几样老菜我吃腻了，最近想试试新料理。',
      },
      {
        kind: 'npc',
        actor: 'monica-5a307cb2',
        speaker: '莫妮卡',
        text: '北边封印地下城2有吸血蝙蝠，帮我弄五份吸血蝙蝠的肉回来吧，报酬不会少。',
      },
      {
        kind: 'kiyan',
        text: '（...拿蝙蝠做菜。）知道了。',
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
        actor: 'healer-franz-478',
        speaker: '医生 法兰兹',
        text: '诊所的缝合针见底了，这里又没处补货。',
      },
      {
        kind: 'npc',
        actor: 'healer-franz-478',
        speaker: '医生 法兰兹',
        text: '浓雾森林3一带的针鳞蜘蛛身上长着细韧的针刺，消毒后正好能应急。顺路的话帮我带七根回来吧，酬劳照付。',
      },
      {
        kind: 'kiyan',
        text: '知道了。',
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
        actor: 'helen-2181687e',
        speaker: '赫尔兰',
        text: '烦死人了！浓雾森林1村口那群白色毒针蚊子，这几晚嗡嗡叫得我一宿没合眼！',
      },
      {
        kind: 'npc',
        actor: 'helen-2181687e',
        speaker: '赫尔兰',
        text: '看你身手不错，出村顺手把村口那一群清掉吧，让我睡个安稳觉！',
      },
      {
        kind: 'kiyan',
        text: '知道了。',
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
        actor: 'milriah-2e303d53',
        speaker: '米莉儿',
        text: '最近帝国跟艾伦尼气氛紧张，身子骨可不能垮！我打听到一道补气血的蛇肉汤方子，听说喝了力气大得连女军考核都过得了！',
      },
      {
        kind: 'npc',
        actor: 'milriah-2e303d53',
        speaker: '米莉儿',
        text: '帮我去南边哈怒恩丛林1抓几条肥丛林蛇，带七份蛇肉回来吧。我以前备考囤的三盏神灯和钱全当报酬送你！',
      },
      {
        kind: 'kiyan',
        text: '知道了。',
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
        actor: 'rich-roderick-f77d4714',
        speaker: '大富豪 罗德利',
        text: '岂有此理！帝国首都小巷里那帮贝勒塞警卫兵和弓手，光天化日抢走了我家的五枚家族铸币！',
      },
      {
        kind: 'kiyan',
        text: '为什么不找治安官。',
      },
      {
        kind: 'npc',
        actor: 'rich-roderick-f77d4714',
        speaker: '大富豪 罗德利',
        text: '咳...找他们更麻烦。帮我去小巷3把钱袋追回来吧，五银酬劳少不了你的。',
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
        actor: 'mountaineer-vermont-7b536a86',
        speaker: '登山爱好者 波文多',
        text: '救、救命啊！好汉留步！我本来是来爬石山的，刚想下山，坡口全被野鼠和粘液怪堵死了！',
      },
      {
        kind: 'kiyan',
        text: '腿都在抖，怎么爬上来的。',
      },
      {
        kind: 'npc',
        actor: 'mountaineer-vermont-7b536a86',
        speaker: '登山爱好者 波文多',
        text: '先别问了！帮我把下山坡口那几只魔物清开吧，身上的钱和药水都给你！',
      },
      {
        kind: 'kiyan',
        text: '（...满身酒味。）待着别动。',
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
        actor: 'patriot-ludwig-06b864bb',
        speaker: '爱国者 鲁德比',
        text: '太可恨了！艾伦尼的沙暴部队居然敢踏进帝国的林子！',
      },
      {
        kind: 'npc',
        actor: 'patriot-ludwig-06b864bb',
        speaker: '爱国者 鲁德比',
        text: '前面艾多伦丛林2有支巡逻队，替我收拾掉他们，把七块艾伦尼士兵的身份牌全带回来作证！重重有赏！',
      },
      {
        kind: 'kiyan',
        text: '顺路。知道了。',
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
        actor: 'monica-5a307cb2',
        speaker: '莫妮卡',
        text: '正好，我新琢磨出一道浓汤，就差最关键的一味料。',
      },
      {
        kind: 'npc',
        actor: 'monica-5a307cb2',
        speaker: '莫妮卡',
        text: '西南边浓雾森林4的封印地下城3里有黑纹蛆虫，帮我装五份黑纹蛆虫的汁液回来吧，熬好请你喝第一碗！',
      },
      {
        kind: 'kiyan',
        text: '（...拿蛆虫汁液熬汤。）知道了。',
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
        actor: 'street-vendor-hawkins-6e10848d',
        speaker: '霍金斯',
        text: '太惨了！越狱犯冲进营地，把整批商团物资都抢去比奥利安草原5了！',
      },
      {
        kind: 'npc',
        actor: 'street-vendor-hawkins-6e10848d',
        speaker: '霍金斯',
        text: '这位大人，帮我夺回来吧！只要货回手，我店里的东西统统便宜卖给您，酬劳也照付！',
      },
      {
        kind: 'kiyan',
        text: '比奥利安草原5。顺路，我去看看。',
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
        actor: 'kernaks-1891ef9c',
        speaker: '格尔尼斯',
        text: '喂，人类！二楼那个疯疯癫癫的白发哥布林头目霸占队长位子太久了。',
      },
      {
        kind: 'npc',
        actor: 'kernaks-1891ef9c',
        speaker: '格尔尼斯',
        text: '替我上楼解决那只癫疯的白发哥布林战士，藏起来的五瓶好药水全归你！',
      },
      {
        kind: 'kiyan',
        text: '顺路。知道了。',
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
        text: '想要回霍斯的农具，就拿等价的东西来换。',
      },
      {
        kind: 'npc',
        actor: 'ben-s-butler-4af2836d',
        speaker: '贝恩的管家',
        text: '听清楚数目，去潘德利南部活捉一条黑色响尾蛇，再采两株活的红花仙人掌。一样都不能少。',
      },
      {
        kind: 'kiyan',
        text: '一条黑响尾蛇，两株红花仙人掌。记下了。我回来时，农具最好完好无损。',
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
        text: '快拿走！行吧，按约定把霍斯的农具给你。拿去还给霍斯吧。',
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
        text: '是露西写给我的信！嘿嘿...我也想回她一份礼物，听说城外哈怒恩丛林1入口边开着白雏菊。',
      },
      {
        kind: 'npc',
        actor: 'tony-bf373568',
        speaker: '托尼',
        text: '哥哥，城外有蛇我一个人不敢过去，能帮我摘三朵回来吗？',
      },
      {
        kind: 'kiyan',
        text: '三朵。在这儿等着。',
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
        text: '我把它们扎成雏菊束了！可我一见露西就紧张得说不出话...哥哥，再帮我把花束送给她行吗？',
      },
      {
        kind: 'kiyan',
        text: '...拿来。',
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
        text: '按账本说，罗尼恩村的配额早就发过了，公库不能重复出货。要急着再配一批应急补给，缺解毒用的蜘蛛毒针。',
      },
      {
        kind: 'npc',
        actor: 'deponin-s-supply-chief-d3772532',
        speaker: '德普尼恩 补给品商人',
        text: '德普尼恩西部盘着一只体格最大的猛毒丛林蜘蛛，它的毒囊够厚，摘下来正好抵四根毒针。你去一趟吧。',
      },
      {
        kind: 'kiyan',
        text: '德普尼恩西部。知道了。',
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
        text: '咔咔！才刚擦了仙人掌油就亮得晃眼，要是再敷上冰霜毒蜘蛛的蛋，全雪原肯定没人比我更水嫩啦！',
      },
      {
        kind: 'npc',
        actor: 'beatrice-d4103820',
        speaker: '贝雅特丽',
        text: '顺手再帮帮我嘛~去清霜平原找冰霜毒针蜘蛛，再弄四个冰霜毒蜘蛛的蛋回来！',
      },
      {
        kind: 'kiyan',
        text: '（...拿毒蜘蛛的蛋敷脸。）知道了。',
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
        text: '对了，难得遇上身手利落的客人。东边幼苗那儿来了两头凶恶的熊总欺负小家伙，我挪不动树根，替我赶跑它们吧。',
      },
      {
        kind: 'npc',
        actor: 'spiritual-tree-fc28bf35',
        speaker: '精灵之树',
        text: '办完也不用专门绕回来，整片林子的根都连着我呢。',
      },
      {
        kind: 'kiyan',
        text: '顺路。我去处理。',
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
