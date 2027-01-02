import { EventEmitter } from 'node:events';
import { createRequire, registerHooks } from 'node:module';
import type Phaser from 'phaser';
import type { StoryStageScene } from '../../src/scenes/story-stage-scene.ts';

const require = createRequire(import.meta.url);
const PhaserEventEmitter = require('../../node_modules/phaser/src/events/EventEmitter.js') as typeof Phaser.Events.EventEmitter;
const ArcadeWorld = require('../../node_modules/phaser/src/physics/arcade/World.js') as typeof Phaser.Physics.Arcade.World;
const bodyUrl = new URL('../../node_modules/phaser/src/physics/arcade/Body.js', import.meta.url).href;

const STORY_STAGE_PHASER_STUB = `
import Body from ${JSON.stringify(bodyUrl)};
export default {
  BlendModes: { NORMAL: 0, ADD: 1, MULTIPLY: 2, SCREEN: 3 },
  TintModes: { FILL: 0, OVERLAY: 1 },
  Math: {
    DegToRad: (degrees) => (degrees * Math.PI) / 180,
    RadToDeg: (radians) => (radians * 180) / Math.PI,
  },
  GameObjects: {
    Particles: {
      ParticleProcessor: class {
        constructor(x = 0, y = 0, active = true) {
          this.x = x;
          this.y = y;
          this.active = active;
          this.emitter = null;
        }
        update() {}
        destroy() {
          this.emitter = null;
        }
      },
    },
  },
  Geom: {
    Rectangle: class {
      constructor(x = 0, y = 0, width = 0, height = 0) {
        this.x = x; this.y = y; this.width = width; this.height = height;
      }
      static Contains(area, x, y) {
        if (!area || typeof area !== 'object') return true;
        return x >= area.x && y >= area.y && x <= area.x + area.width && y <= area.y + area.height;
      }
    },
  },
  Core: { Events: { POST_RENDER: 'postrender' } },
  Scenes: { Events: { CREATE: 'create', SHUTDOWN: 'shutdown', PRE_UPDATE: 'preupdate', POST_UPDATE: 'postupdate', PRE_RENDER: 'prerender', RENDER: 'render' } },
  Cameras: { Scene2D: { Events: { PAN_COMPLETE: 'pancomplete' } } },
  Input: { Events: { POINTER_DOWN: 'pointerdown' } },
  Scene: class { constructor(config) { this.config = config; } },
  Physics: { Arcade: { Body } },
};
`;

let cachedStoryStageSceneCtor: typeof StoryStageScene | undefined;

/** 注册带真实 Phaser `Arcade.Body` 的模块解析钩子，供舞台与世界场景测试复用真实 `MovementWorld`。 */
export function installStoryStagePhaserHooks() {
  return registerHooks({
    resolve(specifier, context, next) {
      return specifier === 'phaser'
        ? { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(STORY_STAGE_PHASER_STUB)}` }
        : next(specifier, context);
    },
  });
}

/** 动态加载真实 `StoryStageScene` 类（内置真实 Phaser `Arcade.Body`，零原型反射）。 */
export async function loadStoryStageSceneClass(): Promise<typeof StoryStageScene> {
  if (cachedStoryStageSceneCtor) return cachedStoryStageSceneCtor;
  const hook = installStoryStagePhaserHooks();
  try {
    const mod = await import('../../src/scenes/story-stage-scene.ts');
    cachedStoryStageSceneCtor = mod.StoryStageScene;
    return cachedStoryStageSceneCtor;
  } finally {
    hook.deregister();
  }
}

interface StageImageDouble {
  key: string;
  x: number;
  y: number;
  originX: number;
  originY: number;
  depth: number;
  blend: number | null;
  visible: boolean;
  crop: { x: number; y: number; width: number; height: number } | null;
  cropCalls: number;
  scene: unknown;
  destroyed: boolean;
  setOrigin(ox?: number, oy?: number): StageImageDouble;
  setDepth(value: number): StageImageDouble;
  setFlipX(value?: boolean): StageImageDouble;
  setBlendMode(value: number): StageImageDouble;
  setVisible(value: boolean): StageImageDouble;
  setCrop(cx?: number, cy?: number, cw?: number, ch?: number): StageImageDouble;
  destroy(): void;
}

interface StoryStageHostOptions {
  width?: number;
  height?: number;
  existingTexture?: (key: string, dynamicTextures: Set<string>, canvasTextures: Map<string, { width: number; height: number }>) => boolean;
  onAddContainer?: () => void;
}

/** 构造真实 `Arcade.World` + 容器/贴图替身，可直接挂到 `StoryStageScene` 运行真实 `MovementWorld`。 */
export function createStoryStageHost(options: StoryStageHostOptions = {}) {
  const width = options.width ?? 960;
  const height = options.height ?? 640;
  const events = new PhaserEventEmitter();
  const renderer = new EventEmitter();
  const images: StageImageDouble[] = [];
  const dynamicTextures = new Set<string>();
  const canvasTextures = new Map<string, { width: number; height: number }>();

  const addImage = (x = 0, y = 0, key = ''): StageImageDouble => {
    const image: StageImageDouble = {
      key,
      x,
      y,
      originX: 0,
      originY: 0,
      depth: 0,
      blend: null,
      visible: true,
      crop: null,
      cropCalls: 0,
      scene: {},
      destroyed: false,
      setOrigin(ox = 0, oy = 0) {
        image.originX = ox;
        image.originY = oy;
        return image;
      },
      setDepth(value: number) {
        image.depth = value;
        return image;
      },
      setFlipX() {
        return image;
      },
      setBlendMode(value: number) {
        image.blend = value;
        return image;
      },
      setVisible(value: boolean) {
        image.visible = value;
        return image;
      },
      setCrop(cx?: number, cy?: number, cw?: number, ch?: number) {
        image.cropCalls++;
        image.crop = cx === undefined ? null : { x: cx, y: cy!, width: cw!, height: ch! };
        return image;
      },
      destroy() {
        image.destroyed = true;
        image.scene = undefined;
      },
    };
    images.push(image);
    return image;
  };

  const addContainer = (x = 0, y = 0) => {
    options.onAddContainer?.();
    const children: unknown[] = [];
    const emitter = new EventEmitter();
    return Object.assign(emitter, {
      x,
      y,
      scaleX: 1,
      scaleY: 1,
      angle: 0,
      rotation: 0,
      displayOriginX: 0,
      displayOriginY: 0,
      active: true,
      visible: true,
      alpha: 1,
      depth: y,
      name: '',
      list: children,
      scene: {} as unknown,
      body: null as unknown,
      setName(name: string) {
        this.name = name;
        return this;
      },
      setDepth(d: number) {
        this.depth = d;
        return this;
      },
      setPosition(nx: number, ny: number) {
        this.x = nx;
        this.y = ny;
        return this;
      },
      setVisible(v: boolean) {
        this.visible = v;
        return this;
      },
      setAlpha(a: number) {
        this.alpha = a;
        return this;
      },
      add(child: unknown) {
        if (Array.isArray(child)) children.push(...child);
        else children.push(child);
        return this;
      },
      remove(child: unknown) {
        const index = children.indexOf(child);
        if (index >= 0) children.splice(index, 1);
        return this;
      },
      removeAll(destroyChild = false) {
        if (destroyChild) {
          for (const child of children) (child as { destroy?: () => void })?.destroy?.();
        }
        children.length = 0;
        return this;
      },
      setActive(value: boolean) {
        this.active = value;
        return this;
      },
      setScale(sx: number, sy = sx) {
        this.scaleX = sx;
        this.scaleY = sy;
        return this;
      },
      setRotation(angle: number) {
        this.rotation = angle;
        return this;
      },
      addAt(child: unknown, index: number) {
        children.splice(index, 0, child);
        return this;
      },
      getIndex(child: unknown) {
        return children.indexOf(child);
      },
      moveTo() {
        return this;
      },
      destroy() {
        emitter.emit('destroy');
        this.scene = undefined;
        this.active = false;
      },
    });
  };

  const addSprite = () =>
    Object.assign(new EventEmitter(), {
      scene: {} as unknown,
      visible: true,
      anims: {
        progress: 0,
        currentAnim: {},
        isPlaying: false,
        timeScale: 1,
        accumulator: 0,
        getProgress() { return this.progress; },
        setProgress(v: number) { this.progress = v; },
        stop() { this.isPlaying = false; },
        pause() { this.isPlaying = false; },
        resume() { this.isPlaying = true; },
      },
      setTexture() { return this; },
      setPosition() { return this; },
      setVisible(v: boolean) { this.visible = v; return this; },
      setActive() { return this; },
      setAlpha() { return this; },
      setOrigin() { return this; },
      setBlendMode() { return this; },
      setScale() { return this; },
      setFlipX() { return this; },
      setTint() { return this; },
      setTintMode() { return this; },
      clearTint() { return this; },
      setFrame() { return this; },
      setDepth() { return this; },
      play() { this.anims.isPlaying = true; return this; },
      destroy() { this.scene = undefined; },
    });

  const addGroup = () => {
    const members = new Set<unknown>();
    return {
      scene: {},
      add(member: unknown) { members.add(member); },
      remove(member: unknown) { members.delete(member); },
      destroy() { members.clear(); },
    };
  };

  const camera = {
    scrollX: 0,
    scrollY: 0,
    width,
    height,
    zoom: 1,
    setBackgroundColor() { return camera; },
    setZoom() { return camera; },
    setRoundPixels() { return camera; },
    setBounds() { return camera; },
    centerOn() { return camera; },
    startFollow() { return camera; },
    setVisible() { return camera; },
  };

  const host: Record<string, unknown> = {
    events,
    scale: { width, height, on() {}, off() {} },
    game: {
      canvas: { getBoundingClientRect: () => ({ width, height }) },
      renderer,
    },
    sys: { isActive: () => true, scale: { width, height }, settings: { key: 'story-stage' } },
    cameras: { main: camera },
    scene: { get: () => undefined },
    add: {
      image: addImage,
      container: addContainer,
      sprite: addSprite,
      group: addGroup,
      rectangle: () => ({
        scene: {} as unknown,
        setOrigin() { return this; },
        setScrollFactor() { return this; },
        setDepth() { return this; },
        setAlpha() { return this; },
        setSize() { return this; },
        setFillStyle() { return this; },
        setVisible() { return this; },
        destroy() { this.scene = undefined; },
      }),
      layer: () => ({
        scene: {},
        setDepth() { return this; },
        setName() { return this; },
        setVisible() { return this; },
        add() { return this; },
        remove() { return this; },
        destroy() {},
      }),
    },
    textures: {
      exists: (key: string) =>
        options.existingTexture
          ? options.existingTexture(key, dynamicTextures, canvasTextures)
          : !key.startsWith('weather-proc:') || canvasTextures.has(key),
      get: () => ({ has: () => true, add() {} }),
      remove: (key: string) => {
        dynamicTextures.delete(key);
        canvasTextures.delete(key);
      },
      addDynamicTexture: (key: string) => {
        dynamicTextures.add(key);
        return {
          clear() {},
          stamp() {},
          add() {},
          render() {},
        };
      },
      createCanvas: (key: string, w: number, h: number) => {
        canvasTextures.set(key, { width: w, height: h });
        return {
          key,
          context: {
            createImageData: (iw: number, ih: number) => ({ data: new Uint8ClampedArray(iw * ih * 4), width: iw, height: ih }),
            putImageData() {},
          },
          refresh() {},
        };
      },
    },
    anims: { exists: () => false, remove() {}, create() {}, generateFrameNumbers: () => [] },
    input: { enabled: true },
    load: { image() {}, start() {}, on() {}, once() {}, off() {} },
  };

  const physicsWorld = new ArcadeWorld(host as unknown as Phaser.Scene, { gravity: { x: 0, y: 0 }, debug: false });
  host.physics = {
    world: physicsWorld,
    add: {
      collider: (...args: Parameters<typeof physicsWorld.addCollider>) => physicsWorld.addCollider(...args),
    },
    pause() { physicsWorld.pause(); },
    resume() { physicsWorld.resume(); },
  } as unknown as Phaser.Physics.Arcade.ArcadePhysics;

  return {
    host,
    events,
    images,
    dynamicTextures,
    canvasTextures,
    physicsWorld,
    attach(target: object) {
      Object.assign(target, host);
    },
    destroy() {
      physicsWorld.destroy();
    },
  };
}
