import assert from 'node:assert/strict';
import test from 'node:test';
import { figureNames, libraryLabels, releasedWarning } from '../../public/assets/js/services/library-service.js';

const problem = (code, count = 1, stage = 'technical', first = 'Q1') => ({ code, count, stage, first, message: code, blocking: true });
const item = (problems = [], more = {}) => ({ state: 'todo', questions: 22, figures: 3, has_math: true, is_generated: false, release_ok: problems.length === 0, problems, ...more });
const states = (value) => Object.fromEntries(libraryLabels(value).map((label) => [label.key, `${label.state} ${label.text}`]));

test('nhãn phân biệt đạt, không áp dụng, chưa kiểm tra, chờ duyệt và lỗi', () => {
  assert.deepEqual(states(item()), { format: 'ok đạt', answer: 'ok 22/22', solution: 'ok 22/22', latex: 'ok đạt', figure: 'ok 3 câu có hình', flag: 'ok không có', review: 'ok đã duyệt' });
  const labels = states(item([problem('no_answer', 2), problem('open_issue', 1, 'review'), problem('answer_not_approved', 20, 'release')], { has_math: false, figures: 0 }));
  assert.deepEqual(labels, { format: 'ok đạt', answer: 'bad 20/22', solution: 'ok 22/22', latex: 'none không áp dụng', figure: 'none không có hình', flag: 'bad 1 câu', review: 'wait 20 câu' });
  assert.equal(states(item([], { questions: 0 })).answer, 'unknown chưa kiểm tra');
  assert.equal(states(item([problem('not_text', 22)])).latex, 'unknown chưa kiểm tra', 'câu còn là ảnh thì chưa soát được công thức');
  assert.match(states(item([problem('missing_media')], { figures: 0 })).figure, /^bad/);
  assert.equal(libraryLabels(item([], { is_generated: true })).length, 1);
});

test('đề đang mở: lỗi nội dung khác với chưa duyệt xong', () => {
  assert.equal(releasedWarning(item([problem('no_answer')])), null);
  assert.equal(releasedWarning(item([], { state: 'released' })), null);
  assert.equal(releasedWarning(item([problem('answer_not_approved', 3, 'release')], { state: 'released' })).isBroken, false);
  assert.deepEqual(releasedWarning(item([problem('answer_not_approved', 3, 'release'), problem('no_answer', 1, 'technical', 'Q9')], { state: 'released' })), { isBroken: true, text: 'Đang mở cho học sinh nhưng có lỗi: no_answer.', first: 'Q9' });
});

test('hình có tên ngắn khi sửa, giữ nguyên kích thước và mô tả khi lưu', () => {
  const image = { kind: 'media', path: 'toan/a/b.webp', width: 10, height: 20, alt: 'x' };
  const names = figureNames([[{ kind: 'text', text: 'a' }, image], [image]]);
  assert.deepEqual(names.names, ['hinh1']);
  assert.deepEqual(names.fromEdit(names.toEdit([image])), [image]);
  assert.deepEqual(names.fromEdit([{ kind: 'formula', latex: 'x' }]), [{ kind: 'text', text: '$x$' }]);
  assert.throws(() => names.fromEdit([{ kind: 'media', media_id: 'hinh2' }]), /Không có hình tên hinh2/);
});
