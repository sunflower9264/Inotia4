import assert from 'node:assert/strict';
import { stageSnapshot } from './helpers/story-stage.ts';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {Session} from '../src/domain/session.ts';
import {StoryRuntime} from '../src/domain/story-runtime.ts';
import {parseCampaign} from '../src/application/content-validation.ts';
const campaign=parseCampaign(JSON.parse(readFileSync(new URL('../public/content/campaign.json',import.meta.url),'utf8')));

test('the native uniform event registers Gunther at the native location and later unregistering removes him',async()=>{
  const session=new Session(campaign),quest=campaign.quests.find(quest=>quest.id==='quest-18')!;
  const placement=campaign.placements.find(placement=>placement.actor===quest.giver)!;
  assert.deepEqual([placement.map,placement.x,placement.y],['training-dungeon-one',104,488]);
  assert.equal(session.visible(placement),false);
  const trackedEvents=campaign.events.filter(event=>event.id==='event-10'||event.id==='event-49');
  const createRuntime=(target:Session)=>new StoryRuntime({...campaign,events:trackedEvents},{async prepare(){},capture:()=>target.captureState(),
    async present(node){const stage=node.presentation.find(action=>action.type==='stage');return stage?{stage:stageSnapshot(stage)}:{};},async finish(){},
    currentMap:()=>target.storyWorld.currentLocation?.map,
    apply:commit=>target.applyStoryCommands(commit.commands,commit.checkpoint),commit:commit=>target.adoptRuntime(commit.checkpoint),rollback:snapshot=>target.restoreState(snapshot as ReturnType<Session['captureState']>),
    evaluate:(condition)=>target.evaluateCondition(condition)});
  const runtime=createRuntime(session);
  await runtime.start('event-10','event-10');
  assert.equal(session.visible(placement),true);
  const projected=session.storyWorld.projectEntities(placement.map,[placement]).filter(entity=>session.visible(entity));
  assert.equal(projected.filter(entity=>entity.actor===quest.giver).length,1);
  assert.ok(session.forActor(quest.giver!).some(candidate=>candidate.id===quest.id));
  const restored=new Session(campaign);restored.restoreState(session.captureState());
  assert.equal(restored.visible(placement),true);
  const restoredRuntime=createRuntime(restored);
  restoredRuntime.restore(restored.runtimeState);
  await restoredRuntime.start('event-49','event-49');
  assert.equal(restored.visible(placement),false);
  assert.equal(restored.storyWorld.projectEntities(placement.map,[placement]).filter(entity=>restored.visible(entity)).some(entity=>entity.actor===quest.giver),false);
});

test('a registered location moves an existing map actor without creating a second colliding instance',()=>{
  const session=new Session(campaign);
  const base={id:'native-elder',actor:'elder',authority:'static' as const,x:24,y:24};
  session.storyWorld.apply({kind:'place',entity:{id:'quest-npc-located-elder',actor:'elder',authority:'registered',map:'village',x:72,y:40}});
  const projected=session.storyWorld.projectEntities('village',[base]);
  assert.deepEqual(projected.map(entity=>[entity.id,entity.x,entity.y]),[['quest-npc-located-elder',72,40]]);
  assert.deepEqual(session.storyWorld.projectEntities('another-village',[base]),[base]);
  session.storyWorld.apply({kind:'remove',id:'quest-npc-located-elder'});
  assert.deepEqual(session.storyWorld.projectEntities('village',[base]),[base]);
});
