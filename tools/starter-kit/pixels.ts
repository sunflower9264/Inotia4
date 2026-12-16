import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import sharp from 'sharp';

export type Rgba = readonly [number, number, number, number];

export class PixelCanvas {
  readonly width: number;
  readonly height: number;
  readonly data: Buffer;

  constructor(width: number, height: number, fill?: Rgba) {
    this.width = width;
    this.height = height;
    this.data = Buffer.alloc(width * height * 4);
    if (fill) this.fillRect(0, 0, width, height, fill);
  }

  set(x: number, y: number, color: Rgba): void {
    const ix = Math.trunc(x);
    const iy = Math.trunc(y);
    if (ix < 0 || iy < 0 || ix >= this.width || iy >= this.height) return;
    const idx = (iy * this.width + ix) * 4;
    const a = color[3];
    if (a === 255 || this.data[idx + 3] === 0) {
      this.data[idx] = color[0];
      this.data[idx + 1] = color[1];
      this.data[idx + 2] = color[2];
      this.data[idx + 3] = a;
      return;
    }
    if (a === 0) return;
    const sa = a / 255;
    const da = this.data[idx + 3]! / 255;
    const outA = sa + da * (1 - sa);
    if (outA <= 0) return;
    this.data[idx] = Math.round((color[0] * sa + this.data[idx]! * da * (1 - sa)) / outA);
    this.data[idx + 1] = Math.round((color[1] * sa + this.data[idx + 1]! * da * (1 - sa)) / outA);
    this.data[idx + 2] = Math.round((color[2] * sa + this.data[idx + 2]! * da * (1 - sa)) / outA);
    this.data[idx + 3] = Math.round(outA * 255);
  }

  fillRect(x: number, y: number, w: number, h: number, color: Rgba): void {
    const x0 = Math.max(0, Math.trunc(x));
    const y0 = Math.max(0, Math.trunc(y));
    const x1 = Math.min(this.width, Math.trunc(x + w));
    const y1 = Math.min(this.height, Math.trunc(y + h));
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) this.set(px, py, color);
    }
  }

  strokeRect(x: number, y: number, w: number, h: number, color: Rgba, thickness = 1): void {
    this.fillRect(x, y, w, thickness, color);
    this.fillRect(x, y + h - thickness, w, thickness, color);
    this.fillRect(x, y, thickness, h, color);
    this.fillRect(x + w - thickness, y, thickness, h, color);
  }

  fillGradientV(x: number, y: number, w: number, h: number, top: Rgba, bottom: Rgba): void {
    const denom = Math.max(1, h - 1);
    for (let dy = 0; dy < h; dy++) {
      const t = dy / denom;
      const c: Rgba = [
        Math.round(top[0] + (bottom[0] - top[0]) * t),
        Math.round(top[1] + (bottom[1] - top[1]) * t),
        Math.round(top[2] + (bottom[2] - top[2]) * t),
        Math.round(top[3] + (bottom[3] - top[3]) * t),
      ];
      this.fillRect(x, y + dy, w, 1, c);
    }
  }

  fillCircle(cx: number, cy: number, radius: number, color: Rgba): void {
    const r2 = radius * radius;
    const x0 = Math.floor(cx - radius);
    const x1 = Math.ceil(cx + radius);
    const y0 = Math.floor(cy - radius);
    const y1 = Math.ceil(cy + radius);
    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        const dx = px - cx;
        const dy = py - cy;
        if (dx * dx + dy * dy <= r2) this.set(px, py, color);
      }
    }
  }

  strokeCircle(cx: number, cy: number, radius: number, thickness: number, color: Rgba): void {
    const outer = radius * radius;
    const inner = Math.max(0, radius - thickness) ** 2;
    const x0 = Math.floor(cx - radius);
    const x1 = Math.ceil(cx + radius);
    const y0 = Math.floor(cy - radius);
    const y1 = Math.ceil(cy + radius);
    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        const d2 = (px - cx) ** 2 + (py - cy) ** 2;
        if (d2 <= outer && d2 >= inner) this.set(px, py, color);
      }
    }
  }

  fillDiamond(cx: number, cy: number, rx: number, ry: number, color: Rgba): void {
    const x0 = Math.floor(cx - rx);
    const x1 = Math.ceil(cx + rx);
    const y0 = Math.floor(cy - ry);
    const y1 = Math.ceil(cy + ry);
    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        const nx = Math.abs(px - cx) / Math.max(1, rx);
        const ny = Math.abs(py - cy) / Math.max(1, ry);
        if (nx + ny <= 1) this.set(px, py, color);
      }
    }
  }

  drawLine(x0: number, y0: number, x1: number, y1: number, color: Rgba, thickness = 1): void {
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
    const half = Math.floor(thickness / 2);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const px = Math.round(x0 + (x1 - x0) * t);
      const py = Math.round(y0 + (y1 - y0) * t);
      this.fillRect(px - half, py - half, thickness, thickness, color);
    }
  }

  blit(other: PixelCanvas, dx: number, dy: number): void {
    for (let y = 0; y < other.height; y++) {
      for (let x = 0; x < other.width; x++) {
        const idx = (y * other.width + x) * 4;
        const a = other.data[idx + 3]!;
        if (a === 0) continue;
        this.set(dx + x, dy + y, [other.data[idx]!, other.data[idx + 1]!, other.data[idx + 2]!, a]);
      }
    }
  }

  toPngBuffer(): Buffer {
    const png = new PNG({ width: this.width, height: this.height });
    this.data.copy(png.data);
    return PNG.sync.write(png);
  }

  async toWebpBuffer(): Promise<Buffer> {
    return sharp(this.data, { raw: { width: this.width, height: this.height, channels: 4 } })
      .webp({ lossless: true, effort: 4 })
      .toBuffer();
  }
}

const FONT_5X7: Readonly<Record<string, readonly string[]>> = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  'A': ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  'B': ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  'C': ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  'D': ['11100', '10010', '10001', '10001', '10001', '10010', '11100'],
  'E': ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  'F': ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  'G': ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  'H': ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  'I': ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  'K': ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  'L': ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  'M': ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  'N': ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  'O': ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  'P': ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  'R': ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  'S': ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  'T': ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  'U': ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  'V': ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  'W': ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

export function drawBitmapText(
  canvas: PixelCanvas,
  text: string,
  cx: number,
  cy: number,
  scale: number,
  color: Rgba,
  outline?: Rgba,
): void {
  const upper = text.toUpperCase();
  const charW = 6 * scale;
  const totalW = upper.length * charW - scale;
  const startX = Math.round(cx - totalW / 2);
  const startY = Math.round(cy - (7 * scale) / 2);
  const drawGlyph = (dx: number, dy: number, c: Rgba): void => {
    for (let i = 0; i < upper.length; i++) {
      const glyph = FONT_5X7[upper[i]!];
      if (!glyph) continue;
      for (let row = 0; row < glyph.length; row++) {
        for (let col = 0; col < 5; col++) {
          if (glyph[row]![col] === '1') {
            canvas.fillRect(startX + i * charW + col * scale + dx, startY + row * scale + dy, scale, scale, c);
          }
        }
      }
    }
  };
  if (outline) {
    for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]] as const) {
      drawGlyph(ox * Math.max(1, Math.floor(scale / 2)), oy * Math.max(1, Math.floor(scale / 2)), outline);
    }
  }
  drawGlyph(0, 0, color);
}

export function writeFileEnsure(filePath: string, bytes: Buffer | string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, bytes);
}

export function writeAssetPng(
  root: string,
  relAssetPath: string,
  canvas: PixelCanvas,
  targets: 'source' | 'public' | 'both' = 'source',
): void {
  const buf = canvas.toPngBuffer();
  if (targets === 'source' || targets === 'both') {
    writeFileEnsure(path.join(root, 'asset-source', relAssetPath), buf);
  }
  if (targets === 'public' || targets === 'both') {
    writeFileEnsure(path.join(root, 'public', relAssetPath), buf);
  }
}

export async function writeAssetWebp(root: string, relAssetPath: string, canvas: PixelCanvas): Promise<void> {
  const buf = await canvas.toWebpBuffer();
  writeFileEnsure(path.join(root, 'public', relAssetPath), buf);
}

export function synthWav(durationSec: number, sampleFn: (t: number, progress: number) => number, sampleRate = 11025): Buffer {
  const numSamples = Math.max(1, Math.floor(durationSec * sampleRate));
  const dataBytes = numSamples * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const progress = i / numSamples;
    const raw = sampleFn(t, progress);
    const clamped = Math.max(-1, Math.min(1, raw));
    buf.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }
  return buf;
}
