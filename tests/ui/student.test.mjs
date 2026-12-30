/** Hành trình của học sinh từ trang chủ tới kết quả, và mọi trạng thái quyền. Hàm SQL thật, học liệu giả của ba môn trong cùng một database. */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { after, afterEach, before, test } from 'node:test';
import { chromium } from 'playwright';
import { createDevServer } from '../../tools/dev-server.mjs';
import { readPhysicsPackage } from '../../tools/import-physics.mjs';
import { imageExam, imageTopic } from '../fixtures/image-exam.mjs';
import { id, KEYS, writePhysicsPackage } from '../fixtures/physics-package.mjs';
import { readingExam } from '../fixtures/reading-exam.mjs';
import { createBankBackend } from './bank-backend.mjs';
import { ADMIN, BACKEND, createReadingBackend } from './reading-backend.mjs';
import { pressSubmit } from './exam-gate.mjs';

const PHONE = { width: 360, height: 740 };
const PC = { width: 1440, height: 900 };
const person = (n) => `00000000-0000-0000-0000-0000000000b${n}`;
const STRANGER = person(1); const PART = person(2); const FULL = person(3);
/** ANH=<thư mục>: lưu ảnh chụp từng bước để đưa vào báo cáo. */
const SHOTS = process.env.ANH;
let server; let browser; let origin; let reading; let bank;
const contexts = []; const errors = [];

async function open(userId, { viewport = PC, backend = reading } = {}) {
  const context = await browser.newContext({ viewport });
  contexts.push(context);
  context.setDefaultTimeout(8000);
  const network = await backend.connect(context, userId);
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(`${page.url()} ${error.message}`));
  page.on('console', (message) => message.type() === 'error' && !/Failed to load resource/.test(message.text()) && errors.push(`${page.url()} ${message.text()}`));
  const go = async (url) => { await page.goto(origin + url); await page.locator('main h1').first().waitFor(); };
  return { page, network, go };
}
const topicOf = (code, sort) => { const topic = imageTopic(code); return { ...topic, exam: { ...topic.exam, exam: { ...topic.exam.exam, sort } } }; };
const admin = (name, args) => bank.rpc(ADMIN, name, args);
const fits = async (page, name) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} bị tràn ngang`);
const shot = async (page, name) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); } };
/** Từ trang chủ bấm ô môn để tới trang môn, nơi có hai lối vào Chuyên đề và Đề luyện. */
const openSubject = async (page, subject) => {
  await page.locator(`:is(.subject-tile, .subject-link)[href$="mon/${subject}.html"]`).click();
  await page.waitForURL(/\/mon\//);
  await page.locator('.subject-entry small', { hasText: /./ }).first().waitFor();
};
const entry = (page, label) => page.locator('.subject-entry', { hasText: label });
const saved = (page) => page.locator('.player__save', { hasText: /^Đã lưu$/ }).waitFor();
const hand = async (page) => {
  await pressSubmit(page);
  await page.getByRole('dialog').getByRole('button', { name: 'Nộp bài' }).click();
  await page.waitForURL(/ket-qua/);
  await page.locator('main h1').first().waitFor();
};
/** Ngay dưới điểm có nhận xét và đúng một nút chính; bấm là vào bộ sửa câu sai của bài đó. */
const fixMistakes = async (page, room, name) => {
  const panel = page.locator('.next-up');
  await panel.getByText('Nhận xét', { exact: true }).waitFor();
  await panel.getByText('Làm ngay', { exact: true }).waitFor();
  assert.equal(await panel.locator('.button:not(.button--plain)').count(), 1);
  assert.equal(await panel.locator('details[open]').count(), 0, 'danh sách đủ các phần đóng sẵn');
  await panel.scrollIntoViewIfNeeded();
  const box = await panel.locator('.remark').boundingBox();
  const main = await panel.locator('.button').first().boundingBox();
  assert.ok(main.y + main.height - box.y < page.viewportSize().height, 'nhận xét và nút chính nằm gọn một màn hình');
  await fits(page, 'nhận xét');
  await shot(page, name);
  await panel.getByRole('button', { name: /^Sửa \d+ câu sai$/ }).click();
  await page.waitForURL(room);
  await page.getByText(/Sửa câu sai/).first().waitFor();
};
/** Mọi liên kết trong trang đều dẫn tới tệp có thật. */
const noDeadEnd = async (page) => {
  const links = await page.locator('main a[href]').evaluateAll((list) => [...new Set(list.map((link) => link.href.split('#')[0]))]);
  for (const link of links.filter((href) => href.startsWith(origin))) assert.equal((await page.request.get(link)).status(), 200, link);
};
/** Tạo sẵn các lượt đã nộp để tới giới hạn mà không phải làm từng lượt. */
const useUp = (userId, exam, times) => reading.rows(`insert into private.thpt_attempts (user_id, client_id, mode, exam_id, question_ids, answer_key, points_per_question, scoring, submitted_at, correct_count, score, pending_count)
  select $1, gen_random_uuid(), 'exam', $2, (select array_agg(id order by number) from private.thpt_questions where exam_id = $2), '{}', 1, '{}', now(), 0, 0, 0 from generate_series(1, $3::int)`, [userId, exam, times]);

before(async () => {
  reading = await createReadingBackend([readingExam()], { mathExams: [imageExam('GIAT-01'), imageExam('GIAT-02', { sort: 5002, collection: 'chuan' }), imageTopic(), topicOf('GIAT-CD02', 4002)] });
  const { packageDir, reviewDir } = writePhysicsPackage();
  bank = await createBankBackend({ db: reading.db, content: readPhysicsPackage(packageDir, reviewDir) });
  await reading.rows('insert into auth.users select unnest($1::uuid[])', [[STRANGER, PART, FULL]]);
  await reading.rows("update public.courses set status = 'active' where code like 'toan-%-2026' and engine = 'reading'");
  for (let position = 1; position <= 28; position += 1) {
    const { proposals } = await admin('admin_question', { p_question: id(1, position) });
    await admin('admin_finish_review', { p_question: id(1, position), p_proposal: proposals[0].id, p_checked: ['a', 'b', 'c', 'd'] });
  }
  await admin('admin_confirm_exam_note', { p_exam: 'VL26-01', p_text: 'Cho biết: $R = 8{,}31$' });
  await admin('admin_confirm_rights', { p_exam: 'VL26-01' });
  await admin('admin_set_exam_status', { p_exam: 'VL26-01', p_status: 'published', p_confirm_settings: true });
  await admin('admin_set_course_status', { p_course: 'vat-ly-2026', p_status: 'active' });
  await admin('admin_grant_resource', { p_resource: 'reading:topic:GIAT-CD01', p_student: PART });
  for (const course of ['toan-de-thi-2026', 'toan-theo-chuyen-de-2026', 'anh-luyen-de-2026', 'vat-ly-2026']) await admin('admin_grant_course', { p_course: course, p_student: FULL });
  server = createDevServer(undefined, BACKEND);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
afterEach(async () => {
  for (const context of contexts.splice(0)) await context.close();
  assert.deepEqual(errors.splice(0), []);
});
after(async () => { await browser?.close(); server?.close(); });

test('khách: mỗi môn đúng hai lối vào, bấm vào thì đăng nhập rồi quay về đúng trang', async () => {
  const { page, go } = await open(null);
  await go('/');
  await openSubject(page, 'toan');
  assert.deepEqual(await page.locator('.subject-entry b').allTextContents(), ['Chuyên đề', 'Đề luyện']);
  await shot(page, 'trang-chu-khach');
  assert.equal(await entry(page, 'Chuyên đề').locator('small').textContent(), 'Cần mã học');
  await entry(page, 'Chuyên đề').click();
  await page.waitForURL(/dang-nhap\.html\?ve=on-chuyen-de\.html%3Fmon%3Dtoan/);
});

test('chưa có quyền: trang chủ dẫn tới ô nhập mã, danh sách không hiện đề', async () => {
  const { page, go } = await open(STRANGER);
  await go('/');
  await openSubject(page, 'toan');
  assert.equal(await entry(page, 'Đề luyện').locator('small').textContent(), 'Cần mã học');
  await entry(page, 'Đề luyện').click();
  await page.waitForURL(/hoc-tap\.html#ma-hoc$/);
  await page.getByLabel('Mã học').waitFor();
  await go('/de-thi.html?mon=toan');
  await page.getByRole('link', { name: 'Nhập mã học' }).waitFor();
  assert.equal(await page.locator('.row').count(), 0);
  await go('/on-chuyen-de.html?ma=GIAT-CD01'); // mở thẳng đường dẫn chưa có quyền
  await page.getByRole('link', { name: 'Nhập mã học' }).waitFor();
});

test('Toán, có quyền một phần: từ trang chủ tới kết quả, bài dở được mở lại, Quay lại của trình duyệt không mất bài', async () => {
  const { page, go } = await open(PART, { viewport: PHONE });
  await go('/');
  await openSubject(page, 'toan');
  assert.equal(await entry(page, 'Chuyên đề').locator('small').textContent(), 'Được học 1/2 chuyên đề');
  await fits(page, 'trang chủ');
  await shot(page, 'toan-1-trang-chu');
  await entry(page, 'Chuyên đề').click();
  await page.locator('.row').first().waitFor();
  assert.equal(await page.locator('.row').count(), 1);
  await page.locator('.row', { hasText: 'Còn 15/15 lượt' }).getByRole('link').first().click();
  await page.getByText('Bạn còn 15/15 lượt cho chuyên đề này').waitFor();
  await fits(page, 'chuyên đề');
  await page.getByRole('button', { name: 'Làm bài' }).first().click();
  await page.waitForURL(/lam-de/);
  await page.locator('.exam-room').waitFor();
  await page.goBack();
  await page.getByText('Bạn còn 14/15 lượt cho chuyên đề này').waitFor();
  await go('/');
  await page.locator('.next-step').getByRole('link', { name: 'Làm tiếp' }).waitFor();
  await shot(page, 'toan-2-bai-do');
  await page.locator('.next-step a').click();
  await page.locator('.exam-room').waitFor();
  await hand(page);
  await fits(page, 'kết quả');
  await shot(page, 'toan-3-ket-qua');
  assert.equal(await page.getByText('Xem giải ngay').count(), 0);
  await noDeadEnd(page);
  assert.equal(await page.locator('.next-up .button:not(.button--plain)').count(), 1, 'bài chờ đáp án vẫn có một lối đi tiếp');
});

test('Vật lý: dữ kiện chung và hình, số lượt trước khi làm, phiên hết hạn vẫn giữ câu trả lời, cỡ chữ 200%', async () => {
  const { page, go } = await open(FULL, { viewport: PHONE, backend: bank });
  await go('/');
  await openSubject(page, 'vat-ly');
  await entry(page, 'Đề luyện').click();
  await page.waitForURL(/khoa-hoc/);
  await page.locator('.row', { hasText: 'Còn 15/15 lượt' }).getByRole('link').first().click();
  await page.getByText('Bạn còn 15/15 lượt cho đề này').waitFor();
  await shot(page, 'ly-1-truoc-khi-lam');
  await page.getByRole('button', { name: 'Bắt đầu làm bài' }).click();
  await page.locator('.player').waitFor();
  await page.goto(`${page.url().split('#')[0]}#5`);
  await page.reload();
  await page.getByRole('heading', { name: 'Dữ kiện dùng cho câu 5 và 6' }).waitFor();
  await shot(page, 'ly-2-du-kien-chung');
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  assert.ok(await page.locator('.player__clock').isVisible(), 'cỡ chữ 200%: mất đồng hồ');
  await page.locator(`.choice input[value=${KEYS.single}]`).check();
  await fits(page, 'cỡ chữ 200%');
  await shot(page, 'ly-3-chu-200');
  await saved(page);
  await hand(page);
  await noDeadEnd(page);
  await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
  await fixMistakes(page, /lam-bai/, 'ly-4-sua-cau-sai');
});

test('Tiếng Anh: đoạn đọc và ô trống, phiên hết hạn giữa bài thì có lối đăng nhập và câu trả lời còn nguyên', async () => {
  const { page, network, go } = await open(FULL);
  await go('/');
  await openSubject(page, 'tieng-anh');
  assert.equal(await entry(page, 'Chuyên đề').locator('small').textContent(), 'Luyện theo dạng bài');
  await entry(page, 'Đề luyện').click();
  await page.getByRole('button', { name: /^Làm bài/ }).click();
  await page.getByText('Bạn còn 15/15 lượt cho đề này').waitFor();
  await page.getByRole('dialog').getByRole('button', { name: 'Bắt đầu làm bài' }).click();
  await page.locator('.exam-room').waitFor();
  const room = page.url();
  await shot(page, 'anh-1-phong-thi');
  const option = page.locator('.exam-room input[type=radio]').first();
  await option.check({ force: true });
  await saved(page);
  network.expired = true;
  await page.locator('.exam-room input[type=radio]').nth(1).check({ force: true });
  const login = page.getByRole('link', { name: 'Đăng nhập lại để làm tiếp' });
  await login.waitFor();
  assert.match(await login.getAttribute('href'), /dang-nhap\.html\?ve=lam-de\.html/);
  network.expired = false; // đăng nhập lại xong thì quay về đúng bài
  await page.goto(`${origin}/quyen-rieng-tu.html`);
  await page.goto(room);
  await page.locator('.exam-room').waitFor();
  assert.ok(await page.locator('.exam-room input[type=radio]').nth(1).isChecked(), 'mất câu trả lời khi phiên hết hạn');
  await saved(page);
  await hand(page);
  await shot(page, 'anh-2-ket-qua');
  await noDeadEnd(page);
  await go('/hoc-tap.html#bai-da-lam');
  await page.locator('#bai-da-lam .row', { hasText: 'Đề giả GIA26-01' }).waitFor();
  await page.locator('#bai-da-lam .row', { hasText: 'Đề 1', hasNotText: 'Sửa câu sai' }).waitFor(); // hai kho bài trong một danh sách
  await shot(page, 'goc-hoc-tap');
  // Số trên trang phải đúng bằng số máy chủ trả; bộ lọc nằm trên địa chỉ nên tải lại vẫn giữ.
  await page.locator('.stat-subject', { hasText: 'Tiếng Anh' }).getByRole('button', { name: 'Xem chi tiết' }).click();
  const { attempts, answers } = await bank.rpc(FULL, 'study_stats', { p_subject: 'tieng-anh' });
  const tile = (label) => page.locator('.stat', { hasText: label });
  await tile('Câu khác nhau đã trả lời').locator('dd').first().filter({ hasText: String(answers.unique) }).waitFor();
  assert.match(await tile('Điểm trung bình đề luyện').textContent(), new RegExp(`${String(attempts.exam.average).replace('.', ',')}/10.*${attempts.exam.submitted} đã nộp`));
  assert.match(page.url(), /mon=tieng-anh/);
  await page.getByLabel('Thời gian').selectOption('custom');
  await page.getByLabel('Đến ngày').fill('2020-01-01');
  await page.getByText('Không có bài nào khớp bộ lọc.').waitFor();
  assert.equal(await tile('Đúng ngay lần đầu').locator('dd').first().textContent(), 'Chưa có dữ liệu');
  await page.reload();
  await page.getByText('Không có bài nào khớp bộ lọc.').waitFor();
  await page.getByLabel('Thời gian').selectOption('7');
  await page.locator('#bai-da-lam .row', { hasText: 'Đề giả GIA26-01' }).waitFor();
  await fits(page, 'thống kê');
  await shot(page, 'thong-ke');
});

test('sổ câu sai: ghim, xem lại đúng câu, biết trước số câu thật, hủy không mất lượt, luyện rồi tải lại vẫn là bộ cũ', async () => {
  const { page, go } = await open(FULL, { viewport: PHONE });
  const used = async () => (await reading.rows('select count(*)::int as n from private.study_attempts where user_id = $1', [FULL]))[0].n;
  await go('/so-cau-sai.html?mon=tieng-anh');
  await page.locator('.notebook__item').first().waitFor();
  await fits(page, 'sổ câu sai');
  await shot(page, 'so-cau-sai');
  await noDeadEnd(page);
  await page.locator('.notebook__item').first().getByRole('button', { name: 'Ghim câu này' }).click();
  await page.locator('.notebook__item').first().getByRole('button', { name: 'Bỏ ghim' }).waitFor();
  await page.getByLabel('Tình trạng').selectOption('pinned');
  await page.getByText('Đang xem 1/1 câu').waitFor();
  await page.reload();
  await page.getByText('Đang xem 1/1 câu').waitFor();
  const link = page.locator('.notebook__item h3 a').first();
  const question = decodeURIComponent((await link.getAttribute('href')).split('#')[1]);
  await link.click();
  await page.waitForURL(/ket-qua-de/);
  await page.locator(`[id="${question}"]`).getByRole('button', { name: 'Bỏ ghim' }).waitFor();
  assert.equal(await page.locator('.next-up').getByRole('button', { name: /^Sửa \d+ câu sai$/ }).count(), 1);
  await page.goBack();
  await page.getByText('Đang xem 1/1 câu').waitFor();

  await page.getByLabel('Tình trạng').selectOption('open');
  const before_ = await used();
  const ask = async () => { await page.getByRole('button', { name: 'Luyện lại' }).first().click(); await page.getByRole('dialog').getByLabel('Số câu').selectOption('40'); };
  await ask();
  await page.getByRole('dialog').getByText(/chỉ có \d+ câu phù hợp/).waitFor();
  await shot(page, 'so-cau-sai-chon');
  await page.getByRole('dialog').getByRole('button', { name: 'Quay lại' }).click();
  assert.equal(await used(), before_, 'hủy thì không tạo lượt');
  await ask();
  await page.getByRole('dialog').getByRole('button', { name: 'Bắt đầu' }).click();
  await page.waitForURL(/lam-de/);
  await page.locator('.exam-room').waitFor();
  const text = await page.locator('.exam-room__questions').textContent();
  await page.reload();
  await page.locator('.exam-room').waitFor();
  assert.equal(await page.locator('.exam-room__questions').textContent(), text);
  assert.equal(await used(), before_ + 1);
  await go('/so-cau-sai.html?mon=tieng-anh');
  await page.getByRole('link', { name: 'Tiếp tục bài' }).waitFor();
});

test('sổ câu sai Vật lý: ghim ở trang kết quả, mở lại đúng vị trí câu; mất mạng thì báo lỗi và thử lại được', async () => {
  const { page, go, network } = await open(FULL);
  await go('/so-cau-sai.html?mon=vat-ly');
  const link = page.locator('.notebook__item h3 a').first();
  const label = await link.textContent();
  await link.click();
  await page.waitForURL(/ket-qua\.html.*#cau-/);
  await page.getByRole('heading', { name: label.split(',')[0], exact: true }).waitFor();
  await page.getByRole('button', { name: 'Ghim câu này' }).click();
  await page.getByRole('button', { name: 'Bỏ ghim' }).waitFor();
  await go('/so-cau-sai.html?mon=vat-ly&trang_thai=pinned');
  await page.getByText('Đang xem 1/1 câu').waitFor();
  network.offline = true;
  await page.getByLabel('Tình trạng').selectOption('all');
  await page.getByRole('button', { name: 'Thử lại' }).waitFor();
  network.offline = false;
  await page.getByRole('button', { name: 'Thử lại' }).click();
  await page.getByText(/Đang xem \d+\/\d+ câu/).waitFor();
});

test('đề bị khóa vì thiếu chuyên đề: nói rõ còn mục nào và dẫn tới mục đó', async () => {
  await admin('admin_save_learning_path', { p_subject: 'toan', p_items: JSON.parse(JSON.stringify((await admin('admin_learning_path', { p_subject: 'toan' })).catalog.map((item) => ({ resource_id: item.resource_id, required: item.release_state === 'released', reason: 'Chưa mở' })))) });
  const { draft } = await admin('admin_learning_path', { p_subject: 'toan' });
  await admin('admin_activate_learning_path', { p_subject: 'toan', p_version: draft.version });
  const { page, go } = await open(FULL, { viewport: PHONE });
  await go('/');
  await openSubject(page, 'toan');
  assert.equal(await entry(page, 'Đề luyện').locator('small').textContent(), 'Còn 2 chuyên đề');
  await entry(page, 'Đề luyện').click();
  await page.getByText('Bạn cần hoàn thành 2 chuyên đề nữa để mở đề luyện').waitFor();
  assert.equal(await page.getByRole('button', { name: /^Làm bài/ }).count(), 0);
  await fits(page, 'đề bị khóa');
  await shot(page, 'de-bi-khoa');
  await page.locator('.missing-topics a').first().click();
  await page.waitForURL(/on-chuyen-de\.html\?ma=/);
  await admin('admin_activate_learning_path', { p_subject: 'toan', p_version: null });
});

test('hết 15 lượt: không còn nút làm bài, vẫn xem lại được; bộ lọc nằm trên địa chỉ', async () => {
  await useUp(FULL, 'GIAT-01', 15);
  const { page, go } = await open(FULL);
  await go('/de-thi.html?mon=toan');
  const row = page.locator('.row', { hasText: 'Đề giả GIAT-01' });
  await row.getByRole('link', { name: 'Hết lượt · Xem lại' }).waitFor();
  assert.equal(await row.getByRole('button').count(), 0);
  await shot(page, 'het-luot');
  await page.getByLabel('Lọc theo tiến độ').selectOption('done');
  assert.equal(await page.locator('.row').count(), 1);
  await row.getByRole('link', { name: 'Hết lượt · Xem lại' }).click();
  await page.waitForURL(/luyen-tap\.html\?mon=toan#da-lam$/);
  await page.locator('.row').first().waitFor();
  await page.goBack();
  await page.waitForURL(/loc=done/);
  await page.locator('.row').first().waitFor();
  assert.equal(await page.locator('.row').count(), 1);
  assert.equal(await page.getByLabel('Lọc theo tiến độ').inputValue(), 'done');
});

test('không tải được khóa học: báo lỗi và Thử lại được, khác với môn chưa có học liệu', async () => {
  const { page, network, go } = await open(FULL);
  network.broken = 'study_home';
  for (const url of ['/', '/mon-hoc.html?mon=toan']) {
    network.broken = 'study_home';
    await go(url);
    await page.getByText('Chưa tải được khóa học').waitFor();
    assert.equal(await page.getByText('đang được chuẩn bị').count(), 0);
    if (url === '/') await shot(page, 'loi-tai');
    network.broken = null;
    await page.getByRole('button', { name: 'Thử lại' }).click();
    // Trang chủ chỉ có ô môn: tải lại xong thì tách được môn chưa có học liệu.
    await (url === '/' ? page.getByRole('heading', { name: 'Đang chuẩn bị học liệu' }) : page.locator('.subject-entry small', { hasText: /chuyên đề/ }).first()).waitFor();
    assert.equal(await page.getByText('Chưa tải được khóa học').count(), 0);
  }
});

test('quản trị xem trước vẫn làm thử được và thấy đúng nhãn', async () => {
  const { page, go } = await open(ADMIN);
  await go('/de-thi.html?mon=toan');
  await page.getByText('Bạn đang xem bằng tài khoản quản trị').waitFor();
  assert.ok(await page.getByRole('button', { name: /^Làm bài/ }).count() > 0);
  await go('/on-chuyen-de.html?ma=GIAT-CD01');
  assert.ok(await page.getByRole('button', { name: /^Làm/ }).count() > 0);
});

test('mọi trang học sinh không tràn ngang ở 360, 390, 768, 1440 px', async () => {
  const urls = ['/', '/mon-hoc.html?mon=toan', '/mon-hoc.html?mon=vat-ly', '/on-chuyen-de.html?mon=toan', '/on-chuyen-de.html?ma=GIAT-CD01', '/de-thi.html?mon=toan', '/luyen-tap.html?mon=tieng-anh', '/hoc-tap.html', '/so-cau-sai.html', '/khoa-hoc.html?khoa=vat-ly-2026', '/lam-bai.html?de=VL26-01', '/luyen-chuyen-de.html?khoa=vat-ly-2026'];
  await Promise.all([360, 390, 768, 1440].map(async (width) => {
    const { page, go } = await open(FULL, { viewport: { width, height: 800 } });
    for (const url of urls) {
      await go(url);
      await page.waitForLoadState('networkidle');
      await fits(page, `${url} ở ${width}px`);
      if (width === 360) await noDeadEnd(page);
    }
  }));
});
