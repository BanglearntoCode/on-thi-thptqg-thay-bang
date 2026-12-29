/** Lớp học trên trình duyệt: nhập danh sách, chuyển lớp, thu hồi quyền, giao bài, học sinh làm bài giao, báo cáo. Hàm SQL thật, dữ liệu giả. */
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { createDevServer } from '../../tools/dev-server.mjs';
import { imageTopic, textExam } from '../fixtures/image-exam.mjs';
import { ADMIN, BACKEND, createReadingBackend, STUDENT } from './reading-backend.mjs';

const [TEACHER, OTHER] = ['f1', 'a2'].map((suffix) => `00000000-0000-0000-0000-0000000000${suffix}`);
const SHOTS = process.env.ANH;
let server; let browser; let origin; let backend;
const errors = [];

async function open(address, userId = ADMIN, viewport = { width: 1280, height: 900 }) {
  const context = await browser.newContext({ viewport, acceptDownloads: true });
  context.setDefaultTimeout(8000);
  await backend.connect(context, userId);
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(`${page.url()} ${error.message}`));
  page.on('console', (message) => message.type() === 'error' && !/Failed to load resource/.test(message.text()) && errors.push(message.text()));
  await page.goto(origin + address);
  await page.locator('main h1').first().waitFor();
  return { page, close: () => context.close() };
}
const fits = async (page, name) => {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} bị tràn ngang`);
  if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true }); }
};
/** Mở một phần của lớp đang xem. */
const part = (page, name) => page.locator('.klass').getByRole('tab', { name }).click();
const accept = (page, name) => page.getByRole('dialog').getByRole('button', { name }).click();

before(async () => {
  backend = await createReadingBackend([], { mathExams: [imageTopic(), textExam('GIAT-03')] });
  await backend.db.exec('alter table auth.users add column email text, add column email_confirmed_at timestamptz');
  await backend.rows('insert into auth.users (id) values ($1), ($2)', [TEACHER, OTHER]);
  for (const [id, name] of [[ADMIN, 'Quản trị'], [STUDENT, 'An'], [OTHER, 'Bình'], [TEACHER, 'Cô Toán']]) {
    await backend.rows('update auth.users set email = $2, email_confirmed_at = now() where id = $1', [id, `${id.slice(-2)}@example.com`]);
    await backend.rows('update public.profiles set full_name = $2 where user_id = $1', [id, name]);
  }
  await backend.rows("insert into public.user_roles (user_id, role) values ($1, 'teacher')", [TEACHER]);
  await backend.rows("update public.courses set status = 'active' where code like 'toan-%'");
  await backend.rows("update private.thpt_answers set review_status = 'ok'");
  await backend.rows("update private.thpt_exams set status = 'published'");
  server = createDevServer(undefined, BACKEND);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  server?.close();
  assert.deepEqual(errors, []);
});

test('quản trị: tạo lớp, cấp cả môn, nhập danh sách có đủ bốn loại dòng, chuyển lớp, lịch sử', async () => {
  const { page, close } = await open('/admin/#lop');
  for (const name of ['Lớp B', 'Lớp A']) {
    await page.getByText('Tạo lớp mới').waitFor();
    if (!(await page.getByLabel('Tên lớp').isVisible())) await page.getByText('Tạo lớp mới').click();
    await page.getByLabel('Tên lớp').fill(name);
    await page.getByRole('button', { name: 'Tạo lớp', exact: true }).click();
    await page.locator('.klass h2', { hasText: name }).waitFor();
  }
  await page.getByLabel('Khóa học hoặc chuyên đề').selectOption({ label: 'Cả môn: Toán' });
  await page.getByLabel('Hết hạn').fill('2099-06-30');
  await page.getByRole('button', { name: 'Cấp quyền' }).click();
  await page.locator('.klass').getByText(/Đến 23:59/).waitFor();
  await part(page, 'Học sinh');
  await page.getByText('Nhập danh sách từ Excel').click();
  const [template] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Tải tệp mẫu' }).click()]);
  assert.match(readFileSync(await template.path(), 'utf8'), /^\uFEFFemail,lop,nam_hoc,chuyen_tu/);
  await page.getByLabel('Hoặc dán danh sách').fill('ten;lop\nAn;Lớp A');
  await page.getByRole('button', { name: 'Xem trước danh sách' }).click();
  await page.getByText('Thiếu cột email').waitFor();
  await page.getByLabel('Hoặc dán danh sách').fill('Email;Lớp\na1@example.com;Lớp A\nA2@example.com;lớp a\na1@example.com;Lớp A\nmoi@example.com;Lớp A\na1@example.com;12Z');
  await page.getByRole('button', { name: 'Xem trước danh sách' }).click();
  await page.getByText('Xem trước, chưa ghi gì: 2 thêm, 0 chuyển lớp, 1 chờ đăng nhập, 1 bỏ qua, 1 lỗi.').waitFor();
  await page.getByText('Được thêm: Cả môn Toán').first().waitFor();
  await fits(page, 'nhap-danh-sach');
  await page.getByRole('button', { name: 'Ghi 3 dòng hợp lệ, bỏ qua dòng lỗi' }).click();
  await page.getByText('Học sinh (2)').waitFor();
  await page.getByText('Đang chờ đăng nhập (1)').waitFor();

  const row = page.locator('.klass tbody tr', { hasText: 'Bình' });
  await row.getByRole('button', { name: 'Chuyển lớp' }).click();
  await page.getByText('Mất: Cả môn Toán').waitFor();
  await page.getByRole('button', { name: 'Ghi 1 dòng' }).click();
  await page.getByText('Học sinh (1)').waitFor();
  await page.getByLabel('Đang xem lớp').selectOption(await page.getByLabel('Đang xem lớp').locator('option', { hasText: 'Lớp B' }).getAttribute('value'));
  await page.locator('.klass tbody tr', { hasText: 'Bình' }).waitFor();
  await part(page, 'Lịch sử');
  await page.getByText('Bình vào lớp Lớp B').waitFor();
  await page.getByLabel('Đang xem lớp').selectOption(await page.getByLabel('Đang xem lớp').locator('option', { hasText: 'Lớp A' }).getAttribute('value'));
  await part(page, 'Giáo viên');
  await page.getByRole('combobox', { name: 'Giáo viên' }).selectOption({ label: 'Cô Toán' });
  await page.getByRole('combobox', { name: 'Môn' }).selectOption('toan');
  await page.getByRole('button', { name: 'Phân công' }).click();
  await page.getByRole('button', { name: 'Cho giao bài' }).click();
  await page.getByText('Xem kết quả và giao bài').waitFor();
  await part(page, 'Quyền học');
  await page.locator('.klass .row', { hasText: 'Cả môn Toán' }).getByRole('button', { name: 'Thu hồi' }).click();
  await page.getByRole('dialog').getByText('1 học sinh đang có quyền này.').waitFor();
  await accept(page, 'Quay lại');
  await page.setViewportSize({ width: 360, height: 740 });
  await fits(page, 'lop-dien-thoai');
  await page.goto(`${origin}/admin/#tai-khoan`);
  await page.reload();
  await page.locator('tbody tr', { hasText: 'a1@example.com' }).getByRole('button', { name: 'Quản lý' }).click();
  await page.getByRole('dialog').getByText('Quyền cấp riêng (0)').waitFor();
  await fits(page, 'tai-khoan-chi-tiet');
  await page.getByText('Lớp Lớp A, đến').waitFor();
  await close();
});

test('giáo viên giao bài có xem trước; học sinh thấy, làm từ mục được giao; báo cáo hiện điểm', async () => {
  const teacher = await open('/teacher/#giao-bai', TEACHER);
  await teacher.page.getByText('Giao bài mới').click();
  await teacher.page.locator('.fold-box select').first().selectOption('reading:exam:GIAT-03');
  await teacher.page.getByLabel('Lời dặn').fill('Làm trước tối thứ sáu');
  await teacher.page.getByRole('button', { name: 'Xem trước và giao' }).click();
  await teacher.page.getByRole('dialog').getByText('Mọi học sinh trong lớp đều làm được bài này.').waitFor();
  await fits(teacher.page, 'giao-bai');
  await accept(teacher.page, 'Giao bài');
  await teacher.page.locator('.student summary', { hasText: '1 chưa làm' }).waitFor();

  const student = await open('/hoc-tap.html', STUDENT, { width: 360, height: 740 });
  const task = student.page.locator('.task-panel .row');
  await task.getByText('Làm trước tối thứ sáu').waitFor();
  await fits(student.page, 'bai-duoc-giao');
  await task.getByRole('button', { name: 'Bắt đầu làm' }).click();
  await student.page.getByRole('dialog').getByText('bạn còn 15/15 lượt').waitFor();
  await accept(student.page, 'Đồng ý');
  await student.page.waitForURL(/lam-de/);
  const [{ id }] = await backend.rows('select id from private.thpt_attempts where user_id = $1 and submitted_at is null', [STUDENT]);
  await student.page.goto(`${origin}/hoc-tap.html`);
  await task.getByRole('button', { name: 'Làm tiếp' }).waitFor();
  await backend.rows("insert into private.thpt_attempt_answers (attempt_id, question_id, choice) values ($1, 'GIAT-03-Q01', 'A') on conflict (attempt_id, question_id) do update set choice = 'A'", [id]);
  await backend.rows('select private.thpt_grade($1)', [id]);
  await student.page.reload();
  await student.page.getByText('Đã làm (1)').click();
  await student.page.getByRole('link', { name: 'Xem kết quả' }).first().waitFor();

  const { page } = teacher;
  await page.getByRole('link', { name: 'Báo cáo lớp' }).click();
  await page.getByText('Sĩ số 1, 1 học sinh đã làm bài, tổng 1 lượt.').waitFor();
  await page.locator('.score-table tbody tr', { hasText: 'An' }).getByRole('link').waitFor();
  await page.locator('.tab-panel .filters select').first().selectOption('student');
  await page.locator('.student summary', { hasText: 'An' }).click();
  await page.getByText('Điểm trung bình đề luyện').waitFor();
  await page.locator('.tab-panel .filters select').first().selectOption('exam');
  await page.locator('.student summary', { hasText: '1 đã có điểm' }).click();
  await fits(page, 'bao-cao');
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Tải bảng CSV' }).click()]);
  assert.match(readFileSync(await file.path(), 'utf8'), /An,.*Đã nộp,1/);
  await page.setViewportSize({ width: 360, height: 740 });
  await fits(page, 'bao-cao-dien-thoai');
  await page.locator('.student').getByRole('link', { name: 'An' }).click();
  await page.locator('main h1').waitFor();
  await page.getByText(/^An\. /).waitFor();
  assert.equal(await page.getByRole('button', { name: /Ghim/ }).count(), 0);
  await student.close(); await teacher.close();
});
