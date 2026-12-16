import path from 'node:path';
import { PixelCanvas, drawBitmapText, writeAssetPng, writeAssetWebp, writeFileEnsure, type Rgba } from './pixels.ts';

const DARK_BG_TOP: Rgba = [16, 29, 36, 255];
const DARK_BG_BOT: Rgba = [26, 46, 58, 255];
const GOLD_HI: Rgba = [242, 206, 124, 255];
const GOLD_MID: Rgba = [194, 152, 74, 255];
const GOLD_DARK: Rgba = [110, 82, 38, 255];
const SLATE_PANEL: Rgba = [28, 40, 50, 235];
const SLATE_EDGE: Rgba = [92, 118, 134, 255];
const INK: Rgba = [12, 18, 24, 255];
const WHITE: Rgba = [245, 248, 252, 255];

function makeFramedPlate(w: number, h: number, fillTop: Rgba, fillBot: Rgba, border: Rgba): PixelCanvas {
  const c = new PixelCanvas(w, h);
  c.fillGradientV(2, 2, w - 4, h - 4, fillTop, fillBot);
  c.strokeRect(0, 0, w, h, INK, 2);
  c.strokeRect(2, 2, w - 4, h - 4, border, 2);
  c.fillRect(4, 4, 4, 4, GOLD_HI);
  c.fillRect(w - 8, 4, 4, 4, GOLD_HI);
  c.fillRect(4, h - 8, 4, 4, GOLD_HI);
  c.fillRect(w - 8, h - 8, 4, 4, GOLD_HI);
  return c;
}

function drawEmblemBackdrop(w: number, h: number): PixelCanvas {
  const c = new PixelCanvas(w, h);
  c.fillGradientV(0, 0, w, h, DARK_BG_TOP, DARK_BG_BOT);
  const grid: Rgba = [44, 70, 84, 70];
  for (let x = 0; x < w; x += 32) c.fillRect(x, 0, 1, h, grid);
  for (let y = 0; y < h; y += 32) c.fillRect(0, y, w, 1, grid);
  c.strokeCircle(w / 2, h / 2, Math.min(w, h) * 0.36, 2, [212, 176, 102, 65]);
  c.strokeCircle(w / 2, h / 2, Math.min(w, h) * 0.28, 1, [120, 180, 210, 60]);
  return c;
}

function drawAppIcon(size: number): PixelCanvas {
  const c = new PixelCanvas(size, size);
  c.fillGradientV(0, 0, size, size, [20, 38, 50, 255], [12, 22, 30, 255]);
  const pad = Math.max(2, Math.round(size * 0.08));
  c.strokeRect(pad, pad, size - pad * 2, size - pad * 2, GOLD_MID, Math.max(2, Math.round(size * 0.04)));
  const cx = size / 2;
  const cy = size / 2;
  c.fillDiamond(cx, cy, size * 0.28, size * 0.32, [58, 134, 178, 255]);
  c.fillDiamond(cx, cy, size * 0.19, size * 0.22, GOLD_HI);
  c.fillDiamond(cx, cy, size * 0.1, size * 0.12, [255, 252, 232, 255]);
  return c;
}

function drawPortrait(w: number, h: number, primary: Rgba, accent: Rgba, skin: Rgba, label: string, dimmed = false): PixelCanvas {
  const c = new PixelCanvas(w, h);
  const bgTop: Rgba = dimmed ? [36, 38, 42, 255] : [30, 44, 58, 255];
  const bgBot: Rgba = dimmed ? [20, 22, 26, 255] : [18, 28, 38, 255];
  c.fillGradientV(0, 0, w, h, bgTop, bgBot);
  c.strokeRect(2, 2, w - 4, h - 4, dimmed ? [96, 96, 104, 255] : accent, Math.max(2, Math.round(w * 0.02)));
  const cx = Math.round(w / 2);
  const bodyY = Math.round(h * 0.56);
  const coat: Rgba = dimmed ? [78, 82, 88, 255] : primary;
  const headSkin: Rgba = dimmed ? [116, 114, 112, 255] : skin;
  const trim: Rgba = dimmed ? [102, 104, 110, 255] : accent;
  c.fillCircle(cx, bodyY + Math.round(h * 0.24), Math.round(w * 0.34), coat);
  c.fillRect(cx - Math.round(w * 0.26), bodyY + Math.round(h * 0.08), Math.round(w * 0.52), Math.round(h * 0.36), coat);
  c.fillRect(cx - Math.round(w * 0.08), bodyY + Math.round(h * 0.08), Math.round(w * 0.16), Math.round(h * 0.3), trim);
  c.fillCircle(cx, Math.round(h * 0.36), Math.round(w * 0.21), headSkin);
  c.fillRect(cx - Math.round(w * 0.22), Math.round(h * 0.14), Math.round(w * 0.44), Math.round(h * 0.14), trim);
  const eyeY = Math.round(h * 0.36);
  const eyeOff = Math.max(4, Math.round(w * 0.07));
  const eyeR = Math.max(2, Math.round(w * 0.025));
  c.fillCircle(cx - eyeOff, eyeY, eyeR, INK);
  c.fillCircle(cx + eyeOff, eyeY, eyeR, INK);
  if (w >= 90) {
    drawBitmapText(c, label, cx, Math.round(h * 0.86), Math.max(1, Math.floor(w / 85)), WHITE, INK);
  }
  return c;
}

function drawClassBadge(w: number, h: number, primary: Rgba, accent: Rgba, kind: 'vanguard' | 'arcanist'): PixelCanvas {
  const c = makeFramedPlate(w, h, [32, 46, 62, 255], [18, 26, 36, 255], accent);
  const cx = Math.round(w / 2);
  const cy = Math.round(h / 2);
  if (kind === 'vanguard') {
    c.fillDiamond(cx, cy + 4, Math.round(w * 0.26), Math.round(h * 0.3), primary);
    c.strokeRect(cx - Math.round(w * 0.16), cy - Math.round(h * 0.18), Math.round(w * 0.32), Math.round(h * 0.36), accent, 3);
    c.drawLine(cx - Math.round(w * 0.24), cy + Math.round(h * 0.22), cx + Math.round(w * 0.24), cy - Math.round(h * 0.24), WHITE, 5);
    c.drawLine(cx - Math.round(w * 0.14), cy + Math.round(h * 0.04), cx - Math.round(w * 0.02), cy + Math.round(h * 0.16), GOLD_HI, 4);
  } else {
    c.drawLine(cx - Math.round(w * 0.18), cy + Math.round(h * 0.28), cx + Math.round(w * 0.16), cy - Math.round(h * 0.2), [140, 98, 56, 255], 5);
    c.fillCircle(cx + Math.round(w * 0.16), cy - Math.round(h * 0.2), Math.round(w * 0.12), primary);
    c.fillCircle(cx + Math.round(w * 0.16), cy - Math.round(h * 0.2), Math.round(w * 0.06), WHITE);
    c.strokeCircle(cx, cy, Math.round(w * 0.3), 2, accent);
  }
  return c;
}

function drawIcon(kind: string, primary: Rgba, accent: Rgba, size = 32): PixelCanvas {
  const c = new PixelCanvas(size, size);
  c.fillGradientV(1, 1, size - 2, size - 2, [30, 38, 48, 230], [18, 24, 32, 230]);
  c.strokeRect(0, 0, size, size, INK, 1);
  c.strokeRect(1, 1, size - 2, size - 2, accent, 1);
  const cx = Math.floor(size / 2);
  const cy = Math.floor(size / 2);
  if (kind === 'sword') {
    c.drawLine(7, size - 7, size - 7, 7, primary, 3);
    c.drawLine(8, size - 13, 14, size - 7, accent, 2);
  } else if (kind === 'shield') {
    c.fillRect(9, 7, size - 18, size - 16, primary);
    c.fillDiamond(cx, size - 9, 7, 5, primary);
    c.strokeRect(9, 7, size - 18, size - 16, accent, 2);
  } else if (kind === 'staff') {
    c.drawLine(8, size - 7, size - 10, 10, [146, 104, 60, 255], 2);
    c.fillCircle(size - 9, 9, 5, primary);
    c.fillCircle(size - 9, 9, 2, WHITE);
  } else if (kind === 'armor') {
    c.fillRect(8, 8, size - 16, size - 14, primary);
    c.fillRect(5, 8, 5, 9, primary);
    c.fillRect(size - 10, 8, 5, 9, primary);
    c.strokeRect(8, 8, size - 16, size - 14, accent, 1);
  } else if (kind === 'potion') {
    c.fillRect(cx - 2, 6, 4, 5, [210, 220, 230, 255]);
    c.fillCircle(cx, cy + 3, 7, primary);
    c.fillCircle(cx - 2, cy + 1, 2, WHITE);
  } else if (kind === 'scroll') {
    c.fillRect(8, 7, size - 16, size - 14, primary);
    c.fillRect(6, 7, size - 12, 3, accent);
    c.fillRect(6, size - 10, size - 12, 3, accent);
  } else if (kind === 'gem') {
    c.fillDiamond(cx, cy, 8, 9, primary);
    c.fillDiamond(cx, cy - 2, 4, 4, WHITE);
  } else if (kind === 'emblem') {
    c.fillCircle(cx, cy, 9, accent);
    c.fillCircle(cx, cy, 6, primary);
    c.fillDiamond(cx, cy, 4, 4, WHITE);
  } else if (kind === 'burst') {
    c.fillCircle(cx, cy, 8, primary);
    c.fillDiamond(cx, cy, 11, 4, accent);
    c.fillDiamond(cx, cy, 4, 11, accent);
  } else if (kind === 'heal') {
    c.fillRect(cx - 3, 6, 6, size - 12, primary);
    c.fillRect(6, cy - 3, size - 12, 6, primary);
    c.fillRect(cx - 1, 8, 2, size - 16, WHITE);
    c.fillRect(8, cy - 1, size - 16, 2, WHITE);
  } else {
    c.fillCircle(cx, cy, 7, primary);
    c.strokeCircle(cx, cy, 9, 1, accent);
  }
  return c;
}

function drawGroundItem(primary: Rgba, accent: Rgba): PixelCanvas {
  const c = new PixelCanvas(16, 16);
  c.fillCircle(8, 9, 5, primary);
  c.strokeCircle(8, 9, 5, 1, INK);
  c.fillRect(6, 6, 4, 2, accent);
  return c;
}

async function generateTitleAndClassUi(root: string): Promise<void> {
  const bg = drawEmblemBackdrop(960, 640);
  writeAssetPng(root, 'assets/ui/title-menu/background.png', bg, 'both');
  await writeAssetWebp(root, 'assets/ui/loading-background.webp', bg);

  const logo = makeFramedPlate(617, 353, [26, 44, 58, 235], [16, 26, 36, 235], GOLD_HI);
  logo.fillDiamond(308, 128, 72, 54, [52, 124, 164, 255]);
  logo.fillDiamond(308, 128, 42, 32, GOLD_HI);
  drawBitmapText(logo, 'ARPG STARTER', 308, 224, 5, WHITE, INK);
  drawBitmapText(logo, 'PAPER DOLL KIT', 308, 286, 3, GOLD_HI, INK);
  writeAssetPng(root, 'assets/ui/title-menu/logo.png', logo, 'both');

  writeAssetPng(root, 'assets/ui/title-menu/subtitle-left.png', makeFramedPlate(295, 122, [34, 54, 68, 235], [20, 32, 42, 235], GOLD_MID));
  writeAssetPng(root, 'assets/ui/title-menu/subtitle-right.png', makeFramedPlate(298, 122, [34, 54, 68, 235], [20, 32, 42, 235], GOLD_MID));
  const backBtn = makeFramedPlate(78, 86, [44, 62, 78, 240], [26, 38, 48, 240], SLATE_EDGE);
  drawBitmapText(backBtn, 'BACK', 39, 43, 2, WHITE, INK);
  writeAssetPng(root, 'assets/ui/title-menu/back.png', backBtn);
  writeAssetPng(root, 'assets/ui/title-menu/slot.png', makeFramedPlate(668, 184, SLATE_PANEL, [18, 26, 34, 240], SLATE_EDGE));
  const emptySlot = makeFramedPlate(173, 68, [26, 36, 46, 220], [18, 24, 32, 220], SLATE_EDGE);
  drawBitmapText(emptySlot, 'EMPTY', 86, 34, 3, SLATE_EDGE, INK);
  writeAssetPng(root, 'assets/ui/title-menu/slot-empty.png', emptySlot);

  const classBg = drawEmblemBackdrop(960, 640);
  writeAssetPng(root, 'assets/ui/story-classes/background.png', classBg, 'both');
  const selected = new PixelCanvas(139, 139);
  selected.strokeRect(2, 2, 135, 135, GOLD_HI, 6);
  selected.strokeRect(10, 10, 119, 119, WHITE, 2);
  writeAssetPng(root, 'assets/ui/story-classes/selected.png', selected);
  const titleBar = makeFramedPlate(434, 56, [36, 52, 66, 240], [20, 30, 40, 240], GOLD_MID);
  drawBitmapText(titleBar, 'SELECT CLASS', 217, 28, 3, GOLD_HI, INK);
  writeAssetPng(root, 'assets/ui/story-classes/title.png', titleBar);
  const startBtn = makeFramedPlate(319, 84, [52, 92, 118, 245], [28, 52, 72, 245], GOLD_HI);
  drawBitmapText(startBtn, 'START', 159, 42, 4, WHITE, INK);
  writeAssetPng(root, 'assets/ui/story-classes/start.png', startBtn);
  const startPressed = makeFramedPlate(319, 119, [36, 66, 88, 245], [20, 38, 52, 245], GOLD_MID);
  drawBitmapText(startPressed, 'START', 159, 60, 4, GOLD_HI, INK);
  writeAssetPng(root, 'assets/ui/story-classes/start-pressed.png', startPressed);
  writeAssetPng(root, 'assets/ui/story-classes/description-top.png', makeFramedPlate(641, 14, GOLD_MID, GOLD_DARK, GOLD_HI));
  writeAssetPng(root, 'assets/ui/story-classes/attributes-top.png', makeFramedPlate(93, 14, GOLD_MID, GOLD_DARK, GOLD_HI));
  writeAssetPng(root, 'assets/ui/story-classes/panel-left.png', makeFramedPlate(39, 184, SLATE_PANEL, [18, 26, 34, 240], SLATE_EDGE));
  writeAssetPng(root, 'assets/ui/story-classes/panel-right.png', makeFramedPlate(39, 184, SLATE_PANEL, [18, 26, 34, 240], SLATE_EDGE));
  writeAssetPng(root, 'assets/ui/story-classes/vanguard.png', drawClassBadge(139, 139, [68, 126, 186, 255], GOLD_HI, 'vanguard'));
  writeAssetPng(root, 'assets/ui/story-classes/arcanist.png', drawClassBadge(139, 139, [132, 92, 206, 255], [140, 220, 255, 255], 'arcanist'));
}

function generateAppIcons(root: string): void {
  writeAssetPng(root, 'assets/ui/app-icon.png', drawAppIcon(180), 'public');
  writeAssetPng(root, 'assets/ui/app-icon-192.png', drawAppIcon(192), 'public');
  writeAssetPng(root, 'assets/ui/app-icon-512.png', drawAppIcon(512), 'public');
  const mipmaps: readonly [string, number][] = [
    ['mipmap-mdpi', 48],
    ['mipmap-hdpi', 72],
    ['mipmap-xhdpi', 96],
    ['mipmap-xxhdpi', 144],
    ['mipmap-xxxhdpi', 192],
  ];
  for (const [dir, size] of mipmaps) {
    const dest = path.join(root, 'android/app/src/main/res', dir, 'ic_launcher.png');
    writeFileEnsure(dest, drawAppIcon(size).toPngBuffer());
  }
}

function generatePortraitsAndClassArt(root: string): void {
  const heroSkin: Rgba = [232, 198, 164, 255];
  const heroPrimary: Rgba = [66, 118, 174, 255];
  const allyPrimary: Rgba = [58, 150, 114, 255];
  const guidePrimary: Rgba = [156, 112, 62, 255];
  const merchantPrimary: Rgba = [184, 146, 56, 255];
  const healerPrimary: Rgba = [104, 168, 214, 255];
  const crafterPrimary: Rgba = [132, 102, 176, 255];

  writeAssetPng(root, 'assets/ui/status/player-portrait.png', drawPortrait(234, 243, heroPrimary, GOLD_HI, heroSkin, 'HERO', false));
  writeAssetPng(root, 'assets/ui/status/player-portrait-down.png', drawPortrait(234, 243, heroPrimary, GOLD_HI, heroSkin, 'DOWN', true));
  writeAssetPng(root, 'assets/ui/status/member-portrait.png', drawPortrait(174, 183, allyPrimary, GOLD_MID, heroSkin, 'ALLY', false));
  writeAssetPng(root, 'assets/ui/status/member-portrait-down.png', drawPortrait(174, 183, allyPrimary, GOLD_MID, heroSkin, 'DOWN', true));

  const buffEntries: readonly [string, string, Rgba, Rgba][] = [
    ['buff-vanguard-guard', 'shield', [84, 156, 224, 255], GOLD_HI],
    ['buff-spring-mana-recovery', 'heal', [86, 164, 242, 255], WHITE],
    ['buff-spring-health-recovery', 'heal', [76, 204, 118, 255], WHITE],
    ['buff-spring-power-up', 'burst', [236, 164, 62, 255], GOLD_HI],
  ];
  for (const [name, kind, c1, c2] of buffEntries) {
    writeAssetPng(root, `assets/ui/status/${name}.png`, drawIcon(kind, c1, c2, 24));
  }

  writeAssetPng(root, 'assets/ui/menus/character-hero.png', drawPortrait(252, 271, heroPrimary, GOLD_HI, heroSkin, 'HERO'));
  writeAssetPng(root, 'assets/ui/menus/character-party-hero.png', drawPortrait(258, 288, heroPrimary, GOLD_HI, heroSkin, 'HERO'));
  writeAssetPng(root, 'assets/ui/menus/class-vanguard.png', drawClassBadge(252, 271, [68, 126, 186, 255], GOLD_HI, 'vanguard'));
  writeAssetPng(root, 'assets/ui/menus/class-arcanist.png', drawClassBadge(252, 271, [132, 92, 206, 255], [140, 220, 255, 255], 'arcanist'));
  writeAssetPng(root, 'assets/ui/menus/party-class-vanguard.png', drawClassBadge(254, 228, [68, 126, 186, 255], GOLD_HI, 'vanguard'));
  writeAssetPng(root, 'assets/ui/menus/party-class-arcanist.png', drawClassBadge(254, 228, [132, 92, 206, 255], [140, 220, 255, 255], 'arcanist'));

  const portraits: readonly [string, Rgba, Rgba, string][] = [
    ['hero', heroPrimary, GOLD_HI, 'HERO'],
    ['npc-guide', guidePrimary, GOLD_MID, 'GUIDE'],
    ['npc-merchant', merchantPrimary, GOLD_HI, 'SHOP'],
    ['npc-healer', healerPrimary, WHITE, 'HEAL'],
    ['npc-crafter', crafterPrimary, [186, 160, 240, 255], 'CRAFT'],
    ['ally-scout', allyPrimary, GOLD_MID, 'SCOUT'],
  ];
  for (const [id, c1, c2, label] of portraits) {
    writeAssetPng(root, `assets/ui/story/portrait-${id}.png`, drawPortrait(256, 256, c1, c2, heroSkin, label), 'source');
    writeAssetPng(root, `assets/portraits/${id}.png`, drawPortrait(96, 112, c1, c2, heroSkin, label), 'public');
  }
}

function generateItemAndSkillIcons(root: string): void {
  const items: readonly [string, string, Rgba, Rgba][] = [
    ['starter-sword', 'sword', [196, 146, 84, 255], GOLD_MID],
    ['iron-sword', 'sword', [148, 220, 244, 255], WHITE],
    ['wooden-shield', 'shield', [156, 108, 64, 255], [186, 194, 204, 255]],
    ['starter-staff', 'staff', [168, 104, 242, 255], [224, 196, 255, 255]],
    ['starter-tunic', 'armor', [74, 122, 168, 255], SLATE_EDGE],
    ['iron-armor', 'armor', [176, 192, 208, 255], GOLD_HI],
    ['health-potion', 'potion', [224, 68, 76, 255], [255, 152, 152, 255]],
    ['mana-potion', 'potion', [68, 132, 236, 255], [156, 206, 255, 255]],
    ['slime-core', 'gem', [92, 214, 134, 255], [190, 252, 204, 255]],
    ['mercenary-emblem', 'emblem', [222, 174, 68, 255], GOLD_HI],
    ['enhance-scroll', 'scroll', [232, 214, 164, 255], [84, 172, 232, 255]],
    ['chaos-scroll', 'scroll', [206, 156, 236, 255], [148, 72, 216, 255]],
    ['power-gem', 'gem', [236, 124, 68, 255], GOLD_HI],
    ['herb-leaf', 'heal', [86, 196, 98, 255], [176, 244, 168, 255]],
    ['iron-ore', 'gem', [148, 162, 178, 255], WHITE],
    ['magic-dust', 'burst', [156, 128, 246, 255], WHITE],
    ['chaos-crystal', 'gem', [192, 74, 218, 255], GOLD_HI],
  ];
  for (const [id, kind, c1, c2] of items) {
    writeAssetPng(root, `assets/items/${id}.png`, drawIcon(kind, c1, c2, 32), 'source');
    writeAssetPng(root, `assets/items/ground/${id}.png`, drawGroundItem(c1, c2), 'both');
  }

  const skills: readonly [string, string, Rgba, Rgba][] = [
    ['vanguard-slash', 'sword', [244, 164, 72, 255], WHITE],
    ['vanguard-guard', 'shield', [84, 162, 236, 255], GOLD_HI],
    ['vanguard-toughness', 'armor', [146, 186, 124, 255], GOLD_MID],
    ['arcane-bolt', 'burst', [168, 108, 248, 255], [146, 226, 255, 255]],
    ['arcane-mend', 'heal', [88, 224, 148, 255], WHITE],
    ['arcane-insight', 'gem', [106, 184, 246, 255], GOLD_HI],
    ['group-blade-mastery', 'sword', [236, 186, 86, 255], WHITE],
    ['group-iron-wall', 'shield', [124, 176, 218, 255], GOLD_HI],
    ['group-swift-step', 'burst', [96, 218, 174, 255], WHITE],
    ['group-arcane-focus', 'staff', [176, 124, 246, 255], GOLD_HI],
  ];
  for (const [id, kind, c1, c2] of skills) {
    writeAssetPng(root, `assets/skills/${id}.png`, drawIcon(kind, c1, c2, 32), 'source');
  }
}

export async function generateUiAssets(root: string): Promise<void> {
  await generateTitleAndClassUi(root);
  generateAppIcons(root);
  generatePortraitsAndClassArt(root);
  generateItemAndSkillIcons(root);
}
