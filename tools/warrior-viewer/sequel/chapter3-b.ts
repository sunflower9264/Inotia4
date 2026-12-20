import type { SequelQuest } from './types.ts';

export const CHAPTER3_PART_B_QUESTS: readonly SequelQuest[] = [
  {
    id: 'seq-49',
    order: 49,
    chapter: 'ch3',
    actTitle: '第三幕 · 重铸与北行',
    title: '电流与炼金',
    kind: 'main',
    gameplayType: '重返旧地 / 材料回收与短遭遇战',
    acceptCondition: '「第三块碎片」交付后自动接取',
    goals: [
      '重返矮人部落，与矮人村长、多普和雷顿会合',
      '前往矿山地下1层西部区域2取回高纯导电触媒',
      '返回矮人部落交予多普与雷顿，准备重铸古炉',
    ],
    maps: ['矮人部落', '矮人部落村长之家', '矿山地下1层西部区域2'],
    delivery: '将高纯导电触媒交给矮人部落锻造区的多普与雷顿',
    description: '三块断剑碎片已经集齐，但寻常炉火无法承受光暗排斥。回到矮人部落，找先期转移到此暂避的雷顿与技术员多普联手筹备重铸古炉。',
    summary: '首都政变后地下训练场已不安全，鑫迪早先一步把雷顿护送来矮人部落暂避并提前联系好矿山技术员多普。二人在矮人村长见证下联手，提出以矮人蓄电导流稳压、炼金中和液抑冲的方案。凯恩前往被炼金废液招来魔物封堵的废矿道取回高纯触媒，重铸炉架设就绪。',
    callbacks: [
      '衔接「双手的回应」：鑫迪早先将雷顿转移至矮人部落暂避并提前联系好技术员多普',
      '回收原版「升降机的动力」中矿山技术员多普与矮人蓄电导流技术',
      '分支呼应前期「去找费罗赛普妮」清剿令选择在第二章留给雷顿的伤势状态',
    ],
    assetChecks: [
      '复用矮人部落锻造区，新增雷顿、多普与矮人村长同场站位及蓄电导流装置道具',
      '复用矿山地下1层西部区域2与变异粘液怪遭遇战配置',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '怪才联手',
        map: '矮人部落',
        cast: ['凯恩', '尤希娅', '费罗赛普妮', '雷顿', '多普', '矮人村长'],
        trigger: '三人抵达矮人部落锻造区',
        blocks: [
          {
            kind: 'screen',
            text: '离开流放之地后，三人径直赶往矮人部落。',
          },
          {
            kind: 'direction',
            text: '矮人部落锻造区。雷顿守在药材箱旁，矮人村长与多普正围着古炉查看。三人走近，雷顿迎上前。',
          },
          {
            kind: 'branch',
            condition: '若前期「去找费罗赛普妮」如实上报了清剿令（雷顿未在第二章被俘重伤）',
            blocks: [
              {
                kind: 'dialogue',
                speaker: '雷顿',
                text: '你们可算到了！首都政变后地下训练场待不住，鑫迪早先一步把我送来矮人部落暂避，还帮我提前找好了多普。中和药剂我都备齐了。',
              },
            ],
            otherwise: [
              {
                kind: 'dialogue',
                speaker: '雷顿',
                text: '咳……你们来了。鑫迪早先一步把我送来这边避风头，提前替我找好了多普。伤虽还没全好，替你们盯死这炉药液还撑得住。',
              },
            ],
          },
          {
            kind: 'dialogue',
            speaker: '矮人村长',
            text: '听这位炼金术师说了，你们要重铸两百年前英雄王的古剑。矮人部落承过你们帮沃特平息矿山的情，古炉尽管用。',
          },
          {
            kind: 'dialogue',
            speaker: '矮人村长',
            text: '但我先把丑话说在前头：三块残刃一边带圣光、一边带暗气，寻常炭火一起温，炉膛立刻就会炸飞。',
          },
          {
            kind: 'dialogue',
            speaker: '多普',
            text: '炸不了！把升降机那套高压蓄电池拆两台下来，改一道导流线包住炉壁。',
          },
          {
            kind: 'dialogue',
            speaker: '多普',
            text: '用我们矮人秘不轻传的工业电流把乱窜的魔力引到地底，炉膛就稳了！',
          },
          {
            kind: 'dialogue',
            speaker: '雷顿',
            text: '光靠你那堆铅铜铁疙瘩压不住光暗相冲。炉温升到顶点时，得同步倒进我的双极中和液，把排斥期压平才行。',
          },
          {
            kind: 'dialogue',
            speaker: '多普',
            text: '谁的铁疙瘩？！上次升降机修好可比你的药锅管用多了！不过……你要真能压平排斥期，我倒愿意跟你搭这回手。',
          },
          {
            kind: 'dialogue',
            speaker: '雷顿',
            text: '那就说定了。可眼下还差最后一样东西：高纯导电触媒。多普，你的存货呢？',
          },
          {
            kind: 'dialogue',
            speaker: '多普',
            text: '封在矿山地下1层西部区域2的旧货箱里。前两天废矿道渗了炼金废液，招来一群游荡的变异粘液怪占了道，我根本进不去。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '我去拿。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '我留这儿帮他们盯着炉火。矿道里那些粘液怪皮厚，快去快回哦。',
          },
        ],
      },
      {
        phase: 'during',
        title: '矿道夺材',
        map: '矿山地下1层西部区域2',
        cast: ['凯恩', '尤希娅'],
        trigger: '抵达西部区域2旧货箱前',
        blocks: [
          {
            kind: 'direction',
            text: '旧货箱旁聚集着数只变异粘液怪，感应到靠近后扑来。',
          },
          {
            kind: 'narration',
            text: '盘踞在旧货箱旁的变异粘液怪发动了攻击。',
          },
          {
            kind: 'direction',
            text: '短遭遇战结束，变异粘液怪被尽数解决。',
          },
          {
            kind: 'narration',
            text: '你从旧货箱中取出了「高纯导电触媒」。',
          },
        ],
      },
      {
        phase: 'complete',
        title: '古炉就位',
        map: '矮人部落',
        cast: ['凯恩', '尤希娅', '费罗赛普妮', '雷顿', '多普', '矮人村长'],
        trigger: '返回矮人部落交出高纯导电触媒',
        blocks: [
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '触媒拿来了。',
          },
          {
            kind: 'direction',
            text: '多普接过触媒装入导流装置，雷顿将药液逐瓶排在古炉石台旁。古炉亮起稳定火光。',
          },
          {
            kind: 'dialogue',
            speaker: '多普',
            text: '成了！线路全通，电流稳住了！',
          },
          {
            kind: 'dialogue',
            speaker: '雷顿',
            text: '中和液也备好了。接下来，就看你们两个了。',
          },
        ],
      },
    ],
  },
  {
    id: 'seq-50',
    order: 50,
    chapter: 'ch3',
    actTitle: '第三幕 · 重铸与北行',
    title: '誓约古剑',
    kind: 'main',
    gameplayType: '核心仪式剧情 / 真结局硬条件解锁',
    acceptCondition: '「电流与炼金」交付后自动接取',
    goals: [
      '在矮人古炉前启动断剑重铸仪式',
      '与尤希娅同时握住剑柄，引导光暗力量汇流',
      '收好重铸完成的「誓约古剑」，准备北上冰海之村',
    ],
    maps: ['矮人部落'],
    delivery: '完成重铸仪式并与费罗赛普妮、雷顿道别出发',
    description: '重铸古炉已经点火。把破旧的剑把与三块碎片放上炉台，与尤希娅共同完成两百年前未能走完的仪式。',
    summary: '重铸炉点火瞬间光暗能量剧烈反冲，凯恩与尤希娅在费罗赛普妮、雷顿、多普与矮人村长见证下同时握住剑柄，光暗交汇令三块碎片归位重铸为「誓约古剑」（解锁真结局核心条件；明确此剑只作劈开轮回契约的仪式钥匙，保持 7 职业中立）。',
    callbacks: [
      '解锁真结局「海滩之约」核心硬条件之一（誓约古剑已重铸）',
      '呼应雪之精灵长老所言「两人在一起时，光与暗会同时平息」',
      '以自然世界观口吻点明誓约古剑无锋无杀气、专作劈开契约之用，保持 7 职业中立',
    ],
    assetChecks: [
      '锻造台需配置镜头震动与光暗交汇全屏闪光特效',
      '新增关键任务道具图标「誓约古剑」',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '双力排斥',
        map: '矮人部落',
        cast: ['凯恩', '尤希娅', '费罗赛普妮', '雷顿', '多普', '矮人村长'],
        trigger: '在古炉前确认开始重铸',
        blocks: [
          {
            kind: 'direction',
            text: '凯恩将「破旧的剑把」与光、界、暗三块碎片放上锻造台。多普扳下开关，蓝白电光顺着导流线环绕古炉；雷顿倾入中和药液。',
          },
          {
            kind: 'direction',
            text: '三块残刃同时浮起亮光，白芒与黑气猛烈相撞，地面剧烈震动（镜头震动）。',
          },
          {
            kind: 'dialogue',
            speaker: '多普',
            text: '糟了！蓄电池烧穿了！导流线压不住这两股气！',
          },
          {
            kind: 'dialogue',
            speaker: '雷顿',
            text: '药液快烧干了！单靠外力合不了刃——得有人从里面把光和暗接起来！',
          },
          {
            kind: 'direction',
            text: '凯恩上前一步握住滚烫的剑柄。黑气顺着手臂汇入炉心，光之碎片却反冲得更加剧烈。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '让我来！',
          },
          {
            kind: 'direction',
            text: '尤希娅跨步来到凯恩身侧，双手稳稳覆上凯恩握着剑柄的手。',
          },
          {
            kind: 'choice',
            prompt: '光暗能量在掌心剧烈交汇，你对身旁的尤希娅说什么？',
            options: [
              {
                label: '「别松手。我们一起把这场轮回斩断。」',
                effects: [
                  { axis: 'humanity', delta: 1, note: '向尤希娅直白表露共破宿命的决心' },
                ],
                flagTag: 'sword-reforged',
                extraFlagTags: ['sword-reforged-humanity'],
                impactSummary: '人心 +1，解锁真结局硬条件「誓约古剑已重铸」。',
                blocks: [
                  {
                    kind: 'dialogue',
                    speaker: '尤希娅',
                    text: '嗯！这次，绝不松手！',
                  },
                ],
              },
              {
                label: '「握紧。剩下的交给我。」',
                effects: [
                  { axis: 'bond', delta: 1, note: '沉静托底，以并肩默契完成重铸' },
                ],
                flagTag: 'sword-reforged',
                extraFlagTags: ['sword-reforged-bond'],
                impactSummary: '情义 +1，解锁真结局硬条件「誓约古剑已重铸」。',
                blocks: [
                  {
                    kind: 'dialogue',
                    speaker: '尤希娅',
                    text: '好。我在这里，和你一起撑住！',
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        phase: 'complete',
        title: '誓约古剑成',
        map: '矮人部落',
        cast: ['凯恩', '尤希娅', '费罗赛普妮', '雷顿', '多普', '矮人村长'],
        trigger: '光暗汇流完成后触发',
        blocks: [
          {
            kind: 'direction',
            text: '白光与黑影在古炉中央交融，不再排斥。一声清亮鸣响后，三块残刃归位合拢，炉火归于平静（亮光特效消散）。',
          },
          {
            kind: 'narration',
            text: '三块碎片与剑把合而为一。你获得了「誓约古剑」。',
            note: '记录誓约古剑重铸完成，解锁真结局硬条件之一。',
          },
          {
            kind: 'dialogue',
            speaker: '雷顿',
            text: '成了！真的铸成了！',
          },
          {
            kind: 'dialogue',
            speaker: '矮人村长',
            text: '真是把奇剑……这把剑没开刃，也没半点杀气，倒像一把专用来劈开契约的钥匙。',
            note: '自然交代「誓约古剑」是仪式钥匙，保持 7 职业通用，不改变凯恩自身职业兵器。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '亚尔文王和艾丽尼娅当年没能握紧的东西，现在回到我们手里了。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '亲眼看这一遭，我倒真信你们几分了。',
          },
          {
            kind: 'dialogue',
            speaker: '雷顿',
            text: '剑已经铸成，我就留在矮人部落多配一批破障药剂，过几天带着药去和鑫迪、卡娜汇合。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '该兑现第二个条件了。往极北走，去冰海之村——贝伦多还在下面等着造下一个「凯恩」呢。',
          },
        ],
      },
    ],
  },
  {
    id: 'seq-51',
    order: 51,
    chapter: 'ch3',
    actTitle: '第三幕 · 重铸与北行',
    title: '冰海之村',
    kind: 'main',
    gameplayType: '探索调查 / 遭遇战 + 记忆松动',
    acceptCondition: '「誓约古剑」交付后自动接取',
    goals: [
      '随费罗赛普妮北上，抵达极北的冰海之村废墟',
      '排查荒废渔村，击败巡逻的黑暗教团暗哨',
      '找到藏在冰层之下的实验室铁门入口',
    ],
    maps: ['无际的雪原3', '冰海之村'],
    delivery: '在冻封铁门前与费罗赛普妮、尤希娅对话',
    description: '你曾深信自己是贝伦多从冰海之村收养的孤儿。穿过极北雪原，亲眼去看看那座被雪掩埋的村子究竟藏着什么。',
    summary: '三人抵达极北冰海之村——它并非纯虚构，而是一座早被黑暗教团清空掩埋的荒废渔村，冰层之下隐藏着秘密实验基地。凯恩踏入雪地时零碎幼年回忆开始涌现，击退暗哨后找到地下暗门。',
    callbacks: [
      '回收原版「瑟林湖」凯恩震惊质问「我明明是……贝伦多大人从冰海之村里……」',
      '呼应第二章卓拉德临终交代「冰海之村是真地名，假记忆建在真地方之上」',
    ],
    assetChecks: [
      '新增「冰海之村」室外废墟地图（或基于无际的雪原3改造，摆放荒废木屋与冰封暗门实体）',
      '配置黑暗教团暗哨遭遇战',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '雪埋的渔村',
        map: '冰海之村',
        cast: ['凯恩', '尤希娅', '费罗赛普妮'],
        trigger: '穿过无际的雪原3，黑幕转场抵达冰海之村',
        blocks: [
          {
            kind: 'screen',
            text: '穿越极北风雪后，三人抵达了地图上早已消失的冰海之村。',
          },
          {
            kind: 'direction',
            text: '几座坍塌大半的渔屋埋在厚雪中，村口石牌已被冻裂。凯恩刚迈出两步便突然停住。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '这里……',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '（不对。脑子里记着的渔火和笑声，全是空的。这里早就没人住过。）',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '想起来一点了吗？冰海之村确实存在过，只是十多年前就被贝伦多派人彻底清空了。活人一个没留，全为了盖住冰层下面那座基地。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '他给你编假记忆，连地名都懒得另想，干脆把关过你的牢房改写成了「故乡」。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '太残忍了……',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '入口藏在北侧冰墙下面。别走神，雪屋后面有人盯梢。',
          },
        ],
      },
      {
        phase: 'during',
        title: '荒村暗哨',
        map: '冰海之村',
        cast: ['凯恩', '尤希娅', '费罗赛普妮', '黑暗教团暗哨'],
        trigger: '靠近冰海之村北侧废屋时触发',
        blocks: [
          {
            kind: 'direction',
            text: '数名身穿教团黑甲的黑暗暗哨从残屋后现身围堵。',
          },
          {
            kind: 'dialogue',
            speaker: '黑暗教团暗哨',
            text: '叛徒凯恩，还有费罗赛普妮！教主大人早料到你们会摸到这里——一个都别放进去！',
          },
          {
            kind: 'narration',
            text: '黑暗教团的暗哨拦住了去路。',
          },
          {
            kind: 'direction',
            text: '遭遇战结束，暗哨悉数倒地。',
          },
        ],
      },
      {
        phase: 'complete',
        title: '冰封铁门',
        map: '冰海之村',
        cast: ['凯恩', '尤希娅', '费罗赛普妮'],
        trigger: '抵达村北冰封铁门前',
        blocks: [
          {
            kind: 'direction',
            text: '三人站在半埋在坚冰中的厚重铁门前。凯恩停在门前没有动。',
          },
          {
            kind: 'screen',
            text: '「别怕……有哥哥在。」',
            note: '幼年记忆碎片闪回，不标说话人。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '凯恩？你站着不动了，没事吧？',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '没事。门怎么开。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '贝伦多在外面加了专克一号的暗阵，偏偏没防我这把老钥匙。退开点，我把门撬开。',
          },
        ],
      },
    ],
  },
  {
    id: 'seq-52',
    order: 52,
    chapter: 'ch3',
    actTitle: '第三幕 · 重铸与北行',
    title: '冰层之下',
    kind: 'main',
    gameplayType: '潜入突破 / 遭遇战 + 早期伏笔回收',
    acceptCondition: '「冰海之村」交付后自动接取',
    goals: [
      '潜入冰海之村地下实验室外围',
      '击溃守卫外围通道的黑暗卫兵与失控「试验用精灵」',
      '打开通往实验室长廊的闸门',
    ],
    maps: ['冰海之村地下实验室外围'],
    delivery: '突破实验室外围，抵达长廊入口闸门',
    description: '撬开冰封铁门潜入地下实验基地。冰冷石廊中不仅驻守着贝伦多最后的卫兵，还游荡着早已失控的人造怪物。',
    summary: '三人潜入地下实验室外围，解决黑暗卫兵与失控「试验用精灵」，顺势揭开早期任务「贝勒塞骑士团的制服」中试验用精灵的真实来历——全是贝伦多早年黑暗神细胞容器研究衍生出的拙劣人造物。',
    callbacks: [
      '回收前期任务「贝勒塞骑士团的制服」中「黑暗骑士团地下训练场2」的「失控的试验用精灵」来历',
    ],
    assetChecks: [
      '新增「冰海之村地下实验室外围」地图（可基于冰之要塞与地下训练场图块组合，摆放金属栅栏与破损培养槽）',
      '复用黑暗卫兵与「失控的试验用精灵」敌人贴图',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '潜入冰底基地',
        map: '冰海之村地下实验室外围',
        cast: ['凯恩', '尤希娅', '费罗赛普妮'],
        trigger: '进入冰海之村地下实验室外围',
        blocks: [
          {
            kind: 'direction',
            text: '三人走下冰阶进入地下通道。两侧石壁嵌着成排金属栅栏与破旧的玻璃培养槽。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '清剿令下达后，贝伦多把残存人手全缩回了这里。外围都是他的死忠卫兵，还有几间老实验舱已经关不住东西了。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '前面有奇怪的灵体在游荡……不是普通魔物。',
          },
        ],
      },
      {
        phase: 'during',
        title: '失控的试验用精灵',
        map: '冰海之村地下实验室外围',
        cast: ['凯恩', '尤希娅', '费罗赛普妮'],
        trigger: '行至外围实验区中段',
        blocks: [
          {
            kind: 'direction',
            text: '两道黑暗卫兵身影后方，数名散发异常微光的「试验用精灵」冲破栅栏扑上。',
          },
          {
            kind: 'narration',
            text: '黑暗卫兵与失控的试验用精灵封锁了通道。',
          },
          {
            kind: 'direction',
            text: '战斗结束，黑暗卫兵与失控试验用精灵全数倒地。',
          },
        ],
      },
      {
        phase: 'complete',
        title: '拙劣的衍生物',
        map: '冰海之村地下实验室外围',
        cast: ['凯恩', '尤希娅', '费罗赛普妮'],
        trigger: '战后行至通往长廊的铁闸前',
        blocks: [
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '这些试验用精灵……黑暗教团的地下训练场里也曾关着类似的怪物。贝伦多到底拿它们做什么？',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '早年容器研究的边角料罢了。当年他把黑暗神细胞硬往活人里灌，死了几十个孩子；为了测魔力排斥，拿残渣拼出了这批半死不活的东西。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '失败品都舍不得扔——送训练场抽灵核，放这儿当看门狗。在他眼里，活物从来只分能用的和用废的。',
          },
          {
            kind: 'narration',
            text: '通往实验室长廊的铁闸打开了。',
          },
        ],
      },
    ],
  },
  {
    id: 'seq-53',
    order: 53,
    chapter: 'ch3',
    actTitle: '第四幕 · 旧账清算',
    title: '求战者高斯克',
    kind: 'main',
    gameplayType: '一对一 Boss 决战（固定死亡）',
    acceptCondition: '「冰层之下」交付后自动接取',
    goals: [
      '踏入地下实验室长廊',
      '回应高斯克的战书，与他一对一死斗并取胜',
    ],
    maps: ['冰海之村地下实验室 · 长廊'],
    delivery: '击败高斯克并步向长廊尽头大门',
    description: '实验室长廊尽头，原黑暗教团四大天王之一的高斯克独自守在门前。他不在乎教团胜败，只等着一个配得上自己的对手。',
    summary: '嗜战狂人高斯克喝退旁人，只求与变强的凯恩死斗。激战后高斯克固定死亡，临死前酣畅大笑，心满意足。',
    callbacks: [
      '还原原版高斯克支离破碎、只认强者的嗜战狂人口吻（「太弱了……没意思」「我需要更强的对手！」）',
      '四大天王第一人固定退场，拉开旧账清算序幕',
    ],
    assetChecks: [
      '复用高斯克 Boss 模型与重击招式，战斗阶段将尤希娅与费罗赛普妮设为观战站位以落实一对一决战',
      '确认高斯克战败倒地贴图',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '只认强者',
        map: '冰海之村地下实验室 · 长廊',
        cast: ['凯恩', '尤希娅', '费罗赛普妮', '高斯克'],
        trigger: '进入实验室长廊中段',
        blocks: [
          {
            kind: 'direction',
            text: '长廊中央石柱旁，身材魁梧的高斯克独自挡在通道正中。',
          },
          {
            kind: 'dialogue',
            speaker: '高斯克',
            text: '咳……凯恩……你没死。你变强了。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '高斯克。贝伦多快完蛋了，你没必要替他看门。',
          },
          {
            kind: 'dialogue',
            speaker: '高斯克',
            text: '贝伦多？不管。',
          },
          {
            kind: 'direction',
            text: '高斯克踏前一步，目光只盯着凯恩。',
          },
          {
            kind: 'dialogue',
            speaker: '高斯克',
            text: '那两个……太弱。滚开。别碍事！',
          },
          {
            kind: 'dialogue',
            speaker: '高斯克',
            text: '凯恩……跟我打！现在！',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '凯恩，我们可以一起——',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '退后。他只冲我来。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '听他的吧，小圣女。这疯子眼里从来只有打架，拦不住的。',
          },
        ],
      },
      {
        phase: 'during',
        title: '一对一死斗',
        map: '冰海之村地下实验室 · 长廊',
        cast: ['凯恩', '高斯克'],
        trigger: '尤希娅与费罗赛普妮退至后方，一对一 Boss 战开始',
        blocks: [
          {
            kind: 'narration',
            text: '高斯克发起了正面决战。',
          },
          {
            kind: 'direction',
            text: '一对一 Boss 战：高斯克不召唤援兵、不使用暗算，全力正面交手。激战终了，高斯克单膝砸地倒下。',
          },
          {
            kind: 'narration',
            text: '高斯克已被击败。',
          },
        ],
      },
      {
        phase: 'complete',
        title: '心满意足',
        map: '冰海之村地下实验室 · 长廊',
        cast: ['凯恩', '尤希娅', '费罗赛普妮', '高斯克'],
        trigger: '高斯克战败倒地后',
        blocks: [
          {
            kind: 'direction',
            text: '高斯克靠在石柱旁，大口喘息，却低声笑了起来。',
          },
          {
            kind: 'dialogue',
            speaker: '高斯克',
            text: '咳哈哈……强……真强……',
          },
          {
            kind: 'dialogue',
            speaker: '高斯克',
            text: '终于……遇到够劲的了……',
          },
          {
            kind: 'dialogue',
            speaker: '高斯克',
            text: '痛快……',
          },
          {
            kind: 'direction',
            text: '高斯克垂下头，再无声息。',
          },
          {
            kind: 'narration',
            text: '四大天王高斯克战死在了实验室长廊。',
            note: '固定死亡。',
          },
        ],
      },
    ],
  },
  {
    id: 'seq-54',
    order: 54,
    chapter: 'ch3',
    actTitle: '第四幕 · 旧账清算',
    title: '无路可逃的基尔格恩',
    kind: 'main',
    gameplayType: 'Boss 战（固定死亡）',
    acceptCondition: '「求战者高斯克」交付后自动接取',
    goals: [
      '闯入地下实验室中枢大厅',
      '与费罗赛普妮合力封锁退路，击败并伏诛基尔格恩',
    ],
    maps: ['冰海之村地下实验室 · 中枢大厅'],
    delivery: '击败基尔格恩，打开通往培养区深处的闸门',
    description: '推开长廊尽头的铁门，昔日狂妄屠杀莱曼救援队、在瑟林湖率先脱逃的基尔格恩正打算收拾细软溜走。',
    summary: '基尔格恩见高斯克战死企图故技重施「战略撤退」，却被费罗赛普妮封死侧门退路。穷途末路的基尔格恩歇斯底里扑上，最终伏诛于凯恩手下（固定死亡）。',
    callbacks: [
      '还原原版基尔格恩嘴贱狂妄的「咔咔咔！」笑声与虐杀莱曼救援队的旧恶',
      '回收原版瑟林湖之战基尔格恩率先逃跑的懦夫行径',
    ],
    assetChecks: [
      '复用基尔格恩 Boss 模型，增加费罗赛普妮暗术封门特效演出',
      '确认基尔格恩倒地贴图与培养区深处闸门开启演出',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '故技重施',
        map: '冰海之村地下实验室 · 中枢大厅',
        cast: ['凯恩', '尤希娅', '费罗赛普妮', '基尔格恩'],
        trigger: '进入实验室中枢大厅',
        blocks: [
          {
            kind: 'direction',
            text: '中枢大厅内散落着翻倒的卷宗箱。基尔格恩抓着一只铁匣急奔右侧暗门，闻声猛然回头。',
          },
          {
            kind: 'dialogue',
            speaker: '基尔格恩',
            text: '咔咔咔！连高斯克那头只知道蛮干的蠢牛都死了？还有你，费罗赛普妮，真敢带外人闯进教主大人的老巢啊！',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '基尔格恩！当年虐杀莱曼的救援队，在瑟林湖又丢下同僚逃跑——今天你别想再溜！',
          },
          {
            kind: 'dialogue',
            speaker: '基尔格恩',
            text: '咔咔咔！那叫战略撤退，蠢女人懂什么！谁要留这儿陪高斯克送死？你们慢慢玩吧，咔哈哈！',
          },
          {
            kind: 'direction',
            text: '基尔格恩转身扑向右侧暗门。费罗赛普妮抬手结印，一道紫黑屏障瞬间封死暗门，基尔格恩被震退数步。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '瑟林湖那天让你溜了，今天这道门，你半步也出不去哦。',
          },
          {
            kind: 'dialogue',
            speaker: '基尔格恩',
            text: '该死的魔族贱人！不让我活，那就全给我陪葬！',
          },
        ],
      },
      {
        phase: 'during',
        title: '困兽之斗',
        map: '冰海之村地下实验室 · 中枢大厅',
        cast: ['凯恩', '尤希娅', '费罗赛普妮', '基尔格恩'],
        trigger: '退路被封，基尔格恩发起 Boss 战',
        blocks: [
          {
            kind: 'narration',
            text: '无路可逃的基尔格恩扑了上来。',
          },
          {
            kind: 'direction',
            text: 'Boss 战开始：三人合力击溃基尔格恩。',
          },
          {
            kind: 'narration',
            text: '基尔格恩倒在了地上。',
          },
        ],
      },
      {
        phase: 'complete',
        title: '伏诛',
        map: '冰海之村地下实验室 · 中枢大厅',
        cast: ['凯恩', '尤希娅', '费罗赛普妮', '基尔格恩'],
        trigger: '基尔格恩战败后',
        blocks: [
          {
            kind: 'direction',
            text: '基尔格恩跌坐在地，铁匣滚落一旁，再无半分往日狂态。',
          },
          {
            kind: 'dialogue',
            speaker: '基尔格恩',
            text: '等、等等！凯恩！我也是奉命行事！饶我一命，我告诉你贝伦多把剩下的细胞藏在哪——',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '不用你指路。',
          },
          {
            kind: 'direction',
            text: '凯恩上前一步，利落终结了基尔格恩。大厅北侧通往培养区深处的铁闸随之亮灯打开。',
          },
          {
            kind: 'narration',
            text: '基尔格恩伏诛。通往培养区深处的闸门打开了。',
            note: '固定死亡。',
          },
        ],
      },
    ],
  },
  {
    id: 'seq-55',
    order: 55,
    chapter: 'ch3',
    actTitle: '第四幕 · 旧账清算',
    title: '二号培养舱',
    kind: 'main',
    gameplayType: '核心回忆剧情 / 全部幼年记忆恢复',
    acceptCondition: '「无路可逃的基尔格恩」交付后自动接取',
    goals: [
      '步入地下实验室培养区深处',
      '靠近刻着编号「01」与「02」的破损培养舱，直面被抹去的幼年记忆',
    ],
    maps: ['冰海之村地下实验室 · 培养区深处'],
    delivery: '记忆恢复完毕后向核心密室大门迈进',
    description: '穿过中枢大厅，最深处是一排排尘封的玻璃培养舱。编号「02」的那一座，正是你所有空白记忆的起点。',
    summary: '凯恩在「01」「02」号培养舱前彻底冲破洗脑封锁，完整恢复幼年记忆：十年前唯独哥哥凯萨尔与年幼凯恩从无数试验体中活下来、互相照料立誓复仇；逃亡之夜凯萨尔引开守卫失散，凯恩被抓回洗脑植入「冰海之村孤儿」假记忆；刚潜入教团不久的费罗赛普妮暗中记住他并庇护至今。',
    callbacks: [
      '完整兑现原版「瑟林湖」凯萨尔所言「虽然过了 10 年」「等到你恢复记忆了就会理解我」与费罗赛普妮「我一直都在暗中照顾着你」',
      '彻底击碎「冰海之村孤儿」虚假过往，为终幕兄弟正面摊牌铺平情感底座',
    ],
    assetChecks: [
      '新增培养区深处场景，摆放破损的「01」「02」号大型玻璃培养舱道具',
      '黑幕闪回段落可复用年幼角色通用剪影或纯黑幕对白演出',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '一号与二号',
        map: '冰海之村地下实验室 · 培养区深处',
        cast: ['凯恩', '尤希娅', '费罗赛普妮', '年幼的凯萨尔', '年幼的凯恩', '贝伦多'],
        trigger: '步入培养区深处，停在 01 与 02 号培养舱前',
        blocks: [
          {
            kind: 'direction',
            text: '培养区深处空无一人，数十座编号培养舱沿墙排开。凯恩走到尽头，停在破损的「01」与「02」号舱体前。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '就是这里。十多年前被掳来的几十个孩子里，只有「01」和「02」扛过了黑暗神细胞的排异。',
          },
          {
            kind: 'direction',
            text: '凯恩伸手触碰「02」号玻璃舱壁。白光闪过，画面切入黑幕回忆。',
          },
          {
            kind: 'screen',
            text: '被强行封锁的幼年记忆，在这一刻尽数涌回。',
          },
          {
            kind: 'dialogue',
            speaker: '年幼的凯萨尔',
            text: '别睡过去，凯恩！醒醒！把这半块面包吃下去……三号和四号昨晚没挺过来，我们绝不能死在这儿！',
            note: '黑幕闪回演出。',
          },
          {
            kind: 'dialogue',
            speaker: '年幼的凯恩',
            text: '哥……好疼。他们明天还要抽血吗……',
          },
          {
            kind: 'dialogue',
            speaker: '年幼的凯萨尔',
            text: '忍一忍。等我摸清换班的时辰，就带你逃出去。等我们变强了，一定要回来把这里烧成灰。拉钩，绝不食言。',
          },
          {
            kind: 'screen',
            text: '风雪交加的逃亡之夜，警铃骤响。',
          },
          {
            kind: 'dialogue',
            speaker: '年幼的凯萨尔',
            text: '守卫追上来了！凯恩，往南边雪坡跑！我去把他们引开！',
          },
          {
            kind: 'dialogue',
            speaker: '年幼的凯恩',
            text: '哥！我不走，一起跑——',
          },
          {
            kind: 'dialogue',
            speaker: '年幼的凯萨尔',
            text: '快跑！别回头！我一定会找到你的！',
          },
          {
            kind: 'screen',
            text: '没跑出多远，冰冷的大手按住了年幼凯恩的肩膀。',
          },
          {
            kind: 'dialogue',
            speaker: '贝伦多',
            text: '跑掉了一个大的，真可惜……好在二号抓回来了。把他的记忆抹干净吧。告诉他，他是我从冰海之村捡回来的孤儿，这条命全归教团所有。',
          },
          {
            kind: 'screen',
            text: '牢门阴影外，刚潜入黑暗教团不久的年轻女子默默记住了倒在地上的孩子。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮（回忆）',
            text: '这就是逃出去那个男孩拼命想救的弟弟吗。放心吧，只要我还在教团一天，就不会让贝伦多把你当弃子处理掉。',
          },
        ],
      },
      {
        phase: 'complete',
        title: '全都记起来了',
        map: '冰海之村地下实验室 · 培养区深处',
        cast: ['凯恩', '尤希娅', '费罗赛普妮'],
        trigger: '回忆结束，画面切回培养区深处',
        blocks: [
          {
            kind: 'direction',
            text: '画面重亮。凯恩仍站在「02」号培养舱前，久久没有移步。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '凯萨尔逃出去后找了你整整三年。直到我在教团里偷偷递出消息，他才知道你被洗了脑，成了贝伦多手里最听话的暗杀者。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '这十年，他从来没放弃过把你带回去。只是他用错了办法，把所有恨都咽进了肚子里。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '凯恩……你全都记起来了。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '嗯。全都记起来了。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '贝伦多就在那扇门后面。去把这笔账算清。',
          },
        ],
      },
    ],
  },
  {
    id: 'seq-56',
    order: 56,
    chapter: 'ch3',
    actTitle: '第四幕 · 旧账清算',
    title: '新容器',
    kind: 'main',
    gameplayType: '章末重大 Boss 战（贝伦多）',
    acceptCondition: '「二号培养舱」交付后自动接取',
    goals: [
      '推开核心密室大门，直面黑暗教团教主贝伦多',
      '击败企图再造新容器并强行注入黑暗神细胞的贝伦多',
    ],
    maps: ['冰海之村地下实验室 · 核心密室'],
    delivery: '击败贝伦多，进入最终处置阶段',
    description: '推开培养区尽头的厚重铁门，黑暗教团教主贝伦多正守在最后一座暗光法阵前，妄图用残留的黑暗神细胞再造新的容器。',
    summary: '贝伦多先以慢条斯理的假慈父口吻优雅嘲弄恢复记忆的凯恩，被拆穿后彻底撕破面具，咒骂费罗赛普妮不过是拴在狗链上的魔族。Boss 战彻底击败强行注入残留细胞暴走的贝伦多（绝不洗白），此时凯萨尔循声赶至密室门外。',
    callbacks: [
      '还原原版贝伦多优雅虚伪假慈父声纹，破防后显露阴狠本性',
      '回应原版「瑟林湖」贝伦多离场放话与第一章末「冰海之村还剩一些东西」',
    ],
    assetChecks: [
      '新增核心密室舞台，中央放置黑暗神细胞培养法阵',
      '配置贝伦多 Boss 战（含残留黑暗细胞强化阶段），击败后切换跪倒状态',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '假慈父的面具',
        map: '冰海之村地下实验室 · 核心密室',
        cast: ['凯恩', '尤希娅', '费罗赛普妮', '贝伦多'],
        trigger: '推开核心密室大门',
        blocks: [
          {
            kind: 'direction',
            text: '核心密室中央亮着暗紫色法阵，法阵内悬着一只盛满暗流的新培养槽。贝伦多背对大门立于台前，闻声慢条斯理地转过身。',
          },
          {
            kind: 'dialogue',
            speaker: '贝伦多',
            text: '哦？记忆恢复了啊，凯恩。难怪连一声「大人」都不肯叫了。',
          },
          {
            kind: 'dialogue',
            speaker: '贝伦多',
            text: '连高斯克和基尔格恩都挡不住你——我真为你骄傲啊，二号。真可惜，再给我三天，三号就能成形了。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '把活人当成容器的勾当，今天到此为止。',
          },
          {
            kind: 'dialogue',
            speaker: '贝伦多',
            text: '呵呵，现在倒学会来审问父亲了？没有我挑中你、养大你，给你名字和活命的本事，你早就和冰层底下那几十具尸体一样烂成泥了。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '装什么慈父呢，老东西。你连给凯恩编个故乡都懒得换地名，这会儿倒装起养育之恩来了？',
          },
          {
            kind: 'dialogue',
            speaker: '贝伦多',
            text: '闭嘴，这该死的魔族叛徒！还真当自己能替族人翻身？解除魔族封印？那从第一天起就只是拴你的狗链！',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '毁了这么多人的命，到今天还毫无悔意……绝不会让你再害任何人！',
          },
          {
            kind: 'dialogue',
            speaker: '贝伦多',
            text: '咔哈哈！两个脱离掌控的残次品，加一个被废了神圣力的丫头。三号来不及养大，我就亲自把剩下的黑暗神细胞吞下去，送你们一起下地狱！',
          },
        ],
      },
      {
        phase: 'during',
        title: '教主末路',
        map: '冰海之村地下实验室 · 核心密室',
        cast: ['凯恩', '尤希娅', '费罗赛普妮', '贝伦多'],
        trigger: '贝伦多击碎新培养槽吸收残留细胞，Boss 战爆发',
        blocks: [
          {
            kind: 'direction',
            text: '贝伦多击碎法阵中央的容器，浓烈黑气包裹全身，地面震动（镜头震动）。',
          },
          {
            kind: 'narration',
            text: '强行吸收了黑暗神细胞的贝伦多发起了攻击。',
          },
          {
            kind: 'direction',
            text: '章末重大 Boss 战：凯恩、尤希娅与费罗赛普妮联手击溃暴走的贝伦多，法阵彻底崩毁。',
          },
          {
            kind: 'narration',
            text: '贝伦多被彻底击败，核心法阵崩毁。',
          },
        ],
      },
      {
        phase: 'complete',
        title: '门外脚步',
        map: '冰海之村地下实验室 · 核心密室',
        cast: ['凯恩', '尤希娅', '费罗赛普妮', '贝伦多', '凯萨尔'],
        trigger: '贝伦多跪倒在实验台前，凯萨尔步入密室',
        blocks: [
          {
            kind: 'direction',
            text: '贝伦多跪倒在地，黑气从体表迅速溃散，再无反抗之力。大门外传来脚步声，凯萨尔踏入密室。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '凯萨尔……',
          },
          {
            kind: 'dialogue',
            speaker: '凯萨尔',
            text: '看来我没来晚。',
          },
        ],
      },
    ],
  },
  {
    id: 'seq-57',
    order: 57,
    chapter: 'ch3',
    actTitle: '第四幕 · 旧账清算',
    title: '教主的结局',
    kind: 'main',
    gameplayType: '核心抉择剧情（三选一 · 贝伦多固定死亡）',
    acceptCondition: '「新容器」交付后自动接取',
    goals: [
      '在凯萨尔、尤希娅与费罗赛普妮面前决定贝伦多的最终下场',
      '逃离即将崩塌的地下实验室',
    ],
    maps: ['冰海之村地下实验室 · 核心密室'],
    delivery: '完成对贝伦多的最终裁决',
    description: '黑暗教团教主贝伦多已成阶下囚，凯萨尔也赶到了核心密室。十年的血债与洗脑之恨，由你来决定如何落幕。',
    summary: '贝伦多临死仍疯狂挑拨兄弟反目。玩家三选一决定贝伦多的死法（亲手了结 / 让凯萨尔亲手报仇 / 留他活口审出剩余暗阵与封印底细，凯萨尔怒极欲抢杀时贝伦多抢先冷笑咬毒自尽），贝伦多固定死亡；随后法阵连锁塌陷，众人急撤出冰层。',
    callbacks: [
      '核心命运轴与兄弟关系关键分岔点，三条分支均在「兄弟对峙」触发凯萨尔专属台词反应，并影响第四章凯萨尔最终走向',
    ],
    assetChecks: [
      '为三种处置分支准备对应演出（凯恩出手 / 凯萨尔出手 / 贝伦多抢先咬毒倒地）与坍塌震动效果',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '最后的挑拨与三选一',
        map: '冰海之村地下实验室 · 核心密室',
        cast: ['凯恩', '尤希娅', '费罗赛普妮', '凯萨尔', '贝伦多'],
        trigger: '凯萨尔步入核心密室后自动衔接',
        blocks: [
          {
            kind: 'direction',
            text: '凯萨尔冷冷扫过费罗赛普妮与尤希娅，暂未发作，径直走到跪地的贝伦多身前。',
          },
          {
            kind: 'dialogue',
            speaker: '贝伦多',
            text: '咳哈哈……一号、二号，总算凑齐了啊！回来向父亲讨债了吗？',
          },
          {
            kind: 'dialogue',
            speaker: '贝伦多',
            text: '动手啊！杀了我，你们血管里流着的照样是我种进去的黑暗神血脉！不管逃到哪儿，永远都是我造出来的怪物！',
          },
          {
            kind: 'dialogue',
            speaker: '凯萨尔',
            text: '闭嘴，老东西。',
          },
          {
            kind: 'direction',
            text: '凯萨尔侧目看向凯恩。',
          },
          {
            kind: 'dialogue',
            speaker: '凯萨尔',
            text: '凯恩，你先到的。他的命，归你，还是归我？',
          },
          {
            kind: 'choice',
            prompt: '如何处置彻底败亡的贝伦多？',
            options: [
              {
                label: '亲手了结他',
                effects: [
                  { axis: 'darkness', delta: 1, note: '亲手处决贝伦多，以暗杀者旧法斩断私怨' },
                ],
                flagTag: 'belondo-killed-by-kiyan',
                impactSummary: '暗 +1。凯恩亲手终结贝伦多，凯萨尔暗自满意，尤希娅沉默不语。',
                blocks: [
                  {
                    kind: 'dialogue',
                    speaker: '凯恩',
                    text: '归我。',
                  },
                  {
                    kind: 'direction',
                    text: '凯恩上前一步，终结了贝伦多。',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '贝伦多',
                    text: '咳……好……干脆利落……你果然还是我教出来的……',
                  },
                  {
                    kind: 'direction',
                    text: '贝伦多倒地气绝。',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '凯萨尔',
                    text: '干得漂亮。看来洗脑没把你骨子里的东西洗掉。',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '尤希娅',
                    text: '……',
                  },
                ],
              },
              {
                label: '退开一步，让刚赶到的凯萨尔亲手报仇',
                effects: [
                  { axis: 'darkness', delta: 1, note: '虽未亲手下手仍纵容血债血偿，暗 +1' },
                ],
                flagTag: 'belondo-killed-by-kaisal',
                impactSummary: '暗 +1。凯萨尔情绪明显松动，后续对峙态度更为复杂。',
                blocks: [
                  {
                    kind: 'direction',
                    text: '凯恩后退半步，让开了身前的空位。',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '凯恩',
                    text: '这十年，你背得比我更久。你来。',
                  },
                  {
                    kind: 'direction',
                    text: '凯萨尔停顿一瞬，随即迈步上前，暗流闪过，亲手了结了贝伦多。',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '贝伦多',
                    text: '呃啊——！',
                  },
                  {
                    kind: 'direction',
                    text: '贝伦多倒地气绝。凯萨尔站立片刻，转身面向凯恩。',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '凯萨尔',
                    text: '……你真的全都想起来了。',
                  },
                ],
              },
              {
                label: '留他活口审出剩余暗阵与封印底细，不以私刑了结',
                effects: [
                  { axis: 'humanity', delta: 1, note: '拒绝以私刑复仇沦为贝伦多同类，选择留活口追查暗阵与封印底细' },
                ],
                flagTag: 'belondo-trial',
                impactSummary: '人心 +1。凯萨尔怒极欲抢杀，贝伦多抢先冷笑咬毒自尽，尤希娅由衷欣慰。',
                blocks: [
                  {
                    kind: 'dialogue',
                    speaker: '凯恩',
                    text: '不私刑了结。留他活口，把剩余暗阵和封印的底细全审出来。',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '凯萨尔',
                    text: '你疯了？！这种人还留着审？！让开，我来！',
                  },
                  {
                    kind: 'direction',
                    text: '凯萨尔怒极抢步上前，贝伦多却抢先冷笑一声，猛地咬碎衣领暗藏的毒囊。',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '贝伦多',
                    text: '审我？做梦……',
                  },
                  {
                    kind: 'direction',
                    text: '贝伦多倒地气绝。凯萨尔扑了个空，冷哼一声收手。',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '凯萨尔',
                    text: '哼，算他死得快。你还是跟小时候一样天真。',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '尤希娅',
                    text: '你没有变成他想要的样子，凯恩。这就够了。',
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        phase: 'complete',
        title: '冰底崩塌',
        map: '冰海之村地下实验室 · 核心密室',
        cast: ['凯恩', '尤希娅', '费罗赛普妮', '凯萨尔'],
        trigger: '贝伦多死亡后，实验室结构失稳',
        blocks: [
          {
            kind: 'narration',
            text: '黑暗教团教主贝伦多彻底死亡。',
            note: '无论选择哪一分支，贝伦多均为固定死亡。',
          },
          {
            kind: 'direction',
            text: '崩毁的法阵引发剧烈连锁震动（镜头持续震动），通道石壁开裂。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '法阵炸穿了冰层承重墙！这里要塌了，快往地面撤！',
          },
          {
            kind: 'narration',
            text: '地下实验室即将坍塌，众人冲向冰海之村地面。',
          },
        ],
      },
    ],
  },
  {
    id: 'seq-58',
    order: 58,
    chapter: 'ch3',
    actTitle: '第四幕 · 旧账清算',
    title: '兄弟对峙',
    kind: 'main',
    gameplayType: '章末高潮对峙 / 第四章终战引爆',
    acceptCondition: '「教主的结局」交付后自动接取',
    goals: [
      '逃回冰海之村废墟，直面哥哥凯萨尔',
      '坚定立场护住尤希娅，感应南方王城巨变并决定南下汇合',
    ],
    maps: ['冰海之村', '帝国首都广场'],
    delivery: '结束第三章，开启第四章「破枷终战」',
    description: '逃出坍塌的实验室回到风雪中的冰海之村。十年的恩怨既已了结，恢复记忆的兄弟二人终于要正面摊牌。',
    summary: '恢复全部记忆后，凯恩与凯萨尔第一次以「哥哥与弟弟」的身份正面摊牌。凯萨尔按三种处置贝伦多的分支做出不同回应，随后执意带走尤希娅，凯恩横身挡在她身前拒绝重蹈贝伦多覆辙。僵持之际，体内黑暗力量猛烈向南拉扯、尤希娅的神圣力骤然发寒——约哈洛在帝国首都正式启动混沌之心！凯萨尔赶赴王城，凯恩与尤希娅立刻南下哈怒恩丛林外围与鑫迪、卡娜汇合，无缝引爆第四章终战。',
    callbacks: [
      '分支完整覆盖 #S57 处置贝伦多的全部三种选择（交由凯萨尔复仇 / 留活口审问 / 凯恩亲手了结）',
      '轻度呼应 #S39「双手的回应」行前承诺',
      '回收原版「瑟林湖」凯萨尔执意将圣女封印进异次元的分歧，升华为兄弟路线之争',
      '地理无缝衔接第四章开篇「黑云压城」：自冰海南下哈怒恩丛林外围与鑫迪、卡娜汇合',
    ],
    assetChecks: [
      '冰海之村雪夜场景需准备远方黑光震荡特效与全屏震动',
      '章末切镜头复用帝国首都广场地图、约哈洛模型与混沌之心暗光柱特效',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '哥哥与弟弟',
        map: '冰海之村',
        cast: ['凯恩', '尤希娅', '费罗赛普妮', '凯萨尔'],
        trigger: '众人冲出冰封铁门，地下实验室在身后彻底崩塌',
        blocks: [
          {
            kind: 'direction',
            text: '众人冲出铁门，身后传来沉闷巨响（镜头震动），地下入口被塌石与厚雪彻底封死。',
          },
          {
            kind: 'direction',
            text: '凯萨尔停在雪地中央转身。费罗赛普妮退至一侧，站在兄弟二人之间。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '……哥。',
          },
          {
            kind: 'direction',
            text: '凯萨尔身形一顿，沉默了片刻。',
          },
          {
            kind: 'branch',
            condition: '若在「教主的结局」中退开一步，让凯萨尔亲手报仇',
            blocks: [
              {
                kind: 'dialogue',
                speaker: '凯萨尔',
                text: '这一声，我等了十年。刚才你让开那一步，我记下了。',
              },
              {
                kind: 'dialogue',
                speaker: '凯萨尔',
                text: '既然记起来了，就别再跟光之圣女搅在一起。让开，把她交给我。',
              },
            ],
            otherwise: [
              {
                kind: 'branch',
                condition: '若在「教主的结局」中选择留贝伦多活口审问',
                blocks: [
                  {
                    kind: 'dialogue',
                    speaker: '凯萨尔',
                    text: '刚才居然还指望留贝伦多那种人活口审问？十年过去，你这副天真脾气倒是一点没变。',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '凯萨尔',
                    text: '既然全都想起来了，就趁早清醒点，站回你该站的位置。',
                  },
                ],
                otherwise: [
                  {
                    kind: 'dialogue',
                    speaker: '凯萨尔',
                    text: '终于肯这么叫我了。既然全都想起来了，就该明白我们该站哪一边。',
                  },
                ],
              },
            ],
          },
          {
            kind: 'dialogue',
            speaker: '凯萨尔',
            text: '贝伦多死了，旧账才算了一半。接下来是贝勒塞教团和整个帝国——在这之前，你身后那个女人必须交给我。',
          },
          {
            kind: 'dialogue',
            speaker: '凯萨尔',
            text: '把她封印进异次元，光之化身就再也压不住我们。兄弟联手，再没人能把我们关进笼子。',
          },
          {
            kind: 'direction',
            text: '凯恩没有后退，横身一步挡在尤希娅身前。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '我全都记起来了。半块面包，逃亡那晚你替我引开守卫。我欠你一条命。',
          },
          {
            kind: 'branch',
            condition: '若在「双手的回应」做出了护她周全的承诺',
            blocks: [
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '但我答应过她，不会再让任何人把她推到台前。我也绝不会变成第二个贝伦多。',
              },
            ],
            otherwise: [
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '但我绝不会变成第二个贝伦多。',
              },
            ],
          },
          {
            kind: 'dialogue',
            speaker: '凯萨尔',
            text: '你说什么？！拿我和那个老畜生相提并论？！',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '把无辜的人关起来换自己安全——你现在做的事，和他没有区别。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '两百年前的古剑已经重铸好了。能彻底斩断轮回，不用封印她，也不用再牺牲谁。',
          },
          {
            kind: 'dialogue',
            speaker: '凯萨尔',
            text: '两百年前的老故事你也信？这世上哪有两全的路！只有强到没人敢踩在头上的力量！',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '凯萨尔，住手！我在矮人部落亲眼见过那把剑——',
          },
          {
            kind: 'dialogue',
            speaker: '凯萨尔',
            text: '闭嘴！你瞒着我带他们去流放之地的事，我还没跟你算！凯恩，不肯让开，我就亲手把你打醒！',
          },
        ],
      },
      {
        phase: 'after',
        title: '南方异变',
        map: '冰海之村',
        cast: ['凯恩', '尤希娅', '费罗赛普妮', '凯萨尔'],
        trigger: '兄弟眼看动武之际，南方传来剧烈魔力震荡',
        blocks: [
          {
            kind: 'direction',
            text: '大地猛然震动（镜头剧烈震动）。凯恩与凯萨尔同时停手，体内黑暗力量被一股霸道的共鸣狠狠往南拉扯；尤希娅周身一寒，神色骤变。',
          },
          {
            kind: 'narration',
            text: '来自遥远南方的黑暗共鸣震撼了极北雪原。',
          },
          {
            kind: 'dialogue',
            speaker: '凯萨尔',
            text: '什么动静……连我体内的暗之力都在往南边拽！',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '好冷……我体内的神圣力突然像被抽空了一样。是南方王城的方向——约哈洛正式启动混沌之心了！',
          },
          {
            kind: 'dialogue',
            speaker: '凯萨尔',
            text: '愚蠢的家伙！贝勒塞的秃鹫，竟敢把主意打到我头上来了。',
          },
          {
            kind: 'direction',
            text: '凯萨尔收起架势，冷冷看了凯恩与尤希娅一眼。',
          },
          {
            kind: 'dialogue',
            speaker: '凯萨尔',
            text: '我们的账先记着。约哈洛在帝国首都，我先去拧下他的脑袋——费罗赛普妮，走！',
          },
          {
            kind: 'direction',
            text: '费罗赛普妮停了一步，回头望向凯恩与尤希娅，压低声音。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '别忘了流放之地那块石碑。也别忘了，你哥嘴上再狠，并不是真想杀你。帝国首都见。',
          },
          {
            kind: 'direction',
            text: '凯萨尔与费罗赛普妮化作暗影离场。',
          },
          {
            kind: 'narration',
            text: '费罗赛普妮离开了队伍。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '如果约哈洛同时吞下混沌之心和凯萨尔的力量，就真的没人挡得住了……凯恩，我们立刻南下，去哈怒恩丛林外围与鑫迪、卡娜汇合！',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '走。这一次，把两百年的账全结清。',
          },
        ],
      },
      {
        phase: 'interlude',
        title: '章末切镜头 · 王城黑潮',
        map: '帝国首都广场',
        cast: ['约哈洛', '帝国骑士'],
        trigger: '黑幕切镜头，引出第四章终战',
        blocks: [
          {
            kind: 'screen',
            text: '与此同时，帝国首都广场。',
          },
          {
            kind: 'direction',
            text: '帝国首都广场中央，册封祭坛已彻底碎裂。约哈洛立于冲天黑柱正中，高举剧烈亮光的「混沌之心」。四周数名帝国骑士被暗流掀翻倒地。',
          },
          {
            kind: 'dialogue',
            speaker: '约哈洛',
            text: '教皇死了，多巴洛克死了，连极北的贝伦多也没了气息。',
          },
          {
            kind: 'dialogue',
            speaker: '约哈洛',
            text: '两百年来的旧账，总算全替我铺平了路。来吧，黑暗之子们，还有残存的光之圣女——把你们身上的最后一份力量，全献给「最后的王」吧。',
          },
          {
            kind: 'screen',
            text: '黑光吞没了帝国王城。第三章「遗忘之剑与魔族之誓」完。',
          },
        ],
      },
    ],
  },
];
