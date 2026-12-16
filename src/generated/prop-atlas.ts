// 由 npm run atlas:props 生成，勿手改。
export interface PropAtlasPage { key: string; file: string; data: string; frame: string; width: number; height: number }
export const PROP_ATLAS_PAGES: readonly PropAtlasPage[] = ([
  ["assets/props/field-tree.png",114,60]
] as readonly (readonly [string, number, number])[]).map((row, i) => ({ key: `props-atlas:${i}`, file: `assets/props/atlas/props-${i}.webp`, data: `assets/props/atlas/props-${i}.json`, frame: row[0], width: row[1], height: row[2] }));
// 每项：prop 键,页号[,帧名]；帧都在 assets/props/ 下，省略帧名时帧名就是 prop 键
const BY_KEY_ROWS = "town-lantern,0|town-signpost,0|field-tree,0";
const byKey: Record<string, { key: string; frame: string }> = {};
for (const row of BY_KEY_ROWS.split('|')) {
  const [key, page, frame] = row.split(',') as [string, string, string | undefined];
  byKey[key] = { key: PROP_ATLAS_PAGES[Number(page)]!.key, frame: `assets/props/${frame ?? key}.png` };
}
export const PROP_ATLAS_BY_KEY: Readonly<Record<string, { key: string; frame: string }>> = byKey;
export const PROP_ATLAS_SOURCE_DIGEST = "816fbe7d27231b176f4ffdde990e9f8d9d764ef9d6e2e2cae9c0e8bc3624add2";
export const PROP_ATLAS_LAYOUT_DIGEST = "6c5d907086704e30";
