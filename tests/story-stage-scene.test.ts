import assert from 'node:assert/strict';
import test from 'node:test';
import type { StoryContext } from '../src/application/ports.ts';
import type { ActorDefinition, WorldMap } from '../src/domain/content.ts';
import type { CostumePose, WardrobeCatalog } from '../src/domain/wardrobe.ts';
import { stageSnapshot } from './helpers/story-stage.ts';
import { createStoryStageHost, loadStoryStageSceneClass } from './support/story-stage-fixture.ts';

const StoryStageScene = await loadStoryStageSceneClass();

const clip = (key: string) => ({
  frameWidth: 8,
  frameHeight: 8,
  frames: 1,
  originX: 0,
  originY: 0,
  frameRate: 10,
  mirrorX: false,
  layers: [{ key, file: '', blend: 'normal' as const }],
});

const actorDef = (id: string, key = `${id}-idle`) => ({
  id,
  name: id,
  description: '',
  portrait: null,
  clips: { 'idle-south': clip(key) },
}) as unknown as ActorDefinition;

const baseHero = actorDef('player', 'player-base-idle');
const altHero = actorDef('player-alt', 'player-alt-idle');

const smallMap = {
  id: 'small',
  name: 'Small',
  width: 256,
  height: 256,
  columns: 16,
  rows: 16,
  tileSize: 16,
  blocked: [],
  ground: 'ground.png',
  canopy: 'canopy.png',
  features: [],
  entities: [],
} as unknown as WorldMap;

const idlePose: CostumePose = {
  mirrorX: false,
  frameRate: 10,
  frames: [[{ part: 'body', piece: 0, x: 0, y: 0, scaleX: 1, scaleY: 1, angle: 0, alpha: 1 }]],
};

function makeWardrobeCatalog(includePose: boolean): WardrobeCatalog {
  return {
    textures: [],
    sprites: {
      'hero-body': { texture: 'parts', x: 0, y: 0, width: 8, height: 8, anchorX: 4, anchorY: 4 },
    },
    defaults: { body: 'hero-body-var' },
    variants: { 'hero-body-var': ['hero-body'] },
    equipment: {},
    stances: {
      'unarmed:empty': {
        'idle-south': 'p-idle',
        'idle-west': 'p-idle',
        'idle-north': 'p-idle',
        'idle-east': 'p-idle',
        'walk-south': 'p-idle',
        'walk-west': 'p-idle',
        'walk-north': 'p-idle',
        'walk-east': 'p-idle',
        'attack-south': 'p-idle',
        'attack-west': 'p-idle',
        'attack-north': 'p-idle',
        'attack-east': 'p-idle',
      },
    },
    skills: { 'shadow-hunter': {} },
    skillStances: {},
    attacks: {},
    poses: includePose ? { 'p-idle': idlePose } : {},
  } as unknown as WardrobeCatalog;
}

function makeApp(options: {
  wardrobe?: WardrobeCatalog;
  wardrobePoses?: (ids: readonly string[], signal: AbortSignal) => Promise<Record<string, CostumePose>>;
} = {}): StoryContext {
  return {
    world: { maps: [{ id: 'small', file: 'small.json' }], props: [], actors: { player: baseHero, 'player-alt': altHero }, storyEffects: {} },
    content: {
      map: async () => smallMap,
      wardrobePoses: options.wardrobePoses ?? (async () => ({ 'p-idle': idlePose })),
    },
    wardrobe: options.wardrobe,
    items: { items: {} },
    battleCatalog: { enemies: [], classes: [] },
    session: {
      character: { appearance: baseHero, classId: 'shadow-hunter' },
      bag: { equipmentItems: () => ({}), equipmentFor: () => ({}) },
      evaluateCondition: () => true,
      storyWorld: {
        visit: 0,
        currentLocation: { map: 'small' },
        visible: () => true,
        actorAppearance: (id: string) => id,
        projectEntities: (_map: string, base: unknown[]) => base,
      },
    },
    campaign: { start: { actor: 'player' }, placements: [] },
  } as unknown as StoryContext;
}

test('refreshActorAppearance aborts and destroys temporary wardrobe when stage is released mid-prepare', async t => {
  let resolvePoses!: (poses: Record<string, CostumePose>) => void;
  let poseLoadStarted!: () => void;
  const poseLoadStartedPromise = new Promise<void>(resolve => { poseLoadStarted = resolve; });

  const app = makeApp({
    wardrobe: undefined,
    wardrobePoses: () => {
      poseLoadStarted();
      return new Promise<Record<string, CostumePose>>(resolve => { resolvePoses = resolve; });
    },
  });
  const stageHost = createStoryStageHost();
  const scene = new StoryStageScene(app);
  stageHost.attach(scene);
  t.after(() => {
    scene.releaseStage();
    stageHost.destroy();
  });

  const stage = stageSnapshot({ type: 'stage', map: 'small', x: 16, y: 16, facing: 'south', playerVisible: true, cast: [] });
  await scene.showStage(stage, new AbortController().signal, baseHero);

  const shutdownListenersBefore = stageHost.events.listenerCount('shutdown');

  // 打开衣柜并触发单独刷新，但在真实 Wardrobe.prepare 异步拉取姿态完成前释放舞台
  (app as { wardrobe?: WardrobeCatalog }).wardrobe = makeWardrobeCatalog(false);
  const playerActor = stage.scene.actors.find(actor => actor.id === 'player')!;
  const refreshing = scene.refreshActorAppearance(playerActor, stage, baseHero, new AbortController().signal);
  await poseLoadStartedPromise;

  assert.equal(
    stageHost.events.listenerCount('shutdown'),
    shutdownListenersBefore + 1,
    '中途新建的临时衣柜在准备期间挂载了场景关闭监听',
  );

  scene.releaseStage();
  resolvePoses({ 'p-idle': idlePose });

  await assert.rejects(() => refreshing, (err: unknown) => err instanceof DOMException && err.name === 'AbortError');
  assert.equal(
    stageHost.events.listenerCount('shutdown'),
    shutdownListenersBefore,
    '中途新建的临时衣柜在中止后必须销毁并解除 shutdown 监听',
  );
  assert.equal(stageHost.dynamicTextures.size, 0, '中止后的临时衣柜不得遗留已合成动态纹理');
  assert.equal(scene.characters.size, 0);
});

test('ensureActors clears actorMembers when replacing a party actor so pending appearance synthesis runs again', async t => {
  const app = makeApp({ wardrobe: makeWardrobeCatalog(true) });
  const stageHost = createStoryStageHost();
  const scene = new StoryStageScene(app);
  stageHost.attach(scene);
  t.after(() => {
    scene.releaseStage();
    stageHost.destroy();
  });

  const stage = stageSnapshot({ type: 'stage', map: 'small', x: 16, y: 16, facing: 'south', playerVisible: true, cast: [] });
  await scene.showStage(stage, new AbortController().signal, baseHero);
  assert.equal(scene.hasPendingMemberAppearances(stage), false, '首次 showStage 后主角已完成衣柜合成');
  assert.ok(stageHost.dynamicTextures.size > 0, '首次 showStage 已通过真实衣柜合成主角动态贴图');

  // 用新 actor key 替换 player，使 ensureActors 销毁并重建该视觉对象
  const replaced = structuredClone(stage);
  const replacedPlayer = replaced.scene.actors.find(actor => actor.id === 'player')!;
  replacedPlayer.actor = 'player-alt';
  replacedPlayer.appearance = altHero;
  scene.ensureActors(replaced);

  assert.equal(scene.characters.get('player')!.actor, altHero);
  assert.equal(
    scene.hasPendingMemberAppearances(replaced),
    true,
    'ensureActors 替换掉旧主角实例后必须清理 actorMembers，才能重新合成衣柜外观',
  );

  const refreshed = await scene.refreshPendingMemberAppearances(replaced, altHero, new AbortController().signal);
  assert.ok(refreshed.has('player'), '清理 actorMembers 后待补合外观能重新走完合成流程');
  assert.equal(scene.hasPendingMemberAppearances(replaced), false);
});
