import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ChallengeDraft, compare, inviteText, randomNickname } from '../../public/assets/js/services/challenge-service.js';

const memory = () => { const map = new Map(); return { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value), removeItem: (key) => map.delete(key) }; };

test('biệt danh ngẫu nhiên luôn hợp lệ với quy tắc của máy chủ', () => {
  for (let n = 0; n < 300; n += 1) assert.match(randomNickname(), /^[\p{L} ]+ [1-9]\d$/u);
  assert.ok(randomNickname(() => 0.999).length <= 20);
});

test('so điểm trước, bằng điểm thì ai nhanh hơn', () => {
  const table = (mine, theirs) => [{ is_creator: true, nickname: 'Cú Đêm', correct: theirs[0], seconds: theirs[1] }, { is_me: true, correct: mine[0], seconds: mine[1] }];
  assert.equal(compare(table([4, 200], [3, 60])).title, 'Bạn thắng Cú Đêm');
  assert.equal(compare(table([3, 90], [3, 60])).title, 'Cú Đêm đang dẫn trước');
  assert.equal(compare(table([3, 60], [3, 60])).title, 'Bạn và Cú Đêm hòa nhau');
  assert.equal(compare(table([3, 90], [3, 60])).me, 'đúng 3 câu trong 01:30');
  assert.equal(inviteText({ correct: 4, count: 5, subjectName: 'Môn A' }), 'Mình đúng 4/5 câu Môn A. Bạn thử xem!');
});

test('bài đang làm: tải lại giữ vé cũ, quá một ngày thì bắt đầu lượt mới, làm xong vẫn nhớ', () => {
  const storage = memory(); const now = Date.now();
  const first = new ChallengeDraft('ma', storage);
  assert.equal(first.saved(), null);
  first.open('ve-1', now); first.set('q1', 'A');
  const again = new ChallengeDraft('ma', storage);
  assert.equal(again.open('ve-2', now + 1000).ticket, 've-1');
  assert.deepEqual(again.data.answers, { q1: 'A' });
  storage.setItem(again.key, JSON.stringify({ ...again.data, startedAt: now - 24 * 3_600_000 }));
  assert.equal(new ChallengeDraft('ma', storage).open('ve-3', now).ticket, 've-3');
  const done = new ChallengeDraft('ma', storage); done.open('ve-4'); done.finish();
  assert.equal(new ChallengeDraft('ma', storage).saved().isDone, true);
});
