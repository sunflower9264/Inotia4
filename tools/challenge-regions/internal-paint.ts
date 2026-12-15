import {
  LEAP_GATE_SPRITE,
  MEMORY_DOOR_SPRITE,
  clampByte,
  paintRunePortalGate,
  type PaintDefinition,
  type PatchContext,
} from './canvas.ts';
import { packTile, type TileMapEditor } from './tilemap.ts';

function appendSlot(tilemap: TileMapEditor, col: number, row: number, packed: number): void {
  const cell = tilemap.getCell(col, row);
  const next = [...cell.slots];
  const emptyIdx = next.indexOf(-1);
  if (emptyIdx >= 0) next[emptyIdx] = packed;
  else next[4] = packed;
  tilemap.setCell(col, row, { slots: next });
}

// S01: berkel-capital (set00)
// Adapt the northeast grass strip at rows 6..8 under the castle wall into a flush paved stone plaza alcove
// BEFORE baking the canonical door-of-memories-1d4383e7-022 landmark.
function editBerkelCapitalTiles(tilemap: TileMapEditor): void {
  // Replace the grass bed under the castle wall base (rows 6..7, cols 33..38) with matching grey stone paving
  // while keeping all original castle-wall masonry overlays (1661, 1639, 1743, 1736, 1740, 1741) and cast shadows.
  tilemap.setCell(35, 6, { base: 1336, slots: [packTile(1639), -1, -1, -1, -1], shadow1: packTile(1819), shadow2: -1 });
  tilemap.setCell(36, 6, { base: 1335, slots: [packTile(1743), -1, -1, -1, -1], shadow1: packTile(1820), shadow2: -1 });
  tilemap.setCell(37, 6, { base: 1336, slots: [packTile(1736), -1, -1, -1, -1], shadow1: packTile(1821), shadow2: -1 });

  tilemap.setCell(33, 7, { base: 1328, slots: [packTile(1661), -1, -1, -1, -1], shadow1: -1, shadow2: packTile(1834) });
  tilemap.setCell(34, 7, { base: 1327, slots: [packTile(1740), -1, -1, -1, -1], shadow1: -1, shadow2: packTile(1832) });
  tilemap.setCell(35, 7, { base: 1328, slots: [-1, -1, -1, -1, -1], shadow1: -1, shadow2: packTile(1832) });
  tilemap.setCell(36, 7, { base: 1327, slots: [-1, -1, -1, -1, -1], shadow1: -1, shadow2: packTile(1832) });
  tilemap.setCell(37, 7, { base: 1328, slots: [-1, -1, -1, -1, -1], shadow1: -1, shadow2: packTile(1833) });
  tilemap.setCell(38, 7, { base: 1327, slots: [packTile(1741), -1, -1, -1, -1], shadow1: -1, shadow2: packTile(1834) });

  // Clear the grass curb row at r=8 (cols 34..37) into continuous flush stone paving with subtle wall shadow
  tilemap.setCell(34, 8, { base: 1335, slots: [-1, -1, -1, -1, -1], shadow1: -1, shadow2: packTile(1845) });
  tilemap.setCell(35, 8, { base: 1336, slots: [-1, -1, -1, -1, -1], shadow1: -1, shadow2: packTile(1845) });
  tilemap.setCell(36, 8, { base: 1335, slots: [-1, -1, -1, -1, -1], shadow1: -1, shadow2: packTile(1845) });
  tilemap.setCell(37, 8, { base: 1336, slots: [-1, -1, -1, -1, -1], shadow1: -1, shadow2: packTile(1845) });
}

function paintBerkelMemoryDoor(context: PatchContext): void {
  paintRunePortalGate(context, {
    sprite: MEMORY_DOOR_SPRITE,
    destX: 514,
    destY: 114,
    flipX: false,
    shadowColor: [20, 24, 32],
    shadowMaxAlpha: 0.48,
    reflectionColor: [72, 168, 245],
    reflectionMaxAlpha: 0.24,
    energyMaxAlpha: 0.80,
    energyColor: (core, swirl) => [
      clampByte(42 + core * 110 + swirl * 28),
      clampByte(135 + core * 95 + swirl * 22),
      clampByte(212 + core * 43),
    ],
    stoneScale: [0.95, 0.93, 0.89],
    runeTone: (r, g, b) => [clampByte(r * 0.96), clampByte(g * 1.08), clampByte(b * 1.12)],
  });
}

// S02: kiyan-s-memory-layer-1-631d46d8 (set04)
// Transplant Layer 1's OWN native east slanted stone doorway (c=22..23, r=8..11) onto the identical
// northeast slanted cliff face at c=19..20, r=3..6.
function editMemoryLayer1Tiles(tilemap: TileMapEditor): void {
  appendSlot(tilemap, 19, 3, packTile(1882, true));
  appendSlot(tilemap, 20, 3, packTile(1881, true));

  appendSlot(tilemap, 19, 4, packTile(1888, true));
  tilemap.setCell(20, 4, { base: 1887, baseFlip: true, slots: [-1, -1, -1, -1, -1] });

  appendSlot(tilemap, 19, 5, packTile(1893, true));
  tilemap.setCell(20, 5, { base: 1892, baseFlip: true, slots: [-1, -1, -1, -1, -1] });

  appendSlot(tilemap, 19, 6, packTile(1898, true));
  appendSlot(tilemap, 20, 6, packTile(1897, true));
}

// S03: kiyan-s-memory-layer-2-85e3306a (set06)
// Open a 3-tile-wide native set06 cave passage on the southwest rim (c=7..9, r=20..22),
// using the exact curved rock corners of Layer 2's own south exit (c=12..16, r=20..22).
function editMemoryLayer2Tiles(tilemap: TileMapEditor): void {
  // Left curved rock lip: (5,19) t:556 -> (6,19) t:521 already turn down into col 6 vertical rim t:542
  tilemap.setCell(6, 20, { base: 618, top: packTile(542) });
  tilemap.setCell(6, 21, { base: 618, top: packTile(542) });
  tilemap.setCell(6, 22, { base: 618, top: packTile(542) });

  // Clear jutting top lip at (8..10, 19) and open 3-tile-wide cave floor corridor across cols 7..9 (rows 19..22)
  for (let c = 7; c <= 9; c++) {
    tilemap.setCell(c, 19, { base: c === 7 ? 555 : 618, slots: [-1, -1, -1, -1, -1], top: -1 });
    for (let r = 20; r <= 22; r++) {
      tilemap.setCell(c, r, {
        base: (c + r) % 2 === 0 ? 617 : 618,
        baseFlip: r === 21 && c === 7,
        slots: [-1, -1, -1, -1, -1],
        top: -1,
      });
    }
  }

  // Right curved rock lip along col 10..11: (10,20) t:530 smoothly meets original (11,20) t:535 -> (12,20) t:521
  tilemap.setCell(10, 19, { base: 618, top: -1 });
  tilemap.setCell(10, 20, { base: 618, top: packTile(530) });
  tilemap.setCell(10, 21, { base: 618, top: packTile(541) });
  tilemap.setCell(10, 22, { base: 618, top: packTile(541) });
  tilemap.setCell(11, 21, { base: 617, top: packTile(1781) });
}

// S04: kiyan-s-memory-layer-3-b767da17 (set00)
// Place the native set00 red-carpeted castle staircase (featureId=125, same as guardpost-floor-2 / sanctus-church)
// flush on the unobstructed southeast angled wall edge (c=18..22, r=19..22).
function editMemoryLayer3Tiles(tilemap: TileMapEditor): void {
  // Move the diagonal black-void wall rim (1439/1440/1442) from canopy `top` into ground `slots` on the 4 cells
  // beneath the staircase so the diagonal black edge stays seamless while featL2 (125) renders cleanly on top of it!
  const moveTopToSlot = (col: number, row: number): void => {
    const cell = tilemap.getCell(col, row);
    if (cell.top >= 0) {
      appendSlot(tilemap, col, row, cell.top);
      tilemap.setCell(col, row, { top: -1 });
    }
  };
  moveTopToSlot(19, 21);
  moveTopToSlot(20, 20);
  moveTopToSlot(20, 21);
  moveTopToSlot(21, 20);
  moveTopToSlot(21, 21);
  tilemap.addFeature(2, 125, 20 * 16 + 4, 21 * 16 + 6, false);
}

// S05: kiyan-s-memory-layer-4-d2d5bba8 (set05)
// Open a wide 2-tile-tall native set05 icy-cliff west canyon pass at c=0..2, r=10..16 (between the west doorway and SW pine tree)
// using Layer 4's own 447..488 snow-cliff end-caps, cast shadows, and snowbank ridges so the trigger sits flush at c=2..3, r=15.
function editMemoryLayer4Tiles(tilemap: TileMapEditor): void {
  // Upper snowy cliff wall turning west cleanly along r=10..12, with SE cliff end-cap at col 1 (450 -> 459 -> 467 -> s[476])
  tilemap.setCell(0, 10, { base: 451, slots: [-1, -1, -1, -1, -1], shadow1: -1 });
  tilemap.setCell(1, 10, { base: 450, slots: [-1, -1, -1, -1, -1], shadow1: -1 });

  tilemap.setCell(0, 11, { base: 460, slots: [-1, -1, -1, -1, -1], shadow1: -1 });
  tilemap.setCell(1, 11, { base: 459, slots: [-1, -1, -1, -1, -1], shadow1: -1 });

  tilemap.setCell(0, 12, { base: 468, slots: [-1, -1, -1, -1, -1], shadow1: -1 });
  tilemap.setCell(1, 12, { base: 467, slots: [-1, -1, -1, -1, -1], shadow1: -1 });

  // Upper cliff foot + soft cast shadow along r=13, transitioning cleanly into wide open snow pass
  tilemap.setCell(0, 13, { base: 116, slots: [packTile(477), -1, -1, -1, -1], shadow1: packTile(1820) });
  tilemap.setCell(1, 13, { base: 117, slots: [packTile(476), -1, -1, -1, -1], shadow1: packTile(1820) });
  tilemap.setCell(2, 13, { base: 127, slots: [packTile(485), -1, -1, -1, -1], shadow1: packTile(1831) });
  tilemap.setCell(3, 13, { base: 128, slots: [-1, -1, -1, -1, -1], shadow1: -1 });

  // Wide 2-row open snowy canyon floor pass along r=14..15 (flush with trigger at c=2..3, r=15)
  tilemap.setCell(0, 14, { base: 128, slots: [-1, -1, -1, -1, -1], shadow1: packTile(1832) });
  tilemap.setCell(1, 14, { base: 129, slots: [-1, -1, -1, -1, -1], shadow1: packTile(1832) });
  tilemap.setCell(2, 14, { base: 118, slots: [-1, -1, -1, -1, -1], shadow1: -1 });
  tilemap.setCell(3, 14, { base: 115, slots: [-1, -1, -1, -1, -1], shadow1: -1 });

  tilemap.setCell(0, 15, { base: 115, slots: [-1, -1, -1, -1, -1], shadow1: -1 });
  tilemap.setCell(1, 15, { base: 116, slots: [-1, -1, -1, -1, -1], shadow1: -1 });
  tilemap.setCell(2, 15, { base: 130, slots: [-1, -1, -1, -1, -1], shadow1: -1 });

  // Lower south snowbank ridge along r=16 (horizontal 447 -> diagonal corner 448 -> existing 456/457)
  tilemap.setCell(0, 16, { base: 121, slots: [packTile(447), -1, -1, -1, -1], shadow1: -1 });
  tilemap.setCell(1, 16, { base: 95, slots: [packTile(447), -1, -1, -1, -1], shadow1: -1 });
  tilemap.setCell(2, 16, { base: 116, slots: [packTile(448), -1, -1, -1, -1], shadow1: -1 });
}

// S06: eldorn-forest-3-6672bfd8 (set00)
// Remove the colliding bone debris slot (229) at (26,16) on the eastern stone ritual pad
// while preserving the original curved ancient stone ring, BEFORE painting the jade-cyan Spirit Rift.
function editEldornForest3Tiles(tilemap: TileMapEditor): void {
  tilemap.setCell(26, 16, { base: 205, slots: [-1, -1, -1, -1, -1] });
}

function paintEldornSpiritRift(context: PatchContext): void {
  paintRunePortalGate(context, {
    sprite: LEAP_GATE_SPRITE,
    destX: 392,
    destY: 204,
    flipX: true,
    shadowColor: [12, 18, 14],
    shadowMaxAlpha: 0.50,
    reflectionColor: [64, 228, 186],
    reflectionMaxAlpha: 0.30,
    energyMaxAlpha: 0.84,
    energyColor: (core, swirl) => [
      clampByte(44 + core * 126 + swirl * 30),
      clampByte(192 + core * 58 + swirl * 14),
      clampByte(174 + core * 72),
    ],
    stoneScale: [0.82, 0.88, 0.80],
    runeTone: (_r, g, b) => [clampByte(g * 0.48), clampByte(b * 1.08), clampByte(b * 0.94)],
  });
}

// S07: goblin-s-lair-3-82cc1474 (set09)
// Overlay the native set09 recessed dark cave tunnel (527/528/529 + 538/539/540 from shadow-training-dungeon1)
// onto the EXACT matching stalactite slope already present at c=11..13, r=14..15 (469,470,460 / 478,479,468).
function editGoblinLair3Tiles(tilemap: TileMapEditor): void {
  // Keep original r=14 stalactites (469, 470, 460) and overlay cave arch crown (527, 528, 529)
  appendSlot(tilemap, 11, 14, packTile(527));
  appendSlot(tilemap, 12, 14, packTile(528));
  appendSlot(tilemap, 13, 14, packTile(529));

  // Keep original r=15 base & edge tiles (559{s[478]}, 468) and carve the recessed black cave mouth (538, 539, 540)
  appendSlot(tilemap, 11, 15, packTile(538));
  tilemap.setCell(12, 15, { base: 539, slots: [-1, -1, -1, -1, -1] });
  appendSlot(tilemap, 13, 15, packTile(540));

  // Finish the slanted black cave-mouth floor taper (545, 546 from shadow-training-dungeon1) cleanly into the cave floor
  tilemap.setCell(12, 16, { base: 545, slots: [-1, -1, -1, -1, -1] });
  tilemap.setCell(13, 16, { base: 546, slots: [-1, -1, -1, -1, -1] });
}

// S08: goblin-s-lair-2-86774f0b (set09)
// Overlay the native set09 recessed dark cave tunnel (527..540) onto the matching stalactite slope
// directly behind Chef Robbie (c=7..9, r=2..3 -> leading to goblin-s-kitchen).
function editGoblinLair2Tiles(tilemap: TileMapEditor): void {
  // (7,2)=469, (8,2)=470 already match; adapt (9,1..3) smoothly into the right arch side (460 / 468)
  appendSlot(tilemap, 7, 2, packTile(527));
  appendSlot(tilemap, 8, 2, packTile(528));
  tilemap.setCell(9, 2, { base: 460, slots: [packTile(529), -1, -1, -1, -1] });

  appendSlot(tilemap, 7, 3, packTile(538));
  tilemap.setCell(8, 3, { base: 539, slots: [-1, -1, -1, -1, -1] });
  tilemap.setCell(9, 3, { base: 468, slots: [packTile(540), -1, -1, -1, -1] });

  // Finish the slanted black cave-mouth floor taper (545, 546 from shadow-training-dungeon1) cleanly into the dark floor
  tilemap.setCell(8, 4, { base: 545, slots: [-1, -1, -1, -1, -1] });
  tilemap.setCell(9, 4, { base: 546, slots: [-1, -1, -1, -1, -1] });
}

// S09: land-of-exile-2-859138cb (set04)
// Open a 3-tile-wide native set04 south-left dark brick corridor (c=8..10, r=32..34),
// matching land-of-exile-2's own south exit (c=14..20, r=32..34).
function editLandOfExile2Tiles(tilemap: TileMapEditor): void {
  tilemap.setCell(6, 32, { top: packTile(704) });
  tilemap.setCell(7, 32, { top: packTile(705) });
  tilemap.setCell(7, 33, { base: 751, top: packTile(677) });
  tilemap.setCell(7, 34, { base: 755, top: packTile(685) });

  tilemap.setCell(8, 32, { base: 755, top: -1 });
  tilemap.setCell(9, 32, { base: 756, top: -1 });
  tilemap.setCell(10, 32, { base: 757, top: -1 });
  tilemap.setCell(8, 33, { base: 752, top: -1 });
  tilemap.setCell(9, 33, { base: 759, top: -1 });
  tilemap.setCell(10, 33, { base: 753, top: -1 });
  tilemap.setCell(8, 34, { base: 756, top: -1 });
  tilemap.setCell(9, 34, { base: 757, top: -1 });
  tilemap.setCell(10, 34, { base: 758, top: -1 });

  tilemap.setCell(11, 32, { top: packTile(706) });
  tilemap.setCell(12, 32, { top: packTile(707) });
  tilemap.setCell(11, 33, { base: 759, top: packTile(684) });
  tilemap.setCell(11, 34, { base: 757, top: packTile(692) });
}

// S10: land-of-exile-4-dffe6d0c (set04)
// Open a native set04 left-wall brick corridor (c=0..6, r=24..32) using the exact 90-degree
// vertical-to-horizontal brick wall corner from land-of-exile-9-1c78a4b7 (c=8..12, r=1..5).
function editLandOfExile4Tiles(tilemap: TileMapEditor): void {
  // Upper brick wall across cols 0..6, rows 24..28:
  // cols 0..5 use the repeating horizontal brick wall (666/667 -> 672/673 -> 680/681 -> 688/689 -> 695/696)
  // col 6 uses the exact 90-degree vertical corner (670 -> 678 -> 686 -> 693 -> 759{s[699]}) joining r=23 t:685!
  const wallRows: readonly (readonly [number, number])[] = [
    [666, 667],
    [672, 673],
    [680, 681],
    [688, 689],
    [695, 696],
  ];
  for (let dy = 0; dy < wallRows.length; dy++) {
    const r = 24 + dy;
    const [evenTile, oddTile] = wallRows[dy]!;
    for (let c = 0; c <= 5; c++) {
      tilemap.setCell(c, r, {
        base: c % 2 === 0 ? evenTile : oddTile,
        slots: [-1, -1, -1, -1, -1],
        top: -1,
      });
    }
  }
  tilemap.setCell(6, 24, { base: 670, slots: [-1, -1, -1, -1, -1], top: -1 });
  tilemap.setCell(6, 25, { base: 678, slots: [-1, -1, -1, -1, -1], top: -1 });
  tilemap.setCell(6, 26, { base: 686, slots: [-1, -1, -1, -1, -1], top: -1 });
  tilemap.setCell(6, 27, { base: 693, slots: [-1, -1, -1, -1, -1], top: -1 });
  tilemap.setCell(6, 28, { base: 759, slots: [packTile(699), -1, -1, -1, -1], top: -1 });

  // Open dark brick floor corridor across cols 0..6, rows 29..31
  const floorPattern: readonly (readonly [number, number, number, number])[] = [
    [757, 758, 755, 756],
    [751, 752, 759, 753],
    [755, 756, 757, 758],
  ];
  for (let dy = 0; dy < 3; dy++) {
    const r = 29 + dy;
    const pat = floorPattern[dy]!;
    for (let c = 0; c <= 6; c++) {
      tilemap.setCell(c, r, {
        base: pat[c % 4]!,
        slots: [-1, -1, -1, -1, -1],
        top: -1,
      });
    }
  }

  // Bottom canopy lip across cols 0..4 (t:710), turning smoothly down into col 6 vertical wall (t:704 -> t:705)
  const bottomFloor: readonly number[] = [759, 753, 751, 752, 759, 753, 751];
  for (let c = 0; c <= 4; c++) {
    tilemap.setCell(c, 32, { base: bottomFloor[c]!, slots: [-1, -1, -1, -1, -1], top: packTile(710) });
  }
  tilemap.setCell(5, 32, { base: bottomFloor[5]!, slots: [-1, -1, -1, -1, -1], top: packTile(704) });
  tilemap.setCell(6, 32, { base: 759, slots: [-1, -1, -1, -1, -1], top: packTile(705) });
}

export const INTERNAL_PAINTS: Readonly<Record<string, PaintDefinition>> = {
  'berkel-capital': {
    externalSprites: [MEMORY_DOOR_SPRITE],
    editTiles: editBerkelCapitalTiles,
    paint: paintBerkelMemoryDoor,
  },
  'kiyan-s-memory-layer-1-631d46d8': {
    editTiles: editMemoryLayer1Tiles,
  },
  'kiyan-s-memory-layer-2-85e3306a': {
    editTiles: editMemoryLayer2Tiles,
  },
  'kiyan-s-memory-layer-3-b767da17': {
    editTiles: editMemoryLayer3Tiles,
  },
  'kiyan-s-memory-layer-4-d2d5bba8': {
    editTiles: editMemoryLayer4Tiles,
  },
  'eldorn-forest-3-6672bfd8': {
    externalSprites: [LEAP_GATE_SPRITE],
    editTiles: editEldornForest3Tiles,
    paint: paintEldornSpiritRift,
  },
  'goblin-s-lair-3-82cc1474': {
    editTiles: editGoblinLair3Tiles,
  },
  'goblin-s-lair-2-86774f0b': {
    editTiles: editGoblinLair2Tiles,
  },
  'land-of-exile-2-859138cb': {
    editTiles: editLandOfExile2Tiles,
  },
  'land-of-exile-4-dffe6d0c': {
    editTiles: editLandOfExile4Tiles,
  },
};
