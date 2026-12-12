import assert from 'node:assert/strict';
import { stageSnapshot } from './helpers/story-stage.ts';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import type {Campaign} from '../src/domain/campaign.ts';
import {type StoryStage} from '../src/domain/story-performance.ts';
import {resolveStoryScene} from '../src/domain/story-scene.ts';

const read=<T>(name:string):T=>JSON.parse(readFileSync(new URL('../public/content/'+name+'.json',import.meta.url),'utf8'));
const published=read<Campaign>('campaign');
const stages=(event:number)=>published.scripts['event-'+event].nodes.flatMap(node=>node.presentation).filter(action=>action.type==='stage');

test('a stage uses the prepared source scene map and a later stage switches only after its map is prepared',()=>{
  const declaration=stages(371)[0];assert.ok(declaration.map);
  const actual:StoryStage={type:'stage',map:declaration.map,x:264,y:232,facing:'south',playerVisible:true,cast:[]};
  assert.equal(resolveStoryScene(declaration,stageSnapshot(actual).scene).map,declaration.map);
  const destination=stages(402).find(stage=>stage.map==='elven-sanctuary-entrance-36976f1d'&&stage.resetActors);assert.ok(destination);
  assert.equal(resolveStoryScene(destination,stageSnapshot(actual).scene).map,actual.map,'旧地图缓存不会把舞台带到新图');
  const prepared=stageSnapshot({...actual,map:destination.map}).scene;
  assert.equal(prepared.map,destination.map);
  assert.equal(resolveStoryScene(destination,prepared).map,destination.map,'为目标图准备好 source 后才切过去');
});
