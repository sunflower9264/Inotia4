import type { ChallengePreviewEntry } from './types.ts';

export const ACT1_2_ENTRIES: readonly ChallengePreviewEntry[] = [
  {
    id: 'L02A',
    chapter: '第1-2章',
    mapId: 'sanctus-church',
    mapName: '贝勒塞教团的教会',
    targetMapId: 'berkel-church-hall-b0cfa8b1',
    targetMapName: '贝勒塞教团走廊',
    doorType: '教堂内部木门',
    link: '贝勒塞教团的教会 ↔ 贝勒塞教团走廊（L02）',
    wall: '上',
    trigger: { x: 272, y: 128, width: 32, height: 32 },
    spawn: { x: 264, y: 168 },
    summary: '在圣坛左侧石柱与挂旗之间的空白墙面复用同画风教堂木门框与暗色走廊石阶，完全避开长椅。',
  },
  {
    id: 'L04B',
    chapter: '第1-2章',
    mapId: 'hakan-desert-1-f08340a0',
    mapName: '哈肯沙漠1',
    targetMapId: 'old-sanctuary-54cffd62',
    targetMapName: '神殿旧址',
    doorType: '砂岩岩洞',
    link: '神殿旧址 ↔ 哈肯沙漠1（L04）',
    wall: '上',
    trigger: { x: 160, y: 64, width: 48, height: 32 },
    spawn: { x: 184, y: 112 },
    summary: '在北侧砂岩崖壁棕榈与仙人掌之间的空段复用哈肯沙漠4同画风砂岩洞口，平接沙地，与东侧原出口相隔整张地图。',
  },
];
