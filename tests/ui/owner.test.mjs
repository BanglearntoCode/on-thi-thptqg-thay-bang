/** Trang chủ hệ thống: số liệu, việc cần xử lý, câu cần soát, kho công khai; phần cần quan tâm của giáo viên; nguồn tài khoản mới. */
import assert from 'node:assert/strict';
import { after, afterEach, before, test } from 'node:test';
import { chromium } from 'playwright';
import { createDevServer } from '../../tools/dev-server.mjs';
import { ADMIN, createDemo, NEWCOMER, TEACHER } from './demo-data.mjs';
import { BACKEND } from './reading-backend.mjs';

const PHONE = { width: 360, height: 740 };
const DESKTOP = { width: 1366, height: 800 };
let server; let browser; let origin; let demo;
const contexts = []; const errors = [];

async function open(address, userId, viewport = DESKTOP, setup = null) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: process.env.ANH ? 2 : 1 });
  contexts.push(context);
  context.setDefaultTimeout(8000);
  await demo.connect(context, userId);
  if (setup) await context.addInitScript(setup);
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(`${page.url()} ${error.message}`));
  await page.goto(origin + address);
  return page;
}
const heading = (page, name) => page.getByRole('heading', { level: 1, name }).waitFor();
/** Không tràn ngang ở máy tính và điện thoại; chụp khi có ANH. */
async function fits(page, name) {
  for (const viewport of [DESKTOP, PHONE]) {
    await page.setViewportSize(viewport);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${name} tràn ngang ở ${viewport.width}`);
    if (process.env.ANH) await page.screenshot({ path: `${process.env.ANH}/${name}-${viewport.width}.png`, fullPage: true });
  }
  await page.setViewportSize(DESKTOP);
}

before(async () => {
  demo = await createDemo();
  server = createDevServer(undefined, BACKEND);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
afterEach(async () => { for (const context of contexts.splice(0)) await context.close(); assert.deepEqual(errors.splice(0), []); });
after(async () => { await browser?.close(); server?.close(); });

test('số liệu: ít người thì chỉ có số đếm; không có số lỗi', async () => {
  const page = await open('/admin/#so-lieu', ADMIN);
  await heading(page, 'Số liệu');
  const row = page.locator('.metric', { hasText: 'Quay lại sau 7 ngày' });
  await row.getByText('Chưa đủ dữ liệu').waitFor();
  await row.getByText('Mốc 30%').waitFor();
  assert.doesNotMatch(await page.locator('main').innerText(), /NaN|undefined|Infinity/);
  await fits(page, 'so-lieu');
});

test('việc cần xử lý: số trên thẻ bằng số trong danh sách mở ra', async () => {
  await demo.rows("update private.error_cases set created_at = now() - interval '3 days'");
  await demo.rpc(ADMIN, 'admin_grant_subject', { p_subject: 'toan', p_class: demo.other, p_student: null, p_expires_at: new Date(Date.now() + 3 * 86_400_000).toISOString() });
  await demo.rows("update private.thpt_answers set review_note = 'Cần xem' where question_id = 'GIAT-03-Q02'");
  const page = await open('/admin/', ADMIN);
  const card = (title) => page.locator('.todo', { hasText: title });
  const count = async (title) => Number(await card(title).locator('.todo__count').textContent());
  await card('Báo lỗi quá 48 giờ').waitFor();
  await fits(page, 'viec-can-lam');
  const [late, expiring, withdrawn] = [await count('Báo lỗi quá 48 giờ'), await count('Quyền hết hạn trong 7 ngày'), await count('Câu công khai bị thu hồi')];
  assert.deepEqual([late, expiring], [1, 1]);
  await card('Báo lỗi quá 48 giờ').click();
  await heading(page, 'Báo lỗi');
  assert.equal(await page.getByLabel('Tình trạng').inputValue(), 'late');
  await page.goBack();
  await card('Quyền hết hạn trong 7 ngày').click();
  await page.getByText(`Quyền hết hạn trong 7 ngày (${expiring})`).waitFor();
  assert.equal(await page.locator('.expiring li').count(), expiring);
  await page.goBack();
  await card('Câu công khai bị thu hồi').click();
  await page.getByRole('heading', { name: `Câu công khai bị thu hồi (${withdrawn})` }).waitFor();
  assert.equal(await page.locator('.free-set').first().locator('> li').count(), withdrawn);
  await page.getByRole('link', { name: 'GIAT-03-Q02' }).first().waitFor();
  await fits(page, 'kho-cong-khai');
  await demo.rows("update private.thpt_answers set review_note = '' where question_id = 'GIAT-03-Q02'");
});

test('câu cần soát trước: chưa đủ dữ liệu thì nói rõ', async () => {
  const page = await open('/admin/#cau-hoi', ADMIN);
  await page.getByText('Câu cần soát trước').click();
  await page.getByText('Chỉ xét câu có từ 20 học sinh trả lời.').waitFor();
});

test('giáo viên: tối đa 5 em kèm lý do; cả lớp hay sai có nút giao bài khi được quyền', async () => {
  await demo.rows("update public.class_students set joined_at = now() - interval '20 days'");
  const page = await open('/teacher/', TEACHER);
  await page.locator('.attention').getByText('Chưa làm bài nào của môn này.').first().waitFor();
  assert.ok(await page.locator('.attention .row').count() <= 5);
  const box = page.locator('.panel', { has: page.getByRole('heading', { name: 'Cả lớp hay sai' }) });
  await box.waitFor();
  assert.ok(await box.locator('.row').count() <= 3);
  await fits(page, 'giao-vien-can-quan-tam');
  // Dạng có chuyên đề đang mở mới có nút; dữ liệu giả thay danh sách bài để có đúng một chuyên đề khớp.
  const { mistakes: [first] } = await demo.rpc(TEACHER, 'class_focus', { p_class: demo.klass, p_subject: 'toan' });
  await page.context().route(/rpc\/task_choices/, (route) => route.fulfill({ json: [{ resource_id: 'reading:exam:GIAT-07', title: 'Đề 7' }, { resource_id: first.resource_id, title: first.title }] }));
  await page.reload();
  await box.getByRole('button', { name: /^Giao bài/ }).first().click();
  await heading(page, 'Giao bài');
  assert.equal(await page.locator('.form select').first().inputValue(), first.resource_id);
  await demo.rows('update public.class_teachers set can_assign = false');
  await page.goto(`${origin}/teacher/`);
  await page.reload();
  await box.waitFor();
  assert.equal(await box.getByRole('button').count(), 0);
  await demo.rows('update public.class_teachers set can_assign = true');
});

test('nguồn thách đấu gửi một lần khi đăng nhập rồi quên', async () => {
  const student = await open('/hoc-tap.html', NEWCOMER, DESKTOP, () => { if (!sessionStorage.getItem('da-dat')) { localStorage.setItem('on-thi-nguon', String(Date.now())); sessionStorage.setItem('da-dat', '1'); } });
  await student.locator('main h1').first().waitFor();
  await student.waitForFunction(() => localStorage.getItem('on-thi-nguon') === null);
  await student.waitForLoadState('networkidle');
  await student.reload();
  await student.waitForLoadState('networkidle');
  assert.equal((await demo.rows('select count(*)::integer as n from private.signup_sources'))[0].n, 1);
});
