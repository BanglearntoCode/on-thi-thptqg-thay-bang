/** Phần cần xem lại và nút chính ở trang kết quả. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mainAction, weakParts } from '../../public/assets/js/services/result-review.js';

const item = (skill, points, max = 1, part = 'Phần I') => ({ skill, topic: skill, part, points, max_points: max, correct: points === max });
const BACK = { text: 'Về danh sách đề', path: 'de-thi.html' };

test('tối đa ba dạng, mất nhiều điểm nhất trước; câu chưa phân loại không vào gợi ý', () => {
  const list = weakParts([item('A', 0), item('A', 1), item('B', 0), item('B', 0), item('C', 0.25), item('D', 0.5), item('E', 1), item(null, 0, 9)]);
  assert.deepEqual(list.map((part) => [part.title, part.correct, part.total, part.lost]), [['B', 0, 2, 2], ['A', 1, 2, 1], ['C', 0, 1, 0.75]]);
});

test('cả bài chưa phân loại thì theo phần của đề; đúng hết thì không có phần nào', () => {
  assert.deepEqual(weakParts([item(null, 0), item(null, 1, 1, 'single_choice'), item(null, 0, 1, 'true_false')]).map((part) => part.title), ['Phần I', 'Đúng sai']);
  assert.deepEqual(weakParts([item('A', 1)]), []);
  assert.deepEqual(weakParts([]), []);
});

test('một nút chính theo thứ tự: sửa câu sai, bài tiếp theo, nhập mã học, lối về', () => {
  const next = { resource_id: 'standard:exam:VL26-02', title: 'Đề 02', kind: 'exam' };
  assert.equal(mainAction({ fix: 3, next }, 'vat-ly', BACK).text, 'Sửa 3 câu sai');
  assert.equal(mainAction({ fix: 0, next }, 'vat-ly', BACK).path, 'lam-bai.html?de=VL26-02');
  assert.match(mainAction({ fix: 0, next: { locked: true } }, 'vat-ly', BACK).path, /#ma-hoc$/);
  assert.equal(mainAction({ fix: 0, next: null }, 'vat-ly', BACK).path, BACK.path);
  assert.equal(mainAction({ fix: 0, next: { resource_id: 'standard:topic:x', title: 'X', kind: 'topic', module: null } }, 'vat-ly', BACK).path, BACK.path);
});
