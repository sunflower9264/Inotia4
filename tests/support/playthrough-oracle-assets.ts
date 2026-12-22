import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ActorDefinition, ClipName, DialogueLine, Facing, WorldMap } from '../../src/domain/content.ts';
import type { PerformanceAction, StoryStage } from '../../src/domain/story-performance.ts';
import type { StoryNode } from '../../src/domain/story-graph.ts';

function isPerformanceAction(action: StoryNode['presentation'][number]): action is PerformanceAction {
  return action.type !== 'dialogue' && action.type !== 'choice' && action.type !== 'quest-popup';
}
import { CHARACTER_ATLAS_BY_FILE, CHARACTER_ATLAS_PAGES } from '../../src/generated/character-atlas.ts';
import { EFFECT_ATLAS_BY_FILE, EFFECT_ATLAS_PAGES } from '../../src/generated/effect-atlas.ts';
import type { OracleContent, OraclePresentationObservation } from './playthrough-oracle-types.ts';

const DEFAULT_PUBLIC_DIR = fileURLToPath(new URL('../../public/', import.meta.url));
const FACINGS: readonly Facing[] = ['north', 'south', 'east', 'west'];

function publicFileExists(content: OracleContent, file: string): boolean {
  if (!file) return false;
  const root = content.publicDir ?? DEFAULT_PUBLIC_DIR;
  return fs.existsSync(path.resolve(root, file));
}

function validateClipFile(content: OracleContent, clipName: string, clip: ActorDefinition['clips'][ClipName]): string[] {
  const failures: string[] = [];
  if (!clip) return [`缺少动作定义 ${clipName}`];
  if (!Number.isFinite(clip.frameWidth) || clip.frameWidth <= 0 || !Number.isFinite(clip.frameHeight) || clip.frameHeight <= 0) {
    failures.push(`${clipName} 帧尺寸无效`);
  }
  if (!Number.isInteger(clip.frames) || clip.frames < 1) failures.push(`${clipName} 帧数无效`);
  if (!Array.isArray(clip.layers) || clip.layers.length === 0) failures.push(`${clipName} 缺少图层`);
  for (const layer of clip.layers) {
    if (!layer.key) failures.push(`${clipName} 图层缺少图集 key`);
    if (!layer.file) continue;
    const atlas = CHARACTER_ATLAS_BY_FILE[layer.file];
    if (atlas) {
      if (atlas.pages.length < clip.frames) {
        failures.push(`${clipName} 图集帧不足：${layer.file} 需要 ${clip.frames} 帧，只映射 ${atlas.pages.length} 帧`);
      }
      for (const pageIndex of atlas.pages) {
        const page = CHARACTER_ATLAS_PAGES[pageIndex];
        if (!page) {
          failures.push(`${clipName} 图集页缺失：${layer.file} 页 ${pageIndex}`);
          continue;
        }
        if (!publicFileExists(content, page.file)) failures.push(`${clipName} 图集图片缺失：${page.file}`);
        if (!publicFileExists(content, page.data)) failures.push(`${clipName} 图集索引缺失：${page.data}`);
      }
    } else if (!publicFileExists(content, layer.file)) {
      failures.push(`${clipName} 图层文件缺失：${layer.file}`);
    }
  }
  return failures;
}

function validateEffect(content: OracleContent, effectName: string): string[] {
  const effect = content.world.storyEffects?.[effectName];
  const clip = effect?.clips.default;
  if (!clip) return [`特效缺失：${effectName}`];
  const failures: string[] = [];
  if (!Number.isInteger(clip.frames) || clip.frames < 1) failures.push(`特效 ${effectName} 帧数无效`);
  for (const layer of clip.layers) {
    if (!layer.key) failures.push(`特效 ${effectName} 图层缺少图集 key`);
    if (!layer.file) continue;
    const frames = EFFECT_ATLAS_BY_FILE[layer.file];
    if (frames) {
      if (frames.length < clip.frames) {
        failures.push(`特效 ${effectName} 图集帧不足：${layer.file} 需要 ${clip.frames} 帧，只映射 ${frames.length} 帧`);
      }
      for (const frame of frames.slice(0, clip.frames)) {
        const page = EFFECT_ATLAS_PAGES[frame.page];
        if (!page) {
          failures.push(`特效 ${effectName} 图集页缺失：${layer.file} 页 ${frame.page}`);
          continue;
        }
        if (!publicFileExists(content, page.file)) failures.push(`特效 ${effectName} 图集图片缺失：${page.file}`);
        if (!publicFileExists(content, page.data)) failures.push(`特效 ${effectName} 图集索引缺失：${page.data}`);
      }
    } else if (!publicFileExists(content, layer.file)) {
      failures.push(`特效 ${effectName} 图层文件缺失：${layer.file}`);
    }
  }
  return failures;
}

function validateWardrobePose(content: OracleContent, clipName: string): string[] {
  const poseId = content.wardrobe?.storyPoses?.[clipName];
  if (!poseId) return [`衣柜剧情姿态缺失：${clipName}`];
  const poses = content.wardrobe?.poses;
  if (poses && Object.keys(poses).length > 0) {
    return poses[poseId] ? [] : [`衣柜姿态定义缺失：${clipName} → ${poseId}`];
  }
  const file = `content/wardrobe/poses/${encodeURIComponent(poseId)}.json`;
  return publicFileExists(content, file) ? [] : [`衣柜姿态文件缺失：${file}`];
}

function validateClip(content: OracleContent, actor: ActorDefinition, clipName: ClipName): string[] {
  if (actor.clips[clipName]) return validateClipFile(content, `${actor.id}/${clipName}`, actor.clips[clipName]);
  const poseNames = new Set(['stand', 'fall-down', 'heavy-blow', 'recovery', 'lie-down', 'lie-side', 'sway', 'cry', 'look-around', 'pick-up', 'give', 'demon-lord-attack', 'demon-lord-skill', 'skill-2']);
  const baseName = clipName.replace(/-(north|south|east|west)$/, '');
  if (poseNames.has(baseName)) {
    const failures = validateWardrobePose(content, clipName);
    return failures.length === 0 ? [] : [`${actor.id} 缺少基础动作 ${clipName}，且衣柜姿态校验失败：${failures.join('；')}`];
  }
  return [`动作缺失：${actor.id}/${clipName}`];
}

function validateLine(content: OracleContent, line: DialogueLine): string[] {
  const failures: string[] = [];
  if (line.actor !== null && line.actor !== undefined && !content.world.actors[line.actor]) {
    failures.push(`对白人物缺失：${line.actor}`);
  }
  if (line.portrait) {
    const portrait = content.world.portraits[line.portrait];
    if (!portrait) failures.push(`对白立绘缺失：${line.portrait}`);
    else if (!publicFileExists(content, portrait.file)) failures.push(`对白立绘文件缺失：${portrait.file}`);
  }
  return failures;
}

interface CastLookup {
  actorByAlias: Map<string, string>;
}

function collectCastLookup(node: StoryNode): CastLookup {
  const actorByAlias = new Map<string, string>();
  const addStage = (stage: StoryStage) => {
    for (const member of stage.cast) actorByAlias.set(member.id, member.actor);
  };
  if (node.stage) addStage(node.stage);
  const visit = (action: PerformanceAction) => {
    if (action.type === 'stage') addStage(action);
    else if (action.type === 'parallel') for (const child of action.actions) visit(child);
  };
  for (const action of node.presentation) if (isPerformanceAction(action)) visit(action);
  return { actorByAlias };
}

function validateAction(content: OracleContent, action: PerformanceAction, cast: CastLookup, map: WorldMap | undefined): string[] {
  const failures: string[] = [];
  if (action.type === 'parallel') {
    for (const child of action.actions) failures.push(...validateAction(content, child, cast, map));
    return failures;
  }
  if (action.type === 'stage') {
    if (!content.maps.has(action.map)) failures.push(`舞台地图缺失：${action.map}`);
    for (const member of action.cast) {
      const actor = content.world.actors[member.actor];
      if (!actor) failures.push(`舞台人物资源缺失：${member.actor}`);
      else failures.push(...validateClip(content, actor, `idle-${member.facing}` as ClipName));
    }
    if (action.audio?.music && action.audio.music !== null && content.audio && !(action.audio.music in content.audio.music)) {
      failures.push(`舞台音乐缺失：${action.audio.music}`);
    }
    if (action.audio?.ambience && action.audio.ambience !== null && content.audio && !(action.audio.ambience in content.audio.effects)) {
      failures.push(`舞台环境音缺失：${action.audio.ambience}`);
    }
    return failures;
  }
  if (action.type === 'sound') {
    if (action.sound && content.audio && !(action.sound in content.audio.effects)) failures.push(`音效缺失：${action.sound}`);
    return failures;
  }
  if (action.type === 'music') {
    if (action.sound !== null && content.audio && !(action.sound in content.audio.music)) failures.push(`音乐缺失：${action.sound}`);
    return failures;
  }
  if (action.type === 'effect') {
    failures.push(...validateEffect(content, action.effect));
    return failures;
  }
  if (action.type === 'location-effect') {
    failures.push(...validateEffect(content, action.effect));
    if (!Number.isFinite(action.x) || !Number.isFinite(action.y)) failures.push('地图特效坐标无效');
    else if (map && (action.x < 0 || action.y < 0 || action.x >= map.width || action.y >= map.height)) {
      failures.push(`地图特效坐标越界：${action.effect}(${action.x},${action.y})`);
    }
    return failures;
  }
  if (!('target' in action)) return failures;
  const actorId = action.target === 'player' ? content.campaign.start.actor : cast.actorByAlias.get(action.target);
  const actor = actorId ? content.world.actors[actorId] : undefined;
  if (!actor) return failures;
  if (action.type === 'appear' || action.type === 'face') {
    failures.push(...validateClip(content, actor, `idle-${action.facing}` as ClipName));
  }
  if (action.type === 'walk') {
    for (const facing of FACINGS) {
      failures.push(...validateClip(content, actor, `walk-${facing}` as ClipName));
      failures.push(...validateClip(content, actor, `idle-${facing}` as ClipName));
    }
  }
  if (action.type === 'pose') {
    for (const facing of FACINGS) failures.push(...validateClip(content, actor, `${action.pose}-${facing}` as ClipName));
  }
  return failures;
}

export interface OracleAssetValidation {
  failures: string[];
}

/** 独立校验演出节点引用的立绘、动作、特效、音频、地图特效与 wardrobe.storyPoses。 */
export function validateOraclePresentationAssets(
  content: OracleContent,
  scope: NonNullable<OraclePresentationObservation['assetScope']> | undefined,
): OracleAssetValidation {
  if (!scope) return { failures: [] };
  const script = content.campaign.scripts[scope.script];
  if (!script) return { failures: [`剧情脚本缺失：${scope.script}`] };
  const nodes = scope.node ? script.nodes.filter(node => node.id === scope.node) : script.nodes;
  if (scope.node && nodes.length === 0) return { failures: [`剧情节点缺失：${scope.script}/${scope.node}`] };
  const failures: string[] = [];
  for (const node of nodes) {
    const cast = collectCastLookup(node);
    let map: WorldMap | undefined = node.stage ? content.maps.get(node.stage.map) : undefined;
    for (const action of node.presentation) {
      if (action.type === 'dialogue') failures.push(...validateLine(content, action));
      else if (action.type === 'choice') {
        for (const option of action.options) {
          for (const line of option.lines ?? []) failures.push(...validateLine(content, line));
        }
      } else if (action.type !== 'quest-popup') {
        if (action.type === 'stage') map = content.maps.get(action.map);
        failures.push(...validateAction(content, action, cast, map));
      }
    }
  }
  return { failures: [...new Set(failures)] };
}

export function validateObservedAssets(
  content: OracleContent,
  observed: OraclePresentationObservation['observedAssets'],
): string[] {
  if (!observed?.length) return [];
  const failures: string[] = [];
  for (const asset of observed) {
    if (!asset.key) failures.push(`资产观察缺少 key（${asset.kind}）`);
    if (!asset.resolved) failures.push(`资产无法解析：${asset.kind}:${asset.key}`);
    if (asset.kind === 'portrait') {
      const portrait = content.world.portraits[asset.key];
      if (!portrait) failures.push(`立绘目录缺失：${asset.key}`);
      else if (!publicFileExists(content, portrait.file)) failures.push(`立绘文件缺失：${portrait.file}`);
    } else if (asset.kind === 'effect' || asset.kind === 'location-effect') {
      if (!content.world.storyEffects?.[asset.key]) failures.push(`特效目录缺失：${asset.key}`);
      else failures.push(...validateEffect(content, asset.key));
    } else if (asset.kind === 'audio') {
      if (content.audio) {
        const known = asset.key in content.audio.music || asset.key in content.audio.effects;
        if (!known) failures.push(`音频目录缺失：${asset.key}`);
      }
    } else if (asset.kind === 'wardrobe-pose') {
      failures.push(...validateWardrobePose(content, asset.key));
    }
  }
  return failures;
}