import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adviceStep, newStep, urgentStep } from '../../public/assets/js/services/next-step.js';

const names = new Map([['a', 'Môn A'], ['b', 'Môn B']]);
const task = (id, due, state = 'none', actions = ['start'], canStart = true) => ({ id, title: id, due_at: due, can_start: canStart, mine: { state }, access: { allowed_actions: actions } });
const open = { id: 'x', engine: 'reading', title: 'Đề 1', status: 'in_progress', started_at: '2026-12-29T00:00:00Z', subject: 'a' };

test('bài đang làm dở đứng trước bài được giao', () => {
  assert.equal(urgentStep({ attempts: [{ ...open, status: 'submitted' }, open], tasks: [task('t', '2026-12-30')] }).kind, 'resume');
});

test('bài được giao: gần hạn nhất, bỏ bài đã nộp, chưa tới giờ hoặc chưa có quyền', () => {
  const tasks = [task('xa', '2027-01-05'), task('gan', '2026-12-31'), task('nop', '2026-12-30', 'graded'), task('khoa', '2026-12-30', 'none', []), task('som', '2026-12-30', 'none', ['start'], false)];
  assert.equal(urgentStep({ attempts: [], tasks }).task.id, 'gan');
  assert.equal(urgentStep({ attempts: [], tasks: tasks.slice(2) }), null);
});

test('dạng cần ôn: ít điểm nhất trong các môn, bỏ dạng chưa vào được', () => {
  const item = (title, points, actions = ['start']) => ({ title, skill: 's', topic: `reading:topic:${title}`, points, max_points: 10, answered: 12, recent: 10, recent_wrong: 5, access: { allowed_actions: actions, access_reason: 'no_access' } });
  const step = adviceStep([['a', { advice: [item('A1', 5), item('A0', 1, [])] }], ['b', { advice: [item('B1', 3)] }], ['c', {}]], names);
  assert.equal(step.title, 'B1');
  assert.match(step.reason, /30%.*12 lần/);
  assert.equal(adviceStep([['a', { advice: [] }]], names), null);
});

test('đề mới: môn học gần nhất trước, không có thì đề miễn phí chưa làm', () => {
  const entry = (subject, state = 'open') => ({ subject, kind: 'exam', style: 'exam', engine: 'reading', state, units: 4, granted: 4 });
  const offers = new Map([['a', { free: { engine: 'reading', code: 'F', title: 'Đề F', questions: 40, minutes: 50, access: { consumed: 0, remaining: 15, limit: 15 } } }]]);
  assert.match(newStep({ attempts: [{ subject: 'b' }], home: [entry('a'), entry('b')], offers, names }).title, /Môn B/);
  assert.equal(newStep({ attempts: [], home: [entry('a', 'code')], offers, names }).kind, 'free');
  offers.get('a').free.access.consumed = 1;
  assert.equal(newStep({ attempts: [], home: [entry('a', 'code')], offers, names }), null);
});
