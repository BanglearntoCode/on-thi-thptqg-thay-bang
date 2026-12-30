import { NAVIGATION } from '../config/site.js';
import { looksSignedIn } from '../repositories/auth-repository.js';
import { isConfigured } from '../repositories/supabase-client.js';
import { learningPath } from '../services/navigation.js';
import { brandLink } from './brand.js';
import { el, icon, siteUrl } from './dom.js';
import { programLink } from './program-link.js';

export function mountSiteHeader(host) {
  const nav = el(
    'nav',
    { class: 'site-nav', id: 'site-nav', 'aria-label': 'Menu chính' },
    NAVIGATION.map(({ label, href }) => el('a', { href: siteUrl(href) }, label)),
    isConfigured ? el('a', { class: 'site-nav__account', href: siteUrl(looksSignedIn() ? learningPath : 'dang-nhap.html') }, looksSignedIn() ? 'Góc học tập' : 'Đăng nhập') : null,
  );

  const toggle = el(
    'button',
    { class: 'nav-toggle', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'site-nav', 'aria-label': 'Mở menu' },
    icon('menu'),
  );

  const setOpen = (open) => {
    nav.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Đóng menu' : 'Mở menu');
    toggle.replaceChildren(icon(open ? 'close' : 'menu'));
  };

  /** Mỗi kỳ thi riêng một mục, ngay sau Môn học. list: các kỳ thi máy chủ cho hiện; gọi lại thì thay cả nhóm. */
  let programs = [];
  const showPrograms = (list) => {
    for (const link of programs) link.remove();
    programs = list.map((program) => programLink(program));
    nav.children[0].after(...programs);
  };

  toggle.addEventListener('click', () => setOpen(toggle.getAttribute('aria-expanded') !== 'true'));
  nav.addEventListener('click', (event) => {
    if (event.target.closest('a')) setOpen(false);
  });
  host.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && nav.classList.contains('is-open')) {
      setOpen(false);
      toggle.focus();
    }
  });

  host.replaceChildren(
    el(
      'div',
      { class: 'wrap site-header__inner' },
      brandLink(),
      toggle,
      nav,
    ),
  );
  return { showPrograms };
}
