import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildTodo, coursesBySubject } from '../../public/assets/js/services/admin-todo.js';

const SUBJECTS = [{ code: 'a', name: 'Môn A' }, { code: 'b', name: 'Môn B' }, { code: 'c', name: 'Môn C' }];
const course = (subject, status, exams, open) => ({ subject_code: subject, status, exams, open_exams: open });
const klass = (name, access, waiting = 0, status = 'active') => ({ id: name, name, status, waiting, access });

test('gộp khóa theo môn: bỏ môn chưa có khóa, không tính khóa đã lưu trữ', () => {
  const groups = coursesBySubject([course('a', 'archived', 9, 9), course('a', 'active', 5, 2), course('a', 'draft', 3, 0), course('b', 'active', 4, 4)], SUBJECTS);
  assert.deepEqual(groups.map(({ subject, used, open, units, openUnits }) => [subject.code, used, open, units, openUnits]), [['a', 2, 1, 8, 2], ['b', 1, 1, 4, 4]]);
  assert.equal(groups[0].courses.at(-1).status, 'archived');
});

test('việc cần xử lý: đếm đúng, dẫn tới đúng môn và lớp; quyền hết hạn coi như chưa có', () => {
  const now = new Date('2026-12-29T00:00:00Z');
  const groups = coursesBySubject([course('a', 'active', 5, 4), course('b', 'active', 9, 2)], SUBJECTS);
  const classes = [klass('12A', [{ expires_at: null }]), klass('12B', [{ expires_at: '2026-12-01T00:00:00Z' }], 2), klass('Cũ', [], 5, 'archived')];
  const attention = { expiring: [{ class: '12A', title: 'Môn A' }], withdrawn: [{ code: 'X-Q1' }] };
  const usage = { rows: [{ isHigh: true }, { isHigh: false }] };
  const all = buildTodo({ reports: { counts: { open: 3, late: 2 } }, groups, classes, attention, news: ['Tin một', 'Tin hai'], usage }, now);
  const [late, reports, units, access, waiting, ...rest] = all;
  assert.deepEqual([late.count, late.key, late.reports], [2, 'bao-loi', 'late'], 'gấp nhất đứng đầu');
  assert.deepEqual(rest.map((item) => [item.key, item.count]), [['lop', 1], ['kho-cong-khai', 1], ['tin', 2], ['tong-quan', 1]]);
  assert.equal(reports.count, 3);
  assert.deepEqual([units.count, units.subject], [8, 'b']);
  assert.deepEqual([access.count, access.classId, access.part], [1, '12B', 'quyen']);
  assert.deepEqual([waiting.count, waiting.classId, waiting.part], [2, '12B', 'hoc-sinh']);
});

test('phần chưa tải được ghi null, không ghi 0; việc đã hết thì không hiện', () => {
  assert.ok(buildTodo({ reports: null, groups: null, classes: null }).every((item) => item.count === null));
  assert.deepEqual(buildTodo({ reports: { counts: { open: 0, late: 0 } }, groups: [], classes: [], attention: { expiring: [], withdrawn: [] }, news: [], usage: { rows: [] } }), []);
});
