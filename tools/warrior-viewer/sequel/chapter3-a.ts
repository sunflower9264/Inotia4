import type { SequelQuest } from './types.ts';

export const CHAPTER3_PART_A_QUESTS: readonly SequelQuest[] = [
  {
    id: 'seq-39',
    order: 39,
    chapter: 'ch3',
    actTitle: '第一幕 · 两百年前的名字',
    title: '双手的回应',
    kind: 'main',
    gameplayType: '剧情过渡 / 伏笔触发',
    acceptCondition: '「破局的起点」交付后自动接取',
    goals: [
      '在黑暗骑士团地下训练场2与同伴敲定分工，与尤希娅启程',
      '前往帝国首都记忆之门入口，与尤希娅对话',
    ],
    maps: ['黑暗骑士团地下训练场2', '帝国首都', '记忆之门'],
    delivery: '抵达记忆之门入口与尤希娅对话',
    description: '帝国首都乱局未定，约哈洛携混沌之心遁走。你与尤希娅决定先闯帝国首都的记忆之门，向艾丽尼娅查清「破旧的剑把」的来历。',
    summary: '承接「破局的起点」，卡娜与鑫迪留在首都外围盯防审问院残部，并提前护送雷顿转移至矮人部落暂避；凯恩与尤希娅独闯帝国首都记忆之门，剑把因临近精神世界入口产生更强烈的二次共鸣，二人完成行前确认。',
    callbacks: [
      '紧承「破局的起点」剑把首次微光回应，在记忆之门前触发二次强共鸣',
      '回收「最后的记忆2」艾丽尼娅说过「可以再次进入」精神世界的伏笔',
      '提前交代雷顿随鑫迪转移至矮人部落暂避，为「电流与炼金」顺滑铺垫',
      '分支呼应前期「寻找被忘却的某物」中对尤希娅告白的回应',
    ],
    assetChecks: [
      '核对黑暗骑士团地下训练场2中尤希娅、卡娜、鑫迪、雷顿的站位摆放',
      '为「破旧的剑把」临近记忆之门时的强光共鸣复用已有光效素材',
      '确认帝国首都记忆之门入口在主线后仍可重新进入并触发新脚本',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '分工启程',
        map: '黑暗骑士团地下训练场2',
        cast: ['凯恩', '尤希娅', '卡娜', '鑫迪', '雷顿'],
        trigger: '「破局的起点」结束后自动触发',
        blocks: [
          {
            kind: 'direction',
            text: '黑暗骑士团地下训练场2。雷顿收拾好药匣站在石台旁，卡娜与鑫迪守在入口一侧。',
          },
          {
            kind: 'dialogue',
            speaker: '卡娜',
            text: '首都戒严还没撤，这间地下训练场迟早会被审问院残部摸进来。我留在外围盯防，鑫迪先护送雷顿去矮人部落暂避，安顿完再回来和我汇合。',
          },
          {
            kind: 'dialogue',
            speaker: '雷顿',
            text: '矮人部落有炉子也有现成矿材。我到了那边先备着中和药剂，你们查完记忆之门若有急用，直接来找我就是。',
          },
          {
            kind: 'dialogue',
            speaker: '鑫迪',
            text: '等我把雷顿先生安顿好，就立刻赶回首都外围接应艾伦尼的援军。记忆之门就在帝国首都，人多反而打眼，你们两个快去快回。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '拜托你们了，鑫迪、卡娜。雷顿先生，路上小心。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '走吧。',
          },
          {
            kind: 'narration',
            text: '尤希娅正式加入队伍。',
          },
        ],
      },
      {
        phase: 'complete',
        title: '记忆之门前的二次共鸣',
        map: '记忆之门',
        cast: ['凯恩', '尤希娅'],
        trigger: '二人避开巡逻，抵达帝国首都的记忆之门入口前',
        blocks: [
          {
            kind: 'direction',
            text: '二人停在记忆之门前。门面泛起淡蓝波纹，凯恩怀中的「破旧的剑把」骤然亮起比在地下训练场时更盛的白光。',
          },
          {
            kind: 'narration',
            text: '临近记忆之门，破旧的剑把发出了强烈的共鸣光芒。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '比刚才在训练场里亮得多……它在呼应门里的气息。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '这扇门只连着我的精神世界，你进不去。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '嗯，我就在门外守着。雪之精灵长老说过，两百年前也有两个人去过神殿。我在瑟林湖也说过——如果是你的话，也许能斩断这不断延续的命运的枷锁。',
          },
          {
            kind: 'branch',
            condition: '若前期「寻找被忘却的某物」回应过尤希娅的告白（人心线）',
            blocks: [
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '那时候你说不会离开。现在换我留在这里等你出来，凯恩。',
              },
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '这一次不是教皇、不是帝国，也不是艾伦尼叫我走的。是我自己要跟你查清这一切。',
              },
            ],
            otherwise: [
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '我知道你从不轻易答应谁，也不是要你替我背什么责任。',
              },
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '只是这一次，不是帝国，也不是艾伦尼替我选的路。我想自己走下去，和你一起。',
              },
            ],
          },
          {
            kind: 'choice',
            prompt: '踏入记忆之门前，如何回应尤希娅？',
            options: [
              {
                label: '「前面会比瑟林湖更危险。等我出来，跟紧我。」',
                effects: [
                  { axis: 'humanity', delta: 1, note: '坦率接纳尤希娅同行并护她周全' },
                ],
                flagTag: 'yushia-promise-ch3',
                impactSummary: '人心 +1。尤希娅坚定点头，二人达成行前约定。',
                blocks: [
                  {
                    kind: 'dialogue',
                    speaker: '尤希娅',
                    text: '嗯。这次我不会再被推到台前，也不会再让你一个人扛下去了。',
                  },
                ],
              },
              {
                label: '「在外面别乱走。我问完就出来。」',
                effects: [],
                flagTag: 'yushia-promise-silent',
                impactSummary: '维持克制口吻，尤希娅留在门外守候。',
                blocks: [
                  {
                    kind: 'dialogue',
                    speaker: '尤希娅',
                    text: '还是老样子。带上剑把进去吧，艾丽尼娅一定认得它。',
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'seq-40',
    order: 40,
    chapter: 'ch3',
    actTitle: '第一幕 · 两百年前的名字',
    title: '精神世界的故人',
    kind: 'main',
    gameplayType: '核心剧情对话 / 世界观揭秘',
    acceptCondition: '「双手的回应」交付后自动接取',
    goals: [
      '独自进入记忆之门，与艾丽尼娅对话',
      '返回现实与门外的尤希娅会合',
    ],
    maps: ['凯恩的记忆最后一层5', '记忆之门'],
    delivery: '离开精神世界后在记忆之门外与尤希娅对话',
    description: '你独自踏入记忆之门，带着发出回应的破旧剑把再见艾丽尼娅，追问两百年前的真相。',
    summary: '全篇最重要的一场对话。艾丽尼娅看到剑把后亲口坦白自己正是两百年前的光之圣女，退役骑士则是上一代黑暗之子、英雄王亚尔文；她阐明光暗轮回与破局之法，并指引二人前往浓雾村庄追查残存史料。',
    callbacks: [
      '彻底揭晓「艾丽尼娅」与「退役骑士（英雄王亚尔文）」的真实身份',
      '呼应原版「瑟林湖」艾丽尼娅称「我一直在注视着你」「你有着非常特殊的命运」',
      '分支呼应前期「最具威胁的对手」面对自身镜像时的选择',
    ],
    assetChecks: [
      '复用凯恩的记忆最后一层5（精神世界）场景与艾丽尼娅立绘/模型',
      '核对凯恩亮出剑把时的光效触发节点',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '重逢精神世界',
        map: '凯恩的记忆最后一层5',
        cast: ['凯恩', '艾丽尼娅'],
        trigger: '凯恩独自踏入记忆之门，黑幕转场后触发',
        blocks: [
          {
            kind: 'screen',
            text: '记忆之门闭合，现实的风声远去。',
          },
          {
            kind: 'direction',
            text: '精神世界尽头，艾丽尼娅转身看向走近的凯恩。',
          },
          {
            kind: 'dialogue',
            speaker: '艾丽尼娅',
            text: '凯恩，你回来了哦。是记忆又开始暴走了吗？',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '没有。我来问你一件事。',
          },
          {
            kind: 'direction',
            text: '凯恩取出「破旧的剑把」。剑把在精神世界里亮起微光。',
          },
          {
            kind: 'direction',
            text: '艾丽尼娅停在原地，久久没有开口。',
          },
          {
            kind: 'dialogue',
            speaker: '艾丽尼娅',
            text: '……你怎么会有这个。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '在古代精灵神殿外面，一个退役骑士给我的。他说太久没用名字，忘了。',
          },
          {
            kind: 'dialogue',
            speaker: '艾丽尼娅',
            text: '连名字……都忘了吗。',
          },
          {
            kind: 'dialogue',
            speaker: '艾丽尼娅',
            text: '他叫亚尔文。',
          },
        ],
      },
      {
        phase: 'during',
        title: '两百年前的圣女与英雄王',
        map: '凯恩的记忆最后一层5',
        cast: ['凯恩', '艾丽尼娅'],
        trigger: '紧接开场对话展开',
        blocks: [
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '亚尔文。',
          },
          {
            kind: 'dialogue',
            speaker: '艾丽尼娅',
            text: '两百年前封印黑暗神的英雄王。也是上一代黑暗之子。',
          },
          {
            kind: 'dialogue',
            speaker: '艾丽尼娅',
            text: '而我，是那一代的光之圣女。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '所以你第一次见我，就认得我体内的力量。',
          },
          {
            kind: 'dialogue',
            speaker: '艾丽尼娅',
            text: '嗯。因为我曾守在一个和你一样的人身边。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '黑暗神不是已经封住了。为什么还会有下一代。',
          },
          {
            kind: 'dialogue',
            speaker: '艾丽尼娅',
            text: '封印消不掉它的力量。每隔一个时代，黑暗都会挑出新的容器，光之神也会再降下圣女，逼着两人相遇、彼此压制。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '两百年前，你们为什么没彻底斩断它。',
          },
          {
            kind: 'dialogue',
            speaker: '艾丽尼娅',
            text: '因为我们不敢。',
          },
          {
            kind: 'dialogue',
            speaker: '艾丽尼娅',
            text: '亚尔文太怕失控伤到我，我也太怕失去他。最后我们谁都不敢把光和暗合到一起，只能用这把剑把黑暗神再封一次。',
          },
          {
            kind: 'dialogue',
            speaker: '艾丽尼娅',
            text: '剑碎了，封印只拖了两百年。他困进神殿的循环之路，我留在精神的夹缝里，再没见过他一面。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '把剑复原，就能结束轮回？',
          },
          {
            kind: 'dialogue',
            speaker: '艾丽尼娅',
            text: '这把剑本就是为了同时承接光与暗而铸的。条件只有一个——你们两个都心甘情愿，一起握紧完整的它。',
          },
          {
            kind: 'branch',
            condition: '若前期「最具威胁的对手」面对自身镜像时选择了「承认它也是我」',
            blocks: [
              {
                kind: 'dialogue',
                speaker: '艾丽尼娅',
                text: '我看见你面对过自己的影子，没逃，也没低头。凯恩，亚尔文当年没跨过去的坎，你已经迈出第一步了呢。',
              },
            ],
            otherwise: [
              {
                kind: 'dialogue',
                speaker: '艾丽尼娅',
                text: '不过要记住，如果黑暗之子不肯直面体内的黑暗，或是向它屈服，就算找齐碎片，也只能再造一次封印。',
              },
            ],
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '碎掉的剑刃在哪里。',
          },
          {
            kind: 'dialogue',
            speaker: '艾丽尼娅',
            text: '碎成了三块。大战后贝勒塞教团不愿承认英雄王也是黑暗容器，几乎烧光了他的记载。',
          },
          {
            kind: 'dialogue',
            speaker: '艾丽尼娅',
            text: '只有两百年前就封进雾里的浓雾村庄，教团的手没伸进去。去那里找找吧。',
          },
          {
            kind: 'dialogue',
            speaker: '艾丽尼娅',
            text: '凯恩……要是你们真能走到那一步，替我和亚尔文，把这场做了两百年的梦醒过来吧。',
          },
        ],
      },
      {
        phase: 'complete',
        title: '门外的誓言',
        map: '记忆之门',
        cast: ['凯恩', '尤希娅'],
        trigger: '凯恩步出记忆之门，返回现实',
        blocks: [
          {
            kind: 'screen',
            text: '光芒淡去，你回到了记忆之门外。',
          },
          {
            kind: 'direction',
            text: '尤希娅迎上前。凯恩简短将亚尔文、艾丽尼娅与三块断剑碎片的事告诉了她。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '两百年……一个守在循环之路，一个停在精神世界，连名字都忘了。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '凯恩，我不想变成下一个艾丽尼娅，也不要你变成下一个亚尔文。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '不会。先去浓雾村庄找当年的书卷。',
          },
        ],
      },
    ],
  },
  {
    id: 'seq-41',
    order: 41,
    chapter: 'ch3',
    actTitle: '第一幕 · 两百年前的名字',
    title: '被抹去的传记',
    kind: 'main',
    gameplayType: '重返旧地 / 遭遇战 + 遗稿破译',
    acceptCondition: '「精神世界的故人」交付后自动接取',
    goals: [
      '重返解封后的浓雾村庄遗迹',
      '解决徘徊在浓雾村庄空地的残余暗影',
      '查勘浓雾村庄旧宅1中费罗斯留下的密封石匣与手稿，查明断剑碎片下落',
    ],
    maps: ['浓雾森林4', '浓雾村庄', '浓雾村庄空地', '浓雾村庄旧宅1'],
    delivery: '在浓雾村庄旧宅1读完《英雄王亚尔文传记》夹页暗注',
    description: '按照艾丽尼娅的指引重返浓雾村庄。封印解除后，村民早已化灰安息，空无一人的旧宅中或许还留着两百年前的史料。',
    summary: '浓雾村庄已成空村。击退旧宅外徘徊的残余暗影后，二人查勘学者费罗斯在解封化灰前留下的密封石匣与校译手稿（按是否完成原版支线「历史学家」分流：完成过则直接读到校译本与绝笔短笺，未做过则循残页索引赴西南洞穴残堆取回古卷、由通晓古文的尤希娅现场拼读），查明三块断剑碎片散落于矮人矿山地下、古代精灵神殿与流放之地深处。',
    callbacks: [
      '严格承接原版浓雾村庄解封后村民化灰安息的结局，学者费罗斯仅以绝笔手稿留存',
      '直接回收原版支线「历史学家」（费罗斯与《200多年前封印黑暗神的英雄王的传记》及「一生中最好的研究」）',
      '直接回收原版支线「贝恩的暴行3」（平息战乱的英雄之一哈尔迪特，定位为亚尔文亲卫副官）',
      '自然铺垫尤希娅通晓古文字，为「流放之地的真相」辨认古碑文伏笔',
    ],
    assetChecks: [
      '复用浓雾村庄、浓雾村庄空地、浓雾村庄旧宅1地图（解封后空村状态，不放置任何活人村民 NPC）',
      '在浓雾村庄旧宅1桌案新增可交互物件「密封石匣与手稿」',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '空村残影',
        map: '浓雾村庄',
        cast: ['凯恩', '尤希娅'],
        trigger: '进入浓雾村庄',
        blocks: [
          {
            kind: 'direction',
            text: '浓雾村庄空无一人，屋舍沉寂。旧宅1外的空地上游荡着数道黑影。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '封印解开以后，村里的人都已经安息了……可旧宅外面还聚着残余的暗影。',
          },
          {
            kind: 'narration',
            text: '浓雾村庄空地上出现了徘徊的残余暗影。',
          },
        ],
      },
      {
        phase: 'during',
        title: '旧宅外的暗影',
        map: '浓雾村庄空地',
        cast: ['凯恩', '尤希娅'],
        trigger: '触发旧宅外的残余暗影遭遇战',
        blocks: [
          {
            kind: 'direction',
            text: '三名残余暗影从空地合围过来，锁区战斗开始。',
          },
          {
            kind: 'narration',
            text: '徘徊在浓雾村庄的残余暗影已被解决。',
          },
        ],
      },
      {
        phase: 'complete',
        title: '密封石匣与哈尔迪特暗注',
        map: '浓雾村庄旧宅1',
        cast: ['凯恩', '尤希娅'],
        trigger: '战后进入浓雾村庄旧宅1，查勘桌案上的密封石匣与手稿',
        blocks: [
          {
            kind: 'direction',
            text: '旧宅屋内空无一人，桌案正中摆着一只用蜡封口的石匣与一叠整齐的古卷手稿。',
          },
          {
            kind: 'branch',
            condition: '若玩家此前已完成原版支线「历史学家」',
            blocks: [
              {
                kind: 'narration',
                text: '石匣内放着校译完整的《英雄王亚尔文传记》，最上方压着一张字迹工整的短笺。',
              },
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '这是当年住在这间屋里的学者留下的……他早就知道封印一解，自己也会随之散去，所以临走前把古书封进了石匣。',
              },
              {
                kind: 'narration',
                text: '短笺上写着：「多亏你从西南洞穴找回这卷古书，临走前我总算做完了我一生中最好的研究。校译本留给还会回到此处的旅人。——费罗斯」',
              },
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '你看夹页里还有他连夜抄出来的暗注——写书的人叫哈尔迪特，是亚尔文王的亲卫副官。',
              },
            ],
            otherwise: [
              {
                kind: 'narration',
                text: '桌案上只留着半页未译完的索引，记着古卷藏于村庄西南洞穴的碎石堆下。',
              },
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '这里只剩半页目录，正本还在村子西南边的洞穴里。我们去把它找回来。',
              },
              {
                kind: 'screen',
                text: '二人循着索引前往西南洞穴，在残堆中寻回了两百年前的《英雄王传记》古卷，回到旧宅桌前摊开。',
              },
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '这是旧教团时期的古文字，我在圣堂典籍里读过……让我拼一拼夹页上的暗注。',
              },
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '写下夹页的人叫哈尔迪特，是英雄王亚尔文的亲卫副官。',
              },
            ],
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '潘德利一带流传过的那个英雄哈尔迪特。上面写了什么。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '上面说，亚尔文王本身就是黑暗容器。大战之后贝勒塞教团怕神权动摇，把亚尔文和并肩作战的盟友全都从史书里抹掉了。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '断剑碎片的位置。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '哈尔迪特记下了三处。第一块「光之刃片」，封在矮人矿山最深处的矿脉里。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '第二块「界之刃片」，托付给了古代精灵神殿的先王守护者。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '至于第三块「暗之刃片」……手记只写了一句：沉于流放之地最深层。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '矮人矿山最底层，就是我们当年替沃特找净化石的地方吧？',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '先去矿山下游找沃特。他最清楚矿底的情况。',
          },
        ],
      },
    ],
  },
  {
    id: 'seq-42',
    order: 42,
    chapter: 'ch3',
    actTitle: '第一幕 · 两百年前的名字',
    title: '矿山下的新村',
    kind: 'main',
    gameplayType: '重逢 / 村落防守战',
    acceptCondition: '「被抹去的传记」交付后自动接取',
    goals: [
      '前往矮人矿山下游，寻找恢复人形的沃特一行',
      '帮沃特击退骚扰村落的矿山魔物',
      '与沃特商议重返矿山最底层',
    ],
    maps: ['矮人部落东部区域', '矿山下游新村'],
    delivery: '在矿山下游新村与沃特对话',
    description: '按《英雄王传记》的线索南下矮人矿山，先去矿山下游寻找恢复人形后安家落户的沃特一行。',
    summary: '凯恩随身留着的「净化石项链」在靠近新村时隐隐发热。二人帮恢复人形的沃特击退骚扰村落的矿山魔物，沃特讲出清理矿底塌方时在当年搬走净化石原石的空石台底下发现刻字石坛与发光石芯的经过，主动带路下矿。',
    callbacks: [
      '严格延续原版「狼人的恢复」：净化石项链系沃特赠予凯恩之物，由凯恩一直随身携带',
      '衔接原版「获得净化石」：沃特帮矮人清理矿底塌方时在凯恩搬走原石的空石台底下发现石坛与石芯',
    ],
    assetChecks: [
      '确认「矿山下游新村」是否新建小型村落地图或复用矮人部落东部区域扩建',
      '准备人形沃特的 NPC 贴图（不可复用狼人造型）',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '矿道下的呼救',
        map: '矿山下游新村',
        cast: ['凯恩', '尤希娅', '沃特', '新村村民'],
        trigger: '抵达矿山下游新村外围',
        blocks: [
          {
            kind: 'direction',
            text: '矮人矿山下游建起几间木屋。一名身材高大的男子挡在村口，正与逼近的矿山魔物对峙。',
          },
          {
            kind: 'dialogue',
            speaker: '沃特',
            text: '快进屋！别让这些魔物闯进村子！',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '是沃特！他真的变回人了！',
          },
          {
            kind: 'narration',
            text: '矿山魔物冲向村口，战斗开始了。',
          },
        ],
      },
      {
        phase: 'during',
        title: '守卫新村',
        map: '矿山下游新村',
        cast: ['凯恩', '尤希娅', '沃特'],
        trigger: '与沃特协力击退骚扰村落的魔物',
        blocks: [
          {
            kind: 'direction',
            text: '凯恩与尤希娅迎上矿山魔物，沃特在村口护住村民。战斗结束后，魔物退散。',
          },
          {
            kind: 'narration',
            text: '骚扰村落的魔物已被击退。',
          },
        ],
      },
      {
        phase: 'complete',
        title: '项链与空石台下的石芯',
        map: '矿山下游新村',
        cast: ['凯恩', '尤希娅', '沃特'],
        trigger: '战后与沃特交谈',
        blocks: [
          {
            kind: 'dialogue',
            speaker: '沃特',
            text: '凯恩！圣女大人！真是你们！',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '看到你们变回人形、在这里安了家，真好。矮人们没再赶你们走了吧？',
          },
          {
            kind: 'dialogue',
            speaker: '沃特',
            text: '托你们带出原石的福，矮人村长划了这块地给我们落脚。平时帮着运矿修渠，总算过上安稳日子了。',
          },
          {
            kind: 'dialogue',
            speaker: '沃特',
            text: '就是这几天矿底老有怪动静，底层的魔物一直往外窜。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '走近矿口的时候，你当年给我的项链一直在发烫。',
          },
          {
            kind: 'direction',
            text: '凯恩取出随身留着的「净化石项链」与「破旧的剑把」。沃特神色一动，从怀中摸出半截半透明石芯。',
          },
          {
            kind: 'narration',
            text: '石芯、净化石项链与破旧的剑把彼此映照，亮起微光。',
          },
          {
            kind: 'dialogue',
            speaker: '沃特',
            text: '对上号了！那条项链你还留着啊……这块石芯是前阵子我帮矮人挖开矿底塌方时捡到的。',
          },
          {
            kind: 'dialogue',
            speaker: '沃特',
            text: '就在当年你搬走净化石原石的那座空石台底下！塌方震开了石台，下面露出一座刻满古字的石坛，缝里还透着光。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '那下面压着我要找的东西。带我们去最底层。',
          },
          {
            kind: 'dialogue',
            speaker: '沃特',
            text: '恩情都还没报完呢，带个路算什么。我这就领你们下去！',
          },
        ],
      },
    ],
  },
  {
    id: 'seq-43',
    order: 43,
    chapter: 'ch3',
    actTitle: '第二幕 · 三块碎片',
    title: '第一块碎片',
    kind: 'main',
    gameplayType: '迷宫重返 / Boss 战（古代圣坛守卫）',
    acceptCondition: '「矿山下的新村」交付后自动接取',
    goals: [
      '随沃特重返矿山最底层净化石圣坛',
      '击败苏醒的古代圣坛守卫',
      '取得「断剑碎片·光」',
    ],
    maps: ['矿山地下4层', '矿山最底层'],
    delivery: '在矿山最底层击败古守卫并与沃特对话',
    description: '在沃特带领下重返矿山最底层的净化石圣坛，探明净化石背后的真相并取出第一块断剑碎片。',
    summary: '抵达矿山最底层圣坛，揭晓净化石蕴含神圣气息正是因镇压了第一块断剑碎片，而狼人诅咒亦由碎片暗气外泄引起。击败苏醒的古守卫取得「断剑碎片·光」，狼人线圆满收尾。',
    callbacks: [
      '彻底解释原版「获得净化石」「净化石的守护灵」「狼人的恢复」的底层世界观成因',
      '沃特与矿山下游新村故事圆满收官',
    ],
    assetChecks: [
      '复用矿山地下4层与矿山最底层地图，核对最底层圣坛实体位置',
      '复用强化版守护灵/石像鬼模型作为古代圣坛守卫 Boss',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '重下矿底',
        map: '矿山地下4层',
        cast: ['凯恩', '尤希娅', '沃特'],
        trigger: '进入矿山地下4层通往最底层的入口',
        blocks: [
          {
            kind: 'dialogue',
            speaker: '沃特',
            text: '再往下就是空石台了。多普刚修过升降机，路比以前稳当。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '越往下，圣坛那边的气息越清楚。和刚才剑把发光时一样。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '前面有守卫的气息。小心。',
          },
        ],
      },
      {
        phase: 'during',
        title: '净化石圣坛与古守卫',
        map: '矿山最底层',
        cast: ['凯恩', '尤希娅', '沃特', '古代圣坛守卫'],
        trigger: '抵达矿山最底层净化石圣坛',
        blocks: [
          {
            kind: 'direction',
            text: '三人来到最底层石坛前。沃特将石芯放到台面，石坛发出亮光，露出嵌在石台中央的一截残刃。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '原来净化石不是天生的……是这块碎片里的圣光，浸润了周围的矿石。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '而碎片渗出的那一缕暗气，才让附近的狼人一直失控。',
          },
          {
            kind: 'dialogue',
            speaker: '沃特',
            text: '害了我们全族的诅咒，和救了我们的石头，竟是一体的……',
          },
          {
            kind: 'direction',
            text: '凯恩伸手取向石台中央的碎片。圣坛光柱骤亮，地面震动（镜头震动），古代圣坛守卫在祭坛前现身。',
          },
          {
            kind: 'narration',
            text: '沉睡在圣坛中的古代守卫苏醒了。',
          },
          {
            kind: 'direction',
            text: 'Boss 战开始：凯恩与尤希娅迎战古代圣坛守卫，沃特退至圣坛外侧戒备。',
          },
          {
            kind: 'narration',
            text: '古代圣坛守卫已被击败。你获得了「断剑碎片·光」。',
          },
        ],
      },
      {
        phase: 'complete',
        title: '因果合拢',
        map: '矿山最底层',
        cast: ['凯恩', '尤希娅', '沃特'],
        trigger: '击败古代圣坛守卫并取回「断剑碎片·光」',
        blocks: [
          {
            kind: 'direction',
            text: '碎片收入囊中后，圣坛周围躁动的气息随之平息，石台归于沉静。',
          },
          {
            kind: 'dialogue',
            speaker: '沃特',
            text: '那股闷气全散了！这下矿山和下游的新村，总算彻底安生了。',
          },
          {
            kind: 'dialogue',
            speaker: '沃特',
            text: '大忙我帮不上，不过下游的村子永远给你们留着门。累了就回来歇脚。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '等这一切结束，我们一定再来看你们。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '保重。下一处，去古代精灵神殿。',
          },
        ],
      },
    ],
  },
  {
    id: 'seq-44',
    order: 44,
    chapter: 'ch3',
    actTitle: '第二幕 · 三块碎片',
    title: '失窃的遗物',
    kind: 'main',
    gameplayType: '重返旧地 / 关键对话揭秘',
    acceptCondition: '「第一块碎片」交付后自动接取',
    goals: [
      '重返古代精灵神殿「回归之屋」面见精灵大长老',
      '向精灵大长老告知混沌之心失窃一事，并追问亚尔文的过去',
    ],
    maps: ['古代精灵神殿的入口', '回归之屋'],
    delivery: '在回归之屋与精灵大长老对话',
    description: '第一块碎片已经到手。动身前往古代精灵神殿的回归之屋，向精灵大长老寻访第二块断剑碎片，并告知约哈洛盗走混沌之心一事。',
    summary: '精灵大长老得知约哈洛盗走「混沌之心」后震怒自责，同时正面确认退役骑士就是英雄王亚尔文，并亲口揭晓：二人坠入循环之路时，是亚尔文先耗尽大半残魂替昏迷的尤希娅拔除了魔力虫，才只剩最后一口气守在雪原把剑把交给凯恩。',
    callbacks: [
      '修正并严格对齐原版与前章时间线：多巴洛克在神殿畸变逃回首都后才被解决，真凶是约哈洛',
      '正面收束尤希娅体内魔力虫在循环之路消失的悬案与顺序',
      '回收原版「古代之被隐藏的力量」约哈洛盗走混沌之心伏笔',
    ],
    assetChecks: [
      '复用古代精灵神殿的入口、回归之屋地图及精灵大长老灵魂立绘/贴图',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '重返神殿',
        map: '古代精灵神殿的入口',
        cast: ['凯恩', '尤希娅'],
        trigger: '进入古代精灵神殿的入口',
        blocks: [
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '上一次来这里，我还被魔力虫拖得走不动路。那时候总觉得，多活一天都是偷来的。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '大长老在回归之屋。进去吧。',
          },
        ],
      },
      {
        phase: 'complete',
        title: '循环之路的真意',
        map: '回归之屋',
        cast: ['凯恩', '尤希娅', '精灵大长老'],
        trigger: '在回归之屋与精灵大长老对话',
        blocks: [
          {
            kind: 'direction',
            text: '回归之屋中央，精灵大长老的半透明灵体浮现。',
          },
          {
            kind: 'dialogue',
            speaker: '精灵大长老',
            text: '是你们啊。黑暗之子，还有光之圣女。你们竟又踏进了这座神殿。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '多巴洛克当时没死，被混沌力量畸变逃回首都，前几天才解决掉。真正从转生之屋偷走混沌之心的，是他身后的祭司约哈洛。',
          },
          {
            kind: 'dialogue',
            speaker: '精灵大长老',
            text: '什么？！混沌之心竟落进了那个人类祭司手里？！',
          },
          {
            kind: 'dialogue',
            speaker: '精灵大长老',
            text: '我守了先王陵墓数百年，竟在混乱里漏掉了藏在暗处的贼……人类面对欲望，果然还是最不堪一击！若那东西在外界苏醒，整片大陆都会沦为焦土！',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '他已经用那股力量控制过我，还杀了教皇。我们必须赶在他彻底吞噬光暗之前拦住他。',
          },
          {
            kind: 'direction',
            text: '凯恩取出「破旧的剑把」与「断剑碎片·光」。大长老的灵体停顿片刻。',
          },
          {
            kind: 'dialogue',
            speaker: '精灵大长老',
            text: '亚尔文的剑柄……连第一块残刃也回到你手里了。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '在神殿外救我、送我剑把的退役骑士，就是英雄王亚尔文。你早就知道。',
          },
          {
            kind: 'dialogue',
            speaker: '精灵大长老',
            text: '不错。两百年前他肉身陨落，残魂却不肯散去，自愿困进循环之路替后人守门。',
          },
          {
            kind: 'dialogue',
            speaker: '精灵大长老',
            text: '圣女，你还记得离开神殿后，体内那只无药可救的魔力虫为何不翼而飞了吗？',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '那时我以为是神殿的古代魔法起了作用……难道……',
          },
          {
            kind: 'dialogue',
            speaker: '精灵大长老',
            text: '你以为我当时在敷衍你们吗？你们坠入循环之路时，是亚尔文先耗尽大半残魂替昏迷的她拔除了魔力虫，才只剩最后一口气守在雪原，把剑把交给你。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '他连名字都没告诉我们，却把最后的力量用在了我身上……',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '第二块碎片在这里。交出来。',
          },
          {
            kind: 'dialogue',
            speaker: '精灵大长老',
            text: '碎片确实封在密室里。既然亚尔文选中了你们，我不会阻拦。但密室里还留着先王护卫的最后试炼，只承认能并肩而立的光与暗。',
          },
          {
            kind: 'dialogue',
            speaker: '精灵大长老',
            text: '准备好了，我就替你们开门。',
          },
        ],
      },
    ],
  },
  {
    id: 'seq-45',
    order: 45,
    chapter: 'ch3',
    actTitle: '第二幕 · 三块碎片',
    title: '第二块碎片',
    kind: 'main',
    gameplayType: '双人试炼 / Boss 战（先王护卫残影）',
    acceptCondition: '「失窃的遗物」交付后自动接取',
    goals: [
      '进入精灵大长老开启的神殿密室',
      '与尤希娅配合击败先王护卫残影，通过古代试炼',
      '取得「断剑碎片·界」',
    ],
    maps: ['回归之屋', '封印之屋北部'],
    delivery: '通过试炼取得碎片后在密室内与精灵大长老告别',
    description: '精灵大长老打开古代精灵神殿密室。与尤希娅并肩直面最后一道古代试炼，取回第二块断剑碎片。',
    summary: '凯恩与尤希娅在神殿密室双人配合，破开光暗交织的结界击败先王护卫残影，取得「断剑碎片·界」。',
    callbacks: [
      '呼应「长老的预言」与「精神世界的故人」中光暗不再排斥的成长主题',
      '铺垫真结局中精灵神殿千年封印解除、大长老得以安息',
    ],
    assetChecks: [
      '复用封印之屋北部作为神殿密室舞台',
      '战斗脚本需加入尤希娅施放残余微光稳住光暗反噬的过场演出节点',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '开启密室',
        map: '回归之屋',
        cast: ['凯恩', '尤希娅', '精灵大长老'],
        trigger: '精灵大长老施法开启密室入口',
        blocks: [
          {
            kind: 'direction',
            text: '精灵大长老抬手施法，回归之屋北侧的石门发出亮光打开。',
          },
          {
            kind: 'narration',
            text: '通往神殿密室的通道打开了。',
          },
          {
            kind: 'dialogue',
            speaker: '精灵大长老',
            text: '记住，两百年前的试炼考验的不是孤身死战。若光与暗彼此排斥，结界只会反噬你们自己。',
          },
        ],
      },
      {
        phase: 'during',
        title: '先王护卫的考验',
        map: '封印之屋北部',
        cast: ['凯恩', '尤希娅', '先王护卫残影'],
        trigger: '步入神殿密室中央祭坛',
        blocks: [
          {
            kind: 'direction',
            text: '密室中央祭坛前，身披古甲的先王护卫残影现身，周身浮现黑白交织的结界光环。',
          },
          {
            kind: 'dialogue',
            speaker: '先王护卫残影',
            text: '持暗之人，同行之光。想带走界之刃片，先证明你们不会彼此吞噬。',
          },
          {
            kind: 'narration',
            text: '先王护卫残影展开了光暗结界，古代试炼开始。',
          },
          {
            kind: 'direction',
            text: '战斗进行至半程，结界骤然放出反噬冲击，凯恩动作一滞。尤希娅跨前半步抬手施法，一道微弱却平稳的白光护在凯恩身侧。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '神圣力虽被封了大半，护住你这一瞬还够！别压着力量，我在你身后！',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '好。',
          },
          {
            kind: 'direction',
            text: '双人协力击破光暗结界，先王护卫残影单膝跪地。',
          },
          {
            kind: 'narration',
            text: '先王护卫残影已被击败。你获得了「断剑碎片·界」。',
          },
        ],
      },
      {
        phase: 'complete',
        title: '大长老的托付',
        map: '封印之屋北部',
        cast: ['凯恩', '尤希娅', '精灵大长老', '先王护卫残影'],
        trigger: '试炼结束，精灵大长老现身密室',
        blocks: [
          {
            kind: 'dialogue',
            speaker: '先王护卫残影',
            text: '光未伤暗，暗未噬光。亚尔文王，这回您没等错人。',
          },
          {
            kind: 'direction',
            text: '先王护卫残影化作光点消散。精灵大长老的灵体浮现在祭坛一侧。',
          },
          {
            kind: 'dialogue',
            speaker: '精灵大长老',
            text: '两百年来，你是第一个带着圣女安然走出这座密室的人。',
          },
          {
            kind: 'dialogue',
            speaker: '精灵大长老',
            text: '我被绑在这座神殿里，出不了这片森林。找齐最后的碎片，追回混沌之心——往后的事，就托付给你们了。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '等轮回结束，您和先王们也能真正安息了。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '还差最后一块，在流放之地深处。',
          },
        ],
      },
    ],
  },
  {
    id: 'seq-46',
    order: 46,
    chapter: 'ch3',
    actTitle: '第二幕 · 三块碎片',
    title: '不速之客',
    kind: 'main',
    gameplayType: '剧情转折 / 关键选择 + 临时入队',
    acceptCondition: '「第二块碎片」交付后自动接取',
    goals: [
      '离开古代精灵神殿，回应拦路的费罗赛普妮',
      '决定是否信任她同行前往流放之地',
    ],
    maps: ['古代精灵神殿的入口'],
    delivery: '完成与费罗赛普妮的谈判并同行出发',
    description: '离开古代精灵神殿时，一道意想不到的身影拦住了去路——原黑暗教团四大天王之一的费罗赛普妮，正独自站在林道尽头。',
    summary: '费罗赛普妮交代凯萨尔因冰海之村旧入口被贝伦多冰封设下专克一号容器的暗阵而南下追查破阵钥匙，自己趁盯梢之际私下寻来，提出交易：带路进流放之地取第三块碎片，条件是亲眼看看被封印的魔族，并同赴极北冰海之村。费罗赛普妮临时入队。',
    callbacks: [
      '衔接第二章末过场：交代凯萨尔为何未一直困守冰海之村门外，补齐动向闭环',
      '还原费罗赛普妮原版带刺轻佻、笑里藏刀的台词声纹',
      '埋下「冰海之村」与「流放之地魔族真相」两条核心线索',
    ],
    assetChecks: [
      '核对费罗赛普妮作为临时入队同伴时的模型与战斗 AI 配置',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '笑里藏刀的交易',
        map: '古代精灵神殿的入口',
        cast: ['凯恩', '尤希娅', '费罗赛普妮'],
        trigger: '离开古代精灵神殿入口区域时触发',
        blocks: [
          {
            kind: 'direction',
            text: '林道出口处，费罗赛普妮独自站在路中，未带随从。尤希娅立刻停步戒备。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '费罗赛普妮！',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '凯萨尔派你来的？',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '呵呵，紧张什么呀，小圣女？我要真带了人，还会空着手站这儿陪你们闲聊吗？',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '凯萨尔可不知道我来找你。冰海之村的旧入口被贝伦多用暗阵冻死了，专克一号容器。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '他南下去追约哈洛、找破阵的钥匙，留我在外面盯梢——我这才腾出空来见见咱们的大闷葫芦。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '说重点。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '还是这副半天挤不出三个字的脾气哦。你们在找断剑的第三块碎片吧？',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '它压在流放之地最深层。外头结界只认魔族血印，没我领路，你们转到天亮也进不去。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '你帮我们，想换什么？',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '爽快。两个条件——第一，进流放之地后，我要你们亲眼看看里面关着的魔族。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '第二，拿到碎片之后，跟我去一趟极北的冰海之村。贝伦多躲在下面，你被洗脑前忘掉的一切，也全埋在冰层里。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '冰海之村。卓拉德临死前也提过。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '哦？连那个死脑筋都松口了啊。那省得我费口舌了。怎么样，凯恩，这笔买卖做不做？',
          },
          {
            kind: 'choice',
            prompt: '是否接受费罗赛普妮的同行提议？',
            options: [
              {
                label: '「好，我信你一次。带路。」',
                effects: [
                  { axis: 'bond', delta: 1, note: '放下瑟林湖的芥蒂，选择信任费罗赛普妮' },
                ],
                flagTag: 'trust-ferozepne',
                impactSummary: '情义 +1。费罗赛普妮态度缓和，后续在流放之地与实验室对凯恩更为坦诚。',
                blocks: [
                  {
                    kind: 'dialogue',
                    speaker: '费罗赛普妮',
                    text: '呵呵，这么干脆？放心吧，十年来我没坑过你一次，这回也不会。',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '尤希娅',
                    text: '既然凯恩信你，我也不拦着。请带路吧。',
                  },
                ],
              },
              {
                label: '「路你来带。若敢耍花样，先解决你。」',
                effects: [
                  { axis: 'darkness', delta: 1, note: '以冷酷威胁压制盟友，沿用教团行事风格' },
                ],
                flagTag: 'distrust-ferozepne',
                impactSummary: '暗 +1。费罗赛普妮仍照约带路，但言语间更显疏离自嘲。',
                blocks: [
                  {
                    kind: 'dialogue',
                    speaker: '费罗赛普妮',
                    text: '呵呵，这股冷冰冰的狠劲，真不愧是凯萨尔的弟弟。行呀，我走前头，你盯着我后背就是。',
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        phase: 'complete',
        title: '临时同伴',
        map: '古代精灵神殿的入口',
        cast: ['凯恩', '尤希娅', '费罗赛普妮'],
        trigger: '选择结束后',
        blocks: [
          {
            kind: 'narration',
            text: '费罗赛普妮临时加入了队伍。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '流放之地可不近。动身吧。',
          },
        ],
      },
    ],
  },
  {
    id: 'seq-47',
    order: 47,
    chapter: 'ch3',
    actTitle: '第二幕 · 三块碎片',
    title: '流放之地的真相',
    kind: 'main',
    gameplayType: '深入禁地 / 遭遇战 + 真相揭晓',
    acceptCondition: '「不速之客」交付后自动接取',
    goals: [
      '随费罗赛普妮深入流放之地底层',
      '击败被浊气侵蚀失控的魔族哨兵',
      '探查魔族封印区，阅读两百年前的残存铭文',
    ],
    maps: ['流放之地8', '流放之地9', '封印地下城3-3'],
    delivery: '在魔族封印区听完费罗赛普妮的坦白',
    description: '费罗赛普妮用魔族秘印开启了流放之地深层的暗道。穿过封锁区域，去看看她执意要你亲眼见证的真相。',
    summary: '三人穿越流放之地深层，见到封印结界内苟延残喘的魔族老弱与残存铭文。铭文证实两百年前魔王格尔坤与英雄王亚尔文并肩抗暗，战后反遭贝勒塞教团借「暗之刃片」残留契约魔力加固封印关进地底；费罗赛普妮收起笑意，道出替贝伦多卖命及在冰海底下捡回浑身是血的凯萨尔的过往。',
    callbacks: [
      '回收原版「意外的幸运」魔族地下城中疯掉的魔族关于「人类封印魔王格尔坤」的怒吼',
      '回收原版「瑟林湖」费罗赛普妮控诉贝伦多欺骗自己「解除魔族封印」',
      '补齐魔族封印碎裂因果：教团借格尔坤祭坛上「暗之刃片」残留的黑暗神契约魔力加固牢笼，斩断轮回契约即可令封印瓦解',
    ],
    assetChecks: [
      '复用封印地下城3-3作为魔族封印区，新增数名魔族老弱 NPC 与刻字石碑实体摆放',
      '核对疯掉的魔族哨兵敌人配置',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '血印开门',
        map: '流放之地9',
        cast: ['凯恩', '尤希娅', '费罗赛普妮'],
        trigger: '抵达流放之地9深处封印石门前',
        blocks: [
          {
            kind: 'direction',
            text: '费罗赛普妮抬手按上石门符印，暗紫色魔纹亮起，通道打开。',
          },
          {
            kind: 'narration',
            text: '流放之地深层的暗道打开了。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '外廊里有些被浊气逼疯的族人，早就认不出谁是谁了。遇到挡路的，下手利落点，别折磨他们。',
          },
        ],
      },
      {
        phase: 'during',
        title: '失控的哨兵',
        map: '封印地下城3-3',
        cast: ['凯恩', '尤希娅', '费罗赛普妮', '失控的魔族哨兵'],
        trigger: '穿过暗道进入封印区外廊',
        blocks: [
          {
            kind: 'direction',
            text: '数名神志失常的魔族哨兵咆哮扑上。',
          },
          {
            kind: 'dialogue',
            speaker: '失控的魔族哨兵',
            text: '人类……骗子……把格尔坤大人还给我们！',
          },
          {
            kind: 'narration',
            text: '失控的魔族哨兵拦住了去路。',
          },
          {
            kind: 'direction',
            text: '遭遇战结束，失控哨兵倒地。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '之前在地下城遇到的疯魔族，喊的也是这个名字。魔王格尔坤……',
          },
        ],
      },
      {
        phase: 'complete',
        title: '背叛的石碑与真话',
        map: '封印地下城3-3',
        cast: ['凯恩', '尤希娅', '费罗赛普妮', '魔族老人'],
        trigger: '步入魔族封印区核心石碑前',
        blocks: [
          {
            kind: 'direction',
            text: '结界内部狭小阴暗，几名年迈虚弱的魔族缩在石柱旁护住身后的幼童。一名魔族老人认出费罗赛普妮，低声唤了她的名字。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '这里没有军队……只有老人和孩子。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '这就是贝勒塞圣典里写了两百年的「灭世魔军」。去看看那块石碑吧，小圣女，你不是最熟旧教团的古字吗？',
          },
          {
            kind: 'direction',
            text: '尤希娅走近石碑，逐行辨认刻字。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '「历二百零一年，魔王格尔坤率魔族死战于东线，与英雄王亚尔文共抗黑暗神，斩暗潮三昼夜……」',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '怎么会……教团从小教我，是魔族勾结黑暗神引发大战，才被讨伐封印的……',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '哈，好听吧？大战打完，亚尔文没了，格尔坤大人也战死了。魔族精锐十不存一，贝勒塞教团转头就把所有脏水全泼到我们头上。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '更绝的是，他们借格尔坤祭坛上「暗之刃片」残留的黑暗神契约魔力加固了这座牢笼——把一族老弱锁死在不见天日的地底，一锁就是两百年。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '所以你才替贝伦多卖命。',
          },
          {
            kind: 'direction',
            text: '费罗赛普妮收起笑意，声音冷了下来。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '我是逃出来的少数几个。贝伦多许诺，帮他迎回黑暗神就解开封印。我明知那老狐狸满嘴假话，可看着地底这帮老人孩子，我没得选。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '装傻，赔笑，替他干脏活，一演就是十年。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '直到那天在冰海底下，我捡到从实验室爬出来的凯萨尔。浑身是血，眼神狠得像头狼。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '两个都没处可去的人，就这么搭伙活下来了。',
          },
          {
            kind: 'branch',
            condition: '若在「不速之客」选择了信任费罗赛普妮',
            blocks: [
              {
                kind: 'dialogue',
                speaker: '费罗赛普妮',
                text: '凯萨尔想吞掉黑暗神的力量掀翻一切，替你报仇，也替我砸开这座牢。可我看得出，黑暗正在一口口吃掉他。',
              },
              {
                kind: 'dialogue',
                speaker: '费罗赛普妮',
                text: '只要你们能用那把剑彻底斩断轮回契约，这座借契约魔力建起来的封印也会跟着瓦解。凯恩，别让我赌输。',
              },
            ],
            otherwise: [
              {
                kind: 'dialogue',
                speaker: '费罗赛普妮',
                text: '你不信我也无所谓。这座牢笼借的是「暗之刃片」残留的黑暗神契约魔力。',
              },
              {
                kind: 'dialogue',
                speaker: '费罗赛普妮',
                text: '只要你们真能斩断轮回契约，封印就会自己裂开。这就是我帮你的全部理由。',
              },
            ],
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '我替教团念了那么多年祝祷，竟从不知道脚下压着这样一座牢笼。等这一切结束，我要亲眼看着它碎掉。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '去取第三块碎片。',
          },
        ],
      },
    ],
  },
  {
    id: 'seq-48',
    order: 48,
    chapter: 'ch3',
    actTitle: '第二幕 · 三块碎片',
    title: '第三块碎片',
    kind: 'main',
    gameplayType: '深层迷宫 / Boss 战（失控封印守卫）',
    acceptCondition: '「流放之地的真相」交付后自动接取',
    goals: [
      '深入流放之地最深处的格尔坤祭坛',
      '击败失控的封印守卫，取得「断剑碎片·暗」',
      '确定重铸断剑的地点',
    ],
    maps: ['最后的封印之中心', '最后的封印BOSS之屋'],
    delivery: '在格尔坤祭坛击败守卫并商议前往矮人部落',
    description: '三块断剑碎片只剩最后一块，就镇在流放之地最深处的格尔坤祭坛。随费罗赛普妮突破封锁，取回最后的残刃。',
    summary: '在格尔坤祭坛击败失控的封印守卫，取得「断剑碎片·暗」。三块碎片至此齐聚，三人决定先赴矮人部落借助矮人锻炉与已在部落暂避的雷顿重铸断剑，随后北上冰海之村。',
    callbacks: [
      '补全魔王格尔坤临终受亚尔文托付守护第三块碎片、却反遭教团借残刃契约加固魔族封印的往事',
      '衔接第三章下半程「电流与炼金」与「誓约古剑」重铸线',
    ],
    assetChecks: [
      '复用最后的封印之中心与最后的封印BOSS之屋作为格尔坤祭坛',
      '配置失控封印守卫 Boss（带暗影冲击招式）',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '格尔坤的遗物',
        map: '最后的封印之中心',
        cast: ['凯恩', '尤希娅', '费罗赛普妮'],
        trigger: '进入最后的封印之中心',
        blocks: [
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '前面就是格尔坤祭坛。两百年前亚尔文把最危险的暗之刃片托付给格尔坤大人镇压。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '教团就是借它残留的契约魔力加固了外面的封印，还多塞了一尊守卫看门。两百年下来，那东西早被暗气泡疯了。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '进去。',
          },
        ],
      },
      {
        phase: 'during',
        title: '失控的封印守卫',
        map: '最后的封印BOSS之屋',
        cast: ['凯恩', '尤希娅', '费罗赛普妮', '失控的封印守卫'],
        trigger: '步入格尔坤祭坛中央',
        blocks: [
          {
            kind: 'direction',
            text: '祭坛中央石座上插着一块漆黑残刃。沉重脚步响起，失控的封印守卫挡在祭坛之前。',
          },
          {
            kind: 'narration',
            text: '失控的封印守卫拦住了去路。',
          },
          {
            kind: 'direction',
            text: 'Boss 战开始：凯恩、尤希娅与费罗赛普妮三人联手击溃失控的封印守卫。',
          },
          {
            kind: 'narration',
            text: '失控的封印守卫已被击败。你获得了「断剑碎片·暗」。',
          },
        ],
      },
      {
        phase: 'complete',
        title: '三片齐聚',
        map: '最后的封印BOSS之屋',
        cast: ['凯恩', '尤希娅', '费罗赛普妮'],
        trigger: '取回「断剑碎片·暗」后触发',
        blocks: [
          {
            kind: 'direction',
            text: '凯恩将三块碎片与「破旧的剑把」同时取出，光、界、暗三股气息彼此吸引却又剧烈排斥，发出亮光。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '三块都齐了。可它们排斥得太厉害，寻常锻炉根本熔不到一起。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '去矮人部落。那里有最好的锻炉，雷顿也已经在那边等着了。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '雷顿？那个动不动就发抖的炼金术师居然还活着？呵呵，有他搭手，说不定真能成。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '我答应的事已经办完一半了。先去矮人部落把剑重铸——之后跟我去冰海之村，把贝伦多那笔账结了。',
          },
        ],
      },
    ],
  },
];
