import Phaser from 'phaser';
import {
  WEATHER_EFFECTS,
  WEATHER_TUNING_DEFAULTS,
  WEATHER_TUNING_RANGES,
  type WeatherEffectDefinition,
  type WeatherNumericTuningKey,
  type WeatherPreviewKind,
  type WeatherTuning,
} from './weather-model.ts';
import { createWeatherPreview, type WeatherPreviewHandle } from './weather-preview.ts';

interface MapReference {
  id: string;
  name: string;
  file: string;
}

interface WorldIndex {
  maps?: MapReference[];
}

interface MapDocument {
  width: number;
  height: number;
  ground: string;
  canopy: string;
}

interface MapAsset {
  key: string;
  label: string;
  width: number;
  height: number;
  groundImage: HTMLImageElement;
  canopyImage: HTMLImageElement;
  groundKey: string;
  canopyKey: string;
}

interface BackgroundLayer {
  width: number;
  height: number;
  ground: Phaser.GameObjects.Image;
  canopy: Phaser.GameObjects.Image;
}

interface SliderRow {
  row: HTMLLabelElement;
  input: HTMLInputElement;
  output: HTMLOutputElement;
}

interface ToggleRow {
  row: HTMLLabelElement;
  input: HTMLInputElement;
}

const MAP_TARGETS = [
  { key: 'meadow', label: '草原', needle: '草原' },
  { key: 'shadow-camp', label: '黑暗骑士团营地', needle: '黑暗骑士团营地' },
  { key: 'mist-forest', label: '浓雾森林', needle: '浓雾森林' },
  { key: 'snowfield', label: '雪原', needle: '雪原' },
] as const;

const SLIDER_FIELDS = [
  { field: 'intensity', label: '强度' },
  { field: 'scale', label: '大小' },
  { field: 'opacity', label: '不透明度' },
  { field: 'wind', label: '风力' },
  { field: 'fallSpeed', label: '下落速度' },
] as const;

let selectedEffect: WeatherPreviewKind = 'fog';
let selectedBackground = 'solid';
let previewHandle: WeatherPreviewHandle | null = null;
let applyBackground: (() => void) | null = null;
let loadedMaps: readonly MapAsset[] = [];
const tuning: WeatherTuning = { ...WEATHER_TUNING_DEFAULTS };
const effectButtons = new Map<WeatherPreviewKind, HTMLButtonElement>();
const sliderRows = new Map<WeatherNumericTuningKey, SliderRow>();
let splashToggleRow: ToggleRow | null = null;
let snowMeltToggleRow: ToggleRow | null = null;
const loadErrors: string[] = [];

class WeatherPreviewScene extends Phaser.Scene {
  private readonly mapAssets: readonly MapAsset[];
  private readonly layers = new Map<string, BackgroundLayer>();

  constructor(mapAssets: readonly MapAsset[]) {
    super('weather-workbench');
    this.mapAssets = mapAssets;
  }

  create(): void {
    this.addMapTextures();
    this.createBackgroundLayers();
    applyBackground = () => this.applySelectedBackground();
    this.applySelectedBackground();
    try {
      previewHandle = createWeatherPreview(this, this.scale.width, this.scale.height);
      previewHandle.setEffect(selectedEffect, tuning);
    } catch (error) {
      reportLoadError(`天气预览初始化失败：${describeError(error)}`);
    }
    this.scale.on(Phaser.Scale.Events.RESIZE, this.handleResize, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.handleResize, this);
      previewHandle?.destroy();
      previewHandle = null;
      applyBackground = null;
    });
    refreshStatus();
  }

  override update(_time: number, delta: number): void {
    previewHandle?.update(delta);
  }

  private addMapTextures(): void {
    for (const map of this.mapAssets) {
      if (!this.textures.exists(map.groundKey)) {
        this.textures.addImage(map.groundKey, map.groundImage);
      }
      if (!this.textures.exists(map.canopyKey)) {
        this.textures.addImage(map.canopyKey, map.canopyImage);
      }
    }
  }

  private createBackgroundLayers(): void {
    for (const map of this.mapAssets) {
      if (!this.textures.exists(map.groundKey) || !this.textures.exists(map.canopyKey)) continue;
      const ground = this.add.image(0, 0, map.groundKey)
        .setOrigin(0.5)
        .setDepth(0)
        .setVisible(false);
      const canopy = this.add.image(0, 0, map.canopyKey)
        .setOrigin(0.5)
        .setDepth(50)
        .setVisible(false);
      this.layers.set(map.key, { width: map.width, height: map.height, ground, canopy });
    }
  }

  private applySelectedBackground(): void {
    const width = Math.max(1, this.scale.width);
    const height = Math.max(1, this.scale.height);
    for (const [key, layer] of this.layers) {
      const active = key === selectedBackground;
      layer.ground.setVisible(active);
      layer.canopy.setVisible(active);
      if (!active) continue;
      const scale = Math.max(width / layer.width, height / layer.height);
      layer.ground.setScale(scale).setPosition(width / 2, height / 2);
      layer.canopy.setScale(scale).setPosition(width / 2, height / 2);
    }
  }

  private handleResize(gameSize: Phaser.Structs.Size): void {
    this.applySelectedBackground();
    previewHandle?.resize(gameSize.width, gameSize.height);
  }
}

function requiredElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`缺少页面元素 #${id}`);
  return element as T;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function effectDefinition(kind: WeatherPreviewKind): WeatherEffectDefinition {
  const definition = WEATHER_EFFECTS.find(effect => effect.id === kind);
  if (!definition) throw new Error(`未知天气效果：${kind}`);
  return definition;
}

function formatTuning(field: WeatherNumericTuningKey, value: number): string {
  switch (field) {
    case 'scale': return `${value.toFixed(2)}×`;
    case 'opacity': return `${Math.round(value)}%`;
    default: return String(Math.round(value));
  }
}

function reportLoadError(message: string): void {
  if (!loadErrors.includes(message)) loadErrors.push(message);
  refreshStatus();
}

function refreshStatus(): void {
  const status = document.getElementById('status');
  if (!status) return;
  const backgroundLabel = selectedBackground === 'solid'
    ? '纯色深灰'
    : loadedMaps.find(map => map.key === selectedBackground)?.label ?? selectedBackground;
  const parts = [`当前预览：${effectDefinition(selectedEffect).label}`, `背景：${backgroundLabel}`];
  if (loadErrors.length) parts.push(loadErrors.join('；'));
  status.textContent = parts.join('｜');
  status.classList.toggle('error', loadErrors.length > 0);
}

function rebuildPreview(): void {
  if (!previewHandle) return;
  try {
    previewHandle.setEffect(selectedEffect, tuning);
  } catch (error) {
    reportLoadError(`天气预览切换失败：${describeError(error)}`);
  }
}

function renderEffectButtons(): void {
  const originalHost = requiredElement<HTMLDivElement>('original-effects');
  const prototypeHost = requiredElement<HTMLDivElement>('prototype-effects');
  for (const definition of WEATHER_EFFECTS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'effect-button';
    button.dataset.effect = definition.id;
    button.title = definition.description;
    button.setAttribute('aria-pressed', String(definition.id === selectedEffect));
    button.append(makeTextSpan(definition.label));
    if (definition.group === 'prototype') {
      const badge = makeTextSpan('未接入');
      badge.className = 'effect-badge';
      button.append(badge);
    }
    button.addEventListener('click', () => selectEffect(definition.id));
    effectButtons.set(definition.id, button);
    (definition.group === 'original' ? originalHost : prototypeHost).append(button);
  }
}

function makeTextSpan(text: string): HTMLSpanElement {
  const span = document.createElement('span');
  span.textContent = text;
  return span;
}

function createToggleRow(
  field: 'rainSplash' | 'snowMelt',
  label: string,
  checked: boolean,
  onChange: (checked: boolean) => void,
): ToggleRow {
  const row = document.createElement('label');
  row.className = 'toggle-field';
  row.dataset.field = field;
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = checked;
  input.addEventListener('change', () => onChange(input.checked));
  row.append(makeTextSpan(label), input);
  return { row, input };
}

function buildSliders(): void {
  const host = requiredElement<HTMLDivElement>('tuning-sliders');
  for (const { field, label } of SLIDER_FIELDS) {
    const range = WEATHER_TUNING_RANGES[field];
    const row = document.createElement('label');
    row.className = 'slider-field';
    row.dataset.field = field;
    const heading = document.createElement('span');
    heading.className = 'slider-heading';
    const output = document.createElement('output');
    output.textContent = formatTuning(field, tuning[field]);
    heading.append(makeTextSpan(label), output);
    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(range.min);
    input.max = String(range.max);
    input.step = String(range.step);
    input.value = String(tuning[field]);
    input.addEventListener('input', () => handleTuningInput(field, Number(input.value)));
    row.append(heading, input);
    host.append(row);
    sliderRows.set(field, { row, input, output });
  }
  splashToggleRow = createToggleRow('rainSplash', '地面溅射', tuning.rainSplash, (checked) => {
    tuning.rainSplash = checked;
    previewHandle?.setTuning(tuning);
  });
  host.append(splashToggleRow.row);

  snowMeltToggleRow = createToggleRow('snowMelt', '落地轻融', tuning.snowMelt, (checked) => {
    tuning.snowMelt = checked;
    previewHandle?.setTuning(tuning);
  });
  host.append(snowMeltToggleRow.row);

  updateSliderVisibility(effectDefinition(selectedEffect));
}

function handleTuningInput(field: WeatherNumericTuningKey, value: number): void {
  tuning[field] = value;
  const row = sliderRows.get(field);
  if (row) row.output.textContent = formatTuning(field, value);
  previewHandle?.setTuning(tuning);
}

function selectEffect(kind: WeatherPreviewKind): void {
  selectedEffect = kind;
  for (const [id, button] of effectButtons) {
    button.setAttribute('aria-pressed', String(id === kind));
  }
  updateSliderVisibility(effectDefinition(kind));
  rebuildPreview();
  refreshStatus();
}

function updateSliderVisibility(definition: WeatherEffectDefinition): void {
  const windRow = sliderRows.get('wind');
  if (windRow) windRow.row.hidden = !definition.supportsWind;
  const fallSpeedRow = sliderRows.get('fallSpeed');
  if (fallSpeedRow) fallSpeedRow.row.hidden = !definition.supportsFallSpeed;
  if (splashToggleRow) splashToggleRow.row.hidden = !definition.supportsSplash;
  if (snowMeltToggleRow) snowMeltToggleRow.row.hidden = !definition.supportsSnowMelt;
}

function resetTuning(): void {
  Object.assign(tuning, WEATHER_TUNING_DEFAULTS);
  for (const [field, row] of sliderRows) {
    const value = tuning[field];
    row.input.value = String(value);
    row.output.textContent = formatTuning(field, value);
  }
  if (splashToggleRow) splashToggleRow.input.checked = tuning.rainSplash;
  if (snowMeltToggleRow) snowMeltToggleRow.input.checked = tuning.snowMelt;
  rebuildPreview();
}

async function readJson<T>(path: string): Promise<T> {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path} 返回 ${response.status}`);
  return await response.json() as T;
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

async function loadMapAsset(world: WorldIndex, target: typeof MAP_TARGETS[number]): Promise<MapAsset> {
  const reference = world.maps?.find(map => map.name.includes(target.needle));
  if (!reference) throw new Error(`找不到名称包含「${target.needle}」的地图`);
  const document = await readJson<MapDocument>(`/${reference.file}`);
  const [groundImage, canopyImage] = await Promise.all([
    loadImage(`/${document.ground}`),
    loadImage(`/${document.canopy}`),
  ]);
  return {
    key: target.key,
    label: target.label,
    width: document.width,
    height: document.height,
    groundImage,
    canopyImage,
    groundKey: `weather-map-${target.key}-ground`,
    canopyKey: `weather-map-${target.key}-canopy`,
  };
}

async function loadMaps(): Promise<MapAsset[]> {
  let world: WorldIndex;
  try {
    world = await readJson<WorldIndex>('/content/world.json');
  } catch (error) {
    reportLoadError(`读取世界地图清单失败：${describeError(error)}`);
    return [];
  }
  const settled = await Promise.allSettled(MAP_TARGETS.map(target => loadMapAsset(world, target)));
  const maps: MapAsset[] = [];
  for (let index = 0; index < settled.length; index++) {
    const result = settled[index]!;
    if (result.status === 'fulfilled') {
      maps.push(result.value);
    } else {
      reportLoadError(`${MAP_TARGETS[index]!.label}背景加载失败：${describeError(result.reason)}`);
    }
  }
  return maps;
}

function populateBackgroundSelect(maps: readonly MapAsset[]): void {
  const select = requiredElement<HTMLSelectElement>('background-select');
  select.replaceChildren();
  for (const map of maps) {
    const option = document.createElement('option');
    option.value = map.key;
    option.textContent = map.label;
    select.append(option);
  }
  const solid = document.createElement('option');
  solid.value = 'solid';
  solid.textContent = '纯色深灰';
  select.append(solid);
  if (maps.length) selectedBackground = maps[0]!.key;
  select.value = selectedBackground;
  select.addEventListener('change', () => {
    selectedBackground = select.value;
    applyBackground?.();
    refreshStatus();
  });
}

function startGame(maps: readonly MapAsset[]): void {
  const stage = requiredElement<HTMLDivElement>('weather-stage');
  const width = Math.max(320, Math.round(stage.clientWidth || 800));
  const height = Math.max(240, Math.round(stage.clientHeight || 480));
  try {
    const game = new Phaser.Game({
      type: Phaser.WEBGL,
      parent: stage,
      width,
      height,
      transparent: false,
      backgroundColor: '#202622',
      pixelArt: true,
      roundPixels: true,
      antialias: false,
      banner: false,
      audio: { noAudio: true },
      scale: { mode: Phaser.Scale.NONE },
      fps: { target: 60 },
      scene: new WeatherPreviewScene(maps),
    });
    let lastWidth = width;
    let lastHeight = height;
    const observer = new ResizeObserver(() => {
      const nextWidth = Math.max(1, Math.round(stage.clientWidth));
      const nextHeight = Math.max(1, Math.round(stage.clientHeight));
      if (nextWidth === lastWidth && nextHeight === lastHeight) return;
      lastWidth = nextWidth;
      lastHeight = nextHeight;
      game.scale.resize(nextWidth, nextHeight);
    });
    observer.observe(stage);
    window.addEventListener('pagehide', () => {
      observer.disconnect();
      game.destroy(true);
    });
  } catch (error) {
    reportLoadError(`Phaser 预览启动失败：${describeError(error)}`);
  }
}

async function boot(): Promise<void> {
  try {
    renderEffectButtons();
    buildSliders();
    requiredElement<HTMLButtonElement>('reset-tuning').addEventListener('click', resetTuning);
  } catch (error) {
    reportLoadError(`页面初始化失败：${describeError(error)}`);
    return;
  }
  loadedMaps = await loadMaps();
  populateBackgroundSelect(loadedMaps);
  refreshStatus();
  startGame(loadedMaps);
}

void boot();
