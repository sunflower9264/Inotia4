import assert from 'node:assert/strict';
import test from 'node:test';
import type { ActorDefinition, EntityPlacement } from '../src/domain/content.ts';
import {
  interactionCandidateRank,
  pickNearestInteractionTarget,
  resolveInteraction,
  resolveWorldEntityInteraction,
  withinInteractionRange,
  type InteractionAction,
  type InteractionSessionReader,
  type InteractionTarget,
} from '../src/domain/interaction.ts';
import type { Session } from '../src/domain/session.ts';
import { runEntityInteraction, type StoryNpcInteractionHost } from '../src/domain/story-npc-interactions.ts';

const base: InteractionTarget = {
  chest: false, spring: false,
  objective: false, questSlot: false, shop: false,
};

test('chests and springs win over services and story', () => {
  assert.deepEqual(resolveInteraction({ ...base, chest: true }), { kind: 'chest' });
  assert.deepEqual(resolveInteraction({ ...base, chest: true, spring: true }), { kind: 'chest' },
    '宝箱判定在泉水之前');
  assert.deepEqual(resolveInteraction({ ...base, spring: true, service: 'innkeeper' }), { kind: 'spring' },
    '泉水判定在 NPC 服务之前');
});

test('each service maps to its own action when no quest slot is taken', () => {
  assert.deepEqual(resolveInteraction({ ...base, service: 'fusion-machine' }), { kind: 'crafting' });
  assert.deepEqual(resolveInteraction({ ...base, service: 'soul-healer' }), { kind: 'soul-healer' });
  assert.deepEqual(resolveInteraction({ ...base, service: 'legendary-sword' }), { kind: 'legendary-sword' });
  assert.deepEqual(resolveInteraction({ ...base, service: 'innkeeper' }), { kind: 'innkeeper' });
});

test('a service NPC holding a quest slot plays the story instead of its panel', () => {
  for (const service of ['fusion-machine', 'soul-healer', 'legendary-sword', 'innkeeper'] as const) {
    assert.deepEqual(resolveInteraction({ ...base, service, questSlot: true }), { kind: 'story' },
      `${service} 的任务槽优先于功能面板`);
  }
});

test('shops open only without a quest objective or quest slot, otherwise story wins', () => {
  assert.deepEqual(resolveInteraction({ ...base, shop: true }), { kind: 'shop' });
  assert.deepEqual(resolveInteraction({ ...base, shop: true, objective: true }), { kind: 'story' },
    '带任务目标的实体走剧情');
  assert.deepEqual(resolveInteraction({ ...base, shop: true, questSlot: true }), { kind: 'story' },
    '占用任务槽时走剧情');
  assert.deepEqual(resolveInteraction({ ...base, service: 'innkeeper', shop: true }), { kind: 'innkeeper' },
    'NPC 服务先于商店判定');
});

test('everything else falls back to ordinary story interaction', () => {
  assert.deepEqual(resolveInteraction(base), { kind: 'story' });
  assert.deepEqual(resolveInteraction({ ...base, objective: true }), { kind: 'story' });
  assert.deepEqual(resolveInteraction({ ...base, questSlot: true }), { kind: 'story' });
});

test('withinInteractionRange enforces 24px chest/sword, 32px shop/innkeeper counter, and 8px body-adjacent reach', () => {
  const col = { x: -8, y: -16, width: 16, height: 16 };
  assert.equal(withinInteractionRange({ x: 0, y: 0 }, { x: 0, y: 24 }, { chest: 'ordinary', collision: col }), true);
  assert.equal(withinInteractionRange({ x: 0, y: 0 }, { x: 0, y: 25 }, { chest: 'ordinary', collision: col }), false);
  assert.equal(withinInteractionRange({ x: 0, y: 0 }, { x: 0, y: 25 }, { service: 'legendary-sword', collision: col }), false);
  assert.equal(withinInteractionRange({ x: 0, y: 24 }, { x: 0, y: 0 }, { collision: col }, false, false), true);
  assert.equal(withinInteractionRange({ x: 0, y: 40 }, { x: 0, y: 0 }, { collision: col }, false, false), false);
  assert.equal(withinInteractionRange({ x: 0, y: 40 }, { x: 0, y: 0 }, { collision: col }, false, true), true);
  assert.equal(withinInteractionRange({ x: 0, y: 40 }, { x: 0, y: 0 }, { service: 'innkeeper', collision: col }, false, false), true);
  assert.equal(withinInteractionRange({ x: 0, y: 56 }, { x: 0, y: 0 }, { collision: col }, false, true), false);
});

test('pickNearestInteractionTarget prioritizes Manhattan distance first, then candidate rank 0 < 1 < 2, and skips null rank', () => {
  const fakeSession: InteractionSessionReader = {
    npcQuestSlot: (_actor, charId) => (charId === 'ready-npc' ? ({ id: 'q-ready' } as ReturnType<InteractionSessionReader['npcQuestSlot']>) : undefined),
    canInteract: (_actor, id) => id === 'goal-ent',
    status: id => (id === 'q-ready' ? 'ready' : 'active'),
    markerActor: (_actor, charId) => charId === 'marker-npc',
  };
  const col = { x: -8, y: -16, width: 16, height: 16 };
  const plainProp = { entity: { id: 'prop', actor: 'rock' }, actor: { description: '', collision: col }, container: { x: 50, y: 50, visible: true } };
  const rank2Npc = { entity: { id: 'villager', actor: 'villager' }, actor: { description: '你好', collision: col }, container: { x: 50, y: 50, visible: true } };
  const rank1Npc = { entity: { id: 'giver', actor: 'giver', characterId: 'marker-npc' }, actor: { description: '', collision: col }, container: { x: 50, y: 50, visible: true } };
  const rank0Obj = { entity: { id: 'goal-ent', actor: 'switch' }, actor: { description: '', collision: col }, container: { x: 50, y: 50, visible: true } };

  assert.equal(interactionCandidateRank(plainProp.entity, plainProp.actor, fakeSession, false), null);
  const pickedSameSpot = pickNearestInteractionTarget({ x: 50, y: 66 }, [plainProp, rank2Npc, rank1Npc, rank0Obj], fakeSession);
  assert.equal(pickedSameSpot?.entity.id, 'goal-ent');

  const closerVillager = { ...rank2Npc, container: { x: 50, y: 58, visible: true } };
  const pickedByDist = pickNearestInteractionTarget({ x: 50, y: 66 }, [rank0Obj, closerVillager], fakeSession);
  assert.equal(pickedByDist?.entity.id, 'villager');
});

test('interactionCandidateRank queries canInteract with entity.objective when present', () => {
  const seen: string[] = [];
  const session: InteractionSessionReader = {
    npcQuestSlot: () => undefined,
    canInteract: target => { seen.push(target); return target === 'seal-goal'; },
    status: () => 'locked',
    markerActor: () => false,
  };
  const rank = interactionCandidateRank(
    { id: 'pillar-1', actor: 'stone-pillar', objective: 'seal-goal' },
    { description: '' },
    session,
  );
  assert.equal(rank, 0);
  assert.deepEqual(seen, ['seal-goal']);
});

test('runEntityInteraction skips checkpoint and questNotice when accept or complete returns false', async () => {
  for (const status of ['available', 'ready'] as const) {
    let checkpoints = 0;
    const notices: string[] = [];
    const quest = { id: 'q1', title: '测试', description: '', guidance: { available: '', active: '' }, goals: [], completion: 'talk' as const, progressText: '', completeText: '' };
    const host: StoryNpcInteractionHost = {
      campaign: { version: 2, contentVersion: 1, start: { map: 'camp', actor: 'player', x: 0, y: 0, facing: 'south', script: 's' }, quests: [quest], placements: [], questGroups: [], events: [], scripts: {} },
      session: {
        storyWorld: { currentLocation: { map: 'camp', x: 0, y: 0, facing: 'south' } },
        nearEvent: () => undefined,
        npcQuestSlot: () => quest,
        status: () => status,
        accept: () => false,
        complete: () => false,
        interact: () => false,
      } as unknown as StoryNpcInteractionHost['session'],
      signal: new AbortController().signal,
      dialogue: async () => {},
      choice: async () => ({ label: '', value: '' }),
      questNotice: async kind => { notices.push(kind); },
      notifyInteraction: async () => false,
      approach: async () => false,
      allowsAutomaticEvent: () => true,
      script: async () => true,
      markManualCheckpoint: () => { checkpoints++; },
      projectTargetInteraction: async () => {},
    };
    await runEntityInteraction(host, { id: 'npc-1', actor: 'elder', x: 0, y: 0 }, { id: 'elder', name: '长老', description: '', portrait: '', clips: {} });
    assert.equal(checkpoints, 0, `${status} 失败不记检查点`);
    assert.deepEqual(notices, [], `${status} 失败不弹任务提示`);
  }
});

type WorldInteractionSession = Pick<Session, 'canInteract' | 'npcQuestSlot' | 'status' | 'hasNearEvent'>;

interface WorldInteractionSessionOptions {
  canInteract?: boolean;
  canInteractCalls?: { target: string; instance: string; characterId?: string }[];
  slot?: { id: string };
  slotCalls?: { actor: string; characterId?: string; entityId?: string; mapId?: string }[];
  status?: ReturnType<Session['status']>;
  nearEvent?: boolean;
  nearCalls?: { entityId: string; mapId?: string }[];
}

function interactionEntity(patch: Partial<EntityPlacement> = {}): EntityPlacement {
  return { id: 'npc-1', actor: 'npc', characterId: 'npc-char', authority: 'story', x: 32, y: 48, ...patch };
}

function interactionActor(patch: Partial<ActorDefinition> = {}): ActorDefinition {
  return { id: 'npc', name: 'npc', description: '', portrait: null, clips: {}, ...patch };
}

function worldInteractionSession(options: WorldInteractionSessionOptions = {}): WorldInteractionSession {
  return {
    canInteract(target, instance, characterId) {
      options.canInteractCalls?.push({ target, instance, characterId });
      return options.canInteract ?? false;
    },
    npcQuestSlot(actor, characterId, entityId, mapId) {
      options.slotCalls?.push({ actor, characterId, entityId, mapId });
      return options.slot
        ? ({ id: options.slot.id } as ReturnType<Session['npcQuestSlot']>)
        : undefined;
    },
    status() {
      return options.status ?? 'locked';
    },
    hasNearEvent(entity, mapId) {
      options.nearCalls?.push({ entityId: entity.id, mapId });
      return options.nearEvent ?? false;
    },
  };
}

test('resolveWorldEntityInteraction keeps chest, spring, service, shop, and story precedence', () => {
  const expected = (action: InteractionAction, kind: InteractionAction['kind']) => {
    assert.deepEqual(action, { kind });
  };
  const session = worldInteractionSession();

  expected(resolveWorldEntityInteraction(
    session,
    interactionEntity({ spring: true }),
    interactionActor({ chest: 'ordinary', service: 'innkeeper' }),
    { hasShop: true },
  ), 'chest');
  expected(resolveWorldEntityInteraction(
    session,
    interactionEntity({ spring: true }),
    interactionActor({ service: 'innkeeper' }),
    { hasShop: true },
  ), 'spring');
  expected(resolveWorldEntityInteraction(session, interactionEntity(), interactionActor({ service: 'fusion-machine' }), { hasShop: false }), 'crafting');
  expected(resolveWorldEntityInteraction(session, interactionEntity(), interactionActor({ service: 'soul-healer' }), { hasShop: false }), 'soul-healer');
  expected(resolveWorldEntityInteraction(session, interactionEntity(), interactionActor({ service: 'legendary-sword' }), { hasShop: false }), 'legendary-sword');
  expected(resolveWorldEntityInteraction(session, interactionEntity(), interactionActor({ service: 'innkeeper' }), { hasShop: false }), 'innkeeper');
  expected(resolveWorldEntityInteraction(session, interactionEntity(), interactionActor(), { hasShop: true }), 'shop');
  expected(resolveWorldEntityInteraction(session, interactionEntity(), interactionActor(), { hasShop: false }), 'story');
});

test('resolveWorldEntityInteraction unifies objective entry with canInteract and omits characterId leaks', () => {
  const entity = interactionEntity({ objective: 'seal-goal' });
  const canInteractCalls: { target: string; instance: string; characterId?: string }[] = [];
  const blocked = worldInteractionSession({ canInteract: false, canInteractCalls });
  assert.deepEqual(
    resolveWorldEntityInteraction(blocked, entity, interactionActor(), { mapId: 'arena', hasShop: true }),
    { kind: 'shop' },
    '带 objective 但当前不可交互的对象不阻断商店',
  );
  assert.deepEqual(canInteractCalls, [{ target: 'seal-goal', instance: 'npc-1', characterId: 'npc-char' }]);

  const allowed = worldInteractionSession({
    canInteract: true,
    canInteractCalls: [],
  });
  assert.deepEqual(
    resolveWorldEntityInteraction(allowed, entity, interactionActor(), { mapId: 'arena', hasShop: true }),
    { kind: 'story' },
    '可交互的 objective 走剧情并压过商店',
  );
  assert.deepEqual(
    resolveWorldEntityInteraction(
      worldInteractionSession({ canInteract: true }),
      entity,
      interactionActor(),
      { mapId: 'arena', hasShop: true, canInteractObjective: false },
    ),
    { kind: 'shop' },
    '显式 canInteractObjective 覆盖可复用会话查询',
  );

  const talkCalls: { target: string; instance: string; characterId?: string }[] = [];
  assert.deepEqual(
    resolveWorldEntityInteraction(
      worldInteractionSession({ canInteract: false, canInteractCalls: talkCalls }),
      interactionEntity(),
      interactionActor(),
      { hasShop: true },
    ),
    { kind: 'shop' },
  );
  assert.deepEqual(talkCalls, [{ target: 'npc', instance: 'npc-1', characterId: 'npc-char' }]);
});

test('resolveWorldEntityInteraction forwards mapId and characterId to quest slots and near events', () => {
  const slotCalls: { actor: string; characterId?: string; entityId?: string; mapId?: string }[] = [];
  const nearCalls: { entityId: string; mapId?: string }[] = [];

  const availableService = worldInteractionSession({
    slot: { id: 'q-available' },
    slotCalls,
    status: 'available',
    nearCalls,
  });
  assert.deepEqual(
    resolveWorldEntityInteraction(
      availableService,
      interactionEntity({ id: 'machine-1' }),
      interactionActor({ service: 'fusion-machine' }),
      { mapId: 'shadow-hall', hasShop: false },
    ),
    { kind: 'story' },
    'available 任务槽压过功能面板',
  );
  assert.deepEqual(slotCalls, [{ actor: 'npc', characterId: 'npc-char', entityId: 'machine-1', mapId: 'shadow-hall' }]);

  const readyShop = worldInteractionSession({
    slot: { id: 'q-ready' },
    status: 'ready',
    nearCalls,
  });
  assert.deepEqual(
    resolveWorldEntityInteraction(readyShop, interactionEntity(), interactionActor(), { mapId: 'town', hasShop: true }),
    { kind: 'story' },
    'ready 任务槽压过商店',
  );

  const activeShop = worldInteractionSession({
    slot: { id: 'q-active' },
    status: 'active',
    nearCalls,
  });
  assert.deepEqual(
    resolveWorldEntityInteraction(activeShop, interactionEntity(), interactionActor(), { mapId: 'town', hasShop: true }),
    { kind: 'shop' },
    'active 任务槽不阻断商店',
  );

  const activeService = worldInteractionSession({
    slot: { id: 'q-active' },
    status: 'active',
    nearCalls,
  });
  assert.deepEqual(
    resolveWorldEntityInteraction(
      activeService,
      interactionEntity(),
      interactionActor({ service: 'fusion-machine' }),
      { mapId: 'shadow-hall', hasShop: false },
    ),
    { kind: 'crafting' },
    'active 任务槽不阻断功能面板',
  );

  const nearShopCalls: { entityId: string; mapId?: string }[] = [];
  const nearShop = worldInteractionSession({ nearEvent: true, nearCalls: nearShopCalls });
  assert.deepEqual(
    resolveWorldEntityInteraction(
      nearShop,
      interactionEntity({ id: 'tout-1' }),
      interactionActor(),
      { mapId: 'border-gateway', hasShop: true },
    ),
    { kind: 'story' },
    '近身事件压过商店',
  );
  assert.deepEqual(nearShopCalls, [{ entityId: 'tout-1', mapId: 'border-gateway' }]);
});
