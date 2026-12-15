import {
  clampByte,
  LEAP_GATE_SPRITE,
  paintRunePortalGate,
  type PaintDefinition,
  type PatchContext,
} from './canvas.ts';
import { packTile, type TileMapEditor } from './tilemap.ts';

function editShadowForestWest(tilemap: TileMapEditor): void {
  // Open a native set04 south cliff pass at c=2..6, r=43..44 (bottom-left, clear of both treasure boxes).
  // Left cliff end-cap: curve down from (0,43):s[240] through (1,43):s[246] to vertical right-facing rim (1,44):s[255].
  tilemap.setCell(1, 43, { slots: [packTile(246)] });
  tilemap.setCell(1, 44, { base: 45, baseFlip: false, slots: [packTile(255)] });

  // Extend the existing dark slate forest dirt clearing cleanly to the south border using exact set04 autotile pairs:
  // left edge = 22/23 (grass L, dirt R), center = 62/63/68 (pure dirt), right edge = 20/21 (dirt L, grass R).
  const groundPatch: readonly (readonly [number, number, number])[] = [
    [2, 42, 22], [3, 42, 23], [4, 42, 62], [5, 42, 63],
    [2, 43, 22], [3, 43, 23], [4, 43, 68], [5, 43, 20], [6, 43, 21],
    [2, 44, 22], [3, 44, 23], [4, 44, 62], [5, 44, 20], [6, 44, 21],
  ];
  for (const [c, r, base] of groundPatch) {
    tilemap.setCell(c, r, { base, baseFlip: false, slots: [-1] });
  }

  // Right cliff end-cap: transition smoothly into the existing rising ridge at (8,43):s[237] & (8,44):s[248].
  tilemap.setCell(7, 43, { base: 57, baseFlip: false, slots: [packTile(234)] });
  tilemap.setCell(7, 44, { base: 56, baseFlip: false, slots: [packTile(254)] });
}

function editTrainingDungeonTwo(tilemap: TileMapEditor): void {
  // Remove the blocking tilemap-baked tree trunk (c=27..32, r=0..1) and its cast shadow (r=0..3).
  tilemap.clearRect(27, 0, 6, 4, ['slots', 'shadow1', 'shadow2', 'top']);

  // Restore clean autotile-matched sunlit Hanun forest dirt trail curving from NE clearing out c=28..30, r=0..2.
  const groundPatch: readonly (readonly [number, number, number])[] = [
    [27, 0, 47], [28, 0, 22], [29, 0, 23], [30, 0, 62], [31, 0, 20],
    [27, 1, 57], [28, 1, 22], [29, 1, 23], [30, 1, 63], [31, 1, 20], [32, 1, 14],
    [27, 2, 45], [28, 2, 28], [29, 2, 12], [30, 2, 62], [31, 2, 63], [32, 2, 62], [33, 2, 66],
    [28, 3, 56], [29, 3, 28], [30, 3, 12], [31, 3, 62], [32, 3, 63],
  ];
  for (const [c, r, base] of groundPatch) {
    tilemap.setCell(c, r, { base, baseFlip: false });
  }

  // Frame the north forest opening with naturally tapered set00 tree canopy (top) merging into the existing tree
  // on the left (c=24..27) and tucking cleanly over the fern on the right (c=31..32), well clear of the fallen log.
  const canopyPatch: readonly (readonly [number, number, number])[] = [
    // Left overhanging tree canopy (merges seamlessly into existing tree at x=392, rounds off at c=27 & r=1..2)
    [24, 0, 413], [25, 0, 414], [26, 0, 427], [27, 0, 428],
    [24, 1, 435], [25, 1, 394], [26, 1, 395], [27, 1, 405],
    [25, 2, 405],
    // Right overhanging foliage framing the east side of the exit without touching the fallen log at c=33..35
    [31, 0, 411], [32, 0, 428],
    [31, 1, 442], [32, 1, 405],
  ];
  for (const [c, r, topId] of canopyPatch) {
    tilemap.setCell(c, r, { top: packTile(topId) });
  }

  // Soft native multiply ground shadows beneath the overhanging left & right tree canopy edges.
  tilemap.setCell(27, 0, { shadow1: packTile(1850) });
  tilemap.setCell(27, 1, { shadow1: packTile(1850) });
  tilemap.setCell(27, 2, { shadow1: packTile(1845) });
  tilemap.setCell(31, 0, { shadow1: packTile(1847) });
  tilemap.setCell(32, 0, { shadow1: packTile(1850) });
  tilemap.setCell(31, 1, { shadow1: packTile(1851) });
  tilemap.setCell(32, 1, { shadow1: packTile(1844) });
  // Soften the leftover dark shadow on c=33 (left of the fallen log) so it blends smoothly without a vertical line.
  tilemap.setCell(33, 0, { shadow1: packTile(1847) });
  tilemap.setCell(33, 1, { shadow1: packTile(1851) });
}

function editSanctusChurch(tilemap: TileMapEditor): void {
  // Transplant berkel-church-hall-b0cfa8b1's exact native set00 recessed church archway (c=5..6, r=6..12)
  // onto sanctus-church's blank wall between pillar (c=15..16) and banner (c=19) at c=17..18, r=0..6.
  // Floor checkerboard parity matches bit-for-bit: (17,6)=1498, (18,6)=1499, (17,7)=1506, (18,7)=1507.
  tilemap.copyTileBlock('berkel-church-hall-b0cfa8b1', 5, 6, 2, 7, 17, 0, {
    layers: ['base', 'slots', 'shadow1', 'shadow2', 'top'],
  });
  // Clear the old diagonal baseboard slots on row 7 so the nave floor flows seamlessly into the recessed archway.
  tilemap.setCell(17, 7, { slots: [-1] });
  tilemap.setCell(18, 7, { slots: [-1] });
}

function editBerkelChurchHall(tilemap: TileMapEditor): void {
  // Embed the exact native set00 wooden church doorway (tiles 1190F..1203F, identical to berkel-church-monastery-1
  // flipped & guardpost-floor-1) onto the blank diagonal wall between banners (c=19 and c=23) at c=20..21, r=6..9.
  // Preserves the hall's own stone floor base tiles (1498/1505) & diagonal baseboard (1432/1433).
  tilemap.setCell(20, 6, { slot: [0, packTile(1191, true)] });
  tilemap.setCell(21, 6, { base: 1190, baseFlip: true });
  tilemap.setCell(20, 7, { base: 1196, baseFlip: true });
  tilemap.setCell(21, 7, { base: 1195, baseFlip: true });
  tilemap.setCell(20, 8, { base: 1198, baseFlip: true });
  tilemap.setCell(21, 8, { slots: [packTile(1432), packTile(1197, true)] });
  tilemap.setCell(20, 9, { slots: [packTile(1433), packTile(1203, true)] });
}

function editTrainingDungeonOne(tilemap: TileMapEditor): void {
  // Clear stray ground grass tufts right beneath the Dimensional Gate right pillar and threshold.
  tilemap.setCell(7, 26, { slots: [-1] });
  tilemap.setCell(7, 29, { slots: [-1] });
}

function paintTrainingDungeonOnePortal(context: PatchContext): void {
  paintRunePortalGate(context, {
    destX: 81,
    destY: 377,
    flipX: false,
    shadowColor: [22, 32, 16],
    shadowMaxAlpha: 0.44,
    reflectionColor: [68, 212, 248],
    reflectionMaxAlpha: 0.24,
    energyMaxAlpha: 0.78,
    energyColor: (core, swirl) => [
      clampByte(36 + core * 105 + swirl * 28),
      clampByte(162 + core * 88 + swirl * 12),
      clampByte(212 + core * 43),
    ],
    stoneScale: [0.96, 0.98, 0.92],
    runeTone: (r, g, b) => [r, clampByte(g * 1.08), clampByte(b * 1.1)],
  });
}

function editOldSanctuary(tilemap: TileMapEditor): void {
  // 1. L03B: Clean up the sand/stone threshold directly under the north Dimensional Gate pillars.
  tilemap.setCell(19, 5, { base: 103, slots: [-1] });
  tilemap.setCell(20, 5, { base: 104, slots: [-1] });

  // 2. L04A: Complete the SE desert canyon pass (c=25..29, r=23..24) using 100% native set03 right-side sandstone
  // canyon rim tiles (matching oasis-8ae7d564 / kamuran-wilderness-d37060c8), preserving all original rippled sand!
  tilemap.setCell(28, 23, { slots: [packTile(453)] });
  tilemap.setCell(29, 23, { slots: [packTile(454)] });
  tilemap.setCell(28, 24, { slots: [packTile(463)] });
  tilemap.setCell(29, 24, { base: 618, baseFlip: false, slots: [-1], shadow1: -1 });
}

function paintOldSanctuaryPortal(context: PatchContext): void {
  paintRunePortalGate(context, {
    destX: 277,
    destY: 41,
    flipX: true,
    canopyHeight: 58,
    shadowColor: [56, 44, 24],
    shadowMaxAlpha: 0.44,
    reflectionColor: [68, 212, 248],
    reflectionMaxAlpha: 0.24,
    energyMaxAlpha: 0.78,
    energyColor: (core, swirl) => [
      clampByte(36 + core * 105 + swirl * 28),
      clampByte(162 + core * 88 + swirl * 12),
      clampByte(212 + core * 43),
    ],
    stoneScale: [1.0, 0.96, 0.85],
    runeTone: (r, g, b) => [r, clampByte(g * 1.08), clampByte(b * 1.1)],
  });
}

function editHakanDesertOne(tilemap: TileMapEditor): void {
  // Embed hakan-desert-4-7c711a9e's exact native set03 sandstone cave mouth tiles (293/294, 298/299, 303/304)
  // directly onto hakan-desert-1's existing north cliff wall & original sand floor (c=11..12, r=2..4),
  // preserving hakan-desert-1's r=0..1 cliff top and r=4 sand base so zero seams appear.
  tilemap.setCell(11, 2, { slots: [packTile(293)] });
  tilemap.setCell(12, 2, { slots: [packTile(294)] });
  tilemap.setCell(10, 3, { shadow1: packTile(1820) });
  tilemap.setCell(11, 3, { slots: [packTile(478), packTile(298)], shadow1: packTile(1821) });
  tilemap.setCell(12, 3, { slots: [packTile(477), packTile(299)], shadow1: packTile(1822) });
  tilemap.setCell(10, 4, { shadow1: packTile(1832) });
  tilemap.setCell(11, 4, { slots: [packTile(303)], shadow1: packTile(1833) });
  tilemap.setCell(12, 4, { slots: [packTile(483), packTile(304)], shadow1: packTile(1834) });
  tilemap.setCell(12, 5, { shadow1: packTile(1845) });
  // Smooth the right cliff footing at (13,3) where the cave's right sandstone arch meets the flat cliff.
  tilemap.setCell(13, 3, { slots: [packTile(476)], shadow1: packTile(1819) });
}

export const ACT1_2_PAINTS: Readonly<Record<string, PaintDefinition>> = {
  'shadow-forest-west': {
    editTiles: editShadowForestWest,
  },
  'training-dungeon-two': {
    editTiles: editTrainingDungeonTwo,
  },
  'sanctus-church': {
    editTiles: editSanctusChurch,
  },
  'berkel-church-hall-b0cfa8b1': {
    editTiles: editBerkelChurchHall,
  },
  'training-dungeon-one': {
    externalSprites: [LEAP_GATE_SPRITE],
    editTiles: editTrainingDungeonOne,
    paint: paintTrainingDungeonOnePortal,
  },
  'old-sanctuary-54cffd62': {
    externalSprites: [LEAP_GATE_SPRITE],
    editTiles: editOldSanctuary,
    paint: paintOldSanctuaryPortal,
  },
  'hakan-desert-1-f08340a0': {
    editTiles: editHakanDesertOne,
  },
};
