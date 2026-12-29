import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AREAS, viewOf } from '../../public/assets/js/config/areas.js';
import { needsEntry, splitSubjects, suggestChoice } from '../../public/assets/js/services/my-subjects.js';

const subjects = ['toan', 'b', 'c', 'd', 'e'].map((code) => ({ code }));
const codes = ({ mine, others }) => [mine, others].map((list) => list.map(({ code }) => code).join(' '));
const task = (subject, state = 'none') => ({ subject, mine: { state } });

test('môn của tôi: Toán, hai môn đã chọn, và môn đang được giao bài', () => {
  const choice = { subjects: ['d', 'b'] };
  assert.deepEqual(codes(splitSubjects(subjects, { choice })), ['toan b d', 'c e']);
  assert.deepEqual(codes(splitSubjects(subjects, { choice, tasks: [task('e'), task('c', 'graded')] })), ['toan b d e', 'c']);
  assert.deepEqual(codes(splitSubjects(subjects, { choice, attempts: [{ subject: 'c' }] })), ['toan b d', 'c e'], 'đã chọn thì bài cũ không thêm môn');
});

test('chưa chọn môn: môn đã học và môn được cấp quyền; chưa học gì hoặc là thầy cô thì thấy mọi môn', () => {
  assert.deepEqual(codes(splitSubjects(subjects, { choice: null, attempts: [{ subject: 'c' }], home: [{ subject: 'b', granted: 2 }, { subject: 'd', granted: 0 }] })), ['b c', 'toan d e']);
  assert.deepEqual(codes(splitSubjects(subjects, { choice: null })), ['toan b c d e', '']);
  assert.deepEqual(codes(splitSubjects(subjects, { choice: { subjects: ['b', 'c'] }, isStaff: true })), ['toan b c d e', '']);
});

test('gợi ý môn cho học sinh cũ và nhắc kiểm tra đầu vào môn mới thêm', () => {
  assert.deepEqual(suggestChoice([{ subject: 'c' }, { subject: 'toan' }, { subject: 'b' }, { subject: 'b' }, { subject: null }]).subjects, ['b', 'c']);
  assert.deepEqual(suggestChoice([]).subjects, ['', '']);
  const plan = ['toan', 'b', 'c'].map((subject) => ({ subject }));
  assert.deepEqual(needsEntry({ subjects: ['b', 'd'] }, plan, new Map()).map(({ subject }) => subject), ['c']);
  assert.deepEqual(needsEntry(null, plan, new Map([['b', {}]])).map(({ subject }) => subject), ['c']);
});

test('địa chỉ cũ của góc học tập và quản trị vẫn tới đúng mục', () => {
  for (const [hash, view] of [['', 'hom-nay'], ['ma-hoc', 'ca-nhan'], ['bai-da-lam', 'cham-hoc'], ['bai-duoc-giao', 'hom-nay'], ['mon-dang-hoc', 'mon-dang-hoc'], ['cau-sai', 'hom-nay'], ['la', 'hom-nay']]) assert.equal(viewOf('student', hash), view, hash);
  for (const [, list] of AREAS.admin.groups) for (const { key } of list) assert.equal(viewOf('admin', key), key);
});
