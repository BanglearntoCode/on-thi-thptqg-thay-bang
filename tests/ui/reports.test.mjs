/** Báo lỗi câu hỏi trên trình duyệt: gửi khi đang thi và khi xem lại, mất mạng, gần hết giờ, hàng chờ quản trị. Hàm SQL thật, dữ liệu giả. */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { createDevServer } from '../../tools/dev-server.mjs';
import { textExam } from '../fixtures/image-exam.mjs';
import { ADMIN, BACKEND, createReadingBackend, STUDENT } from './reading-backend.mjs';

const SHOTS = process.env.ANH;
let server; let browser; let origin; let backend; let attempt;
const errors = [];

async function open(address, userId = STUDENT, viewport = { width: 360, height: 740 }) {
  const context = await browser.newContext({ viewport });
  context.setDefaultTimeout(8000);
  await backend.connect(context, userId);
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(`${page.url()} ${error.message}`));
  page.on('console', (message) => message.type() === 'error' && !/Failed to load resource/.test(message.text()) && errors.push(message.text()));
  await page.goto(origin + address);
  await page.locator('main h1').first().waitFor();
  return { page, context, close: () => context.close() };
}
const fits = async (page, name) => {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} bị tràn ngang`);
  if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); }
};
const count = async () => (await backend.rows('select count(*)::int as n from private.error_reports'))[0].n;

before(async () => {
  backend = await createReadingBackend([], { mathExams: [textExam('GIAT-03')] });
  await backend.rows("update public.courses set status = 'active' where code like 'toan-%'");
  await backend.rows("update private.thpt_answers set review_status = 'ok'");
  await backend.rows("update private.thpt_exams set status = 'published'");
  await backend.rows("insert into public.access_rules (student_id, course_id) select $1, id from public.courses where code = 'toan-de-thi-2026' on conflict do nothing", [STUDENT]);
  await backend.rows("update public.profiles set full_name = 'An' where user_id = $1", [STUDENT]);
  server = createDevServer(undefined, BACKEND);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
  const { page, close } = await open('/luyen-de.html?mon=toan');
  attempt = await page.evaluate(async () => {
    const { rpc } = await import('./assets/js/repositories/supabase-client.js');
    return (await rpc('thpt_start_exam', { p_exam_id: 'GIAT-03', p_client_id: crypto.randomUUID() })).id;
  });
  await close();
});
after(async () => {
  await browser?.close();
  server?.close();
  assert.deepEqual(errors, []);
});

test('đang thi: báo lỗi giữ lựa chọn, đúng câu, đồng hồ vẫn chạy, không nêu đáp án; mất mạng thì gửi lại được, không gửi hai lần', async () => {
  const { page, context, close } = await open(`/lam-de.html?luot=${attempt}#2`);
  const card = page.locator('[data-id="GIAT-03-Q02"], .question-card').nth(1);
  await card.locator('input[type=radio]').nth(1).check();
  await page.getByText('Đã lưu').waitFor();
  const clock = await page.locator('.player__clock').innerText();
  await card.getByRole('button', { name: /Báo lỗi câu/ }).click();
  const dialog = page.getByRole('dialog');
  assert.deepEqual(await dialog.locator('select').first().locator('option').allInnerTexts(), ['Chọn loại lỗi', 'Thiếu dữ kiện', 'Công thức', 'Hình ảnh', 'Phương án hoặc ý', 'Khác']);
  await dialog.getByRole('button', { name: 'Gửi báo lỗi' }).click();
  await dialog.getByText('Bạn chọn loại lỗi giúp thầy').waitFor();
  await dialog.getByLabel('Lỗi ở phần nào').selectOption('formula');
  await dialog.getByLabel('Vị trí').selectOption('B');
  await dialog.getByLabel('Mô tả thêm').fill('Sai số mũ');
  await fits(page, 'bao-loi-dang-thi');
  await context.route('**/rpc/report_question', (route) => route.abort());
  await dialog.getByRole('button', { name: 'Gửi báo lỗi' }).click();
  await dialog.getByText('Chưa gửi được vì mất mạng').waitFor();
  assert.equal(await dialog.getByLabel('Mô tả thêm').inputValue(), 'Sai số mũ');
  await context.unroute('**/rpc/report_question');
  await dialog.getByRole('button', { name: 'Gửi báo lỗi' }).dblclick();
  await dialog.getByText('Đã gửi. Cảm ơn bạn').waitFor();
  await page.waitForTimeout(600); // nút Đóng bỏ qua lần bấm trong nửa giây đầu
  await dialog.getByRole('button', { name: 'Làm bài tiếp' }).click();
  assert.equal(await count(), 1);
  assert.equal(await card.locator('input[type=radio]').nth(1).isChecked(), true);
  assert.match(page.url(), /#2$/);
  await page.waitForFunction((text) => document.querySelector('.player__clock').innerText !== text, clock);
  await card.getByRole('button', { name: /Đã báo lỗi câu/ }).waitFor();
  await fits(page, 'da-bao-loi-dang-thi');
  await close();
});

test('mở hộp báo lỗi lúc hết giờ: bài vẫn tự nộp với câu đã chọn', async () => {
  const [{ id }] = await backend.rows("select id from private.thpt_attempts where id = $1", [attempt]);
  await backend.rows("update private.thpt_attempts set deadline_at = now() + interval '4 seconds' where id = $1", [id]);
  const { page, close } = await open(`/lam-de.html?luot=${attempt}#1`);
  await page.getByRole('button', { name: /Báo lỗi câu/ }).first().click();
  await page.waitForURL(/ket-qua-de/, { timeout: 15_000 });
  const [saved] = await backend.rows('select submitted_at is not null as done, (select choice from private.thpt_attempt_answers where attempt_id = $1 and question_id = $2) as choice from private.thpt_attempts where id = $1', [attempt, 'GIAT-03-Q02']);
  assert.deepEqual(saved, { done: true, choice: 'B' });
  await close();
});

test('quản trị: hàng chờ, phản hồi, vị trí dùng câu, chặn phát hành, trả lời; học sinh thấy kết quả sau khi nộp', async () => {
  const { page, close } = await open('/admin/#bao-loi', ADMIN, { width: 1280, height: 900 });
  await page.getByText('1 hồ sơ cần xử lý, 0 đã đóng.').waitFor();
  await page.locator('.unit summary', { hasText: 'GIAT-03-Q02' }).click();
  await page.getByText('Sai số mũ').waitFor();
  await page.getByText('Còn nội dung bị báo').waitFor();
  await page.getByLabel('Trạng thái').selectOption('fixed');
  await page.getByLabel('Lý do, ghi chú nội bộ').fill('ghi chú riêng');
  await page.getByRole('button', { name: 'Lưu quyết định' }).click();
  await page.getByText('Nội dung bị báo vẫn đang được dùng').waitFor();
  await page.getByLabel('Trạng thái').selectOption('checking');
  await page.getByLabel(/Xác nhận lỗi nặng/).check();
  await page.getByLabel('Trả lời học sinh').fill('Thầy đang sửa số mũ.');
  await page.getByRole('button', { name: 'Lưu quyết định' }).click();
  await page.getByText('Nhật ký (1)').click();
  await page.getByText(/Xác nhận lỗi nặng, chặn phát hành\. .*ghi chú riêng/).waitFor();
  await page.getByText('Bài đã nộp bị ảnh hưởng').click();
  await page.getByText('1 bài của 1 học sinh').waitFor();
  await fits(page, 'quan-tri-bao-loi');
  await page.setViewportSize({ width: 360, height: 740 });
  await fits(page, 'quan-tri-bao-loi-dien-thoai');
  await page.getByText('Tổng hợp theo loại lỗi').click();
  await page.getByText('Đang chặn phát hành 1 đề').waitFor();
  await page.getByRole('button', { name: 'Đóng đề' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Đồng ý' }).click();
  await page.locator('.report-case').getByText('Nháp').waitFor();
  await close();

  const student = await open(`/ket-qua-de.html?luot=${attempt}`);
  await student.page.getByText('Thầy trả lời: Thầy đang sửa số mũ.').waitFor();
  assert.equal(await student.page.getByText('ghi chú riêng').count(), 0);
  await student.page.getByRole('button', { name: 'Báo lỗi câu 1', exact: true }).click();
  assert.ok((await student.page.getByRole('dialog').locator('option').allInnerTexts()).includes('Lời giải'));
  await student.page.getByRole('dialog').getByRole('button', { name: 'Quay lại' }).click();
  await fits(student.page, 'ket-qua-bao-loi');
  await student.page.goto(`${origin}/hoc-tap.html#bao-loi`);
  await student.page.getByText('Báo lỗi đã gửi (1)').click();
  await student.page.getByText('Đang kiểm tra').waitFor();
  await fits(student.page, 'hoc-tap-bao-loi');
  await student.close();
});
