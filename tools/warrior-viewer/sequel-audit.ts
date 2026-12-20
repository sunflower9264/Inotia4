import { findUnexpectedMarkup } from '../../src/domain/text-markup.ts';
import { plainText } from './quest-format.ts';
import type { SequelScriptBlock } from './sequel/types.ts';
import {
  SCENE_PHASE_LABELS,
  collectEntityTexts,
  visitBlocks,
  type SequelTextEntry,
  type SequelWorkbench,
} from './sequel-model.ts';

export const FORBIDDEN_INTERNAL_ID_PATTERN =
  /(?:quest|event|npc|enemy|native-group|barricade|bandit-door|well)-|story:|offer:|complete:|next:/;

export const FORBIDDEN_DISPLAY_PATTERN =
  /(?:quest|event|npc|enemy|native-group|barricade|bandit-door|well)-|story:|offer:|complete:|next:|\$[A-Z]|&[NPC]/;

export const DIALOGUE_FORBIDDEN_WORDS: readonly string[] = [
  '顺路',
  '清完',
  '清干净',
  '清开',
  '清掉',
  '折返',
  '交差',
  '酬劳收下',
  '报酬收下',
  '赏金收下',
  '两清',
  '这位兄弟',
  '好汉留步',
  '狠角色',
  '摇曳',
  '焦土气息',
  '草药气味',
  '荒草',
  '会呼吸的光',
  '机关咬合声',
];

export const SPOKEN_DIALOGUE_FORBIDDEN_WORDS: readonly string[] = [
  '——',
  '这儿',
  '那儿',
  '哪儿',
  '魔物',
  '铁罐头',
  '老狐狸',
  '骨头渣子',
  '脏水',
  '十不存一',
  '门儿都没有',
  '少废话',
  '别自作多情',
  '老东西',
  '老畜生',
  '拔掉',
  '直插',
  '切入',
];

export const KANE_FORBIDDEN_WORDS: readonly string[] = [
  '正好',
  '顺便',
  '刚好',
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
    if (entry.allowMarkup) {
      const unexpected = findUnexpectedMarkup(entry.text);
      if (unexpected.length > 0) {
        violations.push({
          kind: 'internal-id',
          source: entry.source,
          matched: unexpected[0]!,
          text: entry.text,
        });
        continue;
      }
      const idMatch = FORBIDDEN_INTERNAL_ID_PATTERN.exec(plainText(entry.text));
      if (idMatch) {
        violations.push({
          kind: 'internal-id',
          source: entry.source,
          matched: idMatch[0],
          text: entry.text,
        });
      }
      continue;
    }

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
    const visibleText = plainText(block.text);
    for (const word of DIALOGUE_FORBIDDEN_WORDS) {
      if (visibleText.includes(word)) {
        out.push({
          kind: 'style-dialogue',
          source: src,
          speaker,
          matched: word,
          text: block.text,
        });
      }
    }
    if (block.kind === 'dialogue') {
      for (const word of SPOKEN_DIALOGUE_FORBIDDEN_WORDS) {
        if (visibleText.includes(word)) {
          out.push({
            kind: 'style-dialogue',
            source: src,
            speaker: block.speaker,
            matched: word,
            text: block.text,
          });
        }
      }
      if (isKaneSpeaker(block.speaker)) {
        for (const word of KANE_FORBIDDEN_WORDS) {
          if (visibleText.includes(word)) {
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
