/** Thách đấu trên trình duyệt: tạo link, bạn bè làm không đăng nhập, so điểm, vào bảng, link hỏng, quản trị khóa. Hàm SQL thật, dữ liệu giả. */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { after, afterEach, before, test } from 'node:test';
import { chromium } from 'playwright';
import { createDevServer } from '../../tools/dev-server.mjs';
import { ADMIN, createDemo, NEWCOMER, STUDENT } from './demo-data.mjs';
import { BACKEND } from './reading-backend.mjs';

const PHONE = { width: 360, height: 740 };
const SHOTS = process.env.ANH;
const SECRETS = /"(correct|answer|explanation|solution|is_correct)":/;
let server; let browser; let origin; let demo;
const contexts = []; const errors = [];

async function open(address, userId = null, { viewport = PHONE, prepare } = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: SHOTS ? 2 : 1, permissions: ['clipboard-read', 'clipboard-write'] });
  contexts.push(context);
  context.setDefaultTimeout(8000);
  if (prepare) await context.addInitScript(prepare);
  const network = await demo.connect(context, userId);
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(`${page.url()} ${error.message}`));
  page.on('console', (message) => message.type() === 'error' && !/Failed to load resource/.test(message.text()) && errors.push(message.text()));
  await page.goto(origin + address);
  await page.locator('main h1').first().waitFor();
  return { page, network };
}
const fits = async (page, name) => {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} bị tràn ngang`);
  if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true }); }
};
/** Chọn đáp án A cho mọi câu trắc nghiệm rồi nộp. */
async function solve(page) {
  await page.locator('.question-card').first().waitFor();
  for (const card of await page.locator('.question-card').all()) {
    const radio = card.locator('input[type=radio]').first();
    if (await radio.count() > 0) await radio.check(); else await card.locator('input').first().fill('1');
  }
  await page.getByRole('button', { name: 'Nộp bài và xem kết quả' }).click();
  const more = page.getByRole('dialog').getByRole('button', { name: 'Nộp bài' });
  if (await more.isVisible().catch(() => false)) await more.click();
}

before(async () => {
  demo = await createDemo();
  await demo.rows("update private.solutions s set content = private.text_blocks('Lời giải bằng chữ') where exists (select 1 from private.media_ids(s.content))");
  await demo.rows("insert into private.public_choices (subject_id, engine, question, is_public) select q.subject_id, 'standard', q.external_id, true from private.questions q join public.subjects s on s.id = q.subject_id where s.code = 'vat-ly' on conflict do nothing");
  await demo.rows("insert into private.trial_hits (slot, network) values (date_bin('10 minutes', now(), 'epoch'), 'thu')");
  server = createDevServer(undefined, BACKEND);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
afterEach(async () => { for (const context of contexts.splice(0)) await context.close(); assert.deepEqual(errors.splice(0), []); });
after(async () => { await browser?.close(); server?.close(); });

let link;
test('học sinh tạo link: chọn môn, đặt biệt danh, làm 5 câu rồi mới có link để chép', async () => {
  const { page } = await open('/hoc-tap.html#mon-dang-hoc', STUDENT);
  await page.getByRole('link', { name: 'Thách bạn bè' }).click();
  await page.getByRole('heading', { name: 'Thách bạn bè 5 câu' }).waitFor();
  assert.deepEqual(await page.locator('.form select').first().locator('option').allTextContents(), ['Vật lý'], 'môn chưa đủ 30 câu công khai thì ẩn');
  await page.getByText('Bạn chưa tạo link nào.').waitFor();
  const name = page.getByLabel('Biệt danh của bạn');
  assert.match(await name.inputValue(), /\d\d$/);
  await name.fill('zalo.me/abc');
  await page.getByRole('button', { name: 'Làm 5 câu rồi nhận link' }).click();
  await page.getByText('Biệt danh chỉ dùng chữ, số và dấu cách').waitFor();
  await name.fill('Cú Đêm 27');
  await fits(page, 'thach-dau-tao-360');
  await page.getByRole('button', { name: 'Làm 5 câu rồi nhận link' }).click();
  await page.waitForURL(/ma=[0-9a-f]{32}/);
  await solve(page);
  await page.getByRole('heading', { name: 'Link của bạn đã sẵn sàng' }).waitFor();
  assert.match(await page.getByLabel('Lời mời').inputValue(), /^Mình đúng \d\/5 câu Vật lý\. Bạn thử xem!$/);
  await page.getByLabel('Lời mời').fill('Vào làm thử nhé');
  await page.getByRole('button', { name: 'Chép link' }).click();
  await page.getByText('Đã chép.').waitFor();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(copied, /^Vào làm thử nhé http.*thach-dau\.html\?ma=[0-9a-f]{32}$/);
  link = `/${copied.split('/').at(-1)}`;
  await fits(page, 'thach-dau-link-360');
});

test('bạn bè mở link: một nút là vào làm, không đăng nhập, tải lại vẫn còn bài, nộp xong so điểm và vào bảng', async () => {
  const { page, network } = await open(link);
  await page.getByRole('heading', { name: 'Cú Đêm 27 thách bạn' }).waitFor();
  assert.equal(await page.getByText(/đúng \d/).count(), 0, 'chưa hiện điểm người thách');
  await fits(page, 'thach-dau-moi-360');
  await page.getByRole('button', { name: 'Làm ngay' }).click();
  await page.locator('.question-card').first().waitFor();
  assert.equal(await page.locator('.question-card').count(), 5);
  assert.ok(network.seen.filter((item) => /challenge_(view|start)/.test(item.name)).every((item) => !SECRETS.test(item.body)));
  await page.locator('.question-card input[type=radio]').first().check();
  await fits(page, 'thach-dau-lam-360');
  await page.reload();
  await page.getByRole('button', { name: 'Làm tiếp' }).click();
  await page.getByText('1/5 câu đã làm').waitFor();
  await solve(page);
  await page.getByRole('heading', { name: 'Bảng của link này' }).waitFor();
  assert.match(await page.locator('h1').textContent(), /Cú Đêm 27|Bạn thắng/);
  await page.locator('.duel').getByText(/đúng \d câu trong/).first().waitFor();
  assert.equal(await page.locator('.solution').count(), 5);
  assert.match(await page.getByRole('link', { name: 'Làm đề miễn phí' }).getAttribute('href'), /dang-nhap\.html\?ve=/);
  const name = page.getByLabel('Đặt biệt danh để vào bảng');
  await name.fill('<b>An</b>');
  await page.getByRole('button', { name: 'Vào bảng' }).click();
  await page.getByText('Biệt danh chỉ dùng chữ, số và dấu cách').waitFor();
  await name.fill('Mèo Lười 11');
  await page.getByRole('button', { name: 'Vào bảng' }).click();
  await page.locator('.duel-table').getByText('Mèo Lười 11').waitFor();
  await fits(page, 'thach-dau-ket-qua-360');
  await page.reload();
  await page.locator('.duel-table').getByText('Mèo Lười 11').waitFor();
  assert.equal((await demo.rows('select count(*)::int as n from private.challenge_results'))[0].n, 2, 'tải lại không tạo lượt mới');
  assert.ok(network.seen.every((item) => !/example\.com|Nguyễn Minh Anh/.test(item.body ?? '')));
});

test('biệt danh có HTML trong dữ liệu vẫn hiện thành chữ thường', async () => {
  const code = link.split('=').at(-1);
  await demo.rows("update private.challenges set nickname = '<img src=x>' where code = $1", [code]);
  const { page } = await open(link);
  await page.getByRole('heading', { name: '<img src=x> thách bạn' }).waitFor();
  assert.equal(await page.locator('main img').count(), 0);
  await demo.rows("update private.challenges set nickname = 'Cú Đêm 27' where code = $1", [code]);
});

test('link sai, hết hạn, đủ người, bị khóa: báo rõ và có lối sang bài thử', async () => {
  const code = link.split('=').at(-1);
  const see = async (address, heading, button) => {
    const { page } = await open(address);
    await page.getByRole('heading', { name: heading }).waitFor();
    assert.match(await page.getByRole('link', { name: button }).getAttribute('href'), /lam-thu\.html/);
    return page;
  };
  await fits(await see(`/thach-dau.html?ma=${'0'.repeat(32)}`, 'Không tìm thấy link thách đấu', 'Làm thử một môn'), 'thach-dau-sai-360');
  await demo.rows("update private.challenges set expires_at = now() - interval '1 minute' where code = $1", [code]);
  await see(link, 'Link thách đấu đã hết hạn', 'Làm thử môn Vật lý');
  await demo.rows("update private.challenges set expires_at = now() + interval '1 day' where code = $1", [code]);
  await demo.rows("insert into private.challenge_results (code, ticket, answers, correct, seconds) select $1, 'gia-' || n, '{}', '{}', 9 from generate_series(1, 49) n", [code]);
  await see(link, 'Link này đã đủ 50 người', 'Làm thử môn Vật lý');
  await demo.rows("delete from private.challenge_results where ticket like 'gia-%'");
  await demo.rows('update private.challenges set locked_at = now() where code = $1', [code]);
  await see(link, 'Link này đã bị khóa', 'Làm thử môn Vật lý');
  await demo.rows('update private.challenges set locked_at = null where code = $1', [code]);
});

test('người tạo gửi lại link bằng menu chia sẻ, gỡ người khỏi bảng, xóa link', async () => {
  const { page } = await open(link, STUDENT, { prepare: () => { navigator.share = async (data) => { window.shared = data; }; } });
  await page.getByRole('heading', { name: 'Thách đấu môn Vật lý' }).waitFor();
  await page.getByRole('button', { name: 'Gửi cho bạn bè' }).click();
  assert.match((await page.evaluate(() => window.shared)).url, /thach-dau\.html\?ma=/);
  await fits(page, 'thach-dau-cua-toi-360');
  await page.getByRole('button', { name: 'Gỡ' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Gỡ' }).click();
  await page.locator('.duel-table').getByText('Mèo Lười 11').waitFor({ state: 'detached' });
  const other = await open(link, NEWCOMER, { viewport: { width: 768, height: 1024 } });
  await other.page.getByRole('button', { name: 'Làm ngay' }).waitFor();
  await fits(other.page, 'thach-dau-moi-768');
  await other.page.getByRole('button', { name: 'Báo xấu link này' }).click();
  await other.page.getByRole('dialog').getByRole('button', { name: 'Báo xấu' }).click();
  await other.page.getByText('Đã gửi.').waitFor();
});

test('quản trị thấy link bị báo xấu, tìm bằng địa chỉ, khóa rồi mở; người tạo xóa link', async () => {
  const { page } = await open('/admin/#thach-dau', ADMIN, { viewport: { width: 1366, height: 900 } });
  await page.getByText('1 lần báo xấu').waitFor();
  await page.getByLabel('Tìm link').fill(`https://vi-du${link}`);
  assert.equal(await page.locator('.unit').count(), 1);
  await fits(page, 'quan-tri-thach-dau-1366');
  await page.getByRole('button', { name: 'Khóa link' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Khóa link' }).click();
  await page.getByText('Đã bị khóa').waitFor();
  await page.getByRole('button', { name: 'Mở khóa' }).click();
  await page.getByText('Đang mở').waitFor();
  const mine = await open('/thach-dau.html', STUDENT, { viewport: { width: 1366, height: 900 } });
  await fits(mine.page, 'thach-dau-tao-1366');
  await mine.page.locator('.units a').first().click();
  await mine.page.getByRole('button', { name: 'Xóa link' }).click();
  await mine.page.getByRole('dialog').getByRole('button', { name: 'Xóa link' }).click();
  await mine.page.getByText('Bạn chưa tạo link nào.').waitFor();
});
