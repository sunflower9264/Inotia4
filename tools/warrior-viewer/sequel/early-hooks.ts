import type { EarlyChoiceHook } from './types.ts';

export const EARLY_CHOICE_HOOKS: readonly EarlyChoiceHook[] = [
  {
    id: 'hook-1',
    originalOrder: 13,
    originalTitle: '分毫之差',
    originalGroup: '哥布林巢穴',
    chapterHint: '第一章 · 沙漠哥布林巢穴',
    map: '哥布林巢穴2',
    cast: ['凯恩', '厨师 罗飞'],
    insertContext:
      '接在 #13「分毫之差」哥布林紧闭根据地大门、凯恩绕入哥布林巢穴2寻找替代入口并与厨师罗飞交涉（衔接 #14「哥布林厨师」交涉节点）处。将现有「怎么对付厨师罗飞？」选择正式纳入命运轴与事件标记，同时去掉原选项中限定武器的措辞，保证全职业通用。',
    designIntent:
      '全篇最早的一次处事分歧，以极低门槛让玩家决定凯恩的行为方式：沿用黑暗教团的武力恐吓，还是花钱买路减少麻烦。逼供记「暗 +1」，贿赂不加暗，在不打断第一章节奏的前提下，为「每次选择都有看不见的回响」立下第一根桩。',
    callbackSummary:
      '回响续篇第二章 #S20：厨师 罗飞离开哥布林巢穴、混迹帝国首都暗巷黑市时再次撞见凯恩。当年花钱买路，他会低价交药并透露审问院暗哨换了新徽章的情报；当年遭逼供挨揍，他会记仇拒不配合、坐地起价甚至招来黑市打手。',
    callbackQuestOrders: [20],
    blocks: [
      {
        kind: 'direction',
        text: '哥布林巢穴2。凯恩绕开紧闭的大门，在巢穴内撞见厨师 罗飞。',
      },
      {
        kind: 'dialogue',
        speaker: '厨师 罗飞',
        text: '嘘，人类，想进根据地？帮我弄五份蛆虫嫩肉和五根蝙蝠脆骨，我就告诉你密道！',
      },
      {
        kind: 'dialogue',
        speaker: '凯恩',
        text: '我没时间给你当厨子。',
      },
      {
        kind: 'choice',
        prompt: '怎么对付厨师罗飞？',
        note: '保留原有的「暂且离开」选项供资金不足时退出重选，不计入命运轴与事件标记；逼供选项统一改为职业中立措辞，不写死具体武器。',
        options: [
          {
            label: '武力逼问密道',
            effects: [
              {
                axis: 'darkness',
                delta: 1,
                note: '沿用黑暗教团的恐吓逼供手段处理普通对象',
              },
            ],
            flagTag: 'rofi-threatened',
            impactSummary:
              '触发三名哥布林守卫锁区遭遇战，战后罗飞慑于武力交出密道与解毒剂；续篇第二章 #S20 在帝国首都暗巷黑市重逢时，他记仇拒不配合、坐地起价甚至招来黑市打手。',
            blocks: [
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '数到三。不开口，今晚锅里炖的就是你。',
                note: '保留现有逼供台词，不指向具体武器，全职业通用。',
              },
              {
                kind: 'direction',
                text: '厨师 罗飞受惊大喊，三名哥布林守卫现身封住退路，进入锁区遭遇战。',
              },
              {
                kind: 'dialogue',
                speaker: '厨师 罗飞',
                text: '救、救命啊！厨房卫兵！有人抢劫啦！',
              },
              {
                kind: 'direction',
                text: '击败三名哥布林守卫后，厨师 罗飞缩在原地求饶。',
              },
              {
                kind: 'dialogue',
                speaker: '厨师 罗飞',
                text: '别杀我！我说，我说还不行吗！',
              },
              {
                kind: 'dialogue',
                speaker: '厨师 罗飞',
                text: '从这里$R往北$B走就能看见$R蜘蛛洞穴$B，穿过那里就是哥布林根据地。&P这瓶解毒剂你也拿去，遇上$R蜘蛛女王$B立刻喝吧！',
              },
              {
                kind: 'narration',
                text: '厨师罗飞交出了蜘蛛洞穴密道的情报与特制解毒剂。',
              },
            ],
          },
          {
            label: '付 1 银币买路',
            effects: [],
            flagTag: 'rofi-bribed',
            impactSummary:
              '扣除 1 银币直接跳过守卫战（资金不足时提示并退回重选），罗飞爽快告知密道与解毒剂；续篇第二章 #S20 在帝国首都暗巷黑市重逢时，他会低价交药并透露审问院暗哨换了新徽章的情报。',
            blocks: [
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '钱给你。现在把密道说出来。',
              },
              {
                kind: 'direction',
                text: '凯恩交出 1 银币。若持有金额不足，罗飞出言嘲讽并退回选择。',
              },
              {
                kind: 'dialogue',
                speaker: '厨师 罗飞',
                text: '嘿嘿……真爽快啊！这就告诉你~',
              },
              {
                kind: 'dialogue',
                speaker: '厨师 罗飞',
                text: '从这里$R往北$B走就是$R蜘蛛洞穴$B，穿过那里就能进根据地了。&P洞里有只喷毒的$R蜘蛛女王$B，这瓶解毒剂送你吧，撞见它时立刻喝下！',
              },
              {
                kind: 'narration',
                text: '厨师罗飞收下银币，说出了密道位置并递来特制解毒剂。',
              },
            ],
          },
        ],
      },
      {
        kind: 'direction',
        text: '两条分支均交付「罗飞的特制解毒剂」，随后衔接前往蜘蛛洞穴的原有主线。',
      },
    ],
  },
  {
    id: 'hook-2',
    originalOrder: 58,
    originalTitle: '刺杀盗贼团首领',
    originalGroup: '潘德利村的贝恩',
    chapterHint: '第二章 · 潘德利村',
    map: '红帽盗贼团头领之家',
    cast: ['凯恩', '红帽盗贼团头领'],
    insertContext:
      '接在 #58「刺杀盗贼团首领」击败红帽盗贼团头领、听完他揭露贝恩私吞救济粮并恳求留命之后。原版此处固定让凯恩念及尤希娅的话放走头领；现改为真实两难抉择，并为杀害分支配好原版 #60「潜入警卫哨所」地下监狱的脱困替代脚本。',
    designIntent:
      '动身前尤希娅刚问过「若要靠牺牲他人才能回帝国，那回去还有什么意义」。此处立刻把考题交回玩家：破例放人记「情义 +1」，是凯恩第一次因尤希娅动摇暗杀者铁律；按委托取命记「暗 +1」，让玩家真切承受失去盟友的代价，同时在 #60 地下监狱改为凯恩趁狱卒换岗轻敌自行制伏夺钥（或由痛恨贝恩私吞救济粮的潘德利乡民暗中相助）脱困，既不卡关，也避免头领手下反过来帮杀主仇人的逻辑漏洞。',
    callbackSummary:
      '决定续篇第二章 #S15 潜入帝国首都的路线（放走则由头领带走秘密走私暗道，杀害则须从地下水道硬闯，路程更险）以及第四章 #S60 破枷终战时红帽盗贼团是否率众驰援。',
    callbackQuestOrders: [15, 60],
    blocks: [
      {
        kind: 'direction',
        text: '红帽盗贼团头领之家。激战结束，红帽盗贼团头领重伤倒地。',
      },
      {
        kind: 'dialogue',
        speaker: '红帽盗贼团头领',
        text: '咳呃……贝恩私吞首都运来的粮食，转手高价卖给村民。我们看不惯他，才逃出来劫他的商队。',
      },
      {
        kind: 'dialogue',
        speaker: '凯恩',
        text: '这些与我无关。',
      },
      {
        kind: 'dialogue',
        speaker: '红帽盗贼团头领',
        text: '咳……要是连我们也没了，村里就再没人挡得住贝恩了。',
      },
      {
        kind: 'dialogue',
        speaker: '红帽盗贼团头领',
        text: '算我求你，放我一马。这份恩情，我绝不会忘。',
      },
      {
        kind: 'dialogue',
        speaker: '凯恩',
        text: '$G（……如果因为这个要有人牺牲，那我回到帝国就没有任何意义了……那位圣女是这么说的啊。）$B',
        note: '回扣动身前尤希娅在贝恩大豪宅里的原话，把是否破例的决定权交给玩家。',
      },
      {
        kind: 'choice',
        prompt: '如何处置红帽盗贼团头领？',
        options: [
          {
            label: '收下头巾，放他走',
            effects: [
              {
                axis: 'bond',
                delta: 1,
                note: '破例放过红帽盗贼团头领，结下潘德利义贼人情',
              },
            ],
            flagTag: 'red-hat-spared',
            impactSummary:
              '头领生还并在原版 #60「潜入警卫哨所」中率人劫狱还恩；续篇第二章 #S15 提供潜入帝国首都的走私路线，第四章 #S60 率部助阵。',
            blocks: [
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '……算你走运。',
              },
              {
                kind: 'dialogue',
                speaker: '红帽盗贼团头领',
                text: '……？',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '你的事我没兴趣。只是有人不想为了赶路，再多搭上人命。',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '反正最初接到委托时，只答应把你的$R头巾$B带回去。&N头巾留下，你走吧。',
              },
              {
                kind: 'direction',
                text: '红帽盗贼团头领取下红头巾交给凯恩。',
              },
              {
                kind: 'dialogue',
                speaker: '红帽盗贼团头领',
                text: '……真是谢谢你。这条命，这次就算我欠你的了……',
              },
              {
                kind: 'narration',
                text: '你收下盗贼团头领的头巾，放他离开。',
              },
            ],
          },
          {
            label: '不留后患，取他性命',
            effects: [
              {
                axis: 'darkness',
                delta: 1,
                note: '按暗杀者旧习彻底清除目标，不留活口',
              },
            ],
            flagTag: 'red-hat-killed',
            impactSummary:
              '头领身亡，原版 #60「潜入警卫哨所」地下监狱改为凯恩趁狱卒换岗轻敌自行制伏夺钥（或由痛恨贝恩私吞救济粮的潘德利乡民暗中相助）脱困，保证主线不卡关；续篇 #S15 失去走私路线须硬闯地下水道，#S60 终战缺席。',
            blocks: [
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '委托是杀掉你。留着你，只会添麻烦。',
              },
              {
                kind: 'dialogue',
                speaker: '红帽盗贼团头领',
                text: '……呵，到头来，还是只认雇主的钱啊。',
              },
              {
                kind: 'direction',
                text: '黑幕闪过，红帽盗贼团头领倒地身亡；凯恩取走红头巾。',
                note: '演出不绑定具体武器动作，全职业通用。',
              },
              {
                kind: 'narration',
                text: '红帽盗贼团头领倒下了。你取走了他的头巾。',
              },
              {
                kind: 'direction',
                text: '【主线防卡关衔接 · 原任务 #60 潜入警卫哨所】若此处杀害头领，原版地下监狱中头领带队劫狱的片段切换为替代演出（绝不由头领手下帮杀主仇人）：凯恩趁狱卒换岗轻敌自行制伏夺钥，或由痛恨贝恩私吞救济粮的潘德利乡民暗中相助并告知安全住宅外士兵已调往他处；凯恩自行脱困前往村西安全住宅救出尤希娅，主线链条完整闭环。',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'hook-3',
    originalOrder: 62,
    originalTitle: '走私用秘密洞穴',
    originalGroup: '通过国境关口',
    chapterHint: '第二章 · 潘德利南部',
    map: '潘德利南部区域',
    cast: ['凯恩', '尤希娅', '贝恩'],
    insertContext:
      '接在 #62「走私用秘密洞穴」秘密通道巨石前击败贝恩护卫之后。原版尤希娅劝阻凯恩饶贝恩一命，凯恩固定将他打晕；现保留尤希娅的劝说，由玩家决定当真留手还是趁她转身时暗中灭口。',
    designIntent:
      '这是凯恩第一次在尤希娅眼前动杀念。听她的话只把贝恩打晕，意味着他开始迁就圣女的底线；表面应承、背后趁她转身灭口，则暴露出他骨子里仍信奉「死人最安全」，记「暗 +1」，也在两人之间埋下第一道隐秘的裂隙。',
    callbackSummary:
      '回响续篇第二章 #S15：路过潘德利商路的过路商人谈及当年贝恩的下场时，口中流传着截然不同的传闻——一边称那名护送圣女的人虽冷淡却还留有余地，一边则说他连跪地求饶的贝恩都没放过。',
    callbackQuestOrders: [15],
    blocks: [
      {
        kind: 'direction',
        text: '潘德利南部区域，封住秘密洞穴的巨石前。贝恩带来的护卫全部倒下，贝恩退到巨石旁。',
      },
      {
        kind: 'dialogue',
        speaker: '贝恩',
        text: '怎么会，我的护卫全倒了……别、别过来！',
      },
      {
        kind: 'dialogue',
        speaker: '凯恩',
        text: '留着你，只会再引来追兵。',
      },
      {
        kind: 'dialogue',
        speaker: '贝恩',
        text: '救、救命啊！',
      },
      {
        kind: 'dialogue',
        speaker: '尤希娅',
        text: '等等，凯恩！',
      },
      {
        kind: 'dialogue',
        speaker: '凯恩',
        text: '……怎么了？',
      },
      {
        kind: 'dialogue',
        speaker: '尤希娅',
        text: '他虽然出卖了我们，可是……&P不管怎么说，能找到通往帝国的路，还是多亏他说出了洞穴的位置呢。',
      },
      {
        kind: 'dialogue',
        speaker: '尤希娅',
        text: '别杀他。我们走吧，凯恩，好吗？',
      },
      {
        kind: 'dialogue',
        speaker: '凯恩',
        text: '……',
      },
      {
        kind: 'choice',
        prompt: '如何处置出卖圣女的贝恩？',
        options: [
          {
            label: '听尤希娅的，只把他打晕',
            effects: [],
            flagTag: 'bane-spared',
            impactSummary:
              '维持原版走向，贝恩仅被打晕留命；续篇第二章 #S15 潘德利过路商人谈起此事，称带走圣女的人并非滥杀之辈。',
            blocks: [
              {
                kind: 'direction',
                text: '凯恩上前一步，将贝恩击晕在地。',
              },
              {
                kind: 'dialogue',
                speaker: '贝恩',
                text: '咳啊……',
              },
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '啊！',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '他没死，只是打晕而已。免得他又跑去报信。',
              },
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '嗯。',
              },
              {
                kind: 'narration',
                text: '你没有下杀手，只把贝恩打晕在洞口外。',
              },
            ],
          },
          {
            label: '趁尤希娅转身时灭口，免得再走漏风声',
            effects: [
              {
                axis: 'darkness',
                delta: 1,
                note: '当面安抚尤希娅，背后仍按暗杀者铁律灭口',
              },
            ],
            flagTag: 'bane-killed',
            impactSummary:
              '贝恩被暗中灭口，尤希娅当时并未察觉；续篇第二章 #S15 潘德利过路商人口中会传开「护送圣女的暗杀者在南部洞口灭口贝恩」的冷酷传闻。',
            blocks: [
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '你先去巨石那边等我。我把后面处理一下。',
              },
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '嗯……那你别耽搁太久哦。',
              },
              {
                kind: 'direction',
                text: '尤希娅转身走向巨石后的入口。凯恩停在贝恩身前。',
              },
              {
                kind: 'dialogue',
                speaker: '贝恩',
                text: '你、你答应过那位小姐的！我发誓绝不说出去！',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '死人的嘴才最严。',
              },
              {
                kind: 'direction',
                text: '黑幕闪过，贝恩倒地不再动弹。凯恩走回巨石旁与尤希娅汇合。',
              },
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '怎么了？',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '没事。',
                note: '极简作答，不补多余解释；冷漠撒谎的反差留给玩家自己消化。',
              },
              {
                kind: 'narration',
                text: '你趁尤希娅转身时除掉了贝恩，断绝了他走漏风声的可能。',
              },
            ],
          },
        ],
      },
      {
        kind: 'direction',
        text: '凯恩与尤希娅启动巨石机关，进入走私用秘密洞穴。',
      },
    ],
  },
  {
    id: 'hook-4',
    originalOrder: 112,
    originalTitle: '去找费罗赛普妮',
    originalGroup: '调查博鲁扎男爵',
    chapterHint: '第四章 · 黑暗教团礼堂',
    map: '黑暗教团礼堂',
    cast: ['凯恩', '费罗赛普妮'],
    insertContext:
      '接在 #111「追踪博鲁扎男爵」于帝国首都小巷4处决博鲁扎男爵与接头士兵、返回黑暗教团礼堂向费罗赛普妮复命处（原版 #112「去找费罗赛普妮」）。同时收拢 #108「救出雷顿」修道院审问记录已焚毁的断线，并完整保留原版 #111 尾声约哈洛在凯恩离开后暗中现身的悬念——此处不让凯恩撞见第三人，只写男爵身上已搜不到证物、且接头士兵临死吐露多巴洛克几天内就会下令清剿教团。',
    designIntent:
      '原版 #111 中凯恩亲耳听见贝勒塞士兵说「几天内多巴洛克就会下达清剿令」，回到 #112 却只吐出一句「已处理掉了」，而 #108 的审问记录去向也从此失踪。此处借两处旧坑打造第二章最重大的命运分支：如实示警记「情义 +1」，意味着凯恩开始在意教团同僚的死活；照原版隐瞒不报记「暗 +1」，只按指令复命、不揽多余干系，最终酿成教团惨剧。',
    callbackSummary:
      '直接决定续篇第二章 #S18、#S19 与 #S22 的格局：如实上报则黑暗教团提前转移主力、雷顿与卡茵安全退守地下训练场，卓拉德临终欣慰至少护住了教团一半人手；隐瞒不报则教团遭清剿令几乎屠尽、雷顿重伤被俘须多打一段营救任务，卓拉德临终遗言也更加悲凉。',
    callbackQuestOrders: [18, 19, 22],
    blocks: [
      {
        kind: 'direction',
        text: '黑暗教团礼堂。凯恩自帝国首都小巷返回，站到费罗赛普妮面前复命。',
      },
      {
        kind: 'dialogue',
        speaker: '费罗赛普妮',
        text: '回来了啊？修道院那边我已经派人收好尾了，&N雷顿招供的审问记录和案卷都已经烧干净了哦。',
        note: '顺手收拢原版 #108「救出雷顿」遗留的审问记录去向断线。',
      },
      {
        kind: 'dialogue',
        speaker: '费罗赛普妮',
        text: '博鲁扎男爵那边，办妥了吗？',
      },
      {
        kind: 'dialogue',
        speaker: '凯恩',
        text: '$G（男爵身上没搜到东西，看来早就交出去了……&P那个贝勒塞士兵临死前还说过，几天之内，多巴洛克就会下达清剿教团的命令……）$B',
        note: '只基于凯恩在 #111 现场亲耳听见与亲手搜查的事实，保留凯恩离开巷口后约哈洛暗中现身的原版悬念。',
      },
      {
        kind: 'choice',
        prompt: '如何向费罗赛普妮汇报博鲁扎男爵一事？',
        options: [
          {
            label: '如实上报多巴洛克几天内将下达清剿令，且男爵身上已无证物',
            effects: [
              {
                axis: 'bond',
                delta: 1,
                note: '主动示警，保住雷顿与大批黑暗教团旧部性命',
              },
            ],
            flagTag: 'purge-warned',
            impactSummary:
              '费罗赛普妮立刻去和卓拉德安排转移；续篇第二章 #S18、#S19 中雷顿与卡茵安全藏身地下训练场、免去营救战，#S22 卓拉德临终亦欣慰保住了一半教团人手。',
            blocks: [
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '男爵和接头的贝勒塞士兵都杀了。&N但是男爵身上没找到东西，早就交出去了。',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '那个士兵临死前说，几天之内，多巴洛克就会下令清剿教团。',
              },
              {
                kind: 'dialogue',
                speaker: '费罗赛普妮',
                text: '……清剿令吗？多巴洛克动作倒是挺快呢。',
              },
              {
                kind: 'dialogue',
                speaker: '费罗赛普妮',
                text: '呵呵，这消息可比男爵的命值钱多了呢。&P我去跟$S卓拉德$B打声招呼，先把雷顿和下面的人挪个地方。&P这是给你的$R奖赏$B，拿着吧。',
                note: '还原费罗赛普妮原版懒散带笑、城府深沉的口吻，并自然衔接后续领赏致谢桥段。',
              },
              {
                kind: 'narration',
                text: '你如实上报了清剿令与证物早已转手的消息，费罗赛普妮随即着手安排教团转移。',
              },
            ],
          },
          {
            label: '隐瞒清剿令，只说「已处理掉了」',
            effects: [
              {
                axis: 'darkness',
                delta: 1,
                note: '恪守只执行命令不问后果的冷漠习性，放任隐患爆发',
              },
            ],
            flagTag: 'purge-hidden',
            impactSummary:
              '维持原版口风，教团对清剿令毫无防备；续篇第二章 #S18、#S19 教团遭清剿几乎屠尽、雷顿重伤被俘须多打一段营救任务，#S22 卓拉德临终更添遗憾。',
            blocks: [
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '已处理掉了。',
              },
              {
                kind: 'dialogue',
                speaker: '费罗赛普妮',
                text: '是吗。真没想到背叛者竟是博鲁扎男爵啊。',
              },
              {
                kind: 'dialogue',
                speaker: '费罗赛普妮',
                text: '呵呵，审问记录毁了，背叛者也除了，要不是你，这回可真要出大事了。&P这是给你的$R奖赏$B，拿着吧。',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '$G（上面只下令除掉背叛者。其余的事，不在任务里。）$B',
              },
              {
                kind: 'narration',
                text: '你隐瞒了清剿令与证物早已转手的消息。黑暗教团对此毫无防备。',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'hook-5',
    originalOrder: 167,
    originalTitle: '完成的治疗药',
    originalGroup: '获得鑫迪的药',
    chapterHint: '第五章 · 罗尼恩村',
    map: '罗尼恩安全住宅',
    cast: ['凯恩', '尤希娅', '鑫迪'],
    insertContext:
      '接在 #167「完成的治疗药」中给重伤昏迷的鑫迪服药、鑫迪苏醒后向凯恩道谢并主动互通姓名处。原版此处凯恩继续沿用假身份自称「贝勒塞的骑士」；改为是否向并肩护卫圣女的同伴坦白真实出身的关键选择。若此处选择向鑫迪坦白身份，则原版 #247「寻找被忘却的某物」告白段中凯恩惊问「你知道我是黑暗教团的人了？」由告白插桩分支覆盖跳过。',
    designIntent:
      '此时凯恩已背离贝伦多、大闹首都广场救出圣女，又特地奔走替曾是敌人的护卫骑士取药。继续用假身份糊弄最省事，但对鑫迪说真话是凯恩第一次主动向同行者卸下伪装，记「人心 +1」。且尤希娅早在第三章「被污染的神殿」后就已察觉凯恩的来历，无论怎么选都不会阻断随后的北门突围主线；若此处选择坦白身份，后续 #247 告白段将自动跳过凯恩惊问「你知道我是黑暗教团的人了？」的旧过渡句。',
    callbackSummary:
      '回响续篇第一章 #S12「兄长的信」：从帝国前线营地救回重伤的鑫迪后，他醒来对凯恩的态度截然不同——当年坦白过，他会直言「那时候你没骗我，这就够了」；当年继续撒谎，他会冷脸拒绝与凯恩说话，直到读完哥哥精灵队长留下的亲笔信才肯开口。',
    callbackQuestOrders: [12],
    blocks: [
      {
        kind: 'direction',
        text: '罗尼恩安全住宅。服下莫贝尔配制的治疗药后，重伤的鑫迪终于苏醒。',
      },
      {
        kind: 'dialogue',
        speaker: '尤希娅',
        text: '鑫迪，你终于醒了！要不是凯恩弄来治疗药，你到现在也没法醒过来。',
      },
      {
        kind: 'dialogue',
        speaker: '鑫迪',
        text: '是你救了我吗？',
      },
      {
        kind: 'dialogue',
        speaker: '凯恩',
        text: '你一直不醒，只会拖慢护送圣女的路程。',
      },
      {
        kind: 'dialogue',
        speaker: '鑫迪',
        text: '不管怎么说，多谢你。既然再次站到了一起，不如正式认识一下吧。',
      },
      {
        kind: 'dialogue',
        speaker: '鑫迪',
        text: '我叫鑫迪，是圣女的护卫骑士。你呢？',
      },
      {
        kind: 'choice',
        prompt: '如何向鑫迪报出自己的身份？',
        options: [
          {
            label: '坦白自己是黑暗教团的人，如今已与教团决裂',
            effects: [
              {
                axis: 'humanity',
                delta: 1,
                note: '第一次向护卫圣女的同伴卸下伪装，选择以诚相待',
              },
            ],
            flagTag: 'cindy-truth',
            impactSummary:
              '鑫迪戒备起身后因尤希娅作保而暂且同行，原版 #247 告白段凯恩惊问身份的过渡句由告白分支覆盖跳过；续篇第一章 #S12 获救苏醒时，他会直接感念「你那时候没骗我，这就够了」，第一时间选择并肩。',
            blocks: [
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '凯恩。',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '我不是贝勒塞的骑士。我是黑暗教团的人。',
              },
              {
                kind: 'dialogue',
                speaker: '鑫迪',
                text: '你说什么？！',
              },
              {
                kind: 'direction',
                text: '鑫迪撑起身子，立刻挡到尤希娅身前。',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '我已经和教团决裂了。我要是想抓圣女，不会花功夫把你救醒。',
              },
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '鑫迪，别这样……其实，我早就察觉到了。',
                note: '呼应第三章「被污染的神殿」后尤希娅已察觉凯恩身份的既有设定。',
              },
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '不管凯恩过去属于哪里，是他一次次救了我，现在也救了你啊。',
              },
              {
                kind: 'dialogue',
                speaker: '鑫迪',
                text: '……',
              },
              {
                kind: 'dialogue',
                speaker: '鑫迪',
                text: '圣女既然相信你，我现在就不追问了。&N但是要是你敢伤害圣女，我绝不会放过你的！',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '帝国追兵快到了。能站起来就准备出发。',
              },
              {
                kind: 'narration',
                text: '你向鑫迪坦白了自己的出身。短暂的对峙后，他选择暂且相信圣女的判断。',
              },
            ],
          },
          {
            label: '继续自称贝勒塞的骑士',
            effects: [],
            flagTag: 'cindy-lied',
            impactSummary:
              '维持原版假身份说辞，眼下免去对峙；续篇第一章 #S12 获救醒来后，得知真相的鑫迪会拒绝和凯恩交谈，直到读完哥哥精灵队长的亲笔信才肯开口。',
            blocks: [
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '凯恩。身份你应该知道了，贝勒塞的骑士。',
              },
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '……',
                note: '尤希娅早已察觉真相，但此时没有当面戳穿。',
              },
              {
                kind: 'dialogue',
                speaker: '鑫迪',
                text: '原来如此啊……先前多有冒犯，不过现在我们的目标一致。',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '帝国的追兵很快就会赶到。准备好就出发。',
              },
              {
                kind: 'dialogue',
                speaker: '鑫迪',
                text: '好，那我们做好$R准备$B后，就在这里集合吧。',
              },
              {
                kind: 'narration',
                text: '你继续隐瞒了黑暗教团的身份。鑫迪信以为真，一旁的尤希娅没有戳破。',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'hook-6',
    originalOrder: 247,
    originalTitle: '寻找被忘却的某物',
    originalGroup: '寻找真理之行',
    chapterHint: '第七章 · 循环之路',
    map: '循环之路',
    cast: ['凯恩', '尤希娅'],
    insertContext:
      '接在 #247「寻找被忘却的某物」走出古代精灵神殿试炼、凯恩在循环之路醒来并与尤希娅重逢处。两人确认尤希娅体内的魔力虫已经消失（后文揭晓由退役骑士亚尔文耗尽残魂替她拔除），因凯恩责怪她不该冒死动用神圣力救自己，尤希娅鼓起勇气表露心意。原版强行让凯恩拒绝告白；此处改为两难抉择。',
    designIntent:
      '全篇感情线的分水岭。原版强行让凯恩说出「现在的我还无法接受」，虽然克制，却剥夺了玩家回应尤希娅的机会。改为选择后，凯恩依然不会说甜言蜜语，但玩家可以让他在不懂何为「喜欢」的前提下给出极简冷硬的承诺「但我不会丢下你」，记「人心 +1」；也可沿用原版回避，令后续重逢带着不同的温度与距离。',
    callbackSummary:
      '回响续篇第二章 #S31（帝国首都广场救回尤希娅、雷顿药剂解除约哈洛秘术后，她醒来对凯恩说的第一句话截然不同）与第四章 #S61（破枷终战前夜两人独处时的对白与约定）。',
    callbackQuestOrders: [31, 61],
    blocks: [
      {
        kind: 'direction',
        text: '循环之路。梦境结束，凯恩睁开眼睛，看到尤希娅安然守在身旁，她体内的魔力虫已经消失。',
      },
      {
        kind: 'dialogue',
        speaker: '凯恩',
        text: '你明知道用神圣力会惊动魔力虫，为什么还要对多巴洛克动手？',
      },
      {
        kind: 'dialogue',
        speaker: '尤希娅',
        text: '当时凯恩你那么危险……我怎么可能眼睁睁看着你死啊？',
      },
      {
        kind: 'dialogue',
        speaker: '凯恩',
        text: '我是为了救你才一路走到这里的。要是你死了，我做的一切还有什么用？',
      },
      {
        kind: 'dialogue',
        speaker: '尤希娅',
        text: '对凯恩来说……我只是一个要护送的人而已吗？',
      },
      {
        kind: 'dialogue',
        speaker: '凯恩',
        text: '……',
      },
      {
        kind: 'dialogue',
        speaker: '尤希娅',
        text: '我喜欢你，凯恩。',
      },
      {
        kind: 'dialogue',
        speaker: '尤希娅',
        text: '不知道从什么时候开始的……等我明白过来，已经无法回头了。就算你是黑暗教团的人，也无所谓。',
        note: '若前期 #167 已向鑫迪当面坦白身份，则此处覆盖跳过原版凯恩惊问「你知道我是黑暗教团的人了？」的过渡句，直接衔接告白抉择。',
      },
      {
        kind: 'choice',
        prompt: '面对尤希娅的告白，凯恩如何回应？',
        options: [
          {
            label: '我不知道什么叫喜欢，但我不会丢下你',
            effects: [
              {
                axis: 'humanity',
                delta: 1,
                note: '不再逃避自身感情，向尤希娅许下不会丢下她的承诺',
              },
            ],
            flagTag: 'confession-accepted',
            impactSummary:
              '凯恩以极简直白的方式接住这份心意；续篇第二章 #S31 首都重逢解除秘术后，尤希娅的第一句话会直接呼应这句承诺，第四章 #S61 终战前夜独处对白亦更笃定。',
            blocks: [
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '我不知道什么叫喜欢……',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '可是，我不会丢下你的。',
              },
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '凯恩……',
              },
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '嗯……能听你这么说，就已经够了啊。',
              },
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '我们一起去$R瑟林湖$B吧。$S鑫迪$B还在等我们呢。',
              },
              {
                kind: 'narration',
                text: '你没有推开尤希娅的心意，并许下了不会丢下她的承诺。',
              },
            ],
          },
          {
            label: '现在的我，还无法接受你的心意',
            effects: [],
            flagTag: 'confession-declined',
            impactSummary:
              '维持原版克制回避走向；续篇第二章 #S31 首都广场重逢时，尤希娅的第一句话会带着试探与迟疑，第四章 #S61 终战前夜对白也更显隐忍。',
            blocks: [
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '可是……我真的没想过这些事。',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '我不知道喜欢一个人的感觉是怎样的。&P我只是觉得，圣女这样的人不该死在那些人手里……',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '现在的我，还无法接受你的心意。对不起。',
              },
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '……我知道了。我本来也没期待你接受我，&P只是……想让你知道我心里怎么想而已。',
              },
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '没关系的，别放在心上啊。我们去$R瑟林湖$B吧，$S鑫迪$B还在等着呢。',
              },
              {
                kind: 'narration',
                text: '你回避了尤希娅的告白。两人在沉默中重新动身前往瑟林湖。',
              },
            ],
          },
        ],
      },
      {
        kind: 'direction',
        text: '动身前，尤希娅在脚边拾起梦中退役骑士赠予的「破旧的剑把」。凯恩收好剑把，与尤希娅一同走出循环之路，衔接前往瑟林湖的主线。',
      },
    ],
  },
  {
    id: 'hook-7',
    originalOrder: 248,
    originalTitle: '最具威胁的对手',
    originalGroup: '寻找真理之行',
    chapterHint: '第七章 · 最后的试炼之屋',
    map: '最后的试炼之屋',
    cast: ['凯恩', '自身镜像', '巨大的黑暗力量堆'],
    insertContext:
      '接在 #248「最具威胁的对手」最后的试炼之屋二阶段开战前（在游玩顺序上紧接于 #247 梦境苏醒之前）：击败人形自身镜像后，镜像化为「巨大的黑暗力量堆」，嘲讽凯恩这才是藏在他身体里的真正怪物。原版凯恩固定以「否认」赢下试炼；此处改造成决定全篇主题与结局分流的三选一灵魂抉择。',
    designIntent:
      '全篇主题核心落点。原版凯恩靠「否认自己是怪物」过关，但在续篇的光暗轮回真相下，「否认」只能让他走得通却走不远——若不先接纳体内的黑暗，第四章就无法与尤希娅共同握住同时承接光与暗的重铸断剑。唯有在此亲口承认并接纳自身黑暗，才拿到真结局「海滩之约」的硬资格；选择否认维持原版走向；向黑暗低头则直接记「暗 +2」，打开暗线结局「最后的王」的高速通道。',
    callbackSummary:
      '回响续篇第四章 #S69、#S70 及全部四结局分流：承认自身黑暗是真结局「海滩之约」的硬条件之一；否认则失去真结局资格，在主线全通时落向苦甜结局「无名守望」；向黑暗低头收归己用则大幅推高暗轴，直指暗线结局「最后的王」。',
    callbackQuestOrders: [69, 70],
    blocks: [
      {
        kind: 'direction',
        text: '最后的试炼之屋。人形自身镜像溃散，浓郁的黑暗聚成「巨大的黑暗力量堆」挡在房间中央。',
      },
      {
        kind: 'dialogue',
        speaker: '巨大的黑暗力量堆',
        text: '哈哈哈，吓了一跳吗？这才是你的真正面目，藏在你身体里的怪物！',
      },
      {
        kind: 'dialogue',
        speaker: '巨大的黑暗力量堆',
        text: '你杀了那么多人，双手早就洗不干净了。现在还想守着什么人？你能打败你自己吗？',
      },
      {
        kind: 'dialogue',
        speaker: '凯恩',
        text: '……',
      },
      {
        kind: 'choice',
        prompt: '直面体内化形的黑暗，凯恩如何回答？',
        note: '全篇核心分水岭：无论选择哪一项，随后均进入与「巨大的黑暗力量堆」的二阶段战斗，保证试炼完整；差别体现在隐藏标记、命运轴与终局资格。',
        options: [
          {
            label: '你不是我，我绝不会变成怪物',
            effects: [],
            flagTag: 'mirror-denied',
            impactSummary:
              '保持原版否认走向，无法解锁真结局「海滩之约」；续篇主线全通但未触发暗线或遗憾结局时，将走向苦甜结局「无名守望」，由凯恩替下退役骑士永守循环之路。',
            blocks: [
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '不可能。',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '我确实杀过很多人。但是……我绝不是像你这样的怪物！',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '你不是我，我也绝不会变成怪物。',
              },
              {
                kind: 'dialogue',
                speaker: '巨大的黑暗力量堆',
                text: '嘴硬的家伙，那就用你的命来证明吧！',
              },
              {
                kind: 'narration',
                text: '你否认了眼前的黑暗。试炼之屋的决战随即开始。',
              },
            ],
          },
          {
            label: '我不否认你是我的东西，可我还是要守住我想守的人',
            effects: [
              {
                axis: 'humanity',
                delta: 1,
                note: '正面承认并接纳自身黑暗，解锁真结局「海滩之约」硬条件之一',
              },
            ],
            flagTag: 'mirror-accepted',
            impactSummary:
              '解锁真结局「海滩之约」的硬条件之一；续篇第四章 #S69、#S70 中凯恩得以承受光暗合一之力，与尤希娅共同握住重铸断剑斩断命运枷锁。',
            blocks: [
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '你说得没错。',
              },
              {
                kind: 'dialogue',
                speaker: '巨大的黑暗力量堆',
                text: '什么？',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '杀过的人是我杀的，这股黑暗也在我身上。我不否认你是我的东西。',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '可我还是要守住我想守的人。挡路的话，连你一起打碎。',
              },
              {
                kind: 'dialogue',
                speaker: '巨大的黑暗力量堆',
                text: '好大的口气。那就看看你扛不扛得住真正的自己！',
              },
              {
                kind: 'narration',
                text: '你没有否认体内的黑暗，仍选择守住自己想守的人。试炼之屋的决战随即开始。',
              },
            ],
          },
          {
            label: '既然本来就是我的东西，那就归我用',
            effects: [
              {
                axis: 'darkness',
                delta: 2,
                note: '向体内黑暗神之力低头并收归己用，开启暗线结局高速通道',
              },
            ],
            flagTag: 'mirror-submitted',
            impactSummary:
              '大幅推高暗轴（暗 +2），无法解锁真结局；续篇第四章 #S69、#S70 中与凯萨尔站到同一边并迈向暗线结局「最后的王」的高速通道就此敞开。',
            blocks: [
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '既然本来就是我的东西，就别在这里装模作样。',
              },
              {
                kind: 'dialogue',
                speaker: '巨大的黑暗力量堆',
                text: '怎么，终于肯认命了吗？',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '滚回来，归我用。',
              },
              {
                kind: 'dialogue',
                speaker: '巨大的黑暗力量堆',
                text: '哈哈哈哈！好，很好！那你就亲手把我吞下去吧！',
              },
              {
                kind: 'narration',
                text: '你不再抗拒体内的黑暗，选择将这股力量收归己用。试炼之屋的决战随即开始。',
              },
            ],
          },
        ],
      },
      {
        kind: 'direction',
        text: '进入与「巨大的黑暗力量堆」的二阶段首领战。战胜后自身镜像消散，前方现出通往真实之路的光亮，衔接 #247 循环之路重逢剧情。',
      },
    ],
  },
];
