import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import type { CostumePart, CostumePose, WardrobeCatalog } from '../../../../src/domain/wardrobe.ts';
import { SPEAR_HEAD_BUDGETS, SPEAR_SLICE_LAYOUTS } from './slice-contract.ts';
import type { PixelSliceSource } from './slice-contract.ts';
import {
  SPEAR_ACTION_RECIPES,
  SPEAR_ARMS_PRESETS,
  SPEAR_CYCLE_RECIPES,
  WEST_LEGS_PRESETS,
  getSpearSlicesForStyle,
} from './source.ts';
import type { SpearArmsPreset, SpearHeadPose, SpearHeadView, SpearInsertMode, SpearKeyframeSpec, SpearLegsPreset } from './source.ts';
import { SPEAR_WEAPON_STYLES, validatePixelGrid } from './weapons.ts';
import type { PixelPalette } from './weapons.ts';

const dir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(dir, '../../../..');

const OUTLINE_CHARS = new Set(['K', 'D']);
const TASSEL_CHARS = new Set(['P', 'R', 'r']);
const BLADE_CORE_PR_STYLE_IDS = new Set(['spear-style-11', 'spear-style-13', 'spear-style-14']);
const TASSEL_ONLY_STYLE_IDS = new Set([
  'spear-style-1',
  'spear-style-7',
  'spear-style-8',
  'spear-style-10',
  'spear-style-11',
  'spear-style-12',
  'spear-style-13',
  'spear-style-14',
]);

export interface SpearSliceVerificationReport {
  readonly checkedStyles: number;
  readonly totalPinholes: number;
  readonly totalDeadOutline: number;
  readonly totalExtraComponents: number;
  readonly failures: readonly string[];
}

interface SliceMetrics {
  readonly width: number;
  readonly height: number;
  readonly nonEmpty: number;
  readonly components: number;
  readonly deadOutlinePixels: number;
  readonly enclosedPinholes: number;
  readonly maxPairSpan: number;
  readonly tipRel: readonly [number, number];
  readonly buttRel: readonly [number, number];
}

export function analyzeSlice(slice: PixelSliceSource, expectedTipRel: readonly [number, number], expectedButtRel: readonly [number, number]): SliceMetrics {
  const height = slice.rows.length;
  const width = slice.rows[0]?.length ?? 0;
  const pts: [number, number][] = [];
  let deadOutlinePixels = 0;
  let enclosedPinholes = 0;

  for (let y = 0; y < height; y++) {
    const row = slice.rows[y]!;
    for (let x = 0; x < width; x++) {
      const ch = row[x]!;
      if (ch === '.') {
        if (x > 0 && x < width - 1 && y > 0 && y < height - 1) {
          const n = slice.rows[y - 1]![x]!;
          const s = slice.rows[y + 1]![x]!;
          const w = row[x - 1]!;
          const e = row[x + 1]!;
          if (n !== '.' && s !== '.' && w !== '.' && e !== '.') {
            enclosedPinholes++;
          }
        }
        continue;
      }
      pts.push([x, y]);
      if (OUTLINE_CHARS.has(ch)) {
        let hasMaterialNeighbor = false;
        for (let dy = -1; dy <= 1 && !hasMaterialNeighbor; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const ny = y + dy;
            const nx = x + dx;
            if (ny < 0 || ny >= height || nx < 0 || nx >= width) continue;
            const nch = slice.rows[ny]![nx]!;
            if (nch !== '.' && !OUTLINE_CHARS.has(nch)) {
              hasMaterialNeighbor = true;
              break;
            }
          }
        }
        if (!hasMaterialNeighbor) deadOutlinePixels++;
      }
    }
  }

  const visited = new Uint8Array(width * height);
  let components = 0;
  for (const [sx, sy] of pts) {
    const startIdx = sy * width + sx;
    if (visited[startIdx]) continue;
    components++;
    const stack: [number, number][] = [[sx, sy]];
    visited[startIdx] = 1;
    while (stack.length > 0) {
      const [cx, cy] = stack.pop()!;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
          const nIdx = ny * width + nx;
          if (visited[nIdx] || slice.rows[ny]![nx] === '.') continue;
          visited[nIdx] = 1;
          stack.push([nx, ny]);
        }
      }
    }
  }

  let maxPairSpan = 0;
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      const d = Math.hypot(pts[i]![0] - pts[j]![0], pts[i]![1] - pts[j]![1]);
      if (d > maxPairSpan) maxPairSpan = d;
    }
  }

  const axisX = expectedTipRel[0] - expectedButtRel[0];
  const axisY = expectedTipRel[1] - expectedButtRel[1];
  let bestTip = pts[0] ?? [slice.anchorX, slice.anchorY];
  let bestButt = pts[0] ?? [slice.anchorX, slice.anchorY];
  let maxProj = -Infinity;
  let minProj = Infinity;
  for (const [px, py] of pts) {
    const rx = px - slice.anchorX;
    const ry = py - slice.anchorY;
    const proj = rx * axisX + ry * axisY;
    if (proj > maxProj) {
      maxProj = proj;
      bestTip = [px, py];
    }
    if (proj < minProj) {
      minProj = proj;
      bestButt = [px, py];
    }
  }

  return {
    width,
    height,
    nonEmpty: pts.length,
    components,
    deadOutlinePixels,
    enclosedPinholes,
    maxPairSpan,
    tipRel: [bestTip[0] - slice.anchorX, bestTip[1] - slice.anchorY],
    buttRel: [bestButt[0] - slice.anchorX, bestButt[1] - slice.anchorY],
  };
}

export interface TipAndShaftProfile {
  readonly tip4Width: number;
  readonly headWidth: number;
  readonly shaftWidth: number;
}

export function measureTipAndShaftProfile(
  slice: PixelSliceSource,
  expectedTipRel: readonly [number, number],
  expectedButtRel: readonly [number, number],
  styleId: string,
): TipAndShaftProfile {
  const axisX = expectedTipRel[0] - expectedButtRel[0];
  const axisY = expectedTipRel[1] - expectedButtRel[1];
  const axisLen = Math.hypot(axisX, axisY);
  const ex = axisX / axisLen;
  const ey = axisY / axisLen;
  const nx = -ey;
  const ny = ex;

  const allPts: { s: number; q: number; ch: string }[] = [];
  let maxS = -Infinity;
  let minS = Infinity;
  for (let y = 0; y < slice.rows.length; y++) {
    const row = slice.rows[y]!;
    for (let x = 0; x < row.length; x++) {
      const ch = row[x]!;
      if (ch === '.') continue;
      const rx = x - slice.anchorX;
      const ry = y - slice.anchorY;
      const s = rx * ex + ry * ey;
      const q = rx * nx + ry * ny;
      allPts.push({ s, q, ch });
      if (s > maxS) maxS = s;
      if (s < minS) minS = s;
    }
  }
  const totalLen = Math.max(1, maxS - minS);
  const byDist = new Map<number, { q: number; ch: string }[]>();
  for (const p of allPts) {
    const d = Math.round(maxS - p.s);
    let bucket = byDist.get(d);
    if (!bucket) {
      bucket = [];
      byDist.set(d, bucket);
    }
    bucket.push({ q: p.q, ch: p.ch });
  }

  let tip4Width = 0;
  let headWidth = 0;
  const shaftWidths: number[] = [];
  const shaftMinD = Math.round(totalLen * 0.48);
  const shaftMaxD = Math.round(totalLen * 0.76);

  for (const [d, entries] of byDist.entries()) {
    if (d >= 0 && d <= 3) {
      let lo = Infinity;
      let hi = -Infinity;
      for (const e of entries) {
        if (e.q < lo) lo = e.q;
        if (e.q > hi) hi = e.q;
      }
      if (hi >= lo) {
        const w = hi - lo + 1;
        if (w > tip4Width) tip4Width = w;
      }
    }
    if (d >= 0 && d <= 13) {
      let lo = Infinity;
      let hi = -Infinity;
      for (const e of entries) {
        const keep = BLADE_CORE_PR_STYLE_IDS.has(styleId)
          ? (d <= 10 || !TASSEL_CHARS.has(e.ch))
          : !TASSEL_CHARS.has(e.ch);
        if (!keep) continue;
        if (e.q < lo) lo = e.q;
        if (e.q > hi) hi = e.q;
      }
      if (hi >= lo) {
        const w = hi - lo + 1;
        if (w > headWidth) headWidth = w;
      }
    }
    if (d >= shaftMinD && d <= shaftMaxD) {
      let lo = Infinity;
      let hi = -Infinity;
      for (const e of entries) {
        if (TASSEL_CHARS.has(e.ch)) continue;
        if (e.q < lo) lo = e.q;
        if (e.q > hi) hi = e.q;
      }
      if (hi >= lo) shaftWidths.push(hi - lo + 1);
    }
  }

  shaftWidths.sort((a, b) => a - b);
  const shaftWidth = shaftWidths.length > 0 ? shaftWidths[Math.floor(shaftWidths.length / 2)]! : 0;
  return { tip4Width, headWidth, shaftWidth };
}

const HEAD_VIEW_PIECES: Record<SpearHeadView, { face: number; neck: number; head: number }> = {
  south: { face: 0, neck: 4, head: 0 },
  west: { face: 1, neck: 5, head: 1 },
  'turn-back': { face: 2, neck: 6, head: 2 },
  north: { face: 3, neck: 7, head: 3 },
  'south-action': { face: 0, neck: 4, head: 4 },
  'west-action': { face: 1, neck: 5, head: 5 },
};
const REMOVED_WEAPON_PARTS = new Set(['two-handed', 'staff', 'orb', 'main-blade', 'off-blade', 'main-dagger', 'off-dagger', 'shield', 'bow', 'crossbow', 'spear']);

function isCoatFrontArm(part: CostumePart): boolean {
  return part.part === 'coat-front' && part.piece >= 3 && part.piece <= 14;
}

function applyHeadPose(frame: CostumePart[], headPose?: SpearHeadPose): CostumePart[] {
  if (!headPose) return frame;
  const viewPieces = headPose.view ? HEAD_VIEW_PIECES[headPose.view] : undefined;
  const dx = headPose.dx ?? 0;
  const dy = headPose.dy ?? 0;
  const torsoDx = headPose.torsoDx ?? 0;
  const torsoDy = headPose.torsoDy ?? 0;
  const cloakDx = headPose.cloakDx ?? torsoDx;
  const cloakDy = headPose.cloakDy ?? torsoDy;
  return frame.map(part => {
    if (part.part === 'body') {
      const piece = viewPieces ? (part.piece >= 4 ? viewPieces.neck : viewPieces.face) : part.piece;
      return { ...part, piece, x: part.x + dx, y: part.y + dy, scaleX: headPose.scaleX ?? part.scaleX };
    }
    if (part.part === 'head-front' || part.part === 'head-back') {
      return { ...part, piece: viewPieces ? viewPieces.head : part.piece, x: part.x + dx, y: part.y + dy, scaleX: headPose.scaleX ?? part.scaleX };
    }
    if (part.part === 'coat-front' && !isCoatFrontArm(part) && (torsoDx !== 0 || torsoDy !== 0)) {
      return { ...part, x: part.x + torsoDx, y: part.y + torsoDy };
    }
    if (part.part === 'cloak' && (headPose.cloakPiece !== undefined || cloakDx !== 0 || cloakDy !== 0)) {
      return { ...part, piece: headPose.cloakPiece ?? part.piece, x: part.x + cloakDx, y: part.y + cloakDy };
    }
    return part;
  });
}

function mirrorPartX(part: CostumePart): CostumePart {
  return { ...part, x: -part.x, scaleX: -part.scaleX, angle: part.angle ? -part.angle : 0 };
}

function insertSpear(
  frame: CostumePart[],
  spearPart: CostumePart,
  insertMode: SpearInsertMode,
  bodyDx = 0,
  bodyDy = 0,
  armsPreset?: SpearArmsPreset,
  mirrorBaseFrame = false,
  legsPreset?: SpearLegsPreset,
  headPose?: SpearHeadPose,
): CostumePart[] {
  const shift = (part: CostumePart): CostumePart => ({ ...part, x: part.x + bodyDx, y: part.y + bodyDy });
  const shiftedSpear: CostumePart = { ...spearPart, x: spearPart.x + bodyDx, y: spearPart.y + bodyDy };
  const legsApplied = legsPreset
    ? frame.map(part => (part.part === 'coat-back'
      ? { part: 'coat-back', piece: WEST_LEGS_PRESETS[legsPreset].piece, x: WEST_LEGS_PRESETS[legsPreset].x, y: WEST_LEGS_PRESETS[legsPreset].y, scaleX: 1, scaleY: 1, angle: 0, alpha: 1 }
      : part))
    : frame;
  const poseApplied = applyHeadPose(legsApplied, headPose);

  if (armsPreset) {
    const preset = SPEAR_ARMS_PRESETS[armsPreset];
    const bodyOnly = poseApplied.filter(part => !REMOVED_WEAPON_PARTS.has(part.part) && !isCoatFrontArm(part));
    const torsoIdx = bodyOnly.findIndex(part => part.part === 'coat-front');
    const torso = bodyOnly[torsoIdx]!;
    const baseTorsoX = preset.baseTorsoX ?? -1;
    const torsoDx = torso.x - baseTorsoX;
    const torsoDy = torso.y;
    const buildArm = (arm: typeof preset.backArm): CostumePart => ({
      part: 'coat-front',
      piece: arm.piece,
      x: arm.x + torsoDx,
      y: arm.y + torsoDy,
      scaleX: arm.scaleX,
      scaleY: arm.scaleY,
      angle: 0,
      alpha: 1,
    });
    const transform = (part: CostumePart): CostumePart => shift(mirrorBaseFrame ? mirrorPartX(part) : part);
    const backList = bodyOnly.slice(0, torsoIdx).map(transform);
    const torsoOut = transform(torso);
    const afterList = bodyOnly.slice(torsoIdx + 1).map(transform);
    const armsWithLayer = [
      { part: transform(buildArm(preset.backArm)), layer: preset.backArm.layer ?? 'behind-torso' },
      { part: transform(buildArm(preset.frontArm)), layer: preset.frontArm.layer ?? 'front-of-spear' },
    ];
    const behindTorsoArms = armsWithLayer.filter(a => a.layer === 'behind-torso').map(a => a.part);
    const behindSpearArms = armsWithLayer.filter(a => a.layer === 'behind-spear').map(a => a.part);
    const frontSpearArms = armsWithLayer.filter(a => a.layer === 'front-of-spear').map(a => a.part);
    if (insertMode === 'back') return [...behindTorsoArms, shiftedSpear, ...behindSpearArms, ...backList, torsoOut, ...frontSpearArms, ...afterList];
    if (insertMode === 'front') return [...backList, ...behindTorsoArms, torsoOut, ...behindSpearArms, ...afterList, shiftedSpear, ...frontSpearArms];
    return [...backList, ...behindTorsoArms, torsoOut, ...behindSpearArms, shiftedSpear, ...frontSpearArms, ...afterList];
  }

  const baseFrame = mirrorBaseFrame ? poseApplied.map(mirrorPartX) : poseApplied;
  const stripped = baseFrame.filter(part => !REMOVED_WEAPON_PARTS.has(part.part)).map(shift);
  if (insertMode === 'back') return [shiftedSpear, ...stripped];
  if (insertMode === 'before-right-arm-south') {
    const armIdx = stripped.findIndex(part => part.part === 'coat-front' && (part.piece === 9 || part.piece === 5) && part.scaleX === -1);
    const torsoIdx = stripped.findIndex(part => part.part === 'coat-front' && part.piece < 5);
    const candidates = [armIdx, torsoIdx].filter(i => i >= 0);
    if (candidates.length > 0) { stripped.splice(Math.min(...candidates), 0, shiftedSpear); return stripped; }
    return [shiftedSpear, ...stripped];
  }
  if (insertMode === 'before-right-arm-north') {
    const upgraded = stripped.map(part => (
      part.part === 'coat-front' && isCoatFrontArm(part) && part.scaleX === 1
        ? { ...part, piece: 7, x: 3, y: part.y - 2, scaleX: 1, scaleY: 1, angle: 0 }
        : part
    ));
    const armIdx = upgraded.findIndex(part => part.part === 'coat-front' && isCoatFrontArm(part) && part.scaleX === 1);
    const cloakIdx = upgraded.findIndex(part => part.part === 'cloak');
    const candidates = [armIdx, cloakIdx].filter(i => i >= 0);
    if (candidates.length > 0) { upgraded.splice(Math.min(...candidates), 0, shiftedSpear); return upgraded; }
    return [shiftedSpear, ...upgraded];
  }
  if (insertMode === 'single-hand-west') {
    const bodyNoArms = stripped.filter(part => !(part.part === 'coat-front' && isCoatFrontArm(part)));
    const torsoIdx = bodyNoArms.findIndex(part => part.part === 'coat-front');
    const torso = bodyNoArms[torsoIdx];
    const isWalk = torso ? torso.x < 0 : false;
    const torsoDy = torso?.y ?? 0;
    const strideDx = isWalk ? (shiftedSpear.x - 5) : 0;
    const farEmptyArm: CostumePart = { part: 'coat-front', piece: 10, x: isWalk ? (-4 - strideDx * 2) : -4, y: (isWalk ? 3 : 2) + torsoDy, scaleX: 1, scaleY: 1, angle: 0, alpha: 1 };
    const nearGripArm: CostumePart = { part: 'coat-front', piece: 6, x: -3 + strideDx, y: (isWalk ? 1 : 0) + torsoDy, scaleX: 1, scaleY: 1, angle: 0, alpha: 1 };
    if (torsoIdx >= 0) return [...bodyNoArms.slice(0, torsoIdx), farEmptyArm, bodyNoArms[torsoIdx]!, shiftedSpear, nearGripArm, ...bodyNoArms.slice(torsoIdx + 1)];
    return [farEmptyArm, shiftedSpear, nearGripArm, ...bodyNoArms];
  }
  if (insertMode === 'on-back-north') {
    const headIdx = stripped.findIndex(part => part.part === 'body' || part.part === 'head-front' || part.part === 'head-back');
    if (headIdx >= 0) { stripped.splice(headIdx, 0, shiftedSpear); return stripped; }
  }
  stripped.push(shiftedSpear);
  return stripped;
}

function buildAllPoses(wardrobe: WardrobeCatalog): Record<string, CostumePose> {
  const poses: Record<string, CostumePose> = {};
  for (const recipe of SPEAR_CYCLE_RECIPES) {
    const basePose = wardrobe.poses[recipe.basePoseId]!;
    const findTorso = (f: CostumePart[]) => f.find(p => p.part === 'coat-front' && !isCoatFrontArm(p));
    const findRef = (f: CostumePart[]) => {
      if (recipe.armsPreset || recipe.insertMode === 'single-hand-west') return findTorso(f);
      if (recipe.insertMode === 'before-right-arm-south') return f.find(p => p.part === 'coat-front' && (p.piece === 9 || p.piece === 5) && p.scaleX === -1);
      if (recipe.insertMode === 'before-right-arm-north') return f.find(p => p.part === 'coat-front' && (p.piece === 9 || p.piece === 5) && p.scaleX === 1);
      return f.find(p => p.part === 'head-front');
    };
    const firstRef = findRef(basePose.frames[0]!);
    const originRefX = firstRef?.x ?? 0;
    const originRefY = firstRef?.y ?? 0;
    const period = recipe.swayPeriod ?? 7;
    poses[recipe.clip] = {
      mirrorX: recipe.mirrorX,
      frameRate: basePose.frameRate,
      frames: basePose.frames.map((frame, fi) => {
        const ref = findRef(frame);
        const extraTorsoDy = recipe.stepTorsoDy?.[fi] ?? 0;
        const frameHeadPose = (recipe.headPose || extraTorsoDy !== 0) ? { ...recipe.headPose, torsoDy: (recipe.headPose?.torsoDy ?? 0) + extraTorsoDy } : undefined;
        const refDx = (ref?.x ?? originRefX) + (frameHeadPose?.torsoDx ?? 0) - originRefX;
        const dy = (ref?.y ?? originRefY) + (frameHeadPose?.torsoDy ?? 0) - originRefY;
        const swayPhase = Math.floor(fi / period) % 2;
        const dx = (recipe.stepDx?.[fi] ?? 0) + refDx;
        const extraDy = recipe.stepDy?.[fi] ?? 0;
        const spearPart: CostumePart = {
          part: 'spear',
          piece: swayPhase === 0 ? recipe.pieceEven : recipe.pieceOdd,
          x: recipe.baseX + dx,
          y: recipe.baseY + dy + extraDy,
          scaleX: recipe.scaleX,
          scaleY: recipe.scaleY,
          angle: recipe.angle,
          alpha: 1,
        };
        return insertSpear(frame, spearPart, recipe.insertMode, 0, 0, recipe.armsPreset, false, undefined, frameHeadPose);
      }),
    };
  }
  for (const recipe of SPEAR_ACTION_RECIPES) {
    if (recipe.clip.startsWith('spear-die-')) continue;
    poses[recipe.clip] = {
      mirrorX: recipe.mirrorX,
      frameRate: recipe.frameRate,
      frames: recipe.frames.map((spec: SpearKeyframeSpec) => {
        const rawFrame = wardrobe.poses[spec.sourcePoseId]!.frames[spec.sourceFrame]!;
        const spearPart: CostumePart = {
          part: 'spear',
          piece: spec.piece,
          x: spec.x,
          y: spec.y,
          scaleX: spec.scaleX ?? 1,
          scaleY: spec.scaleY ?? 1,
          angle: spec.angle ?? 0,
          alpha: spec.alpha ?? 1,
        };
        return insertSpear(rawFrame, spearPart, spec.insertMode, spec.bodyDx ?? 0, spec.bodyDy ?? 0, spec.armsPreset, spec.mirrorBaseFrame ?? false, spec.legsPreset, spec.headPose);
      }),
    };
  }
  return poses;
}

export function verifySpearSlices(onlyStyles: ReadonlySet<string> | null = null): SpearSliceVerificationReport {
  const wardrobe = JSON.parse(fs.readFileSync(path.join(repoRoot, 'public/content/wardrobe.json'), 'utf8')) as WardrobeCatalog;
  const p0 = PNG.sync.read(fs.readFileSync(path.join(repoRoot, 'public/assets/wardrobe/parts-0.png')));
  const p1 = PNG.sync.read(fs.readFileSync(path.join(repoRoot, 'public/assets/wardrobe/parts-1.png')));
  const baseTex: Record<string, PNG> = { 'wardrobe-parts-0': p0, 'wardrobe-parts-1': p1 };
  const poses = buildAllPoses(wardrobe);

  const armCuffCache = new Map<string, { dx: number; dy: number }>();
  const armPixelsCache = new Map<string, [number, number][]>();
  const defaultCoatFront = wardrobe.variants[wardrobe.defaults['coat-front']!]!;
  for (let pieceIdx = 3; pieceIdx <= 14; pieceIdx++) {
    const key = defaultCoatFront[pieceIdx];
    if (!key) continue;
    const sp = wardrobe.sprites[key];
    if (!sp) continue;
    const tex = baseTex[sp.texture];
    if (!tex) continue;
    let sumX = 0;
    let sumY = 0;
    let cnt = 0;
    const pts: [number, number][] = [];
    for (let sy = 0; sy < sp.height; sy++) {
      for (let sx = 0; sx < sp.width; sx++) {
        const a = tex.data[((sp.y + sy) * tex.width + (sp.x + sx)) * 4 + 3]!;
        if (a > 40) pts.push([sx - sp.anchorX, sy - sp.anchorY]);
        if (sy >= Math.max(0, sp.height - 5) && a > 30) {
          sumX += sx - sp.anchorX;
          sumY += sy - sp.anchorY;
          cnt++;
        }
      }
    }
    if (cnt > 0) armCuffCache.set(key, { dx: sumX / cnt, dy: sumY / cnt });
    armPixelsCache.set(key, pts);
  }

  const northFrameMasks: { clip: string; fi: number; mode: 'cloak' | 'olaf'; spear: CostumePart; coveredAfterSpear: Uint8Array }[] = [];
  for (const [clip, pose] of Object.entries(poses)) {
    if (clip.endsWith('-east') || clip.startsWith('town-')) continue;
    const facing = (['south', 'west', 'north'] as const).find(d => clip.endsWith(`-${d}`))!;
    const actionKey = clip.slice(0, -(facing.length + 1));
    if (actionKey === 'idle' || actionKey === 'walk') continue;
    const isSpin = actionKey.includes('spin');
    pose.frames.forEach((frame, fi) => {
      const isNorthBody = frame.some(p => p.part === 'body' && (p.piece === 2 || p.piece === 3));
      if (isSpin ? !isNorthBody : facing !== 'north') return;
      const spearIdx = frame.findIndex(p => p.part === 'spear');
      if (spearIdx < 0) return;
      const sp = frame[spearIdx]!;
      for (const bareBack of [false, true] as const) {
        const activeVars: Record<string, string | undefined> = {
          ...wardrobe.defaults,
          cloak: bareBack ? undefined : 'cloak-style-1',
          ...(bareBack ? (wardrobe.companions?.['mercenary-olaf']?.variants ?? {}) : {}),
        };
        const covered = new Uint8Array(9 * 33);
        for (let dy = -8; dy <= 24; dy++) {
          for (let dx = -4; dx <= 4; dx++) {
            let occludes = false;
            for (let pi = spearIdx + 1; pi < frame.length; pi++) {
              const part = frame[pi]!;
              const varId = activeVars[part.part];
              if (!varId) continue;
              const spKey = wardrobe.variants[varId]?.[part.piece];
              if (!spKey) continue;
              const sprite = wardrobe.sprites[spKey];
              if (!sprite) continue;
              const tex = baseTex[sprite.texture];
              if (!tex) continue;
              const sx = Math.floor((dx - part.x) / part.scaleX + sprite.anchorX + 1e-6);
              const sy = Math.floor((dy - part.y) / part.scaleY + sprite.anchorY + 1e-6);
              if (sx >= 0 && sx < sprite.width && sy >= 0 && sy < sprite.height) {
                if (tex.data[((sprite.y + sy) * tex.width + (sprite.x + sx)) * 4 + 3]! > 20) {
                  occludes = true;
                  break;
                }
              }
            }
            if (occludes) covered[(dy + 8) * 9 + (dx + 4)] = 1;
          }
        }
        northFrameMasks.push({ clip, fi, mode: bareBack ? 'olaf' : 'cloak', spear: sp, coveredAfterSpear: covered });
      }
    });
  }

  const failures: string[] = [];
  let totalPinholes = 0;
  let totalDeadOutline = 0;
  let totalExtraComponents = 0;
  const slicesByStyle = new Map<string, readonly PixelSliceSource[]>();

  const targetStyles = SPEAR_WEAPON_STYLES.filter(s => !onlyStyles || onlyStyles.has(s.styleId));
  if (targetStyles.length === 0) {
    throw new Error('未匹配到任何待校验的长枪款式');
  }

  for (const style of targetStyles) {
    const slices = getSpearSlicesForStyle(style);
    slicesByStyle.set(style.styleId, slices);
    if (slices.length !== SPEAR_SLICE_LAYOUTS.length) {
      failures.push(`${style.styleId}: 期望 ${SPEAR_SLICE_LAYOUTS.length} 张切片，实际 ${slices.length}`);
      continue;
    }

    const metricsByIdx: SliceMetrics[] = [];
    for (let idx = 0; idx < SPEAR_SLICE_LAYOUTS.length; idx++) {
      const layout = SPEAR_SLICE_LAYOUTS[idx]!;
      const slice = slices[idx]!;
      if (slice.id !== layout.id) {
        failures.push(`${style.styleId}[${idx}]: ID 不匹配（期望 ${layout.id}，实际 ${slice.id}）`);
      }
      validatePixelGrid(
        { width: slice.rows[0]?.length ?? 0, height: slice.rows.length, rows: slice.rows },
        style.palette as PixelPalette,
        `${style.styleId}/${slice.id}`,
      );

      for (let y = 0; y < slice.rows.length; y++) {
        const row = slice.rows[y]!;
        for (let x = 0; x < row.length; x++) {
          const ch = row[x]!;
          if (ch === '.' || ch === 'K' || ch === 'D') continue;
          if (x === 0 || y === 0 || x === row.length - 1 || y === slice.rows.length - 1) {
            failures.push(`${style.styleId}/${slice.id}: 内部材质像素 '${ch}' 在 (${x},${y}) 贴边`);
          }
        }
      }

      const m = analyzeSlice(slice, layout.tipRel, layout.buttRel);
      metricsByIdx.push(m);
      totalPinholes += m.enclosedPinholes;
      totalDeadOutline += m.deadOutlinePixels;
      if (m.components > 1) totalExtraComponents += m.components - 1;

      if (m.components !== 1) {
        failures.push(`${style.styleId}/${slice.id}: 非连通碎片数=${m.components}（必须为单一 8 邻域连通块）`);
      }
      if (m.deadOutlinePixels > 0) {
        failures.push(`${style.styleId}/${slice.id}: 存在 ${m.deadOutlinePixels} 个无内部材质相邻的死黑描边像素`);
      }
      if (m.enclosedPinholes > 0) {
        failures.push(`${style.styleId}/${slice.id}: 存在 ${m.enclosedPinholes} 个 1x1 封闭针孔噪点`);
      }
      if (m.maxPairSpan < layout.spanRange[0] || m.maxPairSpan > layout.spanRange[1]) {
        failures.push(`${style.styleId}/${slice.id}: 像素总跨度 ${m.maxPairSpan.toFixed(1)}px 超出区间 [${layout.spanRange[0]}, ${layout.spanRange[1]}]`);
      }
      const tipErr = Math.hypot(m.tipRel[0] - layout.tipRel[0], m.tipRel[1] - layout.tipRel[1]);
      const buttErr = Math.hypot(m.buttRel[0] - layout.buttRel[0], m.buttRel[1] - layout.buttRel[1]);
      if (tipErr > 2.6) {
        failures.push(`${style.styleId}/${slice.id}: 枪尖相对锚点 (${m.tipRel[0]},${m.tipRel[1]}) 偏离标准 (${layout.tipRel[0]},${layout.tipRel[1]}) ${tipErr.toFixed(1)}px`);
      }
      if (buttErr > 2.6) {
        failures.push(`${style.styleId}/${slice.id}: 枪尾相对锚点 (${m.buttRel[0]},${m.buttRel[1]}) 偏离标准 (${layout.buttRel[0]},${layout.buttRel[1]}) ${buttErr.toFixed(1)}px`);
      }

      const budget = SPEAR_HEAD_BUDGETS[style.styleId];
      if (!budget) {
        failures.push(`${style.styleId}/${slice.id}: 缺少 SPEAR_HEAD_BUDGETS 宽度与锐度预算`);
      } else {
        const profile = measureTipAndShaftProfile(slice, layout.tipRel, layout.buttRel, style.styleId);
        if (profile.tip4Width > budget.maxTip4Width) {
          failures.push(`${style.styleId}/${slice.id}: 枪尖前4px偏粗 (${profile.tip4Width.toFixed(1)}px > ${budget.maxTip4Width.toFixed(1)}px)`);
        }
        if (profile.headWidth > budget.maxHeadWidth) {
          failures.push(`${style.styleId}/${slice.id}: 枪头总宽偏粗 (${profile.headWidth.toFixed(1)}px > ${budget.maxHeadWidth.toFixed(1)}px)`);
        }
        if (profile.shaftWidth > budget.maxShaftWidth) {
          failures.push(`${style.styleId}/${slice.id}: 枪杆中段偏粗 (${profile.shaftWidth.toFixed(1)}px > ${budget.maxShaftWidth.toFixed(1)}px)`);
        }
      }

      if (!TASSEL_ONLY_STYLE_IDS.has(style.styleId)) {
        if (slice.rows.some(r => /[PRr]/.test(r))) {
          failures.push(`${style.styleId}/${slice.id}: 无缨枪款不应出现 [P,R,r] 软饰像素`);
        }
      }

      const axisDx = layout.tipRel[0] - layout.buttRel[0];
      const axisDy = layout.tipRel[1] - layout.buttRel[1];
      const axisLen = Math.hypot(axisDx, axisDy);
      const ex = axisDx / axisLen;
      const ey = axisDy / axisLen;
      let nx = -ey;
      let ny = ex;
      if (nx * -0.45 + ny * -0.894 < 0) {
        nx = -nx;
        ny = -ny;
      }
      let litCount = 0;
      let shadeCount = 0;
      const crossSectionBins = new Map<number, { lit: number[]; shade: number[] }>();
      for (let y = 0; y < slice.rows.length; y++) {
        const row = slice.rows[y]!;
        for (let x = 0; x < row.length; x++) {
          const ch = row[x]!;
          if (ch !== 'H' && ch !== 'L' && ch !== 'S') continue;
          const rx = x - slice.anchorX;
          const ry = y - slice.anchorY;
          const sBin = Math.round((rx * ex + ry * ey) / 2);
          const qNorm = rx * nx + ry * ny;
          let bin = crossSectionBins.get(sBin);
          if (!bin) {
            bin = { lit: [], shade: [] };
            crossSectionBins.set(sBin, bin);
          }
          if (ch === 'S') {
            shadeCount++;
            bin.shade.push(qNorm);
          } else {
            litCount++;
            bin.lit.push(qNorm);
          }
        }
      }
      if (litCount === 0 || shadeCount === 0) {
        failures.push(`${style.styleId}/${slice.id}: 枪刃必须同时包含高光/亮面 [H,L] 与暗面 [S] 明暗层次`);
      } else {
        let bevelDiffSum = 0;
        let pairedSections = 0;
        for (const bin of crossSectionBins.values()) {
          if (bin.lit.length > 0 && bin.shade.length > 0) {
            const litMean = bin.lit.reduce((a, b) => a + b, 0) / bin.lit.length;
            const shadeMean = bin.shade.reduce((a, b) => a + b, 0) / bin.shade.length;
            bevelDiffSum += litMean - shadeMean;
            pairedSections++;
          }
        }
        if (pairedSections === 0) {
          failures.push(`${style.styleId}/${slice.id}: 未找到同时包含亮面与暗面的 2px 轴向截面`);
        } else if (bevelDiffSum <= 0) {
          failures.push(`${style.styleId}/${slice.id}: 违反 2.5D 左上顶光受光法则（截面法向亮暗差 ${(bevelDiffSum / pairedSections).toFixed(2)} <= 0）`);
        }
      }

      if (style.styleId === 'spear-style-1') {
        let hCount = 0;
        let hSumX = 0;
        let hSumY = 0;
        for (let y = 0; y < slice.rows.length; y++) {
          for (let x = 0; x < slice.rows[y]!.length; x++) {
            if (slice.rows[y]![x] === 'H') {
              hCount++;
              hSumX += x - slice.anchorX;
              hSumY += y - slice.anchorY;
            }
          }
        }
        if (hCount === 0) {
          failures.push(`spear-style-1/${slice.id}: 枪头必须包含高光字符 'H' 以供枪尖轨迹测试识别`);
        } else {
          const hx = hSumX / hCount;
          const hy = hSumY / hCount;
          const dTip = Math.hypot(hx - layout.tipRel[0], hy - layout.tipRel[1]);
          const dButt = Math.hypot(hx - layout.buttRel[0], hy - layout.buttRel[1]);
          if (dTip >= dButt) {
            failures.push(`spear-style-1/${slice.id}: 'H' 高光质心必须靠近枪尖而非枪尾`);
          }
        }
      }
    }

    if (TASSEL_ONLY_STYLE_IDS.has(style.styleId)) {
      for (const layout of SPEAR_SLICE_LAYOUTS) {
        if (layout.swayPartnerIndex === undefined || layout.index > layout.swayPartnerIndex) continue;
        const a = slices[layout.index]!;
        const b = slices[layout.swayPartnerIndex]!;
        let diff = 0;
        const maxH = Math.max(a.rows.length, b.rows.length);
        const maxW = Math.max(a.rows[0]!.length, b.rows[0]!.length);
        for (let y = 0; y < maxH; y++) {
          for (let x = 0; x < maxW; x++) {
            const ca = a.rows[y]?.[x] ?? '.';
            const cb = b.rows[y]?.[x] ?? '.';
            if (ca !== cb) diff++;
          }
        }
        if (diff < 2) {
          failures.push(`${style.styleId}: 摆动对 ${a.id}/${b.id} 缺少红缨/飘带/旗帜动态差异（diff=${diff}）`);
        }
      }
    }

    const sliceLocalPts = slices.map(sl => {
      const pts: [number, number][] = [];
      for (let y = 0; y < sl.rows.length; y++) {
        for (let x = 0; x < sl.rows[y]!.length; x++) {
          if (sl.rows[y]![x] !== '.') pts.push([x - sl.anchorX, y - sl.anchorY]);
        }
      }
      return pts;
    });

    for (const [clip, pose] of Object.entries(poses)) {
      if (clip.endsWith('-east') || clip.startsWith('town-')) continue;
      const facing = (['south', 'west', 'north'] as const).find(d => clip.endsWith(`-${d}`))!;
      const actionKey = clip.slice(0, -(facing.length + 1));
      const isIdleOrWalk = actionKey === 'idle' || actionKey === 'walk';
      const isSpin = actionKey.includes('spin');

      pose.frames.forEach((frame, fi) => {
        const sp = frame.find(p => p.part === 'spear');
        if (!sp) return;
        const spPts = sliceLocalPts[sp.piece]!.map(([lx, ly]) => [sp.x + lx * sp.scaleX, sp.y + ly * sp.scaleY] as const);
        const m = metricsByIdx[sp.piece]!;
        const bx = sp.x + m.buttRel[0] * sp.scaleX;
        const by = sp.y + m.buttRel[1] * sp.scaleY;
        const tx = sp.x + m.tipRel[0] * sp.scaleX;
        const ty = sp.y + m.tipRel[1] * sp.scaleY;
        const vx = tx - bx;
        const vy = ty - by;
        const vlen2 = vx * vx + vy * vy;
        const vlen = Math.sqrt(vlen2);

        const arms = frame.filter(p => isCoatFrontArm(p));
        if (isIdleOrWalk) {
          arms.forEach((arm, idx) => {
            const cuff = armCuffCache.get(defaultCoatFront[arm.piece]!)!;
            const hx = arm.x + cuff.dx * arm.scaleX;
            const hy = arm.y + cuff.dy * arm.scaleY;
            const pct = (((hx - bx) * vx + (hy - by) * vy) / vlen2) * 100;
            const perp = Math.abs((hx - bx) * (-vy) + (hy - by) * vx) / vlen;
            const isGrip = facing === 'south' ? arm.scaleX === -1 : facing === 'north' ? arm.scaleX === 1 : idx === arms.length - 1;
            if (isGrip) {
              if (pct < 27.5 || pct > 38.5) failures.push(`${style.styleId} ${clip}[${fi}]: 单手握位 pct=${pct.toFixed(1)}% 超出 [27.5%, 38.5%]`);
              if (perp > 2.0) failures.push(`${style.styleId} ${clip}[${fi}]: 单手握杆法向偏移 perp=${perp.toFixed(1)}px > 2.0px`);
            } else if (perp < 3.0) {
              failures.push(`${style.styleId} ${clip}[${fi}]: 空手与枪杆过近 free.perp=${perp.toFixed(1)}px < 3.0px`);
            }
          });
        } else if (!isSpin) {
          for (const arm of arms) {
            const armPts = armPixelsCache.get(defaultCoatFront[arm.piece]!)!;
            let minD2 = Infinity;
            for (const [adx, ady] of armPts) {
              const ax = arm.x + adx * arm.scaleX;
              const ay = arm.y + ady * arm.scaleY;
              for (const [wx, wy] of spPts) {
                const d2 = (ax - wx) * (ax - wx) + (ay - wy) * (ay - wy);
                if (d2 < minD2) minD2 = d2;
              }
            }
            if (Math.sqrt(minD2) > 4.0) {
              failures.push(`${style.styleId} ${clip}[${fi}]: 手臂 coat-front[${arm.piece}] 与长枪脱离 (${Math.sqrt(minD2).toFixed(1)}px > 4.0px)`);
            }
          }
        }

      });
    }

    for (const nf of northFrameMasks) {
      const sl = slices[nf.spear.piece]!;
      const slW = sl.rows[0]!.length;
      const slH = sl.rows.length;
      let leaked = false;
      for (let dy = -8; dy <= 24 && !leaked; dy++) {
        for (let dx = -4; dx <= 4; dx++) {
          if (nf.coveredAfterSpear[(dy + 8) * 9 + (dx + 4)]) continue;
          const sx = Math.floor((dx - nf.spear.x) / nf.spear.scaleX + sl.anchorX + 1e-6);
          const sy = Math.floor((dy - nf.spear.y) / nf.spear.scaleY + sl.anchorY + 1e-6);
          if (sx >= 0 && sx < slW && sy >= 0 && sy < slH && sl.rows[sy]![sx] !== '.') {
            failures.push(`${style.styleId} ${nf.clip}[${nf.fi}] (${nf.mode}): 北向裆部漏出长枪像素 (${dx},${dy})`);
            leaked = true;
            break;
          }
        }
      }
    }
  }

  if (!onlyStyles) {
    for (let i = 0; i < targetStyles.length; i++) {
      for (let j = i + 1; j < targetStyles.length; j++) {
        const sa = targetStyles[i]!;
        const sb = targetStyles[j]!;
        const listA = slicesByStyle.get(sa.styleId)!;
        const listB = slicesByStyle.get(sb.styleId)!;
        let sameSilhouetteSlices = 0;
        for (let idx = 0; idx < SPEAR_SLICE_LAYOUTS.length; idx++) {
          const a = listA[idx]!;
          const b = listB[idx]!;
          let symDiff = 0;
          for (let ry = -42; ry <= 42; ry++) {
            for (let rx = -42; rx <= 42; rx++) {
              const oa = (a.rows[ry + a.anchorY]?.[rx + a.anchorX] ?? '.') !== '.';
              const ob = (b.rows[ry + b.anchorY]?.[rx + b.anchorX] ?? '.') !== '.';
              if (oa !== ob) symDiff++;
            }
          }
          if (symDiff < 6) sameSilhouetteSlices++;
        }
        if (sameSilhouetteSlices > 0) {
          failures.push(`${sa.styleId} 与 ${sb.styleId}: 有 ${sameSilhouetteSlices} 张切片剪影几乎雷同（禁止仅靠换色调充当不同武器）`);
        }
      }
    }

    const allBoxes: { w: number; h: number }[] = [];
    for (const st of targetStyles) {
      for (const sl of slicesByStyle.get(st.styleId)!) {
        allBoxes.push({ w: sl.rows[0]!.length, h: sl.rows.length });
      }
    }
    allBoxes.sort((a, b) => b.h - a.h || b.w - a.w);
    let cx = 2;
    let cy = 2;
    let rowH = 0;
    for (const box of allBoxes) {
      if (cx > 2 && cx + box.w + 2 > 1024) {
        cx = 2;
        cy += rowH + 2;
        rowH = 0;
      }
      cx += box.w + 2;
      rowH = Math.max(rowH, box.h);
    }
    const packedHeight = cy + rowH + 2;
    if (packedHeight > 1024) {
      failures.push(`420 张切片打包高度 ${packedHeight}px 超出 1024px 单图集预算`);
    }
  }

  return {
    checkedStyles: targetStyles.length,
    totalPinholes,
    totalDeadOutline,
    totalExtraComponents,
    failures,
  };
}

function main(): void {
  const args = process.argv.slice(2);
  let onlyStyles: Set<string> | null = null;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--styles' && args[i + 1]) {
      onlyStyles = new Set(args[++i]!.split(',').map(s => s.trim()));
    }
  }
  const report = verifySpearSlices(onlyStyles);
  console.log(
    `[verify-spear-slices] 已检查 ${report.checkedStyles} 款长枪 × 30 切片 | 封闭针孔=${report.totalPinholes} | 死黑描边=${report.totalDeadOutline} | 碎块=${report.totalExtraComponents} | 失败项=${report.failures.length}`,
  );
  if (report.failures.length > 0) {
    for (const msg of report.failures.slice(0, 35)) console.error(`  - ${msg}`);
    if (report.failures.length > 35) console.error(`  ... 其余 ${report.failures.length - 35} 项省略`);
    process.exit(1);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
