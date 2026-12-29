/** Logo gọn của website. Cao 32px trên điện thoại, 40px trên máy tính (components.css). */
import { SITE } from '../config/site.js';
import { el, siteUrl } from './dom.js';

/** onDark: dùng bản chữ trắng khi đặt trên nền tối. */
export const logo = ({ onDark = false } = {}) =>
  el('img', { class: 'brand__logo', src: siteUrl(`assets/img/${onDark ? 'logo-gon-nen-toi' : 'logo-gon'}.svg`), alt: SITE.shortName, width: 1660, height: 260 });

export const brandLink = () => el('a', { class: 'brand', href: siteUrl('index.html'), 'aria-label': `${SITE.name}, về trang chủ` }, logo());
