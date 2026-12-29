/** Trang quản trị: quản lý học liệu, sửa câu, lượt làm, lộ trình. Hàm SQL thật chạy trong Node, học liệu giả. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { createDevServer } from '../../tools/dev-server.mjs';
import { imageTopic, textExam } from '../fixtures/image-exam.mjs';
import { ADMIN, BACKEND, createReadingBackend, STUDENT } from './reading-backend.mjs';

let server; let browser; let origin; let backend;
const errors = [];

async function open(path, { userId = ADMIN, viewport = { width: 1280, height: 860 } } = {}) {
  const context = await browser.newContext({ viewport });
  context.setDefaultTimeout(8000);
  await backend.connect(context, userId);
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(`${page.url()} ${error.message}`));
  page.on('console', (message) => message.type() === 'error' && !/Failed to load resource/.test(message.text()) && errors.push(message.text()));
  await page.goto(origin + path);
  await page.locator('main h1').first().waitFor();
  return { page, close: () => context.close() };
}
const fits = async (page, name) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} bị tràn ngang`);
const accept = (page, name) => page.getByRole('dialog').getByRole('button', { name }).click();
const showExams = async (page) => { await page.getByLabel('Môn').selectOption('toan'); await page.getByLabel('Loại').selectOption('exam'); };

before(async () => {
  backend = await createReadingBackend([], { mathExams: [imageTopic(), textExam('GIAT-03'), textExam('GIAT-04', { sort: 5004 })] });
  await backend.rows(`insert into storage.objects (bucket_id, name) select 'thpt-media', x #>> '{}' from private.thpt_questions q, jsonb_path_query(jsonb_build_array(q.content, q.options), 'strict $.**.path') x
    union select 'thpt-media', content ->> 'img' from private.thpt_questions`);
  await backend.rows("update public.courses set status = 'active' where code like 'toan-%'");
  await backend.rows("update private.thpt_answers set review_status = 'ok' where question_id like 'GIAT-04%'");
  await backend.rows("update private.thpt_exams set status = 'draft'");
  for (const course of ['toan-de-thi-2026', 'toan-theo-chuyen-de-2026']) await backend.grant(STUDENT, course);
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

test('bốn trạng thái có số đếm; bấm nhãn tới đúng câu; phát hành có xem trước và lý do bỏ qua', async () => {
  const { page, close } = await open('/admin/#quan-ly');
  await showExams(page);
  await page.getByRole('button', { name: 'Cần xử lý (1)' }).waitFor();
  const row = page.locator('.unit', { hasText: 'GIAT-03' });
  await row.getByText('Đáp án: 6/6').waitFor();
  assert.equal(await row.locator('.state-label').count(), 8, 'mỗi đề có đủ tám nhãn');
  await row.getByRole('link', { name: /^Duyệt/ }).click();
  await page.waitForURL(/de=GIAT-03#GIAT-03-Q/);
  await page.goBack();
  await page.getByRole('button', { name: 'Đủ điều kiện (1)' }).click();
  await page.getByLabel('Chọn cả trang').check();
  await page.getByText('Đang chọn 1').waitFor();
  // Nội dung đổi sau khi xem: máy chủ bắt xem lại.
  await backend.rows("update private.thpt_exams set version = version + 1 where id = 'GIAT-04'");
  await page.getByRole('button', { name: 'Mở cho học sinh', exact: true }).click();
  await page.getByRole('dialog').getByText(/đã đổi sau khi bạn xem/).waitFor();
  await accept(page, 'Đã hiểu');
  await page.reload();
  await page.getByLabel('Chọn cả trang').check();
  await page.getByRole('button', { name: 'Mở cho học sinh', exact: true }).click();
  await accept(page, 'Mở cho học sinh 1 mục');
  await page.getByText('1 mục đã mở cho học sinh.').waitFor();
  await page.getByRole('button', { name: 'Đã phát hành (1)' }).click();
  await page.locator('.unit', { hasText: 'GIAT-04' }).getByText('Phát hành: đang mở').waitFor();
  await page.getByLabel('Tìm').fill('không có');
  await page.getByText('Không có mục nào khớp').waitFor();
  await close();
  const phone = await open('/admin/#quan-ly', { viewport: { width: 360, height: 700 } });
  await showExams(phone.page);
  await phone.page.locator('.unit', { hasText: 'GIAT-03' }).waitFor();
  await fits(phone.page, 'quản lý học liệu trên điện thoại');
  await phone.close();
});

test('sửa câu cạnh ảnh gốc, xem trước, đề đang mở hiện cảnh báo, khôi phục bản cũ', async () => {
  const { page, close } = await open('/admin/de-thi.html?de=GIAT-04');
  const card = page.locator('#GIAT-04-Q03');
  await card.getByRole('button', { name: 'Sửa nội dung' }).click();
  await card.locator('.compare .crop img').waitFor();
  const stem = card.getByLabel('Đề bài');
  const original = await stem.inputValue();
  assert.match(original, /\[ảnh hinh1\]/);
  await stem.fill(`${original}\n[ảnh hinh9]`);
  await card.getByText('Không có hình tên hinh9').waitFor();
  await stem.fill(`${original}\nThêm $z^2$`);
  await card.locator('.preview .katex').last().waitFor();
  await fits(page, 'ô sửa câu');
  await card.getByRole('button', { name: 'Lưu nội dung' }).click();
  await accept(page, 'Đồng ý');
  await page.locator('#GIAT-04-Q03').getByText('Cần duyệt').waitFor();
  await page.goto(`${origin}/admin/#quan-ly`);
  await showExams(page);
  await page.getByRole('button', { name: 'Đã phát hành (1)' }).click();
  await page.getByText('Đang mở cho học sinh khi chưa duyệt xong').waitFor();
  await page.getByRole('link', { name: 'Xem xét' }).click();
  await page.waitForURL(/#GIAT-04-Q03$/);
  await card.getByRole('button', { name: 'Sửa nội dung' }).click();
  await card.getByText('Bản cũ (1)').click();
  await card.getByRole('button', { name: 'Khôi phục bản này' }).click();
  await accept(page, 'Đồng ý');
  await page.locator('#GIAT-04-Q03').waitFor();
  await card.getByRole('button', { name: 'Sửa nội dung' }).click();
  await page.waitForFunction((text) => document.querySelector('#GIAT-04-Q03 textarea')?.value === text, original);
  await close();
});

test('lập lộ trình, bật, đếm lượt và cấp quyền theo chuyên đề', async () => {
  const { page, close } = await open('/admin/#lo-trinh');
  await page.getByLabel('Môn').selectOption('toan');
  await page.getByText('Chưa bật lộ trình').waitFor();
  await page.getByRole('button', { name: 'Lưu bản nháp' }).click();
  await page.getByText(/chưa mở cho học sinh/).waitFor();
  assert.equal(await page.getByRole('button', { name: /^Bật phiên bản/ }).count(), 0, 'chuyên đề còn đóng thì không bật được');
  await backend.rows("update private.thpt_exams set status = 'published' where kind = 'topic'");
  await page.getByRole('button', { name: 'Lưu bản nháp' }).click();
  await page.getByRole('button', { name: 'Bật phiên bản 1' }).click();
  await accept(page, 'Đồng ý');
  await page.getByText('Lộ trình phiên bản 1 đang áp dụng').waitFor();
  await fits(page, 'lộ trình');
  await page.getByRole('button', { name: 'Tắt lộ trình' }).click();
  await accept(page, 'Đồng ý');
  await page.getByText('Chưa bật lộ trình').waitFor();

  for (let count = 0; count < 2; count += 1) await backend.rows("insert into private.thpt_attempts (user_id, client_id, mode, exam_id, exam_version, question_ids, answer_key, points_per_question, submitted_at) values ($1, gen_random_uuid(), 'exam', 'GIAT-04', 1, '{}', '{}', 1, now())", [STUDENT]);
  await page.goto(`${origin}/admin/#luot`);
  await page.getByText('đã dùng 2/15 lượt, còn 13').waitFor();
  await page.getByText('Có lượt trống bị trùng').waitFor();
  await page.getByText('Xem từng lượt').click();
  await page.getByLabel('Lý do loại lượt').fill('Mạng lỗi');
  await page.getByRole('button', { name: 'Loại lượt trùng' }).click();
  await page.getByText('đã dùng 1/15 lượt, còn 14').waitFor();

  await page.goto(`${origin}/admin/#tai-khoan`);
  await page.locator('tbody tr', { hasText: 'Học sinh', hasNotText: 'Quản trị' }).getByRole('button', { name: 'Quản lý' }).click();
  const student = page.locator('.side-sheet');
  await student.getByLabel(/^Quyền cho/).selectOption({ label: 'Chuyên đề: Chuyên đề giả' });
  await student.getByRole('button', { name: 'Cấp quyền' }).click();
  await accept(page, 'Đồng ý');
  await student.getByText('Quyền cấp riêng (3)').waitFor();
  await student.locator('.row', { hasText: 'Chuyên đề giả' }).getByRole('button', { name: 'Thu hồi' }).click();
  await accept(page, 'Đồng ý');
  await student.getByText('Quyền cấp riêng (2)').waitFor();
  await close();
});

test('tổng quan học liệu: mở khung mới tải, ghi rõ duyệt cả loạt, đổi môn thì đếm lại', async () => {
  for (const viewport of [{ width: 1280, height: 860 }, { width: 375, height: 800 }]) {
    const { page, close } = await open('/admin/index.html#quan-ly', { viewport });
    await page.getByLabel('Môn').selectOption('toan');
    await page.getByText('Tổng quan và lịch sử học liệu của môn').click();
    await page.getByRole('rowheader', { name: 'Duyệt cả loạt theo quyền chủ dự án giao' }).waitFor();
    await page.getByRole('heading', { name: 'Từng chuyên đề' }).waitFor();
    await fits(page, `tổng quan ${viewport.width}`);
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${viewport.width}.png`, fullPage: true });
    await page.getByLabel('Môn').selectOption('anh').catch(() => page.getByLabel('Môn').selectOption({ index: 2 }));
    await page.getByRole('heading', { name: 'Từng chuyên đề' }).waitFor({ state: 'detached' });
    await close();
  }
});
