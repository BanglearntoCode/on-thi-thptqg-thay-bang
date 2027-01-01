/** Thứ tự câu của bài thử, bài đầu vào và trang kết quả. Dữ liệu giả. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { freeExamsOf, inOrder, listTrialQuestions } from '../../public/assets/js/services/trial-service.js';

const question = (position) => ({ id: `C${position}`, position });
const part = (type, positions, passage = null) => ({ type, passage, questions: positions.map(question) });
const shown = (trial) => listTrialQuestions(inOrder(trial)).map(({ id, position }) => `${id}:${position}`);

test('máy chủ gộp câu theo phần: câu vẫn hiện tăng dần, giữ đúng dạng của từng câu', () => {
  const trial = { engine: 'reading', sections: [part('single_choice', [1, 6]), part('single_choice', [2]), part('single_choice', [4, 5]), part('single_choice', [3, 7, 8]), part('true_false', [9, 10]), part('short_answer', [11, 12])] };
  assert.deepEqual(shown(trial), Array.from({ length: 12 }, (_, index) => `C${index + 1}:${index + 1}`));
  assert.deepEqual(listTrialQuestions(inOrder(trial)).map(({ type }) => type), [...Array(8).fill('single_choice'), 'true_false', 'true_false', 'short_answer', 'short_answer']);
  assert.equal(trial.sections[0].questions[1].position, 6, 'không sửa dữ liệu gốc');
});

test('câu chung bài đọc đi cùng nhau, số hiện ra vẫn liền từ 1 và mã câu không đổi', () => {
  const trial = { engine: 'reading', sections: [part('cloze', [1, 4], { id: 'P1' }), part('single_choice', [2]), part('cloze', [3, 5], { id: 'P2' })] };
  assert.deepEqual(shown(trial), ['C1:1', 'C4:2', 'C2:3', 'C3:4', 'C5:5']);
  assert.deepEqual(inOrder(trial).sections.map(({ passage }) => passage?.id ?? null), ['P1', null, 'P2']);
});

test('ngân hàng chung xếp theo số câu; đề miễn phí lấy đủ từng định hướng', () => {
  assert.deepEqual(shown({ engine: 'standard', items: [3, 1, 2].map(question) }), ['C1:1', 'C2:2', 'C3:3']);
  assert.deepEqual(freeExamsOf({ free: { code: 'A' }, tracks: [{ code: 'x', free: { code: 'A' } }, { code: 'y', free: { code: 'B' } }, { code: 'z', free: null }] }).map(({ track, free }) => `${track}:${free.code}`), ['x:A', 'y:B']);
  assert.deepEqual(freeExamsOf({ free: { code: 'A' } }), [{ track: null, free: { code: 'A' } }]);
  assert.deepEqual(freeExamsOf(undefined), []);
});
