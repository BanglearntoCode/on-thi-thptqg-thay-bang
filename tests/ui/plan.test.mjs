/** Lộ trình tới ngày thi trên trình duyệt: dải ở khối đầu trang chủ, trang lộ trình, dời chuyên đề, quản trị đổi ngày thi, và khi kỳ thi đã bắt đầu. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { createDevServer } from '../../tools/dev-server.mjs';
import { ADMIN, createDemo, NEWCOMER, STUDENT } from './demo-data.mjs';
import { BACKEND } from './reading-backend.mjs';

let browser; let server; let origin; let demo;
before(async () => {
  demo = await createDemo();
  server = createDevServer(undefined, BACKEND);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
after(async () => { await browser.close(); server.close(); await demo.db.close(); });
async function open(user, address, width = 360) {
  const context = await browser.newContext({ viewport: { width, height: 800 } });
  await demo.connect(context, user);
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.errors = [];
  page.on('pageerror', (error) => page.errors.push(error.message));
  await page.goto(origin + address);
  return page;
}
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test('trang chủ: việc của tuần nằm trong khối có số ngày đếm ngược, chỉ một chỗ đếm ngược', async () => {
  for (const width of [360, 768, 1366]) {
    const page = await open(STUDENT, '/', width);
    const strip = page.locator('#dau-vao .week-strip');
    await strip.getByRole('progressbar').waitFor();
    assert.match(await strip.innerText(), /Xong 0\/\d việc/);
    assert.ok(await strip.locator('li').count() <= 3);
    assert.equal(await page.getByText(/tới kỳ thi tốt nghiệp/).count(), 1);
    assert.ok(await fits(page), `${width}`);
    await strip.getByRole('link', { name: 'Xem lộ trình' }).click();
    await page.getByRole('heading', { name: 'Lộ trình tới ngày thi' }).waitFor();
    assert.ok(await fits(page), `lộ trình ${width}`);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  }
});

test('trang lộ trình: tuần này mở sẵn, dời một chuyên đề sang tuần sau nữa rồi bỏ dời', async () => {
  const page = await open(STUDENT, '/lo-trinh.html');
  const weeks = page.locator('.plan-week');
  await weeks.first().waitFor();
  assert.deepEqual([await weeks.first().getAttribute('open'), await weeks.nth(1).getAttribute('open')], ['', null]);
  const item = weeks.first().locator('.plan-item[data-topic]').first();
  const topic = await item.getAttribute('data-topic');
  await item.getByRole('button', { name: /Dời/ }).click();
  await page.getByLabel('Học vào').selectOption({ index: 2 });
  await page.getByRole('dialog').getByRole('button', { name: 'Dời', exact: true }).click();
  await page.locator('dialog').waitFor({ state: 'detached' });
  assert.equal(await weeks.first().locator(`[data-topic="${topic}"]`).count(), 0);
  assert.equal(await weeks.nth(2).locator(`[data-topic="${topic}"]`).count(), 1);
  await weeks.nth(2).locator('summary').click();
  await weeks.nth(2).locator(`[data-topic="${topic}"]`).getByRole('button', { name: /Dời/ }).click();
  await page.getByRole('button', { name: 'Bỏ dời' }).click();
  await page.locator('dialog').waitFor({ state: 'detached' });
  assert.equal(await weeks.first().locator(`[data-topic="${topic}"]`).count(), 1);
  const small = await page.locator('.plan-week[open] :is(a, button), .plan-week summary').evaluateAll((list) => list.filter((node) => node.checkVisibility() && node.getBoundingClientRect().height < 44).map((node) => node.textContent));
  assert.deepEqual(small, []);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('chưa chọn môn thì mời chọn môn', async () => {
  const page = await open(NEWCOMER, '/lo-trinh.html');
  await page.getByRole('link', { name: 'Chọn môn thi' }).waitFor();
  await page.context().close();
});

test('quản trị đổi ngày thi: trang chủ và mốc sắp tới đổi theo; tới ngày thi thì phần đếm ngược và việc của tuần tự ẩn', async () => {
  const admin = await open(ADMIN, '/admin/#tin', 1366);
  await admin.locator('#ngay-thi summary').click();
  await admin.getByLabel('Ngày thi đầu').fill('2027-06-20');
  await admin.getByLabel('Ngày thi cuối').fill('2027-06-21');
  await admin.getByLabel('Mức chắc chắn').selectOption('true');
  await admin.getByRole('button', { name: 'Lưu ngày thi' }).click();
  await admin.getByText('Đã lưu: 20/06/2027, chính thức.').waitFor();
  const guest = await open(null, '/');
  await guest.locator('#dem-ngay', { hasText: 'ngày 20/06/2027' }).waitFor();
  await guest.goto(`${origin}/tin.html`);
  assert.match(await guest.locator('#moc-sap-toi li').last().innerText(), /20\/06[\s\S]*Thi tốt nghiệp THPT/);
  await demo.rows('update private.exam_day set starts_on = private.today(), ends_on = private.today() + 1');
  const page = await open(STUDENT, '/');
  await page.locator('.next-step').waitFor();
  await page.waitForLoadState('networkidle');
  assert.deepEqual([await page.locator('#dem-ngay').isVisible(), await page.locator('.week-strip').count()], [false, 0]);
  await page.goto(`${origin}/lo-trinh.html`);
  await page.getByText('Kỳ thi đã bắt đầu').waitFor();
  for (const item of [admin, guest, page]) { assert.deepEqual(item.errors, []); await item.context().close(); }
});
