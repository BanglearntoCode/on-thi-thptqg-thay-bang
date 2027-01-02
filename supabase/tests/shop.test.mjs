/** Mua khóa bằng mã QR: bảng giá, tạo đơn, giao dịch ngân hàng báo về, mở quyền, việc của quản trị. Dữ liệu giả. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { before, describe, test } from 'node:test';
import { createDatabase } from './database.mjs';

const user = (suffix) => `00000000-0000-0000-0000-0000000000${suffix}`;
const [CLASSED, CLASSED2, STUDENT, LEFT, TEACHER, ADMIN] = ['a1', 'a2', 'b1', 'e1', 'c1', 'd1'].map(user);
const ACCOUNT = '0000111122';
const DAY = 86_400_000;
const FULL = new Date('2027-07-01T00:00:00+07:00').getTime();
let db; let rows; let nextId = 1;

const call = (userId, name, args = {}, aal = userId === ADMIN ? 'aal2' : 'aal1') => db.transaction(async (tx) => {
  const keys = Object.keys(args);
  await tx.query("select set_config('request.jwt.claims', $1, true)", [userId ? JSON.stringify({ sub: userId, aal }) : '']);
  await tx.exec(`set local role ${userId ? 'authenticated' : 'anon'}`);
  return (await tx.query(`select public.${name}(${keys.map((key, index) => `${key} => $${index + 1}`).join(', ')}) as v`, Object.values(args))).rows[0].v;
});
const denied = (promise, code, message = /./) => assert.rejects(promise, (error) => { assert.equal(error.code, `PT${code}`, error.message); assert.match(error.message, message); return true; });
const item = (code, term = 'full', picks) => ({ item: code, term, picks });
const buy = (userId, ...items) => call(userId, 'order_create', { p_items: JSON.stringify(items) });
const get = (userId, code) => call(userId, 'order_get', { p_code: code });
const pay = async (code, amount, { mode = 'live', id = nextId++, isIn = true, accounts = [ACCOUNT], at = new Date(), prefix = true, codes = code ? [code] : [] } = {}) =>
  (await rows('select private.payment_receive($1, $2, $3, $4, $5, $6, $7, $8, $9) as v', [mode, id, isIn, JSON.stringify(accounts), amount, JSON.stringify(codes), prefix, at, 'FT01']))[0].v;
const rules = (userId) => rows(`select s.code, r.expires_at from public.access_rules r join public.subjects s on s.id = r.subject_id where r.student_id = $1 order by s.position, r.expires_at`, [userId]);
const payment = async (id, mode = 'live') => (await rows('select * from private.payments where mode = $1 and id = $2', [mode, id]))[0];
const near = (value, wanted, slack = 60_000) => assert.ok(Math.abs(new Date(value).getTime() - wanted) < slack, `${value} khác ${new Date(wanted).toISOString()}`);
const clean = () => db.exec(`delete from private.orders; delete from private.payments; delete from public.access_rules where student_id is not null;`);
const info = { seller: 'Người bán giả', contact: 'Số giả', terms: 'Điều khoản giả', refund: 'Chính sách giả' };

before(async () => {
  ({ db, rows } = await createDatabase());
  await db.exec(readFileSync(new URL('fixtures.sql', import.meta.url), 'utf8'));
  await rows("update public.programs set status = 'active' where code = 'tsa'");
  await rows("update public.subjects set status = 'active' where program_id is not null");
});

describe('đang tắt và điều kiện bật', () => {
  test('sau migration chức năng tắt: khách không thấy giá, học sinh không tạo được đơn', async () => {
    assert.deepEqual(await call(null, 'shop_catalog'), { is_on: false });
    assert.deepEqual(await call(STUDENT, 'shop_catalog', { p_preview: true }), { is_on: false });
    assert.deepEqual(await call(null, 'shop_info'), { is_on: false });
    await denied(buy(STUDENT, item('LY')), 409, /tạm tắt/);
    await denied(call(STUDENT, 'order_create', { p_items: JSON.stringify([item('LY')]), p_test: true }), 403);
    assert.equal((await call(ADMIN, 'shop_catalog', { p_preview: true })).items.length, 17);
  });

  test('bảng giá đúng từng số thầy đưa', async () => {
    const list = await rows('select code, price_month, price_full, full_until::text from private.shop_items order by position');
    const single = ['LY', 'HOA', 'SINH', 'SU', 'DIA', 'ANH', 'GDKTPL', 'TIN', 'CN'].map((code) => [code, 99000, 199000]);
    const wanted = [['TOAN', 199000, 299000], ...single, ['TSA', 199000, 299000], ['COMBO3', 149000, 249000], ['ALL10', 499000, 799000], ['TOAN-TSA', 199000, 299000], ['ALL', 499000, 799000], ['NHOM', 199000, 299000], ['THITHU', null, null]];
    assert.deepEqual(list.map((row) => [row.code, row.price_month, row.price_full]), wanted);
    assert.ok(list.every((row) => row.full_until === (row.code === 'THITHU' ? null : '2027-06-30')));
  });

  test('thiếu bất kỳ điều kiện nào thì không bật được; đủ hết mới bật', async () => {
    const on = () => call(ADMIN, 'admin_set_shop', { p_on: true });
    await denied(on(), 409, /Chưa đủ/);
    await call(ADMIN, 'admin_save_receiver', { p_bin: '970436', p_bank: 'Ngân hàng giả', p_account: '0000 1111 22', p_name: 'Nguyen Van Gia' });
    await denied(on(), 409);
    await call(ADMIN, 'admin_save_shop_info', { p_info: JSON.stringify(info), p_business: true, p_privacy: true });
    await denied(on(), 409);
    await pay(null, 5000, { mode: 'test', prefix: false });
    await denied(on(), 409); // khóa thử không tính
    await pay(null, 5000, { prefix: false });
    for (const change of ["update private.shop_items set status = 'hidden'", "update private.shop_settings set account_name = null", 'delete from private.payment_pings', "update private.shop_settings set info = info - 'refund'", 'update private.shop_settings set is_business_confirmed = false', 'update private.shop_settings set is_privacy_confirmed = false']) {
      await db.transaction(async (tx) => {
        await tx.query(change);
        await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: ADMIN, aal: 'aal2' })]);
        await assert.rejects(tx.query('select public.admin_set_shop(true)'), /Chưa đủ/, change);
        await tx.rollback();
      });
    }
    await denied(call(STUDENT, 'admin_set_shop', { p_on: true }), 403);
    await denied(call(ADMIN, 'admin_set_shop', { p_on: true }, 'aal1'), 403);
    await on();
    assert.equal((await call(null, 'shop_catalog')).is_on, true);
    await denied(call(ADMIN, 'admin_save_shop_info', { p_info: JSON.stringify({ ...info, refund: '' }), p_business: true, p_privacy: true }), 409);
  });
});

describe('tạo đơn', () => {
  test('máy chủ tự tính tổng; sửa giá, tổng, quyền ở trình duyệt không có tác dụng', async () => {
    const code = await buy(STUDENT, { ...item('LY'), price: 1, total: 1, subjects: ['toan'] }, item('HOA', 'month'));
    const order = await get(STUDENT, code);
    assert.equal(order.total, 298000);
    assert.deepEqual(order.items.map((line) => line.subjects), [['vat-ly'], ['hoa-hoc']]);
    assert.match(code, /^TBKH[A-HJ-NP-Z2-9]{10}$/);
    assert.equal(await buy(STUDENT, item('HOA', 'month'), item('LY')), code, 'cùng lựa chọn thì dùng lại đơn cũ');
    near(order.expires_at, Date.now() + DAY);
    await clean();
  });

  test('dữ liệu sai bị từ chối', async () => {
    for (const [lines, code] of [[[], 400], [[item('KHONG-CO')], 409], [[item('THITHU')], 409], [[item('LY', 'year')], 400], [[item('LY'), item('LY', 'month')], 409], [[item('LY', 'full', ['toan'])], 400],
      [[item('TOAN'), item('ALL10')], 409], [[item('TSA'), item('TOAN-TSA')], 409]]) await denied(buy(STUDENT, ...lines), code);
    await denied(call(STUDENT, 'order_create', { p_items: null }), 400);
    await denied(buy(null, item('LY')), 401).catch((error) => assert.match(error.message, /42501|permission/));
  });

  test('COMBO3: đúng 2 môn khác nhau ngoài Toán', async () => {
    for (const picks of [undefined, [], ['vat-ly'], ['vat-ly', 'vat-ly'], ['toan', 'vat-ly'], ['vat-ly', 'hoa-hoc', 'sinh-hoc'], ['vat-ly', 'tsa-toan'], ['vat-ly', 'la']]) await denied(buy(STUDENT, item('COMBO3', 'month', picks)), 400);
    await denied(buy(STUDENT, item('COMBO3', 'month', ['vat-ly', 'hoa-hoc']), item('LY', 'month')), 409, /trùng/);
    const code = await buy(STUDENT, item('COMBO3', 'month', ['hoa-hoc', 'vat-ly']));
    assert.equal(await pay(code, 149000), 'opened');
    assert.deepEqual((await rules(STUDENT)).map((rule) => rule.code), ['toan', 'vat-ly', 'hoa-hoc']);
    await clean();
  });

  test('kỳ thi TSA chưa mở: TSA, TOAN-TSA, ALL tự ẩn và không tạo đơn được', async () => {
    await rows("update public.programs set status = 'coming_soon' where code = 'tsa'");
    const shown = (await call(null, 'shop_catalog')).items.map((entry) => entry.code);
    for (const code of ['TSA', 'TOAN-TSA', 'ALL']) { assert.ok(!shown.includes(code)); await denied(buy(STUDENT, item(code)), 409); }
    assert.ok(shown.includes('ALL10'));
    await rows("update public.programs set status = 'active' where code = 'tsa'");
  });

  test('giá trống hoặc hết hạn bán thì không hiện và không mua được', async () => {
    await call(ADMIN, 'admin_save_item', { p_code: 'SU', p_change: JSON.stringify({ price_month: null }) });
    await call(ADMIN, 'admin_save_item', { p_code: 'DIA', p_change: JSON.stringify({ full_until: '2020-01-01' }) });
    await call(ADMIN, 'admin_save_item', { p_code: 'CN', p_change: JSON.stringify({ price_month: null, price_full: null }) });
    const items = new Map((await call(null, 'shop_catalog')).items.map((entry) => [entry.code, entry]));
    assert.equal(items.get('SU').price_month, null);
    assert.equal(items.get('DIA').price_full, null);
    assert.ok(!items.has('CN'));
    await denied(buy(STUDENT, item('SU', 'month')), 409);
    await denied(buy(STUDENT, item('DIA')), 409);
    await call(ADMIN, 'admin_save_item', { p_code: 'SU', p_change: JSON.stringify({ price_month: 99000 }) });
    await call(ADMIN, 'admin_save_item', { p_code: 'DIA', p_change: JSON.stringify({ full_until: '2027-06-30' }) });
    await call(ADMIN, 'admin_save_item', { p_code: 'CN', p_change: JSON.stringify({ price_month: 99000, price_full: 199000 }) });
    for (const change of [{ price_month: 1 }, { price_full: -5 }, { price_month: 'abc' }, { subjects: ['toan'] }, { full_until: null }, { name: '' }, { status: 'x' }]) await denied(call(ADMIN, 'admin_save_item', { p_code: 'SU', p_change: JSON.stringify(change) }), 400);
  });

  test('tối đa 3 đơn chờ; hủy một đơn thì tạo tiếp được', async () => {
    const first = await buy(STUDENT, item('LY'));
    await buy(STUDENT, item('HOA')); await buy(STUDENT, item('SINH'));
    await denied(buy(STUDENT, item('SU')), 409, /3 đơn/);
    await denied(call(CLASSED, 'order_cancel', { p_code: first }), 409);
    await call(STUDENT, 'order_cancel', { p_code: first });
    assert.equal((await get(STUDENT, first)).state, 'cancelled');
    await buy(STUDENT, item('SU'));
    assert.equal(await pay(first, 199000), 'opened', 'tiền lỡ chuyển cho đơn đã hủy vẫn mở theo đơn');
    await clean();
  });

  test('người này không xem được đơn của người kia; link bố mẹ không có thông tin học sinh và hết tác dụng', async () => {
    const code = await buy(STUDENT, item('TOAN'));
    await denied(get(CLASSED, code), 404);
    assert.deepEqual(await call(CLASSED, 'order_list'), []);
    const { share } = await get(STUDENT, code);
    assert.ok(share.length >= 60 && !share.includes(code));
    const shown = await call(null, 'order_share', { p_token: share });
    assert.deepEqual(Object.keys(shown).sort(), ['code', 'expires_at', 'is_test', 'items', 'receiver', 'state', 'total']);
    assert.ok(!JSON.stringify(shown).includes('Người thử'));
    assert.deepEqual(await call(null, 'order_share', { p_token: code }), { state: 'gone' });
    await rows('update private.orders set expires_at = now()');
    assert.deepEqual(await call(null, 'order_share', { p_token: share }), { state: 'gone' });
    await clean();
  });
});

describe('xử lý giao dịch', () => {
  test('đơn 3 mục trả đúng tiền mở đủ 3; gửi lại cùng mã không làm gì thêm', async () => {
    const code = await buy(STUDENT, item('LY'), item('HOA', 'month'), item('TSA'));
    const { total } = await get(STUDENT, code);
    assert.equal(total, 199000 + 99000 + 299000);
    const id = nextId++;
    assert.equal(await pay(code, total, { id }), 'opened');
    for (let turn = 0; turn < 20; turn += 1) assert.equal(await pay(code, total, { id }), 'duplicate');
    const opened = await rules(STUDENT);
    assert.deepEqual(opened.map((rule) => rule.code), ['vat-ly', 'hoa-hoc', 'tsa-toan', 'tsa-doc-hieu', 'tsa-khoa-hoc']);
    near(opened[0].expires_at, FULL); near(opened[1].expires_at, Date.now() + 30 * DAY); near(opened[2].expires_at, FULL);
    assert.equal((await rows('select count(*)::int as n from private.order_grants where rule_id is not null'))[0].n, 5, 'mỗi quyền truy được về đơn');
    assert.equal((await get(STUDENT, code)).state, 'paid');
    await clean();
  });

  test('quá hạn dưới 7 ngày vẫn mở theo giá đã chụp; từ 7 ngày thì cần xem', async () => {
    const code = await buy(STUDENT, item('LY'));
    await rows("update private.orders set expires_at = now() - interval '6 days 23 hours'");
    await call(ADMIN, 'admin_save_item', { p_code: 'LY', p_change: JSON.stringify({ price_full: 250000 }) });
    assert.equal(await pay(code, 199000), 'opened');
    await clean();
    await call(ADMIN, 'admin_save_item', { p_code: 'LY', p_change: JSON.stringify({ price_full: 199000 }) });
    const late = await buy(STUDENT, item('LY'));
    await rows("update private.orders set expires_at = now() - interval '7 days 1 minute'");
    assert.equal(await pay(late, 199000), 'too_late');
    assert.deepEqual(await rules(STUDENT), []);
    await clean();
  });

  test('thừa tiền: mở và đánh dấu; thiếu hoặc chia nhiều lần: không mở; đã trả mà nhận thêm: không mở thêm', async () => {
    const over = await buy(STUDENT, item('LY'));
    assert.equal(await pay(over, 200000, { id: 9001 }), 'over');
    assert.equal((await rules(STUDENT)).length, 1);
    assert.equal((await payment(9001)).status, 'review');
    assert.equal(await pay(over, 199000, { id: 9002 }), 'already_paid');
    assert.equal((await rules(STUDENT)).length, 1);
    const short = await buy(STUDENT, item('HOA'));
    assert.equal(await pay(short, 100000), 'short');
    assert.equal(await pay(short, 99000), 'short');
    assert.equal((await rules(STUDENT)).length, 1);
    const view = await get(STUDENT, short);
    assert.equal(view.state, 'pending'); assert.equal(view.is_checking, true);
    await clean();
  });

  test('có tiền tố nhưng sai mã: cần xem; không có tiền tố: chỉ lưu mã; tiền ra hoặc sai tài khoản: bỏ qua', async () => {
    assert.equal(await pay('TBKHAAAAAAAAAA', 199000, { id: 9101 }), 'unknown_code');
    assert.equal(await pay(null, 199000, { id: 9102 }), 'unknown_code');
    assert.equal(await pay(null, 50000, { id: 9103, prefix: false }), 'other');
    const other = await payment(9103);
    assert.deepEqual([other.amount, other.code, other.reference, other.paid_at], [null, null, null, null]);
    const code = await buy(STUDENT, item('LY'));
    assert.equal(await pay(code, 199000, { id: 9104, isIn: false }), 'ignored');
    assert.equal(await pay(code, 199000, { id: 9105, accounts: ['999'] }), 'ignored');
    assert.equal(await payment(9104), undefined); assert.equal(await payment(9105), undefined);
    assert.equal(await pay(code, 199000, { id: 9106, accounts: ['999', ACCOUNT] }), 'opened', 'tài khoản ảo');
    await clean();
  });

  test('giao dịch thử chỉ tác động đơn thử của quản trị; giao dịch thật không mở đơn thử', async () => {
    const real = await buy(STUDENT, item('LY'));
    assert.equal(await pay(real, 199000, { mode: 'test' }), 'unknown_code');
    assert.deepEqual(await rules(STUDENT), []);
    const trial = await call(ADMIN, 'order_create', { p_items: JSON.stringify([item('LY')]), p_test: true });
    assert.equal(await pay(trial, 199000), 'unknown_code');
    assert.equal(await pay(trial, 199000, { mode: 'test', accounts: ['tk thử'] }), 'opened');
    assert.deepEqual((await call(ADMIN, 'admin_revenue')).rows, []);
    await clean();
  });

  test('lỗi giữa chừng thì không lưu gì, SePay gửi lại được', async () => {
    const code = await buy(STUDENT, item('LY'));
    await assert.rejects(pay(code, -1, { id: 9201 }));
    assert.equal(await payment(9201), undefined);
    assert.equal(await pay(code, 199000, { id: 9201 }), 'opened');
    await clean();
  });

  test('tắt chức năng: không tạo đơn mới nhưng đơn đã tạo vẫn mở khi có tiền', async () => {
    const code = await buy(STUDENT, item('LY'));
    await call(ADMIN, 'admin_set_shop', { p_on: false });
    await denied(buy(STUDENT, item('HOA')), 409);
    assert.equal((await get(STUDENT, code)).state, 'pending');
    assert.equal(await pay(code, 199000), 'opened');
    await call(ADMIN, 'admin_set_shop', { p_on: true });
    await clean();
  });
});

describe('không làm mất hay ngắn quyền đang có', () => {
  const grant = (userId, subject, until) => rows(`insert into public.access_rules (student_id, subject_id, expires_at) select $1, id, $3::timestamptz from public.subjects where code = $2`, [userId, subject, until]);

  test('quyền vô hạn: không cho mua riêng, mua combo thì giữ nguyên vô hạn', async () => {
    await grant(STUDENT, 'toan', null);
    await denied(buy(STUDENT, item('TOAN')), 409, /đã có quyền/);
    await denied(buy(STUDENT, item('TOAN', 'month')), 409);
    const code = await buy(STUDENT, item('TOAN-TSA'));
    await pay(code, 299000);
    assert.deepEqual((await rules(STUDENT)).filter((rule) => rule.code === 'toan').map((rule) => rule.expires_at), [null]);
    assert.equal((await get(STUDENT, code)).grants.find((entry) => entry.subject === 'toan').until, null);
    await clean();
  });

  test('quyền dài hơn giữ nguyên; mua một tháng nối từ ngày hết hạn cũ; trọn khóa lấy ngày xa hơn', async () => {
    const far = new Date(FULL + 100 * DAY).toISOString();
    await grant(STUDENT, 'vat-ly', far);
    await denied(buy(STUDENT, item('LY')), 409);
    await pay(await buy(STUDENT, item('LY', 'month')), 99000);
    const list = await rules(STUDENT);
    near(list[0].expires_at, FULL + 100 * DAY); near(list[1].expires_at, FULL + 130 * DAY);
    await clean();
    await pay(await buy(STUDENT, item('HOA', 'month')), 99000);
    await pay(await buy(STUDENT, item('HOA', 'month')), 99000);
    near((await rules(STUDENT)).at(-1).expires_at, Date.now() + 60 * DAY);
    await pay(await buy(STUDENT, item('HOA')), 199000);
    near((await rules(STUDENT)).at(-1).expires_at, FULL);
    await clean();
  });

  test('quyền qua lớp, từ mã học không đổi; ra khỏi lớp rồi thì mua được', async () => {
    const before_ = await rows('select * from public.access_rules where class_id is not null order by id');
    await denied(buy(CLASSED, item('TOAN')), 409);
    await pay(await buy(CLASSED, item('COMBO3', 'full', ['vat-ly', 'hoa-hoc'])), 249000);
    assert.deepEqual((await rules(CLASSED)).map((rule) => rule.code), ['vat-ly', 'hoa-hoc']);
    await pay(await buy(LEFT, item('TOAN')), 299000);
    assert.deepEqual((await rules(LEFT)).map((rule) => rule.code), ['toan']);
    assert.deepEqual(await rows('select * from public.access_rules where class_id is not null order by id'), before_);
    assert.deepEqual(await rules(CLASSED2), []);
    await clean();
  });
});

describe('quản trị', () => {
  const orders = (view, search = null) => call(ADMIN, 'admin_orders', { p_view: view, p_search: search });

  test('ghép tay, đóng giao dịch, mở tay đều cần lý do và có nhật ký', async () => {
    const code = await buy(STUDENT, item('LY'));
    await pay('TBKHAAAAAAAAAA', 199000, { id: 9301 });
    await denied(call(ADMIN, 'admin_attach_payment', { p_mode: 'live', p_payment: 9301, p_order: code, p_reason: '' }), 400);
    await denied(call(STUDENT, 'admin_attach_payment', { p_mode: 'live', p_payment: 9301, p_order: code, p_reason: 'Thử trộm' }), 403);
    assert.equal((await orders('review')).payments[0].id, 9301);
    await call(ADMIN, 'admin_attach_payment', { p_mode: 'live', p_payment: 9301, p_order: code, p_reason: 'Em gõ sai mã' });
    assert.equal((await rules(STUDENT)).length, 1);
    await denied(call(ADMIN, 'admin_attach_payment', { p_mode: 'live', p_payment: 9301, p_order: code, p_reason: 'Bấm lại' }), 409);
    await pay(code, 5000, { id: 9302 });
    await denied(call(ADMIN, 'admin_attach_payment', { p_mode: 'live', p_payment: 9302, p_order: code, p_reason: 'Ghép lần nữa' }), 409);
    await call(ADMIN, 'admin_close_payment', { p_mode: 'live', p_payment: 9302, p_reason: 'Đã trả lại 5.000' });
    assert.equal((await orders('review')).counts.review, 0);
    const other = await buy(STUDENT, item('HOA'));
    await call(ADMIN, 'admin_open_order', { p_order: other, p_received: 150000, p_reason: 'Trả tiền mặt' });
    const [row] = (await orders('all', other)).orders;
    assert.equal(row.received, 150000);
    assert.equal(row.events[0].reason, 'Trả tiền mặt');
    assert.equal((await orders('all', 'nguoi thu b1')).orders.length, 2, 'tìm theo tên không dấu');
    await clean();
  });

  test('hoàn tiền: giữ hoặc thu quyền, chỉ thu dòng của đơn đó', async () => {
    const one = await buy(STUDENT, item('LY', 'month')); await pay(one, 99000);
    const two = await buy(STUDENT, item('HOA')); await pay(two, 199000);
    await denied(call(ADMIN, 'admin_refund_order', { p_order: one, p_revoke: null, p_reason: 'Thiếu lựa chọn' }), 400);
    await call(ADMIN, 'admin_refund_order', { p_order: one, p_revoke: true, p_reason: 'Mua nhầm' });
    assert.deepEqual((await rules(STUDENT)).map((rule) => rule.code), ['hoa-hoc']);
    await call(ADMIN, 'admin_refund_order', { p_order: two, p_revoke: false, p_reason: 'Tặng em' });
    assert.equal((await rules(STUDENT)).length, 1);
    await denied(call(ADMIN, 'admin_refund_order', { p_order: two, p_revoke: true, p_reason: 'Lần hai' }), 409);
    const { months, rows: list } = await call(ADMIN, 'admin_revenue');
    assert.deepEqual([months[0].orders, months[0].amount, months[0].refunded], [0, 0, 298000]);
    assert.deepEqual(list.map((row) => row.state), ['refunded', 'refunded']);
    await clean();
  });

  test('NHOM: trả xong không mở khóa nào, vào mục cần liên hệ', async () => {
    const code = await buy(STUDENT, item('NHOM', 'month'));
    assert.equal(await pay(code, 199000), 'opened');
    assert.deepEqual(await rules(STUDENT), []);
    assert.equal((await get(STUDENT, code)).needs_contact, true);
    assert.equal((await orders('contact')).orders[0].code, code);
    assert.equal((await call(ADMIN, 'admin_shop_attention')).contact, 1);
    await call(ADMIN, 'admin_contacted_order', { p_order: code, p_reason: 'Đã gọi cho em' });
    assert.equal((await orders('contact')).orders.length, 0);
    await clean();
  });

  test('báo khi có đơn chờ mà 48 giờ không có webhook thật, và khi đổi tài khoản nhận', async () => {
    const attention = () => call(ADMIN, 'admin_shop_attention');
    await buy(STUDENT, item('LY'));
    assert.equal((await attention()).silent, false);
    await rows("update private.payment_pings set last_at = now() - interval '49 hours'");
    assert.equal((await attention()).silent, true);
    assert.ok((await attention()).receiver_changed_at);
    await denied(call(ADMIN, 'admin_save_receiver', { p_bin: '970436', p_bank: 'X', p_account: '123456', p_name: 'Ai đó' }, 'aal1'), 403);
    const events = (await call(ADMIN, 'admin_shop')).events;
    assert.ok(events.some((event) => event.action === 'receiver') && !JSON.stringify(events).includes(ACCOUNT), 'nhật ký không ghi đủ số tài khoản');
    await clean();
  });

  test('bảng private đóng với trình duyệt; hàm nhận tiền không gọi được từ trình duyệt; giáo viên không vào được', async () => {
    for (const role of ['anon', 'authenticated']) for (const sql of ['select * from private.orders', 'select * from private.payments', 'select * from private.shop_settings', "select private.payment_receive('live', 1, true, '[]', 1, '[]', true, now(), '')", "select public.payment_receive()"]) {
      await assert.rejects(db.transaction(async (tx) => { await tx.exec(`set local role ${role}`); await tx.query(sql); }), /permission denied|does not exist/);
    }
    for (const name of ['admin_shop', 'admin_orders', 'admin_revenue', 'admin_shop_attention']) await denied(call(TEACHER, name), 403);
  });

  test('xóa tài khoản: đơn đã trả còn lại để đối chiếu, không gắn với ai; tiền đến sau thì cần xem', async () => {
    await rows("insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000f9')");
    const code = await buy(user('f9'), item('LY'));
    await rows("delete from auth.users where id = '00000000-0000-0000-0000-0000000000f9'");
    assert.equal(await pay(code, 199000), 'no_account');
    await clean();
  });
});
