import type { Campaign } from '../../src/domain/campaign.ts';
import type { WorldIndex } from '../../src/domain/content.ts';
import type { StoryNode } from '../../src/domain/story-graph.ts';
import {
  faceDir,
  fxOn,
  hasNode,
  narrate,
  panTo,
  requireNode,
  requireScript,
  speak,
  upsertNode,
  walkTo,
  type PresentationAction,
} from './early-hooks-utils.ts';

const RED_HAT_BOSS_ACTOR = 'redhood-bandits-boss-5083cde5';
const RED_HAT_RAIDER_ACTOR = 'story-redhood-bandits-de7270e6';

function assertNoRedHatBossResidue(scriptId: string, presentation: readonly PresentationAction[]): void {
  for (const action of presentation) {
    if (action.type === 'stage') {
      if (action.cast.some(member => member.id === RED_HAT_BOSS_ACTOR || member.actor === RED_HAT_BOSS_ACTOR)) {
        throw new Error(`早中期抉择补丁失败：${scriptId} 单人分支舞台仍残留红帽头领`);
      }
    } else if (action.type === 'dialogue') {
      if (action.actor === RED_HAT_BOSS_ACTOR || action.speaker.includes('头领')) {
        throw new Error(`早中期抉择补丁失败：${scriptId} 单人分支对白仍残留红帽头领`);
      }
    } else if ('target' in action && action.target === RED_HAT_BOSS_ACTOR) {
      throw new Error(`早中期抉择补丁失败：${scriptId} 单人分支动作 ${action.type} 仍指向红帽头领`);
    }
  }
}

function patchEvent141PrisonEscape(campaign: Campaign, world: WorldIndex, killedFlag: string): string {
  const scriptId = 'event-141';
  const script = requireScript(campaign, scriptId);
  const scene10 = requireNode(script, scriptId, 'scene-10');
  const scene11 = requireNode(script, scriptId, 'scene-11');

  const joinId = 'hook-2-prison-join';
  const originalExit = hasNode(script, joinId)
    ? structuredClone(requireNode(script, scriptId, joinId).exit)
    : structuredClone(scene11.exit);

  scene10.exit = {
    type: 'branch',
    condition: { type: 'flag', flag: killedFlag, value: true },
    then: { script: scriptId, node: 'hook-2-prison-solo' },
    otherwise: { script: scriptId, node: 'scene-11' },
  };
  scene11.exit = { type: 'next', target: { script: scriptId, node: joinId } };

  const map = 'underground-prison-guardpost-358b2781';
  const guardActor = 'story-arnen-soldier-4d35dd27';
  const downedActor = 'story-arnen-soldier-0fb89870';
  const soloNode: StoryNode = {
    id: 'hook-2-prison-solo',
    presentation: [
      {
        type: 'stage',
        map,
        x: 120,
        y: 136,
        facing: 'south',
        playerVisible: true,
        cast: [
          { id: 'story-arnen-soldier-4d35dd27-69', actor: guardActor, characterId: 'npc-69', x: 152, y: 264, facing: 'east', visible: false },
          { id: 'story-arnen-soldier-4d35dd27-70', actor: guardActor, characterId: 'npc-70', x: 232, y: 216, facing: 'east', visible: false },
          { id: downedActor, actor: downedActor, characterId: 'npc-189', x: 216, y: 264, facing: 'south', visible: false },
          { id: 'prison-f26f4821', actor: 'prison-f26f4821', binding: 'world', characterId: 'npc-95', x: 2048, y: 2048, facing: 'south', visible: false, unpositioned: true, inheritPosition: true, worldEntityId: 'prison-f26f4821-006', authority: 'static' },
          { id: 'prison-f26f4821-2', actor: 'prison-f26f4821', binding: 'world', characterId: 'npc-95', x: 2048, y: 2048, facing: 'south', visible: false, unpositioned: true, inheritPosition: true, worldEntityId: 'prison-f26f4821-007', authority: 'static' },
        ],
      },
      { type: 'appear', target: 'player', mode: 'reuse', x: 120, y: 136, facing: 'south' },
      faceDir('player', 'south'),
      { type: 'appear', target: 'story-arnen-soldier-4d35dd27-69', mode: 'reuse', x: 152, y: 264, facing: 'south' },
      { type: 'appear', target: 'story-arnen-soldier-4d35dd27-70', mode: 'reuse', x: 232, y: 216, facing: 'south' },
      faceDir('story-arnen-soldier-4d35dd27-69', 'east'),
      faceDir('story-arnen-soldier-4d35dd27-70', 'east'),
      { type: 'camera', target: 'player', motion: 'cut' },
      { type: 'fade', opacity: 0, color: 0, durationMs: 600 },
      fxOn('player', 'story-thought'),
      speak(world, 'kiyan', '凯恩', '$G（被关在这种地方……虽然知道圣女在村西的安全住宅，可是现在也只能靠自己想办法出去了。）$B'),
      panTo('story-arnen-soldier-4d35dd27-69'),
      speak(world, guardActor, '艾伦尼士兵', '上面刚传话过来，安全住宅外头抽调了一批人去换防，这边就留我们两个盯着里面呢。'),
      speak(world, guardActor, '艾伦尼士兵', '喂，里面那个，安分点，别装死！'),
      walkTo('story-arnen-soldier-4d35dd27-69', 184, 248),
      faceDir('story-arnen-soldier-4d35dd27-69', 'north'),
      walkTo('player', 168, 200),
      faceDir('player', 'south'),
      speak(world, 'kiyan', '凯恩', '……钥匙送上门了。'),
      { type: 'fade', opacity: 1, color: 0, durationMs: 400 },
      { type: 'leave', target: 'prison-f26f4821' },
      { type: 'leave', target: 'prison-f26f4821-2' },
      { type: 'leave', target: 'story-arnen-soldier-4d35dd27-69' },
      { type: 'leave', target: 'story-arnen-soldier-4d35dd27-70' },
      { type: 'appear', target: downedActor, mode: 'create', x: 216, y: 264, facing: 'south' },
      { type: 'appear', target: downedActor, mode: 'create', x: 248, y: 296, facing: 'east' },
      walkTo('player', 168, 264),
      faceDir('player', 'south'),
      { type: 'camera', target: 'player', motion: 'cut' },
      { type: 'fade', opacity: 0, color: 0, durationMs: 400 },
      narrate('你趁狱卒靠近牢门时将其制伏，夺下钥匙与哨所暗道图，自行脱困。'),
      speak(world, 'kiyan', '凯恩', '村子西部的安全住宅……趁换防空隙，现在就过去。'),
    ],
    commands: [],
    exit: { type: 'next', target: { script: scriptId, node: joinId } },
  };

  upsertNode(script, soloNode);
  upsertNode(script, { id: joinId, presentation: [], commands: [], exit: originalExit });
  return scriptId;
}

function deriveEvent142SoloPresentation(
  basePresentation: readonly PresentationAction[],
  world: WorldIndex,
): PresentationAction[] {
  const leadRaider = 'story-redhood-bandits-de7270e6-278';
  const result: PresentationAction[] = [];
  let replacedEffect = false;
  let insertedRaiderShout = false;
  let replacedKiyanAside = false;

  for (const raw of basePresentation) {
    const action = structuredClone(raw);
    if (action.type === 'stage') {
      action.cast = action.cast.filter(member => member.id !== RED_HAT_BOSS_ACTOR);
      result.push(action);
      continue;
    }
    if ((action.type === 'appear' || action.type === 'face' || action.type === 'leave') && action.target === RED_HAT_BOSS_ACTOR) {
      continue;
    }
    if (action.type === 'camera' && action.target === RED_HAT_BOSS_ACTOR) {
      action.target = leadRaider;
      result.push(action);
      continue;
    }
    if (action.type === 'effect' && action.target === RED_HAT_BOSS_ACTOR) {
      action.target = leadRaider;
      action.effect = 'story-anger';
      replacedEffect = true;
      result.push(action);
      continue;
    }
    if (action.type === 'wait' && replacedEffect && !insertedRaiderShout) {
      result.push(action);
      result.push(speak(world, RED_HAT_RAIDER_ACTOR, '红帽盗贼团', '替老大报仇！把贝恩囤的粮食全都抢光！冲进去！'));
      insertedRaiderShout = true;
      continue;
    }
    if (action.type === 'dialogue' && action.actor === 'kiyan' && action.text.includes('这么快就行动了吗')) {
      result.push(speak(world, 'kiyan', '凯恩', '$G（红帽盗贼团的余党趁乱攻进村子了...趁着这阵骚乱先离开这里吧。）$B'));
      replacedKiyanAside = true;
      continue;
    }
    result.push(action);
  }

  if (!replacedEffect || !insertedRaiderShout || !replacedKiyanAside) {
    throw new Error('早中期抉择补丁失败：event-142/scene-1 缺少生成单人分支所需的锚点动作');
  }
  assertNoRedHatBossResidue('event-142', result);
  return result;
}

function patchEvent142VillageRaid(campaign: Campaign, world: WorldIndex, killedFlag: string): string {
  const scriptId = 'event-142';
  const script = requireScript(campaign, scriptId);
  const scene1 = requireNode(script, scriptId, 'scene-1');

  script.entry = 'hook-2-ev142-check';
  upsertNode(script, {
    id: 'hook-2-ev142-check',
    presentation: [],
    commands: [],
    exit: {
      type: 'branch',
      condition: { type: 'flag', flag: killedFlag, value: true },
      then: { script: scriptId, node: 'hook-2-ev142-solo' },
      otherwise: { script: scriptId, node: 'scene-1' },
    },
  });
  upsertNode(script, {
    id: 'hook-2-ev142-solo',
    presentation: deriveEvent142SoloPresentation(scene1.presentation, world),
    commands: [],
    exit: structuredClone(scene1.exit),
  });
  return scriptId;
}

function deriveEvent147SoloPresentation(
  basePresentation: readonly PresentationAction[],
  world: WorldIndex,
): PresentationAction[] {
  const leadRaider = 'story-redhood-bandits-de7270e6-279';
  const result: PresentationAction[] = [];
  let seenLeadLeave = false;
  let replacedRetreat = false;
  let replacedAck = false;
  let replacedCornette = false;

  for (const raw of basePresentation) {
    const action = structuredClone(raw);
    if (action.type === 'stage') {
      const bossEntry = action.cast.find(member => member.id === RED_HAT_BOSS_ACTOR);
      const raiderEntry = action.cast.find(member => member.id === leadRaider);
      if (!bossEntry || !raiderEntry) {
        throw new Error('早中期抉择补丁失败：event-147/scene-6 舞台缺少红帽头领或替代成员');
      }
      action.cast = action.cast
        .filter(member => member.id !== leadRaider)
        .map(member =>
          member.id === RED_HAT_BOSS_ACTOR
            ? {
                id: leadRaider,
                actor: RED_HAT_RAIDER_ACTOR,
                binding: 'world' as const,
                characterId: raiderEntry.characterId,
                x: bossEntry.x,
                y: bossEntry.y,
                facing: bossEntry.facing,
                visible: false,
              }
            : member,
        );
      result.push(action);
      continue;
    }
    if (
      (action.type === 'appear' || action.type === 'face' || action.type === 'camera' || action.type === 'effect') &&
      action.target === RED_HAT_BOSS_ACTOR
    ) {
      action.target = leadRaider;
      result.push(action);
      continue;
    }
    if (action.type === 'leave' && (action.target === RED_HAT_BOSS_ACTOR || action.target === leadRaider)) {
      if (seenLeadLeave) continue;
      seenLeadLeave = true;
      action.target = leadRaider;
      result.push(action);
      continue;
    }
    if (action.type === 'dialogue') {
      if (action.actor === RED_HAT_BOSS_ACTOR && action.text.includes('这样应该差不多了吧')) continue;
      if (action.actor === RED_HAT_BOSS_ACTOR && action.text.includes('全部撤退')) {
        result.push(speak(world, RED_HAT_RAIDER_ACTOR, '红帽盗贼团', '东西抢够了，警卫快围过来了！撤回老巢！'));
        replacedRetreat = true;
        continue;
      }
      if (action.actor === RED_HAT_RAIDER_ACTOR && action.text.includes('遵命')) {
        result.push(speak(world, RED_HAT_RAIDER_ACTOR, '红帽盗贼团', '快撤！'));
        replacedAck = true;
        continue;
      }
      if (action.actor === 'story-cornette-db80543f' && action.text.includes('差不多')) {
        result.push(
          speak(
            world,
            'story-cornette-db80543f',
            '卡娜',
            '$G（盗贼团这阵骚乱太凑巧了……莫非是调虎离山？）$B&N鑫迪，圣女呢？',
          ),
        );
        replacedCornette = true;
        continue;
      }
    }
    result.push(action);
  }

  if (!replacedRetreat || !replacedAck || !replacedCornette) {
    throw new Error('早中期抉择补丁失败：event-147/scene-6 缺少生成单人分支所需的锚点对白');
  }
  assertNoRedHatBossResidue('event-147', result);
  return result;
}

function patchEvent147VillageRetreat(campaign: Campaign, world: WorldIndex, killedFlag: string): string {
  const scriptId = 'event-147';
  const script = requireScript(campaign, scriptId);
  const scene5 = requireNode(script, scriptId, 'scene-5');
  const scene6 = requireNode(script, scriptId, 'scene-6');

  scene5.exit = {
    type: 'branch',
    condition: { type: 'flag', flag: killedFlag, value: true },
    then: { script: scriptId, node: 'hook-2-ev147-solo' },
    otherwise: { script: scriptId, node: 'scene-6' },
  };
  upsertNode(script, {
    id: 'hook-2-ev147-solo',
    presentation: deriveEvent147SoloPresentation(scene6.presentation, world),
    commands: [],
    exit: structuredClone(scene6.exit),
  });
  return scriptId;
}

export function applyRedHatBanditAftermath(
  campaign: Campaign,
  world: WorldIndex,
  killedFlag: string,
): readonly string[] {
  return [
    patchEvent141PrisonEscape(campaign, world, killedFlag),
    patchEvent142VillageRaid(campaign, world, killedFlag),
    patchEvent147VillageRetreat(campaign, world, killedFlag),
  ];
}
