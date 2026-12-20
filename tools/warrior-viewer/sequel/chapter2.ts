import type { SequelQuest } from './types.ts';

export const CHAPTER2_QUESTS: readonly SequelQuest[] = [
  // =========================================================================
  // 第一幕 · 潜入首都（#S15～#S20）
  // =========================================================================
  {
    id: 'seq-15',
    order: 15,
    chapter: 'ch2',
    actTitle: '第一幕 · 潜入首都',
    title: '进城之路',
    kind: 'main',
    gameplayType: '分支潜入 / 遭遇战',
    acceptCondition: '「新圣女册封」交付后自动接取',
    goals: [
      '抵达潘德利南部区域，探查帝国首都外围戒严情况',
      '沿红帽盗贼团头领提供的走私暗道潜入，或硬闯帝国首都地下水道',
      '潜入帝国首都小巷1',
    ],
    maps: [
      '潘德利南部区域',
      '走私用秘密通道1',
      '走私用秘密通道2',
      '帝国首都地下水道',
      '帝国首都小巷1',
    ],
    delivery: '抵达帝国首都小巷1入口处',
    description:
      '帝国已向艾伦尼宣战，首都城门戒严森严。你必须与卡娜、鑫迪设法避开正门盘查，潜入帝国首都。',
    summary:
      '承接第一章末尾情报，三人自雪原南下潜入戒严中的帝国首都。触发前期「走私用秘密洞穴」处置贝恩的传闻小回响，以及「刺杀盗贼团首领」放生与灭口的大分流。',
    callbacks: [
      '前期插桩「刺杀盗贼团首领」：放走红帽盗贼团头领则由头领现身带路走私暗道；杀死则必须硬闯帝国首都地下水道连战两场',
      '前期插桩「走私用秘密洞穴」：对贝恩打晕或灭口，决定关口外过路商人的闲谈内容',
      '原版「前往帝国首都」：昔日凯恩护送尤希娅走过正门，四十天后却只能从暗处潜回',
    ],
    assetChecks: [
      '复用潘德利南部区域、走私用秘密通道1/2、帝国首都小巷1既有地图',
      '杀死头领分支需新增或复用地下水道场景（帝国首都地下水道）与铁栅开关摆放',
      '确认红帽盗贼团头领立绘与行走图可复用原版德罗斯高原首领资源',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '戒严的城门',
        map: '潘德利南部区域',
        cast: ['凯恩', '卡娜', '鑫迪', '过路商人', '贝勒塞卫兵'],
        trigger: '抵达帝国首都外围关口附近',
        blocks: [
          {
            kind: 'screen',
            text: '瑟林湖一战过去四十余日。帝国与艾伦尼战火已起。三人自雪原南下抵达帝国首都外围时，距册封仪式只剩三日。',
          },
          {
            kind: 'direction',
            text: '镜头切入潘德利南部区域北口。贝勒塞卫兵守在路障前盘查行人，凯恩、卡娜、鑫迪停在石墙一侧。',
          },
          {
            kind: 'dialogue',
            speaker: '贝勒塞卫兵',
            text: '站住！没有审问院盖印的通行文书，一律不准进城！',
          },
          {
            kind: 'dialogue',
            speaker: '过路商人',
            text: '大人，前些天还能凭行商牌子进去的……',
          },
          {
            kind: 'dialogue',
            speaker: '贝勒塞卫兵',
            text: '新圣女册封大典在即，前线逃兵又到处乱窜。再多嘴，连你也押去审问所。',
          },
          {
            kind: 'direction',
            text: '过路商人退回南侧，与身旁同伴交谈。',
          },
          {
            kind: 'branch',
            condition: '前期「走私用秘密洞穴」选择打晕贝恩（留其活口）',
            note: '潘德利贝恩处置结果的小回响，仅由过路商人两句带过，不喧宾夺主。',
            blocks: [
              {
                kind: 'dialogue',
                speaker: '过路商人',
                text: '早知道就不绕潘德利了。先前囤粮盘剥村子的贝恩，前阵子被人打晕扔在通道里，早被乡民赶出了村。',
              },
              {
                kind: 'dialogue',
                speaker: '过路商人',
                text: '没了贝恩坐地起价，乡下倒是松快了，可首都这阵仗，怕是要出大事。',
              },
            ],
            otherwise: [
              {
                kind: 'dialogue',
                speaker: '过路商人',
                text: '潘德利那边的商路也断得差不多了。村里管粮仓的贝恩死在了秘密通道里，连凶手都没找着。',
              },
              {
                kind: 'dialogue',
                speaker: '过路商人',
                text: '兵荒马乱的，连乡下都开始死人。咱们还是早点往南退吧。',
              },
            ],
          },
          {
            kind: 'direction',
            text: '卡娜望了一眼北口路障，退回墙边。',
          },
          {
            kind: 'dialogue',
            speaker: '卡娜',
            text: '正门全是贝勒塞的人，审问院祭司也在城楼上盯着。硬闯只会打草惊蛇。',
          },
          {
            kind: 'dialogue',
            speaker: '鑫迪',
            text: '以前还有一条从潘德利通往城内的走私洞道，不过入口多半早被封了。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '去通道口看看。',
          },
        ],
      },
      {
        phase: 'during',
        title: '暗道或水道',
        map: '走私用秘密通道1 / 帝国首都地下水道',
        cast: ['凯恩', '卡娜', '鑫迪', '红帽盗贼团头领', '贝勒塞巡逻兵'],
        trigger: '抵达潘德利南部秘密通道入口',
        blocks: [
          {
            kind: 'branch',
            condition: '前期「刺杀盗贼团首领」选择放过红帽盗贼团头领',
            note: '放生线：红帽头领嘴硬强调当年潘德利早已各不相欠，只是借戒严断粮放行反贝勒塞的人，贴合原版性格并埋下第四章终战助阵伏笔。',
            blocks: [
              {
                kind: 'direction',
                text: '三人刚靠近秘密通道入口，几道身影从石柱后走出，为首的红帽盗贼团头领抬手拦住部下。',
              },
              {
                kind: 'dialogue',
                speaker: '红帽盗贼团头领',
                text: '站住。这条道现在归我们管。',
              },
              {
                kind: 'dialogue',
                speaker: '红帽盗贼团头领',
                text: '慢着，这张脸……是你？',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '红帽盗贼团。',
              },
              {
                kind: 'dialogue',
                speaker: '红帽盗贼团头领',
                text: '潘德利那回我就说过，救命的账咱俩早就各不相欠了。',
              },
              {
                kind: 'dialogue',
                speaker: '红帽盗贼团头领',
                text: '不过现在城里戒严断粮，我这条道只放跟贝勒塞对着干的人。跟我来。',
              },
              {
                kind: 'dialogue',
                speaker: '卡娜',
                text: '首都封成这样，你们还守在这儿干什么？',
              },
              {
                kind: 'dialogue',
                speaker: '红帽盗贼团头领',
                text: '越是戒严，城里穷人越买不到药和粮。旧道早被卫兵堵死了，我们另挖了条岔道，直通首都小巷。',
              },
              {
                kind: 'direction',
                text: '转场至走私用秘密通道2。中途遭遇一小队误入岔道的贝勒塞巡逻兵。',
              },
              {
                kind: 'narration',
                text: '前方出现了一队贝勒塞巡逻兵。',
              },
              {
                kind: 'direction',
                text: '轻度遭遇战开始。红帽盗贼团头领协助阻敌，战后众人抵达出口暗梯。',
              },
              {
                kind: 'dialogue',
                speaker: '红帽盗贼团头领',
                text: '爬上去就是首都小巷。城里到处是逃兵和审问院的眼线，你们自己当心。',
              },
              {
                kind: 'dialogue',
                speaker: '红帽盗贼团头领',
                text: '往后城外用得着人手，往德罗斯高原递个信。贝勒塞的账，我还没跟他们算完。',
                note: '埋下第四章终战率众驰援的伏笔；凯恩不补客套尾句。',
              },
            ],
            otherwise: [
              {
                kind: 'direction',
                text: '秘密通道入口已被石块与铁栅彻底封死。',
              },
              {
                kind: 'narration',
                text: '秘密通道入口已被彻底封死。',
              },
              {
                kind: 'dialogue',
                speaker: '卡娜',
                text: '路断了。城墙西侧有排污用的地下水道，没有别的办法，只能硬闯。',
              },
              {
                kind: 'direction',
                text: '转场至帝国首都地下水道。暗渠中盘踞着成群水道魔物与把守闸门的贝勒塞巡检兵。',
              },
              {
                kind: 'narration',
                text: '驻守地下水道闸门的贝勒塞士兵发现了闯入者。',
              },
              {
                kind: 'dialogue',
                speaker: '贝勒塞巡逻兵',
                text: '是艾伦尼的探子！关死铁闸，一个都别放过！',
              },
              {
                kind: 'direction',
                text: '第一场锁区遭遇战开始。击败巡检兵后拉下闸门开关，推进至水道深段再迎战重甲守卫与水道魔物。',
              },
              {
                kind: 'narration',
                text: '扳下开关，闸门打开了。',
              },
              {
                kind: 'direction',
                text: '第二场遭遇战结束，鑫迪推开出口铁栅。',
              },
              {
                kind: 'dialogue',
                speaker: '卡娜',
                text: '总算爬出来了。走吧，别在水道口耗着。',
              },
            ],
          },
        ],
      },
      {
        phase: 'complete',
        title: '戒严之城',
        map: '帝国首都小巷1',
        cast: ['凯恩', '卡娜', '鑫迪'],
        blocks: [
          {
            kind: 'direction',
            text: '三人从暗处出口步入帝国首都小巷1。街面冷清，远处响起卫兵换防的哨声。',
          },
          {
            kind: 'dialogue',
            speaker: '鑫迪',
            text: '街上几乎没人了。城里的气氛，比开战前沉得多。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '先去黑暗教团礼堂旧址。',
          },
          {
            kind: 'dialogue',
            speaker: '卡娜',
            text: '你确定那里还有活人？帝国早下过清剿令，别一头扎进陷阱里。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '看了才知道。',
          },
        ],
      },
    ],
  },

  {
    id: 'seq-16',
    order: 16,
    chapter: 'ch2',
    actTitle: '第一幕 · 潜入首都',
    title: '小巷里的逃兵',
    kind: 'main',
    gameplayType: '调查 / 遭遇战',
    acceptCondition: '「进城之路」交付后自动接取',
    goals: [
      '查看帝国首都小巷1的审问处告示牌',
      '穿过帝国首都小巷2，击退劫掠居民的帝国逃兵',
      '在帝国首都小巷3与躲藏的逃兵贝思金对话',
    ],
    maps: ['帝国首都小巷1', '帝国首都小巷2', '帝国首都小巷3'],
    delivery: '在帝国首都小巷3与贝思金交谈',
    description:
      '帝国首都小巷如今沦为前线逃兵的藏身地。穿过小巷前往教团旧址，留意街上的告示与动静。',
    summary:
      '在告示牌前兑现第一章「营地里的俘虏」全救与只救鑫迪的回响；随后在小巷中撞见抢掠居民的逃兵群，救下险些遇险的街坊并认出拉宾斯苦寻的大哥贝思金，自然盘活原版终局支线「街边的小混混」与「巴斯金的项链」。',
    callbacks: [
      '第一章「营地里的俘虏」：全救艾伦尼俘虏则告示通缉越狱俘虏并传闻他们已加入反抗；只救鑫迪则告示宣判剩余俘虏已被处刑',
      '原版终局支线「街边的小混混」：首都小巷逃兵泛滥、米莉儿忧心治安的直接背景',
      '原版终局支线「巴斯金的项链」：拉宾斯一直在寻找的大哥贝思金（原版亦译作巴斯金）现身',
    ],
    assetChecks: [
      '帝国首都小巷1新增审问处告示牌可交互物件',
      '帝国首都小巷2摆放米莉儿（复用原版NPC）与逃兵敌人配置',
      '贝思金复用破旧帝国士兵/逃兵NPC外观',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '审问处告示',
        map: '帝国首都小巷1',
        cast: ['凯恩', '卡娜', '鑫迪', '帝国市民'],
        trigger: '调查帝国首都小巷1墙边的告示牌',
        blocks: [
          {
            kind: 'direction',
            text: '卡娜停在一块贴满文书的告示牌前。',
          },
          {
            kind: 'branch',
            condition: '第一章「营地里的俘虏」选择救出全部艾伦尼俘虏',
            note: '第一章选择回响：全救线带来难得的希望与盟友势头，也为第四章终战俘虏助阵铺垫。',
            blocks: [
              {
                kind: 'narration',
                text: '告示上印着审问处的紧急通缉令：前线营地十余名艾伦尼俘虏集体脱逃。',
              },
              {
                kind: 'dialogue',
                speaker: '帝国市民',
                text: '听从北边逃回来的商队说，那批俘虏已经翻过界山，和艾伦尼残军汇合了。',
              },
              {
                kind: 'dialogue',
                speaker: '鑫迪',
                text: '太好了。他们活下来了。',
              },
              {
                kind: 'dialogue',
                speaker: '卡娜',
                text: '哼，算你那天没白替这帮笨蛋冒风险。别愣着了，巡逻队过来了。',
              },
            ],
            otherwise: [
              {
                kind: 'narration',
                text: '告示上印着审问处的处决通告：前线营地剩余艾伦尼战俘已于前日尽数处刑。',
              },
              {
                kind: 'dialogue',
                speaker: '鑫迪',
                text: '……',
              },
              {
                kind: 'dialogue',
                speaker: '卡娜',
                text: '十几个活人，说杀就杀光了。',
              },
              {
                kind: 'dialogue',
                speaker: '卡娜',
                text: '先救圣女。其余的债，以后再算。',
              },
            ],
          },
        ],
      },
      {
        phase: 'during',
        title: '逃兵巢穴',
        map: '帝国首都小巷2',
        cast: ['凯恩', '卡娜', '鑫迪', '米莉儿', '帝国逃兵'],
        trigger: '进入帝国首都小巷2中段',
        blocks: [
          {
            kind: 'direction',
            text: '前方巷口，几名穿着残破军服的帝国逃兵围堵在民宅门前，米莉儿退在门边。',
          },
          {
            kind: 'dialogue',
            speaker: '帝国逃兵',
            text: '老实把干粮交出来！我们在前线替首都卖命，现在讨口饭吃怎么了？',
          },
          {
            kind: 'dialogue',
            speaker: '米莉儿',
            text: '我已经没有存粮了！你们快走吧，城里巡逻队马上过来了！',
          },
          {
            kind: 'dialogue',
            speaker: '帝国逃兵',
            text: '巡逻队？他们全调去广场搭高台备仪式了，谁管你们这破巷子！',
          },
          {
            kind: 'dialogue',
            speaker: '帝国逃兵',
            text: '喂，那边三个！多管闲事找死吗？',
          },
          {
            kind: 'narration',
            text: '凶恶的帝国逃兵围了过来。',
          },
          {
            kind: 'direction',
            text: '遭遇战开始。击败逃兵后，其余逃兵四散退入深巷。',
          },
          {
            kind: 'dialogue',
            speaker: '米莉儿',
            text: '谢谢你们。战争一打起来，小巷里全是这样跑回来的逃兵，街坊们连门都不敢出。',
          },
          {
            kind: 'dialogue',
            speaker: '米莉儿',
            text: '前面拐角还缩着一个，瞧着倒不像跟着抢东西的。你们当心些。',
          },
        ],
      },
      {
        phase: 'complete',
        title: '巷角的旧人',
        map: '帝国首都小巷3',
        cast: ['凯恩', '卡娜', '鑫迪', '贝思金'],
        blocks: [
          {
            kind: 'direction',
            text: '帝国首都小巷3墙角坐着一名穿着破旧帝国军服的逃兵。见凯恩走近，他立刻往后缩。',
          },
          {
            kind: 'dialogue',
            speaker: '贝思金',
            text: '别动手！我没抢街坊东西，也不是跟他们一伙的！',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '你不是审问院的人。',
          },
          {
            kind: 'dialogue',
            speaker: '贝思金',
            text: '我叫贝思金，原本在城里跟着师傅打首饰，开战后被硬抓去充了军。',
          },
          {
            kind: 'dialogue',
            speaker: '鑫迪',
            text: '你是逃回来的？家里就在城里？',
          },
          {
            kind: 'dialogue',
            speaker: '贝思金',
            text: '前线一溃败，长官自己先跑了，留我们这帮新兵垫后。我捡了条命逃回首都，可身上背着逃兵的罪名……',
          },
          {
            kind: 'dialogue',
            speaker: '贝思金',
            text: '我还有个弟弟叫拉宾斯，守着家里的首饰铺。我这副样子，哪敢回去见他。',
          },
        ],
      },
    ],
  },

  {
    id: 'seq-17',
    order: 17,
    chapter: 'ch2',
    actTitle: '第一幕 · 潜入首都',
    title: '不愿回家的兄长',
    kind: 'main',
    gameplayType: '剧情选择 / 护送遭遇战',
    acceptCondition: '「小巷里的逃兵」交付后自动接取',
    goals: [
      '决定是否带贝思金回到拉宾斯身边',
      '若选择带他回家，击退阻拦的逃兵同伙并护送至拉宾斯处',
      '前往帝国首都小巷4继续探路',
    ],
    maps: ['帝国首都小巷3', '帝国首都小巷4', '帝国首都'],
    delivery: '完成处置后抵达帝国首都小巷4出口',
    description:
      '贝思金因逃兵身份无颜见弟弟拉宾斯，想托你把随身旧物转交出去。由你决定带他回家，还是放任他留在小巷。',
    summary:
      '第二章第一个独立道德选择点。选择带贝思金回家会触发逃兵同伙灭口战并收获情义+1（记下带贝思金回家的选择），同时补齐终局支线「巴斯金的项链」中兄弟二人的去向；放任离开则暗+1。',
    callbacks: [
      '原版终局支线「巴斯金的项链」：贝思金的匠人旧物与拉宾斯的思兄执念',
      '第一章「兄长的信」：鑫迪也曾离开兄长十八年，此处以一句话轻触内心旧伤',
      '决定后日谈中拉宾斯兄弟是否团聚开店',
    ],
    assetChecks: [
      '帝国首都小巷4配置逃兵同伙遭遇战（仅带回分支触发）',
      '帝国首都外巷口摆放拉宾斯NPC（复用原版）',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '半枚旧坠',
        map: '帝国首都小巷3',
        cast: ['凯恩', '卡娜', '鑫迪', '贝思金', '帝国逃兵', '拉宾斯'],
        blocks: [
          {
            kind: 'direction',
            text: '贝思金取出一个旧项链挂坠。',
          },
          {
            kind: 'dialogue',
            speaker: '贝思金',
            text: '你既然进了城，能不能帮我把这个交给拉宾斯？就说我死在前线了。',
          },
          {
            kind: 'dialogue',
            speaker: '贝思金',
            text: '我要是回去，巡防队查上门，连他和首饰铺都会被当成窝藏逃兵抓起来。',
          },
          {
            kind: 'dialogue',
            speaker: '鑫迪',
            text: '躲着不回去，才真会让家里人悬一辈子心。',
            note: '呼应鑫迪与精灵队长十八年离散，平实克制不文青。',
          },
          {
            kind: 'choice',
            prompt: '怎么处置贝思金？',
            options: [
              {
                label: '带他回拉宾斯身边',
                effects: [
                  {
                    axis: 'bond',
                    delta: 1,
                    note: '护送贝思金与弟弟拉宾斯重逢',
                  },
                ],
                flagTag: 'baskin-returned',
                impactSummary:
                  '多一场逃兵同伙拦截战；兄弟重逢，补全终局任务开场对白并在后日谈携手重开首饰铺。',
                blocks: [
                  {
                    kind: 'dialogue',
                    speaker: '凯恩',
                    text: '东西自己交。起来。',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '贝思金',
                    text: '可外头那些跟我一起跑出来的逃兵不会放我走，他们怕我泄了藏身处……',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '凯恩',
                    text: '走。',
                  },
                  {
                    kind: 'direction',
                    text: '凯恩带贝思金行至帝国首都小巷4。三名手持武器的逃兵从两侧堵住去路。',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '帝国逃兵',
                    text: '贝思金！想一个人溜回家，把我们全卖给巡防队吗？',
                  },
                  {
                    kind: 'narration',
                    text: '逃兵同伙拦住了去路。',
                  },
                  {
                    kind: 'direction',
                    text: '遭遇战开始。击败拦截逃兵后，三人护送贝思金绕到拉宾斯首饰铺后门。贝思金敲了敲门，拉宾斯开门现身。',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '拉宾斯',
                    text: '大哥？！真的是你？！',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '贝思金',
                    text: '拉宾斯，对不起……我是逃回来的，怕连累你。',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '拉宾斯',
                    text: '说什么傻话！活着回来就好，快从后门进屋，别在外面站着！',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '贝思金',
                    text: '多谢你们。等这场仗打完，我们兄弟俩把首饰铺重开起来，一定给你打一条最好的项链。',
                  },
                ],
              },
              {
                label: '放任他离开',
                effects: [
                  {
                    axis: 'darkness',
                    delta: 1,
                    note: '冷漠旁观，任贝思金继续流落逃兵窄巷',
                  },
                ],
                flagTag: 'baskin-left',
                impactSummary:
                  '省去拦截战；贝思金隐入小巷深处，拉宾斯日后仍独自打听兄长下落。',
                blocks: [
                  {
                    kind: 'dialogue',
                    speaker: '凯恩',
                    text: '回不回去，是你自己的事。',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '贝思金',
                    text: '也是。你们看着还有更要紧的事要做，不该替我沾上麻烦。',
                  },
                  {
                    kind: 'direction',
                    text: '贝思金收回旧坠，退入小巷深处。',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '卡娜',
                    text: '走吧。天黑前得赶到礼堂旧址。',
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        phase: 'complete',
        title: '夜色渐深',
        map: '帝国首都小巷4',
        cast: ['凯恩', '卡娜', '鑫迪'],
        blocks: [
          {
            kind: 'direction',
            text: '三人避开主街火把，沿墙影转向北侧的帝国首都小巷5。',
          },
          {
            kind: 'narration',
            text: '前方就是通往黑暗教团礼堂旧址的隐秘入口。',
          },
        ],
      },
    ],
  },

  {
    id: 'seq-18',
    order: 18,
    chapter: 'ch2',
    actTitle: '第一幕 · 潜入首都',
    title: '礼堂的灰烬',
    kind: 'main',
    gameplayType: '潜入探索 / 分支触发',
    acceptCondition: '「不愿回家的兄长」交付后自动接取',
    goals: [
      '经帝国首都小巷5潜入黑暗教团礼堂',
      '解决礼堂内留守的贝勒塞搜查兵',
      '调查礼堂大殿与炼金台，查明教团旧部下落',
    ],
    maps: ['帝国首都小巷5', '黑暗教团礼堂'],
    delivery: '完成黑暗教团礼堂废墟调查并找到地下训练场入口',
    description:
      '黑暗教团礼堂在多巴洛克的清剿令下早已沦为废墟。潜入旧地，查看雷顿、卡茵与其他旧部是否逃过一劫。',
    summary:
      '重返凯恩昔日领命之地，直面黑暗教团土崩瓦解的惨状，并在此正式兑现前期「去找费罗赛普妮」是否如实上报清剿令的重大分支。',
    callbacks: [
      '前期插桩「去找费罗赛普妮」：如实上报清剿令则教团提前撤离、雷顿与卡茵安然躲在地下；隐瞒则教团几乎被屠尽、雷顿重伤被俘',
      '原版「黑暗教团礼堂」：凯恩最初接令之地，与如今残破景象形成强烈对照',
      '第一章章末过场：凯萨尔与费罗赛普妮此前亦曾踏足这片废墟',
    ],
    assetChecks: [
      '黑暗教团礼堂需准备「清剿后残破状态」叠加物件（倒塌旗帜、倾覆炼金台、地下入口）',
      '礼堂门口与大殿内配置贝勒塞搜查兵',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '故地重临',
        map: '帝国首都小巷5',
        cast: ['凯恩', '卡娜', '鑫迪'],
        blocks: [
          {
            kind: 'direction',
            text: '三人停在暗巷尽头的暗门前。门锁已被砸坏，半掩着通向黑暗教团礼堂。',
          },
          {
            kind: 'dialogue',
            speaker: '卡娜',
            text: '这就是黑暗教团的巢穴？你以前就待在这种地方？',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '进去说话。外头有巡兵。',
          },
        ],
      },
      {
        phase: 'during',
        title: '清剿令的后果',
        map: '黑暗教团礼堂',
        cast: ['凯恩', '卡娜', '鑫迪', '贝勒塞搜查兵'],
        trigger: '进入黑暗教团礼堂大殿',
        blocks: [
          {
            kind: 'direction',
            text: '礼堂内一片狼藉，黑旗撕裂落地，数名贝勒塞搜查兵正在翻查残存箱柜。',
          },
          {
            kind: 'dialogue',
            speaker: '贝勒塞搜查兵',
            text: '站住！竟然还有黑暗教团的余孽敢自投罗网！',
          },
          {
            kind: 'narration',
            text: '留守礼堂的贝勒塞搜查兵发起了攻击。',
          },
          {
            kind: 'direction',
            text: '遭遇战开始。击败搜查兵后，一名倒地的搜查兵认出凯恩的模样，惊声叫了出来。',
          },
          {
            kind: 'dialogue',
            speaker: '贝勒塞搜查兵',
            text: '等等……几天前费罗赛普妮带了个长得跟你一模一样的人来过外围！',
          },
          {
            kind: 'dialogue',
            speaker: '贝勒塞搜查兵',
            text: '打听完贝伦多的下落就直接往北走了！你到底是谁？！',
            note: '顺手交代凯萨尔与费罗赛普妮的动线，与第一章插叙一及第三章北上冰海之村严丝合缝。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '凯萨尔……往北去了。',
          },
          {
            kind: 'branch',
            condition: '前期「去找费罗赛普妮」选择如实上报多巴洛克的清剿令',
            note: '如实上报线：教团提前得知清剿令并有序撤离，大殿器皿收空，地下训练场入口留有缝隙。',
            blocks: [
              {
                kind: 'direction',
                text: '搜查兵昏倒在地。凯恩走上大殿台阶查看炼金台与侧门。',
              },
              {
                kind: 'narration',
                text: '炼金台上的器皿与手记已经收空，大殿侧方通往地下的入口留着一道缝隙。',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '提前撤走了。',
              },
              {
                kind: 'dialogue',
                speaker: '鑫迪',
                text: '东西收得很干净，像是早有准备。',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '去黑暗骑士团地下训练场。雷顿和卡茵应该在下面。',
              },
            ],
            otherwise: [
              {
                kind: 'narration',
                text: '炼金台已经损毁，地上散落着断裂的教团徽章。',
              },
              {
                kind: 'dialogue',
                speaker: '贝勒塞搜查兵',
                text: '咳……别白找了！清剿当晚这帮邪教徒毫无防备，几乎全被骑士团杀光了！',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '雷顿在哪里。那个炼金术师。',
              },
              {
                kind: 'dialogue',
                speaker: '贝勒塞搜查兵',
                text: '那个抱着药瓶不撒手的家伙？受了重伤，押去城东审问所偏牢了。',
              },
              {
                kind: 'dialogue',
                speaker: '贝勒塞搜查兵',
                text: '反正过两天册封仪式一开，偏牢的犯人全得处决！',
                note: '将偏牢处决情报前置给搜查兵，避免下一任务卡茵未卜先知。',
              },
              {
                kind: 'dialogue',
                speaker: '贝勒塞搜查兵',
                text: '至于底下训练场，全是发疯的怪物，没人敢下……',
              },
              {
                kind: 'direction',
                text: '搜查兵昏倒在地。',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '先下训练场看看谁还活着。',
                note: '凯恩不说多余自责，克制情绪用行动承担后果。',
              },
            ],
          },
        ],
      },
      {
        phase: 'complete',
        title: '通往地下',
        map: '黑暗教团礼堂',
        cast: ['凯恩', '卡娜', '鑫迪'],
        blocks: [
          {
            kind: 'direction',
            text: '凯恩推开大殿侧方的暗阶铁门，下方传来低沉闷响。',
          },
          {
            kind: 'narration',
            text: '通往黑暗骑士团地下训练场的入口已打开。',
          },
        ],
      },
    ],
  },

  {
    id: 'seq-19',
    order: 19,
    chapter: 'ch2',
    actTitle: '第一幕 · 潜入首都',
    title: '地下的幸存者',
    kind: 'main',
    gameplayType: '分支主线（稳住暴走实验体 vs 夜闯审问所营救雷顿）',
    acceptCondition: '「礼堂的灰烬」交付后自动接取',
    goals: [
      '深入黑暗骑士团地下训练场查探幸存者',
      '如实上报线：助卡茵制服暴走实验体并与雷顿会合',
      '隐瞒线：在地下见到靠怪物求生的卡茵，随后闯入贝勒塞审问所偏牢救出重伤的雷顿',
    ],
    maps: [
      '黑暗骑士团地下训练场1',
      '黑暗骑士团地下训练场2',
      '贝勒塞审问所偏牢',
      '黑暗教团礼堂',
    ],
    delivery: '在黑暗骑士团地下训练场2与雷顿、卡茵会合',
    description:
      '地下训练场里仍有人活着。查清卡茵与雷顿的处境，在帝国首都建立落脚之处。',
    summary:
      '前期「去找费罗赛普妮」大分支的完整玩法兑现：如实上报线帮卡茵压制失控实验体即可与完好的雷顿会合；隐瞒线需多闯一次贝勒塞审问所偏牢营救重伤的雷顿。两条线同时交代卡茵靠怪物逃过清剿、日后留在礼堂继续「危险的研究」的来由。',
    callbacks: [
      '前期插桩「去找费罗赛普妮」：决定是否多一段审问所营救雷顿的玩法流程',
      '原版终局支线「危险的研究」：顺手解释卡茵为何通关后仍留在礼堂地下做怪物实验',
      '原版「魔力虫」与博鲁扎事件：雷顿得知真相的前奏',
    ],
    assetChecks: [
      '复用黑暗骑士团地下训练场1/2、黑魔法师卡茵与炼金术师雷顿立绘与角色模型',
      '隐瞒线需准备贝勒塞审问所偏牢地图（可复用警卫哨所地下监狱布局）与重伤雷顿倒地/坐姿状态',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '地下深处',
        map: '黑暗骑士团地下训练场1',
        cast: ['凯恩', '卡娜', '鑫迪'],
        blocks: [
          {
            kind: 'direction',
            text: '三人走下黑暗骑士团地下训练场1。走廊深处隐约传来法阵爆鸣与魔物低吼。',
          },
          {
            kind: 'dialogue',
            speaker: '卡娜',
            text: '下面有人在放黑魔法。小心脚下。',
          },
        ],
      },
      {
        phase: 'during',
        title: '两条截然不同的重逢',
        map: '黑暗骑士团地下训练场2 / 贝勒塞审问所偏牢',
        cast: ['凯恩', '卡娜', '鑫迪', '卡茵', '雷顿', '审问院看守'],
        trigger: '抵达黑暗骑士团地下训练场2',
        blocks: [
          {
            kind: 'branch',
            condition: '前期「去找费罗赛普妮」选择如实上报多巴洛克的清剿令',
            note: '如实上报线：教团收到预警后安插暗哨并提前撤离，卡茵与雷顿安然无恙，仅需压制暴走实验体。',
            blocks: [
              {
                kind: 'direction',
                text: '卡茵举着法杖退在石柱旁，前方两头强化魔物狂躁冲撞。',
              },
              {
                kind: 'dialogue',
                speaker: '卡茵',
                text: '停下停下！都说了不是喂食时间！……哼哼，凯恩？你怎么这时候冒出来了？',
              },
              {
                kind: 'dialogue',
                speaker: '卡茵',
                text: '别干站着，快帮我按住这两头宝贝！这纯属失误！',
              },
              {
                kind: 'dialogue',
                speaker: '卡茵',
                text: '清剿那天我机灵，把笼子里的宝贝全放出来吓跑那帮铁罐头，谁知道这几天脾气越养越冲！',
              },
              {
                kind: 'narration',
                text: '暴走的实验体朝众人扑了过来。',
              },
              {
                kind: 'direction',
                text: '遭遇战开始。击败两头暴走实验体后，雷顿提着药箱从内室走出。',
              },
              {
                kind: 'dialogue',
                speaker: '卡茵',
                text: '呼，总算老实了。我就说我的研究最顶用吧！上面空了就空了，我可不走，留底下接着弄我的好东西。',
                note: '贴合原版自恋甩锅声纹，自然交代终局任务「危险的研究」留守地下的来由。',
              },
              {
                kind: 'dialogue',
                speaker: '雷顿',
                text: '凯、凯恩？！你还活着！太好了……瑟林湖那边传回来的消息乱七八糟，我都以为见不到你了。',
              },
              {
                kind: 'dialogue',
                speaker: '雷顿',
                text: '多亏你当初把清剿令报了回来，费罗赛普妮大人和卓拉德大人一直在审问院安插着暗哨。',
              },
              {
                kind: 'dialogue',
                speaker: '雷顿',
                text: '后来圣女出逃耽搁了清剿，直到清剿队动身前半天暗哨发来信号，大伙才撤进地下暗道，保住了一半人手。',
              },
              {
                kind: 'dialogue',
                speaker: '雷顿',
                text: '对了，这两位是……艾伦尼的人？',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '来救圣女的。她就在帝国首都。',
              },
            ],
            otherwise: [
              {
                kind: 'direction',
                text: '地下训练场2满是游荡魔物。凯恩击退挡路实验体，见卡茵躲在结界石后。',
              },
              {
                kind: 'dialogue',
                speaker: '卡茵',
                text: '凯恩？！你竟然还敢回首都？',
              },
              {
                kind: 'dialogue',
                speaker: '卡茵',
                text: '清剿队杀进来的时候，上面一点风声都没收到，礼堂全完了！',
              },
              {
                kind: 'dialogue',
                speaker: '卡茵',
                text: '要不是我机灵，把笼子里的宝贝全放出来吓跑那帮铁罐头，我也完了！',
              },
              {
                kind: 'dialogue',
                speaker: '卡茵',
                text: '外头哪儿都不安全，我就守着底下继续做研究。至少有这群宝贝帮我看门！',
                note: '隐瞒线同样完整交代卡茵留守礼堂做「危险的研究」的来由。',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '雷顿被关在哪里。',
              },
              {
                kind: 'dialogue',
                speaker: '卡茵',
                text: '城东的审问所偏牢。突袭那晚那呆子护着几本炼金书，被砸断了肋骨拖走了。',
              },
              {
                kind: 'dialogue',
                speaker: '卡茵',
                text: '我当时自身难保，哪顾得上拦嘛！',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '搜查兵说过两天仪式一开，偏牢的犯人全要处决。今晚去救他。',
              },
              {
                kind: 'direction',
                text: '转场至贝勒塞审问所偏牢。三人撬开侧门潜入，与看守爆发遭遇战。',
              },
              {
                kind: 'dialogue',
                speaker: '审问院看守',
                text: '有人劫狱！守住牢门，别让他们带走炼金术师！',
              },
              {
                kind: 'narration',
                text: '审问院看守封住了偏牢出口。',
              },
              {
                kind: 'direction',
                text: '锁区遭遇战开始。击溃看守后打开牢门，雷顿靠坐在铁栏内侧。',
              },
              {
                kind: 'dialogue',
                speaker: '雷顿',
                text: '咳……凯恩？真的是你？',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '能走吗。',
              },
              {
                kind: 'dialogue',
                speaker: '雷顿',
                text: '撑得住。快走吧，审问院的人换防很快。',
              },
              {
                kind: 'direction',
                text: '三人护着重伤的雷顿撤回黑暗骑士团地下训练场2。',
              },
              {
                kind: 'dialogue',
                speaker: '雷顿',
                text: '呼，谢谢你拉我出来。这两位是……？',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '来救圣女的。她落在约哈洛手里。',
              },
            ],
          },
        ],
      },
      {
        phase: 'complete',
        title: '旧债',
        map: '黑暗骑士团地下训练场2',
        cast: ['凯恩', '卡娜', '鑫迪', '雷顿', '卡茵'],
        blocks: [
          {
            kind: 'direction',
            text: '雷顿听见「圣女」与「约哈洛」，停住了动作。',
          },
          {
            kind: 'dialogue',
            speaker: '雷顿',
            text: '圣、圣女？就是广场上准备举行册封仪式的那个？',
          },
          {
            kind: 'dialogue',
            speaker: '鑫迪',
            text: '我们怀疑约哈洛用某种秘术控制了她的心智。',
          },
          {
            kind: 'dialogue',
            speaker: '雷顿',
            text: '等一下……凯恩，圣女之前是不是中过一种叫「魔力虫」的禁术？',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '你怎么知道。',
          },
          {
            kind: 'dialogue',
            speaker: '雷顿',
            text: '因为那些材料，当初是博鲁扎男爵托我找的……',
          },
        ],
      },
    ],
  },

  {
    id: 'seq-20',
    order: 20,
    chapter: 'ch2',
    actTitle: '第一幕 · 潜入首都',
    title: '赎罪的配方',
    kind: 'main',
    gameplayType: '地下城探索 / 触媒收集 / 遭遇战',
    acceptCondition: '「地下的幸存者」交付后自动接取',
    goals: [
      '听雷顿交代破解约哈洛秘术的药剂配方',
      '前往帝国首都小巷3黑市暗巷购买白银净草',
      '深入被封锁的地下城2击败魔物，取回深渊凝露',
      '返回黑暗骑士团地下训练场2将触媒交给雷顿',
    ],
    maps: [
      '黑暗骑士团地下训练场2',
      '帝国首都小巷3',
      '被封锁的地下城1',
      '被封锁的地下城2',
    ],
    delivery: '将白银净草与深渊凝露交回黑暗骑士团地下训练场2的雷顿',
    description:
      '雷顿因当年经手博鲁扎男爵的禁术材料而一直耿耿于怀，决定调配能破解约哈洛秘术的「清心药剂」。替他取回白银净草与深渊凝露。',
    summary:
      '雷顿对齐原版事件洗清主动助纣之冤，决意亲手配制解药弥补过失。凯恩前往黑市暗巷购买白银净草时意外撞见落魄谋生的哥布林厨师 罗飞，严格兑现前期「分毫之差」的逼供与买路分支（逼供线多打一场黑市打手、拿不到情报；买路线低价得药并收获可直接在 #S27 避开暗哨的新徽情报）。',
    callbacks: [
      '原版「寻找魔法材料」与「魔力虫」：严格对齐原版雷顿察觉不对想上报却晚了一步的经过',
      '前期插桩「分毫之差」：厨师 罗飞在黑市暗巷认出凯恩，逼供线记仇叫打手硬抢，买路线低价交药并透露审问院暗哨换新徽情报（在 #S27 兑现）',
      '为第三幕广场救回尤希娅准备核心道具「清心药剂」',
    ],
    assetChecks: [
      '帝国首都小巷3新增黑市暗巷摊位并复用厨师 罗飞角色资源与黑市打手配置',
      '复用被封锁的地下城1/2既有地图与恶灵守卫配置',
      '新增任务道具图标：白银净草、深渊凝露',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '炼金术师的愧疚',
        map: '黑暗骑士团地下训练场2',
        cast: ['凯恩', '卡娜', '鑫迪', '雷顿'],
        blocks: [
          {
            kind: 'dialogue',
            speaker: '雷顿',
            text: '当初男爵托我找材料，我并不知道要做什么。等我翻古书察觉不对、想上报费罗赛普妮大人时，已经晚了一步。',
          },
          {
            kind: 'dialogue',
            speaker: '雷顿',
            text: '后来听说圣女险些死在魔力虫手里，我心里一直过意不去，偷偷查了不少审问院流出来的古卷。',
          },
          {
            kind: 'dialogue',
            speaker: '雷顿',
            text: '博鲁扎和约哈洛用的是同一脉精神秘术。我可以配出「清心药剂」，能把那股控制断开。',
          },
          {
            kind: 'dialogue',
            speaker: '雷顿',
            text: '只是缺两味材料：黑市暗巷才买得到的白银净草，还有被封锁的地下城2深处的深渊凝露。',
          },
          {
            kind: 'dialogue',
            speaker: '雷顿',
            text: '这事终究是我经了手。你把材料带回来，我豁出命也会在仪式前把药炼成。',
          },
          {
            kind: 'dialogue',
            speaker: '卡娜',
            text: '你去取药材。我和鑫迪去摸广场布防，再打听审问院最近的动向。',
          },
        ],
      },
      {
        phase: 'during',
        title: '黑市故人',
        map: '帝国首都小巷3',
        cast: ['凯恩', '厨师 罗飞', '黑市打手'],
        trigger: '前往帝国首都小巷3黑市暗巷购买白银净草',
        blocks: [
          {
            kind: 'direction',
            text: '凯恩走进帝国首都小巷3的黑市暗巷。摊位后裹着破斗篷的身影一抬头，竟是哥布林厨师 罗飞。',
          },
          {
            kind: 'dialogue',
            speaker: '厨师 罗飞',
            text: '小声点！让审问院看见哥布林会把我烧了！',
          },
          {
            kind: 'dialogue',
            speaker: '厨师 罗飞',
            text: '白银净草是有，不过最近查得紧……咦？你、你是哥布林巢穴外头那个？！',
          },
          {
            kind: 'branch',
            condition: '前期「分毫之差」对厨师 罗飞选择了逼供',
            note: '对齐前期罗飞插桩：逼供线记仇拒不交货并喊黑市打手，凯恩击退打手硬抢取药、拿不到情报。',
            blocks: [
              {
                kind: 'dialogue',
                speaker: '厨师 罗飞',
                text: '好啊，又是你！上回威胁把我下锅的账我还没忘呢！想从我这儿买草药？门儿都没有！',
              },
              {
                kind: 'dialogue',
                speaker: '厨师 罗飞',
                text: '来人啊！黑市有人砸场子抢货啦！',
              },
              {
                kind: 'narration',
                text: '几名黑市打手围了上来。',
              },
              {
                kind: 'direction',
                text: '遭遇战开始。击败黑市打手后，厨师 罗飞缩在摊后，凯恩直接从药包中取走白银净草。',
              },
              {
                kind: 'dialogue',
                speaker: '厨师 罗飞',
                text: '拿、拿走吧！算我倒霉！快走，别再让我看见你！',
              },
              {
                kind: 'narration',
                text: '你强行取走了白银净草。',
              },
            ],
            otherwise: [
              {
                kind: 'dialogue',
                speaker: '厨师 罗飞',
                text: '嘿嘿，原来是出手爽快的老主顾！离开那破巢穴后，我就靠在黑市倒腾草药混口饭吃。',
              },
              {
                kind: 'dialogue',
                speaker: '厨师 罗飞',
                text: '上好的白银净草算你便宜点，全包给你。',
              },
              {
                kind: 'dialogue',
                speaker: '厨师 罗飞',
                text: '对了，替你通个气——审问院暗哨前两天刚换了新纹，只认新徽不认旧徽，进广场别拿老牌子硬闯。',
                note: '买路线专属情报，在 #S27 广场前夜直接兑现为绕开暗哨免战。',
              },
              {
                kind: 'narration',
                text: '你低价买下了白银净草，并得知审问院暗哨刚更换了新徽。',
              },
            ],
          },
        ],
      },
      {
        phase: 'during',
        title: '地下城深处',
        map: '被封锁的地下城2',
        cast: ['凯恩'],
        trigger: '抵达被封锁的地下城2核心石室',
        blocks: [
          {
            kind: 'narration',
            text: '守护深渊凝露的地下城恶灵围了过来。',
          },
          {
            kind: 'direction',
            text: '遭遇战开始。击败恶灵与地下城魔物后，凯恩从石台取下深渊凝露。',
          },
          {
            kind: 'narration',
            text: '你取得了深渊凝露。',
          },
        ],
      },
      {
        phase: 'complete',
        title: '起炉',
        map: '黑暗骑士团地下训练场2',
        cast: ['凯恩', '雷顿', '卡娜', '鑫迪'],
        blocks: [
          {
            kind: 'direction',
            text: '凯恩将白银净草与深渊凝露放在炼金台上。雷顿立刻开始研磨分装。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '材料齐了。',
          },
          {
            kind: 'dialogue',
            speaker: '雷顿',
            text: '成色比我想的好。提纯至少要一整天，后天仪式前一定能成。',
          },
          {
            kind: 'screen',
            text: '次日入夜。炼金炉已燃了一整天，卡娜与鑫迪从城中探听消息归来。',
            note: '清晰隔开第一夜（潜入+救雷顿+采药）与第二夜（劫地牢+卓拉德断后）。',
          },
          {
            kind: 'direction',
            text: '卡娜与鑫迪快步走进地下训练场。',
          },
          {
            kind: 'dialogue',
            speaker: '卡娜',
            text: '凯恩，广场布防的破绽摸清了。另外，还有一件你必须知道的事。',
          },
        ],
      },
    ],
  },

  // =========================================================================
  // 第二幕 · 地牢与旧人（#S21～#S26）
  // =========================================================================
  {
    id: 'seq-21',
    order: 21,
    chapter: 'ch2',
    actTitle: '第二幕 · 地牢与旧人',
    title: '审问所的消息',
    kind: 'main',
    gameplayType: '情报交汇 / 夜间踩点',
    acceptCondition: '「赎罪的配方」交付后自动接取',
    goals: [
      '听取卡娜与鑫迪关于卓拉德与册封仪式布防的情报',
      '前往神圣骑士团外围，解决巡夜的审问院看守夺取地牢侧门钥匙',
      '抵达神圣骑士团地牢入口',
    ],
    maps: ['黑暗骑士团地下训练场2', '帝国首都', '神圣骑士团'],
    delivery: '取得地牢侧门钥匙并抵达神圣骑士团地牢入口',
    description:
      '卡娜与鑫迪查出卓拉德在瑟林湖并未身亡，如今被关押在神圣骑士团地牢受审。趁夜前往神圣骑士团外围夺取钥匙，准备潜入营救。',
    summary:
      '引爆第二幕核心行动线：揭晓卓拉德尚在人世且正遭审问院严刑逼供，同时交代仪式布防弱点。凯恩用最简洁的话向卡娜亮明立场，展现他与卓拉德之间难以割舍的父子羁绊。',
    callbacks: [
      '原版「瑟林湖」：卓拉德倒地后下落成谜，此处正式接续',
      '原版「前往神圣骑士团」：凯恩昔日以贝勒塞骑士身份出入此地，如今夜袭潜入',
    ],
    assetChecks: [
      '神圣骑士团夜间光照或暗调滤镜处理',
      '侧廊巡夜审问院看守与地牢入口门扉摆放',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '还活着的人',
        map: '黑暗骑士团地下训练场2',
        cast: ['凯恩', '卡娜', '鑫迪', '雷顿'],
        blocks: [
          {
            kind: 'dialogue',
            speaker: '鑫迪',
            text: '册封仪式定在明晚。广场外围虽然重兵把守，但东侧街口与西侧石廊在换防时有空当，我们可以分头切入。',
          },
          {
            kind: 'dialogue',
            speaker: '卡娜',
            text: '另一件事，我们是从一名旧日骑士口中套出来的。瑟林湖那天，黑暗骑士团团长卓拉德没死。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '他在哪里。',
          },
          {
            kind: 'dialogue',
            speaker: '卡娜',
            text: '押在神圣骑士团总部的黑铁地牢里。审问院的人拷打了他快四十天，一直逼他交出贝伦多和黑暗教团总坛的下落。',
          },
          {
            kind: 'dialogue',
            speaker: '雷顿',
            text: '卓拉德大人还活着？！可神圣骑士团总部守卫森严，明晚又是册封仪式……',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '今晚去。',
          },
          {
            kind: 'dialogue',
            speaker: '卡娜',
            text: '站住。明晚就要救圣女了，你现在跑去闯骑士团总部，为了一个黑暗教团的头目？',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '他养大了我。',
          },
          {
            kind: 'dialogue',
            speaker: '卡娜',
            text: '……',
          },
          {
            kind: 'dialogue',
            speaker: '鑫迪',
            text: '我们不能看着他一个人去送死。卡娜，他在里面救人，我们在外头接应。',
          },
          {
            kind: 'dialogue',
            speaker: '卡娜',
            text: '真受不了你们两个。走吧，至少把外围岗哨替你解决了。',
          },
        ],
      },
      {
        phase: 'during',
        title: '夜袭侧廊',
        map: '神圣骑士团',
        cast: ['凯恩', '卡娜', '鑫迪', '审问院看守'],
        trigger: '潜入神圣骑士团外围侧廊',
        blocks: [
          {
            kind: 'direction',
            text: '夜色笼罩神圣骑士团外院。两名审问院看守提灯经过地牢侧门。',
          },
          {
            kind: 'dialogue',
            speaker: '审问院看守',
            text: '什么人？！竟敢擅闯骑士团禁区！',
          },
          {
            kind: 'narration',
            text: '巡夜的审问院看守发现了你们。',
          },
          {
            kind: 'direction',
            text: '遭遇战开始。击败看守后，凯恩从领头者腰间取下地牢侧门钥匙。',
          },
          {
            kind: 'narration',
            text: '你取得了地牢侧门钥匙。',
          },
        ],
      },
      {
        phase: 'complete',
        title: '独自下牢',
        map: '神圣骑士团',
        cast: ['凯恩', '卡娜', '鑫迪'],
        blocks: [
          {
            kind: 'dialogue',
            speaker: '鑫迪',
            text: '里头太窄，人多容易撞上巡兵。我们守在侧巷盯防换防骑士，一有动静就破门接应你。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '一刻钟。',
          },
          {
            kind: 'direction',
            text: '凯恩推开侧门，独自走入通往黑铁地牢的石阶。',
          },
        ],
      },
    ],
  },

  {
    id: 'seq-22',
    order: 22,
    chapter: 'ch2',
    actTitle: '第二幕 · 地牢与旧人',
    title: '黑铁牢房',
    kind: 'main',
    gameplayType: '潜入 / 核心剧情长对话',
    acceptCondition: '「审问所的消息」交付后自动接取',
    goals: [
      '解决地牢走廊看守，打开最深处的黑铁牢门',
      '与被囚禁的卓拉德对话，揭开冰海之村的真相',
    ],
    maps: ['神圣骑士团地牢'],
    delivery: '在黑铁牢房内解除卓拉德枷锁并准备撤离',
    description:
      '深入神圣骑士团地牢最底层的黑铁牢房，找到被囚禁四十天的卓拉德。',
    summary:
      '第二章情感与世界观双核心场景。卓拉德首次卸下黑暗骑士团长的冷硬外壳，揭露「冰海之村」并非虚构、实验室就在冰层之下，并坦白自己奉命养大一件容器，最后却早已把凯恩当成儿子。凯恩全程用「您」，极度克制。',
    callbacks: [
      '原版凯恩「冰海之村」假记忆伏笔：首次揭晓真地名与冰层下实验室的存在，引出第三章去向',
      '前期插桩「去找费罗赛普妮」：如实上报清剿令时，卓拉德得知保住一半旧部而略感宽慰',
      '人物关系基调：凯恩对卓拉德始终以「您」相称，无一句廉价煽情',
    ],
    assetChecks: [
      '新建或复用神圣骑士团地牢地图（含黑铁牢房铁栅与锁链柱）',
      '卓拉德负伤被囚姿态贴图（可复用坐靠/单膝状态加战损表现）',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '铁栅深处',
        map: '神圣骑士团地牢',
        cast: ['凯恩', '卓拉德', '审问院看守'],
        blocks: [
          {
            kind: 'direction',
            text: '凯恩放倒牢房外两名狱卒，打开最深处的黑铁牢门。卓拉德被铁链锁在墙柱旁。',
          },
          {
            kind: 'narration',
            text: '牢门打开了。卓拉德被铁链锁在墙柱旁。',
          },
          {
            kind: 'dialogue',
            speaker: '卓拉德',
            text: '我还以为审问院换了新人。没想到是你小子。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '卓拉德大人。',
          },
          {
            kind: 'dialogue',
            speaker: '卓拉德',
            text: '教团都没了，还叫什么大人。你跑进这里干什么？连自己一条命都不知道惜。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '我带您出去。',
          },
          {
            kind: 'direction',
            text: '凯恩上前打开锁扣，铁链落地。',
          },
        ],
      },
      {
        phase: 'during',
        title: '冰海之村与真心话',
        map: '神圣骑士团地牢',
        cast: ['凯恩', '卓拉德'],
        blocks: [
          {
            kind: 'branch',
            condition: '前期「去找费罗赛普妮」选择如实上报多巴洛克的清剿令',
            note: '呼应总览角色命运账本：如实上报清剿令时卓拉德得知保住了一半旧部。',
            blocks: [
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '雷顿和卡茵都活着。礼堂的人提前撤走了一半。',
              },
              {
                kind: 'dialogue',
                speaker: '卓拉德',
                text: '原来那道清剿令的风声，是你传回去的。',
              },
              {
                kind: 'dialogue',
                speaker: '卓拉德',
                text: '行。至少教团没死绝。',
              },
            ],
            otherwise: [
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '礼堂被清剿了。雷顿和卡茵还活着，其他人没逃出来。',
              },
              {
                kind: 'dialogue',
                speaker: '卓拉德',
                text: '多巴洛克动手比我想的快。怪不得谁。',
              },
            ],
          },
          {
            kind: 'dialogue',
            speaker: '卓拉德',
            text: '先别急着扶我。有件事，审问院审了我四十天，我一个字没吐。今天必须告诉你。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '您说。',
          },
          {
            kind: 'dialogue',
            speaker: '卓拉德',
            text: '你脑子里那段「冰海之村」的记忆，故事是假的，地名是真的。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '冰海之村真的存在？',
          },
          {
            kind: 'dialogue',
            speaker: '卓拉德',
            text: '在极北的冰原尽头。贝伦多拿真实地名替你编了那段假记忆，他真正的实验室，就建在冰海之村的冰层下面。',
          },
          {
            kind: 'dialogue',
            speaker: '卓拉德',
            text: '贝伦多最后的退路就是冰海之村，他迟早会缩回那里。你和他断了账，他就会拿剩下的细胞，再造下一个容器。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '您早就知道。',
          },
          {
            kind: 'dialogue',
            speaker: '卓拉德',
            text: '当年我奉命把你从那座冰窖里领出来。上面说得很明白——把一件容器养大，教它杀人，磨掉多余的念头。',
          },
          {
            kind: 'dialogue',
            speaker: '卓拉德',
            text: '瑟林湖那次，我冲你动手的时候，手慢了半拍……真是老糊涂了。',
          },
          {
            kind: 'dialogue',
            speaker: '卓拉德',
            text: '明明只是件兵器，养久了，倒真当成自己带大的孩子了。',
            note: '极度克制的留白表达，避免直白煽情。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '……',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '您先起来。离开这里再说。',
          },
        ],
      },
      {
        phase: 'complete',
        title: '起身',
        map: '神圣骑士团地牢',
        cast: ['凯恩', '卓拉德'],
        blocks: [
          {
            kind: 'direction',
            text: '卓拉德撑着凯恩站起身。',
          },
          {
            kind: 'dialogue',
            speaker: '卓拉德',
            text: '外面至少有两队骑士轮值。跟紧点，别像小时候那样露破绽。',
          },
        ],
      },
    ],
  },

  {
    id: 'seq-23',
    order: 23,
    chapter: 'ch2',
    actTitle: '第二幕 · 地牢与旧人',
    title: '越狱',
    kind: 'main',
    gameplayType: '护送突围 / 多波遭遇战',
    acceptCondition: '「黑铁牢房」交付后自动接取',
    goals: [
      '护送卓拉德冲出神圣骑士团地牢',
      '在神圣骑士团总部前厅与接应的卡娜、鑫迪会合',
      '在骑士团重兵合围下杀向总部庭院铁门',
    ],
    maps: ['神圣骑士团地牢', '神圣骑士团总部'],
    delivery: '突围至神圣骑士团总部内庭铁门前',
    description:
      '地牢警报已响，大批神圣骑士团卫兵正从四面合围。护送负伤的卓拉德杀出地牢，与外围接应的卡娜、鑫迪会合突围。',
    summary:
      '紧张急促的越狱突围战。凯恩与昔日上司卓拉德最后一次并肩作战，卡娜与鑫迪及时破门接应，却仍被重兵围困于总部庭院，将节奏拉满至半龙多巴洛克降临。',
    callbacks: [
      '原版「前往神圣骑士团」：昔日凯恩在此受封骑士爵位，如今带卓拉德血战突围',
      '卡娜对黑暗教团的旧怨与当前并肩脱险的张力',
    ],
    assetChecks: [
      '复用神圣骑士团总部地图与贝勒塞重装骑士配置',
      '卓拉德作为同行战友NPC，持拾取长剑协助作战（血量需锁底保护避免中途意外阵亡）',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '警钟骤响',
        map: '神圣骑士团地牢',
        cast: ['凯恩', '卓拉德', '审问院看守'],
        blocks: [
          {
            kind: 'direction',
            text: '地牢上方传来急促钟声，铁栅接连落下。卓拉德俯身拾起一名倒地卫兵的长剑。',
          },
          {
            kind: 'narration',
            text: '地牢警报响起，守卫正从上层涌来。',
          },
          {
            kind: 'dialogue',
            speaker: '卓拉德',
            text: '警报响了。冲上总部大厅，别在窄道里被堵死。',
          },
        ],
      },
      {
        phase: 'during',
        title: '总部合围',
        map: '神圣骑士团总部',
        cast: ['凯恩', '卓拉德', '卡娜', '鑫迪', '贝勒塞卫兵'],
        trigger: '冲出地牢抵达神圣骑士团总部前厅',
        blocks: [
          {
            kind: 'direction',
            text: '凯恩与卓拉德刚踏入总部大厅，侧门轰然撞开，卡娜与鑫迪及时杀入接应。',
          },
          {
            kind: 'dialogue',
            speaker: '卡娜',
            text: '这边！啧，你真把黑暗骑士团团长给背出来了。',
          },
          {
            kind: 'dialogue',
            speaker: '卓拉德',
            text: '艾伦尼的雇佣兵？凯恩，你挑搭档的眼光倒是变了。',
          },
          {
            kind: 'dialogue',
            speaker: '鑫迪',
            text: '后门已经被骑士团封死，只能从庭院侧铁门冲出去！',
          },
          {
            kind: 'narration',
            text: '大批神圣骑士团卫兵封锁了大厅出口。',
          },
          {
            kind: 'direction',
            text: '多波遭遇战开始。四人合力杀穿大厅，退至总部内庭铁门前。',
          },
        ],
      },
      {
        phase: 'complete',
        title: '异变逼近',
        map: '神圣骑士团总部',
        cast: ['凯恩', '卓拉德', '卡娜', '鑫迪'],
        blocks: [
          {
            kind: 'direction',
            text: '地面突然剧烈震动，庭院高墙后方传来一声沉闷嘶吼，紫黑光焰映亮半边庭院。',
            note: '演出须配合镜头震动与紫黑光芒特效。',
          },
          {
            kind: 'narration',
            text: '地面剧烈震动，某种庞然大物正逼近庭院。',
          },
          {
            kind: 'dialogue',
            speaker: '卓拉德',
            text: '那是什么声音。',
          },
        ],
      },
    ],
  },

  {
    id: 'seq-24',
    order: 24,
    chapter: 'ch2',
    actTitle: '第二幕 · 地牢与旧人',
    title: '失控的半龙',
    kind: 'main',
    gameplayType: '强敌阻截战（阶段撤退）',
    acceptCondition: '「越狱」交付后自动接取',
    goals: [
      '迎战半龙化的多巴洛克，撑过首轮狂攻',
      '掩护卡娜与鑫迪撬开内庭侧铁门',
    ],
    maps: ['神圣骑士团总部'],
    delivery: '成功开启总部内庭侧铁门',
    description:
      '本该倒在转生之屋的多巴洛克化作半龙怪物杀入庭院。顶住他的狂暴攻势，为开启侧铁门争取时间。',
    summary:
      '半龙多巴洛克首次正面登场，回收原版记忆迷宫4层「变成巨龙的多巴洛克」伏笔。展现混沌之心外泄之力的恐怖与多巴洛克濒临崩坏的狂妄执念，将局势推入绝境。',
    callbacks: [
      '原版记忆迷宫第4层「被遗忘的遗迹」：变成巨龙的多巴洛克正式在现实世界应验',
      '原版「古代之被隐藏的力量」：多巴洛克在转生之屋未死，反遭约哈洛带走的混沌之心外泄之力侵蚀',
    ],
    assetChecks: [
      '半龙多巴洛克专属像素模型与龙化紫黑光效（供 #S24、#S25、#S30 复用）',
      '庭院内庭侧铁门开关交互动画与震屏特效',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '畸变的团长',
        map: '神圣骑士团总部',
        cast: ['凯恩', '卓拉德', '卡娜', '鑫迪', '半龙多巴洛克'],
        blocks: [
          {
            kind: 'direction',
            text: '紫黑火浪炸开，披着崩裂贝勒塞重甲、生出漆黑鳞甲与龙爪的半龙多巴洛克踏入庭院，连挡路的己方卫兵也被震飞。',
          },
          {
            kind: 'dialogue',
            speaker: '半龙多巴洛克',
            text: '凯恩……黑暗教团的走狗！还有卓拉德！',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '多巴洛克。',
          },
          {
            kind: 'dialogue',
            speaker: '卓拉德',
            text: '转生之屋那次你居然没死……把自己弄成了这种怪物？',
          },
          {
            kind: 'dialogue',
            speaker: '半龙多巴洛克',
            text: '咳哈哈哈……怪物？别拿你们那点可笑的眼界看我！古代神殿的力量，约哈洛那个鼠辈也配独吞？',
          },
          {
            kind: 'dialogue',
            speaker: '半龙多巴洛克',
            text: '今天谁也别想从神圣骑士团活着走出去！全都碾碎！',
          },
          {
            kind: 'narration',
            text: '失控的半龙多巴洛克发起了攻击。',
          },
        ],
      },
      {
        phase: 'during',
        title: '绝境硬撼',
        map: '神圣骑士团总部',
        cast: ['凯恩', '卓拉德', '卡娜', '鑫迪', '半龙多巴洛克'],
        blocks: [
          {
            kind: 'direction',
            text: '阶段阻截战开始。半龙多巴洛克血量压至七成后爆发紫黑震荡波震开众人，同时两侧增援卫兵再度涌入。',
          },
          {
            kind: 'dialogue',
            speaker: '鑫迪',
            text: '他的伤口在自己愈合！增援也上来了，不能在这里纠缠！',
          },
          {
            kind: 'dialogue',
            speaker: '卡娜',
            text: '铁门撬开了！快往这边撤！',
          },
        ],
      },
      {
        phase: 'complete',
        title: '铁门之前',
        map: '神圣骑士团总部',
        cast: ['凯恩', '卓拉德', '卡娜', '鑫迪', '半龙多巴洛克'],
        blocks: [
          {
            kind: 'direction',
            text: '卡娜与鑫迪率先穿过铁门在外戒备。半龙多巴洛克嘶吼扑来，卓拉德却在门内猛地停下脚步。',
          },
          {
            kind: 'narration',
            text: '侧铁门已开启，追兵近在咫尺。',
          },
        ],
      },
    ],
  },

  {
    id: 'seq-25',
    order: 25,
    chapter: 'ch2',
    actTitle: '第二幕 · 地牢与旧人',
    title: '最后一道命令',
    kind: 'main',
    gameplayType: '核心剧情演出 / 固定牺牲',
    acceptCondition: '「失控的半龙」交付后自动接取',
    goals: [
      '与卓拉德告别，撤出神圣骑士团总部',
      '摆脱外围追兵，抵达帝国首都小巷5汇合',
    ],
    maps: ['神圣骑士团总部', '帝国首都小巷5'],
    delivery: '成功撤离至帝国首都小巷5',
    description:
      '半龙多巴洛克与重兵彻底封住了庭院。铁门内外，卓拉德做出了最后的决定。',
    summary:
      '第二章最重的情感刀：卓拉德将黑暗骑士团旧印记交给凯恩，把凯恩推出铁门并从内落栓，以「最后一道命令」独自断后战死于神圣骑士团总部（固定死亡）。全程极克制、极狠，零煽情、零鸡汤。',
    callbacks: [
      '角色命运账本：卓拉德固定死亡，凯恩亲手埋葬来自黑暗教团的过去',
      '回收原版「暗杀格里普顿伯爵」起卓拉德向凯恩下令的师徒关系',
      '卓拉德临终托付的黑暗骑士团旧印记成为第三幕潜入广场的关键凭证',
    ],
    assetChecks: [
      '内庭铁门落栓关闭演出与门内紫黑火光特效',
      '新增关键剧情道具图标：黑暗骑士团旧印记',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '门内门外',
        map: '神圣骑士团总部',
        cast: ['凯恩', '卓拉德', '卡娜', '鑫迪', '半龙多巴洛克'],
        blocks: [
          {
            kind: 'direction',
            text: '卓拉德停在铁门内侧，将一枚黑暗骑士团旧印记塞进凯恩手里。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '您干什么。',
          },
          {
            kind: 'dialogue',
            speaker: '卓拉德',
            text: '收好。明天混进广场外围哨卡用得上。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '您跟我走。',
          },
          {
            kind: 'dialogue',
            speaker: '卓拉德',
            text: '我这副身子，跑不出两条街就会把你们全拖死在这里。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '我能带您杀出去。',
          },
          {
            kind: 'direction',
            text: '卓拉德抬手将凯恩推出铁门外，拉拢厚重铁门并从内侧扳下门栓。',
          },
          {
            kind: 'narration',
            text: '铁门从内侧锁死了。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '卓拉德大人！',
          },
          {
            kind: 'direction',
            text: '卓拉德没有回头。他举起拾来的长剑，面对咆哮扑来的半龙多巴洛克与合围骑士团。',
          },
          {
            kind: 'dialogue',
            speaker: '卓拉德',
            text: '凯恩。听着——这是最后一道命令。',
          },
          {
            kind: 'dialogue',
            speaker: '卓拉德',
            text: '带着你该护的人活下去。别回头。',
          },
          {
            kind: 'direction',
            text: '半龙多巴洛克怒吼着扑向铁门。卓拉德迎身挡上，紫黑光焰吞没门内走廊，画面剧烈震动。',
          },
          {
            kind: 'dialogue',
            speaker: '卡娜',
            text: '凯恩！追兵绕过来了——走！别让他白死！',
          },
          {
            kind: 'direction',
            text: '卡娜拉住凯恩，三人退入夜色暗巷。',
          },
          {
            kind: 'screen',
            text: '那一夜，黑暗骑士团团长卓拉德死在神圣骑士团总部，再未走出那扇铁门。',
          },
        ],
      },
      {
        phase: 'complete',
        title: '冰冷的印记',
        map: '帝国首都小巷5',
        cast: ['凯恩', '卡娜', '鑫迪'],
        blocks: [
          {
            kind: 'direction',
            text: '三人脱出追兵视线，停在帝国首都小巷5阴影里。',
          },
          {
            kind: 'dialogue',
            speaker: '卡娜',
            text: '他最后塞给你的是什么？',
          },
          {
            kind: 'direction',
            text: '凯恩收起黑暗骑士团旧印记。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '去见雷顿。',
          },
          {
            kind: 'dialogue',
            speaker: '鑫迪',
            text: '雷顿应该快把药炼好了。',
          },
        ],
      },
    ],
  },

  {
    id: 'seq-26',
    order: 26,
    chapter: 'ch2',
    actTitle: '第二幕 · 地牢与旧人',
    title: '解药成',
    kind: 'main',
    gameplayType: '整备 / 战前剧情',
    acceptCondition: '「最后一道命令」交付后自动接取',
    goals: [
      '返回黑暗骑士团地下训练场2，从雷顿手中接过清心药剂',
      '向雷顿查验卓拉德留下的黑暗骑士团旧印记并敲定行动',
    ],
    maps: ['黑暗骑士团地下训练场2', '冰海之村外围'],
    delivery: '在黑暗骑士团地下训练场2完成整备与战前部署',
    description:
      '退回地下藏身处。雷顿已完成破解约哈洛秘术的清心药剂，查验卓拉德留下的旧印记，为今晚的册封仪式做最后准备。',
    summary:
      '第二幕收束与第三幕前哨：在极度克制的哀默气氛中，交接「清心药剂」与「黑暗骑士团旧印记」两件决战关键道具，完成第二章情绪由「失落」转向「清算」的蓄力。',
    callbacks: [
      '承接「赎罪的配方」：雷顿兑现诺言完成清心药剂',
      '承接「最后一道命令」：卓拉德留下的旧印记成为潜入高台的通行凭证',
    ],
    assetChecks: [
      '新增关键剧情道具图标：清心药剂',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '无言的清晨',
        map: '黑暗骑士团地下训练场2',
        cast: ['凯恩', '卡娜', '鑫迪', '雷顿', '卡茵'],
        blocks: [
          {
            kind: 'screen',
            text: '第三日清晨。册封仪式将在今晚举行。',
          },
          {
            kind: 'direction',
            text: '三人回到地下训练场。雷顿正守在药炉旁，见回来的只有三人，停住了手里的活。',
          },
          {
            kind: 'dialogue',
            speaker: '雷顿',
            text: '卓拉德大人……',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '他断后了。',
          },
          {
            kind: 'dialogue',
            speaker: '雷顿',
            text: '是吗……',
          },
          {
            kind: 'dialogue',
            speaker: '卡茵',
            text: '啧，我就说别硬闯骑士团总部嘛……那老古板平时总嫌我实验太危险，结果自己倒跑去替人挡刀。',
          },
          {
            kind: 'direction',
            text: '雷顿从炼金台上拿起两支盛着清亮药液的玻璃瓶递给凯恩。',
          },
          {
            kind: 'dialogue',
            speaker: '雷顿',
            text: '清心药剂成了。只要近身让圣女服下，或者直接洒在束缚她的咒纹上，就能断开约哈洛的精神秘术。',
          },
          {
            kind: 'dialogue',
            speaker: '雷顿',
            text: '不过记着，秘术一断会有反噬，她刚醒时一定会很虚弱。',
          },
          {
            kind: 'narration',
            text: '你获得了清心药剂。',
          },
        ],
      },
      {
        phase: 'complete',
        title: '最后一张通行证',
        map: '黑暗骑士团地下训练场2',
        cast: ['凯恩', '卡娜', '鑫迪', '雷顿', '卡茵'],
        blocks: [
          {
            kind: 'direction',
            text: '凯恩将黑暗骑士团旧印记放在炼金台上。雷顿上前查看。',
          },
          {
            kind: 'dialogue',
            speaker: '雷顿',
            text: '这是当年我们照着审问院旧制仿造的暗徽。外围调来的普通骑士认不出新旧，能替你混过第一道岗哨。',
          },
          {
            kind: 'dialogue',
            speaker: '卡茵',
            text: '哎呀，这暗徽以前连我都摸不着，他倒舍得塞给你。别弄丢了，可别指望我替你再仿一个！',
          },
          {
            kind: 'dialogue',
            speaker: '卡娜',
            text: '今晚就是新圣女册封仪式。别耽误时间，把分头行动的路线定下来。',
          },
          {
            kind: 'dialogue',
            speaker: '雷顿',
            text: '我和卡茵守在这里接应退路。不管上面闹成什么样，把圣女平安带下来。',
          },
        ],
      },
    ],
  },

  // =========================================================================
  // 第三幕 · 册封仪式（#S27～#S32）
  // =========================================================================
  {
    id: 'seq-27',
    order: 27,
    chapter: 'ch2',
    actTitle: '第三幕 · 册封仪式',
    title: '广场前夜',
    kind: 'main',
    gameplayType: '分头潜入 / 外围暗哨遭遇战',
    acceptCondition: '「解药成」交付后自动接取',
    goals: [
      '在帝国首都广场外围敲定三路分头行动',
      '凭黑暗骑士团旧印记混过首道岗哨，解决识破身份的审问院暗哨',
      '潜抵帝国首都广场内环边缘',
    ],
    maps: ['帝国首都', '帝国首都广场'],
    delivery: '潜入帝国首都广场内环石柱后就位',
    description:
      '册封仪式即将开启。按计划由卡娜牵制外围警卫、鑫迪盯防屋顶与审问院祭司，你则直插广场高台。',
    summary:
      '大高潮前的潜入铺垫：明确三人各司其职的团队协同，按第一章「沙暴」选择呈现卡娜不同态度的临战叮嘱，并直接兑现「赎罪的配方」厨师 罗飞的新徽情报（买路线可借情报避开暗哨，逼供线则须交战突围）。',
    callbacks: [
      '原版「守护圣女」：凯恩曾在此地以警卫身份守护圣女演讲，今夜潜回同一座广场',
      '第一章「沙暴」：正面承认过往与沉默应对，直接影响卡娜行动前对凯恩的临战态度',
      '承接「解药成」与「赎罪的配方」：卓拉德留下的旧印记与厨师 罗飞的新徽情报共同决定潜入路线',
    ],
    assetChecks: [
      '帝国首都广场仪式布局：高台、聚集市民、贝勒塞卫兵阵列与西侧石廊',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '三路分工',
        map: '帝国首都',
        cast: ['凯恩', '卡娜', '鑫迪'],
        blocks: [
          {
            kind: 'direction',
            text: '夜幕降临，帝国首都广场方向灯火通明。三人藏身北侧暗巷做最后确认。',
          },
          {
            kind: 'dialogue',
            speaker: '卡娜',
            text: '钟声一响，我就在东侧街口点起乱子，把外围巡逻的骑士团全拖住，绝不让他们合围高台。',
          },
          {
            kind: 'dialogue',
            speaker: '鑫迪',
            text: '我上西侧石廊，盯住屋顶弩手和布阵的审问院祭司。只要他们一动，我先替你拔掉。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '高台交给我。',
          },
          {
            kind: 'branch',
            condition: '第一章「沙暴」中正面承认过去的自己',
            note: '延续第一章沙暴旧账的带刺默契，不走廉价团魂鸡汤。',
            blocks: [
              {
                kind: 'dialogue',
                speaker: '卡娜',
                text: '别把命丢在台上。人抢下来，咱俩的账照旧算。',
              },
            ],
            otherwise: [
              {
                kind: 'dialogue',
                speaker: '卡娜',
                text: '别死了，圣女还没救出来。',
              },
            ],
          },
        ],
      },
      {
        phase: 'during',
        title: '暗徽潜入',
        map: '帝国首都',
        cast: ['凯恩', '贝勒塞卫兵', '审问院暗哨'],
        trigger: '接近广场内环入口岗哨',
        blocks: [
          {
            kind: 'branch',
            condition:
              '前期「分毫之差」付钱买路并在「赎罪的配方」得知审问院暗哨更换新徽',
            note: '兑现 #S20 厨师 罗飞的买路线情报：避开查验新徽的暗哨，免去暴露风险。',
            blocks: [
              {
                kind: 'direction',
                text: '凯恩出示黑暗骑士团旧印记，普通卫兵验过便放行。临近拐角时，凯恩记起罗飞的提醒，提前避开两名佩戴新徽的审问院暗哨，改走阴影侧廊切入广场内环。',
              },
              {
                kind: 'narration',
                text: '凭借厨师 罗飞的情报，你避开了审问院暗哨的盘查。',
              },
            ],
            otherwise: [
              {
                kind: 'direction',
                text: '凯恩出示黑暗骑士团旧印记，普通卫兵验过便放行。走过拐角时，两名审问院暗哨拦住了去路。',
              },
              {
                kind: 'dialogue',
                speaker: '审问院暗哨',
                text: '站住！审问院前两天刚换了新纹，拿旧徽章想蒙混过关——你是昨晚闯地牢的人！',
              },
              {
                kind: 'narration',
                text: '审问院暗哨发起了攻击。',
              },
              {
                kind: 'direction',
                text: '遭遇战开始。迅速解决两名暗哨，抢在警报传开前切入广场内环。',
              },
            ],
          },
        ],
      },
      {
        phase: 'complete',
        title: '钟声响起',
        map: '帝国首都广场',
        cast: ['凯恩'],
        blocks: [
          {
            kind: 'direction',
            text: '广场钟声沉沉敲响。凯恩隐身在石柱阴影后，望向中央灯火通明的高台。',
          },
          {
            kind: 'narration',
            text: '新圣女册封仪式开始了。',
          },
        ],
      },
    ],
  },

  {
    id: 'seq-28',
    order: 28,
    chapter: 'ch2',
    actTitle: '第三幕 · 册封仪式',
    title: '虚假的悼词',
    kind: 'main',
    gameplayType: '高潮剧情演出 / 破阵突进',
    acceptCondition: '「广场前夜」交付后自动接取',
    goals: [
      '目睹高台上的册封仪式，确认尤希娅的处境',
      '配合卡娜与鑫迪的牵制，击败内环审问院护卫杀上高台',
    ],
    maps: ['帝国首都广场'],
    delivery: '突破内环护卫并踏上帝国首都广场高台',
    description:
      '尤希娅正受约哈洛秘术操控，站在高台上机械念出「前任圣女遇害」的假悼词。趁卡娜与鑫迪制造破绽，强攻杀上高台。',
    summary:
      '全章最尖锐的镜像构图：当年原版「守护圣女」中，尤希娅在同一座广场鼓起勇气推翻假讲稿；今夜却在约哈洛控制下，亲口念出宣告自己死亡的假悼词。三人默契发难，正式引爆决战。',
    callbacks: [
      '强烈镜像原版「守护圣女」：同一广场、同一高台，由当众揭谎变为受控念诵自己的假悼词',
      '回收第一章「长老的预言」：光并未转移，帝国口中的「新圣女」正是被遮蔽气息的尤希娅',
    ],
    assetChecks: [
      '尤希娅高台受控状态需挂接紫黑秘术微光特效',
      '高台东侧骚动提示与西侧鑫迪远程击倒祭司演出',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '镜像高台',
        map: '帝国首都广场',
        cast: ['凯恩', '教皇 埃洛斯沃斯', '约哈洛', '尤希娅', '帝国市民', '贝勒塞卫兵'],
        blocks: [
          {
            kind: 'direction',
            text: '教皇 埃洛斯沃斯立于高台中央，约哈洛领着一名白衣少女上前。少女周身浮现紫黑咒光，正是尤希娅。',
          },
          {
            kind: 'dialogue',
            speaker: '教皇 埃洛斯沃斯',
            text: '遵从神谕的人们啊！前任光之圣女已惨遭艾伦尼异教徒杀害。',
          },
          {
            kind: 'dialogue',
            speaker: '教皇 埃洛斯沃斯',
            text: '幸得神明垂怜，新的光之化身已降临帝国。今夜，由新圣女向诸位亲自传达神的谕旨！',
          },
          {
            kind: 'direction',
            text: '约哈洛在尤希娅身后施法，紫黑咒光亮起。尤希娅面向台下开口。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '前任圣女已被艾伦尼异教徒杀害。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '凡背弃神谕者，皆为帝国之敌。神明已降下裁决……',
          },
          {
            kind: 'dialogue',
            speaker: '帝国市民',
            text: '等等……这位新圣女，怎么长得和从前那位一模一样？',
          },
          {
            kind: 'dialogue',
            speaker: '贝勒塞卫兵',
            text: '闭嘴！亵渎神迹者格杀勿论！',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '（和上次一样的高台。）',
            note: '极简一句内心独白，直接点出与原版「守护圣女」的镜像关系。',
          },
        ],
      },
      {
        phase: 'during',
        title: '破阵上台',
        map: '帝国首都广场',
        cast: ['凯恩', '卡娜', '鑫迪', '审问院祭司', '审问院护卫'],
        blocks: [
          {
            kind: 'direction',
            text: '广场东侧骤起火光，外围骑士团阵型大乱；西侧石廊飞出数箭，两名布阵的审问院祭司倒地。',
          },
          {
            kind: 'narration',
            text: '卡娜牵制了外围警卫，鑫迪击倒了布阵的审问院祭司。',
          },
          {
            kind: 'dialogue',
            speaker: '审问院护卫',
            text: '有刺客！护住教皇大人！',
          },
          {
            kind: 'direction',
            text: '凯恩冲破内环防线。遭遇战开始，击败阻拦的审问院护卫后直登高台。',
          },
        ],
      },
      {
        phase: 'complete',
        title: '登台',
        map: '帝国首都广场',
        cast: ['凯恩', '教皇 埃洛斯沃斯', '约哈洛', '尤希娅'],
        blocks: [
          {
            kind: 'direction',
            text: '凯恩踏上高台石阶。尤希娅仍站立原地，教皇 埃洛斯沃斯连退两步。',
          },
          {
            kind: 'dialogue',
            speaker: '教皇 埃洛斯沃斯',
            text: '是你？！黑暗教团的余孽！竟然敢闯上册封高台！',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '放开她。',
          },
        ],
      },
    ],
  },

  {
    id: 'seq-29',
    order: 29,
    chapter: 'ch2',
    actTitle: '第三幕 · 册封仪式',
    title: '教皇的末路',
    kind: 'main',
    gameplayType: '剧情大反转 / 高台亲卫遭遇战 / 固定死亡',
    acceptCondition: '「虚假的悼词」交付后自动接取',
    goals: [
      '在高台上与教皇、约哈洛正面摊牌',
      '击溃听令阻击的审问院精锐亲卫，直逼约哈洛',
      '面对被约哈洛强行激狂反噬的半龙多巴洛克',
    ],
    maps: ['帝国首都广场'],
    delivery: '击溃审问院亲卫并触发约哈洛激狂半龙多巴洛克',
    description:
      '你杀上高台打断了册封仪式，然而真正露出獠牙的并非教皇。杀穿扑上高台的审问院亲卫，直面约哈洛。',
    summary:
      '全章最震撼的政变反转：约哈洛当众反水刺杀教皇 埃洛斯沃斯（固定死亡），反诬教皇勾结余孽令帝国大乱，并命审问院精锐亲卫阻击凯恩；击溃亲卫后约哈洛亮出「混沌之心」，强行引动半龙多巴洛克体内残余混沌之力激狂反噬，逼其扑向最恨的凯恩。',
    callbacks: [
      '角色命运账本：教皇 埃洛斯沃斯固定死亡，不洗白',
      '回收原版「前往神圣骑士团」鑫迪偷听内容与世界真相「约哈洛与混沌之心」',
      '修复半龙多巴洛克立场：并非听命于约哈洛，而是被混沌之心强行引爆体内残力、失智扑向最恨的凯恩',
    ],
    assetChecks: [
      '教皇中招倒地死亡演出、审问院精锐亲卫遭遇战与约哈洛紫黑暗芒特效',
      '混沌之心悬浮微光特效与高台石阶崩裂表现',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '反水',
        map: '帝国首都广场',
        cast: ['凯恩', '教皇 埃洛斯沃斯', '约哈洛', '尤希娅', '审问院精锐亲卫'],
        blocks: [
          {
            kind: 'dialogue',
            speaker: '教皇 埃洛斯沃斯',
            text: '约哈洛！还愣着干什么！快把他拿下！别忘了是谁让你掌管审问院的！',
          },
          {
            kind: 'direction',
            text: '约哈洛站在教皇身后，停下脚步，没有上前阻拦凯恩。',
          },
          {
            kind: 'dialogue',
            speaker: '约哈洛',
            text: '啧啧……真是的，埃洛斯沃斯。你到现在还以为，审问院代代秘传的禁忌，是为了替你守住这张教皇椅子吗？',
          },
          {
            kind: 'dialogue',
            speaker: '教皇 埃洛斯沃斯',
            text: '你、你疯了？！你在说什么——',
          },
          {
            kind: 'direction',
            text: '约哈洛抬手一挥，一道紫黑暗芒当众贯透教皇 埃洛斯沃斯胸口。教皇倒地气绝。',
          },
          {
            kind: 'narration',
            text: '约哈洛当众杀死了教皇 埃洛斯沃斯。',
          },
          {
            kind: 'dialogue',
            speaker: '约哈洛',
            text: '贝勒塞的子民们看清楚了！埃洛斯沃斯私通黑暗教团余孽，伪造圣女死讯，妄图窃取神圣之力！',
          },
          {
            kind: 'dialogue',
            speaker: '约哈洛',
            text: '如今罪人伏诛，刺客就在台上——审问院亲卫，拿下他！',
          },
          {
            kind: 'direction',
            text: '台下市民四散奔逃，普通卫兵乱作一团；数名审问院精锐亲卫听令冲上高台。',
          },
        ],
      },
      {
        phase: 'during',
        title: '混沌之心',
        map: '帝国首都广场',
        cast: ['凯恩', '约哈洛', '尤希娅', '审问院精锐亲卫'],
        blocks: [
          {
            kind: 'narration',
            text: '审问院精锐亲卫涌上高台拦住了去路。',
          },
          {
            kind: 'direction',
            text: '遭遇战开始。凯恩迅速击溃扑上高台的审问院精锐亲卫，直逼约哈洛与尤希娅。',
          },
          {
            kind: 'dialogue',
            speaker: '约哈洛',
            text: '这帮废物……连拖住你几步都办不到。',
          },
          {
            kind: 'direction',
            text: '约哈洛退后两步，从怀中托出一枚缠绕紫黑光芒的结晶——混沌之心。',
          },
          {
            kind: 'dialogue',
            speaker: '约哈洛',
            text: '不过无所谓了。光之圣女的印记、古代神殿的遗物……盘子已经摆好，剩下的，等你们自己送上门来就是。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '把东西和人都留下。',
          },
          {
            kind: 'dialogue',
            speaker: '约哈洛',
            text: '啧啧，急什么。你和那位旧上司的账还没算完呢。',
          },
        ],
      },
      {
        phase: 'complete',
        title: '龙影降临',
        map: '帝国首都广场',
        cast: ['凯恩', '约哈洛', '半龙多巴洛克', '卡娜', '鑫迪'],
        blocks: [
          {
            kind: 'direction',
            text: '约哈洛举起混沌之心催动法力，刺目紫黑光浪向高台后方扩散。画面剧烈震动，半龙多巴洛克嘶吼着破开石阶冲上高台。',
          },
          {
            kind: 'dialogue',
            speaker: '半龙多巴洛克',
            text: '呃啊啊——约哈洛！！你对我做了什么——！！',
          },
          {
            kind: 'dialogue',
            speaker: '约哈洛',
            text: '不过是替你把体内剩下的混沌之力再烧旺些罢了。瞧瞧，你最恨的走狗就在面前呢。',
            note: '约哈洛以混沌之心强行引爆多巴洛克体内残力激狂反噬，合理解释多巴洛克扑向凯恩而不听命的矛盾。',
          },
          {
            kind: 'dialogue',
            speaker: '半龙多巴洛克',
            text: '凯恩……！！杀了你！！先撕碎你！！',
          },
          {
            kind: 'narration',
            text: '被混沌之心彻底激狂的半龙多巴洛克挡住了去路。',
          },
          {
            kind: 'direction',
            text: '卡娜与鑫迪从高台两侧赶到，拦住蜂拥而上的审问院残兵。',
          },
          {
            kind: 'dialogue',
            speaker: '卡娜',
            text: '凯恩！外面的交给我们，宰了这头怪物！',
          },
        ],
      },
    ],
  },

  {
    id: 'seq-30',
    order: 30,
    chapter: 'ch2',
    actTitle: '第三幕 · 册封仪式',
    title: '龙骸',
    kind: 'main',
    gameplayType: '第二章最终 Boss 战',
    acceptCondition: '「教皇的末路」交付后自动接取',
    goals: [
      '在帝国首都广场高台正面迎战并击败半龙多巴洛克',
      '逼退约哈洛，夺回尤希娅',
    ],
    maps: ['帝国首都广场'],
    delivery: '彻底击败半龙多巴洛克',
    description:
      '约哈洛引爆了半龙多巴洛克体内的混沌残力。击败这头彻底失控的怪物，替卓拉德了结这笔血债。',
    summary:
      '第二章最终 Boss 战。两阶段激战彻底击败半龙多巴洛克（固定死亡，不洗白），替卓拉德报仇；约哈洛见势不妙携混沌之心脱身，留下阴冷余韵。',
    callbacks: [
      '角色命运账本：多巴洛克固定死亡，不洗白',
      '回收原版记忆迷宫4层「变成巨龙的多巴洛克」',
      '呼应「最后一道命令」：替卓拉德清算血债',
    ],
    assetChecks: [
      '半龙多巴洛克 Boss 二阶段暴走形态配色与紫黑焰环技能特效',
      '战败化作龙骸倒地演出与约哈洛暗影传送离场特效',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '最后的执念',
        map: '帝国首都广场',
        cast: ['凯恩', '半龙多巴洛克', '约哈洛'],
        blocks: [
          {
            kind: 'direction',
            text: '半龙多巴洛克周身爆出刺眼紫黑光焰，动作略显踉跄。',
          },
          {
            kind: 'dialogue',
            speaker: '半龙多巴洛克',
            text: '卓拉德那个老东西……死前还敢伤我！下一个就是你，凯恩！',
          },
          {
            kind: 'dialogue',
            speaker: '半龙多巴洛克',
            text: '咳哈哈哈……帝国、教团、古代的力量，全都该是我的！谁也别想抢走！',
          },
          {
            kind: 'narration',
            text: '半龙多巴洛克发起了决死猛攻。',
          },
        ],
      },
      {
        phase: 'during',
        title: '龙骸崩解',
        map: '帝国首都广场',
        cast: ['凯恩', '半龙多巴洛克'],
        blocks: [
          {
            kind: 'direction',
            text: '第二章 Boss 战开始。半血进入二阶段，多巴洛克理智彻底烧尽，狂暴释放紫黑焰环冲击高台。',
          },
          {
            kind: 'dialogue',
            speaker: '半龙多巴洛克',
            text: '呃啊啊啊——不够！还不够强！把力量全都给我！',
          },
        ],
      },
      {
        phase: 'complete',
        title: '残骸与遁走',
        map: '帝国首都广场',
        cast: ['凯恩', '半龙多巴洛克', '约哈洛', '卡娜', '鑫迪', '尤希娅'],
        blocks: [
          {
            kind: 'direction',
            text: '凯恩迎击击溃紫黑焰环，半龙多巴洛克庞大身躯倒塌，紫黑光芒溃散。',
          },
          {
            kind: 'dialogue',
            speaker: '半龙多巴洛克',
            text: '咳……约哈洛……你算计了……所有人……',
          },
          {
            kind: 'narration',
            text: '半龙多巴洛克彻底倒下了。',
          },
          {
            kind: 'direction',
            text: '卡娜与鑫迪解决完高台残兵合围上前。约哈洛退后两步，松开扣向尤希娅的手。',
          },
          {
            kind: 'dialogue',
            speaker: '约哈洛',
            text: '啧啧……真是的。本来还打算把她也带走的。',
          },
          {
            kind: 'dialogue',
            speaker: '约哈洛',
            text: '不过没关系。神圣力的印记已经刻进来了……我们很快会再见的，凯恩。',
          },
          {
            kind: 'direction',
            text: '紫黑传送光芒闪过，约哈洛携混沌之心消失在高台之上。',
          },
          {
            kind: 'dialogue',
            speaker: '鑫迪',
            text: '圣女！她站不住了！',
          },
        ],
      },
    ],
  },

  {
    id: 'seq-31',
    order: 31,
    chapter: 'ch2',
    actTitle: '第三幕 · 册封仪式',
    title: '醒来的人',
    kind: 'main',
    gameplayType: '核心剧情 / 解除秘术 / 告白回响分支',
    acceptCondition: '「龙骸」交付后自动接取',
    goals: [
      '用雷顿的清心药剂解除尤希娅身上的控制秘术',
      '护送尤希娅撤回黑暗骑士团地下训练场2安全处',
      '向尤希娅交代雪之精灵部落与这四十天发生的事',
    ],
    maps: ['帝国首都广场', '黑暗骑士团地下训练场2'],
    delivery: '在黑暗骑士团地下训练场2与苏醒的尤希娅完成交谈',
    description:
      '约哈洛带着混沌之心逃脱，尤希娅受秘术反噬昏倒在高台。立刻使用清心药剂为她解除控制，再护送她撤回地下藏身处。',
    summary:
      '全章最核心的重逢场面。尤希娅苏醒后的第一句话严格按前期「寻找被忘却的某物」凯恩对告白的回应分两条分支；回到安全处后，雷顿向尤希娅赎罪，凯恩如实交代雪之精灵部落与卓拉德的死讯，尤希娅温柔坚定地决定同行。',
    callbacks: [
      '前期插桩「寻找被忘却的某物」：凯恩回应尤希娅告白的选择直接决定重逢第一句对白',
      '回收「赎罪的配方」「解药成」：清心药剂解除秘术，雷顿完成赎罪闭环',
      '回收第一章「沉默的部落」：向尤希娅坦白治愈师之死、部落警卫队长阵亡与艾丽恩四十天的照料',
    ],
    assetChecks: [
      '清心药剂白光解咒特效与尤希娅紫黑咒纹消散演出',
      '地下训练场2全员重聚站位（凯恩、尤希娅、卡娜、鑫迪、雷顿、卡茵）',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '秘术消散',
        map: '帝国首都广场',
        cast: ['凯恩', '尤希娅', '卡娜', '鑫迪'],
        blocks: [
          {
            kind: 'direction',
            text: '尤希娅双膝一软向前倒去，凯恩抢步接住她，取出雷顿的清心药剂洒在紫黑咒纹上。',
          },
          {
            kind: 'direction',
            text: '柔和白光亮起，缠绕尤希娅身周的紫黑光纹消散。',
          },
          {
            kind: 'narration',
            text: '清心药剂断开了约哈洛的精神控制秘术。',
          },
          {
            kind: 'branch',
            condition:
              '前期「寻找被忘却的某物」回应尤希娅告白选择了「我不知道什么是喜欢……但我不会离开」',
            note: '告白回响分支一（人心线）：尤希娅睁眼第一句直接呼应那句「不会离开」。',
            blocks: [
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '凯恩……',
              },
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '你真的，没有离开。',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '嗯。',
              },
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '刚才一直很黑，我听见自己说了很多违心的话……可我一直想着，你一定会来找我的。',
              },
            ],
            otherwise: [
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '凯恩？',
              },
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '对不起，又把你卷进来了……',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '是我自己来的。',
              },
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '……谢谢你。',
              },
            ],
          },
          {
            kind: 'dialogue',
            speaker: '鑫迪',
            text: '圣女，您终于醒了！',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '鑫迪？还有卡娜……你们都没事，太好了。',
          },
          {
            kind: 'dialogue',
            speaker: '卡娜',
            text: '叙旧留到安全的地方！骑士团快回过神来了，快撤！',
          },
        ],
      },
      {
        phase: 'complete',
        title: '这四十天',
        map: '黑暗骑士团地下训练场2',
        cast: ['凯恩', '尤希娅', '卡娜', '鑫迪', '雷顿', '卡茵'],
        blocks: [
          {
            kind: 'screen',
            text: '众人趁帝国首都陷入无主大乱，护着尤希娅退回了地下藏身处。',
          },
          {
            kind: 'direction',
            text: '地下训练场内，雷顿见尤希娅安然坐定，上前躬身。',
          },
          {
            kind: 'dialogue',
            speaker: '雷顿',
            text: '圣女大人……当年博鲁扎男爵用来造魔力虫的材料，是我替他找来的。对不起。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '要是没有你的药，我现在还被困在高台上呢。是你救了我，别再自责了。',
          },
          {
            kind: 'direction',
            text: '雷顿退到一旁。尤希娅转向凯恩。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '凯恩，瑟林湖之后到底过去多久了？雪之精灵部落还好吗？',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '四十天。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '帝国士兵追进了部落。治愈师死了，部落警卫队长也没活下来，长老受了重伤。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '怎么会这样……那艾丽恩呢？',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '她活着，在雪原洞穴里照看了我四十天。是长老说光没有移走，你一定还活着。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '还有，卓拉德昨晚死在了骑士团地牢外。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '……',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '治愈师、部落警卫队长、艾伦尼的士兵，还有那位团长……那么多人都因为这些事丢了性命。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '凯恩，接下来不管去哪里，带上我吧。这次我不能再只看着你们往前走了。',
            note: '衔接第三章情绪线：回归原版尤希娅温柔坚定的口吻，去掉套路宣誓腔。',
          },
        ],
      },
    ],
  },

  {
    id: 'seq-32',
    order: 32,
    chapter: 'ch2',
    actTitle: '第三幕 · 册封仪式',
    title: '破局的起点',
    kind: 'main',
    gameplayType: '章末收束 / 开启第三章与可选大支线',
    acceptCondition: '「醒来的人」交付后自动接取',
    goals: [
      '取出退役骑士留下的「破旧的剑把」，确认它对尤希娅的反应',
      '接见闯入藏身处的商路信使，收下沃尔达克的求援信',
      '确定下一步去向（推进第三章，或先赴钢之兽人部落支援）',
    ],
    maps: ['黑暗骑士团地下训练场2', '冰海之村外围'],
    delivery: '完成章末商议并收下沃尔达克求援信',
    description:
      '帝国无主、约哈洛携混沌之心逃遁，而冰海之村的真相仍在北境等着你们。整理手头线索，准备迈出破局的第一步。',
    summary:
      '第二章收束与双线展开：凯恩与尤希娅同时触碰「破旧的剑把」使其首次发出微光回应，直指第三章「重返记忆之门」与英雄王亚尔文真相；同时送达沃尔达克的染红兽皮求援信，正式开启可选大支线「骨之兽人的王」。章末切镜头展示凯萨尔在冰海之村外发现旧入口已被贝伦多设暗阵冰封、决定先南下追查约哈洛与破阵钥匙并命费罗赛普妮留守盯梢，与第三章 #S46 严丝合缝。',
    callbacks: [
      '原版「难得的平稳」「寻找被忘却的某物」：退役骑士留下的「破旧的剑把」首次亮起微光',
      '原版「凯恩的记忆」：艾丽尼娅说过可以再次通过记忆之门回去，成为第三章开端',
      '开启可选大支线「骨之兽人的王」（#S33～#S38），回收沃尔达克「赴汤蹈火」的承诺',
      '章末插叙对齐第三章 #S46：解释凯萨尔南下、费罗赛普妮得以独自脱身找凯恩做交易的完整动线',
    ],
    assetChecks: [
      '破旧的剑把光暗双色微光特效',
      '商路信使进场与兽皮求援信道具图标',
      '章末过场需冰原背景与凯萨尔、费罗赛普妮出场演出',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '剑把的回应',
        map: '黑暗骑士团地下训练场2',
        cast: ['凯恩', '尤希娅', '卡娜', '鑫迪', '雷顿'],
        blocks: [
          {
            kind: 'dialogue',
            speaker: '鑫迪',
            text: '教皇死了，首都的军队一时半会儿顾不上城外。我和卡娜先留在外围盯紧审问院残部，同时给艾伦尼报信。',
          },
          {
            kind: 'dialogue',
            speaker: '卡娜',
            text: '你们呢？约哈洛逃了，贝伦多又躲在冰海之村底下。凭现在这样撞上去，还是打不过混沌之心。',
          },
          {
            kind: 'direction',
            text: '凯恩从怀中取出那截「破旧的剑把」，放在桌上。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '那是……我们在古代精灵神殿外捡到的剑把？',
          },
          {
            kind: 'direction',
            text: '尤希娅伸手轻触剑把。她的手与凯恩贴在一处，破旧的剑把亮起一白一暗两道微光，很快隐去。',
          },
          {
            kind: 'narration',
            text: '破旧的剑把第一次发出了微光回应。',
          },
          {
            kind: 'dialogue',
            speaker: '雷顿',
            text: '哎呀！光和暗……居然没有互相排斥，一起亮起来了？',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '梦里那位退役骑士给的东西。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '刚才我们两个一碰，它就亮了。凯恩，你说过在记忆世界里见过艾丽尼娅，对吗？',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '她说过，记忆之门可以再进去。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '那在北上冰海之村前，我们先去问问她吧。弄清楚这截剑把到底是什么。',
          },
        ],
      },
      {
        phase: 'complete',
        title: '染红的兽皮信',
        map: '黑暗骑士团地下训练场2',
        cast: ['凯恩', '尤希娅', '卡娜', '商路信使'],
        blocks: [
          {
            kind: 'direction',
            text: '入口石阶传来急促脚步声。卡娜领着一名带伤的商路信使走进地下训练场。',
          },
          {
            kind: 'dialogue',
            speaker: '卡娜',
            text: '这人在巷口到处打听圣女和黑衣护卫的下落，差点撞进巡防队手里，我把他带下来了。',
          },
          {
            kind: 'dialogue',
            speaker: '商路信使',
            text: '总算找着你们了！这是钢之兽人部落的沃尔达克大人托商队拼死送来的急信！',
          },
          {
            kind: 'direction',
            text: '信使递上一封封口染红的兽皮信。凯恩展开速览。',
          },
          {
            kind: 'narration',
            text: '信上写着：真正的兹赫库鲁夏卷土重来，浑身缠绕紫黑邪气，钢之兽人防线濒临崩溃，沃尔达克紧急求援。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '是沃尔达克……当年在兽人部落多亏他帮忙。信里说骨之兽人身上也缠着紫黑邪气。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '和约哈洛用的一样。',
          },
          {
            kind: 'narration',
            text: '沃尔达克的急信已到手。此刻可先驰援钢之兽人部落，亦可径直启程前往记忆之门。',
          },
        ],
      },
      {
        phase: 'interlude',
        title: '章末插叙 · 极北风雪',
        map: '冰海之村外围',
        cast: ['凯萨尔', '费罗赛普妮'],
        trigger: '第二章完结后切镜头演出',
        blocks: [
          {
            kind: 'screen',
            text: '同一时刻，极北冰原。',
          },
          {
            kind: 'direction',
            text: '风雪之中，凯萨尔与费罗赛普妮停在冰海之村外的高坡上。远处的冰封入口泛着幽暗阵纹。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '首都传来的消息你听说了吧。约哈洛当众杀了教皇，你弟弟把圣女救走了，卓拉德死在了骑士团总部。',
          },
          {
            kind: 'dialogue',
            speaker: '凯萨尔',
            text: '卓拉德死了？',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '死得倒是利索。不过眼前这摊子更麻烦。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '贝伦多把冰海之村的旧入口全冰封了，还布了专克一号容器的暗阵，硬闯只会吃亏。',
          },
          {
            kind: 'dialogue',
            speaker: '凯萨尔',
            text: '哼，老东西防我防得倒严实。',
          },
          {
            kind: 'dialogue',
            speaker: '凯萨尔',
            text: '而且南边刚才透出来的那股动静……约哈洛真的动了混沌之心。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '怎么，改变主意了？',
          },
          {
            kind: 'dialogue',
            speaker: '凯萨尔',
            text: '我先南下追查约哈洛的落脚处，再找破阵的钥匙。你留在这儿盯紧贝伦多，别让他把冰层底下的东西转移了。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '行啊，听你的。',
            note: '费罗赛普妮表面应承留守，实则已萌生瞒着凯萨尔去见凯恩做交易的念头，无缝衔接第三章 #S46。',
          },
        ],
      },
    ],
  },
];
