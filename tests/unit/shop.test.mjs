/** Mã QR VietQR đọc lại được bằng máy, và phần tính toán của trang Gói học, Giá bán. Số tài khoản là số giả. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import jsQR from 'jsqr';
import qrcode from '../../public/assets/vendor/qrcode-generator-2.0.4.js';
import { BANKS } from '../../public/assets/js/config/banks.js';
import { PROGRAM_PARTS } from '../../public/assets/js/config/programs.js';
import { SUBJECTS } from '../../public/assets/js/config/subjects.js';
import { buildTodo } from '../../public/assets/js/services/admin-todo.js';
import { coverage, coverageText, formatSelection, itemFor, lastDay, money, parseSelection, priceWarnings, revenueCsv, savingOf, selectionProblem } from '../../public/assets/js/services/shop-service.js';
import { crc16, vietQr } from '../../public/assets/js/services/vietqr.js';

/** Đọc chuỗi EMVCo thành { mã: giá trị }, viết riêng ở đây để không dùng lại mã đang kiểm thử. */
function decode(text) {
  const fields = {};
  for (let at = 0; at < text.length;) { const size = Number(text.slice(at + 2, at + 4)); fields[text.slice(at, at + 2)] = text.slice(at + 4, at + 4 + size); at += 4 + size; }
  return fields;
}
function scan(text) {
  const qr = qrcode(0, 'M'); qr.addData(text, 'Byte'); qr.make();
  const size = (qr.getModuleCount() + 8) * 4;
  const pixels = new Uint8ClampedArray(size * size * 4).fill(255);
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) { const [row, column] = [Math.floor(y / 4) - 4, Math.floor(x / 4) - 4]; if (row >= 0 && column >= 0 && row < size / 4 - 8 && column < size / 4 - 8 && qr.isDark(row, column)) pixels.fill(0, (y * size + x) * 4, (y * size + x) * 4 + 3); }
  return jsQR(pixels, size, size)?.data;
}

test('mã QR đọc lại đúng ngân hàng, tài khoản, số tiền, nội dung với mọi ngân hàng trong danh sách', () => {
  assert.equal(crc16('123456789'), '29B1', 'giá trị chuẩn của CRC-16/CCITT-FALSE');
  assert.ok(BANKS.length >= 30 && new Set(BANKS.map(([bin]) => bin)).size === BANKS.length);
  for (const [index, [bin]] of BANKS.entries()) {
    const account = ['0000111122', 'VQRQ0001ABC', '12345678901234'][index % 3];
    const text = scan(vietQr({ bin, account, amount: 99000 + index * 1000, content: 'TBKHAB23CDEF45' }));
    assert.equal(text.slice(-4), crc16(text.slice(0, -4)));
    const all = decode(text); const place = decode(all['38']); const receiver = decode(place['01']);
    assert.deepEqual([all['00'], all['01'], place['00'], receiver['00'], receiver['01'], place['02'], all['53'], all['54'], all['58'], decode(all['62'])['08']], ['01', '12', 'A000000727', bin, account, 'QRIBFTTA', '704', String(99000 + index * 1000), 'VN', 'TBKHAB23CDEF45']);
  }
  for (const bad of [{ bin: '1' }, { account: 'có dấu' }, { amount: 0 }, { amount: 1.5 }, { content: 'có dấu' }]) assert.throws(() => vietQr({ bin: '970436', account: '0000111122', amount: 1000, content: 'A', ...bad }));
});

const ten = SUBJECTS.map(({ code }) => code); const tsa = PROGRAM_PARTS.map(({ code }) => code);
const [math, ...rest] = ten;
const item = (code, subjects, month, full, extra = {}) => ({ code, name: code, kind: 'grant', subjects, programs: [], picks: 0, choices: [], price_month: month, price_full: full, full_until: '2027-06-30', ...extra });
const TSA = { programs: ['tsa'] };
const ITEMS = [item('TOAN', [math], 199000, 299000), ...rest.map((code) => item(`M-${code}`, [code], 99000, 199000)), item('TSA', tsa, 199000, 299000, TSA), item('COMBO3', [math], 149000, 249000, { picks: 2, choices: rest }),
  item('ALL10', ten, 499000, 799000), item('TOAN-TSA', [math, ...tsa], 199000, 299000, TSA), item('ALL', [...ten, ...tsa], 499000, 799000, TSA), { ...item('NHOM', [], 199000, 299000), kind: 'service' }, { ...item('THITHU', [], null, null), kind: 'free' }];
const by = (code) => ITEMS.find((entry) => entry.code === code);
const NOW = Date.parse('2027-01-02T10:00:00+07:00');

test('bảng giá thầy đưa: cảnh báo đúng chỗ combo rẻ hơn hoặc bằng mục nằm trong nó', () => {
  const pairs = new Set(priceWarnings(ITEMS).map(({ big, small }) => `${big}>${small}`));
  assert.deepEqual([...pairs].sort(), ['ALL>ALL10', 'COMBO3>TOAN', 'TOAN-TSA>TOAN', 'TOAN-TSA>TSA']);
  assert.deepEqual(priceWarnings([by('TOAN'), { ...by('COMBO3'), price_month: 300000, price_full: 500000 }]), []);
  assert.deepEqual(priceWarnings([by('TOAN'), { ...by('COMBO3'), on_sale: false }]), []);
});

test('tiết kiệm chỉ tính từ giá lẻ đang bán, thiếu giá lẻ thì không so', () => {
  assert.equal(savingOf(by('ALL10'), 'month', [], ITEMS), 199000 + 9 * 99000 - 499000);
  assert.equal(savingOf(by('TOAN-TSA'), 'full', [], ITEMS), 299000);
  assert.equal(savingOf(by('COMBO3'), 'month', rest.slice(0, 2), ITEMS), 199000 + 198000 - 149000);
  assert.equal(savingOf(by('COMBO3'), 'month', rest.slice(0, 1), ITEMS), 0);
  assert.equal(savingOf(by('ALL10'), 'month', [], ITEMS.filter((entry) => entry.code !== 'TOAN')), 0);
  assert.equal(savingOf(by('TOAN'), 'month', [], ITEMS), 0);
  assert.equal(savingOf(by('NHOM'), 'month', [], ITEMS), 0);
});

test('lựa chọn trên địa chỉ đi qua đăng nhập vẫn đúng, dữ liệu lạ bị bỏ', () => {
  const lines = [{ item: 'TSA', term: 'full', picks: [] }, { item: 'COMBO3', term: 'month', picks: rest.slice(0, 2) }];
  assert.deepEqual(parseSelection(formatSelection(lines), ITEMS), lines);
  assert.deepEqual(parseSelection(`LA.full,TSA.year,THITHU.month,TSA.full,TSA.month,COMBO3.full.${math}.${rest[0]}.${rest[0]}`, ITEMS), [lines[0], { item: 'COMBO3', term: 'full', picks: [rest[0]] }]);
  assert.deepEqual(parseSelection(null, ITEMS), []);
});

test('báo trùng, thiếu môn tự chọn, và quyền đang có trước khi mua', () => {
  const line = (code, term = 'full', picks = []) => ({ item: code, term, picks });
  assert.equal(selectionProblem([line('TSA'), line('TOAN')], ITEMS, {}, NOW), null);
  assert.match(selectionProblem([line('TOAN'), line('ALL10')], ITEMS, {}, NOW), /cùng có môn/);
  assert.match(selectionProblem([line('COMBO3', 'full', [rest[0]])], ITEMS, {}, NOW), /thêm 1 môn/);
  const mine = { [math]: { until: null }, [rest[0]]: { until: '2027-01-12T03:00:00Z' } };
  assert.match(selectionProblem([line('TOAN')], ITEMS, mine, NOW), /đã có quyền/);
  assert.equal(coverage(by('TOAN-TSA'), 'full', [], mine, NOW).state, 'some');
  assert.match(coverageText(coverage(by('ALL10'), 'month', [], mine, NOW)), /không hết hạn, giữ nguyên.*đến hết 12\/01\/2027, mua xong học đến hết 11\/02\/2027/);
  assert.equal(coverageText(coverage(by('TOAN'), 'full', [], {}, NOW)), null);
});

test('tìm gói theo môn hoặc kỳ thi, ngày và tiền đúng kiểu Việt Nam', () => {
  assert.equal(itemFor(math, ITEMS).code, 'TOAN');
  assert.equal(itemFor('tsa', ITEMS).code, 'TSA');
  assert.equal(itemFor(tsa[1], ITEMS).code, 'TSA');
  assert.equal(itemFor('hsa', ITEMS), undefined);
  assert.equal(itemFor('', ITEMS), undefined);
  assert.equal(lastDay('2027-07-01T00:00:00+07:00'), '30/06/2027');
  assert.equal(money(1299000), '1.299.000đ');
});

test('CSV doanh thu mở được bằng Excel, chữ không chạy thành công thức', () => {
  const text = revenueCsv([{ day: '2027-01-02', code: 'TBKHAB23CDEF45', items: '=1+1 "x"', amount: 99000, state: 'paid' }]);
  assert.ok(text.startsWith('\ufeff"Ngày"'));
  assert.ok(text.includes('"02/01/2027","TBKHAB23CDEF45","\'=1+1 ""x""",99000,"Đã mở"'));
});

test('việc cần xử lý của quản trị có đơn cần xem; không hỏi thì không hiện', () => {
  const base = { reports: { counts: { late: 0, open: 0 } }, groups: [], classes: [], attention: { expiring: [], withdrawn: [] }, news: [], usage: { rows: [] }, backup: null };
  const titles = (shop) => buildTodo({ ...base, shop }).filter((entry) => ['don-hang', 'gia-ban'].includes(entry.key)).map((entry) => entry.title);
  assert.deepEqual(titles({ review: 2, contact: 0, silent: true, receiver_changed_at: '2027-01-01' }), ['Giao dịch cần xem', '48 giờ không nhận tín hiệu từ SePay', 'Tài khoản nhận tiền vừa đổi']);
  assert.deepEqual(titles({ review: 0, contact: 0, silent: false, receiver_changed_at: null }), []);
  assert.deepEqual(titles(undefined), []);
});
