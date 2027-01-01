/** Bài thử của khách và đề miễn phí trên trình duyệt: làm, tải lại trang, nộp, xem lời giải, đăng nhập làm đề miễn phí, quản trị đổi và tắt. Hàm SQL thật, dữ liệu giả. */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { after, afterEach, before, test } from 'node:test';
import { chromium } from 'playwright';
import { createDevServer } from '../../tools/dev-server.mjs';
import { KEYS } from '../fixtures/physics-package.mjs';
import { ADMIN, createDemo, NEWCOMER, STUDENT } from './demo-data.mjs';
import { BACKEND } from './reading-backend.mjs';
import { pressSubmit } from './exam-gate.mjs';

const PHONE = { width: 360, height: 740 };
const SHOTS = process.env.ANH;
let server; let browser; let origin; let demo;
const contexts = []; const errors = [];

async function open(address, userId = null, { viewport = PHONE, userAgent } = {}) {
  const context = await browser.newContext({ viewport, userAgent, deviceScaleFactor: SHOTS ? 2 : 1 });
  contexts.push(context);
  context.setDefaultTimeout(8000);
  const network = await demo.connect(context, userId);
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(`${page.url()} ${error.message}`));
  page.on('console', (message) => message.type() === 'error' && !/Failed to load resource/.test(message.text()) && errors.push(message.text()));
  await page.goto(origin + address);
  await page.locator('main h1').first().waitFor();
  return { page, network };
}
const fits = async (page, name) => {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} bị tràn ngang`);
  if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); }
};
const SECRETS = /"(correct|answer|explanation|solution|stem_vi|is_correct)":/;

before(async () => {
  demo = await createDemo();
  server = createDevServer(undefined, BACKEND);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
afterEach(async () => { for (const context of contexts.splice(0)) await context.close(); assert.deepEqual(errors.splice(0), []); });
after(async () => { await browser?.close(); server?.close(); });

test('khách: từ trang chủ chọn môn, làm bằng bàn phím, tải lại vẫn còn bài, nộp mới thấy đáp án', async () => {
  const { page, network } = await open('/');
  await page.locator('.subject-tile[data-subject="vat-ly"]').click();
  await page.getByText('Cần mã học').first().waitFor();
  assert.match(await page.locator('.free-side').getByRole('link', { name: 'Làm thử' }).getAttribute('href'), /lam-thu\.html\?mon=vat-ly/);
  await page.goto(`${origin}/lam-thu.html`);
  await page.locator('.trial-pick').first().waitFor();
  assert.equal(await page.locator('.trial-pick').count(), 3);
  await page.locator('.trial-pick', { hasText: 'Vật lý' }).click();
  await page.locator('.question-card').first().waitFor();
  assert.equal(await page.locator('.question-card').count(), 12);
  assert.ok(network.seen.filter((item) => item.name === 'trial_content').every((item) => !SECRETS.test(item.body)));
  await page.getByRole('button', { name: 'Nộp bài và xem kết quả' }).click();
  await page.getByText('Bạn trả lời ít nhất một câu').waitFor();
  const first = page.locator('#cau-1 input[type=radio]');
  await first.first().focus();
  await page.keyboard.press('ArrowDown'); // chọn B, đáp án đúng của dữ liệu giả
  assert.equal(KEYS.single, 'B');
  await page.locator('#cau-9').getByRole('radio', { name: 'Đúng' }).first().check();
  await page.getByText('1/12 câu đã làm').waitFor();
  await page.locator('#cau-11 input').fill('2,5');
  await page.getByText('2/12 câu đã làm').waitFor();
  await fits(page, 'lam-thu-360');
  await page.reload();
  await page.getByText('2/12 câu đã làm').waitFor();
  assert.equal(await page.locator('#cau-11 input').inputValue(), '2,5');
  assert.equal((await demo.rows('select count(*)::int as n from public.attempts'))[0].n, 0, 'không lưu bài của khách');
  await page.getByRole('button', { name: 'Nộp bài và xem kết quả' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Nộp bài' }).click();
  await page.getByRole('heading', { name: 'Kết quả làm thử môn Vật lý' }).waitFor();
  assert.equal(await page.locator('.score b').textContent(), '2/12');
  await page.locator('.remark').getByText('Làm ngay', { exact: true }).waitFor();
  assert.equal(await page.getByText(/chưa đủ để kết luận|dự đoán điểm thi|không được lưu lại/).count(), 0);
  assert.equal(await page.locator('.solution').count(), 12);
  assert.equal(await page.getByRole('link', { name: /Zalo/ }).getAttribute('href'), 'https://zalo.me/0966402807');
  await fits(page, 'lam-thu-ket-qua-360');
  await page.locator('main').getByRole('link', { name: 'Đăng nhập để làm 1 đề miễn phí' }).click();
  await page.waitForURL(/dang-nhap/);
  assert.match(new URL(page.url()).searchParams.get('ve'), /lam-bai\.html\?de=VL26-02/);
});

test('đề miễn phí khác đề trong khóa: nút lớn ở trang chủ, hai khu ở trang môn, nhãn ở danh sách và phòng thi; câu hiện tăng dần', async () => {
  const { page } = await open('/');
  await page.getByRole('button', { name: /Làm đề thi thử THPTQG/ }).getByText('Miễn phí').waitFor();
  assert.equal(await page.getByRole('dialog').count(), 0);
  const bottom = await page.locator('#lam-de').evaluate((node) => node.getBoundingClientRect().bottom);
  assert.ok(bottom < PHONE.height, 'thấy nút không phải cuộn');
  await page.locator('#lam-de').click();
  const picker = page.getByRole('dialog');
  assert.equal(await picker.locator('[data-free]').count(), 3);
  assert.match(await picker.locator('[data-free="VL26-02"]').getAttribute('href'), /dang-nhap.*lam-bai/);
  await fits(page, 'chon-de-mien-phi-360');
  await page.goto(`${origin}/mon/vat-ly.html`);
  await page.locator('.course-zone__head > .icon').waitFor();
  await page.locator('.course-zone__facts', { hasText: /^\d+ chuyên đề, 2 đề luyện$/ }).waitFor();
  await page.locator('.free-card').getByRole('link', { name: /Làm đề miễn phí/ }).waitFor();
  for (const name of ['Xem gói học', 'Nhập mã']) await page.locator('.course-zone').getByRole('link', { name }).waitFor();

  // Câu của hai phần xen kẽ nhau: máy chủ trả theo phần, trang vẫn phải hiện 1, 2, 3, 4.
  await demo.rows("update private.trial_sets set questions = array['GIAT-03-Q01', 'GIAT-04-Q01', 'GIAT-03-Q02', 'GIAT-04-Q02'] where questions[1] = 'GIAT-03-Q01'");
  await page.goto(`${origin}/lam-thu.html?mon=toan`);
  const numbers = (query) => page.locator(query).evaluateAll((nodes) => nodes.map((node) => Number(/\d+/.exec(node.textContent)[0])));
  await page.locator('#cau-4').waitFor();
  assert.deepEqual(await numbers('.question-card h2'), [1, 2, 3, 4]);
  const second = await page.locator('#cau-2').textContent();
  assert.match(second, /GIAT-04/);
  await page.locator('#cau-2 .option').first().click();
  await page.getByRole('button', { name: 'Nộp bài và xem kết quả' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Nộp bài' }).click();
  await page.locator('.palette--result').waitFor();
  assert.deepEqual(await numbers('.question-card h2'), [1, 2, 3, 4]);
  assert.deepEqual(await numbers('.palette__item'), [1, 2, 3, 4]);
  assert.match(await page.locator('#cau-2').textContent(), /GIAT-04/);
  assert.equal(await page.locator('#cau-2 .verdict').textContent().then((text) => /Bỏ trống/.test(text)), false, 'câu đã trả lời vẫn đúng chỗ');
  await demo.rows("update private.trial_sets set questions = array['GIAT-03-Q01', 'GIAT-03-Q02', 'GIAT-03-Q05', 'GIAT-03-Q06'] where questions[2] = 'GIAT-04-Q01'");

  const student = await open('/khoa-hoc.html?khoa=vat-ly-2026', STUDENT);
  await student.page.locator('.row', { hasText: 'Trong khóa' }).first().waitFor();
  const tags = await student.page.locator('.row .exam-tag').allTextContents();
  assert.equal(tags.filter((text) => text === 'Miễn phí').length, 1);
  assert.ok(tags.every((text) => ['Miễn phí', 'Trong khóa'].includes(text)));
  await fits(student.page, 'danh-sach-de-nhan-360');
  await student.page.goto(`${origin}/mon/toan.html`);
  await student.page.locator('.course-zone').waitFor();
  assert.equal(await student.page.locator('.course-zone__head > .icon').count(), 0, 'có mã thì bỏ ổ khóa');
  await student.page.evaluate(() => localStorage.setItem('giu-cong', '1'));
  await student.page.goto(`${origin}/lam-de.html?luot=${demo.open}`);
  await student.page.locator('.exam-gate').getByText('Trong khóa').waitFor();
  await student.page.getByRole('button', { name: 'Vào phòng thi' }).click();
  await student.page.locator('.player__meta').getByText('Trong khóa').waitFor();
  await fits(student.page, 'phong-thi-nhan-360');
});

test('bài thử Tiếng Anh và Toán: ô trống trong bài đọc đổi theo lựa chọn, làm lại thì xóa bài cũ', async () => {
  const { page } = await open('/lam-thu.html?mon=tieng-anh', null, { viewport: { width: 1366, height: 800 } });
  await page.locator('#cau-1 .option', { hasText: 'about' }).click();
  await page.locator('.blank', { hasText: 'about' }).waitFor();
  await fits(page, 'lam-thu-tieng-anh-1366');
  await page.getByRole('button', { name: 'Nộp bài và xem kết quả' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Nộp bài' }).click();
  await page.getByText('Đúng 1/8 câu').first().waitFor();
  await page.getByRole('button', { name: 'Làm lại từ đầu' }).click();
  await page.getByText('0/8 câu đã làm').waitFor();
  await page.goto(`${origin}/lam-thu.html?mon=toan`);
  await page.locator('#cau-1 .option').first().click();
  await page.locator('#cau-3 input').fill('-4,41');
  await page.getByText('2/4 câu đã làm').waitFor();
  await page.goto(`${origin}/lam-thu.html?mon=hoa-hoc`);
  await page.getByText('Môn này chưa có bài thử').waitFor();
  assert.equal(await page.locator('.trial-pick').count(), 3);
});

test('trong Zalo và Facebook: hướng dẫn mở bằng Chrome hoặc Safari trước khi đăng nhập, bài thử vẫn làm được', async () => {
  const zalo = await open('/dang-nhap.html', null, { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Zalo iOS/650' });
  await zalo.page.getByText('Bạn đang mở website trong Zalo').waitFor();
  await zalo.page.getByText('Chọn mở bằng Safari').waitFor();
  await fits(zalo.page, 'dang-nhap-trong-zalo-360');
  const facebook = await open('/', null, { userAgent: 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/480.0]' });
  await facebook.page.getByText('Chọn mở bằng Chrome').waitFor();
  await facebook.page.getByRole('button', { name: 'Kiểm tra đầu vào' }).waitFor();
});

test('tài khoản mới chưa có mã: làm được đề miễn phí, thấy gợi ý học tiếp và cách nhận mã; đề khác bị chặn', async () => {
  const { page } = await open('/de-thi.html?mon=toan&mien_phi=1', NEWCOMER);
  assert.equal(await page.locator('.row').count(), 1);
  await fits(page, 'de-mien-phi-360');
  await page.getByRole('button', { name: /Làm bài/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Bắt đầu làm bài' }).click();
  await page.waitForURL(/lam-de/);
  await page.locator('.player__meta').getByText('Miễn phí').waitFor({ state: 'attached' });
  await page.locator('.choice').first().click();
  await page.locator('.player__save', { hasText: /^Đã lưu$/ }).waitFor();
  await page.locator('.player__toggle').click();
  await pressSubmit(page);
  await page.getByRole('dialog').getByRole('button', { name: 'Nộp bài' }).click();
  await page.waitForURL(/ket-qua-de/);
  await page.getByRole('heading', { name: 'Học tiếp khóa đầy đủ môn Toán' }).waitFor();
  assert.equal(await page.locator('.free-next').getByRole('link', { name: /Facebook/ }).count(), 1);
  await fits(page, 'ket-qua-de-mien-phi-360');
  await page.goto(`${origin}/lam-bai.html?de=VL26-01`);
  await page.getByText('Tài khoản của bạn chưa được mở mục này').waitFor();
  assert.equal(await page.getByRole('button', { name: /Bắt đầu/ }).count(), 0);
  await page.goto(`${origin}/lam-bai.html?de=VL26-02`);
  await page.getByRole('button', { name: /Bắt đầu/ }).waitFor();
  await page.goto(`${origin}/mon-hoc.html?mon=toan`);
  await page.getByText('Cần mã học').first().waitFor();
  await page.goto(`${origin}/admin/`);
  await page.getByText('Trang này dành cho quản trị.').waitFor();
});

test('học sinh có mã không thấy khung gợi ý; quản trị đổi và tắt đề miễn phí', async () => {
  const [{ id }] = await demo.rows("select id from private.thpt_attempts where user_id = $1 and exam_id = 'GIAT-04'", [STUDENT]);
  const student = await open(`/ket-qua-de.html?luot=${id}`, STUDENT);
  await student.page.waitForLoadState('networkidle');
  assert.equal(await student.page.locator('.free-next').count(), 0);
  const { page } = await open('/admin/#quan-ly', ADMIN, { viewport: { width: 1366, height: 900 } });
  await page.getByText('Đề miễn phí và bài thử').click();
  const row = page.locator('.free-row', { hasText: 'Toán' });
  await row.getByText('GIAT-04').first().waitFor();
  const pool = page.locator('.fold-box, details', { has: page.locator('summary', { hasText: 'Toán' }) }).first();
  await fits(page, 'quan-tri-de-mien-phi-1366');
  await row.getByLabel('Đổi sang đề').selectOption('reading:exam:GIAT-07');
  await row.getByRole('button', { name: 'Lưu' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Đồng ý' }).click();
  await row.getByText('Đề miễn phí: Đề Toán giả số 7').waitFor();
  await row.getByRole('button', { name: 'Tắt đề miễn phí' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Đồng ý' }).click();
  await row.getByText('Môn này chưa có đề miễn phí').waitFor();

  await page.getByText(/Lượt làm bài đầu vào 30 ngày qua: [1-9]\d* lượt bắt đầu, [1-9]\d* lượt nộp/).click();
  await page.goto(`${origin}/admin/#kho-cong-khai`);
  await pool.locator('summary').click();
  await pool.getByText('Câu công khai có thể bị sao chép ra ngoài').waitFor();
  await pool.getByLabel('Mã câu thêm vào kho công khai').fill('GIAT-05-Q02');
  await pool.getByRole('button', { name: 'Thêm câu' }).click();
  const added = pool.locator('li', { hasText: 'GIAT-05-Q02' }).last();
  await added.getByText('Thêm tay').waitFor();
  await added.getByRole('button', { name: 'Gỡ khỏi kho' }).click();
  await added.getByRole('button', { name: 'Đưa lại vào kho' }).waitFor();
  await fits(page, 'quan-tri-kho-cong-khai-1366');
});

test('trang gói học: khách xem được, chỉ hiện gói đủ thông tin, liên hệ mở đúng Zalo và Facebook', async () => {
  const { page } = await open('/goi-hoc.html', { viewport: { width: 360, height: 780 } });
  await page.getByRole('heading', { name: 'Miễn phí', exact: true }).waitFor();
  assert.equal(await page.getByText('Thi thử có thầy chữa').count(), 0, 'gói thiếu giá không hiện');
  assert.match(await page.getByRole('link', { name: /^Zalo/ }).getAttribute('href'), /^https:\/\/zalo\.me\/\d+$/);
  assert.match(await page.getByRole('link', { name: 'Facebook' }).getAttribute('href'), /^https:\/\/www\.facebook\.com\//);
  assert.equal(await page.locator('.community').count(), 0, 'chưa có liên kết nhóm thì ẩn');
  await fits(page, 'goi-hoc-360');
});
