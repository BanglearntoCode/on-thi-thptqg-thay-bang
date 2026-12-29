/** Phòng thi đề đọc hiểu trên trình duyệt, với hàm SQL thật chạy trong Node và đề giả. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { createDevServer } from '../../tools/dev-server.mjs';
import { keyOf, readingExam } from '../fixtures/reading-exam.mjs';
import { ADMIN, BACKEND, createReadingBackend, STUDENT } from './reading-backend.mjs';
import { pressSubmit } from './exam-gate.mjs';

const OTHER = '00000000-0000-0000-0000-0000000000a2';
let server; let browser; let origin; let backend;
const errors = [];

async function open(path, { userId = STUDENT, aal, viewport = { width: 1440, height: 900 } } = {}) {
  const context = await browser.newContext({ viewport });
  context.setDefaultTimeout(8000);
  const network = await backend.connect(context, userId, aal);
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(`${page.url()} ${error.message}`));
  page.on('console', (message) => message.type() === 'error' && !/Failed to load resource/.test(message.text()) && errors.push(message.text()));
  await page.goto(origin + path);
  await page.locator('main h1').first().waitFor();
  return { page, network, close: () => context.close() };
}
const fits = async (page, name) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} bị tràn ngang`);
const begin = async (page, exam = 'GIA26-01') => {
  await page.getByRole('button', { name: `Làm bài Đề giả ${exam}` }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Bắt đầu làm bài' }).click();
  await page.waitForURL(/lam-de/);
  await page.locator('.exam-room').waitFor();
};
const saved = (page) => page.locator('.player__save', { hasText: /^Đã lưu$/ }).waitFor();
const hand = async (page) => {
  await pressSubmit(page);
  const text = await page.getByRole('dialog').innerText();
  await page.getByRole('dialog').getByRole('button', { name: 'Nộp bài' }).click();
  return text;
};

before(async () => {
  backend = await createReadingBackend([readingExam(), readingExam('GIA26-02', { sort: 2, copies: { 'GIA26-02-Q02': 'GIA26-01-Q02' }, review: [5] })]);
  await backend.grant();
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

test('chưa có quyền: không thấy đề, được chỉ tới chỗ nhập mã', async () => {
  await backend.rows('insert into auth.users values ($1)', [OTHER]);
  const { page, close } = await open('/de-thi.html?mon=tieng-anh', { userId: OTHER });
  await page.getByRole('link', { name: 'Nhập mã học' }).waitFor();
  assert.equal(await page.locator('.row').count(), 0);
  await close();
});

test('danh sách: tìm không dấu, lọc tỉnh và tiến độ', async () => {
  const { page, close } = await open('/de-thi.html?mon=tieng-anh');
  const count = () => page.locator('.row').count();
  assert.equal(await count(), 2);
  await page.getByRole('searchbox').fill('ha tinh');
  assert.equal(await count(), 1);
  await page.getByRole('searchbox').fill('');
  await page.getByLabel('Lọc theo tỉnh').selectOption('Đà Nẵng');
  assert.equal(await count(), 1);
  await page.getByLabel('Lọc theo tiến độ').selectOption('done');
  await page.getByText('Không có đề nào khớp').waitFor();
  await close();
});

test('máy tính: ô trống, phím tắt, mất mạng, tải lại trang, nộp và xem lời giải', async () => {
  const { page, network, close } = await open('/de-thi.html?mon=tieng-anh');
  await begin(page);
  assert.ok(await page.locator('.passage__text u', { hasText: 'friends' }).isVisible(), 'giữ chữ gạch chân');
  await page.keyboard.press('a');
  await page.locator('.blank', { hasText: 'about' }).waitFor();
  await page.getByRole('button', { name: 'Ô trống câu 2' }).click();
  assert.match(await page.locator('[data-active] h2').innerText(), /Câu 2/);

  await saved(page);
  network.offline = true;
  await page.keyboard.press('b');
  await page.getByText('Mất mạng, sẽ tự gửi lại').waitFor();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('c');
  assert.match(await hand(page), /Còn 5 câu chưa làm:\s*4\s*5\s*6\s*7\s*8/);
  await page.getByText('Chưa nộp được').waitFor();
  assert.match(page.url(), /lam-de/);
  network.offline = false;
  page.on('dialog', (dialog) => dialog.accept());
  await page.reload();
  await page.locator('.exam-room').waitFor();
  await page.locator('.player__toggle, .palette__item').first().waitFor({ state: 'attached' });
  await page.locator('.palette__item[data-state="done"]').nth(2).waitFor();
  await saved(page);

  for (const number of [4, 5, 6, 7]) {
    await page.locator('.palette__item').nth(number - 1).click();
    await page.keyboard.press(number === 7 ? 'a' : keyOf(number).toLowerCase());
  }
  await page.getByRole('button', { name: 'Đánh dấu xem lại câu 7' }).click();
  await saved(page);
  assert.ok(network.seen.length > 5);
  assert.doesNotMatch(network.seen.map(({ body }) => body).join(), /"correct"|is_correct|explanation|translation|stem_vi/, 'đáp án tới trình duyệt trước khi nộp');

  assert.match(await hand(page), /Còn 1 câu chưa làm:\s*8[\s\S]*1 câu đánh dấu/);
  await page.waitForURL(/ket-qua-de/);
  assert.equal(await page.locator('.score b').innerText(), '7,5');
  await page.locator('.palette__item').nth(6).click();
  const card = page.locator('#GIA26-01-Q07');
  await card.getByText('Đáp án đúng').waitFor();
  await card.getByText('Bạn chọn', { exact: true }).waitFor();
  await card.getByText('lời giải giả câu 7').waitFor();
  await page.getByText('Bản dịch bài đọc').click();
  await page.getByText('Bản dịch giả đoạn hai.').waitFor();
  await close();
});

test('điện thoại 375px: một cột, mở lại được bài đọc, không tràn ngang', async () => {
  const { page, close } = await open('/de-thi.html?mon=tieng-anh', { viewport: { width: 375, height: 700 } });
  await fits(page, 'danh sách');
  await begin(page, 'GIA26-02');
  assert.ok(await page.locator('.exam-room__passage').isVisible());
  await page.getByRole('button', { name: 'Về câu hỏi' }).click();
  await page.getByLabel('about').check();
  await page.getByRole('button', { name: 'Xem bài đọc' }).click();
  await page.locator('.blank', { hasText: 'about' }).waitFor();
  await page.getByRole('button', { name: 'Ô trống câu 2' }).click();
  assert.ok(!(await page.locator('.exam-room__passage').isVisible()));
  for (let part = 0; part < 4; part += 1) {
    await fits(page, `phần ${part + 1}`);
    const first = await page.locator('.question-card').first().getAttribute('data-id');
    while (part < 3 && (await page.locator('.question-card').first().getAttribute('data-id')) === first) await page.getByRole('button', { name: 'Câu tiếp' }).click();
    if (await page.getByRole('button', { name: 'Về câu hỏi' }).isVisible()) await page.getByRole('button', { name: 'Về câu hỏi' }).click();
  }
  await saved(page);
  await hand(page);
  await page.waitForURL(/ket-qua-de/);
  await page.locator('.palette__item').nth(4).click();
  await page.getByText('Câu này đang được giáo viên kiểm tra lại đáp án').waitFor();
  assert.equal(await page.locator('#GIA26-02-Q05 .solution').count(), 0);
  await fits(page, 'kết quả');
  await close();
});

test('sổ câu sai: bấm vào mở đúng câu; luyện đúng lại thì câu rời sổ', async () => {
  const { page, close } = await open('/luyen-tap.html?mon=tieng-anh#cau-sai');
  await page.getByRole('link', { name: 'Câu 7, Đề giả GIA26-01' }).click();
  await page.waitForURL(/ket-qua-de.*GIA26-01-Q07/);
  await page.goBack();
  await page.locator('.row', { hasText: 'Từ quy chiếu' }).getByRole('button', { name: 'Luyện lại' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Bắt đầu' }).click();
  await page.waitForURL(/lam-de/);
  assert.equal(await page.locator('.player__clock').count(), 0, 'luyện tập không có đồng hồ');
  await page.locator('.exam-room').waitFor();
  await page.keyboard.press('c');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('c');
  await saved(page);
  await hand(page);
  await page.waitForURL(/ket-qua-de/);
  await page.goto(`${origin}/luyen-tap.html?mon=tieng-anh#cau-sai`);
  await page.locator('.row', { hasText: 'Từ quy chiếu' }).getByText(/^0 câu cần luyện/).waitFor();
  assert.equal(await page.getByRole('link', { name: 'Câu 7, Đề giả GIA26-01' }).count(), 0);
  await page.getByRole('tab', { name: 'Điểm mạnh, điểm yếu' }).click();
  await page.getByText('Chưa đủ dữ liệu').first().waitFor();
  await close();
});

test('hết giờ: bài tự nộp', async () => {
  const { page, close } = await open('/de-thi.html?mon=tieng-anh');
  await begin(page);
  await page.keyboard.press('a');
  await page.locator('.palette__item[data-state="done"]').waitFor();
  await saved(page);
  await backend.rows("update private.thpt_attempts set deadline_at = now() + interval '2 seconds' where submitted_at is null");
  await page.reload();
  await page.waitForURL(/ket-qua-de/);
  assert.equal(await page.locator('.score b').innerText(), '1,25');
  await close();
});

test('quản trị xem và làm thử được đề khi khóa đang đóng, sau khi xác thực hai lớp', async () => {
  await backend.rows("update public.courses set status = 'draft' where code = 'anh-luyen-de-2026'");
  const locked = await open('/khoa-hoc.html?khoa=anh-luyen-de-2026', { userId: ADMIN, aal: 'aal1' });
  await locked.page.waitForURL(/de-thi/);
  await locked.page.getByText('Nhập mã xác thực để xem đề').waitFor();
  assert.equal(await locked.page.locator('.row').count(), 0);
  await locked.page.getByRole('link', { name: 'Nhập mã 6 số' }).click();
  await locked.page.getByRole('heading', { name: 'Xác thực hai lớp' }).waitFor();
  await locked.close();
  const { page, close } = await open('/admin/de-thi.html?mon=tieng-anh', { userId: ADMIN });
  await page.getByRole('link', { name: 'Làm thử đề' }).click();
  await page.getByText('Học sinh chưa thấy khóa này').waitFor();
  await begin(page);
  await page.keyboard.press('a');
  await page.locator('.palette__item[data-state="done"]').waitFor();
  await saved(page);
  await hand(page);
  await page.waitForURL(/ket-qua-de/);
  assert.equal(await page.locator('.score b').innerText(), '1,25');
  await close();
  const student = await open('/de-thi.html?mon=tieng-anh');
  await student.page.getByText('Khóa học đang được chuẩn bị').waitFor();
  await student.close();
  await backend.rows("update public.courses set status = 'active' where code = 'anh-luyen-de-2026'");
});

test('quản trị: duyệt đáp án, nhắc câu trùng; học sinh không vào được', async () => {
  const { page, close } = await open('/admin/de-thi.html?mon=tieng-anh#duyet-dap-an', { userId: ADMIN });
  await page.getByRole('button', { name: 'Xác nhận đáp án này' }).click();
  await page.getByText('Không có câu nào chờ duyệt').waitFor();
  await page.goto(`${origin}/admin/de-thi.html?de=GIA26-02#GIA26-02-Q02`);
  const card = page.locator('#GIA26-02-Q02');
  await card.getByRole('button', { name: 'Sửa đáp án' }).click();
  await card.locator('.answer-form').getByRole('link', { name: 'GIA26-01-Q02' }).waitFor();
  await card.getByLabel('Lời giải, mỗi dòng một đoạn').fill('<script>x</script>');
  await card.getByRole('button', { name: 'Lưu' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Đồng ý' }).click();
  await page.getByText('Thẻ không dùng được').waitFor();
  await close();
  const student = await open('/admin/de-thi.html?mon=tieng-anh');
  await student.page.getByText('Trang này dành cho quản trị').waitFor();
  await student.close();
});
