import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import type { Campaign } from '../src/domain/campaign.ts';
import type { EntityPlacement, WorldMap } from '../src/domain/content.ts';
import { placementMayBeInactive, resolveMapActors } from '../src/domain/map-placement.ts';
import { generateMapEntities } from '../src/domain/scene-visit.ts';
import { WorldEnemyRoster } from '../src/domain/world-enemies.ts';
import { parseCampaign } from '../src/application/content-validation.ts';
import { validateDeclarativeWorldContract } from '../src/application/story-reference-validation.ts';
import { headlessContent, playthrough } from './helpers/story-playthrough.ts';

function visibleMapActors(
  h: ReturnType<typeof playthrough>,
  mapId: string,
): EntityPlacement[] {
  const map = headlessContent.maps.get(mapId)!;
  const base = generateMapEntities(
    map,
    headlessContent.campaign,
    headlessContent.springs,
    h.session.hero?.level ?? 17,
    () => 0.5,
    entity => !placementMayBeInactive(entity),
  );
  const projected = h.session.storyWorld.projectEntities(
    mapId,
    resolveMapActors({
      base,
      map,
      campaign: headlessContent.campaign,
      active: entity => h.session.visible(entity),
    }),
    headlessContent.campaign.placements,
  );
  return projected.filter(entity => h.session.isActorVisible(mapId, entity) && h.session.visible(entity));
}

function activeCombatRoster(h: ReturnType<typeof playthrough>, mapId: string): WorldEnemyRoster {
  const map = headlessContent.maps.get(mapId)!;
  const enemyPlacements = (headlessContent.campaign.enemyPlacements ?? []).filter(entry => entry.map === mapId);
  const roster = new WorldEnemyRoster(h.session, map, enemyPlacements);
  roster.refresh();
  return roster;
}

function seededPlaythrough(seed: (h: ReturnType<typeof playthrough>) => void) {
  const bootstrap = playthrough();
  try {
    seed(bootstrap);
    const snapshot = bootstrap.session.captureState();
    return playthrough(snapshot);
  } finally {
    bootstrap.director.dispose();
  }
}

async function defeatEncounterSpawns(
  h: ReturnType<typeof playthrough>,
  mapId: string,
): Promise<void> {
  const roster = activeCombatRoster(h, mapId);
  const encounterSpawns = roster.spawns.filter(
    spawn => spawn.id.startsWith('story:') && roster.isPresent(spawn.id, spawn.enemyId),
  );
  assert.ok(encounterSpawns.length > 0, `地图 ${mapId} 当前没有存活的剧情遭遇敌怪`);
  for (const spawn of encounterSpawns) {
    h.session.enemyDefeated(spawn);
  }
  h.session.emit();
  await h.idle();
  await h.updateWorld(roster);
}

test('event-60 (werewolf-lair): hides story-npc-197 while waiting and restores after win or loss', async () => {
  const mapId = 'werewolf-lair-43f5b4c5';
  const h = seededPlaythrough(seed => {
    seed.session.adoptRuntime({
      ...seed.session.runtimeState,
      completedEvents: [...seed.session.runtimeState.completedEvents, 'event-59'],
    });
    assert.equal(seed.session.accept('quest-46'), true);
    seed.session.applyStoryCommands([{ type: 'travel', destination: { map: mapId, x: 312, y: 152, facing: 'west' } }]);
  });
  try {
    assert.equal(
      visibleMapActors(h, mapId).some(entity => entity.id === 'story-npc-197'),
      true,
      '开战前狼人 沃特 NPC 应可见',
    );

    await h.region('event-60');
    assert.equal(h.session.conditionContext().eventStatus('event-60'), 'waiting');
    assert.equal(
      visibleMapActors(h, mapId).some(entity => entity.id === 'story-npc-197'),
      false,
      'event-60 等待战斗期间不应同时存在两个狼人',
    );
    const roster = activeCombatRoster(h, mapId);
    assert.deepEqual(
      roster.enemies.map(enemy => enemy.enemyId),
      ['enemy-head-werewolf-1'],
    );

    await h.defeat('enemy-head-werewolf-1');
    await h.updateWorld(roster);
    assert.equal(h.session.conditionContext().eventStatus('event-61'), 'completed');
    assert.equal(
      visibleMapActors(h, mapId).some(entity => entity.id === 'story-npc-197'),
      true,
      '击败头目后且 event-67 未完成时沃特应恢复可见',
    );
  } finally {
    h.director.dispose();
  }

  const hLost = seededPlaythrough(seed => {
    seed.session.adoptRuntime({
      ...seed.session.runtimeState,
      completedEvents: [...seed.session.runtimeState.completedEvents, 'event-59'],
    });
    assert.equal(seed.session.accept('quest-46'), true);
    seed.session.applyStoryCommands([{ type: 'travel', destination: { map: mapId, x: 312, y: 152, facing: 'west' } }]);
  });
  try {
    await hLost.region('event-60');
    const enc = hLost.session.storyWorld.activeEncounters.find(candidate => candidate.map === mapId)!;
    assert.ok(enc);
    await hLost.director.encounterResult(enc.id, 'lost', `result:${enc.id}:lost`);
    await hLost.idle();
    assert.equal(
      visibleMapActors(hLost, mapId).some(entity => entity.id === 'story-npc-197'),
      true,
      '遭遇战失利结算后沃特应恢复可见',
    );
  } finally {
    hLost.director.dispose();
  }
});

test('event-134 (redhoods-boss-room): hides static npc-261 while waiting, stays hidden after win, restores after loss', async () => {
  const mapId = 'redhoods-boss-room-c9f73fd1';
  const staticId = 'redhood-bandits-boss-5083cde5-004';
  const h = seededPlaythrough(seed => {
    assert.equal(seed.session.accept('quest-78'), true);
    seed.session.applyStoryCommands([{ type: 'travel', destination: { map: mapId, x: 152, y: 200, facing: 'north' } }]);
  });
  try {
    assert.equal(visibleMapActors(h, mapId).some(entity => entity.id === staticId), true);
    await h.region('event-134');
    assert.equal(h.session.conditionContext().eventStatus('event-134'), 'waiting');
    assert.equal(
      visibleMapActors(h, mapId).some(entity => entity.id === staticId),
      false,
      'event-134 等待战斗期间不应同时存在静态头领与战斗头领',
    );
    const roster = activeCombatRoster(h, mapId);
    assert.deepEqual(roster.enemies.map(enemy => enemy.enemyId), ['enemy-redhood-bandits-boss-1']);

    await h.defeat('enemy-redhood-bandits-boss-1');
    await h.updateWorld(roster);
    assert.equal(h.session.conditionContext().eventStatus('event-135'), 'completed');
    assert.equal(
      visibleMapActors(h, mapId).some(entity => entity.id === staticId),
      false,
      'event-134 胜利结算后 event-135 完成 quest-78，静态首领不应重新出现',
    );
  } finally {
    h.director.dispose();
  }

  const hLost = seededPlaythrough(seed => {
    assert.equal(seed.session.accept('quest-78'), true);
    seed.session.applyStoryCommands([{ type: 'travel', destination: { map: mapId, x: 152, y: 200, facing: 'north' } }]);
  });
  try {
    await hLost.region('event-134');
    const enc = hLost.session.storyWorld.activeEncounters.find(candidate => candidate.map === mapId)!;
    await hLost.director.encounterResult(enc.id, 'lost', `result:${enc.id}:lost`);
    await hLost.idle();
    assert.equal(visibleMapActors(hLost, mapId).some(entity => entity.id === staticId), true);
  } finally {
    hLost.director.dispose();
  }
});

test('event-140 (guardpost-floor-3): hides static npc-205 while waiting, restores on loss, stays hidden after event-141', async () => {
  const mapId = 'guardpost-floor-3-de2fa89d';
  const staticId = 'captain-of-arnen-chasers-c9df1bc7-004';
  const h = seededPlaythrough(seed => {
    assert.equal(seed.session.accept('quest-80'), true);
    seed.session.applyStoryCommands([{ type: 'travel', destination: { map: mapId, x: 152, y: 200, facing: 'north' } }]);
  });
  try {
    assert.equal(visibleMapActors(h, mapId).some(entity => entity.id === staticId), true);
    await h.region('event-140');
    assert.equal(h.session.conditionContext().eventStatus('event-140'), 'waiting');
    assert.equal(
      visibleMapActors(h, mapId).some(entity => entity.id === staticId),
      false,
      'event-140 等待战斗期间不应同时存在追击队长 NPC 与战斗队长',
    );
    const roster = activeCombatRoster(h, mapId);
    assert.equal(roster.enemies.some(enemy => enemy.enemyId === 'enemy-captain-of-arnen-chasers-1'), true);

    await defeatEncounterSpawns(h, mapId);
    assert.equal(h.session.conditionContext().eventStatus('event-141'), 'completed');
    assert.equal(visibleMapActors(h, mapId).some(entity => entity.id === staticId), false);
  } finally {
    h.director.dispose();
  }

  const hLost = seededPlaythrough(seed => {
    assert.equal(seed.session.accept('quest-80'), true);
    seed.session.applyStoryCommands([{ type: 'travel', destination: { map: mapId, x: 152, y: 200, facing: 'north' } }]);
  });
  try {
    await hLost.region('event-140');
    const enc = hLost.session.storyWorld.activeEncounters.find(candidate => candidate.map === mapId)!;
    await hLost.director.encounterResult(enc.id, 'lost', `result:${enc.id}:lost`);
    await hLost.idle();
    assert.equal(visibleMapActors(hLost, mapId).some(entity => entity.id === staticId), true);
  } finally {
    hLost.director.dispose();
  }
});

test('event-242 & event-264 (eldorn-forest-3): hide story-npc-56 and q224-chasers-adjutant during respective encounters', async () => {
  const mapId = 'eldorn-forest-3-6672bfd8';
  const h = seededPlaythrough(seed => {
    seed.session.adoptRuntime({
      ...seed.session.runtimeState,
      completedEvents: [...seed.session.runtimeState.completedEvents, 'event-241'],
    });
    assert.equal(seed.session.accept('quest-209'), true);
    seed.session.applyStoryCommands([{ type: 'travel', destination: { map: mapId, x: 136, y: 264, facing: 'east' } }]);
  });
  try {
    assert.equal(visibleMapActors(h, mapId).some(entity => entity.id === 'story-npc-56'), true);
    await h.region('event-242');
    assert.equal(h.session.conditionContext().eventStatus('event-242'), 'waiting');
    assert.equal(
      visibleMapActors(h, mapId).some(entity => entity.id === 'story-npc-56'),
      false,
      'event-242 等待战斗期间不应同时存在两个鑫迪',
    );
    assert.deepEqual(activeCombatRoster(h, mapId).enemies.map(enemy => enemy.enemyId), ['enemy-shin-3']);

    await h.defeat('enemy-shin-3');
    assert.equal(h.session.conditionContext().eventStatus('event-264'), 'waiting');
    assert.equal(h.session.status('quest-224'), 'active');
    assert.equal(
      visibleMapActors(h, mapId).some(entity => entity.id === 'story-npc-56'),
      false,
      'event-264 期间 story-npc-56 应保持隐藏',
    );
    assert.equal(
      visibleMapActors(h, mapId).some(entity => entity.id === 'q224-chasers-adjutant'),
      false,
      'event-264 等待战斗期间不应出现重影副官 q224-chasers-adjutant',
    );

    await defeatEncounterSpawns(h, mapId);
    assert.equal(h.session.conditionContext().eventStatus('event-264'), 'completed');
    assert.equal(h.session.status('quest-224'), 'active');
    assert.equal(
      visibleMapActors(h, mapId).some(entity => entity.id === 'q224-chasers-adjutant'),
      true,
      'event-264 胜利后 q224-chasers-adjutant 应出现以便对峙交互',
    );
  } finally {
    h.director.dispose();
  }

  const hLost = seededPlaythrough(seed => {
    seed.session.adoptRuntime({
      ...seed.session.runtimeState,
      completedEvents: [...seed.session.runtimeState.completedEvents, 'event-241'],
    });
    assert.equal(seed.session.accept('quest-209'), true);
    seed.session.applyStoryCommands([{ type: 'travel', destination: { map: mapId, x: 136, y: 264, facing: 'east' } }]);
  });
  try {
    await hLost.region('event-242');
    const enc = hLost.session.storyWorld.activeEncounters.find(candidate => candidate.map === mapId)!;
    await hLost.director.encounterResult(enc.id, 'lost', `result:${enc.id}:lost`);
    await hLost.idle();
    assert.equal(visibleMapActors(hLost, mapId).some(entity => entity.id === 'story-npc-56'), true);
  } finally {
    hLost.director.dispose();
  }
});

test('event-11 (shadow-forest-west): does not spawn duplicate enemy-berkel-soldier-3 while waiting', async () => {
  const mapId = 'shadow-forest-west';
  const h = seededPlaythrough(seed => {
    seed.session.applyStoryCommands([{ type: 'travel', destination: { map: mapId, x: 520, y: 216, facing: 'south' } }]);
  });
  try {
    await h.region('event-11');
    assert.equal(h.session.conditionContext().eventStatus('event-11'), 'waiting');
    const roster = activeCombatRoster(h, mapId);
    const berkel = roster.enemies.filter(enemy => enemy.enemyId.startsWith('enemy-berkel-soldier-'));
    assert.deepEqual(
      berkel.map(enemy => enemy.enemyId).sort(),
      ['enemy-berkel-soldier-3', 'enemy-berkel-soldier-4', 'enemy-berkel-soldier-5'],
      'event-11 等待战斗期间贝勒塞士兵总数应为 3 名，不得额外刷出 story-located-enemy-berkel-soldier-3',
    );
    assert.equal(
      berkel.some(enemy => enemy.key === 'story-located-enemy-berkel-soldier-3'),
      false,
    );

    await defeatEncounterSpawns(h, mapId);
    const afterRoster = activeCombatRoster(h, mapId);
    assert.deepEqual(
      afterRoster.enemies.filter(enemy => enemy.enemyId.startsWith('enemy-berkel-soldier-')).map(enemy => enemy.key).sort(),
      ['story-located-enemy-berkel-soldier-3', 'story-located-enemy-berkel-soldier-4', 'story-located-enemy-berkel-soldier-5'],
    );
  } finally {
    h.director.dispose();
  }
});

test('resolveMapActors reconciles stale serialized placement conditions from live campaign while keeping spring rolls', async () => {
  const mapId = 'werewolf-lair-43f5b4c5';
  const map = headlessContent.maps.get(mapId)!;
  const h = seededPlaythrough(seed => {
    seed.session.adoptRuntime({
      ...seed.session.runtimeState,
      completedEvents: [...seed.session.runtimeState.completedEvents, 'event-59'],
    });
    assert.equal(seed.session.accept('quest-46'), true);
    seed.session.applyStoryCommands([{ type: 'travel', destination: { map: mapId, x: 312, y: 152, facing: 'west' } }]);
  });
  try {
    const livePlacement = headlessContent.campaign.placements.find(entry => entry.id === 'story-npc-197')!;
    const staleBase = generateMapEntities(
      map,
      headlessContent.campaign,
      headlessContent.springs,
      17,
      () => 0.5,
      entity => !placementMayBeInactive(entity),
    ).map(entity => entity.id === 'story-npc-197'
      ? {
          ...entity,
          condition: {
            type: 'all' as const,
            conditions: [
              { type: 'event' as const, event: 'event-59', status: 'completed' as const },
              { type: 'not' as const, condition: { type: 'event' as const, event: 'event-67', status: 'completed' as const } },
            ],
          },
        }
      : entity);

    await h.region('event-60');
    assert.equal(h.session.conditionContext().eventStatus('event-60'), 'waiting');

    const resolved = resolveMapActors({
      base: staleBase,
      map,
      campaign: headlessContent.campaign,
      active: entity => h.session.visible(entity),
    });
    const reconciled = resolved.find(entity => entity.id === 'story-npc-197')!;
    assert.deepEqual(reconciled.condition, livePlacement.condition);
    assert.equal(h.session.visible(reconciled), false, '恢复旧档时应同步最新 placement condition 并立即隐藏狼人');

    const springTestMap: WorldMap = {
      ...map,
      id: 'spring-map',
      entities: [],
    };
    const springCampaign: Campaign = {
      ...headlessContent.campaign,
      placements: [{
        id: 'spring-p',
        map: 'spring-map',
        actor: 'clear-springs-f6f095b4',
        x: 32,
        y: 32,
        spring: true,
        authority: 'npc',
        condition: { type: 'flag', flag: 'spring-live', value: true },
      }],
    };
    const springBase = generateMapEntities(springTestMap, springCampaign, headlessContent.springs, 1, () => 0);
    const staleSpringBase = springBase.map(entity => ({
      ...entity,
      condition: { type: 'always' as const, value: true },
    }));
    const springResolved = resolveMapActors({
      base: staleSpringBase,
      map: springTestMap,
      campaign: springCampaign,
      active: () => true,
    });
    assert.equal(springResolved[0]!.actor, springBase[0]!.actor, '同步条件时必须保留本次访问摇出的泉水外观');
    assert.deepEqual(springResolved[0]!.condition, springCampaign.placements[0]!.condition);
  } finally {
    h.director.dispose();
  }
});

function makeValidatorFixture(): Campaign {
  return {
    version: 2,
    contentVersion: 1,
    start: { map: 'arena', x: 32, y: 32, actor: 'hero', facing: 'south', script: 'intro' },
    scripts: {
      intro: { entry: 'n1', nodes: [{ id: 'n1', presentation: [], commands: [], exit: { type: 'end' } }] },
    },
    questGroups: [],
    quests: [],
    placements: [],
    events: [],
  };
}

test('validateDeclarativeWorldContract rejects encounter-waiting visibility conflicts and passes official campaign', () => {
  const basePlacementCase = makeValidatorFixture();
  basePlacementCase.placements = [{
    id: 'story-npc-boss',
    map: 'arena',
    actor: 'guard',
    characterId: 'npc-boss',
    authority: 'registered',
    x: 64,
    y: 64,
    condition: { type: 'event', event: 'ev-setup', status: 'completed' },
  }];
  basePlacementCase.events = [
    { id: 'ev-setup', source: 'event', map: 'arena', script: 'intro' },
    { id: 'ev-boss', source: 'region', map: 'arena', script: 'ev-boss' },
  ];
  basePlacementCase.scripts['ev-boss'] = {
    entry: 'scene-1',
    nodes: [
      {
        id: 'scene-1',
        presentation: [
          {
            type: 'stage',
            map: 'arena',
            x: 32,
            y: 32,
            facing: 'south',
            playerVisible: true,
            cast: [{
              id: 'boss',
              actor: 'guard',
              characterId: 'npc-boss',
              worldEntityId: 'story-npc-boss',
              x: 64,
              y: 64,
              facing: 'south',
              visible: true,
            }],
          },
          { type: 'leave', target: 'boss' },
        ],
        commands: [],
        exit: { type: 'next', target: { script: 'ev-boss', node: 'done' } },
      },
      {
        id: 'done',
        presentation: [],
        commands: [],
        exit: {
          type: 'waitEncounter',
          encounter: { id: 'enc', map: 'arena', status: 'prepared', spawns: [{ id: 's0', enemyId: 'slime', x: 64, y: 64 }] },
          outcomes: { won: { script: 'ev-boss', node: 'end' } },
        },
      },
      { id: 'end', presentation: [], commands: [], exit: { type: 'end' } },
    ],
  };
  assert.throws(() => validateDeclarativeWorldContract(basePlacementCase), /声明式世界契约违规/);

  const staticEntityCase = makeValidatorFixture();
  staticEntityCase.events = [{ id: 'ev-static', source: 'region', map: 'arena', script: 'ev-static' }];
  staticEntityCase.scripts['ev-static'] = {
    entry: 'scene-1',
    nodes: [
      {
        id: 'scene-1',
        presentation: [
          {
            type: 'stage',
            map: 'arena',
            x: 32,
            y: 32,
            facing: 'south',
            playerVisible: true,
            cast: [{
              id: 'boss',
              actor: 'guard',
              characterId: 'npc-static',
              worldEntityId: 'guard-001',
              x: 64,
              y: 64,
              facing: 'south',
              visible: true,
            }],
          },
          { type: 'leave', target: 'boss' },
        ],
        commands: [],
        exit: { type: 'next', target: { script: 'ev-static', node: 'done' } },
      },
      {
        id: 'done',
        presentation: [],
        commands: [],
        exit: {
          type: 'waitEncounter',
          encounter: { id: 'enc', map: 'arena', status: 'prepared', spawns: [{ id: 's0', enemyId: 'slime', x: 64, y: 64 }] },
          outcomes: { won: { script: 'ev-static', node: 'end' } },
        },
      },
      { id: 'end', presentation: [], commands: [], exit: { type: 'end' } },
    ],
  };
  assert.throws(() => validateDeclarativeWorldContract(staticEntityCase), /声明式世界契约违规/);

  const acceptedQuestCase = makeValidatorFixture();
  acceptedQuestCase.placements = [{
    id: 'q-standoff',
    map: 'arena',
    actor: 'guard',
    characterId: 'npc-standoff',
    authority: 'story',
    x: 64,
    y: 64,
    condition: { type: 'quest', quest: 'q-duel', status: 'active' },
  }];
  acceptedQuestCase.events = [{ id: 'ev-q', source: 'region', map: 'arena', script: 'ev-q' }];
  acceptedQuestCase.scripts['ev-q'] = {
    entry: 'scene-1',
    nodes: [
      {
        id: 'scene-1',
        presentation: [
          {
            type: 'stage',
            map: 'arena',
            x: 32,
            y: 32,
            facing: 'south',
            playerVisible: true,
            cast: [{ id: 'g', actor: 'guard', x: 64, y: 64, facing: 'south', visible: false }],
          },
          { type: 'leave', target: 'g' },
        ],
        commands: [{ type: 'quest', command: { type: 'accept', quest: 'q-duel' } }],
        exit: { type: 'next', target: { script: 'ev-q', node: 'done' } },
      },
      {
        id: 'done',
        presentation: [],
        commands: [],
        exit: {
          type: 'waitEncounter',
          encounter: { id: 'enc', map: 'arena', status: 'prepared', spawns: [{ id: 's0', enemyId: 'slime', x: 64, y: 64 }] },
          outcomes: { won: { script: 'ev-q', node: 'end' } },
        },
      },
      { id: 'end', presentation: [], commands: [], exit: { type: 'end' } },
    ],
  };
  assert.throws(() => validateDeclarativeWorldContract(acceptedQuestCase), /声明式世界契约违规/);

  const enemyDupCase = makeValidatorFixture();
  enemyDupCase.enemyPlacements = [{
    id: 'ep-dup',
    map: 'arena',
    enemyId: 'slime',
    x: 96,
    y: 96,
    condition: { type: 'any', conditions: [{ type: 'event', event: 'ev-e', status: 'waiting' }, { type: 'event', event: 'ev-e', status: 'completed' }] },
  }];
  enemyDupCase.events = [{ id: 'ev-e', source: 'region', map: 'arena', script: 'ev-e' }];
  enemyDupCase.scripts['ev-e'] = {
    entry: 'done',
    nodes: [
      {
        id: 'done',
        presentation: [],
        commands: [],
        exit: {
          type: 'waitEncounter',
          encounter: { id: 'enc', map: 'arena', status: 'prepared', spawns: [{ id: 's0', enemyId: 'slime', x: 64, y: 64 }] },
          outcomes: { won: { script: 'ev-e', node: 'end' } },
        },
      },
      { id: 'end', presentation: [], commands: [], exit: { type: 'end' } },
    ],
  };
  assert.throws(() => validateDeclarativeWorldContract(enemyDupCase), /声明式世界契约违规/);

  const flagGatedCase = makeValidatorFixture();
  flagGatedCase.placements = [{
    id: 'q-standoff',
    map: 'arena',
    actor: 'guard',
    characterId: 'npc-standoff',
    authority: 'story',
    x: 64,
    y: 64,
    condition: {
      type: 'all',
      conditions: [
        { type: 'quest', quest: 'q-duel', status: 'active' },
        { type: 'not', condition: { type: 'flag', flag: 'duel-fighting' } },
      ],
    },
  }];
  flagGatedCase.events = [{ id: 'ev-ok', source: 'near', map: 'arena', script: 'ev-ok' }];
  flagGatedCase.scripts['ev-ok'] = {
    entry: 'done',
    nodes: [
      {
        id: 'done',
        presentation: [
          {
            type: 'stage',
            map: 'arena',
            x: 32,
            y: 32,
            facing: 'south',
            playerVisible: true,
            cast: [{ id: 'g', actor: 'guard', worldEntityId: 'q-standoff', x: 64, y: 64, facing: 'south', visible: true }],
          },
          { type: 'leave', target: 'g' },
        ],
        commands: [{ type: 'flag', flag: 'duel-fighting', value: true }],
        exit: {
          type: 'waitEncounter',
          encounter: { id: 'enc', map: 'arena', status: 'prepared', spawns: [{ id: 's0', enemyId: 'slime', x: 64, y: 64 }] },
          outcomes: { won: { script: 'ev-ok', node: 'end' } },
        },
      },
      { id: 'end', presentation: [], commands: [], exit: { type: 'end' } },
    ],
  };
  assert.doesNotThrow(() => validateDeclarativeWorldContract(flagGatedCase));

  const official = parseCampaign(JSON.parse(fs.readFileSync(new URL('../public/content/campaign.json', import.meta.url), 'utf8')));
  assert.doesNotThrow(() => validateDeclarativeWorldContract(official));
});
