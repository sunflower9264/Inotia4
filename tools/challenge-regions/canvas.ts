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
  readonly externalSprite: (relativePath: string) => Canvas;
}

export interface PaintDefinition {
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
}

export function isRuneGemPixel(r: number, g: number, b: number): boolean {
  return (b - r > 28 && b > 120) || (g - r > 22 && b > 130);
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
