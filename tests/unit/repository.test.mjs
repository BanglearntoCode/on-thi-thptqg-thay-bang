import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkForbiddenFiles, checkSecrets, runChecks } from '../../tools/check.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));

test('npm run check không có lỗi', async () => {
  for (const [name, errors] of await runChecks(root)) assert.deepEqual(errors, [], name);
});

test('.gitignore chặn học liệu, đáp án, secret', () => {
  const ignored = [
    '.env', '.env.local', 'content/toan/raw/de.pdf', 'content/toan/raw/anh.png', 'content/toan/approved/dap-an.json',
    'content/toan/media/hinh.png', 'content/toan/manifests/khac.json', 'hoc-sinh.xlsx', 'docs/danh-sach.csv',
  ];
  const kept = ['.env.example', 'content/toan/raw/.gitkeep', 'content/toan/manifests/de-01.source.json', 'content/README.md'];
  const isIgnored = (file) => {
    try {
      execFileSync('git', ['check-ignore', '-q', '--no-index', file], { cwd: root });
      return true;
    } catch {
      return false;
    }
  };
  for (const file of ignored) assert.ok(isIgnored(file), `phải bị chặn: ${file}`);
  for (const file of kept) assert.ok(!isIgnored(file), `phải được giữ: ${file}`);
});

test('phát hiện tệp cấm kể cả khi bị ép thêm vào git', () => {
  assert.equal(checkForbiddenFiles(['.env', 'a.pdf', 'content/toan/approved/x.json', 'x.csv']).length, 4);
  assert.equal(checkForbiddenFiles(['.env.example', 'content/toan/raw/.gitkeep', 'docs/SECURITY.md']).length, 0);
});

test('phát hiện secret', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'secret-'));
  try {
    // Ghép chuỗi để chính tệp kiểm thử này không bị coi là chứa secret.
    writeFileSync(path.join(directory, 'a.js'), `const key = '${'sb_' + 'secret_'}abcdefgh12345678';`);
    writeFileSync(path.join(directory, 'b.js'), 'const key = process.env.SUPABASE_SECRET_KEY;');
    assert.equal(checkSecrets(directory, ['a.js', 'b.js']).length, 1);
  } finally {
    rmSync(directory, { recursive: true });
  }
});
