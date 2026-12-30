/** Kiểm tra đầu vào trên trình duyệt: chọn khối, làm ba môn, đóng giữa chừng, tổng kết, đăng nhập thì kết quả còn nguyên. Hàm SQL thật, dữ liệu giả. */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { after, afterEach, before, test } from 'node:test';
import { chromium } from 'playwright';
import { buildEntrySets, NOTE } from '../../tools/import-entry.mjs';
import { createDevServer } from '../../tools/dev-server.mjs';
import { entrySource } from '../fixtures/entry-sets.mjs';
import { BACKEND } from './bank-backend.mjs';
import { ADMIN, createDemo, NEWCOMER } from './demo-data.mjs';

const SHOTS = process.env.ANH;
const contexts = []; const errors = [];
let demo; let server; let origin; let browser;

async function open(address, userId = null, options = {}) {
  const context = options.context ?? await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 1, ...options.view });
  if (!options.context) contexts.push(context);
  context.setDefaultTimeout(8000);
  const network = await demo.connect(context, userId);
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(`${page.url()} ${error.message}`));
  await page.goto(origin + address);
  await page.locator('main h1').first().waitFor();
  return { context, page, network };
}
const fits = async (page, name) => {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} bị tràn ngang`);
  if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); }
};
const answerFirst = async (page) => { await page.locator('#cau-1').waitFor(); await (await page.locator('#cau-1 input[type=radio]').count() > 0 ? page.locator('#cau-1 input[type=radio]').nth(1).check() : page.locator('#cau-1 .option').nth(1).click()); };
const hand = async (page) => {
  await page.getByRole('button', { name: 'Nộp bài và xem kết quả' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Nộp bài' }).click();
  await page.locator('.trial-result').waitFor();
};

before(async () => {
  demo = await createDemo();
  await demo.rows('select private.import_entry_sets($1, $2, $3, true)', ['thu', NOTE, JSON.stringify(buildEntrySets(entrySource()))]);
  server = createDevServer(undefined, BACKEND);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
afterEach(async () => { for (const context of contexts.splice(0)) await context.close(); assert.deepEqual(errors.splice(0), []); });
after(async () => { await browser?.close(); server?.close(); });

test('chọn đủ mọi khối: môn tự chọn điền đúng, khối cần một môn thì chừa ô còn lại, có định hướng thì điền luôn', async () => {
  const { page } = await open('/', null, { view: { viewport: { width: 1366, height: 900 } } });
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('heading', { name: 'Bạn thi khối nào?' }).waitFor();
  await fits(page, 'dau-vao-hop-1366');
  const groups = await (await page.request.get(`${origin}/assets/data/khoi-thi.json`)).json();
  await dialog.getByText('Khối khác').click();
  let count = 0;
  for (const block of groups.flatMap((group) => group.khoi)) {
    await dialog.locator(`.entry-block[data-block="${block.ma}"]`).first().click();
    const values = await dialog.locator('select').evaluateAll((list) => list.map((node) => node.value).filter(Boolean));
    assert.deepEqual(values.toSorted(), block.tu_chon.flatMap((code) => code.split(':')).toSorted(), block.ma);
    count += 1;
  }
  assert.equal(count, 69);
  await dialog.getByLabel('Tìm khối').fill('tin hoc');
  await dialog.locator('.entry-block[data-block="X06"]').waitFor();
  assert.equal(await dialog.locator('.entry-dialog__found .entry-block[data-block="B08"]').count(), 0);
  await dialog.locator('.entry-block[data-block="D01"]').click();
  await dialog.getByRole('button', { name: /Bắt đầu kiểm tra/ }).click();
  await dialog.getByText('Bạn chọn đủ hai môn thi nhé').waitFor();
  await dialog.getByLabel('Môn tự chọn 2').selectOption('tieng-anh');
  await dialog.getByRole('button', { name: /Bắt đầu kiểm tra/ }).click();
  await dialog.getByText('Hai môn tự chọn phải khác nhau').waitFor();
  await dialog.getByLabel('Môn tự chọn 1').selectOption('cong-nghe');
  await dialog.getByText('Khối D01 cần Tiếng Anh.').waitFor({ state: 'hidden' });
  await dialog.getByRole('button', { name: /Bắt đầu kiểm tra/ }).click();
  await dialog.getByText('Bạn chọn định hướng của môn Công nghệ').waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await page.reload();
  await page.getByRole('button', { name: 'Kiểm tra đầu vào' }).waitFor();
  assert.equal(await page.getByRole('dialog').count(), 0, '"Để sau" thì không tự mở lại');
  await page.evaluate(() => { const value = JSON.parse(localStorage.getItem('on-thi-dau-vao')); value.snoozedUntil = Date.now() - 1; localStorage.setItem('on-thi-dau-vao', JSON.stringify(value)); });
  await page.reload();
  await page.getByRole('dialog').waitFor();
});

test('khách trên điện thoại: chọn A00, làm Toán, Lý, Hóa, đóng giữa chừng, tổng kết, đăng nhập thì kết quả còn nguyên', async () => {
  await demo.rows('delete from private.study_choices');
  const { context, page, network } = await open('/');
  await fits(page, 'dau-vao-hop-360');
  await page.locator('.entry-block[data-block="A00"]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Bắt đầu kiểm tra: 3 môn, 28 câu, khoảng 45 phút' }).click();
  await page.waitForURL(/dau-vao\.html\?mon=toan/);
  await page.getByText('Môn 1/3').waitFor();
  await answerFirst(page);
  await fits(page, 'dau-vao-lam-bai-360');
  await hand(page);
  await page.locator('.remark').waitFor();
  await fits(page, 'dau-vao-ket-qua-360');
  assert.ok(network.seen.filter((item) => item.name === 'trial_content').every((item) => !/"(answer|solution|is_correct|correct)":/.test(item.body)));
  await page.getByRole('link', { name: 'Làm tiếp môn Vật lý' }).click();
  await page.getByText('Môn 2/3').waitFor();
  await answerFirst(page);
  await page.getByText('1/12 câu đã làm').waitFor();
  await page.close();

  const again = await context.newPage();
  await again.goto(`${origin}/`);
  await again.getByRole('link', { name: 'Làm tiếp môn Vật lý' }).click();
  await again.getByText('1/12 câu đã làm').waitFor();
  await hand(again);
  await again.getByRole('link', { name: 'Làm tiếp môn Hóa học' }).click();
  await again.getByText('Môn 3/3').waitFor();
  await answerFirst(again);
  await hand(again);
  await again.getByRole('link', { name: 'Xem tổng kết' }).click();
  await again.getByRole('heading', { name: /^Nên bắt đầu từ môn .+, phần .+/ }).waitFor();
  assert.equal(await again.locator('.entry-card').count(), 3);
  const scores = await again.locator('.entry-card__head b').allTextContents();
  assert.equal(await again.locator('.button:not(.button--plain)').count(), 1);
  await fits(again, 'dau-vao-tong-ket-360');
  await again.getByRole('link', { name: 'Đăng nhập để lưu kết quả' }).waitFor();
  assert.equal((await demo.rows('select count(*)::int as n from private.entry_results'))[0].n, 0, 'chưa đăng nhập thì máy chủ không lưu gì');

  assert.deepEqual(await demo.rows("select step, event, sum(hits)::integer as hits from private.entry_steps group by 1, 2 order by 1, 2"),
    [1, 2, 3].flatMap((step) => ['start', 'submit'].map((event) => ({ step, event, hits: 1 }))), 'đếm bước không kèm người làm');
  const signed = await open('/dau-vao.html', NEWCOMER, { context });
  await signed.page.getByRole('link', { name: /Làm đề miễn phí môn|Vào góc học tập/ }).waitFor();
  assert.deepEqual(await signed.page.locator('.entry-card__head b').allTextContents(), scores);
  await signed.page.reload();
  await signed.page.locator('.entry-card').first().waitFor();
  assert.equal((await demo.rows('select count(*)::int as n from private.entry_results'))[0].n, 3, 'tải lại không tạo thêm');
  await signed.page.getByLabel('Điểm Hóa học').selectOption('8');
  await signed.page.getByRole('button', { name: 'Lưu mục tiêu' }).click();
  await signed.page.getByText('Đã lưu.').waitFor();
  assert.deepEqual((await demo.rows('select block, goals, minutes_per_day from private.study_choices'))[0], { block: 'A00', goals: { 'hoa-hoc': 8 }, minutes_per_day: 45 });
  await signed.page.locator('.entry-card').first().getByRole('link', { name: 'Xem lời giải' }).click();
  await signed.page.locator('.solution').first().waitFor();
  await signed.page.goto(`${origin}/`);
  await signed.page.getByRole('link', { name: 'Xem kết quả đầu vào' }).waitFor();
  assert.equal(await signed.page.getByRole('dialog').count(), 0);
  await signed.page.goto(`${origin}/hoc-tap.html#dau-vao`);
  await signed.page.locator('#dau-vao').getByText(/Hóa học \d+\/12/).waitFor();
});

test('quản trị đổi một câu của bài đầu vào; không tự mở hộp chọn khối với quản trị', async () => {
  const { page } = await open('/', ADMIN, { view: { viewport: { width: 1366, height: 900 } } });
  await page.getByRole('button', { name: 'Kiểm tra đầu vào' }).waitFor();
  assert.equal(await page.getByRole('dialog').count(), 0);
  await page.goto(`${origin}/admin/#quan-ly`);
  await page.getByText('Đề miễn phí và bài thử').click();
  const row = page.locator('.free-row', { hasText: 'Công nghệ: Công nghiệp' });
  await row.getByText(/Bài kiểm tra đầu vào: 12 câu/).click();
  await row.locator('.free-set li').nth(11).waitFor();
  await fits(page, 'quan-tri-bai-dau-vao-1366');
  await row.getByLabel('Mã câu thay cho câu 1', { exact: true }).fill('CN-GIA-NN-01');
  await row.getByRole('button', { name: 'Đổi câu' }).first().click();
  await row.getByRole('link', { name: 'CN-GIA-NN-01' }).waitFor();
  await row.getByLabel('Mã câu thay cho câu 2', { exact: true }).fill('KHONG-CO');
  await row.getByRole('button', { name: 'Đổi câu' }).nth(1).click();
  await row.getByText(/Không có câu này trong môn/).waitFor();
});
