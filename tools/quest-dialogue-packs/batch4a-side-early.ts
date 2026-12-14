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
        actor: 'shredder-8bc5b3b6',
        speaker: '霍雷德',
        text: '嘿，旅人，帮个忙行吗？我想打一条白金项链向心爱的姑娘表白！',
      },
      {
        kind: 'npc',
        actor: 'shredder-8bc5b3b6',
        speaker: '霍雷德',
        text: '矿山地下2层中段有条富白金矿脉，可底下现在全是狼人，我实在下不去。帮我凿一块够用的白金回来吧，酬金少不了你的！',
      },
      {
        kind: 'kiyan',
        text: '矿山地下2层中段。我正好下去，顺路。',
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
        actor: 'baldwin-4c77766c',
        speaker: '布德尹',
        text: '年轻的旅人，你听听地底下那阵嚎叫。矿山地下2层窜进一群蓝毛狼，半夜吵得老头子没法合眼。',
      },
      {
        kind: 'npc',
        actor: 'baldwin-4c77766c',
        speaker: '布德尹',
        text: '矿工说领头的是只叫扎克的疯狼人，小狼赶不完，只要把那头扎克解决了，狼群自然会散。',
      },
      {
        kind: 'kiyan',
        text: '矿山地下2层的扎克。知道了。',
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
        actor: 'amarok-harris-234',
        speaker: '狼人 海力斯',
        text: '抱歉，实在不好意思再麻烦你...我们躲进暗洞后不敢出去打猎，存粮早就见底了。',
      },
      {
        kind: 'npc',
        actor: 'amarok-harris-234',
        speaker: '狼人 海力斯',
        text: '矿山地下1层盘着一只块头最大的红翼蝙蝠，能不能帮我弄一块蝙蝠肉下来给族人充充饥？',
      },
      {
        kind: 'kiyan',
        text: '矿山地下1层的红翼蝙蝠。一块就够？',
      },
      {
        kind: 'npc',
        actor: 'amarok-harris-234',
        speaker: '狼人 海力斯',
        text: '足够撑过这两天了。',
      },
      {
        kind: 'kiyan',
        text: '知道了。',
      },
    ],
  },
  {
    kind: 'create-offer-script',
    questId: 'quest-73',
    lines: [
      {
        kind: 'npc',
        actor: 'kevin-ba9d5a88',
        speaker: '卡宾',
        text: '升降机总算重新动起来了，可空矿车刚放到地下3层轨头就被怪物啃坏了轮轴！',
      },
      {
        kind: 'npc',
        actor: 'kevin-ba9d5a88',
        speaker: '卡宾',
        text: '坑道里那窝贪婪的蛆虫和混在木箱里的魔箱怪不一次清干净，矿工们根本不敢下井。去地下3层轨头拉响矿车铃，把它们一口气引出来收拾掉吧！',
      },
      {
        kind: 'kiyan',
        text: '一次引出来，倒省事。知道了。',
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
        actor: 'melanie-the-cook-3b8f4866',
        speaker: '厨师 梅拉妮',
        text: '哎呀，这季节可是大饱口福的好时候！我蒸锅都架热了，就缺德罗斯湿地1的新鲜乌龟蛋做招牌蒸蛋。',
      },
      {
        kind: 'npc',
        actor: 'melanie-the-cook-3b8f4866',
        speaker: '厨师 梅拉妮',
        text: '路边那些小龟可没蛋，湿地水洼里盘着一只红鼻子湿地乌龟，守着最鲜的蛋。替我弄一份回来，酬劳现结！',
      },
      {
        kind: 'kiyan',
        text: '德罗斯湿地1的红鼻子湿地乌龟。顺路，知道了。',
      },
    ],
  },
  {
    kind: 'create-offer-script',
    questId: 'quest-92',
    lines: [
      {
        kind: 'npc',
        actor: 'vigilance-force-member-sina-8301f259',
        speaker: '治安队队员 斯诺',
        text: '糟、糟了！我一时没插牢栏门，队里养的五只战斗乌龟全溜去潘德利北部草原了！',
      },
      {
        kind: 'npc',
        actor: 'vigilance-force-member-sina-8301f259',
        speaker: '治安队队员 斯诺',
        text: '不用五只全抓，它们认两头领队龟的气味。去潘德利北部草原把那两只打累，等它们缩壳再抱回来，其余三只自己就会爬回来！千万别失手砍死了！',
      },
      {
        kind: 'kiyan',
        text: '连乌龟都能看丢。两只，知道了。',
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
        actor: 'guard-turnak-e46028d1',
        speaker: '警备队员 图罗纳克',
        text: '喂，人类，小点声！南边钢之兽人沼泽地区1近来飘出一堆会咬人的怪书，全围着一本黑封面的“恶魔典籍”转。',
      },
      {
        kind: 'npc',
        actor: 'guard-turnak-e46028d1',
        speaker: '警备队员 图罗纳克',
        text: '我想研究研究人类魔法师的本事，替我把那本恶魔典籍打落下来行吗？酬金少不了你的！',
      },
      {
        kind: 'kiyan',
        text: '沼泽地区1的黑封面典籍。知道了。',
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
        actor: 'steel-orc-shultz-bb82b7e8',
        speaker: '萨兹',
        text: '哼，又来个人类。霍尔干峡谷的变异狼狗近来聚成群往哨所冲，全是你们人类留下的祸根。',
      },
      {
        kind: 'npc',
        actor: 'steel-orc-shultz-bb82b7e8',
        speaker: '萨兹',
        text: '哨兵说霍尔干峡谷3盘踞着一头“传说中的银狼”，那些畜生全听它号令。去把那头银狼放倒，省得我派族人白流血。',
      },
      {
        kind: 'kiyan',
        text: '霍尔干峡谷3的银狼。顺路，知道了。',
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
        actor: 'weapon-researcher-jeff-154c1083',
        speaker: '武器研究家 杰夫',
        text: '哟，小伙子！看你这身护甲磨损得不轻，替我跑趟腿，我亲手给你打件新防具！',
      },
      {
        kind: 'npc',
        actor: 'weapon-researcher-jeff-154c1083',
        speaker: '武器研究家 杰夫',
        text: '出首都往南进哈怒恩丛林2外围，那里有株缠着粘液怪的暴走树丛怪，收拾掉它把油和枝条带回来就行。',
      },
      {
        kind: 'kiyan',
        text: '哈怒恩丛林2外围。知道了。别拿次品糊弄我。',
      },
    ],
  },
  {
    kind: 'create-offer-script',
    questId: 'quest-171',
    lines: [
      {
        kind: 'npc',
        actor: 'dark-sorcerer-kane-369ccd17',
        speaker: '黑魔法师 卡茵',
        text: '凯恩，帮老熟人搭把手！被封锁的地下城2入口那片魔法书全暴走了，我得拿到核心才能查清源头。',
      },
      {
        kind: 'npc',
        actor: 'dark-sorcerer-kane-369ccd17',
        speaker: '黑魔法师 卡茵',
        text: '它们都聚在地下城2入口附近，帮我收拾掉把核心带回来吧，酬劳少不了你的！',
      },
      {
        kind: 'kiyan',
        text: '又是你的实验惹出来的事。位置在哪。',
      },
      {
        kind: 'npc',
        actor: 'dark-sorcerer-kane-369ccd17',
        speaker: '黑魔法师 卡茵',
        text: '从南边地下训练场下去，进门就能看见！',
      },
      {
        kind: 'kiyan',
        text: '知道了。',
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
        actor: 'dark-sorcerer-kane-da3b1c3e',
        speaker: '黑魔法师 卡茵',
        text: '凯恩，替我跑趟地下训练场2层吧。这两天从底下上来的人个个脸色发白，连剑都握不稳。',
      },
      {
        kind: 'npc',
        actor: 'dark-sorcerer-kane-da3b1c3e',
        speaker: '黑魔法师 卡茵',
        text: '八成是底下那窝刀针蚊子在作祟，你去把它们清干净。',
      },
      {
        kind: 'kiyan',
        text: '知道了。',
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
        actor: 'blind-kinkan-4eec25f6',
        speaker: '瞎眼的鲸肯',
        text: '那边有人吗？别、别动手！我眼睛看不见，摸不出洞口，实在饿得受不了了。',
      },
      {
        kind: 'npc',
        actor: 'blind-kinkan-4eec25f6',
        speaker: '瞎眼的鲸肯',
        text: '只要给我带来一份洞穴老鼠的肉，我就把怀里的宝物送给你。',
      },
      {
        kind: 'kiyan',
        text: '你怀里那卷羊皮纸是复活卷轴。拿这个换一口肉？',
      },
      {
        kind: 'npc',
        actor: 'blind-kinkan-4eec25f6',
        speaker: '瞎眼的鲸肯',
        text: '什么卷轴不卷轴的，又嚼不动！再不吃东西，今晚我就得饿死在这儿了。',
      },
      {
        kind: 'kiyan',
        text: '等着。',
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
        actor: 'story-channel-rescue-crew-44453878',
        speaker: '圣女救援队副官',
        text: '停一下！前面的守军全靠那两名艾伦尼警卫小队长撑着，硬冲会吃亏。',
      },
      {
        kind: 'npc',
        actor: 'story-channel-rescue-crew-44453878',
        speaker: '圣女救援队副官',
        text: '你身手利索，先去把那两个领头的放倒，等敌阵一乱，我马上带人压上去！',
      },
      {
        kind: 'kiyan',
        text: '（让我先冲，自己留后面喊话。）',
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
        actor: 'prisoner-ba282101',
        speaker: '罪犯',
        text: '等等...你不是教团的人吧？',
      },
      {
        kind: 'npc',
        actor: 'prisoner-ba282101',
        speaker: '罪犯',
        text: '贝勒塞教团那群人害死了我全家，把我锁在这儿。这条走廊上的看守祭司和士兵，手里全都沾着我家人的血。',
      },
      {
        kind: 'npc',
        actor: 'prisoner-ba282101',
        speaker: '罪犯',
        text: '我动不了...把门外那队看守解决掉吧，我藏在草席底下的钱全给你。',
      },
      {
        kind: 'kiyan',
        text: '退到墙根。',
      },
    ],
  },
];
