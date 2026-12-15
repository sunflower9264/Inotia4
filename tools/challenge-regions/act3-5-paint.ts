import type { PaintDefinition } from './canvas.ts';
import type { TileMapEditor } from './tilemap.ts';

function editLeapGateDistrictEastPass(tilemap: TileMapEditor): void {
  // L05A (set00, East canyon pass at c=22..23, r=8..16):
  // Finish the upper sandstone cliff cleanly behind the cactus (r=8..11) using native set00
  // cliff base & drop shadows matching leap-gate-district's own c=22 cliff termination,
  // open sunlit desert sand cleanly to the east edge (r=12..14), and cap the lower mesa rim
  // cleanly along r=15..16 using leap-gate-district's own 453/454/463 rim tiles.
  tilemap.setCell(23, 8, { base: 470, slots: [-1], shadow1: -1 });
  tilemap.setCell(23, 9, { base: 479, slots: [-1], shadow1: -1 });
  tilemap.setCell(23, 10, { base: 84, slots: [482], shadow1: 1822 });
  tilemap.setCell(23, 11, { base: 118, slots: [-1], shadow1: 1834 });

  // Clean sunlit desert sand canyon pass running off the east border (c=22..23, r=12..14)
  tilemap.setCell(22, 12, { base: 77, slots: [-1], shadow1: 1845 });
  tilemap.setCell(23, 12, { base: 78, slots: [-1], shadow1: 1844 });
  tilemap.setCell(22, 13, { base: 87, slots: [-1], shadow1: -1 });
  tilemap.setCell(23, 13, { base: 88, slots: [-1], shadow1: -1 });
  tilemap.setCell(22, 14, { base: 70, slots: [-1], shadow1: -1 });
  tilemap.setCell(23, 14, { base: 71, slots: [-1], shadow1: -1 });

  // Lower sandstone mesa rim framing the bottom of the east canyon pass (r=15..16)
  tilemap.setCell(22, 15, { base: 80, slots: [453], shadow1: -1 });
  tilemap.setCell(23, 15, { base: 81, slots: [454], shadow1: -1 });
  tilemap.setCell(22, 16, { base: 105, slots: [463], shadow1: -1 });
  tilemap.setCell(23, 16, { base: 617, slots: [-1], shadow1: -1 });
}

function editKamuranHillsDoors(tilemap: TileMapEditor): void {
  // L05B (WEST, c=0, r=10..12) & L06A (SOUTH, c=7..10, r=18) on the SAME flat lower valley floor (set03).
  // ZERO cobblestones pasted onto sand and ZERO mismatched base-tile seams:
  // 1. Build a continuous native set03 low sandstone corner mesa across the SW corner (c=0..6, r=13..18)
  //    connecting L05B's southern rim directly to L06A's western rim (with the SW cactus & bush sitting
  //    naturally on the raised desert plateau, matching kamuran-wilderness & hakan-desert-2).
  // 2. Build a matching native set03 low sandstone SE corner rim (c=11..16, r=16..18) framing L06A's
  //    eastern side cleanly to the right map border.
  // Keep kamuran-hills' own sand `base` untouched on every rim-edge cell so ripples match 100%!

  // SW sandstone plateau rim (L05B bottom -> SW corner -> L06A left)
  tilemap.setCell(0, 13, { slots: [448] });
  tilemap.setCell(0, 14, { slots: [456] });
  tilemap.setCell(1, 14, { slots: [457] });
  tilemap.setCell(2, 14, { slots: [448] });

  tilemap.setCell(0, 15, { base: 553, slots: [-1] });
  tilemap.setCell(1, 15, { base: 617, slots: [-1] });
  tilemap.setCell(2, 15, { slots: [456] });
  tilemap.setCell(3, 15, { slots: [457] });
  tilemap.setCell(4, 15, { slots: [448] });

  tilemap.setCell(0, 16, { base: 617, slots: [-1] });
  tilemap.setCell(1, 16, { base: 554, slots: [-1] });
  tilemap.setCell(2, 16, { base: 617, slots: [-1] });
  tilemap.setCell(3, 16, { base: 555, slots: [-1] });
  tilemap.setCell(4, 16, { slots: [456] });
  tilemap.setCell(5, 16, { slots: [457] });
  tilemap.setCell(6, 16, { slots: [448] });

  tilemap.setCell(0, 17, { base: 554, slots: [-1] });
  tilemap.setCell(1, 17, { base: 617, slots: [-1] });
  tilemap.setCell(2, 17, { base: 553, slots: [-1] });
  tilemap.setCell(3, 17, { base: 617, slots: [-1] });
  tilemap.setCell(4, 17, { base: 555, slots: [-1] });
  tilemap.setCell(5, 17, { base: 617, slots: [-1] });
  tilemap.setCell(6, 17, { slots: [464] });

  tilemap.setCell(0, 18, { base: 617, slots: [-1] });
  tilemap.setCell(1, 18, { base: 555, slots: [-1] });
  tilemap.setCell(2, 18, { base: 617, slots: [-1] });
  tilemap.setCell(3, 18, { base: 554, slots: [-1] });
  tilemap.setCell(4, 18, { base: 617, slots: [-1] });
  tilemap.setCell(5, 18, { base: 553, slots: [-1] });
  tilemap.setCell(6, 18, { slots: [464] });

  // SE sandstone plateau rim (L06A right -> east border, clear of SE bone pile)
  tilemap.setCell(11, 16, { slots: [453] });
  tilemap.setCell(12, 16, { slots: [454] });
  tilemap.setCell(13, 16, { slots: [455] });
  tilemap.setCell(14, 16, { slots: [454] });
  tilemap.setCell(15, 16, { slots: [454] });
  tilemap.setCell(16, 16, { slots: [454] });

  tilemap.setCell(11, 17, { slots: [463] });
  tilemap.setCell(12, 17, { base: 617, slots: [-1] });
  tilemap.setCell(13, 17, { base: 553, slots: [-1] });
  tilemap.setCell(14, 17, { base: 617, slots: [-1] });
  tilemap.setCell(15, 17, { base: 554, slots: [-1] });
  tilemap.setCell(16, 17, { base: 617, slots: [-1] });

  tilemap.setCell(11, 18, { slots: [463] });
  tilemap.setCell(12, 18, { base: 554, slots: [-1] });
  tilemap.setCell(13, 18, { base: 617, slots: [-1] });
  tilemap.setCell(14, 18, { base: 555, slots: [-1] });
  tilemap.setCell(15, 18, { base: 617, slots: [-1] });
  tilemap.setCell(16, 18, { base: 553, slots: [-1] });
}

function editSecretSanctumNorthCorridor(tilemap: TileMapEditor): void {
  // L06B (set04, North corridor at c=15..20, r=0..8):
  // Copy secret-sanctum-2's exact 6-tile-wide north burgundy wall corridor (c=20..25, r=0..7)
  // shifted +1 row down to r=1..8 so wall jambs at c=15 and c=20 align cleanly between
  // secret-sanctum-1's existing corners at c=14 and c=21.
  tilemap.copyTileBlock('secret-sanctum-2-4e041f9e', 20, 0, 6, 8, 15, 1, {
    layers: ['base', 'slots', 'shadow1', 'shadow2', 'top'],
  });
  // Align corridor floor diamond masonry phase 100% with secret-sanctum-1's r=9 (1505..1508):
  // copy floor columns (c=16..19) from secret-sanctum-2's c=20..23, r=2..8 -> r=2..8
  // and fill r=0..1 with matching alternating floor rows (1497..1500 / 1505..1508).
  const evenRow = [1497, 1498, 1499, 1500] as const;
  const oddRow = [1505, 1506, 1507, 1508] as const;
  for (let r = 0; r <= 8; r++) {
    const seq = r % 2 === 0 ? evenRow : oddRow;
    for (let dx = 0; dx < 4; dx++) {
      tilemap.setCell(16 + dx, r, { base: seq[dx]! });
    }
  }
  // Align floor base underneath the left & right wall-base corners at r=8 with even row (1500 / 1497)
  tilemap.setCell(15, 8, { base: 1500 });
  tilemap.setCell(20, 8, { base: 1497 });

  // Extend top-row border caps cleanly at r=0 (c=15 left jamb cap, c=20 right jamb cap)
  tilemap.setCell(15, 0, { base: 1500, slots: [-1], top: 1393 });
  tilemap.setCell(20, 0, { base: 1497, slots: [-1], top: 1404 });
  // Clear inherited floor crest slots that would be shifted out of phase and re-place secret-sanctum-2's
  // aligned emblem carpet/crest cleanly at r=4..5 (matching even/odd floor grid)
  for (let r = 0; r <= 8; r++) {
    for (let c = 16; c <= 19; c++) {
      tilemap.setCell(c, r, { slots: [-1] });
    }
  }
  tilemap.copyTileBlock('secret-sanctum-2-4e041f9e', 21, 3, 4, 2, 16, 4, {
    layers: ['slots'],
  });
}

function editCliffRoadBorderPass(tilemap: TileMapEditor): void {
  // L07A (set00, North canyon pass at c=5..8, r=0..3):
  // cliff-road ALREADY has an authentic Com2uS north canyon pass with cliff side-walls & drop shadows!
  // ZERO flagstones and ZERO extra pasted rocks — only widen the worn dirt track cleanly at (5,0..1)
  // using cliff-road's own native dirt-path base tiles (40, 50) to match the 4-tile north exit.
  tilemap.setCell(5, 0, { base: 40 });
  tilemap.setCell(5, 1, { base: 50 });
}

function editBorderGatewayArchway(tilemap: TileMapEditor): void {
  // L07B (set10, NE stone gatehouse archway at c=22..25, r=4..9):
  // 1. Place ONLY the stone arch lintel, battlements & iron portcullis tiles strictly inside c=22..25
  //    (x=352..415, completely clear of BOTH red banners at x=311..347 and x=423..459!) onto `top`
  //    canopy so characters walk naturally underneath the archway.
  const topTiles: readonly (readonly [number, number, number])[] = [
    [22, 4, 1620], [23, 4, 1621], [24, 4, 1622], [25, 4, 1623],
    [22, 5, 1627], [23, 5, 1628], [24, 5, 1629], [25, 5, 1630],
    [22, 6, 1638], [23, 6, 1639], [24, 6, 1640], [25, 6, 1641],
    [22, 7, 1648], [25, 7, 1649],
  ];
  for (const [col, row, tid] of topTiles) {
    tilemap.setCell(col, row, { top: tid });
  }

  // 2. Keep clean shadowed native dirt underneath the arch and place subtle native set10 mossy
  //    stepping stones (s[232], s[233] from border-gateway's own south exit) on the sunlit approach
  //    leading seamlessly toward the archway — zero boxy paving slab!
  tilemap.setCell(22, 9, { slots: [232] });
  tilemap.setCell(24, 9, { slots: [233] });
}

function editSmugglersSouthSecretExit(tilemap: TileMapEditor): void {
  // L08A (set09, South cave tunnel exit at c=17..21, r=42..44):
  // Keep smugglers-secret-entrance-2's own crisp set09 rock tunnel walls (t:521/542 left, t:530/541 right)
  // and refine the cave floor inside the mouth with pure native set09 dark cave floor tiles
  // matching smugglers-secret-entrance-2's own north exit style (zero mismatched cobbles!).
  tilemap.setCell(18, 42, { base: 553 });
  tilemap.setCell(19, 42, { base: 554 });
  tilemap.setCell(20, 42, { base: 555 });
  tilemap.setCell(18, 43, { base: 553 });
  tilemap.setCell(19, 43, { base: 549 });
  tilemap.setCell(20, 43, { base: 554 });
  tilemap.setCell(18, 44, { base: 547 });
  tilemap.setCell(19, 44, { base: 548 });
  tilemap.setCell(20, 44, { base: 549 });
}

function editLandOfExileSouthWestCorridor(tilemap: TileMapEditor): void {
  // L08B (set04, SW south corridor exit at c=4..10, r=26..28):
  // Transplant land-of-exile-2's EXACT native set04 south corridor wall borders (t:677 left jamb,
  // t:684 right jamb, open corridor bricks in between) AND native set04 square floor grate
  // (s[1789..1792] / s[1797..1800]) aligned cleanly inside the SW exit throat.
  tilemap.setCell(4, 28, { top: 677 });
  tilemap.setCell(5, 28, { top: -1 });
  tilemap.setCell(6, 28, { top: -1 });
  tilemap.setCell(7, 28, { top: -1 });
  tilemap.setCell(8, 28, { top: -1 });
  tilemap.setCell(9, 27, { top: 706 });
  tilemap.setCell(9, 28, { top: 684 });
  tilemap.setCell(10, 27, { top: 707 });
  tilemap.setCell(10, 28, { top: 1781 });

  // Native set04 dungeon floor grate from land-of-exile-2 [B] (c=15..18, r=31..32)
  tilemap.copyTileBlock('land-of-exile-2-859138cb', 15, 31, 4, 2, 5, 26, {
    layers: ['slots'],
  });
}

function editHeketNorthPass(tilemap: TileMapEditor): void {
  // L09A (set00, NE north cliff-canyon pass at c=39..46, r=0..6):
  // Transplant cliff-road's EXACT native set00 north canyon pass (c=3..10, r=0..4) — same set00 cliff
  // tileset (237..287) with complete left & right cliff side-walls, drop shadows (h1:1835..1858),
  // and native grass/dirt floor — shifted +1 row to align horizontally with heket-greenlands' r=1..5 wall!
  // Do NOT copy cliff-road's r=5 pink flowers/tall grass patch so the canyon opens seamlessly onto
  // heket-greenlands' own smooth dirt floor at r=5..6!
  tilemap.copyTileBlock('cliff-road-e5bff2ab', 3, 0, 8, 5, 39, 1, {
    layers: ['base', 'slots', 'shadow1'],
  });
  // Extend r=0 canyon corridor cleanly to the north border using vertical cliff rim caps (s[255] / s[254])
  tilemap.setCell(39, 0, { base: 46, slots: [-1], shadow1: -1 });
  tilemap.setCell(40, 0, { base: 14, slots: [255], shadow1: -1 });
  tilemap.setCell(41, 0, { base: 15, slots: [-1], shadow1: -1 });
  tilemap.setCell(42, 0, { base: 40, slots: [-1], shadow1: -1 });
  tilemap.setCell(43, 0, { base: 24, slots: [-1], shadow1: -1 });
  tilemap.setCell(44, 0, { base: 8, slots: [-1], shadow1: -1 });
  tilemap.setCell(45, 0, { base: 9, slots: [254], shadow1: -1 });
  tilemap.setCell(46, 0, { base: 46, slots: [-1], shadow1: -1 });

  // Adapt r=5..6 cleanly to heket-greenlands' own brown dirt floor & cliff-corner drop shadows
  tilemap.setCell(39, 5, { base: 67, slots: [273], shadow1: 1819 });
  tilemap.setCell(40, 5, { base: 68, slots: [279], shadow1: 1853 });
  tilemap.setCell(41, 5, { base: 69, slots: [-1], shadow1: 1854 });
  tilemap.setCell(42, 5, { base: 60, slots: [-1], shadow1: -1 });
  tilemap.setCell(43, 5, { base: 61, slots: [-1], shadow1: -1 });
  tilemap.setCell(44, 5, { base: 62, slots: [-1], shadow1: 1851 });
  tilemap.setCell(45, 5, { base: 63, slots: [287], shadow1: 1852 });
  tilemap.setCell(46, 5, { base: 61, slots: [275], shadow1: 1821 });

  tilemap.setCell(39, 6, { shadow1: 1831 });
  tilemap.setCell(40, 6, { shadow1: 1858 });
  tilemap.setCell(41, 6, { shadow1: -1 });
  tilemap.setCell(42, 6, { shadow1: -1 });
  tilemap.setCell(43, 6, { shadow1: -1 });
  tilemap.setCell(44, 6, { shadow1: -1 });
  tilemap.setCell(45, 6, { shadow1: 1857 });
  tilemap.setCell(46, 6, { shadow1: 1833 });
}

function editHanunForest4Doors(tilemap: TileMapEditor): void {
  // L09B (set01, South forest pass at c=22..28, r=32..34):
  // Trim overhanging tree canopy cleanly along c=22 using blackhoods-hideout's native set01
  // right-facing tree canopy edge tiles (t:417, 428, 437), clear the low ridge across c=23..26,
  // and turn the right ridge cleanly south down c=27 using native set01 ridge tiles with matched dirt base.
  tilemap.setCell(22, 32, { top: 417 });
  tilemap.setCell(22, 33, { top: 428 });
  tilemap.setCell(22, 34, { top: 437 });
  tilemap.setCell(21, 33, { top: 415 });
  tilemap.setCell(21, 34, { top: 426 });
  for (let r = 32; r <= 34; r++) {
    for (let c = 23; c <= 26; c++) {
      tilemap.setCell(c, r, { top: -1, slots: [-1] });
    }
  }
  // Native dirt ground running seamlessly to the south edge (c=23..26, r=33..34)
  tilemap.setCell(23, 33, { base: 61 });
  tilemap.setCell(24, 33, { base: 62 });
  tilemap.setCell(25, 33, { base: 63 });
  tilemap.setCell(26, 33, { base: 42 });
  tilemap.setCell(23, 34, { base: 61 });
  tilemap.setCell(24, 34, { base: 62 });
  tilemap.setCell(25, 34, { base: 63 });
  tilemap.setCell(26, 34, { base: 43 });

  // Clean right-side ridge corner turning south down c=27 (join seamlessly into existing (28,32):s[234] & (28,33):s[243]!)
  tilemap.setCell(27, 33, { base: 43, slots: [234] });
  tilemap.setCell(27, 34, { base: 43, slots: [254] });
  tilemap.setCell(28, 33, { base: 14, slots: [243] });
  tilemap.setCell(28, 34, { base: 44, slots: [-1] });

  // L10A (set01, East forest pass at c=31..34, r=20..22):
  // Widen the natural gap between the upper cliff (ending r=19) and lower ridge (shifted to r=22)
  // while keeping hanun-forest-4's own seamless grass-to-dirt transition base tiles (29 / 10 / 54F)!
  tilemap.setCell(34, 20, { slots: [-1] });
  tilemap.setCell(32, 21, { base: 10, slots: [-1] });
  tilemap.setCell(33, 21, { base: 10, slots: [-1] });
  tilemap.setCell(34, 21, { base: 10, slots: [-1] });
  // Lower grassy ridge rim shifted cleanly to r=22 along c=31..34 (s[242] joins (30,22):s[234] smoothly into s[235]!)
  tilemap.setCell(31, 22, { base: 54, baseFlip: true, slots: [242] });
  tilemap.setCell(32, 22, { base: 54, baseFlip: true, slots: [235] });
  tilemap.setCell(33, 22, { base: 45, slots: [235] });
  tilemap.setCell(34, 22, { base: 44, slots: [235] });
}

function editPiolrenMeadows1SouthTrail(tilemap: TileMapEditor): void {
  // L10B (set03, South ridge meadow pass at c=5..12, r=33..36):
  // Keep piolren-meadows-1's own existing grass/dirt base & upper ridge connections at r=32..34,
  // curve the left ridge smoothly south via piolren-meadows-2's exact 3-col s[284]/(s[244],s[245],s[246])/s[255]
  // sequence along c=5..7, and turn the existing right ridge at (12,33):s[234] straight south via s[254]!
  tilemap.setCell(5, 34, { slots: [284] });
  tilemap.setCell(6, 34, { base: 59, slots: [-1] });
  tilemap.setCell(7, 33, { base: 22 });
  tilemap.setCell(7, 34, { base: 22, slots: [-1] });
  tilemap.setCell(5, 35, { slots: [244] });
  tilemap.setCell(6, 35, { slots: [245] });
  tilemap.setCell(7, 35, { base: 22, slots: [246] });
  tilemap.setCell(7, 36, { base: 23, slots: [255] });

  // Open 4-tile-wide native meadow dirt/grass trail (c=8..11, r=33..36) matching piolren-meadows-1's r=32 dirt
  for (let r = 33; r <= 36; r++) {
    for (let c = 8; c <= 11; c++) {
      tilemap.setCell(c, r, { slots: [-1] });
    }
  }
  tilemap.setCell(8, 33, { base: 60 });
  tilemap.setCell(9, 33, { base: 61 });
  tilemap.setCell(10, 33, { base: 62 });
  tilemap.setCell(11, 33, { base: 63 });
  tilemap.setCell(12, 33, { base: 20, slots: [234] });

  tilemap.setCell(8, 34, { base: 40 });
  tilemap.setCell(9, 34, { base: 41 });
  tilemap.setCell(10, 34, { base: 42 });
  tilemap.setCell(11, 34, { base: 43 });
  tilemap.setCell(12, 34, { base: 21, slots: [254] });

  tilemap.setCell(8, 35, { base: 60 });
  tilemap.setCell(9, 35, { base: 61 });
  tilemap.setCell(10, 35, { base: 62 });
  tilemap.setCell(11, 35, { base: 63 });
  tilemap.setCell(12, 35, { base: 21, slots: [254] });

  tilemap.setCell(8, 36, { base: 40 });
  tilemap.setCell(9, 36, { base: 41 });
  tilemap.setCell(10, 36, { base: 42 });
  tilemap.setCell(11, 36, { base: 43 });
  tilemap.setCell(12, 36, { base: 21, slots: [254] });
}

export const ACT3_5_PAINTS: Readonly<Record<string, PaintDefinition>> = {
  'leap-gate-district-1da2f793': {
    editTiles: editLeapGateDistrictEastPass,
  },
  'kamuran-hills-350a0327': {
    editTiles: editKamuranHillsDoors,
  },
  'secret-sanctum-1-86626b1e': {
    editTiles: editSecretSanctumNorthCorridor,
  },
  'cliff-road-e5bff2ab': {
    editTiles: editCliffRoadBorderPass,
  },
  'border-gateway-67e044a2': {
    editTiles: editBorderGatewayArchway,
  },
  'smugglers-secret-entrance-2-4fe1a00d': {
    editTiles: editSmugglersSouthSecretExit,
  },
  'land-of-exile-1-8e5e8e5e': {
    editTiles: editLandOfExileSouthWestCorridor,
  },
  'heket-greenlands-38fa92bf': {
    editTiles: editHeketNorthPass,
  },
  'hanun-forest-4-3a7b18ae': {
    editTiles: editHanunForest4Doors,
  },
  'piolren-meadows-1-b925efce': {
    editTiles: editPiolrenMeadows1SouthTrail,
  },
};
