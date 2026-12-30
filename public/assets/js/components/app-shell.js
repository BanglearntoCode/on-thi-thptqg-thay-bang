/**
 * Khung của ba khu Quản trị, Giáo viên, Học sinh: menu bên trên máy tính; trên điện thoại là menu trượt,
 * riêng học sinh có thanh dưới. Không dùng ở trang làm bài.
 */
import { AREAS, areasOf, viewOf } from '../config/areas.js';
import { brandLink } from './brand.js';
import { el, icon, siteUrl } from './dom.js';
import { programLink } from './program-link.js';
import { actionButton } from './ui.js';

const roleTag = (area) => el('p', { class: 'role-tag', 'data-area': area }, icon(AREAS[area].icon), AREAS[area].label);

/** current: mục đang mở, dùng khi trang không phải trang chính của khu. isHome: các mục là phần của trang này, bấm vào thì đổi #hash. */
export function mountAppShell({ area, current = null, isHome = false, onSignOut }) {
  const { groups, home, start, bottomBar, own } = AREAS[area];
  const header = document.getElementById('site-header');
  const main = document.getElementById('main');
  const links = new Map();
  document.getElementById('site-footer')?.remove();
  document.body.classList.add('app', `app--${area}`);
  if (bottomBar) document.body.classList.add('app--bottom-bar');

  const close = el('button', { class: 'app-toggle app-side__close', type: 'button', 'aria-label': 'Đóng menu', onclick: () => setOpen(false) }, icon('close'));
  const side = el('div', { class: 'app-side', id: 'app-side' }, close, el('div', { class: 'app-side__brand' }, brandLink()));
  const shade = el('div', { class: 'app-shade', onclick: () => setOpen(false) });
  const toggle = el('button', { class: 'app-toggle', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'app-side', 'aria-label': 'Mở menu', hidden: true, onclick: () => setOpen(true) }, icon('menu'));
  const tagPlace = el('div', { class: 'app-bar__role' });
  const avatars = [];
  /** Chữ cái đầu của tên gọi; chưa có tên thì dùng icon. */
  const avatarLink = (name, extra) => {
    const letter = name?.trim().split(/\s+/).at(-1)?.[0];
    const link = el('a', { class: `app-avatar ${extra}`, href: siteUrl(`${home}#${own.key}`), 'aria-label': own.label, onclick: goTo(own.key) }, el('span', { class: 'app-avatar__face' }, letter ? letter.toUpperCase() : icon('account')), extra ? el('span', {}, own.label) : null);
    avatars.push(link);
    return link;
  };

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
    const key = current ?? viewOf(area, location.hash.slice(1));
    for (const [name, link] of [...links, ...avatars.map((link) => [own.key, link])]) if (name === key) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
  };
  const goTo = (key, path) => (event) => {
    setOpen(false);
    // Trang đang có ?lop=, ?mon=: chỉ đổi phần # để không tải lại và không mất lựa chọn.
    if (!isHome || path || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    if (location.hash === `#${key}`) dispatchEvent(new HashChangeEvent('hashchange'));
    else location.hash = key;
  };
  let programs = [];
  const itemLink = ({ key, label, icon: name, path }) => {
    const link = el('a', { href: siteUrl(path ?? `${home}${key === start && !isHome ? '' : `#${key}`}`), onclick: goTo(key, path) }, icon(name), el('span', {}, label));
    links.set(key, link);
    return link;
  };

  header.className = 'app-bar';
  header.replaceChildren(toggle, brandLink(), tagPlace);
  header.after(shade, side);
  main.after(el('footer', { class: 'app-foot' }, el('a', { href: siteUrl('quyen-rieng-tu.html') }, 'Quyền riêng tư')));

  /** Gọi khi máy chủ đã cho biết vai trò. Trước đó khung chỉ có tên website, để người không có quyền không thấy menu của khu. */
  function open(roles, { withMenu = true, name = null } = {}) {
    side.querySelectorAll(':scope > :not(.app-side__brand, .app-side__close)').forEach((node) => node.remove());
    links.clear();
    avatars.length = 0;
    const others = areasOf(roles).filter((code) => code !== area);
    tagPlace.replaceChildren(...[roleTag(area), own ? avatarLink(name, '') : null].filter(Boolean));
    // Chỉ có một khu thì menu trượt không còn gì để chứa: đăng xuất nằm ở trang cá nhân.
    toggle.hidden = Boolean(own) && others.length === 0;
    side.append(...[roleTag(area),
      withMenu ? el('nav', { class: 'app-nav', 'aria-label': `Menu ${AREAS[area].label}` }, groups.map(([title, list]) => el('div', { class: 'app-nav__group' }, title ? el('p', { class: 'app-nav__title' }, title) : null, el('ul', {}, list.map((item) => el('li', {}, itemLink(item))))))) : null,
      el('div', { class: 'app-more' },
        others.length > 0 ? el('nav', { 'aria-label': 'Chuyển khu' }, el('p', { class: 'app-nav__title' }, 'Chuyển khu'), el('ul', {}, others.map((code) => el('li', {}, el('a', { href: siteUrl(AREAS[code].home), 'data-area': code }, icon(AREAS[code].icon), el('span', {}, AREAS[code].label)))))) : null,
        own ? avatarLink(name, 'app-avatar--row') : el('ul', {}, el('li', {}, el('a', { href: siteUrl('index.html') }, icon('today'), el('span', {}, 'Trang chủ website')))),
        actionButton('Đăng xuất', onSignOut, { variant: 'button--small button--plain' }))].filter(Boolean));
    drawPrograms();
    mark();
  }
  /** Số việc đang chờ ở một mục. text là phần đọc cho trình đọc màn hình. */
  function setCount(key, count, text) {
    links.get(key)?.querySelector('.app-nav__count')?.remove();
    if (count > 0) links.get(key)?.append(el('b', { class: 'app-nav__count', role: 'img', 'aria-label': `, ${count} ${text}` }, count > 9 ? '9+' : count));
  }
  /** Mỗi kỳ thi riêng một mục, ngay sau mục có programsAfter. Vẽ lại thì thay cả nhóm. */
  function drawPrograms() {
    for (const item of side.querySelectorAll('.app-nav__program')) item.remove();
    const before = groups.flatMap(([, list]) => list).find((item) => item.programsAfter);
    links.get(before?.key)?.parentElement.after(...programs.map((program) => el('li', { class: 'app-nav__program' }, programLink(program, { withIcon: true }))));
  }
  function showPrograms(list) {
    programs = list;
    drawPrograms();
  }
  addEventListener('hashchange', mark);
  return { open, setCount, showPrograms };
}
