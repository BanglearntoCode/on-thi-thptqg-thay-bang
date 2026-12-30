/**
 * Chụp ảnh các trang chính ở 360, 768 và 1366px bằng dữ liệu giả.
 *   node tests/ui/shots.mjs <thư mục lưu ảnh> [từ khóa lọc tên] [thư mục public khác, để chụp bản cũ]
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { createDevServer } from '../../tools/dev-server.mjs';
import { ADMIN, createDemo, NEWCOMER, STUDENT, TEACHER } from './demo-data.mjs';
import { BACKEND } from './reading-backend.mjs';

const [folder, filter = '', root] = process.argv.slice(2);
const SIZES = [[360, 780], [768, 1024], [1366, 800]];
export const PAGES = [
  ['trang-chu-khach', '/', null], ['trang-chu-hoc-sinh', '/', STUDENT], ['trang-tin', '/tin.html', null], ['mon-toan-khach', '/mon/toan', null], ['mon-toan-hoc-sinh', '/mon/toan', STUDENT], ['dang-nhap', '/dang-nhap.html', null],
  ['lam-thu-vat-ly', '/lam-thu.html?mon=vat-ly', null], ['lam-thu-tieng-anh', '/lam-thu.html?mon=tieng-anh', null],
  ['lo-trinh', '/lo-trinh.html', STUDENT], ['quan-tri-tin', '/admin/#tin', ADMIN], ['goc-hoc-tap', '/hoc-tap.html', STUDENT], ['goc-hoc-tap-chua-ma', '/hoc-tap.html', NEWCOMER],
  ['quan-tri-tong-quan', '/admin/#tong-quan', ADMIN], ['quan-tri-hoc-lieu', '/admin/#quan-ly', ADMIN], ['quan-tri-tai-khoan', '/admin/#tai-khoan', ADMIN], ['quan-tri-lop', '/admin/#lop', ADMIN], ['quan-tri-bao-loi', '/admin/#bao-loi', ADMIN],
  ['quan-tri-sao-luu', '/admin/#sao-luu', ADMIN], ['giao-vien', '/teacher/', TEACHER], ['giao-vien-giao-bai', '/teacher/#giao-bai', TEACHER],
];

const demo = await createDemo();
const server = createDevServer(root, BACKEND);
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
mkdirSync(folder, { recursive: true });
for (const [name, address, user] of PAGES.filter(([name]) => new RegExp(filter).test(name))) {
  for (const [width, height] of SIZES) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 });
    await demo.connect(context, user);
    const page = await context.newPage();
    page.on('pageerror', (error) => console.log(`${name} ${width}: ${error.message}`));
    const response = await page.goto(origin + address);
    if (response.status() === 404) { console.log(`${name}: bản này chưa có trang`); await context.close(); break; }
    await page.waitForLoadState('networkidle');
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) console.log(`${name} ${width}: tràn ngang`);
    await page.screenshot({ path: path.join(folder, `${name}-${width}.png`), fullPage: false });
    await page.screenshot({ path: path.join(folder, `${name}-${width}-ca-trang.png`), fullPage: true });
    await context.close();
  }
}
await browser.close();
server.close();
await demo.db.close();
