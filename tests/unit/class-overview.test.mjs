import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classNumbers, dueSoon, needAttention, scoreBand, scoreTable, weakSkills } from '../../public/assets/js/services/class-overview.js';

const now = new Date('2026-12-29T00:00:00Z');
const skill = (title, points, answered = 12) => ({ title, points, max_points: 10, answered });
const task = (id, due, states, extra = {}) => ({ title: id, resource_id: id, status: 'published', opens_at: '2026-12-01T00:00:00Z', due_at: due, students: states.map(([student, state]) => ({ id: student, state })), ...extra });
const board = { students: [{ id: '1', name: 'An' }, { id: '2', name: 'Bình' }, { id: '3', name: 'Chi' }], resources: ['x', 'y', 'z'].map((id) => ({ resource_id: id, title: id })),
  cells: [{ student: '1', resource: 'x', graded: 1, best: 8 }, { student: '2', resource: 'x', graded: 0, pending: 0 }] };

test('dạng yếu: đủ 10 lần trả lời, dưới 70%, tối đa ba dạng, thấp nhất trước', () => {
  assert.deepEqual(weakSkills([skill('a', 6), skill('b', 1, 9), skill('c', 7), skill('d', 2), skill('e', 3), skill('f', 4)]).map((item) => item.title), ['d', 'e', 'f']);
});

test('bài sắp hết hạn: đang mở, trong ba ngày, còn em chưa nộp', () => {
  const tasks = [task('mai', '2026-12-30T00:00:00Z', [['1', 'todo']]), task('xong', '2026-12-30T00:00:00Z', [['1', 'graded']]), task('xa', '2027-01-09T00:00:00Z', [['1', 'todo']]), task('qua', '2026-12-28T00:00:00Z', [['1', 'overdue']]),
    task('ngung', '2026-12-30T00:00:00Z', [['1', 'todo']], { status: 'archived' }), task('chua mo', '2026-12-31T00:00:00Z', [['1', 'todo']], { opens_at: '2026-12-30T00:00:00Z' })];
  assert.deepEqual(dueSoon(tasks, now).map((item) => item.title), ['mai']);
  assert.equal(classNumbers(board, null, now).soon, null, 'chưa tải được thì không ghi 0');
});

test('cần quan tâm: ghi đủ lý do, quá hạn đứng trước, em không có vấn đề thì không nêu', () => {
  const tasks = [task('Đề quá hạn', '2026-12-28T00:00:00Z', [['1', 'graded'], ['2', 'overdue'], ['3', 'todo']])];
  const stats = [{ id: '1', stats: { skills: [skill('Tốt', 9)] } }, { id: '2', stats: { skills: [skill('Hàm số', 3)] } }, { id: '3', stats: { skills: [] } }];
  const { students, noData } = needAttention({ board, stats, tasks }, now);
  assert.deepEqual(students.map(({ student, reasons }) => [student.name, reasons.map((reason) => reason.kind)]), [['Bình', ['late', 'weak']], ['Chi', ['idle']]]);
  assert.match(students[0].reasons[1].text, /Hàm số \(30% điểm, 12 lần trả lời\)/);
  assert.equal(noData, 1);
  assert.deepEqual([classNumbers(board, tasks, now).students, classNumbers(board, tasks, now).worked, classNumbers(board, tasks, now).idle], [3, 2, 1]);
});

test('cần quan tâm: lâu chưa học thay cho chưa làm bài, thêm điểm giảm', () => {
  const focus = { idle: [{ student: '2', days: 12 }, { student: '3', days: null }], falling: [{ student: '1', scores: [8, 7.25, 6] }], mistakes: [] };
  const { students } = needAttention({ board, stats: [], tasks: [], focus }, now);
  assert.deepEqual(Object.fromEntries(students.map(({ student, reasons }) => [student.name, reasons.map((reason) => reason.text)])),
    { An: ['Ba đề gần nhất: 8, 7,25, 6 điểm.'], Bình: ['Đã 12 ngày chưa làm bài của môn này.'], Chi: ['Chưa làm bài nào của môn này.'] });
});

test('bảng điểm: chỉ mục đã làm hoặc đã giao, bật hiện hết thì đủ mục', () => {
  const tasks = [{ status: 'published', resource_id: 'y' }];
  const table = scoreTable(board, tasks);
  assert.deepEqual(table.resources.map((item) => item.resource_id), ['x', 'y']);
  assert.equal(table.hidden, 1);
  assert.deepEqual(table.rows.map((row) => row.cells[0].band), ['high', 'in_progress', 'todo']);
  assert.equal(scoreTable(board, tasks, true).resources.length, 3);
  assert.deepEqual([8, 7.99, 5, 4.99].map(scoreBand), ['high', 'middle', 'middle', 'low']);
});
