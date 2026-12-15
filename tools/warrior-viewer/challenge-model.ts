import { ACT1_2_ENTRIES } from '../challenge-regions/act1-2-entries.ts';
import { ACT3_5_ENTRIES } from '../challenge-regions/act3-5-entries.ts';
import { ACT6_8_ENTRIES } from '../challenge-regions/act6-8-entries.ts';
import { ACT9_ENTRIES } from '../challenge-regions/act9-entries.ts';
import { INTERNAL_ENTRIES } from '../challenge-regions/internal-entries.ts';
import {
  CHALLENGE_CHAPTERS,
  type ChallengeChapter,
  type ChallengePoint,
  type ChallengePreviewEntry,
  type ChallengeTriggerRect,
} from '../challenge-regions/types.ts';

export {
  CHALLENGE_CHAPTERS,
  type ChallengeChapter,
  type ChallengePoint,
  type ChallengePreviewEntry,
  type ChallengeTriggerRect,
};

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
      const { id, x, y, width, height } = item;
      if (typeof id === 'string' && CHALLENGE_PREVIEW_ENTRIES.some(entry => entry.id === id)) continue;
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
  ...ACT1_2_ENTRIES,
  ...ACT3_5_ENTRIES,
  ...ACT6_8_ENTRIES,
  ...ACT9_ENTRIES,
  ...INTERNAL_ENTRIES,
];

export function challengePreviewEntry(idOrMapId: string): ChallengePreviewEntry | undefined {
  return (
    CHALLENGE_PREVIEW_ENTRIES.find(entry => entry.id === idOrMapId) ??
    CHALLENGE_PREVIEW_ENTRIES.find(entry => entry.mapId === idOrMapId)
  );
}

export function challengeEntriesForMap(mapId: string): readonly ChallengePreviewEntry[] {
  return CHALLENGE_PREVIEW_ENTRIES.filter(entry => entry.mapId === mapId);
}

export function challengeOppositeEntry(entry: ChallengePreviewEntry): ChallengePreviewEntry | undefined {
  if (entry.id.endsWith('A')) {
    const pairId = `${entry.id.slice(0, -1)}B`;
    return CHALLENGE_PREVIEW_ENTRIES.find(candidate => candidate.id === pairId);
  }
  if (entry.id.endsWith('B')) {
    const pairId = `${entry.id.slice(0, -1)}A`;
    return CHALLENGE_PREVIEW_ENTRIES.find(candidate => candidate.id === pairId);
  }
  return CHALLENGE_PREVIEW_ENTRIES.find(candidate => candidate.mapId === entry.targetMapId);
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
