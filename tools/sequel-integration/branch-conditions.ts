import type { StoryCondition } from '../../src/domain/content.ts';
import type { SequelBranchBlock, SequelChoiceOption } from '../warrior-viewer/sequel/types.ts';
import {
  bondAtLeast,
  bondAtMost,
  darknessAtLeast,
  humanityAtLeast,
  humanityAtMost,
  sequelFlag,
} from './world-bindings.ts';

function flagTrue(tag: string): StoryCondition {
  return { type: 'flag', flag: sequelFlag(tag), value: true };
}

function flagFalse(tag: string): StoryCondition {
  return { type: 'flag', flag: sequelFlag(tag), value: false };
}

function endingTrueCoreCondition(): StoryCondition {
  return {
    type: 'all',
    conditions: [
      flagTrue('mirror-accepted'),
      flagTrue('ch4-reach-for-kesar'),
      flagTrue('sword-reforged'),
      humanityAtLeast(5),
    ],
  };
}

export function endingDarkCondition(): StoryCondition {
  return {
    type: 'all',
    conditions: [darknessAtLeast(6), flagTrue('ch4-side-with-kesar')],
  };
}

export function endingWinterCondition(): StoryCondition {
  return {
    type: 'all',
    conditions: [
      { type: 'not', condition: endingDarkCondition() },
      bondAtMost(2),
    ],
  };
}

export function endingTrueCondition(): StoryCondition {
  return {
    type: 'all',
    conditions: [
      { type: 'not', condition: endingDarkCondition() },
      bondAtLeast(3),
      endingTrueCoreCondition(),
    ],
  };
}

export function endingBittersweetCondition(): StoryCondition {
  return {
    type: 'all',
    conditions: [
      { type: 'not', condition: endingDarkCondition() },
      bondAtLeast(3),
      { type: 'not', condition: endingTrueCoreCondition() },
    ],
  };
}

export const EXPECTED_SEQUEL_AUTHORED_FLAGS: readonly string[] = [
  sequelFlag('confessed-to-snow-elves'),
  sequelFlag('silent-to-snow-elves'),
  sequelFlag('acknowledged-sandstorm'),
  sequelFlag('silent-on-sandstorm'),
  sequelFlag('all-prisoners-saved'),
  sequelFlag('cindy-only'),
  sequelFlag('baskin-returned'),
  sequelFlag('baskin-left'),
  sequelFlag('orc-alliance-secured'),
  sequelFlag('yushia-promise-ch3'),
  sequelFlag('yushia-promise-silent'),
  sequelFlag('trust-ferozepne'),
  sequelFlag('distrust-ferozepne'),
  sequelFlag('sword-reforged'),
  sequelFlag('sword-reforged-humanity'),
  sequelFlag('sword-reforged-bond'),
  sequelFlag('belondo-killed-by-kiyan'),
  sequelFlag('belondo-killed-by-kaisal'),
  sequelFlag('belondo-trial'),
  sequelFlag('ch4-reach-for-kesar'),
  sequelFlag('ch4-let-kesar-fall'),
  sequelFlag('ch4-side-with-kesar'),
  sequelFlag('ending-true'),
  sequelFlag('ending-bittersweet'),
  sequelFlag('ending-dark'),
  sequelFlag('ending-winter'),
];

const CONDITION_KEY_BUILDERS: Readonly<Record<string, () => StoryCondition>> = {
  'darkness-at-least-3': () => darknessAtLeast(3),
  'orc-alliance-secured': () => flagTrue('orc-alliance-secured'),
  'red-hat-spared': () => flagTrue('red-hat-spared'),
  'baskin-returned': () => flagTrue('baskin-returned'),
};

export function resolveConditionKey(key: string): StoryCondition {
  const builder = CONDITION_KEY_BUILDERS[key.trim()];
  if (!builder) {
    throw new Error(`续篇编译器无法识别结构化条件键：「${key}」`);
  }
  return builder();
}

const BRANCH_CONDITION_BUILDERS: Readonly<Record<string, () => StoryCondition>> = {
  '在「沉默的部落」中选择「他们是追着我来的。」': () => flagTrue('confessed-to-snow-elves'),
  '前期「完成的治疗药」中选择向鑫迪坦白自己是黑暗教团的人': () => flagTrue('cindy-truth'),
  '前期「走私用秘密洞穴」选择打晕贝恩（留其活口）': () => flagTrue('bane-spared'),
  '前期「刺杀盗贼团首领」选择放过红帽盗贼团头领': () => flagTrue('red-hat-spared'),
  '第一章「营地里的俘虏」选择救出全部艾伦尼俘虏': () => flagTrue('all-prisoners-saved'),
  '前期「去找费罗赛普妮」选择如实上报多巴洛克的清剿令': () => flagTrue('purge-warned'),
  '前期「分毫之差」对厨师 罗飞选择了逼供': () => flagTrue('rofi-threatened'),
  '第一章「沙暴」中正面承认过去的自己': () => flagTrue('acknowledged-sandstorm'),
  '前期「分毫之差」付钱买路并在「赎罪的配方」得知审问院暗哨更换新徽': () => flagTrue('rofi-bribed'),
  '前期「寻找被忘却的某物」回应尤希娅告白选择了「我不知道什么是喜欢……但我不会离开」': () => flagTrue('confession-accepted'),
  '若前期「寻找被忘却的某物」回应过尤希娅的告白（人心线）': () => flagTrue('confession-accepted'),
  '若前期「最具威胁的对手」面对自身镜像时选择了「承认它也是我」': () => flagTrue('mirror-accepted'),
  '若玩家此前已完成原版支线「历史学家」': () => ({ type: 'quest', quest: 'quest-360', status: 'completed' }),
  '若在「不速之客」选择了信任费罗赛普妮': () => flagTrue('trust-ferozepne'),
  '若前期「去找费罗赛普妮」如实上报了清剿令（雷顿未在第二章被俘重伤）': () => flagTrue('purge-warned'),
  '若在「教主的结局」中退开一步，让凯萨尔亲手报仇': () => flagTrue('belondo-killed-by-kaisal'),
  '若在「教主的结局」中选择留贝伦多活口审问': () => flagTrue('belondo-trial'),
  '若在「双手的回应」做出了护她周全的承诺': () => flagTrue('yushia-promise-ch3'),
  '已完成可选大支线「骨之兽人的王」': () => flagTrue('orc-alliance-secured'),
  '第一章「营地里的俘虏」选择全救俘虏': () => flagTrue('all-prisoners-saved'),
  '情义值达到助阵门槛（情义 ≥ 3）': () => bondAtLeast(3),
  '第二章选择送贝思金回家': () => flagTrue('baskin-returned'),
  '到场盟友充足（情义值高于存续底线，情义 ≥ 3）': () => bondAtLeast(3),
  '「人心」达到高门槛（人心 ≥ 5）': () => humanityAtLeast(5),
  '沃尔达克、红帽盗贼团头领或艾伦尼先遣队至少一路在场': () => ({
    type: 'any',
    conditions: [
      flagTrue('orc-alliance-secured'),
      flagTrue('red-hat-spared'),
      flagTrue('all-prisoners-saved'),
    ],
  }),
  '情义值足够（情义 ≥ 3），外围盟友接管大道防线': () => bondAtLeast(3),
  '情义值足够（情义 ≥ 3），艾丽恩已随鑫迪推进至礼堂外廊': () => bondAtLeast(3),
  '在「坠落的兄长」选择「站到哥哥一边」': () => flagTrue('ch4-side-with-kesar'),
  '在「坠落的兄长」选择「向哥哥伸出手」': () => flagTrue('ch4-reach-for-kesar'),
  '第一优先级：暗 ≥ 6 且在「坠落的兄长」选择「站到哥哥一边」': endingDarkCondition,
  '第二优先级：未走暗线且情义严重不足（情义 ≤ 2，落入遗憾结局「滞停之冬」）': endingWinterCondition,
  '第三优先级：同时满足三项可变真结局硬条件（镜像承认黑暗 + 向哥哥伸手 + 人心 ≥ 5，搭配主线已重铸誓约古剑）': endingTrueCondition,
  '第一优先级分流：暗线结局「最后的王」（暗 ≥ 6 且站边凯萨尔，不受低情义限制）': endingDarkCondition,
  '第二优先级分流：遗憾结局「滞停之冬」（未走暗线且情义 ≤ 2，无主黑潮冲垮防线）': endingWinterCondition,
  '第三优先级分流：真结局「海滩之约」（镜像承认黑暗 + 向哥哥伸手 + 人心 ≥ 5，搭配主线已铸誓约古剑）': endingTrueCondition,
  '此前在「坠落的兄长」选择「向哥哥伸出手」，但缺少承认镜像或人心不足 5': () => ({
    type: 'all',
    conditions: [
      flagTrue('ch4-reach-for-kesar'),
      {
        type: 'any',
        conditions: [flagFalse('mirror-accepted'), humanityAtMost(4)],
      },
    ],
  }),
};

export function resolveBranchCondition(block: Pick<SequelBranchBlock, 'condition' | 'conditionKey'>): StoryCondition {
  if (block.conditionKey) {
    return resolveConditionKey(block.conditionKey);
  }
  const key = block.condition.trim();
  const builder = BRANCH_CONDITION_BUILDERS[key];
  if (!builder) {
    throw new Error(`续篇编译器无法识别分支条件文案：「${block.condition}」`);
  }
  return builder();
}

export function resolveChoiceOptionFlags(option: SequelChoiceOption): string[] {
  const tags: string[] = [];
  if (option.flagTag) tags.push(option.flagTag);
  if (option.extraFlagTags) tags.push(...option.extraFlagTags);
  return [...new Set(tags.map(tag => sequelFlag(tag)))];
}
