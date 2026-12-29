/** Trang chủ mới và quản trị tin tuyển sinh trên trình duyệt thật. Hàm SQL thật, dữ liệu giả. */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { after, afterEach, before, test } from 'node:test';
import { chromium } from 'playwright';
import { createDevServer } from '../../tools/dev-server.mjs';
import { BACKEND } from './bank-backend.mjs';
import { ADMIN, createDemo, STUDENT } from './demo-data.mjs';

const SHOTS = process.env.ANH;
const SIZES = { 360: { width: 360, height: 740 }, 768: { width: 768, height: 1024 }, 1366: { width: 1366, height: 768 } };
const contexts = []; const errors = [];
let demo; let server; let origin; let browser;

async function open(address, userId = null, viewport = SIZES[1366], block = null) {
  const context = await browser.newContext({ viewport });
  contexts.push(context);
  context.setDefaultTimeout(8000);
  await demo.connect(context, userId);
  await context.addInitScript(() => localStorage.setItem('on-thi-dau-vao', JSON.stringify({ choice: null, results: {}, snoozedUntil: Date.now() + 1e9 })));
  if (block) await context.route(block, (route) => route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(`${page.url()} ${error.message}`));
  page.on('dialog', () => errors.push('có hộp thoại từ nội dung tin'));
  await page.goto(origin + address);
  await page.locator('main h1').first().waitFor();
  return page;
}
const shot = async (page, name) => {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} bị tràn ngang`);
  if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); }
};
const add = (title, change = {}) => demo.rows(`insert into private.news (title, summary, impact, kind, certainty, source_name, source_url, published_on, checked_on, status, posted_at)
  values ($1, 'Bản tóm tắt giả gồm hai câu để xem bố cục. Câu thứ hai dài thêm một chút cho giống thật.', 'Bạn chưa cần làm gì, tiếp tục ôn theo lịch.', $2, $3, 'Nguồn giả', 'https://example.com/tin', '2026-12-01', '2026-12-20', 'published', now())`, [title, change.kind ?? 'rules', change.certainty ?? 'press']);

before(async () => {
  demo = await createDemo();
  server = createDevServer(undefined, BACKEND);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
afterEach(async () => { for (const context of contexts.splice(0)) await context.close(); assert.deepEqual(errors.splice(0), []); });
after(async () => { await browser?.close(); server?.close(); });

test('chưa có tin: không hiện khung trống, trang chủ vẫn có môn và lối vào', async () => {
  const page = await open('/');
  await page.locator('#subject-list .subject-offer').first().waitFor();
  assert.equal(await page.locator('.news').isVisible(), false);
  assert.match(await page.locator('.countdown').textContent(), /Còn \d+ ngày .*dự kiến/);
  await shot(page, 'trang-chu-khong-tin-1366');
});

test('quản trị soạn tin: thẻ HTML thành chữ, liên kết javascript bị chặn, xem trước, đăng, ghim, gỡ', async () => {
  const page = await open('/admin/#tin', ADMIN);
  await page.getByRole('button', { name: 'Soạn tin mới' }).click();
  await page.getByLabel('Tiêu đề').fill('Lịch thi <img src=x onerror=alert(1)> dự kiến');
  await page.getByLabel('Tóm tắt').fill('Kỳ thi dự kiến diễn ra trong tháng 6. <script>alert(1)</script> Chờ văn bản chính thức.');
  await page.getByLabel('Bạn cần làm gì').fill('Chưa cần làm gì.');
  await page.getByLabel('Mức chắc chắn').selectOption('draft');
  await page.getByLabel('Tên nguồn').fill('Nguồn giả');
  await page.getByLabel('Liên kết nguồn').fill('javascript:alert(1)');
  await page.getByRole('button', { name: 'Lưu bản nháp' }).click();
  await page.getByText('Liên kết nguồn phải bắt đầu bằng https://').waitFor();
  assert.equal(await page.locator('.news-preview a').count(), 0);
  await page.getByLabel('Liên kết nguồn').fill('https://example.com/lich');
  await shot(page, 'soan-tin-1366');
  await page.getByRole('button', { name: 'Lưu bản nháp' }).click();
  const row = page.locator('li[data-news]');
  await row.getByText('Nháp').waitFor();
  const visitor = await open('/');
  await visitor.locator('#subject-list .subject-offer').first().waitFor();
  assert.equal(await visitor.locator('.news-card').count(), 0, 'tin nháp không hiện');
  await row.getByRole('button', { name: 'Đăng tin' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Đồng ý' }).click();
  await row.getByText('Đã đăng').waitFor();
  await row.getByRole('button', { name: 'Ghim' }).click();
  await row.getByText('Đang ghim').waitFor();
  await visitor.reload();
  const card = visitor.locator('.news-card');
  await card.getByRole('heading', { name: 'Lịch thi <img src=x onerror=alert(1)> dự kiến' }).waitFor();
  assert.equal(await card.locator('img, script').count(), 0);
  await card.getByText('Dự thảo, có thể còn thay đổi').waitFor();
  const link = card.getByRole('link', { name: 'Nguồn giả' });
  assert.deepEqual([await link.getAttribute('href'), await link.getAttribute('target'), await link.getAttribute('rel')], ['https://example.com/lich', '_blank', 'noopener noreferrer']);
  await row.getByRole('button', { name: 'Gỡ tin' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Đồng ý' }).click();
  await row.getByText('Đã gỡ').waitFor();
  await visitor.reload();
  await visitor.locator('#subject-list .subject-offer').first().waitFor();
  assert.equal(await visitor.locator('.news-card').count(), 0);
  await demo.rows('delete from private.news');
});

test('nhiều tin: tải 10 tin mỗi lần, lọc theo loại; cuộn tới cuối môn học vẫn thấy và bấm được ở mọi cỡ màn hình', async () => {
  for (let n = 1; n <= 13; n += 1) await add(`Tin giả số ${n} về kỳ thi tốt nghiệp`, { kind: n > 11 ? 'format' : 'rules', certainty: n % 2 ? 'draft' : 'press' });
  for (const [who, user] of [['khach', null], ['hoc-sinh', STUDENT]]) for (const [width, viewport] of Object.entries(SIZES)) {
    const page = await open(user ? '/hoc-tap.html' : '/', user, viewport);
    await page.locator('.news-card').first().waitFor();
    assert.equal(await page.locator('.news-card').count(), 10);
    await shot(page, `trang-chu-${who}-${width}`);
    await page.getByRole('button', { name: 'Xem thêm tin' }).click();
    await page.waitForFunction(() => document.querySelectorAll('.news-card').length === 13);
    assert.equal(await page.getByRole('button', { name: 'Xem thêm tin' }).count(), 0);
    await page.locator('.news-card').last().evaluate((node) => node.scrollIntoView({ block: 'end', behavior: 'instant' }));
    const rail = page.locator('.subject-rail');
    const seen = await rail.evaluate((node) => { const box = node.getBoundingClientRect(); const link = node.querySelector('a'); const at = link.getBoundingClientRect(); return { height: box.height, top: at.top, bottom: at.bottom, hit: link.contains(document.elementFromPoint(at.left + 20, at.top + at.height / 2)) }; });
    assert.ok(seen.hit && seen.top >= 0 && seen.bottom < viewport.height, `${who} ${width}: thẻ môn bị che ${JSON.stringify(seen)}`);
    if (Number(width) < 1000) assert.ok(seen.height <= 64, `hàng môn cao ${seen.height}px`);
    await shot(page, `trang-chu-cuoi-${who}-${width}`);
    await page.getByRole('button', { name: 'Đề và cấu trúc' }).click();
    await page.waitForFunction(() => document.querySelectorAll('.news-card').length === 2);
    await page.getByRole('button', { name: 'Lịch và hạn' }).click();
    await page.getByText('Chưa có tin loại này.').waitFor();
    await rail.getByRole('link').first().click();
    await page.waitForURL(/mon-hoc/);
  }
});

test('trang chủ khi đã đăng nhập: dải Học tiếp một nút, cột môn là môn của mình có tiến độ', async () => {
  const page = await open('/', STUDENT);
  await page.locator('.next-step').getByRole('link').waitFor();
  assert.equal(await page.locator('.next-step a').count(), 1);
  await page.locator('.subject-rail .progress').first().waitFor();
  await shot(page, 'trang-chu-da-dang-nhap-1366');
});

test('máy chủ lỗi phần tin: cột môn và Học tiếp vẫn dùng được, có nút thử lại', async () => {
  const page = await open('/', STUDENT, SIZES[360], /rpc\/news_list/);
  await page.getByText('Chưa tải được tin tuyển sinh.').waitFor();
  await page.locator('.next-step').getByRole('link').waitFor();
  assert.ok(await page.locator('.subject-rail a').count() > 0);
});
