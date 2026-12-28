/**
 * Sao lưu database và ảnh ra một thư mục riêng, có mã hóa:
 *   npm run backup -- --dir <thư mục ngoài kho mã>            chạy thử: chỉ đếm
 *   npm run backup -- --dir <thư mục> --apply                 ghi bản sao mới
 *   npm run backup -- --dir <thư mục> --check                 đọc lại bản mới nhất, dò tệp hỏng hoặc thiếu
 *
 * Cần trong .env: SUPABASE_URL, SUPABASE_SECRET_KEY, SUPABASE_DB_URL, BACKUP_PASSPHRASE; và pg_dump, psql từ bản 17.
 * Database chép trọn mỗi lần. Ảnh đặt tên theo nội dung nên chỉ tải ảnh mới. Không xóa bản cũ. Khôi phục: docs/BACKUP.md.
 */
import { spawn } from 'node:child_process';
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, openSync, readFileSync, readdirSync, readSync, closeSync, renameSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createGunzip, createGzip } from 'node:zlib';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const IV = 12;
const TAG = 16;
/** Tài khoản đăng nhập phải đi cùng dữ liệu: mã người dùng nằm trong mọi bảng. Phiên đăng nhập thì không chép. */
const TABLES = ['public.*', 'private.*', 'auth.users', 'auth.identities', 'auth.mfa_factors'];

// Mã hóa -------------------------------------------------------------------------

/** Khóa sinh từ mật khẩu và chuỗi ngẫu nhiên của thư mục. Sai mật khẩu thì báo ngay, không đợi tới lúc giải mã. */
export function openKey(directory, passphrase, { create = false } = {}) {
  if ((passphrase ?? '').length < 20) throw new Error('BACKUP_PASSPHRASE phải dài ít nhất 20 ký tự');
  const file = path.join(directory, 'khoa.json');
  if (!existsSync(file) && !create) throw new Error(`Thư mục này chưa có bản sao lưu nào: ${directory}`);
  const salt = existsSync(file) ? Buffer.from(JSON.parse(readFileSync(file, 'utf8')).salt, 'hex') : randomBytes(16);
  const key = scryptSync(passphrase, salt, 32, { N: 2 ** 15, maxmem: 2 ** 26 });
  const check = createHash('sha256').update('on-thi-kiem-tra').update(key).digest('hex');
  if (!existsSync(file)) writeFileSync(file, JSON.stringify({ salt: salt.toString('hex'), check }));
  else if (JSON.parse(readFileSync(file, 'utf8')).check !== check) throw new Error('Sai BACKUP_PASSPHRASE của thư mục sao lưu này');
  return key;
}

/** Ghi ra tệp tạm rồi mới đổi tên, nên tệp dở dang không bao giờ bị coi là bản sao lưu. */
export async function sealFile(source, file, key, ...steps) {
  const iv = randomBytes(IV);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const temporary = `${file}.dang-ghi`;
  const output = createWriteStream(temporary, { mode: 0o600 });
  output.write(iv);
  await pipeline(source, ...steps, cipher, async function* appendTag(chunks) { yield* chunks; yield cipher.getAuthTag(); }, output);
  renameSync(temporary, file);
}

/** Luồng nội dung đã giải mã. Tệp bị sửa hay hỏng thì luồng báo lỗi ở cuối, nên phải đọc hết mới được tin. */
export function openFile(file, key) {
  const { size } = statSync(file);
  if (size < IV + TAG) throw new Error(`Tệp sao lưu bị cụt: ${path.basename(file)}`);
  const handle = openSync(file, 'r');
  const iv = Buffer.alloc(IV);
  const tag = Buffer.alloc(TAG);
  readSync(handle, iv, 0, IV, 0);
  readSync(handle, tag, 0, TAG, size - TAG);
  closeSync(handle);
  const decipher = createDecipheriv('aes-256-gcm', key, iv).setAuthTag(tag);
  if (size === IV + TAG) return Readable.from([decipher.final()]);
  const input = createReadStream(file, { start: IV, end: size - TAG - 1 });
  input.on('error', (error) => decipher.destroy(error));
  return input.pipe(decipher);
}

export async function readSealed(file, key) {
  const chunks = [];
  for await (const chunk of openFile(file, key)) chunks.push(chunk);
  return Buffer.concat(chunks);
}

/** Đếm dòng của từng bảng ngay trên luồng pg_dump, để số liệu đúng với bản sao chứ không phải với database lúc khác. */
export function countRows(counts) {
  let table = null;
  let rest = '';
  return new Transform({
    transform(chunk, encoding, done) {
      const lines = (rest + chunk.toString('latin1')).split('\n');
      rest = lines.pop();
      for (const line of lines) {
        if (table === null) {
          table = /^COPY ([\w."]+) .*FROM stdin;$/.exec(line)?.[1].replaceAll('"', '') ?? null;
          if (table) counts[table] = 0;
        } else if (line === '\\.') table = null;
        else counts[table] += 1;
      }
      done(null, chunk);
    },
  });
}

// Chương trình ngoài và kho ảnh ------------------------------------------------------

/** Mật khẩu database đi qua biến môi trường, không nằm trong tham số vì tham số hiện ở danh sách tiến trình. */
export function run(command, args, databaseUrl) {
  const url = new URL(databaseUrl);
  const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, PGHOST: url.hostname, PGPORT: url.port || '5432', PGUSER: decodeURIComponent(url.username), PGPASSWORD: decodeURIComponent(url.password), PGDATABASE: url.pathname.slice(1) || 'postgres' } });
  let message = '';
  child.stderr.on('data', (chunk) => { message = (message + chunk).slice(-2000); });
  child.finished = new Promise((resolve, reject) => {
    child.on('error', (error) => reject(new Error(error.code === 'ENOENT' ? `Máy chưa cài ${command}` : `${command}: ${error.message}`)));
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${command} báo lỗi: ${message.trim()}`))));
  });
  child.finished.catch(() => {}); // nơi gọi sẽ đợi và nhận lỗi
  return child;
}

export async function query(sql, databaseUrl) {
  const child = run('psql', ['-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], databaseUrl);
  child.stdin.end(sql);
  const chunks = [];
  for await (const chunk of child.stdout) chunks.push(chunk);
  await child.finished;
  return Buffer.concat(chunks).toString('utf8').trim();
}

const OBJECTS = "select coalesce(json_agg(json_build_object('bucket', bucket_id, 'name', name, 'size', (metadata ->> 'size')::bigint, 'etag', metadata ->> 'eTag', 'type', metadata ->> 'mimetype', 'cache', metadata ->> 'cacheControl') order by bucket_id, name), '[]') from storage.objects where metadata is not null";
export const listObjects = async (databaseUrl) => JSON.parse(await query(OBJECTS, databaseUrl));
export const objectPath = ({ bucket, name }) => `/storage/v1/object/${bucket}/${name.split('/').map(encodeURIComponent).join('/')}`;

/** Chạy tối đa limit việc cùng lúc. */
export async function each(items, limit, work) {
  const queue = items.values();
  await Promise.all(Array.from({ length: limit }, async () => { for (const item of queue) await work(item); }));
}

export function readSettings(env) {
  const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: secret, SUPABASE_DB_URL: databaseUrl, SUPABASE_PROJECT_REF: ref = '', BACKUP_PASSPHRASE: passphrase } = env;
  if (!url || !secret || !databaseUrl) throw new Error('Cần SUPABASE_URL, SUPABASE_SECRET_KEY và SUPABASE_DB_URL trong .env');
  const isLocal = ['127.0.0.1', 'localhost'].includes(new URL(url).hostname);
  if (!isLocal && (new URL(url).hostname !== `${ref}.supabase.co` || !databaseUrl.includes(ref))) throw new Error('SUPABASE_URL hoặc SUPABASE_DB_URL không khớp SUPABASE_PROJECT_REF');
  return { url: new URL(url).origin, secret, databaseUrl, passphrase, project: isLocal ? 'local' : ref };
}

/** Thư mục phải nằm ngoài kho mã, để không bao giờ lỡ đưa lên GitHub. */
export function safeDirectory(directory) {
  if (!directory) throw new Error('Thiếu --dir: thư mục chứa bản sao lưu');
  const target = path.resolve(directory);
  if (!path.relative(ROOT, target).startsWith('..')) throw new Error('Thư mục sao lưu phải nằm ngoài kho mã');
  return target;
}
export const latestManifest = (directory) => (existsSync(directory) ? readdirSync(directory) : []).filter((name) => /^ban-[\dT-]+\.json\.enc$/.test(name)).toSorted().at(-1) ?? null;
export const mediaFile = (directory, sha256) => path.join(directory, 'anh', sha256.slice(0, 2), `${sha256}.enc`);

// Ba việc ------------------------------------------------------------------------

export async function backup({ settings, directory, apply = false, log = console.log, now = new Date() }) {
  const started = Date.now();
  const objects = await listObjects(settings.databaseUrl);
  const size = objects.reduce((sum, object) => sum + object.size, 0);
  log(`${objects.length} ảnh, ${(size / 2 ** 20).toFixed(1)} MB; database ${await query('select pg_size_pretty(pg_database_size(current_database()))', settings.databaseUrl)}`);
  if (!apply) { log('Chạy thử, chưa ghi gì. Thêm --apply để sao lưu.'); return null; }

  mkdirSync(path.join(directory, 'anh'), { recursive: true });
  const key = openKey(directory, settings.passphrase, { create: true });
  const last = latestManifest(directory);
  const known = new Map(last ? JSON.parse(await readSealed(path.join(directory, last), key)).media.map((item) => [`${item.bucket}/${item.name}/${item.etag}/${item.size}`, item.sha256]) : []);
  const stamp = now.toISOString().slice(0, 19).replaceAll(':', '-');

  const counts = {};
  const dump = run('pg_dump', ['--data-only', '--no-owner', '--no-privileges', ...TABLES.map((table) => `--table=${table}`)], settings.databaseUrl);
  dump.stdin.end();
  const database = `csdl-${stamp}.sql.gz.enc`;
  await sealFile(dump.stdout, path.join(directory, database), key, countRows(counts), createGzip());
  await dump.finished;
  if (!counts['public.subjects']) throw new Error('Bản sao database thiếu dữ liệu, không ghi nhận');

  let added = 0;
  await each(objects, 8, async (object) => {
    const seen = known.get(`${object.bucket}/${object.name}/${object.etag}/${object.size}`);
    if (seen && existsSync(mediaFile(directory, seen))) { object.sha256 = seen; return; }
    const response = await fetch(`${settings.url}${objectPath(object)}`, { headers: { apikey: settings.secret, Authorization: `Bearer ${settings.secret}` } });
    if (!response.ok) throw new Error(`Không tải được ảnh ${object.bucket}/${object.name}: ${response.status}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length !== object.size) throw new Error(`Ảnh ${object.bucket}/${object.name} tải về thiếu`);
    object.sha256 = createHash('sha256').update(bytes).digest('hex');
    const file = mediaFile(directory, object.sha256);
    if (existsSync(file)) return;
    mkdirSync(path.dirname(file), { recursive: true });
    await sealFile(Readable.from([bytes]), file, key);
    added += 1;
  });
  const migration = await query('select max(version) from supabase_migrations.schema_migrations', settings.databaseUrl);
  const manifest = { created_at: now.toISOString(), project: settings.project, migration, database, counts, media: objects };
  // Ghi cuối cùng: có tệp này nghĩa là bản sao đã đủ.
  await sealFile(Readable.from([JSON.stringify(manifest)]), path.join(directory, `ban-${stamp}.json.enc`), key);
  log(`Đã sao lưu ${Object.values(counts).reduce((sum, n) => sum + n, 0)} dòng của ${Object.keys(counts).length} bảng và ${objects.length} ảnh (${added} ảnh mới) trong ${Math.round((Date.now() - started) / 1000)} giây`);
  return manifest;
}

/** Đọc lại toàn bộ bản mới nhất: giải mã được, đúng số dòng, đúng nội dung ảnh. */
export async function verify({ directory, passphrase, name = latestManifest(directory), log = console.log }) {
  const key = openKey(directory, passphrase);
  if (!name) throw new Error('Thư mục này chưa có bản sao lưu nào');
  const manifest = JSON.parse(await readSealed(path.join(directory, name), key));
  const counts = {};
  await pipeline(openFile(path.join(directory, manifest.database), key), createGunzip(), countRows(counts), async (chunks) => { for await (const chunk of chunks) void chunk; });
  const wrong = Object.keys({ ...counts, ...manifest.counts }).filter((table) => counts[table] !== manifest.counts[table]);
  if (wrong.length > 0) throw new Error(`Số dòng không khớp: ${wrong.join(', ')}`);
  await each(new Set(manifest.media.map((item) => item.sha256)), 8, async (sha256) => {
    const bytes = await readSealed(mediaFile(directory, sha256), key);
    if (createHash('sha256').update(bytes).digest('hex') !== sha256) throw new Error(`Ảnh sai nội dung: ${sha256}`);
  });
  log(`Bản ${manifest.created_at} còn nguyên: ${Object.keys(counts).length} bảng, ${manifest.media.length} ảnh`);
  return { manifest, key };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { dir: { type: 'string' }, apply: { type: 'boolean', default: false }, check: { type: 'boolean', default: false } } });
  try {
    const directory = safeDirectory(values.dir);
    if (values.check) await verify({ directory, passphrase: process.env.BACKUP_PASSPHRASE });
    else await backup({ settings: readSettings(process.env), directory, apply: values.apply });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
