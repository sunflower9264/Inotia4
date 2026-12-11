import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type Phaser from 'phaser';
import { parseStoryInterface } from '../src/application/content-validation.ts';
import type { Campaign } from '../src/domain/campaign.ts';
import type { WorldIndex, WorldMap } from '../src/domain/content.ts';
import { mapPlacementCandidates, resolveMapActors } from '../src/domain/map-placement.ts';
import { Session } from '../src/domain/session.ts';
import { QuestMarker, QUEST_MARKER_DEPTH } from '../src/rendering/quest-marker.ts';
import { buildTestWorldScene, loadWorldSceneClass } from './support/world-scene-fixture.ts';

const WorldScene = await loadWorldSceneClass();

interface Marker {
  setFile(file: string | undefined): void;
  retryTexture(): void;
  position(x: number, y: number): void;
  setAlpha(alpha: number): void;
  setVisible(visible: boolean): void;
  destroy(): void;
}

function markerScene(textures: Record<string, boolean> = {}) {
  const image = {
    x: 0, y: 0, depth: 0, visible: false, alpha: 1, destroyed: false, texture: { key: '' },
    setName() { return image; },
    setDepth(value: number) { image.depth = value; return image; },
    setVisible(value: boolean) { image.visible = value; return image; },
    setPosition(x: number, y: number) { image.x = x; image.y = y; return image; },
    setAlpha(value: number) { image.alpha = value; return image; },
    setTexture(key: string) { image.texture = { key }; return image; },
    destroy() { image.destroyed = true; },
  };
  const scene = {
    add: { image: () => image },
    textures: { exists: (file: string) => !!textures[file] },
  };
  return { image, scene: scene as unknown as Phaser.Scene };
}

test('a quest marker is created when a quest becomes available after the map is already loaded', () => {
  type Status = 'available' | 'active' | 'ready' | null;
  let status: Status = null, marked = false, version = 0;
  let markerFile: string | undefined;
  const created: unknown[] = [], taskLists: unknown[][] = [];
  const container = {
    visible: true, x: 120, y: 80, children: [] as unknown[],
    setVisible(value: boolean) { container.visible = value; },
    add(child: unknown) { container.children.push(child); },
  };
  const character = {
    entity: { id: 'npc-1', actor: 'elder', characterId: 'npc-1' },
    actor: { id: 'elder' }, container, marker: undefined as Marker | undefined,
  };
  const session = {
    questBook: { version }, storyWorld: { revision: 0, actorVisible: () => true, isPlaced: () => false },
    isActorVisible: () => true, isOneTimeChest: () => false,
    chests: { revision: 0, isOpened: () => false }, legendaryWeapons: { revision: 0, isPulled: () => false },
    runtimeState: { sequence: 0 }, restorationVersion: 0,
    marker: () => status, markerActor: () => marked, visible: () => true,
  };
  const scene = buildTestWorldScene(WorldScene, {
    app: { session, storyInterface: { assets: {
      'minimap-available': 'available.png', 'minimap-active': 'active.png', 'minimap-ready': 'ready.png' } } } as never,
    characters: [character],
    map: { id: 'map' },
    player: { container: { x: 0, y: 0 } },
    worldHud: {minimap: { updatePlayer() {}, updateTasks(tasks: unknown[]) { taskLists.push(tasks); },
    updateInteractions() {} }},
    movement: { setEnabled() {} },
    sceneOverrides: {
      refreshLoadout() {}, noticeQuestChanges() {},
      createQuestMarker(target: typeof character) {
        created.push(target);
        target.marker = { setFile(file) { markerFile = file; }, retryTexture() {}, position() {}, setAlpha() {}, setVisible() {}, destroy() {} };
      },
    },
  });

  scene.refreshState();
  assert.equal(created.length, 0, '任务尚不可接取，不创建头顶标记');

  status = 'available'; marked = true; version += 1; session.questBook.version = version;
  scene.refreshState();
  assert.equal(created.length, 1, '任务变为可接取后补建头顶标记');
  assert.equal(markerFile, 'available.png', '头顶标记用原版可接取图标');
  assert.deepEqual(taskLists.at(-1), [{ id: 'npc-1', x: 120, y: 80, status: 'available' }]);

  scene.refreshState();
  assert.equal(created.length, 1);
  version += 1; session.questBook.version = version;
  scene.refreshState();
  assert.equal(created.length, 1);
});

test('the minimap receives quest characters on the first refresh after it is created', () => {
  const taskLists: unknown[][] = [];
  const container = {
    visible: true, x: 64, y: 96, children: [] as unknown[],
    setVisible(value: boolean) { container.visible = value; },
  };
  const marker: Marker = { setFile() {}, retryTexture() {}, position() {}, setAlpha() {}, setVisible() {}, destroy() {} };
  const character = {
    entity: { id: 'npc-1', actor: 'elder', characterId: 'npc-1' },
    actor: { id: 'elder' }, container, marker,
  };
  const session = {
    questBook: { version: 1 }, storyWorld: { revision: 0, actorVisible: () => true, isPlaced: () => false },
    isActorVisible: () => true, isOneTimeChest: () => false,
    chests: { revision: 0, isOpened: () => false }, legendaryWeapons: { revision: 0, isPulled: () => false },
    runtimeState: { sequence: 0 }, restorationVersion: 0,
    marker: () => 'available', markerActor: () => true, visible: () => true,
  };
  const scene = buildTestWorldScene(WorldScene, {
    app: { session, storyInterface: { assets: {
      'minimap-available': 'available.png', 'minimap-active': 'active.png', 'minimap-ready': 'ready.png' } } } as never,
    characters: [character], map: { id: 'map' },
    player: { container: { x: 0, y: 0 } },
    movement: { setEnabled() {} },
    sceneOverrides: { refreshLoadout() {}, noticeQuestChanges() {} },
  });
  scene.refreshState();
  scene.worldHud = {minimap: {
    updatePlayer() {},
    updateTasks(tasks: unknown[]) { taskLists.push(tasks); },
    updateInteractions() {},
  }} as never;
  scene.refreshState();
  assert.deepEqual(taskLists, [[{ id: 'npc-1', x: 64, y: 96, status: 'available' }]]);
});

test('journal-external ready deliveries still light the overhead marker and the minimap', () => {
  type Status = 'available' | 'ready';
  let status: Status = 'available', marked = true, version = 1;
  let markerFile: string | undefined = 'available.png';
  const created: unknown[] = [], taskLists: unknown[][] = [];
  const container = {
    visible: true, x: 32, y: 48,
    setVisible(value: boolean) { container.visible = value; },
  };
  const character = {
    entity: { id: 'npc-journal-external', actor: 'well', characterId: 'npc-137' },
    actor: { id: 'well' }, container, marker: undefined as Marker | undefined,
  };
  const session = {
    questBook: { version }, storyWorld: { revision: 0, actorVisible: () => true, isPlaced: () => false },
    isActorVisible: () => true, isOneTimeChest: () => false,
    chests: { revision: 0, isOpened: () => false }, legendaryWeapons: { revision: 0, isPulled: () => false },
    runtimeState: { sequence: 0 }, restorationVersion: 0,
    marker: () => status, markerActor: () => marked, visible: () => true,
  };
  const scene = buildTestWorldScene(WorldScene, {
    app: { session, storyInterface: { assets: {
      'minimap-available': 'available.png', 'minimap-active': 'active.png', 'minimap-ready': 'ready.png' } } } as never,
    characters: [character], map: { id: 'map' },
    player: { container: { x: 0, y: 0 } },
    worldHud: {minimap: { updatePlayer() {}, updateTasks(tasks: unknown[]) { taskLists.push(tasks); },
    updateInteractions() {} }},
    movement: { setEnabled() {} },
    sceneOverrides: {
      refreshLoadout() {}, noticeQuestChanges() {},
      createQuestMarker(target: typeof character) {
        created.push(target);
        target.marker = { setFile(file) { markerFile = file; }, retryTexture() {}, position() {}, setAlpha() {}, setVisible() {}, destroy() {} };
      },
    },
  });

  scene.refreshState();
  assert.equal(created.length, 1);
  assert.equal(markerFile, 'available.png', '普通任务仍显示头顶标记');

  status = 'ready'; marked = true; version += 1; session.questBook.version = version;
  scene.refreshState();
  assert.equal(markerFile, 'ready.png', '日志外待交付仍显示头顶图标');
  assert.deepEqual(taskLists.at(-1), [{ id: 'npc-journal-external', x: 32, y: 48, status: 'ready' }], '小地图也显示日志外待交付');
});

test('quest markers live in their own high-depth layer and follow the character', () => {
  const f = markerScene({ 'available.png': true });
  const marker = new QuestMarker(f.scene);
  assert.equal(marker.depth, QUEST_MARKER_DEPTH);
  assert.ok(marker.depth > 10000, '图标必须画在树冠之上');
  marker.position(120, 80);
  assert.equal(f.image.x, 120);
  assert.equal(f.image.y, 30, '图标中心停在脚点上方 50 像素');
  marker.setVisible(true);
  marker.setFile('available.png');
  assert.equal(f.image.texture.key, 'available.png');
  assert.equal(f.image.visible, true);
  marker.setAlpha(.4);
  assert.equal(f.image.alpha, .4);
  marker.setVisible(false);
  assert.equal(f.image.visible, false);
});

test('a marker whose texture arrives later becomes visible without a quest state change', () => {
  const textures: Record<string, boolean> = {};
  const f = markerScene(textures);
  const marker = new QuestMarker(f.scene);
  marker.setVisible(true);
  marker.setFile('ready.png');
  assert.equal(f.image.visible, false, '纹理未到先隐藏');
  textures['ready.png'] = true;
  marker.retryTexture();
  assert.equal(f.image.texture.key, 'ready.png');
  assert.equal(f.image.visible, true);
});

test('creating a marker does not add it to the character container', () => {
  const f = markerScene({ 'available.png': true });
  const scene = buildTestWorldScene(WorldScene, {
    sceneOverrides: { add: f.scene.add, textures: f.scene.textures },
  });
  const container = {
    x: 120, y: 80, visible: true, alpha: 1, children: [] as unknown[],
  };
  const character = { container, marker: null } as unknown as InstanceType<typeof WorldScene>['characters'][number];
  scene.createQuestMarker(character);
  assert.equal(container.children.length, 0, '图标不再挂进人物容器');
  assert.equal(f.image.depth, QUEST_MARKER_DEPTH);
  assert.equal(f.image.x, 120);
  assert.equal(f.image.y, 30);
  assert.ok(scene.questMarkerCharacters.has(character));
  container.x = 140; container.alpha = .5;
  scene.updateQuestMarkerPositions();
  assert.equal(f.image.x, 140);
  assert.equal(f.image.alpha, .5);
  scene.stageOccluded = true;
  scene.updateQuestMarkerPositions();
  assert.equal(f.image.visible, false, '舞台遮挡时隐藏');
  scene.removeQuestMarker(character);
  assert.equal(scene.questMarkerCharacters.has(character), false);
  assert.equal(f.image.destroyed, true);
});

test('projectStoryWorld keeps opened chests non-colliding during placeAll and ignores cross-map stored facing', async () => {
  const placed: { visual: { entity: { id: string } }; enabled: boolean }[] = [];
  const clips: string[] = [];
  const chestEntity = { id: 'chest-1', actor: 'treasure-box', x: 40, y: 40 };
  const npcEntity = { id: 'shared-npc', actor: 'guard', x: 80, y: 80 };
  const chestChar = { entity: chestEntity, actor: { id: 'treasure-box', chest: 'ordinary' }, container: { active: true, x: 40, y: 40, destroy() {} } };
  const npcChar = { entity: npcEntity, actor: { id: 'guard' }, container: { active: true, x: 80, y: 80, destroy() {} } };
  const player = { entity: { id: 'player' }, container: { active: true, x: 40, y: 40 } };
  const scene = buildTestWorldScene(WorldScene, {
    map: { id: 'home', name: 'Home' },
    player,
    characters: [chestChar, npcChar],
    loadingWorld: false,
    destroyed: false,
    app: {
      director: {},
      campaign: { placements: [] },
      world: { actors: {} },
      session: {
        storyWorld: {
          currentLocation: { map: 'home', x: 40, y: 40, facing: 'south' },
          locationRevision: 1,
          projectEntities: () => [chestEntity, npcEntity],
          actorAppearance: (actor: string) => actor,
          actorVisible: () => true,
          isPlaced: () => false,
          entity: (id: string) => (id === 'shared-npc' ? { id, map: 'other-map', facing: 'west' } : undefined),
        },
        chests: { isOpened: (_map: string, id: string) => id === 'chest-1' },
        legendaryWeapons: { isPulled: () => false },
        isActorVisible: () => true,
        isOneTimeChest: () => false,
        visible: () => true,
      },
    },
    movement: {
      placeAll(values: typeof placed) { placed.push(...values); },
    },
    sceneOverrides: {
      projectedActorIds: new Set(['treasure-box', 'guard']),
      setClip(_character: unknown, name: string) { clips.push(name); },
      refreshState() {},
      syncHud() {},
      syncControlledCharacter() {},
    },
  });

  await scene.projectStoryWorld(undefined, new AbortController().signal);
  assert.equal(placed.find(entry => entry.visual.entity.id === 'chest-1')?.enabled, false, '已开启宝箱在 placeAll 中保持关闭碰撞');
  assert.equal(placed.find(entry => entry.visual.entity.id === 'shared-npc')?.enabled, true);
  assert.equal(clips.includes('idle-west'), false, '其他地图的同名实体朝向不能串图生效');
});

test('interact routes a shop NPC with an active talk goal to story instead of opening shop', () => {
  const actions: string[] = [];
  const shopNpc = {
    entity: { id: 'shop-1', actor: 'merchant', x: 16, y: 0 },
    actor: { id: 'merchant', description: '买点什么' },
    container: { x: 16, y: 0, visible: true },
  };
  const scene = buildTestWorldScene(WorldScene, {
    map: { id: 'town' },
    player: { container: { x: 0, y: 0 } },
    characters: [shopNpc],
    app: {
      shops: { shops: { merchant: {} } },
      director: { interact: async () => { actions.push('story'); return true; } },
      openShop: () => { actions.push('shop'); },
      session: {
        questBook: { version: 0 },
        storyWorld: { revision: 0, isPlaced: () => false },
        chests: { revision: 0, isOpened: () => false },
        legendaryWeapons: { revision: 0, isPulled: () => false },
        springs: { isEmpty: () => false },
        runtimeRevision: 0,
        restorationVersion: 0,
        bag: { revision: 0 },
        npcQuestSlot: () => undefined,
        canInteract: (target: string) => target === 'merchant',
        status: () => 'active' as const,
        markerActor: () => true,
        hasNearEvent: () => false,
      },
    },
    sceneOverrides: {
      canControl: true,
      playStory(work: () => Promise<boolean>) { void work(); return Promise.resolve(true); },
    },
  });

  assert.equal(scene.interact(), true);
  assert.deepEqual(actions, ['story'], '进行中的商店 NPC 对话目标应进入剧情而不是打开商店');
});

test('Fort of Screams 2F horns display minimap-talk and minimap-interact until interacted', () => {
  const readJson = <T>(relPath: string): T =>
    JSON.parse(readFileSync(new URL(`../public/content/${relPath}`, import.meta.url), 'utf8')) as T;
  const campaign = readJson<Campaign>('campaign.json');
  const world = readJson<WorldIndex>('world.json');
  const storyInterface = parseStoryInterface(readJson('story-interface.json'));
  const fortMap = readJson<WorldMap>('maps/fort-of-screams-floor-2-17b0bc2d.json');

  const session = new Session(campaign);
  session.storyWorld.apply({
    kind: 'travel',
    destination: { map: fortMap.id, x: 320, y: 400, facing: 'north' },
  });
  const projected = session.storyWorld.projectEntities(
    fortMap.id,
    resolveMapActors({
      base: mapPlacementCandidates(fortMap, campaign),
      map: fortMap,
      campaign,
      active: entity => session.visible(entity),
    }),
    campaign.placements,
  );
  const markerFiles = new Map<string, string | undefined>();
  const taskLists: { id: string; status: string }[][] = [];
  const interactionLists: { id: string }[][] = [];
  const characters = projected.map(entity => ({
    entity,
    actor: world.actors[entity.actor]!,
    container: {
      visible: true,
      x: entity.x,
      y: entity.y,
      alpha: 1,
      setVisible(value: boolean) {
        this.visible = value;
        return this;
      },
    },
    marker: undefined as Marker | undefined,
  }));

  const scene = buildTestWorldScene(WorldScene, {
    app: { session, storyInterface, shops: { shops: {} } } as never,
    characters,
    map: fortMap,
    player: { container: { x: 320, y: 400 } },
    worldHud: {
      minimap: {
        updatePlayer() {},
        updateTasks(tasks: { id: string; status: string }[]) { taskLists.push(tasks); },
        updateInteractions(list: { id: string }[]) { interactionLists.push(list); },
      },
    },
    movement: { setEnabled() {} },
    sceneOverrides: {
      refreshLoadout() {},
      noticeQuestChanges() {},
      createQuestMarker(target: (typeof characters)[number]) {
        target.marker = {
          setFile(file) { markerFiles.set(target.entity.id, file); },
          retryTexture() {},
          position() {},
          setAlpha() {},
          setVisible() {},
          destroy() {},
        };
      },
    },
  });

  const hornIds = ['quest-npc-npc-290', 'quest-npc-npc-291', 'quest-npc-npc-292', 'quest-npc-npc-293'];
  assert.equal(hornIds.every(id => characters.some(character => character.entity.id === id)), true);

  scene.refreshState();
  for (const id of hornIds) {
    assert.equal(markerFiles.get(id), undefined, `接取 quest-121 前 ${id} 不显示头顶标记`);
    assert.equal(taskLists.at(-1)!.some(task => task.id === id), false);
    assert.equal(interactionLists.at(-1)!.some(point => point.id === id), false);
  }

  assert.equal(session.accept('quest-121'), true);
  scene.refreshState();
  for (const id of hornIds) {
    assert.equal(markerFiles.get(id), 'assets/ui/minimap/talk.png', `接取 quest-121 后 ${id} 显示对话气泡`);
    assert.equal(taskLists.at(-1)!.some(task => task.id === id), false, '号角不进入小地图任务图标');
    assert.equal(interactionLists.at(-1)!.some(point => point.id === id), true, '号角显示小地图交互圆环');
  }

  assert.equal(session.interact('horn-eeb4761a', 'quest-npc-npc-290', 'npc-290'), true);
  scene.refreshState();
  assert.equal(markerFiles.get('quest-npc-npc-290'), undefined, '已吹响的号角清除头顶对话气泡');
  assert.equal(interactionLists.at(-1)!.some(point => point.id === 'quest-npc-npc-290'), false, '已吹响的号角移除小地图交互圆环');
  for (const id of ['quest-npc-npc-291', 'quest-npc-npc-292', 'quest-npc-npc-293']) {
    assert.equal(markerFiles.get(id), 'assets/ui/minimap/talk.png', `未吹响的 ${id} 保留对话气泡`);
    assert.equal(interactionLists.at(-1)!.some(point => point.id === id), true, `未吹响的 ${id} 保留小地图交互圆环`);
  }
});
