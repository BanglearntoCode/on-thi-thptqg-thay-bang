/** Kỳ thi riêng trên trình duyệt: menu, trang kỳ thi, phòng thi trọn bộ, kéo thả, luyện tập, trang kết quả. Dữ liệu giả, hàm SQL thật. */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { createDatabase } from '../../supabase/tests/database.mjs';
import { createDevServer } from '../../tools/dev-server.mjs';
import { createSet, grantSet } from '../fixtures/program-set.mjs';
import { ADMIN, BACKEND, createBankBackend, STUDENT } from './bank-backend.mjs';
import { pressSubmit } from './exam-gate.mjs';

const SHOTS = process.env.ANH;
/** Tài khoản không có quyền học. */
const OTHER = '00000000-0000-0000-0000-0000000000b7';
const SIZES = { 360: { width: 360, height: 740 }, 1366: { width: 1366, height: 768 } };
const TYPES = ['single_choice', 'multiple_choice', 'true_false_group', 'fill_blank', 'drag_drop'];
const errors = [];
let server; let browser; let origin; let bank;

const shot = async (page, name, fullPage = false) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `ky-thi-${name}.png`), fullPage }); } };
const fits = async (page, name) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} tràn ngang`);
async function open(user = STUDENT, { width = 1366, touch = false } = {}) {
  const context = await browser.newContext({ viewport: SIZES[width] ?? { width, height: 800 }, hasTouch: touch, isMobile: touch });
  context.setDefaultTimeout(8000);
  const network = user ? await bank.connect(context, user) : await connectGuest(context);
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(`${page.url()} ${error.message}`));
  page.on('console', (message) => { if (/Content Security Policy/.test(message.text())) errors.push(message.text()); });
  return { page, network, close: () => context.close() };
}
/** Khách thật: không có phiên trên máy, máy chủ gọi bằng vai trò anon. */
async function connectGuest(context) {
  const network = { seen: [] };
  await context.route(`${BACKEND.url}/**`, async (route) => {
    const name = /\/rpc\/(\w+)$/.exec(new URL(route.request().url()).pathname)?.[1];
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    network.seen.push({ name });
    if (!['program_list', 'program_free'].includes(name)) return route.fulfill({ json: name === 'exam_day' ? null : [], headers });
    return route.fulfill({ json: await bank.guest(name), headers });
  });
  return network;
}
const setStatus = (code, status) => bank.rpc(ADMIN, 'admin_set_program_status', { p_program: code, p_status: status });
const programLinks = (page) => page.locator('.site-nav [data-program]');
const NAMES = ['Môn học', 'TSA', 'HSA', 'Tin tuyển sinh', 'Gói học'];
const enterRoom = async (page) => { await page.getByRole('button', { name: 'Vào phòng thi' }).click(); await page.locator('.player__stage').waitFor(); };
const saved = (page) => page.locator('.player__save', { hasText: /^Đã lưu$/ }).waitFor();
const cell = (page, number) => page.locator('.player__side .palette__item').nth(number - 1);
const next = (page) => page.getByRole('button', { name: 'Câu tiếp' }).click();
/** Kéo bằng con trỏ thật: nhấn, nhích, tới nơi, thả. */
async function drag(page, from, to) {
  const [a, b] = [await from.boundingBox(), await to.boundingBox()];
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 12, a.y + a.height / 2 + 4);
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(80); // trang bỏ qua cú bấm trong 50 ms sau khi thả, người thật không bấm nhanh như vậy
}
const slot = (page, key) => page.locator('.slot').nth(key - 1);
const tile = (page, key) => page.locator('.tray .tile', { hasText: `Nội dung giả ${key}` });

before(async () => {
  const { db } = await createDatabase();
  bank = await createBankBackend({ db, content: { steps: [['media', []]] }, imported: true });
  await createSet(bank.rows, { code: 'GIA27-01', plan: [TYPES, TYPES, TYPES], grouped: true });
  await bank.rows("update public.programs set status = 'hidden' where code = 'tsa'");
  await grantSet(bank.rows, STUDENT);
  await bank.rows('insert into auth.users (id) values ($1)', [OTHER]);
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

test('kỳ thi đang ẩn: học sinh không thấy mục nào; quản trị thấy và bật được', async () => {
  const student = await open();
  await student.page.goto(`${origin}/hoc-tap.html#mon-dang-hoc`);
  await student.page.locator('main h1').waitFor();
  await student.page.waitForLoadState('networkidle');
  assert.equal(await student.page.locator('[data-program]').count(), 0);
  await student.page.goto(`${origin}/luyen-thi.html?ky=tsa`);
  await student.page.getByRole('heading', { name: 'Không tìm thấy trang này' }).waitFor();
  await student.page.goto(`${origin}/luyen-thi.html`);
  await student.page.getByText('Khóa luyện đang được chuẩn bị').waitFor();
  await student.close();

  const admin = await open(ADMIN);
  await admin.page.goto(`${origin}/tin.html`);
  await programLinks(admin.page).first().waitFor();
  assert.deepEqual(await programLinks(admin.page).evaluateAll((nodes) => nodes.map((node) => [...node.children].map((child) => child.textContent))), [['TSA', 'Đang ẩn'], ['HSA', 'Đang ẩn']]);
  await admin.page.goto(`${origin}/admin/#ky-thi`);
  const tsa = admin.page.locator('[data-program="tsa"]');
  await tsa.getByText('Đang ẩn').waitFor();
  await shot(admin.page, 'quan-tri');
  await tsa.getByRole('button', { name: 'Hiện "Đang chuẩn bị"' }).click();
  await admin.page.getByRole('dialog').getByRole('button', { name: /Đồng ý|Tiếp tục|Hiện|Xác nhận/ }).first().click();
  await tsa.getByText('Đang chuẩn bị', { exact: true }).waitFor();
  await admin.page.goto(`${origin}/luyen-thi.html`);
  await admin.page.locator('main [data-program="tsa"]').getByText('Đang chuẩn bị').waitFor();
  assert.equal(await admin.page.getByRole('link', { name: 'Vào khóa TSA' }).count(), 0, 'chưa mở thì không bấm vào được');
  await setStatus('tsa', 'active');
  await setStatus('hsa', 'coming_soon');
  await admin.close();
});

test('menu trên máy tính, ô trên điện thoại, trang kỳ thi', async () => {
  const wide = await open();
  await wide.page.goto(`${origin}/tin.html`);
  await programLinks(wide.page).first().waitFor();
  assert.deepEqual(await wide.page.locator('.site-nav a').evaluateAll((nodes) => nodes.slice(0, 5).map((node) => node.firstChild.textContent)), NAMES);
  // Vẽ lại từ danh sách nhớ trong phiên rồi từ máy chủ: không trùng mục.
  await wide.page.reload();
  await wide.page.waitForLoadState('networkidle');
  assert.equal(await programLinks(wide.page).count(), 2);
  await wide.page.goto(`${origin}/hoc-tap.html#mon-dang-hoc`);
  await wide.page.locator('.app-side [data-program]').first().waitFor();
  assert.deepEqual(await wide.page.locator('.app-nav a').evaluateAll((nodes) => nodes.slice(0, 5).map((node) => node.querySelector('span').textContent)), ['Trang chủ', 'Môn học', 'TSA', 'HSA', 'Luyện đề']);
  await shot(wide.page, 'goc-hoc-tap');
  await wide.page.goto(`${origin}/luyen-thi.html`);
  await wide.page.getByRole('link', { name: 'Vào khóa TSA' }).waitFor();
  await shot(wide.page, 'hai-the', true);
  await wide.page.goto(`${origin}/hoc-tap.html#mon-dang-hoc`);
  await wide.page.locator('.app-side [data-program="tsa"]').click();
  await wide.page.locator('[data-set="GIA27-01"]').waitFor();
  await shot(wide.page, 'trang-tsa', true);
  await wide.page.getByRole('tab', { name: 'Luyện từng phần' }).click();
  assert.equal(await wide.page.locator('[data-exam]').count(), 3);
  await shot(wide.page, 'tung-phan', true);
  await wide.close();

  const small = await open(STUDENT, { width: 360, touch: true });
  await small.page.goto(`${origin}/hoc-tap.html#mon-dang-hoc`);
  await small.page.locator('main [data-program="tsa"]').waitFor();
  assert.equal(await small.page.locator('.app-nav li').filter({ visible: true }).count(), 5, 'thanh dưới vẫn năm mục');
  await fits(small.page, 'môn học');
  await shot(small.page, 'o-dien-thoai');
  await small.page.locator('main [data-program="tsa"]').tap();
  await small.page.locator('[data-set="GIA27-01"]').waitFor();
  await fits(small.page, 'trang TSA');
  await small.page.goto(`${origin}/hoc-tap.html#mon-dang-hoc`);
  await small.page.locator('main [data-program="hsa"]').tap();
  await small.page.getByRole('heading', { name: 'HSA: Đánh giá năng lực' }).waitFor();
  await small.close();
});

test('TSA đang mở, HSA sắp có: khách và học sinh thấy hai mục riêng, bấm vào đúng trang của từng kỳ thi', async () => {
  for (const user of [null, STUDENT]) {
    const { page, network, close } = await open(user);
    await page.goto(`${origin}/tin.html`);
    await programLinks(page).first().waitFor();
    assert.deepEqual(await programLinks(page).evaluateAll((nodes) => nodes.map((node) => [...node.children].map((child) => child.textContent))), [['TSA'], ['HSA', 'Sắp có']]);
    await programLinks(page).nth(1).click();
    await page.getByRole('heading', { name: 'HSA: Đánh giá năng lực' }).waitFor();
    for (const text of ['Đại học Quốc gia Hà Nội', 'Đợt thi tới', 'Đang chuẩn bị']) await page.locator('main').getByText(text, { exact: true }).waitFor();
    assert.equal(await page.locator('main [data-program]').count(), 1, 'chỉ có HSA');
    assert.equal(await page.locator('main .button').count(), 0, 'không có nút vào học');
    assert.ok(!network.seen.some(({ name }) => name === 'program_home'));
    await fits(page, 'giới thiệu HSA');
    await shot(page, `hsa-${user ? 'hoc-sinh' : 'khach'}`);
    await programLinks(page).first().click();
    if (user) await page.locator('[data-set="GIA27-01"]').waitFor();
    else {
      await page.getByRole('heading', { name: 'TSA: Đánh giá tư duy' }).waitFor();
      assert.match(page.url(), /luyen-thi\.html\?ky=tsa$/, 'khách không bị đẩy sang đăng nhập');
      await shot(page, 'tsa-khach');
      await page.getByRole('link', { name: 'Đăng nhập để vào khóa TSA' }).click();
      await page.waitForURL(/dang-nhap\.html\?.*luyen-thi/);
    }
    await close();
  }
});

test('đề TSA miễn phí: khách thấy ngay đầu trang, nhãn ở trang chủ chỉ có khi có đề, làm xong được mời xem khóa', async () => {
  const before = await open(null, { width: 360 });
  await before.page.goto(`${origin}/`);
  await before.page.waitForLoadState('networkidle');
  await before.page.locator('#lam-tsa').waitFor();
  assert.equal(await before.page.locator('#lam-tsa .badge').isVisible(), false, 'chưa có đề miễn phí thì không gắn nhãn');
  await bank.rpc(ADMIN, 'admin_set_free_set', { p_set: 'GIA27-01', p_free: true });
  await before.page.reload();
  await before.page.locator('#lam-tsa .badge').waitFor();
  const boxes = await before.page.locator('.free-pick').evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().bottom));
  assert.ok(boxes.every((bottom) => bottom < 740), 'thấy cả hai nút không phải cuộn');
  await fits(before.page, 'trang chủ');
  await shot(before.page, 'trang-chu-mien-phi-360');
  await before.page.locator('#lam-tsa').click();
  const cards = before.page.locator('.free-card');
  await cards.first().waitFor();
  assert.equal(await cards.count(), 3);
  assert.ok(await before.page.evaluate(() => document.querySelector('.free-zone').getBoundingClientRect().top < document.querySelector('.facts').getBoundingClientRect().top));
  await fits(before.page, 'TSA miễn phí');
  await shot(before.page, 'tsa-mien-phi-360', true);
  assert.match(await cards.first().getByRole('link').getAttribute('href'), /dang-nhap\.html\?ve=lam-bai/);
  await before.close();

  const wide = await open(null);
  await wide.page.goto(`${origin}/`);
  await wide.page.locator('#lam-tsa .badge').waitFor();
  await shot(wide.page, 'trang-chu-mien-phi-1366');
  await wide.page.goto(`${origin}/luyen-thi.html?ky=tsa`);
  await wide.page.locator('.free-card').first().waitFor();
  await shot(wide.page, 'tsa-mien-phi-1366');
  await wide.close();

  const { page, close } = await open(OTHER);
  await page.goto(`${origin}/luyen-thi.html?ky=tsa`);
  await page.locator('.free-card').first().getByText(/^Còn \d+\/\d+ lượt$/).waitFor();
  await page.locator('.free-card').first().getByRole('link').click();
  await page.locator('.panel .exam-tag').getByText('Miễn phí').waitFor();
  await page.getByRole('button', { name: 'Làm có tính giờ' }).click();
  await page.locator('.player__meta').getByText('Miễn phí').waitFor();
  await page.keyboard.press('b');
  await saved(page);
  await pressSubmit(page);
  await page.getByRole('dialog').getByRole('button', { name: 'Nộp bài' }).click();
  await page.locator('.free-next').getByRole('link', { name: 'Xem khóa TSA' }).waitFor();
  await close();
  await bank.rpc(ADMIN, 'admin_set_free_set', { p_set: 'GIA27-01', p_free: false });
});

test('menu đầu trang ở mọi độ rộng: chữ không xuống dòng, không tràn, không đè nhau', async () => {
  // Quản trị viên khi cả hai kỳ thi đang ẩn là lúc menu dài nhất.
  const check = async (user, label) => {
    for (const width of [360, 761, 820, 1024, 1280]) {
      const { page, close } = await open(user, { width });
      await page.goto(`${origin}/tin.html`);
      await programLinks(page).first().waitFor({ state: 'attached' });
      const toggle = page.locator('.nav-toggle');
      if (await toggle.isVisible()) { await toggle.click(); await programLinks(page).nth(1).waitFor(); }
      const seen = await page.evaluate(() => {
        const boxes = [...document.querySelectorAll('.site-nav a')].map((node) => node.getBoundingClientRect());
        const range = document.createRange();
        const lines = [...document.querySelectorAll('.site-nav a')].map((node) => { range.selectNodeContents(node.firstChild); return range.getClientRects().length; });
        const header = document.querySelector('.site-header').getBoundingClientRect();
        return { lines, tall: Math.max(...boxes.map((box) => box.height)), rows: new Set(boxes.map((box) => Math.round(box.top))).size, open: document.querySelector('.nav-toggle').getBoundingClientRect().width > 0, header: header.height };
      });
      assert.ok(seen.lines.every((count) => count === 1) && seen.tall <= 48, `${label} ${width}: chữ xuống dòng`);
      assert.equal(seen.rows, seen.open ? 6 : 1, `${label} ${width}: mục lệch hàng`);
      if (!seen.open) assert.ok(seen.header < 80, `${label} ${width}: menu rơi xuống dòng thứ hai`);
      await fits(page, `${label} ${width}`);
      await shot(page, `menu-${label}-${width}`);
      await close();
    }
  };
  await check(null, 'khach');
  await check(STUDENT, 'hoc-sinh');
  await setStatus('tsa', 'hidden');
  await setStatus('hsa', 'hidden');
  await check(ADMIN, 'quan-tri');
  await setStatus('tsa', 'active');
});

test('thi trọn bộ: ba phần nối tiếp, tải lại đúng chỗ, che đề khi rời màn hình, kết quả đủ các bảng', async () => {
  const { page, network, close } = await open();
  await page.goto(`${origin}/phong-thi.html?de=GIA27-01`);
  await page.getByRole('button', { name: 'Bắt đầu thi thật' }).waitFor();
  const guide = page.locator('.guide__item');
  assert.equal(await guide.count(), 5, 'mỗi dạng một câu thử');
  await guide.nth(3).locator('.blank').fill('20');
  await guide.nth(3).getByRole('button', { name: 'Kiểm tra' }).click();
  await guide.nth(3).getByText('Đúng rồi').waitFor();
  await shot(page, 'huong-dan', true);
  await page.getByRole('button', { name: 'Bắt đầu thi thật' }).click();
  await page.getByRole('button', { name: 'Bắt đầu phần 1' }).waitFor();
  await shot(page, 'chuyen-phan-1');
  await page.getByRole('button', { name: 'Bắt đầu phần 1' }).click();
  await enterRoom(page);

  // Phần 1: đúng câu 1, thiếu một phương án câu 2, sai một ý câu 3, làm nửa câu 4, bỏ trống câu 5.
  await page.keyboard.press('b');
  await next(page);
  await page.locator('.choice', { hasText: 'Nội dung giả A' }).click();
  await next(page);
  for (const [index, value] of [[0, 'Đúng'], [1, 'Đúng'], [2, 'Đúng']]) await page.locator('.statement').nth(index).getByText(value, { exact: true }).click();
  await next(page);
  await page.getByRole('textbox', { name: 'Ô trống 1' }).fill('6,6');
  await page.waitForFunction(() => document.querySelectorAll('.player__side .palette__item')[3].dataset.state === 'part');
  assert.match(await cell(page, 4).getAttribute('aria-label'), /làm chưa đủ ý/);
  await saved(page);
  await shot(page, 'phong-dien-o');

  // Tải lại trang: đúng phần, đúng câu, còn câu trả lời.
  await page.reload();
  await enterRoom(page);
  assert.equal(await page.locator('.player__question').innerText(), 'Câu 4');
  assert.equal(await page.getByRole('textbox', { name: 'Ô trống 1' }).inputValue(), '6,6');

  // Rời toàn màn hình thì che đề, quay lại thì làm tiếp.
  await page.waitForFunction(() => document.fullscreenElement !== null);
  await page.evaluate(() => document.exitFullscreen());
  await page.getByRole('dialog', { name: 'Đề đang được che' }).waitFor();
  await shot(page, 'che-de');
  // Rời dưới 3 giây không tính là một lần.
  await page.waitForTimeout(3300);
  await page.getByRole('button', { name: 'Quay lại làm bài' }).click();
  await page.locator('.player__leaves', { hasText: 'Rời màn hình: 1' }).waitFor();

  await pressSubmit(page);
  const ask = page.getByRole('dialog', { name: 'Nộp phần 1?' });
  await ask.getByText(/làm chưa đủ ý/).first().waitFor();
  await shot(page, 'nop-phan');
  await ask.getByRole('button', { name: /Nộp/ }).last().click();
  await page.getByRole('button', { name: 'Bắt đầu phần 2' }).waitFor();
  await shot(page, 'chuyen-phan-2');
  assert.ok(!network.seen.some(({ body }) => /is_correct|"solution"/.test(body)), 'chưa xong bộ thì máy chủ không trả đúng sai');

  // Phần 2 có bài đọc: đứng yên khi sang câu cùng nhóm; kéo thả bằng chuột.
  await page.getByRole('button', { name: 'Bắt đầu phần 2' }).click();
  await enterRoom(page);
  const passage = page.locator('.player__passage .passage');
  await passage.evaluate((node) => { node.dataset.nho = '1'; });
  await page.locator('.choice', { hasText: 'Nội dung giả B' }).click();
  for (let step = 0; step < 4; step += 1) await next(page);
  assert.equal(await passage.getAttribute('data-nho'), '1', 'ngữ liệu không vẽ lại');
  await drag(page, tile(page, 'c3'), slot(page, 1));
  await drag(page, tile(page, 'c1'), slot(page, 2));
  assert.match(await slot(page, 2).innerText(), /c1/);
  await shot(page, 'keo-tha');
  await drag(page, slot(page, 1), slot(page, 2)); // chuyển thẻ giữa hai ô
  assert.match(await slot(page, 2).innerText(), /c3/);
  await drag(page, slot(page, 2), page.locator('.tray')); // trả thẻ về khay
  await tile(page, 'c3').click();
  await slot(page, 1).click();
  await tile(page, 'c1').focus();
  await page.keyboard.press('Enter');
  await slot(page, 2).focus();
  await page.keyboard.press('Enter');
  assert.deepEqual([await slot(page, 1).innerText(), await slot(page, 2).innerText()], ['Nội dung giả c3', 'Nội dung giả c1']);
  await saved(page);

  // Tô sáng chỉ lưu trên máy.
  await page.evaluate(() => { const range = document.createRange(); range.selectNodeContents(document.querySelector('.passage__text p')); getSelection().removeAllRanges(); getSelection().addRange(range); });
  await page.getByRole('button', { name: 'Tô sáng' }).click();
  await page.getByRole('button', { name: 'Xóa tô sáng' }).waitFor();
  await shot(page, 'to-sang');
  await pressSubmit(page);
  await page.getByRole('dialog', { name: 'Nộp phần 2?' }).getByRole('button', { name: /Nộp/ }).last().click();

  // Phần 3 để hết giờ: máy chủ chốt, trang chuyển sang kết quả.
  await page.getByRole('button', { name: 'Bắt đầu phần 3' }).click();
  await enterRoom(page);
  await page.locator('.choice', { hasText: 'Nội dung giả B' }).click();
  await saved(page);
  await bank.rows("update public.attempts set expires_at = now() - interval '1 millisecond' where set_slot = 3");
  await page.reload();
  await page.waitForURL(/ket-qua-ky-thi/);
  // Đề giả có 5 câu mỗi phần nên không ước tính điểm, chỉ ghi số câu đúng.
  await page.locator('.sheet-score__total').waitFor();
  assert.equal((await page.locator('.sheet-score__total').innerText()).replace(/\s+/g, ' '), 'Tổng số câu đúng 4/15');
  await page.getByText('Đúng 4, sai 3, bỏ trống 8').waitFor();
  await page.locator('.program-missed').getByText('3 câu').waitFor();
  await page.locator('.result__question .verdict').waitFor();
  await shot(page, 'ket-qua', true);
  await page.getByRole('button', { name: 'Xem các câu này' }).click();
  await page.getByText('Chọn thiếu: C.').waitFor();
  assert.equal(await page.locator('.palette--result .palette__item').count(), 3);
  await page.getByRole('button', { name: 'Câu tiếp' }).click();
  await page.locator('.statement-review').waitFor();
  assert.equal(await page.locator('.statement-review .is-wrong').count(), 1);
  await page.getByRole('button', { name: /^Tất cả/ }).click();
  await page.getByRole('button', { name: 'Đọc hiểu, câu 5, đúng' }).click();
  await page.locator('.review--split .passage').waitFor();
  await page.locator('.blank-review').first().waitFor();
  await shot(page, 'xem-keo-tha');
  await fits(page, 'kết quả');
  await close();
});

test('điện thoại: luyện tập, kéo bằng ngón tay, xem lời giải từng câu', async () => {
  const { page, close } = await open(STUDENT, { width: 360, touch: true });
  await page.goto(`${origin}/lam-bai.html?de=GIA27-01-P2`);
  await shot(page, 'gioi-thieu-phan-360', true);
  await page.getByRole('button', { name: 'Luyện tập' }).click();
  await page.waitForURL(/luot=/);
  await page.locator('.player__stage').waitFor();
  await fits(page, 'luyện tập');
  assert.equal(await page.locator('.player__clock').count(), 0, 'luyện tập không có đồng hồ');
  await page.locator('.choice', { hasText: 'Nội dung giả A' }).tap();
  await shot(page, 'luyen-tap-360');
  await page.getByRole('button', { name: 'Kiểm tra câu này' }).tap();
  await page.locator('.verdict--wrong').waitFor();
  assert.equal(await page.locator('.choice').count(), 0, 'xem lời giải rồi thì không đổi được');
  await shot(page, 'luyen-tap-loi-giai-360');
  await page.locator('.player__toggle').tap();
  await cell(page, 5).tap();
  const [from, to] = [tile(page, 'c3'), slot(page, 1)];
  await from.scrollIntoViewIfNeeded();
  const [a, b] = [await from.boundingBox(), await to.boundingBox()];
  const touch = await page.context().newCDPSession(page);
  const send = (type, x, y) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  await send('touchStart', a.x + 20, a.y + 20);
  for (let step = 1; step <= 6; step += 1) await send('touchMove', a.x + 20 + ((b.x + b.width / 2 - a.x - 20) * step) / 6, a.y + 20 + ((b.y + b.height / 2 - a.y - 20) * step) / 6);
  await shot(page, 'keo-ngon-tay-360');
  await send('touchEnd');
  await page.waitForTimeout(80); // như hàm drag: trang bỏ qua cú bấm ngay sau khi thả
  assert.match(await to.innerText(), /c3/);
  await tile(page, 'c1').tap();
  await slot(page, 2).tap();
  await page.getByRole('button', { name: 'Kiểm tra câu này' }).tap();
  await page.locator('.verdict--right').waitFor();
  await fits(page, 'xem kéo thả');
  await pressSubmit(page);
  await page.getByRole('dialog', { name: 'Kết thúc bài luyện?' }).getByRole('button', { name: /Kết thúc|Nộp/ }).last().click();
  await page.waitForURL(/ket-qua/);
  await page.locator('.score').waitFor();
  await fits(page, 'kết quả phần');
  await shot(page, 'ket-qua-360', true);
  await close();
});

test('phiếu điểm TSA: điểm ước tính, số câu từng phần, thông tin bài thi; lượt dừng giữa chừng ghi rõ và không vào biểu đồ', async () => {
  const fill = (count) => Array(count).fill('single_choice');
  await createSet(bank.rows, { code: 'GIA27-02', plan: [fill(40), fill(20), fill(40)] });
  /** counts: số câu đúng từng phần; thiếu phần nào thì dừng đề ở đó. */
  const run = async (counts) => {
    const set = await bank.rpc(STUDENT, 'start_set', { p_set: 'GIA27-02', p_client_id: crypto.randomUUID() });
    for (const [index, correct] of counts.entries()) {
      const attempt = await bank.rpc(STUDENT, 'enter_set_part', { p_attempt: set, p_slot: index + 1 });
      const { items } = await bank.rpc(STUDENT, 'attempt_content', { p_attempt: attempt });
      for (const [at, item] of items.entries()) if (at <= correct) await bank.rpc(STUDENT, 'save_response', { p_attempt: attempt, p_item: item.id, p_answer: { option: at < correct ? 'B' : 'A' }, p_revision: 0 });
      await bank.rpc(STUDENT, 'submit_attempt', { p_attempt: attempt });
    }
    if (counts.length < 3) await bank.rpc(STUDENT, 'stop_set', { p_attempt: set });
    return set;
  };
  const stopped = await run([28]);
  const first = await run([20, 10, 20]);
  const second = await run([28, 14, 28]);
  for (const width of [360, 1280]) {
    const { page, close } = await open(STUDENT, { width });
    await page.goto(`${origin}/ket-qua-ky-thi.html?luot=${second}`);
    const card = page.locator('.sheet-score__card');
    await card.waitFor();
    assert.equal((await card.innerText()).replace(/\s+/g, ' '), 'Điểm TSA ước tính 66,81 Số câu đúng: Tư duy Toán học: 28/40 Tư duy Đọc hiểu: 14/20 Tư duy Khoa học/Giải quyết vấn đề: 28/40 XEM TỪNG CÂU');
    assert.equal(await page.locator('.sheet-score__note').innerText(), 'Có thể lệch khoảng 5 điểm so với thi thật. Cao hơn khoảng 91% thí sinh năm 2026.');
    assert.deepEqual(await page.locator('.sheet-score__info dt').allInnerTexts(), ['Đề', 'Bắt đầu', 'Nộp bài', 'Thời gian làm', 'Kết quả']);
    assert.equal(await page.locator('.score').count(), 0, 'không còn hộp điểm cũ');
    const [left, right] = [await card.boundingBox(), await page.locator('.sheet-score__info').boundingBox()];
    assert.ok(width === 360 ? right.y >= left.y + left.height : right.x >= left.x + left.width, 'máy tính hai cột, điện thoại một cột với thẻ điểm ở trên');
    assert.equal(await page.locator('.sheet-details table').isVisible(), false, 'bảng từng phần mặc định đóng');
    assert.deepEqual(await page.locator('.program-history__score li > b').allInnerTexts(), ['52,99', '66,81'], 'lượt dừng giữa chừng không vào biểu đồ');
    await fits(page, `phiếu điểm ${width}`);
    await shot(page, `phieu-diem-${width}`);
    await page.locator('.sheet-details summary').click();
    await page.locator('.sheet-details table').waitFor();
    await fits(page, `bảng từng phần ${width}`);
    await card.getByRole('button', { name: 'Xem từng câu' }).click();
    await page.waitForFunction(() => { const { top } = document.querySelector('#tung-cau h2').getBoundingClientRect(); return top >= 60 && top < 300; });
    await shot(page, `phieu-diem-xem-cau-${width}`);
    await page.goto(`${origin}/ket-qua-ky-thi.html?luot=${first}`);
    await card.waitFor();
    await page.goto(`${origin}/ket-qua-ky-thi.html?luot=${stopped}`);
    await page.getByText('Bài dừng giữa chừng, phần chưa làm tính là bỏ trống nên điểm thấp hơn sức thật.').waitFor();
    assert.equal(await page.locator('.sheet-score__total b').innerText(), '37,58');
    assert.deepEqual(await page.locator('.sheet-score__parts li b').allInnerTexts(), ['28/40', '0/20', '0/40']);
    assert.equal(await page.locator('.sheet-score__note').innerText(), 'Có thể lệch khoảng 5 điểm so với thi thật.');
    await fits(page, `dừng giữa chừng ${width}`);
    await shot(page, `phieu-diem-dung-${width}`);
    await close();
  }
});
