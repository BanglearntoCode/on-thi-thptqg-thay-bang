/** Mục Chăm học, nhịp học và lời chúc mừng streak trên trình duyệt. Hàm SQL thật, dữ liệu giả. */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { after, afterEach, before, test } from 'node:test';
import { chromium } from 'playwright';
import { createDevServer } from '../../tools/dev-server.mjs';
import { readPhysicsPackage } from '../../tools/import-physics.mjs';
import { imageTopic, textExam } from '../fixtures/image-exam.mjs';
import { writePhysicsPackage } from '../fixtures/physics-package.mjs';
import { createBankBackend } from './bank-backend.mjs';
import { pressSubmit } from './exam-gate.mjs';
import { BACKEND, createReadingBackend } from './reading-backend.mjs';

const SHOTS = process.env.ANH;
const [OLD, NEW, EXAM] = ['c1', 'c2', 'c3'].map((suffix) => `00000000-0000-0000-0000-0000000000${suffix}`);
const PHONE = { width: 360, height: 740 };
let server; let origin; let browser; let reading; let rows; let rpc;
const contexts = []; const errors = [];

async function open(userId, address, viewport = PHONE) {
  const context = await browser.newContext({ viewport });
  contexts.push(context);
  context.setDefaultTimeout(8000);
  await reading.connect(context, userId);
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(`${page.url()} ${error.message}`));
  await page.goto(origin + address);
  await page.locator('main h1').first().waitFor();
  return page;
}
const shot = async (page, name) => {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} bị tràn ngang`);
  if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true }); }
};
const win = (userId) => rows(`insert into private.study_days (user_id, day, seconds, is_streak) values ($1, private.today(), 3700, true)
  on conflict (user_id, day) do update set seconds = 3700, is_streak = true, celebrated_at = null`, [userId]);
const secondsOf = async (userId) => Number((await rows('select coalesce(sum(seconds), 0) as n from private.study_days where user_id = $1', [userId]))[0].n);

before(async () => {
  reading = await createReadingBackend([], { mathExams: [imageTopic('TOAN-CD01'), textExam('GIAT-03')] });
  const { packageDir, reviewDir } = writePhysicsPackage();
  ({ rows, rpc } = await createBankBackend({ db: reading.db, content: readPhysicsPackage(packageDir, reviewDir) }));
  await rows('insert into auth.users select unnest($1::uuid[]) on conflict do nothing', [[OLD, NEW, EXAM]]);
  await rows("update private.thpt_answers set review_status = 'ok'");
  await rows("update public.courses set status = 'active' where engine = 'reading'");
  await rows("insert into public.access_rules (student_id, subject_id) select $1::uuid, id from public.subjects where code = 'toan'", [EXAM]);
  await rows(`insert into private.study_days (user_id, day, seconds, is_streak, celebrated_at)
    select $1, private.today() - n, (array[600, 1200, 2400, 4000])[1 + n % 4], n % 4 = 3 or n between 1 and 3, now() from generate_series(1, 40) n where n % 9 <> 5`, [OLD]);
  server = createDevServer(undefined, BACKEND);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
afterEach(async () => { for (const context of contexts.splice(0)) await context.close(); assert.deepEqual(errors.splice(0), []); });
after(async () => { await browser?.close(); server?.close(); });

test('học sinh mới: chuỗi 0, lịch trống, không có bảng so sánh rỗng', async () => {
  const page = await open(NEW, '/hoc-tap.html#cham-hoc');
  await page.getByRole('heading', { name: 'Lịch học' }).waitFor();
  assert.match(await page.locator('.streak__now').textContent(), /0 streak/);
  assert.equal(await page.getByRole('heading', { name: 'Bốn tuần gần nhất' }).count(), 0);
  await page.getByText('Cách tính').click();
  assert.equal(await page.locator('.streak .rules li').count(), 4);
  await shot(page, 'gd10-moi-360');
});

test('lịch: một tháng trên điện thoại, ba tháng trên máy tính, bấm một ngày thấy chi tiết, ô chạm đủ 44px', async () => {
  let page = await open(OLD, '/hoc-tap.html#cham-hoc');
  await page.locator('.calendar__month').first().waitFor();
  assert.equal(await page.locator('.calendar__month').count(), 1);
  const box = await page.locator('.calendar__day').first().boundingBox();
  assert.ok(box.width >= 43.9 && box.height >= 43.9, `ô ngày ${box.width}x${box.height}`);
  await page.locator('.calendar__day[aria-current=date]').click();
  await page.locator('.calendar__detail', { hasText: 'chưa có thời gian học' }).waitFor();
  await page.getByRole('button', { name: 'Tháng trước' }).click();
  await page.locator('.calendar__day[aria-label*="đạt streak"]').first().click();
  await page.locator('.calendar__detail', { hasText: 'Đạt streak' }).waitFor();
  await page.getByRole('heading', { name: 'Bốn tuần gần nhất' }).waitFor();
  assert.match(await page.locator('.weeks__item').last().textContent(), /^Tuần nàyPhút học\d+Số câu0Tỷ lệ đúngChưa cóĐiểm đềChưa có$/);
  assert.equal(await page.locator('main .button:not(.button--plain):visible').count(), 1, 'một nút chính');
  await shot(page, 'gd10-lich-360');
  page = await open(OLD, '/hoc-tap.html#cham-hoc', { width: 768, height: 1024 });
  await page.locator('.calendar__month').first().waitFor();
  await shot(page, 'gd10-lich-768');
  page = await open(OLD, '/hoc-tap.html#cham-hoc', { width: 1366, height: 768 });
  await page.locator('.calendar__month').nth(2).waitFor();
  await shot(page, 'gd10-lich-1366');
});

test('trang học gửi nhịp, trang chủ thì không; chúc mừng một lần dù mở hai máy', async () => {
  await rows('delete from private.study_sessions');
  let page = await open(NEW, '/hoc-tap.html');
  await page.waitForTimeout(500);
  assert.equal((await rows('select 1 from private.study_sessions where user_id = $1', [NEW])).length, 0);
  page = await open(NEW, '/so-cau-sai.html');
  await page.waitForFunction(() => performance.getEntriesByType('resource').some((item) => item.name.endsWith('/study_beat')));
  assert.equal((await rows('select 1 from private.study_sessions where user_id = $1', [NEW])).length, 1);
  await win(NEW);
  await page.reload();
  const cheer = page.getByRole('dialog', { name: 'Chúc mừng, bạn đạt 1 streak!' });
  await cheer.waitFor();
  await shot(page, 'gd10-chuc-mung-360');
  await cheer.getByRole('button', { name: 'Tiếp tục' }).click();
  const other = await open(NEW, '/hoc-tap.html#cham-hoc');
  await other.locator('.streak__now', { hasText: '1 streak' }).waitFor();
  await other.waitForTimeout(500);
  assert.equal(await other.getByRole('dialog').count(), 0);
});

test('đang làm bài: chỉ có dòng nhỏ ở thanh đầu, nộp xong mới chúc mừng', async () => {
  await win(EXAM);
  const page = await open(EXAM, '/de-thi.html?mon=toan');
  const { id } = await rpc(EXAM, 'thpt_start_exam', { p_exam_id: 'GIAT-03', p_client_id: crypto.randomUUID() });
  await page.goto(`${origin}/lam-de.html?luot=${id}`);
  await page.locator('.player__streak').waitFor();
  assert.equal(await page.getByRole('dialog').count(), 0);
  await shot(page, 'gd10-dang-lam-360');
  await pressSubmit(page);
  await page.getByRole('dialog').getByRole('button', { name: 'Nộp bài' }).click();
  await page.waitForURL(/ket-qua/);
  await page.getByRole('dialog', { name: /Chúc mừng/ }).waitFor();
  assert.ok(await secondsOf(EXAM) >= 3700);
});
