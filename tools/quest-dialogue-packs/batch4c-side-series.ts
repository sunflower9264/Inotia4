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
        text: '嘿，那边的新面孔！看你身手不错，要不要替我们$S巴文迪猎人公会$B帮个忙啊？',
      },
      {
        kind: 'npc',
        text: '最近$R哈怒恩丛林$B一带冒出了$R盐酸粘液怪$B和$R饥饿的狼首领$B，闹得挺凶的呢。要是能把它们除掉再回来找我，这双猎人长靴和酬劳就送给你啦~',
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
        text: '呼……这鬼天气热得连靴底都快烤焦了，偏偏$R哈肯沙漠$B到$R哥布林根据地$B这一带的洞窟里，又冒出一堆难缠的家伙呢。',
      },
      {
        kind: 'npc',
        text: '我实在热得走不动了，能帮公会去把那几个棘手的家伙除掉吗？都解决以后，直接去$R绿洲$B找$S多尔$B拿报酬吧。',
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
        text: '噢~刚从沙漠那边过来吧，身手看起来不错嘛。卡姆兰外头有两头挡着商路的怪物，我们正缺人手去解决呢。',
      },
      {
        kind: 'npc',
        text: '$R卡姆兰南部$B的$R死亡之蝎$B，还有$R卡姆兰荒野$B里的$R刺猬仙人掌$B，要是能替我除掉它们，回村我就把这把猎人长剑和报酬交给你哦。',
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
        text: '咳咳……不好意思啊，我这气管实在受不了矿洞里的灰尘，可$R矿山地下$B深处最近闹得太凶了。',
      },
      {
        kind: 'npc',
        text: '听说地下二到四层盘踞着$R扎克$B、$R永恒饥饿之蛆虫$B和$R钢铁魔箱怪$B呢。能拜托你下去把它们除掉吗？办完回矮人部落找我就行。',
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
        text: '哎呀，总算看到个活人了！呆在这冷清的神殿里半天见不着人影，真是闷坏了呢……',
      },
      {
        kind: 'npc',
        text: '对了，从$R钢之兽人沼泽$B、$R霍尔干峡谷$B一路到$R悲鸣要塞$B和$R被污染的神殿$B，近来冒出了好几个凶狠的怪物头目。能帮我把它们都解决掉吗？办完记得回来找我聊天啊！',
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
        text: '哦，看你一脸沉着的样子，身手一定很厉害吧？$R德罗斯洞穴$B和$R德罗斯湿地$B一带最近冒出了三只难缠的怪物头目呢。',
      },
      {
        kind: 'npc',
        text: '要是能帮公会把它们除掉，再回$R潘德利村$B来找我，我一定会准备丰厚的酬劳哦！',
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
        text: '好久不见啊！如今$R哈怒恩丛林$B深处和$R贝勒塞教团修道院$B又不太平了，冒出来几个特别棘手的家伙呢。',
      },
      {
        kind: 'npc',
        text: '要是你有空，帮公会把林子和修道院里那三个闹事的家伙收拾掉吧。办完回来找我，这枚猎人公会的勋章就送给你！',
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
        text: '打起仗来之后，从$R比奥利安草原$B到$R艾多伦关口$B一路都乱了套，连$R亡者的迷宫$B和$R烽火台$B都盘踞着不少凶悍的家伙呢。',
      },
      {
        kind: 'npc',
        text: '这些家伙可都不好对付啊。要是能帮我们一一解决掉，之后直接去$R艾多伦丛林1$B找$S克莱伊$B就行，酬劳他早就替你备好了。',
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
        text: '哦，你就是最近在公会里大名鼎鼎的那位吧？眼下$R黑帽盗贼团宿舍$B、$R眼球怪栖息地$B和$R德普尼恩西部$B有几个难缠的家伙，一直没人治得了呢。',
      },
      {
        kind: 'npc',
        text: '要是能把它们都解决掉，再回$R罗尼恩村$B来找我，公会的报酬一定会让你满意的哦~',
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
        text: '哎呀，这片$R永恒之森$B绕得人晕头转向的，我和搭档$S平陀$B也走散了……林子深处和$R暗精灵灵魂区域$B的怪物又那么凶，我一个人实在不敢硬闯啊。',
      },
      {
        kind: 'npc',
        text: '能不能请你帮忙除掉林子里和灵魂区域那几个厉害的家伙呢？办完之后去$R永恒之森6$B找$S平陀$B拿报酬吧，也帮我问问他找到出路没有啊！',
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
        text: '嘿嘿，总算遇上同样身手不凡的人类了呢！这片雪原深处有三个特别凶狠的家伙，光靠我一个人可对付不了啊。',
      },
      {
        kind: 'npc',
        text: '$R清霜平原$B、$R冰之要塞$B还有$R净化之洞$B里那三头怪物都不好惹，要是能帮我把它们除掉，回部落找我拿报酬吧！',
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
        text: '没想到大雾笼罩的村子里，还能遇上像你这样的好手啊。',
      },
      {
        kind: 'npc',
        text: '$R浓雾森林$B、$R旧宅$B还有$R封印地下城$B深处藏着三个难缠的家伙呢。要是能把它们都收拾掉再回来找我，我就把这顶前任猎手之头盔送给你吧！',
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
        text: '滋滋！去黑暗教团的仓库帮我捡 5 个铁块来，我给你样好东西。',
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
        text: '虚弱仙人掌就在哈肯沙漠5，椰子树果实去绿洲地上就能捡到。拿来就送你组合配方噢。',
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
        text: '嘎吱……底座又松了！快去$R被污染的神殿地下2层$B帮我找回$R融合器固定装置$B。',
      },
      {
        kind: 'npc',
        speaker: '融合器',
        text: '老毛病隔阵子就会犯，只要帮我修好，我就送你$R组合配方$B当酬劳。',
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
        text: '我打算给自己升个级。去比奥利安草原7找草原乌龟拿 3 个龟壳，再去卢安克峡谷1找峡谷火熊拿 3 个胆囊回来吧。',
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
        text: '喂，等一下！我正打算进行自我改造，还缺两样材料呢。去西边$R永恒之森4$B找翅膀粘液怪弄 3 个粘液怪之碎块，再去$R永恒之森2、3$B找树丛怪弄 3 个树丛怪物的枝干回来吧。',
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
        text: '哼，凡人，能帮伟大的精灵造物跑腿可是你的荣幸哦。去$R白色山谷1、2$B和$R冰之要塞$B把红、灰、绿三种魔力结晶各带 3 个回来吧，反正我也没强求你。',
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
        text: '请去$R冥河之路2$B，从$R精灵战士们的遗骸$B里替我找回刻着我名字的$R项链$B吧。我的记忆总是反复消散，只要你肯帮忙，我会拿$R组合配方$B报答你。',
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
        text: '吵死了，静不下心来！宁静平原的 3 只红眼狼和东边领悟之森的 4 只澳洲毒蛇闹个不停，快去让它们闭嘴！',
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
        text: '呼呼呼！这地下神殿正适合来一场惊人的大融合！去神殿地下3层找不完整生命体弄 3 个不完整生命体的鞭毛，再去巡礼之路找被诅咒者弄 3 个被诅咒者的刀刃！',
      },
    ],
  },
];
