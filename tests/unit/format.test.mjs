import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answeredParts, describeAnswer, hasScale } from '../../public/assets/js/services/format.js';

const parts = ['1', '2', '10'].map((key) => ({ kind: 'blank', key })).concat({ kind: 'option', key: 'a' });

test('đếm số ô đã điền, ô chỉ có khoảng trắng không tính', () => {
  for (const type of ['fill_blank', 'drag_drop']) {
    assert.deepEqual(answeredParts({ type, parts, answer: { blanks: { 1: 'a', 2: '  ' } } }), { done: 1, total: 3 });
    assert.deepEqual(answeredParts({ type, parts, answer: {} }), { done: 0, total: 3 });
  }
  assert.deepEqual(answeredParts({ type: 'multiple_choice', parts, answer: { options: [] } }), { done: 0, total: 1 });
  assert.deepEqual(answeredParts({ type: 'multiple_choice', parts, answer: { options: ['A'] } }), { done: 1, total: 1 });
});

test('viết câu trả lời và đáp án của các dạng mới thành chữ', () => {
  assert.equal(describeAnswer('multiple_choice', { options: ['C', 'A'] }), 'A, C');
  assert.equal(describeAnswer('drag_drop', { blanks: { 10: 'b', 2: 'a' } }), '(2) a; (10) b');
  assert.equal(describeAnswer('fill_blank', { blanks: { 1: ['6,6', '33/5'], 2: ['100'] } }), '(1) 6,6 hoặc 33/5; (2) 100');
  assert.equal(describeAnswer('fill_blank', {}), 'Bỏ trống');
});

test('chỉ câu đúng sai của đề tốt nghiệp có thang theo từng ý', () => {
  assert.equal(hasScale({ type: 'true_false_group', scoring: { points_per_question: 1, true_false_scale: [0.1, 0.25, 0.5, 1] } }), true);
  assert.equal(hasScale({ type: 'true_false_group', scoring: { points_per_question: 1, all_or_nothing: true } }), false);
  assert.equal(hasScale({ type: 'single_choice', scoring: { points_per_question: 1 } }), false);
});
