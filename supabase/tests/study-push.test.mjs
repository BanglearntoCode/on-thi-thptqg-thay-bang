/** Nhắc học: ai được nhắc, lúc nào, không trùng, nội dung thông báo và mã hóa theo RFC 8291. */
import assert from 'node:assert/strict';
import { createECDH, createPublicKey, randomBytes, verify } from 'node:crypto';
import { before, beforeEach, describe, test } from 'node:test';
import { createKeys, createHandler, encrypt, fromBase64Url, toBase64Url } from '../functions/nhac-hoc/handler.js';
import { createDemo, STUDENT, ADMIN, NEWCOMER } from '../../tests/ui/demo-data.mjs';

let demo; let rows; let rpc; let code; let sent; let answer; let handler;
const one = async (sql, args) => (await rows(sql, args))[0];
const denied = (promise, status) => assert.rejects(promise, (error) => error.code === `PT${status}` || error.code === String(status));
const device = (name, host = 'fcm.googleapis.com') => {
  const pair = createECDH('prime256v1'); pair.generateKeys();
  const auth = randomBytes(16);
  return { endpoint: `https://${host}/fcm/send/${name}`, pair, auth, args: { p_endpoint: `https://${host}/fcm/send/${name}`, p_p256dh: toBase64Url(pair.getPublicKey()), p_auth: toBase64Url(auth) } };
};
const add = async (user, item) => { await rpc(user, 'push_register', item.args); return item; };
/** Giờ Việt Nam của hôm nay, tính theo đồng hồ database. */
const at = (time, days = 0) => one("select (((now() at time zone 'Asia/Ho_Chi_Minh')::date + $2::integer) + $1::time) at time zone 'Asia/Ho_Chi_Minh' as t", [time, days]).then((row) => row.t);
const due = async (time, days = 0) => rows('select * from private.push_due($1)', [await at(time, days)]);
const run = (headers = { 'x-ma-nhac': code }) => handler(new Request('https://may-chu.test/nhac-hoc', { method: 'POST', headers }));
/** Đặt giờ nhắc vào nửa giờ vừa qua, để claim dùng now() thật. */
async function dueNow(user = STUDENT) {
  await rpc(user, 'set_push', { p_on: true, p_minute: 1140, p_days: [1, 2, 3, 4, 5, 6, 7] });
  await rows("update private.study_reminders set updated_at = now() - interval '9 days' where student_id = $1", [user]);
  // Giờ chạy kiểm thử có thể nằm ngoài khung 6:00 đến 21:30, nên nới ràng buộc.
  await rows('alter table private.study_reminders drop constraint if exists study_reminders_minute_check');
  await rows("update private.study_reminders set minute = (extract(hour from t) * 60 + extract(minute from t))::integer from (select now() at time zone 'Asia/Ho_Chi_Minh' as t) x where student_id = $1", [user]);
}
/** Giải mã như trình duyệt. */
async function open(body, { pair, auth }) {
  const data = Buffer.from(body); const salt = data.subarray(0, 16); const size = data[20]; const theirs = data.subarray(21, 21 + size);
  const hkdf = async (secret, bytes, info, length) => Buffer.from(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: bytes, info }, await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']), length * 8));
  const secret = await hkdf(pair.computeSecret(theirs), auth, Buffer.concat([Buffer.from('WebPush: info\0'), pair.getPublicKey(), theirs]), 32);
  const key = await crypto.subtle.importKey('raw', await hkdf(secret, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['decrypt']);
  const plain = Buffer.from(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: await hkdf(secret, salt, Buffer.from('Content-Encoding: nonce\0'), 12) }, key, data.subarray(21 + size)));
  assert.equal(plain.at(-1), 2);
  return JSON.parse(plain.subarray(0, -1).toString());
}

before(async () => {
  demo = await createDemo();
  ({ rows, rpc } = demo);
  code = (await one('select code from private.push_secrets')).code;
  handler = createHandler({ query: (sql, args) => rows(sql, args), send: async (url, options) => { sent.push({ url, ...options }); return new Response(null, { status: answer(url) }); } });
});
beforeEach(async () => {
  sent = []; answer = () => 201;
  for (const table of ['push_log', 'push_device_secrets', 'study_reminders', 'mocks', 'missions', 'study_days', 'study_sessions']) await rows(`delete from private.${table}`);
});

describe('đăng ký', () => {
  test('mặc định 19:00 mọi ngày và đang tắt; chọn giờ, ngày; giờ lạ bị từ chối', async () => {
    const start = await rpc(STUDENT, 'push_state');
    assert.deepEqual([start.is_on, start.minute, start.days, start.devices], [false, 1140, [1, 2, 3, 4, 5, 6, 7], 0]);
    const saved = await rpc(STUDENT, 'set_push', { p_on: true, p_minute: 1290, p_days: [7, 2, 2] });
    assert.deepEqual([saved.is_on, saved.minute, saved.days], [true, 1290, [2, 7]]);
    for (const [minute, days] of [[1140, []], [1320, [1]], [330, [1]], [1145, [1]]]) await denied(rpc(STUDENT, 'set_push', { p_on: true, p_minute: minute, p_days: days }), 400);
    await denied(rpc(null, 'push_state'), 401);
  });

  test('chỉ nhận địa chỉ của dịch vụ thông báo; máy đổi người dùng thì chuyển hẳn sang người mới; tối đa 5 máy', async () => {
    for (const host of ['evil.example', '127.0.0.1', 'fcm.googleapis.com.evil.example', 'fcm.googleapis.com@evil.example']) await denied(rpc(STUDENT, 'push_register', device('a', host).args), 400);
    for (const host of ['web.push.apple.com', 'updates.push.services.mozilla.com', 'wns2-hk2p.notify.windows.com']) await add(STUDENT, device('b', host));
    const shared = await add(STUDENT, device('chung'));
    await add(NEWCOMER, shared);
    assert.equal((await one('select student_id from private.push_device_secrets where endpoint = $1', [shared.endpoint])).student_id, NEWCOMER);
    await rpc(STUDENT, 'push_forget', { p_endpoint: shared.endpoint });
    assert.equal((await rpc(NEWCOMER, 'push_state')).devices, 1);
    for (let n = 0; n < 7; n += 1) await add(STUDENT, device(`m${n}`));
    assert.equal((await rpc(STUDENT, 'push_state')).devices, 5);
  });
});

describe('ai được nhắc', () => {
  const ready = async (days = [1, 2, 3, 4, 5, 6, 7]) => { await add(STUDENT, device('x')); await rpc(STUDENT, 'set_push', { p_on: true, p_minute: 1140, p_days: days }); await rows("update private.study_reminders set updated_at = now() - interval '9 days'"); await rows("update private.push_device_secrets set seen_at = now() - interval '60 days'"); };

  test('đúng khung giờ đã chọn, đúng ngày, có máy nhận', async () => {
    await ready();
    assert.equal((await due('18:59')).length, 0);
    assert.equal((await due('19:00')).length, 1);
    assert.equal((await due('19:59')).length, 1);
    assert.equal((await due('20:00')).length, 0);
    const today = (await one("select extract(isodow from now() at time zone 'Asia/Ho_Chi_Minh')::integer as d")).d;
    await rows('update private.study_reminders set days = array[$1]::smallint[]', [(today % 7) + 1]);
    assert.equal((await due('19:00')).length, 0);
    assert.equal((await due('19:00', 1)).length, 1);
    await rows('delete from private.push_device_secrets');
    assert.equal((await due('19:00', 1)).length, 0);
  });

  test('vừa đổi sang giờ đã qua thì không nhắc ngay', async () => {
    await ready();
    await rows('update private.study_reminders set updated_at = $1', [await at('19:10')]);
    assert.equal((await due('19:20')).length, 0);
    assert.equal((await due('19:20', 1)).length, 1);
  });

  test('học đủ phút hoặc xong nhiệm vụ thì không nhắc', async () => {
    await ready();
    const minutes = (await one('select minutes_per_day from private.study_choices where student_id = $1', [STUDENT]))?.minutes_per_day ?? 60;
    await rows('insert into private.study_days (user_id, day, seconds) values ($1, private.today(), $2)', [STUDENT, minutes * 60 - 1]);
    assert.equal((await due('19:00')).length, 1);
    await rows('update private.study_days set seconds = $1', [minutes * 60]);
    assert.equal((await due('19:00')).length, 0);
    await rows('delete from private.study_days');
    const attempt = await rpc(STUDENT, 'start_mission', { p_client_id: crypto.randomUUID() }).catch(async () => { await rpc(STUDENT, 'mission_today'); return rpc(STUDENT, 'start_mission', { p_client_id: crypto.randomUUID() }); });
    assert.equal((await due('19:00')).length, 1);
    await rpc(STUDENT, attempt.engine === 'reading' ? 'thpt_submit' : 'submit_attempt', attempt.engine === 'reading' ? { p_attempt_id: attempt.id } : { p_attempt: attempt.id });
    assert.equal((await due('19:00')).length, 0);
  });

  test('bỏ qua 7 lần liên tiếp thì mỗi tuần một lần; học lại hoặc mở web thì nhắc như cũ', async () => {
    await ready();
    await rows("insert into private.push_log (student_id, kind, about, status, created_at) select $1, 'daily', (private.today() - n)::text, 'sent', now() - make_interval(days => n) from generate_series(1, 6) n", [STUDENT]);
    assert.equal((await due('19:00')).length, 1);
    await rows("insert into private.push_log (student_id, kind, about, status, created_at) values ($1, 'daily', (private.today() - 7)::text, 'sent', now() - interval '7 days')", [STUDENT]);
    assert.equal((await due('19:00')).length, 0);
    assert.equal((await due('19:00', 5)).length, 0);
    assert.equal((await due('19:00', 6)).length, 1);
    await rows("insert into private.study_sessions (user_id, started_at, last_at) values ($1, now() - interval '3 hours', now() - interval '2 hours')", [STUDENT]);
    assert.equal((await due('19:00')).length, 1);
  });

  test('buổi thi thử: trước 30 phút, chỉ em đã bấm nhắc, hủy thì thôi, không phụ thuộc nhắc hằng ngày', async () => {
    await rows("update public.exams set status = 'admin_only', restricted_at = now() where code = 'VL26-02'");
    const mock = await rpc(ADMIN, 'admin_save_mock', { p_id: null, p_mock: { subject: 'vat-ly', exam: 'VL26-02', opens_at: new Date(Date.now() + 3 * 3_600_000).toISOString(), minutes: 50 } });
    await add(STUDENT, device('x')); await add(NEWCOMER, device('y'));
    await rpc(STUDENT, 'remind_mock', { p_id: mock, p_on: true });
    const near = (minutes) => rows('select d.* from private.mocks m cross join lateral private.push_due(m.opens_at - make_interval(mins => $1)) d', [minutes]);
    assert.deepEqual([(await near(31)).length, (await near(30)).length, (await near(1)).length, (await near(0)).length], [0, 1, 1, 0]);
    assert.equal((await near(10))[0].student_id, STUDENT);
    await rows("update private.mocks set opens_at = now() + interval '20 minutes'");
    assert.deepEqual(await (await run()).json(), { sent: 1, skipped: 0, failed: 0 });
    await rpc(ADMIN, 'admin_cancel_mock', { p_id: mock });
    await rows('delete from private.push_log');
    assert.equal((await near(10)).length, 0);
  });
});

describe('gửi', () => {
  test('hai lần chạy cùng lúc: mỗi em đúng một thông báo, chỉ trên máy dùng gần nhất', async () => {
    const old = await add(STUDENT, device('cu')); await rows("update private.push_device_secrets set seen_at = now() - interval '2 days' where endpoint = $1", [old.endpoint]);
    const recent = await add(STUDENT, device('moi')); await add(NEWCOMER, device('khac'));
    await dueNow(); await dueNow(NEWCOMER);
    await Promise.all([run(), run(), run()]);
    await run();
    assert.equal(sent.length, 2);
    assert.equal(sent.filter((item) => item.url === recent.endpoint).length, 1);
    assert.equal((await one("select count(*)::integer as n from private.push_log where status = 'sent'")).n, 2);
  });

  test('nội dung khớp nhiệm vụ em sẽ thấy, không có tên hay điểm, không tạo nhiệm vụ trước; chữ ký đúng khóa', async () => {
    const phone = await add(STUDENT, device('may'));
    await dueNow();
    await run();
    const message = await open(sent[0].body, phone);
    assert.equal((await one('select count(*)::integer as n from private.missions')).n, 0);
    const mission = await rpc(STUDENT, 'mission_today');
    const { name } = await one('select name from public.subjects where code = $1', [mission.subject]);
    assert.equal(message.body, `Hôm nay có ${mission.count} câu ${name}, khoảng ${mission.count} phút.`);
    assert.equal(message.url, 'hoc-tap.html?tu=nhac#hom-nay');
    assert.equal('devices' in message, false);
    assert.doesNotMatch(JSON.stringify(message), /Minh Anh|điểm|chuỗi/);
    const [, token, key] = /^vapid t=(.+), k=(.+)$/.exec(sent[0].headers.authorization);
    assert.equal(key, (await rpc(STUDENT, 'push_state')).key);
    const [head, body, signature] = token.split('.');
    const raw = fromBase64Url(key);
    const publicKey = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: toBase64Url(raw.slice(1, 33)), y: toBase64Url(raw.slice(33)) } });
    assert.ok(verify('sha256', Buffer.from(`${head}.${body}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, fromBase64Url(signature)));
    assert.equal(JSON.parse(Buffer.from(fromBase64Url(body))).aud, 'https://fcm.googleapis.com');
  });

  test('địa chỉ hỏng thì xóa và thử máy kế tiếp; dịch vụ lỗi thì không gửi lại dồn dập', async () => {
    const other = await add(STUDENT, device('con-dung')); await rows("update private.push_device_secrets set seen_at = now() - interval '1 day'");
    const broken = await add(STUDENT, device('da-hong"{},'));
    await dueNow();
    answer = (url) => (url === broken.endpoint ? 410 : 201);
    assert.deepEqual(await (await run()).json(), { sent: 1, skipped: 0, failed: 0 });
    assert.deepEqual((await rows('select endpoint from private.push_device_secrets')).map((row) => row.endpoint), [other.endpoint]);
    await rows('delete from private.push_log'); sent = []; answer = () => 500;
    assert.deepEqual(await (await run()).json(), { sent: 0, skipped: 0, failed: 1 });
    await run();
    assert.equal(sent.length, 1);
    assert.equal((await rpc(STUDENT, 'push_state')).devices, 1);
  });

  test('sai mã hoặc đã tắt thì không làm gì; khóa sinh một lần; lịch chỉ gọi khi có việc', async () => {
    assert.equal((await run({ 'x-ma-nhac': 'sai' })).status, 401);
    assert.equal((await run({})).status, 401);
    const { public_key: first } = await one('select public_key from private.push_secrets');
    await run();
    assert.equal((await one('select public_key from private.push_secrets')).public_key, first);
    assert.equal((await one('select private.push_tick() as t')).t, false);
    await add(STUDENT, device('z')); await dueNow();
    await rows('update private.push_secrets set is_on = false');
    assert.equal((await run()).status, 401);
    assert.equal((await one('select private.push_tick() as t')).t, false);
    await rows('update private.push_secrets set is_on = true');
    assert.equal(sent.length, 0);
    assert.deepEqual((await rows("select table_name from private.backup_tables() where table_name ~ 'push|reminder'")).map((row) => row.table_name).toSorted(), ['private.mock_reminders', 'private.push_log', 'private.study_reminders']);
  });

  test('mã hóa đúng ví dụ của RFC 8291', async () => {
    const own = { x: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8', d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' };
    const raw = fromBase64Url(own.x); const jwk = { kty: 'EC', crv: 'P-256', x: toBase64Url(raw.slice(1, 33)), y: toBase64Url(raw.slice(33)), ext: true };
    const curve = { name: 'ECDH', namedCurve: 'P-256' };
    const pair = { publicKey: await crypto.subtle.importKey('jwk', jwk, curve, true, []), privateKey: await crypto.subtle.importKey('jwk', { ...jwk, d: own.d }, curve, true, ['deriveBits']) };
    const body = await encrypt('When I grow up, I want to be a watermelon', { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' }, { salt: fromBase64Url('DGv6ra1nlYgDCS1FRnbzlw'), pair });
    assert.equal(toBase64Url(body), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
    assert.equal(fromBase64Url((await createKeys()).public_key).length, 65);
  });
});
