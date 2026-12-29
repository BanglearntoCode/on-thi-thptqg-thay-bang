import assert from 'node:assert/strict';
import { test } from 'node:test';
import { metricRows, suspectReasons } from '../../public/assets/js/services/metrics-service.js';

const data = (n) => ({ entry: [{ step: 1, start: n, submit: Math.round(n * 0.65) }, { step: 2, start: 5, submit: 5 }], returning: { people: n, back: 8 }, missions: { done: 50, people: n }, challenge: { total: 12, month: 3 }, packages: 4 });

test('đủ 20 người mới hiện phần trăm, dưới mức đó chỉ hiện số đếm', () => {
  assert.deepEqual(metricRows(data(20)).map((row) => row.value), ['65%', null, '40%', '2,5 mỗi em', '12', '4']);
  assert.deepEqual(metricRows(data(19)).map((row) => row.value), [null, null, null, null, '12', '4']);
  assert.match(metricRows(data(19))[0].detail, /12 lượt nộp trên 19 lượt bắt đầu/);
  assert.deepEqual(metricRows(data(20)).map((row) => row.goal), ['60%', null, '30%', '3 mỗi em', null, null]);
});

test('lý do câu cần soát trước', () => {
  const item = { reports: 0, rival: null, is_hard: false, differs: false, answers: 40, wrong: 30, difficulty: null };
  assert.deepEqual(suspectReasons({ ...item, reports: 2 }), ['2 học sinh báo lỗi']);
  assert.deepEqual(suspectReasons({ ...item, rival: 'C', picked: 7, strong: 10, strong_right: 2, is_hard: true, difficulty: 'Nhận biết', differs: true }),
    ['7/10 em khá nhất chọn C, 2 em chọn theo đáp án', 'sai 75% dù ở mức Nhận biết', 'đáp án khác nguồn hoặc còn ghi chú']);
});
