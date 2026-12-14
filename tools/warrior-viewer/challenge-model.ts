export interface ChallengePoint {
  readonly x: number;
  readonly y: number;
}

export interface ChallengeTriggerRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface ChallengePreviewEntry {
  readonly mapId: string;
  readonly mapName: string;
  readonly doorType: string;
  readonly link: string;
  readonly wall: '上' | '下' | '左' | '右';
  readonly trigger: ChallengeTriggerRect;
  readonly spawn: ChallengePoint;
  readonly summary: string;
}

export interface ChallengeCropRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export const CHALLENGE_PREVIEW_ENTRIES: readonly ChallengePreviewEntry[] = [
  {
    mapId: 'shadow-forest-east',
    mapName: '影子丛林2',
    doorType: '崖壁洞口',
    link: '影子丛林2 ↔ 哈怒恩丛林4（L01）',
    wall: '上',
    trigger: { x: 432, y: 80, width: 48, height: 32 },
    spawn: { x: 456, y: 120 },
    summary: '在两处原有出入口之间的北部岩壁上，复用本地图右下洞口同款岩洞入口，开在远离两端的位置。',
  },
  {
    mapId: 'sanctus-church',
    mapName: '贝勒塞教团的教会',
    doorType: '红毯出口',
    link: '贝勒塞教团的教会 ↔ 贝勒塞教团走廊（L02）',
    wall: '右',
    trigger: { x: 432, y: 256, width: 48, height: 32 },
    spawn: { x: 424, y: 232 },
    summary: '在右下边缘远离左下原出口的位置，复制并镜像原出口同款红毯，铺到新的地板边缘。',
  },
  {
    mapId: 'kamuran-wilderness-cave-018dc18d',
    mapName: '卡姆兰荒野洞穴',
    doorType: '洞窟通道',
    link: '卡姆兰荒野洞穴 ↔ 霍尔干峡谷洞穴1（L12）',
    wall: '上',
    trigger: { x: 112, y: 112, width: 48, height: 32 },
    spawn: { x: 136, y: 168 },
    summary: '在北侧岩壁中段新开一个洞窟入口，复用原版岩洞拱门像素，与右下方原出口分开。',
  },
  {
    mapId: 'hakan-desert-1-f08340a0',
    mapName: '哈肯沙漠1',
    doorType: '西侧沙地开口',
    link: '哈肯沙漠1 ↔ 神殿旧址（L14）',
    wall: '左',
    trigger: { x: 0, y: 96, width: 16, height: 64 },
    spawn: { x: 40, y: 136 },
    summary: '西侧边缘与东侧原出口隔整张地图，原地形已是开阔沙地，用原图沙地像素平铺到边缘形成新出口。',
  },
  {
    mapId: 'hall-of-abyss-f7a501f5',
    mapName: '深渊之关大厅',
    doorType: '次元之门',
    link: '深渊之关大厅 ↔ 次元之门区域（L09）',
    wall: '右',
    trigger: { x: 496, y: 144, width: 32, height: 32 },
    spawn: { x: 520, y: 216 },
    summary: '利用右上墙原有木门，远离四周原有出口；把门洞暗部重着色为蓝青涡流，并在地面叠一层轻微辉光。',
  },
  {
    mapId: 'sealed-dungeon-1-3-3275afd4',
    mapName: '封印地下城1-3',
    doorType: '洞窟入口',
    link: '封印地下城1-3 ↔ 最后的封印之中心（L10）',
    wall: '上',
    trigger: { x: 224, y: 80, width: 48, height: 32 },
    spawn: { x: 248, y: 136 },
    summary: '在顶部岩壁右侧远离原顶部出口的位置，复用原版岩洞拱门像素开出新洞口。',
  },
];

export function challengePreviewEntry(mapId: string): ChallengePreviewEntry | undefined {
  return CHALLENGE_PREVIEW_ENTRIES.find(entry => entry.mapId === mapId);
}

/**
 * 以触发区为中心计算聚焦视野，保持给定宽高比并夹在地图范围内。
 */
export function focusCrop(
  mapWidth: number,
  mapHeight: number,
  trigger: ChallengeTriggerRect,
  aspect: number,
): ChallengeCropRect {
  const safeAspect = aspect > 0 ? aspect : 16 / 9;
  const centerX = trigger.x + trigger.width / 2;
  const centerY = trigger.y + trigger.height / 2;
  let height = Math.max(trigger.height + 96, 128);
  let width = height * safeAspect;
  if (width < trigger.width + 80) {
    width = trigger.width + 80;
    height = width / safeAspect;
  }
  width = Math.min(width, mapWidth);
  height = Math.min(height, mapWidth > 0 ? width / safeAspect : height);
  if (height > mapHeight) {
    height = mapHeight;
    width = height * safeAspect;
  }
  if (width > mapWidth) {
    width = mapWidth;
    height = width / safeAspect;
  }
  const x = Math.max(0, Math.min(mapWidth - width, centerX - width / 2));
  const y = Math.max(0, Math.min(mapHeight - height, centerY - height / 2));
  return { x, y, width, height };
}
