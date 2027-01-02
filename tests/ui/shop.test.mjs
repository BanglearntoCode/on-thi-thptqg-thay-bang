/** Mua khóa bằng mã QR trên trình duyệt thật: chọn gói, thanh toán, link bố mẹ, tiền vào thì tự mở, quản trị. Hàm SQL và hàm nhận webhook thật, dữ liệu và khóa giả. */
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { after, afterEach, before, test } from 'node:test';
import jsQR from 'jsqr';
import { chromium } from 'playwright';
import { createHandler } from '../../supabase/functions/nhan-tien/handler.js';
import { createDevServer } from '../../tools/dev-server.mjs';
import { BACKEND } from './bank-backend.mjs';
import { ADMIN, createDemo, NEWCOMER } from './demo-data.mjs';

const SHOTS = process.env.ANH;
const SIZES = { 390: { width: 390, height: 844 }, 768: { width: 768, height: 1024 }, 1366: { width: 1366, height: 768 } };
const SECRET = 'khoa-gia-cho-kiem-thu';
const contexts = []; const errors = [];
let demo; let server; let origin; let browser; let handle; let id = 1;

async function open(address, userId = null, width = 1366, aal = 'aal2') {
  const context = await browser.newContext({ viewport: SIZES[width], hasTouch: width < 768 });
  contexts.push(context);
  context.setDefaultTimeout(8000);
  await demo.connect(context, userId, aal);
  await context.addInitScript(() => localStorage.setItem('on-thi-dau-vao', JSON.stringify({ choice: null, results: {}, snoozedUntil: Date.now() + 1e9 })));
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(`${page.url()} ${error.message}`));
  page.on('console', (entry) => { if (/Content Security Policy/.test(entry.text())) errors.push(entry.text()); });
  await page.goto(origin + address);
  await page.locator('main h1').first().waitFor();
  return page;
}
const shot = async (page, name) => {
  const wide = await page.evaluate(() => [...document.querySelectorAll('main *')].filter((node) => node.getBoundingClientRect().right > innerWidth + 1 && !node.closest('.table-scroll')).slice(0, 3).map((node) => node.className || node.tagName));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} bị tràn ngang: ${wide}`);
  const out = await page.evaluate(() => [...document.querySelectorAll('main .panel')].flatMap((panel) => [...panel.querySelectorAll('*')].filter((node) => !node.closest('.table-scroll') && (node.getBoundingClientRect().right > panel.getBoundingClientRect().right + 1 || (node.children.length === 0 && node.clientWidth > 0 && getComputedStyle(node).overflowX === 'visible' && node.scrollWidth > node.clientWidth + 1))).map((node) => node.textContent)).slice(0, 3));
  assert.deepEqual(out, [], `${name} có chữ tràn khỏi khung`);
  if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true }); }
};
const pay = async (content, amount) => {
  const text = JSON.stringify({ id: id++, accountNumber: '0000111122', transferType: 'in', code: null, content, transferAmount: amount });
  const stamp = Math.floor(Date.now() / 1000);
  const response = await handle(new Request('http://x', { method: 'POST', body: text, headers: { 'x-sepay-timestamp': String(stamp), 'x-sepay-signature': `sha256=${createHmac('sha256', SECRET).update(`${stamp}.${text}`).digest('hex')}` } }));
  assert.equal(response.status, 200);
};
const turn = (isOn) => demo.rows('update private.shop_settings set is_on = $1', [isOn]);
const goi = (page, code) => page.locator(`[data-goi="${code}"]`);

before(async () => {
  demo = await createDemo();
  await demo.rows("update public.programs set status = 'active' where code = 'tsa'");
  await demo.rows("update public.subjects set status = 'active' where program_id is not null");
  handle = createHandler({ query: demo.rows, secrets: { live: SECRET }, log() {} });
  server = createDevServer(undefined, BACKEND);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
afterEach(async () => { for (const context of contexts.splice(0)) await context.close(); assert.deepEqual(errors.splice(0), []); });
after(async () => { await browser?.close(); server?.close(); });

test('đang tắt: trang Gói học như trước, chỉ có phần miễn phí và nút liên hệ', async () => {
  const page = await open('/goi-hoc.html');
  await page.getByText('Liên hệ để đăng ký').waitFor();
  assert.equal(await page.locator('[data-goi]').count(), 0);
  assert.ok(!(await page.locator('main').innerText()).includes('199.000'));
  const terms = await open('/dieu-khoan.html');
  await terms.getByText('Chức năng mua trên web chưa mở.').waitFor();
});

test('quản trị: thiếu điều kiện thì nút bật bị khóa; điền đủ và có webhook thật thì bật được', async () => {
  const page = await open('/admin/#gia-ban', ADMIN);
  assert.ok(await page.getByRole('button', { name: /Còn \d mục chưa xong/ }).isDisabled());
  assert.ok((await goi(page, 'COMBO3').innerText()).includes('rẻ hơn'));
  assert.ok((await goi(page, 'ALL').innerText()).includes('bằng giá'));
  const receiver = page.locator('#nhan-tien');
  await receiver.locator('select').selectOption({ label: 'Vietcombank' });
  await receiver.getByLabel('Số tài khoản').fill('0000 111 122');
  await receiver.getByLabel('Tên chủ tài khoản').fill('Nguyen Van Gia');
  await receiver.getByRole('button', { name: 'Lưu tài khoản nhận tiền' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Lưu' }).click();
  await page.getByText('Xong: Đã điền tài khoản nhận tiền').waitFor();
  const info = page.locator('#dieu-khoan');
  for (const [label, text] of [['Người bán', 'Người bán giả'], ['Liên hệ', 'Số giả'], ['Điều khoản khác', 'Điều khoản giả để thử.\n\nĐoạn hai.'], ['Chính sách hoàn tiền', 'Chính sách giả để thử.']]) await info.locator('.field').filter({ hasText: label }).first().locator('input, textarea').fill(text);
  for (const box of await info.getByRole('checkbox').all()) await box.check();
  await info.getByRole('button', { name: 'Lưu điều khoản' }).click();
  await page.getByText('Còn 1 mục chưa xong').waitFor();
  await pay('tien khac', 1000);
  await page.reload();
  await page.getByRole('button', { name: 'Bật bán khóa' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Bật' }).click();
  await page.getByText('Đang bật').waitFor();
  await shot(page, 'gia-ban-1366');
  await shot(await open('/admin/#gia-ban', ADMIN, 390), 'gia-ban-390');
  await (await open('/admin/#tong-quan', ADMIN)).getByText('Tài khoản nhận tiền vừa đổi').waitFor();
});

test('khách chọn gói, đăng nhập vẫn giữ lựa chọn; gói trùng môn bị chặn; môn cần mua nằm đầu', async () => {
  const page = await open('/goi-hoc.html?mon=vat-ly');
  assert.equal(await page.locator('[data-goi]').first().getAttribute('data-goi'), 'LY');
  await goi(page, 'COMBO3').getByRole('button', { name: /1 tháng/ }).click();
  await page.getByText('bạn chọn thêm 2 môn').waitFor();
  for (const name of ['Vật lý', 'Hóa học']) await goi(page, 'COMBO3').getByRole('button', { name }).click();
  assert.ok(await goi(page, 'COMBO3').getByRole('button', { name: 'Sinh học' }).isDisabled());
  await goi(page, 'COMBO3').getByText('Tiết kiệm 248.000đ').waitFor();
  await goi(page, 'LY').getByRole('button', { name: /Trọn khóa/ }).click();
  await page.getByText('cùng có môn Vật lý').waitFor();
  await goi(page, 'LY').getByRole('button', { name: /Trọn khóa/ }).click();
  await shot(page, 'goi-hoc-1366');
  await page.getByRole('button', { name: 'Đăng nhập để mua' }).click();
  await page.waitForURL(/dang-nhap/);
  const back = new URL(page.url()).searchParams.get('ve');
  const signed = await open(`/${back}`, NEWCOMER, 390);
  assert.equal(await goi(signed, 'COMBO3').getByRole('button', { name: 'Vật lý' }).getAttribute('aria-pressed'), 'true');
  await signed.getByText('149.000đ').first().waitFor();
  await shot(signed, 'goi-hoc-390');
  await shot(await open(`/${back}`, NEWCOMER, 768), 'goi-hoc-768');
});

test('mua, quét QR, gửi link bố mẹ, tiền vào thì hai trang tự đổi trong vài giây', async () => {
  const page = await open('/goi-hoc.html?chon=LY.month,TSA.full', NEWCOMER, 390);
  await page.getByRole('button', { name: 'Mua', exact: true }).click();
  await page.waitForURL(/thanh-toan/);
  await page.getByRole('heading', { name: 'Quét mã để trả tiền' }).waitFor();
  const code = new URL(page.url()).searchParams.get('don');
  const pixels = await page.evaluate(async () => {
    const image = document.querySelector('.pay-box img'); await image.decode();
    const canvas = document.createElement('canvas'); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
    const pen = canvas.getContext('2d'); pen.drawImage(image, 0, 0);
    return { width: canvas.width, height: canvas.height, data: [...pen.getImageData(0, 0, canvas.width, canvas.height).data] };
  });
  const text = jsQR(Uint8ClampedArray.from(pixels.data), pixels.width, pixels.height).data;
  for (const part of ['970436', '0000111122', '5406398000', code]) assert.ok(text.includes(part), part);
  await page.getByText('Giữ nguyên nội dung chuyển khoản').waitFor();
  assert.equal(await page.getByRole('button', { name: /^Chép/ }).count(), 5);
  await shot(page, 'thanh-toan-390');
  await shot(await open(`/thanh-toan.html?don=${code}`, NEWCOMER, 768), 'thanh-toan-768');
  await shot(await open(`/thanh-toan.html?don=${code}`, NEWCOMER, 1366), 'thanh-toan-1366');
  const [{ share_token: token }] = await demo.rows('select share_token from private.orders where code = $1', [code]);
  const parent = await open(`/tra-ho.html#${token}`, null, 390);
  await parent.locator('.pay-box img').waitFor();
  const shown = await parent.locator('main').innerText();
  assert.ok(!shown.includes('Học sinh mới') && !shown.includes('moi@example.com'));
  await shot(parent, 'tra-ho-390');
  const other = await open(`/thanh-toan.html?don=${code}`, '00000000-0000-0000-0000-000000000101');
  await other.getByText('Không tìm thấy đơn này trong tài khoản của bạn').waitFor();

  const start = Date.now();
  await pay(`MBVCB ${code} chuyen tien`, 398000);
  await page.getByRole('heading', { name: 'Đã mở khóa học' }).waitFor();
  const took = Date.now() - start;
  assert.ok(took < 5000, `mất ${took} ms`);
  console.log(`# webhook tới lúc trang báo đã mở: ${took} ms`);
  await page.getByText('Hết ngày 30/06/2027').first().waitFor();
  assert.equal(await page.getByRole('link', { name: /Vào học/ }).count(), 2);
  await shot(page, 'da-mo-390');
  await parent.getByRole('heading', { name: 'Đã nhận tiền' }).waitFor();
  const profile = await open('/hoc-tap.html#don-cua-toi', NEWCOMER, 390);
  await profile.getByRole('heading', { name: 'Đơn của tôi' }).waitFor();
  assert.ok((await profile.locator('#don-cua-toi').innerText()).includes(code));
  await shot(profile, 'don-cua-toi-390');
});

test('quá 15 phút chưa thấy tiền thì có mã đơn và nút Zalo; chuyển thiếu thì báo đang xem; hủy đơn', async () => {
  const page = await open('/goi-hoc.html?chon=NHOM.month', NEWCOMER);
  await page.getByRole('button', { name: 'Mua', exact: true }).click();
  await page.waitForURL(/thanh-toan/);
  await page.getByRole('heading', { name: 'Quét mã để trả tiền' }).waitFor();
  assert.equal(await page.getByText('Đã chuyển mà chưa thấy mở?').count(), 0);
  const code = new URL(page.url()).searchParams.get('don');
  await demo.rows("update private.orders set created_at = now() - interval '16 minutes' where code = $1", [code]);
  await page.reload();
  await page.getByText('Đã chuyển mà chưa thấy mở?').waitFor();
  await pay(code, 1000);
  await page.getByText('Thầy đang xem và sẽ mở giúp bạn').waitFor();
  await pay(code, 199000);
  await page.getByRole('heading', { name: 'Đã nhận tiền' }).waitFor();
  await page.getByText('Thầy đã nhận được đăng ký').waitFor();
  const second = await open('/goi-hoc.html?chon=HOA.full', NEWCOMER);
  await second.getByRole('button', { name: 'Mua', exact: true }).click();
  await second.getByRole('button', { name: 'Hủy đơn' }).click();
  await second.getByRole('dialog').getByRole('button', { name: 'Hủy đơn' }).click();
  await second.getByRole('heading', { name: 'Đơn đã hủy' }).waitFor();
  assert.equal(await second.locator('.pay-box').count(), 0, 'đơn đóng rồi thì không còn mã QR');
});

test('quản trị xử lý giao dịch cần xem, đơn cần liên hệ, hoàn tiền và tải doanh thu', async () => {
  const page = await open('/admin/#don-hang', ADMIN);
  const card = page.locator('[data-giao-dich]').first();
  await shot(page, 'don-hang-1366');
  await card.getByRole('button', { name: 'Đã xử lý xong' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Đã xử lý' }).click();
  await card.getByText('Bạn ghi lý do').waitFor();
  await card.getByRole('button', { name: 'Đã xử lý xong' }).click();
  await page.getByRole('dialog').getByLabel('Lý do').fill('Đã trả lại 1.000');
  await page.getByRole('dialog').getByRole('button', { name: 'Đã xử lý' }).click();
  await page.getByText('Không có giao dịch nào cần xem').waitFor();
  await page.getByRole('tab', { name: /Cần liên hệ/ }).click();
  await page.getByRole('button', { name: 'Đã liên hệ' }).click();
  await page.getByRole('dialog').getByLabel('Lý do').fill('Đã gọi');
  await page.getByRole('dialog').getByRole('button', { name: 'Đã liên hệ' }).click();
  await page.getByText('Không có đơn nào').waitFor();
  await page.getByRole('tab', { name: /Đã trả/ }).click();
  const paid = page.locator('[data-don]').filter({ hasText: 'TSA' });
  await paid.getByRole('button', { name: 'Đã hoàn tiền' }).click();
  await page.getByRole('dialog').getByLabel('Thu quyền đơn này đã mở').check();
  await page.getByRole('dialog').getByLabel('Lý do').fill('Mua nhầm');
  await page.getByRole('dialog').getByRole('button', { name: 'Đã hoàn tiền' }).click();
  await paid.waitFor({ state: 'detached' });
  assert.equal((await demo.rows('select count(*)::int as n from public.access_rules where student_id = $1', [NEWCOMER]))[0].n, 0);
  await page.getByRole('tab', { name: 'Doanh thu' }).click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Tải CSV' }).click()]);
  assert.equal(file.suggestedFilename(), 'doanh-thu.csv');
  await shot(await open('/admin/#don-hang', ADMIN, 390), 'don-hang-390');
});

test('tắt lại: học sinh chỉ thấy nút liên hệ, quản trị vẫn xem trước được', async () => {
  await turn(false);
  await (await open('/goi-hoc.html?mon=toan', NEWCOMER)).getByText('Liên hệ để đăng ký').waitFor();
  await (await open('/goi-hoc.html?xem_truoc=1', NEWCOMER)).getByText('Liên hệ để đăng ký').waitFor();
  const preview = await open('/goi-hoc.html?xem_truoc=1', ADMIN);
  await preview.getByText('Bạn đang xem trước').waitFor();
  await goi(preview, 'SU').getByRole('button', { name: /1 tháng/ }).click();
  await preview.getByRole('button', { name: 'Tạo đơn thử' }).click();
  await preview.getByText('Đây là đơn thử.').waitFor();
});
