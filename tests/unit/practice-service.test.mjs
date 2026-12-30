/** Lối "Chuyên đề" của môn chưa có khóa chuyên đề riêng: lấy câu từ khóa đề đang mở. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { codePath, entryView } from '../../public/assets/js/services/access-service.js';
import { newStep } from '../../public/assets/js/services/next-step.js';
import { readyTopics, withPractice } from '../../public/assets/js/services/practice-service.js';

const exam = (extra = {}) => ({ subject: 'hoa-hoc', kind: 'exam', style: 'exam', engine: 'standard', course: 'hoa-hoc-2026', units: 18, granted: 18, missing: 0, resume: null, state: 'open', ...extra });
const course = (state) => ({ ...exam({ state }), kind: 'topic', style: 'topic', course: 'hoa-chuyen-de', units: 5, granted: 5 });
const topicOf = (home) => home.filter((entry) => entry.kind === 'topic');
const viewOf = (extra, units = null) => entryView({ ...topicOf(withPractice([exam(extra)]))[0], units }, 'hoa-hoc');

test('khóa đề đang mở thì ô Chuyên đề mở trang luyện, ghi số chuyên đề đủ câu', () => {
  assert.deepEqual(viewOf({}, 11), { text: 'Luyện 11 chuyên đề', path: 'luyen-chuyen-de.html?khoa=hoa-hoc-2026' });
  assert.equal(viewOf({}).text, 'Luyện theo chuyên đề');
  assert.deepEqual(viewOf({}, 0), { text: 'Đang chuẩn bị', path: null });
  assert.equal(viewOf({ state: 'resume', resume: { id: 'x' } }, 11).text, 'Luyện 11 chuyên đề', 'đề làm dở không biến thành chuyên đề làm dở');
});

test('chưa có quyền cả khóa thì cần mã học', () => {
  assert.deepEqual(viewOf({ state: 'code', granted: 0 }), { text: 'Cần mã học', path: codePath });
  assert.equal(viewOf({ granted: 2 }).text, 'Cần mã học', 'chỉ được giao vài đề lẻ');
  assert.equal(viewOf({ state: 'resume', granted: 0 }).text, 'Cần mã học', 'đang làm dở đề miễn phí');
  const guest = viewOf({ state: 'guest', granted: 0 });
  assert.equal(guest.text, 'Cần mã học');
  assert.equal(new URLSearchParams(guest.path.split('?')[1]).get('ve'), 'luyen-chuyen-de.html?khoa=hoa-hoc-2026');
});

test('có khóa chuyên đề thật đang mở thì dùng khóa đó, còn nháp thì vẫn dùng trang luyện', () => {
  assert.deepEqual(topicOf(withPractice([exam(), course('open')])).map((entry) => entry.course), ['hoa-chuyen-de']);
  assert.deepEqual(topicOf(withPractice([exam(), course('preparing')])).map((entry) => entry.course), ['hoa-hoc-2026']);
  assert.deepEqual(topicOf(withPractice([exam({ state: 'preparing' })])), []);
  assert.deepEqual(topicOf(withPractice([exam({ engine: 'reading' })])), [], 'kho đề đọc có trang luyện riêng');
});

test('chỉ đếm chuyên đề gốc có từ 10 câu, cộng cả câu ở dạng bài bên trong', () => {
  const topics = [{ code: 'a', parent: null }, { code: 'a1', parent: 'a' }, { code: 'b', parent: null }, { code: 'c', parent: null }];
  assert.deepEqual(readyTopics({ topics, pool: [{ topic: 'a', count: 4 }, { topic: 'a1', count: 6 }, { topic: 'b', count: 9 }] }), ['a']);
});

test('gợi ý học tiếp không gọi trang luyện là học chuyên đề', () => {
  const step = newStep({ attempts: [], home: withPractice([exam({ state: 'resume' })]), offers: new Map(), names: new Map([['hoa-hoc', 'Hóa học']]) });
  assert.equal(step.title, 'Luyện chuyên đề môn Hóa học');
});
