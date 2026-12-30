/** Sao lưu lên Google Drive: chạy nguyên mã Apps Script và Edge Function trên database giả, rồi khôi phục vào database trống. */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { createKeyFile } from '../../public/assets/js/services/backup-service.js';
import { createGoogle } from '../../tests/fixtures/apps-script.mjs';
import { ADMIN, createDemo, STUDENT, TEACHER } from '../../tests/ui/demo-data.mjs';
import { chooseRun, COLUMNS, countSql, inspect, loadStatements, ORPHANS, readImages, readKey } from '../../tools/restore-drive.mjs';
import { createHandler } from '../functions/sao-luu/handler.js';
import { createDatabase } from './database.mjs';

const CODE = 'ma-truy-cap-de-thu';
const hash = (text) => createHash('sha256').update(text).digest('hex');
const folder = mkdtempSync(path.join(tmpdir(), 'sao-luu-drive-'));
let demo; let rows; let rpc; let key; let handler; let google; let day = 0;
const image = (name) => Buffer.from(`ảnh ${name} `.repeat(400));
const now = () => Date.now() + day * 86_400_000;
const denied = (promise, code) => assert.rejects(promise, (error) => error.code === `PT${code}`);
const call = (body, headers = { 'x-ma-truy-cap': CODE }) => handler(new Request('https://x.test/', { method: 'POST', body: JSON.stringify(body), headers }));
const one = async (sql, args) => Object.values((await rows(sql, args))[0])[0];
/** Đẩy các bản đã có về quá khứ thay vì đổi đồng hồ database. */
const nextDay = async () => { day += 1; await rows("update private.backup_runs set taken_at = taken_at - interval '1 day', finished_at = finished_at - interval '1 day'"); };

/** Ghi mọi tệp còn trong Drive giả ra đĩa, như khi thầy tải thư mục về. */
function saveDrive(target) {
  rmSync(target, { recursive: true, force: true });
  for (const file of google.files.values()) {
    if (!file.bytes || file.trashed) continue;
    const place = path.join(target, file.parents[0]);
    mkdirSync(place, { recursive: true });
    writeFileSync(path.join(place, file.name), file.bytes);
  }
}

before(async () => {
  demo = await createDemo();
  ({ rows, rpc } = demo);
  await rows("alter table storage.objects add column if not exists created_at timestamptz");
  for (const { id, bucket_id: bucket, name } of await rows('select id, bucket_id, name from storage.objects')) {
    await rows('update storage.objects set metadata = $2 where id = $1', [id, JSON.stringify({ size: image(`${bucket}/${name}`).length, eTag: hash(name).slice(0, 12), mimetype: 'image/webp', cacheControl: 'max-age=3600' })]);
  }
  await rows("alter table auth.users add column if not exists encrypted_password varchar, add column if not exists recovery_token varchar");
  await rows("update auth.users set encrypted_password = 'bam-mat-khau', recovery_token = 'ma-khoi-phuc'");
  // Một bài đang làm dở và một bài đã chấm ở mỗi kho câu.
  const [{ code }] = await rows("select code from public.exams where status = 'published' and code is not null and mode = 'fixed' order by code limit 1");
  await rows("insert into public.access_rules (student_id, subject_id) select $1, id from public.subjects", [STUDENT]);
  for (const isDone of [true, false]) {
    const bank = await rpc(STUDENT, 'start_attempt', { p_exam: code, p_client_id: randomUUID() });
    if (isDone) await rpc(STUDENT, 'submit_attempt', { p_attempt: bank.id ?? bank });
  }
  const [{ id: exam }] = await rows("select e.id from private.thpt_exams e where e.id like 'GIAT-0%' order by 1 limit 1");
  await rpc(STUDENT, 'thpt_start_exam', { p_exam_id: exam, p_client_id: randomUUID() });
  key = await createKeyFile();
  writeFileSync(path.join(folder, 'khoa.json'), key.text);
  handler = createHandler({ query: rows, readImage: async (bucket, name) => image(`${bucket}/${name}`) });
  google = createGoogle({ handler, code: CODE, now });
});
after(() => rmSync(folder, { recursive: true, force: true }));

describe('quyền', () => {
  test('chỉ quản trị đã xác thực hai lớp tạo được khóa và xem được tình trạng', async () => {
    for (const who of [STUDENT, TEACHER]) {
      await denied(rpc(who, 'admin_backup_state'), 403);
      await denied(rpc(who, 'admin_backup_key', { p_code_hash: hash('x'), p_public_key: key.publicKey }), 403);
    }
    await denied(rpc(ADMIN, 'admin_backup_key', { p_code_hash: hash('x') }), 409);
    await denied(rpc(ADMIN, 'admin_backup_key', { p_code_hash: 'x', p_public_key: key.publicKey }), 400);
    assert.equal((await rpc(ADMIN, 'admin_backup_state')).key, null);
    assert.equal((await call({ viec: 'bat-dau' })).status, 401);
    await rpc(ADMIN, 'admin_backup_key', { p_code_hash: hash(CODE), p_public_key: key.publicKey });
    assert.equal((await rpc(ADMIN, 'admin_backup_state')).key.mark, key.mark);
    assert.equal(await one("select count(*)::int from public.audit_logs where action = 'backup_key'"), 1);
  });

  test('các hàm và bảng sao lưu không mở cho khách, học sinh, giáo viên', async () => {
    const open = await rows("select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where p.proname ~ 'backup' and (has_function_privilege('anon', p.oid, 'execute') or n.nspname = 'private' and has_function_privilege('authenticated', p.oid, 'execute'))");
    assert.deepEqual(open, []);
  });

  test('sai mã không lấy được gì, sai nhiều lần thì mạng đó bị chặn, mạng khác vẫn dùng được', async () => {
    const from = (address, code) => call({ viec: 'bat-dau' }, { 'x-ma-truy-cap': code, 'x-forwarded-for': address });
    for (let n = 0; n < 10; n += 1) assert.equal((await from('198.51.100.1', `sai ${n}`)).status, 401);
    assert.equal((await from('198.51.100.1', CODE)).status, 429);
    assert.equal((await handler(new Request('https://x.test/', { method: 'GET' }))).status, 405);
    assert.equal(await one('select count(*)::int from private.backup_runs'), 0);
    assert.equal(JSON.stringify(await rows('select * from private.backup_misses')).includes('198.51'), false);
  });
});

describe('sao lưu', () => {
  test('lần đầu chép trọn, đặt lịch 2 giờ sáng, mọi tệp đều đã mã hóa', async () => {
    await google.run('caiDat');
    assert.deepEqual(google.mails, []);
    assert.deepEqual(google.triggers.map((item) => [item.name, item.atHour, item.inTimezone]), [['saoLuu', 2, 'Asia/Ho_Chi_Minh']]);
    const [backup] = google.backups();
    assert.equal(backup.appProperties.loai, 'full');
    assert.equal(backup.appProperties.xong, '1');
    const state = await rpc(ADMIN, 'admin_backup_state');
    assert.equal(state.runs[0].status, 'done');
    assert.ok(state.runs[0].bytes > 0 && state.last_done);
    assert.equal(state.media.saved, state.media.total);
    assert.ok(state.media.total > 0);
    assert.equal(await one('select count(*)::int from private.backup_chunks'), 0);
    for (const file of google.files.values()) {
      if (!file.bytes) continue;
      const text = file.bytes.toString('utf8');
      for (const secret of ['Minh Anh', '@example.com', 'bam-mat-khau', CODE, 'GIAT-03']) assert.equal(text.includes(secret), false, `${file.name} lộ ${secret}`);
    }
    assert.equal(google.calls.some((item) => item.url.includes(CODE)), false);
  });

  test('đêm sau chỉ chép phần học sinh; học liệu đổi thì chép trọn lại', async () => {
    await nextDay();
    await google.run('saoLuu');
    const last = () => google.backups().at(-1).appProperties;
    assert.equal(last().loai, 'day');
    await nextDay();
    await rows("update private.thpt_answers set review_note = 'xem lại' where question_id = (select min(question_id) from private.thpt_answers)");
    await google.run('saoLuu');
    assert.equal(last().loai, 'full');
    await nextDay();
    await google.run('saoLuu');
    assert.equal(last().loai, 'day');
  });

  test('khôi phục vào database trống: số dòng khớp, bài đã chấm và bài làm dở mở ra y hệt', async () => {
    saveDrive(path.join(folder, 'tai-ve'));
    const opened = await readKey(path.join(folder, 'khoa.json'));
    const plan = chooseRun(path.join(folder, 'tai-ve'), opened.mark);
    assert.equal(plan.chosen.index.kind, 'day');
    const { missing, media } = await inspect(plan, opened);
    assert.equal(missing.length, 0);
    for await (const item of readImages(plan, opened)) assert.deepEqual(item.bytes, image(`${item.bucket}/${item.name}`));

    const target = await createDatabase();
    await target.db.exec('alter table auth.users add column email text, add column email_confirmed_at timestamptz, add column encrypted_password varchar, add column recovery_token varchar');
    assert.equal((await target.rows('select private.backup_schema_mark() as mark'))[0].mark, plan.chosen.index.schema);
    const columns = Object.values((await target.rows(COLUMNS))[0])[0];
    const restored = [];
    await target.db.transaction(async (tx) => { for await (const sql of loadStatements(plan, opened, columns, restored)) await tx.exec(sql); });
    assert.equal(restored.length, media.length);
    const tables = Object.keys(plan.counts).filter((table) => table !== 'storage.objects');
    const counts = async (db) => Object.values((await db(countSql(tables)))[0])[0];
    assert.ok(tables.length > 30);
    const found = await counts(target.rows);
    for (const table of tables) assert.equal(found[table], Number(plan.counts[table]), table);
    assert.deepEqual((await target.db.exec(ORPHANS)).at(-1).rows[0].mo_coi, []);
    assert.deepEqual(await target.rows('select distinct encrypted_password, recovery_token from auth.users'), [{ encrypted_password: '', recovery_token: '' }]);
    // Từng bảng giống hệt bản gốc, trừ nhật ký và bảng tài khoản.
    for (const table of tables.filter((name) => !/^auth\./.test(name))) {
      const sql = `select md5(coalesce(string_agg(t::text, '|' order by t::text), '')) as m from ${table} t`;
      assert.equal((await target.rows(sql))[0].m, (await rows(sql))[0].m, table);
    }
    const ask = (user, sql, args) => (db) => db.transaction(async (tx) => { await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: user, aal: 'aal1' })]); await tx.exec('set local role authenticated'); return (await tx.query(sql, args)).rows; });
    const seen = { true: 0, false: 0 };
    const works = await rows("select id, user_id, submitted_at is not null as done, 'thpt_get_attempt(p_attempt_id' as name from private.thpt_attempts union all select id, student_id, status <> 'in_progress', case status when 'in_progress' then 'attempt_content(p_attempt' else 'attempt_result(p_attempt' end from public.attempts");
    for (const { id, user_id: user, done, name } of works) {
      const read = ask(user, `select public.${name} => $1) - 'server_now' - 'server_time' - 'remaining_seconds' as value`, [id]);
      assert.deepEqual(await read(target.db), await read(demo.db)); seen[done] += 1;
    }
    assert.ok(seen.true > 1 && seen.false > 1, JSON.stringify(seen));
    // Dữ liệu mới thêm vào bản khôi phục không đụng số đã có.
    await target.rows("insert into public.audit_logs (action, target_type, target_id) values ('thu', 'thu', 'thu')");
    await target.db.close();
  });

  test('sai khóa mở, tệp bị sửa, thiếu tệp đều bị từ chối', async () => {
    const other = await createKeyFile();
    writeFileSync(path.join(folder, 'khoa-khac.json'), other.text);
    assert.throws(() => chooseRun(path.join(folder, 'tai-ve'), other.mark), /không đi cùng/);
    const opened = { ...(await readKey(path.join(folder, 'khoa-khac.json'))), mark: key.mark };
    await assert.rejects(inspect(chooseRun(path.join(folder, 'tai-ve'), key.mark), opened), /sai khóa hoặc tệp hỏng/);
    const plan = chooseRun(path.join(folder, 'tai-ve'), key.mark);
    writeFileSync(path.join(plan.base.folder, 'phan-000.bin'), 'hỏng');
    await assert.rejects(inspect(plan, await readKey(path.join(folder, 'khoa.json'))), /sai mã băm/);
    rmSync(path.join(plan.chosen.folder, 'phan-000.bin'));
    await assert.rejects(inspect(plan, await readKey(path.join(folder, 'khoa.json'))), /Thiếu phần/);
  });
});

describe('khi có lỗi', () => {
  test('phần ghi vào Drive bị hỏng: không báo thành công, không dọn bản cũ, thử lại 3 lần rồi gửi email', async () => {
    await nextDay();
    const before = google.backups().length;
    google.corrupt = (name) => name === 'phan-000.bin';
    await assert.rejects(google.run('saoLuu'), /sai nội dung/);
    assert.equal(google.mails.length, 0);
    await assert.rejects(google.run('tiepTuc')); await assert.rejects(google.run('tiepTuc'));
    assert.equal(google.mails.length, 1);
    assert.equal(google.mails[0][0], 'thay@example.com');
    const state = await rpc(ADMIN, 'admin_backup_state');
    assert.equal(state.runs[0].status, 'running');
    assert.match(state.runs[0].message, /sai nội dung/);
    assert.equal(google.backups().filter((item) => item.appProperties.xong === '1').length, before);
    google.corrupt = null;
    await google.run('saoLuu');
    assert.equal((await rpc(ADMIN, 'admin_backup_state')).runs[0].status, 'done');
    assert.deepEqual(google.triggers.map((item) => item.name), ['saoLuu']);
  });

  test('website lỗi giữa chừng rồi hết thời gian: lần sau làm tiếp đúng bản đó, dữ liệu vẫn cùng một thời điểm', async () => {
    await nextDay();
    const [run] = [await call({ viec: 'bat-dau' }).then((response) => response.json())];
    await rows("update public.profiles set full_name = 'Tên đổi sau khi chụp' where user_id = $1", [STUDENT]);
    google.intercept = ({ viec }) => (viec === 'phan' ? new Response('', { status: 503 }) : null);
    await assert.rejects(google.run('saoLuu'), /không trả lời/);
    google.intercept = null;
    await google.run('tiepTuc');
    assert.equal(google.backups().at(-1).appProperties.ban, String(run.run));
    saveDrive(path.join(folder, 'tai-ve-2'));
    const plan = chooseRun(path.join(folder, 'tai-ve-2'), key.mark);
    let text = '';
    for await (const sql of loadStatements(plan, await readKey(path.join(folder, 'khoa.json')), Object.values((await rows(COLUMNS))[0])[0])) text += sql;
    assert.equal(text.includes('Minh Anh'), true);
    assert.equal(text.includes('Tên đổi sau khi chụp'), false);
  });

  test('mã băm gửi về không khớp thì máy chủ không ghi là xong', async () => {
    await nextDay();
    const { run, parts } = await (await call({ viec: 'bat-dau' })).json();
    assert.equal((await call({ viec: 'muc-luc', ban: run })).status, 409);
    for (const part of parts) assert.equal((await call({ viec: 'phan', ban: run, phan: part })).status, 200);
    assert.equal((await call({ viec: 'xong', ban: run, phan: { 0: 'sai' } })).status, 409);
    assert.equal(await one('select status from private.backup_runs order by id desc limit 1'), 'running');
    for (const body of [{ viec: 'phan', ban: run, phan: 999 }, { viec: 'phan', ban: 1, phan: 0 }]) assert.equal((await call(body)).status, 404);
    for (const body of [{ viec: 'constructor' }, { viec: 'phan', ban: "1'; drop", phan: 0 }, { viec: 'mat-goi', goi: 'x' }]) assert.equal((await call(body)).status, 400);
    await google.run('saoLuu');
  });

  test('gói ảnh hoặc bản trọn bị xóa khỏi Drive thì được chép lại', async () => {
    await nextDay();
    const pack = [...google.files.values()].find((file) => file.name === 'goi-000001.bin' && !file.trashed);
    pack.trashed = true;
    for (const item of google.backups().filter((file) => file.appProperties.loai === 'full')) item.trashed = true;
    await google.run('saoLuu');
    assert.equal(google.backups().at(-1).appProperties.loai, 'full');
    const { media } = await rpc(ADMIN, 'admin_backup_state');
    assert.equal(media.saved, media.total);
    saveDrive(path.join(folder, 'tai-ve-3'));
    assert.equal((await inspect(chooseRun(path.join(folder, 'tai-ve-3'), key.mark), await readKey(path.join(folder, 'khoa.json')))).missing.length, 0);
  });

  test('đổi mã thì mã cũ hết hiệu lực và không thử lại vô ích; đổi khóa thì chép lại ảnh từ đầu', async () => {
    await nextDay();
    await rpc(ADMIN, 'admin_backup_key', { p_code_hash: hash('ma-moi') });
    const mails = google.mails.length;
    google.address = '203.0.113.77';
    await assert.rejects(google.run('saoLuu'), /Mã truy cập không đúng/);
    assert.equal(google.mails.length, mails + 1);
    assert.deepEqual(google.triggers.map((item) => item.name), ['saoLuu']);
    google.properties.set('MA_TRUY_CAP', 'ma-moi');
    await google.run('saoLuu');
    const next = await createKeyFile();
    await rpc(ADMIN, 'admin_backup_key', { p_code_hash: hash('ma-moi'), p_public_key: next.publicKey });
    const state = await rpc(ADMIN, 'admin_backup_state');
    assert.equal(state.media.saved, 0);
    assert.equal(state.last_done, null);
  });
});

describe('dọn bản cũ', () => {
  test('giữ 7 ngày, 4 tuần, 6 tháng và bản trọn đi cùng', () => {
    const start = Date.UTC(2027, 0, 3, 19); // Chủ nhật 02:00 giờ Việt Nam ngày thứ Hai
    let full = 0;
    const list = Array.from({ length: 220 }, (_, n) => { if (n % 7 === 0) full = n + 1; return { ban: n + 1, tron: n % 7 === 0, di: n % 7 === 0 ? null : full, luc: start + n * 86_400_000, xong: true }; });
    const kept = google.keep([...list, { ban: 999, tron: true, di: null, luc: start + 300 * 86_400_000, xong: false }]);
    for (let n = 214; n <= 220; n += 1) assert.ok(kept.includes(n));
    assert.equal(kept.includes(999), false);
    const fulls = kept.filter((n) => (n - 1) % 7 === 0);
    assert.ok(fulls.length >= 8 && fulls.length <= 10, String(fulls));
    for (const n of kept) if (list[n - 1].di) assert.ok(kept.includes(list[n - 1].di));
    assert.ok(kept.length <= 17);
  });
});
