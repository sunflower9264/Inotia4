import assert from 'node:assert/strict';
import test from 'node:test';
import type { StoryNodeCommit, StoryRuntimeSnapshot } from '../src/domain/story-runtime.ts';
import type { StoryCommand } from '../src/domain/story-graph.ts';
import { storyCommitCommands } from '../src/domain/story-commit.ts';
import { StoryWorldState } from '../src/domain/story-world.ts';
import { newStorySession } from '../src/domain/story-class.ts';
import type { Campaign } from '../src/domain/campaign.ts';
import { stageSnapshot } from './helpers/story-stage.ts';
import { headlessContent } from './helpers/story-playthrough.ts';

const emptyCheckpoint = (): StoryRuntimeSnapshot => ({
  version: 2,
  sequence: 0,
  runs: [],
  completedEvents: [],
  handledOccurrences: [],
  encounterResults: [],
  pendingOccurrences: [],
  occurrenceSequences: [],
});

function commit(commands: StoryCommand[], stage: StoryNodeCommit['stage']): StoryNodeCommit {
  return { commands, checkpoint: emptyCheckpoint(), node: { script: 'test', node: 'n1' }, runId: 'run-1', stage };
}

function companionCampaign(): Campaign {
  const campaign = structuredClone(headlessContent.campaign);
  campaign.scripts['companion-visibility'] = {
    owner: { kind: 'event', event: 'companion-visibility' },
    entry: 'stage',
    nodes: [{
      id: 'stage',
      presentation: [{
        type: 'stage',
        map: 'starter-town',
        x: 216,
        y: 264,
        facing: 'north',
        playerVisible: true,
        cast: [{
          id: 'ally',
          actor: 'cast-ally-actor',
          characterId: 'npc-ally',
          memberId: 'story-ally-scout',
          x: 232,
          y: 264,
          facing: 'south',
          visible: true,
        }],
      }],
      commands: [],
      exit: { type: 'end' },
    }],
  };
  return campaign;
}

function companionSession() {
  const { world, items, battle, stats, storyClasses, companions } = headlessContent;
  const campaign = companionCampaign();
  return newStorySession(
    campaign,
    world.actors[campaign.start.actor],
    storyClasses.classes[0]!,
    items,
    stats,
    battle,
    companions,
  );
}

test('stage cast commit does not emit remove-character world commands or permanent absence flags', () => {
  const stage = stageSnapshot({
    type: 'stage',
    map: 'starter-town',
    x: 216,
    y: 264,
    facing: 'north',
    playerVisible: true,
    cast: [{
      id: 'ally',
      actor: 'cast-ally-actor',
      characterId: 'npc-ally',
      memberId: 'story-ally-scout',
      x: 232,
      y: 264,
      facing: 'south',
      visible: true,
    }],
  });
  const state = new StoryWorldState();
  const commands = storyCommitCommands(commit([], stage), state, []);
  assert.equal(
    commands.some(command => command.type === 'world' && command.command.kind === 'remove-character'),
    false,
    '舞台提交不再写入 remove-character 世界命令',
  );
  for (const command of commands) if (command.type === 'world') state.apply(command.command);
  assert.equal(state.flagIds.size, 0, 'StoryWorldState.flags 保持为空');
});

test('in-party story companion hides map NPC copies by characterId and actor, and party leave restores them', () => {
  const map = 'starter-town';
  const session = companionSession();
  const characterCopy = { id: 'story-character-npc-ally', actor: 'npc-copy', characterId: 'npc-ally', authority: 'story' as const };
  const registeredCopy = { id: 'registered-npc-ally', actor: 'npc-copy', characterId: 'npc-ally', authority: 'registered' as const };
  const staticCopy = { id: 'static-npc-ally', actor: 'npc-copy', characterId: 'npc-ally', authority: 'static' as const };
  const castActorCopy = { id: 'cast-actor-copy', actor: 'cast-ally-actor', authority: 'static' as const };
  const storyDefinitionActorCopy = { id: 'definition-actor-copy', actor: 'ally-scout', authority: 'static' as const };
  const sameActorOtherCharacter = { id: 'same-actor-other', actor: 'cast-ally-actor', characterId: 'npc-other', authority: 'static' as const };
  const bystander = { id: 'guide', actor: 'npc-guide', characterId: 'npc-guide', authority: 'static' as const };

  assert.equal(session.isActorVisible(map, characterCopy), true, '入队前 characterId 副本可见');
  assert.equal(session.isActorVisible(map, registeredCopy), true);
  assert.equal(session.isActorVisible(map, staticCopy), true);
  assert.equal(session.isActorVisible(map, castActorCopy), true, '入队前 cast actor 副本可见');
  assert.equal(session.isActorVisible(map, storyDefinitionActorCopy), true, '入队前剧情伙伴定义 actor 副本可见');
  assert.equal(session.isActorVisible(map, sameActorOtherCharacter), true);
  assert.equal(session.isActorVisible(map, bystander), true);

  session.applyStoryCommands([{ type: 'party-join', companion: 'ally-scout' }]);
  assert.ok(session.party?.get('story-ally-scout'), '斥候同伴应已入队');
  assert.equal(session.isActorVisible(map, characterCopy), false, '在队期间隐藏同 characterId 的剧情副本');
  assert.equal(session.isActorVisible(map, registeredCopy), false, '在队期间隐藏同 characterId 的登记副本');
  assert.equal(session.isActorVisible(map, staticCopy), false, '在队期间隐藏同 characterId 的静态副本');
  assert.equal(session.isActorVisible(map, castActorCopy), false, '在队期间隐藏 cast 中同 actor 的副本');
  assert.equal(session.isActorVisible(map, storyDefinitionActorCopy), false, '在队期间隐藏剧情伙伴定义同 actor 的副本');
  assert.equal(session.isActorVisible(map, sameActorOtherCharacter), true, '同 actor 但不同 characterId 的无关 NPC 保持可见');
  assert.equal(session.isActorVisible(map, bystander), true, '不影响无关 NPC');
  assert.equal(
    [...session.storyWorld.flagIds].some(flag => flag.includes('absent-actor') || flag.includes('permanently-cleared')),
    false,
    '声明式隐藏不得向 StoryWorldState.flags 写入任何缺席标记',
  );

  session.applyStoryCommands([{ type: 'party-leave', companion: 'ally-scout' }]);
  assert.equal(session.party?.get('story-ally-scout'), undefined, '斥候同伴应已离队');
  assert.equal(session.isActorVisible(map, characterCopy), true, '离队后剧情副本恢复显示');
  assert.equal(session.isActorVisible(map, registeredCopy), true, '离队后登记副本恢复显示');
  assert.equal(session.isActorVisible(map, staticCopy), true, '离队后静态副本恢复显示');
  assert.equal(session.isActorVisible(map, castActorCopy), true);
  assert.equal(session.isActorVisible(map, storyDefinitionActorCopy), true);
  assert.equal(
    [...session.storyWorld.flagIds].some(flag => flag.includes('absent-actor') || flag.includes('permanently-cleared')),
    false,
    '离队后 StoryWorldState.flags 仍为空',
  );
});
