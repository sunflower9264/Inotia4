import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {auditStoryActors} from '../tools/audit-story-actors.ts';

const baseline=JSON.parse(readFileSync(new URL('./fixtures/story-actor-ledger.json',import.meta.url),'utf8'));
const report=auditStoryActors();
const UPDATE_HINT='node tools/audit-story-actors.ts --update';

test('the story actor identity ledger matches the recorded baseline',()=>{
  assert.equal(report.schema,baseline.schema);
  assert.equal(
    report.sourceHash,
    baseline.sourceHash,
    `campaign.json / world.json / maps 源内容已变化，必须显式更新台账基线：${UPDATE_HINT}`,
  );
  assert.deepEqual(report.summary,baseline.summary);
  assert.equal(report.identity.characterOnly,baseline.expected.characterOnly);
  assert.equal(report.identity.templates.length,baseline.expected.templates);
  assert.equal(report.identity.explicitWorldRefs,baseline.expected.explicitWorldRefs);
  assert.equal(report.places.uniqueIds,baseline.expected.placeIds);
  assert.equal(report.reportHash,baseline.reportHash,`身份台账变化时必须显式更新基线：${UPDATE_HINT}`);
});

test('the story actor identity ledger holds its hard invariants',()=>{
  assert.deepEqual(report.identity.multipleSelectors,[],'演员不得同时使用多个实例选择器');
  assert.deepEqual(report.places.duplicateAcrossMaps,[],'同一摆放 ID 不得出现在多张地图');
  assert.deepEqual(report.places.duplicateCharacterIds,[],'同一摆放 ID 不得对应多个角色');
  assert.deepEqual(report.ambiguous,[],'演员引用不得有歧义');
});
