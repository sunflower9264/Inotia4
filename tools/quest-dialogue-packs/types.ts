export type PackDialogueLine =
  | {
      kind: 'npc';
      actor?: string;
      speaker?: string;
      portrait?: string | null;
      text: string;
    }
  | {
      kind: 'kiyan';
      text: string;
    }
  | {
      kind: 'narration';
      text: string;
    };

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
