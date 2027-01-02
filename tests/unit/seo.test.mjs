/** Trang cho máy tìm kiếm: nội dung có sẵn khi không chạy JavaScript, sitemap đúng, ảnh gửi link đủ nhẹ, đổi tên miền chỉ sửa một chỗ. */
import assert from 'node:assert/strict';
import { globSync, readFileSync, statSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { SITE } from '../../public/assets/js/config/site.js';
import { applyBrand, staticModules } from '../../tools/brand.mjs';
import { createDevServer } from '../../tools/dev-server.mjs';
import { generatedFiles, indexingErrors, PUBLIC_PAGES, publicUrl, sitemapText, subjectFile, visibleSubjects } from '../../tools/seo.mjs';

const read = (file) => readFileSync(new URL(`../../public/${file}`, import.meta.url), 'utf8');
const ROOT = fileURLToPath(new URL('../../public/', import.meta.url));
const locations = (text) => [...text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
let server; let base;
before(async () => { server = createDevServer(); await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve)); base = `http://127.0.0.1:${server.address().port}/`; });
after(() => server.close());

test('mọi địa chỉ trong sitemap mở được ngay, không chuyển hướng, không noindex', async () => {
  const links = locations(read('sitemap.xml'));
  assert.equal(links.length, PUBLIC_PAGES.length);
  for (const name of ['tin', 'cau-truc-de', 'mon/toan', 'dau-vao', 'goi-hoc']) assert.ok(links.includes(`${SITE.url}${name}`), name);
  for (const link of links) {
    const answer = await fetch(link.replace(SITE.url, base), { redirect: 'manual' });
    const html = await answer.text();
    assert.equal(answer.status, 200, link);
    assert.ok(!html.includes('noindex'), link);
    assert.ok(html.includes(`<link rel="canonical" href="${link}">`), link);
  }
});

test('trang môn đọc được khi không chạy JavaScript', () => {
  const titles = new Set();
  for (const subject of visibleSubjects) {
    const html = read(subjectFile(subject.code));
    assert.match(html, new RegExp(`<h1>${subject.name}</h1>`));
    assert.match(html, /<meta name="description" content="[^"]{60,220}">/);
    assert.ok(html.includes(`<strong>${subject.examFormat.minutes} phút</strong>`));
    assert.ok(html.match(/<ul class="outline">.*?<\/ul>/)[0].split('<li>').length > 4, subject.code);
    assert.ok(!/ style="| on\w+="/.test(html), 'CSP chặn style và sự kiện viết trong HTML');
    titles.add(html.match(/<title>(.*)<\/title>/)[1]);
  }
  assert.equal(titles.size, visibleSubjects.length);
});

test('ảnh khi gửi link có thật, 1200 x 630, dưới 300 KB', () => {
  for (const file of [...PUBLIC_PAGES, 'thach-dau.html']) {
    const image = read(file).match(/property="og:image" content="([^"]+)"/)[1];
    const path = image.replace(SITE.url, ROOT);
    assert.ok(statSync(path).size < 300 * 1024, image);
    const bytes = readFileSync(path);
    const at = bytes.findIndex((value, index) => value === 0xff && [0xc0, 0xc2].includes(bytes[index + 1]));
    assert.deepEqual([bytes.readUInt16BE(at + 7), bytes.readUInt16BE(at + 5)], [1200, 630], image);
  }
});

test('trang riêng của học sinh, giáo viên, quản trị đều noindex; trang thiếu thẻ thì bị báo', () => {
  const pages = new Map(globSync('**/*.html', { cwd: ROOT }).map((file) => [file.replaceAll('\\', '/'), read(file)]));
  assert.deepEqual(indexingErrors(pages), []);
  for (const file of ['hoc-tap.html', 'admin/index.html', 'teacher/index.html', 'lam-de.html', 'mon-hoc.html', 'lam-thu.html']) assert.match(pages.get(file), /content="noindex"/, file);
  pages.set('hoc-tap.html', pages.get('hoc-tap.html').replace('noindex', 'index'));
  pages.set('tin.html', pages.get('tin.html').replace('</title>', '</title><meta name="robots" content="noindex">'));
  assert.equal(indexingErrors(pages).length, 2);
});

test('đổi SITE.url là đổi sitemap, robots, địa chỉ chính thức và ảnh gửi link', () => {
  const site = { ...SITE, url: 'https://ten-mien-moi.vn/' };
  const current = new URL(SITE.url).host;
  assert.ok(locations(sitemapText(site)).every((link) => link.startsWith('https://ten-mien-moi.vn/')));
  for (const [file, text] of generatedFiles(read('mon-hoc.html'), site)) assert.ok(!text.includes(current) || file.endsWith('.html'), file);
  for (const file of PUBLIC_PAGES) {
    const html = applyBrand(file, read(file), site);
    assert.ok(!html.includes(current), file);
    assert.ok(html.includes(publicUrl(file, site)));
  }
});

test('module nạp tĩnh được khai trước, module nạp khi cần thì không', () => {
  const files = { 'a/x.js': "import { b } from '../b.js';\nconst c = await import('./c.js');\n", 'b.js': "import {\n  d,\n} from './d.js';\nexport * from './a/e.js';\n", 'd.js': '', 'a/e.js': '' };
  assert.deepEqual([...staticModules('a/x.js', (file) => files[file])], ['b.js', 'd.js', 'a/e.js']);
});
