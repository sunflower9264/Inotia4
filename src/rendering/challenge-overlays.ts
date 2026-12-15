/**
 * 自在探索地图覆盖贴图：这些地图的主游戏画面改用
 * `public/assets/challenge/maps/<id>/{ground,canopy}.webp`，原图保留给工作台与校验工具。
 */
export const CHALLENGE_OVERLAY_MAP_IDS: ReadonlySet<string> = new Set([
  'beach-146bd453',
  'berkel-capital',
  'berkel-church-hall-b0cfa8b1',
  'border-gateway-67e044a2',
  'cliff-road-e5bff2ab',
  'eldorn-forest-3-6672bfd8',
  'elven-sanctuary-entrance-36976f1d',
  'eternal-snowy-forest-1-e60f16ff',
  'final-seal-s-center-93cc4231',
  'final-sealed-boss-room-0a1ba3bd',
  'forest-graveyard-5c61d015',
  'goblin-s-lair-2-86774f0b',
  'goblin-s-lair-3-82cc1474',
  'hakan-desert-1-f08340a0',
  'hanun-forest-4-3a7b18ae',
  'heket-greenlands-38fa92bf',
  'hunter-s-cabin-2b338220',
  'kamuran-hills-350a0327',
  'kiyan-s-memory-layer-1-631d46d8',
  'kiyan-s-memory-layer-2-85e3306a',
  'kiyan-s-memory-layer-3-b767da17',
  'kiyan-s-memory-layer-4-d2d5bba8',
  'lake-sellen-ad439b74',
  'land-of-exile-1-8e5e8e5e',
  'land-of-exile-2-859138cb',
  'land-of-exile-4-dffe6d0c',
  'leap-gate-district-1da2f793',
  'old-sanctuary-54cffd62',
  'phantom-forest-1-bbe4caac',
  'phantom-forest-2-19d246f5',
  'piolren-meadows-1-b925efce',
  'road-of-renewal-01db105a',
  'road-of-truth-4458f0db',
  'sanctus-church',
  'secret-sanctum-1-86626b1e',
  'sellen-meadows-1-47c5028a',
  'shadow-forest-west',
  'smugglers-secret-entrance-2-4fe1a00d',
  'snow-fey-village-b6acd59c',
  'snowfield-5-cd2e1c6a',
  'snowfield-cliffs-caf97633',
  'training-dungeon-one',
  'training-dungeon-two',
]);

export function mapGroundPath(map: { readonly id: string; readonly ground: string }): string {
  return CHALLENGE_OVERLAY_MAP_IDS.has(map.id) ? `assets/challenge/maps/${map.id}/ground.webp` : map.ground;
}

export function mapCanopyPath(map: { readonly id: string; readonly canopy: string }): string {
  return CHALLENGE_OVERLAY_MAP_IDS.has(map.id) ? `assets/challenge/maps/${map.id}/canopy.webp` : map.canopy;
}
