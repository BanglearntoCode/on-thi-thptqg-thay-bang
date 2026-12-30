/** Menu học sinh theo môn đã chọn: dải nhắc, đổi môn, mục tiêu, Luyện đề lọc theo môn, bài được giao đếm trên menu, đổi môn không mất bài làm. */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { after, afterEach, before, test } from 'node:test';
import { chromium } from 'playwright';
import { createDevServer } from '../../tools/dev-server.mjs';
import { createDemo, STUDENT } from './demo-data.mjs';
import { BACKEND } from './reading-backend.mjs';

const SHOTS = process.env.ANH;
const errors = [];
let demo; let server; let origin; let browser; let context;

async function open(address, viewport = { width: 360, height: 740 }) {
  context = await browser.newContext({ viewport });
  context.setDefaultTimeout(8000);
  await demo.connect(context, STUDENT);
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(`${page.url()} ${error.message}`));
  await page.goto(origin + address);
  await page.locator('main h1').first().waitFor();
  return page;
}
const fits = async (page, name) => {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} bị tràn ngang`);
  if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true }); }
};
const go = async (page, hash, title) => { await page.goto(`${origin}/hoc-tap.html#${hash}`); await page.getByRole('heading', { level: 1, name: title }).waitFor(); };
const cards = (page) => page.locator('.study-stack > .subject-grid > .subject-card').evaluateAll((nodes) => nodes.map((node) => node.dataset.subject));
async function pick(page, first, second) {
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('heading', { name: 'Bạn thi khối nào?' }).waitFor();
  await dialog.getByLabel('Môn tự chọn 1').selectOption(first);
  await dialog.getByLabel('Môn tự chọn 2').selectOption(second);
  await dialog.getByRole('button', { name: 'Lưu môn thi' }).click();
  await page.getByText('Đã lưu môn thi.').waitFor();
}

before(async () => {
  demo = await createDemo();
  server = createDevServer(undefined, BACKEND);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
afterEach(async () => { await context?.close(); assert.deepEqual(errors.splice(0), []); });
after(async () => { await browser?.close(); server?.close(); });

test('học sinh cũ: dải nhắc gợi ý môn, đổi môn đổi danh sách, bài đã làm còn nguyên, mục tiêu hiện ở Môn học', async () => {
  await demo.rows('delete from private.study_choices where student_id = $1', [STUDENT]);
  const page = await open('/hoc-tap.html');
  const count = async () => (await demo.rows('select count(*)::int as n from private.study_attempts where user_id = $1', [STUDENT]))[0].n;
  const before = await count();
  await fits(page, 'gd04-trang-chu-360');
  await page.locator('.choice-strip').getByRole('button', { name: 'Chọn môn thi' }).click();
  await pick(page, 'hoa-hoc', 'vat-ly');
  await page.getByRole('heading', { level: 1, name: 'Trang cá nhân' }).waitFor();
  await go(page, 'mon-dang-hoc', 'Môn học');
  assert.deepEqual((await cards(page)).slice(0, 3), ['toan', 'vat-ly', 'hoa-hoc']);
  assert.equal(await page.locator('.choice-strip').count(), 0);
  await go(page, 'ca-nhan', 'Trang cá nhân');
  await page.getByRole('button', { name: 'Đổi khối và môn' }).click();
  await pick(page, 'vat-ly', 'tieng-anh');
  await page.getByLabel('Điểm Vật lý').fill('8,5'.replace(',', '.'));
  await page.getByLabel('Số phút học mỗi ngày').fill('5');
  await page.getByRole('button', { name: 'Lưu mục tiêu' }).click();
  await page.getByText('Số phút học mỗi ngày từ 10 đến 300').waitFor();
  await page.getByLabel('Số phút học mỗi ngày').fill('60');
  await page.getByRole('button', { name: 'Lưu mục tiêu' }).click();
  await page.getByText('Đã lưu mục tiêu.').waitFor();
  await fits(page, 'gd04-ca-nhan-360');
  await go(page, 'mon-dang-hoc', 'Môn học');
  assert.ok((await cards(page)).includes('tieng-anh'));
  assert.ok(!(await cards(page)).includes('hoa-hoc'));
  await page.locator('[data-subject=vat-ly]').getByText(/Mục tiêu 8,5/).waitFor();
  await fits(page, 'gd04-mon-hoc-360');
  await page.getByText('Xem tất cả môn').click();
  await page.getByRole('link', { name: 'Hóa học' }).first().waitFor();
  assert.equal(await count(), before);
  await page.reload();
  await page.getByRole('heading', { level: 1, name: 'Môn học' }).waitFor();
  assert.ok((await cards(page)).includes('tieng-anh'), 'tải lại vẫn giữ lựa chọn');
});

test('Luyện đề: lọc theo môn của mình ở cả hai kho đề, lọc trạng thái, đổi môn nhanh thì chỉ hiện môn cuối', async () => {
  const page = await open('/hoc-tap.html?mon=toan#luyen-de', { width: 1366, height: 800 });
  const picker = page.getByRole('group', { name: 'Chọn môn' });
  await page.locator('.exam-panel .row').first().waitFor();
  await page.getByLabel('Lọc theo tiến độ').selectOption('done');
  assert.match(page.url(), /loc=done/);
  await fits(page, 'gd04-luyen-de-1366');
  await picker.getByRole('button', { name: 'Tiếng Anh' }).click();
  await picker.getByRole('button', { name: 'Vật lý' }).click();
  await page.locator('.exam-panel :is(.tabs, .alert, .empty)').first().waitFor();
  assert.match(page.url(), /mon=vat-ly/);
  assert.doesNotMatch(page.url(), /loc=/);
  await fits(page, 'gd04-luyen-de-ly-1366');
  await picker.getByRole('button', { name: 'Xem tất cả môn' }).click();
  await picker.getByRole('button', { name: 'Địa lý' }).click();
  await page.locator('.exam-panel :is(.empty, .row, .alert)').first().waitFor();
});

test('bài được giao đứng đầu Trang chủ và có số đếm trên menu, kể cả ở trang Câu sai', async () => {
  const page = await open('/hoc-tap.html');
  const waiting = await page.locator('.task-panel > .row-list > .row').count();
  assert.ok(waiting > 0);
  assert.equal(await page.locator('.study-stack > *').first().getAttribute('id'), 'bai-duoc-giao');
  const badge = page.getByRole('navigation', { name: 'Menu Học sinh' }).locator('.app-nav__count');
  assert.equal(await badge.textContent(), String(waiting));
  await page.goto(`${origin}/so-cau-sai.html`);
  await badge.waitFor();
  assert.equal(await badge.textContent(), String(waiting));
});
