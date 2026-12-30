/** Buổi thi thử chung trên trình duyệt: quản trị tạo, dòng ở trang chủ, phòng thi có khóa mềm trên cả hai kho câu, chờ kết quả, bảng xếp hạng. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import { chromium } from 'playwright';
import { createDevServer } from '../../tools/dev-server.mjs';
import { ADMIN, createDemo, NEWCOMER, STUDENT } from './demo-data.mjs';
import { pressSubmit } from './exam-gate.mjs';
import { BACKEND } from './reading-backend.mjs';

const SHOTS = process.env.MOCK_SHOTS;
let browser; let server; let origin; let demo;
before(async () => {
  demo = await createDemo();
  await demo.rows("update private.thpt_exams set status = 'draft' where id = 'GIAT-07'");
  await demo.rows("update public.exams set status = 'admin_only', restricted_at = now() where code = 'VL26-02'");
  server = createDevServer(undefined, BACKEND);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
beforeEach(async () => { await demo.rows('delete from private.mocks'); });
after(async () => { await browser.close(); server.close(); await demo.db.close(); });

async function open(user, address, { width = 1366, height = 800, ...more } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, ...more });
  await demo.connect(context, user);
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.errors = [];
  page.on('pageerror', (error) => page.errors.push(error.message));
  await page.goto(origin + address);
  return page;
}
const shot = async (page, name) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const create = (subject, exam) => demo.rpc(ADMIN, 'admin_save_mock', { p_id: null, p_mock: { subject, exam, opens_at: new Date(Date.now() + 3_600_000).toISOString(), minutes: 50, entry_minutes: 15, audience: 'all' } });
async function at(mock, minute) {
  await demo.rows('update private.mocks set opens_at = clock_timestamp() - make_interval(secs => $2::double precision * 60) where id = $1', [mock, minute]);
  await demo.rows('alter table public.attempts disable trigger user');
  await demo.rows('update public.attempts a set started_at = least(a.started_at, m.opens_at), expires_at = private.mock_ends(m) from private.mock_entries e join private.mocks m on m.id = e.mock_id where a.id = e.attempt_id and m.id = $1', [mock]);
  await demo.rows('alter table public.attempts enable trigger user');
  await demo.rows('update private.thpt_attempts a set started_at = least(a.started_at, m.opens_at), deadline_at = private.mock_ends(m) from private.mock_entries e join private.mocks m on m.id = e.mock_id where a.id = e.attempt_id and m.id = $1', [mock]);
}
const leaves = async (mock) => (await demo.rows('select leaves from private.mock_entries where mock_id = $1 and student_id = $2', [mock, STUDENT]))[0].leaves;
/** Giả chuyển tab. */
const hide = (page, hidden) => page.evaluate((value) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => value }); document.dispatchEvent(new Event('visibilitychange')); }, hidden);
const cover = (page) => page.getByRole('dialog', { name: 'Đề đang được che' });

test('quản trị tạo buổi thi: mặc định tối thứ Bảy 20:00, vào muộn 15 phút, chỉ gợi ý đề chưa mở; sửa và hủy được', async () => {
  const page = await open(ADMIN, '/admin/#thi-thu');
  await page.getByRole('button', { name: 'Tạo buổi thi' }).click();
  const editor = page.locator('.mock-editor');
  await editor.getByLabel(/^Môn/).selectOption('vat-ly');
  await editor.getByText('giữ cho thi thử, chưa ai làm').first().waitFor({ state: 'attached' });
  assert.equal(await editor.getByLabel(/^Đề/).inputValue(), 'VL26-02');
  const when = await editor.getByLabel('Giờ mở (giờ Việt Nam)').inputValue();
  assert.match(when, /T20:00$/);
  assert.equal(new Date(`${when.slice(0, 10)}T00:00:00Z`).getUTCDay(), 6);
  assert.equal(await editor.getByLabel(/Được vào muộn/).inputValue(), '15');
  await shot(page, 'quan-tri-tao-1366');
  await editor.getByRole('button', { name: 'Lưu buổi thi' }).click();
  const row = page.locator('.unit[data-mock]');
  await row.getByText('Sắp tới').waitFor();
  await row.getByRole('button', { name: 'Hủy buổi thi' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Đồng ý' }).click();
  await row.getByText('Đã hủy').waitFor();
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('trang chủ: một dòng gọn, ẩn khi không có buổi thi, không lộ tên đề', async () => {
  let page = await open(STUDENT, '/', { width: 360 });
  await page.locator('.subject-tile').first().waitFor();
  assert.equal(await page.locator('.mock-line').isVisible(), false);
  await page.locator('.week-strip li').first().waitFor();
  const before = await page.locator('#mon-hoc').evaluate((node) => node.getBoundingClientRect().top);
  await page.context().close();
  await create('toan', 'GIAT-07');
  for (const width of [360, 768, 1366]) {
    page = await open(STUDENT, '/', { width });
    const line = page.locator('.mock-line');
    await line.getByText('Buổi thi tới').waitFor();
    assert.ok((await line.boundingBox()).height <= 60, 'chỉ một dòng');
    assert.ok(!(await page.content()).includes('Đề Toán giả số 7'));
    if (width === 360) { await page.locator('.week-strip li').first().waitFor(); const { top } = await page.locator('#mon-hoc').evaluate((node) => ({ top: node.getBoundingClientRect().top })); assert.ok(top - before <= 90, `đẩy xuống ${top - before}px`); }
    await page.locator('.week-strip li').first().waitFor();
    assert.ok(await fits(page));
    await shot(page, `trang-chu-${width}`);
    await line.getByRole('link', { name: 'Xem' }).click();
    await page.getByText(/nữa là mở phòng thi/).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Vào phòng thi' }).count(), 0);
    assert.ok(await fits(page));
    await shot(page, `cho-${width}`);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  }
});

for (const [subject, exam] of [['toan', 'GIAT-07'], ['vat-ly', 'VL26-02']]) {
  test(`phòng thi ${subject}: đồng ý quy tắc, che đề khi rời, gõ chữ và xoay máy không tính, tải lại không tính, nộp rồi chờ kết quả`, async () => {
    const mock = await create(subject, exam);
    await at(mock, 1);
    const page = await open(STUDENT, `/thi-thu.html?buoi=${mock}`);
    await page.getByLabel('Biệt danh trên bảng xếp hạng').fill('Cú Đêm');
    await page.getByRole('button', { name: 'Vào phòng thi' }).click();
    await page.getByText('Bạn đánh dấu đồng ý với quy tắc trước nhé').waitFor();
    await page.getByLabel('Tôi đã đọc và đồng ý với quy tắc').check();
    await shot(page, `vao-phong-${subject}`);
    await page.getByRole('button', { name: 'Vào phòng thi' }).click();
    await page.waitForURL(/lam-(de|bai)\.html\?luot=/);
    await page.getByRole('button', { name: 'Vào phòng thi' }).click();
    const room = page.locator('.player');
    await room.waitFor();
    await page.waitForFunction(() => document.fullscreenElement);

    // Gõ tiếng Việt, mất tiêu điểm vì thông báo, xoay máy: không che, không tính.
    await page.evaluate(() => { for (const type of ['blur', 'focus', 'resize', 'orientationchange']) window.dispatchEvent(new Event(type)); const box = document.createElement('input'); document.body.append(box); for (const type of ['compositionstart', 'compositionupdate', 'compositionend', 'blur']) box.dispatchEvent(new Event(type, { bubbles: true })); box.remove(); });
    await page.waitForTimeout(300);
    assert.equal(await cover(page).count(), 0);

    // Chuyển tab rồi về ngay: đề che, dưới 3 giây không tính.
    await hide(page, true); await hide(page, false);
    await cover(page).waitFor();
    assert.equal(await page.locator('.player__stage').evaluate((node) => getComputedStyle(node).visibility), 'hidden');
    await shot(page, `che-de-${subject}`);
    await page.keyboard.press('Escape');
    assert.equal(await cover(page).isVisible(), true);
    await cover(page).getByRole('button', { name: 'Quay lại làm bài' }).click();
    await cover(page).waitFor({ state: 'hidden' });
    assert.equal(await leaves(mock), 0);

    // Thoát toàn màn hình kèm chuyển tab, quá 3 giây: tính một lần.
    await page.evaluate(() => document.exitFullscreen());
    await cover(page).waitFor();
    await hide(page, true);
    await page.waitForTimeout(3200);
    await hide(page, false);
    await cover(page).getByRole('button', { name: 'Quay lại làm bài' }).click();
    await page.getByText('Rời màn hình: 1/3').waitFor();
    assert.equal(await leaves(mock), 1);
    assert.ok(await page.evaluate(() => Boolean(document.fullscreenElement)));

    // Tải lại trang: vào lại đúng bài, không tính là rời.
    await page.keyboard.press('A');
    await page.locator('.player__save[data-state=saved]').waitFor();
    await page.reload();
    await page.getByRole('button', { name: 'Vào phòng thi' }).click();
    await page.getByText('Rời màn hình: 1/3').waitFor();
    assert.equal(await leaves(mock), 1);
    assert.match(await page.locator('.player__count').innerText(), /^1\//);

    await pressSubmit(page);
    await page.getByRole('dialog', { name: 'Nộp bài?' }).getByRole('button', { name: 'Nộp bài' }).click();
    await page.getByRole('heading', { name: 'Đã nộp bài' }).waitFor();
    assert.ok(!/điểm:|Hạng \d/.test(await page.locator('main').innerText()));
    await shot(page, `da-nop-${subject}`);
    await page.goto(`${origin}/${subject === 'toan' ? 'lam-de' : 'lam-bai'}.html?luot=${(await demo.rows('select attempt_id as id from private.mock_entries where mock_id = $1', [mock]))[0].id}`);
    await page.getByRole('heading', { name: 'Đã nộp bài' }).waitFor();

    await at(mock, 51);
    await page.reload();
    await page.getByText('Hạng 1 trong 1 bạn').waitFor();
    assert.equal(await page.getByRole('heading', { name: 'Phân bố điểm' }).count(), 0);
    await page.locator('.next-up').waitFor();
    await page.getByRole('link', { name: 'Xem đáp án và lời giải' }).click();
    await page.waitForURL(/ket-qua/);
    await page.locator('main h1').waitFor();
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });
}

test('đề luyện thường không bị khóa; điện thoại không có toàn màn hình chỉ tính chuyển tab', async () => {
  const mock = await create('toan', 'GIAT-07');
  await at(mock, 1);
  const { id } = await demo.rpc(STUDENT, 'mock_join', { p_id: mock, p_client_id: randomUUID(), p_nickname: 'Cú Đêm', p_hidden: false });
  const page = await open(STUDENT, `/lam-de.html?luot=${id}`, { width: 390, height: 844, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1' });
  await page.getByText('Chuyển sang tab, ứng dụng khác thì đề bị che').waitFor();
  await page.getByRole('button', { name: 'Vào phòng thi' }).click();
  await page.locator('.player').waitFor();
  assert.equal(await page.evaluate(() => Boolean(document.fullscreenElement)), false);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(200);
  assert.equal(await cover(page).count(), 0);
  await page.setViewportSize({ width: 390, height: 844 });
  await hide(page, true); await page.waitForTimeout(3100); await hide(page, false);
  await shot(page, 'che-de-iphone');
  await cover(page).getByRole('button', { name: 'Quay lại làm bài' }).click();
  await page.getByText('Rời màn hình: 1/3').waitFor();
  assert.ok(await fits(page));
  assert.deepEqual(page.errors, []);
  await page.context().close();
  const open2 = (await demo.rows("select id from private.thpt_attempts where user_id = $1 and submitted_at is null and mode = 'exam' limit 1", [STUDENT]))[0];
  const normal = await open(STUDENT, `/lam-de.html?luot=${open2.id}`);
  await normal.locator('.player').waitFor();
  await hide(normal, true); await hide(normal, false);
  assert.equal(await cover(normal).count(), 0);
  await normal.context().close();
});

test('kết quả: phân bố từ 20 bài, mười hạng đầu, ẩn mình khỏi bảng; quản trị xem câu sai nhiều và cho vào lại bảng', async () => {
  const mock = await create('toan', 'GIAT-07');
  await at(mock, 1);
  const crowd = Array.from({ length: 21 }, () => randomUUID());
  await demo.rows('insert into auth.users (id) select unnest($1::uuid[])', [crowd]);
  for (const [index, user] of [STUDENT, ...crowd].entries()) {
    const { id } = await demo.rpc(user, 'mock_join', { p_id: mock, p_client_id: randomUUID(), p_nickname: index === 0 ? 'Cú Đêm' : `Bạn giả ${index}`, p_hidden: false });
    const questions = (await demo.rpc(user, 'thpt_get_attempt', { p_attempt_id: id })).sections.flatMap((section) => section.questions);
    for (const [n, question] of questions.entries()) {
      const [{ correct }] = await demo.rows('select correct from private.thpt_answers where question_id = $1', [question.id]);
      const right = index === 0 ? n < 4 : n < index % 6;
      await demo.rpc(user, 'thpt_save_answer', { p_attempt_id: id, p_question_id: question.id, p_choice: right ? correct : /^[TF]{4}$/.test(correct) ? correct.replace(/[TF]/g, (mark) => (mark === 'T' ? 'F' : 'T')) : /^[A-D]$/.test(correct) ? (correct === 'D' ? 'C' : 'D') : '99' });
    }
  }
  await demo.rows('update private.mock_entries set leaves = 4 where student_id = $1', [crowd[0]]);
  await at(mock, 51);
  for (const width of [360, 768, 1366]) {
    const page = await open(STUDENT, `/thi-thu.html?buoi=${mock}`, { width });
    await page.getByRole('heading', { name: 'Phân bố điểm' }).waitFor();
    assert.equal(await page.locator('.mock-bars li').count(), 10);
    assert.equal(await page.locator('.mock-bars [data-me]').count(), 1);
    assert.ok(await page.locator('.mock-board li').count() <= 10);
    assert.ok(await fits(page), `${width}`);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/ket-qua-${width}.png`, fullPage: true });
    if (width === 1366) {
      await page.locator('.mock-board').getByText('Cú Đêm').waitFor();
      await page.getByRole('button', { name: 'Ẩn tôi khỏi bảng' }).click();
      await page.getByRole('button', { name: 'Hiện tôi trên bảng' }).waitFor();
      assert.equal(await page.locator('.mock-board').getByText('Cú Đêm').count(), 0);
    }
    assert.deepEqual(page.errors, []);
    await page.context().close();
  }
  const admin = await open(ADMIN, '/admin/#thi-thu');
  await admin.getByRole('button', { name: 'Xem bài và câu sai nhiều' }).click();
  await admin.getByRole('heading', { name: 'Câu nhiều em sai nhất' }).waitFor();
  await admin.getByRole('button', { name: 'Cho vào bảng' }).click();
  await admin.getByRole('button', { name: 'Bỏ gỡ' }).waitFor();
  await shot(admin, 'quan-tri-bao-cao');
  await admin.context().close();
  const stranger = await open(NEWCOMER, `/thi-thu.html?buoi=${mock}`);
  await stranger.getByText('Bạn không dự buổi thi này').waitFor();
  await stranger.context().close();
});
