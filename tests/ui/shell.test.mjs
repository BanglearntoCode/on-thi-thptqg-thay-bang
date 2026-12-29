/** Khung chung ba khu: nhãn vai trò, menu, chuyển khu, bàn phím, địa chỉ #hash cũ, người không có quyền không thấy menu. */
import assert from 'node:assert/strict';
import { after, afterEach, before, test } from 'node:test';
import { chromium } from 'playwright';
import { createDevServer } from '../../tools/dev-server.mjs';
import { ADMIN, createDemo, NEWCOMER, STUDENT, TEACHER } from './demo-data.mjs';
import { BACKEND } from './reading-backend.mjs';

const PHONE = { width: 360, height: 740 };
const DESKTOP = { width: 1366, height: 800 };
let server; let browser; let origin; let demo;
const contexts = []; const errors = [];

async function open(address, userId, viewport = DESKTOP) {
  const context = await browser.newContext({ viewport });
  contexts.push(context);
  context.setDefaultTimeout(8000);
  await demo.connect(context, userId);
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(`${page.url()} ${error.message}`));
  await page.goto(origin + address);
  await page.locator('main h1').first().waitFor();
  return page;
}
const menu = (page, name) => page.getByRole('navigation', { name: `Menu ${name}` });
const switches = async (page) => (await page.getByRole('navigation', { name: 'Chuyển khu' }).getByRole('link').allTextContents());
/** Mọi nút và liên kết của khung đủ 44px, không tràn ngang. */
const touch = (page) => page.evaluate(() => {
  const small = [...document.querySelectorAll('.app-bar :is(a, button), .app-side :is(a, button), .app-foot a')].filter((node) => node.checkVisibility({ visibilityProperty: true }))
    .map((node) => ({ name: node.textContent || node.ariaLabel, box: node.getBoundingClientRect() })).filter(({ box }) => box.height < 44 || box.width < 44).map(({ name, box }) => `${name} ${box.width}x${box.height}`);
  return { small, overflow: document.documentElement.scrollWidth > innerWidth };
});

before(async () => {
  demo = await createDemo();
  server = createDevServer(undefined, BACKEND);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
afterEach(async () => { for (const context of contexts.splice(0)) await context.close(); assert.deepEqual(errors.splice(0), []); });
after(async () => { await browser?.close(); server?.close(); });

test('quản trị trên máy tính: mặc định Tổng quan, mọi #hash cũ còn dùng được, nút Quay lại đúng mục', async () => {
  const page = await open('/admin/', ADMIN);
  assert.equal(await page.locator('h1').textContent(), 'Tổng quan');
  assert.match(await page.locator('.role-tag:visible').textContent(), /Quản trị/);
  assert.equal(await page.locator('.site-footer').count(), 0, 'không còn chân trang lớn');
  for (const [key, label] of [['quan-ly', 'Quản lý học liệu'], ['hoc-lieu', 'Bài và lý thuyết'], ['cau-hoi', 'Duyệt câu hỏi'], ['dap-an', 'Nhập đáp án'], ['lo-trinh', 'Lộ trình'], ['lop', 'Lớp và quyền học'], ['tai-khoan', 'Tài khoản'], ['luot', 'Lượt làm'], ['kho-cong-khai', 'Kho công khai'], ['so-lieu', 'Số liệu'], ['bao-loi', 'Báo lỗi']]) {
    await page.goto(`${origin}/admin/#${key}`);
    await page.getByRole('heading', { level: 1, name: label }).waitFor();
    assert.equal(await menu(page, 'Quản trị').locator('[aria-current=page]').textContent(), label);
  }
  await menu(page, 'Quản trị').getByRole('link', { name: 'Lộ trình' }).click();
  await page.goBack();
  await page.getByRole('heading', { level: 1, name: 'Báo lỗi' }).waitFor();
  assert.deepEqual(await switches(page), ['Giáo viên', 'Học sinh']);
  assert.deepEqual(await touch(page), { small: [], overflow: false });
});

test('quản trị trên điện thoại: menu trượt mở bằng phím, giữ tiêu điểm, Esc đóng', async () => {
  const page = await open('/admin/#lop', ADMIN, PHONE);
  const link = menu(page, 'Quản trị').getByRole('link', { name: 'Tài khoản' });
  assert.equal(await link.isVisible(), false);
  const toggle = page.getByRole('button', { name: 'Mở menu' });
  await toggle.focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement.ariaLabel), 'Đóng menu');
  assert.deepEqual(await touch(page), { small: [], overflow: false });
  assert.ok(await page.evaluate(() => document.getElementById('main').inert));
  await page.keyboard.press('Escape');
  assert.equal(await link.isVisible(), false);
  assert.equal(await page.evaluate(() => document.activeElement.ariaLabel), 'Mở menu');
  await toggle.click();
  await link.click();
  await page.getByRole('heading', { level: 1, name: 'Tài khoản' }).waitFor();
  assert.equal(await link.isVisible(), false, 'chọn mục xong thì menu đóng');
});

test('giáo viên: đổi mục không mất lớp đang chọn, không thấy khu Quản trị', async () => {
  const page = await open('/teacher/', TEACHER);
  assert.match(await page.locator('.role-tag:visible').textContent(), /Giáo viên/);
  assert.deepEqual(await switches(page), ['Học sinh']);
  const before = new URL(page.url()).search;
  assert.match(before, /lop=/);
  await menu(page, 'Giáo viên').getByRole('link', { name: 'Giao bài' }).click();
  await page.getByRole('heading', { level: 1, name: 'Giao bài' }).waitFor();
  assert.equal(new URL(page.url()).search, before);
});

test('học sinh: thanh dưới 5 mục trên điện thoại, không vào được hai khu kia', async () => {
  const page = await open('/hoc-tap.html', STUDENT, PHONE);
  const links = menu(page, 'Học sinh').getByRole('link');
  assert.equal(await links.count(), 5);
  assert.ok(await links.first().isVisible());
  assert.deepEqual(await touch(page), { small: [], overflow: false });
  assert.deepEqual(await links.locator('span').allTextContents(), ['Trang chủ', 'Môn học', 'Luyện đề', 'Câu sai', 'Chăm học']);
  assert.equal(await page.getByRole('navigation', { name: 'Chuyển khu' }).count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Mở menu' }).count(), 0, 'chỉ có một khu thì không cần menu trượt');
  await page.locator('.app-bar').getByRole('link', { name: 'Trang cá nhân' }).click();
  await page.getByRole('button', { name: 'Đăng xuất' }).and(page.locator('main button')).waitFor();
  await links.nth(3).click();
  await page.getByRole('heading', { level: 1, name: 'Sổ câu sai' }).waitFor();
  assert.equal(await menu(page, 'Học sinh').locator('[aria-current=page]').textContent(), 'Câu sai');
  for (const [address, text] of [['/admin/', 'Trang này dành cho quản trị.'], ['/teacher/', 'Trang này dành cho giáo viên.']]) {
    await page.goto(origin + address);
    await page.getByText(text).waitFor();
    assert.equal(await page.locator('.role-tag').count(), 0);
    assert.equal(await page.locator('.app-nav').count(), 0);
  }
});

test('trang làm bài không có khung', async () => {
  const page = await open('/de-thi.html?mon=toan', STUDENT);
  assert.equal(await page.locator('.app-side').count(), 0);
  assert.ok(await page.locator('.site-footer').isVisible());
});

test('tổng quan: thẻ việc cần làm dẫn đúng nơi, môn học mở mới thấy số liệu, tài khoản quản lý trong khung chi tiết', async () => {
  const page = await open('/admin/', ADMIN, PHONE);
  await page.locator('.todo', { hasText: 'Lớp chưa có quyền học' }).click();
  await page.getByRole('heading', { level: 2, name: /12A2/ }).waitFor();
  assert.equal(await page.getByRole('tab', { selected: true }).textContent(), 'Quyền học (0)');
  await page.goBack();
  await page.locator('.todo', { hasText: 'Đề, bài chưa mở' }).click();
  assert.equal(await page.getByLabel('Môn').inputValue(), 'vat-ly');
  await page.goBack();
  const subject = page.locator('.subject-row', { hasText: 'Vật lý' });
  assert.equal(await subject.getByText('Sẵn sàng dùng').count(), 0);
  await subject.locator('summary').focus();
  await page.keyboard.press('Enter');
  await subject.getByText('Sẵn sàng dùng').waitFor();
  assert.deepEqual(await touch(page), { small: [], overflow: false });

  await page.goto(`${origin}/admin/#tai-khoan`);
  assert.equal(await page.getByRole('button', { name: 'Khóa tài khoản' }).count(), 0, 'thao tác chỉ có trong khung chi tiết');
  await page.getByRole('button', { name: 'Quản lý Bùi Quang Nam' }).click();
  const sheet = page.getByRole('dialog', { name: 'Quản lý Bùi Quang Nam' });
  await sheet.getByRole('button', { name: 'Khóa tài khoản' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Đồng ý' }).click();
  await sheet.getByText('Đang khóa').waitFor();
  assert.deepEqual(await touch(page), { small: [], overflow: false });
  await sheet.getByRole('button', { name: 'Mở lại' }).click();
  await sheet.getByText('Hoạt động').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('tr', { hasText: 'Bùi Quang Nam' }).getByText('Hoạt động').waitFor();
});

test('góc học tập: Trang chủ có việc nên làm, mọi #hash cũ tới đúng mục, nút cuối trang không bị thanh dưới che', async () => {
  const page = await open('/hoc-tap.html', STUDENT, PHONE);
  await page.locator('.task-panel').getByRole('button', { name: 'Làm tiếp' }).waitFor();
  assert.equal(await page.locator('.next-step').count(), 0, 'bài đang làm dở là bài được giao thì không nhắc hai lần');
  for (const [hash, title, item] of [['hom-nay', /^Chào /, 'Trang chủ'], ['bai-duoc-giao', /^Chào /, 'Trang chủ'], ['mon-dang-hoc', 'Môn học', 'Môn học'], ['luyen-de', 'Luyện đề', 'Luyện đề'], ['tien-do', 'Chăm học', 'Chăm học'], ['bai-da-lam', 'Chăm học', 'Chăm học'], ['cham-hoc', 'Chăm học', 'Chăm học'],
    ['ma-hoc', 'Trang cá nhân', null], ['dau-vao', 'Trang cá nhân', null], ['bao-loi', 'Trang cá nhân', null], ['ca-nhan', 'Trang cá nhân', null], ['khong-co', /^Chào /, 'Trang chủ']]) {
    await page.goto(`${origin}/hoc-tap.html#${hash}`);
    await page.getByRole('heading', { level: 1, name: title }).waitFor();
    assert.deepEqual(await menu(page, 'Học sinh').locator('[aria-current=page] span').allTextContents(), item ? [item] : [], hash);
    assert.deepEqual(await touch(page), { small: [], overflow: false }, hash);
  }
  await page.goto(`${origin}/hoc-tap.html#ma-hoc`);
  await page.getByLabel('Mã học').waitFor();
  assert.ok(await page.evaluate(() => {
    scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
    return document.querySelector('.app-foot').getBoundingClientRect().bottom <= document.querySelector('.app-nav').getBoundingClientRect().top + 1;
  }), 'cuối trang nằm trên thanh dưới');
});

test('góc học tập: chưa có mã thì ô nhập mã và đề miễn phí nằm trên cùng', async () => {
  const page = await open('/hoc-tap.html', NEWCOMER, PHONE);
  const order = await page.locator('.study-stack .panel').evaluateAll((nodes) => nodes.map((node) => node.id));
  assert.deepEqual(order.slice(0, 2), ['nhap-ma', 'de-mien-phi']);
  assert.ok(await page.getByLabel('Mã học').isVisible());
  assert.equal(await page.locator('#de-mien-phi .subject-offer').count(), 3);
  assert.deepEqual(await touch(page), { small: [], overflow: false });
  await page.goto(`${origin}/hoc-tap.html#tien-do`);
  await page.getByText('Chưa có lượt làm').waitFor();
});

test('giáo viên: số đầu trang, học sinh cần quan tâm có lý do, bảng điểm giữ cột tên khi cuộn', async () => {
  const page = await open('/teacher/', TEACHER, PHONE);
  await page.locator('.tile').first().waitFor();
  assert.deepEqual(await page.locator('.tile dt').allTextContents(), ['Sĩ số', 'Đã làm bài', 'Bài sắp hết hạn', 'Chưa làm bài']);
  assert.deepEqual(await page.locator('.tile__value').allTextContents(), ['10', '8/10', '2', '2']);
  await page.locator('.attention').getByText('Chưa làm bài').first().waitFor();
  await page.locator('.attention').getByText('Đề Toán giả số 3').first().waitFor();
  const region = page.getByRole('region', { name: /Bảng điểm/ });
  const name = region.locator('tbody th').first();
  const before = (await name.boundingBox()).x;
  await region.focus();
  await region.evaluate((node) => { node.scrollLeft = 200; });
  assert.ok(await region.evaluate((node) => node.scrollLeft) > 50);
  assert.ok(Math.abs((await name.boundingBox()).x - before) < 2, 'cột tên đứng yên');
  assert.ok(await region.locator('[data-band=low]').count() > 0);
  assert.deepEqual(await touch(page), { small: [], overflow: false });
  await page.getByRole('button', { name: /^Xem bài làm của/ }).first().click();
  assert.equal(await page.locator('.student[open]').count(), 1);
});
