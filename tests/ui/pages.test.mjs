/** Kiểm thử giao diện trên trình duyệt thật. Lần đầu cần chạy: npm run test:ui:install */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { SUBJECTS } from '../../public/assets/js/config/subjects.js';
import { createDevServer } from '../../tools/dev-server.mjs';

const VIEWPORTS = [
  { name: 'điện thoại nhỏ', width: 320, height: 640 },
  { name: 'điện thoại', width: 390, height: 844 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'PC', width: 1440, height: 900 },
];
const PAGES = ['/', '/tin.html', '/cau-truc-de.html', ...SUBJECTS.map(({ code }) => `/mon-hoc.html?mon=${code}`), '/mon-hoc.html?mon=khong-co', '/quyen-rieng-tu.html', '/goi-hoc.html', '/admin/', '/teacher/'];

let server;
let browser;
let origin;

before(async () => {
  server = createDevServer(undefined, null); // không gọi máy chủ thật khi kiểm thử
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
});

/** Mở trang và gom mọi lỗi: JavaScript, console, CSP, tệp không tải được, yêu cầu ra ngoài. */
async function open(url, viewport = VIEWPORTS[3]) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on('pageerror', (error) => errors.push(`JavaScript: ${error.message}`));
  page.on('console', (message) => message.type() === 'error' && errors.push(`console: ${message.text()}`));
  page.on('response', (response) => response.status() >= 400 && errors.push(`${response.status()} ${response.url()}`));
  page.on('request', (request) => !request.url().startsWith(origin) && errors.push(`yêu cầu ra ngoài: ${request.url()}`));
  await page.goto(origin + url, { waitUntil: 'networkidle' });
  return { page, errors };
}

for (const viewport of VIEWPORTS) {
  test(`mọi trang không lỗi và không tràn ngang trên ${viewport.name} (${viewport.width}px)`, async () => {
    for (const url of PAGES) {
      const { page, errors } = await open(url, viewport);
      assert.deepEqual(errors, [], url);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${url} bị tràn ngang`);
      assert.equal(await page.locator('h1').count(), 1, `${url} phải có đúng một h1`);
      await page.close();
    }
  });
}

test('trang chủ hiển thị đủ mười môn từ cấu hình, môn chưa có học liệu nằm trong danh sách gọn', async () => {
  const { page } = await open('/');
  const links = page.locator('#subject-more .subject-link');
  assert.deepEqual(await links.allTextContents(), SUBJECTS.map(({ name, shortName }) => shortName ?? name));
  assert.equal(await page.locator('#subject-list .subject-tile').count(), 0);
  await links.first().click();
  await page.waitForURL(/mon-hoc\.html\?mon=toan$/);
  assert.equal(await page.locator('h1').textContent(), 'Toán');
  await page.getByText('Học liệu môn này đang được chuẩn bị').waitFor();
  await page.close();
});

test('trang môn học dùng chung template, icon hiển thị được', async () => {
  for (const { code, name } of SUBJECTS) {
    const { page } = await open(`/mon-hoc.html?mon=${code}`);
    assert.equal(await page.locator('h1').textContent(), name);
    assert.ok((await page.title()).startsWith(name));
    const box = await page.locator('.subject-hero use').evaluate((node) => node.getBBox().width);
    assert.ok(box > 0, `${code}: icon trống`);
    await page.close();
  }
});

test('mã môn lạ báo không tìm thấy, và không chèn được HTML', async () => {
  const { page, errors } = await open(`/mon-hoc.html?mon=${encodeURIComponent('<img src=x onerror=alert(1)>')}`);
  assert.equal(await page.locator('h1').textContent(), 'Không tìm thấy môn học này');
  assert.equal(await page.locator('main img').count(), 0);
  assert.deepEqual(errors, []);
  await page.close();
});

test('menu: tin tuyển sinh thay cấu trúc đề; trang cấu trúc đề còn ở chân trang và trang môn', async () => {
  const { page } = await open('/');
  assert.deepEqual((await page.locator('#site-nav a').allTextContents()).slice(0, 3), ['Môn học', 'Tin tuyển sinh', 'Gói học']);
  assert.equal(await page.locator('main a[href*="cau-truc-de"]').count(), 0);
  await page.locator('#site-footer').getByRole('link', { name: 'Cấu trúc đề thi' }).click();
  await page.waitForURL(/cau-truc-de/);
  await page.locator('#exam-panel strong').waitFor();
  await page.locator('#site-nav').getByRole('link', { name: 'Tin tuyển sinh' }).click();
  await page.waitForURL(/tin\.html$/);
  await page.getByText('Chưa có tin nào').waitFor();
  await page.goto(`${origin}/mon-hoc.html?mon=toan`);
  assert.equal(await page.getByRole('heading', { name: 'Cấu trúc đề thi' }).count(), 1);
  assert.equal(await page.locator('main a[href*="cau-truc-de"]').count(), 1);
  await page.close();
});

test('liên kết cũ #thi-thu tới trang cấu trúc đề, chọn môn thì cấu trúc đổi theo', async () => {
  const { page } = await open('/#thi-thu');
  await page.waitForURL(/cau-truc-de/);
  await page.locator('#exam-panel strong').waitFor();
  assert.match(await page.locator('#exam-panel').textContent(), /90 phút/);
  await page.locator('#exam-picker button', { hasText: 'Tiếng Anh' }).click();
  assert.match(await page.locator('#exam-panel').textContent(), /50 phút cho 40 câu/);
  assert.equal(await page.locator('#exam-picker [aria-pressed="true"]').textContent(), 'Tiếng Anh');
  await page.close();
});

test('menu trên điện thoại mở, đóng bằng nút và phím Escape', async () => {
  const { page } = await open('/', VIEWPORTS[1]);
  const nav = page.locator('#site-nav');
  assert.equal(await nav.isVisible(), false);
  await page.locator('.nav-toggle').click();
  assert.equal(await nav.isVisible(), true);
  await page.keyboard.press('Escape');
  assert.equal(await nav.isVisible(), false);
  await page.close();
});
