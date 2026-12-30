/** Điểm TSA ước tính: đúng bảng mẫu của thầy, không giảm khi đúng thêm câu, chỉ có ở lượt trọn bộ TSA. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { estimateReview, estimateRows, isStopped, programStats } from '../../public/assets/js/services/program-stats.js';
import { estimateTsa, showTsa, tsaRank } from '../../public/assets/js/services/tsa-score.js';

const of = (math, reading, science) => estimateTsa({ math, reading, science });

test('bảng mẫu', () => {
  for (const [counts, score] of [[[35, 14, 21], 67.65], [[40, 18, 34], 95.22], [[40, 18, 33], 94.15], [[20, 10, 20], 52.99], [[28, 14, 28], 66.81], [[35, 10, 25], 67.65], [[40, 10, 20], 71.81], [[1, 0, 0], 0], [[0, 0, 0], 0], [[40, 20, 40], 100],
    [[41, 10, 20], null], [[20, 21, 20], null], [[20, null, 20], null], [[20, undefined, 20], null], [[-1, 10, 20], null], [[1.5, 10, 20], null]]) assert.equal(of(...counts), score, counts.join(', '));
  assert.equal(showTsa(68.7), '68,70');
  assert.deepEqual([tsaRank(54.95), tsaRank(66.81), tsaRank(0), tsaRank(100)], [50, 91, 1, 99]);
});

test('ba bài thi thật năm 2026 lệch dưới 5 điểm', () => {
  for (const [counts, real] of [[[35, 14, 21], 66.47], [[40, 18, 34], 96.1], [[40, 18, 33], 98.98]]) assert.ok(Math.abs(of(...counts) - real) < 5, `${counts.join(', ')}: ${of(...counts)} so với ${real}`);
});

test('mọi tổ hợp: từ 0 đến 100, đúng thêm một câu ở bất kỳ phần nào không làm điểm giảm', () => {
  for (let m = 0; m <= 40; m += 1) for (let r = 0; r <= 20; r += 1) for (let s = 0; s <= 40; s += 1) {
    const score = of(m, r, s);
    assert.ok(score >= 0 && score <= 100);
    for (const more of [of(m + 1, r, s), of(m, r + 1, s), of(m, r, s + 1)]) assert.ok(more === null || more >= score, `${m}, ${r}, ${s}`);
  }
});

test('ước tính cho lượt trọn bộ TSA đủ số câu như đề thật; phần chưa làm tính 0 câu, không vào bảng so các lần', () => {
  const plan = [['tsa-toan', 40], ['tsa-doc-hieu', 20], ['tsa-khoa-hoc', 40]].map(([subject, questions], index) => ({ slot: index + 1, subject, questions }));
  const items = (total, correct) => Array.from({ length: total }, (_, index) => ({ position: index + 1, correct: index < correct, blank: false, seconds: null, skills: [], topic: null, level: null }));
  const part = (slot, correct) => ({ slot, attempt: `luot-${slot}`, subject: plan[slot - 1].subject, status: 'submitted', questions: plan[slot - 1].questions, items: items(plan[slot - 1].questions, correct) });
  const review = { program: 'tsa', kind: 'set', status: 'submitted', plan, parts: [part(1, 28), part(2, 14), part(3, 28)], history: [] };
  const score = (change) => { const value = { ...review, ...change }; return estimateReview(value, programStats(value)); };
  assert.equal(score({}), 66.81);
  assert.equal(score({ is_preview: true }), 66.81, 'lượt làm thử của quản trị vẫn có');
  const stopped = { status: 'abandoned', parts: review.parts.slice(0, 1) };
  assert.equal(score(stopped), of(28, 0, 0));
  assert.deepEqual([review, { ...review, ...stopped }].map((value) => isStopped(value, programStats(value))), [false, true]);
  assert.equal(score({ status: 'in_progress' }), null);
  assert.equal(score({ kind: 'part', plan: [plan[0]], parts: [part(1, 28)] }), null);
  assert.equal(score({ program: 'hsa' }), null);
  assert.equal(score({ parts: [{ ...part(1, 5), questions: 10, items: items(10, 5) }, part(2, 14), part(3, 28)] }), null, 'đề thiếu câu');

  const entry = (id, ...counts) => ({ id, title: id, parts: counts.map((correct, index) => ({ slot: index + 1, correct, questions: plan[index].questions })) });
  assert.deepEqual(estimateRows({ ...review, history: [entry('a', 20, 10, 20), entry('b', 20, 10), entry('c', 28, 14, 28)] }).map((row) => [row.id, row.score]), [['a', 52.99], ['c', 66.81]]);
  assert.deepEqual(estimateRows({ ...review, program: 'hsa', history: [entry('a', 20, 10, 20)] }), []);
});
