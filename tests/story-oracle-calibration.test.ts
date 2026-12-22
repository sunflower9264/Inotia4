import assert from 'node:assert/strict';
import test from 'node:test';
import { CALIBRATION_SEEDS, ORACLE_CODES } from './support/playthrough-oracle.ts';

test('断言规格骨架：13 个断言码与历史缺陷校准种子引用一致', () => {
  assert.deepEqual(
    ORACLE_CODES.map(entry => entry.code),
    ['I-01', 'I-02', 'I-03', 'I-04', 'I-05', 'I-06', 'I-07', 'I-08', 'I-09', 'I-10', 'I-11', 'I-12', 'I-13'],
  );
  const codes = new Set(ORACLE_CODES.map(entry => entry.code));
  for (const seed of CALIBRATION_SEEDS) {
    assert.ok(codes.has(seed.expectedCode), `校准种子 ${seed.id} 指向未登记的断言码 ${seed.expectedCode}`);
    assert.ok(seed.defect.length > 0, `校准种子 ${seed.id} 缺少缺陷说明`);
  }
});

// 阶段 2 才实现：在临时副本里逐个植入历史缺陷，断言目标断言码必须失败、干净副本必须通过，
// 并自检“临时禁用该断言会让校准失败”。阶段 1 不写空转的通过用例来冒充校准完成。
test(
  '历史缺陷种子校准（阶段 2 待实现）',
  {
    skip:
      '阶段 2 交付 I-01 至 I-13 独立检查器与临时副本缺陷注入后启用；种子清单见 playthrough-oracle.ts 的 CALIBRATION_SEEDS',
  },
  () => {
    assert.fail('阶段 2 尚未实现断言校准');
  },
);