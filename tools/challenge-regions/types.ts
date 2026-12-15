export type ChallengeChapter = '第1-2章' | '第3-5章' | '第6-8章' | '第9章' | '记忆与内部';

export const CHALLENGE_CHAPTERS: readonly ChallengeChapter[] = [
  '第1-2章',
  '第3-5章',
  '第6-8章',
  '第9章',
  '记忆与内部',
];

export interface ChallengePoint {
  readonly x: number;
  readonly y: number;
}

export type ChallengeFacing = 'north' | 'south' | 'east' | 'west';

export interface ChallengeArrival {
  readonly spawn: ChallengePoint;
  readonly facing: ChallengeFacing;
}

export interface ChallengeTriggerRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface ChallengePreviewEntry {
  readonly id: string;
  readonly chapter: ChallengeChapter;
  readonly mapId: string;
  readonly mapName: string;
  readonly targetMapId: string;
  readonly targetMapName: string;
  readonly doorType: string;
  readonly link: string;
  readonly wall: '上' | '下' | '左' | '右';
  readonly trigger: ChallengeTriggerRect;
  readonly spawn: ChallengePoint;
  readonly arrival?: ChallengeArrival;
  readonly summary: string;
  readonly canopyChanged?: boolean;
}
