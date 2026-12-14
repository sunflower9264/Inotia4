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

export interface ChallengeMapFeature {
  readonly texture: string;
  readonly x: number;
  readonly y: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly width: number;
  readonly flip: boolean;
  readonly blend: string;
}

export interface ExitCluster {
  readonly bounds: ChallengeTriggerRect;
  readonly rects: readonly ChallengeTriggerRect[];
}

export interface ChallengeMapDocument {
  readonly columns: number;
  readonly rows: number;
  readonly blocked: readonly boolean[];
  readonly water: readonly number[];
  readonly exits: readonly ChallengeTriggerRect[];
  readonly features: readonly ChallengeMapFeature[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function parseChallengeMapDocument(raw: unknown, label: string): ChallengeMapDocument {
  if (!isRecord(raw) || typeof raw.columns !== 'number' || typeof raw.rows !== 'number' || !Array.isArray(raw.blocked)) {
    throw new Error(`地图数据格式异常：${label}`);
  }
  const blocked = raw.blocked.map(cell => Boolean(cell));
  const water = Array.isArray(raw.water)
    ? raw.water.filter((index): index is number => typeof index === 'number')
    : [];
  const exits: ChallengeTriggerRect[] = [];
  if (Array.isArray(raw.exits)) {
    for (const item of raw.exits) {
      if (!isRecord(item)) continue;
      const { x, y, width, height } = item;
      if (typeof x === 'number' && typeof y === 'number' && typeof width === 'number' && typeof height === 'number') {
        exits.push({ x, y, width, height });
      }
    }
  }
  const features: ChallengeMapFeature[] = [];
  if (Array.isArray(raw.features)) {
    for (const item of raw.features) {
      if (!isRecord(item)) continue;
      const { texture, x, y, offsetX, offsetY, width, flip, blend } = item;
      if (
        typeof texture === 'string' &&
        typeof x === 'number' &&
        typeof y === 'number' &&
        typeof offsetX === 'number' &&
        typeof offsetY === 'number' &&
        typeof width === 'number'
      ) {
        features.push({
          texture,
          x,
          y,
          offsetX,
          offsetY,
          width,
          flip: Boolean(flip),
          blend: typeof blend === 'string' ? blend : 'normal',
        });
      }
    }
  }
  return { columns: raw.columns, rows: raw.rows, blocked, water, exits, features };
}

export const CHALLENGE_PREVIEW_ENTRIES: readonly ChallengePreviewEntry[] = [
  {
    mapId: 'shadow-forest-east',
    mapName: '影子丛林2',
    doorType: '崖壁石洞',
    link: '影子丛林2 ↔ 哈怒恩丛林4（L01）',
    wall: '上',
    trigger: { x: 352, y: 96, width: 32, height: 32 },
    spawn: { x: 368, y: 136 },
    summary: '避开东北侧营地帐篷与木桶，在北侧岩壁中段蘑菇与木桩之间嵌入同图集正南向雕石岩洞，洞底平接地面。',
  },
  {
    mapId: 'sanctus-church',
    mapName: '贝勒塞教团的教会',
    doorType: '教堂内部木门',
    link: '贝勒塞教团的教会 ↔ 贝勒塞教团走廊（L02）',
    wall: '上',
    trigger: { x: 272, y: 128, width: 32, height: 32 },
    spawn: { x: 264, y: 168 },
    summary: '取消旧版悬空红毯，在圣坛左侧石柱与挂旗之间的空白墙面复用同画风教堂木门框与暗色走廊石阶，完全避开长椅。',
  },
  {
    mapId: 'kamuran-wilderness-cave-018dc18d',
    mapName: '卡姆兰荒野洞穴',
    doorType: '洞窟通道',
    link: '卡姆兰荒野洞穴 ↔ 霍尔干峡谷洞穴1（L12）',
    wall: '上',
    trigger: { x: 96, y: 112, width: 32, height: 32 },
    spawn: { x: 104, y: 152 },
    summary: '改用目标图霍尔干峡谷洞穴1的同图集暗色钟乳石洞口，贴合北偏西斜墙底线平接洞窟地面，避开木支架与石笋。',
  },
  {
    mapId: 'hakan-desert-1-f08340a0',
    mapName: '哈肯沙漠1',
    doorType: '砂岩岩洞',
    link: '哈肯沙漠1 ↔ 神殿旧址（L14）',
    wall: '上',
    trigger: { x: 160, y: 64, width: 48, height: 32 },
    spawn: { x: 184, y: 112 },
    summary: '在北侧砂岩崖壁棕榈与仙人掌之间的空段复用哈肯沙漠4同画风砂岩洞口，平接沙地，与东侧原出口相隔整张地图。',
  },
  {
    mapId: 'hall-of-abyss-f7a501f5',
    mapName: '深渊之关大厅',
    doorType: '次元之门',
    link: '深渊之关大厅 ↔ 次元之门区域（L09）',
    wall: '下',
    trigger: { x: 496, y: 304, width: 32, height: 32 },
    spawn: { x: 464, y: 328 },
    summary: '弃用原墙面装饰齿轮，在东南开阔石砖空地立起原版次元之门石拱（按地牢光线压暗石体、保留青蓝符文与门内涡流），拱顶进 canopy 供角色穿行。',
  },
  {
    mapId: 'sealed-dungeon-1-3-3275afd4',
    mapName: '封印地下城1-3',
    doorType: '封印石门',
    link: '封印地下城1-3 ↔ 最后的封印之中心（L10）',
    wall: '右',
    trigger: { x: 304, y: 272, width: 32, height: 32 },
    spawn: { x: 276, y: 296 },
    summary: '完全避开东北水洼与木桩，在东侧干燥圆形石板广场立起暗石紫晶封印拱门，与周围紫水晶与封印祭坛呼应，拱顶进 canopy。',
  },
];

export function challengePreviewEntry(mapId: string): ChallengePreviewEntry | undefined {
  return CHALLENGE_PREVIEW_ENTRIES.find(entry => entry.mapId === mapId);
}

export function pointInTriggerRect(point: ChallengePoint, rect: ChallengeTriggerRect): boolean {
  return (
    point.x >= rect.x &&
    point.x < rect.x + rect.width &&
    point.y >= rect.y &&
    point.y < rect.y + rect.height
  );
}

export function featureOrigin(feature: ChallengeMapFeature): ChallengePoint {
  return {
    x: feature.x - (feature.flip ? feature.width - feature.offsetX : feature.offsetX),
    y: feature.y - feature.offsetY,
  };
}

export function sortMapFeatures<T extends Pick<ChallengeMapFeature, 'y'>>(features: readonly T[]): T[] {
  return [...features].sort((a, b) => a.y - b.y);
}

function rectsTouchOrOverlap(a: ChallengeTriggerRect, b: ChallengeTriggerRect): boolean {
  return (
    a.x <= b.x + b.width &&
    b.x <= a.x + a.width &&
    a.y <= b.y + b.height &&
    b.y <= a.y + a.height
  );
}

export function groupExitClusters(exits: readonly ChallengeTriggerRect[]): ExitCluster[] {
  const visited = new Uint8Array(exits.length);
  const clusters: ExitCluster[] = [];
  for (let i = 0; i < exits.length; i++) {
    if (visited[i]) continue;
    visited[i] = 1;
    const queue = [i];
    const rects: ChallengeTriggerRect[] = [];
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    while (queue.length > 0) {
      const current = queue.shift()!;
      const rect = exits[current]!;
      rects.push(rect);
      if (rect.x < minX) minX = rect.x;
      if (rect.y < minY) minY = rect.y;
      if (rect.x + rect.width > maxX) maxX = rect.x + rect.width;
      if (rect.y + rect.height > maxY) maxY = rect.y + rect.height;
      for (let j = 0; j < exits.length; j++) {
        if (visited[j]) continue;
        if (rectsTouchOrOverlap(rect, exits[j]!)) {
          visited[j] = 1;
          queue.push(j);
        }
      }
    }
    clusters.push({
      bounds: { x: minX, y: minY, width: maxX - minX, height: maxY - minY },
      rects,
    });
  }
  return clusters;
}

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
