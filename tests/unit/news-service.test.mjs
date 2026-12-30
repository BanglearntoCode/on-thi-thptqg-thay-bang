import assert from 'node:assert/strict';
import { test } from 'node:test';
import { examCountdown, isSourceLink, newsAge, newsProblem, newsReminders, vietnamDay } from '../../public/assets/js/services/news-service.js';

test('đếm ngày tới kỳ thi theo giờ Việt Nam, ghi dự kiến khi lịch chưa chính thức, thi rồi thì thôi', () => {
  const day = { date: '2027-06-11', is_official: false };
  assert.equal(vietnamDay(Date.parse('2027-06-09T17:30:00Z')), '2027-06-10');
  assert.deepEqual(examCountdown(day, Date.parse('2027-06-09T17:30:00Z')), { days: 1, when: 'dự kiến 11/06/2027', text: 'Còn 1 ngày tới kỳ thi tốt nghiệp THPT, dự kiến 11/06/2027' });
  assert.match(examCountdown({ ...day, is_official: true }, Date.parse('2027-06-09T16:30:00Z')).text, /Còn 2 ngày .*, ngày 11/);
  assert.equal(examCountdown(day, Date.parse('2027-06-10T18:00:00Z')), null);
  assert.equal(examCountdown(null), null);
});

test('thời gian của tin: hôm nay, hôm qua, số ngày, quá 30 ngày ghi ngày tháng', () => {
  const ages = ['2026-12-30', '2026-12-29', '2026-12-28', '2026-11-30', '2026-11-29', '2026-12-31'].map((day) => newsAge(day, '2026-12-30'));
  assert.deepEqual(ages, ['Hôm nay', 'Hôm qua', '2 ngày trước', '30 ngày trước', '29/11/2026', '31/12/2026']);
});

test('chỉ nhận liên kết https', () => {
  assert.ok(isSourceLink('https://moet.gov.vn/tin?id=1'));
  for (const bad of ['javascript:alert(1)', 'http://moet.gov.vn', 'moet.gov.vn', '', 'https://a.vn/"><b>']) assert.equal(isSourceLink(bad), false, bad);
});

test('nhắc khi 7 ngày chưa có tin mới và khi tin ghim quá 30 ngày chưa kiểm tra', () => {
  const pin = (checked) => ({ title: 'Lịch thi', pinned: true, checked_on: checked });
  assert.deepEqual(newsReminders({ today: '2027-02-10', last_posted: '2027-02-04T10:00:00Z', items: [pin('2027-01-11')] }), []);
  assert.equal(newsReminders({ today: '2027-02-10', last_posted: '2027-02-03T10:00:00Z', items: [pin('2027-01-10')] }).length, 2);
  assert.deepEqual(newsReminders({ today: '2027-02-10', last_posted: null, items: [] }), []);
});

test('bản tin thiếu ô thì nói rõ ô nào', () => {
  const news = { title: 'Tiêu đề tin', summary: 'Tóm tắt đủ dài để lưu được nhé.', impact: 'Chưa cần làm gì.', source_name: 'Bộ', source_url: 'https://moet.gov.vn', published_on: '2027-01-01', checked_on: '2027-01-02' };
  assert.equal(newsProblem(news, '2027-01-02'), null);
  assert.match(newsProblem({ ...news, checked_on: '2027-01-03' }, '2027-01-02'), /tương lai/);
  assert.match(newsProblem({ ...news, source_url: 'javascript:alert(1)' }, '2027-01-02'), /https/);
});
