/** Nhận xét sau bài làm: 1.000 học sinh giả sinh lúc chạy (không lưu trong kho mã), hai kho câu, và việc không lặp câu chữ. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import * as source from '../../docs/ke-hoach-2027/du-lieu/cau-goc.mjs';
import * as rules from '../../public/assets/js/config/remark-rules.js';
import { chonKichBan, nhanXet } from '../../public/assets/js/services/remark-engine.js';
import { fromReview, fromTrial, getRemark, seenBefore } from '../../public/assets/js/services/remark-service.js';

const PUBLIC = fileURLToPath(new URL('../../public/assets/data/nhan-xet/', import.meta.url));
const made = mkdtempSync(join(tmpdir(), 'nhan-xet-'));
after(() => rmSync(made, { recursive: true, force: true }));
execFileSync(process.execPath, [fileURLToPath(new URL('../../docs/ke-hoach-2027/du-lieu/tao-du-lieu.mjs', import.meta.url)), made], { stdio: 'pipe' });
const levels = source.MUC.map(({ ma }) => ma);
const store = Object.assign({}, ...levels.map((code) => JSON.parse(readFileSync(join(PUBLIC, `${code}.json`), 'utf8'))));
const students = JSON.parse(readFileSync(join(made, 'hoc-sinh-gia.json'), 'utf8'));
const load = async (level) => JSON.parse(readFileSync(join(PUBLIC, `${level}.json`), 'utf8'));
const memory = () => { const data = new Map(); return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) }; };

test('tệp trên web và hằng số khớp bộ câu gốc', () => {
  for (const code of levels) assert.equal(readFileSync(join(PUBLIC, `${code}.json`), 'utf8'), readFileSync(join(made, 'nhan-xet', `${code}.json`), 'utf8'), code);
  for (const name of Object.keys(rules)) assert.deepEqual(JSON.parse(JSON.stringify(rules[name])), JSON.parse(JSON.stringify(source[name])), name);
});
test('đủ 1.000 kịch bản khác nhau, 1.000 học sinh giả rơi đúng mỗi em một kịch bản', () => {
  assert.equal(new Set(Object.values(store).map((item) => Object.values(item).filter(Boolean).join(' | '))).size, 1000);
  assert.equal(students.length, 1000);
  for (const work of students) assert.equal(chonKichBan(work).ma, work.mong_doi);
  assert.equal(new Set(students.map((work) => work.mong_doi)).size, 1000);
});
test('không còn chỗ điền trống, không có từ hạ thấp người học hay câu rào trước', () => {
  for (const work of students) for (const lost of [false, true]) {
    const input = lost ? { ...work, cau: work.cau.map((item) => ({ ...item, chuyen_de: null, do_kho: null })) } : work;
    const text = Object.values(nhanXet(input, store)).filter(Boolean).join(' ');
    assert.doesNotMatch(text, /[{}]|null|undefined|NaN/);
    assert.doesNotMatch(text, /yếu kém|mất gốc|kém cỏi|lười|chưa đủ để kết luận|thầy Bằng đã chấm/i);
  }
});
test('trường hợp biên và 20.000 bài bất kỳ đều có nhận xét', () => {
  const base = { ...students[0], lich_su: [], da_gap: [] };
  const all = base.cau.map((item) => ({ ...item, diem: item.toi_da, trong: false }));
  for (const cau of [base.cau.map((item) => ({ ...item, diem: 0, trong: true })), all, [{ ...base.cau[0], diem: 0 }]]) assert.ok(store[chonKichBan({ ...base, cau }).ma]);
  assert.equal(nhanXet({ ...base, cau: all }, store).mat_diem, null);
  for (let i = 0; i < 20000; i += 1) {
    const cau = students[i % 1000].cau.map((item) => ({ ...item, diem: [0, item.toi_da, item.toi_da / 2][Math.floor(Math.random() * 3)], trong: Math.random() < 0.1 }));
    assert.ok(store[chonKichBan({ ...students[i % 1000], ma: `n${i}`, cau, tu_nop: Math.random() < 0.2 }).ma]);
  }
});

const item = (points, topic, more = {}) => ({ points, max_points: 0.25, topic, skill: null, format: 'single_choice', difficulty: 2, blank: false, ...more });
const review = { open: true, seconds: 1800, seconds_limit: 3000, timed_out: false, history: [40, 45],
  items: [...Array(6).fill(item(0.25, 'Dao động')), ...Array(4).fill(item(0, 'Hạt nhân')), item(0, 'Sóng', { blank: true })] };

test('kết quả thật của hai kho câu đổi được sang nhận xét, đáp án chưa mở thì không có', async () => {
  const input = fromReview({ attempt: 'a1', subjectName: 'Vật lý', review });
  assert.equal(input.cau.length, 11);
  const remark = await getRemark(input, { subject: 'vat-ly', load, storage: memory() });
  assert.match(remark.lost, /Hạt nhân/);
  assert.ok(remark.title && remark.text && remark.next);
  assert.equal(fromReview({ attempt: 'a1', subjectName: 'Vật lý', review: { open: false, items: [] } }), null);
  assert.equal(await getRemark(null, { subject: 'vat-ly' }), null);
});
test('bài làm thử của cả hai loại engine cũng ra nhận xét; thiếu điểm tối đa thì thôi', async () => {
  const reading = [{ type: 'multiple_choice', points: 1, max_points: 1, is_correct: true, choice: 'A', topic: 'Đại từ' }, { type: 'multiple_choice', points: 0, max_points: 1, is_correct: false, choice: null, topic: 'Giới từ' }];
  const input = (questions) => fromTrial({ id: 't', subjectName: 'Tiếng Anh', result: { engine: 'reading' }, questions, seconds: 60, limit: 900 });
  assert.ok((await getRemark(input(reading), { subject: 'tieng-anh', load, storage: memory() })).text);
  assert.equal(input([{ ...reading[0], max_points: undefined }]), null);
});
test('làm quá nhanh thì khuyên làm lại chậm hơn, không kết luận về sức học', async () => {
  const fast = (more) => fromReview({ attempt: 'nhanh', subjectName: 'Toán', review: { ...review, history: [], seconds: 51, seconds_limit: null, items: [item(0.05, 'Hàm số'), ...Array(9).fill(item(0, 'Hàm số'))], ...more } });
  const blanks = Array(10).fill(item(0, 'Hàm số', { blank: true }));
  for (const more of [{}, { seconds_limit: 900 }, { history: [80, 85] }, { items: blanks }]) for (const attempt of ['a', 'b', 'c', 'd', 'e', 'f']) {
    const remark = await getRemark({ ...fast(more), ma: attempt }, { subject: 'toan', load, storage: memory() });
    const text = Object.values(remark).filter(Boolean).join(' ');
    assert.match(remark.title, /chậm hơn/);
    assert.match(remark.next, /chậm hơn/);
    assert.doesNotMatch(text, /quá sức|phần cơ bản|\bbạn\b/i);
  }
  const slow = await getRemark(fast({ seconds: 600 }), { subject: 'toan', load, storage: memory() });
  assert.doesNotMatch(slow.title, /chậm hơn/);
  const good = await getRemark(fast({ items: Array(10).fill(item(0.25, 'Hàm số')) }), { subject: 'toan', load, storage: memory() });
  assert.doesNotMatch(good.title, /chậm hơn/);
});
test('mở lại bài cũ thì nhận xét giữ nguyên, bài mới cùng tình huống thì đổi cách viết', async () => {
  const storage = memory();
  const see = (attempt, more = {}) => getRemark(fromReview({ attempt, subjectName: 'Vật lý', review }), { subject: 'vat-ly', load, storage, ...more });
  const first = await see('a1');
  const second = await see('a2');
  const third = await see('a3');
  assert.equal(new Set([first.text, second.text, third.text]).size, 3);
  assert.deepEqual([await see('a1'), await see('a2'), await see('a3')], [first, second, third]);
  await see('hs', { remember: false });
  assert.equal(seenBefore('vat-ly', 'moi', storage).codes.length, 3);
  assert.equal(seenBefore('toan', 'moi', storage).codes.length, 0);
});
test('tải lỗi hoặc máy tắt bộ nhớ thì trang vẫn chạy', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const input = fromReview({ attempt: 'a1', subjectName: 'Vật lý', review });
  assert.equal(await getRemark(input, { subject: 'vat-ly', storage: memory(), load: async () => { throw new Error('mất mạng'); } }), null);
  const off = { getItem() { throw new Error('tắt'); }, setItem() { throw new Error('tắt'); } };
  assert.ok(await getRemark(input, { subject: 'vat-ly', load, storage: off }));
});
