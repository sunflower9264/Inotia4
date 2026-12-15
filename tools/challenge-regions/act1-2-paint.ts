import { smoothstep, type PaintDefinition, type PatchContext } from './canvas.ts';

function paintSanctusChurchDoor(context: PatchContext): void {
  const donor = context.externalGround('berkel-church-monastery-1-16c1f7e2');
  context.ground.copyMasked(donor, 428, 22, 38, 67, 273, 69, {
    flipX: true,
    weight(x, y) {
      const topY = 19 - x * 0.5;
      const botY = 65 - x * 0.5;
      return x >= 1 && x <= 36 && y >= topY - 1 && y <= botY ? 1 : 0;
    },
  });
}

function paintHakanDesertCave(context: PatchContext): void {
  const donor = context.externalGround('hakan-desert-4-7c711a9e');
  context.ground.copyMasked(donor, 425, 34, 50, 60, 159, 12, {
    weight(x, y) {
      const ex = (x - 25) / 23;
      const ey = (y - 30) / 28;
      return 1 - smoothstep(0.72, 1, Math.hypot(ex, ey));
    },
  });
}

export const ACT1_2_PAINTS: Readonly<Record<string, PaintDefinition>> = {
  'sanctus-church': {
    externalMaps: ['berkel-church-monastery-1-16c1f7e2'],
    paint: paintSanctusChurchDoor,
  },
  'hakan-desert-1-f08340a0': {
    externalMaps: ['hakan-desert-4-7c711a9e'],
    paint: paintHakanDesertCave,
  },
};
