/** Thư mục gốc của website, đúng cả khi website nằm trong thư mục con. */
const SITE_ROOT = new URL('../../../', import.meta.url);

export function siteUrl(path = '') {
  return new URL(path, SITE_ROOT).href;
}

/**
 * Tạo phần tử DOM. Nội dung chuỗi luôn được chèn dưới dạng văn bản, không phải
 * HTML, nên dữ liệu từ câu hỏi hay người dùng không thể chèn mã.
 */
export function el(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value === null || value === undefined || value === false) continue;
    if (name === 'class') node.className = value;
    else if (name === 'vars') {
      for (const [key, item] of Object.entries(value)) node.style.setProperty(key, item);
    } else if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else node.setAttribute(name, value === true ? '' : value);
  }
  node.append(...children.flat().filter((child) => child !== null && child !== undefined));
  return node;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Icon lấy từ sprite assets/img/icons.svg. Icon chỉ để trang trí nên ẩn với trình đọc màn hình. */
export function icon(name, className = 'icon') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', `${siteUrl('assets/img/icons.svg')}#${name}`);
  svg.append(use);
  return svg;
}
