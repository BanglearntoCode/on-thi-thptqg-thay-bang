/** Nội dung đã chuẩn hóa trên trình duyệt thật: bảng, hình cắt riêng, vectơ, sửa bảng, duyệt cả đề. Gói Vật lý giả. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { createDatabase } from '../../supabase/tests/database.mjs';
import { createDevServer } from '../../tools/dev-server.mjs';
import { readRelease } from '../../tools/import-release.mjs';
import { id, writePhysicsPackage } from '../fixtures/physics-package.mjs';
import { writeReleasePackage } from '../fixtures/release-package.mjs';
import { ADMIN, BACKEND, createBankBackend } from './bank-backend.mjs';

let server; let browser; let origin; let backend; let page;

before(async () => {
  const { db } = await createDatabase();
  backend = await createBankBackend({ db, content: readRelease(writeReleasePackage(writePhysicsPackage())) });
  server = createDevServer(undefined, BACKEND);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  context.setDefaultTimeout(8000);
  await backend.connect(context, ADMIN);
  page = await context.newPage();
});
after(async () => { await browser?.close(); server?.close(); });

const go = async (path) => { await page.goto(origin + path); await page.locator('main h1').first().waitFor(); };

test('sửa câu có bảng: bảng còn nguyên khi mở ô sửa, thêm hàng thì xem trước và lưu được', async () => {
  await go(`/admin/cau-hoi.html?ma=${id(1, 1)}`);
  await page.locator('.admin-side .sheet table td', { hasText: '360' }).waitFor();
  await page.keyboard.press('e');
  const stem = page.getByLabel('Đề bài');
  assert.match(await stem.inputValue(), /\| Lần đo \| \$t\$ \(s\) \|\n\|---\|---\|\n\| 1 \| 180 \|/);
  await stem.fill(`${await stem.inputValue()}\n| 3 | 540 |\nCho vectơ $\\vec{B}$`);
  await page.locator('.preview table td', { hasText: '540' }).waitFor();
  const arrow = page.locator('.preview .accent-body svg');
  await arrow.waitFor();
  assert.ok((await arrow.boundingBox()).width > 3, 'mũi tên vectơ phải hiện');
  await page.keyboard.press('Control+s');
  await page.getByText('phiên bản 2').first().waitFor();
  assert.equal((await backend.rpc(ADMIN, 'admin_question', { p_question: id(1, 1) })).stem[1].rows.length, 3);
});

test('duyệt cả đề một lần: báo đúng số câu, hỏi lại, câu có cờ vẫn để riêng', async () => {
  await go('/admin/bai.html?ma=VL26-02');
  await page.getByRole('button', { name: 'Duyệt 26 câu này một lần' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Duyệt', exact: true }).click();
  await page.getByRole('heading', { name: '2 câu chưa sẵn sàng' }).waitFor();
  assert.equal(await page.getByRole('button', { name: /câu này một lần/ }).count(), 0);
});

test('phòng thi trên điện thoại: bảng và hình nằm gọn trong màn hình', async () => {
  await page.setViewportSize({ width: 360, height: 740 });
  const attempt = await backend.rpc(ADMIN, 'start_attempt', { p_exam: 'VL26-02', p_client_id: crypto.randomUUID(), p_preview: true });
  await go(`/lam-bai.html?luot=${attempt}`);
  await page.locator('.player__main table').waitFor();
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  assert.ok(await fits());
  for (let step = 0; step < 2; step += 1) await page.getByRole('button', { name: 'Câu tiếp' }).click();
  await page.locator('figure figcaption', { hasText: 'Hình 1' }).waitFor();
  await page.locator('.crop--figure img').waitFor({ state: 'attached' });
  assert.ok(await fits());
  assert.equal(await page.getByText('Vuốt ngang để xem hết').count(), 0);
});

test('thay câu trong đề nháp rồi trả lại câu cũ', async () => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await go(`/admin/cau-hoi.html?ma=${id(2, 5)}`);
  await page.getByText(/^Thay câu này trong đề/).click();
  await page.locator('.unit input').first().check();
  await page.getByRole('button', { name: 'Thay câu', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Đồng ý' }).click();
  await page.getByText('Cần ghi lý do thay câu').waitFor();
  await page.getByLabel('Lý do thay').fill('Thử thay câu');
  await page.getByRole('button', { name: 'Thay câu', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Đồng ý' }).click();
  await page.waitForURL((url) => !String(url).includes(id(2, 5)));
  await go('/admin/bai.html?ma=VL26-02');
  await page.getByText('Đề đang có 1 câu đã thay.').waitFor();
  await page.getByRole('button', { name: 'Trả lại các câu cũ' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Đồng ý' }).click();
  await page.getByText('Đề đang có 1 câu đã thay.').waitFor({ state: 'detached' });
  assert.ok((await backend.rpc(ADMIN, 'admin_exam', { p_exam: 'VL26-02' })).items.includes(id(2, 5)));
});
