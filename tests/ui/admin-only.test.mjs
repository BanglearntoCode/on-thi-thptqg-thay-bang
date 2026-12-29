/** Đề chỉ quản trị viên trên trình duyệt thật: nhãn, mở cả môn, học sinh có quyền không thấy và bị chặn khi có đường dẫn. Dữ liệu giả. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { createDatabase } from '../../supabase/tests/database.mjs';
import { createDevServer } from '../../tools/dev-server.mjs';
import { readPhysicsPackage } from '../../tools/import-physics.mjs';
import { writePhysicsPackage } from '../fixtures/physics-package.mjs';
import { ADMIN, BACKEND, createBankBackend, STUDENT } from './bank-backend.mjs';

const COURSE = 'vat-ly-2026';
const NOTE = 'Duyệt cả loạt theo quyết định của thầy, chưa có người soát từng câu';
let server; let browser; let origin; let backend;
const errors = [];

async function open(userId, path, viewport = { width: 1280, height: 860 }) {
  const context = await browser.newContext({ viewport });
  context.setDefaultTimeout(8000);
  const network = await backend.connect(context, userId);
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(`${page.url()} ${error.message}`));
  await page.goto(origin + path);
  await page.locator('main h1').first().waitFor();
  return { page, network, close: () => context.close() };
}
const fits = async (page) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${page.url()} tràn ngang`);

before(async () => {
  const { db } = await createDatabase();
  const { packageDir, reviewDir } = writePhysicsPackage();
  backend = await createBankBackend({ db, content: readPhysicsPackage(packageDir, reviewDir) });
  await backend.rows('update private.source_documents set rights_confirmed_at = now()');
  await backend.rows('update private.review_issues set resolved_at = now()');
  await backend.rows('update private.exam_notes set confirmed_at = now()');
  await backend.rows("select private.batch_approve_standard('kin', $1, array['VL26-01', 'VL26-02'])", [NOTE]);
  const [{ v }] = await backend.rows("select private.batch_restrict_standard('kin', $1, array['VL26-01', 'VL26-02']) as v", [NOTE]);
  assert.equal(v.admin_only.length, 2, JSON.stringify(v));
  await backend.rows("update public.courses set status = 'active' where code = $1", [COURSE]);
  await backend.rows('insert into public.access_rules (student_id, course_id) select $1, id from public.courses where code = $2', [STUDENT, COURSE]);
  server = createDevServer(undefined, BACKEND);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
after(async () => { await browser?.close(); server?.close(); assert.deepEqual(errors, []); });

test('học sinh có quyền: danh sách không có đề, đường dẫn trực tiếp báo không tìm thấy, máy chủ không trả tên đề', async () => {
  const list = await open(STUDENT, `/khoa-hoc.html?khoa=${COURSE}`);
  await list.page.getByText(/Đang hiện|Không có đề nào khớp/).first().waitFor();
  assert.ok(list.network.seen.every(({ body }) => !/VL26-0[12]/.test(body)));
  await list.close();
  const direct = await open(STUDENT, '/lam-bai.html?de=VL26-01');
  await direct.page.getByText('Không tìm thấy bài').first().waitFor();
  await direct.close();
});

test('quản trị: thấy nhãn, làm thử được, xem ghi chú duyệt cả loạt, mở cả môn cho học sinh', async () => {
  const list = await open(ADMIN, `/khoa-hoc.html?khoa=${COURSE}`, { width: 360, height: 740 });
  await list.page.locator('.row', { hasText: 'Chỉ quản trị viên' }).first().waitFor();
  await fits(list.page);
  await list.page.goto(`${origin}/lam-bai.html?de=VL26-01`);
  await list.page.getByText('Chỉ quản trị viên thấy đề này').waitFor();
  await list.page.getByRole('button', { name: 'Làm thử (quản trị)' }).click();
  await list.page.waitForURL(/luot=/);
  await list.close();

  const { page, close } = await open(ADMIN, '/admin/bai.html?ma=VL26-01');
  await page.getByText(NOTE).waitFor();
  await page.goto(`${origin}/admin/#quan-ly`);
  await page.getByLabel('Môn').selectOption('vat-ly');
  await page.getByLabel('Loại').selectOption('exam');
  await page.getByRole('button', { name: 'Chỉ quản trị viên (2)' }).click();
  await page.getByText('Phát hành: chỉ quản trị viên').first().waitFor();
  await page.getByRole('button', { name: 'Mở cả môn (2 mục)' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Mở cho học sinh 2 mục' }).click();
  await page.getByText('2 mục đã mở cho học sinh.').waitFor();
  await close();

  const student = await open(STUDENT, '/lam-bai.html?de=VL26-01');
  await student.page.getByRole('button', { name: 'Bắt đầu làm bài' }).waitFor();
  await student.close();
});
