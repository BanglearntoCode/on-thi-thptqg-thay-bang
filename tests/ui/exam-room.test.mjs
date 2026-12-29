/** Phòng thi dùng chung: cổng toàn màn hình, đồng hồ, bảng câu, phím tắt, hộp nộp bài. Chạy trên cả hai kho câu. */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { createDevServer } from '../../tools/dev-server.mjs';
import { createDemo, STUDENT } from './demo-data.mjs';
import { pressSubmit } from './exam-gate.mjs';
import { BACKEND } from './reading-backend.mjs';

const SIZES = { 360: { width: 360, height: 740 }, 768: { width: 768, height: 1024 }, 1366: { width: 1366, height: 768 } };
const SHOTS = process.env.ANH;
let server; let browser; let origin; let demo;
const errors = [];

async function open({ width = 1366, refuse = false } = {}) {
  const context = await browser.newContext({ viewport: SIZES[width] });
  context.setDefaultTimeout(8000);
  await demo.connect(context, STUDENT);
  await context.addInitScript((isRefused) => {
    localStorage.setItem('giu-cong', '1');
    if (isRefused) Element.prototype.requestFullscreen = () => Promise.reject(new TypeError('bị chặn'));
  }, refuse);
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(`${page.url()} ${error.message}`));
  return { page, close: () => context.close() };
}
/** Mở đề còn dở hoặc bắt đầu đề mới, dừng ở cổng vào. */
const ROOMS = {
  'kho chung': async (page) => {
    await page.goto(`${origin}/khoa-hoc.html?khoa=vat-ly-2026`);
    await page.locator('.row', { hasText: /lượt|Đang làm|dở/ }).getByRole('link').first().click();
    const begin = page.getByRole('button', { name: 'Bắt đầu làm bài' });
    await begin.or(page.locator('.exam-gate')).first().waitFor();
    if (await begin.isVisible()) await begin.click();
    await page.waitForURL(/lam-bai/);
  },
  'kho đọc hiểu': async (page) => {
    await page.goto(`${origin}/de-thi.html?mon=tieng-anh`);
    const row = page.locator('.row', { hasText: 'giả số 2' });
    const resume = row.getByRole('link', { name: /[Ll]àm tiếp/ });
    await resume.or(row.getByRole('button')).first().click();
    if (!/lam-de/.test(page.url()) && await page.getByRole('dialog').isVisible()) await page.getByRole('dialog').getByRole('button', { name: 'Bắt đầu' }).click();
    await page.waitForURL(/lam-de/);
  },
};
const enter = async (page) => { await page.getByRole('button', { name: 'Vào phòng thi' }).click(); await page.locator('.player__stage').waitFor(); };
const fits = async (page, name) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} tràn ngang`);
const shot = async (page, name) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `phong-thi-${name}.png`) }); } };
const item = (page, number) => page.locator('.palette__item').nth(number - 1);

before(async () => {
  demo = await createDemo();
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

for (const [bank, start] of Object.entries(ROOMS)) {
  const slug = bank === 'kho chung' ? 'chung' : 'doc';
  test(`${bank}: vào toàn màn hình, phím tắt, bảng câu, nộp bài đưa về câu trống`, async () => {
    const { page, close } = await open();
    await start(page);
    const gate = page.getByRole('button', { name: 'Vào phòng thi' });
    await gate.waitFor();
    assert.ok(!(await page.locator('.player').isVisible()), 'chưa vào thì chưa thấy đề');
    await shot(page, `${slug}-cong`);
    await enter(page);
    await page.waitForFunction(() => document.fullscreenElement !== null);
    assert.equal(await item(page, 1).getAttribute('data-state'), 'empty', 'câu đang mở không còn là chưa xem');
    assert.ok(await page.locator('.palette__item[data-state="unseen"]').count() > 0);

    await page.keyboard.press('a');
    assert.equal(await item(page, 1).getAttribute('data-state'), 'done');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('f');
    await page.locator('.palette__item[data-flagged]').waitFor();
    assert.match(await item(page, 2).getAttribute('aria-label'), /cần xem lại/);
    await page.locator('.player__clock').click();
    assert.equal(await page.locator('.player__clock').innerText(), 'Hiện giờ');
    await page.getByRole('button', { name: 'Phím tắt' }).click();
    await page.getByRole('dialog', { name: 'Phím tắt' }).getByRole('button', { name: 'Đóng' }).click();
    await page.getByRole('button', { name: 'Chữ to hơn' }).click();
    const size = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--doc'));
    await shot(page, `${slug}-1366`);

    // Rời toàn màn hình không ảnh hưởng tới bài; tải lại trang thì vào thẳng, không hỏi lại.
    await page.evaluate(() => document.exitFullscreen());
    await page.getByRole('button', { name: 'Toàn màn hình', exact: true }).waitFor();
    await page.locator('.player__save', { hasText: /^Đã lưu$/ }).waitFor();
    await page.reload();
    await page.locator('.player__stage').waitFor();
    assert.equal(await gate.count(), 0);
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--doc')), size, 'cỡ chữ được nhớ');
    assert.equal(await item(page, 1).getAttribute('data-state'), 'done');

    await pressSubmit(page);
    const dialog = page.getByRole('dialog', { name: 'Nộp bài?' });
    await dialog.getByText('1 câu đánh dấu xem lại').waitFor();
    await shot(page, `${slug}-nop-bai`);
    await dialog.getByRole('button', { name: 'Đến câu 4', exact: true }).first().click();
    assert.equal(await dialog.count(), 0);
    assert.equal(await item(page, 4).getAttribute('aria-current'), 'true');
    await close();
  });

  test(`${bank}: bị từ chối toàn màn hình vẫn làm bài được; ba cỡ màn hình không tràn`, async () => {
    for (const width of [360, 768]) {
      const { page, close } = await open({ width, refuse: true });
      await start(page);
      await enter(page);
      await fits(page, `${width}`);
      const room = await page.locator('.player').boundingBox();
      assert.deepEqual([room.width, room.height], [SIZES[width].width, SIZES[width].height], 'phòng thi phủ kín khung nhìn');
      const back = page.getByRole('button', { name: 'Về câu hỏi' });
      if (await back.isVisible()) { await shot(page, `${slug}-${width}-bai-doc`); await back.click(); }
      if (bank === 'kho đọc hiểu') assert.equal(await page.locator('.question-card:visible').count(), 1, 'mỗi màn một câu');
      for (const name of ['Câu trước', 'Câu tiếp']) {
        const box = await page.getByRole('button', { name }).boundingBox();
        assert.ok(box.height >= 44 && box.y + box.height <= SIZES[width].height, `${name} đủ 44px, nằm trong màn hình`);
      }
      const [left, right] = await Promise.all(['Câu trước', 'Câu tiếp'].map((name) => page.getByRole('button', { name }).boundingBox()));
      assert.equal(left.y, right.y, 'chân trang một hàng');
      await shot(page, `${slug}-${width}`);
      await page.locator('.player__toggle').click();
      await page.locator('.player__side.is-open').waitFor();
      await fits(page, `bảng câu ${width}`);
      await shot(page, `${slug}-${width}-bang-cau`);
      await item(page, 3).click();
      assert.equal(await item(page, 3).getAttribute('aria-current'), 'true');
      assert.ok(!(await page.locator('.player__side').isVisible()), 'chọn câu xong thì bảng câu đóng');
      await close();
    }
  });
}

test('đồng hồ đang ẩn tự hiện lại khi còn 5 phút, có thông báo', async () => {
  const { page, close } = await open();
  await ROOMS['kho đọc hiểu'](page);
  await enter(page);
  await page.locator('.player__clock').click();
  assert.equal(await page.locator('.player__clock').innerText(), 'Hiện giờ');
  await demo.rows("update private.thpt_attempts set deadline_at = now() + interval '308 seconds' where submitted_at is null and mode = 'exam'");
  await page.reload();
  await page.locator('.player__clock').click();
  await page.locator('.player__clock.is-urgent', { hasText: /^0?4:5\d$/ }).waitFor({ timeout: 15_000 });
  await page.getByText('Còn 5 phút').waitFor({ state: 'attached' });
  await close();
});
