/** Nhiệm vụ hôm nay, ôn câu đến hạn, lý do sai và bản đồ chuyên đề trên trình duyệt, ở cả hai kho câu. Dữ liệu giả. */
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
const [MATH, PHYSICS] = ['b1', 'b2'].map((suffix) => `00000000-0000-0000-0000-0000000000${suffix}`);
let server; let origin; let browser; let reading; let rows; let context;
const errors = [];

async function open(userId, address, viewport = { width: 360, height: 740 }) {
  await context?.close();
  context = await browser.newContext({ viewport });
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
const hand = async (page) => {
  await pressSubmit(page);
  await page.getByRole('dialog').getByRole('button', { name: 'Nộp bài' }).click();
  await page.waitForURL(/ket-qua/);
  await page.locator('.next-up').waitFor();
};

before(async () => {
  reading = await createReadingBackend([], { mathExams: [imageTopic('TOAN-CD01'), textExam('GIAT-03')] });
  const { packageDir, reviewDir } = writePhysicsPackage();
  ({ rows } = await createBankBackend({ db: reading.db, content: readPhysicsPackage(packageDir, reviewDir) }));
  await rows('insert into auth.users select unnest($1::uuid[]) on conflict do nothing', [[MATH, PHYSICS]]);
  await rows("update private.thpt_answers set review_status = 'ok'");
  await rows('update private.source_documents set rights_confirmed_at = now()');
  await rows('update private.review_issues set resolved_at = now()');
  await rows('update private.exam_notes set confirmed_at = now()');
  for (const step of ['approve', 'open']) await rows(`select private.batch_${step}_standard('thu', 'Dữ liệu giả', $1)`, [['VL26-01', 'VL26-02']]);
  await rows("update public.courses set status = 'active' where engine = 'reading' or code = 'vat-ly-2026'");
  await rows("insert into public.access_rules (student_id, subject_id) select $1::uuid, id from public.subjects where code in ('toan', 'vat-ly') union all select $2::uuid, id from public.subjects where code = 'vat-ly'", [MATH, PHYSICS]);
  await rows("insert into private.study_choices (student_id, subjects) values ($1, array['vat-ly', 'hoa-hoc']), ($2, array['vat-ly', 'hoa-hoc'])", [MATH, PHYSICS]);
  server = createDevServer(undefined, BACKEND);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
afterEach(async () => { await context?.close(); context = null; assert.deepEqual(errors.splice(0), []); });
after(async () => { await browser?.close(); server?.close(); });

test('Toán: dải Học tiếp giao nhiệm vụ, tải lại vẫn bộ đó, nộp xong thấy môn ngày mai', async () => {
  let page = await open(MATH, '/hoc-tap.html');
  const strip = page.getByRole('region', { name: 'Học tiếp' });
  await strip.getByRole('heading', { name: /^10 câu Toán/ }).waitFor();
  assert.equal(await strip.locator('.button').count(), 1);
  await shot(page, 'gd09-nhiem-vu-360');
  await strip.getByRole('button', { name: 'Làm nhiệm vụ' }).click();
  await page.waitForURL(/lam-de/);
  await page.getByText(/Nhiệm vụ ngày \d\d\/\d\d/).first().waitFor();
  const address = page.url();
  page = await open(MATH, '/hoc-tap.html', { width: 1366, height: 800 });
  await page.getByRole('region', { name: 'Học tiếp' }).getByRole('link', { name: 'Làm tiếp' }).click();
  await page.waitForURL(address);
  await page.getByRole('radio').first().check({ force: true });
  await page.locator('.player__save', { hasText: /^Đã lưu$/ }).waitFor();
  await hand(page);
  await page.getByText('Nhiệm vụ ngày mai là môn Vật lý.').waitFor();
  assert.equal(await page.locator('.next-up .button:not(.button--plain)').count(), 1);
  await shot(page, 'gd09-ket-qua-1366');
  await page.goto(`${origin}/hoc-tap.html`);
  await page.getByText('Bạn đã xong nhiệm vụ hôm nay. Ngày mai là môn Vật lý.').waitFor();
  await shot(page, 'gd09-xong-1366');
});

test('Vật lý: đổi môn một lần, làm nhiệm vụ ở ngân hàng chung', async () => {
  const other = '00000000-0000-0000-0000-0000000000b3';
  await rows('insert into auth.users values ($1)', [other]);
  await rows("insert into public.access_rules (student_id, subject_id) select $1, id from public.subjects where code in ('toan', 'vat-ly')", [other]);
  await rows("insert into private.study_choices (student_id, subjects) values ($1, array['vat-ly', 'hoa-hoc'])", [other]);
  const page = await open(other, '/hoc-tap.html');
  const strip = page.getByRole('region', { name: 'Học tiếp' });
  await strip.getByRole('button', { name: 'Đổi môn' }).click();
  const dialog = page.getByRole('dialog', { name: 'Đổi môn hôm nay' });
  await shot(page, 'gd09-doi-mon-360');
  await dialog.getByRole('button', { name: 'Hóa học' }).click();
  await dialog.getByText(/chưa đủ câu/).waitFor();
  await dialog.getByRole('button', { name: 'Vật lý' }).click();
  await strip.getByRole('heading', { name: '10 câu Vật lý' }).waitFor();
  assert.equal(await strip.getByRole('button', { name: 'Đổi môn' }).count(), 0);
  await strip.getByRole('button', { name: 'Làm nhiệm vụ' }).click();
  await page.waitForURL(/lam-bai/);
  await page.getByText(/Nhiệm vụ ngày \d\d\/\d\d/).first().waitFor();
});

test('Câu sai: ba nhóm lịch ôn, ghi lý do, ôn câu đến hạn; bản đồ chuyên đề nói vì sao', async () => {
  // Một đề Vật lý làm sai hết từ hôm qua.
  const call = (name, args) => reading.db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: PHYSICS, aal: 'aal1' })]);
    await tx.exec('set local role authenticated');
    return (await tx.query(`select public.${name}(${args.map((_, index) => `$${index + 1}`).join(', ')}) as value`, args)).rows[0].value;
  });
  const attempt = await call('start_attempt', ['VL26-01', '00000000-0000-0000-0000-00000000c001']);
  for (const item of (await call('attempt_content', [attempt])).items.filter((entry) => entry.type === 'single_choice')) await call('save_response', [attempt, item.id, JSON.stringify({ option: 'A' }), 0]);
  await call('submit_attempt', [attempt]);
  await rows('alter table public.attempts disable trigger user');
  await rows("update public.attempts set started_at = started_at - interval '1 day', submitted_at = submitted_at - interval '1 day' where id = $1", [attempt]);
  await rows('alter table public.attempts enable trigger user');

  let page = await open(PHYSICS, '/so-cau-sai.html?mon=vat-ly');
  const plan = page.getByRole('region', { name: 'Lịch ôn' });
  await plan.getByRole('button', { name: 'Ôn 20 trong 28 câu đến hạn' }).waitFor();
  assert.equal(await page.locator('main .button:not(.button--plain)').count(), 1, 'một nút chính');
  await page.getByLabel('Vì sao sai?').first().selectOption('slip');
  await shot(page, 'gd09-cau-sai-360');
  await page.waitForTimeout(300);
  await plan.getByRole('button', { name: /Đến hạn hôm nay/ }).click();
  await page.getByText('Lý do hay gặp: tính sai 1 câu.').waitFor();
  assert.match(page.url(), /trang_thai=due/);
  await page.getByRole('region', { name: 'Lịch ôn' }).getByRole('button', { name: /^Ôn 20/ }).click();
  await page.waitForURL(/lam-bai/);
  await page.getByText('Ôn câu đến hạn').first().waitFor();

  page = await open(PHYSICS, '/mon-hoc.html?mon=vat-ly', { width: 768, height: 1024 });
  const map = page.locator('#ban-do');
  await map.getByText('Cần ôn').first().click();
  await map.getByText('Đạt 0% số điểm ở 10 câu gần nhất, dưới mức 70%.').first().waitFor();
  await map.getByRole('link', { name: 'Luyện chuyên đề này' }).first().waitFor();
  await shot(page, 'gd09-ban-do-768');
  await map.getByRole('link', { name: 'Luyện chuyên đề này' }).first().click();
  await page.waitForURL(/luyen-chuyen-de/);
});
