// 由 npm run atlas:characters 生成，勿手改。
export interface CharacterAtlasPage { key: string; file: string; data: string; frame: string; width: number; height: number }
export const CHARACTER_ATLAS_PAGES: readonly CharacterAtlasPage[] = ([
  ["592ae8ccda-000",988,936],
  ["06d2aae60d-000",1012,904]
] as readonly (readonly [string, number, number])[]).map((row, i) => ({ key: `characters-atlas:${i}`, file: `assets/character-atlas/characters-${i}.webp`, data: `assets/character-atlas/characters-${i}.json`, frame: row[0], width: row[1], height: row[2] }));
export interface CharacterAtlasEntry { pages: readonly number[]; prefix: string }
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
// 每行：目录|名字,帧名前缀,逐帧页号（页号*连续帧数，段间用点）
const BY_FILE_ROWS: readonly string[] = [
  "assets/characters/ally-scout|attack-east-normal,592ae8ccda,0*6|attack-north-normal,82ac0fad33,0*6|attack-south-normal,83fe1ce794,0*6|attack-west-normal,e4ccd01ec5,0*6|die-east-normal,f91b597a5a,0*4|idle-east-normal,9514fa5285,0*4|idle-north-normal,ee2d982041,0*4|idle-south-normal,adb2eaf9d2,0*4|idle-west-normal,9b3da14a23,0*4|skill-vanguard-guard-east-normal,eaf9f6c69a,0*6|skill-vanguard-guard-north-normal,b4c0e52f2b,0*6|skill-vanguard-guard-south-normal,a4e744ed00,0*6|skill-vanguard-guard-west-normal,fbc3e1ae29,0*6|walk-east-normal,f2fe60e109,0*4|walk-north-normal,983da7f56a,0*4|walk-south-normal,8f1af00f91,0*4|walk-west-normal,a285df9c1b,0*4",
  "assets/characters/battle-arcanist|attack-east-normal,847e524fe0,0*6|attack-north-normal,81c5a9cd35,0*6|attack-south-normal,57bf25f57e,0*6|attack-west-normal,0966bf4525,0*6|die-east-normal,21fbe93093,0*4|idle-east-normal,e3c346a794,0*4|idle-north-normal,de043301f1,0*4|idle-south-normal,27e388a597,0*4|idle-west-normal,3272c309d1,0*4|skill-arcane-bolt-east-normal,a7e816a845,0*6|skill-arcane-bolt-north-normal,09d10db9f7,0*6|skill-arcane-bolt-south-normal,8e92fb4c5e,0*6|skill-arcane-bolt-west-normal,00547b3167,0*6|walk-east-normal,a070190d89,0*4|walk-north-normal,ee27a3d3b1,0*4|walk-south-normal,db8b538263,0*4|walk-west-normal,33cfb9e968,0*4",
  "assets/characters/battle-vanguard|attack-east-normal,12792d94b6,1*6|attack-north-normal,6d78ec0c55,1*6|attack-south-normal,729aa92a49,1*6|attack-west-normal,a2f0af38a6,1*6|die-east-normal,ce1d374295,1*4|idle-east-normal,e94f72a9f2,1*4|idle-north-normal,f301909b1c,1*4|idle-south-normal,e18a4a28f9,1*4|idle-west-normal,780963224e,1*4|skill-vanguard-guard-east-normal,06d2aae60d,1*6|skill-vanguard-guard-north-normal,2d4b070a0b,1*6|skill-vanguard-guard-south-normal,927d40dafe,1*6|skill-vanguard-guard-west-normal,676cf40145,1*6|walk-east-normal,97c7db2148,1*4|walk-north-normal,f8912bbdf8,1*4|walk-south-normal,747da96cbb,1*4|walk-west-normal,707d1a4ce3,1*4",
  "assets/characters/chest-ordinary|idle-south-normal,e0814664d2,1",
  "assets/characters/hero|attack-east-normal,0e6c148961,1*6|attack-north-normal,c2a5b11144,1*6|attack-south-normal,f96d8dce0f,1*6|attack-west-normal,6f2d2a17b1,1*6|idle-east-normal,f37dbdb124,1*4|idle-north-normal,412a8d412f,1*4|idle-south-normal,a06163fab1,1*4|idle-west-normal,47ac49308b,1*4|walk-east-normal,6d2ca41ea3,1*4|walk-north-normal,a4562bfadf,1*4|walk-south-normal,af1a5c1eaf,1*4|walk-west-normal,d9c185f387,1*4",
  "assets/characters/merc-arcanist|attack-east-normal,0e4346dc18,0*6|attack-north-normal,4199b19094,0*6|attack-south-normal,27cec3ce6b,0*6|attack-west-normal,6549f861b8,0*6|die-east-normal,8c3763f03c,0*4|idle-east-normal,32898b8c9a,0*4|idle-north-normal,4931d21513,0*4|idle-south-normal,a3f9f5ff4e,0*4|idle-west-normal,32254a4874,0*4|skill-arcane-bolt-east-normal,e039270473,0*6|skill-arcane-bolt-north-normal,06c7550bf6,0*6|skill-arcane-bolt-south-normal,ab2dfb4183,0*6|skill-arcane-bolt-west-normal,d79c7660d7,0*6|walk-east-normal,b0e89f46b9,0*4|walk-north-normal,845dda41b7,0*4|walk-south-normal,7282b88e3a,0*4|walk-west-normal,934b7118ab,0*4",
  "assets/characters/merc-vanguard|attack-east-normal,1f10775036,0*6|attack-north-normal,b4e55afe1a,0*6|attack-south-normal,e7bb5bd7a0,0*6|attack-west-normal,3d4728508a,0*6|die-east-normal,69a1f1ede9,0*4|idle-east-normal,549e657dea,0*4|idle-north-normal,84fd187cc6,0*4|idle-south-normal,86054c69b5,0*4|idle-west-normal,32968257ff,0*4|skill-vanguard-guard-east-normal,1c26ae7ee1,0*6|skill-vanguard-guard-north-normal,7b682d966e,0*6|skill-vanguard-guard-south-normal,d8b3974278,0*6|skill-vanguard-guard-west-normal,e1f13ec7b0,0*6|walk-east-normal,54f9198d16,0*4|walk-north-normal,a704a19714,0*4|walk-south-normal,7c92ff2472,0*4|walk-west-normal,fb472e679b,0*4",
  "assets/characters/npc-crafter|idle-south-normal,736852fc66,1*4",
  "assets/characters/npc-guide|idle-east-normal,2ac0e1f0a3,1*4|idle-north-normal,d0d2a00d5a,1*4|idle-south-normal,71a7221e9b,1*4|idle-west-normal,ff06aded6a,1*4|walk-east-normal,d59f6344f4,1*4|walk-north-normal,b58ac62793,1*4|walk-south-normal,e1777d69b2,1*4|walk-west-normal,ab3f16f210,1*4",
  "assets/characters/npc-healer|idle-east-normal,9ca1fa0c08,1*4|idle-north-normal,4fec5aa30b,1*4|idle-south-normal,ab45bff69f,1*4|idle-west-normal,2a66526b67,1*4|walk-east-normal,2fc59cb942,1*4|walk-north-normal,5219485c7b,1*4|walk-south-normal,38c1d364c8,1*4|walk-west-normal,1c5ba6e1e7,1*4",
  "assets/characters/npc-merchant|idle-east-normal,4478ad5e71,1*4|idle-north-normal,89a8d99933,1*4|idle-south-normal,39a9af2c19,1*4|idle-west-normal,d3ff89ec1b,1*4|walk-east-normal,13674af96f,1*4|walk-north-normal,f353603025,1*4|walk-south-normal,5de621724c,1*4|walk-west-normal,6b954cc1db,1*4",
  "assets/characters/slime-chief|attack-east-normal,344e918c9f,1*6|attack-north-normal,5d52158702,1*6|attack-south-normal,801a1a5371,1*6|attack-west-normal,4c2311bd07,1*6|idle-east-normal,e89076bc56,1*4|idle-north-normal,c707e534e9,1*4|idle-south-normal,6e64381cec,1*4|idle-west-normal,3e8f2b9d21,1*4|walk-east-normal,7058b34db5,1*4|walk-north-normal,d8a3ecb847,1*4|walk-south-normal,23216db8bf,1*4|walk-west-normal,b6a3b4e496,1*4",
  "assets/characters/slime-scout|attack-east-normal,f026e075bc,1*6|attack-north-normal,167e75c956,1*6|attack-south-normal,3526b46fc5,1*6|attack-west-normal,bbc7a9ebd0,1*6|idle-east-normal,65792e12a7,1*4|idle-north-normal,81ce6100bf,1*4|idle-south-normal,6330b6d274,1*4|idle-west-normal,0e3a8b2719,1*4|walk-east-normal,08051d1f30,1*4|walk-north-normal,c9ad7ef360,1*4|walk-south-normal,168e9da96d,1*4|walk-west-normal,8e880f581e,1*4",
  "assets/characters/town-spring-empty|idle-south-normal,2b4891de4e,1",
  "assets/characters/town-spring|idle-south-normal,f0bc1eb7ab,1*4"
];
const byFile: Record<string, CharacterAtlasEntry> = {};
eachRow(BY_FILE_ROWS, (file, [prefix, pages]) => { byFile[file] = { pages: runs(pages!), prefix: prefix! }; });
export const CHARACTER_ATLAS_BY_FILE: Readonly<Record<string, CharacterAtlasEntry>> = byFile;
export const CHARACTER_ATLAS_SOURCE_DIGEST = "5e2d32e86a07ea87a186cc7aea6aa6cf295345651f47285a282ea837f7d383d7";
