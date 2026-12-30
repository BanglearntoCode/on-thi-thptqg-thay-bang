/** Vẽ nội dung học liệu từ các khối (chữ, công thức, ảnh, bảng, mã nguồn). Dữ liệu luôn được chèn dưới dạng văn bản. */
import { signMedia } from '../repositories/media-repository.js';
import { el, icon, siteUrl } from './dom.js';

let katex;
function loadKatex() {
  katex ??= new Promise((resolve, reject) => {
    const script = el('script', { src: siteUrl('assets/vendor/katex-0.19.3/katex.min.js'), onload: () => resolve(globalThis.katex), onerror: reject });
    document.head.append(el('link', { rel: 'stylesheet', href: siteUrl('assets/vendor/katex-0.19.3/katex.min.css') }), script);
  });
  return katex;
}

function formula(latex, displayMode) {
  const host = el(displayMode ? 'div' : 'span', { class: displayMode ? 'formula' : null }, latex);
  // trust: false và maxExpand chặn lệnh LaTeX mở liên kết, chèn ảnh hay lặp vô hạn.
  // Công thức viết sai thì hiện nguyên chữ: cách báo lỗi của KaTeX dùng style trong thẻ, CSP chặn.
  // Dấu % trần là phần trăm, nhưng LaTeX coi là chú thích và nuốt hết phần sau.
  loadKatex().then((library) => {
    library.render(latex.replace(/(?<!\\)%/g, '\\%'), host, { displayMode, trust: false, maxExpand: 200 });
    // KaTeX đặt bề rộng mũi tên của \vec bằng style trong thẻ, CSP chặn nên mũi tên biến mất. Đặt lại bằng script thì được.
    for (const svg of host.querySelectorAll('svg[style]')) svg.style.width = svg.getAttribute('width');
  })
    .catch(() => { host.textContent = latex; host.classList.add('formula-bad'); });
  return host;
}

/** Chữ thường, công thức trong dòng viết giữa hai dấu $. blank(số ô): vẽ ô trống [[1]] của câu điền, câu kéo thả; không truyền thì dấu [[1]] là chữ thường. */
export function richText(text, blank = null) {
  return text.split(/(\$[^$\n]+\$)/).filter(Boolean).flatMap((part) => (/^\$[^$\n]+\$$/.test(part) ? formula(part.slice(1, -1), false)
    : blank ? part.split(/(\[\[\w+\]\])/).filter(Boolean).map((piece) => (/^\[\[\w+\]\]$/.test(piece) ? blank(piece.slice(2, -2)) : piece)) : part));
}

/** Xem mọi ảnh của câu trên toàn màn hình, phóng to thu nhỏ được. */
async function openZoom(images) {
  let scale = innerWidth < 700 ? 0.75 : 1;
  const view = el('div', { class: 'zoom__view', tabindex: 0, 'aria-label': 'Ảnh phóng to, cuộn để xem' });
  const resize = (factor) => {
    scale = Math.min(3, Math.max(0.4, scale * factor));
    for (const image of view.children) image.style.width = `${Math.round(image.dataset.width * scale)}px`;
  };
  const dialog = el('dialog', { class: 'zoom', 'aria-label': 'Phóng to ảnh', onclose: () => dialog.remove() },
    el('div', { class: 'zoom__bar' },
      el('button', { type: 'button', class: 'button button--small button--plain', onclick: () => resize(0.8) }, 'Nhỏ hơn'),
      el('button', { type: 'button', class: 'button button--small button--plain', onclick: () => resize(1.25) }, 'Lớn hơn'),
      el('button', { type: 'button', class: 'button button--small', onclick: () => dialog.close() }, 'Đóng')), view);
  document.body.append(dialog);
  dialog.showModal();
  try {
    const urls = await signMedia(images.map((image) => image.path), { bucket: images[0].bucket });
    view.replaceChildren(...images.map((image) => el('img', { src: urls.get(image.path), alt: image.alt ?? 'Nội dung câu hỏi', 'data-width': image.width })));
    resize(1);
  } catch {
    view.replaceChildren(el('p', { class: 'crop__error' }, 'Không tải được ảnh, bạn đóng rồi mở lại nhé.'));
  }
}

// Hình minh họa cắt riêng hẹp hơn 1000 điểm ảnh; ảnh chụp cả câu từ trang PDF luôn rộng hơn.
// Hình thì thu vừa màn hình, ảnh chụp có chữ thì giữ cỡ đọc được và cuộn ngang.
const isFigure = (media) => media.width < 1000;

function mediaFigure(media) {
  const host = el('div', { class: isFigure(media) ? 'crop crop--figure' : 'crop', vars: { '--ratio': `${media.width} / ${media.height}`, '--width': `${media.width}px` } });
  const load = async (force) => {
    host.replaceChildren(el('span', { class: 'crop__wait' }, media.height > 60 ? 'Đang tải ảnh…' : ''));
    try {
      const url = (await signMedia([media.path], { bucket: media.bucket, force })).get(media.path);
      if (!url) throw new Error('Không ký được');
      const image = el('img', { src: url, width: media.width, height: media.height, alt: media.alt ?? 'Nội dung câu hỏi', decoding: 'async' });
      await image.decode();
      host.replaceChildren(image);
    } catch {
      host.replaceChildren(el('div', { class: 'crop__error' }, 'Không tải được ảnh. ', el('button', { type: 'button', class: 'link-button', onclick: () => load(true) }, 'Tải lại')));
    }
  };
  // Ảnh chỉ tải khi sắp cuộn tới.
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    load(false);
  }, { rootMargin: '400px', scrollMargin: '400px' });
  observer.observe(host);
  return media.caption ? el('figure', { class: 'captioned' }, host, el('figcaption', {}, richText(media.caption))) : host;
}

const FIT_KEY = 'on-thi-vua-man-hinh';

function mediaTools(images) {
  const isFit = () => localStorage.getItem(FIT_KEY) === '1';
  const wide = el('button', { type: 'button', class: 'link-button content__wide', onclick: () => {
    localStorage.setItem(FIT_KEY, isFit() ? '0' : '1');
    draw(wide.closest('.content'));
  } });
  const draw = (content) => {
    content.classList.toggle('is-fit', isFit());
    wide.textContent = isFit() ? 'Chữ to' : 'Vừa màn hình';
  };
  return [draw, el('div', { class: 'content__tools' }, images.every(isFigure) ? null : [el('span', { class: 'content__swipe' }, 'Vuốt ngang để xem hết'), wide], el('button', { type: 'button', class: 'link-button', onclick: () => openZoom(images) }, icon('zoom', 'icon icon--small'), 'Phóng to'))];
}

export function contentView(blocks, media = {}, { blank = null } = {}) {
  const body = el('div', { class: 'content__body' }, contentBlocks(blocks, media, blank));
  const images = (blocks ?? []).flatMap((block) => (media[block.media_id] ? [media[block.media_id]] : []));
  if (images.length === 0) return el('div', { class: 'content' }, body);
  const [draw, tools] = mediaTools(images);
  const content = el('div', { class: 'content' }, body, tools);
  draw(content);
  return content;
}

/** lead: phần đầu của đoạn, in đậm làm nhãn. */
const leadText = ({ text, lead }, blank) => (lead && text.startsWith(lead) ? [el('b', {}, richText(lead)), ...richText(text.slice(lead.length), blank)] : richText(text, blank));

function contentBlocks(blocks, media, blank = null) {
  return (blocks ?? []).map((block) => {
    if (block.kind === 'text') return el(block.heading ? 'h3' : 'p', {}, leadText(block, blank));
    if (block.kind === 'code') return el('pre', { class: 'code-block', tabindex: 0, 'aria-label': 'Đoạn mã' }, el('code', {}, block.text));
    if (block.kind === 'formula') return formula(block.latex, true);
    if (block.kind === 'media') return media[block.media_id] ? mediaFigure(media[block.media_id]) : el('p', { class: 'crop__error' }, 'Thiếu ảnh');
    if (block.kind === 'table') {
      return el('div', { class: 'table-scroll' }, el('table', { class: 'table' },
        block.header ? el('thead', {}, el('tr', {}, block.header.map((cell) => el('th', {}, richText(cell))))) : null,
        el('tbody', {}, block.rows.map((row) => el('tr', {}, row.map((cell) => el('td', {}, richText(cell, blank))))))));
    }
    return null;
  });
}

// Câu hỏi dạng chữ của bộ thpt_*: chữ, công thức LaTeX, bảng; hình là ảnh cắt riêng đặt đúng vị trí trong đề. -----

const EXAM_BUCKET = 'thpt-media';
const SHOWN = 0.5; // ảnh cắt có độ phân giải gấp đôi cỡ hiện, để nét trên màn hình điện thoại

/** Đường dẫn mọi hình riêng của một câu, kể cả hình trong phương án. */
export const figurePaths = ({ content, options }) => [...content.blocks, ...options.flatMap((option) => option.content)].filter((block) => block.kind === 'media').map((block) => block.path);

/** Dấu câu ngay sau công thức đi cùng công thức, để không rớt một mình xuống dòng dưới. */
const glue = (text) => text.replace(/\$([^$\n]+)\$([.,;:?])(?=\s|$)/g, '$$$1\\text{$2}$$');

export function questionBlocks(blocks) {
  return el('div', { class: 'math-text' }, blocks.flatMap((block) => {
    if (block.kind !== 'media') return contentBlocks([block.kind === 'text' ? { ...block, text: glue(block.text), lead: block.lead && glue(block.lead) } : block], {});
    const image = { ...block, bucket: EXAM_BUCKET };
    return el('figure', { class: 'math-figure' }, mediaFigure({ ...image, width: Math.round(block.width * SHOWN), height: Math.round(block.height * SHOWN) }),
      el('button', { type: 'button', class: 'link-button', 'aria-label': 'Phóng to hình trong đề', onclick: () => openZoom([image]) }, icon('zoom', 'icon icon--small'), 'Phóng to'));
  }));
}

/** Ảnh gốc của cả câu, chỉ để quản trị đối chiếu. */
export const sourceImage = ({ content }) => mediaFigure({ path: content.img, bucket: EXAM_BUCKET, width: Math.round(content.w * 1.4), height: Math.round(content.h * 1.4), alt: 'Ảnh gốc của câu trong tài liệu' });

const ENTITIES = { '&lt;': '<', '&gt;': '>', '&amp;': '&' };
const MORE = /^(Vì sao|Kiến thức:|Lỗi hay gặp:|Kiểm tra lại:)/;

/** Lời giải Toán: mỗi phần tử một đoạn, công thức giữa hai dấu $. Phần mở rộng thu gọn để học sinh đọc lời giải chính trước. */
export function solutionView(list) {
  const lines = list.map((line) => line.replace(/&(?:lt|gt|amp);/g, (entity) => ENTITIES[entity]));
  const draw = (items) => items.map((line) => el('p', {}, richText(glue(line))));
  const more = lines.filter((line) => MORE.test(line));
  return el('div', { class: 'math-text' }, draw(lines.filter((line) => !MORE.test(line))),
    more.length > 0 ? el('details', { class: 'math-more' }, el('summary', {}, 'Phân tích thêm'), draw(more)) : null);
}

/** Tải trước ảnh của câu sắp mở. */
export async function preloadMedia(question) {
  const paths = Object.values(question?.media ?? {}).map((item) => item.path);
  if (paths.length === 0) return;
  try {
    for (const url of (await signMedia(paths)).values()) if (url) new Image().src = url;
  } catch { /* chỉ là tải trước: lúc mở câu sẽ thử lại và báo lỗi */ }
}
