/**
 * Ghi tên website, biểu tượng và thẻ xem trước khi gửi link vào mọi trang HTML: npm run brand
 *
 * Zalo, Facebook và máy tìm kiếm không chạy JavaScript nên các thẻ này phải nằm sẵn trong HTML.
 * Nguồn duy nhất là public/assets/js/config/site.js; npm run check báo lỗi khi trang nào lệch.
 */
import { globSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE } from '../public/assets/js/config/site.js';

const PUBLIC_DIR = fileURLToPath(new URL('../public/', import.meta.url));
export const MANIFEST = 'site.webmanifest';

const escape = (text) => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
const GENERATED = /^ *<(?:link rel="(?:icon|apple-touch-icon|manifest)"|meta (?:property="og:|name="(?:twitter:card|apple-mobile-web-app-title)")).*\n/gm;

export function manifestText(site = SITE) {
  const image = (name, sizes, purpose) => ({ src: `assets/img/${name}.png`, sizes, type: 'image/png', purpose });
  return `${JSON.stringify({
    name: site.name, short_name: site.shortName, lang: 'vi', start_url: './', scope: './', display: 'browser',
    background_color: '#ffffff', theme_color: '#ffffff',
    icons: [image('icon-192', '192x192', 'any'), image('icon-512', '512x512', 'any'), image('icon-maskable-512', '512x512', 'maskable')],
  }, null, 2)}\n`;
}

/** file là đường dẫn tương đối trong public/, dùng dấu "/". */
export function applyBrand(file, html, site = SITE) {
  const name = escape(site.name);
  const oldTitle = html.match(/<title>([^<]*)<\/title>/)?.[1] ?? '';
  const title = oldTitle.includes(' | ') ? `${oldTitle.slice(0, oldTitle.lastIndexOf(' | '))} | ${name}` : name;
  const description = html.match(/<meta name="description" content="([^"]*)">/)?.[1];
  // 404.html hiện ở mọi độ sâu của đường dẫn nên phải tính từ gốc website.
  const root = file === '404.html' ? '/' : '../'.repeat(file.split('/').length - 1);
  const og = (property, content) => `<meta property="og:${property}" content="${content}">`;
  const block = [
    `<link rel="icon" href="${root}favicon.ico" sizes="32x32">`,
    `<link rel="icon" href="${root}assets/img/favicon.svg" type="image/svg+xml">`,
    `<link rel="apple-touch-icon" href="${root}assets/img/apple-touch-icon.png">`,
    `<link rel="manifest" href="${root}${MANIFEST}">`,
    `<meta name="apple-mobile-web-app-title" content="${escape(site.shortName)}">`,
    og('type', 'website'), og('locale', 'vi_VN'), og('site_name', name), og('title', title),
    description ? og('description', description) : null,
    og('image', new URL('assets/img/anh-gui-link.webp', site.url).href),
    og('image:type', 'image/webp'), og('image:width', '1200'), og('image:height', '630'), og('image:alt', name),
    '<meta name="twitter:card" content="summary_large_image">',
  ].filter(Boolean).map((line) => `  ${line}\n`).join('');
  return html
    .replace(GENERATED, '')
    .replace(/<title>[^<]*<\/title>/, () => `<title>${title}</title>`)
    .replace(/(<\w+ data-site-name>)[^<]*/g, (match, tag) => tag + name)
    .replace(/^ *<link rel="stylesheet"/m, (match) => block + match);
}

/** Tệp nào đang lệch so với cấu hình, kèm nội dung đúng. */
export function staleBrandFiles(publicDir = PUBLIC_DIR, site = SITE) {
  const pages = globSync('**/*.html', { cwd: publicDir }).map((file) => file.replaceAll('\\', '/'));
  const read = (file) => { try { return readFileSync(path.join(publicDir, file), 'utf8'); } catch { return ''; } };
  return [...pages.map((file) => [file, applyBrand(file, read(file), site)]), [MANIFEST, manifestText(site)]]
    .filter(([file, text]) => read(file) !== text);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const stale = staleBrandFiles();
  for (const [file, text] of stale) writeFileSync(path.join(PUBLIC_DIR, file), text);
  console.log(`Tên website: ${SITE.name}. Đã sửa ${stale.length} tệp.`);
}
