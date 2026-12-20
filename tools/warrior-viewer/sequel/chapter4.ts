import type { SequelQuest } from './types.ts';

export const CHAPTER4_QUESTS: readonly SequelQuest[] = [
  {
    id: 'seq-59',
    order: 59,
    chapter: 'ch4',
    actTitle: '第一幕 · 集结',
    title: '黑云压城',
    kind: 'main',
    gameplayType: '主线汇合 · 遭遇战',
    acceptCondition: '第三章终幕交付后自动接取',
    goals: [
      '突破哈怒恩丛林1外围的混沌怪物阻截',
      '前往临时汇合点，与卡娜、鑫迪、雷顿会合',
    ],
    maps: ['哈怒恩丛林1'],
    delivery: '在哈怒恩丛林1临时营地与鑫迪对话',
    description:
      '约哈洛已在帝国首都启动混沌之心。你与尤希娅赶回首都外围的哈怒恩丛林1，突破被混沌气息惊动的怪物，与先期抵达的同伴汇合。',
    summary:
      '第四章开篇。凯恩与尤希娅抵达被暗沉天色与混沌结界封锁的帝国首都外围，击退外溢魔物后与卡娜、鑫迪、雷顿汇合，确认首都现状与破障方案。',
    callbacks: [
      '第三章终幕（约哈洛在帝国首都启动混沌之心）',
      '第二章「雷顿的赎罪」（炼金破障药剂）',
      '第三章「重铸誓约古剑」（确认仪式媒介状态）',
    ],
    assetChecks: [
      '哈怒恩丛林1需叠加暗沉天色与低饱和混沌滤镜，呈现首都被封锁的压迫感',
      '确认卡娜、鑫迪、雷顿在哈怒恩丛林1临时营地的站位摆放',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '沉暗的首都外围',
        map: '哈怒恩丛林1',
        cast: ['凯恩', '尤希娅'],
        trigger: '自冰海赶回哈怒恩丛林1入口后自动触发',
        blocks: [
          {
            kind: 'screen',
            text: '数日疾行后，帝国首都的轮廓出现在视野尽头。',
          },
          {
            kind: 'direction',
            text: '镜头切入哈怒恩丛林1。天色沉暗，北方首都方向隐约可见暗紫色结界光柱。凯恩与尤希娅停步。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '好冷。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '整个首都都被那股力量罩住了。和被污染的神殿一样……但比那时重得多。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '约哈洛已经动手了。',
          },
          {
            kind: 'direction',
            text: '前方出现数只受混沌侵蚀的魔物，朝两人逼近。',
          },
          {
            kind: 'narration',
            text: '受混沌气息驱使的怪物拦住了去路。',
          },
          {
            kind: 'direction',
            text: '锁区遭遇战开始。',
            note: '按风格指南，遭遇战前旁白已提示敌人出现，凯恩不再补战前废话。',
          },
        ],
      },
      {
        phase: 'complete',
        title: '临时营地汇合',
        map: '哈怒恩丛林1',
        cast: ['凯恩', '尤希娅', '卡娜', '鑫迪', '雷顿'],
        trigger: '击退外围魔物并抵达营地后触发',
        blocks: [
          {
            kind: 'direction',
            text: '凯恩与尤希娅进入临时营地。鑫迪立刻迎上前，卡娜与雷顿随后靠拢。',
          },
          {
            kind: 'dialogue',
            speaker: '鑫迪',
            text: '圣女，您没事吧？',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '我没事，鑫迪。城里现在怎么样了？',
          },
          {
            kind: 'dialogue',
            speaker: '卡娜',
            text: '乱透了。两天前贝勒塞礼堂那边冲起一道黑光，外城门就被结界封死了。',
          },
          {
            kind: 'dialogue',
            speaker: '卡娜',
            text: '帝国守军逃的逃、倒的倒，剩下的……全成了听约哈洛使唤的怪物。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '结界能破开吗？',
          },
          {
            kind: 'dialogue',
            speaker: '雷顿',
            text: '能撕开一道口子，但撑不了太久。',
          },
          {
            kind: 'dialogue',
            speaker: '雷顿',
            text: '我在上次的解药配方里加了净化石粉末，必须靠近外城门当场泼上去才有用。',
          },
          {
            kind: 'dialogue',
            speaker: '雷顿',
            text: '对了，在矮人部落重铸的那把誓约古剑，还带在身上吧？',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '在。',
          },
          {
            kind: 'dialogue',
            speaker: '雷顿',
            text: '那就好。我的药只能破外门，礼堂里面那玩意，还得靠它。',
          },
          {
            kind: 'dialogue',
            speaker: '鑫迪',
            text: '其实王城政变后那会儿，我早就分头给钢之兽人、雪之精灵还有艾伦尼残部送了信，约好在哈怒恩丛林汇合。',
            note: '明确交代数周前即已发信约期，避免黑光起后两天内各路远方盟友一夜瞬移赶到的时间穿帮。',
          },
          {
            kind: 'dialogue',
            speaker: '鑫迪',
            text: '算算日子，愿意赴约的人今晚就该陆陆续续到了。总攻定在明天拂晓，我们先去看看外围防线。',
          },
        ],
      },
    ],
  },
  {
    id: 'seq-60',
    order: 60,
    chapter: 'ch4',
    actTitle: '第一幕 · 集结',
    title: '欠下的人，还清的债',
    kind: 'main',
    gameplayType: '多分支动态助阵 · 终战前集结',
    acceptCondition: '「黑云压城」交付后自动接取',
    goals: [
      '巡视哈怒恩丛林1东侧与西侧外围防线，迎候各路盟友',
      '返回营地中央与鑫迪确认拂晓总攻部署',
    ],
    maps: ['哈怒恩丛林1'],
    delivery: '在营地中央与鑫迪对话确认总攻阵型',
    description:
      '总攻前夜，外围防线陆续传来动静。巡视哈怒恩丛林1营地两侧，清点这一路走来赶来赴约的盟友。',
    summary:
      '全篇最大的多分支集中兑现回。沃尔达克、红帽盗贼团头领、艾伦尼俘虏先遣队、艾丽恩与精灵队长、贝思金与拉宾斯兄弟五路盟友按前期与续篇选择动态到场；若情义严重不足，空荡的营地直接埋下遗憾结局危机。',
    callbacks: [
      '可选大支线「骨之兽人的王」与原版沃尔达克「赴汤蹈火」誓言',
      '前期「刺杀盗贼团首领」（放过红帽盗贼团头领）',
      '第一章「营地里的俘虏」（全救艾伦尼俘虏）',
      '第一章「母亲的药箱」「森林的守墓人」（艾丽恩重唤「哥哥」、精灵队长与鑫迪兄弟照面）',
      '第二章「首都小巷的逃兵」（送贝思金回家，拉宾斯兄弟重逢）',
    ],
    assetChecks: [
      '需按 5 项分支标记分别控制沃尔达克及钢之兽人、红帽盗贼团头领、艾伦尼士兵、艾丽恩与精灵队长、贝思金与拉宾斯兄弟的动态摆放',
      '确认沃尔达克与钢之兽人战士复用原版部落模型，红帽盗贼团头领复用盗贼团首领模型',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '东侧防线 · 誓言与后路',
        map: '哈怒恩丛林1',
        cast: ['凯恩', '尤希娅', '卡娜', '沃尔达克', '红帽盗贼团头领'],
        trigger: '走向哈怒恩丛林1东侧防线时触发',
        blocks: [
          {
            kind: 'branch',
            condition: '已完成可选大支线「骨之兽人的王」',
            blocks: [
              {
                kind: 'direction',
                text: '沉重脚步声自东侧林道传来。沃尔达克率领数名钢之兽人精锐走入营地。',
              },
              {
                kind: 'dialogue',
                speaker: '沃尔达克',
                text: '哦！看来我们没有来晚啊，我亲爱的朋友们！',
              },
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '沃尔达克？你们怎么会到这里来！',
              },
              {
                kind: 'dialogue',
                speaker: '沃尔达克',
                text: '我说过的话，钢之兽人从不食言。有需要我的地方，赴汤蹈火也会来。',
              },
              {
                kind: 'dialogue',
                speaker: '沃尔达克',
                text: '骨之兽人那边的威胁已经解决了。&P明天一早，外城门最难攻破的那道门，就交给我们钢之兽人来打开吧。',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '多谢。',
                note: '凯恩极少道谢，此处对兑现誓言的沃尔达克简短致意，克制而有分量。',
              },
            ],
            otherwise: [
              {
                kind: 'direction',
                text: '东侧林道一片寂静，只有几名疲惫的侦察兵在守望。',
              },
              {
                kind: 'dialogue',
                speaker: '卡娜',
                text: '兽人部落那边没回信。听说骨之兽人最近闹得凶，他们恐怕自顾不暇。',
              },
            ],
          },
          {
            kind: 'branch',
            condition: '前期「刺杀盗贼团首领」选择放过红帽盗贼团头领',
            blocks: [
              {
                kind: 'direction',
                text: '红帽盗贼团头领带着两名手下推着木箱从林边小路走出。',
              },
              {
                kind: 'dialogue',
                speaker: '红帽盗贼团头领',
                text: '别紧张，不是来抢劫的。',
              },
              {
                kind: 'dialogue',
                speaker: '红帽盗贼团头领',
                text: '审问院往城里送补给的几条暗道，我带兄弟们全给断了。箱子里是沿路截下来的伤药和干粮，拿去分了吧。',
              },
              {
                kind: 'dialogue',
                speaker: '卡娜',
                text: '盗贼团也来打帝国首都？',
              },
              {
                kind: 'dialogue',
                speaker: '红帽盗贼团头领',
                text: '我们之间早就各不相欠了啊！&P只是约哈洛把商路全都封死了，害得兄弟们没法活命，我们这才顺手断了他的补给线。',
                note: '尊重原版狱中援救后「各不相欠」的口径，以嘴硬姿态护短赴战。',
              },
            ],
            otherwise: [
              {
                kind: 'dialogue',
                speaker: '卡娜',
                text: '首都外围的走私暗道没人帮我们盯着，明早攻城时得提防敌人绕后。',
              },
            ],
          },
        ],
      },
      {
        phase: 'during',
        title: '西侧防线 · 归来之人',
        map: '哈怒恩丛林1',
        cast: ['凯恩', '尤希娅', '鑫迪', '卡娜', '雷顿', '艾丽恩', '精灵队长', '艾伦尼士兵队长', '贝思金', '拉宾斯'],
        trigger: '走向哈怒恩丛林1西侧防线与后勤营帐时触发',
        blocks: [
          {
            kind: 'branch',
            condition: '第一章「营地里的俘虏」选择全救俘虏',
            blocks: [
              {
                kind: 'direction',
                text: '一队穿着修补过的艾伦尼轻甲的士兵列队走来，为首的士兵向凯恩与卡娜敬礼。',
              },
              {
                kind: 'dialogue',
                speaker: '艾伦尼士兵队长',
                text: '卡娜长官，还有那天夜里把牢门砸开的那位……我们回来了。',
              },
              {
                kind: 'dialogue',
                speaker: '卡娜',
                text: '你们不是回边境休整了吗？',
              },
              {
                kind: 'dialogue',
                speaker: '艾伦尼士兵队长',
                text: '活下来的弟兄都不想欠黑暗教团一条命。明早侧翼归我们守，谁也别想从背后偷袭你们。',
              },
              {
                kind: 'dialogue',
                speaker: '卡娜',
                text: '好。别白白把命丢在这里。',
              },
            ],
            otherwise: [
              {
                kind: 'dialogue',
                speaker: '卡娜',
                text: '前线营地那批俘虏没能救出来，艾伦尼这边能调动的只剩我带来这几个人了。',
              },
            ],
          },
          {
            kind: 'branch',
            condition: '情义值达到助阵门槛（情义 ≥ 3）',
            blocks: [
              {
                kind: 'direction',
                text: '北侧小道传来脚步声。精灵队长率数名雪之精灵守卫赶到，艾丽恩紧随其后跑进营地。',
              },
              {
                kind: 'dialogue',
                speaker: '艾丽恩',
                text: '哥哥！',
                note: '与第一章定稿呼应：艾丽恩重新自然唤凯恩「哥哥」，情感弧线完整闭环。',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '艾丽恩，部落那边怎么样了？',
              },
              {
                kind: 'dialogue',
                speaker: '艾丽恩',
                text: '入口已经藏好了。长老说，这一次不能只躲在雪山里。',
              },
              {
                kind: 'dialogue',
                speaker: '艾丽恩',
                text: '我带了妈妈的药箱，还有她留下的守护石。我不会拖后腿的。',
                note: '延续第一章沉默隐忍的成长弧光，提前交代母亲留下的守护石，自然衔接 #S65 挡击。',
              },
              {
                kind: 'direction',
                text: '精灵队长走到鑫迪面前，兄弟二人沉默对视片刻。',
              },
              {
                kind: 'dialogue',
                speaker: '精灵队长',
                text: '信收到了？',
              },
              {
                kind: 'dialogue',
                speaker: '鑫迪',
                text: '收到了，哥。',
              },
              {
                kind: 'dialogue',
                speaker: '精灵队长',
                text: '外围防线交给我。你去护好你想护的人。',
              },
            ],
            otherwise: [
              {
                kind: 'direction',
                text: '鑫迪望向北方雪山方向，久久没有等到动静。',
              },
              {
                kind: 'dialogue',
                speaker: '鑫迪',
                text: '部落那边没有消息。也好，至少他们还安全。',
              },
            ],
          },
          {
            kind: 'branch',
            condition: '第二章选择送贝思金回家',
            blocks: [
              {
                kind: 'direction',
                text: '营地后方木箱旁，贝思金正和弟弟拉宾斯整理着从首饰护具杂铺带来的备件，帮战士们修补皮甲与护具饰扣。',
              },
              {
                kind: 'dialogue',
                speaker: '贝思金',
                text: '我当过一次逃兵，这辈子不想再跑第二次了。',
              },
              {
                kind: 'dialogue',
                speaker: '拉宾斯',
                text: '大哥现在手艺稳得很，铺子里的首饰扣和护具配件全搬来了。前线冲锋我们帮不上忙，至少能替你们把护具修结实。',
              },
              {
                kind: 'narration',
                text: '在拉宾斯兄弟的照料下，众人的护具已修整完毕。',
              },
            ],
            otherwise: [
              {
                kind: 'dialogue',
                speaker: '雷顿',
                text: '后勤人手太少，护具坏了只能先凑合着用了。',
              },
            ],
          },
        ],
      },
      {
        phase: 'complete',
        title: '战前清点',
        map: '哈怒恩丛林1',
        cast: ['凯恩', '尤希娅', '鑫迪', '卡娜', '雷顿'],
        trigger: '返回营地中央与鑫迪对话',
        blocks: [
          {
            kind: 'branch',
            condition: '到场盟友充足（情义值高于存续底线，情义 ≥ 3）',
            blocks: [
              {
                kind: 'dialogue',
                speaker: '鑫迪',
                text: '大家都赶来了啊……凯恩，当初刚认识你的时候，我可真没想到会有这么一天呢。',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '$G（……真没想到，会有这么多人赶来啊。）$B&P……我只是做了该做的事罢了。',
              },
              {
                kind: 'dialogue',
                speaker: '卡娜',
                text: '行啦，都商量好了！明天一早大家兵分两路攻城门，外围交给他们拖住，我们四个直接杀进$R贝勒塞礼堂$B去！',
              },
              {
                kind: 'dialogue',
                speaker: '鑫迪',
                text: '今夜先歇一会儿吧。天一亮，就再也没机会停下来了。',
              },
            ],
            otherwise: [
              {
                kind: 'direction',
                text: '营地四周异常安静，只有零星几堆火把亮着。',
              },
              {
                kind: 'dialogue',
                speaker: '卡娜',
                text: '就我们这些人，要硬撞一座被混沌封死的王城。',
              },
              {
                kind: 'dialogue',
                speaker: '鑫迪',
                text: '没有退路了。哪怕只剩我们几个，明早也必须冲进去。',
              },
              {
                kind: 'narration',
                text: '人手严重不足，明日的攻城战将格外凶险。',
                note: '明确向玩家传递低情义落入遗憾结局的危机信号，但不直接暴露数值。',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'seq-61',
    order: 61,
    chapter: 'ch4',
    actTitle: '第一幕 · 集结',
    title: '夜话',
    kind: 'main',
    gameplayType: '静场独处 · 情绪收束',
    acceptCondition: '「欠下的人，还清的债」交付后自动接取',
    goals: ['在总攻前夜与营地北侧的尤希娅对话'],
    maps: ['哈怒恩丛林1'],
    delivery: '结束夜话，迎来拂晓',
    description:
      '营地逐渐安静下来，总攻定在拂晓。尤希娅独自站在哈怒恩丛林1北侧望向帝国首都方向，过去陪她待一会儿。',
    summary:
      '终战前夜凯恩与尤希娅的静场独处。尤希娅重提海滩附近那个村子；根据「人心」高低，凯恩给出「打完就去」或「活下来再说」两种截然不同的回应。',
    callbacks: [
      '原版终局「海滩」（尤希娅幼年记忆里的海边村子）',
      '前期「寻找被忘却的某物」（回应尤希娅告白）',
      '第三章「重铸誓约古剑」',
    ],
    assetChecks: [
      '营地北侧独立静场镜头，仅保留凯恩与尤希娅二人站位',
      '夜话结束后切黑幕转场至拂晓色调',
    ],
    scenes: [
      {
        phase: 'complete',
        title: '拂晓之前',
        map: '哈怒恩丛林1',
        cast: ['凯恩', '尤希娅'],
        trigger: '靠近营地北侧的尤希娅对话',
        blocks: [
          {
            kind: 'direction',
            text: '尤希娅面朝北方站立。凯恩走到她身旁停下。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '睡不着吗？',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '嗯。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '我也是。一闭上眼，就想起瑟林湖那天，还有我们在海滩停过的那个下午。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '后来鑫迪告诉我，我小时候住的那个海边村子，早就没人了。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '但我还是会想……等这件事彻底结束以后，海边的风应该还和以前一样吧。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '凯恩，如果明天之后我们都还在，可以再去一次那个海滩吗？不用再躲着谁，也不用再当圣女和暗杀者。',
          },
          {
            kind: 'branch',
            condition: '「人心」达到高门槛（人心 ≥ 5）',
            blocks: [
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '打完就去。',
                note: '高人心核心差分：极短四字，不煽情，却比长篇承诺更贴合凯恩人设。',
              },
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '真的？',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '我答应过你的事，什么时候食言过啊？',
              },
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '嗯。那我可记住了。',
              },
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '明天不管礼堂里等着我们的是什么，那把誓约古剑，我会和你一起握住。',
              },
            ],
            otherwise: [
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '活下来再说。',
                note: '低人心核心差分：凯恩仍不敢或拒绝许诺未来，为苦甜/暗线埋下情感落差。',
              },
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '……',
              },
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '也是呢。先活下来才行。',
              },
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '哪怕你现在还不敢答应，明天我也不会放开你的。',
              },
            ],
          },
          {
            kind: 'screen',
            text: '夜色褪去，拂晓将至。',
          },
        ],
      },
    ],
  },
  {
    id: 'seq-62',
    order: 62,
    chapter: 'ch4',
    actTitle: '第一幕 · 集结',
    title: '破城',
    kind: 'main',
    gameplayType: '多路强攻 · 破阵遭遇战',
    acceptCondition: '「夜话」交付后自动接取',
    goals: [
      '随主力兵分两路强攻帝国首都外门',
      '护送雷顿破除城门上的混沌结界',
      '击溃镇守城门的混沌构装体，突入帝国首都',
    ],
    maps: ['哈怒恩丛林1', '帝国首都'],
    delivery: '突破帝国首都外门防线，进入王城内街',
    description:
      '拂晓已至，总攻打响。各路盟友在城门外牵制敌军，你与同伴直攻被混沌改造的帝国首都外门，护送雷顿撕开突破口。',
    summary:
      '全军兵分两路强攻帝国首都外门。外围盟友按集结情况替凯恩与尤希娅分担火力，雷顿以炼金药剂瓦解外门结界，众人击碎混沌构装体杀入城内。',
    callbacks: ['第四章「欠下的人，还清的债」（盟友参战表现直接落地）'],
    assetChecks: [
      '帝国首都外门需叠加暗紫色混沌结界与破除特效',
      '配置「混沌构装体」与「受侵蚀的审问院士兵」战斗波次',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '拂晓强攻',
        map: '帝国首都',
        cast: ['凯恩', '尤希娅', '卡娜', '鑫迪', '雷顿'],
        trigger: '从哈怒恩丛林1北口突进帝国首都外门时触发',
        blocks: [
          {
            kind: 'direction',
            text: '帝国首都外门前，暗紫色结界封死城口，成排受侵蚀的审问院士兵与高大的混沌构装体立于阵前。',
          },
          {
            kind: 'dialogue',
            speaker: '卡娜',
            text: '外门就这一道口子！雷顿，跟在我身后！',
          },
          {
            kind: 'dialogue',
            speaker: '雷顿',
            text: '我知道了！只要能让我靠近城门把药泼上去，结界应该就能破开啊！',
          },
          {
            kind: 'branch',
            condition: '沃尔达克、红帽盗贼团头领或艾伦尼先遣队至少一路在场',
            blocks: [
              {
                kind: 'direction',
                text: '外围盟友从左右两侧同时杀出，拖住城头与侧翼的敌军火力。',
              },
              {
                kind: 'dialogue',
                speaker: '鑫迪',
                text: '两侧的敌人有大家帮我们挡着！我们也一口气从正面冲进去吧！',
              },
            ],
            otherwise: [
              {
                kind: 'direction',
                text: '城门两侧同时涌出伏兵，正面压力骤增。',
              },
              {
                kind: 'dialogue',
                speaker: '卡娜',
                text: '没人帮我们挡侧面……硬冲过去！别停步！',
              },
            ],
          },
          {
            kind: 'narration',
            text: '混沌构装体挡住了城门突破口。',
          },
          {
            kind: 'direction',
            text: '锁区战斗开始。目标：击溃混沌构装体并掩护雷顿靠近城门。',
          },
        ],
      },
      {
        phase: 'complete',
        title: '结界碎裂',
        map: '帝国首都',
        cast: ['凯恩', '尤希娅', '卡娜', '鑫迪', '雷顿'],
        trigger: '击溃外门敌军后触发',
        blocks: [
          {
            kind: 'direction',
            text: '雷顿冲至门柱旁泼出炼金破障剂，镜头轻微震动，暗紫色结界闪烁数下后碎裂消散。',
          },
          {
            kind: 'narration',
            text: '封锁帝国首都外门的混沌结界已破除。',
          },
          {
            kind: 'dialogue',
            speaker: '雷顿',
            text: '结界破开了！&P剩下的药剂还得守着，我就留在外门替大家照应退路吧。城里就拜托你们了！',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '贝勒塞礼堂就在广场后面……约哈洛还在里面。',
          },
          {
            kind: 'dialogue',
            speaker: '鑫迪',
            text: '外门撑不了多久，我们立刻进城！',
          },
        ],
      },
    ],
  },
  {
    id: 'seq-63',
    order: 63,
    chapter: 'ch4',
    actTitle: '第二幕 · 最后的王',
    title: '燃烧的王城',
    kind: 'main',
    gameplayType: '连续遭遇战 · 城区推进',
    acceptCondition: '「破城」交付后自动接取',
    goals: [
      '突破帝国首都广场上的审问院精锐防线',
      '沿神圣骑士团大道杀向贝勒塞教团礼堂入口',
    ],
    maps: ['帝国首都广场', '神圣骑士团'],
    delivery: '抵达神圣骑士团大道尽头的礼堂入口',
    description:
      '帝国首都已被混沌之力彻底吞没。突破帝国首都广场与神圣骑士团大道的重重阻截，杀向贝勒塞教团礼堂。',
    summary:
      '凯恩、尤希娅、卡娜与鑫迪强闯帝国首都广场与神圣骑士团大道，迎战被混沌同化的审问院精锐与构装体。若情义不足缺少外围牵制，卡娜将在街巷阻击中先负重伤，直接埋下遗憾结局伏笔。',
    callbacks: [
      '第二章「册封仪式」（重返帝国首都广场）',
      '第二章「卓拉德之死」（途经神圣骑士团总部）',
      '遗憾结局「滞停之冬」（情义不足时卡娜防线崩溃伏笔）',
    ],
    assetChecks: [
      '帝国首都广场与神圣骑士团地图叠加暗沉火光滤镜',
      '核对卡娜负伤单膝跪地姿态',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '沦陷的广场',
        map: '帝国首都广场',
        cast: ['凯恩', '尤希娅', '卡娜', '鑫迪', '受侵蚀的审问官'],
        trigger: '踏入帝国首都广场触发',
        blocks: [
          {
            kind: 'direction',
            text: '帝国首都广场空无平民，地面被暗色魔力浸染，数名被混沌同化的审问院精锐列阵挡路。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '这里……上次站满人的广场，全变样了。',
          },
          {
            kind: 'dialogue',
            speaker: '受侵蚀的审问官',
            text: '新王登基之际，异端不得踏近礼堂半步！',
          },
          {
            kind: 'narration',
            text: '被混沌同化的审问院精锐围了上来。',
          },
          {
            kind: 'direction',
            text: '锁区遭遇战开始。卡娜与鑫迪交替掩护，协助主角打通广场防线。',
          },
        ],
      },
      {
        phase: 'during',
        title: '骑士团大道',
        map: '神圣骑士团',
        cast: ['凯恩', '尤希娅', '卡娜', '鑫迪', '艾丽恩'],
        trigger: '穿过广场进入神圣骑士团大道时触发',
        blocks: [
          {
            kind: 'direction',
            text: '众人经过神圣骑士团总部前。凯恩脚步停顿了一瞬。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '……卓拉德。',
            note: '仅此一词，回收第二章卓拉德断后战死之处，绝不展开抒情独白。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '他护着我们走到了今天。我们不会白走这一趟的。',
          },
          {
            kind: 'branch',
            condition: '情义值足够（情义 ≥ 3），外围盟友接管大道防线',
            blocks: [
              {
                kind: 'direction',
                text: '外围盟友自广场方向压上，迅速接管神圣骑士团大道两侧防线。精灵队长领着雪之精灵守卫压住侧翼，艾丽恩随后援队赶了上来。',
              },
              {
                kind: 'dialogue',
                speaker: '卡娜',
                text: '太好了，外面的同伴把大道接过去了！&N我留在这里帮他们守住后路，免得这帮家伙偷袭。&P鑫迪，你带着艾丽恩一起跟紧凯恩，先赶到$R礼堂$B大门外面去吧！',
              },
              {
                kind: 'dialogue',
                speaker: '鑫迪',
                text: '明白！艾丽恩，跟紧我，别离礼堂大门太远。',
              },
              {
                kind: 'dialogue',
                speaker: '艾丽恩',
                text: '嗯，我跟得上。',
                note: '明确交代鑫迪携艾丽恩推进至礼堂外廊，彻底消除 #S65 两人凭空瞬移进礼堂的穿帮。',
              },
            ],
            otherwise: [
              {
                kind: 'direction',
                text: '两侧小巷同时涌出大量受侵蚀的骑士，瞬间截断后路。卡娜冲回侧翼格挡，被混沌光束击中肩膀踉跄跪地。',
              },
              {
                kind: 'dialogue',
                speaker: '卡娜',
                text: '唔……！外面没人拦住他们！',
              },
              {
                kind: 'dialogue',
                speaker: '鑫迪',
                text: '卡娜！你的伤……！',
              },
              {
                kind: 'dialogue',
                speaker: '卡娜',
                text: '别管我！我还能站起来！凯恩，带圣女先冲进礼堂，我和鑫迪甩开这批人就跟进去！',
              },
              {
                kind: 'narration',
                text: '卡娜强撑重伤与鑫迪在大道边战边退，掩护你先一步冲向礼堂入口。',
                note: '直接衔接 #S65 卡娜拼死挡伤与遗憾结局战死的铺垫。',
              },
            ],
          },
          {
            kind: 'direction',
            text: '突破大道尽头的混沌构装体阻截。',
          },
        ],
      },
      {
        phase: 'complete',
        title: '破开的礼堂大门',
        map: '神圣骑士团',
        cast: ['凯恩', '尤希娅'],
        trigger: '抵达贝勒塞教团礼堂入口时触发',
        blocks: [
          {
            kind: 'direction',
            text: '贝勒塞教团礼堂厚重的大门已从外侧被强行震裂，门内透出刺眼的黑红魔光。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '门已经被打破了……有人比我们先进去了！',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '这股黑暗气息……是他。',
          },
        ],
      },
    ],
  },
  {
    id: 'seq-64',
    order: 64,
    chapter: 'ch4',
    actTitle: '第二幕 · 最后的王',
    title: '先行一步的兄长',
    kind: 'main',
    gameplayType: '推进探索 · 陷阱真相',
    acceptCondition: '「燃烧的王城」交付后自动接取',
    goals: [
      '穿过贝勒塞教团走廊，突破阻路的暗阵守卫',
      '踏入贝勒塞教团礼堂正殿，查明凯萨尔与约哈洛的现状',
    ],
    maps: ['贝勒塞教团走廊', '贝勒塞教团礼堂'],
    delivery: '进入贝勒塞教团礼堂正殿，直面约哈洛',
    description:
      '凯萨尔比你们更早强攻进了贝勒塞教团礼堂。穿过走廊残破的防线，赶往正殿阻止约哈洛的血祭。',
    summary:
      '凯恩与尤希娅杀入礼堂正殿，发现企图先一步夺取或摧毁混沌之心的凯萨尔与费罗赛普妮，反中约哈洛专为黑暗次元容器布下的禁忌血祭阵；约哈洛当场启动混沌之心，强行抽走凯萨尔半数黑暗力量。',
    callbacks: [
      '世界真相「约哈洛与混沌之心」',
      '原版「古代之被隐藏的力量」（审问院代代秘传的禁忌秘术）',
      '第三章终幕（兄弟以血亲身份正面摊牌）',
    ],
    assetChecks: [
      '贝勒塞教团礼堂复用「贝勒塞教团的教会」地图，正殿地面叠加暗红色禁忌血祭阵与混沌之心祭坛贴图',
      '需凯萨尔受缚阵中姿态与费罗赛普妮受伤倒地姿态',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '被撕开的走廊',
        map: '贝勒塞教团走廊',
        cast: ['凯恩', '尤希娅'],
        trigger: '进入贝勒塞教团走廊触发',
        blocks: [
          {
            kind: 'direction',
            text: '走廊两侧倒着数名审问院守卫，前方残存的混沌守卫迎面扑来。',
          },
          {
            kind: 'narration',
            text: '礼堂走廊内仍有暗阵守卫阻拦。',
          },
          {
            kind: 'direction',
            text: '突破走廊守卫，径直冲向正殿。',
          },
        ],
      },
      {
        phase: 'complete',
        title: '禁忌血祭阵',
        map: '贝勒塞教团礼堂',
        cast: ['凯恩', '尤希娅', '约哈洛', '凯萨尔', '费罗赛普妮'],
        trigger: '踏入贝勒塞教团礼堂正殿时触发',
        blocks: [
          {
            kind: 'direction',
            text: '正殿中央亮起巨大的暗红法阵。凯萨尔被数道暗光锁链束缚在阵眼之中，费罗赛普妮负伤倒在阵外。约哈洛立于祭坛之上，身前悬浮着剧烈搏动的混沌之心。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '凯萨尔！',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '凯恩……别踏进红阵里！这是冲着黑暗次元做的陷阱！',
          },
          {
            kind: 'dialogue',
            speaker: '凯萨尔',
            text: '啧……本想抢先毁掉这东西，没想到贝勒塞的家伙们还藏着这种阴险的阵法啊。',
          },
          {
            kind: 'dialogue',
            speaker: '约哈洛',
            text: '终于来了啊。黑暗教团仅存的另一具容器，还有我们的光之圣女。',
          },
          {
            kind: 'dialogue',
            speaker: '约哈洛',
            text: '你们不会真以为，审问院研究了三百年黑暗神的力量，会连怎么困住一个试验体都不知道吧？',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '约哈洛……你杀害教皇、毁掉整座首都，到底想做什么！',
          },
          {
            kind: 'dialogue',
            speaker: '约哈洛',
            text: '做什么？让两百年前那个可笑的轮回，改由人来执掌。',
          },
          {
            kind: 'dialogue',
            speaker: '约哈洛',
            text: '先王留下的$R混沌之心$B、黑暗神的力量，再加上圣女的神圣力……&P只要凑齐这三样，艾诺迪亚就不再受光神和暗神的摆布，而是要按我的意志来运转了啊。',
          },
          {
            kind: 'direction',
            text: '约哈洛抬手催动法阵，镜头震动。大股漆黑魔力从凯萨尔体内被硬生生抽出，涌入混沌之心与约哈洛身躯。',
          },
          {
            kind: 'dialogue',
            speaker: '凯萨尔',
            text: '呃啊啊……！',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '凯萨尔！！',
          },
          {
            kind: 'dialogue',
            speaker: '约哈洛',
            text: '先拿走你一半就足够了。至于剩下的……等我把你弟弟和圣女全都收下，再慢慢享用。',
          },
        ],
      },
    ],
  },
  {
    id: 'seq-65',
    order: 65,
    chapter: 'ch4',
    actTitle: '第二幕 · 最后的王',
    title: '混沌之王',
    kind: 'main',
    gameplayType: '首领决战（阶段一）· 生死分支',
    acceptCondition: '「先行一步的兄长」交付后自动接取',
    goals: [
      '迎战融合混沌之心的约哈洛（第一阶段）',
      '击碎血祭阵节点，救出受困的凯萨尔',
    ],
    maps: ['贝勒塞教团礼堂'],
    delivery: '击破约哈洛第一阶段并摧毁血祭阵',
    description:
      '约哈洛强行抽走了凯萨尔半数黑暗力量，与混沌之心融为一体。在礼堂正殿迎战自称「最后的王」的约哈洛，打碎困住凯萨尔的血祭阵。',
    summary:
      '礼堂大殿首领战第一阶段。危急关头触发关键分支：情义足够且艾丽恩已随鑫迪推进至外廊时，艾丽恩挺身以母亲留下的守护石替凯恩挡下致命混沌冲击；否则由负伤赶来的卡娜以血肉之躯硬挡并身负致命重伤。',
    callbacks: [
      '原版「被污染的神殿」变异修道院院长预言（「最后的王」）',
      '第一章「母亲的药箱」（艾丽恩成长弧光兑现）',
      '第一章「沙暴」（卡娜恩怨收束与遗憾结局生死伏笔）',
    ],
    assetChecks: [
      '需约哈洛「混沌之王」第一阶段首领模型与致命混沌冲击特效',
      '需艾丽恩举起守护石展开强光护盾特效与卡娜挺身挡伤倒地演出',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '伪王降临',
        map: '贝勒塞教团礼堂',
        cast: ['凯恩', '尤希娅', '约哈洛', '凯萨尔', '费罗赛普妮'],
        trigger: '自动衔接「先行一步的兄长」交付后开战',
        blocks: [
          {
            kind: 'direction',
            text: '暗紫与惨白交织的混沌光环在约哈洛周身炸开，整座礼堂剧烈震动。',
          },
          {
            kind: 'dialogue',
            speaker: '约哈洛',
            text: '连多巴洛克都没把你们拦在门外啊……看来那帮废物果然靠不住呢。',
          },
          {
            kind: 'dialogue',
            speaker: '约哈洛',
            text: '不过这样也好，倒免得我再派人去找两位了。&P既然自己送上门来，就把剩下的神圣力和黑暗力量都留在这里吧。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '你只是在把神殿里的灾祸放大到整片大陆！',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '先破法阵。',
          },
          {
            kind: 'direction',
            text: '锁区首领战开始：混沌之王 · 约哈洛（第一阶段）。',
          },
        ],
      },
      {
        phase: 'during',
        title: '致命一击与挡在身前的人',
        map: '贝勒塞教团礼堂',
        cast: ['凯恩', '尤希娅', '约哈洛', '艾丽恩', '卡娜', '鑫迪', '费罗赛普妮'],
        trigger: '约哈洛第一阶段生命降至半数以下时触发强制演出',
        blocks: [
          {
            kind: 'direction',
            text: '约哈洛将混沌之心高举，一道漆黑光柱逼退尤希娅，随即蓄力向来不及闪避的凯恩轰出致命混沌冲击。',
          },
          {
            kind: 'dialogue',
            speaker: '约哈洛',
            text: '真是麻烦啊……看来得先把你这个碍事的容器解决掉才行。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '凯恩！小心……！',
          },
          {
            kind: 'branch',
            condition: '情义值足够（情义 ≥ 3），艾丽恩已随鑫迪推进至礼堂外廊',
            blocks: [
              {
                kind: 'direction',
                text: '守在外廊的艾丽恩自殿门疾冲而入，挡在凯恩身前。她举起母亲留下的守护石，雪白色强光屏障骤然展开，硬生生顶住漆黑混沌冲击。',
              },
              {
                kind: 'dialogue',
                speaker: '艾丽恩',
                text: '别碰哥哥！',
              },
              {
                kind: 'direction',
                text: '守护石剧烈震颤后碎裂，强光与黑光同时消散，艾丽恩脱力单膝跪地。凯恩伸手稳住她，紧随其后的鑫迪迅速将艾丽恩护到柱后。',
              },
              {
                kind: 'dialogue',
                speaker: '艾丽恩',
                text: '……妈妈留下的守护石，没白带出来。',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '退后。剩下交给我。',
              },
              {
                kind: 'dialogue',
                speaker: '约哈洛',
                text: '真是碍事啊……连雪之精灵的小鬼也跑来妨碍我的计划吗？',
              },
            ],
            otherwise: [
              {
                kind: 'direction',
                text: '殿门外冲进一道染伤的红发身影。卡娜拼尽全力扑到凯恩身前，生生替他扛下了整道混沌冲击，被震飞重重撞在石柱上。',
              },
              {
                kind: 'dialogue',
                speaker: '卡娜',
                text: '呃啊……！',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '卡娜！',
              },
              {
                kind: 'direction',
                text: '鑫迪冲入殿中扶住几乎失去力气的卡娜，她的伤势已重到无法再战。',
              },
              {
                kind: 'dialogue',
                speaker: '卡娜',
                text: '咳……别发呆……把圣女……带出去……',
              },
              {
                kind: 'dialogue',
                speaker: '鑫迪',
                text: '卡娜撑住！凯恩，别让她白白挡这一击！',
              },
              {
                kind: 'narration',
                text: '卡娜为你挡下致命一击，身负重伤倒下。',
                note: '若整体情义跌破生死底线，卡娜将在遗憾结局线中因伤势过重与孤军无援而战死。',
              },
            ],
          },
          {
            kind: 'direction',
            text: '趁约哈洛攻势出现空隙，费罗赛普妮扑向法阵外缘，击碎了第一处血祭节点。战斗继续。',
          },
        ],
      },
      {
        phase: 'complete',
        title: '断阵失控',
        map: '贝勒塞教团礼堂',
        cast: ['凯恩', '尤希娅', '约哈洛', '凯萨尔', '费罗赛普妮'],
        trigger: '击溃约哈洛第一阶段后触发',
        blocks: [
          {
            kind: 'direction',
            text: '剩余血祭节点尽数崩碎，束缚凯萨尔的暗光锁链应声断开。凯萨尔半跪落地，周身残余黑暗剧烈不稳。',
          },
          {
            kind: 'dialogue',
            speaker: '约哈洛',
            text: '什么……法阵怎么会断？！&N不好……这股力量压不住了……！',
          },
          {
            kind: 'direction',
            text: '祭坛上空的混沌之心出现刺目裂纹，狂暴的混沌魔力倒灌进约哈洛体内。',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '他压不住混沌之心了！那东西在反过来吞掉他！',
          },
        ],
      },
    ],
  },
  {
    id: 'seq-66',
    order: 66,
    chapter: 'ch4',
    actTitle: '第二幕 · 最后的王',
    title: '王座崩塌',
    kind: 'main',
    gameplayType: '首领决战（阶段二）· 反派伏诛',
    acceptCondition: '「混沌之王」交付后自动接取',
    goals: ['击败彻底失控暴走的约哈洛（第二阶段）'],
    maps: ['贝勒塞教团礼堂'],
    delivery: '彻底终结约哈洛',
    description:
      '血祭阵碎裂后，混沌之心在约哈洛体内彻底失控。在他拖着整座礼堂与首都一同毁灭之前，彻底终结这名伪王。',
    summary:
      '礼堂首领战第二阶段。击败彻底失控的约哈洛，约哈洛必死且绝不洗白；但他临死前狂笑宣告混沌之心已经撕开了通往黑暗空间的裂口，大殿随之崩塌。',
    callbacks: [
      '角色命运账本（约哈洛最终反派，必死、不洗白）',
      '原版「终局与片尾演出」（通往黑暗空间的通道再度裂开）',
    ],
    assetChecks: [
      '需约哈洛失控暴走形态（第二阶段）首领形象与败亡消散特效',
      '礼堂后方需激活「黑暗空间裂隙」巨型场景特效与镜头剧烈震动',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '失控的混沌',
        map: '贝勒塞教团礼堂',
        cast: ['凯恩', '尤希娅', '约哈洛', '凯萨尔', '鑫迪'],
        trigger: '自动承接「混沌之王」交付',
        blocks: [
          {
            kind: 'direction',
            text: '约哈洛身形扭曲膨胀，暗紫色魔光四散冲击大殿立柱。',
          },
          {
            kind: 'dialogue',
            speaker: '约哈洛',
            text: '不可能！我筹划了这么多年，绝不能败在这里……！&P就算拼上性命，我也要掌控这股力量……全都给我消失吧！！',
          },
          {
            kind: 'direction',
            text: '锁区首领战开始：失控的混沌之王 · 约哈洛（第二阶段）。',
          },
        ],
      },
      {
        phase: 'complete',
        title: '伪王之死',
        map: '贝勒塞教团礼堂',
        cast: ['凯恩', '尤希娅', '约哈洛', '凯萨尔', '费罗赛普妮'],
        trigger: '击败第二阶段约哈洛后触发',
        blocks: [
          {
            kind: 'direction',
            text: '约哈洛轰然倒在祭坛前，失控的混沌光芒正从内部将他寸寸瓦解。',
          },
          {
            kind: 'dialogue',
            speaker: '约哈洛',
            text: '咳咳……呵呵……杀了我又怎么样呢……',
          },
          {
            kind: 'dialogue',
            speaker: '约哈洛',
            text: '你们以为……一切结束了吗……',
          },
          {
            kind: 'dialogue',
            speaker: '约哈洛',
            text: '混沌之心已经把通往$R黑暗空间$B的门彻底撕开了……&P就算我死了，你们谁也逃不掉的……呵呵……',
          },
          {
            kind: 'direction',
            text: '约哈洛彻底化作暗灰消散。大殿猛烈震动，祭坛后方裂开一道巨大的漆黑空间裂隙。',
            note: '约哈洛彻底死亡，不给任何洗白或悔悟台词。',
          },
          {
            kind: 'narration',
            text: '约哈洛已伏诛，但黑暗空间的裂隙在礼堂深处猛然张开。',
          },
        ],
      },
    ],
  },
  {
    id: 'seq-67',
    order: 67,
    chapter: 'ch4',
    actTitle: '第三幕 · 兄弟与枷锁',
    title: '坠落的兄长',
    kind: 'main',
    gameplayType: '终极三岔抉择 · 命运分流核心',
    acceptCondition: '「王座崩塌」交付后自动接取',
    goals: ['面对被黑暗神反噬的凯萨尔，做出最终抉择'],
    maps: ['贝勒塞教团礼堂'],
    delivery: '完成抉择后踏入黑暗空间裂隙',
    description:
      '大殿濒临崩塌，黑暗空间裂隙大开。被抽走大半力量的凯萨尔遭到体内残余黑暗神反噬，正被拖向裂隙深处。决定你最后要站在哪一边。',
    summary:
      '全篇最重的终极三岔抉择。悬于裂隙边缘的凯萨尔命悬一线，玩家在「向哥哥伸出手」「任他坠落，先护住尤希娅」「站到哥哥一边，彻底夺取这股力量」间做出不可逆抉择，直接定调结局分流。',
    callbacks: [
      '第三章「幼年记忆」（冰海之村实验室兄弟相依为命与逃亡往事）',
      '原版「终局与片尾演出」（凯萨尔在黑暗空间首次相认）',
    ],
    assetChecks: [
      '选项 C 须校验「暗」轴达到高门槛（暗 ≥ 6），不受低情义限制（第一优先级直通暗线结局「最后的王」）',
      '需裂隙边缘费罗赛普妮拉拽凯萨尔的专用演出站位与黑光反噬特效',
    ],
    scenes: [
      {
        phase: 'complete',
        title: '裂隙边缘的抉择',
        map: '贝勒塞教团礼堂',
        cast: ['凯恩', '尤希娅', '凯萨尔', '费罗赛普妮', '鑫迪'],
        trigger: '紧接「王座崩塌」裂隙张开后触发',
        blocks: [
          {
            kind: 'direction',
            text: '裂隙爆发强烈吸力。凯萨尔体内残余的黑暗神力量突然反噬，漆黑雾气缠绕全身，将他一步步拖向裂隙边缘。费罗赛普妮死命抓住他的手臂却几乎被一同拖下。',
          },
          {
            kind: 'dialogue',
            speaker: '凯萨尔',
            text: '呃……放手，费罗赛普妮！我压不住它了！',
          },
          {
            kind: 'dialogue',
            speaker: '费罗赛普妮',
            text: '我才不放！等了两百年才走到今天，你休想丢下我一个人！',
          },
          {
            kind: 'direction',
            text: '凯萨尔撑着最后的清醒抬头看向凯恩。另一侧，裂隙的引力同样扯得尤希娅站立不稳。',
          },
          {
            kind: 'dialogue',
            speaker: '凯萨尔',
            text: '凯恩……还记得冰海下面吗？当年我逃出去的时候，没能拉住你啊。',
          },
          {
            kind: 'dialogue',
            speaker: '凯萨尔',
            text: '这世上从头到尾，谁也没打算放过我们兄弟俩。',
          },
          {
            kind: 'dialogue',
            speaker: '尤希娅',
            text: '凯恩……！',
          },
          {
            kind: 'choice',
            prompt: '裂隙正在吞噬凯萨尔，礼堂即将崩塌。你要怎么做？',
            note: '判定优先级：暗 ≥ 6 且选选项 C 直接锁定第一优先级暗线结局「最后的王」，不受低情义限制；未走暗线且情义 ≤ 2 时，后续 #S70 战局将被无主混沌黑潮冲垮，落入第二优先级遗憾结局「滞停之冬」。',
            options: [
              {
                label: '向哥哥伸出手',
                effects: [
                  { axis: 'humanity', delta: 1, note: '放下被利用的旧怨，伸手拉住唯一的血亲' },
                  { axis: 'bond', delta: 1, note: '与凯萨尔及费罗赛普妮达成最后互信' },
                ],
                flagTag: 'ch4-reach-for-kesar',
                impactSummary:
                  '稳住凯萨尔神智并一同踏入黑暗空间；保留真结局「海滩之约」达成资格（需同时满足前期镜像承认黑暗、人心 ≥ 5 且情义 ≥ 3；否则按优先级落入滞停之冬或苦甜结局）。',
                blocks: [
                  {
                    kind: 'direction',
                    text: '凯恩毫不犹豫冲到裂隙边缘，一把扣住凯萨尔的手腕。',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '凯萨尔',
                    text: '凯恩？！',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '凯恩',
                    text: '抓紧。',
                  },
                  {
                    kind: 'direction',
                    text: '尤希娅稳住脚步冲到凯恩身侧，展开柔和的圣光护住凯萨尔周身，压住反噬的狂躁暗潮。',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '尤希娅',
                    text: '我帮你稳住这股力量！凯恩，一起拉他上来！',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '费罗赛普妮',
                    text: '圣女……你竟然……',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '凯萨尔',
                    text: '哼……你这家伙，还是跟小时候一样固执啊。',
                  },
                  {
                    kind: 'direction',
                    text: '众人合力将凯萨尔拉离边缘。黑暗裂隙深处传出低沉轰鸣，将凯恩、尤希娅与凯萨尔一行吸入通道。',
                  },
                ],
              },
              {
                label: '任他坠落，先护住尤希娅',
                effects: [
                  { axis: 'darkness', delta: 1, note: '割舍兄长，以冷酷取舍优先保住圣女' },
                ],
                flagTag: 'ch4-let-kesar-fall',
                impactSummary:
                  '凯萨尔坠入裂隙被黑暗神彻底吞噬，关闭真结局资格；若情义 ≥ 3 则锁定苦甜结局「无名守望」，否则落入遗憾结局「滞停之冬」。',
                blocks: [
                  {
                    kind: 'direction',
                    text: '凯恩转身将踉跄的尤希娅拉到自己身后。另一侧，漆黑反噬猛然爆发，震开了费罗赛普妮的双手。',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '费罗赛普妮',
                    text: '不要……！凯萨尔！！',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '凯萨尔',
                    text: '果然啊。最后还是只有我自己。',
                  },
                  {
                    kind: 'direction',
                    text: '凯萨尔坠入漆黑裂隙，黑暗神狂怒而得意的回声自裂隙深处震荡而出。',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '尤希娅',
                    text: '凯恩……那股力量正在吞噬他！如果不进去阻止，黑暗神会借他的身体出来！',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '凯恩',
                    text: '进去。',
                  },
                  {
                    kind: 'direction',
                    text: '凯恩与尤希娅迎着暗流踏入裂隙。',
                  },
                ],
              },
              {
                label: '站到哥哥一边，彻底夺取这股力量',
                effects: [
                  { axis: 'darkness', delta: 3, note: '彻底拥抱黑暗血脉与复仇，与光之阵营决裂' },
                ],
                flagTag: 'ch4-side-with-kesar',
                unlockConditionKey: 'darkness-at-least-3',
                impactSummary:
                  '第一优先级直接锁定暗线结局「最后的王」（需暗 ≥ 6，不受低情义限制）；与凯萨尔联手反噬黑暗神与混沌残力，与尤希娅、鑫迪彻底决裂。',
                blocks: [
                  {
                    kind: 'direction',
                    text: '凯恩没有看向尤希娅，径直走到裂隙边缘，彻底放开体内压抑已久的黑暗气息，与凯萨尔周身的暗流轰然共鸣。',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '凯恩',
                    text: '你说得对。这世上从头到尾，没人给过我们活路。',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '凯萨尔',
                    text: '凯恩……？呵呵，说得好。这才是我的弟弟啊。',
                  },
                  {
                    kind: 'direction',
                    text: '双生容器的黑暗共鸣瞬间反压裂隙吸力。凯萨尔挣脱反噬站直身躯，费罗赛普妮立刻退到他身旁。',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '尤希娅',
                    text: '凯恩……你在做什么？！停下来！',
                  },
                  {
                    kind: 'direction',
                    text: '鑫迪立刻冲上前横在尤希娅身前。',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '鑫迪',
                    text: '圣女殿下快退后！他已经不是我们认识的凯恩了！',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '凯萨尔',
                    text: '走吧，去$R黑暗空间$B把剩下的力量全都收回来。&P至于拦路的人……一个也不用留了。',
                  },
                  {
                    kind: 'direction',
                    text: '凯恩与凯萨尔并肩步入裂隙。鑫迪护着尤希娅咬牙追了进去。',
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
    id: 'seq-68',
    order: 68,
    chapter: 'ch4',
    actTitle: '第三幕 · 兄弟与枷锁',
    title: '裂隙深处',
    kind: 'main',
    gameplayType: '异界探索 · 宿命回廊',
    acceptCondition: '「坠落的兄长」交付后自动接取',
    goals: [
      '穿越再度敞开的黑暗空间通道',
      '击败拦路的黑暗投影，抵达黑暗空间尽头',
    ],
    maps: ['黑暗空间'],
    delivery: '抵达黑暗空间深处，直面巨大的黑暗力量堆',
    description:
      '昔日终局曾来过的黑暗空间通道再度敞开。穿过吞噬光线的黑暗长廊，直面宿命轮回的源头。',
    summary:
      '重返原版终局的「黑暗空间」。穿过被黑暗投影盘踞的次元通道，巨大的黑暗力量堆（黑暗神残影）再度凝聚成形，嘲讽凯恩不过是历代循环的又一具容器。',
    callbacks: [
      '原版「终局与片尾演出」（重返黑暗空间与巨大的黑暗力量堆）',
      '世界真相「光暗轮回，就是命运的枷锁」',
    ],
    assetChecks: [
      '复用原版「黑暗空间」地图与「巨大的黑暗力量堆」模型',
      '依 #S67 分流配置同行的凯萨尔/尤希娅队伍外观',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '重返黑暗空间',
        map: '黑暗空间',
        cast: ['凯恩', '尤希娅', '凯萨尔', '费罗赛普妮'],
        trigger: '踏入黑暗空间入口时触发',
        blocks: [
          {
            kind: 'direction',
            text: '四周陷入无边暗影，脚下仅余延伸向虚空尽头的黑暗通道。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '又是这里。',
          },
          {
            kind: 'branch',
            condition: '在「坠落的兄长」选择「站到哥哥一边」',
            blocks: [
              {
                kind: 'dialogue',
                speaker: '凯萨尔',
                text: '这地方本来就只属于我们俩。&P走吧，把黑暗神剩下的力量也彻底收回来吧。',
              },
            ],
            otherwise: [
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '这就是你上次昏迷时来过的地方……我的光在这里变弱了，但不会熄灭。',
              },
              {
                kind: 'branch',
                condition: '在「坠落的兄长」选择「向哥哥伸出手」',
                blocks: [
                  {
                    kind: 'dialogue',
                    speaker: '凯萨尔',
                    text: '真讽刺。我从没想过有一天会和光之圣女一起走这条路。',
                  },
                ],
              },
            ],
          },
          {
            kind: 'narration',
            text: '通道前方出现了黑暗次元的投影。',
          },
          {
            kind: 'direction',
            text: '遭遇战开始。突破黑暗投影，前往黑暗空间尽头。',
          },
        ],
      },
      {
        phase: 'complete',
        title: '黑暗神残影',
        map: '黑暗空间',
        cast: ['凯恩', '巨大的黑暗力量堆'],
        trigger: '抵达黑暗空间尽头时触发',
        blocks: [
          {
            kind: 'direction',
            text: '通道尽头，巨大的黑暗力量堆骤然凝聚成形，低沉的威压席卷整片空间。',
          },
          {
            kind: 'dialogue',
            speaker: '巨大的黑暗力量堆',
            text: '黑暗的种子……你们终究还是回到了这里。',
          },
          {
            kind: 'dialogue',
            speaker: '巨大的黑暗力量堆',
            text: '两百年前那个号称英雄王的容器也是如此。挣扎、反抗、以为封印就能换来安宁……最后不过是把下一具容器送到我眼前。',
          },
          {
            kind: 'dialogue',
            speaker: '巨大的黑暗力量堆',
            text: '光也好，暗也好，都逃不出这场两百年一次的轮回。你们谁也走不出去。',
          },
        ],
      },
    ],
  },
  {
    id: 'seq-69',
    order: 69,
    chapter: 'ch4',
    actTitle: '第三幕 · 兄弟与枷锁',
    title: '光与暗的尽头',
    kind: 'main',
    gameplayType: '终战前奏 · 双魂见证',
    acceptCondition: '「裂隙深处」交付后自动接取',
    goals: ['在黑暗神残影前聆听英雄王亚尔文与艾丽尼娅的见证'],
    maps: ['黑暗空间'],
    delivery: '以你的最终答案回应两百年的光暗轮回，开启最终决战',
    description:
      '终极对决前夕，两道跨越两百年的残魂在黑暗空间现身。退役骑士亚尔文与艾丽尼娅并肩而立，见证这一代黑暗之子与光之化身给出的答案。',
    summary:
      '两百年前的英雄王亚尔文与光之圣女艾丽尼娅首次在黑暗空间同框现身。依既定优先级（暗线 → 滞停之冬 → 真结局 → 苦甜结局）分别触发截然不同的见证对白。',
    callbacks: [
      '原版「难得的平稳」（退役骑士：当初我领悟到自己的命运可是花了很长时间）',
      '原版「最具威胁的对手」（镜像承认黑暗）',
      '第三章「重返记忆之门」「重铸誓约古剑」',
      '原版「神殿的书房」染血日志伏笔',
    ],
    assetChecks: [
      '需退役骑士（英雄王亚尔文）与艾丽尼娅残魂半透明光效同屏演出',
      '需按优先级严格校验：1) 暗 ≥ 6 且站边凯萨尔；2) 未走暗线且情义 ≤ 2；3) 三项可变真结局硬条件（镜像承认黑暗 + 向哥哥伸手 + 人心 ≥ 5，搭配主线已铸誓约古剑）；4) 其余进入苦甜线',
    ],
    scenes: [
      {
        phase: 'complete',
        title: '跨越两百年的见证',
        map: '黑暗空间',
        cast: ['凯恩', '尤希娅', '亚尔文', '艾丽尼娅', '凯萨尔'],
        trigger: '黑暗神残影现身后自动触发',
        blocks: [
          {
            kind: 'direction',
            text: '两道柔和的微光在虚空中分开暗潮。退役骑士亚尔文与艾丽尼娅的残魂并肩现身。',
          },
          {
            kind: 'dialogue',
            speaker: '亚尔文',
            text: '好久不见，艾丽尼娅。',
          },
          {
            kind: 'dialogue',
            speaker: '艾丽尼娅',
            text: '已经过去两百年了呢，亚尔文。&P我们终于又能站在同一个地方了啊。',
          },
          {
            kind: 'dialogue',
            speaker: '凯恩',
            text: '恩人……您怎么会在这里？',
            note: '沿用原版凯恩对救命恩人退役骑士的「您」。',
          },
          {
            kind: 'dialogue',
            speaker: '亚尔文',
            text: '呵呵，来看看你最后选了哪条路啊。',
          },
          {
            kind: 'branch',
            condition: '第一优先级：暗 ≥ 6 且在「坠落的兄长」选择「站到哥哥一边」',
            blocks: [
              {
                kind: 'dialogue',
                speaker: '艾丽尼娅',
                text: '凯恩……你终究还是选了这条路啊。&P把憎恨全都还给这个世界，真的不会痛苦吗……',
              },
              {
                kind: 'dialogue',
                speaker: '亚尔文',
                text: '两百年前，我也差一点变成这样呢。&P把那个剑把交给你的时候，我还以为你会比我走得更远啊……',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '……您的救命之恩，我一直记着。&P但是……我不想像您那样，一个人被关在$R循环之路$B里。&P既然已经走到这一步了……我要按自己的办法活下去。',
              },
              {
                kind: 'dialogue',
                speaker: '亚尔文',
                text: '哎……原来你心里已经下定决心了啊。&P真是可惜呢，凯恩……',
              },
              {
                kind: 'direction',
                text: '亚尔文与艾丽尼娅的残魂黯然退隐。后方，鑫迪护着尤希娅追至通道尽头，拦在兄弟二人面前。',
                note: '鑫迪仅在暗线追击护圣女时进入黑暗空间，其余路线留在礼堂防线外。',
              },
            ],
            otherwise: [
              {
                kind: 'branch',
                condition: '第二优先级：未走暗线且情义严重不足（情义 ≤ 2，落入遗憾结局「滞停之冬」）',
                blocks: [
                  {
                    kind: 'direction',
                    text: '黑暗空间剧烈震动，礼堂方向由约哈洛死后爆裂的无主混沌黑潮倒灌进裂隙，空间通道开始崩塌。',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '艾丽尼娅',
                    text: '不好了……外面已经撑不住了呢。&P没有人帮忙拖住的话，礼堂里的黑暗很快就会把整座王城都吞没的啊……',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '亚尔文',
                    text: '艾丽尼娅，你打算做什么？',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '艾丽尼娅',
                    text: '现在……已经来不及终结这场轮回了呢。&P只能由我用最后剩下的力量，先把这片大陆的时间停下来吧。',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '亚尔文',
                    text: '可是那样的话，你会彻底消失的啊！',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '艾丽尼娅',
                    text: '没关系的哦……总要给后来的人留一点时间呢。&P凯恩，一定要护好尤希娅，撑到寒冬降下来吧。',
                  },
                ],
                otherwise: [
                  {
                    kind: 'branch',
                    condition:
                      '第三优先级：同时满足三项可变真结局硬条件（镜像承认黑暗 + 向哥哥伸手 + 人心 ≥ 5，搭配主线已重铸誓约古剑）',
                    blocks: [
                      {
                        kind: 'direction',
                        text: '凯恩随身携带的誓约古剑泛起微光，与尤希娅周身的圣光安静呼应。',
                      },
                      {
                        kind: 'dialogue',
                        speaker: '亚尔文',
                        text: '呵呵，你真的把它重铸好了啊……&P而且，你也没有逃避自己体内的黑暗呢。',
                      },
                      {
                        kind: 'dialogue',
                        speaker: '艾丽尼娅',
                        text: '当年我和亚尔文只敢选择封印呢……&P因为我们都太害怕伤害到彼此了啊。',
                      },
                      {
                        kind: 'dialogue',
                        speaker: '尤希娅',
                        text: '我……我不会害怕凯恩体内的黑暗的。&P因为凯恩也没有把我推开啊……所以我想一直陪在他身边。',
                      },
                      {
                        kind: 'dialogue',
                        speaker: '亚尔文',
                        text: '呵呵，当初我领悟到自己的命运可是花了很长时间啊。&P看来你真的比我快，也比我勇敢多了呢。',
                      },
                      {
                        kind: 'dialogue',
                        speaker: '亚尔文',
                        text: '握住那把誓约古剑，把延续了两百年的轮回，从根上斩断吧。',
                      },
                      {
                        kind: 'dialogue',
                        speaker: '凯萨尔',
                        text: '两百年前的亡灵废话还真多。不过想掀翻黑暗神的话，算我一个。',
                      },
                    ],
                    otherwise: [
                      {
                        kind: 'dialogue',
                        speaker: '亚尔文',
                        text: '可惜啊……还是差了最后一步呢。',
                      },
                      {
                        kind: 'dialogue',
                        speaker: '艾丽尼娅',
                        text: '只靠封印的话，光与暗迟早还是会再轮回一次的哦……',
                      },
                      {
                        kind: 'dialogue',
                        speaker: '艾丽尼娅',
                        text: '现在你还能救下她……可是这份宿命，还是没能停下来呢。',
                      },
                      {
                        kind: 'dialogue',
                        speaker: '凯恩',
                        text: '救下她就够了。',
                      },
                      {
                        kind: 'dialogue',
                        speaker: '亚尔文',
                        text: '和我两百年前说的话，一模一样啊。',
                      },
                    ],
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
    id: 'seq-70',
    order: 70,
    chapter: 'ch4',
    actTitle: '第三幕 · 兄弟与枷锁',
    title: '破晓之抉',
    kind: 'main',
    gameplayType: '最终决战 · 四结局分流',
    acceptCondition: '「光与暗的尽头」交付后自动接取',
    goals: [
      '在最终决战中贯彻你所选择的道路',
      '击败宿命之敌，步入对应最终结局',
    ],
    maps: ['黑暗空间', '贝勒塞教团礼堂'],
    delivery: '终战落幕后自动进入四条结局之一',
    description:
      '一切伏笔、牵绊与抉择都已汇聚于此刻。迎向属于你的最终一战，为艾诺迪亚与所有同伴写下句点。',
    summary:
      '第四章最终战与四结局正式分流口。按既定优先级分别触发四场风格迥异的终战：暗线结局「与鑫迪、尤希娅的决裂战」、遗憾结局「孤身死守无主混沌黑潮」、真结局「兄弟与圣女合击黑暗神残影」、苦甜结局「含恨手刃暗噬凯萨尔」。',
    callbacks: [
      '全篇 7 处前期命运插桩与续篇四章抉择总清算',
      '衔接四条完整结局演出与全员配角后日谈卡片',
    ],
    assetChecks: [
      '终局分流判定优先级（单周目轴上限：人心 9 / 情义 10 / 暗 12）：1) 暗 ≥ 6 且 #S67 选站边凯萨尔 → 暗线结局「最后的王」；2) 未走暗线且情义 ≤ 2 → 遗憾结局「滞停之冬」；3) 镜像承认黑暗 + 向哥哥伸手 + 人心 ≥ 5（搭配主线已铸誓约古剑）→ 真结局「海滩之约」；4) 其余主线通关 → 苦甜结局「无名守望」',
      '需四条分流各自的终战首领配置：决裂战鑫迪（暗线）、无主混沌之心与失控黑潮（遗憾线）、黑暗神残影完全体（真结局）、暗噬凯萨尔（苦甜结局）',
    ],
    scenes: [
      {
        phase: 'accept',
        title: '四路终战',
        map: '黑暗空间',
        cast: ['凯恩', '尤希娅', '凯萨尔', '鑫迪', '巨大的黑暗力量堆', '暗噬的凯萨尔'],
        trigger: '自动衔接「光与暗的尽头」交付后按当前分流进入对应终战',
        blocks: [
          {
            kind: 'branch',
            condition: '第一优先级分流：暗线结局「最后的王」（暗 ≥ 6 且站边凯萨尔，不受低情义限制）',
            blocks: [
              {
                kind: 'direction',
                text: '黑暗空间内，鑫迪挡在尤希娅身前，直面黑暗之力暴涨的凯恩与凯萨尔。',
              },
              {
                kind: 'dialogue',
                speaker: '鑫迪',
                text: '十二年前，我没能守住那个海边村子。从那天起我发过誓，绝不再让任何人把她从我眼前夺走！',
              },
              {
                kind: 'dialogue',
                speaker: '尤希娅',
                text: '凯恩，不要这样！鑫迪会死的！',
              },
              {
                kind: 'dialogue',
                speaker: '凯萨尔',
                text: '别心软，弟弟。先把这个碍事的护卫解决掉吧。',
              },
              {
                kind: 'dialogue',
                speaker: '凯恩',
                text: '让开，鑫迪。',
              },
              {
                kind: 'dialogue',
                speaker: '鑫迪',
                text: '要过去，就从我尸体上踏过去！',
              },
              {
                kind: 'direction',
                text: '决裂终战开始：死守圣女的鑫迪与光之圣女。战后正式切入暗线结局「最后的王」。',
              },
            ],
            otherwise: [
              {
                kind: 'branch',
                condition: '第二优先级分流：遗憾结局「滞停之冬」（未走暗线且情义 ≤ 2，无主黑潮冲垮防线）',
                blocks: [
                  {
                    kind: 'direction',
                    text: '裂隙崩塌，众人被震回半毁的贝勒塞教团礼堂。外围毫无援兵牵制，约哈洛死后爆裂的无主混沌黑潮已冲垮殿门防线——死守礼堂入口的卡娜力竭倒在石柱旁，重伤的凯萨尔为阻挡涌入的失控黑潮反被吞噬陨落。凯恩孤身一人死死挡在尤希娅身前。',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '尤希娅',
                    text: '凯恩，我的神圣力快撑不住了！',
                  },
                  {
                    kind: 'dialogue',
                    speaker: '凯恩',
                    text: '站我后面。',
                  },
                  {
                    kind: 'narration',
                    text: '失控的无主混沌黑潮扑面而来。守住尤希娅，坚持到最后。',
                  },
                  {
                    kind: 'direction',
                    text: '绝望死守战开始：无主混沌之心与失控黑潮。战至力竭后正式切入遗憾结局「滞停之冬」。',
                  },
                ],
                otherwise: [
                  {
                    kind: 'branch',
                    condition:
                      '第三优先级分流：真结局「海滩之约」（镜像承认黑暗 + 向哥哥伸手 + 人心 ≥ 5，搭配主线已铸誓约古剑）',
                    blocks: [
                      {
                        kind: 'dialogue',
                        speaker: '巨大的黑暗力量堆',
                        text: '狂妄的容器！凭一把残破的古剑，也敢妄想斩断神明定下的轮回？！',
                      },
                      {
                        kind: 'dialogue',
                        speaker: '凯萨尔',
                        text: '别光看着，凯恩！我压住正面，你和圣女找准机会下手！',
                      },
                      {
                        kind: 'dialogue',
                        speaker: '尤希娅',
                        text: '一起上吧，凯恩！',
                      },
                      {
                        kind: 'direction',
                        text: '最终首领战开始：黑暗神残影（完全体）。凯恩、尤希娅与凯萨尔并肩迎战；击败后正式切入真结局「海滩之约」。',
                      },
                    ],
                    otherwise: [
                      {
                        kind: 'branch',
                        condition: '此前在「坠落的兄长」选择「向哥哥伸出手」，但缺少承认镜像或人心不足 5',
                        blocks: [
                          {
                            kind: 'direction',
                            text: '未能斩断轮回的刹那，黑暗神残影骤然炸散化作浓黑魔潮，避开尤希娅的圣光，猛地扑进被抽去大半力量、本就虚弱的凯萨尔体内！',
                          },
                          {
                            kind: 'dialogue',
                            speaker: '凯萨尔',
                            text: '呃啊……！滚出去……别碰我的身体！！',
                          },
                          {
                            kind: 'direction',
                            text: '漆黑暗纹迅速爬满凯萨尔周身，他强撑着最后一丝清醒朝凯恩嘶声大喊。',
                          },
                          {
                            kind: 'dialogue',
                            speaker: '暗噬的凯萨尔',
                            text: '凯恩！我压不住它了……快动手杀了我！别让它借我的身子出去！',
                          },
                        ],
                        otherwise: [
                          {
                            kind: 'direction',
                            text: '漆黑魔潮凝聚成一道熟悉而扭曲的身影。坠入裂隙的凯萨尔已被黑暗神彻底吞噬，迈步走出，周身散发出狂暴死气。',
                          },
                          {
                            kind: 'dialogue',
                            speaker: '暗噬的凯萨尔',
                            text: '凯恩……呃啊……杀了我！别让它出去！',
                          },
                        ],
                        note: '补齐「拉起哥哥但未达成真结局」与「任其坠落」两条前置路径的过渡，避免凯萨尔凭空变异。',
                      },
                      {
                        kind: 'dialogue',
                        speaker: '尤希娅',
                        text: '凯萨尔……他已经被黑暗神完全占据了！',
                      },
                      {
                        kind: 'dialogue',
                        speaker: '凯恩',
                        text: '我会亲手送你走，哥哥。',
                      },
                      {
                        kind: 'direction',
                        text: '最终首领战开始：被黑暗神吞噬的凯萨尔。击败后正式切入苦甜结局「无名守望」。',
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
        phase: 'complete',
        title: '命运落定',
        map: '黑暗空间',
        cast: ['凯恩'],
        trigger: '最终决战结束后触发',
        blocks: [
          {
            kind: 'screen',
            text: '光与暗的回响渐渐归于寂静。',
          },
        ],
      },
    ],
  },
];
