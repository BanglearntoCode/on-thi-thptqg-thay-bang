import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { SUBJECTS } from '../../public/assets/js/config/subjects.js';
import { createDevServer, resolvePublicFile } from '../../tools/dev-server.mjs';

let server;

before(async () => {
  server = createDevServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
});

after(() => new Promise((resolve) => server.close(resolve)));

/** Gửi nguyên đường dẫn, vì fetch() tự rút gọn "../" trước khi gửi. */
function get(rawPath, method = 'GET') {
  return new Promise((resolve, reject) => {
    request({ host: '127.0.0.1', port: server.address().port, path: rawPath, method, agent: false }, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => (body += chunk));
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body }));
    })
      .on('error', reject)
      .end();
  });
}

test('trang chủ và trang của từng môn trả về 200', async () => {
  for (const url of ['/', '/index.html', ...SUBJECTS.map(({ code }) => `/mon-hoc.html?mon=${code}`)]) {
    const response = await get(url);
    assert.equal(response.status, 200, url);
    assert.match(response.headers['content-type'], /text\/html/);
  }
});

test('tệp JavaScript có đúng MIME type', async () => {
  const response = await get('/assets/js/config/subjects.js');
  assert.equal(response.status, 200);
  assert.match(response.headers['content-type'], /text\/javascript/);
});

test('không đọc được tệp ngoài public/', async () => {
  const blocked = [
    '/content/README.md', '/content/toan/raw/.gitkeep', '/package.json', '/.env', '/.git/config', '/supabase/migrations/README.md',
    '/../package.json', '/../content/README.md', '/assets/../../package.json', '/%2e%2e/package.json', '/%2e%2e%2fpackage.json',
    '/..%2f..%2fetc%2fpasswd', '/..%5cpackage.json', '//../package.json', '/%00', '/%', '/%252e%252e/package.json',
  ];
  for (const url of blocked) {
    const response = await get(url);
    assert.equal(response.status, 404, url);
    assert.ok(!response.body.includes('on-thi-thptqg-thay-bang') && !response.body.includes('Học liệu theo môn'), url);
  }
});

test('không đi theo symlink trỏ ra ngoài thư mục gốc', async (context) => {
  const base = await mkdtemp(path.join(tmpdir(), 'dev-server-'));
  try {
    const root = path.join(base, 'public');
    await mkdir(root);
    await writeFile(path.join(base, 'dap-an.json'), '{}');
    await writeFile(path.join(root, 'ok.txt'), 'ok');
    try {
      await symlink(path.join(base, 'dap-an.json'), path.join(root, 'link.json'));
    } catch (error) {
      if (error.code !== 'EPERM') throw error;
      context.skip('Windows cần quyền riêng để tạo symlink');
      return;
    }
    assert.equal(await resolvePublicFile(root, '/link.json'), null);
    assert.ok((await resolvePublicFile(root, '/ok.txt')).file);
  } finally {
    await rm(base, { recursive: true });
  }
});

test('thư mục thiếu dấu / được chuyển hướng, và phương thức ghi bị từ chối', async () => {
  const redirect = await get('/admin');
  assert.equal(redirect.status, 301);
  assert.equal(redirect.headers.location, '/admin/');
  assert.equal((await get('/', 'POST')).status, 405);
});
