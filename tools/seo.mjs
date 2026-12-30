/**
 * Phần cho máy tìm kiếm và ảnh xem trước khi gửi link: trang công khai của từng môn, sitemap.xml, robots.txt, địa chỉ chính thức của mỗi trang.
 * Chạy cùng npm run brand. Địa chỉ web lấy từ SITE.url, nên đổi tên miền chỉ cần sửa config/site.js rồi chạy lại.
 */
import { EXAM_RULES } from '../public/assets/js/config/exam-rules.js';
import { QUESTION_TYPE_LABELS } from '../public/assets/js/config/site.js';
import { SUBJECT_STATUS, SUBJECTS } from '../public/assets/js/config/subjects.js';
import { OUTLINE } from './subject-outline.mjs';

export const escape = (text) => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
const number = new Intl.NumberFormat('vi-VN');
export const visibleSubjects = SUBJECTS.filter((subject) => subject.status !== SUBJECT_STATUS.HIDDEN);
export const subjectFile = (code) => `mon/${code}.html`;

/** Trang được đưa vào sitemap. Trang khác phải có noindex; không chặn chúng trong robots.txt vì khi đó Google không đọc được noindex. */
export const PUBLIC_PAGES = ['index.html', ...visibleSubjects.map(({ code }) => subjectFile(code)), 'dau-vao.html', 'goi-hoc.html', 'tin.html', 'cau-truc-de.html', 'quyen-rieng-tu.html'];

/** Cloudflare Pages bỏ đuôi .html và chuyển hướng địa chỉ có đuôi, nên địa chỉ chính thức không có đuôi. */
export const publicUrl = (file, site) => new URL(file === 'index.html' ? '' : file.replace(/\.html$/, ''), site.url).href;

/** Ảnh 1200 x 630 khi gửi link, do npm run og vẽ. */
export function shareImage(file) {
  const code = /^mon\/([a-z-]+)\.html$/.exec(file)?.[1];
  return code ? `assets/img/gui-link/${code}.jpg` : file === 'thach-dau.html' ? 'assets/img/gui-link/thach-dau.jpg' : 'assets/img/anh-gui-link.jpg';
}

/** Dữ liệu có cấu trúc: chỉ tên website ở trang chủ và vị trí trang ở trang môn, đúng với những gì trang có. */
export function structuredData(file, site) {
  const data = file === 'index.html' ? { '@type': 'WebSite', name: site.name, url: site.url, inLanguage: 'vi' } : null;
  const subject = visibleSubjects.find(({ code }) => subjectFile(code) === file);
  const crumbs = subject && { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Trang chủ', item: site.url }, { '@type': 'ListItem', position: 2, name: subject.name, item: publicUrl(file, site) }] };
  return data || crumbs ? `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', ...(data ?? crumbs) }).replaceAll('<', '\\u003c')}</script>` : null;
}

export const robotsText = (site) => `User-agent: *\nAllow: /\n\nSitemap: ${new URL('sitemap.xml', site.url).href}\n`;
export const sitemapText = (site) => `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${PUBLIC_PAGES.map((file) => `  <url><loc>${publicUrl(file, site)}</loc></url>`).join('\n')}\n</urlset>\n`;

const share = (part, total) => Math.round((part.points / total) * 1000);
/** Màu môn và độ rộng thanh điểm: CSP không cho viết style trong HTML nên ghi thành lớp. */
export function subjectCss() {
  const shares = new Set(visibleSubjects.flatMap(({ examFormat: { parts } }) => parts.map((part) => share(part, parts.reduce((sum, item) => sum + item.points, 0)))));
  return `/* Do npm run brand ghi từ config/subjects.js, không sửa tay. */\n${visibleSubjects.map(({ code, color }) => `.mau-${code} { --subject: ${color}; }`).join('\n')}\n${[...shares].sort((a, b) => a - b).map((value) => `.phan-${value} { --share: ${value / 10}%; }`).join('\n')}\n`;
}

const PARTS = ['Phần I', 'Phần II', 'Phần III', 'Phần IV'];
const list = (items) => `<ul class="outline">${items.map((item) => `<li>${escape(item)}</li>`).join('')}</ul>`;

/** Trang công khai của một môn, dựng từ mẫu chung mon-hoc.html. Có đủ nội dung khi không chạy JavaScript; subject.js chỉ điền thêm phần của từng học sinh. */
export function subjectPage(template, subject) {
  const { minutes, parts } = subject.examFormat;
  const points = parts.reduce((sum, part) => sum + part.points, 0);
  const questions = parts.reduce((sum, part) => sum + part.count, 0);
  const outline = OUTLINE[subject.code];
  const topics = Array.isArray(outline) ? list(outline) : subject.tracks.map((track) => `<h3>${escape(track.name)}</h3>${list(outline[track.code])}`).join('\n            ');
  const icon = `<span class="subject-icon"><svg class="icon" aria-hidden="true"><use href="../assets/img/icons.svg#${subject.icon}"></use></svg></span>`;
  const others = visibleSubjects.filter((item) => item !== subject).map((item) => `<li><a class="subject-link mau-${item.code}" href="${item.code}.html"><span class="subject-icon"><svg class="icon" aria-hidden="true"><use href="../assets/img/icons.svg#${item.icon}"></use></svg></span>${escape(item.shortName ?? item.name)}</a></li>`);
  const main = `<main id="main" data-mon="${subject.code}">
    <section class="subject-hero mau-${subject.code}"><div class="wrap subject-hero__inner">${icon}<div><h1>${escape(subject.name)}</h1><p>Ôn thi tốt nghiệp THPT ${EXAM_RULES.year}</p></div></div></section>
    <section class="band band--compact">
      <div class="wrap">
        <p class="lead">${escape(subject.description)}</p>
        <div class="subject-home" id="hoc">
          <p>Làm 12 câu mỗi môn để biết mình đang ở đâu và nên học gì trước. Không cần đăng nhập.</p>
          <p><a class="button" href="../dau-vao.html">Làm bài đầu vào</a></p>
        </div>
        <div class="subject-home__map" id="ban-do"></div>
        <div class="panel mau-${subject.code}">
          <h2>Cấu trúc đề thi</h2>
          <div class="exam-format">
            <p class="exam-format__summary"><strong>${minutes} phút</strong> cho ${questions} câu, thang điểm ${number.format(points)}</p>
            <ol class="exam-format__parts">
${parts.map((part, index) => `              <li><div class="exam-format__label"><span><b>${PARTS[index]}</b> ${QUESTION_TYPE_LABELS[part.type]}</span><span class="exam-format__value">${part.count} câu, ${number.format(part.points)} điểm</span></div><div class="exam-format__bar phan-${share(part, points)}" aria-hidden="true"></div></li>`).join('\n')}
            </ol>
          </div>
          <a class="more-link" href="../cau-truc-de.html">Cấu trúc đề của mọi môn</a>
        </div>
        <div class="panel panel--next">
          <h2>Chuyên đề ôn thi</h2>
            ${topics}
        </div>
      </div>
    </section>
    <section class="band band--compact band--white"><div class="wrap"><h2>Môn khác</h2><ul class="subject-links">${others.join('')}</ul></div></section>
  </main>`;
  return template
    .replace(/<title>[^<]*<\/title>/, `<title>${escape(subject.name)}: cấu trúc đề và chuyên đề ôn thi THPT ${EXAM_RULES.year} | x</title>\n  <meta name="description" content="Ôn thi tốt nghiệp THPT môn ${escape(subject.name)}: cấu trúc đề ${questions} câu trong ${minutes} phút, danh sách chuyên đề, bài đầu vào 12 câu không cần đăng nhập.">`)
    .replace(/ *<meta name="robots"[^>]*>\n/, '')
    .replace(/(href|src)="assets\//g, '$1="../assets/')
    .replace(/( *<link rel="stylesheet" href="[^"]*)learn\.css">/, '$1learn.css">\n  <link rel="stylesheet" href="../assets/css/subjects.css">')
    .replace(/<main id="main">[\s\S]*<\/main>/, main);
}

/** Mọi tệp do công cụ này ghi, trừ thẻ trong từng trang. */
export function generatedFiles(template, site) {
  const files = [['robots.txt', robotsText(site)], ['sitemap.xml', sitemapText(site)], ['assets/css/subjects.css', subjectCss()], ...visibleSubjects.map((subject) => [subjectFile(subject.code), subjectPage(template, subject)])];
  if (site.googleFile) files.push([site.googleFile, `google-site-verification: ${site.googleFile}`]);
  return files;
}

/** Trang nào sai chuyện cho hay không cho máy tìm kiếm ghi nhận. pages: Map(tệp, nội dung). */
export function indexingErrors(pages) {
  const errors = PUBLIC_PAGES.filter((file) => !pages.has(file)).map((file) => `sitemap.xml: không có trang ${file}`);
  for (const [file, html] of pages) {
    const isPublic = PUBLIC_PAGES.includes(file);
    const isHidden = /<meta name="robots" content="noindex">/.test(html);
    if (isPublic && isHidden) errors.push(`${file}: có trong sitemap nhưng lại đặt noindex`);
    if (!isPublic && !isHidden) errors.push(`${file}: không có trong sitemap nên phải đặt noindex`);
    if (isPublic && !/<meta name="description" content="[^"]{40,}">/.test(html)) errors.push(`${file}: thiếu mô tả`);
  }
  return errors;
}
