/** Kiểm thử phần xử lý không cần trình duyệt: đọc bảng đáp án, tự lưu, gắn địa chỉ máy chủ. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAnswer, parseAnswerRows, parseTrueFalse } from '../../public/assets/js/services/answer-import.js';
import { AttemptSession } from '../../public/assets/js/services/attempt-session.js';
import { blocksToText, textToBlocks } from '../../public/assets/js/services/question-text.js';
import { safeReturnPath } from '../../public/assets/js/services/navigation.js';
import { applyBackend, readBackend } from '../../tools/site-config.mjs';

test('đọc bảng đáp án dán từ Excel', () => {
  assert.deepEqual(parseTrueFalse('Đ, S, S, Đ'), { a: true, b: false, c: false, d: true });
  assert.equal(parseTrueFalse('ĐSS'), null);
  const rows = parseAnswerRows('Mã câu\tĐáp án\nX-1\tb\tVì thế\nX-2\tđssđ\nX-3\t-4,41\n');
  assert.deepEqual(rows.map((row) => row.answer), ['B', { a: true, b: false, c: false, d: true }, '-4,41']);
  assert.equal(rows[0].explanation, 'Vì thế');
  assert.equal(rows[0].question_version, 1);
  assert.throws(() => buildAnswer('true_false_group', { statements: { a: true, b: null } }), /mọi ý/);
  assert.deepEqual(buildAnswer('short_answer', { text: ' 4,41 \n\n' }), { type: 'short_answer', accepted: ['4,41'] });
});

const storage = () => {
  const data = {};
  return Object.defineProperties(data, {
    getItem: { value: (key) => data[key] ?? null }, setItem: { value: (key, value) => { data[key] = value; } }, removeItem: { value: (key) => { delete data[key]; } },
  });
};
const attempt = () => ({ id: 'luot', expires_at: null, items: [{ id: 'a', answer: {}, revision: 0 }, { id: 'b', answer: {}, revision: 0 }] });

test('tự lưu: chọn nhanh nhiều lần thì gửi theo thứ tự, câu cuối là câu được giữ', async () => {
  const sent = [];
  const api = { saveResponse: async (_, id, answer, revision) => { sent.push([id, answer.option, revision]); return { status: 'saved', revision: revision + 1 }; } };
  const session = new AttemptSession(attempt(), { api, storage: storage() });
  session.answer(session.items[0], { option: 'A' });
  session.answer(session.items[0], { option: 'C' });
  await session.flush();
  assert.deepEqual(sent, [['a', 'A', 0], ['a', 'C', 1]]);
  assert.equal(session.state, 'saved');
});

test('tự lưu: mất mạng thì giữ trên máy, mở lại trang thì gửi tiếp', async () => {
  const disk = storage();
  const offline = new AttemptSession(attempt(), { api: { saveResponse: async () => { throw Object.assign(new Error('mất mạng'), { status: 0 }); } }, storage: disk });
  offline.answer(offline.items[1], { option: 'D' });
  assert.equal(await offline.flush(), false);
  assert.equal(offline.state, 'offline');
  const draft = { ...disk };
  offline.close(); // dừng hẹn giờ gửi lại
  Object.assign(disk, draft);
  const sent = [];
  const online = new AttemptSession(attempt(), { api: { saveResponse: async (_, id, answer) => { sent.push([id, answer.option]); return { status: 'saved', revision: 1 }; } }, storage: disk });
  assert.equal(online.items[1].answer.option, 'D');
  assert.equal(await online.flush(), true);
  assert.deepEqual(sent, [['b', 'D']]);
  assert.deepEqual(Object.keys(disk), []);
});

test('tự lưu: thiết bị khác đã đổi thì lấy câu trả lời mới của máy chủ', async () => {
  const session = new AttemptSession(attempt(), { api: { saveResponse: async () => ({ status: 'conflict', answer: { option: 'B' }, revision: 5 }) }, storage: storage() });
  session.answer(session.items[0], { option: 'A' });
  await session.flush();
  assert.deepEqual([session.items[0].answer.option, session.items[0].revision], ['B', 5]);
});

test('sau đăng nhập chỉ quay lại trang trong website', () => {
  const root = 'https://vi-du.vn/on-thi/';
  assert.equal(safeReturnPath('khoa-hoc.html?khoa=x', root), 'khoa-hoc.html?khoa=x');
  for (const bad of ['https://xau.vn/', '//xau.vn', 'javascript:alert(1)', '../khac.html']) assert.equal(safeReturnPath(bad, root), 'hoc-tap.html', bad);
});

test('gắn máy chủ: chặn sai project và khóa secret, gỡ ra thì về như cũ', () => {
  const env = { SUPABASE_URL: 'https://abc.supabase.co', SUPABASE_PROJECT_REF: 'abc', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x' };
  assert.equal(readBackend({}), null);
  assert.throws(() => readBackend({ ...env, SUPABASE_PROJECT_REF: 'khac' }), /không khớp/);
  assert.throws(() => readBackend({ ...env, SUPABASE_PUBLISHABLE_KEY: ['sb', 'secret', 'x'].join('_') }), /publishable/);
  const html = '<meta content="connect-src \'self\'; img-src \'self\' data:; base-uri \'none\'">';
  const backend = readBackend(env);
  const configured = applyBackend('a.html', html, backend);
  assert.equal(configured, '<meta content="connect-src \'self\' https://abc.supabase.co; img-src \'self\' data: https://abc.supabase.co; base-uri \'none\'">');
  assert.equal(applyBackend('a.html', configured, backend), configured);
  assert.equal(applyBackend('a.html', configured, null), html);
});

test('nội dung câu đổi sang chữ để sửa rồi đổi lại vẫn y nguyên, kể cả bảng', () => {
  const blocks = [{ kind: 'text', text: '|q1| = |q2|' }, { kind: 'table', header: ['Lần', '$|x|$ (m)'], rows: [['1', ''], ['2', '3,5']] }, { kind: 'media', media_id: 'A-1.F1' },
    { kind: 'table', header: null, rows: [['a', 'b']] }, { kind: 'formula', latex: 'x^2' }];
  assert.deepEqual(textToBlocks(blocksToText(blocks)), blocks);
});
