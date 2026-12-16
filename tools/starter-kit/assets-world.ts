import path from 'node:path';
import {
  PixelCanvas,
  drawBitmapText,
  synthWav,
  writeAssetPng,
  writeAssetWebp,
  writeFileEnsure,
  type Rgba,
} from './pixels.ts';

const INK: Rgba = [16, 20, 28, 255];
const WHITE: Rgba = [248, 250, 255, 255];
const SKIN: Rgba = [234, 198, 162, 255];
const GOLD: Rgba = [240, 200, 108, 255];
const SHADOW: Rgba = [12, 16, 22, 110];

interface HumanoidPalette {
  body: Rgba;
  trim: Rgba;
  head: Rgba;
  weapon?: Rgba;
  shield?: Rgba;
}

function drawHumanoidFrame(
  canvas: PixelCanvas,
  ox: number,
  oy: number,
  pal: HumanoidPalette,
  dir: 'south' | 'west' | 'north' | 'east',
  pose: 'idle' | 'walk' | 'attack' | 'die' | 'skill',
  frame: number,
  total: number,
): void {
  const cx = ox + 24;
  const footY = oy + 40;
  const phase = (frame / Math.max(1, total)) * Math.PI * 2;
  const bob = pose === 'walk' ? Math.round(Math.abs(Math.sin(phase)) * -3) : Math.round(Math.sin(phase) * -1);
  if (pose === 'die') {
    const t = frame / Math.max(1, total - 1);
    const drop = Math.round(t * 10);
    canvas.fillCircle(cx, footY - 2, 10, SHADOW);
    canvas.fillRect(cx - 10, footY - 14 + drop, 20, 8, pal.body);
    canvas.strokeRect(cx - 10, footY - 14 + drop, 20, 8, INK, 1);
    canvas.fillCircle(cx - 8, footY - 12 + drop, 5, SKIN);
    canvas.fillRect(cx - 12, footY - 16 + drop, 8, 4, pal.head);
    return;
  }
  const stride = pose === 'walk' ? Math.round(Math.sin(phase) * 4) : 0;
  const lunge = pose === 'attack' || pose === 'skill'
    ? (frame === Math.floor(total / 2) ? 5 : frame > Math.floor(total / 2) ? 2 : -2)
    : 0;
  const dx = dir === 'east' ? lunge : dir === 'west' ? -lunge : 0;
  const dy = dir === 'south' ? lunge : dir === 'north' ? -lunge : 0;
  const bx = cx + dx;
  const by = footY + bob + Math.round(dy * 0.5);

  canvas.fillCircle(bx, footY, 9, SHADOW);
  canvas.fillRect(bx - 5 - stride, footY - 8, 4, 8, [56, 48, 46, 255]);
  canvas.fillRect(bx + 1 + stride, footY - 8, 4, 8, [56, 48, 46, 255]);
  canvas.fillRect(bx - 7, by - 22, 14, 15, pal.body);
  canvas.strokeRect(bx - 7, by - 22, 14, 15, INK, 1);
  canvas.fillRect(bx - 6, by - 14, 12, 3, pal.trim);
  canvas.fillCircle(bx, by - 28, 6, SKIN);
  canvas.strokeCircle(bx, by - 28, 6, 1, INK);
  canvas.fillRect(bx - 6, by - 35, 12, 5, pal.head);
  canvas.strokeRect(bx - 6, by - 35, 12, 5, INK, 1);
  if (dir === 'south') {
    canvas.fillRect(bx - 3, by - 28, 2, 2, INK);
    canvas.fillRect(bx + 1, by - 28, 2, 2, INK);
  } else if (dir === 'west') {
    canvas.fillRect(bx - 4, by - 28, 2, 2, INK);
  } else if (dir === 'east') {
    canvas.fillRect(bx + 2, by - 28, 2, 2, INK);
  }
  if (pal.weapon) {
    const reach = pose === 'attack' || pose === 'skill' ? 12 : 7;
    const wx = dir === 'west' ? bx - 9 : bx + 9;
    const wy = by - 16;
    const ex = dir === 'west' ? wx - reach : dir === 'east' ? wx + reach : wx + 2;
    const ey = dir === 'north' ? wy - reach : dir === 'south' ? wy + Math.round(reach * 0.6) : wy - 6;
    canvas.drawLine(wx, wy, ex, ey, pal.weapon, 3);
  }
  if (pal.shield) {
    const sx = dir === 'west' ? bx + 6 : bx - 11;
    canvas.fillRect(sx, by - 20, 6, 10, pal.shield);
    canvas.strokeRect(sx, by - 20, 6, 10, GOLD, 1);
  }
  if (pose === 'skill') {
    canvas.strokeCircle(bx, by - 16, 12 + (frame % 3) * 2, 2, [132, 224, 255, 200]);
  }
}

function makeHumanoidClip(
  pal: HumanoidPalette,
  dir: 'south' | 'west' | 'north' | 'east',
  pose: 'idle' | 'walk' | 'attack' | 'die' | 'skill',
  frames: number,
): PixelCanvas {
  const sheet = new PixelCanvas(48 * frames, 48);
  for (let f = 0; f < frames; f++) {
    drawHumanoidFrame(sheet, f * 48, 0, pal, dir, pose, f, frames);
  }
  return sheet;
}

function generateWardrobeSheet(root: string): void {
  const sheet = new PixelCanvas(256, 128);

  const drawBodyCell = (col: number, coat: Rgba, trim: Rgba, boots: Rgba): void => {
    const ox = col * 32;
    const cx = ox + 16;
    sheet.fillRect(cx - 5, 22, 4, 8, boots);
    sheet.fillRect(cx + 1, 22, 4, 8, boots);
    sheet.fillRect(cx - 7, 9, 14, 15, coat);
    sheet.strokeRect(cx - 7, 9, 14, 15, INK, 1);
    sheet.fillRect(cx - 6, 18, 12, 3, trim);
    sheet.fillRect(cx - 2, 11, 4, 7, trim);
  };
  drawBodyCell(0, [68, 114, 168, 255], [198, 164, 92, 255], [76, 56, 42, 255]);
  drawBodyCell(1, [174, 190, 208, 255], GOLD, [92, 102, 114, 255]);
  drawBodyCell(2, [82, 62, 156, 255], [178, 134, 248, 255], [52, 44, 86, 255]);

  const drawHeadCell = (col: number, helm: Rgba, visor: Rgba): void => {
    const ox = col * 32;
    const cx = ox + 16;
    const oy = 32;
    sheet.fillCircle(cx, oy + 19, 7, SKIN);
    sheet.strokeCircle(cx, oy + 19, 7, 1, INK);
    sheet.fillRect(cx - 7, oy + 9, 14, 7, helm);
    sheet.strokeRect(cx - 7, oy + 9, 14, 7, INK, 1);
    sheet.fillRect(cx - 5, oy + 14, 10, 2, visor);
    sheet.fillRect(cx - 3, oy + 19, 2, 2, INK);
    sheet.fillRect(cx + 1, oy + 19, 2, 2, INK);
  };
  drawHeadCell(0, [224, 180, 92, 255], GOLD);
  drawHeadCell(1, [178, 62, 74, 255], [218, 224, 232, 255]);
  drawHeadCell(2, [122, 82, 192, 255], [164, 224, 255, 255]);
  drawHeadCell(3, [58, 154, 108, 255], GOLD);

  const drawArmCell = (col: number, sleeve: Rgba, cuff: Rgba): void => {
    const ox = col * 32;
    const cx = ox + 16;
    const oy = 64;
    sheet.fillRect(cx - 3, oy + 10, 6, 10, sleeve);
    sheet.strokeRect(cx - 3, oy + 10, 6, 10, INK, 1);
    sheet.fillRect(cx - 3, oy + 17, 6, 2, cuff);
    sheet.fillCircle(cx, oy + 21, 3, SKIN);
  };
  drawArmCell(0, [68, 114, 168, 255], [198, 164, 92, 255]);
  drawArmCell(1, [174, 190, 208, 255], GOLD);
  drawArmCell(2, [82, 62, 156, 255], [178, 134, 248, 255]);

  const oy = 96;
  sheet.fillCircle(16, oy + 20, 3, SKIN);
  sheet.strokeCircle(16, oy + 20, 3, 1, INK);

  const drawSword = (col: number, blade: Rgba, edge: Rgba, hilt: Rgba): void => {
    const cx = col * 32 + 16;
    sheet.fillRect(cx - 2, oy + 4, 4, 18, blade);
    sheet.fillRect(cx - 1, oy + 3, 2, 18, edge);
    sheet.strokeRect(cx - 2, oy + 4, 4, 18, INK, 1);
    sheet.fillRect(cx - 5, oy + 21, 10, 3, hilt);
    sheet.fillRect(cx - 1, oy + 24, 3, 5, [112, 74, 44, 255]);
  };
  drawSword(1, [202, 146, 78, 255], [242, 206, 132, 255], [156, 112, 56, 255]);
  drawSword(2, [132, 212, 244, 255], WHITE, GOLD);

  const staffCx = 3 * 32 + 16;
  sheet.fillRect(staffCx - 1, oy + 9, 3, 20, [136, 92, 52, 255]);
  sheet.fillCircle(staffCx, oy + 7, 5, [168, 96, 246, 255]);
  sheet.fillCircle(staffCx, oy + 7, 2, WHITE);

  const shieldCx = 4 * 32 + 16;
  sheet.fillRect(shieldCx - 6, oy + 9, 12, 14, [156, 104, 58, 255]);
  sheet.fillDiamond(shieldCx, oy + 23, 6, 4, [156, 104, 58, 255]);
  sheet.strokeRect(shieldCx - 6, oy + 9, 12, 14, [196, 206, 218, 255], 2);
  sheet.fillCircle(shieldCx, oy + 16, 2, GOLD);

  writeAssetPng(root, 'assets/wardrobe/starter-parts.png', sheet, 'both');
}

function generateCharacterSpritesheets(root: string): void {
  const dirs = ['south', 'west', 'north', 'east'] as const;
  const heroCast: readonly { id: string; pal: HumanoidPalette; skillClips: readonly string[]; preview?: boolean }[] = [
    {
      id: 'hero',
      pal: { body: [68, 114, 168, 255], trim: GOLD, head: [224, 180, 92, 255], weapon: [202, 146, 78, 255] },
      skillClips: [],
    },
    {
      id: 'battle-vanguard',
      pal: { body: [68, 114, 168, 255], trim: GOLD, head: [224, 180, 92, 255], weapon: [148, 220, 244, 255], shield: [156, 104, 58, 255] },
      skillClips: ['vanguard-slash', 'vanguard-guard'],
      preview: true,
    },
    {
      id: 'battle-arcanist',
      pal: { body: [86, 66, 158, 255], trim: [146, 220, 255, 255], head: [156, 112, 224, 255], weapon: [176, 104, 246, 255] },
      skillClips: ['arcane-bolt', 'arcane-mend'],
      preview: true,
    },
    {
      id: 'merc-vanguard',
      pal: { body: [164, 72, 82, 255], trim: GOLD, head: [178, 62, 74, 255], weapon: [198, 208, 220, 255], shield: [156, 104, 58, 255] },
      skillClips: ['vanguard-slash', 'vanguard-guard'],
    },
    {
      id: 'merc-arcanist',
      pal: { body: [108, 72, 172, 255], trim: [164, 224, 255, 255], head: [122, 82, 192, 255], weapon: [176, 104, 246, 255] },
      skillClips: ['arcane-bolt', 'arcane-mend'],
    },
    {
      id: 'ally-scout',
      pal: { body: [56, 146, 106, 255], trim: GOLD, head: [58, 154, 108, 255], weapon: [204, 148, 80, 255] },
      skillClips: ['vanguard-slash', 'vanguard-guard'],
    },
  ];

  for (const actor of heroCast) {
    for (const dir of dirs) {
      writeAssetPng(root, `assets/characters/${actor.id}/idle-${dir}-normal.png`, makeHumanoidClip(actor.pal, dir, 'idle', 4));
      writeAssetPng(root, `assets/characters/${actor.id}/walk-${dir}-normal.png`, makeHumanoidClip(actor.pal, dir, 'walk', 4));
      writeAssetPng(root, `assets/characters/${actor.id}/attack-${dir}-normal.png`, makeHumanoidClip(actor.pal, dir, 'attack', 6));
      writeAssetPng(root, `assets/characters/${actor.id}/die-${dir}-normal.png`, makeHumanoidClip(actor.pal, dir, 'die', 4));
      for (const skillId of actor.skillClips) {
        writeAssetPng(root, `assets/characters/${actor.id}/skill-${skillId}-${dir}-normal.png`, makeHumanoidClip(actor.pal, dir, 'skill', 6));
      }
    }
    if (actor.preview) {
      const preview = new PixelCanvas(48, 48);
      drawHumanoidFrame(preview, 0, 0, actor.pal, 'south', 'idle', 0, 4);
      writeAssetPng(root, `assets/characters/${actor.id}/preview.png`, preview);
    }
  }

  const npcs: readonly { id: string; pal: HumanoidPalette }[] = [
    { id: 'npc-guide', pal: { body: [152, 108, 62, 255], trim: GOLD, head: [122, 86, 48, 255] } },
    { id: 'npc-merchant', pal: { body: [176, 134, 52, 255], trim: WHITE, head: [92, 64, 42, 255] } },
    { id: 'npc-healer', pal: { body: [96, 158, 208, 255], trim: WHITE, head: [224, 212, 184, 255] } },
  ];
  for (const npc of npcs) {
    for (const dir of dirs) {
      writeAssetPng(root, `assets/characters/${npc.id}/idle-${dir}-normal.png`, makeHumanoidClip(npc.pal, dir, 'idle', 4));
      writeAssetPng(root, `assets/characters/${npc.id}/walk-${dir}-normal.png`, makeHumanoidClip(npc.pal, dir, 'walk', 4));
    }
  }

  const crafter = new PixelCanvas(32 * 4, 40);
  for (let f = 0; f < 4; f++) {
    const ox = f * 32;
    crafter.fillRect(ox + 6, 20, 20, 16, [92, 98, 114, 255]);
    crafter.strokeRect(ox + 6, 20, 20, 16, INK, 1);
    crafter.fillCircle(ox + 16, 14 - (f % 2), 6, [152, 106, 242, 255]);
    crafter.fillCircle(ox + 16, 14 - (f % 2), 3, WHITE);
  }
  writeAssetPng(root, 'assets/characters/npc-crafter/idle-south-normal.png', crafter);

  const spring = new PixelCanvas(32 * 4, 32);
  for (let f = 0; f < 4; f++) {
    const ox = f * 32;
    spring.fillCircle(ox + 16, 20, 11, [126, 138, 152, 255]);
    spring.strokeCircle(ox + 16, 20, 11, 1, INK);
    spring.fillCircle(ox + 16, 20, 8, [68, 168, 232, 255]);
    spring.fillCircle(ox + 16, 16 - (f % 2) * 2, 3, [190, 236, 255, 255]);
  }
  writeAssetPng(root, 'assets/characters/town-spring/idle-south-normal.png', spring);

  const springEmpty = new PixelCanvas(32, 32);
  springEmpty.fillCircle(16, 20, 11, [118, 124, 132, 255]);
  springEmpty.strokeCircle(16, 20, 11, 1, INK);
  springEmpty.fillCircle(16, 20, 8, [64, 68, 76, 255]);
  writeAssetPng(root, 'assets/characters/town-spring-empty/idle-south-normal.png', springEmpty);

  const chest = new PixelCanvas(32, 32);
  chest.fillRect(6, 12, 20, 14, [152, 98, 48, 255]);
  chest.strokeRect(6, 12, 20, 14, INK, 1);
  chest.fillRect(6, 17, 20, 3, GOLD);
  chest.fillRect(14, 16, 4, 5, [252, 224, 136, 255]);
  writeAssetPng(root, 'assets/characters/chest-ordinary/idle-south-normal.png', chest);

  const makeSlime = (id: string, size: number, body: Rgba, hi: Rgba, crown: boolean): void => {
    const cx = Math.floor(size / 2);
    const baseY = size - 6;
    const drawSlime = (c: PixelCanvas, ox: number, dir: string, pose: string, f: number, n: number): void => {
      const p = (f / Math.max(1, n)) * Math.PI * 2;
      const bounce = pose === 'walk' ? Math.round(Math.abs(Math.sin(p)) * 4) : Math.round(Math.sin(p) * 2);
      const lunge = pose === 'attack' && f === Math.floor(n / 2) ? 5 : 0;
      const dx = dir === 'east' ? lunge : dir === 'west' ? -lunge : 0;
      const dy = dir === 'south' ? lunge : dir === 'north' ? -lunge : 0;
      const r = Math.floor(size * 0.34);
      c.fillCircle(ox + cx + dx, baseY + 1, r, SHADOW);
      c.fillCircle(ox + cx + dx, baseY - r + 2 - bounce + Math.round(dy * 0.4), r, body);
      c.strokeCircle(ox + cx + dx, baseY - r + 2 - bounce + Math.round(dy * 0.4), r, 1, INK);
      c.fillCircle(ox + cx + dx - 3, baseY - r - 1 - bounce, Math.max(2, Math.floor(r * 0.3)), hi);
      if (crown) {
        c.fillRect(ox + cx + dx - 5, baseY - r * 2 - 2 - bounce, 10, 4, GOLD);
        c.strokeRect(ox + cx + dx - 5, baseY - r * 2 - 2 - bounce, 10, 4, INK, 1);
      }
      const eyeY = baseY - r + 2 - bounce;
      if (dir !== 'north') {
        const shift = dir === 'west' ? -3 : dir === 'east' ? 3 : 0;
        c.fillRect(ox + cx + dx + shift - 4, eyeY, 2, 3, INK);
        c.fillRect(ox + cx + dx + shift + 2, eyeY, 2, 3, INK);
      }
    };
    for (const dir of dirs) {
      for (const [pose, frames] of [['idle', 4], ['walk', 4], ['attack', 6]] as const) {
        const sheet = new PixelCanvas(size * frames, size);
        for (let f = 0; f < frames; f++) drawSlime(sheet, f * size, dir, pose, f, frames);
        writeAssetPng(root, `assets/characters/${id}/${pose}-${dir}-normal.png`, sheet);
      }
    }
  };
  makeSlime('slime-scout', 32, [74, 198, 122, 255], [164, 246, 188, 255], false);
  makeSlime('slime-chief', 40, [206, 68, 86, 255], [252, 158, 168, 255], true);
}

async function generateMapsAndProps(root: string): Promise<void> {
  const townGround = new PixelCanvas(576, 480);
  for (let row = 0; row < 30; row++) {
    for (let col = 0; col < 36; col++) {
      const border = row < 3 || row >= 27 || col < 2 || (col >= 34 && (row < 13 || row > 16));
      const road = row >= 13 && row <= 16 && col >= 12;
      const plaza = row >= 8 && row <= 21 && col >= 8 && col <= 26;
      const alt = (row + col) % 2 === 0;
      let fill: Rgba;
      if (border) fill = alt ? [58, 66, 78, 255] : [50, 58, 70, 255];
      else if (road) fill = alt ? [168, 152, 126, 255] : [156, 140, 114, 255];
      else if (plaza) fill = alt ? [144, 148, 158, 255] : [132, 138, 148, 255];
      else fill = alt ? [84, 132, 78, 255] : [76, 122, 70, 255];
      townGround.fillRect(col * 16, row * 16, 16, 16, fill);
      if (plaza || road) townGround.strokeRect(col * 16, row * 16, 16, 16, [98, 96, 94, 70], 1);
      if (border) townGround.strokeRect(col * 16, row * 16, 16, 16, [34, 40, 48, 140], 1);
    }
  }
  const townCanopy = new PixelCanvas(576, 480);
  townCanopy.fillRect(0, 0, 576, 28, [38, 46, 56, 180]);
  await writeAssetWebp(root, 'assets/maps/starter-town/ground.webp', townGround);
  await writeAssetWebp(root, 'assets/maps/starter-town/canopy.webp', townCanopy);

  const fieldGround = new PixelCanvas(576, 480);
  for (let row = 0; row < 30; row++) {
    for (let col = 0; col < 36; col++) {
      const border = row < 2 || row >= 28 || col >= 34 || (col < 2 && (row < 13 || row > 16));
      const pathTile = row >= 13 && row <= 16 && col <= 18;
      const clearing = (col - 22) ** 2 + (row - 15) ** 2 <= 42;
      const alt = (row + col) % 2 === 0;
      let fill: Rgba;
      if (border) fill = alt ? [46, 74, 50, 255] : [38, 64, 42, 255];
      else if (pathTile) fill = alt ? [164, 138, 98, 255] : [154, 128, 88, 255];
      else if (clearing) fill = alt ? [112, 158, 86, 255] : [104, 148, 80, 255];
      else fill = alt ? [84, 138, 72, 255] : [74, 128, 64, 255];
      fieldGround.fillRect(col * 16, row * 16, 16, 16, fill);
      if (!border && !pathTile && (row * 31 + col * 17) % 19 === 0) {
        fieldGround.fillRect(col * 16 + 6, row * 16 + 6, 3, 3, [238, 224, 128, 255]);
      }
    }
  }
  const fieldCanopy = new PixelCanvas(576, 480);
  fieldCanopy.fillRect(0, 0, 576, 20, [28, 52, 32, 180]);
  await writeAssetWebp(root, 'assets/maps/starter-field/ground.webp', fieldGround);
  await writeAssetWebp(root, 'assets/maps/starter-field/canopy.webp', fieldCanopy);

  const lantern = new PixelCanvas(24, 40);
  lantern.fillRect(10, 14, 4, 24, [72, 78, 88, 255]);
  lantern.fillRect(7, 6, 10, 10, [248, 212, 112, 255]);
  lantern.strokeRect(7, 6, 10, 10, INK, 1);
  writeAssetPng(root, 'assets/props/town-lantern.png', lantern);

  const sign = new PixelCanvas(28, 36);
  sign.fillRect(12, 16, 4, 18, [122, 84, 48, 255]);
  sign.fillRect(4, 6, 20, 12, [166, 118, 68, 255]);
  sign.strokeRect(4, 6, 20, 12, INK, 1);
  writeAssetPng(root, 'assets/props/town-signpost.png', sign);

  const tree = new PixelCanvas(48, 56);
  tree.fillRect(20, 32, 8, 22, [118, 78, 44, 255]);
  tree.fillCircle(24, 22, 18, [52, 122, 62, 255]);
  tree.fillCircle(20, 18, 12, [74, 152, 82, 255]);
  tree.strokeCircle(24, 22, 18, 1, INK);
  writeAssetPng(root, 'assets/props/field-tree.png', tree);
}

function generateBattleEffects(root: string): void {
  const writeEffect = (
    name: string,
    clip: string,
    fw: number,
    fh: number,
    frames: number,
    draw: (c: PixelCanvas, ox: number, f: number, n: number) => void,
  ): void => {
    const sheet = new PixelCanvas(fw * frames, fh);
    for (let f = 0; f < frames; f++) draw(sheet, f * fw, f, frames);
    writeAssetPng(root, `assets/battle-effects/${name}/${clip}.png`, sheet);
  };

  writeEffect('slash-arc', 'default', 64, 64, 6, (c, ox, f) => {
    const cx = ox + 32;
    const r = 14 + f * 3;
    c.strokeCircle(cx, 32, r, 4, [252, 224, 132, 230 - f * 25]);
    c.drawLine(cx - r, 44 - f * 4, cx + r, 20 + f * 3, WHITE, 3);
  });
  writeEffect('magic-bolt', 'default', 48, 48, 6, (c, ox, f) => {
    c.fillCircle(ox + 24, 24, 8 + (f % 2) * 2, [164, 102, 248, 220]);
    c.fillCircle(ox + 24, 24, 4, WHITE);
  });
  writeEffect('magic-burst', 'default', 64, 64, 6, (c, ox, f) => {
    const cx = ox + 32;
    c.strokeCircle(cx, 32, 8 + f * 4, 3, [164, 114, 252, 240 - f * 30]);
    c.fillDiamond(cx, 32, 10 + f * 2, 10 + f * 2, [132, 222, 255, 190 - f * 25]);
  });
  writeEffect('heal-ring', 'default', 64, 64, 6, (c, ox, f) => {
    const cx = ox + 32;
    const y = 46 - f * 5;
    c.strokeCircle(cx, y, 16, 3, [86, 232, 148, 235 - f * 25]);
    c.fillRect(cx - 2, y - 8, 4, 16, WHITE);
    c.fillRect(cx - 8, y - 2, 16, 4, WHITE);
  });
  writeEffect('guard-aura', 'default', 64, 64, 6, (c, ox, f) => {
    const cx = ox + 32;
    c.strokeCircle(cx, 32, 16 + (f % 3) * 2, 3, [96, 184, 252, 220]);
    c.fillDiamond(cx, 32, 10, 12, [146, 212, 255, 110]);
  });
  writeEffect('impact-spark', 'default', 40, 40, 4, (c, ox, f) => {
    const cx = ox + 20;
    const s = 6 + f * 3;
    c.fillDiamond(cx, 20, s, s, [252, 224, 132, 240 - f * 40]);
    c.fillCircle(cx, 20, 4, WHITE);
  });
  writeEffect('skill-impact', 'default', 48, 48, 4, (c, ox, f) => {
    const cx = ox + 24;
    c.strokeCircle(cx, 24, 8 + f * 4, 3, [120, 216, 255, 240 - f * 40]);
    c.fillDiamond(cx, 24, 8 + f * 2, 8 + f * 2, WHITE);
  });
  writeEffect('critical-impact', 'default', 56, 56, 5, (c, ox, f) => {
    const cx = ox + 28;
    const s = 10 + f * 3;
    c.fillDiamond(cx, 28, s, s, [252, 112, 72, 245 - f * 35]);
    c.fillDiamond(cx, 28, Math.floor(s / 2), Math.floor(s / 2), GOLD);
  });
  writeEffect('critical-ring', 'default', 64, 64, 5, (c, ox, f) => {
    c.strokeCircle(ox + 32, 32, 10 + f * 5, 3, [252, 206, 92, 240 - f * 38]);
  });
  writeEffect('critical-burst-gold', 'default', 64, 64, 5, (c, ox, f) => {
    const cx = ox + 32;
    const len = 10 + f * 4;
    c.drawLine(cx - len, 32, cx + len, 32, GOLD, 2);
    c.drawLine(cx, 32 - len, cx, 32 + len, GOLD, 2);
  });
  writeEffect('miss-ripple', 'default', 40, 40, 4, (c, ox, f) => {
    c.strokeCircle(ox + 20, 20, 6 + f * 3, 2, [186, 206, 226, 220 - f * 40]);
  });
  writeEffect('energy-column', 'default', 32, 80, 6, (c, ox, f) => {
    const w = 10 + (f % 2) * 4;
    c.fillRect(ox + 16 - w / 2, 8 + f * 4, w, 64 - f * 4, [118, 198, 252, 210 - f * 25]);
    c.fillRect(ox + 14, 12, 4, 56, WHITE);
  });
  writeEffect('enemy-vanish', 'default', 48, 48, 6, (c, ox, f) => {
    c.strokeCircle(ox + 24, 24, 6 + f * 3, 2, [212, 232, 246, 230 - f * 32]);
  });
  writeEffect('level-up-aura', 'default', 64, 64, 6, (c, ox, f) => {
    c.strokeCircle(ox + 32, 44, 14 + f * 3, 3, [252, 214, 102, 240 - f * 28]);
  });
  writeEffect('level-up-light', 'default', 48, 80, 6, (c, ox, f) => {
    c.fillRect(ox + 16, 4, 16, 72, [252, 228, 142, 190 - f * 24]);
  });
  writeEffect('level-up-burst', 'default', 64, 64, 6, (c, ox, f) => {
    const cx = ox + 32;
    c.fillDiamond(cx, 40 - f * 5, 10 + f * 2, 10, GOLD);
  });
  writeEffect('state-sleep', 'default', 24, 24, 4, (c, ox, f) => {
    drawBitmapText(c, 'Z', ox + 12, 14 - f * 2, 2, [164, 214, 255, 255], INK);
  });
  writeEffect('state-stun', 'default', 36, 20, 4, (c, ox, f) => {
    const x1 = ox + 10 + f * 4;
    const x2 = ox + 26 - f * 4;
    c.fillDiamond(x1, 10, 4, 4, GOLD);
    c.fillDiamond(x2, 10, 4, 4, WHITE);
  });

  const digitStyles: readonly [string, Rgba][] = [
    ['damage-enemy-0', WHITE],
    ['damage-enemyCritical-0', [255, 208, 72, 255]],
    ['damage-party-0', [248, 92, 92, 255]],
    ['damage-partyCritical-0', [255, 64, 128, 255]],
  ];
  for (const [style, color] of digitStyles) {
    for (let d = 0; d < 10; d++) {
      writeEffect(style, String(d), 24, 32, 6, (c, ox, f) => {
        drawBitmapText(c, String(d), ox + 12, 22 - f * 2, 2, color, INK);
      });
    }
  }
  writeEffect('damage-miss-0', '10', 44, 24, 6, (c, ox, f) => {
    drawBitmapText(c, 'MISS', ox + 22, 16 - f, 1, [202, 220, 236, 255], INK);
  });
}

function generateAudioFiles(root: string): void {
  const writeWav = (rel: string, duration: number, fn: (t: number, p: number) => number): void => {
    writeFileEnsure(path.join(root, 'public', rel), synthWav(duration, fn));
  };
  const makeBgm = (rel: string, notes: readonly number[]): void => {
    writeWav(rel, 2.0, (t, p) => {
      const idx = Math.floor(t / 0.5) % notes.length;
      const local = (t % 0.5) / 0.5;
      const env = Math.sin(Math.min(1, local * 4) * (Math.PI / 2)) * (1 - local * 0.65);
      const fade = Math.min(1, p * 20, (1 - p) * 20);
      return Math.sin(2 * Math.PI * notes[idx]! * t) * 0.14 * env * fade;
    });
  };
  makeBgm('assets/audio/bgm/bgm-title.wav', [261.63, 329.63, 392.0, 329.63]);
  makeBgm('assets/audio/bgm/bgm-town.wav', [293.66, 349.23, 440.0, 392.0]);
  makeBgm('assets/audio/bgm/bgm-field.wav', [220.0, 261.63, 329.63, 293.66]);

  const tones: readonly [string, number, number, number][] = [
    ['se-ui-open', 0.08, 520, 680],
    ['se-ui-move', 0.05, 420, 480],
    ['se-ui-select', 0.09, 620, 840],
    ['se-quest-start', 0.25, 440, 660],
    ['se-quest-complete', 0.3, 520, 880],
    ['se-heal', 0.22, 480, 740],
    ['se-loot', 0.14, 680, 960],
    ['se-item-move', 0.06, 360, 420],
    ['se-chest-open', 0.24, 340, 680],
    ['se-enchant', 0.22, 540, 920],
    ['se-craft', 0.22, 420, 760],
    ['se-level-up', 0.32, 440, 980],
    ['se-sword-hit', 0.1, 280, 140],
    ['se-sword-crit', 0.14, 420, 160],
    ['se-staff-hit', 0.12, 560, 340],
    ['se-staff-crit', 0.16, 720, 420],
    ['se-miss', 0.08, 320, 220],
    ['se-block', 0.1, 240, 180],
    ['se-dot', 0.09, 260, 200],
    ['se-slime-attack', 0.11, 240, 160],
    ['se-slime-hit', 0.09, 300, 190],
    ['se-slime-die', 0.18, 280, 110],
    ['se-skill-slash', 0.18, 380, 180],
    ['se-skill-guard', 0.2, 320, 520],
    ['se-skill-bolt', 0.18, 660, 380],
    ['se-skill-mend', 0.24, 520, 780],
  ];
  for (const [id, dur, f0, f1] of tones) {
    writeWav(`assets/audio/se/${id}.wav`, dur, (t, p) => {
      const freq = f0 + (f1 - f0) * p;
      const env = (1 - p) * Math.min(1, p * 25);
      return Math.sin(2 * Math.PI * freq * t) * 0.24 * env;
    });
  }
}

export async function generateWorldAssets(root: string): Promise<void> {
  generateWardrobeSheet(root);
  generateCharacterSpritesheets(root);
  await generateMapsAndProps(root);
  generateBattleEffects(root);
  generateAudioFiles(root);
}
