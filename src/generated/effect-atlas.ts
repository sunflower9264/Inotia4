// 由 npm run atlas:effects 生成，勿手改。
export interface EffectAtlasPage { key: string; file: string; data: string; frame: string; width: number; height: number }
export const EFFECT_ATLAS_PAGES: readonly EffectAtlasPage[] = ([
  ["a47a9cfa5c43-5",2042,338]
] as readonly (readonly [string, number, number])[]).map((row, i) => ({ key: `effects-atlas:${i}`, file: `assets/effect-atlas/effects-${i}.webp`, data: `assets/effect-atlas/effects-${i}.json`, frame: row[0], width: row[1], height: row[2] }));
export interface EffectAtlasFrame { page: number; frame: string }
const runs = (text: string): number[] => {
  const out: number[] = [];
  if (!text) return out;
  for (const part of text.split('.')) {
    const [value, count] = part.split('*');
    for (let left = count === undefined ? 1 : Number(count); left > 0; left--) out.push(Number(value));
  }
  return out;
};
const eachRow = (groups: readonly string[], visit: (file: string, fields: string[]) => void): void => {
  for (const group of groups) {
    const [dir, ...rows] = group.split('|');
    for (const row of rows) {
      const [name, ...fields] = row.split(',');
      visit(`${dir}/${name}.png`, fields);
    }
  }
};
// 每行：目录|名字,帧名前缀,逐帧页号（页号*连续帧数，段间用点）；第 n 帧名为「前缀-n」
const BY_FILE_ROWS: readonly string[] = [
  "assets/battle-effects/critical-burst-gold|default,35c8dde1029a,0*5",
  "assets/battle-effects/critical-impact|default,0cb61ec9edc4,0*5",
  "assets/battle-effects/critical-ring|default,a7a01bdc6550,0*5",
  "assets/battle-effects/damage-enemy-0|0,484f4bd02af3,0*6|1,ee98a666d9b9,0*6|2,23186e556ef8,0*6|3,3bc9ceccdca1,0*6|4,2b19690c5a48,0*6|5,2c4a561f3989,0*6|6,e5c3743d999a,0*6|7,2f0ff6856268,0*6|8,784d15e5c977,0*6|9,686db65d5e7c,0*6",
  "assets/battle-effects/damage-enemyCritical-0|0,fb60fa8546da,0*6|1,acb4d4288050,0*6|2,660d958725d3,0*6|3,7b6a99b5c2de,0*6|4,0aeeb193d516,0*6|5,a4855c6d3b43,0*6|6,0117bcff95bd,0*6|7,1291db0dd232,0*6|8,181d9ac99119,0*6|9,c3ce237329de,0*6",
  "assets/battle-effects/damage-miss-0|10,3cf5d9737046,0*6",
  "assets/battle-effects/damage-party-0|0,66ee145e84e1,0*6|1,fcdfedc94247,0*6|2,71b30bc3f940,0*6|3,818df6ad08da,0*6|4,01549badafb5,0*6|5,7083ba363514,0*6|6,9b846b1b5154,0*6|7,2f95e6f31974,0*6|8,bd52a122d255,0*6|9,9470459b541c,0*6",
  "assets/battle-effects/damage-partyCritical-0|0,1edc165ed1d3,0*6|1,25d575e21512,0*6|2,5e0b9e75dbd4,0*6|3,11758ac173b9,0*6|4,302191eec529,0*6|5,31048cb32127,0*6|6,25b5e1c106f7,0*6|7,6443fbe61798,0*6|8,c962f13d9730,0*6|9,894472e1e529,0*6",
  "assets/battle-effects/enemy-vanish|default,ddcb80767b9a,0*6",
  "assets/battle-effects/energy-column|default,ecb5eac304c0,0*6",
  "assets/battle-effects/guard-aura|default,10213ea306e0,0*6",
  "assets/battle-effects/heal-ring|default,853b1c82ac06,0*6",
  "assets/battle-effects/impact-spark|default,186d2575dad8,0*4",
  "assets/battle-effects/level-up-aura|default,0088ef3ba8ec,0*6",
  "assets/battle-effects/level-up-burst|default,cd4e33415edd,0*6",
  "assets/battle-effects/level-up-light|default,63c0f2778c0d,0*6",
  "assets/battle-effects/magic-bolt|default,272631f6a827,0*6",
  "assets/battle-effects/magic-burst|default,6d01b54b21d2,0*6",
  "assets/battle-effects/miss-ripple|default,92cd3298955c,0*4",
  "assets/battle-effects/skill-impact|default,b289e8d2a7c8,0*4",
  "assets/battle-effects/slash-arc|default,a47a9cfa5c43,0*6",
  "assets/battle-effects/state-sleep|default,03bea7ffb9fd,0*4",
  "assets/battle-effects/state-stun|default,deb5cbad576e,0*4"
];
const byFile: Record<string, readonly EffectAtlasFrame[]> = {};
eachRow(BY_FILE_ROWS, (file, [base, pages]) => {
  byFile[file] = runs(pages!).map((page, index) => ({ page, frame: `${base}-${index}` }));
});
export const EFFECT_ATLAS_BY_FILE: Readonly<Record<string, readonly EffectAtlasFrame[]>> = byFile;
export const EFFECT_ATLAS_SOURCE_DIGEST = "5268fd78dbb7db0ada709f33070511e86563c2d76bd13d7b5ea131ca0d50c4e1";
