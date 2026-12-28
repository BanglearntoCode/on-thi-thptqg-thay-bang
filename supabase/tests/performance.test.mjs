/** Các hàm viết lại cho nhanh phải giữ đúng quyền và kết quả. Kết quả của sổ câu sai, thống kê, thư viện có kiểm thử riêng. */
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { createDatabase } from './database.mjs';

let rows; let as; let trial;
before(async () => { ({ rows, as, trial } = await createDatabase()); });
const id = (n) => `00000000-0000-0000-0000-0000000000${n}`;

test('quyền theo lớp: đúng lớp, còn trong lớp, còn hạn, đúng môn', () => trial(async (query) => {
  for (const user of ['a1', 'a2', 'a3', 'a4']) await query('insert into auth.users values ($1)', [id(user)]);
  await query("insert into public.academic_years (id, code, starts_on, ends_on) values ($1, '2098-2099', '2098-08-01', '2099-07-31')", [id('b0')]);
  for (const name of ['b1', 'b2']) await query('insert into public.classes (id, academic_year_id, name) values ($1, $2, $3)', [id(name), id('b0'), name]);
  await query('insert into public.class_students (class_id, student_id, left_at) values ($1, $2, null), ($3, $4, null), ($1, $5, now())', [id('b1'), id('a1'), id('b2'), id('a2'), id('a3')]);
  const [{ id: subject }] = await query("select id from public.subjects where code = 'toan'");
  const [{ id: other }] = await query("select id from public.subjects where code = 'vat-ly'");
  await query('insert into public.access_rules (class_id, subject_id) values ($1, $2)', [id('b1'), subject]);
  await query('insert into public.access_rules (student_id, subject_id) values ($1, $2)', [id('a4'), subject]);
  const allowed = async (user, target = subject) => {
    await query("select set_config('request.jwt.claims', $1, true)", [user ? JSON.stringify({ sub: id(user) }) : '']);
    return (await query('select app.has_rule($1, null, null, null) as ok', [target]))[0].ok;
  };
  assert.deepEqual([await allowed('a1'), await allowed('a2'), await allowed('a3'), await allowed('a4'), await allowed(null), await allowed('a1', other)], [true, false, false, true, false, false]);
  await query("update public.access_rules set starts_at = now() - interval '2 days', expires_at = now() - interval '1 day'");
  assert.deepEqual([await allowed('a1'), await allowed('a4')], [false, false]);
}));

test('xem dung lượng: chỉ quản trị', async () => {
  for (const user of ['c1', 'c2']) await rows('insert into auth.users values ($1)', [id(user)]);
  await rows("insert into public.user_roles (user_id, role) values ($1, 'admin')", [id('c1')]);
  await rows(`insert into storage.objects (bucket_id, name, metadata) values ('thpt-media', 'a', '{"size": 100}'), ('thpt-media', 'b', null)`);
  const read = (user, options) => as(user && id(user), 'select public.admin_usage() as v', options);
  const [{ v }] = await read('c1', { aal: 'aal2' });
  assert.deepEqual([v.media_bytes, v.media_files, v.copy_bytes, v.attempts, v.database_bytes > 1e6], [100, 2, 0, 0, true]);
  await assert.rejects(read('c2', { aal: 'aal2' }), (error) => error.code === 'PT403');
  await assert.rejects(read(null), (error) => error.code === '42501');
});

test('các hàm riêng mới không gọi được từ trình duyệt', async () => {
  const open = await rows(`select p.oid::regprocedure::text as f from pg_proc p where p.pronamespace = 'private'::regnamespace and p.proname in ('stat_answers', 'notebook_rows', 'notebook_picks', 'release_mark')
    and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))`);
  assert.deepEqual(open, []);
});
