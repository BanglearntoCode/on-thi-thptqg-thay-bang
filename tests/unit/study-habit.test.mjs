import assert from 'node:assert/strict';
import { test } from 'node:test';
import { badgesOf, cheerText, levelOf, monthGrid, ruleLines, shiftMonth, tonightText, weekLabel } from '../../public/assets/js/services/study-habit.js';
import { isStudying } from '../../public/assets/js/services/study-clock.js';

const rule = { start: '19:00', end: '21:00', minutes: 60, gap: 5, misses: 1 };

test('mức màu đúng ở các mốc 0, 15, 30, 60 phút', () => {
  assert.deepEqual([0, 1, 14, 15, 29, 30, 59, 60, 300].map(levelOf), [0, 1, 1, 2, 2, 3, 3, 4, 4]);
});
test('ô của tháng: tuần bắt đầu thứ Hai, tháng Hai năm nhuận, đổi tháng qua năm', () => {
  assert.deepEqual([monthGrid('2027-01').lead, monthGrid('2027-01').days.length], [4, 31]); // 01/01/2027 là thứ Sáu
  assert.equal(monthGrid('2028-02').days.at(-1), '2028-02-29');
  assert.deepEqual([shiftMonth('2027-01', -1), shiftMonth('2026-12', 1), shiftMonth('2027-01', -11)], ['2026-12', '2027-01', '2026-02']);
  assert.equal(weekLabel('2026-12-28'), '28/12 đến 03/01');
});
test('câu chữ tối nay lấy số từ quy tắc của máy chủ, không thúc học khi hết giờ', () => {
  assert.equal(tonightText({ state: 'before', minutes: 0 }, rule), 'Streak tối nay tính từ 19:00.');
  assert.match(tonightText({ state: 'open', minutes: 35 }, rule), /thêm 25 phút/);
  assert.match(tonightText({ state: 'late', minutes: 0 }, rule), /vẫn được ghi vào lịch/);
  assert.doesNotMatch(tonightText({ state: 'closed', minutes: 0 }, rule), /Học/);
  assert.equal(ruleLines(rule).length, 4);
  assert.equal(cheerText({ count: 3, rule }).title, 'Chúc mừng, bạn đạt 3 streak!');
});
test('huy hiệu tính theo chuỗi dài nhất', () => {
  assert.deepEqual(badgesOf(0), { won: [], next: 3 });
  assert.deepEqual(badgesOf(14), { won: [3, 7, 14], next: 30 });
  assert.equal(badgesOf(100).next, null);
});
test('nhịp học chỉ gửi khi tab đang hiện và chưa nghỉ quá giới hạn', () => {
  assert.equal(isStudying({ isVisible: true, idleFor: 299_000, idleLimit: 300_000 }), true);
  assert.equal(isStudying({ isVisible: true, idleFor: 301_000, idleLimit: 300_000 }), false);
  assert.equal(isStudying({ isVisible: false, idleFor: 0, idleLimit: 300_000 }), false);
});
