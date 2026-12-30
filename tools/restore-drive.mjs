/**
 * Khôi phục bản sao lưu tải từ Google Drive vào một Supabase project TRỐNG đã chạy đủ migration:
 *   npm run restore:drive -- --dir <thư mục tải từ Drive> --key <tệp khóa mở>            chỉ kiểm tra bản sao, không cần nơi nhận
 *   npm run restore:drive -- --dir <thư mục> --key <tệp khóa mở> --apply                 ghi vào project trong .env.khoi-phuc
 *   thêm --ban <số> để chọn một bản cũ hơn, --thieu-anh khi chấp nhận bản chưa chép đủ ảnh
 *
 * Chỉ đọc .env.khoi-phuc, không đọc .env, nên không ghi nhầm vào hệ thống đang chạy. Hướng dẫn: docs/BACKUP.md.
 */
import { createHash, webcrypto } from 'node:crypto';
import { globSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { gunzipSync } from 'node:zlib';
import { each, listObjects, objectPath, query, readSettings, run } from './backup.mjs';
import { CLEAR, EMPTY } from './restore.mjs';

const { subtle } = webcrypto;
export const KEY_FORMAT = 'on-thi-khoa-mo-1';

export async function readKey(file) {
  let saved;
  try { saved = JSON.parse(readFileSync(file, 'utf8')); } catch { throw new Error('Không đọc được tệp khóa mở'); }
  if (saved.format !== KEY_FORMAT) throw new Error('Đây không phải tệp khóa mở của bản sao lưu');
  return { mark: saved.mark, key: await subtle.importKey('pkcs8', Buffer.from(saved.private_key, 'base64'), { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['decrypt']) };
}

/** Mở một tệp mã hóa. label sai, tệp hỏng hoặc sai khóa đều báo lỗi. Cấu trúc tệp: xem seal trong supabase/functions/sao-luu/handler.js. */
export async function unseal(bytes, key, label) {
  if (bytes.subarray(0, 5).toString('latin1') !== 'OTSL1') throw new Error('Không phải tệp sao lưu');
  const length = bytes.readUInt16BE(5);
  const at = 7 + length;
  try {
    const raw = await subtle.decrypt({ name: 'RSA-OAEP' }, key, bytes.subarray(7, at));
    const secret = await subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
    return Buffer.from(await subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(at, at + 12), additionalData: Buffer.from(label) }, secret, bytes.subarray(at + 12)));
  } catch {
    throw new Error(`Không mở được ${label}: sai khóa hoặc tệp hỏng`);
  }
}

/** Drive nén thư mục lớn thành nhiều tệp zip nên các thư mục có thể nằm rải rác: tìm theo tên tệp, không theo cây thư mục. */
export function findBackups(directory) {
  const files = globSync('**/{muc-luc.json,phan-*.bin,goi-*.bin}', { cwd: directory }).map((file) => path.join(directory, file));
  const packs = new Map();
  for (const file of files) if (/goi-\d+\.bin$/.test(file)) packs.set(Number(/goi-(\d+)\.bin$/.exec(file)[1]), file);
  const runs = new Map();
  for (const file of files.filter((item) => item.endsWith('muc-luc.json'))) { const index = JSON.parse(readFileSync(file, 'utf8')); runs.set(index.run, { index, folder: path.dirname(file) }); }
  return { runs, packs };
}

const readChecked = (file, sha256, name) => {
  let bytes;
  try { bytes = readFileSync(file); } catch { throw new Error(`Thiếu ${name}. Kiểm tra đã giải nén đủ các tệp zip của Drive chưa`); }
  if (createHash('sha256').update(bytes).digest('hex') !== sha256) throw new Error(`${name} sai mã băm`);
  return bytes;
};

async function* chunksOf({ index, folder }, { mark, key }) {
  const counts = {};
  for (const { part, sha256 } of index.parts) {
    const bytes = readChecked(path.join(folder, `phan-${String(part).padStart(3, '0')}.bin`), sha256, `phần ${part} của bản ${index.run}`);
    for (const chunk of JSON.parse(gunzipSync(await unseal(bytes, key, `${mark}/phan/${index.run}/${part}`)))) { counts[chunk.table] = (counts[chunk.table] ?? 0) + chunk.rows; yield chunk; }
  }
  const wrong = Object.keys({ ...counts, ...index.counts }).filter((table) => (counts[table] ?? 0) !== Number(index.counts[table] ?? 0));
  if (wrong.length > 0) throw new Error(`Số dòng không khớp mục lục: ${wrong.join(', ')}`);
}

/** Bản cần khôi phục cùng bản trọn đi kèm; counts là số dòng phải có sau khi ghép hai bản. */
export function chooseRun(directory, mark, wanted = null) {
  const { runs, packs } = findBackups(directory);
  const usable = [...runs.values()].filter(({ index }) => index.key === mark).toSorted((a, b) => b.index.run - a.index.run);
  if (usable.length === 0) throw new Error(runs.size === 0 ? 'Thư mục này không có bản sao lưu nào' : 'Tệp khóa mở này không đi cùng các bản sao trong thư mục');
  const chosen = wanted === null ? usable[0] : usable.find(({ index }) => index.run === wanted);
  if (!chosen) throw new Error(`Không có bản số ${wanted}`);
  const base = chosen.index.kind === 'full' ? null : usable.find(({ index }) => index.run === chosen.index.base);
  if (base === undefined) throw new Error(`Thiếu bản trọn số ${chosen.index.base} đi cùng bản ${chosen.index.run}`);
  if (base && base.index.schema !== chosen.index.schema) throw new Error('Hai bản đi cùng nhau khác cấu trúc bảng');
  const content = new Set(chosen.index.content);
  const counts = { ...Object.fromEntries(Object.entries(base?.index.counts ?? {}).filter(([table]) => content.has(table))), ...chosen.index.counts };
  return { chosen, base, content, counts, packs };
}

/** Mọi mảnh dữ liệu của bản đã chọn: phần học sinh lấy từ bản mới, phần học liệu lấy từ bản trọn. */
export async function* readRows({ chosen, base, content }, opened) {
  yield* chunksOf(chosen, opened);
  if (base) for await (const chunk of chunksOf(base, opened)) if (content.has(chunk.table)) yield chunk;
}

const quote = (name) => `"${name.replaceAll('"', '""')}"`;
const quoteTable = (table) => table.split('.').map(quote).join('.');
const literal = (text) => { let tag = 'd'; while (text.includes(`$${tag}$`)) tag += 'd'; return `$${tag}$${text}$${tag}$`; };

/** Câu lệnh nạp một mảnh. targetColumns: cột nơi nhận có; bảng tài khoản do Supabase quản lý nên có thể thêm bớt cột. */
export function insertStatement({ table, columns, data }, targetColumns) {
  const kept = columns.map(([name]) => name).filter((name) => targetColumns.has(name));
  return `create temp table _ban_sao (${columns.map(([name, type]) => `${quote(name)} ${type}`).join(', ')});
insert into ${quoteTable(table)} (${kept.map(quote).join(', ')}) overriding system value
  select ${kept.map((name) => `(x.v).${quote(name)}`).join(', ')} from (select j::pg_temp._ban_sao as v from json_array_elements_text(${literal(data)}::json) j offset 0) x;
drop table pg_temp._ban_sao;
`;
}

export const COLUMNS = "select coalesce(json_object_agg(t, c), '{}') from (select n.nspname || '.' || c.relname as t, json_agg(a.attname) as c from pg_class c join pg_namespace n on n.oid = c.relnamespace join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' where c.relkind = 'r' and n.nspname in ('public', 'private', 'auth') group by 1) x";
/** Bộ đếm của cột tự tăng phải đi tiếp từ số lớn nhất đã có. */
export const SEQUENCES = `do $$ declare c record; begin
  for c in select format('%I.%I', n.nspname, t.relname) as tab, a.attname as col from pg_attribute a join pg_class t on t.oid = a.attrelid and t.relkind = 'r' join pg_namespace n on n.oid = t.relnamespace where n.nspname in ('public', 'private') and a.attnum > 0 and pg_get_serial_sequence(format('%I.%I', n.nspname, t.relname), a.attname) is not null loop
    execute format('select setval(pg_get_serial_sequence(%L, %L), coalesce(max(%I), 1), max(%I) is not null) from %s', c.tab, c.col, c.col, c.col, c.tab);
  end loop; end $$;
`;
/** Dòng trỏ tới dòng không tồn tại, dò trên mọi khóa ngoại của public và private. */
export const ORPHANS = `create or replace function pg_temp.mo_coi() returns json language plpgsql as $$ declare k record; n bigint; bad jsonb := '[]'; begin
  for k in select c.conname, c.conrelid::regclass::text as child, c.confrelid::regclass::text as parent,
      (select string_agg(format('a.%I = b.%I', x.attname, y.attname), ' and ' order by i) from generate_subscripts(c.conkey, 1) i join pg_attribute x on x.attrelid = c.conrelid and x.attnum = c.conkey[i] join pg_attribute y on y.attrelid = c.confrelid and y.attnum = c.confkey[i]) as same,
      (select string_agg(format('a.%I is not null', x.attname), ' and ') from generate_subscripts(c.conkey, 1) i join pg_attribute x on x.attrelid = c.conrelid and x.attnum = c.conkey[i]) as filled
    from pg_constraint c join pg_namespace s on s.oid = c.connamespace where c.contype = 'f' and s.nspname in ('public', 'private') loop
    execute format('select count(*) from %s a where %s and not exists (select 1 from %s b where %s)', k.child, k.filled, k.parent, k.same) into n;
    if n > 0 then bad := bad || jsonb_build_array(k.child || ' ' || k.conname || ': ' || n); end if;
  end loop; return bad; end $$;
select pg_temp.mo_coi();`;
export const countSql = (tables) => `select json_object_agg(t, n) from (${tables.map((table) => `select '${table}' as t, count(*) as n from ${quoteTable(table)}`).join(' union all ')}) x`;

/** Toàn bộ câu lệnh nạp dữ liệu, chạy trong một giao dịch. media nhận danh sách ảnh ghi trong bản sao. */
export async function* loadStatements(plan, opened, targetColumns, media = []) {
  yield CLEAR;
  for await (const chunk of readRows(plan, opened)) {
    if (chunk.table === 'storage.objects') { media.push(...JSON.parse(chunk.data)); continue; }
    if (!targetColumns[chunk.table]) throw new Error(`Nơi nhận không có bảng ${chunk.table}`);
    yield insertStatement(chunk, new Set(targetColumns[chunk.table]));
  }
  yield SEQUENCES;
}

export async function* readImages(plan, opened) {
  for (const { pack, sha256 } of plan.chosen.index.packs) {
    if (!plan.packs.has(pack)) throw new Error(`Thiếu gói ảnh số ${pack}. Kiểm tra đã giải nén đủ các tệp zip của Drive chưa`);
    const bytes = await unseal(readChecked(plan.packs.get(pack), sha256, `gói ảnh ${pack}`), opened.key, `${opened.mark}/anh/${pack}`);
    const length = bytes.readUInt32BE(0);
    let at = 4 + length;
    for (const item of JSON.parse(bytes.subarray(4, at).toString('utf8'))) { yield { ...item, bytes: bytes.subarray(at, at + item.size) }; at += item.size; }
  }
}

/** Đọc trọn bản sao mà không ghi đi đâu: đủ tệp, đúng mã băm, giải mã được, đúng số dòng, đủ ảnh. */
export async function inspect(plan, opened) {
  const media = [];
  let rows = 0;
  for await (const chunk of readRows(plan, opened)) { if (chunk.table === 'storage.objects') media.push(...JSON.parse(chunk.data)); else rows += chunk.rows; }
  const have = new Set();
  for await (const image of readImages(plan, opened)) if (image.bytes.length === image.size) have.add(`${image.bucket}/${image.name}/${image.etag}`);
  return { rows, media, missing: media.filter((item) => !have.has(`${item.bucket}/${item.name}/${item.etag}`)) };
}

async function restore({ settings, plan, opened, log }) {
  const ask = (sql) => query(sql, settings.databaseUrl);
  if (await ask('select private.backup_schema_mark()') !== plan.chosen.index.schema) throw new Error('Cấu trúc bảng của nơi nhận khác bản sao. Chạy đúng bộ migration đi cùng ngày sao lưu trước');
  if (await ask(EMPTY) !== '0') throw new Error('Nơi nhận đã có dữ liệu. Chỉ khôi phục vào project trống');
  const targetColumns = JSON.parse(await ask(COLUMNS));
  const psql = run('psql', ['-X', '-q', '-o', '/dev/null', '--single-transaction', '-v', 'ON_ERROR_STOP=1'], settings.databaseUrl);
  try {
    for await (const sql of loadStatements(plan, opened, targetColumns)) if (!psql.stdin.write(sql)) await Promise.race([new Promise((resolve) => psql.stdin.once('drain', resolve)), psql.finished]);
    psql.stdin.end();
  } catch (error) { psql.kill(); throw error; } // chưa tới lệnh chốt nên không dòng nào được ghi
  await psql.finished;
  const found = JSON.parse(await ask(countSql(Object.keys(plan.counts).filter((table) => table !== 'storage.objects'))));
  const wrong = Object.keys(found).filter((table) => found[table] !== Number(plan.counts[table]));
  if (wrong.length > 0) throw new Error(`Sau khi khôi phục, số dòng lệch ở: ${wrong.join(', ')}`);
  const orphans = JSON.parse(await ask(ORPHANS));
  if (orphans.length > 0) throw new Error(`Có dòng trỏ tới dữ liệu không có: ${orphans.join('; ')}`);
  log(`Đã nạp ${Object.keys(found).length} bảng, số dòng khớp, không dòng nào trỏ vào chỗ trống. Đang chép ảnh…`);
  let sent = 0;
  const upload = async (image) => {
    const response = await fetch(`${settings.url}${objectPath(image)}`, { method: 'POST', body: image.bytes, headers: { apikey: settings.secret, Authorization: `Bearer ${settings.secret}`, 'Content-Type': image.type, 'Cache-Control': image.cache ?? 'no-cache' } });
    if (!response.ok && response.status !== 409) throw new Error(`Không ghi được ảnh ${image.bucket}/${image.name}: ${response.status}`);
    sent += 1;
  };
  let batch = [];
  for await (const image of readImages(plan, opened)) { batch.push(image); if (batch.length === 100) { await each(batch, 8, upload); batch = []; } }
  await each(batch, 8, upload);
  log(`Đã chép ${sent} ảnh. Kho ảnh của nơi nhận có ${(await listObjects(settings.databaseUrl)).length} ảnh.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { dir: { type: 'string' }, key: { type: 'string' }, ban: { type: 'string' }, apply: { type: 'boolean', default: false }, 'thieu-anh': { type: 'boolean', default: false } } });
  try {
    if (!values.dir || !values.key) throw new Error('Cần --dir <thư mục tải từ Drive> và --key <tệp khóa mở>');
    const opened = await readKey(values.key);
    const plan = chooseRun(values.dir, opened.mark, values.ban ? Number(values.ban) : null);
    const { rows, media, missing } = await inspect(plan, opened);
    console.log(`Bản số ${plan.chosen.index.run} lúc ${plan.chosen.index.taken_at}: mở được, ${rows} dòng, ${media.length - missing.length}/${media.length} ảnh`);
    if (missing.length > 0 && !values['thieu-anh'] && values.apply) throw new Error(`Còn ${missing.length} ảnh chưa được sao lưu. Thêm --thieu-anh nếu vẫn muốn khôi phục`);
    if (values.apply) await restore({ settings: readSettings(process.env), plan, opened, log: console.log });
    else console.log('Mới chỉ kiểm tra bản sao. Thêm --apply để khôi phục vào project trong .env.khoi-phuc.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
