/** Edge Function nhận tiền: chữ ký, giờ, đọc mã đơn, lỗi database. Chạy bằng Node, nối vào database thử. Khóa ở đây là khóa giả. */
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { before, test } from 'node:test';
import { createHandler } from '../functions/nhan-tien/handler.js';
import { findCodes } from '../functions/nhan-tien/sepay.js';
import { createDatabase } from './database.mjs';

const LIVE = 'khoa-gia-that-0123456789'; const TEST = 'khoa-gia-thu-0123456789';
const STUDENT = '00000000-0000-0000-0000-0000000000b1';
const NOW = Date.now();
let db; let rows; let handle; let id = 100; const logs = [];

const body = (change = {}) => JSON.stringify({ id: id++, gateway: 'Ngân hàng giả', transactionDate: new Date(NOW + 7 * 3_600_000).toISOString().slice(0, 19).replace('T', ' '), accountNumber: '0000111122', subAccount: '', code: null, content: 'chuyen tien', transferType: 'in', description: 'TEN NGUOI CHUYEN', transferAmount: 199000, accumulated: 987654321, referenceCode: 'FT01', ...change });
const send = (text, { secret = LIVE, stamp = Math.floor(NOW / 1000), signed = text, headers, target = handle, method = 'POST' } = {}) => target(new Request('http://x/nhan-tien', { method, body: method === 'POST' ? text : undefined,
  headers: headers ?? { 'X-SePay-Timestamp': String(stamp), 'X-SePay-Signature': `sha256=${createHmac('sha256', secret).update(`${stamp}.${signed}`).digest('hex')}` } }));
const order = async () => (await db.transaction(async (tx) => {
  await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: STUDENT, aal: 'aal1' })]);
  return (await tx.query(`select public.order_create('[{"item":"LY","term":"full"}]') as v`)).rows[0].v;
}));
const state = async (code) => (await rows('select status from private.orders where code = $1', [code]))[0].status;

before(async () => {
  ({ db, rows } = await createDatabase());
  await db.exec(readFileSync(new URL('fixtures.sql', import.meta.url), 'utf8'));
  await rows("update private.shop_settings set is_on = true, account_number = '0000111122', account_name = 'GIA', bank_bin = '970436', bank_name = 'Giả'");
  handle = createHandler({ query: rows, secrets: { live: LIVE, test: TEST }, now: () => NOW, log: (...parts) => logs.push(parts.join(' ')) });
});

test('chữ ký đúng thì mở; gửi lại trả thành công và không mở thêm', async () => {
  const code = await order();
  const text = body({ content: `MBVCB.123.${code.toLowerCase()}.CT tu A` });
  for (let turn = 0; turn < 3; turn += 1) {
    const response = await send(text);
    assert.equal(response.status, 200);
    assert.equal(await response.text(), '{"success":true}');
  }
  assert.equal(await state(code), 'paid');
  assert.equal((await rows('select count(*)::int as n from public.access_rules where student_id = $1', [STUDENT]))[0].n, 1);
  await rows('delete from public.access_rules where student_id = $1', [STUDENT]);
});

test('chữ ký sai, thiếu, lệch giờ, sửa một byte, sai khóa đều bị từ chối và không ghi gì', async () => {
  const code = await order();
  const text = body({ content: code });
  const seconds = Math.floor(NOW / 1000);
  const good = createHmac('sha256', LIVE).update(`${seconds}.${text}`).digest('hex');
  const bad = [
    send(text, { secret: 'khoa-khac-0123456789' }), send(text, { stamp: seconds - 301 }), send(text, { stamp: seconds + 302 }),
    send(text.replace('199000', '199001'), { signed: text }), send(`${text} `, { signed: text }),
    send(text, { headers: {} }), send(text, { headers: { 'X-SePay-Signature': `sha256=${good}` } }), send(text, { headers: { 'X-SePay-Timestamp': String(seconds) } }),
    send(text, { headers: { 'X-SePay-Timestamp': String(seconds), 'X-SePay-Signature': good } }), send(text, { headers: { 'X-SePay-Timestamp': String(seconds + 1), 'X-SePay-Signature': `sha256=${good}` } }),
  ];
  for (const response of await Promise.all(bad)) assert.equal(response.status, 401);
  assert.equal(await state(code), 'pending');
  assert.equal((await send(text)).status, 200);
  await rows('delete from public.access_rules where student_id = $1', [STUDENT]);
});

test('thiếu khóa cấu hình thì từ chối tất cả; khóa thử trùng khóa thật thì không có chế độ thử', async () => {
  const empty = createHandler({ query: () => assert.fail('không được gọi'), secrets: {}, now: () => NOW, log() {} });
  assert.equal((await send(body(), { target: empty })).status, 503);
  assert.equal((await send(body(), { target: createHandler({ query: () => assert.fail('không được gọi'), secrets: { live: '', test: 'ngan' }, now: () => NOW, log() {} }), secret: 'ngan' })).status, 503);
  let mode;
  const twin = createHandler({ query: async (sql, args) => { [mode] = args; return [{ value: 'x' }]; }, secrets: { live: LIVE, test: LIVE }, now: () => NOW, log() {} });
  await send(body(), { target: twin });
  assert.equal(mode, 'live');
});

test('khóa thử không mở được đơn thật', async () => {
  const code = await order();
  assert.equal((await send(body({ content: code }), { secret: TEST })).status, 200);
  assert.equal(await state(code), 'pending');
  assert.equal((await send(body({ content: code }))).status, 200);
  assert.equal(await state(code), 'paid');
});

test('chỉ nhận POST, thân nhỏ, đúng dạng', async () => {
  assert.equal((await send('', { method: 'GET' })).status, 405);
  assert.equal((await send(body({ content: 'x'.repeat(20_000) }))).status, 413);
  for (const text of ['{', '[]', 'null', '{"id":"1"}', body({ transferAmount: 1.5 }), body({ transferType: 'x' }), body({ id: -1 })]) assert.equal((await send(text)).status, 400, text.slice(0, 30));
});

test('database lỗi thì trả lỗi để gửi lại; cần xem thì trả thành công', async () => {
  const broken = createHandler({ query: async () => { throw Object.assign(new Error('bí mật'), { code: '57014' }); }, secrets: { live: LIVE }, now: () => NOW, log: (...parts) => logs.push(parts.join(' ')) });
  assert.equal((await send(body(), { target: broken })).status, 500);
  assert.equal((await send(body({ content: 'TBKHAAAAAAAAAA' }))).status, 200);
  assert.equal((await rows("select count(*)::int as n from private.payments where reason = 'unknown_code' and mode = 'live'"))[0].n, 1);
});

test('nhật ký và database không có nội dung chuyển khoản, chữ ký, khóa, số dư, tên người chuyển', async () => {
  const text = logs.join('\n') + JSON.stringify(await rows('select * from private.payments'));
  for (const word of [LIVE, TEST, 'sha256', 'TEN NGUOI CHUYEN', '987654321', 'MBVCB', 'chuyen tien', '0000111122', 'bí mật']) assert.ok(!text.includes(word), word);
});

test('tìm mã đơn khi code là null, chữ thường, bị chèn dấu cách, dính chữ khác', () => {
  const code = 'TBKHAB23CDEF45';
  for (const text of [code, code.toLowerCase(), `IBFT ${code} chuyen`, 'TBKHAB23 CDEF45', 'ND:TBKH-AB23CDEF45.', `${code}CHUYENTIEN`, `X${code}`]) assert.deepEqual(findCodes(null, text).codes, [code], text);
  assert.deepEqual(findCodes(code, 'khac').codes, [code]);
  assert.deepEqual(findCodes(null, 'TBKH0O1I chuyen'), { codes: [], hasPrefix: true });
  assert.deepEqual(findCodes(null, 'chuyen tien an trua'), { codes: [], hasPrefix: false });
});
