/**
 * Khôi phục bản sao lưu vào một Supabase project TRỐNG đã chạy đủ migration:
 *   npm run restore -- --dir <thư mục sao lưu>            chạy thử: kiểm tra bản sao và nơi nhận
 *   npm run restore -- --dir <thư mục sao lưu> --apply    ghi
 *
 * Đọc cấu hình nơi nhận từ .env.khoi-phuc, không đọc .env, để không ghi nhầm vào hệ thống đang chạy.
 * Nơi nhận đã có người dùng, câu hỏi hay ảnh thì dừng. Hướng dẫn từng bước: docs/BACKUP.md.
 */
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createGunzip } from 'node:zlib';
import { each, listObjects, mediaFile, objectPath, openFile, query, readSealed, readSettings, run, safeDirectory, verify } from './backup.mjs';

export const EMPTY = "select (select count(*) from auth.users) + (select count(*) from private.questions) + (select count(*) from private.thpt_questions) + (select count(*) from storage.objects)";
/** Danh mục môn do migration tạo sẵn có mã khác bản sao, nên xóa trước khi nạp. Chỉ chạy sau khi EMPTY trả về 0. */
export const CLEAR = `set session_replication_role = replica;
do $$ begin execute (select 'truncate ' || string_agg(format('%I.%I', schemaname, tablename), ', ') from pg_tables where schemaname in ('public', 'private')); end $$;
`;

export async function restore({ settings, directory, apply = false, log = console.log }) {
  const started = Date.now();
  const { manifest, key } = await verify({ directory, passphrase: settings.passphrase, log });
  const migration = await query('select max(version) from supabase_migrations.schema_migrations', settings.databaseUrl);
  if (migration !== manifest.migration) throw new Error(`Nơi nhận đang ở migration ${migration}, bản sao cần ${manifest.migration}. Chạy đúng các migration đó trước`);
  if (await query(EMPTY, settings.databaseUrl) !== '0') throw new Error('Nơi nhận đã có dữ liệu. Chỉ khôi phục vào project trống');
  if (!apply) { log('Chạy thử: bản sao dùng được, nơi nhận trống và đúng phiên bản. Thêm --apply để khôi phục.'); return null; }

  const psql = run('psql', ['-X', '-q', '-o', '/dev/null', '--single-transaction', '-v', 'ON_ERROR_STOP=1'], settings.databaseUrl);
  await pipeline(async function* statements() {
    yield CLEAR;
    yield* openFile(path.join(directory, manifest.database), key).pipe(createGunzip());
  }, psql.stdin).catch(async (error) => { await psql.finished; throw error; }); // lỗi của psql nói rõ hơn lỗi đường ống
  await psql.finished;

  await each(manifest.media, 8, async (object) => {
    const response = await fetch(`${settings.url}${objectPath(object)}`, {
      method: 'POST', body: await readSealed(mediaFile(directory, object.sha256), key),
      headers: { apikey: settings.secret, Authorization: `Bearer ${settings.secret}`, 'Content-Type': object.type, 'Cache-Control': object.cache ?? 'no-cache' },
    });
    if (!response.ok) throw new Error(`Không ghi được ảnh ${object.bucket}/${object.name}: ${response.status}`);
  });

  const tables = Object.keys(manifest.counts);
  const found = JSON.parse(await query(`select json_object_agg(t, n) from (${tables.map((table) => `select '${table}' as t, count(*) as n from ${table.split('.').map((part) => `"${part}"`).join('.')}`).join(' union all ')}) x`, settings.databaseUrl));
  const wrong = tables.filter((table) => found[table] !== manifest.counts[table]);
  if (wrong.length > 0) throw new Error(`Sau khi khôi phục, số dòng lệch ở: ${wrong.join(', ')}`);
  const names = (objects) => objects.map(({ bucket, name, size }) => `${bucket}/${name}/${size}`).toSorted().join('\n');
  if (names(await listObjects(settings.databaseUrl)) !== names(manifest.media)) throw new Error('Sau khi khôi phục, danh sách ảnh không khớp');
  const seconds = Math.round((Date.now() - started) / 1000);
  log(`Đã khôi phục ${tables.length} bảng và ${manifest.media.length} ảnh, số lượng khớp bản sao, trong ${seconds} giây`);
  return { seconds };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { dir: { type: 'string' }, apply: { type: 'boolean', default: false } } });
  try {
    await restore({ settings: readSettings(process.env), directory: safeDirectory(values.dir), apply: values.apply });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
