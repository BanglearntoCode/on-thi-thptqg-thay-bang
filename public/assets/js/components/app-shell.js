/**
 * Khung của ba khu Quản trị, Giáo viên, Học sinh: menu bên trên máy tính; trên điện thoại là menu trượt,
 * riêng học sinh có thanh dưới. Không dùng ở trang làm bài.
 */
import { AREAS, areasOf } from '../config/areas.js';
import { SITE } from '../config/site.js';
import { el, icon, siteUrl } from './dom.js';
import { actionButton } from './ui.js';

const brand = () => el('a', { class: 'brand', href: siteUrl('index.html'), 'aria-label': `${SITE.name}, về trang chủ` }, icon('logo', 'brand__mark'), el('span', { class: 'brand__text' }, el('span', { class: 'brand__small' }, SITE.tagline), SITE.shortName));
const roleTag = (area) => el('p', { class: 'role-tag', 'data-area': area }, icon(AREAS[area].icon), AREAS[area].label);

/** current: mục đang mở, dùng khi trang không phải trang chính của khu. isHome: các mục là phần của trang này, bấm vào thì đổi #hash. */
export function mountAppShell({ area, current = null, isHome = false, onSignOut }) {
  const { groups, home, start, bottomBar } = AREAS[area];
  const header = document.getElementById('site-header');
  const main = document.getElementById('main');
  const links = new Map();
  document.getElementById('site-footer')?.remove();
  document.body.classList.add('app', `app--${area}`);
  if (bottomBar) document.body.classList.add('app--bottom-bar');

  const close = el('button', { class: 'app-toggle app-side__close', type: 'button', 'aria-label': 'Đóng menu', onclick: () => setOpen(false) }, icon('close'));
  const side = el('div', { class: 'app-side', id: 'app-side' }, close, el('div', { class: 'app-side__brand' }, brand()));
  const shade = el('div', { class: 'app-shade', onclick: () => setOpen(false) });
  const toggle = el('button', { class: 'app-toggle', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'app-side', 'aria-label': 'Mở menu', hidden: true, onclick: () => setOpen(true) }, icon('menu'));
  const tagPlace = el('div', { class: 'app-bar__role' });

  /** Đang mở menu trượt thì phần còn lại của trang không nhận phím và không đọc được. */
  function setOpen(open) {
    if (open === (toggle.getAttribute('aria-expanded') === 'true')) return;
    document.body.classList.toggle('app--open', open);
    toggle.setAttribute('aria-expanded', String(open));
    main.inert = open;
    header.inert = open;
    if (open) close.focus();
    else toggle.focus();
  }
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') setOpen(false);
  });
  matchMedia('(min-width: 900px)').addEventListener('change', () => setOpen(false));

  const mark = () => {
    const key = current ?? (links.has(location.hash.slice(1)) ? location.hash.slice(1) : start);
    for (const [name, link] of links) if (name === key) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
  };
  const itemLink = ({ key, label, icon: name, path }) => {
    const link = el('a', { href: siteUrl(path ?? `${home}${key === start && !isHome ? '' : `#${key}`}`), onclick: (event) => {
      setOpen(false);
      // Trang đang có ?lop=, ?mon=: chỉ đổi phần # để không tải lại và không mất lựa chọn.
      if (!isHome || path || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      if (location.hash === `#${key}`) dispatchEvent(new HashChangeEvent('hashchange'));
      else location.hash = key;
    } }, icon(name), el('span', {}, label));
    links.set(key, link);
    return link;
  };

  header.className = 'app-bar';
  header.replaceChildren(toggle, brand(), tagPlace);
  header.after(shade, side);
  main.after(el('footer', { class: 'app-foot' }, el('a', { href: siteUrl('quyen-rieng-tu.html') }, 'Quyền riêng tư')));

  /** Gọi khi máy chủ đã cho biết vai trò. Trước đó khung chỉ có tên website, để người không có quyền không thấy menu của khu. */
  function open(roles, { withMenu = true } = {}) {
    side.querySelectorAll(':scope > :not(.app-side__brand, .app-side__close)').forEach((node) => node.remove());
    links.clear();
    tagPlace.replaceChildren(roleTag(area));
    toggle.hidden = false;
    const others = areasOf(roles).filter((code) => code !== area);
    side.append(...[roleTag(area),
      withMenu ? el('nav', { class: 'app-nav', 'aria-label': `Menu ${AREAS[area].label}` }, groups.map(([title, list]) => el('div', { class: 'app-nav__group' }, title ? el('p', { class: 'app-nav__title' }, title) : null, el('ul', {}, list.map((item) => el('li', {}, itemLink(item))))))) : null,
      el('div', { class: 'app-more' },
        others.length > 0 ? el('nav', { 'aria-label': 'Chuyển khu' }, el('p', { class: 'app-nav__title' }, 'Chuyển khu'), el('ul', {}, others.map((code) => el('li', {}, el('a', { href: siteUrl(AREAS[code].home), 'data-area': code }, icon(AREAS[code].icon), el('span', {}, AREAS[code].label)))))) : null,
        el('ul', {}, el('li', {}, el('a', { href: siteUrl('index.html') }, icon('today'), el('span', {}, 'Trang chủ website')))),
        actionButton('Đăng xuất', onSignOut, { variant: 'button--small button--plain' }))].filter(Boolean));
    mark();
  }
  addEventListener('hashchange', mark);
  return { open };
}
