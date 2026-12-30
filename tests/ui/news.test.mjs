/** Trang chủ, trang tin và quản trị tin tuyển sinh trên trình duyệt thật. Hàm SQL thật, dữ liệu giả. */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { after, afterEach, before, test } from 'node:test';
import { chromium } from 'playwright';
import { createDevServer } from '../../tools/dev-server.mjs';
import { BACKEND } from './bank-backend.mjs';
import { ADMIN, createDemo, STUDENT } from './demo-data.mjs';

const SHOTS = process.env.ANH;
const SIZES = { 360: { width: 360, height: 740 }, 768: { width: 768, height: 1024 }, 1366: { width: 1366, height: 768 } };
const contexts = []; const errors = [];
let demo; let server; let origin; let browser;

async function open(address, userId = null, viewport = SIZES[1366], { block = null, now = null, context: options = {}, script = null, rules = {} } = {}) {
  const context = await browser.newContext({ viewport, ...options });
  contexts.push(context);
  context.setDefaultTimeout(8000);
  await demo.connect(context, userId);
  await context.addInitScript(() => localStorage.setItem('on-thi-dau-vao', JSON.stringify({ choice: null, results: {}, snoozedUntil: Date.now() + 1e9 })));
  if (script) await context.addInitScript(script);
  if (block) await context.route(block, (route) => route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
  // Yêu cầu "treo" không bao giờ có phản hồi, giống máy chủ quá chậm.
  for (const [name, mode] of Object.entries(rules)) await context.route(`**/rpc/${name}`, (route) => (mode === 'treo' ? null : route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, body: '{}' })));
  const page = await context.newPage();
  if (now) await page.clock.setFixedTime(new Date(now));
  page.on('pageerror', (error) => errors.push(`${page.url()} ${error.message}`));
  page.on('dialog', () => errors.push('có hộp thoại từ nội dung tin'));
  await page.goto(origin + address);
  await page.locator('main h1').first().waitFor();
  return page;
}
const shot = async (page, name) => {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} bị tràn ngang`);
  if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); }
};
const add = (title, change = {}) => demo.rows(`insert into private.news (title, summary, impact, kind, certainty, source_name, source_url, published_on, checked_on, status, posted_at, pinned, show_until)
  values ($1, 'Bản tóm tắt giả gồm hai câu để xem bố cục. Câu thứ hai dài thêm một chút cho giống thật.', 'Bạn chưa cần làm gì, tiếp tục ôn theo lịch.', $2, $3, 'Nguồn giả', 'https://example.com/tin', $4, '2026-12-20', 'published', now(), $5, $6) returning id`, [title, change.kind ?? 'rules', change.certainty ?? 'press', change.day ?? '2026-12-01', change.pinned ?? false, change.until ?? null]).then(([row]) => row.id);
const clear = () => demo.rows('delete from private.news');
const titles = (page) => page.locator('#bang-tin [data-news] :is(h2, h3)').allTextContents();

before(async () => {
  demo = await createDemo();
  server = createDevServer(undefined, BACKEND);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
afterEach(async () => { for (const context of contexts.splice(0)) await context.close(); assert.deepEqual(errors.splice(0), []); });
after(async () => { await browser?.close(); server?.close(); });

test('chưa có tin: trang chủ không hiện dòng tin, vẫn có môn và nút chính; trang tin nói rõ', async () => {
  const page = await open('/');
  await page.getByRole('button', { name: 'Kiểm tra đầu vào' }).waitFor();
  await page.waitForLoadState('networkidle');
  assert.equal(await page.locator('.news-line:not(.mock-line)').isVisible(), false);
  assert.match(await page.locator('.home-lead__count').textContent(), /^\d+ngày tới kỳ thi tốt nghiệp ?dự kiến 11/);
  const news = await open('/tin.html');
  await news.getByText('Chưa có tin nào').waitFor();
  await shot(page, 'trang-chu-khong-tin-1366');
});

test('quản trị soạn tin: thẻ HTML thành chữ, liên kết javascript bị chặn, xem trước, đăng, ghim, gỡ', async () => {
  const page = await open('/admin/#tin', ADMIN);
  await page.getByRole('button', { name: 'Soạn tin mới' }).click();
  await page.locator('.news-editor').getByRole('textbox', { name: /^Tiêu đề/ }).fill('Lịch thi <img src=x onerror=alert(1)> dự kiến');
  await page.getByLabel('Tóm tắt').fill('Kỳ thi dự kiến diễn ra trong tháng 6. <script>alert(1)</script> Chờ văn bản chính thức.');
  await page.getByLabel('Bạn cần làm gì').fill('Chưa cần làm gì.');
  await page.locator('.news-editor').getByLabel('Mức chắc chắn').selectOption('draft');
  await page.getByLabel('Tên nguồn').fill('Nguồn giả');
  await page.locator('.news-editor').getByLabel('Liên kết nguồn').fill('javascript:alert(1)');
  await page.getByRole('button', { name: 'Lưu bản nháp' }).click();
  await page.getByText('Liên kết nguồn phải bắt đầu bằng https://').waitFor();
  assert.equal(await page.locator('.news-preview a').count(), 0);
  assert.equal(await page.locator('.news-preview .news-card--lead').count(), 1);
  assert.equal(await page.locator('.news-preview .news-card').count(), 2, 'xem trước cả hai dạng');
  await page.locator('.news-editor').getByLabel('Liên kết nguồn').fill('https://example.com/lich');
  await shot(page, 'soan-tin-1366');
  await page.getByRole('button', { name: 'Lưu bản nháp' }).click();
  const row = page.locator('li[data-news]');
  await row.getByText('Nháp').waitFor();
  const visitor = await open('/tin.html');
  await visitor.getByText('Chưa có tin nào').waitFor();
  assert.equal(await visitor.locator('.news-card').count(), 0, 'tin nháp không hiện');
  await row.getByRole('button', { name: 'Đăng tin' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Đồng ý' }).click();
  await row.getByText('Đã đăng').waitFor();
  await row.getByRole('button', { name: 'Ghim' }).click();
  await row.getByText('Đang ghim').waitFor();
  await visitor.reload();
  const card = visitor.locator('.news-card');
  await card.getByRole('heading', { name: 'Lịch thi <img src=x onerror=alert(1)> dự kiến' }).waitFor();
  assert.equal(await card.locator('img:not([src*="/assets/img/tin/"]), script').count(), 0);
  await card.getByText('Dự thảo', { exact: true }).waitFor();
  const link = card.getByRole('link', { name: 'Nguồn giả' });
  assert.deepEqual([await link.getAttribute('href'), await link.getAttribute('target'), await link.getAttribute('rel')], ['https://example.com/lich', '_blank', 'noopener noreferrer']);
  await row.getByRole('button', { name: 'Gỡ tin' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Đồng ý' }).click();
  await row.getByText('Đã gỡ').waitFor();
  await visitor.reload();
  await visitor.getByText('Chưa có tin nào').waitFor();
  assert.equal(await visitor.locator('.news-card').count(), 0);
  await clear();
});

test('trang chủ: khách thấy đủ lưới môn, học sinh thấy môn của mình có tiến độ và môn khác; nút chính nằm trong màn hình đầu', async () => {
  await add('Tin cũ hơn nhưng được ghim', { pinned: true, day: '2026-11-01' });
  await add('Tin mới hơn không ghim', { day: '2026-12-10' });
  await demo.rows("update private.study_choices set subjects = '{vat-ly,hoa-hoc}' where student_id = $1", [STUDENT]);
  for (const [width, viewport] of [...Object.entries(SIZES), [375, { width: 375, height: 740 }]]) {
    const guest = await open('/', null, viewport);
    await guest.locator('.news-line__title').waitFor();
    assert.equal(await guest.locator('.news-line__title').textContent(), 'Tin cũ hơn nhưng được ghim');
    const box = await guest.evaluate(() => { const of = (query) => document.querySelector(query).getBoundingClientRect(); return { button: of('#entry-actions .button').bottom, title: of('#subject-title').bottom, row: of('.subject-tile').bottom, h: [...document.querySelectorAll('.subject-tile')].map((node) => node.getBoundingClientRect()).filter((item, _, all) => item.top === all[0].top).map((item) => item.height) }; });
    assert.ok(box.button < viewport.height && box.title < viewport.height, `${width}: nút chính hoặc tiêu đề lưới môn nằm dưới màn hình`);
    if (Number(width) === 1366) assert.ok(box.row <= viewport.height, 'hàng môn đầu tiên bị cắt');
    assert.equal(new Set(box.h).size, 1, 'các ô cùng hàng cao bằng nhau');
    assert.equal(await guest.locator('#entry-actions .button').count(), 1);
    assert.equal(await guest.locator('.subject-tile--wide').count(), 0);
    await shot(guest, `trang-chu-khach-${width}`);
    const student = await open('/', STUDENT, viewport);
    await student.locator('.next-step').getByRole('link').waitFor();
    assert.equal(await student.locator('.home-lead .button').count(), 1);
    await student.locator('.subject-tile--wide .progress').first().waitFor();
    assert.equal(await student.locator('#subject-title').textContent(), 'Môn của bạn');
    await student.getByRole('heading', { name: 'Môn khác' }).waitFor();
    await student.getByText('Chưa bắt đầu').first().waitFor();
    assert.equal(await student.locator('h1').count(), 1);
    await shot(student, `trang-chu-hoc-sinh-${width}`);
  }
  const page = await open('/#mon-hoc', STUDENT, SIZES[360]);
  await page.locator('.subject-tile--wide').first().waitFor();
  await page.waitForFunction(() => { const { top } = document.getElementById('mon-hoc').getBoundingClientRect(); return top >= 0 && top < 200; });
  await page.locator('.news-line__title').click();
  await page.waitForURL(/tin\.html\?tin=/);
  await page.locator('.news-card--lead', { hasText: 'Tin cũ hơn nhưng được ghim' }).getByText('Tin ghim').waitFor();
});

test('dòng "12 câu làm thử và 1 đề miễn phí" chỉ hiện khi đúng với mọi môn đang hiện', async () => {
  const page = await open('/');
  await page.getByText('Bấm vào môn để xem chuyên đề và đề luyện.').waitFor();
  const [item] = [{ trial: { questions: 12, minutes: 15 }, free: { code: 'X', title: 'Đề', engine: 'standard', minutes: 50, questions: 28 } }];
  await page.context().route(/rpc\/trial_home/, (route) => (route.request().method() === 'OPTIONS' ? route.fallback()
    : route.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(['toan', 'vat-ly', 'tieng-anh'].map((subject) => ({ subject, ...item }))) })));
  await page.reload();
  await page.getByText('Môn nào cũng có 12 câu làm thử và 1 đề miễn phí.').waitFor();
});

test('góc học tập: dòng tin và môn của bạn thay cột trái và bảng tin, menu năm mục giữ nguyên', async () => {
  for (const [width, viewport] of Object.entries(SIZES)) {
    const page = await open('/hoc-tap.html', STUDENT, viewport);
    await page.locator('.news-line__title').waitFor();
    await page.getByRole('heading', { name: 'Môn của bạn' }).waitFor();
    assert.equal(await page.locator('.news-card').count(), 0);
    await shot(page, `goc-hoc-tap-${width}`);
  }
  await clear();
});

test('trang tin: tin ghim mới nhất dẫn đầu, 5 tin mỗi lần rồi hỏi tiếp máy chủ, đọc tiếp và thu gọn, lọc loại', async () => {
  for (let n = 1; n <= 13; n += 1) await add(`Tin giả số ${n} về kỳ thi tốt nghiệp`, { kind: n > 11 ? 'format' : 'rules', certainty: n % 2 ? 'draft' : 'official', day: `2026-12-${String(n).padStart(2, '0')}`, pinned: n === 3 || n === 5 });
  for (const [width, viewport] of Object.entries(SIZES)) {
    const page = await open('/tin.html', null, viewport);
    await page.locator('.news-card--lead').waitFor();
    assert.deepEqual((await titles(page)).map((title) => Number(title.match(/\d+/)[0])), [5, 3, 13, 12, 11]);
    assert.equal(await page.locator('.news-card--lead').count(), 1);
    await shot(page, `trang-tin-${width}`);
    const row = page.locator('.news-card').nth(1);
    const toggle = row.getByRole('button', { name: 'Đọc tiếp' });
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
    assert.equal(await row.getByText('Bạn cần làm gì').isVisible(), false);
    await toggle.focus();
    await page.keyboard.press('Enter');
    await row.getByText('Bạn cần làm gì').waitFor();
    const close = row.getByRole('button', { name: 'Thu gọn' });
    assert.equal(await close.getAttribute('aria-expanded'), 'true');
    await close.click();
    assert.equal(await row.getByText('Bạn cần làm gì').isVisible(), false);
    const more = page.getByRole('button', { name: 'Xem thêm tin' });
    await more.click();
    await page.waitForFunction(() => document.querySelectorAll('.news-card').length === 10);
    await more.click();
    await page.waitForFunction(() => document.querySelectorAll('.news-card').length === 13);
    assert.equal(new Set(await titles(page)).size, 13);
    assert.equal(await more.isVisible(), false);
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('main :is(button, summary)')].filter((node) => node.offsetParent && node.getBoundingClientRect().height < 44).length), 0, 'vùng bấm thấp hơn 44px');
    await page.getByRole('button', { name: 'Đề và cấu trúc' }).click();
    await page.waitForFunction(() => document.querySelectorAll('.news-card').length === 2);
    assert.equal(await page.locator('.news-card--lead h2').textContent(), 'Tin giả số 13 về kỳ thi tốt nghiệp');
    await page.getByRole('button', { name: 'Lịch và hạn' }).click();
    await page.getByText('Chưa có tin loại này.').waitFor();
  }
});

test('chia sẻ: máy tính chép liên kết, điện thoại mở bảng chia sẻ; mở liên kết thì tin đó mở sẵn', async () => {
  const page = await open('/tin.html', null, SIZES[1366], { context: { permissions: ['clipboard-read', 'clipboard-write'] } });
  const row = page.locator('.news-card', { hasText: 'Tin giả số 11' });
  await row.getByRole('button', { name: 'Chia sẻ' }).click();
  await row.getByText('Đã chép liên kết').waitFor();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(link, /\/tin\.html\?tin=[0-9a-f-]{36}$/);
  const phone = await open('/tin.html', null, SIZES[360], { context: { hasTouch: true, isMobile: true }, script: () => { navigator.share = async (data) => { window.shared = data; }; } });
  await phone.locator('.news-card', { hasText: 'Tin giả số 11' }).getByRole('button', { name: 'Chia sẻ' }).click();
  assert.equal(await phone.evaluate(() => window.shared.url), link);
  // Tin số 6 nằm ngoài 5 tin đầu nhưng đã tải; tin số 1 chưa tải.
  const idOf = async (n) => (await demo.rows('select id from private.news where title like $1', [`Tin giả số ${n} %`]))[0].id;
  const wanted = await open(`/tin.html?tin=${await idOf(6)}`, null, SIZES[360]);
  const card = wanted.locator('.news-card', { hasText: 'Tin giả số 6' });
  await card.getByRole('button', { name: 'Thu gọn' }).waitFor();
  const top = await card.evaluate((node) => node.getBoundingClientRect().top);
  assert.ok(top >= 60 && top < 200, `tin được mở nằm ở ${top}px`);
  assert.equal(await wanted.locator('.news-card.is-open').count(), 1);
  for (const id of [await idOf(1), 'khong-co"]<b>']) {
    const plain = await open(`/tin.html?tin=${encodeURIComponent(id)}`);
    await plain.locator('.news-card--lead').waitFor();
    assert.equal(await plain.locator('.news-card').count(), 5);
    assert.equal(await plain.locator('.news-card.is-open').count(), 0);
  }
});

test('tin cũ gập ở dưới, tin đã thay thế vẫn dẫn tới tin mới', async () => {
  const past = await add('Tin đã có bản thay thế', { day: '2026-10-01' });
  const fresh = (await demo.rows("select id from private.news where title like 'Tin giả số 13 %'"))[0].id;
  await demo.rows('update private.news set replaced_by = $1 where id = $2', [fresh, past]);
  const page = await open('/tin.html');
  await page.locator('.news-feed__old > summary').click();
  const card = page.locator('.news-feed__old .news-card');
  await card.getByText('Đã có tin mới: Tin giả số 13').click();
  await card.locator('.news-card__new').getByText('Bạn cần làm gì').waitFor();
  assert.equal(await card.getByRole('heading', { level: 3 }).count(), 1);
});

test('mốc sắp tới: ba mốc gần nhất rồi tới ngày thi, đang diễn ra, mốc đã qua tự ẩn, hết mốc thì ẩn khung', async () => {
  const marks = async (now) => { const page = await open('/tin.html', null, SIZES[1366], { now }); await page.locator('.news-card').first().waitFor(); return { page, list: await page.locator('.milestones li').evaluateAll((nodes) => nodes.map((node) => [...node.querySelectorAll('time, a, small')].map((part) => part.textContent).join('|'))) }; };
  assert.deepEqual((await marks('2026-12-30T03:00:00Z')).list, ['05/02|Đăng ký thi TSA đợt 2|Còn 37 ngày', '13/03|Thi HSA đợt 1 (dự kiến)|Còn 73 ngày', '20/03|Thi TSA đợt 2|Còn 80 ngày', '11/06|Thi tốt nghiệp THPT (dự kiến)|Còn 163 ngày']);
  assert.equal((await marks('2027-02-15T16:30:00Z')).list[0], '05/02|Đăng ký thi TSA đợt 2|Đang diễn ra');
  assert.equal((await marks('2027-02-15T17:30:00Z')).list[0], '13/03|Thi HSA đợt 1 (dự kiến)|Còn 25 ngày');
  assert.deepEqual((await marks('2027-06-12T03:00:00Z')).list, ['11/06|Thi tốt nghiệp THPT (dự kiến)|Đang diễn ra']);
  assert.equal(await (await marks('2027-06-13T03:00:00Z')).page.locator('.milestones').isVisible(), false);
});

test('máy chủ lỗi phần tin: trang chủ vẫn đủ môn và Học tiếp, không báo lỗi; trang tin có nút thử lại', async () => {
  const page = await open('/', STUDENT, SIZES[360], { block: /rpc\/news_list/ });
  await page.locator('.next-step').getByRole('link').waitFor();
  assert.ok(await page.locator('.subject-tile').count() > 0);
  assert.equal(await page.locator('.news-line:not(.mock-line)').isVisible(), false);
  const news = await open('/tin.html', null, SIZES[360], { block: /rpc\/news_list/ });
  await news.getByText('Chưa tải được tin tuyển sinh.').waitFor();
  await news.context().unroute(/rpc\/news_list/);
  await news.getByRole('button', { name: 'Thử lại' }).click();
  await news.locator('.news-card--lead').waitFor();
});

test('trang chủ của học sinh: một yêu cầu treo hoặc lỗi thì lưới môn và việc cần làm vẫn hiện', async () => {
  for (const name of ['trial_home', 'study_home', 'entry_state', 'my_learning', 'my_tasks']) {
    for (const mode of ['treo', 'lỗi']) {
      const page = await open('/', STUDENT, SIZES[1366], { rules: { [name]: mode } });
      await page.locator('#subject-list .subject-tile').first().waitFor().catch(() => assert.fail(`${name} ${mode}: không có ô môn nào`));
      await page.locator('#dau-vao :is(.next-step, #entry-actions) a').first().waitFor({ timeout: 12_000 }).catch(() => assert.fail(`${name} ${mode}: khối đầu trang không có nút nào`));
    }
  }
});
