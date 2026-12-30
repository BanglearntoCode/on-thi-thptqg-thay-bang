/** Mục Sao lưu trong trang Quản trị: tạo khóa, kiểm tra lại tệp, hiện mã một lần, chép mã. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { createDevServer } from '../../tools/dev-server.mjs';
import { ADMIN, createDemo } from './demo-data.mjs';
import { BACKEND } from './reading-backend.mjs';

let server; let browser; let origin; let demo; let page; const errors = [];
before(async () => {
  demo = await createDemo();
  server = createDevServer(undefined, BACKEND);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, permissions: ['clipboard-read', 'clipboard-write'] });
  context.setDefaultTimeout(8000);
  await demo.connect(context, ADMIN);
  page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
});
after(async () => { await browser?.close(); server?.close(); await demo?.db.close(); });

test('chưa thiết lập thì trang Tổng quan nhắc và dẫn tới mục Sao lưu', async () => {
  await page.goto(`${origin}/admin/#tong-quan`);
  await page.getByRole('link', { name: /Chưa thiết lập sao lưu/ }).click();
  await page.getByText('Chưa có bản sao lưu nào trên Google Drive.').waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
});

test('chỉ kích hoạt khi chọn lại đúng tệp khóa; mã hiện một lần, máy chủ chỉ có dấu băm', async () => {
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Tạo khóa và tải tệp về' }).click()]);
  const text = readFileSync(await file.path(), 'utf8');
  const input = page.getByLabel('Chọn lại tệp vừa tải để kiểm tra');
  await input.setInputFiles({ name: 'khac.json', mimeType: 'application/json', buffer: Buffer.from(text.replace(/"mark": "./, '"mark": "z')) });
  await page.getByText('Đây không phải tệp vừa tải').waitFor();
  assert.equal((await demo.rows('select count(*)::int as n from private.backup_key'))[0].n, 0);
  await input.setInputFiles({ name: 'khoa.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await page.getByRole('button', { name: 'Dùng khóa này' }).click();
  const code = await page.locator('.backup-code').textContent();
  const [saved] = await demo.rows('select * from private.backup_key');
  assert.equal(saved.code_hash, createHash('sha256').update(code).digest('hex'));
  assert.equal(JSON.stringify(saved).includes(code), false);
  assert.equal(JSON.stringify(saved).includes(JSON.parse(text).private_key), false);
  await page.getByRole('button', { name: 'Đã nhập xong, ẩn mã' }).click();
  await page.getByText('Đang chờ bản đầu tiên').waitFor();
  assert.equal(await page.locator('.backup-code').count(), 0);
});

test('chép mã: có đúng địa chỉ máy chủ, không có mã truy cập', async () => {
  await page.getByRole('button', { name: 'Chép mã', exact: true }).click();
  await page.getByRole('button', { name: 'Đã chép' }).waitFor();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  assert.ok(text.includes(`${BACKEND.url}/functions/v1/sao-luu`));
  assert.equal(text.includes('__DIA_CHI__'), false);
  await page.getByRole('button', { name: 'Chép tệp kê khai' }).click();
  await page.waitForFunction(async () => (await navigator.clipboard.readText()).includes('oauthScopes'));
  const manifest = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
  assert.equal(manifest.oauthScopes.some((scope) => scope.endsWith('/auth/drive')), false);
  assert.deepEqual(errors, []);
});
