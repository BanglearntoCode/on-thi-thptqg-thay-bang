import assert from 'node:assert/strict';
import { test } from 'node:test';
import { advicePath, attemptCounts, averageText, dayRange, percent } from '../../public/assets/js/services/stats-service.js';

test('mẫu số bằng 0 thì chưa có dữ liệu, không phải 0%', () => {
  assert.equal(percent(0, 0), 'Chưa có dữ liệu');
  assert.equal(percent('0.5', '2'), '25%');
  assert.equal(averageText({ average: null }), 'Chưa có dữ liệu');
  assert.equal(averageText({ average: 0 }), '0/10');
});

test('tách lượt đã tạo, đã nộp, đã chấm, chờ điểm', () => {
  assert.equal(attemptCounts({ created: 4, submitted: 3, graded: 2, pending: 1 }), '4 lượt đã tạo, 3 đã nộp, 2 đã chấm, 1 chờ điểm, 1 đang làm dở');
  assert.equal(attemptCounts({ created: 0, submitted: 0, graded: 0, pending: 0 }), 'Chưa có lượt nào');
});

test('khoảng ngày tính theo giờ Việt Nam', () => {
  const now = new Date('2026-12-28T18:00:00Z'); // 01:00 ngày 29 ở Việt Nam
  assert.deepEqual(dayRange('7', {}, now), { from: '2026-12-23', to: '2026-12-29' });
  assert.deepEqual(dayRange(''), { from: null, to: null });
  assert.deepEqual(dayRange('custom', { from: '2026-12-01', to: '' }), { from: '2026-12-01', to: null });
});

test('gợi ý ôn chỉ dẫn tới phần được phép học', () => {
  const item = (topic, skill, actions, course) => ({ topic, skill, course, access: { allowed_actions: actions, access_reason: 'no_access' } });
  assert.deepEqual(advicePath(item('reading:topic:GIA-CD01', 'gia_cd01', []), 'mon'), { path: null, text: 'Cần mã học' });
  assert.equal(advicePath(item('reading:topic:GIA-CD01', 'gia_cd01', ['study']), 'mon').path, 'on-chuyen-de.html?ma=GIA-CD01');
  assert.equal(advicePath(item('reading:topic:reference', 'reference', ['start']), 'mon').path, 'luyen-tap.html?mon=mon');
  assert.equal(advicePath(item('standard:topic:X', 'X.1', ['start'], 'khoa'), 'mon').path, 'luyen-chuyen-de.html?khoa=khoa&chuyen_de=X.1');
});
