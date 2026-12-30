/**
 * Vẽ ảnh 1200 x 630 hiện khi gửi link từng môn và link thách đấu: npm run og
 * Chạy lại khi đổi tên môn, màu môn hoặc tên website. Ảnh chung (anh-gui-link.jpg) là logo đầy đủ, không vẽ ở đây.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { SITE } from '../public/assets/js/config/site.js';
import { escape, visibleSubjects } from './seo.mjs';

const assets = new URL('../public/assets/', import.meta.url);
const data = (file, type) => `data:${type};base64,${readFileSync(new URL(file, assets)).toString('base64')}`;
const sprite = readFileSync(new URL('img/icons.svg', assets), 'utf8').replace(/<\?xml[^>]*>/, '');
const fonts = ['vietnamese', 'latin'].flatMap((set) => [600, 800].map((weight) => `@font-face{font-family:F;font-weight:${weight};src:url(${data(`fonts/be-vietnam-pro-${set}-${weight}-normal.woff2`, 'font/woff2')});${set === 'vietnamese' ? 'unicode-range:U+102-103,U+110-111,U+128-129,U+168-169,U+1A0-1A1,U+1AF-1B0,U+300-309,U+323,U+1EA0-1EF9' : ''}}`)).join('');

const page = ({ color, icon, title, text }) => `<!doctype html><meta charset="utf-8"><style>${fonts}*{box-sizing:border-box;margin:0}body{width:1200px;height:630px;font-family:F;color:#0f172a;background:#fff;display:grid;grid-template-rows:1fr 118px}
.top{background:${color};color:#fff;display:flex;align-items:center;gap:56px;padding:0 72px}.box{flex:none;width:236px;height:236px;border-radius:44px;background:#fff;color:${color};display:grid;place-items:center}.box svg{width:150px;height:150px}
h1{font-weight:800;font-size:${title.length > 16 ? 82 : 118}px;line-height:1.12;letter-spacing:-.02em;text-wrap:balance}p{font-weight:600;font-size:44px;margin-top:20px;line-height:1.25}.foot{display:flex;align-items:center;padding:0 72px}.foot img{height:62px}</style>
<div hidden>${sprite}</div><div class="top"><div class="box"><svg><use href="#${icon}"/></svg></div><div><h1>${escape(title)}</h1><p>${escape(text)}</p></div></div><div class="foot"><img src="${data('img/logo-gon.svg', 'image/svg+xml')}"></div>`;

const jobs = [...visibleSubjects.map((subject) => [subject.code, { ...subject, title: subject.name, text: 'Ôn thi tốt nghiệp THPT' }]),
  ['thach-dau', { color: '#C2410C', icon: 'people', title: 'Thách bạn 5 câu', text: 'Khoảng 5 phút, làm ngay' }]];
const folder = new URL('img/gui-link/', assets);
mkdirSync(folder, { recursive: true });
const browser = await chromium.launch();
const tab = await browser.newPage({ viewport: { width: 1200, height: 630 } });
for (const [name, job] of jobs) {
  await tab.setContent(page(job));
  await tab.evaluate(() => document.fonts.ready);
  await tab.screenshot({ path: fileURLToPath(new URL(`${name}.jpg`, folder)), type: 'jpeg', quality: 86 });
}
await browser.close();
console.log(`${SITE.shortName}: đã vẽ ${jobs.length} ảnh`);
