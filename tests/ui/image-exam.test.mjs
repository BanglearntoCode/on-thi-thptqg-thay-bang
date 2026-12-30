/** Đề và chuyên đề dạng ảnh trên trình duyệt, với hàm SQL thật chạy trong Node và học liệu giả. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { createDevServer } from '../../tools/dev-server.mjs';
import { imageExam, imageTopic, textExam } from '../fixtures/image-exam.mjs';
import { ADMIN, BACKEND, createReadingBackend, STUDENT } from './reading-backend.mjs';
import { pressSubmit } from './exam-gate.mjs';

/** Chuyên đề giả có thêm một bài lý thuyết dạng chữ. */
const topicWithText = () => {
  const topic = imageTopic();
  const { id } = topic.exam.exam;
  topic.exam.lessons.push({ id: `${id}-LT02`, position: 2, title: 'Bài dạng chữ giả', pages: [{ source: 'chep_lai', blocks: [
    { kind: 'text', text: '1. Công thức', heading: true }, { kind: 'text', lead: 'Nhãn $a$.', text: 'Nhãn $a$. Với $0<a\\ne1$ ta có $a^0=1$.' },
    { kind: 'media', path: `toan/${id}/${id}-LT02.h1.webp`, width: 600, height: 300, alt: 'Hình giả' }] }] });
  return topic;
};
const PHONE = { width: 375, height: 700 };
let server; let browser; let origin; let backend;
const errors = [];

async function open(path, { userId = STUDENT, viewport = { width: 1280, height: 860 } } = {}) {
  const context = await browser.newContext({ viewport });
  context.setDefaultTimeout(8000);
  const network = await backend.connect(context, userId);
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(`${page.url()} ${error.message}`));
  page.on('console', (message) => message.type() === 'error' && !/Failed to load resource/.test(message.text()) && errors.push(message.text()));
  await page.goto(origin + path);
  await page.locator('main h1').first().waitFor();
  return { page, network, close: () => context.close() };
}
const fits = async (page, name) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} bị tràn ngang`);
const begin = async (page, exam) => {
  await page.getByRole('button', { name: `Làm bài Đề giả ${exam}` }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Bắt đầu làm bài' }).click();
  await page.waitForURL(/lam-de/);
  await page.locator('.exam-room').waitFor();
};
const saved = (page) => page.locator('.player__save', { hasText: /^Đã lưu$/ }).waitFor();
const goTo = async (page, number) => {
  if (await page.locator('.player__toggle').isVisible()) await page.locator('.player__toggle').click();
  await page.getByRole('button', { name: new RegExp(`^Câu ${number}, (chưa xem|chưa làm|còn ý trống|đã làm)`) }).click();
};
const hand = async (page) => {
  await pressSubmit(page);
  const text = await page.getByRole('dialog').innerText();
  await page.getByRole('dialog').getByRole('button', { name: 'Nộp bài' }).click();
  await page.waitForURL(/ket-qua-de/);
  return text;
};

before(async () => {
  backend = await createReadingBackend([], { mathExams: [imageExam('GIAT-01'), imageExam('GIAT-02', { sort: 5002, collection: 'chuan', proposed: [1, 2] }), topicWithText(), { ...textExam(), exam: { ...textExam().exam, exam: { ...textExam().exam.exam, status: 'draft' } } }] });
  await backend.rows("update public.courses set status = 'active' where code like 'toan-%'");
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

test('danh sách chia nhóm, không hiện tên tác giả; mỗi môn chỉ thấy đề của mình', async () => {
  const { page, close } = await open('/de-thi.html?mon=toan');
  assert.deepEqual(await page.locator('.exam-group h2').allInnerTexts(), ['Đề các trường, các sở (1)', 'Đề ôn chuẩn cấu trúc 2026 (1)']);
  assert.equal(await page.getByText(/Tác giả|Tác Giả Giả/).count(), 0);
  assert.equal(await page.getByText('Chấm sau khi có đáp án').count(), 2);
  await page.goto(`${origin}/de-thi.html?mon=tieng-anh`);
  await page.locator('main h1').waitFor();
  assert.equal(await page.getByText('GIAT-01').count(), 0);
  await page.goto(`${origin}/de-thi.html?mon=khong-co`);
  await page.getByText('Không tìm thấy trang này').waitFor();
  await close();
});

test('điện thoại: ba dạng trả lời, phím chữ không nhầm sang câu khác, mất mạng, nộp thì chờ đáp án', async () => {
  const { page, network, close } = await open('/de-thi.html?mon=toan', { viewport: PHONE });
  await begin(page, 'GIAT-01');
  await page.locator('.exam-image[data-state="ready"]').first().waitFor();
  assert.ok(await page.locator('.cut').first().evaluate((node) => /^url\("https:/.test(getComputedStyle(node).backgroundImage)), 'chữ trong đề không có ảnh nền');
  await fits(page, 'trắc nghiệm');
  await page.getByRole('radio').nth(0).check();
  const figure = await page.locator('.question-card').evaluateAll((cards) => cards.findIndex((card) => card.querySelector('.cut-figure')));
  await goTo(page, figure + 1);
  await page.locator('[data-active] .cut-figure').click();
  await page.getByRole('dialog', { name: 'Phóng to hình' }).getByRole('button', { name: 'Đóng' }).click();

  await goTo(page, 4);
  for (const [statement, value] of [['a', 'Đúng'], ['b', 'Sai'], ['c', 'Sai']]) await page.getByRole('button', { name: `Câu 4, ý ${statement}: ${value}` }).click();
  await page.getByText('Còn 1 ý chưa chọn').waitFor();
  assert.match(await page.locator('.player__toggle').innerText(), /1\/6/, 'câu chọn dở chưa tính là xong');
  await page.getByRole('button', { name: 'Câu 4, ý d: Đúng' }).click();
  await page.getByRole('button', { name: 'Câu 4, ý d: Đúng' }).click();
  await page.getByText('Còn 1 ý chưa chọn').waitFor();
  await page.getByRole('button', { name: 'Câu 4, ý d: Đúng' }).click();
  await page.keyboard.press('a'); // câu đúng sai không nhận phím chữ
  await fits(page, 'đúng sai');

  await goTo(page, 5);
  const box = page.getByLabel('Trả lời câu 5');
  await box.fill('bốn');
  await box.blur();
  await page.getByText('Chỉ nhập số, ví dụ -4,41').waitFor();
  await box.fill('4,41');
  await page.getByRole('button', { name: 'Đổi dấu âm, dương' }).first().click();
  assert.equal(await box.inputValue(), '-4,41');
  await saved(page);
  network.offline = true;
  await goTo(page, 6);
  await page.getByLabel('Trả lời câu 6').fill('12');
  await page.getByText('Mất mạng, sẽ tự gửi lại').waitFor();
  page.on('dialog', (dialog) => dialog.accept());
  network.offline = false;
  await page.reload();
  await page.locator('.exam-room').waitFor();
  await saved(page);
  assert.equal(await page.getByLabel('Trả lời câu 5').inputValue(), '-4,41');
  assert.equal(await page.getByLabel('Trả lời câu 6').inputValue(), '12');
  assert.doesNotMatch(network.seen.map(({ body }) => body).join(), /"correct"|is_correct|explanation/, 'đáp án tới trình duyệt trước khi nộp');
  assert.match(await hand(page), /Còn 2 câu chưa làm:\s*2\s*3/);
  await page.getByText('Còn 6 câu chờ thầy nhập đáp án').waitFor();
  assert.equal(network.signed, 1, 'tải lại phòng thi và mở kết quả vẫn dùng đường dẫn ảnh đã xin, để trình duyệt khỏi tải ảnh lần nữa');
  assert.equal(await page.locator('.score').count(), 0, 'chưa có đáp án thì không được hiện điểm');
  await fits(page, 'kết quả');
  await close();
});

test('quản trị dán bảng đáp án; bài đang chờ được chấm, kết quả có điểm từng phần', async () => {
  const admin = await open('/admin/de-thi.html?mon=toan', { userId: ADMIN, viewport: PHONE });
  await admin.page.getByText('1 bài đang chờ điểm').waitFor();
  await fits(admin.page, 'danh sách quản trị');
  await admin.page.locator('.row', { hasText: 'GIAT-01' }).getByRole('link', { name: 'Nhập đáp án' }).click();
  await admin.page.locator('.key-grid').first().waitFor();
  await fits(admin.page, 'nhập đáp án');
  await admin.page.getByText('Dán cả bảng đáp án').click();
  await admin.page.getByLabel('Bảng đáp án').fill('1A 2B 3C 4ĐSĐĐ 5:-4,41');
  await admin.page.getByRole('button', { name: 'Điền vào các ô' }).click();
  await admin.page.getByText('Đã điền 5 ô').waitFor();
  await admin.page.getByLabel('Đáp án câu 6').fill('mười');
  await admin.page.getByRole('button', { name: 'Lưu đáp án' }).click();
  await admin.page.getByText('Câu 6 chưa đúng dạng').waitFor();
  await admin.page.getByLabel('Đáp án câu 6').fill('12');
  await admin.page.getByRole('button', { name: 'Lưu đáp án' }).click();
  await admin.page.getByText('Đã lưu 6 đáp án, chấm lại 1 bài').waitFor();
  await admin.close();

  const { page, close } = await open('/luyen-tap.html?mon=toan#da-lam');
  await page.getByRole('link', { name: 'Đề giả GIAT-01' }).click();
  await page.waitForURL(/ket-qua-de/);
  // Câu 1 đúng 0,25; câu 4 đúng ba ý 0,5; câu 5 và 6 đúng 1.
  assert.equal(await page.locator('.score b').innerText(), '1,75');
  await page.getByText(/^Đúng 3\/6 câu, 1 câu đúng một phần, bỏ trống 2 câu\./).waitFor();
  assert.equal(await page.getByText(/Tác giả|Tác Giả Giả/).count(), 0);
  assert.deepEqual(await page.locator('.part-scores li').allInnerTexts(), ['Trắc nghiệm: 0,25/0,75', 'Đúng sai: 0,5/1', 'Trả lời ngắn: 1/1']);
  await page.getByRole('button', { name: 'Câu 4, Đúng một phần' }).click();
  await page.locator('.truth-row[data-result="wrong"]', { hasText: 'Em chọn Sai' }).waitFor();
  await close();
});

test('duyệt đáp án đề xuất: chưa duyệt thì không dùng để chấm', async () => {
  const { page, close } = await open('/admin/de-thi.html?mon=toan#duyet-dap-an', { userId: ADMIN });
  await page.getByText('30 đáp án đề xuất, chưa được giáo viên kiểm tra').waitFor();
  await page.locator('.result-part', { hasText: 'Đề giả GIAT-02' }).getByRole('button', { name: 'Xác nhận đáp án này' }).first().click();
  await page.getByText('Câu 1: đã lưu đáp án.').waitFor();
  assert.deepEqual(await backend.rows("select question_id from private.thpt_answers where review_status = 'ok' and question_id like 'GIAT-02%'"), [{ question_id: 'GIAT-02-Q01' }]);
  await close();
});

test('chuyên đề: lý thuyết, bộ 20 câu; luyện ngẫu nhiên nhắc khi chưa có đáp án', async () => {
  const { page, close } = await open('/khoa-hoc.html?khoa=toan-theo-chuyen-de-2026', { viewport: PHONE });
  await page.waitForURL(/on-chuyen-de/);
  await page.getByRole('link', { name: 'Chuyên đề giả' }).click();
  await page.getByText('Bài lý thuyết giả').click();
  await page.locator('.topic-lesson img').nth(1).waitFor();
  await page.getByRole('button', { name: 'Đã đọc xong' }).click();
  await page.getByText('Đã đọc', { exact: true }).waitFor();
  const text = page.locator('.topic-lesson', { hasText: 'Bài dạng chữ giả' });
  await text.locator('summary').click();
  await text.getByRole('heading', { name: '1. Công thức' }).waitFor();
  await text.getByText('Chép lại thành chữ từ tài liệu gốc').waitFor();
  await text.locator('p > b .katex').waitFor();
  assert.doesNotMatch(await text.innerText(), /\$|<b/);
  await text.locator('.math-figure img').waitFor();
  await fits(page, 'chuyên đề');
  await page.locator('.row', { hasText: 'Bộ 2' }).getByRole('button', { name: 'Làm bài' }).click();
  await page.waitForURL(/lam-de/);
  await page.locator('.palette__item').first().waitFor(); // địa chỉ đổi trước khi đề tải xong
  assert.equal(await page.locator('.palette__item').count(), 2);
  assert.equal(await page.locator('.player__clock').count(), 0);
  await page.getByRole('radio').first().check();
  await saved(page);
  await hand(page);
  await page.getByRole('link', { name: 'Về chuyên đề' }).click();
  await page.getByText('Đã nộp, 2 câu chờ đáp án').waitFor();
  await page.goto(`${origin}/luyen-tap.html?mon=toan`);
  const practise = page.locator('.row', { has: page.getByRole('button', { name: 'Luyện' }) }).getByRole('button', { name: 'Luyện' });
  await practise.click();
  await page.getByText('chưa có câu nào có đáp án').waitFor();
  await page.getByLabel('Chỉ lấy câu chấm được ngay').uncheck();
  await practise.click();
  await page.waitForURL(/lam-de/);
  await close();
});

test('ảnh lỗi: có nút tải lại; học sinh không có quyền không thấy đề', async () => {
  const { page, network, close } = await open('/de-thi.html?mon=toan');
  network.brokenImages = true;
  await begin(page, 'GIAT-02');
  await page.getByText('Chưa tải được ảnh của câu này').first().waitFor();
  network.brokenImages = false;
  await page.getByRole('button', { name: 'Tải lại ảnh' }).first().click();
  await page.locator('.exam-image[data-state="ready"]').first().waitFor();
  await close();
  const other = '00000000-0000-0000-0000-0000000000a9';
  await backend.rows('insert into auth.users values ($1)', [other]);
  const stranger = await open('/de-thi.html?mon=toan', { userId: other });
  await stranger.page.getByRole('link', { name: 'Nhập mã học' }).waitFor();
  assert.equal(await stranger.page.locator('.row').count(), 0);
  await stranger.close();
});

test('câu dạng chữ: công thức, bảng, hình riêng đúng chỗ; không tải ảnh cả câu; lời giải vẽ được LaTeX', async () => {
  for (const viewport of [PHONE, { width: 768, height: 1024 }, { width: 1280, height: 860 }]) {
    const { page, network, close } = await open('/de-thi.html?mon=toan', { viewport });
    await backend.rows("update private.thpt_exams set status = 'published' where id = 'GIAT-03'");
    await page.reload();
    await begin(page, 'GIAT-03');
    await page.locator('.math-text .katex').first().waitFor();
    assert.equal(await page.locator('.cut').count(), 0);
    assert.equal(await page.locator('.math-text .table td').count(), 2);
    assert.match(await page.locator('.math-text').first().innerText(), /<2/);
    await fits(page, 'câu có bảng');
    await goTo(page, 3);
    await page.locator('.math-figure img').first().waitFor();
    await page.getByRole('button', { name: 'Phóng to hình trong đề' }).first().click();
    await page.getByRole('dialog', { name: 'Phóng to ảnh' }).getByRole('button', { name: 'Đóng' }).click();
    await goTo(page, 4);
    await page.locator('.truth-row .math-figure img').waitFor();
    await fits(page, 'ý có hình');
    assert.ok(network.seen.length > 0);
    page.on('dialog', (dialog) => dialog.accept());
    await hand(page);
    await fits(page, 'kết quả');
    await close();
  }
  await backend.rows("update private.thpt_exams set status = 'archived' where id = 'GIAT-03'");
  const list = await open('/admin/de-thi.html?mon=toan', { userId: ADMIN, viewport: PHONE });
  await list.page.getByText('Đang ẩn (1)').click();
  await list.page.locator('.row', { hasText: 'GIAT-03' }).waitFor();
  await fits(list.page, 'danh sách đang ẩn');
  await list.close();
  await backend.rows("update private.thpt_exams set status = 'draft' where id = 'GIAT-03'");
  const { page, close } = await open('/admin/de-thi.html?de=GIAT-03', { userId: ADMIN });
  await page.locator('.math-text .katex').first().waitFor();
  assert.match(await page.locator('#GIAT-03-Q01').innerText(), /x<2/);
  await page.locator('#GIAT-03-Q01').getByText('Phân tích thêm').click();
  await page.getByText('Kiến thức: Phân số.').first().waitFor();
  await page.locator('#GIAT-03-Q01').getByText('Ảnh gốc để đối chiếu').click();
  await page.locator('#GIAT-03-Q01 .crop img').waitFor();
  await close();
});
