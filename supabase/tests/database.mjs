/** Dựng database thật (PostgreSQL 17 chạy trong Node bằng PGlite) từ migration và seed. Không cần Supabase. */
import { readdirSync, readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';

const folder = (name) => new URL(`../${name}/`, import.meta.url);
const sqlFiles = (name, keep = () => true) => readdirSync(folder(name)).filter((file) => file.endsWith('.sql') && keep(file)).sort()
  .map((file) => readFileSync(new URL(file, folder(name)), 'utf8'));

/** until: chỉ chạy migration tới phiên bản này; gọi upgrade() để chạy phần còn lại, như lúc cập nhật bản đang dùng. */
export async function createDatabase({ until = null } = {}) {
  const db = await PGlite.create({ extensions: { pg_trgm } });
  const isOld = (file) => until === null || file.slice(0, until.length) <= until;
  const run = async (list) => { for (const sql of list) await db.exec(sql); };
  await db.exec(readFileSync(new URL('supabase-stub.sql', import.meta.url), 'utf8'));
  await run([...sqlFiles('migrations', isOld), ...sqlFiles('seed')]);
  const upgrade = () => run(sqlFiles('migrations', (file) => !isOld(file)));

  const rows = async (sql, params) => (await db.query(sql, params)).rows;

  /** Chạy truy vấn đúng như trình duyệt của người dùng đó: vai trò authenticated hoặc anon, có RLS. */
  const as = (userId, sql, { aal = 'aal1', role = userId ? 'authenticated' : 'anon' } = {}) => db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [userId ? JSON.stringify({ sub: userId, aal }) : '']);
    await tx.exec(`set local role ${role}`);
    return (await tx.query(sql)).rows;
  });

  /** Chạy rồi hoàn tác, để một phép thử không ảnh hưởng phép thử sau. */
  const trial = async (work) => {
    let result;
    await db.transaction(async (tx) => {
      result = await work(async (sql, params) => (await tx.query(sql, params)).rows);
      await tx.rollback();
    });
    return result;
  };
  return { db, rows, as, trial, upgrade };
}
