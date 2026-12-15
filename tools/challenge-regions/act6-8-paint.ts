import type { PaintDefinition } from './canvas.ts';
import { packTile, type TileMapEditor } from './tilemap.ts';

function whiteSnowTile(col: number, row: number): number {
  const evenRow = [44, 45, 46, 47] as const;
  const oddRow = [54, 55, 56, 57] as const;
  return (row & 1) === 0 ? evenRow[col & 3]! : oddRow[col & 3]!;
}

function appendSlot(tilemap: TileMapEditor, col: number, row: number, packed: number): void {
  const cell = tilemap.getCell(col, row);
  const next = [...cell.slots];
  const emptyIdx = next.findIndex(v => v < 0);
  if (emptyIdx >= 0) {
    next[emptyIdx] = packed;
    tilemap.setCell(col, row, { slots: next });
  }
}

function editSnowfieldCliffsEastBridge(tilemap: TileMapEditor): void {
  // Remove the tiny dark rock-shell at (21,11) + its ground shadow at (344,184) and the pebble at (20,9)
  // directly under the SW bridgehead so the wooden planks rest on clean snow.
  tilemap.setCell(20, 9, { slots: [-1, -1, -1, -1, -1] });
  tilemap.setCell(21, 11, { slots: [-1, -1, -1, -1, -1] });
  tilemap.clearFeaturesInPixelBox(336, 176, 16, 16, [2]);

  // Transplant eternal-snowy-valley-f39c6607's native set05 rope-bound snow-dusted wooden plank bridge
  // (tiles 1859F..1874F, c=25..31, r=28..34) shifted by (-5, -22) onto snowfield-cliffs c=20..26, r=6..12.
  // Clears both the fallen log above (y<=132) and the stone boulder below (y>=190), while keeping the
  // intact cliff face and blue ocean cove visible both north and south of the bridge span.
  const bridgeOverlays: ReadonlyArray<readonly [number, number, readonly number[]]> = [
    // r=6 (sr=28)
    [26, 6, [packTile(1862, true)]],
    // r=7 (sr=29)
    [24, 7, [packTile(1862, true)]],
    [25, 7, [packTile(1861, true)]],
    [26, 7, [packTile(1874, true), packTile(1868, true)]],
    // r=8 (sr=30)
    [22, 8, [packTile(1862, true)]],
    [23, 8, [packTile(1861, true)]],
    [24, 8, [packTile(1868, true), packTile(1860, true), packTile(1874, true)]],
    [25, 8, [packTile(1859, true), packTile(1873, true)]],
    [26, 8, [packTile(1866, true), packTile(1862, true)]],
    // r=9 (sr=31)
    [20, 9, [packTile(1862, true)]],
    [21, 9, [packTile(1861, true)]],
    [22, 9, [packTile(1868, true)]],
    [23, 9, [packTile(1867, true)]],
    [24, 9, [packTile(1862, true), packTile(1866, true)]],
    [25, 9, [packTile(1861, true), packTile(1865, true)]],
    [26, 9, [packTile(1860, true), packTile(1872, true), packTile(1874, true)]],
    // r=10 (sr=32)
    [20, 10, [packTile(1874, true)]],
    [21, 10, [packTile(1873, true)]],
    [22, 10, [packTile(1862, true), packTile(1866, true)]],
    [23, 10, [packTile(1861, true), packTile(1865, true)]],
    [24, 10, [packTile(1868, true), packTile(1872, true)]],
    [25, 10, [packTile(1867, true)]],
    [26, 10, [packTile(1866, true)]],
    // r=11 (sr=33)
    [22, 11, [packTile(1874, true), packTile(1872, true)]],
    [23, 11, [packTile(1873, true)]],
    [24, 11, [packTile(1866, true)]],
    [25, 11, [packTile(1865, true)]],
    [26, 11, [packTile(1872, true)]],
    // r=12 (sr=34)
    [24, 12, [packTile(1872, true)]],
  ];

  for (const [col, row, tiles] of bridgeOverlays) {
    for (const packed of tiles) {
      appendSlot(tilemap, col, row, packed);
    }
  }
}

function editSnowfield5SouthPass(tilemap: TileMapEditor): void {
  // Build a 100% native set05 bright-white snow road leading cleanly south to r=20 (matching snowfield-5's
  // own north exit tiles 44..47 / 54..57 & snow-fey-village's exact green-to-white autotile transitions),
  // staying strictly on dry ground (never touching the shoreline/water at r=17 c>=14, r=18 c>=14, r=19 c>=16).
  const patches: ReadonlyArray<readonly [number, number, number]> = [
    // r=18: smooth top snow-edge cap on dry 60..63 tundra snow
    [11, 18, 0],
    [12, 18, 1],
    [13, 18, 2],
    // r=19: smooth transition band flaring cleanly across dry c=10..15
    [10, 19, 7],
    [11, 19, 8],
    [12, 19, 9],
    [13, 19, 10],
    [14, 19, 11],
    [15, 19, 12],
    // r=20: main bright white snow exit road with native left (20,21) & right (22,23) transitions
    [11, 20, 20],
    [12, 20, 21],
    [13, 20, whiteSnowTile(13, 20)],
    [14, 20, whiteSnowTile(14, 20)],
    [15, 20, whiteSnowTile(15, 20)],
    [16, 20, 22],
    [17, 20, 23],
  ];
  for (const [c, r, base] of patches) {
    tilemap.setCell(c, r, { base });
  }

  // Clear stray tiny pebbles directly on the center of the new snow road threshold.
  tilemap.setCell(13, 20, { slots: [-1, -1, -1, -1, -1] });
  tilemap.setCell(15, 20, { slots: [-1, -1, -1, -1, -1] });
}

function editSnowFeyVillageNorthRoad(tilemap: TileMapEditor): void {
  // Continue snow-fey-village's own bright white snow highway (44..47 / 54..57 at r=7..11) seamlessly
  // all the way north to r=0 across the open forest corridor (c=24..28), keeping all native pine
  // trunks and top canopies intact.
  for (let r = 0; r <= 6; r++) {
    for (let c = 24; c <= 28; c++) {
      tilemap.setCell(c, r, { base: whiteSnowTile(c, r) });
    }
  }
  for (let r = 0; r <= 3; r++) {
    tilemap.setCell(29, r, { base: whiteSnowTile(29, r) });
  }
  // Clear stray tiny ground pebbles inside the northern corridor center.
  tilemap.setCell(26, 0, { slots: [-1, -1, -1, -1, -1] });
  tilemap.setCell(27, 3, { slots: [-1, -1, -1, -1, -1] });
}

function editEternalSnowyForest1SouthRoad(tilemap: TileMapEditor): void {
  // Extend eternal-snowy-forest-1's bright white snow floor (r=29..30) continuously through its south
  // opening (c=30..33, r=30..34) between the existing native snowbanks (c=29: s[255], c=34: s[254]).
  for (let r = 30; r <= 34; r++) {
    for (let c = 30; c <= 33; c++) {
      tilemap.setCell(c, r, { base: whiteSnowTile(c, r) });
    }
  }
  // Clear stray pebbles inside the corridor center.
  tilemap.setCell(31, 31, { slots: [-1, -1, -1, -1, -1] });
  tilemap.setCell(31, 34, { slots: [-1, -1, -1, -1, -1] });
}

function editForestGraveyardNorthCrypt(tilemap: TileMapEditor): void {
  // Carve mist-forest-2's 100% native set05 arched stone crypt / cave mouth (s[293,294 / 298,299 / 303,304])
  // into the NE mossy cliff wall at c=17..18, r=7..9 — exact tile-for-tile match with existing cliff tiles
  // 268/269, s[275]/276, and h1:1833/s[280], completely clear of all grave slabs, gravestones, and flowers.
  appendSlot(tilemap, 17, 7, packTile(293));
  appendSlot(tilemap, 18, 7, packTile(294));
  appendSlot(tilemap, 17, 8, packTile(298));
  appendSlot(tilemap, 18, 8, packTile(299));
  tilemap.setCell(18, 8, { shadow1: packTile(1822) });
  appendSlot(tilemap, 17, 9, packTile(303));
  appendSlot(tilemap, 18, 9, packTile(304));
}

function editFinalSealCenterDoors(tilemap: TileMapEditor): void {
  // L13B (NW '/' diagonal wall): replace sealed cogwheel niche (c=3..5, r=4..7) with sealed-room-south's
  // exact native set07 recessed arched stone doorway (c=3..5, r=4..7).
  tilemap.copyTileBlock('sealed-room-south-52aee6b4', 3, 4, 3, 4, 3, 4);

  // Adapt the glowing trench directly below L13B (c=3..7, r=8..9) into a clean native set07 '^' stone-rimmed
  // corner (804|805|808|809 over 812|813|816|817) so there is zero horizontal cut under the doorway threshold.
  tilemap.setCell(3, 8, { base: 750, slots: [-1, -1, -1, -1, -1] });
  tilemap.setCell(4, 8, { base: 804 });
  tilemap.setCell(5, 8, { base: 805 });
  tilemap.setCell(6, 8, { base: 808 });
  tilemap.setCell(7, 8, { base: 809 });
  tilemap.setCell(4, 9, { base: 812 });
  tilemap.setCell(5, 9, { base: 813 });

  // L14A (NE '\' diagonal wall): replace sealed cogwheel niche (c=19..21, r=4..7) with sealed-room-south's
  // exact native set07 mirrored recessed arched stone doorway (c=18..20, r=4..7).
  tilemap.copyTileBlock('sealed-room-south-52aee6b4', 18, 4, 3, 4, 19, 4);
}

function editFinalSealedBossRoomDoors(tilemap: TileMapEditor): void {
  // L14B (NW '/' diagonal wall): replace sealed cogwheel niche (c=2..4, r=3..6) with sealed-room-south's
  // exact native set07 recessed arched stone doorway (c=3..5, r=4..7).
  tilemap.copyTileBlock('sealed-room-south-52aee6b4', 3, 4, 3, 4, 2, 3);

  // Replace the old dead-end NW trench spur (c=2..10, r=7..10) with a clean dark flagstone doorstep
  // and a seamless continuous '/' glowing moat matching sealed-room-south's layout.
  tilemap.setCell(2, 7, { base: 750, slots: [-1, -1, -1, -1, -1] });
  tilemap.setCell(3, 7, { base: 751 });
  tilemap.setCell(4, 7, { base: 752 });
  tilemap.setCell(5, 7, { base: 757 });
  tilemap.setCell(6, 7, { base: 758 });
  tilemap.setCell(3, 8, { base: 751 });
  tilemap.setCell(4, 8, { base: 752 });
  tilemap.setCell(5, 8, { base: 759 });
  tilemap.setCell(6, 8, { base: 753 });
  tilemap.setCell(7, 8, { base: 751 });
  tilemap.setCell(8, 8, { base: 752 });
  tilemap.setCell(9, 8, { base: 804 });
  tilemap.setCell(10, 8, { base: 805 });
  tilemap.setCell(5, 9, { base: 758 });
  tilemap.setCell(6, 9, { base: 755 });
  tilemap.setCell(7, 9, { base: 804 });
  tilemap.setCell(8, 9, { base: 805 });
  tilemap.setCell(7, 10, { base: 812 });
  tilemap.setCell(8, 10, { base: 813 });

  // L15A (NE '\' diagonal wall): replace sealed cogwheel niche (c=25..27, r=3..6) with sealed-room-south's
  // exact native set07 mirrored recessed arched stone doorway (c=18..20, r=4..7).
  tilemap.copyTileBlock('sealed-room-south-52aee6b4', 18, 4, 3, 4, 25, 3);

  // Mirror-clean the old dead-end NE trench spur (c=19..27, r=7..10) into a symmetric dark flagstone
  // doorstep and seamless continuous '\' glowing moat.
  tilemap.setCell(23, 7, { base: 759 });
  tilemap.setCell(24, 7, { base: 753 });
  tilemap.setCell(25, 7, { base: 751 });
  tilemap.setCell(26, 7, { base: 752 });
  tilemap.setCell(27, 7, { base: 754, slots: [-1, -1, -1, -1, -1] });
  tilemap.setCell(19, 8, { base: 808 });
  tilemap.setCell(20, 8, { base: 809 });
  tilemap.setCell(21, 8, { base: 758 });
  tilemap.setCell(22, 8, { base: 755 });
  tilemap.setCell(23, 8, { base: 756 });
  tilemap.setCell(24, 8, { base: 757 });
  tilemap.setCell(25, 8, { base: 758 });
  tilemap.setCell(26, 8, { base: 755 });
  tilemap.setCell(19, 9, { base: 816 });
  tilemap.setCell(20, 9, { base: 817 });
  tilemap.setCell(21, 9, { base: 808 });
  tilemap.setCell(22, 9, { base: 809 });
  tilemap.setCell(23, 9, { base: 758 });
  tilemap.setCell(24, 9, { base: 755 });
  tilemap.setCell(19, 10, { base: 824 });
  tilemap.setCell(20, 10, { base: 825 });
  tilemap.setCell(21, 10, { base: 816 });
  tilemap.setCell(22, 10, { base: 817 });
  tilemap.setCell(23, 10, { base: 808 });
}

function editElvenSanctuaryNorthGate(tilemap: TileMapEditor): void {
  // Embed kiyan-s-memory-layer-4's 100% native set05 carved frosted stone ancient temple archway
  // (c=13..15, r=0..3) directly into the exact matching icicle cliff wall between the twin columns
  // (c=12..14, r=1..4), preserving the surrounding icicle rim and courtyard snow floor seamlessly.
  tilemap.copyTileBlock('kiyan-s-memory-layer-4-d2d5bba8', 13, 0, 3, 4, 12, 1);

  // Add a 2-row frosted stone staircase descending from the archway threshold (c=12..14, r=5..6)
  // using elven-sanctuary-entrance's own native south staircase tiles (1633, 1634, 1632) with shadow h1:1832.
  tilemap.setCell(12, 5, { base: 1633, shadow1: packTile(1832) });
  tilemap.setCell(13, 5, { base: 1634, shadow1: packTile(1832) });
  tilemap.setCell(14, 5, { base: 1632, shadow1: packTile(1832) });
  tilemap.setCell(12, 6, { base: 1633 });
  tilemap.setCell(13, 6, { base: 1634 });
  tilemap.setCell(14, 6, { base: 1632 });
}

export const ACT6_8_PAINTS: Readonly<Record<string, PaintDefinition>> = {
  'snowfield-cliffs-caf97633': {
    editTiles: editSnowfieldCliffsEastBridge,
  },
  'snowfield-5-cd2e1c6a': {
    editTiles: editSnowfield5SouthPass,
  },
  'snow-fey-village-b6acd59c': {
    editTiles: editSnowFeyVillageNorthRoad,
  },
  'eternal-snowy-forest-1-e60f16ff': {
    editTiles: editEternalSnowyForest1SouthRoad,
  },
  'forest-graveyard-5c61d015': {
    editTiles: editForestGraveyardNorthCrypt,
  },
  'final-seal-s-center-93cc4231': {
    editTiles: editFinalSealCenterDoors,
  },
  'final-sealed-boss-room-0a1ba3bd': {
    editTiles: editFinalSealedBossRoomDoors,
  },
  'elven-sanctuary-entrance-36976f1d': {
    editTiles: editElvenSanctuaryNorthGate,
  },
};
