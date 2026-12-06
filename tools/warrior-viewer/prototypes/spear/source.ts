/**
 * 长枪样板可编辑像素源数据（基础铁枪 · 红缨长枪）。
 *
 * 修改任意切片像素网格、调色板、握点或动作轨迹后，执行：
 *   node tools/warrior-viewer/prototypes/spear/export.ts
 * 即可重新导出透明 PNG（spear-parts.png / spear-effects.png）与全套姿态/特效配置（spear-prototype.json）。
 */

import {
  DEFAULT_SPEAR_STYLE,
  SPEAR_PALETTE,
  SPEAR_WEAPON_STYLES,
  rasterizePixelGrid,
  resolveSpearWeaponStyle,
  validatePixelGrid,
} from './weapons.ts';
import type {
  PixelArtGrid,
  PixelPalette,
  RgbaColor,
  SpearBladeShape,
  SpearButtStyle,
  SpearCollarStyle,
  SpearGroundSpec,
  SpearHeldProfile,
  SpearIconSpec,
  SpearShaftStyle,
  SpearTasselStyle,
  SpearWeaponStyle,
} from './weapons.ts';

export {
  DEFAULT_SPEAR_STYLE,
  SPEAR_PALETTE,
  SPEAR_WEAPON_STYLES,
  rasterizePixelGrid,
  resolveSpearWeaponStyle,
  validatePixelGrid,
};
export type {
  PixelArtGrid,
  PixelPalette,
  RgbaColor,
  SpearBladeShape,
  SpearButtStyle,
  SpearCollarStyle,
  SpearGroundSpec,
  SpearHeldProfile,
  SpearIconSpec,
  SpearShaftStyle,
  SpearTasselStyle,
  SpearWeaponStyle,
};

export interface PixelSliceSource {
  id: string;
  label: string;
  anchorX: number;
  anchorY: number;
  rows: readonly string[];
}

function blankGrid(width: number, height: number): string[][] {
  return Array.from({ length: height }, () => Array.from({ length: width }, () => '.'));
}

function put(grid: string[][], x: number, y: number, ch: string): void {
  const rx = Math.round(x);
  const ry = Math.round(y);
  if (ry >= 0 && ry < grid.length && rx >= 0 && rx < grid[0].length) grid[ry][rx] = ch;
}

function toRows(grid: string[][]): string[] {
  return grid.map(row => row.join(''));
}

function applyOutline(grid: string[][], outlineColor: string, predicate?: (ch: string) => boolean): void {
  const h = grid.length;
  const w = grid[0].length;
  const marks: [number, number][] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (grid[y][x] !== '.') continue;
      const neighbors = [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]];
      for (const [nx, ny] of neighbors) {
        if (ny < 0 || ny >= h || nx < 0 || nx >= w) continue;
        const nch = grid[ny][nx];
        if (nch !== '.' && (!predicate || predicate(nch))) {
          marks.push([x, y]);
          break;
        }
      }
    }
  }
  for (const [x, y] of marks) grid[y][x] = outlineColor;
}

interface AngledSpearOptions {
  width: number;
  height: number;
  tipX: number;
  tipY: number;
  buttX: number;
  buttY: number;
  bladeLen: number;
  collarLen: number;
  buttLen: number;
  sway: 0 | 1;
  upright?: boolean;
  tasselMode?: 'hang' | 'trail' | 'sweep' | 'whip-up';
  bladeWidthScale?: number;
  tasselBehindBlade?: boolean;
  tasselScale?: number;
  bladeShape?: SpearBladeShape;
  collarStyle?: SpearCollarStyle;
  tasselStyle?: SpearTasselStyle;
  shaftStyle?: SpearShaftStyle;
  buttStyle?: SpearButtStyle;
}

function bladeHalfWidth(shape: SpearBladeShape, f: number): number {
  switch (shape) {
    case 'leaf':
      return f < 0.18
        ? 0.2
        : f < 0.66
          ? 0.28 + ((f - 0.18) / 0.48) * 1.82
          : 2.1 - ((f - 0.66) / 0.34) * 1.25;
    case 'broad-leaf':
      return f < 0.16
        ? 0.25
        : f < 0.62
          ? 0.35 + ((f - 0.16) / 0.46) * 2.15
          : 2.5 - ((f - 0.62) / 0.38) * 1.55;
    case 'ridged-diamond':
      return f < 0.62
        ? 0.22 + (f / 0.62) * 2.18
        : 2.4 - ((f - 0.62) / 0.38) * 1.55;
    case 'barbed':
      return f < 0.72
        ? 0.2 + (f / 0.72) * 1.65
        : 1.85 - ((f - 0.72) / 0.28) * 1.05;
    case 'cross-lug':
      return f < 0.22
        ? 0.2
        : f < 0.76
          ? 0.25 + ((f - 0.22) / 0.54) * 1.6
          : 1.85 - ((f - 0.76) / 0.24) * 0.9;
    case 'serpent':
      return f < 0.15
        ? 0.22
        : f < 0.85
          ? 1.35 + Math.sin(f * Math.PI) * 0.35
          : 1.35 - ((f - 0.85) / 0.15) * 0.55;
    case 'dragon-fang':
      return f < 0.2
        ? 0.24
        : f < 0.74
          ? 0.3 + ((f - 0.2) / 0.54) * 1.95
          : 2.25 - ((f - 0.74) / 0.26) * 1.2;
    case 'cavalry-cone':
      return 0.2 + f * 2.05;
    case 'bodkin':
      return f < 0.78
        ? 0.18 + (f / 0.78) * 1.05
        : 1.23 - ((f - 0.78) / 0.22) * 0.35;
    case 'crescent-moon':
      return f < 0.2
        ? 0.18
        : f < 0.72
          ? 0.22 + ((f - 0.2) / 0.52) * 0.78
          : 1.0 - ((f - 0.72) / 0.28) * 0.35;
    case 'dragon-flame':
      return f < 0.16
        ? 0.22
        : f < 0.66
          ? 0.3 + ((f - 0.16) / 0.5) * 1.35 + Math.sin(f * Math.PI * 5) * 0.2
          : 1.65 - ((f - 0.66) / 0.34) * 0.85;
    case 'sky-trident':
      return f < 0.2
        ? 0.18
        : f < 0.74
          ? 0.24 + ((f - 0.2) / 0.54) * 0.74
          : 0.98 - ((f - 0.74) / 0.26) * 0.35;
    case 'abyss-bone': {
      const base = f < 0.18 ? 0.25 : f < 0.74 ? 0.35 + ((f - 0.18) / 0.56) * 1.75 : 2.1 - ((f - 0.74) / 0.26) * 1.1;
      const tooth = f > 0.25 && f < 0.88 ? Math.max(0, Math.sin((f - 0.25) * Math.PI * 6)) * 0.85 : 0;
      return base + tooth;
    }
    case 'sovereign-dragon':
      return f < 0.18
        ? 0.22
        : f < 0.68
          ? 0.28 + ((f - 0.18) / 0.5) * 1.12
          : 1.4 - ((f - 0.68) / 0.32) * 0.55;
    default: {
      const _exhaustive: never = shape;
      return _exhaustive;
    }
  }
}

function bladeCenterOffset(shape: SpearBladeShape, f: number): number {
  if (shape === 'serpent') return Math.sin(f * Math.PI * 3.0) * 0.95 * Math.sin(f * Math.PI);
  if (shape === 'dragon-fang') return Math.sin(f * Math.PI) * 0.65;
  return 0;
}

function drawBladeAccents(
  grid: string[][],
  sampleAt: (t: number, off: number) => [number, number],
  bladeShape: SpearBladeShape,
  bladeLen: number,
  collarLen: number,
): void {
  const drawSidePoint = (t: number, off: number, ch: string) => {
    const [px, py] = sampleAt(t, off);
    put(grid, px, py, ch);
  };
  switch (bladeShape) {
    case 'barbed': {
      for (const side of [-1, 1] as const) {
        for (let step = 0; step <= 8; step++) {
          const frac = step / 8;
          const t = bladeLen * (0.64 + frac * 0.35);
          const off = side * (1.2 + frac * 2.15);
          drawSidePoint(t, off, side > 0 ? (frac < 0.5 ? 'L' : 'M') : 'S');
        }
      }
      break;
    }
    case 'cross-lug': {
      for (let o = -3.0; o <= 3.0; o += 0.35) {
        const ch = Math.abs(o) > 2.2 ? 'G' : o > 0 ? 'L' : 'M';
        drawSidePoint(bladeLen * 0.94, o, ch);
        drawSidePoint(bladeLen * 1.01, o * 0.85, o > 0 ? 'M' : 'S');
      }
      break;
    }
    case 'dragon-fang': {
      for (let step = 0; step <= 6; step++) {
        const frac = step / 6;
        drawSidePoint(bladeLen * (0.58 + frac * 0.32), -(1.3 + frac * 1.6), frac < 0.5 ? 'L' : 'S');
      }
      break;
    }
    case 'crescent-moon': {
      for (let step = 0; step <= 18; step++) {
        const frac = step / 18;
        const arc = Math.sin(frac * Math.PI);
        const t = bladeLen * (0.18 + frac * 0.74);
        const outer = 1.9 + arc * 1.65;
        const inner = outer - (0.38 + arc * 0.45);
        for (let o = inner; o <= outer; o += 0.3) {
          drawSidePoint(t, o, o >= outer - 0.35 ? 'H' : 'L');
        }
      }
      for (const strutT of [0.54, 0.76]) {
        for (let o = 1.0; o <= 2.4; o += 0.45) {
          drawSidePoint(bladeLen * strutT, o, 'G');
        }
      }
      break;
    }
    case 'dragon-flame': {
      for (const side of [-1, 1] as const) {
        for (let step = 0; step <= 12; step++) {
          const frac = step / 12;
          const t = bladeLen * (0.98 - frac * 0.52);
          const off = side * (1.35 + frac * 1.85 + Math.sin(frac * Math.PI) * 0.55);
          drawSidePoint(t, off, frac > 0.65 ? 'P' : side > 0 ? 'G' : 'R');
          if (frac < 0.65) {
            drawSidePoint(t + bladeLen * 0.05, side * (Math.abs(off) - 0.55), 'R');
          }
        }
      }
      for (let s = bladeLen * 0.24 * 3; s <= bladeLen * 0.88 * 3; s++) {
        const t = s / 3;
        drawSidePoint(t, 0, t < bladeLen * 0.55 ? 'P' : 'R');
      }
      break;
    }
    case 'sky-trident': {
      for (const side of [-1, 1] as const) {
        for (let step = 0; step <= 6; step++) {
          const frac = step / 6;
          const t = bladeLen * (0.94 - frac * 0.16);
          const off = side * (1.0 + frac * 2.0);
          drawSidePoint(t, off, side > 0 ? 'G' : 'g');
        }
        for (let step = 0; step <= 12; step++) {
          const frac = step / 12;
          const t = bladeLen * (0.78 - frac * 0.54);
          const off = side * (3.0 - frac * 0.45);
          drawSidePoint(t, off, frac > 0.7 ? 'H' : side > 0 ? 'G' : 'g');
        }
      }
      break;
    }
    case 'abyss-bone': {
      for (let s = bladeLen * 0.26 * 3; s <= bladeLen * 0.88 * 3; s++) {
        const t = s / 3;
        drawSidePoint(t, 0, Math.floor(t) % 2 === 0 ? 'P' : 'R');
      }
      break;
    }
    case 'sovereign-dragon': {
      for (const side of [-1, 1] as const) {
        for (let step = 0; step <= 8; step++) {
          const frac = step / 8;
          const t = bladeLen * (0.96 - frac * 0.2) + collarLen * 0.12 * (1 - frac);
          const off = side * (1.2 + frac * 2.15);
          drawSidePoint(t, off, side > 0 ? 'G' : 'g');
          drawSidePoint(t + 0.6, side * (Math.abs(off) - 0.5), 'g');
        }
        for (let step = 0; step <= 10; step++) {
          const frac = step / 10;
          const t = bladeLen * (0.76 - frac * 0.36);
          const off = side * (3.35 - frac * 0.35);
          drawSidePoint(t, off, frac > 0.72 ? 'P' : side > 0 ? 'G' : 'g');
        }
      }
      break;
    }
    case 'leaf':
    case 'broad-leaf':
    case 'ridged-diamond':
    case 'serpent':
    case 'cavalry-cone':
    case 'bodkin':
      break;
    default: {
      const _exhaustive: never = bladeShape;
      return _exhaustive;
    }
  }
}

function buildAngledSpear(options: AngledSpearOptions): string[] {
  const {
    width, height, tipX, tipY, buttX, buttY, bladeLen, collarLen, buttLen,
    sway, upright, tasselMode = 'hang', bladeWidthScale = 1,
    tasselBehindBlade = false, tasselScale = 1,
    bladeShape = 'leaf', collarStyle = 'ring', tasselStyle = 'classic-red',
    shaftStyle = 'wood', buttStyle = 'ferrule',
  } = options;
  const grid = blankGrid(width, height);
  const dx = buttX - tipX;
  const dy = buttY - tipY;
  const totalLen = Math.hypot(dx, dy);
  const ux = dx / totalLen;
  const uy = dy / totalLen;
  let nx = -uy;
  let ny = ux;
  if (upright ? nx > 0 : ny > 0) { nx = -nx; ny = -ny; }

  const sampleAt = (t: number, off: number): [number, number] => [
    tipX + ux * t + nx * off,
    tipY + uy * t + ny * off,
  ];

  const drawTassel = (): void => {
    if (tasselStyle === 'none') return;
    const [collarX, collarY] = sampleAt(bladeLen + collarLen * 0.55, 0);
    if (tasselStyle === 'pennant') {
      const length = Math.max(4, Math.round(6 * tasselScale));
      if (tasselMode === 'trail' || tasselMode === 'sweep') {
        for (let step = 0; step < length; step++) {
          const frac = step / length;
          const maxOff = (1 - frac) * 1.9 + 0.7;
          for (let o = 0.7; o <= maxOff; o += 0.5) {
            const [sx, sy] = sampleAt(bladeLen + collarLen + step * 1.15, o);
            put(grid, sx, sy, step === 0 ? 'G' : o > maxOff - 0.55 ? 'P' : 'R');
          }
        }
      } else {
        const bx = Math.round(collarX);
        const by = Math.round(collarY);
        const dirY = tasselMode === 'whip-up' ? -1 : 1;
        for (let step = 0; step < length; step++) {
          const span = Math.max(1, Math.round((1 - step / length) * 3.2));
          const drift = step >= 3 ? Math.round((step - 2) * 0.35 * sway) : 0;
          for (let ox = -1; ox < span - 1; ox++) {
            const ch = step === 0 ? 'G' : ox === -1 ? 'P' : step < length - 2 ? 'R' : 'r';
            put(grid, bx + ox + drift, by + dirY * (1 + step), ch);
          }
        }
      }
      return;
    }
    if (tasselStyle === 'ribbon') {
      const length = Math.max(5, Math.round(8 * tasselScale));
      if (tasselMode === 'trail' || tasselMode === 'sweep') {
        const strands = tasselMode === 'sweep'
          ? [{ off: 1.5, curve: 0.45 }, { off: 2.4, curve: 0.35 }]
          : [{ off: -1.4, curve: -0.22 }, { off: 1.5, curve: 0.24 }];
        for (const strand of strands) {
          for (let step = 0; step < length; step++) {
            const [sx, sy] = sampleAt(bladeLen + collarLen + step * 1.15, strand.off + step * strand.curve);
            put(grid, sx, sy, step < 2 ? 'P' : step < length - 2 ? 'R' : 'r');
          }
        }
      } else {
        const bx = Math.round(collarX);
        const by = Math.round(collarY);
        const dirY = tasselMode === 'whip-up' ? -1 : 1;
        const strands = [
          { ox: -1, len: length, drift: sway },
          { ox: 1, len: Math.max(4, length - 2), drift: 1 + sway },
        ];
        for (const strand of strands) {
          for (let step = 0; step < strand.len; step++) {
            const wave = step >= 2 ? Math.round(Math.sin((step + sway) * 0.7) * 0.9 + (step - 1) * 0.28 * strand.drift) : 0;
            put(grid, bx + strand.ox + wave, by + dirY * (step + 1), step < 2 ? 'P' : step < strand.len - 2 ? 'R' : 'r');
          }
        }
      }
      return;
    }
    if (tasselMode === 'trail') {
      const trailStrands = [
        { off: -1.8, len: 8, spread: -0.25 },
        { off: 1.8, len: 9, spread: 0.28 },
        { off: -0.9, len: 6, spread: -0.15 },
        { off: 0.9, len: 7, spread: 0.15 },
      ];
      for (const strand of trailStrands) {
        for (let step = 0; step < strand.len; step++) {
          const [sx, sy] = sampleAt(bladeLen + collarLen + step * 1.15, strand.off + step * strand.spread);
          const ch = step < 2 ? 'P' : step < strand.len - 2 ? 'R' : 'r';
          put(grid, sx, sy, ch);
        }
      }
    } else if (tasselMode === 'sweep') {
      const sweepStrands = [
        { off: 1.4, len: 7, curve: 0.55 },
        { off: 2.3, len: 9, curve: 0.45 },
        { off: 3.1, len: 6, curve: 0.35 },
      ];
      for (const strand of sweepStrands) {
        for (let step = 0; step < strand.len; step++) {
          const [sx, sy] = sampleAt(bladeLen + collarLen + step * 0.95, strand.off + step * strand.curve);
          const ch = step < 2 ? 'P' : step < strand.len - 2 ? 'R' : 'r';
          put(grid, sx, sy, ch);
        }
      }
    } else if (tasselMode === 'whip-up') {
      const bx = Math.round(collarX);
      const by = Math.round(collarY);
      const strands = [
        { ox: -1, oy: -1, len: 6, drift: 1 },
        { ox: 0, oy: -1, len: 8, drift: 1.5 },
        { ox: 1, oy: -1, len: 7, drift: 2 },
      ];
      for (const strand of strands) {
        for (let step = 0; step < strand.len; step++) {
          const sx = bx + strand.ox + Math.round(step * 0.45 * strand.drift);
          const sy = by + strand.oy - step;
          const ch = step < 2 ? 'P' : step < strand.len - 1 ? 'R' : 'r';
          put(grid, sx, sy, ch);
        }
      }
    } else if (tasselBehindBlade) {
      const bx = Math.round(collarX);
      const by = Math.round(collarY);
      const strands = [
        { ox: -2, oy: 0, len: Math.max(1, Math.round(5 * tasselScale)), drift: -1 + sway },
        { ox: -1, oy: 1, len: Math.max(1, Math.round(6 * tasselScale)), drift: -1 + sway },
        { ox: 1, oy: 1, len: Math.max(1, Math.round(6 * tasselScale)), drift: 1 + sway },
        { ox: 2, oy: 0, len: Math.max(1, Math.round(5 * tasselScale)), drift: 1 + sway },
      ];
      for (const strand of strands) {
        for (let step = 0; step < strand.len; step++) {
          const bend = step >= 2 ? Math.round((step - 1) * 0.35 * strand.drift) : 0;
          const sx = bx + strand.ox + bend;
          const sy = by + strand.oy + step;
          const ch = step === 0 ? 'P' : step < 3 ? 'R' : 'r';
          put(grid, sx, sy, ch);
        }
      }
    } else {
      const bx = Math.round(collarX);
      const by = Math.round(collarY);
      const strands = upright
        ? [
            { ox: -2, oy: 1, len: Math.max(1, Math.round(6 * tasselScale)), drift: -1 + sway },
            { ox: -1, oy: 1, len: Math.max(1, Math.round(8 * tasselScale)), drift: sway },
            { ox: 1, oy: 1, len: Math.max(1, Math.round(7 * tasselScale)), drift: sway },
            { ox: 2, oy: 2, len: Math.max(1, Math.round(5 * tasselScale)), drift: 1 },
          ]
        : [
            { ox: -1, oy: 1, len: Math.max(1, Math.round(5 * tasselScale)), drift: sway },
            { ox: 0, oy: 1, len: Math.max(1, Math.round(8 * tasselScale)), drift: sway },
            { ox: 1, oy: 1, len: Math.max(1, Math.round(6 * tasselScale)), drift: 1 + sway },
          ];
      for (const strand of strands) {
        for (let step = 0; step < strand.len; step++) {
          const bend = step >= 3 ? Math.round((step - 2) * 0.4 * strand.drift) : 0;
          const sx = bx + strand.ox + bend;
          const sy = by + strand.oy + step;
          const ch = step === 0 ? 'P' : step < 3 ? (strand.ox <= 0 ? 'P' : 'R') : step < strand.len - 1 ? 'R' : 'r';
          put(grid, sx, sy, ch);
        }
      }
    }
  };

  const shaftStart = bladeLen + collarLen;
  const shaftEnd = totalLen - buttLen;
  for (let s = shaftStart * 3; s <= shaftEnd * 3; s++) {
    const t = s / 3;
    const ti = Math.floor(t);
    const [bx, by] = sampleAt(t, -0.45);
    const [tx, ty] = sampleAt(t, 0.45);
    if (shaftStyle === 'wood') {
      put(grid, bx, by, ti % 6 === 0 ? 'w' : 'W');
      put(grid, tx, ty, ti % 5 === 0 ? 'W' : 'u');
    } else if (shaftStyle === 'wrapped') {
      const wrap = ti % 5 === 0;
      put(grid, bx, by, wrap ? 'g' : ti % 6 === 0 ? 'w' : 'W');
      put(grid, tx, ty, wrap ? 'G' : 'u');
    } else if (shaftStyle === 'banded') {
      const band = ti % 7 === 0;
      put(grid, bx, by, band ? 'g' : ti % 5 === 0 ? 'w' : 'W');
      put(grid, tx, ty, band ? 'G' : 'u');
    } else if (shaftStyle === 'striped') {
      put(grid, bx, by, ti % 4 === 0 ? 'g' : ti % 4 === 2 ? 'w' : 'W');
      put(grid, tx, ty, ti % 4 === 1 ? 'G' : 'u');
    } else if (shaftStyle === 'metallic') {
      put(grid, bx, by, ti % 6 === 0 ? 'w' : 'W');
      put(grid, tx, ty, ti % 4 === 0 ? 'H' : 'u');
    } else {
      const knuckle = ti % 5 === 0;
      put(grid, bx, by, knuckle ? 'W' : 'w');
      put(grid, tx, ty, knuckle ? 'L' : 'u');
    }
  }

  for (let s = shaftEnd * 3; s <= totalLen * 3; s++) {
    const t = s / 3;
    const frac = (t - shaftEnd) / Math.max(1, buttLen);
    const halfW = buttStyle === 'heavy-flanged'
      ? (frac < 0.25 ? 0.9 : frac < 0.65 ? 1.25 : 0.45)
      : buttStyle === 'spike'
        ? (frac < 0.3 ? 0.8 : Math.max(0.12, 0.8 * (1 - (frac - 0.3) / 0.7)))
        : (frac < 0.35 ? 0.85 : frac < 0.72 ? 0.5 : 0.15);
    for (let o = -halfW; o <= halfW; o += 0.35) {
      const [px, py] = sampleAt(t, o);
      const ch = buttStyle === 'heavy-flanged' && frac < 0.25
        ? (o > 0 ? 'G' : 'g')
        : (o > 0.25 ? 'L' : o >= -0.15 ? 'M' : 'S');
      put(grid, px, py, ch);
    }
  }

  if (tasselBehindBlade) drawTassel();

  for (let s = 0; s <= bladeLen * 4; s++) {
    const t = s / 4;
    const f = t / bladeLen;
    const baseHalfW = bladeHalfWidth(bladeShape, f);
    const halfW = baseHalfW * bladeWidthScale;
    const centerOff = bladeCenterOffset(bladeShape, f);
    for (let o = -halfW; o <= halfW; o += 0.28) {
      const [px, py] = sampleAt(t, o + centerOff);
      let ch: string;
      if (Math.abs(o) <= 0.38) ch = f < 0.86 ? 'H' : 'L';
      else if (o > 0) ch = o < halfW * 0.62 ? 'L' : 'M';
      else ch = -o < halfW * 0.58 ? 'M' : 'S';
      put(grid, px, py, ch);
    }
  }

  drawBladeAccents(grid, sampleAt, bladeShape, bladeLen, collarLen);

  for (let s = bladeLen * 3; s <= (bladeLen + collarLen) * 3; s++) {
    const t = s / 3;
    const cFrac = (t - bladeLen) / Math.max(0.1, collarLen);
    if (collarStyle === 'vamplate') {
      const halfW = 1.4 + cFrac * 2.1;
      for (let o = -halfW; o <= halfW; o += 0.35) {
        const [px, py] = sampleAt(t, o);
        put(grid, px, py, cFrac > 0.72 ? (o > 0 ? 'G' : 'g') : (o > 0.2 ? 'L' : o > -0.3 ? 'M' : 'S'));
      }
    } else if (collarStyle === 'dragon-jaw') {
      const halfW = 2.4 - Math.abs(cFrac - 0.45) * 1.1;
      for (let o = -halfW; o <= halfW; o += 0.35) {
        const [px, py] = sampleAt(t, o);
        put(grid, px, py, Math.abs(o) > 1.7 ? 'G' : o > 0.05 ? 'G' : 'g');
      }
    } else if (collarStyle === 'iron-bands') {
      for (let o = -1.35; o <= 1.35; o += 0.38) {
        const [px, py] = sampleAt(t, o);
        put(grid, px, py, cFrac > 0.35 && cFrac < 0.65 ? (o > 0 ? 'G' : 'g') : (o > 0 ? 'L' : 'S'));
      }
    } else if (collarStyle === 'leather-bind') {
      for (let o = -1.2; o <= 1.2; o += 0.38) {
        const [px, py] = sampleAt(t, o);
        put(grid, px, py, Math.round(t) % 2 === 0 ? (o > 0 ? 'G' : 'g') : 'w');
      }
    } else {
      for (let o = -1.15; o <= 1.15; o += 0.38) {
        const [px, py] = sampleAt(t, o);
        put(grid, px, py, o > 0.05 ? 'G' : 'g');
      }
    }
  }

  if (!tasselBehindBlade) drawTassel();

  applyOutline(grid, 'D', ch => ch === 'H' || ch === 'L' || ch === 'M' || ch === 'S');
  applyOutline(grid, 'K', ch => ch !== 'D');

  return toRows(grid);
}

interface SpearSliceSpec {
  readonly id: string;
  readonly label: string;
  readonly anchorX: number;
  readonly anchorY: number;
  readonly options: Omit<AngledSpearOptions, 'bladeShape' | 'collarStyle' | 'tasselStyle' | 'shaftStyle' | 'buttStyle'>;
}

const SPEAR_SLICE_SPECS: readonly SpearSliceSpec[] = [
  {
    id: 'spear-diag-0',
    label: '斜持长枪（红缨帧 1）',
    anchorX: 35,
    anchorY: 20,
    options: {
      width: 48, height: 29,
      tipX: 2, tipY: 2, buttX: 45, buttY: 26,
      bladeLen: 15, collarLen: 2.2, buttLen: 4.5,
      sway: 0,
    },
  },
  {
    id: 'spear-diag-1',
    label: '斜持长枪（红缨帧 2）',
    anchorX: 35,
    anchorY: 20,
    options: {
      width: 48, height: 29,
      tipX: 2, tipY: 2, buttX: 45, buttY: 26,
      bladeLen: 15, collarLen: 2.2, buttLen: 4.5,
      sway: 1,
    },
  },
  {
    id: 'spear-side-0',
    label: '侧身前指长枪（红缨帧 1）',
    anchorX: 36,
    anchorY: 12,
    options: {
      width: 53, height: 22,
      tipX: 2, tipY: 3, buttX: 50, buttY: 16,
      bladeLen: 15, collarLen: 2.2, buttLen: 4.5,
      sway: 0,
    },
  },
  {
    id: 'spear-side-1',
    label: '侧身前指长枪（红缨帧 2）',
    anchorX: 36,
    anchorY: 12,
    options: {
      width: 53, height: 22,
      tipX: 2, tipY: 3, buttX: 50, buttY: 16,
      bladeLen: 15, collarLen: 2.2, buttLen: 4.5,
      sway: 1,
    },
  },
  {
    id: 'spear-upright-0',
    label: '直立长枪（红缨帧 1）',
    anchorX: 9,
    anchorY: 39,
    options: {
      width: 16, height: 54,
      tipX: 5, tipY: 2, buttX: 11, buttY: 51,
      bladeLen: 15, collarLen: 2.2, buttLen: 4.5,
      sway: 0, upright: true,
    },
  },
  {
    id: 'spear-upright-1',
    label: '直立长枪（红缨帧 2）',
    anchorX: 9,
    anchorY: 39,
    options: {
      width: 16, height: 54,
      tipX: 5, tipY: 2, buttX: 11, buttY: 51,
      bladeLen: 15, collarLen: 2.2, buttLen: 4.5,
      sway: 1, upright: true,
    },
  },
  {
    id: 'spear-thrust-west',
    label: '水平直刺长枪（西/东向）',
    anchorX: 37,
    anchorY: 7,
    options: {
      width: 55, height: 15,
      tipX: 2, tipY: 7, buttX: 52, buttY: 7,
      bladeLen: 15, collarLen: 2.2, buttLen: 4.5,
      sway: 0, tasselMode: 'trail', bladeWidthScale: 1.05,
    },
  },
  {
    id: 'spear-thrust-south',
    label: '南向直刺长枪（朝镜头突刺）',
    anchorX: 7,
    anchorY: 19,
    options: {
      width: 15, height: 54,
      tipX: 7, tipY: 51, buttX: 7, buttY: 2,
      bladeLen: 15, collarLen: 2.2, buttLen: 4.5,
      sway: 0, upright: true, tasselMode: 'trail', bladeWidthScale: 1.08,
    },
  },
  {
    id: 'spear-thrust-north',
    label: '北向直刺长枪（右肋透视向北突刺）',
    anchorX: 12,
    anchorY: 32,
    options: {
      width: 20, height: 46,
      tipX: 6, tipY: 2, buttX: 15, buttY: 42,
      bladeLen: 14, collarLen: 2.0, buttLen: 4.2,
      sway: 0, upright: true, tasselMode: 'trail', bladeWidthScale: 1.0,
    },
  },
  {
    id: 'spear-sweep-down-diag',
    label: '低斜横扫长枪（下斜锋）',
    anchorX: 34,
    anchorY: 9,
    options: {
      width: 48, height: 29,
      tipX: 2, tipY: 26, buttX: 45, buttY: 2,
      bladeLen: 15, collarLen: 2.2, buttLen: 4.5,
      sway: 0, tasselMode: 'trail',
    },
  },
  {
    id: 'spear-sweep-flat',
    label: '水平横扫长枪（红缨甩尾）',
    anchorX: 37,
    anchorY: 7,
    options: {
      width: 55, height: 17,
      tipX: 2, tipY: 7, buttX: 52, buttY: 7,
      bladeLen: 15, collarLen: 2.2, buttLen: 4.5,
      sway: 0, tasselMode: 'sweep',
    },
  },
  {
    id: 'spear-sweep-high-diag',
    label: '高斜蓄势长枪（上斜锋）',
    anchorX: 31,
    anchorY: 27,
    options: {
      width: 45, height: 39,
      tipX: 3, tipY: 2, buttX: 40, buttY: 35,
      bladeLen: 15, collarLen: 2.2, buttLen: 4.5,
      sway: 0, tasselMode: 'trail',
    },
  },
  {
    id: 'spear-overhead-raise',
    label: '过顶高举长枪（下劈蓄势）',
    anchorX: 18,
    anchorY: 12,
    options: {
      width: 54, height: 24,
      tipX: 50, tipY: 3, buttX: 2, buttY: 15,
      bladeLen: 15, collarLen: 2.2, buttLen: 4.5,
      sway: 0, tasselMode: 'hang',
    },
  },
  {
    id: 'spear-slam-low',
    label: '砸地低横长枪（红缨上扬）',
    anchorX: 38,
    anchorY: 13,
    options: {
      width: 54, height: 24,
      tipX: 2, tipY: 20, buttX: 51, buttY: 11,
      bladeLen: 15, collarLen: 2.2, buttLen: 4.5,
      sway: 0, tasselMode: 'whip-up',
    },
  },
  {
    id: 'spear-windmill-horiz',
    label: '双侧枪花（居中水平 · 标准 52px）',
    anchorX: 30,
    anchorY: 9,
    options: {
      width: 55, height: 18,
      tipX: 2, tipY: 9, buttX: 52, buttY: 9,
      bladeLen: 15, collarLen: 2.2, buttLen: 4.5,
      sway: 0, tasselMode: 'sweep', bladeWidthScale: 1.0,
    },
  },
  {
    id: 'spear-windmill-diag-low',
    label: '双侧枪花（居中左上斜 · 标准 52px 顶光）',
    anchorX: 29,
    anchorY: 14,
    options: {
      width: 52, height: 26,
      tipX: 2, tipY: 4, buttX: 49, buttY: 21,
      bladeLen: 15, collarLen: 2.2, buttLen: 4.5,
      sway: 0, tasselMode: 'trail', bladeWidthScale: 1.0,
    },
  },
  {
    id: 'spear-lift-south-scoop',
    label: '南向上挑低蓄（正南脚前 ~19° 透视下探）',
    anchorX: 12,
    anchorY: 14,
    options: {
      width: 24, height: 50,
      tipX: 4, tipY: 46, buttX: 19, buttY: 3,
      bladeLen: 15, collarLen: 2.2, buttLen: 4.5,
      sway: 0, upright: true, tasselMode: 'trail', bladeWidthScale: 1.0,
    },
  },
  {
    id: 'spear-lift-steep-up',
    label: '南北向上挑高点（~19° 窄透视陡角冲顶）',
    anchorX: 10,
    anchorY: 34,
    options: {
      width: 24, height: 50,
      tipX: 19, tipY: 2, buttX: 4, buttY: 47,
      bladeLen: 15, collarLen: 2.2, buttLen: 4.5,
      sway: 0, upright: true, tasselMode: 'trail', bladeWidthScale: 1.02,
    },
  },
  {
    id: 'spear-carry-side-0',
    label: '单手持枪（西/东朝前微仰 · 红缨帧 1）',
    anchorX: 37,
    anchorY: 11,
    options: {
      width: 54, height: 22,
      tipX: 2, tipY: 3, buttX: 51, buttY: 14,
      bladeLen: 15, collarLen: 2.2, buttLen: 4.5,
      sway: 0,
    },
  },
  {
    id: 'spear-carry-side-1',
    label: '单手持枪（西/东朝前微仰 · 红缨帧 2）',
    anchorX: 37,
    anchorY: 11,
    options: {
      width: 54, height: 22,
      tipX: 2, tipY: 3, buttX: 51, buttY: 14,
      bladeLen: 15, collarLen: 2.2, buttLen: 4.5,
      sway: 1,
    },
  },
  {
    id: 'spear-carry-south-0',
    label: '单手持枪（南向 3D 俯视重心平提 · 红缨帧 1）',
    anchorX: 14,
    anchorY: 14,
    options: {
      width: 24, height: 43,
      tipX: 4, tipY: 39, buttX: 19, buttY: 2,
      bladeLen: 12, collarLen: 2.0, buttLen: 4.2,
      sway: 0, upright: true, tasselBehindBlade: true, tasselScale: 0.85,
    },
  },
  {
    id: 'spear-carry-south-1',
    label: '单手持枪（南向 3D 俯视重心平提 · 红缨帧 2）',
    anchorX: 14,
    anchorY: 14,
    options: {
      width: 24, height: 43,
      tipX: 4, tipY: 39, buttX: 19, buttY: 2,
      bladeLen: 12, collarLen: 2.0, buttLen: 4.2,
      sway: 1, upright: true, tasselBehindBlade: true, tasselScale: 0.85,
    },
  },
  {
    id: 'spear-carry-north-0',
    label: '单手持枪（北向 3D 俯视重心平提 · 红缨帧 1）',
    anchorX: 11,
    anchorY: 28,
    options: {
      width: 24, height: 42,
      tipX: 19, tipY: 2, buttX: 8, buttY: 39,
      bladeLen: 12, collarLen: 2.0, buttLen: 4.0,
      sway: 0, upright: true, tasselScale: 0.82,
    },
  },
  {
    id: 'spear-carry-north-1',
    label: '单手持枪（北向 3D 俯视重心平提 · 红缨帧 2）',
    anchorX: 11,
    anchorY: 28,
    options: {
      width: 24, height: 42,
      tipX: 19, tipY: 2, buttX: 8, buttY: 39,
      bladeLen: 12, collarLen: 2.0, buttLen: 4.0,
      sway: 1, upright: true, tasselScale: 0.82,
    },
  },
  {
    id: 'spear-back-diag-0',
    label: '脱战斜背长枪（南/北斜跨 · 红缨帧 1）',
    anchorX: 18,
    anchorY: 22,
    options: {
      width: 38, height: 44,
      tipX: 34, tipY: 2, buttX: 3, buttY: 41,
      bladeLen: 15, collarLen: 2.2, buttLen: 4.5,
      sway: 0,
    },
  },
  {
    id: 'spear-back-diag-1',
    label: '脱战斜背长枪（南/北斜跨 · 红缨帧 2）',
    anchorX: 18,
    anchorY: 22,
    options: {
      width: 38, height: 44,
      tipX: 34, tipY: 2, buttX: 3, buttY: 41,
      bladeLen: 15, collarLen: 2.2, buttLen: 4.5,
      sway: 1,
    },
  },
  {
    id: 'spear-back-side-0',
    label: '脱战斜背长枪（西/东贴背 · 红缨帧 1）',
    anchorX: 17,
    anchorY: 23,
    options: {
      width: 34, height: 47,
      tipX: 30, tipY: 2, buttX: 4, buttY: 44,
      bladeLen: 15, collarLen: 2.2, buttLen: 4.5,
      sway: 0,
    },
  },
  {
    id: 'spear-back-side-1',
    label: '脱战斜背长枪（西/东贴背 · 红缨帧 2）',
    anchorX: 17,
    anchorY: 23,
    options: {
      width: 34, height: 47,
      tipX: 30, tipY: 2, buttX: 4, buttY: 44,
      bladeLen: 15, collarLen: 2.2, buttLen: 4.5,
      sway: 1,
    },
  },
  {
    id: 'spear-lift-mid-up',
    label: '南北向上挑中段（~32° 透视仰起过渡）',
    anchorX: 11,
    anchorY: 27,
    options: {
      width: 32, height: 40,
      tipX: 27, tipY: 3, buttX: 3, buttY: 37,
      bladeLen: 14, collarLen: 2.2, buttLen: 4.5,
      sway: 0, tasselMode: 'trail',
    },
  },
  {
    id: 'spear-windmill-diag-up',
    label: '双侧枪花（居中左下斜 · 标准 52px 顶光）',
    anchorX: 29,
    anchorY: 12,
    options: {
      width: 52, height: 26,
      tipX: 2, tipY: 21, buttX: 49, buttY: 4,
      bladeLen: 15, collarLen: 2.2, buttLen: 4.5,
      sway: 0, tasselMode: 'trail', bladeWidthScale: 1.0,
    },
  },
];

export function buildSpearSlices(profile: SpearHeldProfile): readonly PixelSliceSource[] {
  const bladeWidthMul = profile.bladeWidthMultiplier ?? 1;
  const collarLenMul = profile.collarLengthMultiplier ?? 1;
  const tasselScaleMul = profile.tasselScaleMultiplier ?? 1;
  return SPEAR_SLICE_SPECS.map(spec => ({
    id: spec.id,
    label: spec.label,
    anchorX: spec.anchorX,
    anchorY: spec.anchorY,
    rows: buildAngledSpear({
      ...spec.options,
      collarLen: spec.options.collarLen * collarLenMul,
      bladeWidthScale: (spec.options.bladeWidthScale ?? 1) * bladeWidthMul,
      tasselScale: (spec.options.tasselScale ?? 1) * tasselScaleMul,
      bladeShape: profile.bladeShape,
      collarStyle: profile.collarStyle,
      tasselStyle: profile.tasselStyle,
      shaftStyle: profile.shaftStyle,
      buttStyle: profile.buttStyle,
    }),
  }));
}

export const SPEAR_SLICES: readonly PixelSliceSource[] = buildSpearSlices(DEFAULT_SPEAR_STYLE.held);

export type SpearInsertMode =
  | 'front'
  | 'back'
  | 'on-back-north'
  | 'replace-staff'
  | 'between-south-arms'
  | 'between-south-walk-arms'
  | 'between-west-arms'
  | 'before-front-hand'
  | 'before-right-arm-south'
  | 'before-right-arm-north'
  | 'single-hand-west'
  | 'before-near-arm-west'
  | 'before-cloak';

export type SpearArmsPreset =
  | 'west-ready'
  | 'thrust-coil'
  | 'thrust-extend'
  | 'flurry-mid'
  | 'sweep-windup'
  | 'sweep-raise'
  | 'sweep-cut'
  | 'sweep-low'
  | 'sweep-follow'
  | 'sweep-south-end'
  | 'slam-low'
  | 'whirl-center'
  | 'buff-upright'
  | 'lift-mid'
  | 'lift-high'
  | 'south-ready'
  | 'south-thrust-coil'
  | 'south-thrust-extend'
  | 'south-sweep-left'
  | 'south-sweep-center'
  | 'south-sweep-right'
  | 'south-whirl-center'
  | 'south-lift-low'
  | 'south-lift-mid'
  | 'south-lift-high'
  | 'south-slam-overhead'
  | 'south-slam-down'
  | 'south-buff-upright'
  | 'north-ready'
  | 'north-thrust-coil'
  | 'north-thrust-extend'
  | 'north-sweep-right'
  | 'north-sweep-left'
  | 'north-whirl-center'
  | 'north-lift-mid'
  | 'north-lift-high'
  | 'north-slam-overhead'
  | 'north-slam-down'
  | 'north-buff-upright';

export type SpearArmLayer = 'behind-torso' | 'behind-spear' | 'front-of-spear';

export interface SpearArmPlacement {
  piece: number;
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  layer?: SpearArmLayer;
}

export interface SpearArmsSpec {
  baseTorsoX?: number;
  backArm: SpearArmPlacement;
  frontArm: SpearArmPlacement;
}

export const SPEAR_ARMS_PRESETS: Record<SpearArmsPreset, SpearArmsSpec> = {
  'west-ready': {
    backArm: { piece: 13, x: -3, y: -1, scaleX: 1, scaleY: 1, layer: 'behind-torso' },
    frontArm: { piece: 8, x: -2, y: 3, scaleX: 1, scaleY: 1, layer: 'front-of-spear' },
  },
  'thrust-coil': {
    backArm: { piece: 7, x: 5, y: 1, scaleX: -1, scaleY: 1 },
    frontArm: { piece: 11, x: 0, y: 0, scaleX: 1, scaleY: 1 },
  },
  'thrust-extend': {
    backArm: { piece: 13, x: -8, y: -2, scaleX: 1, scaleY: 1 },
    frontArm: { piece: 13, x: 0, y: -1, scaleX: 1, scaleY: 1 },
  },
  'flurry-mid': {
    backArm: { piece: 13, x: -7, y: -2, scaleX: 1, scaleY: 1 },
    frontArm: { piece: 10, x: -1, y: -2, scaleX: 1, scaleY: 1 },
  },
  'sweep-windup': {
    backArm: { piece: 11, x: 9, y: 1, scaleX: -1, scaleY: 1 },
    frontArm: { piece: 11, x: -2, y: 0, scaleX: 1, scaleY: 1 },
  },
  'sweep-raise': {
    backArm: { piece: 7, x: 2, y: 0, scaleX: -1, scaleY: 1 },
    frontArm: { piece: 8, x: -3, y: 4, scaleX: 1, scaleY: 1 },
  },
  'sweep-cut': {
    backArm: { piece: 13, x: -8, y: -1, scaleX: 1, scaleY: 1 },
    frontArm: { piece: 13, x: 0, y: -1, scaleX: 1, scaleY: 1 },
  },
  'sweep-low': {
    backArm: { piece: 10, x: -9, y: 0, scaleX: 1, scaleY: 1 },
    frontArm: { piece: 10, x: -1, y: 0, scaleX: 1, scaleY: 1 },
  },
  'sweep-follow': {
    backArm: { piece: 10, x: -6, y: 0, scaleX: 1, scaleY: 1 },
    frontArm: { piece: 10, x: -2, y: -2, scaleX: 1, scaleY: 1 },
  },
  'sweep-south-end': {
    backArm: { piece: 8, x: 3, y: 1, scaleX: -1, scaleY: 1 },
    frontArm: { piece: 10, x: -2, y: -1, scaleX: 1, scaleY: 1 },
  },
  'slam-low': {
    backArm: { piece: 10, x: -9, y: 0, scaleX: 1, scaleY: 1 },
    frontArm: { piece: 10, x: -1, y: 0, scaleX: 1, scaleY: 1 },
  },
  'whirl-center': {
    backArm: { piece: 8, x: 1, y: 1, scaleX: -1, scaleY: 1 },
    frontArm: { piece: 12, x: -1, y: 2, scaleX: 1, scaleY: 1 },
  },
  'buff-upright': {
    backArm: { piece: 8, x: 2, y: 3, scaleX: -1, scaleY: 1 },
    frontArm: { piece: 13, x: -3, y: -6, scaleX: 1, scaleY: 1 },
  },
  'lift-mid': {
    backArm: { piece: 7, x: -2, y: -35, scaleX: -1, scaleY: -1, layer: 'behind-torso' },
    frontArm: { piece: 7, x: 5, y: -3, scaleX: -1, scaleY: 1, layer: 'front-of-spear' },
  },
  'lift-high': {
    backArm: { piece: 7, x: -2, y: -36, scaleX: -1, scaleY: -1, layer: 'behind-torso' },
    frontArm: { piece: 7, x: 5, y: -4, scaleX: -1, scaleY: 1, layer: 'front-of-spear' },
  },

  'south-ready': {
    baseTorsoX: 0,
    backArm: { piece: 11, x: 1, y: -1, scaleX: -1, scaleY: 1, layer: 'front-of-spear' },
    frontArm: { piece: 10, x: 0, y: -2, scaleX: 1, scaleY: 1, layer: 'front-of-spear' },
  },
  'south-thrust-coil': {
    baseTorsoX: 0,
    backArm: { piece: 7, x: 2, y: -3, scaleX: -1, scaleY: 1, layer: 'front-of-spear' },
    frontArm: { piece: 13, x: -2, y: 0, scaleX: 1, scaleY: 1, layer: 'front-of-spear' },
  },
  'south-thrust-extend': {
    baseTorsoX: 0,
    backArm: { piece: 7, x: 3, y: 0, scaleX: -1, scaleY: 1, layer: 'front-of-spear' },
    frontArm: { piece: 13, x: 0, y: 4, scaleX: 1, scaleY: 1, layer: 'front-of-spear' },
  },
  'south-sweep-left': {
    baseTorsoX: 0,
    backArm: { piece: 8, x: 0, y: 2, scaleX: -1, scaleY: 1, layer: 'front-of-spear' },
    frontArm: { piece: 13, x: 2, y: 1, scaleX: 1, scaleY: 1, layer: 'front-of-spear' },
  },
  'south-sweep-center': {
    baseTorsoX: 0,
    backArm: { piece: 10, x: 0, y: 0, scaleX: -1, scaleY: 1, layer: 'front-of-spear' },
    frontArm: { piece: 10, x: -1, y: 1, scaleX: 1, scaleY: 1, layer: 'front-of-spear' },
  },
  'south-sweep-right': {
    baseTorsoX: 0,
    backArm: { piece: 13, x: -2, y: 1, scaleX: -1, scaleY: 1, layer: 'front-of-spear' },
    frontArm: { piece: 8, x: 0, y: 2, scaleX: 1, scaleY: 1, layer: 'front-of-spear' },
  },
  'south-whirl-center': {
    baseTorsoX: 0,
    backArm: { piece: 11, x: -1, y: -1, scaleX: -1, scaleY: 1, layer: 'front-of-spear' },
    frontArm: { piece: 11, x: 1, y: -1, scaleX: 1, scaleY: 1, layer: 'front-of-spear' },
  },
  'south-lift-low': {
    baseTorsoX: 0,
    backArm: { piece: 13, x: 1, y: 0, scaleX: -1, scaleY: 1, layer: 'front-of-spear' },
    frontArm: { piece: 10, x: 1, y: 1, scaleX: 1, scaleY: 1, layer: 'front-of-spear' },
  },
  'south-lift-mid': {
    baseTorsoX: 0,
    backArm: { piece: 10, x: 0, y: -1, scaleX: -1, scaleY: 1, layer: 'front-of-spear' },
    frontArm: { piece: 10, x: 1, y: -4, scaleX: 1, scaleY: 1, layer: 'front-of-spear' },
  },
  'south-lift-high': {
    baseTorsoX: 0,
    backArm: { piece: 10, x: -1, y: -2, scaleX: -1, scaleY: 1, layer: 'front-of-spear' },
    frontArm: { piece: 8, x: -1, y: -34, scaleX: 1, scaleY: -1, layer: 'front-of-spear' },
  },
  'south-slam-overhead': {
    baseTorsoX: 0,
    backArm: { piece: 8, x: 0, y: -36, scaleX: -1, scaleY: -1, layer: 'behind-spear' },
    frontArm: { piece: 8, x: 0, y: -39, scaleX: 1, scaleY: -1, layer: 'behind-spear' },
  },
  'south-slam-down': {
    baseTorsoX: 0,
    backArm: { piece: 10, x: 0, y: 0, scaleX: -1, scaleY: 1, layer: 'front-of-spear' },
    frontArm: { piece: 13, x: 0, y: 1, scaleX: 1, scaleY: 1, layer: 'front-of-spear' },
  },
  'south-buff-upright': {
    baseTorsoX: 0,
    backArm: { piece: 7, x: 2, y: -2, scaleX: -1, scaleY: 1, layer: 'front-of-spear' },
    frontArm: { piece: 13, x: -2, y: 2, scaleX: 1, scaleY: 1, layer: 'front-of-spear' },
  },

  'north-ready': {
    baseTorsoX: 0,
    backArm: { piece: 13, x: -2, y: -5, scaleX: -1, scaleY: 1, layer: 'behind-spear' },
    frontArm: { piece: 13, x: 7, y: -26, scaleX: -1, scaleY: -1, layer: 'behind-spear' },
  },
  'north-thrust-coil': {
    baseTorsoX: 0,
    backArm: { piece: 13, x: 7, y: -26, scaleX: -1, scaleY: -1, layer: 'behind-spear' },
    frontArm: { piece: 11, x: 2, y: 0, scaleX: 1, scaleY: 1, layer: 'behind-spear' },
  },
  'north-thrust-extend': {
    baseTorsoX: 0,
    backArm: { piece: 13, x: 4, y: -29, scaleX: -1, scaleY: -1, layer: 'behind-spear' },
    frontArm: { piece: 11, x: 1, y: -2, scaleX: 1, scaleY: 1, layer: 'behind-spear' },
  },
  'north-sweep-right': {
    baseTorsoX: 0,
    backArm: { piece: 13, x: 1, y: -31, scaleX: -1, scaleY: -1, layer: 'behind-spear' },
    frontArm: { piece: 7, x: 1, y: -35, scaleX: 1, scaleY: -1, layer: 'behind-spear' },
  },
  'north-sweep-left': {
    baseTorsoX: 0,
    backArm: { piece: 7, x: -1, y: -35, scaleX: -1, scaleY: -1, layer: 'behind-spear' },
    frontArm: { piece: 13, x: -1, y: -31, scaleX: 1, scaleY: -1, layer: 'behind-spear' },
  },
  'north-whirl-center': {
    baseTorsoX: 0,
    backArm: { piece: 11, x: -1, y: -1, scaleX: -1, scaleY: 1, layer: 'behind-spear' },
    frontArm: { piece: 11, x: 1, y: -1, scaleX: 1, scaleY: 1, layer: 'behind-spear' },
  },
  'north-lift-mid': {
    baseTorsoX: 0,
    backArm: { piece: 10, x: 0, y: -34, scaleX: -1, scaleY: -1, layer: 'behind-spear' },
    frontArm: { piece: 8, x: 0, y: -35, scaleX: 1, scaleY: -1, layer: 'behind-spear' },
  },
  'north-lift-high': {
    baseTorsoX: 0,
    backArm: { piece: 10, x: 0, y: -36, scaleX: -1, scaleY: -1, layer: 'behind-spear' },
    frontArm: { piece: 10, x: 1, y: -36, scaleX: 1, scaleY: -1, layer: 'behind-spear' },
  },
  'north-slam-overhead': {
    baseTorsoX: 0,
    backArm: { piece: 8, x: 0, y: -40, scaleX: -1, scaleY: -1, layer: 'behind-spear' },
    frontArm: { piece: 8, x: 0, y: -37, scaleX: 1, scaleY: -1, layer: 'behind-spear' },
  },
  'north-slam-down': {
    baseTorsoX: 0,
    backArm: { piece: 13, x: -1, y: -35, scaleX: -1, scaleY: -1, layer: 'behind-spear' },
    frontArm: { piece: 11, x: 1, y: -2, scaleX: 1, scaleY: 1, layer: 'behind-spear' },
  },
  'north-buff-upright': {
    baseTorsoX: 0,
    backArm: { piece: 13, x: 3, y: 1, scaleX: -1, scaleY: 1, layer: 'behind-spear' },
    frontArm: { piece: 7, x: 1, y: -3, scaleX: 1, scaleY: 1, layer: 'behind-spear' },
  },
};

export type SpearLegsPreset = 'ready' | 'bow' | 'planted';

export interface SpearLegsPlacement {
  piece: number;
  x: number;
  y: number;
}

export const WEST_LEGS_PRESETS: Record<SpearLegsPreset, SpearLegsPlacement> = {
  ready: { piece: 6, x: 0, y: -1 },
  bow: { piece: 11, x: 0, y: 1 },
  planted: { piece: 18, x: 1, y: 1 },
};

export type SpearHeadView = 'south' | 'west' | 'turn-back' | 'north' | 'south-action' | 'west-action';

export interface SpearHeadPose {
  dx?: number;
  dy?: number;
  view?: SpearHeadView;
  scaleX?: number;
  torsoDx?: number;
  torsoDy?: number;
  cloakPiece?: number;
  cloakDx?: number;
  cloakDy?: number;
}

export interface SpearPoseRecipe {
  id: string;
  clip: string;
  basePoseId: string;
  mirrorX: boolean;
  insertMode: SpearInsertMode;
  armsPreset?: SpearArmsPreset;
  headPose?: SpearHeadPose;
  stepTorsoDy?: readonly number[];
  pieceEven: number;
  pieceOdd: number;
  swayPeriod?: number;
  baseX: number;
  baseY: number;
  stepDx?: readonly number[];
  stepDy?: readonly number[];
  scaleX: number;
  scaleY: number;
  angle: number;
}

export interface SpearKeyframeSpec {
  sourcePoseId: string;
  sourceFrame: number;
  piece: number;
  x: number;
  y: number;
  bodyDx?: number;
  bodyDy?: number;
  mirrorBaseFrame?: boolean;
  armsPreset?: SpearArmsPreset;
  legsPreset?: SpearLegsPreset;
  headPose?: SpearHeadPose;
  scaleX?: number;
  scaleY?: number;
  angle?: number;
  alpha?: number;
  insertMode: SpearInsertMode;
}

export interface SpearKeyframedPoseRecipe {
  id: string;
  clip: string;
  mirrorX: boolean;
  frameRate: number;
  frames: readonly SpearKeyframeSpec[];
}

const IDLE_BREATH_DY: readonly number[] = [0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0];

export const SPEAR_CYCLE_RECIPES: readonly SpearPoseRecipe[] = [
  {
    id: 'prototype-spear-idle-south', clip: 'idle-south', basePoseId: 'pose-3986-south-ticks-0',
    mirrorX: false, insertMode: 'before-right-arm-south',
    pieceEven: 20, pieceOdd: 21, baseX: -8, baseY: -7, scaleX: 1, scaleY: 1, angle: 0,
  },
  {
    id: 'prototype-spear-idle-west', clip: 'idle-west', basePoseId: 'pose-3987-west-ticks-0',
    mirrorX: false, insertMode: 'single-hand-west',
    pieceEven: 18, pieceOdd: 19, baseX: 5, baseY: -6, scaleX: 1, scaleY: 1, angle: 0,
  },
  {
    id: 'prototype-spear-idle-north', clip: 'idle-north', basePoseId: 'pose-3988-north-ticks-0',
    mirrorX: false, insertMode: 'before-right-arm-north',
    pieceEven: 22, pieceOdd: 23, baseX: 10, baseY: -12, scaleX: 1, scaleY: 1, angle: 0,
  },
  {
    id: 'prototype-spear-idle-east', clip: 'idle-east', basePoseId: 'pose-3987-east-ticks-0',
    mirrorX: true, insertMode: 'single-hand-west',
    pieceEven: 18, pieceOdd: 19, baseX: 5, baseY: -6, scaleX: 1, scaleY: 1, angle: 0,
  },
  {
    id: 'prototype-spear-walk-south', clip: 'walk-south', basePoseId: 'pose-3989-south-ticks-0',
    mirrorX: false, insertMode: 'before-right-arm-south', swayPeriod: 2,
    pieceEven: 20, pieceOdd: 21, baseX: -8, baseY: -7, scaleX: 1, scaleY: 1, angle: 0,
  },
  {
    id: 'prototype-spear-walk-west', clip: 'walk-west', basePoseId: 'pose-3990-west-ticks-0',
    mirrorX: false, insertMode: 'single-hand-west', swayPeriod: 2,
    stepDx: [0, 0, 0, 0, -1, -1, -1, -1],
    pieceEven: 18, pieceOdd: 19, baseX: 5, baseY: -5, scaleX: 1, scaleY: 1, angle: 0,
  },
  {
    id: 'prototype-spear-walk-north', clip: 'walk-north', basePoseId: 'pose-3991-north-ticks-0',
    mirrorX: false, insertMode: 'before-right-arm-north', swayPeriod: 2,
    pieceEven: 22, pieceOdd: 23, baseX: 10, baseY: -12, scaleX: 1, scaleY: 1, angle: 0,
  },
  {
    id: 'prototype-spear-walk-east', clip: 'walk-east', basePoseId: 'pose-3990-east-ticks-0',
    mirrorX: true, insertMode: 'single-hand-west', swayPeriod: 2,
    stepDx: [0, 0, 0, 0, -1, -1, -1, -1],
    pieceEven: 18, pieceOdd: 19, baseX: 5, baseY: -5, scaleX: 1, scaleY: 1, angle: 0,
  },
  {
    id: 'prototype-spear-town-idle-south', clip: 'town-idle-south', basePoseId: 'pose-3980-south-ticks-0',
    mirrorX: false, insertMode: 'back', pieceEven: 24, pieceOdd: 25, baseX: 1, baseY: -19, scaleX: 1, scaleY: 1, angle: 0,
  },
  {
    id: 'prototype-spear-town-idle-west', clip: 'town-idle-west', basePoseId: 'pose-3981-west-ticks-0',
    mirrorX: false, insertMode: 'back', pieceEven: 26, pieceOdd: 27, baseX: 5, baseY: -19, scaleX: 1, scaleY: 1, angle: 0,
  },
  {
    id: 'prototype-spear-town-idle-north', clip: 'town-idle-north', basePoseId: 'pose-3982-north-ticks-0',
    mirrorX: false, insertMode: 'on-back-north', pieceEven: 24, pieceOdd: 25, baseX: -3, baseY: -15, scaleX: -1, scaleY: 1, angle: 0,
  },
  {
    id: 'prototype-spear-town-idle-east', clip: 'town-idle-east', basePoseId: 'pose-3981-east-ticks-0',
    mirrorX: true, insertMode: 'back', pieceEven: 26, pieceOdd: 27, baseX: 5, baseY: -19, scaleX: 1, scaleY: 1, angle: 0,
  },
  {
    id: 'prototype-spear-town-walk-south', clip: 'town-walk-south', basePoseId: 'pose-3983-south-ticks-0',
    mirrorX: false, insertMode: 'back', pieceEven: 24, pieceOdd: 25, swayPeriod: 2, baseX: 1, baseY: -19, scaleX: 1, scaleY: 1, angle: 0,
  },
  {
    id: 'prototype-spear-town-walk-west', clip: 'town-walk-west', basePoseId: 'pose-3984-west-ticks-0',
    mirrorX: false, insertMode: 'back', pieceEven: 26, pieceOdd: 27, swayPeriod: 2, baseX: 5, baseY: -19, scaleX: 1, scaleY: 1, angle: 0,
  },
  {
    id: 'prototype-spear-town-walk-north', clip: 'town-walk-north', basePoseId: 'pose-3985-north-ticks-0',
    mirrorX: false, insertMode: 'on-back-north', pieceEven: 24, pieceOdd: 25, swayPeriod: 2, baseX: -3, baseY: -15, scaleX: -1, scaleY: 1, angle: 0,
  },
  {
    id: 'prototype-spear-town-walk-east', clip: 'town-walk-east', basePoseId: 'pose-3984-east-ticks-0',
    mirrorX: true, insertMode: 'back', pieceEven: 26, pieceOdd: 27, swayPeriod: 2, baseX: 5, baseY: -19, scaleX: 1, scaleY: 1, angle: 0,
  },
  {
    id: 'prototype-spear-upright-idle-south', clip: 'spear-upright-idle-south', basePoseId: 'pose-4067-south-ticks-0',
    mirrorX: false, insertMode: 'between-south-arms', armsPreset: 'south-buff-upright', stepTorsoDy: IDLE_BREATH_DY,
    pieceEven: 4, pieceOdd: 5, baseX: -5, baseY: -10, scaleX: 1, scaleY: 1, angle: 0,
  },
  {
    id: 'prototype-spear-upright-idle-west', clip: 'spear-upright-idle-west', basePoseId: 'pose-4068-west-ticks-0',
    mirrorX: false, insertMode: 'between-west-arms', armsPreset: 'buff-upright', stepTorsoDy: IDLE_BREATH_DY,
    pieceEven: 4, pieceOdd: 5, baseX: -6, baseY: -10, scaleX: 1, scaleY: 1, angle: 0,
  },
  {
    id: 'prototype-spear-upright-idle-north', clip: 'spear-upright-idle-north', basePoseId: 'pose-4069-north-ticks-0',
    mirrorX: false, insertMode: 'back', armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: -1, dy: 0 },
    pieceEven: 4, pieceOdd: 5, baseX: 8, baseY: -10, scaleX: -1, scaleY: 1, angle: 0,
  },
  {
    id: 'prototype-spear-upright-idle-east', clip: 'spear-upright-idle-east', basePoseId: 'pose-4068-east-ticks-0',
    mirrorX: true, insertMode: 'between-west-arms', armsPreset: 'buff-upright', stepTorsoDy: IDLE_BREATH_DY,
    pieceEven: 4, pieceOdd: 5, baseX: -6, baseY: -10, scaleX: 1, scaleY: 1, angle: 0,
  },
];

const FPS = 50 / 3;


const THRUST_WEST_FRAMES: readonly SpearKeyframeSpec[] = [
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 18, x: 1, y: -7, armsPreset: 'west-ready', insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 6, x: 2, y: -11, armsPreset: 'thrust-coil', headPose: { view: 'west', dx: 1, dy: -1, torsoDx: 1, cloakPiece: 6 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 6, x: 4, y: -11, armsPreset: 'thrust-coil', headPose: { view: 'west', dx: 2, dy: -2, torsoDx: 1, torsoDy: -1, cloakPiece: 6 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 6, x: -12, y: -11, armsPreset: 'thrust-extend', legsPreset: 'bow', headPose: { view: 'west-action', dx: -3, dy: 1, torsoDx: -2, torsoDy: 1, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 6, x: -15, y: -11, armsPreset: 'thrust-extend', legsPreset: 'bow', headPose: { view: 'west-action', dx: -4, dy: 2, torsoDx: -2, torsoDy: 1, cloakPiece: 7 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 6, x: -14, y: -11, armsPreset: 'thrust-extend', legsPreset: 'bow', headPose: { view: 'west-action', dx: -3, dy: 2, torsoDx: -2, torsoDy: 1, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 6, x: -9, y: -11, armsPreset: 'thrust-extend', legsPreset: 'bow', headPose: { view: 'west-action', dx: -2, dy: 1, torsoDx: -1, torsoDy: 1, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 6, x: -3, y: -11, armsPreset: 'flurry-mid', legsPreset: 'bow', headPose: { view: 'west', dx: -1, dy: 1, torsoDx: -1, cloakPiece: 4 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 2, x: -2, y: -10, armsPreset: 'thrust-coil', headPose: { view: 'west', dx: 0, dy: 0, cloakPiece: 4 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 19, x: 1, y: -7, armsPreset: 'west-ready', insertMode: 'between-west-arms' },
];

const THRUST_SOUTH_FRAMES: readonly SpearKeyframeSpec[] = [
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 0, x: 0, y: -8, armsPreset: 'south-ready', insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4061-south-ticks-0', sourceFrame: 0, piece: 7, x: -5, y: -7, armsPreset: 'south-thrust-coil', headPose: { view: 'south', scaleX: 1, dx: 1, dy: -1, cloakPiece: 1 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4061-south-ticks-0', sourceFrame: 1, piece: 7, x: -5, y: -8, armsPreset: 'south-thrust-coil', headPose: { view: 'south', scaleX: 1, dx: 0, dy: -2, cloakPiece: 1 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4061-south-ticks-0', sourceFrame: 2, piece: 7, x: -3, y: 4, armsPreset: 'south-thrust-extend', headPose: { view: 'south-action', scaleX: 1, dx: -2, dy: -1, torsoDx: -1, cloakPiece: 2 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4061-south-ticks-0', sourceFrame: 2, piece: 7, x: -3, y: 8, armsPreset: 'south-thrust-extend', headPose: { view: 'south-action', scaleX: 1, dx: -2, dy: 0, torsoDx: -1, cloakPiece: 3 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4061-south-ticks-0', sourceFrame: 2, piece: 7, x: -3, y: 7, armsPreset: 'south-thrust-extend', headPose: { view: 'south-action', scaleX: 1, dx: -2, dy: -1, torsoDx: -1, cloakPiece: 2 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4061-south-ticks-0', sourceFrame: 3, piece: 7, x: -3, y: 1, armsPreset: 'south-thrust-extend', headPose: { view: 'south-action', scaleX: 1, dx: -2, dy: -1, torsoDx: -1, cloakPiece: 2 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4061-south-ticks-0', sourceFrame: 3, piece: 7, x: -4, y: -1, armsPreset: 'south-thrust-extend', headPose: { view: 'south', scaleX: 1, dx: -2, dy: -2, torsoDx: -1, cloakPiece: 1 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4061-south-ticks-0', sourceFrame: 4, piece: 0, x: -1, y: -7, armsPreset: 'south-ready', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 0 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 1, x: 0, y: -8, armsPreset: 'south-ready', insertMode: 'between-south-arms' },
];

const THRUST_NORTH_FRAMES: readonly SpearKeyframeSpec[] = [
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 0, x: 3, y: -16, scaleX: -1, armsPreset: 'north-ready', insertMode: 'back' },
  { sourcePoseId: 'pose-4063-north-ticks-0', sourceFrame: 0, piece: 8, x: 10, y: -15, armsPreset: 'north-thrust-coil', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -1, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4063-north-ticks-0', sourceFrame: 0, piece: 8, x: 11, y: -14, armsPreset: 'north-thrust-coil', headPose: { view: 'north', scaleX: 1, dx: 0, dy: 0, torsoDy: 1, cloakPiece: 10 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 8, x: 6, y: -21, armsPreset: 'north-thrust-extend', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -4, torsoDy: -1, cloakPiece: 11 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 8, x: 6, y: -23, armsPreset: 'north-thrust-extend', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -5, torsoDy: -2, cloakPiece: 10 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 8, x: 6, y: -22, armsPreset: 'north-thrust-extend', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -4, torsoDy: -1, cloakPiece: 11 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 8, x: 8, y: -18, armsPreset: 'north-thrust-extend', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -3, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4063-north-ticks-0', sourceFrame: 0, piece: 8, x: 10, y: -15, armsPreset: 'north-thrust-coil', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -3, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 0, x: 3, y: -17, scaleX: -1, armsPreset: 'north-ready', headPose: { view: 'north', scaleX: 1, dx: 0, dy: 0, cloakPiece: 8 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 1, x: 3, y: -16, scaleX: -1, armsPreset: 'north-ready', insertMode: 'back' },
];

const SWEEP_SOUTH_FRAMES: readonly SpearKeyframeSpec[] = [
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 0, x: -2, y: -9, armsPreset: 'south-sweep-left', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 0 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 11, x: -6, y: -11, armsPreset: 'south-sweep-left', headPose: { view: 'south', scaleX: 1, dx: 0, dy: -1, cloakPiece: 1 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 11, x: -7, y: -11, armsPreset: 'south-sweep-left', headPose: { view: 'south', scaleX: 1, dx: 0, dy: -2, torsoDy: -1, cloakPiece: 1 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 9, x: -7, y: -5, armsPreset: 'south-sweep-left', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 2 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 7, x: -1, y: 1, armsPreset: 'south-sweep-center', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 1, torsoDy: 1, cloakPiece: 3 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 9, x: 5, y: -5, scaleX: -1, armsPreset: 'south-sweep-right', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 2, torsoDy: 1, cloakPiece: 3 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 10, x: 6, y: -7, scaleX: -1, armsPreset: 'south-sweep-right', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 1, torsoDy: 1, cloakPiece: 2 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 2, x: 4, y: -8, scaleX: -1, armsPreset: 'south-sweep-right', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 1, cloakPiece: 1 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 0, x: 2, y: -8, scaleX: -1, armsPreset: 'south-sweep-right', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 1 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 11, x: 2, y: -10, scaleX: -1, armsPreset: 'south-sweep-right', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 0 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 0, x: 0, y: -8, armsPreset: 'south-ready', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 0 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 1, x: 0, y: -8, armsPreset: 'south-ready', insertMode: 'between-south-arms' },
];

const SWEEP_WEST_FRAMES: readonly SpearKeyframeSpec[] = [
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 11, x: 3, y: -14, scaleX: -1, armsPreset: 'sweep-windup', headPose: { view: 'west', dx: 1, dy: -1, torsoDx: 1, cloakPiece: 6 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 4, x: 4, y: -14, scaleX: 1, armsPreset: 'sweep-windup', headPose: { view: 'west', dx: 2, dy: -2, torsoDx: 1, torsoDy: -1, cloakPiece: 6 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 11, x: -5, y: -12, armsPreset: 'sweep-raise', headPose: { view: 'west', dx: 0, dy: -1, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 10, x: -13, y: -11, armsPreset: 'sweep-cut', legsPreset: 'bow', headPose: { view: 'west-action', dx: -2, dy: 0, torsoDx: -1, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 9, x: -11, y: -5, armsPreset: 'sweep-low', legsPreset: 'bow', headPose: { view: 'west-action', dx: -4, dy: 2, torsoDx: -2, torsoDy: 1, cloakPiece: 7 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 16, x: -4, y: -5, armsPreset: 'sweep-follow', legsPreset: 'planted', headPose: { view: 'west-action', dx: -3, dy: 2, torsoDx: -2, torsoDy: 1, cloakPiece: 6 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 16, x: -3, y: -4, armsPreset: 'sweep-follow', legsPreset: 'planted', headPose: { view: 'west-action', dx: -2, dy: 1, torsoDx: -1, torsoDy: 1, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 9, x: -9, y: -5, armsPreset: 'sweep-low', legsPreset: 'planted', headPose: { view: 'west', dx: -1, dy: 1, torsoDx: -1, cloakPiece: 4 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 2, x: -6, y: -8, armsPreset: 'flurry-mid', legsPreset: 'planted', headPose: { view: 'west', dx: 0, dy: 0, cloakPiece: 4 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 2, x: -4, y: -10, armsPreset: 'thrust-coil', headPose: { view: 'west', dx: 0, dy: 0 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 18, x: 1, y: -7, armsPreset: 'west-ready', insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 19, x: 1, y: -7, armsPreset: 'west-ready', insertMode: 'between-west-arms' },
];

const SWEEP_NORTH_FRAMES: readonly SpearKeyframeSpec[] = [
  { sourcePoseId: 'pose-4069-north-ticks-0', sourceFrame: 0, piece: 0, x: 6, y: -18, scaleX: -1, armsPreset: 'north-sweep-right', headPose: { view: 'north', scaleX: 1, dx: -1, dy: 0, cloakPiece: 8 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4069-north-ticks-0', sourceFrame: 0, piece: 11, x: 7, y: -19, scaleX: -1, armsPreset: 'north-sweep-right', headPose: { view: 'north', scaleX: 1, dx: -1, dy: 1, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4069-north-ticks-0', sourceFrame: 0, piece: 11, x: 8, y: -19, scaleX: -1, armsPreset: 'north-sweep-right', headPose: { view: 'north', scaleX: 1, dx: -1, dy: 2, torsoDy: 1, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 10, x: 9, y: -21, scaleX: -1, armsPreset: 'north-sweep-right', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -3, cloakPiece: 10 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 8, x: 6, y: -21, armsPreset: 'north-thrust-extend', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -5, torsoDy: -1, cloakPiece: 11 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 10, x: -9, y: -21, armsPreset: 'north-sweep-left', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -4, torsoDy: -1, cloakPiece: 11 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 10, x: -10, y: -21, armsPreset: 'north-sweep-left', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -4, cloakPiece: 10 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 0, x: -8, y: -18, armsPreset: 'north-sweep-left', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -3, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 11, x: -5, y: -18, armsPreset: 'north-sweep-left', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -3, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 11, x: 6, y: -19, scaleX: -1, armsPreset: 'north-sweep-right', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -3, cloakPiece: 8 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 0, x: 3, y: -17, scaleX: -1, armsPreset: 'north-ready', headPose: { view: 'north', scaleX: 1, dx: 0, dy: 0, cloakPiece: 8 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 1, x: 3, y: -16, scaleX: -1, armsPreset: 'north-ready', insertMode: 'back' },
];


const ATK1_SOUTH_FRAMES: readonly SpearKeyframeSpec[] = [
  THRUST_SOUTH_FRAMES[0],
  THRUST_SOUTH_FRAMES[1],
  THRUST_SOUTH_FRAMES[3],
  THRUST_SOUTH_FRAMES[4],
  THRUST_SOUTH_FRAMES[6],
  THRUST_SOUTH_FRAMES[7],
  THRUST_SOUTH_FRAMES[8],
  THRUST_SOUTH_FRAMES[9],
];
const ATK1_WEST_FRAMES: readonly SpearKeyframeSpec[] = [
  THRUST_WEST_FRAMES[0],
  THRUST_WEST_FRAMES[1],
  THRUST_WEST_FRAMES[3],
  THRUST_WEST_FRAMES[4],
  THRUST_WEST_FRAMES[6],
  THRUST_WEST_FRAMES[7],
  THRUST_WEST_FRAMES[8],
  THRUST_WEST_FRAMES[9],
];
const ATK1_NORTH_FRAMES: readonly SpearKeyframeSpec[] = [
  THRUST_NORTH_FRAMES[0],
  THRUST_NORTH_FRAMES[1],
  THRUST_NORTH_FRAMES[3],
  THRUST_NORTH_FRAMES[4],
  THRUST_NORTH_FRAMES[6],
  THRUST_NORTH_FRAMES[7],
  THRUST_NORTH_FRAMES[8],
  THRUST_NORTH_FRAMES[9],
];

const ATK2_SOUTH_FRAMES: readonly SpearKeyframeSpec[] = [
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 10, x: -7, y: -9, armsPreset: 'south-sweep-left', headPose: { view: 'south', scaleX: 1, dx: 0, dy: -1, cloakPiece: 1 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 9, x: -7, y: -5, armsPreset: 'south-sweep-left', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 2 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 7, x: -1, y: 1, armsPreset: 'south-sweep-center', headPose: { view: 'south-action', scaleX: 1, dx: 0, dy: 2, torsoDy: 1, cloakPiece: 3 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 9, x: 5, y: -5, scaleX: -1, armsPreset: 'south-sweep-right', headPose: { view: 'south-action', scaleX: 1, dx: 0, dy: 2, torsoDy: 1, cloakPiece: 3 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 10, x: 6, y: -7, scaleX: -1, armsPreset: 'south-sweep-right', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 1, cloakPiece: 2 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 0, x: 0, y: -8, armsPreset: 'south-ready', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 0 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 1, x: 0, y: -8, armsPreset: 'south-ready', insertMode: 'between-south-arms' },
];
const ATK2_WEST_FRAMES: readonly SpearKeyframeSpec[] = [
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 17, x: 0, y: -16, scaleX: -1, armsPreset: 'sweep-windup', headPose: { view: 'west', dx: 1, dy: -1, torsoDx: 1, cloakPiece: 6 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 11, x: -6, y: -13, armsPreset: 'sweep-raise', legsPreset: 'bow', headPose: { view: 'west-action', dx: -2, dy: 0, torsoDx: -1, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 10, x: -13, y: -11, armsPreset: 'sweep-cut', legsPreset: 'bow', headPose: { view: 'west-action', dx: -4, dy: 2, torsoDx: -2, torsoDy: 1, cloakPiece: 7 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 9, x: -11, y: -5, armsPreset: 'sweep-low', legsPreset: 'planted', headPose: { view: 'west-action', dx: -3, dy: 2, torsoDx: -2, torsoDy: 1, cloakPiece: 7 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 16, x: -4, y: -5, armsPreset: 'sweep-follow', legsPreset: 'planted', headPose: { view: 'west-action', dx: -2, dy: 1, torsoDx: -1, torsoDy: 1, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 9, x: -7, y: -6, armsPreset: 'sweep-low', headPose: { view: 'west', dx: 0, dy: 0, cloakPiece: 4 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 19, x: 1, y: -7, armsPreset: 'west-ready', insertMode: 'between-west-arms' },
];
const ATK2_NORTH_FRAMES: readonly SpearKeyframeSpec[] = [
  { sourcePoseId: 'pose-4069-north-ticks-0', sourceFrame: 0, piece: 10, x: 8, y: -21, scaleX: -1, armsPreset: 'north-sweep-right', headPose: { view: 'north', scaleX: 1, dx: -1, dy: 1, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 11, x: 6, y: -20, scaleX: -1, armsPreset: 'north-sweep-right', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -3, cloakPiece: 10 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 8, x: 6, y: -21, armsPreset: 'north-thrust-extend', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -5, torsoDy: -1, cloakPiece: 11 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 10, x: -9, y: -21, armsPreset: 'north-sweep-left', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -4, torsoDy: -1, cloakPiece: 11 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 0, x: -8, y: -18, armsPreset: 'north-sweep-left', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -3, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 0, x: 3, y: -17, scaleX: -1, armsPreset: 'north-ready', headPose: { view: 'north', scaleX: 1, dx: 0, dy: 0, cloakPiece: 8 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 1, x: 3, y: -16, scaleX: -1, armsPreset: 'north-ready', insertMode: 'back' },
];

const ATK3_WEST_FRAMES: readonly SpearKeyframeSpec[] = [
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 18, x: 1, y: -7, armsPreset: 'west-ready', insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 13, x: -5, y: -3, armsPreset: 'sweep-low', legsPreset: 'planted', headPose: { view: 'west-action', dx: -2, dy: 2, torsoDx: -1, torsoDy: 1, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 2, x: -7, y: -9, armsPreset: 'sweep-cut', legsPreset: 'planted', headPose: { view: 'west', dx: -1, dy: -1, torsoDx: -1, cloakPiece: 6 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 11, x: -4, y: -17, armsPreset: 'lift-mid', legsPreset: 'planted', headPose: { view: 'west', dx: -1, dy: -2, torsoDx: -1, cloakPiece: 6 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 11, x: -4, y: -19, armsPreset: 'lift-high', legsPreset: 'planted', headPose: { view: 'west', dx: 0, dy: -3, torsoDx: -1, torsoDy: -1, cloakPiece: 6 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 11, x: -4, y: -17, armsPreset: 'lift-mid', legsPreset: 'planted', headPose: { view: 'west', dx: 0, dy: -1, torsoDx: -1, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 2, x: -4, y: -10, armsPreset: 'flurry-mid', legsPreset: 'planted', headPose: { view: 'west', dx: 0, dy: 0, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 19, x: 1, y: -7, armsPreset: 'west-ready', insertMode: 'between-west-arms' },
];

const ATK3_SOUTH_FRAMES: readonly SpearKeyframeSpec[] = [
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 0, x: 0, y: -8, armsPreset: 'south-ready', insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 16, x: -1, y: 0, armsPreset: 'south-lift-low', headPose: { view: 'south-action', scaleX: 1, dx: 0, dy: 2, torsoDy: 1, cloakPiece: 2 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 28, x: 3, y: -11, armsPreset: 'south-lift-mid', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 1 }, insertMode: 'front' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 17, x: 1, y: -17, armsPreset: 'south-lift-high', headPose: { view: 'south', scaleX: 1, dx: 0, dy: -2, torsoDy: -1, cloakPiece: 3 }, insertMode: 'front' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 17, x: 1, y: -19, armsPreset: 'south-lift-high', headPose: { view: 'south', scaleX: 1, dx: 0, dy: -3, torsoDy: -1, cloakPiece: 3 }, insertMode: 'front' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 17, x: 1, y: -17, armsPreset: 'south-lift-high', headPose: { view: 'south', scaleX: 1, dx: 0, dy: -1, cloakPiece: 2 }, insertMode: 'front' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 28, x: 3, y: -10, armsPreset: 'south-lift-mid', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 1 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 1, x: 0, y: -8, armsPreset: 'south-ready', insertMode: 'between-south-arms' },
];

const ATK3_NORTH_FRAMES: readonly SpearKeyframeSpec[] = [
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 0, x: 3, y: -16, scaleX: -1, armsPreset: 'north-ready', insertMode: 'back' },
  { sourcePoseId: 'pose-4069-north-ticks-0', sourceFrame: 0, piece: 8, x: 9, y: -12, armsPreset: 'north-thrust-coil', headPose: { view: 'north', scaleX: 1, dx: -1, dy: 2, torsoDy: 1, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4069-north-ticks-0', sourceFrame: 0, piece: 28, x: 2, y: -24, armsPreset: 'north-lift-mid', headPose: { view: 'north', scaleX: 1, dx: -1, dy: -1, cloakPiece: 10 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4069-north-ticks-0', sourceFrame: 0, piece: 17, x: 1, y: -28, armsPreset: 'north-lift-high', headPose: { view: 'north', scaleX: 1, dx: -1, dy: -2, torsoDy: -1, cloakPiece: 11 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4069-north-ticks-0', sourceFrame: 0, piece: 17, x: 1, y: -31, armsPreset: 'north-lift-high', headPose: { view: 'north', scaleX: 1, dx: -1, dy: -3, torsoDy: -1, cloakPiece: 11 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4069-north-ticks-0', sourceFrame: 0, piece: 17, x: 1, y: -28, armsPreset: 'north-lift-high', headPose: { view: 'north', scaleX: 1, dx: -1, dy: -2, cloakPiece: 10 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 8, x: 8, y: -17, armsPreset: 'north-thrust-extend', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -3, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 1, x: 3, y: -16, scaleX: -1, armsPreset: 'north-ready', insertMode: 'back' },
];

const SPIN_CARDINAL_S: SpearKeyframeSpec = {
  sourcePoseId: 'pose-4094-south-ticks-24', sourceFrame: 3, piece: 7, x: -1, y: -1, bodyDx: 0, armsPreset: 'south-sweep-center', headPose: { view: 'south-action', cloakPiece: 2 }, insertMode: 'between-south-arms',
};
const SPIN_CARDINAL_E: SpearKeyframeSpec = {
  sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, armsPreset: 'sweep-cut', legsPreset: 'bow', headPose: { view: 'west-action', dx: -2, dy: 1, torsoDx: -1, cloakPiece: 7 }, mirrorBaseFrame: true, piece: 10, x: 13, y: -10, scaleX: -1, bodyDx: -1, insertMode: 'between-west-arms',
};
const SPIN_CARDINAL_N: SpearKeyframeSpec = {
  sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 8, x: 6, y: -19, bodyDx: 0, armsPreset: 'north-thrust-extend', headPose: { dy: -1, cloakPiece: 11 }, insertMode: 'back',
};
const SPIN_CARDINAL_W: SpearKeyframeSpec = {
  sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, armsPreset: 'sweep-cut', legsPreset: 'bow', headPose: { view: 'west-action', dx: -2, dy: 1, torsoDx: -1, cloakPiece: 7 }, piece: 10, x: -13, y: -10, scaleX: 1, bodyDx: 1, insertMode: 'between-west-arms',
};

const SPIN_STORM_SOUTH_FRAMES: readonly SpearKeyframeSpec[] = [
  { sourcePoseId: 'pose-4094-south-ticks-24', sourceFrame: 0, piece: 0, x: -2, y: -9, armsPreset: 'south-ready', insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4094-south-ticks-24', sourceFrame: 2, piece: 9, x: -4, y: -5, armsPreset: 'south-sweep-left', insertMode: 'between-south-arms' },
  SPIN_CARDINAL_S, SPIN_CARDINAL_E, SPIN_CARDINAL_N, SPIN_CARDINAL_W,
  SPIN_CARDINAL_S, SPIN_CARDINAL_E, SPIN_CARDINAL_N, SPIN_CARDINAL_W,
  SPIN_CARDINAL_S, SPIN_CARDINAL_E, SPIN_CARDINAL_N, SPIN_CARDINAL_W,
  SPIN_CARDINAL_S,
  { sourcePoseId: 'pose-4073-south-ticks-0', sourceFrame: 10, piece: 9, x: 1, y: -6, scaleX: -1, bodyDx: -1, armsPreset: 'south-sweep-right', insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 0, x: 0, y: -8, armsPreset: 'south-ready', insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 1, piece: 1, x: 0, y: -8, armsPreset: 'south-ready', insertMode: 'between-south-arms' },
];

const SPIN_STORM_WEST_FRAMES: readonly SpearKeyframeSpec[] = [
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 18, x: 1, y: -7, armsPreset: 'west-ready', insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 10, x: -7, y: -10, bodyDx: 1, armsPreset: 'sweep-cut', legsPreset: 'bow', headPose: { view: 'west-action', dx: -2, dy: 1, torsoDx: -1, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  SPIN_CARDINAL_W, SPIN_CARDINAL_S, SPIN_CARDINAL_E, SPIN_CARDINAL_N,
  SPIN_CARDINAL_W, SPIN_CARDINAL_S, SPIN_CARDINAL_E, SPIN_CARDINAL_N,
  SPIN_CARDINAL_W, SPIN_CARDINAL_S, SPIN_CARDINAL_E, SPIN_CARDINAL_N,
  SPIN_CARDINAL_W,
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 9, x: -6, y: -8, armsPreset: 'sweep-low', legsPreset: 'planted', headPose: { view: 'south', dx: -1, dy: 2, torsoDx: -1, torsoDy: 1, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 2, x: -3, y: -10, headPose: { dx: 0, dy: 1, cloakPiece: 4 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 19, x: 1, y: -7, armsPreset: 'west-ready', insertMode: 'between-west-arms' },
];

const SPIN_STORM_NORTH_FRAMES: readonly SpearKeyframeSpec[] = [
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 0, x: 3, y: -16, scaleX: -1, armsPreset: 'north-ready', insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 1, piece: 11, x: 6, y: -19, scaleX: -1, armsPreset: 'north-sweep-right', insertMode: 'back' },
  SPIN_CARDINAL_N, SPIN_CARDINAL_W, SPIN_CARDINAL_S, SPIN_CARDINAL_E,
  SPIN_CARDINAL_N, SPIN_CARDINAL_W, SPIN_CARDINAL_S, SPIN_CARDINAL_E,
  SPIN_CARDINAL_N, SPIN_CARDINAL_W, SPIN_CARDINAL_S, SPIN_CARDINAL_E,
  SPIN_CARDINAL_N,
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 9, piece: 11, x: 5, y: -19, bodyDx: 3, scaleX: -1, armsPreset: 'north-sweep-right', insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 0, x: 3, y: -17, scaleX: -1, armsPreset: 'north-ready', insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 1, x: 3, y: -16, scaleX: -1, armsPreset: 'north-ready', insertMode: 'back' },
];

const DRAGON_PIERCE_WEST_FRAMES: readonly SpearKeyframeSpec[] = [
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 18, x: 1, y: -7, armsPreset: 'west-ready', insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 6, x: 2, y: -11, armsPreset: 'thrust-coil', headPose: { view: 'west', dx: 1, dy: -1, torsoDx: 1, cloakPiece: 6 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 6, x: 3, y: -11, armsPreset: 'thrust-coil', headPose: { view: 'west', dx: 2, dy: -2, torsoDx: 1, torsoDy: -1, cloakPiece: 6 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 6, x: 4, y: -11, armsPreset: 'thrust-coil', headPose: { view: 'west-action', dx: 2, dy: 0, torsoDx: 1, cloakPiece: 7 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 6, x: -13, y: -11, armsPreset: 'thrust-extend', legsPreset: 'bow', headPose: { view: 'west-action', dx: -3, dy: 1, torsoDx: -2, torsoDy: 1, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 6, x: -16, y: -11, armsPreset: 'thrust-extend', legsPreset: 'bow', headPose: { view: 'west-action', dx: -4, dy: 2, torsoDx: -2, torsoDy: 1, cloakPiece: 7 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 6, x: -15, y: -11, armsPreset: 'thrust-extend', legsPreset: 'bow', headPose: { view: 'west-action', dx: -4, dy: 3, torsoDx: -2, torsoDy: 1, cloakPiece: 7 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 6, x: -11, y: -11, armsPreset: 'thrust-extend', legsPreset: 'bow', headPose: { view: 'west-action', dx: -3, dy: 2, torsoDx: -1, torsoDy: 1, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 6, x: -6, y: -11, armsPreset: 'flurry-mid', legsPreset: 'bow', headPose: { view: 'west-action', dx: -2, dy: 1, torsoDx: -1, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 2, x: -2, y: -10, armsPreset: 'thrust-coil', headPose: { view: 'west', dx: 0, dy: 0, cloakPiece: 4 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 2, x: -3, y: -10, headPose: { view: 'west', dx: 0, dy: 0 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 19, x: 1, y: -7, armsPreset: 'west-ready', insertMode: 'between-west-arms' },
];

const DRAGON_PIERCE_SOUTH_FRAMES: readonly SpearKeyframeSpec[] = [
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 0, x: 0, y: -8, armsPreset: 'south-ready', insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4061-south-ticks-0', sourceFrame: 0, piece: 7, x: -5, y: -6, armsPreset: 'south-thrust-coil', headPose: { view: 'south', scaleX: 1, dx: 1, dy: -1, cloakPiece: 1 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4061-south-ticks-0', sourceFrame: 1, piece: 7, x: -5, y: -7, armsPreset: 'south-thrust-coil', headPose: { view: 'south', scaleX: 1, dx: 0, dy: -2, cloakPiece: 1 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4061-south-ticks-0', sourceFrame: 1, piece: 7, x: -5, y: -8, armsPreset: 'south-thrust-coil', headPose: { view: 'south', scaleX: 1, dx: 0, dy: -2, cloakPiece: 3 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4061-south-ticks-0', sourceFrame: 2, piece: 7, x: -3, y: 4, armsPreset: 'south-thrust-extend', headPose: { view: 'south-action', scaleX: 1, dx: -2, dy: -1, torsoDx: -1, cloakPiece: 2 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4061-south-ticks-0', sourceFrame: 2, piece: 7, x: -3, y: 8, armsPreset: 'south-thrust-extend', headPose: { view: 'south-action', scaleX: 1, dx: -2, dy: 0, torsoDx: -1, cloakPiece: 3 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4061-south-ticks-0', sourceFrame: 2, piece: 7, x: -3, y: 7, armsPreset: 'south-thrust-extend', headPose: { view: 'south-action', scaleX: 1, dx: -2, dy: -1, torsoDx: -1, cloakPiece: 2 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4061-south-ticks-0', sourceFrame: 3, piece: 7, x: -3, y: 2, armsPreset: 'south-thrust-extend', headPose: { view: 'south-action', scaleX: 1, dx: -2, dy: -1, torsoDx: -1, cloakPiece: 2 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4061-south-ticks-0', sourceFrame: 3, piece: 7, x: -4, y: 0, armsPreset: 'south-thrust-extend', headPose: { view: 'south', scaleX: 1, dx: -2, dy: -2, torsoDx: -1, cloakPiece: 1 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4061-south-ticks-0', sourceFrame: 4, piece: 0, x: -1, y: -7, armsPreset: 'south-ready', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 0 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 0, x: 0, y: -8, armsPreset: 'south-ready', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 1 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 1, x: 0, y: -8, armsPreset: 'south-ready', insertMode: 'between-south-arms' },
];

const DRAGON_PIERCE_NORTH_FRAMES: readonly SpearKeyframeSpec[] = [
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 0, x: 3, y: -16, scaleX: -1, armsPreset: 'north-ready', insertMode: 'back' },
  { sourcePoseId: 'pose-4063-north-ticks-0', sourceFrame: 0, piece: 8, x: 10, y: -15, armsPreset: 'north-thrust-coil', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -1, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4063-north-ticks-0', sourceFrame: 0, piece: 8, x: 11, y: -14, armsPreset: 'north-thrust-coil', headPose: { view: 'north', scaleX: 1, dx: 0, dy: 0, torsoDy: 1, cloakPiece: 10 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4063-north-ticks-0', sourceFrame: 0, piece: 8, x: 11, y: -13, armsPreset: 'north-thrust-coil', headPose: { view: 'north', scaleX: 1, dx: 0, dy: 1, torsoDy: 1, cloakPiece: 11 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 8, x: 6, y: -21, armsPreset: 'north-thrust-extend', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -4, torsoDy: -1, cloakPiece: 11 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 8, x: 6, y: -23, armsPreset: 'north-thrust-extend', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -5, torsoDy: -2, cloakPiece: 10 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 8, x: 6, y: -22, armsPreset: 'north-thrust-extend', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -5, torsoDy: -2, cloakPiece: 11 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 8, x: 8, y: -18, armsPreset: 'north-thrust-extend', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -4, torsoDy: -1, cloakPiece: 10 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4063-north-ticks-0', sourceFrame: 0, piece: 8, x: 10, y: -15, armsPreset: 'north-thrust-coil', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -3, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4063-north-ticks-0', sourceFrame: 0, piece: 8, x: 10, y: -14, armsPreset: 'north-thrust-coil', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -3, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 0, x: 3, y: -17, scaleX: -1, armsPreset: 'north-ready', headPose: { view: 'north', scaleX: 1, dx: 0, dy: 0, cloakPiece: 8 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 1, x: 3, y: -16, scaleX: -1, armsPreset: 'north-ready', insertMode: 'back' },
];

const DRAGON_SLAM_WEST_FRAMES: readonly SpearKeyframeSpec[] = [
  { sourcePoseId: 'pose-4077-west-ticks-0', sourceFrame: 0, piece: 12, x: 1, y: -23, headPose: { view: 'west', dx: 1, dy: 1 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4077-west-ticks-0', sourceFrame: 1, piece: 12, x: 2, y: -26, headPose: { view: 'west', dx: 1, dy: -1 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4077-west-ticks-0', sourceFrame: 2, piece: 12, x: 3, y: -27, headPose: { view: 'west', dx: 1, dy: -2 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 11, x: -4, y: -13, armsPreset: 'sweep-raise', legsPreset: 'planted', headPose: { view: 'west-action', dx: -3, dy: 0, torsoDx: -1, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 13, x: -7, y: -4, armsPreset: 'slam-low', legsPreset: 'planted', headPose: { view: 'west-action', dx: -4, dy: 3, torsoDx: -2, torsoDy: 1, cloakPiece: 7 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 13, x: -7, y: -3, armsPreset: 'slam-low', legsPreset: 'planted', headPose: { view: 'west-action', dx: -4, dy: 4, torsoDx: -2, torsoDy: 2, cloakPiece: 6 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 13, x: -6, y: -4, armsPreset: 'slam-low', legsPreset: 'planted', headPose: { view: 'west-action', dx: -3, dy: 3, torsoDx: -2, torsoDy: 1, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 9, x: -6, y: -7, armsPreset: 'sweep-low', legsPreset: 'planted', headPose: { view: 'west-action', dx: -2, dy: 2, torsoDx: -1, torsoDy: 1, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 2, x: -5, y: -9, armsPreset: 'thrust-coil', headPose: { view: 'west', dx: -1, dy: 1, torsoDx: -1, cloakPiece: 4 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 2, x: -3, y: -10, headPose: { view: 'west', dx: 0, dy: 0 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 19, x: 1, y: -7, armsPreset: 'west-ready', insertMode: 'between-west-arms' },
];

const DRAGON_SLAM_SOUTH_FRAMES: readonly SpearKeyframeSpec[] = [
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 12, x: 0, y: -26, armsPreset: 'south-slam-overhead', headPose: { view: 'south', scaleX: 1, dx: 0, dy: -1, cloakPiece: 1 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 12, x: 0, y: -28, armsPreset: 'south-slam-overhead', headPose: { view: 'south', scaleX: 1, dx: 0, dy: -2, torsoDy: -1, cloakPiece: 2 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 12, x: 0, y: -29, armsPreset: 'south-slam-overhead', headPose: { view: 'south', scaleX: 1, dx: 0, dy: -3, torsoDy: -1, cloakPiece: 3 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 7, x: -1, y: -8, armsPreset: 'south-slam-down', headPose: { view: 'south-action', scaleX: 1, dx: 0, dy: 1, torsoDy: 1, cloakPiece: 2 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 7, x: -1, y: 5, armsPreset: 'south-slam-down', headPose: { view: 'south-action', scaleX: 1, dx: 0, dy: 4, torsoDy: 3, cloakPiece: 3 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 7, x: -1, y: 6, armsPreset: 'south-slam-down', headPose: { view: 'south-action', scaleX: 1, dx: 0, dy: 5, torsoDy: 3, cloakPiece: 3 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 7, x: -1, y: 4, armsPreset: 'south-slam-down', headPose: { view: 'south-action', scaleX: 1, dx: 0, dy: 4, torsoDy: 2, cloakPiece: 2 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 9, x: -3, y: -5, armsPreset: 'south-sweep-left', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 2, torsoDy: 1, cloakPiece: 1 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 0, x: -1, y: -7, armsPreset: 'south-ready', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 1, cloakPiece: 0 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 0, x: 0, y: -8, armsPreset: 'south-ready', insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 1, x: 0, y: -8, armsPreset: 'south-ready', insertMode: 'between-south-arms' },
];

const DRAGON_SLAM_NORTH_FRAMES: readonly SpearKeyframeSpec[] = [
  { sourcePoseId: 'pose-4069-north-ticks-0', sourceFrame: 0, piece: 12, x: 0, y: -25, scaleX: -1, armsPreset: 'north-slam-overhead', headPose: { view: 'north', scaleX: 1, dx: -1, dy: 0, cloakPiece: 8 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4069-north-ticks-0', sourceFrame: 0, piece: 12, x: 0, y: -27, scaleX: -1, armsPreset: 'north-slam-overhead', headPose: { view: 'north', scaleX: 1, dx: -1, dy: 1, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4069-north-ticks-0', sourceFrame: 0, piece: 12, x: 0, y: -28, scaleX: -1, armsPreset: 'north-slam-overhead', headPose: { view: 'north', scaleX: 1, dx: -1, dy: 2, torsoDy: 1, cloakPiece: 10 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 8, x: 6, y: -24, armsPreset: 'north-slam-down', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -3, torsoDy: -1, cloakPiece: 10 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 8, x: 6, y: -21, armsPreset: 'north-slam-down', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -5, torsoDy: -1, cloakPiece: 11 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 8, x: 6, y: -20, armsPreset: 'north-slam-down', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -5, torsoDy: -1, cloakPiece: 10 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 8, x: 6, y: -20, armsPreset: 'north-slam-down', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -4, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 11, x: 4, y: -18, scaleX: -1, armsPreset: 'north-sweep-right', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -3, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4063-north-ticks-0', sourceFrame: 0, piece: 8, x: 11, y: -13, armsPreset: 'north-thrust-coil', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -3, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 0, x: 3, y: -17, scaleX: -1, armsPreset: 'north-ready', headPose: { view: 'north', scaleX: 1, dx: 0, dy: 0, cloakPiece: 8 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 1, x: 3, y: -16, scaleX: -1, armsPreset: 'north-ready', insertMode: 'back' },
];


const WHIRL_SWEEP_SOUTH_FRAMES: readonly SpearKeyframeSpec[] = [
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 15, x: 0, y: -11, scaleX: 1, scaleY: 1, armsPreset: 'south-whirl-center', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 1 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 29, x: 0, y: -11, scaleX: 1, scaleY: 1, armsPreset: 'south-whirl-center', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 2 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 14, x: 0, y: -11, scaleX: 1, scaleY: 1, armsPreset: 'south-whirl-center', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 3 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 29, x: 0, y: -11, scaleX: -1, scaleY: 1, armsPreset: 'south-whirl-center', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 1 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 14, x: 0, y: -11, scaleX: -1, scaleY: 1, armsPreset: 'south-whirl-center', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 2 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 15, x: 0, y: -11, scaleX: -1, scaleY: 1, armsPreset: 'south-whirl-center', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 3 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 17, x: 3, y: -15, scaleX: 1, armsPreset: 'south-lift-mid', headPose: { view: 'south', scaleX: 1, dx: 0, dy: -1, cloakPiece: 2 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 17, x: -3, y: -16, scaleX: -1, armsPreset: 'south-ready', headPose: { view: 'south', scaleX: 1, dx: 0, dy: -2, torsoDy: -1, cloakPiece: 1 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 11, x: -7, y: -11, armsPreset: 'south-sweep-left', headPose: { view: 'south', scaleX: 1, dx: 0, dy: -2, torsoDy: -1, cloakPiece: 1 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 9, x: -7, y: -5, armsPreset: 'south-sweep-left', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 2 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 7, x: -1, y: 1, armsPreset: 'south-sweep-center', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 1, torsoDy: 1, cloakPiece: 3 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 9, x: 5, y: -5, scaleX: -1, armsPreset: 'south-sweep-right', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 1, torsoDy: 1, cloakPiece: 3 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 10, x: 6, y: -7, scaleX: -1, armsPreset: 'south-sweep-right', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 1, cloakPiece: 2 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 2, x: 4, y: -8, scaleX: -1, armsPreset: 'south-sweep-right', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 1 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 0, x: 2, y: -8, scaleX: -1, armsPreset: 'south-sweep-right', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 0 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 11, x: 2, y: -10, scaleX: -1, armsPreset: 'south-sweep-right', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 0 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 0, x: 0, y: -8, armsPreset: 'south-ready', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 0 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 1, x: 0, y: -8, armsPreset: 'south-ready', insertMode: 'between-south-arms' },
];

const WHIRL_SWEEP_WEST_FRAMES: readonly SpearKeyframeSpec[] = [
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 15, x: 0, y: -11, scaleX: 1, scaleY: 1, armsPreset: 'whirl-center', legsPreset: 'planted', headPose: { view: 'west', dx: 0, dy: 0, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 29, x: 0, y: -11, scaleX: 1, scaleY: 1, armsPreset: 'whirl-center', legsPreset: 'planted', headPose: { view: 'west', dx: 0, dy: 0, cloakPiece: 7 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 14, x: 0, y: -11, scaleX: 1, scaleY: 1, armsPreset: 'whirl-center', legsPreset: 'planted', headPose: { view: 'west', dx: 0, dy: 0, cloakPiece: 6 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 29, x: 0, y: -11, scaleX: -1, scaleY: 1, armsPreset: 'whirl-center', legsPreset: 'planted', headPose: { view: 'west', dx: 0, dy: 0, cloakPiece: 6 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 14, x: 0, y: -11, scaleX: -1, scaleY: 1, armsPreset: 'whirl-center', legsPreset: 'planted', headPose: { view: 'west', dx: 0, dy: 0, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 15, x: 0, y: -11, scaleX: -1, scaleY: 1, armsPreset: 'whirl-center', legsPreset: 'planted', headPose: { view: 'west', dx: 0, dy: 0, cloakPiece: 7 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 11, x: 4, y: -13, scaleX: -1, armsPreset: 'sweep-windup', legsPreset: 'planted', headPose: { view: 'west', dx: 1, dy: -1, torsoDx: 1, cloakPiece: 6 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 4, x: 4, y: -14, scaleX: -1, armsPreset: 'sweep-windup', legsPreset: 'ready', headPose: { view: 'west', dx: 2, dy: -2, torsoDx: 1, torsoDy: -1, cloakPiece: 6 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 4, x: 4, y: -14, scaleX: 1, armsPreset: 'sweep-windup', legsPreset: 'ready', headPose: { view: 'west', dx: 2, dy: -2, torsoDx: 1, torsoDy: -1, cloakPiece: 6 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 11, x: -6, y: -12, armsPreset: 'sweep-raise', legsPreset: 'bow', headPose: { view: 'west-action', dx: -2, dy: 0, torsoDx: -1, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 10, x: -14, y: -11, armsPreset: 'sweep-cut', legsPreset: 'bow', headPose: { view: 'west-action', dx: -4, dy: 2, torsoDx: -2, torsoDy: 1, cloakPiece: 7 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 9, x: -12, y: -5, armsPreset: 'sweep-low', legsPreset: 'planted', headPose: { view: 'west-action', dx: -3, dy: 2, torsoDx: -2, torsoDy: 1, cloakPiece: 7 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 16, x: -4, y: -5, armsPreset: 'sweep-follow', legsPreset: 'planted', headPose: { view: 'west-action', dx: -2, dy: 1, torsoDx: -1, torsoDy: 1, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 16, x: -3, y: -4, armsPreset: 'sweep-follow', legsPreset: 'planted', headPose: { view: 'west', dx: -1, dy: 1, cloakPiece: 4 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 9, x: -8, y: -6, armsPreset: 'sweep-low', legsPreset: 'planted', headPose: { view: 'west', dx: 0, dy: 0, cloakPiece: 4 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 2, x: -5, y: -9, armsPreset: 'flurry-mid', headPose: { view: 'west', dx: 0, dy: 0 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 18, x: 1, y: -7, armsPreset: 'west-ready', insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 19, x: 1, y: -7, armsPreset: 'west-ready', insertMode: 'between-west-arms' },
];

const WHIRL_SWEEP_NORTH_FRAMES: readonly SpearKeyframeSpec[] = [
  { sourcePoseId: 'pose-4069-north-ticks-0', sourceFrame: 0, piece: 15, x: 0, y: -12, scaleX: 1, scaleY: 1, armsPreset: 'north-whirl-center', headPose: { view: 'north', scaleX: 1, dx: -1, dy: -1, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 29, x: 0, y: -12, scaleX: 1, scaleY: 1, armsPreset: 'north-whirl-center', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -3, cloakPiece: 10 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 14, x: 0, y: -12, scaleX: 1, scaleY: 1, armsPreset: 'north-whirl-center', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -3, cloakPiece: 11 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 29, x: 0, y: -12, scaleX: -1, scaleY: 1, armsPreset: 'north-whirl-center', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -3, cloakPiece: 10 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 14, x: 0, y: -12, scaleX: -1, scaleY: 1, armsPreset: 'north-whirl-center', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -3, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4069-north-ticks-0', sourceFrame: 0, piece: 15, x: 0, y: -12, scaleX: -1, scaleY: 1, armsPreset: 'north-whirl-center', headPose: { view: 'north', scaleX: 1, dx: -1, dy: -1, cloakPiece: 11 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4069-north-ticks-0', sourceFrame: 0, piece: 2, x: 6, y: -18, scaleX: -1, armsPreset: 'north-ready', headPose: { view: 'north', scaleX: 1, dx: -1, dy: 0, cloakPiece: 8 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4069-north-ticks-0', sourceFrame: 0, piece: 10, x: 8, y: -21, scaleX: -1, armsPreset: 'north-sweep-right', headPose: { view: 'north', scaleX: 1, dx: -1, dy: 1, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4069-north-ticks-0', sourceFrame: 0, piece: 10, x: 10, y: -21, scaleX: -1, armsPreset: 'north-sweep-right', headPose: { view: 'north', scaleX: 1, dx: -1, dy: 2, torsoDy: 1, cloakPiece: 10 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 11, x: 6, y: -20, scaleX: -1, armsPreset: 'north-sweep-right', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -3, cloakPiece: 10 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 8, x: 6, y: -21, armsPreset: 'north-thrust-extend', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -5, torsoDy: -1, cloakPiece: 11 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 11, x: -6, y: -20, armsPreset: 'north-sweep-left', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -4, torsoDy: -1, cloakPiece: 11 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 10, x: -10, y: -21, armsPreset: 'north-sweep-left', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -4, cloakPiece: 10 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 0, x: -8, y: -18, armsPreset: 'north-sweep-left', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -3, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 11, x: -5, y: -18, armsPreset: 'north-sweep-left', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -3, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 11, x: 6, y: -19, scaleX: -1, armsPreset: 'north-sweep-right', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -3, cloakPiece: 8 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 0, x: 3, y: -17, scaleX: -1, armsPreset: 'north-ready', headPose: { view: 'north', scaleX: 1, dx: 0, dy: 0, cloakPiece: 8 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 1, x: 3, y: -16, scaleX: -1, armsPreset: 'north-ready', insertMode: 'back' },
];

const FLURRY_WEST_FRAMES: readonly SpearKeyframeSpec[] = [
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 18, x: 1, y: -7, armsPreset: 'west-ready', insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 6, x: -8, y: -11, armsPreset: 'flurry-mid', legsPreset: 'bow', headPose: { view: 'west-action', dx: -2, dy: 1, torsoDx: -1, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 6, x: -12, y: -11, armsPreset: 'flurry-mid', legsPreset: 'bow', headPose: { view: 'west-action', dx: -2, dy: 1, torsoDx: -1, cloakPiece: 7 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 6, x: -7, y: -11, armsPreset: 'flurry-mid', legsPreset: 'bow', headPose: { view: 'west-action', dx: -2, dy: 1, torsoDx: -1, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 6, x: -11, y: -11, armsPreset: 'flurry-mid', legsPreset: 'bow', headPose: { view: 'west-action', dx: -2, dy: 1, torsoDx: -1, cloakPiece: 6 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 6, x: -8, y: -11, armsPreset: 'flurry-mid', legsPreset: 'bow', headPose: { view: 'west-action', dx: -2, dy: 1, torsoDx: -1, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 6, x: -12, y: -11, armsPreset: 'flurry-mid', legsPreset: 'bow', headPose: { view: 'west-action', dx: -2, dy: 1, torsoDx: -1, cloakPiece: 7 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 6, x: -7, y: -11, armsPreset: 'flurry-mid', legsPreset: 'bow', headPose: { view: 'west-action', dx: -2, dy: 1, torsoDx: -1, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 6, x: -9, y: -11, armsPreset: 'flurry-mid', legsPreset: 'bow', headPose: { view: 'west-action', dx: -2, dy: 1, torsoDx: -1, cloakPiece: 6 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 6, x: 2, y: -11, armsPreset: 'thrust-coil', headPose: { view: 'west', dx: 1, dy: -1, torsoDx: 1, cloakPiece: 6 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 6, x: 4, y: -11, armsPreset: 'thrust-coil', headPose: { view: 'west', dx: 2, dy: -2, torsoDx: 1, torsoDy: -1, cloakPiece: 6 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 6, x: -14, y: -11, armsPreset: 'thrust-extend', legsPreset: 'bow', headPose: { view: 'west-action', dx: -3, dy: 1, torsoDx: -2, torsoDy: 1, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 6, x: -16, y: -11, armsPreset: 'thrust-extend', legsPreset: 'bow', headPose: { view: 'west-action', dx: -4, dy: 2, torsoDx: -2, torsoDy: 1, cloakPiece: 7 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 6, x: -15, y: -11, armsPreset: 'thrust-extend', legsPreset: 'bow', headPose: { view: 'west-action', dx: -4, dy: 2, torsoDx: -2, torsoDy: 1, cloakPiece: 7 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 6, x: -7, y: -11, armsPreset: 'flurry-mid', legsPreset: 'bow', headPose: { view: 'west-action', dx: -2, dy: 1, torsoDx: -1, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 2, x: -2, y: -10, armsPreset: 'thrust-coil', headPose: { dx: 0, dy: 0, cloakPiece: 4 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 19, x: 1, y: -7, armsPreset: 'west-ready', insertMode: 'between-west-arms' },
];

const FLURRY_SOUTH_FRAMES: readonly SpearKeyframeSpec[] = [
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 0, x: 0, y: -8, armsPreset: 'south-ready', insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 7, x: -3, y: 1, armsPreset: 'south-thrust-extend', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 1, torsoDy: 1, cloakPiece: 1 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 7, x: -3, y: 5, armsPreset: 'south-thrust-extend', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 1, torsoDy: 1, cloakPiece: 2 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 7, x: -3, y: 0, armsPreset: 'south-thrust-extend', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 1, torsoDy: 1, cloakPiece: 3 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 7, x: -3, y: 5, armsPreset: 'south-thrust-extend', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 1, torsoDy: 1, cloakPiece: 2 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 7, x: -3, y: 1, armsPreset: 'south-thrust-extend', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 1, torsoDy: 1, cloakPiece: 1 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 7, x: -3, y: 5, armsPreset: 'south-thrust-extend', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 1, torsoDy: 1, cloakPiece: 3 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 7, x: -3, y: 1, armsPreset: 'south-thrust-extend', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 1, torsoDy: 1, cloakPiece: 2 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 7, x: -3, y: 3, armsPreset: 'south-thrust-extend', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 1, torsoDy: 1, cloakPiece: 1 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 7, x: -5, y: -7, armsPreset: 'south-thrust-coil', headPose: { view: 'south', scaleX: 1, dx: 0, dy: -1, torsoDy: 0, cloakPiece: 1 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 7, x: -5, y: -8, armsPreset: 'south-thrust-coil', headPose: { view: 'south', scaleX: 1, dx: 0, dy: -2, torsoDy: -1, cloakPiece: 3 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 7, x: -3, y: 5, armsPreset: 'south-thrust-extend', headPose: { view: 'south-action', scaleX: 1, dx: 0, dy: 3, torsoDy: 2, cloakPiece: 2 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 7, x: -3, y: 7, armsPreset: 'south-thrust-extend', headPose: { view: 'south-action', scaleX: 1, dx: 0, dy: 4, torsoDy: 3, cloakPiece: 3 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 7, x: -3, y: 6, armsPreset: 'south-thrust-extend', headPose: { view: 'south-action', scaleX: 1, dx: 0, dy: 3, torsoDy: 2, cloakPiece: 2 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 7, x: -3, y: 2, armsPreset: 'south-thrust-extend', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 2, torsoDy: 1, cloakPiece: 1 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 0, x: -1, y: -7, armsPreset: 'south-ready', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 1, cloakPiece: 0 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 1, x: 0, y: -8, armsPreset: 'south-ready', insertMode: 'between-south-arms' },
];

const FLURRY_NORTH_FRAMES: readonly SpearKeyframeSpec[] = [
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 0, x: 3, y: -16, scaleX: -1, armsPreset: 'north-ready', insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 8, x: 6, y: -19, armsPreset: 'north-thrust-extend', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -3, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 8, x: 6, y: -22, armsPreset: 'north-thrust-extend', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -3, cloakPiece: 11 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 8, x: 6, y: -18, armsPreset: 'north-thrust-extend', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -3, cloakPiece: 10 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 8, x: 6, y: -22, armsPreset: 'north-thrust-extend', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -3, cloakPiece: 11 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 8, x: 6, y: -19, armsPreset: 'north-thrust-extend', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -3, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 8, x: 6, y: -23, armsPreset: 'north-thrust-extend', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -3, cloakPiece: 11 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 8, x: 6, y: -19, armsPreset: 'north-thrust-extend', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -3, cloakPiece: 10 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 8, x: 6, y: -20, armsPreset: 'north-thrust-extend', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -3, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4063-north-ticks-0', sourceFrame: 0, piece: 8, x: 10, y: -15, armsPreset: 'north-thrust-coil', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -1, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4063-north-ticks-0', sourceFrame: 0, piece: 8, x: 11, y: -14, armsPreset: 'north-thrust-coil', headPose: { view: 'north', scaleX: 1, dx: 0, dy: 0, torsoDy: 1, cloakPiece: 10 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 8, x: 6, y: -21, armsPreset: 'north-thrust-extend', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -4, torsoDy: -1, cloakPiece: 11 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 8, x: 6, y: -23, armsPreset: 'north-thrust-extend', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -5, torsoDy: -2, cloakPiece: 10 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 8, x: 6, y: -22, armsPreset: 'north-thrust-extend', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -4, torsoDy: -1, cloakPiece: 11 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4075-north-ticks-0', sourceFrame: 4, piece: 8, x: 8, y: -18, armsPreset: 'north-thrust-extend', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -3, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4063-north-ticks-0', sourceFrame: 0, piece: 8, x: 10, y: -15, armsPreset: 'north-thrust-coil', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -2, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 1, x: 3, y: -16, scaleX: -1, armsPreset: 'north-ready', insertMode: 'back' },
];

const SOVEREIGN_WEST_FRAMES: readonly SpearKeyframeSpec[] = [
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 19, x: 1, y: -7, armsPreset: 'west-ready', legsPreset: 'planted', headPose: { view: 'west', dx: 0, dy: 0, cloakPiece: 4 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 4, x: -6, y: -11, armsPreset: 'buff-upright', legsPreset: 'planted', headPose: { view: 'west', dx: 0, dy: 0, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 4, x: -6, y: -11, armsPreset: 'buff-upright', legsPreset: 'planted', headPose: { view: 'west', dx: 0, dy: 0, cloakPiece: 6 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 5, x: -6, y: -11, armsPreset: 'buff-upright', legsPreset: 'planted', headPose: { view: 'west', dx: 0, dy: 0, cloakPiece: 7 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 5, x: -6, y: -11, armsPreset: 'buff-upright', legsPreset: 'planted', headPose: { view: 'west', dx: 0, dy: 0, cloakPiece: 6 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 4, x: -6, y: -11, armsPreset: 'buff-upright', legsPreset: 'planted', headPose: { view: 'west', dx: 0, dy: 0, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 5, x: -6, y: -11, armsPreset: 'buff-upright', legsPreset: 'planted', headPose: { view: 'west', dx: 0, dy: 0, cloakPiece: 7 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 5, x: -6, y: -11, armsPreset: 'buff-upright', legsPreset: 'planted', headPose: { view: 'west', dx: 0, dy: 0, cloakPiece: 6 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 4, x: -6, y: -11, armsPreset: 'buff-upright', legsPreset: 'planted', headPose: { view: 'west', dx: 0, dy: 0, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 5, x: -6, y: -11, armsPreset: 'buff-upright', legsPreset: 'planted', headPose: { view: 'west', dx: 0, dy: 0, cloakPiece: 7 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 4, x: -6, y: -11, armsPreset: 'buff-upright', legsPreset: 'planted', headPose: { view: 'west', dx: 0, dy: 0, cloakPiece: 6 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 4, x: -6, y: -12, armsPreset: 'buff-upright', legsPreset: 'planted', headPose: { view: 'west', dx: 0, dy: 0, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 4, x: -6, y: -13, armsPreset: 'buff-upright', legsPreset: 'planted', headPose: { view: 'west', dx: 1, dy: -1, torsoDy: -1, cloakPiece: 6 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 4, x: -6, y: -14, armsPreset: 'buff-upright', legsPreset: 'planted', headPose: { view: 'west', dx: 1, dy: -2, torsoDy: -2, cloakPiece: 7 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 4, x: -6, y: -14, armsPreset: 'buff-upright', legsPreset: 'planted', headPose: { view: 'west', dx: 1, dy: -2, torsoDy: -2, cloakPiece: 7 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 4, x: -6, y: -14, armsPreset: 'buff-upright', legsPreset: 'planted', headPose: { view: 'west', dx: 1, dy: -2, torsoDy: -2, cloakPiece: 7 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 4, x: -6, y: -9, armsPreset: 'buff-upright', legsPreset: 'bow', headPose: { view: 'west-action', dx: -1, dy: 2, torsoDy: 1, cloakPiece: 7 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 5, x: -6, y: -8, armsPreset: 'buff-upright', legsPreset: 'bow', headPose: { view: 'west-action', dx: -2, dy: 3, torsoDy: 2, cloakPiece: 6 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 4, x: -6, y: -8, armsPreset: 'buff-upright', legsPreset: 'bow', headPose: { view: 'west-action', dx: -2, dy: 3, torsoDy: 2, cloakPiece: 7 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 5, x: -6, y: -8, armsPreset: 'buff-upright', legsPreset: 'bow', headPose: { view: 'west-action', dx: -2, dy: 3, torsoDy: 2, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 4, x: -6, y: -8, armsPreset: 'buff-upright', legsPreset: 'bow', headPose: { view: 'west-action', dx: -2, dy: 3, torsoDy: 2, cloakPiece: 7 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 5, x: -6, y: -8, armsPreset: 'buff-upright', legsPreset: 'bow', headPose: { view: 'west-action', dx: -2, dy: 3, torsoDy: 2, cloakPiece: 6 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 4, x: -6, y: -9, armsPreset: 'buff-upright', legsPreset: 'bow', headPose: { view: 'west-action', dx: -1, dy: 2, torsoDy: 1, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 4, x: -6, y: -9, armsPreset: 'buff-upright', legsPreset: 'planted', headPose: { view: 'west', dx: -1, dy: 2, torsoDy: 1, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 4, x: -6, y: -10, armsPreset: 'buff-upright', legsPreset: 'planted', headPose: { view: 'west', dx: 0, dy: 1, cloakPiece: 4 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 4, x: -6, y: -10, armsPreset: 'buff-upright', legsPreset: 'planted', headPose: { view: 'west', dx: 0, dy: 0, cloakPiece: 4 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 18, x: 1, y: -7, armsPreset: 'west-ready', legsPreset: 'planted', headPose: { view: 'west', dx: 0, dy: 0, cloakPiece: 4 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 19, x: 1, y: -7, armsPreset: 'west-ready', legsPreset: 'planted', insertMode: 'between-west-arms' },
];

const SOVEREIGN_SOUTH_FRAMES: readonly SpearKeyframeSpec[] = [
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 0, x: 0, y: -8, armsPreset: 'south-ready', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 0 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 4, x: -5, y: -11, armsPreset: 'south-buff-upright', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 1 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 4, x: -5, y: -11, armsPreset: 'south-buff-upright', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 2 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 5, x: -5, y: -11, armsPreset: 'south-buff-upright', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 3 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 5, x: -5, y: -11, armsPreset: 'south-buff-upright', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 2 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 4, x: -5, y: -11, armsPreset: 'south-buff-upright', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 1 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 5, x: -5, y: -11, armsPreset: 'south-buff-upright', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 3 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 5, x: -5, y: -11, armsPreset: 'south-buff-upright', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 2 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 4, x: -5, y: -11, armsPreset: 'south-buff-upright', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 1 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 5, x: -5, y: -11, armsPreset: 'south-buff-upright', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 3 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 4, x: -5, y: -11, armsPreset: 'south-buff-upright', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 2 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 4, x: -5, y: -12, armsPreset: 'south-buff-upright', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 1 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 4, x: -5, y: -13, armsPreset: 'south-buff-upright', headPose: { view: 'south', scaleX: 1, dx: 0, dy: -1, torsoDy: -1, cloakPiece: 2 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 4, x: -5, y: -14, armsPreset: 'south-buff-upright', headPose: { view: 'south', scaleX: 1, dx: 0, dy: -2, torsoDy: -2, cloakPiece: 3 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 4, x: -5, y: -14, armsPreset: 'south-buff-upright', headPose: { view: 'south', scaleX: 1, dx: 0, dy: -2, torsoDy: -2, cloakPiece: 3 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 4, x: -5, y: -14, armsPreset: 'south-buff-upright', headPose: { view: 'south', scaleX: 1, dx: 0, dy: -2, torsoDy: -2, cloakPiece: 3 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 4, x: -5, y: -9, armsPreset: 'south-buff-upright', headPose: { view: 'south-action', scaleX: 1, dx: 0, dy: 2, torsoDy: 1, cloakPiece: 3 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 5, x: -5, y: -8, armsPreset: 'south-buff-upright', headPose: { view: 'south-action', scaleX: 1, dx: 0, dy: 3, torsoDy: 2, cloakPiece: 2 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 4, x: -5, y: -8, armsPreset: 'south-buff-upright', headPose: { view: 'south-action', scaleX: 1, dx: 0, dy: 3, torsoDy: 2, cloakPiece: 3 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 5, x: -5, y: -8, armsPreset: 'south-buff-upright', headPose: { view: 'south-action', scaleX: 1, dx: 0, dy: 3, torsoDy: 2, cloakPiece: 1 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 4, x: -5, y: -8, armsPreset: 'south-buff-upright', headPose: { view: 'south-action', scaleX: 1, dx: 0, dy: 3, torsoDy: 2, cloakPiece: 3 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 5, x: -5, y: -8, armsPreset: 'south-buff-upright', headPose: { view: 'south-action', scaleX: 1, dx: 0, dy: 3, torsoDy: 2, cloakPiece: 2 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 4, x: -5, y: -9, armsPreset: 'south-buff-upright', headPose: { view: 'south-action', scaleX: 1, dx: 0, dy: 2, torsoDy: 1, cloakPiece: 2 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 4, x: -5, y: -9, armsPreset: 'south-buff-upright', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 2, torsoDy: 1, cloakPiece: 1 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 4, x: -5, y: -10, armsPreset: 'south-buff-upright', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 1, cloakPiece: 1 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 4, x: -5, y: -10, armsPreset: 'south-buff-upright', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 0 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 0, x: 0, y: -8, armsPreset: 'south-ready', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 0 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 1, x: 0, y: -8, armsPreset: 'south-ready', insertMode: 'between-south-arms' },
];

const SOVEREIGN_NORTH_FRAMES: readonly SpearKeyframeSpec[] = [
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 0, x: 3, y: -16, scaleX: -1, armsPreset: 'north-ready', headPose: { view: 'north', scaleX: 1, dx: 0, dy: 0, cloakPiece: 8 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 4, x: 8, y: -11, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: 0, dy: 0, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 4, x: 8, y: -11, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: 0, dy: 0, cloakPiece: 10 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 5, x: 8, y: -11, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: 0, dy: 0, cloakPiece: 11 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 5, x: 8, y: -11, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: 0, dy: 0, cloakPiece: 10 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 4, x: 8, y: -11, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: 0, dy: 0, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 5, x: 8, y: -11, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: 0, dy: 0, cloakPiece: 11 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 5, x: 8, y: -11, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: 0, dy: 0, cloakPiece: 10 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 4, x: 8, y: -11, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: 0, dy: 0, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 5, x: 8, y: -11, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: 0, dy: 0, cloakPiece: 11 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 4, x: 8, y: -11, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: 0, dy: 0, cloakPiece: 10 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 4, x: 8, y: -12, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: 0, dy: 0, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 4, x: 8, y: -13, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -1, torsoDy: -1, cloakPiece: 10 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 4, x: 8, y: -14, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -2, torsoDy: -2, cloakPiece: 11 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 4, x: 8, y: -14, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -2, torsoDy: -2, cloakPiece: 11 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 4, x: 8, y: -14, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: 0, dy: -2, torsoDy: -2, cloakPiece: 11 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 4, x: 8, y: -9, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: 0, dy: 2, torsoDy: 1, cloakPiece: 11 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 5, x: 8, y: -8, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: 0, dy: 3, torsoDy: 2, cloakPiece: 10 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 4, x: 8, y: -8, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: 0, dy: 3, torsoDy: 2, cloakPiece: 11 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 5, x: 8, y: -8, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: 0, dy: 3, torsoDy: 2, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 4, x: 8, y: -8, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: 0, dy: 3, torsoDy: 2, cloakPiece: 11 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 5, x: 8, y: -8, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: 0, dy: 3, torsoDy: 2, cloakPiece: 10 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 4, x: 8, y: -9, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: 0, dy: 2, torsoDy: 1, cloakPiece: 10 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 4, x: 8, y: -9, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: 0, dy: 1, torsoDy: 0, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 4, x: 8, y: -10, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: 0, dy: 1, cloakPiece: 8 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 4, x: 8, y: -10, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: 0, dy: 0, cloakPiece: 8 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 0, x: 3, y: -16, scaleX: -1, armsPreset: 'north-ready', headPose: { view: 'north', scaleX: 1, dx: 0, dy: 0, cloakPiece: 8 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 1, x: 3, y: -16, scaleX: -1, armsPreset: 'north-ready', insertMode: 'back' },
];

const BUFF_CAST_SOUTH_FRAMES: readonly SpearKeyframeSpec[] = [
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 4, x: -5, y: -12, armsPreset: 'south-buff-upright', headPose: { view: 'south', scaleX: 1, dx: 0, dy: -1, cloakPiece: 0 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 4, x: -5, y: -13, armsPreset: 'south-buff-upright', headPose: { view: 'south', scaleX: 1, dx: 0, dy: -2, torsoDy: -1, cloakPiece: 3 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 4, x: -5, y: -10, armsPreset: 'south-buff-upright', headPose: { view: 'south-action', scaleX: 1, dx: 0, dy: 1, torsoDy: 1, cloakPiece: 2 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 5, x: -5, y: -10, armsPreset: 'south-buff-upright', headPose: { view: 'south-action', scaleX: 1, dx: 0, dy: 2, torsoDy: 1, cloakPiece: 3 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 4, x: -5, y: -10, armsPreset: 'south-buff-upright', headPose: { view: 'south-action', scaleX: 1, dx: 0, dy: 2, torsoDy: 1, cloakPiece: 1 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 5, x: -5, y: -10, armsPreset: 'south-buff-upright', headPose: { view: 'south-action', scaleX: 1, dx: 0, dy: 2, torsoDy: 1, cloakPiece: 2 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 4, x: -5, y: -10, armsPreset: 'south-buff-upright', headPose: { view: 'south-action', scaleX: 1, dx: 0, dy: 2, torsoDy: 1, cloakPiece: 3 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 5, x: -5, y: -10, armsPreset: 'south-buff-upright', headPose: { view: 'south-action', scaleX: 1, dx: 0, dy: 2, torsoDy: 1, cloakPiece: 1 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 4, x: -5, y: -10, armsPreset: 'south-buff-upright', headPose: { view: 'south-action', scaleX: 1, dx: 0, dy: 2, torsoDy: 1, cloakPiece: 2 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 5, x: -5, y: -10, armsPreset: 'south-buff-upright', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 1, cloakPiece: 1 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 4, x: -5, y: -10, armsPreset: 'south-buff-upright', headPose: { view: 'south', scaleX: 1, dx: 0, dy: 0, cloakPiece: 0 }, insertMode: 'between-south-arms' },
  { sourcePoseId: 'pose-4067-south-ticks-0', sourceFrame: 0, piece: 0, x: 0, y: -8, armsPreset: 'south-ready', insertMode: 'between-south-arms' },
];

const BUFF_CAST_WEST_FRAMES: readonly SpearKeyframeSpec[] = [
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 4, x: -6, y: -12, armsPreset: 'buff-upright', headPose: { view: 'west', dx: 1, dy: -1, cloakPiece: 4 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 4, x: -6, y: -13, armsPreset: 'buff-upright', headPose: { view: 'west', dx: 1, dy: -2, torsoDy: -1, cloakPiece: 6 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 4, x: -6, y: -10, armsPreset: 'buff-upright', headPose: { view: 'west-action', dx: -1, dy: 1, torsoDy: 1, cloakPiece: 7 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 1, piece: 5, x: -6, y: -10, armsPreset: 'buff-upright', headPose: { view: 'west-action', dx: -1, dy: 2, torsoDy: 1, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 4, x: -6, y: -10, armsPreset: 'buff-upright', headPose: { view: 'west-action', dx: -1, dy: 2, torsoDy: 1, cloakPiece: 6 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 1, piece: 5, x: -6, y: -10, armsPreset: 'buff-upright', headPose: { view: 'west-action', dx: -1, dy: 2, torsoDy: 1, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 4, x: -6, y: -10, armsPreset: 'buff-upright', headPose: { view: 'west-action', dx: -1, dy: 2, torsoDy: 1, cloakPiece: 7 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 1, piece: 5, x: -6, y: -10, armsPreset: 'buff-upright', headPose: { view: 'west-action', dx: -1, dy: 2, torsoDy: 1, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 4, x: -6, y: -10, armsPreset: 'buff-upright', headPose: { view: 'west-action', dx: -1, dy: 2, torsoDy: 1, cloakPiece: 6 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 1, piece: 5, x: -6, y: -10, armsPreset: 'buff-upright', headPose: { view: 'west', dx: 0, dy: 1, cloakPiece: 5 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 4, x: -6, y: -10, armsPreset: 'buff-upright', headPose: { view: 'west', dx: 0, dy: 0, cloakPiece: 4 }, insertMode: 'between-west-arms' },
  { sourcePoseId: 'pose-4068-west-ticks-0', sourceFrame: 0, piece: 18, x: 1, y: -7, armsPreset: 'west-ready', insertMode: 'between-west-arms' },
];

const BUFF_CAST_NORTH_FRAMES: readonly SpearKeyframeSpec[] = [
  { sourcePoseId: 'pose-4069-north-ticks-0', sourceFrame: 0, piece: 4, x: 8, y: -12, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: -1, dy: -1, cloakPiece: 8 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4069-north-ticks-0', sourceFrame: 0, piece: 4, x: 8, y: -13, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: -1, dy: -2, torsoDy: -1, cloakPiece: 10 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4069-north-ticks-0', sourceFrame: 0, piece: 4, x: 8, y: -10, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: -1, dy: 0, cloakPiece: 11 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4069-north-ticks-0', sourceFrame: 0, piece: 5, x: 8, y: -10, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: -1, dy: 1, torsoDy: 1, cloakPiece: 10 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4069-north-ticks-0', sourceFrame: 0, piece: 4, x: 8, y: -10, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: -1, dy: 1, torsoDy: 1, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4069-north-ticks-0', sourceFrame: 0, piece: 5, x: 8, y: -10, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: -1, dy: 1, torsoDy: 1, cloakPiece: 11 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4069-north-ticks-0', sourceFrame: 0, piece: 4, x: 8, y: -10, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: -1, dy: 1, torsoDy: 1, cloakPiece: 10 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4069-north-ticks-0', sourceFrame: 0, piece: 5, x: 8, y: -10, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: -1, dy: 1, torsoDy: 1, cloakPiece: 9 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4069-north-ticks-0', sourceFrame: 0, piece: 4, x: 8, y: -10, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: -1, dy: 1, torsoDy: 1, cloakPiece: 11 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4069-north-ticks-0', sourceFrame: 0, piece: 5, x: 8, y: -10, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: -1, dy: 0, cloakPiece: 10 }, insertMode: 'back' },
  { sourcePoseId: 'pose-4069-north-ticks-0', sourceFrame: 0, piece: 4, x: 8, y: -10, scaleX: -1, armsPreset: 'north-buff-upright', headPose: { view: 'north', scaleX: 1, dx: -1, dy: -1, cloakPiece: 8 }, insertMode: 'back' },
  { sourcePoseId: 'pose-3988-north-ticks-0', sourceFrame: 0, piece: 1, x: 3, y: -16, scaleX: -1, armsPreset: 'north-ready', insertMode: 'back' },
];

const DIE_SPEAR_FRAMES: readonly SpearKeyframeSpec[] = [
  { sourcePoseId: 'pose-3964-south-ticks-0', sourceFrame: 0, piece: 0, x: 0, y: -10, insertMode: 'front' },
  { sourcePoseId: 'pose-3964-south-ticks-0', sourceFrame: 1, piece: 11, x: -3, y: -14, insertMode: 'front' },
  { sourcePoseId: 'pose-3964-south-ticks-0', sourceFrame: 2, piece: 4, x: -6, y: -18, insertMode: 'back' },
  { sourcePoseId: 'pose-3964-south-ticks-0', sourceFrame: 3, piece: 12, x: -8, y: -14, insertMode: 'back' },
  { sourcePoseId: 'pose-3964-south-ticks-0', sourceFrame: 4, piece: 9, x: -10, y: -5, insertMode: 'back' },
  { sourcePoseId: 'pose-3964-south-ticks-0', sourceFrame: 5, piece: 6, x: -12, y: 5, insertMode: 'back' },
  { sourcePoseId: 'pose-3964-south-ticks-0', sourceFrame: 6, piece: 2, x: -13, y: 2, insertMode: 'back' },
  { sourcePoseId: 'pose-3964-south-ticks-0', sourceFrame: 7, piece: 6, x: -13, y: 6, insertMode: 'back' },
  ...Array.from({ length: 15 }, (_, idx): SpearKeyframeSpec => ({
    sourcePoseId: 'pose-3964-south-ticks-0',
    sourceFrame: 8 + idx,
    piece: 6,
    x: -13,
    y: 6,
    insertMode: 'back',
  })),
];

export const SPEAR_ACTION_RECIPES: readonly SpearKeyframedPoseRecipe[] = [
  { id: 'prototype-spear-thrust-south', clip: 'thrust-south', mirrorX: false, frameRate: FPS, frames: THRUST_SOUTH_FRAMES },
  { id: 'prototype-spear-thrust-west', clip: 'thrust-west', mirrorX: false, frameRate: FPS, frames: THRUST_WEST_FRAMES },
  { id: 'prototype-spear-thrust-north', clip: 'thrust-north', mirrorX: false, frameRate: FPS, frames: THRUST_NORTH_FRAMES },
  { id: 'prototype-spear-thrust-east', clip: 'thrust-east', mirrorX: true, frameRate: FPS, frames: THRUST_WEST_FRAMES },
  { id: 'prototype-spear-sweep-south', clip: 'sweep-south', mirrorX: false, frameRate: FPS, frames: SWEEP_SOUTH_FRAMES },
  { id: 'prototype-spear-sweep-west', clip: 'sweep-west', mirrorX: false, frameRate: FPS, frames: SWEEP_WEST_FRAMES },
  { id: 'prototype-spear-sweep-north', clip: 'sweep-north', mirrorX: false, frameRate: FPS, frames: SWEEP_NORTH_FRAMES },
  { id: 'prototype-spear-sweep-east', clip: 'sweep-east', mirrorX: true, frameRate: FPS, frames: SWEEP_WEST_FRAMES },

  { id: 'prototype-spear-attack-south', clip: 'attack-south', mirrorX: false, frameRate: FPS, frames: ATK1_SOUTH_FRAMES },
  { id: 'prototype-spear-attack-west', clip: 'attack-west', mirrorX: false, frameRate: FPS, frames: ATK1_WEST_FRAMES },
  { id: 'prototype-spear-attack-north', clip: 'attack-north', mirrorX: false, frameRate: FPS, frames: ATK1_NORTH_FRAMES },
  { id: 'prototype-spear-attack-east', clip: 'attack-east', mirrorX: true, frameRate: FPS, frames: ATK1_WEST_FRAMES },
  { id: 'prototype-spear-attack-2-south', clip: 'attack-2-south', mirrorX: false, frameRate: FPS, frames: ATK2_SOUTH_FRAMES },
  { id: 'prototype-spear-attack-2-west', clip: 'attack-2-west', mirrorX: false, frameRate: FPS, frames: ATK2_WEST_FRAMES },
  { id: 'prototype-spear-attack-2-north', clip: 'attack-2-north', mirrorX: false, frameRate: FPS, frames: ATK2_NORTH_FRAMES },
  { id: 'prototype-spear-attack-2-east', clip: 'attack-2-east', mirrorX: true, frameRate: FPS, frames: ATK2_WEST_FRAMES },
  { id: 'prototype-spear-attack-3-south', clip: 'attack-3-south', mirrorX: false, frameRate: FPS, frames: ATK3_SOUTH_FRAMES },
  { id: 'prototype-spear-attack-3-west', clip: 'attack-3-west', mirrorX: false, frameRate: FPS, frames: ATK3_WEST_FRAMES },
  { id: 'prototype-spear-attack-3-north', clip: 'attack-3-north', mirrorX: false, frameRate: FPS, frames: ATK3_NORTH_FRAMES },
  { id: 'prototype-spear-attack-3-east', clip: 'attack-3-east', mirrorX: true, frameRate: FPS, frames: ATK3_WEST_FRAMES },

  { id: 'prototype-spear-skill-dragon-pierce-south', clip: 'skill-dragon-pierce-south', mirrorX: false, frameRate: FPS, frames: DRAGON_PIERCE_SOUTH_FRAMES },
  { id: 'prototype-spear-skill-dragon-pierce-west', clip: 'skill-dragon-pierce-west', mirrorX: false, frameRate: FPS, frames: DRAGON_PIERCE_WEST_FRAMES },
  { id: 'prototype-spear-skill-dragon-pierce-north', clip: 'skill-dragon-pierce-north', mirrorX: false, frameRate: FPS, frames: DRAGON_PIERCE_NORTH_FRAMES },
  { id: 'prototype-spear-skill-dragon-pierce-east', clip: 'skill-dragon-pierce-east', mirrorX: true, frameRate: FPS, frames: DRAGON_PIERCE_WEST_FRAMES },

  { id: 'prototype-spear-skill-whirl-sweep-south', clip: 'skill-whirl-sweep-south', mirrorX: false, frameRate: FPS, frames: WHIRL_SWEEP_SOUTH_FRAMES },
  { id: 'prototype-spear-skill-whirl-sweep-west', clip: 'skill-whirl-sweep-west', mirrorX: false, frameRate: FPS, frames: WHIRL_SWEEP_WEST_FRAMES },
  { id: 'prototype-spear-skill-whirl-sweep-north', clip: 'skill-whirl-sweep-north', mirrorX: false, frameRate: FPS, frames: WHIRL_SWEEP_NORTH_FRAMES },
  { id: 'prototype-spear-skill-whirl-sweep-east', clip: 'skill-whirl-sweep-east', mirrorX: true, frameRate: FPS, frames: WHIRL_SWEEP_WEST_FRAMES },

  { id: 'prototype-spear-skill-spin-storm-south', clip: 'skill-spin-storm-south', mirrorX: false, frameRate: FPS, frames: SPIN_STORM_SOUTH_FRAMES },
  { id: 'prototype-spear-skill-spin-storm-west', clip: 'skill-spin-storm-west', mirrorX: false, frameRate: FPS, frames: SPIN_STORM_WEST_FRAMES },
  { id: 'prototype-spear-skill-spin-storm-north', clip: 'skill-spin-storm-north', mirrorX: false, frameRate: FPS, frames: SPIN_STORM_NORTH_FRAMES },
  { id: 'prototype-spear-skill-spin-storm-east', clip: 'skill-spin-storm-east', mirrorX: true, frameRate: FPS, frames: SPIN_STORM_WEST_FRAMES },

  { id: 'prototype-spear-skill-flurry-thrust-south', clip: 'skill-flurry-thrust-south', mirrorX: false, frameRate: FPS, frames: FLURRY_SOUTH_FRAMES },
  { id: 'prototype-spear-skill-flurry-thrust-west', clip: 'skill-flurry-thrust-west', mirrorX: false, frameRate: FPS, frames: FLURRY_WEST_FRAMES },
  { id: 'prototype-spear-skill-flurry-thrust-north', clip: 'skill-flurry-thrust-north', mirrorX: false, frameRate: FPS, frames: FLURRY_NORTH_FRAMES },
  { id: 'prototype-spear-skill-flurry-thrust-east', clip: 'skill-flurry-thrust-east', mirrorX: true, frameRate: FPS, frames: FLURRY_WEST_FRAMES },

  { id: 'prototype-spear-skill-dragon-slam-south', clip: 'skill-dragon-slam-south', mirrorX: false, frameRate: FPS, frames: DRAGON_SLAM_SOUTH_FRAMES },
  { id: 'prototype-spear-skill-dragon-slam-west', clip: 'skill-dragon-slam-west', mirrorX: false, frameRate: FPS, frames: DRAGON_SLAM_WEST_FRAMES },
  { id: 'prototype-spear-skill-dragon-slam-north', clip: 'skill-dragon-slam-north', mirrorX: false, frameRate: FPS, frames: DRAGON_SLAM_NORTH_FRAMES },
  { id: 'prototype-spear-skill-dragon-slam-east', clip: 'skill-dragon-slam-east', mirrorX: true, frameRate: FPS, frames: DRAGON_SLAM_WEST_FRAMES },

  { id: 'prototype-spear-skill-sovereign-pierce-south', clip: 'skill-sovereign-pierce-south', mirrorX: false, frameRate: FPS, frames: SOVEREIGN_SOUTH_FRAMES },
  { id: 'prototype-spear-skill-sovereign-pierce-west', clip: 'skill-sovereign-pierce-west', mirrorX: false, frameRate: FPS, frames: SOVEREIGN_WEST_FRAMES },
  { id: 'prototype-spear-skill-sovereign-pierce-north', clip: 'skill-sovereign-pierce-north', mirrorX: false, frameRate: FPS, frames: SOVEREIGN_NORTH_FRAMES },
  { id: 'prototype-spear-skill-sovereign-pierce-east', clip: 'skill-sovereign-pierce-east', mirrorX: true, frameRate: FPS, frames: SOVEREIGN_WEST_FRAMES },

  { id: 'prototype-spear-buff-cast-south', clip: 'skill-focus-edge-south', mirrorX: false, frameRate: FPS, frames: BUFF_CAST_SOUTH_FRAMES },
  { id: 'prototype-spear-buff-cast-west', clip: 'skill-focus-edge-west', mirrorX: false, frameRate: FPS, frames: BUFF_CAST_WEST_FRAMES },
  { id: 'prototype-spear-buff-cast-north', clip: 'skill-focus-edge-north', mirrorX: false, frameRate: FPS, frames: BUFF_CAST_NORTH_FRAMES },
  { id: 'prototype-spear-buff-cast-east', clip: 'skill-focus-edge-east', mirrorX: true, frameRate: FPS, frames: BUFF_CAST_WEST_FRAMES },

  { id: 'prototype-spear-die-south', clip: 'spear-die-south', mirrorX: false, frameRate: FPS, frames: DIE_SPEAR_FRAMES },
  { id: 'prototype-spear-die-east', clip: 'spear-die-east', mirrorX: true, frameRate: FPS, frames: DIE_SPEAR_FRAMES },
];
