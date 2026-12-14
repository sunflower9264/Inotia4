import Phaser from 'phaser';
import type { PrecipitationKind } from '../domain/weather-climate.ts';
import {
  PARTICLE_HORIZONTAL_MARGIN,
  PARTICLE_VERTICAL_MARGIN,
  RAIN_SPLASH_FADE_IN_END,
  RAIN_SPLASH_FRAME_COUNT,
  RAIN_SPLASH_FRAME_SIZE,
  SNOW_FADE_IN_END,
  SNOW_FLAKE_FRAME_COUNT,
  SNOW_FLAKE_FRAME_SIZE,
  SNOW_MELT_FRAME_COUNT,
  SNOW_MELT_FRAME_SIZE,
  buildPrecipitationParticlePlan,
  pickSnowDepthTier,
  type PrecipitationParticlePlan,
  type PrecipitationTuning,
  type SnowDepthTier,
} from '../domain/weather-precipitation.ts';

export const RAIN_TEXTURE_KEY = 'weather-proc:rain';
export const RAIN_SPLASH_TEXTURE_KEY = 'weather-proc:rain-splash';
export const SNOW_TEXTURE_KEY = 'weather-proc:snow';
export const SNOW_MELT_TEXTURE_KEY = 'weather-proc:snow-melt';

const DEG_TO_RAD = Math.PI / 180;

const ParticleProcessorBase: typeof Phaser.GameObjects.Particles.ParticleProcessor =
  Phaser.GameObjects?.Particles?.ParticleProcessor
  ?? (class {
    x: number;
    y: number;
    active: boolean;
    constructor(x = 0, y = 0, active = true) {
      this.x = x;
      this.y = y;
      this.active = active;
    }
    update(): void {}
    destroy(): void {}
  } as unknown as typeof Phaser.GameObjects.Particles.ParticleProcessor);

export class HorizontalWrapProcessor extends ParticleProcessorBase {
  private width: number;
  private readonly margin: number;

  constructor(width: number, margin: number) {
    super(0, 0, true);
    this.width = Math.max(1, width);
    this.margin = Math.max(0, margin);
  }

  setWidth(width: number): void {
    this.width = Math.max(1, width);
  }

  override update(particle: Phaser.GameObjects.Particles.Particle): void {
    const minX = -this.margin;
    const maxX = this.width + this.margin;
    if (particle.x < minX || particle.x > maxX) {
      const span = this.width + this.margin * 2;
      const offset = (((particle.x - minX) % span) + span) % span;
      particle.x = minX + offset;
    }
  }
}

export class SplashFrameProcessor extends ParticleProcessorBase {
  private readonly frames: readonly Phaser.Textures.Frame[];

  constructor(frames: readonly Phaser.Textures.Frame[]) {
    super(0, 0, true);
    this.frames = frames;
  }

  override update(
    particle: Phaser.GameObjects.Particles.Particle,
    _delta: number,
    _step: number,
    t: number,
  ): void {
    if (!this.frames.length) return;
    const clamped = Math.min(1, Math.max(0, t));
    const index = Math.min(this.frames.length - 1, Math.floor(clamped * this.frames.length));
    particle.frame = this.frames[index]!;
  }
}

export interface SnowParticleState {
  readonly tier: SnowDepthTier;
  readonly windOffset: number;
  readonly swayPhase: number;
  readonly swayFreq: number;
  ageSec: number;
}

export class SnowSwayProcessor extends ParticleProcessorBase {
  private readonly states = new WeakMap<Phaser.GameObjects.Particles.Particle, SnowParticleState>();
  private readonly frames: readonly Phaser.Textures.Frame[];
  private baseSpeedX: number;
  private baseSpeedY: number;
  private baseScale: number;
  private fallDistance: number;
  private fadeIn: boolean;

  constructor(frames: readonly Phaser.Textures.Frame[], plan: PrecipitationParticlePlan) {
    super(0, 0, true);
    this.frames = frames;
    this.baseSpeedX = plan.speedX;
    this.baseSpeedY = plan.speedY;
    this.baseScale = plan.scale;
    this.fallDistance = plan.fallDistance;
    this.fadeIn = plan.snowMelt;
  }

  syncPlan(plan: PrecipitationParticlePlan): void {
    this.baseSpeedX = plan.speedX;
    this.baseSpeedY = plan.speedY;
    this.baseScale = plan.scale;
    this.fallDistance = plan.fallDistance;
    this.fadeIn = plan.snowMelt;
  }

  assignParticle(
    particle: Phaser.GameObjects.Particles.Particle,
    randomUnit?: number,
    phaseUnit?: number,
    windUnit?: number,
  ): SnowParticleState {
    const tier = pickSnowDepthTier(randomUnit ?? Math.random());
    const windOffset = ((windUnit ?? Math.random()) * 2 - 1) * 10;
    const swayPhase = (phaseUnit ?? Math.random()) * Math.PI * 2;
    const swayFreq = tier.swayFreq * (0.9 + (phaseUnit ?? Math.random()) * 0.2);
    const state: SnowParticleState = {
      tier,
      windOffset,
      swayPhase,
      swayFreq,
      ageSec: 0,
    };
    if (this.frames.length > 0) {
      const frame = this.frames[tier.frameIndex];
      if (frame) particle.frame = frame;
    }
    const scaled = this.baseScale * tier.scaleFactor;
    particle.scaleX = scaled;
    particle.scaleY = scaled;
    const speedY = this.baseSpeedY * tier.speedFactor;
    particle.velocityY = speedY;
    particle.velocityX = this.baseSpeedX * tier.speedFactor + windOffset + Math.sin(swayPhase) * tier.swayAmp;
    particle.angle = 0;
    particle.rotation = 0;
    particle.life = (this.fallDistance / speedY) * 1000;
    particle.lifeCurrent = particle.life;
    particle.alpha = this.fadeIn ? 0 : tier.alpha;
    this.states.set(particle, state);
    return state;
  }

  getState(particle: Phaser.GameObjects.Particles.Particle): SnowParticleState | undefined {
    return this.states.get(particle);
  }

  override update(
    particle: Phaser.GameObjects.Particles.Particle,
    _delta: number,
    step: number,
    t: number,
  ): void {
    const state = this.states.get(particle) ?? this.assignParticle(particle);
    state.ageSec += step;
    particle.velocityX =
      this.baseSpeedX * state.tier.speedFactor +
      state.windOffset +
      Math.sin(state.ageSec * state.swayFreq + state.swayPhase) * state.tier.swayAmp;
    particle.velocityY = this.baseSpeedY * state.tier.speedFactor;
    if (this.fadeIn && t < SNOW_FADE_IN_END) {
      particle.alpha = (Math.max(0, t) / SNOW_FADE_IN_END) * state.tier.alpha;
    } else {
      particle.alpha = state.tier.alpha;
    }
  }
}

export class MapBoundsClipProcessor extends ParticleProcessorBase {
  private width: number;
  private height: number;

  constructor(width: number, height: number) {
    super(0, 0, true);
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
  }

  setBounds(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
  }

  override update(particle: Phaser.GameObjects.Particles.Particle): void {
    if (particle.x < 0 || particle.x > this.width || particle.y < 0 || particle.y > this.height) {
      particle.alpha = 0;
    }
  }
}

function collectTextureFrames(texture: Phaser.Textures.Texture, frameCount: number): Phaser.Textures.Frame[] {
  const frames: Phaser.Textures.Frame[] = [];
  for (let frameIndex = 0; frameIndex < frameCount; frameIndex++) {
    frames.push(texture.get(frameIndex));
  }
  return frames;
}

function registerStripFrames(
  texture: Phaser.Textures.CanvasTexture,
  frameCount: number,
  frameSize: number,
): void {
  for (let frameIndex = 0; frameIndex < frameCount; frameIndex++) {
    texture.add(
      frameIndex,
      0,
      frameIndex * frameSize,
      0,
      frameSize,
      frameSize,
    );
  }
}

export function ensureRainTexture(scene: Phaser.Scene): string {
  if (scene.textures.exists(RAIN_TEXTURE_KEY)) return RAIN_TEXTURE_KEY;
  const texture = scene.textures.createCanvas(RAIN_TEXTURE_KEY, 4, 24);
  if (!texture) throw new Error('无法创建雨滴纹理');
  try {
    const context = texture.context;
    const gradient = context.createLinearGradient(0, 0, 0, 24);
    gradient.addColorStop(0, 'rgba(214, 238, 255, 0)');
    gradient.addColorStop(0.3, 'rgba(214, 238, 255, 0.85)');
    gradient.addColorStop(0.75, 'rgba(166, 210, 255, 0.95)');
    gradient.addColorStop(1, 'rgba(166, 210, 255, 0)');
    context.fillStyle = gradient;
    context.fillRect(1, 0, 2, 24);
    texture.refresh();
    return RAIN_TEXTURE_KEY;
  } catch (error) {
    if (scene.textures.exists(RAIN_TEXTURE_KEY)) scene.textures.remove(RAIN_TEXTURE_KEY);
    throw error;
  }
}

export function ensureRainSplashTexture(scene: Phaser.Scene): { key: string; frames: Phaser.Textures.Frame[] } {
  if (scene.textures.exists(RAIN_SPLASH_TEXTURE_KEY)) {
    const existing = scene.textures.get(RAIN_SPLASH_TEXTURE_KEY);
    return { key: RAIN_SPLASH_TEXTURE_KEY, frames: collectTextureFrames(existing, RAIN_SPLASH_FRAME_COUNT) };
  }

  const texture = scene.textures.createCanvas(
    RAIN_SPLASH_TEXTURE_KEY,
    RAIN_SPLASH_FRAME_COUNT * RAIN_SPLASH_FRAME_SIZE,
    RAIN_SPLASH_FRAME_SIZE,
  );
  if (!texture) throw new Error('无法创建雨滴溅射纹理');
  try {
    const context = texture.context;

    const ox0 = 0;
    context.fillStyle = '#b8dcff';
    context.fillRect(ox0 + 6, 9, 4, 2);
    context.fillStyle = '#eef8ff';
    context.fillRect(ox0 + 7, 10, 2, 1);
    context.fillRect(ox0 + 7, 8, 2, 1);

    const ox1 = RAIN_SPLASH_FRAME_SIZE;
    context.fillStyle = '#b8dcff';
    context.fillRect(ox1 + 6, 8, 4, 1);
    context.fillRect(ox1 + 6, 11, 4, 1);
    context.fillRect(ox1 + 4, 9, 2, 2);
    context.fillRect(ox1 + 10, 9, 2, 2);
    context.fillStyle = '#eef8ff';
    context.fillRect(ox1 + 7, 8, 2, 1);
    context.fillRect(ox1 + 5, 6, 1, 2);
    context.fillRect(ox1 + 8, 5, 1, 2);
    context.fillRect(ox1 + 11, 6, 1, 2);

    const ox2 = RAIN_SPLASH_FRAME_SIZE * 2;
    context.fillStyle = 'rgba(190, 226, 255, 0.78)';
    context.fillRect(ox2 + 5, 8, 6, 1);
    context.fillRect(ox2 + 5, 12, 6, 1);
    context.fillRect(ox2 + 3, 9, 2, 1);
    context.fillRect(ox2 + 11, 9, 2, 1);
    context.fillRect(ox2 + 2, 10, 1, 1);
    context.fillRect(ox2 + 13, 10, 1, 1);
    context.fillRect(ox2 + 3, 11, 2, 1);
    context.fillRect(ox2 + 11, 11, 2, 1);
    context.fillStyle = 'rgba(226, 244, 255, 0.85)';
    context.fillRect(ox2 + 3, 6, 1, 2);
    context.fillRect(ox2 + 12, 6, 1, 2);
    context.fillRect(ox2 + 8, 7, 1, 1);

    const ox3 = RAIN_SPLASH_FRAME_SIZE * 3;
    context.fillStyle = 'rgba(176, 218, 255, 0.42)';
    context.fillRect(ox3 + 4, 7, 3, 1);
    context.fillRect(ox3 + 9, 7, 3, 1);
    context.fillRect(ox3 + 2, 8, 2, 1);
    context.fillRect(ox3 + 12, 8, 2, 1);
    context.fillRect(ox3 + 1, 9, 1, 2);
    context.fillRect(ox3 + 14, 9, 1, 2);
    context.fillRect(ox3 + 2, 11, 2, 1);
    context.fillRect(ox3 + 12, 11, 2, 1);
    context.fillRect(ox3 + 5, 12, 2, 1);
    context.fillRect(ox3 + 9, 12, 2, 1);

    registerStripFrames(texture, RAIN_SPLASH_FRAME_COUNT, RAIN_SPLASH_FRAME_SIZE);
    texture.refresh();
    return { key: RAIN_SPLASH_TEXTURE_KEY, frames: collectTextureFrames(texture, RAIN_SPLASH_FRAME_COUNT) };
  } catch (error) {
    if (scene.textures.exists(RAIN_SPLASH_TEXTURE_KEY)) scene.textures.remove(RAIN_SPLASH_TEXTURE_KEY);
    throw error;
  }
}

export function ensureSnowTexture(scene: Phaser.Scene): { key: string; frames: Phaser.Textures.Frame[] } {
  if (scene.textures.exists(SNOW_TEXTURE_KEY)) {
    const existing = scene.textures.get(SNOW_TEXTURE_KEY);
    return { key: SNOW_TEXTURE_KEY, frames: collectTextureFrames(existing, SNOW_FLAKE_FRAME_COUNT) };
  }

  const texture = scene.textures.createCanvas(
    SNOW_TEXTURE_KEY,
    SNOW_FLAKE_FRAME_COUNT * SNOW_FLAKE_FRAME_SIZE,
    SNOW_FLAKE_FRAME_SIZE,
  );
  if (!texture) throw new Error('无法创建雪花纹理');
  try {
    const context = texture.context;

    const ox0 = 0;
    context.fillStyle = 'rgba(104, 152, 206, 0.72)';
    context.fillRect(ox0 + 5, 3, 1, 2);
    context.fillRect(ox0 + 3, 5, 2, 1);
    context.fillStyle = '#ffffff';
    context.fillRect(ox0 + 3, 3, 2, 2);

    const ox1 = SNOW_FLAKE_FRAME_SIZE;
    context.fillStyle = '#78a7d8';
    context.fillRect(ox1 + 2, 2, 1, 1);
    context.fillRect(ox1 + 4, 2, 1, 1);
    context.fillRect(ox1 + 2, 4, 1, 1);
    context.fillRect(ox1 + 4, 4, 1, 1);
    context.fillRect(ox1 + 3, 5, 1, 1);
    context.fillRect(ox1 + 5, 3, 1, 1);
    context.fillStyle = '#ffffff';
    context.fillRect(ox1 + 2, 3, 3, 1);
    context.fillRect(ox1 + 3, 2, 1, 3);

    const ox2 = SNOW_FLAKE_FRAME_SIZE * 2;
    context.fillStyle = '#6d9ed2';
    context.fillRect(ox2 + 2, 2, 1, 1);
    context.fillRect(ox2 + 4, 2, 1, 1);
    context.fillRect(ox2 + 2, 4, 1, 1);
    context.fillRect(ox2 + 4, 4, 1, 1);
    context.fillRect(ox2 + 3, 6, 1, 1);
    context.fillRect(ox2 + 6, 3, 1, 1);
    context.fillRect(ox2 + 1, 4, 1, 1);
    context.fillRect(ox2 + 4, 5, 1, 1);
    context.fillStyle = '#ffffff';
    context.fillRect(ox2 + 1, 3, 5, 1);
    context.fillRect(ox2 + 3, 1, 1, 5);

    const ox3 = SNOW_FLAKE_FRAME_SIZE * 3;
    context.fillStyle = '#6e9fd2';
    context.fillRect(ox3 + 3, 0, 2, 1);
    context.fillRect(ox3 + 3, 7, 2, 1);
    context.fillRect(ox3 + 0, 3, 1, 2);
    context.fillRect(ox3 + 7, 3, 1, 2);
    context.fillRect(ox3 + 2, 1, 1, 1);
    context.fillRect(ox3 + 5, 1, 1, 1);
    context.fillRect(ox3 + 1, 2, 1, 1);
    context.fillRect(ox3 + 6, 2, 1, 1);
    context.fillRect(ox3 + 1, 5, 1, 1);
    context.fillRect(ox3 + 6, 5, 1, 1);
    context.fillRect(ox3 + 2, 6, 1, 1);
    context.fillRect(ox3 + 5, 6, 1, 1);
    context.fillStyle = '#ffffff';
    context.fillRect(ox3 + 1, 3, 6, 2);
    context.fillRect(ox3 + 3, 1, 2, 6);
    context.fillRect(ox3 + 1, 1, 1, 1);
    context.fillRect(ox3 + 6, 1, 1, 1);
    context.fillRect(ox3 + 1, 6, 1, 1);
    context.fillRect(ox3 + 6, 6, 1, 1);

    registerStripFrames(texture, SNOW_FLAKE_FRAME_COUNT, SNOW_FLAKE_FRAME_SIZE);
    texture.refresh();
    return { key: SNOW_TEXTURE_KEY, frames: collectTextureFrames(texture, SNOW_FLAKE_FRAME_COUNT) };
  } catch (error) {
    if (scene.textures.exists(SNOW_TEXTURE_KEY)) scene.textures.remove(SNOW_TEXTURE_KEY);
    throw error;
  }
}

export function ensureSnowMeltTexture(scene: Phaser.Scene): { key: string; frames: Phaser.Textures.Frame[] } {
  if (scene.textures.exists(SNOW_MELT_TEXTURE_KEY)) {
    const existing = scene.textures.get(SNOW_MELT_TEXTURE_KEY);
    return { key: SNOW_MELT_TEXTURE_KEY, frames: collectTextureFrames(existing, SNOW_MELT_FRAME_COUNT) };
  }

  const texture = scene.textures.createCanvas(
    SNOW_MELT_TEXTURE_KEY,
    SNOW_MELT_FRAME_COUNT * SNOW_MELT_FRAME_SIZE,
    SNOW_MELT_FRAME_SIZE,
  );
  if (!texture) throw new Error('无法创建雪花轻融纹理');
  try {
    const context = texture.context;

    const ox0 = 0;
    context.fillStyle = '#7caad8';
    context.fillRect(ox0 + 4, 8, 4, 1);
    context.fillRect(ox0 + 3, 7, 1, 1);
    context.fillRect(ox0 + 8, 7, 1, 1);
    context.fillStyle = '#ffffff';
    context.fillRect(ox0 + 4, 6, 4, 2);

    const ox1 = SNOW_MELT_FRAME_SIZE;
    context.fillStyle = 'rgba(120, 168, 216, 0.7)';
    context.fillRect(ox1 + 3, 8, 6, 1);
    context.fillRect(ox1 + 2, 7, 1, 1);
    context.fillRect(ox1 + 9, 7, 1, 1);
    context.fillStyle = 'rgba(242, 249, 255, 0.9)';
    context.fillRect(ox1 + 3, 6, 6, 2);

    const ox2 = SNOW_MELT_FRAME_SIZE * 2;
    context.fillStyle = 'rgba(120, 168, 216, 0.45)';
    context.fillRect(ox2 + 4, 8, 4, 1);
    context.fillStyle = 'rgba(230, 244, 255, 0.6)';
    context.fillRect(ox2 + 4, 6, 4, 2);

    const ox3 = SNOW_MELT_FRAME_SIZE * 3;
    context.fillStyle = 'rgba(216, 238, 255, 0.3)';
    context.fillRect(ox3 + 5, 7, 2, 1);

    registerStripFrames(texture, SNOW_MELT_FRAME_COUNT, SNOW_MELT_FRAME_SIZE);
    texture.refresh();
    return { key: SNOW_MELT_TEXTURE_KEY, frames: collectTextureFrames(texture, SNOW_MELT_FRAME_COUNT) };
  } catch (error) {
    if (scene.textures.exists(SNOW_MELT_TEXTURE_KEY)) scene.textures.remove(SNOW_MELT_TEXTURE_KEY);
    throw error;
  }
}

function buildParticleConfig(
  plan: PrecipitationParticlePlan,
  getWidth: () => number,
  getHeight: () => number,
  clipToBounds: boolean,
): Phaser.Types.GameObjects.Particles.ParticleEmitterConfig {
  const rainAlpha: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig['alpha'] = clipToBounds
    ? {
        onEmit: (particle) => {
          if (plan.rainSplash) return 0;
          if (!particle) return plan.particleAlphaMax;
          if (particle.x < 0 || particle.x > getWidth() || particle.y < 0 || particle.y > getHeight()) {
            return 0;
          }
          return plan.particleAlphaMax;
        },
        onUpdate: (particle, _key, t) => {
          if (particle.x < 0 || particle.x > getWidth() || particle.y < 0 || particle.y > getHeight()) {
            return 0;
          }
          if (!plan.rainSplash) return plan.particleAlphaMax;
          return t < RAIN_SPLASH_FADE_IN_END
            ? (t / RAIN_SPLASH_FADE_IN_END) * plan.particleAlphaMax
            : plan.particleAlphaMax;
        },
      }
    : (plan.rainSplash
      ? {
          onEmit: () => 0,
          onUpdate: (_particle, _key, t) =>
            t < RAIN_SPLASH_FADE_IN_END
              ? (t / RAIN_SPLASH_FADE_IN_END) * plan.particleAlphaMax
              : plan.particleAlphaMax,
        }
      : plan.particleAlphaMax);

  return {
    ...(plan.kind === 'snow' ? { frame: 0 } : {}),
    x: { min: 0, max: getWidth() },
    y: plan.spawnYMin === plan.spawnYMax ? plan.spawnYMin : { min: plan.spawnYMin, max: plan.spawnYMax },
    frequency: plan.frequency,
    speedX: plan.speedXVariance > 0
      ? { min: plan.speedX - plan.speedXVariance, max: plan.speedX + plan.speedXVariance }
      : plan.speedX,
    speedY: plan.speedY,
    lifespan: plan.lifespan,
    rotate: plan.rotate,
    scale: plan.kind === 'rain' ? plan.scale : { min: plan.scaleMin, max: plan.scaleMax },
    alpha: plan.kind === 'rain' ? rainAlpha : { min: plan.particleAlphaMin, max: plan.particleAlphaMax },
    blendMode: plan.kind === 'rain' ? Phaser.BlendModes.SCREEN : Phaser.BlendModes.NORMAL,
    maxParticles: 0,
    maxAliveParticles: plan.maxAliveParticles,
    emitting: true,
  };
}

function buildSplashConfig(
  plan: PrecipitationParticlePlan,
): Phaser.Types.GameObjects.Particles.ParticleEmitterConfig {
  return {
    frame: 0,
    frequency: -1,
    emitting: false,
    speed: 0,
    lifespan: plan.splashLifespan,
    scale: { min: plan.splashScaleMin, max: plan.splashScaleMax },
    alpha: { start: 0.95, end: 0.25 },
    blendMode: Phaser.BlendModes.SCREEN,
    maxParticles: 0,
    maxAliveParticles: plan.splashMaxAlive,
  };
}

function buildSnowMeltConfig(
  plan: PrecipitationParticlePlan,
): Phaser.Types.GameObjects.Particles.ParticleEmitterConfig {
  return {
    frame: 0,
    frequency: -1,
    emitting: false,
    speed: 0,
    lifespan: plan.meltLifespan,
    scale: { min: plan.meltScaleMin, max: plan.meltScaleMax },
    alpha: { start: 0.9, end: 0.2 },
    blendMode: Phaser.BlendModes.NORMAL,
    maxParticles: 0,
    maxAliveParticles: plan.meltMaxAlive,
  };
}

function clearGroundEmitter(groundEmitter: Phaser.GameObjects.Particles.ParticleEmitter): void {
  groundEmitter.forEachAlive((particle) => {
    particle.x = 0;
    particle.y = 0;
  }, undefined);
  groundEmitter.killAll();
}

function syncAliveParticles(
  emitter: Phaser.GameObjects.Particles.ParticleEmitter,
  snowSwayProcessor: SnowSwayProcessor | null,
  prevPlan: PrecipitationParticlePlan,
  nextPlan: PrecipitationParticlePlan,
  stageHeight: number,
): void {
  const deltaSpeedX = nextPlan.speedX - prevPlan.speedX;
  const rotationRad = nextPlan.kind === 'rain' ? nextPlan.rotate * DEG_TO_RAD : 0;
  const groundModeChanged =
    nextPlan.rainSplash !== prevPlan.rainSplash ||
    nextPlan.snowMelt !== prevPlan.snowMelt;
  const recomputeLife =
    nextPlan.speedY !== prevPlan.speedY ||
    nextPlan.lifespan !== prevPlan.lifespan ||
    groundModeChanged;

  emitter.forEachAlive((particle) => {
    if (nextPlan.kind === 'rain') {
      particle.velocityX = nextPlan.speedX;
      particle.velocityY = nextPlan.speedY;
      particle.angle = nextPlan.rotate;
      particle.rotation = rotationRad;
      particle.scaleX = nextPlan.scale;
      particle.scaleY = nextPlan.scale;
      if (recomputeLife) {
        if (nextPlan.rainSplash && prevPlan.rainSplash) {
          const ratio = prevPlan.lifespan > 0
            ? Math.min(1, Math.max(0, particle.lifeCurrent / prevPlan.lifespan))
            : 0;
          particle.lifeCurrent = Math.max(16, ratio * nextPlan.lifespan);
          particle.life = Math.max(particle.lifeCurrent, nextPlan.lifespan);
        } else if (nextPlan.rainSplash && !prevPlan.rainSplash) {
          particle.lifeCurrent = Math.max(16, Math.min(particle.lifeCurrent, nextPlan.lifespan));
          particle.life = Math.max(particle.lifeCurrent, nextPlan.lifespan);
        } else {
          const remainingDist = Math.max(0, stageHeight + PARTICLE_VERTICAL_MARGIN - particle.y);
          const remainingMs = (remainingDist / nextPlan.speedY) * 1000;
          particle.lifeCurrent = Math.max(16, remainingMs);
          particle.life = Math.max(particle.lifeCurrent, nextPlan.lifespan);
        }
      }
      return;
    }

    const state = snowSwayProcessor?.getState(particle);
    const speedFactor = state ? state.tier.speedFactor : 1;
    const scaleFactor = state ? state.tier.scaleFactor : 1;
    if (state) {
      particle.velocityX =
        nextPlan.speedX * speedFactor +
        state.windOffset +
        Math.sin(state.ageSec * state.swayFreq + state.swayPhase) * state.tier.swayAmp;
    } else {
      particle.velocityX += deltaSpeedX;
    }
    particle.velocityY = nextPlan.speedY * speedFactor;
    particle.scaleX = nextPlan.scale * scaleFactor;
    particle.scaleY = particle.scaleX;
    if (recomputeLife) {
      const tierLife = (nextPlan.fallDistance / (nextPlan.speedY * speedFactor)) * 1000;
      if (nextPlan.snowMelt && prevPlan.snowMelt) {
        const prevTierLife = (prevPlan.fallDistance / (prevPlan.speedY * speedFactor)) * 1000;
        const ratio = prevTierLife > 0
          ? Math.min(1, Math.max(0, particle.lifeCurrent / prevTierLife))
          : 0;
        particle.lifeCurrent = Math.max(16, ratio * tierLife);
        particle.life = Math.max(particle.lifeCurrent, tierLife);
      } else if (nextPlan.snowMelt && !prevPlan.snowMelt) {
        particle.lifeCurrent = Math.max(16, Math.min(particle.lifeCurrent, tierLife));
        particle.life = Math.max(particle.lifeCurrent, tierLife);
      } else {
        const remainingDist = Math.max(0, stageHeight + PARTICLE_VERTICAL_MARGIN - particle.y);
        const remainingMs = (remainingDist / (nextPlan.speedY * speedFactor)) * 1000;
        particle.lifeCurrent = Math.max(16, remainingMs);
        particle.life = Math.max(particle.lifeCurrent, tierLife);
      }
    }
  }, undefined);
}

export interface PrecipitationLayerOptions {
  readonly kind: PrecipitationKind;
  readonly width: number;
  readonly height: number;
  readonly tuning: PrecipitationTuning;
  readonly precipitationDepth: number;
  readonly groundDepth: number;
  readonly clipToBounds?: boolean;
  readonly scaleWidthDensity?: boolean;
}

export interface PrecipitationLayerHandle {
  readonly kind: PrecipitationKind;
  setVisible(visible: boolean): void;
  setPaused(paused: boolean): void;
  syncTuning(tuning: PrecipitationTuning, nextWidth?: number, nextHeight?: number): void;
  destroy(): void;
}

export function createPrecipitationLayer(
  scene: Phaser.Scene,
  options: PrecipitationLayerOptions,
): PrecipitationLayerHandle {
  const kind = options.kind;
  const clipToBounds = options.clipToBounds ?? true;
  const scaleWidthDensity = options.scaleWidthDensity ?? false;
  let stageWidth = Math.max(1, Math.round(options.width));
  let stageHeight = Math.max(1, Math.round(options.height));
  let plan = buildPrecipitationParticlePlan(kind, options.tuning, stageHeight, scaleWidthDensity ? stageWidth : undefined);
  let visible = true;
  let paused = false;
  let destroyed = false;
  let prewarming = false;

  const getWidth = (): number => stageWidth;
  const getHeight = (): number => stageHeight;

  let emitter: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  let groundEmitter: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  let snowSwayProcessor: SnowSwayProcessor | null = null;
  let wrapProcessor: HorizontalWrapProcessor;
  let boundsClipProcessor: MapBoundsClipProcessor | null = null;

  try {
    if (kind === 'rain') {
      const textureKey = ensureRainTexture(scene);
      emitter = scene.add.particles(0, 0, textureKey, buildParticleConfig(plan, getWidth, getHeight, clipToBounds));
      emitter.setDepth(options.precipitationDepth);
      emitter.setAlpha(plan.alphaMultiplier);
    } else {
      const snow = ensureSnowTexture(scene);
      emitter = scene.add.particles(0, 0, snow.key, buildParticleConfig(plan, getWidth, getHeight, clipToBounds));
      emitter.setDepth(options.precipitationDepth);
      emitter.setAlpha(plan.alphaMultiplier);
      const sway = new SnowSwayProcessor(snow.frames, plan);
      snowSwayProcessor = sway;
      emitter.addParticleProcessor(sway);
      emitter.onParticleEmit((particle) => {
        sway.assignParticle(particle);
        boundsClipProcessor?.update(particle);
      });
    }

    wrapProcessor = new HorizontalWrapProcessor(stageWidth, PARTICLE_HORIZONTAL_MARGIN);
    emitter.addParticleProcessor(wrapProcessor);

    if (clipToBounds && kind === 'snow') {
      boundsClipProcessor = new MapBoundsClipProcessor(stageWidth, stageHeight);
      emitter.addParticleProcessor(boundsClipProcessor);
    }

    if (kind === 'rain') {
      const splash = ensureRainSplashTexture(scene);
      groundEmitter = scene.add.particles(0, 0, splash.key, buildSplashConfig(plan));
      groundEmitter.setDepth(options.groundDepth);
      groundEmitter.setAlpha(plan.alphaMultiplier);
      groundEmitter.addParticleProcessor(new SplashFrameProcessor(splash.frames));
    } else {
      const melt = ensureSnowMeltTexture(scene);
      groundEmitter = scene.add.particles(0, 0, melt.key, buildSnowMeltConfig(plan));
      groundEmitter.setDepth(options.groundDepth);
      groundEmitter.setAlpha(plan.alphaMultiplier);
      groundEmitter.addParticleProcessor(new SplashFrameProcessor(melt.frames));
    }

    const liveGround = groundEmitter;
    if (kind === 'rain') {
      emitter.onParticleDeath((particle) => {
        if (destroyed || prewarming || !plan.rainSplash) return;
        if (
          particle.x >= 0 &&
          particle.x <= stageWidth &&
          particle.y >= 0 &&
          particle.y <= stageHeight
        ) {
          liveGround.emitParticleAt(particle.x, particle.y, 1);
        }
      });
    } else {
      emitter.onParticleDeath((particle) => {
        if (destroyed || prewarming || !plan.snowMelt) return;
        const state = snowSwayProcessor?.getState(particle);
        if (state && !state.tier.meltsOnGround) return;
        if (
          particle.x >= 0 &&
          particle.x <= stageWidth &&
          particle.y >= 0 &&
          particle.y <= stageHeight
        ) {
          liveGround.emitParticleAt(particle.x, particle.y, 1);
        }
      });
    }

    prewarming = true;
    if (kind === 'rain' && plan.rainSplash) {
      emitter.fastForward(plan.prewarmMs, 50);
      prewarming = false;
      const stepMs = plan.splashLifespan / RAIN_SPLASH_FRAME_COUNT;
      for (let step = 0; step < RAIN_SPLASH_FRAME_COUNT; step++) {
        emitter.fastForward(stepMs, stepMs);
        liveGround.fastForward(stepMs, stepMs);
      }
    } else if (kind === 'snow' && plan.snowMelt) {
      emitter.fastForward(plan.prewarmMs, 50);
      prewarming = false;
      const stepMs = plan.meltLifespan / SNOW_MELT_FRAME_COUNT;
      for (let step = 0; step < SNOW_MELT_FRAME_COUNT; step++) {
        emitter.fastForward(stepMs, stepMs);
        liveGround.fastForward(stepMs, stepMs);
      }
    } else {
      emitter.fastForward(plan.prewarmMs, 50);
      prewarming = false;
    }
  } catch (error) {
    emitter?.destroy();
    groundEmitter?.destroy();
    throw error;
  }

  const liveEmitter = emitter;
  const liveGroundEmitter = groundEmitter;

  const syncRunState = (): void => {
    if (destroyed) return;
    const running = visible && !paused;
    if (running) {
      liveEmitter.resume();
      liveGroundEmitter.resume();
    } else {
      liveEmitter.pause();
      liveGroundEmitter.pause();
    }
  };

  return {
    kind,
    setVisible(nextVisible: boolean): void {
      if (destroyed) return;
      visible = nextVisible;
      liveEmitter.setVisible(visible);
      liveGroundEmitter.setVisible(visible);
      syncRunState();
    },
    setPaused(nextPaused: boolean): void {
      if (destroyed) return;
      paused = nextPaused;
      syncRunState();
    },
    syncTuning(tuning: PrecipitationTuning, nextWidth?: number, nextHeight?: number): void {
      if (destroyed) return;
      const resolvedWidth = nextWidth !== undefined ? Math.max(1, Math.round(nextWidth)) : stageWidth;
      const resolvedHeight = nextHeight !== undefined ? Math.max(1, Math.round(nextHeight)) : stageHeight;
      const resized = resolvedWidth !== stageWidth || resolvedHeight !== stageHeight;
      stageWidth = resolvedWidth;
      stageHeight = resolvedHeight;
      wrapProcessor.setWidth(stageWidth);
      boundsClipProcessor?.setBounds(stageWidth, stageHeight);

      const prevPlan = plan;
      const nextPlan = buildPrecipitationParticlePlan(kind, tuning, stageHeight, scaleWidthDensity ? stageWidth : undefined);
      const prevFlowCounter = liveEmitter.flowCounter;
      liveEmitter.setConfig(buildParticleConfig(nextPlan, getWidth, getHeight, clipToBounds));
      liveEmitter.flowCounter = Math.min(Math.max(0, prevFlowCounter), nextPlan.frequency);
      liveEmitter.setAlpha(nextPlan.alphaMultiplier);
      snowSwayProcessor?.syncPlan(nextPlan);

      syncAliveParticles(liveEmitter, snowSwayProcessor, prevPlan, nextPlan, stageHeight);

      liveGroundEmitter.setAlpha(nextPlan.alphaMultiplier);
      const groundActive = nextPlan.kind === 'rain' ? nextPlan.rainSplash : nextPlan.snowMelt;
      if (!groundActive) {
        clearGroundEmitter(liveGroundEmitter);
      } else {
        if (resized) clearGroundEmitter(liveGroundEmitter);
        liveGroundEmitter.setConfig(
          nextPlan.kind === 'rain' ? buildSplashConfig(nextPlan) : buildSnowMeltConfig(nextPlan),
        );
        const scaleRatio = prevPlan.scale > 0 ? nextPlan.scale / prevPlan.scale : 1;
        if (!resized && scaleRatio !== 1) {
          liveGroundEmitter.forEachAlive((particle) => {
            particle.scaleX *= scaleRatio;
            particle.scaleY = particle.scaleX;
          }, undefined);
        }
      }

      plan = nextPlan;
    },
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      liveEmitter.destroy();
      liveGroundEmitter.destroy();
    },
  };
}
