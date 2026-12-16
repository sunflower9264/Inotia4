// 由 npm run atlas:icons 生成，勿手改。
export const UI_ICON_ATLAS_FILE = "assets/ui/menu-icons.webp";
export const UI_ICON_ATLAS_DATA = "assets/ui/menu-icons.json";
export const UI_ICON_ATLAS_KEY = "interface:assets/ui/menu-icons.webp";
export const UI_ICON_SOURCE_DIGEST = "a4487103508997d473097b4f495e5165b9b41a295a0da8137a43e80aae373987";
const eachRow = (groups: readonly string[], visit: (file: string, fields: string[]) => void): void => {
  for (const group of groups) {
    const [dir, ...rows] = group.split('|');
    for (const row of rows) {
      const [name, ...fields] = row.split(',');
      visit(`${dir}/${name}.png`, fields);
    }
  }
};
// 每行：目录|名字[,帧名]；省略帧名时帧名就是文件路径
const FRAME_ROWS: readonly string[] = [
  "assets/items|chaos-crystal|chaos-scroll|enhance-scroll|health-potion|herb-leaf|iron-armor|iron-ore|iron-sword|magic-dust|mana-potion|mercenary-emblem|power-gem|slime-core|starter-staff|starter-sword|starter-tunic|wooden-shield",
  "assets/skills|arcane-bolt|arcane-insight|arcane-mend|group-arcane-focus|group-blade-mastery|group-iron-wall|group-swift-step|vanguard-guard|vanguard-slash|vanguard-toughness"
];
const frames: Record<string, string> = {};
eachRow(FRAME_ROWS, (file, [frame]) => { frames[file] = frame ?? file; });
export const UI_ICON_FRAMES: Readonly<Record<string, string>> = frames;
