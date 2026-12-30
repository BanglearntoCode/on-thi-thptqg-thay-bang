import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EXAM_MILESTONES } from '../../public/assets/js/config/exam-milestones.js';
import { upcomingMilestones } from '../../public/assets/js/services/milestone-service.js';
import { isSourceLink } from '../../public/assets/js/services/news-service.js';

const EXAM = { date: '2027-06-11', end: '2027-06-12', is_official: false, source: 'https://vi-du.vn/' };
const at = (time, day = EXAM) => upcomingMilestones(day, Date.parse(time)).map(({ name, when }) => [name, when]);

test('mỗi mốc có ngày hợp lệ và nguồn https', () => {
  for (const item of EXAM_MILESTONES) {
    assert.ok(item.start <= item.end && !Number.isNaN(Date.parse(item.start)), item.name);
    assert.ok(isSourceLink(item.source), item.name);
  }
});

test('mỗi kỳ thi chỉ hiện đợt kế tiếp, ngày thi tốt nghiệp luôn cuối, tính theo giờ Việt Nam', () => {
  assert.deepEqual(at('2026-12-30T03:00:00Z').map(([name]) => name), ['Đăng ký thi TSA đợt 2', 'Thi HSA đợt 1', 'Thi TSA đợt 2', 'Thi tốt nghiệp THPT']);
  assert.deepEqual(at('2027-03-13T17:30:00Z')[0], ['Thi HSA đợt 1', 'Đang diễn ra']);
  assert.deepEqual(at('2027-03-14T17:30:00Z')[0], ['Thi TSA đợt 2', 'Còn 5 ngày']);
  assert.deepEqual(at('2027-06-12T16:59:00Z'), [['Thi tốt nghiệp THPT', 'Đang diễn ra']]);
  assert.deepEqual(at('2027-06-12T17:00:00Z'), []);
  assert.equal(at('2026-12-30T03:00:00Z', null).length, 3, 'chưa đọc được ngày thi thì vẫn hiện các mốc khác');
});
