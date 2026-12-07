export interface PixelSliceSource {
  readonly id: string;
  readonly label: string;
  readonly anchorX: number;
  readonly anchorY: number;
  readonly rows: readonly string[];
}

export type SpearTasselMotion =
  | 'hang-0'
  | 'hang-1'
  | 'hang-behind-0'
  | 'hang-behind-1'
  | 'trail'
  | 'sweep'
  | 'whip-up';

export interface SpearSliceLayout {
  readonly index: number;
  readonly id: string;
  readonly label: string;
  readonly tipRel: readonly [number, number];
  readonly buttRel: readonly [number, number];
  readonly spanRange: readonly [number, number];
  readonly tasselMotion: SpearTasselMotion;
  readonly swayPartnerIndex?: number;
}

export const SPEAR_SLICE_LAYOUTS: readonly SpearSliceLayout[] = [
  {
    index: 0,
    id: 'spear-diag-0',
    label: '斜持长枪（红缨帧 1）',
    tipRel: [-34, -18],
    buttRel: [11, 6],
    spanRange: [50.0, 53.0],
    tasselMotion: 'hang-0',
    swayPartnerIndex: 1,
  },
  {
    index: 1,
    id: 'spear-diag-1',
    label: '斜持长枪（红缨帧 2）',
    tipRel: [-34, -18],
    buttRel: [11, 6],
    spanRange: [50.0, 53.0],
    tasselMotion: 'hang-1',
    swayPartnerIndex: 0,
  },
  {
    index: 2,
    id: 'spear-side-0',
    label: '侧身前指长枪（红缨帧 1）',
    tipRel: [-35, -9],
    buttRel: [15, 4],
    spanRange: [50.0, 53.0],
    tasselMotion: 'hang-0',
    swayPartnerIndex: 3,
  },
  {
    index: 3,
    id: 'spear-side-1',
    label: '侧身前指长枪（红缨帧 2）',
    tipRel: [-35, -9],
    buttRel: [15, 4],
    spanRange: [50.0, 53.0],
    tasselMotion: 'hang-1',
    swayPartnerIndex: 2,
  },
  {
    index: 4,
    id: 'spear-upright-0',
    label: '直立长枪（红缨帧 1）',
    tipRel: [-4, -38],
    buttRel: [2, 13],
    spanRange: [50.0, 53.0],
    tasselMotion: 'hang-0',
    swayPartnerIndex: 5,
  },
  {
    index: 5,
    id: 'spear-upright-1',
    label: '直立长枪（红缨帧 2）',
    tipRel: [-4, -38],
    buttRel: [2, 13],
    spanRange: [50.0, 53.0],
    tasselMotion: 'hang-1',
    swayPartnerIndex: 4,
  },
  {
    index: 6,
    id: 'spear-thrust-west',
    label: '水平直刺长枪（西/东向）',
    tipRel: [-36, 0],
    buttRel: [16, 0],
    spanRange: [50.0, 53.0],
    tasselMotion: 'trail',
  },
  {
    index: 7,
    id: 'spear-thrust-south',
    label: '南向直刺长枪（朝镜头突刺）',
    tipRel: [0, 33],
    buttRel: [0, -18],
    spanRange: [50.0, 53.0],
    tasselMotion: 'trail',
  },
  {
    index: 8,
    id: 'spear-thrust-north',
    label: '北向直刺长枪（右肋透视向北突刺）',
    tipRel: [-6, -31],
    buttRel: [3, 11],
    spanRange: [41.0, 45.0],
    tasselMotion: 'trail',
  },
  {
    index: 9,
    id: 'spear-sweep-down-diag',
    label: '低斜横扫长枪（下斜锋）',
    tipRel: [-33, 17],
    buttRel: [12, -7],
    spanRange: [50.0, 53.0],
    tasselMotion: 'trail',
  },
  {
    index: 10,
    id: 'spear-sweep-flat',
    label: '水平横扫长枪（红缨甩尾）',
    tipRel: [-36, 0],
    buttRel: [16, 0],
    spanRange: [50.0, 53.0],
    tasselMotion: 'sweep',
  },
  {
    index: 11,
    id: 'spear-sweep-high-diag',
    label: '高斜蓄势长枪（上斜锋）',
    tipRel: [-29, -25],
    buttRel: [10, 8],
    spanRange: [50.0, 53.0],
    tasselMotion: 'trail',
  },
  {
    index: 12,
    id: 'spear-overhead-raise',
    label: '过顶高举长枪（下劈蓄势）',
    tipRel: [33, -9],
    buttRel: [-17, 3],
    spanRange: [50.0, 53.0],
    tasselMotion: 'hang-0',
  },
  {
    index: 13,
    id: 'spear-slam-low',
    label: '砸地低横长枪（红缨上扬）',
    tipRel: [-37, 7],
    buttRel: [14, -2],
    spanRange: [50.0, 53.0],
    tasselMotion: 'whip-up',
  },
  {
    index: 14,
    id: 'spear-windmill-horiz',
    label: '双侧枪花（居中水平 · 标准 52px）',
    tipRel: [-29, 0],
    buttRel: [23, 0],
    spanRange: [50.0, 53.0],
    tasselMotion: 'sweep',
  },
  {
    index: 15,
    id: 'spear-windmill-diag-low',
    label: '双侧枪花（居中左上斜 · 标准 52px 顶光）',
    tipRel: [-28, -10],
    buttRel: [21, 7],
    spanRange: [50.0, 53.0],
    tasselMotion: 'trail',
  },
  {
    index: 16,
    id: 'spear-lift-south-scoop',
    label: '南向上挑低蓄（正南脚前 ~19° 透视下探）',
    tipRel: [-8, 33],
    buttRel: [7, -12],
    spanRange: [46.5, 50.5],
    tasselMotion: 'trail',
  },
  {
    index: 17,
    id: 'spear-lift-steep-up',
    label: '南北向上挑高点（~19° 窄透视陡角冲顶）',
    tipRel: [9, -33],
    buttRel: [-6, 14],
    spanRange: [46.5, 50.5],
    tasselMotion: 'trail',
  },
  {
    index: 18,
    id: 'spear-carry-side-0',
    label: '单手持枪（西/东朝前微仰 · 红缨帧 1）',
    tipRel: [-36, -8],
    buttRel: [15, 3],
    spanRange: [50.0, 53.0],
    tasselMotion: 'hang-0',
    swayPartnerIndex: 19,
  },
  {
    index: 19,
    id: 'spear-carry-side-1',
    label: '单手持枪（西/东朝前微仰 · 红缨帧 2）',
    tipRel: [-36, -8],
    buttRel: [15, 3],
    spanRange: [50.0, 53.0],
    tasselMotion: 'hang-1',
    swayPartnerIndex: 18,
  },
  {
    index: 20,
    id: 'spear-carry-south-0',
    label: '单手持枪（南向 3D 俯视重心平提 · 红缨帧 1）',
    tipRel: [-10, 26],
    buttRel: [5, -13],
    spanRange: [38.0, 43.0],
    tasselMotion: 'hang-behind-0',
    swayPartnerIndex: 21,
  },
  {
    index: 21,
    id: 'spear-carry-south-1',
    label: '单手持枪（南向 3D 俯视重心平提 · 红缨帧 2）',
    tipRel: [-10, 26],
    buttRel: [5, -13],
    spanRange: [38.0, 43.0],
    tasselMotion: 'hang-behind-1',
    swayPartnerIndex: 20,
  },
  {
    index: 22,
    id: 'spear-carry-north-0',
    label: '单手持枪（北向 3D 俯视重心平提 · 红缨帧 1）',
    tipRel: [8, -27],
    buttRel: [-3, 12],
    spanRange: [38.0, 43.0],
    tasselMotion: 'hang-0',
    swayPartnerIndex: 23,
  },
  {
    index: 23,
    id: 'spear-carry-north-1',
    label: '单手持枪（北向 3D 俯视重心平提 · 红缨帧 2）',
    tipRel: [8, -27],
    buttRel: [-3, 12],
    spanRange: [38.0, 43.0],
    tasselMotion: 'hang-1',
    swayPartnerIndex: 22,
  },
  {
    index: 24,
    id: 'spear-back-diag-0',
    label: '脱战斜背长枪（南/北斜跨 · 红缨帧 1）',
    tipRel: [16, -21],
    buttRel: [-15, 20],
    spanRange: [50.0, 53.0],
    tasselMotion: 'hang-0',
    swayPartnerIndex: 25,
  },
  {
    index: 25,
    id: 'spear-back-diag-1',
    label: '脱战斜背长枪（南/北斜跨 · 红缨帧 2）',
    tipRel: [16, -21],
    buttRel: [-15, 20],
    spanRange: [50.0, 53.0],
    tasselMotion: 'hang-1',
    swayPartnerIndex: 24,
  },
  {
    index: 26,
    id: 'spear-back-side-0',
    label: '脱战斜背长枪（西/东贴背 · 红缨帧 1）',
    tipRel: [13, -22],
    buttRel: [-13, 22],
    spanRange: [50.0, 53.0],
    tasselMotion: 'hang-0',
    swayPartnerIndex: 27,
  },
  {
    index: 27,
    id: 'spear-back-side-1',
    label: '脱战斜背长枪（西/东贴背 · 红缨帧 2）',
    tipRel: [13, -22],
    buttRel: [-13, 22],
    spanRange: [50.0, 53.0],
    tasselMotion: 'hang-1',
    swayPartnerIndex: 26,
  },
  {
    index: 28,
    id: 'spear-lift-mid-up',
    label: '南北向上挑中段（~32° 透视仰起过渡）',
    tipRel: [16, -25],
    buttRel: [-8, 11],
    spanRange: [41.5, 45.5],
    tasselMotion: 'trail',
  },
  {
    index: 29,
    id: 'spear-windmill-diag-up',
    label: '双侧枪花（居中左下斜 · 标准 52px 顶光）',
    tipRel: [-28, 9],
    buttRel: [21, -8],
    spanRange: [50.0, 53.0],
    tasselMotion: 'trail',
  },
] as const;

export const SPEAR_SLICE_IDS: readonly string[] = SPEAR_SLICE_LAYOUTS.map(entry => entry.id);

export interface SpearHeadWidthBudget {
  readonly maxTip4Width: number;
  readonly maxHeadWidth: number;
  readonly maxShaftWidth: number;
}

export const SPEAR_HEAD_BUDGETS: Readonly<Record<string, SpearHeadWidthBudget>> = {
  'spear-style-1': { maxTip4Width: 3.1, maxHeadWidth: 4.6, maxShaftWidth: 3.3 },
  'spear-style-2': { maxTip4Width: 3.3, maxHeadWidth: 5.4, maxShaftWidth: 3.3 },
  'spear-style-3': { maxTip4Width: 3.1, maxHeadWidth: 5.2, maxShaftWidth: 3.3 },
  'spear-style-4': { maxTip4Width: 3.1, maxHeadWidth: 7.6, maxShaftWidth: 3.3 },
  'spear-style-5': { maxTip4Width: 3.1, maxHeadWidth: 8.4, maxShaftWidth: 3.3 },
  'spear-style-6': { maxTip4Width: 3.3, maxHeadWidth: 5.4, maxShaftWidth: 3.3 },
  'spear-style-7': { maxTip4Width: 3.3, maxHeadWidth: 7.6, maxShaftWidth: 3.3 },
  'spear-style-8': { maxTip4Width: 2.8, maxHeadWidth: 7.6, maxShaftWidth: 3.3 },
  'spear-style-9': { maxTip4Width: 2.6, maxHeadWidth: 4.4, maxShaftWidth: 3.3 },
  'spear-style-10': { maxTip4Width: 3.3, maxHeadWidth: 8.8, maxShaftWidth: 3.3 },
  'spear-style-11': { maxTip4Width: 3.3, maxHeadWidth: 10.6, maxShaftWidth: 3.3 },
  'spear-style-12': { maxTip4Width: 3.3, maxHeadWidth: 9.8, maxShaftWidth: 3.3 },
  'spear-style-13': { maxTip4Width: 3.3, maxHeadWidth: 8.8, maxShaftWidth: 3.3 },
  'spear-style-14': { maxTip4Width: 3.3, maxHeadWidth: 11.6, maxShaftWidth: 3.3 },
};
