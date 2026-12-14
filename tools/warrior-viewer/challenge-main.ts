import { PROP_ATLAS_BY_KEY, PROP_ATLAS_PAGES, type PropAtlasPage } from '../../src/generated/prop-atlas.ts';
import {
  CHALLENGE_PREVIEW_ENTRIES,
  challengePreviewEntry,
  featureOrigin,
  focusCrop,
  groupExitClusters,
  sortMapFeatures,
  type ChallengeCropRect,
  type ChallengeMapFeature,
  type ChallengePreviewEntry,
  type ChallengeTriggerRect,
  type ExitCluster,
} from './challenge-model.ts';

type PreviewMode = 'original' | 'challenge' | 'compare';
type ViewScope = 'focus' | 'full';

interface LoadedTexture {
  readonly ground: HTMLImageElement;
  readonly canopy: HTMLImageElement;
  readonly width: number;
  readonly height: number;
}

interface AtlasFrameRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

interface LoadedPropAtlasPage {
  readonly image: HTMLImageElement;
  readonly frames: ReadonlyMap<string, AtlasFrameRect>;
}

interface ChallengeMapSceneData {
  readonly columns: number;
  readonly rows: number;
  readonly blocked: readonly boolean[];
  readonly water: readonly number[];
  readonly exits: readonly ChallengeTriggerRect[];
  readonly exitClusters: readonly ExitCluster[];
  readonly features: readonly ChallengeMapFeature[];
}

interface LoadedMapBundle {
  readonly original: LoadedTexture;
  readonly challenge: LoadedTexture;
  readonly scene: ChallengeMapSceneData;
}

const CANVAS_WIDTH = 960;
const CANVAS_HEIGHT = 600;
const PROP_ATLAS_PAGE_BY_KEY = new Map<string, PropAtlasPage>(
  PROP_ATLAS_PAGES.map(page => [page.key, page]),
);

let selectedMapId = initialMapId();
let previewMode: PreviewMode = 'challenge';
let viewScope: ViewScope = 'focus';
let compareSplit = 50;
let showFeatures = true;
let showMarkers = true;
let loadToken = 0;

const bundleCache = new Map<string, LoadedMapBundle>();
const propAtlasCache = new Map<string, Promise<LoadedPropAtlasPage>>();
const loadedPropAtlases = new Map<string, LoadedPropAtlasPage>();
const mapButtons = new Map<string, HTMLButtonElement>();
let loadedBundle: LoadedMapBundle | null = null;
let loadError = '';
const mapCanvas = requiredElement<HTMLCanvasElement>('challenge-canvas');
const canvasContext = mapCanvas.getContext('2d');

function requiredElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`缺少页面元素 #${id}`);
  return element as T;
}

function initialMapId(): string {
  const hash = location.hash.replace(/^#/, '');
  if (hash && challengePreviewEntry(hash)) return hash;
  return CHALLENGE_PREVIEW_ENTRIES[0]!.mapId;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`图片加载失败：${url}`));
    image.src = url;
  });
}

async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`数据加载失败（${response.status}）：${url}`);
  return response.json();
}

function parseAtlasFrames(raw: unknown, url: string): Map<string, AtlasFrameRect> {
  if (!isRecord(raw) || !isRecord(raw.frames)) {
    throw new Error(`物件图集格式异常：${url}`);
  }
  const frames = new Map<string, AtlasFrameRect>();
  for (const [name, entry] of Object.entries(raw.frames)) {
    if (!isRecord(entry) || !isRecord(entry.frame)) continue;
    const { x, y, w, h } = entry.frame;
    if (typeof x === 'number' && typeof y === 'number' && typeof w === 'number' && typeof h === 'number') {
      frames.set(name, { x, y, w, h });
    }
  }
  return frames;
}

function parseMapSceneData(raw: unknown, mapId: string): ChallengeMapSceneData {
  if (!isRecord(raw) || typeof raw.columns !== 'number' || typeof raw.rows !== 'number' || !Array.isArray(raw.blocked)) {
    throw new Error(`地图数据格式异常：${mapId}`);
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
  return {
    columns: raw.columns,
    rows: raw.rows,
    blocked,
    water,
    exits,
    exitClusters: groupExitClusters(exits),
    features: sortMapFeatures(features),
  };
}

function loadPropAtlasPage(pageKey: string): Promise<LoadedPropAtlasPage> {
  const existing = propAtlasCache.get(pageKey);
  if (existing) return existing;
  const page = PROP_ATLAS_PAGE_BY_KEY.get(pageKey);
  if (!page) return Promise.reject(new Error(`未知地图物件图集页：${pageKey}`));
  const promise = Promise.all([
    loadImage(`/${page.file}`),
    fetchJson(`/${page.data}`),
  ]).then(([image, rawFrames]) => {
    const loaded: LoadedPropAtlasPage = {
      image,
      frames: parseAtlasFrames(rawFrames, `/${page.data}`),
    };
    loadedPropAtlases.set(pageKey, loaded);
    return loaded;
  }).catch(error => {
    propAtlasCache.delete(pageKey);
    throw error;
  });
  propAtlasCache.set(pageKey, promise);
  return promise;
}

async function loadTexture(dir: string): Promise<LoadedTexture> {
  const [ground, canopy] = await Promise.all([
    loadImage(`${dir}/ground.webp`),
    loadImage(`${dir}/canopy.webp`),
  ]);
  return {
    ground,
    canopy,
    width: ground.naturalWidth,
    height: ground.naturalHeight,
  };
}

async function loadMapBundle(mapId: string): Promise<LoadedMapBundle> {
  const cached = bundleCache.get(mapId);
  if (cached) return cached;
  const [original, challenge, rawMap] = await Promise.all([
    loadTexture(`/assets/maps/${mapId}`),
    loadTexture(`/assets/challenge/maps/${mapId}`),
    fetchJson(`/content/maps/${mapId}.json`),
  ]);
  const scene = parseMapSceneData(rawMap, mapId);
  const pageKeys = new Set<string>();
  for (const feature of scene.features) {
    const ref = PROP_ATLAS_BY_KEY[feature.texture];
    if (ref) pageKeys.add(ref.key);
  }
  await Promise.all([...pageKeys].map(loadPropAtlasPage));
  const bundle: LoadedMapBundle = { original, challenge, scene };
  bundleCache.set(mapId, bundle);
  return bundle;
}

function activeEntry(): ChallengePreviewEntry {
  return challengePreviewEntry(selectedMapId) ?? CHALLENGE_PREVIEW_ENTRIES[0]!;
}

function refreshStatus(): void {
  const status = requiredElement<HTMLParagraphElement>('status');
  const entry = activeEntry();
  status.classList.toggle('error', Boolean(loadError));
  if (loadError) {
    status.textContent = `加载失败：${loadError}`;
    return;
  }
  const modeLabel = previewMode === 'original'
    ? '原地图'
    : previewMode === 'challenge'
      ? '挑战模式覆盖贴图'
      : `原图与覆盖贴图对比（${compareSplit}%）`;
  status.textContent = `当前预览：${entry.mapName} · ${entry.doorType} · ${modeLabel}`;
}

function renderMapList(): void {
  const host = requiredElement<HTMLElement>('map-list');
  host.replaceChildren();
  mapButtons.clear();
  for (const entry of CHALLENGE_PREVIEW_ENTRIES) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'challenge-map-button';
    button.dataset.mapId = entry.mapId;
    const name = document.createElement('strong');
    name.textContent = entry.mapName;
    const sub = document.createElement('span');
    sub.className = 'challenge-map-sub';
    sub.textContent = entry.link.split('（')[0]!;
    const badge = document.createElement('span');
    badge.className = 'challenge-map-badge';
    badge.textContent = entry.doorType;
    button.append(name, sub, badge);
    button.addEventListener('click', () => selectMap(entry.mapId));
    mapButtons.set(entry.mapId, button);
    host.append(button);
  }
  requiredElement('map-count').textContent = `${CHALLENGE_PREVIEW_ENTRIES.length} 张`;
  syncMapSelection();
}

function syncMapSelection(): void {
  for (const [mapId, button] of mapButtons) {
    button.setAttribute('aria-pressed', String(mapId === selectedMapId));
  }
}

function updateDetails(entry: ChallengePreviewEntry): void {
  requiredElement('detail-map').textContent = entry.mapName;
  requiredElement('detail-type').textContent = entry.doorType;
  requiredElement('detail-link').textContent = entry.link;
  requiredElement('detail-wall').textContent = entry.wall;
  requiredElement('detail-trigger').textContent = `(${entry.trigger.x}, ${entry.trigger.y}, ${entry.trigger.width}, ${entry.trigger.height})`;
  requiredElement('detail-spawn').textContent = `(${entry.spawn.x}, ${entry.spawn.y})`;
  requiredElement('detail-summary').textContent = entry.summary;
  requiredElement('detail-source').textContent = `public/assets/maps/${entry.mapId}/`;
  requiredElement('detail-variant').textContent = `public/assets/challenge/maps/${entry.mapId}/`;
}

function selectMap(mapId: string): void {
  if (!challengePreviewEntry(mapId)) return;
  selectedMapId = mapId;
  if (location.hash !== `#${mapId}`) history.replaceState(null, '', `#${mapId}`);
  syncMapSelection();
  updateDetails(activeEntry());
  void reloadSelected();
}

async function reloadSelected(): Promise<void> {
  const token = ++loadToken;
  const entry = activeEntry();
  loadError = '';
  loadedBundle = null;
  refreshStatus();
  updateDetails(entry);
  try {
    const bundle = await loadMapBundle(entry.mapId);
    if (token !== loadToken) return;
    loadedBundle = bundle;
    draw();
    refreshStatus();
  } catch (error) {
    if (token !== loadToken) return;
    loadError = describeError(error);
    loadedBundle = null;
    draw();
    refreshStatus();
  }
}

function compositeOperationOf(blend: string): GlobalCompositeOperation {
  switch (blend) {
    case 'add': return 'lighter';
    case 'screen': return 'screen';
    case 'multiply': return 'multiply';
    case 'color-dodge': return 'color-dodge';
    default: return 'source-over';
  }
}

function drawMapFeatures(ctx: CanvasRenderingContext2D, features: readonly ChallengeMapFeature[]): void {
  for (const feature of features) {
    const ref = PROP_ATLAS_BY_KEY[feature.texture];
    if (!ref) continue;
    const atlas = loadedPropAtlases.get(ref.key);
    const frame = atlas?.frames.get(ref.frame);
    if (!atlas || !frame) continue;
    const { x: left, y: top } = featureOrigin(feature);
    ctx.save();
    ctx.globalCompositeOperation = compositeOperationOf(feature.blend);
    if (feature.flip) {
      ctx.translate(left + frame.w, top);
      ctx.scale(-1, 1);
      ctx.drawImage(atlas.image, frame.x, frame.y, frame.w, frame.h, 0, 0, frame.w, frame.h);
    } else {
      ctx.drawImage(atlas.image, frame.x, frame.y, frame.w, frame.h, left, top, frame.w, frame.h);
    }
    ctx.restore();
  }
}

interface DrawTransform {
  readonly mapWidth: number;
  readonly mapHeight: number;
  readonly draw: (texture: LoadedTexture, features: readonly ChallengeMapFeature[]) => void;
  readonly project: (x: number, y: number) => { x: number; y: number };
  readonly scale: number;
}

function createDrawTransform(width: number, height: number, entry: ChallengePreviewEntry): DrawTransform {
  const ctx = canvasContext;
  if (!ctx) throw new Error('画布初始化失败');

  const drawScene = (
    texture: LoadedTexture,
    features: readonly ChallengeMapFeature[],
    translateX: number,
    translateY: number,
    scale: number,
  ): void => {
    ctx.save();
    ctx.translate(translateX, translateY);
    ctx.scale(scale, scale);
    ctx.beginPath();
    ctx.rect(0, 0, width, height);
    ctx.clip();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(texture.ground, 0, 0);
    if (showFeatures) drawMapFeatures(ctx, features);
    ctx.drawImage(texture.canopy, 0, 0);
    ctx.restore();
  };

  if (viewScope === 'full') {
    const scale = Math.min(CANVAS_WIDTH / width, CANVAS_HEIGHT / height);
    const drawWidth = width * scale;
    const drawHeight = height * scale;
    const offsetX = (CANVAS_WIDTH - drawWidth) / 2;
    const offsetY = (CANVAS_HEIGHT - drawHeight) / 2;
    return {
      mapWidth: width,
      mapHeight: height,
      scale,
      draw(texture, features) {
        drawScene(texture, features, offsetX, offsetY, scale);
      },
      project(x, y) {
        return { x: offsetX + x * scale, y: offsetY + y * scale };
      },
    };
  }

  const crop: ChallengeCropRect = focusCrop(width, height, entry.trigger, CANVAS_WIDTH / CANVAS_HEIGHT);
  const scale = CANVAS_WIDTH / crop.width;
  return {
    mapWidth: width,
    mapHeight: height,
    scale,
    draw(texture, features) {
      drawScene(texture, features, -crop.x * scale, -crop.y * scale, scale);
    },
    project(x, y) {
      return { x: (x - crop.x) * scale, y: (y - crop.y) * scale };
    },
  };
}

function drawMarkerLabel(text: string, x: number, y: number, color: string): void {
  const ctx = canvasContext;
  if (!ctx) return;
  ctx.font = '13px "PingFang SC", "Microsoft YaHei", sans-serif';
  const metrics = ctx.measureText(text);
  const paddingX = 5;
  const boxWidth = metrics.width + paddingX * 2;
  const boxHeight = 20;
  ctx.fillStyle = 'rgba(10, 14, 14, 0.78)';
  ctx.fillRect(x, y, boxWidth, boxHeight);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, boxWidth - 1, boxHeight - 1);
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + paddingX, y + boxHeight / 2 + 1);
}

function drawExistingExits(transform: DrawTransform, clusters: readonly ExitCluster[]): void {
  const ctx = canvasContext;
  if (!ctx) return;
  let labeled = false;
  ctx.save();
  for (const cluster of clusters) {
    const clusterTopLeft = transform.project(cluster.bounds.x, cluster.bounds.y);
    const clusterBottomRight = transform.project(
      cluster.bounds.x + cluster.bounds.width,
      cluster.bounds.y + cluster.bounds.height,
    );
    const visible =
      clusterBottomRight.x >= 0 &&
      clusterTopLeft.x <= CANVAS_WIDTH &&
      clusterBottomRight.y >= 0 &&
      clusterTopLeft.y <= CANVAS_HEIGHT;
    if (!visible) continue;
    for (const exit of cluster.rects) {
      const topLeft = transform.project(exit.x, exit.y);
      const bottomRight = transform.project(exit.x + exit.width, exit.y + exit.height);
      const rectWidth = bottomRight.x - topLeft.x;
      const rectHeight = bottomRight.y - topLeft.y;
      ctx.fillStyle = 'rgba(85, 224, 125, 0.14)';
      ctx.fillRect(topLeft.x, topLeft.y, rectWidth, rectHeight);
      ctx.strokeStyle = '#55e07d';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(topLeft.x, topLeft.y, rectWidth, rectHeight);
    }
    ctx.setLineDash([]);
    if (!labeled) {
      const labelX = Math.min(Math.max(8, clusterTopLeft.x), CANVAS_WIDTH - 64);
      const labelY = clusterTopLeft.y > 26
        ? clusterTopLeft.y - 24
        : Math.min(CANVAS_HEIGHT - 24, clusterBottomRight.y + 4);
      drawMarkerLabel('原出口', labelX, labelY, '#7ef0a0');
      labeled = true;
    }
  }
  ctx.restore();
}

function drawMarkers(
  transform: DrawTransform,
  entry: ChallengePreviewEntry,
  exitClusters: readonly ExitCluster[],
): void {
  const ctx = canvasContext;
  if (!ctx) return;
  drawExistingExits(transform, exitClusters);

  const topLeft = transform.project(entry.trigger.x, entry.trigger.y);
  const bottomRight = transform.project(
    entry.trigger.x + entry.trigger.width,
    entry.trigger.y + entry.trigger.height,
  );
  const rectX = topLeft.x;
  const rectY = topLeft.y;
  const rectWidth = bottomRight.x - topLeft.x;
  const rectHeight = bottomRight.y - topLeft.y;
  ctx.save();
  ctx.fillStyle = 'rgba(255, 95, 216, 0.15)';
  ctx.fillRect(rectX, rectY, rectWidth, rectHeight);
  ctx.strokeStyle = '#ff5fd8';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([8, 5]);
  ctx.strokeRect(rectX, rectY, rectWidth, rectHeight);
  ctx.setLineDash([]);
  const triggerLabelX = Math.min(Math.max(8, rectX), CANVAS_WIDTH - 78);
  const triggerLabelY = rectY > 26 ? rectY - 24 : Math.min(CANVAS_HEIGHT - 24, rectY + rectHeight + 4);
  drawMarkerLabel('触发区', triggerLabelX, triggerLabelY, '#ff8fe4');

  const spawn = transform.project(entry.spawn.x, entry.spawn.y);
  ctx.strokeStyle = '#7cf0ff';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(spawn.x, spawn.y, 9, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(spawn.x - 14, spawn.y);
  ctx.lineTo(spawn.x + 14, spawn.y);
  ctx.moveTo(spawn.x, spawn.y - 14);
  ctx.lineTo(spawn.x, spawn.y + 14);
  ctx.stroke();
  const spawnLabelX = Math.min(Math.max(8, spawn.x + 14), CANVAS_WIDTH - 56);
  const spawnLabelY = Math.min(Math.max(8, spawn.y - 10), CANVAS_HEIGHT - 22);
  drawMarkerLabel('落点', spawnLabelX, spawnLabelY, '#8ff4ff');
  ctx.restore();
}

function draw(): void {
  const ctx = canvasContext;
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#111513';
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  const entry = activeEntry();
  if (!loadedBundle) {
    ctx.fillStyle = '#c8d0c8';
    ctx.font = '16px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(loadError ? `加载失败：${loadError}` : '正在加载地图贴图…', 24, CANVAS_HEIGHT / 2);
    return;
  }
  const width = loadedBundle.original.width;
  const height = loadedBundle.original.height;
  const { features, exitClusters } = loadedBundle.scene;
  const transform = createDrawTransform(width, height, entry);
  ctx.save();
  if (previewMode === 'original') {
    transform.draw(loadedBundle.original, features);
  } else if (previewMode === 'challenge') {
    transform.draw(loadedBundle.challenge, features);
  } else {
    transform.draw(loadedBundle.original, features);
    const splitX = Math.round((CANVAS_WIDTH * compareSplit) / 100);
    ctx.save();
    ctx.beginPath();
    ctx.rect(splitX, 0, CANVAS_WIDTH - splitX, CANVAS_HEIGHT);
    ctx.clip();
    transform.draw(loadedBundle.challenge, features);
    ctx.restore();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(splitX, 0);
    ctx.lineTo(splitX, CANVAS_HEIGHT);
    ctx.stroke();
    ctx.fillStyle = 'rgba(10, 14, 14, 0.78)';
    ctx.fillRect(8, 8, 92, 24);
    ctx.fillStyle = '#eef2ec';
    ctx.font = '12px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('左：原图', 16, 20);
    if (CANVAS_WIDTH - splitX > 116) ctx.fillText('右：挑战模式', splitX + 10, 20);
  }
  ctx.restore();
  if (showMarkers) drawMarkers(transform, entry, exitClusters);
}

function setMode(mode: PreviewMode): void {
  previewMode = mode;
  for (const button of requiredElement('mode-buttons').querySelectorAll<HTMLButtonElement>('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
  }
  requiredElement<HTMLElement>('split-control').hidden = mode !== 'compare';
  draw();
  refreshStatus();
}

function bindControls(): void {
  for (const button of requiredElement('mode-buttons').querySelectorAll<HTMLButtonElement>('button')) {
    button.addEventListener('click', () => {
      const mode = button.dataset.mode;
      if (mode === 'original' || mode === 'challenge' || mode === 'compare') setMode(mode);
    });
  }
  requiredElement<HTMLInputElement>('compare-split').addEventListener('input', event => {
    compareSplit = Number((event.currentTarget as HTMLInputElement).value);
    draw();
    refreshStatus();
  });
  requiredElement<HTMLSelectElement>('view-mode').addEventListener('change', event => {
    const value = (event.currentTarget as HTMLSelectElement).value;
    viewScope = value === 'full' ? 'full' : 'focus';
    draw();
  });
  requiredElement<HTMLInputElement>('show-features').addEventListener('change', event => {
    showFeatures = (event.currentTarget as HTMLInputElement).checked;
    draw();
  });
  requiredElement<HTMLInputElement>('show-markers').addEventListener('change', event => {
    showMarkers = (event.currentTarget as HTMLInputElement).checked;
    draw();
  });
  window.addEventListener('hashchange', () => {
    const mapId = location.hash.replace(/^#/, '');
    if (mapId && challengePreviewEntry(mapId) && mapId !== selectedMapId) selectMap(mapId);
  });
}

renderMapList();
bindControls();
setMode(previewMode);
void reloadSelected();
