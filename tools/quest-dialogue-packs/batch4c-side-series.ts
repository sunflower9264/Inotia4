import type { DialoguePackEntry } from './types.ts';

/**
 * Batch 4c：系列支线接取对白数据包（巴文迪猎人 12 个 + 融合器 11 个，共 23 个）。
 */
export const BATCH4C_DIALOGUES: readonly DialoguePackEntry[] = [
  // =========================================================================
  // 巴文迪猎人系列（12 个）
  // =========================================================================
  {
    // #143 巴文迪猎人-哈怒恩丛林（发布/交付：巴文迪猎人 拉斯 @ 哈怒恩丛林1）
    kind: 'create-offer-script',
    questId: 'quest-157',
    lines: [
      {
        kind: 'npc',
        text: '嘿，那边的新面孔！看你握兵器的架势挺稳，有没有兴趣接一单$S巴文迪猎人公会$B的入门悬赏？',
      },
      {
        kind: 'npc',
        text: '目标就在附近：$R哈怒恩丛林1$B的$R盐酸粘液怪$B，还有$R哈怒恩丛林2$B里的$R饥饿的狼首领$B。拿它们练练手，干掉后回来找我领赏靴和赏金吧~',
      },
      {
        kind: 'kiyan',
        text: '两只头目而已，顺手清掉。',
      },
    ],
  },
  {
    // #144 巴文迪猎人-哈肯沙漠（发布：霍伊 @ 哈肯沙漠1；交付：多尔 @ 绿洲）
    kind: 'create-offer-script',
    questId: 'quest-158',
    lines: [
      {
        kind: 'npc',
        text: '这鬼天气热得能烤焦靴底，偏偏沙漠和洞窟里冒出一串难缠的悬赏货：$R哈肯沙漠3$B的$R鳄龟$B、$R蜘蛛巢穴1$B的$R狼蛛$B，还有$R哥布林巢穴1$B的$R食人老鼠$B。',
      },
      {
        kind: 'npc',
        text: '往深处走还有$R哥布林巢穴3$B的$R黑色吸血蝙蝠$B，以及$R哥布林根据地1$B的$R哥布林剑斗士马格纳杜$B。全清完别折返了，直接去$R绿洲$B找巴文迪猎人$S多尔$B领赏，顺便讨口水喝。',
      },
      {
        kind: 'kiyan',
        text: '正好要穿过沙漠。解决完我去找$S多尔$B。',
      },
    ],
  },
  {
    // #145 巴文迪猎人-卡姆兰（发布/交付：巴文迪猎人 乌斯卡 @ 卡姆兰村）
    kind: 'create-offer-script',
    questId: 'quest-159',
    lines: [
      {
        kind: 'npc',
        text: '噢~风尘仆仆地从沙漠那边过来，身手应该不赖吧？卡姆兰外头有两头挡着商路的硬茬，正缺个能打的去拔钉子。',
      },
      {
        kind: 'npc',
        text: '$R卡姆兰南部区域$B的$R死亡之蝎$B，还有$R卡姆兰荒野$B里的$R刺猬仙人掌$B。把这两只头目收拾干净再回村找我，猎人配剑和赏金都不会少你的。',
      },
      {
        kind: 'kiyan',
        text: '蝎子和仙人掌罢了。解决完就回来。',
      },
    ],
  },
  {
    // #146 巴文迪猎人-矮人部落（发布/交付：巴文迪猎人 贝陀夫 @ 矮人部落）
    kind: 'create-offer-script',
    questId: 'quest-160',
    lines: [
      {
        kind: 'npc',
        text: '咳、咳……不好意思，矿洞里的粉尘实在太呛，我这老气管炎一犯就下不了深层，这单矿山悬赏只好拜托路过的能人了。',
      },
      {
        kind: 'npc',
        text: '目标一共三个：$R矿山地下2层$B的$R狼人杀人魔扎克$B、$R矿山地下3层$B的$R永恒饥饿之蛆虫$B，还有盘踞在$R矿山地下4层$B的$R钢铁魔箱怪$B。劳驾替我清掉，完事回矮人部落找我结算。',
      },
      {
        kind: 'kiyan',
        text: '你留在这儿喘口气吧，矿洞里的家伙我去处理。',
      },
    ],
  },
  {
    // #147 巴文迪猎人-秘密神殿（发布/交付：巴文迪猎人 奥多内 @ 秘密神殿2）
    kind: 'create-offer-script',
    questId: 'quest-161',
    lines: [
      {
        kind: 'npc',
        text: '吓——哦，是活人啊！别误会，我才不是怕这神殿太阴森，只是独自守太久没个伴……',
      },
      {
        kind: 'npc',
        text: '这儿压着一单中级硬活：$R钢之兽人沼泽地区1$B的$R恶魔典籍$B、$R霍尔干峡谷3$B的$R传说中的银狼$B，还有$R骨之兽人区域1$B的$R霍尔干火熊$B。',
      },
      {
        kind: 'npc',
        text: '另外还有$R悲鸣要塞3层$B的$R虐杀者兹罗帕斯$B和$R被污染的神殿入口$B的$R被下烙印者的亡灵$B。清完回来找我交差，顺便聊两句也行！',
      },
      {
        kind: 'kiyan',
        text: '领赏我会回来，闲聊免了。',
      },
    ],
  },
  {
    // #148 巴文迪猎人-潘德利1（发布/交付：巴文迪猎人 克林特 @ 潘德利村）
    kind: 'create-offer-script',
    questId: 'quest-162',
    lines: [
      {
        kind: 'npc',
        text: '哟，你就是最近在各地猎人分会传开的那位狠角色吧？刚好，德罗斯一带冒出三头难啃的头目，正适合试一试你的真本事。',
      },
      {
        kind: 'npc',
        text: '$R德罗斯洞穴$B里专咬冒险者的$R乱咬东西的魔箱怪$B、$R德罗斯湿地1$B的$R红鼻子湿地乌龟$B，还有$R德罗斯湿地2$B的$R黑色网纹毒蛇$B。全放倒后回潘德利村找我，我这儿还有更棘手的活等你呢。',
      },
      {
        kind: 'kiyan',
        text: '先把这三头清了再说。',
      },
    ],
  },
  {
    // #333 巴文迪猎人：哈怒恩丛林2（发布/交付：巴文迪猎人 拉斯 @ 哈怒恩丛林1）
    kind: 'create-offer-script',
    questId: 'quest-347',
    lines: [
      {
        kind: 'npc',
        text: '哦呀，好久不见！看你这一身杀气，早不是当初在丛林边热身的新手了~可惜如今这片林子和修道院早就变了天，冒出来的可全是狠茬。',
      },
      {
        kind: 'npc',
        text: '$R哈怒恩丛林2$B的$R暴走的树丛怪$B、$R哈怒恩丛林4$B的$R恶贼格尔克$B，还有躲在$R贝勒塞教团修道院2$B的$R背叛教团的高级祭司$B。把这三股祸害拔掉再回来找我，猎人公会的勋章就归你了！',
      },
      {
        kind: 'kiyan',
        text: '这片林子倒是比以前热闹多了。交给我吧。',
      },
    ],
  },
  {
    // #334 巴文迪猎人-比奥利安草原（发布：鲁宾 @ 比奥利安石山；交付：克莱伊 @ 艾多伦丛林1）
    kind: 'create-offer-script',
    questId: 'quest-348',
    lines: [
      {
        kind: 'npc',
        text: '战事一起，草原到关口全乱了套，五头悬赏恶煞趁乱占了要道。先清$R比奥利安草原5$B的$R恶徒杰夫$B和$R比奥利安草原7$B的$R草原食人乌龟$B。',
      },
      {
        kind: 'npc',
        text: '接着去$R亡者的迷宫3$B斩了$R艾伦尼突变蝎子$B，再去$R烽火台2层$B除掉$R癫疯的白发哥布林战士$B，以及堵死$R艾多伦关口$B的$R凶暴的狼人$B。',
      },
      {
        kind: 'npc',
        text: '这五头硬骨头只有高阶猎手啃得动。一路清过去后，直接到$R艾多伦丛林1$B找巴文迪猎人$S克莱伊$B领赏就行。',
      },
      {
        kind: 'kiyan',
        text: '五个麻烦家伙都在前路上。清完我直接找$S克莱伊$B。',
      },
    ],
  },
  {
    // #335 巴文迪猎人：罗尼恩（发布/交付：巴文迪猎人 利岩 @ 罗尼恩村）
    kind: 'create-offer-script',
    questId: 'quest-349',
    lines: [
      {
        kind: 'npc',
        text: '哎呀，总算见到正主了！赏金簿上早传遍了你的名号~这单高阶悬赏我特意替你留着。',
      },
      {
        kind: 'npc',
        text: '先清$R黑帽盗贼团宿舍2$B的$R黑帽盗贼团副头领$B，以及$R眼球怪栖息地1$B的$R狂暴的洞穴老鼠$B。',
      },
      {
        kind: 'npc',
        text: '再除掉$R眼球怪栖息地2$B的$R魅惑之眼球怪$B和$R德普尼恩西部$B的$R猛毒丛林蜘蛛$B。解决后回罗尼恩村找我领赏，顺便谈谈进公会的事如何？',
      },
      {
        kind: 'kiyan',
        text: '进公会没兴趣，赏金我倒是接了。',
      },
    ],
  },
  {
    // #336 巴文迪猎人：永恒之森（发布：贝拉 @ 永恒之森2；交付：平陀 @ 永恒之森6）
    kind: 'create-offer-script',
    questId: 'quest-350',
    lines: [
      {
        kind: 'npc',
        text: '这片永恒之森绕得人晕头转向，我和搭档$S平陀$B也走散了……林子深处的头目太凶，我一个人可不敢硬闯。',
      },
      {
        kind: 'npc',
        text: '拜托你顺路除掉$R永恒之森2$B的$R红花树丛怪$B、$R永恒之森4$B的$R暴走的翅膀粘液怪$B，以及$R暗精灵灵魂区域2$B的$R暗精灵精英之灵魂$B。',
      },
      {
        kind: 'npc',
        text: '完事后直接去$R永恒之森6$B找巴文迪猎人$S平陀$B领赏，顺带看看他找着出路没。',
      },
      {
        kind: 'kiyan',
        text: '迷路了还不忘挂悬赏……行，我会转告$S平陀$B。',
      },
    ],
  },
  {
    // #337 巴文迪猎人-雪之精灵部落（发布/交付：巴文迪猎人伊斯塔 @ 雪之精灵部落）
    kind: 'create-offer-script',
    questId: 'quest-351',
    lines: [
      {
        kind: 'npc',
        text: '嘿嘿，总算来了个同样不怕冷的狠角色！我一个人类孤零零站在雪之精灵部落里，总觉得周围的精灵都在瞅我，正想找个靠得住的接下这单冰原高阶悬赏。',
      },
      {
        kind: 'npc',
        text: '猎物分别是$R清霜平原$B的$R寒牙狼人$B、$R冰之要塞$B的$R冰弹乌龟$B，以及守在$R净化之洞2$B里的$R净化之洞监视者$B。这三头可都是冰原上的硬角色，放倒后回部落找我领赏吧。',
      },
      {
        kind: 'kiyan',
        text: '只要赏金照付，冰天雪地也没什么区别。',
      },
    ],
  },
  {
    // #338 巴文迪猎人：浓雾村庄（发布/交付：巴文迪猎人 旬迪尼 @ 浓雾村庄）
    kind: 'create-offer-script',
    questId: 'quest-352',
    lines: [
      {
        kind: 'npc',
        text: '能在浓雾锁死的村子里遇上顶尖好手，倒也稀奇。困在这儿出不去，发发悬赏是我最后的消遣了。',
      },
      {
        kind: 'npc',
        text: '敢不敢接我压箱底的赏单？$R浓雾森林2$B的$R食人雪花怪$B、$R浓雾村庄旧宅1$B的$R暴走的日志$B，还有$R封印地下城3-2$B的$R精灵副队长的灵魂$B。',
      },
      {
        kind: 'npc',
        text: '全斩了回来找我，这顶前任猎手之头盔才算配得上你。',
      },
      {
        kind: 'kiyan',
        text: '正好活动一下筋骨。等我回来吧。',
      },
    ],
  },

  // =========================================================================
  // 融合器可重复系列（11 个，全部保留说话人「融合器」）
  // =========================================================================
  {
    // #339 这才是融合器！（@ 黑暗教团礼堂）
    kind: 'create-offer-script',
    questId: 'quest-353',
    lines: [
      {
        kind: 'npc',
        actor: 'fusion-machine-3d13b5ee',
        speaker: '融合器',
        text: '滋滋，别光顾着往外走！想要组合配方，先去黑暗教团的仓库捡 5 个铁块来。',
      },
      {
        kind: 'npc',
        actor: 'fusion-machine-3d13b5ee',
        speaker: '融合器',
        text: '仓库地上散落着不少铁块，什么时候缺配方，随时再捡 5 个来换就行。',
      },
    ],
  },
  {
    // #340 新的配方（@ 哈肯沙漠5）
    kind: 'create-offer-script',
    questId: 'quest-354',
    lines: [
      {
        kind: 'npc',
        actor: 'fusion-machine-9942e2a8',
        speaker: '融合器',
        text: '哎呀，大太阳底下总算盼来个帮手！替我找 3 个虚弱仙人掌的汁液和 3 个椰子树果实吧~~',
      },
      {
        kind: 'npc',
        actor: 'fusion-machine-9942e2a8',
        speaker: '融合器',
        text: '虚弱的仙人掌就在哈肯沙漠5，椰子树果实去绿洲地上就能捡到。常来光顾，组合配方管够噢。',
      },
    ],
  },
  {
    // #341 坏掉的融合器（@ 被污染的神殿书房）
    kind: 'create-offer-script',
    questId: 'quest-355',
    lines: [
      {
        kind: 'npc',
        speaker: '融合器',
        text: '嘎吱……底座又松得直晃！快去$R被污染的神殿地下2层$B帮我找回$R1个融合器固定装置$B。',
      },
      {
        kind: 'npc',
        speaker: '融合器',
        text: '老毛病隔阵子就犯，每次帮我修稳，我都拿珍藏几十年的$R组合配方$B报答你。',
      },
    ],
  },
  {
    // #342 试验新型融合器（@ 黑暗教团礼堂）
    kind: 'create-offer-script',
    questId: 'quest-356',
    lines: [
      {
        kind: 'npc',
        actor: 'fusion-machine-3d13b5ee',
        speaker: '融合器',
        text: '嗡嗡！我刚换上新型融合炉，马上就要造出了不得的杰作！去哈怒恩丛林1捡 3 个巨石，再去哈怒恩丛林2捡 3 个枯树枝回来。',
      },
      {
        kind: 'npc',
        actor: 'fusion-machine-3d13b5ee',
        speaker: '融合器',
        text: '伟大发明都得反复试验，随时再送几批材料过来，组合配方照次给你！',
      },
    ],
  },
  {
    // #343 升级（@ 卢安克悬崖）
    kind: 'create-offer-script',
    questId: 'quest-357',
    lines: [
      {
        kind: 'npc',
        actor: 'fusion-machine-abc1ecb0',
        speaker: '融合器',
        text: '别用那种眼神看我，站在这悬崖风口里也得靠自己往上爬。去比奥利安草原7找草原乌龟拿 3 个龟壳，再去卢安克峡谷1找峡谷火熊拿 3 个胆囊。',
      },
      {
        kind: 'npc',
        actor: 'fusion-machine-abc1ecb0',
        speaker: '融合器',
        text: '我自己吞进肚子里慢慢升级就行。只要你肯多送几趟，组合配方绝不亏待你。',
      },
    ],
  },
  {
    // #344 烦人的蝎子（@ 艾多伦丛林4）
    kind: 'create-offer-script',
    questId: 'quest-358',
    lines: [
      {
        kind: 'npc',
        actor: 'fusion-machine-417ebc09',
        speaker: '融合器',
        text: '哎哟，又被扎了！艾多伦丛林4这帮没长眼的树丛蝎子，路过就拿尾巴戳我外壳，快帮我消灭 4 只！',
      },
      {
        kind: 'npc',
        actor: 'fusion-machine-417ebc09',
        speaker: '融合器',
        text: '反正赶走一批又会冒出来，哪天顺路随时再来清一轮，组合配方照给。',
      },
    ],
  },
  {
    // #348 独创性的开发（@ 暗精灵灵魂区域1）
    kind: 'create-offer-script',
    questId: 'quest-362',
    lines: [
      {
        kind: 'npc',
        actor: 'fusion-machine-390578f3',
        speaker: '融合器',
        text: '站住，活人！这片林子里的精灵从来没人用我，自我改造可不能停！去西边永恒之森4打翅膀粘液怪拿 3 个粘液怪之碎块，再去永恒之森2或3打树丛怪拿 3 个树丛怪物的枝干。',
      },
      {
        kind: 'npc',
        actor: 'fusion-machine-390578f3',
        speaker: '融合器',
        text: '多送几批料过来，组合配方管够，顺便帮我多介绍点客人啊。',
      },
    ],
  },
  {
    // #349 精灵的融合器（@ 雪之精灵部落）
    kind: 'create-offer-script',
    questId: 'quest-363',
    lines: [
      {
        kind: 'npc',
        actor: 'fusion-machine-0aa8ba92',
        speaker: '融合器',
        text: '别误会，我可不是在求你帮忙。白色山谷1、2和冰之要塞里散着红、灰、绿三种魔力结晶，你顺手各捡 3 个回来，省得碍眼。',
      },
      {
        kind: 'npc',
        actor: 'fusion-machine-0aa8ba92',
        speaker: '融合器',
        text: '伟大精灵的造物从不吝啬赏赐，每次备齐送来，组合配方随你拿。呵呵呵呵~',
      },
    ],
  },
  {
    // #350 混乱的管理员（@ 黄泉之关大厅）
    kind: 'create-offer-script',
    questId: 'quest-364',
    lines: [
      {
        kind: 'npc',
        speaker: '融合器',
        text: '唔……我原本叫什么来着？灵魂被束缚在这台$S融合器$B里久了，连自己的名字都一再模糊……',
      },
      {
        kind: 'npc',
        speaker: '融合器',
        text: '请去$R冥河之路2$B，从$R精灵战士们的遗骸$B中替我找回刻着名字的$R融合器管理员的项链$B。记忆总是反复消散，若你愿意再来帮忙，我只能以$R组合配方$B相赠。',
      },
    ],
  },
  {
    // #351 融合必须要安静（@ 宁静平原）
    kind: 'create-offer-script',
    questId: 'quest-365',
    lines: [
      {
        kind: 'npc',
        actor: 'fusion-machine-679fb40c',
        speaker: '融合器',
        text: '嘘，轻点走！踩着雪地咯吱响，吵得我静不下心！宁静平原的 3 只红眼狼和东边领悟之森的 4 只澳洲毒蛇更吵，快去让它们闭嘴！',
      },
      {
        kind: 'npc',
        actor: 'fusion-machine-679fb40c',
        speaker: '融合器',
        text: '什么时候又吵起来，你就随时再清一趟。组合配方归你，清静归我。',
      },
    ],
  },
  {
    // #352 危险的挑战（@ 神殿地下3层）
    kind: 'create-offer-script',
    questId: 'quest-366',
    lines: [
      {
        kind: 'npc',
        actor: 'fusion-machine-d14105d8',
        speaker: '融合器',
        text: '呼呼呼！这地下神殿正适合来一场惊人的大融合！去神殿地下3层找不完整的生命体弄 3 个不完整生命体的鞭毛，再去巡礼之路找被诅咒者弄 3 个被诅咒者的刀刃！',
      },
      {
        kind: 'npc',
        actor: 'fusion-machine-d14105d8',
        speaker: '融合器',
        text: '只要我这身铁皮还没冒烟散架，随时欢迎再送材料来，组合配方照单奉上！',
      },
    ],
  },
];
