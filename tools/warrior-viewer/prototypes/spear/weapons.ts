import { EARLY_SPEAR_STYLES } from './weapon-styles-early.ts';
import { MID_SPEAR_STYLES } from './weapon-styles-mid.ts';
import { ENDGAME_SPEAR_STYLES } from './weapon-styles-endgame.ts';

export type RgbaColor = readonly [number, number, number, number];
export type PixelPalette = Readonly<Record<string, RgbaColor>>;

export interface PixelArtGrid {
  readonly width: number;
  readonly height: number;
  readonly rows: readonly string[];
}

export interface SpearIconSpec extends PixelArtGrid {
  readonly file: string;
  readonly width: 32;
  readonly height: 32;
  readonly scale: 2;
}

export interface SpearGroundSpec extends PixelArtGrid {
  readonly file: string;
  readonly anchorX: number;
  readonly anchorY: number;
}

export type SpearBladeShape =
  | 'leaf'
  | 'broad-leaf'
  | 'ridged-diamond'
  | 'barbed'
  | 'cross-lug'
  | 'serpent'
  | 'dragon-fang'
  | 'cavalry-cone'
  | 'bodkin'
  | 'crescent-moon'
  | 'dragon-flame'
  | 'sky-trident'
  | 'abyss-bone'
  | 'sovereign-dragon';

export type SpearCollarStyle = 'ring' | 'leather-bind' | 'iron-bands' | 'vamplate' | 'dragon-jaw';
export type SpearTasselStyle = 'classic-red' | 'none' | 'pennant' | 'ribbon';
export type SpearShaftStyle = 'wood' | 'wrapped' | 'banded' | 'striped' | 'metallic' | 'bone-ribbed';
export type SpearButtStyle = 'ferrule' | 'heavy-flanged' | 'spike';

export interface SpearHeldProfile {
  readonly bladeShape: SpearBladeShape;
  readonly tasselStyle: SpearTasselStyle;
  readonly collarStyle?: SpearCollarStyle;
  readonly shaftStyle?: SpearShaftStyle;
  readonly buttStyle?: SpearButtStyle;
  readonly bladeWidthMultiplier?: number;
  readonly collarLengthMultiplier?: number;
  readonly tasselScaleMultiplier?: number;
}

export interface SpearWeaponStyle {
  readonly styleId: string;
  readonly spritePrefix: string;
  readonly name: string;
  readonly itemIds: readonly [string, ...string[]];
  readonly palette: PixelPalette;
  readonly icon: SpearIconSpec;
  readonly ground: SpearGroundSpec;
  readonly held: SpearHeldProfile;
}

export const SPEAR_PALETTE: PixelPalette = {
  '.': [0, 0, 0, 0],
  K: [0x18, 0x0c, 0x08, 255],
  D: [0x31, 0x24, 0x29, 255],
  S: [0x52, 0x5d, 0x6b, 255],
  M: [0x84, 0x92, 0xa5, 255],
  L: [0xad, 0xba, 0xc6, 255],
  H: [0xde, 0xe7, 0xef, 255],
  w: [0x31, 0x20, 0x1d, 255],
  W: [0x4a, 0x34, 0x31, 255],
  u: [0x73, 0x5c, 0x55, 255],
  U: [0x94, 0x82, 0x84, 255],
  g: [0x5a, 0x49, 0x4a, 255],
  G: [0x9c, 0x85, 0x62, 255],
  y: [0xcf, 0xc0, 0x9e, 255],
  r: [0x5c, 0x14, 0x0e, 255],
  R: [0xad, 0x24, 0x08, 255],
  P: [0xd2, 0x48, 0x2c, 255],
  '#': [0x18, 0x1c, 0x18, 255],
};

const BASIC_SPEAR_ICON_ROWS: readonly string[] = [
  '................................',
  '.H..............................',
  '.SHL............................',
  '..SHL...........................',
  '...SHL..........................',
  '...DSHLM........................',
  '....DSHLM.......................',
  '.....DSHLM......................',
  '......DSML......................',
  '........DSMG....................',
  '.........gGyG...................',
  '.........rgGG...................',
  '........rPRwWu..................',
  '........rPRPwUW.................',
  '.......rPRrPRwWu................',
  '.......rR..rPRwWu...............',
  '......rR...rPR.wUW..............',
  '......r...rPR...wWu.............',
  '..........rR.....wWu............',
  '.........rR.......wUW...........',
  '.........r.........wWu..........',
  '....................wWu.........',
  '.....................wUW........',
  '......................wWu.......',
  '.......................wWu......',
  '........................wWG.....',
  '.........................gGg....',
  '..........................DSM...',
  '...........................DML..',
  '............................DSM.',
  '.............................DM.',
  '................................',
];

const BASIC_SPEAR_GROUND_ROWS: readonly string[] = [
  'H...............',
  'SHL.............',
  '#DSHL...........',
  '.#DSML..........',
  '..#gGy..........',
  '..#PgGW.........',
  '..#RPWu.........',
  '..#rR#WU........',
  '...####Wu.......',
  '.......#Wu......',
  '........#WU.....',
  '.........#Wu....',
  '..........#Wu...',
  '...........#SM..',
  '............#DM.',
  '.............###',
];

export const SPEAR_WEAPON_STYLES: readonly [SpearWeaponStyle, ...SpearWeaponStyle[]] = [
  {
    styleId: 'spear-style-1',
    spritePrefix: 'spear-s1',
    name: '红缨铁枪',
    itemIds: ['basic-spear'],
    palette: SPEAR_PALETTE,
    icon: {
      file: 'assets/ui/items/spear-basic.png',
      width: 32,
      height: 32,
      scale: 2,
      rows: BASIC_SPEAR_ICON_ROWS,
    },
    ground: {
      file: 'assets/items/ground/spear-basic.png',
      width: 16,
      height: 16,
      anchorX: 7,
      anchorY: 7,
      rows: BASIC_SPEAR_GROUND_ROWS,
    },
    held: {
      bladeShape: 'leaf',
      tasselStyle: 'classic-red',
    },
  },
  ...EARLY_SPEAR_STYLES,
  ...MID_SPEAR_STYLES,
  ...ENDGAME_SPEAR_STYLES,
];

export const DEFAULT_SPEAR_STYLE: SpearWeaponStyle = SPEAR_WEAPON_STYLES[0];

const STYLE_BY_ITEM_ID: ReadonlyMap<string, SpearWeaponStyle> = new Map(
  SPEAR_WEAPON_STYLES.flatMap(style => style.itemIds.map(itemId => [itemId, style] as const)),
);

export function resolveSpearWeaponStyle(itemId: string): SpearWeaponStyle {
  return STYLE_BY_ITEM_ID.get(itemId) ?? DEFAULT_SPEAR_STYLE;
}

export function validatePixelGrid(grid: PixelArtGrid, palette: PixelPalette, label: string): void {
  if (!Number.isInteger(grid.width) || grid.width <= 0 || !Number.isInteger(grid.height) || grid.height <= 0) {
    throw new Error(`${label}：网格尺寸非法 (${grid.width}x${grid.height})`);
  }
  if (grid.rows.length !== grid.height) {
    throw new Error(`${label}：网格行数不匹配（期望 ${grid.height}，实际 ${grid.rows.length}）`);
  }
  for (let y = 0; y < grid.height; y++) {
    const row = grid.rows[y]!;
    if (row.length !== grid.width) {
      throw new Error(`${label}：第 ${y} 行宽度不匹配（期望 ${grid.width}，实际 ${row.length}）`);
    }
    for (let x = 0; x < grid.width; x++) {
      const ch = row[x]!;
      const rgba = palette[ch];
      if (!rgba) {
        throw new Error(`${label}：未知色板字符 '${ch}' (${x}, ${y})`);
      }
      const alpha = rgba[3];
      if (alpha !== 0 && alpha !== 255) {
        throw new Error(`${label}：色板字符 '${ch}' 存在半透明 alpha=${alpha}`);
      }
    }
  }
}

export function rasterizePixelGrid(
  grid: PixelArtGrid,
  palette: PixelPalette,
  scale = 1,
  label = `${grid.width}x${grid.height}`,
): { width: number; height: number; data: Uint8Array } {
  if (!Number.isInteger(scale) || scale < 1) {
    throw new Error(`缩放倍数必须为正整数，收到 ${scale}`);
  }
  validatePixelGrid(grid, palette, label);
  const width = grid.width * scale;
  const height = grid.height * scale;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < grid.height; y++) {
    const row = grid.rows[y]!;
    for (let x = 0; x < grid.width; x++) {
      const rgba = palette[row[x]!]!;
      if (rgba[3] === 0) continue;
      for (let sy = 0; sy < scale; sy++) {
        const dstY = y * scale + sy;
        for (let sx = 0; sx < scale; sx++) {
          const dst = (dstY * width + (x * scale + sx)) * 4;
          data[dst] = rgba[0];
          data[dst + 1] = rgba[1];
          data[dst + 2] = rgba[2];
          data[dst + 3] = rgba[3];
        }
      }
    }
  }
  return { width, height, data };
}
