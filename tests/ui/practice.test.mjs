/** Duyệt câu cạnh ảnh gốc, luyện chuyên đề, đề tự tạo và phòng thi trên trình duyệt thật. Hàm SQL thật, gói Vật lý giả. */
import assert from 'node:assert/strict';
import { after, afterEach, before, describe, test } from 'node:test';
import { chromium } from 'playwright';
import { createDatabase } from '../../supabase/tests/database.mjs';
import { createDevServer } from '../../tools/dev-server.mjs';
import { readPhysicsPackage } from '../../tools/import-physics.mjs';
import { id, KEYS, writePhysicsPackage } from '../fixtures/physics-package.mjs';
import { ADMIN, BACKEND, createBankBackend, STUDENT } from './bank-backend.mjs';
import { pressSubmit } from './exam-gate.mjs';

const COURSE = 'vat-ly-2026';
const PHONE = { width: 360, height: 740 };
const CHECKED = ['a', 'b', 'c', 'd'];

describe('luyện chuyên đề và duyệt câu', () => {
  let server; let browser; let origin; let backend;
  const contexts = [];
  const errors = [];

  async function open(userId, viewport = { width: 1440, height: 900 }) {
    const context = await browser.newContext({ viewport });
    contexts.push(context);
    context.setDefaultTimeout(8000);
    const network = await backend.connect(context, userId);
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(`${page.url()} ${error.message}`));
    page.on('console', (message) => message.type() === 'error' && !/Failed to load resource/.test(message.text()) && errors.push(`${page.url()} ${message.text()}`));
    const go = async (path) => { await page.goto(origin + path); await page.locator('main h1').first().waitFor(); };
    return { page, network, go };
  }
  const fits = async (page, name) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} tràn ngang`);
  const heading = (page, name) => page.getByRole('heading', { name, exact: true }).waitFor();
  const submit = async (page) => {
    await pressSubmit(page);
    await page.getByRole('dialog').getByRole('button', { name: 'Nộp bài' }).click();
    await page.waitForURL(/ket-qua/);
    await page.locator('.score b').waitFor();
  };
  const finish = async (code) => {
    const { proposals } = await backend.rpc(ADMIN, 'admin_question', { p_question: code });
    await backend.rpc(ADMIN, 'admin_finish_review', { p_question: code, p_proposal: proposals[0].id, p_checked: CHECKED });
  };

  before(async () => {
    const { db } = await createDatabase();
    const { packageDir, reviewDir } = writePhysicsPackage();
    backend = await createBankBackend({ db, content: readPhysicsPackage(packageDir, reviewDir) });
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

  test('duyệt câu: ảnh gốc cạnh nội dung, sửa có xem trước, đánh dấu từng ý, phím tắt sang câu sau', async () => {
    const { page, go } = await open(ADMIN);
    await go('/admin/bai.html?ma=VL26-02');
    await page.getByText('Chưa xác nhận quyền sử dụng tài liệu nguồn').waitFor();
    await page.getByRole('link', { name: 'Bắt đầu duyệt từ câu đầu tiên' }).click();
    await heading(page, id(2, 1));
    const [left, right] = await Promise.all([page.locator('.compare').boundingBox(), page.locator('.admin-side').boundingBox()]);
    assert.ok(left.x + left.width <= right.x, 'ảnh gốc nằm bên trái nội dung');
    await page.locator('.compare .crop img').first().waitFor();

    await page.keyboard.press('e');
    const stem = page.getByLabel('Đề bài');
    await stem.fill('Tính $x^2$ khi biết\n[ảnh VL26-02-01.DE]');
    await page.locator('.preview .katex').first().waitFor();
    await stem.fill('Sai $\\frac{1$');
    await page.locator('.preview .formula-bad').waitFor();
    await stem.fill('Hiệu suất $H = 20%$');
    await page.locator('.preview .katex-html', { hasText: '20%' }).waitFor();
    await stem.fill('Tính $x^2$ khi biết\n[ảnh VL26-02-01.DE]');
    await page.keyboard.press('Control+s');
    await page.getByText('một đáp án, phiên bản 2').waitFor();
    await page.getByText('Phiên bản và nhật ký').click();
    await page.getByRole('button', { name: 'Lấy lại bản này' }).click();
    await page.getByText('một đáp án, phiên bản 3').waitFor();

    await page.keyboard.press('Control+Enter');
    await heading(page, id(2, 2));
    assert.equal((await backend.rpc(ADMIN, 'admin_question', { p_question: id(2, 1) })).status, 'approved');
    await page.keyboard.press('k');
    await heading(page, id(2, 1));

    await go(`/admin/cau-hoi.html?ma=${id(2, 19)}`);
    await page.getByRole('button', { name: /^Duyệt xong/ }).click();
    await page.getByText('cần đối chiếu và đánh dấu từng ý').waitFor();
    for (const key of CHECKED) await page.getByRole('checkbox', { name: `Ý ${key}` }).check();
    await page.getByRole('button', { name: /^Duyệt xong/ }).click();
    await page.waitForFunction((code) => (document.querySelector('main h1')?.textContent ?? code) !== code || document.body.textContent.includes('Câu này đã duyệt'), id(2, 19));
    assert.equal((await backend.rpc(ADMIN, 'admin_question', { p_question: id(2, 19) })).status, 'approved');
  });

  test('phòng thi thử nội bộ của quản trị chạy khi chưa duyệt câu nào khác', async () => {
    const { page, go } = await open(ADMIN);
    await go('/lam-bai.html?de=VL26-TH-01');
    await page.getByRole('button', { name: 'Làm thử (quản trị)' }).click();
    await heading(page, 'Câu 1');
    assert.equal(await page.locator('.palette__item').count(), 28);
    await submit(page);
    await page.getByText('Lượt làm thử của quản trị').waitFor();
  });

  test('học sinh: thi nguyên đề trên điện thoại, dữ kiện chung, mất mạng, tải lại, hai tab, chấm đủ 10', async () => {
    for (let position = 1; position <= 28; position += 1) await finish(id(1, position));
    await backend.rpc(ADMIN, 'admin_confirm_exam_note', { p_exam: 'VL26-01', p_text: 'Cho biết: $R = 8{,}31$' });
    for (const exam of ['VL26-01', 'VL26-02']) await backend.rpc(ADMIN, 'admin_confirm_rights', { p_exam: exam });
    await backend.rpc(ADMIN, 'admin_set_exam_status', { p_exam: 'VL26-01', p_status: 'published', p_confirm_settings: true });
    await backend.rpc(ADMIN, 'admin_set_course_status', { p_course: COURSE, p_status: 'active' });
    await backend.rpc(ADMIN, 'admin_grant_course', { p_course: COURSE, p_student: STUDENT });

    const { page, network, go } = await open(STUDENT, PHONE);
    await go(`/khoa-hoc.html?khoa=${COURSE}`);
    await page.getByRole('link', { name: 'Chọn chuyên đề' }).waitFor();
    await fits(page, 'trang khóa');
    await go('/lam-bai.html?de=VL26-01');
    await page.getByRole('button', { name: 'Bắt đầu làm bài' }).click();
    await heading(page, 'Câu 1');
    assert.match(await page.locator('.player__clock').textContent(), /^(50:00|49:5\d)$/);
    await page.getByText('Cho biết ở đầu đề').waitFor();
    await fits(page, 'phòng thi');
    const item = { single: () => page.locator(`.choice input[value=${KEYS.single}]`).check(), short: () => page.getByLabel('Câu trả lời của bạn').fill('2,50'),
      tf: async () => { for (const [key, value] of Object.entries(KEYS.tf)) await page.getByRole('radiogroup', { name: `Ý ${key}` }).getByLabel(value ? 'Đúng' : 'Sai', { exact: true }).check(); } };
    for (let position = 1; position <= 28; position += 1) {
      if (position === 5 || position === 6) await page.getByRole('heading', { name: 'Dữ kiện dùng cho câu 5 và 6' }).waitFor();
      if (position === 7) assert.equal(await page.getByText('Dữ kiện dùng cho').count(), 0);
      if (position === 8) network.offline = true;
      await item[position <= 18 ? 'single' : position <= 22 ? 'tf' : 'short']();
      if (position === 8) {
        await page.getByText('Mất mạng, sẽ tự gửi lại').waitFor();
        network.offline = false;
        await page.locator('.player__save', { hasText: 'Đã lưu' }).waitFor();
        await page.reload();
        await heading(page, 'Câu 8');
        assert.ok(await page.locator(`.choice input[value=${KEYS.single}]`).isChecked(), 'tải lại trang vẫn còn câu trả lời');
      }
      if (position < 28) { await page.getByRole('button', { name: 'Câu tiếp' }).click(); await heading(page, `Câu ${position + 1}`); }
    }
    await page.locator('.player__save', { hasText: 'Đã lưu' }).waitFor();
    const sent = network.seen.filter((entry) => ['attempt_content', 'exam_intro', 'course_outline'].includes(entry.name)).map((entry) => entry.body).join();
    for (const word of ['solution', 'answer_key', '.LG', 'Vì $Q']) assert.ok(!sent.includes(word), `lộ ${word} trước khi nộp`);

    const second = await page.context().newPage();
    await second.goto(page.url());
    await second.getByRole('heading', { name: 'Câu 28', exact: true }).waitFor();
    for (const tab of [page, second]) {
      await tab.locator('.player__toggle').click();
      await tab.locator('.player__side').getByRole('button', { name: 'Nộp bài' }).click();
    }
    await Promise.all([page, second].map((tab) => tab.getByRole('dialog').getByRole('button', { name: 'Nộp bài' }).click()));
    for (const tab of [page, second]) { await tab.waitForURL(/ket-qua/); assert.equal(await tab.locator('.score b').textContent(), '10'); }
    assert.equal((await backend.rows("select count(*)::int as n from public.attempts where status = 'submitted' and not is_preview"))[0].n, 1, 'hai tab nộp chỉ ra một kết quả');
    await fits(page, 'kết quả');
  });

  test('học sinh luyện chuyên đề, xem tỉ lệ đúng và luyện lại đúng bộ câu', async () => {
    await backend.rows("insert into public.topics (subject_id, code, title, position) select id, 'vat-ly-moi', 'Chuyên đề mới', 99 from public.subjects where code = 'vat-ly'");
    await backend.rows("insert into public.course_topics (course_id, topic_id, subject_id, position) select c.id, t.id, c.subject_id, 99 from public.courses c, public.topics t where c.code = $1 and t.code = 'vat-ly-moi'", [COURSE]);
    const { page, go } = await open(STUDENT, PHONE);
    await go(`/luyen-chuyen-de.html?khoa=${COURSE}&chuyen_de=vat-ly-moi`);
    await fits(page, 'luyện chuyên đề');
    const waiting = page.getByRole('option', { name: 'Chuyên đề mới (đang bổ sung)' });
    assert.equal(await waiting.evaluate((option) => option.disabled), true, 'dưới 10 câu đã mở thì chưa cho luyện');
    assert.equal(await page.getByLabel('Chuyên đề').inputValue(), '');
    assert.equal(await page.getByText('chỉ quản trị thấy').count(), 0);
    await page.getByLabel('Chuyên đề').selectOption('');
    await page.getByRole('button', { name: 'Bắt đầu luyện' }).click();
    await page.getByText('Bạn chọn một chuyên đề trước').waitFor();
    await page.getByLabel('Chuyên đề').selectOption('khi-li-tuong');
    await page.getByLabel('Số câu').fill('40');
    await page.getByRole('button', { name: 'Bắt đầu luyện' }).click();
    await page.getByText(/cần 40 câu, chỉ chọn được/).waitFor();
    await page.getByLabel('Chuyên đề').selectOption('khi-li-tuong');
    await page.getByLabel('Dạng câu').selectOption('single_choice');
    await page.getByText('Có 6 câu khớp').waitFor();
    await page.getByLabel('Số câu').fill('3');
    await page.getByRole('button', { name: 'Bắt đầu luyện' }).click();
    await heading(page, 'Câu 1');
    assert.equal(await page.locator('.player__clock').count(), 0);
    await page.locator('.player__main .katex').last().waitFor();
    const first = await page.locator('.player__main .sheet').textContent();
    await page.locator('.choice input[value=A]').check();
    await page.locator('.player__save', { hasText: 'Đã lưu' }).waitFor();
    await page.locator('.player__toggle').click();
    await submit(page);
    await page.getByRole('button', { name: 'Luyện lại đúng bộ câu này' }).click();
    await heading(page, 'Câu 1');
    await page.locator('.player__main .katex').last().waitFor();
    assert.equal(await page.locator('.player__main .sheet').textContent(), first);
    await go(`/luyen-chuyen-de.html?khoa=${COURSE}`);
    await page.getByRole('link', { name: 'Làm tiếp' }).waitFor();
    await page.getByText('Quá trình đẳng nhiệt').first().waitFor();
    await fits(page, 'tỉ lệ đúng');
  });

  test('môn chưa có khóa chuyên đề riêng: ô Chuyên đề mở trang luyện của khóa đề', async () => {
    const box = (page) => page.locator('.subject-entry', { hasText: 'Chuyên đề' }).first();
    const { page, network, go } = await open(STUDENT, PHONE);
    await go('/mon/vat-ly.html');
    await box(page).getByText(/^Luyện \d+ chuyên đề$/).waitFor();
    assert.equal(await page.locator('.subject-entry', { hasText: 'Đang chuẩn bị' }).count(), 0);
    await fits(page, 'trang môn');
    await go('/hoc-tap.html#mon-dang-hoc');
    const card = page.locator('.subject-card[data-subject=vat-ly]');
    if (!await card.isVisible()) await page.getByText('Xem tất cả môn').click();
    await box(card).getByText(/^Luyện \d+ chuyên đề$/).waitFor();
    assert.equal(network.seen.filter((entry) => entry.name === 'practice_options').length, 2, 'mỗi lần mở trang hỏi một lần cho mỗi khóa');
    await box(card).click();
    await page.waitForURL(new RegExp(`luyen-chuyen-de\\.html\\?khoa=${COURSE}$`));
    await heading(page, 'Luyện chuyên đề');

    const guest = await open(null);
    await guest.go('/mon/vat-ly.html');
    await box(guest.page).getByText('Cần mã học').waitFor();
    assert.equal(guest.network.seen.filter((entry) => entry.name === 'practice_options').length, 0);
  });
});
