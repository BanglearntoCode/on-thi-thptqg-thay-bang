/** Tin tuyển sinh: khách chỉ thấy tin đã đăng, quản trị soạn, đăng, ghim; dữ liệu xấu bị chặn ở máy chủ. */
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { writePhysicsPackage } from '../../tests/fixtures/physics-package.mjs';
import { ADMIN, createBankBackend, STUDENT } from '../../tests/ui/bank-backend.mjs';
import { createReadingBackend } from '../../tests/ui/reading-backend.mjs';
import { readPhysicsPackage } from '../../tools/import-physics.mjs';

let rows; let db; let rpc;
const day = (offset) => new Date(Date.now() + 7 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10);
const news = (title, change = {}) => ({ title, summary: 'Bản tóm tắt giả đủ dài để lưu được. Câu thứ hai.', impact: 'Bạn chưa cần làm gì.', kind: 'rules', certainty: 'draft', source_name: 'Nguồn giả', source_url: 'https://example.com/tin', published_on: day(-3), checked_on: day(-1), show_until: null, replaced_by: null, ...change });
const denied = (promise, code, message) => assert.rejects(promise, (error) => error.code === `PT${code}` && (!message || message.test(error.message)));
const guest = (args = {}) => db.transaction(async (tx) => {
  await tx.query("select set_config('request.jwt.claims', '', true)");
  await tx.exec('set local role anon');
  return (await tx.query('select public.news_list($1, $2, $3) as value', [args.kind ?? null, args.old ?? false, args.offset ?? 0])).rows[0].value;
});
const save = (id, value) => rpc(ADMIN, 'admin_save_news', { p_id: id, p_news: value });
const set = (id, change) => rpc(ADMIN, 'admin_set_news', { p_id: id, p_change: change });
const titles = (page) => page.items.map((item) => item.title);

before(async () => {
  ({ db } = await createReadingBackend([]));
  const { packageDir, reviewDir } = writePhysicsPackage();
  ({ rows, rpc } = await createBankBackend({ db, content: readPhysicsPackage(packageDir, reviewDir) }));
});

test('tin nháp không lộ; khách không đọc bảng, học sinh không gọi được hàm quản trị', async () => {
  const id = await save(null, news('Tin nháp số một'));
  assert.deepEqual(await guest(), { total: 0, has_old: false, items: [] });
  for (const role of ['anon', 'authenticated']) await assert.rejects(db.transaction(async (tx) => { await tx.exec(`set local role ${role}`); await tx.query('select * from private.news'); }), /permission denied/);
  await denied(rpc(STUDENT, 'admin_news', {}), 403);
  await denied(rpc(STUDENT, 'admin_save_news', { p_id: id, p_news: news('Đổi trộm tin') }), 403);
  await denied(rpc(STUDENT, 'admin_set_news', { p_id: id, p_change: { status: 'published' } }), 403);
  await set(id, { status: 'published' });
  const page = await guest();
  assert.deepEqual(titles(page), ['Tin nháp số một']);
  assert.deepEqual(Object.keys(page.items[0]).sort(), ['certainty', 'checked_on', 'id', 'impact', 'kind', 'pinned', 'published_on', 'replaced_by', 'show_until', 'source_name', 'source_url', 'summary', 'title']);
  await set(id, { status: 'withdrawn' });
  assert.equal((await guest()).total, 0);
});

test('máy chủ từ chối liên kết không phải https, thẻ trong liên kết, ngày tương lai, ô trống, trường lạ không đổi trạng thái', async () => {
  for (const url of ['javascript:alert(1)', 'http://example.com', 'https://a b.com', 'https://example.com/"><script>', 'https://', '']) await denied(save(null, news('Tin liên kết xấu', { source_url: url })), 400);
  await denied(save(null, news('Tin ngày mai', { published_on: day(1) })), 400, /tương lai/);
  for (const change of [{ title: ' ' }, { summary: 'ngắn' }, { kind: 'khac' }, { certainty: null }, { published_on: 'hôm qua' }, { checked_on: null }]) await denied(save(null, news('Tin thiếu ô', change)), 400);
  const id = await save(null, news('Tin có <b>thẻ</b>', { status: 'published', pinned: true }));
  assert.deepEqual((await rows('select status, pinned, title from private.news where id = $1', [id]))[0], { status: 'draft', pinned: false, title: 'Tin có <b>thẻ</b>' });
  await denied(save('00000000-0000-0000-0000-000000000009', news('Không có tin này')), 404);
  await denied(set(id, { status: 'xoa' }), 400);
  await denied(set(id, { status: null }), 400);
});

test('ghim tối đa 2 tin, tin ghim lên đầu; gỡ tin thì bỏ ghim', async () => {
  const ids = [];
  for (const n of [1, 2, 3]) { const id = await save(null, news(`Tin ghim ${n}`, { published_on: day(-20 - n) })); ids.push(id); }
  await denied(set(ids[0], { pinned: true }), 409, /đã đăng/);
  for (const id of ids) await set(id, { status: 'published' });
  await set(ids[2], { pinned: true });
  await set(ids[1], { pinned: true });
  await denied(set(ids[0], { pinned: true }), 409, /2 tin/);
  assert.deepEqual(titles(await guest()), ['Tin ghim 2', 'Tin ghim 3', 'Tin ghim 1']);
  await set(ids[1], { status: 'withdrawn' });
  await set(ids[0], { pinned: true });
  await set(ids[0], { checked: true });
  const desk = await rpc(ADMIN, 'admin_news', {});
  assert.equal(desk.today, day(0));
  assert.ok(desk.last_posted);
  assert.equal(desk.items.find((item) => item.id === ids[0]).checked_on, day(0));
  assert.equal(desk.items.find((item) => item.id === ids[1]).pinned, false);
  await rows('delete from private.news');
});

test('quá hạn hoặc có tin thay thế thì vào Tin cũ; tin thay thế còn nháp thì chưa', async () => {
  const last = await save(null, news('Tin hết hạn hôm nay', { show_until: day(0) }));
  const past = await save(null, news('Tin đã quá hạn', { show_until: day(-1), kind: 'schedule' }));
  const fresh = await save(null, news('Quy chế chính thức', { certainty: 'official' }));
  const draft = await save(null, news('Dự thảo quy chế', { replaced_by: fresh }));
  for (const id of [last, past, draft]) await set(id, { status: 'published' });
  assert.deepEqual(titles(await guest()).sort(), ['Dự thảo quy chế', 'Tin hết hạn hôm nay']);
  await set(fresh, { status: 'published' });
  assert.deepEqual(titles(await guest()).sort(), ['Quy chế chính thức', 'Tin hết hạn hôm nay']);
  const old = await guest({ old: true });
  assert.deepEqual(titles(old).sort(), ['Dự thảo quy chế', 'Tin đã quá hạn']);
  assert.equal(old.items.find((item) => item.title === 'Dự thảo quy chế').replaced_by.title, 'Quy chế chính thức');
  assert.deepEqual(titles(await guest({ old: true, kind: 'schedule' })), ['Tin đã quá hạn']);
  await denied(save(fresh, news('Quy chế chính thức', { replaced_by: draft })), 400, /vòng/);
  await rows('delete from private.news');
});

test('mỗi lần 10 tin, lật trang không sót không lặp', async () => {
  for (let n = 1; n <= 23; n += 1) await set(await save(null, news(`Tin số ${n}`, { kind: n % 2 ? 'rules' : 'format' })), { status: 'published' });
  const pages = [await guest(), await guest({ offset: 10 }), await guest({ offset: 20 }), await guest({ offset: 30 })];
  assert.deepEqual(pages.map((page) => page.items.length), [10, 10, 3, 0]);
  assert.equal(new Set(pages.flatMap(titles)).size, 23);
  assert.equal((await guest({ kind: 'format' })).total, 11);
});
