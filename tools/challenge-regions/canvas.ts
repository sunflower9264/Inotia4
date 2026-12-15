import sharp from 'sharp';
import type { TileMapEditor } from './tilemap.ts';

export const LEAP_GATE_SPRITE = 'assets/characters/leap-gate-253891b2/idle-south-normal.png';
export const MEMORY_DOOR_SPRITE = 'assets/characters/door-of-memories-1d4383e7/idle-south-normal.png';
export const LEAP_GATE_CANOPY_HEIGHT = 55;

export type Rgb = readonly [number, number, number];

export interface MaskedCopyOptions {
  readonly flipX?: boolean;
  readonly useAlpha?: boolean;
  readonly weight?: (x: number, y: number, r: number, g: number, b: number, a: number) => number;
  readonly tone?: (r: number, g: number, b: number, x: number, y: number) => Rgb;
}

export interface PatchContext {
  readonly ground: Canvas;
  readonly canopy: Canvas;
  readonly externalGround: (mapId: string) => Canvas;
  readonly externalCanopy: (mapId: string) => Canvas;
  readonly externalSprite: (relativePath: string) => Canvas;
}

export interface PaintDefinition {
  readonly externalMaps?: readonly string[];
  readonly externalCanopyMaps?: readonly string[];
  readonly externalSprites?: readonly string[];
  readonly editTiles?: (tilemap: TileMapEditor) => void;
  readonly paint?: (context: PatchContext) => void;
}

export interface RunePortalGateConfig {
  readonly sprite?: string;
  readonly destX: number;
  readonly destY: number;
  readonly flipX: boolean;
  readonly canopyHeight?: number;
  readonly shadowColor: Rgb;
  readonly shadowMaxAlpha: number;
  readonly reflectionColor: Rgb;
  readonly reflectionMaxAlpha: number;
  readonly energyMaxAlpha: number;
  readonly energyColor: (core: number, swirl: number) => Rgb;
  readonly stoneScale: readonly [number, number, number];
  readonly runeTone: (r: number, g: number, b: number) => Rgb;
}

export interface SoftOvalDonorConfig {
  readonly donorMapId: string;
  readonly srcX: number;
  readonly srcY: number;
  readonly width: number;
  readonly height: number;
  readonly destX: number;
  readonly destY: number;
  readonly flipX?: boolean;
  readonly innerRadius?: number;
  readonly tone?: (r: number, g: number, b: number, x: number, y: number) => Rgb;
  readonly clearCanopy?: boolean;
  readonly copyCanopy?: boolean;
}

export interface SpriteDoorConfig {
  readonly sprite: string;
  readonly destX: number;
  readonly destY: number;
  readonly flipX?: boolean;
  readonly canopyHeight?: number;
  readonly shadowAlpha?: number;
  readonly shadowColor?: Rgb;
  readonly tone?: (r: number, g: number, b: number, x: number, y: number) => Rgb;
  readonly clearCanopy?: boolean;
}

export function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 === edge0) return x < edge0 ? 0 : 1;
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export class Canvas {
  readonly data: Buffer;
  readonly width: number;
  readonly height: number;

  constructor(width: number, height: number, data: Buffer) {
    this.width = width;
    this.height = height;
    this.data = data;
  }

  static async decode(file: string): Promise<Canvas> {
    const { data, info } = await sharp(file)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    if (info.channels !== 4) throw new Error(`图片解码通道数异常：${file}`);
    return new Canvas(info.width, info.height, data);
  }

  sampleRgb(x: number, y: number): Rgb {
    const cx = Math.max(0, Math.min(this.width - 1, Math.round(x)));
    const cy = Math.max(0, Math.min(this.height - 1, Math.round(y)));
    const index = (cy * this.width + cx) * 4;
    return [this.data[index]!, this.data[index + 1]!, this.data[index + 2]!];
  }

  blend(x: number, y: number, color: Rgb, amount: number): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const a = Math.max(0, Math.min(1, amount));
    if (a <= 0) return;
    const index = (y * this.width + x) * 4;
    this.data[index] = Math.round(this.data[index]! * (1 - a) + color[0] * a);
    this.data[index + 1] = Math.round(this.data[index + 1]! * (1 - a) + color[1] * a);
    this.data[index + 2] = Math.round(this.data[index + 2]! * (1 - a) + color[2] * a);
  }

  alphaOver(x: number, y: number, color: Rgb, alpha: number): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const sa = Math.max(0, Math.min(1, alpha));
    if (sa <= 0) return;
    const index = (y * this.width + x) * 4;
    const da = this.data[index + 3]! / 255;
    const outA = sa + da * (1 - sa);
    if (outA <= 0) return;
    const invSa = 1 - sa;
    this.data[index] = Math.round((color[0] * sa + this.data[index]! * da * invSa) / outA);
    this.data[index + 1] = Math.round((color[1] * sa + this.data[index + 1]! * da * invSa) / outA);
    this.data[index + 2] = Math.round((color[2] * sa + this.data[index + 2]! * da * invSa) / outA);
    this.data[index + 3] = Math.round(outA * 255);
  }

  copyMasked(
    source: Canvas,
    sourceX: number,
    sourceY: number,
    width: number,
    height: number,
    destX: number,
    destY: number,
    options: MaskedCopyOptions = {},
  ): void {
    for (let y = 0; y < height; y++) {
      const ty = destY + y;
      if (ty < 0 || ty >= this.height) continue;
      const sy = sourceY + y;
      if (sy < 0 || sy >= source.height) continue;
      for (let x = 0; x < width; x++) {
        const tx = destX + x;
        if (tx < 0 || tx >= this.width) continue;
        const sx = options.flipX ? sourceX + width - 1 - x : sourceX + x;
        if (sx < 0 || sx >= source.width) continue;
        const sourceIndex = (sy * source.width + sx) * 4;
        const r = source.data[sourceIndex]!;
        const g = source.data[sourceIndex + 1]!;
        const b = source.data[sourceIndex + 2]!;
        const a = source.data[sourceIndex + 3]!;
        const maskWeight = options.weight ? options.weight(x, y, r, g, b, a) : 1;
        const effectiveAlpha = options.useAlpha ? (a / 255) * maskWeight : maskWeight;
        if (effectiveAlpha <= 0) continue;
        const color: Rgb = options.tone ? options.tone(r, g, b, x, y) : [r, g, b];
        this.alphaOver(tx, ty, color, effectiveAlpha);
      }
    }
  }

  clearMask(
    destX: number,
    destY: number,
    width: number,
    height: number,
    predicate: (x: number, y: number) => boolean,
  ): void {
    for (let y = 0; y < height; y++) {
      const ty = destY + y;
      if (ty < 0 || ty >= this.height) continue;
      for (let x = 0; x < width; x++) {
        const tx = destX + x;
        if (tx < 0 || tx >= this.width) continue;
        if (!predicate(x, y)) continue;
        const index = (ty * this.width + tx) * 4;
        this.data[index] = 0;
        this.data[index + 1] = 0;
        this.data[index + 2] = 0;
        this.data[index + 3] = 0;
      }
    }
  }
}

export function isRuneGemPixel(r: number, g: number, b: number): boolean {
  return (b - r > 28 && b > 120) || (g - r > 22 && b > 130);
}

export function paintSoftOvalDonor(context: PatchContext, config: SoftOvalDonorConfig): void {
  const donor = context.externalGround(config.donorMapId);
  const halfW = config.width / 2;
  const halfH = config.height / 2;
  const inner = config.innerRadius ?? 0.68;
  context.ground.copyMasked(
    donor,
    config.srcX,
    config.srcY,
    config.width,
    config.height,
    config.destX,
    config.destY,
    {
      flipX: config.flipX,
      tone: config.tone,
      weight(x, y) {
        const ex = (x - halfW) / Math.max(1, halfW - 2);
        const ey = (y - halfH) / Math.max(1, halfH - 2);
        return 1 - smoothstep(inner, 1, Math.hypot(ex, ey));
      },
    },
  );
  if (config.clearCanopy) {
    context.canopy.clearMask(
      config.destX,
      config.destY,
      config.width,
      config.height,
      (x, y) => ((x - halfW) / Math.max(1, halfW - 4)) ** 2 + ((y - halfH) / Math.max(1, halfH - 4)) ** 2 < 1,
    );
  }
  if (config.copyCanopy) {
    const donorCanopy = context.externalCanopy(config.donorMapId);
    context.canopy.copyMasked(
      donorCanopy,
      config.srcX,
      config.srcY,
      config.width,
      config.height,
      config.destX,
      config.destY,
      {
        flipX: config.flipX,
        useAlpha: true,
        tone: config.tone,
        weight(x, y) {
          const ex = (x - halfW) / Math.max(1, halfW - 1);
          const ey = (y - halfH) / Math.max(1, halfH - 1);
          return 1 - smoothstep(inner, 1, Math.hypot(ex, ey));
        },
      },
    );
  }
}

export function paintSpriteDoor(context: PatchContext, config: SpriteDoorConfig): void {
  const sprite = context.externalSprite(config.sprite);
  const shadowColor = config.shadowColor ?? [10, 10, 14];
  const shadowAlpha = config.shadowAlpha ?? 0.42;
  if (shadowAlpha > 0) {
    const cx = config.destX + Math.round(sprite.width / 2);
    const cy = config.destY + sprite.height - 4;
    const rx = Math.max(10, Math.round(sprite.width * 0.48));
    const ry = 7;
    for (let y = cy - ry; y <= cy + ry; y++) {
      for (let x = cx - rx; x <= cx + rx; x++) {
        const d = Math.hypot((x - cx) / rx, (y - cy) / ry);
        if (d >= 1) continue;
        context.ground.blend(x, y, shadowColor, (1 - smoothstep(0.15, 1, d)) * shadowAlpha);
      }
    }
  }
  if (config.clearCanopy) {
    context.canopy.clearMask(config.destX, config.destY, sprite.width, sprite.height, () => true);
  }
  context.ground.copyMasked(sprite, 0, 0, sprite.width, sprite.height, config.destX, config.destY, {
    flipX: config.flipX,
    useAlpha: true,
    tone: config.tone,
  });
  if (config.canopyHeight && config.canopyHeight > 0) {
    const h = Math.min(sprite.height, config.canopyHeight);
    context.canopy.copyMasked(sprite, 0, 0, sprite.width, h, config.destX, config.destY, {
      flipX: config.flipX,
      useAlpha: true,
      tone: config.tone,
    });
  }
}

export function paintRunePortalGate(context: PatchContext, config: RunePortalGateConfig): void {
  const gate = context.externalSprite(config.sprite ?? LEAP_GATE_SPRITE);
  const toWorldX = (sx: number): number => config.destX + (config.flipX ? gate.width - 1 - sx : sx);
  const toWorldY = (sy: number): number => config.destY + sy;

  const segAx = 14;
  const segAy = 83;
  const segVx = 43;
  const segVy = -18;
  const segLen2 = segVx * segVx + segVy * segVy;
  for (let sy = 56; sy <= 94; sy++) {
    for (let sx = -4; sx < gate.width + 4; sx++) {
      const dLeft = Math.hypot((sx - 14) / 15, (sy - 84) / 7);
      const dRight = Math.hypot((sx - 58) / 14, (sy - 65) / 7);
      const t = Math.max(0, Math.min(1, ((sx - segAx) * segVx + (sy - segAy) * segVy) / segLen2));
      const dBand = Math.hypot((sx - (segAx + t * segVx)) / 11, (sy - (segAy + t * segVy)) / 6.5);
      const d = Math.min(dLeft, dRight, dBand);
      if (d >= 1) continue;
      const strength = (1 - smoothstep(0.15, 1, d)) * config.shadowMaxAlpha;
      context.ground.blend(toWorldX(sx), toWorldY(sy), config.shadowColor, strength);
    }
  }

  for (let sy = 60; sy <= 94; sy++) {
    for (let sx = 10; sx <= 68; sx++) {
      const d = Math.hypot((sx - 40) / 24, (sy - 79) / 13);
      if (d >= 1) continue;
      const strength = (1 - smoothstep(0.05, 1, d)) * config.reflectionMaxAlpha;
      context.ground.blend(toWorldX(sx), toWorldY(sy), config.reflectionColor, strength);
    }
  }

  for (let sy = 22; sy <= 80; sy++) {
    for (let sx = 24; sx <= 50; sx++) {
      const thresholdY = 79 - (sx - 24) * 0.69;
      if (sy > thresholdY) continue;
      const nx = (sx - 37) / 14;
      const ny = (sy - 50) / 26;
      const d = Math.hypot(nx, ny);
      const core = Math.max(0, 1 - d);
      const angle = Math.atan2(ny, nx);
      const swirl = 0.5 + 0.5 * Math.sin(angle * 3 - d * 7 + sx * 0.12);
      const bottomFade = 1 - smoothstep(thresholdY - 5, thresholdY, sy);
      const alpha = Math.min(config.energyMaxAlpha, (0.45 + core * 0.35 + swirl * 0.08) * bottomFade);
      if (alpha <= 0) continue;
      context.ground.blend(toWorldX(sx), toWorldY(sy), config.energyColor(core, swirl), alpha);
    }
  }

  const tone = (r: number, g: number, b: number): Rgb => {
    if (isRuneGemPixel(r, g, b)) return config.runeTone(r, g, b);
    return [
      Math.round(r * config.stoneScale[0]),
      Math.round(g * config.stoneScale[1]),
      Math.round(b * config.stoneScale[2]),
    ];
  };

  context.ground.copyMasked(gate, 0, 0, gate.width, gate.height, config.destX, config.destY, {
    flipX: config.flipX,
    useAlpha: true,
    tone,
  });
  context.canopy.copyMasked(
    gate,
    0,
    0,
    gate.width,
    config.canopyHeight ?? LEAP_GATE_CANOPY_HEIGHT,
    config.destX,
    config.destY,
    {
      flipX: config.flipX,
      useAlpha: true,
      tone,
    },
  );
}
