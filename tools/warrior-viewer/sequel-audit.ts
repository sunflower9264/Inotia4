import type { SequelScriptBlock } from './sequel/types.ts';
import {
  SCENE_PHASE_LABELS,
  collectEntityTexts,
  visitBlocks,
  type SequelTextEntry,
  type SequelWorkbench,
} from './sequel-model.ts';

export const FORBIDDEN_DISPLAY_PATTERN =
  /(?:quest|event|npc|enemy|native-group|barricade|bandit-door|well)-|story:|offer:|complete:|next:|\$[A-Z]|&[NPC]/;

export const DIALOGUE_FORBIDDEN_WORDS: readonly string[] = [
  '顺路',
  '正好',
  '顺便',
  '刚好',
  '清完',
  '清干净',
  '清开',
  '清掉',
  '折返',
  '交差',
  '酬劳收下',
  '报酬收下',
  '赏金收下',
  '这位兄弟',
  '好汉留步',
  '狠角色',
];

export const KANE_FORBIDDEN_WORDS: readonly string[] = [
  '我的刀',
  '拔剑',
  '刀锋',
  '短刃',
  '麻烦您',
  '打扰了',
  '请问',
  '劳烦',
];

export interface SequelAuditViolation {
  readonly kind: 'style-dialogue' | 'style-kane' | 'internal-id';
  readonly source: string;
  readonly speaker?: string;
  readonly matched: string;
  readonly text: string;
}

export function collectAllSequelDisplayTexts(workbench: SequelWorkbench): readonly SequelTextEntry[] {
  const out: SequelTextEntry[] = [];
  collectEntityTexts({ kind: 'overview', input: workbench.input }, out);
  for (const summary of workbench.hooks) {
    collectEntityTexts({ kind: 'hook', hook: summary.hook }, out);
  }
  for (const summary of workbench.quests) {
    collectEntityTexts({ kind: 'quest', quest: summary.quest }, out);
  }
  for (const summary of workbench.endings) {
    collectEntityTexts({ kind: 'ending', ending: summary.ending }, out);
  }
  return out;
}

export function findInternalIdLeaks(workbench: SequelWorkbench): readonly SequelAuditViolation[] {
  const violations: SequelAuditViolation[] = [];
  for (const entry of collectAllSequelDisplayTexts(workbench)) {
    const match = FORBIDDEN_DISPLAY_PATTERN.exec(entry.text);
    if (match) {
      violations.push({
        kind: 'internal-id',
        source: entry.source,
        matched: match[0],
        text: entry.text,
      });
    }
  }
  return violations;
}

function isKaneSpeaker(speaker: string): boolean {
  const trimmed = speaker.trim();
  return trimmed === '凯恩' || trimmed.startsWith('凯恩（') || trimmed.startsWith('凯恩(');
}

function auditScriptBlocks(
  blocks: readonly SequelScriptBlock[],
  source: string,
  out: SequelAuditViolation[],
): void {
  visitBlocks(blocks, source, (block, src) => {
    if (block.kind !== 'dialogue' && block.kind !== 'narration' && block.kind !== 'screen') return;
    const speaker = block.kind === 'dialogue'
      ? block.speaker
      : block.kind === 'narration'
        ? '系统旁白'
        : '黑幕旁白';
    for (const word of DIALOGUE_FORBIDDEN_WORDS) {
      if (block.text.includes(word)) {
        out.push({
          kind: 'style-dialogue',
          source: src,
          speaker,
          matched: word,
          text: block.text,
        });
      }
    }
    if (block.kind === 'dialogue' && isKaneSpeaker(block.speaker)) {
      for (const word of KANE_FORBIDDEN_WORDS) {
        if (block.text.includes(word)) {
          out.push({
            kind: 'style-kane',
            source: src,
            speaker: block.speaker,
            matched: word,
            text: block.text,
          });
        }
      }
    }
  });
}

export function findStyleGuideViolations(workbench: SequelWorkbench): readonly SequelAuditViolation[] {
  const violations: SequelAuditViolation[] = [];

  for (const summary of workbench.hooks) {
    const src = `前期插桩 #${summary.hook.originalOrder}「${summary.hook.originalTitle}」`;
    auditScriptBlocks(summary.hook.blocks, src, violations);
  }

  for (const summary of workbench.quests) {
    const owner = `续篇 S${summary.order}「${summary.quest.title}」`;
    for (const scene of summary.quest.scenes) {
      const src = `${owner} · ${SCENE_PHASE_LABELS[scene.phase]}「${scene.title}」`;
      auditScriptBlocks(scene.blocks, src, violations);
    }
  }

  for (const summary of workbench.endings) {
    const owner = `结局 ${summary.order}「${summary.ending.title}」`;
    for (const scene of summary.ending.scenes) {
      const src = `${owner} · ${SCENE_PHASE_LABELS[scene.phase]}「${scene.title}」`;
      auditScriptBlocks(scene.blocks, src, violations);
    }
  }

  return violations;
}
