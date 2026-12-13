/** 声明式任务对白数据包共用类型。 */

export interface PackDialogueLine {
  kind: 'npc' | 'kiyan' | 'narration';
  actor?: string;
  speaker?: string;
  portrait?: string | null;
  text: string;
}

export type DialoguePackEntry =
  | {
      kind: 'insert-node-dialogue';
      questId: string;
      script: string;
      nodeId: string;
      position: 'start' | 'end' | 'before-quest-popup';
      lines: readonly PackDialogueLine[];
    }
  | {
      kind: 'create-offer-script';
      questId: string;
      lines: readonly PackDialogueLine[];
    }
  | {
      kind: 'create-complete-script';
      questId: string;
      lines: readonly PackDialogueLine[];
    };
