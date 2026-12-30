/** Web cài như ứng dụng và nhắc học: phần chạy nền không lưu đệm, trang mất mạng, lời mời cài, bật tắt nhắc, dùng chung máy. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import { chromium } from 'playwright';
import { createDevServer } from '../../tools/dev-server.mjs';
import { ADMIN, createDemo, NEWCOMER, STUDENT } from './demo-data.mjs';
import { BACKEND } from './reading-backend.mjs';

const SHOTS = process.env.APP_SHOTS;
const KEY = `B${'A'.repeat(86)}`;
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
let browser; let server; let origin; let demo;
before(async () => {
  demo = await createDemo();
  await demo.rows('update private.push_secrets set public_key = $1', [KEY]);
  server = createDevServer(undefined, BACKEND);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
beforeEach(async () => { for (const table of ['push_device_secrets', 'study_reminders', 'missions']) await demo.rows(`delete from private.${table}`); });
after(async () => { await browser.close(); server.close(); await demo.db.close(); });

/** Trình duyệt kiểm thử không nối được dịch vụ thông báo thật, nên giả phần đăng ký. Mỗi lần đăng ký là một địa chỉ mới. */
const fakePush = (permission) => {
  let state = permission;
  Object.defineProperty(Notification, 'permission', { get: () => state });
  Notification.requestPermission = async () => { window.asked = (window.asked ?? 0) + 1; if (state === 'default') state = 'granted'; return state; };
  const read = () => localStorage.getItem('gia-dia-chi');
  const make = () => ({ endpoint: read(), options: {}, toJSON: () => ({ endpoint: read(), keys: { p256dh: 'B'.repeat(87), auth: 'C'.repeat(22) } }), unsubscribe: async () => { localStorage.removeItem('gia-dia-chi'); return true; } });
  PushManager.prototype.getSubscription = async () => (read() ? make() : null);
  PushManager.prototype.subscribe = async () => { localStorage.setItem('gia-dia-chi', `https://fcm.googleapis.com/fcm/send/${crypto.randomUUID()}`); return make(); };
};
async function open(user, address, { width = 360, height = 780, permission = 'default', context, ...more } = {}) {
  const own = context ?? await browser.newContext({ viewport: { width, height }, ...more });
  if (!context) await own.addInitScript(fakePush, permission);
  await demo.connect(own, user);
  const page = await own.newPage();
  page.setDefaultTimeout(8000);
  page.errors = [];
  page.on('pageerror', (error) => page.errors.push(error.message));
  await page.goto(origin + address);
  return page;
}
const shot = async (target, name) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await target.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const devices = () => demo.rows('select student_id, endpoint from private.push_device_secrets');
const active = (page) => page.evaluate(async () => { const { active: worker } = await navigator.serviceWorker.ready; if (worker.state !== 'activated') await new Promise((resolve) => { worker.onstatechange = resolve; }); });
async function doneMission(user = STUDENT) {
  const attempt = await demo.rpc(user, 'mission_today').then(() => demo.rpc(user, 'start_mission', { p_client_id: randomUUID() }));
  const isReading = attempt.engine === 'reading';
  await demo.rpc(user, isReading ? 'thpt_submit' : 'submit_attempt', isReading ? { p_attempt_id: attempt.id } : { p_attempt: attempt.id });
  return isReading ? `/ket-qua-de.html?luot=${attempt.id}` : `/ket-qua.html?luot=${attempt.id}`;
}

test('khai báo ứng dụng: mở toàn màn hình từ Trang chủ, đủ biểu tượng', () => {
  const manifest = JSON.parse(readFileSync(new URL('../../public/site.webmanifest', import.meta.url), 'utf8'));
  assert.deepEqual([manifest.display, manifest.start_url, manifest.scope], ['standalone', './', './']);
  assert.ok(manifest.icons.some((icon) => icon.purpose === 'maskable'));
});

test('phần chạy nền: không lưu đệm gì, bản mới thấy ngay, mất mạng có trang riêng, bấm lại được', async () => {
  const page = await open(null, '/');
  await active(page);
  await page.reload();
  assert.deepEqual(await page.evaluate(() => caches.keys()), []);
  assert.equal(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)), true);
  // Đưa bản mới lên: lần mở sau thấy ngay.
  await page.context().route('**/goi-hoc.html', (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<h1>Bản mới</h1>' }));
  await page.goto(`${origin}/goi-hoc.html`);
  assert.equal(await page.locator('h1').textContent(), 'Bản mới');
  await page.context().setOffline(true);
  await page.goto(`${origin}/tin.html`).catch(() => {});
  await page.getByRole('heading', { name: 'Đang mất mạng' }).waitFor();
  await shot(page, 'mat-mang-360');
  await page.context().setOffline(false);
  await page.getByRole('link', { name: 'Thử lại' }).click();
  await page.waitForFunction(() => document.title.includes('Tin thi và tuyển sinh'));
  await page.context().close();
});

test('mời cài: chỉ sau khi xong nhiệm vụ; Android có nút, iPhone có hai bước; Để sau thì 30 ngày', async () => {
  const address = await doneMission();
  const page = await open(STUDENT, '/');
  await page.locator('.next-step').waitFor();
  assert.equal(await page.locator('.install-card').count(), 0);
  await page.goto(origin + address);
  const card = page.locator('.install-card');
  await card.waitFor({ state: 'attached' });
  assert.equal(await card.isVisible(), false);
  await page.evaluate(() => { const event = new Event('beforeinstallprompt', { cancelable: true }); event.prompt = async () => { window.prompted = true; }; event.userChoice = Promise.resolve({ outcome: 'dismissed' }); dispatchEvent(event); });
  await card.getByRole('button', { name: 'Thêm vào màn hình chính' }).click();
  await card.waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => window.prompted), true);
  await page.context().close();

  const phone = await open(STUDENT, address, { userAgent: IPHONE, width: 390 });
  const steps = phone.locator('.install-card');
  await steps.waitFor();
  assert.equal(await steps.getByRole('listitem').count(), 2);
  assert.equal(await fits(phone), true);
  await steps.scrollIntoViewIfNeeded();
  await shot(phone, 'moi-cai-iphone');
  await steps.getByRole('button', { name: 'Để sau' }).click();
  await phone.reload();
  await phone.locator('.next-up').waitFor();
  assert.equal(await steps.isVisible(), false);
  await phone.evaluate(() => localStorage.setItem('on-thi-moi-cai', String(Date.now() - 31 * 86_400_000)));
  await phone.reload();
  await steps.waitFor();
  assert.deepEqual(phone.errors, []);
  await phone.context().close();
});

test('bật nhắc học: chỉ hỏi quyền khi bấm, chọn giờ và ngày, tắt được, đăng xuất thì gỡ', async () => {
  const page = await open(STUDENT, '/hoc-tap.html#nhac-hoc');
  const panel = page.locator('#nhac-hoc');
  await panel.getByRole('button', { name: 'Bật nhắc học' }).waitFor();
  assert.equal(await page.evaluate(() => window.asked), undefined);
  assert.equal(await panel.getByLabel('Giờ nhắc').first().inputValue(), '1140');
  await panel.getByLabel('Giờ nhắc').first().selectOption('1200');
  await panel.getByLabel('Chủ nhật').uncheck();
  await panel.getByRole('button', { name: 'Bật nhắc học' }).click();
  await panel.getByText('Đã hẹn nhắc lúc 20:00.').waitFor();
  assert.deepEqual((await demo.rpc(STUDENT, 'push_state')).days, [1, 2, 3, 4, 5, 6]);
  assert.equal((await devices()).length, 1);
  assert.equal(await fits(page), true);
  await panel.scrollIntoViewIfNeeded();
  await shot(page, 'nhac-hoc-360');
  await page.setViewportSize({ width: 1366, height: 800 });
  await panel.scrollIntoViewIfNeeded();
  await shot(page, 'nhac-hoc-1366');
  await panel.getByRole('button', { name: 'Tắt nhắc học' }).click();
  await panel.getByText('Đã tắt nhắc học.').waitFor();
  assert.equal((await devices()).length, 0);
  assert.equal((await demo.rpc(STUDENT, 'push_state')).is_on, false);
  await panel.getByRole('button', { name: 'Bật nhắc học' }).click();
  await panel.getByText('Đã hẹn nhắc').waitFor();
  assert.equal((await devices()).length, 1);
  await page.locator('#tai-khoan').getByRole('button', { name: 'Đăng xuất' }).click();
  await page.waitForURL(/index\.html|\/$/);
  assert.equal((await devices()).length, 0);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('hai tài khoản dùng chung máy: người sau không nhận nhắc của người trước', async () => {
  const page = await open(STUDENT, '/hoc-tap.html#nhac-hoc');
  await page.locator('#nhac-hoc').getByRole('button', { name: 'Bật nhắc học' }).click();
  await page.locator('#nhac-hoc').getByText('Đã hẹn nhắc').waitFor();
  const [{ endpoint }] = await devices();
  // Phiên đổi sang tài khoản khác mà không bấm Đăng xuất.
  await page.close();
  const next = await open(NEWCOMER, '/hoc-tap.html#nhac-hoc', { context: page.context() });
  await next.locator('#nhac-hoc').getByRole('button', { name: 'Bật nhắc học' }).waitFor();
  await next.waitForFunction(() => localStorage.getItem('gia-dia-chi') === null);
  await next.locator('#nhac-hoc').getByRole('button', { name: 'Bật nhắc học' }).click();
  await next.locator('#nhac-hoc').getByText('Đã hẹn nhắc').waitFor();
  const mine = (await devices()).filter((item) => item.student_id === NEWCOMER);
  assert.equal(mine.length, 1);
  assert.notEqual(mine[0].endpoint, endpoint);
  await next.context().close();
});

test('iPhone chưa cài, trình duyệt đã chặn: hướng dẫn, không có nút hỏng', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 780 }, userAgent: IPHONE });
  await context.addInitScript(() => { delete window.PushManager; });
  const phone = await open(STUDENT, '/hoc-tap.html#nhac-hoc', { context });
  await phone.locator('#nhac-hoc .install-steps').waitFor();
  assert.equal(await phone.locator('#nhac-hoc').getByRole('button').count(), 0);
  await phone.locator('#nhac-hoc').scrollIntoViewIfNeeded();
  await shot(phone, 'nhac-hoc-iphone');
  await context.close();
  const blocked = await open(STUDENT, '/hoc-tap.html#nhac-hoc', { permission: 'denied' });
  await blocked.getByText('Bạn đã chặn thông báo của website.').waitFor();
  assert.equal(await blocked.locator('#nhac-hoc').getByRole('button').count(), 0);
  await blocked.context().close();
});

test('mở từ thông báo thì thấy đúng nhiệm vụ hôm nay, kể cả khi có bài dở khác', async () => {
  const mission = await demo.rpc(STUDENT, 'mission_today');
  const page = await open(STUDENT, '/hoc-tap.html?tu=nhac#hom-nay');
  await page.locator('.next-step').getByRole('heading', { name: new RegExp(`^${mission.count} câu`) }).waitFor();
  await page.context().close();
});

test('nhắc trước buổi thi thử: bật và bỏ được', async () => {
  await demo.rows('delete from private.mocks');
  await demo.rows("update public.exams set status = 'admin_only', restricted_at = now() where code = 'VL26-02'");
  const id = await demo.rpc(ADMIN, 'admin_save_mock', { p_id: null, p_mock: { subject: 'vat-ly', exam: 'VL26-02', opens_at: new Date(Date.now() + 5 * 3_600_000).toISOString(), minutes: 50 } });
  const page = await open(STUDENT, `/thi-thu.html?buoi=${id}`);
  await page.getByRole('button', { name: 'Nhắc tôi trước 30 phút' }).click();
  await page.getByText('Bạn sẽ nhận thông báo trước giờ thi 30 phút.').waitFor();
  assert.equal((await demo.rows('select * from private.mock_reminders')).length, 1);
  assert.equal((await demo.rpc(STUDENT, 'push_state')).is_on, false);
  await shot(page, 'nhac-thi-thu-360');
  await page.getByRole('button', { name: 'Bỏ nhắc' }).click();
  await page.getByRole('button', { name: 'Nhắc tôi trước 30 phút' }).waitFor();
  assert.equal((await demo.rows('select * from private.mock_reminders')).length, 0);
  await page.context().close();
});
