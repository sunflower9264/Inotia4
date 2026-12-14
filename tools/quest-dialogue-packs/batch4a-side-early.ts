/**
 * Batch 4a：前中期村庄与地图 29 个支线任务的接取对白数据包。
 * 覆盖哈怒恩丛林与哥布林监狱（4）、卡姆兰村与矮人部落/矿山（10）、
 * 潘德利村（5）、钢之兽人部落/被污染的神殿书房/帝国首都早期（10）。
 */

import type { DialoguePackEntry } from './types.ts';

export const BATCH4A_DIALOGUES: readonly DialoguePackEntry[] = [
  // ── 哈怒恩丛林与哥布林监狱（4 个） ──
  {
    kind: 'create-offer-script',
    questId: 'quest-18',
    lines: [
      {
        kind: 'npc',
        text: '哎，这位兄弟留步！我养的狼狗葛莱蓬贪玩跑进了哈怒恩丛林2，我得守着次元之门走不开。',
      },
      {
        kind: 'npc',
        text: '这只钢铁笼子你先拿着，见着葛莱蓬后帮我把它装进笼子带回来。它就是性子野了点，可不能丢了。',
      },
      {
        kind: 'kiyan',
        text: '明白了，我去哈怒恩丛林2找找。',
      },
    ],
  },
  {
    kind: 'create-offer-script',
    questId: 'quest-33',
    lines: [
      {
        kind: 'narration',
        text: '生锈的铁栅门上了沉重的锁，牢房深处隐约缩着一道身影，正焦急地向外张望。',
      },
      {
        kind: 'kiyan',
        text: '得先把这扇牢门打开……钥匙应该就带在附近的怪物身上，我去搜出来。',
      },
    ],
  },
  {
    kind: 'create-offer-script',
    questId: 'quest-34',
    lines: [
      {
        kind: 'narration',
        text: '厚重的牢门被粗铁链紧紧扣死，栏杆后传来压抑的啜泣，里面显然还关着无辜的俘虏。',
      },
      {
        kind: 'kiyan',
        text: '硬砸只会惊动整座牢房。先去清理周边游荡的怪物，把开锁的钥匙找出来。',
      },
    ],
  },
  {
    kind: 'create-offer-script',
    questId: 'quest-86',
    lines: [
      {
        kind: 'npc',
        text: '求求您，请救救我的孩子吧！哥布林把我和我的儿子、女儿拆散了，他们俩被分开关在别的牢房里……',
      },
      {
        kind: 'npc',
        text: '我一个人逃不出去不要紧，只要他们兄妹平安无事，我做牛做马也会报答您的大恩！',
      },
      {
        kind: 'kiyan',
        text: '别急，我这就去把别的牢房都查一遍，把你的儿子和女儿救出来。',
      },
    ],
  },

  // ── 卡姆兰村、矮人部落与矿山（10 个） ──
  {
    kind: 'create-offer-script',
    questId: 'quest-64',
    lines: [
      {
        kind: 'npc',
        text: '哟，看你这身打扮，是要往西南边的矮人部落去吧？能不能顺路帮我跑一趟腿？',
      },
      {
        kind: 'npc',
        text: '这是我的铁矿石订货单，麻烦你交给矮人部落的商人米奇科夫！炉子快没料了，我可指望这批铁矿练手呢。',
      },
      {
        kind: 'kiyan',
        text: '顺路而已，把订货单给我吧。',
      },
    ],
  },
  {
    kind: 'create-offer-script',
    questId: 'quest-65',
    lines: [
      {
        kind: 'npc',
        text: '请问……你能帮我个忙吗？我母亲病得很重，大夫说配药少了一味沙漠马蜂之蜂窝碎块。',
      },
      {
        kind: 'npc',
        text: '听说矮人部落东部区域就有沙漠马蜂窝，可我根本对付不了那些凶猛的马蜂……只要带回一块碎块，我一定好好酬谢你！',
      },
      {
        kind: 'kiyan',
        text: '矮人部落东部区域是吧。我去把蜂窝碎块取回来。',
      },
    ],
  },
  {
    kind: 'create-offer-script',
    questId: 'quest-67',
    lines: [
      {
        kind: 'npc',
        text: '嘿，哥们，能借一步说话吗？我想打一条白金项链，向心爱的姑娘表白！',
      },
      {
        kind: 'npc',
        text: '可打造项链得用三块坚固的白金，它们都散在矿山地下2层，现在矿坑里乱糟糟的我实在下不去。帮我采三块回来行吗？',
      },
      {
        kind: 'kiyan',
        text: '三块坚固的白金……行，我下矿山地下2层时帮你找找。',
      },
    ],
  },
  {
    kind: 'create-offer-script',
    questId: 'quest-68',
    lines: [
      {
        kind: 'npc',
        text: '啧，矿山地下1层那群红翼蝙蝠真是讨厌透顶，上回下坑差点把我的帽子连同耳朵一块啄下来！',
      },
      {
        kind: 'npc',
        text: '我自己是懒得再跟它们较劲了。你替我收拾它们，带回一只红色蝙蝠的翅膀，也算替我出这口恶气！',
      },
      {
        kind: 'kiyan',
        text: '……真够记仇的。我去矿山地下1层弄一只回来。',
      },
    ],
  },
  {
    kind: 'create-offer-script',
    questId: 'quest-69',
    lines: [
      {
        kind: 'npc',
        text: '咳咳，年轻的旅人，你听听地下传来的动静——自从矿山乱起来，矿山地下2层窜进不少蓝毛狼，整宿嚎个不停。',
      },
      {
        kind: 'npc',
        text: '老头子我一把年纪了，实在受不了这帮不速之客。替我去收拾掉五只蓝毛狼，让我耳根子清净清净吧。',
      },
      {
        kind: 'kiyan',
        text: '矿山地下2层的五只蓝毛狼，我这就去清理。',
      },
    ],
  },
  {
    kind: 'create-offer-script',
    questId: 'quest-70',
    lines: [
      {
        kind: 'npc',
        text: '哎呀，好久不见！多亏矿山里的事解决了，采矿总算恢复，卡姆兰村那小子订的铁矿石终于备齐了。',
      },
      {
        kind: 'npc',
        text: '这袋铁矿石你拿着，要是回卡姆兰村，劳烦帮我交给见习铁匠洛格。那孩子怕是等得望眼欲穿喽~',
      },
      {
        kind: 'kiyan',
        text: '收好了。我回卡姆兰村时一并带给洛格。',
      },
    ],
  },
  {
    kind: 'create-offer-script',
    questId: 'quest-71',
    lines: [
      {
        kind: 'npc',
        text: '请等一下……前阵子有个矮人矿工误闯进洞穴，一见我就吓得扭头狂奔，慌乱中落下了这条项链。',
      },
      {
        kind: 'npc',
        text: '我看上面刻着舒尔伯德的名字，想还给他又怕进村再吓着矮人们……这条项链拜托你带回矮人部落，物归原主吧。',
      },
      {
        kind: 'kiyan',
        text: '我收下了。回矮人部落时，我会交到矿工舒尔伯德手里。',
      },
    ],
  },
  {
    kind: 'create-offer-script',
    questId: 'quest-72',
    lines: [
      {
        kind: 'npc',
        text: '呼……抱歉，实在不好意思再麻烦你。可我们一直躲在洞穴里不敢露面，族里的存粮早就见底了。',
      },
      {
        kind: 'npc',
        text: '矿山地下1层有不少矿山蝙蝠，能不能请你帮忙捕猎一些，带回五块蝙蝠肉给大伙儿充充饥？',
      },
      {
        kind: 'kiyan',
        text: '矿山地下1层的五块蝙蝠肉，没问题，我去弄来。',
      },
    ],
  },
  {
    kind: 'create-offer-script',
    questId: 'quest-73',
    lines: [
      {
        kind: 'npc',
        text: '升降机总算重新动起来了，可下面坑道荒废太久，眼下全是怪物，矿工们根本没法开工！',
      },
      {
        kind: 'npc',
        text: '麻烦你下到矿山地下3层清掉十只贪婪的蛆虫，再去矿山地下4层收拾八只骚乱的魔箱怪，帮我们把采矿路清出来！',
      },
      {
        kind: 'kiyan',
        text: '十只贪婪的蛆虫，八只骚乱的魔箱怪——我去下面走一趟。',
      },
    ],
  },
  {
    kind: 'create-offer-script',
    questId: 'quest-74',
    lines: [
      {
        kind: 'npc',
        text: '你正准备下到矿山深处吧？能拜托你一件事吗……很多年前，我祖父在矿山地下4层遭遇塌方，再也没能回来。',
      },
      {
        kind: 'npc',
        text: '他生前总戴着一顶刻着霍尔顿名字的矿工帽。如果你在矿山地下4层见到那顶帽子，请一定帮我带回来。',
      },
      {
        kind: 'kiyan',
        text: '刻着霍尔顿名字的帽子……我下到四层后会留心寻找。',
      },
    ],
  },

  // ── 潘德利村（5 个） ──
  {
    kind: 'create-offer-script',
    questId: 'quest-87',
    lines: [
      {
        kind: 'npc',
        text: '小伙子，看你身手不凡，对通缉悬赏有兴趣吗？红帽盗贼团的行动队长修米特就藏在他们山寨地下，最近嚣张得很。',
      },
      {
        kind: 'npc',
        text: '只要你能收拾掉修米特，把他的双刃大砍刀带回来当凭据，村里的悬赏金一分不少归你！',
      },
      {
        kind: 'kiyan',
        text: '红帽盗贼团的山寨地下，行动队长修米特——这趟悬赏我接了。',
      },
    ],
  },
  {
    kind: 'create-offer-script',
    questId: 'quest-88',
    lines: [
      {
        kind: 'npc',
        text: '太奇妙了，实在太奇妙了！德罗斯洞穴里居然栖息着好战的魔箱怪——明明像箱子却能行动捕食，简直是未解之谜！',
      },
      {
        kind: 'npc',
        text: '可惜我手无缚鸡之力，实在进不了洞穴。请你去德罗斯洞穴，替我带回一颗好战的魔箱怪之核，这可是关乎旷世论文的关键样本！',
      },
      {
        kind: 'kiyan',
        text: '……学者都是这么拼命的吗。我去德罗斯洞穴取一颗回来。',
      },
    ],
  },
  {
    kind: 'create-offer-script',
    questId: 'quest-89',
    lines: [
      {
        kind: 'npc',
        text: '哎呀，这季节可是大饱口福的好时候！我正打算做一锅招牌蒸蛋，就缺德罗斯湿地1湿地乌龟产的新鲜蛋。',
      },
      {
        kind: 'npc',
        text: '替我去德罗斯湿地1弄三个湿地乌龟的蛋回来吧！只要蛋够新鲜，保准让你见识见识什么叫真正的美味。',
      },
      {
        kind: 'kiyan',
        text: '三个湿地乌龟的蛋……我去德罗斯湿地1找找。',
      },
    ],
  },
  {
    kind: 'create-offer-script',
    questId: 'quest-92',
    lines: [
      {
        kind: 'npc',
        text: '糟、糟了，这下闯大祸了！我一时没看住，队里养的五只战斗乌龟全溜出村，跑去潘德利北部草原了！',
      },
      {
        kind: 'npc',
        text: '要是被队长发现我非挨顿狠骂不可……拜托你去草原上把那五只战斗乌龟都抓回来吧，实在感激不尽！',
      },
      {
        kind: 'kiyan',
        text: '……看管几只乌龟都能跑掉。行，我去潘德利北部草原帮你抓回来。',
      },
    ],
  },
  {
    kind: 'create-offer-script',
    questId: 'quest-93',
    lines: [
      {
        kind: 'npc',
        text: '好心人，求你帮帮我吧……我没能按期还上贝恩的高利贷，他派人把我家干活的农具全搬去抵债了。',
      },
      {
        kind: 'npc',
        text: '没了农具，一家老小可怎么活下去啊！我根本不敢踏进贝恩的大豪宅，能不能求你替我去找贝恩的管家说说情？',
      },
      {
        kind: 'kiyan',
        text: '连谋生的农具都要抢么……我去贝恩的大豪宅见见那个管家。',
      },
    ],
  },

  // ── 钢之兽人部落、被污染的神殿书房与帝国首都早期（10 个） ──
  {
    kind: 'create-offer-script',
    questId: 'quest-130',
    lines: [
      {
        kind: 'npc',
        text: '喂，人类，帮我个忙！最近钢之兽人沼泽地区1冒出一群会飞的奇异之书，扑棱棱乱撞，连我都靠近不了。',
      },
      {
        kind: 'npc',
        text: '去替我消灭五只会飞的奇异之书吧！等把它们打落下来，我好捡些残页回去好好研究研究这到底是啥玩意儿。',
      },
      {
        kind: 'kiyan',
        text: '会飞的书……听起来确实怪异。我去沼泽地区1消灭五只。',
      },
    ],
  },
  {
    kind: 'create-offer-script',
    questId: 'quest-131',
    lines: [
      {
        kind: 'npc',
        text: '喂，小声点，别往马洛德队长那边看！我前几天去霍尔干峡谷洞穴1巡逻，一不小心……把配剑落里头了。',
      },
      {
        kind: 'npc',
        text: '洞里那帮剧毒蜘蛛烦得要命，我懒得再跑一趟。你去霍尔干峡谷洞穴1宰了剧毒蜘蛛，悄悄把我的剑带回来，千万别声张！',
      },
      {
        kind: 'kiyan',
        text: '……“不小心”落在蜘蛛窝里么。知道了，我去帮你拿回来。',
      },
    ],
  },
  {
    kind: 'create-offer-script',
    questId: 'quest-132',
    lines: [
      {
        kind: 'npc',
        text: '哼，又来个人类。既然你脚程不错，就去把霍尔干峡谷里那群变异狼狗收拾一下吧。',
      },
      {
        kind: 'npc',
        text: '那些不知从哪儿窜出来的怪东西占了整条峡谷，净给我们添堵！去消灭二十只变异狼狗，也算是你们人类出点力。',
      },
      {
        kind: 'kiyan',
        text: '霍尔干峡谷的二十只变异狼狗……行，我去清理掉。',
      },
    ],
  },
  {
    kind: 'create-offer-script',
    questId: 'quest-133',
    lines: [
      {
        kind: 'npc',
        text: '你打算去骨之兽人的地盘吧？那有件事非得拜托你——部落里有个叫贝鲁斯的家伙，竟背叛族人投靠了骨之兽人。',
      },
      {
        kind: 'npc',
        text: '最后得到的消息说他正在悲鸣要塞1层当警卫兵。要是撞见叛变者贝鲁斯，替我们清理门户，除掉他吧。',
      },
      {
        kind: 'kiyan',
        text: '悲鸣要塞1层的叛变者贝鲁斯……我记下了，见到就解决他。',
      },
    ],
  },
  {
    kind: 'create-offer-script',
    questId: 'quest-134',
    lines: [
      {
        kind: 'npc',
        text: '你……神智还是清醒的吗？太好了……我的战友科酷倒在了被污染的神殿入口，连身份牌都落在了被诅咒的恶灵手里。',
      },
      {
        kind: 'npc',
        text: '我快撑不住这股邪恶气息了，只求你去神殿入口消灭被诅咒的恶灵，帮我找回科酷的身份牌——那是送战友一程起码的礼仪。',
      },
      {
        kind: 'kiyan',
        text: '放心吧。我会去被污染的神殿入口，把科酷的身份牌带回来。',
      },
    ],
  },
  {
    kind: 'create-offer-script',
    questId: 'quest-135',
    lines: [
      {
        kind: 'npc',
        text: '听见下面那阵发疯似的咆哮了吗……狂战士曼森已经彻底被邪恶气息吞噬，正在被污染的神殿地下1层肆虐。',
      },
      {
        kind: 'npc',
        text: '书房里连片刻安宁都保不住了。如果你们要往地下走，请顺手除掉狂战士曼森，也算是替他解脱吧……',
      },
      {
        kind: 'kiyan',
        text: '被污染的神殿地下1层的狂战士曼森……我去解决他。',
      },
    ],
  },
  {
    kind: 'create-offer-script',
    questId: 'quest-169',
    lines: [
      {
        kind: 'npc',
        text: '哟，小伙子，看你这副装束缺件趁手的防具吧？正好，我这儿缺几样材料，你替我跑趟腿，我给你打件好铠甲！',
      },
      {
        kind: 'npc',
        text: '出帝国首都往南就是哈怒恩丛林，帮我弄粘液怪之油和树丛怪物的枝条各三个回来，包你满意！',
      },
      {
        kind: 'kiyan',
        text: '粘液怪之油和树丛怪物的枝条各三个……好，你可别糊弄我。',
      },
    ],
  },
  {
    kind: 'create-offer-script',
    questId: 'quest-171',
    lines: [
      {
        kind: 'npc',
        text: '凯恩，正好帮我搭把手！连地下那批魔法书也跟着发疯了，我得拿到样本才能查清它们暴走的源头。',
      },
      {
        kind: 'npc',
        text: '从黑暗教团礼堂南边的地下训练场就能通往被封锁的地下城，去收拾那里暴走的魔法书，帮我带回四个暴走的魔法书之核吧！',
      },
      {
        kind: 'kiyan',
        text: '……又是你的实验惹出来的麻烦吧。我去收集四个核回来。',
      },
    ],
  },
  {
    kind: 'create-offer-script',
    questId: 'quest-172',
    lines: [
      {
        kind: 'npc',
        text: '那个……大哥哥，能帮我一个忙吗？我写了一封信，想送给托尼，可自己不好意思拿过去……',
      },
      {
        kind: 'npc',
        text: '这封信拜托大哥哥替我转交给托尼吧！他就在首都去往广场的路边。',
      },
      {
        kind: 'kiyan',
        text: '行，信我收好了，这就去广场路边找托尼。',
      },
    ],
  },
  {
    kind: 'create-offer-script',
    questId: 'quest-181',
    lines: [
      {
        kind: 'npc',
        text: '凯恩，有空替我跑趟地下吧。最近进训练场的人个个萎靡不振，查了半天，原来是刀针蚊子在暗地里作祟。',
      },
      {
        kind: 'npc',
        text: '去黑暗骑士团地下训练场2，帮我消灭五只刀针蚊子。要是不趁早清掉，大伙儿的力气都得被它们吸干。',
      },
      {
        kind: 'kiyan',
        text: '黑暗骑士团地下训练场2的五只刀针蚊子……我知道了，这就去处理。',
      },
    ],
  },
  // 瞎眼的鲸肯（哥布林根据地洞窟 · 瞎眼的鲸肯）
  {
    kind: 'create-offer-script',
    questId: 'quest-37',
    lines: [
      {
        kind: 'npc',
        text: '那边有人吗？我眼睛看不见，实在饿得受不了了。只要给我带来$R4份洞穴老鼠的肉$B，我就把自己的宝物送给你。',
      },
      {
        kind: 'kiyan',
        text: '……知道了。',
      },
    ],
  },
  // 敌人的首长（艾伦尼城内部01 · 圣女救援队副官）
  {
    kind: 'create-offer-script',
    questId: 'quest-42',
    lines: [
      {
        kind: 'npc',
        text: '前面的守军全靠那$R2名艾伦尼警卫小队长$B撑着。去干掉他们，挫挫敌人的士气。',
      },
      {
        kind: 'kiyan',
        text: '知道了。',
      },
    ],
  },
  // 为家族报仇（修道院 · 罪犯）
  {
    kind: 'create-offer-script',
    questId: 'quest-170',
    lines: [
      {
        kind: 'npc',
        text: '$R贝勒塞教团$B那群家伙害死了我全家……替我干掉修道院里的$R贝勒塞教团祭司$B和$R贝勒塞士兵$B各$R5名$B吧。',
      },
      {
        kind: 'kiyan',
        text: '知道了。',
      },
    ],
  },
];
