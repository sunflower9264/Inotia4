import type { PaintDefinition } from './canvas.ts';
import { packTile, type TileMapEditor } from './tilemap.ts';

/**
 * Frame the east end of a set07 obsidian hallway (road-of-renewal / road-of-truth)
 * with native Com2uS stepped obsidian wall shoulders (room-of-death + final-seal-s-center)
 * so the east corridor exit reads natively without touching walkable center tiles.
 */
function editSet07EastCorridorExit(
  tilemap: TileMapEditor,
  options: { clearNorthGrate?: boolean; southStepStartCol?: number } = {},
): void {
  if (options.clearNorthGrate) {
    tilemap.clearRect(47, 7, 3, 2, ['slots']);
  }

  // Native set07 north wall 1-row step-down shoulder at cols 47..49 (from room-of-death east exit)
  tilemap.copyTileBlock('room-of-death-e4cb9150', 40, 4, 2, 6, 47, 1, {
    layers: ['base', 'slots', 'top'],
    mask: (_dx, dy) => dy < 5,
  });
  tilemap.setCell(47, 6, { slot: [0, packTile(701)] });
  tilemap.setCell(48, 6, { slot: [0, packTile(702)] });
  tilemap.setCell(48, 1, { base: 1781, top: -1 });
  tilemap.setCell(49, 1, { base: 1781, slots: [-1, -1, -1, -1, -1], top: -1 });
  tilemap.setCell(49, 2, { base: 667, slots: [-1, -1, -1, -1, -1], top: -1 });
  tilemap.setCell(49, 3, { base: 673, slots: [-1, -1, -1, -1, -1], top: -1 });
  tilemap.setCell(49, 4, { base: 681, slots: [-1, -1, -1, -1, -1], top: -1 });
  tilemap.setCell(49, 5, { base: 689, slots: [-1, -1, -1, -1, -1], top: -1 });
  tilemap.setCell(49, 6, { base: 696, slots: [-1, -1, -1, -1, -1], top: -1 });

  // Native set07 south wall 1-row step-up canopy cap (from final-seal-s-center east exit: 706, 707, 710 / 711, 1781)
  const sc = options.southStepStartCol ?? 47;
  tilemap.setCell(sc, 15, { top: packTile(706) });
  tilemap.setCell(sc + 1, 15, { top: packTile(707) });
  if (sc + 2 < tilemap.width) tilemap.setCell(sc + 2, 15, { top: packTile(710) });
  tilemap.setCell(sc, 16, { top: packTile(711) });
  tilemap.setCell(sc + 1, 16, { top: packTile(1781) });
  if (sc + 2 < tilemap.width) tilemap.setCell(sc + 2, 16, { top: packTile(1781) });
}

/**
 * Place a 100% rounded-silhouette set05 snow-pine treetop dome rising from the bottom border
 * (exact top-edge canopy tile kit from phantom-forest-2 rows 41..42: 388, 389, 390, 391 / 439, 401, 402, 403).
 */
function stampRoundedSouthCanopyDome(tilemap: TileMapEditor, startCol: number, topRow: number, width: 2 | 3 | 4): void {
  if (width === 2) {
    tilemap.setCell(startCol, topRow, { top: packTile(388) });
    tilemap.setCell(startCol + 1, topRow, { top: packTile(391) });
    tilemap.setCell(startCol, topRow + 1, { top: packTile(439) });
    tilemap.setCell(startCol + 1, topRow + 1, { top: packTile(445) });
  } else if (width === 3) {
    tilemap.setCell(startCol, topRow, { top: packTile(388) });
    tilemap.setCell(startCol + 1, topRow, { top: packTile(389) });
    tilemap.setCell(startCol + 2, topRow, { top: packTile(391) });
    tilemap.setCell(startCol, topRow + 1, { top: packTile(439) });
    tilemap.setCell(startCol + 1, topRow + 1, { top: packTile(401) });
    tilemap.setCell(startCol + 2, topRow + 1, { top: packTile(445) });
  } else {
    tilemap.setCell(startCol, topRow, { top: packTile(388) });
    tilemap.setCell(startCol + 1, topRow, { top: packTile(389) });
    tilemap.setCell(startCol + 2, topRow, { top: packTile(390) });
    tilemap.setCell(startCol + 3, topRow, { top: packTile(391) });
    tilemap.setCell(startCol, topRow + 1, { top: packTile(439) });
    tilemap.setCell(startCol + 1, topRow + 1, { top: packTile(401) });
    tilemap.setCell(startCol + 2, topRow + 1, { top: packTile(402) });
    tilemap.setCell(startCol + 3, topRow + 1, { top: packTile(445) });
  }
}

function editRoadOfRenewal(tilemap: TileMapEditor): void {
  editSet07EastCorridorExit(tilemap, { clearNorthGrate: true, southStepStartCol: 47 });
}

function editHuntersCabin(tilemap: TileMapEditor): void {
  // Transplant the exact native set01 wooden interior arched stair door from healer-s-house
  // (c=12..13, r=2..6) flush into hunter-s-cabin's blank west wooden wall (c=2..3, r=5..9).
  tilemap.copyTileBlock('healer-s-house-d95340da', 12, 2, 2, 5, 2, 5, {
    layers: ['base', 'slots', 'shadow1', 'shadow2', 'top'],
  });
  // Preserve hunter-s-cabin's stone floor checkerboard parity (1276/1277 on r8, 1284/1285 on r9)
  tilemap.setCell(3, 8, { base: 1277 });
  tilemap.setCell(2, 9, { base: 1284 });
}

function editRoadOfTruth(tilemap: TileMapEditor): void {
  editSet07EastCorridorExit(tilemap, { clearNorthGrate: false, southStepStartCol: 47 });
}

function editPhantomForest1(tilemap: TileMapEditor): void {
  // Open the existing south ridge indentation (cols 30..35, rows 38..39) using native set05
  // south ridge framing (mist-village-1b503cf0 style), keeping the exact original snow base tiles
  // (45, 28, 10 on r38; 55, 56, 57 on r39) so there is zero color seam against row 37.
  tilemap.setCell(30, 38, { slots: [packTile(246), -1, -1, -1, -1] });
  tilemap.setCell(30, 39, { slots: [packTile(255), -1, -1, -1, -1] });

  // Open 3-tile-wide snow passage (cols 31..33, rows 38..39) + 2 native flat trail stones
  tilemap.setCell(31, 38, { slots: [packTile(231), -1, -1, -1, -1] });
  tilemap.setCell(32, 38, { slots: [-1, -1, -1, -1, -1] });
  tilemap.setCell(33, 38, { slots: [-1, -1, -1, -1, -1] });

  tilemap.setCell(31, 39, { slots: [-1, -1, -1, -1, -1] });
  tilemap.setCell(32, 39, { slots: [packTile(232), -1, -1, -1, -1] });
  tilemap.setCell(33, 39, { slots: [-1, -1, -1, -1, -1] });

  // Right ridge shoulder turns cleanly south at col 34 (234 -> 254)
  tilemap.setCell(34, 38, { slots: [packTile(234), -1, -1, -1, -1] });
  tilemap.setCell(34, 39, { slots: [packTile(254), -1, -1, -1, -1] });
  tilemap.setCell(35, 39, { slots: [-1, -1, -1, -1, -1] });
}

function editPhantomForest2(tilemap: TileMapEditor): void {
  // Refine the main-component north forest/cliff exit mouth (cols 12..14, rows 0..3)
  // in exact set05 north exit style (white-valley-2 / northern-winds-forest).
  tilemap.setCell(12, 0, { base: 61, slots: [-1, -1, -1, -1, -1] });
  tilemap.setCell(13, 0, { base: 62, slots: [packTile(231), -1, -1, -1, -1] });
  tilemap.setCell(14, 0, { base: 63, slots: [-1, -1, -1, -1, -1] });

  tilemap.setCell(12, 1, { base: 68, slots: [-1, -1, -1, -1, -1] });
  tilemap.setCell(13, 1, { base: 69, slots: [-1, -1, -1, -1, -1] });
  tilemap.setCell(14, 1, { base: 62, slots: [-1, -1, -1, -1, -1] });

  tilemap.setCell(12, 2, { base: 62, slots: [packTile(232), -1, -1, -1, -1] });
  tilemap.setCell(13, 2, { base: 63, slots: [-1, -1, -1, -1, -1] });
  tilemap.setCell(14, 2, { base: 68, slots: [-1, -1, -1, -1, -1] });

  tilemap.setCell(12, 3, { base: 68, slots: [-1, -1, -1, -1, -1] });
  tilemap.setCell(13, 3, { base: 69, slots: [packTile(233, true), -1, -1, -1, -1] });
  tilemap.setCell(14, 3, { base: 62, slots: [-1, -1, -1, -1, -1] });
}

function editBeach(tilemap: TileMapEditor): void {
  // === Door 1: L18B South Coast-Forest Trail (cols 18..25, rows 17..19) ===
  // Preserve beach's native rippled white sand seamlessly; place 2 clean rounded-top
  // set05 snow-pine treetop domes (strictly east of water and strictly below flower bush y=280!)
  // flanking the dry-sand south exit opening (cols 20..22), with native flat trail stones.
  stampRoundedSouthCanopyDome(tilemap, 18, 18, 2);
  stampRoundedSouthCanopyDome(tilemap, 23, 18, 3);
  // Clean dry sand in the trail mouth (cols 20..22, rows 17..19) with 2 native stepping stones
  tilemap.setCell(19, 17, { slots: [-1, -1, -1, -1, -1] });
  tilemap.setCell(20, 17, { base: 131, slots: [packTile(214), -1, -1, -1, -1] });
  tilemap.setCell(21, 17, { base: 132, slots: [-1, -1, -1, -1, -1] });
  tilemap.setCell(22, 17, { base: 133, slots: [-1, -1, -1, -1, -1] });
  tilemap.setCell(20, 18, { base: 119, slots: [packTile(231), -1, -1, -1, -1] });
  tilemap.setCell(21, 18, { base: 120, slots: [-1, -1, -1, -1, -1] });
  tilemap.setCell(22, 18, { base: 121, slots: [-1, -1, -1, -1, -1] });
  tilemap.setCell(20, 19, { base: 131, slots: [-1, -1, -1, -1, -1] });
  tilemap.setCell(21, 19, { base: 132, slots: [packTile(232), -1, -1, -1, -1] });
  tilemap.setCell(22, 19, { base: 133, slots: [packTile(215), -1, -1, -1, -1] });

  // === Door 2: L19A East Coast-Meadow Trail (cols 26..29, rows 3..9) ===
  // Preserve both existing coastal grass dunes (including the curved bottom border 95/96 on r=5)
  // completely intact, enrich their coastal reeds, and place 3 native flat coastal stepping stones
  // leading cleanly east between the two dunes.
  tilemap.setCell(28, 3, { slots: [packTile(200), -1, -1, -1, -1] });
  tilemap.setCell(28, 4, { slots: [packTile(211), -1, -1, -1, -1] });
  tilemap.setCell(27, 5, { slots: [packTile(231), -1, -1, -1, -1] });
  tilemap.setCell(28, 6, { slots: [packTile(232), -1, -1, -1, -1] });
  tilemap.setCell(29, 6, { slots: [packTile(233, true), -1, -1, -1, -1] });
  tilemap.setCell(26, 7, { slots: [packTile(214), -1, -1, -1, -1] });
  tilemap.setCell(29, 7, { slots: [packTile(215), -1, -1, -1, -1] });
}

function editSellenMeadows1(tilemap: TileMapEditor): void {
  // Open the SW valley mouth (cols 0..3, rows 31..38) by transplanting native set05
  // west cliff/ridge exit tiles from sellen-meadows-2's west exit (c=0..3, r=2..8).
  // Cliff terminates smoothly horizontally along row 33 with cast shadow on row 34.
  tilemap.setCell(0, 31, { base: 257, slots: [-1, -1, -1, -1, -1] });
  tilemap.setCell(0, 32, { base: 265, slots: [-1, -1, -1, -1, -1] });
  tilemap.setCell(0, 33, { base: 62, slots: [packTile(274), -1, -1, -1, -1], shadow1: packTile(1820) });
  tilemap.setCell(1, 33, { base: 62, slots: [packTile(274), -1, -1, -1, -1], shadow1: packTile(1820) });
  tilemap.setCell(0, 34, { base: 62, slots: [-1, -1, -1, -1, -1], shadow1: packTile(1832) });
  tilemap.setCell(1, 34, { base: 68, slots: [-1, -1, -1, -1, -1], shadow1: packTile(1832) });
  tilemap.setCell(2, 34, { shadow1: packTile(1844) });
  // Rows 35..37: open pale snow-meadow trail straight to x=0, removing the west curb (255/283/246)
  tilemap.setCell(0, 35, { base: 68, slots: [-1, -1, -1, -1, -1], shadow1: -1 });
  tilemap.setCell(1, 35, { base: 69, slots: [packTile(231), -1, -1, -1, -1], shadow1: -1 });
  tilemap.setCell(0, 36, { base: 62, slots: [-1, -1, -1, -1, -1] });
  tilemap.setCell(1, 36, { base: 63, slots: [-1, -1, -1, -1, -1] });
  tilemap.setCell(2, 36, { base: 68, slots: [packTile(232), -1, -1, -1, -1] });
  tilemap.setCell(0, 37, { base: 68, slots: [-1, -1, -1, -1, -1] });
  tilemap.setCell(1, 37, { base: 69, slots: [-1, -1, -1, -1, -1] });
  // Row 38: clean south ridge rim connecting smoothly into existing (2,38):s[246]
  tilemap.setCell(0, 38, { base: 30, slots: [packTile(235), -1, -1, -1, -1] });
  tilemap.setCell(1, 38, { base: 8, slots: [packTile(236), -1, -1, -1, -1] });
}

function editLakeSellen(tilemap: TileMapEditor): void {
  // Frame the south lakeside return exit (cols 18..28, rows 32..34) with two 100% rounded-top
  // set05 snow-pine canopy domes rising organically from row 34, keeping lake-sellen's native
  // snow & sage-meadow ground tiles completely seamless and guiding the opening with native trail stones.
  stampRoundedSouthCanopyDome(tilemap, 18, 33, 4);
  stampRoundedSouthCanopyDome(tilemap, 25, 33, 4);
  // Trail stones & coastal snow grass tufts along the open center path (cols 22..24, rows 32..34)
  tilemap.setCell(21, 33, { slots: [-1, -1, -1, -1, -1] });
  tilemap.setCell(22, 32, { slots: [packTile(214), -1, -1, -1, -1] });
  tilemap.setCell(23, 32, { slots: [packTile(231), -1, -1, -1, -1] });
  tilemap.setCell(24, 33, { slots: [packTile(232), -1, -1, -1, -1] });
  tilemap.setCell(22, 34, { slots: [packTile(233, true), -1, -1, -1, -1] });
  tilemap.setCell(24, 34, { slots: [packTile(215), -1, -1, -1, -1] });
}

export const ACT9_PAINTS: Readonly<Record<string, PaintDefinition>> = {
  'road-of-renewal-01db105a': {
    editTiles: editRoadOfRenewal,
  },
  'hunter-s-cabin-2b338220': {
    editTiles: editHuntersCabin,
  },
  'road-of-truth-4458f0db': {
    editTiles: editRoadOfTruth,
  },
  'phantom-forest-1-bbe4caac': {
    editTiles: editPhantomForest1,
  },
  'phantom-forest-2-19d246f5': {
    editTiles: editPhantomForest2,
  },
  'beach-146bd453': {
    editTiles: editBeach,
  },
  'sellen-meadows-1-47c5028a': {
    editTiles: editSellenMeadows1,
  },
  'lake-sellen-ad439b74': {
    editTiles: editLakeSellen,
  },
};
