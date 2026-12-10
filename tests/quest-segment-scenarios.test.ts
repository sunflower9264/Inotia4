import test from 'node:test';
import { QUEST_REDESIGN_V3 } from '../src/domain/quest-redesign-v3.ts';
import { createQuestSegment } from './support/quest-segment.ts';

for (const entry of QUEST_REDESIGN_V3) {
  test(`段场景 ${entry.quest}（${entry.method}）：只跑这一段自己的目标与交付，前置不在范围内`, async () => {
    const segment = createQuestSegment(entry.quest);
    try {
      await segment.complete();
      segment.assertCompleted();
    } finally {
      segment.h.director.dispose();
    }
  });
}
