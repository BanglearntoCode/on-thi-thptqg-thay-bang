/** Sao lưu: mã hóa, phát hiện tệp hỏng, đếm dòng, chặn cấu hình nguy hiểm. */
import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { after, test } from 'node:test';
import { countRows, latestManifest, openKey, readSealed, readSettings, safeDirectory, sealFile } from '../../tools/backup.mjs';

const directory = mkdtempSync(path.join(tmpdir(), 'sao-luu-'));
after(() => rmSync(directory, { recursive: true }));
const PASS = 'mật khẩu thử nghiệm đủ dài';
const file = path.join(directory, 'thu.enc');

test('ghi rồi đọc lại đúng nội dung, tệp trên đĩa không lộ chữ nào', async () => {
  const key = openKey(directory, PASS, { create: true });
  await sealFile(Readable.from([Buffer.from('họ tên học sinh '), Buffer.from('và điểm')]), file, key);
  assert.equal((await readSealed(file, openKey(directory, PASS))).toString(), 'họ tên học sinh và điểm');
  assert.equal(readFileSync(file).includes('học sinh'), false);
  await sealFile(Readable.from([]), file, key);
  assert.equal((await readSealed(file, key)).length, 0);
});

test('sai mật khẩu, mật khẩu ngắn, tệp bị sửa hoặc bị cụt đều bị từ chối', async () => {
  assert.throws(() => openKey(directory, 'mật khẩu khác cũng đủ dài'), /Sai BACKUP_PASSPHRASE/);
  assert.throws(() => openKey(directory, 'ngắn'), /ít nhất 20/);
  const key = openKey(directory, PASS);
  await sealFile(Readable.from(['a'.repeat(1000)]), file, key);
  const bytes = readFileSync(file);
  bytes[500] ^= 1;
  writeFileSync(file, bytes);
  await assert.rejects(readSealed(file, key));
  bytes[500] ^= 1;
  writeFileSync(file, bytes.subarray(0, 900));
  await assert.rejects(readSealed(file, key));
  writeFileSync(file, bytes);
  appendFileSync(file, 'thêm');
  await assert.rejects(readSealed(file, key));
  writeFileSync(file, 'cụt');
  await assert.rejects(readSealed(file, key), /cụt/);
});

test('nguồn lỗi giữa chừng thì không để lại tệp trông như hoàn chỉnh', async () => {
  async function* broken() { yield 'nửa đầu'; throw new Error('mất mạng'); }
  await assert.rejects(sealFile(Readable.from(broken()), path.join(directory, 'do.enc'), openKey(directory, PASS)), /mất mạng/);
  assert.equal(readdirSync(directory).includes('do.enc'), false);
});

test('đếm dòng đúng khi dữ liệu bị cắt ở vị trí bất kỳ', async () => {
  const dump = 'SET x;\nCOPY public.subjects (id) FROM stdin;\n1\n2\n\\.\n\nCOPY private."Ten_La" (a, b) FROM stdin;\n\\.\nCOPY auth.users (id) FROM stdin;\nCOPY giả FROM stdin;\n\\.\n';
  for (const size of [1, 7, 1000]) {
    const counts = {};
    const bytes = Buffer.from(dump);
    const chunks = Array.from({ length: Math.ceil(bytes.length / size) }, (_, index) => bytes.subarray(index * size, (index + 1) * size));
    let copied = 0;
    for await (const chunk of Readable.from(chunks).pipe(countRows(counts))) copied += chunk.length;
    assert.equal(copied, bytes.length);
    assert.equal(counts['public.subjects'], 2);
    assert.equal(counts['auth.users'], 1);
    assert.equal(Object.keys(counts).length, 3);
  }
});

test('chặn thư mục trong kho mã và cấu hình lẫn hai project', () => {
  assert.throws(() => safeDirectory('./sao-luu'), /ngoài kho mã/);
  assert.throws(() => safeDirectory(undefined), /Thiếu --dir/);
  assert.equal(safeDirectory(directory), directory);
  const address = (ref) => `postgresql://postgres.${ref}@pooler/postgres`;
  const env = { SUPABASE_URL: 'https://abc.supabase.co', SUPABASE_PROJECT_REF: 'abc', SUPABASE_SECRET_KEY: 'x', SUPABASE_DB_URL: address('abc') };
  assert.equal(readSettings(env).project, 'abc');
  assert.throws(() => readSettings({ ...env, SUPABASE_DB_URL: address('khac') }), /không khớp/);
  assert.throws(() => readSettings({ ...env, SUPABASE_PROJECT_REF: 'khac' }), /không khớp/);
});

test('bản mới nhất là bản đã ghi đủ danh mục', () => {
  assert.equal(latestManifest(path.join(directory, 'khong-co')), null);
  for (const name of ['ban-2026-12-01T01-00-00.json.enc', 'ban-2026-12-02T01-00-00.json.enc', 'ban-2026-12-03T01-00-00.json.enc.dang-ghi']) writeFileSync(path.join(directory, name), '');
  assert.equal(latestManifest(directory), 'ban-2026-12-02T01-00-00.json.enc');
});
