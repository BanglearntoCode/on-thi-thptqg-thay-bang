/**
 * Ghi tên website, biểu tượng, địa chỉ chính thức và thẻ xem trước khi gửi link vào mọi trang HTML; sinh trang công khai của từng môn, sitemap.xml, robots.txt: npm run brand
 *
 * Zalo, Facebook và máy tìm kiếm không chạy JavaScript nên các thẻ này phải nằm sẵn trong HTML.
 * Nguồn duy nhất là public/assets/js/config/site.js; npm run check báo lỗi khi trang nào lệch.
 */
import { globSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE } from '../public/assets/js/config/site.js';
import { escape, generatedFiles, PUBLIC_PAGES, publicUrl, shareImage, structuredData } from './seo.mjs';

const PUBLIC_DIR = fileURLToPath(new URL('../public/', import.meta.url));
export const MANIFEST = 'site.webmanifest';

const GENERATED = /^ *<(?:link rel="(?:icon|apple-touch-icon|manifest|canonical|modulepreload)"|script type="application\/ld\+json"|meta (?:property="og:|name="(?:twitter:card|apple-mobile-web-app-title)")).*\n/gm;

export function manifestText(site = SITE) {
  const image = (name, sizes, purpose) => ({ src: `assets/img/${name}.png`, sizes, type: 'image/png', purpose });
  return `${JSON.stringify({
    name: site.name, short_name: site.shortName, lang: 'vi', id: './', start_url: './', scope: './', display: 'standalone',
    background_color: '#ffffff', theme_color: '#ffffff',
    icons: [image('icon-192', '192x192', 'any'), image('icon-512', '512x512', 'any'), image('icon-maskable-512', '512x512', 'maskable')],
  }, null, 2)}\n`;
}

/** Mọi module mà tệp này nạp tĩnh, tính cả gián tiếp. Khai sẵn trong HTML để điện thoại mạng chậm tải một lượt, không phải đọc xong tệp này mới biết tệp kia. */
export function staticModules(entry, readModule, seen = new Set()) {
  for (const [, link] of readModule(entry).matchAll(/^(?:import|export)\s[^;]*?['"](\.[^'"]+)['"];/gm)) {
    const file = path.posix.join(path.posix.dirname(entry), link);
    if (!seen.has(file) && file !== entry) { seen.add(file); staticModules(file, readModule, seen); }
  }
  return seen;
}

/** file là đường dẫn tương đối trong public/, dùng dấu "/". */
export function applyBrand(file, html, site = SITE, readModule = () => '') {
  const name = escape(site.name);
  const oldTitle = html.match(/<title>([^<]*)<\/title>/)?.[1] ?? '';
  const title = oldTitle.includes(' | ') ? `${oldTitle.slice(0, oldTitle.lastIndexOf(' | '))} | ${name}` : name;
  const description = html.match(/<meta name="description" content="([^"]*)">/)?.[1];
  // 404.html hiện ở mọi độ sâu của đường dẫn nên phải tính từ gốc website.
  const root = file === '404.html' ? '/' : '../'.repeat(file.split('/').length - 1);
  const og = (property, content) => `<meta property="og:${property}" content="${content}">`;
  const isPublic = PUBLIC_PAGES.includes(file);
  const block = [
    isPublic ? `<link rel="canonical" href="${publicUrl(file, site)}">` : null,
    `<link rel="icon" href="${root}favicon.ico" sizes="32x32">`,
    `<link rel="icon" href="${root}assets/img/favicon.svg" type="image/svg+xml">`,
    `<link rel="apple-touch-icon" href="${root}assets/img/apple-touch-icon.png">`,
    `<link rel="manifest" href="${root}${MANIFEST}">`,
    `<meta name="apple-mobile-web-app-title" content="${escape(site.shortName)}">`,
    og('type', 'website'), og('locale', 'vi_VN'), og('site_name', name), og('title', title),
    description ? og('description', description) : null,
    isPublic ? og('url', publicUrl(file, site)) : null,
    og('image', new URL(shareImage(file), site.url).href),
    og('image:type', 'image/jpeg'), og('image:width', '1200'), og('image:height', '630'), og('image:alt', title),
    '<meta name="twitter:card" content="summary_large_image">',
    structuredData(file, site),
  ].filter(Boolean).map((line) => `  ${line}\n`).join('');
  const entry = isPublic && html.match(/<script type="module" src="(?:\.\.\/)*([^"]+)"/)?.[1];
  const preload = entry ? [...staticModules(entry, readModule)].map((module) => `  <link rel="modulepreload" href="${root}${module}">\n`).join('') : '';
  return html
    .replace(GENERATED, '')
    .replace(/<title>[^<]*<\/title>/, () => `<title>${title}</title>`)
    .replace(/(<\w+ data-site-name>)[^<]*/g, (match, tag) => tag + name)
    .replace(/^ *<link rel="stylesheet"/m, (match) => block + match)
    .replace(/( *<script type="module" src="[^"]*"><\/script>\n)/, (match) => match + preload);
}

/** Tệp nào đang lệch so với cấu hình, kèm nội dung đúng. */
export function staleBrandFiles(publicDir = PUBLIC_DIR, site = SITE) {
  const read = (file) => { try { return readFileSync(path.join(publicDir, file), 'utf8'); } catch { return ''; } };
  const template = read('mon-hoc.html');
  const made = new Map(template ? generatedFiles(template, site) : []);
  const pages = globSync('**/*.html', { cwd: publicDir }).map((file) => file.replaceAll('\\', '/')).filter((file) => !made.has(file));
  const wanted = [...pages.map((file) => [file, read(file)]), ...made].map(([file, text]) => [file, file.endsWith('.html') && file !== site.googleFile ? applyBrand(file, text, site, read) : text]);
  return [...wanted, [MANIFEST, manifestText(site)]].filter(([file, text]) => read(file) !== text);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const stale = staleBrandFiles();
  for (const [file, text] of stale) { mkdirSync(path.dirname(path.join(PUBLIC_DIR, file)), { recursive: true }); writeFileSync(path.join(PUBLIC_DIR, file), text); }
  console.log(`Tên website: ${SITE.name}. Đã sửa ${stale.length} tệp.`);
}
