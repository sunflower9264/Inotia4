// 由 npm run atlas:ui 生成，勿手改。
export interface UiAtlasPage { key: string; file: string; data: string; frame: string; width: number; height: number; group: string }
export const UI_ATLAS_PAGES: readonly UiAtlasPage[] = ([
  ["assets/ui/menus/popup-edge-vertical.png",2048,918,"menu/core"],
  ["assets/ui/story/portrait-ally-scout.png",1562,260,"story/portraits"],
  ["assets/ui/story-classes/panel-left.png",1655,206,"story/portraits"],
  ["assets/ui/status/player-portrait-down.png",2045,267,"hud/status/minimap"],
  ["assets/ui/menus/edge-vertical.png",1828,415,"title"]
] as readonly (readonly [string, number, number, string])[]).map((row, i) => ({ key: `interface:assets/ui/menu-ui-${i}.webp`, file: `assets/ui/menu-ui-${i}.webp`, data: `assets/ui/menu-ui-${i}.json`, frame: row[0], width: row[1], height: row[2], group: row[3] }));
const eachRow = (groups: readonly string[], visit: (file: string, fields: string[]) => void): void => {
  for (const group of groups) {
    const [dir, ...rows] = group.split('|');
    for (const row of rows) {
      const [name, ...fields] = row.split(',');
      visit(`${dir}/${name}.png`, fields);
    }
  }
};
// 每行：目录|名字,页号[,帧名]；省略帧名时帧名就是文件路径，纹理键取该页的 key
const FRAME_ROWS: readonly string[] = [
  "assets/characters/battle-arcanist|preview,0",
  "assets/characters/battle-vanguard|preview,0",
  "assets/ui/menus|back,0|character-adjust,0|character-experience-end,0|character-experience-fill,0|character-experience-start,0|character-gauge,0|character-health-end,0|character-health-fill,0|character-health-start,0|character-hero,0|character-mana-end,0|character-mana-fill,0|character-mana-start,0|character-ne,0|character-nw,0|character-party-frame,0|character-party-hero,0|character-se,0|character-step-pressed,0|character-sw,0|class-arcanist,0|class-vanguard,0|column-cap-bottom,0|column-cap-top,0|confirm,0|craft-button-disabled,0|craft-button-pressed,0|craft-button,0|craft-money-copper,0|craft-money-gold,0|craft-money-silver,0|equipment-empty-back,0|equipment-empty-body,0|equipment-empty-feet,0|equipment-empty-hands,0|equipment-empty-head,0|equipment-empty-main-hand,0|equipment-empty-neck,0|equipment-empty-off-hand,0|equipment-empty-ring,0|inventory-selected,0|inventory-slot-chaos,0|inventory-slot-epic-chaos,0|inventory-slot-rarity-1,0|inventory-slot-rarity-2,0|inventory-slot-rarity-3,0|inventory-slot-rarity-4,0|inventory-slot,0|item-discard,0|item-equip,0|item-unequip,0|item-use,0|menu-back-pressed,0|menu-back,0|page-button-frame,0|page-button-selected,0|party-button-pressed,0|party-class-arcanist,0|party-class-vanguard,0|party-deployed,0|party-dismiss,0|party-empty,0|party-frame,0|party-join,0|party-page-1,0|party-page-2,0|party-reserve,0|party-selected,0|party-slot,0|party-tab-equipment,0|party-tab-info,0|popup-corner-ne,0|popup-corner-nw,0|popup-corner-se,0|popup-corner-sw,0|popup-edge-horizontal,0|popup-edge-vertical,0|quest-main,0|quest-ready,0|quest-row-pressed,0|quest-row-selected,0|quest-row,0|round-ne,0|round-nw,0|round-se,0|round-sw,0|skill-button-pressed,0|skill-compare-arrow,0|skill-confirm,0|skill-learn,0|skill-level-high,0|skill-level-none,0|skill-level-normal,0|skill-level-pressed,0|skill-locked,0|skill-rank-1,0|skill-rank-2,0|skill-rank-3,0|skill-rank-4,0|skill-rank-5,0|skill-rank-6,0|skill-rank-7,0|skill-rank-8,0|skill-rank,0|skill-selected-ai,0|skill-selected,0|skill-shortcut-cancel,0|skill-shortcut,0|skill-slot,0|skill-tab-ai,0|skill-tab-directory,0|skill-tab-settings,0|solid-edge,0|solid-ne,0|solid-nw,0|solid-se,0|solid-sw,0|text-plate-left,0|text-plate-right,0",
  "assets/ui/shop|cloth-selected,0|cloth,0|longsword-selected,0|longsword,0|merchant-title,0|plate-selected,0|plate,0|shield-selected,0|shield,0|staff-selected,0|staff,0",
  "assets/ui/story|dialogue-edge,0|menu,0|quest-popup-rule,0|save-empty,0|save-slot,0|save,0|tab-bag,0|tab-party,0|tab-quests,0|tab-skills,0|tab-status,0|tab-system,0|portrait-ally-scout,1|portrait-hero,1|portrait-npc-crafter,1|portrait-npc-guide,1|portrait-npc-healer,1|portrait-npc-merchant,1",
  "assets/ui/story-classes|arcanist,2|attributes-top,2|description-top,2|panel-left,2|selected,2|start-pressed,2|start,2|title,2|vanguard,2",
  "assets/ui/minimap|corner-ne,3|corner-nw,3|corner-se,3|corner-sw,3|edge-horizontal,3|edge-vertical,3|exit,3|interact,3|player,3|special,3",
  "assets/ui/status|buff-spring-health-recovery,3|buff-spring-mana-recovery,3|buff-spring-power-up,3|buff-vanguard-guard,3|experience-end,3|experience-fill,3|experience-start,3|health-end,3|health-fill,3|health-start,3|mana-end,3|mana-fill,3|mana-start,3|member-frame,3|member-portrait-down,3|member-portrait,3|member-shadow,3|player-frame,3|player-portrait-down,3|player-portrait,3|player-shadow,3|target-end,3|target-fill,3|target-frame,3|target-special,3|target-start,3",
  "assets/ui/menus|close-pressed,4|close,4|corner-ne,4|corner-nw,4|corner-se,4|corner-sw,4|edge-horizontal,4|edge-vertical,4",
  "assets/ui/title-menu|back,4|slot-empty,4|slot,4|subtitle-left,4|subtitle-right,4",
  "assets/ui/menus|character-step,0,assets/ui/menus/back.png|party-tab-skills,0,assets/ui/menus/skill-tab-directory.png|party-skill-unavailable,0,assets/ui/menus/skill-locked.png|equipment-empty-accessory,0,assets/ui/menus/equipment-empty-ring.png",
  "assets/ui/story|edge-horizontal,4,assets/ui/menus/edge-horizontal.png|edge-vertical,4,assets/ui/menus/edge-vertical.png|corner-nw,4,assets/ui/menus/corner-nw.png|corner-ne,4,assets/ui/menus/corner-ne.png|corner-sw,4,assets/ui/menus/corner-sw.png|corner-se,4,assets/ui/menus/corner-se.png|slot,0,assets/ui/menus/page-button-frame.png|close,4,assets/ui/menus/close.png|confirm,0,assets/ui/menus/confirm.png|back,0,assets/ui/menus/back.png|money-gold,0,assets/ui/menus/craft-money-gold.png|money-silver,0,assets/ui/menus/craft-money-silver.png|money-copper,0,assets/ui/menus/craft-money-copper.png",
  "assets/ui/shop|slot,0,assets/ui/menus/inventory-slot.png|selection,0,assets/ui/menus/inventory-selected.png|gold,0,assets/ui/menus/craft-money-gold.png|silver,0,assets/ui/menus/craft-money-silver.png|copper,0,assets/ui/menus/craft-money-copper.png",
  "assets/ui/story-classes|panel-right,2,assets/ui/story-classes/panel-left.png"
];
const frames: Record<string, { key: string; frame: string; page: number }> = {};
eachRow(FRAME_ROWS, (file, [page, frame]) => {
  frames[file] = { key: UI_ATLAS_PAGES[Number(page)]!.key, frame: frame ?? file, page: Number(page) };
});
export const UI_ATLAS_FRAMES: Readonly<Record<string, { key: string; frame: string; page: number }>> = frames;
export const UI_ATLAS_SOURCE_DIGEST = "5677daf4941700567ca3e630d74576a76021589d0affd177c446973ce8b90c34";
