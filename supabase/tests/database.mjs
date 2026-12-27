/** Dựng database thật (PostgreSQL 17 chạy trong Node bằng PGlite) từ migration và seed. Không cần Supabase. */
import { readdirSync, readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';

const folder = (name) => new URL(`../${name}/`, import.meta.url);
const sqlFiles = (name) => readdirSync(folder(name)).filter((file) => file.endsWith('.sql')).sort()
  .map((file) => readFileSync(new URL(file, folder(name)), 'utf8'));

export async function createDatabase() {
  const db = await PGlite.create({ extensions: { pg_trgm } });
  await db.exec(readFileSync(new URL('supabase-stub.sql', import.meta.url), 'utf8'));
  for (const sql of [...sqlFiles('migrations'), ...sqlFiles('seed')]) await db.exec(sql);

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
  return { db, rows, as, trial };
}
